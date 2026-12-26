import { el } from '../dom.js?v=step9-debug-cleanup-1';

/** 各画面の主タブ。左右キー・Home/Endでも切り替えられる。 */
export function sectionTabs({ id, label, tabs, active, panelId, onSelect }) {
  return el('div', { class: 'district-switch section-tabs', role: 'tablist', 'aria-label': label },
    tabs.map(([key, title], index) => el('button', {
      type: 'button', id: `${id}-${key}`, role: 'tab', 'aria-selected': String(active === key),
      'aria-controls': panelId, tabindex: active === key ? '0' : '-1',
      onclick: () => { if (active !== key) onSelect(key); },
      onkeydown: event => {
        const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
          Home: 0, End: tabs.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        if (tabs[next][0] !== active) onSelect(tabs[next][0]);
      },
    }, title)));
}
