// Powloka podgladu (Next.js) – to NIE jest czesc aplikacji (aplikacja: Vite + Electron, pliki .bat, desktop/).
// Przed `next build` budujemy wlasciwa aplikacje do dist/index.html, ktora serwuje src/app/route.ts.
import { execSync } from "node:child_process";
import { statSync } from "node:fs";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

export default function config(phase: string): NextConfig {
  // Next laduje ten plik rowniez w procesach potomnych – swiezy dist/index.html oznacza, ze Vite juz budowal.
  const fresh = () => {
    try {
      return Date.now() - statSync("dist/index.html").mtimeMs < 60_000;
    } catch {
      return false;
    }
  };
  if (phase === PHASE_PRODUCTION_BUILD && !fresh()) {
    execSync("npx vite build", { stdio: "inherit" });
  }
  return { outputFileTracingIncludes: { "/": ["./dist/index.html"] } };
}
