//! PdfForge – desktop launcher.
//!
//! Runs the WebAssembly UI from an embedded HTTP server and opens it in a
//! chromeless application window (Microsoft Edge / Google Chrome in `--app`
//! mode, i.e. the same engine an Electron app would use). No external crates,
//! no Node.js at runtime, one single `PdfForge.exe`.

#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod assets;

use std::collections::HashMap;
use std::env;
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const APP_TITLE: &str = "PdfForge";
const WINDOW_WIDTH: u32 = 1440;
const WINDOW_HEIGHT: u32 = 900;

/// A document passed on the command line (Explorer "Otwórz za pomocą").
struct PendingDoc {
    id: usize,
    name: String,
    bytes: Vec<u8>,
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    log(&format!("start; argumenty: {args:?}"));

    let mut no_window = false;
    let mut port_override: Option<u16> = None;
    let mut files: Vec<PathBuf> = Vec::new();

    for arg in &args {
        match arg.as_str() {
            "--no-window" | "--serwer" | "--serve" => no_window = true,
            "--help" | "-h" | "/?" => {
                print_help();
                return;
            }
            other => {
                if let Some(value) = other.strip_prefix("--port=") {
                    port_override = value.parse().ok();
                } else if !other.starts_with('-') {
                    let path = PathBuf::from(other);
                    if path.is_file() {
                        files.push(path);
                    }
                }
            }
        }
    }

    let mut pending: Vec<PendingDoc> = Vec::new();
    for (index, path) in files.iter().enumerate() {
        match fs::read(path) {
            Ok(bytes) => {
                let name = path
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| format!("plik{}.pdf", index + 1));
                log(&format!("plik do otwarcia: {name} ({} B)", bytes.len()));
                pending.push(PendingDoc { id: index, name, bytes });
            }
            Err(err) => log(&format!("nie mozna odczytac {}: {err}", path.display())),
        }
    }
    let pending = Arc::new(pending);

    let listener = match TcpListener::bind(("127.0.0.1", port_override.unwrap_or(0))) {
        Ok(listener) => listener,
        Err(err) => {
            show_error(&format!("Nie mozna uruchomic lokalnego serwera: {err}"));
            return;
        }
    };
    let port = listener.local_addr().map(|a| a.port()).unwrap_or(8975);
    let url = format!("http://127.0.0.1:{port}/");
    log(&format!("serwer gotowy: {url}"));

    {
        let pending = Arc::clone(&pending);
        thread::spawn(move || serve(listener, pending));
    }

    if no_window {
        println!("{APP_TITLE}: {url}  (tryb serwera – Ctrl+C konczy)");
        park_forever();
    }

    match open_window(&url) {
        WindowTarget::App(mut child) => {
            log("okno aplikacji uruchomione");
            let _ = child.wait();
            log("okno zamkniete – koncze");
        }
        WindowTarget::External => {
            println!("{APP_TITLE}: {url}");
            log("brak przegladarki z trybem --app – serwer dziala, zamknij okno cmd aby zakonczyc");
            park_forever();
        }
        WindowTarget::Failed(msg) => {
            show_error(&msg);
        }
    }
}

fn print_help() {
    println!(
        "{APP_TITLE} – edytor PDF\n\
         \n\
         Uzycie:\n  \
         PdfForge.exe [plik.pdf ...] [--port=8000] [--no-window]\n\
         \n  \
         plik.pdf       dokument otwierany od razu po starcie (takze z menu Windows)\n  \
         --port=8000    wymus port lokalnego serwera (domyslnie losowy wolny port)\n  \
         --no-window    tylko serwer, bez otwierania okna (podglad w przegladarce)\n"
    );
}

fn park_forever() -> ! {
    loop {
        thread::sleep(Duration::from_secs(3600));
    }
}

// --------------------------------------------------------------------- window

enum WindowTarget {
    /// A browser process was started in `--app` mode – we wait for its window.
    App(Child),
    /// The default browser was asked to open the URL; we cannot track the window.
    External,
    Failed(String),
}

fn open_window(url: &str) -> WindowTarget {
    let profile = profile_dir();
    let mut last_error = String::new();

    for exe in browser_candidates() {
        if !exe.exists() && which(&exe).is_none() {
            continue;
        }
        let mut cmd = Command::new(&exe);
        cmd.arg(format!("--app={url}"))
            .arg(format!("--window-size={WINDOW_WIDTH},{WINDOW_HEIGHT}"))
            .arg("--window-position=60,40")
            .arg(format!("--user-data-dir={}", profile.display()))
            .arg("--no-first-run")
            .arg("--no-default-browser-check")
            .arg("--disable-features=Translate,MediaRouter,msSmartScreen,msWebOOUI,msPdfOOUI")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        match cmd.spawn() {
            Ok(child) => {
                log(&format!("okno: {} ({url})", exe.display()));
                return WindowTarget::App(child);
            }
            Err(err) => {
                log(&format!("nie udalo sie uruchomic {}: {err}", exe.display()));
                last_error = format!("{}: {err}", exe.display());
            }
        }
    }

    // Fallback: the system default browser (a normal tab, but the app works).
    log("brak Edge/Chrome – otwieram domyslna przegladarke");
    if open_default_browser(url) {
        return WindowTarget::External;
    }

    WindowTarget::Failed(format!(
        "Nie znaleziono przegladarki opartej na Chromium (Microsoft Edge lub Google Chrome).\n\
         Zainstaluj Edge/Chrome albo uruchom: PdfForge.exe --no-window i otworz {url}\n\n{last_error}"
    ))
}

fn browser_candidates() -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();

    #[cfg(windows)]
    {
        let mut roots: Vec<String> = Vec::new();
        for key in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
            if let Ok(value) = env::var(key) {
                roots.push(value);
            }
        }
        for root in &roots {
            for rel in [
                r"Microsoft\Edge\Application\msedge.exe",
                r"Google\Chrome\Application\chrome.exe",
            ] {
                out.push(PathBuf::from(root).join(rel));
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        out.push(PathBuf::from("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"));
        out.push(PathBuf::from("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));
        out.push(PathBuf::from("/Applications/Chromium.app/Contents/MacOS/Chromium"));
        out.push(PathBuf::from("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"));
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        for name in [
            "microsoft-edge",
            "microsoft-edge-stable",
            "google-chrome",
            "google-chrome-stable",
            "chromium",
            "chromium-browser",
            "brave-browser",
        ] {
            out.push(PathBuf::from(name));
        }
    }

    out
}

/// Looks a bare program name up in `PATH`.
fn which(name: &Path) -> Option<PathBuf> {
    if name.is_absolute() {
        return if name.exists() { Some(name.to_path_buf()) } else { None };
    }
    let raw = name.to_string_lossy();
    let path = env::var_os("PATH")?;
    for dir in env::split_paths(&path) {
        let candidate = dir.join(raw.as_ref());
        if candidate.is_file() {
            return Some(candidate);
        }
        #[cfg(windows)]
        {
            let exe = dir.join(format!("{raw}.exe"));
            if exe.is_file() {
                return Some(exe);
            }
        }
    }
    None
}

fn open_default_browser(url: &str) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        return Command::new("cmd")
            .args(["/C", "start", "", url])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .is_ok();
    }
    #[cfg(target_os = "macos")]
    {
        return Command::new("open").arg(url).spawn().is_ok();
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        return Command::new("xdg-open").arg(url).spawn().is_ok();
    }
    #[allow(unreachable_code)]
    false
}

// --------------------------------------------------------------------- server

fn serve(listener: TcpListener, pending: Arc<Vec<PendingDoc>>) {
    for stream in listener.incoming() {
        match stream {
            Ok(stream) => {
                let pending = Arc::clone(&pending);
                thread::spawn(move || {
                    let _ = handle(stream, &pending);
                });
            }
            Err(err) => log(&format!("polaczenie przerwane: {err}")),
        }
    }
}

fn handle(mut stream: TcpStream, pending: &[PendingDoc]) -> std::io::Result<()> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut buffer = Vec::with_capacity(2048);
    let mut chunk = [0u8; 1024];
    loop {
        let read = stream.read(&mut chunk)?;
        if read == 0 {
            break;
        }
        buffer.extend_from_slice(&chunk[..read]);
        if buffer.windows(4).any(|w| w == b"\r\n\r\n") || buffer.len() > 16 * 1024 {
            break;
        }
    }

    let request = String::from_utf8_lossy(&buffer);
    let first_line = request.lines().next().unwrap_or_default();
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or_default();
    let raw_path = parts.next().unwrap_or("/");
    let path = raw_path.split(['?', '#']).next().unwrap_or("/");

    if method != "GET" && method != "HEAD" {
        return respond(&mut stream, "405 Method Not Allowed", "text/plain; charset=utf-8", b"405");
    }

    if let Some(rest) = path.strip_prefix("/api/file/") {
        let id: usize = rest.trim().parse().unwrap_or(usize::MAX);
        return match pending.iter().find(|doc| doc.id == id) {
            Some(doc) => respond(
                &mut stream,
                "200 OK",
                "application/pdf",
                &doc.bytes,
            ),
            None => respond(&mut stream, "404 Not Found", "text/plain; charset=utf-8", b"404"),
        };
    }

    if path == "/api/pending" {
        let mut json = String::from("[");
        for (index, doc) in pending.iter().enumerate() {
            if index > 0 {
                json.push(',');
            }
            json.push_str(&format!(
                "{{\"id\":{},\"name\":\"{}\",\"size\":{}}}",
                doc.id,
                json_escape(&doc.name),
                doc.bytes.len()
            ));
        }
        json.push(']');
        return respond(&mut stream, "200 OK", "application/json; charset=utf-8", json.as_bytes());
    }

    if path == "/api/desktop" {
        return respond(&mut stream, "200 OK", "application/json; charset=utf-8", b"{\"desktop\":true}");
    }

    match assets::find(path) {
        Some(asset) => respond(&mut stream, "200 OK", asset.mime, asset.body),
        None => respond(
            &mut stream,
            "404 Not Found",
            "text/plain; charset=utf-8",
            format!("404 – nie znaleziono: {path}").as_bytes(),
        ),
    }
}

fn respond(stream: &mut TcpStream, status: &str, mime: &str, body: &[u8]) -> std::io::Result<()> {
    let head = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: {mime}\r\n\
         Content-Length: {}\r\n\
         Cache-Control: no-store\r\n\
         X-Content-Type-Options: nosniff\r\n\
         Connection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(body)?;
    stream.flush()
}

fn json_escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

// ------------------------------------------------------------------ files/log

fn data_dir() -> PathBuf {
    #[cfg(windows)]
    {
        if let Ok(local) = env::var("LOCALAPPDATA") {
            return PathBuf::from(local).join(APP_TITLE);
        }
        if let Ok(profile) = env::var("USERPROFILE") {
            return PathBuf::from(profile).join("AppData").join("Local").join(APP_TITLE);
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = env::var("HOME") {
            return PathBuf::from(home).join("Library").join("Application Support").join(APP_TITLE);
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Ok(xdg) = env::var("XDG_DATA_HOME") {
            return PathBuf::from(xdg).join(APP_TITLE.to_lowercase());
        }
        if let Ok(home) = env::var("HOME") {
            return PathBuf::from(home).join(".local").join("share").join(APP_TITLE.to_lowercase());
        }
    }
    env::temp_dir().join(APP_TITLE)
}

fn profile_dir() -> PathBuf {
    let dir = data_dir().join("profile");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn log_path() -> PathBuf {
    let dir = data_dir();
    let _ = fs::create_dir_all(&dir);
    dir.join("last-run.log")
}

fn log(message: &str) {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let line = format!("[{stamp}] {message}\n");
    eprintln!("{}", line.trim_end());
    if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(log_path()) {
        let _ = file.write_all(line.as_bytes());
    }
}

fn show_error(message: &str) {
    log(&format!("BLAD: {message}"));
    #[cfg(windows)]
    {
        let escaped = message.replace('\'', "''");
        let _ = Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                &format!(
                    "Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show('{escaped}','PdfForge')"
                ),
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
    }
    #[cfg(not(windows))]
    eprintln!("{APP_TITLE}: {message}");
}

#[allow(dead_code)]
fn unused(_: HashMap<String, String>, _: &Path) {}
