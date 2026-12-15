"use client";

import dynamic from "next/dynamic";

const PdfCraftApp = dynamic(() => import("@/pdfcraft/PdfCraftApp"), {
  ssr: false,
  loading: () => (
    <div className="flex h-screen items-center justify-center text-sm text-neutral-500">Ładowanie PdfCraft…</div>
  ),
});

export default function HomePage() {
  return <PdfCraftApp />;
}
