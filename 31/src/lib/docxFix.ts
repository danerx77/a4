/* Normalizacja DOCX przed konwersją przez Microsoft Word / LibreOffice.
 * Niektóre edytory zapisują paski i linie (zwykły kształt `wps`) jako alternatywę `Requires="wpg"`, a w zapasowym VML
 * odwołują się do typu kształtu `#_x0000_t1`, którego w pliku nie ma – część programów pomija wtedy paski całkowicie.
 * Poprawiamy tylko te dwa zapisy; treść dokumentu się nie zmienia. */
import JSZip from "jszip";

export function fixShapeXml(xml: string): string {
  return xml
    .replace(/<mc:Choice Requires="wpg">([\s\S]*?)<\/mc:Choice>/g, (all, inner: string) => (inner.includes("<wps:wsp") && !inner.includes("<wpg:") ? `<mc:Choice Requires="wps">${inner}</mc:Choice>` : all))
    .replace(/<v:shape\b([^>]*?)\btype="#_x0000_t1"([^>]*?)(\/>|>([\s\S]*?)<\/v:shape>)/g, (all, before: string, after: string, end: string, inner: string | undefined) => {
      if (xml.includes('<v:shapetype id="_x0000_t1"')) return all;
      const attrs = `${before}${after}`.replace(/\so:spt="[^"]*"/, "");
      return end === "/>" ? `<v:rect${attrs}/>` : `<v:rect${attrs}>${inner ?? ""}</v:rect>`;
    });
}

/** zwraca poprawiony plik; gdy nic nie trzeba zmieniać albo plik nie jest DOCX – oryginał */
export async function fixDocxForOffice(name: string, data: Uint8Array): Promise<Uint8Array> {
  if (!/\.(docx|docm|dotx|dotm)$/i.test(name)) return data;
  try {
    const zip = await JSZip.loadAsync(data);
    let changed = false;
    for (const path of Object.keys(zip.files).filter((p) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(p))) {
      const xml = await zip.file(path)!.async("string");
      const fixed = fixShapeXml(xml);
      if (fixed !== xml) {
        zip.file(path, fixed);
        changed = true;
      }
    }
    return changed ? await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }) : data;
  } catch {
    return data;
  }
}
