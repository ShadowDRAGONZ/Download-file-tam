import { ARENA, type FighterSlot, type FighterState } from './types';

export type PhysicistSkillKind =
  | 'none'
  | 'base_s1'
  | 'base_s2'
  | 'ult_s1'
  | 'ult_s2'
  | 'awakening'
  | 'ult_chain_12';

export type PhysicistPhase =
  | 'none'
  | 'whiff_recover'
  | 'block_recover'
  | 's1_snap'
  | 's1_pull'
  | 's1_charge'
  | 's1_punch'
  | 's1_recover'
  | 's2_aim'
  | 's2_dash'
  | 's2_hold'
  | 's2_detonate'
  | 's2_recover'
  | 'u1_probe'
  | 'u1_bh_form'
  | 'u1_lift_accrete'
  | 'u1_reentry'
  | 'u1_detonate'
  | 'u1_recover'
  | 'u2_probe'
  | 'u2_pull_half'
  | 'u2_snap_charge'
  | 'u2_dash'
  | 'u2_shatter'
  | 'u2_detonate'
  | 'u2_recover'
  | 'u12_pull_sphere'
  | 'u12_fusion'
  | 'u12_countdown'
  | 'u12_shatter'
  | 'u12_crush'
  | 'u12_hawking'
  | 'u12_recover';

export interface PhysicistCameraOverride {
  x: number;
  y: number;
  zoom: number;
  rate?: number;
}

export interface PhysicistFormulaMote {
  text: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  scale: number;
  warp: number;
  life: number;
  maxLife: number;
}

export interface PhysicistDebrisChunk {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
}

export interface PhysicistSceneState {
  activeSkill: PhysicistSkillKind;
  phase: PhysicistPhase;
  phaseElapsed: number;
  ownerSlot: FighterSlot | null;
  castId: number;
  hitSet: Set<string>;
  elapsed: number;
  duration: number;
  whiffed: boolean;
  blocked: boolean;
  hitLanded: boolean;
  branchWindowOpen: boolean;
  timeScaleOverride: number;
  cameraOverride: PhysicistCameraOverride | null;
  chromaticKick: number;
  flashCountWindow: number;
  flashWindowStart: number;
  countdownNumber: 0 | 1 | 2;
  sphereVy: number;
  // Crisp finger-snap star spark anchored to handR
  snapSpark: {
    active: boolean;
    x: number;
    y: number;
    life: number;
    maxLife: number;
  };
  // Wide gravity pull intake lines (Base S1 & Ult S2)
  gravityPull: {
    active: boolean;
    originX: number;
    originY: number;
    targetX: number;
    targetY: number;
    strength: number;
  };
  // Vector lance probe beam (Ult S1)
  lanceBeam: {
    active: boolean;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    alpha: number;
  };
  // Awakening Apple
  apple: {
    active: boolean;
    x: number;
    y: number;
    vy: number;
    impacted: boolean;
    warpStrength: number;
  };
  // Base S2 Vector Rail
  vectorRail: {
    active: boolean;
    x1: number;
    x2: number;
    y: number;
    facing: 1 | -1;
    alpha: number;
  };
  // Ult S1 / Ult 1+2 Mini & True Black Hole
  blackHole: {
    active: boolean;
    x: number;
    y: number;
    radius: number;
    intensity: number;
    trueMode: boolean;
    collapsing: boolean;
    vanishPop: number;
  };
  // Ult S1 / Ult 1+2 Planetary Sphere
  sphere: {
    active: boolean;
    x: number;
    y: number;
    radius: number;
    burning: boolean;
    fractured: boolean;
    crackProgress: number;
    shellShattered: boolean;
  };
  // Ult S2 Spatial Fracture Pocket
  shatterPocket: {
    active: boolean;
    x: number;
    y: number;
    crackProgress: number;
    exploded: boolean;
  };
  // Pooled bounded VFX arrays
  formulas: PhysicistFormulaMote[];
  debris: PhysicistDebrisChunk[];
}

export const PHYSICIST_TUNING = {
  // Safety maximum durations (reactive phases finish early as soon as spatial conditions complete)
  BASE_S1_DURATION: 8.0,
  BASE_S1_COOLDOWN: 10.5,
  BASE_S1_PULL_RANGE: 580,
  BASE_S2_HIT_DURATION: 8.0,
  BASE_S2_WHIFF_DURATION: 1.1,
  BASE_S2_BLOCK_DURATION: 1.0,
  BASE_S2_COOLDOWN: 10.5,
  BASE_S2_RAIL_MAX_HEIGHT: 88, // Strictly <= 88px off floor so double-jump (>= 115px) clears cleanly!
  AWAKENING_CUTSCENE_DURATION: 15.0,
  ULT_S1_HIT_DURATION: 15.0,
  ULT_S1_WHIFF_DURATION: 1.1,
  ULT_S1_COOLDOWN: 14.0,
  ULT_S1_PROBE_RANGE: 460,
  ULT_S1_BRANCH_START: 2.0,
  ULT_S1_BRANCH_END: 9.0,
  ULT_S2_HIT_DURATION: 15.0,
  ULT_S2_WHIFF_DURATION: 1.1,
  ULT_S2_COOLDOWN: 14.0,
  ULT_S2_PROBE_RANGE: 500,
  ULT_CHAIN_12_DURATION: 22.0,

  // Benchmarked Damage Parity (vs 1500 Player HP / 1800 Dummy HP, matching Azure/Horse/RealMan/Crimson)
  BASE_M1_DAMAGES: [18, 22, 26, 46] as const,
  AWAKENED_M1_DAMAGES: [22, 26, 30, 56] as const,
  BASE_S1_PULL_DMG: 14,
  BASE_S1_PUNCH_DMG: 72,
  BASE_S2_CONTACT_DMG: 20,
  BASE_S2_DETONATE_DMG: 68,
  ULT_S1_LIFT_DMG: 24,
  ULT_S1_METEOR_DMG: 148,
  ULT_S2_DASH_DMG: 26,
  ULT_S2_SHATTER_DMG: 142,
  ULT_12_SHATTER_DMG: 48,
  ULT_12_CRUSH_TICK_DMG: 26,
  ULT_12_FINAL_POP_DMG: 116,

  MAX_FORMULAS: 18,
  MAX_DEBRIS: 32,
  MAX_FLASHES_PER_SEC: 3,
} as const;

export function createPhysicistSceneState(): PhysicistSceneState {
  return {
    activeSkill: 'none',
    phase: 'none',
    phaseElapsed: 0,
    ownerSlot: null,
    castId: 0,
    hitSet: new Set<string>(),
    elapsed: 0,
    duration: 0,
    whiffed: false,
    blocked: false,
    hitLanded: false,
    branchWindowOpen: false,
    timeScaleOverride: 1.0,
    cameraOverride: null,
    chromaticKick: 0,
    flashCountWindow: 0,
    flashWindowStart: -10,
    countdownNumber: 0,
    sphereVy: 0,
    snapSpark: { active: false, x: 0, y: 0, life: 0, maxLife: 0.45 },
    gravityPull: { active: false, originX: 0, originY: 0, targetX: 0, targetY: 0, strength: 0 },
    lanceBeam: { active: false, x1: 0, y1: 0, x2: 0, y2: 0, alpha: 0 },
    apple: { active: false, x: 960, y: 120, vy: 0, impacted: false, warpStrength: 0 },
    vectorRail: { active: false, x1: 0, x2: 0, y: ARENA.FLOOR_Y - 52, facing: 1, alpha: 0 },
    blackHole: {
      active: false,
      x: 960,
      y: ARENA.FLOOR_Y - 310,
      radius: 0,
      intensity: 0,
      trueMode: false,
      collapsing: false,
      vanishPop: 0,
    },
    sphere: {
      active: false,
      x: 960,
      y: ARENA.FLOOR_Y - 310,
      radius: 0,
      burning: false,
      fractured: false,
      crackProgress: 0,
      shellShattered: false,
    },
    shatterPocket: {
      active: false,
      x: 960,
      y: ARENA.FLOOR_Y - 76,
      crackProgress: 0,
      exploded: false,
    },
    formulas: [],
    debris: [],
  };
}

export function setPhysicistPhase(
  scene: PhysicistSceneState,
  fighter: FighterState,
  nextPhase: PhysicistPhase
): void {
  scene.phase = nextPhase;
  scene.phaseElapsed = 0;
  fighter.physicistPhase = nextPhase;
  fighter.physicistPhaseTime = 0;
}

export function triggerPhysicistSnapSpark(
  scene: PhysicistSceneState,
  x: number,
  y: number,
  maxLife = 0.48
): void {
  scene.snapSpark.active = true;
  scene.snapSpark.x = x;
  scene.snapSpark.y = y;
  scene.snapSpark.life = maxLife;
  scene.snapSpark.maxLife = maxLife;
}

export function cleanupPhysicistState(
  scene: PhysicistSceneState,
  player: FighterState,
  dummy: FighterState
): void {
  scene.activeSkill = 'none';
  scene.phase = 'none';
  scene.phaseElapsed = 0;
  scene.ownerSlot = null;
  scene.hitSet.clear();
  scene.elapsed = 0;
  scene.duration = 0;
  scene.whiffed = false;
  scene.blocked = false;
  scene.hitLanded = false;
  scene.branchWindowOpen = false;
  scene.timeScaleOverride = 1.0;
  scene.cameraOverride = null;
  scene.chromaticKick = 0;
  scene.countdownNumber = 0;
  scene.sphereVy = 0;
  scene.snapSpark.active = false;
  scene.snapSpark.life = 0;
  scene.gravityPull.active = false;
  scene.lanceBeam.active = false;
  scene.apple.active = false;
  scene.apple.impacted = false;
  scene.apple.warpStrength = 0;
  scene.vectorRail.active = false;
  scene.blackHole.active = false;
  scene.blackHole.trueMode = false;
  scene.blackHole.collapsing = false;
  scene.blackHole.vanishPop = 0;
  scene.sphere.active = false;
  scene.sphere.burning = false;
  scene.sphere.fractured = false;
  scene.sphere.crackProgress = 0;
  scene.sphere.shellShattered = false;
  scene.shatterPocket.active = false;
  scene.shatterPocket.crackProgress = 0;
  scene.shatterPocket.exploded = false;
  scene.formulas.length = 0;
  scene.debris.length = 0;

  for (const f of [player, dummy]) {
    f.physicistSkillTag = 'none';
    f.physicistPhase = 'none';
    f.physicistPhaseTime = 0;
    f.physicistHitActive = false;
    f.suspendedTimer = 0;
    f.x = Math.max(ARENA.LEFT_WALL + 20, Math.min(ARENA.RIGHT_WALL - 20, f.x));
    if (f.y > ARENA.FLOOR_Y) {
      f.y = ARENA.FLOOR_Y;
      f.vy = 0;
      f.grounded = true;
    } else if (f.y < ARENA.FLOOR_Y - 2) {
      f.grounded = false;
    }
  }
}

export function spawnPhysicistFormula(
  scene: PhysicistSceneState,
  text: string,
  x: number,
  y: number,
  vx: number,
  vy: number,
  maxLife: number,
  scale = 1.0,
  warp = 0
): void {
  if (scene.formulas.length >= PHYSICIST_TUNING.MAX_FORMULAS) {
    scene.formulas.shift();
  }
  scene.formulas.push({
    text,
    x,
    y,
    vx,
    vy,
    alpha: 1,
    scale,
    warp,
    life: maxLife,
    maxLife,
  });
}

export function spawnPhysicistDebris(
  scene: PhysicistSceneState,
  x: number,
  y: number,
  vx: number,
  vy: number,
  size: number
): void {
  if (scene.debris.length >= PHYSICIST_TUNING.MAX_DEBRIS) {
    scene.debris.shift();
  }
  scene.debris.push({
    x,
    y,
    vx,
    vy,
    size,
    rot: (scene.debris.length * 1.13) % (Math.PI * 2),
    vrot: (scene.debris.length % 2 === 0 ? 1 : -1) * 4.2,
  });
}

export function physicistCanTriggerFlash(scene: PhysicistSceneState, worldTime: number): boolean {
  if (worldTime - scene.flashWindowStart >= 1.0) {
    scene.flashWindowStart = worldTime;
    scene.flashCountWindow = 0;
  }
  if (scene.flashCountWindow >= PHYSICIST_TUNING.MAX_FLASHES_PER_SEC) {
    return false;
  }
  scene.flashCountWindow += 1;
  return true;
}

export function isPhysicistActionLocked(scene: PhysicistSceneState, fighter: FighterState): boolean {
  return scene.activeSkill !== 'none' && scene.ownerSlot === fighter.slot;
}

export function canPhysicistBranchUlt12(scene: PhysicistSceneState, fighter: FighterState): boolean {
  return (
    fighter.fighterId === 'physicist' &&
    scene.activeSkill === 'ult_s1' &&
    scene.ownerSlot === fighter.slot &&
    scene.hitLanded &&
    !scene.whiffed &&
    scene.branchWindowOpen
  );
}
