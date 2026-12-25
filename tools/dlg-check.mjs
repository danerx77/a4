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
    js_register_svg(kptr, klen, sptr, slen) {
      const key = dec.decode(new Uint8Array(memory.buffer, kptr, klen));
      registered.add(key);
      svgs.set(key, dec.decode(new Uint8Array(memory.buffer, sptr, slen)));
    },
    js_open_file() {},
    js_download(namePtr, nameLen, dataPtr, dataLen) {
      const name = dec.decode(new Uint8Array(memory.buffer, namePtr, nameLen));
      const bytes = new Uint8Array(memory.buffer.slice(0, 0));
      downloads.push({ name, size: dataLen, bytes: Buffer.from(new Uint8Array(memory.buffer, dataPtr, dataLen)) });
    },
    js_print() {
      prints++;
      globalThis.printCount = prints;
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
const svgs = new Map();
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
cmd('sample:report');

// ---- okno drukowania
cmd('dlg:print');
writeFileSync(new URL('../target/snap-print.html', import.meta.url), lastHtml);
console.log('dialog druku:', lastHtml.includes('Drukowanie'), '| podgląd:', lastHtml.includes('Podgląd'));
bind('print:scope', 'range');
bind('print:range', '2-4');
console.log('zakres 2-4 ->', (lastHtml.match(/(\d+) stron w wydruku/) || [])[1], 'stron');
prints = 0;
cmd('print:go');
console.log('drukowanie wywołane:', prints);

// ---- numeracja stron
cmd('dlg:numbering');
writeFileSync(new URL('../target/snap-numbering.html', import.meta.url), lastHtml);
console.log('dialog numeracji:', lastHtml.includes('Numeracja stron'));
cmd('num:tpl:Strona <<1>> z <<N>>');
bind('num:scope-picker', 'range');
bind('num:range', '1-3');
cmd('num:apply');
console.log('zastosowano:', lastHtml.includes('Numeracja stron ustawiona'));
downloads.length = 0;
cmd('dlg:wm');
bind('wm:text', 'POUFNE');
cmd('wm:apply');
console.log('znak wodny na stronie:', /POUFNE/.test(lastHtml));
cmd('save');
cmd('mode:organize');
cmd('palette');
bind('palette:q', 'numer');
console.log('paleta poleceń:', lastHtml.includes('polecenia'), '| trafienia:', (lastHtml.match(/(\d+) polecenia/) || [])[1]);
cmd('palette');
console.log('numer na stronach:', /Strona 1 z 8/.test(lastHtml), '| przykłady:', (lastHtml.match(/Strona \d+ z 8/g) || []).slice(0, 3));
const pdf = downloads[0].bytes.toString('latin1');
console.log('stron w PDF:', (pdf.match(/\/Type\s*\/Page[^s]/g)||[]).length);
writeFileSync(new URL('../target/numbered.pdf', import.meta.url), downloads[0].bytes);
console.log('toast po zapisie:', (lastHtml.match(/Zapisano[^<]*/) || ['(brak)'])[0]);
console.log('ostrzezenia w dialogu:', /ostrzeżenia/.test(lastHtml));
const hex = (t) => Buffer.from(t, 'latin1').toString('hex').toUpperCase();
console.log('hex Strona w pliku:', downloads[0].bytes.toString('latin1').toUpperCase().includes(hex('Strona')));
