import { AlertTriangle, Check, CheckCircle2, HelpCircle, ShieldCheck, X, XCircle } from "lucide-react";
import type { DocState, PageItem } from "../lib/types";
import { useDocSignatures, type DocSignatures } from "../lib/sigMarks";
import { addTrusted, pemToCert } from "../lib/signing";
import { frameStyle } from "./TextLayer";
import { useStore } from "../store";

export const openDialog = (id: "sign" | "sign-do" | "sign-ids" | "sign-trust") => window.dispatchEvent(new CustomEvent("pdfcraft:dialog", { detail: id }));

const TONE = {
  valid: { bar: "border-[#bfe5cb] bg-[#eaf7ee] text-[#17562b]", color: "#1a7f37", icon: <CheckCircle2 size={18} className="text-[#1a7f37]" /> },
  unknown: { bar: "border-[#f0dba6] bg-[#fff6dd] text-[#6d4a00]", color: "#d99a00", icon: <AlertTriangle size={18} className="text-[#b06f00]" /> },
  invalid: { bar: "border-[#f0c0bb] bg-[#fdeceb] text-[#8a1f14]", color: "#c0392b", icon: <XCircle size={18} className="text-[#c0392b]" /> },
} as const;

/** Adobe style strip under the toolbar: summary of all signatures + quick "trust" action. Updates live when trust changes. */
export function SignatureBar({ sigs }: { sigs: DocSignatures }) {
  const { notify } = useStore();
  if (!sigs.status) return null;
  const tone = TONE[sigs.status];
  const { valid, unknown, invalid } = sigs.counts;
  const total = valid + unknown + invalid;
  const text =
    sigs.status === "valid"
      ? total === 1
        ? "Dokument jest podpisany, a podpis jest prawidłowy i zaufany."
        : `Dokument jest podpisany – wszystkie podpisy (${total}) są prawidłowe i zaufane.`
      : sigs.status === "invalid"
        ? `Co najmniej jeden podpis jest nieprawidłowy lub dokument zmieniono po podpisaniu (${invalid} z ${total}).`
        : `Podpis jest poprawny, ale podpisujący nie jest zaufany (${unknown} z ${total}). Dodaj certyfikat do zaufanych, aby zobaczyć zielony znacznik.`;

  const untrusted = sigs.all.filter((a) => a.report.status === "unknown" && a.report.trust !== "trusted" && a.report.cert);

  const trustAll = () => {
    const seen = new Set<string>();
    let n = 0;
    for (const a of untrusted) {
      const c = a.report.cert!;
      if (seen.has(c.fp)) continue;
      seen.add(c.fp);
      try {
        addTrusted(pemToCert(c.pem));
        n++;
      } catch {
        /* skip a certificate that cannot be parsed */
      }
    }
    if (n) notify(n === 1 ? "Dodano certyfikat podpisującego do zaufanych." : `Dodano ${n} certyfikaty do zaufanych.`);
  };

  return (
    <div className={`flex shrink-0 items-center gap-3 border-b px-4 py-1.5 text-[12.5px] ${tone.bar}`}>
      {tone.icon}
      <span className="min-w-0 flex-1 font-medium">{text}</span>
      {untrusted.length > 0 && (
        <button onClick={trustAll} className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/80 px-3 font-semibold text-[#6d4a00] shadow-sm hover:bg-white">
          <ShieldCheck size={14} /> Dodaj do zaufanych
        </button>
      )}
      <button onClick={() => openDialog("sign")} className="h-7 shrink-0 rounded-full bg-[#1473e6] px-3 font-semibold text-white hover:bg-[#0d66d0]">
        Panel podpisów
      </button>
    </div>
  );
}

/** Marker on the signature field: green check / yellow question mark / red cross – follows the real verification result. */
export function SigMarkers({ page, scale, sigs }: { page: PageItem; scale: number; sigs: DocSignatures }) {
  if (!page.src || !sigs.all.length) return null;
  const list = (sigs.widgets.get(page.src) ?? []).filter((w) => w.pageIndex === page.index);
  if (!list.length) return null;
  return (
    <div style={frameStyle(page, scale)} className="pointer-events-none">
      {list.map((w, i) => {
        const rep = sigs.byKey.get(`${page.src}:${w.gapStart}`);
        if (!rep) return null;
        const tone = TONE[rep.status];
        const visible = w.w > 3 && w.h > 3;
        const size = 22;
        const left = (visible ? w.x : w.x) * scale;
        const top = w.y * scale;
        return (
          <div key={i}>
            {visible && <div className="absolute rounded-[2px]" style={{ left, top, width: w.w * scale, height: w.h * scale, boxShadow: `inset 0 0 0 1.5px ${tone.color}`, background: `${tone.color}12` }} />}
            <button
              onClick={() => openDialog("sign")}
              title={`${rep.signerName}: ${rep.status === "valid" ? "podpis ważny" : rep.status === "unknown" ? "podpis poprawny – podpisujący nieznany" : "podpis nieprawidłowy"}`}
              className="pointer-events-auto absolute flex items-center justify-center rounded-full border-2 border-white text-white shadow-md hover:scale-110"
              style={{ left: left - size / 2, top: top - size / 2, width: size, height: size, background: tone.color, transition: "background .2s, transform .15s" }}
            >
              {rep.status === "valid" ? <Check size={13} strokeWidth={3.2} /> : rep.status === "unknown" ? <HelpCircle size={14} strokeWidth={2.6} /> : <X size={13} strokeWidth={3.2} />}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function useSignatures(doc: DocState) {
  return useDocSignatures(doc);
}
