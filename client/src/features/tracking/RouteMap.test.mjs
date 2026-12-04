import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {transformWithOxc} from 'vite';

// Render the real component without a browser, map key, network or GPS data.
const sourceUrl = new URL('./RouteMap.jsx', import.meta.url);
const require = createRequire(import.meta.url);
const source = (await readFile(sourceUrl, 'utf8'))
  .replace("import './tracking.css';", '')
  .replaceAll('import.meta.env', '({})');
const transformed = await transformWithOxc(source, sourceUrl.pathname, {jsx:{runtime:'automatic'}});
const code = transformed.code.replace(/\bfrom\s+(['"])([^'"]+)\1/g, (_, quote, specifier) => {
  const url = specifier.startsWith('.') ? new URL(specifier, sourceUrl) : pathToFileURL(require.resolve(specifier));
  return `from ${JSON.stringify(url.href)}`;
});
const {default: RouteMap} = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const render = points => renderToStaticMarkup(createElement(RouteMap, {points}));

test('an empty GPS result explains missing positions without a map failure or retry', () => {
  const html = render([]);
  assert.match(html, /수집된 위치가 없어 지도를 표시할 수 없어요/);
  assert.match(html, /role="status"/);
  assert.doesNotMatch(html, /지도를 불러오지 못해|지도 다시 불러오기|route-map|aria-busy="true"/);
});

test('unusable GPS input does not leave an empty map loading indefinitely', () => {
  for (const points of [null, [[NaN, 127, 1]]]) {
    assert.match(render(points), /수집된 위치가 없어 지도를 표시할 수 없어요/);
  }
});

test('one collected position retains its map while a moving route keeps the route label', () => {
  const position = render([[37.5, 127, 1]]);
  assert.match(position, /class="route-map"/);
  assert.match(position, /GPS 수집 위치 지도/);
  assert.doesNotMatch(position, /수집된 위치가 없어/);
  const route = render([[37.5, 127, 1], [37.501, 127.001, 1001]]);
  assert.match(route, /GPS 운동 경로 지도/);
});
