import test from 'node:test';
import assert from 'node:assert/strict';
import {starterPrompt,firstWeekLabel,starterContext,proposalWeek,starterSummary,turnDisplayMessage,starterDestination} from './starterPlan.js';
test('첫 상담은 가능한 요일이 없으면 전송하지 않는다',()=>{assert.throws(()=>starterPrompt({days:[]}),/요일/);});
test('선택한 기간·요일·제약을 보존하고 전체 기간을 저장 가능하도록 요청한다',()=>{const message=starterPrompt({sport:'러닝',goal:'습관',place:'야외',minutes:'20',weeks:'4',days:['월','수'],date:'2026-10-26',time:'19:00',note:'야근으로 짧게'});for(const value of ['4주','월, 수','20분','2026-10-26','19:00','야근으로 짧게','28일','제가 확인'])assert.ok(message.includes(value));assert.ok(message.length<=2000);});

test('첫 주 안내는 월·연도 경계에서도 7일이며 입문 대화만 구분한다',()=>{
 assert.equal(firstWeekLabel('2026-12-29'),'12월 29일 — 1월 4일');
 assert.equal(starterContext('일반 운동 질문'),null);
 const message=starterPrompt({sport:'걷기',goal:'습관',place:'야외',minutes:'20',weeks:'2',days:['월'],date:'2026-10-26',time:'19:00',note:''});
 assert.deepEqual(starterContext(message),{weeks:2,date:'2026-10-26',range:'10월 26일 — 11월 8일'});
 assert.match(message,/전체 계획 방향/);assert.match(message,/주차별 실천 안내/);
});

test('starter 메시지는 내부 지시문 없이 선택 요약으로만 표시하고 원본 형식은 유지한다',()=>{
 const form={sport:'걷기',goal:'운동 습관 만들기',place:'집 근처 야외',minutes:'20',weeks:'2',days:['월','수'],date:'2026-12-07',time:'19:00',note:''};
 const message=starterPrompt(form);
 assert.deepEqual(starterContext(message),{weeks:2,date:'2026-12-07',range:'12월 7일 — 12월 20일'},'server/week parser input unchanged');
 const summary=starterSummary(message);
 assert.equal(summary,'걷기 · 2주 맞춤 계획 요청\n운동 습관 만들기 · 집 근처 야외\n월, 수 19:00 · 한 번 20분 · 12월 7일 시작');
 for(const hidden of ['plans','최대 28개','답변은','초보자','한국시간'])assert.ok(!summary.includes(hidden),hidden);
 assert.equal(turnDisplayMessage(message),summary);
 const noted=starterSummary(starterPrompt({...form,sport:'아직 모르겠어요',note:'무릎이 약해요\n계단은 피하고 싶어요'}));
 assert.match(noted,/^운동 종류는 추천받기 · 2주/);
 assert.match(noted,/고려할 점: 무릎이 약해요\n계단은 피하고 싶어요$/);
 assert.equal(starterSummary(message.replace(/\n/g,'\r\n')),summary,'stored CRLF messages are recognised');
});
test('일반 대화는 숨기거나 바꾸지 않는다',()=>{
 const own=['처음 운동을 시작하려고 해요. 뭐부터 할까요?',
  '처음 운동을 시작하려고 해요. 아래 선택을 바탕으로 2주 입문 계획을 함께 설계해 주세요.\n하고 싶은 운동: 걷기\n시작 날짜: 2026-12-07 (한국시간)\n그리고 제 질문은 따로 있어요\n답변은 짧게',
  '처음 운동을 시작하려고 해요. 아래 선택을 바탕으로 3주 입문 계획을 함께 설계해 주세요.\n하고 싶은 운동: 걷기\n시작 날짜: 2026-12-07\n답변은 짧게',
  '처음 운동을 시작하려고 해요. 아래 선택을 바탕으로 2주 입문 계획을 함께 설계해 주세요.\n하고 싶은 운동: 걷기\n시작 날짜: 2026-12-07',
  '오늘 저녁 추천해줘',''];
 for(const message of own){assert.equal(starterSummary(message),null);assert.equal(turnDisplayMessage(message),message);}
 assert.equal(turnDisplayMessage(undefined),'');
});

test('선택 항목이 빠진 일반 메시지는 요약하지 않고 특이사항의 줄바꿈과 지시 표현은 유지한다',()=>{
 const form={sport:'걷기',goal:'습관',place:'야외',minutes:'20',weeks:'2',days:['월'],date:'2026-12-07',time:'19:00',note:'가끔 야근해요\n답변은 짧게 부탁해요\n운동 목적: 컨디션 회복'};
 const message=starterPrompt(form);
 assert.match(starterSummary(message),/고려할 점: 가끔 야근해요\n답변은 짧게 부탁해요\n운동 목적: 컨디션 회복$/);
 for(const line of ['운동 목적: 습관\n','경험: 처음 시작하는 초보자\n','시작 시각: 19:00\n'])assert.equal(starterSummary(message.replace(line,'')),null);
});

test('계획 제안이 있으면 검토 화면, 추가 질문뿐이면 대화로 간다',()=>{
 const id='9b2f7c1e-3a4d-4e5f-8a6b-7c8d9e0f1a2b';
 assert.deepEqual(starterDestination({id,proposals:[{}]}),{to:'/coach?view=chat&review='+id,reviewId:id});
 assert.deepEqual(starterDestination({id,proposals:[],meal_proposals:[{}]}),{to:'/coach?view=chat&review='+id,reviewId:id});
 for(const turn of [{id,proposals:[]},{id},{id:'../x',proposals:[{}]},null])assert.deepEqual(starterDestination(turn),{to:'/coach?view=chat',reviewId:null});
});

test('4주 범위와 주차 구분은 연도 경계를 처리한다',()=>{assert.equal(firstWeekLabel('2026-12-29',4),'12월 29일 — 1월 25일');assert.equal(proposalWeek('2027-01-05','2026-12-29'),2);assert.equal(proposalWeek('2027-01-25','2026-12-29'),4);});
