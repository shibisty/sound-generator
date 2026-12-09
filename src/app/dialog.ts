// Themed, translated replacements for window.confirm / window.alert (native dialogs ignore the theme
// and the interface language of their buttons).
import { tr } from '../i18n';
import { el } from './dom';

function open(message: string, buttons: { label: string; value: boolean; primary?: boolean }[]): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = el('dialog', { className: 'dlg' });
    const row = el('div', { className: 'dlg-buttons' });
    for (const b of buttons) {
      const btn = el('button', { type: 'button', textContent: b.label, className: b.primary ? 'is-primary' : '' });
      btn.addEventListener('click', () => dialog.close(b.value ? 'yes' : 'no'));
      row.append(btn);
    }
    dialog.append(el('p', { textContent: message }), row);
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'yes');
    });
    document.body.append(dialog);
    dialog.showModal();
    (row.querySelector('.is-primary') as HTMLButtonElement | null)?.focus();
  });
}

/** Asks for confirmation; `yes` is the label of the confirming button (default: the generic one). */
export const confirmDialog = (message: string, yes: string = tr('app.confirmYes')): Promise<boolean> =>
  open(message, [
    { label: tr('app.confirmNo'), value: false },
    { label: yes, value: true, primary: true },
  ]);

export const alertDialog = (message: string): Promise<boolean> => open(message, [{ label: tr('app.close'), value: true, primary: true }]);
