/**
 * Renders public/icons/icon.svg to the PNG sizes the web app manifest and iOS need. Run it again whenever the
 * icon changes (`node scripts/make-icons.mjs`); the PNGs are committed. Needs Playwright with Chromium.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const dir = join(dirname(fileURLToPath(import.meta.url)), "../public/icons");
const svg = readFileSync(join(dir, "icon.svg"), "utf8");

// name, size, inner scale: maskable icons keep the mark inside the central 80% safe zone.
const OUTPUTS = [
  ["icon-192.png", 192, 1],
  ["icon-512.png", 512, 1],
  ["maskable-512.png", 512, 0.78],
  ["apple-touch-icon.png", 180, 1],
  ["favicon-32.png", 32, 1],
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, scale] of OUTPUTS) {
  await page.setViewportSize({ width: size, height: size });
  // Maskable: the background fills the square, the mark shrinks into the safe zone.
  const mark = scale === 1 ? svg : svg.replace('<g transform="translate(256 256)">', `<g transform="translate(256 256) scale(${scale})">`);
  await page.setContent(
    `<html><body style="margin:0;background:#ffc61a">${mark.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.screenshot({ path: join(dir, name), clip: { x: 0, y: 0, width: size, height: size } });
  console.log("wrote", name);
}
await browser.close();
