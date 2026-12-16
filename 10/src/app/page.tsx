import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** PdfCraft (Vite + React, katalog `pdfcraft/`) jest budowany do jednego pliku i serwowany z `public/pdfcraft/`. */
export default function HomePage() {
  redirect("/pdfcraft/index.html");
}
