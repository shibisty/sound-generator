// Shared types of the sound compiler, the node set and the runtime.
import type { NodeDef, NodeInstance, PinDef, PinType } from 'blueprintsjs';

/** Pin types: `number` — a signal or a value (a float per sample), `impacts` — a stream of hits (rain drops, particles). */
export type SoundPinType = 'number' | 'impacts';

/** blueprintsjs has a closed `PinType` set; the sound types are passed through as they are (equal types connect). */
export const asPinType = (t: SoundPinType): PinType => t as PinType;

export type Severity = 'error' | 'warning';

/** Stable diagnostic codes; the text shown to the user is translated from the code and params. */
export type DiagnosticCode = 'no-output' | 'many-outputs' | 'cycle' | 'bad-literal' | 'unknown-node' | 'no-js' | 'compile-error' | 'node-warning';

/** Codes of node warnings (`c.warn(code, params)`). */
export type NodeWarningCode = 'bad-name' | 'far-near' | 'same-name';

export type DiagnosticParams = Record<string, string | number>;

export interface Diagnostic {
  severity: Severity;
  code: DiagnosticCode;
  /** English text (logs, tests). */
  message: string;
  warning?: NodeWarningCode;
  params?: DiagnosticParams;
  nodeId?: string;
}

/** A value the program reads from outside: a parameter, the weather, a state channel. */
export interface ParamInfo {
  /** `param` (Parameter node), `weather` (fixed weather keys), `state` (state channel amount), `trend` (its trend). */
  kind: 'param' | 'weather' | 'state' | 'trend';
  name: string;
  index: number;
  default: number;
  min: number;
  max: number;
  unit: string;
}

/** A value the program writes for the panel (drops per second, levels). */
export interface MeterInfo {
  label: string;
  unit: string;
  index: number;
  nodeId: string;
  /** Title of the node instance, when it has its own. */
  title?: string;
}

/** What a node's `js(c)` handler gets: it returns JavaScript expressions of its outputs, per audio sample. */
export interface JsContext {
  readonly node: NodeInstance;
  /** JavaScript number literal. */
  f(n: unknown): string;
  /** A setting of the node (or its default). */
  prop(id: string): unknown;
  /** Expression of an input: the wire's source or the literal typed on the node. Impacts inputs give a stream. */
  in(pinId: string): string;
  linked(pinId: string): boolean;
  /** Whether something reads an output. */
  used(pinId: string): boolean;
  /** A statement run every sample before the node's outputs. */
  line(code: string): void;
  /** An object made once when the program starts (`sr`, `rng`, `air`, `viz`, `H` are in scope); returns its name. */
  obj(hint: string, ctor: string): string;
  /** A variable kept between samples. */
  state(hint: string, init?: string): string;
  /** A fresh local name. */
  tmp(hint?: string): string;
  /** A parameter shown in the panel (and set by a game): its expression. */
  param(name: string, def: number, min: number, max: number, unit?: string): string;
  /** A weather value (see WEATHER in weather.ts). */
  weather(key: string): string;
  /** A state channel (wet, frozen…): amount and trend. */
  channel(name: string): { amount: string; trend: string };
  /** A named trigger (a button in the panel, `trigger(name)` in a game): 1 for one sample. */
  trigger(name: string): string;
  /** A value for the panel, written once per block. */
  meter(label: string, expr: string, unit?: string): void;
  /** Impacts sent from outside on a channel (particles, a game): the stream object. */
  ext(channel: string): string;
  warn(code: NodeWarningCode, params?: DiagnosticParams): void;
}

export type JsOutputs = Record<string, string>;

/** A blueprintsjs node definition plus the JavaScript handler. */
export interface SoundNodeDef extends NodeDef {
  js?(c: JsContext): JsOutputs | undefined | void;
}

export interface CompileOptions {
  /** Display title of a node (translated titles come from the editor). */
  title?: (def: NodeDef, node: NodeInstance) => string;
}

export interface CompileResult {
  /** Body of `function (H, sr, seed)` that returns the program. */
  source: string;
  diagnostics: Diagnostic[];
  hasErrors: boolean;
  params: ParamInfo[];
  meters: MeterInfo[];
  triggers: string[];
  /** State channels read: name → index of the amount. */
  channels: { name: string; id: string }[];
  /** Outside impact channels. */
  ext: string[];
  /** dB SPL at 0 dBFS (Sound Output). */
  fullScale: number;
}

export type { NodeInstance, PinDef };
