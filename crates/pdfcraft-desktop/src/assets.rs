//! Assets embedded into the desktop executable (`PdfForge.exe`).
//!
//! Everything the browser needs is compiled into the binary, so the EXE is a
//! single self-contained file: no `web/` folder next to it, no server install.

pub struct Asset {
    pub path: &'static str,
    pub mime: &'static str,
    pub body: &'static [u8],
}

pub static ASSETS: &[Asset] = &[
    Asset {
        path: "index.html",
        mime: "text/html; charset=utf-8",
        body: include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/index.html")),
    },
    Asset {
        path: "app.js",
        mime: "text/javascript; charset=utf-8",
        body: include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/app.js")),
    },
    Asset {
        path: "app.css",
        mime: "text/css; charset=utf-8",
        body: include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/app.css")),
    },
    Asset {
        path: "pdfcraft.wasm",
        mime: "application/wasm",
        body: include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/pdfcraft.wasm")),
    },
    Asset {
        path: "icon.ico",
        mime: "image/x-icon",
        body: include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/icon.ico")),
    },
    Asset {
        path: "icon.png",
        mime: "image/png",
        body: include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/icon.png")),
    },
];

pub fn find(path: &str) -> Option<&'static Asset> {
    let path = path.trim_start_matches('/');
    let path = if path.is_empty() { "index.html" } else { path };
    ASSETS.iter().find(|a| a.path == path)
}
