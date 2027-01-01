/* Konwersja dokumentów przez zainstalowane programy (drugi tryb obok wbudowanego silnika – tak, jak robią to czytniki PDF):
 * Microsoft Word / Excel / PowerPoint (automatyzacja COM w Windows) albo LibreOffice. Działa tylko w wersji EXE (Electron) –
 * w przeglądarce `window.pdfforge` nie istnieje i używany jest silnik wbudowany. Wybór trybu: Preferencje → Ogólne → „Konwersja do PDF”. */
import { fixDocxForOffice } from "./docxFix";

export interface OfficeInfo {
  platform: string;
  word: boolean;
  excel: boolean;
  powerpoint: boolean;
  soffice: string;
}

interface Bridge {
  officeDetect?: () => Promise<OfficeInfo>;
  pdfToWord?: (o: { data: Uint8Array }) => Promise<{ ok: boolean; data?: Uint8Array; error?: string }>;
  officeConvert?: (o: { name: string; data: Uint8Array; engine?: string }) => Promise<{ ok: boolean; data?: Uint8Array; engine?: string; error?: string }>;
}

const bridge = (): Bridge | null => {
  const b = (window as unknown as { pdfforge?: Bridge }).pdfforge;
  return b && typeof b.officeConvert === "function" ? b : null;
};

/** formaty, które potrafi otworzyć Office / LibreOffice (część – np. .doc, .xls, .ppt – tylko przez te programy) */
export const OFFICE_EXT = ["doc", "docx", "docm", "dot", "dotx", "dotm", "rtf", "odt", "wps", "txt", "html", "htm", "xls", "xlsx", "xlsm", "xlsb", "csv", "tsv", "ods", "ppt", "pptx", "pptm", "pps", "ppsx", "odp"] as const;
/** formaty, których wbudowany silnik NIE obsługuje */
export const OFFICE_ONLY_EXT = ["doc", "docm", "dot", "dotx", "dotm", "wps", "xls", "xlsm", "xlsb", "ppt", "pptm", "pps", "ppsx", "odp"] as const;

export const officeBridgeAvailable = () => !!bridge();

let cached: Promise<OfficeInfo | null> | null = null;
export function detectOffice(force = false): Promise<OfficeInfo | null> {
  const b = bridge();
  if (!b || !b.officeDetect) return Promise.resolve(null);
  if (!cached || force) cached = b.officeDetect().catch(() => null);
  return cached;
}

/** czytelny opis wykrytych programów (do okien i preferencji) */
export function describeOffice(i: OfficeInfo | null): string {
  if (!i) return "Niedostępne w tej wersji (przeglądarka) – używany jest silnik wbudowany.";
  const parts: string[] = [];
  if (i.word) parts.push("Word");
  if (i.excel) parts.push("Excel");
  if (i.powerpoint) parts.push("PowerPoint");
  if (i.soffice) parts.push("LibreOffice");
  return parts.length ? `Wykryto: ${parts.join(", ")}.` : "Nie wykryto Microsoft Office ani LibreOffice.";
}

export async function convertViaOffice(name: string, data: Uint8Array): Promise<{ bytes: Uint8Array; engine: string }> {
  const b = bridge();
  if (!b || !b.officeConvert) throw new Error("Konwersja przez Office / LibreOffice jest dostępna tylko w wersji EXE.");
  // paski i linie zapisane w nietypowy sposób normalizujemy, żeby Office / LibreOffice ich nie pomijał
  const r = await b.officeConvert({ name, data: await fixDocxForOffice(name, data) });
  if (!r.ok || !r.data) throw new Error(r.error || "Konwersja przez Office / LibreOffice nie powiodła się.");
  return { bytes: new Uint8Array(r.data), engine: r.engine || "Office" };
}

/** PDF → Word przez Microsoft Word (tylko EXE w Windows z zainstalowanym Wordem) */
export async function pdfToWordViaOffice(data: Uint8Array): Promise<Uint8Array> {
  const b = bridge();
  if (!b || !b.pdfToWord) throw new Error("Konwersja przez Microsoft Word jest dostępna tylko w wersji EXE.");
  const r = await b.pdfToWord({ data });
  if (!r.ok || !r.data) throw new Error(r.error || "Microsoft Word nie utworzył pliku.");
  return new Uint8Array(r.data);
}
