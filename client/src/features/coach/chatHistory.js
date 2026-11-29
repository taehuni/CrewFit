export const CHAT_PAGE_SIZE=50;
const sequence=value=>BigInt(value);
export function mergeChatMessages(...pages){
 return [...new Map(pages.flat().map(message=>[message.id,message])).values()]
  .sort((a,b)=>sequence(a.seq)<sequence(b.seq)?-1:sequence(a.seq)>sequence(b.seq)?1:0);
}

// Retain already-read messages only after the current RLS query still returns them.
// The latest page alone cannot replace the window: its oldest row moves on every poll.
export async function refreshChatHistory({previous=[],readLatest,readVisible,readGap}){
 const newest=mergeChatMessages(await readLatest());
 const newestIds=new Set(newest.map(message=>message.id));
 const retainedIds=[...new Set(previous.filter(message=>!newestIds.has(message.id)).map(message=>message.id))];
 const retained=[];
 for(let offset=0;offset<retainedIds.length;offset+=100){
  retained.push(...await readVisible(retainedIds.slice(offset,offset+100)));
 }
 const bridge=[];
 let after=mergeChatMessages(previous).at(-1)?.seq;
 const before=newest[0]?.seq;
 // Catch messages that arrived while the tab slept, even when more than a page arrived.
 while(after!==undefined&&before!==undefined&&sequence(after)<sequence(before)){
  const page=mergeChatMessages(await readGap(after,before,100));
  if(!page.length)break;
  if(sequence(page[0].seq)<=sequence(after)||sequence(page.at(-1).seq)>=sequence(before))throw new Error('대화를 새로 불러오지 못했어요. 다시 시도해 주세요.');
  bridge.push(...page);after=page.at(-1).seq;
  if(page.length<100)break;
 }
 return mergeChatMessages(retained,bridge,newest);
}
