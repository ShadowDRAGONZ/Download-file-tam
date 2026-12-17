import JSZip from 'jszip';

export interface FullGameFileEntry {
  path: string;
  content: string;
  bytes: number;
}

export interface FullGameExportBundle {
  zipFilename: string;
  files: FullGameFileEntry[];
  manifestText: string;
}

export const FULL_GAME_ZIP_FILENAME = 'FullGame_Source.zip';

const ROOT_CONFIG_PATTERNS: RegExp[] = [
  /^index\.html$/i,
  /^package\.json$/i,
  /^vite\.config\.(ts|js|mjs|cjs)$/i,
  /^tsconfig(\.[^/]+)?\.json$/i,
  /^postcss\.config\.(ts|js|mjs|cjs)$/i,
  /^tailwind\.config\.(ts|js|mjs|cjs)$/i,
];

const EXCLUDED_PATH_PATTERNS: RegExp[] = [
  /(^|\/)node_modules(\/|$)/i,
  /(^|\/)(dist|build|\.vite|\.cache)(\/|$)/i,
  /(^|\/)(\.git|\.github|\.vscode|\.aistudio|\.playwright-cli)(\/|$)/i,
  /(^|\/)(playwright-report|test-results)(\/|$)/i,
  /(^|\/)\.env(\.|$)/i,
  /(^|\/)(\.DS_Store|Thumbs\.db)$/i,
  /(^|\/)(bun\.lock|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i,
  /(^|\/)README[^/]*$/i,
  /^public\/assets\/aistudio(\/|$)/i,
];

const ALLOWED_SRC_EXTENSION = /\.(ts|tsx|js|jsx|css|html)$/i;
const JUNK_ARTIFACT_EXTENSION = /\.(png|jpe?g|webp|gif|mp4|webm|mov|log|map)$/i;

export function normalizeBundlePath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

function isStrictlyExcludedPath(path: string): boolean {
  return EXCLUDED_PATH_PATTERNS.some((re) => re.test(path));
}

function isEssentialRootConfig(path: string): boolean {
  return !path.includes('/') && ROOT_CONFIG_PATTERNS.some((re) => re.test(path));
}

function isAllowedSrcFile(path: string): boolean {
  if (!path.startsWith('src/')) return false;
  if (JUNK_ARTIFACT_EXTENSION.test(path)) return false;
  return ALLOWED_SRC_EXTENSION.test(path);
}

function isReferencedPublicAsset(path: string, referenceTexts: string[]): boolean {
  if (!path.startsWith('public/')) return false;
  if (isStrictlyExcludedPath(path)) return false;

  const publicRel = path.slice('public/'.length);
  if (!publicRel) return false;

  for (const text of referenceTexts) {
    if (text.includes(`/${publicRel}`) || text.includes(publicRel)) {
      return true;
    }
  }
  return false;
}

function buildProjectManifestText(files: FullGameFileEntry[]): string {
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  const lines: string[] = [
    '====================================================================',
    'CRIMSON EDGE — FULL GAME PROJECT MANIFEST',
    '====================================================================',
    `Archive Name      : ${FULL_GAME_ZIP_FILENAME}`,
    `Total Files       : ${files.length}`,
    `Total Source Size : ${(totalBytes / 1024).toFixed(1)} KB (${totalBytes} bytes)`,
    'Run Locally       : npm install && npm run dev',
    'Production Build  : npm run build',
    '--------------------------------------------------------------------',
    '',
    'BUNDLED FILE PATHS (PRESERVING DIRECTORY STRUCTURE):',
  ];

  files.forEach((file, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const kb = (file.bytes / 1024).toFixed(1).padStart(6, ' ');
    lines.push(`  ${num}. ${file.path}  (${kb} KB)`);
  });

  lines.push('');
  lines.push('Generated dynamically from clean project sources (no build/test/env junk).');
  return `${lines.join('\n')}\n`;
}

export function resolveFullGameFiles(rawFiles: Record<string, string>): FullGameExportBundle {
  const normalized = new Map<string, string>();
  for (const [rawPath, content] of Object.entries(rawFiles)) {
    const cleanPath = normalizeBundlePath(rawPath);
    if (!cleanPath || isStrictlyExcludedPath(cleanPath)) continue;
    normalized.set(cleanPath, content);
  }

  const candidateEntries: Array<[string, string]> = [];
  const referenceTexts: string[] = [];

  for (const [path, content] of normalized.entries()) {
    if (isEssentialRootConfig(path) || isAllowedSrcFile(path)) {
      candidateEntries.push([path, content]);
      referenceTexts.push(content);
    }
  }

  for (const [path, content] of normalized.entries()) {
    if (path.startsWith('public/') && isReferencedPublicAsset(path, referenceTexts)) {
      candidateEntries.push([path, content]);
    }
  }

  const files: FullGameFileEntry[] = candidateEntries
    .map(([path, content]) => ({
      path,
      content,
      bytes: utf8ByteLength(content),
    }))
    .sort((a, b) => {
      const aRoot = !a.path.includes('/');
      const bRoot = !b.path.includes('/');
      if (aRoot !== bRoot) return aRoot ? -1 : 1;
      return a.path.localeCompare(b.path);
    });

  return {
    zipFilename: FULL_GAME_ZIP_FILENAME,
    files,
    manifestText: buildProjectManifestText(files),
  };
}

function populateFullGameZip(bundle: FullGameExportBundle): JSZip {
  const zip = new JSZip();
  zip.file('PROJECT_MANIFEST.txt', bundle.manifestText);
  for (const file of bundle.files) {
    zip.file(file.path, file.content);
  }
  return zip;
}

export async function buildFullGameZipBlob(bundle: FullGameExportBundle): Promise<Blob> {
  const zip = populateFullGameZip(bundle);
  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export async function buildFullGameZipBuffer(bundle: FullGameExportBundle): Promise<Uint8Array> {
  const zip = populateFullGameZip(bundle);
  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
