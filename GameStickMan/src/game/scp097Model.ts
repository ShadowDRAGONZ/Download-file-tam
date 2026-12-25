// scp097Model.ts — Procedural 2D Canvas Model for SCP-097 (Step 1A v2 + Step 1B Animated Rig)
// Local coords: ground origin (0, 0), -y = UP, +x = forward (facing right), standing height H ≈ 122px.
// Mirroring is handled by caller via ctx.scale(facing, 1).

import { solveScp097FK, type Scp097AnimPose } from './scp097Anim';

export interface Scp097PoseParams {
  yaw: number;          // 0 = pure side, 0.35 = 3/4 gameplay, 1.0 = full front
  backView?: boolean;   // true = rear orthographic view (matches right half of reference)
  neckHunch: number;    // 0..1 (idle ~0.62)
  headTilt: number;     // radians
  jawOpen: number;      // 0..1 (0 = clenched, 0.18 = eerie slack idle, 1.0 = wide hitstun gape)
  eyeSquint: number;    // 0..1
  ribBreath: number;    // -1..+1
  fingerSpread: number; // 0..1 (idle ~0.65, guard 0.15, hitstun 1.0)
  guardBlend?: number;  // 0..1 (arms crossed defensively in front of face)
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Scp097HeadAnchor {
  headX: number;
  headY: number;
  neckAngle: number;
}

export interface Scp097Skeleton {
  yaw: number;
  backView: boolean;
  ribBreath: number;
  guardBlend: number;
  pelvisCenter: Vec2;
  waistCenter: Vec2;
  ribCenter: Vec2;
  ribTop: Vec2;
  neckBase: Vec2;
  headAnchor: Scp097HeadAnchor;

  pelvisWidth: number;
  waistWidth: number;
  ribWidth: number;
  ribHeight: number;

  shoulderNear: Vec2;
  elbowNear: Vec2;
  wristNear: Vec2;
  handAngleNear: number;

  shoulderFar: Vec2;
  elbowFar: Vec2;
  wristFar: Vec2;
  handAngleFar: number;

  hipNear: Vec2;
  kneeNear: Vec2;
  ankleNear: Vec2;

  hipFar: Vec2;
  kneeFar: Vec2;
  ankleFar: Vec2;
}

interface Scp097LimbHullOptions {
  startRadius: number;
  midRadius: number;
  endRadius: number;
  midT?: number;
  startKnob?: number;
  endKnob?: number;
  frontBias?: number;
  backConcavity?: number;
  far?: boolean;
  inkWidth?: number;
  drawPatella?: boolean;
  drawElbowNotch?: boolean;
  rimLight?: boolean;
}

interface Scp097Palette {
  base: string;
  highlight: string;
  mid: string;
  shadow: string;
  deepAO: string;
  ink: string;
  rim: string;
}

const PALETTE_NEAR: Scp097Palette = {
  base: '#e5e5e2',
  highlight: '#f5f5f2',
  mid: '#c9cac6',
  shadow: '#8d9094',
  deepAO: '#5c5f64',
  ink: '#22242a',
  rim: 'rgba(240, 245, 255, 0.45)',
};

const PALETTE_FAR: Scp097Palette = {
  base: '#bfc0bd',
  highlight: '#d2d3d0',
  mid: '#a4a6a3',
  shadow: '#73767a',
  deepAO: '#4a4d52',
  ink: '#22242a',
  rim: 'rgba(230, 235, 245, 0.25)',
};

export type Scp097FlashMode = 'none' | 'white' | 'crimson' | 'impact';

const PALETTE_FLASH_WHITE: Scp097Palette = {
  base: '#ffffff',
  highlight: '#ffffff',
  mid: '#f1f5f9',
  shadow: '#cbd5e1',
  deepAO: '#94a3b8',
  ink: '#e2e8f0',
  rim: 'rgba(255, 255, 255, 0.9)',
};

const PALETTE_FLASH_CRIMSON: Scp097Palette = {
  base: '#ff4d6d',
  highlight: '#ff8fa3',
  mid: '#e11d48',
  shadow: '#9f1239',
  deepAO: '#4c0519',
  ink: '#2a040e',
  rim: 'rgba(255, 160, 180, 0.75)',
};

const PALETTE_FLASH_IMPACT: Scp097Palette = {
  base: '#ffffff',
  highlight: '#ffffff',
  mid: '#e2e8f0',
  shadow: '#94a3b8',
  deepAO: '#1e293b',
  ink: '#050507',
  rim: 'rgba(255, 255, 255, 0.95)',
};

let activeFlashMode: Scp097FlashMode = 'none';

function getActivePalette(far?: boolean): Scp097Palette {
  if (activeFlashMode === 'white') return PALETTE_FLASH_WHITE;
  if (activeFlashMode === 'crimson') return PALETTE_FLASH_CRIMSON;
  if (activeFlashMode === 'impact') return PALETTE_FLASH_IMPACT;
  return far ? PALETTE_FAR : PALETTE_NEAR;
}

const HEAD_CROWN_Y = -19.5;
const HEAD_BROW_Y = -9.8;
const HEAD_CHIN_BASE_Y = 13.5;
const MAX_JAW_DROP = 4.6;

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const lerpVec = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
});

function solveTwoBoneIK(
  root: Vec2,
  target: Vec2,
  lenA: number,
  lenB: number,
  bendSign: 1 | -1
): Vec2 {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy) || 0.0001;
  const minDist = Math.abs(lenA - lenB) + 0.01;
  const maxDist = lenA + lenB - 0.01;
  const d = clamp(rawDist, minDist, maxDist);

  const cosA = clamp((lenA * lenA + d * d - lenB * lenB) / (2 * lenA * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  const ux = dx / rawDist;
  const uy = dy / rawDist;
  const nx = -uy * bendSign;
  const ny = ux * bendSign;

  return {
    x: root.x + (ux * cosA + nx * sinA) * lenA,
    y: root.y + (uy * cosA + ny * sinA) * lenA,
  };
}

export function computeScp097Skeleton(p: Scp097PoseParams): Scp097Skeleton {
  const yaw = clamp01(p.yaw);
  const backView = Boolean(p.backView);
  const hunch = clamp01(p.neckHunch);
  const breath = clamp(p.ribBreath, -1, 1);
  const guard = clamp01(p.guardBlend ?? 0);

  const breathLift = breath * 1.1;
  const breathExpand = breath * 1.5;

  const isOrtho = backView || yaw > 0.72;
  const yawW = backView ? 1.0 : Math.pow(yaw, 0.72);

  const pelvisWidth = lerp(12.5, 20.4, yawW);
  const waistWidth = lerp(6.2, 7.6, yawW);
  const ribWidth = lerp(15.2, 25.0 + breathExpand, yawW);
  const ribHeight = 20.0 + breath * 0.7;

  const pelvisCenter: Vec2 = { x: 0, y: -58.5 };
  const waistCenter: Vec2 = { x: backView ? 0 : lerp(-1.2, 0.0, yaw), y: -69.5 - breathLift * 0.25 };
  const ribForward = backView ? 0 : lerp(2.8, 0.0, yaw) * (0.72 + hunch * 0.45);
  const ribCenter: Vec2 = {
    x: ribForward,
    y: -86.5 - breathLift * 0.65 + hunch * 0.8,
  };
  const ribTop: Vec2 = {
    x: ribCenter.x + (backView ? 0 : lerp(1.0, 0, yaw) * (0.5 + hunch * 0.5)),
    y: ribCenter.y - ribHeight * 0.5,
  };

  const neckBase: Vec2 = {
    x: ribTop.x - (backView ? 0 : lerp(2.4, 0, yaw) * hunch),
    y: ribTop.y + 0.5,
  };
  const neckReachX = backView ? 0 : lerp(8.0, 0.5, yaw) * (0.38 + hunch * 0.62);
  const headX = neckBase.x + neckReachX;
  const headY = -102.5 + hunch * 1.0 - breathLift * 0.35;
  const neckAngle = Math.atan2(headY - neckBase.y, headX - neckBase.x) + p.headTilt * 0.2;

  const thighLen = 26;
  const shinLen = 24.5;
  const hipHalfX = backView ? 7.6 : lerp(2.0, 7.6, yaw);
  const ankleHalfX = backView ? 6.8 : lerp(2.2, 6.8, yaw);

  const hipNear: Vec2 = { x: backView ? hipHalfX : hipHalfX * 0.88, y: -55.5 };
  const hipFar: Vec2 = { x: backView ? -hipHalfX : -hipHalfX * 0.95, y: -55.5 };

  const stagger = backView ? 0 : lerp(5.2, 0.0, yaw);
  const ankleNear: Vec2 = { x: ankleHalfX + stagger * 0.60, y: -6.0 };
  const ankleFar: Vec2 = { x: -ankleHalfX - stagger * 0.48, y: -6.0 };

  let kneeNear: Vec2;
  let kneeFar: Vec2;

  if (isOrtho) {
    kneeNear = { x: hipNear.x - 1.8, y: -30.5 };
    kneeFar = { x: hipFar.x + 1.8, y: -30.5 };
  } else {
    const knN = solveTwoBoneIK(hipNear, ankleNear, thighLen, shinLen, -1);
    const knF = solveTwoBoneIK(hipFar, ankleFar, thighLen, shinLen, -1);
    const minForwardNear = (hipNear.x + ankleNear.x) * 0.5 + 2.8;
    const minForwardFar = (hipFar.x + ankleFar.x) * 0.5 + 2.4;
    kneeNear = { x: Math.max(knN.x, minForwardNear), y: knN.y };
    kneeFar = { x: Math.max(knF.x, minForwardFar), y: knF.y };
  }

  const upperArmLen = 28;
  const forearmLen = 29;
  const shoulderHalfX = backView ? ribWidth * 0.54 : lerp(2.4, ribWidth * 0.54, yaw);

  const shoulderNear: Vec2 = {
    x: isOrtho ? shoulderHalfX : ribCenter.x - shoulderHalfX * (yaw < 0.12 ? 0.25 : 0.85),
    y: ribTop.y + 3.2 + hunch * 0.6,
  };
  const shoulderFar: Vec2 = {
    x: isOrtho ? -shoulderHalfX : ribCenter.x + shoulderHalfX * (yaw < 0.12 ? 0.45 : 0.85),
    y: ribTop.y + 3.0 + hunch * 0.6,
  };

  let idleElbowNear: Vec2;
  let idleElbowFar: Vec2;
  let idleWristNear: Vec2;
  let idleWristFar: Vec2;

  if (isOrtho) {
    idleElbowNear = { x: shoulderNear.x + 5.8, y: shoulderNear.y + 26.8 };
    idleWristNear = { x: idleElbowNear.x + 2.4, y: idleElbowNear.y + 28.2 };

    idleElbowFar = { x: shoulderFar.x - 5.8, y: shoulderFar.y + 26.8 };
    idleWristFar = { x: idleElbowFar.x - 2.4, y: idleElbowFar.y + 28.2 };
  } else {
    idleWristNear = { x: ribCenter.x + lerp(4.2, 2.5, yaw), y: -39.5 + hunch * 1.4 };
    idleWristFar = { x: ribCenter.x + lerp(9.2, 10.5, yaw), y: -40.5 + hunch * 1.4 };
    idleElbowNear = solveTwoBoneIK(shoulderNear, idleWristNear, upperArmLen, forearmLen, 1);
    idleElbowFar = solveTwoBoneIK(shoulderFar, idleWristFar, upperArmLen, forearmLen, 1);
  }

  const guardWristNear: Vec2 = {
    x: headX + lerp(6.8, 2.2, yaw),
    y: headY - 5.5,
  };
  const guardWristFar: Vec2 = {
    x: headX + lerp(9.2, -2.2, yaw),
    y: headY - 3.0,
  };
  const guardElbowNear = solveTwoBoneIK(shoulderNear, guardWristNear, upperArmLen, forearmLen, -1);
  const guardElbowFar = solveTwoBoneIK(shoulderFar, guardWristFar, upperArmLen, forearmLen, -1);

  const wristNear = lerpVec(idleWristNear, guardWristNear, guard);
  const wristFar = lerpVec(idleWristFar, guardWristFar, guard);
  const elbowNear = lerpVec(idleElbowNear, guardElbowNear, guard);
  const elbowFar = lerpVec(idleElbowFar, guardElbowFar, guard);

  const idleAngleNear = Math.atan2(wristNear.y - elbowNear.y, wristNear.x - elbowNear.x) + (isOrtho ? 0.14 : 0.08);
  const idleAngleFar = Math.atan2(wristFar.y - elbowFar.y, wristFar.x - elbowFar.x) + (isOrtho ? -0.14 : 0.08);
  const guardAngleNear = Math.atan2(headY - 14 - wristNear.y, headX + 1 - wristNear.x);
  const guardAngleFar = Math.atan2(headY - 14 - wristFar.y, headX + 1 - wristFar.x);

  return {
    yaw,
    backView,
    ribBreath: breath,
    guardBlend: guard,
    pelvisCenter,
    waistCenter,
    ribCenter,
    ribTop,
    neckBase,
    headAnchor: { headX, headY, neckAngle },
    pelvisWidth,
    waistWidth,
    ribWidth,
    ribHeight,
    shoulderNear,
    elbowNear,
    wristNear,
    handAngleNear: lerp(idleAngleNear, guardAngleNear, guard),
    shoulderFar,
    elbowFar,
    wristFar,
    handAngleFar: lerp(idleAngleFar, guardAngleFar, guard),
    hipNear,
    kneeNear,
    ankleNear,
    hipFar,
    kneeFar,
    ankleFar,
  };
}

export function drawScp097LimbHull(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  opts: Scp097LimbHullOptions
): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 0.001;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const pal = getActivePalette(opts.far);
  const midT = clamp(opts.midT ?? 0.42, 0.2, 0.8);
  const startR = opts.startRadius;
  const midR = opts.midRadius;
  const endR = opts.endRadius;
  const startKnob = opts.startKnob ?? 0.85;
  const endKnob = opts.endKnob ?? 0.55;
  const frontBias = opts.frontBias ?? 0;
  const backConcavity = opts.backConcavity ?? 0;
  const inkWidth = opts.inkWidth ?? 0.95;

  const pt = (t: number, offsetN: number): Vec2 => ({
    x: a.x + dx * t + nx * offsetN,
    y: a.y + dy * t + ny * offsetN,
  });

  const capA = { x: a.x - ux * (startR * 0.50 + startKnob), y: a.y - uy * (startR * 0.50 + startKnob) };
  const capB = { x: b.x + ux * (endR * 0.44 + endKnob), y: b.y + uy * (endR * 0.44 + endKnob) };

  const aFront = pt(0.04, startR + startKnob * 0.36);
  const aBack = pt(0.04, -(startR + startKnob * 0.28));
  const mFront = pt(midT, midR + frontBias);
  const mBack = pt(midT, -(midR - backConcavity));
  const bFront = pt(0.95, endR + endKnob * 0.42 + frontBias * 0.28);
  const bBack = pt(0.95, -(endR + endKnob * 0.22));

  const c1F = pt(midT * 0.45, lerp(startR, midR, 0.52) + startKnob * 0.18 + frontBias * 0.28);
  const c2F = pt(lerp(midT, 0.95, 0.55), lerp(midR, endR, 0.58) + frontBias * 0.42);
  const c1B = pt(lerp(midT, 0.95, 0.45), -lerp(midR, endR, 0.52) + backConcavity * 0.62);
  const c2B = pt(midT * 0.5, -lerp(startR, midR, 0.48) - startKnob * 0.1 + backConcavity * 0.38);

  const buildHullPath = (): void => {
    ctx.beginPath();
    ctx.moveTo(aBack.x, aBack.y);
    ctx.quadraticCurveTo(capA.x - nx * startR * 0.45, capA.y - ny * startR * 0.45, capA.x, capA.y);
    ctx.quadraticCurveTo(capA.x + nx * startR * 0.5, capA.y + ny * startR * 0.5, aFront.x, aFront.y);
    ctx.bezierCurveTo(c1F.x, c1F.y, mFront.x + ux * len * 0.05, mFront.y + uy * len * 0.05, mFront.x, mFront.y);
    ctx.bezierCurveTo(mFront.x - ux * len * 0.05, mFront.y - uy * len * 0.05, c2F.x, c2F.y, bFront.x, bFront.y);
    ctx.quadraticCurveTo(capB.x + nx * endR * 0.45, capB.y + ny * endR * 0.45, capB.x, capB.y);
    ctx.quadraticCurveTo(capB.x - nx * endR * 0.45, capB.y - ny * endR * 0.45, bBack.x, bBack.y);
    ctx.bezierCurveTo(c1B.x, c1B.y, mBack.x + ux * len * 0.06, mBack.y + uy * len * 0.06, mBack.x, mBack.y);
    ctx.bezierCurveTo(mBack.x - ux * len * 0.06, mBack.y - uy * len * 0.06, c2B.x, c2B.y, aBack.x, aBack.y);
    ctx.closePath();
  };

  ctx.save();
  buildHullPath();

  const gA = pt(0.35, Math.max(startR, midR) * 1.15);
  const gB = pt(0.65, -Math.max(startR, midR) * 1.15);
  const grad = ctx.createLinearGradient(gA.x, gA.y, gB.x, gB.y);
  grad.addColorStop(0.0, pal.highlight);
  grad.addColorStop(0.32, pal.base);
  grad.addColorStop(0.72, pal.mid);
  grad.addColorStop(1.0, pal.shadow);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.clip();

  const aoStart = ctx.createRadialGradient(a.x, a.y, 0.5, a.x, a.y, startR * 2.0);
  aoStart.addColorStop(0, opts.far ? 'rgba(74,77,82,0.42)' : 'rgba(92,95,100,0.32)');
  aoStart.addColorStop(1, 'rgba(92,95,100,0)');
  ctx.fillStyle = aoStart;
  ctx.fillRect(Math.min(a.x, b.x) - 18, Math.min(a.y, b.y) - 18, Math.abs(dx) + 36, Math.abs(dy) + 36);

  ctx.strokeStyle = pal.highlight;
  ctx.lineWidth = Math.max(0.85, startR * 0.34);
  ctx.lineCap = 'round';
  ctx.globalAlpha = opts.far ? 0.45 : 0.78;
  ctx.beginPath();
  ctx.moveTo(pt(0.12, startR * 0.40).x, pt(0.12, startR * 0.40).y);
  ctx.quadraticCurveTo(
    pt(midT, midR * 0.36 + frontBias * 0.42).x,
    pt(midT, midR * 0.36 + frontBias * 0.42).y,
    pt(0.88, endR * 0.30).x,
    pt(0.88, endR * 0.30).y
  );
  ctx.stroke();

  if (opts.rimLight !== false) {
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 1.0;
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(pt(0.1, -(startR * 0.85)).x, pt(0.1, -(startR * 0.85)).y);
    ctx.quadraticCurveTo(
      pt(midT, -(midR - backConcavity * 0.7) * 0.88).x,
      pt(midT, -(midR - backConcavity * 0.7) * 0.88).y,
      pt(0.9, -(endR * 0.82)).x,
      pt(0.9, -(endR * 0.82)).y
    );
    ctx.stroke();
  }

  if (opts.drawPatella) {
    ctx.globalAlpha = 0.48;
    ctx.strokeStyle = pal.shadow;
    ctx.lineWidth = 0.8;
    const kp = pt(0.94, endR * 0.36 + frontBias * 0.35);
    ctx.beginPath();
    ctx.arc(kp.x, kp.y, endR * 0.48, -0.7, 1.3);
    ctx.stroke();
  }

  if (opts.drawElbowNotch) {
    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = pal.deepAO;
    ctx.lineWidth = 0.75;
    const ep = pt(0.95, -endR * 0.2);
    ctx.beginPath();
    ctx.arc(ep.x, ep.y, endR * 0.42, 1.9, 3.8);
    ctx.stroke();
  }

  ctx.restore();

  buildHullPath();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = inkWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

export function drawScp097Hand(
  ctx: CanvasRenderingContext2D,
  wrist: Vec2,
  angle: number,
  fingerSpread: number,
  opts?: { far?: boolean; flipThumb?: boolean; scale?: number }
): void {
  const spread = clamp01(fingerSpread);
  const far = Boolean(opts?.far);
  const thumbDir = opts?.flipThumb ? -1 : 1;
  const scale = opts?.scale ?? 1.0;
  const pal = getActivePalette(far);

  ctx.save();
  ctx.translate(wrist.x, wrist.y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  const palmLen = 5.2;
  const wristHalf = 1.55;
  const knuckleHalf = 2.6 + spread * 0.55;

  const drawFinger = (
    baseX: number,
    baseY: number,
    fLen: number,
    fWidth: number,
    splayAngle: number,
    curl: number
  ): void => {
    const ux = Math.cos(splayAngle);
    const uy = Math.sin(splayAngle);
    const nx = -uy;
    const ny = ux;

    const midX = baseX + ux * fLen * 0.56 + nx * (curl * fLen * 0.14);
    const midY = baseY + uy * fLen * 0.56 + ny * (curl * fLen * 0.14);
    const tipX = baseX + ux * fLen + nx * (curl * fLen * 0.34);
    const tipY = baseY + uy * fLen + ny * (curl * fLen * 0.34);

    const hw0 = fWidth * 0.5;
    const hw1 = fWidth * 0.35;

    ctx.beginPath();
    ctx.moveTo(baseX - nx * hw0, baseY - ny * hw0);
    ctx.quadraticCurveTo(midX - nx * hw1, midY - ny * hw1, tipX, tipY);
    ctx.quadraticCurveTo(midX + nx * hw1, midY + ny * hw1, baseX + nx * hw0, baseY + ny * hw0);
    ctx.closePath();

    const fGrad = ctx.createLinearGradient(baseX + nx * hw0, baseY + ny * hw0, baseX - nx * hw0, baseY - ny * hw0);
    fGrad.addColorStop(0, pal.highlight);
    fGrad.addColorStop(0.55, pal.base);
    fGrad.addColorStop(1, pal.shadow);
    ctx.fillStyle = fGrad;
    ctx.fill();

    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 0.72;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  const curlAmount = lerp(0.50, 0.12, spread);
  const fan = lerp(0.08, 0.34, spread);

  drawFinger(palmLen - 0.6, -thumbDir * knuckleHalf * 0.82, 6.4, 1.05, -thumbDir * fan * 1.15, curlAmount * 1.08);
  drawFinger(palmLen - 0.2, -thumbDir * knuckleHalf * 0.34, 8.0, 1.15, -thumbDir * fan * 0.48, curlAmount * 0.96);
  drawFinger(palmLen, thumbDir * 0.1, 8.8, 1.25, thumbDir * fan * 0.05, curlAmount * 0.88);
  drawFinger(palmLen - 0.15, thumbDir * knuckleHalf * 0.56, 8.1, 1.20, thumbDir * fan * 0.62, curlAmount * 0.82);

  ctx.beginPath();
  ctx.moveTo(0, -wristHalf);
  ctx.quadraticCurveTo(palmLen * 0.52, -knuckleHalf * 0.96, palmLen, -knuckleHalf * 0.86);
  ctx.quadraticCurveTo(palmLen + 1.0, 0, palmLen, knuckleHalf * 0.82);
  ctx.quadraticCurveTo(palmLen * 0.5, knuckleHalf * 0.98, 0, wristHalf);
  ctx.closePath();

  const pGrad = ctx.createLinearGradient(0, knuckleHalf, 0, -knuckleHalf);
  pGrad.addColorStop(0, pal.highlight);
  pGrad.addColorStop(0.5, pal.base);
  pGrad.addColorStop(1, pal.shadow);
  ctx.fillStyle = pGrad;
  ctx.fill();

  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 0.88;
  ctx.lineJoin = 'round';
  ctx.stroke();

  drawFinger(
    2.1,
    thumbDir * (wristHalf + 0.35),
    5.8,
    1.35,
    thumbDir * lerp(0.55, 1.05, spread),
    -thumbDir * lerp(0.36, 0.12, spread)
  );

  ctx.restore();
}

export function drawScp097Foot(
  ctx: CanvasRenderingContext2D,
  ankle: Vec2,
  opts?: { far?: boolean; backView?: boolean; yaw?: number; splayDir?: 1 | -1; anklePitch?: number }
): void {
  const far = Boolean(opts?.far);
  const backView = Boolean(opts?.backView);
  const yaw = clamp01(opts?.yaw ?? 0.35);
  const splayDir = opts?.splayDir ?? 1;
  const anklePitch = opts?.anklePitch ?? 0;
  const pal = getActivePalette(far);

  const isOrthoWide = backView || yaw > 0.72;
  // Ankle-local coordinates: ankle is at (0, 0), sole sits at local y = soleY (6.0px at standing)
  const soleY = Math.abs(anklePitch) < 0.12 ? clamp(-ankle.y, 4.4, 6.0) : 5.8;
  const heelX = isOrthoWide ? -splayDir * 3.0 : -lerp(3.6, 2.5, yaw);
  const toeX = isOrthoWide ? splayDir * 10.2 : lerp(13.0, 9.6, yaw);
  const ankleW = 1.75;

  ctx.save();
  ctx.translate(ankle.x, ankle.y);
  ctx.rotate(anklePitch);

  ctx.beginPath();
  if (isOrthoWide) {
    ctx.moveTo(-splayDir * ankleW, -0.4);
    ctx.quadraticCurveTo(heelX - splayDir * 0.8, soleY - 2.8, heelX, soleY - 0.35);
    ctx.lineTo(toeX - splayDir * 1.0, soleY);
    ctx.quadraticCurveTo(toeX + splayDir * 0.45, soleY - 0.3, toeX, soleY - 1.65);
    ctx.quadraticCurveTo(toeX * 0.48, soleY - 4.5, splayDir * ankleW * 1.1, -0.4);
    ctx.closePath();
  } else {
    ctx.moveTo(-ankleW, -0.5);
    ctx.quadraticCurveTo(heelX - 0.9, soleY - 2.8, heelX, soleY - 0.4);
    ctx.lineTo(toeX - 1.2, soleY);
    ctx.quadraticCurveTo(toeX + 0.5, soleY - 0.2, toeX, soleY - 1.6);
    ctx.quadraticCurveTo(toeX * 0.52, soleY - 4.6, ankleW * 1.15, -0.4);
    ctx.closePath();
  }

  const fGrad = ctx.createLinearGradient(0, 0, 0, soleY);
  fGrad.addColorStop(0, pal.mid);
  fGrad.addColorStop(0.45, pal.base);
  fGrad.addColorStop(1, pal.shadow);
  ctx.fillStyle = fGrad;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.strokeStyle = pal.highlight;
  ctx.lineWidth = 1.0;
  ctx.globalAlpha = far ? 0.42 : 0.72;
  ctx.beginPath();
  ctx.moveTo((isOrthoWide ? splayDir : 1) * 1.0, 0.8);
  ctx.quadraticCurveTo(toeX * 0.5, soleY - 3.6, toeX - (isOrthoWide ? splayDir : 1) * 1.2, soleY - 1.1);
  ctx.stroke();

  ctx.strokeStyle = pal.deepAO;
  ctx.lineWidth = 1.15;
  ctx.globalAlpha = 0.52;
  ctx.beginPath();
  ctx.moveTo(Math.min(heelX, toeX), soleY - 0.15);
  ctx.lineTo(Math.max(heelX, toeX), soleY - 0.15);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 0.95;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

export function drawScp097TorsoAndPelvis(
  ctx: CanvasRenderingContext2D,
  s: Scp097Skeleton,
  p: Scp097PoseParams,
  torsoPitchOverride?: number
): void {
  const pal = getActivePalette(false);
  const backView = Boolean(p.backView);
  const yaw = clamp01(p.yaw);
  const hunch = clamp01(p.neckHunch);

  const pHalf = s.pelvisWidth * 0.5;
  const wHalf = s.waistWidth * 0.5;
  const rHalf = s.ribWidth * 0.5;

  // Spine-aligned local coordinate transform so torso/ribs/waist/pelvis rotate seamlessly
  // at ANY torsoPitch (upright, deep dash hunch, hitstun recoil, or flat floor knockdown)
  const spineAngle =
    torsoPitchOverride ??
    Math.atan2(s.ribTop.x - s.pelvisCenter.x, -(s.ribTop.y - s.pelvisCenter.y));
  const useSpineFrame = Math.abs(spineAngle) > 0.03;

  const cosA = useSpineFrame ? Math.cos(-spineAngle) : 1;
  const sinA = useSpineFrame ? Math.sin(-spineAngle) : 0;
  const toLocal = (pt: Vec2): Vec2 => {
    if (!useSpineFrame) return pt;
    const dx = pt.x - s.pelvisCenter.x;
    const dy = pt.y - s.pelvisCenter.y;
    return {
      x: dx * cosA - dy * sinA,
      y: dx * sinA + dy * cosA,
    };
  };

  const pLoc = toLocal(s.pelvisCenter);
  const wLoc = toLocal(s.waistCenter);
  const rLoc = toLocal(s.ribCenter);
  const rtLoc = toLocal(s.ribTop);
  const nLoc = toLocal(s.neckBase);
  const hLoc = toLocal({ x: s.headAnchor.headX, y: s.headAnchor.headY });

  const pY = pLoc.y;
  const wY = wLoc.y;
  const rY = rLoc.y;
  const rtY = rtLoc.y;
  const cx = rLoc.x;
  const wx = wLoc.x;
  const px = pLoc.x;

  const buildTorsoPath = (): void => {
    ctx.beginPath();
    ctx.moveTo(px - pHalf * 0.44, pY + 4.2);
    ctx.quadraticCurveTo(px - pHalf * 1.08, pY + 2.4, px - pHalf * 1.02, pY - 1.4);
    ctx.bezierCurveTo(px - pHalf * 0.88, pY - 5.4, wx - wHalf * 1.15, wY + 3.0, wx - wHalf, wY);
    ctx.bezierCurveTo(wx - wHalf * 1.10, wY - 4.2, cx - rHalf * 1.12, rY + 8.5, cx - rHalf, rY - 3.2);
    ctx.bezierCurveTo(
      cx - rHalf * 1.04, rtY + 1.0,
      nLoc.x - lerp(6.8, 7.6, yaw), rtY - 3.8 - hunch * 1.8,
      hLoc.x - (backView ? 5.2 : lerp(5.8, 4.6, yaw)), hLoc.y - 2.0
    );
    ctx.lineTo(hLoc.x + (backView ? 5.2 : lerp(3.8, 4.6, yaw)), hLoc.y - 2.0);
    ctx.bezierCurveTo(
      nLoc.x + lerp(6.2, 7.6, yaw), rtY - 3.2,
      cx + rHalf * 1.04, rtY + 1.2,
      cx + rHalf, rY - 2.8
    );
    ctx.bezierCurveTo(cx + rHalf * 1.10, rY + 8.5, wx + wHalf * 1.10, wY - 4.2, wx + wHalf, wY);
    ctx.bezierCurveTo(wx + wHalf * 1.15, wY + 3.0, px + pHalf * 0.88, pY - 5.4, px + pHalf * 1.02, pY - 1.4);
    ctx.quadraticCurveTo(px + pHalf * 1.08, pY + 2.4, px + pHalf * 0.44, pY + 4.2);
    ctx.quadraticCurveTo(px, pY + 5.0, px - pHalf * 0.44, pY + 4.2);
    ctx.closePath();
  };

  ctx.save();
  if (useSpineFrame) {
    ctx.translate(s.pelvisCenter.x, s.pelvisCenter.y);
    ctx.rotate(spineAngle);
  }
  buildTorsoPath();

  const torsoGrad = backView
    ? ctx.createLinearGradient(cx - rHalf, rtY, cx + rHalf, pY + 4)
    : ctx.createLinearGradient(cx + rHalf, rtY - 4, cx - rHalf, pY + 4);
  torsoGrad.addColorStop(0.0, pal.highlight);
  torsoGrad.addColorStop(0.35, pal.base);
  torsoGrad.addColorStop(0.75, pal.mid);
  torsoGrad.addColorStop(1.0, pal.shadow);
  ctx.fillStyle = torsoGrad;
  ctx.fill();

  ctx.save();
  ctx.clip();

  const waistAO = ctx.createRadialGradient(wx, wY + 1.0, 1.0, wx, wY + 1.0, wHalf * 2.2);
  waistAO.addColorStop(0, 'rgba(92, 95, 100, 0.24)');
  waistAO.addColorStop(1, 'rgba(92, 95, 100, 0)');
  ctx.fillStyle = waistAO;
  ctx.fillRect(wx - 18, wY - 10, 36, 22);

  ctx.strokeStyle = pal.highlight;
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.moveTo(px - pHalf * 0.92, pY - 1.5);
  ctx.quadraticCurveTo(px, pY - 0.2, px + pHalf * 0.92, pY - 1.5);
  ctx.stroke();

  ctx.strokeStyle = pal.shadow;
  ctx.lineWidth = 1.35;
  ctx.globalAlpha = 0.58;
  ctx.beginPath();
  ctx.moveTo(px - pHalf * 0.96, pY + 1.4);
  ctx.quadraticCurveTo(px, pY + 3.4, px + pHalf * 0.96, pY + 1.4);
  ctx.stroke();

  if (backView) {
    ctx.globalAlpha = 0.58;
    ctx.strokeStyle = pal.shadow;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, rtY - 3.5);
    ctx.quadraticCurveTo(cx, rY, wx, wY + 3.5);
    ctx.stroke();

    ctx.strokeStyle = pal.highlight;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(cx - 0.6, rtY - 2.5);
    ctx.lineTo(wx - 0.4, wY + 2.5);
    ctx.stroke();

    for (const side of [-1, 1]) {
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = pal.shadow;
      ctx.beginPath();
      ctx.ellipse(cx + side * rHalf * 0.45, rY - 3.0, 3.2, 5.5, side * 0.20, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 4; i++) {
      const ry = rY - 3.8 + i * 3.1;
      for (const side of [-1, 1]) {
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = pal.shadow;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(cx + side * rHalf * 0.46, ry + 0.5);
        ctx.quadraticCurveTo(cx + side * rHalf * 0.82, ry - 0.2, cx + side * rHalf * 1.05, ry + 1.7);
        ctx.stroke();

        ctx.globalAlpha = 0.68;
        ctx.strokeStyle = pal.highlight;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(cx + side * rHalf * 0.48, ry - 0.4);
        ctx.quadraticCurveTo(cx + side * rHalf * 0.82, ry - 1.0, cx + side * rHalf * 1.02, ry + 0.8);
        ctx.stroke();
      }
    }
  } else {
    const ribShiftX = (1 - yaw) * rHalf * 0.25;
    const ribCount = 5;
    for (let i = 0; i < ribCount; i++) {
      const frac = i / (ribCount - 1);
      const ry = rY - 5.2 + i * 3.15;
      const span = rHalf * lerp(0.90, 0.68, frac);

      ctx.globalAlpha = 0.60;
      ctx.strokeStyle = pal.shadow;
      ctx.lineWidth = 1.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + ribShiftX - span, ry + 0.8);
      ctx.quadraticCurveTo(cx + ribShiftX, ry + 2.3, cx + ribShiftX + span * 0.96, ry + 0.5);
      ctx.stroke();

      ctx.globalAlpha = 0.82;
      ctx.strokeStyle = pal.highlight;
      ctx.lineWidth = 0.72;
      ctx.beginPath();
      ctx.moveTo(cx + ribShiftX - span * 0.94, ry - 0.25);
      ctx.quadraticCurveTo(cx + ribShiftX, ry + 1.2, cx + ribShiftX + span * 0.92, ry - 0.55);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = pal.deepAO;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(cx + ribShiftX, rtY + 2.5);
    ctx.lineTo(cx + ribShiftX, rY + 4.8);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(cx - rHalf * 0.94, rY - 2.4);
  ctx.bezierCurveTo(
    cx - rHalf * 0.96, rtY + 0.8,
    nLoc.x - lerp(6.2, 7.0, yaw), rtY - 3.6 - hunch * 1.6,
    hLoc.x - (backView ? 4.8 : lerp(5.2, 4.2, yaw)), hLoc.y - 1.8
  );
  ctx.stroke();

  ctx.restore();

  buildTorsoPath();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.05;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

// ============================================================================
// HEAD, BOWL-CUT HAIR CAP + WHITE STREAK, FACIAL FEATURES & ARTICULATED JAW
// ============================================================================

function getHeadHalfWidth(yaw: number): number {
  const w = 11.6 + 4.0 * Math.pow(clamp01(yaw), 0.72);
  return w * 0.5;
}

function traceSkullPath(
  ctx: CanvasRenderingContext2D,
  hw: number,
  yaw: number,
  jawOpen: number,
  isBack: boolean
): void {
  const drop = jawOpen * MAX_JAW_DROP;
  const chinY = HEAD_CHIN_BASE_Y + drop;
  const chinHalfW = lerp(hw * 0.38, hw * 0.48, yaw);
  const profileBias = isBack ? 0 : (1 - yaw) * 1.15;

  const cheekPinch = 1 - jawOpen * 0.06;
  const rightX = hw + profileBias * 0.75;
  const leftX = -hw + profileBias * 0.25;

  const crownFlatLeft = -hw * 0.52 + profileBias * 0.2;
  const crownFlatRight = hw * 0.58 + profileBias * 0.45;
  const foreheadY = HEAD_CROWN_Y + 0.9;

  const cheekY = HEAD_BROW_Y + 7.2;
  const hollowY = HEAD_BROW_Y + 14.2 + drop * 0.28;
  const jawCornerY = chinY - 3.4;
  const chinCenterX = isBack ? 0 : profileBias * 0.95;

  ctx.beginPath();
  ctx.moveTo(crownFlatLeft, foreheadY);
  ctx.bezierCurveTo(crownFlatLeft + hw * 0.32, HEAD_CROWN_Y - 0.55, crownFlatRight - hw * 0.28, HEAD_CROWN_Y - 0.45, crownFlatRight, foreheadY + 0.25);
  ctx.bezierCurveTo(rightX + 0.35, HEAD_CROWN_Y + 4.8, rightX + 0.55, HEAD_BROW_Y + 2.2, rightX * (isBack ? 0.96 : 1.03), cheekY);
  ctx.bezierCurveTo(rightX * (isBack ? 0.9 : 0.91) * cheekPinch, hollowY, chinCenterX + chinHalfW + (rightX - chinCenterX - chinHalfW) * 0.42, jawCornerY - 1.2, chinCenterX + chinHalfW, jawCornerY);
  ctx.bezierCurveTo(chinCenterX + chinHalfW * 0.78, chinY + 0.25, chinCenterX - chinHalfW * 0.68, chinY + 0.35, chinCenterX - chinHalfW, jawCornerY + 0.1);
  ctx.bezierCurveTo(chinCenterX - chinHalfW - (-leftX + chinCenterX - chinHalfW) * 0.38, jawCornerY - 1.8, leftX * (isBack ? 0.9 : 0.88) * cheekPinch, hollowY + 0.4, leftX * (isBack ? 0.96 : 0.97), cheekY + 0.4);
  ctx.bezierCurveTo(leftX - 0.45, HEAD_BROW_Y + 1.8, leftX - 0.25, HEAD_CROWN_Y + 4.6, crownFlatLeft, foreheadY);
  ctx.closePath();
}

function traceHairCapPath(
  ctx: CanvasRenderingContext2D,
  hw: number,
  yaw: number,
  isBack: boolean
): void {
  const capOverhang = hw * 1.10;
  const profileBias = isBack ? 0 : (1 - yaw) * 1.05;
  const rightX = capOverhang + profileBias * 0.6;
  const leftX = -capOverhang + profileBias * 0.2;

  const crownY = HEAD_CROWN_Y - 1.4;
  const fringeCenterY = isBack ? HEAD_BROW_Y + 8.6 : HEAD_BROW_Y - 1.45;
  const templeDropY = isBack ? HEAD_BROW_Y + 6.4 : HEAD_BROW_Y + 1.9;

  ctx.beginPath();
  ctx.moveTo(leftX * 0.98, templeDropY - 1.2);
  ctx.bezierCurveTo(leftX * 1.08, HEAD_CROWN_Y + 2.6, leftX * 0.56, crownY, profileBias * 0.15, crownY - 0.15);
  ctx.bezierCurveTo(rightX * 0.62, crownY + 0.05, rightX * 1.08, HEAD_CROWN_Y + 2.8, rightX * 0.98, templeDropY - 0.8);

  if (isBack) {
    ctx.bezierCurveTo(rightX * 0.92, fringeCenterY - 0.6, rightX * 0.58, fringeCenterY + 0.3, 0, fringeCenterY + 0.25);
    ctx.bezierCurveTo(leftX * 0.58, fringeCenterY + 0.3, leftX * 0.92, fringeCenterY - 0.6, leftX * 0.98, templeDropY - 1.2);
  } else {
    const fringeDipX = profileBias * 0.85;
    ctx.bezierCurveTo(rightX * 0.86, templeDropY + 0.7, fringeDipX + hw * 0.48, fringeCenterY + 0.85, fringeDipX, fringeCenterY);
    ctx.bezierCurveTo(fringeDipX - hw * 0.48, fringeCenterY - 0.2, leftX * 0.82, templeDropY + 1.35, leftX * 0.98, templeDropY - 1.2);
  }
  ctx.closePath();
}

export function drawScp097ChinShadow(
  ctx: CanvasRenderingContext2D,
  headX: number,
  headY: number,
  jawOpen: number
): void {
  const j = clamp01(jawOpen);
  const shadowX = headX + 0.5;
  const shadowY = headY + HEAD_CHIN_BASE_Y + j * MAX_JAW_DROP + 3.0;
  const rx = 6.0 + j * 1.2;
  const ry = 2.8 + j * 1.4;

  ctx.save();
  ctx.translate(shadowX, shadowY);
  ctx.scale(1, ry / rx);

  const grad = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
  grad.addColorStop(0, `rgba(26, 24, 28, ${(0.34 - j * 0.05).toFixed(3)})`);
  grad.addColorStop(0.55, `rgba(32, 30, 34, ${(0.16 - j * 0.03).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(32, 30, 34, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEyeAndHollow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scaleX: number,
  eyeSquint: number,
  isFar: boolean
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scaleX, 1);

  const hollowGrad = ctx.createRadialGradient(0, -0.35, 0.2, 0, -0.1, 2.5);
  hollowGrad.addColorStop(0, 'rgba(84, 78, 78, 0.48)');
  hollowGrad.addColorStop(0.6, 'rgba(110, 104, 102, 0.20)');
  hollowGrad.addColorStop(1, 'rgba(110, 104, 102, 0)');
  ctx.fillStyle = hollowGrad;
  ctx.beginPath();
  ctx.ellipse(0, -0.2, 2.5, 1.45, isFar ? 0.12 : -0.1, 0, Math.PI * 2);
  ctx.fill();

  const aperture = lerp(0.56, 0.12, eyeSquint);
  const slitW = 1.55;

  ctx.fillStyle = eyeSquint > 0.78 ? '#221c1f' : '#3a3436';
  ctx.beginPath();
  ctx.moveTo(-slitW, 0.05);
  ctx.quadraticCurveTo(0, -aperture, slitW, 0.02);
  ctx.quadraticCurveTo(0, aperture * 0.72, -slitW, 0.05);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#121013';
  ctx.beginPath();
  ctx.ellipse(0.08, 0.02, 0.42, Math.max(0.1, aperture * 0.65), 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#262023';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(-slitW - 0.15, 0.08);
  ctx.quadraticCurveTo(0, -aperture - 0.22, slitW + 0.15, 0.04);
  ctx.stroke();

  ctx.restore();
}

function drawHingedMouth(
  ctx: CanvasRenderingContext2D,
  hw: number,
  yaw: number,
  faceShiftX: number,
  jawOpen: number,
  drop: number
): void {
  const mouthCenterX = faceShiftX + (1 - yaw) * 0.95;
  const mouthTopY = HEAD_BROW_Y + 13.0;
  const mouthHalfW = lerp(hw * 0.36, hw * 0.45, yaw);
  const mouthLeftX = mouthCenterX - mouthHalfW * (0.85 + 0.15 * yaw);
  const mouthRightX = mouthCenterX + mouthHalfW;

  const openH = Math.pow(jawOpen, 0.82) * 8.2 + jawOpen * 0.9;
  const mouthBottomY = mouthTopY + openH;

  if (jawOpen <= 0.025) {
    ctx.strokeStyle = '#9e9592';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(mouthLeftX, mouthTopY + 0.35);
    ctx.quadraticCurveTo(mouthCenterX, mouthTopY - 0.1, mouthRightX, mouthTopY + 0.4);
    ctx.stroke();

    ctx.strokeStyle = '#241c1f';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(mouthLeftX + 0.3, mouthTopY + 0.25);
    ctx.quadraticCurveTo(mouthCenterX, mouthTopY - 0.05, mouthRightX - 0.3, mouthTopY + 0.3);
    ctx.stroke();
    return;
  }

  const traceMouthPath = (pad: number): void => {
    const lX = mouthLeftX - pad;
    const rX = mouthRightX + pad;
    const tY = mouthTopY - pad * 0.85;
    const bY = mouthBottomY + pad * 0.95;
    ctx.beginPath();
    ctx.moveTo(lX, tY + openH * 0.28 + 0.25);
    ctx.bezierCurveTo(lX + (rX - lX) * 0.28, tY - 0.45, rX - (rX - lX) * 0.28, tY - 0.4, rX, tY + openH * 0.24 + 0.25);
    ctx.bezierCurveTo(rX + 0.2, bY - openH * 0.14, rX - (rX - lX) * 0.25, bY + 0.55, mouthCenterX, bY + 0.4);
    ctx.bezierCurveTo(lX + (rX - lX) * 0.25, bY + 0.55, lX - 0.2, bY - openH * 0.14, lX, tY + openH * 0.28 + 0.25);
    ctx.closePath();
  };

  traceMouthPath(0.65);
  ctx.fillStyle = '#9e9592';
  ctx.fill();

  traceMouthPath(0);
  ctx.fillStyle = '#241c1f';
  ctx.fill();

  ctx.save();
  traceMouthPath(0);
  ctx.clip();

  const upperTeethH = Math.min(1.15, 0.55 + jawOpen * 0.65);
  ctx.fillStyle = '#e4e0d8';
  ctx.beginPath();
  ctx.moveTo(mouthLeftX + 0.45, mouthTopY - 0.25);
  ctx.lineTo(mouthRightX - 0.45, mouthTopY - 0.2);
  ctx.lineTo(mouthRightX - 0.7, mouthTopY + upperTeethH);
  ctx.quadraticCurveTo(mouthCenterX, mouthTopY + upperTeethH + 0.22, mouthLeftX + 0.7, mouthTopY + upperTeethH);
  ctx.closePath();
  ctx.fill();

  if (jawOpen > 0.12) {
    ctx.strokeStyle = 'rgba(84, 72, 68, 0.45)';
    ctx.lineWidth = 0.35;
    for (let i = -2; i <= 2; i++) {
      const tx = mouthCenterX + i * (mouthHalfW * 0.32);
      ctx.beginPath();
      ctx.moveTo(tx, mouthTopY - 0.15);
      ctx.lineTo(tx, mouthTopY + upperTeethH);
      ctx.stroke();
    }
  }

  if (jawOpen > 0.24) {
    const lowerTeethH = Math.min(1.0, (jawOpen - 0.2) * 1.1);
    ctx.fillStyle = '#d4cfc6';
    ctx.beginPath();
    ctx.moveTo(mouthLeftX + 0.85, mouthBottomY + 0.3);
    ctx.lineTo(mouthRightX - 0.85, mouthBottomY + 0.3);
    ctx.lineTo(mouthRightX - 1.05, mouthBottomY - lowerTeethH);
    ctx.quadraticCurveTo(mouthCenterX, mouthBottomY - lowerTeethH - 0.15, mouthLeftX + 1.05, mouthBottomY - lowerTeethH);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();

  if (jawOpen > 0.14) {
    const tVis = clamp01((jawOpen - 0.14) / 0.65);
    const tongueProtrude = tVis * (0.85 + jawOpen * 1.25);
    const tongueW = lerp(mouthHalfW * 0.56, mouthHalfW * 0.68, tVis);
    const tongueBaseY = mouthBottomY - Math.min(openH * 0.48, 2.9);
    const tongueTipY = mouthBottomY + tongueProtrude * 0.62 - 0.2;
    const tongueCX = mouthCenterX + (1 - yaw) * 0.45;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tongueCX - tongueW * 0.85, tongueBaseY);
    ctx.bezierCurveTo(tongueCX - tongueW, tongueTipY - 0.35, tongueCX - tongueW * 0.42, tongueTipY + 0.6, tongueCX + 0.1, tongueTipY + 0.52);
    ctx.bezierCurveTo(tongueCX + tongueW * 0.52, tongueTipY + 0.58, tongueCX + tongueW, tongueTipY - 0.3, tongueCX + tongueW * 0.85, tongueBaseY);
    ctx.closePath();
    ctx.fillStyle = '#7c5f58';
    ctx.fill();

    ctx.strokeStyle = '#a6857d';
    ctx.lineWidth = 0.62;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tongueCX - tongueW * 0.48, tongueBaseY + 0.45);
    ctx.quadraticCurveTo(tongueCX - tongueW * 0.2, tongueTipY - 0.2, tongueCX + tongueW * 0.28, tongueTipY + 0.02);
    ctx.stroke();

    ctx.strokeStyle = '#4d3834';
    ctx.lineWidth = 0.48;
    ctx.beginPath();
    ctx.moveTo(tongueCX - 0.05, tongueBaseY + 0.15);
    ctx.quadraticCurveTo(tongueCX + 0.05, (tongueBaseY + tongueTipY) * 0.5, tongueCX + 0.08, tongueTipY + 0.1);
    ctx.stroke();
    ctx.restore();
  }

  if (jawOpen > 0.35) {
    const creaseAlpha = (jawOpen - 0.35) * 0.45;
    ctx.strokeStyle = `rgba(68, 60, 60, ${creaseAlpha.toFixed(3)})`;
    ctx.lineWidth = 0.48;
    ctx.beginPath();
    ctx.moveTo(mouthLeftX - 0.9, mouthTopY + openH * 0.25);
    ctx.quadraticCurveTo(mouthLeftX - 1.5, mouthTopY + openH * 0.55, mouthLeftX - 0.6, mouthBottomY + drop * 0.06);
    ctx.stroke();
  }
}

export function drawScp097Head(
  ctx: CanvasRenderingContext2D,
  headX: number,
  headY: number,
  params: Scp097PoseParams
): void {
  const yaw = clamp01(params.yaw);
  const jawOpen = clamp01(params.jawOpen);
  const eyeSquint = clamp01(params.eyeSquint);
  const isBack = Boolean(params.backView);
  const hw = getHeadHalfWidth(isBack ? 1.0 : yaw);
  const drop = jawOpen * MAX_JAW_DROP;
  const faceShiftX = (1 - yaw) * hw * 0.54;

  ctx.save();
  ctx.translate(headX, headY);
  ctx.rotate(params.headTilt);

  traceSkullPath(ctx, hw, isBack ? 1.0 : yaw, jawOpen, isBack);

  const skinGrad = isBack
    ? ctx.createLinearGradient(-hw, HEAD_BROW_Y, hw, HEAD_CHIN_BASE_Y + drop)
    : ctx.createLinearGradient(hw * 1.05, HEAD_CROWN_Y + 4, -hw * 0.95, HEAD_CHIN_BASE_Y + drop);

  const headPal = getActivePalette(false);
  if (isBack) {
    skinGrad.addColorStop(0, headPal.mid);
    skinGrad.addColorStop(0.5, headPal.base);
    skinGrad.addColorStop(1, headPal.shadow);
  } else {
    skinGrad.addColorStop(0, headPal.highlight);
    skinGrad.addColorStop(0.42, headPal.base);
    skinGrad.addColorStop(0.78, headPal.mid);
    skinGrad.addColorStop(1, headPal.shadow);
  }

  ctx.fillStyle = skinGrad;
  ctx.fill();

  ctx.save();
  traceSkullPath(ctx, hw, isBack ? 1.0 : yaw, jawOpen, isBack);
  ctx.clip();

  if (isBack) {
    const napeShadow = ctx.createLinearGradient(0, HEAD_BROW_Y + 6, 0, HEAD_CHIN_BASE_Y + drop);
    napeShadow.addColorStop(0, 'rgba(30, 28, 32, 0.30)');
    napeShadow.addColorStop(0.5, 'rgba(40, 38, 42, 0.08)');
    napeShadow.addColorStop(1, 'rgba(40, 38, 42, 0.24)');
    ctx.fillStyle = napeShadow;
    ctx.fillRect(-hw - 4, HEAD_BROW_Y + 4, hw * 2 + 8, 30 + drop);
  } else {
    const fringeShadow = ctx.createLinearGradient(0, HEAD_BROW_Y - 2, 0, HEAD_BROW_Y + 3.0);
    fringeShadow.addColorStop(0, 'rgba(20, 18, 22, 0.34)');
    fringeShadow.addColorStop(1, 'rgba(20, 18, 22, 0)');
    ctx.fillStyle = fringeShadow;
    ctx.fillRect(-hw - 4, HEAD_BROW_Y - 3, hw * 2 + 8, 6.2);

    const hollowAlpha = 0.20 + jawOpen * 0.12;
    const cheekHollowY = HEAD_BROW_Y + 12.2 + drop * 0.25;
    const leftHollowX = faceShiftX - lerp(hw * 0.54, hw * 0.62, yaw);
    ctx.fillStyle = `rgba(98, 96, 98, ${hollowAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(leftHollowX - 1.5, cheekHollowY - 3.4);
    ctx.bezierCurveTo(leftHollowX + 1.3, cheekHollowY - 1.5, leftHollowX + 1.6, cheekHollowY + 2.5, leftHollowX - 0.6, cheekHollowY + 4.8);
    ctx.bezierCurveTo(leftHollowX - 2.3, cheekHollowY + 2.2, leftHollowX - 2.4, cheekHollowY - 1.2, leftHollowX - 1.5, cheekHollowY - 3.4);
    ctx.fill();

    if (yaw > 0.18) {
      const rightHollowX = faceShiftX + lerp(hw * 0.35, hw * 0.62, yaw);
      const leadAlpha = hollowAlpha * clamp01((yaw - 0.15) / 0.65) * 0.65;
      ctx.fillStyle = `rgba(104, 102, 104, ${leadAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(rightHollowX + 1.3, cheekHollowY - 3.0);
      ctx.bezierCurveTo(rightHollowX - 1.1, cheekHollowY - 1.3, rightHollowX - 1.4, cheekHollowY + 2.3, rightHollowX + 0.5, cheekHollowY + 4.4);
      ctx.bezierCurveTo(rightHollowX + 2.0, cheekHollowY + 2.0, rightHollowX + 2.1, cheekHollowY - 1.1, rightHollowX + 1.3, cheekHollowY - 3.0);
      ctx.fill();
    }

    const chinShade = ctx.createLinearGradient(0, HEAD_CHIN_BASE_Y + drop - 4.2, 0, HEAD_CHIN_BASE_Y + drop + 1);
    chinShade.addColorStop(0, 'rgba(90, 88, 92, 0)');
    chinShade.addColorStop(1, 'rgba(64, 62, 66, 0.28)');
    ctx.fillStyle = chinShade;
    ctx.fillRect(-hw - 4, HEAD_CHIN_BASE_Y + drop - 4.2, hw * 2 + 8, 5.6);

    const eyeY = HEAD_BROW_Y + 1.95;
    const eyeSpacing = lerp(2.15, hw * 0.44, yaw);
    const nearEyeX = faceShiftX + lerp(1.05, eyeSpacing, yaw);
    const farEyeX = faceShiftX - lerp(2.05, eyeSpacing, yaw);
    drawEyeAndHollow(ctx, nearEyeX, eyeY, 1.0, eyeSquint, false);
    if (yaw > 0.12) {
      const farScaleX = lerp(0.45, 1.0, Math.pow(yaw, 0.68));
      const farAlpha = clamp01((yaw - 0.12) / 0.18);
      ctx.save();
      ctx.globalAlpha *= farAlpha;
      drawEyeAndHollow(ctx, farEyeX, eyeY, farScaleX, eyeSquint, true);
      ctx.restore();
    }

    const noseX = faceShiftX + (1 - yaw) * 1.15;
    const noseTopY = HEAD_BROW_Y + 3.0;
    const noseBaseY = HEAD_BROW_Y + 9.0 + drop * 0.06;
    ctx.strokeStyle = 'rgba(252, 252, 250, 0.65)';
    ctx.lineWidth = 0.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(noseX - 0.15, noseTopY);
    ctx.quadraticCurveTo(noseX + (1 - yaw) * 0.55, (noseTopY + noseBaseY) * 0.5, noseX + (1 - yaw) * 0.75, noseBaseY - 0.9);
    ctx.stroke();

    ctx.fillStyle = 'rgba(72, 70, 72, 0.45)';
    ctx.beginPath();
    ctx.moveTo(noseX - 1.3 * (0.55 + 0.45 * yaw), noseBaseY - 0.25);
    ctx.quadraticCurveTo(noseX + (1 - yaw) * 0.35, noseBaseY + 1.05, noseX + 1.4 * (0.65 + 0.35 * yaw), noseBaseY - 0.15);
    ctx.quadraticCurveTo(noseX + (1 - yaw) * 0.25, noseBaseY + 0.25, noseX - 1.3 * (0.55 + 0.45 * yaw), noseBaseY - 0.25);
    ctx.fill();

    ctx.fillStyle = '#2b2426';
    ctx.beginPath();
    ctx.ellipse(noseX + 0.72, noseBaseY - 0.05, 0.44, 0.26, -0.35, 0, Math.PI * 2);
    ctx.fill();
    if (yaw > 0.18) {
      ctx.save();
      ctx.globalAlpha *= clamp01((yaw - 0.18) / 0.28);
      ctx.beginPath();
      ctx.ellipse(noseX - 0.76, noseBaseY - 0.05, 0.36 * (0.6 + 0.4 * yaw), 0.24, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawHingedMouth(ctx, hw, yaw, faceShiftX, jawOpen, drop);
  }

  ctx.restore();

  traceSkullPath(ctx, hw, isBack ? 1.0 : yaw, jawOpen, isBack);
  ctx.strokeStyle = PALETTE_NEAR.ink;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  traceHairCapPath(ctx, hw, isBack ? 1.0 : yaw, isBack);
  ctx.fillStyle = '#141417';
  ctx.fill();

  ctx.save();
  traceHairCapPath(ctx, hw, isBack ? 1.0 : yaw, isBack);
  ctx.clip();

  ctx.strokeStyle = '#2f3038';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (isBack) {
    ctx.moveTo(-hw * 0.96, HEAD_CROWN_Y + 4.8);
    ctx.bezierCurveTo(-hw * 0.58, HEAD_CROWN_Y - 1.1, hw * 0.58, HEAD_CROWN_Y - 1.1, hw * 0.96, HEAD_CROWN_Y + 4.8);
  } else {
    const rimBias = (1 - yaw) * 0.8;
    ctx.moveTo(-hw * 0.92, HEAD_CROWN_Y + 5.2);
    ctx.bezierCurveTo(-hw * 0.45, HEAD_CROWN_Y - 1.05, hw * 0.62 + rimBias, HEAD_CROWN_Y - 0.85, hw * 1.02 + rimBias, HEAD_CROWN_Y + 5.0);
  }
  ctx.stroke();

  if (!isBack) {
    const streakStartX = lerp(-0.5, -1.5, yaw) + (1 - yaw) * 1.0;
    const streakStartY = HEAD_CROWN_Y - 0.4;
    const streakEndX = streakStartX + lerp(3.3, 2.4, yaw);
    const streakEndY = HEAD_BROW_Y - 1.2;

    ctx.fillStyle = '#ececf0';
    ctx.beginPath();
    ctx.moveTo(streakStartX, streakStartY);
    ctx.bezierCurveTo(streakStartX + 1.5, streakStartY + 1.8, streakEndX - 0.5, streakEndY - 3.6, streakEndX + 0.55, streakEndY);
    ctx.bezierCurveTo(streakEndX - 0.95, streakEndY - 0.15, streakStartX + 0.45, streakStartY + 3.1, streakStartX - 0.8, streakStartY + 0.65);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();

  traceHairCapPath(ctx, hw, isBack ? 1.0 : yaw, isBack);
  ctx.strokeStyle = '#0e0e11';
  ctx.lineWidth = 0.72;
  ctx.stroke();

  ctx.restore();
}

function renderScp097SkeletonLayers(
  ctx: CanvasRenderingContext2D,
  s: Scp097Skeleton,
  params: Scp097PoseParams,
  opts?: {
    torsoPitch?: number;
    ankleNearPitch?: number;
    ankleFarPitch?: number;
    shadowCenterX?: number;
    shadowRadiusX?: number;
    shadowAlpha?: number;
    shadowY?: number;
  }
): void {
  const backView = Boolean(params.backView);
  const isOrtho = backView || params.yaw > 0.72;
  const guard = clamp01(params.guardBlend ?? 0);

  // 1. Grounded contact shadow
  ctx.save();
  ctx.fillStyle = `rgba(15, 12, 18, ${(opts?.shadowAlpha ?? 0.40).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(opts?.shadowCenterX ?? (isOrtho ? 0 : 2.5), (opts?.shadowY ?? 0) + 0.8, opts?.shadowRadiusX ?? 20, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Far Arm (unless guard raises it in front of face)
  const farDim = !isOrtho;
  if (guard < 0.5) {
    drawScp097LimbHull(ctx, s.shoulderFar, s.elbowFar, {
      startRadius: 3.1, midRadius: 2.1, endRadius: 2.5,
      startKnob: 0.9, endKnob: 0.6, backConcavity: 0.38, far: farDim, drawElbowNotch: true,
    });
    drawScp097LimbHull(ctx, s.elbowFar, s.wristFar, {
      startRadius: 2.3, midRadius: 1.9, endRadius: 1.6,
      startKnob: 0.4, endKnob: 0.3, backConcavity: 0.24, far: farDim,
    });
    drawScp097Hand(ctx, s.wristFar, s.handAngleFar, params.fingerSpread, {
      far: farDim, flipThumb: isOrtho,
    });
  }

  // 3. Far Leg & Foot
  drawScp097LimbHull(ctx, s.hipFar, s.kneeFar, {
    startRadius: 3.3, midRadius: 2.3, endRadius: 2.9,
    startKnob: 0.7, endKnob: 0.8, frontBias: 0.48, backConcavity: 0.42, far: farDim, drawPatella: true,
  });
  drawScp097LimbHull(ctx, s.kneeFar, s.ankleFar, {
    startRadius: 2.8, midRadius: 2.0, endRadius: 1.7,
    startKnob: 0.5, endKnob: 0.3, frontBias: 0.30, backConcavity: 0.50, far: farDim,
  });
  drawScp097Foot(ctx, s.ankleFar, {
    far: farDim, backView, yaw: params.yaw, splayDir: -1, anklePitch: opts?.ankleFarPitch,
  });

  // 4 & 5. Hunched Spine, Barrel Ribcage, Pinched Waist & Flared Pelvis
  drawScp097TorsoAndPelvis(ctx, s, params, opts?.torsoPitch);

  // 6. Near Leg & Foot
  drawScp097LimbHull(ctx, s.hipNear, s.kneeNear, {
    startRadius: 3.4, midRadius: 2.4, endRadius: 3.0,
    startKnob: 0.7, endKnob: 0.82, frontBias: 0.52, backConcavity: 0.42, far: false, drawPatella: true,
  });
  drawScp097LimbHull(ctx, s.kneeNear, s.ankleNear, {
    startRadius: 2.9, midRadius: 2.1, endRadius: 1.75,
    startKnob: 0.5, endKnob: 0.3, frontBias: 0.34, backConcavity: 0.52, far: false,
  });
  drawScp097Foot(ctx, s.ankleNear, {
    far: false, backView, yaw: params.yaw, splayDir: 1, anklePitch: opts?.ankleNearPitch,
  });

  // 7. Chin-cast shadow on upper sternum (upright/hunched poses)
  if (!backView && Math.abs(opts?.torsoPitch ?? 0) < 0.95) {
    drawScp097ChinShadow(ctx, s.headAnchor.headX, s.headAnchor.headY, params.jawOpen);
  }

  // 8. Near Arm
  const drawNearArm = (): void => {
    drawScp097LimbHull(ctx, s.shoulderNear, s.elbowNear, {
      startRadius: 3.2, midRadius: 2.2, endRadius: 2.6,
      startKnob: 0.92, endKnob: 0.62, backConcavity: 0.38, far: false, drawElbowNotch: true,
    });
    drawScp097LimbHull(ctx, s.elbowNear, s.wristNear, {
      startRadius: 2.4, midRadius: 1.95, endRadius: 1.65,
      startKnob: 0.4, endKnob: 0.3, backConcavity: 0.24, far: false,
    });
    drawScp097Hand(ctx, s.wristNear, s.handAngleNear, params.fingerSpread, {
      far: false, flipThumb: false,
    });
  };

  if (guard < 0.5) {
    drawNearArm();
  }

  // 9 & 10. Elongated Head + Bowl-Cut Hair Cap + Face
  drawScp097Head(ctx, s.headAnchor.headX, s.headAnchor.headY, params);

  if (guard >= 0.5) {
    drawScp097LimbHull(ctx, s.shoulderFar, s.elbowFar, {
      startRadius: 3.1, midRadius: 2.1, endRadius: 2.5,
      startKnob: 0.9, endKnob: 0.6, far: true, drawElbowNotch: true,
    });
    drawScp097LimbHull(ctx, s.elbowFar, s.wristFar, {
      startRadius: 2.3, midRadius: 1.9, endRadius: 1.6,
      startKnob: 0.4, endKnob: 0.3, far: true,
    });
    drawScp097Hand(ctx, s.wristFar, s.handAngleFar, params.fingerSpread, { far: true });
    drawNearArm();
  }
}

export function drawScp097Model(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  params: Scp097PoseParams,
  scale = 1
): Scp097Skeleton {
  const s = computeScp097Skeleton(params);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * scale, scale);
  renderScp097SkeletonLayers(ctx, s, params);
  ctx.restore();
  return s;
}

/**
 * Animated Step 1B renderer: solves exact FK bone chain from Scp097AnimPose,
 * applies squash/stretch strictly on the visual rig around ground anchor (0, 0),
 * and renders rotated spine torso + anklePitch feet cleanly across all 15 states.
 */
export function drawScp097AnimPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  pose: Scp097AnimPose,
  scale = 1,
  groundOffsetY = 0,
  flashMode: Scp097FlashMode = 'none'
): Scp097Skeleton {
  const s = solveScp097FK(pose);
  const poseParams: Scp097PoseParams = {
    yaw: pose.yaw,
    backView: false,
    neckHunch: pose.neckHunch,
    headTilt: pose.torsoPitch + pose.headTilt,
    jawOpen: pose.jawOpen,
    eyeSquint: pose.eyeSquint,
    ribBreath: pose.ribBreath,
    fingerSpread: pose.fingerSpread,
    guardBlend: pose.guardLayerFront,
  };

  // Contact shadow adapts to body posture (wider on knockdown, lighter when airborne)
  const lowestFoot = Math.max(s.ankleNear.y, s.ankleFar.y);
  const airGap = Math.max(0, -6.5 - lowestFoot) + Math.max(0, groundOffsetY);
  const isFlat = Math.abs(pose.torsoPitch) > 1.0;
  const shadowRadiusX = isFlat ? 36 : clamp(22 - airGap * 0.25, 12, 26);
  const shadowAlpha = isFlat ? 0.44 : clamp(0.40 - airGap * 0.008, 0.16, 0.42);
  const shadowCenterX = isFlat
    ? (s.pelvisCenter.x + s.headAnchor.headX) * 0.5
    : (s.pelvisCenter.x + (s.ankleNear.x + s.ankleFar.x) * 0.5) * 0.5;

  const prevFlash = activeFlashMode;
  activeFlashMode = flashMode;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * scale, scale);
  ctx.scale(pose.squashX, pose.squashY);
  try {
    renderScp097SkeletonLayers(ctx, s, poseParams, {
      torsoPitch: pose.torsoPitch,
      ankleNearPitch: pose.ankleNearPitch,
      ankleFarPitch: pose.ankleFarPitch,
      shadowCenterX,
      shadowRadiusX,
      shadowAlpha,
      shadowY: Math.max(0, groundOffsetY) / Math.max(0.1, pose.squashY),
    });
  } finally {
    activeFlashMode = prevFlash;
    ctx.restore();
  }
  return s;
}
