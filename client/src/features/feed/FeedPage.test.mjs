import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {transformWithOxc} from 'vite';
import {queryKeys} from '../../shared/queryKeys.js';

// Render the real feed and reaction controls with a synthetic query cache.
// These substitutes prevent account, API, image and database access.
const dataUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const blocked = `() => { throw new Error('Live data is forbidden in this test'); }`;
const substitutes = {
  '../auth/index.js': dataUrl(`export const useAuth=()=>({user:{id:'test-reader'}});`),
  '../../shared/supabaseClient.js': dataUrl(`export const supabase=new Proxy({}, {get:${blocked}});`),
  './posts.js': dataUrl(`export const KINDS={free:'자유'}; export const feedContext=${blocked}; export const loadPosts=${blocked};`),
  '../crews/crews.js': dataUrl(`export const SPORTS={running:'러닝'};`),
  './PostImage.jsx': dataUrl(`export const PostImage=()=>null; export const usePostImages=()=>({data:{},isFetching:false});`),
  '../../shared/CrewMark.jsx': dataUrl(`export default ()=>null;`),
  './PostAuthor.jsx': dataUrl(`export default ()=>null;`),
  './FeedSidebar.jsx': dataUrl(`export default ()=>null;`),
};
async function compile(file) {
  const sourceUrl = new URL(file, import.meta.url);
  const source = (await readFile(sourceUrl, 'utf8')).replace(/import\s+['"][^'"]+\.css['"];?/g, '');
  const transformed = await transformWithOxc(source, sourceUrl.pathname, {jsx:{runtime:'automatic'}});
  return dataUrl(transformed.code.replace(/\bfrom\s+(['"])([^'"]+)\1/g, (_, quote, specifier) => {
    const url = substitutes[specifier] || (specifier.startsWith('.') ? new URL(specifier, sourceUrl).href : import.meta.resolve(specifier));
    return `from ${JSON.stringify(url)}`;
  }) + `\n//# sourceURL=${sourceUrl.href}?render-test`);
}
substitutes['./FeedCardTools.jsx'] = await compile('./FeedCardTools.jsx');
const {default: FeedPage} = await import(await compile('./FeedPage.jsx'));
const post = {id:71, author_id:'test-author', kind:'free', content:'긴 운동 이야기입니다. '.repeat(30), visibility:'public', created_at:'2026-12-02T00:00:00Z'};
const summaryKey = queryKeys.socialSummary('test-reader', [post.id]);
const available = {[post.id]:{likes:3, comments:2, liked:true}};

function renderSummary(state) {
  const client = new QueryClient({defaultOptions:{queries:{retry:false,retryOnMount:false,refetchOnMount:false,gcTime:Infinity}}});
  client.setQueryData(queryKeys.feedContext('test-reader', null), {canWrite:false});
  client.setQueryData(queryKeys.postList('test-reader', null, ''), {pages:[{rows:[post],next:null}],pageParams:[null]});
  const query = client.getQueryCache().build(client, {queryKey:summaryKey});
  query.setState({status:'pending',fetchStatus:'fetching',data:undefined,error:null,errorUpdatedAt:0,...state});
  try {
    return renderToStaticMarkup(createElement(QueryClientProvider, {client}, createElement(StaticRouter, {location:'/feed'}, createElement(FeedPage))));
  } finally { client.clear(); }
}
const retryButton = html => html.match(/<button[^>]*class="subtle-button feed-reaction-retry"[^>]*>[^<]*<\/button>/)?.[0];
const likeButton = html => html.match(/<button[^>]*class="reaction-button"[^>]*>/)?.[0];

test('a slow first summary load keeps navigation and placeholders without a retry', () => {
  const html = renderSummary();
  assert.equal(retryButton(html), undefined);
  assert.match(html, /반응을 불러오는 중이에요/);
  assert.match(likeButton(html), /disabled/);
  assert.match(html, /href="\/feed\/71#comments"/);
  assert.equal((html.match(/전체 보기 →/g) || []).length, 1);
  assert.doesNotMatch(html, /이야기 전체 보기/);
});

test('failed or unavailable summaries expose retry while keeping comments accessible', () => {
  for (const state of [
    {status:'error',fetchStatus:'idle',error:new Error('Synthetic failure'),errorUpdatedAt:1},
    {status:'success',fetchStatus:'idle',data:null},
    {status:'success',fetchStatus:'idle',data:{}},
  ]) {
    const html = renderSummary(state);
    assert.match(retryButton(html), /반응 다시 불러오기/);
    assert.doesNotMatch(retryButton(html), /disabled/);
    assert.match(likeButton(html), /disabled/);
    assert.match(html, /href="\/feed\/71#comments"/);
  }
});

test('retrying after a failure or unavailable result keeps one disabled progress button', () => {
  for (const state of [
    {status:'pending',fetchStatus:'fetching',errorUpdatedAt:1},
    {status:'success',fetchStatus:'fetching',data:null},
  ]) {
    const html = renderSummary(state);
    assert.match(retryButton(html), /disabled/);
    assert.match(retryButton(html), /반응 불러오는 중…/);
    assert.equal((html.match(/feed-reaction-retry/g) || []).length, 1);
  }
});

test('a recovered summary restores counts and like action without a retry', () => {
  const html = renderSummary({status:'success',fetchStatus:'idle',data:available,errorUpdatedAt:1});
  assert.equal(retryButton(html), undefined);
  assert.doesNotMatch(likeButton(html), /disabled/);
  assert.match(likeButton(html), /aria-pressed="true"/);
  assert.match(html, />댓글 2<\/a>/);
});

test('cached counts stay visible during refresh or failure, without an unsafe like toggle', () => {
  for (const state of [
    {status:'success',fetchStatus:'fetching',data:available},
    {status:'error',fetchStatus:'idle',data:available,error:new Error('Synthetic refresh failure'),errorUpdatedAt:1},
  ]) {
    const html = renderSummary(state);
    assert.match(html, />댓글 2<\/a>/);
    assert.match(likeButton(html), /aria-pressed="true"/);
    assert.match(likeButton(html), /disabled/);
    assert.equal(Boolean(retryButton(html)), state.status === 'error');
  }
});

test('cached failure keeps progress during retry and clears it after newer data arrives', () => {
  const failed = renderSummary({status:'error',fetchStatus:'idle',data:available,dataUpdatedAt:10,error:new Error('Synthetic failure'),errorUpdatedAt:20});
  assert.match(retryButton(failed), /반응 다시 불러오기/);
  assert.doesNotMatch(retryButton(failed), /disabled/);

  const retrying = renderSummary({status:'success',fetchStatus:'fetching',data:available,dataUpdatedAt:10,error:null,errorUpdatedAt:20});
  assert.match(retryButton(retrying), /disabled/);
  assert.match(retryButton(retrying), /반응 불러오는 중…/);
  assert.match(retrying, />댓글 2<\/a>/);
  assert.match(likeButton(retrying), /disabled/);

  for (const fetchStatus of ['idle','fetching']) {
    const recovered = renderSummary({status:'success',fetchStatus,data:available,dataUpdatedAt:30,error:null,errorUpdatedAt:20});
    assert.equal(retryButton(recovered), undefined);
    assert.match(recovered, />댓글 2<\/a>/);
  }
});
