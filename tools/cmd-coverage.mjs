// Walks the whole UI: renders every state, collects every `data-cmd` the Rust
// renderer emits and replays each one to make sure the dispatcher handles it.
import { readFileSync } from 'node:fs';

const bytes = readFileSync(new URL('../web/pdfcraft.wasm', import.meta.url));
const dec = new TextDecoder();
const enc = new TextEncoder();
let wasm = null;
let memory = null;
let html = '';

const imports = {
  env: {
    js_render(p, l) {
      html = dec.decode(new Uint8Array(memory.buffer, p, l));
    },
    js_register_svg() {},
    js_open_file() {},
    js_download() {},
    js_print() {},
    js_set_title() {},
    js_storage_set() {},
    js_toast_timer() {},
    js_focus_hint() {},
    js_log() {},
    js_confirm() {
      return 1;
    },
    js_scroll_to() {},
    js_clipboard_text() {},
    js_now() {
      return Date.now();
    },
    js_open_url() {},
  },
};

const { instance } = await WebAssembly.instantiate(bytes, imports);
wasm = instance.exports;
memory = wasm.memory;

const call1 = (text, fn) => {
  const b = enc.encode(text);
  const p = wasm.pf_alloc(b.length);
  if (b.length) new Uint8Array(memory.buffer, p, b.length).set(b);
  try {
    return fn(p, b.length);
  } finally {
    wasm.pf_dealloc(p, b.length);
  }
};
let lastCmd = '';
const cmd = (name) => {
  lastCmd = name;
  try {
    return call1(name, (p, l) => wasm.pf_cmd(p, l));
  } catch (err) {
    console.log('CRASH in command:', name, '\n', err && err.message);
    process.exitCode = 2;
    return undefined;
  }
};
const handled = () => wasm.pf_last_cmd_handled() === 1;

wasm.pf_resize(1440, 900);
wasm.pf_init();

const seen = new Map();
function harvest(state) {
  for (const m of html.matchAll(/data-cmd="([^"]+)"/g)) {
    if (!seen.has(m[1])) seen.set(m[1], state);
  }
}

const states = [];
harvest('home');
states.push('home');

cmd('sample:report');
harvest('organize');
cmd('dlg:hf');
harvest('hf');
cmd('dlg:close');
cmd('dlg:wm');
harvest('wm');
cmd('dlg:close');
cmd('dlg:newpdf');
harvest('newpdf');
cmd('dlg:close');
cmd('dlg:saveas');
harvest('saveas');
cmd('dlg:close');
cmd('dlg:props');
harvest('props');
cmd('dlg:close');
cmd('dlg:prefs');
harvest('prefs');
cmd('dlg:close');
cmd('dlg:print');
harvest('print');
cmd('dlg:close');
cmd('dlg:merge');
harvest('merge');
cmd('dlg:close');
cmd('dlg:url');
harvest('url');
cmd('dlg:close');
cmd('dlg:help');
harvest('help');
cmd('dlg:close');
cmd('dlg:shortcuts');
harvest('shortcuts');
cmd('dlg:close');
cmd('dlg:about');
harvest('about');
cmd('dlg:close');
cmd('dlg:insert-blank');
harvest('insert');
cmd('dlg:close');
cmd('tools');
harvest('tools-panel');
cmd('tools');
cmd('mode:view');
harvest('viewer');
cmd('tool:comment');
harvest('comment-tool');
cmd('tool:text');
harvest('text-tool');
cmd('find:open');
harvest('find');
cmd('sidebar');
harvest('sidebar');

// Filter out the commands that are pure UI plumbing.
const skip = new Set(['dlg:noop']);
const unhandled = [];
for (const [name, state] of seen) {
  if (skip.has(name)) continue;
  console.log('  try', name);
  cmd('sample:report'); // fresh state before each replay
  cmd(name);
  if (!handled()) unhandled.push({ name, state });
}

console.log('collected commands:', seen.size);
const byState = {};
for (const [name, state] of seen) (byState[state] ||= []).push(name);
for (const [state, list] of Object.entries(byState)) {
  console.log(' ', state.padEnd(12), list.length);
}

if (unhandled.length) {
  console.log('\nUNHANDLED (' + unhandled.length + '):');
  for (const u of unhandled) console.log('  ', u.name, 'from', u.state);
  process.exitCode = 1;
}
if (!unhandled.length && process.exitCode !== 2) console.log('\nevery emitted command is handled');
