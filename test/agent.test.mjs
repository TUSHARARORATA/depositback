import test from 'node:test';
import assert from 'node:assert/strict';
import { runAgent, cleanFinding } from '../lib/agent.mjs';
const pic = { mimeType: 'image/jpeg', data: 'AAAA' }, room = { id: 'kitchen', name: 'Kitchen', before: pic, after: pic };
const input = { agreement: { text: 'Deposit 100000' }, rooms: [room], claimsText: 'Counter 9000', language: 'en' };
const lease = { tenant: 'A', landlord: 'B', address: '', rent: 20000, deposit: 100000, moveIn: '2025-01-01', moveOut: '2026-01-01', refundDays: 7, fixedCharges: [], clauses: [{ clause: '1', quote: 'not in the text', meaning: '' }] };
const finding = { item: 'Burn', kind: 'countertop', before: 'clean', after: 'burnt', visibleInBefore: false, category: 'damage', severity: 'moderate', confidence: 0.9, box: [1, 1, 50, 50] };
const jsonFor = schema => schema.properties?.deposit ? lease : schema.properties?.request ? { request: 'bad', reminder: 'bad', notice: 'bad' }
  : schema.items?.properties?.findingIds ? [{ label: 'Counter', amount: 9000, findingIds: ['kitchen-1', 'made-up'] }, { label: 'Invented', amount: 777, findingIds: [] }] : [finding];
const call = (...names) => ({ content: { role: 'model', parts: [] }, calls: names.map(name => ({ name, args: { room_id: 'kitchen', why: 'x' } })) });
async function go(plan) {
  const events = [];
  const generate = async o => { if (o.schema) return { json: jsonFor(o.schema) }; const p = plan.shift(); if (!p) throw new Error('busy'); return p; };
  const st = await runAgent({ input, generate, emit: e => events.push(e), today: '2026-01-02' });
  return { st, events };
}
test('planner drives the tools; bad letters fall back to the template', async () => {
  const { st, events } = await go([call('read_agreement', 'compare_room'), call('check_landlord_claims'), call('calculate_settlement'), call('write_letters')]);
  assert.equal(st.letters.source, 'template'); assert.equal(st.claims.length, 1); assert.deepEqual(st.claims[0].findingIds, ['kitchen-1']);
  assert.equal(st.lease.clauses[0].exact, false); assert.ok(events.filter(e => e.by).every(e => e.by === 'agent')); assert.equal(events.at(-1).type, 'done');
});
test('wrong order is blocked by code', async () => {
  const { events } = await go([call('calculate_settlement'), call('write_letters')]);
  assert.equal(events.filter(e => e.status === 'blocked').length, 2);
});
test('safety net finishes when the planner fails', async () => {
  const { st, events } = await go([]);
  assert.ok(st.settlement.refund > 0); assert.ok(events.some(e => e.by === 'safety net'));
});
test('a defect seen at move-in is never charged', () => {
  assert.equal(cleanFinding({ ...finding, visibleInBefore: true }, room, 'x').category, 'pre_existing');
  assert.equal(cleanFinding({ ...finding, box: [9, 9, 1, 1] }, room, 'x').box, null);
});
