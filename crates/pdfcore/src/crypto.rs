//! Password protection: hashes (MD5 / SHA-2), RC4, AES-CBC and the PDF
//! "Standard" security handler (revisions 2–6), both for reading and writing.

use crate::object::{Dict, Obj};

// --------------------------------------------------------------------- hashes

pub fn md5(data: &[u8]) -> [u8; 16] {
    const S: [u32; 64] = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9,
        14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15,
        21, 6, 10, 15, 21,
    ];
    let k: [u32; 64] = {
        let mut table = [0u32; 64];
        let mut i = 0;
        while i < 64 {
            table[i] = ((i as f64 + 1.0).sin().abs() * 4294967296.0) as u32;
            i += 1;
        }
        table
    };
    let mut msg = data.to_vec();
    let bit_len = (data.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_le_bytes());

    let mut a0: u32 = 0x67452301;
    let mut b0: u32 = 0xefcdab89;
    let mut c0: u32 = 0x98badcfe;
    let mut d0: u32 = 0x10325476;

    for chunk in msg.chunks(64) {
        let mut m = [0u32; 16];
        for (i, slot) in m.iter_mut().enumerate() {
            *slot = u32::from_le_bytes([chunk[i * 4], chunk[i * 4 + 1], chunk[i * 4 + 2], chunk[i * 4 + 3]]);
        }
        let (mut a, mut b, mut c, mut d) = (a0, b0, c0, d0);
        for i in 0..64 {
            let (f, g) = match i / 16 {
                0 => ((b & c) | (!b & d), i),
                1 => ((d & b) | (!d & c), (5 * i + 1) % 16),
                2 => (b ^ c ^ d, (3 * i + 5) % 16),
                _ => (c ^ (b | !d), (7 * i) % 16),
            };
            let f2 = f.wrapping_add(a).wrapping_add(k[i]).wrapping_add(m[g]);
            a = d;
            d = c;
            c = b;
            b = b.wrapping_add(f2.rotate_left(S[i]));
        }
        a0 = a0.wrapping_add(a);
        b0 = b0.wrapping_add(b);
        c0 = c0.wrapping_add(c);
        d0 = d0.wrapping_add(d);
    }
    let mut out = [0u8; 16];
    out[0..4].copy_from_slice(&a0.to_le_bytes());
    out[4..8].copy_from_slice(&b0.to_le_bytes());
    out[8..12].copy_from_slice(&c0.to_le_bytes());
    out[12..16].copy_from_slice(&d0.to_le_bytes());
    out
}

const K256: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
    0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
    0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
    0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2,
];

pub fn sha256(data: &[u8]) -> [u8; 32] {
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let mut msg = data.to_vec();
    let bits = (data.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bits.to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[i * 4], chunk[i * 4 + 1], chunk[i * 4 + 2], chunk[i * 4 + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let mut v = h;
        for i in 0..64 {
            let s1 = v[4].rotate_right(6) ^ v[4].rotate_right(11) ^ v[4].rotate_right(25);
            let ch = (v[4] & v[5]) ^ (!v[4] & v[6]);
            let t1 = v[7].wrapping_add(s1).wrapping_add(ch).wrapping_add(K256[i]).wrapping_add(w[i]);
            let s0 = v[0].rotate_right(2) ^ v[0].rotate_right(13) ^ v[0].rotate_right(22);
            let maj = (v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]);
            let t2 = s0.wrapping_add(maj);
            v[7] = v[6];
            v[6] = v[5];
            v[5] = v[4];
            v[4] = v[3].wrapping_add(t1);
            v[3] = v[2];
            v[2] = v[1];
            v[1] = v[0];
            v[0] = t1.wrapping_add(t2);
        }
        for i in 0..8 {
            h[i] = h[i].wrapping_add(v[i]);
        }
    }
    let mut out = [0u8; 32];
    for i in 0..8 {
        out[i * 4..i * 4 + 4].copy_from_slice(&h[i].to_be_bytes());
    }
    out
}

const K512: [u64; 80] = [
    0x428a2f98d728ae22, 0x7137449123ef65cd, 0xb5c0fbcfec4d3b2f, 0xe9b5dba58189dbbc, 0x3956c25bf348b538,
    0x59f111f1b605d019, 0x923f82a4af194f9b, 0xab1c5ed5da6d8118, 0xd807aa98a3030242, 0x12835b0145706fbe,
    0x243185be4ee4b28c, 0x550c7dc3d5ffb4e2, 0x72be5d74f27b896f, 0x80deb1fe3b1696b1, 0x9bdc06a725c71235,
    0xc19bf174cf692694, 0xe49b69c19ef14ad2, 0xefbe4786384f25e3, 0x0fc19dc68b8cd5b5, 0x240ca1cc77ac9c65,
    0x2de92c6f592b0275, 0x4a7484aa6ea6e483, 0x5cb0a9dcbd41fbd4, 0x76f988da831153b5, 0x983e5152ee66dfab,
    0xa831c66d2db43210, 0xb00327c898fb213f, 0xbf597fc7beef0ee4, 0xc6e00bf33da88fc2, 0xd5a79147930aa725,
    0x06ca6351e003826f, 0x142929670a0e6e70, 0x27b70a8546d22ffc, 0x2e1b21385c26c926, 0x4d2c6dfc5ac42aed,
    0x53380d139d95b3df, 0x650a73548baf63de, 0x766a0abb3c77b2a8, 0x81c2c92e47edaee6, 0x92722c851482353b,
    0xa2bfe8a14cf10364, 0xa81a664bbc423001, 0xc24b8b70d0f89791, 0xc76c51a30654be30, 0xd192e819d6ef5218,
    0xd69906245565a910, 0xf40e35855771202a, 0x106aa07032bbd1b8, 0x19a4c116b8d2d0c8, 0x1e376c085141ab53,
    0x2748774cdf8eeb99, 0x34b0bcb5e19b48a8, 0x391c0cb3c5c95a63, 0x4ed8aa4ae3418acb, 0x5b9cca4f7763e373,
    0x682e6ff3d6b2b8a3, 0x748f82ee5defb2fc, 0x78a5636f43172f60, 0x84c87814a1f0ab72, 0x8cc702081a6439ec,
    0x90befffa23631e28, 0xa4506cebde82bde9, 0xbef9a3f7b2c67915, 0xc67178f2e372532b, 0xca273eceea26619c,
    0xd186b8c721c0c207, 0xeada7dd6cde0eb1e, 0xf57d4f7fee6ed178, 0x06f067aa72176fba, 0x0a637dc5a2c898a6,
    0x113f9804bef90dae, 0x1b710b35131c471b, 0x28db77f523047d84, 0x32caab7b40c72493, 0x3c9ebe0a15c9bebc,
    0x431d67c49c100d4c, 0x4cc5d4becb3e42b6, 0x597f299cfc657e2a, 0x5fcb6fab3ad6faec, 0x6c44198c4a475817,
];

fn sha512_core(data: &[u8], init: [u64; 8], out_len: usize) -> Vec<u8> {
    let mut h = init;
    let mut msg = data.to_vec();
    let bits = (data.len() as u128).wrapping_mul(8);
    msg.push(0x80);
    while msg.len() % 128 != 112 {
        msg.push(0);
    }
    msg.extend_from_slice(&bits.to_be_bytes());
    for chunk in msg.chunks(128) {
        let mut w = [0u64; 80];
        for i in 0..16 {
            let mut b = [0u8; 8];
            b.copy_from_slice(&chunk[i * 8..i * 8 + 8]);
            w[i] = u64::from_be_bytes(b);
        }
        for i in 16..80 {
            let s0 = w[i - 15].rotate_right(1) ^ w[i - 15].rotate_right(8) ^ (w[i - 15] >> 7);
            let s1 = w[i - 2].rotate_right(19) ^ w[i - 2].rotate_right(61) ^ (w[i - 2] >> 6);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let mut v = h;
        for i in 0..80 {
            let s1 = v[4].rotate_right(14) ^ v[4].rotate_right(18) ^ v[4].rotate_right(41);
            let ch = (v[4] & v[5]) ^ (!v[4] & v[6]);
            let t1 = v[7].wrapping_add(s1).wrapping_add(ch).wrapping_add(K512[i]).wrapping_add(w[i]);
            let s0 = v[0].rotate_right(28) ^ v[0].rotate_right(34) ^ v[0].rotate_right(39);
            let maj = (v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]);
            let t2 = s0.wrapping_add(maj);
            v[7] = v[6];
            v[6] = v[5];
            v[5] = v[4];
            v[4] = v[3].wrapping_add(t1);
            v[3] = v[2];
            v[2] = v[1];
            v[1] = v[0];
            v[0] = t1.wrapping_add(t2);
        }
        for i in 0..8 {
            h[i] = h[i].wrapping_add(v[i]);
        }
    }
    let mut out = Vec::new();
    for word in h.iter() {
        out.extend_from_slice(&word.to_be_bytes());
    }
    out.truncate(out_len);
    out
}

pub fn sha512(data: &[u8]) -> Vec<u8> {
    sha512_core(
        data,
        [
            0x6a09e667f3bcc908,
            0xbb67ae8584caa73b,
            0x3c6ef372fe94f82b,
            0xa54ff53a5f1d36f1,
            0x510e527fade682d1,
            0x9b05688c2b3e6c1f,
            0x1f83d9abfb41bd6b,
            0x5be0cd19137e2179,
        ],
        64,
    )
}

pub fn sha384(data: &[u8]) -> Vec<u8> {
    sha512_core(
        data,
        [
            0xcbbb9d5dc1059ed8,
            0x629a292a367cd507,
            0x9159015a3070dd17,
            0x152fecd8f70e5939,
            0x67332667ffc00b31,
            0x8eb44a8768581511,
            0xdb0c2e0d64f98fa7,
            0x47b5481dbefa4fa4,
        ],
        48,
    )
}

// ------------------------------------------------------------------------ RC4

pub fn rc4(key: &[u8], data: &[u8]) -> Vec<u8> {
    let mut s: [u8; 256] = [0; 256];
    for (i, slot) in s.iter_mut().enumerate() {
        *slot = i as u8;
    }
    if key.is_empty() {
        return data.to_vec();
    }
    let mut j = 0usize;
    for i in 0..256 {
        j = (j + s[i] as usize + key[i % key.len()] as usize) & 0xFF;
        s.swap(i, j);
    }
    let mut out = Vec::with_capacity(data.len());
    let (mut i, mut j) = (0usize, 0usize);
    for &byte in data {
        i = (i + 1) & 0xFF;
        j = (j + s[i] as usize) & 0xFF;
        s.swap(i, j);
        let k = s[(s[i] as usize + s[j] as usize) & 0xFF];
        out.push(byte ^ k);
    }
    out
}

// ------------------------------------------------------------------------ AES

pub struct Aes {
    round_keys: Vec<[u8; 16]>,
    rounds: usize,
}

fn xtime(b: u8) -> u8 {
    (b << 1) ^ if b & 0x80 != 0 { 0x1B } else { 0 }
}

fn gmul(mut a: u8, mut b: u8) -> u8 {
    let mut p = 0u8;
    for _ in 0..8 {
        if b & 1 != 0 {
            p ^= a;
        }
        let hi = a & 0x80;
        a <<= 1;
        if hi != 0 {
            a ^= 0x1B;
        }
        b >>= 1;
    }
    p
}

const SBOX: [u8; 256] = build_sbox();
const INV_SBOX: [u8; 256] = build_inv_sbox();

const fn build_sbox() -> [u8; 256] {
    let mut sbox = [0u8; 256];
    let mut p = 1u8;
    let mut q = 1u8;
    loop {
        // p := p * 3, q := q / 3
        p = (p ^ (p << 1) ^ (if p & 0x80 != 0 { 0x1B } else { 0 })) as u8;
        q ^= q << 1;
        q ^= q << 2;
        q ^= q << 4;
        q ^= if q & 0x80 != 0 { 0x09 } else { 0 };
        let x = q ^ rotl8(q, 1) ^ rotl8(q, 2) ^ rotl8(q, 3) ^ rotl8(q, 4);
        sbox[p as usize] = x ^ 0x63;
        if p == 1 {
            break;
        }
    }
    sbox[0] = 0x63;
    sbox
}

const fn rotl8(x: u8, shift: u32) -> u8 {
    (x << shift) | (x >> (8 - shift))
}

const fn build_inv_sbox() -> [u8; 256] {
    let sbox = build_sbox();
    let mut inv = [0u8; 256];
    let mut i = 0;
    while i < 256 {
        inv[sbox[i] as usize] = i as u8;
        i += 1;
    }
    inv
}

impl Aes {
    pub fn new(key: &[u8]) -> Aes {
        let nk = key.len() / 4;
        let rounds = nk + 6;
        let total_words = 4 * (rounds + 1);
        let mut words = vec![[0u8; 4]; total_words];
        for i in 0..nk {
            words[i] = [key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]];
        }
        let mut rcon = 1u8;
        for i in nk..total_words {
            let mut temp = words[i - 1];
            if i % nk == 0 {
                temp = [SBOX[temp[1] as usize], SBOX[temp[2] as usize], SBOX[temp[3] as usize], SBOX[temp[0] as usize]];
                temp[0] ^= rcon;
                rcon = xtime(rcon);
            } else if nk > 6 && i % nk == 4 {
                temp = [SBOX[temp[0] as usize], SBOX[temp[1] as usize], SBOX[temp[2] as usize], SBOX[temp[3] as usize]];
            }
            for k in 0..4 {
                words[i][k] = words[i - nk][k] ^ temp[k];
            }
        }
        let mut round_keys = Vec::with_capacity(rounds + 1);
        for r in 0..=rounds {
            let mut rk = [0u8; 16];
            for c in 0..4 {
                rk[c * 4..c * 4 + 4].copy_from_slice(&words[r * 4 + c]);
            }
            round_keys.push(rk);
        }
        Aes { round_keys, rounds }
    }

    fn add_round_key(state: &mut [u8; 16], rk: &[u8; 16]) {
        for i in 0..16 {
            state[i] ^= rk[i];
        }
    }

    pub fn encrypt_block(&self, block: &[u8; 16]) -> [u8; 16] {
        let mut s = *block;
        Self::add_round_key(&mut s, &self.round_keys[0]);
        for round in 1..=self.rounds {
            for b in s.iter_mut() {
                *b = SBOX[*b as usize];
            }
            // ShiftRows
            let t = s;
            for c in 0..4 {
                for r in 0..4 {
                    s[c * 4 + r] = t[((c + r) % 4) * 4 + r];
                }
            }
            if round != self.rounds {
                for c in 0..4 {
                    let a = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
                    s[c * 4] = gmul(a[0], 2) ^ gmul(a[1], 3) ^ a[2] ^ a[3];
                    s[c * 4 + 1] = a[0] ^ gmul(a[1], 2) ^ gmul(a[2], 3) ^ a[3];
                    s[c * 4 + 2] = a[0] ^ a[1] ^ gmul(a[2], 2) ^ gmul(a[3], 3);
                    s[c * 4 + 3] = gmul(a[0], 3) ^ a[1] ^ a[2] ^ gmul(a[3], 2);
                }
            }
            Self::add_round_key(&mut s, &self.round_keys[round]);
        }
        s
    }

    pub fn decrypt_block(&self, block: &[u8; 16]) -> [u8; 16] {
        let mut s = *block;
        Self::add_round_key(&mut s, &self.round_keys[self.rounds]);
        for round in (0..self.rounds).rev() {
            let t = s;
            for c in 0..4 {
                for r in 0..4 {
                    s[((c + r) % 4) * 4 + r] = t[c * 4 + r];
                }
            }
            for b in s.iter_mut() {
                *b = INV_SBOX[*b as usize];
            }
            Self::add_round_key(&mut s, &self.round_keys[round]);
            if round != 0 {
                for c in 0..4 {
                    let a = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
                    s[c * 4] = gmul(a[0], 14) ^ gmul(a[1], 11) ^ gmul(a[2], 13) ^ gmul(a[3], 9);
                    s[c * 4 + 1] = gmul(a[0], 9) ^ gmul(a[1], 14) ^ gmul(a[2], 11) ^ gmul(a[3], 13);
                    s[c * 4 + 2] = gmul(a[0], 13) ^ gmul(a[1], 9) ^ gmul(a[2], 14) ^ gmul(a[3], 11);
                    s[c * 4 + 3] = gmul(a[0], 11) ^ gmul(a[1], 13) ^ gmul(a[2], 9) ^ gmul(a[3], 14);
                }
            }
        }
        s
    }
}

pub fn aes_cbc_decrypt(key: &[u8], iv: &[u8], data: &[u8]) -> Vec<u8> {
    let cipher = Aes::new(key);
    let mut out = Vec::with_capacity(data.len());
    let mut prev = {
        let mut v = [0u8; 16];
        let n = iv.len().min(16);
        v[..n].copy_from_slice(&iv[..n]);
        v
    };
    for chunk in data.chunks(16) {
        if chunk.len() < 16 {
            break;
        }
        let mut block = [0u8; 16];
        block.copy_from_slice(chunk);
        let plain = cipher.decrypt_block(&block);
        for i in 0..16 {
            out.push(plain[i] ^ prev[i]);
        }
        prev = block;
    }
    // strip PKCS#7
    if let Some(&pad) = out.last() {
        if pad >= 1 && pad <= 16 && out.len() >= pad as usize {
            let n = out.len();
            if out[n - pad as usize..].iter().all(|&b| b == pad) {
                out.truncate(n - pad as usize);
            }
        }
    }
    out
}

pub fn aes_cbc_encrypt(key: &[u8], iv: &[u8], data: &[u8]) -> Vec<u8> {
    let cipher = Aes::new(key);
    let pad = 16 - (data.len() % 16);
    let mut buf = data.to_vec();
    buf.extend(std::iter::repeat(pad as u8).take(pad));
    let mut out = Vec::with_capacity(buf.len());
    let mut prev = {
        let mut v = [0u8; 16];
        let n = iv.len().min(16);
        v[..n].copy_from_slice(&iv[..n]);
        v
    };
    for chunk in buf.chunks(16) {
        let mut block = [0u8; 16];
        for i in 0..16 {
            block[i] = chunk[i] ^ prev[i];
        }
        let enc = cipher.encrypt_block(&block);
        out.extend_from_slice(&enc);
        prev = enc;
    }
    out
}

/// AES-CBC without padding (used by the R6 password hash algorithm).
pub fn aes_cbc_encrypt_nopad(key: &[u8], iv: &[u8], data: &[u8]) -> Vec<u8> {
    let cipher = Aes::new(key);
    let mut out = Vec::with_capacity(data.len());
    let mut prev = {
        let mut v = [0u8; 16];
        v.copy_from_slice(&iv[..16]);
        v
    };
    for chunk in data.chunks(16) {
        let mut block = [0u8; 16];
        for i in 0..16 {
            block[i] = chunk[i] ^ prev[i];
        }
        let enc = cipher.encrypt_block(&block);
        out.extend_from_slice(&enc);
        prev = enc;
    }
    out
}

// ------------------------------------------------------- security handler

const PAD: [u8; 32] = [
    0x28, 0xBF, 0x4E, 0x5E, 0x4E, 0x75, 0x8A, 0x41, 0x64, 0x00, 0x4E, 0x56, 0xFF, 0xFA, 0x01, 0x08, 0x2E, 0x2E, 0x00,
    0xB6, 0xD0, 0x68, 0x3E, 0x80, 0x2F, 0x0C, 0xA9, 0xFE, 0x64, 0x53, 0x69, 0x7A,
];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum CryptMethod {
    None,
    Rc4,
    Aes128,
    Aes256,
}

#[derive(Clone)]
pub struct SecurityHandler {
    pub key: Vec<u8>,
    pub v: i64,
    pub r: i64,
    pub permissions: i64,
    pub str_method: CryptMethod,
    pub stm_method: CryptMethod,
    /// true when the file requires a password to open (empty user password failed)
    pub needs_password: bool,
    pub file_id: Vec<u8>,
    /// write-side values
    pub owner_value: Vec<u8>,
    pub user_value: Vec<u8>,
}

fn method_from_name(name: Option<&str>) -> CryptMethod {
    match name {
        Some("V2") => CryptMethod::Rc4,
        Some("AESV2") => CryptMethod::Aes128,
        Some("AESV3") => CryptMethod::Aes256,
        _ => CryptMethod::None,
    }
}

fn crypt_filter_method(dict: &Dict, name: &str) -> CryptMethod {
    let Some(cf) = dict.get_dict("CF") else { return CryptMethod::None };
    let filter = dict.get_name(name).unwrap_or("Identity");
    if filter == "Identity" {
        return CryptMethod::None;
    }
    match cf.get_dict(filter) {
        Some(d) => method_from_name(d.get_name("CFM")),
        None => CryptMethod::None,
    }
}

impl SecurityHandler {
    /// Returns `None` when the dictionary is not a supported Standard handler.
    pub fn new(dict: &Dict, trailer: &Dict, password: Option<&str>) -> Option<SecurityHandler> {
        let filter = dict.get_name("Filter")?;
        if filter != "Standard" {
            return None;
        }
        let v = dict.get_i("V").unwrap_or(0);
        let r = dict.get_i("R").unwrap_or(2);
        let permissions = dict.get_i("P").unwrap_or(0);
        let file_id = trailer
            .get_array("ID")
            .and_then(|a| a.first())
            .and_then(|o| o.as_bytes())
            .map(|b| b.to_vec())
            .unwrap_or_default();
        let owner_value = dict.get("O").and_then(|o| o.as_bytes()).map(|b| b.to_vec()).unwrap_or_default();
        let user_value = dict.get("U").and_then(|o| o.as_bytes()).map(|b| b.to_vec()).unwrap_or_default();
        let password = password.unwrap_or("");

        if r >= 5 {
            let (key, owner_ok) = derive_r6_key(dict, password, &owner_value, &user_value, r)?;
            let needs_password = key.is_none();
            let file_key = key.unwrap_or_else(|| vec![0u8; 32]);
            return Some(SecurityHandler {
                key: file_key,
                v,
                r,
                permissions,
                str_method: CryptMethod::Aes256,
                stm_method: CryptMethod::Aes256,
                needs_password,
                file_id,
                owner_value,
                user_value,
            });
        }

        let len_bits = dict.get_i("Length").unwrap_or(40).clamp(40, 128);
        let mut n = (len_bits / 8) as usize;
        if v == 1 {
            n = 5;
        }
        let encrypt_metadata = dict.get("EncryptMetadata").map(|o| !matches!(o, Obj::Bool(false))).unwrap_or(true);
        let key = compute_key(&password, &owner_value, permissions, &file_id, r, n, encrypt_metadata);
        let user_ok = check_user_password(&password, &user_value, &key, r, &file_id);
        let owner_ok = check_owner_password(&password, &owner_value, &user_value, r, n, &file_id, encrypt_metadata);
        let owner_key = if owner_ok {
            Some(compute_owner_key(&password, &owner_value, permissions, &file_id, r, n, encrypt_metadata, &user_value))
        } else {
            None
        };
        let key = if user_ok {
            key
        } else if owner_ok {
            owner_key.unwrap_or_else(|| key.clone())
        } else {
            // empty password accepted only when it produces a matching U
            key
        };
        let needs_password = !user_ok && !owner_ok;
        let str_method = if v >= 4 { crypt_filter_method(dict, "StrF") } else { CryptMethod::Rc4 };
        let stm_method = if v >= 4 { crypt_filter_method(dict, "StmF") } else { CryptMethod::Rc4 };
        let str_method = if str_method == CryptMethod::None && v >= 4 && dict.get("StrF").is_none() {
            CryptMethod::Rc4
        } else {
            str_method
        };
        let stm_method = if stm_method == CryptMethod::None && v >= 4 && dict.get("StmF").is_none() {
            CryptMethod::Rc4
        } else {
            stm_method
        };
        Some(SecurityHandler {
            key,
            v,
            r,
            permissions,
            str_method,
            stm_method,
            needs_password,
            file_id,
            owner_value,
            user_value,
        })
    }

    fn object_key(&self, num: u32, gen: u16, method: CryptMethod) -> Vec<u8> {
        if method == CryptMethod::Aes256 {
            return self.key.clone();
        }
        let mut data = self.key.clone();
        data.push((num & 0xFF) as u8);
        data.push(((num >> 8) & 0xFF) as u8);
        data.push(((num >> 16) & 0xFF) as u8);
        data.push((gen & 0xFF) as u8);
        data.push(((gen >> 8) & 0xFF) as u8);
        if method == CryptMethod::Aes128 {
            data.extend_from_slice(b"sAlT");
        }
        let hash = md5(&data);
        let n = (self.key.len() + 5).min(16);
        hash[..n].to_vec()
    }

    pub fn decrypt_stream(&self, num: u32, gen: u16, data: &[u8]) -> Vec<u8> {
        match self.stm_method {
            CryptMethod::None => data.to_vec(),
            CryptMethod::Rc4 => rc4(&self.object_key(num, gen, CryptMethod::Rc4), data),
            CryptMethod::Aes128 | CryptMethod::Aes256 => {
                if data.len() < 16 {
                    return Vec::new();
                }
                let key = self.object_key(num, gen, self.stm_method);
                aes_cbc_decrypt(&key, &data[..16], &data[16..])
            }
        }
    }

    pub fn decrypt_string(&self, num: u32, gen: u16, data: &[u8]) -> Vec<u8> {
        match self.str_method {
            CryptMethod::None => data.to_vec(),
            CryptMethod::Rc4 => rc4(&self.object_key(num, gen, CryptMethod::Rc4), data),
            CryptMethod::Aes128 | CryptMethod::Aes256 => {
                if data.len() < 16 {
                    return Vec::new();
                }
                let key = self.object_key(num, gen, self.str_method);
                aes_cbc_decrypt(&key, &data[..16], &data[16..])
            }
        }
    }

    pub fn encrypt_stream(&self, num: u32, gen: u16, data: &[u8]) -> Vec<u8> {
        match self.stm_method {
            CryptMethod::None => data.to_vec(),
            CryptMethod::Rc4 => rc4(&self.object_key(num, gen, CryptMethod::Rc4), data),
            CryptMethod::Aes128 | CryptMethod::Aes256 => {
                let key = self.object_key(num, gen, self.stm_method);
                let iv = pseudo_iv(num, gen, data.len());
                let mut out = iv.clone();
                out.extend_from_slice(&aes_cbc_encrypt(&key, &iv, data));
                out
            }
        }
    }

    pub fn encrypt_string(&self, num: u32, gen: u16, data: &[u8]) -> Vec<u8> {
        match self.str_method {
            CryptMethod::None => data.to_vec(),
            CryptMethod::Rc4 => rc4(&self.object_key(num, gen, CryptMethod::Rc4), data),
            CryptMethod::Aes128 | CryptMethod::Aes256 => {
                let key = self.object_key(num, gen, self.str_method);
                let iv = pseudo_iv(num, gen, data.len());
                let mut out = iv.clone();
                out.extend_from_slice(&aes_cbc_encrypt(&key, &iv, data));
                out
            }
        }
    }

    pub fn decrypt_object(&self, obj: &mut Obj) {
        decrypt_obj_inner(self, obj, 0);
    }
}

fn decrypt_obj_inner(handler: &SecurityHandler, obj: &mut Obj, num: u32) {
    match obj {
        Obj::Str(bytes) => {
            *bytes = handler.decrypt_string(num, 0, bytes);
        }
        Obj::Array(items) => {
            for item in items {
                decrypt_obj_inner(handler, item, num);
            }
        }
        Obj::Dict(d) => {
            for (_, v) in d.0.iter_mut() {
                decrypt_obj_inner(handler, v, num);
            }
        }
        Obj::Stream(s) => {
            let ty = s.dict.get_name("Type").map(|t| t.to_string());
            let skip = matches!(ty.as_deref(), Some("XRef"));
            for (_, v) in s.dict.0.iter_mut() {
                decrypt_obj_inner(handler, v, num);
            }
            if !skip {
                s.data = handler.decrypt_stream(num, 0, &s.data);
            }
        }
        _ => {}
    }
}

fn pseudo_iv(num: u32, gen: u16, len: usize) -> Vec<u8> {
    let mut seed = Vec::with_capacity(12);
    seed.extend_from_slice(&num.to_le_bytes());
    seed.extend_from_slice(&gen.to_le_bytes());
    seed.extend_from_slice(&(len as u32).to_le_bytes());
    let h = md5(&seed);
    h[..16].to_vec()
}

fn pad_password(password: &str) -> Vec<u8> {
    let bytes = password.as_bytes();
    let mut out: Vec<u8> = bytes.iter().copied().take(32).collect();
    let need = 32usize.saturating_sub(out.len());
    out.extend_from_slice(&PAD[..need]);
    out
}

fn compute_key(password: &str, owner: &[u8], permissions: i64, file_id: &[u8], r: i64, n: usize, encrypt_metadata: bool) -> Vec<u8> {
    let mut data = pad_password(password);
    data.extend_from_slice(&owner[..owner.len().min(32)]);
    data.extend_from_slice(&(permissions as i32).to_le_bytes());
    data.extend_from_slice(file_id);
    if r >= 4 && !encrypt_metadata {
        data.extend_from_slice(&[0xFF, 0xFF, 0xFF, 0xFF]);
    }
    let mut hash = md5(&data).to_vec();
    if r >= 3 {
        for _ in 0..50 {
            hash = md5(&hash[..n]).to_vec();
        }
    }
    hash[..n].to_vec()
}

fn check_user_password(password: &str, user: &[u8], key: &[u8], r: i64, file_id: &[u8]) -> bool {
    if user.is_empty() {
        return true;
    }
    if r == 2 {
        let out = rc4(key, &PAD);
        out == user
    } else {
        let mut data = PAD.to_vec();
        data.extend_from_slice(file_id);
        let mut value = md5(&data).to_vec();
        value = rc4(key, &value);
        for i in 1..20u8 {
            let k: Vec<u8> = key.iter().map(|b| b ^ i).collect();
            value = rc4(&k, &value);
        }
        let n = 16.min(user.len());
        value[..n] == user[..n]
    }
}

fn check_owner_password(password: &str, owner: &[u8], user: &[u8], r: i64, n: usize, file_id: &[u8], encrypt_metadata: bool) -> bool {
    if owner.is_empty() {
        return false;
    }
    // decrypt /O with the key derived from the owner password and compare with /U
    let key = compute_owner_key(password, owner, 0, file_id, r, n, encrypt_metadata, user);
    if r == 2 {
        let out = rc4(&key, owner);
        return out == user;
    }
    // recompute the user key from the recovered password and check the U value
    let mut recovered = owner.to_vec();
    for i in (0..20u8).rev() {
        let k: Vec<u8> = key.iter().map(|b| b ^ i).collect();
        recovered = rc4(&k, &recovered);
    }
    let derived = compute_key(&String::from_utf8_lossy(&recovered[..32]).to_string(), owner, 0, file_id, r, n, encrypt_metadata);
    check_user_password(&String::from_utf8_lossy(&recovered[..32]).to_string(), user, &derived, r, file_id)
}

fn compute_owner_key(
    password: &str,
    owner: &[u8],
    permissions: i64,
    file_id: &[u8],
    r: i64,
    n: usize,
    encrypt_metadata: bool,
    user: &[u8],
) -> Vec<u8> {
    let mut data = pad_password(password);
    if r >= 3 {
        for _ in 0..50 {
            data = md5(&data).to_vec();
        }
    }
    let base = md5(&data).to_vec();
    let key = base[..n].to_vec();
    if r == 2 {
        return key;
    }
    let mut recovered = owner.to_vec();
    for i in (0..20u8).rev() {
        let k: Vec<u8> = key.iter().map(|b| b ^ i).collect();
        recovered = rc4(&k, &recovered);
    }
    let _ = (permissions, file_id, encrypt_metadata, user);
    // owner key is only used to recover the user password
    compute_key(&String::from_utf8_lossy(&recovered[..32]).to_string(), owner, permissions, file_id, r, n, encrypt_metadata)
}

fn derive_r6_key(dict: &Dict, password: &str, owner: &[u8], user: &[u8], r: i64) -> Option<(Option<Vec<u8>>, bool)> {
    let pwd: Vec<u8> = password.as_bytes().iter().copied().take(127).collect();
    let ue = dict.get("UE").and_then(|o| o.as_bytes()).map(|b| b.to_vec()).unwrap_or_default();
    let oe = dict.get("OE").and_then(|o| o.as_bytes()).map(|b| b.to_vec()).unwrap_or_default();
    let u_ok = user.len() >= 48 && owner.len() >= 48;
    if !u_ok {
        return Some((None, false));
    }
    let user_hash_ok = {
        let mut data = pwd.clone();
        data.extend_from_slice(&user[32..40]);
        let hash = if r == 5 { sha256(&data).to_vec() } else { hash_r6(&data, &pwd) };
        hash[..32] == user[..32]
    };
    if user_hash_ok {
        let mut data = pwd.clone();
        data.extend_from_slice(&user[40..48]);
        let ik = if r == 5 { sha256(&data).to_vec() } else { hash_r6(&data, &pwd) };
        let file_key = aes_cbc_decrypt_nopad(&ik[..32], &[0u8; 16], &ue);
        return Some((Some(file_key), false));
    }
    // try owner password
    let mut data = pwd.clone();
    data.extend_from_slice(&owner[32..40]);
    data.extend_from_slice(&user[..48]);
    let hash = if r == 5 { sha256(&data).to_vec() } else { hash_r6(&data, &pwd) };
    if hash[..32] == owner[..32] {
        let mut data = pwd.clone();
        data.extend_from_slice(&owner[40..48]);
        data.extend_from_slice(&user[..48]);
        let ik = if r == 5 { sha256(&data).to_vec() } else { hash_r6(&data, &pwd) };
        let file_key = aes_cbc_decrypt_nopad(&ik[..32], &[0u8; 16], &oe);
        return Some((Some(file_key), true));
    }
    Some((None, false))
}

fn aes_cbc_decrypt_nopad(key: &[u8], iv: &[u8], data: &[u8]) -> Vec<u8> {
    let cipher = Aes::new(key);
    let mut out = Vec::with_capacity(data.len());
    let mut prev = {
        let mut v = [0u8; 16];
        v.copy_from_slice(&iv[..16]);
        v
    };
    for chunk in data.chunks(16) {
        if chunk.len() < 16 {
            break;
        }
        let mut block = [0u8; 16];
        block.copy_from_slice(chunk);
        let plain = cipher.decrypt_block(&block);
        for i in 0..16 {
            out.push(plain[i] ^ prev[i]);
        }
        prev = block;
    }
    out
}

/// Algorithm 2.B from ISO 32000-2 (R6 password hash).
fn hash_r6(password: &[u8], salt_password: &[u8]) -> Vec<u8> {
    let k = sha256(password);
    let mut data = k.to_vec();
    data.extend_from_slice(salt_password);
    let mut k = sha256(&data).to_vec();
    let mut e: Vec<u8> = Vec::new();
    let mut round = 0;
    while round < 64 || last_byte(e.last().copied().unwrap_or(0)) > round - 32 {
        let k1 = password.repeat(64).to_vec();
        let mut block = Vec::with_capacity(k1.len() + k.len() + password.len());
        block.extend_from_slice(&k1);
        block.extend_from_slice(&k);
        block.extend_from_slice(password);
        let key = &k[..16];
        let iv_block = &k[16..32];
        e = aes_cbc_encrypt_nopad(key, iv_block, &block);
        let mut sum: u64 = 0;
        for byte in e.iter().take(16) {
            sum += *byte as u64;
        }
        let selector = (sum % 3) as u8;
        k = match selector {
            0 => sha256(&e).to_vec(),
            1 => sha384(&e),
            _ => sha512(&e),
        };
        round += 1;
        if round > 512 {
            break;
        }
    }
    k.truncate(32);
    k
}

fn last_byte(b: u8) -> usize {
    b as usize
}

/// Builds an encryption dictionary for writing, together with the handler.
pub fn make_handler(user_password: &str, owner_password: &str, permissions: i64, bits: usize, aes: bool, file_id: &[u8]) -> (Dict, SecurityHandler) {
    let r = if aes { 4 } else { 3 };
    let n = if aes { 16 } else { bits / 8 };
    let v = if aes { 4 } else { 2 };

    // owner value: RC4/AES over the padded owner password
    let owner_pwd = if owner_password.is_empty() { user_password } else { owner_password };
    let mut okey_src = pad_password(owner_pwd);
    for _ in 0..50 {
        okey_src = md5(&okey_src).to_vec();
    }
    let okey = md5(&okey_src)[..n].to_vec();
    let mut owner_value = pad_password(user_password);
    owner_value = rc4(&okey, &owner_value);
    for i in 1..20u8 {
        let k: Vec<u8> = okey.iter().map(|b| b ^ i).collect();
        owner_value = rc4(&k, &owner_value);
    }

    let key = compute_key(user_password, &owner_value, permissions, file_id, r, n, true);

    // U value
    let mut data = PAD.to_vec();
    data.extend_from_slice(file_id);
    let mut user_value = md5(&data).to_vec();
    user_value = rc4(&key, &user_value);
    for i in 1..20u8 {
        let k: Vec<u8> = key.iter().map(|b| b ^ i).collect();
        user_value = rc4(&k, &user_value);
    }
    user_value.extend_from_slice(&[0u8; 16]);

    let mut dict = Dict::new();
    dict.set("Filter", "Standard");
    dict.set("V", v as i64);
    dict.set("R", r);
    dict.set("Length", (n * 8) as i64);
    dict.set("P", permissions);
    dict.set("O", Obj::Str(owner_value.clone()));
    dict.set("U", Obj::Str(user_value.clone()));
    let method = if aes { "AESV2" } else { "V2" };
    let mut cf = Dict::new();
    cf.set(
        "StdCF",
        Obj::Dict(Dict::new().with("AuthEvent", "DocOpen").with("CFM", method).with("Length", (n * 8) as i64)),
    );
    dict.set("CF", Obj::Dict(cf));
    dict.set("StmF", "StdCF");
    dict.set("StrF", "StdCF");
    dict.set("EncryptMetadata", true);

    let handler = SecurityHandler {
        key,
        v,
        r,
        permissions,
        str_method: if aes { CryptMethod::Aes128 } else { CryptMethod::Rc4 },
        stm_method: if aes { CryptMethod::Aes128 } else { CryptMethod::Rc4 },
        needs_password: false,
        file_id: file_id.to_vec(),
        owner_value,
        user_value,
    };
    (dict, handler)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    #[test]
    fn hash_vectors() {
        assert_eq!(hex(&md5(b"")), "d41d8cd98f00b204e9800998ecf8427e");
        assert_eq!(hex(&md5(b"abc")), "900150983cd24fb0d6963f7d28e17f72");
        assert_eq!(hex(&sha256(b"abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(
            hex(&sha512(b"abc")),
            "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f"
        );
    }

    #[test]
    fn aes_vector() {
        // FIPS-197 appendix C.1
        let key: Vec<u8> = (0..16).map(|i| i as u8).collect();
        let plain: Vec<u8> = (0..16).map(|i| (i * 0x11) as u8).collect();
        let mut block = [0u8; 16];
        block.copy_from_slice(&plain);
        let aes = Aes::new(&key);
        let enc = aes.encrypt_block(&block);
        assert_eq!(hex(&enc), "69c4e0d86a7b0430d8cdb78070b4c55a");
        assert_eq!(aes.decrypt_block(&enc), block);
    }

    #[test]
    fn rc4_vector() {
        assert_eq!(hex(&rc4(b"Key", b"Plaintext")), "bbf316e8d940af0ad3");
    }

    #[test]
    fn aes_cbc_roundtrip() {
        let key = [7u8; 16];
        let iv = [3u8; 16];
        let data = b"PdfForge encryption round trip";
        let enc = aes_cbc_encrypt(&key, &iv, data);
        assert_eq!(aes_cbc_decrypt(&key, &iv, &enc), data.to_vec());
    }
}
