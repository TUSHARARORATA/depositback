import test from 'node:test';
import assert from 'node:assert/strict';
import { createGemini } from '../lib/gemini.mjs';
const good = { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] }) };
const wait = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); signal.addEventListener('abort', () => { clearTimeout(t); no(new Error('stopped')); }); });
test('a slow model is overtaken by the next one', async () => {
  const g = createGemini('k', async (url, { signal }) => { if (url.includes('slow')) await wait(5000, signal); return good; }, 10);
  const r = await g({ models: ['slow', 'quick'], schema: {}, contents: [] }); assert.equal(r.model, 'quick'); assert.equal(r.json.a, 1);
});
test('a failed model moves on at once; all failing gives an error', async () => {
  const g = createGemini('k', async url => url.includes('bad') ? { ok: false, status: 503, json: async () => ({}) } : good, 5000);
  assert.equal((await g({ models: ['bad', 'ok'], contents: [] })).model, 'ok');
  await assert.rejects(g({ models: ['bad1', 'bad2'], contents: [] }), /bad2: 503/);
});
test('the time limit stops everything', async () => {
  const g = createGemini('k', async (url, { signal }) => { await wait(5000, signal); return good; }, 5);
  await assert.rejects(g({ models: ['a', 'b'], contents: [], timeoutMs: 40 }));
});
