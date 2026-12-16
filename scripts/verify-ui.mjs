import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const DIST_DIR = path.resolve('dist');
const OUT_DIR = path.resolve('test-results', 'ui-verify');
fs.mkdirSync(OUT_DIR, { recursive: true });

function mimeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js') return 'application/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.woff2') return 'font/woff2';
  if (ext === '.woff') return 'font/woff';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url || '/', 'http://127.0.0.1');
  let filePath = path.join(DIST_DIR, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': mimeFor(filePath) });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const consoleErrors = [];
const pageErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => pageErrors.push(String(err)));

await page.goto(`${baseUrl}/?sample=1`, { waitUntil: 'networkidle' });
await page.waitForTimeout(700);

const desktopStats = await page.evaluate(() => ({
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  mermaidCount: document.querySelectorAll('.bradel-mermaid svg').length,
  katexCount: document.querySelectorAll('.katex').length,
  alertCount: document.querySelectorAll('.bradel-alert').length,
}));
await page.screenshot({ path: path.join(OUT_DIR, 'desktop-1440.png') });

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
const closeSidebarBtn = page.locator('.bradel-sidebar-mobile-close');
if (await closeSidebarBtn.isVisible()) {
  await closeSidebarBtn.click();
  await page.waitForTimeout(200);
}
const narrowOverflowX = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
);
await page.screenshot({ path: path.join(OUT_DIR, 'narrow-390.png') });

console.log(JSON.stringify({ desktopStats, narrowOverflowX, consoleErrors, pageErrors }, null, 2));

await browser.close();
server.close();

if (
  consoleErrors.length > 0 ||
  pageErrors.length > 0 ||
  desktopStats.overflowX > 0 ||
  narrowOverflowX > 0 ||
  desktopStats.mermaidCount === 0 ||
  desktopStats.katexCount === 0
) {
  process.exit(1);
}
