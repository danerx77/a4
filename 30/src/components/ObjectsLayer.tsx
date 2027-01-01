import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link2, Trash2 } from "lucide-react";
import type { DocState, ImageEdit, LinkEdit, PageItem } from "../lib/types";
import { uid } from "../lib/pdf";
import { frameStyle, toLocal } from "./TextLayer";
import { useStore } from "../store";
import { findPageImages, grabImage, type FoundImage } from "../lib/pdfImages";

interface Geo {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function normalizeUrl(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  if (/^(https?:|mailto:|tel:|ftp:)/i.test(v)) return v;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return `mailto:${v}`;
  return `https://${v}`;
}

function LinkForm({
  anchor,
  initial,
  pages,
  onSave,
  onDelete,
  onCancel,
}: {
  anchor: HTMLElement | null;
  initial?: LinkEdit;
  pages: number;
  onSave: (v: { url?: string; page?: number }) => void;
  onDelete?: () => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<"url" | "page">(initial?.page ? "page" : "url");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [page, setPage] = useState(initial?.page ?? 1);
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    window.addEventListener("scroll", f, true);
    window.addEventListener("resize", f);
    return () => {
      window.removeEventListener("scroll", f, true);
      window.removeEventListener("resize", f);
    };
  }, []);
  if (!anchor) return null;
  const r = anchor.getBoundingClientRect();
  const W = 320;
  const left = Math.max(8, Math.min(window.innerWidth - W - 8, r.left));
  const top = Math.min(window.innerHeight - 190, r.bottom + 8);
  const valid = mode === "url" ? !!url.trim() : page >= 1 && page <= pages;
  const save = () => valid && onSave(mode === "url" ? { url: normalizeUrl(url) } : { page });
  return createPortal(
    <div
      data-text-editor
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed z-[135] rounded-xl border border-[#cfcfcf] bg-white p-3 shadow-2xl"
      style={{ left, top, width: W }}
    >
      <div className="mb-2 flex items-center gap-1.5 text-[13px] font-bold text-[#222]">
        <Link2 size={15} className="text-[#1473e6]" /> {initial ? "Edytuj łącze" : "Nowe łącze"}
      </div>
      <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-[#efefef] p-0.5">
        {(
          [
            ["url", "Adres WWW / e-mail"],
            ["page", "Strona dokumentu"],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            onClick={() => setMode(v)}
            className={`h-7 rounded-md text-[12px] font-semibold ${mode === v ? "bg-white text-[#1473e6] shadow-sm" : "text-[#555]"}`}
          >
            {l}
          </button>
        ))}
      </div>
      {mode === "url" ? (
        <input
          autoFocus
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
          placeholder="https://przyklad.pl"
          className="h-8 w-full rounded-md border border-[#c9c9c9] px-2 text-[13px] outline-none focus:border-[#1473e6]"
        />
      ) : (
        <div className="flex items-center gap-2 text-[13px] text-[#444]">
          Przejdź do strony
          <input
            type="number"
            min={1}
            max={pages}
            value={page}
            onChange={(e) => setPage(Number(e.target.value) || 1)}
            className="h-8 w-20 rounded-md border border-[#c9c9c9] px-2 text-[13px] outline-none focus:border-[#1473e6]"
          />
          z {pages}
        </div>
      )}
      <div className="mt-3 flex items-center gap-2">
        {onDelete && (
          <button onClick={onDelete} className="flex h-8 items-center gap-1 rounded-md px-2 text-[12.5px] font-semibold text-[#c62828] hover:bg-[#fde8e8]">
            <Trash2 size={14} /> Usuń
          </button>
        )}
        <button onClick={onCancel} className="ml-auto h-8 rounded-full px-4 text-[12.5px] font-semibold text-[#444] hover:bg-[#eee]">
          Anuluj
        </button>
        <button
          onClick={save}
          disabled={!valid}
          className="h-8 rounded-full bg-[#1473e6] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0d66d0] disabled:bg-[#b9cfe9]"
        >
          Zapisz
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** Images and links of a page: select, move, resize, delete – plus drawing new link rectangles. */
export function ObjectsLayer({ doc, page, width, tool }: { doc: DocState; page: PageItem; width: number; tool: "text" | "link" }) {
  const { setPageObjects, notify } = useStore();
  const frameRef = useRef<HTMLDivElement>(null);
  const pw = page.rotation % 180 !== 0 ? page.h : page.w;
  const scale = width / pw;
  const [selImg, setSelImg] = useState<string | null>(null);
  const [selLink, setSelLink] = useState<string | null>(null);
  const [live, setLive] = useState<Geo | null>(null);
  const liveRef = useRef<Geo | null>(null);
  const [draw, setDraw] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null);
  const [pending, setPending] = useState<Geo | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  // obrazy wykryte w pliku PDF (jeszcze nieprzejęte do edycji)
  const [found, setFound] = useState<FoundImage[]>([]);
  const [grabbing, setGrabbing] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setFound([]);
    if (page.src && tool === "text") void findPageImages(page.src, page.index).then((l) => alive && setFound(l));
    return () => {
      alive = false;
    };
  }, [page.src, page.index, tool]);
  const taken = new Set((page.removedImages ?? []).map((r) => r.key));
  const fileImages = found.filter((f) => !taken.has(f.key));

  const takeImage = async (f: FoundImage, remove: boolean) => {
    if (!page.src || grabbing) return;
    setGrabbing(f.key);
    try {
      const removedImages = [...(page.removedImages ?? []), { key: f.key, ...f.box, rect: f.rect }];
      if (remove) {
        setPageObjects(doc.id, page.id, { removedImages }, "Usuń obraz z pliku");
        return;
      }
      const got = await grabImage(page.src, page.index, f);
      if (!got) {
        notify("Nie udało się odczytać tego obrazu.");
        return;
      }
      const id = uid("i");
      const url = URL.createObjectURL(new Blob([got.bytes as BlobPart], { type: got.mime }));
      const item: ImageEdit = { id, ...f.box, bytes: got.bytes, mime: got.mime, url, opacity: 1 };
      setPageObjects(doc.id, page.id, { removedImages, images: [...(page.images ?? []), item] }, "Edytuj obraz z pliku");
      setSelImg(id);
    } finally {
      setGrabbing(null);
    }
  };

  const images = page.images ?? [];
  const links = page.links ?? [];

  const setImages = (list: ImageEdit[], label: string) => setPageObjects(doc.id, page.id, { images: list }, label);
  const setLinks = (list: LinkEdit[], label: string) => setPageObjects(doc.id, page.id, { links: list }, label);

  // Delete key removes the selected object
  useEffect(() => {
    if (!selImg && !selLink) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (selImg) setImages(images.filter((i) => i.id !== selImg), "Usuń obraz");
        if (selLink) setLinks(links.filter((l) => l.id !== selLink), "Usuń łącze");
        setSelImg(null);
        setSelLink(null);
      } else if (e.key === "Escape") {
        setSelImg(null);
        setSelLink(null);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // click outside of any object clears the selection
  useEffect(() => {
    if (!selImg && !selLink) return;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("[data-object], [data-text-editor], [data-edit-panel]")) return;
      setSelImg(null);
      setSelLink(null);
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [selImg, selLink]);

  const startImg = (im: ImageEdit, mode: "move" | "resize", e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!frameRef.current) return;
    setSelImg(im.id);
    setSelLink(null);
    const frame = frameRef.current;
    const p0 = toLocal(e, frame, page, scale);
    const base = { x: im.x, y: im.y, w: im.w, h: im.h };
    const move = (ev: PointerEvent) => {
      const p = toLocal(ev, frame, page, scale);
      const dx = p.x - p0.x;
      const dy = p.y - p0.y;
      let g: Geo;
      if (mode === "move") g = { id: im.id, ...base, x: base.x + dx, y: base.y + dy };
      else {
        const nw = Math.max(12, base.w + dx);
        g = { id: im.id, x: base.x, y: base.y, w: nw, h: (base.h * nw) / base.w };
      }
      liveRef.current = g;
      setLive(g);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const g = liveRef.current;
      liveRef.current = null;
      setLive(null);
      if (g) setImages(images.map((i) => (i.id === g.id ? { ...i, x: g.x, y: g.y, w: g.w, h: g.h } : i)), mode === "move" ? "Przesuń obraz" : "Zmień rozmiar obrazu");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const startDraw = (e: React.PointerEvent) => {
    if (e.button !== 0 || !frameRef.current) return;
    e.preventDefault();
    const frame = frameRef.current;
    const p0 = toLocal(e, frame, page, scale);
    setSelLink(null);
    setDraw({ x0: p0.x, y0: p0.y, x: p0.x, y: p0.y });
    let last = p0;
    const move = (ev: PointerEvent) => {
      last = toLocal(ev, frame, page, scale);
      setDraw({ x0: p0.x, y0: p0.y, x: last.x, y: last.y });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDraw(null);
      const x = Math.max(0, Math.min(p0.x, last.x));
      const y = Math.max(0, Math.min(p0.y, last.y));
      const w = Math.min(page.w - x, Math.abs(last.x - p0.x));
      const h = Math.min(page.h - y, Math.abs(last.y - p0.y));
      if (w > 6 && h > 6) setPending({ id: uid("l"), x, y, w, h });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const geo = (o: Geo & { id: string }) => (live && live.id === o.id ? live : o);
  const selLinkObj = links.find((l) => l.id === selLink);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {tool === "link" && !pending && <div className="pointer-events-auto absolute inset-0 cursor-crosshair" onPointerDown={startDraw} />}
      <div ref={frameRef} style={frameStyle(page, scale)}>
        {tool === "text" &&
          fileImages.map((f) => {
            // obraz na większą część strony (skan / tło): tylko przyciski w rogu, żeby nie zasłaniać tekstu
            const large = f.box.w * f.box.h > page.w * page.h * 0.6;
            return (
              <div
                key={f.key}
                data-object
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (!large) void takeImage(f, false);
                }}
                className={`group absolute rounded-[2px] outline-dashed outline-1 outline-[#a23bd1]/60 ${large ? "pointer-events-none" : "pointer-events-auto cursor-pointer hover:bg-[#a23bd1]/10 hover:outline-2"}`}
                style={{ left: f.box.x * scale, top: f.box.y * scale, width: f.box.w * scale, height: f.box.h * scale }}
                title="Obraz z pliku – kliknij, aby przesuwać, skalować lub usunąć"
              >
                <div className={`pointer-events-auto absolute right-0.5 top-0.5 gap-1 ${large ? "flex" : "hidden group-hover:flex"}`}>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      void takeImage(f, false);
                    }}
                    className="h-6 rounded-md bg-white px-2 text-[11px] font-semibold text-[#6d1f99] shadow-md hover:bg-[#f4e9fb]"
                  >
                    {grabbing === f.key ? "…" : "Edytuj obraz"}
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      void takeImage(f, true);
                    }}
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-white text-[#c62828] shadow-md hover:bg-[#fde8e8]"
                    title="Usuń obraz z pliku"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}

        {images.map((im) => {
          const g = geo(im);
          const sel = selImg === im.id;
          return (
            <div
              key={im.id}
              data-object
              onPointerDown={(e) => startImg(im, "move", e)}
              className="pointer-events-auto cursor-move"
              style={{
                position: "absolute",
                left: g.x * scale,
                top: g.y * scale,
                width: g.w * scale,
                height: g.h * scale,
                outline: sel ? "1.5px solid #1473e6" : undefined,
                outlineOffset: 1,
              }}
              title="Przeciągnij, aby przesunąć. Delete usuwa obraz."
            >
              {sel && (
                <>
                  <div
                    onPointerDown={(e) => startImg(im, "resize", e)}
                    className="absolute -bottom-2 -right-2 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border-2 border-white bg-[#1473e6] shadow"
                    title="Zmień rozmiar"
                  />
                  <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      setImages(images.filter((i) => i.id !== im.id), "Usuń obraz");
                      setSelImg(null);
                    }}
                    className="absolute -right-2 -top-8 flex h-6 w-6 items-center justify-center rounded-md bg-white text-[#c62828] shadow-md hover:bg-[#fde8e8]"
                    title="Usuń obraz"
                  >
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          );
        })}

        {links.map((l) => (
          <div
            key={l.id}
            data-object
            ref={selLink === l.id ? setAnchor : undefined}
            onPointerDown={(e) => {
              e.stopPropagation();
              setSelLink(l.id);
              setSelImg(null);
            }}
            title={l.url ?? `Strona ${l.page}`}
            className="pointer-events-auto cursor-pointer"
            style={{
              position: "absolute",
              left: l.x * scale,
              top: l.y * scale,
              width: l.w * scale,
              height: l.h * scale,
              border: `1.5px ${selLink === l.id ? "solid" : "dashed"} #1473e6`,
              background: "rgba(20,115,230,0.10)",
            }}
          />
        ))}

        {draw && (
          <div
            style={{
              position: "absolute",
              left: Math.min(draw.x0, draw.x) * scale,
              top: Math.min(draw.y0, draw.y) * scale,
              width: Math.abs(draw.x - draw.x0) * scale,
              height: Math.abs(draw.y - draw.y0) * scale,
              border: "1.5px solid #1473e6",
              background: "rgba(20,115,230,0.15)",
            }}
          />
        )}
        {pending && (
          <div
            ref={setAnchor}
            style={{ position: "absolute", left: pending.x * scale, top: pending.y * scale, width: pending.w * scale, height: pending.h * scale, border: "1.5px solid #1473e6", background: "rgba(20,115,230,0.15)" }}
          />
        )}
      </div>

      {pending && (
        <LinkForm
          anchor={anchor}
          pages={doc.pages.length}
          onCancel={() => setPending(null)}
          onSave={(v) => {
            setLinks([...links, { id: pending.id, x: pending.x, y: pending.y, w: pending.w, h: pending.h, ...v }], "Dodaj łącze");
            setPending(null);
          }}
        />
      )}
      {selLinkObj && !pending && (
        <LinkForm
          key={selLinkObj.id}
          anchor={anchor}
          initial={selLinkObj}
          pages={doc.pages.length}
          onCancel={() => setSelLink(null)}
          onDelete={() => {
            setLinks(links.filter((l) => l.id !== selLinkObj.id), "Usuń łącze");
            setSelLink(null);
          }}
          onSave={(v) => {
            setLinks(links.map((l) => (l.id === selLinkObj.id ? { id: l.id, x: l.x, y: l.y, w: l.w, h: l.h, ...v } : l)), "Zmień łącze");
            setSelLink(null);
          }}
        />
      )}
    </div>
  );
}
