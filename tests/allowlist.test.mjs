// DITP allowlists: which nested widget URLs and tile servers are accepted, and the sandbox a nested
// frame gets. A same-origin frame keeping allow-same-origin could reach window.parent.grist and skip
// the read-only relay, so that case matters most.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.document = { baseURI: 'https://ditp-pilotage.github.io/grist-advanced-charts/index.html' };

const w = await import(pathToFileURL(join(ROOT, 'src/render/widget.js')).href);
const { isTileUrlAllowed: tileOk } = await import(pathToFileURL(join(ROOT, 'src/render/map.js')).href);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const allowed = (u) => w.isWidgetUrlAllowed(u);   // raw input on purpose: the check must normalise itself

ok(allowed('https://ditp-pilotage.github.io/grist-widgets/carte-regions/'), 'DITP grist-widgets is allowed');
ok(allowed('examples/nested-widget.html'), 'the demo example (relative) is allowed');
ok(!allowed('https://evil.example/widget.html'), 'an outside URL is refused');
ok(!allowed('https://ditp-pilotage.github.io/other-repo/'), 'another repo of the same org is refused');
ok(!allowed('https://ditp-pilotage.github.io/grist-widgets.evil.example/'), 'a look-alike prefix is refused');
ok(!allowed('https://ditp-pilotage.github.io/grist-advanced-charts/index.html'), 'the dashboard itself is refused');
ok(!w.isWidgetUrlAllowed(null), 'no URL is refused');
// path traversal: the prefix matches the raw string, the normalised URL leaves the allowlist
for (const u of ['https://ditp-pilotage.github.io/grist-widgets/../autre/',
  'https://ditp-pilotage.github.io/grist-widgets/%2e%2e/autre/',
  'https://ditp-pilotage.github.io/grist-widgets/%2E%2E/autre/',
  'https://ditp-pilotage.github.io/grist-widgets/./../autre/',
  'https://ditp-pilotage.github.io/grist-widgets\\..\\autre/',
  'https://ditp-pilotage.github.io/grist-widgets/carte-regions/../../autre/']) ok(!allowed(u), `traversal refused: ${u}`);
ok(allowed('https://ditp-pilotage.github.io/grist-widgets/carte-regions/../carte-departements/'), 'a .. that stays inside the prefix is fine');

const sameOrigin = w.sandboxFor('https://ditp-pilotage.github.io/grist-widgets/carte-regions/');
ok(!sameOrigin.includes('allow-same-origin') && sameOrigin.includes('allow-scripts'), `same origin: scripts yes, allow-same-origin no (got "${sameOrigin}")`);
ok(w.sandboxFor('https://gristlabs.github.io/x/').includes('allow-same-origin'), 'other origin keeps allow-same-origin');

// The shell page: the browser itself must refuse any address outside the prefix the widget came from.
const shell = w.widgetShell('https://ditp-pilotage.github.io/grist-widgets/carte/?a=1&b="><script>x</script>');
ok(shell.includes('frame-src https://ditp-pilotage.github.io/grist-widgets/">'), 'frame-src is the matched prefix and nothing else');
ok(shell.indexOf('Content-Security-Policy') < shell.indexOf('<iframe'), 'the policy comes before the frame');
ok(!shell.includes('"><script>x'), 'the address cannot break out of its attribute');
ok(w.widgetShell('https://evil.example/').includes("frame-src 'none'"), 'an address outside the allowlist gets no frame at all');

ok(tileOk('https://data.geopf.fr/wmts?LAYER=CADASTRALPARCELS.PARCELLAIRE_EXPRESS'), 'an IGN layer is accepted');
ok(!tileOk('https://tile.openstreetmap.org/{z}/{x}/{y}.png'), 'OSM tiles are refused');
ok(!tileOk('https://data.geopf.fr.evil.example/{z}'), 'a look-alike tile host is refused');
ok(tileOk('https://data.geopf.fr/wmts?SERVICE=WMTS&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}'), 'the IGN WMTS template is accepted');
// a backslash is a slash in https URLs, so '\\@evil' is a path on data.geopf.fr, not a userinfo trick
for (const u of ['https://data.geopf.fr/../{z}/{x}/{y}.png', 'https://data.geopf.fr/%2e%2e/{z}/{x}/{y}.png', 'https://data.geopf.fr\\@evil.example/{z}']) ok(tileOk(u), `traversal on the same host stays on data.geopf.fr: ${u}`);
for (const u of ['https://data.geopf.fr@evil.example/{z}/{x}/{y}.png', 'https://{s}.evil.example/data.geopf.fr/{z}',
  'https://data.geopf.fr{s}.evil.example/{z}', 'http://data.geopf.fr/{z}/{x}/{y}.png', '//data.geopf.fr/{z}', 'javascript:alert(1)//https://data.geopf.fr/',
  null, '']) ok(!tileOk(u), `tile URL refused: ${u}`);

console.log(`allowlist: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
