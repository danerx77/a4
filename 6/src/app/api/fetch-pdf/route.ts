import { lookup } from "node:dns/promises";
import net from "node:net";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 150 * 1024 * 1024;
const MAX_REDIRECTS = 6;
const TIMEOUT_MS = 45_000;

function json(error: string, status: number) {
  return Response.json({ error }, { status });
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
}

async function assertPublic(u: URL) {
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Dozwolone są tylko adresy http:// i https://.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Ten adres jest niedozwolony.");
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error("Ten adres jest niedozwolony.");
}

/** Turns "share" links of popular clouds into direct download links. */
function directLink(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return raw;
  }
  const host = u.hostname.toLowerCase();
  if (host === "1drv.ms" || host === "onedrive.live.com" || host.endsWith(".onedrive.live.com")) {
    const b64 = Buffer.from(raw).toString("base64").replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-");
    return `https://api.onedrive.com/v1.0/shares/u!${b64}/root/content`;
  }
  if (host.endsWith(".sharepoint.com") || host === "sharepoint.com") {
    u.searchParams.set("download", "1");
    return u.toString();
  }
  if (host === "drive.google.com" || host === "docs.google.com") {
    const id = /\/d\/([\w-]{10,})/.exec(u.pathname)?.[1] ?? u.searchParams.get("id");
    if (id) return `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;
  }
  if (host === "www.dropbox.com" || host === "dropbox.com") {
    u.searchParams.delete("dl");
    u.searchParams.set("dl", "1");
    return u.toString();
  }
  return raw;
}

function fileNameFrom(res: Response, finalUrl: URL): string {
  const cd = res.headers.get("content-disposition") ?? "";
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(cd)?.[1];
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(cd)?.[1];
  let name = "";
  try {
    name = star ? decodeURIComponent(star.trim()) : (plain ?? "").trim();
  } catch {
    name = (plain ?? "").trim();
  }
  if (!name) name = decodeURIComponent(finalUrl.pathname.split("/").filter(Boolean).pop() ?? "");
  name = name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "z-internetu";
  return /\.pdf$/i.test(name) ? name : `${name}.pdf`;
}

export async function GET(req: Request) {
  const target = new URL(req.url).searchParams.get("url")?.trim();
  if (!target) return json("Brak adresu URL.", 400);
  if (target.length > 4000) return json("Adres jest zbyt długi.", 400);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let current = new URL(directLink(target));
    let res: Response | null = null;
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      await assertPublic(current);
      res = await fetch(current, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "user-agent": "Mozilla/5.0 PdfCraft", accept: "application/pdf,application/octet-stream,*/*" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location")!, current);
        res = null;
        continue;
      }
      break;
    }
    if (!res) return json("Zbyt wiele przekierowań.", 502);
    if (!res.ok) return json(`Serwer zwrócił błąd ${res.status}. Sprawdź, czy link jest publiczny („każdy z linkiem”).`, 502);

    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > MAX_BYTES) return json("Plik jest zbyt duży (limit 150 MB).", 413);

    const reader = res.body?.getReader();
    if (!reader) return json("Pusta odpowiedź serwera.", 502);
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_BYTES) {
        ctrl.abort();
        return json("Plik jest zbyt duży (limit 150 MB).", 413);
      }
      chunks.push(value);
    }
    const body = Buffer.concat(chunks);
    const head = body.subarray(0, 1100).toString("latin1");
    if (!head.includes("%PDF")) {
      return json("Ten adres nie wskazuje bezpośrednio na plik PDF (to strona WWW). Użyj linku do pobrania pliku lub udostępnienia „każdy z linkiem”.", 422);
    }
    return new Response(body, {
      headers: {
        "content-type": "application/pdf",
        "cache-control": "no-store",
        "x-file-name": encodeURIComponent(fileNameFrom(res, current)),
      },
    });
  } catch (e) {
    const msg = (e as Error).name === "AbortError" ? "Przekroczono czas pobierania." : (e as Error).message || "Nie udało się pobrać pliku.";
    return json(msg, 502);
  } finally {
    clearTimeout(timer);
  }
}
