import {
  COMBAT_TUNING,
  getFighterProfile,
  type FighterState,
  type QuadrupedLegPose,
  type QuadrupedPose,
  type ScarfNode,
  type SkeletonPose,
  type Vec2,
  type WeaponStyle,
} from './types';

const SCARF_SEGMENTS = 10;
const SCARF_SEG_LEN = 8.5;

export function createScarf(anchorX: number, anchorY: number, facing: 1 | -1): ScarfNode[] {
  const nodes: ScarfNode[] = [];
  for (let i = 0; i < SCARF_SEGMENTS; i++) {
    const x = anchorX - facing * i * SCARF_SEG_LEN;
    const y = anchorY + i * 1.4;
    nodes.push({ x, y, prevX: x, prevY: y });
  }
  return nodes;
}

export function stepScarfVerlet(
  scarf: ScarfNode[],
  anchorX: number,
  anchorY: number,
  facing: 1 | -1,
  windTime: number,
  dt: number
): void {
  if (scarf.length === 0) return;

  scarf[0].x = anchorX;
  scarf[0].y = anchorY;
  scarf[0].prevX = anchorX;
  scarf[0].prevY = anchorY;

  const damping = 0.91;
  const dtSq = dt * dt;
  const breezeX = -facing * 420 + Math.sin(windTime * 4.8) * 165;
  const breezeY = 230 + Math.cos(windTime * 6.5) * 125;

  for (let i = 1; i < scarf.length; i++) {
    const n = scarf[i];
    const vx = (n.x - n.prevX) * damping;
    const vy = (n.y - n.prevY) * damping;
    n.prevX = n.x;
    n.prevY = n.y;

    const flutter = Math.sin(windTime * 12.5 + i * 0.9) * (110 + i * 28);
    n.x += vx + (breezeX + flutter * 0.45) * dtSq;
    n.y += vy + (breezeY + flutter) * dtSq;
  }

  for (let iter = 0; iter < 4; iter++) {
    scarf[0].x = anchorX;
    scarf[0].y = anchorY;
    for (let i = 1; i < scarf.length; i++) {
      const a = scarf[i - 1];
      const b = scarf[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - SCARF_SEG_LEN) / dist;
      if (i === 1) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else {
        a.x += dx * diff * 0.35;
        a.y += dy * diff * 0.35;
        b.x -= dx * diff * 0.65;
        b.y -= dy * diff * 0.65;
      }
    }
  }
}

function solveTwoBoneIK(
  root: Vec2,
  target: Vec2,
  len1: number,
  len2: number,
  bendDir: number
): Vec2 {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = len1 + len2 - 0.5;
  const minReach = Math.abs(len1 - len2) + 0.5;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));

  const baseAngle = Math.atan2(dy, dx);
  const cosA = (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist);
  const angleOffset = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const jointAngle = baseAngle + bendDir * angleOffset;

  return {
    x: root.x + Math.cos(jointAngle) * len1,
    y: root.y + Math.sin(jointAngle) * len1,
  };
}

function easeOutExpo(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c === 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec2(a: Vec2, b: Vec2, t: number): Vec2 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

export function blendSkeletonPoses(
  prev: SkeletonPose,
  next: SkeletonPose,
  rawAlpha: number
): SkeletonPose {
  if (rawAlpha >= 0.995) return next;
  const t = easeOutCubic(Math.max(0, Math.min(1, rawAlpha)));
  return {
    hip: lerpVec2(prev.hip, next.hip, t),
    spine: lerpVec2(prev.spine, next.spine, t),
    neck: lerpVec2(prev.neck, next.neck, t),
    head: lerpVec2(prev.head, next.head, t),
    shoulderL: lerpVec2(prev.shoulderL, next.shoulderL, t),
    elbowL: lerpVec2(prev.elbowL, next.elbowL, t),
    handL: lerpVec2(prev.handL, next.handL, t),
    shoulderR: lerpVec2(prev.shoulderR, next.shoulderR, t),
    elbowR: lerpVec2(prev.elbowR, next.elbowR, t),
    handR: lerpVec2(prev.handR, next.handR, t),
    kneeL: lerpVec2(prev.kneeL, next.kneeL, t),
    footL: lerpVec2(prev.footL, next.footL, t),
    kneeR: lerpVec2(prev.kneeR, next.kneeR, t),
    footR: lerpVec2(prev.footR, next.footR, t),
    swordBase: lerpVec2(prev.swordBase, next.swordBase, t),
    swordTip: lerpVec2(prev.swordTip, next.swordTip, t),
    offhandBase: lerpVec2(prev.offhandBase, next.offhandBase, t),
    offhandTip: lerpVec2(prev.offhandTip, next.offhandTip, t),
    hasSword: next.hasSword,
    weaponStyle: next.weaponStyle,
  };
}

/**
 * Continuous cubic-damped joint interpolator so The American's limbs, spine,
 * and weapon trajectories glide seamlessly across state transitions without snapping.
 */
export function smoothSkeletonPose(
  prev: SkeletonPose | null,
  target: SkeletonPose,
  dt: number,
  responsiveness = 20
): SkeletonPose {
  if (!prev) return target;
  // Snap cleanly on large hard resets / respawns (e.g. rematch or round reset)
  const hipJump = Math.hypot(target.hip.x - prev.hip.x, target.hip.y - prev.hip.y);
  if (hipJump > 125 || prev.weaponStyle !== target.weaponStyle) {
    return target;
  }
  const rawAlpha = 1 - Math.exp(-responsiveness * Math.max(0.001, Math.min(dt, 0.05)));
  const t = easeOutCubic(rawAlpha);
  return blendSkeletonPoses(prev, target, t);
}

function rotatePoint(p: Vec2, pivot: Vec2, angle: number): Vec2 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return {
    x: pivot.x + dx * c - dy * s,
    y: pivot.y + dx * s + dy * c,
  };
}

export function computeSkeletonPose(fighter: FighterState, worldTime: number): SkeletonPose {
  const f = fighter.facing;
  const isCombatant = !fighter.isDummy || fighter.useFighterRig !== false;
  const profile = getFighterProfile(fighter.fighterId);
  const weaponStyle: WeaponStyle = isCombatant ? profile.weaponStyle : 'fists';
  const isAzure = isCombatant && fighter.fighterId === 'azure';
  const isVoid = isCombatant && fighter.fighterId === 'void';
  const isTdl = isCombatant && fighter.fighterId === 'tdl';
  const isAdmin = isCombatant && fighter.fighterId === 'admin';
  const isAmerican = isCombatant && fighter.fighterId === 'american';
  const isStrength = isCombatant && fighter.fighterId === 'strength';
  const isRealMan = isCombatant && fighter.fighterId === 'realman';
  const isHorse = isCombatant && fighter.fighterId === 'horse';
  const isPhysicist = isCombatant && fighter.fighterId === 'physicist';
  const adminBladeActive =
    isAdmin &&
    (fighter.awakeningTimer > 0 || (fighter.action === 'awaken' && fighter.actionTime >= 1.6));
  const americanAwakenedWeapon =
    isAmerican &&
    (fighter.awakeningTimer > 0 || (fighter.action === 'awaken' && fighter.actionTime >= 11.1));
  const hasSword =
    isCombatant &&
    !fighter.crimsonKatanaThrown &&
    (weaponStyle === 'katana' ||
      weaponStyle === 'dual_scythes' ||
      adminBladeActive ||
      isAmerican);

  const progress =
    fighter.actionDuration > 0
      ? Math.max(0, Math.min(1, fighter.actionTime / fighter.actionDuration))
      : 0;

  const torsoLen = 36;
  const thighLen = 25;
  const shinLen = 25;
  const upperArmLen = 20;
  const forearmLen = 19;
  const mainWeaponLen = isVoid
    ? 74
    : isAdmin
      ? 96
      : isAmerican
        ? americanAwakenedWeapon
          ? 74
          : 58
        : 68;
  const offWeaponLen = 68;

  const breath = Math.sin(worldTime * (isAzure ? 4.8 : 3.5) + (fighter.slot === 'player' ? 0 : 1.7)) * 2.4;
  let hipOffsetX = 0;
  let hipHeight = 44 + breath * 0.45;
  let torsoLean = fighter.leanAngle;
  let headWhip = 0;
  let frontFacingBlend = 0;

  let footL: Vec2 = { x: -15 * f, y: 0 };
  let footR: Vec2 = { x: 18 * f, y: 0 };

  let handRTarget: Vec2 = { x: 20 * f, y: 12 };
  let handLTarget: Vec2 = { x: 12 * f, y: 18 };
  let swordAngle = f === 1 ? -0.35 : Math.PI + 0.35;
  let offhandAngle = f === 1 ? Math.PI - 0.55 : 0.55;
  let wholeBodyRotation = 0;

  if (fighter.action === 'idle') {
    if (isAzure) {
      // Bouncy Muay-Thai / martial arts guard stance with fists raised
      const bounce = Math.abs(Math.sin(worldTime * 4.4)) * 3.5;
      hipHeight = 40 + bounce;
      torsoLean = 0.16 * f;
      footL = { x: -20 * f, y: 0 };
      footR = { x: 21 * f, y: 0 };
      handRTarget = { x: 24 * f, y: -4 + Math.sin(worldTime * 4.4) * 3 };
      handLTarget = { x: 14 * f, y: -10 - Math.sin(worldTime * 4.4) * 2.5 };
    } else if (isVoid) {
      // Low menacing hunched reaper stance with twin scythes angled like dark wings
      hipHeight = 37 + breath * 0.65;
      torsoLean = 0.34 * f;
      footL = { x: -24 * f, y: 0 };
      footR = { x: 23 * f, y: 0 };
      handRTarget = { x: 24 * f, y: 16 + breath * 0.5 };
      handLTarget = { x: -20 * f, y: 14 - breath * 0.5 };
      swordAngle = f === 1 ? -0.95 + breath * 0.04 : Math.PI + 0.95 - breath * 0.04;
      offhandAngle = f === 1 ? Math.PI + 0.65 - breath * 0.04 : -0.65 + breath * 0.04;
    } else if (isTdl) {
      // Sharp, aggressive Alan Becker Virabot Warlord stance showcasing right forearm & black wristbands
      const pulse = Math.sin(worldTime * 4.2) * 2.2;
      hipHeight = 39 + pulse * 0.45;
      torsoLean = 0.24 * f;
      footL = { x: -23 * f, y: 0 };
      footR = { x: 24 * f, y: 0 };
      if (fighter.awakeningTimer > 0) {
        // Awakened single right-arm Vira-Blade stance matching reference silhouette (blade angled forward-down!)
        handRTarget = { x: 28 * f, y: 12 + pulse * 0.45 };
        handLTarget = { x: -16 * f, y: 14 - pulse * 0.4 };
      } else {
        // Aggressive martial arts stance showcasing both black wristbands
        handRTarget = { x: 26 * f, y: 2 + pulse * 0.45 };
        handLTarget = { x: -14 * f, y: 12 - pulse * 0.4 };
      }
    } else if (isAdmin) {
      // Sleek, composed Terminal Martial Artist stance with left wrist raised to floating console
      const pulse = Math.sin(worldTime * 3.8) * 2.0;
      hipHeight = 41 + pulse * 0.45;
      torsoLean = 0.14 * f;
      footL = { x: -20 * f, y: 0 };
      footR = { x: 21 * f, y: 0 };
      if (fighter.awakeningTimer > 0) {
        handRTarget = { x: 24 * f, y: 10 + pulse * 0.5 };
        handLTarget = { x: -16 * f, y: 2 - pulse * 0.4 };
        swordAngle = f === 1 ? -0.42 + pulse * 0.025 : Math.PI + 0.42 - pulse * 0.025;
      } else {
        handRTarget = { x: 24 * f, y: 4 + pulse * 0.45 };
        handLTarget = { x: 10 * f, y: -4 - pulse * 0.35 };
      }
    } else if (isAmerican) {
      // Relaxed, confident Liberty Brawler stance: bat resting casually over right shoulder (Base)
      // or heavy 6-barrel Rotary Minigun braced solidly at the hip (Awakened)
      const sway = Math.sin(worldTime * 3.1) * 1.8;
      if (fighter.awakeningTimer > 0) {
        hipHeight = 38 + sway * 0.35;
        torsoLean = -0.06 * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 25 * f, y: 0 };
        handRTarget = { x: -4 * f, y: 18 + sway * 0.3 };
        handLTarget = { x: 22 * f, y: 12 + sway * 0.35 };
        swordAngle = f === 1 ? 0.06 : Math.PI - 0.06;
      } else {
        hipHeight = 42 + sway * 0.45;
        torsoLean = 0.06 * f + sway * 0.015;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 21 * f, y: 0 };
        // Right hand casually holds bat grip near right collarbone, barrel resting back over shoulder
        handRTarget = { x: 10 * f, y: -2 + sway * 0.4 };
        handLTarget = { x: 22 * f, y: 8 - sway * 0.35 };
        swordAngle = f === 1 ? -2.32 + sway * 0.018 : Math.PI + 2.32 - sway * 0.018;
      }
    } else if (isStrength) {
      // Heavyweight Apex Brawler idle: broad planted stance, heavy breathing, pressurized clenched fists
      const heavyBreath = Math.sin(worldTime * 3.0) * 2.2;
      const awakened = fighter.awakeningTimer > 0;
      hipHeight = (awakened ? 38 : 40) + heavyBreath * 0.55;
      torsoLean = (awakened ? 0.22 : 0.14) * f;
      footL = { x: -24 * f, y: 0 };
      footR = { x: 25 * f, y: 0 };
      handRTarget = { x: 24 * f, y: (awakened ? 2 : 5) + heavyBreath * 0.5 };
      handLTarget = { x: 14 * f, y: (awakened ? -6 : -4) - heavyBreath * 0.45 };
      headWhip = awakened ? 0.08 * f : 0;
    } else if (isRealMan) {
      // Stylish Martial Artist / Unbothered GigaChad idle stance
      const sway = Math.sin(worldTime * 3.8) * 2.0;
      const awakened = fighter.awakeningTimer > 0;
      if (awakened) {
        // Composed, broad-shouldered GigaChad stance with arms relaxed naturally by his open blazer
        hipHeight = 44 + sway * 0.35;
        torsoLean = -0.05 * f;
        footL = { x: -21 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: 16 * f, y: 19 + sway * 0.35 };
        handLTarget = { x: -5 * f, y: 27 - sway * 0.3 };
        headWhip = -0.08 * f;
      } else {
        // Wing Chun centerline guard (lead hand forward, rear hand guarding ribs, balanced springy knees)
        hipHeight = 41 + Math.abs(Math.sin(worldTime * 3.8)) * 2.2;
        torsoLean = 0.08 * f;
        footL = { x: -19 * f, y: 0 };
        footR = { x: 21 * f, y: 0 };
        handRTarget = { x: 25 * f, y: -3 + sway * 0.45 };
        handLTarget = { x: 11 * f, y: 6 - sway * 0.4 };
        headWhip = fighter.realManFreshHair ? -0.06 * f : 0;
      }
    } else if (isPhysicist) {
      const sway = Math.sin(worldTime * 2.4) * 1.4;
      hipHeight = 43 + sway * 0.35;
      torsoLean = -0.04 * f;
      footL = { x: -16 * f, y: 0 };
      footR = { x: 18 * f, y: 0 };
      handRTarget = { x: 22 * f, y: -4 + sway * 0.4 };
      handLTarget = { x: -14 * f, y: 18 - sway * 0.3 };
      headWhip = -0.02 * f;
    } else if (isHorse) {
      // Awakened Bipedal Gangster Stallion: cocky leaning-back swagger with shades & loose arms
      const swag = Math.sin(worldTime * 3.6) * 2.2;
      hipHeight = 43 + swag * 0.4;
      torsoLean = -0.1 * f + Math.sin(worldTime * 1.8) * 0.03;
      footL = { x: -20 * f, y: 0 };
      footR = { x: 22 * f, y: 0 };
      handRTarget = { x: 18 * f, y: 12 + swag * 0.5 };
      handLTarget = { x: -12 * f, y: 18 - swag * 0.4 };
      headWhip = -0.1 * f;
    } else if (hasSword) {
      // Low coiled kenjutsu duel stance
      hipHeight = 40 + breath * 0.6;
      torsoLean = 0.22 * f;
      footL = { x: -20 * f, y: 0 };
      footR = { x: 22 * f, y: 0 };
      handRTarget = { x: 20 * f, y: 11 + breath * 0.55 };
      handLTarget = { x: 11 * f, y: 15 + breath * 0.55 };
      swordAngle = f === 1 ? -0.58 + breath * 0.03 : Math.PI + 0.58 - breath * 0.03;
    } else {
      hipHeight = 46 + breath * 0.3;
      torsoLean = 0.03 * f;
      footL = { x: -14 * f, y: 0 };
      footR = { x: 14 * f, y: 0 };
      handRTarget = { x: 14 * f, y: 14 + breath * 0.4 };
      handLTarget = { x: -11 * f, y: 15 + breath * 0.4 };
    }
  } else if (fighter.action === 'run') {
    const p = fighter.gaitPhase;
    const stride = isAzure ? 34 : 31;
    const lift = isAzure ? 21 : 18;
    hipHeight = (isVoid ? 34 : 36) + Math.abs(Math.sin(p)) * 5.5;
    torsoLean = (isAzure ? 0.6 : 0.54) * f + fighter.leanAngle * 0.32;

    footR = {
      x: Math.sin(p) * stride * f,
      y: Math.min(0, -Math.cos(p) * lift),
    };
    footL = {
      x: Math.sin(p + Math.PI) * stride * f,
      y: Math.min(0, -Math.cos(p + Math.PI) * lift),
    };

    if (isAzure) {
      // Pumping sprinter arms
      handRTarget = { x: Math.sin(p + Math.PI) * 26 * f, y: 6 + Math.cos(p) * 8 };
      handLTarget = { x: Math.sin(p) * 26 * f, y: 6 - Math.cos(p) * 8 };
    } else if (isVoid) {
      // Trailing both twin scythes behind like reaper blades
      handRTarget = { x: -24 * f, y: 14 + Math.sin(p) * 3 };
      handLTarget = { x: -16 * f, y: 18 - Math.sin(p) * 3 };
      swordAngle = f === 1 ? Math.PI - 0.18 : 0.18;
      offhandAngle = f === 1 ? Math.PI + 0.22 : -0.22;
    } else if (isTdl) {
      // Predatory forward sprint lean with right Virabot forearm poised forward
      handRTarget = { x: (fighter.awakeningTimer > 0 ? -24 : 22) * f, y: 8 + Math.sin(p) * 5 };
      handLTarget = { x: -20 * f, y: 12 - Math.sin(p) * 5 };
    } else if (isAdmin) {
      // Sharp athletic forward dash-run; trails emerald digital blade when Awakened
      if (fighter.awakeningTimer > 0) {
        handRTarget = { x: 14 * f, y: 12 + Math.sin(p) * 3.5 };
        handLTarget = { x: -16 * f, y: 8 - Math.sin(p) * 5 };
        swordAngle = f === 1 ? 0.24 : Math.PI - 0.24;
      } else {
        handRTarget = { x: Math.sin(p + Math.PI) * 24 * f, y: 8 + Math.cos(p) * 7 };
        handLTarget = { x: 14 * f, y: 2 - Math.sin(p) * 4 };
      }
    } else if (isAmerican) {
      // Grounded athletic stride with velocity-driven torso lean & realistic weapon weight
      hipHeight = 36 + Math.abs(Math.sin(p)) * 6.2;
      torsoLean = 0.44 * f + fighter.leanAngle * 0.38;
      if (fighter.awakeningTimer > 0) {
        // Bracing heavy 6-barrel Minigun while jogging forward
        handRTarget = { x: -2 * f, y: 17 + Math.sin(p * 2) * 2.5 };
        handLTarget = { x: 23 * f, y: 11 + Math.sin(p * 2) * 2.5 };
        swordAngle = f === 1 ? 0.08 : Math.PI - 0.08;
      } else {
        // Natural athletic pumping arm + bat resting smoothly along shoulder/trail
        handRTarget = { x: 8 * f + Math.sin(p + Math.PI) * 7 * f, y: 1 + Math.cos(p) * 3 };
        handLTarget = { x: Math.sin(p) * 24 * f, y: 7 - Math.cos(p) * 6 };
        swordAngle = f === 1 ? -2.42 + Math.sin(p) * 0.08 : Math.PI + 2.42 - Math.sin(p) * 0.08;
      }
    } else if (isHorse) {
      // Confident bipedal gangster stallion run with bold arm pump
      hipHeight = 38 + Math.abs(Math.sin(p)) * 6.5;
      torsoLean = 0.24 * f + fighter.leanAngle * 0.3;
      handRTarget = { x: Math.sin(p + Math.PI) * 26 * f, y: 6 + Math.cos(p) * 8 };
      handLTarget = { x: Math.sin(p) * 26 * f, y: 6 - Math.cos(p) * 8 };
      headWhip = -0.05 * f;
    } else {
      // Crimson katana forward-low sprint grip: blade points naturally forward in movement direction (never backwards!)
      handRTarget = { x: 14 * f, y: 13 + Math.sin(p) * 3.5 };
      handLTarget = { x: -16 * f, y: 10 - Math.sin(p) * 5 };
      swordAngle = f === 1 ? 0.28 : Math.PI - 0.28;
    }
  } else if (fighter.action === 'jump' || fighter.action === 'fall') {
    const rising = fighter.vy < 0;
    hipHeight = 42;
    torsoLean = (rising ? 0.32 : 0.14) * f;
    footL = { x: -18 * f, y: rising ? -16 : -6 };
    footR = { x: 18 * f, y: rising ? -5 : -17 };
    handRTarget = { x: isAzure ? 20 * f : -18 * f, y: rising ? 6 : -8 };
    handLTarget = { x: isAzure ? -14 * f : 21 * f, y: rising ? -10 : -15 };
    swordAngle = f === 1 ? (rising ? 2.48 : -1.2) : rising ? Math.PI - 2.48 : Math.PI + 1.2;
    offhandAngle = f === 1 ? (rising ? -2.2 : 1.1) : rising ? Math.PI + 2.2 : Math.PI - 1.1;
    if (fighter.isDoubleJumping) {
      wholeBodyRotation = fighter.airFlipAngle;
      hipHeight = 36;
      torsoLean = 0.45 * f;
      footL = { x: -8 * f, y: -22 };
      footR = { x: 10 * f, y: -18 };
      handRTarget = { x: -14 * f, y: 12 };
      swordAngle = f === 1 ? Math.PI - 0.4 : 0.4;
      offhandAngle = f === 1 ? Math.PI + 0.4 : -0.4;
    }
  } else if (fighter.action === 'dash') {
    if (progress < 0.22) {
      const coil = easeInOutCubic(progress / 0.22);
      hipHeight = lerp(38, 23, coil);
      hipOffsetX = lerp(0, -10, coil) * f;
      torsoLean = lerp(0.35, 0.78, coil) * f;
      footL = { x: -24 * f, y: 0 };
      footR = { x: 22 * f, y: 0 };
      handRTarget = { x: -14 * f, y: 18 };
      handLTarget = { x: 20 * f, y: 14 };
      swordAngle = f === 1 ? Math.PI - 0.1 : 0.1;
      offhandAngle = f === 1 ? Math.PI + 0.15 : -0.15;
    } else {
      const burst = easeOutExpo((progress - 0.22) / 0.78);
      hipHeight = lerp(24, 34, burst);
      hipOffsetX = lerp(12, 6, burst) * f;
      torsoLean = lerp(0.95, 0.65, burst) * f;
      footL = { x: -34 * f, y: -6 };
      footR = { x: 26 * f, y: -2 };
      handRTarget = { x: -25 * f, y: 10 };
      handLTarget = { x: isVoid ? -20 * f : 27 * f, y: 4 };
      swordAngle = f === 1 ? Math.PI - 0.08 : 0.08;
      offhandAngle = f === 1 ? Math.PI + 0.18 : -0.18;
    }
    if (isAmerican) {
      // Physically grounded driving sprint-skid dash (zero blink/teleport, dynamic leg stride & skid)
      const strideP = progress * Math.PI * 2.2;
      if (progress < 0.72) {
        const drive = easeInOutCubic(progress / 0.72);
        hipHeight = lerp(34, 30, Math.sin(drive * Math.PI));
        torsoLean = lerp(0.55, 0.78, drive) * f;
        footL = { x: Math.sin(strideP + Math.PI) * 32 * f, y: Math.min(0, -Math.cos(strideP + Math.PI) * 14) };
        footR = { x: Math.sin(strideP) * 32 * f, y: Math.min(0, -Math.cos(strideP) * 14) };
      } else {
        // Deceleration skid planting front heel into floor
        const skid = easeOutCubic((progress - 0.72) / 0.28);
        hipHeight = lerp(31, 37, skid);
        torsoLean = lerp(0.62, -0.14, skid) * f;
        footR = { x: lerp(28, 30, skid) * f, y: 0 };
        footL = { x: lerp(-24, -18, skid) * f, y: 0 };
      }
      if (fighter.awakeningTimer > 0) {
        handRTarget = { x: -3 * f, y: 18 };
        handLTarget = { x: 24 * f, y: 11 };
        swordAngle = f === 1 ? 0.05 : Math.PI - 0.05;
      } else {
        handRTarget = { x: 6 * f, y: 2 };
        handLTarget = { x: 24 * f, y: 6 };
        swordAngle = f === 1 ? -2.45 : Math.PI + 2.45;
      }
    }
  } else if (isAmerican) {
    // ================= THE AMERICAN (LIBERTY BRAWLER -> DEMOCRACY OVERDRIVE) =================
    const isAwakened = fighter.awakeningTimer > 0;
    if (fighter.action === 'attack1') {
      if (isAwakened) {
        // Awakened M1 Hit 1: Rotary Minigun sweeping right-to-mid burst with realistic recoil
        const recoil = Math.sin(progress * Math.PI * 6) * 2.5;
        const sweep = easeInOutCubic(progress);
        hipHeight = 35;
        hipOffsetX = (-3 - recoil * 0.4) * f;
        torsoLean = (-0.12 - recoil * 0.015) * f;
        footL = { x: -27 * f, y: 0 };
        footR = { x: 26 * f, y: 0 };
        handRTarget = { x: (-5 - recoil) * f, y: 18 };
        handLTarget = { x: (22 - recoil * 0.6) * f, y: lerp(15, 7, sweep) };
        swordAngle = f === 1 ? lerp(0.14, -0.12, sweep) : Math.PI - lerp(0.14, -0.12, sweep);
      } else {
        // Base M1 Hit 1: Smooth stepping Left Jab with bat poised over right shoulder
        if (progress < 0.34) {
          const w = easeInOutCubic(progress / 0.34);
          hipHeight = lerp(42, 37, w);
          torsoLean = lerp(0.06, -0.08, w) * f;
          footL = { x: -20 * f, y: 0 };
          footR = { x: lerp(21, 29, w) * f, y: -Math.sin(w * Math.PI) * 5 };
          handLTarget = { x: lerp(22, 6, w) * f, y: lerp(8, 2, w) };
          handRTarget = { x: 10 * f, y: -2 };
          swordAngle = f === 1 ? -2.35 : Math.PI + 2.35;
        } else if (progress < 0.66) {
          const s = easeOutExpo((progress - 0.34) / 0.32);
          hipHeight = 36;
          hipOffsetX = lerp(0, 10, s) * f;
          torsoLean = lerp(-0.08, 0.34, s) * f;
          footL = { x: -22 * f, y: 0 };
          footR = { x: 31 * f, y: 0 };
          handLTarget = { x: lerp(6, 40, s) * f, y: lerp(2, -4, s) };
          handRTarget = { x: 4 * f, y: 1 };
          swordAngle = f === 1 ? -2.45 : Math.PI + 2.45;
        } else {
          const r = easeInOutCubic((progress - 0.66) / 0.34);
          hipHeight = lerp(36, 41, r);
          hipOffsetX = lerp(10, 2, r) * f;
          torsoLean = lerp(0.34, 0.12, r) * f;
          footL = { x: -21 * f, y: 0 };
          footR = { x: lerp(31, 23, r) * f, y: 0 };
          handLTarget = { x: lerp(40, 18, r) * f, y: lerp(-4, 6, r) };
          handRTarget = { x: lerp(4, 10, r) * f, y: 0 };
          swordAngle = f === 1 ? -2.36 : Math.PI + 2.36;
        }
      }
    } else if (fighter.action === 'attack2') {
      if (isAwakened) {
        // Awakened M1 Hit 2: Rotary Minigun sweeping high-to-low diagonal stream
        const recoil = Math.sin(progress * Math.PI * 6) * 2.8;
        const sweep = easeInOutCubic(progress);
        hipHeight = 34;
        hipOffsetX = (-4 - recoil * 0.45) * f;
        torsoLean = (-0.14 - recoil * 0.018) * f;
        footL = { x: -29 * f, y: 0 };
        footR = { x: 27 * f, y: 0 };
        handRTarget = { x: (-6 - recoil) * f, y: 17 };
        handLTarget = { x: (23 - recoil * 0.6) * f, y: lerp(4, 17, sweep) };
        swordAngle = f === 1 ? lerp(-0.18, 0.18, sweep) : Math.PI - lerp(-0.18, 0.18, sweep);
      } else {
        // Base M1 Hit 2: Weighty hip-pivoting Right Heavy Hook (bat tucked back along forearm/shoulder)
        if (progress < 0.35) {
          const w = easeInOutCubic(progress / 0.35);
          hipHeight = lerp(40, 34, w);
          hipOffsetX = lerp(2, -8, w) * f;
          torsoLean = lerp(0.12, -0.32, w) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 25 * f, y: 0 };
          handRTarget = { x: lerp(10, -24, w) * f, y: lerp(0, 6, w) };
          handLTarget = { x: lerp(18, 12, w) * f, y: lerp(6, -6, w) };
          swordAngle = f === 1 ? lerp(-2.35, -2.65, w) : Math.PI - lerp(-2.35, -2.65, w);
        } else if (progress < 0.68) {
          const s = easeOutExpo((progress - 0.35) / 0.33);
          const arcY = -Math.sin(s * Math.PI) * 10;
          hipHeight = 34;
          hipOffsetX = lerp(-8, 16, s) * f;
          torsoLean = lerp(-0.32, 0.44, s) * f;
          footL = { x: -26 * f, y: 0 };
          footR = { x: 33 * f, y: 0 };
          handRTarget = { x: lerp(-24, 39, s) * f, y: lerp(6, -5, s) + arcY * 0.4 };
          handLTarget = { x: lerp(12, -16, s) * f, y: lerp(-6, 8, s) };
          swordAngle = f === 1 ? lerp(-2.65, -2.15, s) : Math.PI - lerp(-2.65, -2.15, s);
        } else {
          const r = easeInOutCubic((progress - 0.68) / 0.32);
          hipHeight = lerp(34, 39, r);
          hipOffsetX = lerp(16, 4, r) * f;
          torsoLean = lerp(0.44, 0.14, r) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: lerp(33, 24, r) * f, y: 0 };
          handRTarget = { x: lerp(39, 14, r) * f, y: lerp(-5, 4, r) };
          handLTarget = { x: lerp(-16, 12, r) * f, y: lerp(8, 6, r) };
          swordAngle = f === 1 ? -2.25 : Math.PI + 2.25;
        }
      }
    } else if (fighter.action === 'attack3') {
      if (isAwakened) {
        // Awakened M1 Hit 3: Wide full-auto Minigun suppression sweep
        const recoil = Math.sin(progress * Math.PI * 8) * 3.2;
        const sweep = Math.sin(progress * Math.PI);
        hipHeight = 33;
        hipOffsetX = (-5 - recoil * 0.5) * f;
        torsoLean = (-0.16 - recoil * 0.02) * f;
        footL = { x: -31 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        handRTarget = { x: (-6 - recoil) * f, y: 18 };
        handLTarget = { x: (24 - recoil * 0.5) * f, y: 10 - sweep * 6 };
        swordAngle = f === 1 ? -0.05 - sweep * 0.14 : Math.PI + 0.05 + sweep * 0.14;
      } else {
        // Base M1 Hit 3: Fluid Two-Handed Horizontal Baseball Bat Swing!
        if (progress < 0.34) {
          const w = easeInOutCubic(progress / 0.34);
          hipHeight = lerp(39, 34, w);
          hipOffsetX = lerp(4, -10, w) * f;
          torsoLean = lerp(0.14, -0.34, w) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 26 * f, y: 0 };
          handRTarget = { x: lerp(14, -22, w) * f, y: lerp(4, -4, w) };
          handLTarget = { x: lerp(12, -16, w) * f, y: lerp(6, -2, w) };
          swordAngle = f === 1 ? lerp(-2.25, -2.85, w) : Math.PI - lerp(-2.25, -2.85, w);
        } else if (progress < 0.68) {
          const s = easeOutExpo((progress - 0.34) / 0.34);
          hipHeight = 33;
          hipOffsetX = lerp(-10, 18, s) * f;
          torsoLean = lerp(-0.34, 0.42, s) * f;
          footL = { x: -26 * f, y: 0 };
          footR = { x: 35 * f, y: 0 };
          handRTarget = { x: lerp(-22, 34, s) * f, y: lerp(-4, 2, s) };
          handLTarget = { x: lerp(-16, 26, s) * f, y: lerp(-2, 4, s) };
          swordAngle = f === 1 ? lerp(-2.85, 0.24, s) : Math.PI - lerp(-2.85, 0.24, s);
        } else {
          const r = easeInOutCubic((progress - 0.68) / 0.32);
          hipHeight = lerp(33, 38, r);
          hipOffsetX = lerp(18, 6, r) * f;
          torsoLean = lerp(0.42, 0.16, r) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: lerp(35, 25, r) * f, y: 0 };
          handRTarget = { x: lerp(34, 18, r) * f, y: lerp(2, 10, r) };
          handLTarget = { x: lerp(26, 12, r) * f, y: lerp(4, 12, r) };
          swordAngle = f === 1 ? lerp(0.24, 0.65, r) : Math.PI - lerp(0.24, 0.65, r);
        }
      }
    } else if (fighter.action === 'attack4') {
      if (isAwakened) {
        // Awakened M1 Hit 4: Heavy Minigun Stock Battering-Ram Slam + Explosive Muzzle Blast!
        if (progress < 0.34) {
          const w = easeInOutCubic(progress / 0.34);
          hipHeight = lerp(35, 29, w);
          hipOffsetX = lerp(0, -14, w) * f;
          torsoLean = lerp(0, -0.4, w) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 24 * f, y: 0 };
          handRTarget = { x: lerp(-4, -22, w) * f, y: lerp(18, 4, w) };
          handLTarget = { x: lerp(20, -4, w) * f, y: lerp(12, 8, w) };
          swordAngle = f === 1 ? lerp(0.05, -2.15, w) : Math.PI - lerp(0.05, -2.15, w);
        } else if (progress < 0.68) {
          const s = easeOutExpo((progress - 0.34) / 0.34);
          hipHeight = lerp(29, 34, s);
          hipOffsetX = lerp(-14, 24, s) * f;
          torsoLean = lerp(-0.4, 0.5, s) * f;
          footL = { x: -26 * f, y: 0 };
          footR = { x: 38 * f, y: 0 };
          handRTarget = { x: lerp(-22, 26, s) * f, y: lerp(4, 2, s) };
          handLTarget = { x: lerp(-4, 34, s) * f, y: lerp(8, -2, s) };
          swordAngle = f === 1 ? lerp(-2.15, -0.1, s) : Math.PI - lerp(-2.15, -0.1, s);
        } else {
          const r = easeInOutCubic((progress - 0.68) / 0.32);
          hipHeight = lerp(34, 38, r);
          hipOffsetX = lerp(24, 4, r) * f;
          torsoLean = lerp(0.5, -0.06, r) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: lerp(38, 25, r) * f, y: 0 };
          handRTarget = { x: lerp(26, -4, r) * f, y: lerp(2, 18, r) };
          handLTarget = { x: lerp(34, 22, r) * f, y: lerp(-2, 12, r) };
          swordAngle = f === 1 ? lerp(-0.1, 0.06, r) : Math.PI - lerp(-0.1, 0.06, r);
        }
      } else {
        // Base M1 Hit 4 (Finisher): Coiled Baseball Crouch -> Full 270° Home Run Uppercut!
        if (progress < 0.35) {
          const c = easeInOutCubic(progress / 0.35);
          hipHeight = lerp(38, 24, c);
          hipOffsetX = lerp(4, -12, c) * f;
          torsoLean = lerp(0.14, 0.32, c) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 26 * f, y: 0 };
          handRTarget = { x: lerp(14, -16, c) * f, y: lerp(6, 22, c) };
          handLTarget = { x: lerp(10, -10, c) * f, y: lerp(8, 20, c) };
          swordAngle = f === 1 ? lerp(0.65, 2.35, c) : Math.PI - lerp(0.65, 2.35, c);
        } else if (progress < 0.72) {
          const s = easeOutExpo((progress - 0.35) / 0.37);
          hipHeight = lerp(24, 45, s);
          hipOffsetX = lerp(-12, 20, s) * f;
          torsoLean = lerp(0.32, -0.34, s) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 34 * f, y: -Math.sin(s * Math.PI) * 5 };
          // Full 270-degree upward home-run bat arc!
          const swingAng = lerp(2.35, -2.35, s);
          handRTarget = { x: lerp(-16, 18, s) * f, y: lerp(22, -26, s) };
          handLTarget = { x: lerp(-10, 12, s) * f, y: lerp(20, -22, s) };
          swordAngle = f === 1 ? swingAng : Math.PI - swingAng;
          headWhip = lerp(0.15, -0.25, s) * f;
        } else {
          const r = easeInOutCubic((progress - 0.72) / 0.28);
          hipHeight = lerp(45, 42, r);
          hipOffsetX = lerp(20, 2, r) * f;
          torsoLean = lerp(-0.34, 0.06, r) * f;
          footL = { x: -22 * f, y: 0 };
          footR = { x: lerp(34, 22, r) * f, y: 0 };
          handRTarget = { x: lerp(18, 10, r) * f, y: lerp(-26, -2, r) };
          handLTarget = { x: lerp(12, 20, r) * f, y: lerp(-22, 8, r) };
          swordAngle = f === 1 ? lerp(-2.35, -2.32, r) : Math.PI - lerp(-2.35, -2.32, r);
        }
      }
    } else if (fighter.action === 'skill1') {
      if (isAwakened) {
        // Awakened Skill 1 (> EAGLE AIRSTRIKE): Raises tactical radio to ear & holds brief tactical call-in stance!
        const raiseT = easeInOutCubic(Math.min(1, progress / 0.24));
        const pulse = Math.sin(worldTime * 5) * 1.6;
        hipHeight = 40 + pulse * 0.35;
        torsoLean = lerp(0, -0.08, raiseT) * f;
        footL = { x: -23 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        // Left hand brings tactical radio up to ear; right hand steadies Minigun barrel low
        handLTarget = { x: lerp(20, 4, raiseT) * f, y: lerp(10, -14, raiseT) };
        handRTarget = { x: lerp(-2, 16, raiseT) * f, y: lerp(18, 16, raiseT) };
        swordAngle = f === 1 ? 0.32 : Math.PI - 0.32;
        headWhip = -0.14 * f * raiseT;
      } else {
        // Base Skill 1 (> LIBERTY SUPLEX): Phase 1 Ground Sprint -> Phase 2 Overhead Lift & Bridge -> Phase 3 Slam & Kip-up
        const phase = fighter.americanSuplexPhase;
        if (phase === 'rush' || phase === 'none') {
          // Lowered-shoulder grounded sprinter charge with pumping knees
          const sp = fighter.gaitPhase * 1.45;
          hipHeight = 31 + Math.abs(Math.sin(sp)) * 4.5;
          torsoLean = 0.72 * f;
          footR = { x: Math.sin(sp) * 34 * f, y: Math.min(0, -Math.cos(sp) * 18) };
          footL = { x: Math.sin(sp + Math.PI) * 34 * f, y: Math.min(0, -Math.cos(sp + Math.PI) * 18) };
          handRTarget = { x: 24 * f, y: 8 };
          handLTarget = { x: 20 * f, y: 12 };
          swordAngle = f === 1 ? -2.6 : Math.PI + 2.6;
        } else if (phase === 'lift') {
          // Smooth waist-wrap squat -> towering WWE German Suplex arching bridge!
          const lt = Math.max(0, Math.min(1, fighter.americanSuplexTimer / 1.05));
          if (lt < 0.38) {
            const grab = easeInOutCubic(lt / 0.38);
            hipHeight = lerp(34, 26, grab);
            torsoLean = lerp(0.32, 0.14, grab) * f;
            footL = { x: -22 * f, y: 0 };
            footR = { x: 24 * f, y: 0 };
            handRTarget = { x: 28 * f, y: lerp(12, 6, grab) };
            handLTarget = { x: 26 * f, y: lerp(14, 8, grab) };
            swordAngle = f === 1 ? -2.55 : Math.PI + 2.55;
          } else {
            const arch = easeInOutCubic((lt - 0.38) / 0.62);
            hipHeight = lerp(26, 48, Math.sin(arch * Math.PI * 0.85));
            torsoLean = lerp(0.14, -1.25, arch) * f;
            wholeBodyRotation = lerp(0, -1.18, arch) * f;
            footL = { x: -24 * f, y: 0 };
            footR = { x: 22 * f, y: 0 };
            handRTarget = { x: lerp(28, 12, arch) * f, y: lerp(6, -24, arch) };
            handLTarget = { x: lerp(26, 6, arch) * f, y: lerp(8, -22, arch) };
            swordAngle = f === 1 ? -2.4 : Math.PI + 2.4;
          }
        } else {
          // Phase 3 ('slam'): Impact bridge mat crunch -> athletic kip-up recovery!
          const st = Math.max(0, Math.min(1, fighter.americanSuplexTimer / 1.05));
          if (st < 0.42) {
            const impact = easeOutExpo(st / 0.42);
            hipHeight = lerp(36, 22, impact);
            torsoLean = -1.35 * f;
            wholeBodyRotation = lerp(-1.18, -1.38, impact) * f;
            footL = { x: -28 * f, y: 0 };
            footR = { x: 26 * f, y: 0 };
            handRTarget = { x: -16 * f, y: -14 };
            handLTarget = { x: -12 * f, y: -12 };
          } else {
            const kip = easeInOutCubic((st - 0.42) / 0.58);
            hipHeight = lerp(22, 42, kip);
            torsoLean = lerp(-1.35, 0.08, kip) * f;
            wholeBodyRotation = lerp(-1.38, 0, kip) * f;
            footL = { x: lerp(-28, -20, kip) * f, y: 0 };
            footR = { x: lerp(26, 22, kip) * f, y: 0 };
            handRTarget = { x: lerp(-16, 10, kip) * f, y: lerp(-14, -2, kip) };
            handLTarget = { x: lerp(-12, 22, kip) * f, y: lerp(-12, 8, kip) };
          }
          swordAngle = f === 1 ? -2.35 : Math.PI + 2.35;
        }
      }
    } else if (fighter.action === 'skill2') {
      if (isAwakened) {
        // Awakened Skill 2 (> NUCLEAR FREEDOM): Opens red briefcase, presses launch button, holds call-in stance!
        const openT = easeInOutCubic(Math.min(1, progress / 0.3));
        const pressT = progress > 0.3 ? easeOutExpo(Math.min(1, (progress - 0.3) / 0.16)) : 0;
        hipHeight = 39;
        torsoLean = lerp(0, -0.06, openT) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        // Left hand holds open red nuclear briefcase forward; right hand punches launch button!
        handLTarget = { x: 22 * f, y: 4 };
        handRTarget = { x: lerp(6, 24, pressT) * f, y: lerp(-14, 2, pressT) };
        swordAngle = f === 1 ? 0.52 : Math.PI - 0.52;
        headWhip = 0.08 * f * openT;
      } else {
        // Base Skill 2 (> STAR-SPANGLED SHIELD): Pulls shield from back, discus wind-up, hurls spinning, catches!
        if (progress < 0.34) {
          const w = easeInOutCubic(progress / 0.34);
          hipHeight = lerp(42, 34, w);
          torsoLean = lerp(0.06, -0.36, w) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 26 * f, y: 0 };
          handRTarget = { x: lerp(10, -28, w) * f, y: lerp(-2, 0, w) };
          handLTarget = { x: lerp(22, 18, w) * f, y: lerp(8, -2, w) };
          swordAngle = f === 1 ? -2.45 : Math.PI + 2.45;
        } else if (progress < 0.68) {
          const s = easeOutExpo((progress - 0.34) / 0.34);
          hipHeight = 35;
          hipOffsetX = lerp(-6, 16, s) * f;
          torsoLean = lerp(-0.36, 0.38, s) * f;
          footL = { x: -25 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: lerp(-28, 38, s) * f, y: lerp(0, -4, s) };
          handLTarget = { x: lerp(18, -16, s) * f, y: lerp(-2, 8, s) };
          swordAngle = f === 1 ? -2.4 : Math.PI + 2.4;
        } else {
          const r = easeInOutCubic((progress - 0.68) / 0.32);
          hipHeight = lerp(35, 42, r);
          hipOffsetX = lerp(16, 0, r) * f;
          torsoLean = lerp(0.38, 0.08, r) * f;
          footL = { x: -22 * f, y: 0 };
          footR = { x: lerp(34, 22, r) * f, y: 0 };
          handRTarget = { x: lerp(38, 22, r) * f, y: lerp(-4, 2, r) };
          handLTarget = { x: lerp(-16, 16, r) * f, y: lerp(8, 8, r) };
          swordAngle = f === 1 ? -2.35 : Math.PI + 2.35;
        }
      }
    }
  } else if (isStrength) {
    // ================= SUPER STRENGTH (APEX BRAWLER -> ADRENALINE OVERDRIVE) =================
    const isAwakened = fighter.awakeningTimer > 0;
    if (fighter.action === 'attack1') {
      if (isAwakened) {
        // Awakened M1-1: Savage Fury Wild Right Hook dragging target forward
        if (progress < 0.28) {
          const w = easeInOutCubic(progress / 0.28);
          hipHeight = lerp(38, 30, w);
          torsoLean = lerp(0.22, -0.3, w) * f;
          handRTarget = { x: lerp(24, -26, w) * f, y: lerp(2, 6, w) };
          handLTarget = { x: 18 * f, y: -4 };
        } else if (progress < 0.62) {
          const s = easeOutExpo((progress - 0.28) / 0.34);
          hipHeight = 31;
          hipOffsetX = lerp(-8, 22, s) * f;
          torsoLean = lerp(-0.3, 0.58, s) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: lerp(-26, 44, s) * f, y: lerp(6, -6, s) };
          handLTarget = { x: -18 * f, y: 10 };
        } else {
          const r = easeInOutCubic((progress - 0.62) / 0.38);
          hipHeight = lerp(31, 38, r);
          hipOffsetX = lerp(22, 0, r) * f;
          torsoLean = lerp(0.58, 0.2, r) * f;
          handRTarget = { x: lerp(44, 24, r) * f, y: lerp(-6, 2, r) };
          handLTarget = { x: lerp(-18, 14, r) * f, y: lerp(10, -4, r) };
        }
      } else {
        // Base M1-1: Chest-Caving Straight Punch (Anticipation coil -> Hip rotation + straight sternum drive -> Recoil)
        if (progress < 0.38) {
          const c = easeInOutCubic(progress / 0.38);
          hipHeight = lerp(40, 31, c);
          hipOffsetX = lerp(0, -14, c) * f;
          torsoLean = lerp(0.14, -0.34, c) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 24 * f, y: 0 };
          handRTarget = { x: lerp(24, -28, c) * f, y: lerp(5, 10, c) };
          handLTarget = { x: lerp(14, 24, c) * f, y: lerp(-4, -2, c) };
        } else if (progress < 0.64) {
          const s = easeOutExpo((progress - 0.38) / 0.26);
          hipHeight = 32;
          hipOffsetX = lerp(-14, 26, s) * f;
          torsoLean = lerp(-0.34, 0.52, s) * f;
          footL = { x: -32 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: lerp(-28, 46, s) * f, y: lerp(10, -2, s) };
          handLTarget = { x: lerp(24, -20, s) * f, y: lerp(-2, 12, s) };
        } else {
          const r = easeInOutCubic((progress - 0.64) / 0.36);
          hipHeight = lerp(32, 40, r);
          hipOffsetX = lerp(26, 0, r) * f;
          torsoLean = lerp(0.52, 0.14, r) * f;
          footL = { x: lerp(-32, -24, r) * f, y: 0 };
          footR = { x: lerp(34, 25, r) * f, y: 0 };
          handRTarget = { x: lerp(46, 24, r) * f, y: lerp(-2, 5, r) };
          handLTarget = { x: lerp(-20, 14, r) * f, y: lerp(12, -4, r) };
        }
      }
    } else if (fighter.action === 'attack2') {
      // Rib-Crushing Liver Hook (45° hip pivot, deep knee bend, rising left hook)
      if (progress < 0.36) {
        const c = easeInOutCubic(progress / 0.36);
        hipHeight = lerp(38, 25, c);
        hipOffsetX = lerp(0, -10, c) * f;
        torsoLean = lerp(0.14, 0.42, c) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 30 * f, y: 0 };
        handLTarget = { x: lerp(14, -22, c) * f, y: lerp(-4, 24, c) };
        handRTarget = { x: 18 * f, y: -4 };
      } else if (progress < 0.66) {
        const s = easeOutExpo((progress - 0.36) / 0.3);
        hipHeight = lerp(25, 38, s);
        hipOffsetX = lerp(-10, 22, s) * f;
        torsoLean = lerp(0.42, -0.18, s) * f;
        footL = { x: -26 * f, y: 0 };
        footR = { x: 34 * f, y: 0 };
        handLTarget = { x: lerp(-22, 42, s) * f, y: lerp(24, -14, s) };
        handRTarget = { x: -16 * f, y: 8 };
      } else {
        const r = easeInOutCubic((progress - 0.66) / 0.34);
        hipHeight = lerp(38, 40, r);
        hipOffsetX = lerp(22, 0, r) * f;
        torsoLean = lerp(-0.18, 0.14, r) * f;
        handLTarget = { x: lerp(42, 14, r) * f, y: lerp(-14, -4, r) };
        handRTarget = { x: lerp(-16, 24, r) * f, y: lerp(8, 5, r) };
      }
    } else if (fighter.action === 'attack3') {
      if (isAwakened) {
        // Awakened M1-3: Ferocious Rising Double-Fist Uppercut
        if (progress < 0.3) {
          const c = easeInOutCubic(progress / 0.3);
          hipHeight = lerp(38, 24, c);
          torsoLean = lerp(0.2, 0.46, c) * f;
          handRTarget = { x: 8 * f, y: 26 };
          handLTarget = { x: 4 * f, y: 24 };
        } else {
          const s = easeOutExpo(Math.min(1, (progress - 0.3) / 0.34));
          hipHeight = lerp(24, 46, s);
          torsoLean = lerp(0.46, -0.28, s) * f;
          handRTarget = { x: 36 * f, y: lerp(26, -32, s) };
          handLTarget = { x: 32 * f, y: lerp(24, -28, s) };
        }
      } else {
        // Base M1-3 Finisher: Double-Axe Handle Slam (Smooth upward leap -> Clasped overhead fists -> Violent downward floor smash!)
        if (progress < 0.34) {
          const rise = easeOutCubic(progress / 0.34);
          hipHeight = lerp(38, 66, rise);
          hipOffsetX = lerp(0, 12, rise) * f;
          torsoLean = lerp(0.14, -0.32, rise) * f;
          footL = { x: -16 * f, y: lerp(0, -18, rise) };
          footR = { x: 18 * f, y: lerp(0, -24, rise) };
          handRTarget = { x: lerp(24, 14, rise) * f, y: lerp(5, -36, rise) };
          handLTarget = { x: lerp(14, 10, rise) * f, y: lerp(-4, -36, rise) };
        } else if (progress < 0.62) {
          const slam = easeOutExpo((progress - 0.34) / 0.28);
          hipHeight = lerp(66, 22, slam);
          hipOffsetX = lerp(12, 26, slam) * f;
          torsoLean = lerp(-0.32, 0.78, slam) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 30 * f, y: 0 };
          handRTarget = { x: lerp(14, 34, slam) * f, y: lerp(-36, 30, slam) };
          handLTarget = { x: lerp(10, 30, slam) * f, y: lerp(-36, 30, slam) };
        } else {
          const rec = easeInOutCubic((progress - 0.62) / 0.38);
          hipHeight = lerp(22, 40, rec);
          hipOffsetX = lerp(26, 0, rec) * f;
          torsoLean = lerp(0.78, 0.14, rec) * f;
          footL = { x: lerp(-28, -24, rec) * f, y: 0 };
          footR = { x: lerp(30, 25, rec) * f, y: 0 };
          handRTarget = { x: lerp(34, 24, rec) * f, y: lerp(30, 5, rec) };
          handLTarget = { x: lerp(30, 14, rec) * f, y: lerp(30, -4, rec) };
        }
      }
    } else if (fighter.action === 'attack4') {
      // Awakened M1-4 Finisher: Collar-Grab Overhead Hoist & Violent Floor Slam Bounce!
      if (progress < 0.34) {
        const hoist = easeInOutCubic(progress / 0.34);
        hipHeight = lerp(38, 44, hoist);
        torsoLean = lerp(0.22, -0.26, hoist) * f;
        handRTarget = { x: lerp(24, 20, hoist) * f, y: lerp(2, -32, hoist) };
        handLTarget = { x: lerp(14, 18, hoist) * f, y: lerp(-4, -30, hoist) };
      } else if (progress < 0.64) {
        const slam = easeOutExpo((progress - 0.34) / 0.3);
        hipHeight = lerp(44, 21, slam);
        torsoLean = lerp(-0.26, 0.84, slam) * f;
        footL = { x: -30 * f, y: 0 };
        footR = { x: 34 * f, y: 0 };
        handRTarget = { x: lerp(20, 38, slam) * f, y: lerp(-32, 32, slam) };
        handLTarget = { x: lerp(18, 32, slam) * f, y: lerp(-30, 28, slam) };
      } else {
        const rec = easeInOutCubic((progress - 0.64) / 0.36);
        hipHeight = lerp(21, 38, rec);
        torsoLean = lerp(0.84, 0.22, rec) * f;
        handRTarget = { x: lerp(38, 24, rec) * f, y: lerp(32, 2, rec) };
        handLTarget = { x: lerp(32, 14, rec) * f, y: lerp(28, -4, rec) };
      }
    } else if (fighter.action === 'skill1') {
      const sp = fighter.strengthPhase;
      if (sp === 'knee_crouch') {
        // 0.0-0.45s: Low sprinter crouch pulling right fist far back behind hip
        const ct = easeInOutCubic(Math.min(1, fighter.strengthTimer / 0.45));
        hipHeight = lerp(40, 23, ct);
        torsoLean = lerp(0.14, 0.66, ct) * f;
        footL = { x: -32 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: lerp(24, -30, ct) * f, y: lerp(5, 16, ct) };
        handLTarget = { x: lerp(14, 26, ct) * f, y: lerp(-4, 18, ct) };
      } else if (sp === 'knee_sprint' || sp === 'ragdoll_sprint') {
        // Continuous physical high-speed sprint strides across arena floor!
        const cyc = fighter.gaitPhase * 1.55;
        hipHeight = 30 + Math.abs(Math.sin(cyc)) * 4.5;
        torsoLean = 0.72 * f;
        footR = { x: Math.sin(cyc) * 35 * f, y: Math.min(0, -Math.cos(cyc) * 20) };
        footL = { x: Math.sin(cyc + Math.PI) * 35 * f, y: Math.min(0, -Math.cos(cyc + Math.PI) * 20) };
        handRTarget = { x: Math.sin(cyc + Math.PI) * 28 * f, y: 10 };
        handLTarget = { x: Math.sin(cyc) * 28 * f, y: 10 };
      } else if (sp === 'knee_impact') {
        // Head clamp with both hands + violent upward right knee strike buried into victim chest/skull!
        const kt = Math.min(1, Math.max(0, fighter.strengthTimer));
        const drive = easeOutExpo(Math.min(1, kt / 0.28));
        hipHeight = lerp(34, 48, drive);
        torsoLean = lerp(0.38, -0.14, drive) * f;
        footL = { x: -16 * f, y: 0 };
        // Tuck right shin cleanly so IK drives kneeR far forward & high right into victim's ribs/head!
        footR = { x: lerp(20, 8, drive) * f, y: lerp(0, -34, drive) };
        handLTarget = { x: 28 * f, y: lerp(-10, -2, drive) };
        handRTarget = { x: 24 * f, y: lerp(-8, 2, drive) };
      } else if (sp === 'knee_recover') {
        // Smooth landing on one knee, then rising back to stance
        const rt = easeInOutCubic(Math.min(1, Math.max(0, fighter.strengthTimer)));
        if (rt < 0.45) {
          const drop = rt / 0.45;
          hipHeight = lerp(40, 22, drop);
          torsoLean = lerp(-0.1, 0.32, drop) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 24 * f, y: 0 };
          handRTarget = { x: 24 * f, y: 26 };
          handLTarget = { x: 12 * f, y: 14 };
        } else {
          const rise = (rt - 0.45) / 0.55;
          hipHeight = lerp(22, 40, rise);
          torsoLean = lerp(0.32, 0.14, rise) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 25 * f, y: 0 };
          handRTarget = { x: 24 * f, y: lerp(26, 5, rise) };
          handLTarget = { x: 14 * f, y: lerp(14, -4, rise) };
        }
      } else if (sp === 'ragdoll_slam') {
        // Awakened > SAVAGE RAGDOLL: exact synchronized whipAngle stored in fighter.strengthTimer (radians)
        const whipAngle = fighter.strengthTimer;
        const cosW = Math.cos(whipAngle);
        const sinW = Math.sin(whipAngle);
        hipHeight = 32 + Math.max(0, sinW) * 10;
        torsoLean = Math.max(-0.58, Math.min(0.58, cosW * 0.52)) * f;
        footL = { x: -26 * f, y: 0 };
        footR = { x: 26 * f, y: 0 };
        handRTarget = { x: cosW * 40 * f, y: -sinW * 38 + 4 };
        handLTarget = { x: cosW * 36 * f, y: -sinW * 36 + 6 };
      }
    } else if (fighter.action === 'skill2') {
      const sp = fighter.strengthPhase;
      if (sp === 'dozer_brace') {
        // 0.0-0.5s: Lower left shoulder forward, scrape rear foot back
        const bt = easeInOutCubic(Math.min(1, Math.max(0, fighter.strengthTimer)));
        hipHeight = lerp(40, 26, bt);
        torsoLean = lerp(0.14, 0.72, bt) * f;
        footL = { x: -34 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handLTarget = { x: 22 * f, y: 6 };
        handRTarget = { x: -24 * f, y: 12 };
      } else if (sp === 'dozer_charge') {
        // 0.5-1.7s: Unstoppable Bulldozer grounded shoulder tackle strides!
        const cyc = fighter.gaitPhase * 1.4;
        hipHeight = 27 + Math.abs(Math.sin(cyc)) * 3.5;
        torsoLean = 0.84 * f;
        footR = { x: Math.sin(cyc) * 32 * f, y: Math.min(0, -Math.cos(cyc) * 14) };
        footL = { x: Math.sin(cyc + Math.PI) * 32 * f, y: Math.min(0, -Math.cos(cyc + Math.PI) * 14) };
        handLTarget = { x: 26 * f, y: 2 };
        handRTarget = { x: -22 * f, y: 14 };
      } else if (sp === 'dozer_uppercut') {
        // Braking plant + skyward vaulting uppercut!
        const ut = Math.min(1, Math.max(0, fighter.strengthTimer));
        if (ut < 0.3) {
          const brake = ut / 0.3;
          hipHeight = lerp(27, 22, brake);
          torsoLean = lerp(0.84, 0.44, brake) * f;
          footL = { x: -26 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: 6 * f, y: 26 };
          handLTarget = { x: 18 * f, y: 10 };
        } else {
          const up = easeOutExpo((ut - 0.3) / 0.45);
          hipHeight = lerp(22, 48, up);
          torsoLean = lerp(0.44, -0.34, up) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 30 * f, y: lerp(0, -14, up) };
          handRTarget = { x: lerp(6, 36, up) * f, y: lerp(26, -38, up) };
          handLTarget = { x: -18 * f, y: 12 };
        }
      } else if (sp === 'apex_coil') {
        // Pre-hit 0.0-0.24s: Drops deep onto both knees, one hand braced on cracked stone floor like a coiled spring!
        const ct = easeInOutCubic(Math.min(1, Math.max(0, fighter.strengthTimer)));
        hipHeight = lerp(38, 17, ct);
        torsoLean = lerp(0.2, 0.88, ct) * f;
        footL = { x: -28 * f, y: 0 };
        footR = { x: 14 * f, y: 0 };
        handLTarget = { x: 26 * f, y: 30 };
        handRTarget = { x: -26 * f, y: 18 };
      } else if (sp === 'apex_sprint') {
        // Pre-hit 0.24-0.7s: Blistering ultra-low sprint across arena floor!
        const cyc = fighter.gaitPhase * 1.9;
        hipHeight = 25 + Math.abs(Math.sin(cyc)) * 3.5;
        torsoLean = 0.92 * f;
        footR = { x: Math.sin(cyc) * 38 * f, y: Math.min(0, -Math.cos(cyc) * 18) };
        footL = { x: Math.sin(cyc + Math.PI) * 38 * f, y: Math.min(0, -Math.cos(cyc + Math.PI) * 18) };
        handRTarget = { x: -28 * f, y: 12 };
        handLTarget = { x: 26 * f, y: 14 };
      } else if (sp === 'apex_kick') {
        // Act I (0.0-2.2s): Airborne Rib-Shattering Knee — leaps to victim height & drives right knee directly into torso!
        const kt = Math.min(1, Math.max(0, fighter.strengthTimer));
        const drive = easeOutExpo(Math.min(1, kt / 0.25));
        const landPrep = kt > 0.62 ? easeInOutCubic((kt - 0.62) / 0.38) : 0;
        hipHeight = lerp(lerp(42, 50, drive), 34, landPrep);
        torsoLean = lerp(lerp(0.28, -0.18, drive), 0.24, landPrep) * f;
        footL = { x: lerp(-18, -22, landPrep) * f, y: lerp(-10, 0, landPrep) };
        // Right shin tucked sharply so kneeR drives forward & directly into victim's mid-ribcage!
        footR = {
          x: lerp(lerp(18, 6, drive), 24, landPrep) * f,
          y: lerp(lerp(-6, -38, drive), 0, landPrep),
        };
        handLTarget = { x: lerp(26, 18, landPrep) * f, y: lerp(-8, 6, landPrep) };
        handRTarget = { x: lerp(lerp(14, -18, drive), -14, landPrep) * f, y: lerp(4, 10, landPrep) };
      } else if (sp === 'apex_fist_coil') {
        // Act II (2.2-4.5s): Crouched low right beside victim (45px), right fist coiled tightly beside hip vibrating with power!
        const ft = Math.min(1, Math.max(0, fighter.strengthTimer));
        const coilDepth = easeInOutCubic(Math.min(1, ft / 0.35));
        const tremor = Math.sin(worldTime * 54) * (0.8 + ft * 1.4);
        hipHeight = lerp(30, 22, coilDepth);
        torsoLean = lerp(0.18, -0.26, coilDepth) * f;
        footL = { x: -30 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        // Right fist pulled far back beside hip (smooth close-up focal point for knuckle pressure rings & air tears!)
        handRTarget = {
          x: lerp(-16, -32, coilDepth) * f + tremor,
          y: lerp(14, 18, coilDepth) + tremor * 0.45,
        };
        handLTarget = {
          x: lerp(20, 28, coilDepth) * f,
          y: lerp(-2, -8, coilDepth),
        };
      } else if (sp === 'apex_impact') {
        // Act III (4.5-6.5s): Steps forward and drives right fist physically into victim's head coordinates, then lowers smoking fist!
        const it = Math.min(1, Math.max(0, fighter.strengthTimer));
        if (it < 0.16) {
          // Explosive forward punch extension (0.0 -> 0.16 = 4.50s -> 4.82s)
          const ext = easeOutExpo(it / 0.16);
          hipHeight = lerp(22, 34, ext);
          torsoLean = lerp(-0.26, 0.48, ext) * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: lerp(28, 34, ext) * f, y: 0 };
          handRTarget = {
            x: lerp(-32, 42, ext) * f,
            y: lerp(18, -10, ext),
          };
          handLTarget = { x: lerp(28, -22, ext) * f, y: lerp(-8, 12, ext) };
        } else if (it < 0.56) {
          // Full-extension impact hold right inside victim's skull during 3x B&W impact frames & 0.45s X-Ray!
          hipHeight = 34;
          torsoLean = 0.48 * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: 42 * f, y: -10 };
          handLTarget = { x: -22 * f, y: 12 };
        } else {
          // Smooth follow-through lowering smoking fist back to neutral stance
          const lower = easeInOutCubic((it - 0.56) / 0.44);
          hipHeight = lerp(34, 40, lower);
          torsoLean = lerp(0.48, 0.14, lower) * f;
          footL = { x: lerp(-30, -24, lower) * f, y: 0 };
          footR = { x: lerp(34, 25, lower) * f, y: 0 };
          handRTarget = { x: lerp(42, 22, lower) * f, y: lerp(-10, 14, lower) };
          handLTarget = { x: lerp(-22, -14, lower) * f, y: lerp(12, 14, lower) };
        }
      }
    }
  } else if (isRealMan) {
    // ================= REAL MAN (STYLISH MARTIAL ARTIST -> UNBOTHERED GIGACHAD) =================
    const isAwk = fighter.awakeningTimer > 0;
    if (fighter.action === 'subskill') {
      // > SLICK BACK (2.0s): Stands calmly, left hand tucked in slacks pocket, right hand sweeps golden pocket comb back through hair in 3 smooth strokes!
      const t = Math.min(1, fighter.actionTime / Math.max(0.01, fighter.actionDuration));
      hipHeight = 44 + Math.sin(t * Math.PI * 2) * 1.2;
      torsoLean = -0.07 * f;
      footL = { x: -16 * f, y: 0 };
      footR = { x: 18 * f, y: 0 };
      // Left hand relaxed in pocket
      handLTarget = { x: -8 * f, y: 24 };
      if (t < 0.16) {
        // Pull golden comb smoothly from back pocket
        const p = easeInOutCubic(t / 0.16);
        handRTarget = { x: lerp(-12, 12, p) * f, y: lerp(24, -22, p) };
        headWhip = lerp(0, -0.06, p) * f;
      } else if (t < 0.86) {
        // 3 rhythmic slick-back comb strokes across top of head
        const strokeCycle = ((t - 0.16) / 0.7) * 3;
        const local = strokeCycle - Math.floor(strokeCycle);
        const sweep = easeInOutCubic(local < 0.72 ? local / 0.72 : 1 - (local - 0.72) / 0.28);
        handRTarget = {
          x: lerp(14, -12, sweep) * f,
          y: lerp(-25, -21, sweep),
        };
        headWhip = lerp(-0.04, -0.18, sweep) * f;
      } else {
        // Final "TING!" stylish pose: lowers comb with smug chin tilt
        const finish = easeOutCubic((t - 0.86) / 0.14);
        handRTarget = { x: lerp(-12, 18, finish) * f, y: lerp(-21, 6, finish) };
        headWhip = lerp(-0.18, -0.12, finish) * f;
      }
    } else if (fighter.action === 'attack1') {
      // Hit 1 (Wing Chun Snap Jab): Lead-foot step + hip/torso twist + tight straight jab peaking at 0.36
      if (progress < 0.2) {
        const t = easeInOutCubic(progress / 0.2);
        hipHeight = lerp(41, 34, t);
        hipOffsetX = lerp(0, -7, t) * f;
        torsoLean = lerp(0.08, -0.18, t) * f;
        headWhip = lerp(0, -0.1, t) * f;
        footL = { x: lerp(-19, -23, t) * f, y: 0 };
        footR = { x: lerp(21, 14, t) * f, y: lerp(0, -4, t) };
        handRTarget = { x: lerp(24, -12, t) * f, y: lerp(-2, 5, t) };
        handLTarget = { x: lerp(12, 26, t) * f, y: lerp(4, -8, t) };
      } else if (progress < 0.36) {
        const t = easeOutExpo((progress - 0.2) / 0.16);
        hipHeight = lerp(34, 38.5, t);
        hipOffsetX = lerp(-7, 13, t) * f;
        torsoLean = lerp(-0.18, 0.38, t) * f;
        headWhip = lerp(-0.1, 0.14, t) * f;
        footL = { x: lerp(-23, -27, t) * f, y: 0 };
        footR = { x: lerp(14, 34, t) * f, y: 0 };
        handRTarget = { x: lerp(-12, 48, t) * f, y: lerp(5, -8, t) };
        handLTarget = { x: lerp(26, -10, t) * f, y: lerp(-8, 9, t) };
      } else if (progress < 0.52) {
        const t = easeInOutCubic((progress - 0.36) / 0.16);
        hipHeight = lerp(38.5, 37.5, t);
        hipOffsetX = lerp(13, 9, t) * f;
        torsoLean = lerp(0.38, 0.28, t) * f;
        headWhip = lerp(0.14, 0.07, t) * f;
        footL = { x: -27 * f, y: 0 };
        footR = { x: 34 * f, y: 0 };
        handRTarget = { x: lerp(48, 43, t) * f, y: lerp(-8, -5, t) };
        handLTarget = { x: lerp(-10, -4, t) * f, y: 9 };
      } else {
        const t = easeInOutCubic((progress - 0.52) / 0.48);
        hipHeight = lerp(37.5, 41, t);
        hipOffsetX = lerp(9, 0, t) * f;
        torsoLean = lerp(0.28, 0.08, t) * f;
        headWhip = lerp(0.07, 0, t) * f;
        footL = { x: lerp(-27, -19, t) * f, y: 0 };
        footR = { x: lerp(34, 21, t) * f, y: 0 };
        handRTarget = { x: lerp(43, 24, t) * f, y: lerp(-5, -2, t) };
        handLTarget = { x: lerp(-4, 12, t) * f, y: lerp(9, 6, t) };
      }
    } else if (fighter.action === 'attack2') {
      // Hit 2 (Whip Roundhouse Kick): Heel pivot + deep counterbalance lean + crescent kick peaking at 0.36
      if (progress < 0.2) {
        const t = easeInOutCubic(progress / 0.2);
        hipHeight = lerp(41, 36, t);
        hipOffsetX = lerp(0, -5, t) * f;
        torsoLean = lerp(0.08, -0.32, t) * f;
        headWhip = lerp(0, -0.14, t) * f;
        footL = { x: lerp(-19, -6, t) * f, y: 0 };
        footR = { x: lerp(21, -16, t) * f, y: lerp(0, -30, t) };
        handRTarget = { x: lerp(24, -14, t) * f, y: lerp(-2, 11, t) };
        handLTarget = { x: lerp(12, 22, t) * f, y: lerp(6, -12, t) };
      } else if (progress < 0.36) {
        const t = easeOutExpo((progress - 0.2) / 0.16);
        hipHeight = lerp(36, 42, t);
        hipOffsetX = lerp(-5, 11, t) * f;
        torsoLean = lerp(-0.32, -0.52, t) * f;
        wholeBodyRotation = lerp(0, -0.1, t) * f;
        headWhip = lerp(-0.14, 0.16, t) * f;
        footL = { x: -6 * f, y: 0 };
        footR = {
          x: lerp(-16, 51, t) * f,
          y: lerp(-30, -49, t) - Math.sin(t * Math.PI) * 9,
        };
        handRTarget = { x: lerp(-14, -27, t) * f, y: lerp(11, 15, t) };
        handLTarget = { x: lerp(22, 10, t) * f, y: lerp(-12, -14, t) };
      } else if (progress < 0.52) {
        const t = easeInOutCubic((progress - 0.36) / 0.16);
        hipHeight = lerp(42, 40.5, t);
        hipOffsetX = lerp(11, 6, t) * f;
        torsoLean = lerp(-0.52, -0.4, t) * f;
        wholeBodyRotation = lerp(-0.1, -0.05, t) * f;
        headWhip = lerp(0.16, 0.08, t) * f;
        footL = { x: -6 * f, y: 0 };
        footR = { x: lerp(51, 44, t) * f, y: lerp(-49, -40, t) };
        handRTarget = { x: lerp(-27, -21, t) * f, y: 14 };
        handLTarget = { x: 11 * f, y: -11 };
      } else {
        const t = easeInOutCubic((progress - 0.52) / 0.48);
        hipHeight = lerp(40.5, 41, t);
        hipOffsetX = lerp(6, 0, t) * f;
        torsoLean = lerp(-0.4, 0.08, t) * f;
        wholeBodyRotation = lerp(-0.05, 0, t) * f;
        headWhip = lerp(0.08, 0, t) * f;
        footL = { x: lerp(-6, -19, t) * f, y: 0 };
        footR = { x: lerp(44, 21, t) * f, y: lerp(-40, 0, t) };
        handRTarget = { x: lerp(-21, 24, t) * f, y: lerp(14, -2, t) };
        handLTarget = { x: lerp(11, 12, t) * f, y: lerp(-11, 6, t) };
      }
    } else if (fighter.action === 'attack3') {
      // Hit 3 (Clinched Rising Knee): Inward lunge driving both hands down as rear knee rockets up at 0.36
      if (progress < 0.2) {
        const t = easeInOutCubic(progress / 0.2);
        hipHeight = lerp(41, 31, t);
        hipOffsetX = lerp(0, 6, t) * f;
        torsoLean = lerp(0.08, 0.4, t) * f;
        headWhip = lerp(0, 0.14, t) * f;
        footL = { x: lerp(-19, -12, t) * f, y: 0 };
        footR = { x: lerp(21, -8, t) * f, y: lerp(0, -10, t) };
        handRTarget = { x: lerp(24, 41, t) * f, y: lerp(-2, -21, t) };
        handLTarget = { x: lerp(12, 37, t) * f, y: lerp(6, -17, t) };
      } else if (progress < 0.36) {
        const t = easeOutExpo((progress - 0.2) / 0.16);
        hipHeight = lerp(31, 47, t);
        hipOffsetX = lerp(6, 15, t) * f;
        torsoLean = lerp(0.4, -0.28, t) * f;
        headWhip = lerp(0.14, -0.14, t) * f;
        footL = { x: -8 * f, y: 0 };
        footR = { x: lerp(-8, 39, t) * f, y: lerp(-10, -45, t) };
        handRTarget = { x: lerp(41, 6, t) * f, y: lerp(-21, 16, t) };
        handLTarget = { x: lerp(37, 2, t) * f, y: lerp(-17, 18, t) };
      } else if (progress < 0.52) {
        const t = easeInOutCubic((progress - 0.36) / 0.16);
        hipHeight = lerp(47, 43, t);
        hipOffsetX = lerp(15, 8, t) * f;
        torsoLean = lerp(-0.28, -0.16, t) * f;
        headWhip = lerp(-0.14, -0.06, t) * f;
        footL = { x: -8 * f, y: 0 };
        footR = { x: lerp(39, 34, t) * f, y: lerp(-45, -36, t) };
        handRTarget = { x: lerp(6, 12, t) * f, y: lerp(16, 11, t) };
        handLTarget = { x: lerp(2, 8, t) * f, y: lerp(18, 12, t) };
      } else {
        const t = easeInOutCubic((progress - 0.52) / 0.48);
        hipHeight = lerp(43, 41, t);
        hipOffsetX = lerp(8, 0, t) * f;
        torsoLean = lerp(-0.16, 0.08, t) * f;
        headWhip = lerp(-0.06, 0, t) * f;
        footL = { x: lerp(-8, -19, t) * f, y: 0 };
        footR = { x: lerp(34, 21, t) * f, y: lerp(-36, 0, t) };
        handRTarget = { x: lerp(12, 24, t) * f, y: lerp(11, -2, t) };
        handLTarget = { x: lerp(8, 12, t) * f, y: lerp(12, 6, t) };
      }
    } else if (fighter.action === 'attack4') {
      // Hit 4 (360° Spinning Heel Finisher): Full 360° body rotation + blazing downward heel slam peaking at 0.44!
      const amp = isAwk ? 1.12 : 1.0;
      if (progress < 0.18) {
        const t = easeInOutCubic(progress / 0.18);
        hipHeight = lerp(41, 33, t);
        hipOffsetX = lerp(0, -11, t) * f;
        torsoLean = lerp(0.08, 0.34, t) * f;
        headWhip = lerp(0, -0.18, t) * f;
        footL = { x: lerp(-19, -7, t) * f, y: 0 };
        footR = { x: lerp(21, -20, t) * f, y: lerp(0, -22, t) };
        handRTarget = { x: lerp(24, -20, t) * f, y: lerp(-2, 10, t) };
        handLTarget = { x: lerp(12, 24, t) * f, y: lerp(6, -9, t) };
      } else if (progress < 0.44) {
        const spinT = (progress - 0.18) / 0.26;
        const spinEase = easeInOutCubic(spinT);
        const spinTheta = spinEase * Math.PI * 2;
        const spinCos = Math.cos(spinTheta);
        const spinSin = Math.sin(spinTheta);
        const riseArc = Math.sin(spinT * Math.PI);
        hipHeight = lerp(33, 45 * amp, easeOutExpo(spinT)) + riseArc * 5;
        hipOffsetX = lerp(-11, 16, easeOutExpo(spinT)) * f;
        // Full 360° visual torso whip & counterbalance
        torsoLean = (lerp(0.34, -0.54, spinEase) + spinSin * 0.22) * f;
        wholeBodyRotation = (lerp(0, -0.26 * amp, easeOutExpo(spinT)) - riseArc * 0.18) * f;
        headWhip = (lerp(-0.18, 0.18, spinEase) + spinSin * 0.15) * f;
        footL = { x: (-7 + spinSin * 6) * f, y: -riseArc * 7 };
        if (spinT < 0.55) {
          // Back-spin sweep: leg whips behind and vaults high overhead
          const u = spinT / 0.55;
          footR = {
            x: lerp(-20, -34, Math.sin(u * Math.PI * 0.5)) * f + u * 26 * f,
            y: lerp(-22, -66 * amp, easeOutCubic(u)),
          };
        } else {
          // Blazing heel chop crashing forward-down onto opponent at 0.44!
          const u = easeOutExpo((spinT - 0.55) / 0.45);
          footR = {
            x: lerp(-8, 56 * amp, u) * f,
            y: lerp(-66 * amp, -40 * amp, u),
          };
        }
        // Arms wrap 360° through spinCos for true full-body rotational momentum
        handRTarget = {
          x: (-20 * spinCos - 12 * (1 - spinT)) * f,
          y: 8 + spinSin * 12,
        };
        handLTarget = {
          x: (22 * spinCos + 6 * spinT) * f,
          y: -10 - spinSin * 10,
        };
      } else if (progress < 0.58) {
        const t = easeInOutCubic((progress - 0.44) / 0.14);
        hipHeight = lerp(45 * amp, 41, t);
        hipOffsetX = lerp(16, 10, t) * f;
        torsoLean = lerp(-0.54, -0.38, t) * f;
        wholeBodyRotation = lerp(-0.26 * amp, -0.12, t) * f;
        headWhip = lerp(0.18, 0.08, t) * f;
        footL = { x: -7 * f, y: 0 };
        footR = {
          x: lerp(56 * amp, 47, t) * f,
          y: lerp(-40 * amp, -26, t),
        };
        handRTarget = { x: -28 * f, y: 12 };
        handLTarget = { x: 18 * f, y: -12 };
      } else {
        const t = easeInOutCubic((progress - 0.58) / 0.42);
        hipHeight = lerp(41, 41, t);
        hipOffsetX = lerp(10, 0, t) * f;
        torsoLean = lerp(-0.38, 0.08, t) * f;
        wholeBodyRotation = lerp(-0.12, 0, t) * f;
        headWhip = lerp(0.08, 0, t) * f;
        footL = { x: lerp(-7, -19, t) * f, y: 0 };
        footR = { x: lerp(47, 21, t) * f, y: lerp(-26, 0, t) };
        handRTarget = { x: lerp(-28, 24, t) * f, y: lerp(12, -2, t) };
        handLTarget = { x: lerp(18, 12, t) * f, y: lerp(-12, 6, t) };
      }
    } else if (fighter.action === 'skill1' || fighter.action === 'skill2') {
      const ph = fighter.realManPhase;
      const pt = fighter.realManTimer;
      if (ph === 'flash_glare_windup') {
        // Two fingers smoothly lift to sunglasses rim, lowering them slightly with chin angled down
        const t = easeInOutCubic(pt);
        hipHeight = 43;
        torsoLean = lerp(0.06, 0.14, t) * f;
        headWhip = lerp(0, 0.12, t) * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(20, 11, t) * f, y: lerp(2, -22, t) };
        handLTarget = { x: -10 * f, y: 22 };
      } else if (ph === 'flash_glare_beam') {
        // Sharp dramatic chin-up glare release!
        const t = easeOutExpo(Math.min(1, pt * 1.8));
        hipHeight = 44;
        torsoLean = lerp(0.14, -0.06, t) * f;
        headWhip = lerp(0.12, -0.08, t) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: lerp(11, 14, t) * f, y: lerp(-22, -19, t) };
        handLTarget = { x: -10 * f, y: 22 };
      } else if (ph === 'selfie_throw') {
        // Smooth windup & frisbee flick throwing spinning sunglasses disc
        const wind = Math.min(1, pt / 0.34);
        const snap = pt > 0.34 ? easeOutExpo(Math.min(1, (pt - 0.34) / 0.36)) : 0;
        hipHeight = pt <= 0.34 ? lerp(42, 36, wind) : lerp(36, 42, snap);
        torsoLean = pt <= 0.34 ? lerp(0.08, -0.28, wind) * f : lerp(-0.28, 0.34, snap) * f;
        footL = { x: -22 * f, y: 0 };
        footR = { x: 25 * f, y: 0 };
        handRTarget =
          pt <= 0.34
            ? { x: lerp(14, -22, wind) * f, y: lerp(-18, -14, wind) }
            : { x: lerp(-22, 46, snap) * f, y: lerp(-14, -10, snap) };
        handLTarget = { x: lerp(12, -14, snap) * f, y: 8 };
      } else if (ph === 'selfie_dash') {
        // Continuous velocity sprint forward with Math.sin leg stride!
        const p = fighter.gaitPhase * 1.2;
        hipHeight = 34 + Math.abs(Math.sin(p)) * 4.5;
        torsoLean = 0.56 * f;
        footR = { x: Math.sin(p) * 34 * f, y: Math.min(0, -Math.cos(p) * 19) };
        footL = { x: Math.sin(p + Math.PI) * 34 * f, y: Math.min(0, -Math.cos(p + Math.PI) * 19) };
        handRTarget = { x: Math.sin(p + Math.PI) * 24 * f, y: 8 };
        handLTarget = { x: Math.sin(p) * 24 * f, y: 6 };
      } else if (ph === 'selfie_punch') {
        // Crisp stunning straight punch right in front of opponent!
        const snap = easeOutExpo(Math.min(1, pt / 0.42));
        hipHeight = lerp(36, 40, snap);
        hipOffsetX = lerp(-4, 12, snap) * f;
        torsoLean = lerp(-0.18, 0.36, snap) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        handRTarget = { x: lerp(-8, 46, snap) * f, y: lerp(4, -8, snap) };
        handLTarget = { x: -12 * f, y: 10 };
      } else if (ph === 'selfie_snap') {
        // Turns back slightly toward stunned opponent, extends phone forward-up & flashes peace sign!
        const t = easeInOutCubic(Math.min(1, pt * 1.4));
        hipHeight = 43;
        torsoLean = -0.14 * f;
        headWhip = -0.16 * f;
        footL = { x: -16 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        // Right arm holds smartphone out in front/away from victim for selfie angle
        handRTarget = { x: lerp(12, -32, t) * f, y: lerp(12, -24, t) };
        // Left hand pops crisp peace sign near sunglasses/cheek
        handLTarget = { x: lerp(-10, -14, t) * f, y: lerp(10, -14, t) };
      } else if (ph === 'selfie_flurry') {
        // Spins around firing rapid one-handed punch flurry with left hand while right hand casually holds smartphone up!
        const punchCycle = Math.sin(worldTime * 46);
        const extend = Math.max(0, punchCycle);
        hipHeight = 38 + Math.abs(punchCycle) * 2;
        hipOffsetX = (4 + extend * 8) * f;
        torsoLean = (0.24 + extend * 0.14) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        // Left hand pumps fast punches forward
        handLTarget = { x: (14 + extend * 36) * f, y: -6 + Math.cos(worldTime * 38) * 10 };
        // Right hand stays casually raised holding phone safely to the side
        handRTarget = { x: -22 * f, y: -18 + Math.sin(worldTime * 12) * 2 };
      } else if (ph === 'selfie_kick') {
        // Stylish launching kick finishing Selfie Beatdown!
        const snap = easeOutExpo(Math.min(1, pt / 0.42));
        hipHeight = lerp(38, 42, snap);
        torsoLean = lerp(0.18, -0.44, snap) * f;
        footL = { x: -12 * f, y: 0 };
        footR = { x: lerp(16, 50, snap) * f, y: lerp(-8, -44, snap) };
        handRTarget = { x: -24 * f, y: -12 };
        handLTarget = { x: 14 * f, y: 8 };
      } else if (ph === 'air_flick') {
        // Flicks sunglasses high into the sky!
        const t = easeOutExpo(Math.min(1, pt * 1.7));
        hipHeight = 43;
        torsoLean = lerp(0.06, -0.18, t) * f;
        headWhip = -0.22 * t * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(12, 22, t) * f, y: lerp(-18, -42, t) };
        handLTarget = { x: -10 * f, y: 20 };
      } else if (ph === 'air_flash1') {
        // Low coiled arrival pose behind target after camera flash!
        hipHeight = 32;
        torsoLean = 0.36 * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: -18 * f, y: 12 };
        handLTarget = { x: 18 * f, y: 8 };
      } else if (ph === 'air_kickup') {
        // Explosive rising sky-kick launching target upward toward falling glasses!
        const snap = easeOutExpo(Math.min(1, pt / 0.45));
        hipHeight = lerp(32, 46, snap);
        torsoLean = lerp(0.32, -0.46, snap) * f;
        footL = { x: -10 * f, y: 0 };
        footR = { x: lerp(8, 44, snap) * f, y: lerp(-6, -54, snap) };
        handRTarget = { x: -24 * f, y: 14 };
        handLTarget = { x: 16 * f, y: -12 };
      } else if (ph === 'air_flash2') {
        // Airborne arrival poised right under falling sunglasses
        hipHeight = 44;
        torsoLean = -0.12 * f;
        footL = { x: -14 * f, y: -12 };
        footR = { x: 16 * f, y: -18 };
        handLTarget = { x: 14 * f, y: -26 };
        handRTarget = { x: -16 * f, y: 16 };
      } else if (ph === 'air_catch_uppercut') {
        // Catches sunglasses smoothly onto face with left hand & explodes upward with devastating right uppercut!
        const snap = easeOutExpo(Math.min(1, pt / 0.42));
        hipHeight = lerp(40, 48, snap);
        torsoLean = lerp(0.2, -0.28, snap) * f;
        headWhip = -0.18 * snap * f;
        footL = { x: -14 * f, y: -10 };
        footR = { x: 18 * f, y: -22 };
        // Left hand smoothly places caught sunglasses onto face
        handLTarget = { x: lerp(18, 10, snap) * f, y: lerp(-30, -22, snap) };
        // Right fist rockets skyward in an Alan Becker rising uppercut!
        handRTarget = { x: lerp(-12, 34, snap) * f, y: lerp(18, -46, snap) };
      } else if (ph === 'lambo_glare') {
        // Intimidating glare right before smoke vanish
        hipHeight = 44;
        torsoLean = 0.1 * f;
        headWhip = 0.12 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: 12 * f, y: -20 };
        handLTarget = { x: -10 * f, y: 22 };
      } else if (ph === 'lambo_vanish') {
        hipHeight = 42;
        footL = { x: -14 * f, y: 0 };
        footR = { x: 14 * f, y: 0 };
        handRTarget = { x: 14 * f, y: 10 };
        handLTarget = { x: -14 * f, y: 10 };
      } else if (ph === 'lambo_ram' || ph === 'stampede_drive' || ph === 'stampede_return') {
        // Seated coolly behind Lamborghini steering wheel!
        hipHeight = 34;
        torsoLean = -0.12 * f;
        footL = { x: 12 * f, y: -4 };
        footR = { x: 22 * f, y: -2 };
        handRTarget = { x: 24 * f, y: -6 };
        handLTarget = { x: 18 * f, y: -8 };
      } else if (ph === 'lambo_exit' || ph === 'stampede_exit') {
        // Steps smoothly out of Lamborghini into golden red-carpet aura pose!
        const t = easeOutCubic(Math.min(1, pt * 1.4));
        hipHeight = lerp(36, 44, t);
        torsoLean = lerp(0.14, -0.08, t) * f;
        headWhip = -0.1 * t * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handLTarget = { x: -10 * f, y: 22 };
        handRTarget = { x: lerp(10, 22, t) * f, y: lerp(8, -14, t) };
      } else if (ph === 'paparazzi_pose' || ph === 'paparazzi_barrage') {
        // Smooth hair-slick runway celebrity pose while fan photographers blast flashes behind him!
        const sway = Math.sin(worldTime * 4.2) * 1.6;
        hipHeight = 44;
        torsoLean = -0.1 * f;
        headWhip = -0.12 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handLTarget = { x: -10 * f, y: 22 };
        handRTarget = { x: 14 * f, y: -22 + sway };
      } else if (ph === 'aura_walk_stance' || ph === 'aura_walk_stride') {
        // Commanding slow steady red-carpet power walk emitting sonic golden pressure rings!
        const p = fighter.gaitPhase * 0.72;
        hipHeight = 44 + Math.abs(Math.sin(p)) * 2.2;
        torsoLean = -0.08 * f;
        headWhip = -0.12 * f;
        footR = { x: Math.sin(p) * 23 * f, y: Math.min(0, -Math.cos(p) * 10) };
        footL = { x: Math.sin(p + Math.PI) * 23 * f, y: Math.min(0, -Math.cos(p + Math.PI) * 10) };
        // Both hands coolly tucked inside blazer/slacks pockets
        handLTarget = { x: -9 * f, y: 23 };
        handRTarget = { x: 9 * f, y: 23 };
      } else if (ph === 'stampede_summon') {
        // Confident upward finger snap summoning black-and-gold Lamborghini!
        const t = easeOutExpo(Math.min(1, pt * 1.8));
        hipHeight = 44;
        torsoLean = -0.06 * f;
        headWhip = -0.1 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handLTarget = { x: -10 * f, y: 22 };
        handRTarget = { x: lerp(14, 24, t) * f, y: lerp(8, -32, t) };
      } else if (ph === 'z_photo') {
        // Raises smartphone snapping a crisp photo of opponent!
        const t = easeOutCubic(Math.min(1, pt * 1.8));
        hipHeight = 43;
        torsoLean = 0.08 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(14, 34, t) * f, y: lerp(8, -16, t) };
        handLTarget = { x: lerp(-8, 22, t) * f, y: lerp(16, -12, t) };
      } else if (ph === 'z_feed') {
        // Coolly scrolling/typing on smartphone while "Z" cancel storm floods down!
        const tap = Math.sin(worldTime * 18) * 2.0;
        hipHeight = 44;
        torsoLean = -0.05 * f;
        headWhip = 0.14 * f;
        footL = { x: -17 * f, y: 0 };
        footR = { x: 19 * f, y: 0 };
        handLTarget = { x: 20 * f, y: -2 };
        handRTarget = { x: 23 * f, y: -4 + tap };
      } else if (ph === 'z_sniper_slowmo' || ph === 'z_sniper_boom') {
        // Lowers smartphone & crosses arms unbothered as red sniper laser locks onto opponent!
        hipHeight = 44;
        torsoLean = -0.09 * f;
        headWhip = ph === 'z_sniper_boom' ? -0.14 * f : -0.06 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: -6 * f, y: 4 };
        handLTarget = { x: 12 * f, y: 2 };
      } else if (ph === 'dogpile_stance') {
        // Fearless open-blazer invitation stance (counter armed!)
        const pulse = Math.sin(worldTime * 4.4) * 1.5;
        hipHeight = 44 + pulse * 0.35;
        torsoLean = -0.12 * f;
        headWhip = -0.14 * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: 26 * f, y: 6 + pulse * 0.5 };
        handLTarget = { x: -20 * f, y: 8 - pulse * 0.4 };
      } else if (ph === 'dogpile_parry') {
        // Effortless one-handed deflect & open-palm shove slamming opponent flat onto floor!
        const snap = easeOutExpo(Math.min(1, pt / 0.45));
        hipHeight = lerp(42, 39, snap);
        torsoLean = lerp(-0.14, 0.32, snap) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        handRTarget = { x: lerp(10, 46, snap) * f, y: lerp(-8, 10, snap) };
        handLTarget = { x: -12 * f, y: 22 };
      } else if (ph === 'dogpile_mob') {
        // Calmly crosses arms & watches rabid fan mob dogpile opponent!
        hipHeight = 44;
        torsoLean = -0.08 * f;
        headWhip = -0.08 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: -6 * f, y: 4 };
        handLTarget = { x: 12 * f, y: 2 };
      }
    }
  } else if (isPhysicist) {
    const t = fighter.actionTime;
    const tag = fighter.physicistSkillTag ?? 'none';
    const hitActive = Boolean(fighter.physicistHitActive);

    if (fighter.action === 'attack1') {
      if (progress < 0.32) {
        const k = easeInOutCubic(progress / 0.32);
        hipHeight = 42;
        torsoLean = lerp(-0.04, -0.18, k) * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(22, -16, k) * f, y: -6 };
        handLTarget = { x: -14 * f, y: 14 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.32) / 0.28));
        hipHeight = 40;
        hipOffsetX = lerp(-4, 16, snap) * f;
        torsoLean = lerp(-0.18, 0.28, snap) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: lerp(-16, 44, snap) * f, y: -8 };
        handLTarget = { x: -18 * f, y: 12 };
      }
    } else if (fighter.action === 'attack2') {
      if (progress < 0.34) {
        const k = easeInOutCubic(progress / 0.34);
        hipHeight = 41;
        torsoLean = lerp(0.1, -0.22, k) * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(20, -22, k) * f, y: 2 };
        handLTarget = { x: 16 * f, y: -6 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.34) / 0.28));
        hipHeight = 40;
        hipOffsetX = lerp(-6, 18, snap) * f;
        torsoLean = lerp(-0.22, 0.32, snap) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 26 * f, y: 0 };
        handRTarget = { x: lerp(-22, 46, snap) * f, y: -12 };
        handLTarget = { x: -20 * f, y: 8 };
      }
    } else if (fighter.action === 'attack3') {
      if (progress < 0.34) {
        const k = easeInOutCubic(progress / 0.34);
        hipHeight = lerp(42, 34, k);
        torsoLean = lerp(0.08, 0.24, k) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: 14 * f, y: lerp(0, 26, k) };
        handLTarget = { x: -16 * f, y: 12 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.34) / 0.28));
        hipHeight = lerp(34, 44, snap);
        hipOffsetX = lerp(0, 18, snap) * f;
        torsoLean = lerp(0.24, -0.14, snap) * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: lerp(14, 38, snap) * f, y: lerp(26, -34, snap) };
        handLTarget = { x: -18 * f, y: 10 };
      }
    } else if (fighter.action === 'attack4') {
      if (progress < 0.36) {
        const k = easeInOutCubic(progress / 0.36);
        hipHeight = lerp(42, 35, k);
        hipOffsetX = lerp(0, -14, k) * f;
        torsoLean = lerp(0.05, -0.26, k) * f;
        footL = { x: -22 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(20, -24, k) * f, y: 0 };
        handLTarget = { x: 18 * f, y: -4 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
        hipHeight = lerp(35, 39, snap);
        hipOffsetX = lerp(-14, 24, snap) * f;
        torsoLean = lerp(-0.26, 0.42, snap) * f;
        footL = { x: -26 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        handRTarget = { x: lerp(-24, 52, snap) * f, y: -6 };
        handLTarget = { x: -22 * f, y: 10 };
      }
    } else if (fighter.action === 'skill1' || fighter.action === 'skill2') {
      // Reactive Phase-Driven Rig (100% synced to real simulation state, zero blind timer poses!)
      const ph = fighter.physicistPhase ?? 'none';
      const pt = fighter.physicistPhaseTime ?? 0;

      if (ph === 'whiff_recover' || ph === 'block_recover') {
        const rec = easeOutExpo(Math.min(1, pt / 0.35));
        hipHeight = lerp(40, 43, rec);
        hipOffsetX = lerp(-8, 0, rec) * f;
        torsoLean = lerp(-0.18, 0.0, rec) * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(30, 20, rec) * f, y: lerp(-8, -2, rec) };
        handLTarget = { x: -15 * f, y: 16 };
      } else if (ph === 's1_snap') {
        const p = easeOutExpo(Math.min(1, pt / 0.25));
        hipHeight = 44;
        torsoLean = -0.06 * f;
        footL = { x: -16 * f, y: 0 };
        footR = { x: 18 * f, y: 0 };
        handRTarget = { x: lerp(20, 34, p) * f, y: lerp(-4, -34, p) };
        handLTarget = { x: -14 * f, y: 18 };
      } else if (ph === 's1_pull') {
        const pullPulse = Math.sin(worldTime * 11) * 3.5;
        hipHeight = 42;
        torsoLean = 0.08 * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: (40 - pullPulse) * f, y: -12 };
        handLTarget = { x: -16 * f, y: 14 };
      } else if (ph === 's1_charge') {
        const coil = easeInOutCubic(Math.min(1, pt / 0.42));
        const vibe = Math.sin(worldTime * 22) * 1.8;
        hipHeight = lerp(42, 36, coil);
        hipOffsetX = lerp(0, -14, coil) * f;
        torsoLean = lerp(0.08, -0.28, coil) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: (lerp(36, -28, coil) + vibe) * f, y: -4 };
        handLTarget = { x: 24 * f, y: -8 };
      } else if (ph === 's1_punch') {
        const snap = easeOutExpo(Math.min(1, pt / 0.14));
        hipHeight = lerp(36, 39, snap);
        hipOffsetX = lerp(-14, 26, snap) * f;
        torsoLean = lerp(-0.28, 0.44, snap) * f;
        footL = { x: -26 * f, y: 0 };
        footR = { x: 30 * f, y: 0 };
        handRTarget = { x: lerp(-28, 54, snap) * f, y: -8 };
        handLTarget = { x: -22 * f, y: 10 };
      } else if (ph === 's1_recover' || ph === 's2_recover' || ph === 'u1_recover' || ph === 'u2_recover' || ph === 'u12_recover') {
        const rec = easeInOutCubic(Math.min(1, pt / 0.35));
        hipHeight = lerp(39, 43, rec);
        hipOffsetX = lerp(18, 0, rec) * f;
        torsoLean = lerp(0.32, -0.02, rec) * f;
        footL = { x: lerp(-24, -16, rec) * f, y: 0 };
        footR = { x: lerp(26, 18, rec) * f, y: 0 };
        handRTarget = { x: lerp(48, 22, rec) * f, y: lerp(-8, -4, rec) };
        handLTarget = { x: lerp(-20, -14, rec) * f, y: lerp(10, 18, rec) };
      } else if (ph === 's2_aim') {
        const aim = easeOutExpo(Math.min(1, pt / 0.25));
        hipHeight = 41;
        torsoLean = lerp(0, 0.12, aim) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: lerp(20, 46, aim) * f, y: -8 };
        handLTarget = { x: -16 * f, y: 14 };
      } else if (ph === 's2_dash') {
        hipHeight = 35;
        hipOffsetX = 16 * f;
        torsoLean = 0.56 * f;
        footL = { x: -30 * f, y: -6 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: 48 * f, y: -2 };
        handLTarget = { x: -26 * f, y: 10 };
      } else if (ph === 's2_hold') {
        const pulse = Math.sin(worldTime * 18) * 2;
        hipHeight = 38;
        hipOffsetX = 12 * f;
        torsoLean = 0.34 * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: (48 + pulse) * f, y: -4 };
        handLTarget = { x: -20 * f, y: 12 };
      } else if (ph === 's2_detonate') {
        const boom = easeOutExpo(Math.min(1, pt / 0.15));
        hipHeight = 39;
        hipOffsetX = lerp(12, 22, boom) * f;
        torsoLean = lerp(0.34, 0.44, boom) * f;
        footL = { x: -26 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        handRTarget = { x: lerp(48, 54, boom) * f, y: -6 };
        handLTarget = { x: -24 * f, y: 10 };
      } else if (ph === 'u1_probe') {
        const ext = easeOutExpo(Math.min(1, pt / 0.25));
        hipHeight = 42;
        torsoLean = lerp(0, 0.24, ext) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: lerp(18, 48, ext) * f, y: -12 };
        handLTarget = { x: -16 * f, y: 14 };
      } else if (ph === 'u1_bh_form') {
        const p = easeOutExpo(Math.min(1, pt / 0.35));
        hipHeight = 44;
        torsoLean = -0.1 * f;
        footL = { x: -16 * f, y: 0 };
        footR = { x: 18 * f, y: 0 };
        handRTarget = { x: lerp(24, 18, p) * f, y: lerp(-12, -46, p) };
        handLTarget = { x: -14 * f, y: 16 };
      } else if (ph === 'u1_lift_accrete' || ph === 'u12_pull_sphere' || ph === 'u12_fusion') {
        const sway = Math.sin(worldTime * 4) * 3;
        hipHeight = 44;
        torsoLean = -0.08 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: 28 * f, y: -38 + sway };
        handLTarget = { x: -22 * f, y: -32 - sway };
      } else if (ph === 'u1_reentry') {
        const drop = easeOutExpo(Math.min(1, pt / 0.35));
        hipHeight = lerp(44, 38, drop);
        torsoLean = lerp(-0.08, 0.26, drop) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: lerp(26, 36, drop) * f, y: lerp(-36, 14, drop) };
        handLTarget = { x: -18 * f, y: 12 };
      } else if (ph === 'u1_detonate') {
        hipHeight = 43;
        torsoLean = -0.04 * f;
        footL = { x: -16 * f, y: 0 };
        footR = { x: 18 * f, y: 0 };
        handRTarget = { x: 22 * f, y: -4 };
        handLTarget = { x: -14 * f, y: 18 };
      } else if (ph === 'u2_probe' || ph === 'u2_pull_half') {
        const pullPulse = Math.sin(worldTime * 11) * 3;
        hipHeight = 42;
        torsoLean = 0.06 * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: (42 - pullPulse) * f, y: -12 };
        handLTarget = { x: -16 * f, y: 14 };
      } else if (ph === 'u2_snap_charge') {
        const p = easeOutExpo(Math.min(1, pt / 0.3));
        hipHeight = 44;
        torsoLean = -0.08 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(42, 26, p) * f, y: lerp(-12, -36, p) };
        handLTarget = { x: -16 * f, y: 14 };
      } else if (ph === 'u2_dash') {
        const rush = easeOutExpo(Math.min(1, pt / 0.2));
        hipHeight = lerp(42, 36, rush);
        hipOffsetX = lerp(0, 22, rush) * f;
        torsoLean = lerp(0.1, 0.48, rush) * f;
        footL = { x: -28 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        handRTarget = { x: 52 * f, y: -16 };
        handLTarget = { x: -24 * f, y: 10 };
      } else if (ph === 'u2_shatter' || ph === 'u2_detonate') {
        hipHeight = 38;
        hipOffsetX = 20 * f;
        torsoLean = 0.38 * f;
        footL = { x: -26 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        handRTarget = { x: 50 * f, y: -14 };
        handLTarget = { x: -22 * f, y: 12 };
      } else if (ph === 'u12_countdown') {
        hipHeight = 42;
        torsoLean = 0.08 * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: 24 * f, y: -18 };
        handLTarget = { x: 16 * f, y: -16 };
      } else if (ph === 'u12_shatter' || ph === 'u12_crush') {
        hipHeight = 45;
        torsoLean = -0.12 * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: 38 * f, y: -26 };
        handLTarget = { x: -34 * f, y: -26 };
      } else if (ph === 'u12_hawking') {
        hipHeight = 43;
        torsoLean = -0.04 * f;
        footL = { x: -16 * f, y: 0 };
        footR = { x: 18 * f, y: 0 };
        handRTarget = { x: 26 * f, y: -32 };
        handLTarget = { x: -14 * f, y: 18 };
      } else {
        hipHeight = 43;
        torsoLean = 0.04 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: 24 * f, y: -4 };
        handLTarget = { x: -14 * f, y: 16 };
      }
    }
  } else if (isHorse) {
    // ================= AWAKENED BIPEDAL GANGSTER HORSE (APEX STALLION) =================
    const hp = fighter.horsePhase;
    if (fighter.action === 'attack1') {
      // Gangster Right Hoof-Fist Jab
      if (progress < 0.34) {
        const t = easeInOutCubic(progress / 0.34);
        hipHeight = lerp(42, 36, t);
        hipOffsetX = lerp(0, -10, t) * f;
        torsoLean = lerp(-0.08, -0.24, t) * f;
        footL = { x: -22 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: lerp(14, -14, t) * f, y: 4 };
        handLTarget = { x: 12 * f, y: -4 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.34) / 0.26));
        hipHeight = lerp(36, 39, snap);
        hipOffsetX = lerp(-10, 22, snap) * f;
        torsoLean = lerp(-0.24, 0.38, snap) * f;
        footL = { x: -26 * f, y: 0 };
        footR = { x: 30 * f, y: 0 };
        handRTarget = { x: lerp(-14, 44, snap) * f, y: -4 };
        handLTarget = { x: -16 * f, y: 12 };
      }
    } else if (fighter.action === 'attack2') {
      // Heavy Left Gangster Cross Hook
      if (progress < 0.34) {
        const t = easeInOutCubic(progress / 0.34);
        hipHeight = lerp(40, 34, t);
        hipOffsetX = lerp(0, -14, t) * f;
        torsoLean = lerp(0.1, -0.3, t) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handLTarget = { x: lerp(8, -22, t) * f, y: 6 };
        handRTarget = { x: 18 * f, y: 10 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.34) / 0.26));
        hipHeight = lerp(34, 38, snap);
        hipOffsetX = lerp(-14, 26, snap) * f;
        torsoLean = lerp(-0.3, 0.46, snap) * f;
        footL = { x: -28 * f, y: 0 };
        footR = { x: 34 * f, y: 0 };
        handLTarget = { x: lerp(-22, 46, snap) * f, y: -6 };
        handRTarget = { x: -20 * f, y: 14 };
      }
    } else if (fighter.action === 'attack3') {
      // Rising Gangster Uppercut
      if (progress < 0.34) {
        const t = easeInOutCubic(progress / 0.34);
        hipHeight = lerp(38, 25, t);
        torsoLean = lerp(0.1, 0.42, t) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: 4 * f, y: 26 };
        handLTarget = { x: -12 * f, y: 14 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.34) / 0.28));
        hipHeight = lerp(25, 48, snap);
        hipOffsetX = lerp(-6, 20, snap) * f;
        torsoLean = lerp(0.42, -0.34, snap) * f;
        footL = { x: -22 * f, y: 0 };
        footR = { x: 26 * f, y: lerp(0, -10, snap) };
        handRTarget = { x: lerp(8, 30, snap) * f, y: lerp(26, -34, snap) };
        handLTarget = { x: -18 * f, y: 12 };
      }
    } else if (fighter.action === 'attack4') {
      // Spinning Stallion Roundhouse Hoof Kick Finisher
      if (progress < 0.32) {
        const t = easeInOutCubic(progress / 0.32);
        hipHeight = lerp(40, 32, t);
        torsoLean = lerp(0.1, -0.36, t) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: lerp(18, -14, t) * f, y: lerp(0, -18, t) };
        handRTarget = { x: -16 * f, y: 6 };
        handLTarget = { x: 16 * f, y: 4 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.32) / 0.26));
        hipHeight = lerp(32, 42, snap);
        hipOffsetX = lerp(-10, 26, snap) * f;
        torsoLean = lerp(-0.36, -0.68, snap) * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: lerp(-14, 54, snap) * f, y: lerp(-18, -54, snap) };
        handRTarget = { x: -26 * f, y: -4 };
        handLTarget = { x: -12 * f, y: 14 };
      }
    } else if (hp === 'rodeo_leap' || hp === 'turbo_leap') {
      // Airborne cowboy leap onto victim's back
      const leap = easeOutExpo(Math.min(1, progress / 0.45));
      hipHeight = 42;
      torsoLean = lerp(-0.2, 0.42, leap) * f;
      footL = { x: -22 * f, y: -18 };
      footR = { x: 30 * f, y: -12 };
      handRTarget = { x: 18 * f, y: -26 };
      handLTarget = { x: 24 * f, y: 4 };
      wholeBodyRotation = lerp(-0.2, 0.18, leap) * f;
    } else if (hp === 'rodeo_ride' || hp === 'turbo_ride') {
      // Seated Cowboy Saddle Ride: gripping reins with left hand, cracking leather whip with right!
      const bounce = Math.sin(worldTime * (hp === 'turbo_ride' ? 24 : 18)) * 3.5;
      const whipT = fighter.horseWhipSwingTimer > 0 ? Math.min(1, fighter.horseWhipSwingTimer / 0.22) : 0;
      hipHeight = 30 + bounce;
      torsoLean = (-0.18 + Math.sin(worldTime * 14) * 0.08) * f;
      footL = { x: -18 * f, y: -2 };
      footR = { x: 18 * f, y: -2 };
      handLTarget = { x: 22 * f, y: 8 + bounce * 0.4 };
      if (whipT > 0.45) {
        // Whip raised high overhead cracking!
        handRTarget = { x: -12 * f, y: -36 };
      } else if (whipT > 0) {
        // Whip snapping violently forward!
        handRTarget = { x: 38 * f, y: -10 };
      } else {
        // Twirling cowboy whip overhead
        const twirl = worldTime * 16;
        handRTarget = { x: (6 + Math.cos(twirl) * 14) * f, y: -28 + Math.sin(twirl) * 7 };
      }
      headWhip = -0.1 * f;
    } else if (hp === 'rodeo_dismount' || hp === 'turbo_dismount') {
      if (!fighter.grounded) {
        // Stylish Cowboy Backflip Dismount off the victim (driven by real airborne rotation)
        hipHeight = 40;
        torsoLean = -0.3 * f;
        footL = { x: -16 * f, y: -16 };
        footR = { x: 16 * f, y: -10 };
        handRTarget = { x: 24 * f, y: -18 };
        handLTarget = { x: -20 * f, y: -14 };
        wholeBodyRotation = fighter.horseSomersaultAngle;
      } else {
        // Grounded Apex Stallion taunt & sunglasses adjustment pose!
        const swagger = Math.sin(worldTime * 3.8) * 1.8;
        hipHeight = 45 + swagger * 0.35;
        torsoLean = (-0.14 + Math.sin(worldTime * 2.4) * 0.04) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: 11 * f, y: -22 + swagger * 0.4 }; // right hoof-hand tipping sunglasses
        handLTarget = { x: -14 * f, y: 10 }; // left hand resting on hip
        headWhip = -0.1 * f;
      }
    } else if (hp === 'kamikaze_backflip') {
      if (!fighter.grounded) {
        hipHeight = 40;
        torsoLean = -0.32 * f;
        footL = { x: -16 * f, y: -16 };
        footR = { x: 16 * f, y: -10 };
        handRTarget = { x: 22 * f, y: -16 };
        handLTarget = { x: -20 * f, y: -14 };
        wholeBodyRotation = fighter.horseSomersaultAngle;
      } else {
        // Clean grounded superhero landing crouch transitioning into upright swagger
        const settle = easeOutExpo(Math.min(1, fighter.horseTimer / 1.1));
        hipHeight = lerp(31, 44, settle);
        torsoLean = lerp(0.24, -0.12, settle) * f;
        footL = { x: -22 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: lerp(22, 8, settle) * f, y: lerp(14, 3, settle) };
        handLTarget = { x: lerp(-18, -6, settle) * f, y: lerp(14, 4, settle) };
      }
    } else if (hp === 'kamikaze_slowmo' || hp === 'kamikaze_crash' || hp === 'kamikaze_pose') {
      // Grounded "cool guys don't look at explosions": firmly planted on floor, arms crossed across chest!
      const coolSway = Math.sin(worldTime * 3.0) * 1.5;
      hipHeight = 45 + coolSway * 0.3;
      torsoLean = -0.16 * f;
      footL = { x: -19 * f, y: 0 };
      footR = { x: 21 * f, y: 0 };
      handRTarget = { x: 7 * f, y: 1 };
      handLTarget = { x: 10 * f, y: 4 };
      headWhip = -0.14 * f;
    } else if (hp === 'devolve_rear') {
      // Deep 2.2s chest inhale gathering crimson-gold sonic pressure
      const charge = easeInOutCubic(Math.min(1, fighter.horseTimer / 2.0));
      const tremor = charge > 0.6 ? Math.sin(worldTime * 38) * 1.4 : 0;
      hipHeight = lerp(42, 48, charge);
      torsoLean = lerp(-0.08, -0.44, charge) * f;
      footL = { x: -24 * f, y: 0 };
      footR = { x: 26 * f, y: 0 };
      handRTarget = { x: (lerp(14, -22, charge) + tremor) * f, y: lerp(10, -24, charge) };
      handLTarget = { x: (lerp(-10, -26, charge) - tremor) * f, y: lerp(12, -20, charge) };
      headWhip = -0.36 * f;
    } else if (hp === 'devolve_neigh') {
      // Thunderous sonic neigh shockwave blast!
      const blast = easeOutExpo(Math.min(1, fighter.horseTimer / 0.45));
      const tremor = Math.sin(worldTime * 48) * 2.0;
      hipHeight = lerp(48, 39, blast);
      torsoLean = lerp(-0.44, 0.34, blast) * f;
      footL = { x: -28 * f, y: 0 };
      footR = { x: 30 * f, y: 0 };
      handRTarget = { x: (34 + tremor) * f, y: -12 };
      handLTarget = { x: (-28 - tremor) * f, y: -8 };
      headWhip = 0.24 * f;
    } else if (hp === 'devolve_aura') {
      // Commanding Apex Stallion aura pose with crossed arms / gleaming shades
      const sway = Math.sin(worldTime * 3.4) * 1.6;
      hipHeight = 46 + sway * 0.35;
      torsoLean = -0.14 * f;
      footL = { x: -20 * f, y: 0 };
      footR = { x: 22 * f, y: 0 };
      handRTarget = { x: 8 * f, y: 2 };
      handLTarget = { x: 6 * f, y: 5 };
      headWhip = -0.1 * f;
    }
  } else if (isTdl) {
    // ================= THE DARK LORD (TDL) KEYFRAMES =================
    const isAwakened = fighter.awakeningTimer > 0;
    if (fighter.action === 'attack1') {
      if (isAwakened) {
        // Awakened Vira-Blade Hit 1: Snap horizontal right Vira-Blade slash
        if (progress < 0.32) {
          const t = easeInOutCubic(progress / 0.32);
          hipHeight = lerp(38, 28, t);
          hipOffsetX = lerp(0, -14, t) * f;
          torsoLean = lerp(0.24, -0.34, t) * f;
          handRTarget = { x: -26 * f, y: -12 };
          handLTarget = { x: 16 * f, y: 10 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.32) / 0.24));
          hipHeight = 30;
          hipOffsetX = lerp(-14, 30, snap) * f;
          torsoLean = lerp(-0.34, 0.72, snap) * f;
          footL = { x: -32 * f, y: 0 };
          footR = { x: 36 * f, y: 0 };
          handRTarget = { x: lerp(-24, 48, snap) * f, y: lerp(-12, 4, snap) };
          handLTarget = { x: -22 * f, y: 8 };
        }
      } else {
        // Base Hit 1: Explosive Red-Energy Right Straight Punch
        if (progress < 0.36) {
          const coil = easeInOutCubic(progress / 0.36);
          hipHeight = lerp(38, 30, coil);
          hipOffsetX = lerp(0, -14, coil) * f;
          torsoLean = lerp(0.24, -0.26, coil) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 24 * f, y: 0 };
          handRTarget = { x: lerp(22, -22, coil) * f, y: 4 };
          handLTarget = { x: 18 * f, y: -4 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
          hipHeight = 30;
          hipOffsetX = lerp(-14, 28, snap) * f;
          torsoLean = lerp(-0.26, 0.64, snap) * f;
          footL = { x: -32 * f, y: 0 };
          footR = { x: 36 * f, y: 0 };
          handRTarget = { x: lerp(-22, 48, snap) * f, y: -6 };
          handLTarget = { x: -18 * f, y: 8 };
        }
      }
    } else if (fighter.action === 'attack2') {
      if (isAwakened) {
        // Awakened Single Right-Arm Vira-Blade Hit 2: Low-to-high reverse rising slash
        if (progress < 0.32) {
          const t = easeInOutCubic(progress / 0.32);
          hipHeight = lerp(32, 23, t);
          hipOffsetX = lerp(0, -14, t) * f;
          torsoLean = lerp(0.45, 0.68, t) * f;
          handRTarget = { x: -20 * f, y: 24 };
          handLTarget = { x: -24 * f, y: 6 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.32) / 0.24));
          hipHeight = lerp(23, 41, snap);
          hipOffsetX = lerp(-14, 30, snap) * f;
          torsoLean = lerp(0.68, -0.34, snap) * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: 36 * f, y: 0 };
          handRTarget = { x: lerp(-18, 46, snap) * f, y: lerp(24, -28, snap) };
          handLTarget = { x: -24 * f, y: 12 };
        }
      } else {
        // Base Hit 2: Low Spinning Sweep Kick
        if (progress < 0.36) {
          const t = easeInOutCubic(progress / 0.36);
          hipHeight = lerp(36, 17, t);
          hipOffsetX = lerp(0, -10, t) * f;
          torsoLean = lerp(0.2, -0.45, t) * f;
          footL = { x: -16 * f, y: 0 };
          footR = { x: -22 * f, y: -4 };
          handLTarget = { x: -20 * f, y: 24 };
          handRTarget = { x: 16 * f, y: 10 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
          hipHeight = 16;
          hipOffsetX = lerp(-10, 26, snap) * f;
          torsoLean = lerp(-0.45, -0.78, snap) * f;
          footL = { x: -12 * f, y: 0 };
          footR = { x: lerp(-20, 56, snap) * f, y: -4 };
          handLTarget = { x: -26 * f, y: 26 };
          handRTarget = { x: -18 * f, y: -6 };
        }
      }
    } else if (fighter.action === 'attack3') {
      if (isAwakened) {
        // Awakened Single Right-Arm Vira-Blade Hit 3: Wide piercing lunge thrust!
        if (progress < 0.32) {
          const t = easeInOutCubic(progress / 0.32);
          hipHeight = lerp(36, 24, t);
          hipOffsetX = lerp(0, -18, t) * f;
          torsoLean = -0.36 * f;
          handRTarget = { x: -28 * f, y: 2 };
          handLTarget = { x: 20 * f, y: -8 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.32) / 0.24));
          hipHeight = 29;
          hipOffsetX = lerp(-18, 36, snap) * f;
          torsoLean = lerp(-0.36, 0.82, snap) * f;
          footL = { x: -36 * f, y: 0 };
          footR = { x: 42 * f, y: 0 };
          handRTarget = { x: lerp(-26, 52, snap) * f, y: -2 };
          handLTarget = { x: -26 * f, y: 12 };
        }
      } else {
        // Base Hit 3: Explosive Double-Palm Crimson Thrust
        if (progress < 0.36) {
          const t = easeInOutCubic(progress / 0.36);
          hipHeight = lerp(36, 25, t);
          hipOffsetX = lerp(0, -16, t) * f;
          torsoLean = lerp(0.15, -0.28, t) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 24 * f, y: 0 };
          handRTarget = { x: -18 * f, y: 8 };
          handLTarget = { x: -12 * f, y: 12 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
          hipHeight = 29;
          hipOffsetX = lerp(-16, 32, snap) * f;
          torsoLean = lerp(-0.28, 0.66, snap) * f;
          footL = { x: -34 * f, y: 0 };
          footR = { x: 38 * f, y: 0 };
          handRTarget = { x: lerp(-16, 48, snap) * f, y: -6 };
          handLTarget = { x: lerp(-12, 44, snap) * f, y: 4 };
        }
      }
    } else if (fighter.action === 'attack4') {
      if (isAwakened) {
        // Awakened Single Right-Arm Vira-Blade Hit 4 Finisher: Vaulting overhead Vira-Blade execution cleave!
        if (progress < 0.32) {
          const t = easeInOutCubic(progress / 0.32);
          hipHeight = lerp(36, 48, t);
          torsoLean = -0.46 * f;
          footL = { x: -22 * f, y: 0 };
          footR = { x: 22 * f, y: -8 };
          handRTarget = { x: -16 * f, y: -44 };
          handLTarget = { x: 18 * f, y: -8 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.32) / 0.26));
          hipHeight = lerp(48, 22, snap);
          hipOffsetX = lerp(-8, 38, snap) * f;
          torsoLean = lerp(-0.46, 0.92, snap) * f;
          footL = { x: -36 * f, y: 0 };
          footR = { x: 42 * f, y: 0 };
          handRTarget = { x: 48 * f, y: lerp(-44, 24, snap) };
          handLTarget = { x: -26 * f, y: 10 };
        }
      } else {
        // Base Hit 4 Finisher: Blazing Crimson Energy Uppercut!
        if (progress < 0.36) {
          const t = easeInOutCubic(progress / 0.36);
          hipHeight = lerp(36, 18, t);
          hipOffsetX = lerp(0, -14, t) * f;
          torsoLean = lerp(0.28, 0.68, t) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 22 * f, y: 0 };
          handRTarget = { x: 10 * f, y: 28 };
          handLTarget = { x: -18 * f, y: 14 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
          hipHeight = lerp(18, 52, snap);
          hipOffsetX = lerp(-14, 26, snap) * f;
          torsoLean = lerp(0.68, -0.44, snap) * f;
          footL = { x: -20 * f, y: 0 };
          footR = { x: 26 * f, y: lerp(0, -18, snap) };
          handRTarget = { x: lerp(12, 28, snap) * f, y: lerp(28, -50, snap) };
          handLTarget = { x: -20 * f, y: 10 };
          headWhip = -0.3 * f;
        }
      }
    } else if (fighter.action === 'skill1') {
      if (isAwakened) {
        // Awakened TDL Skill 1: Glitch-Step Execution — ultra-aggressive blinking blade-lunge pose!
        const blinkSnap = Math.sin(worldTime * 52);
        hipHeight = 30;
        hipOffsetX = (22 + blinkSnap * 8) * f;
        torsoLean = 0.82 * f;
        footL = { x: -36 * f, y: -4 };
        footR = { x: 38 * f, y: 0 };
        handRTarget = { x: 48 * f, y: -10 + blinkSnap * 14 };
        handLTarget = { x: 40 * f, y: 12 - blinkSnap * 14 };
      } else {
        // Base TDL Skill 1: Virabot Swarm — right Virabot Wristband slammed forward summoning 4 spiders!
        const cast = easeOutExpo(Math.min(1, progress / 0.34));
        hipHeight = lerp(38, 30, cast);
        hipOffsetX = lerp(-8, 18, cast) * f;
        torsoLean = lerp(-0.1, 0.42, cast) * f;
        footL = { x: -28 * f, y: 0 };
        footR = { x: 30 * f, y: 0 };
        handRTarget = { x: lerp(8, 42, cast) * f, y: -4 };
        handLTarget = { x: -16 * f, y: 12 };
      }
    } else if (fighter.action === 'skill2') {
      if (isAwakened) {
        // Awakened TDL Skill 2: Vira-Core Cataclysm — dual Vira-Blades braced apart charging & unleashing giant beam!
        if (progress < 0.32) {
          const charge = easeInOutCubic(progress / 0.32);
          hipHeight = lerp(38, 25, charge);
          hipOffsetX = lerp(0, -14, charge) * f;
          torsoLean = lerp(0.1, -0.26, charge) * f;
          footL = { x: -34 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: 24 * f, y: -14 };
          handLTarget = { x: 24 * f, y: 6 };
        } else {
          const blast = easeOutExpo(Math.min(1, (progress - 0.32) / 0.25));
          const recoil = Math.sin(worldTime * 55) * 2.4;
          hipHeight = 25;
          hipOffsetX = lerp(-14, 14, blast) * f + recoil;
          torsoLean = lerp(-0.26, 0.36, blast) * f;
          footL = { x: -38 * f, y: 0 };
          footR = { x: 38 * f, y: 0 };
          handRTarget = { x: 44 * f, y: -14 + recoil * 0.4 };
          handLTarget = { x: 44 * f, y: 8 - recoil * 0.4 };
        }
      } else {
        // Base TDL Skill 2: Crimson Meteor Volley — dramatic mid-air backflip firing 4 angled plasma fireballs!
        const flipT = Math.min(1, progress / 0.72);
        wholeBodyRotation = -flipT * Math.PI * 2 * f;
        hipHeight = 40;
        torsoLean = -0.35 * f;
        footL = { x: -14 * f, y: -18 };
        footR = { x: 16 * f, y: -12 };
        handRTarget = { x: 34 * f, y: 10 };
        handLTarget = { x: 26 * f, y: 18 };
      }
    }
  } else if (isAdmin) {
    // ================= THE ADMIN (TERMINAL FIGHTER) KEYFRAMES =================
    const isAwakened = fighter.awakeningTimer > 0;
    if (fighter.action === 'attack1') {
      if (isAwakened) {
        // Awakened Digital Blade Hit 1: Crisp diagonal downward code-blade cleave
        if (progress < 0.34) {
          const t = easeInOutCubic(progress / 0.34);
          hipHeight = lerp(40, 30, t);
          hipOffsetX = lerp(0, -14, t) * f;
          torsoLean = lerp(0.14, -0.36, t) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 20 * f, y: 0 };
          handRTarget = { x: -22 * f, y: -24 };
          handLTarget = { x: 16 * f, y: 8 };
          swordAngle = f === 1 ? -2.65 : Math.PI + 2.65;
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.34) / 0.24));
          hipHeight = 30;
          hipOffsetX = lerp(-14, 30, snap) * f;
          torsoLean = lerp(-0.36, 0.7, snap) * f;
          footL = { x: -32 * f, y: 0 };
          footR = { x: 36 * f, y: 0 };
          const armAng = lerp(-2.35, 0.72, snap);
          handRTarget = { x: Math.cos(armAng) * 42 * f, y: Math.sin(armAng) * 32 };
          handLTarget = { x: -20 * f, y: 10 };
          swordAngle = f === 1 ? lerp(-2.65, 0.92, snap) : Math.PI - lerp(-2.65, 0.92, snap);
        }
      } else {
        // Base Hit 1: Crisp Forward Palm Strike emitting </> code burst
        if (progress < 0.36) {
          const coil = easeInOutCubic(progress / 0.36);
          hipHeight = lerp(40, 32, coil);
          hipOffsetX = lerp(0, -12, coil) * f;
          torsoLean = lerp(0.14, -0.24, coil) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 22 * f, y: 0 };
          handRTarget = { x: lerp(20, -20, coil) * f, y: 4 };
          handLTarget = { x: 14 * f, y: -4 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
          hipHeight = 32;
          hipOffsetX = lerp(-12, 26, snap) * f;
          torsoLean = lerp(-0.24, 0.58, snap) * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: lerp(-18, 48, snap) * f, y: -5 };
          handLTarget = { x: -16 * f, y: 8 };
        }
      }
    } else if (fighter.action === 'attack2') {
      if (isAwakened) {
        // Awakened Digital Blade Hit 2: Rising reverse emerald slash
        if (progress < 0.34) {
          const t = easeInOutCubic(progress / 0.34);
          hipHeight = lerp(34, 24, t);
          hipOffsetX = lerp(0, -14, t) * f;
          torsoLean = lerp(0.4, 0.66, t) * f;
          handRTarget = { x: -18 * f, y: 24 };
          handLTarget = { x: -22 * f, y: 10 };
          swordAngle = f === 1 ? 1.85 : Math.PI - 1.85;
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.34) / 0.24));
          hipHeight = lerp(24, 42, snap);
          hipOffsetX = lerp(-14, 30, snap) * f;
          torsoLean = lerp(0.66, -0.34, snap) * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: 36 * f, y: 0 };
          const armAng = lerp(1.5, -1.9, snap);
          handRTarget = { x: Math.cos(armAng) * 42 * f, y: Math.sin(armAng) * 34 };
          handLTarget = { x: -22 * f, y: 12 };
          swordAngle = f === 1 ? lerp(1.85, -2.2, snap) : Math.PI - lerp(1.85, -2.2, snap);
        }
      } else {
        // Base Hit 2: Low Spinning Sweep Kick leaving glowing emerald scanline arc
        if (progress < 0.36) {
          const t = easeInOutCubic(progress / 0.36);
          hipHeight = lerp(36, 17, t);
          hipOffsetX = lerp(0, -10, t) * f;
          torsoLean = lerp(0.2, -0.44, t) * f;
          footL = { x: -16 * f, y: 0 };
          footR = { x: -22 * f, y: -4 };
          handLTarget = { x: -20 * f, y: 24 };
          handRTarget = { x: 16 * f, y: 10 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
          hipHeight = 16;
          hipOffsetX = lerp(-10, 26, snap) * f;
          torsoLean = lerp(-0.44, -0.78, snap) * f;
          footL = { x: -12 * f, y: 0 };
          footR = { x: lerp(-20, 56, snap) * f, y: -4 };
          handLTarget = { x: -26 * f, y: 26 };
          handRTarget = { x: -18 * f, y: -6 };
        }
      }
    } else if (fighter.action === 'attack3') {
      if (isAwakened) {
        // Awakened Digital Blade Hit 3: Piercing horizontal lunge slash (Arms > SYSTEM_LOCKOUT on connect!)
        if (progress < 0.34) {
          const t = easeInOutCubic(progress / 0.34);
          hipHeight = lerp(38, 25, t);
          hipOffsetX = lerp(0, -18, t) * f;
          torsoLean = -0.36 * f;
          handRTarget = { x: -26 * f, y: 0 };
          handLTarget = { x: 18 * f, y: -8 };
          swordAngle = f === 1 ? -0.1 : Math.PI + 0.1;
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.34) / 0.24));
          hipHeight = 29;
          hipOffsetX = lerp(-18, 38, snap) * f;
          torsoLean = lerp(-0.36, 0.84, snap) * f;
          footL = { x: -36 * f, y: 0 };
          footR = { x: 42 * f, y: 0 };
          handRTarget = { x: lerp(-24, 52, snap) * f, y: -2 };
          handLTarget = { x: -24 * f, y: 10 };
          swordAngle = f === 1 ? 0.04 : Math.PI - 0.04;
        }
      } else {
        // Base Hit 3: Dash-in Elbow Thrust framing target in flashing green HITBOX wireframe
        if (progress < 0.36) {
          const t = easeInOutCubic(progress / 0.36);
          hipHeight = lerp(38, 28, t);
          hipOffsetX = lerp(0, -16, t) * f;
          torsoLean = lerp(0.18, -0.3, t) * f;
          footL = { x: -26 * f, y: 0 };
          footR = { x: 24 * f, y: 0 };
          handRTarget = { x: -12 * f, y: 6 };
          handLTarget = { x: 16 * f, y: 2 };
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
          hipHeight = 30;
          hipOffsetX = lerp(-16, 36, snap) * f;
          torsoLean = lerp(-0.3, 0.74, snap) * f;
          footL = { x: -34 * f, y: 0 };
          footR = { x: 38 * f, y: 0 };
          // Folded arm thrusting elbow forward
          handRTarget = { x: lerp(-8, 22, snap) * f, y: -12 };
          handLTarget = { x: lerp(14, -22, snap) * f, y: 8 };
        }
      }
    } else if (fighter.action === 'attack4') {
      if (isAwakened) {
        // Awakened Digital Blade Hit 4 Finisher: Vaulting overhead emerald execution cleave
        if (progress < 0.34) {
          const t = easeInOutCubic(progress / 0.34);
          hipHeight = lerp(38, 48, t);
          torsoLean = -0.44 * f;
          footL = { x: -22 * f, y: 0 };
          footR = { x: 22 * f, y: -8 };
          handRTarget = { x: -14 * f, y: -44 };
          handLTarget = { x: 16 * f, y: -10 };
          swordAngle = f === 1 ? -2.35 : Math.PI + 2.35;
        } else {
          const snap = easeOutExpo(Math.min(1, (progress - 0.34) / 0.26));
          hipHeight = lerp(48, 24, snap);
          hipOffsetX = lerp(-8, 38, snap) * f;
          torsoLean = lerp(-0.44, 0.9, snap) * f;
          footL = { x: -36 * f, y: 0 };
          footR = { x: 42 * f, y: 0 };
          handRTarget = { x: 46 * f, y: lerp(-44, 22, snap) };
          handLTarget = { x: -24 * f, y: 10 };
          swordAngle = f === 1 ? lerp(-2.35, 0.72, snap) : Math.PI - lerp(-2.35, 0.72, snap);
        }
      } else {
        // Base Hit 4 Finisher: Raises BOTH hands overhead summoning giant [ENTER] keycap -> slams straight down!
        if (progress < 0.36) {
          const raise = easeInOutCubic(progress / 0.36);
          hipHeight = lerp(40, 50, raise);
          hipOffsetX = lerp(0, -6, raise) * f;
          torsoLean = lerp(0.18, -0.34, raise) * f;
          footL = { x: -20 * f, y: lerp(0, -6, raise) };
          footR = { x: 22 * f, y: lerp(0, -10, raise) };
          handRTarget = { x: lerp(14, 10, raise) * f, y: lerp(-8, -46, raise) };
          handLTarget = { x: lerp(-12, -8, raise) * f, y: lerp(-4, -44, raise) };
        } else {
          const slam = easeOutExpo(Math.min(1, (progress - 0.36) / 0.26));
          hipHeight = lerp(50, 24, slam);
          hipOffsetX = lerp(-6, 30, slam) * f;
          torsoLean = lerp(-0.34, 0.78, slam) * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: lerp(10, 42, slam) * f, y: lerp(-46, 22, slam) };
          handLTarget = { x: lerp(-8, 36, slam) * f, y: lerp(-44, 20, slam) };
        }
      }
    } else if (fighter.action === 'skill1' || fighter.action === 'skill2') {
      const variant = fighter.adminActiveSkill;
      if (fighter.adminLockoutDashActive || variant === 'system_lockout') {
        // Awakened Tier 2 S1 (> SYSTEM_LOCKOUT, 2.4s):
        // 0.0-0.4s: Low hunch dash -> Palm placed firmly onto opponent's head
        // 0.4-1.92s: Commanding palm-on-head immobilization while Terminal scans & blocks 4 rows
        // 1.92-2.00s: Crisp pivot coil
        // 2.00-2.40s: Heavy high roundhouse kick launch!
        if (progress < 0.8) {
          const reach = easeOutExpo(Math.min(1, progress / 0.16));
          const subtleHold = Math.sin(worldTime * 7) * 1.2;
          hipHeight = lerp(28, 37, reach);
          hipOffsetX = lerp(22, 12, reach) * f;
          torsoLean = lerp(0.84, 0.22, reach) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 28 * f, y: 0 };
          handLTarget = { x: lerp(36, 48, reach) * f, y: lerp(-12, -24, reach) + subtleHold * 0.4 };
          handRTarget = { x: -20 * f, y: 14 };
          swordAngle = f === 1 ? Math.PI - 0.52 : 0.52;
        } else if (progress < 0.833) {
          const coil = easeInOutCubic((progress - 0.8) / 0.033);
          hipHeight = lerp(37, 34, coil);
          hipOffsetX = lerp(12, 4, coil) * f;
          torsoLean = lerp(0.22, -0.42, coil) * f;
          footL = { x: -20 * f, y: 0 };
          footR = { x: lerp(28, -8, coil) * f, y: lerp(0, -28, coil) };
          handLTarget = { x: lerp(48, -16, coil) * f, y: lerp(-24, 12, coil) };
          handRTarget = { x: -22 * f, y: lerp(14, -8, coil) };
          swordAngle = f === 1 ? Math.PI - 0.65 : 0.65;
        } else {
          const kick = easeOutExpo(Math.min(1, (progress - 0.833) / 0.1));
          hipHeight = 40;
          hipOffsetX = lerp(4, 28, kick) * f;
          torsoLean = lerp(-0.42, -0.82, kick) * f;
          footL = { x: -16 * f, y: 0 };
          footR = { x: lerp(-8, 64, kick) * f, y: lerp(-28, -68, kick) };
          handRTarget = { x: -26 * f, y: -12 };
          handLTarget = { x: -18 * f, y: 14 };
          swordAngle = f === 1 ? Math.PI - 0.45 : 0.45;
        }
      } else if (variant === 'gravity_box') {
        // Base Tier 0 S1 (> gravity_box): Crisp wrist flick tossing wireframe zero-G cube forward
        if (progress < 0.35) {
          const wind = easeInOutCubic(progress / 0.35);
          hipHeight = 38;
          torsoLean = lerp(0.12, -0.18, wind) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 24 * f, y: 0 };
          handRTarget = { x: lerp(12, -16, wind) * f, y: -10 };
          handLTarget = { x: -10 * f, y: 8 };
        } else {
          const flick = easeOutExpo(Math.min(1, (progress - 0.35) / 0.28));
          hipHeight = 36;
          hipOffsetX = lerp(0, 14, flick) * f;
          torsoLean = lerp(-0.18, 0.38, flick) * f;
          footL = { x: -26 * f, y: 0 };
          footR = { x: 30 * f, y: 0 };
          handRTarget = { x: lerp(-16, 46, flick) * f, y: lerp(-10, -18, flick) };
          handLTarget = { x: -18 * f, y: 8 };
        }
      } else if (variant === 'firewall') {
        // Base Tier 0 S2 (> firewall): Crosses BOTH arms tightly in front of chest projecting hexagonal shield
        const brace = easeOutExpo(Math.min(1, progress / 0.18));
        hipHeight = lerp(39, 34, brace);
        hipOffsetX = -6 * f;
        torsoLean = lerp(0.14, -0.12, brace) * f;
        footL = { x: -30 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        // Crossed X-guard forearms in front of torso
        handRTarget = { x: 18 * f, y: -12 };
        handLTarget = { x: 22 * f, y: 4 };
      } else if (variant === 'cursor_slingshot') {
        // Base Tier 1 S1 (> cursor_slingshot): Right hand shoots cursor tether -> lightning flying knee strike!
        if (progress < 0.45) {
          const aim = easeOutExpo(Math.min(1, progress / 0.22));
          hipHeight = 37;
          torsoLean = lerp(0.1, 0.28, aim) * f;
          footL = { x: -26 * f, y: 0 };
          footR = { x: 26 * f, y: 0 };
          handRTarget = { x: lerp(16, 52, aim) * f, y: -12 };
          handLTarget = { x: -20 * f, y: 8 };
        } else {
          // Explosive flying knee drive forward!
          const knee = easeOutExpo(Math.min(1, (progress - 0.45) / 0.26));
          hipHeight = lerp(37, 46, knee);
          hipOffsetX = lerp(8, 34, knee) * f;
          torsoLean = lerp(0.28, 0.72, knee) * f;
          footL = { x: -36 * f, y: -14 };
          footR = { x: lerp(24, 34, knee) * f, y: lerp(0, -34, knee) };
          handRTarget = { x: -22 * f, y: 6 };
          handLTarget = { x: 24 * f, y: -14 };
        }
      } else if (variant === 'popup_crush') {
        // Base Tier 1 S2 (> popup_crush): Spreads BOTH arms wide -> snaps hands together in a crushing clap!
        if (progress < 0.48) {
          const open = easeOutExpo(Math.min(1, progress / 0.34));
          hipHeight = 39;
          torsoLean = lerp(0.12, -0.14, open) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 28 * f, y: 0 };
          handRTarget = { x: lerp(14, 48, open) * f, y: -12 };
          handLTarget = { x: lerp(-12, -46, open) * f, y: -12 };
        } else {
          const clap = easeOutExpo(Math.min(1, (progress - 0.48) / 0.16));
          hipHeight = lerp(39, 31, clap);
          hipOffsetX = lerp(0, 16, clap) * f;
          torsoLean = lerp(-0.14, 0.44, clap) * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: 32 * f, y: 0 };
          handRTarget = { x: lerp(48, 34, clap) * f, y: -8 };
          handLTarget = { x: lerp(-46, 32, clap) * f, y: -8 };
        }
      } else if (variant === 'zero_day_blitz') {
        // Base Tier 2 S1 (> zero_day_blitz): Razor-low high-speed triangular blink-dash posture
        const pulseStep = (fighter.adminBlinkStep % 3) * 0.2;
        hipHeight = 26;
        hipOffsetX = 24 * f;
        torsoLean = (0.86 - pulseStep * 0.4) * f;
        footL = { x: -38 * f, y: -8 };
        footR = { x: 34 * f, y: -2 };
        handRTarget = { x: 46 * f, y: -6 };
        handLTarget = { x: -28 * f, y: 12 };
      } else if (variant === 'task_terminate') {
        // Base Tier 2 S2 (> task_terminate): High leap raising BOTH hands with colossal [END TASK] warhammer -> vertical ground smash!
        if (progress < 0.44) {
          const leap = easeOutExpo(Math.min(1, progress / 0.34));
          hipHeight = lerp(40, 56, leap);
          torsoLean = lerp(0.1, -0.45, leap) * f;
          footL = { x: -18 * f, y: -14 };
          footR = { x: 20 * f, y: -22 };
          handRTarget = { x: 8 * f, y: lerp(-12, -52, leap) };
          handLTarget = { x: -6 * f, y: lerp(-8, -50, leap) };
        } else {
          const smash = easeOutExpo(Math.min(1, (progress - 0.44) / 0.2));
          hipHeight = lerp(56, 20, smash);
          hipOffsetX = lerp(-6, 32, smash) * f;
          torsoLean = lerp(-0.45, 0.92, smash) * f;
          footL = { x: -34 * f, y: 0 };
          footR = { x: 36 * f, y: 0 };
          handRTarget = { x: 44 * f, y: lerp(-52, 26, smash) };
          handLTarget = { x: 38 * f, y: lerp(-50, 24, smash) };
        }
      } else if (variant === 'thread_slash') {
        // Awakened Tier 0 S1 (> thread_slash): Crisp X-arc data-blade slash launching twin interlocking crescent waves
        if (progress < 0.42) {
          const cut1 = easeOutExpo(Math.min(1, progress / 0.32));
          hipHeight = 32;
          hipOffsetX = lerp(-12, 26, cut1) * f;
          torsoLean = lerp(-0.35, 0.65, cut1) * f;
          footL = { x: -32 * f, y: 0 };
          footR = { x: 36 * f, y: 0 };
          handRTarget = { x: 48 * f, y: lerp(-34, 16, cut1) };
          handLTarget = { x: -22 * f, y: 8 };
          swordAngle = f === 1 ? lerp(-2.0, 0.55, cut1) : Math.PI - lerp(-2.0, 0.55, cut1);
        } else {
          const cut2 = easeOutExpo(Math.min(1, (progress - 0.42) / 0.32));
          hipHeight = 34;
          hipOffsetX = lerp(26, 36, cut2) * f;
          torsoLean = lerp(0.65, 0.42, cut2) * f;
          footL = { x: -34 * f, y: 0 };
          footR = { x: 38 * f, y: 0 };
          handRTarget = { x: 50 * f, y: lerp(18, -32, cut2) };
          handLTarget = { x: -24 * f, y: 12 };
          swordAngle = f === 1 ? lerp(0.55, -1.65, cut2) : Math.PI - lerp(0.55, -1.65, cut2);
        }
      } else if (variant === 'pulse_wave') {
        // Awakened Tier 0 S2 (> pulse_wave): High knee lift -> explosive foot stomp sending binary spikes along floor
        if (progress < 0.36) {
          const lift = easeInOutCubic(progress / 0.36);
          hipHeight = lerp(38, 44, lift);
          torsoLean = lerp(0.14, -0.26, lift) * f;
          footL = { x: -16 * f, y: 0 };
          footR = { x: 18 * f, y: lerp(0, -44, lift) };
          handRTarget = { x: -18 * f, y: -14 };
          handLTarget = { x: 22 * f, y: -8 };
          swordAngle = f === 1 ? Math.PI - 0.45 : 0.45;
        } else {
          const stomp = easeOutExpo(Math.min(1, (progress - 0.36) / 0.22));
          hipHeight = lerp(44, 26, stomp);
          hipOffsetX = lerp(0, 20, stomp) * f;
          torsoLean = lerp(-0.26, 0.52, stomp) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 34 * f, y: lerp(-44, 0, stomp) };
          handRTarget = { x: -26 * f, y: 4 };
          handLTarget = { x: 36 * f, y: 8 };
          swordAngle = f === 1 ? Math.PI - 0.35 : 0.35;
        }
      } else if (variant === 'cmd_meteor') {
        // Awakened Tier 1 S1 (> cmd_meteor): Points curved emerald data-blade straight skyward summoning 5 overhead portals
        const point = easeOutExpo(Math.min(1, progress / 0.25));
        hipHeight = lerp(38, 41, point);
        torsoLean = lerp(0.14, -0.22, point) * f;
        footL = { x: -26 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        handRTarget = { x: 14 * f, y: lerp(-8, -48, point) };
        handLTarget = { x: -22 * f, y: 8 };
        swordAngle = f === 1 ? -Math.PI * 0.52 : -Math.PI * 0.48;
      } else if (variant === 'ctrl_z_rewind') {
        // Awakened Tier 1 S2 (> ctrl_z_rewind): Crisp one-hand finger-snap posture dropping or recalling [SAVE_STATE]
        const snap = easeOutExpo(Math.min(1, progress / 0.28));
        hipHeight = 38;
        torsoLean = lerp(0.14, -0.18, snap) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 26 * f, y: 0 };
        handLTarget = { x: lerp(12, 34, snap) * f, y: lerp(-8, -22, snap) };
        handRTarget = { x: -20 * f, y: 12 };
        swordAngle = f === 1 ? Math.PI - 0.5 : 0.5;
      } else if (variant === 'kernel_panic') {
        // Awakened Tier 2 S2 (> kernel_panic): Raises BOTH hands telekinetically lifting opponent -> thrusts skyward erupting colossal data-beam!
        if (progress < 0.52) {
          const lift = easeOutExpo(Math.min(1, progress / 0.34));
          hipHeight = lerp(38, 43, lift);
          torsoLean = lerp(0.14, -0.28, lift) * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: 30 * f, y: 0 };
          handRTarget = { x: 28 * f, y: lerp(4, -36, lift) };
          handLTarget = { x: 22 * f, y: lerp(8, -32, lift) };
          swordAngle = f === 1 ? -1.45 : Math.PI + 1.45;
        } else {
          const erupt = easeOutExpo(Math.min(1, (progress - 0.52) / 0.18));
          const tremor = Math.sin(worldTime * 56) * 2.4;
          hipHeight = lerp(43, 46, erupt);
          torsoLean = -0.38 * f;
          footL = { x: -34 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: (24 + tremor) * f, y: -48 };
          handLTarget = { x: (-20 - tremor) * f, y: -44 };
          swordAngle = f === 1 ? -Math.PI * 0.5 : -Math.PI * 0.5;
          headWhip = -0.24 * f;
        }
      } else {
        // Fallback clean lunge
        const snap = easeOutExpo(Math.min(1, progress / 0.3));
        hipHeight = 32;
        hipOffsetX = lerp(0, 24, snap) * f;
        torsoLean = 0.52 * f;
        footL = { x: -30 * f, y: 0 };
        footR = { x: 34 * f, y: 0 };
        handRTarget = { x: 46 * f, y: -6 };
        handLTarget = { x: -20 * f, y: 10 };
      }
    }
  } else if (isAzure) {
    // ================= AZURE MARTIAL ARTIST KEYFRAMES =================
    if (fighter.action === 'attack1') {
      // Hit 1: Coiled chamber (0..0.36) -> Explosive Left Straight Jab peak extension (0.38..0.58)
      if (progress < 0.36) {
        const coil = easeInOutCubic(progress / 0.36);
        hipHeight = lerp(40, 34, coil);
        hipOffsetX = lerp(0, -10, coil) * f;
        torsoLean = lerp(0.14, -0.18, coil) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handLTarget = { x: lerp(14, -14, coil) * f, y: lerp(-8, 6, coil) };
        handRTarget = { x: 14 * f, y: -4 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
        hipHeight = lerp(34, 32, snap);
        hipOffsetX = lerp(-10, 24, snap) * f;
        torsoLean = lerp(-0.18, 0.54, snap) * f;
        footL = { x: -28 * f, y: 0 };
        footR = { x: 32 * f, y: 0 };
        handLTarget = { x: lerp(-14, 46, snap) * f, y: lerp(6, -6, snap) };
        handRTarget = { x: -12 * f, y: 4 };
      }
    } else if (fighter.action === 'attack2') {
      // Hit 2: Hip-pivot chamber (0..0.36) -> Heavy Right Cross-Hook peak extension (0.38..0.58)
      if (progress < 0.36) {
        const t = easeInOutCubic(progress / 0.36);
        hipHeight = lerp(38, 29, t);
        hipOffsetX = lerp(0, -14, t) * f;
        torsoLean = lerp(0.2, -0.34, t) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: lerp(10, -26, t) * f, y: 6 };
        handLTarget = { x: 18 * f, y: -6 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
        hipHeight = lerp(29, 31, snap);
        hipOffsetX = lerp(-14, 28, snap) * f;
        torsoLean = lerp(-0.34, 0.68, snap) * f;
        footL = { x: -32 * f, y: 0 };
        footR = { x: 36 * f, y: 0 };
        handRTarget = { x: lerp(-26, 48, snap) * f, y: lerp(6, -8, snap) };
        handLTarget = { x: -20 * f, y: 8 };
      }
    } else if (fighter.action === 'attack3') {
      // Hit 3: Deep squat coil (0..0.36) -> Rising Dragon Uppercut peak extension (0.38..0.58)
      if (progress < 0.36) {
        const t = easeInOutCubic(progress / 0.36);
        hipHeight = lerp(36, 20, t);
        hipOffsetX = lerp(0, -10, t) * f;
        torsoLean = lerp(0.25, 0.62, t) * f;
        footL = { x: -22 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: 8 * f, y: 26 };
        handLTarget = { x: -16 * f, y: 14 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
        hipHeight = lerp(20, 49, snap);
        hipOffsetX = lerp(-10, 24, snap) * f;
        torsoLean = lerp(0.62, -0.38, snap) * f;
        footL = { x: -20 * f, y: 0 };
        footR = { x: 26 * f, y: lerp(0, -16, snap) };
        handRTarget = { x: lerp(12, 26, snap) * f, y: lerp(24, -46, snap) };
        handLTarget = { x: -18 * f, y: 12 };
      }
    } else if (fighter.action === 'attack4') {
      // Hit 4 Finisher: Coiled pivot chamber (0..0.36) -> Full-extension Spinning Roundhouse Kick (0.38..0.58)
      if (progress < 0.36) {
        const t = easeInOutCubic(progress / 0.36);
        hipHeight = lerp(40, 28, t);
        hipOffsetX = lerp(0, -16, t) * f;
        torsoLean = lerp(0.15, -0.52, t) * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: -26 * f, y: -22 };
        handRTarget = { x: -20 * f, y: -6 };
        handLTarget = { x: 22 * f, y: 8 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
        hipHeight = lerp(28, 42, snap);
        hipOffsetX = lerp(-16, 28, snap) * f;
        torsoLean = lerp(-0.52, -0.82, snap) * f;
        footL = { x: -14 * f, y: 0 };
        footR = { x: lerp(-24, 58, snap) * f, y: lerp(-22, -70, snap) };
        handRTarget = { x: -28 * f, y: -8 };
        handLTarget = { x: -18 * f, y: 16 };
      }
    } else if (fighter.action === 'skill1') {
      if (fighter.awakeningTimer > 0) {
        // P2 OVERHAUL: Continuous 4-phase kinetic chain (barrage -> 1-hand charge -> dragon fist thrust -> smooth recovery, ZERO joint TP!)
        if (fighter.azureUltS1Phase === 'finisher_charge') {
          const ch = easeInOutCubic(Math.min(1, fighter.azureUltS1Timer / 0.28));
          const tremor = Math.sin(worldTime * 54) * 1.4 * ch;
          hipHeight = lerp(32, 28, ch);
          hipOffsetX = lerp(12, -16, ch) * f;
          torsoLean = lerp(0.35, -0.24, ch) * f;
          footL = { x: lerp(-28, -32, ch) * f, y: 0 };
          footR = { x: lerp(28, 28, ch) * f, y: 0 };
          // Smooth shoulder-relative arc raising & cocking the right dragon fist high-back
          const arcLift = Math.sin(ch * Math.PI) * -14;
          handRTarget = {
            x: (lerp(24, -18, ch) + tremor) * f,
            y: lerp(-6, -38, ch) + arcLift + tremor * 0.6,
          };
          handLTarget = { x: lerp(18, -14, ch) * f, y: lerp(-2, 10, ch) };
          headWhip = lerp(0.08, -0.10, ch) * f;
        } else if (fighter.azureUltS1Phase === 'finisher_punch') {
          const punch = easeOutExpo(Math.min(1, fighter.azureUltS1Timer / 0.14));
          // Exact continuation from finisher_charge end pose: hips lead chest -> chest leads fist arc
          hipHeight = lerp(28, 31, punch);
          hipOffsetX = lerp(-16, 26, punch) * f;
          torsoLean = lerp(-0.24, 0.56, punch) * f;
          footL = { x: lerp(-32, -36, punch) * f, y: 0 };
          footR = { x: lerp(28, 40, punch) * f, y: 0 };
          const swingArc = Math.sin(punch * Math.PI) * -12;
          handRTarget = {
            x: lerp(-18, 52, punch) * f,
            y: lerp(-38, -6, punch) + swingArc,
          };
          handLTarget = { x: lerp(-14, -26, punch) * f, y: lerp(10, 14, punch) };
          headWhip = lerp(-0.10, 0.14, punch) * f;
        } else if (fighter.azureUltS1Phase === 'recovery') {
          // Dedicated smooth follow-through & recoil back to martial guard (fixes double-punch TP bug!)
          const rec = easeInOutCubic(Math.min(1, fighter.azureUltS1Timer / 0.20));
          const overshoot = Math.sin(Math.min(1, rec * 2.2) * Math.PI) * 3.5;
          hipHeight = lerp(31, 40, rec);
          hipOffsetX = lerp(26, 4, rec) * f;
          torsoLean = lerp(0.56, 0.14, rec) * f;
          footL = { x: lerp(-36, -24, rec) * f, y: 0 };
          footR = { x: lerp(40, 24, rec) * f, y: 0 };
          handRTarget = { x: (lerp(52, 20, rec) + overshoot) * f, y: lerp(-6, 4, rec) };
          handLTarget = { x: lerp(-26, -14, rec) * f, y: lerp(14, 8, rec) };
          headWhip = lerp(0.14, 0, rec) * f;
        } else {
          // Phase-locked advancing martial barrage with smooth settle into finisher_charge
          const flurryPhase = fighter.azureUltS1Timer * 44;
          const settle = fighter.barrageShotsLeft <= 2 ? 0.35 : 1.0;
          const flurry = Math.sin(flurryPhase) * settle;
          const cosFlurry = Math.cos(flurryPhase) * settle;
          hipHeight = 32;
          hipOffsetX = lerp(12, 16, settle) * f;
          torsoLean = (0.35 + 0.10 * settle + flurry * 0.08) * f;
          footL = { x: (-28 + flurry * 7) * f, y: 0 };
          footR = { x: (28 - flurry * 7) * f, y: 0 };
          handRTarget = { x: (24 + flurry * 24) * f, y: -6 + cosFlurry * 9 };
          handLTarget = { x: (18 - flurry * 24) * f, y: -2 - cosFlurry * 9 };
          headWhip = 0.08 * f;
        }
      } else if (progress < 0.24) {
        // Base Shockwave Palm: Rooted horse stance -> twin blazing palm thrust forward!
        const coil = easeInOutCubic(progress / 0.24);
        hipHeight = lerp(38, 25, coil);
        hipOffsetX = lerp(0, -14, coil) * f;
        torsoLean = lerp(0.2, -0.22, coil) * f;
        footL = { x: -28 * f, y: 0 };
        footR = { x: 26 * f, y: 0 };
        handRTarget = { x: -16 * f, y: 12 };
        handLTarget = { x: -10 * f, y: 16 };
      } else {
        const blast = easeOutExpo((progress - 0.24) / 0.45);
        hipHeight = lerp(25, 31, blast);
        hipOffsetX = lerp(-14, 24, blast) * f;
        torsoLean = lerp(-0.22, 0.56, blast) * f;
        footL = { x: -34 * f, y: 0 };
        footR = { x: 36 * f, y: 0 };
        handRTarget = { x: lerp(-12, 44, blast) * f, y: -4 };
        handLTarget = { x: lerp(-8, 40, blast) * f, y: 4 };
      }
    } else if (fighter.action === 'skill2') {
      if (fighter.awakeningTimer > 0 || fighter.azureUltS2Phase !== 'none') {
        // P3 OVERHAUL: Continuous 5-phase kinetic chain (ZERO joint TP, dynamic launch & mid-air chamber!)
        const t2 = fighter.azureUltS2Timer;
        if (fighter.azureUltS2Phase === 'windup') {
          const w = easeInOutCubic(Math.min(1, t2 / 0.48));
          hipHeight = lerp(38, 34, w);
          torsoLean = lerp(0.05, -0.22, w) * f;
          footL = { x: -16 * f, y: 0 };
          footR = { x: lerp(18, 24, w) * f, y: lerp(0, -40, w) };
          handRTarget = { x: lerp(16, -18, w) * f, y: lerp(6, 8, w) };
          handLTarget = { x: lerp(-14, 20, w) * f, y: lerp(6, -10, w) };
          headWhip = lerp(0, -0.08, w) * f;
        } else if (fighter.azureUltS2Phase === 'stomp_shatter') {
          if (t2 < 0.16) {
            // Exact continuation from windup -> forceful stomp impact
            const st = easeOutExpo(t2 / 0.16);
            hipHeight = lerp(34, 22, st);
            torsoLean = lerp(-0.22, 0.40, st) * f;
            footL = { x: lerp(-16, -26, st) * f, y: 0 };
            footR = { x: lerp(24, 28, st) * f, y: lerp(-40, 0, st) };
            handRTarget = { x: lerp(-18, -28, st) * f, y: lerp(8, 14, st) };
            handLTarget = { x: lerp(20, 28, st) * f, y: lerp(-10, 10, st) };
            headWhip = lerp(-0.08, 0.14, st) * f;
          } else {
            // Coiled crouch holding shattered ground -> spring-loaded launch prep
            const prep = easeInOutCubic(Math.min(1, Math.max(0, (t2 - 1.1) / 0.4)));
            const tremor = Math.sin(worldTime * 46) * 0.9;
            hipHeight = lerp(22, 20, prep) + tremor * 0.3;
            torsoLean = lerp(0.40, 0.48, prep) * f;
            footL = { x: -26 * f, y: 0 };
            footR = { x: 28 * f, y: 0 };
            handRTarget = { x: -28 * f, y: 14 + tremor * 0.4 };
            handLTarget = { x: 28 * f, y: 10 - tremor * 0.4 };
            headWhip = 0.14 * f;
          }
        } else if (fighter.azureUltS2Phase === 'sky_launch_hold') {
          if (t2 < 0.75) {
            // Dynamic upward martial leap (legs trail cleanly, arms drive downward — NOT stuck in ground/leg-raise!)
            const lp = easeOutExpo(t2 / 0.75);
            hipHeight = lerp(20, 46, lp);
            torsoLean = lerp(0.48, -0.08, lp) * f;
            footL = { x: lerp(-26, -16, lp) * f, y: lerp(0, -14, lp) };
            footR = { x: lerp(28, 18, lp) * f, y: lerp(0, -22, lp) };
            handRTarget = { x: lerp(-28, -22, lp) * f, y: lerp(14, 6, lp) };
            handLTarget = { x: lerp(28, 24, lp) * f, y: lerp(10, 4, lp) };
            headWhip = lerp(0.14, -0.06, lp) * f;
          } else {
            // Smoothly transition from airborne ascent into elevated Dragon-Guard chambered kick readiness
            const ch = easeInOutCubic(Math.min(1, (t2 - 0.75) / 0.85));
            const hoverBreath = Math.sin(worldTime * 6) * 1.4 * ch;
            hipHeight = lerp(46, 44, ch);
            torsoLean = lerp(-0.08, -0.22, ch) * f;
            footL = { x: -16 * f, y: -14 };
            footR = { x: lerp(18, 26, ch) * f, y: lerp(-22, -42, ch) + hoverBreath };
            handRTarget = { x: lerp(-22, -28, ch) * f, y: lerp(6, -16, ch) - hoverBreath };
            handLTarget = { x: lerp(24, 28, ch) * f, y: lerp(4, -18, ch) + hoverBreath };
            headWhip = -0.08 * f;
          }
        } else if (fighter.azureUltS2Phase === 'dragon_coil') {
          // Mid-air sky-kick charge while Thanh Long glides straight-ish undulating from behind
          const c = easeInOutCubic(Math.min(1, t2 / 0.65));
          const pivotIn = easeInOutCubic(Math.min(1, Math.max(0, (t2 - 4.60) / 0.40)));
          const qiTremor = Math.sin(worldTime * 22) * 1.6;
          hipHeight = lerp(44, 42, c);
          torsoLean = lerp(-0.22, -0.34, c) * f;
          footL = { x: lerp(-16, -18, c) * f, y: lerp(-14, -18, c) };
          footR = { x: lerp(26, 22, c) * f, y: lerp(-42, -48, c) + qiTremor };
          handRTarget = { x: lerp(-28, -32, c) * f, y: lerp(-16, -20, c) - qiTremor * 0.6 };
          handLTarget = { x: lerp(28, 22, c) * f, y: lerp(-18, -24, c) + qiTremor * 0.6 };
          headWhip = -0.10 * f;
          wholeBodyRotation = lerp(0, 0.24, pivotIn) * f;
        } else if (fighter.azureUltS2Phase === 'dive_rend') {
          // Exact continuation from dragon_coil -> explosive extended Sky-Rend Dive Kick
          const d = easeOutExpo(Math.min(1, t2 / 0.22));
          hipHeight = lerp(42, 38, d);
          torsoLean = lerp(-0.34, -0.62, d) * f;
          footL = { x: lerp(-18, -24, d) * f, y: lerp(-18, -28, d) };
          footR = { x: lerp(22, 50, d) * f, y: lerp(-48, 14, d) };
          handRTarget = { x: lerp(-32, -30, d) * f, y: lerp(-20, -18, d) };
          handLTarget = { x: lerp(22, -16, d) * f, y: lerp(-24, -28, d) };
          headWhip = lerp(-0.10, 0.12, d) * f;
          wholeBodyRotation = lerp(0.24, 0.34, d) * f;
        } else {
          // tornado_impact: absorb crater landing smoothly -> rise into commanding martial stance
          if (t2 < 0.22) {
            const imp = easeOutExpo(t2 / 0.22);
            hipHeight = lerp(38, 24, imp);
            torsoLean = lerp(-0.62, 0.36, imp) * f;
            footL = { x: lerp(-24, -30, imp) * f, y: lerp(-28, 0, imp) };
            footR = { x: lerp(50, 32, imp) * f, y: lerp(14, 0, imp) };
            handRTarget = { x: lerp(-30, -26, imp) * f, y: lerp(-18, 10, imp) };
            handLTarget = { x: lerp(-16, 28, imp) * f, y: lerp(-28, 4, imp) };
            wholeBodyRotation = lerp(0.34, 0, imp) * f;
          } else {
            const rise = easeInOutCubic(Math.min(1, (t2 - 0.22) / 0.65));
            hipHeight = lerp(24, 38, rise);
            torsoLean = lerp(0.36, 0.14, rise) * f;
            footL = { x: lerp(-30, -24, rise) * f, y: 0 };
            footR = { x: lerp(32, 26, rise) * f, y: 0 };
            handRTarget = { x: lerp(-26, 20, rise) * f, y: lerp(10, -4, rise) };
            handLTarget = { x: lerp(28, -18, rise) * f, y: lerp(4, 6, rise) };
            wholeBodyRotation = 0;
          }
        }
      } else if (fighter.azureBaseS2Phase === 'startup') {
        // Part 3 Heroic Overhaul: Deep spring-loaded martial crouch (hip leads chest, fists chambered)
        const coil = easeOutExpo(Math.min(1, fighter.azureBaseS2Timer / 0.10));
        hipHeight = lerp(38, 22, coil);
        hipOffsetX = lerp(0, -10, coil) * f;
        torsoLean = lerp(0.12, 0.48, coil) * f;
        footL = { x: -22 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: -24 * f, y: 14 };
        handLTarget = { x: 16 * f, y: 16 };
        headWhip = 0.16 * f;
      } else if (fighter.azureBaseS2Phase === 'air_rise') {
        // Explosive skyward dragon-knee leap with swept arms
        const riseT = Math.min(1, fighter.azureBaseS2Timer / 0.28);
        hipHeight = 46;
        torsoLean = lerp(-0.14, -0.34, riseT) * f;
        footL = { x: -16 * f, y: -22 };
        footR = { x: lerp(16, 26, riseT) * f, y: lerp(-24, -38, riseT) };
        handRTarget = { x: -24 * f, y: lerp(-10, -24, riseT) };
        handLTarget = { x: 26 * f, y: lerp(-14, -28, riseT) };
        wholeBodyRotation = lerp(-0.34, -0.18, riseT) * f;
      } else if (fighter.azureBaseS2Phase === 'apex_hang') {
        // Heroic mid-air silhouette: striking heel cocked high, lead hand sighting target
        hipHeight = 45;
        torsoLean = -0.48 * f;
        footL = { x: -20 * f, y: -28 };
        footR = { x: 28 * f, y: -38 };
        handRTarget = { x: -28 * f, y: -24 };
        handLTarget = { x: 28 * f, y: 6 };
        wholeBodyRotation = -0.12 * f;
        headWhip = 0.18 * f;
      } else if (fighter.azureBaseS2Phase === 'descend_strike') {
        // Full-extension comet dive kick (anatomical reach, trailing arm swept back)
        hipHeight = 36;
        torsoLean = -0.72 * f;
        footL = { x: -26 * f, y: -30 };
        footR = { x: 52 * f, y: 14 };
        handRTarget = { x: -34 * f, y: -22 };
        handLTarget = { x: -20 * f, y: -30 };
        wholeBodyRotation = 0.30 * f;
        headWhip = 0.12 * f;
      } else {
        // Three-point superhero landing crouch with crisp overshoot settle
        const rec = easeOutExpo(Math.min(1, fighter.azureBaseS2Timer / 0.20));
        hipHeight = lerp(21, 37, rec);
        hipOffsetX = lerp(14, 0, rec) * f;
        torsoLean = lerp(0.56, 0.10, rec) * f;
        footL = { x: lerp(-32, -22, rec) * f, y: 0 };
        footR = { x: lerp(34, 24, rec) * f, y: 0 };
        handRTarget = { x: lerp(28, 22, rec) * f, y: lerp(18, 2, rec) };
        handLTarget = { x: lerp(-24, -16, rec) * f, y: lerp(12, -2, rec) };
      }
    } else if (fighter.action === 'ultimate') {
      const beam = easeOutExpo(Math.min(1, progress / 0.3));
      hipHeight = 27;
      hipOffsetX = lerp(-16, 18, beam) * f;
      torsoLean = lerp(-0.32, 0.52, beam) * f;
      footL = { x: -36 * f, y: 0 };
      footR = { x: 36 * f, y: 0 };
      handRTarget = { x: lerp(-18, 44, beam) * f, y: -6 };
      handLTarget = { x: lerp(-14, 42, beam) * f, y: 4 };
    }
  } else if (isVoid) {
    // ================= VOID REAPER DUAL-SCYTHE KEYFRAMES =================
    if (fighter.action === 'attack1') {
      // Wide Right-Hand Outward Reaping Cleave: coiled wind-up (0..0.36) -> peak sweep (0.38..0.58)
      if (progress < 0.36) {
        const t = easeInOutCubic(progress / 0.36);
        hipHeight = lerp(38, 27, t);
        hipOffsetX = lerp(0, -16, t) * f;
        torsoLean = lerp(0.25, -0.46, t) * f;
        handRTarget = { x: -26 * f, y: -18 };
        handLTarget = { x: -16 * f, y: 16 };
        swordAngle = f === 1 ? -2.65 : Math.PI + 2.65;
        offhandAngle = f === 1 ? Math.PI + 0.5 : -0.5;
      } else {
        const swing = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
        hipHeight = lerp(27, 30, swing);
        hipOffsetX = lerp(-16, 30, swing) * f;
        torsoLean = lerp(-0.46, 0.72, swing) * f;
        footL = { x: -32 * f, y: 0 };
        footR = { x: 38 * f, y: 0 };
        const armAng = lerp(-2.45, 0.7, swing);
        handRTarget = { x: Math.cos(armAng) * 40 * f, y: Math.sin(armAng) * 32 };
        handLTarget = { x: -22 * f, y: 12 };
        swordAngle = f === 1 ? lerp(-2.65, 0.95, swing) : Math.PI - lerp(-2.65, 0.95, swing);
        offhandAngle = f === 1 ? Math.PI + 0.35 : -0.35;
      }
    } else if (fighter.action === 'attack2') {
      // Cross-Body Left-Hand Reverse Scythe Sweep: coiled wind-up (0..0.36) -> peak sweep (0.38..0.58)
      if (progress < 0.36) {
        const t = easeInOutCubic(progress / 0.36);
        hipHeight = lerp(34, 25, t);
        hipOffsetX = lerp(0, -14, t) * f;
        torsoLean = lerp(0.45, 0.68, t) * f;
        handLTarget = { x: -24 * f, y: 22 };
        handRTarget = { x: 22 * f, y: 12 };
        offhandAngle = f === 1 ? 1.95 : Math.PI - 1.95;
        swordAngle = f === 1 ? 0.6 : Math.PI - 0.6;
      } else {
        const swing = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
        hipHeight = lerp(25, 40, swing);
        hipOffsetX = lerp(-14, 28, swing) * f;
        torsoLean = lerp(0.68, -0.34, swing) * f;
        footL = { x: -30 * f, y: 0 };
        footR = { x: 36 * f, y: 0 };
        const armAng = lerp(1.65, -1.9, swing);
        handLTarget = { x: Math.cos(armAng) * 40 * f, y: Math.sin(armAng) * 34 };
        handRTarget = { x: -20 * f, y: 10 };
        offhandAngle = f === 1 ? lerp(1.95, -2.25, swing) : Math.PI - lerp(1.95, -2.25, swing);
        swordAngle = f === 1 ? Math.PI - 0.4 : 0.4;
      }
    } else if (fighter.action === 'attack3') {
      // Twin-Scythe X-Scissor Execution Lunge: heavy wind-up (0..0.36) -> full-extension cleave (0.38..0.58)
      if (progress < 0.36) {
        const t = easeInOutCubic(progress / 0.36);
        hipHeight = lerp(38, 21, t);
        hipOffsetX = lerp(0, -22, t) * f;
        torsoLean = lerp(0.1, -0.52, t) * f;
        footL = { x: -28 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: -28 * f, y: -24 };
        handLTarget = { x: -28 * f, y: 20 };
        swordAngle = f === 1 ? -2.75 : Math.PI + 2.75;
        offhandAngle = f === 1 ? 2.65 : Math.PI - 2.65;
      } else {
        const swing = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
        hipHeight = lerp(21, 29, swing);
        hipOffsetX = lerp(-22, 36, swing) * f;
        torsoLean = lerp(-0.52, 0.86, swing) * f;
        footL = { x: -36 * f, y: 0 };
        footR = { x: 42 * f, y: 0 };
        handRTarget = { x: lerp(-26, 42, swing) * f, y: lerp(-22, 14, swing) };
        handLTarget = { x: lerp(-26, 40, swing) * f, y: lerp(20, -16, swing) };
        swordAngle = f === 1 ? lerp(-2.75, 0.44, swing) : Math.PI - lerp(-2.75, 0.44, swing);
        offhandAngle = f === 1 ? lerp(2.65, -0.46, swing) : Math.PI - lerp(2.65, -0.46, swing);
      }
    } else if (fighter.action === 'skill1') {
      if (fighter.awakeningTimer > 0) {
        // Awakened Void: Void Rift Annihilation — twin-hand spatial portal tear!
        const open = easeOutExpo(Math.min(1, progress / 0.35));
        hipHeight = lerp(42, 52, open);
        torsoLean = lerp(0.15, -0.26, open) * f;
        footL = { x: -22 * f, y: -6 };
        footR = { x: 24 * f, y: -4 };
        handRTarget = { x: lerp(8, 36, open) * f, y: -22 };
        handLTarget = { x: lerp(-8, -32, open) * f, y: -18 };
        swordAngle = f === 1 ? -1.4 : Math.PI + 1.4;
        offhandAngle = f === 1 ? -1.8 : Math.PI + 1.8;
      } else if (progress < 0.24) {
        // Base Shadow Step: Vanish crouch -> behind-target twin-scythe X-backstab
        const t = easeInOutCubic(progress / 0.24);
        hipHeight = lerp(36, 18, t);
        torsoLean = 0.72 * f;
        handRTarget = { x: -16 * f, y: 14 };
        handLTarget = { x: 16 * f, y: 14 };
        swordAngle = f === 1 ? Math.PI - 0.3 : 0.3;
        offhandAngle = f === 1 ? 0.3 : Math.PI - 0.3;
      } else {
        const snap = easeOutExpo((progress - 0.24) / 0.44);
        hipHeight = lerp(20, 32, snap);
        hipOffsetX = lerp(-12, 26, snap) * f;
        torsoLean = lerp(0.82, 0.56, snap) * f;
        footL = { x: -34 * f, y: 0 };
        footR = { x: 34 * f, y: 0 };
        handRTarget = { x: 38 * f, y: -12 };
        handLTarget = { x: 36 * f, y: 14 };
        swordAngle = f === 1 ? -0.35 : Math.PI + 0.35;
        offhandAngle = f === 1 ? 0.35 : Math.PI - 0.35;
      }
    } else if (fighter.action === 'skill2') {
      // Soul Pull: Left palm raised channeling gravitational void orb, right scythe coiled back
      const cast = easeOutExpo(Math.min(1, progress / 0.35));
      hipHeight = 40;
      torsoLean = lerp(0.15, -0.22, cast) * f;
      footL = { x: -24 * f, y: 0 };
      footR = { x: 24 * f, y: 0 };
      handLTarget = { x: lerp(10, 38, cast) * f, y: -14 };
      handRTarget = { x: -24 * f, y: 10 };
      offhandAngle = f === 1 ? -0.6 : Math.PI + 0.6;
      swordAngle = f === 1 ? Math.PI - 0.45 : 0.45;
    } else if (fighter.action === 'ultimate') {
      // Eclipse Annihilation: Floating dark scythe ritual (0..0.72) -> Colossal overhead crimson cleave!
      if (progress < 0.72) {
        const hover = Math.sin(worldTime * 14) * 5;
        hipHeight = 52 + hover;
        torsoLean = -0.22 * f;
        footL = { x: -16 * f, y: -14 };
        footR = { x: 16 * f, y: -10 };
        handRTarget = { x: 26 * f, y: -32 };
        handLTarget = { x: -26 * f, y: -30 };
        swordAngle = f === 1 ? -1.1 : Math.PI + 1.1;
        offhandAngle = f === 1 ? -2.0 : Math.PI + 2.0;
      } else {
        const cleave = easeOutExpo((progress - 0.72) / 0.24);
        hipHeight = lerp(50, 26, cleave);
        hipOffsetX = lerp(-12, 34, cleave) * f;
        torsoLean = lerp(-0.35, 0.85, cleave) * f;
        footL = { x: -34 * f, y: 0 };
        footR = { x: 38 * f, y: 0 };
        handRTarget = { x: 40 * f, y: lerp(-34, 18, cleave) };
        handLTarget = { x: 34 * f, y: lerp(-30, 22, cleave) };
        swordAngle = f === 1 ? lerp(-1.8, 0.65, cleave) : Math.PI - lerp(-1.8, 0.65, cleave);
        offhandAngle = f === 1 ? lerp(-2.0, 0.85, cleave) : Math.PI - lerp(-2.0, 0.85, cleave);
      }
    }
  } else if (fighter.action === 'attack1') {
    // Crimson Swordsman Hit 1: coiled wind-up (0..0.36) -> downward katana snap (0.38..0.58)
    if (progress < 0.36) {
      const t = easeInOutCubic(progress / 0.36);
      hipHeight = lerp(40, 31, t);
      hipOffsetX = lerp(0, -14, t) * f;
      torsoLean = lerp(0.15, -0.4, t) * f;
      footL = { x: -22 * f, y: 0 };
      footR = { x: 18 * f, y: 0 };
      const armAng = lerp(-1.2, -2.6, t);
      handRTarget = { x: Math.cos(armAng) * 32 * f, y: Math.sin(armAng) * 32 };
      handLTarget = { x: Math.cos(armAng + 0.28) * 24 * f, y: Math.sin(armAng + 0.28) * 24 };
      swordAngle = f === 1 ? lerp(-1.5, -2.85, t) : Math.PI - lerp(-1.5, -2.85, t);
    } else {
      const swing = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
      hipHeight = lerp(31, 30, swing);
      hipOffsetX = lerp(-14, 28, swing) * f;
      torsoLean = lerp(-0.4, 0.68, swing) * f;
      footL = { x: -30 * f, y: 0 };
      footR = { x: 36 * f, y: 0 };
      const armAng = lerp(-2.6, 0.82, swing);
      handRTarget = { x: Math.cos(armAng) * 38 * f, y: Math.sin(armAng) * 34 };
      handLTarget = { x: -16 * f, y: 14 };
      swordAngle = f === 1 ? lerp(-2.85, 1.08, swing) : Math.PI - lerp(-2.85, 1.08, swing);
    }
  } else if (fighter.action === 'attack2') {
    // Crimson Swordsman Hit 2: low chamber (0..0.36) -> rising diagonal slash (0.38..0.58)
    if (progress < 0.36) {
      const t = easeInOutCubic(progress / 0.36);
      hipHeight = lerp(34, 26, t);
      hipOffsetX = lerp(6, -16, t) * f;
      torsoLean = lerp(0.45, 0.66, t) * f;
      footL = { x: -26 * f, y: 0 };
      footR = { x: 26 * f, y: 0 };
      const armAng = lerp(0.8, 1.6, t);
      handRTarget = { x: Math.cos(armAng) * 30 * f, y: Math.sin(armAng) * 30 };
      handLTarget = { x: -14 * f, y: 16 };
      swordAngle = f === 1 ? lerp(1.0, 1.9, t) : Math.PI - lerp(1.0, 1.9, t);
    } else {
      const swing = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
      hipHeight = lerp(26, 41, swing);
      hipOffsetX = lerp(-16, 28, swing) * f;
      torsoLean = lerp(0.66, -0.36, swing) * f;
      footL = { x: -28 * f, y: 0 };
      footR = { x: 34 * f, y: 0 };
      const armAng = lerp(1.6, -1.96, swing);
      handRTarget = { x: Math.cos(armAng) * 38 * f, y: Math.sin(armAng) * 36 };
      handLTarget = { x: -18 * f, y: 10 };
      swordAngle = f === 1 ? lerp(1.9, -2.3, swing) : Math.PI - lerp(1.9, -2.3, swing);
    }
  } else if (fighter.action === 'attack3') {
    // Crimson Swordsman Hit 3 Finisher: deep draw coil (0..0.36) -> full-extension cleave (0.38..0.58)
    if (progress < 0.36) {
      const t = easeInOutCubic(progress / 0.36);
      hipHeight = lerp(38, 23, t);
      hipOffsetX = lerp(0, -20, t) * f;
      torsoLean = lerp(-0.1, -0.56, t) * f;
      footL = { x: -26 * f, y: 0 };
      footR = { x: 22 * f, y: 0 };
      const armAng = lerp(-1.8, -2.9, t);
      handRTarget = { x: Math.cos(armAng) * 34 * f, y: Math.sin(armAng) * 26 };
      handLTarget = { x: Math.cos(armAng + 0.2) * 26 * f, y: Math.sin(armAng + 0.2) * 22 };
      swordAngle = f === 1 ? lerp(-2.1, -3.05, t) : Math.PI - lerp(-2.1, -3.05, t);
    } else {
      const swing = easeOutExpo(Math.min(1, (progress - 0.36) / 0.24));
      hipHeight = lerp(23, 28, swing);
      hipOffsetX = lerp(-20, 36, swing) * f;
      torsoLean = lerp(-0.56, 0.84, swing) * f;
      footL = { x: -34 * f, y: 0 };
      footR = { x: 40 * f, y: 0 };
      const armAng = lerp(-2.9, 0.16, swing);
      handRTarget = { x: Math.cos(armAng) * 40 * f, y: Math.sin(armAng) * 22 };
      handLTarget = { x: -22 * f, y: 12 };
      swordAngle = f === 1 ? lerp(-3.05, 0.12, swing) : Math.PI - lerp(-3.05, 0.12, swing);
    }
  } else if (fighter.action === 'skill1') {
    if (fighter.crimsonUltS1Phase !== 'none') {
      const p = fighter.crimsonUltS1Timer;
      if (fighter.crimsonUltS1Phase === 'windup') {
        const c = easeOutCubic(p);
        hipHeight = lerp(38, 22, c);
        hipOffsetX = lerp(0, -14, c) * f;
        torsoLean = lerp(0.2, 0.72, c) * f;
        footL = { x: -32 * f, y: 0 };
        footR = { x: 26 * f, y: 0 };
        handRTarget = { x: lerp(-8, -34, c) * f, y: lerp(6, -12, c) };
        handLTarget = { x: 24 * f, y: 6 };
        swordAngle = f === 1 ? Math.PI - 0.18 : 0.18;
        headWhip = -0.18 * f;
      } else if (fighter.crimsonUltS1Phase === 'lunge') {
        hipHeight = 26;
        hipOffsetX = 18 * f;
        torsoLean = 0.88 * f;
        footL = { x: -38 * f, y: -4 };
        footR = { x: 32 * f, y: 0 };
        handRTarget = { x: -36 * f, y: -6 };
        handLTarget = { x: 30 * f, y: 4 };
        swordAngle = f === 1 ? Math.PI - 0.08 : 0.08;
        headWhip = -0.22 * f;
      } else if (fighter.crimsonUltS1Phase === 'kick_launch') {
        // 3-beat kinetic rising crescent roundhouse kick (NO STATUE!):
        // Beat 1 (0..0.22): explosive crouch chamber -> Beat 2 (0.22..0.72): 150-deg sweeping crescent kick -> Beat 3 (0.72..1): spring takeoff squat
        if (p < 0.22) {
          const c = easeOutCubic(p / 0.22);
          hipHeight = lerp(34, 20, c);
          hipOffsetX = lerp(10, -8, c) * f;
          torsoLean = lerp(0.72, 0.36, c) * f;
          footL = { x: -18 * f, y: 0 };
          footR = { x: lerp(22, -10, c) * f, y: lerp(0, -18, c) };
          handRTarget = { x: lerp(-30, -24, c) * f, y: lerp(-4, 10, c) };
          handLTarget = { x: lerp(24, 16, c) * f, y: lerp(4, -6, c) };
          swordAngle = f === 1 ? Math.PI - 0.22 : 0.22;
          headWhip = -0.16 * f;
        } else if (p < 0.72) {
          const k = easeOutExpo((p - 0.22) / 0.5);
          hipHeight = lerp(20, 46, k);
          hipOffsetX = lerp(-8, 12, k) * f;
          torsoLean = lerp(0.36, -0.68, k) * f;
          footL = { x: -12 * f, y: 0 };
          const kickAng = lerp(0.95, -1.62, k);
          footR = {
            x: (Math.cos(kickAng) * 62 + 8) * f,
            y: Math.min(-4, Math.sin(kickAng) * 66 - 22),
          };
          handRTarget = { x: lerp(-24, -34, k) * f, y: lerp(10, 14, k) };
          handLTarget = { x: lerp(16, 30, k) * f, y: lerp(-6, -22, k) };
          const swAng = lerp(Math.PI - 0.22, Math.PI - 0.78, k);
          swordAngle = f === 1 ? swAng : Math.PI - swAng;
          headWhip = lerp(-0.16, -0.46, k) * f;
        } else {
          const sq = easeInOutCubic((p - 0.72) / 0.28);
          hipHeight = lerp(46, 22, sq);
          hipOffsetX = lerp(12, 4, sq) * f;
          torsoLean = lerp(-0.68, 0.52, sq) * f;
          footL = { x: lerp(-12, -24, sq) * f, y: 0 };
          footR = { x: lerp(18, 22, sq) * f, y: lerp(-72, 0, sq) };
          handRTarget = { x: lerp(-34, -26, sq) * f, y: lerp(14, -14, sq) };
          handLTarget = { x: lerp(30, 18, sq) * f, y: lerp(-22, 8, sq) };
          const swAng = lerp(Math.PI - 0.78, -2.55, sq);
          swordAngle = f === 1 ? swAng : Math.PI - swAng;
          headWhip = lerp(-0.46, 0.18, sq) * f;
        }
      } else if (fighter.crimsonUltS1Phase === 'leap_slash') {
        // 3-beat aerial spring-leap -> mid-air overhead cock -> violent 210-deg diagonal slash -> ink-vanish dash!
        if (p < 0.28) {
          const u = easeOutCubic(p / 0.28);
          hipHeight = lerp(24, 46, u);
          hipOffsetX = lerp(4, -6, u) * f;
          torsoLean = lerp(0.52, -0.52, u) * f;
          footL = { x: lerp(-24, -28, u) * f, y: lerp(0, -26, u) };
          footR = { x: lerp(22, 16, u) * f, y: lerp(0, -20, u) };
          handRTarget = { x: lerp(-26, -32, u) * f, y: lerp(-14, -34, u) };
          handLTarget = { x: lerp(18, -14, u) * f, y: lerp(8, -22, u) };
          const ang = lerp(-2.2, -2.62, u);
          swordAngle = f === 1 ? ang : Math.PI - ang;
          headWhip = -0.32 * f;
        } else if (p < 0.74) {
          const s = easeOutExpo((p - 0.28) / 0.46);
          hipHeight = lerp(46, 38, s);
          hipOffsetX = lerp(-6, 18, s) * f;
          torsoLean = lerp(-0.52, 0.78, s) * f;
          footL = { x: lerp(-28, -34, s) * f, y: lerp(-26, -12, s) };
          footR = { x: lerp(16, 28, s) * f, y: lerp(-20, -24, s) };
          const ang = lerp(-2.62, 0.56, s);
          handRTarget = {
            x: Math.cos(ang) * 44 * f,
            y: Math.sin(ang) * 32 - 8,
          };
          handLTarget = { x: lerp(-14, -34, s) * f, y: lerp(-22, 14, s) };
          swordAngle = f === 1 ? ang : Math.PI - ang;
          headWhip = lerp(-0.32, 0.36, s) * f;
        } else {
          const v = easeOutCubic((p - 0.74) / 0.26);
          hipHeight = lerp(38, 32, v);
          hipOffsetX = lerp(18, 28, v) * f;
          torsoLean = lerp(0.78, 0.94, v) * f;
          footL = { x: lerp(-34, -44, v) * f, y: lerp(-12, -16, v) };
          footR = { x: lerp(28, -24, v) * f, y: lerp(-24, -8, v) };
          handRTarget = { x: 40 * f, y: 12 };
          handLTarget = { x: -34 * f, y: 14 };
          swordAngle = f === 1 ? 0.42 : Math.PI - 0.42;
          headWhip = 0.42 * f;
        }
      } else if (fighter.crimsonUltS1Phase === 'clones_rush') {
        // Hovering directly OVERHEAD above opponent pointing katana razor-straight DOWNWARD with coiled tremor!
        const tremor = Math.sin(worldTime * 68) * 1.6;
        hipHeight = 44 + Math.sin(worldTime * 18) * 1.5;
        torsoLean = 0.34 * f;
        footL = { x: -22 * f, y: -22 };
        footR = { x: 20 * f, y: -14 };
        handRTarget = { x: (10 + tremor) * f, y: -4 };
        handLTarget = { x: (5 + tremor * 0.7) * f, y: 0 };
        swordAngle = Math.PI * 0.5;
        headWhip = 0.52 * f;
      } else {
        // Final XOẸT vertical meteor plunge -> low zanshin samurai skid!
        if (p < 0.26) {
          const d = easeOutExpo(p / 0.26);
          hipHeight = lerp(44, 34, d);
          torsoLean = lerp(0.34, 0.48, d) * f;
          footL = { x: -16 * f, y: -34 };
          footR = { x: 18 * f, y: -26 };
          handRTarget = { x: 14 * f, y: 12 };
          handLTarget = { x: 8 * f, y: 10 };
          swordAngle = Math.PI * 0.5;
          headWhip = 0.48 * f;
        } else {
          const z = easeOutExpo((p - 0.26) / 0.74);
          hipHeight = lerp(34, 22, z);
          hipOffsetX = lerp(4, 16, z) * f;
          torsoLean = lerp(0.48, 0.68, z) * f;
          footL = { x: lerp(-16, -40, z) * f, y: 0 };
          footR = { x: lerp(18, 38, z) * f, y: 0 };
          handRTarget = { x: lerp(14, 42, z) * f, y: lerp(12, 16, z) };
          handLTarget = { x: lerp(8, -32, z) * f, y: lerp(10, 6, z) };
          const sw = lerp(Math.PI * 0.5, 0.26, z);
          swordAngle = f === 1 ? sw : Math.PI - sw;
          headWhip = lerp(0.48, 0.14, z) * f;
        }
      }
    } else {
    // Crimson Iaido Blink Slash
    const drew = progress >= 0.26;
    if (!drew) {
      const coil = easeInOutCubic(progress / 0.26);
      hipHeight = lerp(38, 21, coil);
      hipOffsetX = lerp(0, -14, coil) * f;
      torsoLean = lerp(0.3, 0.74, coil) * f;
      footL = { x: -28 * f, y: 0 };
      footR = { x: 26 * f, y: 0 };
      handRTarget = { x: -10 * f, y: 20 };
      handLTarget = { x: -16 * f, y: 20 };
      swordAngle = f === 1 ? Math.PI - 0.05 : 0.05;
    } else {
      const snap = easeOutExpo((progress - 0.26) / 0.45);
      hipHeight = lerp(24, 31, snap);
      hipOffsetX = lerp(26, 18, snap) * f;
      torsoLean = lerp(0.92, 0.68, snap) * f;
      footL = { x: -36 * f, y: 0 };
      footR = { x: 36 * f, y: 0 };
      handRTarget = { x: 36 * f, y: -4 };
      handLTarget = { x: -24 * f, y: 12 };
      swordAngle = f === 1 ? -0.04 : Math.PI + 0.04;
    }
    }
  } else if (fighter.action === 'skill2') {
    if (fighter.crimsonWallExecPhase !== 'none') {
      const wp = fighter.crimsonWallExecTimer;
      const ph = fighter.crimsonWallExecPhase;
      if (ph === 'windup') {
        // 0.00..0.50s (INTERRUPTIBLE): Strict hilt-grip javelin coil!
        // handR grips katana hilt pulled behind shoulder; handL extends forward-LOW (y=+12) as balance/aim hand — NEVER touching the blade!
        const c = easeOutCubic(Math.min(1, wp));
        const tremor = Math.sin(worldTime * 58) * (0.9 + c * 1.4);
        hipHeight = lerp(40, 31, c);
        hipOffsetX = lerp(0, -14, c) * f;
        torsoLean = lerp(0.08, -0.34, c) * f;
        headWhip = lerp(0, 0.22, c) * f;
        footL = { x: lerp(-22, -32, c) * f, y: 0 };
        footR = { x: lerp(22, 28, c) * f, y: 0 };
        handRTarget = { x: (lerp(12, -18, c) + tremor) * f, y: lerp(-8, -14, c) };
        handLTarget = { x: (lerp(16, 22, c) - tremor * 0.4) * f, y: lerp(8, 13, c) };
        swordAngle = f === 1 ? 0.0 : Math.PI;
      } else if (ph === 'throw' || ph === 'chest_impale' || ph === 'impale_flight') {
        // Kinetic-chain javelin throw: hips -> torso twist -> arm release -> natural relaxed follow-through (never frozen stiff!)
        const snap = easeOutExpo(Math.min(1, wp * 2.4));
        const settle = ph === 'throw' ? Math.max(0, Math.min(1, (wp - 0.45) / 0.55)) : 1;
        hipHeight = lerp(31, 36, snap);
        hipOffsetX = lerp(-14, lerp(26, 14, settle), snap) * f;
        torsoLean = lerp(-0.34, lerp(0.56, 0.24, settle), snap) * f;
        headWhip = lerp(0.22, -0.08, snap) * f;
        footL = { x: -32 * f, y: 0 };
        footR = { x: 34 * f, y: 0 };
        handRTarget = { x: lerp(-18, lerp(44, 28, settle), snap) * f, y: lerp(-14, lerp(-12, 8, settle), snap) };
        handLTarget = { x: lerp(22, -20, snap) * f, y: lerp(13, 14, snap) };
        swordAngle = f === 1 ? 0.0 : Math.PI;
      } else if (ph === 'wall_pin') {
        // Poised calm predator stance watching the wall-pinned victim before blink
        const breathe = Math.sin(worldTime * 6) * 1.2;
        hipHeight = 38 + breathe * 0.4;
        hipOffsetX = 6 * f;
        torsoLean = 0.14 * f;
        headWhip = -0.08 * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: 16 * f, y: 14 + breathe };
        handLTarget = { x: -16 * f, y: 12 - breathe };
        swordAngle = f === 1 ? 0.0 : Math.PI;
      } else if (ph === 'blink_grab') {
        // Skid-stop teleport arrival -> both hands reach out and lock 1:1 onto the lodged katana hilt!
        const skid = easeOutExpo(Math.min(1, wp / 0.45));
        const reach = easeInOutCubic(Math.max(0, Math.min(1, (wp - 0.35) / 0.65)));
        hipHeight = lerp(29, 37, skid);
        hipOffsetX = lerp(-12, 10, skid) * f;
        torsoLean = lerp(0.46, 0.26, skid) * f;
        headWhip = lerp(0.18, -0.10, reach) * f;
        footL = { x: lerp(-30, -24, skid) * f, y: 0 };
        footR = { x: lerp(30, 26, skid) * f, y: 0 };
        handRTarget = { x: lerp(10, 34, reach) * f, y: lerp(8, -10, reach) };
        handLTarget = { x: lerp(-10, 26, reach) * f, y: lerp(12, -6, reach) };
        swordAngle = f === 1 ? 0.0 : Math.PI;
      } else if (ph === 'yank_slowmo') {
        // 0..0.17: braced tension grip on lodged hilt; 0.17..1.0: ultra slow-mo visceral blade rip backward!
        if (wp < 0.17) {
          const brace = wp / 0.17;
          const jitter = Math.sin(worldTime * 52) * 1.3 * brace;
          hipHeight = lerp(37, 33, brace);
          hipOffsetX = lerp(10, 12, brace) * f;
          torsoLean = lerp(0.26, 0.34, brace) * f;
          footL = { x: -26 * f, y: 0 };
          footR = { x: 26 * f, y: 0 };
          handRTarget = { x: (34 + jitter) * f, y: -10 + jitter * 0.4 };
          handLTarget = { x: (26 - jitter * 0.6) * f, y: -6 };
          swordAngle = f === 1 ? 0.0 : Math.PI;
        } else {
          const yank = easeOutExpo(Math.max(0, Math.min(1, (wp - 0.17) / 0.72)));
          hipHeight = lerp(33, 40, yank);
          hipOffsetX = lerp(12, -20, yank) * f;
          torsoLean = lerp(0.34, -0.42, yank) * f;
          headWhip = lerp(0.10, -0.22, yank) * f;
          footL = { x: -32 * f, y: 0 };
          footR = { x: 24 * f, y: 0 };
          handRTarget = { x: lerp(34, -16, yank) * f, y: lerp(-10, -8, yank) };
          handLTarget = { x: lerp(26, -6, yank) * f, y: lerp(-6, -2, yank) };
          swordAngle = f === 1 ? lerp(0.0, -0.38, yank) : Math.PI - lerp(0.0, -0.38, yank);
        }
      } else if (ph === 'flame_raise') {
        // True SHOULDER-ARC interpolation raising katana smoothly high BEHIND head while 4-layer fire erupts!
        const raise = easeInOutCubic(Math.min(1, wp));
        const arcTheta = lerp(-0.38, -2.42, raise);
        const arcR = 38;
        const flameTremor = Math.sin(worldTime * 54) * 1.4 * raise;
        hipHeight = lerp(40, 44, raise);
        hipOffsetX = lerp(-20, -18, raise) * f;
        torsoLean = lerp(-0.42, -0.46, raise) * f;
        headWhip = -0.24 * f;
        footL = { x: -32 * f, y: 0 };
        footR = { x: 26 * f, y: 0 };
        handRTarget = {
          x: (Math.cos(arcTheta) * arcR + flameTremor) * f,
          y: Math.sin(arcTheta) * arcR - 6,
        };
        handLTarget = {
          x: (Math.cos(arcTheta + 0.24) * (arcR - 8) + flameTremor * 0.7) * f,
          y: Math.sin(arcTheta + 0.24) * (arcR - 8) - 4,
        };
        swordAngle = f === 1 ? lerp(-0.38, -2.48, raise) : Math.PI - lerp(-0.38, -2.48, raise);
      } else {
        // flame_cleave: Apex fire coil (0..0.38) -> Ultra slow-mo 220-deg SHOULDER-ARC downward execution cleave (0.38..1.0)!
        if (wp < 0.38) {
          const coil = easeInOutCubic(wp / 0.38);
          const tremor = Math.sin(worldTime * 64) * 1.7;
          hipHeight = lerp(44, 42, coil);
          hipOffsetX = lerp(-18, -22, coil) * f;
          torsoLean = lerp(-0.46, -0.52, coil) * f;
          headWhip = -0.26 * f;
          footL = { x: -34 * f, y: 0 };
          footR = { x: 28 * f, y: 0 };
          handRTarget = { x: (-28 + tremor) * f, y: -38 };
          handLTarget = { x: (-19 + tremor * 0.7) * f, y: -32 };
          swordAngle = f === 1 ? lerp(-2.48, -2.58, coil) : Math.PI - lerp(-2.48, -2.58, coil);
        } else {
          const cleave = easeOutExpo(Math.max(0, Math.min(1, (wp - 0.38) / 0.38)));
          const sweepTheta = lerp(-2.58, 0.76, cleave);
          const sweepR = 46;
          hipHeight = lerp(42, 24, cleave);
          hipOffsetX = lerp(-22, 34, cleave) * f;
          torsoLean = lerp(-0.52, 0.80, cleave) * f;
          headWhip = lerp(-0.26, 0.34, cleave) * f;
          footL = { x: -36 * f, y: 0 };
          footR = { x: 38 * f, y: 0 };
          handRTarget = { x: Math.cos(sweepTheta) * sweepR * f, y: Math.sin(sweepTheta) * sweepR };
          handLTarget = { x: Math.cos(sweepTheta - 0.22) * (sweepR - 10) * f, y: Math.sin(sweepTheta - 0.22) * (sweepR - 10) + 4 };
          swordAngle = f === 1 ? sweepTheta : Math.PI - sweepTheta;
        }
      }
    } else if (fighter.crimsonSpecialPhase !== 'none') {
      const sp = fighter.crimsonSpecialTimer;
      if (fighter.crimsonSpecialPhase === 'teleport_lock') {
        // Mid-air lock: both hands converge gripping katana hilt with blade pointing straight DOWN (+PI/2)
        const lockT = easeOutExpo(sp);
        hipHeight = 42;
        torsoLean = lerp(0.12, 0.28, lockT) * f;
        footL = { x: -16 * f, y: -16 };
        footR = { x: 14 * f, y: -12 };
        handRTarget = { x: lerp(18, 12, lockT) * f, y: lerp(-18, -4, lockT) };
        handLTarget = { x: lerp(-12, 6, lockT) * f, y: lerp(-10, -2, lockT) };
        swordAngle = Math.PI * 0.5;
      } else if (fighter.crimsonSpecialPhase === 'plunge_impale') {
        // Vertical plunge straight down with two-handed katana drive
        hipHeight = 38;
        torsoLean = 0.34 * f;
        footL = { x: -18 * f, y: -18 };
        footR = { x: 16 * f, y: -14 };
        handRTarget = { x: 12 * f, y: 10 };
        handLTarget = { x: 6 * f, y: 8 };
        swordAngle = Math.PI * 0.5;
      } else if (fighter.crimsonSpecialPhase === 'pin_hold') {
        // 1.0s ground pin: low planted stance, both hands pressing vertical katana into floor
        const breathe = Math.sin(sp * Math.PI * 4) * 1.4;
        hipHeight = 28 + breathe * 0.5;
        torsoLean = 0.42 * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: 16 * f, y: 12 + breathe };
        handLTarget = { x: 10 * f, y: 10 + breathe };
        swordAngle = Math.PI * 0.5;
      } else {
        // yank_kick: sharp upward katana pull (0..0.45) -> spinning roundhouse kick launch (0.45..1.0)
        if (sp < 0.45) {
          const yank = easeOutExpo(sp / 0.45);
          hipHeight = lerp(28, 40, yank);
          torsoLean = lerp(0.42, -0.22, yank) * f;
          footL = { x: -22 * f, y: 0 };
          footR = { x: 20 * f, y: 0 };
          handRTarget = { x: lerp(16, -8, yank) * f, y: lerp(12, -32, yank) };
          handLTarget = { x: lerp(10, -18, yank) * f, y: lerp(10, 6, yank) };
          swordAngle = f === 1 ? lerp(Math.PI * 0.5, -1.95, yank) : lerp(Math.PI * 0.5, Math.PI + 1.95, yank);
        } else {
          const kick = easeOutExpo((sp - 0.45) / 0.55);
          hipHeight = 38;
          torsoLean = lerp(-0.22, -0.38, kick) * f;
          footL = { x: -16 * f, y: 0 };
          footR = { x: lerp(10, 44, kick) * f, y: lerp(-4, -26, kick) };
          handRTarget = { x: -14 * f, y: -22 };
          handLTarget = { x: -20 * f, y: 8 };
          swordAngle = f === 1 ? -2.1 : Math.PI + 2.1;
        }
      }
    } else if (progress < 0.16) {
      // Base Crimson Rising Crescent
      const coil = easeInOutCubic(progress / 0.16);
      hipHeight = lerp(38, 22, coil);
      torsoLean = lerp(0.25, 0.58, coil) * f;
      footL = { x: -22 * f, y: 0 };
      footR = { x: 22 * f, y: 0 };
      handRTarget = { x: 12 * f, y: 24 };
      handLTarget = { x: -12 * f, y: 22 };
      swordAngle = f === 1 ? 1.65 : Math.PI - 1.65;
    } else {
      const swing = easeOutExpo((progress - 0.16) / 0.52);
      hipHeight = 44;
      torsoLean = lerp(0.58, -0.45, swing) * f;
      footL = { x: -16 * f, y: -18 };
      footR = { x: 18 * f, y: -6 };
      const armAng = lerp(1.6, -2.25, swing);
      handRTarget = { x: Math.cos(armAng) * 36 * f, y: Math.sin(armAng) * 36 };
      handLTarget = { x: Math.cos(armAng + 0.25) * 26 * f, y: Math.sin(armAng + 0.25) * 26 };
      swordAngle = f === 1 ? lerp(1.85, -2.55, swing) : Math.PI - lerp(1.85, -2.55, swing);
      wholeBodyRotation = lerp(0, -0.32 * f, swing);
    }
  } else if (fighter.action === 'ultimate') {
    const flick = Math.sin(worldTime * 68);
    hipHeight = 29;
    torsoLean = (0.52 + flick * 0.12) * f;
    footL = { x: -28 * f, y: 0 };
    footR = { x: 30 * f, y: 0 };
    handRTarget = { x: (28 + flick * 8) * f, y: -8 + flick * 12 };
    handLTarget = { x: -18 * f, y: 14 };
    swordAngle = f === 1 ? -0.5 + flick * 0.55 : Math.PI + 0.5 - flick * 0.55;
  }

  // Awakened Void M1: Full 360-degree spinning Eclipse Halberd Cyclone
  if (
    isVoid &&
    fighter.awakeningTimer > 0 &&
    (fighter.action === 'attack1' || fighter.action === 'attack2' || fighter.action === 'attack3') &&
    progress >= 0.3
  ) {
    const spinT = Math.min(1, (progress - 0.3) / 0.5);
    wholeBodyRotation = spinT * Math.PI * 2 * f;
    swordAngle = spinT * Math.PI * 4 * f;
    offhandAngle = swordAngle + Math.PI;
  }

  // Multi-Stage Cinematic Awakening Cutscene Choreography (4.5s Crimson/Azure/Void, 5.0s TDL)
  if (fighter.action === 'awaken') {
    const elapsed = fighter.actionTime;
    const pulse = Math.sin(worldTime * 34) * 2.2;

    if (isTdl) {
      // THE VIRABOT LORD (5.0s: Act I 0.0-1.8s, Act II 1.8-3.5s, Act III 3.5-5.0s)
      if (elapsed < 1.8) {
        // Act I (0.0s-1.8s): Raises right Virabot Wristband close to camera as binary glitch lightning overloads
        const raise = easeOutExpo(Math.min(1, elapsed / 0.55));
        const tremble = Math.sin(worldTime * 48) * 1.8;
        hipHeight = lerp(38, 32, raise);
        torsoLean = lerp(0.18, 0.06, raise) * f;
        footL = { x: -28 * f, y: 0 };
        footR = { x: 28 * f, y: 0 };
        handRTarget = { x: lerp(22, 34, raise) * f + tremble, y: lerp(4, -18, raise) + pulse * 0.4 };
        handLTarget = { x: lerp(-12, 16, raise) * f, y: lerp(10, -4, raise) };
        headWhip = 0.1 * f;
      } else if (elapsed < 3.5) {
        // Act II (1.8s-3.5s): Virabot swarm merges into right forearm forging jagged Crimson Vira-Blade!
        const forge = easeOutExpo(Math.min(1, (elapsed - 1.8) / 0.65));
        hipHeight = lerp(32, 37, forge) + pulse * 0.4;
        torsoLean = lerp(0.06, -0.32, forge) * f;
        footL = { x: -34 * f, y: 0 };
        footR = { x: 34 * f, y: 0 };
        handRTarget = { x: lerp(34, 42, forge) * f, y: lerp(-18, -30, forge) + pulse * 0.5 };
        handLTarget = { x: lerp(14, -26, forge) * f, y: lerp(-4, 6, forge) - pulse * 0.4 };
        headWhip = -0.3 * f;
      } else {
        // Act III (3.5s-5.0s): Lunges and slashes the camera lens itself (3.5-4.15s) -> drops into blazing stance!
        if (elapsed < 4.15) {
          const slashT = easeOutExpo(Math.min(1, (elapsed - 3.5) / 0.28));
          hipHeight = lerp(37, 29, slashT);
          hipOffsetX = lerp(-12, 34, slashT) * f;
          torsoLean = lerp(-0.32, 0.78, slashT) * f;
          footL = { x: -36 * f, y: 0 };
          footR = { x: 40 * f, y: 0 };
          handRTarget = { x: lerp(-20, 50, slashT) * f, y: lerp(-34, 18, slashT) };
          handLTarget = { x: -24 * f, y: 4 };
          headWhip = 0.18 * f;
        } else {
          const settle = easeOutExpo(Math.min(1, (elapsed - 4.15) / 0.4));
          hipHeight = lerp(29, 34, settle);
          hipOffsetX = lerp(34, 6, settle) * f;
          torsoLean = lerp(0.78, 0.3, settle) * f;
          footL = { x: -32 * f, y: 0 };
          footR = { x: 34 * f, y: 0 };
          handRTarget = { x: 32 * f, y: 4 };
          handLTarget = { x: -20 * f, y: 10 };
        }
      }
    } else if (isAdmin) {
      // SUDO ROOT ACCESS (5.0s: Act I 0.0-1.6s, Act II 1.6-3.4s, Act III 3.4-5.0s)
      if (elapsed < 1.6) {
        // Act I (0.0s-1.6s): Crosses arms confidently as 6 translucent Terminal windows spiral around him
        const brace = easeOutExpo(Math.min(1, elapsed / 0.45));
        hipHeight = lerp(40, 37, brace) + pulse * 0.25;
        torsoLean = lerp(0.14, -0.06, brace) * f;
        footL = { x: -26 * f, y: 0 };
        footR = { x: 26 * f, y: 0 };
        handRTarget = { x: -4 * f, y: -8 };
        handLTarget = { x: 14 * f, y: -6 };
      } else if (elapsed < 3.4) {
        // Act II (1.6s-3.4s): Throws arms WIDE and tilts head BACK as emerald lightning chains shatter & curved data-blade forms!
        const burst = easeOutExpo(Math.min(1, (elapsed - 1.6) / 0.42));
        hipHeight = lerp(37, 43, burst) + pulse * 0.45;
        torsoLean = lerp(-0.06, -0.38, burst) * f;
        footL = { x: -34 * f, y: 0 };
        footR = { x: 34 * f, y: 0 };
        handRTarget = { x: lerp(-4, 46, burst) * f, y: lerp(-8, -26, burst) + pulse * 0.5 };
        handLTarget = { x: lerp(14, -42, burst) * f, y: lerp(-6, -24, burst) - pulse * 0.5 };
        swordAngle = f === 1 ? -0.58 : Math.PI + 0.58;
        headWhip = -0.42 * f;
      } else {
        // Act III (3.4s-5.0s): Raises left hand summoning giant [EXECUTE] key -> slams fist down (3.85s) -> Awakened combat stance!
        if (elapsed < 3.85) {
          const raise = easeOutExpo(Math.min(1, (elapsed - 3.4) / 0.35));
          hipHeight = lerp(43, 44, raise);
          torsoLean = lerp(-0.38, -0.12, raise) * f;
          footL = { x: -32 * f, y: 0 };
          footR = { x: 32 * f, y: 0 };
          handLTarget = { x: lerp(-42, 34, raise) * f, y: lerp(-24, -44, raise) };
          handRTarget = { x: -22 * f, y: 10 };
          swordAngle = f === 1 ? Math.PI - 0.5 : 0.5;
        } else if (elapsed < 4.45) {
          const slam = easeOutExpo(Math.min(1, (elapsed - 3.85) / 0.24));
          hipHeight = lerp(44, 25, slam);
          hipOffsetX = lerp(0, 26, slam) * f;
          torsoLean = lerp(-0.12, 0.72, slam) * f;
          footL = { x: -34 * f, y: 0 };
          footR = { x: 38 * f, y: 0 };
          handLTarget = { x: 46 * f, y: lerp(-44, 18, slam) };
          handRTarget = { x: -24 * f, y: 8 };
          swordAngle = f === 1 ? Math.PI - 0.42 : 0.42;
          headWhip = 0.16 * f;
        } else {
          const settle = easeOutExpo(Math.min(1, (elapsed - 4.45) / 0.38));
          hipHeight = lerp(25, 38, settle);
          hipOffsetX = lerp(26, 4, settle) * f;
          torsoLean = lerp(0.72, 0.22, settle) * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: 32 * f, y: 0 };
          handRTarget = { x: 28 * f, y: 8 };
          handLTarget = { x: -18 * f, y: 4 };
          swordAngle = f === 1 ? -0.45 : Math.PI + 0.45;
        }
      }
    } else if (isAzure) {
      // P1B OVERHAUL: 5-phase kinetic chain (ZERO joint TP) + front-facing diamond hands-on-hips
      if (elapsed < 1.85) {
        const raise = easeInOutCubic(Math.min(1, elapsed / 0.62));
        hipHeight = lerp(40, 35, raise) + pulse * 0.22;
        torsoLean = lerp(0.05, -0.20, raise) * f;
        footL = { x: -16 * f, y: 0 };
        footR = { x: lerp(18, 22, raise) * f, y: lerp(0, -42, raise) + pulse * 0.35 };
        handRTarget = { x: lerp(16, -16, raise) * f, y: lerp(6, 10, raise) + pulse * 0.25 };
        handLTarget = { x: lerp(-14, 18, raise) * f, y: lerp(6, -6, raise) - pulse * 0.25 };
        headWhip = lerp(0, -0.08, raise) * f;
      } else if (elapsed < 2.02) {
        const slam = easeOutExpo(Math.min(1, (elapsed - 1.85) / 0.17));
        hipHeight = lerp(35, 24, slam);
        torsoLean = lerp(-0.20, 0.36, slam) * f;
        footL = { x: lerp(-16, -24, slam) * f, y: 0 };
        footR = { x: lerp(22, 26, slam) * f, y: lerp(-42, 0, slam) };
        handRTarget = { x: lerp(-16, -26, slam) * f, y: lerp(10, 14, slam) };
        handLTarget = { x: lerp(18, 26, slam) * f, y: lerp(-6, 10, slam) };
        headWhip = lerp(-0.08, 0.14, slam) * f;
      } else if (elapsed < 2.32) {
        // Visible coiled crouch hold right after stomp shatter
        const holdP = (elapsed - 2.02) / 0.30;
        hipHeight = lerp(24, 22, holdP);
        torsoLean = lerp(0.36, 0.42, holdP) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 26 * f, y: 0 };
        handRTarget = { x: -26 * f, y: 14 };
        handLTarget = { x: 26 * f, y: 10 };
        headWhip = 0.14 * f;
      } else if (elapsed < 2.92) {
        // Explosive upward martial leap rotating cleanly into front-facing stance
        const launch = easeInOutCubic(Math.min(1, (elapsed - 2.32) / 0.60));
        frontFacingBlend = easeInOutCubic(Math.min(1, Math.max(0, (launch - 0.35) / 0.65)));
        hipHeight = lerp(22, 44, launch);
        torsoLean = lerp(0.42, 0, launch) * f;
        footL = { x: lerp(-24 * f, -15, launch), y: lerp(0, -6, launch) };
        footR = { x: lerp(26 * f, 15, launch), y: lerp(0, -6, launch) };
        handRTarget = { x: lerp(-26 * f, 8, launch), y: lerp(14, 24, launch) };
        handLTarget = { x: lerp(26 * f, -8, launch), y: lerp(10, 24, launch) };
        headWhip = lerp(0.14, 0, launch) * f;
      } else if (elapsed < 4.95) {
        // Front-facing heroic hover: broad shoulders, straight torso, diamond hands-on-hips
        frontFacingBlend = 1;
        hipHeight = 44 + Math.sin((elapsed - 2.92) * 3.2) * 1.2;
        torsoLean = 0;
        footL = { x: -15, y: -6 };
        footR = { x: 15, y: -6 };
        handRTarget = { x: 8, y: 24 };
        handLTarget = { x: -8, y: 24 };
        headWhip = 0;
      } else {
        const land = easeInOutCubic(Math.min(1, (elapsed - 4.95) / 0.80));
        frontFacingBlend = 1 - easeInOutCubic(Math.min(1, land / 0.65));
        hipHeight = lerp(44, 40, land);
        torsoLean = lerp(0, 0.08 * f, land);
        footL = { x: lerp(-15, -22 * f, land), y: lerp(-6, 0, land) };
        footR = { x: lerp(15, 24 * f, land), y: lerp(-6, 0, land) };
        handRTarget = { x: lerp(8, 20 * f, land), y: lerp(24, 4, land) };
        handLTarget = { x: lerp(-8, -16 * f, land), y: lerp(24, 6, land) };
        headWhip = 0;
      }
    } else if (isVoid) {
      // ABYSSAL ECLIPSE SOVEREIGN (4.5s)
      if (elapsed < 1.5) {
        // Act I (0.0s-1.5s): Levitates upward into pitch darkness as tattered shadow wings unfurl
        const floatT = easeInOutCubic(Math.min(1, elapsed / 1.3));
        const hover = Math.sin(worldTime * 8) * 3.5;
        hipHeight = lerp(38, 76, floatT) + hover;
        torsoLean = lerp(0.28, -0.22, floatT) * f;
        footL = { x: -16 * f, y: lerp(0, -24, floatT) };
        footR = { x: 16 * f, y: lerp(0, -18, floatT) };
        handRTarget = { x: lerp(20, 34, floatT) * f, y: lerp(14, -18, floatT) };
        handLTarget = { x: lerp(-18, -34, floatT) * f, y: lerp(14, -18, floatT) };
        swordAngle = f === 1 ? -0.9 : Math.PI + 0.9;
        offhandAngle = f === 1 ? Math.PI + 0.9 : -0.9;
      } else if (elapsed < 3.2) {
        // Act II (1.5s-3.2s): Scythe morphs into towering twin-bladed eclipse halberd
        const morphT = easeOutExpo(Math.min(1, (elapsed - 1.5) / 0.7));
        const hover = Math.sin(worldTime * 10) * 3;
        hipHeight = 76 + hover;
        torsoLean = -0.18 * f;
        footL = { x: -14 * f, y: -24 };
        footR = { x: 18 * f, y: -16 };
        handRTarget = { x: 26 * f, y: lerp(-18, -32, morphT) };
        handLTarget = { x: -20 * f, y: lerp(-18, -22, morphT) };
        swordAngle = f === 1 ? lerp(-0.9, -0.42, morphT) : Math.PI - lerp(-0.9, -0.42, morphT);
        offhandAngle = swordAngle + Math.PI;
      } else {
        // Act III (3.2s-4.5s): Calm finger snap triggers inverted B&W space-tear flash
        const snapT = easeOutExpo(Math.min(1, (elapsed - 3.2) / 0.32));
        const descend = elapsed > 3.85 ? easeInOutCubic((elapsed - 3.85) / 0.65) : 0;
        hipHeight = lerp(74, 42, descend);
        torsoLean = lerp(-0.18, 0.24, descend) * f;
        footL = { x: lerp(-14, -26, descend) * f, y: lerp(-22, 0, descend) };
        footR = { x: lerp(18, 26, descend) * f, y: lerp(-16, 0, descend) };
        handRTarget = { x: lerp(26, 36, snapT) * f, y: lerp(-28, -14, snapT) };
        handLTarget = { x: -24 * f, y: -12 };
        swordAngle = f === 1 ? -0.65 : Math.PI + 0.65;
        offhandAngle = swordAngle + Math.PI;
      }
    } else {
      // WARFIELD MEMORY AWAKENING (4.5s): Collapse & Pant -> Rise & Grip Katana -> Explosive "XOẸT!" Draw
      if (elapsed < 1.5) {
        // Act I (0.0s-1.5s): Suddenly drops onto one knee, plants katana vertically into ground, heavy panting
        const dropT = easeOutExpo(Math.min(1, elapsed / 0.32));
        const pant = elapsed > 0.32 ? Math.sin((elapsed - 0.32) * 8.8) : 0;
        hipHeight = lerp(40, 19, dropT) + pant * 2.1;
        hipOffsetX = lerp(0, 4, dropT) * f;
        torsoLean = (lerp(0.14, 0.56, dropT) + pant * 0.08) * f;
        footL = { x: lerp(-22, -29, dropT) * f, y: -2 };
        footR = { x: lerp(22, 19, dropT) * f, y: 0 };
        handRTarget = { x: 18 * f, y: lerp(-4, 14, dropT) + pant * 1.1 };
        handLTarget = { x: 14 * f, y: lerp(8, 17, dropT) + pant * 1.1 };
        swordAngle = Math.PI * 0.5; // Katana driven straight into ground supporting weight
        headWhip = (lerp(0.08, 0.48, dropT) + pant * 0.12) * f;
      } else if (elapsed < 3.2) {
        // Act II (1.5s-3.2s): War battlefield unfolds behind; slowly rises (2.05s-2.85s) & places hand firmly on katana hilt
        const riseT = easeOutCubic(Math.min(1, Math.max(0, (elapsed - 1.95) / 0.82)));
        const gripT = easeOutCubic(Math.min(1, Math.max(0, (elapsed - 2.55) / 0.55)));
        const pantFade = Math.max(0, 1 - (elapsed - 1.5) / 0.55);
        const pant = Math.sin(elapsed * 8.8) * pantFade;
        hipHeight = lerp(19, 38, riseT) + pant * 1.8;
        hipOffsetX = lerp(4, 0, riseT) * f;
        torsoLean = (lerp(0.56, 0.16, riseT) + pant * 0.06) * f;
        footL = { x: lerp(-29, -26, riseT) * f, y: lerp(-2, 0, riseT) };
        footR = { x: lerp(19, 26, riseT) * f, y: 0 };
        // Right hand grips hilt cleanly, pulling sword slightly back into iaido draw readiness
        handRTarget = { x: lerp(18, 10, gripT) * f, y: lerp(14, 6, riseT) + gripT * 2 };
        handLTarget = { x: lerp(14, -14, riseT) * f, y: lerp(17, 10, riseT) };
        const drawTilt = lerp(Math.PI * 0.5, 0.92, gripT);
        swordAngle = f === 1 ? drawTilt : Math.PI - drawTilt;
        headWhip = lerp(0.48, -0.05, riseT) * f;
      } else {
        // Act III (3.2s-4.5s): Explosive "XOẸT!" rapid horizontal unsheathe draw -> blazing combat stance!
        const drawT = easeOutExpo(Math.min(1, (elapsed - 3.2) / 0.26));
        const settleT = easeOutCubic(Math.min(1, Math.max(0, (elapsed - 3.65) / 0.65)));
        hipHeight = lerp(38, 29, drawT) + settleT * 3;
        torsoLean = lerp(0.16, 0.34, drawT) * f;
        footL = { x: lerp(-26, -38, drawT) * f, y: 0 };
        footR = { x: lerp(26, 38, drawT) * f, y: 0 };
        handRTarget = { x: lerp(10, 44, drawT) * f, y: lerp(8, -14, drawT) + settleT * 6 };
        handLTarget = { x: lerp(-14, -34, drawT) * f, y: lerp(10, 4, drawT) };
        const swingAngle = lerp(0.92, -0.24, drawT);
        swordAngle = f === 1 ? swingAngle : Math.PI - swingAngle;
        headWhip = lerp(-0.05, -0.14, drawT) * f;
      }
    }
    if (isAmerican) {
      // ================= DEMOCRACY BREATHING: FULL AUTO (15.0s UNSKIPPABLE 5-ACT CUTSCENE) =================
      const elapsed = fighter.actionTime;
      const pulse = Math.sin(worldTime * 8) * 1.6;
      if (elapsed < 3.0) {
        // Act I (0.0s-3.0s: The Unsheathing) — Tosses bat spinning upward, lowers & wipes Aviators, slides them back on!
        if (elapsed < 0.85) {
          const toss = easeOutCubic(elapsed / 0.85);
          hipHeight = 42;
          torsoLean = lerp(0.06, -0.08, toss) * f;
          footL = { x: -20 * f, y: 0 };
          footR = { x: 21 * f, y: 0 };
          handRTarget = { x: lerp(10, 18, toss) * f, y: lerp(-2, -26, toss) };
          handLTarget = { x: 18 * f, y: 10 };
          swordAngle = f === 1 ? lerp(-2.3, -1.2, toss) : Math.PI - lerp(-2.3, -1.2, toss);
        } else if (elapsed < 2.2) {
          // Two-finger smooth Aviator lower & wipe across lenses
          const wipeT = (elapsed - 0.85) / 1.35;
          const wipeOsc = Math.sin(wipeT * Math.PI * 2.5) * 4.5;
          hipHeight = 42;
          torsoLean = -0.05 * f;
          footL = { x: -20 * f, y: 0 };
          footR = { x: 21 * f, y: 0 };
          handRTarget = { x: (11 + wipeOsc * 0.45) * f, y: -18 + Math.abs(wipeOsc) * 0.3 };
          handLTarget = { x: 16 * f, y: 12 };
          headWhip = -0.06 * f;
        } else {
          // Slides Aviators smoothly back on with gleaming lens flare
          const slideT = easeInOutCubic((elapsed - 2.2) / 0.8);
          hipHeight = 42;
          torsoLean = lerp(-0.05, 0.04, slideT) * f;
          footL = { x: -20 * f, y: 0 };
          footR = { x: 21 * f, y: 0 };
          handRTarget = { x: lerp(11, 18, slideT) * f, y: lerp(-18, 10, slideT) };
          handLTarget = { x: -16 * f, y: 12 };
          headWhip = lerp(-0.06, -0.14, slideT) * f;
        }
      } else if (elapsed < 6.5) {
        // Act II (3.0s-6.5s: Patriotic Sky & Spectral Bald Eagle Summon) — Proud heroic stance
        const rise = easeOutCubic(Math.min(1, (elapsed - 3.0) / 0.7));
        hipHeight = 43 + pulse * 0.35;
        torsoLean = lerp(0.04, -0.1, rise) * f;
        footL = { x: -23 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: 18 * f, y: 12 + pulse * 0.3 };
        handLTarget = { x: -18 * f, y: 12 - pulse * 0.3 };
        headWhip = -0.16 * f;
      } else if (elapsed < 10.5) {
        // Act III (6.5s-10.5s: Orbital Supply Drop) — Glances skyward, braces low as steel crate slams behind him
        const impactPhase = Math.max(0, Math.min(1, (elapsed - 7.8) / 0.65));
        const brace = elapsed >= 7.8 && elapsed < 9.3 ? Math.sin(Math.min(1, (elapsed - 7.8) / 1.5) * Math.PI) : 0;
        hipHeight = 42 - brace * 9;
        torsoLean = (0.04 + brace * 0.24) * f;
        footL = { x: (-23 - brace * 7) * f, y: 0 };
        footR = { x: (24 + brace * 7) * f, y: 0 };
        handRTarget = { x: (16 + brace * 8) * f, y: 8 - brace * 10 };
        handLTarget = { x: (-18 - brace * 6) * f, y: 10 - brace * 8 };
        headWhip = (impactPhase > 0 && elapsed < 9.6 ? -0.22 : -0.1) * f;
      } else if (elapsed < 13.5) {
        // Act IV (10.5s-13.5s: Grounded Step Back, Hoist 6-Barrel Minigun & Spin-Up!)
        if (elapsed < 11.4) {
          // Smooth grounded step back reaching into open supply crate
          const stepT = easeInOutCubic((elapsed - 10.5) / 0.9);
          const stride = Math.sin(stepT * Math.PI * 2);
          hipHeight = 38 + Math.abs(stride) * 3;
          torsoLean = lerp(0.08, -0.22, stepT) * f;
          footL = { x: (-22 + stride * 12) * f, y: Math.min(0, -Math.abs(stride) * 6) };
          footR = { x: (22 - stride * 12) * f, y: 0 };
          handRTarget = { x: lerp(16, -24, stepT) * f, y: lerp(10, 16, stepT) };
          handLTarget = { x: lerp(-18, -14, stepT) * f, y: lerp(10, 14, stepT) };
          swordAngle = f === 1 ? 0.25 : Math.PI - 0.25;
        } else if (elapsed < 12.3) {
          // Heavy athletic hoist lifting 6-barrel Rotary Minigun onto hip
          const hoist = easeOutCubic((elapsed - 11.4) / 0.9);
          hipHeight = lerp(33, 38, hoist);
          torsoLean = lerp(-0.22, -0.1, hoist) * f;
          footL = { x: -26 * f, y: 0 };
          footR = { x: 26 * f, y: 0 };
          handRTarget = { x: lerp(-24, -4, hoist) * f, y: lerp(16, 18, hoist) };
          handLTarget = { x: lerp(-14, 22, hoist) * f, y: lerp(14, 11, hoist) };
          swordAngle = f === 1 ? lerp(0.45, 0.05, hoist) : Math.PI - lerp(0.45, 0.05, hoist);
        } else {
          // Trigger pull — gradual rotary barrel spin-up vibration
          const spinT = (elapsed - 12.3) / 1.2;
          const vib = Math.sin(worldTime * (28 + spinT * 45)) * (1.2 + spinT * 2.2);
          hipHeight = 36;
          torsoLean = (-0.12 - spinT * 0.06) * f;
          footL = { x: -28 * f, y: 0 };
          footR = { x: 28 * f, y: 0 };
          handRTarget = { x: (-5 - vib * 0.4) * f, y: 18 };
          handLTarget = { x: (22 - vib * 0.3) * f, y: 11 + vib * 0.35 };
          swordAngle = f === 1 ? 0.04 : Math.PI - 0.04;
        }
      } else {
        // Act V (13.5s-15.0s: FREEDOM DELIVERED Climax Impact!)
        const climax = easeOutExpo(Math.min(1, (elapsed - 13.5) / 0.35));
        const vib = Math.sin(worldTime * 70) * 2.5;
        hipHeight = lerp(36, 33, climax);
        torsoLean = lerp(-0.18, -0.14, climax) * f;
        footL = { x: -32 * f, y: 0 };
        footR = { x: 30 * f, y: 0 };
        handRTarget = { x: (-6 - vib * 0.4) * f, y: 18 };
        handLTarget = { x: (24 - vib * 0.3) * f, y: 10 };
        swordAngle = f === 1 ? -0.04 : Math.PI + 0.04;
        headWhip = -0.12 * f;
      }
    } else if (isStrength) {
      // Super Strength 10.0s Unskippable Awakening Cutscene ("ADRENALINE OVERDRIVE"):
      // Act I (0.0-2.8s): Near-death collapse onto one knee, bowed head, trembling
      // Act II (2.8-6.5s): Chest clutched during X-Ray beating heart & crimson Adrenaline vein surge
      // Act III (6.5-10.0s): Eyes ignite -> head thrown back roaring -> rises & cracks neck!
      const elapsed = fighter.actionTime;
      if (elapsed < 2.8) {
        const collapse = easeInOutCubic(Math.min(1, elapsed / 1.1));
        const tremble = Math.sin(worldTime * 42) * 1.6 * Math.min(1, elapsed / 0.8);
        hipHeight = lerp(40, 20, collapse);
        hipOffsetX = tremble;
        torsoLean = lerp(0.14, 0.62, collapse) * f;
        headWhip = lerp(0, 0.55, collapse) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(24, 18, collapse) * f, y: lerp(5, 28, collapse) };
        handLTarget = { x: lerp(14, 6, collapse) * f, y: lerp(-4, 24, collapse) };
      } else if (elapsed < 6.5) {
        const beat = Math.pow(Math.max(0, Math.sin((elapsed - 2.8) * Math.PI * 2.2)), 6);
        const surge = easeInOutCubic((elapsed - 2.8) / 3.7);
        const tremble = Math.sin(worldTime * 54) * (1.8 + surge * 1.4);
        hipHeight = lerp(20, 26, surge) + beat * 2.5;
        hipOffsetX = tremble * 0.7;
        torsoLean = lerp(0.62, 0.34, surge) * f;
        headWhip = lerp(0.55, 0.18, surge) * f;
        footL = { x: -24 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        // Right fist clenched tightly over pounding chest/heart; left fist trembling on knee
        handRTarget = { x: 10 * f + beat * 3 * f, y: 6 - beat * 2 };
        handLTarget = { x: 20 * f, y: 20 };
      } else {
        const act3 = elapsed - 6.5;
        if (act3 < 1.65) {
          // Explosive Berserk Roar: throws head back, fists clenched wide, unleashing pressure shockwave!
          const roar = easeOutExpo(Math.min(1, act3 / 0.42));
          const vib = Math.sin(worldTime * 68) * 2.2;
          hipHeight = lerp(26, 44, roar);
          hipOffsetX = vib * 0.5;
          torsoLean = lerp(0.34, -0.44, roar) * f;
          headWhip = lerp(0.18, -0.56, roar) * f;
          footL = { x: -30 * f, y: 0 };
          footR = { x: 30 * f, y: 0 };
          handRTarget = { x: -28 * f, y: 12 };
          handLTarget = { x: 28 * f, y: 12 };
        } else {
          // Rises cleanly to full height, cracks neck side-to-side, drops into Apex Overdrive stance!
          const settle = easeInOutCubic(Math.min(1, (act3 - 1.65) / 1.85));
          const neckTilt = Math.sin(settle * Math.PI * 2) * 0.42;
          hipHeight = lerp(44, 39, settle);
          torsoLean = lerp(-0.44, 0.18, settle) * f;
          headWhip = neckTilt * f;
          footL = { x: -25 * f, y: 0 };
          footR = { x: 26 * f, y: 0 };
          handRTarget = { x: lerp(-28, 24, settle) * f, y: lerp(12, 2, settle) };
          handLTarget = { x: lerp(28, 14, settle) * f, y: lerp(12, -6, settle) };
        }
      }
    } else if (isRealMan) {
      // Real Man 8.0s Unrestricted Awakening Cutscene ("RED-CARPET PREMIERE"):
      // Act I (0.0-2.2s): Smoothly removes sunglasses with right hand & winks ("TING!")
      // Act II (2.2-6.2s): Twin crowds of fans rush in from left & right setting up tripods & blasting flashes; Real Man waves & strikes charismatic poses
      // Act III (6.2-8.0s): Snaps sunglasses back on -> blazing golden aura erupts around open black blazer!
      const elapsed = fighter.actionTime;
      if (elapsed < 1.1) {
        const p = easeInOutCubic(elapsed / 1.1);
        hipHeight = 44;
        torsoLean = -0.05 * f;
        footL = { x: -17 * f, y: 0 };
        footR = { x: 19 * f, y: 0 };
        handRTarget = { x: lerp(18, 12, p) * f, y: lerp(8, -21, p) };
        handLTarget = { x: -10 * f, y: 22 };
        headWhip = lerp(0, -0.08, p) * f;
      } else if (elapsed < 2.2) {
        // Lowers sunglasses smoothly & flashes charismatic wink ("TING!")
        const p = easeOutCubic((elapsed - 1.1) / 1.1);
        hipHeight = 44;
        torsoLean = lerp(-0.05, -0.1, p) * f;
        footL = { x: -17 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: lerp(12, 24, p) * f, y: lerp(-21, -2, p) };
        handLTarget = { x: -10 * f, y: 22 };
        headWhip = -0.12 * f;
      } else if (elapsed < 6.2) {
        // Red-Carpet Premiere spotlight: calm wave, lapel flick, and charismatic celebrity poses amid camera flashes!
        const phaseT = elapsed - 2.2;
        const wave = Math.sin(phaseT * 4.5) * 6;
        hipHeight = 44 + Math.sin(phaseT * 2.6) * 1.1;
        torsoLean = (-0.08 + Math.sin(phaseT * 1.4) * 0.04) * f;
        footL = { x: -19 * f, y: 0 };
        footR = { x: 21 * f, y: 0 };
        if (phaseT < 2.0) {
          handRTarget = { x: (24 + wave * 0.4) * f, y: -24 + wave * 0.5 };
          handLTarget = { x: -10 * f, y: 22 };
        } else {
          handRTarget = { x: 14 * f, y: -4 };
          handLTarget = { x: -14 * f, y: -4 };
        }
        headWhip = Math.sin(phaseT * 1.5) * 0.1 * f;
      } else if (elapsed < 7.0) {
        // Snaps sunglasses back on -> open black blazer flares with blazing gold aura!
        const p = easeOutExpo((elapsed - 6.2) / 0.8);
        hipHeight = lerp(44, 42, p);
        torsoLean = lerp(-0.08, -0.18, p) * f;
        footL = { x: -23 * f, y: 0 };
        footR = { x: 24 * f, y: 0 };
        handRTarget = { x: lerp(14, 12, p) * f, y: lerp(-4, -20, p) };
        handLTarget = { x: lerp(-14, -22, p) * f, y: lerp(-4, 6, p) };
        headWhip = -0.14 * f;
      } else {
        // Act III finish (7.0-8.0s): Awakened Unbothered GigaChad golden-blazer power stance!
        const settle = easeInOutCubic(Math.min(1, (elapsed - 7.0) / 0.85));
        hipHeight = lerp(42, 44, settle);
        torsoLean = lerp(-0.18, -0.05, settle) * f;
        footL = { x: -21 * f, y: 0 };
        footR = { x: 22 * f, y: 0 };
        handRTarget = { x: lerp(12, 20, settle) * f, y: lerp(-20, 8, settle) };
        handLTarget = { x: lerp(-22, -16, settle) * f, y: lerp(6, 12, settle) };
        headWhip = -0.09 * f;
      }
    } else if (isPhysicist) {
      const elapsed = fighter.actionTime;
      if (elapsed < 10.5) {
        hipHeight = 43;
        torsoLean = -0.04 * f;
        footL = { x: -16 * f, y: 0 };
        footR = { x: 18 * f, y: 0 };
        handRTarget = { x: 18 * f, y: 8 };
        handLTarget = { x: -14 * f, y: 18 };
      } else if (elapsed < 13.8) {
        const p = easeInOutCubic((elapsed - 10.5) / 3.3);
        hipHeight = 44;
        torsoLean = lerp(-0.04, -0.08, p) * f;
        footL = { x: -16 * f, y: 0 };
        footR = { x: 18 * f, y: 0 };
        handRTarget = { x: lerp(18, 30, p) * f, y: lerp(8, -36, p) };
        handLTarget = { x: -14 * f, y: 18 };
      } else {
        hipHeight = 44;
        torsoLean = -0.1 * f;
        footL = { x: -18 * f, y: 0 };
        footR = { x: 20 * f, y: 0 };
        handRTarget = { x: 32 * f, y: -38 };
        handLTarget = { x: -16 * f, y: 16 };
      }
    } else if (isHorse) {
      // Horse 15.0s Awakening Cutscene ("THE REAL HORSE STANDS UP")
      // Act I (0-5s): rendered via computeQuadrupedPose (slow rise onto hind legs)
      // Act II (5-10s): Bipedal Stallion raises right hand, slides sleek rectangular sunglasses on -> "TING!" glint!
      // Act III (10-15s): Crosses arms -> bursts outward into blazing golden-crimson APEX STALLION gangster stance!
      const elapsed = fighter.actionTime;
      if (elapsed < COMBAT_TUNING.HORSE_AWAKENING_ACT2_END) {
        const act2T = Math.max(0, elapsed - COMBAT_TUNING.HORSE_AWAKENING_ACT1_END);
        if (act2T < 2.2) {
          // Raises shades from hip smoothly up toward snout
          const p = easeInOutCubic(act2T / 2.2);
          hipHeight = 44;
          torsoLean = lerp(0.05, -0.1, p) * f;
          footL = { x: -20 * f, y: 0 };
          footR = { x: 22 * f, y: 0 };
          handRTarget = { x: lerp(22, 16, p) * f, y: lerp(14, -22, p) };
          handLTarget = { x: -12 * f, y: 18 };
          headWhip = lerp(0.05, -0.1, p) * f;
        } else if (act2T < 3.6) {
          // Slides sleek black sunglasses snugly onto snout & adjusts frame ("TING!")
          const p = easeOutCubic((act2T - 2.2) / 1.4);
          hipHeight = 44;
          torsoLean = -0.12 * f;
          footL = { x: -20 * f, y: 0 };
          footR = { x: 22 * f, y: 0 };
          handRTarget = { x: lerp(16, 20, p) * f, y: lerp(-22, -16, p) };
          handLTarget = { x: -14 * f, y: 16 };
          headWhip = -0.14 * f;
        } else {
          // Lowers hand coolly while golden specular glint flares across shades
          const p = easeOutExpo((act2T - 3.6) / 1.4);
          hipHeight = 44;
          torsoLean = -0.14 * f;
          footL = { x: -21 * f, y: 0 };
          footR = { x: 23 * f, y: 0 };
          handRTarget = { x: lerp(20, 18, p) * f, y: lerp(-16, 14, p) };
          handLTarget = { x: -14 * f, y: 16 };
          headWhip = -0.12 * f;
        }
      } else {
        // Act III (10-15s): Arms-crossed charge -> Explosive APEX STALLION golden-crimson aura flare!
        const act3T = elapsed - COMBAT_TUNING.HORSE_AWAKENING_ACT2_END;
        if (act3T < 1.6) {
          const p = easeInOutCubic(act3T / 1.6);
          hipHeight = lerp(44, 38, p);
          torsoLean = lerp(-0.14, 0.1, p) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 24 * f, y: 0 };
          handRTarget = { x: 4 * f, y: 2 };
          handLTarget = { x: 6 * f, y: 4 };
          headWhip = 0.08 * f;
        } else {
          const burst = easeOutExpo(Math.min(1, (act3T - 1.6) / 1.2));
          const roarTremor = act3T < 3.4 ? Math.sin(worldTime * 42) * 1.6 : 0;
          hipHeight = lerp(38, 44, burst);
          torsoLean = lerp(0.1, -0.14, burst) * f;
          footL = { x: -24 * f, y: 0 };
          footR = { x: 26 * f, y: 0 };
          handRTarget = { x: (lerp(4, 28, burst) + roarTremor) * f, y: lerp(2, 8, burst) };
          handLTarget = { x: (lerp(6, -24, burst) - roarTremor) * f, y: lerp(4, 10, burst) };
          headWhip = -0.12 * f;
        }
      }
    }
  }

  // Suspended / Frozen Mid-Air Pose (Singularity Collapse black hole crush or Kernel Panic)
  if (fighter.suspendedTimer > 0) {
    const tremor = Math.sin(worldTime * 55) * 2.5;
    hipHeight = 46;
    hipOffsetX = tremor;
    torsoLean = -0.25 * f;
    headWhip = -0.32 * f;
    footL = { x: -16 * f, y: -16 };
    footR = { x: 14 * f, y: -10 };
    handRTarget = { x: -24 * f, y: -22 };
    handLTarget = { x: 24 * f, y: -20 };
  }

  // Shared block/parry & hurt ragdoll knockback (applies to dummy and any combatant)
  if (fighter.action === 'block') {
    const isParrying = fighter.parryFlashTimer > 0 || fighter.parryWindowTimer > 0;
    hipHeight = isParrying ? 38 : 35;
    hipOffsetX = -6 * f;
    torsoLean = (isParrying ? 0.08 : -0.24) * f;
    footL = { x: -25 * f, y: 0 };
    footR = { x: 21 * f, y: 0 };
    handRTarget = { x: (isParrying ? 26 : 21) * f, y: -10 };
    handLTarget = { x: (isParrying ? 18 : 16) * f, y: 2 };
    if (weaponStyle === 'katana') {
      // Defensive upright katana guard across chest
      swordAngle = f === 1 ? -1.42 : Math.PI + 1.42;
    } else if (weaponStyle === 'dual_scythes') {
      // Crossed twin-scythe X-guard
      swordAngle = f === 1 ? -1.2 : Math.PI + 1.2;
      offhandAngle = f === 1 ? -1.85 : Math.PI + 1.85;
    }
  } else if (fighter.action === 'hurt' || fighter.hitstunTimer > 0 || fighter.guardBrokenTimer > 0) {
    const recoil = Math.max(0.35, fighter.recoilStrength);
    const hitDir = fighter.recoilDir;
    if (fighter.guardBrokenTimer > 0 && fighter.grounded) {
      // Unmistakable dazed, slumped Guard Break stagger pose
      const sway = Math.sin(worldTime * 11) * 0.12;
      hipHeight = 31;
      hipOffsetX = -6 * f;
      torsoLean = (0.42 * f) + sway;
      headWhip = 0.55 * f + sway * 1.4;
      footL = { x: -24 * f, y: 0 };
      footR = { x: 18 * f, y: 0 };
      handRTarget = { x: 14 * f, y: 24 };
      handLTarget = { x: -16 * f, y: 22 };
      swordAngle = f === 1 ? 1.25 : Math.PI - 1.25;
      offhandAngle = f === 1 ? 1.55 : Math.PI - 1.55;
    } else if (fighter.crimsonWallVictimPose !== 'none') {
      const vp = fighter.crimsonWallVictimPose;
      if (vp === 'impale_flight') {
        // Pose 1: Violently arched back mid-flight as katana impales center chest & rockets toward arena wall!
        const flail = Math.sin(worldTime * 36) * 3.2;
        hipHeight = 36;
        hipOffsetX = 4 * f;
        torsoLean = -0.44 * f;
        headWhip = -0.42 * f;
        footL = { x: (22 + flail) * f, y: 12 };
        footR = { x: (30 - flail) * f, y: 20 };
        handRTarget = { x: (14 + flail * 0.5) * f, y: 4 };
        handLTarget = { x: (8 - flail * 0.5) * f, y: 10 };
        swordAngle = f === 1 ? 1.45 : Math.PI - 1.45;
        offhandAngle = f === 1 ? 1.65 : Math.PI - 1.65;
      } else if (vp === 'wall_pin') {
        // Pose 2: Pinned off-ground against actual arena wall — BOTH hands desperately clutching lodged katana hilt!
        const tremble = Math.sin(worldTime * 34) * 0.5 + 0.5;
        const gripJitter = Math.sin(worldTime * 48) * 1.4;
        hipHeight = 34 + tremble * 1.6;
        hipOffsetX = -6 * f;
        torsoLean = -0.10 * f;
        headWhip = (0.36 + tremble * 0.12) * f;
        footL = { x: (-8 - tremble * 2) * f, y: 14 + tremble * 3 };
        footR = { x: (7 + tremble * 2) * f, y: 20 - tremble * 2.5 };
        handRTarget = { x: (24 + gripJitter) * f, y: 4 + tremble * 1.4 };
        handLTarget = { x: (16 - gripJitter * 0.7) * f, y: 7 - tremble * 1.1 };
        swordAngle = f === 1 ? 1.35 : Math.PI - 1.35;
        offhandAngle = f === 1 ? 1.55 : Math.PI - 1.55;
      } else if (vp === 'wall_yank_slump') {
        // Pose 3 (NEW — fixes air-holding bug!): The INSTANT blade is yanked out, BOTH hands drop completely!
        // Head slumps in agony, left hand clutches chest wound low, right arm hangs limp, knees buckle sliding down wall!
        const gasp = Math.sin(worldTime * 11) * 1.6;
        hipHeight = 26 + gasp * 0.4;
        hipOffsetX = -4 * f;
        torsoLean = 0.28 * f;
        headWhip = (0.48 + gasp * 0.04) * f;
        footL = { x: -12 * f, y: 6 };
        footR = { x: 14 * f, y: 10 };
        handLTarget = { x: 6 * f, y: 14 + gasp * 0.5 };
        handRTarget = { x: -12 * f, y: 28 - gasp * 0.4 };
        swordAngle = f === 1 ? 1.5 : Math.PI - 1.5;
        offhandAngle = f === 1 ? 1.65 : Math.PI - 1.65;
      } else {
        // Pose 4 (cleave_launch): Folded backward by blazing 220-deg execution cleave, flung away from wall!
        hipHeight = 34;
        hipOffsetX = 6 * f;
        torsoLean = -0.60 * f;
        headWhip = -0.45 * f;
        footL = { x: 24 * f, y: 10 };
        footR = { x: 16 * f, y: 22 };
        handRTarget = { x: -24 * f, y: -14 };
        handLTarget = { x: 22 * f, y: -18 };
        swordAngle = f === 1 ? -1.4 : Math.PI + 1.4;
        offhandAngle = f === 1 ? -1.2 : Math.PI + 1.2;
      }
    } else if (fighter.crimsonPinnedTimer > 0 && fighter.grounded) {
      // Bespoke IMPALED-THROUGH-THE-BACK Pin Pose (100% distinct from Real Man dogpile):
      // Chest slammed flat onto stone floor, pelvis arched slightly from katana pierce,
      // front knee bent sharply upward in pain spasm, back leg stretched, one hand clutching dirt & other reaching back toward blade!
      const spasm = Math.sin(worldTime * 19) * 0.5 + 0.5;
      hipHeight = 14 + spasm * 2.4;
      hipOffsetX = -4 * f;
      torsoLean = 1.62 * f;
      headWhip = (-0.34 - spasm * 0.14) * f;
      footL = { x: -38 * f, y: 0 };
      footR = { x: -9 * f, y: -17 - spasm * 4.5 };
      handLTarget = { x: (28 + spasm * 3) * f, y: 12 };
      handRTarget = { x: (-10 - spasm * 2) * f, y: -11 + spasm * 3 };
      swordAngle = f === 1 ? 0.12 : Math.PI - 0.12;
      offhandAngle = f === 1 ? 0.22 : Math.PI - 0.22;
    } else if (fighter.crowdDogpileTimer > 0 && fighter.grounded) {
      // Flattened face-down on the arena floor while frantic fans dogpile!
      const jitter = Math.sin(worldTime * 28) * 3.5;
      hipHeight = 14;
      torsoLean = 1.42 * f;
      headWhip = 0.35 * f;
      footL = { x: -28 * f, y: 0 };
      footR = { x: -16 * f, y: -4 };
      handRTarget = { x: (20 + jitter) * f, y: 8 };
      handLTarget = { x: (12 - jitter) * f, y: 12 };
    } else if (fighter.flashGlareStunTimer > 0 && fighter.grounded) {
      // Blinded & staggered by golden sunglasses glare: hands raised shielding eyes!
      const sway = Math.sin(worldTime * 14) * 0.08;
      hipHeight = 36;
      torsoLean = -0.18 * f + sway;
      headWhip = -0.26 * f;
      footL = { x: -22 * f, y: 0 };
      footR = { x: 18 * f, y: 0 };
      handRTarget = { x: 10 * f, y: -22 };
      handLTarget = { x: 4 * f, y: -18 };
    } else if (fighter.grounded) {
      // Crisp grounded HITSTUN flinch/recoil pose: head whips back, knees buckle, arms fly outward
      const snap = Math.sin(Math.min(1, progress * 1.35) * Math.PI);
      hipHeight = 36 - snap * 9 * recoil;
      hipOffsetX = hitDir * (12 + snap * 15 * recoil);
      torsoLean = hitDir * (0.56 + snap * 0.48 * recoil);
      headWhip = hitDir * (0.58 + snap * 0.44);
      footL = { x: -20 * hitDir, y: 0 };
      footR = { x: 14 * hitDir, y: -6 * snap };
      handRTarget = { x: -26 * hitDir, y: -16 - snap * 12 };
      handLTarget = { x: 26 * hitDir, y: -18 - snap * 10 };
    } else {
      const flail = Math.sin(worldTime * 28 + fighter.tumbleAngle);
      hipHeight = 40;
      torsoLean = hitDir * 0.68;
      headWhip = hitDir * 0.58;
      footL = { x: (-18 + flail * 10) * hitDir, y: -16 - flail * 6 };
      footR = { x: (16 - flail * 10) * hitDir, y: -8 + flail * 8 };
      handRTarget = { x: (-24 - flail * 9) * hitDir, y: -18 + flail * 8 };
      handLTarget = { x: (24 + flail * 9) * hitDir, y: -12 - flail * 10 };
      wholeBodyRotation = fighter.tumbleAngle;
    }
  }

  // Victim Mounted by Cowboy Rodeo (> COWBOY RODEO): scrambling frantically on hands & knees!
  if (fighter.rodeoMountedBy !== null) {
    const p = fighter.gaitPhase;
    const bounce = Math.abs(Math.sin(p)) * 4.5;
    hipHeight = 25 + bounce;
    hipOffsetX = -16 * f;
    torsoLean = 1.38 * f;
    headWhip = -0.32 * f + Math.sin(p * 2) * 0.14 * f;
    footL = {
      x: (-28 + Math.sin(p) * 15) * f,
      y: -Math.max(0, Math.cos(p)) * 10,
    };
    footR = {
      x: (-24 + Math.sin(p + Math.PI) * 15) * f,
      y: -Math.max(0, Math.cos(p + Math.PI)) * 10,
    };
    handRTarget = {
      x: (8 + Math.sin(p + Math.PI) * 14) * f,
      y: 27 - Math.max(0, Math.cos(p + Math.PI)) * 10,
    };
    handLTarget = {
      x: (4 + Math.sin(p) * 14) * f,
      y: 27 - Math.max(0, Math.cos(p)) * 10,
    };
    wholeBodyRotation = 0;
  } else if (fighter.gaggingStunTimer > 0 && fighter.grounded) {
    // Toxic Green Gas Gagging Stun: hunched over retching & clutching throat/stomach
    const heave = Math.sin(worldTime * 15) * 3.0;
    hipHeight = 32 - Math.abs(heave) * 0.6;
    hipOffsetX = -4 * f;
    torsoLean = (0.62 + heave * 0.03) * f;
    headWhip = (0.44 + heave * 0.04) * f;
    footL = { x: -20 * f, y: 0 };
    footR = { x: 18 * f, y: 0 };
    handRTarget = { x: 10 * f, y: -4 + heave * 0.5 };
    handLTarget = { x: 8 * f, y: 12 - heave * 0.4 };
  }

  const sx = fighter.squashX;
  const sy = fighter.squashY;
  const baseX = fighter.x;
  const baseY = fighter.y;

  const hip: Vec2 = {
    x: baseX + hipOffsetX * sx,
    y: baseY - hipHeight * sy,
  };

  // Dynamic curved spine control point: arches naturally with lean, crouch compression, and lunges
  const crouchFlex = Math.max(0, (42 - hipHeight) * 0.24);
  const spineArcOffset = (torsoLean * 6.5 - f * crouchFlex * 0.65) * sx;
  const spine: Vec2 = {
    x: hip.x + Math.sin(torsoLean) * (torsoLen * 0.52) * sx - spineArcOffset * 0.55,
    y: hip.y - Math.cos(torsoLean) * (torsoLen * 0.52) * sy - Math.abs(torsoLean) * 2.2,
  };

  const neck: Vec2 = {
    x: hip.x + Math.sin(torsoLean) * torsoLen * sx,
    y: hip.y - Math.cos(torsoLean) * torsoLen * sy,
  };

  const headAngle = torsoLean * 0.82 + headWhip;
  const head: Vec2 = {
    x: neck.x + Math.sin(headAngle) * 13.5 * sx,
    y: neck.y - Math.cos(headAngle) * 13.5 * sy,
  };

  const baseShoulderW = isStrength ? 7.2 : 3.5;
  const shoulderHalfW = lerp(baseShoulderW, 12.0, frontFacingBlend);
  const shoulderDir = frontFacingBlend > 0.5 ? 1 : f;
  const shoulderL: Vec2 = { x: neck.x - shoulderHalfW * shoulderDir, y: neck.y + 4.5 };
  const shoulderR: Vec2 = { x: neck.x + shoulderHalfW * shoulderDir, y: neck.y + 4.5 };

  const worldFootL: Vec2 = { x: baseX + footL.x * sx, y: baseY + footL.y * sy };
  const worldFootR: Vec2 = { x: baseX + footR.x * sx, y: baseY + footR.y * sy };

  const kneeBend = -f;
  const kneeL = solveTwoBoneIK(hip, worldFootL, thighLen, shinLen, frontFacingBlend > 0.5 ? -1 : kneeBend);
  const kneeR = solveTwoBoneIK(hip, worldFootR, thighLen, shinLen, frontFacingBlend > 0.5 ? 1 : kneeBend);

  const worldHandR: Vec2 =
    frontFacingBlend > 0.01
      ? {
          x: lerp(shoulderR.x + handRTarget.x * sx, hip.x + 8 * sx, frontFacingBlend),
          y: lerp(shoulderR.y + handRTarget.y * sy, hip.y - 3 * sy, frontFacingBlend),
        }
      : {
          x: shoulderR.x + handRTarget.x * sx,
          y: shoulderR.y + handRTarget.y * sy,
        };
  const worldHandL: Vec2 =
    frontFacingBlend > 0.01
      ? {
          x: lerp(shoulderL.x + handLTarget.x * sx, hip.x - 8 * sx, frontFacingBlend),
          y: lerp(shoulderL.y + handLTarget.y * sy, hip.y - 3 * sy, frontFacingBlend),
        }
      : {
          x: shoulderL.x + handLTarget.x * sx,
          y: shoulderL.y + handLTarget.y * sy,
        };

  const elbowBend = f;
  const ikElbowR = solveTwoBoneIK(shoulderR, worldHandR, upperArmLen, forearmLen, elbowBend);
  const ikElbowL = solveTwoBoneIK(shoulderL, worldHandL, upperArmLen, forearmLen, elbowBend);
  const elbowR: Vec2 =
    frontFacingBlend > 0.01
      ? {
          x: lerp(ikElbowR.x, hip.x + 25 * sx, frontFacingBlend),
          y: lerp(ikElbowR.y, (shoulderR.y + hip.y) * 0.52, frontFacingBlend),
        }
      : ikElbowR;
  const elbowL: Vec2 =
    frontFacingBlend > 0.01
      ? {
          x: lerp(ikElbowL.x, hip.x - 25 * sx, frontFacingBlend),
          y: lerp(ikElbowL.y, (shoulderL.y + hip.y) * 0.52, frontFacingBlend),
        }
      : ikElbowL;

  let swordBase: Vec2 = { x: worldHandR.x, y: worldHandR.y };
  let swordTip: Vec2 = {
    x: swordBase.x + Math.cos(swordAngle) * mainWeaponLen,
    y: swordBase.y + Math.sin(swordAngle) * mainWeaponLen,
  };

  // For The Dark Lord, align the single right-arm Vira-Blade directly along his right forearm out of the black wristband!
  if (isTdl) {
    const fdx = worldHandR.x - elbowR.x;
    const fdy = worldHandR.y - elbowR.y;
    const flen = Math.hypot(fdx, fdy) || 1;
    const fux = fdx / flen;
    const fuy = fdy / flen;
    swordBase = {
      x: elbowR.x + fdx * 0.62,
      y: elbowR.y + fdy * 0.62,
    };
    swordTip = {
      x: swordBase.x + fux * 92,
      y: swordBase.y + fuy * 92,
    };
  }

  const offhandBase: Vec2 = { x: worldHandL.x, y: worldHandL.y };
  const offhandTip: Vec2 = {
    x: offhandBase.x + Math.cos(offhandAngle) * offWeaponLen,
    y: offhandBase.y + Math.sin(offhandAngle) * offWeaponLen,
  };

  const pose: SkeletonPose = {
    hip,
    spine,
    neck,
    head,
    shoulderL,
    elbowL,
    handL: worldHandL,
    shoulderR,
    elbowR,
    handR: worldHandR,
    kneeL,
    footL: worldFootL,
    kneeR,
    footR: worldFootR,
    swordBase,
    swordTip,
    offhandBase,
    offhandTip,
    hasSword,
    weaponStyle,
  };

  if (Math.abs(wholeBodyRotation) > 0.001) {
    const pivot = pose.spine;
    const keys: (keyof Omit<SkeletonPose, 'hasSword' | 'weaponStyle'>)[] = [
      'hip',
      'spine',
      'neck',
      'head',
      'shoulderL',
      'elbowL',
      'handL',
      'shoulderR',
      'elbowR',
      'handR',
      'kneeL',
      'footL',
      'kneeR',
      'footR',
      'swordBase',
      'swordTip',
      'offhandBase',
      'offhandTip',
    ];
    for (const k of keys) {
      pose[k] = rotatePoint(pose[k], pivot, wholeBodyRotation);
    }
  }

  return pose;
}

export function computeQuadrupedPose(fighter: FighterState, worldTime: number): QuadrupedPose {
  // Visual facing flips when Horse turns rump toward opponent (Donkey Kick, Super Bomb, Laxative Eruption)
  const rawFacing = fighter.facing;
  const isTurnedRear =
    fighter.horseRearTowardsOpp ||
    (fighter.fighterId === 'horse' &&
      fighter.awakeningTimer <= 0 &&
      fighter.action === 'attack4' &&
      fighter.actionDuration > 0 &&
      fighter.actionTime / fighter.actionDuration >= 0.14 &&
      fighter.actionTime / fighter.actionDuration <= 0.88);
  const f: 1 | -1 = isTurnedRear ? (rawFacing === 1 ? -1 : 1) : rawFacing;

  const progress =
    fighter.actionDuration > 0
      ? Math.max(0, Math.min(1, fighter.actionTime / fighter.actionDuration))
      : 0;

  const baseX = fighter.x;
  const baseY = fighter.y;
  const sx = fighter.squashX;
  const sy = fighter.squashY;
  const p = fighter.gaitPhase;
  const breath = Math.sin(worldTime * 3.6 + (fighter.slot === 'player' ? 0 : 1.9)) * 1.5;

  // True Thoroughbred Warhorse proportions (tall athletic 3-segment legs, long back, 45° arched neck)
  let bodyCenterX = baseX;
  let bodyCenterY = baseY - 46 + breath * 0.45;
  let bodyPitch = 0; // positive pitches chest UP (rearing), negative pitches chest DOWN (headbutt/buck)
  let neckAngle = -0.78; // ~45° proud thoroughbred neck arch
  let headAngle = 0.56; // chiseled equine muzzle angled naturally forward-down
  let tailLift = 0.18 + Math.sin(worldTime * 4.2) * 0.14;
  let wholeFlipAngle = 0;
  let eyeMood: QuadrupedPose['eyeMood'] = 'normal';

  // Thoroughbred hoof targets relative to (bodyCenterX, baseY)
  let flOff: Vec2 = { x: 25, y: 0 };
  let frOff: Vec2 = { x: 32, y: 0 };
  let blOff: Vec2 = { x: -33, y: 0 };
  let brOff: Vec2 = { x: -24, y: 0 };

  const hp = fighter.horsePhase;
  const isHorse = fighter.fighterId === 'horse';
  const isDevolved = fighter.horseDevolutionTimer > 0;

  if (fighter.kamikazeChargeActive) {
    // Blazing turbo Kamikaze Horse Missile gallop!
    const fastP = worldTime * 28;
    bodyCenterY = baseY - 43 - Math.abs(Math.sin(fastP)) * 10;
    bodyPitch = -0.15 + Math.sin(fastP) * 0.15;
    neckAngle = -0.26;
    headAngle = 0.18;
    tailLift = -0.1 + Math.sin(fastP * 2) * 0.24;
    flOff = { x: 28 + Math.sin(fastP) * 30, y: -Math.max(0, Math.cos(fastP)) * 26 };
    frOff = { x: 26 + Math.sin(fastP + 0.8) * 30, y: -Math.max(0, Math.cos(fastP + 0.8)) * 26 };
    blOff = { x: -28 + Math.sin(fastP + Math.PI) * 30, y: -Math.max(0, Math.cos(fastP + Math.PI)) * 26 };
    brOff = { x: -26 + Math.sin(fastP + Math.PI + 0.8) * 30, y: -Math.max(0, Math.cos(fastP + Math.PI + 0.8)) * 26 };
    eyeMood = 'shocked';
  } else if (fighter.rodeoMountedBy !== null) {
    // Panicked bucking thoroughbred gallop during Cowboy Rodeo / Turbo Rodeo!
    const gallopP = fighter.gaitPhase * 1.35;
    const buck = Math.sin(gallopP) * 0.22;
    bodyCenterY = baseY - 43 - Math.abs(Math.sin(gallopP)) * 8;
    bodyPitch = buck;
    neckAngle = -0.48 + buck * 0.7;
    headAngle = 0.42 + Math.sin(gallopP * 2) * 0.18;
    tailLift = 0.58 + Math.sin(gallopP * 2) * 0.3;
    flOff = { x: 27 + Math.sin(gallopP) * 26, y: -Math.max(0, Math.cos(gallopP)) * 21 };
    frOff = { x: 24 + Math.sin(gallopP + 0.9) * 26, y: -Math.max(0, Math.cos(gallopP + 0.9)) * 21 };
    blOff = { x: -27 + Math.sin(gallopP + Math.PI) * 26, y: -Math.max(0, Math.cos(gallopP + Math.PI)) * 21 };
    brOff = { x: -24 + Math.sin(gallopP + Math.PI + 0.9) * 26, y: -Math.max(0, Math.cos(gallopP + Math.PI + 0.9)) * 21 };
    eyeMood = 'dizzy';
  } else if (fighter.gaggingStunTimer > 0) {
    // Quadruped Gagging Stun: neck drooped retching
    const heave = Math.sin(worldTime * 15);
    bodyCenterY = baseY - 41 + Math.abs(heave) * 2.8;
    bodyPitch = -0.18 + heave * 0.06;
    neckAngle = 0.18 + heave * 0.1;
    headAngle = 0.62;
    tailLift = -0.35;
    eyeMood = 'dizzy';
  } else if (isHorse && fighter.action === 'awaken') {
    // Act I (0.0s - 5.0s) of 15.0s Awakening Cutscene: slowly shifts onto hind legs & rises upright!
    const act1T = Math.max(0, Math.min(1, fighter.actionTime / COMBAT_TUNING.HORSE_AWAKENING_ACT1_END));
    const standEase = easeInOutCubic(Math.max(0, (act1T - 0.12) / 0.88));
    const tremor = Math.sin(worldTime * 34) * (1.2 + standEase * 1.4);
    bodyCenterX = baseX + tremor * 0.4;
    bodyCenterY = baseY - lerp(46, 62, standEase);
    bodyPitch = lerp(0.05, 1.36, standEase);
    neckAngle = lerp(-0.78, -0.38, standEase);
    headAngle = lerp(0.54, 0.24, standEase);
    tailLift = lerp(0.25, -0.45, standEase);
    flOff = { x: lerp(26, 18, standEase), y: lerp(0, -44, standEase) };
    frOff = { x: lerp(32, 24, standEase), y: lerp(0, -48, standEase) };
    blOff = { x: lerp(-32, -12, standEase), y: 0 };
    brOff = { x: lerp(-24, 6, standEase), y: 0 };
    eyeMood = act1T > 0.55 ? 'smug' : 'angry';
  } else if (hp === 'super_bomb_trot') {
    const trot = fighter.gaitPhase * 1.15;
    bodyCenterY = baseY - 46 - Math.abs(Math.sin(trot)) * 5;
    bodyPitch = Math.sin(trot) * 0.06;
    neckAngle = -0.84;
    flOff = { x: 26 + Math.sin(trot) * 18, y: -Math.max(0, Math.cos(trot)) * 16 };
    frOff = { x: 28 + Math.sin(trot + Math.PI) * 18, y: -Math.max(0, Math.cos(trot + Math.PI)) * 16 };
    blOff = { x: -28 + Math.sin(trot + Math.PI) * 18, y: -Math.max(0, Math.cos(trot + Math.PI)) * 16 };
    brOff = { x: -26 + Math.sin(trot) * 18, y: -Math.max(0, Math.cos(trot)) * 16 };
    eyeMood = 'smug';
  } else if (hp === 'super_bomb_turn') {
    const turnEase = easeInOutCubic(Math.min(1, fighter.horseTimer / 0.85));
    bodyCenterY = baseY - 45;
    bodyPitch = lerp(0, -0.14, turnEase);
    neckAngle = -0.88;
    tailLift = lerp(0.2, 1.05, turnEase);
    eyeMood = 'smug';
  } else if (hp === 'super_bomb_strain') {
    const ramp = Math.min(1, fighter.horseTimer / Math.max(0.5, COMBAT_TUNING.HORSE_SUPER_BOMB_STRAIN_DURATION));
    const shake = Math.sin(worldTime * (44 + ramp * 22)) * (1.8 + ramp * 1.6);
    bodyCenterX = baseX + shake;
    bodyCenterY = baseY - lerp(44, 39, ramp);
    bodyPitch = lerp(-0.16, -0.26, ramp);
    neckAngle = -0.56;
    headAngle = 0.72;
    tailLift = 1.32;
    flOff = { x: 30, y: 0 };
    frOff = { x: 35, y: 0 };
    blOff = { x: -34, y: 0 };
    brOff = { x: -26, y: 0 };
    eyeMood = 'strain';
  } else if (hp === 'super_bomb_blast') {
    const blast = easeOutExpo(Math.min(1, fighter.horseTimer / 0.4));
    const pulse = Math.sin(worldTime * 30) * 1.8;
    bodyCenterX = baseX + pulse * 0.5;
    bodyCenterY = baseY - 46 - Math.sin(blast * Math.PI) * 6;
    bodyPitch = lerp(-0.26, 0.14, blast);
    neckAngle = -0.78;
    tailLift = 1.24 + Math.sin(worldTime * 26) * 0.1;
    flOff = { x: 33, y: -4 };
    frOff = { x: 28, y: 0 };
    blOff = { x: -35, y: 0 };
    brOff = { x: -27, y: 0 };
    eyeMood = 'smug';
  } else if (hp === 'super_bomb_recover') {
    const rec = easeOutCubic(Math.min(1, fighter.horseTimer / 0.9));
    const shake = Math.sin(worldTime * 10) * (1 - rec) * 0.08;
    bodyCenterY = baseY - 46 + breath * 0.5;
    bodyPitch = shake;
    neckAngle = -0.86 + shake;
    tailLift = lerp(0.9, 0.24, rec);
    flOff = { x: 26, y: -Math.max(0, Math.sin(fighter.horseTimer * 4)) * 8 };
    frOff = { x: 32, y: 0 };
    blOff = { x: -33, y: 0 };
    brOff = { x: -24, y: 0 };
    eyeMood = 'smug';
  } else if (hp === 'pounce_crouch') {
    const c = easeInOutCubic(Math.min(1, fighter.horseTimer / 1.1));
    const paw = fighter.horseTimer > 0.45 ? Math.max(0, Math.sin(fighter.horseTimer * 9)) : 0;
    bodyCenterY = baseY - lerp(46, 33, c);
    bodyPitch = lerp(0, -0.2, c);
    neckAngle = lerp(-0.78, -0.4, c);
    flOff = { x: 31 + paw * 7, y: -paw * 8 };
    frOff = { x: 36, y: 0 };
    blOff = { x: -36, y: 0 };
    brOff = { x: -28, y: 0 };
    eyeMood = 'angry';
  } else if (hp === 'pounce_leap') {
    bodyCenterY = baseY - 48;
    bodyPitch = fighter.vy < 0 ? 0.36 : -0.3;
    neckAngle = -0.56;
    flOff = { x: 40, y: -18 };
    frOff = { x: 34, y: -22 };
    blOff = { x: -40, y: -14 };
    brOff = { x: -33, y: -18 };
    eyeMood = 'angry';
  } else if (hp === 'pounce_rear') {
    const r = easeOutExpo(Math.min(1, fighter.horseTimer / 0.55));
    const pawAir = Math.sin(worldTime * 16) * 5;
    bodyCenterY = baseY - lerp(46, 56, r);
    bodyPitch = lerp(0.1, 0.78, r);
    neckAngle = -0.9;
    flOff = { x: 32, y: -34 + pawAir };
    frOff = { x: 38, y: -40 - pawAir };
    blOff = { x: -24, y: 0 };
    brOff = { x: -16, y: 0 };
    eyeMood = 'angry';
  } else if (hp === 'pounce_somersault') {
    bodyCenterY = baseY - 48;
    bodyPitch = 0.16;
    neckAngle = -0.44;
    flOff = { x: 22, y: -20 };
    frOff = { x: 16, y: -22 };
    blOff = { x: -22, y: -20 };
    brOff = { x: -16, y: -22 };
    wholeFlipAngle = fighter.horseSomersaultAngle * f;
    eyeMood = 'angry';
  } else if (hp === 'pounce_land') {
    const settle = easeOutExpo(Math.min(1, fighter.horseTimer / 0.65));
    const paw = fighter.horseTimer > 1.2 ? Math.max(0, Math.sin((fighter.horseTimer - 1.2) * 5.2)) : 0;
    bodyCenterY = baseY - lerp(35, 46, settle);
    bodyPitch = lerp(-0.22, 0.04, settle);
    neckAngle = lerp(-0.56, -0.84, settle);
    flOff = { x: 28 + paw * 8, y: -paw * 10 };
    frOff = { x: 34, y: 0 };
    blOff = { x: -34, y: 0 };
    brOff = { x: -25, y: 0 };
    eyeMood = 'smug';
  } else if (hp === 'laxative_pull') {
    const lift = easeOutCubic(Math.min(1, fighter.horseTimer / 1.1));
    bodyCenterY = baseY - lerp(46, 51, lift);
    bodyPitch = lerp(0, 0.34, lift);
    neckAngle = lerp(-0.78, -0.92, lift);
    headAngle = lerp(0.56, 0.18, lift);
    flOff = { x: 28, y: lerp(0, -24, lift) };
    frOff = { x: 34, y: lerp(0, -30, lift) };
    blOff = { x: -30, y: 0 };
    brOff = { x: -22, y: 0 };
    eyeMood = 'smug';
  } else if (hp === 'laxative_gulp') {
    // Slow-mo head-tilted-back "LAX" bottle chug!
    const gulp = Math.sin(worldTime * 11) * 0.09;
    bodyCenterY = baseY - 52;
    bodyPitch = 0.46;
    neckAngle = -1.14 + gulp;
    headAngle = -0.22 + gulp;
    flOff = { x: 26, y: -28 };
    frOff = { x: 32, y: -35 };
    blOff = { x: -28, y: 0 };
    brOff = { x: -20, y: 0 };
    eyeMood = 'shocked';
  } else if (hp === 'laxative_clench') {
    const tremor = Math.sin(worldTime * 56) * 2.8;
    bodyCenterX = baseX + tremor;
    bodyCenterY = baseY - 40 + Math.abs(Math.sin(worldTime * 24)) * 2.5;
    bodyPitch = -0.24;
    neckAngle = -0.5;
    headAngle = 0.72;
    tailLift = 1.3;
    flOff = { x: 32, y: 0 };
    frOff = { x: 37, y: 0 };
    blOff = { x: -34, y: 0 };
    brOff = { x: -26, y: 0 };
    eyeMood = 'strain';
  } else if (hp === 'laxative_erupt') {
    // Prolonged violent toxic gas + flying brown mud barrage!
    const tremor = Math.sin(worldTime * 60) * 2.8;
    bodyCenterX = baseX + tremor;
    bodyCenterY = baseY - 41 + Math.abs(Math.sin(worldTime * 28)) * 3.5;
    bodyPitch = -0.28;
    neckAngle = -0.48;
    headAngle = 0.66;
    tailLift = 1.36;
    flOff = { x: 33, y: 0 };
    frOff = { x: 38, y: 0 };
    blOff = { x: -34, y: 0 };
    brOff = { x: -26, y: 0 };
    eyeMood = 'strain';
  } else if (hp === 'laxative_recover') {
    const pant = Math.sin(worldTime * 7.5);
    bodyCenterY = baseY - 43 + pant * 1.8;
    bodyPitch = -0.06 + pant * 0.04;
    neckAngle = -0.46 + pant * 0.06;
    headAngle = 0.66;
    tailLift = 0.1;
    eyeMood = 'smug';
  } else if (hp === 'nuke_rise') {
    bodyCenterY = baseY - 48;
    bodyPitch = 0.32;
    neckAngle = -0.84;
    flOff = { x: 30, y: -22 };
    frOff = { x: 35, y: -26 };
    blOff = { x: -32, y: -18 };
    brOff = { x: -25, y: -22 };
    eyeMood = 'angry';
  } else if (hp === 'nuke_clench') {
    const ramp = Math.min(1, fighter.horseTimer / 3.0);
    const tremor = Math.sin(worldTime * (52 + ramp * 24)) * (2.2 + ramp * 2.0);
    bodyCenterX = baseX + tremor;
    bodyCenterY = baseY - 46;
    bodyPitch = -0.36;
    neckAngle = -0.4;
    headAngle = 0.72;
    tailLift = 1.42;
    flOff = { x: 20, y: -20 };
    frOff = { x: 15, y: -22 };
    blOff = { x: -22, y: -18 };
    brOff = { x: -17, y: -20 };
    eyeMood = 'strain';
  } else if (hp === 'nuke_blast') {
    const recoilWave = Math.sin(worldTime * 22) * 3;
    bodyCenterY = baseY - 50 + recoilWave;
    bodyPitch = 0.24;
    neckAngle = -0.94;
    tailLift = 1.3;
    flOff = { x: 36, y: -26 };
    frOff = { x: 40, y: -30 };
    blOff = { x: -38, y: -22 };
    brOff = { x: -30, y: -24 };
    eyeMood = 'smug';
  } else if (hp === 'nuke_descend') {
    const landed = fighter.grounded;
    bodyCenterY = baseY - 46;
    bodyPitch = landed ? 0.04 : -0.14;
    neckAngle = landed ? -0.84 : -0.58;
    flOff = { x: landed ? 26 : 32, y: landed ? 0 : -14 };
    frOff = { x: landed ? 32 : 36, y: landed ? 0 : -18 };
    blOff = { x: landed ? -33 : -36, y: landed ? 0 : -12 };
    brOff = { x: landed ? -24 : -28, y: landed ? 0 : -16 };
    eyeMood = 'smug';
  } else if (fighter.action === 'run') {
    // High-craft thoroughbred 4-beat gallop with airborne suspension phase!
    const bounce = Math.sin(p) * 7.2;
    bodyCenterY = baseY - 45 - Math.max(0, bounce);
    bodyPitch = Math.cos(p) * 0.16;
    neckAngle = -0.6 + Math.cos(p) * 0.1;
    headAngle = 0.44;
    tailLift = 0.34 + Math.sin(p * 2) * 0.22;
    flOff = { x: 26 + Math.sin(p) * 26, y: -Math.max(0, Math.cos(p)) * 22 };
    frOff = { x: 26 + Math.sin(p + 1.05) * 26, y: -Math.max(0, Math.cos(p + 1.05)) * 22 };
    blOff = { x: -26 + Math.sin(p + Math.PI) * 26, y: -Math.max(0, Math.cos(p + Math.PI)) * 22 };
    brOff = { x: -26 + Math.sin(p + Math.PI + 1.05) * 26, y: -Math.max(0, Math.cos(p + Math.PI + 1.05)) * 22 };
  } else if (fighter.action === 'jump' || fighter.action === 'fall') {
    const rising = fighter.vy < 0;
    bodyCenterY = baseY - 47;
    bodyPitch = rising ? 0.34 : -0.24;
    neckAngle = rising ? -0.84 : -0.5;
    flOff = { x: 30, y: rising ? -22 : -12 };
    frOff = { x: 35, y: rising ? -26 : -16 };
    blOff = { x: -34, y: rising ? -12 : -22 };
    brOff = { x: -28, y: rising ? -16 : -26 };
  } else if (fighter.action === 'attack1' || (isDevolved && (fighter.action === 'attack2' || fighter.action === 'attack3'))) {
    if (isDevolved) {
      // Universal Devolved Horse Ram
      const ram = easeOutExpo(Math.min(1, progress / 0.45));
      bodyCenterY = baseY - 42;
      bodyPitch = -0.24;
      neckAngle = lerp(-0.62, -0.14, ram);
      headAngle = 0.22;
      flOff = { x: 32 + ram * 14, y: -8 };
      frOff = { x: 24, y: 0 };
      blOff = { x: -36, y: 0 };
      brOff = { x: -28, y: 0 };
      eyeMood = 'angry';
    } else {
      // Base Horse M1 Hit 1: Spinal Wave Forehoof Slash
      if (progress < 0.32) {
        const t = easeInOutCubic(progress / 0.32);
        bodyCenterY = baseY - lerp(46, 51, t);
        bodyPitch = lerp(0, 0.38, t);
        neckAngle = lerp(-0.78, -0.96, t);
        flOff = { x: lerp(26, 18, t), y: lerp(0, -24, t) };
        frOff = { x: 30, y: 0 };
      } else {
        const snap = easeOutExpo(Math.min(1, (progress - 0.32) / 0.28));
        bodyCenterY = baseY - lerp(51, 47, snap);
        bodyPitch = lerp(0.38, 0.1, snap);
        neckAngle = lerp(-0.96, -0.62, snap);
        flOff = { x: lerp(18, 56, snap), y: lerp(-24, -26, snap) };
        frOff = { x: 30, y: 0 };
      }
      eyeMood = 'angry';
    }
  } else if (fighter.action === 'attack2') {
    // Base Horse M1 Hit 2: Whiplash Headbutt Charge
    if (progress < 0.32) {
      const t = easeInOutCubic(progress / 0.32);
      bodyCenterY = baseY - 45;
      bodyPitch = lerp(0, 0.18, t);
      neckAngle = lerp(-0.78, -1.06, t);
    } else {
      const snap = easeOutExpo(Math.min(1, (progress - 0.32) / 0.28));
      bodyCenterY = baseY - 41;
      bodyPitch = lerp(0.18, -0.32, snap);
      neckAngle = lerp(-1.06, -0.1, snap);
      headAngle = 0.16;
      flOff = { x: 38, y: 0 };
      blOff = { x: -36, y: 0 };
    }
    eyeMood = 'angry';
  } else if (fighter.action === 'attack3') {
    // Base Horse M1 Hit 3: Rearing Twin Forehoof Slam
    if (progress < 0.38) {
      const t = easeInOutCubic(progress / 0.38);
      bodyCenterY = baseY - lerp(46, 56, t);
      bodyPitch = lerp(0, 0.72, t);
      neckAngle = -0.94;
      flOff = { x: 28, y: -34 * t };
      frOff = { x: 35, y: -38 * t };
      blOff = { x: -24, y: 0 };
      brOff = { x: -16, y: 0 };
    } else {
      const slam = easeOutExpo(Math.min(1, (progress - 0.38) / 0.26));
      bodyCenterY = baseY - lerp(56, 38, slam);
      bodyPitch = lerp(0.72, -0.22, slam);
      flOff = { x: 38, y: lerp(-34, 0, slam) };
      frOff = { x: 43, y: lerp(-38, 0, slam) };
      blOff = { x: -34, y: 0 };
      brOff = { x: -26, y: 0 };
    }
    eyeMood = 'angry';
  } else if (fighter.action === 'attack4') {
    // Base Horse M1 Hit 4 Finisher: 180° Donkey Kick! (f is flipped so rump faces opponent!)
    if (progress < 0.3) {
      const t = easeInOutCubic(progress / 0.3);
      bodyCenterY = baseY - lerp(46, 42, t);
      bodyPitch = lerp(0, -0.24, t);
      neckAngle = -0.52;
      tailLift = 0.88;
      eyeMood = 'smug';
    } else {
      const kick = easeOutExpo(Math.min(1, (progress - 0.3) / 0.26));
      bodyCenterY = baseY - 43;
      bodyPitch = lerp(-0.24, -0.56, kick);
      neckAngle = -0.3;
      tailLift = 1.22;
      flOff = { x: 32, y: 0 };
      frOff = { x: 38, y: 0 };
      blOff = { x: lerp(-28, -72, kick), y: lerp(0, -44, kick) };
      brOff = { x: lerp(-22, -66, kick), y: lerp(0, -36, kick) };
      eyeMood = 'smug';
    }
  } else if (fighter.action === 'block') {
    bodyCenterY = baseY - 41;
    bodyPitch = -0.08;
    neckAngle = -0.48;
    headAngle = 0.68;
    flOff = { x: 31, y: 0 };
    frOff = { x: 36, y: 0 };
    blOff = { x: -35, y: 0 };
    brOff = { x: -27, y: 0 };
  } else if (fighter.action === 'hurt' || fighter.hitstunTimer > 0 || fighter.guardBrokenTimer > 0) {
    const snap = Math.sin(Math.min(1, progress * 1.4) * Math.PI);
    bodyCenterY = baseY - 44 - snap * 5;
    bodyPitch = 0.28 * snap;
    neckAngle = -0.98;
    headAngle = 0.2;
    flOff = { x: 24, y: -10 * snap };
    frOff = { x: 30, y: -8 * snap };
    eyeMood = fighter.guardBrokenTimer > 0 ? 'dizzy' : 'shocked';
  } else {
    // Thoroughbred idle: proud stance + gentle breathing + occasional forehoof pawing
    const pawCycle = Math.sin(worldTime * 1.8);
    const paw = pawCycle > 0.78 ? (pawCycle - 0.78) / 0.22 : 0;
    flOff = { x: 25 + paw * 7, y: -paw * 9 };
    frOff = { x: 32, y: 0 };
    blOff = { x: -33, y: 0 };
    brOff = { x: -24, y: 0 };
  }

  // Construct Thoroughbred core spine points along bodyPitch (tall athletic stance matching thoroughbred proportions)
  const thoroughbredLift = 14;
  const halfLen = 30;
  const cosP = Math.cos(bodyPitch);
  const sinP = Math.sin(bodyPitch);

  const spine: Vec2 = { x: bodyCenterX, y: bodyCenterY - thoroughbredLift };
  const hip: Vec2 = {
    x: spine.x - cosP * halfLen * f * sx,
    y: spine.y + sinP * halfLen * sy,
  };
  const chest: Vec2 = {
    x: spine.x + cosP * halfLen * f * sx,
    y: spine.y - sinP * halfLen * sy,
  };
  const neckBase: Vec2 = {
    x: chest.x + cosP * 4 * f * sx,
    y: chest.y - 5 * sy,
  };

  // Strong 45° arched thoroughbred neck (neckLen = 34) -> chiseled angular equine head (muzzleLen = 24)
  const nAng = neckAngle - bodyPitch * 0.42;
  const neckLen = 34;
  const head: Vec2 = {
    x: neckBase.x + Math.cos(nAng) * neckLen * f * sx,
    y: neckBase.y + Math.sin(nAng) * neckLen * sy,
  };
  const mAng = nAng + headAngle + 0.46;
  const muzzleLen = 24;
  const muzzle: Vec2 = {
    x: head.x + Math.cos(mAng) * muzzleLen * f * sx,
    y: head.y + Math.sin(mAng) * muzzleLen * sy,
  };

  // Alert pointed thoroughbred ears at poll of cranium
  const earAng = nAng - 0.36;
  const earL: Vec2 = {
    x: head.x - 4 * f + Math.cos(earAng) * 14 * f,
    y: head.y - 6 + Math.sin(earAng) * 14,
  };
  const earR: Vec2 = {
    x: head.x + 2 * f + Math.cos(earAng + 0.18) * 15 * f,
    y: head.y - 6 + Math.sin(earAng + 0.18) * 15,
  };

  // Solve 3-segment tall athletic equine legs: hip/shoulder -> knee/backward hock -> vertical cannon -> fetlock ankle -> hoof!
  const makeLeg = (root: Vec2, off: Vec2, isHind: boolean): QuadrupedLegPose => {
    const hoof: Vec2 = {
      x: bodyCenterX + off.x * f * sx,
      y: baseY + off.y * sy,
    };
    const isRaised = off.y < -10;
    const pasternBack = isHind ? (isRaised ? 3.0 : 4.6) : isRaised ? 2.5 : 4.0;
    const pasternUp = isRaised ? 7.5 : 9.5;
    const ankle: Vec2 = {
      x: hoof.x - pasternBack * f * sx,
      y: hoof.y - pasternUp * sy,
    };
    const upperLen = isHind ? 26.5 : 24.8;
    const cannonLen = isHind ? 24.0 : 22.8;
    const bend = isHind ? -f : f;
    const knee = solveTwoBoneIK(root, ankle, upperLen, cannonLen, bend);
    return { hip: root, knee, ankle, hoof };
  };

  const frontLeft = makeLeg({ x: chest.x - 3 * f, y: chest.y + 4 }, flOff, false);
  const frontRight = makeLeg({ x: chest.x + 3 * f, y: chest.y + 5 }, frOff, false);
  const backLeft = makeLeg({ x: hip.x - 2 * f, y: hip.y + 3 }, blOff, true);
  const backRight = makeLeg({ x: hip.x + 4 * f, y: hip.y + 4 }, brOff, true);

  // Full-length flowing thoroughbred tail: gracefully cascades straight down behind the hind legs at rest, flares when lifted!
  const tailBase: Vec2 = { x: hip.x - 6 * f, y: hip.y - 3 };
  const tailWave = Math.sin(worldTime * 5.8 + fighter.x * 0.02) * 3.8;
  const liftFrac = Math.max(0, Math.min(1, (tailLift - 0.12) / 1.15));
  const speedTrail = Math.max(0, Math.min(1, Math.abs(fighter.vx) / 380));
  const flare = Math.max(liftFrac, speedTrail * 0.55);
  const tailMid: Vec2 = {
    x: tailBase.x - (10 + flare * 16) * f + tailWave * 0.35,
    y: tailBase.y + lerp(24, -4, liftFrac) + speedTrail * 4,
  };
  const tailTip: Vec2 = {
    x: tailBase.x - (9 + flare * 32) * f + tailWave,
    y: tailBase.y + lerp(49, 4, liftFrac) + speedTrail * 8,
  };

  // Multi-strand flowing mane crest draped smoothly along the neck crest from poll to withers
  const manePoints: Vec2[] = [];
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const flutter = Math.sin(worldTime * 9.0 - i * 0.8) * (3.0 + i * 0.7);
    manePoints.push({
      x: lerp(head.x, neckBase.x, t) - (7 + i * 1.4) * f + flutter * 0.4,
      y: lerp(head.y - 6, neckBase.y - 5, t) + flutter * 0.65,
    });
  }

  const qPose: QuadrupedPose = {
    hip,
    spine,
    chest,
    neckBase,
    head,
    muzzle,
    earL,
    earR,
    frontLeft,
    frontRight,
    backLeft,
    backRight,
    tailBase,
    tailMid,
    tailTip,
    manePoints,
    facing: f,
    eyeMood,
  };

  // Apply 360-degree somersault rotation for Crater Pounce & Flip
  if (Math.abs(wholeFlipAngle) > 0.001) {
    const pivot = qPose.spine;
    const rot = (pt: Vec2): Vec2 => rotatePoint(pt, pivot, wholeFlipAngle);
    qPose.hip = rot(qPose.hip);
    qPose.chest = rot(qPose.chest);
    qPose.neckBase = rot(qPose.neckBase);
    qPose.head = rot(qPose.head);
    qPose.muzzle = rot(qPose.muzzle);
    qPose.earL = rot(qPose.earL);
    qPose.earR = rot(qPose.earR);
    qPose.tailBase = rot(qPose.tailBase);
    qPose.tailMid = rot(qPose.tailMid);
    qPose.tailTip = rot(qPose.tailTip);
    qPose.manePoints = qPose.manePoints.map(rot);
    for (const leg of [qPose.frontLeft, qPose.frontRight, qPose.backLeft, qPose.backRight]) {
      leg.hip = rot(leg.hip);
      leg.knee = rot(leg.knee);
      leg.ankle = rot(leg.ankle);
      leg.hoof = rot(leg.hoof);
    }
  }

  return qPose;
}

function blendQuadrupedLeg(a: QuadrupedLegPose, b: QuadrupedLegPose, t: number): QuadrupedLegPose {
  return {
    hip: lerpVec2(a.hip, b.hip, t),
    knee: lerpVec2(a.knee, b.knee, t),
    ankle: lerpVec2(a.ankle, b.ankle, t),
    hoof: lerpVec2(a.hoof, b.hoof, t),
  };
}

export function blendQuadrupedPoses(a: QuadrupedPose, b: QuadrupedPose, t: number): QuadrupedPose {
  const clampedT = Math.max(0, Math.min(1, t));
  const maneLen = Math.min(a.manePoints.length, b.manePoints.length);
  const manePoints: Vec2[] = [];
  for (let i = 0; i < maneLen; i++) {
    manePoints.push(lerpVec2(a.manePoints[i], b.manePoints[i], clampedT));
  }
  return {
    hip: lerpVec2(a.hip, b.hip, clampedT),
    spine: lerpVec2(a.spine, b.spine, clampedT),
    chest: lerpVec2(a.chest, b.chest, clampedT),
    neckBase: lerpVec2(a.neckBase, b.neckBase, clampedT),
    head: lerpVec2(a.head, b.head, clampedT),
    muzzle: lerpVec2(a.muzzle, b.muzzle, clampedT),
    earL: lerpVec2(a.earL, b.earL, clampedT),
    earR: lerpVec2(a.earR, b.earR, clampedT),
    frontLeft: blendQuadrupedLeg(a.frontLeft, b.frontLeft, clampedT),
    frontRight: blendQuadrupedLeg(a.frontRight, b.frontRight, clampedT),
    backLeft: blendQuadrupedLeg(a.backLeft, b.backLeft, clampedT),
    backRight: blendQuadrupedLeg(a.backRight, b.backRight, clampedT),
    tailBase: lerpVec2(a.tailBase, b.tailBase, clampedT),
    tailMid: lerpVec2(a.tailMid, b.tailMid, clampedT),
    tailTip: lerpVec2(a.tailTip, b.tailTip, clampedT),
    manePoints: manePoints.length > 0 ? manePoints : b.manePoints,
    facing: b.facing,
    eyeMood: b.eyeMood,
  };
}

/**
 * Exponentially-damped quadruped skeletal smoother so Horse & Devolved fighters
 * glide cleanly across gallop/rear/turn/strain/kick transitions without popping.
 */
export function smoothQuadrupedPose(
  prev: QuadrupedPose | null,
  target: QuadrupedPose,
  dt: number,
  responsiveness = 22
): QuadrupedPose {
  if (!prev) return target;
  const spineJump = Math.hypot(target.spine.x - prev.spine.x, target.spine.y - prev.spine.y);
  if (spineJump > 135) {
    return target;
  }
  const safeDt = Math.max(0.001, Math.min(dt, 0.05));
  // Slightly faster pivot when turning rump toward opponent so rear-turn feels snappy yet fluid
  const rate = prev.facing !== target.facing ? responsiveness * 1.15 : responsiveness;
  const alpha = 1 - Math.exp(-rate * safeDt);
  return blendQuadrupedPoses(prev, target, alpha);
}
