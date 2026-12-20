import { promises as fs } from "fs";
import path from "path";

// Podgląd w chmurze: strona główna serwuje zbudowaną aplikację PdfForge (jeden plik dist/index.html z Vite).
// Aplikacja desktopowa (EXE) i uruchom.bat NIE używają tej części – patrz agents.md, sekcja „Powłoka Next.js”.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const html = await fs.readFile(path.join(process.cwd(), "dist", "index.html"), "utf8");
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  } catch {
    return new Response("Brak dist/index.html – uruchom: npm run build:app", { status: 503 });
  }
}
