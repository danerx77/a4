// Znacznik czasu RFC 3161, podpisy PAdES (ETSI.CAdES.detached) i dokumentowy znacznik czasu (ETSI.RFC3161).
// Moduł jest samodzielny (bez importu signing.ts – brak cykli): buduje strukturę CMS SignedData ręcznie,
// bo node-forge nie obsługuje atrybutów signing-certificate-v2 ani atrybutów niepodpisanych (znacznik czasu).
import { SIG_FILTER } from "./vendorNames";
import forge from "node-forge";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, type PDFObject } from "pdf-lib";

const { asn1, pki, util } = forge;
const A = asn1.Class;
const T = asn1.Type;

export const TSA_PRESETS: { label: string; url: string }[] = [
  { label: "FreeTSA.org (bezpłatny)", url: "https://freetsa.org/tsr" },
  { label: "DigiCert", url: "http://timestamp.digicert.com" },
  { label: "Sectigo", url: "http://timestamp.sectigo.com" },
  { label: "GlobalSign", url: "http://timestamp.globalsign.com/tsa/r6advanced1" },
  { label: "Certum (Asseco)", url: "http://time.certum.pl" },
  { label: "Własny adres TSA…", url: "" },
];

const OID_SHA256 = "2.16.840.1.101.3.4.2.1";
const OID_TS_TOKEN = "1.2.840.113549.1.9.16.2.14";
const OID_SIGNING_CERT_V2 = "1.2.840.113549.1.9.16.2.47";

const bin = (u8: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return s;
};
const toU8 = (s: string): Uint8Array => {
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255;
  return u;
};
const seq = (v: forge.asn1.Asn1[]) => asn1.create(A.UNIVERSAL, T.SEQUENCE, true, v);
const set = (v: forge.asn1.Asn1[]) => asn1.create(A.UNIVERSAL, T.SET, true, v);
const oid = (o: string) => asn1.create(A.UNIVERSAL, T.OID, false, asn1.oidToDer(o).getBytes());
const nul = () => asn1.create(A.UNIVERSAL, T.NULL, false, "");
const octets = (s: string) => asn1.create(A.UNIVERSAL, T.OCTETSTRING, false, s);
const int = (n: number) => asn1.create(A.UNIVERSAL, T.INTEGER, false, asn1.integerToDer(n).getBytes());
const sha256 = (data: string): string => {
  const m = forge.md.sha256.create();
  m.update(data);
  return m.digest().getBytes();
};
const sha256Bytes = (u8: Uint8Array): string => {
  const m = forge.md.sha256.create();
  for (let i = 0; i < u8.length; i += 0x10000) m.update(bin(u8.subarray(i, i + 0x10000)));
  return m.digest().getBytes();
};
const hex = (s: string) => forge.util.bytesToHex(s).toUpperCase();

/* ------------------------------------------------------------------ */
/* RFC 3161: zapytanie i odpowiedź                                     */
/* ------------------------------------------------------------------ */

export function buildTimeStampReq(hashBin: string): Uint8Array {
  const nonce = forge.random.getBytesSync(8);
  const req = seq([
    int(1),
    seq([seq([oid(OID_SHA256), nul()]), octets(hashBin)]),
    asn1.create(A.UNIVERSAL, T.INTEGER, false, String.fromCharCode(nonce.charCodeAt(0) & 0x7f) + nonce.slice(1)),
    asn1.create(A.UNIVERSAL, T.BOOLEAN, false, String.fromCharCode(255)),
  ]);
  return toU8(asn1.toDer(req).getBytes());
}

/** wysyła zapytanie do TSA: EXE (IPC, bez CORS) → lokalny proxy /api/tsa → bezpośrednio (tylko serwery z CORS) */
async function postToTsa(url: string, body: Uint8Array): Promise<Uint8Array> {
  const desk = typeof window !== "undefined" ? window.pdfforge : undefined;
  if (desk?.tsaRequest) {
    const r = await desk.tsaRequest(url, body);
    if (!r.ok || !r.data) throw new Error(r.error || "Serwer TSA nie odpowiedział.");
    return new Uint8Array(r.data);
  }
  let lastErr = "";
  try {
    const res = await fetch(`/api/tsa?url=${encodeURIComponent(url)}`, { method: "POST", body: body as BodyInit, headers: { "content-type": "application/timestamp-query" } });
    if (res.ok && (res.headers.get("content-type") ?? "").includes("timestamp-reply")) return new Uint8Array(await res.arrayBuffer());
    try {
      lastErr = ((await res.json()) as { error?: string }).error ?? `HTTP ${res.status}`;
    } catch {
      lastErr = `HTTP ${res.status}`;
    }
  } catch (e) {
    lastErr = (e as Error).message;
  }
  try {
    const res = await fetch(url, { method: "POST", body: body as BodyInit, headers: { "content-type": "application/timestamp-query" } });
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
    lastErr = `HTTP ${res.status}`;
  } catch {
    /* CORS / brak sieci */
  }
  throw new Error(`Nie udało się pobrać znacznika czasu z ${url}. ${lastErr} (W przeglądarce potrzebny jest serwer proxy lub serwer TSA z CORS – w EXE działa zawsze.)`);
}

const PKI_STATUS = ["przyznano", "przyznano z uwagami", "odrzucono", "oczekuje", "ostrzeżenie o unieważnieniu", "unieważnienie nastąpiło"];

/** pobiera token znacznika czasu (DER ContentInfo) dla skrótu SHA-256 */
export async function requestTimestampToken(hashBin: string, url: string): Promise<string> {
  if (!url.trim()) throw new Error("Podaj adres serwera znacznika czasu (TSA).");
  const resp = await postToTsa(url.trim(), buildTimeStampReq(hashBin));
  let root: forge.asn1.Asn1;
  try {
    root = asn1.fromDer(bin(resp));
  } catch {
    throw new Error("Odpowiedź TSA nie jest poprawną strukturą ASN.1.");
  }
  const kids = root.value as forge.asn1.Asn1[];
  const status = (kids[0]?.value as forge.asn1.Asn1[])?.[0];
  const st = status ? asn1.derToInteger(status.value as string) : -1;
  if (st !== 0 && st !== 1) throw new Error(`Serwer TSA odrzucił zapytanie (status: ${PKI_STATUS[st] ?? st}).`);
  if (!kids[1]) throw new Error("Odpowiedź TSA nie zawiera tokenu znacznika czasu.");
  return asn1.toDer(kids[1]).getBytes();
}

/** czas z tokenu (TSTInfo.genTime) – informacyjnie */
export function tokenTime(tokenDer: string): Date | undefined {
  try {
    const ci = asn1.fromDer(tokenDer);
    const sd = ((ci.value as forge.asn1.Asn1[])[1].value as forge.asn1.Asn1[])[0];
    const encap = (sd.value as forge.asn1.Asn1[])[2];
    const octet = ((encap.value as forge.asn1.Asn1[])[1].value as forge.asn1.Asn1[])[0];
    const tst = asn1.fromDer(octet.value as string);
    const gen = (tst.value as forge.asn1.Asn1[])[4];
    return asn1.generalizedTimeToDate(gen.value as string) ?? undefined;
  } catch {
    return undefined;
  }
}

/* ------------------------------------------------------------------ */
/* CMS SignedData: PKCS#7 / PAdES z opcjonalnym znacznikiem czasu      */
/* ------------------------------------------------------------------ */

export interface CmsIdentity {
  cert: forge.pki.Certificate;
  key: forge.pki.rsa.PrivateKey;
  chain: forge.pki.Certificate[];
}

const attr = (type: string, value: forge.asn1.Asn1) => seq([oid(type), set([value])]);

/**
 * Buduje odłączony CMS SignedData dla `data`.
 *  pades  – atrybuty zgodne z PAdES-B-B (signing-certificate-v2, bez signingTime),
 *  tsaUrl – dodaje znacznik czasu podpisu (RFC 3161) jako atrybut niepodpisany (PAdES-B-T).
 */
export async function buildCms(data: Uint8Array, id: CmsIdentity, o: { pades: boolean; tsaUrl?: string }): Promise<{ der: string; tsTime?: Date }> {
  const cert = id.cert;
  const certAsn1 = pki.certificateToAsn1(cert);
  const certDer = asn1.toDer(certAsn1).getBytes();
  const issuer = pki.distinguishedNameToAsn1(cert.issuer);
  const serial = asn1.create(A.UNIVERSAL, T.INTEGER, false, forge.util.hexToBytes(cert.serialNumber.length % 2 ? "0" + cert.serialNumber : cert.serialNumber));

  const signedAttrs: forge.asn1.Asn1[] = [
    attr(pki.oids.contentType, oid(pki.oids.data)),
    attr(pki.oids.messageDigest, octets(sha256Bytes(data))),
  ];
  if (o.pades) {
    const essCertId = seq([
      octets(sha256(certDer)),
      seq([seq([asn1.create(A.CONTEXT_SPECIFIC, 4, true, [issuer])]), serial]),
    ]);
    signedAttrs.push(attr(OID_SIGNING_CERT_V2, seq([seq([essCertId])])));
  } else {
    signedAttrs.push(attr(pki.oids.signingTime, asn1.create(A.UNIVERSAL, T.UTCTIME, false, asn1.dateToUtcTime(new Date()))));
  }
  const attrsSet = set(signedAttrs);
  const md = forge.md.sha256.create();
  md.update(asn1.toDer(attrsSet).getBytes());
  const signature = id.key.sign(md);

  const unsigned: forge.asn1.Asn1[] = [];
  let tsTime: Date | undefined;
  if (o.tsaUrl) {
    const token = await requestTimestampToken(sha256(signature), o.tsaUrl);
    tsTime = tokenTime(token);
    unsigned.push(attr(OID_TS_TOKEN, asn1.fromDer(token)));
  }

  const signerInfo = seq([
    int(1),
    seq([issuer, serial]),
    seq([oid(OID_SHA256), nul()]),
    asn1.create(A.CONTEXT_SPECIFIC, 0, true, signedAttrs),
    seq([oid(pki.oids.rsaEncryption), nul()]),
    octets(signature),
    ...(unsigned.length ? [asn1.create(A.CONTEXT_SPECIFIC, 1, true, unsigned)] : []),
  ]);

  const certs = [cert, ...id.chain.filter((c) => c !== cert)];
  const signedData = seq([
    int(1),
    set([seq([oid(OID_SHA256), nul()])]),
    seq([oid(pki.oids.data)]),
    asn1.create(A.CONTEXT_SPECIFIC, 0, true, certs.map((c) => pki.certificateToAsn1(c))),
    set([signerInfo]),
  ]);
  const content = seq([oid(pki.oids.signedData), asn1.create(A.CONTEXT_SPECIFIC, 0, true, [signedData])]);
  return { der: asn1.toDer(content).getBytes(), tsTime };
}

/* ------------------------------------------------------------------ */
/* Dokumentowy znacznik czasu (PAdES-T / LTA) – zapis przyrostowy       */
/* ------------------------------------------------------------------ */

const BR = 1000000000;
const TS_BYTES = 12000;
const TS_HEX = TS_BYTES * 2;

function find(hay: Uint8Array, needle: string, from = 0): number {
  const n = needle.length;
  outer: for (let i = from; i <= hay.length - n; i++) {
    for (let k = 0; k < n; k++) if (hay[i + k] !== needle.charCodeAt(k)) continue outer;
    return i;
  }
  return -1;
}

function lastStartXref(bytes: Uint8Array): number {
  const tail = bin(bytes.subarray(Math.max(0, bytes.length - 2048)));
  const m = [...tail.matchAll(/startxref\s+(\d+)/g)].pop();
  if (!m) throw new Error("Nie znaleziono tablicy xref w pliku PDF.");
  return parseInt(m[1], 10);
}

function serialize(obj: PDFObject): Uint8Array {
  const out = new Uint8Array(obj.sizeInBytes());
  obj.copyBytesInto(out, 0);
  return out;
}

/**
 * Dodaje do pliku dokumentowy znacznik czasu RFC 3161 (SubFilter ETSI.RFC3161) jako przyrost pliku:
 * istniejące podpisy zostają nienaruszone (w przeciwieństwie do zapisu całego pliku).
 */
export async function addDocumentTimestamp(pdfBytes: Uint8Array, tsaUrl: string): Promise<{ bytes: Uint8Array; time?: Date }> {
  const pdf = await PDFDocument.load(pdfBytes, { updateMetadata: false, throwOnInvalidObject: false });
  const ctx = pdf.context;
  const root = ctx.trailerInfo.Root as PDFRef;
  if (!root) throw new Error("Brak katalogu głównego dokumentu.");
  if (ctx.trailerInfo.Encrypt) throw new Error("Dokument jest zaszyfrowany – nie można dodać znacznika czasu przyrostowo.");

  const sig = ctx.obj({
    Type: "DocTimeStamp",
    Filter: SIG_FILTER,
    SubFilter: "ETSI.RFC3161",
    ByteRange: [0, BR, BR, BR],
    Contents: PDFHexString.of("0".repeat(TS_HEX)),
  });
  const sigRef = ctx.register(sig);
  const page = pdf.getPage(0);
  const widget = ctx.obj({
    Type: "Annot",
    Subtype: "Widget",
    FT: "Sig",
    Rect: [0, 0, 0, 0],
    V: sigRef,
    T: PDFHexString.fromText("ZnacznikCzasu" + Date.now().toString(36).slice(-4)),
    F: 132,
    P: page.ref,
  });
  const widgetRef = ctx.register(widget);
  page.node.addAnnot(widgetRef);

  const changed = new Map<number, PDFObject>();
  const addChanged = (ref: PDFRef, obj: PDFObject) => changed.set(ref.objectNumber, obj);

  const catalog = pdf.catalog;
  const acroRaw = catalog.get(PDFName.of("AcroForm"));
  let acro: PDFDict;
  if (acroRaw instanceof PDFRef) {
    acro = ctx.lookup(acroRaw, PDFDict);
    addChanged(acroRaw, acro);
  } else if (acroRaw instanceof PDFDict) {
    acro = acroRaw;
  } else {
    acro = ctx.obj({ Fields: [] });
    catalog.set(PDFName.of("AcroForm"), ctx.register(acro));
    const ar = catalog.get(PDFName.of("AcroForm")) as PDFRef;
    addChanged(ar, acro);
  }
  const fieldsRaw = acro.get(PDFName.of("Fields"));
  if (fieldsRaw instanceof PDFRef) {
    const fa = ctx.lookup(fieldsRaw, PDFArray);
    fa.push(widgetRef);
    addChanged(fieldsRaw, fa);
  } else if (fieldsRaw instanceof PDFArray) {
    fieldsRaw.push(widgetRef);
  } else {
    acro.set(PDFName.of("Fields"), ctx.obj([widgetRef]));
  }
  acro.set(PDFName.of("SigFlags"), PDFNumber.of(3));
  addChanged(root, catalog);
  addChanged(page.ref, page.node);
  addChanged(sigRef, sig);
  addChanged(widgetRef, widget);

  // przyrost: obiekty → xref → trailer
  const orig = pdfBytes;
  const prev = lastStartXref(orig);
  const parts: Uint8Array[] = [];
  const enc = (s: string) => toU8(unescape(encodeURIComponent(s)));
  let pos = orig.length;
  const push = (u: Uint8Array) => {
    parts.push(u);
    pos += u.length;
  };
  push(enc("\n"));
  const offsets: [number, number][] = [];
  for (const num of [...changed.keys()].sort((a, b) => a - b)) {
    offsets.push([num, pos]);
    push(enc(`${num} 0 obj\n`));
    push(serialize(changed.get(num)!));
    push(enc("\nendobj\n"));
  }
  const xrefPos = pos;
  let xref = "xref\n";
  // podsekcje z kolejnych numerów
  let i = 0;
  while (i < offsets.length) {
    let j = i;
    while (j + 1 < offsets.length && offsets[j + 1][0] === offsets[j][0] + 1) j++;
    xref += `${offsets[i][0]} ${j - i + 1}\n`;
    for (let k = i; k <= j; k++) xref += `${String(offsets[k][1]).padStart(10, "0")} 00000 n \n`;
    i = j + 1;
  }
  const size = Math.max(ctx.largestObjectNumber + 1, ...offsets.map((o) => o[0] + 1));
  const idArr = ctx.trailerInfo.ID;
  const info = ctx.trailerInfo.Info as PDFRef | undefined;
  xref += `trailer\n<< /Size ${size} /Root ${root.objectNumber} ${root.generationNumber} R /Prev ${prev}${info ? ` /Info ${info.objectNumber} ${info.generationNumber} R` : ""}${idArr ? ` /ID ${idArr.toString()}` : ""} >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  push(enc(xref));

  const out = new Uint8Array(pos);
  out.set(orig, 0);
  let o = orig.length;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }

  const brNeedle = `[ 0 ${BR} ${BR} ${BR} ]`;
  const ctNeedle = `<${"0".repeat(TS_HEX)}>`;
  const brPos = find(out, brNeedle, orig.length);
  const ctPos = find(out, ctNeedle, orig.length);
  if (brPos < 0 || ctPos < 0) throw new Error("Nie udało się przygotować miejsca na znacznik czasu.");
  const ctEnd = ctPos + ctNeedle.length;
  const range = `[ 0 ${ctPos} ${ctEnd} ${out.length - ctEnd}`.padEnd(brNeedle.length - 1, " ") + "]";
  for (let k = 0; k < range.length; k++) out[brPos + k] = range.charCodeAt(k);

  const m = forge.md.sha256.create();
  m.update(bin(out.subarray(0, ctPos)));
  m.update(bin(out.subarray(ctEnd)));
  const token = await requestTimestampToken(m.digest().getBytes(), tsaUrl);
  if (token.length > TS_BYTES) throw new Error("Token znacznika czasu jest zbyt duży, aby zmieścił się w pliku.");
  const h = hex(token).padEnd(TS_HEX, "0");
  for (let k = 0; k < TS_HEX; k++) out[ctPos + 1 + k] = h.charCodeAt(k);
  return { bytes: out, time: tokenTime(token) };
}

export { util as _forgeUtil };
