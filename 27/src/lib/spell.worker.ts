/* Web Worker sprawdzania pisowni: słowniki Hunspell (pl, en) i nspell działają poza głównym wątkiem,
 * więc ładowanie polskiego słownika (kilka sekund) nie zawiesza interfejsu. */
import nspell from "nspell";
// ścieżki względne omijają pole „exports” pakietów słownikowych
import plAff from "../../node_modules/dictionary-pl/index.aff?raw";
import plDic from "../../node_modules/dictionary-pl/index.dic?raw";
import enAff from "../../node_modules/dictionary-en/index.aff?raw";
import enDic from "../../node_modules/dictionary-en/index.dic?raw";

type Speller = ReturnType<typeof nspell>;
const spellers = new Map<string, Speller>();
let user: string[] = [];

function get(lang: string): Speller {
  let s = spellers.get(lang);
  if (!s) {
    s = lang === "pl" ? nspell(plAff, plDic) : nspell(enAff, enDic);
    for (const w of user) s.add(w);
    spellers.set(lang, s);
  }
  return s;
}

function correct(sps: Speller[], raw: string): boolean {
  const w = raw.replace(/^[-'’]+|[-'’]+$/g, "");
  if (w.length < 2) return true;
  const one = (x: string) => sps.some((s) => s.correct(x) || (x !== x.toLowerCase() && s.correct(x.toLowerCase())) || s.correct(x.replace(/’/g, "'")));
  if (one(w)) return true;
  if (w.includes("-")) return w.split("-").filter(Boolean).every((p) => p.length < 2 || one(p));
  return false;
}

const ctx = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage: (m: unknown) => void };
ctx.onmessage = (e: MessageEvent) => {
  const m = e.data as { id: number; type: string; langs?: string[]; words?: string[]; word?: string; user?: string[] };
  try {
    if (m.type === "init") {
      user = m.user ?? [];
      ctx.postMessage({ id: m.id, result: true });
    } else if (m.type === "load") {
      for (const l of m.langs ?? []) get(l);
      ctx.postMessage({ id: m.id, result: true });
    } else if (m.type === "check") {
      const sps = (m.langs ?? []).map(get);
      ctx.postMessage({ id: m.id, result: (m.words ?? []).map((w) => correct(sps, w)) });
    } else if (m.type === "suggest") {
      const out: string[] = [];
      for (const l of m.langs ?? []) for (const s of get(l).suggest(m.word ?? "")) if (!out.includes(s)) out.push(s);
      ctx.postMessage({ id: m.id, result: out.slice(0, 8) });
    } else if (m.type === "add") {
      user.push(m.word ?? "");
      for (const s of spellers.values()) s.add(m.word ?? "");
      ctx.postMessage({ id: m.id, result: true });
    } else if (m.type === "remove") {
      user = user.filter((x) => x !== m.word);
      for (const s of spellers.values()) s.remove(m.word ?? "");
      ctx.postMessage({ id: m.id, result: true });
    }
  } catch (err) {
    ctx.postMessage({ id: m.id, error: String((err as Error)?.message ?? err) });
  }
};
