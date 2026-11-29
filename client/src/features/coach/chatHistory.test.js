import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeChatMessages,refreshChatHistory} from './chatHistory.js';

const messages=(from,to)=>Array.from({length:Math.max(0,to-from+1)},(_,i)=>({id:`message-${from+i}`,seq:from+i,body:`내용 ${from+i}`}));
function reader(rows){
 const calls={visible:[],gap:[]};
 return {calls,
  readLatest:async()=>rows.slice(-50).reverse(),
  readVisible:async ids=>{calls.visible.push(ids);return rows.filter(row=>ids.includes(row.id));},
  readGap:async(after,before,limit)=>{calls.gap.push([after,before]);return rows.filter(row=>row.seq>after&&row.seq<before).slice(0,limit);},
 };
}
test('incoming latest page keeps the already-read boundary message',async()=>{
 const original=messages(1,100),db=reader(messages(1,101));
 const refreshed=await refreshChatHistory({...db,previous:original});
 assert.equal(refreshed.length,101);
 assert.deepEqual(refreshed.map(row=>row.seq),Array.from({length:101},(_,i)=>i+1));
 assert.ok(db.calls.visible.flat().includes('message-51'));
 assert.equal(db.calls.gap.length,0);
});
test('more than a page arriving during suspension fills the intervening window',async()=>{
 const db=reader(messages(1,375));
 const refreshed=await refreshChatHistory({...db,previous:messages(1,100)});
 assert.deepEqual(refreshed.map(row=>row.seq),Array.from({length:375},(_,i)=>i+1));
 assert.equal(db.calls.gap.length,3);
});
test('deleted or newly blocked history is dropped and edited messages are refreshed',async()=>{
 const current=messages(1,101).filter(row=>![1,50,51].includes(row.seq)).map(row=>row.seq===2?{...row,body:'수정된 내용'}:row);
 const refreshed=await refreshChatHistory({...reader(current),previous:messages(1,100)});
 for(const hidden of [1,50,51])assert.equal(refreshed.some(row=>row.seq===hidden),false);
 assert.equal(refreshed.find(row=>row.seq===2).body,'수정된 내용');
 assert.equal(refreshed.at(-1).seq,101);
});
test('current visibility check failure does not silently reuse unverified history',async()=>{
 const error=new Error('network');
 await assert.rejects(refreshChatHistory({...reader(messages(1,101)),previous:messages(1,100),readVisible:async()=>{throw error;}}),value=>value===error);
});
test('long read history is rechecked in bounded batches without dropping old messages',async()=>{
 const db=reader(messages(1,1051));
 const refreshed=await refreshChatHistory({...db,previous:messages(1,1050)});
 assert.equal(refreshed.length,1051);
 assert.equal(db.calls.visible.length,11);
 assert.ok(db.calls.visible.every(ids=>ids.length<=100));
});
test('first load only requests the newest page and empty authorized history remains empty',async()=>{
 const db=reader(messages(1,100));
 assert.deepEqual((await refreshChatHistory(db)).map(row=>row.seq),messages(51,100).map(row=>row.seq));
 assert.equal(db.calls.visible.length,0);
 assert.deepEqual(await refreshChatHistory({...reader([]),previous:messages(1,100)}),[]);
});
test('message merge deduplicates IDs and orders bigint sequence strings numerically',()=>{
 assert.deepEqual(mergeChatMessages([{id:'b',seq:'10',body:'old'},{id:'a',seq:'2'}],[{id:'b',seq:'10',body:'new'}]).map(row=>[row.id,row.body]),[['a',undefined],['b','new']]);
});
test('a broken gap cursor fails instead of looping or publishing an incomplete refresh',async()=>{
 await assert.rejects(refreshChatHistory({...reader(messages(1,200)),previous:messages(1,50),readGap:async()=>messages(40,50)}),/대화를 새로/);
});
