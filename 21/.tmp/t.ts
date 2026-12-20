import { PDFDocument } from "pdf-lib";
import { createSelfSigned, signPdf, scanSignatures } from "/app/src/lib/signing";
(async () => {
  const d = await PDFDocument.create(); d.addPage([300, 300]);
  const base = await d.save();
  const { identity } = createSelfSigned({ name: "Jan Test", org: "X", email: "a@b.pl", country: "PL", years: 2, password: "x" } as never);
  for (const o of [{}, { pades: true }, { pades: true, certify: 2 as const }]) {
    const out = await signPdf(base, identity, o);
    const r = scanSignatures(out);
    console.log(JSON.stringify(o), r.map((x) => [x.integrity, x.integrityNote, x.formatLabel, x.certifying, x.padesLevel, x.status]));
  }
})().catch((e) => { console.error("ERR", e); process.exit(1); });
