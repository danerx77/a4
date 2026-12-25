import { useEffect, useState } from "react";

/** Własne stemple zrobione ze zdjęcia (migawki) obszaru strony. Zapis w localStorage jako PNG (data URL). */
export interface ImgStamp {
  id: string;
  name: string;
  dataUrl: string;
  /** natural size in px */
  w: number;
  h: number;
}

const KEY = "pdfforge.imgstamps.v1";
const EVT = "pdfforge:imgstamps";

export function loadImgStamps(): ImgStamp[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((s) => s && typeof s.dataUrl === "string" && typeof s.id === "string") : [];
  } catch {
    return [];
  }
}

function save(list: ImgStamp[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(EVT));
    return true;
  } catch {
    return false;
  }
}

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}

/** Re-encodes an image blob as JPEG (white background instead of transparency). */
export async function toJpegBlob(src: Blob, quality = 0.92): Promise<Blob> {
  const bmp = await createImageBitmap(src);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0);
  const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
  if (!out) throw new Error("Nie udało się zapisać JPG.");
  return out;
}

/** Adds a stamp made of a snapshot. Large pictures are scaled down (max 900 px) to keep the browser storage small. */
export async function addImgStamp(blob: Blob, name: string, w: number, h: number): Promise<boolean> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * k));
  canvas.height = Math.max(1, Math.round(bmp.height * k));
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const small = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  if (!small) return false;
  const dataUrl = await blobToDataUrl(small);
  const item: ImgStamp = { id: "is" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name || "Stempel ze zdjęcia", dataUrl, w: canvas.width || w, h: canvas.height || h };
  return save([...loadImgStamps(), item]);
}

export function removeImgStamp(id: string) {
  save(loadImgStamps().filter((s) => s.id !== id));
}

export function useImgStamps(): ImgStamp[] {
  const [list, setList] = useState<ImgStamp[]>(() => loadImgStamps());
  useEffect(() => {
    const on = () => setList(loadImgStamps());
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  return list;
}

export function dataUrlToBytes(u: string): Uint8Array {
  const b = atob(u.slice(u.indexOf(",") + 1));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
