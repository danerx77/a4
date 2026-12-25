//! Stream filters (`FlateDecode`, `LZWDecode`, `ASCIIHexDecode`,
//! `ASCII85Decode`, `RunLengthDecode`) and predictor support.

use crate::inflate::zlib_decompress;
use crate::object::Dict;

pub fn decode_stream(data: &[u8], dict: &Dict) -> Vec<u8> {
    let mut current = data.to_vec();
    let filters: Vec<String> = match dict.get("Filter") {
        Some(crate::object::Obj::Name(n)) => vec![n.clone()],
        Some(crate::object::Obj::Array(a)) => a.iter().filter_map(|o| o.as_name().map(|s| s.to_string())).collect(),
        _ => Vec::new(),
    };
    let parms = dict.get("DecodeParms");
    for (idx, filter) in filters.iter().enumerate() {
        let parm = parms.and_then(|p| match p {
            crate::object::Obj::Array(a) => a.get(idx).and_then(|o| o.as_dict()),
            crate::object::Obj::Dict(d) => Some(d),
            _ => None,
        });
        current = match filter.as_str() {
            "FlateDecode" | "Fl" => match zlib_decompress(&current) {
                Some(v) => apply_predictor(v, parm),
                None => current,
            },
            "LZWDecode" | "LZW" => {
                let early = parm.and_then(|p| p.get_i("EarlyChange")).unwrap_or(1);
                let out = lzw_decode(&current, early);
                apply_predictor(out, parm)
            }
            "ASCIIHexDecode" | "AHx" => ascii_hex_decode(&current),
            "ASCII85Decode" | "A85" => ascii85_decode(&current),
            "RunLengthDecode" | "RL" => run_length_decode(&current),
            // image codecs: keep the encoded bytes (renderer passes them through)
            _ => current,
        };
    }
    current
}

fn apply_predictor(data: Vec<u8>, parm: Option<&Dict>) -> Vec<u8> {
    let Some(p) = parm else { return data };
    let predictor = p.get_i("Predictor").unwrap_or(1);
    if predictor < 2 {
        return data;
    }
    let colors = p.get_i("Colors").unwrap_or(1).max(1) as usize;
    let bpc = p.get_i("BitsPerComponent").unwrap_or(8).max(1) as usize;
    let columns = p.get_i("Columns").unwrap_or(1).max(1) as usize;
    let bpp = ((colors * bpc) + 7) / 8;
    let row_len = ((colors * bpc * columns) + 7) / 8;
    if predictor == 2 {
        // TIFF predictor
        let mut out = data;
        if bpc != 8 {
            return out;
        }
        let mut i = 0;
        while i + row_len <= out.len() {
            for k in bpp..row_len {
                out[i + k] = out[i + k].wrapping_add(out[i + k - bpp]);
            }
            i += row_len;
        }
        return out;
    }
    // PNG predictors: each row starts with the filter type byte
    let mut out = Vec::with_capacity(data.len());
    let mut prev_row = vec![0u8; row_len];
    let mut pos = 0;
    while pos < data.len() {
        let ft = data[pos];
        pos += 1;
        let end = (pos + row_len).min(data.len());
        let mut row = data[pos..end].to_vec();
        row.resize(row_len, 0);
        pos = end;
        match ft {
            0 => {}
            1 => {
                for i in bpp..row_len {
                    row[i] = row[i].wrapping_add(row[i - bpp]);
                }
            }
            2 => {
                for i in 0..row_len {
                    row[i] = row[i].wrapping_add(prev_row[i]);
                }
            }
            3 => {
                for i in 0..row_len {
                    let left = if i >= bpp { row[i - bpp] as u32 } else { 0 };
                    let up = prev_row[i] as u32;
                    row[i] = row[i].wrapping_add(((left + up) / 2) as u8);
                }
            }
            4 => {
                for i in 0..row_len {
                    let a = if i >= bpp { row[i - bpp] as i32 } else { 0 };
                    let b = prev_row[i] as i32;
                    let c = if i >= bpp { prev_row[i - bpp] as i32 } else { 0 };
                    let p = a + b - c;
                    let pa = (p - a).abs();
                    let pb = (p - b).abs();
                    let pc = (p - c).abs();
                    let pred = if pa <= pb && pa <= pc {
                        a
                    } else if pb <= pc {
                        b
                    } else {
                        c
                    };
                    row[i] = row[i].wrapping_add(pred as u8);
                }
            }
            _ => {}
        }
        out.extend_from_slice(&row);
        prev_row = row;
    }
    out
}

pub fn ascii_hex_decode(data: &[u8]) -> Vec<u8> {
    let mut nibbles = Vec::with_capacity(data.len());
    for &b in data {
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

pub fn ascii85_decode(data: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut tuple = [0u8; 5];
    let mut count = 0;
    let mut i = 0;
    // optional `<~` prefix
    if data.starts_with(b"<~") {
        i = 2;
    }
    while i < data.len() {
        let b = data[i];
        i += 1;
        if b == b'~' {
            break;
        }
        if b == b'z' && count == 0 {
            out.extend_from_slice(&[0, 0, 0, 0]);
            continue;
        }
        if !(b'!'..=b'u').contains(&b) {
            continue;
        }
        tuple[count] = b - b'!';
        count += 1;
        if count == 5 {
            let mut v: u32 = 0;
            for t in tuple {
                v = v.saturating_mul(85).saturating_add(t as u32);
            }
            out.extend_from_slice(&v.to_be_bytes());
            count = 0;
        }
    }
    if count > 0 {
        for k in count..5 {
            tuple[k] = 84;
        }
        let mut v: u32 = 0;
        for t in tuple {
            v = v.saturating_mul(85).saturating_add(t as u32);
        }
        let bytes = v.to_be_bytes();
        out.extend_from_slice(&bytes[..count - 1]);
    }
    out
}

pub fn run_length_decode(data: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < data.len() {
        let n = data[i];
        i += 1;
        if n == 128 {
            break;
        }
        if n < 128 {
            let count = n as usize + 1;
            let end = (i + count).min(data.len());
            out.extend_from_slice(&data[i..end]);
            i = end;
        } else {
            if i < data.len() {
                let b = data[i];
                i += 1;
                for _ in 0..(257 - n as usize) {
                    out.push(b);
                }
            }
        }
    }
    out
}

pub fn lzw_decode(data: &[u8], early: i64) -> Vec<u8> {
    let mut out: Vec<u8> = Vec::new();
    let mut table: Vec<Vec<u8>> = (0..256).map(|i| vec![i as u8]).collect();
    table.push(Vec::new());
    table.push(Vec::new());
    let mut code_len = 9u32;
    let mut prev: Option<Vec<u8>> = None;
    let mut bitbuf: u32 = 0;
    let mut nbits: u32 = 0;
    for &byte in data {
        bitbuf = (bitbuf << 8) | byte as u32;
        nbits += 8;
        while nbits >= code_len {
            let code = (bitbuf >> (nbits - code_len)) & ((1 << code_len) - 1);
            nbits -= code_len;
            if code == 256 {
                table.truncate(258);
                code_len = 9;
                prev = None;
                continue;
            }
            if code == 257 {
                return out;
            }
            let entry = if (code as usize) < table.len() {
                table[code as usize].clone()
            } else if let Some(p) = &prev {
                let mut e = p.clone();
                e.push(p[0]);
                e
            } else {
                return out;
            };
            out.extend_from_slice(&entry);
            if let Some(p) = &prev {
                let mut ne = p.clone();
                ne.push(entry[0]);
                table.push(ne);
            }
            prev = Some(entry);
            let limit = table.len() as i64 + (1 - early);
            if limit >= (1 << code_len) as i64 && code_len < 12 {
                code_len += 1;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hex_and_a85() {
        assert_eq!(ascii_hex_decode(b"48 65 6C 6C 6F>"), b"Hello");
        let encoded = b"<~87cURD]i,\"Ebo80~>";
        assert_eq!(ascii85_decode(encoded), b"Hello World!");
        assert_eq!(ascii85_decode(b"87cURD]j7BEbo7"), b"Hello world");
    }

    #[test]
    fn run_length() {
        let data = [2u8, b'a', b'b', b'c', 254, b'x', 128];
        assert_eq!(run_length_decode(&data), b"abcxxx");
    }
}
