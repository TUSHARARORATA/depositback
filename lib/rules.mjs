// The money rules. Pure code, no AI: same input, same answer. Runs on the server and in the browser.
// Costs are our own rough estimates in rupees (not quotes): [low, high] per severity.
// lifeMonths: how long the item normally lasts. Older items lose value, so the tenant pays less.
export const COSTS = {
  wall_paint:  { label: 'Wall paint',        minor: [500, 1500],  moderate: [2000, 5000], major: [6000, 12000],  lifeMonths: 36 },
  wall:        { label: 'Wall repair',       minor: [500, 1500],  moderate: [2000, 6000], major: [8000, 20000],  lifeMonths: 120 },
  tile:        { label: 'Tiles',             minor: [800, 2000],  moderate: [2000, 5000], major: [5000, 12000],  lifeMonths: 120 },
  countertop:  { label: 'Countertop',        minor: [1000, 2500], moderate: [3000, 7000], major: [8000, 18000],  lifeMonths: 120 },
  furniture:   { label: 'Furniture',         minor: [500, 1500],  moderate: [1500, 4000], major: [5000, 12000],  lifeMonths: 96 },
  door_window: { label: 'Door or window',    minor: [500, 1500],  moderate: [1500, 4000], major: [5000, 12000],  lifeMonths: 120 },
  plumbing:    { label: 'Plumbing',          minor: [400, 1200],  moderate: [1500, 4000], major: [5000, 12000],  lifeMonths: 96 },
  electrical:  { label: 'Electrical',        minor: [300, 1000],  moderate: [1000, 3000], major: [4000, 10000],  lifeMonths: 84 },
  floor:       { label: 'Floor',             minor: [500, 1500],  moderate: [2000, 6000], major: [8000, 20000],  lifeMonths: 120 },
  cleaning:    { label: 'Cleaning',          minor: [300, 1000],  moderate: [1000, 2500], major: [2500, 5000],   lifeMonths: null },
  other:       { label: 'Other',             minor: [300, 1000],  moderate: [1000, 3000], major: [3000, 8000],   lifeMonths: 96 },
};
export const KINDS = Object.keys(COSTS);
export const SEVERITIES = ['minor', 'moderate', 'major'];
export const CATEGORIES = ['wear', 'damage', 'pre_existing'];
export const MIN_CONFIDENCE = 0.6;   // below this, a finding is not charged until a person confirms it
const MIN_VALUE_LEFT = 0.2;          // an old item still keeps 20% of its value

const round100 = n => Math.round(n / 100) * 100;
const money = n => (Number.isFinite(+n) && +n > 0 ? Math.round(+n) : 0);

export function monthsBetween(from, to) {
  const a = new Date(from), b = new Date(to);
  if (isNaN(a) || isNaN(b) || b <= a) return 0;
  let m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  if (b.getUTCDate() < a.getUTCDate()) m--;
  return Math.max(0, m);
}

export function fairCost(finding, months) {
  const row = COSTS[finding.kind] || COSTS.other;
  const [low, high] = row[finding.severity] || row.minor;
  const left = row.lifeMonths ? Math.max(MIN_VALUE_LEFT, 1 - months / row.lifeMonths) : 1;
  return { low: round100(low * left), high: round100(high * left), valueLeft: Math.round(left * 100) };
}

export const needsCheck = f => !f.confirmed && f.confidence < MIN_CONFIDENCE;
const isCharged = f => f.category === 'damage' && !needsCheck(f);

export function settle({ lease, findings = [], claims = [], dues = 0 }) {
  const deposit = money(lease.deposit);
  const months = monthsBetween(lease.moveIn, lease.moveOut);
  const lines = findings.map(f => {
    const base = { id: f.id, item: f.item, room: f.room, category: f.category };
    if (needsCheck(f)) return { ...base, amount: 0, low: 0, high: 0, status: 'check', reason: 'The agent is not sure. Please check this photo yourself.' };
    if (f.category === 'pre_existing') return { ...base, amount: 0, low: 0, high: 0, status: 'free', reason: 'Already there in the move-in photo.' };
    if (f.category === 'wear') return { ...base, amount: 0, low: 0, high: 0, status: 'free', reason: 'Normal wear from living there.' };
    const c = fairCost(f, months);
    return { ...base, low: c.low, high: c.high, amount: round100((c.low + c.high) / 2), status: 'charged',
      reason: `New damage. Estimated repair, with ${c.valueLeft}% of the item's value left after ${months} months.` };
  });

  const fixed = (lease.fixedCharges || []).map(c => ({ label: c.label, amount: money(c.amount), clause: c.clause || null })).filter(c => c.amount);
  const usedFindings = new Set(), usedFixed = new Set();
  const audit = claims.map(c => {
    const amount = money(c.amount);
    const fx = Number.isInteger(c.fixedChargeIndex) && !usedFixed.has(c.fixedChargeIndex) ? fixed[c.fixedChargeIndex] : null;
    if (fx) {
      usedFixed.add(c.fixedChargeIndex);
      const allowed = Math.min(amount, fx.amount);
      return { label: c.label, amount, allowed, verdict: allowed < amount ? 'reduce' : 'accept',
        reason: `The agreement allows Rs ${fx.amount.toLocaleString('en-IN')} for this${fx.clause ? ` (clause ${fx.clause})` : ''}.` };
    }
    const matched = [...new Set(c.findingIds || [])].map(id => findings.find(f => f.id === id)).filter(Boolean);
    const damage = matched.filter(f => isCharged(f) && !usedFindings.has(f.id));
    if (damage.length) {
      damage.forEach(f => usedFindings.add(f.id));
      const own = lines.filter(l => damage.some(f => f.id === l.id));
      const fair = own.reduce((s, l) => s + l.amount, 0);
      const allowed = Math.min(amount, fair);
      if (allowed < fair) { // the landlord asked for less than our estimate: never offer more than was asked
        let left = allowed;
        own.forEach((l, i) => { l.amount = i === own.length - 1 ? left : Math.floor(allowed * l.amount / fair); left -= l.amount; l.reason += ' Limited to what the landlord asked for.'; });
      }
      return { label: c.label, amount, allowed, verdict: allowed < amount ? 'reduce' : 'accept',
        reason: allowed < amount ? 'There is new damage, but the claim is higher than a fair repair cost.' : 'Matches new damage in the photos.' };
    }
    const why = matched.some(needsCheck) ? ['check', 'The photo is not clear enough. Please check it yourself.']
      : matched.some(f => usedFindings.has(f.id)) ? ['reject', 'This damage is already covered by another item in the list.']
      : matched.some(f => f.category === 'pre_existing') && matched.some(f => f.category === 'wear') ? ['reject', 'Part of this was already there at move-in, and the rest is normal wear.']
      : matched.some(f => f.category === 'pre_existing') ? ['reject', 'This was already there in the move-in photo.']
      : matched.some(f => f.category === 'wear') ? ['reject', 'This is normal wear, not damage.']
      : ['reject', 'Nothing in the photos or the agreement supports this.'];
    return { label: c.label, amount, allowed: 0, verdict: why[0], reason: why[1] };
  });

  // If the landlord sent a list, only what they asked for can be deducted.
  if (claims.length) for (const l of lines) if (l.status === 'charged' && !usedFindings.has(l.id)) Object.assign(l, { amount: 0, low: 0, high: 0, status: 'free', reason: 'New damage, but the landlord did not ask for it.' });

  const damageTotal = lines.reduce((s, l) => s + l.amount, 0);
  const fixedTotal = fixed.reduce((s, c) => s + c.amount, 0);
  const deductions = Math.min(deposit, damageTotal + fixedTotal + money(dues));
  return {
    deposit, months, lines, fixed, audit, dues: money(dues), damageTotal, fixedTotal, deductions,
    refund: deposit - deductions,
    claimedTotal: audit.reduce((s, c) => s + c.amount, 0),
    toCheck: lines.filter(l => l.status === 'check').length,
  };
}
