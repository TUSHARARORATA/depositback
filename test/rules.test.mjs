import test from 'node:test';
import assert from 'node:assert/strict';
import { settle, fairCost, monthsBetween } from '../lib/rules.mjs';
const lease = { deposit: 150000, rent: 30000, moveIn: '2025-01-15', moveOut: '2026-12-15', fixedCharges: [{ label: 'Painting', amount: 15000, clause: '7' }] };
const f = (id, category, o = {}) => ({ id, item: id, room: 'Kitchen', kind: 'countertop', severity: 'moderate', confidence: 0.9, category, ...o });

test('months are whole months', () => { assert.equal(monthsBetween('2025-01-15', '2026-12-15'), 23); assert.equal(monthsBetween('2025-01-15', '2025-02-14'), 0); assert.equal(monthsBetween('', '2026-01-01'), 0); });
test('older items cost less, but never below 20%', () => {
  assert.deepEqual(fairCost({ kind: 'countertop', severity: 'moderate' }, 0), { low: 3000, high: 7000, valueLeft: 100 });
  assert.equal(fairCost({ kind: 'wall_paint', severity: 'major' }, 500).valueLeft, 20);
});
test('only new damage, fixed charges and dues are deducted', () => {
  const s = settle({ lease, dues: 1000, findings: [f('a', 'damage'), f('b', 'wear'), f('c', 'pre_existing')] });
  assert.equal(s.damageTotal, s.lines[0].amount); assert.equal(s.lines[1].amount + s.lines[2].amount, 0);
  assert.equal(s.refund, 150000 - 15000 - 1000 - s.damageTotal);
});
test('unsure findings are not charged until confirmed', () => {
  assert.equal(settle({ lease, findings: [f('a', 'damage', { confidence: 0.4 })] }).damageTotal, 0);
  assert.ok(settle({ lease, findings: [f('a', 'damage', { confidence: 0.4, confirmed: true })] }).damageTotal > 0);
});
test('claims: pre-existing rejected, fixed charge capped, damage reduced, unknown rejected', () => {
  const s = settle({ lease, findings: [f('a', 'damage'), f('c', 'pre_existing')], claims: [
    { label: 'Tile', amount: 9000, findingIds: ['c'] }, { label: 'Paint', amount: 28000, findingIds: [], fixedChargeIndex: 0 },
    { label: 'Counter', amount: 60000, findingIds: ['a'] }, { label: 'Counter again', amount: 500, findingIds: ['a'] }, { label: 'Curtains', amount: 4000, findingIds: [] }] });
  assert.deepEqual(s.audit.map(a => a.verdict), ['reject', 'reduce', 'reduce', 'reject', 'reject']);
  assert.equal(s.audit[1].allowed, 15000);
});
test('never offers more than the landlord asked for', () => {
  const s = settle({ lease, findings: [f('a', 'damage'), f('b', 'damage')], claims: [{ label: 'x', amount: 1001, findingIds: ['a', 'b'] }] });
  assert.equal(s.damageTotal, 1001); assert.equal(s.audit[0].allowed, 1001);
});
test('refund is never negative', () => assert.equal(settle({ lease, dues: 9e6 }).refund, 0));
test('damage the landlord did not claim is not deducted', () => {
  const s = settle({ lease, findings: [f('a', 'damage'), f('b', 'damage')], claims: [{ label: 'x', amount: 90000, findingIds: ['a'] }] });
  assert.equal(s.lines[1].amount, 0); assert.equal(s.damageTotal, s.lines[0].amount);
});
