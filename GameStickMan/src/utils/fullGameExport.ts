import {
  buildFullGameZipBlob,
  resolveFullGameFiles,
  type FullGameExportBundle,
} from './fullGameBundler';

const FULL_GAME_RAW_FILES = import.meta.glob<string>(
  [
    '/index.html',
    '/package.json',
    '/tsconfig.json',
    '/vite.config.ts',
    '/src/**/*.{ts,tsx,css,json}',
    '!/src/utils/fullGameExport.ts',
    '!/src/**/*.test.{ts,tsx}',
    '!/src/**/*.spec.{ts,tsx}',
  ],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);

export function getFullGameExportBundle(): FullGameExportBundle {
  return resolveFullGameFiles(FULL_GAME_RAW_FILES);
}

export async function exportFullGameZip(): Promise<{ filename: string; fileCount: number }> {
  const bundle = getFullGameExportBundle();
  const blob = await buildFullGameZipBlob(bundle);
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
