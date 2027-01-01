import { useRef, useState, type ReactNode } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Combine,
  Download,
  FilePlus2,
  ImagePlus,
  Italic,
  LayoutGrid,
  Link2,
  List,
  ListOrdered,
  PanelTop,
  Printer,
  RotateCw,
  Scissors,
  Stamp,
  Subscript,
  Superscript,
  Trash2,
  Type,
  Underline,
  X,
} from "lucide-react";
import { useStore } from "../store";
import type { DocState, ImageEdit, TextEdit } from "../lib/types";
import { FONTS, FONT_SIZES, hasContent } from "../lib/headerFooter";
import { LINE_H, applyList, listKind } from "../lib/textEdit";
import { pickFormat, setTextDefaults, useTextBridge } from "../lib/textBridge";
import { uid } from "../lib/pdf";

const iconBtn =
  "flex h-8 w-8 items-center justify-center rounded-md text-[#333] hover:bg-[#ececec] disabled:cursor-not-allowed disabled:text-[#b5b5b5] disabled:hover:bg-transparent data-[on=true]:bg-[#d6e6fb] data-[on=true]:text-[#0b4fa8]";
const field = "h-8 rounded-md border border-[#c9c9c9] bg-white px-2 text-[13px] outline-none focus:border-[#1473e6]";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-[#e6e6e6] px-4 py-3">
      <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#6b6b6b]">{title}</div>
      {children}
    </section>
  );
}

function Row({ icon, label, onClick, disabled, active, caret, children }: { icon: ReactNode; label: string; onClick?: () => void; disabled?: boolean; active?: boolean; caret?: boolean; children?: ReactNode }) {
  return (
    <div className="relative">
      <button
        onClick={onClick}
        disabled={disabled}
        className={`flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13.5px] transition-colors ${
          active ? "bg-[#222] font-semibold text-white" : "text-[#222] hover:bg-[#f0f0f0]"
        } disabled:cursor-not-allowed disabled:text-[#aaa] disabled:hover:bg-transparent`}
      >
        <span className="flex w-5 shrink-0 justify-center">{icon}</span>
        <span className="flex-1">{label}</span>
        {caret && <ChevronDown size={13} className="opacity-60" />}
      </button>
      {children}
    </div>
  );
}

function DropMenu({ items, onClose }: { items: { label: string; disabled?: boolean; onClick: () => void }[]; onClose: () => void }) {
  return (
    <>
      <div className="fixed inset-0 z-[70]" onMouseDown={onClose} />
      <div className="absolute left-2 right-2 top-full z-[75] mt-1 overflow-hidden rounded-lg border border-[#d4d4d4] bg-white py-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.22)]">
        {items.map((it) => (
          <button
            key={it.label}
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.onClick();
            }}
            className="block w-full px-4 py-[7px] text-left text-[13px] text-[#1f1f1f] hover:bg-[#e8f0fb] disabled:cursor-default disabled:text-[#a4a4a4] disabled:hover:bg-transparent"
          >
            {it.label}
          </button>
        ))}
      </div>
    </>
  );
}

async function readImage(file: File): Promise<{ bytes: Uint8Array; mime: ImageEdit["mime"]; url: string; w: number; h: number }> {
  const bmp = await createImageBitmap(file);
  let bytes: Uint8Array;
  let mime: ImageEdit["mime"];
  if (file.type === "image/jpeg") {
    bytes = new Uint8Array(await file.arrayBuffer());
    mime = "image/jpeg";
  } else {
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
    if (!blob) throw new Error("Nie można przetworzyć obrazu.");
    bytes = new Uint8Array(await blob.arrayBuffer());
    mime = "image/png";
  }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const out = { bytes, mime, url, w: bmp.width, h: bmp.height };
  bmp.close();
  return out;
}

export function EditPanel({
  doc,
  onClose,
  onHF,
  onWatermark,
  onMerge,
  onPrint,
}: {
  doc: DocState;
  onClose: () => void;
  onHF: () => void;
  onWatermark: () => void;
  onMerge: () => void;
  onPrint: () => void;
}) {
  const store = useStore();
  const { ui, setUI } = store;
  const { active, defaults } = useTextBridge();
  const [menu, setMenu] = useState<"hf" | "wm" | null>(null);
  const [more, setMore] = useState(false);
  const imgRef = useRef<HTMLInputElement>(null);

  const idx = Math.max(0, Math.min(ui.page, doc.pages.length - 1));
  const page = doc.pages[idx];

  /** the format that is shown: the edited text, otherwise the format of the next new text */
  const cur: Partial<TextEdit> = active ? active.draft : defaults;
  const font = cur.font ?? "arial";
  const size = cur.size ?? 14;
  const patch = (p: Partial<TextEdit>) => {
    if (active) active.patch(p);
    else setTextDefaults(pickFormat(p));
  };
  const sizes = FONT_SIZES.includes(size) ? FONT_SIZES : [...FONT_SIZES, size].sort((a, b) => a - b);
  const lineH = cur.lineH ?? LINE_H;
  const kind = active ? listKind(active.draft.text) : "none";
  const toggleList = (k: "bullet" | "number") => {
    if (!active) return;
    active.patch({ text: applyList(active.draft.text, kind === k ? "none" : k) });
  };

  const addImage = async (file: File) => {
    if (!page) return;
    try {
      const img = await readImage(file);
      const maxW = page.w * 0.5;
      const maxH = page.h * 0.5;
      const k = Math.min(1, maxW / (img.w * 0.75), maxH / (img.h * 0.75));
      const w = img.w * 0.75 * k;
      const h = img.h * 0.75 * k;
      const item: ImageEdit = { id: uid("i"), x: (page.w - w) / 2, y: (page.h - h) / 2, w, h, bytes: img.bytes, mime: img.mime, url: img.url, opacity: 1 };
      store.setPageObjects(doc.id, page.id, { images: [...(page.images ?? []), item] }, "Dodaj obraz");
      store.notify("Dodano obraz – przeciągnij go, aby przesunąć; róg zmienia rozmiar.");
    } catch (e) {
      store.notify((e as Error).message || "Nie udało się wczytać obrazu.");
    }
  };

  const hf = doc.hf;
  const hasHF = hf.enabled && hasContent(hf);
  const hasWm = !!doc.wm?.enabled;

  return (
    <aside data-edit-panel className="flex w-[318px] shrink-0 flex-col border-l border-[#d0d0d0] bg-white">
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-[#e6e6e6] px-4">
        <b className="text-[15px] text-[#111]">Edytuj PDF</b>
        <button onClick={onClose} className="rounded p-1 text-[#444] hover:bg-[#eee]" aria-label="Zamknij panel">
          <X size={16} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="border-b border-[#e6e6e6] px-4 py-3 text-[12px] leading-relaxed text-[#555]">
          {ui.editTool === "link" ? (
            <>Zaznacz myszą obszar na stronie, aby dodać łącze (adres WWW lub inna strona dokumentu).</>
          ) : (
            <>
              Kliknij stronę, aby dodać tekst; każde kliknięcie tworzy nowe pole, a <b>Gotowe</b> kończy edycję. Przeciągaj uchwyt, aby przenieść tekst. Kliknij istniejący
              tekst, aby go zmienić.
            </>
          )}
        </div>

        <Section title="Formatuj tekst">
          <div className="mb-2 text-[11px] text-[#888]">{active ? "Dotyczy edytowanego tekstu" : "Dotyczy nowo dodawanego tekstu"}</div>
          <select value={font} onChange={(e) => patch({ font: e.target.value as TextEdit["font"] })} className={`${field} w-full`} title="Czcionka">
            {FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          <div className="mt-2 flex items-center gap-1.5">
            <select value={size} onChange={(e) => patch({ size: Number(e.target.value) })} className={`${field} w-[78px]`} title="Rozmiar (pt)">
              {sizes.map((s) => (
                <option key={s} value={s}>
                  {Math.round(s * 10) / 10} pt
                </option>
              ))}
            </select>
            <input
              type="color"
              value={cur.color ?? "#000000"}
              onChange={(e) => patch({ color: e.target.value })}
              className="h-8 w-9 cursor-pointer rounded-md border border-[#c9c9c9] bg-white p-0.5"
              title="Kolor tekstu"
            />
            <div className="mx-1 h-5 w-px bg-[#dcdcdc]" />
            <button className={iconBtn} data-on={kind === "bullet"} disabled={!active} title="Lista punktowana" onClick={() => toggleList("bullet")}>
              <List size={16} />
            </button>
            <button className={iconBtn} data-on={kind === "number"} disabled={!active} title="Lista numerowana" onClick={() => toggleList("number")}>
              <ListOrdered size={16} />
            </button>
          </div>

          <div className="mt-2 flex items-center gap-1">
            <button className={iconBtn} data-on={!!cur.bold} title="Pogrubienie" onClick={() => patch({ bold: !cur.bold })}>
              <Bold size={16} />
            </button>
            <button className={iconBtn} data-on={!!cur.italic} title="Kursywa" onClick={() => patch({ italic: !cur.italic })}>
              <Italic size={16} />
            </button>
            <button className={iconBtn} data-on={!!cur.underline} title="Podkreślenie" onClick={() => patch({ underline: !cur.underline })}>
              <Underline size={16} />
            </button>
            <div className="mx-1 h-5 w-px bg-[#dcdcdc]" />
            <button className={iconBtn} data-on={cur.script === "super"} title="Indeks górny" onClick={() => patch({ script: cur.script === "super" ? "normal" : "super" })}>
              <Superscript size={16} />
            </button>
            <button className={iconBtn} data-on={cur.script === "sub"} title="Indeks dolny" onClick={() => patch({ script: cur.script === "sub" ? "normal" : "sub" })}>
              <Subscript size={16} />
            </button>
            <div className="mx-1 h-5 w-px bg-[#dcdcdc]" />
            {(
              [
                ["left", <AlignLeft size={16} key="l" />, "Do lewej"],
                ["center", <AlignCenter size={16} key="c" />, "Wyśrodkuj"],
                ["right", <AlignRight size={16} key="r" />, "Do prawej"],
              ] as const
            ).map(([a, ic, t]) => (
              <button key={a} className={iconBtn} data-on={(cur.align ?? "left") === a} title={t} onClick={() => patch({ align: a })}>
                {ic}
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-[#666]">
            <label className="block">
              Interlinia
              <select value={String(lineH)} onChange={(e) => patch({ lineH: Number(e.target.value) })} className={`${field} mt-0.5 w-full !px-1`} title="Odstęp między wierszami">
                {[1, 1.1, 1.2, 1.3, 1.5, 1.75, 2, 2.5, 3].map((v) => (
                  <option key={v} value={v}>
                    {v === 1.2 ? "Auto" : v.toFixed(2).replace(/0$/, "")}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              Odstęp znaków
              <input
                type="number"
                step={0.5}
                min={-5}
                max={50}
                value={cur.tracking ?? 0}
                onChange={(e) => patch({ tracking: Math.max(-5, Math.min(50, Number(e.target.value) || 0)) })}
                className={`${field} mt-0.5 w-full !px-1`}
                title="Odstęp między znakami (pt)"
              />
            </label>
            <label className="block">
              Skala poz. %
              <input
                type="number"
                step={5}
                min={30}
                max={300}
                value={cur.hscale ?? 100}
                onChange={(e) => patch({ hscale: Math.max(30, Math.min(300, Number(e.target.value) || 100)) })}
                className={`${field} mt-0.5 w-full !px-1`}
                title="Skala pozioma znaków (%)"
              />
            </label>
          </div>
        </Section>

        <Section title={`Modyfikuj stronę${page ? ` (${idx + 1} z ${doc.pages.length})` : ""}`}>
          <div className="flex items-center gap-1">
            <button className={iconBtn} disabled={!page} title="Obróć stronę w prawo" onClick={() => page && store.rotate(doc.id, [page.id], 90)}>
              <RotateCw size={17} />
            </button>
            <button className={iconBtn} disabled={!page} title="Wstaw pustą stronę po bieżącej" onClick={() => store.insertBlank(doc.id, idx + 1)}>
              <FilePlus2 size={17} />
            </button>
            <button className={iconBtn} disabled={!page} title="Wyodrębnij stronę do nowego pliku" onClick={() => page && store.extract(doc.id, [page.id])}>
              <Scissors size={17} />
            </button>
            <button
              className={`${iconBtn} hover:!bg-[#fde8e8] hover:!text-[#c62828]`}
              disabled={!page || doc.pages.length < 2}
              title="Usuń bieżącą stronę"
              onClick={() => page && store.remove(doc.id, [page.id])}
            >
              <Trash2 size={17} />
            </button>
          </div>
          <div className="mt-1">
            <Row icon={<LayoutGrid size={16} />} label="Organizuj strony" onClick={() => setUI({ mode: "organize", textTool: false })} />
          </div>
        </Section>

        <Section title="Dodaj zawartość">
          <Row icon={<Type size={17} />} label="Tekst" active={ui.editTool === "text"} onClick={() => setUI({ editTool: "text" })} />
          <Row icon={<ImagePlus size={17} />} label="Obraz" disabled={!page} onClick={() => imgRef.current?.click()} />
          <Row icon={<PanelTop size={17} />} label="Nagłówek i stopka" caret onClick={() => setMenu(menu === "hf" ? null : "hf")}>
            {menu === "hf" && (
              <DropMenu
                onClose={() => setMenu(null)}
                items={[
                  { label: "Dodaj nagłówek i stopkę…", disabled: hasHF, onClick: onHF },
                  { label: "Zaktualizuj nagłówek i stopkę…", disabled: !hasHF, onClick: onHF },
                  {
                    label: "Usuń nagłówek i stopkę",
                    disabled: !hasHF,
                    onClick: () => {
                      if (window.confirm("Usunąć nagłówek, stopkę i numerację stron z tego dokumentu?")) store.clearHF(doc.id);
                    },
                  },
                ]}
              />
            )}
          </Row>
          <Row icon={<Stamp size={17} />} label="Znak wodny" caret onClick={() => setMenu(menu === "wm" ? null : "wm")}>
            {menu === "wm" && (
              <DropMenu
                onClose={() => setMenu(null)}
                items={[
                  { label: "Dodaj znak wodny…", disabled: hasWm, onClick: onWatermark },
                  { label: "Zaktualizuj znak wodny…", disabled: !hasWm, onClick: onWatermark },
                  { label: "Usuń znak wodny", disabled: !hasWm, onClick: () => store.setWatermark(doc.id, undefined) },
                ]}
              />
            )}
          </Row>
          <Row icon={<Link2 size={17} />} label="Łącze" active={ui.editTool === "link"} onClick={() => setUI({ editTool: ui.editTool === "link" ? "text" : "link" })} />
          <button onClick={() => setMore((v) => !v)} className="mt-1 px-2 text-[13px] font-medium text-[#1473e6] hover:underline">
            {more ? "Mniej" : "Więcej"}
          </button>
          {more && (
            <div className="mt-1">
              <Row icon={<RotateCw size={16} className="-scale-x-100" />} label="Obróć stronę w lewo" disabled={!page} onClick={() => page && store.rotate(doc.id, [page.id], -90)} />
              <Row icon={<FilePlus2 size={16} />} label="Duplikuj stronę" disabled={!page} onClick={() => page && store.duplicate(doc.id, [page.id])} />
              <Row
                icon={<Download size={16} />}
                label="Zapisz plik PDF"
                onClick={() => void store.save(doc.id)}
              />
            </div>
          )}
        </Section>

        <Section title="Inne opcje">
          <Row icon={<Combine size={17} />} label="Połącz pliki" onClick={onMerge} />
          <Row icon={<Printer size={17} />} label="Drukuj…" onClick={onPrint} />
        </Section>
      </div>

      <input
        ref={imgRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void addImage(f);
        }}
      />
    </aside>
  );
}
