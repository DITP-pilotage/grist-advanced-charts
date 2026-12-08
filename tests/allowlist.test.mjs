// DITP allowlists: which nested widget URLs and tile servers are accepted, and the sandbox a nested
// frame gets. A same-origin frame keeping allow-same-origin could reach window.parent.grist and skip
// the read-only relay, so that case matters most.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.document = { baseURI: 'https://ditp-pilotage.github.io/grist-advanced-charts/index.html' };

const w = await import(pathToFileURL(join(ROOT, 'src/render/widget.js')).href);
const src = (await import('node:fs')).readFileSync(join(ROOT, 'src/render/map.js'), 'utf8');
const TILES = JSON.parse(src.match(/TILE_URL_ALLOWLIST = (\[[^\]]*\])/)[1].replace(/'/g, '"'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const allowed = (u) => w.isWidgetUrlAllowed(w.resolveWidgetUrl(u));

ok(allowed('https://ditp-pilotage.github.io/grist-widgets/carte-regions/'), 'DITP grist-widgets is allowed');
ok(allowed('examples/nested-widget.html'), 'the demo example (relative) is allowed');
ok(!allowed('https://evil.example/widget.html'), 'an outside URL is refused');
ok(!allowed('https://ditp-pilotage.github.io/other-repo/'), 'another repo of the same org is refused');
ok(!allowed('https://ditp-pilotage.github.io/grist-widgets.evil.example/'), 'a look-alike prefix is refused');
ok(!allowed('https://ditp-pilotage.github.io/grist-advanced-charts/index.html'), 'the dashboard itself is refused');
ok(!w.isWidgetUrlAllowed(null), 'no URL is refused');

const sameOrigin = w.sandboxFor('https://ditp-pilotage.github.io/grist-widgets/carte-regions/');
ok(!sameOrigin.includes('allow-same-origin') && sameOrigin.includes('allow-scripts'), `same origin: scripts yes, allow-same-origin no (got "${sameOrigin}")`);
ok(w.sandboxFor('https://gristlabs.github.io/x/').includes('allow-same-origin'), 'other origin keeps allow-same-origin');

const tileOk = (u) => TILES.some((p) => u.startsWith(p));
ok(tileOk('https://data.geopf.fr/wmts?LAYER=CADASTRALPARCELS.PARCELLAIRE_EXPRESS'), 'an IGN layer is accepted');
ok(!tileOk('https://tile.openstreetmap.org/{z}/{x}/{y}.png'), 'OSM tiles are refused');
ok(!tileOk('https://data.geopf.fr.evil.example/{z}'), 'a look-alike tile host is refused');

console.log(`allowlist: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
