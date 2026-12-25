// Minimal static file server for the built app (no dependencies).
// Usage: node tools/serve.mjs [--port 8000] [--host 0.0.0.0]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const port = Number(argValue('--port', process.env.PORT || 8000));
const host = argValue('--host', '0.0.0.0');
const root = new URL('../web/', import.meta.url).pathname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let path = normalize(join(root, url === '/' ? 'index.html' : url));
  if (!path.startsWith(normalize(root + sep)) && path !== normalize(root)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html');
  if (!existsSync(path)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('404 – nie znaleziono: ' + url);
    return;
  }
  res.writeHead(200, {
    'content-type': MIME[extname(path).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-cache',
  });
  createReadStream(path).pipe(res);
});

server.listen(port, host, () => {
  console.log(`PdfForge → http://localhost:${port}  (katalog: web/, host: ${host})`);
  console.log('Zatrzymanie: Ctrl+C');
});
