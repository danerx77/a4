export interface PageItem {
  id: string;
  /** id of the PdfSource the page comes from, null for blank pages */
  src: string | null;
  /** zero based index inside the source */
  index: number;
  /** extra user rotation in degrees (0, 90, 180, 270) */
  rotation: number;
  /** visual size in pt at rotation 0 (includes the intrinsic /Rotate of the page) */
  w: number;
  h: number;
  /** text added / edited by the user (coordinates in the visual page space at rotation 0) */
  texts?: TextEdit[];
  /** images placed on the page by the user */
  images?: ImageEdit[];
  /** clickable link rectangles */
  links?: LinkEdit[];
  /** comments / markup : notes, highlights, shapes, drawings */
  annots?: Annot[];
  /** pola formularza utworzone w edytorze formularzy (współrzędne jak w komentarzach) */
  fields?: FormFieldDef[];
  /** obrazy z pliku źródłowego przejęte do edycji / usunięte: `box` – widoczny obszar strony,
   *  `rect` – prostokąt w układzie PDF (po nim obraz jest wycinany z treści przy zapisie) */
  removedImages?: { key: string; x: number; y: number; w: number; h: number; rect: [number, number, number, number] }[];
  /** numery obiektów adnotacji z pliku źródłowego, które użytkownik usunął (nie trafią do wyniku) */
  removedFileAnnots?: number[];
}

export type FormFieldType = "text" | "checkbox" | "radio" | "dropdown" | "list" | "button" | "signature";

/** Pole formularza dodane przez użytkownika (współrzędne: układ widoczny strony przy obrocie 0, pt, początek w lewym górnym rogu). */
export interface FormFieldDef {
  id: string;
  type: FormFieldType;
  /** nazwa pola (dla przycisków opcji – nazwa grupy) */
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** wartość domyślna (tekst / wybrana opcja) */
  value?: string;
  options?: string[];
  /** przycisk opcji: wartość eksportowana */
  exportValue?: string;
  checked?: boolean;
  required?: boolean;
  readOnly?: boolean;
  multiline?: boolean;
  password?: boolean;
  maxLen?: number;
  fontSize?: number;
  tooltip?: string;
  /** ramka i tło */
  border?: boolean;
  borderColor?: string;
  fill?: string;
  textColor?: string;
  /** przycisk: napis i działanie */
  caption?: string;
  action?: "none" | "submit" | "reset" | "print";
  url?: string;
}

export type AnnotKind = "note" | "highlight" | "underline" | "strike" | "rect" | "ellipse" | "line" | "arrow" | "ink";
export type AnnotTool = "select" | AnnotKind;

export interface AnnotReply {
  id: string;
  author: string;
  text: string;
  ts: number;
}

export interface AnnotQuad {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A comment / markup annotation (visual page space at rotation 0, pt, origin top-left). */
export interface Annot {
  id: string;
  kind: AnnotKind;
  /** bounding box */
  x: number;
  y: number;
  w: number;
  h: number;
  /** text markup: one rectangle per line of text */
  quads?: AnnotQuad[];
  /** line / arrow: two points, ink: the whole stroke */
  points?: { x: number; y: number }[];
  color: string;
  /** stroke width, pt */
  width: number;
  opacity: number;
  /** the comment itself */
  text: string;
  author: string;
  ts: number;
  replies?: AnnotReply[];
  resolved?: boolean;
}

/** An image placed on a page (visual page space at rotation 0, pt, origin top-left). */
export interface ImageEdit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** png or jpeg bytes */
  bytes: Uint8Array;
  mime: "image/png" | "image/jpeg";
  /** blob: url used to display the image in the editor */
  url: string;
  opacity: number;
}

export interface LinkEdit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** external address (https://…, mailto:…) */
  url?: string;
  /** 1-based number of the page inside the same document */
  page?: number;
}

export type TextAlign = "left" | "center" | "right";
export type TextScript = "normal" | "super" | "sub";

/** Watermark stamped on every page of a document. */
export interface Watermark {
  enabled: boolean;
  text: string;
  font: FontId;
  bold: boolean;
  italic: boolean;
  size: number;
  color: string;
  /** 0.05 – 1 */
  opacity: number;
  /** degrees, counter-clockwise */
  angle: number;
  /** 1-based, 0 = open ended */
  rangeFrom: number;
  rangeTo: number;
}

/** A text box placed on a page. When `cover` is set the original text underneath is painted over first. */
export interface TextEdit {
  id: string;
  /** top-left corner of the text box, pt, origin top-left of the visual page */
  x: number;
  y: number;
  text: string;
  font: FontId;
  bold: boolean;
  underline: boolean;
  size: number;
  color: string;
  italic?: boolean;
  align?: TextAlign;
  script?: TextScript;
  /** line pitch as a multiple of the font size (default 1.2) */
  lineH?: number;
  /** extra space between characters, pt */
  tracking?: number;
  /** horizontal scale of the glyphs, percent (default 100) */
  hscale?: number;
  cover?: { x: number; y: number; w: number; h: number; color: string };
}

export interface HFLine {
  l: string;
  c: string;
  r: string;
}

export type NumStyle = "arabic" | "roman" | "ROMAN" | "alpha" | "ALPHA";
export type DateFormat = "dmy" | "iso" | "long";

export type FontId = "arial" | "times" | "courier" | "noto";

/** Own numbering settings of one page (key = 1-based position of the page in the document). Missing key = document defaults. */
export interface HFPageRule {
  /** no header / footer / number on this page */
  hide?: boolean;
  /** show the header / footer even when the page is outside the page range / subset */
  show?: boolean;
  /** own page number printed on this page (instead of the running one) */
  number?: number;
  numStyle?: NumStyle;
  /** own template of the number, e.g. "Strona <<1>> z <<N>>" */
  fmt?: string;
  /** own place of the number */
  zone?: "header" | "footer";
  align?: "l" | "c" | "r";
  size?: number;
  color?: string;
  /** own distance of the number from the top / bottom edge of the page (inches) */
  marginV?: number;
  /** own distance of the number from the left / right edge of the page (inches) */
  marginH?: number;
  /** own font, weight, underline and opacity of the number */
  font?: FontId;
  bold?: boolean;
  underline?: boolean;
  /** 0.1 – 1 */
  opacity?: number;
}

export interface HFSettings {
  enabled: boolean;
  header: HFLine;
  footer: HFLine;
  font: FontId;
  bold: boolean;
  underline: boolean;
  /** pt */
  size: number;
  color: string;
  /** 0.1 – 1 */
  opacity: number;
  /** inches */
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  start: number;
  numStyle: NumStyle;
  dateFormat: DateFormat;
  /** 1-based, 0 = open ended */
  rangeFrom: number;
  rangeTo: number;
  subset: "all" | "odd" | "even";
  /** page by page numbering – own settings of single pages */
  pageRules?: Record<number, HFPageRule>;
}

export interface DocState {
  id: string;
  name: string;
  pages: PageItem[];
  hf: HFSettings;
  wm?: Watermark;
  dirty: boolean;
}

export interface Core {
  docs: DocState[];
}

export interface DragPayload {
  docId: string;
  ids: string[];
}
