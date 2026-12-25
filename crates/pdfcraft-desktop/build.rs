//! Build script for the desktop launcher.
//!
//! 1. Verifies that the web assets exist (they are embedded with
//!    `include_bytes!`), with a readable error instead of a raw `include_bytes`
//!    failure.
//! 2. On Windows/MSVC it embeds `web/icon.ico` and the version info into the
//!    executable using the Windows resource compiler (`rc.exe`). `rc.exe` ships
//!    with the Windows SDK; build.rs looks for it in `PATH` and in the standard
//!    `Windows Kits\10\bin\...` folders. If it cannot be found, the build still
//!    succeeds — the EXE keeps the default icon while the desktop shortcut
//!    created by `buduj.bat` uses `web/icon.ico`.

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const ASSETS: [&str; 6] = ["index.html", "app.js", "app.css", "pdfcraft.wasm", "icon.ico", "icon.png"];

fn main() {
    let manifest = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".into()));
    let web = manifest.join("..").join("..").join("web");
    println!("cargo:rerun-if-changed={}", web.display());

    let mut missing = Vec::new();
    for name in ASSETS {
        let path = web.join(name);
        if !path.is_file() {
            missing.push(name);
        }
        println!("cargo:rerun-if-changed={}", path.display());
    }
    if !missing.is_empty() {
        eprintln!();
        eprintln!("==============================================================");
        eprintln!(" Brak plikow aplikacji w katalogu web/: {}", missing.join(", "));
        eprintln!(" Najpierw zbuduj wersje webowa:");
        eprintln!("     buduj.bat            (Windows)");
        eprintln!("     ./build.sh           (Linux/macOS)");
        eprintln!("==============================================================");
        eprintln!();
        std::process::exit(1);
    }

    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let target_env = env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();
    if target_os == "windows" && target_env == "msvc" {
        embed_windows_resources(&web);
    }
}

fn embed_windows_resources(web: &Path) {
    let Some(rc) = find_rc() else {
        println!(
            "cargo:warning=rc.exe nie znaleziony - EXE dostanie domyslna ikone (skrot z buduj.bat uzyje web/icon.ico)"
        );
        return;
    };

    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap_or_else(|_| ".".into()));
    let ico = web.join("icon.ico");
    let rc_file = out_dir.join("pdfforge.rc");
    let res_file = out_dir.join("pdfforge.res");

    // Plain rc syntax: no headers needed, so rc.exe works outside of the
    // "Developer Command Prompt" as well.
    let script = format!(
        "IDI_ICON1 ICON \"{}\"\n\
         \n\
         1 VERSIONINFO\n\
         FILEVERSION 27,0,0,0\n\
         PRODUCTVERSION 27,0,0,0\n\
         FILEFLAGSMASK 0x3fL\n\
         FILEFLAGS 0x0L\n\
         FILEOS 0x40004L\n\
         FILETYPE 0x1L\n\
         FILESUBTYPE 0x0L\n\
         BEGIN\n\
         \x20 BLOCK \"StringFileInfo\"\n\
         \x20 BEGIN\n\
         \x20   BLOCK \"040904B0\"\n\
         \x20   BEGIN\n\
         \x20     VALUE \"CompanyName\", \"PdfForge\"\n\
         \x20     VALUE \"FileDescription\", \"PdfForge - edytor PDF\"\n\
         \x20     VALUE \"FileVersion\", \"27.0.0.0\"\n\
         \x20     VALUE \"InternalName\", \"PdfForge\"\n\
         \x20     VALUE \"LegalCopyright\", \"MIT\"\n\
         \x20     VALUE \"OriginalFilename\", \"PdfForge.exe\"\n\
         \x20     VALUE \"ProductName\", \"PdfForge\"\n\
         \x20     VALUE \"ProductVersion\", \"27.0.0.0\"\n\
         \x20   END\n\
         \x20 END\n\
         \x20 BLOCK \"VarFileInfo\"\n\
         \x20 BEGIN\n\
         \x20   VALUE \"Translation\", 0x409, 1200\n\
         \x20 END\n\
         END\n",
        ico.display()
    );
    if let Err(err) = fs::write(&rc_file, script) {
        println!("cargo:warning=nie mozna zapisac pliku .rc ({err}) - EXE bez wbudowanej ikony");
        return;
    }

    let status = Command::new(&rc).arg("/nologo").arg("/fo").arg(&res_file).arg(&rc_file).status();
    match status {
        Ok(status) if status.success() && res_file.is_file() => {
            println!("cargo:rustc-link-arg={}", res_file.display());
            println!("cargo:warning=ikona i metadane wersji osadzone w EXE ({})", rc.display());
        }
        Ok(status) => println!("cargo:warning=rc.exe zwrocil {status} - EXE bez wbudowanej ikony"),
        Err(err) => println!("cargo:warning=nie mozna uruchomic rc.exe ({err}) - EXE bez wbudowanej ikony"),
    }
}

fn find_rc() -> Option<PathBuf> {
    if let Some(found) = which("rc.exe") {
        return Some(found);
    }
    // Standardowe lokalizacje Windows SDK: ...\Windows Kits\10\bin\<wersja>\x64\rc.exe
    for key in ["ProgramFiles(x86)", "ProgramFiles"] {
        let Ok(root) = env::var(key) else { continue };
        let kits = PathBuf::from(root).join("Windows Kits").join("10").join("bin");
        let Ok(entries) = fs::read_dir(&kits) else { continue };
        let mut versions: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
        versions.sort();
        versions.reverse();
        for version in versions {
            for arch in ["x64", "x86", "arm64"] {
                let candidate = version.join(arch).join("rc.exe");
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }
    None
}

fn which(name: &str) -> Option<PathBuf> {
    let path = env::var_os("PATH")?;
    for dir in env::split_paths(&path) {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}
