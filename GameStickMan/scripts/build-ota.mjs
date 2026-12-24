import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const rootDir = path.resolve(import.meta.dirname, '..');
const distDir = path.join(rootDir, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));

// Keep OTA version in sync with APP_VERSION in src/game/otaUpdater.ts
const otaSrc = fs.readFileSync(path.join(rootDir, 'src/game/otaUpdater.ts'), 'utf-8');
const verMatch = otaSrc.match(/APP_VERSION\s*=\s*'([^']+)'/);
const version = verMatch ? verMatch[1] : pkg.version || '1.2.0';

if (!fs.existsSync(distDir)) {
  console.error('dist/ directory not found. Run vite build first.');
  process.exit(1);
}

const zip = new JSZip();

function addDirRecursive(currentDir, relBase = '') {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.name === 'ota-bundle.zip' || entry.name === 'ota-manifest.json' || entry.name === '_headers') {
      continue;
    }
    const full = path.join(currentDir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      addDirRecursive(full, rel);
    } else if (entry.isFile()) {
      zip.file(rel, fs.readFileSync(full));
    }
  }
}

addDirRecursive(distDir);

const zipBuffer = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 9 },
});

const bundlePath = path.join(distDir, 'ota-bundle.zip');
fs.writeFileSync(bundlePath, zipBuffer);

const sha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
const manifest = {
  version,
  buildTime: new Date().toISOString(),
  bundleUrl: 'https://crimson-edge.pages.dev/ota-bundle.zip',
  sha256,
  sizeBytes: zipBuffer.length,
  notes: 'v2.7.0+ Thanh Long Overhaul: Model Thanh Long thủy mặc v4 chuẩn giải phẫu, đại tu Ult Cutscene 5.8s (nhấc chân -> giậm nứt đất 30 đá văng -> 2 tay chống hông quay mặt -> Thanh Long lao thẳng + lốc xoáy 11 tầng), Ult Skill 1 quyền kình liên hoàn + chưởng Thanh Long v4 uốn lượn bung đầu rồng gầm, Ult Skill 2 Thanh Long Giáng Thiên Cước (không TP khớp, rồng bay thẳng uốn lượn từ sau + lốc xoáy rồng 14 tầng), dọn sạch code thừa.',
};

fs.writeFileSync(path.join(distDir, 'ota-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(
  `[OTA] Packaged dist/ota-bundle.zip (${(zipBuffer.length / 1024 / 1024).toFixed(2)} MB) | version=${version} | sha256=${sha256.slice(0, 16)}...`
);
