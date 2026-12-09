// Project tabs above the graph: click to switch, double-click to rename, × to delete, + for a new sound.
import { tr } from '../i18n';
import { projectName } from './projects';
import type { Project } from './projects';
import { el } from './dom';

export interface TabActions {
  open(id: string): void;
  create(): void;
  rename(id: string, name: string): void;
  remove(id: string): void;
}

export function renderTabs(root: HTMLElement, projects: Project[], activeId: string | null, actions: TabActions): void {
  root.replaceChildren();
  const list = el('div', { className: 'tabs-list' });
  list.setAttribute('role', 'tablist');
  for (const p of projects) {
    const name = projectName(p) || tr('app.untitled');
    const active = p.id === activeId;
    const label = el('span', { className: 'tab-label', textContent: name });
    const tab = el('button', { type: 'button', className: `tab${active ? ' is-active' : ''}`, title: tr('app.renameTip'), dataset: { id: p.id } }, label);
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(active));
    tab.addEventListener('click', () => {
      if (!active) actions.open(p.id);
    });
    tab.addEventListener('dblclick', () => startRename(tab, name, (v) => actions.rename(p.id, v)));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        startRename(tab, name, (v) => actions.rename(p.id, v));
      }
    });
    const close = el('button', { type: 'button', className: 'tab-close', textContent: '×', title: tr('app.deleteProjectTip') });
    close.setAttribute('aria-label', `${tr('app.deleteProjectTip')}: ${name}`);
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      actions.remove(p.id);
    });
    list.append(el('div', { className: `tab-wrap${active ? ' is-active' : ''}` }, tab, close));
  }
  const add = el('button', { type: 'button', className: 'tab-add', textContent: '+', title: tr('app.newProject') });
  add.setAttribute('aria-label', tr('app.newProject'));
  add.addEventListener('click', () => actions.create());
  root.append(list, add);
  list.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function startRename(tab: HTMLButtonElement, current: string, commit: (name: string) => void): void {
  // the field replaces the tab button (no input inside a button)
  const input = el('input', { type: 'text', className: 'tab-input', value: current });
  input.setAttribute('aria-label', tr('app.projectNameLabel'));
  let done = false;
  const finish = (save: boolean) => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    input.replaceWith(tab);
    if (save && v && v !== current) commit(v);
    else tab.focus();
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // keep the editor's shortcuts out of the field
    if (e.key === 'Enter') finish(true);
    else if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  tab.replaceWith(input);
  input.focus();
  input.select();
}
