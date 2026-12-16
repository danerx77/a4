import { useState } from "react";
import { AlertTriangle, Check, CheckCircle2, HelpCircle, Palette, ShieldCheck, X, XCircle } from "lucide-react";
import type { DocState, PageItem } from "../lib/types";
import { useDocSignatures, type DocSignatures } from "../lib/sigMarks";
import { fitText, stampDate, useStampPrefs, type StampPrefs } from "../lib/stampPrefs";
import { addTrusted, pemToCert, type SigReport, type SigStatus } from "../lib/signing";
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
      <StampStyleMenu />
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
const RING = { valid: "#2a9d8f", unknown: "#e0a100", invalid: "#c0392b" } as const;

/** Adobe style glyph: bold green tick with a shadow / red crossed circle / amber question mark. */
function AdobeGlyph({ status }: { status: SigStatus }) {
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

/** Ring style glyph (like PdfCraft): circle-check / triangle-alert / circle-x. */
function RingGlyph({ status }: { status: SigStatus }) {
  const c = RING[status];
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
      {status === "unknown" ? (
        <>
          <path d="M50 9 L93 86 L7 86 Z" fill="rgba(255,236,170,0.3)" stroke={c} strokeWidth="9" strokeLinejoin="round" />
          <path d="M50 38 V61" stroke={c} strokeWidth="9" strokeLinecap="round" />
          <circle cx="50" cy="74" r="5" fill={c} />
        </>
      ) : (
        <>
          <circle cx="50" cy="50" r="42" fill="none" stroke={c} strokeWidth="9" />
          {status === "valid" ? (
            <path d="M30 51 L45 66 L71 36" fill="none" stroke={c} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M33 33 L67 67 M67 33 L33 67" stroke={c} strokeWidth="9" strokeLinecap="round" />
          )}
        </>
      )}
    </svg>
  );
}

/** Small round status badge (bottom left corner of the field, like in Acrobat). */
function Badge({ status, size }: { status: SigStatus; size: number }) {
  const bg = status === "valid" ? "#1a9a3a" : status === "invalid" ? "#c0392b" : "#d99a00";
  return (
    <span className="flex items-center justify-center rounded-full text-white" style={{ width: size, height: size, background: bg, border: `${Math.max(0.4, size / 11)}px solid #fff`, boxShadow: "0 0.5px 1.5px rgba(0,0,0,.35)" }}>
      {status === "valid" ? <Check size={size * 0.62} strokeWidth={3.6} /> : status === "invalid" ? <X size={size * 0.62} strokeWidth={3.6} /> : <HelpCircle size={size * 0.7} strokeWidth={2.8} />}
    </span>
  );
}

/** Lines of the signature text (signer, reason, place, date) – the text changes together with the real signature data. */
export function stampLines(rep: Pick<SigReport, "signerName" | "reason" | "location" | "signedAt" | "cert">): string[] {
  const org = rep.cert?.subject.o;
  const who = org && !rep.signerName.includes(org) ? `${rep.signerName}, ${org}` : rep.signerName;
  const out = [`Dokument podpisany przez ${who}`];
  if (rep.reason) out.push(`Powód: ${rep.reason}`);
  if (rep.location) out.push(`Lokalizacja: ${rep.location}`);
  if (rep.signedAt) out.push(`Data: ${stampDate(rep.signedAt)}`);
  return out;
}

/**
 * The stamp itself: heading + icon + signer text (+ frame and corner badge). Used on the field in the viewer and in the style menu.
 * The original appearance of the field is not drawn (the viewer shows a display copy without it), so nothing shows through.
 *
 * The layout is computed ONCE in the units of the field (W × H in pt) and then only scaled with a CSS transform (`scale`).
 * Thanks to that the stamp looks exactly the same at every zoom – text never re-wraps, the tick never changes its
 * proportions (before, sizes were computed in screen pixels with minimum values, so zooming changed the whole layout).
 */
export function StampView({ status, W, H, prefs, lines, scale = 1 }: { status: SigStatus; W: number; H: number; prefs: StampPrefs; lines: string[]; scale?: number }) {
  const heading = prefs.heading && H >= 22 && W >= 60;
  const hs = Math.max(1, Math.min(H * 0.17, W / (HEADING[status].length * 0.5), 28));
  const pad = Math.max(0.6, Math.min(W, H) * 0.04);
  const showText = prefs.details && lines.length > 0 && H >= 9 && W >= 28;
  const textTop = pad + (heading ? hs * 1.35 : 0);
  const ts = showText ? fitText(lines, W - 2.5 * pad, H - textTop - pad, Math.min(H * 0.16, 22), 0.8) : 0;
  // Adobe: the tick is big – it fills the whole height of the field and lies over the text
  const glyph = Math.min(H * (prefs.icon === "ring" ? 0.9 : 1.04), W * 0.7);
  const badge = Math.min(24, Math.min(W, H) * 0.3);
  const bw = Math.max(0.5, Math.min(3.5, H / 55));
  const Glyph = prefs.icon === "ring" ? RingGlyph : AdobeGlyph;
  return (
    <div
      className="absolute left-0 top-0 overflow-hidden"
      style={{
        width: W,
        height: H,
        transform: scale === 1 ? undefined : `scale(${scale})`,
        transformOrigin: "0 0",
        background: prefs.frame ? "rgba(222,234,252,0.94)" : "transparent",
        boxShadow: prefs.frame ? `inset 0 0 0 ${bw}px ${EDGE[status]}` : undefined,
        borderRadius: 1,
      }}
    >
      {showText && (
        <div
          className="absolute overflow-hidden text-[#111]"
          style={{ left: pad * 1.5, right: pad, top: textTop, bottom: pad, fontSize: ts, lineHeight: 1.2, fontFamily: '"Times New Roman", Times, serif', overflowWrap: "anywhere" }}
        >
          {lines.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
      <span className="absolute" style={{ width: glyph, height: glyph, left: (W - glyph) / 2, top: (H - glyph) / 2 + (heading ? hs * 0.35 : 0), opacity: prefs.icon === "ring" ? 0.85 : 0.92 }}>
        <Glyph status={status} />
      </span>
      {heading && (
        <span className="absolute left-0 right-0 top-0 block truncate font-normal text-[#111]" style={{ fontSize: hs, lineHeight: 1.25, padding: `${pad}px ${pad * 1.5}px 0`, fontFamily: "Arial, Helvetica, sans-serif" }}>
          {HEADING[status]}
        </span>
      )}
      {prefs.frame && prefs.badge && badge >= 6 && (
        <span className="absolute" style={{ left: pad, bottom: pad }}>
          <Badge status={status} size={badge} />
        </span>
      )}
    </div>
  );
}

/**
 * Marker on a visible signature field. It follows the real verification result – after "Dodaj do zaufanych" the amber "?"
 * turns into the green tick at once, a changed document stays red. Invisible signatures have no field on the page,
 * so (as in Acrobat) only the bar at the top reports them.
 */
export function SigMarkers({ page, scale, sigs }: { page: PageItem; scale: number; sigs: DocSignatures }) {
  const [prefs] = useStampPrefs();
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
        const tip = `${rep.signerName}\n${st === "valid" ? "Podpis jest prawidłowy i zaufany." : st === "unknown" ? "Podpis jest poprawny, ale podpisujący nie jest zaufany – dodaj certyfikat do zaufanych." : "Podpis jest nieprawidłowy lub dokument zmieniono po podpisaniu."}\nKliknij, aby otworzyć panel podpisów.`;
        return (
          <button
            key={i}
            type="button"
            onClick={() => openDialog("sign")}
            title={tip}
            aria-label={HEADING[st]}
            className="pointer-events-auto absolute block p-0 text-left"
            style={{ left: w.x * scale, top: w.y * scale, width: w.w * scale, height: w.h * scale }}
          >
            <StampView status={st} W={w.w} H={w.h} scale={scale} prefs={prefs} lines={stampLines(rep)} />
          </button>
        );
      })}
    </div>
  );
}

const SAMPLE = { signerName: "Jan Kowalski", reason: undefined, location: undefined, signedAt: Date.now(), cert: undefined };

function OptionCard({ on, onClick, title, children }: { on: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-1 flex-col items-center gap-1 rounded-lg border-2 p-1.5 text-[11.5px] font-semibold transition-colors ${on ? "border-[#1473e6] bg-[#eaf2fe] text-[#1473e6]" : "border-[#e0e0e0] bg-white text-[#555] hover:border-[#b8c9e6]"}`}
    >
      {children}
      <span>{title}</span>
    </button>
  );
}

/** "Wygląd stempla" – choose the frame (2 options) and the icon (2 options), plus what the stamp shows. */
export function StampStyleMenu() {
  const [open, setOpen] = useState(false);
  const [prefs, set] = useStampPrefs();
  const preview = (p: StampPrefs, st: SigStatus = "valid") => (
    <div className="relative h-[54px] w-[104px] overflow-hidden rounded bg-white ring-1 ring-[#ddd]">
      <StampView status={st} W={104} H={54} prefs={p} lines={stampLines(SAMPLE)} />
    </div>
  );
  return (
    <div className="relative shrink-0">
      <button onClick={() => setOpen((v) => !v)} className="flex h-7 items-center gap-1.5 rounded-full bg-white/80 px-3 text-[12.5px] font-semibold text-[#333] shadow-sm hover:bg-white" title="Wybierz wygląd stempla podpisu">
        <Palette size={14} /> Wygląd stempla
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-[60]" onMouseDown={() => setOpen(false)} />
          <div className="absolute right-0 top-9 z-[61] w-[330px] rounded-xl border border-[#d4d4d4] bg-white p-3 text-[#222] shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
            <div className="mb-2 text-[13px] font-bold">Wygląd stempla podpisu</div>
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-[#888]">Ramka i tło</div>
            <div className="mb-3 flex gap-2">
              <OptionCard on={prefs.frame} onClick={() => set({ frame: true })} title="Z ramką">
                {preview({ ...prefs, frame: true })}
              </OptionCard>
              <OptionCard on={!prefs.frame} onClick={() => set({ frame: false })} title="Bez ramki">
                {preview({ ...prefs, frame: false })}
              </OptionCard>
            </div>
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-[#888]">Ikona</div>
            <div className="mb-3 flex gap-2">
              <OptionCard on={prefs.icon === "adobe"} onClick={() => set({ icon: "adobe" })} title="Jak Adobe">
                {preview({ ...prefs, icon: "adobe" })}
              </OptionCard>
              <OptionCard on={prefs.icon === "ring"} onClick={() => set({ icon: "ring" })} title="Pierścień">
                {preview({ ...prefs, icon: "ring" })}
              </OptionCard>
            </div>
            <div className="mb-3 flex gap-1.5">
              {(["valid", "unknown", "invalid"] as SigStatus[]).map((st) => (
                <div key={st} className="flex-1">
                  <div className="relative h-[42px] overflow-hidden rounded bg-white ring-1 ring-[#ddd]">
                    <StampView status={st} W={92} H={42} prefs={{ ...prefs, details: false }} lines={[]} />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-1 text-[12.5px]">
              {(
                [
                  ["heading", "Nagłówek („Podpis jest prawidłowy”)"],
                  ["details", "Dane podpisującego i data"],
                  ["badge", "Mała plakietka w rogu (tylko z ramką)"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" className="accent-[#1473e6]" checked={prefs[k]} onChange={(e) => set({ [k]: e.target.checked })} />
                  {label}
                </label>
              ))}
            </div>
            <div className="mt-2 text-[11px] leading-snug text-[#888]">Stempel jest rysowany tylko na ekranie – bajty podpisanego pliku się nie zmieniają. Wybór zapamiętuje się.</div>
          </div>
        </>
      )}
    </div>
  );
}

export function useSignatures(doc: DocState) {
  return useDocSignatures(doc);
}
