import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient } from '@tanstack/react-query';
import { transformWithOxc } from 'vite';
import { queryKeys } from '../../shared/queryKeys.js';

// Render actual components with synthetic records; live account/API access is forbidden.
const originalFetch = globalThis.fetch;
globalThis.fetch = () => { throw new Error('Live API access is forbidden in this test'); };
after(() => { globalThis.fetch = originalFetch; });
const dataUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const blocked = `() => { throw new Error('Live database access is forbidden in this test'); }`;
const substitutes = {
  '../../shared/supabaseClient.js': dataUrl(`export const supabase=new Proxy({}, {get:${blocked}});`),
};
async function compile(file) {
  const sourceUrl = new URL(file, import.meta.url);
  const source = (await readFile(sourceUrl, 'utf8')).replace(/import\s+['"][^'"]+\.css['"];?/g, '');
  const transformed = await transformWithOxc(source, sourceUrl.pathname, { jsx: { runtime: 'automatic' } });
  return dataUrl(transformed.code.replace(/\bfrom\s+(['"])([^'"]+)\1/g, (_, quote, specifier) => {
    const url = substitutes[specifier] || (specifier.startsWith('.') ? new URL(specifier, sourceUrl).href : import.meta.resolve(specifier));
    return `from ${JSON.stringify(url)}`;
  }) + `\n//# sourceURL=${sourceUrl.href}?render-test`);
}
substitutes['../../shared/ui.jsx'] = await compile('../../shared/ui.jsx');
substitutes['../../shared/SportIcon.jsx'] = await compile('../../shared/SportIcon.jsx');
const { default: ActivityMonthView } = await import(await compile('./ActivityMonthView.jsx'));

const rows = [
  { id: 1, sport: 'running', performed_on: '2026-12-01', duration_sec: 600, distance_m: 1000 },
  { id: 2, sport: 'running', performed_on: '2026-12-01', duration_sec: 1200, distance_m: 2000 },
  { id: 3, sport: 'gym', performed_on: '2026-12-02', duration_sec: 1800, distance_m: null },
];
const base = {
  month: '2026-12', today: '2026-12-02', filters: { sport: '', from: '', to: '' },
  log: { data: rows, isPending: false, isError: false, isFetching: false, refetch() {} },
  onMonthChange() {}, onFilter() {},
};
const render = (props = {}) => renderToStaticMarkup(createElement(ActivityMonthView, { ...base, ...props }));
const totals = html => html.match(/<dl class="activity-month-totals">[\s\S]*?<\/dl>/)?.[0];
const dateButtons = html => html.match(/<button[^>]*aria-label="\d{4}-\d{2}-\d{2}[^>]*>/g) || [];
function nodes(element, predicate) {
  if (!element || typeof element !== 'object') return [];
  const children = [].concat(element.props?.children || []);
  return [...(predicate(element) ? [element] : []), ...children.flat(Infinity).flatMap(child => nodes(child, predicate))];
}

test('ready monthly records render active days, actual duration and per-sport record counts', () => {
  const html = render();
  assert.match(totals(html), /<strong>2<\/strong><span>일<\/span>/);
  assert.match(totals(html), /1시간/);
  assert.doesNotMatch(totals(html), /<strong>3<\/strong>/);
  assert.match(html, /aria-label="2026년 12월 종목별 운동 횟수"/);
  assert.match(html, /<strong>2<small>회<\/small><\/strong>/);
  assert.match(html, /<strong>1<small>회<\/small><\/strong>/);
  assert.match(html, /aria-label="2026-12-01, 운동 2회"/);
  assert.doesNotMatch(html, /기록이 없어요|기록 확인 중|칼로리|점수/);
});

test('loading uses unknown totals and disabled dates instead of zero or an empty-month claim', () => {
  const html = render({ log: { ...base.log, data: undefined, isPending: true, isFetching: true } });
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /role="status">운동한 날을 모으고 있어요/);
  assert.match(totals(html), /<strong>—<\/strong>/);
  assert.doesNotMatch(totals(html), /<strong>0<\/strong>|0분/);
  assert.doesNotMatch(html, /기록이 없어요|운동 기록 없음|activity-month-sports/);
  assert.equal(dateButtons(html).length, 31);
  for (const button of dateButtons(html)) {
    assert.match(button, /disabled/);
    assert.match(button, /기록 확인 중/);
  }
});

test('errors hide cached totals and empty claims while exposing a retry with the correct busy state', () => {
  for (const data of [undefined, [], rows]) {
    for (const isFetching of [false, true]) {
      const log = { ...base.log, data, isError: true, isFetching };
      const html = render({ log });
      assert.match(html, /role="alert"/);
      assert.match(html, /월별 기록을 불러오지 못했어요/);
      assert.match(totals(html), /<strong>—<\/strong>/);
      assert.doesNotMatch(totals(html), /<strong>[0-9]+<\/strong>|0분|1시간/);
      assert.doesNotMatch(html, /기록이 없어요|운동 기록 없음|activity-month-sports/);
      for (const button of dateButtons(html)) assert.match(button, /disabled/);
      const retry = html.match(/<button[^>]*>다시 불러오기<\/button>/)?.[0];
      assert.ok(retry);
      assert.equal(retry.includes('disabled'), isFetching);
    }
  }
  let retries = 0;
  const tree = ActivityMonthView({ ...base, log: { ...base.log, isError: true, refetch: () => { retries += 1; } } });
  nodes(tree, node => node.props?.children === '다시 불러오기')[0].props.onClick();
  assert.equal(retries, 1);
});

test('calendar aligns to Monday and exposes selected/current dates while preserving sport on selection', () => {
  let selected;
  const props = { ...base, filters: { sport: 'running', from: '2026-12-01', to: '2026-12-01' }, onFilter: value => { selected = value; } };
  const html = render(props);
  const dates = dateButtons(html);
  assert.match(dates[0], /aria-pressed="true"/);
  assert.match(dates[0], /aria-controls="activity-history"/);
  assert.match(dates[1], /aria-current="date"/);
  assert.doesNotMatch(dates[1], /disabled/);
  assert.match(dates[2], /disabled/);
  const tree = ActivityMonthView(props);
  const calendar = nodes(tree, node => node.props?.className === 'activity-month-days')[0];
  const cells = calendar.props.children.flat(Infinity);
  assert.equal(cells[0].type, 'span');
  assert.equal(cells[0].props['aria-hidden'], 'true');
  assert.equal(cells[1].type, 'button');
  assert.match(cells[1].props['aria-label'], /^2026-12-01,/);
  cells[2].props.onClick();
  assert.deepEqual(selected, { sport: 'running', from: '2026-12-02', to: '2026-12-02' });
});

test('empty months render real zeroes with usable month and record-range actions', () => {
  let selected;
  let moved;
  const props = {
    ...base, month: '2024-02', log: { ...base.log, data: [] },
    filters: { sport: 'swimming', from: '', to: '' },
    onFilter: value => { selected = value; }, onMonthChange: value => { moved = value; },
  };
  const html = render(props);
  assert.match(totals(html), /<strong>0<\/strong>/);
  assert.match(totals(html), /0분/);
  assert.match(html, /이 달에 남긴 수영 기록이 없어요/);
  assert.doesNotMatch(html, /activity-month-sports/);
  assert.equal(dateButtons(html).length, 29);
  for (const button of dateButtons(html)) assert.doesNotMatch(button, /disabled/);
  const tree = ActivityMonthView(props);
  nodes(tree, node => node.props?.children === '이 달 기록 보기')[0].props.onClick();
  assert.deepEqual(selected, { sport: 'swimming', from: '2024-02-01', to: '2024-02-29' });
  nodes(tree, node => node.props?.['aria-label'] === '다음 달')[0].props.onClick();
  assert.equal(moved, '2024-03');
  const current = ActivityMonthView(base);
  assert.equal(nodes(current, node => node.props?.['aria-label'] === '다음 달')[0].props.disabled, true);
  const earliest = ActivityMonthView({ ...props, month: '1900-01' });
  assert.equal(nodes(earliest, node => node.props?.['aria-label'] === '이전 달')[0].props.disabled, true);
});

test('monthly caches separate members, months and sports and invalidate with the existing activity prefix', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const ownKeys = [
    queryKeys.activityMonth('owner', '2026-12', ''),
    queryKeys.activityMonth('owner', '2026-11', ''),
    queryKeys.activityMonth('owner', '2026-12', 'gym'),
    queryKeys.activityList('owner', { sport: '', from: '', to: '' }),
  ];
  const otherKey = queryKeys.activityMonth('other', '2026-12', '');
  try {
    ownKeys.forEach((key, index) => client.setQueryData(key, { sample: index }));
    client.setQueryData(otherKey, { sample: 'other' });
    assert.equal(client.getQueryCache().getAll().length, 5);
    ownKeys.forEach((key, index) => assert.deepEqual(client.getQueryData(key), { sample: index }));
    await client.invalidateQueries({ queryKey: queryKeys.activitiesRoot('owner'), refetchType: 'none' });
    for (const key of ownKeys) assert.equal(client.getQueryState(key).isInvalidated, true);
    assert.equal(client.getQueryState(otherKey).isInvalidated, false);
    assert.deepEqual(client.getQueryData(otherKey), { sample: 'other' });
  } finally { client.clear(); }
});
