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
}

export interface HFLine {
  l: string;
  c: string;
  r: string;
}

export type NumStyle = "arabic" | "roman" | "ROMAN" | "alpha" | "ALPHA";
export type DateFormat = "dmy" | "iso" | "long";

export interface HFSettings {
  enabled: boolean;
  header: HFLine;
  footer: HFLine;
  bold: boolean;
  /** pt */
  size: number;
  color: string;
  /** mm */
  marginTop: number;
  marginBottom: number;
  marginSide: number;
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
