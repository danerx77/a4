//! Runtime document model – the Rust counterpart of `store.tsx` state.

use std::cell::Cell;
use std::collections::HashMap;

use pdfcore::document::Doc;
use pdfcore::spec::{HFSettings, PageItem, Watermark};

thread_local! {
    static COUNTER: Cell<u64> = const { Cell::new(1) };
}

pub fn uid(prefix: &str) -> String {
    let n = COUNTER.with(|c| {
        let v = c.get();
        c.set(v + 1);
        v
    });
    format!("{prefix}{n}")
}

#[derive(Clone, Debug, Default)]
pub struct DocMeta {
    pub title: String,
    pub author: String,
    pub subject: String,
    pub keywords: String,
}

#[derive(Clone, Debug)]
pub struct DocState {
    pub id: String,
    pub name: String,
    pub pages: Vec<PageItem>,
    pub hf: HFSettings,
    pub wm: Option<Watermark>,
    pub meta: DocMeta,
    pub dirty: bool,
}

impl DocState {
    pub fn new(name: &str) -> DocState {
        DocState {
            id: uid("d"),
            name: name.to_string(),
            pages: Vec::new(),
            hf: HFSettings::default(),
            wm: None,
            meta: DocMeta { title: pdfcore::stamp::strip_pdf_ext(name).to_string(), ..Default::default() },
            dirty: false,
        }
    }

    pub fn to_spec(&self) -> pdfcore::spec::DocSpec {
        let mut spec = pdfcore::spec::DocSpec::new(&self.name);
        spec.pages = self.pages.clone();
        spec.hf = self.hf.clone();
        spec.wm = self.wm.clone();
        spec.title = if self.meta.title.is_empty() {
            pdfcore::stamp::strip_pdf_ext(&self.name).to_string()
        } else {
            self.meta.title.clone()
        };
        spec.author = self.meta.author.clone();
        spec.subject = self.meta.subject.clone();
        spec.keywords = self.meta.keywords.clone();
        spec
    }
}

pub struct SourcePdf {
    pub id: String,
    pub name: String,
    pub doc: Doc,
    pub sizes: Vec<(f64, f64)>,
}

impl SourcePdf {
    pub fn new(name: &str, doc: Doc) -> SourcePdf {
        let sizes = doc.pages().iter().map(|p| (p.w, p.h)).collect();
        SourcePdf { id: uid("src"), name: name.to_string(), doc, sizes }
    }
}

/// Visual size of a page (extra rotation swaps the sides) – `pageDims` in `lib/pdf.ts`.
pub fn page_dims(page: &PageItem) -> (f64, f64) {
    let r = page.rotation.rem_euclid(360);
    if r == 90 || r == 270 {
        (page.h, page.w)
    } else {
        (page.w, page.h)
    }
}

pub fn find_source<'a>(sources: &'a [SourcePdf], id: &str) -> Option<&'a SourcePdf> {
    sources.iter().find(|s| s.id == id)
}

pub fn sources_map(sources: &[SourcePdf]) -> HashMap<String, Doc> {
    sources.iter().map(|s| (s.id.clone(), s.doc.clone())).collect()
}

pub fn plural_pages(n: usize) -> &'static str {
    if n == 1 {
        return "strona";
    }
    let d = n % 10;
    let t = n % 100;
    if (2..=4).contains(&d) && !(12..=14).contains(&t) {
        "strony"
    } else {
        "stron"
    }
}

/// Zakresy stron jak w oknach druku: `1-3, 5, 8-` (1-based) → indeksy 0-based.
pub fn parse_range(text: &str, total: usize) -> Vec<usize> {
    let mut out: Vec<usize> = Vec::new();
    let normalised = text.replace('\u{2013}', "-").replace('\u{2014}', "-");
    for part in normalised.split([',', ';']) {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        if let Some((a, b)) = part.split_once('-') {
            let start = a.trim().parse::<usize>().unwrap_or(1).max(1);
            let end = b.trim().parse::<usize>().unwrap_or(total).max(start);
            for n in start..=end.min(total) {
                out.push(n - 1);
            }
        } else if let Ok(n) = part.parse::<usize>() {
            if n >= 1 && n <= total {
                out.push(n - 1);
            }
        }
    }
    out.sort_unstable();
    out.dedup();
    out
}
