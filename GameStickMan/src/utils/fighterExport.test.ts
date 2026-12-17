import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { FIGHTER_LIST } from '../game/types';
import {
  buildFighterZipBuffer,
  formatZipFilename,
  resolveFighterSourceFiles,
} from './fighterSourceResolver';

function loadActualSrcFiles(): Record<string, string> {
  const result: Record<string, string> = {};
  const srcRoot = path.resolve(process.cwd(), 'src');

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(ts|tsx|css|json)$/i.test(entry.name)) {
        const relPath = '/' + path.relative(process.cwd(), fullPath).replace(/\\/g, '/');
        result[relPath] = fs.readFileSync(fullPath, 'utf8');
      }
    }
  };

  walk(srcRoot);
  return result;
}

test('formatZipFilename produces clean <FighterName>_Source.zip names', () => {
  assert.equal(formatZipFilename('Horse'), 'Horse_Source.zip');
  assert.equal(formatZipFilename('Real Man'), 'Real_Man_Source.zip');
  assert.equal(formatZipFilename('Crimson Swordsman'), 'Crimson_Swordsman_Source.zip');
  assert.equal(formatZipFilename('The Dark Lord'), 'The_Dark_Lord_Source.zip');
});

test('resolveFighterSourceFiles accurately traces fighter-specific files across the real src/ tree', () => {
  const rawFiles = loadActualSrcFiles();

  const crimson = resolveFighterSourceFiles('crimson', rawFiles);
  const realman = resolveFighterSourceFiles('realman', rawFiles);
  const horse = resolveFighterSourceFiles('horse', rawFiles);

  // Every fighter gets its core combat/animation/render/audio/AI modules
  for (const bundle of [crimson, realman, horse]) {
    const paths = bundle.files.map((f) => f.path);
    assert.ok(paths.includes('src/game/types.ts'), `${bundle.fighterId} should include src/game/types.ts`);
    assert.ok(paths.includes('src/game/simulation.ts'), `${bundle.fighterId} should include src/game/simulation.ts`);
    assert.ok(paths.includes('src/game/rig.ts'), `${bundle.fighterId} should include src/game/rig.ts`);
    assert.ok(paths.includes('src/game/renderer.ts'), `${bundle.fighterId} should include src/game/renderer.ts`);
    assert.ok(paths.includes('src/game/audio.ts'), `${bundle.fighterId} should include src/game/audio.ts`);
    assert.ok(paths.includes('src/game/botAi.ts'), `${bundle.fighterId} should include src/game/botAi.ts`);
    assert.ok(!paths.some((p) => p.endsWith('.test.ts')), 'should exclude unit test files');
    assert.ok(!paths.some((p) => p.includes('fighterExport')), 'should exclude exporter internals');
  }

  // Real Man and Horse have dedicated HUD, TouchControls, CharacterSelectOverlay, and App snapshot wiring
  const realmanPaths = realman.files.map((f) => f.path);
  const horsePaths = horse.files.map((f) => f.path);
  const crimsonPaths = crimson.files.map((f) => f.path);

  assert.ok(realmanPaths.includes('src/components/GameHud.tsx'));
  assert.ok(realmanPaths.includes('src/components/TouchControls.tsx'));
  assert.ok(horsePaths.includes('src/components/GameHud.tsx'));
  assert.ok(horsePaths.includes('src/components/TouchControls.tsx'));

  // Crimson does NOT have fighter-specific HUD/TouchControls widgets, so file counts genuinely differ
  assert.ok(!crimsonPaths.includes('src/components/GameHud.tsx'));
  assert.ok(!crimsonPaths.includes('src/components/TouchControls.tsx'));
  assert.ok(horse.files.length > crimson.files.length);
  assert.ok(realman.files.length > crimson.files.length);
});

test('resolveFighterSourceFiles dynamically discovers dedicated per-fighter files and directly imported shared helpers', () => {
  const syntheticProject: Record<string, string> = {
    '/src/game/types.ts': `export type FighterId = 'horse' | 'realman';`,
    '/src/game/fighters/horse/horseRig.ts': `import { clampAngle } from '../../shared/mathHelpers';\nexport const HORSE_RIG = clampAngle(1);`,
    '/src/game/fighters/horse/horseVfx.ts': `export const HORSE_GAS = true;`,
    '/src/game/fighters/realman/lamborghiniProp.ts': `import { drawGloss } from '../../shared/propShading';\nexport const LAMBO = drawGloss();`,
    '/src/game/shared/mathHelpers.ts': `export const clampAngle = (n: number) => n;`,
    '/src/game/shared/propShading.ts': `export const drawGloss = () => true;`,
    '/src/game/shared/unrelatedHelper.ts': `export const UNRELATED = 123;`,
  };

  const horse = resolveFighterSourceFiles('horse', syntheticProject);
  const horsePaths = horse.files.map((f) => f.path);
  assert.ok(horsePaths.includes('src/game/fighters/horse/horseRig.ts'));
  assert.ok(horsePaths.includes('src/game/fighters/horse/horseVfx.ts'));
  assert.ok(horsePaths.includes('src/game/shared/mathHelpers.ts'));
  assert.ok(!horsePaths.includes('src/game/fighters/realman/lamborghiniProp.ts'));
  assert.ok(!horsePaths.includes('src/game/shared/propShading.ts'));
  assert.ok(!horsePaths.includes('src/game/shared/unrelatedHelper.ts'));

  const realman = resolveFighterSourceFiles('realman', syntheticProject);
  const realmanPaths = realman.files.map((f) => f.path);
  assert.ok(realmanPaths.includes('src/game/fighters/realman/lamborghiniProp.ts'));
  assert.ok(realmanPaths.includes('src/game/shared/propShading.ts'));
  assert.ok(!realmanPaths.includes('src/game/fighters/horse/horseRig.ts'));
  assert.ok(!realmanPaths.includes('src/game/shared/mathHelpers.ts'));
});

test('buildFighterZipBuffer generates a valid ZIP archive with MANIFEST.txt and preserved paths for all 9 fighters', async () => {
  const rawFiles = loadActualSrcFiles();

  for (const profile of FIGHTER_LIST) {
    const bundle = resolveFighterSourceFiles(profile.id, rawFiles);
    const bytes = await buildFighterZipBuffer(bundle);
    const loaded = await JSZip.loadAsync(bytes);

    const manifestEntry = loaded.file('MANIFEST.txt');
    assert.ok(manifestEntry, `MANIFEST.txt missing for ${profile.id}`);
    const manifest = await manifestEntry.async('string');
    assert.ok(manifest.includes(`Fighter Name        : ${profile.name}`));
    assert.ok(manifest.includes(`Weapon              : ${profile.weaponLabel}`));
    assert.ok(!manifest.includes('undefined'), `MANIFEST.txt should not contain undefined for ${profile.id}`);
    assert.ok(manifest.includes(`Total Related Files : ${bundle.files.length}`));

    for (const file of bundle.files) {
      assert.ok(manifest.includes(file.path), `MANIFEST.txt should list ${file.path}`);
      const zipEntry = loaded.file(file.path);
      assert.ok(zipEntry, `ZIP missing ${file.path} for ${profile.id}`);
      const content = await zipEntry.async('string');
      assert.equal(content, file.content, `ZIP content mismatch for ${file.path}`);
    }
  }
});
