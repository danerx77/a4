/* Sprawdzanie pisowni (offline): nspell + słowniki Hunspell (polski i angielski) wbudowane w program.
 * Słowniki ładują się dopiero przy pierwszym użyciu (polski ~5 MB – parsowanie trwa kilka sekund).
 * Własne słowa użytkownika są zapamiętywane w localStorage („Dodaj do słownika”). */
import SpellWorker from "./spell.worker?worker&inline";
import type { DocState } from "./types";
import { getSource } from "./pdf";

export type SpellLang = "pl" | "en";

const USER_KEY = "pdfforge.userDict.v1";

export function userWords(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(USER_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function saveUserWords(list: string[]) {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify([...new Set(list)].sort((a, b) => a.localeCompare(b, "pl"))));
  } catch {
    /* ignore */
  }
}

/* ---- komunikacja z workerem (słowniki ładują się dopiero przy pierwszym użyciu) ---- */
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();

function call<T>(msg: Record<string, unknown>): Promise<T> {
  if (!worker) {
    worker = new SpellWorker();
    worker.onmessage = (e: MessageEvent) => {
      const { id, result, error } = e.data as { id: number; result?: unknown; error?: string };
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (error) p.fail(new Error(error));
      else p.ok(result);
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.fail(new Error(e.message || "Błąd modułu sprawdzania pisowni."));
      pending.clear();
      worker = null;
    };
    void call({ type: "init", user: userWords() });
  }
  const id = ++seq;
  return new Promise<T>((ok, fail) => {
    pending.set(id, { ok: ok as (v: unknown) => void, fail });
    worker!.postMessage({ id, ...msg });
  });
}

/** Wczytuje słowniki (polski ~8 s przy pierwszym użyciu) – w tle, bez blokowania interfejsu. */
export function loadSpeller(langs: SpellLang[]): Promise<void> {
  return call<boolean>({ type: "load", langs }).then(() => undefined);
}

export async function addUserWord(word: string) {
  saveUserWords([...userWords(), word]);
  await call({ type: "add", word });
}
export async function removeUserWord(word: string) {
  saveUserWords(userWords().filter((w) => w !== word));
  await call({ type: "remove", word });
}

const WORD = /[\p{L}][\p{L}\p{M}'’-]*/gu;

export interface SpellIssue {
  word: string;
  /** strony (od 0), na których słowo występuje */
  pages: number[];
  count: number;
  context: string;
  /** skąd pochodzi tekst: strona, własny tekst, komentarz */
  where: "text" | "comment";
}

export interface SpellOptions {
  langs: SpellLang[];
  ignoreCaps: boolean;
  ignoreNumbers: boolean;
  inComments: boolean;
}

async function pageString(doc: DocState, i: number): Promise<string> {
  const p = doc.pages[i];
  let s = "";
  const src = p.src ? getSource(p.src) : undefined;
  if (src) {
    try {
      const page = await src.doc.getPage(p.index + 1);
      const tc = await page.getTextContent();
      for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) {
        if (typeof it.str === "string") s += it.str + (it.hasEOL ? " " : "");
      }
      page.cleanup();
    } catch {
      /* ignore */
    }
  }
  for (const t of p.texts ?? []) s += " " + t.text;
  return s.replace(/\s+/g, " ");
}

/** Sprawdza pisownię w całym dokumencie; zwraca unikalne błędne słowa z liczbą wystąpień i fragmentem kontekstu. */
export async function checkDocSpelling(doc: DocState, o: SpellOptions, ignored: Set<string>, cancelled: () => boolean, onProgress?: (d: number, t: number) => void): Promise<SpellIssue[]> {
  await loadSpeller(o.langs);
  // 1) wyciągamy wszystkie słowa (z kontekstem), 2) pytamy worker o unikalne słowa naraz
  interface Occ { word: string; page: number; ctx: string; where: SpellIssue["where"] }
  const occ: Occ[] = [];
  const scan = (text: string, page: number, where: SpellIssue["where"]) => {
    WORD.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = WORD.exec(text))) {
      const w = m[0];
      const before = text[m.index - 1];
      const after = text[m.index + w.length];
      if (before === "@" || after === "@" || before === "/" || after === "/") continue; // adresy, e-maile
      if (o.ignoreNumbers && (/\d/.test(before ?? "") || /\d/.test(after ?? ""))) continue;
      if (o.ignoreCaps && w.length > 1 && w === w.toUpperCase()) continue;
      if (ignored.has(w.toLocaleLowerCase("pl"))) continue;
      const a = Math.max(0, m.index - 30);
      occ.push({ word: w, page, where, ctx: (a > 0 ? "…" : "") + text.slice(a, m.index + w.length + 40) + "…" });
    }
  };
  for (let i = 0; i < doc.pages.length; i++) {
    if (cancelled()) break;
    scan(await pageString(doc, i), i, "text");
    if (o.inComments) {
      for (const a of doc.pages[i].annots ?? []) {
        scan(a.text ?? "", i, "comment");
        for (const r of a.replies ?? []) scan(r.text, i, "comment");
      }
    }
    onProgress?.(i + 1, doc.pages.length);
    if (i % 3 === 2) await new Promise((r) => setTimeout(r, 0));
  }
  const uniq = [...new Set(occ.map((x) => x.word))];
  const ok = new Map<string, boolean>();
  for (let i = 0; i < uniq.length; i += 2000) {
    if (cancelled()) break;
    const part = uniq.slice(i, i + 2000);
    const res = await call<boolean[]>({ type: "check", langs: o.langs, words: part });
    part.forEach((w, k) => ok.set(w, res[k]));
  }
  const map = new Map<string, SpellIssue>();
  for (const x of occ) {
    if (ok.get(x.word) !== false) continue;
    const key = x.word.toLocaleLowerCase("pl");
    const cur = map.get(key);
    if (cur) {
      cur.count++;
      if (!cur.pages.includes(x.page)) cur.pages.push(x.page);
    } else map.set(key, { word: x.word, pages: [x.page], count: 1, context: x.ctx, where: x.where });
  }
  return [...map.values()].sort((a, b) => a.pages[0] - b.pages[0] || a.word.localeCompare(b.word, "pl"));
}

export function suggest(langs: SpellLang[], word: string): Promise<string[]> {
  return call<string[]>({ type: "suggest", langs, word });
}
