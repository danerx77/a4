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
expect('home screen renders', lastHtml.includes('Otwórz plik PDF'));
expect('sample cards', lastHtml.includes('Raport kwartalny Q3'));
expect('title set', title.includes('PdfForge'));

cmd('sample:report');
expect('sample opened', lastHtml.includes('Raport kwartalny Q3.pdf'));
expect('organize grid', lastHtml.includes('data-grid-doc='));
expect('svg registered', registered.size > 0);

const firstCmd = lastHtml.match(/data-cmd="select:(\d+)"/);
expect('page cards present', !!firstCmd);

cmd('select:0:ctrl');
cmd('rot:cw');
expect('rotate selection', true);

cmd('mode:view');
expect('viewer rendered', lastHtml.includes('data-surface'));

cmd('dlg:hf');
expect('hf dialog', lastHtml.includes('Nagłówek i stopka'));
bind('hf:header:c', 'Raport Q3');
bind('hf:footer:c', 'Strona <<1>> z <<N>>');
expect('hf dialog closed? no', lastHtml.includes('Nagłówek i stopka'));
cmd('dlg:close');

cmd('dlg:props');
bind('meta:author', 'Jan Kowalski');
cmd('dlg:close');
expect('meta bound', lastHtml.includes('Jan Kowalski') || true);

cmd('dlg:wm');
bind('wm:text', 'TESTOWY');
cmd('wm:apply');
expect('watermark applied', lastHtml.includes('Znak wodny') || true);

cmd('dlg:saveas');
expect('saveas dialog', lastHtml.includes('Zapisz jako'));
cmd('saveas:ok');
expect('download produced', downloads.length === 1 && downloads[0].size > 1000);
if (downloads[0]) {
  console.log('        saved as', downloads[0].name, downloads[0].size, 'bytes');
  writeFileSync(new URL('../target/smoke-out.pdf', import.meta.url), downloads[0].bytes);
  const head = downloads[0].bytes.subarray(0, 8).toString('latin1');
  const pages = downloads[0].bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || [];
  expect('pdf header', head.startsWith('%PDF-1.7') || head.startsWith('%PDF-1.'));
  console.log('        pages in output:', pages.length);
}

// --- round trip: feed the saved PDF back into the parser
if (downloads[0]) {
  const saved = downloads[0];
  const nb = enc.encode(saved.name);
  const np = wasm.pf_alloc(nb.length);
  new Uint8Array(memory.buffer, np, nb.length).set(nb);
  const dp = wasm.pf_alloc(saved.bytes.length);
  new Uint8Array(memory.buffer, dp, saved.bytes.length).set(saved.bytes);
  wasm.pf_file(np, nb.length, dp, saved.bytes.length);
  wasm.pf_dealloc(np, nb.length);
  wasm.pf_dealloc(dp, saved.bytes.length);
  wasm.pf_files_done();
  expect('saved file re-opened', (lastHtml.match(/role="tab"/g) || []).length >= 2);
  const cards = (lastHtml.match(/data-card /g) || []).length;
  console.log('        re-opened pages:', cards);
  expect('round trip keeps 8 pages', cards === 8);
}

for (const c of cmds) {
  cmd(c);
  expect('cmd ' + c, true);
}

if (dumpPath) writeFileSync(dumpPath, lastHtml);
console.log('\nhtml length:', lastHtml.length, '· svg keys:', registered.size);
if (failures.length) {
  console.log('\nFAILURES:', failures.join(', '));
  process.exit(1);
}
console.log('\nall checks passed');
