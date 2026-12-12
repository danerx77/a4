import { ArrowRightLeft, Copy, FilePlus2 } from "lucide-react";
import type { MenuItem } from "../components/Menu";

const PALETTE = ["#1473e6", "#2d9d78", "#d9480f", "#8a3ffc", "#c2185b", "#b58900", "#00838f", "#5c6bc0"];

export function srcColor(srcId: string | null): string {
  if (!srcId) return "#9a9a9a";
  let h = 0;
  for (let i = 0; i < srcId.length; i++) h = (h * 31 + srcId.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

interface TransferStore {
  docs: { id: string; name: string; pages: unknown[] }[];
  transfer: (o: { fromDoc: string; ids: string[]; toDoc: string | "new"; index: number; copy: boolean }) => string | null;
  notify: (msg: string, action?: { label: string; run: () => void }) => void;
  showDoc: (id: string) => void;
}

/** Menu entries to move / copy the given pages to another open file (or a new one). */
export function transferItems(store: TransferStore, docId: string, ids: string[]): MenuItem[] {
  if (!ids.length) return [];
  const others = store.docs.filter((d) => d.id !== docId);
  const run = (toDoc: string | "new", copy: boolean) => {
    const to = store.transfer({
      fromDoc: docId,
      ids,
      toDoc,
      index: toDoc === "new" ? 0 : (store.docs.find((d) => d.id === toDoc)?.pages.length ?? 0),
      copy,
    });
    if (to) {
      const name = toDoc === "new" ? "nowego pliku" : `„${store.docs.find((d) => d.id === toDoc)?.name}”`;
      store.notify(`${copy ? "Skopiowano" : "Przeniesiono"} ${ids.length} str. do ${name}`, {
        label: "Pokaż",
        run: () => store.showDoc(to),
      });
    }
  };
  const items: MenuItem[] = [{ header: true, label: "Przenieś do pliku" }];
  others.forEach((d) =>
    items.push({ label: d.name, icon: <ArrowRightLeft size={14} />, onClick: () => run(d.id, false) }),
  );
  items.push({ label: "Nowy plik", icon: <FilePlus2 size={14} />, onClick: () => run("new", false) });
  if (others.length) {
    items.push({ separator: true }, { header: true, label: "Kopiuj do pliku" });
    others.forEach((d) => items.push({ label: d.name, icon: <Copy size={14} />, onClick: () => run(d.id, true) }));
  }
  return items;
}
