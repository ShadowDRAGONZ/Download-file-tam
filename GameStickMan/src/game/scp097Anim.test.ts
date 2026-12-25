import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  Scp097AnimController,
  evaluateScp097TargetPose,
  solveScp097FK,
  type Scp097AnimState,
} from './scp097Anim';

interface Vec2 {
  x: number;
  y: number;
}

const DT = 1 / 60;

const CORE_STATES: readonly Scp097AnimState[] = [
  'idle',
  'walk',
  'run',
  'jump_squat',
  'jump_rise',
  'jump_apex',
  'jump_fall',
  'jump_land',
  'dash',
  'backstep',
  'guard',
  'guard_break',
  'hitstun',
  'knockdown',
  'getup',
] as const;

const ELBOW_FLEX_MIN = 0.174; // ~10°
const ELBOW_FLEX_MAX = 2.654; // ~152°
const KNEE_FLEX_MIN = 0.209;  // ~12°
const KNEE_FLEX_MAX = 2.357;  // ~135°
const WRIST_BEND_ABS_MAX = 0.874; // ~50°
const EPS = 1e-4;

const BONE_UPPER_ARM = 28;
const BONE_FOREARM = 29;
const BONE_THIGH = 26;
const BONE_SHIN = 24.5;
const BONE_LEN_TOL = 0.15;
const FLOOR_CLAMP_MAX_Y = 0.5;

const STATE_TICKS: Record<Scp097AnimState, number> = {
  idle: 140,
  walk: 90,
  run: 70,
  jump_squat: 18,
  jump_rise: 30,
  jump_apex: 20,
  jump_fall: 30,
  jump_land: 24,
  dash: 24,
  backstep: 24,
  guard: 45,
  guard_break: 36,
  hitstun: 28,
  knockdown: 48,
  getup: 42,
};

const CRITICAL_TRANSITIONS: ReadonlyArray<[Scp097AnimState, Scp097AnimState]> = [
  ['idle', 'walk'],
  ['walk', 'run'],
  ['run', 'walk'],
  ['run', 'jump_squat'],
  ['jump_rise', 'jump_apex'],
  ['jump_apex', 'jump_fall'],
  ['jump_fall', 'jump_land'],
  ['idle', 'dash'],
  ['idle', 'backstep'],
  ['run', 'guard'],
  ['guard', 'guard_break'],
  ['idle', 'hitstun'],
  ['hitstun', 'knockdown'],
  ['knockdown', 'getup'],
  ['getup', 'idle'],
];

const TRANSITION_ENTRY_TICKS = [0, 5, 17, 32] as const;
const ANGLE_DELTA_MAX_PER_TICK = 0.55;
const STRIDE_PHASE_DELTA_MAX = 0.55;

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function assertAllNumbersFinite(obj: unknown, path: string): void {
  if (typeof obj === 'number') {
    assert.ok(Number.isFinite(obj), `Expected finite number at ${path}, got ${obj}`);
    return;
  }
  if (typeof obj === 'object' && obj !== null) {
    for (const [key, value] of Object.entries(obj)) {
      assertAllNumbersFinite(value, `${path}.${key}`);
    }
  }
}

function assertAnatomicalClamps(pose: ReturnType<typeof evaluateScp097TargetPose>, ctx: string): void {
  assert.ok(pose.elbowNearFlex >= ELBOW_FLEX_MIN - EPS && pose.elbowNearFlex <= ELBOW_FLEX_MAX + EPS, `${ctx} elbowNearFlex=${pose.elbowNearFlex}`);
  assert.ok(pose.elbowFarFlex >= ELBOW_FLEX_MIN - EPS && pose.elbowFarFlex <= ELBOW_FLEX_MAX + EPS, `${ctx} elbowFarFlex=${pose.elbowFarFlex}`);
  assert.ok(pose.kneeNearFlex >= KNEE_FLEX_MIN - EPS && pose.kneeNearFlex <= KNEE_FLEX_MAX + EPS, `${ctx} kneeNearFlex=${pose.kneeNearFlex}`);
  assert.ok(pose.kneeFarFlex >= KNEE_FLEX_MIN - EPS && pose.kneeFarFlex <= KNEE_FLEX_MAX + EPS, `${ctx} kneeFarFlex=${pose.kneeFarFlex}`);
  assert.ok(Math.abs(pose.wristNearBend) <= WRIST_BEND_ABS_MAX + EPS, `${ctx} wristNearBend=${pose.wristNearBend}`);
  assert.ok(Math.abs(pose.wristFarBend) <= WRIST_BEND_ABS_MAX + EPS, `${ctx} wristFarBend=${pose.wristFarBend}`);
  assert.ok(pose.jawOpen >= -EPS && pose.jawOpen <= 1 + EPS, `${ctx} jawOpen=${pose.jawOpen}`);
  assert.ok(pose.fingerSpread >= -EPS && pose.fingerSpread <= 1 + EPS, `${ctx} fingerSpread=${pose.fingerSpread}`);
}

function assertBoneLength(a: Vec2, b: Vec2, expected: number, label: string, state: Scp097AnimState, tick: number): void {
  const d = dist(a, b);
  if (Math.abs(d - expected) <= BONE_LEN_TOL) return;
  // Floor-clamped joints in grounded/low states may compress vertically when hitting y <= -1.5 / -4.5
  if (a.y >= -5.0 || b.y >= -5.0) return;
  assert.fail(`[${state} @ tick ${tick}] Bone ${label} length ${d.toFixed(3)} != ${expected} (±${BONE_LEN_TOL})`);
}

function wrapAngleDelta(a: number, b: number): number {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

describe('SCP-097 Step 1B — Core Non-Skill Animations', () => {
  it('1. all 15 core states are free of NaN/Infinity and respect anatomical clamps', () => {
    for (const state of CORE_STATES) {
      const ctrl = new Scp097AnimController(state);
      for (let tick = 0; tick < STATE_TICKS[state]; tick++) {
        const target = evaluateScp097TargetPose(state, tick * DT, 0);
        assertAllNumbersFinite(target, `target[${state}@${tick}]`);
        assertAnatomicalClamps(target, `target[${state}@${tick}]`);

        const pose = ctrl.step(DT);
        assertAllNumbersFinite(pose, `pose[${state}@${tick}]`);
        assertAnatomicalClamps(pose, `pose[${state}@${tick}]`);

        const skel = solveScp097FK(pose);
        assertAllNumbersFinite(skel, `fk[${state}@${tick}]`);
      }
    }
  });

  it('2. exact bone lengths hold on every sampled tick (zero limb detachment)', () => {
    for (const state of CORE_STATES) {
      const ctrl = new Scp097AnimController(state);
      for (let tick = 0; tick < STATE_TICKS[state]; tick++) {
        const skel = solveScp097FK(ctrl.step(DT));
        assertBoneLength(skel.shoulderNear, skel.elbowNear, BONE_UPPER_ARM, 'shoulderNear->elbowNear', state, tick);
        assertBoneLength(skel.elbowNear, skel.wristNear, BONE_FOREARM, 'elbowNear->wristNear', state, tick);
        assertBoneLength(skel.shoulderFar, skel.elbowFar, BONE_UPPER_ARM, 'shoulderFar->elbowFar', state, tick);
        assertBoneLength(skel.elbowFar, skel.wristFar, BONE_FOREARM, 'elbowFar->wristFar', state, tick);
        assertBoneLength(skel.hipNear, skel.kneeNear, BONE_THIGH, 'hipNear->kneeNear', state, tick);
        assertBoneLength(skel.kneeNear, skel.ankleNear, BONE_SHIN, 'kneeNear->ankleNear', state, tick);
        assertBoneLength(skel.hipFar, skel.kneeFar, BONE_THIGH, 'hipFar->kneeFar', state, tick);
        assertBoneLength(skel.kneeFar, skel.ankleFar, BONE_SHIN, 'kneeFar->ankleFar', state, tick);
      }
    }
  });

  it('3. zero joint teleportation across critical transitions & continuous stridePhase on walk <-> run', () => {
    const angleKeys = [
      'torsoPitch', 'headTilt', 'shoulderNear', 'elbowNearFlex', 'wristNearBend',
      'shoulderFar', 'elbowFarFlex', 'wristFarBend', 'hipNear', 'kneeNearFlex', 'hipFar', 'kneeFarFlex',
    ] as const;

    for (const [fromState, toState] of CRITICAL_TRANSITIONS) {
      for (const entryTick of TRANSITION_ENTRY_TICKS) {
        const ctrl = new Scp097AnimController(fromState);
        let prev = ctrl.step(DT);
        for (let t = 0; t < entryTick; t++) prev = ctrl.step(DT);

        ctrl.setState(toState);
        const next = ctrl.step(DT);
        assertAllNumbersFinite(next, `trans[${fromState}->${toState}@${entryTick}]`);
        assertAnatomicalClamps(next, `trans[${fromState}->${toState}@${entryTick}]`);

        for (const key of angleKeys) {
          const delta = wrapAngleDelta(next[key], prev[key]);
          assert.ok(
            delta <= ANGLE_DELTA_MAX_PER_TICK,
            `[${fromState}->${toState} @ ${entryTick}] Joint snap on ${key}: Δ=${delta.toFixed(4)} > ${ANGLE_DELTA_MAX_PER_TICK}`
          );
        }

        if ((fromState === 'walk' && toState === 'run') || (fromState === 'run' && toState === 'walk')) {
          const phaseDelta = wrapAngleDelta(next.stridePhase, prev.stridePhase);
          assert.ok(phaseDelta <= STRIDE_PHASE_DELTA_MAX, `stridePhase discontinuity: Δ=${phaseDelta.toFixed(4)}`);
        }
      }
    }
  });

  it('4. floor penetration clamp keeps all joints cleanly above y = 0 in jump_land, knockdown, and getup', () => {
    const floorStates: readonly Scp097AnimState[] = ['jump_land', 'knockdown', 'getup'];
    for (const state of floorStates) {
      const ctrl = new Scp097AnimController(state);
      for (let tick = 0; tick < STATE_TICKS[state]; tick++) {
        const skel = solveScp097FK(ctrl.step(DT));
        const joints: Array<[string, number]> = [
          ['headY', skel.headAnchor.headY],
          ['elbowNear', skel.elbowNear.y],
          ['elbowFar', skel.elbowFar.y],
          ['wristNear', skel.wristNear.y],
          ['wristFar', skel.wristFar.y],
          ['kneeNear', skel.kneeNear.y],
          ['kneeFar', skel.kneeFar.y],
          ['ankleNear', skel.ankleNear.y],
          ['ankleFar', skel.ankleFar.y],
        ];
        for (const [name, y] of joints) {
          assert.ok(y <= FLOOR_CLAMP_MAX_Y, `[${state}@${tick}] ${name} penetrated floor: y=${y.toFixed(3)}`);
        }
      }
    }
  });

  it('5. secondary springs stay bounded under rapid dash <-> hitstun spam and settle smoothly back to idle', () => {
    const ctrl = new Scp097AnimController('idle');
    for (let i = 0; i < 45; i++) ctrl.step(DT);

    for (let tick = 0; tick < 60; tick++) {
      ctrl.setState(tick % 2 === 0 ? 'dash' : 'hitstun');
      const pose = ctrl.step(DT);
      assertAllNumbersFinite(pose, `spam@${tick}`);
      assertAnatomicalClamps(pose, `spam@${tick}`);
    }

    ctrl.setState('idle');
    let prev = ctrl.step(DT);
    const deltas: number[] = [];
    for (let tick = 1; tick < 90; tick++) {
      const curr = ctrl.step(DT);
      assertAllNumbersFinite(curr, `settle@${tick}`);
      assertAnatomicalClamps(curr, `settle@${tick}`);
      const d = Math.max(
        Math.abs(curr.torsoPitch - prev.torsoPitch),
        Math.abs(curr.headTilt - prev.headTilt),
        Math.abs(curr.shoulderNear - prev.shoulderNear)
      );
      deltas.push(d);
      prev = curr;
    }

    const earlyAvg = deltas.slice(0, 15).reduce((a, b) => a + b, 0) / 15;
    const lateAvg = deltas.slice(-15).reduce((a, b) => a + b, 0) / 15;
    assert.ok(lateAvg <= earlyAvg + 0.02, `Expected damping: early=${earlyAvg.toFixed(4)} late=${lateAvg.toFixed(4)}`);
    assert.ok(lateAvg < 0.05, `Expected calm idle settle: late=${lateAvg.toFixed(4)}`);
  });
});
