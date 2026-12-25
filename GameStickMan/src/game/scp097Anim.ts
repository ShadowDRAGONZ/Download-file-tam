// scp097Anim.ts — Core Non-Skill Animation, Blending & FK Solver for SCP-097 (Step 1B)
// Ground origin (0, 0), -y = UP, +x = facing right, standing height H ≈ 122px.
// Bone lengths: upperArm = 28, forearm = 29, thigh = 26, shin = 24.5, ankleRestY = -6.

import type { Scp097Skeleton, Vec2 } from './scp097Model';

export type Scp097AnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump_squat'
  | 'jump_rise'
  | 'jump_apex'
  | 'jump_fall'
  | 'jump_land'
  | 'dash'
  | 'backstep'
  | 'guard'
  | 'guard_break'
  | 'hitstun'
  | 'knockdown'
  | 'getup';

export interface Scp097AnimPose {
  pelvisX: number;
  pelvisY: number;
  torsoPitch: number;       // rad: 0 = upright (-y), + = forward hunch lean (+x), - = lean back (-x)
  yaw: number;              // 0 = pure side, 0.35 = 3/4 gameplay, 1.0 = front
  neckHunch: number;        // 0..1
  headTilt: number;         // rad
  jawOpen: number;          // 0..1
  eyeSquint: number;        // 0..1
  ribBreath: number;        // -1..+1
  fingerSpread: number;     // 0..1
  squashX: number;          // visual rig only, rest 1.0
  squashY: number;          // visual rig only, rest 1.0
  guardLayerFront: number;  // 0..1 (>= 0.5 draws forearms in front of face)
  stridePhase: number;      // radians [0..TAU), preserved across walk <-> run
  // Parent-relative FK angles (radians, 0 = straight down +Y, + = forward +X, - = backward -X)
  shoulderNear: number;
  elbowNearFlex: number;    // [10°..152°] bends forearm FORWARD (+X relative to upper arm)
  wristNearBend: number;    // [-50°..+50°]
  shoulderFar: number;
  elbowFarFlex: number;
  wristFarBend: number;
  hipNear: number;
  kneeNearFlex: number;     // [12°..135°] bends shin BACKWARD relative to thigh (knee always points forward +X!)
  ankleNearPitch: number;
  hipFar: number;
  kneeFarFlex: number;
  ankleFarPitch: number;
}

export const SCP097_BONES = {
  upperArm: 28,
  forearm: 29,
  thigh: 26,
  shin: 24.5,
  pelvisToWaist: 11,
  waistToRibCenter: 17,
  ribHalfHeight: 10,
  floorClampY: -1.5,
} as const;

const ELBOW_MIN = (10 * Math.PI) / 180; // 0.1745 rad
const ELBOW_MAX = (152 * Math.PI) / 180; // 2.6529 rad
const KNEE_MIN = (12 * Math.PI) / 180;  // 0.2094 rad
const KNEE_MAX = (135 * Math.PI) / 180; // 2.3562 rad
const WRIST_MAX = (50 * Math.PI) / 180; // 0.8727 rad
const TAU = Math.PI * 2;

export const SCP097_CYCLE_DURATIONS = {
  idle: 2.0,
  walk: 0.8,
  run: 0.47,
} as const;

const STATE_HALF_LIFE: Record<Scp097AnimState, number> = {
  idle: 0.095,
  walk: 0.085,
  run: 0.075,
  jump_squat: 0.05,
  jump_rise: 0.055,
  jump_apex: 0.08,
  jump_fall: 0.085,
  jump_land: 0.055,
  dash: 0.055,
  backstep: 0.055,
  guard: 0.055,
  guard_break: 0.06,
  hitstun: 0.05,
  knockdown: 0.075,
  getup: 0.09,
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function wrapAngle(rad: number): number {
  let a = rad % TAU;
  if (a > Math.PI) a -= TAU;
  if (a < -Math.PI) a += TAU;
  return a;
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * t;
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  const inv = 1 - c;
  return 1 - inv * inv * inv;
}

function clampPose(p: Scp097AnimPose): Scp097AnimPose {
  p.elbowNearFlex = clamp(p.elbowNearFlex, ELBOW_MIN, ELBOW_MAX);
  p.elbowFarFlex = clamp(p.elbowFarFlex, ELBOW_MIN, ELBOW_MAX);
  p.kneeNearFlex = clamp(p.kneeNearFlex, KNEE_MIN, KNEE_MAX);
  p.kneeFarFlex = clamp(p.kneeFarFlex, KNEE_MIN, KNEE_MAX);
  p.wristNearBend = clamp(p.wristNearBend, -WRIST_MAX, WRIST_MAX);
  p.wristFarBend = clamp(p.wristFarBend, -WRIST_MAX, WRIST_MAX);
  p.yaw = clamp(p.yaw, 0, 1);
  p.neckHunch = clamp(p.neckHunch, 0, 1);
  p.jawOpen = clamp(p.jawOpen, 0, 1);
  p.eyeSquint = clamp(p.eyeSquint, 0, 1);
  p.ribBreath = clamp(p.ribBreath, -1, 1);
  p.fingerSpread = clamp(p.fingerSpread, 0, 1);
  p.guardLayerFront = clamp(p.guardLayerFront, 0, 1);
  p.squashX = clamp(p.squashX, 0.78, 1.25);
  p.squashY = clamp(p.squashY, 0.78, 1.25);
  p.pelvisY = Math.min(p.pelvisY, -7.0);
  return p;
}

function makeBasePose(stridePhase = 0): Scp097AnimPose {
  return {
    pelvisX: 0,
    pelvisY: -55.0,
    torsoPitch: 0.14,
    yaw: 0.35,
    neckHunch: 0.62,
    headTilt: 0.04,
    jawOpen: 0.20,
    eyeSquint: 0.15,
    ribBreath: 0,
    fingerSpread: 0.62,
    squashX: 1.0,
    squashY: 1.0,
    guardLayerFront: 0,
    stridePhase,
    shoulderNear: -0.06,
    elbowNearFlex: 0.36,
    wristNearBend: 0.14,
    shoulderFar: 0.08,
    elbowFarFlex: 0.32,
    wristFarBend: 0.10,
    hipNear: 0.24,
    kneeNearFlex: 0.42,
    ankleNearPitch: 0,
    hipFar: 0.08,
    kneeFarFlex: 0.34,
    ankleFarPitch: 0,
  };
}

export function evaluateScp097TargetPose(
  state: Scp097AnimState,
  stateTime: number,
  stridePhase: number
): Scp097AnimPose {
  const p = makeBasePose(stridePhase);

  switch (state) {
    case 'idle': {
      const phase = ((stateTime % SCP097_CYCLE_DURATIONS.idle) / SCP097_CYCLE_DURATIONS.idle) * TAU;
      const breath = Math.sin(phase);
      const armLagN = Math.sin(phase - 0.65);
      const armLagF = Math.sin(phase - 1.15);
      const twitchWin = Math.sin(phase - 2.1);
      const microTwitch =
        twitchWin > 0.92 ? Math.sin(stateTime * 48) * 0.095 * ((twitchWin - 0.92) / 0.08) : 0;

      p.pelvisX = Math.sin(phase * 0.5) * 0.9;
      p.pelvisY = -54.8 + breath * 1.1;
      p.torsoPitch = 0.15 + breath * 0.04;
      p.yaw = 0.35;
      p.neckHunch = 0.62 + breath * 0.05;
      p.headTilt = 0.04 + Math.sin(phase - 0.4) * 0.035 + microTwitch;
      p.jawOpen = 0.20 + (breath * 0.5 + 0.5) * 0.12 + Math.abs(microTwitch) * 1.1;
      p.eyeSquint = 0.15 + (twitchWin > 0.9 ? 0.25 : 0);
      p.ribBreath = breath;
      p.fingerSpread = 0.58 + (breath * 0.5 + 0.5) * 0.10;

      p.shoulderNear = -0.06 + armLagN * 0.07;
      p.elbowNearFlex = 0.36 + (armLagN * 0.5 + 0.5) * 0.12;
      p.wristNearBend = 0.18 + Math.sin(phase - 1.0) * 0.08;

      p.shoulderFar = 0.08 + armLagF * 0.06;
      p.elbowFarFlex = 0.32 + (armLagF * 0.5 + 0.5) * 0.10;
      p.wristFarBend = 0.14 + Math.sin(phase - 1.4) * 0.07;

      p.hipNear = 0.26 + breath * 0.015;
      p.kneeNearFlex = 0.44 + breath * 0.03;
      p.hipFar = 0.08 + breath * 0.01;
      p.kneeFarFlex = 0.36 + breath * 0.025;
      break;
    }

    case 'walk': {
      const ph = stridePhase;
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      const bob = Math.abs(s) * -2.6 + 1.3;

      p.pelvisX = s * 2.0;
      p.pelvisY = -52.2 + bob;
      p.torsoPitch = 0.30 + Math.sin(ph * 2 - 0.5) * 0.04;
      p.yaw = 0.32;
      p.neckHunch = 0.72 + Math.sin(ph * 2 - 0.7) * 0.04;
      p.headTilt = -0.10 + c * 0.05;
      p.jawOpen = 0.24 + (Math.sin(ph * 2) * 0.5 + 0.5) * 0.09;
      p.eyeSquint = 0.22;
      p.ribBreath = Math.sin(ph * 2) * 0.35;
      p.fingerSpread = 0.52;

      const armN = -s * 0.34;
      const armF = s * 0.34;
      p.shoulderNear = -0.02 + armN;
      p.elbowNearFlex = 0.36 + Math.max(0, armN) * 0.42;
      p.wristNearBend = 0.24 - c * 0.12;

      p.shoulderFar = 0.04 + armF;
      p.elbowFarFlex = 0.32 + Math.max(0, armF) * 0.40;
      p.wristFarBend = 0.20 + c * 0.12;

      const nearLift = Math.max(0, c);
      const farLift = Math.max(0, -c);
      p.hipNear = 0.22 + s * 0.48;
      p.kneeNearFlex = 0.34 + nearLift * 0.64;
      p.ankleNearPitch = -0.14 * nearLift;

      p.hipFar = 0.22 - s * 0.48;
      p.kneeFarFlex = 0.34 + farLift * 0.64;
      p.ankleFarPitch = -0.14 * farLift;
      break;
    }

    case 'run': {
      // Predatory hunched ape-like lope/scramble
      const ph = stridePhase;
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      const doubleBob = Math.sin(ph * 2);

      p.pelvisX = s * 3.5;
      p.pelvisY = -47.8 - Math.abs(s) * 4.2 + doubleBob * 1.5;
      p.torsoPitch = 0.62 + doubleBob * 0.06;
      p.yaw = 0.28;
      p.neckHunch = 0.88;
      p.headTilt = -0.32 + c * 0.06;
      p.jawOpen = 0.54 + (doubleBob * 0.5 + 0.5) * 0.18;
      p.eyeSquint = 0.45;
      p.ribBreath = doubleBob * 0.65;
      p.fingerSpread = 0.78;
      p.squashX = 1.0 - Math.abs(s) * 0.03;
      p.squashY = 1.0 + Math.abs(s) * 0.03;

      const rowN = -s * 0.72;
      const rowF = s * 0.72;
      p.shoulderNear = 0.22 + rowN;
      p.elbowNearFlex = 0.54 + Math.max(0, rowN) * 0.55;
      p.wristNearBend = 0.20 - c * 0.18;

      p.shoulderFar = 0.20 + rowF;
      p.elbowFarFlex = 0.50 + Math.max(0, rowF) * 0.55;
      p.wristFarBend = 0.18 + c * 0.18;

      const nearLift = Math.max(0, c);
      const farLift = Math.max(0, -c);
      p.hipNear = 0.34 + s * 0.72;
      p.kneeNearFlex = 0.44 + nearLift * 0.88;
      p.ankleNearPitch = -0.22 * nearLift;

      p.hipFar = 0.34 - s * 0.72;
      p.kneeFarFlex = 0.44 + farLift * 0.88;
      p.ankleFarPitch = -0.22 * farLift;
      break;
    }

    case 'jump_squat': {
      const t = smoothstep(stateTime / 0.10);
      p.pelvisX = -2 * t;
      p.pelvisY = lerp(-54, -40, t);
      p.torsoPitch = lerp(0.18, 0.56, t);
      p.neckHunch = lerp(0.62, 0.82, t);
      p.headTilt = lerp(0.04, -0.22, t);
      p.jawOpen = lerp(0.20, 0.40, t);
      p.eyeSquint = lerp(0.15, 0.48, t);
      p.fingerSpread = 0.60;
      p.squashX = lerp(1.0, 1.10, t);
      p.squashY = lerp(1.0, 0.90, t);

      p.shoulderNear = lerp(-0.06, -0.62, t);
      p.elbowNearFlex = lerp(0.36, 0.58, t);
      p.shoulderFar = lerp(0.06, -0.48, t);
      p.elbowFarFlex = lerp(0.32, 0.52, t);

      p.hipNear = lerp(0.26, 0.84, t);
      p.kneeNearFlex = lerp(0.44, 1.44, t);
      p.hipFar = lerp(0.08, 0.74, t);
      p.kneeFarFlex = lerp(0.36, 1.34, t);
      break;
    }

    case 'jump_rise': {
      const t = easeOutCubic(stateTime / 0.16);
      p.pelvisX = 1.5;
      p.pelvisY = lerp(-46, -64, t);
      p.torsoPitch = lerp(0.46, 0.04, t);
      p.neckHunch = 0.36;
      p.headTilt = -0.14;
      p.jawOpen = 0.55;
      p.eyeSquint = 0.12;
      p.fingerSpread = 0.72;
      p.squashX = lerp(1.06, 0.92, t);
      p.squashY = lerp(0.94, 1.10, t);

      p.shoulderNear = lerp(-0.45, 0.82, t);
      p.elbowNearFlex = 0.42;
      p.wristNearBend = -0.22;
      p.shoulderFar = lerp(-0.35, 0.65, t);
      p.elbowFarFlex = 0.38;
      p.wristFarBend = -0.18;

      p.hipNear = lerp(0.72, 0.38, t);
      p.kneeNearFlex = lerp(1.32, 0.64, t);
      p.ankleNearPitch = 0.34;
      p.hipFar = lerp(0.62, -0.08, t);
      p.kneeFarFlex = lerp(1.20, 0.32, t);
      p.ankleFarPitch = 0.42;
      break;
    }

    case 'jump_apex': {
      const s = Math.sin(stateTime * 7);
      p.pelvisY = -62 + s * 1.4;
      p.torsoPitch = 0.24 + s * 0.04;
      p.neckHunch = 0.58;
      p.headTilt = 0.12;
      p.jawOpen = 0.38;
      p.fingerSpread = 0.65;

      p.shoulderNear = 0.68 + s * 0.05;
      p.elbowNearFlex = 0.44;
      p.wristNearBend = 0.32;
      p.shoulderFar = 0.48 - s * 0.05;
      p.elbowFarFlex = 0.38;
      p.wristFarBend = 0.26;

      p.hipNear = 0.52;
      p.kneeNearFlex = 0.92;
      p.ankleNearPitch = 0.24;
      p.hipFar = 0.24;
      p.kneeFarFlex = 0.72;
      p.ankleFarPitch = 0.30;
      break;
    }

    case 'jump_fall': {
      // Arms trail UP above shoulders as body drops
      const flutter = Math.sin(stateTime * 16) * 0.04;
      p.pelvisY = -58;
      p.torsoPitch = 0.32 + flutter;
      p.neckHunch = 0.64;
      p.headTilt = 0.18;
      p.jawOpen = 0.50;
      p.eyeSquint = 0.28;
      p.fingerSpread = 0.82;
      p.squashX = 0.94;
      p.squashY = 1.06;

      p.shoulderNear = 2.15 + flutter;
      p.elbowNearFlex = 0.34;
      p.wristNearBend = -0.32;
      p.shoulderFar = 1.92 - flutter;
      p.elbowFarFlex = 0.30;
      p.wristFarBend = -0.28;

      p.hipNear = 0.56;
      p.kneeNearFlex = 0.74;
      p.ankleNearPitch = -0.08;
      p.hipFar = 0.34;
      p.kneeFarFlex = 0.58;
      p.ankleFarPitch = -0.06;
      break;
    }

    case 'jump_land': {
      // Heavy flat-foot squash landing (1.13 x 0.87)
      const t = easeOutCubic(stateTime / 0.18);
      p.pelvisX = 2.0 * (1 - t);
      p.pelvisY = lerp(-39.0, -54.0, t);
      p.torsoPitch = lerp(0.54, 0.18, t);
      p.neckHunch = lerp(0.86, 0.62, t);
      p.headTilt = lerp(0.14, 0.04, t);
      p.jawOpen = lerp(0.45, 0.20, t);
      p.eyeSquint = lerp(0.55, 0.15, t);
      p.fingerSpread = lerp(0.85, 0.58, t);
      p.squashX = lerp(1.13, 1.0, t);
      p.squashY = lerp(0.87, 1.0, t);

      p.shoulderNear = lerp(0.38, -0.06, t);
      p.elbowNearFlex = lerp(0.62, 0.36, t);
      p.wristNearBend = 0.32;
      p.shoulderFar = lerp(0.24, 0.08, t);
      p.elbowFarFlex = lerp(0.54, 0.32, t);
      p.wristFarBend = 0.26;

      p.hipNear = lerp(0.86, 0.26, t);
      p.kneeNearFlex = lerp(1.48, 0.44, t);
      p.hipFar = lerp(0.74, 0.08, t);
      p.kneeFarFlex = lerp(1.38, 0.36, t);
      break;
    }

    case 'dash': {
      // Low hunched scuttle forward, arms swept streamlined behind
      const vib = Math.sin(stateTime * 28) * 0.04;
      p.pelvisX = 5;
      p.pelvisY = -44.0 + vib * 12;
      p.torsoPitch = 0.82 + vib;
      p.yaw = 0.24;
      p.neckHunch = 0.92;
      p.headTilt = -0.38;
      p.jawOpen = 0.58;
      p.eyeSquint = 0.72;
      p.fingerSpread = 0.72;
      p.squashX = 1.08;
      p.squashY = 0.92;

      p.shoulderNear = -0.96 + vib;
      p.elbowNearFlex = 0.44;
      p.wristNearBend = -0.24;
      p.shoulderFar = -0.78 - vib;
      p.elbowFarFlex = 0.38;
      p.wristFarBend = -0.20;

      p.hipNear = 0.88 + vib * 1.5;
      p.kneeNearFlex = 1.04;
      p.ankleNearPitch = -0.16;
      p.hipFar = -0.44 - vib * 1.5;
      p.kneeFarFlex = 0.62;
      p.ankleFarPitch = 0.36;
      break;
    }

    case 'backstep': {
      // Signature eerie STIFF-UPRIGHT torso hop-slide back while long arms float forward
      const fw = Math.sin(stateTime * 14) * 0.04;
      p.pelvisX = -4;
      p.pelvisY = -58.5 + Math.abs(fw) * 16;
      p.torsoPitch = -0.06 + fw * 0.3;
      p.yaw = 0.30;
      p.neckHunch = 0.24;
      p.headTilt = -0.06 + fw;
      p.jawOpen = 0.08;
      p.eyeSquint = 0.55;
      p.fingerSpread = 0.68;
      p.squashX = 0.95;
      p.squashY = 1.05;

      p.shoulderNear = 1.15 + fw;
      p.elbowNearFlex = 0.28;
      p.wristNearBend = 0.32;
      p.shoulderFar = 0.98 - fw;
      p.elbowFarFlex = 0.24;
      p.wristFarBend = 0.28;

      p.hipNear = 0.36;
      p.kneeNearFlex = 0.52;
      p.ankleNearPitch = 0.22;
      p.hipFar = 0.12;
      p.kneeFarFlex = 0.34;
      p.ankleFarPitch = 0.26;
      break;
    }

    case 'guard': {
      // Both long bony forearms crossed directly in front of the elongated face
      const tr = Math.sin(stateTime * 22) * 0.015;
      p.pelvisX = -2;
      p.pelvisY = -49.0;
      p.torsoPitch = 0.32 + tr;
      p.yaw = 0.32;
      p.neckHunch = 0.78;
      p.headTilt = 0.12;
      p.jawOpen = 0.0;
      p.eyeSquint = 0.92;
      p.ribBreath = -0.35;
      p.fingerSpread = 0.16;
      p.squashX = 1.04;
      p.squashY = 0.96;
      p.guardLayerFront = 1.0;

      p.shoulderNear = 0.88 + tr;
      p.elbowNearFlex = 2.04;
      p.wristNearBend = -0.36;
      p.shoulderFar = 1.02 - tr;
      p.elbowFarFlex = 2.16;
      p.wristFarBend = -0.42;

      p.hipNear = 0.44;
      p.kneeNearFlex = 0.76;
      p.hipFar = -0.14;
      p.kneeFarFlex = 0.58;
      break;
    }

    case 'guard_break': {
      const t = easeOutCubic(stateTime / 0.16);
      const stag = Math.sin(stateTime * 20) * 0.04 * (1 - clamp(stateTime / 0.45, 0, 1));
      p.pelvisX = -5 * t;
      p.pelvisY = -51.5 + stag * 8;
      p.torsoPitch = lerp(-0.14, -0.38, t) + stag;
      p.yaw = 0.45;
      p.neckHunch = 0.18;
      p.headTilt = -0.36 + stag;
      p.jawOpen = 0.98;
      p.eyeSquint = 0.08;
      p.ribBreath = 0.85;
      p.fingerSpread = 1.0;
      p.squashX = 0.94;
      p.squashY = 1.06;
      p.guardLayerFront = 0.0;

      p.shoulderNear = lerp(0.85, -0.92, t);
      p.elbowNearFlex = lerp(1.9, 0.42, t);
      p.wristNearBend = -0.42;
      p.shoulderFar = lerp(0.95, 1.32, t);
      p.elbowFarFlex = lerp(2.0, 0.36, t);
      p.wristFarBend = 0.38;

      p.hipNear = 0.34;
      p.kneeNearFlex = 0.66;
      p.hipFar = -0.28;
      p.kneeFarFlex = 0.46;
      break;
    }

    case 'hitstun': {
      // Chest snaps back first, oversized head lags then whips back, jaw 0.95, 5 fingers splayed
      const whip = Math.sin(clamp(stateTime / 0.14, 0, 1) * Math.PI);
      const headWhip = easeOutCubic(clamp((stateTime - 0.03) / 0.12, 0, 1));

      p.pelvisX = -4 - whip * 3.5;
      p.pelvisY = -51.0 + whip * 2.0;
      p.torsoPitch = -0.28 - whip * 0.22;
      p.yaw = 0.45;
      p.neckHunch = 0.22;
      p.headTilt = lerp(0.08, -0.42, headWhip);
      p.jawOpen = 0.95;
      p.eyeSquint = 0.58;
      p.ribBreath = 0.6;
      p.fingerSpread = 1.0;
      p.squashX = 0.95;
      p.squashY = 1.05;

      p.shoulderNear = -0.42 - whip * 0.38;
      p.elbowNearFlex = 0.58;
      p.wristNearBend = -0.38;
      p.shoulderFar = 0.62 + whip * 0.42;
      p.elbowFarFlex = 0.48;
      p.wristFarBend = 0.34;

      p.hipNear = 0.42;
      p.kneeNearFlex = 0.62;
      p.hipFar = -0.22;
      p.kneeFarFlex = 0.44;
      break;
    }

    case 'knockdown': {
      // Collapses flat onto back/ribs on floor with brief bounce, zero floor penetration
      const bounce = Math.abs(Math.sin(clamp(stateTime / 0.24, 0, 1) * Math.PI)) * (1 - clamp(stateTime / 0.28, 0, 1));
      p.pelvisX = -4;
      p.pelvisY = -11.5 - bounce * 7.5;
      p.torsoPitch = -1.42 + bounce * 0.18;
      p.yaw = 0.42;
      p.neckHunch = 0.12;
      p.headTilt = -0.12 + bounce * 0.25;
      p.jawOpen = 0.55 + bounce * 0.35;
      p.eyeSquint = 0.85;
      p.ribBreath = -0.2;
      p.fingerSpread = 0.82;
      p.squashX = 1.08;
      p.squashY = 0.92;

      // Arms splayed loosely beside/above torso along floor
      p.shoulderNear = -1.22 + bounce * 0.25;
      p.elbowNearFlex = 0.62;
      p.wristNearBend = 0.22;
      p.shoulderFar = 1.38 - bounce * 0.2;
      p.elbowFarFlex = 0.52;
      p.wristFarBend = -0.18;

      // Legs flat/slightly bent on ground
      p.hipNear = 1.32;
      p.kneeNearFlex = 0.52 + bounce * 0.3;
      p.ankleNearPitch = 0.25;
      p.hipFar = 1.18;
      p.kneeFarFlex = 0.36 + bounce * 0.2;
      p.ankleFarPitch = 0.3;
      break;
    }

    case 'getup': {
      // Unsettling hunched snap-up: knees/pelvis pull under flat feet -> torso snaps into deep hunch -> head catches up last
      const p1 = smoothstep(stateTime / 0.18);
      const p2 = smoothstep((stateTime - 0.16) / 0.20);
      const p3 = smoothstep((stateTime - 0.30) / 0.14);

      p.pelvisX = lerp(-4, 0, p2);
      p.pelvisY = lerp(-12, -36, p1) + lerp(0, -18.5, p2);
      p.torsoPitch = lerp(-1.35, 0.78, p1 * 0.45 + p2 * 0.55) + lerp(0, -0.60, p3);
      p.yaw = 0.35;
      p.neckHunch = lerp(0.15, 0.88, p2) + lerp(0, -0.26, p3);
      p.headTilt = lerp(-0.15, 0.32, p2) + lerp(0, -0.28, p3); // Head lags & snaps last
      p.jawOpen = lerp(0.50, 0.22, p3);
      p.eyeSquint = lerp(0.75, 0.15, p3);
      p.fingerSpread = lerp(0.75, 0.58, p3);

      p.shoulderNear = lerp(-0.95, 0.32, p1) + lerp(0, -0.38, p3);
      p.elbowNearFlex = lerp(0.62, 0.95, p1) + lerp(0, -0.58, p3);
      p.wristNearBend = 0.22;
      p.shoulderFar = lerp(0.95, 0.48, p1) + lerp(0, -0.40, p3);
      p.elbowFarFlex = lerp(0.55, 0.85, p1) + lerp(0, -0.52, p3);
      p.wristFarBend = 0.18;

      p.hipNear = lerp(1.25, 0.96, p1) + lerp(0, -0.70, p2);
      p.kneeNearFlex = lerp(0.55, 1.55, p1) + lerp(0, -1.10, p2);
      p.hipFar = lerp(1.12, 0.82, p1) + lerp(0, -0.74, p2);
      p.kneeFarFlex = lerp(0.42, 1.42, p1) + lerp(0, -1.06, p2);
      break;
    }
  }

  return clampPose(p);
}

interface SpringState {
  value: number;
  velocity: number;
}

function stepSpring(s: SpringState, target: number, stiffness: number, damping: number, dt: number): number {
  const force = (target - s.value) * stiffness - s.velocity * damping;
  s.velocity += force * dt;
  s.value += s.velocity * dt;
  return s.value;
}

export class Scp097AnimController {
  public state: Scp097AnimState = 'idle';
  public stateTime = 0;
  public stridePhase = 0;
  public currentPose: Scp097AnimPose;

  private headLag: SpringState = { value: 0, velocity: 0 };
  private armLagNear: SpringState = { value: 0, velocity: 0 };
  private armLagFar: SpringState = { value: 0, velocity: 0 };
  private jawLag: SpringState = { value: 0, velocity: 0 };
  private prevTorsoPitch = 0.14;

  constructor(initialState: Scp097AnimState = 'idle') {
    this.state = initialState;
    this.currentPose = evaluateScp097TargetPose(initialState, 0, 0);
    this.prevTorsoPitch = this.currentPose.torsoPitch;
  }

  public setState(next: Scp097AnimState): void {
    if (next === this.state) return;
    const preserveStride =
      (this.state === 'walk' && next === 'run') || (this.state === 'run' && next === 'walk');
    this.state = next;
    this.stateTime = 0;
    if (!preserveStride && next !== 'walk' && next !== 'run') {
      // Keep stridePhase smooth anyway so re-entering walk/run never teleports legs
      this.stridePhase = this.stridePhase % TAU;
    }
  }

  public getPose(): Scp097AnimPose {
    return { ...this.currentPose };
  }

  public update(dt: number, nextState?: Scp097AnimState): Scp097AnimPose {
    if (nextState) this.setState(nextState);
    return this.step(dt);
  }

  public step(rawDt: number): Scp097AnimPose {
    const dt = clamp(rawDt, 0.0001, 1 / 30);
    this.stateTime += dt;

    if (this.state === 'walk') {
      this.stridePhase = (this.stridePhase + (TAU / SCP097_CYCLE_DURATIONS.walk) * dt) % TAU;
    } else if (this.state === 'run') {
      this.stridePhase = (this.stridePhase + (TAU / SCP097_CYCLE_DURATIONS.run) * dt) % TAU;
    }

    const target = evaluateScp097TargetPose(this.state, this.stateTime, this.stridePhase);
    const halfLife = STATE_HALF_LIFE[this.state];
    const alpha = 1 - Math.exp((-Math.LN2 / halfLife) * dt);

    const cur = this.currentPose;
    cur.pelvisX = lerp(cur.pelvisX, target.pelvisX, alpha);
    cur.pelvisY = lerp(cur.pelvisY, target.pelvisY, alpha);
    cur.torsoPitch = lerpAngle(cur.torsoPitch, target.torsoPitch, alpha);
    cur.yaw = lerp(cur.yaw, target.yaw, alpha);
    cur.neckHunch = lerp(cur.neckHunch, target.neckHunch, alpha);
    cur.headTilt = lerpAngle(cur.headTilt, target.headTilt, alpha);
    cur.jawOpen = lerp(cur.jawOpen, target.jawOpen, alpha);
    cur.eyeSquint = lerp(cur.eyeSquint, target.eyeSquint, alpha);
    cur.ribBreath = lerp(cur.ribBreath, target.ribBreath, alpha);
    cur.fingerSpread = lerp(cur.fingerSpread, target.fingerSpread, alpha);
    cur.squashX = lerp(cur.squashX, target.squashX, alpha);
    cur.squashY = lerp(cur.squashY, target.squashY, alpha);
    cur.guardLayerFront = lerp(cur.guardLayerFront, target.guardLayerFront, alpha);
    cur.stridePhase = this.stridePhase;

    cur.shoulderNear = lerpAngle(cur.shoulderNear, target.shoulderNear, alpha);
    cur.elbowNearFlex = lerp(cur.elbowNearFlex, target.elbowNearFlex, alpha);
    cur.wristNearBend = lerp(cur.wristNearBend, target.wristNearBend, alpha);
    cur.shoulderFar = lerpAngle(cur.shoulderFar, target.shoulderFar, alpha);
    cur.elbowFarFlex = lerp(cur.elbowFarFlex, target.elbowFarFlex, alpha);
    cur.wristFarBend = lerp(cur.wristFarBend, target.wristFarBend, alpha);
    cur.hipNear = lerpAngle(cur.hipNear, target.hipNear, alpha);
    cur.kneeNearFlex = lerp(cur.kneeNearFlex, target.kneeNearFlex, alpha);
    cur.ankleNearPitch = lerpAngle(cur.ankleNearPitch, target.ankleNearPitch, alpha);
    cur.hipFar = lerpAngle(cur.hipFar, target.hipFar, alpha);
    cur.kneeFarFlex = lerp(cur.kneeFarFlex, target.kneeFarFlex, alpha);
    cur.ankleFarPitch = lerpAngle(cur.ankleFarPitch, target.ankleFarPitch, alpha);

    // Secondary spring-damper inertial lag driven by torso pitch angular velocity
    const pitchVel = clamp(wrapAngle(cur.torsoPitch - this.prevTorsoPitch) / dt, -6, 6);
    this.prevTorsoPitch = cur.torsoPitch;

    const headLagVal = clamp(stepSpring(this.headLag, -pitchVel * 0.028, 120, 16, dt), -0.22, 0.22);
    const armLagNVal = clamp(stepSpring(this.armLagNear, -pitchVel * 0.032, 95, 14, dt), -0.28, 0.28);
    const armLagFVal = clamp(stepSpring(this.armLagFar, -pitchVel * 0.026, 90, 14, dt), -0.26, 0.26);
    const jawLagVal = clamp(stepSpring(this.jawLag, Math.abs(pitchVel) * 0.02, 140, 18, dt), -0.12, 0.18);

    clampPose(cur);

    const out: Scp097AnimPose = {
      ...cur,
      headTilt: cur.headTilt + headLagVal,
      shoulderNear: cur.shoulderNear + armLagNVal,
      shoulderFar: cur.shoulderFar + armLagFVal,
      jawOpen: clamp(cur.jawOpen + jawLagVal, 0, 1),
    };
    return clampPose(out);
  }
}

/**
 * Forward Kinematics solver converting Scp097AnimPose into an exact Scp097Skeleton
 * with guaranteed bone lengths (upperArm=28, forearm=29, thigh=26, shin=24.5)
 * and floor-penetration clamping (y <= -1.5 on knockdown/land).
 */
export function solveScp097FK(pose: Scp097AnimPose): Scp097Skeleton {
  const p = clampPose({ ...pose });
  const yaw = p.yaw;
  const yawW = Math.pow(yaw, 0.72);
  const breathExpand = p.ribBreath * 1.5;

  const pelvisWidth = lerp(12.5, 20.4, yawW);
  const waistWidth = lerp(6.2, 7.6, yawW);
  const ribWidth = lerp(15.2, 25.0 + breathExpand, yawW);
  const ribHeight = 20.0 + p.ribBreath * 0.7;

  // Spine chain rotated cleanly by torsoPitch (0 = straight up -Y, + = forward +X)
  const spX = Math.sin(p.torsoPitch);
  const spY = -Math.cos(p.torsoPitch);
  // Perpendicular forward normal to spine (points +X when upright, +Y when pitched flat forward)
  const fnX = Math.cos(p.torsoPitch);
  const fnY = Math.sin(p.torsoPitch);

  const pelvisCenter: Vec2 = { x: p.pelvisX, y: p.pelvisY };
  const waistCenter: Vec2 = {
    x: pelvisCenter.x + spX * SCP097_BONES.pelvisToWaist,
    y: pelvisCenter.y + spY * SCP097_BONES.pelvisToWaist,
  };
  const ribCenter: Vec2 = {
    x: waistCenter.x + spX * SCP097_BONES.waistToRibCenter,
    y: waistCenter.y + spY * SCP097_BONES.waistToRibCenter,
  };
  const ribTop: Vec2 = {
    x: ribCenter.x + spX * (ribHeight * 0.5),
    y: ribCenter.y + spY * (ribHeight * 0.5),
  };
  const neckBase: Vec2 = {
    x: ribTop.x - fnX * (lerp(2.0, 0, yaw) * p.neckHunch),
    y: ribTop.y - fnY * (lerp(2.0, 0, yaw) * p.neckHunch),
  };

  // Forward-hunched skull pivot ~11px along spine + forward hunch offset
  const hunchFwd = lerp(7.6, 0.8, yaw) * (0.38 + p.neckHunch * 0.62);
  const headX = neckBase.x + spX * 6.5 + fnX * hunchFwd;
  const headY = Math.min(SCP097_BONES.floorClampY - 8, neckBase.y + spY * 6.5 + fnY * hunchFwd);
  const neckAngle = Math.atan2(headY - neckBase.y, headX - neckBase.x);

  // Shoulders anchored near upper ribcage
  const shoulderHalf = lerp(2.2, ribWidth * 0.50, yaw);
  const shoulderNear: Vec2 = {
    x: ribTop.x - spX * 3.2 - fnX * shoulderHalf * 0.72,
    y: ribTop.y - spY * 3.2 - fnY * shoulderHalf * 0.72,
  };
  const shoulderFar: Vec2 = {
    x: ribTop.x - spX * 3.0 + fnX * shoulderHalf * 0.72,
    y: ribTop.y - spY * 3.0 + fnY * shoulderHalf * 0.72,
  };

  // Helper: limb angle rel (0 = down +Y, + = forward +X) -> unit vector (sin(rel), cos(rel))
  const solveArm = (shoulder: Vec2, shRel: number, elFlex: number, wrBend: number) => {
    const ux1 = Math.sin(shRel);
    const uy1 = Math.cos(shRel);
    const elbow: Vec2 = {
      x: shoulder.x + ux1 * SCP097_BONES.upperArm,
      y: shoulder.y + uy1 * SCP097_BONES.upperArm,
    };
    const faRel = shRel + elFlex; // positive elbowFlex bends forearm FORWARD (+X)
    const ux2 = Math.sin(faRel);
    const uy2 = Math.cos(faRel);
    const wrist: Vec2 = {
      x: elbow.x + ux2 * SCP097_BONES.forearm,
      y: elbow.y + uy2 * SCP097_BONES.forearm,
    };
    const handRel = faRel + wrBend;
    const handAngle = Math.atan2(Math.cos(handRel), Math.sin(handRel));
    return { elbow, wrist, handAngle };
  };

  const armN = solveArm(shoulderNear, p.shoulderNear, p.elbowNearFlex, p.wristNearBend);
  const armF = solveArm(shoulderFar, p.shoulderFar, p.elbowFarFlex, p.wristFarBend);

  // Hips anchored near pelvis shelf
  const hipHalf = lerp(2.0, pelvisWidth * 0.36, yaw);
  const hipNear: Vec2 = {
    x: pelvisCenter.x + fnX * hipHalf * 0.75,
    y: pelvisCenter.y + fnY * hipHalf * 0.75 + 2.5,
  };
  const hipFar: Vec2 = {
    x: pelvisCenter.x - fnX * hipHalf * 0.75,
    y: pelvisCenter.y - fnY * hipHalf * 0.75 + 2.5,
  };

  const solveLeg = (hip: Vec2, hipRel: number, knFlex: number) => {
    const ux1 = Math.sin(hipRel);
    const uy1 = Math.cos(hipRel);
    const knee: Vec2 = {
      x: hip.x + ux1 * SCP097_BONES.thigh,
      y: hip.y + uy1 * SCP097_BONES.thigh,
    };
    // Positive kneeFlex bends shin BACKWARD (-X) relative to thigh so knee always points FORWARD (+X)!
    const shinRel = hipRel - knFlex;
    const ux2 = Math.sin(shinRel);
    const uy2 = Math.cos(shinRel);
    const ankle: Vec2 = {
      x: knee.x + ux2 * SCP097_BONES.shin,
      y: knee.y + uy2 * SCP097_BONES.shin,
    };
    return { knee, ankle };
  };

  const legN = solveLeg(hipNear, p.hipNear, p.kneeNearFlex);
  const legF = solveLeg(hipFar, p.hipFar, p.kneeFarFlex);

  // Floor penetration clamp (prevents hands, elbows, knees, ankles from piercing below y = 0)
  const clampJointY = (v: Vec2, maxY: number): Vec2 => ({
    x: v.x,
    y: Math.min(v.y, maxY),
  });

  const maxLimbY = SCP097_BONES.floorClampY;
  const maxAnkleY = -4.5;

  return {
    yaw,
    backView: false,
    ribBreath: p.ribBreath,
    guardBlend: p.guardLayerFront,
    pelvisCenter: clampJointY(pelvisCenter, -5.0),
    waistCenter: clampJointY(waistCenter, -5.0),
    ribCenter: clampJointY(ribCenter, -6.0),
    ribTop: clampJointY(ribTop, -6.0),
    neckBase: clampJointY(neckBase, -6.0),
    headAnchor: { headX, headY: Math.min(headY, -9.0), neckAngle },
    pelvisWidth,
    waistWidth,
    ribWidth,
    ribHeight,
    shoulderNear: clampJointY(shoulderNear, maxLimbY),
    elbowNear: clampJointY(armN.elbow, maxLimbY),
    wristNear: clampJointY(armN.wrist, maxLimbY),
    handAngleNear: armN.handAngle,
    shoulderFar: clampJointY(shoulderFar, maxLimbY),
    elbowFar: clampJointY(armF.elbow, maxLimbY),
    wristFar: clampJointY(armF.wrist, maxLimbY),
    handAngleFar: armF.handAngle,
    hipNear: clampJointY(hipNear, -4.0),
    kneeNear: clampJointY(legN.knee, maxLimbY),
    ankleNear: clampJointY(legN.ankle, maxAnkleY),
    hipFar: clampJointY(hipFar, -4.0),
    kneeFar: clampJointY(legF.knee, maxLimbY),
    ankleFar: clampJointY(legF.ankle, maxAnkleY),
  };
}
