// Hook electron-builder: wpisuje ikonę do PdfForge.exe (wnętrze wersji przenośnej) za pomocą rcedit.
// Dzięki temu ikona jest poprawna także przy "signAndEditExecutable": false (bez pobierania winCodeSign).
// Błąd tego kroku NIE przerywa budowania – wersja przenośna i tak dostaje ikonę z build/icon.ico.
const path = require("path");
const fs = require("fs");

exports.default = async function afterPack(context) {
  try {
    if (context.electronPlatformName !== "win32") return;
    const exe = path.join(context.appOutDir, context.packager.appInfo.productFilename + ".exe");
    const ico = path.join(context.packager.projectDir, "build", "icon.ico");
    if (!fs.existsSync(exe) || !fs.existsSync(ico)) return;
    let rcedit;
    try {
      rcedit = require("rcedit");
    } catch {
      console.log("  • rcedit niedostępny – pomijam wpis ikony do wnętrza EXE");
      return;
    }
    await (rcedit.rcedit || rcedit)(exe, {
      icon: ico,
      "version-string": { ProductName: "PdfForge", FileDescription: "PdfForge - edytor, organizer i drukarka PDF" },
    });
    console.log("  • ikona PdfForge wpisana do " + path.basename(exe));
  } catch (e) {
    console.log("  • nie udało się wpisać ikony przez rcedit (pomijam): " + (e && e.message));
  }
};
