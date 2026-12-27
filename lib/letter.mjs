// Letters: AI may write them, but this code checks every rupee amount before a person sees them.
export const inr = n => 'Rs ' + Math.round(n).toLocaleString('en-IN');
const DEVA = '०१२३४५६७८९';
const latin = s => s.replace(/[०-९]/g, d => DEVA.indexOf(d));

export function amountsIn(text) {
  const out = [], re = /(?:₹|\bRs\.?|\bINR|रु\.?|रुपये|रुपए)\s*([\d,]+(?:\.\d+)?)|([\d,]*\d)\s*(?:\/-|rupees|रुपये|रुपए)/gi;
  for (const m of latin(text).matchAll(re)) { const n = +(m[1] || m[2]).replace(/,/g, ''); if (n) out.push(n); }
  return out;
}

export function allowedAmounts(lease, s) {
  return new Set([s.deposit, s.refund, s.deductions, s.damageTotal, s.fixedTotal, s.dues, s.claimedTotal, lease.rent,
    ...s.lines.map(l => l.amount), ...s.fixed.map(f => f.amount), ...s.audit.flatMap(a => [a.amount, a.allowed])].filter(Boolean));
}

// Returns a list of problems. Empty list = safe to show.
export function checkLetter(text, lease, s) {
  const problems = [];
  if (!text || text.length < 80) return ['too short'];
  const ok = allowedAmounts(lease, s), found = amountsIn(text);
  for (const n of found) if (!ok.has(n)) problems.push(`amount ${n} is not in the calculation`);
  if (s.refund > 0 && !found.includes(s.refund)) problems.push('refund amount is missing');
  if (/\bAct\b|अधिनियम|\bIPC\b|\bBNS\b/.test(text)) problems.push('cites a law, but only the agreement may be cited');
  if (/\[[^\]]+\]/.test(text)) problems.push('has an unfilled placeholder');
  return problems;
}

export function templateLetters(lease, s, language, payBy) {
  const landlord = lease.landlord || (language === 'hi' ? 'मकान मालिक' : 'Landlord'), tenant = lease.tenant || (language === 'hi' ? 'किरायेदार' : 'Tenant');
  const hi = language === 'hi';
  const rows = [
    ...s.fixed.map(f => `- ${f.label}${f.clause ? (hi ? ` (अनुबंध खंड ${f.clause})` : ` (agreement clause ${f.clause})`) : ''}: ${inr(f.amount)}`),
    ...s.lines.filter(l => l.amount).map(l => `- ${l.item}, ${l.room}: ${inr(l.amount)}`),
    ...(s.dues ? [`- ${hi ? 'बकाया' : 'Unpaid dues'}: ${inr(s.dues)}`] : []),
  ].join('\n') || (hi ? '- कोई कटौती नहीं' : '- No deductions');
  if (hi) {
    const body = `जमा राशि: ${inr(s.deposit)}\nउचित कटौती:\n${rows}\n\nवापसी योग्य राशि: ${inr(s.refund)}`;
    return {
      request: `नमस्ते ${landlord} जी,\n\nमैंने घर खाली कर दिया है। मैंने आने और जाने के समय की तस्वीरों की तुलना की है।\n\n${body}\n\nकृपया यह राशि ${payBy} तक लौटा दें। तस्वीरों की रिपोर्ट साथ में है।\n\nधन्यवाद,\n${tenant}`,
      reminder: `नमस्ते ${landlord} जी,\n\nमुझे अपनी जमा राशि अभी तक नहीं मिली है।\n\n${body}\n\nकृपया इसे जल्द लौटा दें, या किसी मद से असहमति हो तो बिल और तस्वीर भेजें।\n\n${tenant}`,
      notice: `विषय: जमा राशि लौटाने की अंतिम सूचना\n\n${landlord} जी,\n\nमेरे पिछले संदेशों के बाद भी राशि नहीं लौटाई गई है।\n\n${body}\n\nकृपया इस सूचना के 15 दिन के भीतर भुगतान करें। इसके बाद मैं कानूनी सलाह लूँगा/लूँगी।\n\n${tenant}`,
    };
  }
  const body = `Deposit paid: ${inr(s.deposit)}\nFair deductions:\n${rows}\n\nAmount to be returned: ${inr(s.refund)}`;
  return {
    request: `Dear ${landlord},\n\nI have moved out and compared the move-in and move-out photos of each room.\n\n${body}\n\nPlease return this amount by ${payBy}. The photo report is attached.\n\nThank you,\n${tenant}`,
    reminder: `Dear ${landlord},\n\nI have not yet received my deposit.\n\n${body}\n\nPlease return it now. If you disagree with any item, please send me the bill and a photo of it.\n\nRegards,\n${tenant}`,
    notice: `Subject: Final notice to return the security deposit\n\nDear ${landlord},\n\nThe deposit has not been returned despite my earlier messages.\n\n${body}\n\nPlease pay within 15 days of this notice. After that I will take legal advice on recovering it.\n\n${tenant}`,
  };
}

export function icsReminder({ date, refund, landlord }) {
  const d = date.replace(/-/g, ''), next = new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10).replace(/-/g, '');
  const esc = s => String(s).replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, ' ');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DepositBack//EN', 'BEGIN:VEVENT', `UID:depositback-${d}-${refund}`, `DTSTAMP:${d}T000000Z`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next}`, `SUMMARY:${esc(`Deposit due: ${inr(refund)}`)}`,
    `DESCRIPTION:${esc(`Check if ${landlord || 'the landlord'} has paid. If not, send the reminder letter.`)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
