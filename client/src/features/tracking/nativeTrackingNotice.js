// Only a running measurement needs attention outside the records area.
// Finished measurements belong to the record entry, not a page-wide banner.
export function nativeTrackingNotice(status, pathname) {
  if (pathname === '/activities/track') return null;
  if (status === 'waiting') return { kind: 'active', title: 'GPS 위치 확인 중', action: '측정 화면' };
  if (status === 'running') return { kind: 'active', title: 'GPS 측정 중', action: '측정 화면' };
  return null;
}

export function nativeTrackingEntry(status) {
  if (status === 'done') return {tag:'저장 대기',title:'GPS 결과 확인',detail:'측정한 경로와 시간을 기록으로 남겨요.',action:'이어서 저장하기'};
  if (status === 'running' || status === 'waiting') return {tag:status==='waiting'?'위치 확인 중':'측정 중',title:'GPS 측정으로 돌아가기',detail:'진행 중인 운동을 확인해요.',action:'측정 화면 열기'};
  return {tag:'지금 밖에서 운동한다면',title:'GPS 측정 시작',detail:'러닝 · 걷기 · 자전거의 경로와 시간',action:'종목 선택하기'};
}
