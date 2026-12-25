//! Document model edited by the UI – a 1:1 port of `src/lib/types.ts`.

use std::collections::BTreeMap;

use crate::fonts::FontId;

#[derive(Clone, Debug)]
pub struct CoverRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub color: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TextAlign {
    Left,
    Center,
    Right,
}

impl TextAlign {
    pub fn id(self) -> &'static str {
        match self {
            TextAlign::Left => "left",
            TextAlign::Center => "center",
            TextAlign::Right => "right",
        }
    }
    pub fn from_id(s: &str) -> TextAlign {
        match s {
            "center" => TextAlign::Center,
            "right" => TextAlign::Right,
            _ => TextAlign::Left,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TextScript {
    Normal,
    Super,
    Sub,
}

#[derive(Clone, Debug)]
pub struct TextEdit {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub text: String,
    pub font: FontId,
    pub bold: bool,
    pub underline: bool,
    pub size: f64,
    pub color: String,
    pub italic: bool,
    pub align: TextAlign,
    pub script: TextScript,
    pub line_h: f64,
    pub tracking: f64,
    pub hscale: f64,
    pub cover: Option<CoverRect>,
}

impl TextEdit {
    pub fn new(id: &str, x: f64, y: f64, text: &str) -> TextEdit {
        TextEdit {
            id: id.to_string(),
            x,
            y,
            text: text.to_string(),
            font: FontId::Arial,
            bold: false,
            underline: false,
            size: 12.0,
            color: "#111111".into(),
            italic: false,
            align: TextAlign::Left,
            script: TextScript::Normal,
            line_h: 1.2,
            tracking: 0.0,
            hscale: 100.0,
            cover: None,
        }
    }
}

#[derive(Clone, Debug)]
pub struct ImageEdit {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub bytes: Vec<u8>,
    pub mime: String,
    pub opacity: f64,
}

#[derive(Clone, Debug)]
pub struct LinkEdit {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub url: Option<String>,
    pub page: Option<usize>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AnnotKind {
    Note,
    Highlight,
    Underline,
    Strike,
    Rect,
    Ellipse,
    Line,
    Arrow,
    Ink,
}

impl AnnotKind {
    pub fn id(self) -> &'static str {
        match self {
            AnnotKind::Note => "note",
            AnnotKind::Highlight => "highlight",
            AnnotKind::Underline => "underline",
            AnnotKind::Strike => "strike",
            AnnotKind::Rect => "rect",
            AnnotKind::Ellipse => "ellipse",
            AnnotKind::Line => "line",
            AnnotKind::Arrow => "arrow",
            AnnotKind::Ink => "ink",
        }
    }
    pub fn from_id(s: &str) -> AnnotKind {
        match s {
            "highlight" => AnnotKind::Highlight,
            "underline" => AnnotKind::Underline,
            "strike" => AnnotKind::Strike,
            "rect" => AnnotKind::Rect,
            "ellipse" => AnnotKind::Ellipse,
            "line" => AnnotKind::Line,
            "arrow" => AnnotKind::Arrow,
            "ink" => AnnotKind::Ink,
            _ => AnnotKind::Note,
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            AnnotKind::Note => "Notatka",
            AnnotKind::Highlight => "Zakreślenie",
            AnnotKind::Underline => "Podkreślenie",
            AnnotKind::Strike => "Przekreślenie",
            AnnotKind::Rect => "Prostokąt",
            AnnotKind::Ellipse => "Elipsa",
            AnnotKind::Line => "Linia",
            AnnotKind::Arrow => "Strzałka",
            AnnotKind::Ink => "Odręczne",
        }
    }
}

#[derive(Clone, Debug)]
pub struct AnnotReply {
    pub id: String,
    pub author: String,
    pub text: String,
    pub ts: i64,
}

#[derive(Clone, Debug)]
pub struct Annot {
    pub id: String,
    pub kind: AnnotKind,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub quads: Vec<(f64, f64, f64, f64)>,
    pub points: Vec<(f64, f64)>,
    pub color: String,
    pub width: f64,
    pub opacity: f64,
    pub text: String,
    pub author: String,
    pub ts: i64,
    pub replies: Vec<AnnotReply>,
    pub resolved: bool,
}

impl Annot {
    pub fn new(id: &str, kind: AnnotKind, x: f64, y: f64, w: f64, h: f64) -> Annot {
        Annot {
            id: id.to_string(),
            kind,
            x,
            y,
            w,
            h,
            quads: Vec::new(),
            points: Vec::new(),
            color: "#f5c400".into(),
            width: 1.5,
            opacity: 1.0,
            text: String::new(),
            author: "Ja".into(),
            ts: 0,
            replies: Vec::new(),
            resolved: false,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FieldType {
    Text,
    Checkbox,
    Radio,
    Dropdown,
    List,
    Button,
    Signature,
}

impl FieldType {
    pub fn id(self) -> &'static str {
        match self {
            FieldType::Text => "text",
            FieldType::Checkbox => "checkbox",
            FieldType::Radio => "radio",
            FieldType::Dropdown => "dropdown",
            FieldType::List => "list",
            FieldType::Button => "button",
            FieldType::Signature => "signature",
        }
    }
    pub fn from_id(s: &str) -> FieldType {
        match s {
            "checkbox" => FieldType::Checkbox,
            "radio" => FieldType::Radio,
            "dropdown" => FieldType::Dropdown,
            "list" => FieldType::List,
            "button" => FieldType::Button,
            "signature" => FieldType::Signature,
            _ => FieldType::Text,
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            FieldType::Text => "Pole tekstowe",
            FieldType::Checkbox => "Pole wyboru",
            FieldType::Radio => "Przycisk opcji",
            FieldType::Dropdown => "Lista rozwijana",
            FieldType::List => "Lista",
            FieldType::Button => "Przycisk",
            FieldType::Signature => "Podpis",
        }
    }
}

#[derive(Clone, Debug)]
pub struct FormFieldDef {
    pub id: String,
    pub kind: FieldType,
    pub name: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub value: String,
    pub options: Vec<String>,
    pub export_value: String,
    pub checked: bool,
    pub required: bool,
    pub read_only: bool,
    pub multiline: bool,
    pub password: bool,
    pub max_len: Option<i64>,
    pub font_size: f64,
    pub tooltip: String,
    pub border: bool,
    pub border_color: String,
    pub fill: String,
    pub text_color: String,
    pub caption: String,
    pub action: String,
    pub url: String,
}

impl FormFieldDef {
    pub fn new(id: &str, kind: FieldType, name: &str, x: f64, y: f64, w: f64, h: f64) -> FormFieldDef {
        FormFieldDef {
            id: id.to_string(),
            kind,
            name: name.to_string(),
            x,
            y,
            w,
            h,
            value: String::new(),
            options: Vec::new(),
            export_value: "Tak".into(),
            checked: false,
            required: false,
            read_only: false,
            multiline: kind == FieldType::Text,
            password: false,
            max_len: None,
            font_size: 11.0,
            tooltip: String::new(),
            border: true,
            border_color: "#333333".into(),
            fill: "#ffffff".into(),
            text_color: "#111111".into(),
            caption: name.to_string(),
            action: "none".into(),
            url: String::new(),
        }
    }
}

#[derive(Clone, Debug)]
pub struct Watermark {
    pub enabled: bool,
    pub text: String,
    pub font: FontId,
    pub bold: bool,
    pub italic: bool,
    pub size: f64,
    pub color: String,
    pub opacity: f64,
    pub angle: f64,
    pub range_from: usize,
    pub range_to: usize,
}

impl Default for Watermark {
    fn default() -> Self {
        Watermark {
            enabled: false,
            text: "POUFNE".into(),
            font: FontId::Arial,
            bold: true,
            italic: false,
            size: 64.0,
            color: "#9aa0a6".into(),
            opacity: 0.22,
            angle: 45.0,
            range_from: 0,
            range_to: 0,
        }
    }
}

#[derive(Clone, Debug)]
pub struct PageItem {
    pub id: String,
    pub src: Option<String>,
    pub index: usize,
    pub rotation: i64,
    pub w: f64,
    pub h: f64,
    pub texts: Vec<TextEdit>,
    pub images: Vec<ImageEdit>,
    pub links: Vec<LinkEdit>,
    pub annots: Vec<Annot>,
    pub fields: Vec<FormFieldDef>,
    pub removed_file_annots: Vec<usize>,
}

impl PageItem {
    pub fn blank(id: &str, w: f64, h: f64) -> PageItem {
        PageItem {
            id: id.to_string(),
            src: None,
            index: 0,
            rotation: 0,
            w,
            h,
            texts: Vec::new(),
            images: Vec::new(),
            links: Vec::new(),
            annots: Vec::new(),
            fields: Vec::new(),
            removed_file_annots: Vec::new(),
        }
    }

    pub fn from_source(id: &str, src: &str, index: usize, w: f64, h: f64) -> PageItem {
        let mut page = PageItem::blank(id, w, h);
        page.src = Some(src.to_string());
        page.index = index;
        page
    }
}

#[derive(Clone, Debug, Default)]
pub struct HFLine {
    pub l: String,
    pub c: String,
    pub r: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NumStyle {
    Arabic,
    Roman,
    RomanUpper,
    Alpha,
    AlphaUpper,
}

impl NumStyle {
    pub fn id(self) -> &'static str {
        match self {
            NumStyle::Arabic => "arabic",
            NumStyle::Roman => "roman",
            NumStyle::RomanUpper => "ROMAN",
            NumStyle::Alpha => "alpha",
            NumStyle::AlphaUpper => "ALPHA",
        }
    }
    pub fn from_id(s: &str) -> NumStyle {
        match s {
            "roman" => NumStyle::Roman,
            "ROMAN" => NumStyle::RomanUpper,
            "alpha" => NumStyle::Alpha,
            "ALPHA" => NumStyle::AlphaUpper,
            _ => NumStyle::Arabic,
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            NumStyle::Arabic => "1, 2, 3",
            NumStyle::Roman => "i, ii, iii",
            NumStyle::RomanUpper => "I, II, III",
            NumStyle::Alpha => "a, b, c",
            NumStyle::AlphaUpper => "A, B, C",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DateFormat {
    Dmy,
    Iso,
    Long,
}

impl DateFormat {
    pub fn id(self) -> &'static str {
        match self {
            DateFormat::Dmy => "dmy",
            DateFormat::Iso => "iso",
            DateFormat::Long => "long",
        }
    }
    pub fn from_id(s: &str) -> DateFormat {
        match s {
            "iso" => DateFormat::Iso,
            "long" => DateFormat::Long,
            _ => DateFormat::Dmy,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Zone {
    Header,
    Footer,
}

impl Zone {
    pub fn id(self) -> &'static str {
        match self {
            Zone::Header => "header",
            Zone::Footer => "footer",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Align {
    Left,
    Center,
    Right,
}

impl Align {
    pub fn id(self) -> &'static str {
        match self {
            Align::Left => "l",
            Align::Center => "c",
            Align::Right => "r",
        }
    }
    pub fn from_id(s: &str) -> Align {
        match s {
            "l" => Align::Left,
            "r" => Align::Right,
            _ => Align::Center,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Subset {
    All,
    Odd,
    Even,
}

impl Subset {
    pub fn id(self) -> &'static str {
        match self {
            Subset::All => "all",
            Subset::Odd => "odd",
            Subset::Even => "even",
        }
    }
    pub fn from_id(s: &str) -> Subset {
        match s {
            "odd" => Subset::Odd,
            "even" => Subset::Even,
            _ => Subset::All,
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct HFPageRule {
    pub hide: bool,
    pub show: bool,
    pub number: Option<i64>,
    pub num_style: Option<NumStyle>,
    pub fmt: String,
    pub zone: Option<Zone>,
    pub align: Option<Align>,
    pub size: Option<f64>,
    pub color: Option<String>,
    pub margin_v: Option<f64>,
    pub margin_h: Option<f64>,
    pub font: Option<FontId>,
    pub bold: Option<bool>,
    pub underline: Option<bool>,
    pub opacity: Option<f64>,
}

impl HFPageRule {
    pub fn is_empty(&self) -> bool {
        !self.hide
            && !self.show
            && self.number.is_none()
            && self.num_style.is_none()
            && self.fmt.is_empty()
            && self.zone.is_none()
            && self.align.is_none()
            && self.size.is_none()
            && self.color.is_none()
            && self.margin_v.is_none()
            && self.margin_h.is_none()
            && self.font.is_none()
            && self.bold.is_none()
            && self.underline.is_none()
            && self.opacity.is_none()
    }
}

#[derive(Clone, Debug)]
pub struct HFSettings {
    pub enabled: bool,
    pub header: HFLine,
    pub footer: HFLine,
    pub font: FontId,
    pub bold: bool,
    pub underline: bool,
    pub size: f64,
    pub color: String,
    pub opacity: f64,
    pub margin_top: f64,
    pub margin_bottom: f64,
    pub margin_left: f64,
    pub margin_right: f64,
    pub start: i64,
    pub num_style: NumStyle,
    pub date_format: DateFormat,
    pub range_from: usize,
    pub range_to: usize,
    pub subset: Subset,
    pub page_rules: BTreeMap<usize, HFPageRule>,
}

impl Default for HFSettings {
    fn default() -> Self {
        HFSettings {
            enabled: false,
            header: HFLine::default(),
            footer: HFLine::default(),
            font: FontId::Arial,
            bold: false,
            underline: false,
            size: 10.0,
            color: "#000000".into(),
            opacity: 1.0,
            margin_top: 0.5,
            margin_bottom: 0.5,
            margin_left: 1.0,
            margin_right: 1.0,
            start: 1,
            num_style: NumStyle::Arabic,
            date_format: DateFormat::Dmy,
            range_from: 0,
            range_to: 0,
            subset: Subset::All,
            page_rules: BTreeMap::new(),
        }
    }
}

impl HFSettings {
    pub fn has_content(&self) -> bool {
        [&self.header.l, &self.header.c, &self.header.r, &self.footer.l, &self.footer.c, &self.footer.r]
            .iter()
            .any(|t| !t.trim().is_empty())
    }
}

#[derive(Clone, Debug)]
pub struct DocSpec {
    pub name: String,
    pub pages: Vec<PageItem>,
    pub hf: HFSettings,
    pub wm: Option<Watermark>,
    /// document metadata edited in the "Właściwości" dialog
    pub title: String,
    pub author: String,
    pub subject: String,
    pub keywords: String,
    pub creator: String,
}

impl DocSpec {
    pub fn new(name: &str) -> DocSpec {
        DocSpec {
            name: name.to_string(),
            pages: Vec::new(),
            hf: HFSettings::default(),
            wm: None,
            title: name.trim_end_matches(".pdf").trim_end_matches(".PDF").to_string(),
            author: String::new(),
            subject: String::new(),
            keywords: String::new(),
            creator: "PdfForge".into(),
        }
    }
}
