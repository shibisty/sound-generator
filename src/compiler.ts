// Blueprint graph (blueprintsjs JSON) → JavaScript sound program.
//
// A sound graph ends in Sound Output (Left / Right, pascals at the listener). The graph is pure data flow
// evaluated once per audio sample: every node's `def.js(c)` (nodes.ts) asks for its inputs through `c.in(pin)`
// (the wire's source or the literal typed on the node) and returns `outputPin → JavaScript expression`.
// Nodes with memory (filters, emitters, surfaces) create runtime objects once (`c.obj`) from src/runtime/dsp.js.
// Every node is emitted once, in dependency order, so a shared sub-graph is not computed twice.
//
// The result is the body of `function (H, sr, seed)` returning { process(L, R, n), P, M, T, ext, viz, meter };
// the editor's AudioWorklet, the offline renderer and the exported module run the same text.
import type { Blueprint, NodeDef, NodeInstance, NodeRegistry } from 'blueprintsjs';
import { format } from './i18n/format';
import en from './i18n/en.json';
import { WEATHER } from './weather';
import type {
  CompileOptions,
  CompileResult,
  Diagnostic,
  DiagnosticCode,
  DiagnosticParams,
  JsContext,
  MeterInfo,
  NodeWarningCode,
  ParamInfo,
  Severity,
  SoundNodeDef,
} from './types';

export const OUT_SOUND = 'out.sound';

/** English text of a diagnostic (the UI translates from `code` / `warning` and `params`). */
export function diagnosticMessage(code: DiagnosticCode, params: DiagnosticParams = {}, warning?: NodeWarningCode): string {
  const dict = en as Record<string, string>;
  const key = code === 'node-warning' && warning ? `warn.${warning}` : `diag.${code}`;
  return format(dict[key] ?? key, params);
}

export const ident = (s: unknown): string => String(s).replace(/[^A-Za-z0-9_]/g, '_');

/** JavaScript number literal. */
export function f(n: unknown): string {
  const x = Number(n);
  if (!Number.isFinite(x)) return '0';
  const s = String(x);
  return x < 0 ? `(${s})` : s;
}

/** Parses a literal typed on an unconnected input: a number (also `1e-3`, `5,5`), `true` / `false`. */
export function parseLiteral(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value !== 'string') return null;
  const s = value.trim().toLowerCase().replace(',', '.');
  if (!s) return null;
  if (s === 'true' || s === 'on') return 1;
  if (s === 'false' || s === 'off') return 0;
  const x = Number(s);
  return Number.isFinite(x) ? x : null;
}

/** Name of a channel/parameter as it may appear in a program (and in a game's API). */
export const cleanName = (s: unknown): string => String(s ?? '').trim();

interface Shared {
  decl: string[];
  params: ParamInfo[];
  meters: MeterInfo[];
  triggers: string[];
  ext: string[];
  channels: { name: string; id: string }[];
}

type Report = (severity: Severity, code: DiagnosticCode, params: DiagnosticParams, nodeId: string | undefined, warning?: NodeWarningCode) => void;

/** Compiles a blueprint to a sound program. */
export function compile(bp: Blueprint, registry: NodeRegistry, options: CompileOptions = {}): CompileResult {
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();
  const report: Report = (severity, code, params, nodeId, warning) => {
    const message = diagnosticMessage(code, params, warning);
    const k = `${severity}|${code}|${nodeId || ''}|${message}`;
    if (seen.has(k)) return;
    seen.add(k);
    const d: Diagnostic = { severity, code, message, nodeId };
    if (warning) d.warning = warning;
    if (Object.keys(params).length) d.params = params;
    diagnostics.push(d);
  };
  const title = (def: NodeDef | undefined, node: NodeInstance): string =>
    options.title && def ? options.title(def, node) : node.title || (def ? def.title : node.type);

  const nodes = new Map<string, NodeInstance>(bp.nodes.map((n) => [n.id, n]));
  const incoming = new Map<string, [string, string]>();
  const readers = new Map<string, number>();
  for (const l of bp.links) {
    if (!nodes.has(l.from[0]) || !nodes.has(l.to[0])) continue;
    incoming.set(`${l.to[0]}\0${l.to[1]}`, l.from);
    const k = `${l.from[0]}\0${l.from[1]}`;
    readers.set(k, (readers.get(k) ?? 0) + 1);
  }
  const outputs = bp.nodes.filter((n) => n.type === OUT_SOUND && !n.disabled);
  if (!outputs.length) report('error', 'no-output', {}, undefined);
  if (outputs.length > 1) report('warning', 'many-outputs', {}, outputs[1]!.id);
  const root = outputs[0];

  const sh: Shared = { decl: [], params: [], meters: [], triggers: [], ext: [], channels: [] };
  const lines: string[] = [];
  const meterLines: string[] = [];
  const done = new Map<string, Record<string, string>>();
  const visiting = new Set<string>();
  let counter = 0;
  const fresh = (hint: string): string => `${ident(hint).slice(0, 16) || 't'}_${(counter++).toString(36)}`;

  // the weather that sets the air is always there (temperature, humidity, pressure)
  const paramIndex = new Map<string, number>();
  const addParam = (kind: ParamInfo['kind'], name: string, def: number, min: number, max: number, unit: string): string => {
    const key = `${kind}\0${name}`;
    let i = paramIndex.get(key);
    if (i == null) {
      i = sh.params.length;
      paramIndex.set(key, i);
      sh.params.push({ kind, name, index: i, default: def, min, max, unit });
    }
    return `P[${i}]`;
  };
  const weather = (key: string): string => {
    const w = WEATHER.find((x) => x.key === key);
    return w ? addParam('weather', key, w.default, w.min, w.max, w.unit) : '0';
  };
  const airT = weather('temp');
  const airRh = weather('rh');
  const airP = weather('pressure');

  const zeroOf = (node: NodeInstance, pin: string): string => {
    const p = registry.pin(node, 'in', pin);
    return (p?.type as string) === 'impacts' ? 'H.NONE' : '0';
  };

  /** Emits a node (dependencies first) and returns its output expressions. */
  const emit = (node: NodeInstance): Record<string, string> => {
    const have = done.get(node.id);
    if (have) return have;
    const def = registry.get(node.type) as SoundNodeDef | undefined;
    const outs: Record<string, string> = {};
    if (!def) {
      report('error', 'unknown-node', { type: node.type }, node.id);
      done.set(node.id, outs);
      return outs;
    }
    if (!def.js) {
      report('error', 'no-js', { title: title(def, node) }, node.id);
      done.set(node.id, outs);
      return outs;
    }
    visiting.add(node.id);
    const own: string[] = [];
    const ports = registry.ports(node);
    const c: JsContext = {
      node,
      f,
      prop: (id) => {
        const v = node.props?.[id];
        if (v !== undefined) return v;
        const pd = def.props?.find((p) => p.id === id);
        if (pd) return pd.default;
        return ports.inputs.find((p) => p.id === id)?.default;
      },
      in: (pin) => {
        const src = incoming.get(`${node.id}\0${pin}`);
        if (src) {
          const from = nodes.get(src[0]);
          if (from && !from.disabled) {
            if (visiting.has(from.id)) {
              report('warning', 'cycle', {}, node.id);
              return zeroOf(node, pin);
            }
            const o = emit(from);
            const e = o[src[1]];
            if (e != null) return e;
          }
          return zeroOf(node, pin);
        }
        if (zeroOf(node, pin) === 'H.NONE') return 'H.NONE';
        const raw = node.props?.[pin] ?? ports.inputs.find((p) => p.id === pin)?.default;
        if (raw === undefined || raw === '') return '0';
        const x = parseLiteral(raw);
        if (x == null) {
          report('warning', 'bad-literal', { value: String(raw), pin }, node.id);
          return '0';
        }
        return f(x);
      },
      linked: (pin) => incoming.has(`${node.id}\0${pin}`),
      used: (pin) => (readers.get(`${node.id}\0${pin}`) ?? 0) > 0,
      line: (code) => own.push(code),
      obj: (hint, ctor) => {
        const name = fresh(`o_${hint}`);
        sh.decl.push(`const ${name} = ${ctor};`);
        return name;
      },
      state: (hint, init = '0') => {
        const name = fresh(`s_${hint}`);
        sh.decl.push(`let ${name} = ${init};`);
        return name;
      },
      tmp: (hint = 't') => fresh(hint),
      param: (name, def0, min, max, unit = '') => {
        const n = cleanName(name);
        if (!n) {
          report('warning', 'node-warning', {}, node.id, 'bad-name');
          return f(def0);
        }
        return addParam('param', n, def0, min, max, unit);
      },
      weather,
      channel: (name) => {
        const n = cleanName(name);
        if (!n) {
          report('warning', 'node-warning', {}, node.id, 'bad-name');
          return { amount: '0', trend: '0' };
        }
        const amount = addParam('state', n, 0, 0, 1, '');
        const trend = addParam('trend', n, 0, -1, 1, '');
        if (!sh.channels.some((x) => x.name === n)) sh.channels.push({ name: n, id: ident(n) });
        return { amount, trend };
      },
      trigger: (name) => {
        const n = cleanName(name) || 'Trigger';
        let i = sh.triggers.indexOf(n);
        if (i < 0) {
          i = sh.triggers.length;
          sh.triggers.push(n);
        }
        return `(i === 0 ? T[${i}] : 0)`;
      },
      meter: (label, expr, unit = '') => {
        const i = sh.meters.length;
        sh.meters.push({ label, unit, index: i, nodeId: node.id, ...(node.title ? { title: node.title } : {}) });
        meterLines.push(`M[${i}] = ${expr};`);
      },
      ext: (channel) => {
        const n = cleanName(channel) || 'particles';
        if (!sh.ext.includes(n)) sh.ext.push(n);
        return `EXT[${JSON.stringify(n)}]`;
      },
      warn: (code, params = {}) => report('warning', 'node-warning', params, node.id, code),
    };
    let r: Record<string, string> | void | undefined;
    try {
      r = def.js(c);
    } catch (e) {
      report('error', 'compile-error', { title: title(def, node), error: e instanceof Error ? e.message : String(e) }, node.id);
    }
    visiting.delete(node.id);
    lines.push(`// ${title(def, node).replace(/[\r\n]/g, ' ')} (${node.id})`, ...own);
    for (const [pin, expr] of Object.entries(r || {})) {
      if (!c.used(pin) && node !== root) continue;
      const pd = ports.outputs.find((p) => p.id === pin);
      if ((pd?.type as string) === 'impacts' || /^[A-Za-z_][\w.]*$/.test(expr)) {
        outs[pin] = expr;
        continue;
      }
      const v = fresh(`v_${node.id}_${pin}`);
      lines.push(`const ${v} = ${expr};`);
      outs[pin] = v;
    }
    done.set(node.id, outs);
    return outs;
  };

  let outL = '0';
  let outR = '0';
  let fullScale = 100;
  if (root) {
    const o = emit(root);
    outL = o.L ?? '0';
    outR = o.R ?? outL;
    const fs = parseLiteral(root.props?.fullScale);
    fullScale = fs == null ? 100 : Math.min(160, Math.max(60, fs));
  }

  const NP = sh.params.length;
  const defaults = sh.params.map((p) => f(p.default)).join(', ');
  const source = [
    "'use strict';",
    'const rng = new H.Rng(seed);',
    'const air = new H.Air(sr);',
    'const viz = new H.Viz(512);',
    `const P = new Float64Array([${defaults}]);`,
    `const M = new Float64Array(${Math.max(1, sh.meters.length)});`,
    `const T = new Uint8Array(${Math.max(1, sh.triggers.length)});`,
    `const EXT = {${sh.ext.map((n) => `${JSON.stringify(n)}: new H.External(sr)`).join(', ')}};`,
    'const meter = new H.Meter(sr);',
    `const pFS = ${f(2e-5 * Math.pow(10, fullScale / 20))};`,
    ...sh.decl,
    'function process(L, R, n) {',
    `  air.set(${airT}, ${airRh}, ${airP} / 10);`,
    '  for (let i = 0; i < n; i++) {',
    ...lines.map((l) => '    ' + l),
    `    const l_ = ${outL};`,
    `    const r_ = ${outR};`,
    '    meter.tick(l_, r_);',
    '    L[i] = l_ / pFS;',
    '    R[i] = r_ / pFS;',
    '    if (i === 0) T.fill(0);',
    meterLines.length ? `    if (i === n - 1) { ${meterLines.join(' ')} }` : '',
    '  }',
    '}',
    `return { process, P, M, T, EXT, viz, meter, air, rng, NP: ${NP} };`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    source,
    diagnostics,
    hasErrors: diagnostics.some((d) => d.severity === 'error'),
    params: sh.params,
    meters: sh.meters,
    triggers: sh.triggers,
    channels: sh.channels,
    ext: sh.ext,
    fullScale,
  };
}
