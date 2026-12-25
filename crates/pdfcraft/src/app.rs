//! Application state and command dispatch (the "store" of the TypeScript app).

use std::collections::HashMap;

use pdfcore::build::{build_pdf, BuildResult, EncryptSpec};
use pdfcore::document::{Doc, PdfError};
use pdfcore::render::{page_text_pieces, render_svg, Renderer, TextPiece};
use pdfcore::samples::{make_sample, SampleKind};
use pdfcore::spec::{
    Annot, AnnotKind, DateFormat, FieldType, FormFieldDef, HFPageRule, LinkEdit, NumStyle, PageItem, Subset, TextAlign, TextEdit,
    TextScript, Watermark,
};

use crate::js;
use crate::model::{find_source, page_dims, sources_map, uid, DocMeta, DocState, SourcePdf};

pub const A4_W: f64 = 595.0;
pub const A4_H: f64 = 842.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Organize,
    View,
}

#[derive(Clone, Debug)]
pub struct NewPdfDraft {
    pub name: String,
    pub size: String,
    pub orientation: String,
    pub pages: f64,
}

impl Default for NewPdfDraft {
    fn default() -> Self {
        NewPdfDraft { name: "Nowy dokument.pdf".into(), size: "a4".into(), orientation: "portrait".into(), pages: 1.0 }
    }
}

#[derive(Clone, Debug)]
pub struct SaveDraft {
    pub name: String,
    pub secure: bool,
    pub user_pw: String,
    pub owner_pw: String,
    pub aes: bool,
    pub bits: String,
    pub allow_print: bool,
    pub allow_copy: bool,
    pub allow_modify: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Dialog {
    HeaderFooter,
    Watermark,
    NewPdf,
    SaveAs,
    Properties,
    Preferences,
    Help,
    Shortcuts,
    Print,
    Merge,
    Url,
    About,
    InsertPages,
    OpenPassword,
    Numbering,
}

#[derive(Clone, Debug, Default)]
pub struct Prefs {
    pub thumb: f64,
    pub theme: String,
    pub default_view: String,
}

/// Ustawienia okna drukowania (`PrintSettings` w `27/src/components/PrintDialog.tsx`).
#[derive(Clone, Debug)]
pub struct PrintPrefs {
    pub printer: String,
    /// all | current | selected | range
    pub scope: String,
    pub range: String,
    pub copies: f64,
    pub collate: bool,
    pub reverse: bool,
    /// simplex | duplex
    pub sides: String,
    /// auto | a4 | letter | legal
    pub paper: String,
    /// auto | portrait | landscape
    pub orient: String,
    /// fit | actual | shrink
    pub fit: String,
    /// skala wydruku w % (gdy `fit` = custom)
    pub scale: f64,
    pub color: String,
    /// print | all | document
    pub markup: String,
}

impl Default for PrintPrefs {
    fn default() -> Self {
        PrintPrefs {
            printer: String::new(),
            scope: "all".into(),
            range: String::new(),
            copies: 1.0,
            collate: true,
            reverse: false,
            sides: "simplex".into(),
            paper: "auto".into(),
            orient: "auto".into(),
            fit: "fit".into(),
            scale: 100.0,
            color: "color".into(),
            markup: "print".into(),
        }
    }
}

/// Szkic okna „Numeracja stron” (`HFPagesDialog.tsx`).
#[derive(Clone, Debug)]
pub struct NumDraft {
    pub fmt: String,
    pub style: String,
    pub start: f64,
    pub size: f64,
    pub color: String,
    pub bold: bool,
    /// footer-c | footer-r | footer-l | header-c | header-r | header-l
    pub zone: String,
    /// all | selected | range
    pub scope: String,
    pub range: String,
}

impl Default for NumDraft {
    fn default() -> Self {
        NumDraft {
            fmt: "<<1>>".into(),
            style: "arabic".into(),
            start: 1.0,
            size: 10.0,
            color: "#000000".into(),
            bold: false,
            zone: "footer-c".into(),
            scope: "all".into(),
            range: String::new(),
        }
    }
}

#[derive(Clone, Debug)]
pub struct Toast {
    pub msg: String,
    pub until: i64,
}

pub struct App {
    pub docs: Vec<DocState>,
    pub active: usize,
    pub second: Option<usize>,
    pub focus: u8,
    pub mode: Mode,
    pub selection: HashMap<String, Vec<String>>,
    pub page: usize,
    pub zoom: f64,
    pub thumb: f64,
    pub home: bool,
    pub menu: Option<usize>,
    pub tools_open: bool,
    pub tab_menu: bool,
    pub more_menu: bool,
    pub insert_at: Option<usize>,
    pub print: PrintPrefs,
    pub num: NumDraft,
    pub num_sel: Vec<bool>,
    pub palette: bool,
    pub palette_q: String,
    pub dialog: Option<Dialog>,
    pub new_pdf: NewPdfDraft,
    pub save: SaveDraft,
    pub wm_draft: Option<Watermark>,
    pub annot_tool: AnnotKind,
    pub annot_active: bool,
    pub annot_color: String,
    pub selected_annot: Option<String>,
    pub text_tool: bool,
    pub comment_tool: bool,
    pub sidebar: bool,
    pub find_open: bool,
    pub find_query: String,
    pub find_hits: Vec<(usize, usize)>,
    pub find_index: usize,
    pub sources: Vec<SourcePdf>,
    pub svg_cache: HashMap<String, String>,
    pub text_cache: HashMap<String, Vec<TextPiece>>,
    pub undo: Vec<Snapshot>,
    pub redo: Vec<Snapshot>,
    pub undo_label: String,
    pub redo_label: String,
    pub toast: Option<Toast>,
    pub busy: Option<String>,
    pub recent: Vec<(String, usize)>,
    pub prefs: Prefs,
    pub vw: f64,
    pub vh: f64,
    pub drag: Option<(String, Vec<String>)>,
    pub clipboard: Vec<PageItem>,
    pub pending_files: Vec<(String, Vec<u8>)>,
    pub pending_open_password: Option<(String, Vec<u8>)>,
    pub password_prompt: String,
    pub confirmed_close: Option<usize>,
    pub url_draft: String,
    pub merge_selected: Vec<bool>,
    pub merge_name: String,
    pub insert_count: f64,
    pub print_pages: String,
    pub page_ruler: bool,
}

#[derive(Clone)]
pub struct Snapshot {
    pub docs: Vec<DocState>,
    pub page: usize,
    pub label: String,
}

fn now() -> i64 {
    #[cfg(target_arch = "wasm32")]
    {
        // Date.now() is not reachable without an import; the browser glue keeps
        // `document.title` in sync and provides the clock through this static.
        crate::clock()
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0)
    }
}

impl Default for App {
    fn default() -> Self {
        Self::new()
    }
}

impl App {
    pub fn new() -> App {
        App {
            docs: Vec::new(),
            active: 0,
            second: None,
            focus: 0,
            mode: Mode::Organize,
            selection: HashMap::new(),
            page: 0,
            zoom: 1.0,
            thumb: 168.0,
            home: true,
            menu: None,
            tools_open: false,
            tab_menu: false,
            more_menu: false,
            insert_at: None,
            print: PrintPrefs::default(),
            num: NumDraft::default(),
            num_sel: Vec::new(),
            palette: false,
            palette_q: String::new(),
            dialog: None,
            new_pdf: NewPdfDraft::default(),
            save: SaveDraft {
                name: String::new(),
                secure: false,
                user_pw: String::new(),
                owner_pw: String::new(),
                aes: true,
                bits: "128".into(),
                allow_print: true,
                allow_copy: true,
                allow_modify: true,
            },
            wm_draft: None,
            annot_tool: AnnotKind::Highlight,
            annot_active: false,
            annot_color: "#f5c400".into(),
            selected_annot: None,
            text_tool: false,
            comment_tool: false,
            sidebar: false,
            find_open: false,
            find_query: String::new(),
            find_hits: Vec::new(),
            find_index: 0,
            sources: Vec::new(),
            svg_cache: HashMap::new(),
            text_cache: HashMap::new(),
            undo: Vec::new(),
            redo: Vec::new(),
            undo_label: String::new(),
            redo_label: String::new(),
            toast: None,
            busy: None,
            recent: Vec::new(),
            prefs: Prefs { thumb: 168.0, theme: "light".into(), default_view: "organize".into() },
            vw: 1280.0,
            vh: 800.0,
            drag: None,
            clipboard: Vec::new(),
            pending_files: Vec::new(),
            pending_open_password: None,
            password_prompt: String::new(),
            confirmed_close: None,
            url_draft: String::new(),
            merge_selected: Vec::new(),
            merge_name: "Połączony dokument.pdf".into(),
            insert_count: 1.0,
            print_pages: "all".into(),
            page_ruler: false,
        }
    }

    // ---------------------------------------------------------------- helpers

    /// Strony do wydruku według ustawień okna drukowania (indeksy 0-based, w kolejności drukowania).
    pub fn print_indices(&self) -> Vec<usize> {
        let total = self.active_doc().map(|d| d.pages.len()).unwrap_or(0);
        let mut v: Vec<usize> = match self.print.scope.as_str() {
            "current" => {
                if total == 0 {
                    Vec::new()
                } else {
                    vec![self.page.min(total - 1)]
                }
            }
            "selected" => match self.active_doc() {
                Some(doc) => {
                    let sel = self.selection_of(&doc.id);
                    doc.pages
                        .iter()
                        .enumerate()
                        .filter(|(_, p)| sel.iter().any(|s| s == &p.id))
                        .map(|(i, _)| i)
                        .collect()
                }
                None => Vec::new(),
            },
            "range" => crate::model::parse_range(&self.print.range, total),
            _ => (0..total).collect(),
        };
        if v.is_empty() {
            v = (0..total).collect();
        }
        if self.print.reverse {
            v.reverse();
        }
        v
    }

    pub fn active_doc(&self) -> Option<&DocState> {
        self.docs.get(self.active)
    }

    pub fn active_doc_mut(&mut self) -> Option<&mut DocState> {
        let idx = self.active;
        self.docs.get_mut(idx)
    }

    pub fn has_doc(&self) -> bool {
        !self.docs.is_empty()
    }

    pub fn active_id(&self) -> String {
        self.active_doc().map(|d| d.id.clone()).unwrap_or_default()
    }

    pub fn selection_of(&self, doc_id: &str) -> Vec<String> {
        self.selection.get(doc_id).cloned().unwrap_or_default()
    }

    pub fn set_selection(&mut self, doc_id: &str, ids: Vec<String>) {
        self.selection.insert(doc_id.to_string(), ids);
    }

    pub fn current_view(&self) -> (f64, f64) {
        let Some(doc) = self.active_doc() else { return (A4_W, A4_H) };
        let Some(page) = doc.pages.get(self.page) else { return (A4_W, A4_H) };
        page_dims(page)
    }

    pub fn notify(&mut self, msg: impl Into<String>) {
        self.toast = Some(Toast { msg: msg.into(), until: now() + 6 });
        js::start_toast_timer(6000);
    }

    pub fn tick(&mut self) {
        if let Some(toast) = &self.toast {
            if now() >= toast.until {
                self.toast = None;
            }
        }
    }

    fn snapshot(&mut self, label: &str) {
        self.undo.push(Snapshot { docs: self.docs.clone(), page: self.page, label: label.to_string() });
        if self.undo.len() > 40 {
            self.undo.remove(0);
        }
        self.redo.clear();
        self.undo_label = label.to_string();
        self.redo_label.clear();
    }

    /// Public snapshot hook used by the command layer.
    pub fn checkpoint(&mut self, label: &str) {
        self.snapshot(label);
    }

    pub fn undo(&mut self) {
        let Some(snap) = self.undo.pop() else { return };
        self.redo.push(Snapshot { docs: self.docs.clone(), page: self.page, label: snap.label.clone() });
        self.redo_label = snap.label.clone();
        self.docs = snap.docs;
        self.settle_after_restore(snap.page);
        self.undo_label = self.undo.last().map(|s| s.label.clone()).unwrap_or_default();
        self.notify(format!("Cofnięto: {}", snap.label));
    }

    pub fn redo(&mut self) {
        let Some(snap) = self.redo.pop() else { return };
        self.undo.push(Snapshot { docs: self.docs.clone(), page: self.page, label: snap.label.clone() });
        self.undo_label = snap.label.clone();
        self.docs = snap.docs;
        self.settle_after_restore(snap.page);
        self.redo_label = self.redo.last().map(|s| s.label.clone()).unwrap_or_default();
        self.notify(format!("Ponowiono: {}", snap.label));
    }

    /// Keeps `active`/`page`/`home` consistent with the restored document list.
    fn settle_after_restore(&mut self, page: usize) {
        if self.docs.is_empty() {
            self.active = 0;
            self.page = 0;
            self.home = true;
            self.second = None;
            self.selection.clear();
            return;
        }
        self.active = self.active.min(self.docs.len() - 1);
        let pages = self.docs[self.active].pages.len();
        self.page = page.min(pages.saturating_sub(1));
        self.home = false;
        self.second = None;
        for ids in self.selection.values_mut() {
            ids.retain(|id| self.docs.iter().any(|d| d.pages.iter().any(|p| &p.id == id)));
        }
    }

    pub fn mark_dirty(&mut self) {
        if let Some(doc) = self.active_doc_mut() {
            doc.dirty = true;
        }
    }

    // ------------------------------------------------------------- documents

    pub fn next_doc_name(&self, base: &str) -> String {
        let mut name = base.to_string();
        let mut n = 2;
        while self.docx_name_exists(&name) {
            let stem = pdfcore::stamp::strip_pdf_ext(base);
            name = format!("{stem} ({n}).pdf");
            n += 1;
        }
        name
    }

    fn docx_name_exists(&self, name: &str) -> bool {
        self.docs.iter().any(|d| d.name == name)
    }

    pub fn open_bytes(&mut self, name: &str, bytes: Vec<u8>) {
        match Doc::parse(&bytes, None) {
            Ok(doc) => self.add_source_doc(name, doc),
            Err(PdfError::Password) => {
                self.pending_open_password = Some((name.to_string(), bytes));
                self.password_prompt.clear();
                self.dialog = Some(Dialog::OpenPassword);
            }
            Err(err) => {
                self.notify(format!("Nie udało się otworzyć „{name}”: {err}"));
            }
        }
    }

    pub fn open_bytes_with_password(&mut self, name: &str, bytes: Vec<u8>, password: &str) {
        match Doc::parse(&bytes, Some(password)) {
            Ok(doc) => self.add_source_doc(name, doc),
            Err(err) => {
                self.dialog = Some(Dialog::OpenPassword);
                self.notify(format!("Nieprawidłowe hasło: {err}"));
            }
        }
    }

    pub fn add_source_doc(&mut self, name: &str, doc: Doc) {
        let sizes = doc.pages().iter().map(|p| (p.w, p.h)).collect::<Vec<_>>();
        if sizes.is_empty() {
            self.notify("Ten plik nie zawiera żadnych stron.");
            return;
        }
        self.snapshot("otwarcie pliku");
        let source = SourcePdf { id: uid("src"), name: name.to_string(), doc, sizes };
        let pages: Vec<PageItem> = source
            .sizes
            .iter()
            .enumerate()
            .map(|(i, (w, h))| PageItem::from_source(&uid("p"), &source.id, i, *w, *h))
            .collect();
        let mut state = DocState::new(name);
        state.pages = pages;
        state.meta = DocMeta { title: pdfcore::stamp::strip_pdf_ext(name).to_string(), ..Default::default() };
        self.sources.push(source);
        self.docs.push(state);
        self.active = self.docs.len() - 1;
        self.second = None;
        self.home = false;
        self.page = 0;
        self.mode = Mode::Organize;
        self.push_recent(name);
        self.notify(format!("Otwarto „{name}”"));
    }

    pub fn open_sample(&mut self, kind_id: &str) {
        if let Some(kind) = SampleKind::from_id(kind_id) {
            let (name, bytes) = make_sample(kind, now());
            self.open_bytes(&name, bytes);
        }
    }

    pub fn new_blank(&mut self) {
        let (w, h) = match self.new_pdf.size.as_str() {
            "a3" => (842.0, 1191.0),
            "a5" => (420.0, 595.0),
            "letter" => (612.0, 792.0),
            "legal" => (612.0, 1008.0),
            _ => (A4_W, A4_H),
        };
        let (w, h) = if self.new_pdf.orientation == "landscape" { (h, w) } else { (w, h) };
        let count = self.new_pdf.pages.clamp(1.0, 500.0) as usize;
        let name = if self.new_pdf.name.trim().is_empty() { "Nowy dokument.pdf".to_string() } else { self.new_pdf.name.clone() };
        let name = if name.to_ascii_lowercase().ends_with(".pdf") { name } else { format!("{name}.pdf") };
        self.snapshot("nowy dokument");
        let mut doc = DocState::new(&name);
        doc.dirty = true;
        doc.pages = (0..count).map(|_| PageItem::blank(&uid("p"), w, h)).collect();
        self.docs.push(doc);
        self.active = self.docs.len() - 1;
        self.home = false;
        self.page = 0;
        self.mode = Mode::Organize;
        self.dialog = None;
    }

    pub fn close_doc(&mut self, idx: usize) {
        if idx >= self.docs.len() {
            return;
        }
        if self.docs[idx].dirty && self.confirmed_close != Some(idx) {
            self.confirmed_close = Some(idx);
            if !js::confirm(&format!("„{}” ma niezapisane zmiany. Zamknąć bez zapisu?", self.docs[idx].name)) {
                self.confirmed_close = None;
                return;
            }
        }
        self.confirmed_close = None;
        self.selection.remove(&self.docs[idx].id);
        self.docs.remove(idx);
        if self.docs.is_empty() {
            self.active = 0;
            self.home = true;
            self.page = 0;
        } else if self.active >= self.docs.len() {
            self.active = self.docs.len() - 1;
        }
        self.second = None;
    }

    pub fn close_all(&mut self) {
        if self.docs.iter().any(|d| d.dirty) && !js::confirm("Zamknąć wszystkie dokumenty bez zapisu?") {
            return;
        }
        self.docs.clear();
        self.selection.clear();
        self.home = true;
        self.active = 0;
        self.sources.clear();
    }

    pub fn show_doc(&mut self, idx: usize) {
        if idx < self.docs.len() {
            self.active = idx;
            self.home = false;
            self.page = 0;
        }
    }

    // --------------------------------------------------------------- history

    pub fn push_recent(&mut self, name: &str) {
        self.recent.retain(|(n, _)| n != name);
        let count = self.docs.last().map(|d| d.pages.len()).unwrap_or(0);
        self.recent.insert(0, (name.to_string(), count));
        self.recent.truncate(8);
        let stored: Vec<String> = self.recent.iter().map(|(n, c)| format!("{n}\u{1}{c}")).collect();
        js::storage_set("pdfforge.recent", &stored.join("\u{2}"));
    }

    pub fn load_recent(&mut self, raw: &str) {
        self.recent.clear();
        for entry in raw.split('\u{2}') {
            if entry.is_empty() {
                continue;
            }
            let mut parts = entry.split('\u{1}');
            let name = parts.next().unwrap_or("").to_string();
            let count = parts.next().and_then(|c| c.parse().ok()).unwrap_or(0);
            if !name.is_empty() {
                self.recent.push((name, count));
            }
        }
    }

    pub fn save_prefs(&self) {
        js::storage_set(
            "pdfforge.prefs",
            &format!("{}|{}|{}", self.prefs.thumb, self.prefs.theme, self.prefs.default_view),
        );
    }

    pub fn load_prefs(&mut self, raw: &str) {
        let parts: Vec<&str> = raw.split('|').collect();
        if let Some(thumb) = parts.first().and_then(|v| v.parse::<f64>().ok()) {
            self.prefs.thumb = thumb.clamp(90.0, 460.0);
            self.thumb = self.prefs.thumb;
        }
        if let Some(theme) = parts.get(1) {
            self.prefs.theme = theme.to_string();
        }
        if let Some(view) = parts.get(2) {
            self.prefs.default_view = view.to_string();
        }
    }

    // ---------------------------------------------------------- page editing

    pub fn selected_pages(&self) -> Vec<PageItem> {
        let doc_id = self.active_id();
        let ids = self.selection_of(&doc_id);
        let Some(doc) = self.active_doc() else { return Vec::new() };
        doc.pages.iter().filter(|p| ids.contains(&p.id)).cloned().collect()
    }

    pub fn rotate_selection(&mut self, delta: i64) {
        let doc_id = self.active_id();
        let ids = self.selection_of(&doc_id);
        if ids.is_empty() {
            return;
        }
        self.snapshot(if delta > 0 { "obrót w prawo" } else { "obrót w lewo" });
        if let Some(doc) = self.active_doc_mut() {
            for page in doc.pages.iter_mut() {
                if ids.contains(&page.id) {
                    page.rotation = (page.rotation + delta).rem_euclid(360);
                }
            }
            doc.dirty = true;
        }
    }

    pub fn rotate_page(&mut self, page_id: &str, delta: i64) {
        self.snapshot("obrót strony");
        if let Some(doc) = self.active_doc_mut() {
            for page in doc.pages.iter_mut() {
                if page.id == page_id {
                    page.rotation = (page.rotation + delta).rem_euclid(360);
                }
            }
            doc.dirty = true;
        }
    }

    pub fn delete_selection(&mut self) {
        let doc_id = self.active_id();
        let ids = self.selection_of(&doc_id);
        if ids.is_empty() {
            return;
        }
        self.snapshot("usunięcie stron");
        if let Some(doc) = self.active_doc_mut() {
            let before = doc.pages.len();
            doc.pages.retain(|p| !ids.contains(&p.id));
            if doc.pages.is_empty() {
                let w = A4_W;
                let h = A4_H;
                doc.pages.push(PageItem::blank(&uid("p"), w, h));
            }
            doc.dirty = true;
            let removed = before - ids.len().min(before);
            let _ = removed;
        }
        self.set_selection(&doc_id, Vec::new());
        self.page = self.page.min(self.active_doc().map(|d| d.pages.len().saturating_sub(1)).unwrap_or(0));
    }

    pub fn duplicate_selection(&mut self) {
        let doc_id = self.active_id();
        let ids = self.selection_of(&doc_id);
        if ids.is_empty() {
            return;
        }
        self.snapshot("duplikowanie stron");
        let mut inserted = Vec::new();
        if let Some(doc) = self.active_doc_mut() {
            let mut out: Vec<PageItem> = Vec::with_capacity(doc.pages.len() + ids.len());
            for page in doc.pages.iter() {
                out.push(page.clone());
                if ids.contains(&page.id) {
                    let mut copy = page.clone();
                    copy.id = uid("p");
                    inserted.push(copy.id.clone());
                    out.push(copy);
                }
            }
            doc.pages = out;
            doc.dirty = true;
        }
        self.set_selection(&doc_id, inserted);
    }

    pub fn insert_blank_pages(&mut self) {
        let doc_id = self.active_id();
        let Some(doc) = self.active_doc() else { return };
        let (w, h) = doc.pages.get(self.page).map(|p| (p.w, p.h)).unwrap_or((A4_W, A4_H));
        let ids = self.selection_of(&doc_id);
        let at = if ids.is_empty() {
            (self.page + 1).min(doc.pages.len())
        } else {
            let last = doc.pages.iter().position(|p| ids.contains(&p.id)).unwrap_or(self.page);
            last + 1
        };
        self.snapshot("wstawienie pustej strony");
        let count = self.insert_count.clamp(1.0, 100.0) as usize;
        let mut new_ids = Vec::new();
        if let Some(doc) = self.active_doc_mut() {
            for k in 0..count {
                let page = PageItem::blank(&uid("p"), w, h);
                new_ids.push(page.id.clone());
                doc.pages.insert((at + k).min(doc.pages.len()), page);
            }
            doc.dirty = true;
        }
        self.set_selection(&doc_id, new_ids);
    }

    pub fn extract_selection(&mut self) {
        let doc_id = self.active_id();
        let pages = self.selected_pages();
        if pages.is_empty() {
            return;
        }
        let src_name = self.active_doc().map(|d| d.name.clone()).unwrap_or_default();
        let name = self.next_doc_name(&format!("{} (wyciąg).pdf", pdfcore::stamp::strip_pdf_ext(&src_name)));
        self.snapshot("wyciągnięcie stron");
        let mut doc = DocState::new(&name);
        doc.dirty = true;
        doc.pages = pages.iter().map(|p| {
            let mut copy = p.clone();
            copy.id = uid("p");
            copy
        }).collect();
        self.docs.push(doc);
        self.active = self.docs.len() - 1;
        self.set_selection(&doc_id, Vec::new());
        self.page = 0;
        self.notify("Utworzono nowy plik z zaznaczonymi stronami");
    }

    pub fn move_selection_to(&mut self, edge: &str) {
        let doc_id = self.active_id();
        let ids = self.selection_of(&doc_id);
        if ids.is_empty() {
            return;
        }
        self.snapshot(if edge == "start" { "przeniesienie na początek" } else { "przeniesienie na koniec" });
        if let Some(doc) = self.active_doc_mut() {
            let mut moved: Vec<PageItem> = Vec::new();
            let mut rest: Vec<PageItem> = Vec::new();
            for page in doc.pages.drain(..) {
                if ids.contains(&page.id) {
                    moved.push(page);
                } else {
                    rest.push(page);
                }
            }
            if edge == "start" {
                moved.extend(rest);
                doc.pages = moved;
            } else {
                rest.extend(moved);
                doc.pages = rest;
            }
            doc.dirty = true;
        }
    }

    /// Called when a page card is dropped on another card.
    pub fn drop_pages(&mut self, from_doc: &str, ids: &[String], to_doc: &str, index: usize) {
        let copy = from_doc != to_doc;
        self.snapshot(if copy { "kopiowanie stron" } else { "zmiana kolejności" });
        let mut moving: Vec<PageItem> = Vec::new();
        if let Some(src_idx) = self.docs.iter().position(|d| d.id == from_doc) {
            let src = &mut self.docs[src_idx];
            if copy {
                moving = src.pages.iter().filter(|p| ids.contains(&p.id)).cloned().collect();
                for page in moving.iter_mut() {
                    page.id = uid("p");
                }
            } else {
                moving = src.pages.iter().filter(|p| ids.contains(&p.id)).cloned().collect();
                src.pages.retain(|p| !ids.contains(&p.id));
            }
        }
        if let Some(dst_idx) = self.docs.iter().position(|d| d.id == to_doc) {
            let dst = &mut self.docs[dst_idx];
            let mut at = index.min(dst.pages.len());
            for page in moving.into_iter().rev() {
                dst.pages.insert(at.min(dst.pages.len()), page.clone());
                at = at.min(dst.pages.len());
            }
            dst.dirty = true;
            self.set_selection(to_doc, Vec::new());
        }
    }

    // ------------------------------------------------------------ annotations

    pub fn add_annot(&mut self, x: f64, y: f64, w: f64, h: f64) {
        if !self.annot_active || !self.has_doc() {
            return;
        }
        let kind = self.annot_tool;
        let color = if kind == AnnotKind::Note { "#f5c400".to_string() } else { self.annot_color.clone() };
        let page_idx = self.page;
        self.snapshot("dodanie komentarza");
        let id = uid("a");
        let mut annot = Annot::new(&id, kind, x, y, w.max(4.0), h.max(4.0), );
        annot.color = color;
        annot.ts = now();
        annot.author = "Ja".into();
        if let Some(doc) = self.active_doc_mut() {
            if let Some(page) = doc.pages.get_mut(page_idx) {
                if kind == AnnotKind::Highlight || kind == AnnotKind::Underline || kind == AnnotKind::Strike {
                    annot.quads = vec![(x, y, w.max(4.0), h.max(4.0))];
                }
                page.annots.push(annot);
                doc.dirty = true;
            }
        }
        self.selected_annot = Some(id);
        self.sidebar = true;
    }

    pub fn delete_annot(&mut self, annot_id: &str) {
        let page_idx = self.page;
        self.snapshot("usunięcie komentarza");
        if let Some(doc) = self.active_doc_mut() {
            if let Some(page) = doc.pages.get_mut(page_idx) {
                page.annots.retain(|a| a.id != annot_id);
                doc.dirty = true;
            }
        }
        if self.selected_annot.as_deref() == Some(annot_id) {
            self.selected_annot = None;
        }
    }

    pub fn add_text_box(&mut self, x: f64, y: f64) {
        let page_idx = self.page;
        self.snapshot("dodanie tekstu");
        let id = uid("t");
        if let Some(doc) = self.active_doc_mut() {
            if let Some(page) = doc.pages.get_mut(page_idx) {
                let mut text = TextEdit::new(&id, x, y, "Nowy tekst");
                text.color = "#111111".into();
                page.texts.push(text);
                doc.dirty = true;
            }
        }
        self.text_tool = true;
        self.notify("Dodano pole tekstowe – edytuj je w panelu obok");
    }

    pub fn add_annot_comment(&mut self, annot_id: &str, comment: &str) {
        let page_idx = self.page;
        if let Some(doc) = self.active_doc_mut() {
            if let Some(page) = doc.pages.get_mut(page_idx) {
                for annot in page.annots.iter_mut() {
                    if annot.id == annot_id {
                        annot.text = comment.to_string();
                    }
                }
                doc.dirty = true;
            }
        }
    }

    // ------------------------------------------------------------------- find

    pub fn page_pieces(&mut self, page_index: usize) -> Vec<TextPiece> {
        let Some(doc) = self.active_doc() else { return Vec::new() };
        let Some(page) = doc.pages.get(page_index) else { return Vec::new() };
        let Some(src_id) = page.src.clone() else { return Vec::new() };
        let key = format!("{src_id}:{}", page.index);
        if let Some(cached) = self.text_cache.get(&key) {
            return cached.clone();
        }
        let Some(source) = find_source(&self.sources, &src_id) else { return Vec::new() };
        let display = Renderer::new(&source.doc).render_page(page.index);
        let pieces = page_text_pieces(&display);
        self.text_cache.insert(key, pieces.clone());
        pieces
    }

    pub fn run_find(&mut self, query: &str) {
        self.find_query = query.to_string();
        self.find_hits.clear();
        self.find_index = 0;
        let q = query.trim().to_lowercase();
        if q.is_empty() || !self.has_doc() {
            return;
        }
        let pages = self.active_doc().map(|d| d.pages.len()).unwrap_or(0);
        for idx in 0..pages {
            let pieces = self.page_pieces(idx);
            for (k, piece) in pieces.iter().enumerate() {
                if piece.text.to_lowercase().contains(&q) {
                    self.find_hits.push((idx, k));
                }
            }
        }
        if let Some((page, _)) = self.find_hits.first() {
            self.page = *page;
        }
    }

    pub fn find_step(&mut self, delta: i64) {
        if self.find_hits.is_empty() {
            return;
        }
        let len = self.find_hits.len() as i64;
        self.find_index = ((self.find_index as i64 + delta).rem_euclid(len)) as usize;
        if let Some((page, _)) = self.find_hits.get(self.find_index) {
            self.page = *page;
            self.mode = Mode::View;
        }
    }

    // ------------------------------------------------------------------- save

    pub fn build_active(&mut self, encrypt: Option<EncryptSpec>) -> Option<BuildResult> {
        let Some(doc) = self.active_doc() else { return None };
        let spec = doc.to_spec();
        let sources = sources_map(&self.sources);
        match build_pdf(&spec, &sources, encrypt.as_ref(), now()) {
            Ok(result) => Some(result),
            Err(err) => {
                self.notify(err);
                None
            }
        }
    }

    pub fn save_active(&mut self, as_name: Option<String>, encrypt: Option<EncryptSpec>) {
        let Some(doc) = self.active_doc() else { return };
        let name = as_name.unwrap_or_else(|| doc.name.clone());
        let name = if name.to_ascii_lowercase().ends_with(".pdf") { name } else { format!("{name}.pdf") };
        let Some(result) = self.build_active(encrypt) else { return };
        js::download(&name, &result.bytes);
        let active = self.active;
        if let Some(doc) = self.docs.get_mut(active) {
            doc.name = name.clone();
            doc.dirty = false;
        }
        self.push_recent(&name);
        let mut msg = format!("Zapisano „{name}” ({} KB)", (result.bytes.len() as f64 / 1024.0).round() as i64);
        if !result.warnings.is_empty() {
            msg.push_str(&format!(" · ostrzeżenia: {}", result.warnings.len()));
        }
        self.dialog = None;
        self.notify(msg);
    }

    pub fn svg_for(&mut self, src_id: &str, page_index: usize) -> Option<String> {
        let key = format!("{src_id}:{page_index}");
        if let Some(cached) = self.svg_cache.get(&key) {
            return Some(cached.clone());
        }
        let doc = {
            let source = find_source(&self.sources, src_id)?;
            source.doc.clone()
        };
        let svg = render_svg(&doc, page_index);
        js::register_svg(&key, &svg);
        self.svg_cache.insert(key, svg.clone());
        Some(svg)
    }

    pub fn page_svg_key(&self, page: &PageItem) -> Option<String> {
        page.src.as_ref().map(|src| format!("{src}:{}", page.index))
    }

    pub fn visual_scale(&self) -> f64 {
        self.zoom.max(0.1)
    }

    pub fn fit_zoom(&self) -> f64 {
        let (w, _) = self.current_view();
        let available = (self.vw - 120.0).max(240.0);
        (available / w).clamp(0.1, 6.0)
    }
}

// keep the imports referenced even when some features are still being ported
#[allow(dead_code)]
fn _unused(_: (DateFormat, NumStyle, Subset, HFPageRule, FieldType, FormFieldDef, LinkEdit, TextAlign, TextScript, Annot, SampleKind)) {}
