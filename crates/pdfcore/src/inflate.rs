//! DEFLATE decompressor (RFC 1951) and zlib wrapper – no external crates.

pub struct BitReader<'a> {
    data: &'a [u8],
    pos: usize,
    bit: u32,
    nbits: u32,
}

impl<'a> BitReader<'a> {
    pub fn new(data: &'a [u8]) -> Self {
        BitReader { data, pos: 0, bit: 0, nbits: 0 }
    }

    fn bits(&mut self, need: u32) -> Option<u32> {
        while self.nbits < need {
            if self.pos >= self.data.len() {
                return None;
            }
            self.bit |= (self.data[self.pos] as u32) << self.nbits;
            self.pos += 1;
            self.nbits += 8;
        }
        let v = self.bit & ((1u32 << need) - 1);
        self.bit >>= need;
        self.nbits -= need;
        Some(v)
    }

    fn align(&mut self) {
        self.bit = 0;
        self.nbits = 0;
    }
}

struct Huffman {
    // canonical decoding tables: count per length + sorted symbols
    counts: [u16; 16],
    symbols: Vec<u16>,
}

impl Huffman {
    fn new(lengths: &[u8]) -> Huffman {
        let mut counts = [0u16; 16];
        for &l in lengths {
            counts[l as usize] += 1;
        }
        counts[0] = 0;
        let mut offs = [0u16; 16];
        for i in 1..16 {
            offs[i] = offs[i - 1] + counts[i - 1];
        }
        let mut symbols = vec![0u16; lengths.len()];
        for (sym, &l) in lengths.iter().enumerate() {
            if l != 0 {
                symbols[offs[l as usize] as usize] = sym as u16;
                offs[l as usize] += 1;
            }
        }
        Huffman { counts, symbols }
    }

    fn decode(&self, br: &mut BitReader) -> Option<u16> {
        let mut code: i32 = 0;
        let mut first: i32 = 0;
        let mut index: i32 = 0;
        for len in 1..16 {
            code |= br.bits(1)? as i32;
            let count = self.counts[len] as i32;
            if code - first < count {
                return self.symbols.get((index + (code - first)) as usize).copied();
            }
            index += count;
            first += count;
            first <<= 1;
            code <<= 1;
        }
        None
    }
}

const LEN_BASE: [u16; 29] = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA: [u8; 29] = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE: [u16; 30] = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
    8193, 12289, 16385, 24577,
];
const DIST_EXTRA: [u8; 30] = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

fn inflate_block(br: &mut BitReader, out: &mut Vec<u8>, lit: &Huffman, dist: &Huffman) -> Option<()> {
    loop {
        let sym = lit.decode(br)?;
        if sym < 256 {
            out.push(sym as u8);
        } else if sym == 256 {
            return Some(());
        } else {
            let idx = (sym - 257) as usize;
            if idx >= LEN_BASE.len() {
                return None;
            }
            let len = LEN_BASE[idx] as usize + br.bits(LEN_EXTRA[idx] as u32)? as usize;
            let dsym = dist.decode(br)? as usize;
            if dsym >= DIST_BASE.len() {
                return None;
            }
            let d = DIST_BASE[dsym] as usize + br.bits(DIST_EXTRA[dsym] as u32)? as usize;
            if d > out.len() {
                return None;
            }
            let start = out.len() - d;
            for k in 0..len {
                let b = out[start + k];
                out.push(b);
            }
        }
    }
}

pub fn inflate(data: &[u8], out: &mut Vec<u8>) -> Option<()> {
    let mut br = BitReader::new(data);
    loop {
        let last = br.bits(1)?;
        let ty = br.bits(2)?;
        match ty {
            0 => {
                br.align();
                if br.pos + 4 > data.len() {
                    return None;
                }
                let len = u16::from_le_bytes([data[br.pos], data[br.pos + 1]]) as usize;
                br.pos += 4;
                if br.pos + len > data.len() {
                    return None;
                }
                out.extend_from_slice(&data[br.pos..br.pos + len]);
                br.pos += len;
            }
            1 => {
                let mut lengths = [0u8; 288];
                for (i, l) in lengths.iter_mut().enumerate() {
                    *l = match i {
                        0..=143 => 8,
                        144..=255 => 9,
                        256..=279 => 7,
                        _ => 8,
                    };
                }
                let lit = Huffman::new(&lengths);
                let dist = Huffman::new(&[5u8; 30]);
                inflate_block(&mut br, out, &lit, &dist)?;
            }
            2 => {
                let hlit = br.bits(5)? as usize + 257;
                let hdist = br.bits(5)? as usize + 1;
                let hclen = br.bits(4)? as usize + 4;
                const ORDER: [usize; 19] = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
                let mut clens = [0u8; 19];
                for i in 0..hclen {
                    clens[ORDER[i]] = br.bits(3)? as u8;
                }
                let code_huff = Huffman::new(&clens);
                let mut lengths = vec![0u8; hlit + hdist];
                let mut i = 0;
                while i < hlit + hdist {
                    let sym = code_huff.decode(&mut br)?;
                    match sym {
                        0..=15 => {
                            lengths[i] = sym as u8;
                            i += 1;
                        }
                        16 => {
                            if i == 0 {
                                return None;
                            }
                            let prev = lengths[i - 1];
                            let rep = 3 + br.bits(2)? as usize;
                            for _ in 0..rep {
                                if i < lengths.len() {
                                    lengths[i] = prev;
                                    i += 1;
                                }
                            }
                        }
                        17 => {
                            let rep = 3 + br.bits(3)? as usize;
                            i += rep;
                        }
                        18 => {
                            let rep = 11 + br.bits(7)? as usize;
                            i += rep;
                        }
                        _ => return None,
                    }
                }
                let lit = Huffman::new(&lengths[..hlit]);
                let dist = Huffman::new(&lengths[hlit..]);
                inflate_block(&mut br, out, &lit, &dist)?;
            }
            _ => return None,
        }
        if last == 1 {
            return Some(());
        }
    }
}

fn adler32(data: &[u8]) -> u32 {
    let mut a: u32 = 1;
    let mut b: u32 = 0;
    for &byte in data {
        a = (a + byte as u32) % 65521;
        b = (b + a) % 65521;
    }
    (b << 16) | a
}

/// zlib wrapper (RFC 1950) around [`inflate`].
pub fn zlib_decompress(data: &[u8]) -> Option<Vec<u8>> {
    if data.len() < 2 {
        return None;
    }
    let cmf = data[0];
    let flg = data[1];
    if cmf & 0x0F != 8 {
        return None;
    }
    let mut start = 2;
    if flg & 0x20 != 0 {
        start += 4; // preset dictionary
    }
    let mut out = Vec::new();
    inflate(data.get(start..)?, &mut out)?;
    Some(out)
}

/// Greedy LZ77 + fixed Huffman DEFLATE encoder, wrapped in a zlib container.
pub fn zlib_compress(data: &[u8]) -> Vec<u8> {
    let mut out = vec![0x78, 0x9C];
    out.extend_from_slice(&deflate_fixed(data));
    out.extend_from_slice(&adler32(data).to_be_bytes());
    out
}

struct BitWriter {
    out: Vec<u8>,
    bit: u32,
    nbits: u32,
}

impl BitWriter {
    fn new() -> Self {
        BitWriter { out: Vec::new(), bit: 0, nbits: 0 }
    }
    fn write(&mut self, value: u32, n: u32) {
        self.bit |= value << self.nbits;
        self.nbits += n;
        while self.nbits >= 8 {
            self.out.push((self.bit & 0xFF) as u8);
            self.bit >>= 8;
            self.nbits -= 8;
        }
    }
    fn write_rev(&mut self, mut code: u32, n: u32) {
        // Huffman codes are packed MSB-first inside DEFLATE
        let mut rev = 0u32;
        for _ in 0..n {
            rev = (rev << 1) | (code & 1);
            code >>= 1;
        }
        self.write(rev, n);
    }
    fn finish(mut self) -> Vec<u8> {
        if self.nbits > 0 {
            self.out.push((self.bit & 0xFF) as u8);
        }
        self.out
    }
}

fn write_lit(w: &mut BitWriter, sym: u32) {
    match sym {
        0..=143 => w.write_rev(0x30 + sym, 8),
        144..=255 => w.write_rev(0x190 + (sym - 144), 9),
        256..=279 => w.write_rev(sym - 256, 7),
        _ => w.write_rev(0xC0 + (sym - 280), 8),
    }
}

fn deflate_fixed(data: &[u8]) -> Vec<u8> {
    let mut w = BitWriter::new();
    w.write(1, 1); // BFINAL
    w.write(1, 2); // BTYPE = fixed Huffman

    const HASH_BITS: usize = 15;
    const HASH_SIZE: usize = 1 << HASH_BITS;
    let mut head = vec![u32::MAX; HASH_SIZE];
    let mut prev = vec![u32::MAX; data.len().max(1)];

    let hash = |i: usize| -> usize {
        let a = data[i] as usize;
        let b = data.get(i + 1).copied().unwrap_or(0) as usize;
        let c = data.get(i + 2).copied().unwrap_or(0) as usize;
        ((a << 10) ^ (b << 5) ^ c) & (HASH_SIZE - 1)
    };

    let mut i = 0usize;
    while i < data.len() {
        let mut best_len = 0usize;
        let mut best_dist = 0usize;
        if i + 3 <= data.len() {
            let h = hash(i);
            let mut cand = head[h];
            let mut chain = 0;
            while cand != u32::MAX && chain < 32 {
                let c = cand as usize;
                let dist = i - c;
                if dist == 0 || dist > 32768 {
                    break;
                }
                let max = (data.len() - i).min(258);
                let mut l = 0usize;
                while l < max && data[c + l] == data[i + l] {
                    l += 1;
                }
                if l > best_len {
                    best_len = l;
                    best_dist = dist;
                    if l >= 258 {
                        break;
                    }
                }
                cand = prev[c];
                chain += 1;
            }
            prev[i] = head[h];
            head[h] = i as u32;
        }
        if best_len >= 3 {
            // length code
            let mut li = 28;
            for (k, base) in LEN_BASE.iter().enumerate() {
                if best_len >= *base as usize {
                    li = k;
                }
            }
            write_lit(&mut w, 257 + li as u32);
            let extra = LEN_EXTRA[li] as u32;
            if extra > 0 {
                w.write((best_len - LEN_BASE[li] as usize) as u32, extra);
            }
            let mut di = 29;
            for (k, base) in DIST_BASE.iter().enumerate() {
                if best_dist >= *base as usize {
                    di = k;
                }
            }
            w.write_rev(di as u32, 5);
            let dextra = DIST_EXTRA[di] as u32;
            if dextra > 0 {
                w.write((best_dist - DIST_BASE[di] as usize) as u32, dextra);
            }
            // register skipped positions so later matches can find them
            for k in 1..best_len {
                let p = i + k;
                if p + 3 <= data.len() {
                    let h = hash(p);
                    prev[p] = head[h];
                    head[h] = p as u32;
                }
            }
            i += best_len;
        } else {
            write_lit(&mut w, data[i] as u32);
            i += 1;
        }
    }
    write_lit(&mut w, 256);
    w.finish()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip() {
        let cases: [&[u8]; 4] = [
            b"",
            b"hello hello hello hello world",
            &[0u8; 5000],
            b"BT /F1 12 Tf 72 720 Td (Hello PdfForge) Tj ET BT /F1 12 Tf 72 700 Td (Hello PdfForge) Tj ET",
        ];
        for c in cases {
            let packed = zlib_compress(c);
            let back = zlib_decompress(&packed).expect("decompress");
            assert_eq!(back, c, "roundtrip failed for {} bytes", c.len());
        }
    }

    #[test]
    fn compress_reduces() {
        let data = b"BT /F1 12 Tf 72 720 Td (Hello PdfForge) Tj ET BT /F1 12 Tf 72 700 Td (Hello PdfForge) Tj ET".repeat(40);
        let packed = zlib_compress(&data);
        assert!(packed.len() < data.len() / 2, "{} vs {}", packed.len(), data.len());
        assert_eq!(zlib_decompress(&packed).unwrap(), data);
    }
}
