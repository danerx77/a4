//! PdfForge – the whole application, written in Rust and compiled to
//! WebAssembly. This module is the entry point the browser glue (`web/app.js`)
//! talks to: it keeps the single `App` instance, turns DOM events into commands
//! and re-renders the HTML after every change.

pub mod app;
pub mod dialogs;
pub mod html;
pub mod icons;
pub mod js;
pub mod model;
pub mod ui;

use std::cell::{Cell, RefCell};

use pdfcore::build::EncryptSpec;
use pdfcore::fonts::FontId;
use pdfcore::spec::{AnnotKind, DateFormat, NumStyle, PageItem, Subset, Watermark};

use crate::app::{App, Dialog, Mode};
use crate::model::{uid, DocState};

thread_local! {
    static APP: RefCell<App> = RefCell::new(App::new());
    static MODS: Cell<u32> = const { Cell::new(0) };
    static HANDLED: Cell<u32> = const { Cell::new(1) };
}

/// Wall clock for the whole app (the browser owns `Date.now()`).
pub fn clock() -> i64 {
    js::now_ms()
}

/// Home screen cards (`SAMPLE_INFO` in `samples.ts`).
pub fn samples_info() -> Vec<(String, String, String, String)> {
    pdfcore::samples::SAMPLE_INFO
        .iter()
        .map(|s| (s.kind.id().to_string(), s.title.to_string(), s.desc.to_string(), s.color.to_string()))
        .collect()
}

// ---------------------------------------------------------------- rendering

fn render_now() {
    let html = APP.with(|cell| {
        let mut app = cell.borrow_mut();
        let out = ui::render_root(&mut app);
        let title = match app.active_doc() {
            Some(doc) => {
                let pages = doc.pages.len();
                format!("{} ({} {}) – PdfForge", doc.name, pages, crate::model::plural_pages(pages))
            }
            None => "PdfForge – edytor PDF w Ruście".to_string(),
        };
        js::set_title(&title);
        out
    });
    js::render(&html);
}

fn dispatch(cmd: &str) {
    let handled = APP.with(|cell| {
        let mut app = cell.borrow_mut();
        exec(&mut app, cmd)
    });
    HANDLED.with(|h| h.set(if handled { 1 } else { 0 }));
    render_now();
}

fn with_app<F: FnOnce(&mut App)>(f: F) {
    APP.with(|cell| {
        let mut app = cell.borrow_mut();
        f(&mut app);
    });
    render_now();
}

fn truthy(val: &str) -> bool {
    matches!(val, "1" | "true" | "on" | "tak" | "yes")
}

fn num<T: std::str::FromStr>(val: &str) -> Option<T> {
    val.trim().replace(',', ".").parse::<T>().ok()
}

// ------------------------------------------------------------------ commands

fn encrypt_spec(app: &App) -> Option<EncryptSpec> {
    if !app.save.secure {
        return None;
    }
    let bits = num::<usize>(&app.save.bits).unwrap_or(128);
    let mut permissions = 0i64;
    if app.save.allow_print {
        permissions |= 1 << 2;
    }
    if app.save.allow_modify {
        permissions |= 1 << 3;
    }
    if app.save.allow_copy {
        permissions |= 1 << 4;
    }
    if app.save.allow_print {
        permissions |= 1 << 11;
    }
    Some(EncryptSpec {
        user_password: app.save.user_pw.clone(),
        owner_password: app.save.owner_pw.clone(),
        permissions,
        bits,
        aes: app.save.aes,
    })
}

fn exec(app: &mut App, cmd: &str) -> bool {
    let (head, rest) = match cmd.split_once(':') {
        Some((h, r)) => (h, r),
        None => (cmd, ""),
    };
    let mut handled = true;
    if !matches!(cmd, "tab-menu" | "more") {
        app.tab_menu = false;
        app.more_menu = false;
    }
    if !matches!(cmd, "palette") && !cmd.starts_with("palette") {
        app.palette = false;
    }
    match head {
        "two" => return exec(app, rest),
        "palette" => {
            app.palette = !app.palette;
            app.palette_q.clear();
            if app.palette {
                js::focus_hint("palette:q");
            }
        }
        "tab-menu" => app.tab_menu = !app.tab_menu,
        "more" => app.more_menu = !app.more_menu,
        "more:customize" => app.notify("Dostosuj pasek narzędzi: użyj menu Widok → Dostosuj pasek narzędzi"),
        "more:reset" => {}
        "split" => {
            if app.second.is_some() {
                app.second = None;
            } else if app.docs.len() > 1 {
                let other = if app.active == 0 { 1 } else { 0 };
                app.second = Some(other);
                app.focus = 0;
                app.mode = Mode::Organize;
            } else {
                app.notify("Otwórz drugi plik, aby porównać dwa dokumenty obok siebie");
            }
        }
        "insert-file" => {
            let index = match app.active_doc() {
                Some(doc) => {
                    let sel = app.selected_pages();
                    let last = doc
                        .pages
                        .iter()
                        .enumerate()
                        .filter(|(_, p)| sel.iter().any(|s| s.id == p.id))
                        .map(|(i, _)| i)
                        .max();
                    match last {
                        Some(i) => i + 1,
                        None => doc.pages.len(),
                    }
                }
                None => 0,
            };
            app.insert_at = Some(index);
            js::open_file("pdf");
        }
        "recent:clear" => {
            app.recent.clear();
            js::storage_set("pdfforge.recent", "");
        }
        "recent-rm" => {
            if let Some(i) = num::<usize>(rest) {
                if i < app.recent.len() {
                    app.recent.remove(i);
                    let stored: Vec<String> = app.recent.iter().map(|(n, c)| format!("{n}\u{1}{c}")).collect();
                    js::storage_set("pdfforge.recent", &stored.join("\u{2}"));
                }
            }
        }
        "recent-open" => {
            app.notify("Wskaż plik ponownie – przeglądarka nie zachowuje dostępu do plików między sesjami");
            js::open_file("pdf");
        }
        "home:back" => app.home = false,
        "open" => js::open_file("pdf"),
        "save" => {
            let enc = encrypt_spec(app);
            app.save_active(None, enc);
        }
        "home" => {
            app.home = true;
            app.menu = None;
        }
        "stats" => {
            let (pages, docs, sources) = (app.active_doc().map(|d| d.pages.len()).unwrap_or(0), app.docs.len(), app.sources.len());
            app.notify(format!("Dokument: {pages} stron · karty: {docs} · pliki źródłowe: {sources}"));
        }
        "undo" => app.undo(),
        "redo" => app.redo(),
        "close" => {
            let idx = app.active;
            app.close_doc(idx);
        }
        "close-all" => app.close_all(),
        "sel" => match rest {
            "all" => {
                if let Some(doc) = app.active_doc() {
                    let id = doc.id.clone();
                    let ids: Vec<String> = doc.pages.iter().map(|p| p.id.clone()).collect();
                    app.set_selection(&id, ids);
                }
            }
            _ => {
                let id = app.active_id();
                app.set_selection(&id, Vec::new());
            }
        },
        "copy" => {
            let pages = app.selected_pages();
            if !pages.is_empty() {
                let n = pages.len();
                app.clipboard = pages;
                app.notify(format!("Skopiowano {n} {}", crate::model::plural_pages(n)));
            }
        }
        "paste" => paste_pages(app),
        "dup" => app.duplicate_selection(),
        "del" => app.delete_selection(),
        "rot" => app.rotate_selection(if rest == "cw" { 90 } else { -90 }),
        "extract" => app.extract_selection(),
        "insert-blank" => {
            app.dialog = Some(Dialog::InsertPages);
            app.insert_count = 1.0;
        }
        "move-start" => app.move_selection_to("start"),
        "move-end" => app.move_selection_to("end"),
        "tool" => match rest {
            "select" => {
                app.text_tool = false;
                app.comment_tool = false;
                app.annot_active = false;
            }
            "hand" => app.notify("Przesuwanie: przeciągnij stronę lub użyj kółka myszy"),
            "zoomtool" => app.zoom = (app.zoom * 1.25).clamp(0.12, 6.0),
            "dynzoom" => app.zoom = app.fit_zoom(),
            "loupe" => app.notify("Lupa punktowa – powiększanie fragmentu strony będzie dostępne wkrótce"),
            "snapshot" => app.notify("Zrzut strony do obrazu będzie dostępny wkrótce"),
            "draw" => {
                app.comment_tool = true;
                app.annot_active = true;
                app.text_tool = false;
                app.mode = Mode::View;
                app.sidebar = true;
            }
            "text" => {
                app.text_tool = !app.text_tool;
                app.comment_tool = false;
                app.annot_active = false;
                if app.text_tool {
                    app.mode = Mode::View;
                }
            }
            _ => {
                app.comment_tool = !app.comment_tool;
                app.text_tool = false;
                app.annot_active = app.comment_tool;
                if app.comment_tool {
                    app.mode = Mode::View;
                    app.sidebar = true;
                }
            }
        },
        "find" => match rest {
            "open" => {
                app.find_open = true;
                app.mode = Mode::View;
                js::focus_hint("find:query");
            }
            "close" => {
                app.find_open = false;
                app.find_query.clear();
                app.find_hits.clear();
            }
            "next" => app.find_step(1),
            _ => app.find_step(-1),
        },
        "zoom" => match rest {
            "in" => app.zoom = (app.zoom * 1.2).clamp(0.12, 6.0),
            "out" => app.zoom = (app.zoom / 1.2).clamp(0.12, 6.0),
            "fit" => app.zoom = app.fit_zoom(),
            _ => app.zoom = 1.0,
        },
        "mode" => {
            app.mode = if rest == "view" { Mode::View } else { Mode::Organize };
            app.menu = None;
        }
        "sidebar" => app.sidebar = !app.sidebar,
        "tools" => {
            app.tools_open = !app.tools_open;
            app.menu = None;
        }
        "thumb" => {
            app.thumb = if rest == "bigger" { (app.thumb + 24.0).min(460.0) } else { (app.thumb - 24.0).max(90.0) };
            app.prefs.thumb = app.thumb;
        }
        "goto" => match rest {
            "prev" => app.page = app.page.saturating_sub(1),
            "next" => {
                let last = app.active_doc().map(|d| d.pages.len().saturating_sub(1)).unwrap_or(0);
                app.page = (app.page + 1).min(last);
            }
            other => {
                if let Some(idx) = num::<usize>(other) {
                    let last = app.active_doc().map(|d| d.pages.len().saturating_sub(1)).unwrap_or(0);
                    app.page = idx.min(last);
                }
            }
        },
        "tab" => {
            if let Some(idx) = num::<usize>(rest) {
                app.show_doc(idx);
            }
        }
        "tab-close" => {
            if let Some(idx) = num::<usize>(rest) {
                app.close_doc(idx);
            }
        }
        "menu" => {
            if rest == "close" {
                app.menu = None;
            } else if let Some(idx) = num::<usize>(rest) {
                app.menu = if app.menu == Some(idx) { None } else { Some(idx) };
            }
            if app.menu.is_some() {
                app.tools_open = false;
            }
        }
        "select" => select_page(app, rest),
        "surface" => { /* handled by pf_surface */ }
        "annot" => {
            if let Some(kind) = Some(AnnotKind::from_id(rest)) {
                if app.annot_active && app.annot_tool == kind {
                    app.annot_active = false;
                } else {
                    app.annot_tool = kind;
                    app.annot_active = true;
                    app.text_tool = false;
                    app.comment_tool = true;
                    app.mode = Mode::View;
                    app.sidebar = true;
                }
            }
        }
        "annot-select" => {
            app.selected_annot = Some(rest.to_string());
            app.sidebar = true;
        }
        "annot-del" => app.delete_annot(rest),
        "text-select" => {
            app.selected_annot = None;
            app.sidebar = true;
            app.notify("Wybrano pole tekstowe – edytuj treść w panelu");
        }
        "text" => text_cmd(app, rest),
        "page-rot" => {
            let parts: Vec<&str> = rest.split(':').collect();
            if let (Some(idx), Some(delta)) = (parts.first().and_then(|v| num::<usize>(v)), parts.get(1).and_then(|v| num::<i64>(v))) {
                let id = app.active_doc().and_then(|d| d.pages.get(idx)).map(|p| p.id.clone());
                if let Some(id) = id {
                    app.rotate_page(&id, delta);
                }
            }
        }
        "page-dup" => {
            if let Some(idx) = num::<usize>(rest) {
                if let Some(doc) = app.active_doc() {
                    let id = doc.pages.get(idx).map(|p| p.id.clone()).unwrap_or_default();
                    let doc_id = doc.id.clone();
                    app.set_selection(&doc_id, vec![id]);
                    app.duplicate_selection();
                }
            }
        }
        "page-del" => {
            if let Some(idx) = num::<usize>(rest) {
                if let Some(doc) = app.active_doc() {
                    let id = doc.pages.get(idx).map(|p| p.id.clone()).unwrap_or_default();
                    let doc_id = doc.id.clone();
                    app.set_selection(&doc_id, vec![id]);
                    app.delete_selection();
                }
            }
        }
        "sample" => app.open_sample(rest),
        "notify" => {
            let msg = rest.split_once(':').map(|(_, m)| m).unwrap_or(rest);
            app.notify(msg);
        }
        "dlg" => dialog_cmd(app, rest),
        "hf" => hf_cmd(app, rest),
        "wm" => wm_cmd(app, rest),
        "newpdf" => {
            if rest == "create" {
                app.new_blank();
            }
        }
        "saveas" => {
            if rest == "ok" {
                let name = app.save.name.clone();
                let enc = encrypt_spec(app);
                app.save_active(Some(name), enc);
            }
        }
        "print" => match rest {
            "go" => {
                let count = app.print_indices().len();
                app.dialog = None;
                if count == 0 {
                    app.notify("Brak stron do wydruku – sprawdź zakres stron");
                } else if app.print.copies > 1.0 {
                    app.notify(format!(
                        "Wydruk {count} str. — w oknie drukarki ustaw {} kopii",
                        app.print.copies.round() as i64
                    ));
                    js::print();
                } else {
                    js::print();
                }
            }
            "pdf" => {
                let name = app.active_doc().map(|d| d.name.clone()).unwrap_or_else(|| "dokument.pdf".into());
                app.save_active(Some(name), None);
                app.dialog = None;
            }
            _ => {}
        },
        "num" => num_cmd(app, rest),
        "merge" => {
            if rest == "ok" {
                merge_docs(app);
            }
        }
        "url" => {
            if rest == "ok" {
                let url = app.url_draft.trim().to_string();
                if url.is_empty() {
                    app.notify("Podaj adres pliku PDF");
                } else {
                    app.dialog = None;
                    js::open_url(&url);
                }
            }
        }
        "insert" => {
            if rest == "ok" {
                app.dialog = None;
                app.insert_blank_pages();
                app.notify(format!("Wstawiono {} {}", app.insert_count as i64, crate::model::plural_pages(app.insert_count as usize)));
            }
        }
        "pw" => {
            if rest == "ok" {
                let password = app.password_prompt.clone();
                if let Some((name, bytes)) = app.pending_open_password.take() {
                    app.open_bytes_with_password(&name, bytes.clone(), &password);
                    if app.dialog == Some(Dialog::OpenPassword) {
                        app.pending_open_password = Some((name, bytes));
                    }
                }
            }
        }
        _ => handled = false,
    }
    if app.dialog.is_none() {
        app.wm_draft = None;
    }
    handled
}

fn select_page(app: &mut App, rest: &str) {
    let parts: Vec<&str> = rest.split(':').collect();
    let Some(idx) = parts.first().and_then(|v| num::<usize>(v)) else { return };
    let mods = MODS.with(|m| m.get());
    let ctrl = mods & 1 != 0;
    let shift = mods & 2 != 0;
    let Some(doc) = app.active_doc() else { return };
    let doc_id = doc.id.clone();
    let Some(page) = doc.pages.get(idx) else { return };
    let page_id = page.id.clone();
    let mut ids = app.selection_of(&doc_id);
    if ctrl {
        if let Some(pos) = ids.iter().position(|id| *id == page_id) {
            ids.remove(pos);
        } else {
            ids.push(page_id);
        }
    } else if shift && !ids.is_empty() {
        let anchor = ids
            .iter()
            .filter_map(|id| doc.pages.iter().position(|p| &p.id == id))
            .min()
            .unwrap_or(idx);
        let (a, b) = if anchor <= idx { (anchor, idx) } else { (idx, anchor) };
        for i in a..=b {
            if let Some(p) = doc.pages.get(i) {
                if !ids.contains(&p.id) {
                    ids.push(p.id.clone());
                }
            }
        }
    } else {
        ids = vec![page_id];
    }
    app.set_selection(&doc_id, ids);
    app.page = idx;
}

fn text_cmd(app: &mut App, rest: &str) {
    let (action, id) = match rest.split_once(':') {
        Some((a, i)) => (a, i),
        None => (rest, ""),
    };
    match action {
        "bold" | "italic" | "underline" => {
            if let Some(text) = text_mut(app, id) {
                match action {
                    "bold" => text.bold = !text.bold,
                    "italic" => text.italic = !text.italic,
                    _ => text.underline = !text.underline,
                }
            }
            app.mark_dirty();
        }
        "del" => {
            if let Some(doc) = app.active_doc_mut() {
                for page in doc.pages.iter_mut() {
                    page.texts.retain(|t| t.id != id);
                }
                doc.dirty = true;
            }
        }
        _ => {}
    }
}

fn text_mut<'a>(app: &'a mut App, id: &str) -> Option<&'a mut pdfcore::spec::TextEdit> {
    let doc = app.active_doc_mut()?;
    for page in doc.pages.iter_mut() {
        if let Some(pos) = page.texts.iter().position(|t| t.id == id) {
            return page.texts.get_mut(pos);
        }
    }
    None
}

fn annot_mut<'a>(app: &'a mut App, id: &str) -> Option<&'a mut pdfcore::spec::Annot> {
    let doc = app.active_doc_mut()?;
    for page in doc.pages.iter_mut() {
        if let Some(pos) = page.annots.iter().position(|a| a.id == id) {
            return page.annots.get_mut(pos);
        }
    }
    None
}

fn paste_pages(app: &mut App) {
    if app.clipboard.is_empty() {
        app.notify("Schowek jest pusty – najpierw skopiuj strony (Ctrl+C)");
        return;
    }
    app.checkpoint("wklejenie stron");
    let doc_id = app.active_id();
    let ids = app.selection_of(&doc_id);
    let at = {
        let Some(doc) = app.active_doc() else { return };
        match doc.pages.iter().rposition(|p| ids.contains(&p.id)) {
            Some(pos) => pos + 1,
            None => (app.page + 1).min(doc.pages.len()),
        }
    };
    let mut copies: Vec<PageItem> = app.clipboard.clone();
    for copy in copies.iter_mut() {
        copy.id = uid("p");
        for annot in copy.annots.iter_mut() {
            annot.id = uid("a");
        }
        for text in copy.texts.iter_mut() {
            text.id = uid("t");
        }
    }
    let n = copies.len();
    let mut new_ids: Vec<String> = Vec::new();
    if let Some(doc) = app.active_doc_mut() {
        for (k, page) in copies.into_iter().enumerate() {
            new_ids.push(page.id.clone());
            doc.pages.insert((at + k).min(doc.pages.len()), page);
        }
        doc.dirty = true;
    }
    app.set_selection(&doc_id, new_ids);
    app.notify(format!("Wklejono {n} {}", crate::model::plural_pages(n)));
}

fn merge_docs(app: &mut App) {
    let picked: Vec<usize> = app
        .merge_selected
        .iter()
        .enumerate()
        .filter(|(_, on)| **on)
        .map(|(idx, _)| idx)
        .collect();
    if picked.len() < 2 {
        app.notify("Zaznacz co najmniej dwa pliki do połączenia");
        return;
    }
    app.checkpoint("połączenie plików");
    let mut pages: Vec<PageItem> = Vec::new();
    for idx in &picked {
        if let Some(doc) = app.docs.get(*idx) {
            for page in doc.pages.iter() {
                let mut copy = page.clone();
                copy.id = uid("p");
                pages.push(copy);
            }
        }
    }
    let name = if app.merge_name.trim().is_empty() { "Połączony dokument.pdf".to_string() } else { app.merge_name.clone() };
    let mut doc = DocState::new(&name);
    doc.dirty = true;
    doc.pages = pages;
    app.docs.push(doc);
    app.active = app.docs.len() - 1;
    app.home = false;
    app.page = 0;
    app.mode = Mode::Organize;
    app.dialog = None;
    app.notify(format!("Połączono {} plików", picked.len()));
}

fn dialog_cmd(app: &mut App, rest: &str) {
    match rest {
        "close" => {
            app.dialog = None;
            app.wm_draft = None;
        }
        "noop" => {}
        "hf" => {
            if app.has_doc() {
                app.dialog = Some(Dialog::HeaderFooter);
                app.menu = None;
                app.tools_open = false;
            }
        }
        "wm" => {
            if app.has_doc() {
                if app.wm_draft.is_none() {
                    app.wm_draft = Some(app.active_doc().and_then(|d| d.wm.clone()).unwrap_or_default());
                }
                app.dialog = Some(Dialog::Watermark);
                app.menu = None;
            }
        }
        "newpdf" => {
            app.dialog = Some(Dialog::NewPdf);
            app.menu = None;
        }
        "saveas" | "secure" => {
            if app.has_doc() {
                if rest == "secure" {
                    app.save.secure = true;
                }
                app.save.name = app.active_doc().map(|d| d.name.clone()).unwrap_or_else(|| "dokument.pdf".into());
                app.dialog = Some(Dialog::SaveAs);
                app.menu = None;
            }
        }
        "props" => {
            if app.has_doc() {
                app.dialog = Some(Dialog::Properties);
                app.menu = None;
            }
        }
        "prefs" => {
            app.dialog = Some(Dialog::Preferences);
            app.menu = None;
        }
        "help" => app.dialog = Some(Dialog::Help),
        "shortcuts" => app.dialog = Some(Dialog::Shortcuts),
        "about" => app.dialog = Some(Dialog::About),
        "print" => {
            if app.has_doc() {
                app.dialog = Some(Dialog::Print);
                app.menu = None;
            }
        }
        "numbering" => {
            if app.has_doc() {
                let total = app.active_doc().map(|d| d.pages.len()).unwrap_or(0);
                app.num_sel = vec![true; total];
                app.dialog = Some(Dialog::Numbering);
                app.menu = None;
                app.tools_open = false;
            }
        }
        "merge" => {
            app.merge_selected = vec![true; app.docs.len()];
            app.dialog = Some(Dialog::Merge);
            app.menu = None;
        }
        "url" => {
            app.dialog = Some(Dialog::Url);
            app.menu = None;
        }
        _ => {}
    }
}

fn num_cmd(app: &mut App, rest: &str) {
    match rest {
        "apply" => {
            let draft = app.num.clone();
            let sel = app.num_sel.clone();
            let total = app.active_doc().map(|d| d.pages.len()).unwrap_or(0);
            let mut keep: Vec<bool> = sel.iter().copied().collect();
            keep.resize(total, true);
            if draft.scope == "range" {
                let idxs = crate::model::parse_range(&draft.range, total);
                keep = (0..total).map(|i| idxs.contains(&i)).collect();
            }
            if !keep.iter().any(|k| *k) {
                app.notify("Zaznacz strony, na których ma być numeracja");
                return;
            }
            app.checkpoint("numeracja stron");
            let (from, to) = keep
                .iter()
                .enumerate()
                .filter(|(_, k)| **k)
                .fold((usize::MAX, 0usize), |(a, b), (i, _)| (a.min(i + 1), b.max(i + 1)));
            let style = pdfcore::spec::NumStyle::from_id(&draft.style);
            if let Some(doc) = app.active_doc_mut() {
                let hf = &mut doc.hf;
                hf.enabled = true;
                hf.num_style = style;
                hf.start = draft.start.round() as i64;
                hf.size = draft.size;
                hf.color = draft.color.clone();
                hf.bold = draft.bold;
                hf.range_from = from;
                hf.range_to = to;
                hf.page_rules.clear();
                for (i, on) in keep.iter().enumerate() {
                    if !*on {
                        let rule = hf.page_rules.entry(i).or_default();
                        rule.hide = true;
                    }
                }
                let zone = draft.zone.as_str();
                let slot = if zone.ends_with("-l") { 0 } else if zone.ends_with("-r") { 2 } else { 1 };
                let line = if zone.starts_with("header") { &mut hf.header } else { &mut hf.footer };
                let f = draft.fmt.clone();
                match slot {
                    0 => line.l = f,
                    2 => line.r = f,
                    _ => line.c = f,
                }
                doc.dirty = true;
            }
            app.dialog = None;
            app.notify("Numeracja stron ustawiona – widoczna na stronach i na wydruku");
        }
        _ => {
            if let Some(zone) = rest.strip_prefix("zone:") {
                app.num.zone = zone.to_string();
            } else if let Some(style) = rest.strip_prefix("style:") {
                app.num.style = style.to_string();
            } else if let Some(tpl) = rest.strip_prefix("tpl:") {
                app.num.fmt = tpl.to_string();
            } else if let Some(scope) = rest.strip_prefix("scope:") {
                app.num.scope = scope.to_string();
            } else if rest == "sel-all" {
                for v in app.num_sel.iter_mut() {
                    *v = true;
                }
            } else if rest == "sel-none" {
                for v in app.num_sel.iter_mut() {
                    *v = false;
                }
            } else if let Some(idx) = rest.strip_prefix("sel:").and_then(|v| num::<usize>(v)) {
                if idx < app.num_sel.len() {
                    app.num_sel[idx] = !app.num_sel[idx];
                }
            } else if rest == "clear" {
                app.checkpoint("usunięcie numeracji");
                if let Some(doc) = app.active_doc_mut() {
                    doc.hf.footer = pdfcore::spec::HFLine::default();
                    doc.hf.header = pdfcore::spec::HFLine::default();
                    doc.hf.enabled = false;
                    doc.hf.page_rules.clear();
                    doc.dirty = true;
                }
                app.dialog = None;
                app.notify("Usunięto nagłówek, stopkę i numerację");
            }
        }
    }
}

fn hf_cmd(app: &mut App, rest: &str) {
    match rest {
        "preview" => {
            app.dialog = None;
            app.mode = Mode::View;
            app.notify("Nagłówek i stopka są widoczne na stronie");
        }
        _ => {
            if let Some(tpl) = rest.strip_prefix("tpl:") {
                app.checkpoint("szablon numeracji");
                if let Some(doc) = app.active_doc_mut() {
                    doc.hf.footer.c = tpl.to_string();
                    doc.hf.enabled = true;
                    doc.dirty = true;
                }
            }
        }
    }
}

fn wm_cmd(app: &mut App, rest: &str) {
    match rest {
        "apply" => {
            let mut draft = app.wm_draft.clone().unwrap_or_default();
            if !draft.text.trim().is_empty() {
                draft.enabled = true;
            }
            app.checkpoint("znak wodny");
            if let Some(doc) = app.active_doc_mut() {
                doc.wm = Some(draft);
                doc.dirty = true;
            }
            app.dialog = None;
            app.wm_draft = None;
            app.notify("Zastosowano znak wodny");
        }
        "remove" => {
            app.checkpoint("usunięcie znaku wodnego");
            if let Some(doc) = app.active_doc_mut() {
                doc.wm = None;
                doc.dirty = true;
            }
            app.dialog = None;
            app.wm_draft = None;
            app.notify("Usunięto znak wodny");
        }
        _ => {}
    }
}

// ------------------------------------------------------------------ bindings

fn apply_bind(app: &mut App, key: &str, val: &str) {
    let parts: Vec<&str> = key.split(':').collect();
    match parts[0] {
        "find" => {
            if parts.get(1) == Some(&"query") {
                app.run_find(val);
                app.find_open = true;
            }
        }
        "annot" => match parts.get(1).copied() {
            Some("color") => app.annot_color = val.to_string(),
            Some("text") => {
                let id = parts[2..].join(":");
                if let Some(annot) = annot_mut(app, &id) {
                    annot.text = val.to_string();
                    annot.author = "Ja".into();
                    annot.ts = clock();
                }
                app.mark_dirty();
            }
            _ => {}
        },
        "text" => {
            let id = parts[2..].join(":");
            match parts.get(1).copied() {
                Some("text") => {
                    if let Some(text) = text_mut(app, &id) {
                        text.text = val.to_string();
                    }
                }
                Some("font") => {
                    if let Some(text) = text_mut(app, &id) {
                        text.font = FontId::from_id(val);
                    }
                }
                Some("size") => {
                    if let Some(size) = num::<f64>(val) {
                        if let Some(text) = text_mut(app, &id) {
                            text.size = size.clamp(4.0, 400.0);
                        }
                    }
                }
                Some("color") => {
                    if let Some(text) = text_mut(app, &id) {
                        text.color = val.to_string();
                    }
                }
                _ => {}
            }
            app.mark_dirty();
        }
        "hf" => {
            hf_bind(app, &parts[1..], val);
        }
        "wm" => wm_bind(app, &parts[1..], val),
        "newpdf" => match parts.get(1).copied() {
            Some("name") => app.new_pdf.name = val.to_string(),
            Some("size") => app.new_pdf.size = val.to_string(),
            Some("orientation") => app.new_pdf.orientation = val.to_string(),
            Some("pages") => {
                if let Some(n) = num::<f64>(val) {
                    app.new_pdf.pages = n;
                }
            }
            _ => {}
        },
        "saveas" => {
            let on = truthy(val);
            match parts.get(1).copied() {
                Some("name") => app.save.name = val.to_string(),
                Some("secure") => app.save.secure = on,
                Some("user") => app.save.user_pw = val.to_string(),
                Some("owner") => app.save.owner_pw = val.to_string(),
                Some("bits") => app.save.bits = val.to_string(),
                Some("aes") => app.save.aes = on,
                Some("print") => app.save.allow_print = on,
                Some("copy") => app.save.allow_copy = on,
                Some("modify") => app.save.allow_modify = on,
                _ => {}
            }
        }
        "meta" => {
            if let Some(doc) = app.active_doc_mut() {
                match parts.get(1).copied() {
                    Some("title") => doc.meta.title = val.to_string(),
                    Some("author") => doc.meta.author = val.to_string(),
                    Some("subject") => doc.meta.subject = val.to_string(),
                    Some("keywords") => doc.meta.keywords = val.to_string(),
                    _ => {}
                }
                doc.dirty = true;
            }
        }
        "prefs" => match parts.get(1).copied() {
            Some("thumb") => {
                if let Some(v) = num::<f64>(val) {
                    app.prefs.thumb = v.clamp(90.0, 460.0);
                    app.thumb = app.prefs.thumb;
                }
            }
            Some("view") => app.prefs.default_view = val.to_string(),
            Some("theme") => app.prefs.theme = val.to_string(),
            _ => {}
        },
        "print" => match parts.get(1).copied() {
            Some("range") => app.print.range = val.to_string(),
            Some("scope") => app.print.scope = val.to_string(),
            Some("copies") => {
                if let Some(v) = num::<f64>(val) {
                    app.print.copies = v.clamp(1.0, 99.0);
                }
            }
            Some("collate") => app.print.collate = truthy(val),
            Some("reverse") => app.print.reverse = truthy(val),
            Some("sides") => app.print.sides = val.to_string(),
            Some("paper") => app.print.paper = val.to_string(),
            Some("orient") => app.print.orient = val.to_string(),
            Some("fit") => app.print.fit = val.to_string(),
            Some("scale") => {
                if let Some(v) = num::<f64>(val) {
                    app.print.scale = v.clamp(10.0, 400.0);
                    if app.print.fit == "fit" {
                        app.print.fit = "custom".into();
                    }
                }
            }
            Some("color") => app.print.color = val.to_string(),
            Some("markup") => app.print.markup = val.to_string(),
            Some("printer") => app.print.printer = val.to_string(),
            _ => {}
        },
        "palette" => {
            if parts.get(1) == Some(&"q") {
                app.palette_q = val.to_string();
            }
        }
        "num" => match parts.get(1).copied() {
            Some("range") => app.num.range = val.to_string(),
            Some("scope-picker") => app.num.scope = val.to_string(),
            Some("start") => {
                if let Some(v) = num::<f64>(val) {
                    app.num.start = v.clamp(0.0, 100000.0);
                }
            }
            Some("size") => {
                if let Some(v) = num::<f64>(val) {
                    app.num.size = v.clamp(4.0, 72.0);
                }
            }
            Some("color") => app.num.color = val.to_string(),
            Some("bold") => app.num.bold = truthy(val),
            _ => {}
        },
        "merge" => {
            if let Some(idx) = parts.get(1).and_then(|v| num::<usize>(v)) {
                if app.merge_selected.len() <= idx {
                    app.merge_selected.resize(app.docs.len().max(idx + 1), true);
                }
                if idx < app.merge_selected.len() {
                    app.merge_selected[idx] = truthy(val);
                }
            } else if parts.get(1) == Some(&"name") {
                app.merge_name = val.to_string();
            }
        }
        "url" => app.url_draft = val.to_string(),
        "insert" => {
            if let Some(v) = num::<f64>(val) {
                app.insert_count = v.clamp(1.0, 100.0);
            }
        }
        "pw" => app.password_prompt = val.to_string(),
        _ => {}
    }
}

fn hf_bind(app: &mut App, keys: &[&str], val: &str) {
    let Some(doc) = app.active_doc_mut() else { return };
    let hf = &mut doc.hf;
    match keys {
        ["enabled"] => hf.enabled = truthy(val),
        ["header", side] => {
            hf_line_set(&mut hf.header, side, val);
            hf.enabled = true;
        }
        ["footer", side] => {
            hf_line_set(&mut hf.footer, side, val);
            hf.enabled = true;
        }
        ["font"] => hf.font = FontId::from_id(val),
        ["size"] => {
            if let Some(v) = num::<f64>(val) {
                hf.size = v.clamp(4.0, 200.0);
            }
        }
        ["color"] => hf.color = val.to_string(),
        ["opacity"] => {
            if let Some(v) = num::<f64>(val) {
                hf.opacity = (v / 100.0).clamp(0.05, 1.0);
            }
        }
        ["bold"] => hf.bold = truthy(val),
        ["underline"] => hf.underline = truthy(val),
        ["mt"] => set_num(val, &mut hf.margin_top),
        ["mb"] => set_num(val, &mut hf.margin_bottom),
        ["ml"] => set_num(val, &mut hf.margin_left),
        ["mr"] => set_num(val, &mut hf.margin_right),
        ["numstyle"] => hf.num_style = NumStyle::from_id(val),
        ["start"] => {
            if let Some(v) = num::<i64>(val) {
                hf.start = v.max(0);
            }
        }
        ["dateformat"] => hf.date_format = DateFormat::from_id(val),
        ["from"] => {
            if let Some(v) = num::<usize>(val) {
                hf.range_from = v;
            }
        }
        ["to"] => {
            if let Some(v) = num::<usize>(val) {
                hf.range_to = v;
            }
        }
        ["subset"] => hf.subset = Subset::from_id(val),
        _ => {}
    }
    doc.dirty = true;
}

fn wm_bind(app: &mut App, keys: &[&str], val: &str) {
    let draft = app.wm_draft.get_or_insert_with(Watermark::default);
    let on = truthy(val);
    match keys {
        ["enabled"] => draft.enabled = on,
        ["text"] => draft.text = val.to_string(),
        ["font"] => draft.font = FontId::from_id(val),
        ["size"] => set_num(val, &mut draft.size),
        ["color"] => draft.color = val.to_string(),
        ["opacity"] => {
            if let Some(v) = num::<f64>(val) {
                draft.opacity = (v / 100.0).clamp(0.05, 1.0);
            }
        }
        ["angle"] => set_num(val, &mut draft.angle),
        ["from"] => {
            if let Some(v) = num::<usize>(val) {
                draft.range_from = v;
            }
        }
        ["to"] => {
            if let Some(v) = num::<usize>(val) {
                draft.range_to = v;
            }
        }
        ["bold"] => draft.bold = on,
        ["italic"] => draft.italic = on,
        _ => {}
    }
}

fn hf_line_set(line: &mut pdfcore::spec::HFLine, side: &str, val: &str) {
    match side {
        "l" => line.l = val.to_string(),
        "c" => line.c = val.to_string(),
        _ => line.r = val.to_string(),
    }
}

fn set_num(val: &str, slot: &mut f64) {
    if let Some(v) = num::<f64>(val) {
        *slot = v;
    }
}

// ------------------------------------------------------------- click surface

fn surface_click(px: f64, py: f64, pw: f64, ph: f64) {
    with_app(|app| {
        let (page_w, page_h) = app.current_view();
        if pw <= 0.0 || ph <= 0.0 || page_w <= 0.0 {
            return;
        }
        let x = (px / pw) * page_w;
        let y = (py / ph) * page_h;
        if app.text_tool {
            app.add_text_box(x, y);
            return;
        }
        if app.annot_active {
            let (w, h) = match app.annot_tool {
                AnnotKind::Note => (26.0, 26.0),
                AnnotKind::Rect | AnnotKind::Ellipse => (150.0, 90.0),
                AnnotKind::Line | AnnotKind::Arrow => (160.0, 2.0),
                AnnotKind::Ink => (120.0, 40.0),
                _ => (200.0, 16.0),
            };
            let left = (x - w / 2.0).max(0.0);
            let top = (y - h / 2.0).max(0.0);
            app.add_annot(left, top, w, h);
        }
    });
}

// ------------------------------------------------------------------ keyboard

fn key_event(key: &str, ctrl: bool, shift: bool, alt: bool) -> bool {
    let mut handled = true;
    let k = key.to_ascii_lowercase();
    with_app(|app| match k.as_str() {
        "escape" => {
            if app.dialog.is_some() {
                app.dialog = None;
                app.wm_draft = None;
            } else if app.menu.is_some() {
                app.menu = None;
            } else if app.tools_open {
                app.tools_open = false;
            } else if app.find_open {
                app.find_open = false;
            } else {
                let id = app.active_id();
                app.set_selection(&id, Vec::new());
                app.annot_active = false;
                app.comment_tool = false;
                app.text_tool = false;
            }
        }
        "delete" | "backspace" => {
            if app.selected_annot.is_some() {
                let id = app.selected_annot.clone().unwrap_or_default();
                app.delete_annot(&id);
            } else {
                app.delete_selection();
            }
        }
        "k" if ctrl => {
            app.palette = !app.palette;
            app.palette_q.clear();
            if app.palette {
                js::focus_hint("palette:q");
            }
        }
        "enter" if app.palette => {
            let q = app.palette_q.trim().to_lowercase();
            let mut first: Option<String> = None;
            for (_menu, items) in crate::ui::menus(app) {
                for it in items {
                    if it.header || it.disabled {
                        continue;
                    }
                    let hay = format!("{} {} {}", _menu, it.label, it.hint).to_lowercase();
                    if q.is_empty() || hay.contains(&q) {
                        first = Some(it.cmd.to_string());
                        break;
                    }
                }
                if first.is_some() {
                    break;
                }
            }
            app.palette = false;
            if let Some(cmd) = first {
                exec(app, &cmd);
            }
        }
        "o" if ctrl => js::open_file("pdf"),
        "s" if ctrl && shift => {
            app.save.name = app.active_doc().map(|d| d.name.clone()).unwrap_or_default();
            app.dialog = Some(Dialog::SaveAs);
        }
        "s" if ctrl => {
            let enc = encrypt_spec(app);
            app.save_active(None, enc);
        }
        "p" if ctrl => {
            if app.has_doc() {
                app.dialog = Some(Dialog::Print);
            }
        }
        "n" if ctrl && shift => {
            app.text_tool = !app.text_tool;
            app.mode = Mode::View;
        }
        "n" if ctrl => {
            app.dialog = Some(Dialog::NewPdf);
        }
        "w" if ctrl => {
            let idx = app.active;
            app.close_doc(idx);
        }
        "z" if ctrl && !shift => app.undo(),
        "y" if ctrl => app.redo(),
        "z" if ctrl && shift => app.redo(),
        "a" if ctrl => {
            if let Some(doc) = app.active_doc() {
                let id = doc.id.clone();
                let ids: Vec<String> = doc.pages.iter().map(|p| p.id.clone()).collect();
                app.set_selection(&id, ids);
            }
        }
        "c" if ctrl => {
            let pages = app.selected_pages();
            if !pages.is_empty() {
                app.clipboard = pages;
            }
        }
        "v" if ctrl => paste_pages(app),
        "d" if ctrl => app.duplicate_selection(),
        "f" if ctrl => {
            app.find_open = true;
            app.mode = Mode::View;
        }
        "[" if ctrl => app.rotate_selection(-90),
        "]" if ctrl => app.rotate_selection(90),
        "+" | "=" if ctrl => app.zoom = (app.zoom * 1.2).clamp(0.12, 6.0),
        "-" if ctrl => app.zoom = (app.zoom / 1.2).clamp(0.12, 6.0),
        "0" if ctrl => app.zoom = app.fit_zoom(),
        "f1" => app.dialog = Some(Dialog::Help),
        "pagedown" => {
            let last = app.active_doc().map(|d| d.pages.len().saturating_sub(1)).unwrap_or(0);
            app.page = (app.page + 1).min(last);
        }
        "pageup" => app.page = app.page.saturating_sub(1),
        _ => handled = false,
    });
    let _ = alt;
    handled
}

fn storage_load(key: &str, value: &str) {
    with_app(|app| match key {
        "prefs" => app.load_prefs(value),
        "recent" => app.load_recent(value),
        _ => {}
    });
}

// ------------------------------------------------------------------ exports

unsafe fn read_str(ptr: *const u8, len: usize) -> String {
    unsafe { js::str_from(ptr, len) }
}

#[no_mangle]
pub extern "C" fn pf_init() {
    render_now();
}

#[no_mangle]
pub extern "C" fn pf_storage(key_ptr: *const u8, key_len: usize, val_ptr: *const u8, val_len: usize) {
    let key = unsafe { read_str(key_ptr, key_len) };
    let val = unsafe { read_str(val_ptr, val_len) };
    storage_load(&key, &val);
}

#[no_mangle]
pub extern "C" fn pf_resize(w: f64, h: f64) {
    with_app(|app| {
        app.vw = w.max(320.0);
        app.vh = h.max(320.0);
    });
}

#[no_mangle]
pub extern "C" fn pf_mods(ctrl: u32, shift: u32, alt: u32) {
    let mut bits = 0u32;
    if ctrl != 0 {
        bits |= 1;
    }
    if shift != 0 {
        bits |= 2;
    }
    if alt != 0 {
        bits |= 4;
    }
    MODS.with(|m| m.set(bits));
}

#[no_mangle]
pub extern "C" fn pf_cmd(ptr: *const u8, len: usize) {
    let cmd = unsafe { read_str(ptr, len) };
    dispatch(&cmd);
}

/// 1 when the last command was recognised (used by the smoke tests).
#[no_mangle]
pub extern "C" fn pf_last_cmd_handled() -> u32 {
    HANDLED.with(|h| h.get())
}

#[no_mangle]
pub extern "C" fn pf_bind(key_ptr: *const u8, key_len: usize, val_ptr: *const u8, val_len: usize) {
    let key = unsafe { read_str(key_ptr, key_len) };
    let val = unsafe { read_str(val_ptr, val_len) };
    with_app(|app| apply_bind(app, &key, &val));
    APP.with(|cell| cell.borrow().save_prefs());
}

#[no_mangle]
pub extern "C" fn pf_check(key_ptr: *const u8, key_len: usize, on: u32) {
    let key = unsafe { read_str(key_ptr, key_len) };
    let val = if on != 0 { "true" } else { "false" };
    with_app(|app| apply_bind(app, &key, val));
}

#[no_mangle]
pub extern "C" fn pf_file(name_ptr: *const u8, name_len: usize, data_ptr: *const u8, data_len: usize) {
    let name = unsafe { read_str(name_ptr, name_len) };
    let bytes = unsafe { js::bytes_from(data_ptr, data_len) };
    APP.with(|cell| {
        let mut app = cell.borrow_mut();
        if app.dialog == Some(Dialog::OpenPassword) {
            app.pending_open_password = Some((name, bytes));
        } else if app.insert_at.is_some() && app.has_doc() {
            let index = app.insert_at.take().unwrap_or(0);
            let target = app.active_id();
            let before = app.docs.len();
            app.open_bytes(&name, bytes);
            if app.docs.len() > before {
                let new_idx = app.active;
                let src_id = app.active_id();
                let ids: Vec<String> = app.active_doc().map(|d| d.pages.iter().map(|p| p.id.clone()).collect()).unwrap_or_default();
                let n = ids.len();
                app.drop_pages(&src_id, &ids, &target, index);
                app.close_doc(new_idx);
                app.notify(format!("Wstawiono {n} {}", crate::model::plural_pages(n)));
            }
        } else {
            app.open_bytes(&name, bytes);
        }
    });
}

#[no_mangle]
pub extern "C" fn pf_files_done() {
    render_now();
}

#[no_mangle]
pub extern "C" fn pf_tick() {
    with_app(|app| app.tick());
}

#[no_mangle]
pub extern "C" fn pf_surface(px: f64, py: f64, pw: f64, ph: f64) {
    surface_click(px, py, pw, ph);
}

#[no_mangle]
pub extern "C" fn pf_drop(
    from_ptr: *const u8,
    from_len: usize,
    ids_ptr: *const u8,
    ids_len: usize,
    to_ptr: *const u8,
    to_len: usize,
    index: usize,
) {
    let from = unsafe { read_str(from_ptr, from_len) };
    let ids_raw = unsafe { read_str(ids_ptr, ids_len) };
    let to = unsafe { read_str(to_ptr, to_len) };
    let ids: Vec<String> = ids_raw.split(',').filter(|s| !s.is_empty()).map(|s| s.to_string()).collect();
    with_app(|app| app.drop_pages(&from, &ids, &to, index));
}

#[no_mangle]
pub extern "C" fn pf_key(key_ptr: *const u8, key_len: usize, ctrl: u32, shift: u32, alt: u32) -> u32 {
    let key = unsafe { read_str(key_ptr, key_len) };
    if key_event(&key, ctrl != 0, shift != 0, alt != 0) {
        1
    } else {
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(cmds: &[&str]) {
        let mut app = App::new();
        for cmd in cmds {
            let handled = exec(&mut app, cmd);
            assert!(handled, "command not handled: {cmd}");
            let html = ui::render_root(&mut app);
            assert!(html.len() > 100, "empty render after {cmd}");
        }
    }

    #[test]
    fn open_and_undo() {
        run(&["sample:report", "undo", "redo"]);
    }

    #[test]
    fn every_menu_command() {
        run(&[
            "sample:contract", "sel:all", "copy", "paste", "dup", "del", "rot:cw", "rot:ccw", "extract", "move-start",
            "move-end", "insert-blank", "dlg:close", "mode:view", "zoom:in", "zoom:out", "zoom:fit", "zoom:100", "sidebar",
            "tool:comment", "tool:text", "find:open", "find:next", "find:prev", "find:close", "home", "sample:deck",
            "stats", "thumb:bigger", "thumb:smaller", "goto:next", "goto:prev", "goto:0", "tab:0", "menu:0", "menu:close",
            "select:0", "annot:highlight", "dlg:hf", "dlg:close", "dlg:wm", "dlg:close", "dlg:props",
            "dlg:close", "dlg:prefs", "dlg:close", "dlg:print", "dlg:close", "dlg:merge", "dlg:close", "dlg:url", "dlg:close",
            "dlg:help", "dlg:close", "dlg:shortcuts", "dlg:close", "dlg:about", "dlg:close", "close", "close-all",
        ]);
    }


    #[test]
    fn replay_undo() {
        run(&["sample:report", "dlg:hf", "dlg:close", "dlg:wm", "dlg:close", "dlg:newpdf", "dlg:close", "dlg:saveas", "dlg:close", "dlg:props", "dlg:close", "dlg:prefs", "dlg:close", "dlg:print", "dlg:close", "dlg:merge", "dlg:close", "dlg:url", "dlg:close", "dlg:help", "dlg:close", "dlg:shortcuts", "dlg:close", "dlg:about", "dlg:close", "insert-blank", "dlg:close", "tools", "tools", "mode:view", "tool:comment", "tool:text", "find:open", "sidebar", "sample:report", "undo"]);
    }

    #[test]
    fn saving_produces_a_pdf() {
        let mut app = App::new();
        exec(&mut app, "sample:deck");
        let result = app.build_active(None).expect("build");
        assert!(result.bytes.starts_with(b"%PDF-"));
        assert!(result.bytes.len() > 2000);
    }
}
