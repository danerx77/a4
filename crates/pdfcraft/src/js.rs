//! Thin bridge to the browser. Everything the UI needs from the DOM lives here:
//! rendering HTML, opening files, downloading results, storage and printing.

use std::cell::RefCell;

#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "env")]
extern "C" {
    fn js_render(ptr: *const u8, len: usize);
    fn js_register_svg(key_ptr: *const u8, key_len: usize, svg_ptr: *const u8, svg_len: usize);
    fn js_open_file(kind_ptr: *const u8, kind_len: usize);
    fn js_download(name_ptr: *const u8, name_len: usize, data_ptr: *const u8, data_len: usize);
    fn js_print();
    fn js_set_title(ptr: *const u8, len: usize);
    fn js_storage_set(key_ptr: *const u8, key_len: usize, val_ptr: *const u8, val_len: usize);
    fn js_toast_timer(ms: u32);
    fn js_focus_hint(ptr: *const u8, len: usize);
    fn js_log(ptr: *const u8, len: usize);
    fn js_confirm(ptr: *const u8, len: usize) -> u32;
    fn js_scroll_to(ptr: *const u8, len: usize);
    fn js_clipboard_text(ptr: *const u8, len: usize);
    fn js_now() -> f64;
    fn js_open_url(ptr: *const u8, len: usize);
}

#[cfg(not(target_arch = "wasm32"))]
mod host {
    // Native builds (tests, CLI) never touch the DOM.
    pub fn noop_str(_: &str) {}
    pub fn noop_bytes(_: &[u8], _: &[u8]) {}
    pub fn noop_download(_: &str, _: &[u8]) {}
}

pub fn render(html: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_render(html.as_ptr(), html.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_str(html);
}

pub fn register_svg(key: &str, svg: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_register_svg(key.as_ptr(), key.len(), svg.as_ptr(), svg.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_bytes(key.as_bytes(), svg.as_bytes());
}

pub fn open_file(kind: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_open_file(kind.as_ptr(), kind.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_str(kind);
}

pub fn download(name: &str, data: &[u8]) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_download(name.as_ptr(), name.len(), data.as_ptr(), data.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_download(name, data);
}

pub fn print() {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_print();
    }
}

pub fn set_title(title: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_set_title(title.as_ptr(), title.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_str(title);
}

pub fn storage_set(key: &str, value: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_storage_set(key.as_ptr(), key.len(), value.as_ptr(), value.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_bytes(key.as_bytes(), value.as_bytes());
}

pub fn start_toast_timer(ms: u32) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_toast_timer(ms);
    }
    #[cfg(not(target_arch = "wasm32"))]
    let _ = ms;
}

pub fn focus_hint(id: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_focus_hint(id.as_ptr(), id.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_str(id);
}

pub fn log(msg: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_log(msg.as_ptr(), msg.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_str(msg);
}

pub fn confirm(msg: &str) -> bool {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        return js_confirm(msg.as_ptr(), msg.len()) != 0;
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        let _ = msg;
        true
    }
}

pub fn scroll_to(key: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_scroll_to(key.as_ptr(), key.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_str(key);
}

pub fn clipboard(text: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_clipboard_text(text.as_ptr(), text.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_str(text);
}

/// Opens a remote PDF by URL (the browser does the download).
pub fn open_url(url: &str) {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        js_open_url(url.as_ptr(), url.len());
    }
    #[cfg(not(target_arch = "wasm32"))]
    host::noop_str(url);
}

/// Wall-clock milliseconds (epoch). The browser glue owns `Date.now()`.
pub fn now_ms() -> i64 {
    #[cfg(target_arch = "wasm32")]
    unsafe {
        return js_now() as i64;
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0)
    }
}

// ------------------------------------------------------------------- memory

thread_local! {
    static PENDING: RefCell<Vec<Vec<u8>>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn pf_alloc(len: usize) -> *mut u8 {
    let mut buf = vec![0u8; len];
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

#[no_mangle]
pub extern "C" fn pf_dealloc(ptr: *mut u8, len: usize) {
    if len == 0 {
        return;
    }
    unsafe {
        drop(Vec::from_raw_parts(ptr, len, len));
    }
}

pub unsafe fn str_from(ptr: *const u8, len: usize) -> String {
    if len == 0 {
        return String::new();
    }
    let slice = std::slice::from_raw_parts(ptr, len);
    String::from_utf8_lossy(slice).into_owned()
}

pub unsafe fn bytes_from(ptr: *const u8, len: usize) -> Vec<u8> {
    if len == 0 {
        return Vec::new();
    }
    std::slice::from_raw_parts(ptr, len).to_vec()
}
