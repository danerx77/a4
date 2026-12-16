import { AlertTriangle, Check, CheckCircle2, HelpCircle, ShieldCheck, X, XCircle } from "lucide-react";
import type { DocState, PageItem } from "../lib/types";
import { useDocSignatures, type DocSignatures } from "../lib/sigMarks";
import { addTrusted, pemToCert, type SigStatus } from "../lib/signing";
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

const HEADING = {
  valid: "Podpis jest prawidłowy",
  unknown: "Poprawność podpisu jest nieznana",
  invalid: "Podpis jest nieprawidłowy",
} as const;

const EDGE = { valid: "#2f6fd0", unknown: "#d99a00", invalid: "#b5233a" } as const;

/** The big Adobe-style stamp drawn over a signature field: bold green tick with a shadow / red crossed circle / amber question mark. */
function BigGlyph({ status }: { status: SigStatus }) {
  if (status === "valid") {
    const tick = "M3 57 L20 40 L39 59 L82 5 L98 19 L39 93 Z";
    return (
      <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
        <path d={tick} transform="translate(5 5)" fill="#000" opacity="0.88" />
        <path d={tick} fill="#14b13a" stroke="#0a7a25" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
    );
  }
  if (status === "invalid") {
    return (
      <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
        <circle cx="50" cy="50" r="43" fill="rgba(255,255,255,0.12)" stroke="#b5233a" strokeWidth="9" />
        <path d="M27 27 L73 73 M73 27 L27 73" stroke="#b5233a" strokeWidth="11" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
      <circle cx="50" cy="50" r="43" fill="rgba(255,244,200,0.35)" stroke="#d99a00" strokeWidth="9" />
      <text x="50" y="71" textAnchor="middle" fontSize="66" fontWeight="800" fontFamily="Arial, Helvetica, sans-serif" fill="#d99a00">
        ?
      </text>
    </svg>
  );
}

/** Small round status badge (bottom left corner of the field, like in Acrobat). */
function Badge({ status, size }: { status: SigStatus; size: number }) {
  const bg = status === "valid" ? "#1a9a3a" : status === "invalid" ? "#c0392b" : "#d99a00";
  return (
    <span className="flex items-center justify-center rounded-full border-2 border-white text-white shadow-md" style={{ width: size, height: size, background: bg }}>
      {status === "valid" ? <Check size={size * 0.62} strokeWidth={3.6} /> : status === "invalid" ? <X size={size * 0.62} strokeWidth={3.6} /> : <HelpCircle size={size * 0.7} strokeWidth={2.8} />}
    </span>
  );
}

/**
 * Marker on a visible signature field, drawn like Acrobat does it: the field gets a tinted background and a frame in the
 * colour of the status, a heading, a big tick / cross / question mark and a small badge in the corner.
 * It follows the real verification result – after "Dodaj do zaufanych" the amber "?" turns into the green tick at once.
 * Invisible signatures have no field on the page, so (as in Acrobat) only the bar at the top reports them.
 */
export function SigMarkers({ page, scale, sigs }: { page: PageItem; scale: number; sigs: DocSignatures }) {
  if (!page.src || !sigs.all.length) return null;
  const list = (sigs.widgets.get(page.src) ?? []).filter((w) => w.pageIndex === page.index);
  if (!list.length) return null;
  return (
    <div style={frameStyle(page, scale)} className="pointer-events-none">
      {list.map((w, i) => {
        const rep = sigs.byKey.get(`${page.src}:${w.gapStart}`);
        if (!rep) return null;
        const st = rep.status;
        if (w.w <= 3 || w.h <= 3) return null;
        const W = w.w * scale;
        const H = w.h * scale;
        const glyph = Math.max(14, Math.min(H * 0.92, W * 0.62));
        const heading = Math.max(8, Math.min(H * 0.2, W * 0.075, 26));
        const showHeading = H >= 34 && W >= 90;
        const badge = Math.max(14, Math.min(24, Math.min(W, H) * 0.3));
        const tip = `${rep.signerName}\n${st === "valid" ? "Podpis jest prawidłowy i zaufany." : st === "unknown" ? "Podpis jest poprawny, ale podpisujący nie jest zaufany – dodaj certyfikat do zaufanych." : "Podpis jest nieprawidłowy lub dokument zmieniono po podpisaniu."}\nKliknij, aby otworzyć panel podpisów.`;
        return (
          <button
            key={i}
            type="button"
            onClick={() => openDialog("sign")}
            title={tip}
            aria-label={HEADING[st]}
            className="pointer-events-auto absolute overflow-hidden rounded-[2px] text-left"
            style={{
              left: w.x * scale,
              top: w.y * scale,
              width: W,
              height: H,
              background: "rgba(214,229,251,0.55)",
              boxShadow: `inset 0 0 0 ${Math.max(1.5, scale * 1.6)}px ${EDGE[st]}`,
              transition: "box-shadow .2s, background .2s",
            }}
          >
            {showHeading && (
              <span className="absolute left-0 right-0 top-0 block truncate px-[4%] pt-[2%] font-normal text-[#111]" style={{ fontSize: heading, lineHeight: 1.25, fontFamily: "Arial, Helvetica, sans-serif" }}>
                {HEADING[st]}
              </span>
            )}
            <span
              className="absolute"
              style={{ width: glyph, height: glyph, left: (W - glyph) / 2, top: (H - glyph) / 2 + (showHeading ? heading * 0.5 : 0), opacity: st === "valid" ? 0.9 : 0.85 }}
            >
              <BigGlyph status={st} />
            </span>
            <span className="absolute" style={{ left: 3, bottom: 3 }}>
              <Badge status={st} size={badge} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function useSignatures(doc: DocState) {
  return useDocSignatures(doc);
}
