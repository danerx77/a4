/**
 * Rozpoznawanie rodzaju i dostawcy podpisu (informacyjnie – NIE wpływa na zaufanie):
 *  - dostawca po nazwach w certyfikacie i łańcuchu (Podpis zaufany, podpis osobisty / e-dowód, Szafir, Certum, Sigillum, EuroCert, Adobe …),
 *  - podpis / pieczęć kwalifikowana (rozszerzenie QCStatements, eIDAS),
 *  - poziom PAdES (B-B, B-T, B-LT, B-LTA) i LTV.
 */
import forge from "node-forge";

const PROVIDERS: [RegExp, string][] = [
  [/podpis zaufany|profil zaufany|epuap|ministerstwo cyfryzacji|minister w[łl]a[śs]ciwy do spraw informatyzacji|centralny o[śs]rodek informatyki|gov\.pl/i, "Podpis zaufany (Profil Zaufany, gov.pl)"],
  [/e-?dow[óo]d|podpis osobisty|dow[óo]d osobisty|mobywatel/i, "Podpis osobisty (e-dowód / mObywatel)"],
  [/szafir|krajowa izba rozliczeniowa|\bKIR\b/i, "Szafir (Krajowa Izba Rozliczeniowa)"],
  [/certum|asseco data systems|unizeto|simplysign/i, "Certum / SimplySign (Asseco Data Systems)"],
  [/sigillum|pwpw|polska wytw[óo]rnia papier/i, "Sigillum (PWPW)"],
  [/eurocert/i, "EuroCert"],
  [/cencert|enigma systemy|safe technologies/i, "CenCert (Enigma / Safe Technologies)"],
  [/mobicert/i, "MobiCert"],
  [/autenti/i, "Autenti"],
  [/narodowe centrum certyfikacji|nccert|centrast/i, "Narodowe Centrum Certyfikacji (NCCert)"],
  [/poczta polska/i, "Poczta Polska (QERDS)"],
  [/adobe root ca|adobe trust services|adobe systems|adobe sign|adobe product services/i, "Adobe (Adobe Sign / Adobe Trust Services)"],
  [/docusign/i, "DocuSign"],
  [/globalsign/i, "GlobalSign"],
  [/digicert/i, "DigiCert"],
  [/entrust/i, "Entrust"],
  [/sectigo|comodo/i, "Sectigo / Comodo"],
  [/quovadis/i, "QuoVadis"],
  [/swisssign/i, "SwissSign"],
  [/infocert/i, "InfoCert"],
  [/namirial/i, "Namirial"],
  [/d-trust|bundesdruckerei/i, "D-Trust (Bundesdruckerei)"],
  [/dokobit|evrotrust|signicat|validated id|lleida/i, "Dokobit / Evrotrust / Signicat (podpis w chmurze)"],
  [/fnmt|f[áa]brica nacional de moneda/i, "FNMT (Hiszpania)"],
];

export function detectProvider(texts: string[]): string | undefined {
  const all = texts.join(" | ");
  for (const [re, name] of PROVIDERS) if (re.test(all)) return name;
  return undefined;
}

const OID_QC_COMPLIANCE = "\x06\x06\x04\x00\x8e\x46\x01\x01";
const OID_QC_TYPE = "\x06\x06\x04\x00\x8e\x46\x01\x06";

export interface QcInfo {
  qualified: boolean;
  type?: "podpis" | "pieczęć" | "uwierzytelnianie WWW";
}

/** Czy certyfikat jest kwalifikowany (eIDAS, rozszerzenie QCStatements) i czy to podpis czy pieczęć. */
export function qcInfo(cert: forge.pki.Certificate): QcInfo {
  const ext = (cert.extensions as { id?: string; value?: string }[]).find((e) => e.id === "1.3.6.1.5.5.7.1.3");
  const v = ext?.value;
  if (typeof v !== "string") return { qualified: false };
  const qualified = v.includes(OID_QC_COMPLIANCE);
  let type: QcInfo["type"];
  const at = v.indexOf(OID_QC_TYPE);
  if (at >= 0) {
    const rest = v.slice(at, at + 40);
    if (rest.includes("\x06\x07\x04\x00\x8e\x46\x01\x06\x01")) type = "podpis";
    else if (rest.includes("\x06\x07\x04\x00\x8e\x46\x01\x06\x02")) type = "pieczęć";
    else if (rest.includes("\x06\x07\x04\x00\x8e\x46\x01\x06\x03")) type = "uwierzytelnianie WWW";
  }
  return { qualified, type };
}

/** Nazwa rodzaju: „Podpis kwalifikowany”, „Pieczęć kwalifikowana”, „Podpis zaawansowany” … */
export function certKindLabel(q: QcInfo, provider?: string): string {
  if (q.type === "pieczęć") return q.qualified ? "Kwalifikowana pieczęć elektroniczna (eIDAS)" : "Pieczęć elektroniczna (zaawansowana)";
  if (q.qualified) return "Kwalifikowany podpis elektroniczny (eIDAS)";
  if (provider && /podpis zaufany/i.test(provider)) return "Podpis zaufany";
  if (provider && /osobisty/i.test(provider)) return "Podpis osobisty";
  return "Podpis zaawansowany (certyfikat)";
}
