// Basic site footer: free text + in-page links on the left, and the ANUPRESS credit pinned to the
// right. DITP: footer.showCredit: false hides it (the MIT notice itself stays in LICENSE).

import { el } from '../util.js';

import { tr, trn } from '../i18n.js';
export function buildFooter(config, opts = {}) {
  const f = config.footer || {};
  const links = el('div', { class: 'ap-footer__links' },
    (f.links || []).map((l) =>
      el('a', { href: l.tab ? '#' : (l.href || '#'), text: l.label,
        onClick: (e) => { if (l.tab) { e.preventDefault(); opts.onNav?.(l.tab); } } })));

  // DITP: a quiet text credit, one link to the upstream project and one to this fork. The MIT
  // notice itself is in LICENSE.
  const link = (href, text) => el('a', { href, text, target: '_blank', rel: 'noopener', onClick: (e) => e.stopPropagation() });
  const credit = f.showCredit === false ? null : el('span', { class: 'ap-footer__credit ap-footer__credit--quiet' }, [
    link('https://github.com/anupress/grist-advanced-charts', tr('Open source widget by ANUPRESS')),
    tr(' (MIT license), '),
    link('https://github.com/DITP-pilotage/grist-advanced-charts', tr('adapted by DITP')),
  ]);

  const inner = el('div', { class: 'ap-footer__inner' + (opts.editing ? ' ap-editable' : '') }, [
    el('div', { class: 'ap-footer__left' }, [
      f.text ? el('div', { class: 'ap-footer__meta', text: f.text }) : null,
    ]),
    el('div', { class: 'ap-footer__right' }, [links, credit]),
    opts.editing ? el('span', { class: 'ap-edit-tag', text: tr('footer') }) : null,
  ]);
  if (opts.editing) inner.addEventListener('click', () => opts.onEditFooter?.());

  return el('footer', { class: 'ap-footer' }, [inner]);
}
