// Fork: the HTML/CSS/JS block stays off. A merge from upstream could quietly bring it back.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => import(pathToFileURL(join(ROOT, 'src', p)).href);
const { BLOCK_CATALOG } = await src('builder/block-catalog.js');
const { TEMPLATES } = await src('data/templates/index.js');
const { DEFAULT_SITE } = await src('data/default-site.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + msg); } };

ok(BLOCK_CATALOG.find((b) => b.type === 'embed')?.disabled === true, 'the chooser shows it greyed out');
ok(!JSON.stringify(DEFAULT_SITE).includes('"type":"embed"'), 'the demo has none');
for (const t of TEMPLATES) ok(!JSON.stringify(t).includes('"type":"embed"'), `template ${t.id} has none`);

// One dispatcher (renderInner) draws every block: page, grid cell, editor preview, printout. So the
// block stays off as long as nothing else in src/ reaches the upstream renderer.
for (const f of readdirSync(join(ROOT, 'src'), { recursive: true }).filter((x) => x.endsWith('.js') && !x.endsWith('embed.js'))) {
  const code = readFileSync(join(ROOT, 'src', f), 'utf8');
  ok(!/\brenderEmbed\b|import\s*\*[^;]*embed\.js/.test(code), `${f} does not use renderEmbed`);
}
const blocks = readFileSync(join(ROOT, 'src/render/blocks.js'), 'utf8');
ok(/block\.type === 'embed'\) inner = renderEmbedOff\(/.test(blocks), 'an existing block shows the notice');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
