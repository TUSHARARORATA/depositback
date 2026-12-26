import { settle, needsCheck } from '/lib/rules.mjs';
import { inr, icsReminder } from '/lib/letter.mjs';

const $ = id => document.getElementById(id);
function h(tag, props = {}, ...kids) {            // builds elements safely: text is always text, never HTML
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k === 'class' ? e.className = v : k === 'style' ? e.style.cssText = v : k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.flat().filter(x => x != null && x !== false)); return e;
}
const NAMES = { read_agreement: 'Read the agreement', compare_room: 'Compare photos', recheck_finding: 'Take a second look', check_landlord_claims: "Check the landlord's list", calculate_settlement: 'Calculate the refund', write_letters: 'Write the letters' };
const CATEGORY = { damage: 'New damage', wear: 'Normal wear', pre_existing: 'Already there' };
const VERDICT = { accept: 'Fair', reduce: 'Too high', reject: 'Not fair', check: 'Please check' };
let st, room = 0, letter = 'request', stop, runId = 0;

const marks = boxes => boxes.filter(b => b.f.box).map(({ f, n }) => { const [y1, x1, y2, x2] = f.box; return h('div', { class: `box ${f.category}${y1 < 80 ? ' low' : ''}`, style: `left:${x1 / 10}%;top:${y1 / 10}%;width:${(x2 - x1) / 10}%;height:${(y2 - y1) / 10}%` }, h('b', {}, String(n))); });
function slider(before, after, boxes = [], at = 50) {
  const s = h('div', { class: 'slider' }, h('img', { src: after, alt: 'Move-out photo' }),
    marks(boxes),
    h('img', { class: 'old', src: before, alt: 'Move-in photo' }), h('div', { class: 'bar2' }), h('span', { class: 'lab l' }, 'Move-in'), h('span', { class: 'lab r' }, 'Move-out'));
  const range = h('input', { type: 'range', min: 0, max: 100, value: at, 'aria-label': 'Slide between the move-in and move-out photo', oninput: () => s.style.setProperty('--x', range.value + '%') });
  s.append(range); s.style.setProperty('--x', at + '%');
  // Boxes are placed in photo coordinates, so the frame must have the photo's own shape.
  const img = s.firstChild, fit = () => { if (img.naturalWidth) s.style.aspectRatio = `${img.naturalWidth}/${img.naturalHeight}`; };
  img.complete ? fit() : img.addEventListener('load', fit);
  return s;
}
$('heroSlider').append(slider('sample/kitchen-before.jpg', 'sample/kitchen-after.jpg'));

/* ---------- input ---------- */
const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
const sha = async blob => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
async function photo(blob) {                       // fingerprint the original, then send a smaller copy
  const sha256 = await sha(blob);
  let bmp; try { bmp = await createImageBitmap(blob); } catch { throw new Error('One photo could not be opened. Use a JPG or PNG.'); }
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const small = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85));
  return { url: URL.createObjectURL(small), sha256, send: { mimeType: 'image/jpeg', data: await b64(small) } };
}
const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error('Could not load the sample.'); return r; };
async function sampleInput() {
  const pic = async n => photo(await (await get(`sample/${n}.jpg`)).blob());
  const [agreement, claims, ...rooms] = await Promise.all([get('sample/agreement.txt').then(r => r.text()), get('sample/claims.txt').then(r => r.text()),
    ...[['Living room', 'living'], ['Kitchen', 'kitchen'], ['Bedroom', 'bedroom']].map(async ([name, f]) => ({ name, before: await pic(f + '-before'), after: await pic(f + '-after') }))]);
  return { agreement: { text: agreement }, rooms, claimsText: claims, dues: 0, language: 'en', sample: true };
}
function addRoom(name = '') {
  if ($('rooms').children.length >= 5) return;
  $('rooms').append(h('div', { class: 'roomRow' }, h('label', {}, 'Room name', h('input', { class: 'rn', value: name, maxLength: 40 })),
    h('label', {}, 'Move-in photo', h('input', { type: 'file', accept: 'image/*', class: 'rb' })), h('label', {}, 'Move-out photo', h('input', { type: 'file', accept: 'image/*', class: 'ra' }))));
  $('addRoom').disabled = $('rooms').children.length >= 5;
}
async function ownInput() {
  const f = $('agreementFile').files[0], text = $('agreementText').value.trim();
  if (!f && !text) throw new Error('Add your rent agreement, or paste its text.');
  if (f && f.size > 5e6) throw new Error('The agreement file must be under 5 MB.');
  const agreement = text ? { text } : f.type === 'application/pdf' ? { mimeType: f.type, data: await b64(f) } : (await photo(f)).send;
  const rooms = [];
  for (const row of $('rooms').children) {
    const b = row.querySelector('.rb').files[0], a = row.querySelector('.ra').files[0], name = row.querySelector('.rn').value.trim() || 'Room';
    if (!a && !b) continue; if (!a || !b) throw new Error(`${name} needs both photos.`);
    rooms.push({ name, before: await photo(b), after: await photo(a) });
  }
  if (!rooms.length) throw new Error('Add the photos of at least one room.');
  return { agreement, rooms, claimsText: $('claimsText').value, dues: +$('dues').value || 0, language: $('lang').value };
}

/* ---------- run ---------- */
async function start(input, saved = false) {
  stop?.abort(); stop = new AbortController();
  const id = ++runId;
  st = { input, lease: null, findings: [], claims: null, letters: null, done: false, stale: false, saved };
  room = 0; letter = 'request'; $('start').hidden = true; $('work').hidden = false; $('again').hidden = false;
  $('steps').replaceChildren(); $('notice').hidden = true; $('agentTitle').textContent = 'Agent at work';
  $('mode').textContent = saved ? 'Saved run: a replay of a real earlier run on the sample flat.' : 'Live run. This usually takes under a minute.';
  render(); scrollTo(0, 0);
  try {
    if (saved) {
      const { events } = await (await get('sample/saved-run.json')).json();
      let last = 0;
      for (const { at, ...e } of events) { await new Promise(r => setTimeout(r, Math.min(1500, (at - last) / 2))); last = at; if (id !== runId) return; onEvent(e); }
    } else {
      const res = await fetch('/api/agent', { method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agreement: input.agreement, claimsText: input.claimsText, dues: input.dues, language: input.language, rooms: input.rooms.map(r => ({ name: r.name, before: r.before.send, after: r.after.send })) }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The agent is not reachable.');
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '';
      for (;;) { const { value, done } = await reader.read(); if (done) break; buf += value; const lines = buf.split('\n'); buf = lines.pop(); if (id !== runId) return; lines.filter(Boolean).forEach(l => onEvent(JSON.parse(l))); }
    }
    if (id === runId && !st.done) throw new Error('The run stopped early.');
  } catch (e) { if (id === runId) fail(e.message); }
}
function fail(message) {
  $('agentTitle').textContent = 'The agent stopped';
  document.querySelectorAll('#steps .running').forEach(x => x.className = 'failed');
  $('notice').replaceChildren(h('span', {}, message), h('span', { class: 'row', style: 'margin:0' }, h('button', { class: 'second', onclick: () => start(st.input) }, 'Try again'),
    st.input.sample && !st.saved && h('button', { class: 'main', onclick: () => start(st.input, true) }, 'Watch the saved run')));
  $('notice').hidden = false;
}
function onEvent(e) {
  $('thinking')?.remove();
  if (e.type === 'thinking') return $('steps').append(h('li', { id: 'thinking', class: 'running' }, h('b', {}, 'Choosing the next step')));
  if (e.type === 'error') throw new Error(e.message);
  if (e.type === 'done') { st.done = true; $('agentTitle').textContent = 'Agent finished'; return render(); }
  if (e.type === 'data') { st[e.key] = e.value; return render(); }
  if (e.type !== 'step') return;
  let li = $('step' + e.id);
  if (!li) {
    li = h('li', { id: 'step' + e.id }, h('b', {}, NAMES[e.tool] + (e.room ? `: ${e.room}` : '')), e.why && h('div', { class: 'why' }, e.why), e.by === 'safety net' && h('div', { class: 'tag' }, 'Started by the built-in safety net'), h('div', { class: 'out' }));
    $('steps').append(li);
  }
  li.className = e.status;
  if (e.detail) li.querySelector('.out').textContent = e.detail + (e.ms > 1000 ? ` (${Math.round(e.ms / 1000)} s)` : '');
}

/* ---------- results ---------- */
const totals = () => st.lease && settle({ lease: st.lease, findings: st.findings, claims: st.claims || [], dues: st.input.dues });
function render() { const s = totals(); money(s); rooms(s); claims(s); letters(s); proof(); }
function money(s) {
  const box = $('money');
  if (!s) return box.replaceChildren(h('p', { class: 'empty' }, 'The refund will show here once the agent has read the agreement.'));
  const ready = !!st.settlement, part = (n, c) => n > 0 && h('i', { style: `width:${n / s.deposit * 100}%;background:${c}` });
  const key = (label, n, c) => n > 0 && h('span', { style: `--c:${c}` }, `${label} ${inr(n)}`);
  box.replaceChildren(...[h('p', {}, ready ? 'Your landlord should return' : 'Deposit paid'), h('div', { class: 'big' }, inr(ready ? s.refund : s.deposit)),
    ready && h('div', { class: 'bar', role: 'img', 'aria-label': `${inr(s.refund)} refund, ${inr(s.deductions)} deductions` }, part(s.refund, 'var(--green)'), part(s.fixedTotal, 'var(--pre)'), part(s.damageTotal, 'var(--damage)'), part(s.dues, 'var(--wear)')),
    ready && h('div', { class: 'key' }, key('Refund', s.refund, 'var(--green)'), key('Fixed in the agreement', s.fixedTotal, 'var(--pre)'), key('New damage', s.damageTotal, 'var(--damage)'), key('Dues', s.dues, 'var(--wear)')),
    ready && s.claimedTotal > 0 && h('p', { style: 'margin-top:14px' }, `The landlord wanted to cut ${inr(s.claimedTotal)}. A fair cut is ${inr(s.deductions)}.`),
    ready && s.toCheck > 0 && h('p', { class: 'error', style: 'margin-top:8px' }, `${s.toCheck} finding(s) need your check. They are not charged yet.`)].filter(Boolean));
}
function rooms(s) {
  const list = st.input.rooms;
  $('roomTabs').replaceChildren(...list.map((r, i) => h('button', { type: 'button', 'aria-pressed': String(i === room), onclick: () => { room = i; render(); } }, r.name)));
  const r = list[room], found = st.findings.filter(f => f.roomId === `room${room + 1}`);
  const view = h('div', {}, found.map((f, i) => {
    const line = s?.lines.find(l => l.id === f.id);
    return h('div', { class: `finding ${f.category}` }, h('span', { class: 'n' }, String(i + 1)),
      h('div', {}, h('b', {}, f.item), h('p', { class: 'small' }, f.after), line && h('p', { class: 'small' }, line.reason), needsCheck(f) && h('button', { type: 'button', class: 'second', onclick: () => change(f, f.category) }, 'I checked, this is right')),
      h('label', {}, h('select', { 'aria-label': `Type of ${f.item}`, disabled: !st.done, onchange: e => change(f, e.target.value) }, Object.entries(CATEGORY).map(([v, t]) => h('option', { value: v, selected: v === f.category }, t)))),
      h('div', { class: 'amt' }, line ? (line.status === 'check' ? 'Check' : inr(line.amount)) : ''));
  }));
  const key = room + JSON.stringify(found.map(f => [f.id, f.category, f.box]));
  if ($('roomView').dataset.key !== key || !$('roomView').firstChild) { $('roomView').dataset.key = key; $('roomView').replaceChildren(slider(r.before.url, r.after.url, found.map((f, i) => ({ f, n: i + 1 })), found.length ? 8 : 50), h('div', { id: 'found' })); }
  $('found').replaceChildren(found.length ? view : h('p', { class: 'empty', style: 'padding-top:14px' }, st.done ? 'No defects found in this room.' : 'Waiting for the agent to compare these photos.'));
}
function change(f, category) { Object.assign(f, { category, confirmed: true }); st.stale = !!st.letters; render(); }
function claims(s) {
  $('claimsCard').hidden = !st.claims || !s; if ($('claimsCard').hidden) return;
  $('claims').replaceChildren(...claimRows(s));
}
function claimRows(s) {
  return s.audit.map(a => h('div', { class: 'claim' }, h('b', {}, a.label), h('span', { class: 'amt' }, a.allowed < a.amount && h('s', {}, inr(a.amount)), a.allowed < a.amount ? ' ' : '', inr(a.allowed)), h('span', { class: `v ${a.verdict}` }, VERDICT[a.verdict]), h('p', { class: 'small' }, a.reason)));
}
function letters(s) {
  $('lettersCard').hidden = !st.letters; if (!st.letters) return;
  const L = st.letters, tabs = { request: '1. Request', reminder: '2. Reminder', notice: '3. Final notice' };
  const lang = h('select', { 'aria-label': 'Letter language' }, [['en', 'English'], ['hi', 'हिन्दी']].map(([v, t]) => h('option', { value: v, selected: v === L.language }, t)));
  const redo = h('button', { type: 'button', class: 'second', onclick: () => rewrite(lang.value, redo) }, 'Write again');
  const copy = h('button', { type: 'button', class: 'main', disabled: st.stale, onclick: async () => { try { await navigator.clipboard.writeText(L[letter]); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select the text to copy'; } } }, 'Copy letter');
  $('letters').replaceChildren(...[st.stale && h('p', { class: 'error', style: 'margin-bottom:12px' }, 'You changed a finding, so these letters are out of date. Press "Write again".'),
    h('div', { class: 'tabs' }, Object.entries(tabs).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === letter), onclick: () => { letter = k; render(); } }, t))),
    h('div', { class: 'letter', lang: L.language, tabIndex: 0 }, L[letter]),
    h('div', { class: 'row' }, copy, h('button', { type: 'button', class: 'second', onclick: () => save('deposit-reminder.ics', icsReminder({ date: L.payBy, refund: s.refund, landlord: st.lease.landlord }), 'text/calendar') }, `Add reminder for ${L.payBy}`), h('button', { type: 'button', class: 'second', onclick: () => print() }, 'Print photo report'), lang, redo),
    h('p', { class: 'small', id: 'letterNote', style: 'margin-top:10px' }, L.source === 'ai' ? 'Written by AI. Code checked every rupee amount against the calculation.' : 'Written from the built-in template, because the AI draft did not pass the amount check or was not available.')].filter(Boolean));
}
async function rewrite(language, btn) {
  btn.disabled = true; btn.textContent = 'Writing…'; const mine = st;
  try {
    const r = await fetch('/api/letters', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lease: st.lease, findings: st.findings, claims: st.claims || [], dues: st.input.dues, language }) });
    const b = await r.json(); if (!r.ok) throw new Error(b.error);
    if (mine !== st) return; st.letters = b.letters; st.settlement = b.settlement; st.stale = false; render();
  } catch (e) { btn.disabled = false; btn.textContent = 'Write again'; $('letterNote').textContent = e.message || 'Could not write the letters. Try again.'; }
}
function save(name, body, type) { const a = h('a', { href: URL.createObjectURL(new Blob([body], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function proof() {
  $('proofCard').hidden = !st.lease; if (!st.lease) return;
  $('proof').replaceChildren(...st.lease.clauses.map(c => h('blockquote', {}, h('b', {}, `Clause ${c.clause}: `), c.quote, h('p', { class: 'small' }, c.exact === true ? 'Exact words found in your agreement.' : c.exact === false ? 'These words do not exactly match your agreement. Check before you quote them.' : 'Read from a photo or PDF. Check before you quote it.'))),
    h('details', {}, h('summary', {}, 'Photo fingerprints (SHA-256)'), h('p', { class: 'small' }, 'If a photo is edited later, its fingerprint changes. This does not prove when the photo was taken.'),
      st.input.rooms.flatMap(r => [['move-in', r.before], ['move-out', r.after]].map(([w, p]) => h('p', { class: 'hash' }, `${r.name}, ${w}: ${p.sha256}`)))));
}

/* ---------- printed report: every room, both photos ---------- */
function report() {
  const s = st && totals(), row = (tag, cells) => h('tr', {}, cells.map(c => h(tag, {}, c)));
  if (!s || !st.done) return;
  $('report').replaceChildren(h('h1', {}, 'Move-out photo report'),
    h('p', {}, [st.lease.address, st.lease.tenant && `Tenant: ${st.lease.tenant}`, st.lease.landlord && `Landlord: ${st.lease.landlord}`].filter(Boolean).join(' · ')),
    h('p', {}, `Deposit ${inr(s.deposit)}. Fair deductions ${inr(s.deductions)}. Amount to return ${inr(s.refund)}.`),
    st.input.sample && h('p', {}, 'Sample report. The rooms are drawn and the names are made up.') || '',
    ...st.input.rooms.map((r, i) => {
      const found = st.findings.filter(f => f.roomId === `room${i + 1}`);
      return h('div', { class: 'room' }, h('h2', {}, r.name),
        h('div', { class: 'pair' }, h('div', {}, h('div', { class: 'shot' }, h('img', { src: r.before.url, alt: 'Move-in' })), 'Move-in', h('div', { class: 'hash' }, r.before.sha256)),
          h('div', {}, h('div', { class: 'shot' }, h('img', { src: r.after.url, alt: 'Move-out' }), marks(found.map((f, n) => ({ f, n: n + 1 })))), 'Move-out', h('div', { class: 'hash' }, r.after.sha256))),
        h('table', {}, row('th', ['', 'Defect', 'Type', 'Deduction']), found.map((f, n) => { const l = s.lines.find(x => x.id === f.id); return row('td', [String(n + 1), `${f.item}: ${f.after}`, CATEGORY[f.category], l.status === 'check' ? 'To check' : inr(l.amount)]); })));
    }),
    h('h2', {}, 'Total deductions'), h('table', {}, s.fixed.map(c => row('td', [`${c.label}${c.clause ? ` (clause ${c.clause})` : ''}`, inr(c.amount)])), row('td', ['New damage', inr(s.damageTotal)]), s.dues ? row('td', ['Unpaid dues', inr(s.dues)]) : null, row('th', ['Total', inr(s.deductions)])),
    h('p', { class: 'small' }, 'Defects were found by AI and repair costs are estimates. The codes under the photos are SHA-256 fingerprints of the original files.'));
}
addEventListener('beforeprint', report);

/* ---------- example on the home page, from the saved run ---------- */
(async () => {
  const [{ events }, message] = await Promise.all([get('sample/saved-run.json').then(r => r.json()), get('sample/claims.txt').then(r => r.text())]);
  const s = events.filter(e => e.key === 'settlement').at(-1).value;
  $('exMessage').textContent = message.trim(); $('exClaims').replaceChildren(...claimRows(s));
  $('exTotal').textContent = `Asked for ${inr(s.claimedTotal)}. Fair: ${inr(s.deductions)}. Refund: ${inr(s.refund)}.`;
  $('example').hidden = false;
})().catch(() => {});

/* ---------- buttons ---------- */
async function go(btn, make) { btn.disabled = true; $('formError').textContent = ''; try { await start(await make()); } catch (e) { $('formError').textContent = e.message; } finally { btn.disabled = false; } }
$('trySample').onclick = e => go(e.currentTarget, sampleInput);
$('watch').onclick = async e => { const b = e.currentTarget; b.disabled = true; try { start(await sampleInput(), true); } finally { b.disabled = false; } };
$('useOwn').onclick = () => { $('example').hidden = true; $('own').hidden = false; $('own').scrollIntoView({ behavior: 'smooth' }); };
$('own').onsubmit = e => { e.preventDefault(); go(e.submitter, ownInput); };
$('addRoom').onclick = () => addRoom();
$('again').onclick = () => { stop?.abort(); runId++; $('work').hidden = true; $('start').hidden = false; $('again').hidden = true; };
addRoom('Living room'); addRoom('Kitchen');
