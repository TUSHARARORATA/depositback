import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, limiter, checkInput } from '../server.mjs';
const listen = app => new Promise(ok => app.listen(0, () => ok(`http://localhost:${app.address().port}`)));
const pic = { mimeType: 'image/jpeg', data: 'AAAA' }, good = { agreement: { text: 'x' }, rooms: [{ name: 'K', before: pic, after: pic }] };
test('serves the page and shared code, hides everything else', async () => {
  const app = createApp({}), url = await listen(app);
  const code = async p => (await fetch(url + p)).status;
  assert.deepEqual(await Promise.all(['/', '/lib/rules.mjs', '/sample/agreement.txt', '/lib/gemini.mjs', '/..%2fserver.mjs', '/%2e%2e/package.json', '/nope'].map(code)), [200, 200, 200, 404, 404, 404, 404]);
  const r = await fetch(url + '/api/agent', { method: 'POST', body: JSON.stringify(good) }); assert.equal(r.status, 503);
  app.close();
});
test('bad input is refused', () => {
  assert.throws(() => checkInput({ ...good, rooms: [] })); assert.throws(() => checkInput({ ...good, agreement: {} }));
  assert.throws(() => checkInput({ ...good, rooms: [{ before: { mimeType: 'text/html', data: 'AAAA' }, after: pic }] })); assert.equal(checkInput(good).rooms[0].id, 'room1');
});
test('limits runs per visitor and per day', () => {
  const l = limiter({ perVisitor: 1, perDay: 2, now: () => 1e12 });
  assert.deepEqual([l('a'), l('a'), l('b'), l('c')], [true, false, true, false]);
});
