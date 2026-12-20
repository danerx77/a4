/* Szyfrowanie PDF: otwieranie plików z hasłem i zapis z ochroną hasłem (RC4 40/128 bit, AES-128, AES-256).
 * Używa qpdf skompilowanego do WebAssembly (`@neslinesli93/qpdf-wasm`) – działa lokalnie, bez internetu, w przeglądarce i w EXE.
 *  – pdf.js (podgląd) potrafi otworzyć plik z hasłem, ale pdf-lib (zapis, łączenie, drukowanie) nie – dlatego plik jest
 *    odszyfrowywany od razu po podaniu hasła, a program pracuje na odszyfrowanej kopii w pamięci,
 *  – przy zapisie można ponownie zaszyfrować wynik wybranym algorytmem, hasłami i uprawnieniami. */

export type CryptoMethod = "rc4-40" | "rc4-128" | "aes-128" | "aes-256";

export const METHOD_LABEL: Record<CryptoMethod, string> = {
  "rc4-40": "RC4 40-bit (PDF 1.3, przestarzałe)",
  "rc4-128": "RC4 128-bit (PDF 1.4, przestarzałe)",
  "aes-128": "AES 128-bit (PDF 1.6)",
  "aes-256": "AES 256-bit (PDF 2.0 – zalecane)",
};
export const METHOD_NOTE: Record<CryptoMethod, string> = {
  "rc4-40": "Bardzo słabe zabezpieczenie – tylko dla bardzo starych czytników.",
  "rc4-128": "Słabe zabezpieczenie – tylko dla starych czytników (Acrobat 5+).",
  "aes-128": "Dobre zabezpieczenie, obsługiwane przez czytniki od Acrobat 7.",
  "aes-256": "Najsilniejsze zabezpieczenie (Acrobat X / nowsze czytniki, przeglądarki).",
};

export interface EncryptOptions {
  method: CryptoMethod;
  /** hasło potrzebne do otwarcia pliku (puste = plik otwiera się bez hasła, ale z ograniczeniami) */
  userPassword: string;
  /** hasło właściciela (zmiana uprawnień); puste = zostanie wygenerowane losowe */
  ownerPassword: string;
  print: "full" | "low" | "none";
  modify: "all" | "annotate" | "form" | "assembly" | "none";
  extract: boolean;
  accessibility: boolean;
}

export const defaultEncrypt: EncryptOptions = {
  method: "aes-256",
  userPassword: "",
  ownerPassword: "",
  print: "full",
  modify: "all",
  extract: true,
  accessibility: true,
};

/** ustawienia bez haseł – tylko te zapisujemy w localStorage */
export function loadEncryptPrefs(key = "pdfforge.encrypt.v1"): EncryptOptions {
  try {
    return { ...defaultEncrypt, ...JSON.parse(localStorage.getItem(key) ?? "{}"), userPassword: "", ownerPassword: "" };
  } catch {
    return { ...defaultEncrypt };
  }
}
export function saveEncryptPrefs(o: EncryptOptions, key = "pdfforge.encrypt.v1") {
  try {
    localStorage.setItem(key, JSON.stringify({ ...o, userPassword: "", ownerPassword: "" }));
  } catch {
    /* ignore */
  }
}

interface QpdfInstance {
  callMain: (args: string[]) => number;
  FS: { writeFile: (p: string, d: Uint8Array) => void; readFile: (p: string) => Uint8Array };
}

const dec = (dataUri: string): Uint8Array => {
  const b64 = dataUri.slice(dataUri.indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

let wasmBytes: Promise<Uint8Array> | null = null;
let factory: Promise<(o: Record<string, unknown>) => Promise<QpdfInstance>> | null = null;

async function newInstance(errors: string[]): Promise<QpdfInstance> {
  if (!wasmBytes)
    wasmBytes = import("@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url").then(async (m) => {
      const url = m.default as string;
      // wersja jednoplikowa: moduł jest wbudowany jako data:… (bez pobierania); w razie czego – zwykłe pobranie pliku
      return url.startsWith("data:") ? dec(url) : new Uint8Array(await (await fetch(url)).arrayBuffer());
    });
  if (!factory) factory = import("@neslinesli93/qpdf-wasm").then((m) => (m.default ?? m) as unknown as (o: Record<string, unknown>) => Promise<QpdfInstance>);
  const [wasmBinary, create] = await Promise.all([wasmBytes, factory]);
  return create({ wasmBinary: wasmBinary.slice(), noInitialRun: true, print: () => undefined, printErr: (t: string) => errors.push(String(t)) });
}

async function qpdf(args: string[], input: Uint8Array): Promise<{ code: number; out: Uint8Array | null; errors: string[] }> {
  const errors: string[] = [];
  const q = await newInstance(errors);
  q.FS.writeFile("/in.pdf", input);
  let code = 0;
  try {
    code = q.callMain(args.map((a) => (a === "@IN" ? "/in.pdf" : a === "@OUT" ? "/out.pdf" : a)));
  } catch (e) {
    code = (e as { status?: number })?.status ?? 2;
  }
  let out: Uint8Array | null = null;
  try {
    out = q.FS.readFile("/out.pdf");
  } catch {
    out = null;
  }
  return { code, out, errors };
}

const needle = [0x2f, 0x45, 0x6e, 0x63, 0x72, 0x79, 0x70, 0x74]; // "/Encrypt"
/** szybki test: czy w pliku w ogóle występuje słownik szyfrowania (większość plików – nie) */
export function hasEncryptToken(bytes: Uint8Array): boolean {
  const n = bytes.length - needle.length;
  for (let i = 0; i < n; i++) {
    if (bytes[i] !== 0x2f) continue;
    let k = 1;
    while (k < needle.length && bytes[i + k] === needle[k]) k++;
    if (k === needle.length) return true;
  }
  return false;
}

export type Probe = "plain" | "ok" | "password";

/** „plain” – plik nie jest zaszyfrowany, „ok” – zaszyfrowany i podane hasło (może być puste) go otwiera, „password” – potrzebne (inne) hasło */
export async function probeEncryption(bytes: Uint8Array, password: string): Promise<Probe> {
  if (!hasEncryptToken(bytes)) return "plain";
  const r = await qpdf([`--password=${password}`, "--is-encrypted", "@IN"], bytes);
  if (r.code === 0) return "ok";
  return r.errors.some((e) => /invalid password/i.test(e)) ? "password" : "plain";
}

export async function decryptPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const r = await qpdf([`--password=${password}`, "--decrypt", "@IN", "@OUT"], bytes);
  if (!r.out || (r.code !== 0 && r.code !== 3)) {
    if (r.errors.some((e) => /invalid password/i.test(e))) throw new Error("Nieprawidłowe hasło.");
    throw new Error(`Nie udało się odszyfrować pliku PDF${r.errors[0] ? `: ${r.errors[0].replace(/^[^:]*:\s*/, "")}` : "."}`);
  }
  return r.out;
}

const randomPassword = () => {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 55]).join("");
};

export function encryptArgs(o: EncryptOptions): string[] {
  const bits = o.method === "rc4-40" ? "40" : o.method === "aes-256" ? "256" : "128";
  const args: string[] = [];
  if (o.method === "rc4-40" || o.method === "rc4-128") args.push("--allow-weak-crypto");
  args.push("--encrypt", o.userPassword, o.ownerPassword || randomPassword(), bits);
  if (o.method === "rc4-128") args.push("--use-aes=n");
  if (o.method === "aes-128") args.push("--use-aes=y");
  if (o.method === "rc4-40") {
    // 40 bitów: tylko „tak / nie”
    args.push(`--print=${o.print === "none" ? "n" : "y"}`, `--modify=${o.modify === "none" ? "n" : "y"}`, `--extract=${o.extract ? "y" : "n"}`);
  } else {
    args.push(`--print=${o.print}`, `--modify=${o.modify}`, `--extract=${o.extract ? "y" : "n"}`, `--accessibility=${o.accessibility ? "y" : "n"}`);
  }
  args.push("--");
  return args;
}

export async function encryptPdf(bytes: Uint8Array, o: EncryptOptions): Promise<Uint8Array> {
  if (!o.userPassword && !o.ownerPassword) throw new Error("Podaj hasło do otwierania lub hasło właściciela.");
  const r = await qpdf([...encryptArgs(o), "@IN", "@OUT"], bytes);
  if (!r.out || (r.code !== 0 && r.code !== 3)) throw new Error(`Nie udało się zaszyfrować pliku PDF${r.errors[0] ? `: ${r.errors[0].replace(/^[^:]*:\s*/, "")}` : "."}`);
  return r.out;
}

/* ------------------------------------------------------------------ */
/* Pytanie o hasło przy otwieraniu (okno w App → PasswordPrompt)        */
/* ------------------------------------------------------------------ */

export interface PasswordRequest {
  name: string;
  wrong: boolean;
  resolve: (pw: string | null) => void;
}

export function requestPassword(name: string, wrong: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent<PasswordRequest>("pdfforge:password", { detail: { name, wrong, resolve } }));
  });
}

export class OpenCancelled extends Error {
  constructor(name: string) {
    super(`Anulowano otwieranie „${name}”.`);
    this.name = "OpenCancelled";
  }
}

/**
 * Przygotowuje plik do otwarcia: zwykły – bez zmian; zaszyfrowany – pyta o hasło (jeśli trzeba) i zwraca kopię odszyfrowaną.
 * `encrypted` mówi, że oryginał był zaszyfrowany (zapis może go zaszyfrować ponownie).
 */
export async function openMaybeEncrypted(name: string, bytes: Uint8Array): Promise<{ bytes: Uint8Array; encrypted: boolean; password: string }> {
  let state = await probeEncryption(bytes, "");
  if (state === "plain") return { bytes, encrypted: false, password: "" };
  let pw = "";
  let wrong = false;
  while (state === "password") {
    const got = await requestPassword(name, wrong);
    if (got === null) throw new OpenCancelled(name);
    pw = got;
    state = await probeEncryption(bytes, pw);
    wrong = state === "password";
  }
  if (state === "plain") return { bytes, encrypted: false, password: "" };
  return { bytes: await decryptPdf(bytes, pw), encrypted: true, password: pw };
}
