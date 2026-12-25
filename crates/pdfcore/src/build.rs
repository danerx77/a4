//! Document assembly: page import, text/image/watermark overlays, annotations,
//! form fields, links, header & footer, metadata and outline.
//!
//! This is the Rust counterpart of `src/lib/export.ts`, `annotExport.ts`,
//! `formFields.ts` and `bookmarks.ts` of the TypeScript application.

use std::collections::{BTreeSet, HashMap};

use crate::crypto;
use crate::document::{normalize_rotation, Doc, PageInfo};
use crate::fonts::{latin2_glyph_name, unicode_to_winansi, FontId, StdFont};
use crate::object::{encode_text_string, Dict, Obj, ObjRef, Stream};
use crate::render::Color;
use crate::spec::*;
use crate::stamp::{baseline, stamps_for, StampItem, IN};
use crate::writer::{format_real, Builder};

// --------------------------------------------------------------- latin-2 font

/// Codes 1…n are reserved for glyphs WinAnsi does not cover (Polish/Latin-2).
const LATIN2: [(u8, char, &str); 20] = [
    (1, 'Ą', "Aogonek"),
    (2, 'ą', "aogonek"),
    (3, 'Ć', "Cacute"),
    (4, 'ć', "cacute"),
    (5, 'Ę', "Eogonek"),
    (6, 'ę', "eogonek"),
    (7, 'Ł', "Lslash"),
    (8, 'ł', "lslash"),
    (9, 'Ń', "Nacute"),
    (10, 'ń', "nacute"),
    (11, 'Ó', "Oacute"),
    (12, 'ó', "oacute"),
    (13, 'Ś', "Sacute"),
    (14, 'ś', "sacute"),
    (15, 'Ź', "Zacute"),
    (16, 'ź', "zacute"),
    (17, 'Ż', "Zdotaccent"),
    (18, 'ż', "zdotaccent"),
    (19, 'Ď', "Dcaron"),
    (20, 'ď', "dcaron"),
];

fn latin2_code(ch: char) -> Option<u8> {
    if latin2_glyph_name(ch).is_some() {
        LATIN2.iter().find(|(_, c, _)| *c == ch).map(|(code, _, _)| *code)
    } else {
        None
    }
}

pub fn encode_pdf_text(text: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(text.len());
    for ch in text.chars() {
        if let Some(code) = unicode_to_winansi(ch) {
            out.push(code);
        } else if let Some(code) = latin2_code(ch) {
            out.push(code);
        } else if ch == '\t' {
            out.push(32);
        } else {
            out.push(b'?');
        }
    }
    out
}

fn hex_string(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2 + 2);
    s.push('<');
    for b in bytes {
        s.push_str(&format!("{b:02X}"));
    }
    s.push('>');
    s
}

fn pdf_text_string(text: &str) -> Obj {
    Obj::Str(encode_text_string(text))
}

fn pdf_date(ts: i64) -> Obj {
    let (y, m, d) = crate::stamp::civil_from_days(ts.div_euclid(86_400));
    let secs = ts.rem_euclid(86_400);
    let hh = secs / 3600;
    let mm = (secs % 3600) / 60;
    let ss = secs % 60;
    Obj::Str(format!("D:{y:04}{m:02}{d:02}{hh:02}{mm:02}{ss:02}Z").into_bytes())
}

// ------------------------------------------------------------------- importer

struct Importer<'a> {
    src: &'a Doc,
    map: HashMap<u32, ObjRef>,
}

impl<'a> Importer<'a> {
    fn new(src: &'a Doc) -> Self {
        Importer { src, map: HashMap::new() }
    }

    fn import(&mut self, b: &mut Builder, obj: &Obj) -> Obj {
        match obj {
            Obj::Ref(r) => {
                if let Some(mapped) = self.map.get(&r.num) {
                    return Obj::Ref(*mapped);
                }
                let slot = b.reserve();
                self.map.insert(r.num, slot);
                let target = self.src.objects.get(&r.num).cloned().unwrap_or(Obj::Null);
                let imported = self.import(b, &target);
                b.set(slot, imported);
                Obj::Ref(slot)
            }
            Obj::Array(items) => Obj::Array(items.iter().map(|i| self.import(b, i)).collect()),
            Obj::Dict(d) => Obj::Dict(self.import_dict(b, d)),
            Obj::Stream(s) => Obj::Stream(Stream { dict: self.import_dict(b, &s.dict), data: s.data.clone() }),
            other => other.clone(),
        }
    }

    fn import_dict(&mut self, b: &mut Builder, d: &Dict) -> Dict {
        let mut out = Dict::new();
        for (k, v) in d.iter() {
            out.set(k, self.import(b, v));
        }
        // drop xref-only keys
        out.remove("Length");
        out
    }
}

fn import_page(b: &mut Builder, imp: &mut Importer, info: &PageInfo, removed: &[usize]) -> Dict {
    let doc = imp.src;
    let mut dict = Dict::new();
    let Some(src_page) = doc.page_dict(info.id) else { return dict };
    dict.set("Type", "Page");

    // inherited attributes
    let mut media = doc.rect_of(&Obj::Ref(info.id)).map(|_| doc.page_media_box(info.id));
    if media.is_none() {
        media = Some(crate::object::Rect::new(0.0, 0.0, info.w, info.h));
    }
    let media = media.unwrap();
    dict.set("MediaBox", rect_array(media));

    let mut current = src_page.get("Parent").cloned();
    let mut crop = src_page.get("CropBox").cloned();
    let mut guard = 0;
    while crop.is_none() {
        guard += 1;
        if guard > 64 {
            break;
        }
        let Some(parent) = current else { break };
        let Some(pd) = doc.dict_of(&parent) else { break };
        if let Some(cb) = pd.get("CropBox") {
            crop = Some(cb.clone());
        }
        current = pd.get("Parent").cloned();
    }
    if let Some(cb) = crop {
        if let Some(r) = doc.rect_of(&cb) {
            dict.set("CropBox", rect_array(r));
        }
    }

    let rotate = src_page
        .get("Rotate")
        .and_then(|o| doc.resolve(o).as_i64())
        .map(|r| normalize_rotation(r))
        .unwrap_or(0);
    if rotate != 0 {
        dict.set("Rotate", rotate);
    }

    if let Some(contents) = src_page.get("Contents") {
        let imported = imp.import(b, contents);
        dict.set("Contents", imported);
    }
    if let Some(resources) = src_page.get("Resources").cloned() {
        let imported = imp.import(b, &resources);
        dict.set("Resources", imported);
    } else if let Some(res) = doc.page_resources(info.id) {
        let imported = imp.import(b, &Obj::Dict(res));
        dict.set("Resources", imported);
    }

    if let Some(annots) = src_page.get("Annots").and_then(|o| doc.resolve(o).as_array()).map(|a| a.to_vec()) {
        let keep: Vec<Obj> = annots
            .into_iter()
            .enumerate()
            .filter(|(idx, _)| !removed.contains(idx))
            .map(|(_, obj)| obj)
            .collect();
        if !keep.is_empty() {
            let imported: Vec<Obj> = keep.iter().map(|o| imp.import(b, o)).collect();
            dict.set("Annots", Obj::Array(imported));
        }
    }

    // forms keep their fields alive through /AcroForm in the target document
    dict
}

fn rect_array(rect: crate::object::Rect) -> Obj {
    Obj::Array(vec![
        Obj::Real(round3(rect.x)),
        Obj::Real(round3(rect.y)),
        Obj::Real(round3(rect.x + rect.w)),
        Obj::Real(round3(rect.y + rect.h)),
    ])
}

fn round3(v: f64) -> f64 {
    (v * 1000.0).round() / 1000.0
}

// ---------------------------------------------------------------------- paint

struct Painter {
    content: Vec<u8>,
    fonts: Vec<(String, ObjRef)>,
    xobjects: Vec<(String, ObjRef)>,
    states: Vec<(String, ObjRef)>,
    font_names: HashMap<(FontId, bool, bool), String>,
}

impl Painter {
    fn new() -> Painter {
        Painter {
            content: Vec::new(),
            fonts: Vec::new(),
            xobjects: Vec::new(),
            states: Vec::new(),
            font_names: HashMap::new(),
        }
    }

    fn op(&mut self, s: &str) {
        self.content.extend_from_slice(s.as_bytes());
        if !s.ends_with('\n') {
            self.content.push(b'\n');
        }
    }

    fn num(&mut self, v: f64) {
        self.content.extend_from_slice(format_real(round3(v)).as_bytes());
    }

    fn font_name(&mut self, key: (FontId, bool, bool), obj: ObjRef) -> String {
        if let Some(name) = self.font_names.get(&key) {
            return name.clone();
        }
        let name = format!("PF{}", self.fonts.len() + 1);
        self.fonts.push((name.clone(), obj));
        self.font_names.insert(key, name.clone());
        name
    }

    fn image_name(&mut self, id: &str, obj: ObjRef) -> String {
        for (name, existing) in &self.xobjects {
            if *existing == obj {
                return name.clone();
            }
        }
        let _ = id;
        let name = format!("PIm{}", self.xobjects.len() + 1);
        self.xobjects.push((name.clone(), obj));
        name
    }

    fn gstate(&mut self, b: &mut Builder, alpha: f64) -> Option<String> {
        if alpha >= 0.999 {
            return None;
        }
        let key = (alpha.clamp(0.0, 1.0) * 1000.0).round() as i64;
        for (name, _) in &self.states {
            if name == &format!("PGS{key}") {
                return Some(name.clone());
            }
        }
        let mut dict = Dict::new();
        dict.set("Type", "ExtGState");
        dict.set("ca", Obj::Real((key as f64) / 1000.0));
        dict.set("CA", Obj::Real((key as f64) / 1000.0));
        let obj = b.add(Obj::Dict(dict));
        let name = format!("PGS{key}");
        self.states.push((name.clone(), obj));
        Some(name)
    }
}

fn css_rgb(css: &str) -> Color {
    Color::from_css(css)
}

fn rgb_ops(c: Color) -> String {
    format!("{} {} {} rg {} {} {} RG", format_real(c.r), format_real(c.g), format_real(c.b), format_real(c.r), format_real(c.g), format_real(c.b))
}

/// Draws a single line of text in user space at (x, y) with rotation `angle_deg`
/// (counter-clockwise) plus tracking/hscale/italic options.
#[allow(clippy::too_many_arguments)]
fn draw_text_line(
    painter: &mut Painter,
    b: &mut Builder,
    font_cache: &mut HashMap<(FontId, bool, bool), ObjRef>,
    text: &str,
    x: f64,
    y: f64,
    size: f64,
    font: StdFont,
    color: Color,
    angle_deg: f64,
    hscale: f64,
    tracking: f64,
    italic: bool,
    underline: bool,
    opacity: f64,
) {
    if text.is_empty() {
        return;
    }
    let key = (font.base, font.bold, font.italic || italic);
    let obj = font_object(b, font_cache, font.base, font.bold, font.italic || italic);
    let name = painter.font_name(key, obj);
    let rad = angle_deg.to_radians();
    let cs = rad.cos();
    let sn = rad.sin();
    let t = if italic { (12.0f64).to_radians().tan() } else { 0.0 };
    let encoded = encode_pdf_text(text);
    let alpha_state = painter.gstate(b, opacity);
    let col = css_rgb(&format!("#{}", hex_of(color)));

    painter.op("q");
    if let Some(state) = &alpha_state {
        painter.op(&format!("/{state} gs"));
    }
    painter.op("BT");
    painter.op(&format!("/{} {} Tf", name, format_real(size)));
    if tracking != 0.0 {
        painter.op(&format!("{} Tc", format_real(tracking)));
    }
    if (hscale - 1.0).abs() > 1e-6 {
        painter.op(&format!("{} Tz", format_real(hscale * 100.0)));
    }
    painter.op(&rgb_ops(col));
    painter.op(&format!(
        "{} {} {} {} {} {} Tm",
        format_real(cs),
        format_real(sn),
        format_real(cs * t - sn),
        format_real(sn * t + cs),
        format_real(round3(x)),
        format_real(round3(y))
    ));
    painter.op(&format!("{} Tj", hex_string(&encoded)));
    painter.op("ET");
    painter.op("Q");

    if underline {
        let width = (styled_width(font, text, size, tracking, hscale)).max(0.0);
        let off = size * 0.12;
        let ox = sn * off;
        let oy = -cs * off;
        painter.op("q");
        if let Some(state) = &alpha_state {
            painter.op(&format!("/{state} gs"));
        }
        painter.op(&format!("{} {} {} RG {} w", format_real(col.r), format_real(col.g), format_real(col.b), format_real((size * 0.06).max(0.4))));
        painter.op(&format!(
            "{} {} m {} {} l S",
            format_real(round3(x + ox)),
            format_real(round3(y + oy)),
            format_real(round3(x + ox + cs * width)),
            format_real(round3(y + oy + sn * width))
        ));
        painter.op("Q");
    }
}

fn hex_of(c: Color) -> String {
    let r = (c.r * 255.0).round() as u32;
    let g = (c.g * 255.0).round() as u32;
    let b = (c.b * 255.0).round() as u32;
    format!("{:02x}{:02x}{:02x}", r.min(255), g.min(255), b.min(255))
}

pub fn styled_width(font: StdFont, text: &str, size: f64, tracking: f64, hscale: f64) -> f64 {
    let n = text.chars().count() as f64;
    (font.text_width(text, size) + tracking * n) * hscale
}

/// A Type1 base-14 font with WinAnsi encoding plus the Latin-2 glyph names the
/// UI needs (Polish text). Shared by user text and the demo documents.
pub fn standard_font_object(b: &mut Builder, base_font_name: &str) -> ObjRef {
    let mut differences: Vec<Obj> = Vec::new();
    differences.push(Obj::Int(1));
    for (_, _, name) in LATIN2.iter() {
        differences.push(Obj::Name(name.to_string()));
    }
    let mut encoding = Dict::new();
    encoding.set("Type", "Encoding");
    encoding.set("BaseEncoding", "WinAnsiEncoding");
    encoding.set("Differences", Obj::Array(differences));
    let mut dict = Dict::new();
    dict.set("Type", "Font");
    dict.set("Subtype", "Type1");
    dict.set("BaseFont", base_font_name);
    dict.set("Encoding", Obj::Dict(encoding));
    b.add(Obj::Dict(dict))
}

fn font_object(b: &mut Builder, cache: &mut HashMap<(FontId, bool, bool), ObjRef>, base: FontId, bold: bool, italic: bool) -> ObjRef {
    if let Some(obj) = cache.get(&(base, bold, italic)) {
        return *obj;
    }
    let std = StdFont::new(base, bold, italic);
    let mut differences: Vec<Obj> = Vec::new();
    differences.push(Obj::Int(1));
    for (_, _, name) in LATIN2.iter() {
        differences.push(Obj::Name(name.to_string()));
    }
    let mut encoding = Dict::new();
    encoding.set("Type", "Encoding");
    encoding.set("BaseEncoding", "WinAnsiEncoding");
    encoding.set("Differences", Obj::Array(differences));
    let mut dict = Dict::new();
    dict.set("Type", "Font");
    dict.set("Subtype", "Type1");
    dict.set("BaseFont", std.base_font_name());
    dict.set("Encoding", Obj::Dict(encoding));
    let obj = b.add(Obj::Dict(dict));
    cache.insert((base, bold, italic), obj);
    obj
}

fn utf16_be(text: &str) -> Vec<u8> {
    let mut out = vec![0xFE, 0xFF];
    for unit in text.encode_utf16() {
        out.push((unit >> 8) as u8);
        out.push((unit & 0xFF) as u8);
    }
    out
}

// ----------------------------------------------------------------- page views

#[derive(Clone, Copy, Debug)]
pub struct View {
    pub rotation: i64,
    pub uw: f64,
    pub uh: f64,
    pub vw: f64,
    pub vh: f64,
}

impl View {
    pub fn new(rotation: i64, uw: f64, uh: f64, origin_x: f64, origin_y: f64) -> View {
        let r = normalize_rotation(rotation);
        let (vw, vh) = if r == 90 || r == 270 { (uh, uw) } else { (uw, uh) };
        View { rotation: r, uw, uh, vw, vh }
    }

    /// Maps a visual point (origin top-left, y down) to PDF user space.
    pub fn to_user(&self, vx: f64, vy: f64) -> (f64, f64) {
        let vy = self.vh - vy;
        match self.rotation {
            90 => (self.uw - vy, vx),
            180 => (self.uw - vx, self.uh - vy),
            270 => (vy, self.uh - vx),
            _ => (vx, vy),
        }
    }

    pub fn height_at_rotation(&self, intrinsic_rotation: i64, uw: f64, uh: f64) -> f64 {
        let r = normalize_rotation(intrinsic_rotation);
        if r == 90 || r == 270 {
            uw
        } else {
            uh
        }
    }
}

// ------------------------------------------------------------------- builders

#[derive(Clone, Debug, Default)]
pub struct EncryptSpec {
    pub user_password: String,
    pub owner_password: String,
    pub permissions: i64,
    pub bits: usize,
    pub aes: bool,
}

pub struct BuildResult {
    pub bytes: Vec<u8>,
    pub warnings: Vec<String>,
}

/// Builds the final PDF of a document edited in the UI.
pub fn build_pdf<'a>(spec: &DocSpec, sources: &'a HashMap<String, Doc>, encrypt: Option<&EncryptSpec>, now: i64) -> Result<BuildResult, String> {
    let mut b = Builder::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut font_cache: HashMap<(FontId, bool, bool), ObjRef> = HashMap::new();
    let mut image_cache: HashMap<String, Option<ObjRef>> = HashMap::new();

    // ------------------------------------------------ page objects first
    struct PagePlan {
        page: ObjRef,
        view: View,
        intrinsic_rotation: i64,
        source_index: Option<usize>,
    }
    let mut plans: Vec<PagePlan> = Vec::new();
    let mut importers: HashMap<String, Importer<'a>> = HashMap::new();
    for item in &spec.pages {
        let mut dict = Dict::new();
        let mut intrinsic = 0i64;
        let (uw, uh) = (item.w, item.h);
        match &item.src {
            Some(src_id) => {
                let Some(doc) = sources.get(src_id) else {
                    return Err(format!("Brak źródła dla jednej ze stron ({src_id})."));
                };
                let pages = doc.pages();
                let Some(info) = pages.get(item.index.min(pages.len().saturating_sub(1))) else {
                    return Err("Nieprawidłowy numer strony źródłowej.".into());
                };
                let imp = importers.entry(src_id.clone()).or_insert_with(|| Importer::new(doc));
                let imported = import_page(&mut b, imp, info, &item.removed_file_annots);
                dict = imported;
                intrinsic = info.rotate;
            }
            None => {
                dict.set("Type", "Page");
                dict.set("MediaBox", Obj::Array(vec![0.into(), 0.into(), Obj::Real(uw), Obj::Real(uh)]));
            }
        }
        let media = dict
            .get("MediaBox")
            .and_then(|o| match o {
                Obj::Array(a) if a.len() == 4 => {
                    Some(crate::object::Rect::new(a[0].as_f64().unwrap_or(0.0), a[1].as_f64().unwrap_or(0.0), a[2].as_f64().unwrap_or(0.0), a[3].as_f64().unwrap_or(0.0)))
                }
                _ => None,
            })
            .unwrap_or(crate::object::Rect::new(0.0, 0.0, uw, uh));
        let rotation = normalize_rotation(intrinsic + normalize_rotation(item.rotation));
        dict.set("Rotate", rotation);
        let page = b.add_page(dict);
        plans.push(PagePlan {
            page,
            view: View::new(rotation, media.w, media.h, media.x, media.y),
            intrinsic_rotation: rotation,
            source_index: item.src.as_ref().map(|_| item.index),
        });
    }

    // ------------------------------------------------ paint overlays
    for (pos, item) in spec.pages.iter().enumerate() {
        let plan = &plans[pos];
        let mut painter = Painter::new();
        let view = plan.view;
        let box_x = b
            .get_dict(plan.page)
            .and_then(|d| d.get("MediaBox"))
            .and_then(|o| o.as_array())
            .map(|a| a[0].as_f64().unwrap_or(0.0))
            .unwrap_or(0.0);
        let box_y = b
            .get_dict(plan.page)
            .and_then(|d| d.get("MediaBox"))
            .and_then(|o| o.as_array())
            .map(|a| a[1].as_f64().unwrap_or(0.0))
            .unwrap_or(0.0);

        // 1) text boxes
        for text in &item.texts {
            if let Some(cover) = &text.cover {
                let (ax, ay) = view.to_user(cover.x, cover.y + cover.h);
                let (bx, by) = view.to_user(cover.x + cover.w, cover.y);
                let c = css_rgb(&cover.color);
                painter.op("q");
                painter.op(&rgb_ops(c));
                painter.op(&format!(
                    "{} {} {} {} re f",
                    format_real(round3(box_x + ax.min(bx))),
                    format_real(round3(box_y + ay.min(by))),
                    format_real(round3((bx - ax).abs())),
                    format_real(round3((by - ay).abs()))
                ));
                painter.op("Q");
            }
            let style = resolve_style(text);
            if text.text.trim().is_empty() {
                continue;
            }
            let color = css_rgb(&text.color);
            let lines: Vec<&str> = text.text.split('\n').map(|l| l.trim_end_matches('\r')).collect();
            let widths: Vec<f64> = lines
                .iter()
                .map(|line| styled_width(StdFont::new(text.font, text.bold, style.italic), line, style.size, style.tracking, style.hscale))
                .collect();
            let box_w = widths.iter().cloned().fold(0.0, f64::max);
            for (k, line) in lines.iter().enumerate() {
                if line.is_empty() {
                    continue;
                }
                let off = match style.align {
                    TextAlign::Center => (box_w - widths[k]) / 2.0,
                    TextAlign::Right => box_w - widths[k],
                    TextAlign::Left => 0.0,
                };
                let vx = text.x + off;
                let vy = text.y + baseline_offset(text.font, style.size, k, style.line_h) - style.rise;
                let (ux, uy) = view.to_user(vx, vy);
                draw_text_line(
                    &mut painter,
                    &mut b,
                    &mut font_cache,
                    line,
                    box_x + ux,
                    box_y + uy,
                    style.size,
                    StdFont::new(text.font, text.bold, style.italic),
                    color,
                    view.rotation as f64,
                    style.hscale,
                    style.tracking,
                    style.italic,
                    text.underline,
                    1.0,
                );
            }
        }

        // 2) images placed by the user
        for image in &item.images {
            let obj = image_cache
                .entry(image.id.clone())
                .or_insert_with(|| {
                    crate::image::embed_image(&image.mime, &image.bytes).map(|(dict, data, compress)| {
                        b.add_stream(dict, data, compress)
                    })
                })
                .clone();
            if let Some(obj) = obj {
                let name = painter.image_name(&image.id, obj);
                let (ux, uy) = view.to_user(image.x, image.y + image.h);
                let alpha_state = painter.gstate(&mut b, image.opacity);
                painter.op("q");
                if let Some(state) = &alpha_state {
                    painter.op(&format!("/{state} gs"));
                }
                let rad = (view.rotation as f64).to_radians();
                let (cs, sn) = (rad.cos(), rad.sin());
                painter.op(&format!(
                    "{} {} {} {} {} {} cm",
                    format_real(cs * image.w),
                    format_real(sn * image.w),
                    format_real(-sn * image.h),
                    format_real(cs * image.h),
                    format_real(round3(box_x + ux)),
                    format_real(round3(box_y + uy))
                ));
                painter.op(&format!("/{name} Do"));
                painter.op("Q");
            } else {
                warnings.push(format!("Nie udało się osadzić obrazu {}", image.id));
            }
        }

        // 3) watermark
        if let Some(wm) = &spec.wm {
            if wm.enabled && !wm.text.trim().is_empty() && wm_applies(wm, pos, spec.pages.len()) {
                let font = StdFont::new(wm.font, wm.bold, wm.italic);
                let tw = styled_width(font, &wm.text, wm.size, 0.0, 1.0);
                let a = wm.angle.to_radians();
                let lift = wm.size * 0.35;
                let vx = view.vw / 2.0 - (tw / 2.0) * a.cos() + lift * a.sin();
                let vy = view.vh / 2.0 - (tw / 2.0) * a.sin() - lift * a.cos();
                let (ux, uy) = view.to_user(vx, vy);
                draw_text_line(
                    &mut painter,
                    &mut b,
                    &mut font_cache,
                    &wm.text,
                    box_x + ux,
                    box_y + uy,
                    wm.size,
                    font,
                    css_rgb(&wm.color),
                    view.rotation as f64 + wm.angle,
                    1.0,
                    0.0,
                    wm.italic,
                    false,
                    wm.opacity,
                );
            }
        }

        // 4) header / footer stamps
        if spec.hf.enabled {
            let items = stamps_for(&spec.hf, spec, pos, now);
            for it in &items {
                draw_stamp(
                    &mut painter,
                    &mut b,
                    &mut font_cache,
                    it,
                    &spec.hf,
                    &view,
                    box_x,
                    box_y,
                );
            }
        }

        // finish content stream
        if !painter.content.is_empty() {
            let stream = b.add_content(painter.content.clone());
            let existing = b.get_dict(plan.page).and_then(|d| d.get("Contents")).cloned();
            let contents = match existing {
                Some(Obj::Array(mut items)) => {
                    items.push(Obj::Ref(stream));
                    Obj::Array(items)
                }
                Some(other) => Obj::Array(vec![other, Obj::Ref(stream)]),
                None => Obj::Ref(stream),
            };
            b.update_dict(plan.page, |d| d.set("Contents", contents));
        }

        // resources: merge our fonts / images / states into the page dictionary
        if !painter.fonts.is_empty() || !painter.xobjects.is_empty() || !painter.states.is_empty() {
            let mut resources = b.get_dict(plan.page).and_then(|d| d.get_dict("Resources")).cloned().unwrap_or_default();
            let mut fonts_dict = resources.get_dict("Font").cloned().unwrap_or_default();
            for (name, obj) in &painter.fonts {
                fonts_dict.set(name, Obj::Ref(*obj));
            }
            if !fonts_dict.is_empty() {
                resources.set("Font", Obj::Dict(fonts_dict));
            }
            let mut xobj = resources.get_dict("XObject").cloned().unwrap_or_default();
            for (name, obj) in &painter.xobjects {
                xobj.set(name, Obj::Ref(*obj));
            }
            if !xobj.is_empty() {
                resources.set("XObject", Obj::Dict(xobj));
            }
            let mut gs = resources.get_dict("ExtGState").cloned().unwrap_or_default();
            for (name, obj) in &painter.states {
                gs.set(name, Obj::Ref(*obj));
            }
            if !gs.is_empty() {
                resources.set("ExtGState", Obj::Dict(gs));
            }
            b.update_dict(plan.page, |d| d.set("Resources", Obj::Dict(resources)));
        }

        // 5) annotations & form fields
        if !item.annots.is_empty() {
            let refs = add_annotations(&mut b, plan.page, &view, box_x, box_y, &item.annots);
            let mut existing = b.get_dict(plan.page).and_then(|d| d.get("Annots")).and_then(|o| o.as_array()).map(|a| a.to_vec()).unwrap_or_default();
            for r in refs {
                existing.push(Obj::Ref(r));
            }
            b.update_dict(plan.page, |d| d.set("Annots", Obj::Array(existing)));
        }
        if !item.fields.is_empty() {
            let refs = add_form_fields(&mut b, plan.page, &view, box_x, box_y, &item.fields, &mut font_cache);
            let mut existing = b.get_dict(plan.page).and_then(|d| d.get("Annots")).and_then(|o| o.as_array()).map(|a| a.to_vec()).unwrap_or_default();
            for r in refs {
                existing.push(Obj::Ref(r));
            }
            b.update_dict(plan.page, |d| d.set("Annots", Obj::Array(existing)));
        }
    }

    // ------------------------------------------------ links (need page refs)
    let page_refs: Vec<ObjRef> = plans.iter().map(|p| p.page).collect();
    for (pos, item) in spec.pages.iter().enumerate() {
        if item.links.is_empty() {
            continue;
        }
        let plan = &plans[pos];
        let view = plan.view;
        let box_x = b
            .get_dict(plan.page)
            .and_then(|d| d.get("MediaBox"))
            .and_then(|o| o.as_array())
            .map(|a| a[0].as_f64().unwrap_or(0.0))
            .unwrap_or(0.0);
        let box_y = b
            .get_dict(plan.page)
            .and_then(|d| d.get("MediaBox"))
            .and_then(|o| o.as_array())
            .map(|a| a[1].as_f64().unwrap_or(0.0))
            .unwrap_or(0.0);
        let mut annots = b.get_dict(plan.page).and_then(|d| d.get("Annots")).and_then(|o| o.as_array()).map(|a| a.to_vec()).unwrap_or_default();
        for link in &item.links {
            let (ax, ay) = view.to_user(link.x, link.y + link.h);
            let (bx, by) = view.to_user(link.x + link.w, link.y);
            let rect = Obj::Array(vec![
                Obj::Real(round3(box_x + ax.min(bx))),
                Obj::Real(round3(box_y + ay.min(by))),
                Obj::Real(round3(box_x + ax.max(bx))),
                Obj::Real(round3(box_y + ay.max(by))),
            ]);
            let action = if let Some(url) = &link.url {
                Obj::Dict(Dict::new().with("Type", "Action").with("S", "URI").with("URI", Obj::Str(url.clone().into_bytes())))
            } else if let Some(page_no) = link.page {
                if let Some(target) = page_refs.get(page_no.saturating_sub(1)) {
                    Obj::Dict(
                        Dict::new()
                            .with("Type", "Action")
                            .with("S", "GoTo")
                            .with("D", Obj::Array(vec![Obj::Ref(*target), Obj::Name("Fit".into())])),
                    )
                } else {
                    continue;
                }
            } else {
                continue;
            };
            let mut dict = Dict::new();
            dict.set("Type", "Annot");
            dict.set("Subtype", "Link");
            dict.set("Rect", rect);
            dict.set("Border", Obj::Array(vec![0.into(), 0.into(), 0.into()]));
            dict.set("A", action);
            let annot = b.add(Obj::Dict(dict));
            annots.push(Obj::Ref(annot));
        }
        b.update_dict(plan.page, |d| d.set("Annots", Obj::Array(annots)));
    }

    finalize_acroform(&mut b);

    // ------------------------------------------------ metadata & outline
    let mut info = Dict::new();
    info.set("Title", pdf_text_string(&spec.title));
    info.set("Producer", pdf_text_string("PdfForge"));
    info.set("Creator", pdf_text_string(if spec.creator.is_empty() { "PdfForge" } else { &spec.creator }));
    if !spec.author.is_empty() {
        info.set("Author", pdf_text_string(&spec.author));
    }
    if !spec.subject.is_empty() {
        info.set("Subject", pdf_text_string(&spec.subject));
    }
    if !spec.keywords.is_empty() {
        info.set("Keywords", pdf_text_string(&spec.keywords));
    }
    info.set("CreationDate", pdf_date(now));
    info.set("ModDate", pdf_date(now));
    b.info = Some(b.add(Obj::Dict(info)));

    // encryption
    if let Some(enc) = encrypt {
        let file_id: Vec<u8> = {
            let mut seed = Vec::new();
            seed.extend_from_slice(spec.name.as_bytes());
            seed.extend_from_slice(&now.to_le_bytes());
            seed.extend_from_slice(&b.objects.len().to_le_bytes());
            crypto::md5(&seed).to_vec()
        };
        b.file_id = file_id.clone();
        let (dict, handler) = crypto::make_handler(&enc.user_password, &enc.owner_password, enc.permissions, enc.bits, enc.aes, &file_id);
        b.encrypt = Some((dict, handler));
    }

    Ok(BuildResult { bytes: b.to_bytes(), warnings })
}

fn wm_applies(wm: &Watermark, pos: usize, count: usize) -> bool {
    let p = pos + 1;
    let from = if wm.range_from > 0 { wm.range_from } else { 1 };
    let to = if wm.range_to > 0 { wm.range_to.min(count) } else { count };
    p >= from && p <= to
}

pub struct ResolvedStyle {
    pub size: f64,
    pub rise: f64,
    pub line_h: f64,
    pub tracking: f64,
    pub hscale: f64,
    pub italic: bool,
    pub align: TextAlign,
}

pub fn resolve_style(text: &TextEdit) -> ResolvedStyle {
    let (size, rise) = match text.script {
        TextScript::Super => (text.size * 0.65, text.size * 0.34),
        TextScript::Sub => (text.size * 0.65, -text.size * 0.12),
        TextScript::Normal => (text.size, 0.0),
    };
    ResolvedStyle {
        size,
        rise,
        line_h: if text.line_h > 0.0 { text.line_h } else { 1.2 },
        tracking: text.tracking,
        hscale: text.hscale / 100.0,
        italic: text.italic,
        align: text.align,
    }
}

pub fn baseline_offset(font: FontId, size: f64, k: usize, line_h: f64) -> f64 {
    size * (baseline(font) + (line_h - 1.0) / 2.0) + k as f64 * size * line_h
}

fn draw_stamp(
    painter: &mut Painter,
    b: &mut Builder,
    font_cache: &mut HashMap<(FontId, bool, bool), ObjRef>,
    item: &StampItem,
    hf: &HFSettings,
    view: &View,
    box_x: f64,
    box_y: f64,
) {
    let font_id = item.font.unwrap_or(hf.font);
    let bold = item.bold.unwrap_or(hf.bold);
    let underline = item.underline.unwrap_or(hf.underline);
    let opacity = item.opacity.unwrap_or(hf.opacity);
    let size = item.size.unwrap_or(hf.size);
    let font = StdFont::new(font_id, bold, false);
    let mt = item.margin_v.unwrap_or(hf.margin_top) * IN;
    let mb = item.margin_v.unwrap_or(hf.margin_bottom) * IN;
    let ml = item.margin_h.unwrap_or(hf.margin_left) * IN;
    let mr = item.margin_h.unwrap_or(hf.margin_right) * IN;
    let tw = styled_width(font, &item.text, size, 0.0, 1.0);
    let vx = match item.align {
        Align::Left => ml,
        Align::Right => view.vw - mr - tw,
        Align::Center => ml + (view.vw - ml - mr - tw) / 2.0,
    };
    let vy = match item.zone {
        Zone::Header => view.vh - mt - baseline(font_id) * size,
        Zone::Footer => mb + (1.0 - baseline(font_id)) * size,
    };
    let (ux, uy) = view.to_user(vx, vy);
    let color = css_rgb(item.color.as_deref().unwrap_or(&hf.color));
    draw_text_line(
        painter,
        b,
        font_cache,
        &item.text,
        box_x + ux,
        box_y + uy,
        size,
        font,
        color,
        view.rotation as f64,
        1.0,
        0.0,
        false,
        underline,
        opacity,
    );
}

// ---------------------------------------------------------------- annotations

fn add_annotations(b: &mut Builder, page: ObjRef, view: &View, box_x: f64, box_y: f64, annots: &[Annot]) -> Vec<ObjRef> {
    let mut out = Vec::new();
    for a in annots {
        let color = css_rgb(&a.color);
        let op = a.opacity.clamp(0.05, 1.0);
        let bw = a.width.max(0.5);
        let user = |vx: f64, vy: f64| -> (f64, f64) {
            let (ux, uy) = view.to_user(vx, vy);
            (box_x + ux, box_y + uy)
        };
        let mut base = Dict::new();
        base.set("Type", "Annot");
        base.set("F", 4i64);
        base.set("C", Obj::Array(vec![Obj::Real(color.r), Obj::Real(color.g), Obj::Real(color.b)]));
        base.set("CA", Obj::Real(op));
        base.set("Contents", Obj::Str(utf16_be(&a.text)));
        base.set("T", Obj::Str(utf16_be(if a.author.is_empty() { "PdfForge" } else { &a.author })));
        let ts = if a.ts > 0 { a.ts } else { 0 };
        base.set("M", pdf_date(ts));
        base.set("CreationDate", pdf_date(ts));
        base.set("NM", Obj::Str(a.id.clone().into_bytes()));
        base.set("P", Obj::Ref(page));

        let mut dict = base.clone();
        let col_ops = format!("{} {} {}", format_real(color.r), format_real(color.g), format_real(color.b));

        match a.kind {
            AnnotKind::Highlight | AnnotKind::Underline | AnnotKind::Strike => {
                let quads = if a.quads.is_empty() { vec![(a.x, a.y, a.w, a.h)] } else { a.quads.clone() };
                let mut all: Vec<(f64, f64)> = Vec::new();
                let mut quad_points: Vec<f64> = Vec::new();
                let mut content = String::from("/GS gs\n");
                if a.kind == AnnotKind::Highlight {
                    content.push_str(&format!("{col_ops} rg\n"));
                } else {
                    content.push_str(&format!("{col_ops} RG {} w\n", format_real(bw)));
                }
                for (qx, qy, qw, qh) in quads {
                    let tl = user(qx, qy);
                    let tr = user(qx + qw, qy);
                    let bl = user(qx, qy + qh);
                    let br = user(qx + qw, qy + qh);
                    all.extend([tl, tr, bl, br]);
                    quad_points.extend([tl.0, tl.1, tr.0, tr.1, bl.0, bl.1, br.0, br.1]);
                    if a.kind == AnnotKind::Highlight {
                        content.push_str(&format!(
                            "{} {} m {} {} l {} {} l {} {} l h f\n",
                            format_real(round3(tl.0)),
                            format_real(round3(tl.1)),
                            format_real(round3(tr.0)),
                            format_real(round3(tr.1)),
                            format_real(round3(br.0)),
                            format_real(round3(br.1)),
                            format_real(round3(bl.0)),
                            format_real(round3(bl.1))
                        ));
                    } else {
                        let f = if a.kind == AnnotKind::Underline { 0.9 } else { 0.55 };
                        let p1 = user(qx, qy + qh * f);
                        let p2 = user(qx + qw, qy + qh * f);
                        content.push_str(&format!(
                            "{} {} m {} {} l S\n",
                            format_real(round3(p1.0)),
                            format_real(round3(p1.1)),
                            format_real(round3(p2.0)),
                            format_real(round3(p2.1))
                        ));
                    }
                }
                let (x0, y0, x1, y1) = bounds(&all);
                let rect = vec![x0 - bw, y0 - bw, x1 + bw, y1 + bw];
                dict.set(
                    "Subtype",
                    match a.kind {
                        AnnotKind::Highlight => "Highlight",
                        AnnotKind::Underline => "Underline",
                        _ => "StrikeOut",
                    },
                );
                dict.set("Rect", Obj::Array(rect.iter().map(|v| Obj::Real(round3(*v))).collect()));
                dict.set("QuadPoints", Obj::Array(quad_points.iter().map(|v| Obj::Real(round3(*v))).collect()));
                let ap = appearance_stream(b, &content, &rect, op, a.kind == AnnotKind::Highlight);
                dict.set("AP", Obj::Dict(Dict::new().with("N", Obj::Ref(ap))));
            }
            AnnotKind::Rect | AnnotKind::Ellipse => {
                let p1 = user(a.x, a.y);
                let p2 = user(a.x + a.w, a.y + a.h);
                let (x0, y0, x1, y1) = bounds(&[p1, p2]);
                let h = bw / 2.0;
                let rect = vec![x0 - h, y0 - h, x1 + h, y1 + h];
                let mut content = format!("/GS gs\n{col_ops} RG {} w\n", format_real(bw));
                if a.kind == AnnotKind::Rect {
                    content.push_str(&format!(
                        "{} {} {} {} re S\n",
                        format_real(round3(x0)),
                        format_real(round3(y0)),
                        format_real(round3(x1 - x0)),
                        format_real(round3(y1 - y0))
                    ));
                } else {
                    let k = 0.5522847498;
                    let cx = (x0 + x1) / 2.0;
                    let cy = (y0 + y1) / 2.0;
                    let rx = (x1 - x0) / 2.0;
                    let ry = (y1 - y0) / 2.0;
                    content.push_str(&format!(
                        "{} {} m {} {} {} {} {} {} c {} {} {} {} {} {} c {} {} {} {} {} {} c {} {} {} {} {} {} c S\n",
                        format_real(round3(cx + rx)),
                        format_real(round3(cy)),
                        format_real(round3(cx + rx)),
                        format_real(round3(cy + ry * k)),
                        format_real(round3(cx + rx * k)),
                        format_real(round3(cy + ry)),
                        format_real(round3(cx)),
                        format_real(round3(cy + ry)),
                        format_real(round3(cx - rx * k)),
                        format_real(round3(cy + ry)),
                        format_real(round3(cx - rx)),
                        format_real(round3(cy + ry * k)),
                        format_real(round3(cx - rx)),
                        format_real(round3(cy)),
                        format_real(round3(cx - rx)),
                        format_real(round3(cy - ry * k)),
                        format_real(round3(cx - rx * k)),
                        format_real(round3(cy - ry)),
                        format_real(round3(cx)),
                        format_real(round3(cy - ry)),
                        format_real(round3(cx + rx * k)),
                        format_real(round3(cy - ry)),
                        format_real(round3(cx + rx)),
                        format_real(round3(cy - ry * k)),
                        format_real(round3(cx + rx)),
                        format_real(round3(cy))
                    ));
                }
                dict.set("Subtype", if a.kind == AnnotKind::Rect { "Square" } else { "Circle" });
                dict.set("Rect", Obj::Array(rect.iter().map(|v| Obj::Real(round3(*v))).collect()));
                dict.set("RD", Obj::Array(vec![Obj::Real(h), Obj::Real(h), Obj::Real(h), Obj::Real(h)]));
                dict.set("BS", Obj::Dict(Dict::new().with("W", Obj::Real(bw)).with("S", "S")));
                let ap = appearance_stream(b, &content, &rect, op, false);
                dict.set("AP", Obj::Dict(Dict::new().with("N", Obj::Ref(ap))));
            }
            AnnotKind::Line | AnnotKind::Arrow if a.points.len() >= 2 => {
                let pa = a.points[0];
                let pb = a.points[a.points.len() - 1];
                let aa = user(pa.0, pa.1);
                let bb = user(pb.0, pb.1);
                let head = if a.kind == AnnotKind::Arrow { 5.0 + bw * 2.2 } else { 0.0 };
                let pad = bw + head;
                let (x0, y0, x1, y1) = bounds(&[aa, bb]);
                let rect = vec![x0 - pad, y0 - pad, x1 + pad, y1 + pad];
                let mut content = format!(
                    "/GS gs\n{col_ops} RG {} w 1 J 1 j\n{} {} m {} {} l S\n",
                    format_real(bw),
                    format_real(round3(aa.0)),
                    format_real(round3(aa.1)),
                    format_real(round3(bb.0)),
                    format_real(round3(bb.1))
                );
                if head > 0.0 {
                    let ang = (aa.1 - bb.1).atan2(aa.0 - bb.0);
                    let w1 = (bb.0 + head * (ang + 0.45).cos(), bb.1 + head * (ang + 0.45).sin());
                    let w2 = (bb.0 + head * (ang - 0.45).cos(), bb.1 + head * (ang - 0.45).sin());
                    content.push_str(&format!(
                        "{} {} m {} {} l {} {} l S\n",
                        format_real(round3(w1.0)),
                        format_real(round3(w1.1)),
                        format_real(round3(bb.0)),
                        format_real(round3(bb.1)),
                        format_real(round3(w2.0)),
                        format_real(round3(w2.1))
                    ));
                }
                dict.set("Subtype", "Line");
                dict.set("Rect", Obj::Array(rect.iter().map(|v| Obj::Real(round3(*v))).collect()));
                dict.set(
                    "L",
                    Obj::Array(vec![Obj::Real(round3(aa.0)), Obj::Real(round3(aa.1)), Obj::Real(round3(bb.0)), Obj::Real(round3(bb.1))]),
                );
                dict.set(
                    "LE",
                    Obj::Array(vec![Obj::Name("None".into()), Obj::Name(if a.kind == AnnotKind::Arrow { "OpenArrow".into() } else { "None".into() })]),
                );
                dict.set("BS", Obj::Dict(Dict::new().with("W", Obj::Real(bw)).with("S", "S")));
                let ap = appearance_stream(b, &content, &rect, op, false);
                dict.set("AP", Obj::Dict(Dict::new().with("N", Obj::Ref(ap))));
            }
            AnnotKind::Ink | AnnotKind::Line | AnnotKind::Arrow if a.points.len() >= 2 => {
                let pts: Vec<(f64, f64)> = a.points.iter().map(|p| user(p.0, p.1)).collect();
                let (x0, y0, x1, y1) = bounds(&pts);
                let rect = vec![x0 - bw, y0 - bw, x1 + bw, y1 + bw];
                let mut content = format!("/GS gs\n{col_ops} RG {} w 1 J 1 j\n", format_real(bw));
                for (i, p) in pts.iter().enumerate() {
                    content.push_str(&format!(
                        "{} {} {}\n",
                        format_real(round3(p.0)),
                        format_real(round3(p.1)),
                        if i == 0 { "m" } else { "l" }
                    ));
                }
                content.push_str("S\n");
                dict.set("Subtype", "Ink");
                dict.set("Rect", Obj::Array(rect.iter().map(|v| Obj::Real(round3(*v))).collect()));
                let flat: Vec<Obj> = pts.iter().flat_map(|p| vec![Obj::Real(round3(p.0)), Obj::Real(round3(p.1))]).collect();
                dict.set("InkList", Obj::Array(vec![Obj::Array(flat)]));
                dict.set("BS", Obj::Dict(Dict::new().with("W", Obj::Real(bw)).with("S", "S")));
                let ap = appearance_stream(b, &content, &rect, op, false);
                dict.set("AP", Obj::Dict(Dict::new().with("N", Obj::Ref(ap))));
            }
            _ => {
                // note: speech bubble icon
                let p1 = user(a.x, a.y);
                let p2 = user(a.x + 20.0, a.y + 20.0);
                let (x0, y0, x1, y1) = bounds(&[p1, p2]);
                let rect = vec![x0, y0, x1, y1];
                let w = x1 - x0;
                let h = y1 - y0;
                let bx = x0 + w * 0.06;
                let bw2 = w * 0.88;
                let by = y0 + h * 0.26;
                let bh = h * 0.7;
                let mut content = format!(
                    "/GS gs\n{col_ops} rg 1 1 1 RG 0.9 w\n{} {} {} {} re B\n{col_ops} rg 1 1 1 RG 0.9 w\n{} {} m {} {} l {} {} l f\n1 1 1 rg\n",
                    format_real(round3(bx)),
                    format_real(round3(by)),
                    format_real(round3(bw2)),
                    format_real(round3(bh)),
                    format_real(round3(x0 + w * 0.22)),
                    format_real(round3(by + 0.5)),
                    format_real(round3(x0 + w * 0.22)),
                    format_real(round3(y0 + h * 0.03)),
                    format_real(round3(x0 + w * 0.46)),
                    format_real(round3(by + 0.5))
                );
                for f in [0.28f64, 0.5, 0.72] {
                    content.push_str(&format!(
                        "{} {} 1.6 1.6 re f\n",
                        format_real(round3(x0 + w * f)),
                        format_real(round3(by + bh * 0.5 - 0.8))
                    ));
                }
                dict.set("Subtype", "Text");
                dict.set("Rect", Obj::Array(rect.iter().map(|v| Obj::Real(round3(*v))).collect()));
                dict.set("Name", "Comment");
                dict.set("Open", false);
                let ap = appearance_stream(b, &content, &rect, 1.0, false);
                dict.set("AP", Obj::Dict(Dict::new().with("N", Obj::Ref(ap))));
            }
        }

        if a.resolved {
            dict.set("State", Obj::Str(b"Completed".to_vec()));
            dict.set("StateModel", Obj::Str(b"Review".to_vec()));
        }

        let annot = b.add(Obj::Dict(dict.clone()));
        out.push(annot);

        // replies as annotation threads
        for reply in &a.replies {
            let rect_arr = dict.get_array("Rect").map(|r| r.to_vec()).unwrap_or_default();
            let x = rect_arr.first().and_then(|o| o.as_f64()).unwrap_or(0.0);
            let y = rect_arr.get(1).and_then(|o| o.as_f64()).unwrap_or(0.0);
            let mut rd = Dict::new();
            rd.set("Type", "Annot");
            rd.set("Subtype", "Text");
            rd.set("Rect", Obj::Array(vec![Obj::Real(x), Obj::Real(y), Obj::Real(x + 18.0), Obj::Real(y + 18.0)]));
            rd.set("Contents", Obj::Str(utf16_be(&reply.text)));
            rd.set("T", Obj::Str(utf16_be(if reply.author.is_empty() { "PdfForge" } else { &reply.author })));
            rd.set("M", pdf_date(reply.ts));
            rd.set("NM", Obj::Str(reply.id.clone().into_bytes()));
            rd.set("IRT", Obj::Ref(annot));
            rd.set("RT", "R");
            rd.set("F", 28i64);
            rd.set("P", Obj::Ref(page));
            rd.set("Name", "Comment");
            let reply_ref = b.add(Obj::Dict(rd));
            out.push(reply_ref);
        }
    }
    out
}

fn bounds(points: &[(f64, f64)]) -> (f64, f64, f64, f64) {
    let mut min_x = f64::MAX;
    let mut min_y = f64::MAX;
    let mut max_x = f64::MIN;
    let mut max_y = f64::MIN;
    for (x, y) in points {
        min_x = min_x.min(*x);
        min_y = min_y.min(*y);
        max_x = max_x.max(*x);
        max_y = max_y.max(*y);
    }
    if points.is_empty() {
        (0.0, 0.0, 0.0, 0.0)
    } else {
        (min_x, min_y, max_x, max_y)
    }
}

fn appearance_stream(b: &mut Builder, content: &str, rect: &[f64], opacity: f64, multiply: bool) -> ObjRef {
    let mut gs = Dict::new();
    gs.set("Type", "ExtGState");
    gs.set("ca", Obj::Real(opacity));
    gs.set("CA", Obj::Real(opacity));
    gs.set("BM", if multiply { "Multiply" } else { "Normal" });
    let mut resources = Dict::new();
    resources.set("ExtGState", Obj::Dict(Dict::new().with("GS", Obj::Dict(gs))));
    let mut dict = Dict::new();
    dict.set("Type", "XObject");
    dict.set("Subtype", "Form");
    dict.set(
        "BBox",
        Obj::Array(vec![
            Obj::Real(round3(rect[0])),
            Obj::Real(round3(rect[1])),
            Obj::Real(round3(rect[2])),
            Obj::Real(round3(rect[3])),
        ]),
    );
    dict.set("Resources", Obj::Dict(resources));
    b.add_stream(dict, content.as_bytes().to_vec(), true)
}

// ---------------------------------------------------------------- form fields

fn add_form_fields(
    b: &mut Builder,
    page: ObjRef,
    view: &View,
    box_x: f64,
    box_y: f64,
    fields: &[FormFieldDef],
    font_cache: &mut HashMap<(FontId, bool, bool), ObjRef>,
) -> Vec<ObjRef> {
    let mut out = Vec::new();
    // one font for all widget appearances
    let font = font_object(b, font_cache, FontId::Arial, false, false);
    let mut font_name_cache: HashMap<u32, String> = HashMap::new();
    let mut resources = Dict::new();
    resources.set("Font", Obj::Dict(Dict::new().with("Helv", Obj::Ref(font))));

    let mut used_names: BTreeSet<String> = BTreeSet::new();
    for f in fields {
        let mut name = f.name.clone();
        let mut n = 2;
        while used_names.contains(&name) {
            name = format!("{}_{n}", f.name);
            n += 1;
        }
        used_names.insert(name.clone());

        let (x0, y0) = view.to_user(f.x, f.y + f.h);
        let (x1, y1) = view.to_user(f.x + f.w, f.y);
        let rect = [
            box_x + x0.min(x1),
            box_y + y0.min(y1),
            box_x + x0.max(x1),
            box_y + y0.max(y1),
        ];
        let rot = view.rotation as i64;

        let mut widget = Dict::new();
        widget.set("Type", "Annot");
        widget.set("Subtype", "Widget");
        widget.set("Rect", Obj::Array(rect.iter().map(|v| Obj::Real(round3(*v))).collect()));
        widget.set("F", 4i64);
        widget.set("P", Obj::Ref(page));
        if !f.tooltip.is_empty() {
            widget.set("TU", Obj::Str(utf16_be(&f.tooltip)));
        } else if !f.name.is_empty() {
            widget.set("TU", Obj::Str(utf16_be(&f.name)));
        }
        widget.set(
            "MK",
            Obj::Dict(
                Dict::new()
                    .with("BG", color_array(&f.fill))
                    .with("BC", color_array(&f.border_color)),
            ),
        );
        widget.set("BS", Obj::Dict(Dict::new().with("W", Obj::Real(if f.border { 1.0 } else { 0.0 })).with("S", "S")));
        widget.set("DA", Obj::Str(format!("/Helv {} Tf {} rg", format_real(f.font_size), cmyk_free(&f.text_color)).into_bytes()));

        let appearance = |b: &mut Builder, content: String| -> ObjRef {
            let mut dict = Dict::new();
            dict.set("Type", "XObject");
            dict.set("Subtype", "Form");
            dict.set(
                "BBox",
                Obj::Array(vec![
                    Obj::Real(0.0),
                    Obj::Real(0.0),
                    Obj::Real(round3(rect[2] - rect[0])),
                    Obj::Real(round3(rect[3] - rect[1])),
                ]),
            );
            // rotate the appearance so it reads upright on rotated pages
            if rot != 0 {
                let (w, h) = (rect[2] - rect[0], rect[3] - rect[1]);
                let matrix = match rot {
                    90 => vec![0.0, 1.0, -1.0, 0.0, h, 0.0],
                    180 => vec![-1.0, 0.0, 0.0, -1.0, w, h],
                    270 => vec![0.0, -1.0, 1.0, 0.0, 0.0, w],
                    _ => vec![1.0, 0.0, 0.0, 1.0, 0.0, 0.0],
                };
                dict.set("Matrix", Obj::Array(matrix.iter().map(|v| Obj::Real(*v)).collect()));
            }
            dict.set("Resources", Obj::Dict(resources.clone()));
            b.add_stream(dict, content.into_bytes(), true)
        };

        let mut field = Dict::new();
        field.set("T", Obj::Str(utf16_be(&name)));
        field.set("Ff", Obj::Int(flags_for(f)));
        field.set("V", pdf_text_string(&f.value));
        field.set("FT", match f.kind {
            FieldType::Text => "Tx",
            FieldType::Checkbox => "Btn",
            FieldType::Radio => "Btn",
            FieldType::Dropdown => "Ch",
            FieldType::List => "Ch",
            FieldType::Button => "Btn",
            FieldType::Signature => "Sig",
        });
        if f.required {
            field.set("Ff", Obj::Int(flags_for(f) | 2));
        }
        if f.read_only {
            field.set("Ff", Obj::Int(flags_for(f) | 1));
        }

        match f.kind {
            FieldType::Text => {
                let mut content = String::new();
                content.push_str("q ");
                content.push_str(&format!("{} rg\n", color_ops(&f.fill)));
                content.push_str(&format!("0 0 {} {} re f\n", format_real(round3(rect[2] - rect[0])), format_real(round3(rect[3] - rect[1]))));
                if f.border {
                    content.push_str(&format!("{} RG 1 w 0.5 0.5 {} {} re S\n", color_ops(&f.border_color), format_real(round3(rect[2] - rect[0] - 1.0)), format_real(round3(rect[3] - rect[1] - 1.0))));
                }
                content.push_str(&format!("BT /Helv {} Tf {} rg 3 {} Td ", format_real(f.font_size), color_ops(&f.text_color), format_real(round3((rect[3] - rect[1]) / 2.0 - f.font_size * 0.35))));
                let shown = if f.password {
                    "•".repeat(f.value.chars().count())
                } else if f.multiline {
                    f.value.lines().next().unwrap_or("").to_string()
                } else {
                    f.value.clone()
                };
                content.push_str(&format!("{} Tj ET Q", hex_string(&encode_pdf_text(&shown))));
                let ap = appearance(b, content);
                widget.set("AP", Obj::Dict(Dict::new().with("N", Obj::Ref(ap))));
            }
            FieldType::Checkbox | FieldType::Radio => {
                let mut content = String::new();
                content.push_str(&format!("q {} rg\n", color_ops(&f.fill)));
                content.push_str(&format!("0 0 {} {} re f\n", format_real(round3(rect[2] - rect[0])), format_real(round3(rect[3] - rect[1]))));
                if f.border {
                    content.push_str(&format!("{} RG 1 w 0.5 0.5 {} {} re S\n", color_ops(&f.border_color), format_real(round3(rect[2] - rect[0] - 1.0)), format_real(round3(rect[3] - rect[1] - 1.0))));
                }
                content.push_str("Q\n");
                let off = appearance(b, content.clone());
                // checked: a filled square (checkbox) or a dot (radio)
                let mut checked_content = content.clone();
                let w = (rect[2] - rect[0]).max(4.0);
                let h = (rect[3] - rect[1]).max(4.0);
                if f.kind == FieldType::Checkbox {
                    checked_content.push_str(&format!(
                        "q {} rg {} {} {} {} re f Q\n",
                        color_ops(&f.text_color),
                        format_real(round3(w * 0.18)),
                        format_real(round3(h * 0.18)),
                        format_real(round3(w * 0.64)),
                        format_real(round3(h * 0.64))
                    ));
                } else {
                    checked_content.push_str(&format!(
                        "q {} rg {} {} m {} {} {} {} {} {} c f Q\n",
                        color_ops(&f.text_color),
                        format_real(round3(w * 0.2)),
                        format_real(round3(h * 0.5)),
                        format_real(round3(w * 0.2)),
                        format_real(round3(h * 0.72)),
                        format_real(round3(w * 0.8)),
                        format_real(round3(h * 0.72)),
                        format_real(round3(w * 0.8)),
                        format_real(round3(h * 0.2))
                    ));
                }
                let on = appearance(b, checked_content);
                let ap = Dict::new().with("N", Obj::Dict(Dict::new().with("Off", Obj::Ref(off)).with(f.export_value.as_str(), Obj::Ref(on))));
                widget.set("AP", Obj::Dict(ap));
                widget.set("AS", if f.checked { f.export_value.clone() } else { "Off".into() });
                if f.kind == FieldType::Radio {
                    field.set("V", if f.checked { f.export_value.clone() } else { "Off".into() });
                } else {
                    let flag = if f.checked { f.export_value.clone() } else { "Off".into() };
                    field.set("V", Obj::Name(flag));
                }
            }
            FieldType::Dropdown | FieldType::List => {
                let mut content = String::new();
                content.push_str(&format!("q {} rg\n", color_ops(&f.fill)));
                content.push_str(&format!("0 0 {} {} re f\n", format_real(round3(rect[2] - rect[0])), format_real(round3(rect[3] - rect[1]))));
                if f.border {
                    content.push_str(&format!("{} RG 1 w 0.5 0.5 {} {} re S\n", color_ops(&f.border_color), format_real(round3(rect[2] - rect[0] - 1.0)), format_real(round3(rect[3] - rect[1] - 1.0))));
                }
                content.push_str(&format!(
                    "BT /Helv {} Tf {} rg 3 {} Td {} Tj ET\n",
                    format_real(f.font_size),
                    color_ops(&f.text_color),
                    format_real(round3((rect[3] - rect[1]) / 2.0 - f.font_size * 0.35)),
                    hex_string(&encode_pdf_text(&f.value))
                ));
                if f.kind == FieldType::Dropdown {
                    content.push_str(&format!(
                        "q {} rg {} {} {} {} re f Q\n",
                        color_ops(&f.border_color),
                        format_real(round3(rect[2] - rect[0] - 12.0)),
                        format_real(round3((rect[3] - rect[1]) / 2.0 - 2.0)),
                        format_real(6.0),
                        format_real(4.0)
                    ));
                }
                content.push_str("Q\n");
                let ap = appearance(b, content);
                widget.set("AP", Obj::Dict(Dict::new().with("N", Obj::Ref(ap))));
                field.set(
                    "Opt",
                    Obj::Array(f.options.iter().map(|o| Obj::Str(utf16_be(o))).collect()),
                );
                if f.kind == FieldType::Dropdown {
                    field.set("Ff", Obj::Int(flags_for(f) | (1 << 17)));
                }
            }
            FieldType::Button => {
                let mut content = String::new();
                let w = rect[2] - rect[0];
                let h = rect[3] - rect[1];
                content.push_str(&format!("q {} rg\n", color_ops(&f.fill)));
                content.push_str(&format!(
                    "{} {} m {} {} l {} {} l {} {} l f\n",
                    format_real(round3(w * 0.06)),
                    format_real(round3(h * 0.5)),
                    format_real(round3(w * 0.12)),
                    format_real(round3(h * 0.9)),
                    format_real(round3(w * 0.88)),
                    format_real(round3(h * 0.9)),
                    format_real(round3(w * 0.94)),
                    format_real(round3(h * 0.5))
                ));
                content.push_str("Q\n");
                content.push_str(&format!(
                    "q {} RG 0.8 w {} {} m {} {} l {} {} l {} {} l S Q\n",
                    color_ops(&f.border_color),
                    format_real(round3(w * 0.06)),
                    format_real(round3(h * 0.5)),
                    format_real(round3(w * 0.12)),
                    format_real(round3(h * 0.1)),
                    format_real(round3(w * 0.88)),
                    format_real(round3(h * 0.1)),
                    format_real(round3(w * 0.94)),
                    format_real(round3(h * 0.5))
                ));
                content.push_str(&format!(
                    "BT /Helv {} Tf {} rg {} {} Td {} Tj ET\n",
                    format_real(f.font_size),
                    color_ops(&f.text_color),
                    format_real(round3(w * 0.5 - f.caption.chars().count() as f64 * f.font_size * 0.25)),
                    format_real(round3(h * 0.38)),
                    hex_string(&encode_pdf_text(&f.caption))
                ));
                let ap = appearance(b, content);
                widget.set("AP", Obj::Dict(Dict::new().with("N", Obj::Ref(ap))));
                field.set("Ff", Obj::Int((1 << 16) | flags_for(f)));
                match f.action.as_str() {
                    "submit" if !f.url.is_empty() => {
                        field.set(
                            "AA",
                            Obj::Dict(Dict::new().with(
                                "U",
                                Obj::Dict(
                                    Dict::new()
                                        .with("S", "SubmitForm")
                                        .with("F", Obj::Str(f.url.clone().into_bytes()))
                                        .with("Flags", Obj::Int(4)),
                                ),
                            )),
                        );
                    }
                    "reset" => {
                        field.set("AA", Obj::Dict(Dict::new().with("U", Obj::Dict(Dict::new().with("S", "ResetForm")))));
                    }
                    "print" => {
                        field.set("A", Obj::Dict(Dict::new().with("S", "Named").with("N", "Print")));
                    }
                    _ => {}
                }
            }
            FieldType::Signature => {
                let mut content = String::new();
                content.push_str(&format!(
                    "q {} RG 0.8 w 0.4 0.4 {} {} re S Q\n",
                    color_ops(&f.border_color),
                    format_real(round3(rect[2] - rect[0] - 0.8)),
                    format_real(round3(rect[3] - rect[1] - 0.8))
                ));
                content.push_str(&format!(
                    "BT /Helv 9 Tf {} 0.35 0.35 0.4 rg 6 {} Td {} Tj ET\n",
                    color_ops(&f.border_color),
                    format_real(round3((rect[3] - rect[1]) / 2.0 - 3.0)),
                    hex_string(&encode_pdf_text(if f.caption.is_empty() { "Podpis" } else { &f.caption }))
                ));
                let ap = appearance(b, content);
                widget.set("AP", Obj::Dict(Dict::new().with("N", Obj::Ref(ap))));
            }
        }

        // merge field attributes into the widget (single widget per field)
        for (k, v) in field.iter() {
            if widget.get(k).is_none() {
                widget.set(k, v.clone());
            }
        }
        if f.kind == FieldType::Radio {
            // radio groups share one field with kids; keep it simple: one field per button
            widget.set("Parent", Obj::Null);
            widget.remove("Parent");
        }
        let widget_ref = b.add(Obj::Dict(widget));
        out.push(widget_ref);
    }

    let _ = font_name_cache;
    out
}

fn flags_for(f: &FormFieldDef) -> i64 {
    let mut ff = 0i64;
    match f.kind {
        FieldType::Text => {
            if f.multiline {
                ff |= 1 << 12;
            }
            if f.password {
                ff |= 1 << 13;
            }
        }
        FieldType::Checkbox => {
            ff |= 1 << 15;
        }
        FieldType::Radio => {}
        FieldType::Button => {}
        _ => {}
    }
    if let Some(max) = f.max_len {
        let _ = max;
    }
    ff
}

fn color_array(css: &str) -> Obj {
    let c = css_rgb(css);
    Obj::Array(vec![Obj::Real(c.r), Obj::Real(c.g), Obj::Real(c.b)])
}

fn color_ops(css: &str) -> String {
    let c = css_rgb(css);
    format!("{} {} {}", format_real(c.r), format_real(c.g), format_real(c.b))
}

fn cmyk_free(css: &str) -> String {
    color_ops(css)
}

/// Merges collected form fields into the catalog's /AcroForm (called after all
/// pages have been painted).
pub fn finalize_acroform(b: &mut Builder) {
    let mut fields: Vec<Obj> = Vec::new();
    let mut seen: BTreeSet<u32> = BTreeSet::new();
    for page in b.page_refs() {
        let Some(dict) = b.get_dict(page) else { continue };
        let Some(annots) = dict.get("Annots").and_then(|o| o.as_array()) else { continue };
        for annot in annots {
            if let Some(r) = annot.as_ref() {
                if seen.contains(&r.num) {
                    continue;
                }
                if let Some(ad) = b.get_dict(r) {
                    if ad.get("T").is_some() && ad.get("FT").is_some() {
                        fields.push(Obj::Ref(r));
                        seen.insert(r.num);
                    }
                }
            }
        }
    }
    if fields.is_empty() {
        return;
    }
    let mut acro = Dict::new();
    acro.set("Fields", Obj::Array(fields));
    acro.set("DA", Obj::Str(b"/Helv 0 Tf 0 0 0 rg".to_vec()));
    acro.set("NeedAppearances", true);
    let mut dr = Dict::new();
    let helvetica = b.add(
        Obj::Dict(
            Dict::new()
                .with("Type", "Font")
                .with("Subtype", "Type1")
                .with("BaseFont", "Helvetica")
                .with("Encoding", "WinAnsiEncoding"),
        ),
    );
    dr.set("Font", Obj::Dict(Dict::new().with("Helv", Obj::Ref(helvetica))));
    acro.set("DR", Obj::Dict(dr));
    let acro_ref = b.add(Obj::Dict(acro));
    let root = b.root;
    b.update_dict(root, |d| d.set("AcroForm", Obj::Ref(acro_ref)));
}

// ------------------------------------------------------------------- outline

#[derive(Clone, Debug)]
pub struct OutlineEntry {
    pub title: String,
    pub page: usize,
    pub children: Vec<OutlineEntry>,
}

pub fn write_outline(b: &mut Builder, entries: &[OutlineEntry]) {
    if entries.is_empty() {
        return;
    }
    let pages = b.page_refs();
    let mut items: Vec<(String, usize, Vec<OutlineEntry>)> = Vec::new();
    for e in entries {
        items.push((e.title.clone(), e.page, e.children.clone()));
    }
    let outlines_ref = b.reserve();
    let mut refs: Vec<ObjRef> = Vec::new();
    fn emit(b: &mut Builder, entries: &[OutlineEntry], pages: &[ObjRef], parent: ObjRef, refs: &mut Vec<ObjRef>) -> Vec<ObjRef> {
        let mut children = Vec::new();
        for e in entries {
            let r = b.reserve();
            let mut dict = Dict::new();
            dict.set("Title", Obj::Str(utf16_be(&e.title)));
            dict.set("Parent", Obj::Ref(parent));
            if let Some(page) = pages.get(e.page) {
                dict.set("Dest", Obj::Array(vec![Obj::Ref(*page), Obj::Name("Fit".into())]));
            } else if let Some(first) = pages.first() {
                dict.set("Dest", Obj::Array(vec![Obj::Ref(*first), Obj::Name("Fit".into())]));
            }
            b.set(r, Obj::Dict(dict));
            children.push(r);
            refs.push(r);
        }
        for (i, child) in children.iter().enumerate() {
            let prev = if i > 0 { Some(children[i - 1]) } else { None };
            let next = children.get(i + 1).copied();
            b.update_dict(*child, |d| {
                if let Some(p) = prev {
                    d.set("Prev", Obj::Ref(p));
                }
                if let Some(n) = next {
                    d.set("Next", Obj::Ref(n));
                }
            });
        }
        children
    }
    let first = emit(b, entries, &pages, outlines_ref, &mut refs);
    let mut outlines = Dict::new();
    outlines.set("Type", "Outlines");
    if let Some(f) = first.first() {
        outlines.set("First", Obj::Ref(*f));
        outlines.set("Last", Obj::Ref(*first.last().unwrap()));
        outlines.set("Count", first.len() as i64);
    }
    b.set(outlines_ref, Obj::Dict(outlines));
    let root = b.root;
    b.update_dict(root, |d| {
        d.set("Outlines", Obj::Ref(outlines_ref));
        d.set("PageMode", "UseOutlines");
    });
    let _ = items;
}

#[cfg(test)]
mod hf_tests {
    use super::*;

    #[test]
    fn numeracja_trafia_do_pdf() {
        let mut spec = crate::spec::DocSpec::new("test.pdf");
        for i in 0..3 {
            spec.pages.push(crate::spec::PageItem::blank(&format!("p{i}"), 595.0, 842.0));
        }
        spec.hf.enabled = true;
        spec.hf.footer.c = "Strona <<1>> z <<N>>".into();
        let out = build_pdf(&spec, &std::collections::HashMap::new(), None, 0).unwrap();
        let text = String::from_utf8_lossy(&out.bytes).to_string();
        let hex = "5374726F6E61";
        assert!(text.to_uppercase().contains(hex), "brak numeracji w PDF ({} bajtów)", out.bytes.len());
    }
}
