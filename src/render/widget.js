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
export function isWidgetUrlAllowed(raw) {
  const href = resolveWidgetUrl(raw);
  if (!href) return false;
  const own = new URL('examples/', pageBase()).href;
  return [own, ...WIDGET_URL_ALLOWLIST].some((p) => href.startsWith(p));
}
export function sandboxFor(href) {
  try { return new URL(href).origin === new URL(pageBase()).origin ? SANDBOX_SAME_ORIGIN : SANDBOX; }
  catch { return SANDBOX_SAME_ORIGIN; }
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
    if (!f.getAttribute('src')) f.src = f.dataset.src;
  });
}
