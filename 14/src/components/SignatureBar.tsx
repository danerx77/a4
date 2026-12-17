import { useState } from "react";
import { AlertTriangle, Check, CheckCircle2, HelpCircle, Palette, ShieldCheck, X, XCircle } from "lucide-react";
import type { DocState, PageItem } from "../lib/types";
import { useDocSignatures, type DocSignatures } from "../lib/sigMarks";
import { layoutStamp, stampDate, STAMP_BODY_FONT, STAMP_HEAD_FONT, useStampPrefs, type StampPrefs } from "../lib/stampPrefs";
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

/**
 * Adobe style glyph – drawn like Acrobat Reader does it: a SLIM green tick / a red X / a yellow "?" with a thin black outline
 * and a hard black drop shadow (offset down-right). Compared with the earlier version the tick is smaller and thinner.
 * All three are built from strokes/polygons only (no fonts), so they look the same on every machine.
 */
const TICK = "M5 56 L23 38 L39 57 L77 5 L96 18 L42 96 Z";
const SH = 3.6; // shadow offset in viewBox units

function AdobeGlyph({ status }: { status: SigStatus }) {
  if (status === "valid") {
    return (
      <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible" aria-hidden="true">
        <path d={TICK} transform={`translate(${SH} ${SH})`} fill="#000" stroke="#000" strokeWidth="2.4" strokeLinejoin="round" />
        <path d={TICK} fill="#18b53c" stroke="#000" strokeWidth="2.4" strokeLinejoin="round" />
      </svg>
    );
  }
  if (status === "invalid") {
    const x = "M20 20 L80 80 M80 20 L20 80";
    return (
      <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible" aria-hidden="true">
        <path d={x} transform={`translate(${SH} ${SH})`} stroke="#000" strokeWidth="19" strokeLinecap="butt" fill="none" />
        <path d={x} stroke="#000" strokeWidth="19" strokeLinecap="butt" fill="none" />
        <path d={x} stroke="#ee2a2f" strokeWidth="14.5" strokeLinecap="butt" fill="none" />
      </svg>
    );
  }
  const q = "M31 31 C31 10 69 10 69 31 C69 47 50 48 50 64";
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible" aria-hidden="true">
      <g transform={`translate(${SH} ${SH})`} fill="#000" stroke="#000">
        <path d={q} strokeWidth="21" fill="none" />
        <circle cx="50" cy="86" r="10.5" strokeWidth="0" />
      </g>
      <path d={q} stroke="#000" strokeWidth="21" fill="none" />
      <circle cx="50" cy="86" r="10.5" fill="#000" />
      <path d={q} stroke="#f7ea4f" strokeWidth="15.5" fill="none" />
      <circle cx="50" cy="86" r="7.6" fill="#f7ea4f" />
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
          <path d="M50 9 L93 86 L7 86 Z" fill="rgba(255,236,170,0.3)" stroke={c} strokeWidth="8" strokeLinejoin="round" />
          <path d="M50 38 V61" stroke={c} strokeWidth="9" strokeLinecap="round" />
          <circle cx="50" cy="74" r="5" fill={c} />
        </>
      ) : (
        <>
          <circle cx="50" cy="50" r="43" fill="none" stroke={c} strokeWidth="11" />
          {status === "valid" ? (
            <path d="M28 52 L44 68 L73 34" fill="none" stroke={c} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M32 32 L68 68 M68 32 L32 68" stroke={c} strokeWidth="11" strokeLinecap="round" />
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
      {status === "valid" ? <Check size={size * 0.62} strokeWidth={3} /> : status === "invalid" ? <X size={size * 0.62} strokeWidth={3} /> : <HelpCircle size={size * 0.7} strokeWidth={2.8} />}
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
  // The text size is computed automatically from the field (like Acrobat's auto-size), ONCE in the units of the field (pt),
  // then the whole stamp is scaled with a CSS transform – so zooming never re-wraps the text or changes the proportions.
  const showHeading = prefs.heading && H >= 8 && W >= 24;
  const showText = prefs.details && lines.length > 0 && H >= 9 && W >= 28;
  const lay = layoutStamp({ W, H, heading: HEADING[status], lines, showHeading, showText, textScale: prefs.textScale });
  const { pad, hs, ts, textTop, head } = lay;
  const ring = prefs.icon === "ring";
  const headH = head.length ? textTop : 0;
  // Adobe: the tick / X / "?" is large (≈ 80 % of the field height) and lies BEHIND the text, a little below the middle.
  // Ring (look of "program 2"): a thick ring that fills the field below the heading, with the status badge in the top right corner.
  const area = Math.max(2, H - (ring && head.length ? Math.min(headH, H * 0.34) * 0.55 : 0));
  const glyph = ring ? Math.max(2, Math.min(area * 0.98, W * 0.62)) : Math.max(2, Math.min(H * 0.84, W * 0.52));
  const gTop = ring ? Math.max(0, H - glyph - pad * 0.3) : Math.max(0, (H - glyph) * 0.65);
  const badge = Math.min(Math.max(10, H * 0.34), 34, W * 0.28, H * 0.5);
  const bw = Math.max(0.5, Math.min(3.5, H / 55));
  const Glyph = ring ? RingGlyph : AdobeGlyph;
  const showBadge = prefs.frame && prefs.badge && badge >= 7 && W > badge * 3;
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
      {/* layer 1: the icon (BEHIND the text, as in Acrobat) */}
      <span className="absolute" style={{ width: glyph, height: glyph, left: (W - glyph) / 2, top: gTop, opacity: ring ? 0.92 : 1 }}>
        <Glyph status={status} />
      </span>
      {/* layer 2: signer text – lies over the icon, serif font like Acrobat, size fitted to the field */}
      {showText && ts > 0 && (
        <div
          className="absolute overflow-hidden text-[#111]"
          style={{ left: pad * 1.5, right: pad * 1.5, top: textTop, bottom: pad * 0.5, fontSize: ts, lineHeight: 1.2, fontFamily: STAMP_BODY_FONT, overflowWrap: "anywhere" }}
        >
          {lines.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
      {/* layer 3: heading (sans-serif, 1–2 lines) */}
      {head.length > 0 && (
        <div className="absolute left-0 right-0 top-0 whitespace-nowrap font-normal text-[#111]" style={{ fontSize: hs, lineHeight: 1.25, padding: `${pad}px ${pad * 1.5}px 0`, fontFamily: STAMP_HEAD_FONT }}>
          {head.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
      {showBadge && (
        <span className="absolute" style={{ right: pad * 1.2, top: pad * 1.2 }}>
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
        if (w.w <= 3 || w.h <= 3 || w.look === "none") return null;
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
            {w.look === "adobe" ? (
              <StampView status={st} W={w.w} H={w.h} scale={scale} prefs={prefs} lines={stampLines(rep)} />
            ) : (
              // a signature with its own look (Podpis zaufany, Szafir, logo, handwritten …): the original appearance stays
              // as it is in the file – no stamp; at most a tiny status badge when the user switched it on
              prefs.customBadge && (
                <span className="absolute" style={{ right: 2 * scale, top: 2 * scale }}>
                  <Badge status={st} size={Math.max(10, Math.min(18, w.h * scale * 0.3))} />
                </span>
              )
            )}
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
            <label className="mt-2 flex items-center gap-2 text-[12.5px]">
              Rozmiar tekstu {Math.round(prefs.textScale * 100)}% <span className="text-[11px] text-[#888]">(100% = dopasowanie jak w Adobe)</span>
              <input type="range" min={60} max={150} step={5} value={Math.round(prefs.textScale * 100)} onChange={(e) => set({ textScale: Number(e.target.value) / 100 })} className="w-24 accent-[#1473e6]" />
            </label>
            <label className="mt-1 flex cursor-pointer items-center gap-2 text-[12.5px]">
              <input type="checkbox" className="accent-[#1473e6]" checked={prefs.customBadge} onChange={(e) => set({ customBadge: e.target.checked })} />
              Mała plakietka statusu także na podpisach z własnym wyglądem
            </label>
            <div className="mt-2 text-[11px] leading-snug text-[#888]">Stempel zastępuje tylko standardowy wygląd Adobe z żółtym „?” (tekst „Signature Not Verified”). Podpisy z własną grafiką (Podpis zaufany, Szafir, pieczęć, odręczny podpis, logo) wyświetlają się bez zmian. Stempel jest rysowany tylko na ekranie – bajty podpisanego pliku się nie zmieniają. Wybór zapamiętuje się.</div>
          </div>
        </>
      )}
    </div>
  );
}

export function useSignatures(doc: DocState) {
  return useDocSignatures(doc);
}
