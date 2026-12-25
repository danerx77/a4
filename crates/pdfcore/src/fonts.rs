//! Standard font metrics, encodings and glyph names – mirrors the font choices
//! of `lib/types.ts` (`FontId = arial | times | courier | noto`).

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum FontId {
    Arial,
    Times,
    Courier,
    Noto,
}

impl FontId {
    pub fn from_id(id: &str) -> FontId {
        match id {
            "times" => FontId::Times,
            "courier" => FontId::Courier,
            "noto" => FontId::Noto,
            _ => FontId::Arial,
        }
    }
    pub fn id(self) -> &'static str {
        match self {
            FontId::Arial => "arial",
            FontId::Times => "times",
            FontId::Courier => "courier",
            FontId::Noto => "noto",
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            FontId::Arial => "Arial (Helvetica)",
            FontId::Times => "Times New Roman",
            FontId::Courier => "Courier New",
            FontId::Noto => "Noto Sans",
        }
    }
    /// CSS font stack used by the viewer for this font id.
    pub fn css_stack(self) -> &'static str {
        match self {
            FontId::Arial | FontId::Noto => "Helvetica, 'Noto Sans', Arial, sans-serif",
            FontId::Times => "'Times New Roman', Times, serif",
            FontId::Courier => "'Courier New', Courier, monospace",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StdFont {
    pub base: FontId,
    pub bold: bool,
    pub italic: bool,
}

impl StdFont {
    pub fn new(base: FontId, bold: bool, italic: bool) -> StdFont {
        StdFont { base, bold, italic }
    }

    pub fn base_font_name(&self) -> &'static str {
        match (self.base, self.bold, self.italic) {
            (FontId::Times, false, false) => "Times-Roman",
            (FontId::Times, true, false) => "Times-Bold",
            (FontId::Times, false, true) => "Times-Italic",
            (FontId::Times, true, true) => "Times-BoldItalic",
            (FontId::Courier, false, false) => "Courier",
            (FontId::Courier, true, false) => "Courier-Bold",
            (FontId::Courier, false, true) => "Courier-Oblique",
            (FontId::Courier, true, true) => "Courier-BoldOblique",
            (_, false, false) => "Helvetica",
            (_, true, false) => "Helvetica-Bold",
            (_, false, true) => "Helvetica-Oblique",
            (_, true, true) => "Helvetica-BoldOblique",
        }
    }

    pub fn css_stack(&self) -> &'static str {
        self.base.css_stack()
    }

    /// Glyph width in 1/1000 em.
    pub fn width(&self, ch: char) -> f64 {
        match self.base {
            FontId::Courier => 600.0,
            FontId::Times => times_width(ch, self.bold),
            _ => helvetica_width(ch, self.bold),
        }
    }

    pub fn text_width(&self, text: &str, size: f64) -> f64 {
        text.chars().map(|c| self.width(c)).sum::<f64>() * size / 1000.0
    }

    pub fn ascender(&self) -> f64 {
        match self.base {
            FontId::Times => 0.683,
            FontId::Courier => 0.629,
            _ => 0.718,
        }
    }

    pub fn descender(&self) -> f64 {
        match self.base {
            FontId::Times => -0.217,
            FontId::Courier => -0.157,
            _ => -0.207,
        }
    }
}

fn helvetica_width(ch: char, bold: bool) -> f64 {
    const REG: [u16; 95] = [
        278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556,
        556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667,
        556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556,
        556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722,
        500, 500, 500, 334, 260, 334, 584,
    ];
    const BOLD: [u16; 95] = [
        278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556,
        556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722,
        611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556,
        611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778,
        556, 556, 500, 389, 280, 389, 584,
    ];
    let table = if bold { &BOLD } else { &REG };
    match ch {
        ' '..='~' => table[(ch as u8 - 32) as usize] as f64,
        'ą' | 'ć' | 'ę' | 'ł' | 'ń' | 'ó' | 'ś' | 'ź' | 'ż' => {
            let base = match ch {
                'ł' => 'l',
                'ó' => 'o',
                _ => match ch {
                    'ą' => 'a',
                    'ć' => 'c',
                    'ę' => 'e',
                    'ń' => 'n',
                    'ś' => 's',
                    'ź' | 'ż' => 'z',
                    _ => 'a',
                },
            };
            helvetica_width(base, bold) + if bold { 20.0 } else { 14.0 }
        }
        'Ą' | 'Ć' | 'Ę' | 'Ł' | 'Ń' | 'Ó' | 'Ś' | 'Ź' | 'Ż' => {
            let base = match ch {
                'Ł' => 'L',
                'Ó' => 'O',
                _ => match ch {
                    'Ą' => 'A',
                    'Ć' => 'C',
                    'Ę' => 'E',
                    'Ń' => 'N',
                    'Ś' => 'S',
                    'Ź' | 'Ż' => 'Z',
                    _ => 'A',
                },
            };
            helvetica_width(base, bold) + if bold { 26.0 } else { 20.0 }
        }
        '„' | '”' => 333.0,
        '–' | '—' => 556.0,
        '…' => 1000.0,
        '•' => 350.0,
        '€' => 556.0,
        c if (c as u32) < 128 => 556.0,
        _ => 600.0,
    }
}

fn times_width(ch: char, bold: bool) -> f64 {
    const REG: [u16; 95] = [
        250, 333, 408, 500, 500, 833, 778, 180, 333, 333, 500, 564, 250, 333, 250, 278, 500, 500, 500, 500, 500, 500,
        500, 500, 500, 500, 278, 278, 564, 564, 564, 444, 921, 722, 667, 667, 722, 611, 556, 722, 722, 333, 389, 722,
        611, 889, 722, 722, 556, 722, 667, 556, 611, 722, 722, 944, 722, 722, 611, 333, 278, 333, 469, 500, 333, 444,
        500, 444, 500, 444, 333, 500, 500, 278, 278, 500, 278, 778, 500, 500, 500, 500, 333, 389, 278, 500, 500, 722,
        500, 500, 444, 480, 200, 480, 541,
    ];
    const BOLD: [u16; 95] = [
        250, 333, 555, 500, 500, 1000, 833, 278, 333, 333, 500, 570, 250, 333, 250, 278, 500, 500, 500, 500, 500, 500,
        500, 500, 500, 500, 333, 333, 570, 570, 570, 500, 930, 722, 667, 722, 722, 667, 611, 778, 778, 389, 500, 778,
        667, 944, 722, 778, 611, 778, 722, 556, 667, 722, 722, 1000, 722, 722, 667, 333, 278, 333, 581, 500, 333, 500,
        556, 444, 556, 444, 333, 500, 556, 278, 333, 556, 278, 833, 556, 500, 556, 556, 444, 389, 333, 556, 500, 722,
        500, 500, 444, 394, 220, 394, 520,
    ];
    let table = if bold { &BOLD } else { &REG };
    match ch {
        ' '..='~' => table[(ch as u8 - 32) as usize] as f64,
        '„' | '”' => 444.0,
        '–' | '—' => 500.0,
        '…' => 1000.0,
        'ą' | 'ć' | 'ę' | 'ł' | 'ń' | 'ó' | 'ś' | 'ź' | 'ż' => 500.0,
        'Ą' | 'Ć' | 'Ę' | 'Ł' | 'Ń' | 'Ó' | 'Ś' | 'Ź' | 'Ż' => 722.0,
        _ => 500.0,
    }
}

// ------------------------------------------------------------------ encoding

/// WinAnsiEncoding (cp1252) code → unicode
pub fn winansi_to_unicode(code: u8) -> char {
    match code {
        0x80 => '€',
        0x82 => '‚',
        0x83 => 'ƒ',
        0x84 => '„',
        0x85 => '…',
        0x86 => '†',
        0x87 => '‡',
        0x88 => 'ˆ',
        0x89 => '‰',
        0x8A => 'Š',
        0x8B => '‹',
        0x8C => 'Œ',
        0x8E => 'Ž',
        0x91 => '‘',
        0x92 => '’',
        0x93 => '“',
        0x94 => '”',
        0x95 => '•',
        0x96 => '–',
        0x97 => '—',
        0x98 => '˜',
        0x99 => '™',
        0x9A => 'š',
        0x9B => '›',
        0x9C => 'œ',
        0x9E => 'ž',
        0x9F => 'Ÿ',
        c => c as char,
    }
}

pub fn unicode_to_winansi(ch: char) -> Option<u8> {
    let cp = ch as u32;
    if cp < 0x80 {
        return Some(cp as u8);
    }
    let table: [(char, u8); 27] = [
        ('€', 0x80),
        ('‚', 0x82),
        ('ƒ', 0x83),
        ('„', 0x84),
        ('…', 0x85),
        ('†', 0x86),
        ('‡', 0x87),
        ('ˆ', 0x88),
        ('‰', 0x89),
        ('Š', 0x8A),
        ('‹', 0x8B),
        ('Œ', 0x8C),
        ('Ž', 0x8E),
        ('‘', 0x91),
        ('’', 0x92),
        ('“', 0x93),
        ('”', 0x94),
        ('•', 0x95),
        ('–', 0x96),
        ('—', 0x97),
        ('˜', 0x98),
        ('™', 0x99),
        ('š', 0x9A),
        ('›', 0x9B),
        ('œ', 0x9C),
        ('ž', 0x9E),
        ('Ÿ', 0x9F),
    ];
    for (c, code) in table {
        if c == ch {
            return Some(code);
        }
    }
    if (0xA0..=0xFF).contains(&cp) {
        return Some(cp as u8);
    }
    None
}

/// Glyph name for the Latin-2 characters that WinAnsi does not cover; used with
/// `/Differences` so standard fonts display Polish text correctly.
pub fn latin2_glyph_name(ch: char) -> Option<&'static str> {
    Some(match ch {
        'Ą' => "Aogonek",
        'ą' => "aogonek",
        'Ć' => "Cacute",
        'ć' => "cacute",
        'Ę' => "Eogonek",
        'ę' => "eogonek",
        'Ł' => "Lslash",
        'ł' => "lslash",
        'Ń' => "Nacute",
        'ń' => "nacute",
        'Ó' => "Oacute",
        'ó' => "oacute",
        'Ś' => "Sacute",
        'ś' => "sacute",
        'Ź' => "Zacute",
        'ź' => "zacute",
        'Ż' => "Zdotaccent",
        'ż' => "zdotaccent",
        'Ď' => "Dcaron",
        'ď' => "dcaron",
        'Ě' => "Ecaron",
        'ě' => "ecaron",
        'Ň' => "Ncaron",
        'ň' => "ncaron",
        'Ř' => "Rcaron",
        'ř' => "rcaron",
        'Ť' => "Tcaron",
        'ť' => "tcaron",
        'Ů' => "Uring",
        'ů' => "uring",
        'Ĺ' => "Lacute",
        'ĺ' => "lacute",
        'Ľ' => "Lcaron",
        'ľ' => "lcaron",
        'Ŕ' => "Racute",
        'ŕ' => "racute",
        'Ă' => "Abreve",
        'ă' => "abreve",
        'Ğ' => "Gbreve",
        'ğ' => "gbreve",
        'İ' => "Idotaccent",
        'ı' => "dotlessi",
        'Ş' => "Scedilla",
        'ş' => "scedilla",
        'Ţ' => "Tcedilla",
        'ţ' => "tcedilla",
        _ => return None,
    })
}

/// Maps a glyph name (from `/Differences`, `/Encoding` or a simple font) to
/// unicode, for text extraction of existing documents.
pub fn glyph_name_to_unicode(name: &str) -> Option<char> {
    let trimmed = name.split('.').next().unwrap_or(name);
    if trimmed.chars().count() == 1 {
        return trimmed.chars().next();
    }
    let table: &[(&str, char)] = &[
        ("space", ' '),
        ("exclam", '!'),
        ("quotedbl", '"'),
        ("numbersign", '#'),
        ("dollar", '$'),
        ("percent", '%'),
        ("ampersand", '&'),
        ("quotesingle", '\''),
        ("quoteright", '’'),
        ("quoteleft", '‘'),
        ("parenleft", '('),
        ("parenright", ')'),
        ("asterisk", '*'),
        ("plus", '+'),
        ("comma", ','),
        ("hyphen", '-'),
        ("period", '.'),
        ("slash", '/'),
        ("zero", '0'),
        ("one", '1'),
        ("two", '2'),
        ("three", '3'),
        ("four", '4'),
        ("five", '5'),
        ("six", '6'),
        ("seven", '7'),
        ("eight", '8'),
        ("nine", '9'),
        ("colon", ':'),
        ("semicolon", ';'),
        ("less", '<'),
        ("equal", '='),
        ("greater", '>'),
        ("question", '?'),
        ("at", '@'),
        ("bracketleft", '['),
        ("backslash", '\\'),
        ("bracketright", ']'),
        ("asciicircum", '^'),
        ("underscore", '_'),
        ("grave", '`'),
        ("braceleft", '{'),
        ("bar", '|'),
        ("braceright", '}'),
        ("asciitilde", '~'),
        ("bullet", '•'),
        ("endash", '–'),
        ("emdash", '—'),
        ("ellipsis", '…'),
        ("quotedblleft", '“'),
        ("quotedblright", '”'),
        ("quotedblbase", '„'),
        ("quotesinglbase", '‚'),
        ("guillemotleft", '«'),
        ("guillemotright", '»'),
        ("euro", '€'),
        ("degree", '°'),
        ("plusminus", '±'),
        ("multiply", '×'),
        ("divide", '÷'),
        ("copyright", '©'),
        ("registered", '®'),
        ("trademark", '™'),
        ("section", '§'),
        ("paragraph", '¶'),
        ("dagger", '†'),
        ("daggerdbl", '‡'),
        ("germandbls", 'ß'),
        ("dotlessi", 'ı'),
        ("Aogonek", 'Ą'),
        ("aogonek", 'ą'),
        ("Cacute", 'Ć'),
        ("cacute", 'ć'),
        ("Eogonek", 'Ę'),
        ("eogonek", 'ę'),
        ("Lslash", 'Ł'),
        ("lslash", 'ł'),
        ("Nacute", 'Ń'),
        ("nacute", 'ń'),
        ("Sacute", 'Ś'),
        ("sacute", 'ś'),
    ];
    for (n, c) in table.iter().copied() {
        if n == trimmed {
            return Some(c);
        }
    }
    let more: [(&str, char); 24] = [
        ("Oacute", 'Ó'),
        ("oacute", 'ó'),
        ("Zacute", 'Ź'),
        ("zacute", 'ź'),
        ("Zdotaccent", 'Ż'),
        ("zdotaccent", 'ż'),
        ("Ccedilla", 'Ç'),
        ("ccedilla", 'ç'),
        ("Scaron", 'Š'),
        ("scaron", 'š'),
        ("Zcaron", 'Ž'),
        ("zcaron", 'ž'),
        ("OE", 'Œ'),
        ("oe", 'œ'),
        ("Ydieresis", 'Ÿ'),
        ("ydieresis", 'ÿ'),
        ("nbspace", ' '),
        ("mu", 'µ'),
        ("periodcentered", '·'),
        ("onehalf", '½'),
        ("onequarter", '¼'),
        ("threequarters", '¾'),
        ("florin", 'ƒ'),
        ("currency", '¤'),
    ];
    for (n, c) in more {
        if n == trimmed {
            return Some(c);
        }
    }
    None
}

/// Best-effort font identification from a PDF font dictionary.
pub fn std_font_for_pdf_name(name: &str) -> StdFont {
    let lower = name.to_ascii_lowercase();
    let base = if lower.contains("courier") || lower.contains("mono") {
        FontId::Courier
    } else if lower.contains("times") || lower.contains("serif") || lower.contains("georgia") || lower.contains("roman") {
        FontId::Times
    } else {
        FontId::Arial
    };
    let bold = lower.contains("bold") || lower.contains("black") || lower.contains("heavy") || lower.contains("semibold");
    let italic = lower.contains("italic") || lower.contains("oblique");
    StdFont { base, bold, italic }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn widths_and_names() {
        let f = StdFont::new(FontId::Arial, false, false);
        assert_eq!(f.base_font_name(), "Helvetica");
        assert!((f.text_width("Hello", 10.0) - 22.78).abs() < 0.2);
        assert_eq!(unicode_to_winansi('A'), Some(65));
        assert_eq!(unicode_to_winansi('ł'), None);
        assert_eq!(latin2_glyph_name('ł'), Some("lslash"));
        assert_eq!(glyph_name_to_unicode("lslash"), Some('ł'));
        assert_eq!(glyph_name_to_unicode("A"), Some('A'));
    }
}
