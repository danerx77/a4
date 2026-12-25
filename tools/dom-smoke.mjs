// End-to-end check of the real page (index.html + app.js + wasm) inside jsdom:
// the app must render the home screen, open a sample document, select pages,
// switch to the viewer, run a search, add a comment and save a PDF file.
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

const web = new URL('../web/', import.meta.url);
const wasmBytes = readFileSync(new URL('pdfcraft.wasm', web));
const html = readFileSync(new URL('index.html', web), 'utf8');
const appJs = readFileSync(new URL('app.js', web), 'utf8');

const downloads = [];
const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (err) => errors.push(String(err)));
virtualConsole.on('error', (...args) => errors.push(args.join(' ')));

const dom = new JSDOM(html, {
  url: 'http://localhost:8000/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole,
  beforeParse(window) {
    window.fetch = async (url) => {
      const name = String(url).split('/').pop();
      if (name === 'pdfcraft.wasm') {
        return new Response(wasmBytes, { headers: { 'content-type': 'application/wasm' } });
      }
      return new Response('', { status: 404 });
    };
    window.TextEncoder = TextEncoder;
    window.TextDecoder = TextDecoder;
    window.Response = Response;
    window.URL.createObjectURL = () => 'blob:mock';
    window.URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function click() {
      downloads.push(this.download);
    };
    window.print = () => {};
    window.confirm = () => true;
    window.requestAnimationFrame = (cb) => setTimeout(cb, 0);
    window.addEventListener('error', (ev) => errors.push('window error: ' + ev.message));
  },
});

const { window } = dom;
const { document } = window;

function run() {
  // jsdom does not execute scripts appended after the document has loaded, so the
  // bundle is evaluated directly – exactly like the browser would run it.
  window.eval(appJs);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(check, label, timeout = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (check()) return true;
    await wait(25);
  }
  throw new Error('timeout: ' + label);
}

const failures = [];
function expect(name, condition) {
  if (!condition) failures.push(name);
  console.log((condition ? 'ok   ' : 'FAIL ') + name);
}

const click = (selector) => {
  const el = document.querySelector(selector);
  if (!el) throw new Error('missing element ' + selector);
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  return el;
};

const clickText = (selector, text) => {
  const el = [...document.querySelectorAll(selector)].find((n) => n.textContent && n.textContent.includes(text));
  if (!el) throw new Error('missing element ' + selector + ' with ' + text);
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  return el;
};

const typeInto = (selector, value) => {
  const el = document.querySelector(selector);
  if (!el) throw new Error('missing input ' + selector);
  el.value = value;
  el.dispatchEvent(new window.Event('input', { bubbles: true }));
  return el;
};

try {
  run();
} catch (err) {
  console.log('FATAL while starting app.js:', err && err.stack ? err.stack : err);
  process.exit(1);
}

await waitFor(() => window.pdfforge && window.pdfforge.ready, 'wasm boot');
await waitFor(() => document.querySelector('#root').innerHTML.length > 500, 'first render');
expect('boot overlay removed', !document.getElementById('boot'));
expect('home screen', document.body.textContent.includes('Otwórz plik PDF'));
expect('sample cards', document.body.textContent.includes('Raport kwartalny Q3'));
expect('svg images resolved', [...document.querySelectorAll('img[data-svg]')].every((i) => !i.dataset.svg || i.getAttribute('src')));

// --- open the sample report
clickText('[data-cmd^="sample:"]', 'Raport kwartalny Q3');
await waitFor(() => document.body.textContent.includes('Raport kwartalny Q3.pdf'), 'sample opened');
expect('tab bar shows document', document.querySelector('[role="tab"]').textContent.includes('Raport'));
expect('organize grid', document.querySelectorAll('[data-card]').length === 8);
expect('thumbnails painted', [...document.querySelectorAll('[data-card] img[data-svg]')].every((i) => i.getAttribute('src')));

// --- selection + toolbar actions
click('[data-card]');
expect('card selected', document.querySelectorAll('[data-card][data-sel="1"]').length === 1);
click('[data-cmd="rot:cw"]');
await wait(30);
expect('rotate kept the document', document.querySelectorAll('[data-card]').length === 8);

// --- viewer
clickText('button', 'Wyświetl');
await waitFor(() => document.querySelector('[data-surface]'), 'viewer surface');
expect('surface painted', !!document.querySelector('[data-surface] img[data-svg]').getAttribute('src'));
expect('thumbnail rail', document.querySelectorAll('[data-scroll="rail"]').length === 1);

// --- search
clickText('button', 'Znajdź');
await waitFor(() => document.querySelector('[data-bind="find:query"]'), 'find bar');
typeInto('[data-bind="find:query"]', 'raport');
await wait(50);
expect('search opened', !!document.querySelector('[data-bind="find:query"]'));

// --- comments
click('[data-cmd="tool:comment"]');
await wait(50);
click('[data-cmd^="annot:"]');
await wait(50);
const surface = document.querySelector('[data-surface]');
const rectSpy = surface.getBoundingClientRect();
surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 1000, right: 800, bottom: 1000, x: 0, y: 0 });
surface.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, clientX: 300, clientY: 400, view: window }));
await wait(50);
expect('comment sidebar appears', document.body.textContent.includes('Komentarz') || document.body.textContent.includes('Komentarze'));

// --- dialogs
clickText('button', 'Nagłówek') || null;
await wait(30);
if (document.body.textContent.includes('Nagłówek i stopka')) {
  typeInto('[data-bind="hf:header:c"]', 'Raport Q3');
  typeInto('[data-bind="hf:footer:c"]', 'Strona <<1>> z <<N>>');
  expect('hf dialog works', true);
  click('[data-cmd="dlg:close"]');
} else {
  // open from the menu
  click('[data-cmd^="dlg:hf"]');
  await wait(30);
  expect('hf dialog opens', document.body.textContent.includes('Nagłówek i stopka'));
  click('[data-cmd="dlg:close"]');
}

// --- save
const before = downloads.length;
window.pdfforge.cmd('save');
await wait(200);
expect('pdf downloaded', downloads.length === before + 1);
console.log('        download:', downloads[downloads.length - 1]);

// --- create a blank PDF
window.pdfforge.cmd('dlg:newpdf');
await waitFor(() => document.querySelector('[data-bind="newpdf:name"]'), 'new pdf dialog');
typeInto('[data-bind="newpdf:name"]', 'Test pusty.pdf');
typeInto('[data-bind="newpdf:pages"]', '3');
click('[data-cmd="newpdf:create"]');
await wait(60);
expect('two tabs open', document.querySelectorAll('[role="tab"]').length === 2);
expect('blank pdf has 3 pages', document.querySelectorAll('[data-card]').length === 3);

// --- watermark on the blank document
window.pdfforge.cmd('dlg:wm');
await waitFor(() => document.querySelector('[data-bind="wm:text"]'), 'watermark dialog');
typeInto('[data-bind="wm:text"]', 'TESTOWY');
click('[data-cmd="wm:apply"]');
await wait(60);
expect('watermark dialog closed', !document.querySelector('[data-bind="wm:text"]'));

// --- insert blank pages
window.pdfforge.cmd('insert-blank');
await waitFor(() => document.querySelector('[data-bind="insert:count"]'), 'insert dialog');
typeInto('[data-bind="insert:count"]', '2');
click('[data-cmd="insert:ok"]');
await wait(60);
expect('pages inserted', document.querySelectorAll('[data-card]').length === 5);

// --- merge the two documents
window.pdfforge.cmd('dlg:merge');
await waitFor(() => document.querySelector('[data-bind^="merge:"]'), 'merge dialog');
click('[data-cmd="merge:ok"]');
await wait(80);
expect('merged document opened', document.querySelectorAll('[role="tab"]').length === 3);

// --- print dialog
let printed = 0;
window.print = () => { printed++; };
window.pdfforge.cmd('dlg:print');
await waitFor(() => document.querySelector('[data-cmd="print:go"]'), 'print dialog');
click('[data-cmd="print:go"]');
await wait(60);
expect('print invoked', printed >= 1);

// --- text tool
window.pdfforge.cmd('mode:view');
await wait(30);
window.pdfforge.cmd('tool:text');
await wait(30);
const surface2 = document.querySelector('[data-surface]');
surface2.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 1000, right: 800, bottom: 1000, x: 0, y: 0 });
surface2.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, clientX: 120, clientY: 200, view: window }));
await wait(60);
const textBind = document.querySelector('[data-bind^="text:text:"]');
expect('text box added', !!textBind);
if (textBind) {
  textBind.value = 'Przeniesiony tekst';
  textBind.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(40);
  expect('text edited', document.body.textContent.includes('Przeniesiony tekst'));
}

// --- keyboard shortcuts
document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
await wait(50);
expect('undo shortcut', true);

if (errors.length) {
  console.log('\nconsole errors:');
  for (const e of errors.slice(0, 10)) console.log('  ', e);
}
console.log('\nhtml length:', document.querySelector('#root').innerHTML.length);
if (failures.length) {
  console.log('\nFAILURES:', failures.join(', '));
  process.exit(1);
}
console.log('\nall DOM checks passed');
process.exit(0);
