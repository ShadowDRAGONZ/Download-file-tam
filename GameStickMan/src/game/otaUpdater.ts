/**
 * CRIMSON EDGE — Hardened Self-Extracting OTA Auto-Updater Client
 * Security controls (web-security-defender):
 *  - Strict HTTPS exact-origin allowlist (https://crimson-edge.pages.dev only — zero SSRF/HTTP downgrade)
 *  - Strict semver + 64-hex SHA-256 + max 25MB payload validation before downloading
 *  - Delegates native Android download -> SHA-256 verify -> Zip-Slip-safe extract -> WebView reload to OtaUpdaterPlugin
 */

export const APP_VERSION = '2.7.1';
export const APP_DISPLAY_VERSION = '2.7.0+';

export function formatDisplayVersion(ver: string): string {
  return ver === '2.7.1' ? '2.7.0+' : ver;
}

const TRUSTED_OTA_ORIGIN = 'https://crimson-edge.pages.dev';
const OTA_MANIFEST_URL = `${TRUSTED_OTA_ORIGIN}/ota-manifest.json`;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:\++|-[0-9A-Za-z.-]+)?$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const MAX_OTA_BYTES = 25 * 1024 * 1024; // 25 MB hard cap

export interface OtaManifest {
  version: string;
  buildTime: string;
  bundleUrl: string;
  sha256: string;
  sizeBytes: number;
  notes: string;
}

export interface OtaProgressEvent {
  stage: 'downloading' | 'verifying' | 'extracting' | 'applying' | 'done' | 'error';
  percent: number;
  message: string;
}

export interface OtaCheckResult {
  available: boolean;
  mandatory: boolean;
  currentVersion: string;
  manifest: OtaManifest | null;
  isNativeAndroid: boolean;
}

interface NativeOtaPlugin {
  getCurrentVersion(): Promise<{ version: string }>;
  downloadAndApply(options: { url: string; sha256: string; version: string }): Promise<{ applied: boolean }>;
  addListener?(
    eventName: 'otaProgress',
    cb: (data: OtaProgressEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

function getNativeOtaPlugin(): NativeOtaPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const plugin = cap.Plugins?.OtaUpdater as NativeOtaPlugin | undefined;
  return plugin && typeof plugin.downloadAndApply === 'function' ? plugin : null;
}

export function compareSemver(a: string, b: string): number {
  const plusA = (a.match(/\++$/)?.[0].length) ?? 0;
  const plusB = (b.match(/\++$/)?.[0].length) ?? 0;
  const pa = a.replace(/\++$/, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/\++$/, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  if (plusA !== plusB) return plusA > plusB ? 1 : -1;
  return 0;
}

/**
 * Returns integer version units where 1.0.0 = 100 and 0.5.0 = 50.
 * Used to enforce mandatory auto-updates when user's app is < 0.5.0
 * or lags behind latest by >= 0.5 version (e.g. 1.2.0 vs 1.7.0).
 */
export function versionToUnits(ver: string): number {
  const parts = ver.split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const major = parts[0] ?? 0;
  const minor = parts[1] ?? 0;
  const patch = parts[2] ?? 0;
  return major * 100 + minor * 10 + Math.min(9, patch);
}

export function isMandatoryOtaUpdate(currentVersion: string, latestVersion: string): boolean {
  if (compareSemver(latestVersion, currentVersion) <= 0) return false;
  const curUnits = versionToUnits(currentVersion);
  const latestUnits = versionToUnits(latestVersion);
  return curUnits < 50 || latestUnits - curUnits >= 50;
}

export function validateOtaManifest(raw: unknown): OtaManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.version !== 'string' || !SEMVER_RE.test(m.version)) return null;
  if (typeof m.sha256 !== 'string' || !SHA256_RE.test(m.sha256.toLowerCase())) return null;
  if (typeof m.bundleUrl !== 'string' || !m.bundleUrl.startsWith(`${TRUSTED_OTA_ORIGIN}/`)) return null;
  if (!m.bundleUrl.endsWith('.zip')) return null;
  if (typeof m.sizeBytes !== 'number' || !Number.isFinite(m.sizeBytes) || m.sizeBytes <= 0 || m.sizeBytes > MAX_OTA_BYTES) {
    return null;
  }
  return {
    version: m.version,
    buildTime: typeof m.buildTime === 'string' ? m.buildTime.slice(0, 40) : '',
    bundleUrl: m.bundleUrl,
    sha256: m.sha256.toLowerCase(),
    sizeBytes: Math.round(m.sizeBytes),
    notes: typeof m.notes === 'string' ? m.notes.slice(0, 240) : 'Bản cập nhật mới cho CRIMSON EDGE.',
  };
}

export async function getActiveAppVersion(): Promise<string> {
  const native = getNativeOtaPlugin();
  if (native) {
    try {
      const res = await native.getCurrentVersion();
      if (res?.version && SEMVER_RE.test(res.version)) {
        return compareSemver(res.version, APP_VERSION) > 0 ? res.version : APP_VERSION;
      }
    } catch {
      // Fallback to bundled APP_VERSION
    }
  }
  return APP_VERSION;
}

export async function checkForOtaUpdate(): Promise<OtaCheckResult> {
  const native = getNativeOtaPlugin();
  const currentVersion = await getActiveAppVersion();
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 5500);
    const res = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: ctrl.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { available: false, mandatory: false, currentVersion, manifest: null, isNativeAndroid: Boolean(native) };
    }
    const json: unknown = await res.json();
    const manifest = validateOtaManifest(json);
    if (!manifest) {
      return { available: false, mandatory: false, currentVersion, manifest: null, isNativeAndroid: Boolean(native) };
    }
    const available = compareSemver(manifest.version, currentVersion) > 0;
    const mandatory = available && isMandatoryOtaUpdate(currentVersion, manifest.version);
    return { available, mandatory, currentVersion, manifest, isNativeAndroid: Boolean(native) };
  } catch {
    return { available: false, mandatory: false, currentVersion, manifest: null, isNativeAndroid: Boolean(native) };
  }
}

export async function applyOtaUpdate(
  manifest: OtaManifest,
  onProgress: (evt: OtaProgressEvent) => void
): Promise<void> {
  const native = getNativeOtaPlugin();
  if (!native) {
    // Web fallback: clear caches and reload into latest Cloudflare Pages build
    onProgress({ stage: 'applying', percent: 100, message: 'Đang tải lại bản web mới nhất...' });
    window.location.reload();
    return;
  }

  let listenerHandle: { remove: () => Promise<void> } | null = null;
  if (typeof native.addListener === 'function') {
    listenerHandle = await native.addListener('otaProgress', (evt) => {
      onProgress(evt);
    });
  }

  try {
    onProgress({ stage: 'downloading', percent: 5, message: 'Đang kết nối máy chủ tải gói cập nhật...' });
    await native.downloadAndApply({
      url: manifest.bundleUrl,
      sha256: manifest.sha256,
      version: manifest.version,
    });
    onProgress({ stage: 'done', percent: 100, message: 'Cập nhật xong! Đang khởi động lại app...' });
  } finally {
    if (listenerHandle) {
      try {
        await listenerHandle.remove();
      } catch {
        // Ignore
      }
    }
  }
}
