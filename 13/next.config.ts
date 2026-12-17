import type { NextConfig } from "next";

// PdfCraft (folder pdfcraft/, aplikacja Vite) jest budowany do jednego pliku public/pdfcraft/index.html
// i serwowany pod adresem „/”. Windows: uruchom.bat / buduj-exe.bat w folderze pdfcraft/.
const nextConfig: NextConfig = {
  async rewrites() {
    return {
      beforeFiles: [{ source: "/", destination: "/pdfcraft/index.html" }],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
