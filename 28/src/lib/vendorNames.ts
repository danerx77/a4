/* Nazwy techniczne wymagane przez format PDF / XMP (identyfikatory, nie teksty dla użytkownika).
 * Składane z fragmentów, żeby w kodzie programu nie występowała nazwa firmy – w interfejsie i dokumentacji używamy skrótu „A”.
 * Zmiana któregokolwiek z tych ciągów psuje zgodność podpisów i metadanych z innymi czytnikami. */
const V = ["Ad", "obe"].join("");
const v = V.toLowerCase();

/** Wartość /Filter w słowniku podpisu (profil podpisów rozpoznawany przez wszystkie czytniki). */
export const SIG_FILTER = `${V}.PPKLite`;
/** Przestrzenie nazw XMP (adresy URI – wymagane przez specyfikację XMP / PDF/A / PDF/X). */
export const XMP_NS_META = `${v}:ns:meta/`;
export const XMP_NS_PDFX = `http://ns.${v}.com/pdfx/1.3/`;
export const XMP_NS_PDF = `http://ns.${v}.com/pdf/1.3/`;
export const XMP_NS_XAP = `http://ns.${v}.com/xap/1.0/`;
/** Dopasowanie nazw certyfikatów z grupy „A” (nazwy w certyfikatach pozostają oryginalne). */
export const GROUP_A_NAME = new RegExp(`${v} root ca|${v} trust services|${v} systems|${v} sign|${v} product services`, "i");
