//! PDF object model (1:1 with the object types the TypeScript port relied on
//! from `pdf-lib`: dicts, arrays, numbers, strings, names, streams, refs).

use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ObjRef {
    pub num: u32,
    pub gen: u16,
}

impl ObjRef {
    pub const fn new(num: u32, gen: u16) -> Self {
        Self { num, gen }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Obj {
    Null,
    Bool(bool),
    Int(i64),
    Real(f64),
    Str(Vec<u8>),
    Name(String),
    Array(Vec<Obj>),
    Dict(Dict),
    Stream(Stream),
    Ref(ObjRef),
}

/// Ordered dictionary: PDF output should keep insertion order so generated
/// files look like the ones the TypeScript app produced.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Dict(pub Vec<(String, Obj)>);

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Stream {
    pub dict: Dict,
    pub data: Vec<u8>,
}

impl Dict {
    pub fn new() -> Self {
        Dict(Vec::new())
    }

    pub fn with(mut self, k: &str, v: impl Into<Obj>) -> Self {
        self.set(k, v);
        self
    }

    pub fn set(&mut self, k: &str, v: impl Into<Obj>) {
        if let Some(slot) = self.0.iter_mut().find(|(key, _)| key == k) {
            slot.1 = v.into();
        } else {
            self.0.push((k.to_string(), v.into()));
        }
    }

    pub fn get(&self, k: &str) -> Option<&Obj> {
        self.0.iter().find(|(key, _)| key == k).map(|(_, v)| v)
    }

    pub fn has(&self, k: &str) -> bool {
        self.get(k).is_some()
    }

    pub fn remove(&mut self, k: &str) -> Option<Obj> {
        if let Some(pos) = self.0.iter().position(|(key, _)| key == k) {
            Some(self.0.remove(pos).1)
        } else {
            None
        }
    }

    pub fn get_i(&self, k: &str) -> Option<i64> {
        self.get(k).and_then(|o| o.as_i64())
    }

    pub fn get_f(&self, k: &str) -> Option<f64> {
        self.get(k).and_then(|o| o.as_f64())
    }

    pub fn get_name(&self, k: &str) -> Option<&str> {
        self.get(k).and_then(|o| o.as_name())
    }

    pub fn get_dict(&self, k: &str) -> Option<&Dict> {
        self.get(k).and_then(|o| o.as_dict())
    }

    pub fn get_array(&self, k: &str) -> Option<&[Obj]> {
        self.get(k).and_then(|o| o.as_array())
    }

    pub fn iter(&self) -> impl Iterator<Item = (&String, &Obj)> {
        self.0.iter().map(|(k, v)| (k, v))
    }

    pub fn len(&self) -> usize {
        self.0.len()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

impl From<bool> for Obj {
    fn from(v: bool) -> Self {
        Obj::Bool(v)
    }
}
impl From<i64> for Obj {
    fn from(v: i64) -> Self {
        Obj::Int(v)
    }
}
impl From<i32> for Obj {
    fn from(v: i32) -> Self {
        Obj::Int(v as i64)
    }
}
impl From<usize> for Obj {
    fn from(v: usize) -> Self {
        Obj::Int(v as i64)
    }
}
impl From<u32> for Obj {
    fn from(v: u32) -> Self {
        Obj::Int(v as i64)
    }
}
impl From<f64> for Obj {
    fn from(v: f64) -> Self {
        Obj::Real(v)
    }
}
impl From<&str> for Obj {
    fn from(v: &str) -> Self {
        Obj::Name(v.to_string())
    }
}
impl From<String> for Obj {
    fn from(v: String) -> Self {
        Obj::Name(v)
    }
}
impl From<Dict> for Obj {
    fn from(v: Dict) -> Self {
        Obj::Dict(v)
    }
}
impl From<Stream> for Obj {
    fn from(v: Stream) -> Self {
        Obj::Stream(v)
    }
}
impl From<Vec<Obj>> for Obj {
    fn from(v: Vec<Obj>) -> Self {
        Obj::Array(v)
    }
}
impl From<ObjRef> for Obj {
    fn from(v: ObjRef) -> Self {
        Obj::Ref(v)
    }
}
impl From<&[u8]> for Obj {
    fn from(v: &[u8]) -> Self {
        Obj::Str(v.to_vec())
    }
}

impl Obj {
    pub fn text(s: &str) -> Obj {
        Obj::Str(s.as_bytes().to_vec())
    }

    pub fn as_i64(&self) -> Option<i64> {
        match self {
            Obj::Int(i) => Some(*i),
            Obj::Real(f) => Some(*f as i64),
            Obj::Bool(b) => Some(if *b { 1 } else { 0 }),
            _ => None,
        }
    }

    pub fn as_f64(&self) -> Option<f64> {
        match self {
            Obj::Int(i) => Some(*i as f64),
            Obj::Real(f) => Some(*f),
            _ => None,
        }
    }

    pub fn as_usize(&self) -> Option<usize> {
        self.as_i64().and_then(|v| if v >= 0 { Some(v as usize) } else { None })
    }

    pub fn as_name(&self) -> Option<&str> {
        match self {
            Obj::Name(n) => Some(n.as_str()),
            _ => None,
        }
    }

    pub fn as_dict(&self) -> Option<&Dict> {
        match self {
            Obj::Dict(d) => Some(d),
            Obj::Stream(s) => Some(&s.dict),
            _ => None,
        }
    }

    pub fn as_stream(&self) -> Option<&Stream> {
        match self {
            Obj::Stream(s) => Some(s),
            _ => None,
        }
    }

    pub fn as_array(&self) -> Option<&[Obj]> {
        match self {
            Obj::Array(a) => Some(a.as_slice()),
            _ => None,
        }
    }

    pub fn as_bytes(&self) -> Option<&[u8]> {
        match self {
            Obj::Str(s) => Some(s.as_slice()),
            _ => None,
        }
    }

    pub fn as_ref(&self) -> Option<ObjRef> {
        match self {
            Obj::Ref(r) => Some(*r),
            _ => None,
        }
    }

    pub fn is_null(&self) -> bool {
        matches!(self, Obj::Null)
    }

    /// Decodes a PDF text string (UTF-16BE with BOM or PDFDocEncoding ≈ Latin-1).
    pub fn as_text(&self) -> Option<String> {
        self.as_bytes().map(decode_text_string)
    }
}

pub fn decode_text_string(bytes: &[u8]) -> String {
    if bytes.len() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF {
        let mut out = String::new();
        let mut units: Vec<u16> = Vec::new();
        let mut i = 2;
        while i + 1 < bytes.len() {
            units.push(((bytes[i] as u16) << 8) | bytes[i + 1] as u16);
            i += 2;
        }
        out.extend(char::decode_utf16(units).map(|c| c.unwrap_or('\u{FFFD}')));
        out
    } else if bytes.len() >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF {
        String::from_utf8_lossy(&bytes[3..]).into_owned()
    } else {
        bytes.iter().map(|b| PDF_DOC_ENCODING[*b as usize]).collect()
    }
}

/// PDFDocEncoding differs from Latin-1 only in 0x18–0x1F and 0x80–0x9F.
pub fn encode_text_string(s: &str) -> Vec<u8> {
    if s.bytes().all(|b| (0x20..0x7F).contains(&b) || b >= 0xA0) && s.bytes().all(|b| b != 0x7F) {
        // plain latin-1 representation is enough for every string we emit
        let mut out = Vec::new();
        for ch in s.chars() {
            let cp = ch as u32;
            if cp < 256 {
                out.push(cp as u8);
            } else {
                return encode_utf16(s);
            }
        }
        out
    } else {
        encode_utf16(s)
    }
}

fn encode_utf16(s: &str) -> Vec<u8> {
    let mut out = vec![0xFE, 0xFF];
    for unit in s.encode_utf16() {
        out.push((unit >> 8) as u8);
        out.push((unit & 0xFF) as u8);
    }
    out
}

static PDF_DOC_ENCODING: [char; 256] = {
    let mut table = ['\0'; 256];
    let mut i = 0usize;
    while i < 256 {
        table[i] = if i < 256 { i as u8 as char } else { '\0' };
        i += 1;
    }
    // PDFDocEncoding overrides
    table[0x18] = '\u{02D8}';
    table[0x19] = '\u{02C7}';
    table[0x1A] = '\u{02C6}';
    table[0x1B] = '\u{02D9}';
    table[0x1C] = '\u{02DD}';
    table[0x1D] = '\u{02DB}';
    table[0x1E] = '\u{02DA}';
    table[0x1F] = '\u{02DC}';
    table[0x80] = '\u{2022}';
    table[0x81] = '\u{2020}';
    table[0x82] = '\u{2021}';
    table[0x83] = '\u{2026}';
    table[0x84] = '\u{2014}';
    table[0x85] = '\u{2013}';
    table[0x86] = '\u{0192}';
    table[0x87] = '\u{2044}';
    table[0x88] = '\u{2039}';
    table[0x89] = '\u{203A}';
    table[0x8A] = '\u{2212}';
    table[0x8B] = '\u{2030}';
    table[0x8C] = '\u{201E}';
    table[0x8D] = '\u{201C}';
    table[0x8E] = '\u{201D}';
    table[0x8F] = '\u{2018}';
    table[0x90] = '\u{2019}';
    table[0x91] = '\u{201A}';
    table[0x92] = '\u{2122}';
    table[0x93] = '\u{FB01}';
    table[0x94] = '\u{FB02}';
    table[0x95] = '\u{0141}';
    table[0x96] = '\u{0152}';
    table[0x97] = '\u{0160}';
    table[0x98] = '\u{0178}';
    table[0x99] = '\u{017D}';
    table[0x9A] = '\u{0131}';
    table[0x9B] = '\u{0142}';
    table[0x9C] = '\u{0153}';
    table[0x9D] = '\u{0161}';
    table[0x9E] = '\u{017E}';
    table[0xA0] = '\u{20AC}';
    table
};

/// Placed graphics / text state used by the app (mirrors `lib/layout.ts`).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    pub const fn new(x: f64, y: f64, w: f64, h: f64) -> Self {
        Self { x, y, w, h }
    }
    pub fn right(&self) -> f64 {
        self.x + self.w
    }
    pub fn bottom(&self) -> f64 {
        self.y + self.h
    }
    pub fn is_empty(&self) -> bool {
        self.w <= 0.0 || self.h <= 0.0
    }
    pub fn inset(&self, d: f64) -> Rect {
        Rect::new(self.x + d, self.y + d, (self.w - 2.0 * d).max(0.0), (self.h - 2.0 * d).max(0.0))
    }
}

pub type Objects = BTreeMap<u32, Obj>;
