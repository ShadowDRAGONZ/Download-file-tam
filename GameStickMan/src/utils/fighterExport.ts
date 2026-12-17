import type { FighterId } from '../game/types';
import {
  buildFighterZipBlob,
  resolveFighterSourceFiles,
  type FighterExportBundle,
} from './fighterSourceResolver';

const PROJECT_RAW_FILES = import.meta.glob<string>(
  [
    '/src/**/*.{ts,tsx,css,json}',
    '!/src/utils/fighterExport.ts',
    '!/src/utils/fighterSourceResolver.ts',
    '!/src/**/*.test.{ts,tsx}',
    '!/src/**/*.spec.{ts,tsx}',
  ],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);

export function getProjectRawFiles(): Record<string, string> {
  return PROJECT_RAW_FILES;
}

export function getFighterExportBundle(fighterId: FighterId): FighterExportBundle {
  return resolveFighterSourceFiles(fighterId, PROJECT_RAW_FILES);
}

export async function exportSelectedFighterZip(
  fighterId: FighterId
): Promise<{ filename: string; fileCount: number }> {
  const bundle = getFighterExportBundle(fighterId);
  const blob = await buildFighterZipBlob(bundle);
  const url = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = bundle.zipFilename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  return {
    filename: bundle.zipFilename,
    fileCount: bundle.files.length,
  };
}
