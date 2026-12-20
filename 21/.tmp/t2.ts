import { PDFDocument } from "pdf-lib";
import { createSelfSigned, signPdf, scanSignatures } from "../src/lib/signing";
import { addDocumentTimestamp } from "../src/lib/timestamp";
(async () => {
  const d = await PDFDocument.create(); d.addPage([300, 300]);
  const base = await d.save();
  const { identity } = createSelfSigned({ name: "Jan Test", org: "X", email: "a@b.pl", country: "PL", years: 2, password: "x" } as never);
  const out = await signPdf(base, identity, { pades: true, timestampUrl: process.env.TSA });
  const ts = await addDocumentTimestamp(out, process.env.TSA!);
  const r = scanSignatures(ts.bytes);
  console.log(ts.time, r.map((x) => [x.integrity, x.formatLabel, x.timestamp, x.laterRevisions, x.padesLevel, x.tsTime, x.integrityNote]));
  const re = await PDFDocument.load(ts.bytes); console.log("reload ok", re.getPageCount());
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
