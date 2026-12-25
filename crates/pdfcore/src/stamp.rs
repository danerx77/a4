//! Header / footer + page numbering – direct port of `src/lib/headerFooter.ts`.

use crate::fonts::FontId;
use crate::spec::{Align, DocSpec, HFSettings, NumStyle, Zone};

pub const IN: f64 = 72.0;
pub const LINE_H: f64 = 1.2;

/// Distance from the top of a 1em line box to the baseline (same numbers as the
/// TypeScript app, which used metric compatible fonts).
pub fn baseline(font: FontId) -> f64 {
    match font {
        FontId::Arial => 0.8467,
        FontId::Times => 0.8374,
        FontId::Courier => 0.7661,
        FontId::Noto => 0.888,
    }
}

pub fn font_label(font: FontId) -> &'static str {
    match font {
        FontId::Arial => "Arial",
        FontId::Times => "Times New Roman",
        FontId::Courier => "Courier New",
        FontId::Noto => "Noto Sans",
    }
}

pub const FONT_SIZES: [f64; 16] = [6.0, 7.0, 8.0, 9.0, 10.0, 11.0, 12.0, 14.0, 16.0, 18.0, 20.0, 24.0, 28.0, 36.0, 48.0, 72.0];

pub const NUMBER_FORMATS: [(&str, &str, &str); 7] = [
    ("n", "1", "<<1>>"),
    ("page", "Strona 1", "Strona <<1>>"),
    ("of", "1 z N", "<<1>> z <<N>>"),
    ("pageof", "Strona 1 z N", "Strona <<1>> z <<N>>"),
    ("dash", "– 1 –", "– <<1>> –"),
    ("bates", "Bates 000001", "<<bates>>"),
    ("bates-p", "Bates AKTA-000001", "AKTA-<<bates>>"),
];

fn to_roman(mut n: i64) -> String {
    if n <= 0 || n >= 4000 {
        return n.to_string();
    }
    const MAP: [(i64, &str); 13] = [
        (1000, "m"),
        (900, "cm"),
        (500, "d"),
        (400, "cd"),
        (100, "c"),
        (90, "xc"),
        (50, "l"),
        (40, "xl"),
        (10, "x"),
        (9, "ix"),
        (5, "v"),
        (4, "iv"),
        (1, "i"),
    ];
    let mut out = String::new();
    for (v, s) in MAP {
        while n >= v {
            out.push_str(s);
            n -= v;
        }
    }
    out
}

fn to_alpha(mut n: i64) -> String {
    if n <= 0 {
        return n.to_string();
    }
    let mut out = String::new();
    while n > 0 {
        n -= 1;
        out.insert(0, (b'a' + (n % 26) as u8) as char);
        n /= 26;
    }
    out
}

pub fn format_number(n: i64, style: NumStyle) -> String {
    match style {
        NumStyle::Roman => to_roman(n),
        NumStyle::RomanUpper => to_roman(n).to_uppercase(),
        NumStyle::Alpha => to_alpha(n),
        NumStyle::AlphaUpper => to_alpha(n).to_uppercase(),
        NumStyle::Arabic => n.to_string(),
    }
}

const MONTHS_PL: [&str; 12] = [
    "stycznia",
    "lutego",
    "marca",
    "kwietnia",
    "maja",
    "czerwca",
    "lipca",
    "sierpnia",
    "września",
    "października",
    "listopada",
    "grudnia",
];

/// `timestamp` is seconds since the Unix epoch.
pub fn format_date(timestamp: i64, format: crate::spec::DateFormat) -> String {
    let (y, m, d) = civil_from_days(timestamp.div_euclid(86_400));
    match format {
        crate::spec::DateFormat::Iso => format!("{y:04}-{m:02}-{d:02}"),
        crate::spec::DateFormat::Long => format!("{d} {} {y}", MONTHS_PL[(m as usize - 1).min(11)]),
        crate::spec::DateFormat::Dmy => format!("{d:02}.{m:02}.{y:04}"),
    }
}

/// Howard Hinnant's days → civil date algorithm.
pub fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

#[derive(Clone, Debug)]
pub struct StampItem {
    pub zone: Zone,
    pub align: Align,
    pub text: String,
    pub size: Option<f64>,
    pub color: Option<String>,
    pub margin_v: Option<f64>,
    pub margin_h: Option<f64>,
    pub font: Option<FontId>,
    pub bold: Option<bool>,
    pub underline: Option<bool>,
    pub opacity: Option<f64>,
}

fn rule_look(rule: Option<&crate::spec::HFPageRule>) -> StampItem {
    let mut item = StampItem {
        zone: Zone::Footer,
        align: Align::Center,
        text: String::new(),
        size: None,
        color: None,
        margin_v: None,
        margin_h: None,
        font: None,
        bold: None,
        underline: None,
        opacity: None,
    };
    if let Some(r) = rule {
        item.size = r.size;
        item.color = r.color.clone();
        item.margin_v = r.margin_v;
        item.margin_h = r.margin_h;
        item.font = r.font;
        item.bold = r.bold;
        item.underline = r.underline;
        item.opacity = r.opacity;
    }
    item
}

pub fn applies_to(hf: &HFSettings, pos: usize, count: usize) -> bool {
    let p = pos + 1;
    let from = if hf.range_from > 0 { hf.range_from } else { 1 };
    let to = if hf.range_to > 0 { hf.range_to.min(count) } else { count };
    if p < from || p > to {
        return false;
    }
    match hf.subset {
        crate::spec::Subset::Odd if p % 2 == 0 => false,
        crate::spec::Subset::Even if p % 2 == 1 => false,
        _ => true,
    }
}

pub fn resolve_text(tpl: &str, hf: &HFSettings, pos: usize, count: usize, file_name: &str, num_override: Option<i64>, now: i64) -> String {
    let n = num_override.unwrap_or(hf.start + pos as i64);
    let total = hf.start + count as i64 - 1;
    let today = format_date(now, hf.date_format);

    // Bates numbering: <<bates>> / <<bates:8>>
    let mut out = String::with_capacity(tpl.len() + 8);
    let chars: Vec<char> = tpl.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '<' && chars.get(i + 1) == Some(&'<') {
            // find closing >>
            let mut j = i + 2;
            while j + 1 < chars.len() && !(chars[j] == '>' && chars[j + 1] == '>') {
                j += 1;
            }
            if j + 1 < chars.len() {
                let token: String = chars[i + 2..j].iter().collect();
                let token = token.trim().to_string();
                let lower = token.to_ascii_lowercase();
                if let Some(digits) = lower.strip_prefix("bates") {
                    let width = digits
                        .trim_start_matches(':')
                        .trim()
                        .parse::<usize>()
                        .unwrap_or(6)
                        .clamp(1, 12);
                    out.push_str(&format!("{:0width$}", n, width = width));
                    i = j + 2;
                    continue;
                }
                match lower.as_str() {
                    "1" => {
                        out.push_str(&format_number(n, hf.num_style));
                    }
                    "n" => {
                        out.push_str(&format_number(total, hf.num_style));
                    }
                    "data" => out.push_str(&today),
                    "plik" => out.push_str(strip_pdf_ext(file_name)),
                    _ => {
                        out.push('<');
                        out.push('<');
                        out.push_str(&token);
                        out.push('>');
                        out.push('>');
                    }
                }
                i = j + 2;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

pub fn strip_pdf_ext(name: &str) -> &str {
    if name.len() > 4 && name.as_bytes()[name.len() - 4..].eq_ignore_ascii_case(b".pdf") {
        &name[..name.len() - 4]
    } else {
        name
    }
}

fn has_num_token(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    let mut rest = lower.as_str();
    while let Some(pos) = rest.find("<<") {
        let tail = &rest[pos + 2..];
        if let Some(end) = tail.find(">>") {
            let token = tail[..end].trim();
            if token == "1" || token.starts_with("bates") {
                return true;
            }
            rest = &tail[end + 2..];
        } else {
            break;
        }
    }
    false
}

pub fn stamps_for(hf: &HFSettings, doc: &DocSpec, pos: usize, now: i64) -> Vec<StampItem> {
    if !hf.enabled {
        return Vec::new();
    }
    let count = doc.pages.len();
    let rule = hf.page_rules.get(&(pos + 1));
    if rule.map(|r| r.hide).unwrap_or(false) {
        return Vec::new();
    }
    if !applies_to(hf, pos, count) && !rule.map(|r| r.show).unwrap_or(false) {
        return Vec::new();
    }
    let mut h = hf.clone();
    if let Some(style) = rule.and_then(|r| r.num_style) {
        h.num_style = style;
    }
    let mut out: Vec<StampItem> = Vec::new();
    let mut first_num: Option<(Zone, Align, String)> = None;
    let moving = rule
        .map(|r| !r.fmt.is_empty() || r.zone.is_some() || r.align.is_some())
        .unwrap_or(false);

    for (zone, lines) in [(Zone::Header, &hf.header), (Zone::Footer, &hf.footer)] {
        for (align, raw) in [(Align::Left, &lines.l), (Align::Center, &lines.c), (Align::Right, &lines.r)] {
            if raw.trim().is_empty() {
                continue;
            }
            if moving && has_num_token(raw) {
                if first_num.is_none() {
                    first_num = Some((zone, align, raw.clone()));
                }
                continue;
            }
            let text = resolve_text(raw, &h, pos, count, &doc.name, rule.and_then(|r| r.number), now);
            if !text.is_empty() {
                let mut item = rule_look(rule);
                item.zone = zone;
                item.align = align;
                item.text = text;
                out.push(item);
            }
        }
    }
    if moving {
        let fallback = first_num.clone();
        let tpl = match rule {
            Some(r) if !r.fmt.is_empty() => r.fmt.clone(),
            _ => fallback.as_ref().map(|f| f.2.clone()).unwrap_or_else(|| "<<1>>".into()),
        };
        let text = resolve_text(&tpl, &h, pos, count, &doc.name, rule.and_then(|r| r.number), now);
        if !text.is_empty() {
            let mut item = rule_look(rule);
            item.zone = rule.and_then(|r| r.zone).or(fallback.as_ref().map(|f| f.0)).unwrap_or(Zone::Footer);
            item.align = rule.and_then(|r| r.align).or(fallback.as_ref().map(|f| f.1)).unwrap_or(Align::Center);
            item.text = text;
            out.push(item);
        }
    }
    out
}

pub fn rule_count(hf: &HFSettings) -> usize {
    hf.page_rules.values().filter(|r| !r.is_empty()).count()
}

pub fn rule_badges(rule: Option<&crate::spec::HFPageRule>) -> Vec<&'static str> {
    let Some(r) = rule else { return Vec::new() };
    let mut out = Vec::new();
    if r.hide {
        out.push("bez numeru");
    }
    if r.show {
        out.push("wymuszony");
    }
    if r.number.is_some() {
        out.push("nr");
    }
    if r.num_style.is_some() {
        out.push("styl");
    }
    if !r.fmt.is_empty() {
        out.push("format");
    }
    if r.zone.is_some() || r.align.is_some() {
        out.push("pozycja");
    }
    if r.size.is_some() || r.color.is_some() || r.font.is_some() || r.bold.is_some() || r.underline.is_some() || r.opacity.is_some() {
        out.push("wygląd");
    }
    if r.margin_v.is_some() || r.margin_h.is_some() {
        out.push("margines");
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::spec::{DateFormat, HFLine};

    fn hf() -> HFSettings {
        let mut hf = HFSettings::default();
        hf.enabled = true;
        hf.footer = HFLine { l: "".into(), c: "Strona <<1>> z <<N>>".into(), r: "<<data>>".into() };
        hf
    }

    #[test]
    fn number_formats() {
        assert_eq!(format_number(4, NumStyle::Roman), "iv");
        assert_eq!(format_number(27, NumStyle::Alpha), "aa");
        assert_eq!(format_number(27, NumStyle::AlphaUpper), "AA");
    }

    #[test]
    fn resolves_tokens() {
        let mut doc = DocSpec::new("Raport.pdf");
        doc.pages.push(crate::spec::PageItem::blank("p1", 595.0, 842.0));
        doc.pages.push(crate::spec::PageItem::blank("p2", 595.0, 842.0));
        let h = hf();
        let items = stamps_for(&h, &doc, 0, 1_700_000_000);
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].text, "Strona 1 z 2");
        assert_eq!(items[1].text, format_date(1_700_000_000, DateFormat::Dmy));
    }

    #[test]
    fn bates_padding() {
        let mut h = hf();
        h.footer = HFLine { l: "".into(), c: "AKTA-<<bates:8>>".into(), r: "".into() };
        let mut doc = DocSpec::new("x.pdf");
        doc.pages.push(crate::spec::PageItem::blank("p1", 100.0, 100.0));
        let items = stamps_for(&h, &doc, 0, 0);
        assert_eq!(items[0].text, "AKTA-00000001");
    }
}
