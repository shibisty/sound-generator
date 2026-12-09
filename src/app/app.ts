// Application state and wiring: graph editor, live recompilation, the sound (AudioWorklet), the listening panel
// (weather, states, parameters, particle feed), the view, persistence, exports.
import { NodeRegistry, normalizeBlueprint } from 'blueprintsjs';
import type { Blueprint, NodeDef, NodeInstance } from 'blueprintsjs';
import { GraphEditor, PIN_COLORS, CATEGORY_COLORS } from 'blueprintsjs/editor';
import { NODES, CATEGORY_COLORS as SOUND_CATEGORY_COLORS, SOCKET_COLORS } from '../nodes';
import { compile } from '../compiler';
import { EXAMPLES, newSound } from '../examples';
import { StateChannels, reviveSettings } from '../states';
import type { ChannelSettings } from '../states';
import { WEATHER_PRESETS, defaultWeather } from '../weather';
import type { WeatherValues } from '../weather';
import { H, encodeWav, loopify, programFactory } from '../runtime/program';
import { soundModule } from '../export-module';
import { diagnosticText, editorText, getLang, setLang, translateDom, tr, trOr } from '../i18n';
import type { Lang } from '../i18n';
import { applyTheme, editorTheme, onSystemThemeChange } from '../theme';
import { setEditorTheme } from '../theme/editor-theme';
import type { ThemeMode } from '../theme';
import type { CompileOptions, CompileResult } from '../types';
import { STORAGE_KEYS, settings } from './settings';
import { makeExport, parseImport, BadImportError, fileBase } from './bundle';
import { alertDialog, confirmDialog } from './dialog';
import { byId, download } from './dom';
import { renderLog } from './log';
import type { LogItem } from './log';
import { initSplitter } from './splitter';
import { buildToolbar } from './toolbar';
import { ProjectStore, projectName } from './projects';
import type { Project, ProjectPreview } from './projects';
import { renderTabs } from './tabs';
import { AudioEngine, NoAudioError, workletModuleText } from './audio';
import { DEFAULT_FEED, feedFrame, reviveFeed } from './feed';
import type { FeedSettings } from './feed';
import { Panel } from './panel';
import { Stage } from './stage';

const programText = (r: CompileResult) => `// sound program: function (H, sr, seed)\n${r.source}`;

export class App {
  readonly registry = new NodeRegistry(NODES);
  readonly projects = new ProjectStore();
  readonly engine = new AudioEngine();
  readonly channels = new StateChannels();
  active: Project | null = null;
  editor: GraphEditor | null = null;
  /** The blueprint as the editor last reported it. */
  current: Blueprint | null = null;
  result: CompileResult | null = null;
  weather: WeatherValues = defaultWeather();
  weatherPreset = 'rain';
  feed: FeedSettings = { ...DEFAULT_FEED };
  monitor = 0;
  meterValues: number[] | null = null;
  playing = false;
  wavSeconds = 30;
  wavLoop = true;
  themeMode: ThemeMode;

  private readonly graphEl = byId('graph');
  private readonly tabsEl = byId('tabs');
  private readonly barEl = byId('bar');
  private readonly logEl = byId('log');
  readonly panel: Panel;
  readonly stage: Stage;
  private compileTimer = 0;
  private saveTimer = 0;
  private dirty = false;
  private panelKey = '';
  private runtimeError = '';
  /** Last values sent to the worklet, by parameter index. */
  private sent = new Map<number, number>();
  private lastFrame = 0;

  readonly titleOpt: CompileOptions = {
    title: (def: NodeDef, node: NodeInstance) => node.title || (this.editor ? this.editor.nodeTitle(def, node.type) : def ? def.title : node.type),
  };

  constructor({ lang, theme }: { lang: Lang; theme: ThemeMode }) {
    setLang(lang);
    this.themeMode = theme;
    Object.assign(PIN_COLORS, SOCKET_COLORS);
    Object.assign(CATEGORY_COLORS, SOUND_CATEGORY_COLORS);
    this.panel = new Panel(this);
    this.stage = new Stage(byId<HTMLCanvasElement>('view'));
    this.engine.onMeters = (m) => {
      const now = performance.now() / 1000;
      this.stage.laeq = m.laeq;
      this.stage.lzeq = m.lzeq;
      this.stage.peak = m.peak;
      this.stage.load = m.load;
      this.stage.addViz(m.viz, now);
      this.meterValues = m.M;
    };
    this.engine.onError = (message) => {
      this.runtimeError = message;
      this.recompileLog();
    };
  }

  async start(): Promise<void> {
    applyTheme(this.themeMode);
    onSystemThemeChange(() => {
      if (this.themeMode === 'system') {
        applyTheme('system');
        this.stage.readColors();
      }
    });
    this.applyLangToDocument();
    this.renderBar();
    initSplitter(byId('split'), byId('side'));
    await this.projects.init();
    await this.restorePending();
    window.addEventListener('pagehide', () => this.stashPending());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.stashPending();
        void this.flush();
      }
    });
    requestAnimationFrame((t) => this.frame(t));
    if (!this.projects.list().length) {
      await this.loadExample('forest');
      return;
    }
    const saved = settings.project();
    const first = (saved && this.projects.get(saved)) || this.projects.list()[0]!;
    this.openProject(first.id);
  }

  /* ------------------------------------------------------------------ settings */
  setTheme(mode: ThemeMode): void {
    this.themeMode = mode;
    settings.setTheme(mode);
    applyTheme(mode);
    this.stage.readColors();
    if (this.editor) setEditorTheme(this.editor, editorTheme(mode));
  }

  setLanguage(lang: Lang): void {
    if (lang === getLang()) return;
    setLang(lang);
    settings.setLang(lang);
    this.applyLangToDocument();
    this.renderBar();
    this.panel.render();
    const bp = this.editor ? this.editor.state.toJSON() : this.current;
    if (bp) this.mountEditor(bp);
  }

  private applyLangToDocument(): void {
    document.documentElement.lang = getLang();
    document.title = tr('app.title');
    translateDom();
  }

  renderBar(): void {
    this.barEl.replaceChildren(...buildToolbar(this));
  }

  /* ------------------------------------------------------------------ persistence */
  persist(): void {
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.flush(), 300);
  }

  async flush(): Promise<void> {
    clearTimeout(this.saveTimer);
    this.dirty = false;
    const p = this.active;
    if (!p) return;
    if (this.editor) p.blueprint = this.editor.state.toJSON();
    await this.projects.save(p);
    settings.setPending(null);
  }

  private stashPending(): void {
    const p = this.active;
    if (!p || !this.dirty) return;
    if (this.editor) p.blueprint = this.editor.state.toJSON();
    settings.setPending(JSON.stringify({ id: p.id, blueprint: p.blueprint, preview: p.preview }));
  }

  private async restorePending(): Promise<void> {
    const raw = settings.pending();
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as { id?: string; blueprint?: unknown; preview?: ProjectPreview };
      const p = data.id ? this.projects.get(data.id) : undefined;
      if (p && data.blueprint && typeof data.blueprint === 'object') {
        p.blueprint = normalizeBlueprint(data.blueprint);
        if (data.preview) p.preview = data.preview;
        await this.projects.save(p);
      }
    } catch (e) {
      console.warn('Unsaved project copy:', e);
    }
    settings.setPending(null);
  }

  private updatePreview(patch: Partial<ProjectPreview>): void {
    if (!this.active) return;
    this.active.preview = { ...this.active.preview, ...patch };
    this.persist();
  }

  /* ------------------------------------------------------------------ projects */
  private renderTabs(): void {
    renderTabs(this.tabsEl, this.projects.list(), this.active?.id ?? null, {
      open: (id) => this.openProject(id),
      create: () => void this.newProject(),
      rename: (id, name) => void this.renameProject(id, name),
      remove: (id) => void this.deleteProject(id),
    });
  }

  openProject(id: string): void {
    const p = this.projects.get(id);
    if (!p) return;
    if (this.active && this.active.id !== id) void this.flush();
    this.active = p;
    settings.setProject(id);
    const pv = p.preview ?? {};
    this.weatherPreset = pv.weatherPreset && WEATHER_PRESETS[pv.weatherPreset] ? pv.weatherPreset : pv.weather ? '' : 'rain';
    this.weather = { ...defaultWeather(), ...(WEATHER_PRESETS[pv.weatherPreset ?? 'rain'] ?? {}), ...(pv.weather ?? {}) };
    this.feed = reviveFeed(pv.feed);
    this.monitor = typeof pv.monitor === 'number' ? pv.monitor : 0;
    this.engine.setMonitor(this.monitor);
    this.channels.sync([], {});
    this.panelKey = '';
    this.stage.clear();
    this.renderBar();
    this.renderTabs();
    this.mountEditor(p.blueprint);
  }

  async addProject(bp: Blueprint, preview?: ProjectPreview, name?: string): Promise<Project> {
    await this.flush();
    const copy = structuredClone(bp);
    copy.name = this.projects.uniqueName((name || bp.name || '').trim() || tr('app.newProjectName'));
    const p = await this.projects.create(copy, preview ? structuredClone(preview) : undefined);
    this.openProject(p.id);
    return p;
  }

  newProject(): Promise<Project> {
    return this.addProject(newSound(), { weatherPreset: 'rain' }, tr('app.newProjectName'));
  }

  async renameProject(id: string, name: string): Promise<void> {
    const p = this.projects.get(id);
    if (!p || !name.trim()) return;
    const v = this.projects.uniqueName(name.trim(), id);
    if (p === this.active && this.editor) {
      this.editor.state.setMeta({ name: v });
      p.blueprint = this.editor.state.toJSON();
    } else p.blueprint.name = v;
    await this.projects.save(p);
    this.renderTabs();
  }

  async deleteProject(id: string): Promise<void> {
    const p = this.projects.get(id);
    if (!p || !(await confirmDialog(tr('app.deleteProjectAsk', { name: projectName(p) || tr('app.untitled') }), tr('app.delete')))) return;
    const list = this.projects.list();
    const i = list.findIndex((x) => x.id === id);
    await this.projects.remove(id);
    if (this.active?.id !== id) {
      this.renderTabs();
      return;
    }
    this.active = null;
    const next = this.projects.list()[Math.max(0, i - 1)];
    if (next) this.openProject(next.id);
    else await this.newProject();
  }

  async loadExample(key: string): Promise<void> {
    const ex = EXAMPLES[key];
    if (!ex) return;
    const bp = ex.make();
    // node titles of the examples are English: translated where the dictionary has them
    for (const n of bp.nodes) if (n.title) n.title = trOr(`title.${n.title}`, n.title);
    await this.addProject(bp, ex.preview, tr(ex.label));
  }

  /* ------------------------------------------------------------------ editor and compilation */
  mountEditor(bp: Blueprint): void {
    this.editor?.destroy();
    this.current = bp;
    this.editor = new GraphEditor({
      blueprint: bp,
      registry: this.registry,
      t: editorText(),
      embedded: true,
      clipboardKey: STORAGE_KEYS.clipboard,
      code: (b) => programText(compile(b, this.registry, this.titleOpt)),
      onChange: (b) => {
        const renamed = b.name !== this.current?.name;
        this.current = b;
        if (this.active) this.active.blueprint = b;
        if (renamed) this.renderTabs();
        this.schedule();
        this.persist();
      },
      onClose: (b) => setTimeout(() => this.mountEditor(b), 0),
    }).mount(this.graphEl);
    setEditorTheme(this.editor, editorTheme(this.themeMode));
    this.current = this.editor.state.toJSON();
    this.recompile();
  }

  private schedule(): void {
    clearTimeout(this.compileTimer);
    this.compileTimer = window.setTimeout(() => this.recompile(), 120);
  }

  recompile(): void {
    const bp = this.current;
    if (!bp) return;
    const r = compile(bp, this.registry, this.titleOpt);
    this.result = r;
    this.runtimeError = '';
    this.channels.sync(r.channels, reviveSettings(this.active?.preview?.states));
    this.stage.fullScale = r.fullScale;
    const key = JSON.stringify([r.params.map((p) => `${p.kind}:${p.name}`), r.triggers, r.ext, r.meters.map((m) => m.label)]);
    if (key !== this.panelKey) {
      this.panelKey = key;
      this.panel.render();
    }
    if (this.playing && !r.hasErrors) this.sendProgram();
    this.recompileLog();
  }

  private recompileLog(): void {
    const r = this.result;
    const bp = this.current;
    if (!r || !bp) return;
    const items: LogItem[] = r.diagnostics.map((d) => ({ severity: d.severity, text: diagnosticText(d), node: d.nodeId }));
    if (this.runtimeError) items.unshift({ severity: 'error', text: tr('app.runtimeError', { message: this.runtimeError }) });
    renderLog(
      this.logEl,
      items,
      !r.hasErrors && !this.runtimeError,
      (id) => this.editor?.focusNode(id),
      (id) => bp.nodes.some((n) => n.id === id),
    );
  }

  /** Current value of every input of the program: [index, value]. */
  values(r: CompileResult | null = this.result): [number, number][] {
    if (!r) return [];
    return r.params.map((p) => {
      let v: number;
      if (p.kind === 'weather') v = this.weather[p.name] ?? p.default;
      else if (p.kind === 'state') v = this.channels.get(p.name)?.value ?? 0;
      else if (p.kind === 'trend') v = this.channels.get(p.name)?.trend ?? 0;
      else v = this.paramValue(p.name, p.default);
      return [p.index, v];
    });
  }

  private sendProgram(): void {
    const r = this.result;
    if (!r || r.hasErrors) return;
    const vals = this.values(r);
    this.sent = new Map(vals);
    this.engine.load(r.source, vals);
  }

  /* ------------------------------------------------------------------ listening */
  async togglePlay(): Promise<void> {
    if (this.playing) {
      this.playing = false;
      await this.engine.stop();
      this.stage.clear();
    } else {
      try {
        await this.engine.start();
      } catch (e) {
        await alertDialog(e instanceof NoAudioError ? tr('app.noAudio') : String(e instanceof Error ? e.message : e));
        return;
      }
      this.playing = true;
      this.sendProgram();
    }
    this.renderBar();
  }

  setMonitor(db: number): void {
    this.monitor = db;
    this.engine.setMonitor(db);
    this.updatePreview({ monitor: db });
  }

  private sendWeather(): void {
    const r = this.result;
    if (!r) return;
    for (const p of r.params) {
      if (p.kind !== 'weather') continue;
      const v = this.weather[p.name] ?? p.default;
      if (this.sent.get(p.index) !== v) {
        this.sent.set(p.index, v);
        this.engine.set(p.index, v);
      }
    }
    this.panel.updateAir();
  }

  setWeather(key: string, value: number, dragging = false): void {
    this.weather[key] = value;
    this.weatherPreset = '';
    this.sendWeather();
    this.updatePreview({ weather: { ...this.weather }, weatherPreset: '' });
    if (!dragging) this.panel.render();
  }

  setWeatherPreset(name: string): void {
    const pr = WEATHER_PRESETS[name];
    if (!pr) return;
    this.weatherPreset = name;
    this.weather = { ...this.weather, ...pr };
    this.sendWeather();
    this.updatePreview({ weather: { ...this.weather }, weatherPreset: name });
    this.panel.render();
  }

  /** Speed of sound and air absorption at 4 and 8 kHz for the panel's weather. */
  airInfo(): { c: number; a4: number; a8: number } {
    const t = this.weather.temp ?? 20;
    const rh = this.weather.rh ?? 50;
    const kPa = (this.weather.pressure ?? 1013.25) / 10;
    return { c: H.soundSpeed(t), a4: H.airAlpha(4000, t, rh, kPa) * 1000, a8: H.airAlpha(8000, t, rh, kPa) * 1000 };
  }

  setChannel<K extends keyof ChannelSettings>(name: string, key: K, value: ChannelSettings[K]): void {
    this.channels.set(name, key, value);
    this.updatePreview({ states: { ...reviveSettings(this.active?.preview?.states), ...this.channels.settings() } });
  }

  snapChannel(name: string): void {
    const c = this.channels.get(name);
    if (c) this.channels.snap(name, c.target);
  }

  paramValue(name: string, def: number): number {
    const v = this.active?.preview?.params?.[name];
    return typeof v === 'number' && Number.isFinite(v) ? v : def;
  }

  setParam(name: string, value: number): void {
    this.updatePreview({ params: { ...this.active?.preview?.params, [name]: value } });
    const p = this.result?.params.find((x) => x.kind === 'param' && x.name === name);
    if (p) {
      this.sent.set(p.index, value);
      this.engine.set(p.index, value);
    }
  }

  fire(name: string): void {
    const i = this.result?.triggers.indexOf(name) ?? -1;
    if (i >= 0) this.engine.trigger(i);
  }

  setFeed<K extends keyof FeedSettings>(key: K, value: FeedSettings[K]): void {
    this.feed = { ...this.feed, [key]: value };
    this.updatePreview({ feed: { ...this.feed } });
  }

  /** Every animation frame: states move, changed inputs go to the worklet, the particle feed, the view. */
  private frame(t: number): void {
    const now = t / 1000;
    const dt = this.lastFrame ? Math.min(0.1, now - this.lastFrame) : 0;
    this.lastFrame = now;
    this.channels.update(dt, now, this.weather);
    const r = this.result;
    if (r && this.playing) {
      for (const p of r.params) {
        if (p.kind !== 'state' && p.kind !== 'trend') continue;
        const c = this.channels.get(p.name);
        const v = c ? (p.kind === 'state' ? c.value : c.trend) : 0;
        const last = this.sent.get(p.index);
        if (last === undefined || Math.abs(last - v) > 1e-4) {
          this.sent.set(p.index, v);
          this.engine.set(p.index, v);
        }
      }
      if (this.feed.on && r.ext.length && dt > 0) {
        const data = feedFrame(this.feed, dt);
        if (data.length) for (const ch of r.ext) this.engine.impacts(ch, data.slice(), dt);
      }
      this.stage.bands = this.engine.bands();
    }
    this.stage.draw(now);
    this.panel.tick();
    requestAnimationFrame((x) => this.frame(x));
  }

  /* ------------------------------------------------------------------ exports */
  async copyJs(): Promise<boolean> {
    if (!this.result) return false;
    try {
      await navigator.clipboard.writeText(programText(this.result));
      return true;
    } catch {
      return false;
    }
  }

  exportJson(): void {
    const bp = this.editor ? this.editor.state.toJSON() : this.current;
    if (!bp) return;
    download(`${fileBase(bp.name)}.sound.json`, JSON.stringify(makeExport(bp, this.active?.preview), null, 2), 'application/json');
  }

  exportModule(): void {
    const r = this.result;
    const bp = this.current;
    if (!r || !bp || r.hasErrors) return;
    download(`${fileBase(bp.name)}.sound.js`, soundModule(bp.name, r, workletModuleText()), 'text/javascript');
  }

  async importFile(file: File): Promise<void> {
    try {
      const { blueprint, preview } = parseImport(JSON.parse(await file.text()));
      await this.addProject(blueprint, preview, blueprint.name && blueprint.name !== 'Sound' ? blueprint.name : file.name.replace(/\.sound\.json$|\.json$/i, ''));
    } catch (e) {
      const error = e instanceof BadImportError ? tr('app.importBadFormat') : e instanceof Error ? e.message : String(e);
      await alertDialog(tr('app.importError', { error }));
    }
  }

  /**
   * Offline render with the current weather and states (and the particle feed, if on), in slices so the page stays
   * responsive; a seamless loop crossfades the end into the start. Returns the summary line.
   */
  async exportWav(seconds: number, loop: boolean, progress: (p: number) => void): Promise<string> {
    const r = this.result;
    const bp = this.current;
    if (!r || !bp || r.hasErrors) return '';
    const sr = 48000;
    const fade = loop ? Math.min(3, seconds / 4) : 0;
    const pre = 1;
    const n = Math.round((seconds + fade) * sr);
    const p = programFactory(r.source)(H, sr, 1);
    for (const [i, v] of this.values(r)) p.P[i] = v;
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    const bl = new Float32Array(128);
    const br = new Float32Array(128);
    let t = -Math.round(pre * sr);
    let nextFeed = t;
    while (t < n) {
      const stop = Math.min(n, t + sr / 2);
      while (t < stop) {
        if (this.feed.on && r.ext.length && t >= nextFeed) {
          const data = feedFrame(this.feed, 1 / 60);
          for (const ch of r.ext) p.EXT[ch]?.push(data, 1 / 60);
          nextFeed += sr / 60;
        }
        p.process(bl, br, 128);
        for (let i = 0; i < 128; i++) {
          const k = t + i;
          if (k >= 0 && k < n) {
            L[k] = bl[i]!;
            R[k] = br[i]!;
          }
        }
        t += 128;
      }
      progress(Math.max(0, t) / n);
      await new Promise((res) => setTimeout(res, 0));
    }
    const out = loop ? loopify(L, R, sr, fade) : { L, R };
    const pFS = 2e-5 * Math.pow(10, r.fullScale / 20);
    let peak = 0;
    let ea = 0;
    const [aL, aR] = [H.aWeighting(sr), H.aWeighting(sr)];
    for (let i = 0; i < out.L.length; i++) {
      let l = out.L[i]! * pFS;
      let rr = out.R[i]! * pFS;
      for (const q of aL) l = q.tick(l);
      for (const q of aR) rr = q.tick(rr);
      ea += 0.5 * (l * l + rr * rr);
      peak = Math.max(peak, Math.abs(out.L[i]!), Math.abs(out.R[i]!));
    }
    const name = `${fileBase(bp.name)}${loop ? '_loop' : ''}.wav`;
    download(name, encodeWav(out.L, out.R, sr), 'audio/wav');
    const peakDb = 20 * Math.log10(Math.max(peak, 1e-9));
    const info = tr('app.wavDone', { name, seconds: (out.L.length / sr).toFixed(1), laeq: (10 * Math.log10(Math.max(ea / out.L.length, 1e-20) / 4e-10)).toFixed(1), peak: peakDb.toFixed(1) });
    return peakDb > 0 ? `${info}. ${tr('app.wavClip', { db: peakDb.toFixed(1) })}` : info;
  }
}
