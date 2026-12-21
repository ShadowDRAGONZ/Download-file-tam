import React, { useEffect, useRef, useState } from 'react';

interface AppIntroCutsceneProps {
  onComplete: () => void;
  appVersion: string;
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
}

const TOTAL_DURATION = 5.0; // 5.0s total: 0.0-1.8s loading + 1.8-5.0s cinematic slash cutscene

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
}

function easeInOutQuad(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

export const AppIntroCutscene: React.FC<AppIntroCutsceneProps> = ({ onComplete, appVersion }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const doneRef = useRef(false);
  const [canSkip, setCanSkip] = useState(false);
  const [loadPercent, setLoadPercent] = useState(0);
  const [phaseLabel, setPhaseLabel] = useState('KHỞI TẠO ĐỘNG CƠ VÕ ĐÀI...');
  const [showHudLoading, setShowHudLoading] = useState(true);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onComplete();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const mountTs = performance.now();
    const embers: Ember[] = [];
    let slashBurstSpawned = false;

    // Wait until ALL resources (window load + fonts) AND WebView/GPU frame stability settle
    // BEFORE starting the 5.0s cutscene clock — prevents initial load lag from swallowing the cutscene!
    let assetsReady = false;
    let bootReady = false;
    let smoothFrames = 0;
    let bootWaitElapsed = 0;
    let cutsceneElapsed = 0;

    const waitAssets = async () => {
      if (document.readyState !== 'complete') {
        await new Promise<void>((resolve) => {
          const onLoad = () => {
            window.removeEventListener('load', onLoad);
            resolve();
          };
          window.addEventListener('load', onLoad, { once: true });
          window.setTimeout(resolve, 2200);
        });
      }
      if (document.fonts && typeof document.fonts.ready?.then === 'function') {
        await Promise.race([
          document.fonts.ready.then(() => undefined),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
        ]);
      }
      assetsReady = true;
    };
    void waitAssets();

    const getViewSize = () => ({
      w: Math.max(320, canvas.parentElement?.clientWidth || window.innerWidth),
      h: Math.max(200, canvas.parentElement?.clientHeight || window.innerHeight),
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { w, h } = getViewSize();
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Seed ambient rising embers
    for (let i = 0; i < 36; i++) {
      embers.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        vx: (Math.random() - 0.5) * 24,
        vy: -20 - Math.random() * 48,
        size: 1.5 + Math.random() * 2.5,
        alpha: 0.35 + Math.random() * 0.65,
        life: Math.random() * 2,
        maxLife: 1.8 + Math.random() * 1.8,
        color: Math.random() > 0.25 ? '#ff2a4b' : '#ffb703',
      });
    }

    let lastTs = mountTs;

    const drawStickmanSamurai = (
      cx: number,
      cy: number,
      scale: number,
      tCut: number,
      slashProgress: number
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      // Subtle crimson aura behind samurai
      const aura = ctx.createRadialGradient(0, -18, 8, 0, -18, 95);
      aura.addColorStop(0, 'rgba(255, 34, 68, 0.35)');
      aura.addColorStop(1, 'rgba(255, 34, 68, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -18, 95, 0, Math.PI * 2);
      ctx.fill();

      // Flowing red headband ribbons
      ctx.strokeStyle = '#ff1f44';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      for (let r = 0; r < 2; r++) {
        ctx.beginPath();
        ctx.moveTo(-8, -56);
        const wave1 = Math.sin(tCut * 11 + r * 1.4) * 10;
        const wave2 = Math.cos(tCut * 13 + r * 1.9) * 16;
        ctx.bezierCurveTo(-34, -64 + wave1, -56, -48 + wave2, -78 - r * 14, -56 + wave1 * 0.7);
        ctx.stroke();
      }

      // Stickman body (bold ink + crimson rim highlight)
      ctx.strokeStyle = '#0b0c12';
      ctx.lineWidth = 10;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const lean = slashProgress > 0 ? 18 : -10;
      // Torso
      ctx.beginPath();
      ctx.moveTo(0, -44);
      ctx.lineTo(lean * 0.35, -6);
      // Legs (dynamic combat lunge)
      ctx.moveTo(lean * 0.35, -6);
      ctx.lineTo(-26, 26);
      ctx.lineTo(-42, 54);
      ctx.moveTo(lean * 0.35, -6);
      ctx.lineTo(28, 22);
      ctx.lineTo(44, 52);
      // Arms
      const swordAngle = slashProgress > 0 ? -0.35 + slashProgress * 2.15 : -2.35;
      const handX = Math.cos(swordAngle) * 34;
      const handY = -36 + Math.sin(swordAngle) * 28;
      ctx.moveTo(0, -38);
      ctx.lineTo(handX, handY);
      ctx.moveTo(0, -38);
      ctx.lineTo(-24, -18);
      ctx.stroke();

      // Crimson rim accent on torso & head
      ctx.strokeStyle = '#ff2a4b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(4, -58, 15, -Math.PI * 0.7, Math.PI * 0.45);
      ctx.stroke();

      // Head
      ctx.fillStyle = '#090a0e';
      ctx.beginPath();
      ctx.arc(4, -58, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff2a4b';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Glowing Katana
      const tipX = handX + Math.cos(swordAngle - 0.15) * 96;
      const tipY = handY + Math.sin(swordAngle - 0.15) * 96;
      ctx.save();
      ctx.shadowColor = '#ff1f44';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = '#ff2a4b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.strokeStyle = '#fff5f7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    };

    const frame = (now: number) => {
      const rawFrameMs = Math.max(0, now - lastTs);
      const dt = Math.min(0.05, rawFrameMs / 1000);
      lastTs = now;

      const { w, h } = getViewSize();

      // Stage 1: Wait until all assets finish loading AND WebView stops lagging (4 smooth frames < 45ms)
      if (!bootReady) {
        bootWaitElapsed += dt;
        if (assetsReady && rawFrameMs > 0 && rawFrameMs <= 45) {
          smoothFrames += 1;
        } else if (rawFrameMs > 45) {
          smoothFrames = 0;
        }

        const readyPct = Math.min(92, Math.round(easeInOutQuad(Math.min(1, bootWaitElapsed / 1.4)) * 92));
        setLoadPercent(readyPct);
        if (!assetsReady) {
          setPhaseLabel('ĐANG TẢI TÀI NGUYÊN VÕ ĐÀI...');
        } else {
          setPhaseLabel('ỔN ĐỊNH KHUNG HÌNH 60FPS...');
        }

        const totalWaitSec = (now - mountTs) / 1000;
        if ((assetsReady && smoothFrames >= 4 && bootWaitElapsed >= 0.45) || totalWaitSec >= 4.5) {
          bootReady = true;
          cutsceneElapsed = 0;
          setLoadPercent(100);
          setPhaseLabel('SẴN SÀNG VÀO TRẬN!');
        }
      } else {
        // Stage 2: Clamped dt accumulation so lag NEVER skips the 5.0s cutscene!
        cutsceneElapsed += dt;
      }

      // Shift cutscene timeline cleanly: during Stage 1 elapsed stays < 1.8 (loading visuals only),
      // once bootReady is true, cutscene runs 0.45s at 100% then full 3.2s slash cutscene + fade!
      const elapsed = bootReady ? 1.35 + cutsceneElapsed : Math.min(1.25, bootWaitElapsed * 0.8);

      if (bootReady && cutsceneElapsed >= 0.9 && !canSkip) {
        setCanSkip(true);
      }

      if (bootReady && elapsed > 1.8 && showHudLoading) {
        setShowHudLoading(false);
      }

      // Camera micro-shake on slash impact (2.45s - 2.95s)
      let shakeX = 0;
      let shakeY = 0;
      if (elapsed >= 2.45 && elapsed <= 2.95) {
        const mag = (1 - (elapsed - 2.45) / 0.5) * 14;
        shakeX = (Math.random() - 0.5) * 2 * mag;
        shakeY = (Math.random() - 0.5) * 2 * mag;
      }

      ctx.save();
      ctx.translate(shakeX, shakeY);

      // Background obsidian gradient
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      bg.addColorStop(0, '#19131c');
      bg.addColorStop(0.55, '#0d0d13');
      bg.addColorStop(1, '#07070a');
      ctx.fillStyle = bg;
      ctx.fillRect(-20, -20, w + 40, h + 40);

      // Subtle horizontal speed-lines / dojo atmosphere
      ctx.strokeStyle = 'rgba(255, 42, 75, 0.06)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        const ly = ((i * h) / 6 + elapsed * 35) % h;
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(w, ly);
        ctx.stroke();
      }

      // Spawn burst sparks right at slash impact (2.45s)
      if (elapsed >= 2.45 && !slashBurstSpawned) {
        slashBurstSpawned = true;
        for (let i = 0; i < 55; i++) {
          const ang = -0.32 + (Math.random() - 0.5) * 1.1;
          const spd = 220 + Math.random() * 680;
          embers.push({
            x: w * 0.5 + (Math.random() - 0.5) * w * 0.35,
            y: h * 0.5 + (Math.random() - 0.5) * h * 0.2,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 2 + Math.random() * 4,
            alpha: 1,
            life: 0,
            maxLife: 0.7 + Math.random() * 0.9,
            color: Math.random() > 0.3 ? '#ff2a4b' : '#ffe5ec',
          });
        }
      }

      // Update & draw embers
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        e.life += dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vx *= 0.985;
        if (e.life >= e.maxLife) {
          if (elapsed < 4.2 && embers.length <= 42) {
            e.x = Math.random() * w;
            e.y = h + 10;
            e.vx = (Math.random() - 0.5) * 28;
            e.vy = -24 - Math.random() * 55;
            e.life = 0;
          } else {
            embers.splice(i, 1);
            continue;
          }
        }
        const a = Math.max(0, (1 - e.life / e.maxLife) * e.alpha);
        ctx.fillStyle = e.color;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // PHASE 2: Cinematic 3.2s Cutscene (1.8s -> 5.0s)
      if (elapsed >= 1.8) {
        const tCut = elapsed - 1.8; // 0.0 -> 3.2s
        const dashT = easeOutExpo(Math.min(1, tCut / 0.55));
        const slashT = tCut >= 0.65 ? easeOutExpo(Math.min(1, (tCut - 0.65) / 0.38)) : 0;

        // Samurai dashes in from left, fades slightly behind title after 1.5s
        const samX = w * (-0.12 + dashT * 0.52);
        const samY = h * 0.54;
        const samAlpha = tCut > 1.5 ? Math.max(0.18, 1 - (tCut - 1.5) * 0.75) : 1;
        ctx.save();
        ctx.globalAlpha = samAlpha;
        drawStickmanSamurai(samX, samY, Math.min(w, h) / 420, tCut, slashT);
        ctx.restore();

        // Blazing Crimson Crescent Katana Slash (tCut 0.65s -> 1.95s)
        if (tCut >= 0.65 && tCut <= 2.1) {
          const sProg = Math.min(1, (tCut - 0.65) / 0.32);
          const sFade = tCut > 1.0 ? Math.max(0, 1 - (tCut - 1.0) / 1.1) : 1;
          ctx.save();
          ctx.globalAlpha = sFade;
          ctx.globalCompositeOperation = 'lighter';

          // Diagonal plasma tear
          const x1 = w * 0.08;
          const y1 = h * 0.72;
          const x2 = x1 + (w * 0.84) * easeOutExpo(sProg);
          const y2 = y1 - (h * 0.44) * easeOutExpo(sProg);

          ctx.shadowColor = '#ff1744';
          ctx.shadowBlur = 32;
          ctx.strokeStyle = '#ff1744';
          ctx.lineWidth = 22 * sFade;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo(w * 0.52, h * 0.38, x2, y2);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 7 * sFade;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo(w * 0.52, h * 0.38, x2, y2);
          ctx.stroke();

          // Expanding shockwave ring
          const ringR = easeOutCubic(Math.min(1, (tCut - 0.65) / 0.75)) * Math.max(w, h) * 0.46;
          ctx.strokeStyle = `rgba(255, 42, 75, ${0.7 * sFade})`;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(w * 0.5, h * 0.5, ringR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Impact White-Crimson Flash (2.45s -> 2.68s)
        if (tCut >= 0.65 && tCut <= 0.9) {
          const flashAlpha = (1 - (tCut - 0.65) / 0.25) * 0.42;
          ctx.fillStyle = `rgba(255, 215, 224, ${flashAlpha})`;
          ctx.fillRect(-20, -20, w + 40, h + 40);
        }

        // CRIMSON EDGE Title Slam (tCut >= 0.92s)
        if (tCut >= 0.92) {
          const titleT = easeOutExpo(Math.min(1, (tCut - 0.92) / 0.48));
          const scale = 1.38 - 0.38 * titleT;
          ctx.save();
          ctx.translate(w * 0.5, h * 0.5);
          ctx.scale(scale, scale);
          ctx.globalAlpha = Math.min(1, titleT * 1.25);

          const fontSize = Math.max(36, Math.min(82, Math.floor(w * 0.082)));
          ctx.font = `900 italic ${fontSize}px "Barlow Condensed", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          // Crimson glow
          ctx.shadowColor = '#ff1744';
          ctx.shadowBlur = 28;
          ctx.fillStyle = '#f8fafc';
          ctx.fillText('CRIMSON EDGE', 0, -8);

          // Accent crimson underline
          const lineW = Math.min(340, w * 0.42) * titleT;
          const grad = ctx.createLinearGradient(-lineW / 2, 0, lineW / 2, 0);
          grad.addColorStop(0, 'rgba(255, 23, 68, 0)');
          grad.addColorStop(0.5, '#ff1f44');
          grad.addColorStop(1, 'rgba(255, 23, 68, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(-lineW / 2, fontSize * 0.42, lineW, 3);

          // Subtitle
          ctx.shadowBlur = 0;
          ctx.font = `700 ${Math.max(11, Math.floor(fontSize * 0.2))}px "Plus Jakarta Sans", system-ui, sans-serif`;
          ctx.fillStyle = '#cbd5e1';
          ctx.fillText(`2D STICKMAN DOJO  •  v${appVersion}`, 0, fontSize * 0.68);
          ctx.restore();
        }
      }

      // Smooth fade-out transition (4.45s -> 5.0s)
      if (elapsed >= 4.45) {
        const fade = Math.min(1, (elapsed - 4.45) / 0.55);
        ctx.fillStyle = `rgba(9, 10, 14, ${fade})`;
        ctx.fillRect(-20, -20, w + 40, h + 40);
      }

      ctx.restore();

      if (elapsed >= TOTAL_DURATION) {
        finish();
        return;
      }
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [appVersion]);

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#090A0E] overflow-hidden select-none"
      aria-label="Crimson Edge Intro Cutscene"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Phase 1 Loading HUD Overlay (0.0s -> 1.85s) */}
      {showHudLoading && (
        <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center px-6">
          <div className="w-16 h-16 rounded-2xl border border-[#ff2a4b]/60 bg-[#141319]/90 shadow-[0_0_32px_rgba(255,42,75,0.45)] flex items-center justify-center mb-5 animate-pulse">
            <svg viewBox="0 0 64 64" className="w-10 h-10" fill="none">
              <path
                d="M10 48 C 24 44, 42 30, 54 12"
                stroke="#ff2a4b"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path
                d="M12 46 C 25 42, 41 29, 53 13"
                stroke="#fff5f7"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="28" cy="24" r="6" fill="#090a0e" stroke="#ff2a4b" strokeWidth="2.5" />
            </svg>
          </div>
          <div className="text-xs font-bold tracking-[0.26em] text-[#ff4d6d] uppercase mb-2">
            CRIMSON EDGE
          </div>
          <div className="w-64 max-w-[80vw] h-2 rounded-full bg-white/10 overflow-hidden border border-white/10">
            <div
              className="h-full bg-gradient-to-r from-[#b91c1c] via-[#ff2a4b] to-[#fda4af] transition-all duration-75"
              style={{ width: `${loadPercent}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between w-64 max-w-[80vw] text-[11px] font-semibold text-zinc-400">
            <span>{phaseLabel}</span>
            <span className="text-zinc-200 tabular-nums">{loadPercent}%</span>
          </div>
        </div>
      )}

      {/* Subtle Skip Button after 1.5s */}
      {canSkip && (
        <button
          type="button"
          data-testid="intro-skip-btn"
          onClick={finish}
          className="fixed bottom-5 right-5 z-[110] px-4 py-1.5 rounded-full text-xs font-bold tracking-wider uppercase bg-black/55 hover:bg-[#ff2a4b]/80 text-zinc-200 border border-white/15 backdrop-blur-sm transition-colors cursor-pointer"
        >
          Bỏ qua ▸
        </button>
      )}
    </div>
  );
};
