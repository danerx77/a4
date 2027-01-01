import { useState } from "react";
import { Link2 } from "lucide-react";
import { Modal } from "./AppDialogs";
import { useStore } from "../store";

export function UrlDialog({ onClose }: { onClose: () => void }) {
  const { openFromUrl } = useStore();
  const [url, setUrl] = useState("");
  const go = () => {
    if (!url.trim()) return;
    onClose();
    void openFromUrl(url);
  };
  return (
    <Modal
      title="Otwórz z adresu URL"
      icon={<Link2 size={18} />}
      onClose={onClose}
      width={560}
      footer={
        <>
          <button onClick={onClose} className="h-8 rounded-full px-5 text-[13px] font-semibold text-[#444] hover:bg-[#eee]">
            Anuluj
          </button>
          <button
            onClick={go}
            disabled={!url.trim()}
            className="h-8 rounded-full bg-[#1473e6] px-5 text-[13px] font-semibold text-white hover:bg-[#0d66d0] disabled:bg-[#b9cfe9]"
          >
            Otwórz
          </button>
        </>
      }
    >
      <p className="mb-3 text-[12.5px] leading-relaxed text-[#555]">
        Wklej link do pliku PDF z chmury lub internetu. Obsługiwane są linki udostępniania <b>OneDrive / SharePoint</b>, <b>Dysku Google</b>, <b>Dropbox</b> oraz zwykłe adresy
        https://… prowadzące do pliku. Plik musi być dostępny dla „każdego, kto ma link”.
      </p>
      <input
        autoFocus
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") go();
        }}
        placeholder="https://1drv.ms/b/… lub https://drive.google.com/file/d/…"
        className="h-9 w-full rounded-lg border border-[#c9c9c9] px-3 text-[13px] outline-none focus:border-[#1473e6]"
      />
      <p className="mt-3 text-[12px] leading-relaxed text-[#777]">
        Plik z telefonu? Podłącz telefon, kliknij „Otwórz” (Ctrl+O) i wybierz plik w oknie systemowym – przeciąganie z urządzeń MTP nie zawsze działa w przeglądarkach.
      </p>
    </Modal>
  );
}
