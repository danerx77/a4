/**
 * Podpisy cyfrowe PDF: certyfikaty X.509, tożsamości PKCS#12, podpisywanie (adbe.pkcs7.detached),
 * weryfikacja podpisów oraz magazyn zaufanych certyfikatów. Wszystko działa lokalnie (node-forge + pdf-lib).
 */
import forge from "node-forge";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString } from "pdf-lib";

const { pki, asn1, util, md } = forge;

/* ------------------------------------------------------------------ */
/* byte helpers                                                         */
/* ------------------------------------------------------------------ */

export function bytesToBin(u8: Uint8Array): string {
  let out = "";
  const step = 0x8000;
  for (let i = 0; i < u8.length; i += step) out += String.fromCharCode.apply(null, Array.from(u8.subarray(i, i + step)));
  return out;
}

export function binToBytes(bin: string): Uint8Array {
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 0xff;
  return out;
}

function indexOfBytes(hay: Uint8Array, needle: string, from = 0): number {
  const n = needle.length;
  const first = needle.charCodeAt(0);
  outer: for (let i = from; i <= hay.length - n; i++) {
    if (hay[i] !== first) continue;
    for (let j = 1; j < n; j++) if (hay[i + j] !== needle.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}

const upperHex = (bin: string) => util.bytesToHex(bin).toUpperCase();

/* ------------------------------------------------------------------ */
/* certificates                                                         */
/* ------------------------------------------------------------------ */

export interface DN {
  cn: string;
  o: string;
  ou: string;
  email: string;
  c: string;
  l: string;
  st: string;
  /** one line, e.g. "CN=Jan Kowalski, O=Firma, C=PL" */
  text: string;
}

export interface CertInfo {
  /** SHA-256 of the DER certificate, hex without separators (upper case) */
  fp: string;
  sha1: string;
  subject: DN;
  issuer: DN;
  serial: string;
  notBefore: number;
  notAfter: number;
  selfSigned: boolean;
  isCA: boolean;
  keyAlg: string;
  keyBits: number;
  sigAlg: string;
  keyUsage: string[];
  pem: string;
}

function dnOf(attrs: forge.pki.CertificateField[]): DN {
  const get = (short: string) => String(attrs.find((a) => a.shortName === short)?.value ?? "");
  const parts = attrs.map((a) => `${a.shortName ?? a.name ?? a.type}=${a.value}`);
  return { cn: get("CN"), o: get("O"), ou: get("OU"), email: get("E") || get("emailAddress"), c: get("C"), l: get("L"), st: get("ST"), text: parts.join(", ") };
}

export const certDer = (cert: forge.pki.Certificate): string => asn1.toDer(pki.certificateToAsn1(cert)).getBytes();

export function fingerprint(cert: forge.pki.Certificate, alg: "sha256" | "sha1" = "sha256"): string {
  const m = alg === "sha1" ? md.sha1.create() : md.sha256.create();
  m.update(certDer(cert));
  return m.digest().toHex().toUpperCase();
}

export const formatFp = (fp: string) => (fp.match(/.{1,2}/g) ?? []).join(":");

const SIG_ALG_NAMES: Record<string, string> = {
  "1.2.840.113549.1.1.5": "SHA-1 z RSA",
  "1.2.840.113549.1.1.11": "SHA-256 z RSA",
  "1.2.840.113549.1.1.12": "SHA-384 z RSA",
  "1.2.840.113549.1.1.13": "SHA-512 z RSA",
  "1.2.840.113549.1.1.4": "MD5 z RSA",
};

export function certInfo(cert: forge.pki.Certificate): CertInfo {
  let selfSigned = false;
  try {
    selfSigned = cert.isIssuer(cert) && cert.verify(cert);
  } catch {
    selfSigned = false;
  }
  const bc = cert.getExtension("basicConstraints") as { cA?: boolean } | null;
  const ku = cert.getExtension("keyUsage") as Record<string, unknown> | null;
  const KU: Record<string, string> = {
    digitalSignature: "Podpis cyfrowy",
    nonRepudiation: "Niezaprzeczalność",
    keyEncipherment: "Szyfrowanie kluczy",
    dataEncipherment: "Szyfrowanie danych",
    keyAgreement: "Uzgadnianie kluczy",
    keyCertSign: "Podpisywanie certyfikatów",
    cRLSign: "Podpisywanie list CRL",
  };
  const pub = cert.publicKey as forge.pki.rsa.PublicKey;
  return {
    fp: fingerprint(cert),
    sha1: fingerprint(cert, "sha1"),
    subject: dnOf(cert.subject.attributes),
    issuer: dnOf(cert.issuer.attributes),
    serial: cert.serialNumber.toUpperCase(),
    notBefore: cert.validity.notBefore.getTime(),
    notAfter: cert.validity.notAfter.getTime(),
    selfSigned,
    isCA: !!bc?.cA,
    keyAlg: pub?.n ? "RSA" : "inny",
    keyBits: pub?.n ? pub.n.bitLength() : 0,
    sigAlg: SIG_ALG_NAMES[cert.signatureOid] ?? cert.siginfo?.algorithmOid ?? cert.signatureOid ?? "?",
    keyUsage: ku ? Object.keys(KU).filter((k) => ku[k]).map((k) => KU[k]) : [],
    pem: pki.certificateToPem(cert),
  };
}

/** Reads a certificate from PEM or DER (.cer / .crt / .pem). */
export function parseCertificate(bytes: Uint8Array): forge.pki.Certificate {
  const bin = bytesToBin(bytes);
  if (/-----BEGIN (TRUSTED |X509 )?CERTIFICATE-----/.test(bin)) return pki.certificateFromPem(bin);
  return pki.certificateFromAsn1(asn1.fromDer(bin));
}

/* ------------------------------------------------------------------ */
/* trusted certificates store                                           */
/* ------------------------------------------------------------------ */

export interface TrustedCert {
  fp: string;
  pem: string;
  subject: string;
  issuer: string;
  notAfter: number;
  added: number;
}

const TRUST_KEY = "pdfcraft.trust.v1";
const IDS_KEY = "pdfcraft.identities.v1";

export function loadTrusted(): TrustedCert[] {
  if (memoryTrust) return memoryTrust;
  try {
    const raw = JSON.parse(localStorage.getItem(TRUST_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x.fp === "string" && typeof x.pem === "string") : [];
  } catch {
    return [];
  }
}

const trustListeners = new Set<() => void>();

/** called whenever the list of trusted certificates changes (also from another tab) */
export function subscribeTrusted(cb: () => void): () => void {
  trustListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== TRUST_KEY) return;
    memoryTrust = null;
    cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    trustListeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

let memoryTrust: TrustedCert[] | null = null;

function storeTrusted(list: TrustedCert[]) {
  memoryTrust = list;
  try {
    localStorage.setItem(TRUST_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable – the in-memory list still works for this session */
  }
  trustListeners.forEach((cb) => cb());
}

export function addTrusted(cert: forge.pki.Certificate): TrustedCert[] {
  const info = certInfo(cert);
  const list = loadTrusted().filter((t) => t.fp !== info.fp);
  list.push({ fp: info.fp, pem: info.pem, subject: info.subject.cn || info.subject.text, issuer: info.issuer.cn || info.issuer.text, notAfter: info.notAfter, added: Date.now() });
  list.sort((a, b) => a.subject.localeCompare(b.subject, "pl"));
  storeTrusted(list);
  return list;
}

export function removeTrusted(fp: string): TrustedCert[] {
  const list = loadTrusted().filter((t) => t.fp !== fp);
  storeTrusted(list);
  return list;
}

/* ------------------------------------------------------------------ */
/* identities (private key + certificate)                               */
/* ------------------------------------------------------------------ */

export interface Identity {
  cert: forge.pki.Certificate;
  key: forge.pki.rsa.PrivateKey;
  chain: forge.pki.Certificate[];
}

export interface StoredIdentity {
  id: string;
  name: string;
  /** PKCS#12 (password protected), base64 */
  p12: string;
  subject: string;
  issuer: string;
  notAfter: number;
  fp: string;
  /** public certificate (PEM) – lets the list show details without the password */
  pem?: string;
}

export function loadIdentities(): StoredIdentity[] {
  try {
    const raw = JSON.parse(localStorage.getItem(IDS_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x.id === "string" && typeof x.p12 === "string") : [];
  } catch {
    return [];
  }
}

function storeIdentities(list: StoredIdentity[]) {
  try {
    localStorage.setItem(IDS_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
}

export function saveIdentity(p12: Uint8Array, cert: forge.pki.Certificate, name?: string): StoredIdentity[] {
  const info = certInfo(cert);
  const list = loadIdentities().filter((x) => x.fp !== info.fp);
  list.push({
    id: `id${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name || info.subject.cn || info.subject.text,
    p12: util.encode64(bytesToBin(p12)),
    subject: info.subject.cn || info.subject.text,
    issuer: info.issuer.cn || info.issuer.text,
    notAfter: info.notAfter,
    fp: info.fp,
    pem: info.pem,
  });
  storeIdentities(list);
  return list;
}

export function removeIdentity(id: string): StoredIdentity[] {
  const list = loadIdentities().filter((x) => x.id !== id);
  storeIdentities(list);
  return list;
}

export function storedIdentityBytes(s: StoredIdentity): Uint8Array {
  return binToBytes(util.decode64(s.p12));
}

/** Opens a PKCS#12 (.p12 / .pfx) file. Throws an error with a Polish message. */
export function loadP12(bytes: Uint8Array, password: string): Identity {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1.fromDer(bytesToBin(bytes)), false, password);
  } catch (e) {
    const m = (e as Error).message || "";
    if (/password|MAC/i.test(m)) throw new Error("Nieprawidłowe hasło do pliku certyfikatu.");
    throw new Error("Nie można odczytać pliku certyfikatu (oczekiwany format .p12 / .pfx).");
  }
  const keyBags = [
    ...(p12.getBags({ bagType: pki.oids.pkcs8ShroudedKeyBag })[pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: pki.oids.keyBag })[pki.oids.keyBag] ?? []),
  ];
  const certs = (p12.getBags({ bagType: pki.oids.certBag })[pki.oids.certBag] ?? []).map((b) => b.cert).filter(Boolean) as forge.pki.Certificate[];
  const key = keyBags.find((b) => b.key)?.key as forge.pki.rsa.PrivateKey | undefined;
  if (!key || !certs.length) throw new Error("W pliku nie znaleziono klucza prywatnego i certyfikatu.");
  if (!("n" in key)) throw new Error("Obsługiwane są tylko klucze RSA.");
  const cert = certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n.compareTo(key.n) === 0) ?? certs[0];
  return { cert, key, chain: certs.filter((c) => c !== cert) };
}

export interface NewCertOptions {
  name: string;
  org?: string;
  email?: string;
  country?: string;
  years: number;
  password: string;
  bits?: number;
}

/** Creates a self-signed signing certificate and returns it together with a password protected PKCS#12 file. */
export function createSelfSigned(o: NewCertOptions): { identity: Identity; p12: Uint8Array } {
  const keys = pki.rsa.generateKeyPair({ bits: o.bits ?? 2048, e: 0x10001 });
  const cert = pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01" + util.bytesToHex(forge.random.getBytesSync(9));
  const from = new Date(Date.now() - 5 * 60 * 1000);
  const to = new Date(from.getTime());
  to.setFullYear(to.getFullYear() + Math.max(1, Math.min(30, Math.round(o.years))));
  cert.validity.notBefore = from;
  cert.validity.notAfter = to;
  const attrs: forge.pki.CertificateField[] = [{ name: "commonName", value: o.name }];
  if (o.org) attrs.push({ name: "organizationName", value: o.org });
  if (o.country) attrs.push({ name: "countryName", value: o.country.toUpperCase().slice(0, 2) });
  if (o.email) attrs.push({ name: "emailAddress", value: o.email });
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: "basicConstraints", cA: false },
    { name: "keyUsage", critical: true, digitalSignature: true, nonRepudiation: true },
    { name: "extKeyUsage", emailProtection: true },
    { name: "subjectKeyIdentifier" },
  ]);
  cert.sign(keys.privateKey, md.sha256.create());
  const p12asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], o.password, { algorithm: "3des", friendlyName: o.name });
  const p12 = binToBytes(asn1.toDer(p12asn1).getBytes());
  return { identity: { cert, key: keys.privateKey, chain: [] }, p12 };
}

/* ------------------------------------------------------------------ */
/* signing                                                              */
/* ------------------------------------------------------------------ */

/** Space reserved for the PKCS#7 container, bytes. */
const SIG_BYTES = 20000;
const SIG_HEX = SIG_BYTES * 2;
const BR = 1000000000;

export interface SignOptions {
  reason?: string;
  location?: string;
  contact?: string;
  /** visible signature: page (0-based) and rectangle as fractions of the page as displayed (origin top-left) */
  visible?: { page: number; x: number; y: number; w: number; h: number; png: Uint8Array } | null;
}

export async function signPdf(pdfBytes: Uint8Array, id: Identity, opts: SignOptions = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  const ctx = pdf.context;
  const info = certInfo(id.cert);
  const signerName = info.subject.cn || info.subject.text;

  const sig = ctx.obj({
    Type: "Sig",
    Filter: "Adobe.PPKLite",
    SubFilter: "adbe.pkcs7.detached",
    ByteRange: [0, BR, BR, BR],
    Contents: PDFHexString.of("0".repeat(SIG_HEX)),
    M: PDFString.fromDate(new Date()),
    Name: PDFHexString.fromText(signerName),
    ...(opts.reason ? { Reason: PDFHexString.fromText(opts.reason) } : {}),
    ...(opts.location ? { Location: PDFHexString.fromText(opts.location) } : {}),
    ...(opts.contact ? { ContactInfo: PDFHexString.fromText(opts.contact) } : {}),
  });
  const sigRef = ctx.register(sig);

  const pageIdx = Math.max(0, Math.min(pdf.getPageCount() - 1, opts.visible?.page ?? 0));
  const page = pdf.getPage(pageIdx);
  const { width: W, height: H } = page.getSize();
  const rot = ((page.getRotation().angle % 360) + 360) % 360;

  let rect = [0, 0, 0, 0];
  let ap: ReturnType<typeof ctx.register> | null = null;
  if (opts.visible) {
    const v = opts.visible;
    const vw = rot % 180 === 0 ? W : H;
    const vh = rot % 180 === 0 ? H : W;
    const px = v.x * vw;
    const py = v.y * vh;
    const pw = v.w * vw;
    const ph = v.h * vh;
    // visual (top-left origin) -> user space of the page
    const toUser = (vx: number, vy: number): [number, number] =>
      rot === 90 ? [vy, vx] : rot === 180 ? [W - vx, vy] : rot === 270 ? [W - vy, H - vx] : [vx, H - vy];
    const a = toUser(px, py);
    const b = toUser(px + pw, py + ph);
    rect = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    const img = await pdf.embedPng(v.png);
    const matrix = rot === 90 ? [0, 1, -1, 0, rect[2], rect[1]] : rot === 180 ? [-1, 0, 0, -1, rect[2], rect[3]] : rot === 270 ? [0, -1, 1, 0, rect[0], rect[3]] : [1, 0, 0, 1, 0, 0];
    const stream = ctx.stream(`q ${pw.toFixed(3)} 0 0 ${ph.toFixed(3)} 0 0 cm /Im0 Do Q`, {
      Type: "XObject",
      Subtype: "Form",
      BBox: [0, 0, pw, ph],
      Matrix: matrix,
      Resources: { XObject: { Im0: img.ref } },
    });
    ap = ctx.register(stream);
  }

  const widget = ctx.obj({
    Type: "Annot",
    Subtype: "Widget",
    FT: "Sig",
    Rect: rect,
    V: sigRef,
    T: PDFHexString.fromText("Podpis" + Date.now().toString(36).slice(-4)),
    F: 132,
    P: page.ref,
    ...(ap ? { AP: { N: ap } } : {}),
  });
  const widgetRef = ctx.register(widget);
  page.node.addAnnot(widgetRef);

  let acro = pdf.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
  if (!acro) {
    acro = ctx.obj({ Fields: [], SigFlags: 3 });
    pdf.catalog.set(PDFName.of("AcroForm"), ctx.register(acro));
  }
  let fields = acro.lookupMaybe(PDFName.of("Fields"), PDFArray);
  if (!fields) {
    fields = ctx.obj([]);
    acro.set(PDFName.of("Fields"), fields);
  }
  fields.push(widgetRef);
  acro.set(PDFName.of("SigFlags"), PDFNumber.of(3));

  const out = await pdf.save({ useObjectStreams: false, updateFieldAppearances: false });

  const brNeedle = `[ 0 ${BR} ${BR} ${BR} ]`;
  const ctNeedle = `<${"0".repeat(SIG_HEX)}>`;
  const brPos = indexOfBytes(out, brNeedle);
  const ctPos = indexOfBytes(out, ctNeedle);
  if (brPos < 0 || ctPos < 0) throw new Error("Nie udało się przygotować miejsca na podpis w pliku PDF.");
  const ctEnd = ctPos + ctNeedle.length;
  const range = `[ 0 ${ctPos} ${ctEnd} ${out.length - ctEnd}`.padEnd(brNeedle.length - 1, " ") + "]";
  for (let i = 0; i < range.length; i++) out[brPos + i] = range.charCodeAt(i);

  // PKCS#7 over everything except the Contents value
  const data = new Uint8Array(out.length - (ctEnd - ctPos));
  data.set(out.subarray(0, ctPos), 0);
  data.set(out.subarray(ctEnd), ctPos);

  const p7 = forge.pkcs7.createSignedData();
  p7.content = util.createBuffer(bytesToBin(data));
  p7.addCertificate(id.cert);
  id.chain.forEach((c) => p7.addCertificate(c));
  p7.addSigner({
    key: id.key,
    certificate: id.cert,
    digestAlgorithm: pki.oids.sha256,
    authenticatedAttributes: [
      { type: pki.oids.contentType, value: pki.oids.data },
      { type: pki.oids.messageDigest },
      { type: pki.oids.signingTime, value: new Date() as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  const der = asn1.toDer(p7.toAsn1()).getBytes();
  if (der.length > SIG_BYTES) throw new Error("Łańcuch certyfikatów jest zbyt duży, aby zmieścił się w podpisie.");
  const hex = upperHex(der).padEnd(SIG_HEX, "0");
  for (let i = 0; i < SIG_HEX; i++) out[ctPos + 1 + i] = hex.charCodeAt(i);
  return out;
}

/** Draws the text of a visible signature to a PNG (any characters, also Polish). */
export async function renderStampPng(lines: string[], wPt: number, hPt: number): Promise<Uint8Array> {
  const k = 4;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(8, Math.round(wPt * k));
  canvas.height = Math.max(8, Math.round(hPt * k));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#1a5fb4";
  ctx.lineWidth = 1.2 * k;
  ctx.strokeRect(0.6 * k, 0.6 * k, canvas.width - 1.2 * k, canvas.height - 1.2 * k);
  const pad = 5 * k;
  let size = Math.min(11, hPt / (lines.length + 0.6)) * k;
  const fit = () => {
    ctx.font = `${size}px Arial, Helvetica, sans-serif`;
    return Math.max(...lines.map((l) => ctx.measureText(l).width));
  };
  while (size > 5 * k && fit() > canvas.width - 2 * pad) size -= 0.5 * k;
  ctx.font = `${size}px Arial, Helvetica, sans-serif`;
  ctx.fillStyle = "#0b2f63";
  ctx.textBaseline = "top";
  lines.forEach((l, i) => {
    if (i === 0) ctx.font = `bold ${size}px Arial, Helvetica, sans-serif`;
    else ctx.font = `${size}px Arial, Helvetica, sans-serif`;
    ctx.fillText(l, pad, pad + i * size * 1.22);
  });
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  if (!blob) throw new Error("Nie udało się narysować wyglądu podpisu.");
  return new Uint8Array(await blob.arrayBuffer());
}

/* ------------------------------------------------------------------ */
/* verification                                                         */
/* ------------------------------------------------------------------ */

export type SigStatus = "valid" | "unknown" | "invalid";

export interface SigReport {
  index: number;
  /** offset of the "<" of /Contents – identifies the signature inside the file */
  gapStart: number;
  signerName: string;
  reason?: string;
  location?: string;
  contact?: string;
  signedAt?: number;
  integrity: "ok" | "bad" | "unsupported";
  integrityNote: string;
  coversAll: boolean;
  laterRevisions: boolean;
  cert?: CertInfo;
  chain: CertInfo[];
  trust: "trusted" | "untrusted";
  trustedBy?: CertInfo;
  validAtSigning: boolean;
  expiredNow: boolean;
  digestAlg: string;
  status: SigStatus;
  summary: string;
  certs: forge.pki.Certificate[];
}

const DIGESTS: Record<string, "sha1" | "sha256" | "sha384" | "sha512" | "md5"> = {
  [pki.oids.sha1]: "sha1",
  [pki.oids.sha256]: "sha256",
  [pki.oids.sha384]: "sha384",
  [pki.oids.sha512]: "sha512",
  [pki.oids.md5]: "md5",
};

function newMd(alg: keyof typeof md): forge.md.MessageDigest {
  return (md[alg] as { create: () => forge.md.MessageDigest }).create();
}

function digestOf(alg: string, ...parts: Uint8Array[]): string {
  const m = newMd(alg as keyof typeof md);
  for (const p of parts) for (let i = 0; i < p.length; i += 0x100000) m.update(bytesToBin(p.subarray(i, i + 0x100000)));
  return m.digest().getBytes();
}

function decodePdfString(tok: string | undefined): string | undefined {
  if (!tok) return undefined;
  let bytes: number[] = [];
  if (tok.startsWith("<")) {
    const hex = tok.replace(/[<>\s]/g, "");
    for (let i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.substr(i, 2).padEnd(2, "0"), 16));
  } else {
    const body = tok.slice(1, -1);
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (ch === "\\") {
        const n = body[++i];
        const map: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
        if (n in map) bytes.push(map[n]);
        else if (/[0-7]/.test(n)) {
          let oct = n;
          while (oct.length < 3 && /[0-7]/.test(body[i + 1] ?? "")) oct += body[++i];
          bytes.push(parseInt(oct, 8) & 255);
        } else if (n !== "\n" && n !== "\r") bytes.push(n.charCodeAt(0) & 255);
      } else bytes.push(ch.charCodeAt(0) & 255);
    }
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    let s = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) s += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    return s;
  }
  bytes = bytes.filter((b) => b !== undefined);
  return new TextDecoder("windows-1250").decode(new Uint8Array(bytes));
}

function pdfDate(tok: string | undefined): number | undefined {
  const s = decodePdfString(tok);
  const m = s && /D:(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?([Z+-])?(\d\d)?'?(\d\d)?/.exec(s);
  if (!m) return undefined;
  const [, y, mo = "01", d = "01", h = "00", mi = "00", se = "00", sign, oh = "00", om = "00"] = m;
  let t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
  if (sign === "+" || sign === "-") t -= (sign === "+" ? 1 : -1) * (+oh * 60 + +om) * 60000;
  return t;
}

function parseSignerInfo(node: forge.asn1.Asn1) {
  const v = node.value as forge.asn1.Asn1[];
  let i = 0;
  i++; // version
  const sid = v[i++];
  const digestOid = asn1.derToOid((v[i++].value as forge.asn1.Asn1[])[0].value as string);
  let attrs: forge.asn1.Asn1 | null = null;
  if (v[i].tagClass === asn1.Class.CONTEXT_SPECIFIC && v[i].type === 0) attrs = v[i++];
  const sigAlgOid = asn1.derToOid((v[i++].value as forge.asn1.Asn1[])[0].value as string);
  const signature = v[i++].value as string;
  const sidv = sid.value as forge.asn1.Asn1[];
  return {
    issuerDer: asn1.toDer(sidv[0]).getBytes(),
    serialHex: util.bytesToHex(sidv[1].value as string),
    digestOid,
    attrs,
    sigAlgOid,
    signature,
  };
}

/** Finds all signatures in a PDF and checks them. */
export function scanSignatures(bytes: Uint8Array, trusted: TrustedCert[] = loadTrusted()): SigReport[] {
  const text = new TextDecoder("latin1").decode(bytes);
  const re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  const found: { r: number[]; at: number }[] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const r = [+m[1], +m[2], +m[3], +m[4]];
    if (r[0] !== 0 || bytes[r[1]] !== 0x3c || bytes[r[2] - 1] !== 0x3e || r[2] + r[3] > bytes.length) continue;
    if (!found.some((f) => f.r[1] === r[1])) found.push({ r, at: m.index });
  }
  const pool = trusted
    .map((t) => {
      try {
        return pki.certificateFromPem(t.pem);
      } catch {
        return null;
      }
    })
    .filter(Boolean) as forge.pki.Certificate[];
  const trustedFps = new Set(trusted.map((t) => t.fp));
  const lastEnd = Math.max(0, ...found.map((f) => f.r[2] + f.r[3]));

  return found.map((f, index) => {
    const [, gapStart, gapEnd] = f.r;
    const base: SigReport = {
      index,
      gapStart,
      signerName: "Nieznany podpisujący",
      integrity: "unsupported",
      integrityNote: "",
      coversAll: f.r[2] + f.r[3] === bytes.length,
      laterRevisions: f.r[2] + f.r[3] < lastEnd,
      chain: [],
      trust: "untrusted",
      validAtSigning: false,
      expiredNow: false,
      digestAlg: "",
      status: "invalid",
      summary: "",
      certs: [],
    };

    // metadata from the signature dictionary (the hex of /Contents is cut out first)
    const around = (text.slice(Math.max(0, gapStart - 3000), gapStart) + " " + text.slice(gapEnd, gapEnd + 3000)).replace(/<[0-9A-Fa-f\s]{200,}>/g, "<>");
    const tok = (key: string) => new RegExp(`/${key}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)`).exec(around)?.[1];
    base.reason = decodePdfString(tok("Reason"));
    base.location = decodePdfString(tok("Location"));
    base.contact = decodePdfString(tok("ContactInfo"));
    const nameFromDict = decodePdfString(tok("Name"));
    base.signedAt = pdfDate(tok("M"));

    try {
      const hex = text.slice(gapStart + 1, gapEnd - 1).replace(/\s+/g, "");
      const der = new Uint8Array(Math.floor(hex.length / 2));
      for (let i = 0; i < der.length; i++) der[i] = parseInt(hex.substr(i * 2, 2), 16);
      const root = asn1.fromDer(util.createBuffer(bytesToBin(der)), { parseAllBytes: false, strict: false } as unknown as boolean);
      const msg = forge.pkcs7.messageFromAsn1(root) as forge.pkcs7.PkcsSignedData & { rawCapture: { signerInfos: forge.asn1.Asn1[] } };
      const si = parseSignerInfo(msg.rawCapture.signerInfos[0]);
      const certs = (msg as unknown as { certificates: forge.pki.Certificate[] }).certificates ?? [];
      base.certs = certs;

      const alg = DIGESTS[si.digestOid];
      base.digestAlg = alg ? alg.toUpperCase().replace("SHA", "SHA-") : si.digestOid;

      // signer certificate
      const signer =
        certs.find((c) => c.serialNumber === si.serialHex && asn1.toDer(pki.distinguishedNameToAsn1(c.issuer)).getBytes() === si.issuerDer) ??
        certs.find((c) => c.serialNumber === si.serialHex) ??
        pool.find((c) => c.serialNumber === si.serialHex);
      if (!signer) throw new Error("W podpisie brakuje certyfikatu podpisującego.");
      base.cert = certInfo(signer);
      base.signerName = base.cert.subject.cn || nameFromDict || base.cert.subject.text;

      // signing time (signed attribute) beats /M
      let md5digest: string | null = null;
      if (si.attrs) {
        for (const at of si.attrs.value as forge.asn1.Asn1[]) {
          const kv = at.value as forge.asn1.Asn1[];
          const oid = asn1.derToOid(kv[0].value as string);
          const val = (kv[1].value as forge.asn1.Asn1[])[0];
          if (oid === pki.oids.messageDigest) md5digest = val.value as string;
          if (oid === pki.oids.signingTime) {
            try {
              base.signedAt = (val.type === asn1.Type.UTCTIME ? asn1.utcTimeToDate(val.value as string) : asn1.generalizedTimeToDate(val.value as string)).getTime();
            } catch {
              /* keep /M */
            }
          }
        }
      }

      const supportedRsa = si.sigAlgOid.startsWith("1.2.840.113549.1.1.") && si.sigAlgOid !== "1.2.840.113549.1.1.10" && "n" in (signer.publicKey as object);
      if (!alg) {
        base.integrityNote = "Nieobsługiwany algorytm skrótu.";
      } else if (!supportedRsa) {
        base.integrityNote = "Ten typ podpisu (np. ECDSA / RSA-PSS) nie jest obsługiwany przez weryfikator – nie można sprawdzić jego poprawności.";
      } else {
        const digest = digestOf(alg, bytes.subarray(f.r[0], f.r[0] + f.r[1]), bytes.subarray(f.r[2], f.r[2] + f.r[3]));
        let ok: boolean;
        if (si.attrs) {
          if (md5digest !== digest) {
            ok = false;
            base.integrityNote = "Skrót dokumentu nie zgadza się z podpisem – treść pliku została zmieniona po podpisaniu.";
          } else {
            const set = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SET, true, si.attrs.value as forge.asn1.Asn1[]);
            const attrDigest = newMd(alg);
            attrDigest.update(asn1.toDer(set).getBytes());
            ok = (signer.publicKey as forge.pki.rsa.PublicKey).verify(attrDigest.digest().getBytes(), si.signature);
            if (!ok) base.integrityNote = "Podpis cyfrowy nie pasuje do certyfikatu (nieprawidłowy podpis).";
          }
        } else {
          ok = (signer.publicKey as forge.pki.rsa.PublicKey).verify(digest, si.signature);
          if (!ok) base.integrityNote = "Podpis cyfrowy nie pasuje do dokumentu.";
        }
        base.integrity = ok ? "ok" : "bad";
        if (ok) base.integrityNote = "Dokument nie został zmieniony od chwili podpisania.";
      }

      // chain + trust
      const candidates = [...certs, ...pool];
      const chain: forge.pki.Certificate[] = [signer];
      let cur = signer;
      for (let guard = 0; guard < 8; guard++) {
        let selfSigned = false;
        try {
          selfSigned = cur.isIssuer(cur) && cur.verify(cur);
        } catch {
          /* not self signed */
        }
        if (selfSigned) break;
        const parent = candidates.find((c) => c !== cur && !chain.includes(c) && c.isIssuer(cur) && safeVerify(c, cur));
        if (!parent) break;
        chain.push(parent);
        cur = parent;
      }
      base.chain = chain.map(certInfo);
      const hit = base.chain.find((c) => trustedFps.has(c.fp));
      if (hit) {
        base.trust = "trusted";
        base.trustedBy = hit;
      }
      const at = base.signedAt ?? Date.now();
      base.validAtSigning = at >= base.cert.notBefore && at <= base.cert.notAfter;
      base.expiredNow = Date.now() > base.cert.notAfter;
    } catch (e) {
      base.integrity = "bad";
      base.integrityNote = (e as Error).message || "Nie można odczytać kontenera podpisu.";
    }

    // overall verdict
    if (base.integrity === "bad") {
      base.status = "invalid";
      base.summary = "Podpis jest nieprawidłowy: " + base.integrityNote;
    } else if (base.integrity === "unsupported") {
      base.status = "unknown";
      base.summary = base.integrityNote || "Nie można zweryfikować podpisu.";
    } else if (!base.coversAll && !base.laterRevisions) {
      base.status = "invalid";
      base.summary = "Po złożeniu podpisu do pliku dopisano dodatkowe dane – dokument mógł zostać zmieniony.";
    } else if (base.trust !== "trusted") {
      base.status = "unknown";
      base.summary = base.cert?.selfSigned
        ? "Podpis jest poprawny, ale certyfikat jest samopodpisany i nie znajduje się na liście zaufanych."
        : "Podpis jest poprawny, ale tożsamość podpisującego nie jest zaufana (brak certyfikatu w zaufanych).";
    } else if (!base.validAtSigning) {
      base.status = "unknown";
      base.summary = "Podpis jest poprawny i zaufany, lecz certyfikat nie był ważny w chwili podpisywania.";
    } else {
      base.status = "valid";
      base.summary = base.laterRevisions
        ? "Podpis jest poprawny i zaufany. Dokument był później zmieniany lub podpisywany ponownie."
        : "Podpis jest poprawny, zaufany, a dokument nie został zmieniony.";
    }
    return base;
  });
}

function safeVerify(parent: forge.pki.Certificate, child: forge.pki.Certificate): boolean {
  try {
    return parent.verify(child);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* certificate export                                                   */
/* ------------------------------------------------------------------ */

export function certToDerBytes(cert: forge.pki.Certificate): Uint8Array {
  return binToBytes(certDer(cert));
}

export function pemToCert(pem: string): forge.pki.Certificate {
  return pki.certificateFromPem(pem);
}

export function downloadFile(name: string, bytes: Uint8Array | string, mime = "application/octet-stream") {
  const blob = new Blob([typeof bytes === "string" ? bytes : (bytes as BlobPart)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
