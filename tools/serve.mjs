//! Static file server for the built web app — no dependencies.
//!
//! Usage: node tools/serve.mjs [--port 8000] [--host 0.0.0.0]
//!
//! Works on Windows too (paths are resolved with `fileURLToPath`, so drive
//! letters and spaces in the project path are handled correctly).
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const port = Number(argValue('--port', process.env.PORT || 8000));
const host = argValue('--host', '0.0.0.0');
const root = fileURLToPath(new URL('../web/', import.meta.url));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
};

const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
  const path = normalize(join(root, rel));
  if (!path.startsWith(normalize(root.endsWith(sep) ? root : root + sep))) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('403 – zabronione');
    return;
  }
  let target = path;
  if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
  if (!existsSync(target)) {
    console.error('404', rel);
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('404 – nie znaleziono: ' + url);
    return;
  }
  res.writeHead(200, {
    'content-type': MIME[extname(target).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-cache',
  });
  createReadStream(target).pipe(res);
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`Port ${port} jest juz zajety. Sprobuj: node tools/serve.mjs --port 8001`);
  } else {
    console.error('Blad serwera:', err && err.message ? err.message : err);
  }
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log(`PdfForge -> http://localhost:${port}  (katalog: ${root})`);
  console.log('Zatrzymanie: Ctrl+C');
});
