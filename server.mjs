// Serves the page and keeps the Gemini key on the server. Photos are used for one run and never stored here.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGemini } from './lib/gemini.mjs';
import { runAgent, writeLetters, cleanFinding } from './lib/agent.mjs';
import { settle } from './lib/rules.mjs';

const ROOT = fileURLToPath(new URL('.', import.meta.url)), PUBLIC = join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8' };
const SHARED = new Set(['rules.mjs', 'letter.mjs']);            // pure code the browser may load too
const MAX_BODY = 14e6, IMAGE = /^image\/(jpeg|png|webp)$/;
const HEADERS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" };

class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);   // date in India

export function limiter({ perVisitor, perDay, now = Date.now }) {
  let day = '', total = 0; const seen = new Map();
  return who => {
    const d = new Date(now()).toISOString().slice(0, 10);
    if (d !== day) { day = d; total = 0; seen.clear(); }
    const recent = (seen.get(who) || []).filter(t => now() - t < 36e5);
    if (total >= perDay || recent.length >= perVisitor) return false;
    recent.push(now()); seen.set(who, recent); total++; return true;
  };
}

async function readJson(req) {
  let size = 0; const parts = [];
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw new Bad('The files are too big. Use fewer or smaller photos.', 413); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts)); } catch { throw new Bad('Could not read the request.'); }
}
const file = (f, ok) => { if (!f || !ok.test(f.mimeType) || typeof f.data !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(f.data)) throw new Bad('A photo or file is missing or not supported.'); return { mimeType: f.mimeType, data: f.data }; };
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export function checkInput(b) {
  const a = b?.agreement || {};
  const agreement = text(a.text, 30000).trim() ? { text: text(a.text, 30000) } : file(a, /^(application\/pdf|image\/(jpeg|png|webp))$/);
  if (!Array.isArray(b.rooms) || !b.rooms.length || b.rooms.length > 5) throw new Bad('Add between 1 and 5 rooms.');
  const rooms = b.rooms.map((r, i) => ({ id: `room${i + 1}`, name: text(r?.name, 40).trim() || `Room ${i + 1}`, before: file(r?.before, IMAGE), after: file(r?.after, IMAGE) }));
  return { agreement, rooms, claimsText: text(b.claimsText, 4000), dues: Math.max(0, Number(b.dues) || 0), language: b.language === 'hi' ? 'hi' : 'en' };
}

export function createApp({ generate, runLimit = limiter({ perVisitor: 8, perDay: 120 }), letterLimit = limiter({ perVisitor: 20, perDay: 200 }) }) {
  return createServer(async (req, res) => {
    const send = (status, body, type = 'application/json') => { res.writeHead(status, { ...HEADERS, 'content-type': type, 'cache-control': 'no-cache' }); res.end(type === 'application/json' && !Buffer.isBuffer(body) ? JSON.stringify(body) : body); };
    // Cloud Run adds the real visitor address as the last entry
    const who = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').pop().trim();
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (req.method === 'POST' && path === '/api/agent') {
        const input = checkInput(await readJson(req));
        if (!generate) throw new Bad('The live agent is not set up here. You can watch the saved run.', 503);
        if (!runLimit(who)) throw new Bad('Too many runs right now. Try later, or watch the saved run.', 429);
        const stop = new AbortController(); res.on('close', () => stop.abort());
        res.writeHead(200, { ...HEADERS, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
        const emit = e => { if (!res.writableEnded) res.write(JSON.stringify(e) + '\n'); };
        try { await runAgent({ input, generate, emit, today: today(), signal: stop.signal }); }
        catch (e) { if (!stop.signal.aborted) { console.error('run failed:', e.message); emit({ type: 'error', message: 'The live agent could not finish. The AI service may be busy or at its daily limit.' }); } }
        return res.end();
      }
      if (req.method === 'POST' && path === '/api/letters') {
        const b = await readJson(req);
        if (!(b.lease?.deposit > 0) || !Array.isArray(b.findings) || b.findings.length > 80) throw new Bad('Run the agent first.');
        if (!generate) throw new Bad('The live agent is not set up here.', 503);
        if (!letterLimit(who)) throw new Bad('Too many letters right now. Try later.', 429);
        const findings = b.findings.map(f => ({ ...cleanFinding({ ...f, visibleInBefore: f.category === 'pre_existing' }, { id: text(f.roomId, 20), name: text(f.room, 40) }, text(f.id, 30)), confirmed: !!f.confirmed }));
        const lease = { ...b.lease, tenant: text(b.lease.tenant, 80), landlord: text(b.lease.landlord, 80), refundDays: Math.min(120, Number(b.lease.refundDays) || 7), clauses: (b.lease.clauses || []).slice(0, 20), fixedCharges: (b.lease.fixedCharges || []).slice(0, 20) };
        const settlement = settle({ lease, findings, claims: (b.claims || []).slice(0, 20), dues: b.dues });
        return send(200, { settlement, letters: await writeLetters({ generate, lease, findings, settlement, language: b.language === 'hi' ? 'hi' : 'en', today: today() }) });
      }
      if (req.method !== 'GET') throw new Bad('Not found', 404);
      const shared = path.match(/^\/lib\/([\w.]+)$/);
      const target = shared ? (SHARED.has(shared[1]) ? join(ROOT, 'lib', shared[1]) : null) : normalize(join(PUBLIC, path === '/' ? 'index.html' : path));
      if (!target || (!shared && !target.startsWith(PUBLIC + sep))) throw new Bad('Not found', 404);
      const body = await readFile(target).catch(() => { throw new Bad('Not found', 404); });
      const type = TYPES[extname(target)] || 'application/octet-stream';
      if (type === 'video/mp4') {                              // phones ask for videos in parts
        const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), from = m ? +m[1] : 0, to = Math.min(m?.[2] ? +m[2] : Infinity, body.length - 1);
        if (from > to) { res.writeHead(416, { 'content-range': `bytes */${body.length}` }); return res.end(); }
        res.writeHead(m ? 206 : 200, { ...HEADERS, 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=3600', 'content-length': to - from + 1, ...(m && { 'content-range': `bytes ${from}-${to}/${body.length}` }) });
        return res.end(body.subarray(from, to + 1));
      }
      send(200, body, type);
    } catch (e) {
      if (!e.status) console.error(e.message);
      if (!res.headersSent) send(e.status || 500, { error: e.status ? e.message : 'Something went wrong.' }); else res.end();
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const key = process.env.GEMINI_API_KEY?.trim(), port = process.env.PORT || 8080;
  createApp({ generate: key ? createGemini(key) : null }).listen(port, () => console.log(`DepositBack on http://localhost:${port} (live agent: ${key ? 'on' : 'off'})`));
}
