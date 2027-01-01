/* Pamięć ustawień „Wydruk strona po stronie”.
 * Reguły stron (`Rules`) są w oknie Drukuj indeksowane NUMEREM strony, więc po zmianie kolejności, dodaniu pliku lub usunięciu stron
 * w „Organizuj strony” numery się przesuwały i ustawienia znikały (a po zamknięciu okna Drukuj – zawsze). Tu zapisujemy je
 * pod identyfikatorem strony (`PageItem.id`, nie zmienia się przy przestawianiu) – osobno dla każdego dokumentu – i przy
 * ponownym otwarciu okna przeliczamy z powrotem na aktualne numery.
 *
 * v24: dodatkowo TRWAŁY zapis w `localStorage` (`pdfforge.pageRules.v1`) – przeżywa zamknięcie programu. Identyfikator strony jest
 * wtedy „trwały”: nazwa pliku źródłowego + jego rozmiar + numer strony w pliku (strony puste i bez pliku nie są zapisywane). */
import type { DocState, PageItem } from "./types";
import type { PageRule, Rules } from "./printEngine";
import { getPrefs } from "./prefs";
import { getSource } from "./pdf";

const mem = new Map<string, Record<string, PageRule>>();

const LS_KEY = "pdfforge.pageRules.v1";
const LS_MAX = 3000;

/** trwały klucz strony: plik źródłowy (nazwa + rozmiar) i numer strony w pliku */
function durableKey(p: PageItem): string | null {
  const src = getSource(p.src);
  return src ? `${src.name}|${src.bytes.length}|${p.index}` : null;
}

function readDurable(): Record<string, PageRule> {
  try {
    const j = JSON.parse(localStorage.getItem(LS_KEY) ?? "{}");
    return j && typeof j === "object" ? (j as Record<string, PageRule>) : {};
  } catch {
    return {};
  }
}

function writeDurable(all: Record<string, PageRule>) {
  try {
    const keys = Object.keys(all);
    // najstarsze wpisy odpadają, gdy zapis robi się zbyt duży
    if (keys.length > LS_MAX) for (const k of keys.slice(0, keys.length - LS_MAX)) delete all[k];
    if (Object.keys(all).length) localStorage.setItem(LS_KEY, JSON.stringify(all));
    else localStorage.removeItem(LS_KEY);
  } catch {
    /* brak miejsca / tryb prywatny – zostaje pamięć w programie */
  }
}

/** zapisuje reguły dokumentu (numery → identyfikatory stron + zapis trwały) */
export function saveRules(doc: DocState, rules: Rules) {
  if (!getPrefs().rememberPageRules) return;
  const out: Record<string, PageRule> = {};
  for (const [k, r] of Object.entries(rules)) {
    const page = doc.pages[Number(k) - 1];
    if (page && r && Object.keys(r).length) out[page.id] = r;
  }
  if (Object.keys(out).length) mem.set(doc.id, out);
  else mem.delete(doc.id);

  const all = readDurable();
  let changed = false;
  doc.pages.forEach((p, i) => {
    const dk = durableKey(p);
    if (!dk) return;
    const r = rules[i + 1];
    const has = !!r && Object.keys(r).length > 0;
    if (has) {
      const json = JSON.stringify(r);
      if (JSON.stringify(all[dk]) !== json) {
        delete all[dk]; // nowszy wpis na końcu
        all[dk] = r;
        changed = true;
      }
    } else if (dk in all) {
      delete all[dk];
      changed = true;
    }
  });
  if (changed) writeDurable(all);
}

/** odczytuje reguły dokumentu i przelicza je na bieżące numery stron (usunięte strony są pomijane) */
export function loadRules(doc: DocState): Rules {
  if (!getPrefs().rememberPageRules) return {};
  const saved = mem.get(doc.id);
  const out: Rules = {};
  if (saved) {
    doc.pages.forEach((p, i) => {
      if (saved[p.id]) out[i + 1] = saved[p.id];
    });
    return out;
  }
  // po ponownym uruchomieniu programu: zapis trwały według pliku źródłowego i numeru strony
  const all = readDurable();
  doc.pages.forEach((p, i) => {
    const dk = durableKey(p);
    if (dk && all[dk]) out[i + 1] = all[dk];
  });
  return out;
}

export const clearDocRules = (docId: string) => mem.delete(docId);
export function clearAllPageRules() {
  mem.clear();
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
}
export const hasSavedRules = (docId: string) => mem.has(docId);
