// Widget block: another Grist custom widget, by URL, inside this page.
//
// The frame is a plain iframe of the URL the person would otherwise give Grist. What makes it a
// working widget rather than a picture of one is grist/widget-host.js, which carries its calls to
// the document and back; this file only builds the frame and hands it over.

import { el } from '../util.js';
import { icon } from '../assets/icons.js';
import { attachNestedFrame } from '../grist/widget-host.js';

import { tr, trn } from '../i18n.js';
export const WIDGET_MIN_HEIGHT = 80;
export const WIDGET_MAX_HEIGHT = 4000;
// Enough for a real widget to work (scripts, its own storage, forms, a popup it opens on purpose)
// and no more: the frame cannot navigate this page or the one above it.
const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads';
// DITP: a frame on THIS page's origin (every repo of a GitHub Pages org shares one) could reach
// window.parent.grist directly and skip the read-only relay in grist/widget-host.js. Such frames
// lose allow-same-origin and run with an opaque origin.
const SANDBOX_SAME_ORIGIN = SANDBOX.replace('allow-same-origin ', '');

// DITP allowlist: only these URL prefixes may be nested. A nested widget receives its table's data,
// so the URL decides who gets it. The page's own examples/ folder (the demo) is always allowed.
export const WIDGET_URL_ALLOWLIST = [
  'https://ditp-pilotage.github.io/grist-widgets/',
];
const pageBase = () => (typeof document !== 'undefined' ? document.baseURI : 'https://localhost/');
// The check runs on the normalised URL (new URL resolves '..', '%2e%2e' and backslashes), never on
// the raw string, so 'grist-widgets/../other/' cannot pass the prefix and then load elsewhere.
function allowedPrefix(raw) {
  const href = resolveWidgetUrl(raw);
  if (!href) return null;
  const own = new URL('examples/', pageBase()).href;
  return [own, ...WIDGET_URL_ALLOWLIST].find((p) => href.startsWith(p)) || null;
}
export function isWidgetUrlAllowed(raw) { return !!allowedPrefix(raw); }
export function sandboxFor(href) {
  try { return new URL(href).origin === new URL(pageBase()).origin ? SANDBOX_SAME_ORIGIN : SANDBOX; }
  catch { return SANDBOX_SAME_ORIGIN; }
}

// DITP: checking the URL once is not enough. A page that redirects, or moves itself elsewhere later,
// keeps the same window, so the relay would go on answering it, and a load event comes too late (the
// new page's script has already run). So the widget sits one frame deeper, in a page whose
// Content-Security-Policy makes the browser refuse any address outside the allowed prefix, on every
// navigation. That page only passes messages between its parent and its frame. The policy is not on
// the dashboard itself because HTML blocks inherit it, and would lose the iframes they contain.
export function widgetShell(url) {
  const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const sandbox = sandboxFor(url);
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src ${attr(allowedPrefix(url) || "'none'")}">
<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}iframe{display:block;width:100%;height:100%;border:0}</style>
<script>addEventListener('message',function(e){var f=window.frames[0];if(!f)return;if(e.source===f)parent.postMessage(e.data,'*');else if(e.source===parent)f.postMessage(e.data,'*');});<\/script></head>
<body><iframe src="${attr(url)}" sandbox="${sandbox}" allow="clipboard-read; clipboard-write"></iframe></body></html>`;
}

export const widgetHeight = (h) => Math.max(WIDGET_MIN_HEIGHT, Math.min(WIDGET_MAX_HEIGHT, Number(h) || 420));

/** An absolute http(s) URL, or null. A relative one resolves against this page, which is how the demo finds its own example. */
export function resolveWidgetUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s, typeof document !== 'undefined' ? document.baseURI : 'https://localhost/');
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch { return null; }
}

export function renderWidgetBlock(block, ctx) {
  const c = block.config || {};
  const url = resolveWidgetUrl(c.url);
  const height = widgetHeight(c.height);
  if (!url) {
    return el('div', { class: 'ap-card ap-widget ap-widget--empty', dataset: { blockId: block.id }, style: { minHeight: Math.min(height, 200) + 'px' } }, [
      icon('widget'),
      el('div', { class: 'ap-widget__hint', text: ctx?.edit?.active ? tr('Add the URL of a custom widget to show it here.') : tr('This widget has no URL yet.') }),
    ]);
  }
  if (!isWidgetUrlAllowed(url)) {
    return el('div', { class: 'ap-card ap-widget ap-widget--empty', dataset: { blockId: block.id }, style: { minHeight: Math.min(height, 200) + 'px' } }, [
      icon('widget'),
      el('div', { class: 'ap-widget__hint', text: tr('This widget URL is not on the allowlist ({url}). Allowed: {list}', { url, list: WIDGET_URL_ALLOWLIST.join(', ') }) }),
    ]);
  }
  // The address waits in data-src until the block's page is shown (mountWidgets), the way charts
  // mount when their tab appears: a dashboard with a widget on every page would otherwise load them
  // all at once, and a nested widget in a page nobody opens would still be talking to the document.
  const iframe = el('iframe', {
    class: 'ap-widget__frame',
    dataset: { src: url },
    sandbox: sandboxFor(url),
    style: { height: height + 'px' },
    title: c.title || tr('Nested widget'),
    allow: 'clipboard-read; clipboard-write',
  });
  attachNestedFrame(iframe, { blockId: block.id, table: c.table || null, mappings: c.mappings || {} });
  return el('div', { class: 'ap-card ap-widget', dataset: { blockId: block.id } }, [iframe]);
}

/** Start loading every Widget block frame under `scope` that has not started yet. */
export function mountWidgets(scope) {
  (scope || document).querySelectorAll('iframe.ap-widget__frame[data-src]').forEach((f) => {
    if (!f.getAttribute('srcdoc')) f.srcdoc = widgetShell(f.dataset.src);
  });
}
