/* Dopasowanie menu rozwijanych do wysokości okna (menu „Plik”, menu podręczne, podmenu).
 * Problem: w małym oknie długie menu wychodziło poza ekran, a dolne pozycje („Zamknij wszystkie”, „Zamknij aplikację”) były niedostępne.
 * Rozwiązanie w trzech krokach (każdy sprawdzany przed pierwszym narysowaniem, więc bez migotania):
 *   1. gęstość 0 – normalny odstęp pozycji (tak menu wygląda w dużym oknie),
 *   2. gęstość 1 / 2 – zwarty odstęp i mniejsza czcionka, aż menu zmieści się w całości,
 *   3. gdy i to nie wystarcza (bardzo niskie okno) – menu ma `max-height` i własne przewijanie.
 * Podmenu są pozycjonowane `fixed` względem pozycji nadrzędnej, więc przewijanie menu nadrzędnego ich nie ucina. */
import { useEffect, useLayoutEffect, useState, type RefObject } from "react";

export type Density = 0 | 1 | 2;

/** zapas od krawędzi okna (px) */
export const EDGE = 8;

export interface MenuFit {
  dens: Density;
  /** największa dozwolona wysokość menu (px) */
  maxH: number;
  /** tylko podmenu: położenie `fixed`; null = jeszcze nie zmierzone (menu jest wtedy ukryte) */
  pos: { left: number; top: number } | null;
}

/**
 * @param ref    element menu
 * @param kind   "below" – menu pod paskiem (położone absolutnie, górna krawędź stała),
 *               "free" – menu o własnym położeniu (np. menu podręczne – można je przesunąć w górę),
 *               "sub" – podmenu (fixed obok pozycji nadrzędnej)
 * @param count  liczba pozycji (zmiana = ponowne dopasowanie)
 */
export function useMenuFit(ref: RefObject<HTMLElement | null>, kind: "below" | "free" | "sub", count: number): MenuFit {
  const [dens, setDens] = useState<Density>(0);
  const [vh, setVh] = useState(() => (typeof window === "undefined" ? 800 : window.innerHeight));
  const [pos, setPos] = useState<MenuFit["pos"]>(null);
  const [maxH, setMaxH] = useState(vh - 2 * EDGE);

  useEffect(() => {
    const on = () => {
      setDens(0);
      setPos(null);
      setVh(window.innerHeight);
    };
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const room = kind === "below" ? vh - r.top - EDGE : vh - 2 * EDGE;
    const limit = Math.max(120, room);
    setMaxH(limit);
    const natural = el.scrollHeight + (el.offsetHeight - el.clientHeight); // z obramowaniem
    if (natural > limit + 1 && dens < 2) {
      setDens((d) => (d < 2 ? ((d + 1) as Density) : d));
      return;
    }
    if (kind === "sub") {
      const anchor = el.parentElement?.getBoundingClientRect();
      if (!anchor) return;
      const w = r.width;
      const h = Math.min(natural, limit);
      let left = anchor.right - 2;
      if (left + w > window.innerWidth - 4) left = Math.max(4, anchor.left - w + 2);
      const top = Math.max(EDGE, Math.min(anchor.top - 7, vh - EDGE - h));
      setPos((p) => (p && Math.abs(p.left - left) < 0.5 && Math.abs(p.top - top) < 0.5 ? p : { left, top }));
    }
  }, [ref, kind, count, dens, vh]);

  return { dens, maxH, pos };
}

/** klasy odstępu pozycji menu zależnie od gęstości (Tailwind) */
export const rowPad = (d: Density, base: "dropdown" | "context") =>
  base === "dropdown" ? (d === 0 ? "py-[3px] text-[13px]" : d === 1 ? "py-[1px] text-[12.5px]" : "py-0 text-[12px] leading-[18px]") : d === 0 ? "py-1.5 text-[13px]" : d === 1 ? "py-[3px] text-[12.5px]" : "py-[1px] text-[12px] leading-[18px]";

export const sepMargin = (d: Density) => (d === 0 ? "my-1" : "my-0.5");
