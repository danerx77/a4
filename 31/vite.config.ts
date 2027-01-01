import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
// @ts-expect-error – wtyczka w czystym JS
import woff2Ttf from "./scripts/vite-woff2-ttf.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  plugins: [woff2Ttf(), react(), tailwindcss(), viteSingleFile()],
  // Vite NIE czyta postcss.config.mjs powloki podgladu (Next.js) – Tailwind idzie przez @tailwindcss/vite.
  css: { postcss: { plugins: [] } },
  // public/ nalezy do powloki podgladu – nie kopiujemy go do dist/
  publicDir: false,
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
