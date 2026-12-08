// Take the four screenshots of Pitch Kings from the real game: serve game/ with a
// tiny static server, open each ?shot= scene in Chromium, wait for the scene to paint
// (window.__shotReady), and save a 1280x480 image. If a PNG is over 256 KiB the shot
// is saved as JPEG at quality 85 under the same name with .jpg.
//
//   node tools/shot.mjs
//   PLAYWRIGHT_MODULE=/path/to/playwright node tools/shot.mjs   (if not on the path)
//
// The launch options are exactly the kit's: executablePath to the bundled Chromium and
// args ['--no-sandbox'], no headless flag, no deviceScaleFactor — those hang navigation
// on this VM.

import { createServer } from 'node:http';
import { createReadStream, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = resolve(fileURLToPath(new URL('..', import.meta.url)));
const root = join(here, 'game');
const shotsDir = join(here, 'screenshots');
const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 8080;
const LIMIT = 256 * 1024;

const require = createRequire(import.meta.url);
const playwrightPath = process.env.PLAYWRIGHT_MODULE || 'playwright';
let chromium;
try {
  ({ chromium } = require(playwrightPath));
} catch {
  const fallback = '/home/hatch/.npm/_npx/86170c4cd1c5da32/node_modules/playwright';
  ({ chromium } = require(fallback));
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
};

const SHOTS = [
  { name: '1-menu', query: '?shot=menu&seed=1' },
  { name: '2-play', query: '?shot=play&seed=1' },
  { name: '3-goal', query: '?shot=goal&seed=1' },
  { name: '4-fulltime', query: '?shot=end&seed=1' },
];

function serve() {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = resolve(join(root, normalize(pathname)));
    if (file !== root && !file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    let size;
    try { const s = statSync(file); if (!s.isFile()) throw new Error(); size = s.size; }
    catch { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': size, 'cache-control': 'no-store' });
    createReadStream(file).pipe(response);
  });
  return new Promise((ok) => server.listen(PORT, '127.0.0.1', () => ok(server)));
}

async function main() {
  mkdirSync(shotsDir, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 480 } });
  const errors = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(String(error)));

  const report = [];
  for (const shot of SHOTS) {
    await page.goto(`http://localhost:${PORT}/index.html${shot.query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
    // One more frame to be sure the final paint landed.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

    const png = await page.screenshot({ type: 'png' });
    let name = `${shot.name}.png`;
    let bytes = png;
    if (png.length > LIMIT) {
      bytes = await page.screenshot({ type: 'jpeg', quality: 85 });
      name = `${shot.name}.jpg`;
    }
    writeFileSync(join(shotsDir, name), bytes);
    report.push({ shot: shot.name, file: name, bytes: bytes.length, query: shot.query });
  }

  await browser.close();
  server.close();
  console.log(JSON.stringify({ report, consoleErrors: errors }, null, 2));
  if (errors.length > 0) process.exitCode = 2;
}

main().catch((error) => { console.error(error); process.exit(1); });
