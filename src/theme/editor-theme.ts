// Editor colour themes for blueprintsjs 0.2.0, which has a dark-only stylesheet.
// This is the stylesheet of blueprintsjs 0.3.0 (../blueprintsjs, src/editor/styles.ts): the same rules with every
// colour as a --bpe-* token, plus a light theme and `auto`. Injected after the editor's own <style>, so the same
// selectors win. Once 0.3.0 (theme option + setTheme) is on npm, delete this file: the app already prefers setTheme.
import type { GraphEditor } from 'blueprintsjs/editor';

/** Editor colour theme: `auto` follows `prefers-color-scheme`. */
export type EditorTheme = 'dark' | 'light' | 'auto';

/**
 * Colour tokens of the editor themes. Every colour of `EDITOR_CSS` reads one of these as
 * `var(--bpe-<name>)`; override any of them on `.bpe` (or a more specific selector) to restyle.
 */
export const THEME_TOKENS: Record<'dark' | 'light', Record<string, string>> = {
  dark: {
    bg: '#1b1c1f',
    panel: '#232528',
    'panel-2': '#26282c',
    grid: '#26282c',
    line: '#111',
    text: '#d7d9dd',
    'text-2': '#c9ccd1',
    'input-bg': '#121315',
    control: '#3a3d43',
    'control-hover': '#4a4d53',
    'control-strong': '#888',
    hover: '#2e3034',
    'node-bg': 'rgba(32,34,38,.96)',
    'node-border': '#0b0b0c',
    shadow: 'rgba(0,0,0,.45)',
    'shadow-lg': 'rgba(0,0,0,.6)',
    glow: 'rgba(255,255,255,.25)',
    selected: '#ffb300',
    'wire-selected': '#ffd54f',
    error: '#e05252',
    'error-text': '#ff8a80',
    warning: '#e0a33a',
    ok: '#5cb85c',
    danger: '#8e2a2a',
    'comment-bg': 'rgba(255,255,255,.05)',
    'comment-border': 'rgba(255,255,255,.12)',
    'comment-head': 'rgba(255,255,255,.08)',
    'comment-grip': 'rgba(255,255,255,.3)',
    'minimap-bg': 'rgba(18,19,21,.85)',
    'minimap-node': '#5b5f66',
    'minimap-view': 'rgba(255,255,255,.06)',
    'code-bg': '#141517',
    't-comment': '#6a9955',
    't-string': '#ce9178',
    't-number': '#b5cea8',
    't-keyword': '#569cd6',
    't-literal': '#4fc1ff',
    't-helper': '#dcdcaa',
    exec: '#ffffff',
  },
  light: {
    bg: '#f4f5f7',
    panel: '#eceef1',
    'panel-2': '#e4e7eb',
    grid: '#e1e4e8',
    line: '#c3c8cf',
    text: '#1f2328',
    'text-2': '#3b4048',
    'input-bg': '#ffffff',
    control: '#d0d5dc',
    'control-hover': '#bcc2ca',
    'control-strong': '#7d848d',
    hover: '#dde2e8',
    'node-bg': 'rgba(255,255,255,.97)',
    'node-border': '#b6bcc4',
    shadow: 'rgba(15,23,42,.16)',
    'shadow-lg': 'rgba(15,23,42,.22)',
    glow: 'rgba(0,0,0,.18)',
    selected: '#e08e00',
    'wire-selected': '#f0a000',
    error: '#d13b3b',
    'error-text': '#c62828',
    warning: '#c27c0e',
    ok: '#3d9a3d',
    danger: '#f3b9b9',
    'comment-bg': 'rgba(0,0,0,.035)',
    'comment-border': 'rgba(0,0,0,.14)',
    'comment-head': 'rgba(0,0,0,.06)',
    'comment-grip': 'rgba(0,0,0,.3)',
    'minimap-bg': 'rgba(255,255,255,.9)',
    'minimap-node': '#a3a9b1',
    'minimap-view': 'rgba(0,0,0,.06)',
    'code-bg': '#fbfbfc',
    't-comment': '#008000',
    't-string': '#a31515',
    't-number': '#098658',
    't-keyword': '#0000ff',
    't-literal': '#0070c1',
    't-helper': '#795e26',
    exec: '#3b4048',
  },
};

const tokens = (t: Record<string, string>): string =>
  Object.entries(t)
    .map(([k, v]) => `--bpe-${k}:${v}`)
    .join(';');
/** Light-only fixes: the exec pin colour (white in PIN_COLORS) must stay visible on a light canvas. */
const lightFix = (sel: string): string =>
  `${sel} .bpe-pin[data-type=exec] .bpe-dot{--c:var(--bpe-exec) !important}${sel} .bpe-wire.is-exec{stroke:var(--bpe-exec)}`;

const THEME_CSS = `
.bpe{${tokens(THEME_TOKENS.dark)};color-scheme:dark}
.bpe[data-theme=light]{${tokens(THEME_TOKENS.light)};color-scheme:light}
${lightFix('.bpe[data-theme=light]')}
@media (prefers-color-scheme: light){.bpe[data-theme=auto]{${tokens(THEME_TOKENS.light)};color-scheme:light}${lightFix('.bpe[data-theme=auto]')}}`;

export const EDITOR_CSS: string = `${THEME_CSS}
.bpe{position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;background:var(--bpe-bg);color:var(--bpe-text);font:13px/1.35 system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;text-align:start}
.bpe.bpe--embedded{position:absolute;z-index:auto}
.bpe.is-readonly .bpe-canvas{cursor:grab}.bpe.is-readonly .bpe-canvas.is-panning{cursor:grabbing}
.bpe.is-readonly .bpe-node{cursor:pointer}.bpe.is-readonly .bpe-dot{cursor:inherit}
.bpe-node-lines{padding:4px 8px 6px;font-size:12px;line-height:1.35;color:var(--bpe-text-2);max-width:260px;display:flex;flex-direction:column;gap:2px}
.bpe-title{font-weight:600;font-size:14px;padding:0 4px}
.bpe-lit.is-readonly{opacity:.8;padding:0 4px;font-size:12px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bpe *{box-sizing:border-box}
.bpe button{font:inherit;color:inherit}
.bpe input,.bpe select,.bpe textarea{font:inherit;color:inherit;background:var(--bpe-input-bg);border:1px solid var(--bpe-control);border-radius:3px;padding:4px 6px;min-width:0}
.bpe input:focus,.bpe select:focus,.bpe textarea:focus{outline:none;border-color:var(--bpe-accent,#d278c9)}
.bpe select option{background:var(--bpe-input-bg);color:var(--bpe-text)}
.bpe input[type=checkbox]{width:auto;accent-color:var(--bpe-accent,#d278c9)}
.bpe-top{display:flex;align-items:center;gap:6px;padding:6px 8px;background:var(--bpe-panel-2);border-bottom:1px solid var(--bpe-line)}
.bpe-name{font-weight:600;font-size:14px;background:transparent !important;border-color:transparent !important;width:260px}
.bpe-name:hover{border-color:var(--bpe-control) !important}
.bpe-badge{font-size:11px;padding:2px 7px;border-radius:9px;background:var(--bpe-control);white-space:nowrap}
.bpe-tabs{display:flex;margin-inline-start:12px;background:var(--bpe-input-bg);border-radius:4px;padding:2px}
.bpe-tab{border:0;background:none;padding:4px 12px;border-radius:3px;cursor:pointer}
.bpe-tab.is-active{background:var(--bpe-control)}
.bpe-spacer{flex:1}
.bpe-tbtn{border:0;background:none;cursor:pointer;padding:5px 8px;border-radius:3px;line-height:1;white-space:nowrap}
.bpe-tbtn:hover{background:var(--bpe-control)}
.bpe-tbtn[disabled]{opacity:.35;cursor:default;background:none}
.bpe-tbtn.is-primary{background:var(--bpe-accent,#d278c9);color:#fff}
.bpe-problems-btn.has-errors{color:var(--bpe-error-text)}
.bpe-main{flex:1;display:flex;min-height:0}
.bpe-palette{width:230px;flex-shrink:0;display:flex;flex-direction:column;background:var(--bpe-panel);border-inline-end:1px solid var(--bpe-line)}
.bpe-palette-search{margin:8px;width:calc(100% - 16px)}
.bpe-palette-list{flex:1;overflow:auto;padding-bottom:12px}
.bpe-cat{padding:8px 10px 3px;font-size:10px;text-transform:uppercase;letter-spacing:.06em;opacity:.6;display:flex;align-items:center;gap:6px}
.bpe-cat i{width:8px;height:8px;border-radius:2px;display:inline-block}
.bpe-pitem{padding:4px 10px 4px 24px;cursor:grab;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bpe-pitem:hover,.bpe-pitem.is-active{background:var(--bpe-hover)}
.bpe-canvas{flex:1;position:relative;overflow:hidden;outline:none;background-color:var(--bpe-bg);background-image:linear-gradient(var(--bpe-grid) 1px,transparent 1px),linear-gradient(90deg,var(--bpe-grid) 1px,transparent 1px);touch-action:none;user-select:none;-webkit-user-select:none}
.bpe-canvas.is-panning{cursor:grabbing}
.bpe-viewport{position:absolute;left:0;top:0;transform-origin:0 0}
.bpe-wires,.bpe-overlay{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
.bpe-wire{fill:none;stroke-width:2;opacity:.9}
.bpe-wire.is-exec{stroke-width:3}
.bpe-wire.is-selected{stroke:var(--bpe-wire-selected) !important;stroke-width:4;opacity:1}
.bpe-wire-hit{fill:none;stroke:transparent;stroke-width:12;pointer-events:stroke;cursor:pointer}
.bpe-temp{fill:none;stroke-width:2;stroke-dasharray:6 4}
.bpe-node{position:absolute;min-width:150px;background:var(--bpe-node-bg);border:1px solid var(--bpe-node-border);border-radius:6px;box-shadow:0 2px 8px var(--bpe-shadow);cursor:default}
.bpe-node.is-selected{outline:2px solid var(--bpe-selected);outline-offset:1px}
.bpe-node.has-error{border-color:var(--bpe-error);box-shadow:0 0 0 1px var(--bpe-error),0 2px 8px var(--bpe-shadow)}
.bpe-node.is-disabled{opacity:.45}
.bpe-node.is-disabled .bpe-node-head{background-image:repeating-linear-gradient(45deg,transparent 0 6px,rgba(0,0,0,.25) 6px 12px)}
.bpe-node-head{padding:5px 10px;border-radius:5px 5px 0 0;font-weight:600;color:#fff;cursor:move;white-space:nowrap;display:flex;align-items:center;gap:6px}
.bpe-node-head .bpe-ev{font-size:10px;opacity:.85}
.bpe-node-sub{padding:3px 10px 0;font-size:11px;opacity:.65;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px}
.bpe-node-body{display:flex;justify-content:space-between;gap:14px;padding:5px 0 7px}
.bpe-col{display:flex;flex-direction:column;gap:3px;min-width:0}
.bpe-col.is-out{align-items:flex-end}
.bpe-pin{display:flex;align-items:center;gap:5px;min-height:20px;white-space:nowrap}
.bpe-pin.is-in{padding-inline-start:6px}
.bpe-pin.is-out{padding-inline-end:6px;flex-direction:row-reverse}
.bpe-dot{width:12px;height:12px;border-radius:50%;border:2px solid var(--c);background:transparent;cursor:crosshair;flex-shrink:0}
.bpe-pin.is-linked .bpe-dot{background:var(--c)}
.bpe-pin[data-type=exec] .bpe-dot{border-radius:0;border:0;background:var(--c);clip-path:polygon(0 0,60% 0,100% 50%,60% 100%,0 100%);opacity:.45;width:13px;height:14px}
.bpe-pin[data-type=exec].is-linked .bpe-dot{opacity:1}
.bpe-dot:hover,.bpe-pin.is-target .bpe-dot{box-shadow:0 0 0 3px var(--bpe-glow)}
.bpe-pin.is-bad .bpe-dot{opacity:.15}
.bpe-pin-label{font-size:12px;opacity:.9}
.bpe-lit{width:96px;padding:1px 4px !important;font-size:11px}
.bpe-lit[type=number]{width:64px}
.bpe-comment{position:absolute;border-radius:6px;background:var(--bpe-comment-bg);border:1px solid var(--bpe-comment-border)}
.bpe-comment.is-selected{border-color:var(--bpe-selected)}
.bpe-comment-head{padding:4px 8px;font-weight:600;font-size:14px;background:var(--bpe-comment-head);border-radius:6px 6px 0 0;cursor:move;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bpe-comment-resize{position:absolute;right:0;bottom:0;width:14px;height:14px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,var(--bpe-comment-grip) 50%)}
.bpe-marquee{position:absolute;border:1px dashed var(--bpe-selected);background:rgba(255,179,0,.08);pointer-events:none}
.bpe-hint{position:absolute;left:50%;top:45%;transform:translate(-50%,-50%);opacity:.45;text-align:center;pointer-events:none;max-width:360px}
.bpe-zoom{position:absolute;left:8px;bottom:6px;font-size:11px;opacity:.5;pointer-events:none}
.bpe-minimap{position:absolute;right:10px;bottom:10px;width:180px;height:116px;opacity:.85;background:var(--bpe-minimap-bg);border:1px solid var(--bpe-control);border-radius:4px;cursor:pointer}
.bpe-minimap rect.n{fill:var(--bpe-minimap-node)}
.bpe-minimap rect.n.s{fill:var(--bpe-selected)}
.bpe-minimap rect.v{fill:var(--bpe-minimap-view);stroke:var(--bpe-text);stroke-width:1}
.bpe-search{position:absolute;z-index:5;width:280px;max-height:360px;display:flex;flex-direction:column;background:var(--bpe-panel-2);border:1px solid var(--bpe-line);border-radius:6px;box-shadow:0 6px 20px var(--bpe-shadow-lg)}
.bpe-search input{margin:6px}
.bpe-search-list{overflow:auto;padding-bottom:6px}
.bpe-search .bpe-pitem{cursor:pointer;padding-inline-start:16px}
.bpe-search .bpe-cat{padding-top:6px}
.bpe-search-desc{padding:6px 10px;border-top:1px solid var(--bpe-line);font-size:11px;opacity:.7;min-height:30px}
.bpe-details{width:300px;flex-shrink:0;overflow:auto;background:var(--bpe-panel);border-inline-start:1px solid var(--bpe-line);padding:10px 12px 20px}
.bpe-details h3{margin:0 0 2px;font-size:14px}
.bpe-details h4{margin:16px 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;opacity:.6;display:flex;justify-content:space-between;align-items:center}
.bpe-details .bpe-type{font-size:11px;opacity:.5;font-family:ui-monospace,Menlo,Consolas,monospace}
.bpe-details p{margin:6px 0;opacity:.75;font-size:12px}
.bpe-field{margin:0 0 9px}
.bpe-field>label{display:block;font-size:12px;opacity:.8;margin-bottom:3px}
.bpe-field input:not([type=checkbox]),.bpe-field select,.bpe-field textarea{width:100%}
.bpe-field textarea{font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;resize:vertical;min-height:120px;tab-size:2}
.bpe-field.is-invalid input{border-color:var(--bpe-error)}
.bpe-err-msg{color:var(--bpe-error-text);font-size:11px;margin-top:2px}
.bpe-check{display:flex;align-items:center;gap:6px;margin:4px 0}
.bpe-row{display:flex;gap:4px;align-items:center;margin-bottom:4px}
.bpe-row input,.bpe-row select{flex:1}
.bpe-row .bpe-x{flex:0 0 auto}
.bpe-x{border:0;background:none;cursor:pointer;opacity:.6;padding:2px 6px;border-radius:3px}
.bpe-x:hover{opacity:1;background:var(--bpe-control)}
.bpe-add{border:1px dashed var(--bpe-control-hover);background:none;border-radius:3px;cursor:pointer;padding:3px 8px;font-size:12px;opacity:.8}
.bpe-add:hover{opacity:1;border-color:var(--bpe-control-strong)}
.bpe-btn{border:0;background:var(--bpe-control);border-radius:3px;cursor:pointer;padding:5px 10px}
.bpe-btn:hover{background:var(--bpe-control-hover)}
.bpe-btn.is-danger:hover{background:var(--bpe-danger)}
.bpe-inline{display:flex;gap:4px}
.bpe-inline input{flex:1}
.bpe-problems{list-style:none;margin:0;padding:0;font-size:12px}
.bpe-problems li{padding:4px 4px 4px 18px;position:relative;cursor:pointer;border-radius:3px}
.bpe-problems li:hover{background:var(--bpe-hover)}
.bpe-problems li::before{content:'';position:absolute;left:5px;top:9px;width:7px;height:7px;border-radius:50%;background:var(--bpe-error)}
.bpe-problems li.is-warning::before{background:var(--bpe-warning)}
.bpe-problems li.is-ok{cursor:default}
.bpe-problems li.is-ok::before{background:var(--bpe-ok)}
.bpe-code{flex:1;overflow:auto;margin:0;background:var(--bpe-code-bg);padding:10px 0;font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;counter-reset:ln;tab-size:2;direction:ltr;text-align:left}
.bpe-code[hidden],.bpe-canvas[hidden]{display:none}
.bpe-code code{display:block;white-space:pre}
.bpe-ln{display:block;padding-right:12px}
.bpe-ln::before{counter-increment:ln;content:counter(ln);display:inline-block;width:3.5em;padding-right:1em;text-align:right;opacity:.3;user-select:none}
.bpe-ln.is-node{cursor:pointer}
.bpe-ln.is-node:hover{background:var(--bpe-hover)}
.bpe-t-comment{color:var(--bpe-t-comment)}.bpe-t-string{color:var(--bpe-t-string)}.bpe-t-number{color:var(--bpe-t-number)}.bpe-t-keyword{color:var(--bpe-t-keyword)}.bpe-t-literal{color:var(--bpe-t-literal)}.bpe-t-helper{color:var(--bpe-t-helper)}
.bpe-help{font-size:11px;opacity:.55;line-height:1.6}
.bpe-help kbd{background:var(--bpe-control);border-radius:3px;padding:0 4px;font:11px ui-monospace,Menlo,Consolas,monospace}
.bpe[dir=rtl] .bpe-pin.is-in{flex-direction:row}
`;

const STYLE_ID = 'shader-bpe-theme';
type Themed = GraphEditor & { setTheme?: (t: EditorTheme) => void };

/** Applies the theme to a mounted editor (native `setTheme` when the package has it). */
export function setEditorTheme(editor: GraphEditor, theme: EditorTheme): void {
  const ed = editor as Themed;
  if (typeof ed.setTheme === 'function') {
    ed.setTheme(theme);
    return;
  }
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = EDITOR_CSS;
  }
  document.head.append(style); // (re)append: must come after the editor's stylesheet
  editor.root.setAttribute('data-theme', theme);
}
