/* PdfForge – browser glue for the Rust/WebAssembly application.
 *
 * The Rust side owns all state and produces the whole HTML tree; this file only
 * forwards DOM events to the wasm exports (`pf_*`) and keeps the SVG data-URI
 * cache that the renderer registers through `js_register_svg`.
 */
(() => {
  'use strict';

  const root = document.getElementById('root');
  const fileInput = document.getElementById('file-input');
  const boot = document.getElementById('boot');
  const bootMsg = document.getElementById('boot-msg');

  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8');

  /** key -> data:image/svg+xml URI */
  const svgMap = new Map();

  let wasm = null;
  let memory = null;
  let pendingFocus = null;
  let dragPayload = null;
  let renderQueued = false;

  // ------------------------------------------------------------ wasm helpers

  function readStr(ptr, len) {
    if (!len) return '';
    return dec.decode(new Uint8Array(memory.buffer, ptr, len));
  }

  function allocText(text) {
    const bytes = enc.encode(text);
    const ptr = wasm.pf_alloc(bytes.length);
    if (bytes.length) new Uint8Array(memory.buffer, ptr, bytes.length).set(bytes);
    return [ptr, bytes.length];
  }

  function withOne(text, fn) {
    const [ptr, len] = allocText(text);
    try {
      return fn(ptr, len);
    } finally {
      wasm.pf_dealloc(ptr, len);
    }
  }

  function withTwo(a, b, fn) {
    const [ap, al] = allocText(a);
    const [bp, bl] = allocText(b);
    try {
      return fn(ap, al, bp, bl);
    } finally {
      wasm.pf_dealloc(ap, al);
      wasm.pf_dealloc(bp, bl);
    }
  }

  function cmd(name) {
    if (!wasm || !name) return;
    withOne(name, (p, l) => wasm.pf_cmd(p, l));
  }

  function bind(name, value) {
    if (!wasm || !name) return;
    withTwo(name, value == null ? '' : String(value), (kp, kl, vp, vl) => wasm.pf_bind(kp, kl, vp, vl));
  }

  function check(name, on) {
    if (!wasm || !name) return;
    withOne(name, (p, l) => wasm.pf_check(p, l, on ? 1 : 0));
  }

  // ----------------------------------------------------------- render cycle

  function captureState() {
    const state = { scroll: {}, focus: null };
    document.querySelectorAll('[data-scroll]').forEach((el) => {
      state.scroll[el.dataset.scroll] = el.scrollTop;
    });
    const active = document.activeElement;
    if (active && active.dataset && active.dataset.bind && active.dataset.focus) {
      state.focus = {
        bind: active.dataset.bind,
        start: active.selectionStart,
        end: active.selectionEnd,
      };
    }
    return state;
  }

  function hydrateSvg() {
    document.querySelectorAll('img[data-svg]').forEach((img) => {
      const key = img.dataset.svg;
      const uri = svgMap.get(key);
      if (uri && img.getAttribute('src') !== uri) img.setAttribute('src', uri);
    });
  }

  function restoreState(state) {
    hydrateSvg();
    Object.keys(state.scroll).forEach((key) => {
      const el = document.querySelector('[data-scroll="' + key + '"]');
      if (el) el.scrollTop = state.scroll[key];
    });
    const wanted = state.focus ? state.focus.bind : pendingFocus;
    if (wanted) {
      const el = document.querySelector('[data-focus="' + cssEscape(wanted) + '"]');
      if (el) {
        el.focus({ preventScroll: true });
        if (state.focus && typeof el.setSelectionRange === 'function' && typeof el.value === 'string') {
          try {
            el.setSelectionRange(state.focus.start, state.focus.end);
          } catch (_) {
            /* number inputs do not support selection ranges */
          }
        } else if (typeof el.setSelectionRange === 'function' && typeof el.value === 'string') {
          try {
            el.setSelectionRange(el.value.length, el.value.length);
          } catch (_) {}
        }
      }
    }
    pendingFocus = null;
  }

  function cssEscape(value) {
    if (window.CSS && CSS.escape) return CSS.escape(value);
    return value.replace(/["\\]/g, '\\$&');
  }

  function renderHtml(html) {
    if (!html) return;
    const state = captureState();
    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    root.innerHTML = html;
    restoreState(state);
    document.body.classList.remove('pc-dragging');
    if (activeTag === 'BODY' && !state.focus && !pendingFocus) {
      // keep the document focusable for global shortcuts
      root.setAttribute('tabindex', '-1');
    }
  }

  // ------------------------------------------------------------ wasm imports

  const imports = {
    env: {
      js_render(ptr, len) {
        renderHtml(readStr(ptr, len));
      },
      js_register_svg(kptr, klen, sptr, slen) {
        const key = readStr(kptr, klen);
        const svg = readStr(sptr, slen);
        svgMap.set(key, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
        document.querySelectorAll('img[data-svg]').forEach((img) => {
          if (img.dataset.svg === key && !img.getAttribute('src')) {
            img.setAttribute('src', svgMap.get(key));
          }
        });
      },
      js_open_file() {
        fileInput.value = '';
        fileInput.click();
      },
      js_download(namePtr, nameLen, dataPtr, dataLen) {
        const name = readStr(namePtr, nameLen) || 'dokument.pdf';
        const bytes = new Uint8Array(memory.buffer.slice(dataPtr, dataPtr + dataLen));
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 20000);
      },
      js_print() {
        // make sure every page image is in place before the print dialog opens
        hydrateSvg();
        setTimeout(() => window.print(), 30);
      },
      js_set_title(ptr, len) {
        document.title = readStr(ptr, len) || 'PdfForge';
      },
      js_storage_set(kptr, klen, vptr, vlen) {
        try {
          localStorage.setItem(readStr(kptr, klen), readStr(vptr, vlen));
        } catch (_) {}
      },
      js_toast_timer(ms) {
        setTimeout(() => {
          if (wasm) wasm.pf_tick();
        }, Math.max(50, ms | 0) + 60);
      },
      js_focus_hint(ptr, len) {
        pendingFocus = readStr(ptr, len);
        const el = document.querySelector('[data-focus="' + cssEscape(pendingFocus) + '"]');
        if (el) el.focus();
      },
      js_log(ptr, len) {
        console.log('[pdfcraft]', readStr(ptr, len));
      },
      js_confirm(ptr, len) {
        return window.confirm(readStr(ptr, len)) ? 1 : 0;
      },
      js_scroll_to(ptr, len) {
        const el = document.querySelector('[data-scroll="' + cssEscape(readStr(ptr, len)) + '"]');
        if (el) el.scrollTop = 0;
      },
      js_clipboard_text(ptr, len) {
        const text = readStr(ptr, len);
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
      },
      js_now() {
        return Date.now();
      },
      js_open_url(ptr, len) {
        const url = readStr(ptr, len);
        bootMsg && (bootMsg.textContent = 'Pobieram plik z adresu…');
        fetch(url, { mode: 'cors' })
          .then((res) => {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.arrayBuffer();
          })
          .then((buf) => {
            const name = decodeURIComponent((url.split('/').pop() || 'pobrany.pdf').split('?')[0]) || 'pobrany.pdf';
            feedFile(name.endsWith('.pdf') ? name : name + '.pdf', new Uint8Array(buf));
            wasm.pf_files_done();
          })
          .catch((err) => {
            cmd('notify:err:Nie udało się pobrać pliku (' + (err && err.message ? err.message : 'błąd sieci') + ')');
          });
      },
    },
  };

  // ---------------------------------------------------------------- file I/O

  async function handleFiles(list) {
    const files = Array.from(list || []).filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    for (const file of files) {
      const buf = new Uint8Array(await file.arrayBuffer());
      feedFile(file.name, buf);
    }
    wasm.pf_files_done();
    if (!files.length) cmd('notify:err:Wybierz pliki PDF');
  }

  function feedFile(name, bytes) {
    const [np, nl] = allocText(name);
    const dp = wasm.pf_alloc(bytes.length);
    if (bytes.length) new Uint8Array(memory.buffer, dp, bytes.length).set(bytes);
    try {
      wasm.pf_file(np, nl, dp, bytes.length);
    } finally {
      wasm.pf_dealloc(np, nl);
      wasm.pf_dealloc(dp, bytes.length);
    }
  }

  fileInput.addEventListener('change', () => {
    handleFiles(fileInput.files).catch((err) => console.error(err));
  });

  // ------------------------------------------------------------------- events

  function noteModifiers(ev) {
    if (!wasm) return;
    wasm.pf_mods(ev.ctrlKey || ev.metaKey ? 1 : 0, ev.shiftKey ? 1 : 0, ev.altKey ? 1 : 0);
  }

  document.addEventListener('mousedown', noteModifiers, true);
  document.addEventListener('contextmenu', (ev) => {
    if (ev.target.closest('[data-card]')) ev.preventDefault();
  });

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-cmd]');
    if (!el || el.hasAttribute('disabled')) return;
    const surface = ev.target.closest('[data-surface]');
    if (surface && !el.closest('[data-surface] [data-cmd]')) return;
    noteModifiers(ev);
    if (el.dataset.cmd === 'dlg:noop') {
      ev.preventDefault();
      return;
    }
    ev.preventDefault();
    cmd(el.dataset.cmd);
  });

  document.addEventListener('input', (ev) => {
    const el = ev.target.closest('[data-bind]');
    if (!el) return;
    if (el.type === 'checkbox') {
      check(el.dataset.bind, el.checked);
      return;
    }
    bind(el.dataset.bind, el.value);
  });

  document.addEventListener('change', (ev) => {
    const el = ev.target.closest('[data-bind]');
    if (!el) return;
    if (el.type === 'checkbox') {
      check(el.dataset.bind, el.checked);
    } else if (el.tagName === 'SELECT') {
      bind(el.dataset.bind, el.value);
    }
  });

  document.addEventListener('click', (ev) => {
    const surface = ev.target.closest('[data-surface]');
    if (!surface) return;
    if (ev.target.closest('[data-cmd]') && ev.target.closest('[data-cmd]') !== surface) return;
    const rect = surface.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    wasm.pf_surface(px, py, rect.width, rect.height);
  });

  document.addEventListener('keydown', (ev) => {
    if (!wasm) return;
    const t = ev.target;
    const typing =
      t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (typing) {
      if (ev.key === 'Escape') {
        t.blur();
        withOne('Escape', (p, l) => wasm.pf_key(p, l, 0, 0, ev.altKey ? 1 : 0));
        ev.preventDefault();
      }
      return;
    }
    const handled = withOne(ev.key, (p, l) =>
      wasm.pf_key(p, l, ev.ctrlKey || ev.metaKey ? 1 : 0, ev.shiftKey ? 1 : 0, ev.altKey ? 1 : 0)
    );
    if (handled) ev.preventDefault();
  });

  // ------------------------------------------------------------- drag & drop

  document.addEventListener('dragstart', (ev) => {
    const card = ev.target.closest('[data-drag-page]');
    if (!card) return;
    const grid = card.closest('[data-grid-doc]');
    if (!grid) return;
    const selected = Array.from(grid.querySelectorAll('[data-card][data-sel="1"]')).map((c) => c.dataset.page);
    const ids = selected.includes(card.dataset.page) ? selected : [card.dataset.page];
    dragPayload = { from: grid.dataset.gridDoc, ids };
    ev.dataTransfer.setData('text/plain', ids.join(','));
    ev.dataTransfer.effectAllowed = 'copyMove;';
    document.body.classList.add('pc-dragging');
  });

  document.addEventListener('dragend', () => {
    dragPayload = null;
    document.body.classList.remove('pc-dragging');
    document.querySelectorAll('.pc-drop-target').forEach((el) => el.classList.remove('pc-drop-target'));
  });

  document.addEventListener('dragover', (ev) => {
    if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files')) {
      ev.preventDefault();
      return;
    }
    const target = ev.target.closest('[data-card], [data-dropzone]');
    if (!target) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.dataTransfer.dropEffect = dragPayload && dragPayload.from ? 'move' : 'copy';
    target.classList.add('pc-drop-target');
  });

  document.addEventListener('dragleave', (ev) => {
    const target = ev.target.closest('[data-card], [data-dropzone]');
    if (target) target.classList.remove('pc-drop-target');
  });

  document.addEventListener('drop', (ev) => {
    if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
      ev.preventDefault();
      handleFiles(ev.dataTransfer.files).catch((err) => console.error(err));
      return;
    }
    const target = ev.target.closest('[data-card], [data-dropzone]');
    if (!target) return;
    ev.preventDefault();
    ev.stopPropagation();
    target.classList.remove('pc-drop-target');

    const grid = target.closest('[data-grid-doc]');
    if (!grid) return;
    const to = grid.dataset.gridDoc;
    let ids = dragPayload ? dragPayload.ids.slice() : [];
    if (!ids.length) {
      const raw = ev.dataTransfer.getData('text/plain');
      ids = raw ? raw.split(',').filter(Boolean) : [];
    }
    const from = dragPayload ? dragPayload.from : to;
    if (!ids.length || !from) return;
    let index = 1e6;
    if (target.hasAttribute('data-card')) {
      const sel = target.dataset.cmd || '';
      const parsed = Number(sel.split(':')[1]);
      if (!Number.isNaN(parsed)) index = parsed;
    }
    withTwo(from, ids.join(','), (fp, fl, ip, il) =>
      withTwo(to, '', (tp, tl) => wasm.pf_drop(fp, fl, ip, il, tp, tl, index))
    );
    dragPayload = null;
  });

  window.addEventListener('dragover', (ev) => {
    if (Array.from(ev.dataTransfer.types || []).includes('Files')) ev.preventDefault();
  });

  window.addEventListener('drop', (ev) => {
    if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
      ev.preventDefault();
      handleFiles(ev.dataTransfer.files).catch((err) => console.error(err));
    }
  });

  function onResize() {
    if (!wasm) return;
    wasm.pf_resize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  // print: also refresh the <img> sources right before the dialog opens
  window.addEventListener('beforeprint', hydrateSvg);

  // -------------------------------------------------------------------- boot

  async function loadModule() {
    const url = 'pdfcraft.wasm';
    if (WebAssembly.instantiateStreaming) {
      try {
        const result = await WebAssembly.instantiateStreaming(fetch(url), imports);
        return result.instance;
      } catch (_) {
        /* fall through to the ArrayBuffer variant */
      }
    }
    const bytes = await (await fetch(url)).arrayBuffer();
    const result = await WebAssembly.instantiate(bytes, imports);
    return result.instance;
  }

  /** Files passed on the command line of PdfForge.exe (Explorer "Otwórz za pomocą"). */
  async function loadPendingFiles() {
    try {
      const res = await fetch('api/pending', { cache: 'no-store' });
      if (!res.ok) return;
      const list = await res.json();
      if (!Array.isArray(list) || !list.length) return;
      for (const item of list) {
        const file = await fetch('api/file/' + item.id, { cache: 'no-store' });
        if (!file.ok) continue;
        const bytes = new Uint8Array(await file.arrayBuffer());
        feedFile(item.name || 'dokument.pdf', bytes);
      }
      wasm.pf_files_done();
    } catch (_) {
      /* wersja webowa: brak API – nic sie nie dzieje */
    }
  }

  async function start() {
    try {
      const instance = await loadModule();
      wasm = instance.exports;
      memory = wasm.memory;

      const prefs = localStorage.getItem('pdfforge.prefs');
      if (prefs) withTwo('prefs', prefs, (a, b, c, d) => wasm.pf_storage(a, b, c, d));
      const recent = localStorage.getItem('pdfforge.recent');
      if (recent) withTwo('recent', recent, (a, b, c, d) => wasm.pf_storage(a, b, c, d));

      onResize();
      wasm.pf_init();
      await loadPendingFiles();
      if (boot) boot.remove();
    } catch (err) {
      console.error(err);
      if (bootMsg) bootMsg.textContent = 'Nie udało się uruchomić WebAssembly: ' + err;
    }
  }

  window.addEventListener('beforeunload', (ev) => {
    if (document.querySelector('[data-dirty="1"]')) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  });

  // expose a tiny hook for debugging in the console
  window.pdfforge = {
    cmd,
    bind,
    get ready() {
      return !!wasm;
    },
  };

  start();
})();
