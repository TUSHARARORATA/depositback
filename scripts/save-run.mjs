// Runs the real agent on the sample flat and keeps its events, so visitors can replay them if the AI is busy.
import { readFileSync, writeFileSync } from 'node:fs';
import { runAgent } from '../lib/agent.mjs';
import { createGemini } from '../lib/gemini.mjs';
const p = f => new URL(`../public/sample/${f}`, import.meta.url), pic = f => ({ mimeType: 'image/jpeg', data: readFileSync(p(f)).toString('base64') });
const rooms = [['Living room', 'living'], ['Kitchen', 'kitchen'], ['Bedroom', 'bedroom']].map(([name, f], i) => ({ id: `room${i + 1}`, name, before: pic(`${f}-before.jpg`), after: pic(`${f}-after.jpg`) }));
const t0 = Date.now(), events = [];
const st = await runAgent({ input: { agreement: { text: readFileSync(p('agreement.txt'), 'utf8') }, rooms, claimsText: readFileSync(p('claims.txt'), 'utf8'), dues: 0, language: process.argv[3] || 'en' },
  generate: createGemini(process.env.GEMINI_API_KEY.trim()), today: new Date().toISOString().slice(0, 10), signal: AbortSignal.timeout(60000),
  emit: e => { events.push({ at: Date.now() - t0, ...e }); if (e.type === 'step' && e.status !== 'running') console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${e.status} ${e.tool} | ${e.detail} | ${e.model || ''}`); } });
for (const f of st.findings) console.log(`  ${f.room}: ${f.item} [${f.category}/${f.kind}/${f.severity}] ${f.confidence} box ${f.box}`);
for (const a of st.settlement.audit) console.log(`  claim ${a.label}: ${a.amount} -> ${a.allowed} ${a.verdict}`);
console.log('refund', st.settlement.refund, 'letters', st.letters.source, 'safety net', events.some(e => e.by === 'safety net'));
console.log(st.letters.request);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ savedOn: new Date().toISOString(), events }));
