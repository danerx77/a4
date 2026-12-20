import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  // Własna (pusta) konfiguracja PostCSS: Vite nie szuka cudzego postcss.config.* (powłoka Next.js do podglądu w chmurze),
  // a Tailwind obsługuje wtyczka @tailwindcss/vite. Dzięki temu budowanie w Windows nie zależy od plików Next.js.
  css: { postcss: { plugins: [] } },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
