import { getTextLines } from "./pdf";
import type { DocState } from "./types";

/** jedno trafienie wyszukiwania – prostokąt w pt, przestrzeń wizualna strony przy obrocie 0 */
export interface FindHit {
  /** indeks strony w dokumencie (od 0) */
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

const norm = (s: string, matchCase: boolean) => (matchCase ? s : s.toLocaleLowerCase("pl"));

/**
 * Szuka frazy w tekście wszystkich stron dokumentu (linia po linii, jak w edytorze tekstu).
 * Pozycja trafienia jest szacowana proporcjonalnie do liczby znaków w linii.
 * `isCancelled` pozwala przerwać wyszukiwanie, gdy użytkownik zmienił frazę.
 */
const isWordCh = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c);

export async function findInDoc(doc: DocState, query: string, matchCase: boolean, isCancelled: () => boolean, wholeWord = false): Promise<FindHit[]> {
  const q = norm(query.trim(), matchCase);
  const hits: FindHit[] = [];
  if (!q) return hits;
  for (let pi = 0; pi < doc.pages.length; pi++) {
    if (isCancelled()) return hits;
    const p = doc.pages[pi];
    if (!p.src) continue;
    let lines;
    try {
      lines = await getTextLines(p.src, p.index);
    } catch {
      continue;
    }
    for (const ln of lines) {
      const s = norm(ln.str, matchCase);
      if (!s) continue;
      if (s.length !== ln.str.length) {
        // znaki zmieniające długość po zmianie wielkości liter – trafienie na całą linię
        if (s.includes(q) && !wholeWord) hits.push({ page: pi, x: ln.x, y: ln.y, w: ln.w, h: ln.h });
        continue;
      }
      let from = 0;
      for (;;) {
        const at = s.indexOf(q, from);
        if (at < 0) break;
        if (wholeWord && (isWordCh(s[at - 1]) || isWordCh(s[at + q.length]))) {
          from = at + 1;
          continue;
        }
        const cw = ln.w / Math.max(1, ln.str.length);
        hits.push({ page: pi, x: ln.x + cw * at, y: ln.y, w: Math.max(3, cw * q.length), h: ln.h });
        from = at + Math.max(1, q.length);
      }
    }
  }
  return hits;
}
