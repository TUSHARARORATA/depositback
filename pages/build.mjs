// Copies the browser-only site into dist/ for GitHub Pages. No bundling: lib/ files are shipped as they are.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIST = ROOT + 'dist/';
await rm(DIST, { recursive: true, force: true });
await mkdir(DIST + 'lib', { recursive: true });
for (const f of ['index.html', 'app.js', 'style.css', 'icon.svg', 'sample']) await cp(`${ROOT}public/${f}`, DIST + f, { recursive: true });
for (const f of ['rules.mjs', 'letter.mjs']) await cp(`${ROOT}lib/${f}`, `${DIST}lib/${f}`);
await writeFile(DIST + '.nojekyll', '');
