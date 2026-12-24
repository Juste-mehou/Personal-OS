// npm run build            -> dist/Personal_OS_Stage2B.html, dist/site/ (what gets hosted) and dist/cards/ (docs/CARDS.md)
// npm run build -- --test  -> dist/test.html with the stage2Test hook used by tests/
// npm run check            -> build, then verify against tests/fixtures/v<VERSION>.sha256
import { mkdirSync, writeFileSync, readFileSync, existsSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { ROOT, assemble, writeFunctionDashboards } from './assemble.mjs';
import { assembleCards } from './assemble-cards.mjs';

const args = new Set(process.argv.slice(2));
const test = args.has('--test');
writeFunctionDashboards();
const { html, version, build } = assemble({ test });
const dist = path.join(ROOT, 'dist');
mkdirSync(dist, { recursive: true });
const name = test ? 'test.html' : 'Personal_OS_Stage2B.html';
writeFileSync(path.join(dist, name), html);

if (!test) {
  // The folder a static host publishes: the app plus the files it references.
  const site = path.join(dist, 'site');
  mkdirSync(path.join(site, 'icons'), { recursive: true });
  writeFileSync(path.join(site, 'index.html'), html);
  writeFileSync(path.join(site, 'release.json'), JSON.stringify({ app: 'personal-os', version, build }, null, 2) + '\n');
  // Everything in static/ is published next to the app: manifest, icons, notification worker,
  // response headers (_headers) and robots.txt.
  cpSync(path.join(ROOT, 'static'), site, { recursive: true });
}
// dist/cards: the Anki part alone, for an account that has only cards. Published at an address of its own.
const cards = path.join(dist, 'cards'), cardsApp = assembleCards();
mkdirSync(cards, { recursive: true });
writeFileSync(path.join(cards, 'index.html'), cardsApp.html);
for (const f of ['icons', '_headers', 'robots.txt']) cpSync(path.join(ROOT, 'static', f), path.join(cards, f), { recursive: true });
cpSync(path.join(ROOT, 'cards/manifest.webmanifest'), path.join(cards, 'manifest.webmanifest'));
// PDF reading (pdf.js) is loaded only when a PDF is read, from vendor/pdfjs next to the app (the
// hosted site, and dist/ for the tests); it is not part of the single-file app.
for (const where of test ? [dist, cards] : [path.join(dist, 'site'), dist, cards]) {
  const dir = path.join(where, 'vendor', 'pdfjs');if (where !== cards) mkdirSync(dir, { recursive: true });
  if (where !== cards) for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) cpSync(path.join(ROOT, 'node_modules/pdfjs-dist/build', f), path.join(dir, f));
  // The Anki import (sql.js and the zstd decoder) loads the same way, from vendor/anki.
  const anki = path.join(where, 'vendor', 'anki');mkdirSync(anki, { recursive: true });
  cpSync(path.join(ROOT, 'node_modules/sql.js/dist/sql-wasm.js'), path.join(anki, 'sql-wasm.js'));
  cpSync(path.join(ROOT, 'node_modules/sql.js/dist/sql-wasm.wasm'), path.join(anki, 'sql-wasm.wasm'));
  cpSync(path.join(ROOT, 'node_modules/fzstd/umd/index.js'), path.join(anki, 'fzstd.js'));
}
console.log(name, version, build, Buffer.byteLength(html), 'bytes');

if (args.has('--check')) {
  const fixture = path.join(ROOT, 'tests/fixtures', `v${version}.sha256`);
  if (!existsSync(fixture)) throw new Error(`No release checksum for v${version} yet (tests/fixtures/v${version}.sha256).`);
  const expected = readFileSync(fixture, 'utf8').split(/\s+/)[0];
  const actual = createHash('sha256').update(html, 'utf8').digest('hex');
  if (actual !== expected) { console.error(`Output differs from the v${version} release: ${actual} != ${expected}`); process.exit(1); }
  console.log(`check: identical to the v${version} release`);
}
