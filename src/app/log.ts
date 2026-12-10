// Diagnostics list under the preview (click → focus the node).
import { tr } from '../i18n';
import type { Severity } from '@blueprintsjs/sound';
import { el } from './dom';

export interface LogItem {
  severity: Severity;
  text: string;
  node?: string | null;
}

export function renderLog(list: HTMLElement, items: LogItem[], ok: boolean, focus: (nodeId: string) => void, hasNode: (id: string) => boolean): void {
  list.replaceChildren();
  if (!items.length && ok) {
    list.append(el('li', { className: 'is-ok', textContent: tr('app.ok') }));
    return;
  }
  for (const it of items) {
    const li = el('li', { className: it.severity === 'warning' ? 'is-warning' : 'is-error', textContent: it.text });
    const node = it.node;
    if (node && hasNode(node)) {
      li.dataset.node = node;
      li.tabIndex = 0;
      li.addEventListener('click', () => focus(node));
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          focus(node);
        }
      });
    }
    list.append(li);
  }
}
