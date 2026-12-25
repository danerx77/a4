//! PDF serialisation: object graph → file bytes (classic xref, optional
//! password based encryption, Flate compression for content streams).

use crate::crypto::SecurityHandler;
use crate::inflate::zlib_compress;
use crate::object::{Dict, Obj, ObjRef, Stream};

#[derive(Clone)]
pub struct Builder {
    /// index 0 is unused, `ObjRef::num == index`
    pub objects: Vec<Option<Obj>>,
    pub root: ObjRef,
    pub info: Option<ObjRef>,
    pub encrypt: Option<(Dict, SecurityHandler)>,
    pub file_id: Vec<u8>,
    /// compressed content streams (keeps generated files small)
    pub compress: bool,
}

impl Default for Builder {
    fn default() -> Self {
        Self::new()
    }
}

impl Builder {
    pub fn new() -> Builder {
        let mut builder = Builder {
            objects: vec![None],
            root: ObjRef::new(0, 0),
            info: None,
            encrypt: None,
            file_id: vec![0u8; 16],
            compress: true,
        };
        let pages = builder.add(Obj::Dict(Dict::new().with("Type", "Pages").with("Kids", Obj::Array(vec![])).with("Count", 0i64)));
        let root = builder.add(
            Obj::Dict(
                Dict::new()
                    .with("Type", "Catalog")
                    .with("Pages", pages)
                    .with("PageMode", "UseNone")
                    .with("PageLayout", "SinglePage"),
            ),
        );
        builder.root = root;
        builder
    }

    pub fn add(&mut self, obj: Obj) -> ObjRef {
        self.objects.push(Some(obj));
        ObjRef::new((self.objects.len() - 1) as u32, 0)
    }

    pub fn reserve(&mut self) -> ObjRef {
        self.objects.push(None);
        ObjRef::new((self.objects.len() - 1) as u32, 0)
    }

    pub fn set(&mut self, r: ObjRef, obj: Obj) {
        let idx = r.num as usize;
        if idx < self.objects.len() {
            self.objects[idx] = Some(obj);
        } else {
            while self.objects.len() < idx {
                self.objects.push(None);
            }
            self.objects.push(Some(obj));
        }
    }

    pub fn get(&self, r: ObjRef) -> Option<&Obj> {
        self.objects.get(r.num as usize).and_then(|o| o.as_ref())
    }

    pub fn get_dict(&self, r: ObjRef) -> Option<&Dict> {
        self.get(r).and_then(|o| o.as_dict())
    }

    pub fn update_dict<F: FnOnce(&mut Dict)>(&mut self, r: ObjRef, f: F) {
        let obj = self.get(r).cloned().unwrap_or(Obj::Dict(Dict::new()));
        let mut dict = match obj {
            Obj::Dict(d) => d,
            Obj::Stream(s) => s.dict,
            _ => Dict::new(),
        };
        f(&mut dict);
        match self.get(r) {
            Some(Obj::Stream(s)) => {
                let data = s.data.clone();
                self.set(r, Obj::Stream(Stream { dict, data }));
            }
            _ => self.set(r, Obj::Dict(dict)),
        }
    }

    pub fn pages_root(&self) -> ObjRef {
        self.get_dict(self.root)
            .and_then(|d| d.get("Pages"))
            .and_then(|o| o.as_ref())
            .unwrap_or(ObjRef::new(0, 0))
    }

    pub fn add_page(&mut self, dict: Dict) -> ObjRef {
        let pages_ref = self.pages_root();
        let page = self.add(Obj::Dict(dict));
        let pages_obj = self.get(pages_ref).cloned().unwrap_or(Obj::Dict(Dict::new()));
        let mut pages_dict = pages_obj.as_dict().cloned().unwrap_or_default();
        let mut kids = pages_dict.get_array("Kids").map(|a| a.to_vec()).unwrap_or_default();
        kids.push(Obj::Ref(page));
        let count = kids.len() as i64;
        pages_dict.set("Kids", Obj::Array(kids));
        pages_dict.set("Count", count);
        self.set(pages_ref, Obj::Dict(pages_dict));
        self.update_dict(page, |d| {
            d.set("Parent", pages_ref);
        });
        page
    }

    pub fn page_refs(&self) -> Vec<ObjRef> {
        let pages_ref = self.pages_root();
        self.get_dict(pages_ref)
            .and_then(|d| d.get("Kids"))
            .and_then(|o| o.as_array())
            .map(|kids| kids.iter().filter_map(|k| k.as_ref()).collect())
            .unwrap_or_default()
    }

    pub fn add_stream(&mut self, mut dict: Dict, data: Vec<u8>, compress: bool) -> ObjRef {
        let mut payload = data;
        if compress {
            let packed = zlib_compress(&payload);
            if packed.len() + 8 < payload.len() {
                dict.set("Filter", "FlateDecode");
                payload = packed;
            }
        }
        dict.set("Length", payload.len() as i64);
        self.add(Obj::Stream(Stream { dict, data: payload }))
    }

    /// Content stream, always compressed when beneficial.
    pub fn add_content(&mut self, data: Vec<u8>) -> ObjRef {
        self.add_stream(Dict::new(), data, self.compress)
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out: Vec<u8> = Vec::with_capacity(64 * 1024);
        out.extend_from_slice(b"%PDF-1.7\n%\xE2\xE3\xCF\xD3\n");

        let encrypt_num = self.encrypt.as_ref().map(|_| self.objects.len() as u32);
        let mut offsets: Vec<usize> = vec![0; self.objects.len() + 2];

        for (idx, slot) in self.objects.iter().enumerate() {
            if idx == 0 {
                continue;
            }
            let Some(obj) = slot else { continue };
            offsets[idx] = out.len();
            out.extend_from_slice(format!("{idx} 0 obj\n").as_bytes());
            match &self.encrypt {
                Some((_, handler)) => write_obj_encrypted(&mut out, obj, Some((handler, idx as u32))),
                None => write_obj(&mut out, obj),
            }
            out.extend_from_slice(b"\nendobj\n");
        }

        // encryption dictionary
        let mut encrypt_ref: Option<u32> = None;
        if let Some((dict, _)) = &self.encrypt {
            let num = encrypt_num.unwrap_or(0) as usize;
            while offsets.len() <= num + 1 {
                offsets.push(0);
            }
            offsets[num] = out.len();
            out.extend_from_slice(format!("{num} 0 obj\n").as_bytes());
            write_obj(&mut out, &Obj::Dict(dict.clone()));
            out.extend_from_slice(b"\nendobj\n");
            encrypt_ref = Some(num as u32);
        }

        let xref_pos = out.len();
        let total = offsets.iter().rposition(|o| *o != 0).map(|p| p + 1).unwrap_or(1);
        let total = total.max(1);
        out.extend_from_slice(format!("xref\n0 {total}\n").as_bytes());
        out.extend_from_slice(b"0000000000 65535 f \n");
        for idx in 1..total {
            if offsets[idx] == 0 {
                out.extend_from_slice(b"0000000000 65535 f \n");
            } else {
                out.extend_from_slice(format!("{:010} 00000 n \n", offsets[idx]).as_bytes());
            }
        }
        let mut trailer = Dict::new();
        trailer.set("Size", total as i64);
        trailer.set("Root", self.root);
        if let Some(info) = self.info {
            trailer.set("Info", info);
        }
        if let Some(err) = encrypt_ref {
            trailer.set("Encrypt", ObjRef::new(err, 0));
        }
        let id = Obj::Str(self.file_id.clone());
        trailer.set("ID", Obj::Array(vec![id.clone(), id]));
        out.extend_from_slice(b"trailer\n");
        write_obj(&mut out, &Obj::Dict(trailer));
        out.extend_from_slice(format!("\nstartxref\n{xref_pos}\n%%EOF\n").as_bytes());
        out
    }
}

pub fn write_obj(out: &mut Vec<u8>, obj: &Obj) {
    write_obj_encrypted(out, obj, None);
}

fn write_obj_encrypted(out: &mut Vec<u8>, obj: &Obj, ctx: Option<(&SecurityHandler, u32)>) {
    match obj {
        Obj::Null => out.extend_from_slice(b"null"),
        Obj::Bool(true) => out.extend_from_slice(b"true"),
        Obj::Bool(false) => out.extend_from_slice(b"false"),
        Obj::Int(i) => out.extend_from_slice(i.to_string().as_bytes()),
        Obj::Real(f) => out.extend_from_slice(format_real(*f).as_bytes()),
        Obj::Name(n) => {
            out.push(b'/');
            for b in n.bytes() {
                if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'+' | b'_' | b'.' | b'$' | b'@') {
                    out.push(b);
                } else {
                    out.extend_from_slice(format!("#{b:02X}").as_bytes());
                }
            }
        }
        Obj::Str(bytes) => {
            let data = match ctx {
                Some((handler, num)) => handler.encrypt_string(num, 0, bytes),
                None => bytes.clone(),
            };
            write_string(out, &data);
        }
        Obj::Array(items) => {
            out.push(b'[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(b' ');
                }
                write_obj_encrypted(out, item, ctx);
            }
            out.push(b']');
        }
        Obj::Dict(d) => {
            out.extend_from_slice(b"<<");
            for (key, value) in d.iter() {
                out.push(b'/');
                for b in key.bytes() {
                    if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'+' | b'_' | b'.' | b'$' | b'@') {
                        out.push(b);
                    } else {
                        out.extend_from_slice(format!("#{b:02X}").as_bytes());
                    }
                }
                out.push(b' ');
                write_obj_encrypted(out, value, ctx);
                out.push(b' ');
            }
            out.extend_from_slice(b">>");
        }
        Obj::Stream(s) => {
            let mut dict = s.dict.clone();
            dict.set("Length", s.data.len() as i64);
            write_obj_encrypted(out, &Obj::Dict(dict), None);
            out.extend_from_slice(b"\nstream\n");
            let data = match ctx {
                Some((handler, num)) => handler.encrypt_stream(num, 0, &s.data),
                None => s.data.clone(),
            };
            out.extend_from_slice(&data);
            out.extend_from_slice(b"\nendstream");
        }
        Obj::Ref(r) => out.extend_from_slice(format!("{} {} R", r.num, r.gen).as_bytes()),
    }
}

fn write_string(out: &mut Vec<u8>, data: &[u8]) {
    // literal string when printable, hex otherwise
    let printable = data
        .iter()
        .all(|&b| (0x20..0x7F).contains(&b) && b != b'(' && b != b')' && b != b'\\' || (b >= 0x80));
    if printable {
        out.push(b'(');
        for &b in data {
            match b {
                b'(' => out.extend_from_slice(b"\\("),
                b')' => out.extend_from_slice(b"\\)"),
                b'\\' => out.extend_from_slice(b"\\\\"),
                b'\n' => out.extend_from_slice(b"\\n"),
                b'\r' => out.extend_from_slice(b"\\r"),
                _ => out.push(b),
            }
        }
        out.push(b')');
    } else {
        out.push(b'<');
        for &b in data {
            out.extend_from_slice(format!("{b:02X}").as_bytes());
        }
        out.push(b'>');
    }
}

pub fn format_real(v: f64) -> String {
    if !v.is_finite() {
        return "0".into();
    }
    if (v - v.round()).abs() < 1e-9 && v.abs() < 1e15 {
        return format!("{}", v.round() as i64);
    }
    let mut s = format!("{v:.5}");
    while s.ends_with('0') {
        s.pop();
    }
    if s.ends_with('.') {
        s.pop();
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::document::Doc;

    #[test]
    fn roundtrip_written_file() {
        let mut b = Builder::new();
        let content = b.add_content(b"BT /F1 12 Tf 72 720 Td (Hello) Tj ET".to_vec());
        let page = b.add_page(
            Dict::new()
                .with("Type", "Page")
                .with("MediaBox", Obj::Array(vec![0i64.into(), 0i64.into(), 595i64.into(), 842i64.into()]))
                .with("Contents", content),
        );
        let _ = page;
        let bytes = b.to_bytes();
        let doc = Doc::parse(&bytes, None).expect("reparse");
        assert_eq!(doc.page_count(), 1);
        let pages = doc.pages();
        assert!((pages[0].w - 595.0).abs() < 0.01);
        let data = doc.page_content(pages[0].id);
        assert!(String::from_utf8_lossy(&data).contains("Hello"));
    }
}
