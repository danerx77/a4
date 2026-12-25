//! Demo documents for the home screen – port of `src/lib/samples.ts`
//! (the digitally signed variants need a PKI stack and are not generated here).

use crate::build::encode_pdf_text;
use crate::fonts::{FontId, StdFont};
use crate::object::{Dict, Obj, ObjRef};
use crate::render::Color;
use crate::writer::{format_real, Builder};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SampleKind {
    Report,
    Contract,
    Deck,
}

impl SampleKind {
    pub fn id(self) -> &'static str {
        match self {
            SampleKind::Report => "report",
            SampleKind::Contract => "contract",
            SampleKind::Deck => "deck",
        }
    }
    pub fn from_id(s: &str) -> Option<SampleKind> {
        match s {
            "report" => Some(SampleKind::Report),
            "contract" => Some(SampleKind::Contract),
            "deck" => Some(SampleKind::Deck),
            _ => None,
        }
    }
}

pub struct SampleInfo {
    pub kind: SampleKind,
    pub title: &'static str,
    pub desc: &'static str,
    pub color: &'static str,
}

pub const SAMPLE_INFO: [SampleInfo; 3] = [
    SampleInfo { kind: SampleKind::Report, title: "Raport kwartalny Q3", desc: "8 stron · A4", color: "#1473e6" },
    SampleInfo { kind: SampleKind::Contract, title: "Umowa ramowa", desc: "6 stron · A4 + 1 pozioma", color: "#2d9d78" },
    SampleInfo { kind: SampleKind::Deck, title: "Prezentacja produktu", desc: "5 slajdów · 16:9", color: "#d9480f" },
];

struct Spec {
    name: &'static str,
    tag: &'static str,
    accent: &'static str,
    chapters: &'static [&'static str],
    landscape_every: Option<usize>,
    size: (f64, f64),
    deck: bool,
}

fn spec(kind: SampleKind) -> Spec {
    match kind {
        SampleKind::Report => Spec {
            name: "Raport kwartalny Q3.pdf",
            tag: "RAP",
            accent: "#1473e6",
            chapters: &[
                "Podsumowanie zarządu",
                "Wyniki sprzedaży",
                "Analiza rynku",
                "Koszty operacyjne",
                "Plan inwestycji",
                "Zespół i rekrutacja",
                "Ryzyka i szanse",
                "Wnioski i rekomendacje",
            ],
            landscape_every: None,
            size: (595.0, 842.0),
            deck: false,
        },
        SampleKind::Contract => Spec {
            name: "Umowa ramowa.pdf",
            tag: "UMO",
            accent: "#2d9d78",
            chapters: &[
                "Strony umowy",
                "Przedmiot umowy",
                "Harmonogram płatności",
                "Odpowiedzialność stron",
                "Poufność informacji",
                "Postanowienia końcowe",
            ],
            landscape_every: Some(2),
            size: (595.0, 842.0),
            deck: false,
        },
        SampleKind::Deck => Spec {
            name: "Prezentacja produktu.pdf",
            tag: "PRE",
            accent: "#d9480f",
            chapters: &["Witamy", "Problem klientów", "Nasze rozwiązanie", "Plan wdrożenia", "Pytania i odpowiedzi"],
            landscape_every: None,
            size: (960.0, 540.0),
            deck: true,
        },
    }
}

const LOREM: [&str; 6] = [
    "Zgodnie z przyjętymi założeniami, wyniki za ostatni okres przekroczyły prognozy o kilka punktów procentowych.",
    "Zespół projektowy zakończył kluczowe prace analityczne i przekazał rekomendacje do dalszej weryfikacji.",
    "Dzięki optymalizacji procesów udało się skrócić średni czas realizacji zamówienia o około jedną czwartą.",
    "W kolejnym kwartale planujemy rozszerzyć zakres działań i uruchomić pilotaż w dwóch nowych lokalizacjach.",
    "Szczegółowe zestawienia znajdują się w załącznikach, a źródła danych zostały zweryfikowane niezależnie.",
    "Wszystkie zmiany wymagają akceptacji obu stron i muszą zostać potwierdzone na piśmie przed wejściem w życie.",
];

fn parse_hex(hex: &str) -> Color {
    Color::from_css(hex)
}

fn mix(color: Color, amount: f64) -> Color {
    Color::rgb(
        color.r + (1.0 - color.r) * amount,
        color.g + (1.0 - color.g) * amount,
        color.b + (1.0 - color.b) * amount,
    )
}

struct Pen {
    content: Vec<u8>,
}

impl Pen {
    fn new() -> Pen {
        Pen { content: Vec::new() }
    }

    fn op(&mut self, s: &str) {
        self.content.extend_from_slice(s.as_bytes());
        self.content.push(b'\n');
    }

    fn rect(&mut self, x: f64, y: f64, w: f64, h: f64, fill: Option<Color>, stroke: Option<(Color, f64)>) {
        if let Some(c) = fill {
            self.op(&format!("{} {} {} rg", format_real(c.r), format_real(c.g), format_real(c.b)));
        }
        if let Some((c, wd)) = stroke {
            self.op(&format!(
                "{} {} {} RG {} w",
                format_real(c.r),
                format_real(c.g),
                format_real(c.b),
                format_real(wd)
            ));
        }
        self.op(&format!(
            "{} {} {} {} re {}",
            format_real(x),
            format_real(y),
            format_real(w),
            format_real(h),
            if fill.is_some() && stroke.is_some() {
                "B"
            } else if fill.is_some() {
                "f"
            } else {
                "S"
            }
        ));
    }

    #[allow(clippy::too_many_arguments)]
    fn text(&mut self, font: &str, text: &str, x: f64, y: f64, size: f64, color: Color) {
        self.op(&format!(
            "BT /{} {} Tf {} {} {} rg {} {} Td {} Tj ET",
            font,
            format_real(size),
            format_real(color.r),
            format_real(color.g),
            format_real(color.b),
            format_real(x),
            format_real(y),
            hex_text(&encode_pdf_text(text))
        ));
    }
}

fn hex_text(bytes: &[u8]) -> String {
    let mut out = String::from("<");
    for b in bytes {
        out.push_str(&format!("{b:02X}"));
    }
    out.push('>');
    out
}

fn wrap(text: &str, size: f64, max_w: f64) -> Vec<String> {
    let font = StdFont::new(FontId::Arial, false, false);
    let mut lines = Vec::new();
    let mut line = String::new();
    for word in text.split(' ') {
        let candidate = if line.is_empty() { word.to_string() } else { format!("{line} {word}") };
        if font.text_width(&candidate, size) > max_w && !line.is_empty() {
            lines.push(line.clone());
            line = word.to_string();
        } else {
            line = candidate;
        }
    }
    if !line.is_empty() {
        lines.push(line);
    }
    lines
}

fn add_font(b: &mut Builder, base: &str) -> Obj {
    Obj::Ref(crate::build::standard_font_object(b, base))
}

/// Builds one of the demo documents; returns (file name, bytes).
pub fn make_sample(kind: SampleKind, now: i64) -> (String, Vec<u8>) {
    let spec = spec(kind);
    let mut b = Builder::new();
    let regular = add_font(&mut b, "Helvetica");
    let bold = add_font(&mut b, "Helvetica-Bold");
    let accent = parse_hex(spec.accent);
    let white = Color::WHITE;
    let gray = Color::rgb(0.25, 0.27, 0.30);

    let mut pages: Vec<ObjRef> = Vec::new();
    for (i, chapter) in spec.chapters.iter().enumerate() {
        let landscape = spec.landscape_every.map(|e| i == e).unwrap_or(spec.deck);
        let (w, h) = if spec.landscape_every.is_some() && landscape {
            (spec.size.1, spec.size.0)
        } else {
            spec.size
        };
        let mut pen = Pen::new();
        let margin = 48.0;
        pen.rect(0.0, 0.0, w, h, Some(white), None);

        let block_h = if landscape { 78.0 } else { 64.0 };
        let block_y = h - 78.0 - block_h;
        pen.rect(margin, block_y, w - margin * 2.0, block_h, Some(accent), None);
        pen.text("bold", chapter, margin + 18.0, block_y + block_h / 2.0 - 8.0, if landscape { 26.0 } else { 21.0 }, white);
        let subtitle = format!("{} · rozdział {}", spec.name.trim_end_matches(".pdf"), i + 1);
        pen.text("regular", &subtitle, margin + 18.0, block_y + 12.0, 9.5, white);

        let mut y = block_y - 34.0;
        let col_w = if landscape { (w - margin * 2.0 - 30.0) / 2.0 } else { w - margin * 2.0 };
        let paragraphs = [LOREM[i % LOREM.len()], LOREM[(i + 2) % LOREM.len()], LOREM[(i + 4) % LOREM.len()]];
        for p in 0..if landscape { 2 } else { 3 } {
            for line in wrap(paragraphs[p], 11.0, col_w) {
                pen.text("regular", &line, margin, y, 11.0, gray);
                y -= 16.0;
            }
            y -= 10.0;
        }

        let fig_x = if landscape { margin + col_w + 30.0 } else { margin };
        let fig_top = if landscape { block_y - 30.0 } else { y - 10.0 };
        let fig_h = if landscape { 220.0 } else { 170.0 };
        let fig_w = col_w;
        pen.rect(fig_x, fig_top - fig_h, fig_w, fig_h, Some(mix(accent, 0.92)), Some((mix(accent, 0.7), 0.8)));
        let bars = 7.0;
        let bw = (fig_w - 40.0) / bars;
        for bar in 0..7 {
            let v = 0.25 + 0.7 * (((bar as f64 + 1.0) * (i as f64 + 2.0) * 0.9).sin()).abs();
            let bh = (fig_h - 40.0) * v;
            pen.rect(
                fig_x + 20.0 + bar as f64 * bw + 4.0,
                fig_top - fig_h + 20.0,
                bw - 8.0,
                bh,
                Some(mix(accent, if bar % 2 == 1 { 0.25 } else { 0.0 })),
                None,
            );
        }
        let caption = format!("Rys. {}. Wartości w ujęciu kwartalnym", i + 1);
        pen.text("regular", &caption, fig_x, fig_top - fig_h - 16.0, 9.0, Color::rgb(0.45, 0.45, 0.5));

        let tag = format!("{}-{}", spec.tag, i + 1);
        let tag_size = if landscape { 64.0 } else { 76.0 };
        let tag_font = StdFont::new(FontId::Arial, true, false);
        let tw = tag_font.text_width(&tag, tag_size);
        pen.text("bold", &tag, w - margin - tw, 78.0, tag_size, mix(accent, 0.82));

        let content = b.add_content(pen.content);
        let mut dict = Dict::new();
        dict.set("Type", "Page");
        dict.set("MediaBox", Obj::Array(vec![0.into(), 0.into(), Obj::Real(w), Obj::Real(h)]));
        dict.set("Contents", Obj::Ref(content));
        dict.set(
            "Resources",
            Obj::Dict(Dict::new().with("Font", Obj::Dict(Dict::new().with("regular", regular.clone()).with("bold", bold.clone())))),
        );
        let page = b.add_page(dict);
        pages.push(page);
    }

    // bookmarks mirroring the chapters
    let entries: Vec<crate::build::OutlineEntry> = spec
        .chapters
        .iter()
        .enumerate()
        .map(|(i, c)| crate::build::OutlineEntry { title: c.to_string(), page: i, children: Vec::new() })
        .collect();
    crate::build::write_outline(&mut b, &entries);

    let mut info = Dict::new();
    info.set("Title", Obj::text(spec.name.trim_end_matches(".pdf")));
    info.set("Producer", Obj::text("PdfForge"));
    info.set("Creator", Obj::text("PdfForge"));
    let (y, m, d) = crate::stamp::civil_from_days(now.div_euclid(86_400));
    info.set("CreationDate", Obj::text(&format!("D:{y:04}{m:02}{d:02}000000Z")));
    b.info = Some(b.add(Obj::Dict(info)));
    let _ = pages;

    (spec.name.to_string(), b.to_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::document::Doc;
    use crate::render;

    #[test]
    fn report_sample_parses_and_renders() {
        let (name, bytes) = make_sample(SampleKind::Report, 1_700_000_000);
        assert_eq!(name, "Raport kwartalny Q3.pdf");
        let doc = Doc::parse(&bytes, None).expect("parse sample");
        assert_eq!(doc.page_count(), 8);
        let svg = render::render_svg(&doc, 0);
        assert!(svg.starts_with("<svg"), "{}", &svg[..64.min(svg.len())]);
        let text = render::page_text(&doc, 0);
        assert!(text.contains("Podsumowanie"), "text was: {text}");
        assert!(text.contains("RAP-1"), "text was: {text}");
    }

    #[test]
    fn contract_has_landscape_page() {
        let (_, bytes) = make_sample(SampleKind::Contract, 1_700_000_000);
        let doc = Doc::parse(&bytes, None).unwrap();
        let pages = doc.pages();
        assert_eq!(pages.len(), 6);
        assert!(pages[2].w > pages[2].h, "page 3 should be landscape");
    }

    #[test]
    fn polish_text_roundtrips() {
        let (_, bytes) = make_sample(SampleKind::Contract, 0);
        let doc = Doc::parse(&bytes, None).unwrap();
        let text = render::page_text(&doc, 1);
        assert!(text.contains("Przedmiot umowy"), "{text}");
        // the Latin-2 glyph names must resolve back to Polish characters
        assert!(text.contains('ł') || text.contains('ą') || text.contains('ę'), "{text}");
    }
}
