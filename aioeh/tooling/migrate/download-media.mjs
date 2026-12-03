// Downloads media-manifest originals and stores web-optimised masters (max 2400px, WebP q82).
// Usage: node tooling/migrate/download-media.mjs <manifest.json> <outDir>
// curl is used for transport so the environment's HTTPS proxy settings apply.
import { readFile, mkdir, writeFile, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import sharp from 'sharp';

const run = promisify(execFile);
const [manifestPath, outDir] = process.argv.slice(2);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const registry = [];
let ok = 0, failed = 0;

async function exists(p) { try { await stat(p); return true; } catch { return false; } }

async function processOne(m) {
  const rel = `${m.folder}/${m.id}.webp`;
  const dest = path.join(outDir, rel);
  await mkdir(path.dirname(dest), { recursive: true });
  if (!(await exists(dest))) {
    const { stdout } = await run('curl', ['-sfL', '--max-time', '60', '-A', 'Mozilla/5.0 (aioeh-migration)', m.url],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
    const maxW = m.folder === 'products' || m.folder === 'catalogue' ? 1400 : 2400;
    await sharp(stdout).rotate().resize({ width: maxW, height: maxW, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 }).toFile(dest);
  }
  const meta = await sharp(dest).metadata();
  const { dominant } = await sharp(dest).stats();
  const blur = await sharp(dest).resize(16).webp({ quality: 40 }).toBuffer();
  registry.push({ id: m.id, file: rel, width: meta.width, height: meta.height, alt: m.alt || '', folder: m.folder,
    dominantColor: `#${[dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
    blurDataUrl: `data:image/webp;base64,${blur.toString('base64')}`, legacyUrl: m.url });
}

const queue = [...manifest];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const m = queue.shift();
    try { await processOne(m); ok++; } catch (e) { failed++; console.error('FAIL', m.id, m.url, e.message?.slice(0, 120)); }
  }
}));
registry.sort((a, b) => a.id.localeCompare(b.id));
await writeFile(path.join(path.dirname(manifestPath), 'media.json'), JSON.stringify(registry, null, 1));
console.log(`media: ${ok} ok, ${failed} failed`);
