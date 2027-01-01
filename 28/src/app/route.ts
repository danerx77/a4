// Adapter podgladu (powloka Next.js): serwuje zbudowana aplikacje PdfForge (dist/index.html – jeden plik).
// Wlasciwa aplikacja to Vite + Electron (pliki .bat, desktop/) – patrz agents.md. Ten plik jest tylko oknem podgladu.
import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

const FALLBACK = `<!doctype html><html lang="pl"><meta charset="utf-8"><title>PdfForge</title>
<body style="font-family:system-ui;padding:40px;max-width:640px;margin:auto">
<h1>PdfForge</h1><p>Brak pliku <code>dist/index.html</code>. Uruchom <code>npm run build:app</code> (Vite), a potem odswiez te strone.</p>
<p>EXE budujesz plikiem <code>buduj-exe.bat</code>.</p></body></html>`;

export async function GET() {
  try {
    const html = await readFile(path.join(process.cwd(), "dist", "index.html"), "utf8");
    return new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  } catch {
    return new Response(FALLBACK, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  }
}
