import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "PdfCraft – edytuj, organizuj i drukuj PDF",
  description: "Edytor, organizer i drukarka plików PDF. Wszystko działa lokalnie w przeglądarce.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
