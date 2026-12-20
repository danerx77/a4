/**
 * Wbudowane zaufane urzędy certyfikacji (jak „Zaufane certyfikaty” w Adobe Acrobat):
 *  A – Adobe Root CA / Adobe Root CA G2 / Adobe Trust Services,
 *  T – lista Adobe AATL (Adobe Approved Trust List: GlobalSign, DigiCert, Entrust, Certum, QuoVadis, Sectigo…),
 *  E – lista Adobe EUTL (kwalifikowani dostawcy usług zaufania Unii Europejskiej, eIDAS),
 *  P – polska lista zaufania TSL (NCCert / NBP: Certum – Asseco Data Systems, Szafir – KIR, Sigillum – PWPW, EuroCert, CenCert, MobiCert, Autenti…),
 *  M – magazyn korzeni Mozilli.
 * Dane (`src/data/trustAnchors.json`) generuje `scripts/build-trust.mjs`. Wiersz: [odcisk SHA-256, grupa, nazwa, DER base64 (lub ""), skrót nazwy podmiotu].
 * Zaufanie dotyczy WYŁĄCZNIE certyfikatów o zgodnym odcisku – sama nazwa w certyfikacie nigdy nie wystarcza.
 */
import forge from "node-forge";
import "./sigCrypto";
import raw from "../data/trustAnchors.json";

type Row = [string, string, string, string, string];
const ROWS = raw as unknown as Row[];

export const GROUP_LABEL: Record<string, string> = {
  A: "Adobe Root CA / Adobe Trust Services",
  T: "Adobe Approved Trust List (AATL)",
  E: "Lista zaufania UE (EUTL) – kwalifikowani dostawcy eIDAS",
  P: "Polska lista zaufania (TSL – NCCert / NBP)",
  M: "Magazyn zaufanych korzeni (Mozilla)",
};

export interface Anchor {
  fp: string;
  group: string;
  label: string;
  name: string;
}

const byFp = new Map<string, Row>();
const bySubject = new Map<string, Row[]>();
for (const r of ROWS) {
  byFp.set(r[0], r);
  if (r[3]) {
    const l = bySubject.get(r[4]);
    if (l) l.push(r);
    else bySubject.set(r[4], [r]);
  }
}

export const ANCHOR_COUNT = ROWS.length;
export const ANCHOR_GROUPS: { id: string; label: string; count: number }[] = Object.keys(GROUP_LABEL).map((id) => ({ id, label: GROUP_LABEL[id], count: ROWS.filter((r) => r[1] === id).length }));

export function anchorOf(fp: string): Anchor | undefined {
  const r = byFp.get(fp.toUpperCase());
  return r ? { fp: r[0], group: r[1], label: GROUP_LABEL[r[1]] ?? r[1], name: r[2] } : undefined;
}

/** Lista do pokazania w oknie „Zaufane certyfikaty”. */
export function listAnchors(): Anchor[] {
  return ROWS.map((r) => ({ fp: r[0], group: r[1], label: GROUP_LABEL[r[1]] ?? r[1], name: r[2] }));
}

/* ---- ustawienie: używaj wbudowanej listy ---- */
const KEY = "pdfcraft.builtinTrust";
const listeners = new Set<() => void>();
let enabled: boolean | null = null;

export function builtinEnabled(): boolean {
  if (enabled === null) {
    try {
      enabled = localStorage.getItem(KEY) !== "0";
    } catch {
      enabled = true;
    }
  }
  return enabled;
}
export function setBuiltinEnabled(v: boolean) {
  enabled = v;
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    /* ignore */
  }
  listeners.forEach((cb) => cb());
}
export function onBuiltinChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/* ---- uzupełnianie łańcucha: certyfikaty wystawców znane programowi ---- */
const parsed = new Map<string, forge.pki.Certificate>();

export function anchorIssuers(cert: forge.pki.Certificate): forge.pki.Certificate[] {
  if (!builtinEnabled()) return [];
  let hash = "";
  try {
    hash = forge.md.sha1.create().update(forge.asn1.toDer(forge.pki.distinguishedNameToAsn1(cert.issuer)).getBytes()).digest().toHex().slice(0, 16);
  } catch {
    return [];
  }
  const rows = bySubject.get(hash);
  if (!rows) return [];
  const out: forge.pki.Certificate[] = [];
  for (const r of rows) {
    let c = parsed.get(r[0]);
    if (!c) {
      try {
        c = forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.decode64(r[3])));
        parsed.set(r[0], c);
      } catch {
        continue;
      }
    }
    out.push(c);
  }
  return out;
}
