import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileKey,
  KeyRound,
  Loader2,
  PenTool,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
  X,
} from "lucide-react";
import { useStore } from "../store";
import type { DocState } from "../lib/types";
import { getSource, pageDims } from "../lib/pdf";
import { buildPdf, downloadBytes } from "../lib/export";
import { registerUiFonts } from "../lib/pdfText";
import {
  addTrusted,
  certInfo,
  certToDerBytes,
  createSelfSigned,
  downloadFile,
  formatFp,
  loadIdentities,
  loadP12,
  loadTrusted,
  parseCertificate,
  pemToCert,
  removeIdentity,
  removeTrusted,
  renderStampPng,
  saveIdentity,
  scanSignatures,
  signPdf,
  storedIdentityBytes,
  type CertInfo,
  type SigReport,
  type StoredIdentity,
  type TrustedCert,
} from "../lib/signing";
import { PageFace } from "./PageFace";
import { TSA_PRESETS, addDocumentTimestamp } from "../lib/timestamp";
import { ANCHOR_COUNT, ANCHOR_GROUPS, builtinEnabled, listAnchors, setBuiltinEnabled } from "../lib/trustAnchors";
import { inputCls, selectCls } from "./printUi";

export type SignTab = "verify" | "sign" | "ids" | "trust";

const fmtDate = (ms?: number) =>
  ms ? new Date(ms).toLocaleString("pl-PL", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const fmtDay = (ms?: number) => (ms ? new Date(ms).toLocaleDateString("pl-PL") : "—");

const btn =
  "flex h-8 items-center gap-1.5 rounded-md border border-[#c9c9c9] bg-white px-2.5 text-[12.5px] font-semibold text-[#333] hover:bg-[#f3f3f3] disabled:cursor-not-allowed disabled:text-[#aaa]";
const btnPrimary =
  "flex h-9 items-center gap-2 rounded-full bg-[#1473e6] px-5 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#b9cfe9]";

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#888]">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-snug text-[#999]">{hint}</span>}
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* certificate viewer                                                   */
/* ------------------------------------------------------------------ */

function CertViewer({
  pem,
  trusted,
  onTrust,
  onUntrust,
  onClose,
}: {
  pem: string;
  trusted: boolean;
  onTrust: () => void;
  onUntrust: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"general" | "details" | "trust">("general");
  const cert = useMemo(() => pemToCert(pem), [pem]);
  const info = useMemo(() => certInfo(cert), [cert]);
  const now = Date.now();
  const expired = now > info.notAfter;
  const notYet = now < info.notBefore;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);

  const Row = ({ k, v }: { k: string; v: ReactNode }) => (
    <div className="grid grid-cols-[150px_1fr] gap-3 border-b border-[#f0f0f0] py-1.5 text-[12.5px]">
      <div className="font-semibold text-[#666]">{k}</div>
      <div className="min-w-0 break-words text-[#222]">{v || "—"}</div>
    </div>
  );
  const Dn = ({ d }: { d: CertInfo["subject"] }) => (
    <>
      <Row k="Nazwa (CN)" v={d.cn} />
      <Row k="Organizacja (O)" v={d.o} />
      <Row k="Jednostka (OU)" v={d.ou} />
      <Row k="E-mail" v={d.email} />
      <Row k="Kraj (C)" v={d.c} />
    </>
  );

  return (
    <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Podgląd certyfikatu">
        <div className="flex items-center gap-2 border-b border-[#e3e3e3] px-5 py-3">
          <FileKey size={18} className="text-[#1473e6]" />
          <h3 className="text-[15px] font-bold text-[#222]">Podgląd certyfikatu</h3>
          <button onClick={onClose} className="ml-auto rounded-md p-1 text-[#666] hover:bg-[#eee]" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>
        <div className="flex gap-1 border-b border-[#e3e3e3] bg-[#fafafa] px-4 pt-2">
          {(
            [
              ["general", "Ogólne"],
              ["details", "Szczegóły"],
              ["trust", "Zaufanie"],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              onClick={() => setTab(v)}
              className={`rounded-t-md px-4 py-1.5 text-[12.5px] font-semibold ${tab === v ? "border border-b-0 border-[#e3e3e3] bg-white text-[#1473e6]" : "text-[#666] hover:text-[#222]"}`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
          {tab === "general" && (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${trusted ? "bg-[#e3f5ea] text-[#1a7f37]" : "bg-[#fdf1dc] text-[#9a6200]"}`}>
                  {trusted ? "Zaufany certyfikat" : "Niezaufany certyfikat"}
                </span>
                {info.selfSigned && <span className="rounded-full bg-[#eef1f6] px-2.5 py-0.5 text-[11.5px] font-bold text-[#556]">samopodpisany</span>}
                {(expired || notYet) && <span className="rounded-full bg-[#fde7e7] px-2.5 py-0.5 text-[11.5px] font-bold text-[#b42318]">{expired ? "wygasł" : "jeszcze nieważny"}</span>}
              </div>
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#888]">Wystawiony dla</div>
              <Dn d={info.subject} />
              <div className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-wide text-[#888]">Wystawiony przez</div>
              <Dn d={info.issuer} />
              <div className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-wide text-[#888]">Ważność</div>
              <Row k="Od" v={fmtDate(info.notBefore)} />
              <Row k="Do" v={fmtDate(info.notAfter)} />
            </>
          )}
          {tab === "details" && (
            <>
              <Row k="Numer seryjny" v={<span className="font-mono text-[11.5px]">{info.serial}</span>} />
              <Row k="Algorytm podpisu" v={info.sigAlg} />
              <Row k="Klucz publiczny" v={`${info.keyAlg} ${info.keyBits ? `(${info.keyBits} bitów)` : ""}`} />
              <Row k="Użycie klucza" v={info.keyUsage.join(", ")} />
              <Row k="Urząd certyfikacji" v={info.isCA ? "Tak" : "Nie"} />
              <Row k="Odcisk SHA-256" v={<span className="break-all font-mono text-[11px]">{formatFp(info.fp)}</span>} />
              <Row k="Odcisk SHA-1" v={<span className="break-all font-mono text-[11px]">{formatFp(info.sha1)}</span>} />
              <Row k="Pełna nazwa" v={info.subject.text} />
              <Row k="Wystawca" v={info.issuer.text} />
            </>
          )}
          {tab === "trust" && (
            <div className="text-[13px] leading-relaxed text-[#333]">
              <div className={`mb-3 flex items-start gap-3 rounded-xl p-3 ${trusted ? "bg-[#eaf7ef]" : "bg-[#fff6e6]"}`}>
                {trusted ? <ShieldCheck className="mt-0.5 shrink-0 text-[#1a7f37]" size={20} /> : <AlertTriangle className="mt-0.5 shrink-0 text-[#b06f00]" size={20} />}
                <div>
                  <b>{trusted ? "Ten certyfikat jest zaufany." : "Ten certyfikat nie jest zaufany."}</b>
                  <div className="text-[12.5px] text-[#555]">
                    {trusted
                      ? "Podpisy złożone tym certyfikatem (oraz certyfikatami przez niego wystawionymi) są pokazywane jako zaufane."
                      : "Podpisy z tym certyfikatem są poprawne technicznie, ale tożsamość podpisującego jest oznaczona jako nieznana."}
                  </div>
                </div>
              </div>
              <p className="mb-3 text-[12.5px] text-[#666]">
                Zaufanie ustawiasz tylko lokalnie – lista zaufanych certyfikatów jest zapisana w tej przeglądarce / aplikacji. Dodawaj wyłącznie certyfikaty, których pochodzenie znasz (sprawdź odcisk SHA-256 z
                podpisującym).
              </p>
              {trusted ? (
                <button className={btn} onClick={onUntrust}>
                  <Trash2 size={14} /> Usuń z zaufanych certyfikatów
                </button>
              ) : (
                <button className={btnPrimary} onClick={onTrust}>
                  <ShieldCheck size={15} /> Dodaj do zaufanych certyfikatów
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-[#e3e3e3] px-5 py-3">
          <div className="flex gap-2">
            <button className={btn} onClick={() => downloadFile(`${info.subject.cn || "certyfikat"}.cer`, certToDerBytes(cert), "application/pkix-cert")}>
              <Download size={14} /> Eksportuj (.cer)
            </button>
            <button className={btn} onClick={() => downloadFile(`${info.subject.cn || "certyfikat"}.pem`, info.pem, "application/x-pem-file")}>
              <Download size={14} /> PEM
            </button>
          </div>
          <button onClick={onClose} className="h-8 rounded-full px-5 text-[13px] font-semibold text-[#444] hover:bg-[#eee]">
            Zamknij
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* visible signature placement                                          */
/* ------------------------------------------------------------------ */

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function StampPlacer({ doc, pageNo, rect, onRect, label }: { doc: DocState; pageNo: number; rect: Rect; onRect: (r: Rect) => void; label: string }) {
  const page = doc.pages[pageNo - 1];
  const d = pageDims(page);
  const W = 250;
  const H = Math.round((d.h * W) / d.w);
  const drag = useRef<{ mode: "move" | "size"; sx: number; sy: number; r: Rect } | null>(null);

  const down = (mode: "move" | "size") => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, sx: e.clientX, sy: e.clientY, r: rect };
  };
  const move = (e: React.PointerEvent) => {
    const s = drag.current;
    if (!s) return;
    const dx = (e.clientX - s.sx) / W;
    const dy = (e.clientY - s.sy) / H;
    if (s.mode === "move") onRect({ ...s.r, x: Math.max(0, Math.min(1 - s.r.w, s.r.x + dx)), y: Math.max(0, Math.min(1 - s.r.h, s.r.y + dy)) });
    else onRect({ ...s.r, w: Math.max(0.1, Math.min(1 - s.r.x, s.r.w + dx)), h: Math.max(0.04, Math.min(1 - s.r.y, s.r.h + dy)) });
  };
  const up = () => (drag.current = null);

  return (
    <div className="relative select-none shadow-[0_1px_6px_rgba(0,0,0,0.3)]" style={{ width: W, height: H }} onPointerMove={move} onPointerUp={up}>
      <PageFace page={page} width={W} />
      <div
        onPointerDown={down("move")}
        className="absolute cursor-move overflow-hidden border-2 border-[#1473e6] bg-[#1473e6]/15 p-0.5 text-[8px] font-semibold leading-tight text-[#0b3d80]"
        style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
      >
        {label}
        <div onPointerDown={down("size")} className="absolute bottom-0 right-0 h-3 w-3 cursor-nwse-resize bg-[#1473e6]" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* main dialog                                                          */
/* ------------------------------------------------------------------ */

interface ExtraFile {
  name: string;
  bytes: Uint8Array;
}

export function SignaturesDialog({ doc, initialTab = "verify", onClose }: { doc: DocState | null; initialTab?: SignTab; onClose: () => void }) {
  const store = useStore();
  const [tab, setTab] = useState<SignTab>(initialTab);
  const [trusted, setTrusted] = useState<TrustedCert[]>(() => loadTrusted());
  const [ids, setIds] = useState<StoredIdentity[]>(() => loadIdentities());
  const [extra, setExtra] = useState<ExtraFile[]>([]);
  const [viewPem, setViewPem] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  const fileVerify = useRef<HTMLInputElement>(null);
  const fileTrust = useRef<HTMLInputElement>(null);
  const fileP12 = useRef<HTMLInputElement>(null);
  const fileSignP12 = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, busy]);
  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(""), 4500);
    return () => window.clearTimeout(t);
  }, [msg]);

  const trustedSet = useMemo(() => new Set(trusted.map((t) => t.fp)), [trusted]);

  /* ---------------- verify ---------------- */
  const sources = useMemo(() => {
    const out: ExtraFile[] = [];
    const seen = new Set<string>();
    doc?.pages.forEach((p) => {
      if (!p.src || seen.has(p.src)) return;
      seen.add(p.src);
      const s = getSource(p.src);
      if (s) out.push({ name: s.name, bytes: s.bytes });
    });
    return [...out, ...extra];
  }, [doc, extra]);

  const reports = useMemo(() => sources.map((s) => ({ file: s, sigs: scanSignatures(s.bytes, trusted) })), [sources, trusted]);

  const trustCert = (pem: string, name: string) => {
    setTrusted(addTrusted(pemToCert(pem)));
    setMsg(`Dodano „${name}” do zaufanych certyfikatów.`);
  };
  const untrustCert = (fp: string, name: string) => {
    setTrusted(removeTrusted(fp));
    setMsg(`Usunięto „${name}” z zaufanych certyfikatów.`);
  };

  const pickVerify = async (f: File) => {
    const bytes = new Uint8Array(await f.arrayBuffer());
    setExtra((x) => [...x, { name: f.name, bytes }]);
  };

  /* ---------------- sign ---------------- */
  const [idSel, setIdSel] = useState<string>(() => loadIdentities()[0]?.id ?? "file");
  const [p12File, setP12File] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [location, setLocation] = useState("");
  const [contact, setContact] = useState("");
  const [visible, setVisible] = useState(true);
  // format podpisu, podpis certyfikujący (DocMDP), znacznik czasu RFC 3161
  const [fmt, setFmt] = useState<"pkcs7" | "pades">("pkcs7");
  const [certify, setCertify] = useState<0 | 1 | 2 | 3>(0);
  const [useTs, setUseTs] = useState(false);
  const [tsaPreset, setTsaPreset] = useState(TSA_PRESETS[0].url);
  const [tsaCustom, setTsaCustom] = useState(() => (typeof localStorage !== "undefined" ? localStorage.getItem("pdfforge.tsa") ?? "" : ""));
  const tsaUrl = tsaPreset || tsaCustom.trim();
  const [pageNo, setPageNo] = useState(1);
  const [rect, setRect] = useState<Rect>({ x: 0.5, y: 0.86, w: 0.44, h: 0.1 });
  const [result, setResult] = useState<{ name: string; bytes: Uint8Array } | null>(null);

  const idCurrent = ids.find((i) => i.id === idSel);
  useEffect(() => {
    if (idSel !== "file" && !ids.some((i) => i.id === idSel)) setIdSel(ids[0]?.id ?? "file");
  }, [ids, idSel]);

  const stampLines = (name: string) => [
    `Podpisano cyfrowo przez: ${name}`,
    `Data: ${fmtDate(Date.now())}`,
    ...(reason ? [`Powód: ${reason}`] : []),
    ...(location ? [`Miejsce: ${location}`] : []),
  ];

  const doSign = async () => {
    if (!doc) return;
    setErr("");
    setResult(null);
    setBusy("sign");
    try {
      await new Promise((r) => setTimeout(r, 40));
      const bytes = idSel === "file" ? p12File?.bytes : idCurrent && storedIdentityBytes(idCurrent);
      if (!bytes) throw new Error("Wybierz certyfikat podpisujący (plik .p12 / .pfx lub zapisaną tożsamość).");
      const identity = loadP12(bytes, password);
      await registerUiFonts();
      const pdfBytes = await buildPdf(doc);
      let vis = null;
      if (visible) {
        const page = doc.pages[pageNo - 1];
        const d = pageDims(page);
        const info = certInfo(identity.cert);
        const png = await renderStampPng(stampLines(info.subject.cn || info.subject.text), rect.w * d.w, rect.h * d.h);
        vis = { page: pageNo - 1, ...rect, png };
      }
      if (useTs && !tsaUrl) throw new Error("Podaj adres serwera znacznika czasu (TSA).");
      if (useTs && tsaPreset === "") localStorage.setItem("pdfforge.tsa", tsaCustom.trim());
      const signed = await signPdf(pdfBytes, identity, {
        reason,
        location,
        contact,
        visible: vis,
        pades: fmt === "pades",
        certify: certify || undefined,
        timestampUrl: useTs ? tsaUrl : undefined,
      });
      const name = doc.name.replace(/\.pdf$/i, "") + "-podpisany.pdf";
      setResult({ name, bytes: signed });
      setExtra((x) => [...x.filter((e) => e.name !== name), { name, bytes: signed }]);
      setPassword("");
    } catch (e) {
      setErr((e as Error).message || "Nie udało się podpisać dokumentu.");
    } finally {
      setBusy("");
    }
  };

  const doDocTimestamp = async () => {
    if (!result) return;
    setErr("");
    if (!tsaUrl) return setErr("Podaj adres serwera znacznika czasu (TSA).");
    setBusy("ts");
    try {
      const r = await addDocumentTimestamp(result.bytes, tsaUrl);
      const name = result.name.replace(/\.pdf$/i, "") + "-znacznik.pdf";
      setResult({ name, bytes: r.bytes });
      setExtra((x) => [...x.filter((e) => e.name !== name), { name, bytes: r.bytes }]);
    } catch (e) {
      setErr((e as Error).message || "Nie udało się dodać znacznika czasu.");
    } finally {
      setBusy("");
    }
  };

  /* ---------------- identities ---------------- */
  const [newOpen, setNewOpen] = useState(false);
  const [nc, setNc] = useState({ name: "", org: "", email: "", country: "PL", years: 5, password: "", password2: "", trust: true, backup: true });
  const [importFile, setImportFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [importPw, setImportPw] = useState("");

  const create = async () => {
    setErr("");
    if (!nc.name.trim()) return setErr("Podaj imię i nazwisko (nazwę podpisującego).");
    if (nc.password.length < 4) return setErr("Hasło do certyfikatu musi mieć co najmniej 4 znaki.");
    if (nc.password !== nc.password2) return setErr("Hasła nie są takie same.");
    setBusy("create");
    try {
      await new Promise((r) => setTimeout(r, 60));
      const { identity, p12 } = createSelfSigned({ name: nc.name.trim(), org: nc.org.trim(), email: nc.email.trim(), country: nc.country.trim(), years: nc.years, password: nc.password });
      const list = saveIdentity(p12, identity.cert);
      setIds(list);
      setIdSel(list.find((i) => i.fp === certInfo(identity.cert).fp)?.id ?? idSel);
      if (nc.trust) setTrusted(addTrusted(identity.cert));
      if (nc.backup) downloadFile(`${nc.name.trim().replace(/[\\/:*?"<>|]+/g, "_")}.p12`, p12, "application/x-pkcs12");
      setMsg(`Utworzono certyfikat „${nc.name.trim()}”.${nc.backup ? " Kopię zapasową (.p12) pobrano na dysk." : ""}`);
      setNewOpen(false);
      setNc({ ...nc, password: "", password2: "" });
    } catch (e) {
      setErr((e as Error).message || "Nie udało się utworzyć certyfikatu.");
    } finally {
      setBusy("");
    }
  };

  const doImport = () => {
    setErr("");
    if (!importFile) return;
    try {
      const id = loadP12(importFile.bytes, importPw);
      setIds(saveIdentity(importFile.bytes, id.cert));
      setMsg(`Zaimportowano certyfikat „${certInfo(id.cert).subject.cn}”.`);
      setImportFile(null);
      setImportPw("");
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const importCert = async (f: File) => {
    setErr("");
    try {
      const cert = parseCertificate(new Uint8Array(await f.arrayBuffer()));
      setTrusted(addTrusted(cert));
      setMsg(`Dodano „${certInfo(cert).subject.cn || f.name}” do zaufanych certyfikatów.`);
    } catch {
      setErr("Nie można odczytać certyfikatu (obsługiwane: .cer, .crt, .pem).");
    }
  };

  const tabs: { id: SignTab; label: string; icon: ReactNode }[] = [
    { id: "verify", label: "Podpisy w dokumencie", icon: <BadgeCheck size={15} /> },
    { id: "sign", label: "Podpisz dokument", icon: <PenTool size={15} /> },
    { id: "ids", label: "Moje certyfikaty", icon: <KeyRound size={15} /> },
    { id: "trust", label: "Zaufane certyfikaty", icon: <ShieldCheck size={15} /> },
  ];

  const statusUi = {
    valid: { icon: <CheckCircle2 size={22} className="text-[#1a7f37]" />, bg: "bg-[#f0faf3] border-[#bfe5cb]", label: "Podpis ważny" },
    unknown: { icon: <AlertTriangle size={22} className="text-[#b06f00]" />, bg: "bg-[#fffaf0] border-[#f0dba6]", label: "Podpis poprawny – podpisujący nieznany" },
    invalid: { icon: <XCircle size={22} className="text-[#c0392b]" />, bg: "bg-[#fff5f4] border-[#f0c0bb]", label: "Podpis nieprawidłowy" },
  } as const;

  const [openSigs, setOpenSigs] = useState<Set<string>>(new Set());
  const sigCard = (r: SigReport, k: string) => {
    const ui = statusUi[r.status];
    const open = openSigs.has(k);
    const setOpen = (fn: (v: boolean) => boolean) =>
      setOpenSigs((cur) => {
        const n = new Set(cur);
        if (fn(open)) n.add(k);
        else n.delete(k);
        return n;
      });
    return (
      <div className={`rounded-xl border p-3.5 ${ui.bg}`}>
        <div className="flex items-start gap-3">
          <div className="mt-0.5 shrink-0">{ui.icon}</div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[14px] font-bold text-[#222]">{r.signerName}</span>
              <span className="text-[11.5px] font-semibold text-[#777]">{ui.label}</span>
            </div>
            <div className="mt-0.5 text-[12.5px] leading-snug text-[#444]">{r.summary}</div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[11.5px] text-[#666]">
              <span>Data: {fmtDate(r.signedAt)}</span>
              {r.reason && <span>Powód: {r.reason}</span>}
              {r.location && <span>Miejsce: {r.location}</span>}
              {r.digestAlg && <span>Skrót: {r.digestAlg}</span>}
            </div>
            <div className="mt-0.5 text-[11.5px] text-[#666]">Rodzaj: {r.formatLabel}</div>
            <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[11.5px] text-[#666]">
              {r.certKind && <span>Typ: {r.certKind}</span>}
              {r.padesLevel && <span>Poziom: {r.padesLevel}</span>}
              {r.sigAlgName && <span>Algorytm: {r.sigAlgName}</span>}
              {r.provider && <span>Dostawca: {r.provider}</span>}
            </div>
            {r.trustSource === "builtin" && r.anchor && (
              <div className="mt-1 rounded-md bg-[#eaf7ee] px-2 py-1 text-[11.5px] text-[#17562b]">
                Zaufany przez wbudowaną listę: <b>{r.anchor.name}</b> – {r.anchor.label}.
              </div>
            )}
            {r.trustSource === "user" && <div className="mt-1 text-[11.5px] text-[#17562b]">Zaufany z Twojej listy zaufanych certyfikatów.</div>}
            {r.timestamp && <div className="mt-1 text-[11.5px] text-[#555]">To znacznik czasu dokumentu – potwierdza datę, nie wpływa na ogólny status podpisów.</div>}
            {r.cert?.selfSigned && r.trust !== "trusted" && <div className="mt-1 text-[11.5px] text-[#9a6200]">Certyfikat samopodpisany – to normalne dla własnych certyfikatów.</div>}
            {r.expiredNow && <div className="mt-1 text-[11.5px] text-[#777]">Certyfikat podpisującego wygasł (podpis mógł być ważny w chwili podpisywania).</div>}
            <div className="mt-2.5 flex flex-wrap gap-2">
              {r.cert && r.trust !== "trusted" && (
                <button className={`${btn} !border-[#1473e6] !text-[#1473e6]`} onClick={() => trustCert(r.cert!.pem, r.signerName)}>
                  <ShieldCheck size={14} /> Dodaj do zaufanych certyfikatów
                </button>
              )}
              {r.cert && r.trust === "trusted" && (
                <button className={btn} onClick={() => untrustCert((r.trustedBy ?? r.cert!).fp, r.trustedBy?.subject.cn || r.signerName)}>
                  <Trash2 size={14} /> Usuń zaufanie
                </button>
              )}
              {r.cert && (
                <button className={btn} onClick={() => setViewPem(r.cert!.pem)}>
                  <Eye size={14} /> Pokaż certyfikat…
                </button>
              )}
              {r.cert && (
                <button className={btn} onClick={() => downloadFile(`${r.cert!.subject.cn || "certyfikat"}.cer`, certToDerBytes(pemToCert(r.cert!.pem)), "application/pkix-cert")}>
                  <Download size={14} /> Eksportuj certyfikat…
                </button>
              )}
              <button className={btn} onClick={() => setOpen((v) => !v)}>
                {open ? "Ukryj szczegóły" : "Szczegóły"}
              </button>
            </div>
            {open && (
              <div className="mt-3 rounded-lg bg-white/70 p-3 text-[12px] leading-relaxed text-[#444]">
                <div>
                  <b>Integralność:</b> {r.integrityNote || "—"}
                </div>
                <div>
                  <b>Zakres podpisu:</b> {r.coversAll ? "cały dokument" : r.laterRevisions ? "wcześniejsza wersja (dokument podpisano lub zmieniono później)" : "część dokumentu"}
                </div>
                <div>
                  <b>Ważność certyfikatu w chwili podpisu:</b> {r.validAtSigning ? "tak" : "nie"}
                </div>
                <div className="mt-1">
                  <b>Ścieżka certyfikacji:</b>
                  <ol className="ml-4 list-decimal">
                    {r.chain.map((c) => (
                      <li key={c.fp}>
                        {c.subject.cn || c.subject.text} {trustedSet.has(c.fp) && <span className="font-semibold text-[#1a7f37]">(zaufany)</span>}
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="mt-1 text-[#888]">Nie sprawdzono unieważnienia certyfikatu (CRL / OCSP) – wymagałoby to połączenia z internetem.</div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/45 p-3" onMouseDown={() => !busy && onClose()}>
      <div className="flex h-[90vh] w-full max-w-[1020px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Podpisy cyfrowe i certyfikaty">
        <div className="flex items-center gap-2 border-b border-[#e3e3e3] px-5 py-3">
          <BadgeCheck size={19} className="text-[#8a3ffc]" />
          <div>
            <h2 className="text-[15px] font-bold leading-tight text-[#222]">Podpisy cyfrowe i certyfikaty</h2>
            <div className="text-[11.5px] text-[#777]">{doc ? doc.name : "Brak otwartego dokumentu"} · weryfikacja, podpisywanie i lista zaufanych certyfikatów</div>
          </div>
          <button onClick={onClose} disabled={!!busy} className="ml-auto rounded-md p-1 text-[#666] hover:bg-[#eee] disabled:opacity-40" aria-label="Zamknij">
            <X size={16} />
          </button>
        </div>

        <div className="flex gap-1 border-b border-[#e3e3e3] bg-[#f6f6f6] px-4 pt-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id);
                setErr("");
              }}
              className={`flex items-center gap-1.5 rounded-t-lg px-4 py-2 text-[12.5px] font-semibold ${tab === t.id ? "border border-b-0 border-[#e3e3e3] bg-white text-[#8a3ffc]" : "text-[#666] hover:text-[#222]"}`}
            >
              {t.icon} {t.label}
              {t.id === "trust" && <span className="rounded-full bg-[#e6e6e6] px-1.5 text-[10.5px] text-[#555]">{trusted.length}</span>}
            </button>
          ))}
        </div>

        {(msg || err) && (
          <div className={`px-5 py-2 text-[12.5px] font-semibold ${err ? "bg-[#fff0ee] text-[#b42318]" : "bg-[#eaf7ef] text-[#1a7f37]"}`}>{err || msg}</div>
        )}

        <div className="min-h-0 flex-1 overflow-auto bg-white px-5 py-4">
          {/* ---------------------------------- verify ---------------------------------- */}
          {tab === "verify" && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-2">
                <button className={btn} onClick={() => fileVerify.current?.click()}>
                  <Upload size={14} /> Sprawdź podpisy w innym pliku PDF…
                </button>
                <input
                  ref={fileVerify}
                  type="file"
                  accept="application/pdf,.pdf"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void pickVerify(f);
                  }}
                />
                <span className="text-[12px] text-[#888]">Pokazane są podpisy zapisane w oryginalnych plikach otwartych w tym dokumencie.</span>
              </div>
              {!reports.length && <div className="py-10 text-center text-[13px] text-[#888]">Otwórz plik PDF lub wybierz plik do sprawdzenia.</div>}
              {reports.map((rp, i) => (
                <section key={rp.file.name + i}>
                  <div className="mb-2 flex items-center gap-2 text-[13px] font-bold text-[#222]">
                    {rp.file.name}
                    <span className="rounded-full bg-[#eee] px-2 py-0.5 text-[11px] font-semibold text-[#666]">{rp.sigs.length ? `podpisów: ${rp.sigs.length}` : "brak podpisów"}</span>
                  </div>
                  {rp.sigs.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#d6d6d6] p-4 text-[12.5px] text-[#777]">
                      Ten plik nie zawiera podpisów cyfrowych. Aby go podpisać, przejdź do zakładki „Podpisz dokument”.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {rp.sigs.map((r) => (
                        <div key={r.index}>{sigCard(r, `${i}-${r.index}`)}</div>
                      ))}
                    </div>
                  )}
                </section>
              ))}
              <div className="rounded-lg bg-[#f4f6fa] p-3 text-[12px] leading-snug text-[#5a6b85]">
                <b className="text-[#27508a]">Jak to działa:</b> podpis jest „poprawny”, gdy dokument nie został zmieniony i podpis pasuje do certyfikatu. Jest „zaufany”, gdy certyfikat podpisującego (lub
                wystawcy) znajduje się na liście zaufanych certyfikatów – użyj przycisku „Dodaj do zaufanych certyfikatów”.
              </div>
            </div>
          )}

          {/* ----------------------------------- sign ----------------------------------- */}
          {tab === "sign" && !doc && <div className="py-10 text-center text-[13px] text-[#888]">Otwórz dokument PDF, aby go podpisać.</div>}
          {tab === "sign" && doc && (
            <div className="grid grid-cols-[minmax(0,1fr)_290px] gap-6">
              <div className="flex flex-col gap-4">
                <div className="rounded-lg bg-[#f4f6fa] p-3 text-[12px] leading-snug text-[#5a6b85]">
                  Podpisany zostanie dokument <b>„{doc.name}”</b> razem ze wszystkimi bieżącymi zmianami (strony, teksty, nagłówek i stopka). Wynik zapisze się jako nowy plik – oryginał pozostaje bez zmian.
                </div>
                <Field label="Certyfikat podpisujący">
                  <select className={selectCls} value={idSel} onChange={(e) => setIdSel(e.target.value)}>
                    {ids.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} (ważny do {fmtDay(i.notAfter)})
                      </option>
                    ))}
                    <option value="file">Plik certyfikatu z dysku (.p12 / .pfx)…</option>
                  </select>
                </Field>
                {idSel === "file" && (
                  <div className="flex items-center gap-2">
                    <button className={btn} onClick={() => fileSignP12.current?.click()}>
                      <Upload size={14} /> Wybierz plik…
                    </button>
                    <span className="truncate text-[12.5px] text-[#555]">{p12File ? p12File.name : "nie wybrano pliku"}</span>
                    <input
                      ref={fileSignP12}
                      type="file"
                      accept=".p12,.pfx,application/x-pkcs12"
                      hidden
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) setP12File({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
                      }}
                    />
                  </div>
                )}
                {!ids.length && idSel !== "file" && (
                  <div className="text-[12.5px] text-[#9a6200]">
                    Nie masz jeszcze certyfikatu.{" "}
                    <button className="font-semibold text-[#1473e6] underline" onClick={() => { setTab("ids"); setNewOpen(true); }}>
                      Utwórz własny certyfikat
                    </button>{" "}
                    albo wskaż plik .p12.
                  </div>
                )}
                <Field label="Hasło do certyfikatu">
                  <input type="password" className={`${inputCls} w-full`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" onKeyDown={(e) => e.key === "Enter" && void doSign()} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Powód podpisu (opcjonalnie)">
                    <input className={`${inputCls} w-full`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="np. Zatwierdzam treść" />
                  </Field>
                  <Field label="Miejsce (opcjonalnie)">
                    <input className={`${inputCls} w-full`} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="np. Kraków" />
                  </Field>
                </div>
                <Field label="Dane kontaktowe (opcjonalnie)">
                  <input className={`${inputCls} w-full`} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="e-mail lub telefon" />
                </Field>
                <div className="space-y-2 rounded-lg border border-[#d9dee7] bg-[#f7f9fc] p-3">
                  <div className="text-[12px] font-bold uppercase tracking-wide text-[#555]">Format podpisu i znacznik czasu</div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Format podpisu">
                      <select className={`${selectCls} w-full`} value={fmt} onChange={(e) => setFmt(e.target.value as "pkcs7" | "pades")}>
                        <option value="pkcs7">PKCS#7 (adbe.pkcs7.detached)</option>
                        <option value="pades">PAdES (ETSI.CAdES.detached, signing-certificate-v2)</option>
                      </select>
                    </Field>
                    <Field label="Podpis certyfikujący (DocMDP)">
                      <select className={`${selectCls} w-full`} value={certify} onChange={(e) => setCertify(Number(e.target.value) as 0 | 1 | 2 | 3)}>
                        <option value={0}>Zwykły podpis (zatwierdzający)</option>
                        <option value={1}>Certyfikujący – zmiany niedozwolone</option>
                        <option value={2}>Certyfikujący – dozwolone wypełnianie formularzy</option>
                        <option value={3}>Certyfikujący – formularze, podpisy i komentarze</option>
                      </select>
                    </Field>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#222]">
                    <input type="checkbox" className="accent-[#1473e6]" checked={useTs} onChange={(e) => setUseTs(e.target.checked)} />
                    Dodaj znacznik czasu RFC 3161 do podpisu (PAdES-B-T) – wymaga połączenia z serwerem TSA
                  </label>
                  {(useTs || result) && (
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Serwer znacznika czasu (TSA)">
                        <select className={`${selectCls} w-full`} value={tsaPreset} onChange={(e) => setTsaPreset(e.target.value)}>
                          {TSA_PRESETS.map((t) => (
                            <option key={t.label} value={t.url}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Adres TSA">
                        <input className={`${inputCls} w-full`} value={tsaPreset || tsaCustom} disabled={!!tsaPreset} onChange={(e) => setTsaCustom(e.target.value)} placeholder="https://…" />
                      </Field>
                    </div>
                  )}
                  {certify > 0 && <div className="text-[11.5px] text-[#777]">Podpis certyfikujący musi być pierwszym podpisem w dokumencie. Poziom 1 blokuje wszelkie późniejsze zmiany.</div>}
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#222]">
                  <input type="checkbox" className="accent-[#1473e6]" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
                  Pokaż podpis na stronie (widoczna pieczęć)
                </label>
                {visible && (
                  <div className="flex items-center gap-3 text-[12.5px] text-[#555]">
                    Strona:
                    <input type="number" min={1} max={doc.pages.length} value={pageNo} onChange={(e) => setPageNo(Math.max(1, Math.min(doc.pages.length, Number(e.target.value) || 1)))} className={`${inputCls} w-20`} />
                    z {doc.pages.length}
                    <button className={btn} onClick={() => setPageNo(doc.pages.length)}>
                      Ostatnia
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button className={btnPrimary} onClick={() => void doSign()} disabled={!!busy || (idSel === "file" ? !p12File : !idCurrent) || !password}>
                    {busy === "sign" ? <Loader2 size={15} className="animate-spin" /> : <PenTool size={15} />} Podpisz dokument
                  </button>
                </div>
                {result && (
                  <div className="rounded-xl border border-[#bfe5cb] bg-[#f0faf3] p-3.5">
                    <div className="flex items-center gap-2 text-[13px] font-bold text-[#1a7f37]">
                      <CheckCircle2 size={18} /> Dokument podpisany
                    </div>
                    <div className="mt-1 text-[12.5px] text-[#444]">{result.name}</div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button className={btnPrimary} onClick={() => downloadBytes(result.name, result.bytes)}>
                        <Download size={15} /> Pobierz podpisany PDF
                      </button>
                      <button className={btn} onClick={() => setTab("verify")}>
                        <BadgeCheck size={14} /> Sprawdź podpis
                      </button>
                      <button
                        className={btn}
                        onClick={() => {
                          void store.openFiles([new File([result.bytes as BlobPart], result.name, { type: "application/pdf" })]);
                          onClose();
                        }}
                      >
                        Otwórz w nowej karcie
                      </button>
                      <button className={btn} disabled={busy === "ts"} onClick={() => void doDocTimestamp()} title="Dodaje przyrostowo dokumentowy znacznik czasu (ETSI.RFC3161) – podpisy zostają nienaruszone">
                        {busy === "ts" ? <Loader2 size={14} className="animate-spin" /> : <Clock size={14} />} Dodaj znacznik czasu dokumentu (RFC 3161)
                      </button>
                    </div>
                    <div className="mt-2 text-[11.5px] text-[#777]">Uwaga: edycja podpisanego pliku (np. w PdfForge) unieważnia podpis – podpisuj dokument jako ostatni krok.</div>
                  </div>
                )}
              </div>
              <div>
                {visible ? (
                  <>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#888]">Położenie podpisu – przeciągnij ramkę</div>
                    <StampPlacer doc={doc} pageNo={pageNo} rect={rect} onRect={setRect} label="Podpisano cyfrowo" />
                    <div className="mt-2 text-[11.5px] text-[#888]">Rozmiar zmienisz uchwytem w prawym dolnym rogu ramki.</div>
                  </>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#d6d6d6] p-4 text-[12.5px] leading-snug text-[#777]">Podpis niewidoczny – dokument zostanie podpisany, a informacja o podpisie pojawi się w panelu podpisów czytnika PDF.</div>
                )}
              </div>
            </div>
          )}

          {/* ------------------------------------ ids ----------------------------------- */}
          {tab === "ids" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <button className={btnPrimary} onClick={() => setNewOpen((v) => !v)}>
                  <Plus size={15} /> Utwórz własny certyfikat
                </button>
                <button className={`${btn} !h-9`} onClick={() => fileP12.current?.click()}>
                  <Upload size={14} /> Importuj plik .p12 / .pfx…
                </button>
                <input
                  ref={fileP12}
                  type="file"
                  accept=".p12,.pfx,application/x-pkcs12"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) setImportFile({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
                  }}
                />
              </div>

              {importFile && (
                <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[#e3e3e3] bg-[#fafafa] p-3">
                  <div className="text-[12.5px] font-semibold text-[#333]">{importFile.name}</div>
                  <Field label="Hasło do pliku">
                    <input type="password" className={`${inputCls} w-52`} value={importPw} onChange={(e) => setImportPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && doImport()} autoComplete="off" />
                  </Field>
                  <button className={btnPrimary} onClick={doImport}>
                    Importuj
                  </button>
                  <button className={btn} onClick={() => setImportFile(null)}>
                    Anuluj
                  </button>
                </div>
              )}

              {newOpen && (
                <div className="rounded-xl border border-[#e3e3e3] bg-[#fafafa] p-4">
                  <div className="mb-3 text-[13px] font-bold text-[#222]">Nowy certyfikat podpisujący (samopodpisany, RSA 2048)</div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Imię i nazwisko *">
                      <input className={`${inputCls} w-full`} value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} placeholder="Jan Kowalski" />
                    </Field>
                    <Field label="Organizacja">
                      <input className={`${inputCls} w-full`} value={nc.org} onChange={(e) => setNc({ ...nc, org: e.target.value })} />
                    </Field>
                    <Field label="E-mail">
                      <input className={`${inputCls} w-full`} value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Kraj (2 litery)">
                        <input className={`${inputCls} w-full`} maxLength={2} value={nc.country} onChange={(e) => setNc({ ...nc, country: e.target.value })} />
                      </Field>
                      <Field label="Ważny (lat)">
                        <input type="number" min={1} max={30} className={`${inputCls} w-full`} value={nc.years} onChange={(e) => setNc({ ...nc, years: Number(e.target.value) || 1 })} />
                      </Field>
                    </div>
                    <Field label="Hasło do certyfikatu *" hint="Zapamiętaj je – będzie potrzebne przy każdym podpisywaniu.">
                      <input type="password" className={`${inputCls} w-full`} value={nc.password} onChange={(e) => setNc({ ...nc, password: e.target.value })} autoComplete="new-password" />
                    </Field>
                    <Field label="Powtórz hasło *">
                      <input type="password" className={`${inputCls} w-full`} value={nc.password2} onChange={(e) => setNc({ ...nc, password2: e.target.value })} autoComplete="new-password" />
                    </Field>
                  </div>
                  <div className="mt-3 flex flex-col gap-1 text-[12.5px] text-[#333]">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input type="checkbox" className="accent-[#1473e6]" checked={nc.trust} onChange={(e) => setNc({ ...nc, trust: e.target.checked })} />
                      Dodaj ten certyfikat do zaufanych (moje podpisy będą pokazywane jako zaufane)
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input type="checkbox" className="accent-[#1473e6]" checked={nc.backup} onChange={(e) => setNc({ ...nc, backup: e.target.checked })} />
                      Pobierz kopię zapasową (.p12) – przyda się do podpisywania na innym komputerze
                    </label>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button className={btnPrimary} onClick={() => void create()} disabled={!!busy}>
                      {busy === "create" && <Loader2 size={15} className="animate-spin" />} Utwórz certyfikat
                    </button>
                    <button className={btn} onClick={() => setNewOpen(false)}>
                      Anuluj
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#888]">Zapisane certyfikaty podpisujące</div>
                {!ids.length && <div className="rounded-xl border border-dashed border-[#d6d6d6] p-4 text-[12.5px] text-[#777]">Brak zapisanych certyfikatów. Utwórz własny albo zaimportuj plik .p12 / .pfx od swojego dostawcy.</div>}
                <div className="flex flex-col gap-2">
                  {ids.map((i) => (
                    <div key={i.id} className="flex items-center gap-3 rounded-xl border border-[#e3e3e3] px-3.5 py-2.5">
                      <KeyRound size={18} className="shrink-0 text-[#8a3ffc]" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-bold text-[#222]">{i.name}</div>
                        <div className="truncate text-[11.5px] text-[#777]">
                          Wystawca: {i.issuer} · ważny do {fmtDay(i.notAfter)} {Date.now() > i.notAfter && <b className="text-[#b42318]">(wygasł)</b>}
                          {trustedSet.has(i.fp) && <b className="ml-2 text-[#1a7f37]">zaufany</b>}
                        </div>
                      </div>
                      {i.pem && (
                        <button className={btn} onClick={() => setViewPem(i.pem!)}>
                          <Eye size={14} /> Pokaż
                        </button>
                      )}
                      <button className={btn} onClick={() => downloadFile(`${i.name}.p12`, storedIdentityBytes(i), "application/x-pkcs12")} title="Pobierz plik .p12 (chroniony hasłem)">
                        <Download size={14} /> .p12
                      </button>
                      <button
                        className={btn}
                        onClick={() => {
                          setIds(removeIdentity(i.id));
                          setMsg(`Usunięto „${i.name}”.`);
                        }}
                      >
                        <Trash2 size={14} /> Usuń
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div className="text-[11.5px] leading-snug text-[#888]">
                Klucz prywatny jest przechowywany tylko w tej przeglądarce / aplikacji, zaszyfrowany Twoim hasłem (PKCS#12) – nigdzie nie jest wysyłany. Certyfikat samopodpisany potwierdza integralność dokumentu, ale
                odbiorcy zobaczą go jako niezaufany, dopóki nie dodadzą go do swoich zaufanych certyfikatów (wyeksportuj plik .cer i przekaż im).
              </div>
            </div>
          )}

          {/* ----------------------------------- trust ---------------------------------- */}
          {tab === "trust" && (
            <div className="flex flex-col gap-4">
              <BuiltinTrustPanel />
              <div className="flex flex-wrap items-center gap-2">
                <button className={btnPrimary} onClick={() => fileTrust.current?.click()}>
                  <Plus size={15} /> Importuj certyfikat…
                </button>
                <input
                  ref={fileTrust}
                  type="file"
                  accept=".cer,.crt,.pem,.der,application/pkix-cert"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void importCert(f);
                  }}
                />
                <span className="text-[12px] text-[#888]">Obsługiwane formaty: .cer, .crt, .pem</span>
              </div>
              {!trusted.length && (
                <div className="rounded-xl border border-dashed border-[#d6d6d6] p-4 text-[12.5px] leading-snug text-[#777]">
                  Lista zaufanych certyfikatów jest pusta. Certyfikat dodasz z poziomu zakładki „Podpisy w dokumencie” (przycisk „Dodaj do zaufanych certyfikatów”) albo importując plik .cer.
                </div>
              )}
              <div className="flex flex-col gap-2">
                {trusted.map((t) => (
                  <div key={t.fp} className="flex items-center gap-3 rounded-xl border border-[#e3e3e3] px-3.5 py-2.5">
                    <ShieldCheck size={18} className="shrink-0 text-[#1a7f37]" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-bold text-[#222]">{t.subject}</div>
                      <div className="truncate text-[11.5px] text-[#777]">
                        Wystawca: {t.issuer} · ważny do {fmtDay(t.notAfter)} {Date.now() > t.notAfter && <b className="text-[#b42318]">(wygasł)</b>} · dodano {fmtDay(t.added)}
                      </div>
                    </div>
                    <button className={btn} onClick={() => setViewPem(t.pem)}>
                      <Eye size={14} /> Pokaż
                    </button>
                    <button className={btn} onClick={() => downloadFile(`${t.subject}.cer`, certToDerBytes(pemToCert(t.pem)), "application/pkix-cert")}>
                      <Download size={14} /> Eksportuj
                    </button>
                    <button className={btn} onClick={() => untrustCert(t.fp, t.subject)}>
                      <Trash2 size={14} /> Usuń
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-[#e3e3e3] px-5 py-3">
          <button onClick={onClose} disabled={!!busy} className="h-8 rounded-full bg-[#1473e6] px-6 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:opacity-50">
            Gotowe
          </button>
        </div>
      </div>

      {viewPem && (
        <CertViewer
          pem={viewPem}
          trusted={trustedSet.has(certInfo(pemToCert(viewPem)).fp)}
          onTrust={() => trustCert(viewPem, certInfo(pemToCert(viewPem)).subject.cn)}
          onUntrust={() => untrustCert(certInfo(pemToCert(viewPem)).fp, certInfo(pemToCert(viewPem)).subject.cn)}
          onClose={() => setViewPem(null)}
        />
      )}
    </div>
  );
}


/** Wbudowana lista zaufanych urzędów (korzenie główne, AATL, EUTL, polska TSL, Mozilla) – przełącznik i wyszukiwarka. */
function BuiltinTrustPanel() {
  const [on, setOn] = useState(builtinEnabled());
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!open || !needle) return [];
    return listAnchors().filter((a) => a.name.toLowerCase().includes(needle)).slice(0, 60);
  }, [q, open]);
  return (
    <div className="rounded-xl border border-[#d5e3f7] bg-[#f4f8fe] p-3.5">
      <label className="flex cursor-pointer items-start gap-2.5 text-[12.5px] text-[#222]">
        <input type="checkbox" className="mt-0.5 accent-[#1473e6]" checked={on} onChange={(e) => { setOn(e.target.checked); setBuiltinEnabled(e.target.checked); }} />
        <span>
          <b>Używaj wbudowanej listy zaufanych urzędów certyfikacji</b> ({ANCHOR_COUNT} certyfikatów) – podpisy z łańcucha głównych urzędów, listy AATL, listy UE (eIDAS), polskiej listy TSL (Certum, Szafir/KIR, Sigillum/PWPW, EuroCert, CenCert…) są od razu zielone, bez ręcznego dodawania.
        </span>
      </label>
      <ul className="mt-2 grid gap-x-4 gap-y-0.5 text-[11.5px] text-[#555] sm:grid-cols-2">
        {ANCHOR_GROUPS.map((g) => (
          <li key={g.id}>• {g.label}: <b>{g.count}</b></li>
        ))}
      </ul>
      <div className="mt-2 text-[11.5px] leading-snug text-[#777]">
        Zaufanie opiera się na odcisku SHA-256 certyfikatu (nie na samej nazwie), a podpis certyfikatu przez wystawcę jest sprawdzany kryptograficznie. Podpis zaufany (gov.pl) i podpis osobisty (e-dowód) nie są na publicznych listach – pokazują „?”, dopóki nie dodasz ich certyfikatu do zaufanych.
      </div>
      <button className="mt-2 text-[12px] font-semibold text-[#1473e6] hover:underline" onClick={() => setOpen((v) => !v)}>
        {open ? "Ukryj wyszukiwarkę listy" : "Przeszukaj wbudowaną listę…"}
      </button>
      {open && (
        <div className="mt-1.5">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="np. Certum, Szafir, Sigillum…" className="h-8 w-full rounded-md border border-[#c9c9c9] px-2.5 text-[12.5px] outline-none focus:border-[#1473e6]" />
          <div className="mt-1 max-h-40 overflow-auto text-[11.5px] text-[#444]">
            {hits.map((a) => (
              <div key={a.fp} className="truncate border-b border-[#e8eef8] py-0.5">
                <b>{a.name}</b> <span className="text-[#888]">· {a.label}</span>
              </div>
            ))}
            {q.trim() && !hits.length && <div className="py-1 text-[#888]">Brak wyników.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
