//! Tokenizer for PDF syntax – shared by the file parser and the content
//! stream interpreter.

use crate::object::{Dict, Obj, ObjRef, Stream};

#[derive(Clone, Debug, PartialEq)]
pub enum Token {
    Int(i64),
    Real(f64),
    Str(Vec<u8>),
    Name(String),
    ArrayOpen,
    ArrayClose,
    DictOpen,
    DictClose,
    Keyword(String),
    Eof,
}

pub fn is_white(b: u8) -> bool {
    matches!(b, 0 | 9 | 10 | 12 | 13 | 32)
}

pub fn is_delim(b: u8) -> bool {
    matches!(b, b'(' | b')' | b'<' | b'>' | b'[' | b']' | b'{' | b'}' | b'/' | b'%')
}

pub struct Lexer<'a> {
    pub data: &'a [u8],
    pub pos: usize,
}

impl<'a> Lexer<'a> {
    pub fn new(data: &'a [u8]) -> Self {
        Lexer { data, pos: 0 }
    }

    pub fn at(data: &'a [u8], pos: usize) -> Self {
        Lexer { data, pos }
    }

    pub fn skip_white(&mut self) {
        loop {
            while self.pos < self.data.len() && is_white(self.data[self.pos]) {
                self.pos += 1;
            }
            if self.pos < self.data.len() && self.data[self.pos] == b'%' {
                while self.pos < self.data.len() && self.data[self.pos] != b'\n' && self.data[self.pos] != b'\r' {
                    self.pos += 1;
                }
            } else {
                break;
            }
        }
    }

    pub fn peek_byte(&mut self) -> Option<u8> {
        self.skip_white();
        self.data.get(self.pos).copied()
    }

    pub fn next_token(&mut self) -> Token {
        self.skip_white();
        if self.pos >= self.data.len() {
            return Token::Eof;
        }
        let b = self.data[self.pos];
        match b {
            b'[' => {
                self.pos += 1;
                Token::ArrayOpen
            }
            b']' => {
                self.pos += 1;
                Token::ArrayClose
            }
            b'<' => {
                if self.data.get(self.pos + 1) == Some(&b'<') {
                    self.pos += 2;
                    Token::DictOpen
                } else {
                    Token::Str(self.read_hex_string())
                }
            }
            b'>' => {
                if self.data.get(self.pos + 1) == Some(&b'>') {
                    self.pos += 2;
                    Token::DictClose
                } else {
                    self.pos += 1;
                    Token::Keyword(">".into())
                }
            }
            b'(' => Token::Str(self.read_literal_string()),
            b'/' => Token::Name(self.read_name()),
            b'{' | b'}' => {
                self.pos += 1;
                Token::Keyword((b as char).to_string())
            }
            _ => self.read_number_or_keyword(),
        }
    }

    fn read_hex_string(&mut self) -> Vec<u8> {
        self.pos += 1; // '<'
        let mut nibbles: Vec<u8> = Vec::new();
        while self.pos < self.data.len() {
            let b = self.data[self.pos];
            self.pos += 1;
            if b == b'>' {
                break;
            }
            let v = match b {
                b'0'..=b'9' => b - b'0',
                b'a'..=b'f' => b - b'a' + 10,
                b'A'..=b'F' => b - b'A' + 10,
                _ => continue,
            };
            nibbles.push(v);
        }
        if nibbles.len() % 2 == 1 {
            nibbles.push(0);
        }
        nibbles.chunks(2).map(|c| (c[0] << 4) | c[1]).collect()
    }

    fn read_literal_string(&mut self) -> Vec<u8> {
        self.pos += 1; // '('
        let mut out = Vec::new();
        let mut depth = 1usize;
        while self.pos < self.data.len() {
            let b = self.data[self.pos];
            self.pos += 1;
            match b {
                b'\\' => {
                    if self.pos >= self.data.len() {
                        break;
                    }
                    let e = self.data[self.pos];
                    self.pos += 1;
                    match e {
                        b'n' => out.push(b'\n'),
                        b'r' => out.push(b'\r'),
                        b't' => out.push(b'\t'),
                        b'b' => out.push(8),
                        b'f' => out.push(12),
                        b'(' => out.push(b'('),
                        b')' => out.push(b')'),
                        b'\\' => out.push(b'\\'),
                        b'\n' => {}
                        b'\r' => {
                            if self.data.get(self.pos) == Some(&b'\n') {
                                self.pos += 1;
                            }
                        }
                        b'0'..=b'7' => {
                            let mut v = (e - b'0') as u32;
                            let mut n = 0;
                            while n < 2 && self.pos < self.data.len() && (b'0'..=b'7').contains(&self.data[self.pos]) {
                                v = v * 8 + (self.data[self.pos] - b'0') as u32;
                                self.pos += 1;
                                n += 1;
                            }
                            out.push((v & 0xFF) as u8);
                        }
                        other => out.push(other),
                    }
                }
                b'(' => {
                    depth += 1;
                    out.push(b);
                }
                b')' => {
                    depth -= 1;
                    if depth == 0 {
                        break;
                    }
                    out.push(b);
                }
                other => out.push(other),
            }
        }
        out
    }

    fn read_name(&mut self) -> String {
        self.pos += 1; // '/'
        let start = self.pos;
        while self.pos < self.data.len() && !is_white(self.data[self.pos]) && !is_delim(self.data[self.pos]) {
            self.pos += 1;
        }
        let raw = &self.data[start..self.pos];
        let mut out = String::new();
        let mut i = 0;
        while i < raw.len() {
            if raw[i] == b'#' && i + 2 < raw.len() {
                let hi = (raw[i + 1] as char).to_digit(16);
                let lo = (raw[i + 2] as char).to_digit(16);
                if let (Some(h), Some(l)) = (hi, lo) {
                    out.push((h * 16 + l) as u8 as char);
                    i += 3;
                    continue;
                }
            }
            out.push(raw[i] as char);
            i += 1;
        }
        out
    }

    fn read_number_or_keyword(&mut self) -> Token {
        let start = self.pos;
        while self.pos < self.data.len() && !is_white(self.data[self.pos]) && !is_delim(self.data[self.pos]) {
            self.pos += 1;
        }
        let raw = &self.data[start..self.pos];
        if raw.is_empty() {
            self.pos += 1;
            return Token::Keyword(String::new());
        }
        let text = String::from_utf8_lossy(raw).into_owned();
        let looks_number = raw
            .iter()
            .all(|b| b.is_ascii_digit() || matches!(b, b'+' | b'-' | b'.' | b'e' | b'E'));
        if looks_number && raw.iter().any(|b| b.is_ascii_digit()) {
            if !text.contains('.') && !text.contains('e') && !text.contains('E') {
                if let Ok(i) = text.parse::<i64>() {
                    return Token::Int(i);
                }
            }
            if let Ok(f) = text.parse::<f64>() {
                return Token::Real(f);
            }
        }
        Token::Keyword(text)
    }
}

/// Recursive object parser working on top of [`Lexer`].
pub struct ObjParser<'a> {
    pub lex: Lexer<'a>,
    /// objects resolved on demand (needed for `/Length` indirect refs)
    pub objects: Option<&'a std::collections::BTreeMap<u32, Obj>>,
}

impl<'a> ObjParser<'a> {
    pub fn new(data: &'a [u8], pos: usize) -> Self {
        ObjParser { lex: Lexer::at(data, pos), objects: None }
    }

    pub fn parse(&mut self) -> Option<Obj> {
        let tok = self.lex.next_token();
        self.parse_from(tok, 0)
    }

    pub fn parse_from(&mut self, tok: Token, depth: usize) -> Option<Obj> {
        if depth > 64 {
            return None;
        }
        match tok {
            Token::Eof => None,
            Token::Int(i) => {
                // indirect reference: `12 0 R`
                let save = self.lex.pos;
                let t2 = self.lex.next_token();
                if let Token::Int(g) = t2 {
                    let t3 = self.lex.next_token();
                    if let Token::Keyword(k) = &t3 {
                        if k == "R" {
                            return Some(Obj::Ref(ObjRef::new(i.max(0) as u32, g as u16)));
                        }
                    }
                }
                self.lex.pos = save;
                Some(Obj::Int(i))
            }
            Token::Real(f) => Some(Obj::Real(f)),
            Token::Str(s) => Some(Obj::Str(s)),
            Token::Name(n) => Some(Obj::Name(n)),
            Token::ArrayOpen => {
                let mut items = Vec::new();
                loop {
                    let t = self.lex.next_token();
                    if matches!(t, Token::ArrayClose) {
                        break;
                    }
                    if matches!(t, Token::Eof) {
                        break;
                    }
                    match self.parse_from(t, depth + 1) {
                        Some(o) => items.push(o),
                        None => break,
                    }
                }
                Some(Obj::Array(items))
            }
            Token::DictOpen => {
                let mut dict = Dict::new();
                loop {
                    let t = self.lex.next_token();
                    match t {
                        Token::DictClose => break,
                        Token::Eof => break,
                        Token::Name(key) => {
                            let vt = self.lex.next_token();
                            match self.parse_from(vt, depth + 1) {
                                Some(v) => dict.set(&key, v),
                                None => break,
                            }
                        }
                        _ => continue,
                    }
                }
                // stream?
                let save = self.lex.pos;
                let t = self.lex.next_token();
                if let Token::Keyword(k) = &t {
                    if k == "stream" {
                        let mut start = self.lex.pos;
                        if self.lex.data.get(start) == Some(&b'\r') {
                            start += 1;
                        }
                        if self.lex.data.get(start) == Some(&b'\n') {
                            start += 1;
                        }
                        let len = dict.get_i("Length").map(|v| v.max(0) as usize);
                        let data_end;
                        let mut raw: Vec<u8> = Vec::new();
                        match len {
                            Some(n) if start + n <= self.lex.data.len() => {
                                raw.extend_from_slice(&self.lex.data[start..start + n]);
                                let mut p = start + n;
                                while p < self.lex.data.len() && is_white(self.lex.data[p]) {
                                    p += 1;
                                }
                                data_end = if self.lex.data.get(p..p + 3) == Some(b"end") { p + 9 } else { p };
                            }
                            _ => {
                                // fall back: search for `endstream`
                                let mut p = start;
                                while p + 9 <= self.lex.data.len() {
                                    if &self.lex.data[p..p + 9] == b"endstream" {
                                        break;
                                    }
                                    p += 1;
                                }
                                let mut stop = p.min(self.lex.data.len());
                                while stop > start && (self.lex.data[stop - 1] == b'\n' || self.lex.data[stop - 1] == b'\r') {
                                    stop -= 1;
                                }
                                raw.extend_from_slice(&self.lex.data[start..stop]);
                                data_end = (p + 9).min(self.lex.data.len());
                            }
                        }
                        self.lex.pos = data_end;
                        return Some(Obj::Stream(Stream { dict, data: raw }));
                    }
                }
                self.lex.pos = save;
                Some(Obj::Dict(dict))
            }
            Token::Keyword(k) => match k.as_str() {
                "true" => Some(Obj::Bool(true)),
                "false" => Some(Obj::Bool(false)),
                "null" => Some(Obj::Null),
                _ => None,
            },
            _ => None,
        }
    }
}
