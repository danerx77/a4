import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, Lock } from "lucide-react";
import { METHOD_LABEL, METHOD_NOTE, type CryptoMethod, type EncryptOptions, type PasswordRequest } from "../lib/pdfCrypto";
import { Check, inputCls, selectCls } from "./printUi";
import { Modal, ghost, primary } from "./AppDialogs";

/** Okno „Plik jest chroniony hasłem” – otwiera się samo przy otwieraniu zaszyfrowanego PDF-a (zdarzenie pdfforge:password). */
export function PasswordPrompt() {
  const [req, setReq] = useState<PasswordRequest | null>(null);
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<PasswordRequest>).detail;
      setPw("");
      setReq(d);
    };
    window.addEventListener("pdfforge:password", on);
    return () => window.removeEventListener("pdfforge:password", on);
  }, []);
  if (!req) return null;
  const done = (v: string | null) => {
    req.resolve(v);
    setReq(null);
  };
  return (
    <Modal
      title="Plik chroniony hasłem"
      icon={<Lock size={18} />}
      width={440}
      onClose={() => done(null)}
      footer={
        <>
          <button className={ghost} onClick={() => done(null)}>
            Anuluj
          </button>
          <button className={primary} onClick={() => done(pw)} disabled={!pw}>
            <KeyRound size={14} /> Otwórz
          </button>
        </>
      }
    >
      <div className="text-[13px] text-[#333]">
        Plik <b className="break-all">{req.name}</b> jest zaszyfrowany. Podaj hasło do otwarcia (hasło użytkownika albo właściciela).
      </div>
      <div className="mt-3 flex items-center gap-2">
        <input
          autoFocus
          type={show ? "text" : "password"}
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && pw && done(pw)}
          placeholder="Hasło"
          autoComplete="off"
          className={`${inputCls} min-w-0 flex-1 ${req.wrong ? "!border-[#d7373f]" : ""}`}
        />
        <button type="button" onClick={() => setShow((v) => !v)} className="rounded-md p-2 text-[#666] hover:bg-[#eee]" title={show ? "Ukryj hasło" : "Pokaż hasło"} aria-label="Pokaż lub ukryj hasło">
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {req.wrong && <div className="mt-1.5 text-[12px] font-semibold text-[#d7373f]">Nieprawidłowe hasło – spróbuj jeszcze raz.</div>}
      <p className="mt-3 text-[11.5px] leading-snug text-[#888]">Hasło nie opuszcza komputera. Program pracuje na odszyfrowanej kopii w pamięci – oryginalny plik się nie zmienia.</p>
    </Modal>
  );
}

const lab = "text-[12.5px] text-[#333]";

/** Formularz szyfrowania: algorytm, hasła, uprawnienia (zapis z hasłem i drukarka PdfForge PDF). */
export function EncryptFields({ value, onChange, compact, onValid }: { value: EncryptOptions; onChange: (v: EncryptOptions) => void; compact?: boolean; onValid?: (ok: boolean) => void }) {
  const set = <K extends keyof EncryptOptions>(k: K, v: EncryptOptions[K]) => onChange({ ...value, [k]: v });
  const [show, setShow] = useState(false);
  const [again, setAgain] = useState(value.userPassword);
  const weak = value.method === "rc4-40" || value.method === "rc4-128";
  const bits40 = value.method === "rc4-40";
  const mismatch = !!value.userPassword && again !== value.userPassword;
  const valid = encryptValid(value, value.userPassword ? again : undefined);
  useEffect(() => {
    onValid?.(valid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valid]);
  return (
    <div className="space-y-2.5">
      <div>
        <div className="mb-0.5 text-[11px] font-bold uppercase tracking-wide text-[#888]">Algorytm szyfrowania</div>
        <select className={`${selectCls} w-full`} value={value.method} onChange={(e) => set("method", e.target.value as CryptoMethod)}>
          {(Object.keys(METHOD_LABEL) as CryptoMethod[]).map((m) => (
            <option key={m} value={m}>
              {METHOD_LABEL[m]}
            </option>
          ))}
        </select>
        <div className={`mt-0.5 text-[11.5px] leading-snug ${weak ? "text-[#b06f00]" : "text-[#777]"}`}>{METHOD_NOTE[value.method]}</div>
      </div>

      <div className={`grid gap-2 ${compact ? "grid-cols-1" : "grid-cols-2"}`}>
        <label className="block">
          <span className={lab}>Hasło do otwierania:</span>
          <input type={show ? "text" : "password"} className={`${inputCls} mt-0.5 w-full`} value={value.userPassword} onChange={(e) => set("userPassword", e.target.value)} autoComplete="new-password" placeholder="(puste = bez hasła do otwarcia)" />
        </label>
        <label className="block">
          <span className={lab}>Powtórz hasło:</span>
          <input type={show ? "text" : "password"} className={`${inputCls} mt-0.5 w-full ${mismatch ? "!border-[#d7373f]" : ""}`} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        </label>
        <label className="block">
          <span className={lab}>Hasło właściciela (uprawnienia):</span>
          <input type={show ? "text" : "password"} className={`${inputCls} mt-0.5 w-full`} value={value.ownerPassword} onChange={(e) => set("ownerPassword", e.target.value)} autoComplete="new-password" placeholder="(puste = losowe)" />
        </label>
        <div className="flex items-end pb-1">
          <Check checked={show} onChange={setShow}>
            Pokaż hasła
          </Check>
        </div>
      </div>
      {mismatch && <div className="text-[12px] font-semibold text-[#d7373f]">Hasła do otwierania nie są takie same.</div>}
      {!value.userPassword && <div className="text-[11.5px] leading-snug text-[#777]">Bez hasła do otwierania plik otworzy każdy, ale ograniczenia poniżej będą wymagały hasła właściciela.</div>}

      <div className="rounded-lg border border-[#e3e3e3] p-2.5">
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#888]">Uprawnienia</div>
        <div className={`grid gap-x-3 gap-y-1.5 ${compact ? "grid-cols-1" : "grid-cols-2"}`}>
          <label className="flex items-center gap-2">
            <span className={lab}>Drukowanie:</span>
            <select className={`${selectCls} !w-[150px]`} value={value.print} onChange={(e) => set("print", e.target.value as EncryptOptions["print"])}>
              <option value="full">Pełna jakość</option>
              {!bits40 && <option value="low">Niska rozdzielczość</option>}
              <option value="none">Zabronione</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className={lab}>Zmiany:</span>
            <select className={`${selectCls} !w-[190px]`} value={bits40 && value.modify !== "all" && value.modify !== "none" ? "none" : value.modify} onChange={(e) => set("modify", e.target.value as EncryptOptions["modify"])}>
              <option value="all">Dozwolone wszystkie</option>
              {!bits40 && <option value="annotate">Komentarze i pola formularza</option>}
              {!bits40 && <option value="form">Tylko wypełnianie formularzy</option>}
              {!bits40 && <option value="assembly">Składanie dokumentu (strony)</option>}
              <option value="none">Zabronione</option>
            </select>
          </label>
          <Check checked={value.extract} onChange={(v) => set("extract", v)}>
            Kopiowanie tekstu i obrazów
          </Check>
          <Check checked={value.accessibility && !bits40} disabled={bits40} onChange={(v) => set("accessibility", v)}>
            Czytniki ekranu (dostępność)
          </Check>
        </div>
      </div>
    </div>
  );
}

/** czy formularz jest gotowy do użycia */
export function encryptValid(o: EncryptOptions, again?: string): boolean {
  return !!(o.userPassword || o.ownerPassword) && (again === undefined || again === o.userPassword);
}
