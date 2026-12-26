// Draws the illustrated sample flat (3 rooms, move-in and move-out) as HTML pages, one per picture.
import { writeFileSync, mkdirSync } from 'node:fs';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const defs = `<defs>
<linearGradient id="wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1e6d2"/><stop offset="1" stop-color="#dfcfb4"/></linearGradient>
<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b98d62"/><stop offset="1" stop-color="#8f6640"/></linearGradient>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd0ea"/><stop offset="1" stop-color="#e8f4f6"/></linearGradient>
<linearGradient id="wood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#94643a"/><stop offset="1" stop-color="#7a4f2b"/></linearGradient>
<radialGradient id="burn"><stop offset="0" stop-color="#120a06"/><stop offset=".55" stop-color="#3a1d0c"/><stop offset=".85" stop-color="#8a5a34" stop-opacity=".7"/><stop offset="1" stop-color="#8a5a34" stop-opacity="0"/></radialGradient>
<filter id="soft"><feGaussianBlur stdDeviation="9"/></filter><filter id="blur2"><feGaussianBlur stdDeviation="1.4"/></filter></defs>`;
const floor = y => `<rect y="${y}" width="1200" height="${800 - y}" fill="url(#floor)"/>${Array.from({ length: 9 }, (_, i) => `<path d="M${600 + (i - 4) * 90} ${y} L${600 + (i - 4) * 260} 800" stroke="#6f4c2c" stroke-width="2" opacity=".5"/>`).join('')}<rect y="${y - 16}" width="1200" height="16" fill="#fbf5e9"/>`;
const window_ = (x, y, w, h) => `<rect x="${x - 12}" y="${y - 12}" width="${w + 24}" height="${h + 24}" fill="#fff8ec" stroke="#cbb894" stroke-width="3"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#sky)"/><path d="M${x + w / 2} ${y}V${y + h}M${x} ${y + h / 2}H${x + w}" stroke="#fff8ec" stroke-width="10"/>`;
const shadow = (x, y, w) => `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="16" fill="#3a2413" opacity=".35" filter="url(#soft)"/>`;

function living(after) {
  return `<rect width="1200" height="800" fill="url(#wall)"/>${window_(120, 130, 250, 270)}${floor(600)}
  <path d="M1010 0 L1024 52 L1006 96 L1028 150 L1014 196" fill="none" stroke="#6d5a41" stroke-width="5"/><path d="M1006 96 L978 122" stroke="#6d5a41" stroke-width="3"/>
  ${shadow(700, 700, 330)}<rect x="410" y="440" width="580" height="170" rx="28" fill="#43707a"/><rect x="380" y="510" width="80" height="160" rx="22" fill="#38606a"/><rect x="940" y="510" width="80" height="160" rx="22" fill="#38606a"/><rect x="452" y="560" width="246" height="80" rx="16" fill="#558894"/><rect x="702" y="560" width="246" height="80" rx="16" fill="#558894"/>
  <path d="M430 670v26M970 670v26" stroke="#4b2f19" stroke-width="14"/>
  ${after ? `<g stroke="#8c7b62" stroke-width="5" opacity=".75" fill="none" filter="url(#blur2)"><path d="M520 398 L610 390"/><path d="M548 414 L660 404"/><path d="M640 384 L716 392"/></g><g fill="#40352a"><circle cx="600" cy="190" r="6"/><circle cx="780" cy="190" r="6"/></g>`
    : `<rect x="575" y="165" width="230" height="150" fill="#fff8ec" stroke="#7a4f2b" stroke-width="10"/><path d="M585 300 L660 220 L710 270 L745 235 L796 300Z" fill="#7fa58a"/>`}`;
}
function kitchen(after) {
  const tiles = Array.from({ length: 4 }, (_, r) => Array.from({ length: 12 }, (_, c) => `<rect x="${c * 100 + 3}" y="${200 + r * 62}" width="94" height="56" fill="${(r + c) % 5 ? '#e9efe9' : '#d3e2dc'}"/>`).join('')).join('');
  return `<rect width="1200" height="800" fill="url(#wall)"/><rect y="197" width="1200" height="251" fill="#b7c2bb"/>${tiles}
  <path d="M808 262 L838 290 L828 304 L862 318 M838 290 L868 272" fill="none" stroke="#33403c" stroke-width="5"/>
  <rect x="0" y="20" width="430" height="160" fill="url(#wood)"/><rect x="770" y="20" width="430" height="160" fill="url(#wood)"/><path d="M215 20V180M985 20V180" stroke="#5b3a1f" stroke-width="5"/><g fill="#e7d7b1"><rect x="190" y="85" width="8" height="38"/><rect x="232" y="85" width="8" height="38"/><rect x="960" y="85" width="8" height="38"/><rect x="1002" y="85" width="8" height="38"/></g>
  <path d="M0 448 H1200 V530 H0Z" fill="#d9d4ca"/><rect y="530" width="1200" height="18" fill="#aaa397"/>
  <rect x="120" y="462" width="230" height="50" rx="10" fill="#8f9a9c"/><rect x="136" y="470" width="198" height="34" rx="6" fill="#6c7779"/><path d="M235 462v-60q0-24 28-24h20" fill="none" stroke="#aeb9ba" stroke-width="12"/>
  <rect x="850" y="462" width="260" height="42" rx="6" fill="#2f3233"/><circle cx="920" cy="482" r="17" fill="#16181a" stroke="#777" stroke-width="4"/><circle cx="1040" cy="482" r="17" fill="#16181a" stroke="#777" stroke-width="4"/>
  <rect y="548" width="1200" height="190" fill="url(#wood)"/><path d="M300 548V738M600 548V738M900 548V738" stroke="#5b3a1f" stroke-width="5"/><g fill="#e7d7b1"><rect x="262" y="570" width="8" height="46"/><rect x="330" y="570" width="8" height="46"/><rect x="862" y="570" width="8" height="46"/><rect x="930" y="570" width="8" height="46"/></g><rect y="738" width="1200" height="62" fill="#8f6640"/>
  ${after ? `<ellipse cx="620" cy="490" rx="92" ry="32" fill="url(#burn)"/><ellipse cx="610" cy="488" rx="36" ry="12" fill="#0c0604"/>` : ''}`;
}
function bedroom(after) {
  const door = `<rect x="905" y="150" width="185" height="510" fill="#9c6b3f" stroke="#5b3a1f" stroke-width="5"/><rect x="930" y="180" width="135" height="200" fill="none" stroke="#7a4f2b" stroke-width="5"/><rect x="930" y="410" width="135" height="220" fill="none" stroke="#7a4f2b" stroke-width="5"/><rect x="920" y="390" width="9" height="50" fill="#e7d7b1"/>`;
  return `<rect width="1200" height="800" fill="url(#wall)"/>${window_(170, 120, 230, 210)}${floor(640)}
  ${shadow(900, 690, 230)}<rect x="705" y="135" width="400" height="540" fill="#7a4f2b"/><rect x="720" y="150" width="185" height="510" fill="#9c6b3f" stroke="#5b3a1f" stroke-width="5"/><rect x="745" y="180" width="135" height="200" fill="none" stroke="#7a4f2b" stroke-width="5"/><rect x="745" y="410" width="135" height="220" fill="none" stroke="#7a4f2b" stroke-width="5"/><rect x="880" y="390" width="9" height="50" fill="#e7d7b1"/>
  ${after ? `<rect x="905" y="150" width="185" height="510" fill="#2a1a0e"/><path d="M905 300H1090M905 470H1090" stroke="#6b4526" stroke-width="10"/><g transform="rotate(13 1090 660)">${door}</g><g fill="#c9ced0"><rect x="1082" y="205" width="22" height="34" transform="rotate(35 1093 222)"/></g>` : door}
  ${shadow(330, 735, 330)}<rect x="60" y="390" width="40" height="320" rx="8" fill="#6f4727"/><rect x="60" y="400" width="24" height="170" fill="#7a4f2b"/><rect x="90" y="540" width="520" height="120" rx="18" fill="#f4efe6"/><rect x="90" y="600" width="520" height="80" rx="10" fill="#7d93b5"/><rect x="110" y="505" width="140" height="60" rx="22" fill="#fff"/><rect x="590" y="560" width="28" height="150" rx="8" fill="#6f4727"/>
  ${after ? `<g fill="#40352a"><circle cx="520" cy="215" r="6"/><circle cx="600" cy="215" r="6"/></g>` : ''}`;
}
for (const [name, draw] of Object.entries({ living, kitchen, bedroom })) for (const when of ['before', 'after'])
  writeFileSync(`${out}/${name}-${when}.html`, `<!doctype html><style>body{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">${defs}${draw(when === 'after')}</svg>`);
