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
  // nigdy nie ładuj cudzego postcss.config.* z folderów nadrzędnych (Tailwind działa przez @tailwindcss/vite)
  css: { postcss: { plugins: [] } },
  // folder public/ należy do podglądu platformy (Next.js) – nie kopiuj go do dist/index.html
  publicDir: false,
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
