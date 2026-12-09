// "WAV…": length and loop, then an offline render of the current graph with the current weather and states.
import { tr } from '../i18n';
import type { App } from './app';
import { el } from './dom';

export function openWavDialog(app: App): void {
  const dialog = el('dialog', { className: 'dlg dlg-wav' });
  const secs = el('input', { type: 'number', min: '1', max: '600', step: '1', value: String(app.wavSeconds) });
  const loop = el('input', { type: 'checkbox', checked: app.wavLoop });
  const status = el('p', { className: 'mp-hint' });
  const go = el('button', { type: 'button', className: 'is-primary', textContent: tr('app.wavRender') });
  const close = el('button', { type: 'button', textContent: tr('app.close') });
  close.onclick = () => dialog.close();
  go.onclick = async () => {
    go.disabled = true;
    const seconds = Math.max(1, Math.min(600, Number(secs.value) || 20));
    app.wavSeconds = seconds;
    app.wavLoop = loop.checked;
    try {
      const info = await app.exportWav(seconds, loop.checked, (p) => (status.textContent = tr('app.wavRendering', { p: Math.round(p * 100) })));
      status.textContent = info;
    } catch (e) {
      status.textContent = tr('app.runtimeError', { message: e instanceof Error ? e.message : String(e) });
    }
    go.disabled = false;
  };
  dialog.append(
    el('h3', { textContent: tr('app.wavTitle') }),
    el('label', { className: 'mp-field' }, tr('app.wavSeconds'), secs),
    el('label', { className: 'mp-auto' }, loop, tr('app.wavLoop')),
    status,
    el('div', { className: 'dlg-buttons' }, close, go),
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  go.focus();
}
