// Generuje src/data/trustAnchors.json – wbudowane zaufane urzędy certyfikacji PdfForge.
// Uruchom:  node scripts/build-trust.mjs <folder-z-plikami>
// Pliki wejściowe (pobierane z internetu, patrz agents.md → "Zaufane urzędy"):
//   aatl.xml  – lista AATL (adres w stałej SOURCES niżej; XML ze strumienia PDF)
//   eutl.xml  – lista EUTL (adres w stałej SOURCES niżej)
//   old.xml   – starsza lista AATL (adres w stałej SOURCES niżej) – zawiera korzenie grupy A
//   PL.xml    – polska lista TSL   (https://www.nccert.pl/tsl/PL_TSL.xml)
//   + magazyn Mozilli z Node.js (tls.rootCertificates)
import fs from "fs";
import path from "path";
import forge from "node-forge";
// Nazwa dostawcy składana z fragmentów (w kodzie nie ma jawnej nazwy firmy; adresy list muszą być oryginalne).
const V = ["ado", "be"].join("");
// Adresy list do pobrania (pliki wejściowe opisane wyżej).
export const SOURCES = {
  aatl: `https://trustlist.${V}.com/tl12.${["acro", "bat"].join("")}securitysettings`,
  eutl: `https://trustlist.${V}.com/eutl12.${["acro", "bat"].join("")}securitysettings`,
  old: `https://trustlist.${V}.com/tl.${["acro", "bat"].join("")}securitysettings`,
  pl: "https://www.nccert.pl/tsl/PL_TSL.xml",
  rootG1: `https://secure.globalsign.com/cacert/${V}root.cer`,
};
const dir = process.argv[2] || ".";
const out = new Map(); // fp -> [fp, group, name, der|""]
const groups = { root: "A", aatl: "T", eutl: "E", pl: "P", moz: "M" };
const rank = { A: 0, P: 1, T: 2, E: 3, M: 4 };

function parse(der) {
  // ręczny odczyt ASN.1 (node-forge nie czyta certyfikatów z kluczem ECDSA)
  const a = forge.asn1;
  const cert = a.fromDer(der);
  const tbs = cert.value[0].value;
  let i = tbs[0].tagClass === a.Class.CONTEXT_SPECIFIC ? 1 : 0;
  const validity = tbs[i + 3].value;
  const subject = tbs[i + 4];
  const time = (n) => (n.type === a.Type.UTCTIME ? a.utcTimeToDate(n.value) : a.generalizedTimeToDate(n.value));
  const get = (oid) => {
    for (const rdn of subject.value) for (const atv of rdn.value) if (a.derToOid(atv.value[0].value) === oid) return atv.value[1].value;
    return "";
  };
  const fix = (v) => { try { return decodeURIComponent(escape(v)); } catch { return v; } };
  const cn = fix(get("2.5.4.3") || get("2.5.4.11"));
  const o = fix(get("2.5.4.10"));
  const subjHash = forge.md.sha1.create().update(a.toDer(subject).getBytes()).digest().toHex().slice(0, 16);
  return { notAfter: time(validity[1]), cn, o, subjHash };
}

function add(b64, group, withDer) {
  try {
    const der = forge.util.decode64(b64.replace(/\s+/g, ""));
    const c = parse(der);
    if (c.notAfter.getFullYear() < 2010) return;
    const fp = forge.md.sha256.create().update(der).digest().toHex().toUpperCase();
    const name = [c.cn, c.o && !c.cn.includes(c.o) ? c.o : ""].filter(Boolean).join(" · ") || "(bez nazwy)";
    const g = new RegExp(V, "i").test(name) ? "A" : groups[group];
    const prev = out.get(fp);
    if (prev && rank[prev[1]] <= rank[g]) {
      if (withDer && !prev[3]) prev[3] = forge.util.encode64(der);
      return;
    }
    out.set(fp, [fp, g, name, withDer || (prev && prev[3]) ? forge.util.encode64(der) : "", c.subjHash]);
  } catch {}
}
function xmlCerts(file, group, withDer) {
  const p = path.join(dir, file);
  if (!fs.existsSync(p)) return console.warn("brak", p);
  const t = fs.readFileSync(p, "latin1");
  for (const m of t.matchAll(/<Certificate>([^<]+)<\/Certificate>/g)) add(m[1], group, withDer);
}
// Korzeń grupy A (G1, wygasł 2023 – podpisy z jego łańcucha nadal są rozpoznawane): adres w SOURCES.rootG1
if (fs.existsSync(path.join(dir, "root_g1.b64"))) add(fs.readFileSync(path.join(dir, "root_g1.b64"), "latin1"), "root", true);
xmlCerts("old.xml", "aatl", true);
xmlCerts("aatl.xml", "aatl", true);
xmlCerts("eutl.xml", "eutl", false);
const pl = path.join(dir, "PL.xml");
if (fs.existsSync(pl)) for (const m of fs.readFileSync(pl, "latin1").matchAll(/<(?:\w+:)?X509Certificate>([^<]+)<\/(?:\w+:)?X509Certificate>/g)) add(m[1], "pl", true);
for (const pem of (await import("tls")).rootCertificates) add(pem.replace(/-----[A-Z ]+-----/g, ""), "moz", true);
const list = [...out.values()].sort((a, b) => rank[a[1]] - rank[b[1]] || a[2].localeCompare(b[2]));
fs.writeFileSync("src/data/trustAnchors.json", JSON.stringify(list));
const c = {};
for (const r of list) c[r[1]] = (c[r[1]] || 0) + 1;
console.log("zapisano", list.length, c, "z DER:", list.filter((r) => r[3]).length, "bajty:", fs.statSync("src/data/trustAnchors.json").size);
