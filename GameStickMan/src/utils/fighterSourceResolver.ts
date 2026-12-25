import JSZip from 'jszip';
import { getFighterProfile, type FighterId } from '../game/types';

export type FighterSourceCategory =
  | 'definitions'
  | 'simulation'
  | 'animation'
  | 'renderer'
  | 'audio'
  | 'ai'
  | 'ui'
  | 'shared';

export interface ResolvedFighterFile {
  path: string;
  content: string;
  category: FighterSourceCategory;
  reason: string;
  bytes: number;
}

export interface FighterExportBundle {
  fighterId: FighterId;
  fighterName: string;
  zipFilename: string;
  files: ResolvedFighterFile[];
  manifestText: string;
}

interface FighterSignalSpec {
  pathTokens: string[];
  codePatterns: RegExp[];
  audioPatterns: RegExp[];
  uiPatterns: RegExp[];
}

const FIGHTER_SIGNALS: Record<FighterId, FighterSignalSpec> = {
  crimson: {
    pathTokens: ['crimson', 'swordsman', 'katana'],
    codePatterns: [
      /['"]crimson['"]/,
      /\bcrimson_lightning\b/,
      /\bspirit_blade\b/,
      /\bIaido\b/i,
    ],
    audioPatterns: [/case\s+['"](crimson_lightning|spirit_blade|ult_slash|hit_slash)['"]/],
    uiPatterns: [/fighterId\s*===\s*['"]crimson['"]/, /\bplayerCrimson/],
  },
  azure: {
    pathTokens: ['azure', 'martial'],
    codePatterns: [
      /['"]azure['"]/,
      /\bdragon_fist_shot\b/,
      /\bdragon_roar\b/,
      /\bmagma_erupt\b/,
    ],
    audioPatterns: [/case\s+['"](dragon_fist_shot|dragon_roar|magma_erupt|punch_heavy)['"]/],
    uiPatterns: [/fighterId\s*===\s*['"]azure['"]/, /\bplayerAzure/],
  },
  void: {
    pathTokens: ['void', 'reaper', 'scythe'],
    codePatterns: [
      /['"]void['"]/,
      /\bshadow_spear\b/,
      /\brift_open\b/,
      /\beclipse_boom\b/,
    ],
    audioPatterns: [/case\s+['"](shadow_spear|rift_open|eclipse_snap|eclipse_boom)['"]/],
    uiPatterns: [/fighterId\s*===\s*['"]void['"]/, /\bplayerVoid/],
  },
  tdl: {
    pathTokens: ['tdl', 'darklord', 'dark_lord', 'virabot'],
    codePatterns: [
      /['"]tdl['"]/,
      /\bvirabot/i,
      /\bvira_cataclysm\b/,
      /\bplasma_fireball\b/,
    ],
    audioPatterns: [/case\s+['"](virabot_launch|virabot_detonate|vira_cataclysm|glitch_blink)['"]/],
    uiPatterns: [/fighterId\s*===\s*['"]tdl['"]/, /\bplayerTdl/],
  },
  admin: {
    pathTokens: ['the_admin', 'admin_fighter', 'adminfighter'],
    codePatterns: [
      /fighterId\s*===\s*['"]admin['"]/,
      /id:\s*['"]admin['"]/,
      /\badminBlocks\b/,
      /\bgetAdminSkillMeta\b/,
      /\bADMIN_MAX_BLOCKS\b/,
      /\badminSaveStateTimer\b/,
      /\blockout_grab\b/,
    ],
    audioPatterns: [/case\s+['"](lockout_grab|access_denied|rm_beam_fire|firewall_counter|kernel_panic)['"]/],
    uiPatterns: [
      /fighterId\s*===\s*['"]admin['"]/,
      /\bplayerAdminBlocks\b/,
      /\bgetAdminSkillMeta\b/,
    ],
  },
  american: {
    pathTokens: ['american', 'liberty', 'minigun'],
    codePatterns: [
      /['"]american['"]/,
      /\bamericanSuplexPhase\b/,
      /\bamericanMinigunSpin\b/,
      /\beagle_screech\b/,
      /\bnuke_boom\b/,
    ],
    audioPatterns: [/case\s+['"](bat_crack|shield_throw|eagle_screech|minigun_fire|nuke_boom)['"]/],
    uiPatterns: [/fighterId\s*===\s*['"]american['"]/, /\bplayerAmerican/],
  },
  strength: {
    pathTokens: ['strength', 'super_strength', 'xray'],
    codePatterns: [
      /['"]strength['"]/,
      /\bstrengthPhase\b/,
      /\bstrengthXRay\b/,
      /\bstrengthAdrenalineLevel\b/,
      /\bsonic_punch\b/,
    ],
    audioPatterns: [/case\s+['"](bone_crack|heavy_thud|sonic_punch|heartbeat_thump|adrenaline_roar)['"]/],
    uiPatterns: [/fighterId\s*===\s*['"]strength['"]/, /\bplayerStrength/],
  },
  realman: {
    pathTokens: ['realman', 'real_man', 'real-man', 'celebrity', 'lamborghini'],
    codePatterns: [
      /['"]realman['"]/,
      /\bRealMan\b/,
      /\brealMan/,
      /\bgetRealManSkillMeta\b/,
      /\blamborghini/i,
      /\bpaparazzi/i,
      /\bslick_back\b/,
    ],
    audioPatterns: [/case\s+['"](hair_slick|lambo_rev|camera_shutter|z_notification|sniper_crack)['"]/],
    uiPatterns: [
      /fighterId\s*===\s*['"]realman['"]/,
      /\bplayerRealMan/,
      /\bgetRealManSkillMeta\b/,
    ],
  },
  physicist: {
    pathTokens: ['physicist'],
    codePatterns: [
      /['"]physicist['"]/,
      /\bphysicistScene\b/,
      /\bPHYSICIST_TUNING\b/,
      /\bcleanupPhysicistState\b/,
    ],
    audioPatterns: [/case\s+['"](physicist_snap|gravity_pull|black_hole_hum|space_warp|glass_shatter|supersonic_boom|sphere_detonate)['"]/],
    uiPatterns: [/fighterId\s*===\s*['"]physicist['"]/, /\bphysicist\b/],
  },
  scp097: {
    pathTokens: ['scp097'],
    codePatterns: [
      /['"]scp097['"]/,
      /\bScp097AnimController\b/,
      /\bdrawScp097AnimPose\b/,
      /\bsolveScp097FK\b/,
    ],
    audioPatterns: [],
    uiPatterns: [/fighterId\s*===\s*['"]scp097['"]/, /\bscp097\b/],
  },
  horse: {
    pathTokens: ['horse', 'stallion', 'quadruped', 'rodeo'],
    codePatterns: [
      /['"]horse['"]/,
      /\bHorsePhase\b/,
      /\bhorsePhase\b/,
      /\bgetHorseSkillMeta\b/,
      /\bQuadrupedPose\b/,
      /\bhorseDevolutionTimer\b/,
      /\brodeoMountedBy\b/,
    ],
    audioPatterns: [/case\s+['"](horse_neigh|horse_fart_blast|horse_whip_crack|horse_glint_ting|horse_devolve_poof)['"]/],
    uiPatterns: [
      /fighterId\s*===\s*['"]horse['"]/,
      /\bplayerHorse/,
      /\bgetHorseSkillMeta\b/,
    ],
  },
};

const CATEGORY_ORDER: FighterSourceCategory[] = [
  'definitions',
  'simulation',
  'animation',
  'renderer',
  'audio',
  'ai',
  'ui',
  'shared',
];

const CATEGORY_LABELS: Record<FighterSourceCategory, string> = {
  definitions: 'Fighter Stats, Cooldowns, Frame Data & Moveset Definitions',
  simulation: 'Physics, Combat State-Machine & Skill Logic',
  animation: 'Skeletal Animation, Poses & Rigging',
  renderer: 'Character Renderer, Custom Props & Dedicated VFX',
  audio: 'Procedural Fighter Sound Effects',
  ai: 'Fighter Bot AI & Combo Behavior',
  ui: 'Fighter-Specific HUD, Touch & Roster UI',
  shared: 'Directly Imported Shared Combat / Rendering Helpers',
};

const IGNORED_PATH_PATTERNS: RegExp[] = [
  /\.test\.(ts|tsx|js|jsx)$/i,
  /\.spec\.(ts|tsx|js|jsx)$/i,
  /(^|\/)fighterExport\.ts$/i,
  /(^|\/)fighterSourceResolver\.ts$/i,
];

export function normalizeProjectPath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

export function formatZipFilename(fighterName: string): string {
  const cleaned = fighterName
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${cleaned || 'Fighter'}_Source.zip`;
}

function isIgnoredSourcePath(path: string): boolean {
  return IGNORED_PATH_PATTERNS.some((re) => re.test(path));
}

function classifySourcePath(path: string): FighterSourceCategory {
  const lower = path.toLowerCase();
  if (lower.endsWith('/types.ts') || lower.includes('moveset') || lower.includes('stats') || lower.includes('config')) {
    return 'definitions';
  }
  if (lower.includes('rig') || lower.includes('anim') || lower.includes('pose') || lower.includes('skeleton')) {
    return 'animation';
  }
  if (lower.includes('render') || lower.includes('vfx') || lower.includes('prop') || lower.includes('fx')) {
    return 'renderer';
  }
  if (lower.includes('simulation') || lower.includes('physics') || lower.includes('combat') || lower.includes('state')) {
    return 'simulation';
  }
  if (lower.includes('audio') || lower.includes('sfx') || lower.includes('sound')) {
    return 'audio';
  }
  if (lower.includes('bot') || lower.includes('ai')) {
    return 'ai';
  }
  if (lower.startsWith('src/components/') || lower === 'src/app.tsx') {
    return 'ui';
  }
  return 'shared';
}

function matchesAny(content: string, patterns: RegExp[]): boolean {
  for (let i = 0; i < patterns.length; i++) {
    if (patterns[i].test(content)) return true;
  }
  return false;
}

function hasDedicatedPathToken(path: string, tokens: string[]): boolean {
  const lower = path.toLowerCase();
  const segments = lower.split(/[/_.\-]+/);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].toLowerCase();
    if (token.includes('_') || token.includes('-')) {
      if (lower.includes(token)) return true;
    } else if (segments.includes(token)) {
      return true;
    }
  }
  return false;
}

function resolveRelativePath(fromFile: string, specifier: string, knownPaths: Set<string>): string | null {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return null;

  const baseParts = fromFile.split('/').slice(0, -1);
  const relParts = specifier.split('/');
  const combined = [...baseParts];

  for (const part of relParts) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (combined.length > 0) combined.pop();
    } else {
      combined.push(part);
    }
  }

  const base = combined.join('/');
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.json`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];

  for (const candidate of candidates) {
    if (knownPaths.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function extractLocalImports(
  filePath: string,
  content: string,
  knownPaths: Set<string>
): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const importRegex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;
  let match: RegExpExecArray | null;

  while ((match = importRegex.exec(content)) !== null) {
    const resolved = resolveRelativePath(filePath, match[1], knownPaths);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      results.push(resolved);
    }
  }

  return results;
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

function buildManifestText(
  fighterId: FighterId,
  fighterName: string,
  files: ResolvedFighterFile[]
): string {
  const profile = getFighterProfile(fighterId);
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);

  const lines: string[] = [
    '====================================================================',
    `CRIMSON EDGE — FIGHTER SOURCE CODE MANIFEST`,
    '====================================================================',
    `Fighter Name        : ${fighterName}`,
    `Fighter ID          : ${fighterId}`,
    `Archetype           : ${profile.archetype}`,
    `Weapon              : ${profile.weaponLabel}`,
    `Total Related Files : ${files.length}`,
    `Total Source Size   : ${(totalBytes / 1024).toFixed(1)} KB (${totalBytes} bytes)`,
    '--------------------------------------------------------------------',
    '',
    'BUNDLED SOURCE FILES (PRESERVING ORIGINAL PATHS):',
  ];

  files.forEach((file, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const kb = (file.bytes / 1024).toFixed(1).padStart(6, ' ');
    lines.push(`  ${num}. ${file.path}  (${kb} KB) — ${file.reason}`);
  });

  lines.push('');
  lines.push('BREAKDOWN BY MODULE CATEGORY:');

  for (const cat of CATEGORY_ORDER) {
    const group = files.filter((f) => f.category === cat);
    if (group.length === 0) continue;
    lines.push(`  [${CATEGORY_LABELS[cat]}] (${group.length})`);
    for (const file of group) {
      lines.push(`    - ${file.path}`);
    }
  }

  lines.push('');
  lines.push('Generated dynamically from live project sources.');
  return `${lines.join('\n')}\n`;
}

export function resolveFighterSourceFiles(
  fighterId: FighterId,
  rawFiles: Record<string, string>
): FighterExportBundle {
  const profile = getFighterProfile(fighterId);
  const signals = FIGHTER_SIGNALS[fighterId];

  // Normalize all scanned project source files and drop test/exporter internals
  const normalizedFiles = new Map<string, string>();
  for (const [rawPath, content] of Object.entries(rawFiles)) {
    const path = normalizeProjectPath(rawPath);
    if (isIgnoredSourcePath(path)) continue;
    normalizedFiles.set(path, content);
  }

  const knownPaths = new Set<string>(normalizedFiles.keys());
  const matched = new Map<string, { category: FighterSourceCategory; reason: string }>();

  // Pass 1: Direct fighter-specific file & content resolution
  for (const [path, content] of normalizedFiles.entries()) {
    const category = classifySourcePath(path);

    if (hasDedicatedPathToken(path, signals.pathTokens)) {
      matched.set(path, {
        category,
        reason: `Dedicated ${profile.name} module (${CATEGORY_LABELS[category]})`,
      });
      continue;
    }

    if (category === 'audio') {
      if (matchesAny(content, signals.audioPatterns) || matchesAny(content, signals.codePatterns)) {
        matched.set(path, {
          category: 'audio',
          reason: `${profile.name} procedural sound synthesis cues`,
        });
      }
      continue;
    }

    if (category === 'ui') {
      if (matchesAny(content, signals.uiPatterns)) {
        matched.set(path, {
          category: 'ui',
          reason: `${profile.name} fighter-specific HUD / overlay / preview integration`,
        });
      }
      continue;
    }

    if (matchesAny(content, signals.codePatterns)) {
      matched.set(path, {
        category,
        reason: `${profile.name} ${CATEGORY_LABELS[category].toLowerCase()}`,
      });
    }
  }

  // Pass 2: Recursively trace directly imported shared combat/rendering helper modules
  // Starting from all matched game/fighter modules (not top-level UI shells like App.tsx)
  const queue: string[] = [];
  for (const [path, meta] of matched.entries()) {
    if (meta.category !== 'ui') {
      queue.push(path);
    }
  }

  while (queue.length > 0) {
    const currentPath = queue.shift()!;
    const currentContent = normalizedFiles.get(currentPath);
    if (!currentContent) continue;

    const deps = extractLocalImports(currentPath, currentContent, knownPaths);
    for (const depPath of deps) {
      if (matched.has(depPath)) continue;
      if (isIgnoredSourcePath(depPath)) continue;
      const depCategory = classifySourcePath(depPath);
      if (depCategory === 'ui') continue;

      matched.set(depPath, {
        category: depCategory === 'shared' ? 'shared' : depCategory,
        reason: `Shared combat/rendering helper directly imported by ${currentPath}`,
      });
      queue.push(depPath);
    }
  }

  const files: ResolvedFighterFile[] = Array.from(matched.entries())
    .map(([path, meta]) => {
      const content = normalizedFiles.get(path) ?? '';
      return {
        path,
        content,
        category: meta.category,
        reason: meta.reason,
        bytes: utf8ByteLength(content),
      };
    })
    .sort((a, b) => {
      const catDiff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
      if (catDiff !== 0) return catDiff;
      return a.path.localeCompare(b.path);
    });

  const manifestText = buildManifestText(fighterId, profile.name, files);

  return {
    fighterId,
    fighterName: profile.name,
    zipFilename: formatZipFilename(profile.name),
    files,
    manifestText,
  };
}

function populateZipArchive(bundle: FighterExportBundle): JSZip {
  const zip = new JSZip();
  zip.file('MANIFEST.txt', bundle.manifestText);
  for (const file of bundle.files) {
    zip.file(file.path, file.content);
  }
  return zip;
}

export async function buildFighterZipBlob(bundle: FighterExportBundle): Promise<Blob> {
  const zip = populateZipArchive(bundle);
  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export async function buildFighterZipBuffer(bundle: FighterExportBundle): Promise<Uint8Array> {
  const zip = populateZipArchive(bundle);
  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
