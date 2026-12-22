/* Pamięć ustawień „Wydruk strona po stronie”.
 * Reguły stron (`Rules`) są w oknie Drukuj indeksowane NUMEREM strony, więc po zmianie kolejności, dodaniu pliku lub usunięciu stron
 * w „Organizuj strony” numery się przesuwały i ustawienia znikały (a po zamknięciu okna Drukuj – zawsze). Tu zapisujemy je
 * pod identyfikatorem strony (`PageItem.id`, nie zmienia się przy przestawianiu) – osobno dla każdego dokumentu – i przy
 * ponownym otwarciu okna przeliczamy z powrotem na aktualne numery. */
import type { DocState } from "./types";
import type { PageRule, Rules } from "./printEngine";
import { getPrefs } from "./prefs";

const mem = new Map<string, Record<string, PageRule>>();

/** zapisuje reguły dokumentu (numery → identyfikatory stron) */
export function saveRules(doc: DocState, rules: Rules) {
  if (!getPrefs().rememberPageRules) return;
  const out: Record<string, PageRule> = {};
  for (const [k, r] of Object.entries(rules)) {
    const page = doc.pages[Number(k) - 1];
    if (page && r && Object.keys(r).length) out[page.id] = r;
  }
  if (Object.keys(out).length) mem.set(doc.id, out);
  else mem.delete(doc.id);
}

/** odczytuje reguły dokumentu i przelicza je na bieżące numery stron (usunięte strony są pomijane) */
export function loadRules(doc: DocState): Rules {
  if (!getPrefs().rememberPageRules) return {};
  const saved = mem.get(doc.id);
  if (!saved) return {};
  const out: Rules = {};
  doc.pages.forEach((p, i) => {
    if (saved[p.id]) out[i + 1] = saved[p.id];
  });
  return out;
}

export const clearDocRules = (docId: string) => mem.delete(docId);
export const clearAllPageRules = () => mem.clear();
export const hasSavedRules = (docId: string) => mem.has(docId);
