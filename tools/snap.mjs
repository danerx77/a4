// Headless smoke test for the wasm build: runs the real application without a
// DOM and prints the HTML it renders plus any panic message.
// Usage: node tools/smoke.mjs [--dump out.html] [--cmd "open" ...]
import { readFileSync, writeFileSync } from 'node:fs';

const wasmPath = new URL('../web/pdfcraft.wasm', import.meta.url);
const args = process.argv.slice(2);
const dumpIdx = args.indexOf('--dump');
const dumpPath = dumpIdx >= 0 ? args[dumpIdx + 1] : null;
const cmds = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--cmd') cmds.push(args[i + 1]);
}

const dec = new TextDecoder('utf-8');
const enc = new TextEncoder();
let lastHtml = '';
let wasm = null;
let memory = null;

const imports = {
  env: {
    js_render(ptr, len) {
      lastHtml = dec.decode(new Uint8Array(memory.buffer, ptr, len));
    },
    js_register_svg(kptr, klen) {
      const key = dec.decode(new Uint8Array(memory.buffer, kptr, klen));
      registered.add(key);
    },
    js_open_file() {},
    js_download(namePtr, nameLen, dataPtr, dataLen) {
      const name = dec.decode(new Uint8Array(memory.buffer, namePtr, nameLen));
      const bytes = new Uint8Array(memory.buffer.slice(0, 0));
      downloads.push({ name, size: dataLen, bytes: Buffer.from(new Uint8Array(memory.buffer, dataPtr, dataLen)) });
    },
    js_print() {
      prints++;
    },
    js_set_title(ptr, len) {
      title = dec.decode(new Uint8Array(memory.buffer, ptr, len));
    },
    js_storage_set(kp, kl, vp, vl) {
      storage.set(dec.decode(new Uint8Array(memory.buffer, kp, kl)), dec.decode(new Uint8Array(memory.buffer, vp, vl)));
    },
    js_toast_timer() {},
    js_focus_hint() {},
    js_log(ptr, len) {
      console.log('[log]', dec.decode(new Uint8Array(memory.buffer, ptr, len)));
    },
    js_confirm() {
      return 1;
    },
    js_scroll_to() {},
    js_clipboard_text() {},
    js_now() {
      return Date.now();
    },
    js_open_url(ptr, len) {
      urls.push(dec.decode(new Uint8Array(memory.buffer, ptr, len)));
    },
  },
};

const registered = new Set();
const downloads = [];
const urls = [];
const storage = new Map();
let prints = 0;
let title = '';

const bytes = readFileSync(wasmPath);
const { instance } = await WebAssembly.instantiate(bytes, imports);
wasm = instance.exports;
memory = wasm.memory;

function call1(text, fn) {
  const b = enc.encode(text);
  const p = wasm.pf_alloc(b.length);
  if (b.length) new Uint8Array(memory.buffer, p, b.length).set(b);
  try {
    return fn(p, b.length);
  } finally {
    wasm.pf_dealloc(p, b.length);
  }
}

function cmd(name) {
  call1(name, (p, l) => wasm.pf_cmd(p, l));
}

function bind(name, value) {
  const a = enc.encode(name);
  const b = enc.encode(String(value));
  const ap = wasm.pf_alloc(a.length);
  const bp = wasm.pf_alloc(b.length);
  if (a.length) new Uint8Array(memory.buffer, ap, a.length).set(a);
  if (b.length) new Uint8Array(memory.buffer, bp, b.length).set(b);
  try {
    wasm.pf_bind(ap, a.length, bp, b.length);
  } finally {
    wasm.pf_dealloc(ap, a.length);
    wasm.pf_dealloc(bp, b.length);
  }
}

const failures = [];
function expect(name, condition) {
  if (!condition) failures.push(name);
  console.log((condition ? 'ok   ' : 'FAIL ') + name);
}


wasm.pf_resize(1440, 900);
wasm.pf_init();
const out = {};
out.home = lastHtml;
cmd('sample:report');
cmd('sample:contract');
out.organize = lastHtml;
cmd('split');
out.split = lastHtml;
cmd('mode:view');
out.viewer = lastHtml;
cmd('home');
out.home2 = lastHtml;
cmd('tab-menu');
out.tabmenu = lastHtml;
for (const [k, v] of Object.entries(out)) {
  writeFileSync(new URL(`../target/snap-${k}.html`, import.meta.url), v);
  console.log(k, v.length);
}
if (process.env.PANIC) console.log('panic?', lastHtml.includes('panic'));
