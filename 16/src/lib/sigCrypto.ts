/**
 * Kryptografia podpisów ponad możliwości node-forge:
 *  - certyfikaty z kluczem ECDSA (P-256 / P-384 / P-521 / brainpool) – forge ich nie czyta, więc `pki.certificateFromAsn1`
 *    jest tu opakowane (klucz EC trafia do `cert.publicKey` jako `EcPublicKey`, a bajty certyfikatu zostają nietknięte,
 *    więc odcisk SHA-256 jest taki sam jak w Windows / Adobe),
 *  - weryfikacja podpisu RSA PKCS#1 v1.5, RSA-PSS i ECDSA,
 *  - weryfikacja podpisu certyfikatu przez wystawcę (łańcuch) także dla ECDSA.
 * Import tego pliku ma skutek uboczny (podmiana funkcji w forge) – importuj go przed użyciem `pki`.
 */
import forge from "node-forge";
import { p256, p384, p521 } from "@noble/curves/nist.js";
import { brainpoolP256r1, brainpoolP384r1, brainpoolP512r1 } from "@noble/curves/misc.js";

const { pki, asn1 } = forge;

export type HashName = "sha1" | "sha256" | "sha384" | "sha512" | "md5";

export interface EcPublicKey {
  ec: true;
  curveOid: string;
  /** punkt krzywej (0x04 || X || Y) jako ciąg binarny */
  point: string;
}

export const isEc = (k: unknown): k is EcPublicKey => !!k && typeof k === "object" && (k as { ec?: boolean }).ec === true;

interface Curve {
  name: string;
  bits: number;
  verify: (sig: Uint8Array, msg: Uint8Array, pub: Uint8Array, opts?: { prehash?: boolean; lowS?: boolean; format?: "der" | "compact" }) => boolean;
}

const CURVES: Record<string, Curve> = {
  "1.2.840.10045.3.1.7": { name: "P-256", bits: 256, verify: p256.verify },
  "1.3.132.0.34": { name: "P-384", bits: 384, verify: p384.verify },
  "1.3.132.0.35": { name: "P-521", bits: 521, verify: p521.verify },
  "1.3.36.3.3.2.8.1.1.7": { name: "brainpoolP256r1", bits: 256, verify: brainpoolP256r1.verify },
  "1.3.36.3.3.2.8.1.1.11": { name: "brainpoolP384r1", bits: 384, verify: brainpoolP384r1.verify },
  "1.3.36.3.3.2.8.1.1.13": { name: "brainpoolP512r1", bits: 512, verify: brainpoolP512r1.verify },
};

export function curveInfo(k: EcPublicKey): { name: string; bits: number } {
  return CURVES[k.curveOid] ?? { name: k.curveOid, bits: 0 };
}

const EC_OID = "1.2.840.10045.2.1";
export const HASH_BY_OID: Record<string, HashName> = {
  "1.3.14.3.2.26": "sha1",
  "2.16.840.1.101.3.4.2.1": "sha256",
  "2.16.840.1.101.3.4.2.2": "sha384",
  "2.16.840.1.101.3.4.2.3": "sha512",
  "1.2.840.113549.2.5": "md5",
  // podpisy z hashem w identyfikatorze algorytmu (ECDSA)
  "1.2.840.10045.4.1": "sha1",
  "1.2.840.10045.4.3.2": "sha256",
  "1.2.840.10045.4.3.3": "sha384",
  "1.2.840.10045.4.3.4": "sha512",
};

export function newMd(alg: HashName): forge.md.MessageDigest {
  return (forge.md[alg] as { create: () => forge.md.MessageDigest }).create();
}

const bin2u8 = (s: string): Uint8Array => {
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255;
  return u;
};

/* ------------------------------------------------------------------ */
/* certyfikaty z kluczem innym niż RSA                                  */
/* ------------------------------------------------------------------ */

const DUMMY_SPKI = pki.publicKeyToAsn1(pki.setRsaPublicKey(new forge.jsbn.BigInteger("123456789123456789", 10), new forge.jsbn.BigInteger("65537", 10)));

function findSpki(cert: forge.asn1.Asn1): forge.asn1.Asn1 | null {
  try {
    const tbs = (cert.value as forge.asn1.Asn1[])[0].value as forge.asn1.Asn1[];
    const i = tbs[0].tagClass === asn1.Class.CONTEXT_SPECIFIC ? 1 : 0;
    return tbs[i + 5] ?? null; // serial, sigAlg, issuer, validity, subject, SPKI
  } catch {
    return null;
  }
}

type FromAsn1 = (obj: forge.asn1.Asn1, computeHash?: boolean) => forge.pki.Certificate;
const original = pki.certificateFromAsn1 as unknown as FromAsn1;

(pki as unknown as { certificateFromAsn1: FromAsn1 }).certificateFromAsn1 = function (obj, computeHash) {
  const spki = findSpki(obj);
  // forge odtwarza certyfikat z pól (a to zmienia bajty np. przy ECDSA) – zapamiętujemy oryginalny DER, z którego liczony jest odcisk
  let rawDer = "";
  try {
    rawDer = asn1.toDer(obj).getBytes();
  } catch {
    rawDer = "";
  }
  const keep = (c: forge.pki.Certificate) => {
    if (rawDer) (c as unknown as { __der?: string }).__der = rawDer;
    return c;
  };
  let algOid = "";
  try {
    algOid = spki ? asn1.derToOid(((spki.value as forge.asn1.Asn1[])[0].value as forge.asn1.Asn1[])[0].value as string) : "";
  } catch {
    algOid = "";
  }
  if (!spki || !algOid || algOid === pki.oids.rsaEncryption) return keep(original(obj, computeHash));
  const saved = spki.value;
  let cert: forge.pki.Certificate;
  spki.value = DUMMY_SPKI.value;
  try {
    cert = original(obj, computeHash);
  } finally {
    spki.value = saved;
  }
  const parts = saved as forge.asn1.Asn1[];
  if (algOid === EC_OID) {
    let curveOid = "";
    try {
      curveOid = asn1.derToOid((parts[0].value as forge.asn1.Asn1[])[1].value as string);
    } catch {
      /* explicit parameters – unsupported */
    }
    const bits = parts[1].value as string;
    (cert as unknown as { publicKey: unknown }).publicKey = { ec: true, curveOid, point: bits.slice(1) } satisfies EcPublicKey;
  } else {
    (cert as unknown as { publicKey: unknown }).publicKey = { unsupported: true, algOid };
  }
  return keep(cert);
};

/** Oryginalny DER certyfikatu (jeśli został wczytany) albo odtworzony przez forge. */
export function derOfCert(cert: forge.pki.Certificate): string {
  return (cert as unknown as { __der?: string }).__der ?? asn1.toDer(pki.certificateToAsn1(cert)).getBytes();
}

/* ------------------------------------------------------------------ */
/* weryfikacja                                                           */
/* ------------------------------------------------------------------ */

function ecVerify(pub: EcPublicKey, digest: string, sigDer: string): boolean {
  const c = CURVES[pub.curveOid];
  if (!c) return false;
  try {
    return c.verify(bin2u8(sigDer), bin2u8(digest), bin2u8(pub.point), { prehash: false, lowS: false, format: "der" });
  } catch {
    return false;
  }
}

function hashOfAlgId(n: forge.asn1.Asn1 | undefined): HashName {
  try {
    return HASH_BY_OID[asn1.derToOid((n!.value as forge.asn1.Asn1[])[0].value as string)] ?? "sha1";
  } catch {
    return "sha1";
  }
}

function pssParams(params?: forge.asn1.Asn1 | null): { hash: HashName; mgfHash: HashName; salt: number } {
  const r = { hash: "sha1" as HashName, mgfHash: "sha1" as HashName, salt: 20 };
  if (!params || !Array.isArray(params.value)) return r;
  for (const ch of params.value as forge.asn1.Asn1[]) {
    if (ch.tagClass !== asn1.Class.CONTEXT_SPECIFIC) continue;
    const inner = (ch.value as forge.asn1.Asn1[])[0];
    if (ch.type === 0) r.hash = hashOfAlgId(inner);
    else if (ch.type === 1) r.mgfHash = hashOfAlgId((inner.value as forge.asn1.Asn1[])[1]);
    else if (ch.type === 2) {
      const v = inner.value as string;
      r.salt = v.length ? forge.util.createBuffer(v).getInt(v.length * 8) : 0;
    }
  }
  return r;
}

export type SigKind = "rsa" | "rsa-pss" | "ecdsa";

/** Rodzaj podpisu wynikający z klucza i algorytmu; null = nieobsługiwany. */
export function sigKindOf(pub: unknown, sigAlgOid: string): SigKind | null {
  if (isEc(pub)) return CURVES[pub.curveOid] ? "ecdsa" : null;
  if (pub && typeof pub === "object" && "n" in pub) {
    if (sigAlgOid === "1.2.840.113549.1.1.10") return "rsa-pss";
    if (sigAlgOid.startsWith("1.2.840.113549.1.1.")) return "rsa";
  }
  return null;
}

/** Sprawdza wartość podpisu. `digestFor(alg)` zwraca skrót (ciąg binarny) podpisywanych danych dla danego algorytmu. */
export function verifySignatureValue(o: { pub: unknown; sigAlgOid: string; sigAlgParams?: forge.asn1.Asn1 | null; hash: HashName; digestFor: (alg: HashName) => string; signature: string }): boolean {
  const kind = sigKindOf(o.pub, o.sigAlgOid);
  try {
    if (kind === "rsa") return (o.pub as forge.pki.rsa.PublicKey).verify(o.digestFor(o.hash), o.signature);
    if (kind === "ecdsa") return ecVerify(o.pub as EcPublicKey, o.digestFor(o.hash), o.signature);
    if (kind === "rsa-pss") {
      const p = pssParams(o.sigAlgParams);
      const scheme = forge.pss.create({ md: newMd(p.hash), mgf: forge.mgf.mgf1.create(newMd(p.mgfHash)), saltLength: p.salt });
      return (o.pub as forge.pki.rsa.PublicKey).verify(o.digestFor(p.hash), o.signature, scheme);
    }
  } catch {
    return false;
  }
  return false;
}

/** Czy `parent` podpisał certyfikat `child` (RSA, ECDSA). */
export function verifyCertSig(parent: forge.pki.Certificate, child: forge.pki.Certificate): boolean {
  try {
    const pk = parent.publicKey as unknown;
    if (isEc(pk)) {
      const hash = HASH_BY_OID[child.signatureOid];
      if (!hash) return false;
      const tbs = child.tbsCertificate ?? (pki as unknown as { getTBSCertificate: (c: forge.pki.Certificate) => forge.asn1.Asn1 }).getTBSCertificate(child);
      const m = newMd(hash);
      m.update(asn1.toDer(tbs).getBytes());
      return ecVerify(pk, m.digest().getBytes(), child.signature);
    }
    if (!pk || typeof pk !== "object" || !("n" in pk)) return false;
    return parent.verify(child);
  } catch {
    return false;
  }
}

/** Opis klucza publicznego certyfikatu. */
export function keyDescription(cert: forge.pki.Certificate): { alg: string; bits: number } {
  const pk = cert.publicKey as unknown;
  if (isEc(pk)) {
    const c = curveInfo(pk);
    return { alg: `ECDSA ${c.name}`, bits: c.bits };
  }
  if (pk && typeof pk === "object" && "n" in pk) return { alg: "RSA", bits: (pk as forge.pki.rsa.PublicKey).n.bitLength() };
  return { alg: "inny", bits: 0 };
}

export const SIG_OID_NAMES: Record<string, string> = {
  "1.2.840.10045.4.1": "SHA-1 z ECDSA",
  "1.2.840.10045.4.3.2": "SHA-256 z ECDSA",
  "1.2.840.10045.4.3.3": "SHA-384 z ECDSA",
  "1.2.840.10045.4.3.4": "SHA-512 z ECDSA",
  "1.2.840.113549.1.1.10": "RSA-PSS",
};
