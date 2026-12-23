import { isMandatoryOtaUpdate } from './otaUpdater';
import { ProceduralAudio, linearSliderToDb, sliderToGainDb } from './audio';
import { encodeInputBits, decodeInputBits, sanitizeRoomCode } from './netPvp';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SmartBotBrain } from './botAi';
import { computeQuadrupedPose, computeSkeletonPose, smoothQuadrupedPose } from './rig';
import { createEmptyInput, DojoSimulation } from './simulation';
import { ARENA, COMBAT_TUNING, FIGHTER_LIST, getTrainingSkillOptions } from './types';

function stepFrames(
  sim: DojoSimulation,
  frames: number,
  override?: Partial<ReturnType<typeof createEmptyInput>>
): void {
  for (let i = 0; i < frames; i++) {
    const inp = createEmptyInput();
    if (override) {
      Object.assign(inp, override);
      if (i > 0) {
        inp.jumpJustPressed = false;
        inp.attackJustPressed = false;
        inp.dashJustPressed = false;
        inp.blockJustPressed = false;
        inp.skill1JustPressed = false;
        inp.skill2JustPressed = false;
        inp.subSkillJustPressed = false;
        inp.ultimateJustPressed = false;
      }
    }
    sim.step(ARENA.FIXED_DT, inp);
  }
}

test('movement, lean, jump and double-jump obey floor and bounds in expanded 1.5x arena', () => {
  const sim = new DojoSimulation();
  sim.setPhase('playing');

  assert.equal(ARENA.WIDTH, 1920, 'arena width must be expanded 1.5x to 1920px');
  assert.equal(ARENA.LEFT_WALL, 88);
  assert.equal(ARENA.RIGHT_WALL, 1832);

  const startX = sim.player.x;
  stepFrames(sim, 20, { moveX: 1 });
  assert.ok(sim.player.x > startX + 80, 'player should move right');
  assert.ok(sim.player.leanAngle > 0.05, 'torso should lean into rightward velocity');

  stepFrames(sim, 6, { jumpHeld: true, jumpJustPressed: true });
  assert.equal(sim.player.grounded, false);
  assert.ok(sim.player.y < ARENA.FLOOR_Y - 30);

  stepFrames(sim, 6, { jumpHeld: true, jumpJustPressed: true });
  assert.equal(sim.player.isDoubleJumping, true);
  assert.ok(Math.abs(sim.player.airFlipAngle) > 0.2, 'double jump should trigger aerial flip');

  stepFrames(sim, 90);
  assert.equal(sim.player.grounded, true);
  assert.equal(sim.player.y, ARENA.FLOOR_Y);
});

test('3-hit katana combo respects M1 inter-hit recovery, emits blood/smear VFX, and deals Phase 5 rebalanced damage', () => {
  const sim = new DojoSimulation();
  sim.setPhase('playing');
  assert.equal(sim.player.maxHp, COMBAT_TUNING.PLAYER_MAX_HP, 'Player base HP should be 1500');
  assert.equal(sim.dummy.maxHp, COMBAT_TUNING.DUMMY_MAX_HP, 'Training Dummy base HP should be 1800');

  sim.player.x = sim.dummy.x - 85;
  const initialDummyHp = sim.dummy.hp;

  // Hit 1: no slow-mo, emits blood & smear wedges
  stepFrames(sim, 1, { attackJustPressed: true });
  assert.equal(sim.player.action, 'attack1');
  stepFrames(sim, 12);
  assert.equal(sim.comboCount, 1);
  assert.equal(sim.slowMoTimer, 0, 'light hit 1 should not trigger slow-mo');
  assert.ok(
    sim.bloodDroplets.some((b) => b.active) || sim.bloodStains.some((s) => s.active),
    'unblocked hit should emit blood droplets and stains'
  );
  assert.ok(sim.bloodMist.some((m) => m.active), 'hit should emit crimson mist');

  // Finish Hit 1 swing + 175ms inter-hit recovery before Hit 2 fires
  stepFrames(sim, 18);
  stepFrames(sim, 1, { attackJustPressed: true });
  assert.equal(sim.player.action, 'attack2');
  stepFrames(sim, 14);
  assert.equal(sim.comboCount, 2);

  // Finish Hit 2 swing + 175ms inter-hit recovery before Hit 3 finisher fires
  stepFrames(sim, 18);
  const zoomBeforeFinisher = sim.cameraZoom;
  stepFrames(sim, 1, { attackJustPressed: true });
  assert.equal(sim.player.action, 'attack3');
  stepFrames(sim, 16);
  assert.equal(sim.comboCount, 3);
  assert.ok(sim.slowMoTimer > 0, '3rd-hit combo finisher must trigger 0.2x slow-mo');
  assert.ok(sim.timeScale <= 0.35, 'timeScale should drop near 0.2x during finisher');
  assert.ok(sim.cameraZoom > zoomBeforeFinisher, 'camera should zoom in during combo clash');
  assert.ok(sim.stoneCracks.some((c) => c.active), 'finisher should crack the stone floor');
  assert.ok(sim.moltenScars.some((m) => m.active), 'finisher should leave persistent molten scar');
  assert.ok(sim.rockDebris.some((r) => r.active), 'finisher should eject rock debris chunks');

  stepFrames(sim, 30);
  assert.ok(sim.bloodStains.some((s) => s.active), 'gravity blood droplets should splatter into stains');

  const expectedDamage =
    COMBAT_TUNING.ATTACK_DAMAGES[0] +
    COMBAT_TUNING.ATTACK_DAMAGES[1] +
    COMBAT_TUNING.ATTACK_DAMAGES[2];
  assert.equal(initialDummyHp - sim.dummy.hp, expectedDamage);
  assert.ok(expectedDamage <= 90, `rebalanced 3-hit M1 total (${expectedDamage}) must be tactical (~45% lower)`);
});

test('M1 inter-hit recovery (160-190ms) blocks instant spam, and finisher recovery (360ms) is dash-cancelable', () => {
  const sim = new DojoSimulation();
  sim.setPhase('playing');
  sim.player.x = sim.dummy.x - 90;

  // Start Hit 1 and wait until swing + hitstop ends -> enters inter-hit recovery (175ms)
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 21);
  assert.equal(sim.player.action, 'idle');
  assert.ok(sim.player.recoveryTimer > 0.04, 'inter-hit recovery window should be active after M1 swing');

  // Immediate spam during inter-hit recovery should NOT start attack2 right away
  stepFrames(sim, 1, { attackJustPressed: true });
  assert.equal(sim.player.action, 'idle', 'spamming M1 during inter-hit recovery must wait for cadence');

  // Wait out recovery -> buffered attack2 executes cleanly
  stepFrames(sim, 12);
  assert.equal(sim.player.action, 'attack2', 'buffered Hit 2 should fire once recovery finishes');

  // Advance to Hit 3 finisher and let finisher finish into 360ms finisher recovery
  stepFrames(sim, 32);
  stepFrames(sim, 1, { attackJustPressed: true });
  assert.equal(sim.player.action, 'attack3');
  stepFrames(sim, 48);
  assert.equal(sim.player.action, 'idle');
  assert.equal(sim.player.finisherRecoveryActive, true, 'finisher must impose finisher recovery lock');
  assert.ok(
    sim.player.recoveryTimer > 0.15 && sim.player.recoveryTimer <= COMBAT_TUNING.M1_FINISHER_RECOVERY,
    'finisher recovery should be 360ms'
  );

  // Attacking during finisher recovery is blocked, but Dash cancels it immediately!
  stepFrames(sim, 1, { attackJustPressed: true });
  assert.equal(sim.player.action, 'idle', 'M1 cannot cancel finisher recovery');

  stepFrames(sim, 1, { dashJustPressed: true });
  assert.equal(sim.player.action, 'dash', 'Dash must cancel finisher recovery immediately');
  assert.equal(sim.player.finisherRecoveryActive, false);
  assert.equal(sim.player.recoveryTimer, 0);
});

test('Skill 1 (Iaido Blink Slash) and Skill 2 (Rising Crescent) execute cleanly with rebalanced damage', () => {
  const sim = new DojoSimulation();
  sim.setPhase('playing');
  sim.player.x = sim.dummy.x - 140;
  const dummyX = sim.dummy.x;
  const hpBefore = sim.dummy.hp;

  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.equal(sim.player.action, 'skill1');
  stepFrames(sim, 15);

  assert.ok(sim.player.x > dummyX + 40, 'Iaido Blink Slash should dash past the dummy');
  assert.equal(hpBefore - sim.dummy.hp, COMBAT_TUNING.SKILL1_DAMAGE);
  assert.ok(sim.player.skill1Cooldown > 1.0, 'Skill 1 must enter cooldown');
  assert.ok(sim.smears.some((s) => s.active), 'Iaido Blink Slash should emit a motion smear wedge');
  assert.ok(sim.moltenScars.some((m) => m.active), 'Iaido Blink Slash should burn molten slash scars');
  assert.ok(sim.crackleBolts.some((c) => c.active), 'Iaido Blink Slash should emit residual crackle bolts');

  // Skill 2: Rising Crescent
  sim.resetAndRefill(true);
  sim.player.x = sim.dummy.x - 90;
  const hpBeforeS2 = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.action, 'skill2');
  stepFrames(sim, 10);
  assert.equal(hpBeforeS2 - sim.dummy.hp, COMBAT_TUNING.SKILL2_DAMAGE);
  assert.ok(sim.slowMoTimer > 0, 'Rising Crescent hit should trigger snappy slow-mo');
  assert.ok(sim.stoneCracks.some((c) => c.active), 'Rising Crescent should crack floor on takeoff');
  stepFrames(sim, 12);
  assert.equal(sim.dummy.grounded, false, 'dummy should be launched airborne');
});

test('Training Dummy Auto-Block suppresses blood spray, reduces damage, prevents launch, and self-heals', () => {
  const sim = new DojoSimulation();
  sim.setPhase('playing');
  sim.toggleDummyMode();
  assert.equal(sim.dummyMode, 'auto-block');

  sim.player.x = sim.dummy.x - 85;
  const hpBefore = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  stepFrames(sim, 14);

  const damageTaken = hpBefore - sim.dummy.hp;
  assert.ok(damageTaken > 0 && damageTaken < COMBAT_TUNING.SKILL2_DAMAGE * 0.3);
  assert.equal(sim.dummy.grounded, true, 'Auto-Block should prevent upward launch');
  assert.equal(
    sim.bloodDroplets.some((b) => b.active),
    false,
    'Auto-Block should suppress blood spray on blocked attacks'
  );

  const hpAfterHit = sim.dummy.hp;
  stepFrames(sim, 220);
  assert.ok(sim.dummy.hp > hpAfterHit, 'Training Dummy should self-heal after idle delay');
});

test('Void Reaper balance nerfs: directional 240px Shadow Step (5.6s CD) and nerfed escapable Soul Pull (7.6s CD, 55px radius, 195 force)', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('void', true);
  sim.setPhase('playing');

  // Old 170px light reach should MISS after ~20% reach nerf (new reach = 146)
  sim.player.x = sim.dummy.x - 170;
  const hpAtOldRange = sim.dummy.hp;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 18);
  assert.equal(sim.dummy.hp, hpAtOldRange, 'Void Reaper nerfed light reach (146) must miss at old 170px distance');

  // Skill 1: Reworked directional Shadow Step (240px fixed forward dash, 180ms smoke telegraph, 5.6s CD)
  sim.resetAndRefill(true);
  sim.player.x = sim.dummy.x - 260;
  const startX = sim.player.x;
  const hpBeforeStep = sim.dummy.hp;
  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.ok(sim.player.skill1Cooldown >= 5.5, 'Shadow Step cooldown must be 5.6s (+2.5s nerf)');
  assert.ok(sim.player.invulnTimer <= COMBAT_TUNING.VOID_SKILL1_INVULN + 0.01, 'Shadow Step i-frames must be brief');
  // At 120ms (< 180ms telegraph), Void must NOT have appeared at destination yet
  stepFrames(sim, 7);
  assert.equal(sim.player.x, startX, 'Void must remain in 180ms dark-smoke telegraph before appearing');
  assert.equal(sim.dummy.hp, hpBeforeStep, 'Shadow Step must not deal damage during 180ms telegraph');
  // Complete 180ms telegraph -> dashes exactly 240px forward and slashes in front
  stepFrames(sim, 7);
  assert.ok(
    Math.abs(sim.player.x - (startX + COMBAT_TUNING.VOID_SKILL1_DASH_DIST)) < 25,
    `Shadow Step must dash fixed 240px forward, landed at dx=${(sim.player.x - startX).toFixed(1)}`
  );
  assert.equal(hpBeforeStep - sim.dummy.hp, COMBAT_TUNING.VOID_SKILL1_DAMAGE, 'Shadow Step deals 43 dmg when opponent stays in path');
  assert.equal(sim.player.invulnTimer, 0, 'Shadow Step invulnerability must end upon reappearing');

  // Skill 2: Reworked Soul Pull (7.6s CD, 55px radius, 195 pull force, minor slow & zero hard stun)
  sim.resetAndRefill(true);
  sim.player.x = sim.dummy.x - 185;
  const hpBeforePull = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.ok(sim.player.skill2Cooldown >= 7.5, 'Soul Pull cooldown must be 7.6s (+3.0s nerf)');
  stepFrames(sim, 10);
  const activeVortex = sim.vortexes.find((v) => v.active);
  assert.ok(activeVortex, 'Soul Pull must spawn a dark vortex');
  assert.equal(activeVortex.maxRadius, COMBAT_TUNING.VOID_PULL_RADIUS, 'Soul Pull radius must be reduced 35% to 55');
  assert.equal(activeVortex.pullStrength, COMBAT_TUNING.VOID_PULL_STRENGTH, 'Soul Pull force must be reduced 50% to 195');
  stepFrames(sim, 36);
  assert.ok(sim.dummy.hp < hpBeforePull, 'Soul Pull vortex ticks light damage inside narrowed radius');
  assert.equal(sim.dummy.hitstunTimer, 0, 'Base Soul Pull ticks must NEVER inflict hard hitstun');
  assert.ok(sim.dummy.slowTimer > 0, 'Base Soul Pull ticks must apply minor slow only');
});

test('Dedicated Player Block reduces damage to ~20% and Timed Parry negates damage, gains energy, and staggers attacker', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('bot');
  sim.setBotFighterChoice('crimson');
  sim.setPhase('playing');
  sim.player.x = 820;
  sim.dummy.x = 900;
  sim.player.facing = 1;
  sim.dummy.facing = -1;

  // 1. Hold Block past the 155ms parry window -> standard block (20% damage)
  stepFrames(sim, 14, { blockHeld: true, blockJustPressed: true });
  assert.equal(sim.player.action, 'block');
  assert.equal(sim.player.parryWindowTimer, 0, 'parry window should expire after 155ms hold');

  sim.player.x = 820;
  sim.dummy.x = 900;
  sim.player.facing = 1;
  sim.dummy.facing = -1;
  sim.player.hp = sim.player.maxHp;
  const hpBeforeBlock = sim.player.hp;
  sim.dummy.action = 'attack1';
  sim.dummy.actionTime = COMBAT_TUNING.ATTACK_DURATIONS[0] * 0.35;
  sim.dummy.actionDuration = COMBAT_TUNING.ATTACK_DURATIONS[0];
  sim.dummy.hitApplied = false;
  sim.dummy.strikeLungeApplied = false;
  stepFrames(sim, 4, { blockHeld: true });
  const blockedDmg = hpBeforeBlock - sim.player.hp;
  assert.ok(blockedDmg > 0 && blockedDmg <= 6, `holding block should mitigate ~20% of 20 dmg, got ${blockedDmg}`);

  // 2. Tap Block right as attack lands -> Timed Parry!
  sim.rematch();
  sim.player.x = 820;
  sim.dummy.x = 900;
  sim.player.facing = 1;
  sim.dummy.facing = -1;
  const hpBeforeParry = sim.player.hp;
  const energyBeforeParry = sim.player.energy;

  sim.dummy.action = 'attack1';
  sim.dummy.actionTime = COMBAT_TUNING.ATTACK_DURATIONS[0] * 0.35;
  sim.dummy.actionDuration = COMBAT_TUNING.ATTACK_DURATIONS[0];
  sim.dummy.hitApplied = false;
  sim.dummy.strikeLungeApplied = false;
  stepFrames(sim, 4, { blockHeld: true, blockJustPressed: true });

  assert.equal(sim.player.hp, hpBeforeParry, 'Timed Parry must negate 100% of incoming damage');
  assert.ok(
    sim.player.energy >= energyBeforeParry + COMBAT_TUNING.PARRY_ENERGY_GAIN,
    `Timed Parry must reward ${COMBAT_TUNING.PARRY_ENERGY_GAIN} energy, got ${sim.player.energy - energyBeforeParry}`
  );
  assert.equal(sim.playerParries, 1, 'Timed Parry counter must increment');
  assert.ok(sim.dummy.staggerTimer > 0.2, 'Timed Parry must stagger the attacking opponent');
});

test('1v1 Smart Bot Battle keeps Random Bot distinct, triggers lethal KO slow-mo, and supports instant Rematch', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setBotFighterChoice('random');
  sim.setBotDifficulty('aggressive');
  sim.setGameMode('bot');
  sim.setPhase('playing');

  assert.equal(sim.dummy.isDummy, false, 'opponent must be a full combatant in 1v1 Bot mode');
  assert.equal(sim.dummy.maxHp, COMBAT_TUNING.BOT_MAX_HP, 'Bot HP must be 1500');
  assert.notEqual(sim.opponentFighterId, sim.fighterId, 'Random Bot picks a distinct fighter by default');

  const botStartX = sim.dummy.x;
  stepFrames(sim, 150);
  assert.ok(
    Math.abs(sim.dummy.x - botStartX) > 40 || sim.player.hp < sim.player.maxHp,
    'Smart Bot should actively close space and attack in 1v1 mode'
  );

  sim.rematch();
  sim.player.x = sim.dummy.x - 85;
  sim.dummy.hp = 15;
  sim.dummy.staggerTimer = 0.45;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 16);

  assert.equal(sim.dummy.hp, 0, 'lethal hit should reduce Bot HP to 0');
  assert.equal(sim.winner, 'player', 'player should be marked winner');
  assert.ok(sim.koSlowMoTimer > 0, 'lethal blow must trigger dramatic KO slow-motion');

  stepFrames(sim, 90);
  assert.equal(sim.phase, 'ko', 'simulation must transition to ko overlay phase after KO slow-mo');
  assert.equal(sim.getHudSnapshot().winner, 'player');

  sim.rematch();
  assert.equal(sim.phase, 'playing');
  assert.equal(sim.player.hp, sim.player.maxHp);
  assert.equal(sim.dummy.hp, sim.dummy.maxHp);
  assert.equal(sim.winner, null);
});

test('Phase 5 Fix 1: Ironclad Hitstun Lock stops Aggressive Bot from countering, dashing, or blocking mid-hit', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('bot');
  sim.setBotFighterChoice('crimson');
  sim.setBotDifficulty('aggressive');
  sim.setPhase('playing');

  sim.player.x = 840;
  sim.dummy.x = 918;
  sim.player.facing = 1;
  sim.dummy.facing = -1;

  // Player is at peak extension of attack1 while Bot is mid-windup of attack1 (trying to counter-mash)
  sim.player.action = 'attack1';
  sim.player.actionTime = COMBAT_TUNING.ATTACK_DURATIONS[0] * 0.36;
  sim.player.actionDuration = COMBAT_TUNING.ATTACK_DURATIONS[0];
  sim.player.hitApplied = false;
  sim.player.strikeLungeApplied = false;

  sim.dummy.action = 'attack1';
  sim.dummy.actionTime = 0.04;
  sim.dummy.actionDuration = COMBAT_TUNING.ATTACK_DURATIONS[0];
  sim.dummy.hitApplied = false;
  sim.dummy.strikeLungeApplied = false;

  const playerHpBefore = sim.player.hp;
  stepFrames(sim, 2);

  assert.equal(sim.dummy.action, 'hurt', 'unblocked hit must immediately lock Bot into hurt/hitstun');
  assert.equal(sim.dummy.hitApplied, true, 'Bot active attack hitbox must be cancelled immediately');
  assert.ok(sim.dummy.hitstunTimer >= COMBAT_TUNING.HITSTUN_LIGHT - 0.04, 'Bot hitstunTimer must be active');
  assert.equal(sim.player.hp, playerHpBefore, 'Bot must NEVER trade/counter mid-hit once hitstunned');

  // Step through active hitstun window — Bot must remain locked in hurt and never attack/dash/block!
  for (let i = 0; i < 10; i++) {
    stepFrames(sim, 1);
    if (sim.dummy.hitstunTimer > 0.01) {
      assert.equal(
        sim.dummy.action,
        'hurt',
        `Bot must remain strictly locked in hurt while hitstunTimer=${sim.dummy.hitstunTimer.toFixed(3)}`
      );
    }
  }
});

test('Phase 5 Fix 2A: Exact Balanced Ult Gauge Gains (+2 M1, +5 Finisher, +7 S1, +8 S2, +3 Damage Taken, 0 during Awakening)', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('bot');
  sim.setBotFighterChoice('crimson');
  sim.setPhase('playing');
  sim.player.x = 840;
  sim.dummy.x = 920;
  sim.player.facing = 1;
  sim.dummy.facing = -1;
  sim.player.energy = 0;
  sim.dummy.energy = 0;
  sim.dummy.staggerTimer = 3.0; // hold bot still during exact energy measurement

  // M1 Hit 1 -> +2% attacker energy, +3% defender damage-taken energy
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 14);
  assert.equal(sim.player.energy, COMBAT_TUNING.ENERGY_M1_HIT, 'M1 hit 1 must grant exactly +2% energy');
  assert.equal(sim.dummy.energy, COMBAT_TUNING.ENERGY_DAMAGE_TAKEN, 'Taking unblocked hit must grant +3% energy');

  // M1 Hit 2 -> +2%
  stepFrames(sim, 18);
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 14);
  assert.equal(sim.player.energy, 4, 'M1 hit 2 must grant +2% (total 4%)');

  // M1 Hit 3 Finisher -> +5%
  stepFrames(sim, 18);
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 18);
  assert.equal(sim.player.energy, 9, 'M1 finisher must grant +5% (total 9%)');

  // Skill 1 (Iaido Blink Slash) -> +7%
  sim.player.x = 820;
  sim.dummy.x = 940;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.vy = 0;
  sim.dummy.vx = 0;
  sim.dummy.grounded = true;
  sim.dummy.staggerTimer = 2.0;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.finisherRecoveryActive = false;
  sim.player.energy = 0;
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, 14);
  assert.equal(sim.player.energy, COMBAT_TUNING.ENERGY_SKILL1_HIT, 'Skill 1 hit must grant +7% energy');

  // Skill 2 (Rising Crescent) -> +8%
  sim.player.x = 840;
  sim.dummy.x = 920;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.vy = 0;
  sim.dummy.vx = 0;
  sim.dummy.grounded = true;
  sim.dummy.staggerTimer = 2.0;
  sim.player.action = 'idle';
  sim.player.skill2Cooldown = 0;
  sim.player.energy = 0;
  stepFrames(sim, 1, { skill2JustPressed: true });
  stepFrames(sim, 12);
  assert.equal(sim.player.energy, COMBAT_TUNING.ENERGY_SKILL2_HIT, 'Skill 2 hit must grant +8% energy');
});

test('Phase 6A: Crimson 4.5s Unskippable 3-Act Awakening Cutscene -> 10s Mode (Blood Moon, Phantom Quartet & Wall-Pin Execution)', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', true);
  sim.setPhase('playing');
  sim.player.energy = 100;
  sim.player.skill1Cooldown = 2.5;
  sim.player.skill2Cooldown = 2.5;

  // Trigger Awakening -> Unskippable 4.5s 3-Act Cutscene
  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.equal(sim.player.action, 'awaken', 'pressing Ultimate at 100% must enter 4.5s Awakening Cutscene');
  assert.ok(sim.awakeningCutsceneTimer > 4.4, `Awakening Cutscene must last 4.5s, got ${sim.awakeningCutsceneTimer}`);
  assert.equal(sim.awakeningCutsceneStage, 1, 'Cutscene must begin in Act I');
  assert.equal(sim.getHudSnapshot().awakeningCutsceneActive, true);
  assert.equal(
    sim.player.awakeningTimer,
    COMBAT_TUNING.AWAKENING_DURATION,
    '10s Awakening timer must stay paused at 10.0s during the 4.5s cutscene'
  );

  // Attempting to mash attack/dash/skill/ultimate during cutscene CANNOT skip or interrupt it!
  stepFrames(sim, 30, {
    attackJustPressed: true,
    dashJustPressed: true,
    skill1JustPressed: true,
    ultimateJustPressed: true,
  });
  assert.equal(sim.player.action, 'awaken', 'Cutscene must be 100% unskippable');
  assert.ok(sim.awakeningCutsceneTimer > 3.8, 'Combat inputs must not cut short the 4.5s cutscene');

  // Advance into Act II (1.5s-3.2s) and verify crimson_black impact flash triggers
  let sawCrimsonBlackFlash = false;
  for (let i = 0; i < 120; i++) {
    stepFrames(sim, 1);
    if (sim.impactFlashFrames > 0 && sim.impactFlashMode === 'crimson_black') {
      sawCrimsonBlackFlash = true;
    }
  }
  assert.equal(sim.awakeningCutsceneStage, 2, 'Cutscene must advance to Act II between 1.5s and 3.2s');
  assert.equal(sawCrimsonBlackFlash, true, 'Crimson Act II must flash black/red (crimson_black) impact frames');

  // Advance into Act III (3.2s-4.5s)
  stepFrames(sim, 80);
  assert.equal(sim.awakeningCutsceneStage, 3, 'Cutscene must advance to Act III after 3.2s');

  // Finish remaining cutscene (~4.5s total) -> enters full 10.0s Awakened Mode
  stepFrames(sim, 55);
  assert.equal(sim.awakeningCutsceneTimer, 0, '4.5s Awakening Cutscene must finish cleanly');
  assert.ok(sim.player.awakeningTimer > 9.5, 'Awakening Mode must run for 10.0 seconds');
  assert.equal(sim.player.skill1Cooldown, 0, 'Awakening activation must refresh Skill 1 cooldown');
  assert.equal(sim.player.skill2Cooldown, 0, 'Awakening activation must refresh Skill 2 cooldown');
  assert.ok(sim.stoneCracks.some((c) => c.active), 'Crimson Act III pressure wave must shatter arena floor');

  // Energy drains linearly with awakeningTimer
  const energyAtStart = sim.player.energy;
  stepFrames(sim, 60);
  assert.ok(
    sim.player.energy < energyAtStart - 7 && sim.player.energy > energyAtStart - 13,
    `Energy must drain linearly (~10%/s), went from ${energyAtStart.toFixed(1)} to ${sim.player.energy.toFixed(1)}`
  );

  // Awakened M1 (Asura X-Cross Blitz): teleport micro-step + flying crimson_crescent blade
  sim.player.x = sim.dummy.x - 300;
  const xBeforeM1 = sim.player.x;
  const hpBeforeM1 = sim.dummy.hp;
  let sawCrimsonCrescent = false;
  stepFrames(sim, 1, { attackJustPressed: true });
  for (let f = 0; f < 24; f++) {
    stepFrames(sim, 1);
    if (sim.projectiles.some((p) => p.active && p.kind === 'crimson_crescent')) {
      sawCrimsonCrescent = true;
    }
  }
  assert.ok(sim.player.x > xBeforeM1 + 20, 'Asura X-Cross Blitz must teleport micro-step forward');
  assert.equal(sawCrimsonCrescent, true, 'Crimson Awakened M1 must launch flying crimson_crescent blades');
  stepFrames(sim, 16);
  assert.ok(sim.dummy.hp < hpBeforeM1, 'Flying crimson crescent must travel and damage target');

  // Awakened Skill 1 (Rework Package C): Phantom Quartet Ambush (12s CD, unblockable lunge -> 4-clone aerial cutscene)
  sim.hitstopTimer = 0;
  sim.slowMoTimer = 0;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.finisherRecoveryActive = false;
  sim.player.x = 760;
  sim.dummy.x = 920;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.grounded = true;
  sim.player.facing = 1;
  const hpBeforeAmbush = sim.dummy.hp;
  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.ok(
    sim.player.skill1Cooldown >= 11.8,
    'Reworked Awakened S1 must use 12.0s cooldown'
  );
  stepFrames(sim, 210);
  assert.ok(
    hpBeforeAmbush - sim.dummy.hp >= 75,
    'Reworked Awakened S1 aerial ambush must deal full burst damage'
  );

  // Awakened Skill 2 (v2.5.0 Rework): Crimson Wall-Pin Execution (0.5s interruptible windup -> 15s CD -> 200 DMG wall-pin execution!)
  sim.hitstopTimer = 0;
  sim.slowMoTimer = 0;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.finisherRecoveryActive = false;
  sim.player.x = 780;
  sim.dummy.x = 960;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.grounded = true;
  sim.player.facing = 1;
  const hpBeforeExec = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.crimsonWallExecPhase, 'windup', 'Awakened S2 must begin 0.50s interruptible windup');
  assert.equal(sim.player.skill2Cooldown, 0, '10.0s cooldown must NOT start during the 0.50s windup');
  stepFrames(sim, 34);
  assert.ok(sim.player.skill2Cooldown >= 9.8, '10.0s cooldown must activate right after 0.50s windup completes');
  stepFrames(sim, 1020);
  assert.equal(hpBeforeExec - sim.dummy.hp, 200, `Wall-Pin Execution must deal exact 200 DMG total (got ${hpBeforeExec - sim.dummy.hp})`);
});

test('Phase 6B: Azure 4.5s Dragon Cutscene -> 10s Mode (Afterimage Rush, 15-Shot Ten-Thousand Dragon Fist, World-Breaker Stomp, ZERO slash arcs)', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('azure', true);
  sim.setPhase('playing');
  sim.player.energy = 100;

  let azureSlashArcCount = 0;
  const checkNoSlashArcs = () => {
    azureSlashArcCount += sim.slashArcs.filter((a) => a.active).length;
  };

  // Trigger 5.8s Celestial Dragon Ascension cutscene (352 frames = 5.87s)
  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.ok(sim.awakeningCutsceneTimer > 5.7);
  for (let f = 0; f < 354; f++) {
    stepFrames(sim, 1);
    checkNoSlashArcs();
  }
  assert.equal(sim.awakeningCutsceneTimer, 0, 'Azure 5.8s cutscene must complete cleanly');
  assert.ok(sim.player.awakeningTimer > 9.5);

  // Awakened M1 (Dragon Afterimage Rush): +30% speed, launches airborne, ZERO sword slash arcs
  sim.player.x = sim.dummy.x - 80;
  stepFrames(sim, 1, { attackJustPressed: true });
  const expectedFastDuration = COMBAT_TUNING.AZURE_ATTACK_DURATIONS[0] / COMBAT_TUNING.AZURE_AWAKENED_SPEED_MULT;
  assert.ok(
    Math.abs(sim.player.actionDuration - expectedFastDuration) < 0.01,
    `Azure Awakened M1 must be +30% faster (${expectedFastDuration.toFixed(3)}s), got ${sim.player.actionDuration.toFixed(3)}s`
  );
  for (let f = 0; f < 16; f++) {
    stepFrames(sim, 1);
    checkNoSlashArcs();
  }

  // Awakened Skill 1: Ten-Thousand Dragon Fist (rapid-fire barrage of 15 spectral dragon_head projectiles)
  sim.hitstopTimer = 0;
  sim.slowMoTimer = 0;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.finisherRecoveryActive = false;
  sim.player.x = 460;
  sim.dummy.x = 1000;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.grounded = true;
  sim.player.facing = 1;
  const hpBeforeBarrage = sim.dummy.hp;
  let maxDragonHeadsSeen = 0;
  let totalDragonHeadsSpawned = 0;
  const seenProjectiles = new Set<object>();

  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.equal(
    sim.player.barrageShotsLeft,
    COMBAT_TUNING.AWAKENED_AZURE_DRAGON_FIST_COUNT,
    'Ten-Thousand Dragon Fist must queue 15 spectral dragon-head shots'
  );
  for (let f = 0; f < 68; f++) {
    stepFrames(sim, 1);
    checkNoSlashArcs();
    const activeHeads = sim.projectiles.filter((p) => p.active && p.kind === 'dragon_head');
    maxDragonHeadsSeen = Math.max(maxDragonHeadsSeen, activeHeads.length);
    for (const p of activeHeads) {
      if (p.life > p.maxLife - ARENA.FIXED_DT * 1.6) {
        totalDragonHeadsSpawned += 1;
        seenProjectiles.add(p);
      }
    }
  }
  assert.ok(maxDragonHeadsSeen >= 5, `Must see multiple spectral dragon_head projectiles in flight, saw ${maxDragonHeadsSeen}`);
  assert.ok(
    totalDragonHeadsSpawned >= COMBAT_TUNING.AWAKENED_AZURE_DRAGON_FIST_COUNT - 1,
    `Must fire ~15 dragon_head shots, saw ${totalDragonHeadsSpawned}`
  );
  assert.ok(sim.dummy.hp < hpBeforeBarrage, 'Ten-Thousand Dragon Fist barrage must shred opponent at range');

  // Awakened Skill 2: Thanh Long Giang Thien Cuoc (15s cutscene, ZERO slash arcs)
  sim.hitstopTimer = 0;
  sim.slowMoTimer = 0;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.finisherRecoveryActive = false;
  sim.player.x = 460;
  sim.dummy.x = 960;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.grounded = true;
  sim.comboCount = 0;
  for (const pr of sim.projectiles) pr.active = false;
  sim.dummy.hp = sim.dummy.maxHp;
  sim.dummy.hitstunTimer = 0;
  const hpBeforeUltS2 = sim.dummy.hp;
  let minHpUltS2 = hpBeforeUltS2;
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.azureUltS2Phase, 'windup', 'Azure Ult S2 must begin in 0.5s interruptible windup');
  for (let f = 0; f < 915; f++) {
    stepFrames(sim, 1);
    checkNoSlashArcs();
    if (sim.dummy.hp < minHpUltS2) minHpUltS2 = sim.dummy.hp;
  }
  assert.ok(minHpUltS2 <= hpBeforeUltS2 - 125, `Azure Ult S2 must deal 125 DMG (delta=${hpBeforeUltS2 - minHpUltS2})`);
  assert.ok(sim.stoneCracks.some((c) => c.active), 'Azure Ult S2 must shatter the stone floor');
  assert.equal(azureSlashArcCount, 0, 'Azure Martial Artist must spawn ZERO sword slash arcs across cutscene and all Awakened moves');
});

test('Phase 6C: Void 4.5s Eclipse Cutscene (void_invert space-tear) -> 10s Mode (360° Halberd Cyclone, 3-Portal Void Rifts, Singularity Collapse) & Bot Symmetry', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('void', true);
  sim.setPhase('playing');
  sim.player.energy = 100;

  let sawVoidInvertFlash = false;
  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.ok(sim.awakeningCutsceneTimer > 4.4);
  for (let f = 0; f < 276; f++) {
    stepFrames(sim, 1);
    if (sim.impactFlashFrames > 0 && sim.impactFlashMode === 'void_invert') {
      sawVoidInvertFlash = true;
    }
  }
  assert.equal(sawVoidInvertFlash, true, 'Void Act III finger-snap must trigger inverted B&W space-tear flash (void_invert)');
  assert.equal(sim.awakeningCutsceneTimer, 0);
  assert.ok(sim.player.awakeningTimer > 9.5);

  // Awakened M1: Eclipse Halberd Cyclone — wide 360-degree reach hits even BEHIND Void and drags target inward!
  sim.player.x = 900;
  sim.dummy.x = 760; // 140px BEHIND Void while Void faces RIGHT (+1)!
  sim.player.facing = 1;
  const distBeforeCyclone = Math.abs(sim.dummy.x - sim.player.x);
  const hpBeforeCyclone = sim.dummy.hp;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 16);
  assert.ok(sim.dummy.hp < hpBeforeCyclone, '360° Eclipse Halberd Cyclone must strike enemies in BOTH directions (including behind)');
  assert.ok(
    Math.abs(sim.dummy.x - sim.player.x) < distBeforeCyclone,
    'Eclipse Halberd Cyclone must drag enemy inward toward Void'
  );

  // Awakened Skill 1: Void Rift Annihilation (tears open 3 dark spatial portals -> fires 3 converging shadow_spears)
  sim.hitstopTimer = 0;
  sim.slowMoTimer = 0;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.finisherRecoveryActive = false;
  sim.player.x = 640;
  sim.dummy.x = 980;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.grounded = true;
  sim.player.facing = 1;
  const hpBeforeRifts = sim.dummy.hp;
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, 8);
  const activeRifts = sim.voidRifts.filter((r) => r.active);
  assert.equal(
    activeRifts.length,
    COMBAT_TUNING.AWAKENED_VOID_RIFT_COUNT,
    'Void Rift Annihilation must tear open exactly 3 spatial portals around opponent'
  );
  // Advance past chargeTime so all 3 portals fire converging shadow_spear projectiles
  let maxSpearsSeen = 0;
  for (let f = 0; f < 46; f++) {
    stepFrames(sim, 1);
    const spears = sim.projectiles.filter((p) => p.active && p.kind === 'shadow_spear').length;
    maxSpearsSeen = Math.max(maxSpearsSeen, spears);
  }
  assert.equal(maxSpearsSeen, 3, 'All 3 Void Rifts must fire 3 converging shadow_spear projectiles simultaneously');
  assert.ok(sim.dummy.hp < hpBeforeRifts, 'Converging shadow_spear projectiles must pierce and damage opponent');

  // Awakened Skill 2: Singularity Collapse (black hole levitates & suspends target mid-air -> detonates with void_invert flash)
  sim.hitstopTimer = 0;
  sim.slowMoTimer = 0;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.finisherRecoveryActive = false;
  sim.player.x = 760;
  sim.dummy.x = 940;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.grounded = true;
  const hpBeforeCollapse = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  stepFrames(sim, 16);
  const blackHole = sim.vortexes.find((v) => v.active && v.isSingularity && v.suspendTarget);
  assert.ok(blackHole, 'Singularity Collapse must summon a true black hole with suspendTarget=true');
  stepFrames(sim, 20);
  assert.ok(sim.dummy.y < ARENA.FLOOR_Y - 30, 'Singularity Collapse must levitate opponent mid-air');
  assert.ok(sim.dummy.suspendedTimer > 0, 'Singularity Collapse must suspend/crush opponent mid-air');

  let sawDetonationInvert = false;
  for (let f = 0; f < 130; f++) {
    stepFrames(sim, 1);
    if (sim.impactFlashFrames > 0 && sim.impactFlashMode === 'void_invert') {
      sawDetonationInvert = true;
    }
  }
  assert.equal(sawDetonationInvert, true, 'Singularity Collapse detonation must trigger inverted B&W impact frame (void_invert)');
  assert.ok(
    hpBeforeCollapse - sim.dummy.hp >= COMBAT_TUNING.AWAKENED_VOID_COLLAPSE_BOOM,
    'Singularity Collapse must deal crushing ticks + detonation burst'
  );

  // Bot Symmetry: 1v1 Bot triggers full unskippable 4.5s Awakening Cutscene & 10s Awakened Mode at 100% energy
  const botSim = new DojoSimulation();
  botSim.setGameMode('bot');
  botSim.setBotFighterChoice('crimson');
  botSim.setPhase('playing');
  botSim.dummy.energy = 100;
  botSim.dummy.action = 'idle';
  botSim.dummy.hitstunTimer = 0;
  botSim.dummy.staggerTimer = 0;
  stepFrames(botSim, 18);
  assert.equal(botSim.dummy.action, 'awaken', '1v1 Bot must trigger Awakening Cutscene at 100% energy');
  assert.ok(botSim.awakeningCutsceneTimer > 4.2, 'Bot Awakening must run the full 4.5s cutscene');
  stepFrames(botSim, 278);
  assert.equal(botSim.awakeningCutsceneTimer, 0);
  assert.ok(botSim.dummy.awakeningTimer > 9.0, 'Bot must enter full 10-second Awakened Mode after 4.5s cutscene');
});

test('Phase 5 Fix 3: High-velocity Wall-Splat cracks wall and launches fighter far back toward center-stage', () => {
  const sim = new DojoSimulation();
  sim.setPhase('playing');

  // Launch dummy at high velocity into RIGHT_WALL (1832) while hurt
  sim.dummy.x = ARENA.RIGHT_WALL - 18;
  sim.dummy.y = ARENA.FLOOR_Y - 60;
  sim.dummy.grounded = false;
  sim.dummy.action = 'hurt';
  sim.dummy.hitstunTimer = 0.35;
  sim.dummy.vx = 640;
  sim.dummy.vy = -80;

  stepFrames(sim, 4);

  assert.ok(
    sim.dummy.vx <= -COMBAT_TUNING.WALL_BOUNCE_REBOUND_MIN,
    `Right wall-splat must launch fighter far back toward center-stage (vx <= -580), got ${sim.dummy.vx.toFixed(1)}`
  );
  assert.ok(
    sim.dummy.vy <= COMBAT_TUNING.WALL_BOUNCE_LIFT_VY + 40,
    `Wall-splat rebound must pop fighter upward for center-stage travel, got vy=${sim.dummy.vy.toFixed(1)}`
  );
  assert.ok(
    sim.stoneCracks.some((c) => c.active && c.surface === 'wall'),
    'High-velocity wall impact must crack the stone wall'
  );
  assert.ok(sim.hitstopTimer > 0, 'High-velocity wall-splat must trigger brief hitstop');

  // Step forward and confirm dummy travels far back toward center-stage instead of sticking to the wall
  stepFrames(sim, 24);
  assert.ok(
    sim.dummy.x < ARENA.RIGHT_WALL - 180,
    `Rebounded fighter must travel far off the right wall toward center-stage, x=${sim.dummy.x.toFixed(1)}`
  );
});

test('Strict global particle cap (<= 120) and unified persistent decal cap (<= 30) remain enforced under Awakened VFX stress', () => {
  const sim = new DojoSimulation();
  sim.setPhase('playing');

  let maxObservedParticles = 0;
  let maxObservedPersistentDecals = 0;

  for (let burst = 0; burst < 6; burst++) {
    sim.player.x = sim.dummy.x - 90;
    sim.player.awakeningTimer = 10;
    sim.player.skill1Cooldown = 0;
    sim.player.skill2Cooldown = 0;
    sim.player.action = 'idle';
    stepFrames(sim, 1, { skill2JustPressed: true });
    for (let f = 0; f < 30; f++) {
      stepFrames(sim, 1);
      maxObservedParticles = Math.max(maxObservedParticles, sim.getActiveParticleCount());
      maxObservedPersistentDecals = Math.max(maxObservedPersistentDecals, sim.getActiveDecalCount());
    }
    sim.player.action = 'idle';
    stepFrames(sim, 1, { skill1JustPressed: true });
    for (let f = 0; f < 24; f++) {
      stepFrames(sim, 1);
      maxObservedParticles = Math.max(maxObservedParticles, sim.getActiveParticleCount());
      maxObservedPersistentDecals = Math.max(maxObservedPersistentDecals, sim.getActiveDecalCount());
    }
  }

  assert.ok(
    maxObservedParticles <= COMBAT_TUNING.MAX_ACTIVE_PARTICLES,
    `active particles must NEVER exceed ${COMBAT_TUNING.MAX_ACTIVE_PARTICLES}, observed ${maxObservedParticles}`
  );
  assert.ok(
    maxObservedPersistentDecals <= COMBAT_TUNING.MAX_PERSISTENT_DECALS,
    `persistent decals must NEVER exceed ${COMBAT_TUNING.MAX_PERSISTENT_DECALS}, observed ${maxObservedPersistentDecals}`
  );
});

test('Peak-extension hitbox sync (no damage during wind-up) + step-in lunge velocity on peak frame', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', true);
  sim.setPhase('playing');
  sim.player.x = sim.dummy.x - 85;
  const hpBefore = sim.dummy.hp;

  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 4);
  assert.equal(sim.dummy.hp, hpBefore, 'hitbox must NEVER connect during wind-up frames (< 0.38)');
  assert.equal(sim.slashArcs.some((a) => a.active), false);

  stepFrames(sim, 4);
  assert.ok(sim.dummy.hp < hpBefore, 'hitbox must connect cleanly on peak extension frame');
  assert.ok(sim.player.strikeLungeApplied, 'forward step-in lunge must fire on peak extension');
});

test('Phase 7 TDL: 4-hit Base Combo has balanced energy gain (+2% M1, +5% Finisher)', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('tdl', true);
  sim.setPhase('playing');
  sim.player.energy = 0;

  // Hit 1: Explosive red-energy punch
  sim.player.x = sim.dummy.x - 86;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 26);
  assert.equal(sim.player.energy, COMBAT_TUNING.ENERGY_M1_HIT, 'TDL M1 hit 1 grants +2% energy');

  // Hit 2: Spinning sweep kick
  sim.player.x = sim.dummy.x - 86;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 28);
  assert.equal(sim.player.energy, COMBAT_TUNING.ENERGY_M1_HIT * 2, 'TDL M1 hit 2 grants +2% energy');

  // Hit 3: Double-palm thrust
  sim.player.x = sim.dummy.x - 86;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 33);
  assert.equal(sim.player.energy, COMBAT_TUNING.ENERGY_M1_HIT * 3, 'TDL M1 hit 3 grants +2% energy');

  // Hit 4: Blazing crimson energy uppercut finisher
  sim.player.x = sim.dummy.x - 86;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 50);
  assert.equal(
    sim.player.energy,
    COMBAT_TUNING.ENERGY_M1_HIT * 3 + COMBAT_TUNING.ENERGY_M1_FINISHER,
    'TDL 4th-hit uppercut finisher grants +5% energy (total 11%)'
  );
  assert.ok(sim.dummy.hp < sim.dummy.maxHp, 'TDL 4-hit combo must deal substantial damage');
});

test('Phase 7 TDL: Base Skill 1 (Virabot Swarm) spawns 4 spiders that scuttle, latch-stun, and detonate', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('tdl', true);
  sim.setPhase('playing');
  sim.player.energy = 0;
  sim.player.x = sim.dummy.x - 240;

  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, 12);

  const spawned = sim.virabots.filter((v) => v.active).length;
  assert.equal(spawned, COMBAT_TUNING.TDL_VIRABOT_COUNT, 'Virabot Swarm must launch 4 active spiders');

  let sawLatch = false;
  let sawDetonateSound = false;
  const hpBefore = sim.dummy.hp;
  for (let i = 0; i < 160; i++) {
    stepFrames(sim, 1);
    if (sim.virabots.some((v) => v.active && v.state === 'latch')) {
      sawLatch = true;
    }
    const sounds = sim.drainSounds();
    if (sounds.some((s) => s.type === 'virabot_detonate')) {
      sawDetonateSound = true;
    }
  }

  assert.ok(sawLatch, 'Virabot spiders must scuttle into target and enter latch state');
  assert.ok(sawDetonateSound, 'Latched Virabots must detonate with virabot_detonate audio');
  assert.ok(sim.dummy.hp < hpBefore, 'Detonating Virabots must damage the opponent');
  assert.ok(
    sim.player.energy >= 6 && sim.player.energy <= 8,
    `Virabot Swarm must grant balanced skill energy (+6 to +8), got ${sim.player.energy}`
  );
});

test('Phase 7 TDL: Base Skill 2 (Crimson Meteor Volley) backflips mid-air and fires 4 angled plasma fireballs', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('tdl', true);
  sim.setPhase('playing');
  sim.player.x = sim.dummy.x - 260;

  stepFrames(sim, 1, { skill2JustPressed: true });
  stepFrames(sim, 4);
  assert.ok(sim.player.vy < -200, 'Crimson Meteor Volley must launch TDL into a mid-air backflip');

  let maxMeteors = 0;
  for (let i = 0; i < 36; i++) {
    stepFrames(sim, 1);
    const activeMeteors = sim.projectiles.filter((p) => p.active && p.kind === 'plasma_meteor').length;
    if (activeMeteors > maxMeteors) maxMeteors = activeMeteors;
  }

  assert.ok(maxMeteors >= 3, `Crimson Meteor Volley must fire 4 plasma_meteor fireballs, observed ${maxMeteors}`);
  stepFrames(sim, 45);
  assert.ok(
    sim.stoneCracks.some((c) => c.active && c.molten),
    'Angled plasma fireballs must erupt molten craters along the arena floor'
  );
});

test('Phase 7 TDL: Unskippable 5.0s Awakening Cutscene (others stay 4.5s) + Act III camera-lens crack fading over 2.0s of combat', () => {
  // Confirm existing fighters stay at 4.5s
  const simCrimson = new DojoSimulation();
  simCrimson.selectFighter('crimson', true);
  simCrimson.setPhase('playing');
  simCrimson.player.energy = 100;
  stepFrames(simCrimson, 1, { ultimateJustPressed: true });
  assert.equal(simCrimson.awakeningCutsceneDuration, COMBAT_TUNING.AWAKENING_CUTSCENE_DURATION);
  assert.equal(simCrimson.awakeningCutsceneDuration, 4.5);

  // Confirm TDL uses exact 5.0s cutscene with Act I (0-1.8s), Act II (1.8-3.5s), Act III (3.5-5.0s)
  const sim = new DojoSimulation();
  sim.selectFighter('tdl', true);
  sim.setPhase('playing');
  sim.player.energy = 100;

  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.equal(sim.awakeningCutsceneDuration, COMBAT_TUNING.TDL_AWAKENING_CUTSCENE_DURATION);
  assert.equal(sim.awakeningCutsceneDuration, 5.0);
  assert.equal(sim.awakeningCutsceneStage, 1);
  assert.equal(sim.getHudSnapshot().awakeningCutsceneActive, true, 'HUD fades out during 5.0s cutscene');

  // Mid Act I (~1.0s): still stage 1, no crack yet
  stepFrames(sim, 60);
  assert.equal(sim.awakeningCutsceneStage, 1);
  assert.equal(sim.viewportCrackTimer, 0);

  // Mid Act II (~2.4s): stage 2, forging Vira-Blade + crimson_black impact frames
  let sawImpactFrame = false;
  for (let i = 0; i < 90; i++) {
    stepFrames(sim, 1);
    if (sim.impactFlashFrames > 0 && sim.impactFlashMode === 'crimson_black') {
      sawImpactFrame = true;
    }
  }
  assert.equal(sim.awakeningCutsceneStage, 2);
  assert.ok(sawImpactFrame, 'TDL Act II must trigger dramatic crimson_black impact frames');

  // Act III (~4.0s): camera-lens slash activates viewportCrackTimer = 2.0s (held full during remaining cutscene)
  stepFrames(sim, 95);
  assert.equal(sim.awakeningCutsceneStage, 3);
  assert.equal(
    sim.viewportCrackTimer,
    COMBAT_TUNING.TDL_VIEWPORT_CRACK_FADE,
    'Act III lens slash must trigger full 2.0s camera-lens crack'
  );

  // Finish remaining ~1.0s of 5.0s cutscene -> combat resumes with 10s Awakened State & crack begins fading
  stepFrames(sim, 65);
  assert.equal(sim.awakeningCutsceneTimer, 0, '5.0s cutscene must finish cleanly');
  assert.ok(sim.player.awakeningTimer > 9.5, 'TDL must enter full 10s Awakened Vira-Blade Mode');
  const crackAtResume: number = sim.viewportCrackTimer;
  assert.ok(
    crackAtResume > 1.7 && crackAtResume <= 2.0,
    `Viewport crack must remain vivid at start of combat and fade smoothly, got ${crackAtResume.toFixed(2)}`
  );

  // After 1.0s of resumed combat -> roughly half faded (~1.0s left)
  stepFrames(sim, 60);
  const crackMidFade: number = sim.viewportCrackTimer;
  assert.ok(
    crackMidFade > 0.6 && crackMidFade < 1.2,
    `Viewport crack must be ~50% faded after 1.0s of combat, got ${crackMidFade.toFixed(2)}`
  );

  // After another 1.2s of resumed combat -> fully faded out to 0
  stepFrames(sim, 75);
  assert.equal(sim.viewportCrackTimer, 0, 'Viewport lens crack must fade smoothly to 0 after 2.0s of combat');
});

test('Phase 7 TDL: Awakened Vira-Blade M1 applies refreshing 2.0s Corruption Burn stacking up to 3x', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('tdl', true);
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10;
  sim.player.x = sim.dummy.x - 95;

  // Land 4 Awakened M1 hits -> stacks cap at 3x and refresh timer to 2.0s
  for (let hit = 0; hit < 4; hit++) {
    sim.player.x = sim.dummy.x - 95;
    sim.player.action = 'idle';
    sim.player.recoveryTimer = 0;
    sim.player.hitstunTimer = 0;
    stepFrames(sim, 1, { attackJustPressed: true });
    stepFrames(sim, 14);
  }

  assert.equal(
    sim.dummy.corruptionStacks,
    COMBAT_TUNING.TDL_CORRUPTION_MAX_STACKS,
    'Corruption burn must cap at 3x stacks'
  );
  assert.ok(
    sim.dummy.corruptionTimer > 1.5 && sim.dummy.corruptionTimer <= COMBAT_TUNING.TDL_CORRUPTION_DURATION,
    `Corruption timer must refresh to 2.0s on M1 hit, got ${sim.dummy.corruptionTimer.toFixed(2)}`
  );

  // Step 0.5s with no further attacks -> burn tick deals 3x chip damage without stun-locking
  const hpAfterCombo = sim.dummy.hp;
  stepFrames(sim, 32);
  assert.ok(
    sim.dummy.hp < hpAfterCombo,
    `3x Corruption burn must tick chip damage every 0.4s (hp ${hpAfterCombo} -> ${sim.dummy.hp})`
  );

  // Wait > 2.0s total -> stacks expire cleanly to 0
  stepFrames(sim, 115);
  assert.equal(sim.dummy.corruptionStacks, 0, 'Corruption stacks must clear after 2.0s duration');
});

test('Phase 7 TDL: Awakened Skill 1 (Glitch-Step Execution) blinks 4 times and finishes with crimson X-slash', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('tdl', true);
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10;
  sim.player.x = sim.dummy.x - 180;
  const hpBefore = sim.dummy.hp;

  stepFrames(sim, 1, { skill1JustPressed: true });
  let blinkSounds = 0;
  let sawXFlash = false;
  for (let i = 0; i < 65; i++) {
    stepFrames(sim, 1);
    const sounds = sim.drainSounds();
    blinkSounds += sounds.filter((s) => s.type === 'glitch_blink').length;
    if (sim.player.glitchStepXFlashDone) sawXFlash = true;
  }

  assert.ok(blinkSounds >= 4, `Glitch-Step Execution must execute 4 digital blinks, got ${blinkSounds}`);
  assert.ok(sawXFlash, 'Glitch-Step Execution must finish with screen-wide crimson X-slash');
  assert.ok(sim.dummy.hp <= hpBefore - 95, `Glitch-Step Execution must deal heavy multi-hit damage, dealt ${hpBefore - sim.dummy.hp}`);
});

test('Phase 7 TDL: Awakened Skill 2 (Vira-Core Cataclysm) charges core and fires colossal floor-scorching beam', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('tdl', true);
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10;
  sim.player.x = sim.dummy.x - 240;
  const hpBefore = sim.dummy.hp;

  stepFrames(sim, 1, { skill2JustPressed: true });
  stepFrames(sim, 10);
  assert.equal(sim.player.cataclysmBeamFired, false, 'Core must visibly charge before beam unleashes');

  stepFrames(sim, 22);
  assert.equal(sim.player.cataclysmBeamFired, true, 'Vira-Core Cataclysm must unleash beam after charge');
  assert.ok(
    sim.beams.some((b) => b.active && b.isViraCore),
    'Colossal Vira-Core beam must be active with isViraCore=true'
  );

  stepFrames(sim, 48);
  assert.ok(sim.dummy.hp < hpBefore - 100, 'Vira-Core Cataclysm beam must deal massive multi-hit damage');
  assert.ok(
    sim.moltenScars.some((s) => s.active && s.kind === 'ground'),
    'Vira-Core Cataclysm beam must scorch molten ground scars across the arena floor'
  );
  assert.ok(
    sim.getActiveParticleCount() <= COMBAT_TUNING.MAX_ACTIVE_PARTICLES,
    'Strict global particle cap <= 120 must hold during Vira-Core Cataclysm'
  );
});

test('Phase 7 TDL: 1v1 Bot supports TDL opponent and triggers full 5.0s Awakening cutscene symmetrically', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setBotFighterChoice('tdl');
  sim.setGameMode('bot');
  sim.setPhase('playing');

  assert.equal(sim.dummy.fighterId, 'tdl', 'Bot opponent must spawn as The Dark Lord when selected');
  assert.equal(sim.dummy.isDummy, false);

  // Give Bot TDL 100% energy and step until Bot activates Awakening
  sim.dummy.energy = 100;
  sim.player.x = sim.dummy.x - 160;
  for (let i = 0; i < 60; i++) {
    stepFrames(sim, 1);
    if (sim.awakeningCutsceneTimer > 0) break;
  }

  assert.ok(sim.awakeningCutsceneTimer > 0, 'Bot TDL must activate Awakening at 100% energy');
  assert.equal(sim.awakeningCutsceneFighterId, 'tdl');
  assert.equal(sim.awakeningCutsceneSlot, 'opponent');
  assert.equal(sim.awakeningCutsceneDuration, 5.0, 'Bot TDL Awakening cutscene must be full 5.0s');
});

test('Frame Advantage Patch: Light M1 inflicts >= 320ms HITSTUN with 160-190ms inter-hit recovery (+130ms+ advantage) and true combo continuity across all 4 fighters', () => {
  // Verify exact tuning constants
  assert.ok(
    COMBAT_TUNING.HITSTUN_LIGHT >= 0.32,
    `HITSTUN_LIGHT must be >= 320ms, got ${(COMBAT_TUNING.HITSTUN_LIGHT * 1000).toFixed(0)}ms`
  );
  assert.ok(
    COMBAT_TUNING.M1_INTER_HIT_RECOVERY >= 0.16 && COMBAT_TUNING.M1_INTER_HIT_RECOVERY <= 0.19,
    `M1_INTER_HIT_RECOVERY must be 160-190ms, got ${(COMBAT_TUNING.M1_INTER_HIT_RECOVERY * 1000).toFixed(0)}ms`
  );
  assert.equal(
    COMBAT_TUNING.M1_FINISHER_RECOVERY,
    0.36,
    'Final combo finisher recovery must be exactly 360ms'
  );

  // Test true uninterruptible combo against an Aggressive Bot across ALL 4 fighters!
  const fighters = ['crimson', 'azure', 'void', 'tdl'] as const;
  for (const fid of fighters) {
    const sim = new DojoSimulation();
    sim.selectFighter(fid, false);
    sim.setBotFighterChoice('crimson');
    sim.setBotDifficulty('aggressive');
    sim.setGameMode('bot');
    sim.setPhase('playing');

    sim.player.x = 840;
    sim.dummy.x = 918;
    sim.player.facing = 1;
    sim.dummy.facing = -1;
    const expectedHits = fid === 'azure' || fid === 'tdl' ? 4 : 3;
    const playerHpBefore = sim.player.hp;

    // Land Hit 1 cleanly
    stepFrames(sim, 1, { attackJustPressed: true });
    let hit1Hitstun = 0;
    let advantageAtRecoveryEnd = -1;
    let sawHit1 = false;

    for (let f = 0; f < 45; f++) {
      stepFrames(sim, 1);
      if (!sawHit1 && sim.comboCount === 1) {
        sawHit1 = true;
        hit1Hitstun = sim.dummy.hitstunTimer;
      }
      if (sawHit1 && sim.player.action === 'idle' && sim.player.recoveryTimer <= 0) {
        advantageAtRecoveryEnd = sim.dummy.hitstunTimer;
        break;
      }
    }

    assert.ok(
      hit1Hitstun >= 0.32,
      `${fid}: Hit 1 must inflict >= 320ms HITSTUN, got ${(hit1Hitstun * 1000).toFixed(0)}ms`
    );
    assert.ok(
      advantageAtRecoveryEnd >= 0.13,
      `${fid}: Attacker must have >= +130ms positive frame advantage when recovery ends, got +${(advantageAtRecoveryEnd * 1000).toFixed(0)}ms`
    );

    // Continue chaining the entire combo while Aggressive Bot tries to mash/escape
    for (let f = 0; f < 130; f++) {
      const inp = createEmptyInput();
      // Press M1 as soon as recovery finishes while combo is incomplete
      if (sim.comboCount < expectedHits && sim.player.action === 'idle' && sim.player.recoveryTimer <= 0) {
        inp.attackJustPressed = true;
        inp.moveX = 1;
      }
      sim.step(ARENA.FIXED_DT, inp);
      if (sim.comboCount >= expectedHits) break;
    }

    assert.equal(
      sim.comboCount,
      expectedHits,
      `${fid}: Full ${expectedHits}-hit true M1 combo must never be interrupted by Aggressive Bot (got ${sim.comboCount})`
    );
    assert.equal(
      sim.player.hp,
      playerHpBefore,
      `${fid}: Aggressive Bot must NEVER interrupt or counter-hit attacker mid-combo`
    );
  }
});

test('Void Nerf Patch: Shadow Step removes auto-aim behind distant foes and gives 180ms dodge window', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('void', true);
  sim.setPhase('playing');

  // 1. Distant opponent 520px away: Shadow Step MUST dash fixed 240px forward, NEVER auto-aim behind opponent!
  sim.player.x = 500;
  sim.dummy.x = 1020;
  sim.player.facing = 1;
  const hpBefore = sim.dummy.hp;

  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, 16);

  assert.ok(
    sim.player.x >= 720 && sim.player.x <= 780,
    `Shadow Step must dash fixed 240px from 500 -> ~740 (NOT auto-aim behind 1020), landed at ${sim.player.x.toFixed(1)}`
  );
  assert.equal(sim.dummy.hp, hpBefore, 'Shadow Step must cleanly whiff when opponent is beyond fixed 240px dash reach');

  // 2. Dodgeable during 180ms dark-smoke telegraph: opponent jumps away before Void emerges!
  sim.resetAndRefill(true);
  sim.setGameMode('bot');
  sim.setBotFighterChoice('void');
  sim.selectFighter('crimson', false);
  sim.setPhase('playing');

  sim.dummy.x = 660;
  sim.dummy.facing = 1;
  sim.player.x = 920; // directly inside Void's 240px dash + slash path
  sim.player.facing = -1;
  const playerHpBefore = sim.player.hp;

  // Manually trigger Void Bot's Shadow Step
  sim.dummy.action = 'idle';
  sim.dummy.skill1Cooldown = 0;
  // Let Void start skill1 via internal simulation path by setting Void as player in a symmetric test
  const dodgeSim = new DojoSimulation();
  dodgeSim.selectFighter('void', true);
  dodgeSim.setPhase('playing');
  dodgeSim.player.x = 660;
  dodgeSim.player.facing = 1;
  dodgeSim.dummy.x = 920;
  const dummyHpDodge = dodgeSim.dummy.hp;

  stepFrames(dodgeSim, 1, { skill1JustPressed: true });
  // At 80ms into the 180ms telegraph, opponent jumps high out of the slash zone
  stepFrames(dodgeSim, 5);
  assert.equal(dodgeSim.player.hitApplied, false, 'Void must still be telegraphing at 80ms (< 180ms)');
  dodgeSim.dummy.y = ARENA.FLOOR_Y - 140;
  dodgeSim.dummy.grounded = false;

  // Finish the remaining telegraph + slash frames
  stepFrames(dodgeSim, 12);
  assert.equal(dodgeSim.player.hitApplied, true, 'Void completes directional dash after 180ms telegraph');
  assert.equal(dodgeSim.dummy.hp, dummyHpDodge, 'Jumping out during 180ms telegraph cleanly avoids Shadow Step slash');
  assert.equal(sim.player.hp, playerHpBefore);
});

test('Void Nerf Patch: Soul Pull allows victim to sprint/jump/dash out and inflicts minor slow with zero hard stun', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('bot');
  sim.setBotFighterChoice('void');
  sim.setPhase('playing');

  // Place a base Void Soul Pull vortex right near the player
  sim.player.x = 900;
  sim.player.y = ARENA.FLOOR_Y;
  sim.player.grounded = true;
  sim.dummy.x = 730;
  sim.dummy.facing = 1;

  // Spawn base Soul Pull directly via a Void player -> dummy, then verify player escaping an enemy vortex
  const escapeSim = new DojoSimulation();
  escapeSim.selectFighter('crimson', true);
  escapeSim.setPhase('playing');
  escapeSim.player.x = 900;
  escapeSim.player.y = ARENA.FLOOR_Y;
  escapeSim.player.grounded = true;
  escapeSim.dummy.x = 400; // keep dummy far away

  // Spawn an opponent-owned base Soul Pull vortex at x=870 (30px from player!)
  escapeSim.vortexes[0].active = true;
  escapeSim.vortexes[0].owner = 'opponent';
  escapeSim.vortexes[0].x = 870;
  escapeSim.vortexes[0].y = ARENA.FLOOR_Y - 76;
  escapeSim.vortexes[0].radius = COMBAT_TUNING.VOID_PULL_RADIUS;
  escapeSim.vortexes[0].maxRadius = COMBAT_TUNING.VOID_PULL_RADIUS;
  escapeSim.vortexes[0].pullStrength = COMBAT_TUNING.VOID_PULL_STRENGTH;
  escapeSim.vortexes[0].life = 1.05;
  escapeSim.vortexes[0].maxLife = 1.05;
  escapeSim.vortexes[0].tickTimer = 0.05;
  escapeSim.vortexes[0].isEclipse = false;
  escapeSim.vortexes[0].isSingularity = false;
  escapeSim.vortexes[0].suspendTarget = false;
  escapeSim.vortexes[0].damagePerTick = COMBAT_TUNING.VOID_PULL_TICK_DAMAGE;

  // Player simply sprints right (+1) out of the vortex!
  let sawSlow = false;
  let sawAnyHardHitstun = false;
  for (let i = 0; i < 36; i++) {
    stepFrames(escapeSim, 1, { moveX: 1 });
    if (escapeSim.player.slowTimer > 0) sawSlow = true;
    if (escapeSim.player.hitstunTimer > 0 || escapeSim.player.action === 'hurt') {
      sawAnyHardHitstun = true;
    }
  }

  assert.equal(sawSlow, true, 'Soul Pull tick must apply minor slow');
  assert.equal(sawAnyHardHitstun, false, 'Base Soul Pull must NEVER apply hard hitstun or hurt lock');
  assert.ok(
    escapeSim.player.x > 870 + COMBAT_TUNING.VOID_PULL_RADIUS * 2.2,
    `Victim holding sprint must cleanly escape Soul Pull vortex, ended at x=${escapeSim.player.x.toFixed(1)}`
  );
});

test('The Admin: 4-hit M1 grants +1 Terminal Block (unblocked only, max 4, no decay), Training Refill fills 4/4, and positive frame advantage holds', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('admin', true);
  sim.setPhase('playing');
  sim.player.energy = 0;
  sim.player.adminBlocks = 0;
  sim.player.adminM1Charge = 0;

  let sawCodeBurst = false;
  let sawHitboxTag = false;
  let sawEnterBlock = false;
  const trackTags = () => {
    for (const tag of sim.adminTags) {
      if (!tag.active) continue;
      if (tag.kind === 'code_burst') sawCodeBurst = true;
      if (tag.kind === 'hitbox_rect') sawHitboxTag = true;
      if (tag.kind === 'enter_key') sawEnterBlock = true;
    }
  };

  // Land 4 unblocked M1 hits -> grants +1 Terminal Block (4/4 hits -> 1 block) + 11% Ult energy
  for (let hit = 1; hit <= 4; hit++) {
    sim.player.x = sim.dummy.x - 86;
    stepFrames(sim, 1, { attackJustPressed: true });
    for (let f = 0; f < (hit === 4 ? 54 : 24); f++) {
      stepFrames(sim, 1);
      trackTags();
    }
  }
  assert.equal(sawCodeBurst, true, 'Admin M1 hit 1 must spawn </> code burst tag');
  assert.equal(sawHitboxTag, true, 'Admin M1 hit 3 must frame target in HITBOX wireframe');
  assert.equal(sawEnterBlock, true, 'Admin M1 hit 4 must slam glowing [ENTER] keycap');
  assert.equal(
    sim.player.energy,
    COMBAT_TUNING.ENERGY_M1_HIT * 3 + COMBAT_TUNING.ENERGY_M1_FINISHER,
    'Admin 4-hit base combo must grant 11% total energy'
  );
  assert.equal(sim.player.adminBlocks, 1, 'Every 4 unblocked M1 hits must grant +1 Terminal Block');
  assert.equal(sim.player.adminM1Charge, 0, 'Sub-hit counter resets cleanly on block grant');

  // Verify blocked M1 hits do NOT increment adminM1Charge or adminBlocks
  sim.toggleDummyMode(); // auto-block
  sim.dummy.guardStamina = 100;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.finisherRecoveryActive = false;
  sim.player.x = sim.dummy.x - 86;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 22);
  assert.equal(sim.player.adminBlocks, 1, 'Blocked M1 hits must NOT grant Terminal Blocks');
  assert.equal(sim.player.adminM1Charge, 0, 'Blocked M1 hits must NOT advance M1 block charge');

  // Verify Terminal Blocks NEVER decay during neutral play (wait 5 full seconds)
  stepFrames(sim, 300);
  assert.equal(sim.player.adminBlocks, 1, 'Terminal Blocks must NEVER decay during neutral play');

  // Verify Training Mode Refill fills all 4/4 Terminal Blocks + 100% Ultimate energy
  sim.resetAndRefill(true);
  assert.equal(sim.player.adminBlocks, COMBAT_TUNING.ADMIN_MAX_BLOCKS, 'Training Refill must fill all 4/4 Terminal Blocks');
  assert.equal(sim.player.energy, 100, 'Training Refill must fill 100% Ultimate energy');
  assert.equal(sim.getHudSnapshot().playerAdminBlocks, 4, 'HudSnapshot must expose playerAdminBlocks=4');

  // Verify true 4-hit combo continuity vs Aggressive Bot (positive frame advantage)
  const botSim = new DojoSimulation();
  botSim.setGameMode('bot');
  botSim.setBotDifficulty('aggressive');
  botSim.setBotFighterChoice('crimson');
  botSim.selectFighter('admin', false);
  botSim.setPhase('playing');
  botSim.player.x = 760;
  botSim.dummy.x = 842;
  botSim.player.facing = 1;
  botSim.dummy.facing = -1;
  const pHpBefore = botSim.player.hp;
  for (let f = 0; f < 130; f++) {
    const inp = createEmptyInput();
    if (botSim.comboCount < 4 && botSim.player.action === 'idle' && botSim.player.recoveryTimer <= 0) {
      inp.attackJustPressed = true;
      inp.moveX = 1;
    }
    botSim.step(ARENA.FIXED_DT, inp);
    if (botSim.comboCount >= 4) break;
  }
  assert.equal(botSim.comboCount, 4, 'Admin 4-hit M1 combo must be an uninterruptible true combo');
  assert.equal(botSim.player.hp, pHpBefore, 'Aggressive Bot must never interrupt Admin mid-combo');
});

test('The Admin: Base Tier 0 (> gravity_box levitates enemy 80px, > firewall negates attack & fires [403 FORBIDDEN] counter)', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('admin', true);
  sim.setPhase('playing');
  sim.player.adminBlocks = 0; // Tier 0
  sim.player.x = 720;
  sim.dummy.x = 895;
  sim.player.facing = 1;

  // 1. Skill 1: > gravity_box tosses cube -> deploys floor zero-G zone -> lifts opponent ~80px!
  stepFrames(sim, 1, { skill1JustPressed: true });
  let sawZoneDeployed = false;
  let minDummyY: number = ARENA.FLOOR_Y;
  for (let f = 0; f < 65; f++) {
    stepFrames(sim, 1);
    if (sim.adminGravityZones.some((g) => g.active && g.phase === 'field')) sawZoneDeployed = true;
    if (sim.dummy.y < minDummyY) minDummyY = sim.dummy.y;
  }
  assert.equal(sawZoneDeployed, true, '> gravity_box cube must expand into floor zero-gravity zone');
  assert.ok(
    ARENA.FLOOR_Y - minDummyY >= 40,
    `> gravity_box must levitate enemy upward off floor, lifted ${(ARENA.FLOOR_Y - minDummyY).toFixed(1)}px`
  );
  assert.equal(sim.player.adminBlocks, 0, 'Tier 0 skills must cost 0 blocks');

  // 2. Skill 2: > firewall negates incoming hit and fires [403 FORBIDDEN] counter-pulse!
  const fwSim = new DojoSimulation();
  fwSim.setGameMode('bot');
  fwSim.setBotFighterChoice('crimson');
  fwSim.selectFighter('admin', false);
  fwSim.setPhase('playing');
  fwSim.player.adminBlocks = 1; // Still Tier 0
  fwSim.player.x = 760;
  fwSim.dummy.x = 835;
  fwSim.player.facing = 1;
  fwSim.dummy.facing = -1;
  const adminHpBefore = fwSim.player.hp;
  const botHpBefore = fwSim.dummy.hp;

  // Admin raises > firewall shield
  stepFrames(fwSim, 1, { skill2JustPressed: true });
  stepFrames(fwSim, 3);
  assert.ok(fwSim.player.adminFirewallTimer > 0.4, '> firewall must activate hexagonal emerald shield');

  // Force Crimson Bot to strike straight into Admin's active > firewall!
  fwSim.dummy.action = 'attack1';
  fwSim.dummy.actionTime = 0.08;
  fwSim.dummy.actionDuration = 0.24;
  fwSim.dummy.hitApplied = false;
  fwSim.dummy.attackSeqId += 1;

  let sawForbiddenTag = false;
  let sawFirewallAudio = false;
  for (let f = 0; f < 22; f++) {
    stepFrames(fwSim, 1);
    if (fwSim.adminTags.some((t) => t.active && t.kind === 'forbidden_403')) sawForbiddenTag = true;
    if (fwSim.drainSounds().some((s) => s.type === 'firewall_counter')) sawFirewallAudio = true;
  }

  assert.equal(fwSim.player.hp, adminHpBefore, '> firewall must negate incoming enemy damage completely');
  assert.ok(fwSim.dummy.hp < botHpBefore, '> firewall counter-pulse must damage attacker');
  assert.equal(sawForbiddenTag, true, '> firewall counter must emit [403 FORBIDDEN] badge');
  assert.equal(sawFirewallAudio, true, '> firewall counter must play firewall_counter audio');
  assert.equal(fwSim.player.adminBlocks, 1, 'Tier 0 > firewall must cost 0 blocks');
});

test('The Admin: Base Tier 1 (> cursor_slingshot & > popup_crush cost 2 blocks) and Base Tier 2 (> zero_day_blitz & > task_terminate cost 4 blocks)', () => {
  // Base Tier 1 S1: > cursor_slingshot (costs 2 blocks)
  const s1Sim = new DojoSimulation();
  s1Sim.selectFighter('admin', true);
  s1Sim.setPhase('playing');
  s1Sim.player.adminBlocks = 2;
  s1Sim.player.x = 640;
  s1Sim.dummy.x = 890;
  const hp1 = s1Sim.dummy.hp;

  stepFrames(s1Sim, 1, { skill1JustPressed: true });
  assert.equal(s1Sim.player.adminBlocks, 0, 'Tier 1 > cursor_slingshot must consume 2 blocks');
  let sawTether = false;
  for (let f = 0; f < 40; f++) {
    stepFrames(s1Sim, 1);
    if (s1Sim.adminCursorTethers.some((t) => t.active)) sawTether = true;
  }
  assert.equal(sawTether, true, '> cursor_slingshot must spawn cursor tether VFX');
  assert.ok(s1Sim.player.x > 760, '> cursor_slingshot must reel Admin across to target');
  assert.ok(s1Sim.dummy.hp < hp1, '> cursor_slingshot flying knee must deal damage');

  // Base Tier 1 S2: > popup_crush (costs 2 blocks)
  const s2Sim = new DojoSimulation();
  s2Sim.selectFighter('admin', true);
  s2Sim.setPhase('playing');
  s2Sim.player.adminBlocks = 3;
  s2Sim.player.x = 700;
  s2Sim.dummy.x = 880;
  const hp2 = s2Sim.dummy.hp;

  stepFrames(s2Sim, 1, { skill2JustPressed: true });
  assert.equal(s2Sim.player.adminBlocks, 1, 'Tier 1 > popup_crush must consume 2 blocks (3 -> 1)');
  let sawPopups = false;
  for (let f = 0; f < 45; f++) {
    stepFrames(s2Sim, 1);
    if (s2Sim.adminPopupCrushes.some((p) => p.active)) sawPopups = true;
  }
  assert.equal(sawPopups, true, '> popup_crush must summon twin [FATAL ERROR] windows');
  assert.ok(s2Sim.dummy.hp < hp2, '> popup_crush clamp must deal damage');

  // Base Tier 2 S1: > zero_day_blitz (costs 4 blocks)
  const t2s1Sim = new DojoSimulation();
  t2s1Sim.selectFighter('admin', true);
  t2s1Sim.setPhase('playing');
  t2s1Sim.player.adminBlocks = 4;
  t2s1Sim.player.x = 700;
  t2s1Sim.dummy.x = 890;
  const hp3 = t2s1Sim.dummy.hp;

  stepFrames(t2s1Sim, 1, { skill1JustPressed: true });
  assert.equal(t2s1Sim.player.adminBlocks, 0, 'Tier 2 > zero_day_blitz must consume all 4 blocks');
  let sawTriangle = false;
  for (let f = 0; f < 75; f++) {
    stepFrames(t2s1Sim, 1);
    if (t2s1Sim.adminLaserTriangles.some((lt) => lt.active)) sawTriangle = true;
  }
  assert.equal(sawTriangle, true, '> zero_day_blitz must form glowing laser triangle');
  assert.ok(t2s1Sim.dummy.hp <= hp3 - 90, `> zero_day_blitz must deal heavy multi-hit damage, dealt ${hp3 - t2s1Sim.dummy.hp}`);

  // Base Tier 2 S2: > task_terminate (costs 4 blocks)
  const t2s2Sim = new DojoSimulation();
  t2s2Sim.selectFighter('admin', true);
  t2s2Sim.setPhase('playing');
  t2s2Sim.player.adminBlocks = 4;
  t2s2Sim.player.x = 730;
  t2s2Sim.dummy.x = 875;
  const hp4 = t2s2Sim.dummy.hp;

  stepFrames(t2s2Sim, 1, { skill2JustPressed: true });
  assert.equal(t2s2Sim.player.adminBlocks, 0, 'Tier 2 > task_terminate must consume all 4 blocks');
  let sawHammerTag = false;
  for (let f = 0; f < 70; f++) {
    stepFrames(t2s2Sim, 1);
    if (t2s2Sim.adminTags.some((t) => t.active && t.kind === 'end_task_hammer')) sawHammerTag = true;
  }
  assert.equal(sawHammerTag, true, '> task_terminate must slam [END TASK] warhammer into ground');
  assert.ok(
    hp4 - t2s2Sim.dummy.hp >= COMBAT_TUNING.ADMIN_TASK_TERMINATE_DAMAGE,
    `> task_terminate must deal heavy slam damage (${COMBAT_TUNING.ADMIN_TASK_TERMINATE_DAMAGE}), dealt ${hp4 - t2s2Sim.dummy.hp}`
  );
});

test('The Admin: 5.0s SUDO ROOT ACCESS cutscene plays 3 emerald_black impact frames and carries Terminal Blocks over unchanged', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('admin', true);
  sim.setPhase('playing');
  sim.player.energy = 100;
  sim.player.adminBlocks = 3; // Confirmed user choice: carry over unchanged across Awakening!

  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.ok(
    sim.awakeningCutsceneTimer >= 4.95 && sim.awakeningCutsceneTimer <= 5.0,
    `Admin cutscene must be full 5.0s, got ${sim.awakeningCutsceneTimer.toFixed(3)}`
  );
  assert.equal(sim.awakeningCutsceneFighterId, 'admin');

  let emeraldFlashesSeen = 0;
  let prevFlashActive = false;
  for (let f = 0; f < 306; f++) {
    stepFrames(sim, 1, f === 30 ? { attackJustPressed: true, jumpJustPressed: true } : {});
    const isEmeraldFlash = sim.impactFlashFrames > 0 && sim.impactFlashMode === 'emerald_black';
    if (isEmeraldFlash && !prevFlashActive) emeraldFlashesSeen += 1;
    prevFlashActive = isEmeraldFlash;
  }
  assert.ok(
    emeraldFlashesSeen >= 3,
    `SUDO ROOT ACCESS Act II must trigger 3 high-contrast emerald_black impact frames, saw ${emeraldFlashesSeen}`
  );
  assert.equal(sim.awakeningCutsceneTimer, 0, 'Cutscene must finish after 5.0s');
  assert.ok(sim.player.awakeningTimer > 9.5, 'Admin must enter full 10.0s Awakened State after cutscene');
  assert.equal(
    sim.player.adminBlocks,
    3,
    'Entering Awakened State MUST carry over Terminal Blocks unchanged (3 -> 3)'
  );
});

test('The Admin: Awakened Tier 0 (> thread_slash, > pulse_wave) and Awakened Tier 1 (> cmd_meteor, two-press > ctrl_z_rewind)', () => {
  // Awakened Tier 0 S1 (> thread_slash) & S2 (> pulse_wave)
  const t0Sim = new DojoSimulation();
  t0Sim.selectFighter('admin', true);
  t0Sim.setPhase('playing');
  t0Sim.player.awakeningTimer = 10.0;
  t0Sim.player.adminBlocks = 0;
  t0Sim.player.x = 680;
  t0Sim.dummy.x = 890;
  const hpBeforeT0 = t0Sim.dummy.hp;

  stepFrames(t0Sim, 1, { skill1JustPressed: true });
  let sawCodeCrescent = false;
  for (let f = 0; f < 32; f++) {
    stepFrames(t0Sim, 1);
    if (t0Sim.projectiles.some((p) => p.active && p.kind === 'code_crescent')) sawCodeCrescent = true;
  }
  assert.equal(sawCodeCrescent, true, 'Awakened Tier 0 > thread_slash must fire code_crescent projectiles');
  assert.ok(t0Sim.dummy.hp < hpBeforeT0, '> thread_slash crescents must hit opponent');

  t0Sim.player.action = 'idle';
  t0Sim.player.recoveryTimer = 0;
  t0Sim.player.skill2Cooldown = 0;
  stepFrames(t0Sim, 1, { skill2JustPressed: true });
  let maxSpikes = 0;
  for (let f = 0; f < 36; f++) {
    stepFrames(t0Sim, 1);
    maxSpikes = Math.max(maxSpikes, t0Sim.adminSpikes.filter((s) => s.active).length);
  }
  assert.equal(maxSpikes, 4, 'Awakened Tier 0 > pulse_wave must erupt 4 binary wireframe spikes');

  // Awakened Tier 1 S1: > cmd_meteor (5 overhead terminal portals, costs 2 blocks)
  const mSim = new DojoSimulation();
  mSim.selectFighter('admin', true);
  mSim.setPhase('playing');
  mSim.player.awakeningTimer = 10.0;
  mSim.player.adminBlocks = 2;
  mSim.player.x = 680;
  mSim.dummy.x = 880;
  const hpBeforeMeteor = mSim.dummy.hp;

  stepFrames(mSim, 1, { skill1JustPressed: true });
  assert.equal(mSim.player.adminBlocks, 0, 'Awakened Tier 1 > cmd_meteor must consume 2 blocks');
  let maxPortals = 0;
  for (let f = 0; f < 55; f++) {
    stepFrames(mSim, 1);
    maxPortals = Math.max(maxPortals, mSim.adminTerminalPortals.filter((p) => p.active).length);
  }
  assert.equal(maxPortals, COMBAT_TUNING.ADMIN_CMD_METEOR_COUNT, '> cmd_meteor must open 5 overhead terminal portals');
  assert.ok(mSim.dummy.hp < hpBeforeMeteor, '> cmd_meteor spears must damage opponent');

  // Awakened Tier 1 S2: > ctrl_z_rewind (Press 1 marks [SAVE_STATE] costing 2 blocks; Press 2 snaps back for 0 cost + shockwave boom)
  const rwSim = new DojoSimulation();
  rwSim.selectFighter('admin', true);
  rwSim.setPhase('playing');
  rwSim.player.awakeningTimer = 10.0;
  rwSim.player.adminBlocks = 2;
  rwSim.player.x = 740;
  rwSim.dummy.x = 920;

  stepFrames(rwSim, 1, { skill2JustPressed: true });
  assert.equal(rwSim.player.adminBlocks, 0, 'Press 1 of > ctrl_z_rewind must consume 2 blocks');
  assert.equal(rwSim.player.adminSaveStateActive, true, 'Press 1 must leave translucent [SAVE_STATE] hologram');
  assert.ok(
    rwSim.getHudSnapshot().playerAdminSaveStateTimer > 2.5,
    `HUD must expose active 3.0s save-state timer, got ${rwSim.getHudSnapshot().playerAdminSaveStateTimer}`
  );

  // Step past brief Press-1 anti-double-tap grace (~0.26s), move Admin right beside opponent, then press Skill 2 to rewind!
  stepFrames(rwSim, 18);
  rwSim.player.x = 880;
  const hpBeforeRewind = rwSim.dummy.hp;
  stepFrames(rwSim, 1, { skill2JustPressed: true });
  assert.equal(rwSim.player.adminSaveStateActive, false, 'Press 2 must consume [SAVE_STATE] hologram');
  assert.ok(Math.abs(rwSim.player.x - 740) < 10, `Press 2 must snap Admin back to saved anchor (~740), got ${rwSim.player.x.toFixed(1)}`);
  assert.ok(rwSim.dummy.hp < hpBeforeRewind, 'Press 2 rewind shockwave at departure position must damage nearby opponent');
});

test('The Admin: Awakened Tier 2 (4/4 Blocks) > SYSTEM_LOCKOUT pierces Block, pauses Awakening for 2.4s, and seals M1/S1/S2/ULT for 10s', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('bot');
  sim.setBotFighterChoice('crimson');
  sim.selectFighter('admin', false);
  sim.setPhase('playing');

  // Awakened Admin with full 4/4 Terminal Blocks -> Skill 1 morphs into > SYSTEM_LOCKOUT!
  sim.player.awakeningTimer = 8.0;
  sim.player.adminBlocks = 4;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.x = 760;
  sim.player.facing = 1;
  assert.equal(sim.getHudSnapshot().playerLockoutReady, true, 'Awakened 4/4 Admin must arm > SYSTEM_LOCKOUT on Skill 1');

  sim.dummy.x = 885;
  sim.dummy.facing = -1;
  sim.dummy.action = 'block';
  sim.dummy.guardStamina = 100;
  const oppHpBefore = sim.dummy.hp;

  // Execute Skill 1 (> SYSTEM_LOCKOUT) while opponent is blocking!
  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.equal(sim.player.adminBlocks, 0, 'Casting > SYSTEM_LOCKOUT must consume all 4 Terminal Blocks');

  let grabStarted = false;
  for (let f = 0; f < 16; f++) {
    stepFrames(sim, 1);
    if (sim.lockoutGrab.active) {
      grabStarted = true;
      break;
    }
  }
  assert.equal(grabStarted, true, 'Unblockable > SYSTEM_LOCKOUT command grab must pierce opponent Block');
  assert.equal(sim.lockoutGrab.duration, COMBAT_TUNING.ADMIN_LOCKOUT_GRAB_DURATION);
  assert.equal(sim.lockoutGrab.victimFighterId, 'crimson');

  const awkAtGrabStart = sim.player.awakeningTimer;
  let rowSnapsHeard = 0;
  let accessDeniedHeard = false;
  let sawKickAt2s = false;

  for (let f = 0; f < 152; f++) {
    stepFrames(sim, 1);
    const sounds = sim.drainSounds();
    for (const s of sounds) {
      if (s.type === 'lockout_row_snap') rowSnapsHeard += 1;
      if (s.type === 'access_denied') accessDeniedHeard = true;
    }
    if (sim.lockoutGrab.active) {
      if (sim.lockoutGrab.timer >= 2.02 && sim.lockoutGrab.kickDone) sawKickAt2s = true;
      assert.ok(
        Math.abs(sim.player.awakeningTimer - awkAtGrabStart) < 0.05,
        `Admin Awakening timer MUST PAUSE throughout 2.4s SYSTEM_LOCKOUT grab! start=${awkAtGrabStart.toFixed(2)} now=${sim.player.awakeningTimer.toFixed(2)}`
      );
    } else {
      break;
    }
  }

  assert.equal(sim.lockoutGrab.active, false, 'Close-up grab must conclude cleanly after 2.4s');
  assert.equal(rowSnapsHeard, 4, `All 4 skill rows must emit lockout_row_snap audio, heard ${rowSnapsHeard}`);
  assert.equal(accessDeniedHeard, true, '4th row lock must fire access_denied stamp audio');
  assert.equal(sawKickAt2s, true, 'Roundhouse finisher kick must release at 2.0s');
  assert.equal(oppHpBefore - sim.dummy.hp, COMBAT_TUNING.ADMIN_LOCKOUT_GRAB_DAMAGE);
  assert.ok(sim.dummy.skillLockoutTimer >= 9.5, `Victim must receive 10.0s lockout debuff, got ${sim.dummy.skillLockoutTimer.toFixed(2)}s`);

  // Verify sealed inputs on locked fighter: M1/S1/S2/ULT locked, Move/Jump/Dash/Block remain free!
  const sealSim = new DojoSimulation();
  sealSim.selectFighter('crimson', true);
  sealSim.setPhase('playing');
  sealSim.player.energy = 100;
  sealSim.player.skillLockoutTimer = 10.0;
  sealSim.player.x = 760;

  stepFrames(sealSim, 1, { attackJustPressed: true });
  assert.equal(sealSim.player.action, 'idle');
  stepFrames(sealSim, 1, { skill1JustPressed: true });
  assert.equal(sealSim.player.action, 'idle');
  stepFrames(sealSim, 1, { skill2JustPressed: true });
  assert.equal(sealSim.player.action, 'idle');
  stepFrames(sealSim, 1, { ultimateJustPressed: true });
  assert.equal(sealSim.player.action, 'idle');

  stepFrames(sealSim, 12, { moveX: 1 });
  assert.ok(sealSim.player.x > 790);
  stepFrames(sealSim, 1, { blockHeld: true, blockJustPressed: true });
  assert.equal(sealSim.player.action, 'block');
  stepFrames(sealSim, 2, { blockHeld: false });
  stepFrames(sealSim, 1, { dashJustPressed: true });
  assert.equal(sealSim.player.action, 'dash');
  stepFrames(sealSim, 16);
  stepFrames(sealSim, 1, { jumpJustPressed: true });
  assert.equal(sealSim.player.grounded, false);
});

test('The Admin: Awakened Tier 2 (4/4 Blocks) > kernel_panic flashes 0.35s error screen + skyward data-beam, Bot Admin symmetry & VFX caps hold', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('admin', true);
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10.0;
  sim.player.adminBlocks = 4;
  sim.player.x = 680;
  sim.dummy.x = 920;
  const hpBefore = sim.dummy.hp;

  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.adminBlocks, 0, 'Casting > kernel_panic must consume all 4 Terminal Blocks');

  let sawErrorScreen = false;
  let sawSkywardBeam = false;
  let sawKernelAudio = false;
  for (let f = 0; f < 95; f++) {
    stepFrames(sim, 1);
    if (sim.adminKernelPanic.active && sim.adminKernelPanic.errorFlashTimer > 0) sawErrorScreen = true;
    if (sim.adminKernelPanic.active && sim.adminKernelPanic.beamFired && sim.adminKernelPanic.beamLife > 0) {
      sawSkywardBeam = true;
    }
    if (sim.drainSounds().some((s) => s.type === 'kernel_panic')) sawKernelAudio = true;
  }

  assert.equal(sawErrorScreen, true, '> kernel_panic must flash 0.35s stylized system error screen');
  assert.equal(sawSkywardBeam, true, '> kernel_panic must erupt colossal skyward emerald data-beam');
  assert.equal(sawKernelAudio, true, '> kernel_panic must play kernel_panic audio');
  assert.ok(
    hpBefore - sim.dummy.hp >= COMBAT_TUNING.ADMIN_KERNEL_PANIC_TICK_DAMAGE * 3,
    `> kernel_panic must deal heavy orbital purge damage, dealt ${hpBefore - sim.dummy.hp}`
  );

  // Verify Bot Admin symmetry & strict global VFX caps
  const botSim = new DojoSimulation();
  botSim.setGameMode('bot');
  botSim.setBotDifficulty('aggressive');
  botSim.setBotFighterChoice('admin');
  botSim.selectFighter('crimson', false);
  botSim.setPhase('playing');
  assert.equal(botSim.dummy.fighterId, 'admin');

  let maxParticles = 0;
  let maxDecals = 0;
  for (let f = 0; f < 180; f++) {
    stepFrames(botSim, 1);
    maxParticles = Math.max(maxParticles, botSim.getActiveParticleCount());
    maxDecals = Math.max(maxDecals, botSim.getActiveDecalCount());
  }
  assert.ok(maxParticles <= COMBAT_TUNING.MAX_ACTIVE_PARTICLES, `Particles must stay <= 120, saw ${maxParticles}`);
  assert.ok(maxDecals <= COMBAT_TUNING.MAX_PERSISTENT_DECALS, `Decals must stay <= 30, saw ${maxDecals}`);
});

// ============================================================================
// PHASE 10: THE AMERICAN (LIBERTY BRAWLER -> DEMOCRACY OVERDRIVE) TESTS 35-40
// ============================================================================

test('The American: Base 4-hit Boxing & Bat M1 combo (+2% per hit, +5% Home Run Finisher, 70ms hitstop, 2.5s trail, grounded zero-teleport)', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('american', true);
  sim.setPhase('playing');
  sim.player.energy = 0;
  sim.player.x = 760;
  sim.dummy.x = 842;
  sim.player.facing = 1;
  sim.dummy.facing = -1;

  assert.equal(sim.player.maxHp, 1500, 'The American must share balanced 1500 HP with all other fighters');

  let prevX = sim.player.x;
  let maxSingleFrameDeltaX = 0;
  let sawBatCrack = false;
  let sawHomeRunHitstop = false;
  let sawHomeRunTrail = false;

  for (let f = 0; f < 170; f++) {
    const inp = createEmptyInput();
    if (sim.comboCount < 4 && sim.player.action === 'idle' && sim.player.recoveryTimer <= 0) {
      inp.attackJustPressed = true;
      inp.moveX = 1;
    }
    sim.step(ARENA.FIXED_DT, inp);
    const dx = Math.abs(sim.player.x - prevX);
    if (dx > maxSingleFrameDeltaX) maxSingleFrameDeltaX = dx;
    prevX = sim.player.x;

    if (sim.hitstopTimer >= 0.06) sawHomeRunHitstop = true;
    if (sim.dummy.americanHomeRunTrailTimer >= 2.0) sawHomeRunTrail = true;
    for (const s of sim.drainSounds()) {
      if (s.type === 'bat_crack') sawBatCrack = true;
    }
    if (sim.comboCount >= 4 && sawHomeRunTrail) break;
  }

  assert.equal(sim.comboCount, 4, 'The American Base 4-hit M1 must chain into a full 4-hit combo');
  assert.equal(sim.player.energy, 11, `Base 4-hit M1 must grant +2/+2/+2/+5 = 11% Ult energy, got ${sim.player.energy}`);
  assert.equal(sawBatCrack, true, 'Home Run Uppercut must trigger bat_crack audio');
  assert.equal(sawHomeRunHitstop, true, 'Home Run Uppercut must apply ~70ms hitstop freeze');
  assert.equal(sawHomeRunTrail, true, 'Home Run Uppercut must trigger lingering 2.5s star-spangled trail');
  assert.ok(
    maxSingleFrameDeltaX < 28,
    `The American must move physically across the floor with zero teleports (max single-frame dx=${maxSingleFrameDeltaX.toFixed(1)}px)`
  );

  // Verify true 4-hit combo continuity vs Aggressive Bot (positive frame advantage)
  const botSim = new DojoSimulation();
  botSim.setGameMode('bot');
  botSim.setBotDifficulty('aggressive');
  botSim.setBotFighterChoice('crimson');
  botSim.selectFighter('american', false);
  botSim.setPhase('playing');
  botSim.player.x = 760;
  botSim.dummy.x = 840;
  botSim.player.facing = 1;
  botSim.dummy.facing = -1;
  const pHpBefore = botSim.player.hp;
  for (let f = 0; f < 150; f++) {
    const inp = createEmptyInput();
    if (botSim.comboCount < 4 && botSim.player.action === 'idle' && botSim.player.recoveryTimer <= 0) {
      inp.attackJustPressed = true;
      inp.moveX = 1;
    }
    botSim.step(ARENA.FIXED_DT, inp);
    if (botSim.comboCount >= 4) break;
  }
  assert.equal(botSim.comboCount, 4, 'The American 4-hit M1 must be an uninterruptible true combo');
  assert.equal(botSim.player.hp, pHpBefore, 'Aggressive Bot must not interrupt American mid-combo');
});

test('The American: Base Skill 1 > LIBERTY SUPLEX is blockable (pushback on block, NO grab) and unblocked triggers WWE overhead lift & 3.5s crater slam', () => {
  // 1. Blocked contact -> drains guard stamina + pushes back + NO suplex grab!
  const blkSim = new DojoSimulation();
  blkSim.setGameMode('bot');
  blkSim.setBotFighterChoice('crimson');
  blkSim.selectFighter('american', false);
  blkSim.setPhase('playing');
  blkSim.player.x = 700;
  blkSim.dummy.x = 860;
  blkSim.player.facing = 1;
  blkSim.dummy.facing = -1;
  blkSim.dummy.action = 'block';
  blkSim.dummy.guardStamina = 100;
  const guardBefore = blkSim.dummy.guardStamina;

  stepFrames(blkSim, 1, { skill1JustPressed: true });
  let grabTriggeredWhileBlocked = false;
  for (let f = 0; f < 45; f++) {
    blkSim.dummy.action = 'block';
    blkSim.dummy.guardBrokenTimer = 0;
    stepFrames(blkSim, 1);
    if (blkSim.americanSuplexGrab.active) grabTriggeredWhileBlocked = true;
  }
  assert.equal(
    grabTriggeredWhileBlocked,
    false,
    'Blocked > LIBERTY SUPLEX must NEVER trigger the suplex grab (confirmed blockable rush grab)'
  );
  assert.ok(
    blkSim.dummy.guardStamina < guardBefore,
    `Blocked > LIBERTY SUPLEX must drain opponent guard stamina (${guardBefore} -> ${blkSim.dummy.guardStamina})`
  );

  // 2. Unblocked contact -> grounded sprint -> overhead hoist -> heavy WWE German Suplex slam & 3.5s crater!
  const grabSim = new DojoSimulation();
  grabSim.selectFighter('american', true);
  grabSim.setPhase('playing');
  grabSim.player.x = 690;
  grabSim.dummy.x = 860;
  grabSim.player.facing = 1;
  const hpBefore = grabSim.dummy.hp;

  stepFrames(grabSim, 1, { skill1JustPressed: true });
  let sawGrabActive = false;
  let minVictimY: number = ARENA.FLOOR_Y;
  let sawCrater = false;
  let sawSuplexAudio = false;

  for (let f = 0; f < 190; f++) {
    stepFrames(grabSim, 1);
    if (grabSim.americanSuplexGrab.active) sawGrabActive = true;
    if (grabSim.dummy.y < minVictimY) minVictimY = grabSim.dummy.y;
    if (grabSim.americanSuplexCraters.some((c) => c.active && c.maxLife >= 3.4)) sawCrater = true;
    for (const s of grabSim.drainSounds()) {
      if (s.type === 'suplex_slam') sawSuplexAudio = true;
    }
  }

  assert.equal(sawGrabActive, true, 'Unblocked > LIBERTY SUPLEX rush must enter multi-phase WWE grab');
  assert.ok(
    ARENA.FLOOR_Y - minVictimY >= 60,
    `> LIBERTY SUPLEX must hoist opponent smoothly overhead, peak lift ${(ARENA.FLOOR_Y - minVictimY).toFixed(1)}px`
  );
  assert.equal(sawCrater, true, '> LIBERTY SUPLEX slam must spawn 3.5s fractured crater VFX');
  assert.equal(sawSuplexAudio, true, '> LIBERTY SUPLEX slam must emit suplex_slam audio');
  assert.ok(
    hpBefore - grabSim.dummy.hp >= COMBAT_TUNING.AMERICAN_SUPLEX_DAMAGE,
    `> LIBERTY SUPLEX must deal ${COMBAT_TUNING.AMERICAN_SUPLEX_DAMAGE} damage, dealt ${hpBefore - grabSim.dummy.hp}`
  );
});

test('The American: Base Skill 2 > STAR-SPANGLED SHIELD flies 650px, deflects enemy projectiles, hits opponent, and returns to hand', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('american', false);
  sim.setPhase('playing');
  sim.player.x = 560;
  sim.dummy.x = 1120;
  sim.player.facing = 1;
  sim.dummy.facing = -1;

  // Spawn an incoming enemy projectile heading straight toward The American
  const enemyProj = sim.projectiles[0];
  enemyProj.active = true;
  enemyProj.owner = 'opponent';
  enemyProj.kind = 'plasma_meteor';
  enemyProj.x = 800;
  enemyProj.y = ARENA.FLOOR_Y - 52;
  enemyProj.vx = -480;
  enemyProj.vy = 0;
  enemyProj.radius = 20;
  enemyProj.damage = 30;
  enemyProj.color = '#EF4444';
  enemyProj.coreColor = '#FFFFFF';
  enemyProj.life = 2.0;
  enemyProj.maxLife = 2.0;

  const oppHpBefore = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  stepFrames(sim, 8);
  assert.equal(sim.player.americanShieldOut, true, 'Throwing > STAR-SPANGLED SHIELD must set americanShieldOut=true');

  let maxShieldDist = 0;
  let sawDeflection = false;
  let sawReturnPhase = false;
  let sawShieldClang = false;

  for (let f = 0; f < 140; f++) {
    stepFrames(sim, 1);
    const sh = sim.americanShields.find((s) => s.active);
    if (sh) {
      maxShieldDist = Math.max(maxShieldDist, Math.abs(sh.x - sh.startX));
      if (sh.deflectedCount > 0) sawDeflection = true;
      if (sh.phase === 'arc_return') sawReturnPhase = true;
    }
    for (const s of sim.drainSounds()) {
      if (s.type === 'shield_clang') sawShieldClang = true;
    }
    if (!sim.player.americanShieldOut && sawReturnPhase) break;
  }

  assert.ok(maxShieldDist >= 420, `Shield must fly long range across arena, reached ${maxShieldDist.toFixed(0)}px`);
  assert.equal(sawDeflection, true, 'Shield must actively deflect incoming enemy projectiles');
  assert.equal(enemyProj.owner, 'player', 'Deflected enemy projectile must reverse ownership to player');
  assert.ok(enemyProj.vx > 0, 'Deflected enemy projectile must reverse horizontal velocity');
  assert.equal(sawReturnPhase, true, 'Shield must curve into arc_return phase');
  assert.equal(sawShieldClang, true, 'Shield deflection/hit must trigger shield_clang audio');
  assert.equal(sim.player.americanShieldOut, false, 'Shield must re-attach to The American when caught');
  assert.ok(sim.dummy.hp < oppHpBefore, 'Shield/deflected projectile must damage opponent');
});

test('The American: Unskippable 15.0s Awakening Cutscene spawns fireworks, spins up 6-barrel Minigun, fires 3 freedom_invert frames, then activates 10.0s Awakened Mode', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('american', true);
  sim.setPhase('playing');
  sim.player.energy = 100;

  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.equal(sim.awakeningCutsceneFighterId, 'american');
  assert.ok(
    sim.awakeningCutsceneDuration >= 14.95 && sim.awakeningCutsceneDuration <= 15.05,
    `The American cutscene duration must be full 15.0s, got ${sim.awakeningCutsceneDuration}`
  );
  assert.ok(sim.awakeningCutsceneTimer >= 14.9, 'Cutscene timer must start at 15.0s');

  // Verify Crimson stays 4.5s and Admin stays 5.0s (no regression on existing fighters)
  const crimsonCheck = new DojoSimulation();
  crimsonCheck.selectFighter('crimson', true);
  crimsonCheck.setPhase('playing');
  crimsonCheck.player.energy = 100;
  stepFrames(crimsonCheck, 1, { ultimateJustPressed: true });
  assert.equal(crimsonCheck.awakeningCutsceneDuration, COMBAT_TUNING.AWAKENING_CUTSCENE_DURATION);

  let sawFireworks = false;
  let sawMinigunSpinUp = false;
  let freedomInvertFlashes = 0;
  let prevFreedomFlash = false;
  let sawEagleScreech = false;
  let sawCrateImpact = false;

  for (let f = 0; f < 912; f++) {
    // Attempt inputs mid-cutscene to verify unskippable lock
    stepFrames(sim, 1, f === 120 ? { attackJustPressed: true, jumpJustPressed: true } : {});
    if (sim.americanFireworks.some((fw) => fw.active)) sawFireworks = true;
    if (sim.player.americanMinigunSpeed >= 0.75) sawMinigunSpinUp = true;
    const isFreedomFlash = sim.impactFlashFrames > 0 && sim.impactFlashMode === 'freedom_invert';
    if (isFreedomFlash && !prevFreedomFlash) freedomInvertFlashes += 1;
    prevFreedomFlash = isFreedomFlash;
    for (const s of sim.drainSounds()) {
      if (s.type === 'eagle_screech') sawEagleScreech = true;
      if (s.type === 'crate_impact') sawCrateImpact = true;
    }
  }

  assert.equal(sawFireworks, true, 'Act II must launch patriotic fireworks');
  assert.equal(sawEagleScreech, true, 'Act II spectral Bald Eagle must emit eagle_screech audio');
  assert.equal(sawCrateImpact, true, 'Act III orbital supply crate must emit crate_impact audio');
  assert.equal(sawMinigunSpinUp, true, 'Act IV must smoothly spin up 6-barrel Rotary Minigun');
  assert.ok(
    freedomInvertFlashes >= 3,
    `Act V FREEDOM DELIVERED slam must fire 3 freedom_invert impact frames, saw ${freedomInvertFlashes}`
  );
  assert.equal(sim.awakeningCutsceneTimer, 0, '15.0s Awakening cutscene must conclude cleanly');
  assert.ok(sim.player.awakeningTimer >= 9.5, 'The American must enter full 10.0s Awakened Mode after cutscene');
});

test('The American: Awakened M1 Rotary Minigun (+3.0s brass casings), > EAGLE AIRSTRIKE (1.55s call-in, 3 jets, 10 bombs, 4.0s plumes), and > NUCLEAR FREEDOM (1.65s call-in, 4.0s atomic cloud)', () => {
  // 1. Awakened M1 Rotary Minigun & bouncing 3.0s brass casings
  const mgSim = new DojoSimulation();
  mgSim.selectFighter('american', true);
  mgSim.setPhase('playing');
  mgSim.player.awakeningTimer = 10.0;
  mgSim.player.x = 680;
  mgSim.dummy.x = 890;
  const hpBeforeMg = mgSim.dummy.hp;

  let sawCasings = false;
  let sawMinigunAudio = false;
  for (let f = 0; f < 130; f++) {
    const inp = createEmptyInput();
    if (mgSim.comboCount < 4 && mgSim.player.action === 'idle' && mgSim.player.recoveryTimer <= 0) {
      inp.attackJustPressed = true;
    }
    mgSim.step(ARENA.FIXED_DT, inp);
    if (mgSim.americanCasings.some((c) => c.active && c.maxLife >= 2.9)) sawCasings = true;
    for (const s of mgSim.drainSounds()) {
      if (s.type === 'minigun_fire') sawMinigunAudio = true;
    }
  }
  assert.equal(sawCasings, true, 'Awakened M1 Rotary Minigun must eject 3.0s golden brass casings');
  assert.equal(sawMinigunAudio, true, 'Awakened M1 must trigger minigun_fire audio');
  assert.ok(mgSim.dummy.hp < hpBeforeMg, 'Awakened M1 Minigun streams must damage opponent');

  // 2. Awakened Skill 1: > EAGLE AIRSTRIKE (locked 1.55s tactical radio call-in, 3 jets, 10 rolling bombs, 4.0s fiery plumes)
  const airSim = new DojoSimulation();
  airSim.selectFighter('american', true);
  airSim.setPhase('playing');
  airSim.player.awakeningTimer = 10.0;
  airSim.player.x = 640;
  airSim.dummy.x = 960;
  const hpBeforeAir = airSim.dummy.hp;

  stepFrames(airSim, 1, { skill1JustPressed: true });
  assert.equal(airSim.player.americanCallInKind, 'airstrike', '> EAGLE AIRSTRIKE must lock into tactical radio call-in stance');
  assert.ok(airSim.player.actionDuration >= 1.5, 'Radio call-in stance must hold for ~1.55s');

  // Try moving during tactical call-in lock — player must remain locked in stance!
  const xAtCast = airSim.player.x;
  stepFrames(airSim, 10, { moveX: 1 });
  assert.ok(Math.abs(airSim.player.x - xAtCast) < 2, 'The American must remain locked in brief tactical call-in stance');

  let maxJets = 0;
  let maxBombs = 0;
  let sawDetonatedPlume = false;
  for (let f = 0; f < 240; f++) {
    stepFrames(airSim, 1);
    maxJets = Math.max(maxJets, airSim.americanJets.filter((j) => j.active).length);
    maxBombs = Math.max(maxBombs, airSim.americanBombPlumes.filter((b) => b.active).length);
    if (airSim.americanBombPlumes.some((b) => b.active && b.detonated && b.maxLife >= 3.9)) {
      sawDetonatedPlume = true;
    }
  }
  assert.equal(maxJets, 3, '> EAGLE AIRSTRIKE must summon 3 fighter jets');
  assert.equal(maxBombs, COMBAT_TUNING.AMERICAN_AIRSTRIKE_BOMB_COUNT, '> EAGLE AIRSTRIKE must drop 10 rolling bombs');
  assert.equal(sawDetonatedPlume, true, '> EAGLE AIRSTRIKE bombs must erupt into 4.0s fiery mushroom plumes');
  assert.ok(airSim.dummy.hp < hpBeforeAir, '> EAGLE AIRSTRIKE plumes must damage and juggle opponent');

  // 3. Awakened Skill 2: > NUCLEAR FREEDOM (locked 1.65s red briefcase call-in, ballistic missile -> 4.0s atomic mushroom cloud)
  const nukeSim = new DojoSimulation();
  nukeSim.selectFighter('american', true);
  nukeSim.setPhase('playing');
  nukeSim.player.awakeningTimer = 10.0;
  nukeSim.player.x = 640;
  nukeSim.dummy.x = 960;
  const hpBeforeNuke = nukeSim.dummy.hp;

  stepFrames(nukeSim, 1, { skill2JustPressed: true });
  assert.equal(nukeSim.player.americanCallInKind, 'nuke', '> NUCLEAR FREEDOM must lock into red briefcase call-in stance');

  let sawAtomicCloud = false;
  let sawNukeBoom = false;
  for (let f = 0; f < 160; f++) {
    stepFrames(nukeSim, 1);
    if (nukeSim.americanNukes.some((n) => n.active && n.detonated && n.maxLife >= 3.9)) {
      sawAtomicCloud = true;
    }
    for (const s of nukeSim.drainSounds()) {
      if (s.type === 'nuke_boom') sawNukeBoom = true;
    }
  }
  assert.equal(sawAtomicCloud, true, '> NUCLEAR FREEDOM must detonate into 4.0s colossal atomic mushroom cloud');
  assert.equal(sawNukeBoom, true, '> NUCLEAR FREEDOM detonation must emit nuke_boom audio');
  assert.ok(
    hpBeforeNuke - nukeSim.dummy.hp >= COMBAT_TUNING.AMERICAN_NUKE_DAMAGE,
    `> NUCLEAR FREEDOM must deal ${COMBAT_TUNING.AMERICAN_NUKE_DAMAGE} damage, dealt ${hpBeforeNuke - nukeSim.dummy.hp}`
  );
});

test('The American: Smart Bot symmetry and strict global VFX budgets (<= 120 particles, <= 30 decals) hold under peak Awakened stress', () => {
  const botSim = new DojoSimulation();
  botSim.setGameMode('bot');
  botSim.setBotDifficulty('aggressive');
  botSim.setBotFighterChoice('american');
  botSim.selectFighter('crimson', false);
  botSim.setPhase('playing');
  assert.equal(botSim.dummy.fighterId, 'american', 'Smart Bot must support playing The American symmetrically');

  // Stress test peak Awakened load: trigger Airstrike + Nuke + Minigun casings simultaneously
  botSim.dummy.awakeningTimer = 10.0;
  botSim.player.x = 980;
  botSim.dummy.x = 680;

  let maxParticles = 0;
  let maxDecals = 0;
  let botActed = false;
  for (let f = 0; f < 240; f++) {
    stepFrames(botSim, 1);
    if (botSim.dummy.action !== 'idle') botActed = true;
    maxParticles = Math.max(maxParticles, botSim.getActiveParticleCount());
    maxDecals = Math.max(maxDecals, botSim.getActiveDecalCount());
  }

  assert.equal(botActed, true, 'Smart Bot playing The American must actively fight using its kit');
  assert.ok(
    maxParticles <= COMBAT_TUNING.MAX_ACTIVE_PARTICLES,
    `Active particles must stay strictly <= 120 under peak load, saw ${maxParticles}`
  );
  assert.ok(
    maxDecals <= COMBAT_TUNING.MAX_PERSISTENT_DECALS,
    `Persistent decals must stay strictly <= 30 under peak load, saw ${maxDecals}`
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 10: SUPER STRENGTH (APEX BRAWLER -> ADRENALINE OVERDRIVE) TESTS 41–46
// ═══════════════════════════════════════════════════════════════════════════

test('Super Strength: Zero-teleport grounded physics & Base 3-hit heavy M1 combo (+150ms deeper hitstun, heavy guard drain, 75ms finisher hitstop, +6% Ult)', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('strength', true);
  sim.setPhase('playing');
  assert.equal(sim.player.maxHp, 1500, 'Super Strength must be balanced at 1500 HP');

  sim.player.x = 760;
  sim.dummy.x = 850;
  sim.player.energy = 0;

  let maxDeltaX = 0;
  let prevX = sim.player.x;
  let maxHitstunSeen = 0;
  let maxHitstopSeen = 0;
  let energyBeforeFinisher = 0;

  for (let f = 0; f < 160; f++) {
    const inp = createEmptyInput();
    if (sim.comboCount < 3 && (sim.player.action === 'idle' || sim.player.comboWindowTimer > 0)) {
      inp.attackJustPressed = true;
    }
    if (sim.comboCount === 2 && energyBeforeFinisher === 0) {
      energyBeforeFinisher = sim.player.energy;
    }
    sim.step(ARENA.FIXED_DT, inp);
    maxDeltaX = Math.max(maxDeltaX, Math.abs(sim.player.x - prevX));
    prevX = sim.player.x;
    maxHitstunSeen = Math.max(maxHitstunSeen, sim.dummy.hitstunTimer);
    maxHitstopSeen = Math.max(maxHitstopSeen, sim.hitstopTimer);
    assert.equal(sim.dummy.suspendedTimer, 0, 'Super Strength M1 hits must NEVER suspend or freeze victim mid-air');
  }

  assert.ok(maxDeltaX <= 30, `Super Strength must never teleport during M1 combo, saw max |Δx|=${maxDeltaX.toFixed(1)}px`);
  assert.ok(sim.comboCount >= 3, `Super Strength must land full 3-hit heavy M1 combo, got ${sim.comboCount}`);
  assert.ok(maxHitstunSeen >= 0.45, `Super Strength M1 must inflict deeper hitstun (+150ms), saw ${maxHitstunSeen.toFixed(3)}s`);
  assert.ok(
    maxHitstopSeen >= COMBAT_TUNING.STRENGTH_FINISHER_HITSTOP - 0.005,
    `Double-Axe Handle finisher must trigger 75ms hitstop, saw ${(maxHitstopSeen * 1000).toFixed(1)}ms`
  );
  assert.ok(
    sim.player.energy - energyBeforeFinisher >= COMBAT_TUNING.STRENGTH_FINISHER_ENERGY,
    `Double-Axe Handle finisher must award +6% Ult energy, delta=${sim.player.energy - energyBeforeFinisher}`
  );

  // Verify continuous parabolic gravity (2400 px/s^2) pulls launched victim cleanly down to floor with landing dust (NO floating!)
  const gravSim = new DojoSimulation();
  gravSim.selectFighter('strength', true);
  gravSim.setPhase('playing');
  gravSim.dummy.x = 850;
  gravSim.dummy.y = ARENA.FLOOR_Y - 120;
  gravSim.dummy.vy = -120;
  gravSim.dummy.grounded = false;
  gravSim.dummy.strengthHeavyGravity = true;
  const vy0 = gravSim.dummy.vy;
  stepFrames(gravSim, 1);
  const dv = gravSim.dummy.vy - vy0;
  assert.ok(
    Math.abs(dv - COMBAT_TUNING.STRENGTH_GRAVITY * ARENA.FIXED_DT) < 4,
    `Super Strength knockback must integrate at 2400 px/s^2 continuous gravity (expected Δvy=${(COMBAT_TUNING.STRENGTH_GRAVITY * ARENA.FIXED_DT).toFixed(1)}, got ${dv.toFixed(1)})`
  );
  stepFrames(gravSim, 45);
  assert.equal(gravSim.dummy.grounded, true, 'Victim launched by Super Strength must fall cleanly back to groundY');
  assert.equal(gravSim.dummy.y, ARENA.FLOOR_Y, 'Victim must settle exactly on ARENA.FLOOR_Y');
  assert.equal(gravSim.dummy.strengthHeavyGravity, false, 'strengthHeavyGravity flag must reset upon floor touchdown');

  // Verify heavy guard damage against blocking opponent (30 guard stamina on M1 hit 1)
  const blkSim = new DojoSimulation();
  blkSim.setGameMode('bot');
  blkSim.setBotFighterChoice('crimson');
  blkSim.selectFighter('strength', false);
  blkSim.setPhase('playing');
  blkSim.player.x = 760;
  blkSim.dummy.x = 845;
  blkSim.player.facing = 1;
  blkSim.dummy.facing = -1;
  blkSim.dummy.action = 'block';
  blkSim.dummy.guardStamina = 100;
  const guardBefore = blkSim.dummy.guardStamina;
  stepFrames(blkSim, 1, { attackJustPressed: true });
  for (let f = 0; f < 26; f++) {
    blkSim.dummy.action = 'block';
    blkSim.dummy.guardBrokenTimer = 0;
    stepFrames(blkSim, 1);
  }
  const guardDrained = guardBefore - blkSim.dummy.guardStamina;
  assert.ok(
    guardDrained >= COMBAT_TUNING.STRENGTH_GUARD_COST_M1 - 2,
    `Super Strength heavy M1 must drain ~30 guard stamina on block, drained ${guardDrained.toFixed(1)}`
  );
});

test('Super Strength: > SKULL-CRUSHER KNEE is blockable (heavy guard drain + pushback) and triggers contact-locked sprint grab + 0.45s 0.2x slow-mo body-mapped X-Ray knee when unblocked', () => {
  // 1. Blocked case: opponent holds block -> drains 42 guard stamina, pushes back, NO grapple triggered
  const blockedSim = new DojoSimulation();
  blockedSim.setGameMode('bot');
  blockedSim.setBotFighterChoice('crimson');
  blockedSim.selectFighter('strength', false);
  blockedSim.setPhase('playing');
  blockedSim.player.x = 640;
  blockedSim.dummy.x = 840;
  blockedSim.player.facing = 1;
  blockedSim.dummy.facing = -1;
  blockedSim.dummy.action = 'block';
  blockedSim.dummy.guardStamina = 100;
  const guardBefore = blockedSim.dummy.guardStamina;

  stepFrames(blockedSim, 1, { skill1JustPressed: true });
  let sawGrabWhenBlocked = false;
  let maxPushbackVx = 0;
  for (let f = 0; f < 85; f++) {
    blockedSim.dummy.action = 'block';
    blockedSim.dummy.guardBrokenTimer = 0;
    stepFrames(blockedSim, 1);
    maxPushbackVx = Math.max(maxPushbackVx, blockedSim.dummy.vx);
    if (blockedSim.strengthKneeGrab.active) sawGrabWhenBlocked = true;
  }

  assert.equal(sawGrabWhenBlocked, false, '> SKULL-CRUSHER KNEE must be blockable and NOT initiate grapple against Block');
  assert.ok(
    guardBefore - blockedSim.dummy.guardStamina >= COMBAT_TUNING.STRENGTH_KNEE_GUARD_DRAIN - 5,
    `Blocked > SKULL-CRUSHER KNEE must drain heavy guard stamina (${COMBAT_TUNING.STRENGTH_KNEE_GUARD_DRAIN}), drained ${(guardBefore - blockedSim.dummy.guardStamina).toFixed(1)}`
  );
  assert.ok(
    maxPushbackVx >= 300,
    `Blocked > SKULL-CRUSHER KNEE must push blocking opponent back firmly (maxPushbackVx=${maxPushbackVx.toFixed(1)})`
  );

  // 2. Unblocked case: physical sprint -> exact contact lock -> 0.45s slow-mo X-Ray -> steep upward launch (vy=-950, vx=280) -> 2600 px/s^2 head-first floor crater slam & -320 px/s bounce!
  const sim = new DojoSimulation();
  sim.selectFighter('strength', true);
  sim.setPhase('playing');
  sim.player.x = 600;
  sim.dummy.x = 880;
  const hpBefore = sim.dummy.hp;

  stepFrames(sim, 1, { skill1JustPressed: true });
  let maxDeltaX = 0;
  let prevX = sim.player.x;
  let sawKneeGrab = false;
  let sawSlowMo = false;
  let sawKneeXRay = false;
  let xrayMappedToOpponent = false;
  let minContactDx = Infinity;
  let sawBoneCrack = false;
  let sawLaunchVel = false;
  let launchVxSeen = 0;
  let launchVySeen = 0;
  let minVictimY: number = ARENA.FLOOR_Y;
  let saw2600Gravity = false;
  let maxDescentTumble = 0;
  let sawFloorCrater = false;
  let sawRockDebris = false;
  let sawStoneSlamSfx = false;
  let sawFloorBounce = false;
  let prevPending = false;
  let prevVy = 0;

  for (let f = 0; f < 260; f++) {
    const wasLaunchDone = sim.strengthKneeGrab.launchDone;
    stepFrames(sim, 1);
    maxDeltaX = Math.max(maxDeltaX, Math.abs(sim.player.x - prevX));
    prevX = sim.player.x;
    if (sim.strengthKneeGrab.active) {
      sawKneeGrab = true;
      minContactDx = Math.min(minContactDx, Math.abs(sim.player.x - sim.dummy.x));
    }
    if (!wasLaunchDone && sim.strengthKneeGrab.launchDone) {
      sawLaunchVel = true;
      launchVxSeen = sim.dummy.vx;
      launchVySeen = sim.dummy.vy - COMBAT_TUNING.STRENGTH_KNEE_SLAM_GRAVITY * ARENA.FIXED_DT;
    }
    if (sim.dummy.strengthKneeSlamPending) {
      minVictimY = Math.min(minVictimY, sim.dummy.y);
      if (prevPending && !sim.dummy.grounded) {
        const dv = sim.dummy.vy - prevVy;
        if (Math.abs(dv - COMBAT_TUNING.STRENGTH_KNEE_SLAM_GRAVITY * ARENA.FIXED_DT) < 4) {
          saw2600Gravity = true;
        }
      }
      if (sim.dummy.vy > 200) {
        maxDescentTumble = Math.max(maxDescentTumble, Math.abs(sim.dummy.tumbleAngle));
      }
    }
    if (prevPending && !sim.dummy.strengthKneeSlamPending) {
      // Exact frame of head-first floor slam!
      if (Math.abs(sim.dummy.vy - COMBAT_TUNING.STRENGTH_KNEE_FLOOR_BOUNCE_VY) < 5 && !sim.dummy.grounded) {
        sawFloorBounce = true;
      }
      if (sim.stoneCracks.some((c) => c.active && c.surface === 'floor')) sawFloorCrater = true;
      if (sim.rockDebris.some((r) => r.active)) sawRockDebris = true;
    }
    prevPending = sim.dummy.strengthKneeSlamPending;
    prevVy = sim.dummy.vy;

    if (sim.timeScale <= 0.25) sawSlowMo = true;
    if (sim.strengthXRay.active && sim.strengthXRay.kind === 'knee_skull_rib') {
      sawKneeXRay = true;
      if (sim.strengthXRay.targetSlot === 'opponent') xrayMappedToOpponent = true;
    }
    for (const s of sim.drainSounds()) {
      if (s.type === 'bone_crack') sawBoneCrack = true;
      if (s.type === 'stone_slam') sawStoneSlamSfx = true;
    }
  }

  assert.ok(maxDeltaX <= 30, `> SKULL-CRUSHER KNEE sprint must move physically with zero teleports, saw |Δx|=${maxDeltaX.toFixed(1)}px`);
  assert.equal(sawKneeGrab, true, 'Unblocked > SKULL-CRUSHER KNEE must trigger synchronized head-grab knee sequence');
  assert.ok(minContactDx <= 36, `> SKULL-CRUSHER KNEE must lock attacker right against victim torso, saw minDx=${minContactDx.toFixed(1)}px`);
  assert.equal(sawSlowMo, true, '> SKULL-CRUSHER KNEE must activate 0.2x cinematic slow-motion on knee impact');
  assert.equal(sawKneeXRay, true, '> SKULL-CRUSHER KNEE must display body-mapped knee_skull_rib X-Ray');
  assert.equal(xrayMappedToOpponent, true, '> SKULL-CRUSHER KNEE X-Ray must map 1:1 onto opponent targetSlot');
  assert.equal(sawBoneCrack, true, '> SKULL-CRUSHER KNEE must emit bone_crack SFX');
  assert.equal(sawLaunchVel, true, '> SKULL-CRUSHER KNEE must trigger steep upward launch after knee impact');
  assert.ok(
    Math.abs(launchVxSeen - 280) < 5 && Math.abs(launchVySeen - -950) < 5,
    `> SKULL-CRUSHER KNEE launch must set vx=280*facing & vy=-950, saw vx=${launchVxSeen.toFixed(1)}, vy=${launchVySeen.toFixed(1)}`
  );
  assert.ok(
    ARENA.FLOOR_Y - minVictimY >= 150,
    `> SKULL-CRUSHER KNEE victim must arc steeply into the air (>=150px), reached ${(ARENA.FLOOR_Y - minVictimY).toFixed(1)}px`
  );
  assert.equal(saw2600Gravity, true, '> SKULL-CRUSHER KNEE airborne arc must accelerate downward under g=2600 px/s^2');
  assert.ok(
    maxDescentTumble >= Math.PI * 0.65,
    `> SKULL-CRUSHER KNEE victim must pitch head-first on descent, saw ${(maxDescentTumble * 180 / Math.PI).toFixed(1)}deg`
  );
  assert.equal(sawFloorCrater, true, '> SKULL-CRUSHER KNEE head-first landing must crack a floor crater');
  assert.equal(sawRockDebris, true, '> SKULL-CRUSHER KNEE head-first landing must erupt flying rock debris');
  assert.equal(sawStoneSlamSfx, true, '> SKULL-CRUSHER KNEE head-first landing must emit stone_slam audio');
  assert.equal(sawFloorBounce, true, '> SKULL-CRUSHER KNEE head-first landing must trigger brief floor bounce (vy=-320 px/s)');
  assert.equal(sim.dummy.grounded, true, '> SKULL-CRUSHER KNEE victim must settle cleanly onto floor after bounce');
  assert.ok(sim.dummy.hp < hpBefore, '> SKULL-CRUSHER KNEE must deal full knee-strike damage');
});

test('Super Strength: > UNSTOPPABLE BULLDOZER grants Super Armor (tanks light hit without hitstun), drags opponent across floor, launches uppercut, and leaves 4.5s floor cracks', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('strength', true);
  sim.setPhase('playing');
  sim.player.x = 640;
  sim.dummy.x = 820;
  const oppHpBefore = sim.dummy.hp;

  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.ok(sim.player.superArmorTimer > 0, '> UNSTOPPABLE BULLDOZER must activate Super Armor immediately on brace');

  // Advance past 0.50s crouch-brace into the Super Armor physical charge!
  stepFrames(sim, 34);
  assert.ok(sim.player.superArmorTimer > 0, '> UNSTOPPABLE BULLDOZER must retain Super Armor during charge');
  // Simulate an incoming light counter-hit from opponent while Super Armor is active
  const simAny = sim as unknown as {
    applyHit: (
      attacker: typeof sim.dummy,
      defender: typeof sim.player,
      opts: {
        damage: number;
        knockbackX: number;
        knockbackY: number;
        energyGain: number;
        hitstop: number;
        isHeavy: boolean;
        isFinisher: boolean;
        piercesBlock: boolean;
        impactX: number;
        impactY: number;
        slashAngle: number;
      }
    ) => void;
  };
  const playerHpBeforeArmorHit = sim.player.hp;
  simAny.applyHit(sim.dummy, sim.player, {
    damage: 24,
    knockbackX: -200,
    knockbackY: 0,
    energyGain: 2,
    hitstop: 0.04,
    isHeavy: false,
    isFinisher: false,
    piercesBlock: false,
    impactX: sim.player.x,
    impactY: sim.player.y - 54,
    slashAngle: 0,
  });
  assert.notEqual(sim.player.action, 'hurt', 'Super Armor must prevent Super Strength from entering hurt hitstun during Bulldozer charge');
  assert.equal(sim.player.hitstunTimer, 0, 'Super Armor must keep hitstunTimer at 0 when tanking a light attack');
  assert.ok(sim.player.hp < playerHpBeforeArmorHit, 'Super Armor still takes reduced chip damage while plowing forward');

  let sawBulldozerDrag = false;
  let sawGroundDragSfx = false;
  let maxDeltaX = 0;
  let prevX = sim.player.x;

  for (let f = 0; f < 220; f++) {
    stepFrames(sim, 1);
    maxDeltaX = Math.max(maxDeltaX, Math.abs(sim.player.x - prevX));
    prevX = sim.player.x;
    if (sim.strengthBulldozer.active) sawBulldozerDrag = true;
    for (const s of sim.drainSounds()) {
      if (s.type === 'ground_drag') sawGroundDragSfx = true;
    }
  }

  assert.ok(maxDeltaX <= 32, `> UNSTOPPABLE BULLDOZER must run physically without teleporting, saw |Δx|=${maxDeltaX.toFixed(1)}px`);
  assert.equal(sawBulldozerDrag, true, '> UNSTOPPABLE BULLDOZER must physically drag opponent on contact');
  assert.equal(sawGroundDragSfx, true, '> UNSTOPPABLE BULLDOZER must emit ground_drag SFX');
  assert.ok(sim.dummy.hp < oppHpBefore, '> UNSTOPPABLE BULLDOZER drag + uppercut must damage opponent');
  assert.ok(
    sim.stoneCracks.some((c) => c.active),
    '> UNSTOPPABLE BULLDOZER launch must leave lingering cracked floor decals'
  );
});

test('Super Strength: Unskippable 10.0s ADRENALINE OVERDRIVE Awakening cutscene plays Acts I-III (body-mapped heart_adrenaline X-Ray on actor torso, heartbeat_thump, adrenaline_roar, neck_crack) and activates 10.0s Awakened Mode', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('strength', true);
  sim.setPhase('playing');
  sim.player.energy = 100;

  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.equal(sim.awakeningCutsceneFighterId, 'strength');
  assert.ok(
    sim.awakeningCutsceneDuration >= 9.95 && sim.awakeningCutsceneDuration <= 10.05,
    `Super Strength cutscene must be full 10.0s, got ${sim.awakeningCutsceneDuration}`
  );

  let sawHeartXRay = false;
  let heartMappedToPlayer = false;
  let heartbeats = 0;
  let sawRoar = false;
  let sawNeckCrack = false;
  let maxAdrenaline = 0;

  for (let f = 0; f < 612; f++) {
    // Attempt combat interrupts mid-cutscene to verify unskippable lock
    stepFrames(sim, 1, f === 100 ? { attackJustPressed: true, jumpJustPressed: true, skill1JustPressed: true } : {});
    if (sim.strengthXRay.active && sim.strengthXRay.kind === 'heart_adrenaline') {
      sawHeartXRay = true;
      if (sim.strengthXRay.targetSlot === 'player') heartMappedToPlayer = true;
    }
    maxAdrenaline = Math.max(maxAdrenaline, sim.player.strengthAdrenalineLevel);
    for (const s of sim.drainSounds()) {
      if (s.type === 'heartbeat_thump') heartbeats += 1;
      if (s.type === 'adrenaline_roar') sawRoar = true;
      if (s.type === 'neck_crack') sawNeckCrack = true;
    }
  }

  assert.equal(sawHeartXRay, true, 'Act II must display body-mapped heart_adrenaline chest X-Ray');
  assert.equal(heartMappedToPlayer, true, 'Act II heart_adrenaline X-Ray must map 1:1 onto Super Strength torso (targetSlot=player)');
  assert.ok(heartbeats >= 4, `Act II must pulse accelerating heartbeat_thump audio, heard ${heartbeats}`);
  assert.equal(sawRoar, true, 'Act III must unleash adrenaline_roar shockwave');
  assert.equal(sawNeckCrack, true, 'Act III must conclude with crisp neck_crack SFX');
  assert.ok(maxAdrenaline >= 0.9, `Adrenaline vein level must surge to 1.0, reached ${maxAdrenaline.toFixed(2)}`);
  assert.equal(sim.awakeningCutsceneTimer, 0, '10.0s Awakening cutscene must conclude cleanly');
  assert.ok(sim.player.awakeningTimer >= 9.5, 'Super Strength must enter full 10.0s Awakened Mode after cutscene');
});

test('Super Strength: Awakened 4-hit Savage Fury, blockable > SAVAGE RAGDOLL (3-slam), and reworked 6.5s block-piercing > APEX DEVASTATION (matched airborne knee, grounded 45px Act II coil, direct fist-to-head Act III skull impact, paused awakeningTimer)', () => {
  // 1. Awakened 4-hit Savage Fury M1 combo
  const m1Sim = new DojoSimulation();
  m1Sim.selectFighter('strength', true);
  m1Sim.setPhase('playing');
  m1Sim.player.awakeningTimer = 10.0;
  m1Sim.player.x = 760;
  m1Sim.dummy.x = 855;
  for (let f = 0; f < 170; f++) {
    const inp = createEmptyInput();
    if (m1Sim.comboCount < 4 && (m1Sim.player.action === 'idle' || m1Sim.player.comboWindowTimer > 0)) {
      inp.attackJustPressed = true;
    }
    m1Sim.step(ARENA.FIXED_DT, inp);
  }
  assert.ok(m1Sim.comboCount >= 4, `Awakened Super Strength must land full 4-hit Savage Fury combo, got ${m1Sim.comboCount}`);

  // 2. Awakened Skill 1: > SAVAGE RAGDOLL — blockable against holding Block, 3-slam grapple when unblocked
  const ragBlocked = new DojoSimulation();
  ragBlocked.setGameMode('bot');
  ragBlocked.setBotFighterChoice('crimson');
  ragBlocked.selectFighter('strength', false);
  ragBlocked.setPhase('playing');
  ragBlocked.player.awakeningTimer = 10.0;
  ragBlocked.player.x = 640;
  ragBlocked.dummy.x = 840;
  ragBlocked.player.facing = 1;
  ragBlocked.dummy.facing = -1;
  ragBlocked.dummy.action = 'block';
  ragBlocked.dummy.guardStamina = 100;
  stepFrames(ragBlocked, 1, { skill1JustPressed: true });
  let ragGrabWhileBlocked = false;
  for (let f = 0; f < 65; f++) {
    ragBlocked.dummy.action = 'block';
    ragBlocked.dummy.guardBrokenTimer = 0;
    stepFrames(ragBlocked, 1);
    if (ragBlocked.strengthRagdoll.active) ragGrabWhileBlocked = true;
  }
  assert.equal(ragGrabWhileBlocked, false, '> SAVAGE RAGDOLL must be blockable against holding Block');

  const ragSim = new DojoSimulation();
  ragSim.selectFighter('strength', true);
  ragSim.setPhase('playing');
  ragSim.player.awakeningTimer = 10.0;
  ragSim.player.x = 640;
  ragSim.dummy.x = 880;
  const hpBeforeRag = ragSim.dummy.hp;
  stepFrames(ragSim, 1, { skill1JustPressed: true });
  let sawRagdoll = false;
  let ragSlams = 0;
  let sawRagXRay = false;
  for (let f = 0; f < 260; f++) {
    stepFrames(ragSim, 1);
    if (ragSim.strengthRagdoll.active) sawRagdoll = true;
    if (ragSim.strengthXRay.active && ragSim.strengthXRay.kind === 'ragdoll_crack') sawRagXRay = true;
    for (const s of ragSim.drainSounds()) {
      if (s.type === 'ragdoll_slam') ragSlams += 1;
    }
  }
  assert.equal(sawRagdoll, true, 'Unblocked > SAVAGE RAGDOLL must initiate 3-slam ankle grapple');
  assert.ok(ragSlams >= 3, `> SAVAGE RAGDOLL must slam opponent 3 times, heard ${ragSlams} ragdoll_slam events`);
  assert.equal(sawRagXRay, true, '> SAVAGE RAGDOLL must flash body-mapped ragdoll_crack X-Ray on slams');
  assert.ok(ragSim.dummy.hp < hpBeforeRag, '> SAVAGE RAGDOLL must deal heavy slam damage');

  // 3. Awakened Skill 2: Reworked 6.5s > APEX DEVASTATION — PIERCES BLOCK + PAUSES awakeningTimer + strict contact sync!
  const devSim = new DojoSimulation();
  devSim.setGameMode('bot');
  devSim.setBotFighterChoice('crimson');
  devSim.selectFighter('strength', false);
  devSim.setPhase('playing');
  devSim.player.awakeningTimer = 8.0;
  devSim.player.x = 640;
  devSim.dummy.x = 840;
  devSim.player.facing = 1;
  devSim.dummy.facing = -1;
  devSim.dummy.action = 'block';
  devSim.dummy.guardStamina = 100;
  const hpBeforeDev = devSim.dummy.hp;

  stepFrames(devSim, 1, { skill2JustPressed: true });
  let sawDevastation = false;
  let devDuration = 0;
  let awakeningTimerAtGrabStart = 0;
  let awakeningTimerAtGrabEnd = 0;
  let sawApexRibsXRay = false;
  let ribsMappedToOpp = false;
  let act1KneeHeightDiff = Infinity;
  let act2VictimGrounded = false;
  let act2SpacingPx = Infinity;
  let sawAirTears = false;
  let apexBwFlashes = 0;
  let prevApexBw = false;
  let sawApexSkullXRay = false;
  let skullMappedToOpp = false;
  let minFistToHeadDist = Infinity;
  let sawApexBoom = false;
  let maxDeltaX = 0;
  let prevX = devSim.player.x;

  for (let f = 0; f < 520; f++) {
    if (!devSim.strengthDevastation.active && f < 40) {
      devSim.dummy.action = 'block';
      devSim.dummy.guardBrokenTimer = 0;
    }
    stepFrames(devSim, 1);
    maxDeltaX = Math.max(maxDeltaX, Math.abs(devSim.player.x - prevX));
    prevX = devSim.player.x;
    if (devSim.strengthDevastation.active) {
      const t = devSim.strengthDevastation.timer;
      if (!sawDevastation) {
        sawDevastation = true;
        devDuration = devSim.strengthDevastation.duration;
        awakeningTimerAtGrabStart = devSim.player.awakeningTimer;
      }
      awakeningTimerAtGrabEnd = devSim.player.awakeningTimer;

      // Act I airborne matched-height knee check
      if (t >= 0.42 && t <= 1.0) {
        act1KneeHeightDiff = Math.min(act1KneeHeightDiff, Math.abs(devSim.player.y - devSim.dummy.y));
      }
      // Act II grounded spacing check (NEVER floating!)
      if (t >= 2.5 && t <= 4.3) {
        if (devSim.dummy.y >= ARENA.FLOOR_Y - 1 && devSim.player.y >= ARENA.FLOOR_Y - 1) {
          act2VictimGrounded = true;
          act2SpacingPx = Math.min(act2SpacingPx, Math.abs(devSim.player.x - devSim.dummy.x));
        }
      }
      // Act III direct fist-to-head contact check!
      if (t >= 4.8 && t <= 5.4) {
        const dHead = Math.hypot(
          devSim.playerPose.handR.x - devSim.dummyPose.head.x,
          devSim.playerPose.handR.y - devSim.dummyPose.head.y
        );
        minFistToHeadDist = Math.min(minFistToHeadDist, dHead);
      }
    }
    if (devSim.strengthXRay.active && devSim.strengthXRay.kind === 'apex_ribs') {
      sawApexRibsXRay = true;
      if (devSim.strengthXRay.targetSlot === 'opponent') ribsMappedToOpp = true;
    }
    if (devSim.strengthXRay.active && devSim.strengthXRay.kind === 'apex_skull') {
      sawApexSkullXRay = true;
      if (devSim.strengthXRay.targetSlot === 'opponent') skullMappedToOpp = true;
    }
    if (devSim.strengthAirTears.some((at) => at.active)) sawAirTears = true;
    const isApexBw = devSim.impactFlashFrames > 0 && devSim.impactFlashMode === 'apex_bw';
    if (isApexBw && !prevApexBw) apexBwFlashes += 1;
    prevApexBw = isApexBw;
    for (const s of devSim.drainSounds()) {
      if (s.type === 'apex_boom') sawApexBoom = true;
    }
  }

  assert.ok(maxDeltaX <= 36, `> APEX DEVASTATION sprint must move physically with zero teleports, saw |Δx|=${maxDeltaX.toFixed(1)}px`);
  assert.equal(sawDevastation, true, '> APEX DEVASTATION must PIERCE standard block and trigger 6.5s cinematic finisher');
  assert.equal(devDuration, COMBAT_TUNING.STRENGTH_APEX_FINISHER_DURATION, 'Reworked > APEX DEVASTATION must be 6.5s');
  assert.ok(
    Math.abs(awakeningTimerAtGrabStart - awakeningTimerAtGrabEnd) < 0.05,
    `Awakening timer must PAUSE during 6.5s > APEX DEVASTATION finisher (start=${awakeningTimerAtGrabStart.toFixed(2)}s, end=${awakeningTimerAtGrabEnd.toFixed(2)}s)`
  );
  assert.equal(sawApexRibsXRay, true, 'Act I of > APEX DEVASTATION must trigger body-mapped apex_ribs X-Ray');
  assert.equal(ribsMappedToOpp, true, 'Act I apex_ribs X-Ray must map 1:1 onto opponent targetSlot');
  assert.ok(act1KneeHeightDiff <= 18, `Act I airborne knee must match victim height, saw Δy=${act1KneeHeightDiff.toFixed(1)}px`);
  assert.equal(act2VictimGrounded, true, 'Act II victim and attacker MUST both stand grounded on floorY (zero mid-air floating!)');
  assert.ok(act2SpacingPx <= 56, `Act II fist coil must stand ~45px beside victim, saw ${act2SpacingPx.toFixed(1)}px`);
  assert.equal(sawAirTears, true, 'Act II of > APEX DEVASTATION must spawn razor-thin knuckle spatial air-tears');
  assert.ok(apexBwFlashes >= 3, `Act III of > APEX DEVASTATION must flash 3 stark apex_bw impact frames, saw ${apexBwFlashes}`);
  assert.equal(sawApexSkullXRay, true, 'Act III of > APEX DEVASTATION must display body-mapped apex_skull X-Ray');
  assert.equal(skullMappedToOpp, true, 'Act III apex_skull X-Ray must map 1:1 onto opponent targetSlot');
  assert.ok(
    minFistToHeadDist <= 12,
    `Act III fist MUST physically bury into victimPose.head (<=12px), saw minDist=${minFistToHeadDist.toFixed(1)}px`
  );
  assert.equal(sawApexBoom, true, 'Act III of > APEX DEVASTATION must emit apex_boom audio');
  assert.ok(
    hpBeforeDev - devSim.dummy.hp >= COMBAT_TUNING.STRENGTH_APEX_KICK_DAMAGE + COMBAT_TUNING.STRENGTH_APEX_SKULL_DAMAGE,
    `> APEX DEVASTATION must deal balanced cinematic finisher damage (>= 110), dealt ${hpBeforeDev - devSim.dummy.hp}`
  );
});

test('Super Strength: Smart Bot symmetry and strict global VFX budgets (<= 120 particles, <= 30 decals) hold under peak Awakened stress', () => {
  const botSim = new DojoSimulation();
  botSim.setGameMode('bot');
  botSim.setBotDifficulty('aggressive');
  botSim.setBotFighterChoice('strength');
  botSim.selectFighter('crimson', false);
  botSim.setPhase('playing');
  assert.equal(botSim.dummy.fighterId, 'strength', 'Smart Bot must support playing Super Strength symmetrically');

  botSim.dummy.awakeningTimer = 10.0;
  botSim.player.x = 880;
  botSim.dummy.x = 680;

  let maxParticles = 0;
  let maxDecals = 0;
  let botActed = false;
  for (let f = 0; f < 260; f++) {
    stepFrames(botSim, 1);
    if (botSim.dummy.action !== 'idle') botActed = true;
    maxParticles = Math.max(maxParticles, botSim.getActiveParticleCount());
    maxDecals = Math.max(maxDecals, botSim.getActiveDecalCount());
  }

  assert.equal(botActed, true, 'Smart Bot playing Super Strength must actively fight using its kit');
  assert.ok(
    maxParticles <= COMBAT_TUNING.MAX_ACTIVE_PARTICLES,
    `Active particles must stay strictly <= 120 under peak load, saw ${maxParticles}`
  );
  assert.ok(
    maxDecals <= COMBAT_TUNING.MAX_PERSISTENT_DECALS,
    `Persistent decals must stay strictly <= 30 under peak load, saw ${maxDecals}`
  );
});

test('Training Admin Panel: No Cooldown, Infinite Awakening, Separate P1/Dummy God Mode, and Max Resource', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('admin', true);
  sim.setPhase('playing');

  // 1. No Cooldown zeroes cooldowns immediately and keeps them at 0 after casting skills
  sim.setTrainingNoCooldown(true);
  sim.player.skill1Cooldown = 6;
  sim.player.dashCooldown = 2;
  stepFrames(sim, 2);
  assert.equal(sim.player.skill1Cooldown, 0, 'No Cooldown must zero Skill 1 cooldown');
  assert.equal(sim.player.dashCooldown, 0, 'No Cooldown must zero Dash cooldown');

  // 2. Infinite Awakening locks Awakening timer and keeps Ult energy at 100%
  sim.setTrainingInfiniteAwakening(true);
  sim.player.awakeningTimer = 10.0;
  sim.player.energy = 10;
  stepFrames(sim, 60);
  assert.equal(sim.player.energy, sim.player.maxEnergy, 'Infinite Awakening must keep energy at 100%');
  assert.equal(
    sim.player.awakeningTimer,
    COMBAT_TUNING.AWAKENING_DURATION,
    'Infinite Awakening must lock Awakening timer at full duration'
  );

  // 3. Max Resource fills 4/4 Terminal Blocks for The Admin + full Ult & Guard for both slots
  sim.setTrainingDummyFighter('admin');
  sim.player.adminBlocks = 0;
  sim.dummy.adminBlocks = 1;
  sim.player.guardStamina = 12;
  sim.fillMaxResources();
  assert.equal(sim.player.adminBlocks, 4, 'Max Resource must fill P1 Admin blocks to 4/4');
  assert.equal(sim.dummy.adminBlocks, 4, 'Max Resource must fill Dummy Admin blocks to 4/4');
  assert.equal(sim.player.guardStamina, sim.player.maxGuardStamina, 'Max Resource must refill Guard stamina');

  // 4. Separate P1 God Mode vs Dummy God Mode lethal auto-heal
  sim.setTrainingP1GodMode(true);
  sim.setTrainingDummyGodMode(true);
  sim.player.hp = 10;
  sim.dummy.hp = 5;
  sim.dummy.healDelayTimer = 5;
  sim.player.x = 740;
  sim.dummy.x = 810;
  // Hit Dummy with lethal damage -> Dummy God Mode auto-heals back to maxHp!
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 14);
  assert.equal(
    sim.dummy.hp,
    sim.dummy.maxHp,
    'Dummy God Mode must prevent HP < 1 and auto-heal Dummy on lethal hit'
  );

  // Turning Dummy God Mode OFF allows Dummy HP to drop to 0 on a lethal hit
  sim.setTrainingDummyGodMode(false);
  sim.dummy.hp = 5;
  sim.dummy.healDelayTimer = 5;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  sim.player.x = 740;
  sim.dummy.x = 810;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 14);
  assert.equal(sim.dummy.hp, 0, 'With Dummy God Mode OFF, lethal hit must drop Dummy HP to 0');

  // P1 God Mode auto-heals P1 when Dummy deals lethal hit
  sim.setTrainingDummyBehavior('spam-m1');
  sim.player.hp = 5;
  sim.player.x = 740;
  sim.dummy.x = 810;
  sim.dummy.facing = -1;
  sim.dummy.action = 'idle';
  sim.dummy.hitstunTimer = 0;
  stepFrames(sim, 24);
  assert.ok(sim.player.hp >= 1, 'P1 God Mode must never allow P1 HP to drop below 1');
});

test('Training Admin Panel: Dummy Fighter switching, dynamic Admin 14-skill Force Trigger, Auto Loop, Reset Center, Speed, and Hitboxes', () => {
  // Dynamic skill catalog check: 6 standard slots for non-Admin fighters, 14 tiered slots for Admin
  for (const f of FIGHTER_LIST) {
    const opts = getTrainingSkillOptions(f.id);
    if (f.id === 'admin') {
      assert.equal(opts.length, 14, 'The Admin must list all 14 tiered skills in Force Dummy Skill dropdown');
      assert.ok(opts.some((o) => o.id === 'admin_awk_t2_s1' && o.requiredAdminBlocks === 4));
    } else if (f.id === 'realman') {
      assert.equal(opts.length, 13, 'Real Man must list all 13 Celebrity Normal/Chain/Fresh/Sub-Skill options in Force Dummy Skill dropdown');
      assert.ok(opts.some((o) => o.id === 'realman_comb' && o.slot === 'subskill'));
      assert.ok(opts.some((o) => o.id === 'realman_chain_base_12' && o.chainMode === 'base_12'));
      assert.ok(opts.some((o) => o.id === 'realman_chain_base_21' && o.chainMode === 'base_21'));
    } else if (f.id === 'horse') {
      assert.equal(opts.length, 11, 'Horse must list all 11 Normal/Chain/Awakened options in Force Dummy Skill dropdown');
    } else if (f.id === 'physicist') {
      assert.equal(opts.length, 7, 'The Physicist must list 7 skills (including Ult Chain 1+2) in Force Dummy Skill dropdown');
    } else {
      assert.equal(opts.length, 6, `${f.id} must list 6 skills in Force Dummy Skill dropdown`);
    }
  }

  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('crimson', true);
  sim.setPhase('playing');

  // Switch Dummy to The Admin and Force Awakened 4-block > SYSTEM_LOCKOUT (auto-awakens & auto-fills 4 blocks!)
  sim.setTrainingDummyFighter('admin');
  sim.player.x = 740;
  sim.dummy.x = 870;
  sim.setTrainingForcedSkill('admin_awk_t2_s1');
  sim.triggerDummyForcedSkill();
  assert.ok(sim.dummy.awakeningTimer > 0, 'Forcing Awakened Admin skill must auto-awaken Dummy');
  assert.equal(sim.dummy.adminBlocks, 4, 'Forcing 4-block Admin skill must auto-fill 4 Terminal Blocks');

  let dummyExecutedSkill = false;
  for (let f = 0; f < 30; f++) {
    stepFrames(sim, 1);
    if (sim.dummy.action === 'skill1' || sim.lockoutGrab.active) {
      dummyExecutedSkill = true;
    }
  }
  assert.equal(dummyExecutedSkill, true, 'Forced Dummy skill must execute immediately');

  // Reset Center snaps both fighters back cleanly to neutral positions (720 and 1200)
  sim.resetCenterPositions();
  assert.equal(sim.player.x, 720, 'Reset Center must place P1 at x=720');
  assert.equal(sim.dummy.x, 1200, 'Reset Center must place Dummy at x=1200');
  assert.equal(sim.lockoutGrab.active, false, 'Reset Center must cancel active cinematic grabs');

  // Game Speed multiplier applies only in Training Mode
  sim.setTrainingGameSpeed(0.25);
  assert.equal(sim.getEffectiveTimeSpeed(), 0.25);
  sim.setTrainingGameSpeed(2);
  assert.equal(sim.getEffectiveTimeSpeed(), 2);
  sim.setTrainingGameSpeed(1);

  // Show Hitboxes records green hurtboxes for both fighters and red active attack hitbox during swings
  sim.setTrainingShowHitboxes(true);
  sim.player.x = 740;
  sim.dummy.x = 815;
  stepFrames(sim, 1, { attackJustPressed: true });
  let sawHurtboxes = false;
  let sawActiveHitbox = false;
  for (let f = 0; f < 16; f++) {
    stepFrames(sim, 1);
    const hurtCount = sim.debugHitboxes.filter((b) => b.kind === 'hurtbox').length;
    const hitCount = sim.debugHitboxes.filter((b) => b.kind === 'hitbox').length;
    if (hurtCount >= 2) sawHurtboxes = true;
    if (hitCount >= 1) sawActiveHitbox = true;
  }
  assert.equal(sawHurtboxes, true, 'Show Hitboxes must populate green hurtboxes for P1 and Dummy');
  assert.equal(sawActiveHitbox, true, 'Show Hitboxes must populate red active attack hitboxes during strikes');

  // Auto Loop triggers forced skill automatically every 3.5s
  sim.setTrainingDummyFighter('crimson');
  sim.resetCenterPositions();
  sim.setTrainingForcedSkill('base_s1');
  sim.setTrainingAutoLoop(true);
  let triggersSeen = 0;
  let prevAction = sim.dummy.action;
  for (let f = 0; f < 280; f++) {
    stepFrames(sim, 1);
    if (sim.dummy.action === 'skill1' && prevAction !== 'skill1') {
      triggersSeen += 1;
    }
    prevAction = sim.dummy.action;
  }
  assert.ok(triggersSeen >= 2, `Auto Loop must re-trigger forced skill on 3.5s cadence, saw ${triggersSeen}`);
});

test('Upgraded Combat AI: Human reaction window (160-260ms), zero 0ms input-reading, zero idle blocking > 260px, and post-block punish', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('bot');
  sim.setBotDifficulty('aggressive');
  sim.setBotFighterChoice('crimson');
  sim.selectFighter('azure', false);
  sim.setPhase('playing');

  // 1. Far-range (> 260px) idle threat test: AI must NEVER hold idle block at > 260px!
  sim.player.x = 400;
  sim.dummy.x = 920; // 520px apart
  let blockedAtLongRange = false;
  for (let f = 0; f < 90; f++) {
    stepFrames(sim, 1);
    const dist = Math.abs(sim.player.x - sim.dummy.x);
    if (dist > COMBAT_TUNING.BOT_THREAT_RANGE + 20 && sim.dummy.action === 'block') {
      blockedAtLongRange = true;
    }
  }
  assert.equal(
    blockedAtLongRange,
    false,
    'AI must NEVER hold idle block when opponent is outside threat range (> 260px)'
  );

  // 2. Zero 0ms input-reading check using SmartBotBrain directly:
  // On frame 1 of an incoming player attack (0ms elapsed), the AI must NOT instantaneously block!
  const brain = new SmartBotBrain();
  sim.player.x = 760;
  sim.dummy.x = 870; // 110px apart
  sim.player.hitstunTimer = 0;
  sim.player.action = 'attack1';
  sim.player.actionTime = 0.01;
  sim.player.actionDuration = 0.28;
  sim.player.attackSeqId = 77;
  sim.dummy.action = 'idle';
  sim.dummy.grounded = true;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.recoveryTimer = 0;
  sim.dummy.hitstunTimer = 0;
  sim.dummy.guardCooldown = 0;
  sim.dummy.guardStamina = 100;

  let blockedBeforeMinReaction = false;
  for (let f = 0; f < 8; f++) {
    // 8 frames = 133ms < 160ms minimum human reaction time
    const out = brain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.1);
    if (out.blockHeld || out.blockJustPressed) {
      blockedBeforeMinReaction = true;
    }
  }
  assert.equal(
    blockedBeforeMinReaction,
    false,
    'AI must NEVER block within first 133ms of an attack wind-up (no 0ms input-reading!)'
  );

  // After crossing the 160ms-260ms human reaction window (14+ frames = ~233ms), AI may raise guard cleanly
  let reactedAfterWindow = false;
  for (let f = 0; f < 10; f++) {
    const out = brain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.1);
    if (out.blockHeld || out.blockJustPressed) {
      reactedAfterWindow = true;
    }
  }
  assert.equal(
    reactedAfterWindow,
    true,
    'AI should raise guard only AFTER completing its 160-260ms human reaction window'
  );

  // 3. Post-Block Punish: calling onBlockSuccess(true) drops guard immediately and triggers an offensive punish!
  brain.onBlockSuccess(true, sim.player.attackSeqId);
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0.34;
  const punishInput = brain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.5);
  assert.equal(punishInput.blockHeld, false, 'AI must drop guard immediately on post-block punish window');
  assert.ok(
    punishInput.attackJustPressed || punishInput.skill1JustPressed || punishInput.skill2JustPressed,
    'AI must launch an immediate punish attack/skill after blocking a heavy finisher'
  );
});

test('Upgraded Combat AI: Evades when guard stamina < 25% or facing heavy guard-breaks/unblockables', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('bot');
  sim.setBotDifficulty('aggressive');
  sim.setBotFighterChoice('crimson');
  sim.selectFighter('strength', false);
  sim.setPhase('playing');

  // 1. Guard stamina < 25% against incoming attack -> AI dashes/jumps away instead of sitting in block!
  const lowGuardBrain = new SmartBotBrain();
  sim.player.x = 760;
  sim.dummy.x = 870;
  sim.player.action = 'attack1';
  sim.player.actionTime = 0.05;
  sim.player.actionDuration = 0.36;
  sim.player.attackSeqId = 101;
  sim.dummy.guardStamina = 15; // 15% < 25%
  sim.dummy.dashCooldown = 0;

  let evadedLowGuard = false;
  let blockedLowGuard = false;
  for (let f = 0; f < 22; f++) {
    const out = lowGuardBrain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.2);
    if (out.dashJustPressed || out.jumpJustPressed) evadedLowGuard = true;
    if (out.blockHeld || out.blockJustPressed) blockedLowGuard = true;
  }
  assert.equal(blockedLowGuard, false, 'AI must NOT stand blocking when guard stamina < 25%');
  assert.equal(evadedLowGuard, true, 'AI must dash or jump evade when guard stamina < 25%');

  // 2. Unblockable / Heavy Grab threat (Super Strength > APEX DEVASTATION) -> AI evades instead of blocking!
  const evadeBrain = new SmartBotBrain();
  sim.player.awakeningTimer = 8.0;
  sim.player.action = 'skill2'; // > APEX DEVASTATION (pierces block!)
  sim.player.actionTime = 0.05;
  sim.player.actionDuration = 1.2;
  sim.player.attackSeqId = 202;
  sim.dummy.guardStamina = 100;
  sim.dummy.dashCooldown = 0;

  let evadedUnblockable = false;
  let blockedUnblockable = false;
  for (let f = 0; f < 22; f++) {
    const out = evadeBrain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.1);
    if (out.dashJustPressed || out.jumpJustPressed) evadedUnblockable = true;
    if (out.blockHeld || out.blockJustPressed) blockedUnblockable = true;
  }
  assert.equal(blockedUnblockable, false, 'AI must NOT hold block against unblockable > APEX DEVASTATION');
  assert.equal(evadedUnblockable, true, 'AI must evade unblockable grabs via dash or jump');
});

test('Upgraded Combat AI: Specialized 4-Block Terminal Management for The Admin (Base & Awakened SUDO ROOT)', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('bot');
  sim.setBotDifficulty('aggressive');
  sim.setBotFighterChoice('admin');
  sim.selectFighter('crimson', false);
  sim.setPhase('playing');

  // 1. Base Admin with 2 blocks at mid/zoned range -> fires > cursor_slingshot (skill1) to close gap!
  const baseZonedBrain = new SmartBotBrain();
  sim.dummy.awakeningTimer = 0;
  sim.dummy.adminBlocks = 2;
  sim.dummy.x = 1020;
  sim.player.x = 710; // 310px gap
  sim.dummy.skill1Cooldown = 0;
  sim.dummy.skill2Cooldown = 0;
  let zonedOut = createEmptyInput();
  for (let f = 0; f < 10; f++) {
    zonedOut = baseZonedBrain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.15);
    if (zonedOut.skill1JustPressed) break;
  }
  assert.equal(
    zonedOut.skill1JustPressed,
    true,
    'Base Admin AI with 2 blocks when zoned (310px) must cast > cursor_slingshot (S1) to close gap'
  );

  // 2. Base Admin with 2 blocks trapping cornered opponent -> fires > popup_crush (skill2)!
  const baseCornerBrain = new SmartBotBrain();
  sim.dummy.adminBlocks = 2;
  sim.player.x = ARENA.LEFT_WALL + 90;
  sim.dummy.x = ARENA.LEFT_WALL + 215; // 125px
  let cornerOut = createEmptyInput();
  for (let f = 0; f < 10; f++) {
    cornerOut = baseCornerBrain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.15);
    if (cornerOut.skill2JustPressed) break;
  }
  assert.equal(
    cornerOut.skill2JustPressed,
    true,
    'Base Admin AI with 2 blocks against cornered foe must cast > popup_crush (S2)'
  );

  // 3. Base Admin with 4 blocks vs recovering foe -> cashes out Tier 2 (> zero_day_blitz or > task_terminate)!
  const baseCashoutBrain = new SmartBotBrain();
  sim.dummy.adminBlocks = 4;
  sim.player.x = 760;
  sim.dummy.x = 910; // 150px
  sim.player.recoveryTimer = 0.35;
  let cashoutOut = createEmptyInput();
  for (let f = 0; f < 10; f++) {
    cashoutOut = baseCashoutBrain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.25);
    if (cashoutOut.skill1JustPressed || cashoutOut.skill2JustPressed) break;
  }
  assert.ok(
    cashoutOut.skill1JustPressed || cashoutOut.skill2JustPressed,
    'Base Admin AI with 4 blocks vs recovering opponent must cash out Tier 2 skill'
  );

  // 4. Awakened Admin (SUDO ROOT) with 4 blocks in range -> prioritizes > SYSTEM_LOCKOUT (S1)!
  const awkLockoutBrain = new SmartBotBrain();
  sim.dummy.awakeningTimer = 9.0;
  sim.dummy.adminBlocks = 4;
  sim.player.x = 760;
  sim.dummy.x = 940; // 180px
  let lockoutOut = createEmptyInput();
  for (let f = 0; f < 10; f++) {
    lockoutOut = awkLockoutBrain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.1);
    if (lockoutOut.skill1JustPressed) break;
  }
  assert.equal(
    lockoutOut.skill1JustPressed,
    true,
    'Awakened Admin AI with 4 blocks in range must prioritize > SYSTEM_LOCKOUT (S1)'
  );

  // 5. Awakened Admin with 2 blocks & < 40% HP -> triggers defensive > ctrl_z_rewind (S2)!
  const awkRewindBrain = new SmartBotBrain();
  sim.player.recoveryTimer = 0;
  sim.dummy.awakeningTimer = 8.0;
  sim.dummy.adminBlocks = 2;
  sim.dummy.hp = Math.round(sim.dummy.maxHp * 0.32); // 32% < 40%
  sim.player.x = 760;
  sim.dummy.x = 910;
  let rewindOut = createEmptyInput();
  for (let f = 0; f < 10; f++) {
    rewindOut = awkRewindBrain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.1);
    if (rewindOut.skill2JustPressed) break;
  }
  assert.equal(
    rewindOut.skill2JustPressed,
    true,
    'Awakened Admin AI with 2 blocks and < 40% HP must trigger defensive > ctrl_z_rewind (S2)'
  );
});

// ============================================================================
// PART 1: TRAINING DUMMY FORCED-SKILL PIPELINE FIX + PART 2: REAL MAN FIGHTER
// ============================================================================

test('Training Dummy Forced Skills: Stationary & Auto-Block suspend cleanly so Dummy runs full fighter rig, velocity, and VFX', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.setPhase('playing');

  // 1. Switch Dummy to Super Strength in Stationary mode and force Base S1 (Skull-Crusher Knee)
  sim.setTrainingDummyFighter('strength');
  sim.setTrainingDummyBehavior('stationary');
  sim.player.x = 760;
  sim.dummy.x = 960;
  const startDummyX = sim.dummy.x;

  sim.setTrainingForcedSkill('base_s1');
  sim.triggerDummyForcedSkill();
  assert.equal(sim.dummyForcedActive, true, 'Forced skill must suspend Stationary lock');
  assert.equal(sim.dummy.useFighterRig, true, 'Dummy must use full articulated fighter rig');

  let movedSignificantly = false;
  let sawXRay = false;
  for (let i = 0; i < 140; i++) {
    stepFrames(sim, 1);
    if (Math.abs(sim.dummy.x - startDummyX) > 45) movedSignificantly = true;
    if (sim.strengthXRay.active) sawXRay = true;
  }
  assert.ok(movedSignificantly, 'Stationary Dummy executing forced Skill 1 must dash/move physically (not frozen)');
  assert.ok(sawXRay, 'Forced Dummy Skull-Crusher Knee must trigger X-Ray VFX just like Player 1');

  // Wait until recovery finishes -> Stationary resumes cleanly
  stepFrames(sim, 160);
  assert.equal(sim.dummyForcedActive, false, 'dummyForcedActive must clear cleanly after recovery finishes');

  // 2. Switch Dummy to Real Man in Auto-Block mode: dropdown includes Sub-Skill / Comb + all 13 Celebrity moves!
  sim.setTrainingDummyFighter('realman');
  sim.setTrainingDummyBehavior('auto-block');
  const rmOptions = getTrainingSkillOptions('realman');
  assert.equal(rmOptions.length, 13, 'Real Man training dropdown must expose all 13 Celebrity moves and chains');
  assert.ok(
    rmOptions.some((o) => o.slot === 'subskill' && o.id === 'realman_comb'),
    'Real Man training dropdown must include Sub-Skill / Comb (> SLICK BACK)'
  );

  // Force Sub-Skill Comb while Auto-Block is selected -> must NOT be interrupted into block!
  sim.setTrainingForcedSkill('realman_comb');
  sim.triggerDummyForcedSkill();
  stepFrames(sim, 1);
  assert.equal(sim.dummy.action, 'subskill');
  stepFrames(sim, 128); // > 2.0s comb duration
  assert.equal(sim.dummy.realManFreshHair, true, 'Forced Dummy > SLICK BACK must complete and grant FRESH HAIR');

  // Force Base Chain 2+1 (> LAMBO HIT & RUN) on Stationary Dummy -> suspends Stationary & spawns Lamborghini!
  sim.setTrainingDummyBehavior('stationary');
  sim.player.x = 760;
  sim.dummy.x = 920;
  sim.setTrainingForcedSkill('realman_chain_base_21');
  sim.triggerDummyForcedSkill();
  let sawLambo = false;
  for (let i = 0; i < 250; i++) {
    stepFrames(sim, 1);
    if (sim.realManLambo.active) sawLambo = true;
  }
  assert.ok(sawLambo, 'Forced Dummy Chain 2+1 (> LAMBO HIT & RUN) must summon the black-and-gold Lamborghini');

  // Force Awakened Fresh S2 (> CANCELLED + SNIPER) -> auto-awakens, opens "Z" feed & locks red sniper laser!
  sim.player.x = 760;
  sim.dummy.x = 900;
  sim.setTrainingForcedSkill('realman_awk_fresh_s2');
  sim.triggerDummyForcedSkill();
  let sawZFeed = false;
  let sawLaserLock = false;
  for (let i = 0; i < 360; i++) {
    stepFrames(sim, 1);
    if (sim.realManZFeed.active) sawZFeed = true;
    if (sim.realManZFeed.active && sim.realManZFeed.laserLockActive) sawLaserLock = true;
  }
  assert.ok(sawZFeed, 'Forced Dummy > CANCELLED + SNIPER must open the "Z" social media feed');
  assert.ok(sawLaserLock, 'Forced Dummy > CANCELLED + SNIPER must activate slow-mo red sniper laser lock');
});

test('Real Man: Roster includes 8 fighters, > SLICK BACK (2.0s) grants FRESH HAIR, absorbs 1st light M1, heavy interrupts, and 8.0s Red-Carpet Awakening preserves hair state', () => {
  assert.equal(FIGHTER_LIST.length, 9, 'Fighter roster must contain all 9 playable fighters');
  assert.ok(
    FIGHTER_LIST.some((f) => f.id === 'realman'),
    'Real Man must be registered in FIGHTER_LIST'
  );

  const sim = new DojoSimulation();
  sim.selectFighter('realman', true);
  sim.setPhase('playing');
  assert.equal(sim.player.realManFreshHair, false, 'Real Man starts with messy hair');

  // Press R (subSkillJustPressed) -> begins 2.0s combing with 1-hit minor super armor
  stepFrames(sim, 1, { subSkillJustPressed: true });
  assert.equal(sim.player.action, 'subskill');
  assert.equal(sim.getHudSnapshot().playerCombing, true);

  // Simulate 1st light M1 hitting Real Man while combing -> absorbed by super-armor (UNBOTHERED), combing continues!
  stepFrames(sim, 20);
  sim.dummy.x = sim.player.x + 80;
  sim.dummy.facing = -1;
  sim.setTrainingDummyFighter('crimson');
  sim.setTrainingForcedSkill('base_m1');
  sim.triggerDummyForcedSkill();
  stepFrames(sim, 12);
  assert.equal(sim.player.action, 'subskill', '1st light M1 must NOT interrupt Real Man combing (1-hit super-armor)');
  assert.equal(sim.player.realManCombArmorUsed, true, '1-hit minor super-armor should be consumed');

  // Complete remaining comb frames -> FRESH HAIR activated!
  stepFrames(sim, 105);
  assert.equal(sim.player.realManFreshHair, true, 'Completing 2.0s > SLICK BACK must activate FRESH HAIR');
  assert.equal(sim.getHudSnapshot().playerFreshHair, true);

  // Awakening 8.0s Red-Carpet Premiere cutscene must preserve FRESH HAIR state unchanged!
  sim.player.energy = 100;
  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.equal(sim.awakeningCutsceneDuration, COMBAT_TUNING.REALMAN_AWAKENING_CUTSCENE_DURATION);
  assert.equal(sim.awakeningCutsceneDuration, 8.0);
  let sawRedCarpetFans = false;
  for (let f = 0; f < 500; f++) {
    stepFrames(sim, 1);
    if (sim.realManFans.some((fn) => fn.active && (fn.role === 'red_carpet_l' || fn.role === 'red_carpet_r'))) {
      sawRedCarpetFans = true;
    }
  }
  assert.ok(sawRedCarpetFans, '8.0s Red-Carpet Premiere cutscene must spawn twin paparazzi fan crowds');
  assert.equal(sim.awakeningCutsceneTimer, 0, '8.0s Real Man Awakening cutscene must finish cleanly');
  assert.ok(sim.player.awakeningTimer > 9.2, 'Real Man enters 10s Unbothered GigaChad Awakening');
  assert.equal(
    sim.player.realManFreshHair,
    true,
    'FRESH HAIR state must be preserved unchanged across the 8.0s Awakening cutscene'
  );

  // Verify heavy skill interrupts combing!
  sim.resetAndRefill(true);
  sim.player.realManFreshHair = false;
  sim.player.x = 760;
  sim.dummy.x = 850;
  stepFrames(sim, 1, { subSkillJustPressed: true });
  stepFrames(sim, 8);
  assert.equal(sim.player.action, 'subskill');
  sim.setTrainingDummyFighter('crimson');
  sim.setTrainingForcedSkill('base_s2'); // heavy dash slash
  sim.triggerDummyForcedSkill();
  stepFrames(sim, 45);
  assert.notEqual(sim.player.action, 'subskill', 'Heavy skill must interrupt Real Man combing');
  assert.equal(sim.player.realManFreshHair, false);
});

test('Real Man Celebrity Moveset: 4-Hit M1 Spinning Heel Kick, Exact Cooldowns (8s/15s/16s/10s), Chains 1+2 & 2+1 (Strict Mid-Air Rule), Aura Walk 60s, Unblockable Stampede, Cancelled on Z 20s, Dogpile Counter, Sniper Headshot, Zero-Teleport & VFX Caps', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('realman', true);
  sim.setPhase('playing');

  // 1. Base 4-Hit M1 Combo -> Hits 1-3 strictly <= 28px push & ZERO vertical launch; ONLY Hit 4 launches with Spinning Heel Kick!
  sim.player.x = 760;
  sim.dummy.x = 840;
  const hpStart = sim.dummy.hp;
  let hit4Launched = false;
  for (let hit = 1; hit <= 4; hit++) {
    const dummyXBefore = sim.dummy.x;
    let maxPush = 0;
    let maxUpwardVy = 0;
    stepFrames(sim, 1, { attackJustPressed: true });
    for (let f = 0; f < 42; f++) {
      stepFrames(sim, 1);
      const push = Math.abs(sim.dummy.x - dummyXBefore);
      if (push > maxPush) maxPush = push;
      if (sim.dummy.vy < maxUpwardVy) maxUpwardVy = sim.dummy.vy;
      if (hit === 4 && (sim.dummy.vx > 320 || sim.dummy.vy < -180)) hit4Launched = true;
      if (hit < 4 && f >= 12 && sim.player.action === 'idle' && sim.player.recoveryTimer <= 0) break;
    }
    if (hit <= 3) {
      assert.ok(maxPush <= 28.5, `Base M1 Hit ${hit} push must stay <=28px, got ${maxPush.toFixed(1)}px`);
      assert.equal(maxUpwardVy, 0, `Base M1 Hit ${hit} must NOT apply vertical launch velocity`);
    }
  }
  assert.ok(hit4Launched, 'ONLY Hit 4 Spinning Heel Kick finisher must launch opponent');
  assert.ok(sim.dummy.hp < hpStart - 50, 'Full 4-hit M1 combo must connect reliably');

  // 2. Base S1 (> FLASH GLARE) 8.0s CD + Chain 1+2 (> MID-AIR FLASH COMBO) 16.0s CD (strictly while airborne!)
  sim.resetAndRefill(true);
  sim.player.x = 700;
  sim.dummy.x = 850;
  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.equal(sim.player.skill1Cooldown, 8.0, 'Base S1 (> FLASH GLARE) must set exact 8.0s cooldown');
  let triggeredAirCombo = false;
  for (let f = 0; f < 160; f++) {
    const canChain = sim.player.realManChainOpener === 'base_s1' && sim.player.realManChainTimer > 0 && sim.player.skill2Cooldown <= 0;
    const pressS2 = canChain && !triggeredAirCombo;
    if (pressS2) triggeredAirCombo = true;
    stepFrames(sim, 1, pressS2 ? { skill2JustPressed: true } : {});
  }
  assert.ok(triggeredAirCombo, 'Base Chain 1+2 must trigger > MID-AIR FLASH COMBO after Flash Glare hit');
  assert.ok(sim.player.skill2Cooldown >= 13.0, 'Chain 1+2 must enforce 16.0s chain cooldown');

  // 3. Base S2 (> SELFIE BEATDOWN) 8.0s CD + Chain 2+1 (> LAMBO HIT & RUN) 16.0s CD
  sim.resetAndRefill(true);
  sim.player.x = 680;
  sim.dummy.x = 860;
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.skill2Cooldown, 8.0, 'Base S2 (> SELFIE BEATDOWN) must set exact 8.0s cooldown');
  let triggeredLamboChain = false;
  let sawLamboRam = false;
  for (let f = 0; f < 240; f++) {
    const canChain = sim.player.realManChainOpener === 'base_s2' && sim.player.realManChainTimer > 0 && sim.player.skill1Cooldown <= 0;
    const pressS1 = canChain && !triggeredLamboChain;
    if (pressS1) triggeredLamboChain = true;
    stepFrames(sim, 1, pressS1 ? { skill1JustPressed: true } : {});
    if (sim.realManLambo.active && sim.realManLambo.phase === 'ram') sawLamboRam = true;
  }
  assert.ok(triggeredLamboChain, 'Pressing S1 while sunglasses disc flies must empower Chain 2+1 (> LAMBO HIT & RUN)');
  assert.ok(sawLamboRam, 'Chain 2+1 must summon black-and-gold Lamborghini Aventador SVJ ram');

  // 4. Enhanced Base S2 (> AURA WALK): 15.0s CD & 60.0s debuff (-30% speed, -20% damage dealt!)
  sim.resetAndRefill(true);
  sim.player.x = 760;
  sim.dummy.x = 835;
  sim.setTrainingDummyFighter('crimson');
  // Measure un-debuffed Crimson M1 Hit 1 baseline damage
  const hpBaseBefore = sim.player.hp;
  sim.setTrainingForcedSkill('base_m1');
  sim.triggerDummyForcedSkill();
  stepFrames(sim, 22);
  const baselineDmg = hpBaseBefore - sim.player.hp;
  assert.ok(baselineDmg > 0, 'Baseline Crimson M1 must deal damage');

  // Apply > AURA WALK (Enhanced Base S2)
  sim.resetAndRefill(true);
  sim.player.realManFreshHair = true;
  sim.player.x = 700;
  sim.dummy.x = 840;
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.skill2Cooldown, 15.0, 'Hair-Comb Enhanced Base S2 must set exact 15.0s cooldown');
  stepFrames(sim, 190);
  assert.ok(sim.dummy.auraWalkDebuffTimer > 55.0, '> AURA WALK must inflict 60.0s Intimidated debuff');
  sim.player.x = sim.dummy.x - 75;
  sim.player.action = 'idle';
  sim.player.recoveryTimer = 0;
  const hpDebuffBefore = sim.player.hp;
  sim.setTrainingForcedSkill('base_m1');
  sim.triggerDummyForcedSkill();
  stepFrames(sim, 22);
  const debuffedDmg = hpDebuffBefore - sim.player.hp;
  assert.equal(
    debuffedDmg,
    Math.round(baselineDmg * COMBAT_TUNING.REALMAN_AURA_WALK_DMG_MULT),
    `Aura Walk debuff must reduce opponent damage by -20% (${baselineDmg} -> ${Math.round(baselineDmg * 0.8)}, got ${debuffedDmg})`
  );

  // 5. Awakened S1 (> LAMBO & FAN STAMPEDE): 10.0s CD, strictly UNBLOCKABLE even vs auto-block!
  sim.resetAndRefill(true);
  sim.player.awakeningTimer = 8.0;
  sim.player.x = 640;
  sim.dummy.x = 880;
  sim.setTrainingDummyBehavior('auto-block');
  const hpBeforeStampede = sim.dummy.hp;
  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.equal(sim.player.skill1Cooldown, 10.0, 'Ult S1 (> LAMBO & FAN STAMPEDE) must set exact 10.0s cooldown');
  let sawStampedeCar = false;
  for (let f = 0; f < 300; f++) {
    stepFrames(sim, 1);
    if (sim.realManLambo.active) sawStampedeCar = true;
  }
  assert.ok(sawStampedeCar, '> LAMBO & FAN STAMPEDE must summon Lamborghini');
  assert.ok(sim.dummy.hp < hpBeforeStampede - 50, '> LAMBO & FAN STAMPEDE must pierce Auto-Block (UNBLOCKABLE!)');
  sim.setTrainingDummyBehavior('stationary');

  // 6. Awakened S2 (> CANCELLED ON "Z"): 10.0s CD, full-screen Z cutscene freezes arena & pauses Awakening, 20.0s debuff & immediate -50% flat Ult gauge drain on arena backlash!
  sim.resetAndRefill(true);
  sim.player.awakeningTimer = 8.0;
  sim.dummy.energy = 80;
  sim.player.x = 700;
  sim.dummy.x = 860;
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.skill2Cooldown, 10.0, 'Ult S2 (> CANCELLED ON "Z") must set exact 10.0s cooldown');
  let sawNormalZFullscreen = false;
  for (let f = 0; f < 290; f++) {
    stepFrames(sim, 1);
    if (sim.getHudSnapshot().realManZCutsceneFullscreen) sawNormalZFullscreen = true;
  }
  assert.ok(sawNormalZFullscreen, '> CANCELLED ON "Z" must enter full-screen Z social media cutscene hiding HUD');
  assert.ok(sim.dummy.cancelledZDebuffTimer > 15.0, '> CANCELLED ON "Z" must inflict 20.0s Viral Backlash debuff');
  assert.equal(sim.dummy.energy, 30, '> CANCELLED ON "Z" must drain flat 50% of max Ult gauge (80 -> 30)');
  assert.ok(
    sim.player.awakeningTimer >= 6.8,
    `Awakening timer must pause during full-screen > CANCELLED ON "Z" cutscene, got ${sim.player.awakeningTimer.toFixed(2)}s`
  );

  // 7. Enhanced Awakened S1 (> FAN DOGPILE COUNTER): parries incoming hit for 0 damage & unleashes fan mob!
  sim.resetAndRefill(true);
  sim.player.awakeningTimer = 8.0;
  sim.player.realManFreshHair = true;
  sim.player.x = 760;
  sim.dummy.x = 845;
  const p1HpBeforeCounter = sim.player.hp;
  const dummyHpBeforeCounter = sim.dummy.hp;
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, 6);
  assert.equal(sim.player.realManCounterArmed, true, '> FAN DOGPILE COUNTER must arm one-hand parry stance');
  sim.setTrainingDummyFighter('crimson');
  sim.setTrainingForcedSkill('base_m1');
  sim.triggerDummyForcedSkill();
  let sawDogpileMob = false;
  for (let f = 0; f < 300; f++) {
    stepFrames(sim, 1);
    if (sim.player.realManPhase === 'dogpile_mob') sawDogpileMob = true;
  }
  assert.equal(sim.player.hp, p1HpBeforeCounter, '> FAN DOGPILE COUNTER must negate incoming hit for 0 damage');
  assert.ok(sawDogpileMob, '> FAN DOGPILE COUNTER must summon fan mob dogpile');
  assert.ok(sim.dummy.hp < dummyHpBeforeCounter - 90, 'Fan Dogpile shove + mob trample must deal heavy counter damage');

  // 8. Enhanced Awakened S2 (> DARK WEB BOUNTY ON "Z"): full-screen slow-mo reveal, pauses Awakening timer, sweeps & locks red sniper laser for 0.6s, fires BOOM headshot, respects VFX caps!
  sim.resetAndRefill(true);
  sim.player.awakeningTimer = 6.0;
  sim.player.realManFreshHair = true;
  sim.player.x = 700;
  sim.dummy.x = 880;
  stepFrames(sim, 1, { skill2JustPressed: true });
  let sawSlowMoBounty = false;
  let sawSniperLaser = false;
  let sawSniperShot = false;
  let maxLaserLockTimer = 0;
  let maxParticles = 0;
  let maxDecals = 0;
  for (let f = 0; f < 520; f++) {
    stepFrames(sim, 1);
    if (sim.realManZFeed.active && sim.realManZFeed.phase === 'slowmo_bounty') sawSlowMoBounty = true;
    if (sim.realManZFeed.active && sim.realManZFeed.laserLockActive) {
      sawSniperLaser = true;
      maxLaserLockTimer = Math.max(maxLaserLockTimer, sim.realManZFeed.laserLockTimer);
    }
    if (sim.realManZFeed.shotFired) sawSniperShot = true;
    maxParticles = Math.max(maxParticles, sim.getActiveParticleCount());
    maxDecals = Math.max(maxDecals, sim.getActiveDecalCount());
  }
  assert.ok(sawSlowMoBounty, '> DARK WEB BOUNTY ON "Z" must enter 0.2x slowmo_bounty reveal phase');
  assert.ok(sawSniperLaser, '> DARK WEB BOUNTY ON "Z" must activate sweeping red sniper laser lock');
  assert.ok(maxLaserLockTimer >= 0.55, `Sniper laser must hold ~0.60s head lock before firing, saw ${maxLaserLockTimer.toFixed(2)}s`);
  assert.ok(sawSniperShot, '> DARK WEB BOUNTY ON "Z" must fire fatal sniper headshot');
  assert.ok(
    sim.player.awakeningTimer >= 5.0,
    `Awakening timer must pause during > DARK WEB BOUNTY ON "Z", got ${sim.player.awakeningTimer.toFixed(2)}s`
  );
  assert.ok(maxParticles <= COMBAT_TUNING.MAX_ACTIVE_PARTICLES, `Particles must stay <= 120, saw ${maxParticles}`);
  assert.ok(maxDecals <= COMBAT_TUNING.MAX_PERSISTENT_DECALS, `Decals must stay <= 30, saw ${maxDecals}`);

  // 9. Bot AI plays Real Man cleanly (combs safely at range)
  sim.setGameMode('bot');
  sim.setBotFighterChoice('realman');
  sim.setPhase('playing');
  sim.dummy.realManFreshHair = false;
  sim.player.x = 400;
  sim.dummy.x = 880;
  const rmBrain = new SmartBotBrain();
  let botCombed = false;
  for (let f = 0; f < 16; f++) {
    const out = rmBrain.decide(sim.dummy, sim.player, 'aggressive', [], ARENA.FIXED_DT, () => 0.1);
    if (out.subSkillJustPressed) {
      botCombed = true;
      break;
    }
  }
  assert.ok(botCombed, 'Real Man Bot AI at safe distance without Fresh Hair should trigger > SLICK BACK');
});

test('Real Man Polish Sync: Zero Wind-Up M1 Damage, Monochrome Impact Frame on Base & Awakened Hit 4, Lens-Anchored 6-DSLR Paparazzi Volley, and Strict Z Backlash/Headshot Frame Sync', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('realman', true);
  sim.setPhase('playing');

  // 1. M1 Hit 1 must deal ZERO damage during early wind-up (< 0.30 progress), and trigger 60-65ms hitstop strictly at impact frame (~0.36)
  sim.player.x = 760;
  sim.dummy.x = 835;
  const hpBeforeM1 = sim.dummy.hp;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 4);
  assert.equal(sim.dummy.hp, hpBeforeM1, 'M1 Hit 1 must deal ZERO damage during early wind-up frames');
  let sawM1Hitstop = 0;
  for (let f = 0; f < 20; f++) {
    stepFrames(sim, 1);
    if (sim.hitstopTimer > sawM1Hitstop) sawM1Hitstop = sim.hitstopTimer;
  }
  assert.ok(sim.dummy.hp < hpBeforeM1, 'M1 Hit 1 must connect on visual snap frame');
  assert.ok(sawM1Hitstop >= 0.055 && sawM1Hitstop <= 0.09, `M1 Hit 1 hitstop must be ~62ms, got ${sawM1Hitstop.toFixed(3)}s`);

  // 2. Base Form Hit 4 (360° Spinning Heel Kick) MUST trigger Monochrome Impact Frame & 85ms hitstop strictly at 0.44 peak!
  sim.resetAndRefill(true);
  sim.player.x = 760;
  sim.dummy.x = 835;
  for (let h = 1; h <= 3; h++) {
    stepFrames(sim, 1, { attackJustPressed: true });
    for (let f = 0; f < 30; f++) {
      stepFrames(sim, 1);
      if (f >= 10 && sim.player.action === 'idle' && sim.player.recoveryTimer <= 0) break;
    }
  }
  const hpBeforeBaseHit4 = sim.dummy.hp;
  stepFrames(sim, 1, { attackJustPressed: true });
  assert.equal(sim.player.action, 'attack4');
  // Early spin wind-up frames (< 0.36 progress) must deal zero damage
  stepFrames(sim, 9);
  assert.equal(sim.dummy.hp, hpBeforeBaseHit4, 'Base Hit 4 must deal ZERO damage before heel reaches opponent');
  let sawBaseImpactFrame = false;
  let sawBaseHit4Hitstop = 0;
  for (let f = 0; f < 26; f++) {
    stepFrames(sim, 1);
    if (sim.impactFlashFrames > 0 && sim.impactFlashMode === 'bw') sawBaseImpactFrame = true;
    if (sim.hitstopTimer > sawBaseHit4Hitstop) sawBaseHit4Hitstop = sim.hitstopTimer;
  }
  assert.ok(sim.dummy.hp < hpBeforeBaseHit4, 'Base Hit 4 heel slam must deal damage at visual contact frame');
  assert.ok(sawBaseImpactFrame, 'Base Form Hit 4 360° Spinning Heel Kick MUST trigger monochrome Impact Frame');
  assert.ok(sawBaseHit4Hitstop >= 0.08, `Hit 4 hitstop must be 85ms, got ${sawBaseHit4Hitstop.toFixed(3)}s`);

  // 3. Awakened Form Hit 4 MUST also trigger Monochrome Impact Frame!
  sim.resetAndRefill(true);
  sim.player.awakeningTimer = 8.0;
  sim.player.x = 760;
  sim.dummy.x = 835;
  for (let h = 1; h <= 3; h++) {
    stepFrames(sim, 1, { attackJustPressed: true });
    for (let f = 0; f < 30; f++) {
      stepFrames(sim, 1);
      if (f >= 10 && String(sim.player.action) === 'idle' && sim.player.recoveryTimer <= 0) break;
    }
  }
  stepFrames(sim, 1, { attackJustPressed: true });
  assert.equal(sim.player.action, 'attack4');
  let sawAwkImpactFrame = false;
  for (let f = 0; f < 35; f++) {
    stepFrames(sim, 1);
    if (sim.impactFlashFrames > 0 && sim.impactFlashMode === 'bw') sawAwkImpactFrame = true;
  }
  assert.ok(sawAwkImpactFrame, 'Awakened Form Hit 4 360° Spinning Heel Kick MUST also trigger monochrome Impact Frame');

  // 4. Enhanced Skill 1 (> PAPARAZZI BARRAGE): spawns 6 DSLR reporters behind Real Man, shoots sequential lens-anchored flash beams, zero early damage, 0.5s micro-stun strictly on beam contact!
  sim.resetAndRefill(true);
  sim.player.realManFreshHair = true;
  sim.player.x = 700;
  sim.dummy.x = 960;
  const hpBeforePapa = sim.dummy.hp;
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, 18); // During initial paparazzi setup before 1st camera fires at 0.54s
  const activeReporters = sim.realManFans.filter((fn) => fn.active && fn.role === 'paparazzi');
  assert.equal(activeReporters.length, 6, '> PAPARAZZI BARRAGE must spawn 6 stickman reporters behind Real Man');
  assert.ok(
    activeReporters.every((fn) => fn.prop === 'dslr' && fn.x < sim.player.x),
    'All 6 paparazzi reporters must hold DSLR cameras and stand behind Real Man'
  );
  assert.equal(sim.dummy.hp, hpBeforePapa, '> PAPARAZZI BARRAGE must deal ZERO damage before first DSLR beam arrives');

  let sawPaparazziBeam = false;
  let sawLensAlignedBeam = false;
  let sawMicroStun = false;
  for (let f = 0; f < 130; f++) {
    stepFrames(sim, 1);
    for (const gc of sim.realManGlareCones) {
      if (gc.active && gc.kind === 'paparazzi') {
        sawPaparazziBeam = true;
        // Beam must originate behind/at reporter x (not at Real Man's head!)
        if (gc.x < sim.player.x - 10) sawLensAlignedBeam = true;
      }
    }
    if (sim.dummy.flashGlareStunTimer >= 0.45 && sim.dummy.flashGlareStunTimer <= 0.52) {
      sawMicroStun = true;
    }
  }
  assert.ok(sawPaparazziBeam && sawLensAlignedBeam, 'Paparazzi flash beams must shoot directly from DSLR reporter lenses behind Real Man');
  assert.ok(sawMicroStun, 'Paparazzi lens beams must apply 0.5s micro-stun strictly upon beam collision');
  assert.ok(sim.dummy.hp < hpBeforePapa - 25, 'Rapid 6-camera paparazzi volley must deal synced damage');

  // 5. Full-Screen > DARK WEB BOUNTY ON "Z" strictly freezes arena & deals ZERO damage during full-screen feed/comments, then damages strictly on backlash impact & BOOM explosion!
  sim.resetAndRefill(true);
  sim.player.awakeningTimer = 7.0;
  sim.player.realManFreshHair = true;
  sim.player.x = 700;
  sim.dummy.x = 900;
  const hpBeforeZ = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  let damageDuringFullscreen = false;
  let dummyMovedDuringFullscreen = false;
  let hpAfterBacklash = hpBeforeZ;
  let sawHeadshotBonus = false;
  const dummyXStart = sim.dummy.x;
  for (let f = 0; f < 500; f++) {
    stepFrames(sim, 1);
    if (sim.realManZFeed.active && sim.realManZFeed.fullscreenActive) {
      if (sim.dummy.hp < hpBeforeZ) damageDuringFullscreen = true;
      if (Math.abs(sim.dummy.x - dummyXStart) > 0.5) dummyMovedDuringFullscreen = true;
    }
    if (sim.realManZFeed.active && sim.realManZFeed.debuffApplied && !sim.realManZFeed.shotFired) {
      hpAfterBacklash = sim.dummy.hp;
    }
    if (sim.realManZFeed.shotFired && sim.dummy.hp < hpAfterBacklash - 20) {
      sawHeadshotBonus = true;
    }
  }
  assert.equal(damageDuringFullscreen, false, 'Zero damage may trigger while full-screen Z feed cutscene is playing');
  assert.equal(dummyMovedDuringFullscreen, false, 'Arena must stay completely frozen during full-screen Z feed cutscene');
  assert.ok(hpAfterBacklash < hpBeforeZ, 'Dark-red Z backlash shockwave must deal damage strictly on arena impact');
  assert.ok(sawHeadshotBonus, 'Sniper BOOM headshot must deal bonus damage strictly on explosion frame');
});


test('Phase 5 Full 8-Fighter Regression: All 8 fighters execute M1/S1/S2, recover cleanly from mid-skill interrupts, and stay within VFX budgets', () => {
  const allFighters = ['crimson', 'azure', 'void', 'tdl', 'admin', 'american', 'strength', 'realman'] as const;
  for (const id of allFighters) {
    const sim = new DojoSimulation();
    sim.selectFighter(id, true);
    sim.setPhase('playing');
    sim.player.x = 760;
    sim.dummy.x = 840;
    sim.player.facing = 1;
    sim.dummy.facing = -1;

    // 1. Execute M1 + S1 + S2 without NaN or exceeding VFX caps
    stepFrames(sim, 1, { attackJustPressed: true });
    stepFrames(sim, 18);
    stepFrames(sim, 1, { skill1JustPressed: true });
    stepFrames(sim, 20);

    // 2. Interrupt fighter mid-skill and assert clean recovery (no infinite hurt stun, no NaN)
    (sim as unknown as { applyHit: Function }).applyHit(sim.dummy, sim.player, {
      damage: 8,
      knockbackX: -110,
      knockbackY: 0,
      energyGain: 2,
      hitstop: 0.03,
      isHeavy: false,
      isFinisher: false,
      piercesBlock: false,
      impactX: sim.player.x,
      impactY: sim.player.y - 50,
      slashAngle: 0,
      accentColor: '#ffffff',
      hitSound: 'punch_light',
    });
    assert.ok(sim.player.actionDuration <= 1.6, `${id}: interrupted hurt duration must be <= 1.6s, got ${sim.player.actionDuration}`);

    stepFrames(sim, 95);
    assert.notEqual(sim.player.action, 'hurt', `${id}: must exit hurt cleanly within 1.6s after mid-skill interrupt`);
    assert.ok(Number.isFinite(sim.player.x) && Number.isFinite(sim.player.y), `${id}: coordinates must stay finite`);
    assert.ok(sim.getActiveParticleCount() <= COMBAT_TUNING.MAX_ACTIVE_PARTICLES, `${id}: particle cap respected`);
    assert.ok(sim.getActiveDecalCount() <= COMBAT_TUNING.MAX_PERSISTENT_DECALS, `${id}: decal cap respected`);

    // 3. Fire Skill 2 cleanly
    sim.resetAndRefill(true);
    sim.player.x = 760;
    sim.dummy.x = 850;
    stepFrames(sim, 1, { skill2JustPressed: true });
    stepFrames(sim, 25);
    assert.ok(Number.isFinite(sim.player.x) && Number.isFinite(sim.dummy.x), `${id}: S2 simulation stays finite`);
  }
});


test('Online PvP: bitmask encoding, room code sanitization, and host-guest snapshot sync', () => {
  assert.equal(sanitizeRoomCode('ab-9!z'), 'AB9Z');
  assert.equal(sanitizeRoomCode('toolong999'), 'TOOL');

  const sample = createEmptyInput();
  sample.moveX = 1;
  sample.attackJustPressed = true;
  sample.skill2JustPressed = true;
  sample.blockHeld = true;
  const bits = encodeInputBits(sample);
  const decoded = decodeInputBits(bits);
  assert.equal(decoded.moveX, 1);
  assert.equal(decoded.attackJustPressed, true);
  assert.equal(decoded.skill2JustPressed, true);
  assert.equal(decoded.blockHeld, true);
  assert.equal(decoded.skill1JustPressed, false);

  const hostSim = new DojoSimulation();
  const guestSim = new DojoSimulation();
  hostSim.startOnlinePvpMatch('crimson', 'void', 'host');
  guestSim.startOnlinePvpMatch('crimson', 'void', 'guest');

  assert.equal(hostSim.gameMode, 'pvp');
  assert.equal(hostSim.player.fighterId, 'crimson');
  assert.equal(hostSim.dummy.fighterId, 'void');
  assert.equal(hostSim.dummy.isDummy, false);

  // Guest presses Move Left + Attack -> Host steps -> Snapshot syncs to Guest
  const guestInp = createEmptyInput();
  guestInp.moveX = -1;
  guestInp.attackJustPressed = true;
  hostSim.setRemoteGuestInput(encodeInputBits(guestInp));
  const startGuestX = hostSim.dummy.x;
  for (let i = 0; i < 12; i++) {
    hostSim.step(1 / 60, createEmptyInput());
  }
  assert.ok(hostSim.dummy.x < startGuestX || hostSim.dummy.action !== 'idle', 'Guest input must drive P2 on Host');

  const snap = hostSim.exportNetSnapshot(['block_clang']);
  guestSim.applyNetSnapshot(snap);
  assert.equal(Math.round(guestSim.dummy.hp), Math.round(hostSim.dummy.hp));
  assert.equal(Math.round(guestSim.player.hp), Math.round(hostSim.player.hp));
});


test('Dual-Sim Online PvP: Guest runs full native VFX & local combat + gentle host reconciliation', () => {
  const hostSim = new DojoSimulation();
  const guestSim = new DojoSimulation();
  hostSim.startOnlinePvpMatch('crimson', 'void', 'host');
  guestSim.startOnlinePvpMatch('crimson', 'void', 'guest');

  // Host triggers Skill 1 (Iaido Blink Slash) -> relayed via host_input -> Guest executes FULL sim & spawns VFX!
  const hostInp = createEmptyInput();
  hostInp.skill1JustPressed = true;
  guestSim.setRemoteHostInput(encodeInputBits(hostInp));

  // Guest simultaneously presses Attack locally -> instant 0ms local action on P2!
  const guestLocalInp = createEmptyInput();
  guestLocalInp.attackJustPressed = true;
  hostSim.setRemoteGuestInput(encodeInputBits(guestLocalInp));

  let guestSawVfx = false;
  for (let i = 0; i < 16; i++) {
    hostSim.step(1 / 60, i === 0 ? hostInp : createEmptyInput());
    guestSim.step(1 / 60, i === 0 ? guestLocalInp : createEmptyInput());
    if (
      guestSim.smears.some((s) => s.active) ||
      guestSim.afterimages.some((a) => a.active) ||
      guestSim.sparks.some((p) => p.active)
    ) {
      guestSawVfx = true;
    }
  }
  assert.equal(guestSawVfx, true, 'Guest MUST spawn full native combat VFX during Online PvP');

  // Authoritative host reconciliation syncs HP cleanly without breaking Guest sim
  hostSim.player.hp = 77;
  const snap = hostSim.exportNetSnapshot();
  guestSim.applyNetSnapshot(snap);
  assert.equal(Math.round(guestSim.player.hp), 77);
});


test('Online PvP 100ms-Latency Resilience: Guest skills/VFX/audio are NEVER cut off by stale Host snapshots & rapid taps never drop', () => {
  const hostSim = new DojoSimulation();
  const guestSim = new DojoSimulation();
  hostSim.startOnlinePvpMatch('crimson', 'void', 'host');
  guestSim.startOnlinePvpMatch('crimson', 'void', 'guest');

  // Capture a STALE Host snapshot (before Host knows Guest moved or cast Skill 1)
  const staleHostSnap = hostSim.exportNetSnapshot();

  // Guest presses Move Left + Skill 1 locally
  const guestSkillInp = createEmptyInput();
  guestSkillInp.moveX = -1;
  guestSkillInp.skill1JustPressed = true;
  const skillBits = encodeInputBits(guestSkillInp);

  // Simulate rapid tap + release arriving on Host BEFORE Host ticks (OR-latch must preserve Skill 1!)
  hostSim.setRemoteGuestInput(skillBits);
  hostSim.setRemoteGuestInput(0);

  // Step Guest 3 frames with local Skill 1
  const startX = guestSim.dummy.x;
  let guestSounds = 0;
  let guestVfx = false;
  for (let i = 0; i < 6; i++) {
    guestSim.step(1 / 60, i === 0 ? guestSkillInp : createEmptyInput());
    guestSounds += guestSim.drainSounds().length;
    if (
      guestSim.smears.some((s) => s.active) ||
      guestSim.afterimages.some((a) => a.active) ||
      guestSim.sparks.some((p) => p.active)
    ) {
      guestVfx = true;
    }
    // Inject stale Host snapshot mid-skill (simulating 100ms RTT!)
    if (i === 2) {
      guestSim.applyNetSnapshot(staleHostSnap);
    }
  }

  assert.notEqual(guestSim.dummy.action, 'idle', 'Stale Host snapshot MUST NOT cancel Guest active skill!');
  assert.ok(guestSim.dummy.x <= startX, 'Stale Host snapshot MUST NOT rubber-band Guest backwards!');
  assert.equal(guestVfx, true, 'Guest MUST keep full native VFX despite 100ms stale Host snapshot!');
  assert.ok(guestSounds > 0, 'Guest MUST emit native combat SFX!');

  // Verify Host OR-latched Guest Skill 1 even though release (0) arrived before Host stepped!
  hostSim.step(1 / 60, createEmptyInput());
  assert.equal(hostSim.dummy.action, 'skill1', 'Host MUST execute OR-latched Guest Skill 1 without dropping tap!');
});

test('Online PvP Symmetric Local-Authority: Guest walking never rubberbands, hitstop/skill buffers fire cleanly, and Host syncs guest_state', () => {
  const hostSim = new DojoSimulation();
  const guestSim = new DojoSimulation();
  hostSim.startOnlinePvpMatch('crimson', 'azure', 'host');
  guestSim.startOnlinePvpMatch('crimson', 'azure', 'guest');

  // 1. Guest walks left continuously for 1.0s while receiving 200ms-stale Host snapshots every 3 ticks -> ZERO backwards pull!
  const staleSnap = hostSim.exportNetSnapshot();
  let prevX = guestSim.dummy.x;
  let backwardsPulls = 0;
  for (let i = 0; i < 60; i++) {
    const walkLeft = createEmptyInput();
    walkLeft.moveX = -1;
    guestSim.step(ARENA.FIXED_DT, walkLeft);
    if (i % 3 === 0) {
      // Simulate stale Host snapshot still at original spawn x=1200 AND even stale hurt action!
      guestSim.applyNetSnapshot({
        ...staleSnap,
        p2: { ...staleSnap.p2, act: 'hurt', at: 0.05, ad: 0.4 },
      });
    }
    if (guestSim.dummy.x > prevX + 0.01) {
      backwardsPulls++;
    }
    prevX = guestSim.dummy.x;
  }
  assert.equal(backwardsPulls, 0, 'Guest must NEVER be pulled backwards while walking');
  assert.notEqual(guestSim.dummy.action, 'hurt', 'Stale Host hurt snapshot must NEVER lock Guest');
  assert.ok(guestSim.dummy.x < 1020, `Guest should walk smoothly left without teleporting back (got x=${guestSim.dummy.x})`);

  // 2. Host applies Guest's exported guest_state and moves dummy smoothly toward Guest
  const gs = guestSim.exportGuestState();
  const hostDummyBefore = hostSim.dummy.x;
  for (let i = 0; i < 6; i++) {
    hostSim.applyGuestState(gs);
  }
  assert.ok(hostSim.dummy.x < hostDummyBefore - 80, 'Host must track Guest position via applyGuestState');

  // 3. Guest Skill 1 pressed DURING hitstopTimer is buffered and fires as soon as hitstop ends (no frozen skills!)
  const guestSim2 = new DojoSimulation();
  guestSim2.startOnlinePvpMatch('crimson', 'crimson', 'guest');
  (guestSim2 as unknown as { hitstopTimer: number }).hitstopTimer = 0.06;
  const s1Tap = createEmptyInput();
  s1Tap.skill1JustPressed = true;
  guestSim2.step(ARENA.FIXED_DT, s1Tap); // pressed during hitstop
  let firedSkill1 = false;
  for (let i = 0; i < 12; i++) {
    guestSim2.step(ARENA.FIXED_DT, createEmptyInput());
    if (guestSim2.dummy.action === 'skill1') firedSkill1 = true;
  }
  assert.equal(firedSkill1, true, 'Guest Skill 1 pressed during hitstop must buffer and fire cleanly');
});

test('Online PvP Roblox Client Ownership: lagging Guest updates Host to NEW coordinate on recovery, stale remote inputs stop ghost-running, and out-of-order packets drop', () => {
  const hostSim = new DojoSimulation();
  const guestSim = new DojoSimulation();
  hostSim.startOnlinePvpMatch('crimson', 'azure', 'host');
  guestSim.startOnlinePvpMatch('crimson', 'azure', 'guest');

  // 1. Guest lags for 0.8s and walks far left to new coordinate x ~ 900 on Guest's own screen
  for (let i = 0; i < 48; i++) {
    const walkLeft = createEmptyInput();
    walkLeft.moveX = -1;
    guestSim.step(ARENA.FIXED_DT, walkLeft);
  }
  const guestNewX = guestSim.dummy.x;
  assert.ok(guestNewX < 1020, 'Guest moves freely during lag without rubberbanding');

  // 2. Host meanwhile had a stale hurt state on dummy + stale moveX input > 250ms -> idle timeout zeroes moveX
  hostSim.setRemoteGuestInput(1); // LEFT held before lag
  for (let i = 0; i < 20; i++) {
    hostSim.step(ARENA.FIXED_DT, createEmptyInput());
  }
  hostSim.dummy.action = 'hurt';
  hostSim.dummy.hitstunTimer = 0.2;

  // 3. Guest recovers from lag and sends newest guest_state (seq=10) -> Host MUST update to Guest's NEW coordinate!
  const gsNew = guestSim.exportGuestState();
  gsNew.seq = 10;
  hostSim.applyGuestState(gsNew);
  assert.ok(
    Math.abs(hostSim.dummy.x - guestNewX) < 120,
    `Host must update to Guest newest coordinate after lag (hostDummy=${hostSim.dummy.x}, guestNew=${guestNewX})`
  );

  // 4. Out-of-order old guest_state (seq=3) MUST be ignored (no snapping back to old x=1200!)
  const hostXAfterRecovery = hostSim.dummy.x;
  hostSim.applyGuestState({ x: 1200, y: ARENA.FLOOR_Y, vx: 0, vy: 0, fc: -1, gr: true, seq: 3 });
  assert.equal(hostSim.dummy.x, hostXAfterRecovery, 'Out-of-order older guest_state must NEVER pull Host back');

  // 5. Out-of-order older Host snapshot (t=1.0 after t=2.0) MUST be ignored on Guest
  const snapNew = hostSim.exportNetSnapshot();
  snapNew.t = 2.0;
  snapNew.p1.x = 500;
  guestSim.applyNetSnapshot(snapNew);
  const hostOnGuestAfterNew = guestSim.player.x;
  const snapOld = hostSim.exportNetSnapshot();
  snapOld.t = 1.0;
  snapOld.p1.x = 1200;
  guestSim.applyNetSnapshot(snapOld);
  assert.equal(guestSim.player.x, hostOnGuestAfterNew, 'Out-of-order older Host snapshot must be ignored');
});

test('Online PvP Roblox-Style Neutral Server: 50-50 symmetric peer_sync, zero self-rubberband, out-of-order drop, hit_claim emission & server vitals_sync KO', () => {
  const hostSim = new DojoSimulation();
  const guestSim = new DojoSimulation();
  hostSim.startOnlinePvpMatch('crimson', 'azure', 'host');
  guestSim.startOnlinePvpMatch('crimson', 'azure', 'guest');

  // 1. Both Host and Guest move independently; peer_sync updates ONLY remote fighter, never local fighter
  for (let i = 0; i < 30; i++) {
    const p1In = createEmptyInput();
    p1In.moveX = 1;
    const p2In = createEmptyInput();
    p2In.moveX = -1;
    hostSim.step(ARENA.FIXED_DT, p1In);
    guestSim.step(ARENA.FIXED_DT, p2In);
    if (i % 2 === 0) {
      const p1Pkt = hostSim.exportLocalPeerSync(encodeInputBits(p1In));
      const p2Pkt = guestSim.exportLocalPeerSync(encodeInputBits(p2In));
      guestSim.applyRemotePeerSync(p1Pkt);
      hostSim.applyRemotePeerSync(p2Pkt);
    }
  }
  assert.ok(Math.abs(hostSim.dummy.x - guestSim.dummy.x) < 90, 'Host tracks Guest cleanly via symmetric peer_sync');
  assert.ok(Math.abs(guestSim.player.x - hostSim.player.x) < 90, 'Guest tracks Host cleanly via symmetric peer_sync');

  // 2. Out-of-order old peer_sync packet (seq=1) MUST be ignored on both sides
  const guestRemoteBefore = guestSim.player.x;
  guestSim.applyRemotePeerSync({
    seq: 1, b: 0, x: 100, y: ARENA.FLOOR_Y, vx: 0, vy: 0, fc: 1, gr: true,
    act: 'idle', at: 0, ad: 0, cs: 0, en: 0, gd: 100, awk: 0,
  });
  assert.equal(guestSim.player.x, guestRemoteBefore, 'Out-of-order peer_sync must be dropped');

  // 3. Neutral Server vitals_sync updates HP & KO identically on BOTH Host and Guest
  hostSim.applyServerVitals({ p1Hp: 64, p2Hp: 0, winner: 'player' });
  guestSim.applyServerVitals({ p1Hp: 64, p2Hp: 0, winner: 'player' });
  assert.equal(hostSim.player.hp, 64);
  assert.equal(guestSim.player.hp, 64);
  assert.equal(hostSim.dummy.hp, 0);
  assert.equal(guestSim.dummy.hp, 0);
  assert.equal(hostSim.winner, 'player');
  assert.equal(guestSim.winner, 'player');
});


test('THE PHYSICIST (Anti-Bug #1): Strict Action Lockout ignores M1/Jump/Dash/Block/other skills; ONLY allows Ult S1 -> S2 branch during 7.5s-10.2s window', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('physicist', true);
  sim.setPhase('playing');
  sim.player.x = 760;
  sim.dummy.x = 920;

  // Cast Base S1
  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.equal(sim.physicistScene.activeSkill, 'base_s1');
  const initialCastId = sim.physicistScene.castId;

  // Spam M1, Jump, Dash, Block, Skill 2 -> ALL must be HARD-IGNORED
  for (let i = 0; i < 15; i++) {
    stepFrames(sim, 1, {
      attackJustPressed: true,
      jumpJustPressed: true,
      dashJustPressed: true,
      blockHeld: true,
      skill2JustPressed: true,
    });
  }
  assert.equal(sim.physicistScene.activeSkill, 'base_s1', 'Must stay strictly locked in base_s1');
  assert.equal(sim.physicistScene.castId, initialCastId, 'castId must never re-trigger during active skill');
  assert.equal(sim.player.action, 'skill1');

  // Test Ult S1 -> S2 branch window (7.5s-10.2s)
  sim.resetAndRefill(true);
  sim.player.awakeningTimer = 15;
  sim.player.x = 800;
  sim.dummy.x = 910;
  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.equal(sim.physicistScene.activeSkill, 'ult_s1');

  // Advance to 2.2s (inside reactive u1_lift_accrete sphere-formation window)
  stepFrames(sim, Math.round(2.2 * 60), {});
  assert.equal(sim.physicistScene.activeSkill, 'ult_s1');
  assert.equal(sim.physicistScene.hitLanded, true, 'Ult S1 probe must land in range');
  assert.equal(sim.physicistScene.branchWindowOpen, true, 'Branch window must be open during u1_lift_accrete');

  // Press Skill 2 -> cleanly transitions to Ult Chain 1+2 (> ABSOLUTE EVENT HORIZON)
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.physicistScene.activeSkill, 'ult_chain_12', 'Must branch cleanly into ult_chain_12');
});

test('THE PHYSICIST (Anti-Bug #2): Base S1/S2 blockability, Double-Jump cleanly dodges Base S2 (<=88px rail), and clean whiff recovery (no ghost cutscenes)', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('physicist', true);
  sim.setPhase('playing');

  // 1. Base S2 Double-Jump Dodge: opponent at height 125px (> 88px rail) takes ZERO damage & triggers clean whiff recovery
  sim.player.x = 700;
  sim.dummy.x = 920;
  const hpBeforeDodge = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.physicistScene.activeSkill, 'base_s2');
  // Hold dummy at double-jump height (125px off floor) across reactive dash window 0.55s-1.1s
  for (let i = 0; i < Math.round(1.15 * 60); i++) {
    sim.dummy.y = ARENA.FLOOR_Y - 125;
    sim.dummy.vy = 0;
    sim.dummy.grounded = false;
    stepFrames(sim, 1, {});
  }
  assert.equal(sim.dummy.hp, hpBeforeDodge, 'Double-jumping opponent (>88px) must take ZERO phantom damage from Base S2');
  assert.equal(sim.physicistScene.whiffed, true, 'Dodged Base S2 must enter clean whiff recovery, NOT ghost cutscene');
  assert.equal(sim.physicistScene.hitLanded, false);

  // 2. Base S2 Block: blocking opponent takes reduced chip (4 dmg) & enters clean block recovery
  sim.resetAndRefill(true);
  sim.setTrainingDummyBehavior('auto-block');
  sim.player.x = 760;
  sim.dummy.x = 900;
  const hpBeforeBlock = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  stepFrames(sim, Math.round(0.9 * 60), {});
  assert.equal(sim.physicistScene.blocked, true, 'Blocking opponent must block Base S2 cleanly');
  assert.ok(hpBeforeBlock - sim.dummy.hp <= 6, 'Blocked Base S2 must only deal small chip damage');

  // 3. Ult S1 whiff at long range -> clean 1.4s recovery, zero ghost cutscene
  sim.setTrainingDummyBehavior('stationary');
  sim.resetAndRefill(true);
  sim.player.awakeningTimer = 15;
  sim.player.x = 400;
  sim.dummy.x = 1350;
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, Math.round(0.65 * 60), {});
  assert.equal(sim.physicistScene.whiffed, true, 'Long-range Ult S1 miss must whiff cleanly');
  assert.equal(sim.physicistScene.hitLanded, false);
});

test('THE PHYSICIST (Anti-Bug #3): Exact 8s/15s/30s durations, Ult 1+2 empties Ult & exits Awakened, and mid-cutscene reset restores timeScale=1 & cameraOverride=null', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('physicist', true);
  sim.setPhase('playing');

  // 1. Awakening Cutscene exact 15.0s duration
  sim.player.energy = sim.player.maxEnergy;
  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.equal(sim.awakeningCutsceneDuration, 15.0, 'Physicist Awakening must be exact 15.0s');
  assert.equal(sim.physicistScene.activeSkill, 'awakening');

  // Mid-cutscene reset must restore everything cleanly!
  stepFrames(sim, 60, {});
  sim.resetAndRefill(true);
  assert.equal(sim.physicistScene.activeSkill, 'none', 'Reset must clear activeSkill');
  assert.equal(sim.physicistScene.cameraOverride, null, 'Reset must clear cameraOverride');
  assert.equal(sim.timeScale, 1, 'Reset must restore timeScale=1');

  // 2. Base S1 exact 8.0s active duration
  sim.player.x = 760;
  sim.dummy.x = 910;
  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.equal(sim.physicistScene.duration, 8.0, 'Base S1 must be exact 8.0s');
  stepFrames(sim, Math.round(8.15 * 60), {});
  assert.equal(sim.physicistScene.activeSkill, 'none', 'Base S1 must finish and clean up cleanly after 8.0s');

  // 3. Ult Chain 1+2 exact 30.0s finale -> consumes ALL Ult & exits Awakened + lands opponent cleanly
  sim.resetAndRefill(true);
  sim.player.awakeningTimer = 15;
  sim.player.energy = sim.player.maxEnergy;
  sim.player.x = 800;
  sim.dummy.x = 910;
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, Math.round(2.2 * 60), {});
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.physicistScene.activeSkill, 'ult_chain_12');
  assert.equal(sim.physicistScene.duration, 22.0, 'Ult Chain 1+2 reactive sequence duration');

  // Run all 30.0s + 1.5s landing settle
  stepFrames(sim, Math.round(31.5 * 60), {});
  assert.equal(sim.physicistScene.activeSkill, 'none', 'Ult Chain 1+2 must clean up after 30.0s');
  assert.equal(sim.player.energy, 0, 'Ult Chain 1+2 must consume ALL Ult meter (energy === 0)');
  assert.equal(sim.player.awakeningTimer, 0, 'Ult Chain 1+2 must exit Awakened form (awakeningTimer === 0)');
  assert.equal(sim.timeScale, 1, 'timeScale must be restored to 1.0');
  assert.equal(sim.physicistScene.cameraOverride, null, 'cameraOverride must be null');
  assert.ok(sim.dummy.y <= ARENA.FLOOR_Y && sim.dummy.grounded, 'Opponent must land cleanly on ARENA.FLOOR_Y');
});

test('THE PHYSICIST (Anti-Bug #5): Block/Whiff immediately cancels Base S1 pull (no pull on block) & caught victim is stunned while caster cannot spam', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('physicist', true);
  sim.setPhase('playing');

  // 1. Base S1 vs Blocking Opponent -> ZERO pull, immediate block cancel
  sim.resetAndRefill(true);
  sim.setTrainingDummyBehavior('auto-block');
  sim.player.x = 640;
  sim.dummy.x = 960;
  sim.dummy.action = 'block';
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, Math.round(0.55 * 60), {});
  assert.equal(sim.physicistScene.blocked, true, 'Blocking opponent must immediately cancel Base S1');
  assert.equal(sim.physicistScene.hitLanded, false, 'Blocked Base S1 must not enter hit sequence');
  assert.ok(sim.dummy.x >= 950, `Blocked opponent must NOT be pulled (got x=${sim.dummy.x})`);

  // 2. Base S1 Hit -> Opponent is STUNNED (hurt + hitstunTimer > 0) and Caster mashing M1/S2/Ult is ignored
  sim.setTrainingDummyBehavior('stationary');
  sim.resetAndRefill(true);
  sim.player.x = 640;
  sim.dummy.x = 980;
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, Math.round(0.65 * 60), {});
  assert.equal(sim.physicistScene.hitLanded, true, 'Unblocked Base S1 in range must land');
  assert.equal(sim.dummy.action, 'hurt', 'Caught opponent during Base S1 must be stunned in hurt state');
  assert.ok(sim.dummy.hitstunTimer > 0, 'Caught opponent must have active hitstunTimer');
  const castIdBeforeSpam = sim.physicistScene.castId;
  stepFrames(sim, 1, { attackJustPressed: true, skill2JustPressed: true, ultimateJustPressed: true });
  assert.equal(sim.physicistScene.activeSkill, 'base_s1', 'Caster spamming M1/S2/Ult during Base S1 must be ignored');
  assert.equal(sim.physicistScene.castId, castIdBeforeSpam, 'CastId must not reset on spam');
});

test('THE PHYSICIST (Anti-Bug #6): Interrupt-on-Hit cancels skill immediately, Close-range S1 transitions reactively on arrival, and Damage Parity holds', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('physicist', true);
  sim.setPhase('playing');

  // 1. Interrupt-on-Hit: opponent hits Physicist during Base S1 startup -> skill cancels immediately with zero lingering VFX
  sim.player.x = 760;
  sim.dummy.x = 840;
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, 10, {});
  assert.equal(sim.physicistScene.activeSkill, 'base_s1');
  // Simulate opponent hitting Physicist
  (sim as unknown as { applyHit: Function }).applyHit(sim.dummy, sim.player, {
    damage: 20,
    knockbackX: -180,
    knockbackY: 0,
    energyGain: 4,
    hitstop: 0.04,
    isHeavy: false,
    isFinisher: false,
    piercesBlock: false,
    impactX: sim.player.x,
    impactY: sim.player.y - 54,
    slashAngle: 0,
    accentColor: '#ffffff',
    hitSound: 'punch_light',
  });
  assert.equal(sim.physicistScene.activeSkill, 'none', 'Getting hit during skill MUST immediately cancel activeSkill');
  assert.equal(sim.physicistScene.phase, 'none', 'Getting hit MUST reset physicist phase to none');
  assert.equal(sim.physicistScene.gravityPull.active, false, 'Getting hit MUST clear gravityPull VFX');
  assert.equal(sim.physicistScene.formulas.length, 0, 'Getting hit MUST clear lingering formulas');

  // 2. Reactive Spatial Arrival: opponent already 85px away -> S1 pull transitions to s1_charge immediately (<0.75s), NOT waiting 3.6s!
  sim.resetAndRefill(true);
  sim.player.x = 760;
  sim.dummy.x = 845;
  const hpBeforeS1 = sim.dummy.hp;
  stepFrames(sim, 1, { skill1JustPressed: true });
  stepFrames(sim, Math.round(0.65 * 60), {});
  assert.equal(sim.physicistScene.phase, 's1_charge', `Close-range S1 must reactively transition to s1_charge immediately (got ${sim.physicistScene.phase})`);

  // 3. Damage Parity: Base S1 full combo deals >= 80 damage (matching other fighters on 1500/1800 HP)
  stepFrames(sim, Math.round(2.4 * 60), {});
  const s1DamageDealt = hpBeforeS1 - sim.dummy.hp;
  assert.ok(s1DamageDealt >= 80, `Base S1 must deal meaningful damage >= 80 (got ${s1DamageDealt})`);
  assert.equal(sim.physicistScene.activeSkill, 'none', 'Base S1 must finish cleanly after punch & recovery');

  // 4. M1 Hitbox Reach & Finisher Knockback Parity (must connect at 125px reach & launch strongly on Hit 4)
  sim.resetAndRefill(true);
  sim.player.x = 700;
  sim.dummy.x = 825; // 125px away (previously missed at 98px!)
  const hpBeforeM1 = sim.dummy.hp;
  stepFrames(sim, 1, { attackJustPressed: true });
  stepFrames(sim, 22, {});
  assert.ok(sim.dummy.hp < hpBeforeM1, 'Physicist M1 light hit must connect at 125px reach (roster parity)');

  // 5. Long-Range Base S1 Pull (520px): MUST pull opponent all the way to <= 95px BEFORE charging/punching (never punch thin air!)
  sim.resetAndRefill(true);
  sim.player.x = 500;
  sim.dummy.x = 1020; // 520px away
  const hpBeforeFarS1 = sim.dummy.hp;
  stepFrames(sim, 1, { skill1JustPressed: true });
  let distAtCharge = -1;
  let distAtPunch = -1;
  for (let i = 0; i < 240; i++) {
    stepFrames(sim, 1, {});
    if (sim.physicistScene.phase === 's1_charge' && distAtCharge < 0) {
      distAtCharge = Math.abs(sim.dummy.x - sim.player.x);
    }
    if (sim.physicistScene.phase === 's1_punch' && distAtPunch < 0) {
      distAtPunch = Math.abs(sim.dummy.x - sim.player.x);
    }
    if (sim.physicistScene.activeSkill === 'none' && i > 10) break;
  }
  assert.ok(distAtCharge > 0 && distAtCharge <= 95, `Far S1 must pull opponent to <=95px before charge (got ${distAtCharge.toFixed(1)}px)`);
  assert.ok(distAtPunch > 0 && distAtPunch <= 95, `Far S1 must punch opponent at <=95px (got ${distAtPunch.toFixed(1)}px)`);
  assert.ok(hpBeforeFarS1 - sim.dummy.hp >= 80, `Far S1 pull+punch must deal full damage >= 80 (got ${hpBeforeFarS1 - sim.dummy.hp})`);
});

test('Online PvP Fix Pack: 1500 HP vitals, hit_confirmed mid-skill interrupt, cutscene_start lockstep & smooth dead-reckoning', () => {
  // 1. hit_confirmed cancels an active skill on the victim immediately
  const guestSim = new DojoSimulation();
  guestSim.startOnlinePvpMatch('crimson', 'physicist', 'guest');
  guestSim.player.x = 700;
  guestSim.dummy.x = 800;
  stepFrames(guestSim, 1, {});
  // Guest (dummy slot) starts Physicist Base S1
  guestSim.step(1 / 60, { ...createEmptyInput(), skill1JustPressed: true });
  stepFrames(guestSim, 4, {});
  assert.equal(guestSim.physicistScene.activeSkill, 'base_s1', 'Guest Physicist should be mid-Base S1');

  // Server relays hit_confirmed from Host -> Guest's skill MUST cancel immediately and enter hurt!
  guestSim.applyRemoteHitConfirmed({
    attackerSlot: 'host',
    hitId: 1,
    dmg: 22,
    kbx: 320,
    kby: -120,
    stun: 0.42,
    heavy: true,
    pierce: false,
    blocked: false,
  });
  assert.equal(guestSim.physicistScene.activeSkill, 'none', 'hit_confirmed MUST cancel active Physicist skill');
  assert.equal(guestSim.dummy.action, 'hurt', 'hit_confirmed MUST put victim in hurt state');
  assert.ok(guestSim.dummy.hitstunTimer >= 0.4, 'hit_confirmed MUST apply hitstun');
  assert.equal(guestSim.dummy.vx, 320, 'hit_confirmed MUST apply knockback X');

  // 2. cutscene_start forces remote client into Awakening cutscene lockstep
  const hostSim = new DojoSimulation();
  hostSim.startOnlinePvpMatch('crimson', 'physicist', 'host');
  hostSim.player.energy = 100;
  hostSim.step(1 / 60, { ...createEmptyInput(), ultimateJustPressed: true });
  const csPackets = hostSim.drainPendingCutsceneStarts();
  assert.equal(csPackets.length, 1, 'Host triggering Awakening MUST emit cutscene_start packet');
  assert.equal(guestSim.awakeningCutsceneTimer, 0);
  guestSim.applyRemoteCutsceneStart({ owner: 'host', duration: csPackets[0].duration, fighterId: csPackets[0].fighterId });
  assert.ok(guestSim.awakeningCutsceneTimer > 1.0, 'Guest MUST enter Awakening cutscene when receiving cutscene_start');

  // 3. Server vitals_sync at 1500 HP keeps full health bar (never 1-dot 100/1500)
  hostSim.applyServerVitals({ p1Hp: 1500, p2Hp: 1478, winner: null });
  assert.equal(hostSim.player.hp, 1500);
  assert.equal(hostSim.dummy.hp, 1478);

  // 4. Latency-compensated dead-reckoning never yanks moving remote opponent backwards
  const smoothSim = new DojoSimulation();
  smoothSim.startOnlinePvpMatch('crimson', 'azure', 'host');
  smoothSim.pvpPingMs = 80;
  smoothSim.dummy.x = 1000;
  smoothSim.dummy.vx = -320;
  // Incoming packet from 40ms ago reports x=1012, vx=-320 -> extrapolated target is ~999.2, NOT yanking backwards to 1012!
  smoothSim.applyRemotePeerSync({
    slot: 'guest',
    seq: 1,
    b: 1, // LEFT
    x: 1012,
    y: 560,
    vx: -320,
    vy: 0,
    fc: -1,
    gr: true,
    act: 'run',
    at: 0.1,
    ad: 0.5,
    cs: 0,
    en: 20,
    gd: 100,
    awk: 0,
  });
  assert.ok(smoothSim.dummy.x <= 1000.5, `Dead-reckoning must NOT yank remote backward (got x=${smoothSim.dummy.x})`);
});

test('69) Online PvP remote animation/VFX sync triggers native skill effects & OTA manifest security rejects untrusted payloads', async () => {
  const { validateOtaManifest, compareSemver } = await import('./otaUpdater');

  // A) Remote PvP skill1/attack sync MUST trigger full native animations & VFX (NOT silently overwrite remote.action!)
  const hostSim = new DojoSimulation();
  hostSim.startOnlinePvpMatch('crimson', 'azure', 'host');
  hostSim.dummy.x = hostSim.player.x + 150;
  hostSim.dummy.facing = -1;

  // Simulate Guest pressing Skill 1 on their machine: sender exports act='skill1', at=0.016, b=0 (even if edge bit missed!)
  hostSim.applyRemotePeerSync({
    seq: 10,
    b: 0,
    x: hostSim.dummy.x,
    y: hostSim.dummy.y,
    vx: 0,
    vy: 0,
    fc: -1,
    gr: true,
    act: 'skill1',
    at: 0.016,
    ad: 0.72,
    cs: 0,
    en: 40,
    gd: 100,
    awk: 0,
  });

  // Before step(), remote.action must NOT have been prematurely overwritten to 'skill1'
  assert.notEqual(hostSim.dummy.action, 'skill1', 'applyRemotePeerSync must not overwrite remote.action before step()');

  let sawSkill1Action = false;
  let sawAnyVfxOrSound = false;
  for (let i = 0; i < 25; i++) {
    hostSim.step(ARENA.FIXED_DT, createEmptyInput());
    if (hostSim.dummy.action === 'skill1') sawSkill1Action = true;
    const sounds = hostSim.drainSounds();
    if (
      sounds.length > 0 ||
      hostSim.slashArcs.length > 0 ||
      hostSim.sparks.length > 0 ||
      hostSim.shockwaves.length > 0
    ) {
      sawAnyVfxOrSound = true;
    }
  }
  assert.equal(sawSkill1Action, true, 'Remote opponent must execute native skill1 animation via step()');
  assert.equal(sawAnyVfxOrSound, true, 'Remote opponent skill1 must spawn native VFX/particles/SFX on receiver screen');

  // B) OTA Manifest Security Validation (web-security-defender)
  const goodSha = 'a'.repeat(64);
  assert.ok(
    validateOtaManifest({
      version: '1.3.0',
      buildTime: '2026-12-21T00:00:00Z',
      bundleUrl: 'https://crimson-edge.pages.dev/ota-bundle.zip',
      sha256: goodSha,
      sizeBytes: 1024 * 1024,
      notes: 'Update test',
    }),
    'Valid HTTPS trusted manifest must pass'
  );
  assert.equal(
    validateOtaManifest({
      version: '1.3.0',
      bundleUrl: 'https://evil.example/ota-bundle.zip',
      sha256: goodSha,
      sizeBytes: 1024,
    }),
    null,
    'Untrusted domain must be rejected (SSRF/MITM defense)'
  );
  assert.equal(
    validateOtaManifest({
      version: '1.3.0',
      bundleUrl: 'http://crimson-edge.pages.dev/ota-bundle.zip',
      sha256: goodSha,
      sizeBytes: 1024,
    }),
    null,
    'Cleartext HTTP bundleUrl must be rejected'
  );
  assert.equal(
    validateOtaManifest({
      version: '1.3.0',
      bundleUrl: 'https://crimson-edge.pages.dev/ota-bundle.zip',
      sha256: 'short-invalid-hash',
      sizeBytes: 1024,
    }),
    null,
    'Invalid SHA-256 must be rejected'
  );
  assert.equal(compareSemver('1.3.0', '1.2.0'), 1);
  assert.equal(compareSemver('1.2.0', '1.2.0'), 0);
});

test('70. Read-only AI telemetry accurately reports host and guest PvP slots, distance, and cooldowns', () => {
  const sim = new DojoSimulation();
  sim.startOnlinePvpMatch('crimson', 'void', 'host');
  const hostSnap = sim.exportAiTelemetry();
  assert.equal(hostSnap.phase, 'playing');
  assert.equal(hostSnap.mode, 'pvp');
  assert.equal(hostSnap.me.fighter, 'crimson');
  assert.equal(hostSnap.opponent.fighter, 'void');
  assert.equal(hostSnap.relative.dir, 'right');
  assert.ok(hostSnap.relative.distance > 0);
  assert.equal(typeof hostSnap.me.cd.s1, 'number');

  sim.startOnlinePvpMatch('crimson', 'void', 'guest');
  const guestSnap = sim.exportAiTelemetry();
  assert.equal(guestSnap.me.fighter, 'void');
  assert.equal(guestSnap.opponent.fighter, 'crimson');
  assert.equal(guestSnap.relative.dir, 'left');
  assert.equal(guestSnap.relative.distance, hostSnap.relative.distance);
});


test('71. Package 1+2 Game Feel: 3-tier feedback, overlapping hitstop deadline survival, real-time post-FX decay & idempotent reset', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('crimson', false);
  sim.setPhase('playing');

  // Fire a large hit, then a medium hit 30ms later -> hitstop deadline must NOT be shortened
  sim.triggerFeedbackTier('large', 900, 500, 1, 0, '#ff2a4b');
  assert.ok(sim.hitstopTimer >= 0.1, 'large tier should set >= 100ms hitstop');
  assert.ok(sim.chromaKick >= 0.8, 'large tier should kick chromatic aberration');
  assert.ok(sim.cameraZoomKick >= 0.08, 'large tier should layer camera zoom kick');
  assert.ok(sim.screenRipples.some((r) => r.active), 'large tier should spawn screen ripple');
  assert.ok(!sim.groundScorches.some((g) => g.active), 'large tier must NOT spam ground scorch ovals on normal knockback/multi-hit');

  // Step 30ms real time during hitstop freeze -> shake & post-FX must decay on real dt
  const traumaBefore = sim.shakeTrauma;
  const chromaBefore = sim.chromaKick;
  sim.step(0.03, createEmptyInput());
  assert.ok(sim.shakeTrauma < traumaBefore, 'trauma must decay on real dt during hitstop');
  assert.ok(sim.chromaKick < chromaBefore, 'chromaKick must decay on real dt during hitstop');

  // Firing a lighter medium hit while 75ms remains must NOT shorten hitstop below remaining deadline
  const remainingBefore = sim.hitstopTimer;
  sim.triggerFeedbackTier('medium', 920, 500, 1, 0, '#38bdf8');
  assert.ok(sim.hitstopTimer >= remainingBefore, 'overlapping medium hit must not shorten active large hitstop');

  // Advance 1.2s real time -> hitstop, trauma, chromaKick, zoomKick, and screen ripples return cleanly to rest
  for (let i = 0; i < 72; i++) {
    sim.step(1 / 60, createEmptyInput());
  }
  assert.equal(sim.hitstopTimer, 0, 'hitstop must return to 0');
  assert.equal(sim.timeScale, 1, 'timeScale must return to 1.0');
  assert.equal(sim.shakeTrauma, 0, 'trauma must reach 0');
  assert.equal(sim.chromaKick, 0, 'chromaKick must decay to 0');
  assert.equal(sim.cameraZoomKick, 0, 'cameraZoomKick must decay to 0');
  assert.ok(!sim.screenRipples.some((r) => r.active), 'screen ripples must expire cleanly');

  // Idempotent reset cleanup clears lingering scorches & camera kick
  sim.triggerFeedbackTier('large', 800, 500, 1, 0, '#f97316');
  sim.spawnGroundScorch(800, ARENA.FLOOR_Y, 54, '#f97316', true);
  assert.ok(sim.groundScorches.some((g) => g.active));
  sim.resetAndRefill();
  assert.ok(!sim.groundScorches.some((g) => g.active), 'resetAndRefill must clear all ground scorches');
  assert.ok(!sim.screenRipples.some((r) => r.active), 'resetAndRefill must clear all screen ripples');
  assert.equal(sim.chromaKick, 0, 'resetAndRefill must clear chromaKick');
  assert.equal(sim.cameraZoomKick, 0, 'resetAndRefill must clear cameraZoomKick');
});

test('72. Package 1+2 Camera Rig & Arena Stages: framerate-independent follow (30fps vs 144fps), view-rect clamping & stage switching', () => {
  const runCamSim = (fps: number) => {
    const sim = new DojoSimulation();
    sim.setGameMode('training');
    sim.selectFighter('crimson', false);
    sim.setPhase('playing');
    // Place both fighters near far-right arena wall to test clamping + exponential follow parity
    sim.player.x = ARENA.RIGHT_WALL - 40;
    sim.dummy.x = ARENA.RIGHT_WALL - 10;
    const steps = Math.round(fps * 0.5);
    const dt = 1 / fps;
    for (let i = 0; i < steps; i++) {
      sim.step(dt, createEmptyInput());
    }
    return { camX: sim.cameraX, camZoom: sim.cameraZoom };
  };

  const r30 = runCamSim(30);
  const r144 = runCamSim(144);
  assert.ok(Math.abs(r30.camX - r144.camX) < 12, `30fps (${r30.camX}) and 144fps (${r144.camX}) cameraX should match closely`);
  assert.ok(r144.camX <= ARENA.WIDTH - 220, 'cameraX must stay clamped inside arena bounds');

  // Verify selectable stages reflect in HUD snapshot
  const sim = new DojoSimulation();
  assert.equal(sim.getHudSnapshot().stageId, 'dojo');
  sim.setStage('pagoda');
  assert.equal(sim.getHudSnapshot().stageId, 'pagoda');
  sim.setStage('lava');
  assert.equal(sim.getHudSnapshot().stageId, 'lava');
});


test('73. Crimson Katana Fixes & Balance: forward run katana facing both L/R, crimson_crescent true travel angle & anti-infinite skill cooldowns', () => {
  // 1. Cooldowns nerfed moderately to prevent infinite stun-lock cycling
  assert.ok(COMBAT_TUNING.SKILL1_COOLDOWN >= 3.5, 'Crimson Skill 1 cooldown must be >= 3.5s');
  assert.ok(COMBAT_TUNING.SKILL2_COOLDOWN >= 4.0, 'Crimson Skill 2 cooldown must be >= 4.0s');
  assert.ok(COMBAT_TUNING.AWAKENED_SKILL1_COOLDOWN >= 5.0, 'Awakened Skill 1 cooldown must be >= 5.0s');
  assert.ok(COMBAT_TUNING.AWAKENED_SKILL2_COOLDOWN >= 5.4, 'Awakened Skill 2 cooldown must be >= 5.4s');

  // 2. Katana running stance points forward in BOTH right (+1) and left (-1) facing directions (never backwards!)
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('crimson', false);
  sim.setPhase('playing');
  sim.player.action = 'run';
  sim.player.vx = 400;
  sim.player.facing = 1;
  const poseRight = computeSkeletonPose(sim.player, 0.2);
  assert.ok(
    poseRight.swordTip.x > poseRight.swordBase.x,
    `Right-running katana must point right (tip=${poseRight.swordTip.x}, base=${poseRight.swordBase.x})`
  );

  sim.player.vx = -400;
  sim.player.facing = -1;
  const poseLeft = computeSkeletonPose(sim.player, 0.2);
  assert.ok(
    poseLeft.swordTip.x < poseLeft.swordBase.x,
    `Left-running katana must point left (tip=${poseLeft.swordTip.x}, base=${poseLeft.swordBase.x})`
  );

  // 3. Awakened M1 crimson_crescent left-facing projectile has vx < 0 and angle === Math.PI (no double-flip in renderer)
  sim.player.awakeningTimer = 8;
  sim.player.facing = -1;
  sim.player.action = 'idle';
  sim.player.x = 1200;
  sim.dummy.x = 600;
  const atkInp = createEmptyInput();
  atkInp.attackJustPressed = true;
  sim.step(ARENA.FIXED_DT, atkInp);
  stepFrames(sim, 12);
  const wave = sim.projectiles.find((pr) => pr.active && pr.kind === 'crimson_crescent');
  assert.ok(wave, 'Awakened Crimson M1 should spawn crimson_crescent');
  assert.ok(wave!.vx < 0, 'Left-facing crimson_crescent must travel left (vx < 0)');
  assert.ok(
    Math.abs(Math.abs(wave!.angle) - Math.PI) < 0.05,
    `Left-facing crimson_crescent angle should be PI (got ${wave!.angle})`
  );
});

test('74. Package 3 Audio Bus Graph & Adaptive Music: clean state transitions & telemetry in headless environment', () => {
  const audio = new ProceduralAudio();
  assert.equal(audio.getTelemetry().musicIntensity, 'idle');
  audio.updateMusicState(true, false);
  assert.equal(audio.getTelemetry().musicIntensity, 'normal');
  audio.updateMusicState(true, true);
  assert.equal(audio.getTelemetry().pendingMusicIntensity, 'intense');
  audio.setMusicVolume(0.75);
  assert.equal(audio.getTelemetry().musicVolume, 0.75);
  audio.updateMusicState(false, false);
  assert.equal(audio.getTelemetry().musicIntensity, 'idle');
});


test('75. Package 4 Accessibility & Perfect Parry: shakeScale=0 mutes shake, reduceFlashing flag, and <=140ms Perfect Parry window', () => {
  assert.ok(COMBAT_TUNING.PARRY_WINDOW <= 0.141, 'Perfect Parry window must be <= 140ms');
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('crimson', false);
  sim.setPhase('playing');

  // shakeScale = 0 suppresses all camera shake offsets even under large trauma
  sim.setAccessibility(0, true);
  assert.equal(sim.reduceFlashing, true);
  sim.triggerFeedbackTier('large', 900, 500, 1, 0, '#fbbf24');
  sim.step(ARENA.FIXED_DT, createEmptyInput());
  assert.equal(sim.shakeOffsetX, 0, 'shakeOffsetX must be 0 when shakeScale=0');
  assert.equal(sim.shakeOffsetY, 0, 'shakeOffsetY must be 0 when shakeScale=0');
  assert.equal(sim.shakeRoll, 0, 'shakeRoll must be 0 when shakeScale=0');

  // Restoring shakeScale = 1 re-enables camera shake
  sim.setAccessibility(1, false);
  sim.triggerFeedbackTier('large', 900, 500, 1, 0, '#fbbf24');
  sim.step(ARENA.FIXED_DT, createEmptyInput());
  assert.ok(Math.abs(sim.shakeOffsetX) + Math.abs(sim.shakeOffsetY) > 0, 'shake should be active when shakeScale=1');
});

test('76. Weapon Facing Symmetry: Crimson & Awakened Admin forward run blades mirror cleanly on both Left (-1) and Right (+1)', () => {
  const sim = new DojoSimulation();
  sim.setGameMode('training');
  sim.selectFighter('admin', false);
  sim.setPhase('playing');
  sim.player.awakeningTimer = 8;
  sim.player.action = 'run';

  sim.player.facing = 1;
  sim.player.vx = 400;
  const adminR = computeSkeletonPose(sim.player, 0.2);
  assert.ok(adminR.swordTip.x > adminR.swordBase.x, 'Awakened Admin running right must point blade right');

  sim.player.facing = -1;
  sim.player.vx = -400;
  const adminL = computeSkeletonPose(sim.player, 0.2);
  assert.ok(adminL.swordTip.x < adminL.swordBase.x, 'Awakened Admin running left must point blade left');
});

test('77. Package 5 BO3 Rounds & Post-Match Stats: 1v1 Bot BO3 advances to Round 2 after 1st KO and finishes at 2 round wins with valid Rank', () => {
  const sim = new DojoSimulation();
  sim.setBestOfRounds(3);
  sim.setGameMode('bot');
  sim.selectFighter('crimson', true);
  sim.setPhase('playing');
  assert.equal(sim.currentRound, 1);
  assert.equal(sim.playerRoundWins, 0);

  sim.dummy.hp = 1;
  sim.winner = 'player';
  sim.koSlowMoTimer = 0.05;
  for (let i = 0; i < 6; i++) sim.step(ARENA.FIXED_DT, createEmptyInput());
  assert.equal(sim.playerRoundWins, 1, 'Round 1 win increments playerRoundWins to 1');
  assert.equal(sim.currentRound, 2, 'BO3 advances cleanly to Round 2');
  assert.equal(sim.phase, 'playing', 'BO3 stays in playing phase until 2 wins');

  sim.winner = 'player';
  sim.koSlowMoTimer = 0.05;
  for (let i = 0; i < 6; i++) sim.step(ARENA.FIXED_DT, createEmptyInput());
  assert.equal(sim.playerRoundWins, 2);
  assert.equal(sim.phase, 'ko', 'BO3 enters ko overlay once 2 round wins reached');
  const snap = sim.getHudSnapshot();
  assert.ok(['S', 'A', 'B', 'C'].includes(snap.matchRank), 'Valid S/A/B/C match rank returned');
});

test('78. Package 5 Arcade Tower: 5-stage ladder escalates difficulty, rotates arena stages, and heals +45% HP between floors', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('arcade');
  sim.setPhase('playing');
  assert.equal(sim.arcadeStage, 1);
  assert.equal(sim.stageId, 'dojo');
  assert.equal(sim.botDifficulty, 'normal');

  sim.player.hp = Math.round(sim.player.maxHp * 0.4);
  const beforeHp = sim.player.hp;
  sim.advanceArcadeStage();
  assert.equal(sim.arcadeStage, 2);
  assert.equal(sim.stageId, 'pagoda');
  assert.ok(sim.player.hp > beforeHp, 'Player receives +45% HP recovery between arcade floors');

  sim.advanceArcadeStage();
  assert.equal(sim.arcadeStage, 3);
  assert.equal(sim.stageId, 'lava');
  assert.equal(sim.botDifficulty, 'aggressive', 'Floor 3+ escalates AI difficulty to aggressive');
});

test('79. Package 5 Endless Survival: KOing opponent auto-advances to next wave with +32% HP heal and scaled opponent HP', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('survival');
  sim.setPhase('playing');
  assert.equal(sim.survivalWave, 1);

  const baseMaxHp = sim.player.maxHp;
  sim.player.hp = Math.round(baseMaxHp * 0.5);
  sim.winner = 'player';
  sim.koSlowMoTimer = 0.05;
  for (let i = 0; i < 6; i++) sim.step(ARENA.FIXED_DT, createEmptyInput());
  assert.equal(sim.survivalWave, 2, 'Survival auto-advances to Wave 2 after opponent KO');
  assert.equal(sim.phase, 'playing', 'Survival stays in playing phase on wave clear');
  assert.ok(sim.player.hp > Math.round(baseMaxHp * 0.5), 'Survival heals player +32% HP on wave clear');
});


test('80. OTA Mandatory Update Rule: enforces auto-update when app < 0.5.0 or lags >= 0.5 version behind latest', () => {
  assert.equal(isMandatoryOtaUpdate('0.4.0', '1.7.0'), true, 'App < 0.5.0 must force auto-update');
  assert.equal(isMandatoryOtaUpdate('1.1.0', '1.7.0'), true, 'App lagging 0.6 behind latest must force auto-update');
  assert.equal(isMandatoryOtaUpdate('1.2.0', '1.7.0'), true, 'App lagging exactly 0.5 behind latest must force auto-update');
  assert.equal(isMandatoryOtaUpdate('1.3.0', '1.7.0'), false, 'App lagging 0.4 behind latest stays optional');
  assert.equal(isMandatoryOtaUpdate('1.6.0', '1.7.0'), false, 'App lagging 0.1 behind latest stays optional');
  assert.equal(isMandatoryOtaUpdate('1.7.0', '1.7.0'), false, 'Up-to-date app is not mandatory');
});

test('81. Goi 1 VFX Overhaul: melee hit spawns pooled 5-layer impact VFX (impactCores, inkSmokeWisps, floorDustPuffs) within hard caps', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('training');
  sim.setPhase('playing');
  sim.player.x = 880;
  sim.dummy.x = 955;
  sim.player.facing = 1;
  sim.dummy.facing = -1;

  // Trigger melee slash & step until contact
  const atkInput = createEmptyInput();
  atkInput.attackJustPressed = true;
  sim.step(ARENA.FIXED_DT, atkInput);
  for (let i = 0; i < 16; i++) {
    sim.step(ARENA.FIXED_DT, createEmptyInput());
  }

  const activeCores = sim.impactCores.filter((c) => c.active).length;
  const activeInk = sim.inkSmokeWisps.filter((w) => w.active).length;
  const activeDust = sim.floorDustPuffs.filter((d) => d.active).length;

  assert.ok(activeInk > 0, 'Melee slash/impact spawns dark ink smoke trail wisps');
  assert.ok(activeDust > 0 || activeCores > 0, 'Melee hit spawns 5-layer impact core or floor dust');
  assert.equal(sim.impactCores.length, 24, 'ImpactCore pool stays capped at 24');
  assert.equal(sim.inkSmokeWisps.length, 56, 'InkSmokeWisp pool stays capped at 56');
  assert.equal(sim.floorDustPuffs.length, 36, 'FloorDustPuff pool stays capped at 36');
});


test('82. Goi 2 Elemental VFX & Directional Parity: Azure palm projectile and Crimson Iaido wave obey strict left/right facing symmetry', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('azure', false);
  sim.setGameMode('training');
  sim.setPhase('playing');

  // Fire palm right (+1)
  sim.player.x = 760;
  sim.dummy.x = 1220;
  sim.player.facing = 1;
  const s1Right = createEmptyInput();
  s1Right.skill1JustPressed = true;
  sim.step(ARENA.FIXED_DT, s1Right);
  for (let i = 0; i < 20; i++) sim.step(ARENA.FIXED_DT, createEmptyInput());
  const rightProj = sim.projectiles.find((p) => p.active && p.owner === 'player');
  assert.ok(rightProj, 'Azure S1 spawns active projectile facing right');
  assert.equal(rightProj.facing, 1);
  assert.ok(rightProj.vx > 0, 'Right-facing projectile travels right (+vx)');

  // Reset and fire left (-1)
  sim.rematch();
  sim.selectFighter('azure', false);
  sim.setGameMode('training');
  sim.setPhase('playing');
  sim.player.x = 1220;
  sim.dummy.x = 760;
  sim.player.facing = -1;
  const s1Left = createEmptyInput();
  s1Left.skill1JustPressed = true;
  sim.step(ARENA.FIXED_DT, s1Left);
  for (let i = 0; i < 20; i++) sim.step(ARENA.FIXED_DT, createEmptyInput());
  const leftProj = sim.projectiles.find((p) => p.active && p.owner === 'player');
  assert.ok(leftProj, 'Azure S1 spawns active projectile facing left');
  assert.equal(leftProj.facing, -1);
  assert.ok(leftProj.vx < 0, 'Left-facing projectile travels left (-vx)');
});


test('83. Awakened Crimson Swordsman M1 finisher preserves strong knockback even when flying crescent hits', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('training');
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10;
  sim.player.x = 760;
  sim.dummy.x = 860;
  sim.player.facing = 1;

  // Trigger M1 3rd hit (attack3 finisher) directly in Awakened state
  sim.player.action = 'attack3';
  sim.player.actionTime = 0;
  sim.player.actionDuration = 0.44;
  sim.player.hitApplied = false;
  sim.player.strikeLungeApplied = false;

  let peakKnockbackVx = 0;
  let finalDummyVx = 0;
  let dummyMovedRight = false;
  const startDummyX = sim.dummy.x;
  for (let i = 0; i < 45; i++) {
    sim.step(ARENA.FIXED_DT, createEmptyInput());
    if (sim.dummy.vx > peakKnockbackVx) peakKnockbackVx = sim.dummy.vx;
    if (sim.dummy.x > startDummyX + 60) dummyMovedRight = true;
    finalDummyVx = sim.dummy.vx;
  }

  assert.ok(
    peakKnockbackVx >= 600,
    `Awakened Crimson M1 finisher must launch opponent with strong knockback (>=600), got peak ${peakKnockbackVx} (final ${finalDummyVx})`
  );
  assert.ok(dummyMovedRight, 'Dummy must visibly fly back on Awakened Crimson M1 finisher');
});

test('84. Rapid multi-hit combat throttles ground scorches, floor dust, and screen ripples (zero spam/lag) and caps impact flashes <= 3/s', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('training');
  sim.setPhase('playing');

  // Rapidly fire 12 heavy feedback bursts in 12 consecutive frames (simulating multi-hit beam)
  for (let i = 0; i < 12; i++) {
    sim.spawnGroundScorch(900 + i * 4, ARENA.FLOOR_Y, 54, '#ff2a4b');
    sim.spawnScreenRipple(900 + i * 4, ARENA.FLOOR_Y - 50, 220, 0.3, '#ff2a4b', 1.0);
    sim.step(ARENA.FIXED_DT, createEmptyInput());
  }

  const activeScorches = sim.groundScorches.filter((g) => g.active).length;
  const activeRipples = sim.screenRipples.filter((r) => r.active).length;
  assert.ok(activeScorches <= 2, `Ground scorches must be throttled on rapid multi-hit (<=2), got ${activeScorches}`);
  assert.ok(activeRipples <= 2, `Screen ripples must be throttled on rapid multi-hit (<=2), got ${activeRipples}`);

  // Verify <= 3 flashes/s photosensitivity cap on triggerImpactFlash
  sim.reduceFlashing = false;
  let triggeredCount = 0;
  for (let i = 0; i < 6; i++) {
    sim.impactFlashFrames = 0;
    // Call via internal method cast for deterministic unit check
    (sim as unknown as { triggerImpactFlash: (m: string, f: number) => void }).triggerImpactFlash('bw', 2);
    if (sim.impactFlashFrames > 0) triggeredCount += 1;
  }
  assert.equal(triggeredCount, 3, `Impact flashes must be strictly capped at <=3 per second, got ${triggeredCount}`);
});


test('85. Package 4 Audio Design: perceptual dB slider curve, -1 dBTP headroom ceiling & independent SFX/Music buses', () => {
  assert.equal(linearSliderToDb(0), -Infinity, '0% slider must map to -Infinity dB');
  assert.equal(sliderToGainDb(0), 0, '0% slider must output true silence (0 gain)');
  const gain50 = sliderToGainDb(0.5, -1, -42);
  const gain100 = sliderToGainDb(1.0, -1, -42);
  assert.ok(gain50 > 0 && gain50 < gain100, 'dB gain must increase monotonically');
  assert.ok(gain100 <= 0.892, `100% master ceiling must stay at or below -1 dBTP (~0.891), got ${gain100}`);

  const audio = new ProceduralAudio();
  audio.setMusicVolume(0.7);
  audio.setVolume(0); // Mute SFX bus only
  const tel = audio.getTelemetry();
  assert.equal(tel.sfxVolume, 0, 'SFX bus should be 0');
  assert.equal(tel.sfxDb, -Infinity, 'SFX dB should be -Infinity at 0');
  assert.equal(tel.musicVolume, 0.7, 'Muting SFX bus must NEVER zero Music bus');
  assert.ok(Number.isFinite(tel.musicDb), 'Music dB must remain active when SFX is 0');
});

test('86. Package 4 Adaptive Music: bar-synced normal<->intense transitions & clean idle reset', () => {
  const audio = new ProceduralAudio();
  audio.updateMusicState(true, false);
  assert.equal(audio.getTelemetry().musicIntensity, 'normal', 'Starts in normal combat intensity from idle');

  // Requesting intense mid-bar queues pendingMusicIntensity until bar line (step 0)
  audio.updateMusicState(true, true);
  assert.equal(audio.getTelemetry().pendingMusicIntensity, 'intense', 'Intense state queued for bar line');
  assert.equal(audio.getTelemetry().musicIntensity, 'normal', 'Active intensity waits cleanly for bar line');

  // Exiting combat resets immediately to idle
  audio.updateMusicState(false, false);
  assert.equal(audio.getTelemetry().musicIntensity, 'idle', 'Exiting combat resets music immediately to idle');
});


test('87. Crimson Rework Package A: Air S2 -> S1 within 0.5s triggers Heavenly Impale (mid-air suspension, 1.0s ground pin, yank & kick, 8s CD)', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('training');
  sim.setPhase('playing');
  sim.player.x = 760;
  sim.dummy.x = 850;
  sim.player.facing = 1;

  // Press S2 (Rising Crescent launches airborne & opens 0.5s combo window)
  const s2 = createEmptyInput();
  s2.skill2JustPressed = true;
  sim.step(ARENA.FIXED_DT, s2);
  for (let i = 0; i < 12; i++) sim.step(ARENA.FIXED_DT, createEmptyInput());
  assert.equal(sim.player.grounded, false, 'Crimson must be airborne during S2');
  assert.ok(sim.player.crimsonAirComboWindow > 0, '0.5s Air Special window must be open');

  // Press S1 within 0.5s -> triggers Heavenly Impale!
  const s1 = createEmptyInput();
  s1.skill1JustPressed = true;
  sim.step(ARENA.FIXED_DT, s1);
  assert.equal(sim.player.crimsonSpecialPhase, 'teleport_lock', 'Must enter teleport_lock phase');
  assert.ok(sim.player.crimsonSpecialCooldown >= 7.8, 'Cooldown must be 8.0s');
  assert.ok(sim.dummy.suspendedTimer > 0, 'Opponent must be suspended mid-air so they never fall early');
  assert.equal(sim.dummy.grounded, false, 'Opponent must stay airborne during teleport_lock');

  const seenPhases = new Set<string>([sim.player.crimsonSpecialPhase]);
  let peakKickVx = 0;
  const startHp = sim.dummy.hp;
  for (let i = 0; i < 160; i++) {
    sim.step(ARENA.FIXED_DT, createEmptyInput());
    const curPhase: string = sim.player.crimsonSpecialPhase;
    if (curPhase !== 'none') {
      seenPhases.add(curPhase);
    }
    if (sim.dummy.vx > peakKickVx) peakKickVx = sim.dummy.vx;
  }

  assert.ok(seenPhases.has('plunge_impale'), 'Must execute plunge_impale phase');
  assert.ok(seenPhases.has('pin_hold'), 'Must execute 1.0s pin_hold phase');
  assert.ok(seenPhases.has('yank_kick'), 'Must execute yank_kick finisher phase');
  assert.ok(sim.dummy.hp < startHp, 'Heavenly Impale must deal impale + kick damage');
  assert.ok(peakKickVx >= 600, `Final kick must launch opponent away (>=600), got ${peakKickVx}`);
  assert.equal(sim.player.crimsonSpecialPhase, 'none', 'Phase must reset cleanly to none on completion');
});

test('88. Crimson Rework Package A: Air Special does NOT trigger after 0.5s window expires', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('training');
  sim.setPhase('playing');
  sim.player.x = 760;
  sim.dummy.x = 850;
  sim.player.facing = 1;

  const s2 = createEmptyInput();
  s2.skill2JustPressed = true;
  sim.step(ARENA.FIXED_DT, s2);
  // Wait 0.55s (> 0.5s window)
  for (let i = 0; i < 65; i++) sim.step(ARENA.FIXED_DT, createEmptyInput());
  assert.equal(sim.player.crimsonAirComboWindow, 0, '0.5s window must expire');

  const s1 = createEmptyInput();
  s1.skill1JustPressed = true;
  sim.step(ARENA.FIXED_DT, s1);
  assert.equal(sim.player.crimsonSpecialPhase, 'none', 'Air Special must NOT trigger after 0.5s window expires');
});


test('89. Crimson Rework Package B Fix: Pinned opponent sets crimsonPinnedTimer face-down during pin_hold and clears on yank_kick', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('training');
  sim.setPhase('playing');
  sim.player.x = 760;
  sim.dummy.x = 850;
  sim.player.facing = 1;

  const s2 = createEmptyInput();
  s2.skill2JustPressed = true;
  sim.step(ARENA.FIXED_DT, s2);
  for (let i = 0; i < 8; i++) sim.step(ARENA.FIXED_DT, createEmptyInput());
  const s1 = createEmptyInput();
  s1.skill1JustPressed = true;
  sim.step(ARENA.FIXED_DT, s1);

  let sawPinnedFaceDown = false;
  let clearedOnYankKick = false;
  for (let i = 0; i < 160; i++) {
    sim.step(ARENA.FIXED_DT, createEmptyInput());
    if (sim.player.crimsonSpecialPhase === 'pin_hold' && sim.dummy.crimsonPinnedTimer > 0 && sim.dummy.grounded) {
      sawPinnedFaceDown = true;
    }
    if (sim.player.crimsonSpecialPhase === 'yank_kick' && sim.dummy.crimsonPinnedTimer === 0) {
      clearedOnYankKick = true;
    }
  }
  assert.ok(sawPinnedFaceDown, 'Opponent must enter grounded face-down crimsonPinnedTimer during pin_hold');
  assert.ok(clearedOnYankKick, 'crimsonPinnedTimer must clear immediately when yank_kick starts');
});

test('90. Crimson Rework Package B: Warfield Memory Ult Cutscene runs all 3 stages and completes cleanly into Awakening', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('training');
  sim.setPhase('playing');
  sim.player.energy = 100;

  const ult = createEmptyInput();
  ult.ultimateJustPressed = true;
  sim.step(ARENA.FIXED_DT, ult);
  assert.ok(sim.awakeningCutsceneTimer > 0, 'Crimson Awakening cutscene must start');
  assert.equal(sim.awakeningCutsceneFighterId, 'crimson');

  const seenStages = new Set<number>([sim.awakeningCutsceneStage]);
  for (let i = 0; i < 560; i++) {
    sim.step(ARENA.FIXED_DT, createEmptyInput());
    if (sim.awakeningCutsceneTimer > 0) seenStages.add(sim.awakeningCutsceneStage);
  }
  assert.ok(seenStages.has(1) && seenStages.has(2) && seenStages.has(3), `Must visit all 3 cutscene acts, saw ${[...seenStages]}`);
  assert.equal(sim.awakeningCutsceneTimer, 0, 'Cutscene must finish cleanly');
  assert.ok(sim.player.awakeningTimer > 0, 'Crimson must enter Awakened state after cutscene');
});


test('91. Crimson Rework Package C: Awakened S1 is unblockable, 12s CD, and runs full 5-beat 4-clone aerial cutscene', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('training');
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10.0;
  sim.player.energy = 100;
  sim.player.x = 760;
  sim.dummy.x = 920;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.grounded = true;
  sim.dummy.action = 'block';
  sim.player.facing = 1;

  const s1 = createEmptyInput();
  s1.skill1JustPressed = true;
  sim.step(ARENA.FIXED_DT, s1);
  assert.equal(sim.player.crimsonUltS1Phase, 'windup', 'Must start in windup phase holding katana back');
  assert.ok(sim.player.skill1Cooldown >= 11.9, 'Awakened S1 cooldown must be 12.0s');

  const seenPhases = new Set<string>([sim.player.crimsonUltS1Phase]);
  let sawVanished = false;
  let sawSuspendedAir = false;
  const startHp = sim.dummy.hp;
  for (let i = 0; i < 240; i++) {
    sim.step(ARENA.FIXED_DT, createEmptyInput());
    const curPh: string = sim.player.crimsonUltS1Phase;
    if (curPh !== 'none') seenPhases.add(curPh);
    if (sim.player.crimsonUltS1Hidden) sawVanished = true;
    if (sim.dummy.suspendedTimer > 0 && sim.dummy.y < ARENA.FLOOR_Y - 120) sawSuspendedAir = true;
  }

  for (const ph of ['lunge', 'kick_launch', 'leap_slash', 'vanish_pan', 'clones_rush', 'final_xoet']) {
    assert.ok(seenPhases.has(ph), `Must execute ${ph} phase, saw ${[...seenPhases]}`);
  }
  assert.ok(sawVanished, 'Crimson must vanish during vanish_pan camera suspense');
  assert.ok(sawSuspendedAir, 'Opponent must remain suspended high mid-air');
  assert.ok(startHp - sim.dummy.hp >= 80, `Must pierce block and deal full combo damage, dealt ${startHp - sim.dummy.hp}`);
  assert.equal(sim.player.crimsonUltS1Phase, 'none', 'Must reset cleanly to none after completion');
});

test('92. Crimson Rework Package C: Awakened S1 lunge can be cleanly dodged by Double-Jumping high overhead', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', false);
  sim.setGameMode('training');
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10.0;
  sim.player.x = 760;
  sim.dummy.x = 920;
  sim.dummy.y = ARENA.FLOOR_Y - 210;
  sim.dummy.vy = -120;
  sim.dummy.grounded = false;
  sim.player.facing = 1;

  const startHp = sim.dummy.hp;
  const s1 = createEmptyInput();
  s1.skill1JustPressed = true;
  sim.step(ARENA.FIXED_DT, s1);

  let enteredCutscene = false;
  for (let i = 0; i < 60; i++) {
    if (i < 38) {
      sim.dummy.y = Math.min(sim.dummy.y, ARENA.FLOOR_Y - 185);
      sim.dummy.vy = 0;
    }
    sim.step(ARENA.FIXED_DT, createEmptyInput());
    if (sim.player.crimsonUltS1Phase === 'kick_launch') enteredCutscene = true;
  }
  assert.equal(enteredCutscene, false, 'Double-jumping overhead must cleanly dodge the Awakened S1 lunge');
  assert.equal(sim.dummy.hp, startHp, 'Dodged opponent must take zero damage');
});

test('93. Crimson Ult S2 v2.6.0: 0.50s windup is interruptible (NO 10s CD consumed), and Double-Jump dodges thrown katana', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', true);
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10;
  sim.player.x = 800;
  sim.dummy.x = 900;
  sim.dummy.facing = -1;
  sim.player.facing = 1;

  // A) Hit during 0.50s windup -> cancels cleanly with ZERO 10s CD consumed!
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.crimsonWallExecPhase, 'windup');
  stepFrames(sim, 15);
  (sim as any).applyHit(sim.dummy, sim.player, {
    damage: 14,
    knockbackX: -100,
    knockbackY: 0,
    energyGain: 0,
    hitstop: 0.02,
    isHeavy: false,
    isFinisher: false,
    piercesBlock: false,
    impactX: sim.player.x,
    impactY: sim.player.y - 46,
    slashAngle: 0,
    accentColor: '#38bdf8',
    hitSound: 'hit_punch',
    allowParry: false,
  });
  assert.equal(sim.player.crimsonWallExecPhase, 'none', 'Hit during 0.50s windup must interrupt skill');
  assert.equal(sim.player.skill2Cooldown, 0, 'Interrupted windup must NOT trigger 10.0s cooldown');

  // B) Double-Jump high overhead (>= 148px) dodges the thrown katana cleanly (no ghost cutscene!)
  sim.player.action = 'idle';
  sim.player.hitstunTimer = 0;
  sim.player.recoveryTimer = 0;
  sim.player.x = 760;
  sim.dummy.x = 960;
  sim.dummy.y = ARENA.FLOOR_Y - 195;
  sim.dummy.grounded = false;
  sim.dummy.vy = 0;
  const hpBeforeDodge = sim.dummy.hp;
  stepFrames(sim, 1, { skill2JustPressed: true });
  for (let i = 0; i < 65; i++) {
    sim.dummy.y = ARENA.FLOOR_Y - 195;
    sim.dummy.vy = 0;
    stepFrames(sim, 1);
  }
  assert.equal(sim.dummy.hp, hpBeforeDodge, 'Double-Jump overhead must cleanly dodge thrown katana');
  assert.equal(sim.crimsonWallExec.active, false, 'Whiffed throw must recover cleanly without ghost cutscene');
  assert.ok(sim.player.skill2Cooldown > 8.5 && sim.player.skill2Cooldown <= 10.0, 'Whiffed throw must enter 10.0s cooldown');
});

test('94. Crimson Ult S2 v2.6.0: Exact 15.0s real-time cutscene, chest_impale slow-mo, wall_yank_slump pose, 10s frozen CD & 200 DMG', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('crimson', true);
  sim.setPhase('playing');
  sim.player.awakeningTimer = 8.0;
  sim.player.x = 720;
  sim.dummy.x = 940;
  sim.dummy.y = ARENA.FLOOR_Y;
  sim.dummy.grounded = true;
  sim.dummy.action = 'block'; // Must pierce block!
  sim.player.facing = 1;

  const hpStart = sim.dummy.hp;
  let sawChestImpale = false;
  let sawWallPin = false;
  let sawYankSlump = false;
  let sawFlameRaise = false;
  let sawFlameCleave = false;
  let pinnedWallX = 0;
  let cdRightAfterFinish = 0;
  let realDurationAtFinish = 0;
  let awkAtFinish = 0;

  stepFrames(sim, 1, { skill2JustPressed: true });
  // Step 1020 frames (17.0s real time @ 60fps) to cover 0.50s windup + 0.15s throw + full 15.00s real-time execution!
  for (let i = 0; i < 1020; i++) {
    const wasActive = sim.crimsonWallExec.active;
    stepFrames(sim, 1);
    const ph = sim.crimsonWallExec.phase;
    if (ph === 'chest_impale') sawChestImpale = true;
    if (ph === 'wall_pin') {
      sawWallPin = true;
      pinnedWallX = sim.dummy.x;
    }
    if (ph === 'yank_slowmo' && sim.crimsonWallExec.yankApplied && sim.dummy.crimsonWallVictimPose === 'wall_yank_slump') {
      sawYankSlump = true;
    }
    if (ph === 'flame_raise') sawFlameRaise = true;
    if (ph === 'flame_cleave') sawFlameCleave = true;
    if (wasActive && !sim.crimsonWallExec.active && realDurationAtFinish === 0) {
      realDurationAtFinish = sim.crimsonWallExec.realElapsed;
      cdRightAfterFinish = sim.player.skill2Cooldown;
      awkAtFinish = sim.player.awakeningTimer;
    }
  }

  assert.equal(sawChestImpale, true, 'Must enter chest_impale slow-mo phase before wall launch');
  assert.equal(sawWallPin, true, 'Must reach wall_pin phase with victim pinned against actual wall');
  assert.ok(Math.abs(pinnedWallX - (ARENA.RIGHT_WALL - 26)) <= 4, `Victim must pin at actual RIGHT_WALL (got x=${pinnedWallX})`);
  assert.equal(sawYankSlump, true, 'Victim must immediately switch to wall_yank_slump pose on blade yank (zero air-holding!)');
  assert.equal(sawFlameRaise, true, 'Must execute overhead flame_raise phase');
  assert.equal(sawFlameCleave, true, 'Must execute flaming overhead cleave phase');
  assert.ok(realDurationAtFinish >= 14.5 && realDurationAtFinish <= 15.6, `Connected skill duration must be ~15.0s real-time (got ${realDurationAtFinish.toFixed(2)}s)`);
  assert.ok(cdRightAfterFinish >= 9.9 && cdRightAfterFinish <= 10.05, `CD must stay frozen and start at 10.0s right after finish (got ${cdRightAfterFinish.toFixed(2)}s)`);
  assert.equal(hpStart - sim.dummy.hp, 200, `Total damage must be exact 200 DMG (got ${hpStart - sim.dummy.hp})`);
  assert.ok(awkAtFinish >= 7.0, `Awakening timer must stay frozen during connected 15s cutscene (got ${awkAtFinish.toFixed(2)}s)`);
});


test('95. Azure Rework Part 1 (Base S2 Skeleton): Full jump-height leap (>=140px), apex hang, meteor dive impact & interruptible startup', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('azure', true);
  sim.setPhase('playing');
  sim.player.x = 700;
  sim.dummy.x = 1280;
  sim.player.facing = 1;

  // Trigger Base Skill 2 (Meteor Dive Kick)
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.azureBaseS2Phase, 'startup', 'Base S2 must start in interruptible startup phase');

  let minY: number = ARENA.FLOOR_Y;
  let sawApexHang = false;
  let sawDescend = false;
  let sawRecovery = false;

  for (let i = 0; i < 90; i++) {
    stepFrames(sim, 1);
    if (sim.player.y < minY) minY = sim.player.y;
    const ph: string = sim.player.azureBaseS2Phase;
    if (ph === 'apex_hang') sawApexHang = true;
    if (ph === 'descend_strike') sawDescend = true;
    if (ph === 'recovery') sawRecovery = true;
  }

  const jumpHeight = ARENA.FLOOR_Y - minY;
  assert.ok(jumpHeight >= 140, `Azure Base S2 must reach full jump height >=140px (got ${jumpHeight.toFixed(1)}px)`);
  assert.equal(sawApexHang, true, 'Azure Base S2 must pass through apex_hang');
  assert.equal(sawDescend, true, 'Azure Base S2 must pass through descend_strike');
  assert.equal(sawRecovery, true, 'Azure Base S2 must pass through landing recovery');
  assert.equal(sim.player.azureBaseS2Phase, 'none', 'Azure Base S2 must reset cleanly to none after recovery');
  assert.equal(sim.player.grounded, true, 'Azure must end grounded after recovery');
});


test('96. Azure Rework Part 2 (Ult Cutscene 5.8s): 2s leg charge -> stomp & sky hover -> camera zoom out -> gentle landing', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('azure', true);
  sim.setPhase('playing');
  sim.player.energy = 100;

  stepFrames(sim, 1, { ultimateJustPressed: true });
  assert.ok(sim.awakeningCutsceneTimer > 5.7, 'Azure Ult Cutscene must be ~5.8s');

  // At t=1.0s (during 2.0s leg charge): still grounded on floor
  stepFrames(sim, 60);
  assert.equal(sim.player.grounded, true, 'Azure must stay grounded during 2.0s leg charge');

  // At t=3.5s (mid-air hover with hands on hips, camera zoomed out)
  stepFrames(sim, 150);
  assert.equal(sim.player.grounded, false, 'Azure must be suspended mid-air during hover phase');
  assert.ok(sim.player.y < ARENA.FLOOR_Y - 170, `Azure must hover high mid-air (y=${sim.player.y})`);
  assert.ok(sim.cutsceneCamZoom < 0.95, `Camera must zoom out during dragon orbit (zoom=${sim.cutsceneCamZoom.toFixed(2)})`);

  // Finish remaining frames -> gentle descent & clean landing
  stepFrames(sim, 150);
  assert.equal(sim.awakeningCutsceneTimer, 0, 'Azure Ult Cutscene must finish cleanly');
  assert.equal(sim.player.y, ARENA.FLOOR_Y, 'Azure must land back on arena floor');
  assert.equal(sim.player.grounded, true, 'Azure must end grounded');
});

test('97. Azure Rework Part 2 (Ult Skill 1 Dragon Finisher): 15-shot barrage -> 1-hand charge -> undulating Dragon Punch -> fading Dragon Head on hit', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('azure', true);
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10;
  sim.player.x = 560;
  sim.dummy.x = 1020;
  sim.player.facing = 1;

  stepFrames(sim, 1, { skill1JustPressed: true });
  assert.equal(sim.player.azureUltS1Phase, 'barrage', 'Ult S1 starts with rapid barrage');

  let sawFinisherCharge = false;
  let sawDragonPunchProj = false;
  let sawDragonHeadFade = false;

  for (let i = 0; i < 120; i++) {
    stepFrames(sim, 1);
    const ph: string = sim.player.azureUltS1Phase;
    if (ph === 'finisher_charge') sawFinisherCharge = true;
    if (sim.projectiles.some((pr) => pr.active && pr.kind === 'azure_dragon_punch')) sawDragonPunchProj = true;
    if (sim.azureDragonHeadFades.some((dh) => dh.active)) sawDragonHeadFade = true;
  }

  assert.equal(sawFinisherCharge, true, 'Ult S1 must enter 1-hand finisher_charge after barrage');
  assert.equal(sawDragonPunchProj, true, 'Ult S1 must fire undulating azure_dragon_punch projectile');
  assert.equal(sawDragonHeadFade, true, 'Dragon Punch hit must spawn fading Dragon Head visual');
  assert.equal(sim.player.azureUltS1Phase, 'none', 'Ult S1 must reset cleanly after recovery');
});

test('98. Azure Rework Part 2 (Ult Skill 2 Thanh Long Giang Thien Cuoc): 0.5s interruptible windup, 15s cutscene, auto-aim, 125 DMG & 10s frozen CD', () => {
  // Part A: Verify 0.50s windup IS interruptible on hit with 0 CD consumed!
  const simInt = new DojoSimulation();
  simInt.selectFighter('azure', true);
  simInt.setPhase('playing');
  simInt.player.awakeningTimer = 10;
  simInt.player.x = 820;
  simInt.dummy.x = 890;
  simInt.player.facing = 1;
  simInt.dummy.facing = -1;

  stepFrames(simInt, 1, { skill2JustPressed: true });
  assert.equal(simInt.player.azureUltS2Phase, 'windup', 'Must start in 0.5s windup');
  stepFrames(simInt, 8);
  // Opponent hits Azure during windup
  (simInt as unknown as { applyHit: (a: unknown, d: unknown, o: unknown) => void }).applyHit(simInt.dummy, simInt.player, {
    damage: 10,
    knockbackX: -120,
    knockbackY: 0,
    energyGain: 0,
    hitstop: 0.02,
    isHeavy: false,
    isFinisher: false,
    piercesBlock: false,
    impactX: simInt.player.x,
    impactY: simInt.player.y - 50,
    slashAngle: Math.PI,
  });
  assert.equal(simInt.player.azureUltS2Phase, 'none', 'Windup hit must interrupt Azure Ult S2');
  assert.equal(simInt.azureUltS2.active, false, 'azureUltS2 cutscene must cancel on windup interrupt');
  assert.equal(simInt.player.skill2Cooldown, 0, 'Interrupted windup must NOT consume 10s cooldown');

  // Part B: Verify full 15.0s cutscene, sky hold, auto-aim, 125 DMG & 10.0s frozen CD
  const sim = new DojoSimulation();
  sim.selectFighter('azure', true);
  sim.setPhase('playing');
  sim.player.awakeningTimer = 10;
  sim.player.x = 500;
  sim.dummy.x = 1360;
  sim.player.facing = 1;
  const hpBefore = sim.dummy.hp;
  let minDummyHp = hpBefore;

  stepFrames(sim, 1, { skill2JustPressed: true });
  let sawStomp = false;
  let sawSkyHold = false;
  let sawDragonCoil = false;
  let sawDiveRend = false;
  let sawTornado = false;
  let midCutsceneCd = 0;

  for (let i = 0; i < 920; i++) {
    stepFrames(sim, 1);
    if (sim.dummy.hp < minDummyHp) minDummyHp = sim.dummy.hp;
    const ph: string = sim.azureUltS2.phase;
    if (ph === 'stomp_shatter') sawStomp = true;
    if (ph === 'sky_launch_hold') sawSkyHold = true;
    if (ph === 'dragon_coil') {
      sawDragonCoil = true;
      midCutsceneCd = sim.player.skill2Cooldown;
    }
    if (ph === 'dive_rend') sawDiveRend = true;
    if (ph === 'tornado_impact') sawTornado = true;
  }

  assert.equal(sawStomp, true, 'Must pass through stomp_shatter');
  assert.equal(sawSkyHold, true, 'Must pass through sky_launch_hold');
  assert.equal(sawDragonCoil, true, 'Must pass through dragon_coil');
  assert.equal(sawDiveRend, true, 'Must pass through dive_rend');
  assert.equal(sawTornado, true, 'Must pass through tornado_impact');
  assert.equal(midCutsceneCd, 10.0, 'Cooldown must remain frozen at 10.0s during cutscene');
  assert.equal(sim.azureUltS2.active, false, 'Cutscene must finish cleanly at 15.0s');
  assert.equal(hpBefore - minDummyHp, 125, `Azure Ult S2 must deal exact 125 DMG (got ${hpBefore - minDummyHp})`);
  assert.ok(Math.abs(sim.player.x - 1360) < 30, 'Azure Ult S2 must auto-aim onto opponent position');
  assert.ok(sim.player.skill2Cooldown > 9.4 && sim.player.skill2Cooldown <= 10.0, `10.0s CD must start ticking after cutscene ends (got ${sim.player.skill2Cooldown.toFixed(2)})`);
  assert.ok(sim.player.awakeningTimer > 9.0, `Awakening Timer must pause during 15s cutscene (got ${sim.player.awakeningTimer.toFixed(2)})`);
});


test('99. Azure Rework Part 3 (Base S2 Instant Mid-Air Drop): Re-pressing Skill 2 while airborne immediately slams into descend_strike', () => {
  const sim = new DojoSimulation();
  sim.selectFighter('azure', true);
  sim.setPhase('playing');
  sim.player.x = 700;
  sim.dummy.x = 920;
  sim.player.facing = 1;

  // Trigger Base Skill 2
  stepFrames(sim, 1, { skill2JustPressed: true });
  // Step past startup (0.10s = 6 frames) + 6 frames into air_rise (~0.10s)
  stepFrames(sim, 12);
  assert.equal(sim.player.azureBaseS2Phase, 'air_rise', 'Azure must be in air_rise before re-press');
  assert.equal(sim.player.grounded, false, 'Azure must be airborne');

  // Re-press Skill 2 mid-air -> instant descend_strike!
  stepFrames(sim, 1, { skill2JustPressed: true });
  assert.equal(sim.player.azureBaseS2Phase, 'descend_strike', 'Re-pressing Skill 2 mid-air must immediately switch to descend_strike');
  assert.ok(sim.player.vy >= 1300, `Instant mid-air stomp must plunge fast (vy=${sim.player.vy})`);

  // Complete landing & recovery cleanly
  stepFrames(sim, 36);
  assert.equal(sim.player.azureBaseS2Phase, 'none', 'Base S2 must reset cleanly after instant drop recovery');
  assert.equal(sim.player.grounded, true, 'Azure must end grounded');
});


test('100. Azure Rework Part 4 (Camera Centering Fix): Camera Y tracks sky-hovering Azure cleanly above bottom edge in Ult Cutscene & Ult S2', () => {
  // Part A: 5.8s Ult Cutscene sky hover camera centering
  const simCut = new DojoSimulation();
  simCut.selectFighter('azure', true);
  simCut.setPhase('playing');
  simCut.player.energy = 100;
  stepFrames(simCut, 1, { ultimateJustPressed: true });
  stepFrames(simCut, 210); // t=3.5s (mid-air hover with hands on hips)
  assert.ok(simCut.player.y < ARENA.FLOOR_Y - 170, 'Azure must be hovering high in Ult Cutscene');
  assert.ok(
    simCut.cameraY > simCut.player.y + 20,
    `Ult Cutscene cameraY (${simCut.cameraY.toFixed(1)}) must stay below airborne Azure (${simCut.player.y.toFixed(1)}) to center character in viewport`
  );

  // Part B: 15.0s Ult Skill 2 sky hold / dragon coil camera centering
  const simS2 = new DojoSimulation();
  simS2.selectFighter('azure', true);
  simS2.setPhase('playing');
  simS2.player.awakeningTimer = 10;
  stepFrames(simS2, 1, { skill2JustPressed: true });
  stepFrames(simS2, 330); // t=5.5s (dragon_coil sky hold)
  assert.equal(simS2.azureUltS2.phase, 'dragon_coil', 'Must be in dragon_coil phase at t=5.5s');
  assert.ok(
    simS2.cameraY > simS2.player.y + 20,
    `Ult S2 cameraY (${simS2.cameraY.toFixed(1)}) must stay below airborne Azure (${simS2.player.y.toFixed(1)}) to center character in viewport`
  );
});
