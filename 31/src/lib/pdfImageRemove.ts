/* Usuwanie wybranych obrazów z TREŚCI strony PDF (pdf-lib): przechodzimy strumień rysowania, śledzimy macierz
 * (q / Q / cm) i wycinamy te wywołania `Do` / obrazy wbudowane `BI…EI`, których prostokąt pasuje do wskazanego.
 * Tekst i grafika zostają bez zmian. Obrazy wewnątrz Form XObject są usuwane w KOPII formularza. */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFPage, PDFRawStream, PDFStream, decodePDFRawStream } from "pdf-lib";

/** prostokąt obrazu w domyślnym układzie PDF: [x0, y0, x1, y1] */
export type PdfRect = [number, number, number, number];

type Mx = [number, number, number, number, number, number];
const mul = (m: Mx, n: Mx): Mx => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];

function rectOf(m: Mx): PdfRect {
  const xs = [m[4], m[0] + m[4], m[2] + m[4], m[0] + m[2] + m[4]];
  const ys = [m[5], m[1] + m[5], m[3] + m[5], m[1] + m[3] + m[5]];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const matches = (a: PdfRect, b: PdfRect) => a.every((v, i) => Math.abs(v - b[i]) < 1.5);

interface Token {
  v: string;
  from: number;
  to: number;
}

const WS = /[\x00\t\n\f\r ]/;
const DELIM = /[\x00\t\n\f\r ()<>[\]{}/%]/;

/** znajduje zakresy do wycięcia w strumieniu; `onDo` decyduje o nazwanych obiektach */
function cutRanges(code: string, start: Mx, targets: PdfRect[], onDo: (name: string, ctm: Mx, from: number, to: number) => void, cut: [number, number][]) {
  let ctm = start;
  const stack: Mx[] = [];
  let args: Token[] = [];
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    if (WS.test(ch)) {
      i++;
      continue;
    }
    if (ch === "%") {
      while (i < n && code[i] !== "\n" && code[i] !== "\r") i++;
      continue;
    }
    const from = i;
    if (ch === "(") {
      let depth = 1;
      i++;
      while (i < n && depth) {
        if (code[i] === "\\") i++;
        else if (code[i] === "(") depth++;
        else if (code[i] === ")") depth--;
        i++;
      }
      args.push({ v: "(", from, to: i });
      continue;
    }
    if (ch === "<" && code[i + 1] !== "<") {
      while (i < n && code[i] !== ">") i++;
      i++;
      args.push({ v: "<", from, to: i });
      continue;
    }
    if (ch === "<" || ch === ">") {
      i += 2;
      continue;
    }
    if (ch === "[" || ch === "]" || ch === "{" || ch === "}") {
      i++;
      continue;
    }
    i++;
    while (i < n && !DELIM.test(code[i])) i++;
    const v = code.slice(from, i);
    if (ch === "/" || /^[+\-.\d]/.test(v)) {
      args.push({ v, from, to: i });
      continue;
    }
    if (v === "q") stack.push(ctm);
    else if (v === "Q") ctm = stack.pop() ?? ctm;
    else if (v === "cm" && args.length >= 6) ctm = mul(args.slice(-6).map((a) => Number(a.v)) as Mx, ctm);
    else if (v === "Do" && args.length) {
      const name = args[args.length - 1];
      onDo(name.v.slice(1), ctm, name.from, i);
    } else if (v === "BI") {
      // obraz wbudowany: dane binarne do „EI” otoczonego białymi znakami
      const id = code.indexOf("ID", i);
      const end = /[\x00\t\n\f\r ]EI(?=[\x00\t\n\f\r ]|$)/g;
      end.lastIndex = id < 0 ? i : id + 2;
      const m = end.exec(code);
      const to = m ? m.index + 3 : n;
      const r = rectOf(ctm);
      if (targets.some((t) => matches(r, t))) cut.push([from, to]);
      i = to;
    }
    args = [];
  }
}

const latin1 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return s;
};
const bytesOf = (s: string) => {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
};

function decode(s: PDFStream): string {
  if (s instanceof PDFRawStream) return latin1(decodePDFRawStream(s).decode());
  return latin1((s as unknown as { getUnencodedContents?: () => Uint8Array; getContents(): Uint8Array }).getUnencodedContents?.() ?? s.getContents());
}

/** zwraca nowy kod strumienia albo null, gdy nic nie wycięto */
function process_(doc: PDFDocument, code: string, resources: PDFDict | undefined, ctm: Mx, targets: PdfRect[], depth: number): string | null {
  const cut: [number, number][] = [];
  const renames: { from: number; to: number; name: string }[] = [];
  const xobjects = resources?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  cutRanges(
    code,
    ctm,
    targets,
    (name, m, from, to) => {
      const obj = xobjects?.lookup(PDFName.of(name));
      if (!(obj instanceof PDFStream)) return;
      const sub = obj.dict.get(PDFName.of("Subtype"))?.toString();
      if (sub === "/Image") {
        const r = rectOf(m);
        if (targets.some((t) => matches(r, t))) cut.push([from, to]);
      } else if (sub === "/Form" && depth < 4) {
        const mm = obj.dict.lookupMaybe(PDFName.of("Matrix"), PDFArray);
        const inner = mm ? mul(mm.asArray().map((v) => (v instanceof PDFNumber ? v.asNumber() : 0)) as Mx, m) : m;
        const res = obj.dict.lookupMaybe(PDFName.of("Resources"), PDFDict) ?? resources;
        const next = process_(doc, decode(obj), res, inner, targets, depth + 1);
        if (next === null) return;
        const dict: Record<string, unknown> = {};
        for (const [k, v] of obj.dict.entries()) if (!["/Length", "/Filter", "/DecodeParms"].includes(k.toString())) dict[k.decodeText()] = v;
        const ref = doc.context.register(doc.context.flateStream(bytesOf(next), dict as never));
        const copyName = `${name}pf${doc.context.largestObjectNumber}`;
        xobjects!.set(PDFName.of(copyName), ref);
        renames.push({ from, to, name: copyName });
      }
    },
    cut,
  );
  if (!cut.length && !renames.length) return null;
  let out = "";
  let at = 0;
  const edits = [...cut.map(([from, to]) => ({ from, to, text: " " })), ...renames.map((r) => ({ from: r.from, to: r.to, text: `/${r.name} Do` }))].sort((a, b) => a.from - b.from);
  for (const e of edits) {
    out += code.slice(at, e.from) + e.text;
    at = e.to;
  }
  return out + code.slice(at);
}

export function removePageImages(doc: PDFDocument, page: PDFPage, targets: PdfRect[]) {
  if (!targets.length) return;
  const contents = page.node.Contents();
  if (!contents) return;
  const streams = contents instanceof PDFArray ? contents.asArray().map((_, i) => contents.lookup(i)) : [contents];
  const code = streams.map((s) => (s instanceof PDFStream ? decode(s) : "")).join("\n");
  // zasoby bywają współdzielone między stronami – nowe nazwy formularzy są unikalne, więc dopisanie nie szkodzi
  const next = process_(doc, code, page.node.Resources(), [1, 0, 0, 1, 0, 0], targets, 0);
  if (next === null) return;
  page.node.set(PDFName.of("Contents"), doc.context.register(doc.context.flateStream(bytesOf(next))));
}
