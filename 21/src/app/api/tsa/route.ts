import { lookup } from "dns/promises";
import net from "net";

// Proxy serwera znacznika czasu (RFC 3161) dla wersji w przeglądarce / podglądu w chmurze – przeglądarka nie może
// wysłać zapytania do TSA bezpośrednio (CORS). EXE używa własnego IPC (desktop/main.cjs). Ochrona SSRF: tylko adresy publiczne.
export const dynamic = "force-dynamic";

function isPrivate(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:");
}

export async function POST(req: Request) {
  const target = new URL(req.url).searchParams.get("url") ?? "";
  let u: URL;
  try {
    u = new URL(target);
  } catch {
    return Response.json({ error: "Nieprawidłowy adres TSA." }, { status: 400 });
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return Response.json({ error: "Adres TSA musi zaczynać się od http:// lub https://." }, { status: 400 });
  try {
    const addrs = net.isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivate(a.address))) return Response.json({ error: "Adres TSA wskazuje sieć prywatną – zablokowano." }, { status: 400 });
    const body = new Uint8Array(await req.arrayBuffer());
    if (body.length > 4096) return Response.json({ error: "Zapytanie jest zbyt duże." }, { status: 400 });
    const res = await fetch(u, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: { "content-type": "application/timestamp-query", accept: "application/timestamp-reply" },
      body,
    });
    if (!res.ok) return Response.json({ error: `Serwer TSA zwrócił błąd ${res.status}.` }, { status: 502 });
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > 200000) return Response.json({ error: "Odpowiedź TSA jest zbyt duża." }, { status: 502 });
    return new Response(buf, { headers: { "content-type": "application/timestamp-reply", "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message || "Nie udało się połączyć z serwerem TSA." }, { status: 502 });
  }
}
