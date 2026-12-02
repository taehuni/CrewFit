export function firstWeekLabel(date, weeks=1) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return '';
  const start=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(start.getTime()))return '';
  const end=new Date(start);end.setUTCDate(end.getUTCDate()+Number(weeks)*7-1);
  return `${start.getUTCMonth()+1}월 ${start.getUTCDate()}일 — ${end.getUTCMonth()+1}월 ${end.getUTCDate()}일`;
}
export function starterContext(message='') {
  const weeks=message.match(/^처음 운동을 시작하려고 해요\. 아래 선택을 바탕으로 (1|2|4)주 입문 계획/);
  const date=message.match(/시작 날짜: (\d{4}-\d{2}-\d{2})/);
  return weeks&&date?{weeks:Number(weeks[1]),date:date[1],range:firstWeekLabel(date[1],weeks[1])}:null;
}
export function starterPrompt(form) {
  if(!form.days.length)throw new Error('운동 가능한 요일을 하나 이상 골라 주세요.');
  return `처음 운동을 시작하려고 해요. 아래 선택을 바탕으로 ${form.weeks}주 입문 계획을 함께 설계해 주세요.
하고 싶은 운동: ${form.sport}
운동 목적: ${form.goal}
운동 장소: ${form.place}
경험: 처음 시작하는 초보자
한 번에 가능한 시간: ${form.minutes}분
시작 날짜: ${form.date} (한국시간)
가능한 요일: ${form.days.join(', ')}
시작 시각: ${form.time}
고려할 점: ${form.note.trim()||'아직 따로 적은 내용 없음'}
답변은 “전체 계획 방향”과 “주차별 실천 안내”로 구분해 주세요. 선택한 ${form.weeks}주 전체의 각 주차별 방향을 설명하고, plans에는 시작 날짜부터 ${Number(form.weeks)*7}일 동안 선택한 요일의 모든 일정을 빠짐없이 넣어 주세요(최대 28개). 1일 1개 일정이며 선택한 기간 밖의 일정은 넣지 마세요. 구체적인 운동 방법과 쉬는 시간을 메모에 설명하고 준비·정리 운동까지 포함해 한 번에 가능한 시간을 넘기지 마세요. 운동량을 매주 자동으로 늘리지 마세요. 정보가 부족하면 먼저 질문해 주세요. 계획과 달력 저장은 제가 확인한 다음에 할게요.`;
}
// Display-only summary of a starter request. The stored/sent message keeps the exact
// prompt format that starterContext and the server parser rely on.
// Only messages with the generated header, known labelled lines in order and the
// generated instruction tail are recognised; anything else is shown unchanged.
const STARTER_HEAD=/^처음 운동을 시작하려고 해요\. 아래 선택을 바탕으로 (1|2|4)주 입문 계획을 함께 설계해 주세요\.\n/;
const STARTER_TAIL='\n답변은 “전체 계획 방향”과 “주차별 실천 안내”로 구분해 주세요.';
const STARTER_FIELDS=[['하고 싶은 운동','sport'],['운동 목적','goal'],['운동 장소','place'],['경험','experience'],['한 번에 가능한 시간','minutes'],['시작 날짜','date'],['가능한 요일','days'],['시작 시각','time'],['고려할 점','note']];
const NO_NOTE='아직 따로 적은 내용 없음';
export function starterRequest(message) {
 if(typeof message!=='string'||message.length>4000)return null;
 const text=message.replace(/\r\n/g,'\n'),head=text.match(STARTER_HEAD);
 if(!head)return null;
 // Earlier stored versions may word the instruction differently but always start it with "답변은".
 let tail=text.lastIndexOf(STARTER_TAIL);
 if(tail<0)tail=text.lastIndexOf('\n답변은 ');
 if(tail<0)return null;
 const fields={};let order=-1;
 for(const line of text.slice(head[0].length,tail).split('\n')){
  const index=STARTER_FIELDS.findIndex(([label])=>line.startsWith(label+': '));
  if(order===STARTER_FIELDS.length-1){fields.note+='\n'+line;continue;} // multi-line note
  if(index===order+1){fields[STARTER_FIELDS[index][1]]=line.slice(STARTER_FIELDS[index][0].length+2).trim();order=index;continue;}
  return null;
 }
 const date=fields.date?.match(/^(\d{4})-(\d{2})-(\d{2})(?: \(한국시간\))?$/);
 if(order!==STARTER_FIELDS.length-1||!fields.sport||!date)return null;
 const note=fields.note?.trim();
 return {weeks:Number(head[1]),sport:fields.sport,goal:fields.goal||'',place:fields.place||'',minutes:fields.minutes||'',
  date:`${date[1]}-${date[2]}-${date[3]}`,days:fields.days||'',time:fields.time||'',note:note&&note!==NO_NOTE?note:''};
}
export function starterSummary(message) {
 const request=starterRequest(message);
 if(!request)return null;
 const sport=request.sport==='아직 모르겠어요'?'운동 종류는 추천받기':request.sport;
 const start=`${Number(request.date.slice(5,7))}월 ${Number(request.date.slice(8))}일 시작`;
 const lines=[`${sport} · ${request.weeks}주 맞춤 계획 요청`,
  [request.goal,request.place].filter(Boolean).join(' · '),
  [request.days&&`${request.days}${request.time?` ${request.time}`:''}`,request.minutes&&`한 번 ${request.minutes}`,start].filter(Boolean).join(' · ')];
 if(request.note)lines.push(`고려할 점: ${request.note}`);
 return lines.filter(Boolean).join('\n');
}
// After a starter request: proposals → existing review screen, questions only → conversation.
export function starterDestination(turn) {
 const id=turn?.id!=null&&/^[A-Za-z0-9-]{1,64}$/.test(String(turn.id))?String(turn.id):null;
 const proposals=(Array.isArray(turn?.proposals)?turn.proposals.length:0)+(Array.isArray(turn?.meal_proposals)?turn.meal_proposals.length:0);
 return id&&proposals>0?{to:'/coach?view=chat&review='+encodeURIComponent(id),reviewId:id}:{to:'/coach?view=chat',reviewId:null};
}
// What the user sees for a stored conversation message.
export function turnDisplayMessage(message) {return starterSummary(message)??(typeof message==='string'?message:'');}

export function proposalWeek(date, start) {
 return Math.max(1,Math.floor((Date.parse(date+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/604800000)+1);
}
