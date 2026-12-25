//! Document container: tolerant parser (xref table, xref stream or plain
//! object scan), object streams, page tree and object graph helpers.

use std::collections::BTreeMap;

use crate::crypto;
use crate::filters::decode_stream;
use crate::lexer::{Lexer, ObjParser, Token};
use crate::object::{Dict, Obj, ObjRef, Rect, Stream};

#[derive(Debug, Clone)]
pub enum PdfError {
    NotPdf,
    Encrypted,
    Password,
    Broken(String),
}

impl std::fmt::Display for PdfError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            PdfError::NotPdf => write!(f, "to nie jest plik PDF"),
            PdfError::Encrypted => write!(f, "plik PDF jest zabezpieczony hasłem"),
            PdfError::Password => write!(f, "nieprawidłowe hasło"),
            PdfError::Broken(s) => write!(f, "uszkodzony plik PDF: {s}"),
        }
    }
}

#[derive(Clone, Debug)]
pub struct PageInfo {
    pub id: ObjRef,
    /// visual size in points (after /Rotate)
    pub w: f64,
    pub h: f64,
    /// intrinsic rotation (0/90/180/270)
    pub rotate: i64,
}

#[derive(Clone)]
pub struct Doc {
    pub objects: BTreeMap<u32, Obj>,
    pub trailer: Dict,
    pub next_obj: u32,
    pub encrypted: bool,
    /// bytes of the original file, when the document came from a file
    pub source_len: usize,
}

impl Doc {
    pub fn new() -> Doc {
        let mut doc = Doc {
            objects: BTreeMap::new(),
            trailer: Dict::new(),
            next_obj: 1,
            encrypted: false,
            source_len: 0,
        };
        let root = doc.add(Obj::Dict(Dict::new().with("Type", "Catalog").with("Pages", Obj::Dict(Dict::new().with("Type", "Pages").with("Kids", Obj::Array(vec![])).with("Count", 0i64)))));
        doc.trailer.set("Root", root);
        doc
    }

    pub fn add(&mut self, obj: Obj) -> ObjRef {
        let num = self.next_obj;
        self.next_obj += 1;
        self.objects.insert(num, obj);
        ObjRef::new(num, 0)
    }

    // ---------------------------------------------------------------- reading

    pub fn resolve<'a>(&'a self, obj: &'a Obj) -> &'a Obj {
        let mut current = obj;
        let mut guard = 0;
        while let Obj::Ref(r) = current {
            guard += 1;
            if guard > 32 {
                return &Obj::Null;
            }
            match self.objects.get(&r.num) {
                Some(next) => current = next,
                None => return &Obj::Null,
            }
        }
        current
    }

    pub fn resolve_owned(&self, obj: &Obj) -> Obj {
        self.resolve(obj).clone()
    }

    pub fn dict_of<'a>(&'a self, obj: &'a Obj) -> Option<&'a Dict> {
        self.resolve(obj).as_dict()
    }

    pub fn root(&self) -> Option<&Dict> {
        let r = self.trailer.get("Root")?;
        self.dict_of(r)
    }

    pub fn info(&self) -> Option<&Dict> {
        let i = self.trailer.get("Info")?;
        self.dict_of(i)
    }

    pub fn get<'a>(&'a self, r: ObjRef) -> Option<&'a Obj> {
        self.objects.get(&r.num)
    }

    /// Stream bytes with all filters applied.
    pub fn stream_data(&self, obj: &Obj) -> Vec<u8> {
        let stream = match self.resolve(obj).as_stream() {
            Some(s) => s,
            None => return Vec::new(),
        };
        decode_stream(&stream.data, &stream.dict)
    }

    pub fn page_count(&self) -> usize {
        self.pages().len()
    }

    pub fn pages(&self) -> Vec<PageInfo> {
        let mut out = Vec::new();
        let Some(root) = self.root() else { return out };
        let Some(pages) = root.get("Pages") else { return out };
        let mut inherited = Inherited::default();
        self.collect_pages(pages, &mut inherited, &mut out, 0);
        out
    }

    fn collect_pages(&self, node: &Obj, inherited: &mut Inherited, out: &mut Vec<PageInfo>, depth: usize) {
        if depth > 64 {
            return;
        }
        let node_id = node.as_ref();
        let Some(dict) = self.dict_of(node) else { return };
        let mut inh = inherited.clone();
        if let Some(mb) = dict.get("MediaBox").and_then(|o| self.rect_of(o)) {
            inh.media = Some(mb);
        }
        if let Some(res) = dict.get("Resources") {
            inh.resources = Some(res.clone());
        }
        if let Some(rot) = dict.get("Rotate").and_then(|o| self.resolve(o).as_i64()) {
            inh.rotate = rot;
        }
        let ty = dict.get_name("Type").unwrap_or("");
        let has_kids = dict.get("Kids").is_some();
        if ty == "Pages" || (ty.is_empty() && has_kids) {
            if let Some(kids) = dict.get("Kids").and_then(|o| self.resolve(o).as_array()) {
                for kid in kids.to_vec() {
                    self.collect_pages(&kid, &mut inh, out, depth + 1);
                }
            }
        } else {
            let media = inh.media.unwrap_or(Rect::new(0.0, 0.0, 612.0, 792.0));
            let rotate = normalize_rotation(inh.rotate);
            let (w, h) = if rotate == 90 || rotate == 270 { (media.h, media.w) } else { (media.w, media.h) };
            let id = node_id.unwrap_or(ObjRef::new(0, 0));
            out.push(PageInfo { id, w, h, rotate });
        }
    }

    pub fn rect_of(&self, obj: &Obj) -> Option<Rect> {
        let arr = self.resolve(obj).as_array()?;
        if arr.len() < 4 {
            return None;
        }
        let vals: Vec<f64> = arr.iter().map(|o| self.resolve(o).as_f64().unwrap_or(0.0)).collect();
        let x0 = vals[0].min(vals[2]);
        let y0 = vals[1].min(vals[3]);
        let x1 = vals[0].max(vals[2]);
        let y1 = vals[1].max(vals[3]);
        Some(Rect::new(x0, y0, x1 - x0, y1 - y0))
    }

    pub fn page_dict(&self, id: ObjRef) -> Option<&Dict> {
        self.objects.get(&id.num).and_then(|o| o.as_dict())
    }

    /// Concatenated content stream of a page.
    pub fn page_content(&self, page: ObjRef) -> Vec<u8> {
        let Some(dict) = self.page_dict(page) else { return Vec::new() };
        let Some(contents) = dict.get("Contents") else { return Vec::new() };
        match self.resolve(contents) {
            Obj::Array(items) => {
                let mut out = Vec::new();
                for item in items {
                    let data = self.stream_data(item);
                    out.extend_from_slice(&data);
                    out.push(b'\n');
                }
                out
            }
            _ => self.stream_data(contents),
        }
    }

    pub fn page_resources(&self, page: ObjRef) -> Option<Dict> {
        let dict = self.page_dict(page)?;
        if let Some(res) = dict.get("Resources") {
            if let Some(d) = self.dict_of(res) {
                return Some(d.clone());
            }
        }
        // walk up the tree looking for inherited resources
        let mut current = dict.get("Parent").cloned();
        let mut guard = 0;
        while let Some(parent) = current {
            guard += 1;
            if guard > 64 {
                break;
            }
            let pd = self.dict_of(&parent)?;
            if let Some(res) = pd.get("Resources") {
                if let Some(d) = self.dict_of(res) {
                    return Some(d.clone());
                }
            }
            current = pd.get("Parent").cloned();
        }
        None
    }

    pub fn page_media_box(&self, page: ObjRef) -> Rect {
        let mut current = self.page_dict(page).and_then(|d| d.get("MediaBox").cloned());
        let mut guard = 0;
        while let Some(mb) = current {
            if let Some(r) = self.rect_of(&mb) {
                return r;
            }
            guard += 1;
            if guard > 64 {
                break;
            }
            current = self
                .page_dict(page)
                .and_then(|d| d.get("Parent").cloned())
                .and_then(|p| self.dict_of(&p).and_then(|pd| pd.get("MediaBox").cloned()));
        }
        Rect::new(0.0, 0.0, 612.0, 792.0)
    }

    // ---------------------------------------------------------------- parsing

    pub fn parse(bytes: &[u8], password: Option<&str>) -> Result<Doc, PdfError> {
        if !looks_like_pdf(bytes) {
            return Err(PdfError::NotPdf);
        }
        let (mut objects, trailer) = scan_objects(bytes);
        let mut doc = Doc { objects: BTreeMap::new(), trailer, next_obj: 1, encrypted: false, source_len: bytes.len() };
        let max_num = objects.keys().copied().max().unwrap_or(0);
        doc.next_obj = max_num + 1;

        // encryption dictionary (never encrypted itself)
        let encrypt_ref = doc.trailer.get("Encrypt").cloned();
        let std_handler = match encrypt_ref.as_ref().and_then(|e| match e {
            Obj::Ref(r) => objects.get(&r.num).cloned(),
            other => Some(other.clone()),
        }) {
            Some(Obj::Dict(d)) => crypto::SecurityHandler::new(&d, &doc.trailer, password),
            _ => None,
        };
        if let Some(handler) = &std_handler {
            let encrypt_num = encrypt_ref.as_ref().and_then(|e| e.as_ref()).map(|r| r.num);
            for (num, obj) in objects.iter_mut() {
                if Some(*num) == encrypt_num {
                    continue;
                }
                handler.decrypt_object(obj);
            }
            doc.encrypted = true;
            if handler.needs_password && password.is_none() {
                return Err(PdfError::Password);
            }
        }

        // expand object streams
        expand_object_streams(&mut objects);

        doc.objects = objects;
        // make sure we have a usable catalog
        if doc.root().is_none() {
            let catalog = doc
                .objects
                .iter()
                .find(|(_, o)| o.as_dict().and_then(|d| d.get_name("Type")) == Some("Catalog"))
                .map(|(n, _)| ObjRef::new(*n, 0));
            match catalog {
                Some(r) => doc.trailer.set("Root", r),
                None => return Err(PdfError::Broken("brak katalogu dokumentu".into())),
            }
        }
        Ok(doc)
    }
}

#[derive(Clone, Default)]
struct Inherited {
    media: Option<Rect>,
    resources: Option<Obj>,
    rotate: i64,
}

pub fn normalize_rotation(r: i64) -> i64 {
    let r = r % 360;
    if r < 0 {
        r + 360
    } else {
        r
    }
}

pub fn looks_like_pdf(bytes: &[u8]) -> bool {
    let head = &bytes[..bytes.len().min(1024)];
    head.windows(5).any(|w| w == b"%PDF-")
}

fn scan_objects(bytes: &[u8]) -> (BTreeMap<u32, Obj>, Dict) {
    let mut objects: BTreeMap<u32, Obj> = BTreeMap::new();
    let mut pos = 0usize;
    let len = bytes.len();
    while pos < len {
        // find the next "obj" keyword
        let Some(off) = find(&bytes[pos..], b"obj") else { break };
        let obj_kw = pos + off;
        pos = obj_kw + 3;
        // parse "<num> <gen> obj" backwards from the keyword
        let mut p = obj_kw;
        // skip whitespace before "obj"
        while p > 0 && is_ws(bytes[p - 1]) {
            p -= 1;
        }
        let gen_start = p;
        while p > 0 && bytes[p - 1].is_ascii_digit() {
            p -= 1;
        }
        if p == gen_start {
            continue;
        }
        let gen: u16 = std::str::from_utf8(&bytes[p..gen_start]).ok().and_then(|s| s.parse().ok()).unwrap_or(0);
        while p > 0 && is_ws(bytes[p - 1]) {
            p -= 1;
        }
        let num_end = p;
        while p > 0 && bytes[p - 1].is_ascii_digit() {
            p -= 1;
        }
        if p == num_end {
            continue;
        }
        let Ok(num) = std::str::from_utf8(&bytes[p..num_end]).unwrap_or("x").parse::<u32>() else { continue };
        if num == 0 || num > 20_000_000 {
            continue;
        }
        let mut parser = ObjParser::new(bytes, pos);
        let Some(obj) = parser.parse() else { continue };
        pos = parser.lex.pos.max(pos);
        objects.insert(num, obj);
        let _ = gen;
    }

    // streams may contain fake objects; ensure pages/catalog are real dictionaries
    objects.retain(|_, o| matches!(o, Obj::Dict(_) | Obj::Stream(_) | Obj::Array(_) | Obj::Str(_) | Obj::Int(_) | Obj::Real(_) | Obj::Bool(_) | Obj::Name(_) | Obj::Null | Obj::Ref(_)));

    let trailer = build_trailer(bytes, &objects);
    (objects, trailer)
}

fn build_trailer(bytes: &[u8], objects: &BTreeMap<u32, Obj>) -> Dict {
    let mut trailer = Dict::new();
    // classic trailer dictionaries
    let mut search = 0usize;
    let mut best: Option<Dict> = None;
    while let Some(off) = find(&bytes[search..], b"trailer") {
        let at = search + off + 7;
        let mut parser = ObjParser::new(bytes, at);
        if let Some(Obj::Dict(d)) = parser.parse() {
            best = Some(d);
        }
        search = at;
    }
    if let Some(d) = best {
        trailer = d;
    }
    // xref stream: last object containing /Type /XRef
    if trailer.get("Root").is_none() {
        for (_, obj) in objects.iter().rev() {
            if let Obj::Stream(s) = obj {
                if s.dict.get_name("Type") == Some("XRef") {
                    for key in ["Root", "Info", "Encrypt", "ID"] {
                        if let Some(v) = s.dict.get(key) {
                            trailer.set(key, v.clone());
                        }
                    }
                    break;
                }
            }
        }
    }
    if trailer.get("Root").is_none() {
        for (num, obj) in objects.iter() {
            if obj.as_dict().and_then(|d| d.get_name("Type")) == Some("Catalog") {
                trailer.set("Root", ObjRef::new(*num, 0));
                break;
            }
        }
    }
    trailer
}

fn expand_object_streams(objects: &mut BTreeMap<u32, Obj>) {
    let mut guard = 0;
    loop {
        guard += 1;
        if guard > 8 {
            return;
        }
        let candidates: Vec<(u32, Stream)> = objects
            .iter()
            .filter_map(|(num, obj)| match obj {
                Obj::Stream(s) if s.dict.get_name("Type") == Some("ObjStm") => Some((*num, s.clone())),
                _ => None,
            })
            .collect();
        if candidates.is_empty() {
            return;
        }
        let mut added = false;
        for (_num, stream) in candidates {
            let count = stream.dict.get_i("N").unwrap_or(0).max(0) as usize;
            let first = stream.dict.get_i("First").unwrap_or(0).max(0) as usize;
            let data = decode_stream(&stream.data, &stream.dict);
            let mut lex = Lexer::new(&data);
            let mut pairs: Vec<(u32, usize)> = Vec::new();
            for _ in 0..count {
                let Token::Int(num) = lex.next_token() else { break };
                let Token::Int(off) = lex.next_token() else { break };
                pairs.push((num.max(0) as u32, off.max(0) as usize));
            }
            for (num, off) in pairs {
                if objects.contains_key(&num) {
                    continue;
                }
                let mut parser = ObjParser::new(&data, first + off);
                if let Some(obj) = parser.parse() {
                    objects.insert(num, obj);
                    added = true;
                }
            }
        }
        if !added {
            return;
        }
    }
}

fn is_ws(b: u8) -> bool {
    matches!(b, 0 | 9 | 10 | 12 | 13 | 32)
}

fn find(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    let first = needle[0];
    let mut i = 0;
    while i + needle.len() <= haystack.len() {
        if haystack[i] == first && &haystack[i..i + needle.len()] == needle {
            return Some(i);
        }
        i += 1;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_minimal() {
        let pdf = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 4 >>\nstream\nq Q\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n";
        let doc = Doc::parse(pdf, None).expect("parse");
        assert_eq!(doc.page_count(), 1);
        let pages = doc.pages();
        assert!((pages[0].w - 595.0).abs() < 0.01);
    }

    #[test]
    fn rotation_swaps_size() {
        let pdf = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /MediaBox [0 0 595 842] /Rotate 90 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n";
        let doc = Doc::parse(pdf, None).unwrap();
        let p = &doc.pages()[0];
        assert!((p.w - 842.0).abs() < 0.01, "{}", p.w);
        assert_eq!(p.rotate, 90);
    }
}
