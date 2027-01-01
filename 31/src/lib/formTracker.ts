// Rozpowszechnianie i śledzenie formularzy (lokalnie, bez serwera): rejestr rozesłanych formularzy w pamięci przeglądarki / programu,
// identyfikator formularza zapisany w pliku PDF (Info → PdfForgeFormId) i odczyt odpowiedzi z wypełnionych kopii.
import { PDFBool, PDFCheckBox, PDFDict, PDFDocument, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFString, PDFTextField } from "pdf-lib";

function infoDict(pdf: PDFDocument): PDFDict {
  const ctx = pdf.context;
  const ref = ctx.trailerInfo.Info;
  let d = ref ? ctx.lookupMaybe(ref, PDFDict) : undefined;
  if (!d) {
    d = ctx.obj({});
    ctx.trailerInfo.Info = ctx.register(d);
  }
  return d;
}

export interface Recipient {
  email: string;
  sentAt?: number;
  repliedAt?: number;
}

export interface FormResponse {
  file: string;
  receivedAt: number;
  values: Record<string, string>;
}

export interface TrackedForm {
  id: string;
  title: string;
  fileName: string;
  createdAt: number;
  returnTo: string;
  method: "mailto" | "url" | "manual";
  recipients: Recipient[];
  fieldNames: string[];
  responses: FormResponse[];
  note?: string;
}

const KEY = "pdfforge.forms.v1";
const subs = new Set<() => void>();

export function loadForms(): TrackedForm[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? (v as TrackedForm[]) : [];
  } catch {
    return [];
  }
}

export function saveForms(list: TrackedForm[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* brak miejsca */
  }
  subs.forEach((f) => f());
}

export function subscribeForms(cb: () => void): () => void {
  subs.add(cb);
  return () => subs.delete(cb);
}

export function upsertForm(f: TrackedForm) {
  const list = loadForms().filter((x) => x.id !== f.id);
  saveForms([f, ...list]);
}

export function removeForm(id: string) {
  saveForms(loadForms().filter((f) => f.id !== id));
}

export const newFormId = () => `PF-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

/** nazwy pól formularza w pliku PDF */
export async function readFieldNames(bytes: Uint8Array): Promise<string[]> {
  try {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    return pdf.getForm().getFields().filter((f) => f.constructor.name !== "PDFSignature" && f.constructor.name !== "PDFButton").map((f) => f.getName());
  } catch {
    return [];
  }
}

/** zapisuje identyfikator formularza w pliku i (opcjonalnie) ustawia tytuł */
export async function stampFormId(bytes: Uint8Array, id: string, title: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  infoDict(pdf).set(PDFName.of("PdfForgeFormId"), PDFString.of(id));
  if (title) pdf.setTitle(title);
  const acro = pdf.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
  acro?.set(PDFName.of("NeedAppearances"), PDFBool.True);
  return pdf.save({ updateFieldAppearances: false });
}

/** odczyt id formularza i wartości pól z wypełnionej kopii */
export async function readResponse(bytes: Uint8Array): Promise<{ formId?: string; values: Record<string, string> }> {
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
  const idObj = infoDict(pdf).get(PDFName.of("PdfForgeFormId"));
  const formId = idObj instanceof PDFString ? idObj.decodeText() : undefined;
  const values: Record<string, string> = {};
  for (const f of pdf.getForm().getFields()) {
    const name = f.getName();
    try {
      if (f instanceof PDFTextField) values[name] = f.getText() ?? "";
      else if (f instanceof PDFCheckBox) values[name] = f.isChecked() ? "Tak" : "Nie";
      else if (f instanceof PDFRadioGroup) values[name] = f.getSelected() ?? "";
      else if (f instanceof PDFDropdown || f instanceof PDFOptionList) values[name] = f.getSelected().join("; ");
    } catch {
      /* pomiń pole, którego nie da się odczytać */
    }
  }
  return { formId, values };
}

export function responsesCsv(f: TrackedForm): string {
  const cols = [...new Set([...f.fieldNames, ...f.responses.flatMap((r) => Object.keys(r.values))])];
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const head = ["Plik", "Data odbioru", ...cols].map(esc).join(";");
  const rows = f.responses.map((r) => [r.file, new Date(r.receivedAt).toLocaleString("pl-PL"), ...cols.map((c) => r.values[c] ?? "")].map(esc).join(";"));
  return "\ufeff" + [head, ...rows].join("\r\n");
}
