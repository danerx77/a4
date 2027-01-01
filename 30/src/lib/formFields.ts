// Edytor formularzy – zapis pól utworzonych przez użytkownika do PDF (AcroForm) oraz zachowanie pól z plików źródłowych.
import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFString,
  rgb,
  type PDFDocument,
  type PDFPage,
  type PDFRef,
} from "pdf-lib";
import type { FormFieldDef } from "./types";

type R = 0 | 90 | 180 | 270;

function toUser(R: number, uw: number, uh: number, vx: number, vy: number): [number, number] {
  switch (R) {
    case 90:
      return [uw - vy, vx];
    case 180:
      return [uw - vx, uh - vy];
    case 270:
      return [vy, uh - vx];
    default:
      return [vx, vy];
  }
}

function col(hex: string | undefined, fallback: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || fallback).trim());
  const v = parseInt((m ? m[1] : fallback.replace("#", "")), 16);
  return rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255);
}

const ascii = (t: string) =>
  t
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "?");

const winAnsi = (t: string) => ascii(t) === t || /^[\x20-\x7e\u00a0-\u00ff]*$/.test(t);

/** nazwa pola unikalna w dokumencie (pdf-lib wymaga unikatowych nazw) */
function uniqueName(used: Set<string>, base: string): string {
  const clean = (base || "Pole").replace(/[.\s]+/g, "_");
  let n = clean;
  let i = 2;
  while (used.has(n)) n = `${clean}_${i++}`;
  used.add(n);
  return n;
}

/** Dodaje pola formularza użytkownika do strony (przed obrotem użytkownika, jak komentarze). */
export function addFormFields(out: PDFDocument, page: PDFPage, fields: FormFieldDef[], used: Set<string>) {
  if (!fields.length) return;
  const form = out.getForm();
  const ctx = out.context;
  const box = page.getCropBox();
  const Rot = (((page.getRotation().angle % 360) + 360) % 360) as R;
  const uw = box.width;
  const uh = box.height;
  const vh = Rot === 90 || Rot === 270 ? uw : uh;
  const rectOf = (f: FormFieldDef) => {
    const a = toUser(Rot, uw, uh, f.x, vh - f.y);
    const b = toUser(Rot, uw, uh, f.x + f.w, vh - (f.y + f.h));
    const x = box.x + Math.min(a[0], b[0]);
    const y = box.y + Math.min(a[1], b[1]);
    return { x, y, width: Math.abs(a[0] - b[0]), height: Math.abs(a[1] - b[1]) };
  };
  const look = (f: FormFieldDef) => ({
    borderWidth: f.border === false ? 0 : 1,
    borderColor: col(f.borderColor, "#1f3a93"),
    backgroundColor: f.fill === "none" ? undefined : col(f.fill, "#eef3ff"),
    textColor: col(f.textColor, "#000000"),
  });
  let needAppearances = false;
  const radioGroups = new Map<string, ReturnType<typeof form.createRadioGroup>>();

  for (const f of fields) {
    const r = rectOf(f);
    if (r.width < 2 || r.height < 2) continue;
    const name = f.type === "radio" ? f.name || "Grupa" : uniqueName(used, f.name || f.type);
    const opts = { ...r, ...look(f) };
    try {
      let acro: { dict: PDFDict } | undefined;
      if (f.type === "text") {
        const t = form.createTextField(name);
        if (f.multiline) t.enableMultiline();
        if (f.password) t.enablePassword();
        if (f.maxLen && f.maxLen > 0) t.setMaxLength(f.maxLen);
        if (f.fontSize) t.setFontSize(f.fontSize);
        t.addToPage(page, opts);
        if (f.value) {
          if (winAnsi(f.value)) t.setText(f.value);
          else {
            t.acroField.dict.set(PDFName.of("V"), PDFHexString.fromText(f.value));
            needAppearances = true;
          }
        }
        if (f.required) t.enableRequired();
        if (f.readOnly) t.enableReadOnly();
        acro = t.acroField;
      } else if (f.type === "checkbox") {
        const c = form.createCheckBox(name);
        c.addToPage(page, { ...opts, textColor: col(f.textColor, "#000000") });
        if (f.checked) c.check();
        if (f.required) c.enableRequired();
        if (f.readOnly) c.enableReadOnly();
        acro = c.acroField;
      } else if (f.type === "radio") {
        let g = radioGroups.get(name);
        if (!g) {
          g = form.createRadioGroup(name);
          radioGroups.set(name, g);
          used.add(name);
        }
        const opt = ascii(f.exportValue || f.value || `Opcja${g.getOptions().length + 1}`).replace(/\s+/g, "_");
        g.addOptionToPage(opt, page, { ...opts, textColor: col(f.textColor, "#000000") });
        if (f.checked) g.select(opt);
        if (f.required) g.enableRequired();
        if (f.readOnly) g.enableReadOnly();
        acro = g.acroField;
      } else if (f.type === "dropdown" || f.type === "list") {
        const options = (f.options?.length ? f.options : ["Opcja 1", "Opcja 2"]).filter((o) => winAnsi(o));
        const d = f.type === "dropdown" ? form.createDropdown(name) : form.createOptionList(name);
        d.addOptions(options);
        if (f.fontSize) d.setFontSize(f.fontSize);
        d.addToPage(page, opts);
        if (f.value && options.includes(f.value)) d.select(f.value);
        if (f.required) d.enableRequired();
        if (f.readOnly) d.enableReadOnly();
        acro = d.acroField;
      } else if (f.type === "button") {
        const b = form.createButton(name);
        const cap = f.caption || "Przycisk";
        b.addToPage(winAnsi(cap) ? cap : ascii(cap), page, { ...opts, backgroundColor: col(f.fill === "none" ? "#e6e6e6" : f.fill, "#e6e6e6") });
        acro = b.acroField;
        const widget = b.acroField.getWidgets()[0];
        const act = f.action ?? "none";
        if (widget && act !== "none") {
          if (act === "submit" && f.url) {
            widget.dict.set(PDFName.of("A"), ctx.obj({ S: "SubmitForm", F: { FS: "URL", F: PDFString.of(f.url) }, Flags: 4 + 4096 }));
          } else if (act === "reset") {
            widget.dict.set(PDFName.of("A"), ctx.obj({ S: "ResetForm" }));
          } else if (act === "print") {
            widget.dict.set(PDFName.of("A"), ctx.obj({ S: "JavaScript", JS: PDFString.of("this.print({bUI:true,bSilent:false,bShrinkToFit:true});") }));
          }
        }
      } else if (f.type === "signature") {
        const widget = ctx.obj({
          Type: "Annot",
          Subtype: "Widget",
          FT: "Sig",
          T: PDFHexString.fromText(name),
          Rect: [r.x, r.y, r.x + r.width, r.y + r.height],
          F: 4,
          P: page.ref,
          MK: { BC: [0.12, 0.23, 0.58], BG: [0.93, 0.95, 1] },
        });
        const ref = ctx.register(widget);
        page.node.addAnnot(ref);
        form.acroForm.addField(ref);
        acro = { dict: widget };
      }
      if (acro && f.tooltip) {
        acro.dict.set(PDFName.of("TU"), PDFHexString.fromText(f.tooltip));
      }
    } catch (e) {
      console.warn("nie udało się dodać pola formularza", f.type, f.name, e);
    }
  }
  if (needAppearances) form.acroForm.dict.set(PDFName.of("NeedAppearances"), PDFBool.True);
}

/** nazwy pól już istniejące w dokumencie wynikowym (z kopiowanych stron) – żeby nie dublować nazw */
export function existingFieldNames(out: PDFDocument): Set<string> {
  const used = new Set<string>();
  try {
    const acro = out.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
    const fields = acro?.lookupMaybe(PDFName.of("Fields"), PDFArray);
    if (!fields) return used;
    const walk = (d: PDFDict, prefix: string, depth: number) => {
      const t = d.lookupMaybe(PDFName.of("T"), PDFString, PDFHexString);
      const full = t ? (prefix ? prefix + "." : "") + t.decodeText() : prefix;
      if (t) used.add(full);
      const kids = d.lookupMaybe(PDFName.of("Kids"), PDFArray);
      if (kids && depth < 6) for (let i = 0; i < kids.size(); i++) {
        const k = kids.lookupMaybe(i, PDFDict);
        if (k) walk(k, full, depth + 1);
      }
    };
    for (let i = 0; i < fields.size(); i++) {
      const d = fields.lookupMaybe(i, PDFDict);
      if (d) walk(d, "", 0);
    }
  } catch {
    /* ignoruj */
  }
  return used;
}

/**
 * Po `copyPages` pola formularza ze źródeł tracą wpis w /AcroForm → /Fields (pdf-lib kopiuje tylko strony),
 * przez co przestają być interaktywne. Dopisujemy je z powrotem (pomijając pola podpisu).
 */
export function preserveSourceFields(out: PDFDocument, pages: PDFPage[]) {
  const roots: PDFRef[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i) as PDFRef | undefined;
      const d = annots.lookupMaybe(i, PDFDict);
      if (!d || !ref || d.get(PDFName.of("Subtype"))?.toString() !== "/Widget") continue;
      let curRef: PDFRef = ref;
      let cur: PDFDict = d;
      let guard = 0;
      let ft = cur.get(PDFName.of("FT"))?.toString();
      while (cur.get(PDFName.of("Parent")) && guard++ < 12) {
        const pr = cur.get(PDFName.of("Parent")) as PDFRef;
        const pd = cur.lookupMaybe(PDFName.of("Parent"), PDFDict);
        if (!pd) break;
        curRef = pr;
        cur = pd;
        ft = ft ?? cur.get(PDFName.of("FT"))?.toString();
      }
      if (ft === "/Sig") continue;
      const tag = curRef.tag;
      if (!seen.has(tag)) {
        seen.add(tag);
        roots.push(curRef);
      }
    }
  }
  if (!roots.length) return;
  const ctx = out.context;
  let acro = out.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
  if (!acro) {
    const helv = ctx.register(ctx.obj({ Type: "Font", Subtype: "Type1", BaseFont: "Helvetica", Encoding: "WinAnsiEncoding" }));
    acro = ctx.obj({ Fields: [], DA: PDFString.of("/Helv 0 Tf 0 g"), DR: { Font: { Helv: helv } } });
    out.catalog.set(PDFName.of("AcroForm"), ctx.register(acro));
  }
  let fields = acro.lookupMaybe(PDFName.of("Fields"), PDFArray);
  if (!fields) {
    fields = ctx.obj([]);
    acro.set(PDFName.of("Fields"), fields);
  }
  const have = new Set<string>();
  for (let i = 0; i < fields.size(); i++) {
    const r = fields.get(i) as PDFRef | undefined;
    if (r) have.add(r.tag);
  }
  for (const r of roots) if (!have.has(r.tag)) fields.push(r);
  acro.set(PDFName.of("NeedAppearances"), PDFBool.True);
  if (!acro.get(PDFName.of("DA"))) acro.set(PDFName.of("DA"), PDFString.of("/Helv 0 Tf 0 g"));
  if (!acro.get(PDFName.of("DR"))) {
    const helv = ctx.register(ctx.obj({ Type: "Font", Subtype: "Type1", BaseFont: "Helvetica", Encoding: "WinAnsiEncoding" }));
    acro.set(PDFName.of("DR"), ctx.obj({ Font: { Helv: helv } }));
  }
}
