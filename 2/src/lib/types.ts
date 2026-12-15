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
  cover?: { x: number; y: number; w: number; h: number; color: string };
}

export interface HFLine {
  l: string;
  c: string;
  r: string;
}

export type NumStyle = "arabic" | "roman" | "ROMAN" | "alpha" | "ALPHA";
export type DateFormat = "dmy" | "iso" | "long";

export type FontId = "arial" | "times" | "courier";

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
}

export interface DocState {
  id: string;
  name: string;
  pages: PageItem[];
  hf: HFSettings;
  dirty: boolean;
}

export interface Core {
  docs: DocState[];
}

export interface DragPayload {
  docId: string;
  ids: string[];
}
