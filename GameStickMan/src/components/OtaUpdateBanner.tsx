import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyOtaUpdate,
  formatDisplayVersion,
  type OtaManifest,
  type OtaProgressEvent,
} from '../game/otaUpdater';

interface OtaUpdateBannerProps {
  currentVersion: string;
  manifest: OtaManifest;
  isNativeAndroid: boolean;
  mandatory: boolean;
  onDismiss: () => void;
}

export const OtaUpdateBanner: React.FC<OtaUpdateBannerProps> = ({
  currentVersion,
  manifest,
  isNativeAndroid,
  mandatory,
  onDismiss,
}) => {
  const [updating, setUpdating] = useState(false);
  const [progress, setProgress] = useState<OtaProgressEvent | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const autoTriggeredRef = useRef(false);

  const sizeMb = (manifest.sizeBytes / (1024 * 1024)).toFixed(2);

  const handleUpdate = useCallback(async () => {
    setUpdating(true);
    setErrorMsg(null);
    try {
      await applyOtaUpdate(manifest, (evt) => {
        setProgress(evt);
      });
    } catch (err) {
      setUpdating(false);
      setErrorMsg(err instanceof Error ? err.message : 'Tải gói cập nhật thất bại, bấm thử lại nhé.');
    }
  }, [manifest]);

  // Mandatory auto-update when app is < 0.5 version or lags >= 0.5 behind latest
  useEffect(() => {
    if (!mandatory || autoTriggeredRef.current) return;
    autoTriggeredRef.current = true;
    const timer = window.setTimeout(() => {
      void handleUpdate();
    }, 800);
    return () => window.clearTimeout(timer);
  }, [mandatory, handleUpdate]);

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#ff2a4b]/60 bg-[#12131a] p-5 shadow-[0_0_40px_rgba(255,42,75,0.35)] text-zinc-100">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#ff2a4b] animate-pulse" />
            <h2 className="text-base font-extrabold tracking-wide uppercase text-white">
              {mandatory ? 'Bắt buộc cập nhật!' : 'Có bản cập nhật mới!'}
            </h2>
          </div>
          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#ff2a4b]/20 text-[#ff6b81] border border-[#ff2a4b]/40">
            v{formatDisplayVersion(currentVersion)} → v{formatDisplayVersion(manifest.version)}
          </span>
        </div>

        {mandatory && (
          <div className="mb-3 rounded-lg bg-amber-500/15 border border-amber-400/40 px-3 py-2 text-xs text-amber-200 leading-relaxed">
            Phiên bản app hiện tại đã quá cũ (chênh lệch ≥ 0.5 version). Không thể bỏ qua — hệ thống đang tự động cập nhật ngay.
          </div>
        )}

        <p className="text-xs text-zinc-300 leading-relaxed mb-3">{manifest.notes}</p>

        <div className="flex items-center justify-between text-[11px] text-zinc-400 bg-black/35 rounded-lg px-3 py-2 mb-4 border border-white/5">
          <span>Gói tự giải nén (SHA-256 verified)</span>
          <span className="font-bold text-zinc-200">{sizeMb} MB</span>
        </div>

        {updating && progress && (
          <div className="mb-4">
            <div className="flex justify-between text-xs font-semibold mb-1.5">
              <span className="text-[#ff6b81]">{progress.message}</span>
              <span className="text-zinc-200 tabular-nums">{progress.percent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#b91c1c] via-[#ff2a4b] to-[#fda4af] transition-all duration-150"
                style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mb-3 rounded-lg bg-red-950/60 border border-red-500/40 px-3 py-2 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5">
          {!mandatory && !updating && (
            <button
              type="button"
              onClick={onDismiss}
              className="px-4 py-2 rounded-xl text-xs font-bold text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
            >
              Để sau
            </button>
          )}
          <button
            type="button"
            disabled={updating}
            onClick={() => void handleUpdate()}
            className="px-5 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white bg-gradient-to-r from-[#dc2626] to-[#ff2a4b] hover:brightness-110 disabled:opacity-60 shadow-[0_0_20px_rgba(255,42,75,0.4)] transition-all cursor-pointer"
          >
            {updating
              ? 'Đang tự động cập nhật...'
              : errorMsg
              ? 'Thử cập nhật lại'
              : isNativeAndroid
              ? 'Tải & Tự cập nhật ngay'
              : 'Cập nhật ngay'}
          </button>
        </div>
      </div>
    </div>
  );
};
