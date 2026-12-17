import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import {
  FULL_GAME_ZIP_FILENAME,
  buildFullGameZipBuffer,
  resolveFullGameFiles,
} from './fullGameBundler';

function loadWorkspaceFiles(): Record<string, string> {
  const result: Record<string, string> = {};
  const rootDir = process.cwd();

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') {
        continue;
      }
      const fullPath = path.join(dir, entry.name);
      const relPath = '/' + path.relative(rootDir, fullPath).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        walk(fullPath);
      } else {
        try {
          result[relPath] = fs.readFileSync(fullPath, 'utf8');
        } catch {
          // Ignore unreadable entries
        }
      }
    }
  };

  walk(rootDir);
  return result;
}

test('resolveFullGameFiles strictly includes runnable sources & root configs while excluding all junk', () => {
  const syntheticTree: Record<string, string> = {
    '/index.html': '<!doctype html><html><script type="module" src="/src/main.tsx"></script><img src="/sprites/fx.png" /></html>',
    '/package.json': '{"name":"crimson-edge","scripts":{"dev":"vite","build":"vite build"}}',
    '/vite.config.ts': 'export default {};',
    '/tsconfig.json': '{}',
    '/postcss.config.js': 'export default {};',
    '/tailwind.config.ts': 'export default {};',
    '/src/main.tsx': 'console.log("boot");',
    '/src/App.tsx': 'export const App = () => null;',
    '/src/index.css': '@import "tailwindcss";',
    '/src/game/simulation.ts': 'export const step = () => {};',
    '/src/debug-shot.png': 'binary-junk',
    '/public/sprites/fx.png': 'real-sprite-bytes',
    '/public/unused-banner.png': 'unused-public-file',
    '/public/assets/aistudio/implementation_plan.md': '# prompt artifact',
    '/public/assets/aistudio/horse_ref.jpeg': 'binary-jpeg',
    '/node_modules/jszip/index.js': 'module.exports = {};',
    '/dist/assets/index.js': 'bundled',
    '/build/out.js': 'built',
    '/.vite/deps/react.js': 'cached',
    '/.cache/tmp.json': '{}',
    '/.git/HEAD': 'ref: refs/heads/main',
    '/.github/workflows/ci.yml': 'name: ci',
    '/.vscode/settings.json': '{}',
    '/.aistudio/meta.json': '{}',
    '/.playwright-cli/console.log': 'log',
    '/playwright-report/index.html': '<html></html>',
    '/test-results/failure.png': 'png',
    '/.env': 'SECRET=123',
    '/.env.local': 'SECRET=456',
    '/.DS_Store': 'mac',
    '/Thumbs.db': 'win',
    '/bun.lock': 'lock',
    '/package-lock.json': 'lock',
    '/README.md': '# readme',
    '/metadata.json': '{"name":"meta"}',
    '/random-screenshot.png': 'png',
    '/capture.webm': 'webm',
    '/dev.log': 'log',
  };

  const bundle = resolveFullGameFiles(syntheticTree);
  const paths = bundle.files.map((f) => f.path);

  assert.equal(bundle.zipFilename, FULL_GAME_ZIP_FILENAME);
  assert.deepEqual(paths, [
    'index.html',
    'package.json',
    'postcss.config.js',
    'tailwind.config.ts',
    'tsconfig.json',
    'vite.config.ts',
    'public/sprites/fx.png',
    'src/App.tsx',
    'src/game/simulation.ts',
    'src/index.css',
    'src/main.tsx',
  ]);
});

test('buildFullGameZipBuffer bundles real project cleanly with PROJECT_MANIFEST.txt and zero junk', async () => {
  const rawFiles = loadWorkspaceFiles();
  const bundle = resolveFullGameFiles(rawFiles);
  const zipBytes = await buildFullGameZipBuffer(bundle);
  const zip = await JSZip.loadAsync(zipBytes);

  const entryPaths = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  assert.ok(entryPaths.includes('PROJECT_MANIFEST.txt'));
  assert.ok(entryPaths.includes('package.json'));
  assert.ok(entryPaths.includes('index.html'));
  assert.ok(entryPaths.includes('vite.config.ts'));
  assert.ok(entryPaths.includes('tsconfig.json'));
  assert.ok(entryPaths.includes('src/App.tsx'));
  assert.ok(entryPaths.includes('src/game/simulation.ts'));
  assert.ok(entryPaths.includes('src/components/CharacterSelectOverlay.tsx'));

  for (const p of entryPaths) {
    assert.ok(!p.includes('node_modules'), `Unexpected node_modules entry: ${p}`);
    assert.ok(!p.startsWith('dist/'), `Unexpected dist entry: ${p}`);
    assert.ok(!p.includes('.env'), `Unexpected env entry: ${p}`);
    assert.ok(!p.includes('aistudio'), `Unexpected aistudio entry: ${p}`);
    assert.ok(!p.includes('.playwright-cli'), `Unexpected playwright-cli entry: ${p}`);
    assert.ok(!p.endsWith('.png') && !p.endsWith('.jpeg') && !p.endsWith('.log'), `Unexpected media/log junk: ${p}`);
  }

  const manifest = await zip.file('PROJECT_MANIFEST.txt')!.async('string');
  assert.ok(manifest.includes(`Total Files       : ${bundle.files.length}`));
  for (const file of bundle.files) {
    assert.ok(manifest.includes(file.path), `PROJECT_MANIFEST.txt missing ${file.path}`);
    const entry = zip.file(file.path);
    assert.ok(entry, `ZIP missing ${file.path}`);
    const archivedText = await entry.async('string');
    assert.equal(archivedText, file.content);
  }
});
