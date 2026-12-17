import { redirect } from "next/navigation";

/**
 * Szkielet platformy (Next.js) tylko serwuje zbudowaną aplikację PdfCraft – podgląd w przeglądarce.
 * Prawdziwy program to aplikacja Vite w src/ (uruchom.bat / buduj-exe.bat). Patrz agents.md → „Struktura”.
 */
export default function HomePage() {
  redirect("/preview/index.html");
}
