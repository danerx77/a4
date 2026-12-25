//! Content stream interpreter + SVG output.
//!
//! Geometry is converted to "view space": origin in the top-left corner of the
//! page, y axis pointing down – the same coordinate system the TypeScript UI
//! used for its overlays.

use std::collections::HashMap;
use std::rc::Rc;

use crate::document::Doc;
use crate::fonts::{glyph_name_to_unicode, std_font_for_pdf_name, winansi_to_unicode, StdFont};
use crate::image as images;
use crate::lexer::{Lexer, ObjParser, Token};
use crate::object::{Dict, Obj, Rect};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Matrix {
    pub a: f64,
    pub b: f64,
    pub c: f64,
    pub d: f64,
    pub e: f64,
    pub f: f64,
}

impl Matrix {
    pub const IDENTITY: Matrix = Matrix { a: 1.0, b: 0.0, c: 0.0, d: 1.0, e: 0.0, f: 0.0 };

    pub const fn new(a: f64, b: f64, c: f64, d: f64, e: f64, f: f64) -> Matrix {
        Matrix { a, b, c, d, e, f }
    }

    pub fn translate(tx: f64, ty: f64) -> Matrix {
        Matrix::new(1.0, 0.0, 0.0, 1.0, tx, ty)
    }

    pub fn scale(sx: f64, sy: f64) -> Matrix {
        Matrix::new(sx, 0.0, 0.0, sy, 0.0, 0.0)
    }

    /// `self` applied first, then `other`.
    pub fn then(&self, other: &Matrix) -> Matrix {
        Matrix {
            a: self.a * other.a + self.b * other.c,
            b: self.a * other.b + self.b * other.d,
            c: self.c * other.a + self.d * other.c,
            d: self.c * other.b + self.d * other.d,
            e: self.e * other.a + self.f * other.c + other.e,
            f: self.e * other.b + self.f * other.d + other.f,
        }
    }

    pub fn apply(&self, x: f64, y: f64) -> (f64, f64) {
        (self.a * x + self.c * y + self.e, self.b * x + self.d * y + self.f)
    }

    pub fn from_array(arr: &[Obj]) -> Option<Matrix> {
        if arr.len() < 6 {
            return None;
        }
        let v: Vec<f64> = arr.iter().map(|o| o.as_f64().unwrap_or(0.0)).collect();
        Some(Matrix::new(v[0], v[1], v[2], v[3], v[4], v[5]))
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Color {
    pub r: f64,
    pub g: f64,
    pub b: f64,
}

impl Color {
    pub const BLACK: Color = Color { r: 0.0, g: 0.0, b: 0.0 };
    pub const WHITE: Color = Color { r: 1.0, g: 1.0, b: 1.0 };

    pub fn rgb(r: f64, g: f64, b: f64) -> Color {
        Color { r: clamp01(r), g: clamp01(g), b: clamp01(b) }
    }

    pub fn gray(v: f64) -> Color {
        Color::rgb(v, v, v)
    }

    pub fn cmyk(c: f64, m: f64, y: f64, k: f64) -> Color {
        Color::rgb((1.0 - c) * (1.0 - k), (1.0 - m) * (1.0 - k), (1.0 - y) * (1.0 - k))
    }

    pub fn css(&self) -> String {
        let r = (self.r * 255.0).round() as i32;
        let g = (self.g * 255.0).round() as i32;
        let b = (self.b * 255.0).round() as i32;
        format!("#{:02x}{:02x}{:02x}", r.clamp(0, 255), g.clamp(0, 255), b.clamp(0, 255))
    }

    /// Parses `#rgb`, `#rrggbb` or `rgb()`.
    pub fn from_css(input: &str) -> Color {
        let s = input.trim();
        if let Some(hex) = s.strip_prefix('#') {
            let digits: Vec<u8> = hex.chars().filter_map(|c| c.to_digit(16).map(|d| d as u8)).collect();
            return match digits.len() {
                3 => Color::rgb((digits[0] * 17) as f64 / 255.0, (digits[1] * 17) as f64 / 255.0, (digits[2] * 17) as f64 / 255.0),
                6 => Color::rgb(
                    ((digits[0] << 4) | digits[1]) as f64 / 255.0,
                    ((digits[2] << 4) | digits[3]) as f64 / 255.0,
                    ((digits[4] << 4) | digits[5]) as f64 / 255.0,
                ),
                _ => Color::BLACK,
            };
        }
        if let Some(inner) = s.strip_prefix("rgb(").and_then(|v| v.strip_suffix(')')) {
            let parts: Vec<f64> = inner.split(',').filter_map(|p| p.trim().parse().ok()).collect();
            if parts.len() == 3 {
                return Color::rgb(parts[0] / 255.0, parts[1] / 255.0, parts[2] / 255.0);
            }
        }
        match s {
            "white" => Color::WHITE,
            "black" => Color::BLACK,
            "red" => Color::rgb(1.0, 0.0, 0.0),
            _ => Color::BLACK,
        }
    }
}

fn clamp01(v: f64) -> f64 {
    v.max(0.0).min(1.0)
}

#[derive(Clone, Copy, Debug)]
pub enum Seg {
    M(f64, f64),
    L(f64, f64),
    C(f64, f64, f64, f64, f64, f64),
    Z,
}

#[derive(Clone, Debug, Default)]
pub struct Path {
    pub segs: Vec<Seg>,
    pub min_x: f64,
    pub min_y: f64,
    pub max_x: f64,
    pub max_y: f64,
    pub empty: bool,
}

impl Path {
    pub fn new() -> Path {
        Path { segs: Vec::new(), min_x: f64::MAX, min_y: f64::MAX, max_x: f64::MIN, max_y: f64::MIN, empty: true }
    }

    fn bump(&mut self, x: f64, y: f64) {
        if x.is_finite() && y.is_finite() {
            self.min_x = self.min_x.min(x);
            self.min_y = self.min_y.min(y);
            self.max_x = self.max_x.max(x);
            self.max_y = self.max_y.max(y);
        }
    }

    pub fn move_to(&mut self, x: f64, y: f64) {
        self.segs.push(Seg::M(x, y));
        self.bump(x, y);
        self.empty = false;
    }

    pub fn line_to(&mut self, x: f64, y: f64) {
        self.segs.push(Seg::L(x, y));
        self.bump(x, y);
    }

    pub fn curve_to(&mut self, x1: f64, y1: f64, x2: f64, y2: f64, x3: f64, y3: f64) {
        self.segs.push(Seg::C(x1, y1, x2, y2, x3, y3));
        self.bump(x1, y1);
        self.bump(x2, y2);
        self.bump(x3, y3);
    }

    pub fn close(&mut self) {
        self.segs.push(Seg::Z);
    }

    pub fn rect(&self) -> Rect {
        if self.empty {
            return Rect::new(0.0, 0.0, 0.0, 0.0);
        }
        Rect::new(self.min_x, self.min_y, self.max_x - self.min_x, self.max_y - self.min_y)
    }

    pub fn transform(&self, m: &Matrix) -> Path {
        let mut out = Path::new();
        for seg in &self.segs {
            match *seg {
                Seg::M(x, y) => {
                    let (tx, ty) = m.apply(x, y);
                    out.move_to(tx, ty);
                }
                Seg::L(x, y) => {
                    let (tx, ty) = m.apply(x, y);
                    out.line_to(tx, ty);
                }
                Seg::C(x1, y1, x2, y2, x3, y3) => {
                    let (a1, b1) = m.apply(x1, y1);
                    let (a2, b2) = m.apply(x2, y2);
                    let (a3, b3) = m.apply(x3, y3);
                    out.curve_to(a1, b1, a2, b2, a3, b3);
                }
                Seg::Z => out.close(),
            }
        }
        out
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Paint {
    pub color: Color,
    pub alpha: f64,
}

#[derive(Clone, Debug)]
pub struct StrokeStyle {
    pub width: f64,
    pub color: Color,
    pub alpha: f64,
    pub dash: Vec<f64>,
    pub cap: u8,
    pub join: u8,
}

#[derive(Clone, Debug)]
pub struct Glyph {
    pub text: String,
    /// offset from the run origin, in device units (SVG `x` attribute)
    pub advance: f64,
}

#[derive(Clone, Debug)]
pub struct TextRun {
    pub x: f64,
    pub y: f64,
    pub size: f64,
    /// degrees, clockwise (view space)
    pub angle: f64,
    pub font: StdFont,
    pub color: Color,
    pub alpha: f64,
    pub glyphs: Vec<Glyph>,
    pub clip: Option<u32>,
    /// true when the glyphs were guessed from a font we cannot shape
    pub approximate: bool,
}

impl TextRun {
    pub fn plain_text(&self) -> String {
        self.glyphs.iter().map(|g| g.text.as_str()).collect()
    }

    pub fn width(&self) -> f64 {
        match self.glyphs.last() {
            Some(last) => last.advance,
            None => 0.0,
        }
    }
}

#[derive(Clone, Debug)]
pub struct ImageRef {
    pub mat: Matrix,
    pub data: Rc<images::ImageData>,
    pub alpha: f64,
    pub clip: Option<u32>,
}

#[derive(Clone, Debug)]
pub enum Item {
    Path { path: Path, fill: Option<Paint>, stroke: Option<StrokeStyle>, clip: Option<u32>, even_odd: bool },
    Text(TextRun),
    Image(ImageRef),
}

#[derive(Clone, Copy, Debug)]
pub struct ClipRect {
    pub rect: Rect,
}

#[derive(Clone, Debug, Default)]
pub struct PageDisplay {
    pub width: f64,
    pub height: f64,
    pub items: Vec<Item>,
    pub clips: Vec<ClipRect>,
    pub warnings: Vec<String>,
}

impl PageDisplay {
    pub fn text_runs(&self) -> Vec<&TextRun> {
        self.items
            .iter()
            .filter_map(|i| match i {
                Item::Text(t) => Some(t),
                _ => None,
            })
            .collect()
    }
}

#[derive(Clone, Debug)]
struct GState {
    ctm: Matrix,
    fill: Color,
    stroke: Color,
    fill_alpha: f64,
    stroke_alpha: f64,
    line_width: f64,
    dash: Vec<f64>,
    cap: u8,
    join: u8,
    font: Option<Rc<FontInfo>>,
    font_size: f64,
    char_space: f64,
    word_space: f64,
    h_scale: f64,
    leading: f64,
    rise: f64,
    render_mode: u8,
    clip: Option<u32>,
}

impl Default for GState {
    fn default() -> Self {
        GState {
            ctm: Matrix::IDENTITY,
            fill: Color::BLACK,
            stroke: Color::BLACK,
            fill_alpha: 1.0,
            stroke_alpha: 1.0,
            line_width: 1.0,
            dash: Vec::new(),
            cap: 0,
            join: 0,
            font: None,
            font_size: 12.0,
            char_space: 0.0,
            word_space: 0.0,
            h_scale: 1.0,
            leading: 0.0,
            rise: 0.0,
            render_mode: 0,
            clip: None,
        }
    }
}

#[derive(Clone, Debug, Default)]
struct FontInfo {
    std: Option<StdFont>,
    name: String,
    is_cid: bool,
    first_char: i64,
    widths: Vec<f64>,
    width_map: HashMap<u32, f64>,
    default_width: f64,
    encoding: Vec<char>,
    to_unicode: HashMap<u32, String>,
    approximate: bool,
}

impl FontInfo {
    fn char_for(&self, code: u32) -> String {
        if let Some(s) = self.to_unicode.get(&code) {
            return s.clone();
        }
        if self.is_cid {
            return char::from_u32(code).map(|c| c.to_string()).unwrap_or_default();
        }
        let idx = code as usize;
        self.encoding.get(idx).map(|c| c.to_string()).unwrap_or_else(|| winansi_to_unicode(code as u8).to_string())
    }

    fn width_for(&self, code: u32) -> f64 {
        if self.is_cid {
            if let Some(w) = self.width_map.get(&code) {
                return *w;
            }
            return self.default_width;
        }
        let idx = code as i64 - self.first_char;
        if idx >= 0 && (idx as usize) < self.widths.len() {
            let w = self.widths[idx as usize];
            if w > 0.0 {
                return w;
            }
        }
        if let Some(f) = &self.std {
            let ch = self.char_for(code).chars().next().unwrap_or(' ');
            return f.width(ch);
        }
        self.default_width
    }
}

pub struct Renderer<'a> {
    doc: &'a Doc,
    fonts: HashMap<String, Rc<FontInfo>>,
    images: HashMap<String, Option<Rc<images::ImageData>>>,
    pub display: PageDisplay,
    depth: usize,
    /// page height, used to flip into view space
    page_h: f64,
}

struct Resources<'a> {
    doc: &'a Doc,
    dict: Option<Dict>,
}

impl<'a> Renderer<'a> {
    pub fn new(doc: &'a Doc) -> Renderer<'a> {
        Renderer {
            doc,
            fonts: HashMap::new(),
            images: HashMap::new(),
            display: PageDisplay::default(),
            depth: 0,
            page_h: 0.0,
        }
    }

    pub fn render_page(mut self, page_index: usize) -> PageDisplay {
        let pages = self.doc.pages();
        let Some(info) = pages.get(page_index) else { return self.display };
        self.display.width = info.w;
        self.display.height = info.h;
        self.page_h = info.h;
        let media = self.doc.page_media_box(info.id);
        let resources = self.doc.page_resources(info.id);
        let content = self.doc.page_content(info.id);

        // base transform: media box origin + intrinsic rotation, flipped to view space
        let mut base = Matrix::translate(-media.x, -media.y);
        match info.rotate {
            90 => base = base.then(&Matrix::new(0.0, 1.0, 1.0, 0.0, 0.0, 0.0)),
            180 => base = base.then(&Matrix::new(-1.0, 0.0, 0.0, -1.0, media.w, media.h)),
            270 => base = base.then(&Matrix::new(0.0, -1.0, -1.0, 0.0, media.h, media.w)),
            _ => {}
        }
        // flip y: view space has its origin at the top-left corner
        base = base.then(&Matrix::new(1.0, 0.0, 0.0, -1.0, 0.0, info.h));

        let mut gs = GState::default();
        gs.ctm = base;
        let res = Resources { doc: self.doc, dict: resources.clone() };
        self.run_content(&content, &res, &mut gs, 0);
        self.render_annotations(info.id, &base);
        self.display
    }

    fn run_content(&mut self, data: &[u8], res: &Resources, gs: &mut GState, depth: usize) {
        if depth > 12 {
            return;
        }
        let mut lex = Lexer::new(data);
        let mut operands: Vec<Obj> = Vec::new();
        let mut path = Path::new();
        let mut stack: Vec<GState> = Vec::new();
        let mut tm = Matrix::IDENTITY;
        let mut tlm = Matrix::IDENTITY;
        let mut last_glyph: Option<(f64, f64, f64)> = None;

        loop {
            let tok = lex.next_token();
            match tok {
                Token::Eof => break,
                Token::Keyword(op) => {
                    match op.as_str() {
                        "q" => stack.push(gs.clone()),
                        "Q" => {
                            if let Some(prev) = stack.pop() {
                                *gs = prev;
                            }
                        }
                        "cm" => {
                            if let Some(m) = matrix_from(&operands) {
                                gs.ctm = m.then(&gs.ctm);
                            }
                        }
                        "w" => gs.line_width = num(&operands, 0).unwrap_or(1.0).abs(),
                        "J" => gs.cap = num(&operands, 0).unwrap_or(0.0) as u8,
                        "j" => gs.join = num(&operands, 0).unwrap_or(0.0) as u8,
                        "M" => {}
                        "d" => {
                            let arr = operands.first().and_then(|o| o.as_array()).map(|a| a.to_vec()).unwrap_or_default();
                            gs.dash = arr.iter().filter_map(|o| o.as_f64()).collect();
                        }
                        "gs" => {
                            if let Some(name) = operands.first().and_then(|o| o.as_name()) {
                                self.apply_ext_gstate(name, res, gs);
                            }
                        }
                        "g" => gs.fill = Color::gray(num(&operands, 0).unwrap_or(0.0)),
                        "G" => gs.stroke = Color::gray(num(&operands, 0).unwrap_or(0.0)),
                        "rg" => gs.fill = Color::rgb(num(&operands, 0).unwrap_or(0.0), num(&operands, 1).unwrap_or(0.0), num(&operands, 2).unwrap_or(0.0)),
                        "RG" => gs.stroke = Color::rgb(num(&operands, 0).unwrap_or(0.0), num(&operands, 1).unwrap_or(0.0), num(&operands, 2).unwrap_or(0.0)),
                        "k" => gs.fill = Color::cmyk(
                            num(&operands, 0).unwrap_or(0.0),
                            num(&operands, 1).unwrap_or(0.0),
                            num(&operands, 2).unwrap_or(0.0),
                            num(&operands, 3).unwrap_or(0.0),
                        ),
                        "K" => gs.stroke = Color::cmyk(
                            num(&operands, 0).unwrap_or(0.0),
                            num(&operands, 1).unwrap_or(0.0),
                            num(&operands, 2).unwrap_or(0.0),
                            num(&operands, 3).unwrap_or(0.0),
                        ),
                        "cs" | "CS" => {}
                        "sc" | "scn" => {
                            let comps: Vec<f64> = operands.iter().filter_map(|o| o.as_f64()).collect();
                            gs.fill = color_from_components(&comps);
                        }
                        "SC" | "SCN" => {
                            let comps: Vec<f64> = operands.iter().filter_map(|o| o.as_f64()).collect();
                            gs.stroke = color_from_components(&comps);
                        }
                        "m" => {
                            if let (Some(x), Some(y)) = (num(&operands, 0), num(&operands, 1)) {
                                let (px, py) = gs.ctm.apply(x, y);
                                path.move_to(px, py);
                            }
                        }
                        "l" => {
                            if let (Some(x), Some(y)) = (num(&operands, 0), num(&operands, 1)) {
                                let (px, py) = gs.ctm.apply(x, y);
                                path.line_to(px, py);
                            }
                        }
                        "c" => {
                            if operands.len() >= 6 {
                                let v: Vec<f64> = operands.iter().filter_map(|o| o.as_f64()).collect();
                                if v.len() == 6 {
                                    let (x1, y1) = gs.ctm.apply(v[0], v[1]);
                                    let (x2, y2) = gs.ctm.apply(v[2], v[3]);
                                    let (x3, y3) = gs.ctm.apply(v[4], v[5]);
                                    path.curve_to(x1, y1, x2, y2, x3, y3);
                                }
                            }
                        }
                        "v" => {
                            if operands.len() >= 4 {
                                let v: Vec<f64> = operands.iter().filter_map(|o| o.as_f64()).collect();
                                if v.len() == 4 {
                                    let start = path.segs.iter().rev().find_map(|s| match s {
                                        Seg::M(x, y) | Seg::L(x, y) => Some((*x, *y)),
                                        Seg::C(_, _, _, _, x, y) => Some((*x, *y)),
                                        Seg::Z => None,
                                    });
                                    let (sx, sy) = start.unwrap_or((0.0, 0.0));
                                    let (x2, y2) = gs.ctm.apply(v[0], v[1]);
                                    let (x3, y3) = gs.ctm.apply(v[2], v[3]);
                                    path.curve_to(sx, sy, x2, y2, x3, y3);
                                }
                            }
                        }
                        "y" => {
                            if operands.len() >= 4 {
                                let v: Vec<f64> = operands.iter().filter_map(|o| o.as_f64()).collect();
                                if v.len() == 4 {
                                    let (x1, y1) = gs.ctm.apply(v[0], v[1]);
                                    let (x3, y3) = gs.ctm.apply(v[2], v[3]);
                                    path.curve_to(x1, y1, x3, y3, x3, y3);
                                }
                            }
                        }
                        "h" => path.close(),
                        "re" => {
                            if operands.len() >= 4 {
                                let v: Vec<f64> = operands.iter().filter_map(|o| o.as_f64()).collect();
                                if v.len() == 4 {
                                    let (x, y, w, h) = (v[0], v[1], v[2], v[3]);
                                    let corners = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)];
                                    for (idx, (cx, cy)) in corners.iter().enumerate() {
                                        let (px, py) = gs.ctm.apply(*cx, *cy);
                                        if idx == 0 {
                                            path.move_to(px, py);
                                        } else {
                                            path.line_to(px, py);
                                        }
                                    }
                                    path.close();
                                }
                            }
                        }
                        "f" | "F" | "f*" => {
                            self.push_path(&path, true, op == "f*", gs);
                            path = Path::new();
                        }
                        "S" | "s" => {
                            self.push_path(&path, false, false, gs);
                            path = Path::new();
                        }
                        "B" | "B*" | "b" | "b*" => {
                            self.push_path(&path, true, op.starts_with("B*") || op.starts_with("b*"), gs);
                            path = Path::new();
                        }
                        "n" => {
                            path = Path::new();
                        }
                        "W" | "W*" => {
                            let rect = path.rect();
                            if rect.w > 0.0 && rect.h > 0.0 {
                                let idx = self.display.clips.len() as u32;
                                self.display.clips.push(ClipRect { rect });
                                gs.clip = Some(idx);
                            }
                        }
                        "BT" => {
                            tm = Matrix::IDENTITY;
                            tlm = Matrix::IDENTITY;
                        }
                        "ET" => {}
                        "Tf" => {
                            if let Some(name) = operands.first().and_then(|o| o.as_name()) {
                                let font = self.font_for(name, res);
                                gs.font = Some(font);
                            }
                            if let Some(size) = num(&operands, 1) {
                                gs.font_size = size;
                            }
                        }
                        "Tc" => gs.char_space = num(&operands, 0).unwrap_or(0.0),
                        "Tw" => gs.word_space = num(&operands, 0).unwrap_or(0.0),
                        "Tz" => gs.h_scale = num(&operands, 0).unwrap_or(100.0) / 100.0,
                        "TL" => gs.leading = num(&operands, 0).unwrap_or(0.0),
                        "Ts" => gs.rise = num(&operands, 0).unwrap_or(0.0),
                        "Tr" => gs.render_mode = num(&operands, 0).unwrap_or(0.0) as u8,
                        "Td" => {
                            let tx = num(&operands, 0).unwrap_or(0.0);
                            let ty = num(&operands, 1).unwrap_or(0.0);
                            tlm = Matrix::translate(tx, ty).then(&tlm);
                            tm = tlm;
                        }
                        "TD" => {
                            let tx = num(&operands, 0).unwrap_or(0.0);
                            let ty = num(&operands, 1).unwrap_or(0.0);
                            gs.leading = -ty;
                            tlm = Matrix::translate(tx, ty).then(&tlm);
                            tm = tlm;
                        }
                        "Tm" => {
                            if let Some(m) = matrix_from(&operands) {
                                tlm = m;
                                tm = m;
                            }
                        }
                        "T*" => {
                            tlm = Matrix::translate(0.0, -gs.leading).then(&tlm);
                            tm = tlm;
                        }
                        "Tj" => {
                            if let Some(s) = operands.first().and_then(|o| o.as_bytes()) {
                                last_glyph = self.show_text(s, gs, &mut tm);
                            }
                        }
                        "'" => {
                            tlm = Matrix::translate(0.0, -gs.leading).then(&tlm);
                            tm = tlm;
                            if let Some(s) = operands.first().and_then(|o| o.as_bytes()) {
                                last_glyph = self.show_text(s, gs, &mut tm);
                            }
                        }
                        "\"" => {
                            gs.word_space = num(&operands, 0).unwrap_or(gs.word_space);
                            gs.char_space = num(&operands, 1).unwrap_or(gs.char_space);
                            tlm = Matrix::translate(0.0, -gs.leading).then(&tlm);
                            tm = tlm;
                            if let Some(s) = operands.last().and_then(|o| o.as_bytes()) {
                                last_glyph = self.show_text(s, gs, &mut tm);
                            }
                        }
                        "TJ" => {
                            if let Some(arr) = operands.first().and_then(|o| o.as_array()).map(|a| a.to_vec()) {
                                for el in arr {
                                    match el {
                                        Obj::Str(bytes) => {
                                            last_glyph = self.show_text(&bytes, gs, &mut tm);
                                        }
                                        other => {
                                            let adj = other.as_f64().unwrap_or(0.0);
                                            let tx = -adj / 1000.0 * gs.font_size * gs.h_scale;
                                            tm = Matrix::translate(tx, 0.0).then(&tm);
                                        }
                                    }
                                }
                            }
                        }
                        "Do" => {
                            let _ = last_glyph;
                            if let Some(name) = operands.first().and_then(|o| o.as_name()) {
                                self.draw_xobject(name, res, gs, depth);
                            }
                        }
                        "BI" => {
                            self.read_inline_image(&mut lex, res, gs);
                        }
                        "sh" => {
                            // axial shading: fill the current clip with a flat colour
                            if let Some(clip) = gs.clip.and_then(|i| self.display.clips.get(i as usize)) {
                                let mut p = Path::new();
                                p.move_to(clip.rect.x, clip.rect.y);
                                p.line_to(clip.rect.right(), clip.rect.y);
                                p.line_to(clip.rect.right(), clip.rect.bottom());
                                p.line_to(clip.rect.x, clip.rect.bottom());
                                p.close();
                                let mut gs2 = gs.clone();
                                gs2.fill = Color::gray(0.6);
                                self.push_path(&p, true, false, &gs2);
                            }
                        }
                        _ => {}
                    }
                    operands.clear();
                }
                other => {
                    let mut parser = ObjParser::new(data, 0);
                    let _ = &mut parser;
                    if let Some(obj) = token_to_obj(other) {
                        operands.push(obj);
                    }
                }
            }
        }
    }

    fn apply_ext_gstate(&mut self, name: &str, res: &Resources, gs: &mut GState) {
        let Some(dict) = res.dict.as_ref().and_then(|d| d.get_dict("ExtGState")) else { return };
        let Some(state) = dict.get_dict(name) else { return };
        if let Some(v) = state.get_f("CA") {
            gs.stroke_alpha = clamp01(v);
        }
        if let Some(v) = state.get_f("ca") {
            gs.fill_alpha = clamp01(v);
        }
        if let Some(v) = state.get_f("LW") {
            gs.line_width = v.abs();
        }
        if let Some(v) = state.get_i("LC") {
            gs.cap = v as u8;
        }
        if let Some(v) = state.get_i("LJ") {
            gs.join = v as u8;
        }
        if let Some(arr) = state.get_array("D") {
            let dash = arr.first().and_then(|o| o.as_array()).map(|a| a.iter().filter_map(|o| o.as_f64()).collect());
            if let Some(d) = dash {
                gs.dash = d;
            }
        }
    }

    fn push_path(&mut self, path: &Path, fill: bool, even_odd: bool, gs: &GState) {
        if path.segs.is_empty() {
            return;
        }
        let fill_paint = if fill { Some(Paint { color: gs.fill, alpha: gs.fill_alpha }) } else { None };
        let stroke_paint = if !fill || gs.render_mode == 0 {
            if !fill {
                Some(StrokeStyle { width: gs.line_width, color: gs.stroke, alpha: gs.stroke_alpha, dash: gs.dash.clone(), cap: gs.cap, join: gs.join })
            } else {
                None
            }
        } else {
            None
        };
        if fill_paint.is_none() && stroke_paint.is_none() {
            return;
        }
        self.display.items.push(Item::Path {
            path: path.clone(),
            fill: fill_paint,
            stroke: stroke_paint,
            clip: gs.clip,
            even_odd,
        });
    }

    fn font_for(&mut self, name: &str, res: &Resources) -> Rc<FontInfo> {
        if let Some(font) = self.fonts.get(name) {
            return font.clone();
        }
        let info = res
            .dict
            .as_ref()
            .and_then(|d| d.get_dict("Font"))
            .and_then(|fonts| fonts.get(name))
            .and_then(|obj| res.doc.dict_of(obj))
            .map(|dict| self.build_font(dict))
            .unwrap_or_else(|| Rc::new(default_font()));
        self.fonts.insert(name.to_string(), info.clone());
        info
    }

    fn build_font(&self, dict: &Dict) -> Rc<FontInfo> {
        let subtype = dict.get_name("Subtype").unwrap_or("");
        let base_name = dict.get_name("BaseFont").unwrap_or("Helvetica").to_string();
        let mut info = FontInfo {
            std: Some(std_font_for_pdf_name(&base_name)),
            name: base_name.clone(),
            default_width: 500.0,
            approximate: true,
            ..Default::default()
        };

        // ToUnicode CMap
        if let Some(tu) = dict.get("ToUnicode") {
            let data = self.doc.stream_data(tu);
            if !data.is_empty() {
                info.to_unicode = parse_tounicode(&data);
            }
        }

        if subtype == "Type0" {
            info.is_cid = true;
            info.encoding = Vec::new();
            let descendant = dict
                .get_array("DescendantFonts")
                .and_then(|a| a.first())
                .and_then(|o| self.doc.dict_of(o));
            if let Some(desc) = descendant {
                info.default_width = desc.get_f("DW").unwrap_or(1000.0);
                if let Some(w) = desc.get("W").and_then(|o| self.doc.resolve(o).as_array()) {
                    let mut i = 0;
                    while i < w.len() {
                        let Some(first) = self.doc.resolve(&w[i]).as_i64() else { break };
                        if i + 1 >= w.len() {
                            break;
                        }
                        match self.doc.resolve(&w[i + 1]) {
                            Obj::Array(list) => {
                                for (k, item) in list.iter().enumerate() {
                                    let width = self.doc.resolve(item).as_f64().unwrap_or(info.default_width);
                                    info.width_map.insert((first + k as i64) as u32, width);
                                }
                                i += 2;
                            }
                            other => {
                                let last = other.as_i64().unwrap_or(first);
                                if i + 2 >= w.len() {
                                    break;
                                }
                                let width = self.doc.resolve(&w[i + 2]).as_f64().unwrap_or(info.default_width);
                                let mut code = first;
                                while code <= last && code - first < 65536 {
                                    info.width_map.insert(code as u32, width);
                                    code += 1;
                                }
                                i += 3;
                            }
                        }
                    }
                }
            }
            return Rc::new(info);
        }

        info.first_char = dict.get_i("FirstChar").unwrap_or(0);
        if let Some(widths) = dict.get("Widths").and_then(|o| self.doc.resolve(o).as_array()) {
            info.widths = widths.iter().map(|o| self.doc.resolve(o).as_f64().unwrap_or(0.0)).collect();
        }
        info.default_width = dict.get_f("MissingWidth").unwrap_or(500.0);

        // encoding
        let mut encoding: Vec<char> = (0..256).map(|c| winansi_to_unicode(c as u8)).collect();
        match dict.get("Encoding") {
            Some(Obj::Name(n)) if n == "MacRomanEncoding" => {
                encoding = (0..256).map(|c| c as u8 as char).collect();
            }
            Some(Obj::Dict(d)) => {
                if let Some(diff) = d.get_array("Differences") {
                    let mut code: i64 = 0;
                    for item in diff {
                        match self.doc.resolve(item) {
                            Obj::Int(n) => code = *n,
                            Obj::Name(name) => {
                                if code >= 0 && code < 256 {
                                    if let Some(ch) = glyph_name_to_unicode(name) {
                                        encoding[code as usize] = ch;
                                    }
                                }
                                code += 1;
                            }
                            _ => {}
                        }
                    }
                }
            }
            _ => {}
        }
        info.encoding = encoding;
        info.approximate = info.widths.is_empty();
        Rc::new(info)
    }

    fn show_text(&mut self, bytes: &[u8], gs: &mut GState, tm: &mut Matrix) -> Option<(f64, f64, f64)> {
        let Some(font) = gs.font.clone() else { return None };
        let m = (*tm).then(&gs.ctm);
        let (px, py) = m.apply(0.0, gs.rise);
        let scale = (m.a * m.a + m.b * m.b).sqrt().max(1e-9);
        let angle = m.b.atan2(m.a).to_degrees();
        let mut run = TextRun {
            x: px,
            y: py,
            size: gs.font_size * scale,
            angle,
            font: font.std.unwrap_or(StdFont::new(crate::fonts::FontId::Arial, false, false)),
            color: gs.fill,
            alpha: gs.fill_alpha,
            glyphs: Vec::new(),
            clip: gs.clip,
            approximate: font.approximate,
        };

        let codes: Vec<u32> = if font.is_cid {
            let mut out = Vec::new();
            let mut i = 0;
            while i + 1 < bytes.len() {
                out.push(((bytes[i] as u32) << 8) | bytes[i + 1] as u32);
                i += 2;
            }
            if i < bytes.len() {
                out.push(bytes[i] as u32);
            }
            out
        } else {
            bytes.iter().map(|b| *b as u32).collect()
        };

        let mut cursor = 0.0f64;
        for code in codes {
            let width = font.width_for(code);
            let text = font.char_for(code);
            let mut advance = width / 1000.0 * gs.font_size;
            advance += gs.char_space;
            if !font.is_cid && code == 32 {
                advance += gs.word_space;
            }
            advance *= gs.h_scale;
            // device length of the advance along the text direction
            let device = advance * scale;
            run.glyphs.push(Glyph { text, advance: cursor });
            cursor += device;
            *tm = Matrix::translate(advance, 0.0).then(tm);
        }
        if run.glyphs.is_empty() {
            return None;
        }
        if gs.render_mode != 3 {
            self.display.items.push(Item::Text(run));
        }
        Some((px, py, cursor))
    }

    fn draw_xobject(&mut self, name: &str, res: &Resources, gs: &GState, depth: usize) {
        let xobjects = res.dict.as_ref().and_then(|d| d.get_dict("XObject"));
        let Some(dict) = xobjects.and_then(|x| x.get(name)) else { return };
        let Some(stream) = self.doc.resolve(dict).as_stream() else { return };
        let subtype = stream.dict.get_name("Subtype").unwrap_or("");
        if subtype == "Image" {
            let key = format!("{name}");
            let cached = self.images.get(&key).cloned();
            let data = match cached {
                Some(d) => d,
                None => {
                    let parsed = images::decode_image(self.doc, dict);
                    let rc = parsed.map(Rc::new);
                    self.images.insert(key, rc.clone());
                    rc
                }
            };
            if let Some(data) = data {
                self.display.items.push(Item::Image(ImageRef { mat: gs.ctm, data, alpha: gs.fill_alpha, clip: gs.clip }));
            }
            return;
        }
        // form XObject
        if self.depth > 12 {
            return;
        }
        self.depth += 1;
        let content = self.doc.stream_data(dict);
        let form_res = Resources {
            doc: self.doc,
            dict: stream.dict.get_dict("Resources").cloned().or_else(|| res.dict.clone()),
        };
        let mut form_gs = gs.clone();
        if let Some(matrix) = stream.dict.get_array("Matrix").and_then(Matrix::from_array) {
            form_gs.ctm = matrix.then(&gs.ctm);
        }
        self.run_content(&content, &form_res, &mut form_gs, depth + 1);
        self.depth -= 1;
    }

    fn read_inline_image(&mut self, lex: &mut Lexer, res: &Resources, gs: &GState) {
        let _ = res;
        // dictionary entries until `ID`
        let mut dict = Dict::new();
        loop {
            let tok = lex.next_token();
            match tok {
                Token::Keyword(ref k) if k == "ID" => break,
                Token::Name(key) => {
                    let value = lex.next_token();
                    let obj = match value {
                        Token::Int(i) => Obj::Int(i),
                        Token::Real(f) => Obj::Real(f),
                        Token::Name(n) => Obj::Name(n),
                        Token::Str(s) => Obj::Str(s),
                        Token::ArrayOpen => Obj::Array(vec![]),
                        _ => Obj::Null,
                    };
                    dict.set(&key, obj);
                }
                Token::Eof => return,
                _ => {}
            }
        }
        let start = lex.pos + 1;
        let data = lex.data;
        // binary data ends at `EI` preceded by whitespace
        let mut end = start;
        while end + 1 < data.len() {
            if data[end] == b'E' && data[end + 1] == b'I' && data[end - 1].is_ascii_whitespace() {
                break;
            }
            end += 1;
        }
        let raw = &data[start.min(data.len())..end.min(data.len())];
        let filter = dict.get_name("Filter").map(|s| s.to_string());
        let parsed = match filter.as_deref() {
            Some("DCTDecode") | Some("DCT") => Some(images::ImageData::jpeg(raw.to_vec(), 1, 1)),
            _ => None,
        };
        if let Some(img) = parsed {
            self.display.items.push(Item::Image(ImageRef { mat: gs.ctm, data: Rc::new(img), alpha: 1.0, clip: gs.clip }));
        }
        lex.pos = (end + 2).min(data.len());
    }

    fn render_annotations(&mut self, page: crate::object::ObjRef, base: &Matrix) {
        let Some(dict) = self.doc.page_dict(page) else { return };
        let Some(annots) = dict.get("Annots").and_then(|o| self.doc.resolve(o).as_array()) else { return };
        let annots = annots.to_vec();
        for entry in annots {
            let Some(annot) = self.doc.dict_of(&entry) else { continue };
            let Some(rect) = annot.get("Rect").and_then(|o| self.doc.rect_of(o)) else { continue };
            let subtype = annot.get_name("Subtype").unwrap_or("");
            // appearance stream first
            if let Some(ap) = annot.get_dict("AP").and_then(|d| d.get("N")) {
                if let Some(stream) = self.doc.resolve(ap).as_stream() {
                    let bbox = annot
                        .get("AP")
                        .and_then(|a| self.doc.dict_of(a))
                        .and_then(|d| d.get("N"))
                        .and_then(|s| self.doc.resolve(s).as_stream())
                        .and_then(|s| s.dict.get("BBox"))
                        .and_then(|o| self.doc.rect_of(o))
                        .unwrap_or(rect);
                    if bbox.w > 0.0 && bbox.h > 0.0 {
                        let sx = rect.w / bbox.w;
                        let sy = rect.h / bbox.h;
                        let m = Matrix::translate(bbox.x, bbox.y)
                            .then(&Matrix::scale(sx, sy))
                            .then(&Matrix::translate(rect.x, rect.y))
                            .then(base);
                        let content = self.doc.stream_data(ap);
                        let form_res = Resources {
                            doc: self.doc,
                            dict: stream.dict.get_dict("Resources").cloned(),
                        };
                        let mut gs = GState::default();
                        gs.ctm = m;
                        self.run_content(&content, &form_res, &mut gs, 1);
                    }
                }
            }
            // simple fallback rendering for standard markup annotations
            let (x0, y0) = base.apply(rect.x, rect.y + rect.h);
            let (x1, y1) = base.apply(rect.x + rect.w, rect.y);
            let view = Rect::new(x0.min(x1), y0.min(y1), (x1 - x0).abs(), (y1 - y0).abs());
            let color = annot
                .get_array("C")
                .map(|c| {
                    let comps: Vec<f64> = c.iter().filter_map(|o| o.as_f64()).collect();
                    color_from_components(&comps)
                })
                .unwrap_or(Color::rgb(1.0, 0.9, 0.2));
            match subtype {
                "Square" => {
                    let mut p = Path::new();
                    p.move_to(view.x, view.y);
                    p.line_to(view.right(), view.y);
                    p.line_to(view.right(), view.bottom());
                    p.line_to(view.x, view.bottom());
                    p.close();
                    self.display.items.push(Item::Path {
                        path: p,
                        fill: Some(Paint { color, alpha: 0.18 }),
                        stroke: Some(StrokeStyle { width: 1.0, color, alpha: 1.0, dash: vec![], cap: 0, join: 0 }),
                        clip: None,
                        even_odd: false,
                    });
                }
                "Highlight" | "Underline" | "StrikeOut" => {
                    let quads: Vec<Rect> = annot
                        .get_array("QuadPoints")
                        .map(|q| {
                            let v: Vec<f64> = q.iter().filter_map(|o| o.as_f64()).collect();
                            let mut out = Vec::new();
                            for chunk in v.chunks(8) {
                                if chunk.len() == 8 {
                                    let xs = [chunk[0], chunk[2], chunk[4], chunk[6]];
                                    let ys = [chunk[1], chunk[3], chunk[5], chunk[7]];
                                    let minx = xs.iter().cloned().fold(f64::MAX, f64::min);
                                    let maxx = xs.iter().cloned().fold(f64::MIN, f64::max);
                                    let miny = ys.iter().cloned().fold(f64::MAX, f64::min);
                                    let maxy = ys.iter().cloned().fold(f64::MIN, f64::max);
                                    out.push(Rect::new(minx, miny, maxx - minx, maxy - miny));
                                }
                            }
                            out
                        })
                        .unwrap_or_else(|| vec![rect]);
                    for q in quads {
                        let (qx0, qy0) = base.apply(q.x, q.y + q.h);
                        let (qx1, qy1) = base.apply(q.x + q.w, q.y);
                        let r = Rect::new(qx0.min(qx1), qy0.min(qy1), (qx1 - qx0).abs(), (qy1 - qy0).abs());
                        let mut p = Path::new();
                        let height = if subtype == "Highlight" { r.h } else { (r.h * 0.12).max(1.0) };
                        let top = if subtype == "Underline" { r.y + r.h - height } else { r.y };
                        p.move_to(r.x, top);
                        p.line_to(r.right(), top);
                        p.line_to(r.right(), top + height);
                        p.line_to(r.x, top + height);
                        p.close();
                        self.display.items.push(Item::Path {
                            path: p,
                            fill: Some(Paint { color, alpha: if subtype == "Highlight" { 0.35 } else { 1.0 } }),
                            stroke: None,
                            clip: None,
                            even_odd: false,
                        });
                    }
                }
                "Ink" => {
                    if let Some(ink) = annot.get_array("InkList") {
                        for stroke in ink {
                            let Some(points) = self.doc.resolve(stroke).as_array() else { continue };
                            let mut p = Path::new();
                            let mut first = true;
                            for pt in points {
                                if let Some(pair) = self.doc.resolve(pt).as_array() {
                                    if pair.len() >= 2 {
                                        let x = self.doc.resolve(&pair[0]).as_f64().unwrap_or(0.0);
                                        let y = self.doc.resolve(&pair[1]).as_f64().unwrap_or(0.0);
                                        let (px, py) = base.apply(x, y);
                                        if first {
                                            p.move_to(px, py);
                                            first = false;
                                        } else {
                                            p.line_to(px, py);
                                        }
                                    }
                                }
                            }
                            self.display.items.push(Item::Path {
                                path: p,
                                fill: None,
                                stroke: Some(StrokeStyle { width: 1.5, color, alpha: 1.0, dash: vec![], cap: 1, join: 1 }),
                                clip: None,
                                even_odd: false,
                            });
                        }
                    }
                }
                "Text" => {
                    // sticky note icon
                    let mut p = Path::new();
                    p.move_to(view.x, view.y);
                    p.line_to(view.right(), view.y);
                    p.line_to(view.right(), view.bottom());
                    p.line_to(view.x, view.bottom());
                    p.close();
                    self.display.items.push(Item::Path {
                        path: p,
                        fill: Some(Paint { color: Color::rgb(1.0, 0.85, 0.2), alpha: 1.0 }),
                        stroke: Some(StrokeStyle { width: 0.6, color: Color::rgb(0.5, 0.4, 0.1), alpha: 1.0, dash: vec![], cap: 0, join: 0 }),
                        clip: None,
                        even_odd: false,
                    });
                }
                _ => {}
            }
        }
    }
}

fn default_font() -> FontInfo {
    FontInfo {
        std: Some(StdFont::new(crate::fonts::FontId::Arial, false, false)),
        name: "Helvetica".into(),
        is_cid: false,
        first_char: 0,
        widths: Vec::new(),
        width_map: HashMap::new(),
        default_width: 500.0,
        encoding: (0..256).map(|c| winansi_to_unicode(c as u8)).collect(),
        to_unicode: HashMap::new(),
        approximate: true,
    }
}

fn color_from_components(comps: &[f64]) -> Color {
    match comps.len() {
        1 => Color::gray(comps[0]),
        3 => Color::rgb(comps[0], comps[1], comps[2]),
        4 => Color::cmyk(comps[0], comps[1], comps[2], comps[3]),
        _ => Color::BLACK,
    }
}

fn token_to_obj(tok: Token) -> Option<Obj> {
    Some(match tok {
        Token::Int(i) => Obj::Int(i),
        Token::Real(f) => Obj::Real(f),
        Token::Str(s) => Obj::Str(s),
        Token::Name(n) => Obj::Name(n),
        Token::ArrayOpen => Obj::Array(Vec::new()),
        Token::Keyword(k) => match k.as_str() {
            "true" => Obj::Bool(true),
            "false" => Obj::Bool(false),
            "null" => Obj::Null,
            _ => return None,
        },
        _ => return None,
    })
}

fn num(operands: &[Obj], idx: usize) -> Option<f64> {
    operands.get(idx).and_then(|o| o.as_f64())
}

fn matrix_from(operands: &[Obj]) -> Option<Matrix> {
    if operands.len() < 6 {
        return None;
    }
    let v: Vec<f64> = operands.iter().filter_map(|o| o.as_f64()).collect();
    if v.len() < 6 {
        return None;
    }
    Some(Matrix::new(v[0], v[1], v[2], v[3], v[4], v[5]))
}

/// Parses a `/ToUnicode` CMap into code → text.
pub fn parse_tounicode(data: &[u8]) -> HashMap<u32, String> {
    let mut map = HashMap::new();
    let mut lex = Lexer::new(data);
    let mut pending: Vec<Obj> = Vec::new();
    loop {
        let tok = lex.next_token();
        match tok {
            Token::Eof => break,
            Token::Keyword(op) => match op.as_str() {
                "beginbfchar" => {
                    loop {
                        let a = lex.next_token();
                        if matches!(a, Token::Keyword(ref k) if k == "endbfchar") || matches!(a, Token::Eof) {
                            break;
                        }
                        let b = lex.next_token();
                        if let (Token::Str(src), Token::Str(dst)) = (a, b) {
                            map.insert(bytes_to_code(&src), utf16_to_string(&dst));
                        }
                    }
                }
                "beginbfrange" => loop {
                    let a = lex.next_token();
                    if matches!(a, Token::Keyword(ref k) if k == "endbfrange") || matches!(a, Token::Eof) {
                        break;
                    }
                    let b = lex.next_token();
                    let c = lex.next_token();
                    if let (Token::Str(lo), Token::Str(hi)) = (a, b) {
                        let code_lo = bytes_to_code(&lo);
                        let code_hi = bytes_to_code(&hi);
                        match c {
                            Token::Str(dst) => {
                                let base = utf16_to_string(&dst);
                                let mut first_char = base.chars().next().unwrap_or(' ');
                                for code in code_lo..=code_hi.min(code_lo + 512) {
                                    map.insert(code, first_char.to_string());
                                    first_char = char::from_u32(first_char as u32 + 1).unwrap_or(first_char);
                                }
                            }
                            Token::ArrayOpen => {
                                let mut idx = 0u32;
                                loop {
                                    let item = lex.next_token();
                                    match item {
                                        Token::Str(dst) => {
                                            map.insert(code_lo + idx, utf16_to_string(&dst));
                                            idx += 1;
                                        }
                                        Token::ArrayClose | Token::Eof => break,
                                        _ => {}
                                    }
                                }
                            }
                            _ => {}
                        }
                    }
                },
                _ => {}
            },
            other => {
                pending.clear();
                if let Some(o) = token_to_obj(other) {
                    pending.push(o);
                }
            }
        }
    }
    map
}

fn bytes_to_code(bytes: &[u8]) -> u32 {
    let mut code = 0u32;
    for b in bytes.iter().take(4) {
        code = (code << 8) | *b as u32;
    }
    code
}

fn utf16_to_string(bytes: &[u8]) -> String {
    let mut units = Vec::new();
    let mut i = 0;
    while i + 1 < bytes.len() {
        units.push(((bytes[i] as u16) << 8) | bytes[i + 1] as u16);
        i += 2;
    }
    if bytes.len() == 1 {
        return char::from_u32(bytes[0] as u32).map(|c| c.to_string()).unwrap_or_default();
    }
    char::decode_utf16(units).map(|c| c.unwrap_or('\u{FFFD}')).collect()
}

// ------------------------------------------------------------------------ SVG

pub struct SvgOptions {
    pub background: Option<String>,
    pub extra_attributes: String,
}

impl Default for SvgOptions {
    fn default() -> Self {
        SvgOptions { background: Some("#ffffff".into()), extra_attributes: String::new() }
    }
}

pub fn display_to_svg(display: &PageDisplay, opts: &SvgOptions) -> String {
    let mut out = String::with_capacity(4096);
    out.push_str(&format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {:.3} {:.3}\" width=\"{:.3}\" height=\"{:.3}\" preserveAspectRatio=\"xMidYMid meet\"{}>",
        display.width, display.height, display.width, display.height, opts.extra_attributes
    ));
    if let Some(bg) = &opts.background {
        out.push_str(&format!(
            "<rect x=\"0\" y=\"0\" width=\"{:.3}\" height=\"{:.3}\" fill=\"{}\"/>",
            display.width, display.height, bg
        ));
    }
    // clip definitions
    if !display.clips.is_empty() {
        out.push_str("<defs>");
        for (i, clip) in display.clips.iter().enumerate() {
            out.push_str(&format!(
                "<clipPath id=\"c{}\"><rect x=\"{:.2}\" y=\"{:.2}\" width=\"{:.2}\" height=\"{:.2}\"/></clipPath>",
                i,
                clip.rect.x,
                clip.rect.y,
                clip.rect.w.max(0.0),
                clip.rect.h.max(0.0)
            ));
        }
        out.push_str("</defs>");
    }
    let mut open_clip: Option<u32> = None;
    for item in &display.items {
        let clip = match item {
            Item::Path { clip, .. } => *clip,
            Item::Text(t) => t.clip,
            Item::Image(i) => i.clip,
        };
        if open_clip != clip {
            if open_clip.is_some() {
                out.push_str("</g>");
            }
            if let Some(c) = clip {
                out.push_str(&format!("<g clip-path=\"url(#c{c})\">"));
            }
            open_clip = clip;
        }
        match item {
            Item::Path { path, fill, stroke, even_odd, .. } => {
                out.push_str("<path d=\"");
                write_path_data(&mut out, path);
                out.push('"');
                if let Some(paint) = fill {
                    out.push_str(&format!(" fill=\"{}\"", paint.color.css()));
                    if paint.alpha < 1.0 {
                        out.push_str(&format!(" fill-opacity=\"{:.3}\"", paint.alpha));
                    }
                    if *even_odd {
                        out.push_str(" fill-rule=\"evenodd\"");
                    }
                } else {
                    out.push_str(" fill=\"none\"");
                }
                if let Some(stroke) = stroke {
                    out.push_str(&format!(
                        " stroke=\"{}\" stroke-width=\"{:.3}\"",
                        stroke.color.css(),
                        stroke.width.max(0.05)
                    ));
                    if stroke.alpha < 1.0 {
                        out.push_str(&format!(" stroke-opacity=\"{:.3}\"", stroke.alpha));
                    }
                    if !stroke.dash.is_empty() && stroke.dash.iter().any(|v| *v > 0.0) {
                        let dash: Vec<String> = stroke.dash.iter().map(|v| format!("{v:.2}")).collect();
                        out.push_str(&format!(" stroke-dasharray=\"{}\"", dash.join(" ")));
                    }
                    let cap = match stroke.cap {
                        1 => "round",
                        2 => "square",
                        _ => "butt",
                    };
                    let join = match stroke.join {
                        1 => "round",
                        2 => "bevel",
                        _ => "miter",
                    };
                    out.push_str(&format!(" stroke-linecap=\"{cap}\" stroke-linejoin=\"{join}\""));
                }
                out.push_str("/>");
            }
            Item::Image(img) => {
                let m = &img.mat;
                out.push_str(&format!(
                    "<image x=\"0\" y=\"0\" width=\"1\" height=\"1\" transform=\"matrix({:.5} {:.5} {:.5} {:.5} {:.3} {:.3})\" preserveAspectRatio=\"none\"",
                    m.a, m.b, m.c, m.d, m.e, m.f
                ));
                if img.alpha < 1.0 {
                    out.push_str(&format!(" opacity=\"{:.3}\"", img.alpha));
                }
                out.push_str(&format!(" href=\"data:{};base64,{}\"/>", img.data.mime, base64(&img.data.bytes)));
            }
            Item::Text(run) => {
                if run.glyphs.is_empty() {
                    continue;
                }
                out.push_str(&format!(
                    "<g transform=\"translate({:.3} {:.3}) rotate({:.3})\"><text x=\"0\" y=\"0\" font-size=\"{:.3}\" font-family=\"{}\" fill=\"{}\"",
                    run.x, run.y, run.angle, run.size.max(0.1), run.font.css_stack(), run.color.css()
                ));
                if run.alpha < 1.0 {
                    out.push_str(&format!(" fill-opacity=\"{:.3}\"", run.alpha));
                }
                out.push('>');
                for glyph in &run.glyphs {
                    let text = escape_xml(&glyph.text);
                    if glyph.text.trim().is_empty() {
                        out.push_str(&format!("<tspan x=\"{:.3}\" xml:space=\"preserve\">{}</tspan>", glyph.advance, text));
                    } else {
                        out.push_str(&format!("<tspan x=\"{:.3}\">{}</tspan>", glyph.advance, text));
                    }
                }
                out.push_str("</text></g>");
            }
        }
    }
    if open_clip.is_some() {
        out.push_str("</g>");
    }
    out.push_str("</svg>");
    out
}

fn write_path_data(out: &mut String, path: &Path) {
    for seg in &path.segs {
        match *seg {
            Seg::M(x, y) => out.push_str(&format!("M{x:.2} {y:.2}")),
            Seg::L(x, y) => out.push_str(&format!("L{x:.2} {y:.2}")),
            Seg::C(x1, y1, x2, y2, x3, y3) => out.push_str(&format!("C{x1:.2} {y1:.2} {x2:.2} {y2:.2} {x3:.2} {y3:.2}")),
            Seg::Z => out.push('Z'),
        }
        out.push(' ');
    }
}

pub fn escape_xml(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            c if (c as u32) < 32 => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn base64(data: &[u8]) -> String {
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        out.push(B64[((n >> 18) & 63) as usize] as char);
        out.push(B64[((n >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            out.push(B64[((n >> 6) & 63) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(B64[(n & 63) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

/// Text of a page with positions, ready for search/highlighting.
#[derive(Clone, Debug)]
pub struct TextPiece {
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub size: f64,
}

pub fn page_text_pieces(display: &PageDisplay) -> Vec<TextPiece> {
    let mut out = Vec::new();
    let mut last: Option<(f64, f64, f64, f64)> = None;
    for item in &display.items {
        if let Item::Text(run) = item {
            let width = run.width();
            let size = run.size.max(1.0);
            let x = run.x;
            let y = run.y - size * 0.8;
            let text = run.plain_text();
            let angle_ok = run.angle.abs() < 0.5;
            if angle_ok {
                if let Some((lx, ly, lw, lh)) = last {
                    let same_line = (ly - y).abs() < size * 0.35;
                    let close = (x - (lx + lw)).abs() < size * 1.5;
                    if same_line && close && !text.trim().is_empty() {
                        if let Some(prev) = out.last_mut() {
                            let piece: &mut TextPiece = prev;
                            piece.text.push_str(&text);
                            piece.w = (x + width - piece.x).max(piece.w);
                            last = Some((piece.x, piece.y, piece.w, piece.h));
                            continue;
                        }
                    }
                }
                let piece = TextPiece { text, x, y, w: width, h: lh(size, run), size };
                last = Some((piece.x, piece.y, piece.w, piece.h));
                out.push(piece);
            } else {
                out.push(TextPiece { text, x, y, w: width, h: size, size });
            }
        }
    }
    out
}

fn lh(size: f64, run: &TextRun) -> f64 {
    size * (run.font.ascender() - run.font.descender())
}


pub fn render_svg(doc: &Doc, page_index: usize) -> String {
    let display = Renderer::new(doc).render_page(page_index);
    display_to_svg(&display, &SvgOptions::default())
}

pub fn page_text(doc: &Doc, page_index: usize) -> String {
    let display = Renderer::new(doc).render_page(page_index);
    let mut out = String::new();
    let mut last_y: Option<f64> = None;
    for piece in page_text_pieces(&display) {
        if let Some(y) = last_y {
            if (y - piece.y).abs() > piece.size * 0.4 {
                out.push('\n');
            } else if !out.ends_with(' ') {
                out.push(' ');
            }
        }
        out.push_str(&piece.text);
        last_y = Some(piece.y);
    }
    out
}
