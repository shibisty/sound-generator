// Toolbar under the view: listen / stop, monitor volume, examples, exports, theme and language.
import { LANGS, LANG_NAMES, getLang, tr } from '../i18n';
import type { Lang, MessageKey } from '../i18n';
import { THEME_MODES } from '../theme';
import type { ThemeMode } from '../theme';
import { EXAMPLES } from '../examples';
import type { App } from './app';
import { el } from './dom';
import { openWavDialog } from './wav-dialog';

const THEME_LABELS: Record<ThemeMode, MessageKey> = { dark: 'app.themeDark', light: 'app.themeLight', system: 'app.themeSystem' };

export function buildToolbar(app: App): HTMLElement[] {
  const play = el('button', { type: 'button', className: `js-play${app.playing ? ' is-on' : ''}`, textContent: tr(app.playing ? 'app.stop' : 'app.play'), title: tr('app.playTip') });
  play.onclick = () => void app.togglePlay();

  const mon = el('input', { type: 'range', min: '-40', max: '20', step: '1', value: String(app.monitor), title: tr('app.monitorTip') });
  const monOut = el('output', { textContent: `${app.monitor} dB` });
  mon.oninput = () => {
    app.setMonitor(Number(mon.value));
    monOut.textContent = `${mon.value} dB`;
  };

  const examples = el('select', { className: 'js-examples', title: tr('app.examplesTip') });
  examples.append(new Option(tr('app.examples'), ''));
  for (const [k, ex] of Object.entries(EXAMPLES)) examples.append(new Option(tr(ex.label), k));
  examples.onchange = () => {
    const v = examples.value;
    examples.value = '';
    void app.loadExample(v);
  };

  const button = (key: MessageKey, onClick: (b: HTMLButtonElement) => void, tip?: MessageKey) => {
    const b = el('button', { type: 'button', textContent: tr(key), ...(tip ? { title: tr(tip) } : {}) });
    b.onclick = () => onClick(b);
    return b;
  };
  const wav = button('app.exportWav', () => openWavDialog(app), 'app.exportWavTip');
  const mod = button('app.exportJs', () => app.exportModule(), 'app.exportJsTip');
  const copy = button('app.copy', async (b) => {
    b.textContent = (await app.copyJs()) ? tr('app.copied') : '✗';
    setTimeout(() => (b.textContent = tr('app.copy')), 1200);
  });
  const exp = button('app.exportJson', () => app.exportJson());
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  file.onchange = () => {
    const f = file.files?.[0];
    file.value = '';
    if (f) void app.importFile(f);
  };
  const imp = button('app.importJson', () => file.click());

  const theme = el('select', { className: 'js-theme', title: tr('app.theme') });
  for (const m of THEME_MODES) theme.append(new Option(tr(THEME_LABELS[m]), m, false, m === app.themeMode));
  theme.onchange = () => app.setTheme(theme.value as ThemeMode);

  const lang = el('select', { className: 'js-lang', title: tr('app.language') });
  for (const l of LANGS) lang.append(new Option(LANG_NAMES[l], l, false, l === getLang()));
  lang.onchange = () => app.setLanguage(lang.value as Lang);

  return [
    play,
    el('label', { className: 'bar-field', title: tr('app.monitorTip') }, tr('app.monitor'), mon, monOut),
    el('span', { className: 'grow' }),
    examples,
    wav,
    mod,
    copy,
    exp,
    imp,
    file,
    el('span', { className: 'bar-break' }),
    el('label', { className: 'bar-field' }, tr('app.theme'), theme),
    el('label', { className: 'bar-field' }, tr('app.language'), lang),
  ];
}
