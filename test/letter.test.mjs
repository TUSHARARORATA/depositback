import test from 'node:test';
import assert from 'node:assert/strict';
import { amountsIn, checkLetter, templateLetters, icsReminder } from '../lib/letter.mjs';
import { settle } from '../lib/rules.mjs';
const lease = { deposit: 150000, rent: 30000, tenant: 'Asha', landlord: 'Mr Rao', moveIn: '2025-01-15', moveOut: '2026-12-15', fixedCharges: [{ label: 'Painting', amount: 15000, clause: '7' }] };
const s = settle({ lease, findings: [{ id: 'a', item: 'Burn', room: 'Kitchen', kind: 'countertop', severity: 'minor', confidence: 1, category: 'damage' }] });
test('reads amounts in English and Hindi', () => { assert.deepEqual(amountsIn('Rs 1,50,000 and ₹2,500 and 900 rupees'), [150000, 2500, 900]); assert.deepEqual(amountsIn('₹१,५०,००० और 500 रुपये'), [150000, 500]); });
test('templates pass their own check in both languages', () => { for (const l of ['en', 'hi']) for (const t of Object.values(templateLetters(lease, s, l, '2026-12-30'))) assert.deepEqual(checkLetter(t, lease, s), []); });
test('invented amounts, laws and placeholders are caught', () => {
  const good = templateLetters(lease, s, 'en', '2026-12-30').request;
  assert.equal(checkLetter(good + ' Pay Rs 99,999.', lease, s).length, 1);
  assert.equal(checkLetter(good + ' Under the Model Tenancy Act.', lease, s).length, 1);
  assert.equal(checkLetter(good + ' [Your name]', lease, s).length, 1);
  assert.equal(checkLetter('x'.repeat(100), lease, s).length, 1);
});
test('calendar file is valid', () => { const t = icsReminder({ date: '2026-12-31', refund: 1000, landlord: 'A; B' }); assert.match(t, /DTEND;VALUE=DATE:20270101/); assert.match(t, /A\\; B/); });
