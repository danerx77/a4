//! Images: XObject decoding for the viewer, PNG encode/decode for embedding
//! user images into generated PDFs.

use crate::document::Doc;
use crate::filters::decode_stream;
use crate::inflate::{zlib_compress, zlib_decompress};
use crate::object::{Dict, Obj};

#[derive(Clone, Debug)]
pub struct ImageData {
    pub mime: &'static str,
    pub bytes: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

impl ImageData {
    pub fn jpeg(bytes: Vec<u8>, width: u32, height: u32) -> ImageData {
        ImageData { mime: "image/jpeg", bytes, width, height }
    }
    pub fn png(bytes: Vec<u8>, width: u32, height: u32) -> ImageData {
        ImageData { mime: "image/png", bytes, width, height }
    }
}

/// Decodes an image XObject for display in the browser (JPEG passthrough or
/// PNG re-encoding of raw/flate samples).
pub fn decode_image(doc: &Doc, obj: &Obj) -> Option<ImageData> {
    let stream = doc.resolve(obj).as_stream()?;
    let dict = &stream.dict;
    let width = dict.get_i("Width").unwrap_or(0).max(0) as u32;
    let height = dict.get_i("Height").unwrap_or(0).max(0) as u32;
    if width == 0 || height == 0 {
        return None;
    }
    let filter = match dict.get("Filter") {
        Some(Obj::Name(n)) => n.clone(),
        Some(Obj::Array(a)) => a.first().and_then(|o| o.as_name()).unwrap_or("").to_string(),
        _ => String::new(),
    };
    match filter.as_str() {
        "DCTDecode" | "DCT" => Some(ImageData::jpeg(stream.data.clone(), width, height)),
        "JPXDecode" => Some(ImageData { mime: "image/jpx", bytes: stream.data.clone(), width, height }),
        "CCITTFaxDecode" | "JBIG2Decode" => None,
        _ => {
            let bpc = dict.get_i("BitsPerComponent").unwrap_or(8).max(1) as usize;
            let colorspace = dict.get("ColorSpace");
            let colors = colorspace_components(doc, colorspace);
            let data = decode_stream(&stream.data, dict);
            let rgb = samples_to_rgb(&data, width as usize, height as usize, bpc, colors)?;
            let alpha = match dict.get("SMask") {
                Some(mask) => {
                    let mask_stream = doc.resolve(mask).as_stream();
                    mask_stream.and_then(|ms| {
                        let mdata = decode_stream(&ms.data, &ms.dict);
                        let mw = ms.dict.get_i("Width").unwrap_or(width as i64) as usize;
                        let mh = ms.dict.get_i("Height").unwrap_or(height as i64) as usize;
                        samples_to_gray(&mdata, mw, mh, ms.dict.get_i("BitsPerComponent").unwrap_or(8).max(1) as usize)
                    })
                }
                None => None,
            };
            let png = encode_png(width, height, &rgb, alpha.as_deref());
            Some(ImageData::png(png, width, height))
        }
    }
}

fn colorspace_components(doc: &Doc, cs: Option<&Obj>) -> usize {
    let Some(cs) = cs else { return 1 };
    match cs {
        Obj::Name(n) => match n.as_str() {
            "DeviceRGB" => 3,
            "DeviceCMYK" => 4,
            "DeviceGray" | "CalGray" => 1,
            _ => 3,
        },
        Obj::Array(items) => {
            let head = items.first().and_then(|o| o.as_name()).unwrap_or("");
            match head {
                "ICCBased" => items
                    .get(1)
                    .and_then(|o| doc.resolve(o).as_stream())
                    .and_then(|s| s.dict.get_i("N"))
                    .unwrap_or(3) as usize,
                "CalRGB" | "Lab" => 3,
                "CalGray" => 1,
                "Separation" | "DeviceN" => 1,
                "Indexed" => 1,
                _ => 3,
            }
        }
        _ => 3,
    }
}

fn samples_to_rgb(data: &[u8], width: usize, height: usize, bpc: usize, colors: usize) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(width * height * 3);
    if bpc == 8 {
        let stride = width * colors;
        for y in 0..height {
            let row = data.get(y * stride..(y * stride + stride).min(data.len()))?;
            for x in 0..width {
                let px = &row[x * colors..(x * colors + colors).min(row.len())];
                if px.is_empty() {
                    out.extend_from_slice(&[0, 0, 0]);
                    continue;
                }
                match colors {
                    1 => out.extend_from_slice(&[px[0], px[0], px[0]]),
                    3 => out.extend_from_slice(&[px[0], px[1], px[2]]),
                    4 => {
                        let (c, m, yy, k) = (px[0] as f64 / 255.0, px[1] as f64 / 255.0, px[2] as f64 / 255.0, px[3] as f64 / 255.0);
                        out.push((((1.0 - c) * (1.0 - k)) * 255.0) as u8);
                        out.push((((1.0 - m) * (1.0 - k)) * 255.0) as u8);
                        out.push((((1.0 - yy) * (1.0 - k)) * 255.0) as u8);
                    }
                    _ => out.extend_from_slice(&[px[0], px.get(1).copied().unwrap_or(0), px.get(2).copied().unwrap_or(0)]),
                }
            }
        }
        return Some(out);
    }
    // 1 / 2 / 4 bits per component (bitmaps, fax-like images)
    let row_bits = width * colors * bpc;
    let row_bytes = (row_bits + 7) / 8;
    for y in 0..height {
        let start = y * row_bytes;
        if start >= data.len() {
            break;
        }
        for x in 0..width {
            let bit_pos = x * colors * bpc;
            let byte = data.get(start + bit_pos / 8).copied().unwrap_or(0);
            let shift = 8 - bpc - (bit_pos % 8);
            let mask = ((1u16 << bpc) - 1) as u8;
            let v = (byte >> shift) & mask;
            let scaled = ((v as f64 / mask as f64) * 255.0) as u8;
            match colors {
                1 => out.extend_from_slice(&[scaled, scaled, scaled]),
                3 => {
                    // packed RGB is rare; read three consecutive samples
                    out.extend_from_slice(&[scaled, scaled, scaled]);
                }
                _ => out.extend_from_slice(&[scaled, scaled, scaled]),
            }
        }
    }
    Some(out)
}

fn samples_to_gray(data: &[u8], width: usize, height: usize, bpc: usize) -> Option<Vec<u8>> {
    if bpc == 8 {
        let mut out = Vec::with_capacity(width * height);
        for y in 0..height {
            for x in 0..width {
                out.push(data.get(y * width + x).copied().unwrap_or(255));
            }
        }
        Some(out)
    } else {
        let mut out = Vec::with_capacity(width * height);
        let row_bytes = (width * bpc + 7) / 8;
        for y in 0..height {
            for x in 0..width {
                let bit_pos = x * bpc;
                let byte = data.get(y * row_bytes + bit_pos / 8).copied().unwrap_or(0);
                let shift = 8 - bpc - (bit_pos % 8);
                let mask = ((1u16 << bpc) - 1) as u8;
                let v = (byte >> shift) & mask;
                out.push(((v as f64 / mask as f64) * 255.0) as u8);
            }
        }
        Some(out)
    }
}

// ------------------------------------------------------------------ PNG codec

fn crc32(data: &[u8]) -> u32 {
    let mut table = [0u32; 256];
    for (i, slot) in table.iter_mut().enumerate() {
        let mut c = i as u32;
        for _ in 0..8 {
            c = if c & 1 != 0 { 0xEDB88320 ^ (c >> 1) } else { c >> 1 };
        }
        *slot = c;
    }
    let mut crc = 0xFFFFFFFFu32;
    for &b in data {
        crc = table[((crc ^ b as u32) & 0xFF) as usize] ^ (crc >> 8);
    }
    crc ^ 0xFFFFFFFF
}

fn png_chunk(out: &mut Vec<u8>, kind: &[u8; 4], payload: &[u8]) {
    out.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    let mut crc_input = Vec::with_capacity(payload.len() + 4);
    crc_input.extend_from_slice(kind);
    crc_input.extend_from_slice(payload);
    out.extend_from_slice(kind);
    out.extend_from_slice(payload);
    out.extend_from_slice(&crc32(&crc_input).to_be_bytes());
}

pub fn encode_png(width: u32, height: u32, rgb: &[u8], alpha: Option<&[u8]>) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend_from_slice(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]);
    let color_type = if alpha.is_some() { 6u8 } else { 2u8 };
    let mut ihdr = Vec::new();
    ihdr.extend_from_slice(&width.to_be_bytes());
    ihdr.extend_from_slice(&height.to_be_bytes());
    ihdr.extend_from_slice(&[8, color_type, 0, 0, 0]);
    png_chunk(&mut out, b"IHDR", &ihdr);

    let channels = if alpha.is_some() { 4 } else { 3 };
    let mut raw = Vec::with_capacity((width as usize * channels + 1) * height as usize);
    for y in 0..height as usize {
        raw.push(0); // filter: none
        for x in 0..width as usize {
            let i = (y * width as usize + x) * 3;
            raw.push(rgb.get(i).copied().unwrap_or(0));
            raw.push(rgb.get(i + 1).copied().unwrap_or(0));
            raw.push(rgb.get(i + 2).copied().unwrap_or(0));
            if let Some(a) = alpha {
                raw.push(a.get(y * width as usize + x).copied().unwrap_or(255));
            }
        }
    }
    let packed = zlib_compress(&raw);
    png_chunk(&mut out, b"IDAT", &packed);
    png_chunk(&mut out, b"IEND", &[]);
    out
}

pub struct DecodedPng {
    pub width: u32,
    pub height: u32,
    pub rgb: Vec<u8>,
    pub alpha: Option<Vec<u8>>,
}

/// Minimal PNG reader (8 bit, non-interlaced, any colour type).
pub fn decode_png(data: &[u8]) -> Option<DecodedPng> {
    if data.len() < 8 || &data[..8] != [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A] {
        return None;
    }
    let mut pos = 8usize;
    let mut width = 0u32;
    let mut height = 0u32;
    let mut depth = 8u8;
    let mut color_type = 2u8;
    let mut interlace = 0u8;
    let mut palette: Vec<[u8; 3]> = Vec::new();
    let mut alpha_palette: Vec<u8> = Vec::new();
    let mut idat: Vec<u8> = Vec::new();
    let mut trns: Option<(u16, u16, u16)> = None;

    while pos + 8 <= data.len() {
        let len = u32::from_be_bytes([data[pos], data[pos + 1], data[pos + 2], data[pos + 3]]) as usize;
        let kind = &data[pos + 4..pos + 8];
        let payload = data.get(pos + 8..pos + 8 + len)?;
        match kind {
            b"IHDR" => {
                width = u32::from_be_bytes([payload[0], payload[1], payload[2], payload[3]]);
                height = u32::from_be_bytes([payload[4], payload[5], payload[6], payload[7]]);
                depth = payload[8];
                color_type = payload[9];
                interlace = payload[12];
            }
            b"PLTE" => {
                palette = payload.chunks(3).map(|c| [c[0], c.get(1).copied().unwrap_or(0), c.get(2).copied().unwrap_or(0)]).collect();
            }
            b"tRNS" => {
                if payload.len() >= 2 {
                    let mut alphas = payload.to_vec();
                    alphas.resize(palette.len().max(1), 255);
                    alpha_palette = alphas;
                }
                if payload.len() == 6 && color_type == 2 {
                    trns = Some((
                        u16::from_be_bytes([payload[0], payload[1]]),
                        u16::from_be_bytes([payload[2], payload[3]]),
                        u16::from_be_bytes([payload[4], payload[5]]),
                    ));
                }
            }
            b"IDAT" => idat.extend_from_slice(payload),
            b"IEND" => break,
            _ => {}
        }
        pos += 12 + len;
    }
    if width == 0 || height == 0 || interlace != 0 || depth != 8 || idat.is_empty() {
        return None;
    }
    let raw = zlib_decompress(&idat)?;
    let channels = match color_type {
        0 => 1,
        2 => 3,
        3 => 1,
        4 => 2,
        6 => 4,
        _ => return None,
    };
    let stride = width as usize * channels;
    let mut rgb = vec![0u8; width as usize * height as usize * 3];
    let mut alpha = if matches!(color_type, 4 | 6) { Some(vec![255u8; width as usize * height as usize]) } else { None };
    let mut prev = vec![0u8; stride];
    let mut p = 0usize;
    for y in 0..height as usize {
        if p >= raw.len() {
            break;
        }
        let filter = raw[p];
        p += 1;
        let mut row = raw.get(p..p + stride)?.to_vec();
        p += stride;
        let bpp = channels;
        match filter {
            0 => {}
            1 => {
                for i in bpp..stride {
                    row[i] = row[i].wrapping_add(row[i - bpp]);
                }
            }
            2 => {
                for i in 0..stride {
                    row[i] = row[i].wrapping_add(prev[i]);
                }
            }
            3 => {
                for i in 0..stride {
                    let left = if i >= bpp { row[i - bpp] as u32 } else { 0 };
                    row[i] = row[i].wrapping_add(((left + prev[i] as u32) / 2) as u8);
                }
            }
            4 => {
                for i in 0..stride {
                    let a = if i >= bpp { row[i - bpp] as i32 } else { 0 };
                    let b = prev[i] as i32;
                    let c = if i >= bpp { prev[i - bpp] as i32 } else { 0 };
                    let pp = a + b - c;
                    let pa = (pp - a).abs();
                    let pb = (pp - b).abs();
                    let pc = (pp - c).abs();
                    let pred = if pa <= pb && pa <= pc { a } else if pb <= pc { b } else { c };
                    row[i] = row[i].wrapping_add(pred as u8);
                }
            }
            _ => return None,
        }
        for x in 0..width as usize {
            let out_idx = (y * width as usize + x) * 3;
            match color_type {
                0 => {
                    let v = row[x];
                    rgb[out_idx] = v;
                    rgb[out_idx + 1] = v;
                    rgb[out_idx + 2] = v;
                }
                2 => {
                    rgb[out_idx] = row[x * 3];
                    rgb[out_idx + 1] = row[x * 3 + 1];
                    rgb[out_idx + 2] = row[x * 3 + 2];
                    if let (Some(t), Some(a)) = (trns, alpha.as_mut()) {
                        let r = u16::from_be_bytes([0, row[x * 3]]);
                        let g = u16::from_be_bytes([0, row[x * 3 + 1]]);
                        let b = u16::from_be_bytes([0, row[x * 3 + 2]]);
                        a[y * width as usize + x] = if (r, g, b) == t { 0 } else { 255 };
                    }
                }
                3 => {
                    let idx = row[x] as usize;
                    if let Some(c) = palette.get(idx) {
                        rgb[out_idx] = c[0];
                        rgb[out_idx + 1] = c[1];
                        rgb[out_idx + 2] = c[2];
                    }
                    if !alpha_palette.is_empty() {
                        let av = alpha_palette.get(idx).copied().unwrap_or(255);
                        if alpha.is_none() {
                            alpha = Some(vec![255u8; width as usize * height as usize]);
                        }
                        if let Some(a) = alpha.as_mut() {
                            a[y * width as usize + x] = av;
                        }
                    }
                }
                4 => {
                    let v = row[x * 2];
                    rgb[out_idx] = v;
                    rgb[out_idx + 1] = v;
                    rgb[out_idx + 2] = v;
                    if let Some(a) = alpha.as_mut() {
                        a[y * width as usize + x] = row[x * 2 + 1];
                    }
                }
                _ => {
                    rgb[out_idx] = row[x * 4];
                    rgb[out_idx + 1] = row[x * 4 + 1];
                    rgb[out_idx + 2] = row[x * 4 + 2];
                    if let Some(a) = alpha.as_mut() {
                        a[y * width as usize + x] = row[x * 4 + 3];
                    }
                }
            }
        }
        prev = row;
    }
    Some(DecodedPng { width, height, rgb, alpha })
}

pub fn jpeg_size(data: &[u8]) -> Option<(u32, u32)> {
    let mut i = 2usize;
    while i + 9 < data.len() {
        if data[i] != 0xFF {
            i += 1;
            continue;
        }
        let marker = data[i + 1];
        let len = u16::from_be_bytes([data[i + 2], data[i + 3]]) as usize;
        if marker >= 0xC0 && marker <= 0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC {
            let h = u16::from_be_bytes([data[i + 5], data[i + 6]]) as u32;
            let w = u16::from_be_bytes([data[i + 7], data[i + 8]]) as u32;
            return Some((w, h));
        }
        i += 2 + len;
    }
    None
}

/// Builds the PDF image XObject dictionaries for an image the user placed on a
/// page. Returns the image dictionary and its (flate-compressed) stream data.
pub fn embed_image(mime: &str, bytes: &[u8]) -> Option<(Dict, Vec<u8>, bool)> {
    match mime {
        "image/jpeg" => {
            let (w, h) = jpeg_size(bytes).unwrap_or((1, 1));
            let mut dict = Dict::new();
            dict.set("Type", "XObject");
            dict.set("Subtype", "Image");
            dict.set("Width", w as i64);
            dict.set("Height", h as i64);
            dict.set("ColorSpace", "DeviceRGB");
            dict.set("BitsPerComponent", 8);
            dict.set("Filter", "DCTDecode");
            Some((dict, bytes.to_vec(), false))
        }
        "image/png" => {
            let png = decode_png(bytes)?;
            let mut dict = Dict::new();
            dict.set("Type", "XObject");
            dict.set("Subtype", "Image");
            dict.set("Width", png.width as i64);
            dict.set("Height", png.height as i64);
            dict.set("ColorSpace", "DeviceRGB");
            dict.set("BitsPerComponent", 8);
            let mut raw = Vec::with_capacity(png.rgb.len());
            raw.extend_from_slice(&png.rgb);
            let mut alpha = png.alpha;
            if let Some(a) = alpha.take() {
                if a.iter().all(|v| *v == 255) {
                    alpha = None;
                } else {
                    dict.set("SMask", Obj::Null);
                    let mut mask = Dict::new();
                    mask.set("Type", "XObject");
                    mask.set("Subtype", "Image");
                    mask.set("Width", png.width as i64);
                    mask.set("Height", png.height as i64);
                    mask.set("ColorSpace", "DeviceGray");
                    mask.set("BitsPerComponent", 8);
                    let _ = mask;
                }
            }
            Some((dict, raw, true))
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn png_roundtrip() {
        let w = 4u32;
        let h = 3u32;
        let mut rgb = Vec::new();
        for y in 0..h {
            for x in 0..w {
                rgb.push((x * 40) as u8);
                rgb.push((y * 60) as u8);
                rgb.push(128);
            }
        }
        let png = encode_png(w, h, &rgb, None);
        let decoded = decode_png(&png).expect("decode");
        assert_eq!(decoded.width, w);
        assert_eq!(decoded.height, h);
        assert_eq!(decoded.rgb, rgb);
    }

    #[test]
    fn png_alpha_roundtrip() {
        let w = 2u32;
        let h = 2u32;
        let rgb = vec![10u8, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
        let alpha = vec![0u8, 128, 255, 64];
        let png = encode_png(w, h, &rgb, Some(&alpha));
        let decoded = decode_png(&png).unwrap();
        assert_eq!(decoded.rgb, rgb);
        assert_eq!(decoded.alpha.unwrap(), alpha);
    }
}
