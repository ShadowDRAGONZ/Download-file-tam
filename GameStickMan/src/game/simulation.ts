import { SmartBotBrain } from './botAi';
import {
  PhysicistSceneState,
  PHYSICIST_TUNING,
  createPhysicistSceneState,
  cleanupPhysicistState,
  setPhysicistPhase,
  triggerPhysicistSnapSpark,
  spawnPhysicistFormula,
  spawnPhysicistDebris,
  physicistCanTriggerFlash,
  isPhysicistActionLocked,
  canPhysicistBranchUlt12,
} from './physicist';
import { decodeInputBits, type GuestStateSync, type NetFighterSnapshot, type PvpSlot, type PvpStateSnapshot, type HitClaimPacket, type HitConfirmedPacket, type CutsceneSyncPacket, type PeerSyncPacket, type VitalsSyncPacket } from './netPvp';
import {
  blendSkeletonPoses,
  computeSkeletonPose,
  createScarf,
  smoothSkeletonPose,
  stepScarfVerlet,
} from './rig';
import {
  ARENA,
  type MatchRank,
  COMBAT_TUNING,
  FIGHTER_LIST,
  getAdminSkillMeta,
  getFighterProfile,
  getRealManFanLensPos,
  getTrainingSkillOptions,
  type AdminCursorTetherVfx,
  type AdminGravityZoneVfx,
  type AdminKernelPanicState,
  type AdminLaserTriangleVfx,
  type AdminPopupCrushVfx,
  type AdminSpikeVfx,
  type AdminTagVfx,
  type AdminTerminalPortalVfx,
  type AzureDragonHeadFadeVfx,
  type AzureUltS2State,
  type CrimsonWallExecState,
  type AfterimageVfx,
  type AmericanBombPlumeVfx,
  type AmericanCasingVfx,
  type AmericanFireworkVfx,
  type AmericanJetVfx,
  type AmericanNukeVfx,
  type AmericanShieldVfx,
  type AmericanSuplexCraterVfx,
  type AmericanSuplexGrabState,
  type BloodDropletVfx,
  type BloodMistVfx,
  type BloodStainDecal,
  type BotDifficulty,
  type BotFighterChoice,
  type CrackleBoltVfx,
  type DebugHitboxRect,
  type DummyBehavior,
  type DummyMode,
  type EnergyBeamVfx,
  type FallingBladeVfx,
  type GameSpeedOption,
  type FighterId,
  type FighterSlot,
  type FighterState,
  type FloatingNumberVfx,
  type GameMode,
  type GamePhase,
  type HorseGasCloudVfx,
  type HorseMudProjectileVfx,
  type HorseNeighWaveVfx,
  type HorseSplatDecal,
  type HorseWhipArcVfx,
  type HudSnapshot,
  type ImpactFlashMode,
  type InputState,
  type KineticConeVfx,
  type LockoutGrabState,
  type MoltenScarDecal,
  type ProjectileVfx,
  type RealManCameraFlashState,
  type RealManFanAgentVfx,
  type RealManGlareConeVfx,
  type RealManGlassesDiscVfx,
  type RealManLamboVfx,
  type RealManZFeedState,
  type RockDebrisVfx,
  type ArenaStageId,
  type FeedbackTier,
  type GroundScorchDecal,
  ImpactCoreVfx,
  InkSmokeWispVfx,
  FloorDustPuffVfx,
  type ScreenRippleVfx,
  type ShockwaveVfx,
  type SkeletonPose,
  type SlashArcVfx,
  type SmearWedgeVfx,
  type SoundEvent,
  type SparkParticle,
  type StoneCrackDecal,
  type StrengthAirTearVfx,
  type StrengthBulldozerState,
  type StrengthDevastationState,
  type StrengthKneeGrabState,
  type StrengthRagdollState,
  type StrengthXRayOverlayState,
  type VirabotSpiderVfx,
  type VoidRiftVfx,
  type VortexVfx,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function approach(v: number, target: number, delta: number): number {
  if (v < target) return Math.min(v + delta, target);
  if (v > target) return Math.max(v - delta, target);
  return target;
}

function isM1Action(action: FighterState['action']): boolean {
  return (
    action === 'attack1' ||
    action === 'attack2' ||
    action === 'attack3' ||
    action === 'attack4'
  );
}

export function createEmptyInput(): InputState {
  return {
    moveX: 0,
    jumpHeld: false,
    jumpJustPressed: false,
    attackJustPressed: false,
    dashJustPressed: false,
    blockHeld: false,
    blockJustPressed: false,
    skill1JustPressed: false,
    skill2JustPressed: false,
    subSkillJustPressed: false,
    ultimateJustPressed: false,
  };
}

interface HitPayload {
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
  accentColor?: string;
  hitSound?: SoundEvent['type'];
  allowParry?: boolean;
}

export class DojoSimulation {
  public phase: GamePhase = 'select';
  public gameMode: GameMode = 'training';
  public pvpRole: PvpSlot | null = null;
  private remoteGuestInput: InputState = createEmptyInput();
  private lastGuestBits = 0;
  private remoteHostInput: InputState = createEmptyInput();
  private lastHostBits = 0;
  private guestLocalActionGraceTimer = 0;
  private remoteGuestIdleTimer = 0;
  private remoteHostIdleTimer = 0;
  private lastAppliedGuestStateSeq = -1;
  private lastAppliedHostSnapTime = -1;
  private guestStateSeqCounter = 0;
  private localPeerSeqCounter = 0;
  private lastRemotePeerSeq = -1;
  private lastRemotePeerAction: string = 'idle';
  private lastRemotePeerComboStep = 0;
  private localHitClaimSeq = 0;
  private pendingHitClaims: HitClaimPacket[] = [];
  private pendingCutsceneStarts: CutsceneSyncPacket[] = [];
  private pendingHitMeta: {
    kbx: number;
    kby: number;
    stun: number;
    heavy: boolean;
    pierce: boolean;
    blocked: boolean;
  } | null = null;
  public pvpPingMs = 60;
  private remoteSyncTarget = {
    active: false,
    x: 1200,
    y: ARENA.FLOOR_Y as number,
    vx: 0,
    vy: 0,
    facing: -1 as 1 | -1,
    grounded: true,
  };
  public botDifficulty: BotDifficulty = 'normal';
  public botFighterChoice: BotFighterChoice = 'random';

  public fighterId: FighterId = 'crimson';
  public opponentFighterId: FighterId = 'azure';
  public dummyMode: DummyMode = 'stationary';
  public worldTime = 0;

  // Training Mode Admin Panel State
  public trainingNoCooldown = false;
  public trainingInfiniteAwakening = false;
  public trainingP1GodMode = false;
  public trainingDummyGodMode = true;
  public trainingDummyFighterId: FighterId = 'azure';
  public trainingDummyUseFighterVisuals = true;
  public trainingDummyBehavior: DummyBehavior = 'stationary';
  public trainingForcedSkillId = 'base_s1';
  public trainingAutoLoop = false;
  public trainingAutoLoopTimer = 0;
  public trainingGameSpeed: GameSpeedOption = 1;
  public trainingShowHitboxes = false;
  public debugHitboxes: DebugHitboxRect[] = [];

  private dummyForcedPendingInput: InputState | null = null;
  private dummyForcedM1StepsLeft = 0;
  public dummyForcedActive = false;

  public player: FighterState;
  public dummy: FighterState; // Opponent slot: Training Dummy (training) OR Smart Bot Fighter (bot)
  public playerPose: SkeletonPose;
  public dummyPose: SkeletonPose;
  private prevPlayerPose: SkeletonPose;
  private prevDummyPose: SkeletonPose;

  private botBrain = new SmartBotBrain();

  // Player Combo & Bot Combo Tracking
  public comboCount = 0;
  public comboDamage = 0;
  public comboTimer = 0;
  public comboPulse = 0;
  public botComboCount = 0;
  public botComboDamage = 0;
  public botComboTimer = 0;

  // Match Stats & KO Flow
  public winner: 'player' | 'bot' | null = null;
  public koSlowMoTimer = 0;
  public playerMaxCombo = 0;
  public botMaxCombo = 0;
  public playerParries = 0;
  public botParries = 0;
  // Package 5: BO3 Rounds, Arcade Tower, Endless Survival & Post-Match Stats
  public bestOfRounds: 1 | 3 = 1;
  public currentRound = 1;
  public playerRoundWins = 0;
  public opponentRoundWins = 0;
  public roundBannerText = '';
  public roundBannerTimer = 0;
  public arcadeStage = 1;
  public readonly arcadeTotalStages = 5;
  private arcadeRoster: FighterId[] = ['azure', 'american', 'strength', 'admin', 'void'];
  public survivalWave = 1;
  public playerTotalDamage = 0;
  public playerGuardBreaks = 0;
  public matchElapsedSec = 0;

  // Hitstop, Slow-Motion, Impact Frames & Dynamic Camera
  public hitstopTimer = 0;
  private playerSkill1BufferTimer = 0;
  private playerSkill2BufferTimer = 0;
  private dummySkill1BufferTimer = 0;
  private dummySkill2BufferTimer = 0;
  public slowMoTimer = 0;
  public slowMoDuration = 0;
  public timeScale = 1;
  public impactFlashFrames = 0;
  public impactEpicenterX = ARENA.WIDTH * 0.5;
  public impactEpicenterY = ARENA.FLOOR_Y - 56;
  private impactFlashTimestamps: number[] = [];
  private groundScorchCooldown = 0;
  private floorDustCooldown = 0;
  private screenRippleCooldown = 0;
  public impactFlashInvert = false;
  public impactFlashMode: ImpactFlashMode = 'bw';
  public ultDarkenAlpha = 0;
  public ultCenterX = 960;
  public ultCenterY = ARENA.FLOOR_Y - 64;
  public ultOwnerColor = '#FF2A4B';
  // Phase 6 Unskippable 4.5s Multi-Stage Cinematic Awakening Cutscene Engine
  public awakeningCutsceneTimer = 0;
  public awakeningCutsceneDuration: number = COMBAT_TUNING.AWAKENING_CUTSCENE_DURATION;
  public awakeningCutsceneElapsed = 0;
  public awakeningCutsceneStage: 0 | 1 | 2 | 3 = 0;
  public awakeningCutsceneSlot: FighterSlot | null = null;
  public awakeningCutsceneFighterId: FighterId | null = null;
  public cutsceneCamZoom = 1.45;
  public cutsceneCamOffsetX = 0;
  public cutsceneCamOffsetY = 0;
  private cutsceneBeatsTriggered = 0;
  // Phase 7: TDL Act III Camera-Lens Crack (fades smoothly over first 2.0s of resumed combat)
  public viewportCrackTimer = 0;
  public viewportCrackMaxDuration: number = COMBAT_TUNING.TDL_VIEWPORT_CRACK_FADE;
  // Phase 8: The Admin 2.4s Dramatic > SYSTEM_LOCKOUT Grab State (pauses Admin's 10s Awakening timer!)
  public lockoutGrab: LockoutGrabState = {
    active: false,
    attackerSlot: 'player',
    victimSlot: 'opponent',
    victimFighterId: 'crimson',
    victimIsDummy: true,
    timer: 0,
    duration: COMBAT_TUNING.ADMIN_LOCKOUT_GRAB_DURATION,
    centerX: 960,
    centerY: ARENA.FLOOR_Y,
    facing: 1,
    lockedRowsCount: 0,
    lockedStampDone: false,
    kickDone: false,
  };

  public cameraX = ARENA.WIDTH * 0.5;
  public cameraY = ARENA.FLOOR_Y - 110;
  public cameraZoom = 1.04;
  public shakeTrauma = 0;
  public shakeDirX = 0;
  public shakeDirY = 0;
  public shakeOffsetX = 0;
  public shakeOffsetY = 0;
  public shakeRoll = 0;
  private shakeTime = 0;
  public stageId: ArenaStageId = 'dojo';
  public chromaKick = 0;
  public cameraZoomKick = 0;
  public cameraLookAheadX = 0;
  public shakeScale = 1.0;
  public reduceFlashing = false;

  // Zero-GC Pooled VFX & Combat Entities
  public slashArcs: SlashArcVfx[] = [];
  public smears: SmearWedgeVfx[] = [];
  public kineticCones: KineticConeVfx[] = [];
  public projectiles: ProjectileVfx[] = [];
  public virabots: VirabotSpiderVfx[] = [];
  public adminSpikes: AdminSpikeVfx[] = [];
  public adminTags: AdminTagVfx[] = [];
  public adminGravityZones: AdminGravityZoneVfx[] = [];
  public adminCursorTethers: AdminCursorTetherVfx[] = [];
  public adminPopupCrushes: AdminPopupCrushVfx[] = [];
  public adminLaserTriangles: AdminLaserTriangleVfx[] = [];
  public adminTerminalPortals: AdminTerminalPortalVfx[] = [];
  public adminKernelPanic: AdminKernelPanicState = {
    active: false,
    attackerSlot: 'player',
    victimSlot: 'opponent',
    x: 960,
    y: ARENA.FLOOR_Y - 120,
    timer: 0,
    duration: COMBAT_TUNING.ADMIN_KERNEL_PANIC_DURATION,
    errorFlashTimer: 0,
    errorFlashDone: false,
    beamFired: false,
    beamLife: 0,
    tickTimer: 0,
  };
  // Phase 9: The American Pooled VFX & Synchronized WWE Liberty Suplex Grab State
  public americanSuplexGrab: AmericanSuplexGrabState = {
    active: false,
    attackerSlot: 'player',
    victimSlot: 'opponent',
    timer: 0,
    duration: COMBAT_TUNING.AMERICAN_SUPLEX_GRAB_DURATION,
    startX: 960,
    startY: ARENA.FLOOR_Y,
    facing: 1,
    slammed: false,
  };
  public americanShields: AmericanShieldVfx[] = [];
  public americanCasings: AmericanCasingVfx[] = [];
  public americanSuplexCraters: AmericanSuplexCraterVfx[] = [];
  public americanJets: AmericanJetVfx[] = [];
  public americanBombPlumes: AmericanBombPlumeVfx[] = [];
  public americanNukes: AmericanNukeVfx[] = [];
  public americanFireworks: AmericanFireworkVfx[] = [];
  public physicistScene: PhysicistSceneState = createPhysicistSceneState();
  // Phase 11: Super Strength X-Ray Overlays, Spatial Air-Tears & Synchronized Cinematic Grapple States
  public strengthXRay: StrengthXRayOverlayState = {
    active: false,
    kind: 'none',
    targetSlot: 'opponent',
    x: 960,
    y: ARENA.FLOOR_Y - 64,
    impactX: 960,
    impactY: ARENA.FLOOR_Y - 64,
    fractureAngle: 0,
    facing: 1,
    progress: 0,
    life: 0,
    maxLife: 1,
    intensity: 1,
  };
  public strengthAirTears: StrengthAirTearVfx[] = [];
  public strengthKneeGrab: StrengthKneeGrabState = {
    active: false,
    attackerSlot: 'player',
    victimSlot: 'opponent',
    facing: 1,
    timer: 0,
    duration: COMBAT_TUNING.STRENGTH_KNEE_GRAB_DURATION,
    startX: 960,
    kneeHitDone: false,
    launchDone: false,
  };
  public strengthBulldozer: StrengthBulldozerState = {
    active: false,
    attackerSlot: 'player',
    victimSlot: 'opponent',
    facing: 1,
    timer: 0,
    duration: COMBAT_TUNING.STRENGTH_DOZER_TOTAL_DURATION,
    latched: false,
    uppercutDone: false,
  };
  public strengthRagdoll: StrengthRagdollState = {
    active: false,
    attackerSlot: 'player',
    victimSlot: 'opponent',
    facing: 1,
    timer: 0,
    duration: COMBAT_TUNING.STRENGTH_RAGDOLL_GRAB_DURATION,
    startX: 960,
    slamsDone: 0,
    hurlDone: false,
  };
  public strengthDevastation: StrengthDevastationState = {
    active: false,
    attackerSlot: 'player',
    victimSlot: 'opponent',
    facing: 1,
    timer: 0,
    duration: COMBAT_TUNING.STRENGTH_APEX_FINISHER_DURATION,
    anchorX: 960,
    kickHitDone: false,
    airTearSpawned: false,
    impactFramesFired: 0,
    skullHitDone: false,
  };
  public realManZFeed: RealManZFeedState = {
    active: false,
    fullscreenActive: false,
    phase: 'feed_scroll',
    phaseTimer: 0,
    owner: 'player',
    victimSlot: 'opponent',
    victimFighterId: 'azure',
    timer: 0,
    duration: COMBAT_TUNING.REALMAN_Z_FEED_DURATION - 0.75,
    isSniperEnhanced: false,
    scrollProgress: 0,
    slowMoActive: false,
    laserLockActive: false,
    laserLockTimer: 0,
    laserSweepProgress: 0,
    backlashWaveProgress: 0,
    shotFired: false,
    debuffApplied: false,
    heartbeatCount: 0,
    targetHeadX: 0,
    targetHeadY: 0,
  };
  public realManCameraFlash: RealManCameraFlashState = {
    active: false,
    timer: 0,
    maxTimer: 0.35,
    style: 'viewfinder',
    label: '📸 FLASH!',
  };
  public realManLambo: RealManLamboVfx = {
    active: false,
    owner: 'player',
    x: 0,
    y: ARENA.FLOOR_Y,
    vx: 0,
    facing: 1,
    wheelAngle: 0,
    doorOpen: 0,
    headlights: 1,
    phase: 'parked',
    timer: 0,
    duration: 2.0,
    ramHitDone: false,
  };
  public realManGlassesDiscs: RealManGlassesDiscVfx[] = [];
  public realManFans: RealManFanAgentVfx[] = [];
  public realManGlareCones: RealManGlareConeVfx[] = [];
  // Fighter #9 Horse Pooled VFX & Splat Decals
  public horseGasClouds: HorseGasCloudVfx[] = [];
  public horseMudProjectiles: HorseMudProjectileVfx[] = [];
  public horseWhipArcs: HorseWhipArcVfx[] = [];
  public horseNeighWaves: HorseNeighWaveVfx[] = [];
  public horseSplatDecals: HorseSplatDecal[] = [];
  public crimsonUltS1ActiveSlot: 'player' | 'opponent' | null = null;
  private lastRawDt = 1 / 60;
  public azureUltS2: AzureUltS2State = {
    active: false,
    ownerSlot: 'player',
    phase: 'none',
    timer: 0,
    phaseDuration: 0.5,
    realElapsed: 0,
    startX: 960,
    skyY: ARENA.FLOOR_Y - 270,
    targetX: 960,
    targetY: ARENA.FLOOR_Y,
    facing: 1,
    stompTriggered: false,
    impactApplied: false,
    dragonProgress: 0,
    tornadoProgress: 0,
  };
  public azureDragonHeadFades: AzureDragonHeadFadeVfx[] = Array.from({ length: 6 }, () => ({
    active: false,
    x: 0,
    y: 0,
    facing: 1,
    age: 0,
    maxAge: 0.7,
    scale: 1,
  }));
  public crimsonWallExec: CrimsonWallExecState = {
    active: false,
    ownerSlot: 'player',
    phase: 'none',
    timer: 0,
    phaseDuration: 0.5,
    realElapsed: 0,
    throwDir: 1,
    bladeX: 0,
    bladeY: 0,
    bladeStartX: 0,
    targetWallX: ARENA.RIGHT_WALL - 26,
    wallPinY: ARENA.FLOOR_Y - 78,
    impaleStartX: 0,
    impaleStartY: ARENA.FLOOR_Y,
    bloodJetTimer: 0,
    bloodJetX: 0,
    bloodJetY: 0,
    bloodJetDir: -1,
    bloodJetStrength: 1,
    flameIntensity: 0,
    wallDripIntensity: 0,
    blinkArrived: false,
    yankApplied: false,
    cleaveApplied: false,
  };
  public voidRifts: VoidRiftVfx[] = [];
  public fallingBlades: FallingBladeVfx[] = [];
  public vortexes: VortexVfx[] = [];
  public beams: EnergyBeamVfx[] = [];
  public sparks: SparkParticle[] = [];
  public bloodDroplets: BloodDropletVfx[] = [];
  public bloodMist: BloodMistVfx[] = [];
  public bloodStains: BloodStainDecal[] = [];
  public rockDebris: RockDebrisVfx[] = [];
  public stoneCracks: StoneCrackDecal[] = [];
  public moltenScars: MoltenScarDecal[] = [];
  public crackleBolts: CrackleBoltVfx[] = [];
  public shockwaves: ShockwaveVfx[] = [];
  public screenRipples: ScreenRippleVfx[] = [];
  public groundScorches: GroundScorchDecal[] = [];
  public impactCores: ImpactCoreVfx[] = [];
  public inkSmokeWisps: InkSmokeWispVfx[] = [];
  public floorDustPuffs: FloorDustPuffVfx[] = [];
  public afterimages: AfterimageVfx[] = [];
  public floatingNumbers: FloatingNumberVfx[] = [];

  private soundQueue: SoundEvent[] = [];
  private rngState = 0x9e3779b9;
  private bloodStainCursor = 0;
  private stoneCrackCursor = 0;
  private moltenScarCursor = 0;
  private particleSeq = 0;
  private decalSeq = 0;
  private globalAttackSeq = 0;

  constructor() {
    this.player = this.createFighter('player', 'player', false, this.fighterId, 720, 1);
    this.dummy = this.createFighter('dummy', 'opponent', true, this.opponentFighterId, 1200, -1);
    this.playerPose = computeSkeletonPose(this.player, 0);
    this.dummyPose = computeSkeletonPose(this.dummy, 0);
    this.prevPlayerPose = this.clonePose(this.playerPose);
    this.prevDummyPose = this.clonePose(this.dummyPose);
    this.initPools();
  }

  private rand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) % 10000) / 10000;
  }

  private createFighter(
    id: 'player' | 'dummy',
    slot: FighterSlot,
    isDummy: boolean,
    fighterId: FighterId,
    x: number,
    facing: 1 | -1
  ): FighterState {
    const maxHp = isDummy ? COMBAT_TUNING.DUMMY_MAX_HP : COMBAT_TUNING.PLAYER_MAX_HP;
    return {
      id,
      slot,
      isDummy,
      useFighterRig: !isDummy || this.trainingDummyUseFighterVisuals,
      fighterId,
      x,
      y: ARENA.FLOOR_Y,
      vx: 0,
      vy: 0,
      facing,
      grounded: true,
      jumpsLeft: 2,
      coyoteTimer: 0,
      hp: maxHp,
      maxHp,
      ghostHp: maxHp,
      energy: 0,
      maxEnergy: 100,
      action: 'idle',
      actionTime: 0,
      actionDuration: 0,
      comboStep: 0,
      comboWindowTimer: 0,
      recoveryTimer: 0,
      finisherRecoveryActive: false,
      hitApplied: false,
      strikeLungeApplied: false,
      attackSeqId: 0,
      hitstunTimer: 0,
      guardStamina: COMBAT_TUNING.GUARD_MAX_STAMINA,
      maxGuardStamina: COMBAT_TUNING.GUARD_MAX_STAMINA,
      guardCooldown: 0,
      guardBrokenTimer: 0,
      hitFlashTimer: 0,
      hitFlashCrimsonTimer: 0,
      blockFlashTimer: 0,
      parryWindowTimer: 0,
      parryFlashTimer: 0,
      staggerTimer: 0,
      invulnTimer: 0,
      dashCooldown: 0,
      skill1Cooldown: 0,
      skill2Cooldown: 0,
      gaitPhase: 0,
      leanAngle: 0,
      squashX: 1,
      squashY: 1,
      tumbleAngle: 0,
      airFlipAngle: 0,
      isDoubleJumping: false,
      recoilStrength: 0,
      recoilDir: 1,
      ragdollSpinVel: 0,
      wallSplatCooldown: 0,
      healDelayTimer: 0,
      isHealing: false,
      jumpBufferTimer: 0,
      attackBufferTimer: 0,
      dashBufferTimer: 0,
      dashBurstLaunched: false,
      diveKickLaunched: false,
      afterimageSpawnTimer: 0,
      ultSlashesFired: 0,
      ultSlashTimer: 0,
      ultFinisherDone: false,
      ultCenterX: x,
      ultCenterY: ARENA.FLOOR_Y - 64,
      awakeningTimer: 0,
      awakeningDashStep: 0,
      barrageShotsLeft: 0,
      barrageTimer: 0,
      suspendedTimer: 0,
      corruptionStacks: 0,
      corruptionTimer: 0,
      corruptionTickTimer: 0,
      glitchStepsLeft: 0,
      glitchStepTimer: 0,
      glitchStepXFlashDone: false,
      cataclysmBeamFired: false,
      slowTimer: 0,
      shadowDashTargetX: x,
      lockoutWindowTimer: 0,
      skillLockoutTimer: 0,
      adminLockoutDashActive: false,
      adminRmBeamFired: false,
      adminTerminalLog: 'root@arena:~# ready',
      adminTerminalFlash: 0,
      adminSpikeEnergyAwarded: 0,
      adminBlocks: 0,
      adminM1Charge: 0,
      adminActiveSkill: 'none',
      adminFirewallTimer: 0,
      adminFirewallTriggered: false,
      adminFloatTimer: 0,
      adminSaveStateActive: false,
      adminSaveStateX: x,
      adminSaveStateY: ARENA.FLOOR_Y,
      adminSaveStateFacing: facing,
      adminSaveStateTimer: 0,
      adminBlinkStep: 0,
      adminBlinkTimer: 0,
      adminHammerImpactDone: false,
      adminCursorStrikeTimer: 0,
      americanSuplexPhase: 'none',
      americanSuplexTimer: 0,
      americanMinigunSpin: 0,
      americanMinigunSpeed: 0,
      americanCallInTimer: 0,
      americanCallInKind: 'none',
      americanShieldOut: false,
      americanHomeRunTrailTimer: 0,
      superArmorTimer: 0,
      strengthPhase: 'none',
      strengthTimer: 0,
      strengthAdrenalineLevel: 0,
      strengthHeavyGravity: false,
      strengthKneeSlamPending: false,
      realManFreshHair: false,
      realManCombTimer: 0,
      realManCombArmorUsed: false,
      realManChainOpener: 'none',
      realManChainTimer: 0,
      realManCounterArmed: false,
      realManSunglassesOff: false,
      realManPhoneInHand: false,
      realManSmokeVanished: false,
      realManPeaceSign: false,
      realManGlarePull: false,
      flashGlareStunTimer: 0,
      flashGlareSourceSlot: null,
      auraWalkDebuffTimer: 0,
      cancelledZDebuffTimer: 0,
      crowdDogpileTimer: 0,
      crimsonPinnedTimer: 0,
      crimsonUltS1Phase: 'none',
      crimsonUltS1Timer: 0,
      crimsonUltS1Hidden: false,
      crimsonUltS1TargetX: 0,
      crimsonUltS1TargetY: 0,
      crimsonWallExecPhase: 'none',
      crimsonWallExecTimer: 0,
      crimsonWallPinTimer: 0,
      crimsonWallVictimPose: 'none',
      azureBaseS2Phase: 'none',
      azureBaseS2Timer: 0,
      azureUltS1Phase: 'none',
      azureUltS1Timer: 0,
      azureUltS2Phase: 'none',
      azureUltS2Timer: 0,
      crimsonKatanaThrown: false,
      realManPhase: 'none',
      realManTimer: 0,
      realManFlurryHits: 0,
      crimsonSpecialPhase: 'none',
      crimsonSpecialTimer: 0,
      crimsonAirComboWindow: 0,
      crimsonSpecialCooldown: 0,
      horsePhase: 'none',
      horseTimer: 0,
      horseChainWindow: 'none',
      horseChainTimer: 0,
      horseWhipTickTimer: 0,
      horseWhipSwingTimer: 0,
      horseWhipHits: 0,
      horseGasTickTimer: 0,
      horseBottleVisible: false,
      horseWhipVisible: false,
      horseSunglassesOn: false,
      horseGlintTimer: 0,
      horseSomersaultAngle: 0,
      horseSpinAngle: 0,
      horseRearTowardsOpp: false,
      gaggingStunTimer: 0,
      mudSlowTimer: 0,
      horseDevolutionTimer: 0,
      horseRamCooldown: 0,
      rodeoMountedBy: null,
      rodeoWallCrashCooldown: 0,
      rodeoIsTurbo: false,
      kamikazeChargeActive: false,
      kamikazeOwnerSlot: null,
      kamikazeCrashDone: false,
      scarf: createScarf(x, ARENA.FLOOR_Y - 76, facing),
    };
  }

  private clonePose(p: SkeletonPose): SkeletonPose {
    return {
      hip: { ...p.hip },
      spine: { ...p.spine },
      neck: { ...p.neck },
      head: { ...p.head },
      shoulderL: { ...p.shoulderL },
      elbowL: { ...p.elbowL },
      handL: { ...p.handL },
      shoulderR: { ...p.shoulderR },
      elbowR: { ...p.elbowR },
      handR: { ...p.handR },
      kneeL: { ...p.kneeL },
      footL: { ...p.footL },
      kneeR: { ...p.kneeR },
      footR: { ...p.footR },
      swordBase: { ...p.swordBase },
      swordTip: { ...p.swordTip },
      offhandBase: { ...p.offhandBase },
      offhandTip: { ...p.offhandTip },
      hasSword: p.hasSword,
      weaponStyle: p.weaponStyle,
    };
  }

  private initPools(): void {
    for (let i = 0; i < 36; i++) {
      this.slashArcs.push({
        active: false,
        x: 0,
        y: 0,
        facing: 1,
        radius: 140,
        startAngle: 0,
        endAngle: 0,
        thickness: 36,
        color: '#ff2a4b',
        coreColor: '#ffffff',
        life: 0,
        maxLife: 0.2,
        tilt: 0,
        kind: 'arc',
        x2: 0,
        y2: 0,
      });
    }
    for (let i = 0; i < 42; i++) {
      this.smears.push({
        active: false,
        p0x: 0,
        p0y: 0,
        p1x: 0,
        p1y: 0,
        p2x: 0,
        p2y: 0,
        p3x: 0,
        p3y: 0,
        color: '#ff2a4b',
        coreColor: '#ffffff',
        life: 0,
        maxLife: 0.12,
      });
    }
    for (let i = 0; i < 20; i++) {
      this.kineticCones.push({
        active: false,
        x: 0,
        y: 0,
        angle: 0,
        length: 70,
        width: 24,
        color: '#38bdf8',
        coreColor: '#ffffff',
        life: 0,
        maxLife: 0.14,
      });
    }
    for (let i = 0; i < 28; i++) {
      this.projectiles.push({
        active: false,
        owner: 'player',
        kind: 'palm',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 36,
        height: 76,
        facing: 1,
        color: '#38bdf8',
        coreColor: '#ffffff',
        life: 0,
        maxLife: 0.75,
        hitApplied: false,
        piercing: false,
        damage: 52,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.virabots.push({
        active: false,
        owner: 'player',
        x: 0,
        y: ARENA.FLOOR_Y,
        vx: 0,
        vy: 0,
        state: 'scuttle',
        latchOffsetX: 0,
        latchOffsetY: -48,
        latchTimer: 0,
        legPhase: 0,
        life: 0,
        maxLife: 2.6,
        damage: COMBAT_TUNING.TDL_VIRABOT_DAMAGE,
        hopCooldown: 0,
      });
    }
    for (let i = 0; i < 9; i++) {
      this.adminSpikes.push({
        active: false,
        owner: 'player',
        x: 0,
        width: 48,
        maxHeight: 168,
        delay: 0,
        life: 0,
        maxLife: 0.44,
        hitApplied: false,
        erupted: false,
        damage: COMBAT_TUNING.ADMIN_SPIKE_DAMAGE,
      });
    }
    for (let i = 0; i < 16; i++) {
      this.adminTags.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        kind: 'code_burst',
        text: '</>',
        color: '#00ff66',
        width: 56,
        height: 36,
        facing: 1,
        life: 0,
        maxLife: 0.35,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.adminGravityZones.push({
        active: false,
        owner: 'player',
        phase: 'cube',
        x: 0,
        y: ARENA.FLOOR_Y,
        vx: 0,
        vy: 0,
        radius: COMBAT_TUNING.ADMIN_GRAVITY_FIELD_RADIUS,
        life: 0,
        maxLife: COMBAT_TUNING.ADMIN_GRAVITY_FIELD_DURATION,
        floatCooldown: 0,
        energyAwarded: false,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.adminCursorTethers.push({
        active: false,
        owner: 'player',
        startX: 0,
        startY: 0,
        tipX: 0,
        tipY: 0,
        vx: 0,
        facing: 1,
        state: 'extend',
        life: 0,
        maxLife: 0.42,
        hitApplied: false,
        kneeApplied: false,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.adminPopupCrushes.push({
        active: false,
        owner: 'player',
        centerX: 0,
        centerY: ARENA.FLOOR_Y - 62,
        gap: 170,
        maxGap: 170,
        phase: 'open',
        life: 0,
        maxLife: 0.56,
        hitApplied: false,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.adminLaserTriangles.push({
        active: false,
        owner: 'player',
        p0x: 0,
        p0y: 0,
        p1x: 0,
        p1y: 0,
        p2x: 0,
        p2y: 0,
        visibleEdges: 0,
        life: 0,
        maxLife: 0.72,
        detonated: false,
        damage: COMBAT_TUNING.ADMIN_ZERO_DAY_DETONATE_DAMAGE,
      });
    }
    for (let i = 0; i < 10; i++) {
      this.adminTerminalPortals.push({
        active: false,
        owner: 'player',
        x: 0,
        y: ARENA.FLOOR_Y - 260,
        delay: 0,
        fired: false,
        life: 0,
        maxLife: 0.48,
        beamLife: 0,
        hitApplied: false,
        damage: COMBAT_TUNING.ADMIN_CMD_METEOR_DAMAGE,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.voidRifts.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        targetX: 0,
        targetY: 0,
        angle: 0,
        life: 0,
        maxLife: 0.65,
        chargeTime: 0.25,
        fired: false,
        damage: COMBAT_TUNING.AWAKENED_VOID_RIFT_SPEAR_DAMAGE,
      });
    }
    for (let i = 0; i < 10; i++) {
      this.fallingBlades.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        vy: 1550,
        delay: 0,
        angle: Math.PI * 0.5,
        length: 84,
        color: '#ff2a4b',
        coreColor: '#ffffff',
        hitApplied: false,
        impacted: false,
        impactLife: 0,
        damage: 0,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.vortexes.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        radius: 24,
        maxRadius: 84,
        pullStrength: 390,
        color: '#9333ea',
        coreColor: '#e11d48',
        life: 0,
        maxLife: 1.05,
        tickTimer: 0,
        isEclipse: false,
        isSingularity: false,
        suspendTarget: false,
        damagePerTick: COMBAT_TUNING.VOID_PULL_TICK_DAMAGE,
        rotation: 0,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.beams.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        facing: 1,
        length: 980,
        thickness: 96,
        color: '#0ea5e9',
        coreColor: '#ffffff',
        life: 0,
        maxLife: 0.65,
        tickTimer: 0,
        isViraCore: false,
        scorchTimer: 0,
      });
    }
    // Pooled particles (strictly capped globally at COMBAT_TUNING.MAX_ACTIVE_PARTICLES = 120)
    for (let i = 0; i < 90; i++) {
      this.sparks.push({
        active: false,
        spawnSeq: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        color: '#ffffff',
        life: 0,
        maxLife: 0.24,
        drag: 0.94,
        gravity: 900,
        streak: 1,
      });
    }
    for (let i = 0; i < 90; i++) {
      this.bloodDroplets.push({
        active: false,
        spawnSeq: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 2,
        color: '#b91c1c',
        life: 0,
        maxLife: 0.65,
        canWallStain: true,
      });
    }
    for (let i = 0; i < 24; i++) {
      this.bloodMist.push({
        active: false,
        spawnSeq: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 9,
        maxRadius: 28,
        life: 0,
        maxLife: 0.28,
      });
    }
    // Pooled decals (strictly capped unified at COMBAT_TUNING.MAX_PERSISTENT_DECALS = 30, fading oldest)
    for (let i = 0; i < 34; i++) {
      this.bloodStains.push({
        active: false,
        spawnSeq: 0,
        surface: 'floor',
        x: 0,
        y: 0,
        rx: 16,
        ry: 5,
        angle: 0,
        color: '#7f1d1d',
        life: 0,
        maxLife: 11,
        dropletCount: 4,
        seed: i * 13 + 7,
      });
    }
    for (let i = 0; i < 36; i++) {
      this.rockDebris.push({
        active: false,
        spawnSeq: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        vAngle: 0,
        size: 5,
        sides: 5,
        life: 0,
        maxLife: 0.95,
        glowing: false,
      });
    }
    for (let i = 0; i < 20; i++) {
      this.stoneCracks.push({
        active: false,
        spawnSeq: 0,
        fadeOutTimer: -1,
        surface: 'floor',
        x: 0,
        y: 0,
        scale: 1,
        molten: true,
        seed: i * 31 + 11,
        dir: 1,
      });
    }
    for (let i = 0; i < 20; i++) {
      this.moltenScars.push({
        active: false,
        spawnSeq: 0,
        fadeOutTimer: -1,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        thickness: 4,
        kind: 'air',
        age: 0,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.realManGlassesDiscs.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        startX: 0,
        startY: 0,
        facing: 1,
        angle: 0,
        mode: 'throw',
        inFlight: false,
        empoweredLambo: false,
        resolved: false,
        life: 0,
        maxLife: 0.65,
      });
    }
    for (let i = 0; i < 18; i++) {
      this.realManFans.push({
        active: false,
        owner: 'player',
        role: 'paparazzi',
        x: 0,
        y: ARENA.FLOOR_Y,
        vx: 0,
        facing: 1,
        stridePhase: i * 0.85,
        prop: 'dslr',
        flashTimer: 0,
        hitDone: false,
        life: 0,
        maxLife: 2.6,
        scale: 0.92 + (i % 4) * 0.04,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.realManGlareCones.push({
        active: false,
        kind: 'glare',
        owner: 'player',
        fanIndex: -1,
        x: 0,
        y: 0,
        facing: 1,
        range: COMBAT_TUNING.REALMAN_FLASH_GLARE_RANGE,
        wavefront: 0,
        beamAngle: 0,
        hitApplied: false,
        isFirst: false,
        isFinisher: false,
        life: 0,
        maxLife: 0.45,
      });
    }
    for (let i = 0; i < 24; i++) {
      this.horseGasClouds.push({
        active: false,
        owner: 'player',
        kind: 'super_bomb',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        facing: 1,
        radius: 24,
        maxRadius: 96,
        life: 0,
        maxLife: 0.8,
        hitCount: 0,
        tickTimer: 0,
      });
    }
    for (let i = 0; i < 24; i++) {
      this.horseMudProjectiles.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 9,
        spin: 0,
        spinVel: 8,
        life: 0,
        maxLife: 1.4,
        hitApplied: false,
      });
    }
    for (let i = 0; i < 10; i++) {
      this.horseWhipArcs.push({
        active: false,
        x1: 0,
        y1: 0,
        cx: 0,
        cy: 0,
        x2: 0,
        y2: 0,
        color: '#f59e0b',
        life: 0,
        maxLife: 0.22,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.horseNeighWaves.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        facing: 1,
        radius: 18,
        maxRadius: 260,
        color: '#f59e0b',
        life: 0,
        maxLife: 0.45,
      });
    }
    for (let i = 0; i < 18; i++) {
      this.horseSplatDecals.push({
        active: false,
        spawnSeq: 0,
        surface: 'floor',
        x: 0,
        y: ARENA.FLOOR_Y,
        rx: 22,
        ry: 8,
        seed: i * 19 + 5,
        life: 0,
        maxLife: 10,
        fadeOutTimer: -1,
      });
    }
    for (let i = 0; i < 28; i++) {
      this.crackleBolts.push({
        active: false,
        spawnSeq: 0,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        color: '#fde047',
        life: 0,
        maxLife: 0.16,
        seed: i * 17 + 3,
      });
    }
    for (let i = 0; i < 22; i++) {
      this.shockwaves.push({
        active: false,
        x: 0,
        y: 0,
        radius: 10,
        maxRadius: 140,
        color: '#ff2a4b',
        lineWidth: 4,
        life: 0,
        maxLife: 0.22,
        ovalY: 1,
        distortion: false,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.screenRipples.push({
        active: false,
        x: 0,
        y: 0,
        radius: 12,
        maxRadius: 220,
        life: 0,
        maxLife: 0.34,
        color: '#ff2a4b',
        strength: 1,
      });
    }
    for (let i = 0; i < 24; i++) {
      this.impactCores.push({
        active: false,
        x: 0,
        y: 0,
        angle: 0,
        scale: 1,
        color: '#ff2a4b',
        coreColor: '#ffffff',
        life: 0,
        maxLife: 0.14,
        seed: i * 1.37,
        heavy: false,
      });
    }
    for (let i = 0; i < 56; i++) {
      this.inkSmokeWisps.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 14,
        rotation: 0,
        rotSpeed: 0,
        stretch: 1.4,
        life: 0,
        maxLife: 0.28,
        color: '#0b0a10',
        rimColor: '#ef4444',
      });
    }
    for (let i = 0; i < 36; i++) {
      this.floorDustPuffs.push({
        active: false,
        x: 0,
        y: ARENA.FLOOR_Y,
        vx: 0,
        vy: 0,
        radius: 16,
        stretchX: 1.7,
        life: 0,
        maxLife: 0.42,
        color: '#27272a',
      });
    }
    for (let i = 0; i < 16; i++) {
      this.groundScorches.push({
        active: false,
        x: 0,
        y: ARENA.FLOOR_Y,
        radius: 44,
        life: 0,
        maxLife: 8.0,
        hotColor: '#ff5500',
      });
    }
    for (let i = 0; i < 24; i++) {
      this.afterimages.push({
        active: false,
        pose: this.clonePose(this.playerPose),
        fighterId: 'crimson',
        life: 0,
        maxLife: 0.22,
        tint: '#ef4444',
      });
    }
    for (let i = 0; i < 32; i++) {
      this.floatingNumbers.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        text: '',
        color: '#ffffff',
        scale: 1,
        tilt: 0,
        isCrit: false,
        life: 0,
        maxLife: 0.72,
      });
    }
    // Phase 10: The American Zero-GC VFX Pools
    for (let i = 0; i < 4; i++) {
      this.americanShields.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        startX: 0,
        startY: 0,
        facing: 1,
        phase: 'outbound',
        spinAngle: 0,
        life: 0,
        maxLife: COMBAT_TUNING.AMERICAN_SHIELD_DURATION,
        hitOutbound: false,
        hitReturn: false,
        deflectedCount: 0,
        trail: [],
      });
    }
    for (let i = 0; i < 36; i++) {
      this.americanCasings.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        vAngle: 0,
        life: 0,
        maxLife: COMBAT_TUNING.AMERICAN_CASING_DURATION,
        bounces: 0,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.americanSuplexCraters.push({
        active: false,
        x: 0,
        y: ARENA.FLOOR_Y,
        life: 0,
        maxLife: COMBAT_TUNING.AMERICAN_SUPLEX_CRATER_DURATION,
        seed: i * 31 + 11,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.americanJets.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        vx: 0,
        facing: 1,
        delay: 0,
        life: 0,
        maxLife: 4.5,
        lane: i % 3,
      });
    }
    for (let i = 0; i < 16; i++) {
      this.americanBombPlumes.push({
        active: false,
        owner: 'player',
        x: 0,
        y: 0,
        vy: 0,
        delay: 0,
        detonated: false,
        life: 0,
        maxLife: COMBAT_TUNING.AMERICAN_AIRSTRIKE_PLUME_DURATION,
        hitApplied: false,
        seed: i * 19 + 5,
      });
    }
    for (let i = 0; i < 2; i++) {
      this.americanNukes.push({
        active: false,
        owner: 'player',
        targetX: 0,
        missileX: 0,
        missileY: 0,
        missileVy: 0,
        delay: 0,
        detonated: false,
        life: 0,
        maxLife: COMBAT_TUNING.AMERICAN_NUKE_CLOUD_DURATION,
        hitApplied: false,
        shockwaveRadius: 0,
      });
    }
    for (let i = 0; i < 24; i++) {
      this.americanFireworks.push({
        active: false,
        x: 0,
        y: 0,
        targetY: 160,
        vy: 0,
        burst: false,
        burstTime: 0,
        life: 0,
        maxLife: 3.5,
        color: '#ef4444',
        secondaryColor: '#ffffff',
        seed: i * 29 + 3,
      });
    }
    // Phase 11: Super Strength Spatial Air-Tear Rifts Pool
    for (let i = 0; i < 14; i++) {
      this.strengthAirTears.push({
        active: false,
        x: 0,
        y: 0,
        angle: 0,
        length: 90,
        jaggedSeed: i * 37 + 13,
        life: 0,
        maxLife: 1.4,
        color: '#f97316',
      });
    }
  }

  private resolveBotFighterId(): FighterId {
    if (this.botFighterChoice !== 'random') {
      return this.botFighterChoice;
    }
    const candidates = FIGHTER_LIST.map((f) => f.id).filter((id) => id !== this.fighterId);
    const pick = Math.floor(this.rand() * candidates.length) % candidates.length;
    return candidates[pick] ?? 'azure';
  }

  public setPhase(next: GamePhase): void {
    this.phase = next;
  }

  public isAiBattleMode(): boolean {
    return this.gameMode === 'bot' || this.gameMode === 'arcade' || this.gameMode === 'survival';
  }

  public isLethalBattleMode(): boolean {
    return this.isAiBattleMode() || this.gameMode === 'pvp';
  }

  public setBestOfRounds(rounds: 1 | 3): void {
    this.bestOfRounds = rounds;
  }

  private buildArcadeRoster(playerId: FighterId): FighterId[] {
    const pool: FighterId[] = ['azure', 'american', 'strength', 'realman', 'physicist', 'tdl', 'admin', 'void', 'crimson'];
    const filtered = pool.filter((id) => id !== playerId);
    return filtered.slice(0, this.arcadeTotalStages);
  }

  private stageForFloor(index: number): ArenaStageId {
    const cycle: ArenaStageId[] = ['dojo', 'pagoda', 'lava', 'pagoda', 'lava'];
    return cycle[index % cycle.length];
  }

  public computeMatchRank(): MatchRank {
    const won = this.winner === 'player';
    let score = 0;
    if (this.gameMode === 'survival') {
      score += Math.min(55, (this.survivalWave - 1) * 14);
      score += Math.min(20, this.playerMaxCombo * 2);
      score += Math.min(15, this.playerParries * 5 + this.playerGuardBreaks * 4);
      score += Math.min(15, Math.floor(this.playerTotalDamage / 400));
    } else {
      if (won) score += 45;
      const hpRatio = this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 0;
      score += Math.round(hpRatio * 25);
      score += Math.min(18, this.playerMaxCombo * 2);
      score += Math.min(15, this.playerParries * 5 + this.playerGuardBreaks * 4);
      if (won && this.matchElapsedSec > 0 && this.matchElapsedSec < 45) score += 8;
    }
    if (score >= 82) return 'S';
    if (score >= 62) return 'A';
    if (score >= 40) return 'B';
    return 'C';
  }

  public setGameMode(mode: GameMode): void {
    this.gameMode = mode;
    if (mode === 'bot') {
      this.opponentFighterId = this.resolveBotFighterId();
    } else if (mode === 'arcade') {
      this.arcadeStage = 1;
      this.arcadeRoster = this.buildArcadeRoster(this.fighterId);
      this.opponentFighterId = this.arcadeRoster[0] ?? 'azure';
      this.botDifficulty = 'normal';
      this.stageId = this.stageForFloor(0);
    } else if (mode === 'survival') {
      this.survivalWave = 1;
      this.opponentFighterId = this.resolveBotFighterId();
      this.botDifficulty = 'normal';
      this.stageId = 'dojo';
    }
    this.resetAndRefill(false);
  }

  public advanceArcadeStage(): void {
    if (this.gameMode !== 'arcade') return;
    if (this.arcadeStage >= this.arcadeTotalStages) {
      this.resetAndRefill(false);
      this.phase = 'playing';
      return;
    }
    const prevHp = this.player.hp;
    const prevMaxHp = this.player.maxHp;
    const prevDmg = this.playerTotalDamage;
    const prevMaxCombo = this.playerMaxCombo;
    const prevParries = this.playerParries;
    const prevGuardBreaks = this.playerGuardBreaks;
    const prevElapsed = this.matchElapsedSec;

    this.arcadeStage += 1;
    const floorIdx = this.arcadeStage - 1;
    this.opponentFighterId = this.arcadeRoster[floorIdx] ?? this.resolveBotFighterId();
    this.botDifficulty = this.arcadeStage >= 3 ? 'aggressive' : 'normal';
    this.stageId = this.stageForFloor(floorIdx);

    this.resetArenaForContinuation(
      Math.min(prevMaxHp, Math.round(prevHp + prevMaxHp * 0.45)),
      1 + floorIdx * 0.08,
      `STAGE ${this.arcadeStage} / ${this.arcadeTotalStages}`
    );
    this.playerTotalDamage = prevDmg;
    this.playerMaxCombo = prevMaxCombo;
    this.playerParries = prevParries;
    this.playerGuardBreaks = prevGuardBreaks;
    this.matchElapsedSec = prevElapsed;
    this.phase = 'playing';
  }

  private startNextRound(): void {
    const prevDmg = this.playerTotalDamage;
    const prevMaxCombo = this.playerMaxCombo;
    const prevParries = this.playerParries;
    const prevGuardBreaks = this.playerGuardBreaks;
    const prevElapsed = this.matchElapsedSec;
    const prevPWins = this.playerRoundWins;
    const prevOWins = this.opponentRoundWins;

    this.currentRound += 1;
    const isFinal = prevPWins === 1 && prevOWins === 1;
    this.resetArenaForContinuation(
      this.player.maxHp,
      1,
      isFinal ? 'FINAL ROUND' : `ROUND ${this.currentRound}`
    );
    this.playerRoundWins = prevPWins;
    this.opponentRoundWins = prevOWins;
    this.playerTotalDamage = prevDmg;
    this.playerMaxCombo = prevMaxCombo;
    this.playerParries = prevParries;
    this.playerGuardBreaks = prevGuardBreaks;
    this.matchElapsedSec = prevElapsed;
    this.phase = 'playing';
  }

  private startNextSurvivalWave(): void {
    const prevHp = this.player.hp;
    const prevMaxHp = this.player.maxHp;
    const prevDmg = this.playerTotalDamage;
    const prevMaxCombo = this.playerMaxCombo;
    const prevParries = this.playerParries;
    const prevGuardBreaks = this.playerGuardBreaks;
    const prevElapsed = this.matchElapsedSec;

    this.survivalWave += 1;
    const pool: FighterId[] = (['crimson', 'azure', 'void', 'tdl', 'admin', 'american', 'strength', 'realman', 'physicist'] as FighterId[])
      .filter((id) => id !== this.fighterId && id !== this.opponentFighterId);
    this.opponentFighterId = pool[Math.floor(this.rand() * pool.length)] ?? 'azure';
    this.botDifficulty = this.survivalWave >= 3 ? 'aggressive' : 'normal';
    if (this.survivalWave % 2 === 1) {
      this.stageId = this.stageForFloor(Math.floor((this.survivalWave - 1) / 2));
    }
    const hpMult = 1 + Math.min(0.6, (this.survivalWave - 1) * 0.08);
    const healedHp = Math.min(prevMaxHp, Math.round(prevHp + prevMaxHp * 0.32));
    this.resetArenaForContinuation(healedHp, hpMult, `WAVE ${this.survivalWave}`);
    this.playerTotalDamage = prevDmg;
    this.playerMaxCombo = prevMaxCombo;
    this.playerParries = prevParries;
    this.playerGuardBreaks = prevGuardBreaks;
    this.matchElapsedSec = prevElapsed;
    this.spawnFloatingNumber(this.player.x, this.player.y - 110, '+32% HP', '#4ade80', 1.25, true);
    this.phase = 'playing';
  }

  private resetArenaForContinuation(playerHp: number, oppHpMult: number, banner: string): void {
    this.player = this.createFighter('player', 'player', false, this.fighterId, 720, 1);
    this.player.hp = Math.max(1, Math.min(this.player.maxHp, playerHp));
    this.player.ghostHp = this.player.hp;

    this.dummy = this.createFighter('dummy', 'opponent', false, this.opponentFighterId, 1200, -1);
    if (oppHpMult !== 1) {
      this.dummy.maxHp = Math.round(this.dummy.maxHp * oppHpMult);
      this.dummy.hp = this.dummy.maxHp;
      this.dummy.ghostHp = this.dummy.maxHp;
    }

    this.botBrain.reset();
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.comboPulse = 0;
    this.botComboCount = 0;
    this.botComboDamage = 0;
    this.botComboTimer = 0;
    this.cleanupPhysicistAll();
    this.winner = null;
    this.koSlowMoTimer = 0;
    this.hitstopTimer = 0;
    this.slowMoTimer = 0;
    this.timeScale = 1;
    this.projectiles.length = 0;
    this.roundBannerText = banner;
    this.roundBannerTimer = 1.45;
    this.playerPose = computeSkeletonPose(this.player, this.worldTime);
    this.dummyPose = computeSkeletonPose(this.dummy, this.worldTime);
  }

  public setBotDifficulty(difficulty: BotDifficulty): void {
    this.botDifficulty = difficulty;
  }

  public setBotFighterChoice(choice: BotFighterChoice): void {
    this.botFighterChoice = choice;
    this.opponentFighterId = this.resolveBotFighterId();
    if (this.gameMode === 'bot') {
      this.dummy.fighterId = this.opponentFighterId;
      this.dummyPose = computeSkeletonPose(this.dummy, this.worldTime);
    }
  }

  public selectFighter(id: FighterId, resetArena = true): void {
    const safeId: FighterId = id === 'horse' ? 'crimson' : id;
    this.fighterId = safeId;
    this.player.fighterId = safeId;
    // Keep Random Bot on a distinct fighter automatically!
    if (this.botFighterChoice === 'random' && this.opponentFighterId === id) {
      this.opponentFighterId = this.resolveBotFighterId();
      this.dummy.fighterId = this.opponentFighterId;
    }
    if (resetArena) {
      this.resetAndRefill(false);
    } else {
      this.player.comboStep = 0;
      this.player.comboWindowTimer = 0;
      this.player.recoveryTimer = 0;
      this.player.finisherRecoveryActive = false;
      this.player.action = 'idle';
      this.player.actionTime = 0;
      this.player.actionDuration = 0;
      this.player.dashCooldown = 0;
      this.player.skill1Cooldown = 0;
      this.player.skill2Cooldown = 0;
      this.player.hitstunTimer = 0;
      this.player.guardStamina = this.player.maxGuardStamina;
      this.player.guardCooldown = 0;
      this.player.guardBrokenTimer = 0;
      this.playerPose = computeSkeletonPose(this.player, this.worldTime);
    }
  }

  public toggleDummyMode(): void {
    const nextBehavior: DummyBehavior =
      this.trainingDummyBehavior === 'auto-block' ? 'stationary' : 'auto-block';
    this.setTrainingDummyBehavior(nextBehavior);
  }

  public getEffectiveTimeSpeed(): number {
    return this.gameMode === 'training' ? this.trainingGameSpeed : 1;
  }

  public setTrainingNoCooldown(enabled: boolean): void {
    this.trainingNoCooldown = enabled;
    if (enabled && this.gameMode === 'training') {
      this.player.dashCooldown = 0;
      this.player.skill1Cooldown = 0;
      this.player.skill2Cooldown = 0;
      this.dummy.dashCooldown = 0;
      this.dummy.skill1Cooldown = 0;
      this.dummy.skill2Cooldown = 0;
    }
  }

  public setTrainingInfiniteAwakening(enabled: boolean): void {
    this.trainingInfiniteAwakening = enabled;
    if (enabled && this.gameMode === 'training') {
      this.player.energy = this.player.maxEnergy;
      this.dummy.energy = this.dummy.maxEnergy;
      if (this.player.awakeningTimer > 0) {
        this.player.awakeningTimer = COMBAT_TUNING.AWAKENING_DURATION;
      }
      if (this.dummy.awakeningTimer > 0) {
        this.dummy.awakeningTimer = COMBAT_TUNING.AWAKENING_DURATION;
      }
    }
  }

  public setTrainingP1GodMode(enabled: boolean): void {
    this.trainingP1GodMode = enabled;
    if (enabled && this.player.hp <= 0) {
      this.player.hp = this.player.maxHp;
      this.player.ghostHp = this.player.maxHp;
    }
  }

  public setTrainingDummyGodMode(enabled: boolean): void {
    this.trainingDummyGodMode = enabled;
    if (enabled && this.dummy.hp <= 0) {
      this.dummy.hp = this.dummy.maxHp;
      this.dummy.ghostHp = this.dummy.maxHp;
    }
  }

  public fillMaxResources(): void {
    if (this.gameMode !== 'training') return;
    const targets = [this.player, this.dummy];
    for (const f of targets) {
      f.energy = f.maxEnergy;
      f.guardStamina = f.maxGuardStamina;
      f.guardCooldown = 0;
      f.guardBrokenTimer = 0;
      f.dashCooldown = 0;
      f.skill1Cooldown = 0;
      f.skill2Cooldown = 0;
      f.skillLockoutTimer = 0;
      if (f.fighterId === 'admin') {
        f.adminBlocks = COMBAT_TUNING.ADMIN_MAX_BLOCKS;
        f.adminM1Charge = 0;
        this.triggerAdminTerminalPop(f, '> mem_alloc [4/4] MAX', '#00ff66');
      }
      if (f.fighterId === 'realman') {
        f.realManFreshHair = true;
        this.spawnFloatingNumber(f.x, f.y - 100, 'FRESH HAIR!', '#fde047', 1.15, true);
        this.soundQueue.push({ type: 'comb_ting' });
      }
      if (f.awakeningTimer > 0) {
        f.awakeningTimer = COMBAT_TUNING.AWAKENING_DURATION;
      }
      this.spawnShockwave(f.x, f.y - 54, 110, '#10b981', 4.5, 0.24, 1, false);
    }
    this.spawnFloatingNumber(this.player.x, this.player.y - 112, 'MAX RESOURCE', '#34d399', 1.15, true);
    this.soundQueue.push({ type: 'block_charge' });
  }

  public setTrainingDummyFighter(id: FighterId): void {
    const safeId: FighterId = id === 'horse' ? 'azure' : id;
    this.trainingDummyFighterId = safeId;
    this.trainingDummyUseFighterVisuals = true;
    this.opponentFighterId = id;

    const prevX = this.dummy.x;
    const prevFacing = this.dummy.facing;
    this.dummy = this.createFighter('dummy', 'opponent', true, id, prevX, prevFacing);
    if (this.trainingInfiniteAwakening && this.gameMode === 'training') {
      this.dummy.energy = this.dummy.maxEnergy;
    }
    if (this.trainingDummyBehavior === 'auto-block') {
      this.dummy.action = 'block';
    }
    this.dummyForcedPendingInput = null;
    this.dummyForcedM1StepsLeft = 0;
    this.dummyForcedActive = false;
    this.botBrain.reset();

    // Sync forced skill selection cleanly to the newly chosen fighter's skill catalog
    const opts = getTrainingSkillOptions(id);
    if (!opts.some((o) => o.id === this.trainingForcedSkillId)) {
      this.trainingForcedSkillId = opts[1]?.id ?? opts[0]?.id ?? 'base_m1';
    }

    this.dummyPose = computeSkeletonPose(this.dummy, this.worldTime);
    this.prevDummyPose = this.clonePose(this.dummyPose);
    this.spawnShockwave(this.dummy.x, this.dummy.y - 52, 95, getFighterProfile(id).theme.glow, 4, 0.22, 1, false);
  }

  public setTrainingDummyBehavior(behavior: DummyBehavior): void {
    this.trainingDummyBehavior = behavior;
    this.dummyMode = behavior === 'auto-block' ? 'auto-block' : 'stationary';
    if (behavior === 'stationary' && this.dummy.action === 'block') {
      this.dummy.action = 'idle';
    }
    if (behavior === 'auto-block' && this.dummy.action === 'idle') {
      this.dummy.action = 'block';
    }
    if (behavior === 'ai-fight') {
      this.botBrain.reset();
    }
  }

  public setTrainingForcedSkill(skillId: string): void {
    const opts = getTrainingSkillOptions(this.dummy.fighterId);
    if (opts.some((o) => o.id === skillId)) {
      this.trainingForcedSkillId = skillId;
    }
  }

  public setTrainingAutoLoop(enabled: boolean): void {
    this.trainingAutoLoop = enabled;
    if (enabled) {
      // Trigger first repetition immediately on next step, then every 3.5s
      this.trainingAutoLoopTimer = 0.04;
    } else {
      this.trainingAutoLoopTimer = 0;
    }
  }

  public triggerDummyForcedSkill(overrideSkillId?: string): void {
    if (this.gameMode !== 'training') return;
    if (this.awakeningCutsceneTimer > 0) return;

    const opts = getTrainingSkillOptions(this.dummy.fighterId);
    const chosenId = overrideSkillId ?? this.trainingForcedSkillId;
    const option = opts.find((o) => o.id === chosenId) ?? opts[0];
    if (!option) return;

    this.trainingForcedSkillId = option.id;
    this.trainingDummyUseFighterVisuals = true;

    const d = this.dummy;
    const p = this.player;
    d.useFighterRig = true;
    d.facing = p.x >= d.x ? 1 : -1;

    // Clear blocking states & active cinematics so the forced move fires reliably on demand
    d.hitstunTimer = 0;
    d.staggerTimer = 0;
    d.guardBrokenTimer = 0;
    d.suspendedTimer = 0;
    d.recoveryTimer = 0;
    d.finisherRecoveryActive = false;
    d.skillLockoutTimer = 0;
    d.dashCooldown = 0;
    d.skill1Cooldown = 0;
    d.skill2Cooldown = 0;
    d.adminFirewallTimer = 0;
    d.adminSaveStateActive = false;
    d.adminSaveStateTimer = 0;
    d.americanShieldOut = false;
    d.strengthPhase = 'none';
    d.strengthTimer = 0;
    d.realManPhase = 'none';
    d.realManTimer = 0;
    d.realManCombTimer = 0;
    d.realManCombArmorUsed = false;
    d.realManChainOpener = 'none';
    d.realManChainTimer = 0;
    d.realManCounterArmed = false;
    d.realManSunglassesOff = false;
    d.realManPhoneInHand = false;
    d.realManSmokeVanished = false;
    d.realManPeaceSign = false;
    d.realManGlarePull = false;
    d.realManFlurryHits = 0;
    d.crimsonSpecialPhase = 'none';
    d.crimsonSpecialTimer = 0;
    d.crimsonUltS1Phase = 'none';
    d.crimsonUltS1Timer = 0;
    d.crimsonUltS1Hidden = false;
    d.crimsonAirComboWindow = 0;
    d.horsePhase = 'none';
    d.horseTimer = 0;
    d.horseChainWindow = 'none';
    d.horseChainTimer = 0;
    d.horseBottleVisible = false;
    d.horseWhipVisible = false;
    d.horseSomersaultAngle = 0;
    d.horseSpinAngle = 0;
    d.horseRearTowardsOpp = false;
    d.gaggingStunTimer = 0;
    d.mudSlowTimer = 0;
    d.horseDevolutionTimer = 0;
    d.horseRamCooldown = 0;
    d.rodeoMountedBy = null;
    d.rodeoWallCrashCooldown = 0;
    d.rodeoIsTurbo = false;
    d.kamikazeChargeActive = false;
    d.kamikazeOwnerSlot = null;
    d.kamikazeCrashDone = false;
    if (this.physicistScene.activeSkill !== 'none' && this.physicistScene.ownerSlot === 'opponent') {
      this.cleanupPhysicistAll();
    }
    if (this.realManZFeed.active && this.realManZFeed.owner === 'opponent') {
      this.realManZFeed.active = false;
      this.realManZFeed.fullscreenActive = false;
      this.realManZFeed.slowMoActive = false;
      this.realManZFeed.laserLockActive = false;
      this.realManZFeed.laserLockTimer = 0;
      this.realManZFeed.laserSweepProgress = 0;
      this.realManZFeed.backlashWaveProgress = 0;
    }
    if (this.realManLambo.active && this.realManLambo.owner === 'opponent') {
      this.realManLambo.active = false;
    }
    d.action = 'idle';
    d.actionTime = 0;
    d.actionDuration = 0;
    d.comboStep = 0;
    d.comboWindowTimer = 0;
    d.hitApplied = false;
    d.strikeLungeApplied = false;
    d.vx = 0;
    if (!d.grounded) {
      d.y = ARENA.FLOOR_Y;
      d.vy = 0;
      d.grounded = true;
    }

    // Auto-awaken or exit Awakening, auto-fill Terminal Blocks, Fresh Hair, & Chain Window as required by selected skill!
    if (option.slot === 'ultimate') {
      d.awakeningTimer = 0;
      d.energy = d.maxEnergy;
    } else if (option.requiresAwakening) {
      d.awakeningTimer = COMBAT_TUNING.AWAKENING_DURATION;
      d.energy = d.maxEnergy;
    } else {
      d.awakeningTimer = 0;
    }

    if (d.fighterId === 'admin' && option.requiredAdminBlocks !== undefined) {
      d.adminBlocks = option.requiredAdminBlocks;
      d.adminM1Charge = 0;
    }

    if (d.fighterId === 'realman') {
      if (option.requiresFreshHair !== undefined) {
        d.realManFreshHair = option.requiresFreshHair;
      }
      if (option.chainMode === 'base_12') {
        d.realManFreshHair = false;
        d.realManChainOpener = 'base_s1';
        d.realManChainTimer = COMBAT_TUNING.REALMAN_FLASH_GLARE_STUN;
        this.player.flashGlareStunTimer = COMBAT_TUNING.REALMAN_FLASH_GLARE_STUN;
        this.player.flashGlareSourceSlot = 'opponent';
        this.player.hitstunTimer = Math.max(this.player.hitstunTimer, 1.4);
        this.player.action = 'hurt';
      } else if (option.chainMode === 'base_21') {
        // Spawn an active mid-air sunglasses disc so Dummy S1 immediately triggers the 2+1 Lamborghini Hit & Run chain!
        d.realManFreshHair = false;
        d.realManChainOpener = 'base_s2';
        d.realManChainTimer = 0.65;
        this.spawnRealManGlassesDisc(d, this.player, 'throw');
      }
    }

    if (d.fighterId === 'physicist' && option.chainMode === 'ult_12') {
      d.awakeningTimer = Math.max(d.awakeningTimer, COMBAT_TUNING.AWAKENING_DURATION);
      d.energy = d.maxEnergy;
      this.startPhysicistUltChain12(d, p);
      this.dummyForcedActive = true;
      return;
    }

    if (d.fighterId === 'horse') {
      d.horseSunglassesOn = Boolean(option.requiresAwakening);
      if (option.chainMode === 'base_12') {
        d.action = 'skill1';
        d.horsePhase = 'super_bomb_strain';
        d.horseChainWindow = 'base_s1';
        d.horseChainTimer = COMBAT_TUNING.HORSE_SUPER_BOMB_STRAIN_DURATION;
        d.horseRearTowardsOpp = true;
      } else if (option.chainMode === 'base_21') {
        d.action = 'skill2';
        d.horsePhase = 'pounce_rear';
        d.horseChainWindow = 'base_s2';
        d.horseChainTimer = 1.05;
        this.player.grounded = false;
        this.player.y = ARENA.FLOOR_Y - 170;
        this.player.vy = 0;
        this.player.suspendedTimer = COMBAT_TUNING.HORSE_POUNCE_SUSPEND_DURATION;
        this.player.action = 'hurt';
        this.player.hitstunTimer = Math.max(this.player.hitstunTimer, 1.45);
      } else if (option.chainMode === 'awk_12') {
        d.action = 'skill1';
        d.horsePhase = 'rodeo_ride';
        d.horseChainWindow = 'awk_s1';
        d.horseChainTimer = COMBAT_TUNING.HORSE_RODEO_RIDE_DURATION;
        d.horseWhipVisible = true;
        this.player.rodeoMountedBy = 'opponent';
        this.player.rodeoIsTurbo = false;
        this.player.action = 'hurt';
        this.player.hitstunTimer = 2.0;
      } else if (option.chainMode === 'awk_21') {
        this.player.horseDevolutionTimer = COMBAT_TUNING.HORSE_DEVOLUTION_DURATION;
      }
    }

    const forced = createEmptyInput();
    forced.moveX = option.slot === 'subskill' ? 0 : d.facing;
    if (option.slot === 'm1') {
      forced.attackJustPressed = true;
      this.dummyForcedM1StepsLeft = Math.max(0, getFighterProfile(d.fighterId).maxComboHits - 1);
    } else if (option.slot === 'subskill') {
      forced.subSkillJustPressed = true;
      this.dummyForcedM1StepsLeft = 0;
    } else if (option.slot === 'skill1') {
      forced.skill1JustPressed = true;
      this.dummyForcedM1StepsLeft = 0;
    } else if (option.slot === 'skill2') {
      forced.skill2JustPressed = true;
      this.dummyForcedM1StepsLeft = 0;
    } else if (option.slot === 'ultimate') {
      forced.ultimateJustPressed = true;
      this.dummyForcedM1StepsLeft = 0;
    }

    this.dummyForcedPendingInput = forced;
    this.dummyForcedActive = true;
    this.spawnFloatingNumber(d.x, d.y - 110, '⚡ TRIGGER', '#f59e0b', 1.05, true);
  }

  public resetCenterPositions(): void {
    const clearCombatLocks = (f: FighterState, targetX: number, facing: 1 | -1) => {
      f.x = targetX;
      f.y = ARENA.FLOOR_Y;
      f.vx = 0;
      f.vy = 0;
      f.facing = facing;
      f.grounded = true;
      f.jumpsLeft = 2;
      f.action = f.isDummy && this.trainingDummyBehavior === 'auto-block' ? 'block' : 'idle';
      f.actionTime = 0;
      f.actionDuration = 0;
      f.comboStep = 0;
      f.comboWindowTimer = 0;
      f.recoveryTimer = 0;
      f.finisherRecoveryActive = false;
      f.hitstunTimer = 0;
      f.staggerTimer = 0;
      f.guardBrokenTimer = 0;
      f.suspendedTimer = 0;
      f.adminFloatTimer = 0;
      f.slowTimer = 0;
      f.tumbleAngle = 0;
      f.airFlipAngle = 0;
      f.ragdollSpinVel = 0;
      f.recoilStrength = 0;
      f.strengthPhase = 'none';
      f.strengthTimer = 0;
      f.strengthKneeSlamPending = false;
      f.americanSuplexPhase = 'none';
      f.americanSuplexTimer = 0;
      f.americanCallInTimer = 0;
      f.americanCallInKind = 'none';
      f.realManPhase = 'none';
      f.realManTimer = 0;
      f.realManCombTimer = 0;
      f.realManCombArmorUsed = false;
      f.realManChainOpener = 'none';
      f.realManChainTimer = 0;
      f.realManCounterArmed = false;
      f.realManSunglassesOff = false;
      f.realManPhoneInHand = false;
      f.realManSmokeVanished = false;
      f.realManPeaceSign = false;
      f.realManGlarePull = false;
      f.flashGlareStunTimer = 0;
      f.flashGlareSourceSlot = null;
      f.auraWalkDebuffTimer = 0;
      f.crimsonSpecialPhase = 'none';
      f.crimsonSpecialTimer = 0;
      f.crimsonAirComboWindow = 0;
      f.crimsonSpecialCooldown = 0;
      f.horsePhase = 'none';
      f.horseTimer = 0;
      f.horseChainWindow = 'none';
      f.horseChainTimer = 0;
      f.horseBottleVisible = false;
      f.horseWhipVisible = false;
      f.horseSomersaultAngle = 0;
      f.horseSpinAngle = 0;
      f.horseRearTowardsOpp = false;
      f.gaggingStunTimer = 0;
      f.mudSlowTimer = 0;
      f.horseDevolutionTimer = 0;
      f.horseRamCooldown = 0;
      f.rodeoMountedBy = null;
      f.rodeoWallCrashCooldown = 0;
      f.rodeoIsTurbo = false;
      f.kamikazeChargeActive = false;
      f.kamikazeOwnerSlot = null;
      f.kamikazeCrashDone = false;
      f.cancelledZDebuffTimer = 0;
      f.crowdDogpileTimer = 0;
      f.crimsonPinnedTimer = 0;
      f.crimsonUltS1Phase = 'none';
      f.crimsonUltS1Timer = 0;
      f.crimsonUltS1Hidden = false;
      f.crimsonWallExecPhase = 'none';
      f.crimsonWallExecTimer = 0;
      f.crimsonWallPinTimer = 0;
      f.crimsonWallVictimPose = 'none';
      f.azureBaseS2Phase = 'none';
      f.azureBaseS2Timer = 0;
      f.azureUltS1Phase = 'none';
      f.azureUltS1Timer = 0;
      f.azureUltS2Phase = 'none';
      f.azureUltS2Timer = 0;
      this.azureUltS2.active = false;
      this.azureUltS2.phase = 'none';
      this.azureUltS2.timer = 0;
      this.azureUltS2.realElapsed = 0;
      this.azureUltS2.stompTriggered = false;
      this.azureUltS2.impactApplied = false;
      this.azureUltS2.dragonProgress = 0;
      this.azureUltS2.tornadoProgress = 0;
      for (const dh of this.azureDragonHeadFades) dh.active = false;
      f.crimsonKatanaThrown = false;
      this.crimsonUltS1ActiveSlot = null;
      this.crimsonWallExec.active = false;
      this.crimsonWallExec.phase = 'none';
      this.crimsonWallExec.timer = 0;
      this.crimsonWallExec.realElapsed = 0;
      this.crimsonWallExec.bloodJetTimer = 0;
      this.crimsonWallExec.flameIntensity = 0;
      this.crimsonWallExec.wallDripIntensity = 0;
      this.crimsonWallExec.blinkArrived = false;
      f.realManFlurryHits = 0;
      f.scarf = createScarf(targetX, ARENA.FLOOR_Y - 72, facing);
    };

    clearCombatLocks(this.player, 720, 1);
    clearCombatLocks(this.dummy, 1200, -1);

    this.lockoutGrab.active = false;
    this.adminKernelPanic.active = false;
    this.americanSuplexGrab.active = false;
    this.strengthXRay.active = false;
    this.strengthKneeGrab.active = false;
    this.strengthBulldozer.active = false;
    this.strengthRagdoll.active = false;
    this.strengthDevastation.active = false;
    this.realManZFeed.active = false;
    this.realManZFeed.fullscreenActive = false;
    this.realManZFeed.slowMoActive = false;
    this.realManZFeed.laserLockActive = false;
    this.realManZFeed.laserLockTimer = 0;
    this.realManZFeed.laserSweepProgress = 0;
    this.realManZFeed.backlashWaveProgress = 0;
    this.realManCameraFlash.active = false;
    this.realManLambo.active = false;
    for (const gd of this.realManGlassesDiscs) gd.active = false;
    for (const fn of this.realManFans) fn.active = false;
    for (const gc of this.realManGlareCones) gc.active = false;
    this.dummyForcedPendingInput = null;
    this.dummyForcedM1StepsLeft = 0;
    this.dummyForcedActive = false;
    this.cameraX = ARENA.WIDTH * 0.5;
    this.cameraY = ARENA.FLOOR_Y - 128;

    this.playerPose = computeSkeletonPose(this.player, this.worldTime);
    this.dummyPose = computeSkeletonPose(this.dummy, this.worldTime);
    this.prevPlayerPose = this.clonePose(this.playerPose);
    this.prevDummyPose = this.clonePose(this.dummyPose);
    this.spawnShockwave(720, ARENA.FLOOR_Y - 40, 72, '#94a3b8', 3, 0.2, 0.45, false);
    this.spawnShockwave(1200, ARENA.FLOOR_Y - 40, 72, '#94a3b8', 3, 0.2, 0.45, false);
  }

  public setTrainingGameSpeed(speed: GameSpeedOption): void {
    this.trainingGameSpeed = speed;
  }

  public setTrainingShowHitboxes(enabled: boolean): void {
    this.trainingShowHitboxes = enabled;
    if (!enabled) {
      this.debugHitboxes.length = 0;
    }
  }

  public rematch(): void {
    if (this.gameMode === 'bot' && this.botFighterChoice === 'random') {
      this.opponentFighterId = this.resolveBotFighterId();
    }
    this.resetAndRefill(false);
    this.phase = 'playing';
  }


  /**
   * Strictly read-only compact telemetry snapshot (~280 bytes JSON) for AI Work Mode
   * (`window.__CRIMSON_AI_STATE__()`). Correctly swaps `me` / `opponent` for PvP guest slot.
   */
  public exportAiTelemetry(): {
    phase: GamePhase;
    mode: GameMode;
    winner: 'me' | 'opponent' | null;
    me: {
      fighter: FighterId;
      x: number;
      y: number;
      facing: 1 | -1;
      hp: number;
      maxHp: number;
      energy: number;
      guard: number;
      action: string;
      grounded: boolean;
      cd: { s1: number; s2: number; dash: number };
    };
    opponent: {
      fighter: FighterId;
      x: number;
      y: number;
      facing: 1 | -1;
      hp: number;
      maxHp: number;
      energy: number;
      action: string;
      grounded: boolean;
    };
    relative: {
      dir: 'left' | 'right';
      dx: number;
      distance: number;
      inMelee: boolean;
      inSkill: boolean;
    };
  } {
    const isGuest = this.gameMode === 'pvp' && this.pvpRole === 'guest';
    const meF = isGuest ? this.dummy : this.player;
    const oppF = isGuest ? this.player : this.dummy;
    const meId = isGuest ? this.opponentFighterId : this.fighterId;
    const oppId = isGuest ? this.fighterId : this.opponentFighterId;

    const dx = Math.round(oppF.x - meF.x);
    const distance = Math.abs(dx);
    let winner: 'me' | 'opponent' | null = null;
    if (this.winner === 'player') {
      winner = isGuest ? 'opponent' : 'me';
    } else if (this.winner === 'bot') {
      winner = isGuest ? 'me' : 'opponent';
    }

    const r1 = (n: number) => Math.max(0, Math.round(n * 10) / 10);

    return {
      phase: this.phase,
      mode: this.gameMode,
      winner,
      me: {
        fighter: meId,
        x: Math.round(meF.x),
        y: Math.round(meF.y),
        facing: meF.facing,
        hp: Math.round(meF.hp),
        maxHp: Math.round(meF.maxHp),
        energy: Math.round(meF.energy),
        guard: Math.round(meF.guardStamina),
        action: meF.action,
        grounded: meF.grounded,
        cd: {
          s1: r1(meF.skill1Cooldown),
          s2: r1(meF.skill2Cooldown),
          dash: r1(meF.dashCooldown),
        },
      },
      opponent: {
        fighter: oppId,
        x: Math.round(oppF.x),
        y: Math.round(oppF.y),
        facing: oppF.facing,
        hp: Math.round(oppF.hp),
        maxHp: Math.round(oppF.maxHp),
        energy: Math.round(oppF.energy),
        action: oppF.action,
        grounded: oppF.grounded,
      },
      relative: {
        dir: dx >= 0 ? 'right' : 'left',
        dx,
        distance,
        inMelee: distance <= 125,
        inSkill: distance <= 220,
      },
    };
  }

  public startOnlinePvpMatch(hostFighter: FighterId, guestFighter: FighterId, role: PvpSlot): void {
    this.gameMode = 'pvp';
    this.pvpRole = role;
    this.fighterId = hostFighter === 'horse' ? 'crimson' : hostFighter;
    this.opponentFighterId = guestFighter === 'horse' ? 'azure' : guestFighter;
    this.remoteGuestInput = createEmptyInput();
    this.lastGuestBits = 0;
    this.remoteHostInput = createEmptyInput();
    this.lastHostBits = 0;
    this.guestLocalActionGraceTimer = 0;
    this.remoteGuestIdleTimer = 0;
    this.remoteHostIdleTimer = 0;
    this.lastAppliedGuestStateSeq = -1;
    this.lastAppliedHostSnapTime = -1;
    this.guestStateSeqCounter = 0;
    this.localPeerSeqCounter = 0;
    this.lastRemotePeerSeq = -1;
    this.lastRemotePeerAction = 'idle';
    this.lastRemotePeerComboStep = 0;
    this.localHitClaimSeq = 0;
    this.pendingHitClaims.length = 0;
    this.pendingCutsceneStarts.length = 0;
    this.pendingHitMeta = null;
    this.remoteSyncTarget.active = false;
    this.resetAndRefill(false);
    this.phase = 'playing';
  }

  public setRemoteHostInput(bits: number): void {
    this.remoteHostIdleTimer = 0;
    const safeBits = (bits | 0) & 0x3fff;
    const prev = this.lastHostBits;
    const newlyPressed = safeBits & ~prev;
    this.lastHostBits = safeBits;
    const decoded = decodeInputBits(safeBits);
    const edge = decodeInputBits(newlyPressed);
    const cur = this.remoteHostInput;
    this.remoteHostInput = {
      moveX: decoded.moveX,
      jumpHeld: decoded.jumpHeld,
      blockHeld: decoded.blockHeld,
      // OR-latch edge presses so rapid tap+release between ticks is NEVER dropped
      jumpJustPressed: cur.jumpJustPressed || edge.jumpJustPressed || decoded.jumpJustPressed,
      blockJustPressed: cur.blockJustPressed || decoded.blockJustPressed || (decoded.blockHeld && !(prev & (1 << 3))),
      attackJustPressed: cur.attackJustPressed || edge.attackJustPressed || decoded.attackJustPressed,
      dashJustPressed: cur.dashJustPressed || edge.dashJustPressed || decoded.dashJustPressed,
      skill1JustPressed: cur.skill1JustPressed || edge.skill1JustPressed || decoded.skill1JustPressed,
      skill2JustPressed: cur.skill2JustPressed || edge.skill2JustPressed || decoded.skill2JustPressed,
      subSkillJustPressed: cur.subSkillJustPressed || edge.subSkillJustPressed || decoded.subSkillJustPressed,
      ultimateJustPressed: cur.ultimateJustPressed || edge.ultimateJustPressed || decoded.ultimateJustPressed,
    };
  }

  public setRemoteGuestInput(bits: number): void {
    this.remoteGuestIdleTimer = 0;
    const safeBits = (bits | 0) & 0x3fff;
    const prev = this.lastGuestBits;
    const newlyPressed = safeBits & ~prev;
    this.lastGuestBits = safeBits;
    const decoded = decodeInputBits(safeBits);
    const edge = decodeInputBits(newlyPressed);
    const cur = this.remoteGuestInput;
    this.remoteGuestInput = {
      moveX: decoded.moveX,
      jumpHeld: decoded.jumpHeld,
      blockHeld: decoded.blockHeld,
      // OR-latch edge presses so rapid tap+release between ticks is NEVER dropped
      jumpJustPressed: cur.jumpJustPressed || edge.jumpJustPressed || decoded.jumpJustPressed,
      blockJustPressed: cur.blockJustPressed || decoded.blockJustPressed || (decoded.blockHeld && !(prev & (1 << 3))),
      attackJustPressed: cur.attackJustPressed || edge.attackJustPressed || decoded.attackJustPressed,
      dashJustPressed: cur.dashJustPressed || edge.dashJustPressed || decoded.dashJustPressed,
      skill1JustPressed: cur.skill1JustPressed || edge.skill1JustPressed || decoded.skill1JustPressed,
      skill2JustPressed: cur.skill2JustPressed || edge.skill2JustPressed || decoded.skill2JustPressed,
      subSkillJustPressed: cur.subSkillJustPressed || edge.subSkillJustPressed || decoded.subSkillJustPressed,
      ultimateJustPressed: cur.ultimateJustPressed || edge.ultimateJustPressed || decoded.ultimateJustPressed,
    };
  }

  private packFighterNet(f: FighterState): NetFighterSnapshot {
    return {
      f: f.fighterId,
      x: Math.round(f.x * 10) / 10,
      y: Math.round(f.y * 10) / 10,
      vx: Math.round(f.vx * 10) / 10,
      vy: Math.round(f.vy * 10) / 10,
      fc: f.facing,
      hp: Math.round(f.hp * 10) / 10,
      mhp: f.maxHp,
      en: Math.round(f.energy * 10) / 10,
      gd: Math.round(f.guardStamina * 10) / 10,
      act: f.action,
      at: Math.round(f.actionTime * 1000) / 1000,
      ad: Math.round(f.actionDuration * 1000) / 1000,
      cs: f.comboStep,
      awk: Math.round(f.awakeningTimer * 100) / 100,
      gr: f.grounded,
    };
  }

  public exportNetSnapshot(sfxTypes?: SoundEvent['type'][]): PvpStateSnapshot {
    return {
      t: Math.round(this.worldTime * 1000) / 1000,
      p1: this.packFighterNet(this.player),
      p2: this.packFighterNet(this.dummy),
      c1: this.comboCount,
      c2: 0,
      w: this.winner === 'bot' ? 'opponent' : this.winner,
      ko: Math.round(this.koSlowMoTimer * 1000) / 1000,
      sfx: sfxTypes && sfxTypes.length > 0 ? sfxTypes.slice(0, 6) : undefined,
    };
  }

  public exportGuestState(): GuestStateSync {
    this.guestStateSeqCounter += 1;
    return {
      x: Math.round(this.dummy.x * 10) / 10,
      y: Math.round(this.dummy.y * 10) / 10,
      vx: Math.round(this.dummy.vx * 10) / 10,
      vy: Math.round(this.dummy.vy * 10) / 10,
      fc: this.dummy.facing === 1 ? 1 : -1,
      gr: this.dummy.grounded,
      seq: this.guestStateSeqCounter,
    };
  }

  public applyGuestState(s: GuestStateSync): void {
    if (this.gameMode !== 'pvp' || this.pvpRole !== 'host') return;
    const seq = typeof s.seq === 'number' && Number.isFinite(s.seq) ? (s.seq | 0) : 0;
    if (seq > 0 && seq <= this.lastAppliedGuestStateSeq) return;
    if (seq > 0) this.lastAppliedGuestStateSeq = seq;
    const f = this.dummy;
    // Only defer during active grab/suspension cutscenes; otherwise Roblox Client Ownership rules:
    // ALWAYS update Host's view of Guest to Guest's newest coordinate after lag!
    if (f.suspendedTimer > 0 || f.adminFloatTimer > 0) {
      return;
    }
    const clampedX = clamp(s.x, ARENA.LEFT_WALL + 8, ARENA.RIGHT_WALL - 8);
    const clampedY = clamp(s.y, 120, ARENA.FLOOR_Y);
    const dx = clampedX - f.x;
    const dy = clampedY - f.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 140) {
      f.x = clampedX;
      f.y = clampedY;
      f.vx = s.vx;
      f.vy = s.vy;
    } else if (dist > 6) {
      f.x += dx * 0.45;
      f.y += dy * 0.45;
      f.vx = f.vx * 0.55 + s.vx * 0.45;
      f.vy = f.vy * 0.55 + s.vy * 0.45;
    }
    f.facing = s.fc === 1 ? 1 : -1;
    f.grounded = typeof s.gr === 'boolean' ? s.gr : f.y >= ARENA.FLOOR_Y - 1;
  }

  private applyFighterNet(f: FighterState, s: NetFighterSnapshot, isLocalControlled: boolean): void {
    // Symmetric Local-Authority:
    // - Guest's locally controlled fighter (isLocalControlled === true) is 100% locally authoritative for
    //   movement (x, y, vx, vy) and combat actions/VFX -> ZERO backwards rubberbanding, ZERO stale 'hurt' locks!
    // - Remote fighter (Host on Guest's screen) smoothly blends toward Host's authoritative position & action.
    if (!isLocalControlled) {
      const dx = s.x - f.x;
      const dy = s.y - f.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 140) {
        f.x = s.x;
        f.y = s.y;
        f.vx = s.vx;
        f.vy = s.vy;
      } else if (dist > 6) {
        f.x += dx * 0.45;
        f.y += dy * 0.45;
      }
      f.facing = s.fc === -1 ? -1 : 1;
      if (f.action !== s.act && Math.abs(f.actionTime - s.at) > 0.18) {
        f.action = s.act;
        f.actionTime = s.at;
        f.actionDuration = s.ad;
        f.comboStep = (s.cs === 1 || s.cs === 2 || s.cs === 3 || s.cs === 4 ? s.cs : 0);
      }
    }

    // Authoritative match vitals (HP, energy, guard, awakening) stay synced so both screens agree on KO
    f.hp = s.hp;
    f.maxHp = s.mhp > 0 ? s.mhp : f.maxHp;
    f.energy = s.en;
    f.guardStamina = s.gd;
    f.awakeningTimer = s.awk;
  }

  public applyNetSnapshot(snap: PvpStateSnapshot): void {
    if (this.gameMode !== 'pvp' || this.pvpRole !== 'guest') return;
    if (typeof snap.t === 'number' && Number.isFinite(snap.t) && snap.t + 0.001 < this.lastAppliedHostSnapTime) {
      return;
    }
    if (typeof snap.t === 'number' && Number.isFinite(snap.t)) {
      this.lastAppliedHostSnapTime = snap.t;
    }
    this.applyFighterNet(this.player, snap.p1, false);
    this.applyFighterNet(this.dummy, snap.p2, true);
    this.comboCount = snap.c1;
    this.winner = snap.w === 'opponent' ? 'bot' : snap.w;
    this.koSlowMoTimer = snap.ko;
    if (snap.w && this.koSlowMoTimer <= 0.01 && this.phase === 'playing') {
      this.phase = 'ko';
    }
  }
  public exportLocalPeerSync(inputBits: number): PeerSyncPacket {
    const f = this.pvpRole === 'guest' ? this.dummy : this.player;
    this.localPeerSeqCounter += 1;
    return {
      seq: this.localPeerSeqCounter,
      b: (inputBits | 0) & 0x3fff,
      x: Math.round(f.x * 10) / 10,
      y: Math.round(f.y * 10) / 10,
      vx: Math.round(f.vx * 10) / 10,
      vy: Math.round(f.vy * 10) / 10,
      fc: f.facing === 1 ? 1 : -1,
      gr: f.grounded,
      act: f.action,
      at: Math.round(f.actionTime * 1000) / 1000,
      ad: Math.round(f.actionDuration * 1000) / 1000,
      cs: f.comboStep,
      en: Math.round(f.energy * 10) / 10,
      gd: Math.round(f.guardStamina * 10) / 10,
      awk: Math.round(f.awakeningTimer * 100) / 100,
    };
  }

  public applyRemotePeerSync(p: PeerSyncPacket): void {
    if (this.gameMode !== 'pvp' || !this.pvpRole) return;
    if (p.seq > 0 && p.seq <= this.lastRemotePeerSeq) return;
    if (p.seq > 0) this.lastRemotePeerSeq = p.seq;

    // Feed remote input bits so opponent triggers full native combat animations/VFX/SFX
    if (this.pvpRole === 'host') {
      this.setRemoteGuestInput(p.b);
    } else {
      this.setRemoteHostInput(p.b);
    }

    // Roblox Client Ownership + Latency-Compensated Dead-Reckoning (ZERO backward slow-mo yank!)
    const remote = this.pvpRole === 'host' ? this.dummy : this.player;
    if (remote.suspendedTimer <= 0 && remote.adminFloatTimer <= 0) {
      const leadSec = clamp((this.pvpPingMs || 50) / 2000, 0.016, 0.075);
      const targetX = clamp(p.x + p.vx * leadSec, ARENA.LEFT_WALL + 8, ARENA.RIGHT_WALL - 8);
      const targetY = clamp(p.y + (p.gr ? 0 : p.vy * leadSec), 120, ARENA.FLOOR_Y);
      const dist = Math.hypot(targetX - remote.x, targetY - remote.y);
      if (dist > 220) {
        remote.x = targetX;
        remote.y = targetY;
        remote.vx = p.vx;
        remote.vy = p.vy;
        this.remoteSyncTarget.active = false;
      } else {
        this.remoteSyncTarget.active = true;
        this.remoteSyncTarget.x = targetX;
        this.remoteSyncTarget.y = targetY;
        this.remoteSyncTarget.vx = p.vx;
        this.remoteSyncTarget.vy = p.vy;
        this.remoteSyncTarget.facing = p.fc === 1 ? 1 : -1;
        this.remoteSyncTarget.grounded = p.gr;
      }
      remote.facing = p.fc === 1 ? 1 : -1;
      remote.grounded = p.gr;
    }

    // Sync non-HP combat meters for accurate opponent visuals
    remote.energy = clamp(p.en, 0, remote.maxEnergy);
    remote.guardStamina = clamp(p.gd, 0, remote.maxGuardStamina);
    remote.awakeningTimer = Math.max(0, p.awk);

    // CRITICAL PvP Animation & VFX Sync Fix:
    // NEVER directly overwrite remote.action for active combat moves (attack/skill1/skill2/dash/ultimate/awaken),
    // because doing so prevents step() from running startSkill/startAttack and skips ALL slash arcs, beams,
    // portals, projectiles, particles, and SFX on the opponent's screen!
    // Instead, inject native edge triggers into remoteIn on action transitions so the receiver simulates
    // 100% of the fighter's real animations & VFX locally.
    const remoteIn = this.pvpRole === 'host' ? this.remoteGuestInput : this.remoteHostInput;
    const actionChanged = p.act !== this.lastRemotePeerAction;
    const isAttackAct =
      p.act === 'attack1' || p.act === 'attack2' || p.act === 'attack3' || p.act === 'attack4';
    const comboChanged = isAttackAct && p.cs !== this.lastRemotePeerComboStep;
    const isFreshStart = p.at <= 0.14;

    if (p.act === 'skill1' && (actionChanged || (isFreshStart && remote.action !== 'skill1'))) {
      if (remote.action !== 'skill1') {
        remote.skill1Cooldown = 0;
        remoteIn.skill1JustPressed = true;
      }
    } else if (p.act === 'skill2' && (actionChanged || (isFreshStart && remote.action !== 'skill2'))) {
      if (remote.action !== 'skill2') {
        remote.skill2Cooldown = 0;
        remoteIn.skill2JustPressed = true;
      }
    } else if (p.act === 'subskill' && (actionChanged || (isFreshStart && remote.action !== 'subskill'))) {
      if (remote.action !== 'subskill') {
        remoteIn.subSkillJustPressed = true;
      }
    } else if (p.act === 'dash' && (actionChanged || (isFreshStart && remote.action !== 'dash'))) {
      if (remote.action !== 'dash') {
        remote.dashCooldown = 0;
        remoteIn.dashJustPressed = true;
      }
    } else if (isAttackAct && (actionChanged || comboChanged || (isFreshStart && remote.action !== p.act))) {
      remoteIn.attackJustPressed = true;
    } else if (p.act === 'ultimate' && (actionChanged || (isFreshStart && remote.action !== 'ultimate'))) {
      if (remote.action !== 'ultimate') {
        remote.energy = Math.max(remote.energy, remote.maxEnergy);
        remoteIn.ultimateJustPressed = true;
      }
    } else if (p.act === 'awaken' && actionChanged && this.awakeningCutsceneTimer <= 0) {
      this.applyRemoteCutsceneStart({
        owner: this.pvpRole === 'host' ? 'guest' : 'host',
        duration: 4.5,
        fighterId: remote.fighterId,
      });
    } else if (p.act === 'block') {
      remoteIn.blockHeld = true;
    } else if (p.act === 'hurt' && (remote.action === 'idle' || remote.action === 'run')) {
      remote.action = 'hurt';
      remote.actionTime = p.at;
      remote.actionDuration = Math.max(0.24, p.ad);
    }

    this.lastRemotePeerAction = p.act;
    this.lastRemotePeerComboStep = p.cs;
  }

  private reconcileRemotePeer(dt: number): void {
    if (this.gameMode !== 'pvp' || !this.pvpRole || !this.remoteSyncTarget.active) return;
    if (this.awakeningCutsceneTimer > 0 || this.koSlowMoTimer > 0) return;
    const remote = this.pvpRole === 'host' ? this.dummy : this.player;
    if (remote.suspendedTimer > 0 || remote.adminFloatTimer > 0) return;
    // Advance target smoothly with its velocity so we never pull remote backwards
    this.remoteSyncTarget.x = clamp(
      this.remoteSyncTarget.x + this.remoteSyncTarget.vx * dt,
      ARENA.LEFT_WALL + 8,
      ARENA.RIGHT_WALL - 8
    );
    const dx = this.remoteSyncTarget.x - remote.x;
    const dy = this.remoteSyncTarget.y - remote.y;
    const sameDir = Math.sign(remote.vx) === Math.sign(this.remoteSyncTarget.vx) && Math.abs(remote.vx) > 20;
    const deadzoneX = sameDir ? 16 : 6;
    const alpha = Math.min(1, 9 * dt);
    if (Math.abs(dx) > deadzoneX) {
      remote.x = clamp(remote.x + dx * alpha, ARENA.LEFT_WALL + 8, ARENA.RIGHT_WALL - 8);
    }
    if (Math.abs(dy) > 8) {
      remote.y = clamp(remote.y + dy * alpha, 120, ARENA.FLOOR_Y);
    }
  }

  public drainPendingCutsceneStarts(): CutsceneSyncPacket[] {
    if (this.pendingCutsceneStarts.length === 0) return [];
    const out = this.pendingCutsceneStarts.slice();
    this.pendingCutsceneStarts.length = 0;
    return out;
  }

  public applyRemoteCutsceneStart(pkt: CutsceneSyncPacket): void {
    if (this.gameMode !== 'pvp' || !this.pvpRole) return;
    if (this.awakeningCutsceneTimer > 0) return;
    const actor = pkt.owner === 'guest' ? this.dummy : this.player;
    const opp = pkt.owner === 'guest' ? this.player : this.dummy;
    this.cancelActiveSkillState(opp, actor);
    this.startAwakening(actor, opp, true);
  }

  public applyRemoteHitConfirmed(pkt: HitConfirmedPacket): void {
    if (this.gameMode !== 'pvp' || !this.pvpRole) return;
    if (this.awakeningCutsceneTimer > 0 || this.koSlowMoTimer > 0) return;
    const victim = this.pvpRole === 'host' ? this.player : this.dummy;
    const attacker = this.pvpRole === 'host' ? this.dummy : this.player;
    if (pkt.blocked) {
      victim.guardStamina = Math.max(0, victim.guardStamina - Math.max(6, Math.round(pkt.dmg * 1.1)));
      victim.vx = Math.sign(pkt.kbx || attacker.facing) * 140;
      this.soundQueue.push({ type: 'block_clang' });
      this.spawnSparkBurst(victim.x, victim.y - 54, 10, '#fde68a', 320, 0, Math.PI * 2);
      return;
    }
    if (victim.invulnTimer > 0 && !pkt.pierce) return;
    if (victim.superArmorTimer > 0 && !pkt.heavy && !pkt.pierce) {
      victim.hitFlashTimer = 0.06;
      this.soundQueue.push({ type: 'heavy_thud' });
      return;
    }
    // Authoritative interrupt-on-hit: immediately cancel any active skill/grab/VFX & enter hurt!
    this.cancelActiveSkillState(victim, attacker);
    const stunDur = clamp(pkt.stun || 0.36, 0.16, 1.4);
    victim.action = 'hurt';
    victim.actionTime = 0;
    victim.actionDuration = Math.min(1.6, Math.max(stunDur, pkt.heavy ? 0.38 : 0.34));
    victim.hitstunTimer = Math.max(victim.hitstunTimer, stunDur);
    victim.hitApplied = true;
    victim.strikeLungeApplied = true;
    victim.dashBurstLaunched = false;
    victim.diveKickLaunched = false;
    victim.attackBufferTimer = 0;
    victim.dashBufferTimer = 0;
    victim.jumpBufferTimer = 0;
    if (victim === this.player) {
      this.playerSkill1BufferTimer = 0;
      this.playerSkill2BufferTimer = 0;
    } else {
      this.dummySkill1BufferTimer = 0;
      this.dummySkill2BufferTimer = 0;
    }
    victim.recoveryTimer = 0;
    victim.finisherRecoveryActive = false;
    victim.parryWindowTimer = 0;
    victim.hitFlashTimer = pkt.heavy ? 0.085 : 0.055;
    victim.hitFlashCrimsonTimer = pkt.heavy ? 0.2 : 0.12;
    victim.vx = clamp(pkt.kbx, -1400, 1400);
    victim.vy = clamp(pkt.kby, -900, 400);
    if (victim.vy < -110) {
      victim.grounded = false;
    }
    this.hitstopTimer = Math.max(this.hitstopTimer, pkt.heavy ? 0.055 : 0.03);
    this.addShake(pkt.heavy ? 0.45 : 0.22, Math.sign(pkt.kbx || attacker.facing), 0);
    this.soundQueue.push({ type: pkt.heavy ? 'heavy_thud' : 'punch_light' });
    this.spawnSparkBurst(victim.x, victim.y - 54, pkt.heavy ? 14 : 8, '#ffffff', 320, 0, Math.PI * 2);
  }

  public drainPendingHitClaims(): HitClaimPacket[] {
    if (this.pendingHitClaims.length === 0) return [];
    const out = this.pendingHitClaims.slice();
    this.pendingHitClaims.length = 0;
    return out;
  }

  public applyServerVitals(v: VitalsSyncPacket): void {
    if (this.gameMode !== 'pvp') return;
    this.player.hp = clamp(v.p1Hp, 0, this.player.maxHp);
    this.dummy.hp = clamp(v.p2Hp, 0, this.dummy.maxHp);
    if (v.winner && !this.winner) {
      this.winner = v.winner === 'opponent' ? 'bot' : 'player';
      this.koSlowMoTimer = Math.max(this.koSlowMoTimer, 1.35);
      this.soundQueue.push({ type: 'heavy_thud' });
    }
  }


  public resetAndRefill(fillEnergy = true): void {
    const isBotMode = this.isLethalBattleMode();
    if (this.gameMode === 'bot' && this.botFighterChoice === 'random' && this.opponentFighterId === this.fighterId) {
      this.opponentFighterId = this.resolveBotFighterId();
    } else if (this.gameMode === 'arcade') {
      this.arcadeStage = 1;
      this.arcadeRoster = this.buildArcadeRoster(this.fighterId);
      this.opponentFighterId = this.arcadeRoster[0] ?? 'azure';
      this.botDifficulty = 'normal';
      this.stageId = this.stageForFloor(0);
    } else if (this.gameMode === 'survival') {
      this.survivalWave = 1;
      if (this.opponentFighterId === this.fighterId) {
        this.opponentFighterId = this.resolveBotFighterId();
      }
      this.botDifficulty = 'normal';
    }
    if (!isBotMode) {
      this.opponentFighterId = this.trainingDummyFighterId;
    }

    this.player = this.createFighter('player', 'player', false, this.fighterId, 720, 1);
    this.dummy = this.createFighter(
      'dummy',
      'opponent',
      !isBotMode,
      isBotMode ? this.opponentFighterId : this.trainingDummyFighterId,
      1200,
      -1
    );
    if (!isBotMode && this.trainingDummyBehavior === 'auto-block') {
      this.dummy.action = 'block';
    }
    if (fillEnergy && !isBotMode) {
      this.player.energy = this.player.maxEnergy;
      if (this.player.fighterId === 'admin') {
        this.player.adminBlocks = COMBAT_TUNING.ADMIN_MAX_BLOCKS;
        this.player.adminM1Charge = 0;
      }
    }
    if (!isBotMode && this.trainingInfiniteAwakening) {
      this.player.energy = this.player.maxEnergy;
      this.dummy.energy = this.dummy.maxEnergy;
    }

    this.dummyForcedPendingInput = null;
    this.dummyForcedM1StepsLeft = 0;
    this.dummyForcedActive = false;
    this.debugHitboxes.length = 0;
    this.botBrain.reset();
    this.comboCount = 0;
    this.comboDamage = 0;
    this.comboTimer = 0;
    this.comboPulse = 0;
    this.botComboCount = 0;
    this.botComboDamage = 0;
    this.botComboTimer = 0;

    this.cleanupPhysicistAll();
    this.winner = null;
    this.koSlowMoTimer = 0;
    this.playerMaxCombo = 0;
    this.botMaxCombo = 0;
    this.playerParries = 0;
    this.botParries = 0;
    this.currentRound = 1;
    this.playerRoundWins = 0;
    this.opponentRoundWins = 0;
    this.playerTotalDamage = 0;
    this.playerGuardBreaks = 0;
    this.matchElapsedSec = 0;
    this.roundBannerText =
      this.gameMode === 'bot' && this.bestOfRounds === 3
        ? 'ROUND 1'
        : this.gameMode === 'arcade'
          ? `STAGE 1 / ${this.arcadeTotalStages}`
          : this.gameMode === 'survival'
            ? 'WAVE 1'
            : '';
    this.roundBannerTimer = this.roundBannerText ? 1.35 : 0;

    this.hitstopTimer = 0;
    this.playerSkill1BufferTimer = 0;
    this.playerSkill2BufferTimer = 0;
    this.dummySkill1BufferTimer = 0;
    this.dummySkill2BufferTimer = 0;
    this.slowMoTimer = 0;
    this.slowMoDuration = 0;
    this.timeScale = 1;
    this.impactFlashFrames = 0;
    this.impactEpicenterX = ARENA.WIDTH * 0.5;
    this.impactEpicenterY = ARENA.FLOOR_Y - 56;
    this.impactFlashTimestamps.length = 0;
    this.groundScorchCooldown = 0;
    this.floorDustCooldown = 0;
    this.screenRippleCooldown = 0;
    this.impactFlashMode = 'bw';
    this.ultDarkenAlpha = 0;
    this.awakeningCutsceneTimer = 0;
    this.awakeningCutsceneElapsed = 0;
    this.awakeningCutsceneStage = 0;
    this.awakeningCutsceneSlot = null;
    this.awakeningCutsceneFighterId = null;
    this.cutsceneCamZoom = 1.45;
    this.cutsceneCamOffsetX = 0;
    this.cutsceneCamOffsetY = 0;
    this.cutsceneBeatsTriggered = 0;
    this.viewportCrackTimer = 0;
    this.lockoutGrab.active = false;
    this.lockoutGrab.timer = 0;
    this.lockoutGrab.lockedRowsCount = 0;
    this.lockoutGrab.lockedStampDone = false;
    this.lockoutGrab.kickDone = false;
    this.adminKernelPanic.active = false;
    this.adminKernelPanic.timer = 0;
    this.adminKernelPanic.errorFlashTimer = 0;
    this.adminKernelPanic.errorFlashDone = false;
    this.adminKernelPanic.beamFired = false;
    this.adminKernelPanic.beamLife = 0;
    this.americanSuplexGrab.active = false;
    this.americanSuplexGrab.timer = 0;
    this.americanSuplexGrab.slammed = false;
    this.strengthXRay.active = false;
    this.strengthXRay.kind = 'none';
    this.strengthXRay.progress = 0;
    this.strengthXRay.life = 0;
    this.strengthKneeGrab.active = false;
    this.strengthKneeGrab.timer = 0;
    this.strengthKneeGrab.kneeHitDone = false;
    this.strengthKneeGrab.launchDone = false;
    this.strengthBulldozer.active = false;
    this.strengthBulldozer.timer = 0;
    this.strengthBulldozer.latched = false;
    this.strengthBulldozer.uppercutDone = false;
    this.strengthRagdoll.active = false;
    this.strengthRagdoll.timer = 0;
    this.strengthRagdoll.slamsDone = 0;
    this.strengthRagdoll.hurlDone = false;
    this.strengthDevastation.active = false;
    this.strengthDevastation.timer = 0;
    this.strengthDevastation.kickHitDone = false;
    this.strengthDevastation.airTearSpawned = false;
    this.strengthDevastation.impactFramesFired = 0;
    this.strengthDevastation.skullHitDone = false;
    this.realManZFeed.active = false;
    this.realManZFeed.fullscreenActive = false;
    this.realManZFeed.phase = 'feed_scroll';
    this.realManZFeed.phaseTimer = 0;
    this.realManZFeed.timer = 0;
    this.realManZFeed.slowMoActive = false;
    this.realManZFeed.laserLockActive = false;
    this.realManZFeed.laserLockTimer = 0;
    this.realManZFeed.laserSweepProgress = 0;
    this.realManZFeed.backlashWaveProgress = 0;
    this.realManZFeed.shotFired = false;
    this.realManZFeed.debuffApplied = false;
    this.realManZFeed.heartbeatCount = 0;
    this.realManCameraFlash.active = false;
    this.realManCameraFlash.timer = 0;
    this.realManLambo.active = false;
    this.realManLambo.doorOpen = 0;
    this.cameraX = ARENA.WIDTH * 0.5;
    this.shakeTrauma = 0;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
    this.chromaKick = 0;
    this.cameraZoomKick = 0;
    this.cameraLookAheadX = 0;

    // Clear all active VFX, combat entities, blood stains & persistent destruction decals
    for (const a of this.slashArcs) a.active = false;
    for (const m of this.smears) m.active = false;
    for (const kc of this.kineticCones) kc.active = false;
    for (const pr of this.projectiles) pr.active = false;
    for (const vb of this.virabots) vb.active = false;
    for (const sp of this.adminSpikes) sp.active = false;
    for (const tg of this.adminTags) tg.active = false;
    for (const gz of this.adminGravityZones) gz.active = false;
    for (const ct of this.adminCursorTethers) ct.active = false;
    for (const pc of this.adminPopupCrushes) pc.active = false;
    for (const lt of this.adminLaserTriangles) lt.active = false;
    for (const tp of this.adminTerminalPortals) tp.active = false;
    for (const sh of this.americanShields) {
      sh.active = false;
      sh.trail.length = 0;
    }
    for (const cs of this.americanCasings) cs.active = false;
    for (const cr of this.americanSuplexCraters) cr.active = false;
    for (const jt of this.americanJets) jt.active = false;
    for (const bp of this.americanBombPlumes) bp.active = false;
    for (const nk of this.americanNukes) nk.active = false;
    for (const fw of this.americanFireworks) fw.active = false;
    for (const at of this.strengthAirTears) at.active = false;
    for (const gd of this.realManGlassesDiscs) gd.active = false;
    for (const fn of this.realManFans) fn.active = false;
    for (const gc of this.realManGlareCones) gc.active = false;
    for (const hg of this.horseGasClouds) hg.active = false;
    for (const hm of this.horseMudProjectiles) hm.active = false;
    for (const hw of this.horseWhipArcs) hw.active = false;
    for (const hn of this.horseNeighWaves) hn.active = false;
    for (const hs of this.horseSplatDecals) {
      hs.active = false;
      hs.fadeOutTimer = -1;
    }
    for (const vr of this.voidRifts) vr.active = false;
    for (const fb of this.fallingBlades) fb.active = false;
    for (const vx of this.vortexes) vx.active = false;
    for (const bm of this.beams) bm.active = false;
    for (const s of this.sparks) s.active = false;
    for (const b of this.bloodDroplets) b.active = false;
    for (const bm of this.bloodMist) bm.active = false;
    for (const st of this.bloodStains) st.active = false;
    for (const r of this.rockDebris) r.active = false;
    for (const sc of this.stoneCracks) {
      sc.active = false;
      sc.fadeOutTimer = -1;
    }
    for (const ms of this.moltenScars) {
      ms.active = false;
      ms.fadeOutTimer = -1;
    }
    for (const cb of this.crackleBolts) cb.active = false;
    for (const w of this.shockwaves) w.active = false;
    for (const sr of this.screenRipples) sr.active = false;
    for (const gs of this.groundScorches) gs.active = false;
    for (const ic of this.impactCores) ic.active = false;
    for (const sw of this.inkSmokeWisps) sw.active = false;
    for (const fd of this.floorDustPuffs) fd.active = false;
    for (const i of this.afterimages) i.active = false;
    for (const n of this.floatingNumbers) n.active = false;

    this.playerPose = computeSkeletonPose(this.player, this.worldTime);
    this.dummyPose = computeSkeletonPose(this.dummy, this.worldTime);
    this.prevPlayerPose = this.clonePose(this.playerPose);
    this.prevDummyPose = this.clonePose(this.dummyPose);
  }

  public drainSounds(): SoundEvent[] {
    if (this.soundQueue.length === 0) return [];
    const out = this.soundQueue.slice();
    this.soundQueue.length = 0;
    return out;
  }

  public getActiveParticleCount(): number {
    let count = 0;
    for (let i = 0; i < this.sparks.length; i++) if (this.sparks[i].active) count++;
    for (let i = 0; i < this.bloodDroplets.length; i++) if (this.bloodDroplets[i].active) count++;
    for (let i = 0; i < this.bloodMist.length; i++) if (this.bloodMist[i].active) count++;
    for (let i = 0; i < this.rockDebris.length; i++) if (this.rockDebris[i].active) count++;
    for (let i = 0; i < this.crackleBolts.length; i++) if (this.crackleBolts[i].active) count++;
    return count;
  }

  public getActiveDecalCount(): number {
    let count = 0;
    for (let i = 0; i < this.bloodStains.length; i++) {
      if (this.bloodStains[i].active && this.bloodStains[i].life > COMBAT_TUNING.DECAL_FADE_DURATION) {
        count++;
      }
    }
    for (let i = 0; i < this.stoneCracks.length; i++) {
      if (this.stoneCracks[i].active && this.stoneCracks[i].fadeOutTimer < 0) count++;
    }
    for (let i = 0; i < this.moltenScars.length; i++) {
      if (this.moltenScars[i].active && this.moltenScars[i].fadeOutTimer < 0) count++;
    }
    for (let i = 0; i < this.horseSplatDecals.length; i++) {
      if (this.horseSplatDecals[i].active && this.horseSplatDecals[i].fadeOutTimer < 0) count++;
    }
    return count;
  }

  private enforceParticleBudget(): void {
    while (this.getActiveParticleCount() >= COMBAT_TUNING.MAX_ACTIVE_PARTICLES) {
      let oldestSeq = Infinity;
      let oldestPool: 'spark' | 'blood' | 'mist' | 'rock' | 'bolt' | null = null;
      let oldestIdx = -1;

      for (let i = 0; i < this.sparks.length; i++) {
        const p = this.sparks[i];
        if (p.active && p.spawnSeq < oldestSeq) {
          oldestSeq = p.spawnSeq;
          oldestPool = 'spark';
          oldestIdx = i;
        }
      }
      for (let i = 0; i < this.bloodDroplets.length; i++) {
        const p = this.bloodDroplets[i];
        if (p.active && p.spawnSeq < oldestSeq) {
          oldestSeq = p.spawnSeq;
          oldestPool = 'blood';
          oldestIdx = i;
        }
      }
      for (let i = 0; i < this.bloodMist.length; i++) {
        const p = this.bloodMist[i];
        if (p.active && p.spawnSeq < oldestSeq) {
          oldestSeq = p.spawnSeq;
          oldestPool = 'mist';
          oldestIdx = i;
        }
      }
      for (let i = 0; i < this.rockDebris.length; i++) {
        const p = this.rockDebris[i];
        if (p.active && p.spawnSeq < oldestSeq) {
          oldestSeq = p.spawnSeq;
          oldestPool = 'rock';
          oldestIdx = i;
        }
      }
      for (let i = 0; i < this.crackleBolts.length; i++) {
        const p = this.crackleBolts[i];
        if (p.active && p.spawnSeq < oldestSeq) {
          oldestSeq = p.spawnSeq;
          oldestPool = 'bolt';
          oldestIdx = i;
        }
      }

      if (oldestPool === 'spark') this.sparks[oldestIdx].active = false;
      else if (oldestPool === 'blood') this.bloodDroplets[oldestIdx].active = false;
      else if (oldestPool === 'mist') this.bloodMist[oldestIdx].active = false;
      else if (oldestPool === 'rock') this.rockDebris[oldestIdx].active = false;
      else if (oldestPool === 'bolt') this.crackleBolts[oldestIdx].active = false;
      else break;
    }
  }

  private enforceDecalBudget(): void {
    while (this.getActiveDecalCount() > COMBAT_TUNING.MAX_PERSISTENT_DECALS) {
      let oldestSeq = Infinity;
      let oldestType: 'blood' | 'crack' | 'scar' | 'splat' | null = null;
      let oldestIdx = -1;

      for (let i = 0; i < this.bloodStains.length; i++) {
        const d = this.bloodStains[i];
        if (d.active && d.life > COMBAT_TUNING.DECAL_FADE_DURATION && d.spawnSeq < oldestSeq) {
          oldestSeq = d.spawnSeq;
          oldestType = 'blood';
          oldestIdx = i;
        }
      }
      for (let i = 0; i < this.stoneCracks.length; i++) {
        const d = this.stoneCracks[i];
        if (d.active && d.fadeOutTimer < 0 && d.spawnSeq < oldestSeq) {
          oldestSeq = d.spawnSeq;
          oldestType = 'crack';
          oldestIdx = i;
        }
      }
      for (let i = 0; i < this.moltenScars.length; i++) {
        const d = this.moltenScars[i];
        if (d.active && d.fadeOutTimer < 0 && d.spawnSeq < oldestSeq) {
          oldestSeq = d.spawnSeq;
          oldestType = 'scar';
          oldestIdx = i;
        }
      }
      for (let i = 0; i < this.horseSplatDecals.length; i++) {
        const d = this.horseSplatDecals[i];
        if (d.active && d.fadeOutTimer < 0 && d.spawnSeq < oldestSeq) {
          oldestSeq = d.spawnSeq;
          oldestType = 'splat';
          oldestIdx = i;
        }
      }

      if (oldestType === 'blood') {
        this.bloodStains[oldestIdx].life = Math.min(
          this.bloodStains[oldestIdx].life,
          COMBAT_TUNING.DECAL_FADE_DURATION
        );
      } else if (oldestType === 'crack') {
        this.stoneCracks[oldestIdx].fadeOutTimer = COMBAT_TUNING.DECAL_FADE_DURATION;
      } else if (oldestType === 'scar') {
        this.moltenScars[oldestIdx].fadeOutTimer = COMBAT_TUNING.DECAL_FADE_DURATION;
      } else if (oldestType === 'splat') {
        this.horseSplatDecals[oldestIdx].fadeOutTimer = COMBAT_TUNING.DECAL_FADE_DURATION;
      } else {
        break;
      }
    }
  }

  private grantEnergy(fighter: FighterState, rawAmount: number): void {
    if (rawAmount <= 0) return;
    // Strictly prevent any energy gain during Awakening Cutscene or active 10s Awakening Mode
    if (
      fighter.awakeningTimer > 0 ||
      fighter.action === 'awaken' ||
      fighter.action === 'ultimate' ||
      this.awakeningCutsceneTimer > 0
    ) {
      return;
    }
    fighter.energy = Math.min(fighter.maxEnergy, fighter.energy + rawAmount);
  }

  public getHudSnapshot(): HudSnapshot {
    const pAwakened = this.player.awakeningTimer > 0;
    const pSkill1CdMax = pAwakened
      ? this.fighterId === 'strength'
        ? COMBAT_TUNING.STRENGTH_RAGDOLL_COOLDOWN
        : this.fighterId === 'realman'
          ? this.player.skill1Cooldown > COMBAT_TUNING.REALMAN_ULT_S1_COOLDOWN || this.player.realManFreshHair
            ? COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN
            : COMBAT_TUNING.REALMAN_ULT_S1_COOLDOWN
          : this.fighterId === 'horse'
            ? COMBAT_TUNING.HORSE_ULT_S1_COOLDOWN
            : COMBAT_TUNING.AWAKENED_SKILL1_COOLDOWN
      : this.fighterId === 'void'
        ? COMBAT_TUNING.VOID_SKILL1_COOLDOWN
        : this.fighterId === 'tdl'
          ? COMBAT_TUNING.TDL_SKILL1_COOLDOWN
          : this.fighterId === 'admin'
            ? COMBAT_TUNING.ADMIN_SKILL1_COOLDOWN
            : this.fighterId === 'american'
              ? COMBAT_TUNING.AMERICAN_SUPLEX_COOLDOWN
              : this.fighterId === 'strength'
                ? COMBAT_TUNING.STRENGTH_KNEE_COOLDOWN
                : this.fighterId === 'realman'
                  ? this.player.skill1Cooldown > COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN
                    ? COMBAT_TUNING.REALMAN_CHAIN_COOLDOWN
                    : this.player.skill1Cooldown > COMBAT_TUNING.REALMAN_BASE_S1_COOLDOWN || this.player.realManFreshHair
                      ? COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN
                      : COMBAT_TUNING.REALMAN_BASE_S1_COOLDOWN
                  : this.fighterId === 'horse'
                    ? this.player.skill1Cooldown > COMBAT_TUNING.HORSE_BASE_S1_COOLDOWN
                      ? COMBAT_TUNING.HORSE_CHAIN_COOLDOWN
                      : COMBAT_TUNING.HORSE_BASE_S1_COOLDOWN
                    : COMBAT_TUNING.SKILL1_COOLDOWN;
    const pSkill2CdMax = pAwakened
      ? this.fighterId === 'strength'
        ? COMBAT_TUNING.STRENGTH_APEX_COOLDOWN
        : this.fighterId === 'realman'
          ? this.player.skill2Cooldown > COMBAT_TUNING.REALMAN_ULT_S2_COOLDOWN || this.player.realManFreshHair
            ? COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN
            : COMBAT_TUNING.REALMAN_ULT_S2_COOLDOWN
          : this.fighterId === 'horse'
            ? COMBAT_TUNING.HORSE_ULT_S2_COOLDOWN
            : COMBAT_TUNING.AWAKENED_SKILL2_COOLDOWN
      : this.fighterId === 'void'
        ? COMBAT_TUNING.VOID_SKILL2_COOLDOWN
        : this.fighterId === 'tdl'
          ? COMBAT_TUNING.TDL_SKILL2_COOLDOWN
          : this.fighterId === 'admin'
            ? COMBAT_TUNING.ADMIN_SKILL2_COOLDOWN
            : this.fighterId === 'american'
              ? COMBAT_TUNING.AMERICAN_SHIELD_COOLDOWN
              : this.fighterId === 'strength'
                ? COMBAT_TUNING.STRENGTH_DOZER_COOLDOWN
                : this.fighterId === 'realman'
                  ? this.player.skill2Cooldown > COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN
                    ? COMBAT_TUNING.REALMAN_CHAIN_COOLDOWN
                    : this.player.skill2Cooldown > COMBAT_TUNING.REALMAN_BASE_S2_COOLDOWN || this.player.realManFreshHair
                      ? COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN
                      : COMBAT_TUNING.REALMAN_BASE_S2_COOLDOWN
                  : this.fighterId === 'horse'
                    ? this.player.skill2Cooldown > COMBAT_TUNING.HORSE_BASE_S2_COOLDOWN
                      ? COMBAT_TUNING.HORSE_CHAIN_COOLDOWN
                      : COMBAT_TUNING.HORSE_BASE_S2_COOLDOWN
                    : COMBAT_TUNING.SKILL2_COOLDOWN;

    return {
      phase: this.phase,
      stageId: this.stageId,
      gameMode: this.gameMode,
      pvpRole: this.pvpRole,
      botDifficulty: this.botDifficulty,
      botFighterChoice: this.botFighterChoice,
      fighterId: this.fighterId,
      opponentFighterId: this.opponentFighterId,
      opponentIsDummy: this.dummy.isDummy,
      playerHp: Math.round(this.player.hp),
      playerMaxHp: this.player.maxHp,
      playerGhostHp: Math.round(this.player.ghostHp),
      playerEnergy: Math.round(this.player.energy),
      playerMaxEnergy: this.player.maxEnergy,
      playerBlocking: this.player.action === 'block',
      playerGuardStamina: Math.round(this.player.guardStamina),
      playerMaxGuardStamina: this.player.maxGuardStamina,
      playerGuardCooldown: Number(this.player.guardCooldown.toFixed(1)),
      playerGuardBroken: this.player.guardBrokenTimer > 0,
      dummyHp: Math.round(this.dummy.hp),
      dummyMaxHp: this.dummy.maxHp,
      dummyGhostHp: Math.round(this.dummy.ghostHp),
      opponentEnergy: Math.round(this.dummy.energy),
      opponentMaxEnergy: this.dummy.maxEnergy,
      opponentUltimateReady:
        !this.dummy.isDummy &&
        this.dummy.energy >= this.dummy.maxEnergy &&
        this.dummy.awakeningTimer <= 0 &&
        this.awakeningCutsceneTimer <= 0,
      opponentGuardStamina: Math.round(this.dummy.guardStamina),
      opponentMaxGuardStamina: this.dummy.maxGuardStamina,
      opponentGuardCooldown: Number(this.dummy.guardCooldown.toFixed(1)),
      opponentGuardBroken: this.dummy.guardBrokenTimer > 0,
      dummyMode: this.dummyMode,
      dummyHealing: this.dummy.isHealing,
      comboCount: this.comboCount,
      comboDamage: Math.round(this.comboDamage),
      comboPulse: this.comboPulse,
      botComboCount: this.botComboCount,
      botComboDamage: Math.round(this.botComboDamage),
      dashCooldown: Number((this.gameMode === 'pvp' && this.pvpRole === 'guest' ? this.dummy : this.player).dashCooldown.toFixed(2)),
      dashMaxCooldown: COMBAT_TUNING.DASH_COOLDOWN,
      skill1Cooldown: Number((this.gameMode === 'pvp' && this.pvpRole === 'guest' ? this.dummy : this.player).skill1Cooldown.toFixed(2)),
      skill1MaxCooldown: pSkill1CdMax,
      skill2Cooldown: Number((this.gameMode === 'pvp' && this.pvpRole === 'guest' ? this.dummy : this.player).skill2Cooldown.toFixed(2)),
      skill2MaxCooldown: pSkill2CdMax,
      ultimateReady:
        (this.gameMode === 'pvp' && this.pvpRole === 'guest' ? this.dummy : this.player).energy >=
          (this.gameMode === 'pvp' && this.pvpRole === 'guest' ? this.dummy : this.player).maxEnergy &&
        (this.gameMode === 'pvp' && this.pvpRole === 'guest' ? this.dummy : this.player).awakeningTimer <= 0 &&
        this.awakeningCutsceneTimer <= 0,
      ultimateActive:
        (this.gameMode === 'pvp' && this.pvpRole === 'guest' ? this.dummy : this.player).awakeningTimer > 0 ||
        (this.gameMode === 'pvp' && this.pvpRole === 'guest' ? this.dummy : this.player).action === 'awaken',
      playerAwakeningTimer: Number(this.player.awakeningTimer.toFixed(1)),
      opponentAwakeningTimer: Number(this.dummy.awakeningTimer.toFixed(1)),
      awakeningMaxDuration: COMBAT_TUNING.AWAKENING_DURATION,
      awakeningCutsceneActive: this.awakeningCutsceneTimer > 0,
      awakeningCutsceneStage: this.awakeningCutsceneStage,
      awakeningCutsceneFighterId: this.awakeningCutsceneFighterId,
      winner: this.winner,
      koBannerActive: this.koSlowMoTimer > 0,
      playerMaxCombo: this.playerMaxCombo,
      botMaxCombo: this.botMaxCombo,
      playerParries: this.playerParries,
      botParries: this.botParries,
      bestOfRounds: this.bestOfRounds,
      currentRound: this.currentRound,
      playerRoundWins: this.playerRoundWins,
      opponentRoundWins: this.opponentRoundWins,
      roundBannerText: this.roundBannerText,
      arcadeStage: this.arcadeStage,
      arcadeTotalStages: this.arcadeTotalStages,
      survivalWave: this.survivalWave,
      playerTotalDamage: Math.round(this.playerTotalDamage),
      playerGuardBreaks: this.playerGuardBreaks,
      matchElapsedSec: Math.round(this.matchElapsedSec),
      matchRank: this.computeMatchRank(),
      playerLockoutReady:
        this.fighterId === 'admin' &&
        pAwakened &&
        this.player.adminBlocks >= 4 &&
        this.player.skill1Cooldown <= 0,
      playerLockoutWindowTimer: Number(this.player.lockoutWindowTimer.toFixed(2)),
      playerSkillLockoutTimer: Number(this.player.skillLockoutTimer.toFixed(1)),
      opponentSkillLockoutTimer: Number(this.dummy.skillLockoutTimer.toFixed(1)),
      lockoutGrabActive: this.lockoutGrab.active,
      playerAdminBlocks: this.player.adminBlocks,
      playerAdminM1Charge: this.player.adminM1Charge,
      playerAdminSaveStateTimer: Number(this.player.adminSaveStateTimer.toFixed(1)),
      opponentAdminBlocks: this.dummy.adminBlocks,
      opponentAdminM1Charge: this.dummy.adminM1Charge,
      playerFreshHair: this.player.realManFreshHair,
      playerCombing: this.player.action === 'subskill',
      playerChainOpener: this.player.realManChainOpener,
      playerChainTimer: Number(this.player.realManChainTimer.toFixed(1)),
      playerAuraWalkDebuffTimer: Number(this.player.auraWalkDebuffTimer.toFixed(1)),
      playerCancelledZDebuffTimer: Number(this.player.cancelledZDebuffTimer.toFixed(1)),
      playerFlashStunTimer: Number(this.player.flashGlareStunTimer.toFixed(1)),
      opponentFreshHair: this.dummy.realManFreshHair,
      opponentCombing: this.dummy.action === 'subskill',
      opponentAuraWalkDebuffTimer: Number(this.dummy.auraWalkDebuffTimer.toFixed(1)),
      opponentCancelledZDebuffTimer: Number(this.dummy.cancelledZDebuffTimer.toFixed(1)),
      opponentFlashStunTimer: Number(this.dummy.flashGlareStunTimer.toFixed(1)),
      realManZCutsceneFullscreen: this.realManZFeed.active && this.realManZFeed.fullscreenActive,
      playerHorseChainWindow: this.player.horseChainWindow,
      playerHorseChainTimer: Number(this.player.horseChainTimer.toFixed(1)),
      playerGaggingTimer: Number(this.player.gaggingStunTimer.toFixed(1)),
      playerMudSlowTimer: Number(this.player.mudSlowTimer.toFixed(1)),
      playerHorseDevolutionTimer: Number(this.player.horseDevolutionTimer.toFixed(1)),
      playerHorseRamCooldown: Number(this.player.horseRamCooldown.toFixed(1)),
      opponentGaggingTimer: Number(this.dummy.gaggingStunTimer.toFixed(1)),
      opponentMudSlowTimer: Number(this.dummy.mudSlowTimer.toFixed(1)),
      opponentHorseDevolutionTimer: Number(this.dummy.horseDevolutionTimer.toFixed(1)),
      trainingNoCooldown: this.trainingNoCooldown,
      trainingInfiniteAwakening: this.trainingInfiniteAwakening,
      trainingP1GodMode: this.trainingP1GodMode,
      trainingDummyGodMode: this.trainingDummyGodMode,
      trainingDummyFighterId: this.trainingDummyFighterId,
      trainingDummyBehavior: this.trainingDummyBehavior,
      trainingForcedSkillId: this.trainingForcedSkillId,
      trainingAutoLoop: this.trainingAutoLoop,
      trainingAutoLoopCountdown: Number(Math.max(0, this.trainingAutoLoopTimer).toFixed(1)),
      trainingGameSpeed: this.trainingGameSpeed,
      trainingShowHitboxes: this.trainingShowHitboxes,
    };
  }

  public step(rawDt: number, rawLocalInput: InputState): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    this.lastRawDt = dt;
    if (this.phase === 'paused') return;
    const isOnlineGuest = this.gameMode === 'pvp' && this.pvpRole === 'guest' && this.phase === 'playing';
    if (this.gameMode === 'pvp' && this.phase === 'playing') {
      if (this.pvpRole === 'guest') {
        this.remoteHostIdleTimer += dt;
        if (this.remoteHostIdleTimer > 0.25) {
          this.remoteHostInput.moveX = 0;
          this.remoteHostInput.blockHeld = false;
        }
      } else if (this.pvpRole === 'host') {
        this.remoteGuestIdleTimer += dt;
        if (this.remoteGuestIdleTimer > 0.25) {
          this.remoteGuestInput.moveX = 0;
          this.remoteGuestInput.blockHeld = false;
        }
      }
    }
    const playerInput: InputState = isOnlineGuest ? { ...this.remoteHostInput } : rawLocalInput;
    if (isOnlineGuest) {
      this.guestLocalActionGraceTimer = Math.max(0, this.guestLocalActionGraceTimer - dt);
      if (
        rawLocalInput.attackJustPressed ||
        rawLocalInput.dashJustPressed ||
        rawLocalInput.skill1JustPressed ||
        rawLocalInput.skill2JustPressed ||
        rawLocalInput.subSkillJustPressed ||
        rawLocalInput.ultimateJustPressed ||
        rawLocalInput.jumpJustPressed
      ) {
        this.guestLocalActionGraceTimer = 0.30;
      }
      this.remoteHostInput.jumpJustPressed = false;
      this.remoteHostInput.blockJustPressed = false;
      this.remoteHostInput.attackJustPressed = false;
      this.remoteHostInput.dashJustPressed = false;
      this.remoteHostInput.skill1JustPressed = false;
      this.remoteHostInput.skill2JustPressed = false;
      this.remoteHostInput.subSkillJustPressed = false;
      this.remoteHostInput.ultimateJustPressed = false;
    }

    this.updateCameraShake(dt);
    this.updateImpactFlash();

    // Character Select background: live ambient dojo idle animation & scarf breeze
    if (this.phase === 'select') {
      this.worldTime += dt;
      this.player.action = 'idle';
      this.dummy.action = 'idle';
      this.playerPose = computeSkeletonPose(this.player, this.worldTime);
      this.dummyPose = computeSkeletonPose(this.dummy, this.worldTime);
      stepScarfVerlet(
        this.player.scarf,
        this.playerPose.neck.x,
        this.playerPose.neck.y,
        this.player.facing,
        this.worldTime,
        dt
      );
      if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
        stepScarfVerlet(
          this.dummy.scarf,
          this.dummyPose.neck.x,
          this.dummyPose.neck.y,
          this.dummy.facing,
          this.worldTime,
          dt
        );
      }
      this.cameraX = approach(
        this.cameraX,
        ARENA.WIDTH * 0.5 + Math.sin(this.worldTime * 0.45) * 18,
        dt * 120
      );
      this.cameraY = approach(this.cameraY, ARENA.FLOOR_Y - 128, dt * 120);
      this.cameraZoom = approach(this.cameraZoom, 1.03, dt * 1.5);
      return;
    }

    // Post-KO overlay: gentle ambient scarf & dust while frozen on final victory pose
    if (this.phase === 'ko') {
      this.worldTime += dt * 0.25;
      this.updateVfx(dt * 0.25, dt * 0.25);
      this.playerPose = computeSkeletonPose(this.player, this.worldTime);
      this.dummyPose = computeSkeletonPose(this.dummy, this.worldTime);
      stepScarfVerlet(
        this.player.scarf,
        this.playerPose.neck.x,
        this.playerPose.neck.y,
        this.player.facing,
        this.worldTime,
        dt
      );
      if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
        stepScarfVerlet(
          this.dummy.scarf,
          this.dummyPose.neck.x,
          this.dummyPose.neck.y,
          this.dummy.facing,
          this.worldTime,
          dt
        );
      }
      this.updateCamera(dt);
      return;
    }

    // 0.5 Unskippable Multi-Stage Cinematic Awakening Cutscene Director (4.5s Crimson/Azure/Void, 5.0s TDL)!
    if (this.awakeningCutsceneTimer > 0) {
      this.awakeningCutsceneTimer = Math.max(0, this.awakeningCutsceneTimer - dt);
      const elapsed = Math.min(
        this.awakeningCutsceneDuration,
        this.awakeningCutsceneDuration - this.awakeningCutsceneTimer
      );
      this.awakeningCutsceneElapsed = elapsed;
      const actor = this.awakeningCutsceneSlot === 'opponent' ? this.dummy : this.player;
      const act1End =
        actor.fighterId === 'tdl'
          ? COMBAT_TUNING.TDL_AWAKENING_ACT1_END
          : actor.fighterId === 'admin'
            ? COMBAT_TUNING.ADMIN_AWAKENING_ACT1_END
            : actor.fighterId === 'american'
              ? COMBAT_TUNING.AMERICAN_AWAKENING_ACT2_END
              : actor.fighterId === 'strength'
                ? COMBAT_TUNING.STRENGTH_AWAKENING_ACT1_END
                : actor.fighterId === 'realman'
                  ? COMBAT_TUNING.REALMAN_AWAKENING_ACT1_END
                  : actor.fighterId === 'horse'
                    ? COMBAT_TUNING.HORSE_AWAKENING_ACT1_END
                    : actor.fighterId === 'physicist'
                      ? 4.5
                      : COMBAT_TUNING.AWAKENING_ACT1_END;
      const act2End =
        actor.fighterId === 'tdl'
          ? COMBAT_TUNING.TDL_AWAKENING_ACT2_END
          : actor.fighterId === 'admin'
            ? COMBAT_TUNING.ADMIN_AWAKENING_ACT2_END
            : actor.fighterId === 'american'
              ? COMBAT_TUNING.AMERICAN_AWAKENING_ACT4_END
              : actor.fighterId === 'strength'
                ? COMBAT_TUNING.STRENGTH_AWAKENING_ACT2_END
                : actor.fighterId === 'realman'
                  ? COMBAT_TUNING.REALMAN_AWAKENING_ACT2_END
                  : actor.fighterId === 'horse'
                    ? COMBAT_TUNING.HORSE_AWAKENING_ACT2_END
                    : actor.fighterId === 'physicist'
                      ? 10.5
                      : COMBAT_TUNING.AWAKENING_ACT2_END;
      const stage: 1 | 2 | 3 = elapsed < act1End ? 1 : elapsed < act2End ? 2 : 3;
      this.awakeningCutsceneStage = stage;

      this.worldTime += dt * 0.55;
      if (actor.fighterId === 'physicist') {
        const opp = actor.slot === 'player' ? this.dummy : this.player;
        this.updatePhysicistAwakeningCutscene(actor, opp, dt, elapsed);
      }
      const prof = getFighterProfile(actor.fighterId);
      actor.actionTime = elapsed;
      this.ultCenterX = actor.x;
      this.ultCenterY = actor.y - 58;

      if (actor.fighterId === 'horse') {
        // "THE REAL HORSE STANDS UP" — Full 15.0s Unskippable 3-Act Cinematic Awakening Cutscene!
        actor.horseGlintTimer = Math.max(0, actor.horseGlintTimer - dt);
        if (elapsed < COMBAT_TUNING.HORSE_AWAKENING_ACT1_END) {
          actor.horseSunglassesOn = false;
          this.cutsceneCamZoom = 1.32 + clamp(elapsed / 5.0, 0, 1) * 0.24;
          this.cutsceneCamOffsetX = actor.facing * 8;
          this.cutsceneCamOffsetY = -12 - clamp(elapsed / 5.0, 0, 1) * 14;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.76, dt * 3.0);

          if ((this.cutsceneBeatsTriggered & 1) === 0 && elapsed >= 0.65) {
            this.cutsceneBeatsTriggered |= 1;
            this.soundQueue.push({ type: 'hoof_slam' });
            this.addShake(0.45, 0, 1);
            this.spawnShockwave(actor.x, ARENA.FLOOR_Y - 4, 240, '#f59e0b', 6, 0.42, 0.34, true);
            this.spawnSparkBurst(actor.x, ARENA.FLOOR_Y - 6, 12, '#f59e0b', 280, -Math.PI * 0.5, Math.PI * 0.9);
          }
          if ((this.cutsceneBeatsTriggered & 2) === 0 && elapsed >= 2.2) {
            this.cutsceneBeatsTriggered |= 2;
            this.soundQueue.push({ type: 'heavy_thud' });
            this.addShake(0.52, 0, -1);
            this.spawnShockwave(actor.x, ARENA.FLOOR_Y - 4, 310, '#dc2626', 6.5, 0.44, 0.36, true);
            this.spawnFloatingNumber(actor.x, actor.y - 118, 'THE REAL HORSE STANDS UP', '#facc15', 1.28, true);
          }
          if ((this.cutsceneBeatsTriggered & 4) === 0 && elapsed >= 3.45) {
            this.cutsceneBeatsTriggered |= 4;
            this.soundQueue.push({ type: 'neck_crack' });
            this.addShake(0.36, actor.facing, 0);
            this.spawnShockwave(actor.x, actor.y - 88, 125, '#fde047', 4.2, 0.28, 1, false);
          }
          if (this.rand() < dt * 10) {
            this.spawnSpark(
              actor.x + (this.rand() - 0.5) * 140,
              ARENA.FLOOR_Y - 4,
              (this.rand() - 0.5) * 90,
              -80 - this.rand() * 110,
              2.6,
              this.rand() < 0.5 ? '#f59e0b' : '#dc2626',
              0.44,
              0.94,
              -20,
              1.4
            );
          }
        } else if (elapsed < COMBAT_TUNING.HORSE_AWAKENING_ACT2_END) {
          actor.horseSunglassesOn = elapsed >= 7.35;
          this.cutsceneCamZoom = 1.72;
          this.cutsceneCamOffsetX = actor.facing * 12;
          this.cutsceneCamOffsetY = -28;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.88, dt * 3.0);

          if ((this.cutsceneBeatsTriggered & 8) === 0 && elapsed >= 5.65) {
            this.cutsceneBeatsTriggered |= 8;
            this.soundQueue.push({ type: 'swing_light' });
          }
          if ((this.cutsceneBeatsTriggered & 16) === 0 && elapsed >= 7.35) {
            this.cutsceneBeatsTriggered |= 16;
            this.soundQueue.push({ type: 'key_click' });
          }
          if ((this.cutsceneBeatsTriggered & 32) === 0 && elapsed >= 8.2) {
            this.cutsceneBeatsTriggered |= 32;
            actor.horseGlintTimer = 1.6;
            this.soundQueue.push({ type: 'sunglasses_ting' });
            this.addShake(0.38, 0, 0);
            this.spawnShockwave(actor.x + actor.facing * 10, actor.y - 88, 165, '#fef08a', 4.8, 0.36, 1, true);
            this.spawnSparkBurst(actor.x + actor.facing * 10, actor.y - 88, 16, '#ffffff', 420, 0, Math.PI * 2);
            this.spawnFloatingNumber(actor.x + actor.facing * 20, actor.y - 116, 'TING!', '#fef08a', 1.5, true);
          }
        } else {
          actor.horseSunglassesOn = true;
          this.cutsceneCamZoom = elapsed < 11.4 ? 1.44 : 1.04;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -16;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.68, dt * 2.5);

          if ((this.cutsceneBeatsTriggered & 64) === 0 && elapsed >= 10.35) {
            this.cutsceneBeatsTriggered |= 64;
            this.triggerImpactFlash('apex_bw', 3);
            this.soundQueue.push({ type: 'horse_neigh' });
            this.soundQueue.push({ type: 'one_inch_boom' });
            this.addShake(1.0, 0, -1);
            this.spawnStoneCrack('floor', actor.x, ARENA.FLOOR_Y, 1.85, true, actor.facing);
            this.spawnRockDebris(actor.x, ARENA.FLOOR_Y - 6, 16, actor.facing, 620, true);
            this.spawnShockwave(actor.x, actor.y - 54, 520, '#dc2626', 9.5, 0.48, 0.68, true);
            this.spawnShockwave(actor.x, actor.y - 54, 390, '#f59e0b', 7, 0.38, 0.68, true);
            this.spawnShockwave(actor.x, actor.y - 54, 260, '#ffffff', 5.5, 0.3, 0.68, false);
            this.spawnSparkBurst(actor.x, actor.y - 54, 20, '#fbbf24', 560, 0, Math.PI * 2);
            this.spawnFloatingNumber(actor.x, actor.y - 124, 'APEX STALLION', '#f59e0b', 1.48, true);
          }
          if ((this.cutsceneBeatsTriggered & 128) === 0 && elapsed >= 12.6) {
            this.cutsceneBeatsTriggered |= 128;
            actor.horseGlintTimer = 1.2;
            this.soundQueue.push({ type: 'sunglasses_ting' });
            this.spawnShockwave(actor.x, ARENA.FLOOR_Y - 4, 240, '#f59e0b', 4.5, 0.32, 0.36, false);
          }
          if (this.rand() < dt * 14) {
            this.spawnSpark(
              actor.x + (this.rand() - 0.5) * 68,
              actor.y - 16 - this.rand() * 72,
              (this.rand() - 0.5) * 60,
              -120 - this.rand() * 140,
              2.6,
              this.rand() < 0.5 ? '#f59e0b' : '#ef4444',
              0.38,
              0.93,
              -35,
              1.4
            );
          }
        }
      } else if (actor.fighterId === 'realman') {
        // RED-CARPET PREMIERE -> UNBOTHERED GIGACHAD (Unrestricted 8.0s 3-Act Awakening Cutscene!)
        // Preserves actor.realManFreshHair state strictly unchanged across Awakening.
        if (elapsed < COMBAT_TUNING.REALMAN_AWAKENING_ACT1_END) {
          // Act I (0.0s–2.2s): Removes sunglasses & winks ("TING!") in cool spotlight close-up
          actor.realManSunglassesOff = elapsed >= 0.45;
          this.cutsceneCamZoom = 1.62;
          this.cutsceneCamOffsetX = actor.facing * 8;
          this.cutsceneCamOffsetY = -24;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.72, dt * 3.2);
          if ((this.cutsceneBeatsTriggered & 1) === 0 && elapsed >= 1.15) {
            this.cutsceneBeatsTriggered |= 1;
            this.soundQueue.push({ type: 'chad_glint' });
            this.spawnShockwave(actor.x + actor.facing * 8, actor.y - 84, 128, '#fef08a', 4.2, 0.28, 1, true);
            this.spawnSparkBurst(actor.x + actor.facing * 8, actor.y - 84, 12, '#ffffff', 360, 0, Math.PI * 2);
            this.spawnFloatingNumber(actor.x + actor.facing * 18, actor.y - 112, 'TING! ✨', '#fde047', 1.38, true);
          }
        } else if (elapsed < COMBAT_TUNING.REALMAN_AWAKENING_ACT2_END) {
          // Act II (2.2s–6.2s): Two large crowds of fans rush in from both left & right sides setting up tripods & rapid DSLR/phone flashes!
          actor.realManSunglassesOff = true;
          this.cutsceneCamZoom = 1.18;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -16;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.64, dt * 2.5);
          if ((this.cutsceneBeatsTriggered & 2) === 0 && elapsed >= 2.25) {
            this.cutsceneBeatsTriggered |= 2;
            this.spawnRealManRedCarpetCrowds(actor);
            this.soundQueue.push({ type: 'crowd_roar' });
            this.spawnFloatingNumber(actor.x, actor.y - 122, 'RED-CARPET PREMIERE!', '#facc15', 1.32, true);
          }
          // Rapid paparazzi camera flash bursts illuminating the arena like a Hollywood premiere
          const flashBeatIdx = Math.floor((elapsed - 2.6) / 0.48);
          const bit = 1 << (4 + clamp(flashBeatIdx, 0, 7));
          if (elapsed >= 2.6 && elapsed <= 5.9 && (this.cutsceneBeatsTriggered & bit) === 0) {
            this.cutsceneBeatsTriggered |= bit;
            this.soundQueue.push({ type: 'camera_shutter' });
            this.triggerRealManCameraFlash('red_carpet', 0.22, '📸 PREMIERE!');
            for (let i = 0; i < this.realManFans.length; i++) {
              const fn = this.realManFans[i];
              if (fn.active && (fn.role === 'red_carpet_l' || fn.role === 'red_carpet_r')) {
                if ((i + flashBeatIdx) % 2 === 0) {
                  fn.flashTimer = 0.24;
                }
              }
            }
          }
        } else {
          // Act III (6.2s–8.0s): Crowds disperse outward as Real Man snaps sunglasses back on & erupts into blazing golden-blazer GigaChad aura!
          actor.realManSunglassesOff = elapsed < 6.65;
          this.cutsceneCamZoom = elapsed < 7.1 ? 1.44 : 1.08;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -18;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.78, dt * 3.0);
          if ((this.cutsceneBeatsTriggered & 4) === 0 && elapsed >= 6.25) {
            this.cutsceneBeatsTriggered |= 4;
            for (const fn of this.realManFans) {
              if (fn.active && (fn.role === 'red_carpet_l' || fn.role === 'red_carpet_r')) {
                fn.vx = fn.role === 'red_carpet_l' ? -520 : 520;
                fn.facing = fn.role === 'red_carpet_l' ? -1 : 1;
              }
            }
          }
          if ((this.cutsceneBeatsTriggered & 8) === 0 && elapsed >= 6.68) {
            this.cutsceneBeatsTriggered |= 8;
            this.triggerImpactFlash('apex_bw', 3);
            this.soundQueue.push({ type: 'one_inch_boom' });
            this.soundQueue.push({ type: 'chad_glint' });
            this.addShake(0.92, 0, 0);
            this.spawnShockwave(actor.x, actor.y - 54, 480, '#facc15', 9, 0.44, 1, true);
            this.spawnShockwave(actor.x, actor.y - 54, 340, '#ffffff', 6, 0.34, 1, true);
            this.spawnSparkBurst(actor.x, actor.y - 54, 18, '#fde047', 520, 0, Math.PI * 2);
            this.spawnFloatingNumber(actor.x, actor.y - 118, 'UNBOTHERED GIGACHAD', '#facc15', 1.44, true);
          }
        }
        // Keep Red-Carpet fan crowds & camera flashes smoothly animated during the 8.0s cutscene!
        if (this.realManCameraFlash.active) {
          this.realManCameraFlash.timer = Math.max(0, this.realManCameraFlash.timer - dt);
          if (this.realManCameraFlash.timer <= 0) this.realManCameraFlash.active = false;
        }
        for (let i = 0; i < this.realManFans.length; i++) {
          const fn = this.realManFans[i];
          if (!fn.active) continue;
          fn.life -= dt;
          fn.flashTimer = Math.max(0, fn.flashTimer - dt);
          if (fn.role === 'red_carpet_l' || fn.role === 'red_carpet_r') {
            const idx = i % 6;
            const targetX =
              fn.role === 'red_carpet_l'
                ? clamp(actor.x - 105 - idx * 34, ARENA.LEFT_WALL + 28, ARENA.RIGHT_WALL - 28)
                : clamp(actor.x + 105 + idx * 34, ARENA.LEFT_WALL + 28, ARENA.RIGHT_WALL - 28);
            if (Math.abs(fn.vx) < 480) {
              const dx = targetX - fn.x;
              if (Math.abs(dx) > 10) {
                fn.vx = Math.sign(dx) * 380;
                fn.stridePhase += dt * 16;
              } else {
                fn.vx = approach(fn.vx, 0, 2600 * dt);
                fn.facing = actor.x >= fn.x ? 1 : -1;
              }
            } else {
              fn.stridePhase += dt * 18;
            }
            fn.x += fn.vx * dt;
          }
          if (fn.life <= 0) fn.active = false;
        }
      } else if (actor.fighterId === 'strength') {
        // ADRENALINE OVERDRIVE — Unskippable 10.0s 3-Act Near-Death X-Ray Heart Awakening!
        if (elapsed < COMBAT_TUNING.STRENGTH_AWAKENING_ACT1_END) {
          // Act I (0.0s–2.8s): Near-Death Collapse — drops onto one knee trembling as steam rises & CRITICAL vignette pulses!
          this.cutsceneCamZoom = 1.4;
          this.cutsceneCamOffsetX = actor.facing * 6;
          this.cutsceneCamOffsetY = 12;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.72, dt * 3.5);
          actor.strengthAdrenalineLevel = 0;
          this.strengthXRay.active = false;

          if ((this.cutsceneBeatsTriggered & 1) === 0 && elapsed >= 0.36) {
            this.cutsceneBeatsTriggered |= 1;
            this.soundQueue.push({ type: 'heavy_thud' });
            this.addShake(0.42, 0, 1);
            this.spawnSparkBurst(actor.x, ARENA.FLOOR_Y - 3, 7, '#e2e8f0', 180, -Math.PI * 0.5, Math.PI * 0.8);
          }
          if (this.rand() < dt * 11) {
            this.spawnSpark(
              actor.x + (this.rand() - 0.5) * 44,
              actor.y - 24 - this.rand() * 32,
              (this.rand() - 0.5) * 24,
              -70 - this.rand() * 80,
              2.6,
              '#e2e8f0',
              0.42,
              0.94,
              -30,
              1.1
            );
          }
        } else if (elapsed < COMBAT_TUNING.STRENGTH_AWAKENING_ACT2_END) {
          // Act II (2.8s–6.5s): X-Ray Heartbeat Surge — zooms into chest revealing beating heart pumping glowing crimson-orange Adrenaline veins!
          const act2Prog = clamp(
            (elapsed - COMBAT_TUNING.STRENGTH_AWAKENING_ACT1_END) /
              (COMBAT_TUNING.STRENGTH_AWAKENING_ACT2_END - COMBAT_TUNING.STRENGTH_AWAKENING_ACT1_END),
            0,
            1
          );
          this.cutsceneCamZoom = 1.72;
          this.cutsceneCamOffsetX = actor.facing * 8;
          this.cutsceneCamOffsetY = -8;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.92, dt * 4);
          actor.strengthAdrenalineLevel = act2Prog;
          this.strengthXRay = {
            active: true,
            kind: 'heart_adrenaline',
            targetSlot: actor.slot,
            x: actor.x + actor.facing * 4,
            y: actor.y - 46,
            impactX: actor.x + actor.facing * 4,
            impactY: actor.y - 46,
            fractureAngle: 0,
            facing: actor.facing,
            progress: act2Prog,
            life: 0.25,
            maxLife: 0.25,
            intensity: 0.78 + act2Prog * 0.22,
          };

          const beatTimes = [2.95, 3.72, 4.48, 5.2, 5.88];
          for (let b = 0; b < beatTimes.length; b++) {
            const mask = 1 << (b + 1);
            if ((this.cutsceneBeatsTriggered & mask) === 0 && elapsed >= beatTimes[b]) {
              this.cutsceneBeatsTriggered |= mask;
              this.soundQueue.push({ type: 'heartbeat_thump', intensity: 1 + b * 0.14 });
              this.addShake(0.28 + b * 0.08, 0, 0);
              this.spawnShockwave(
                actor.x + actor.facing * 4,
                actor.y - 48,
                110 + b * 36,
                b >= 3 ? '#f97316' : '#dc2626',
                4 + b * 0.8,
                0.28,
                1,
                b >= 2
              );
            }
          }
        } else {
          // Act III (6.5s–10.0s): Berserk Roar & Overdrive — crimson-gold eyes ignite, shockwave blows arena debris away, cracks neck!
          this.cutsceneCamZoom = elapsed < 8.1 ? 1.02 : 1.28;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -12;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.68, dt * 3.5);
          actor.strengthAdrenalineLevel = 1;
          if (elapsed >= 6.72) {
            this.strengthXRay.active = false;
          }

          if ((this.cutsceneBeatsTriggered & 64) === 0 && elapsed >= 6.62) {
            this.cutsceneBeatsTriggered |= 64;
            this.triggerImpactFlash('apex_bw', 3);
            this.soundQueue.push({ type: 'adrenaline_roar' });
            this.soundQueue.push({ type: 'stone_slam' });
            this.addShake(1.0, 0, -1);
            this.spawnStoneCrack('floor', actor.x, ARENA.FLOOR_Y, 1.9, true, actor.facing);
            this.spawnRockDebris(actor.x, ARENA.FLOOR_Y - 6, 16, actor.facing, 620, true);
            this.spawnShockwave(actor.x, actor.y - 54, 490, '#ef4444', 9, 0.42, 0.72, true);
            this.spawnShockwave(actor.x, actor.y - 54, 360, '#f97316', 6.5, 0.34, 0.72, true);
            this.spawnShockwave(actor.x, actor.y - 54, 240, '#ffffff', 5, 0.28, 0.72, false);
            this.spawnSparkBurst(actor.x, actor.y - 58, 20, '#fb923c', 560, -Math.PI * 0.5, Math.PI * 2);
          }
          if ((this.cutsceneBeatsTriggered & 128) === 0 && elapsed >= 8.35) {
            this.cutsceneBeatsTriggered |= 128;
            this.soundQueue.push({ type: 'neck_crack' });
            this.addShake(0.32, actor.facing, 0);
            this.spawnShockwave(actor.x, actor.y - 84, 115, '#f97316', 4, 0.22, 1, false);
          }
          // Pressurized crimson-white steam radiating off body
          if (this.rand() < dt * 15) {
            this.spawnSpark(
              actor.x + (this.rand() - 0.5) * 58,
              actor.y - 18 - this.rand() * 64,
              (this.rand() - 0.5) * 60,
              -140 - this.rand() * 160,
              2.8,
              this.rand() < 0.5 ? '#fca5a5' : '#f8fafc',
              0.36,
              0.93,
              -40,
              1.4
            );
          }
        }
      } else if (actor.fighterId === 'american') {
        // DEMOCRACY BREATHING: FULL AUTO — Unskippable 15.0s 5-Act Cinematic Cutscene!
        if (elapsed < COMBAT_TUNING.AMERICAN_AWAKENING_ACT1_END) {
          // Act I (0.0s–3.0s): The Unsheathing — tosses baseball bat spinning into air, lowers & wipes Aviators, lens flare!
          this.cutsceneCamZoom = 1.66;
          this.cutsceneCamOffsetX = actor.facing * 12;
          this.cutsceneCamOffsetY = -26;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.52, dt * 3.5);
          actor.americanMinigunSpeed = 0;

          if ((this.cutsceneBeatsTriggered & 1) === 0 && elapsed >= 0.48) {
            this.cutsceneBeatsTriggered |= 1;
            this.soundQueue.push({ type: 'swing_heavy' });
            this.spawnSparkBurst(actor.x + actor.facing * 20, actor.y - 96, 8, '#f8fafc', 260, -Math.PI * 0.5, 1.2);
          }
          if ((this.cutsceneBeatsTriggered & 2) === 0 && elapsed >= 1.95) {
            this.cutsceneBeatsTriggered |= 2;
            this.soundQueue.push({ type: 'parry_clang' });
            this.spawnShockwave(actor.x + actor.facing * 10, actor.y - 92, 95, '#ffffff', 4, 0.24, 1, false);
            this.spawnSparkBurst(actor.x + actor.facing * 10, actor.y - 92, 10, '#fef08a', 280, 0, Math.PI * 2);
          }
        } else if (elapsed < COMBAT_TUNING.AMERICAN_AWAKENING_ACT2_END) {
          // Act II (3.0s–6.5s): Patriotic Sky & Eagle Summon — dusk twilight, 3.5s cascading fireworks, colossal spectral Bald Eagle!
          this.cutsceneCamZoom = 0.92;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -78;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.84, dt * 2.5);

          // Spawn patriotic red/white/blue fireworks continuously across the sky
          if (this.rand() < dt * 5.8) {
            const fx = clamp(actor.x + (this.rand() - 0.5) * 980, 140, ARENA.WIDTH - 140);
            const burstY = 90 + this.rand() * 195;
            const palette: [string, string][] = [
              ['#dc2626', '#fef2f2'],
              ['#ffffff', '#93c5fd'],
              ['#2563eb', '#dbeafe'],
            ];
            const pick = palette[Math.floor(this.rand() * palette.length) % palette.length];
            this.spawnAmericanFirework(fx, burstY, pick[0], pick[1]);
          }
          if ((this.cutsceneBeatsTriggered & 4) === 0 && elapsed >= 3.15) {
            this.cutsceneBeatsTriggered |= 4;
            this.soundQueue.push({ type: 'firework_pop' });
            this.spawnAmericanFirework(actor.x - 240, 145, '#dc2626', '#ffffff');
            this.spawnAmericanFirework(actor.x + 250, 130, '#2563eb', '#ffffff');
            this.spawnAmericanFirework(actor.x, 110, '#ffffff', '#ef4444');
          }
          if ((this.cutsceneBeatsTriggered & 8) === 0 && elapsed >= 4.25) {
            this.cutsceneBeatsTriggered |= 8;
            this.soundQueue.push({ type: 'eagle_screech' });
            this.soundQueue.push({ type: 'firework_pop' });
            this.addShake(0.55, 0, -1);
            this.spawnShockwave(actor.x, actor.y - 160, 440, '#ffffff', 6.5, 0.42, 0.6, true);
            this.spawnShockwave(actor.x, actor.y - 160, 340, '#dc2626', 5, 0.36, 0.6, false);
          }
          if ((this.cutsceneBeatsTriggered & 16) === 0 && elapsed >= 5.65) {
            this.cutsceneBeatsTriggered |= 16;
            this.soundQueue.push({ type: 'firework_pop' });
            this.spawnAmericanFirework(actor.x - 160, 125, '#2563eb', '#fef08a');
            this.spawnAmericanFirework(actor.x + 170, 140, '#dc2626', '#ffffff');
          }
        } else if (elapsed < COMBAT_TUNING.AMERICAN_AWAKENING_ACT3_END) {
          // Act III (6.5s–10.5s): Orbital Supply Drop — heavy steel military crate plunges with fiery reentry & bursts open in steam!
          const crateX = clamp(actor.x - actor.facing * 135, ARENA.LEFT_WALL + 80, ARENA.RIGHT_WALL - 80);
          this.cutsceneCamZoom = elapsed < 7.9 ? 1.02 : 1.24;
          this.cutsceneCamOffsetX = -actor.facing * 45;
          this.cutsceneCamOffsetY = elapsed < 7.9 ? -46 : -14;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.74, dt * 2.5);

          if ((this.cutsceneBeatsTriggered & 32) === 0 && elapsed >= 6.6) {
            this.cutsceneBeatsTriggered |= 32;
            this.soundQueue.push({ type: 'eagle_screech' });
            this.soundQueue.push({ type: 'missile_whistle' });
          }
          if ((this.cutsceneBeatsTriggered & 64) === 0 && elapsed >= 7.95) {
            this.cutsceneBeatsTriggered |= 64;
            this.soundQueue.push({ type: 'crate_impact' });
            this.soundQueue.push({ type: 'stone_slam' });
            this.addShake(0.96, 0, 1);
            this.spawnStoneCrack('floor', crateX, ARENA.FLOOR_Y, 1.75, true, actor.facing);
            this.spawnRockDebris(crateX, ARENA.FLOOR_Y - 4, 14, -actor.facing as 1 | -1, 520, true);
            this.spawnShockwave(crateX, ARENA.FLOOR_Y - 6, 390, '#f97316', 8, 0.42, 0.34, true);
            this.spawnShockwave(crateX, ARENA.FLOOR_Y - 6, 260, '#ffffff', 5.5, 0.32, 0.34, false);
            this.spawnSparkBurst(crateX, ARENA.FLOOR_Y - 12, 18, '#fbbf24', 520, -Math.PI * 0.5, Math.PI * 0.85);
          }
          if ((this.cutsceneBeatsTriggered & 128) === 0 && elapsed >= 9.05) {
            this.cutsceneBeatsTriggered |= 128;
            this.soundQueue.push({ type: 'steam_hiss' });
            this.spawnShockwave(crateX, ARENA.FLOOR_Y - 38, 195, '#e2e8f0', 4.5, 0.32, 0.65, false);
            this.spawnSparkBurst(crateX, ARENA.FLOOR_Y - 42, 14, '#f8fafc', 300, -Math.PI * 0.5, Math.PI * 0.9);
          }
        } else if (elapsed < COMBAT_TUNING.AMERICAN_AWAKENING_ACT4_END) {
          // Act IV (10.5s–13.5s): Minigun Spin-Up — steps smoothly back, hoists 6-barrel Rotary Minigun, barrels accelerate to blur!
          this.cutsceneCamZoom = 1.5;
          this.cutsceneCamOffsetX = actor.facing * 24;
          this.cutsceneCamOffsetY = -16;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.78, dt * 2.5);

          if (elapsed >= 11.45) {
            const ramp = clamp((elapsed - 11.45) / 1.9, 0, 1);
            actor.americanMinigunSpeed = 4 + ramp * ramp * 44;
            actor.americanMinigunSpin += actor.americanMinigunSpeed * dt;
            if (ramp > 0.35 && this.rand() < dt * 10) {
              this.spawnSpark(
                actor.x + actor.facing * 56,
                actor.y - 52,
                actor.facing * (45 + this.rand() * 80),
                -60 - this.rand() * 90,
                2.4,
                ramp > 0.7 ? '#f97316' : '#cbd5e1',
                0.28,
                0.94,
                -40,
                1.5
              );
            }
          }
          if ((this.cutsceneBeatsTriggered & 256) === 0 && elapsed >= 11.55) {
            this.cutsceneBeatsTriggered |= 256;
            this.soundQueue.push({ type: 'minigun_spinup' });
            this.addShake(0.38, actor.facing, 0);
          }
          if ((this.cutsceneBeatsTriggered & 512) === 0 && elapsed >= 12.65) {
            this.cutsceneBeatsTriggered |= 512;
            this.soundQueue.push({ type: 'minigun_fire' });
            this.addShake(0.54, actor.facing, 0);
            this.spawnShockwave(actor.x + actor.facing * 72, actor.y - 52, 135, '#fbbf24', 4.5, 0.22, 1, true);
          }
        } else {
          // Act V (13.5s–15.0s): Climax Impact — "FREEDOM DELIVERED" typography slam, 3 freedom_invert impact frames & arena shockwave!
          this.cutsceneCamZoom = 0.96;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -6;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.64, dt * 3);
          actor.americanMinigunSpeed = 48;
          actor.americanMinigunSpin += actor.americanMinigunSpeed * dt;

          if ((this.cutsceneBeatsTriggered & 1024) === 0 && elapsed >= 13.56) {
            this.cutsceneBeatsTriggered |= 1024;
            this.triggerImpactFlash('freedom_invert', 3);
            this.soundQueue.push({ type: 'nuke_boom' });
            this.addShake(1.0, actor.facing, 0);
            this.spawnShockwave(actor.x, actor.y - 56, 520, '#dc2626', 9.5, 0.44, 0.65, true);
            this.spawnShockwave(actor.x, actor.y - 56, 380, '#ffffff', 6.5, 0.36, 0.65, true);
            this.spawnShockwave(actor.x, actor.y - 56, 280, '#2563eb', 5.5, 0.3, 0.65, false);
            this.spawnSparkBurst(actor.x, actor.y - 56, 20, '#fef08a', 580, 0, Math.PI * 2);
          }
          if ((this.cutsceneBeatsTriggered & 2048) === 0 && elapsed >= 13.94) {
            this.cutsceneBeatsTriggered |= 2048;
            this.triggerImpactFlash('freedom_invert', 3);
            this.soundQueue.push({ type: 'eagle_screech' });
            this.addShake(0.84, -actor.facing, 0);
          }
          if ((this.cutsceneBeatsTriggered & 4096) === 0 && elapsed >= 14.32) {
            this.cutsceneBeatsTriggered |= 4096;
            this.triggerImpactFlash('freedom_invert', 3);
            this.soundQueue.push({ type: 'carpet_bomb' });
            this.addShake(0.92, actor.facing, 1);
          }
        }
      } else if (actor.fighterId === 'admin') {
        // SUDO ROOT ACCESS (5.0s: Act I 0.0-1.6s, Act II 1.6-3.4s, Act III 3.4-5.0s)
        if (stage === 1) {
          // 0.0s-1.6s: Camera zooms in tightly; 6 translucent Terminal windows spiral around him (> SUDO GRANT_ROOT, > OVERCLOCKING_CORE...)
          this.cutsceneCamZoom = 1.72;
          this.cutsceneCamOffsetX = actor.facing * 18;
          this.cutsceneCamOffsetY = -18;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.9, dt * 5);
          actor.adminTerminalLog =
            elapsed < 0.85 ? '> SUDO GRANT_ROOT' : '> OVERCLOCKING_CORE...';
          actor.adminTerminalFlash = 0.25;

          if ((this.cutsceneBeatsTriggered & 1) === 0 && elapsed >= 0.3) {
            this.cutsceneBeatsTriggered |= 1;
            this.soundQueue.push({ type: 'key_click' });
            this.soundQueue.push({ type: 'digital_impact' });
            this.addShake(0.52, actor.facing, 0);
            this.spawnShockwave(actor.x, actor.y - 60, 165, '#00ff66', 4.5, 0.28, 1, true);
          }
          if ((this.cutsceneBeatsTriggered & 2) === 0 && elapsed >= 0.96) {
            this.cutsceneBeatsTriggered |= 2;
            this.soundQueue.push({ type: 'key_click' });
            this.soundQueue.push({ type: 'rm_beam_charge' });
            this.addShake(0.65, -actor.facing, -1);
            this.spawnCrackleBolt(actor.x - 190, ARENA.FLOOR_Y - 340, actor.x, actor.y - 60, '#00ff66', 0.24);
            this.spawnCrackleBolt(actor.x + 190, ARENA.FLOOR_Y - 320, actor.x, actor.y - 60, '#a7f3d0', 0.24);
            this.spawnShockwave(actor.x, actor.y - 60, 215, '#00ff66', 5.5, 0.3, 1, true);
          }
        } else if (stage === 2) {
          // 1.6s-3.4s: Emerald lightning chains shatter -> radiant white/emerald shift + curved data-blade + 3 emerald/black Impact Frames!
          this.cutsceneCamZoom = 1.62;
          this.cutsceneCamOffsetX = actor.facing * 12;
          this.cutsceneCamOffsetY = -22;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.94, dt * 4);
          actor.adminTerminalLog = '> ROOT_PRIVILEGES: GRANTED';

          if ((this.cutsceneBeatsTriggered & 4) === 0 && elapsed >= 1.64) {
            this.cutsceneBeatsTriggered |= 4;
            this.soundQueue.push({ type: 'awaken_cutscene' });
            this.soundQueue.push({ type: 'glass_shatter' });
            this.spawnShockwave(actor.x, actor.y - 64, 240, '#00ff66', 6, 0.3, 1, true);
            this.spawnSparkBurst(actor.x, actor.y - 64, 18, '#00ff66', 460, 0, Math.PI * 2);
          }
          // Impact Frame 1 of 3
          if ((this.cutsceneBeatsTriggered & 8) === 0 && elapsed >= 1.95) {
            this.cutsceneBeatsTriggered |= 8;
            this.triggerImpactFlash('emerald_black', 3);
            this.soundQueue.push({ type: 'digital_impact' });
            this.addShake(0.72, actor.facing, 0);
            this.spawnCrackleCluster(actor.x + actor.facing * 26, actor.y - 66, 7, '#00ff66');
          }
          // Impact Frame 2 of 3
          if ((this.cutsceneBeatsTriggered & 16) === 0 && elapsed >= 2.5) {
            this.cutsceneBeatsTriggered |= 16;
            this.triggerImpactFlash('emerald_black', 3);
            this.soundQueue.push({ type: 'spike_erupt' });
            this.addShake(0.8, -actor.facing, -1);
            this.spawnShockwave(actor.x, actor.y - 64, 280, '#00ff66', 7, 0.28, 1, true);
          }
          // Impact Frame 3 of 3
          if ((this.cutsceneBeatsTriggered & 32) === 0 && elapsed >= 3.05) {
            this.cutsceneBeatsTriggered |= 32;
            this.triggerImpactFlash('emerald_black', 3);
            this.soundQueue.push({ type: 'ult_slash' });
            this.addShake(0.86, actor.facing, 0);
            this.spawnCrackleBolt(actor.x, ARENA.FLOOR_Y - 400, actor.x, ARENA.FLOOR_Y, '#00ff66', 0.26);
          }
        } else {
          // 3.4s-5.0s: Raises left hand summoning giant [EXECUTE] key -> slams fist down at 3.85s -> arena emerald shockwave!
          if (elapsed < 4.25) {
            this.cutsceneCamZoom = 1.42;
            this.cutsceneCamOffsetX = actor.facing * 12;
            this.cutsceneCamOffsetY = -10;
          } else {
            this.cutsceneCamZoom = 0.96;
            this.cutsceneCamOffsetX = 0;
            this.cutsceneCamOffsetY = 4;
          }
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.78, dt * 4);
          actor.adminTerminalLog = elapsed < 3.85 ? '> [EXECUTE]...' : '> [EXECUTE] // OK';

          if ((this.cutsceneBeatsTriggered & 64) === 0 && elapsed >= 3.85) {
            this.cutsceneBeatsTriggered |= 64;
            this.triggerImpactFlash('emerald_black', 4);
            this.soundQueue.push({ type: 'execute_slam' });
            this.soundQueue.push({ type: 'stone_slam' });
            this.addShake(1.0, actor.facing, 1);
            this.spawnStoneCrack('floor', actor.x, ARENA.FLOOR_Y, 1.85, false, actor.facing);
            this.spawnRockDebris(actor.x, ARENA.FLOOR_Y - 6, 15, actor.facing, 560, false);
            this.spawnShockwave(actor.x, ARENA.FLOOR_Y - 6, 480, '#00ff66', 9, 0.44, 0.34, true);
            this.spawnShockwave(actor.x, actor.y - 56, 360, '#a7f3d0', 6, 0.36, 1, true);
            this.spawnSparkBurst(actor.x + actor.facing * 36, actor.y - 52, 20, '#00ff66', 540, 0, Math.PI * 2);
          }
          if ((this.cutsceneBeatsTriggered & 128) === 0 && elapsed >= 4.35) {
            this.cutsceneBeatsTriggered |= 128;
            this.soundQueue.push({ type: 'land' });
            this.spawnShockwave(actor.x, ARENA.FLOOR_Y - 4, 210, '#00ff66', 4.8, 0.26, 0.34, false);
          }
        }
      } else if (actor.fighterId === 'tdl') {
        // THE VIRABOT LORD (5.0s: Act I 0.0-1.8s, Act II 1.8-3.5s, Act III 3.5-5.0s)
        if (stage === 1) {
          // 0.0s–1.8s: Camera zooms onto TDL's right wrist as Virabot band overloads & shoots red binary/glitch lightning!
          this.cutsceneCamZoom = 1.72;
          this.cutsceneCamOffsetX = actor.facing * 24;
          this.cutsceneCamOffsetY = -18;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.9, dt * 5);

          if ((this.cutsceneBeatsTriggered & 1) === 0 && elapsed >= 0.38) {
            this.cutsceneBeatsTriggered |= 1;
            this.soundQueue.push({ type: 'glitch_lightning' });
            this.addShake(0.65, actor.facing, 0);
            this.spawnShockwave(actor.x + actor.facing * 28, actor.y - 68, 175, '#ff1744', 5.5, 0.28, 1, true);
            this.spawnCrackleBolt(actor.x + actor.facing * 28, actor.y - 68, actor.x - 220, ARENA.FLOOR_Y - 260, '#ff1744', 0.24);
            this.spawnCrackleBolt(actor.x + actor.facing * 28, actor.y - 68, actor.x + 240, ARENA.FLOOR_Y - 220, '#fda4af', 0.24);
          }
          if ((this.cutsceneBeatsTriggered & 2) === 0 && elapsed >= 1.05) {
            this.cutsceneBeatsTriggered |= 2;
            this.soundQueue.push({ type: 'glitch_lightning' });
            this.soundQueue.push({ type: 'virabot_launch' });
            this.addShake(0.72, -actor.facing, -1);
            this.spawnCrackleBolt(actor.x - 190, ARENA.FLOOR_Y - 380, actor.x + actor.facing * 26, actor.y - 66, '#ff1744', 0.26);
            this.spawnCrackleBolt(actor.x + 195, ARENA.FLOOR_Y - 360, actor.x + actor.facing * 26, actor.y - 66, '#ff5252', 0.26);
            this.spawnShockwave(actor.x + actor.facing * 26, actor.y - 66, 220, '#ff1744', 6, 0.3, 1, true);
          }
        } else if (stage === 2) {
          // 1.8s–3.5s: Swarm of red Virabots merges into forearm forging jagged Crimson Vira-Blade + 3 dramatic black/red impact frames!
          this.cutsceneCamZoom = 1.62;
          this.cutsceneCamOffsetX = actor.facing * 16;
          this.cutsceneCamOffsetY = -24;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.94, dt * 4);

          if ((this.cutsceneBeatsTriggered & 4) === 0 && elapsed >= 1.88) {
            this.cutsceneBeatsTriggered |= 4;
            this.soundQueue.push({ type: 'virabot_latch' });
            this.soundQueue.push({ type: 'awaken_cutscene' });
            this.spawnShockwave(actor.x + actor.facing * 32, actor.y - 72, 230, '#ff1744', 6, 0.3, 1, true);
            this.spawnSparkBurst(actor.x + actor.facing * 32, actor.y - 72, 18, '#ff1744', 460, 0, Math.PI * 2);
          }
          // Impact Frame 1 of 3
          if ((this.cutsceneBeatsTriggered & 8) === 0 && elapsed >= 2.15) {
            this.cutsceneBeatsTriggered |= 8;
            this.triggerImpactFlash('crimson_black', 3);
            this.soundQueue.push({ type: 'glitch_lightning' });
            this.addShake(0.74, actor.facing, 0);
            this.spawnCrackleCluster(actor.x + actor.facing * 34, actor.y - 74, 7, '#ff5252');
          }
          // Impact Frame 2 of 3
          if ((this.cutsceneBeatsTriggered & 16) === 0 && elapsed >= 2.68) {
            this.cutsceneBeatsTriggered |= 16;
            this.triggerImpactFlash('crimson_black', 3);
            this.soundQueue.push({ type: 'virabot_detonate' });
            this.addShake(0.82, -actor.facing, -1);
            this.spawnShockwave(actor.x, actor.y - 68, 280, '#ff1744', 7, 0.28, 1, true);
          }
          // Impact Frame 3 of 3
          if ((this.cutsceneBeatsTriggered & 32) === 0 && elapsed >= 3.18) {
            this.cutsceneBeatsTriggered |= 32;
            this.triggerImpactFlash('crimson_black', 3);
            this.soundQueue.push({ type: 'ult_slash' });
            this.addShake(0.88, actor.facing, 0);
            this.spawnCrackleBolt(actor.x, ARENA.FLOOR_Y - 420, actor.x, ARENA.FLOOR_Y, '#ff1744', 0.26);
          }
        } else {
          // 3.5s–5.0s: TDL slashes the camera lens itself (leaving glowing red crack!) -> drops into blazing Awakened stance!
          if (elapsed < 4.18) {
            this.cutsceneCamZoom = 1.48;
            this.cutsceneCamOffsetX = actor.facing * 10;
            this.cutsceneCamOffsetY = -12;
          } else {
            this.cutsceneCamZoom = 0.96;
            this.cutsceneCamOffsetX = 0;
            this.cutsceneCamOffsetY = 4;
          }
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.78, dt * 4);

          if ((this.cutsceneBeatsTriggered & 64) === 0 && elapsed >= 3.62) {
            this.cutsceneBeatsTriggered |= 64;
            this.viewportCrackTimer = COMBAT_TUNING.TDL_VIEWPORT_CRACK_FADE;
            this.triggerImpactFlash('crimson_black', 4);
            this.soundQueue.push({ type: 'lens_crack' });
            this.soundQueue.push({ type: 'eclipse_boom' });
            this.addShake(1.0, actor.facing, 1);
            this.spawnStoneCrack('floor', actor.x, ARENA.FLOOR_Y, 1.85, true, actor.facing);
            this.spawnMoltenScar(actor.x - 220, ARENA.FLOOR_Y + 3, actor.x + 220, ARENA.FLOOR_Y + 3, 8.5, 'ground');
            this.spawnRockDebris(actor.x, ARENA.FLOOR_Y - 6, 16, actor.facing, 580, true);
            this.spawnShockwave(actor.x, actor.y - 58, 420, '#ff1744', 9, 0.42, 1, true);
          }
          if ((this.cutsceneBeatsTriggered & 128) === 0 && elapsed >= 4.25) {
            this.cutsceneBeatsTriggered |= 128;
            this.soundQueue.push({ type: 'land' });
            this.spawnShockwave(actor.x, ARENA.FLOOR_Y - 4, 210, '#ff1744', 5, 0.28, 0.36, false);
          }
        }
      } else if (actor.fighterId === 'crimson') {
        // WARFIELD MEMORY AWAKENING (4.5s): Collapse & Pant -> War Panorama Reveal & Rise/Grip -> Explosive "XOẸT!" Draw
        if (stage === 1) {
          // 0.0s–1.5s: Sudden drop onto one knee, katana planted into ground, heavy panting as war panorama fades in behind
          this.cutsceneCamZoom = 1.48;
          this.cutsceneCamOffsetX = actor.facing * 10;
          this.cutsceneCamOffsetY = -10;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.86, dt * 5);

          if ((this.cutsceneBeatsTriggered & 1) === 0 && elapsed >= 0.24) {
            this.cutsceneBeatsTriggered |= 1;
            this.soundQueue.push({ type: 'stone_slam' });
            this.addShake(0.48, 0, 1);
            this.spawnStoneCrack('floor', actor.x + actor.facing * 18, ARENA.FLOOR_Y, 1.05, false, actor.facing);
            this.spawnRockDebris(actor.x + actor.facing * 18, ARENA.FLOOR_Y - 4, 7, actor.facing, 260, false);
          }
          if ((this.cutsceneBeatsTriggered & 2) === 0 && elapsed >= 0.85) {
            this.cutsceneBeatsTriggered |= 2;
            this.soundQueue.push({ type: 'awaken_cutscene' });
            this.spawnSparkBurst(actor.x, actor.y - 36, 10, '#fb923c', 220, -Math.PI * 0.5, Math.PI * 1.4);
          }
        } else if (stage === 2) {
          // 1.5s–3.2s: Camera widens to showcase full painterly war battlefield behind Crimson as they rise & grip the hilt
          const riseT = clamp((elapsed - 1.5) / 1.7, 0, 1);
          this.cutsceneCamZoom = 1.38 - riseT * 0.24;
          this.cutsceneCamOffsetX = actor.facing * 8;
          this.cutsceneCamOffsetY = -22 - riseT * 8;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.9, dt * 4);

          if ((this.cutsceneBeatsTriggered & 4) === 0 && elapsed >= 1.88) {
            this.cutsceneBeatsTriggered |= 4;
            this.triggerImpactFlash('crimson_black', 2);
            this.spawnSparkBurst(actor.x, actor.y - 54, 14, '#ff2a4b', 300, -Math.PI * 0.5, Math.PI * 1.8);
          }
          if ((this.cutsceneBeatsTriggered & 8) === 0 && elapsed >= 2.32) {
            this.cutsceneBeatsTriggered |= 8;
            this.soundQueue.push({ type: 'land' });
            this.addShake(0.24, 0, 1);
          }
          if ((this.cutsceneBeatsTriggered & 16) === 0 && elapsed >= 2.78) {
            this.cutsceneBeatsTriggered |= 16;
            // Crisp metallic hilt grip glint + dramatic crimson/black anime flash right before the explosive draw!
            this.triggerImpactFlash('crimson_black', 2);
            this.soundQueue.push({ type: 'parry_clang' });
            this.spawnSparkBurst(actor.x + actor.facing * 16, actor.y - 46, 12, '#ffffff', 360, -0.3, Math.PI * 2);
            this.spawnShockwave(actor.x + actor.facing * 16, actor.y - 46, 120, '#fef08a', 4.5, 0.22, 1, true);
          }
        } else {
          // 3.2s–4.5s: Explosive "XOẸT!" unsheathe flash tearing across the war battlefield!
          this.cutsceneCamZoom = 0.98;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = 4;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.72, dt * 4);

          if ((this.cutsceneBeatsTriggered & 64) === 0 && elapsed >= 3.22) {
            this.cutsceneBeatsTriggered |= 64;
            this.triggerImpactFlash('crimson_black', 4);
            this.soundQueue.push({ type: 'hit_slash' });
            this.soundQueue.push({ type: 'ult_slash' });
            this.soundQueue.push({ type: 'eclipse_boom' });
            this.addShake(0.95, actor.facing, 0);
            const sx = actor.x - actor.facing * 260;
            const ex = actor.x + actor.facing * 360;
            this.spawnSlashLine(sx, actor.y - 38, ex, actor.y - 92, 34, '#ff1f44', '#ffffff', 0.28);
            this.spawnSlashLine(sx + actor.facing * 40, actor.y - 54, ex + actor.facing * 30, actor.y - 76, 16, '#fef08a', '#ffffff', 0.22);
            this.spawnStoneCrack('floor', actor.x, ARENA.FLOOR_Y, 1.6, true, actor.facing);
            this.spawnMoltenScar(actor.x - 180, ARENA.FLOOR_Y + 3, actor.x + 180, ARENA.FLOOR_Y + 3, 8, 'ground');
            this.spawnRockDebris(actor.x, ARENA.FLOOR_Y - 6, 14, actor.facing, 540, true);
            this.spawnShockwave(actor.x, actor.y - 56, 360, '#ff1f44', 8, 0.36, 1, true);
            this.spawnShockwave(actor.x, ARENA.FLOOR_Y - 8, 390, '#fde047', 6, 0.34, 0.38, true);
          }
        }
      } else if (actor.fighterId === 'azure') {
        // P1B OVERHAUL: CELESTIAL DRAGON ASCENSION (5.8s) — 5 kinetic phases, visible stomp + debris, front-facing sky hover, straight sky plunge
        const hoverY = ARENA.FLOOR_Y - 195;
        this.ultCenterX = actor.x;
        if (elapsed < 1.85) {
          // Phase 1: Raise leg & gather qi on ground (NO premature Ult aura)
          const p = clamp(elapsed / 1.85, 0, 1);
          actor.y = ARENA.FLOOR_Y;
          actor.vy = 0;
          actor.grounded = true;
          this.ultCenterY = actor.y;
          this.cutsceneCamZoom = 1.40 + p * 0.12;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -18;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.72, dt * 5);
          if ((this.cutsceneBeatsTriggered & 1) === 0 && elapsed >= 0.30) {
            this.cutsceneBeatsTriggered |= 1;
            this.soundQueue.push({ type: 'azure_ult_charge' });
            this.spawnFloorDustPlume(actor.x - 18, -1, 4, 1.0);
            this.spawnFloorDustPlume(actor.x + 18, 1, 4, 1.0);
          }
        } else if (elapsed < 2.32) {
          // Phase 2: Weighty stomp drive (1.85-2.02s) -> shatter impact (2.02s) -> coiled crouch hold (2.02-2.32s)
          actor.y = ARENA.FLOOR_Y;
          actor.vy = 0;
          actor.grounded = true;
          this.ultCenterY = actor.y;
          this.cutsceneCamZoom = 1.52;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -18;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.80, dt * 5);
          if ((this.cutsceneBeatsTriggered & 2) === 0 && elapsed >= 2.02) {
            this.cutsceneBeatsTriggered |= 2;
            this.soundQueue.push({ type: 'azure_ult_stomp_shatter' });
            this.addShake(0.92, 0, 1);
            this.spawnStoneCrack('floor', actor.x, ARENA.FLOOR_Y, 2.05, true, actor.facing);
            this.spawnRockDebris(actor.x, ARENA.FLOOR_Y - 4, 30, actor.facing, 600, true);
            this.spawnFloorDustPlume(actor.x - 28, -1, 8, 1.55);
            this.spawnFloorDustPlume(actor.x + 28, 1, 8, 1.55);
            this.spawnShockwave(actor.x, ARENA.FLOOR_Y - 4, 295, '#5eead4', 6.5, 0.36, 0.34, true);
          }
        } else if (elapsed < 2.92) {
          // Phase 3: Explosive martial push-off & smooth airborne ascent
          const launchP = clamp((elapsed - 2.32) / 0.60, 0, 1);
          const eased = 1 - Math.pow(1 - launchP, 3);
          actor.y = ARENA.FLOOR_Y - eased * 195;
          actor.vy = 0;
          actor.grounded = false;
          this.ultCenterY = actor.y;
          this.cutsceneCamZoom = 1.52 - eased * 0.68;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -18 + eased * 74;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.84, dt * 5);
        } else if (elapsed < 4.95) {
          // Phase 4: Front-facing hands-on-hips sky hover; Thanh Long plunges straight down & ignites Ult at t=3.35s
          actor.y = hoverY + Math.sin((elapsed - 2.92) * 3.2) * 3.5;
          actor.vy = 0;
          actor.grounded = false;
          this.ultCenterY = actor.y;
          this.cutsceneCamZoom = approach(this.cutsceneCamZoom, 0.84, dt * 3.5);
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = approach(this.cutsceneCamOffsetY, 56, dt * 4.5);
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.76, dt * 4);
          if ((this.cutsceneBeatsTriggered & 4) === 0 && elapsed >= 3.35) {
            this.cutsceneBeatsTriggered |= 4;
            this.soundQueue.push({ type: 'azure_dragon_summon' });
            this.addShake(0.75, 0, 0);
            this.spawnShockwave(actor.x, actor.y - 45, 360, '#5eead4', 6.8, 0.42, 1, true);
            this.spawnShockwave(actor.x, actor.y - 45, 240, '#fbbf24', 4.2, 0.34, 1, false);
          }
        } else {
          // Phase 5: Graceful descent & soft landing
          const landP = clamp((elapsed - 4.95) / 0.85, 0, 1);
          const smooth = landP * landP * (3 - 2 * landP);
          actor.y = hoverY + smooth * (ARENA.FLOOR_Y - hoverY);
          actor.vy = 0;
          actor.grounded = landP >= 0.98;
          this.ultCenterY = actor.y;
          this.cutsceneCamZoom = approach(this.cutsceneCamZoom, 1.04, dt * 3.0);
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = approach(this.cutsceneCamOffsetY, -24, dt * 3.8);
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.45, dt * 4);
          if ((this.cutsceneBeatsTriggered & 8) === 0 && landP >= 0.96) {
            this.cutsceneBeatsTriggered |= 8;
            actor.y = ARENA.FLOOR_Y;
            actor.grounded = true;
            this.soundQueue.push({ type: 'land' });
            this.spawnFloorDustPlume(actor.x - 16, -1, 4, 1.0);
            this.spawnFloorDustPlume(actor.x + 16, 1, 4, 1.0);
            this.spawnShockwave(actor.x, ARENA.FLOOR_Y - 4, 195, '#5eead4', 4.5, 0.24, 0.34, false);
          }
        }
      } else {
        // ABYSSAL ECLIPSE SOVEREIGN (4.5s)
        if (stage === 1) {
          // 0.0s–1.5s: Lights snuff out into pitch darkness; Reaper floats upward with tattered shadow wings
          this.cutsceneCamZoom = 1.48;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -44;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.97, dt * 6);

          if ((this.cutsceneBeatsTriggered & 1) === 0 && elapsed >= 0.35) {
            this.cutsceneBeatsTriggered |= 1;
            this.soundQueue.push({ type: 'vortex_pull' });
            this.addShake(0.42, 0, -1);
            this.spawnShockwave(actor.x, actor.y - 94, 210, '#9333ea', 5.5, 0.36, 1, true);
          }
        } else if (stage === 2) {
          // 1.5s–3.2s: Single scythe morphs into massive twin-bladed eclipse halberd + orbiting dark-matter rings
          this.cutsceneCamZoom = 1.68;
          this.cutsceneCamOffsetX = actor.facing * 8;
          this.cutsceneCamOffsetY = -52;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.97, dt * 4);

          if ((this.cutsceneBeatsTriggered & 2) === 0 && elapsed >= 1.6) {
            this.cutsceneBeatsTriggered |= 2;
            this.soundQueue.push({ type: 'rift_open' });
            this.addShake(0.62, 0, 0);
            this.spawnShockwave(actor.x, actor.y - 102, 240, '#e11d48', 6, 0.32, 1, true);
            this.spawnCrackleCluster(actor.x, actor.y - 102, 7, '#c084fc');
          }
          if ((this.cutsceneBeatsTriggered & 4) === 0 && elapsed >= 2.48) {
            this.cutsceneBeatsTriggered |= 4;
            this.soundQueue.push({ type: 'vortex_pull' });
            this.addShake(0.5, 0, 0);
            this.spawnShockwave(actor.x, actor.y - 102, 290, '#9333ea', 5.5, 0.3, 0.45, true);
          }
        } else {
          // 3.2s–4.5s: Snaps fingers -> inverted black-and-white space-tear flash across the screen!
          this.cutsceneCamZoom = 0.96;
          this.cutsceneCamOffsetX = 0;
          this.cutsceneCamOffsetY = -20;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.92, dt * 3);

          if ((this.cutsceneBeatsTriggered & 8) === 0 && elapsed >= 3.42) {
            this.cutsceneBeatsTriggered |= 8;
            this.triggerImpactFlash('void_invert', 5);
            this.soundQueue.push({ type: 'eclipse_snap' });
            this.addShake(0.98, 0, 0);
            this.spawnShockwave(actor.x, actor.y - 90, 460, '#ffffff', 9, 0.42, 1, true);
            this.spawnShockwave(actor.x, actor.y - 90, 320, '#e11d48', 6.5, 0.34, 1, true);
            this.spawnStoneCrack('floor', actor.x, ARENA.FLOOR_Y, 1.7, true, actor.facing);
            this.spawnRockDebris(actor.x, ARENA.FLOOR_Y - 4, 14, actor.facing, 540, true);
          }
        }
      }

      // Lightweight aura embers during cutscene (strictly respects 120-particle cap)
      if (this.rand() < 0.28) {
        this.spawnSpark(
          actor.x + (this.rand() - 0.5) * 130,
          ARENA.FLOOR_Y - 4,
          (this.rand() - 0.5) * 55,
          -280 - this.rand() * 320,
          2.5,
          prof.awakening.auraColor,
          0.3,
          0.95,
          -140,
          2.3
        );
      }

      this.updateVfx(dt * 0.65, dt);
      this.playerPose = computeSkeletonPose(this.player, this.worldTime);
      this.dummyPose = computeSkeletonPose(this.dummy, this.worldTime);
      stepScarfVerlet(this.player.scarf, this.playerPose.neck.x, this.playerPose.neck.y, this.player.facing, this.worldTime, dt);
      if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
        stepScarfVerlet(this.dummy.scarf, this.dummyPose.neck.x, this.dummyPose.neck.y, this.dummy.facing, this.worldTime, dt);
      }

      if (this.awakeningCutsceneTimer <= 0) {
        if (actor.fighterId === 'azure') {
          actor.y = ARENA.FLOOR_Y;
          actor.vy = 0;
          actor.grounded = true;
        }
        actor.action = actor.grounded ? 'idle' : 'fall';
        actor.actionTime = 0;
        actor.actionDuration = 0;
        if (actor.fighterId === 'strength') {
          this.strengthXRay.active = false;
          actor.strengthAdrenalineLevel = 1;
        } else if (actor.fighterId === 'physicist') {
          cleanupPhysicistState(this.physicistScene, this.player, this.dummy);
        } else if (actor.fighterId === 'realman') {
          actor.realManSunglassesOff = false;
          this.realManCameraFlash.active = false;
          for (const fn of this.realManFans) {
            if (fn.role === 'red_carpet_l' || fn.role === 'red_carpet_r') fn.active = false;
          }
        }
        this.awakeningCutsceneStage = 0;
        this.awakeningCutsceneElapsed = 0;
        this.awakeningCutsceneSlot = null;
        this.awakeningCutsceneFighterId = null;
        this.cutsceneBeatsTriggered = 0;
        this.spawnShockwave(actor.x, actor.y - 56, 260, prof.awakening.auraColor, 7, 0.3, 1, true);
        this.addShake(0.62, actor.facing, 0);
      }

      this.updateCamera(dt);
      return;
    }

    // 0.75 Phase 8: The Admin 2.4s Dramatic > SYSTEM_LOCKOUT Grab Sequence (PAUSES Admin's 10s Awakening Timer!)
    //   0.00s - 0.40s: Palm-on-head lock & tight camera zoom
    //   0.40s - 1.40s: Holographic Target Inspector scrolls fighter-specific code -> locks onto 4 rows
    //   1.40s - 2.00s: Bright red cursor snaps down rows 1..4 (150ms apart) stamping [BLOCKED] with mechanical lock SFX
    //   2.00s - 2.40s: Window shatters into digital pixels + heavy roundhouse kick launch + 10.0s Skill Lockout!
    if (this.lockoutGrab.active) {
      const attacker = this.lockoutGrab.attackerSlot === 'player' ? this.player : this.dummy;
      const victim = this.lockoutGrab.victimSlot === 'player' ? this.player : this.dummy;
      const prevTimer = this.lockoutGrab.timer;
      this.lockoutGrab.timer = Math.min(this.lockoutGrab.duration, this.lockoutGrab.timer + dt);
      const t = this.lockoutGrab.timer;

      this.worldTime += dt * 0.55;
      this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.68, dt * 5.5);
      attacker.adminTerminalFlash = Math.max(0, attacker.adminTerminalFlash - dt);

      // Lock both fighters into dramatic palm-on-head close-up positioning
      const grabDir = this.lockoutGrab.facing;
      attacker.facing = grabDir;
      attacker.action = 'skill1';
      attacker.adminLockoutDashActive = true;
      attacker.actionDuration = this.lockoutGrab.duration;
      attacker.actionTime = t;
      attacker.vx = 0;
      attacker.vy = 0;
      attacker.y = ARENA.FLOOR_Y;
      attacker.grounded = true;
      attacker.invulnTimer = Math.max(attacker.invulnTimer, 0.15);

      if (!this.lockoutGrab.kickDone) {
        victim.x = clamp(attacker.x + grabDir * 56, ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
        victim.y = ARENA.FLOOR_Y;
        victim.vx = 0;
        victim.vy = 0;
        victim.grounded = true;
        victim.facing = (-grabDir) as 1 | -1;
        victim.action = 'hurt';
        victim.actionTime = 0.08;
        victim.actionDuration = 0.6;
        victim.hitstunTimer = Math.max(victim.hitstunTimer, 0.5);
        victim.attackBufferTimer = 0;
        victim.dashBufferTimer = 0;
        victim.jumpBufferTimer = 0;
      } else {
        // After roundhouse kick at 2.00s, let victim fly across the arena!
        this.integrateFighterPhysics(victim, dt, true);
      }

      this.lockoutGrab.centerX = (attacker.x + victim.x) * 0.5;
      this.lockoutGrab.centerY = ARENA.FLOOR_Y;

      // 0.40s Beat: Target Code Inspection Panel opens above locked fighters
      if (prevTimer < 0.4 && t >= 0.4) {
        this.triggerAdminTerminalPop(attacker, '> inspect_target()', '#00ff66');
        this.soundQueue.push({ type: 'key_click' });
        this.spawnShockwave(victim.x, victim.y - 84, 110, '#00ff66', 3.5, 0.24, 1, false);
      }

      // 0.40s - 1.38s: Crisp rapid keyboard ticks while fighter source code scrolls downward
      if (t >= 0.4 && t < 1.38 && Math.floor(prevTimer / 0.11) !== Math.floor(t / 0.11)) {
        this.soundQueue.push({ type: 'key_click' });
      }

      // 1.40s - 2.00s: Sequential 4-Row Lockout (150ms apart: 1.40s, 1.55s, 1.70s, 1.85s)
      const rowThresholds = [1.4, 1.55, 1.7, 1.85];
      for (let r = 0; r < rowThresholds.length; r++) {
        const targetCount = r + 1;
        if (this.lockoutGrab.lockedRowsCount < targetCount && t >= rowThresholds[r]) {
          this.lockoutGrab.lockedRowsCount = targetCount;
          this.soundQueue.push({ type: 'lockout_row_snap', intensity: targetCount });
          this.addShake(0.32 + r * 0.1, grabDir, 0);
          this.spawnSparkBurst(victim.x, victim.y - 84, 5, '#ff2a4b', 280, -Math.PI * 0.5, Math.PI * 1.1);
          if (targetCount === 4) {
            this.lockoutGrab.lockedStampDone = true;
            this.triggerAdminTerminalPop(attacker, '> lock_target_skills()', '#ff2a4b');
            this.triggerImpactFlash('crimson_black', 2);
            this.soundQueue.push({ type: 'access_denied' });
            this.addShake(0.76, grabDir, 0);
            this.spawnCrackleCluster(victim.x, victim.y - 68, 6, '#ff2a4b');
            this.spawnShockwave(victim.x, victim.y - 68, 175, '#ff2a4b', 5.2, 0.26, 1, true);
          }
        }
      }

      // 2.00s Beat: Terminal window slams shut & shatters into digital pixels + heavy roundhouse kick + 10.0s Lockout!
      if (!this.lockoutGrab.kickDone && t >= 2.0) {
        this.lockoutGrab.kickDone = true;
        this.triggerAdminTerminalPop(attacker, '> exec kick --lock 10s', '#00ff66');
        this.triggerImpactFlash('emerald_black', 2);
        this.soundQueue.push({ type: 'glass_shatter' });
        this.soundQueue.push({ type: 'digital_impact' });
        this.addShake(0.95, grabDir, -0.35);

        // Apply 10.0s Skill Lockout Debuff (seals M1, S1, S2, ULT; allows move/jump/dash/block!)
        victim.skillLockoutTimer = COMBAT_TUNING.ADMIN_LOCKOUT_DEBUFF_DURATION;
        victim.attackBufferTimer = 0;
        if (victim.slot === 'opponent') {
          this.botBrain.cancelOnHit(attacker.attackSeqId);
        }

        // Shatter digital pixels + emerald shockwave ring + launch across arena
        this.spawnSparkBurst(victim.x, victim.y - 64, 18, '#00ff66', 560, grabDir === 1 ? 0 : Math.PI, 1.8);
        this.spawnSparkBurst(victim.x, victim.y - 64, 10, '#ff2a4b', 500, grabDir === 1 ? 0 : Math.PI, 1.5);
        this.spawnShockwave(victim.x, victim.y - 56, 260, '#00ff66', 7.0, 0.34, 0.72, true);
        this.spawnFloatingNumber(victim.x, victim.y - 148, 'SKILLS BLOCKED · 10s', '#FF2A4B', 1.22, true);

        this.applyHit(attacker, victim, {
          damage: COMBAT_TUNING.ADMIN_LOCKOUT_GRAB_DAMAGE,
          knockbackX: grabDir * 860,
          knockbackY: -360,
          energyGain: 0,
          hitstop: 0.04,
          isHeavy: true,
          isFinisher: true,
          piercesBlock: true,
          impactX: victim.x,
          impactY: victim.y - 62,
          slashAngle: -0.15,
          accentColor: '#00ff66',
          hitSound: 'hit_heavy',
          allowParry: false,
        });
      }

      this.updateVfx(dt, dt);
      this.playerPose = computeSkeletonPose(this.player, this.worldTime);
      this.dummyPose = computeSkeletonPose(this.dummy, this.worldTime);
      stepScarfVerlet(this.player.scarf, this.playerPose.neck.x, this.playerPose.neck.y, this.player.facing, this.worldTime, dt);
      if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
        stepScarfVerlet(this.dummy.scarf, this.dummyPose.neck.x, this.dummyPose.neck.y, this.dummy.facing, this.worldTime, dt);
      }

      if (t >= this.lockoutGrab.duration) {
        this.lockoutGrab.active = false;
        attacker.adminLockoutDashActive = false;
        attacker.action = 'idle';
        attacker.actionTime = 0;
        attacker.actionDuration = 0;
        attacker.recoveryTimer = 0.22;
      }

      this.updateCamera(dt);
      return;
    }

    // 0.8 Phase 10: The American 3-Phase WWE > LIBERTY SUPLEX Grab & Crater Slam Sequence!
    if (this.americanSuplexGrab.active) {
      const attacker = this.americanSuplexGrab.attackerSlot === 'player' ? this.player : this.dummy;
      const victim = this.americanSuplexGrab.victimSlot === 'player' ? this.player : this.dummy;
      const prevT = this.americanSuplexGrab.timer;
      this.americanSuplexGrab.timer = Math.min(
        this.americanSuplexGrab.duration,
        this.americanSuplexGrab.timer + dt
      );
      const t = this.americanSuplexGrab.timer;
      const dir = this.americanSuplexGrab.facing;

      this.worldTime += dt * 0.85;
      attacker.facing = dir;
      attacker.action = 'skill1';
      attacker.actionDuration = this.americanSuplexGrab.duration;
      attacker.actionTime = t;
      attacker.vx = 0;
      attacker.vy = 0;
      attacker.y = ARENA.FLOOR_Y;
      attacker.grounded = true;
      attacker.invulnTimer = Math.max(attacker.invulnTimer, 0.16);

      if (t < 1.05) {
        // Phase 2: Grab & Lift -> Smoothly squats, wraps waist, hoists opponent overhead into high-arching WWE German Suplex bridge!
        attacker.americanSuplexPhase = 'lift';
        attacker.americanSuplexTimer = t;
        const p = clamp(t / 1.05, 0, 1);
        const eased = p * p * (3 - 2 * p);

        if (prevT < 0.14 && t >= 0.14) {
          this.soundQueue.push({ type: 'swing_heavy' });
          this.addShake(0.32, 0, -1);
          this.spawnSparkBurst(attacker.x, ARENA.FLOOR_Y - 4, 8, '#e2e8f0', 220, -Math.PI * 0.5, Math.PI * 0.8);
        }

        // Follow smooth parabolic overhead arc from in front of waist -> zenith overhead -> behind shoulders!
        const arcAngle = -0.15 + eased * Math.PI * 1.12;
        const arcR = 54 + Math.sin(eased * Math.PI) * 20;
        const vxPos = attacker.x + dir * Math.cos(arcAngle) * arcR;
        const vyPos = ARENA.FLOOR_Y - 32 - Math.sin(Math.max(0, arcAngle)) * (arcR + 12);
        victim.x = clamp(vxPos, ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
        victim.y = Math.min(ARENA.FLOOR_Y - 12, vyPos);
        victim.vx = 0;
        victim.vy = 0;
        victim.grounded = false;
        victim.facing = (-dir) as 1 | -1;
        victim.action = 'hurt';
        victim.actionTime = 0.08;
        victim.actionDuration = 1.2;
        victim.hitstunTimer = Math.max(victim.hitstunTimer, 0.6);
        victim.tumbleAngle = -dir * eased * Math.PI * 1.08;
      } else {
        // Phase 3: Crater Slam -> Drives opponent head-first into stone floor, shattering ground with 3.5s crater & red-white-blue geysers!
        attacker.americanSuplexPhase = 'slam';
        attacker.americanSuplexTimer = Math.max(0, t - 1.05);

        if (!this.americanSuplexGrab.slammed && t >= 1.12) {
          this.americanSuplexGrab.slammed = true;
          const slamX = clamp(
            attacker.x - dir * 86,
            ARENA.LEFT_WALL + 54,
            ARENA.RIGHT_WALL - 54
          );
          victim.x = slamX;
          victim.y = ARENA.FLOOR_Y;
          victim.grounded = true;
          victim.tumbleAngle = 0;

          this.triggerImpactFlash('freedom_invert', 3);
          this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
          this.soundQueue.push({ type: 'suplex_slam' });
          this.soundQueue.push({ type: 'stone_slam' });
          this.addShake(1.0, -dir, 1);

          this.spawnAmericanSuplexCrater(slamX);
          this.spawnStoneCrack('floor', slamX, ARENA.FLOOR_Y, 1.9, true, -dir as 1 | -1);
          this.spawnRockDebris(slamX, ARENA.FLOOR_Y - 4, 16, -dir as 1 | -1, 560, true);
          this.spawnShockwave(slamX, ARENA.FLOOR_Y - 6, 320, '#dc2626', 8, 0.38, 0.34, true);
          this.spawnShockwave(slamX, ARENA.FLOOR_Y - 6, 230, '#ffffff', 5.5, 0.3, 0.34, true);
          this.spawnShockwave(slamX, ARENA.FLOOR_Y - 6, 175, '#2563eb', 4.5, 0.26, 0.34, false);
          this.spawnSparkBurst(slamX, ARENA.FLOOR_Y - 8, 18, '#dc2626', 520, -Math.PI * 0.5, Math.PI * 0.7);
          this.spawnSparkBurst(slamX, ARENA.FLOOR_Y - 8, 12, '#3b82f6', 460, -Math.PI * 0.5, Math.PI * 0.65);

          this.applyHit(attacker, victim, {
            damage: COMBAT_TUNING.AMERICAN_SUPLEX_DAMAGE,
            knockbackX: -dir * 420,
            knockbackY: -470,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
            hitstop: 0.065,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: true, // Phase 1 already validated unblocked contact!
            impactX: slamX,
            impactY: ARENA.FLOOR_Y - 22,
            slashAngle: Math.PI * 0.5,
            accentColor: '#dc2626',
            hitSound: 'suplex_slam',
            allowParry: false,
          });
        } else if (this.americanSuplexGrab.slammed) {
          // Let victim fly/bounce naturally off the crater while attacker smoothly kips up!
          this.integrateFighterPhysics(victim, dt, true);
        }
      }

      this.updateVfx(dt, dt);
      const targetPlayer = computeSkeletonPose(this.player, this.worldTime);
      const targetDummy = computeSkeletonPose(this.dummy, this.worldTime);
      this.playerPose =
        this.player.fighterId === 'american'
          ? smoothSkeletonPose(this.playerPose, targetPlayer, dt, 24)
          : targetPlayer;
      this.dummyPose =
        this.dummy.fighterId === 'american'
          ? smoothSkeletonPose(this.dummyPose, targetDummy, dt, 24)
          : targetDummy;
      stepScarfVerlet(this.player.scarf, this.playerPose.neck.x, this.playerPose.neck.y, this.player.facing, this.worldTime, dt);
      if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
        stepScarfVerlet(this.dummy.scarf, this.dummyPose.neck.x, this.dummyPose.neck.y, this.dummy.facing, this.worldTime, dt);
      }

      if (t >= this.americanSuplexGrab.duration) {
        this.americanSuplexGrab.active = false;
        attacker.americanSuplexPhase = 'none';
        attacker.americanSuplexTimer = 0;
        attacker.action = 'idle';
        attacker.actionTime = 0;
        attacker.actionDuration = 0;
        attacker.recoveryTimer = 0.24;
      }

      this.updateCamera(dt);
      return;
    }

    // 0.82 Phase 11: Super Strength Base Skill 1 — > SKULL-CRUSHER KNEE Exact Contact X-Ray Grab!
    if (this.strengthKneeGrab.active) {
      const attacker = this.strengthKneeGrab.attackerSlot === 'player' ? this.player : this.dummy;
      const victim = this.strengthKneeGrab.victimSlot === 'player' ? this.player : this.dummy;
      this.strengthKneeGrab.timer = Math.min(
        this.strengthKneeGrab.duration,
        this.strengthKneeGrab.timer + dt
      );
      const t = this.strengthKneeGrab.timer;
      const dir = this.strengthKneeGrab.facing;
      const slowStart = 0.30;
      const slowEnd = slowStart + COMBAT_TUNING.STRENGTH_XRAY_SLOWMO_DURATION; // 0.45s exact slow-mo!
      const inSlowMo = t >= slowStart && t <= slowEnd;
      this.timeScale = inSlowMo ? 0.2 : 1;
      this.worldTime += dt * (inSlowMo ? 0.22 : 0.9);

      attacker.facing = dir;
      attacker.action = 'skill1';
      attacker.actionDuration = this.strengthKneeGrab.duration;
      attacker.actionTime = t;
      attacker.vx = 0;
      attacker.vy = 0;
      attacker.y = ARENA.FLOOR_Y;
      attacker.grounded = true;
      attacker.invulnTimer = Math.max(attacker.invulnTimer, 0.16);

      if (t < 0.86) {
        // Exact Limb-to-Body Contact Lock: hands clamp victim head, right knee buries directly into victim chest/skull!
        attacker.strengthPhase = 'knee_impact';
        attacker.strengthTimer = clamp(t / 0.86, 0, 1);
        this.ultDarkenAlpha = approach(this.ultDarkenAlpha, inSlowMo ? 0.82 : 0.35, dt * 7);

        victim.x = clamp(attacker.x + dir * 28, ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
        victim.y = ARENA.FLOOR_Y - (t >= slowStart ? 8 : 0);
        victim.vx = 0;
        victim.vy = 0;
        victim.grounded = t < slowStart;
        victim.facing = (-dir) as 1 | -1;
        victim.action = 'hurt';
        victim.actionTime = 0.08;
        victim.actionDuration = 1.1;
        victim.hitstunTimer = Math.max(victim.hitstunTimer, 0.8);
        victim.recoilDir = dir;
        victim.recoilStrength = t >= slowStart ? 1.5 : 0.45;
        victim.strengthHeavyGravity = true;

        const kneeImpactX = attacker.x + dir * 23;
        const kneeImpactY = victim.y - 60;

        if (t >= slowStart && t <= slowEnd + 0.05) {
          this.strengthXRay = {
            active: true,
            kind: 'knee_skull_rib',
            targetSlot: victim.slot,
            x: victim.x,
            y: victim.y - 62,
            impactX: kneeImpactX,
            impactY: kneeImpactY,
            fractureAngle: dir === 1 ? -0.45 : Math.PI + 0.45,
            facing: dir,
            progress: clamp((t - slowStart) / COMBAT_TUNING.STRENGTH_XRAY_SLOWMO_DURATION, 0, 1),
            life: 0.2,
            maxLife: 0.2,
            intensity: 1,
          };
        } else {
          this.strengthXRay.active = false;
        }

        if (!this.strengthKneeGrab.kneeHitDone && t >= slowStart + 0.02) {
          this.strengthKneeGrab.kneeHitDone = true;
          this.triggerImpactFlash('apex_bw', 2);
          this.soundQueue.push({ type: 'bone_crack' });
          this.soundQueue.push({ type: 'heavy_thud' });
          this.addShake(0.95, dir, -0.5);
          this.spawnShockwave(kneeImpactX, kneeImpactY, 210, '#ef4444', 5.5, 0.32, 1, true);
          this.spawnShockwave(kneeImpactX, kneeImpactY, 138, '#ffffff', 3.5, 0.24, 1, false);
          this.spawnBloodBurst(victim.x + dir * 4, victim.y - 64, dir, -0.42, true, true);
          this.spawnSparkBurst(kneeImpactX, kneeImpactY, 14, '#fca5a5', 440, dir === 1 ? -0.35 : Math.PI + 0.35, 1.2);
          this.applyHit(attacker, victim, {
            damage: COMBAT_TUNING.STRENGTH_KNEE_DAMAGE,
            knockbackX: 0,
            knockbackY: 0,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
            hitstop: 0,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: true, // Sprint phase already verified unblocked contact!
            impactX: kneeImpactX,
            impactY: kneeImpactY,
            slashAngle: -0.48,
            accentColor: '#ef4444',
            hitSound: 'bone_crack',
            allowParry: false,
          });
        }
      } else {
        // 0.86s–end: Steep upward airborne launch (vy=-950, vx=280*dir) -> 2600 px/s^2 head-first floor slam & crater bounce!
        this.strengthXRay.active = false;
        this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0, dt * 6);
        attacker.strengthPhase = 'knee_recover';
        attacker.strengthTimer = clamp((t - 0.86) / Math.max(0.1, this.strengthKneeGrab.duration - 0.86), 0, 1);

        if (!this.strengthKneeGrab.launchDone) {
          this.strengthKneeGrab.launchDone = true;
          this.soundQueue.push({ type: 'heavy_thud' });
          this.addShake(0.76, dir * 0.35, -0.75);
          victim.vx = dir * COMBAT_TUNING.STRENGTH_KNEE_LAUNCH_VX;
          victim.vy = COMBAT_TUNING.STRENGTH_KNEE_LAUNCH_VY;
          victim.grounded = false;
          victim.strengthHeavyGravity = true;
          victim.strengthKneeSlamPending = true;
          victim.recoilDir = dir;
          victim.tumbleAngle = dir * 0.42;
          victim.ragdollSpinVel = dir * 3.8;
          victim.hitstunTimer = Math.max(victim.hitstunTimer, 1.35);
          victim.actionDuration = Math.max(victim.actionDuration, victim.actionTime + 1.45);
          this.spawnShockwave(victim.x, victim.y - 44, 195, '#f8fafc', 5.2, 0.28, 0.85, true);
          this.spawnSparkBurst(victim.x, ARENA.FLOOR_Y - 4, 10, '#cbd5e1', 260, -Math.PI * 0.5, Math.PI * 0.65);
        }
        if (!victim.grounded && victim.strengthKneeSlamPending) {
          // Smoothly pitch victim head-first downward as they crest the apex and plunge toward the arena floor!
          const diveFrac = clamp((victim.vy + 420) / 1120, 0, 1);
          const targetDiveAngle = dir * (0.42 + diveFrac * (Math.PI * 0.94 - 0.42));
          victim.tumbleAngle = approach(victim.tumbleAngle, targetDiveAngle, 12 * dt);
        } else if (!victim.grounded) {
          victim.tumbleAngle += victim.ragdollSpinVel * dt;
        }
        this.integrateFighterPhysics(victim, dt, true);
      }

      this.updateVfx(dt * (inSlowMo ? 0.25 : 1), dt);
      const targetPlayer = computeSkeletonPose(this.player, this.worldTime);
      const targetDummy = computeSkeletonPose(this.dummy, this.worldTime);
      this.playerPose =
        this.player.fighterId === 'strength' || this.player.fighterId === 'american'
          ? smoothSkeletonPose(this.playerPose, targetPlayer, dt, 26)
          : targetPlayer;
      this.dummyPose =
        this.dummy.fighterId === 'strength' || this.dummy.fighterId === 'american'
          ? smoothSkeletonPose(this.dummyPose, targetDummy, dt, 26)
          : targetDummy;
      // Refresh exact knee contact coordinate for body-mapped fracture origin
      if (this.strengthXRay.active) {
        const atkPose = attacker.slot === 'player' ? this.playerPose : this.dummyPose;
        this.strengthXRay.impactX = atkPose.kneeR.x;
        this.strengthXRay.impactY = atkPose.kneeR.y;
      }
      stepScarfVerlet(this.player.scarf, this.playerPose.neck.x, this.playerPose.neck.y, this.player.facing, this.worldTime, dt);
      if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
        stepScarfVerlet(this.dummy.scarf, this.dummyPose.neck.x, this.dummyPose.neck.y, this.dummy.facing, this.worldTime, dt);
      }

      if (t >= this.strengthKneeGrab.duration) {
        this.strengthKneeGrab.active = false;
        this.strengthXRay.active = false;
        this.timeScale = 1;
        attacker.strengthPhase = 'none';
        attacker.strengthTimer = 0;
        attacker.action = 'idle';
        attacker.actionTime = 0;
        attacker.actionDuration = 0;
        attacker.recoveryTimer = 0.22;
      }

      this.updateCamera(dt);
      return;
    }

    // 0.84 Phase 11: Super Strength Awakened Skill 1 — > SAVAGE RAGDOLL (Exact Hand-Locked 3-Slam Overhead Whip & Arena Hurl)!
    if (this.strengthRagdoll.active) {
      const attacker = this.strengthRagdoll.attackerSlot === 'player' ? this.player : this.dummy;
      const victim = this.strengthRagdoll.victimSlot === 'player' ? this.player : this.dummy;
      this.strengthRagdoll.timer = Math.min(
        this.strengthRagdoll.duration,
        this.strengthRagdoll.timer + dt
      );
      const t = this.strengthRagdoll.timer;
      const dir = this.strengthRagdoll.facing;

      this.worldTime += dt * 0.95;
      attacker.facing = dir;
      attacker.action = 'skill1';
      attacker.actionDuration = this.strengthRagdoll.duration;
      attacker.actionTime = t;
      attacker.strengthPhase = 'ragdoll_slam';
      attacker.vx = 0;
      attacker.vy = 0;
      attacker.y = ARENA.FLOOR_Y;
      attacker.grounded = true;
      attacker.invulnTimer = Math.max(attacker.invulnTimer, 0.16);

      // Tick brief body-mapped bone-crack X-Ray flash
      if (this.strengthXRay.active) {
        this.strengthXRay.life -= dt;
        if (this.strengthXRay.life <= 0) this.strengthXRay.active = false;
      }

      if (!this.strengthRagdoll.hurlDone) {
        // Synchronized overhead whip angle shared 1:1 with rig.ts handR/handL!
        let whipAngle = 0;
        if (t < 0.65) {
          const p = clamp(t / 0.65, 0, 1);
          whipAngle = -0.05 + p * Math.PI * 1.05; // front -> overhead -> behind (Left)
        } else if (t < 1.45) {
          const p = clamp((t - 0.65) / 0.8, 0, 1);
          whipAngle = Math.PI - p * Math.PI; // behind -> overhead -> front (Right)
        } else if (t < 2.25) {
          const p = clamp((t - 1.45) / 0.8, 0, 1);
          whipAngle = p * Math.PI * 0.92; // front -> overhead -> heavy back/center slam
        } else {
          const p = clamp((t - 2.25) / 0.6, 0, 1);
          whipAngle = Math.PI * 0.92 - p * Math.PI * 0.78; // wind-up & whip forward across arena
        }
        attacker.strengthTimer = whipAngle;

        // Lock victim directly to Super Strength's gripping hand arc (zero desync!)
        const shoulderY = ARENA.FLOOR_Y - 62;
        const gripX = attacker.x + dir * Math.cos(whipAngle) * 44;
        const gripY = shoulderY - Math.sin(whipAngle) * 42;
        victim.x = clamp(gripX + dir * Math.cos(whipAngle) * 14, ARENA.LEFT_WALL + 26, ARENA.RIGHT_WALL - 26);
        victim.y = Math.min(ARENA.FLOOR_Y, Math.max(ARENA.FLOOR_Y - 110, gripY + 42));
        victim.vx = 0;
        victim.vy = 0;
        victim.grounded = victim.y >= ARENA.FLOOR_Y - 2;
        victim.action = 'hurt';
        victim.actionTime = 0.08;
        victim.actionDuration = 1.0;
        victim.hitstunTimer = Math.max(victim.hitstunTimer, 0.7);
        victim.tumbleAngle = dir * (whipAngle - Math.PI * 0.5);
        victim.strengthHeavyGravity = true;

        const slamBeats: { time: number; offset: number }[] = [
          { time: 0.65, offset: -dir * 54 },
          { time: 1.45, offset: dir * 54 },
          { time: 2.25, offset: -dir * 46 },
        ];
        for (let i = 0; i < slamBeats.length; i++) {
          if (this.strengthRagdoll.slamsDone === i && t >= slamBeats[i].time) {
            this.strengthRagdoll.slamsDone = i + 1;
            const slamX = clamp(attacker.x + slamBeats[i].offset, ARENA.LEFT_WALL + 44, ARENA.RIGHT_WALL - 44);
            victim.x = slamX;
            victim.y = ARENA.FLOOR_Y;
            this.soundQueue.push({ type: 'ragdoll_slam' });
            this.soundQueue.push({ type: 'bone_crack' });
            this.addShake(0.78 + i * 0.08, 0, 1);
            this.spawnStoneCrack('floor', slamX, ARENA.FLOOR_Y, 1.45 + i * 0.15, true, dir);
            this.spawnAmericanSuplexCrater(slamX);
            this.spawnRockDebris(slamX, ARENA.FLOOR_Y - 4, 10, dir, 460, true);
            this.spawnShockwave(slamX, ARENA.FLOOR_Y - 6, 200 + i * 30, '#ef4444', 5.5, 0.28, 0.34, true);
            this.spawnBloodBurst(slamX, ARENA.FLOOR_Y - 18, dir, Math.PI * 0.5, true, false);
            this.strengthXRay = {
              active: true,
              kind: 'ragdoll_crack',
              targetSlot: victim.slot,
              x: slamX,
              y: ARENA.FLOOR_Y - 36,
              impactX: slamX,
              impactY: ARENA.FLOOR_Y - 24,
              fractureAngle: 0,
              facing: dir,
              progress: 0.88,
              life: 0.26,
              maxLife: 0.26,
              intensity: 0.92,
            };
            this.applyHit(attacker, victim, {
              damage: COMBAT_TUNING.STRENGTH_RAGDOLL_SLAM_DAMAGE,
              knockbackX: 0,
              knockbackY: 0,
              energyGain: 0,
              hitstop: 0.04,
              isHeavy: true,
              isFinisher: false,
              piercesBlock: true,
              impactX: slamX,
              impactY: ARENA.FLOOR_Y - 18,
              slashAngle: Math.PI * 0.5,
              accentColor: '#f97316',
              hitSound: 'ragdoll_slam',
              allowParry: false,
            });
          }
        }

        if (t >= 2.85) {
          this.strengthRagdoll.hurlDone = true;
          this.soundQueue.push({ type: 'heavy_thud' });
          this.addShake(0.9, dir, -0.3);
          this.spawnShockwave(victim.x, victim.y - 48, 240, '#f97316', 6, 0.32, 0.8, true);
          this.applyHit(attacker, victim, {
            damage: COMBAT_TUNING.STRENGTH_RAGDOLL_HURL_DAMAGE,
            knockbackX: dir * 920,
            knockbackY: -440,
            energyGain: 0,
            hitstop: 0.055,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: true,
            impactX: victim.x,
            impactY: victim.y - 48,
            slashAngle: -0.22,
            accentColor: '#ef4444',
            hitSound: 'heavy_thud',
            allowParry: false,
          });
          victim.strengthHeavyGravity = true;
        }
      } else {
        this.integrateFighterPhysics(victim, dt, true);
      }

      this.updateVfx(dt, dt);
      const targetPlayer = computeSkeletonPose(this.player, this.worldTime);
      const targetDummy = computeSkeletonPose(this.dummy, this.worldTime);
      this.playerPose =
        this.player.fighterId === 'strength' || this.player.fighterId === 'american'
          ? smoothSkeletonPose(this.playerPose, targetPlayer, dt, 26)
          : targetPlayer;
      this.dummyPose =
        this.dummy.fighterId === 'strength' || this.dummy.fighterId === 'american'
          ? smoothSkeletonPose(this.dummyPose, targetDummy, dt, 26)
          : targetDummy;
      stepScarfVerlet(this.player.scarf, this.playerPose.neck.x, this.playerPose.neck.y, this.player.facing, this.worldTime, dt);
      if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
        stepScarfVerlet(this.dummy.scarf, this.dummyPose.neck.x, this.dummyPose.neck.y, this.dummy.facing, this.worldTime, dt);
      }

      if (t >= this.strengthRagdoll.duration) {
        this.strengthRagdoll.active = false;
        this.strengthXRay.active = false;
        attacker.strengthPhase = 'none';
        attacker.strengthTimer = 0;
        attacker.action = 'idle';
        attacker.actionTime = 0;
        attacker.actionDuration = 0;
        attacker.recoveryTimer = 0.24;
      }

      this.updateCamera(dt);
      return;
    }

    // 0.86 Phase 11 (Reworked 6.5s): Super Strength Awakened Skill 2 — > APEX DEVASTATION (PAUSES Awakening Timer!)
    // Act I (0.0s–2.2s): Airborne Rib-Shattering Knee (matched height, 0.45s slow-mo body-mapped rib X-Ray, 2400 px/s^2 descent)
    // Act II (2.2s–4.5s): Low-Angle Fist Coil 45px beside grounded staggering victim + close-up knuckle pressure rings & air tears
    // Act III (4.5s–6.5s): Step-in Direct Skull Impact (fistPos === victim.headPos), 3x B&W Impact Frames, 0.45s skull X-Ray, wall-splat launch!
    if (this.strengthDevastation.active) {
      const attacker = this.strengthDevastation.attackerSlot === 'player' ? this.player : this.dummy;
      const victim = this.strengthDevastation.victimSlot === 'player' ? this.player : this.dummy;
      this.strengthDevastation.timer = Math.min(
        this.strengthDevastation.duration,
        this.strengthDevastation.timer + dt
      );
      const t = this.strengthDevastation.timer;
      const dir = this.strengthDevastation.facing;
      const act1End = COMBAT_TUNING.STRENGTH_APEX_ACT1_END; // 2.2s
      const act2End = COMBAT_TUNING.STRENGTH_APEX_ACT2_END; // 4.5s
      const inAct1SlowMo = t >= 0.55 && t <= 1.0; // 0.45s exact slow-mo
      const inAct3SlowMo = t >= 4.94 && t <= 5.39; // 0.45s exact slow-mo
      const inSlowMo = inAct1SlowMo || inAct3SlowMo;
      this.timeScale = inSlowMo ? 0.2 : 1;
      this.worldTime += dt * (inSlowMo ? 0.22 : 0.92);

      attacker.facing = dir;
      attacker.action = 'skill2';
      attacker.actionDuration = this.strengthDevastation.duration;
      attacker.actionTime = t;
      attacker.invulnTimer = Math.max(attacker.invulnTimer, 0.2);

      // Keep safe room in front of anchor so victim always fits cleanly 45px beside attacker
      const safeAnchorX = clamp(this.strengthDevastation.anchorX, ARENA.LEFT_WALL + 80, ARENA.RIGHT_WALL - 80);
      this.strengthDevastation.anchorX = safeAnchorX;

      if (t < act1End) {
        // ACT I (0.0s–2.2s): Airborne Rib-Shattering Knee with realistic 2400 px/s^2 descent!
        attacker.strengthPhase = 'apex_kick';
        attacker.strengthTimer = clamp(t / act1End, 0, 1);
        this.ultDarkenAlpha = approach(this.ultDarkenAlpha, inAct1SlowMo ? 0.86 : 0.36, dt * 7);

        if (t < 1.0) {
          // Smooth upward leap matching victim's exact (x, y) height & exact knee-to-chest contact!
          const riseT = clamp(t / 0.55, 0, 1);
          const easeRise = 1 - Math.pow(1 - riseT, 3);
          attacker.x = safeAnchorX;
          attacker.y = ARENA.FLOOR_Y - easeRise * 102;
          attacker.vx = 0;
          attacker.vy = 0;
          attacker.grounded = attacker.y >= ARENA.FLOOR_Y - 2;

          // Lock victim directly onto Super Strength's driving right knee (exact 24px contact lock!)
          victim.x = clamp(attacker.x + dir * 24, ARENA.LEFT_WALL + 36, ARENA.RIGHT_WALL - 36);
          victim.y = attacker.y + 4;
          victim.vx = 0;
          victim.vy = 0;
          victim.grounded = false;
          victim.facing = (-dir) as 1 | -1;
          victim.action = 'hurt';
          victim.actionTime = 0.08;
          victim.actionDuration = 1.6;
          victim.hitstunTimer = Math.max(victim.hitstunTimer, 1.0);
          victim.recoilDir = dir;
          victim.recoilStrength = t >= 0.55 ? 1.65 : 0.55;
          victim.tumbleAngle = t >= 0.55 ? -dir * 0.24 : 0; // doubles over around knee!
          victim.strengthHeavyGravity = true;

          if (t >= 0.55) {
            this.strengthXRay = {
              active: true,
              kind: 'apex_ribs',
              targetSlot: victim.slot,
              x: victim.x,
              y: victim.y - 52,
              impactX: attacker.x + dir * 21,
              impactY: victim.y - 52,
              fractureAngle: dir === 1 ? -0.18 : Math.PI + 0.18,
              facing: dir,
              progress: clamp((t - 0.55) / COMBAT_TUNING.STRENGTH_XRAY_SLOWMO_DURATION, 0, 1),
              life: 0.2,
              maxLife: 0.2,
              intensity: 1,
            };
          }

          if (!this.strengthDevastation.kickHitDone && t >= 0.55) {
            this.strengthDevastation.kickHitDone = true;
            this.soundQueue.push({ type: 'bone_crack' });
            this.soundQueue.push({ type: 'heavy_thud' });
            this.addShake(0.95, dir, -0.35);
            this.spawnShockwave(victim.x, victim.y - 52, 220, '#ef4444', 5.5, 0.32, 1, true);
            this.spawnShockwave(victim.x, victim.y - 52, 140, '#ffffff', 3.5, 0.24, 1, false);
            // Victim doubles over spitting a realistic parabolic arc of crimson blood droplets!
            this.spawnBloodBurst(victim.x + dir * 4, victim.y - 68, dir, -0.25, true, true);
            this.spawnSparkBurst(victim.x, victim.y - 52, 14, '#ef4444', 440, dir === 1 ? 0 : Math.PI, 1.2);
            this.applyHit(attacker, victim, {
              damage: COMBAT_TUNING.STRENGTH_APEX_KICK_DAMAGE,
              knockbackX: 0,
              knockbackY: 0,
              energyGain: 0,
              hitstop: 0,
              isHeavy: true,
              isFinisher: false,
              piercesBlock: true,
              impactX: victim.x,
              impactY: victim.y - 52,
              slashAngle: -0.15,
              accentColor: '#ef4444',
              hitSound: 'bone_crack',
              allowParry: false,
            });
          }
        } else {
          // 1.00s–2.20s: Continuous 2400 px/s^2 gravity pulls both attacker & victim cleanly back to groundY!
          this.strengthXRay.active = false;
          const fallDt = dt;
          if (!attacker.grounded) {
            attacker.vy += COMBAT_TUNING.STRENGTH_GRAVITY * fallDt;
            attacker.y += attacker.vy * fallDt;
            if (attacker.y >= ARENA.FLOOR_Y) {
              attacker.y = ARENA.FLOOR_Y;
              attacker.vy = 0;
              attacker.grounded = true;
              this.soundQueue.push({ type: 'land' });
              this.spawnSparkBurst(attacker.x, ARENA.FLOOR_Y - 2, 10, '#cbd5e1', 210, -Math.PI * 0.5, Math.PI * 0.85);
            }
          }
          // Victim falls along realistic 2400 px/s^2 parabolic arc and lands 45px in front of Super Strength!
          const targetVictimX = clamp(safeAnchorX + dir * 45, ARENA.LEFT_WALL + 44, ARENA.RIGHT_WALL - 44);
          victim.x = approach(victim.x, targetVictimX, 95 * fallDt);
          if (!victim.grounded) {
            victim.vy += COMBAT_TUNING.STRENGTH_GRAVITY * fallDt;
            victim.y += victim.vy * fallDt;
            if (victim.y >= ARENA.FLOOR_Y) {
              victim.y = ARENA.FLOOR_Y;
              victim.vy = 0;
              victim.grounded = true;
              victim.tumbleAngle = 0;
              this.soundQueue.push({ type: 'stone_slam' });
              this.spawnSparkBurst(victim.x, ARENA.FLOOR_Y - 2, 12, '#cbd5e1', 240, -Math.PI * 0.5, Math.PI * 0.9);
            }
          }
          victim.vx = 0;
          victim.action = 'hurt';
          victim.actionTime = 0.14;
          victim.actionDuration = 1.6;
          victim.hitstunTimer = Math.max(victim.hitstunTimer, 1.0);
          victim.recoilStrength = 0.85;
        }
      } else if (t < act2End) {
        // ACT II (2.2s–4.5s): Super Strength lands firmly 45px beside grounded staggering victim, crouches low & coils right fist!
        const p2 = clamp((t - act1End) / (act2End - act1End), 0, 1);
        attacker.strengthPhase = 'apex_fist_coil';
        attacker.strengthTimer = p2;
        attacker.x = safeAnchorX;
        attacker.y = ARENA.FLOOR_Y;
        attacker.vx = 0;
        attacker.vy = 0;
        attacker.grounded = true;
        this.strengthXRay.active = false;
        this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.78, dt * 4);

        // Victim stays strictly grounded 45px beside Super Strength (NEVER floating mid-air!)
        victim.x = clamp(safeAnchorX + dir * 45, ARENA.LEFT_WALL + 44, ARENA.RIGHT_WALL - 44);
        victim.y = ARENA.FLOOR_Y;
        victim.vx = 0;
        victim.vy = 0;
        victim.grounded = true;
        victim.facing = (-dir) as 1 | -1;
        victim.action = 'hurt';
        victim.actionTime = 0.16;
        victim.actionDuration = 1.6;
        victim.hitstunTimer = Math.max(victim.hitstunTimer, 1.0);
        victim.tumbleAngle = 0;
        victim.recoilDir = dir;
        victim.recoilStrength = 0.72;

        // Spawn sleek knuckle-anchored spatial air-tear micro-cracks & thin white-crimson pressure rings directly around coiled handR!
        const atkPose = attacker.slot === 'player' ? this.playerPose : this.dummyPose;
        const knuckleX = atkPose.handR.x;
        const knuckleY = atkPose.handR.y;
        if (!this.strengthDevastation.airTearSpawned && t >= 2.75) {
          this.strengthDevastation.airTearSpawned = true;
          this.soundQueue.push({ type: 'air_tear' });
          this.addShake(0.45, dir, 0);
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2 + 0.25;
            this.spawnStrengthAirTear(
              knuckleX + Math.cos(ang) * 8,
              knuckleY + Math.sin(ang) * 8,
              ang,
              28 + (i % 3) * 10,
              i % 2 === 0 ? '#ffffff' : '#ef4444',
              1.65
            );
          }
          this.spawnShockwave(knuckleX, knuckleY, 72, '#ef4444', 2.2, 0.34, 1, true);
          this.spawnShockwave(knuckleX, knuckleY, 48, '#ffffff', 1.4, 0.26, 1, false);
        }
        if (t >= 3.55 && t < 3.62 && this.strengthDevastation.impactFramesFired === 0) {
          this.soundQueue.push({ type: 'air_tear' });
          this.spawnShockwave(knuckleX, knuckleY, 96, '#ef4444', 2.4, 0.28, 1, true);
          this.spawnShockwave(knuckleX, knuckleY, 64, '#ffffff', 1.5, 0.22, 1, false);
          for (let i = 0; i < 4; i++) {
            const ang = (i / 4) * Math.PI * 2 + 0.6;
            this.spawnStrengthAirTear(
              knuckleX + Math.cos(ang) * 6,
              knuckleY + Math.sin(ang) * 6,
              ang,
              34 + (i % 2) * 12,
              i % 2 === 0 ? '#ffffff' : '#ef4444',
              0.85
            );
          }
        }
        if (t >= 2.75 && this.rand() < dt * 14) {
          const ang = this.rand() * Math.PI * 2;
          const dist = 26 + this.rand() * 24;
          // Inward-pulling pressure particles converging right onto his coiled knuckles!
          this.spawnSpark(
            knuckleX + Math.cos(ang) * dist,
            knuckleY + Math.sin(ang) * dist,
            -Math.cos(ang) * 140,
            -Math.sin(ang) * 140,
            1.6,
            this.rand() < 0.55 ? '#ffffff' : '#ef4444',
            0.2,
            0.9,
            0,
            1.2
          );
        }
      } else {
        // ACT III (4.5s–6.5s): Step-in Direct Skull Impact (fistPos === victim.headPos) -> 3x B&W Impact Frames -> 0.45s Body-Mapped Skull X-Ray -> Violent Wall-Splat Launch!
        const p3 = clamp((t - act2End) / Math.max(0.01, this.strengthDevastation.duration - act2End), 0, 1);
        attacker.strengthPhase = 'apex_impact';
        attacker.strengthTimer = p3;
        attacker.y = ARENA.FLOOR_Y;
        attacker.vx = 0;
        attacker.vy = 0;
        attacker.grounded = true;
        this.ultDarkenAlpha = approach(this.ultDarkenAlpha, t < 5.39 ? 0.86 : 0, dt * 6);

        const victimGroundX = clamp(safeAnchorX + dir * 45, ARENA.LEFT_WALL + 44, ARENA.RIGHT_WALL - 44);

        if (t < 5.39) {
          // Step smoothly forward from safeAnchorX into exact fist-to-head contact (attacker advances ~18px so extended handR lands directly inside victim.head!)
          const stepT = clamp((t - act2End) / 0.30, 0, 1);
          const easeStep = 1 - Math.pow(1 - stepT, 3);
          attacker.x = safeAnchorX + dir * (easeStep * 18);
          victim.x = victimGroundX;
          victim.y = ARENA.FLOOR_Y;
          victim.vx = 0;
          victim.vy = 0;
          victim.grounded = true;
          victim.facing = (-dir) as 1 | -1;
          victim.action = 'hurt';
          victim.actionTime = 0.08;
          victim.actionDuration = 1.4;
          victim.hitstunTimer = Math.max(victim.hitstunTimer, 1.0);
          victim.recoilDir = dir;
          victim.recoilStrength = t >= 4.82 ? 1.55 : 0.72;
        }

        // Fire 3 stark black-and-white anime Impact Frames right on fist-to-skull contact (4.82s, 4.88s, 4.94s)
        const bwTimes = [4.82, 4.88, 4.94];
        for (let fIdx = 0; fIdx < bwTimes.length; fIdx++) {
          if (this.strengthDevastation.impactFramesFired === fIdx && t >= bwTimes[fIdx]) {
            this.strengthDevastation.impactFramesFired = fIdx + 1;
            this.triggerImpactFlash('apex_bw', 2);
            this.addShake(0.95, dir, 0);
          }
        }

        // Apply skull damage + directional crimson splatter right at 4.94s as 0.45s body-mapped Skull X-Ray begins!
        if (!this.strengthDevastation.skullHitDone && t >= 4.94) {
          this.strengthDevastation.skullHitDone = true;
          const vPose = victim.slot === 'player' ? this.playerPose : this.dummyPose;
          const headX = vPose.head.x;
          const headY = vPose.head.y;
          this.soundQueue.push({ type: 'apex_boom' });
          this.soundQueue.push({ type: 'bone_crack' });
          this.addShake(1.0, dir, -0.15);
          this.spawnStoneCrack('floor', attacker.x + dir * 24, ARENA.FLOOR_Y, 1.85, true, dir);
          this.spawnRockDebris(attacker.x + dir * 32, ARENA.FLOOR_Y - 4, 14, dir, 620, true);
          this.spawnShockwave(headX, headY, 340, '#ef4444', 6.5, 0.4, 0.85, true);
          this.spawnShockwave(headX, headY, 220, '#ffffff', 4.2, 0.3, 0.85, true);
          this.spawnKineticCone(headX - dir * 10, headY, dir === 1 ? 0 : Math.PI, 260, 108, '#ef4444', '#ffffff', 0.32);
          this.spawnBloodBurst(headX, headY, dir, -0.06, true, true);
          this.spawnSparkBurst(headX, headY, 20, '#ef4444', 620, dir === 1 ? 0 : Math.PI, 1.2);

          this.applyHit(attacker, victim, {
            damage: COMBAT_TUNING.STRENGTH_APEX_SKULL_DAMAGE,
            knockbackX: 0, // Held 0.45s for skull X-Ray before violent launch at t = 5.39s!
            knockbackY: 0,
            energyGain: 0,
            hitstop: 0,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: true,
            impactX: headX,
            impactY: headY,
            slashAngle: 0,
            accentColor: '#ef4444',
            hitSound: 'apex_boom',
            allowParry: false,
          });
        }

        if (t >= 4.94 && t < 5.39) {
          const vPose = victim.slot === 'player' ? this.playerPose : this.dummyPose;
          this.strengthXRay = {
            active: true,
            kind: 'apex_skull',
            targetSlot: victim.slot,
            x: vPose.head.x,
            y: vPose.head.y,
            impactX: vPose.head.x - dir * 7,
            impactY: vPose.head.y,
            fractureAngle: dir === 1 ? 0.06 : Math.PI - 0.06,
            facing: dir,
            progress: clamp((t - 4.94) / COMBAT_TUNING.STRENGTH_XRAY_SLOWMO_DURATION, 0, 1),
            life: 0.2,
            maxLife: 0.2,
            intensity: 1,
          };
        } else if (t >= 5.39) {
          if (this.strengthXRay.active) {
            this.strengthXRay.active = false;
            // Launch victim violently across arena into wall-splat under realistic 2400 px/s^2 gravity!
            victim.vx = dir * 1180;
            victim.vy = -360;
            victim.grounded = false;
            victim.strengthHeavyGravity = true;
            victim.ragdollSpinVel = dir * 15;
            victim.hitstunTimer = Math.max(victim.hitstunTimer, 0.9);
            this.spawnBloodBurst(victim.x, victim.y - 74, dir, -0.1, true, true);
          }
          this.integrateFighterPhysics(victim, dt, true);
          // Rising smoke off Super Strength's lowering fist
          if (this.rand() < dt * 12) {
            const atkPose = attacker.slot === 'player' ? this.playerPose : this.dummyPose;
            this.spawnSpark(
              atkPose.handR.x,
              atkPose.handR.y,
              (this.rand() - 0.5) * 30,
              -70 - this.rand() * 80,
              2.2,
              '#e2e8f0',
              0.38,
              0.94,
              -20,
              1.0
            );
          }
        }
      }

      this.updateVfx(dt * (inSlowMo ? 0.28 : 1), dt);
      const targetPlayer = computeSkeletonPose(this.player, this.worldTime);
      const targetDummy = computeSkeletonPose(this.dummy, this.worldTime);
      this.playerPose =
        this.player.fighterId === 'strength' || this.player.fighterId === 'american'
          ? smoothSkeletonPose(this.playerPose, targetPlayer, dt, 30)
          : targetPlayer;
      this.dummyPose =
        this.dummy.fighterId === 'strength' || this.dummy.fighterId === 'american'
          ? smoothSkeletonPose(this.dummyPose, targetDummy, dt, 30)
          : targetDummy;

      // Exact Limb-to-Body Contact Pin:
      // During Act III impact (4.80s–5.39s), pin attackerPose.handR directly onto victimPose.head (fistPos === victim.headPos)!
      if (t >= 4.80 && t < 5.39) {
        const atkPose = attacker.slot === 'player' ? this.playerPose : this.dummyPose;
        const vicPose = victim.slot === 'player' ? this.playerPose : this.dummyPose;
        const dxHead = vicPose.head.x - atkPose.handR.x;
        const dyHead = vicPose.head.y - atkPose.handR.y;
        // Shift attacker horizontally slightly if needed and lock right forearm/fist directly into victim's head!
        if (Math.abs(dxHead) > 1.5) {
          attacker.x = clamp(attacker.x + dxHead * 0.55, ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
        }
        atkPose.handR.x = vicPose.head.x - dir * 2;
        atkPose.handR.y = vicPose.head.y;
        atkPose.elbowR.x = (atkPose.shoulderR.x + atkPose.handR.x) * 0.5;
        atkPose.elbowR.y = (atkPose.shoulderR.y + atkPose.handR.y) * 0.5 + 3;
        if (this.strengthXRay.active && this.strengthXRay.kind === 'apex_skull') {
          this.strengthXRay.impactX = atkPose.handR.x;
          this.strengthXRay.impactY = atkPose.handR.y;
        }
      } else if (t >= 0.50 && t <= 1.0 && this.strengthXRay.active && this.strengthXRay.kind === 'apex_ribs') {
        const atkPose = attacker.slot === 'player' ? this.playerPose : this.dummyPose;
        const vicPose = victim.slot === 'player' ? this.playerPose : this.dummyPose;
        const chestX = (vicPose.neck.x + vicPose.hip.x) * 0.5;
        const chestY = (vicPose.neck.y + vicPose.hip.y) * 0.5;
        atkPose.kneeR.x = chestX - dir * 3;
        atkPose.kneeR.y = chestY;
        this.strengthXRay.impactX = atkPose.kneeR.x;
        this.strengthXRay.impactY = atkPose.kneeR.y;
      }

      stepScarfVerlet(this.player.scarf, this.playerPose.neck.x, this.playerPose.neck.y, this.player.facing, this.worldTime, dt);
      if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
        stepScarfVerlet(this.dummy.scarf, this.dummyPose.neck.x, this.dummyPose.neck.y, this.dummy.facing, this.worldTime, dt);
      }

      if (t >= this.strengthDevastation.duration) {
        this.strengthDevastation.active = false;
        this.strengthXRay.active = false;
        this.timeScale = 1;
        attacker.strengthPhase = 'none';
        attacker.strengthTimer = 0;
        attacker.action = 'idle';
        attacker.actionTime = 0;
        attacker.actionDuration = 0;
        attacker.recoveryTimer = 0.24;
      }

      this.updateCamera(dt);
      return;
    }

    // 0.88 Real Man Ult S2 & Enhanced Ult S2: Full-Screen "Z" Cutscene -> Arena Backlash Shockwave -> 0.6s Sniper Lock & BOOM!
    if (this.realManZFeed.active) {
      const zf = this.realManZFeed;
      const attacker = zf.owner === 'player' ? this.player : this.dummy;
      const victim = zf.victimSlot === 'player' ? this.player : this.dummy;
      const prevTimer = zf.timer;
      zf.timer = Math.min(zf.duration, zf.timer + dt);
      zf.scrollProgress = clamp(zf.timer / Math.max(0.1, zf.duration), 0, 1);

      const vicPose = victim.slot === 'player' ? this.playerPose : this.dummyPose;
      zf.targetHeadX = vicPose.head.x;
      zf.targetHeadY = vicPose.head.y;

      // Exact phase boundaries (Normal: 3.95s | Enhanced Dark Web Bounty: 6.75s)
      const feedEnd = 1.25;
      const tapEnd = 1.95;
      const commentEnd = zf.isSniperEnhanced ? 2.85 : 3.20;
      const slowMoEnd = zf.isSniperEnhanced ? 4.60 : 3.20;
      const backlashStart = slowMoEnd;
      const backlashHitAt = backlashStart + 0.28;
      const sniperSweepStart = zf.isSniperEnhanced ? 4.95 : 99;
      const sniperLockStart = sniperSweepStart + 0.35; // 5.30s
      const sniperBoomAt = sniperLockStart + 0.60; // 5.90s (exact 0.60s dead-center head lock!)

      if (zf.timer < feedEnd) {
        zf.fullscreenActive = true;
        zf.phase = 'feed_scroll';
        zf.phaseTimer = zf.timer;
        zf.slowMoActive = false;
        zf.laserLockActive = false;
      } else if (zf.timer < tapEnd) {
        zf.fullscreenActive = true;
        zf.phase = 'cursor_tap';
        zf.phaseTimer = zf.timer - feedEnd;
        zf.slowMoActive = false;
        if (prevTimer < feedEnd + 0.42 && zf.timer >= feedEnd + 0.42) {
          this.soundQueue.push({ type: 'phone_ping' });
        }
      } else if (zf.timer < commentEnd) {
        zf.fullscreenActive = true;
        zf.phase = 'comment_scroll';
        zf.phaseTimer = zf.timer - tapEnd;
        zf.slowMoActive = false;
        if (prevTimer < tapEnd + 0.25 && zf.timer >= tapEnd + 0.25) {
          this.soundQueue.push({ type: 'phone_ping' });
        }
      } else if (zf.isSniperEnhanced && zf.timer < slowMoEnd) {
        // Enhanced Ult S2: Dramatic 0.2x Slow-Mo Dark-Red Vignette & Heartbeat Pulse onto @Anonymous_99!
        zf.fullscreenActive = true;
        zf.phase = 'slowmo_bounty';
        zf.phaseTimer = zf.timer - commentEnd;
        zf.slowMoActive = true;
        const hbTimes = [0.02, 0.62, 1.22];
        for (let h = 0; h < hbTimes.length; h++) {
          if (zf.heartbeatCount === h && zf.phaseTimer >= hbTimes[h]) {
            zf.heartbeatCount = h + 1;
            this.soundQueue.push({ type: 'heartbeat_thump' });
          }
        }
      } else {
        // Phase 4: Return cleanly to live arena!
        zf.fullscreenActive = false;
        if (zf.timer < sniperSweepStart) {
          zf.phase = 'arena_backlash';
          zf.phaseTimer = zf.timer - backlashStart;
          zf.slowMoActive = false;
          zf.backlashWaveProgress = clamp(zf.phaseTimer / 0.28, 0, 1);

          // STRICT SYNC: Backlash damage, 75ms hitstop & 20s Viral Debuff trigger strictly when the dark-red "Z" shockwave slams onto the opponent!
          if (!zf.debuffApplied && zf.timer >= backlashHitAt) {
            zf.debuffApplied = true;
            victim.cancelledZDebuffTimer = COMBAT_TUNING.REALMAN_Z_DEBUFF_DURATION;
            victim.energy = Math.max(0, victim.energy - victim.maxEnergy * COMBAT_TUNING.REALMAN_Z_ULT_DRAIN_RATIO);
            if (victim.awakeningTimer > 0) {
              victim.awakeningTimer = Math.max(0, victim.awakeningTimer * (1 - COMBAT_TUNING.REALMAN_Z_ULT_DRAIN_RATIO));
            }
            this.soundQueue.push({ type: 'phone_ping' });
            this.soundQueue.push({ type: 'crowd_roar' });
            this.addShake(0.68, attacker.facing, 0);
            this.spawnShockwave(victim.x, victim.y - 62, 245, '#ef4444', 6.8, 0.34, 1, true);
            this.spawnSparkBurst(victim.x, victim.y - 64, 16, '#ef4444', 480, attacker.facing === 1 ? 0 : Math.PI, 1.4);
            this.spawnFloatingNumber(victim.x, victim.y - 124, 'CANCELLED ON "Z"! -50% ULT', '#ef4444', 1.4, true);
            this.applyHit(attacker, victim, {
              damage: COMBAT_TUNING.REALMAN_Z_POST_DAMAGE,
              knockbackX: attacker.facing * 85,
              knockbackY: 0,
              energyGain: 0,
              hitstop: 0.075,
              isHeavy: true,
              isFinisher: false,
              piercesBlock: true,
              impactX: victim.x,
              impactY: victim.y - 64,
              slashAngle: 0,
              accentColor: '#ef4444',
              hitSound: 'phone_ping',
              allowParry: false,
            });
            // Keep opponent staggered cleanly for the incoming sniper laser lock
            if (zf.isSniperEnhanced) {
              victim.hitstunTimer = Math.max(victim.hitstunTimer, 1.35);
            }
          }
        } else if (zf.isSniperEnhanced && zf.timer < sniperBoomAt) {
          // Enhanced Phase 4B: Red sniper laser sweeps across arena -> locks dead-center on head for exact 0.60s!
          zf.phase = 'sniper_sweep';
          zf.phaseTimer = zf.timer - sniperSweepStart;
          zf.laserSweepProgress = clamp(zf.phaseTimer / 0.35, 0, 1);
          const locked = zf.timer >= sniperLockStart;
          zf.laserLockActive = true;
          zf.slowMoActive = true;
          zf.laserLockTimer = locked ? clamp(zf.timer - sniperLockStart, 0, 0.6) : 0;
          if (prevTimer < sniperLockStart && zf.timer >= sniperLockStart) {
            this.soundQueue.push({ type: 'sniper_lock' });
            this.spawnFloatingNumber(victim.x, victim.y - 140, '🎯 LOCKED', '#ef4444', 1.34, true);
          }
          attacker.realManPhase = 'z_sniper_slowmo';
          attacker.realManTimer = clamp(zf.phaseTimer / (sniperBoomAt - sniperSweepStart), 0, 1);
          this.timeScale = 0.25;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.56, dt * 4.0);
        } else if (zf.isSniperEnhanced) {
          // Enhanced Phase 4C: Exact BOOM! Sniper Headshot Explosion Frame!
          zf.phase = 'sniper_boom';
          zf.phaseTimer = zf.timer - sniperBoomAt;
          zf.slowMoActive = false;
          this.timeScale = 1;
          this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0, dt * 5.0);
          if (!zf.shotFired) {
            zf.shotFired = true;
            zf.laserLockActive = false;
            attacker.realManPhase = 'z_sniper_boom';
            attacker.realManTimer = 0;
            this.soundQueue.push({ type: 'sniper_boom' });
            this.soundQueue.push({ type: 'heavy_thud' });
            this.triggerImpactFlash('apex_bw', 3);
            this.triggerRealManCameraFlash('full_white', 0.24, 'BOOM! 🎯');
            this.addShake(1.0, attacker.facing, -0.2);
            this.spawnShockwave(zf.targetHeadX, zf.targetHeadY, 370, '#ef4444', 9.8, 0.4, 1, true);
            this.spawnShockwave(zf.targetHeadX, zf.targetHeadY, 250, '#ffffff', 6.4, 0.28, 1, true);
            this.spawnSparkBurst(zf.targetHeadX, zf.targetHeadY, 22, '#ef4444', 720, attacker.facing === 1 ? 0 : Math.PI, 1.35);
            this.spawnFloatingNumber(zf.targetHeadX, zf.targetHeadY - 48, 'BOOM! 🎯', '#ef4444', 1.84, true);
            this.applyHit(attacker, victim, {
              damage: COMBAT_TUNING.REALMAN_Z_SNIPER_BONUS_DAMAGE,
              knockbackX: attacker.facing * 1480,
              knockbackY: -460,
              energyGain: 0,
              hitstop: 0.085,
              isHeavy: true,
              isFinisher: true,
              piercesBlock: true,
              impactX: zf.targetHeadX,
              impactY: zf.targetHeadY,
              slashAngle: 0,
              accentColor: '#ef4444',
              hitSound: 'sniper_boom',
              allowParry: false,
            });
          } else {
            attacker.realManTimer = clamp(zf.phaseTimer / Math.max(0.1, zf.duration - sniperBoomAt), 0, 1);
          }
        }
      }

      if (zf.timer >= zf.duration) {
        zf.active = false;
        zf.fullscreenActive = false;
        zf.slowMoActive = false;
        zf.laserLockActive = false;
        zf.laserLockTimer = 0;
        this.timeScale = 1;
        this.ultDarkenAlpha = 0;
      }

      // CONFIRMED PHASE 1 RULE: Freeze arena physics, AI, cooldowns & Awakening timer during full-screen "Z" feed & comment dive!
      if (zf.active && zf.fullscreenActive) {
        this.worldTime += dt;
        this.updateCamera(dt);
        return;
      }
    }

    // Queue BOTH P1 and Online Guest (P2) inputs even during hitstop (only when NOT in hitstun!)
    if (this.koSlowMoTimer <= 0 && this.player.hitstunTimer <= 0 && this.player.guardBrokenTimer <= 0) {
      if (playerInput.jumpJustPressed) this.player.jumpBufferTimer = 0.14;
      if (playerInput.attackJustPressed) this.player.attackBufferTimer = 0.22;
      if (playerInput.dashJustPressed) this.player.dashBufferTimer = 0.14;
      if (playerInput.skill1JustPressed) this.playerSkill1BufferTimer = 0.16;
      if (playerInput.skill2JustPressed) this.playerSkill2BufferTimer = 0.16;
    }
    if (
      isOnlineGuest &&
      this.koSlowMoTimer <= 0 &&
      this.dummy.hitstunTimer <= 0 &&
      this.dummy.guardBrokenTimer <= 0 &&
      this.dummy.action !== 'hurt'
    ) {
      if (rawLocalInput.jumpJustPressed) this.dummy.jumpBufferTimer = 0.14;
      if (rawLocalInput.attackJustPressed) this.dummy.attackBufferTimer = 0.22;
      if (rawLocalInput.dashJustPressed) this.dummy.dashBufferTimer = 0.14;
      if (rawLocalInput.skill1JustPressed) this.dummySkill1BufferTimer = 0.16;
      if (rawLocalInput.skill2JustPressed) this.dummySkill2BufferTimer = 0.16;
    }

    // 1. Hitstop freeze frames (real-time shake, post-FX decay & camera follow continue cleanly)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.tickFlashOnly(this.player, dt);
      this.tickFlashOnly(this.dummy, dt);
      this.updateCameraShake(dt);
      this.updatePostFx(dt);
      this.updateCamera(dt);
      return;
    }

    // 2. Dramatic KO Slow-Motion vs Snappy Combat Slow-Motion
    if (this.koSlowMoTimer > 0) {
      this.koSlowMoTimer = Math.max(0, this.koSlowMoTimer - dt);
      this.timeScale = COMBAT_TUNING.KO_SLOWMO_SCALE;
      if (this.koSlowMoTimer <= 0) {
        this.timeScale = 1;
        if (this.gameMode === 'bot' && this.bestOfRounds === 3) {
          if (this.winner === 'player') {
            this.playerRoundWins += 1;
          } else if (this.winner === 'bot') {
            this.opponentRoundWins += 1;
          }
          if (this.playerRoundWins < 2 && this.opponentRoundWins < 2) {
            this.startNextRound();
            return;
          }
        } else if (this.gameMode === 'survival' && this.winner === 'player') {
          this.startNextSurvivalWave();
          return;
        }
        this.phase = 'ko';
        return;
      }
    } else if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
      const remainingRatio =
        this.slowMoDuration > 0 ? this.slowMoTimer / this.slowMoDuration : 0;
      if (remainingRatio > 0.35) {
        this.timeScale = COMBAT_TUNING.SLOWMO_SCALE;
      } else {
        const ramp = 1 - remainingRatio / 0.35;
        this.timeScale = COMBAT_TUNING.SLOWMO_SCALE + (1 - COMBAT_TUNING.SLOWMO_SCALE) * ramp;
      }
      if (this.slowMoTimer <= 0) {
        this.timeScale = 1;
      }
    } else if (this.physicistScene.activeSkill !== 'none' && this.physicistScene.timeScaleOverride < 0.99) {
      this.timeScale = this.physicistScene.timeScaleOverride;
    } else if (this.realManZFeed.active && this.realManZFeed.slowMoActive) {
      this.timeScale = 0.25;
    } else {
      this.timeScale = 1;
    }

    const simDt = dt * this.timeScale;
    this.worldTime += simDt;
    if (this.roundBannerTimer > 0) {
      this.roundBannerTimer = Math.max(0, this.roundBannerTimer - dt);
      if (this.roundBannerTimer <= 0) this.roundBannerText = '';
    }
    if (this.koSlowMoTimer <= 0 && this.awakeningCutsceneTimer <= 0) {
      this.matchElapsedSec += dt;
    }

    // Fade TDL's camera-lens crack smoothly over the first 2.0s of resumed combat
    if (this.viewportCrackTimer > 0 && this.awakeningCutsceneTimer <= 0) {
      this.viewportCrackTimer = Math.max(0, this.viewportCrackTimer - dt);
    }

    this.debugHitboxes.length = 0;
    this.updateVfx(simDt, dt);
    this.tickFighterTimers(this.player, simDt, dt);
    this.tickFighterTimers(this.dummy, simDt, dt);
    // Clear any orphaned Rodeo mount state if the rider is no longer riding
    if (
      this.dummy.rodeoMountedBy === 'player' &&
      this.player.horsePhase !== 'rodeo_ride' &&
      this.player.horsePhase !== 'turbo_ride'
    ) {
      this.dummy.rodeoMountedBy = null;
    }
    if (
      this.player.rodeoMountedBy === 'opponent' &&
      this.dummy.horsePhase !== 'rodeo_ride' &&
      this.dummy.horsePhase !== 'turbo_ride'
    ) {
      this.player.rodeoMountedBy = null;
    }

    // Training Mode Auto-Loop Scheduler (repeats selected Dummy skill every 3.5s)
    if (
      this.gameMode === 'training' &&
      this.trainingAutoLoop &&
      this.awakeningCutsceneTimer <= 0 &&
      this.koSlowMoTimer <= 0
    ) {
      this.trainingAutoLoopTimer = Math.max(0, this.trainingAutoLoopTimer - simDt);
      const dummyIdleForLoop =
        !this.dummyForcedActive &&
        this.dummy.hitstunTimer <= 0 &&
        this.dummy.action !== 'hurt' &&
        !this.lockoutGrab.active &&
        !this.adminKernelPanic.active &&
        !this.americanSuplexGrab.active &&
        !this.strengthKneeGrab.active &&
        !this.strengthBulldozer.active &&
        !this.strengthRagdoll.active &&
        !this.strengthDevastation.active &&
        !this.realManZFeed.active &&
        !this.realManLambo.active;
      if (this.trainingAutoLoopTimer <= 0 && dummyIdleForLoop) {
        this.triggerDummyForcedSkill(this.trainingForcedSkillId);
        this.trainingAutoLoopTimer = COMBAT_TUNING.TRAINING_AUTO_LOOP_INTERVAL;
      }
    }

    // Decay combo counters
    if (this.comboTimer > 0) {
      this.comboTimer -= simDt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        this.comboDamage = 0;
      }
    }
    if (this.botComboTimer > 0) {
      this.botComboTimer -= simDt;
      if (this.botComboTimer <= 0) {
        this.botComboCount = 0;
        this.botComboDamage = 0;
      }
    }
    this.comboPulse = Math.max(0, this.comboPulse - dt * 5);

    this.prevPlayerPose = this.clonePose(this.playerPose);
    this.prevDummyPose = this.clonePose(this.dummyPose);

    // Update Player first; if Player hits Bot on this frame, Bot immediately enters hitstun BEFORE AI decides!
    this.playerSkill1BufferTimer = Math.max(0, this.playerSkill1BufferTimer - simDt);
    this.playerSkill2BufferTimer = Math.max(0, this.playerSkill2BufferTimer - simDt);
    this.dummySkill1BufferTimer = Math.max(0, this.dummySkill1BufferTimer - simDt);
    this.dummySkill2BufferTimer = Math.max(0, this.dummySkill2BufferTimer - simDt);
    const playerPhysLocked = isPhysicistActionLocked(this.physicistScene, this.player);
    const playerPhysVictim =
      this.physicistScene.activeSkill !== 'none' &&
      this.physicistScene.hitLanded &&
      !this.physicistScene.whiffed &&
      !this.physicistScene.blocked &&
      this.physicistScene.ownerSlot !== null &&
      this.physicistScene.ownerSlot !== this.player.slot &&
      !this.physicistScene.hitSet.has('s1_punch') &&
      !this.physicistScene.hitSet.has('s2_detonate') &&
      !this.physicistScene.hitSet.has('ult_s1_detonate') &&
      !this.physicistScene.hitSet.has('ult_s2_detonate') &&
      !this.physicistScene.hitSet.has('ult12_final_pop');
    if (playerPhysLocked || playerPhysVictim) {
      this.playerSkill1BufferTimer = 0;
      if (!canPhysicistBranchUlt12(this.physicistScene, this.player)) {
        this.playerSkill2BufferTimer = 0;
      }
    }
    const effectivePlayerInput =
      this.koSlowMoTimer > 0 || playerPhysVictim
        ? createEmptyInput()
        : playerPhysLocked
          ? {
              ...createEmptyInput(),
              skill2JustPressed:
                (playerInput.skill2JustPressed || this.playerSkill2BufferTimer > 0) &&
                canPhysicistBranchUlt12(this.physicistScene, this.player),
            }
          : {
              ...playerInput,
              skill1JustPressed: playerInput.skill1JustPressed || this.playerSkill1BufferTimer > 0,
              skill2JustPressed: playerInput.skill2JustPressed || this.playerSkill2BufferTimer > 0,
            };
    if (this.physicistScene.activeSkill !== 'none' && this.awakeningCutsceneTimer <= 0 && this.koSlowMoTimer <= 0) {
      this.updatePhysicistScene(dt);
    } else if (this.awakeningCutsceneTimer <= 0) {
      const ps = this.physicistScene;
      ps.chromaticKick = Math.max(0, ps.chromaticKick - dt * 2.5);
      if (ps.snapSpark.active) {
        ps.snapSpark.life -= dt;
        if (ps.snapSpark.life <= 0) ps.snapSpark.active = false;
      }
      for (let i = ps.formulas.length - 1; i >= 0; i--) {
        const m = ps.formulas[i];
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.life -= dt;
        const ratio = clamp(m.life / Math.max(0.01, m.maxLife), 0, 1);
        m.alpha = ratio < 0.4 ? (ratio / 0.4) * (ratio / 0.4) : 1;
        if (m.life <= 0) ps.formulas.splice(i, 1);
      }
    }
    this.updateCombatant(this.player, this.dummy, simDt, effectivePlayerInput);

    // If Player just triggered Awakening Cutscene, freeze Bot/Dummy immediately on this frame!
    if (this.awakeningCutsceneTimer <= 0) {
      const dummyRunningCombatPipeline =
        !this.dummy.isDummy ||
        this.dummyForcedActive ||
        this.dummyForcedPendingInput !== null ||
        this.trainingDummyBehavior === 'spam-m1' ||
        this.trainingDummyBehavior === 'ai-fight';

      if (!dummyRunningCombatPipeline) {
        this.updateTrainingDummy(simDt);
      } else {
        let oppInput = createEmptyInput();
        const canAct =
          this.koSlowMoTimer <= 0 &&
          this.dummy.hitstunTimer <= 0 &&
          this.dummy.guardBrokenTimer <= 0 &&
          this.dummy.suspendedTimer <= 0 &&
          this.dummy.action !== 'hurt';

        if (!this.dummy.isDummy) {
          if (this.gameMode === 'pvp') {
            if (this.pvpRole === 'guest') {
              if (canAct) {
                oppInput = rawLocalInput;
              }
            } else {
              if (canAct) {
                oppInput = { ...this.remoteGuestInput };
              }
              this.remoteGuestInput.jumpJustPressed = false;
              this.remoteGuestInput.blockJustPressed = false;
              this.remoteGuestInput.attackJustPressed = false;
              this.remoteGuestInput.dashJustPressed = false;
              this.remoteGuestInput.skill1JustPressed = false;
              this.remoteGuestInput.skill2JustPressed = false;
              this.remoteGuestInput.subSkillJustPressed = false;
              this.remoteGuestInput.ultimateJustPressed = false;
            }
          } else if (canAct) {
            oppInput = this.botBrain.decide(
              this.dummy,
              this.player,
              this.botDifficulty,
              this.projectiles,
              simDt,
              () => this.rand()
            );
          }
        } else if (this.dummyForcedPendingInput !== null) {
          oppInput = this.dummyForcedPendingInput;
          this.dummyForcedPendingInput = null;
        } else if (this.dummyForcedActive) {
          const readyForNextM1 =
            this.dummyForcedM1StepsLeft > 0 &&
            ((isM1Action(this.dummy.action) &&
              this.dummy.actionDuration > 0 &&
              this.dummy.actionTime / this.dummy.actionDuration >= 0.72) ||
              (this.dummy.action === 'idle' &&
                this.dummy.recoveryTimer <= 0 &&
                this.dummy.comboWindowTimer > 0));
          if (readyForNextM1) {
            oppInput.moveX = this.player.x >= this.dummy.x ? 1 : -1;
            oppInput.attackJustPressed = true;
            this.dummyForcedM1StepsLeft -= 1;
          } else if (
            this.dummyForcedM1StepsLeft <= 0 &&
            (this.dummy.action === 'idle' || this.dummy.action === 'block') &&
            this.dummy.recoveryTimer <= 0 &&
            this.dummy.hitstunTimer <= 0 &&
            this.dummy.americanCallInTimer <= 0 &&
            this.dummy.realManCombTimer <= 0 &&
            !this.realManGlassesDiscs.some((g) => g.active && g.owner === 'opponent') &&
            !(this.realManLambo.active && this.realManLambo.owner === 'opponent') &&
            !(this.realManZFeed.active && this.realManZFeed.owner === 'opponent') &&
            !this.lockoutGrab.active &&
            !this.adminKernelPanic.active &&
            !this.americanSuplexGrab.active &&
            !this.strengthKneeGrab.active &&
            !this.strengthBulldozer.active &&
            !this.strengthRagdoll.active &&
            !this.strengthDevastation.active &&
            this.dummy.horsePhase === 'none'
          ) {
            this.dummyForcedActive = false;
            if (this.trainingDummyBehavior === 'auto-block') {
              oppInput.blockHeld = true;
            }
          }
        } else if (this.trainingDummyBehavior === 'spam-m1') {
          if (canAct) {
            const dirToPlayer: 1 | -1 = this.player.x >= this.dummy.x ? 1 : -1;
            this.dummy.facing = dirToPlayer;
            const inSwing = isM1Action(this.dummy.action);
            const readyToChain =
              !inSwing ||
              (this.dummy.actionDuration > 0 &&
                this.dummy.actionTime / this.dummy.actionDuration >= 0.74);
            if (readyToChain && this.dummy.recoveryTimer <= 0) {
              oppInput.moveX = dirToPlayer;
              oppInput.attackJustPressed = true;
            }
          }
        } else if (this.trainingDummyBehavior === 'ai-fight') {
          if (canAct) {
            oppInput = this.botBrain.decide(
              this.dummy,
              this.player,
              this.botDifficulty,
              this.projectiles,
              simDt,
              () => this.rand()
            );
          }
        }

        if (canAct) {
          if (oppInput.jumpJustPressed) this.dummy.jumpBufferTimer = 0.14;
          if (oppInput.attackJustPressed) this.dummy.attackBufferTimer = 0.22;
          if (oppInput.dashJustPressed) this.dummy.dashBufferTimer = 0.14;
          if (oppInput.skill1JustPressed) this.dummySkill1BufferTimer = 0.16;
          if (oppInput.skill2JustPressed) this.dummySkill2BufferTimer = 0.16;
        }
        const effectiveOppInput =
          canAct && this.gameMode === 'pvp'
            ? {
                ...oppInput,
                skill1JustPressed: oppInput.skill1JustPressed || this.dummySkill1BufferTimer > 0,
                skill2JustPressed: oppInput.skill2JustPressed || this.dummySkill2BufferTimer > 0,
              }
            : oppInput;
        this.updateCombatant(this.dummy, this.player, simDt, effectiveOppInput);

        // Preserve Training Dummy self-healing after idle delay even during active Dummy behaviors
        if (this.dummy.isDummy) {
          if (this.dummy.hp < this.dummy.maxHp) {
            this.dummy.healDelayTimer -= simDt;
            if (this.dummy.healDelayTimer <= 0) {
              this.dummy.isHealing = true;
              this.dummy.hp = Math.min(
                this.dummy.maxHp,
                this.dummy.hp + COMBAT_TUNING.DUMMY_HEAL_RATE * simDt
              );
            } else {
              this.dummy.isHealing = false;
            }
          } else {
            this.dummy.isHealing = false;
          }
        }
      }

      if (this.awakeningCutsceneTimer <= 0) {
        this.updateCombatEntities(simDt);
      }
    }

    // Keep fighters from perfectly stacking on top of each other when both grounded & neutral
    this.resolveSoftBodySeparation(simDt);

    // Populate green hurtboxes & active red skill/projectile/grab hitboxes when Show Hitboxes is enabled
    if (this.gameMode === 'training' && this.trainingShowHitboxes) {
      this.collectDebugHitboxes();
    }

    const smoothPose = (f: FighterState, prevPose: SkeletonPose): SkeletonPose => {
      const target = computeSkeletonPose(f, this.worldTime);
      if (f.action === 'awaken') {
        return smoothSkeletonPose(prevPose, target, dt, 24);
      }
      const inStrikeSnap =
        (isM1Action(f.action) || f.action === 'skill1' || f.action === 'skill2' || f.action === 'subskill') &&
        f.actionDuration > 0 &&
        f.actionTime >= f.actionDuration * 0.25;
      const responsiveness = inStrikeSnap
        ? 29
        : isM1Action(f.action) || f.action === 'skill1' || f.action === 'skill2' || f.action === 'subskill'
          ? 24
          : 19;
      return smoothSkeletonPose(prevPose, target, dt, responsiveness);
    };

    this.playerPose = smoothPose(this.player, this.prevPlayerPose);
    this.dummyPose = smoothPose(this.dummy, this.prevDummyPose);

    this.emitMotionSmears(this.player, this.prevPlayerPose, this.playerPose);
    if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
      this.emitMotionSmears(this.dummy, this.prevDummyPose, this.dummyPose);
    }

    const scarfDt = Math.max(simDt, dt * 0.35);
    stepScarfVerlet(
      this.player.scarf,
      this.playerPose.neck.x,
      this.playerPose.neck.y,
      this.player.facing,
      this.worldTime,
      scarfDt
    );
    if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
      stepScarfVerlet(
        this.dummy.scarf,
        this.dummyPose.neck.x,
        this.dummyPose.neck.y,
        this.dummy.facing,
        this.worldTime,
        scarfDt
      );
    }

    this.updateCrimsonWallExecAmbient(dt);
    this.emitAfterimages(this.player, this.playerPose, simDt);
    if (!this.dummy.isDummy || this.trainingDummyUseFighterVisuals) {
      this.emitAfterimages(this.dummy, this.dummyPose, simDt);
    }

    // Smoothly fade ult darken when no cutscene or ultimate is active
    if (this.awakeningCutsceneTimer <= 0 && this.player.action !== 'ultimate' && this.dummy.action !== 'ultimate') {
      this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0, dt * 3.8);
    }

    this.reconcileRemotePeer(dt);
    this.updateCamera(dt);
  }

  private resolveSoftBodySeparation(dt: number): void {
    const a = this.player;
    const b = this.dummy;
    if (
      a.action === 'dash' ||
      b.action === 'dash' ||
      a.action === 'skill1' ||
      b.action === 'skill1' ||
      a.action === 'ultimate' ||
      b.action === 'ultimate'
    ) {
      return;
    }
    const dx = b.x - a.x;
    const dy = Math.abs(b.y - a.y);
    const minSep = 38;
    if (dy < 62 && Math.abs(dx) < minSep) {
      const pushDir = dx >= 0 ? 1 : -1;
      const overlap = minSep - Math.abs(dx);
      const shift = overlap * Math.min(1, dt * 16) * 0.5;
      a.x = clamp(a.x - pushDir * shift, ARENA.LEFT_WALL, ARENA.RIGHT_WALL);
      b.x = clamp(b.x + pushDir * shift, ARENA.LEFT_WALL, ARENA.RIGHT_WALL);
    }
  }

  private tickFlashOnly(f: FighterState, dt: number): void {
    f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);
    f.hitFlashCrimsonTimer = Math.max(0, f.hitFlashCrimsonTimer - dt);
    f.blockFlashTimer = Math.max(0, f.blockFlashTimer - dt);
    f.parryFlashTimer = Math.max(0, f.parryFlashTimer - dt);
  }

  private tickFighterTimers(f: FighterState, simDt: number, realDt: number): void {
    this.tickFlashOnly(f, realDt);
    f.invulnTimer = Math.max(0, f.invulnTimer - simDt);
    f.parryWindowTimer = Math.max(0, f.parryWindowTimer - simDt);
    f.staggerTimer = Math.max(0, f.staggerTimer - simDt);
    f.hitstunTimer = Math.max(0, f.hitstunTimer - simDt);
    f.slowTimer = Math.max(0, f.slowTimer - simDt);
    f.suspendedTimer = Math.max(0, f.suspendedTimer - simDt);
    f.barrageTimer = Math.max(0, f.barrageTimer - simDt);
    f.guardCooldown = Math.max(0, f.guardCooldown - simDt);
    f.wallSplatCooldown = Math.max(0, f.wallSplatCooldown - simDt);
    f.dashCooldown = Math.max(0, f.dashCooldown - simDt);
    f.skill1Cooldown = Math.max(0, f.skill1Cooldown - simDt);
    if (
      (f.crimsonWallExecPhase !== 'none' && f.crimsonWallExecPhase !== 'windup') ||
      (f.azureUltS2Phase !== 'none' && f.azureUltS2Phase !== 'windup')
    ) {
      f.skill2Cooldown = 10.0;
    } else {
      f.skill2Cooldown = Math.max(0, f.skill2Cooldown - simDt);
    }
    if (this.gameMode === 'training' && this.trainingNoCooldown) {
      f.dashCooldown = 0;
      f.skill1Cooldown = 0;
      f.skill2Cooldown = 0;
    }
    f.comboWindowTimer = Math.max(0, f.comboWindowTimer - simDt);
    f.lockoutWindowTimer = Math.max(0, f.lockoutWindowTimer - simDt);
    f.skillLockoutTimer = Math.max(0, f.skillLockoutTimer - simDt);
    f.adminTerminalFlash = Math.max(0, f.adminTerminalFlash - realDt);
    f.adminFirewallTimer = Math.max(0, f.adminFirewallTimer - simDt);
    f.adminFloatTimer = Math.max(0, f.adminFloatTimer - simDt);
    f.adminCursorStrikeTimer = Math.max(0, f.adminCursorStrikeTimer - realDt);
    if (f.americanCallInTimer > 0) {
      f.americanCallInTimer = Math.max(0, f.americanCallInTimer - simDt);
      if (f.americanCallInTimer <= 0) {
        f.americanCallInKind = 'none';
      }
    }
    if (f.fighterId === 'american') {
      const idleSpin = f.awakeningTimer > 0 ? 3.2 : 0;
      f.americanMinigunSpeed = approach(f.americanMinigunSpeed, idleSpin, simDt * 38);
      f.americanMinigunSpin += f.americanMinigunSpeed * simDt;
    }
    if (f.americanHomeRunTrailTimer > 0) {
      f.americanHomeRunTrailTimer = Math.max(0, f.americanHomeRunTrailTimer - simDt);
      if (this.rand() < simDt * 14) {
        const ringColor = this.rand() < 0.34 ? '#dc2626' : this.rand() < 0.68 ? '#ffffff' : '#2563eb';
        this.spawnShockwave(f.x, f.y - 48, 52 + this.rand() * 28, ringColor, 3, 0.24, 1, false);
        this.spawnSpark(
          f.x + (this.rand() - 0.5) * 20,
          f.y - 46 + (this.rand() - 0.5) * 20,
          -f.vx * 0.14 + (this.rand() - 0.5) * 70,
          -40 - this.rand() * 70,
          2.6,
          ringColor,
          0.3,
          0.93,
          120,
          1.8
        );
      }
    }
    if (f.adminSaveStateActive) {
      f.adminSaveStateTimer = Math.max(0, f.adminSaveStateTimer - simDt);
      if (f.adminSaveStateTimer <= 0) {
        f.adminSaveStateActive = false;
        f.adminSaveStateTimer = 0;
      }
    }
    f.superArmorTimer = Math.max(0, f.superArmorTimer - simDt);
    if (f.realManChainTimer > 0) {
      f.realManChainTimer = Math.max(0, f.realManChainTimer - simDt);
      if (f.realManChainTimer <= 0) {
        f.realManChainOpener = 'none';
      }
    }
    if (f.flashGlareStunTimer > 0) {
      f.flashGlareStunTimer = Math.max(0, f.flashGlareStunTimer - simDt);
      if (f.flashGlareStunTimer <= 0) {
        f.flashGlareSourceSlot = null;
      }
    }
    f.auraWalkDebuffTimer = Math.max(0, f.auraWalkDebuffTimer - simDt);
    f.cancelledZDebuffTimer = Math.max(0, f.cancelledZDebuffTimer - simDt);
    f.crowdDogpileTimer = Math.max(0, f.crowdDogpileTimer - simDt);
    f.crimsonPinnedTimer = Math.max(0, f.crimsonPinnedTimer - simDt);
    // Fighter #1 Crimson Air Special window & cooldown
    f.crimsonAirComboWindow = Math.max(0, f.crimsonAirComboWindow - simDt);
    f.crimsonSpecialCooldown = Math.max(0, f.crimsonSpecialCooldown - simDt);
    // Fighter #9 Horse timers & universal victim debuffs
    if (f.horseChainTimer > 0) {
      f.horseChainTimer = Math.max(0, f.horseChainTimer - simDt);
      if (f.horseChainTimer <= 0) {
        f.horseChainWindow = 'none';
      }
    }
    f.horseGlintTimer = Math.max(0, f.horseGlintTimer - realDt);
    f.gaggingStunTimer = Math.max(0, f.gaggingStunTimer - simDt);
    f.mudSlowTimer = Math.max(0, f.mudSlowTimer - simDt);
    // Horse Devolution timer ALWAYS ticks down smoothly in real combat time (never frozen waiting for damage)
    if (f.horseDevolutionTimer > 0) {
      f.horseDevolutionTimer = Math.max(0, f.horseDevolutionTimer - simDt);
    }
    f.horseRamCooldown = Math.max(0, f.horseRamCooldown - simDt);
    f.rodeoWallCrashCooldown = Math.max(0, f.rodeoWallCrashCooldown - simDt);
    f.horseWhipSwingTimer = Math.max(0, f.horseWhipSwingTimer - realDt);
    if (f.fighterId === 'horse' && f.awakeningTimer > 0 && this.awakeningCutsceneTimer <= 0) {
      f.horseSunglassesOn = true;
    }
    if (f.fighterId === 'strength') {
      const targetAdr = f.awakeningTimer > 0 ? 1 : 0;
      f.strengthAdrenalineLevel = approach(f.strengthAdrenalineLevel, targetAdr, simDt * 1.8);
      // Curling pressurized air-vapor off clenched fists (white in Base, crimson-white steam in Awakened)
      if (this.rand() < simDt * (f.awakeningTimer > 0 ? 10 : 6.5)) {
        const pose = f.slot === 'player' ? this.playerPose : this.dummyPose;
        const fist = this.rand() < 0.5 ? pose.handR : pose.handL;
        this.spawnSpark(
          fist.x + (this.rand() - 0.5) * 6,
          fist.y + (this.rand() - 0.5) * 6,
          (this.rand() - 0.5) * 24 - f.vx * 0.08,
          -45 - this.rand() * 55,
          2.2,
          f.awakeningTimer > 0 ? (this.rand() < 0.45 ? '#fca5a5' : '#f8fafc') : '#f1f5f9',
          0.36,
          0.93,
          -25,
          1.1
        );
      }
    }
    f.jumpBufferTimer = Math.max(0, f.jumpBufferTimer - realDt);
    f.attackBufferTimer = Math.max(0, f.attackBufferTimer - realDt);
    f.dashBufferTimer = Math.max(0, f.dashBufferTimer - realDt);

    const infiniteAwakenLocked =
      this.gameMode === 'training' && this.trainingInfiniteAwakening;
    if (infiniteAwakenLocked) {
      f.energy = f.maxEnergy;
      if (f.awakeningTimer > 0) {
        f.awakeningTimer = COMBAT_TUNING.AWAKENING_DURATION;
      }
    }

    const lockoutPausedForThisFighter =
      infiniteAwakenLocked ||
      (this.lockoutGrab.active && this.lockoutGrab.attackerSlot === f.slot) ||
      (this.americanSuplexGrab.active && this.americanSuplexGrab.attackerSlot === f.slot) ||
      (this.strengthDevastation.active && this.strengthDevastation.attackerSlot === f.slot) ||
      (this.realManZFeed.active && this.realManZFeed.owner === f.slot) ||
      (f.fighterId === 'realman' &&
        (f.realManPhase === 'stampede_summon' ||
          f.realManPhase === 'stampede_drive' ||
          f.realManPhase === 'stampede_return' ||
          f.realManPhase === 'stampede_exit' ||
          f.realManPhase === 'dogpile_parry' ||
          f.realManPhase === 'dogpile_mob' ||
          f.realManPhase === 'z_photo' ||
          f.realManPhase === 'z_feed' ||
          f.realManPhase === 'z_sniper_slowmo' ||
          f.realManPhase === 'z_sniper_boom')) ||
      (f.fighterId === 'horse' &&
        (f.horsePhase === 'rodeo_leap' ||
          f.horsePhase === 'rodeo_ride' ||
          f.horsePhase === 'rodeo_dismount' ||
          f.horsePhase === 'devolve_rear' ||
          f.horsePhase === 'devolve_neigh' ||
          f.horsePhase === 'devolve_aura' ||
          f.horsePhase === 'kamikaze_backflip' ||
          f.horsePhase === 'kamikaze_slowmo' ||
          f.horsePhase === 'kamikaze_crash' ||
          f.horsePhase === 'kamikaze_pose' ||
          f.horsePhase === 'turbo_leap' ||
          f.horsePhase === 'turbo_ride' ||
          f.horsePhase === 'turbo_dismount'));
    const physicistUltPaused =
      this.physicistScene.activeSkill !== 'none' &&
      this.physicistScene.ownerSlot === f.slot &&
      (this.physicistScene.activeSkill === 'ult_s1' ||
        this.physicistScene.activeSkill === 'ult_s2' ||
        this.physicistScene.activeSkill === 'ult_chain_12');
    const crimsonWallExecPaused =
      f.crimsonWallExecPhase !== 'none' && f.crimsonWallExecPhase !== 'windup' && f.crimsonWallExecPhase !== 'throw';
    const azureUltS2Paused =
      f.azureUltS2Phase !== 'none' && f.azureUltS2Phase !== 'windup';
    if (f.awakeningTimer > 0 && this.awakeningCutsceneTimer <= 0 && !lockoutPausedForThisFighter && !physicistUltPaused && !crimsonWallExecPaused && !azureUltS2Paused) {
      f.awakeningTimer = Math.max(0, f.awakeningTimer - simDt);
      f.energy = (f.awakeningTimer / COMBAT_TUNING.AWAKENING_DURATION) * f.maxEnergy;
      if (f.awakeningTimer <= 0) {
        f.energy = 0;
        f.awakeningDashStep = 0;
        f.barrageShotsLeft = 0;
        f.barrageTimer = 0;
        f.glitchStepsLeft = 0;
        f.glitchStepTimer = 0;
        f.lockoutWindowTimer = 0;
        f.adminLockoutDashActive = false;
        f.adminRmBeamFired = false;
        f.adminSaveStateActive = false;
        f.adminSaveStateTimer = 0;
        f.americanMinigunSpeed = 0;
        f.americanCallInTimer = 0;
        f.americanCallInKind = 'none';
        f.strengthPhase = 'none';
        f.strengthTimer = 0;
        f.realManPhase = 'none';
        f.realManTimer = 0;
        f.realManChainOpener = 'none';
        f.realManChainTimer = 0;
        f.realManCounterArmed = false;
        f.realManSunglassesOff = false;
        f.realManPhoneInHand = false;
        f.realManSmokeVanished = false;
        f.realManPeaceSign = false;
        f.realManGlarePull = false;
        f.crimsonSpecialPhase = 'none';
      f.crimsonSpecialTimer = 0;
      f.crimsonAirComboWindow = 0;
      f.crimsonSpecialCooldown = 0;
      f.horsePhase = 'none';
        f.horseTimer = 0;
        f.horseChainWindow = 'none';
        f.horseChainTimer = 0;
        f.horseSunglassesOn = false;
        f.horseBottleVisible = false;
        f.horseWhipVisible = false;
        f.horseRearTowardsOpp = false;
        f.horseSomersaultAngle = 0;
      }
    }

    // Phase 7: TDL Awakened Vira-Blade Stacking Corruption Burn (2.0s refresh, up to 3x stacks, non-stun-locking chip ticks)
    if (f.corruptionTimer > 0 && this.awakeningCutsceneTimer <= 0 && this.koSlowMoTimer <= 0) {
      f.corruptionTimer = Math.max(0, f.corruptionTimer - simDt);
      f.corruptionTickTimer -= simDt;
      if (f.corruptionTickTimer <= 0 && f.corruptionStacks > 0) {
        f.corruptionTickTimer = COMBAT_TUNING.TDL_CORRUPTION_TICK_INTERVAL;
        const tickDmg = COMBAT_TUNING.TDL_CORRUPTION_TICK_DAMAGE * f.corruptionStacks;
        this.applyLethalSafeDamage(f, tickDmg);
        f.hitFlashCrimsonTimer = Math.max(f.hitFlashCrimsonTimer, 0.08);
        f.healDelayTimer = COMBAT_TUNING.DUMMY_HEAL_DELAY;
        f.isHealing = false;
        this.spawnSparkBurst(f.x, f.y - 54, 4 + f.corruptionStacks * 2, '#ff1744', 240, -Math.PI * 0.5, Math.PI * 2);
        this.spawnFloatingNumber(
          f.x + (this.rand() - 0.5) * 28,
          f.y - 78,
          `${tickDmg}`,
          '#ff1744',
          0.92,
          false
        );
        if (this.isLethalBattleMode() && !f.isDummy && f.hp <= 0) {
          const attacker = f.slot === 'player' ? this.dummy : this.player;
          const knockDir: 1 | -1 = f.x >= attacker.x ? 1 : -1;
          this.winner = attacker.slot === 'player' ? 'player' : 'bot';
          this.koSlowMoTimer = COMBAT_TUNING.KO_SLOWMO_DURATION;
          this.slowMoTimer = 0;
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.095);
          this.triggerImpactFlash('crimson_black');
          this.addShake(1.0, knockDir, -0.4);
          this.soundQueue.push({ type: 'ko_boom' });

          f.action = 'hurt';
          f.actionTime = 0;
          f.vx = knockDir * 680;
          f.vy = -510;
          f.grounded = false;
          f.actionDuration = 1.4;
          f.hitstunTimer = 1.4;
          f.ragdollSpinVel = knockDir * 15;

          this.spawnShockwave(f.x, f.y - 54, 300, '#ff1744', 8, 0.36, 1, true);
          this.spawnShockwave(f.x, f.y - 54, 195, '#ffffff', 5, 0.28, 1, true);
          this.spawnSparkBurst(f.x, f.y - 54, 22, '#ff1744', 600, -Math.PI * 0.5, Math.PI * 2);
          this.spawnFloatingNumber(f.x, f.y - 104, 'K.O.!', '#FF2A4B', 1.75, true);
        }
      }
      if (f.corruptionTimer <= 0) {
        f.corruptionStacks = 0;
        f.corruptionTickTimer = 0;
      }
    }

    if (f.guardBrokenTimer > 0) {
      f.guardBrokenTimer = Math.max(0, f.guardBrokenTimer - simDt);
      if (f.guardBrokenTimer <= 0) {
        f.guardStamina = f.maxGuardStamina;
      }
    } else if (f.action !== 'block' && f.guardCooldown <= 0) {
      f.guardStamina = Math.min(
        f.maxGuardStamina,
        f.guardStamina + COMBAT_TUNING.GUARD_REGEN_PER_SEC * simDt
      );
    }

    if (f.recoveryTimer > 0) {
      f.recoveryTimer = Math.max(0, f.recoveryTimer - simDt);
      if (f.recoveryTimer <= 0) {
        f.finisherRecoveryActive = false;
      }
    }

    if (f.comboWindowTimer <= 0 && !isM1Action(f.action)) {
      f.comboStep = 0;
    }

    f.squashX = approach(f.squashX, 1, simDt * 6.5);
    f.squashY = approach(f.squashY, 1, simDt * 6.5);

    if (f.ghostHp > f.hp) {
      f.ghostHp = approach(f.ghostHp, f.hp, simDt * 240);
    } else {
      f.ghostHp = f.hp;
    }
  }

  private isFighterQuadrupedForm(f: FighterState): boolean {
    if (f.horseDevolutionTimer > 0) return true;
    if (f.fighterId !== 'horse') return false;
    if (
      this.awakeningCutsceneTimer > 0 &&
      this.awakeningCutsceneSlot === f.slot &&
      this.awakeningCutsceneElapsed >= 5.0
    ) {
      return false;
    }
    return f.awakeningTimer <= 0;
  }

  private emitAfterimages(f: FighterState, pose: SkeletonPose, simDt: number): void {
    if (f.fighterId === 'realman' && f.realManSmokeVanished) return;
    if (this.isFighterQuadrupedForm(f)) return;
    const profile = getFighterProfile(f.fighterId);
    const isAwakenedRush =
      f.awakeningTimer > 0 &&
      isM1Action(f.action) &&
      (f.fighterId === 'azure' ||
        f.fighterId === 'crimson' ||
        f.fighterId === 'tdl' ||
        f.fighterId === 'admin');
    if (
      (f.action === 'dash' && f.actionTime >= f.actionDuration * 0.2) ||
      f.action === 'skill1' ||
      (f.action === 'skill2' && f.actionTime >= f.actionDuration * 0.14) ||
      isAwakenedRush
    ) {
      f.afterimageSpawnTimer -= simDt;
      if (f.afterimageSpawnTimer <= 0) {
        this.spawnAfterimage(
          pose,
          f.fighterId,
          f.awakeningTimer > 0 || f.action === 'skill1'
            ? profile.awakening.auraColor
            : profile.theme.afterimage,
          isAwakenedRush ? 0.14 : 0.16
        );
        f.afterimageSpawnTimer = isAwakenedRush ? 0.028 : 0.032;
      }
    }
  }

  private emitMotionSmears(
    f: FighterState,
    prevPose: SkeletonPose,
    currPose: SkeletonPose
  ): void {
    if (f.fighterId === 'realman' && f.realManSmokeVanished) return;
    if (this.isFighterQuadrupedForm(f)) return;
    const isAttacking =
      isM1Action(f.action) ||
      f.action === 'skill1' ||
      f.action === 'skill2' ||
      f.action === 'ultimate';
    const isFastDash = f.action === 'dash' && f.dashBurstLaunched;
    if (!isAttacking && !isFastDash) return;

    const profile = getFighterProfile(f.fighterId);
    if (f.fighterId === 'tdl') {
      if (f.awakeningTimer > 0) {
        // Single right-arm Vira-Blade motion-blur smear wedge!
        const pT = prevPose.swordTip;
        const cT = currPose.swordTip;
        const pB = prevPose.swordBase;
        const cB = currPose.swordBase;
        if (Math.hypot(cT.x - pT.x, cT.y - pT.y) > (isAttacking ? 11 : 22)) {
          this.spawnSmearWedge(
            pB.x,
            pB.y,
            pT.x,
            pT.y,
            cT.x,
            cT.y,
            cB.x,
            cB.y,
            '#ff0022',
            '#ffe4e6',
            0.13
          );
        }
      } else {
        const checkTdlLimb = (
          pRoot: { x: number; y: number },
          cRoot: { x: number; y: number },
          pEnd: { x: number; y: number },
          cEnd: { x: number; y: number },
          threshold: number
        ) => {
          if (Math.hypot(cEnd.x - pEnd.x, cEnd.y - pEnd.y) > threshold) {
            this.spawnSmearWedge(
              pRoot.x,
              pRoot.y,
              pEnd.x,
              pEnd.y,
              cEnd.x,
              cEnd.y,
              cRoot.x,
              cRoot.y,
              '#ff001a',
              '#fda4af',
              0.115
            );
          }
        };
        checkTdlLimb(prevPose.elbowR, currPose.elbowR, prevPose.handR, currPose.handR, 12);
        checkTdlLimb(prevPose.elbowL, currPose.elbowL, prevPose.handL, currPose.handL, 12);
        checkTdlLimb(prevPose.kneeR, currPose.kneeR, prevPose.footR, currPose.footR, 14);
      }
      return;
    }

    if (f.fighterId === 'admin') {
      if (f.awakeningTimer > 0 && currPose.hasSword && prevPose.hasSword) {
        const pT = prevPose.swordTip;
        const cT = currPose.swordTip;
        const pB = prevPose.swordBase;
        const cB = currPose.swordBase;
        if (Math.hypot(cT.x - pT.x, cT.y - pT.y) > (isAttacking ? 11 : 22)) {
          this.spawnSmearWedge(
            pB.x,
            pB.y,
            pT.x,
            pT.y,
            cT.x,
            cT.y,
            cB.x,
            cB.y,
            '#00ff66',
            '#ecfdf5',
            0.13
          );
        }
      } else {
        const checkAdminLimb = (
          pRoot: { x: number; y: number },
          cRoot: { x: number; y: number },
          pEnd: { x: number; y: number },
          cEnd: { x: number; y: number },
          threshold: number
        ) => {
          if (Math.hypot(cEnd.x - pEnd.x, cEnd.y - pEnd.y) > threshold) {
            this.spawnSmearWedge(
              pRoot.x,
              pRoot.y,
              pEnd.x,
              pEnd.y,
              cEnd.x,
              cEnd.y,
              cRoot.x,
              cRoot.y,
              '#00ff66',
              '#a7f3d0',
              0.115
            );
          }
        };
        checkAdminLimb(prevPose.elbowR, currPose.elbowR, prevPose.handR, currPose.handR, 12);
        checkAdminLimb(prevPose.elbowL, currPose.elbowL, prevPose.handL, currPose.handL, 12);
        checkAdminLimb(prevPose.kneeR, currPose.kneeR, prevPose.footR, currPose.footR, 14);
      }
      return;
    }

    if (currPose.hasSword && prevPose.hasSword) {
      const pT = prevPose.swordTip;
      const cT = currPose.swordTip;
      const pB = prevPose.swordBase;
      const cB = currPose.swordBase;
      const tipDist = Math.hypot(cT.x - pT.x, cT.y - pT.y);
      if (tipDist > (isAttacking ? 12 : 24)) {
        this.spawnSmearWedge(
          pB.x,
          pB.y,
          pT.x,
          pT.y,
          cT.x,
          cT.y,
          cB.x,
          cB.y,
          profile.theme.glow,
          f.fighterId === 'void' ? '#f5d0fe' : '#ffffff',
          0.12
        );
      }

      if (f.fighterId === 'void' && f.awakeningTimer > 0 && isAttacking) {
        // Awakened Eclipse Halberd twin-end smear
        const pOT = prevPose.offhandTip;
        const cOT = currPose.offhandTip;
        const pOB = prevPose.offhandBase;
        const cOB = currPose.offhandBase;
        if (Math.hypot(cOT.x - pOT.x, cOT.y - pOT.y) > 13) {
          this.spawnSmearWedge(
            pOB.x,
            pOB.y,
            pOT.x,
            pOT.y,
            cOT.x,
            cOT.y,
            cOB.x,
            cOB.y,
            '#9333ea',
            '#fda4af',
            0.115
          );
        }
      }
    } else if (f.fighterId === 'azure') {
      const checkLimb = (
        pRoot: { x: number; y: number },
        cRoot: { x: number; y: number },
        pEnd: { x: number; y: number },
        cEnd: { x: number; y: number },
        threshold: number
      ) => {
        if (Math.hypot(cEnd.x - pEnd.x, cEnd.y - pEnd.y) > threshold) {
          this.spawnSmearWedge(
            pRoot.x,
            pRoot.y,
            pEnd.x,
            pEnd.y,
            cEnd.x,
            cEnd.y,
            cRoot.x,
            cRoot.y,
            '#0ea5e9',
            '#e0f2fe',
            0.11
          );
        }
      };
      checkLimb(prevPose.elbowR, currPose.elbowR, prevPose.handR, currPose.handR, 12);
      checkLimb(prevPose.elbowL, currPose.elbowL, prevPose.handL, currPose.handL, 12);
      checkLimb(prevPose.kneeR, currPose.kneeR, prevPose.footR, currPose.footR, 14);
      return;
    }

    const prevHand = prevPose.handR;
    const currHand = currPose.handR;
    if ((isFastDash || isAttacking) && Math.hypot(currHand.x - prevHand.x, currHand.y - prevHand.y) > 16) {
      this.spawnSmearWedge(
        prevPose.elbowR.x,
        prevPose.elbowR.y,
        prevHand.x,
        prevHand.y,
        currHand.x,
        currHand.y,
        currPose.elbowR.x,
        currPose.elbowR.y,
        profile.theme.primary,
        profile.theme.bright,
        0.1
      );
    }
  }

  private updateCombatant(
    f: FighterState,
    opp: FighterState,
    dt: number,
    input: InputState
  ): void {
    const profile = getFighterProfile(f.fighterId);
    const awakenedSpeedMult =
      f.fighterId === 'azure' && f.awakeningTimer > 0
        ? COMBAT_TUNING.AZURE_AWAKENED_SPEED_MULT
        : 1;
    const slowMult = f.slowTimer > 0 ? COMBAT_TUNING.VOID_PULL_SLOW_MULT : 1;
    const auraWalkSlowMult =
      f.auraWalkDebuffTimer > 0 ? COMBAT_TUNING.REALMAN_AURA_WALK_SPEED_MULT : 1;
    const cancelledZSlowMult =
      f.cancelledZDebuffTimer > 0 ? COMBAT_TUNING.REALMAN_Z_SPEED_MULT : 1;
    const mudSlowMult = f.mudSlowTimer > 0 ? COMBAT_TUNING.HORSE_MUD_SLOW_MULT : 1;
    const moveSpeed =
      COMBAT_TUNING.MOVE_SPEED *
      profile.moveSpeedMult *
      awakenedSpeedMult *
      slowMult *
      auraWalkSlowMult *
      cancelledZSlowMult *
      mudSlowMult;

    // 1. Awakening Cutscene / Ultimate priority
    if (f.action === 'awaken') return;

    // 1.25 THE PHYSICIST Strict Action Lockout & Cutscene Victim Lock (ZERO overlapping skill bugs)
    if (isPhysicistActionLocked(this.physicistScene, f)) {
      if (input.skill2JustPressed && canPhysicistBranchUlt12(this.physicistScene, f)) {
        this.startPhysicistUltChain12(f, opp);
        return;
      }
      f.attackBufferTimer = 0;
      f.dashBufferTimer = 0;
      f.jumpBufferTimer = 0;
      return;
    }
    if (
      this.physicistScene.activeSkill !== 'none' &&
      this.physicistScene.hitLanded &&
      !this.physicistScene.whiffed &&
      !this.physicistScene.blocked &&
      this.physicistScene.ownerSlot !== null &&
      this.physicistScene.ownerSlot !== f.slot &&
      !this.physicistScene.hitSet.has('s1_punch') &&
      !this.physicistScene.hitSet.has('s2_detonate') &&
      !this.physicistScene.hitSet.has('ult_s1_detonate') &&
      !this.physicistScene.hitSet.has('ult_s2_detonate') &&
      !this.physicistScene.hitSet.has('ult12_final_pop')
    ) {
      f.attackBufferTimer = 0;
      f.dashBufferTimer = 0;
      f.jumpBufferTimer = 0;
      f.hitstunTimer = Math.max(f.hitstunTimer, 0.22);
      f.action = 'hurt';
      f.actionTime += dt;
      return;
    }
    if (f.action === 'ultimate') {
      this.updateUltimate(f, opp, dt);
      return;
    }

    // 1.5 Singularity Collapse / Kernel Panic / Horse Base S2 Mid-Air Spatial Suspension Lockout
    if (f.suspendedTimer > 0) {
      f.action = 'hurt';
      f.actionTime += dt;
      f.attackBufferTimer = 0;
      f.dashBufferTimer = 0;
      f.jumpBufferTimer = 0;
      f.parryWindowTimer = 0;
      f.vx = approach(f.vx, 0, 2400 * dt);
      const targetApexY = ARENA.FLOOR_Y - 170;
      if (f.vy < -40 && f.y > targetApexY) {
        f.vy = approach(f.vy, 0, 1340 * dt);
      } else {
        f.vy = approach(f.vy, 0, 2600 * dt);
      }
      f.x = clamp(f.x + f.vx * dt, ARENA.LEFT_WALL + 8, ARENA.RIGHT_WALL - 8);
      f.y = clamp(f.y + f.vy * dt, 140, ARENA.FLOOR_Y);
      if (f.y <= targetApexY && f.vy < 0) {
        f.y = targetApexY;
        f.vy = 0;
      }
      f.grounded = f.y >= ARENA.FLOOR_Y;
      return;
    }

    // 1.6 The Admin > gravity_box Zero-G Levitation Lockout (floats helplessly 80px off the ground)
    if (f.adminFloatTimer > 0) {
      const floatTargetY = ARENA.FLOOR_Y - COMBAT_TUNING.ADMIN_GRAVITY_FLOAT_HEIGHT;
      f.action = 'hurt';
      f.actionTime += dt;
      f.attackBufferTimer = 0;
      f.dashBufferTimer = 0;
      f.jumpBufferTimer = 0;
      f.parryWindowTimer = 0;
      f.vx = approach(f.vx, 0, 1400 * dt);
      f.vy = approach(f.vy, (floatTargetY - f.y) * 9, 2600 * dt);
      f.x = clamp(f.x + f.vx * dt, ARENA.LEFT_WALL + 8, ARENA.RIGHT_WALL - 8);
      f.y = clamp(f.y + f.vy * dt, 160, ARENA.FLOOR_Y - 12);
      f.grounded = false;
      f.tumbleAngle = Math.sin(this.worldTime * 10) * 0.22;
      return;
    }

    // 1.7 Horse Kamikaze Charge, Cowboy Rodeo Mount & Gagging Stun Lockouts
    if (f.kamikazeChargeActive) {
      this.stepHorseKamikazeVictim(f, opp, dt);
      return;
    }
    if (f.rodeoMountedBy !== null) {
      this.stepHorseRodeoVictim(f, opp, dt);
      return;
    }
    if (f.gaggingStunTimer > 0) {
      f.action = 'hurt';
      f.actionTime = 0;
      f.actionDuration = Math.min(f.gaggingStunTimer, 0.2);
      f.attackBufferTimer = 0;
      f.dashBufferTimer = 0;
      f.jumpBufferTimer = 0;
      f.parryWindowTimer = 0;
      f.vx = approach(f.vx, 0, 1650 * dt);
      this.integrateFighterPhysics(f, dt, false);
      if (f.gaggingStunTimer <= 0.02 && f.hitstunTimer <= 0 && f.guardBrokenTimer <= 0 && f.staggerTimer <= 0) {
        f.action = 'idle';
        f.actionTime = 0;
        f.actionDuration = 0;
      }
      return;
    }

    // 2. Mandatory HITSTUN / Hurt / Guard Break / Parried Stagger Lockout
    // Victim cannot attack, dash, jump, or block until hitstun & stagger fully expire!
    if (f.action === 'hurt' || f.hitstunTimer > 0 || f.guardBrokenTimer > 0) {
      f.action = 'hurt';
      f.actionTime += dt;
      // Anti-infinite-stun safety guard: never let a stale multi-second skill actionDuration trap 'hurt'
      if (f.hitstunTimer <= 0 && f.guardBrokenTimer <= 0 && f.staggerTimer <= 0 && f.actionDuration > 1.8) {
        f.actionDuration = 0.2;
      }
      f.attackBufferTimer = 0;
      f.dashBufferTimer = 0;
      f.jumpBufferTimer = 0;
      f.parryWindowTimer = 0;

      if (f.grounded) {
        f.vx = approach(f.vx, 0, 1450 * dt);
        f.tumbleAngle = approach(f.tumbleAngle, 0, 14 * dt);
        f.ragdollSpinVel = 0;
      } else if (f.strengthKneeSlamPending) {
        const diveFrac = clamp((f.vy + 420) / 1120, 0, 1);
        const targetDiveAngle = f.recoilDir * (0.42 + diveFrac * (Math.PI * 0.94 - 0.42));
        f.tumbleAngle = approach(f.tumbleAngle, targetDiveAngle, 12 * dt);
      } else {
        f.tumbleAngle += f.ragdollSpinVel * dt;
      }

      this.integrateFighterPhysics(f, dt, true);

      if (
        f.actionTime >= f.actionDuration &&
        f.hitstunTimer <= 0 &&
        f.guardBrokenTimer <= 0 &&
        f.staggerTimer <= 0 &&
        f.grounded
      ) {
        f.action = 'idle';
        f.actionTime = 0;
        f.actionDuration = 0;
        f.tumbleAngle = 0;
        f.recoilStrength = 0;
      }
      return;
    }

    if (f.grounded) {
      f.coyoteTimer = 0.1;
      f.jumpsLeft = 2;
    } else {
      f.coyoteTimer = Math.max(0, f.coyoteTimer - dt);
    }

    let inCombatAction =
      f.action === 'dash' ||
      isM1Action(f.action) ||
      f.action === 'skill1' ||
      f.action === 'skill2' ||
      f.action === 'subskill';

    // If staggered outside hurt (e.g. direct state), enforce stagger lockout
    if (f.staggerTimer > 0) {
      f.vx = approach(f.vx, 0, 1450 * dt);
      this.integrateFighterPhysics(f, dt, false);
      return;
    }

    // 3. Dash-Cancel Rule: Dash cancels Combo Finisher Recovery or Inter-Hit Recovery!
    const canDashCancel =
      f.dashCooldown <= 0 &&
      f.dashBufferTimer > 0 &&
      (f.recoveryTimer > 0 || !inCombatAction);
    if (canDashCancel) {
      f.dashBufferTimer = 0;
      f.attackBufferTimer = 0;
      f.recoveryTimer = 0;
      f.finisherRecoveryActive = false;
      this.startDash(f, input.moveX);
      inCombatAction = true;
    }

    // 4. Symmetric Block, Timed Parry & Guard Stamina (1.2s post-drop cooldown)
    const canStartOrHoldBlock =
      !inCombatAction &&
      f.grounded &&
      f.recoveryTimer <= 0 &&
      f.guardBrokenTimer <= 0 &&
      f.guardStamina > 0 &&
      (f.action === 'block' || f.guardCooldown <= 0);

    if (canStartOrHoldBlock && (input.blockHeld || input.blockJustPressed)) {
      if (f.action !== 'block') {
        f.action = 'block';
        f.actionTime = 0;
        f.actionDuration = 0;
        f.parryWindowTimer = COMBAT_TUNING.PARRY_WINDOW;
      } else if (input.blockJustPressed && f.parryWindowTimer <= 0) {
        f.parryWindowTimer = COMBAT_TUNING.PARRY_WINDOW;
      }

      // Holding guard drains stamina steadily; emptying stamina drops guard into cooldown
      f.guardStamina = Math.max(0, f.guardStamina - COMBAT_TUNING.GUARD_HOLD_DRAIN_PER_SEC * dt);
      if (f.guardStamina <= 0) {
        f.action = 'idle';
        f.parryWindowTimer = 0;
        f.guardCooldown = COMBAT_TUNING.GUARD_DROP_COOLDOWN;
      } else {
        if (Math.abs(opp.x - f.x) > 4) {
          f.facing = opp.x >= f.x ? 1 : -1;
        }
        f.vx = approach(f.vx, 0, 2600 * dt);
        f.leanAngle = approach(f.leanAngle, 0, 12 * dt);
        this.integrateFighterPhysics(f, dt, false);
        return;
      }
    } else if (f.action === 'block') {
      // Dropping guard enforces the 1.2s guard cooldown to eliminate block spamming
      f.action = 'idle';
      f.parryWindowTimer = 0;
      f.guardCooldown = COMBAT_TUNING.GUARD_DROP_COOLDOWN;
    }

    // 5. Trigger Awakening Cutscene -> 10s Awakening Mode at 100% Energy (sealed during 10s Skill Lockout or Horse Devolution!)
    const isDevolvedHorse = f.horseDevolutionTimer > 0;
    const isScp097NoSkills = f.fighterId === 'scp097';
    const skillsLocked = f.skillLockoutTimer > 0 || isDevolvedHorse || isScp097NoSkills;
    if (f.skillLockoutTimer > 0 || isScp097NoSkills) {
      f.attackBufferTimer = 0;
    }
    if (
      !skillsLocked &&
      input.ultimateJustPressed &&
      f.energy >= f.maxEnergy &&
      f.awakeningTimer <= 0 &&
      this.awakeningCutsceneTimer <= 0 &&
      this.koSlowMoTimer <= 0
    ) {
      this.startAwakening(f, opp);
      return;
    }

    // 6. Trigger Skills & Basic M1 Attacks (strictly obeys M1 pacing, recovery frames, and Skill Lockout / Horse Devolution!)
    const canInstantRewind =
      !skillsLocked &&
      f.fighterId === 'admin' &&
      f.awakeningTimer > 0 &&
      f.adminSaveStateActive &&
      f.skill2Cooldown <= 0;
    const canRealManChainS2 =
      !skillsLocked &&
      f.fighterId === 'realman' &&
      !f.realManFreshHair &&
      f.awakeningTimer <= 0 &&
      f.skill2Cooldown <= 0 &&
      opp.flashGlareStunTimer > 0 &&
      opp.flashGlareSourceSlot === f.slot &&
      (!inCombatAction || f.action === 'skill1');
    const canRealManChainS1 =
      !skillsLocked &&
      f.fighterId === 'realman' &&
      !f.realManFreshHair &&
      f.awakeningTimer <= 0 &&
      f.skill1Cooldown <= 0 &&
      this.hasInFlightRealManGlasses(f.slot) &&
      (!inCombatAction || f.action === 'skill2');
    const canHorseChainS2 =
      !skillsLocked &&
      f.fighterId === 'horse' &&
      f.skill2Cooldown <= 0 &&
      ((f.awakeningTimer <= 0 && f.horsePhase === 'super_bomb_strain') ||
        (f.awakeningTimer > 0 && f.horsePhase === 'rodeo_ride'));
    const canHorseChainS1 =
      !skillsLocked &&
      f.fighterId === 'horse' &&
      f.skill1Cooldown <= 0 &&
      f.awakeningTimer <= 0 &&
      f.horsePhase === 'pounce_rear';
    const canCrimsonAirSpecial =
      !skillsLocked &&
      f.fighterId === 'crimson' &&
      f.awakeningTimer <= 0 &&
      f.action === 'skill2' &&
      !f.grounded &&
      f.crimsonAirComboWindow > 0 &&
      f.crimsonSpecialCooldown <= 0 &&
      f.crimsonSpecialPhase === 'none';
    const canAzureBaseS2InstantDrop =
      f.fighterId === 'azure' &&
      f.awakeningTimer <= 0 &&
      f.action === 'skill2' &&
      ((f.azureBaseS2Phase === 'air_rise' && f.azureBaseS2Timer >= 0.06) ||
        f.azureBaseS2Phase === 'apex_hang');
    const canActFresh = !inCombatAction && f.recoveryTimer <= 0 && f.skillLockoutTimer <= 0;
    if (input.skill2JustPressed && canAzureBaseS2InstantDrop) {
      if (f.slot === 'player') this.playerSkill2BufferTimer = 0;
      else this.dummySkill2BufferTimer = 0;
      this.triggerAzureBaseS2Dive(f, true);
    } else if (input.skill2JustPressed && (canInstantRewind || canRealManChainS2 || canHorseChainS2)) {
      f.recoveryTimer = 0;
      f.attackBufferTimer = 0;
      this.startSkill2(f, opp, input.moveX);
    } else if (input.skill1JustPressed && canCrimsonAirSpecial) {
      f.recoveryTimer = 0;
      f.attackBufferTimer = 0;
      this.startCrimsonAirSpecial(f, opp);
    } else if (input.skill1JustPressed && (canRealManChainS1 || canHorseChainS1)) {
      f.recoveryTimer = 0;
      f.attackBufferTimer = 0;
      this.startSkill1(f, opp, input.moveX);
    } else if (canActFresh) {
      if (!skillsLocked && input.subSkillJustPressed && f.fighterId === 'realman' && f.grounded) {
        f.attackBufferTimer = 0;
        this.startSubSkill(f, opp);
      } else if (!skillsLocked && input.skill1JustPressed && f.skill1Cooldown <= 0) {
        f.attackBufferTimer = 0;
        this.startSkill1(f, opp, input.moveX);
      } else if (!skillsLocked && input.skill2JustPressed && f.skill2Cooldown <= 0) {
        f.attackBufferTimer = 0;
        this.startSkill2(f, opp, input.moveX);
      } else if (f.attackBufferTimer > 0 && (!isDevolvedHorse || f.horseRamCooldown <= 0)) {
        f.attackBufferTimer = 0;
        this.startBasicAttack(f, opp, input.moveX);
      }
    }

    // 7. Jump / Double-Jump (blocked during active attack or finisher recovery)
    if (
      f.jumpBufferTimer > 0 &&
      !inCombatAction &&
      f.recoveryTimer <= 0 &&
      (f.coyoteTimer > 0 || f.jumpsLeft > 0)
    ) {
      const isFirstJump = f.coyoteTimer > 0;
      f.jumpBufferTimer = 0;
      f.coyoteTimer = 0;
      f.grounded = false;
      f.vy = isFirstJump ? COMBAT_TUNING.JUMP_VEL : COMBAT_TUNING.DOUBLE_JUMP_VEL;
      f.jumpsLeft = isFirstJump ? 1 : 0;
      f.isDoubleJumping = !isFirstJump;
      f.airFlipAngle = 0;
      f.action = 'jump';
      f.squashX = 0.82;
      f.squashY = 1.24;
      this.soundQueue.push({ type: 'jump' });
      this.spawnSparkBurst(
        f.x,
        f.y - 4,
        isFirstJump ? 6 : 11,
        isFirstJump ? '#e2e8f0' : profile.theme.glow,
        220,
        -Math.PI * 0.5,
        Math.PI * 0.9
      );
      if (!isFirstJump) {
        this.spawnShockwave(f.x, f.y - 8, 66, profile.theme.glow, 3, 0.2, 0.35, false);
      }
    }

    // 8. Active Combat Action Progression OR Locomotion
    const stillInCombat =
      f.action === 'dash' ||
      isM1Action(f.action) ||
      f.action === 'skill1' ||
      f.action === 'skill2' ||
      f.action === 'subskill';

    if (stillInCombat) {
      f.actionTime += dt;
      this.updateActiveCombatAction(f, opp, dt);
      if (f.actionTime >= f.actionDuration) {
        const finishedAction = f.action;
        f.action = f.grounded ? 'idle' : 'fall';
        f.actionTime = 0;
        f.actionDuration = 0;

        if (finishedAction === 'subskill' && f.fighterId === 'realman') {
          f.realManFreshHair = true;
          f.realManCombTimer = 0;
          f.realManCombArmorUsed = false;
          f.realManPhase = 'none';
          f.realManTimer = 0;
          f.recoveryTimer = 0.14;
          this.soundQueue.push({ type: 'comb_ting' });
          this.spawnShockwave(f.x, f.y - 82, 118, '#fde047', 4.2, 0.28, 1, true);
          this.spawnSparkBurst(f.x, f.y - 84, 14, '#fef08a', 360, -Math.PI * 0.5, Math.PI * 2);
          this.spawnFloatingNumber(f.x, f.y - 110, 'TING! FRESH HAIR', '#fde047', 1.24, true);
        }

        // Enforce realistic M1 Combo Pacing & Finisher Recovery Frames (+30% faster for Awakened Azure!)
        if (finishedAction === 'skill1' || finishedAction === 'skill2') {
          f.adminLockoutDashActive = false;
          f.adminActiveSkill = 'none';
          if (f.fighterId === 'american') {
            f.americanSuplexPhase = 'none';
            f.americanSuplexTimer = 0;
            f.americanCallInTimer = 0;
            f.americanCallInKind = 'none';
          }
          if (f.fighterId === 'strength') {
            f.strengthPhase = 'none';
            f.strengthTimer = 0;
            f.superArmorTimer = 0;
            if (this.strengthBulldozer.active && this.strengthBulldozer.attackerSlot === f.slot) {
              this.strengthBulldozer.active = false;
            }
          }
          if (f.fighterId === 'realman') {
            f.realManPhase = 'none';
            f.realManTimer = 0;
            f.realManCounterArmed = false;
            f.realManSunglassesOff = false;
            f.realManPhoneInHand = false;
            f.realManSmokeVanished = false;
            f.realManPeaceSign = false;
            f.realManGlarePull = false;
            f.realManFlurryHits = 0;
          }
          if (f.fighterId === 'horse') {
            f.crimsonSpecialPhase = 'none';
      f.crimsonSpecialTimer = 0;
      f.crimsonAirComboWindow = 0;
      f.crimsonSpecialCooldown = 0;
      f.horsePhase = 'none';
            f.horseTimer = 0;
            f.horseBottleVisible = false;
            f.horseWhipVisible = false;
            f.horseRearTowardsOpp = false;
            f.horseSomersaultAngle = 0;
            if (opp.rodeoMountedBy === f.slot) {
              opp.rodeoMountedBy = null;
            }
          }
        }
        if (isM1Action(finishedAction)) {
          const isFinisher =
            finishedAction === 'attack4' ||
            (finishedAction === 'attack3' &&
              f.fighterId !== 'azure' &&
              f.fighterId !== 'tdl' &&
              f.fighterId !== 'admin' &&
              f.fighterId !== 'american' &&
              f.fighterId !== 'realman' &&
              f.fighterId !== 'horse' &&
              f.fighterId !== 'physicist' &&
              !(f.fighterId === 'strength' && f.awakeningTimer > 0)) ||
            (finishedAction === 'attack1' && f.horseDevolutionTimer > 0);
          const speedDiv =
            f.fighterId === 'azure' && f.awakeningTimer > 0
              ? COMBAT_TUNING.AZURE_AWAKENED_SPEED_MULT
              : f.fighterId === 'tdl' && f.awakeningTimer > 0
                ? 1.25
                : f.fighterId === 'admin' && f.awakeningTimer > 0
                  ? 1.22
                  : (f.fighterId === 'realman' || f.fighterId === 'horse') && f.awakeningTimer > 0
                    ? 1.2
                    : f.fighterId === 'physicist' && f.awakeningTimer > 0
                      ? 1.15
                    : 1;
          if (isFinisher) {
            f.recoveryTimer = COMBAT_TUNING.M1_FINISHER_RECOVERY / speedDiv;
            f.finisherRecoveryActive = true;
            f.comboStep = 0;
            f.comboWindowTimer = 0;
          } else {
            f.recoveryTimer = COMBAT_TUNING.M1_INTER_HIT_RECOVERY / speedDiv;
            f.finisherRecoveryActive = false;
          }
        }
      }
    } else if (f.recoveryTimer > 0) {
      // Locked in follow-through / finisher recovery stance (friction decelerates, dash-cancelable)
      f.vx = approach(f.vx, 0, (f.grounded ? 2200 : 1200) * dt);
      f.action = f.grounded ? 'idle' : f.vy < 0 ? 'jump' : 'fall';
    } else {
      const targetVx = input.moveX * moveSpeed;
      const accel = f.grounded ? COMBAT_TUNING.GROUND_ACCEL : COMBAT_TUNING.AIR_ACCEL;
      const prevVx = f.vx;
      f.vx = approach(f.vx, targetVx, accel * dt);
      if (Math.abs(input.moveX) > 0.12) {
        f.facing = input.moveX > 0 ? 1 : -1;
      }
      if (!input.jumpHeld && f.vy < -280) {
        f.vy += ARENA.GRAVITY * 1.15 * dt;
      }

      if (f.grounded) {
        if (Math.abs(f.vx) > 28) {
          f.action = 'run';
          const prevGait = f.gaitPhase;
          f.gaitPhase += dt * (Math.abs(f.vx) / 36);
          // Grounded physical footstep dust puffs & deceleration skid for The American, Super Strength & Real Man
          if (f.fighterId === 'american' || f.fighterId === 'strength' || f.fighterId === 'realman') {
            if (Math.floor(prevGait / Math.PI) !== Math.floor(f.gaitPhase / Math.PI)) {
              this.spawnSparkBurst(
                f.x - f.facing * 8,
                ARENA.FLOOR_Y - 2,
                3,
                '#d6d3d1',
                120,
                f.facing === 1 ? Math.PI - 0.35 : 0.35,
                0.7
              );
            } else if (Math.abs(prevVx) > 220 && Math.abs(f.vx) < Math.abs(prevVx) - 25 && this.rand() < 0.38) {
              this.spawnSparkBurst(
                f.x + f.facing * 12,
                ARENA.FLOOR_Y - 2,
                4,
                '#e7e5e4',
                150,
                f.facing === 1 ? 0.3 : Math.PI - 0.3,
                0.65
              );
            }
          }
        } else {
          f.action = 'idle';
        }
      } else {
        f.action = f.vy < 0 ? 'jump' : 'fall';
      }
    }

    if (!f.grounded && f.isDoubleJumping) {
      f.airFlipAngle += f.facing * dt * 19.5;
    }

    const targetLean = clamp(f.vx / COMBAT_TUNING.MOVE_SPEED, -1, 1) * 0.34;
    f.leanAngle += (targetLean - f.leanAngle) * Math.min(1, dt * 14);

    this.integrateFighterPhysics(f, dt, false);
  }

  private integrateFighterPhysics(f: FighterState, dt: number, isHurtState: boolean): void {
    const useStrengthGravity = f.strengthHeavyGravity || f.fighterId === 'strength';
    const isHorseSkyHover =
      f.fighterId === 'horse' &&
      (f.horsePhase === 'nuke_clench' || f.horsePhase === 'nuke_blast');
    const isHorseFloatArc =
      f.fighterId === 'horse' && f.horsePhase === 'pounce_somersault';
    const isHorseLowGravity =
      f.fighterId === 'horse' &&
      (f.horsePhase === 'nuke_rise' ||
        f.horsePhase === 'rodeo_ride' ||
        f.horsePhase === 'turbo_ride');
    if (f.azureBaseS2Phase !== 'none' && f.action !== 'skill2') {
      f.azureBaseS2Phase = 'none';
      f.azureBaseS2Timer = 0;
    }
    if (f.azureUltS1Phase !== 'none' && f.action !== 'skill1') {
      f.azureUltS1Phase = 'none';
      f.azureUltS1Timer = 0;
    }
    if (f.azureUltS2Phase !== 'none' && f.action !== 'skill2') {
      f.azureUltS2Phase = 'none';
      f.azureUltS2Timer = 0;
      if (this.azureUltS2.active && this.azureUltS2.ownerSlot === f.slot) {
        this.azureUltS2.active = false;
        this.azureUltS2.phase = 'none';
      }
    }
    const gravityScale =
      f.strengthHeavyGravity || f.strengthKneeSlamPending
        ? 1
        : isHorseSkyHover ||
            (f.fighterId === 'azure' &&
              f.action === 'skill2' &&
              (f.azureBaseS2Phase === 'apex_hang' ||
                f.azureUltS2Phase === 'sky_launch_hold' ||
                f.azureUltS2Phase === 'dragon_coil' ||
                f.azureUltS2Phase === 'dive_rend'))
          ? 0
          : isHorseFloatArc
            ? 0.65
            : f.action === 'dash' ||
                (f.action === 'skill1' &&
                  f.fighterId !== 'strength' &&
                  f.fighterId !== 'realman' &&
                  f.fighterId !== 'horse') ||
                isHorseLowGravity ||
                (f.fighterId === 'azure' && f.action === 'skill2' && f.diveKickLaunched)
              ? 0.1
              : 1;
    const gravity = f.strengthKneeSlamPending
      ? COMBAT_TUNING.STRENGTH_KNEE_SLAM_GRAVITY
      : useStrengthGravity
        ? COMBAT_TUNING.STRENGTH_GRAVITY
        : ARENA.GRAVITY;

    f.vy += gravity * gravityScale * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;

    // Arena Wall Bounds & Dramatic Wall-Splat Knockback!
    if (f.x <= ARENA.LEFT_WALL || f.x >= ARENA.RIGHT_WALL) {
      const hitLeft = f.x <= ARENA.LEFT_WALL;
      const wallX = hitLeft ? ARENA.LEFT_WALL : ARENA.RIGHT_WALL;
      const bounceDir: 1 | -1 = hitLeft ? 1 : -1;
      const impactSpeed = Math.abs(f.vx);
      f.x = wallX;

      if (isHurtState && impactSpeed > COMBAT_TUNING.WALL_BOUNCE_MIN_SPEED && f.wallSplatCooldown <= 0) {
        // High-Velocity Wall-Splat & Powerful Center-Stage Rebound!
        f.wallSplatCooldown = 0.55;
        const reboundSpeed = clamp(
          impactSpeed * 0.92,
          COMBAT_TUNING.WALL_BOUNCE_REBOUND_MIN,
          COMBAT_TUNING.WALL_BOUNCE_REBOUND_MAX
        );
        f.vx = bounceDir * reboundSpeed;
        f.vy = Math.min(f.vy, COMBAT_TUNING.WALL_BOUNCE_LIFT_VY);
        f.grounded = false;
        f.actionDuration = Math.max(f.actionDuration, f.actionTime + 0.42);
        f.hitstunTimer = Math.max(f.hitstunTimer, 0.34);
        f.ragdollSpinVel = bounceDir * 12;

        this.soundQueue.push({ type: 'stone_slam' });
        this.addShake(0.78, -bounceDir, 0);
        this.hitstopTimer = Math.max(this.hitstopTimer, COMBAT_TUNING.HITSTOP_WALL);
        this.spawnStoneCrack('wall', wallX, Math.min(f.y - 46, ARENA.FLOOR_Y - 56), 1.45, true, bounceDir);
        this.spawnRockDebris(wallX + bounceDir * 8, f.y - 48, 12, bounceDir, 480, true);
        this.spawnShockwave(wallX, f.y - 48, 148, '#f8fafc', 6, 0.26, 1, true);
        this.spawnBloodStain('wall', wallX + bounceDir * 3, f.y - 52, 16, 12, bounceDir === 1 ? 0 : Math.PI);
        this.spawnFloatingNumber(wallX + bounceDir * 52, f.y - 84, 'WALL BOUNCE!', '#fde047', 1.18, true);
      } else {
        f.vx = 0;
      }
    }

    // Floor collision & landing impact
    if (f.y >= ARENA.FLOOR_Y) {
      const wasAirborne = !f.grounded && f.vy > 180;
      const wasMeteorDiving =
        f.fighterId === 'azure' && f.action === 'skill2' && f.diveKickLaunched && !f.hitApplied;
      const wasAdminHammer =
        f.fighterId === 'admin' &&
        f.action === 'skill2' &&
        f.adminActiveSkill === 'task_terminate' &&
        f.diveKickLaunched &&
        !f.adminHammerImpactDone;
      const impactVy = f.vy;

      const hadStrengthGravity = f.strengthHeavyGravity;
      const wasKneeHeadSlam = f.strengthKneeSlamPending;
      f.y = ARENA.FLOOR_Y;
      f.vy = 0;
      f.grounded = true;
      f.isDoubleJumping = false;
      f.airFlipAngle = 0;

      if (wasMeteorDiving) {
        const opp = f.slot === 'player' ? this.dummy : this.player;
        this.triggerMeteorDiveImpact(f, opp);
      } else if (wasAdminHammer) {
        const opp = f.slot === 'player' ? this.dummy : this.player;
        this.triggerAdminTaskTerminateImpact(f, opp);
      } else if (wasKneeHeadSlam) {
        // Violent head-first Skull-Crusher Knee floor slam: crater shockwave, flying rock debris & -320 px/s floor bounce!
        f.strengthKneeSlamPending = false;
        f.strengthHeavyGravity = true;
        f.vy = COMBAT_TUNING.STRENGTH_KNEE_FLOOR_BOUNCE_VY;
        f.vx *= 0.45;
        f.grounded = false;
        f.tumbleAngle = f.recoilDir * Math.PI * 0.82;
        f.ragdollSpinVel = -f.recoilDir * 4.5;
        f.squashX = 1.46;
        f.squashY = 0.54;
        f.hitstunTimer = Math.max(f.hitstunTimer, 0.36);
        f.actionDuration = Math.max(f.actionDuration, f.actionTime + 0.42);
        this.soundQueue.push({ type: 'stone_slam' });
        this.soundQueue.push({ type: 'heavy_thud' });
        this.addShake(0.92, 0, 1);
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
        this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y, 1.6, false, f.recoilDir);
        this.spawnShockwave(f.x, ARENA.FLOOR_Y - 4, 245, '#f8fafc', 6.2, 0.34, 1, true);
        this.spawnShockwave(f.x, ARENA.FLOOR_Y - 4, 165, '#ef4444', 4.2, 0.28, 1, false);
        this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 4, 14, f.recoilDir, 440, false);
        this.spawnSparkBurst(f.x, ARENA.FLOOR_Y - 4, 16, '#cbd5e1', 340, -Math.PI * 0.5, Math.PI * 0.92);
        this.spawnBloodStain('floor', f.x, ARENA.FLOOR_Y - 1, 22, 7, 0);
      } else if (isHurtState && impactVy > 340) {
        // Hard knockdown floor bounce + ground dust cloud
        f.vy = -impactVy * 0.24;
        f.grounded = f.vy > -70;
        if (f.grounded) {
          f.vy = 0;
          f.strengthHeavyGravity = false;
        }
        f.squashX = 1.28;
        f.squashY = 0.72;
        this.soundQueue.push({ type: 'stone_slam' });
        this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y, 0.85, false, f.recoilDir);
        this.spawnSparkBurst(f.x, ARENA.FLOOR_Y - 2, 10, '#cbd5e1', 220, -Math.PI * 0.5, Math.PI * 0.9);
        this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 2, 7, f.recoilDir, 260, false);
        this.addShake(0.32, 0, 1);
      } else if (wasAirborne || (hadStrengthGravity && impactVy > 85)) {
        f.strengthHeavyGravity = false;
        f.squashX = 1.24;
        f.squashY = 0.76;
        this.soundQueue.push({ type: 'land' });
        this.spawnSparkBurst(f.x, ARENA.FLOOR_Y - 2, 9, '#cbd5e1', 200, -Math.PI * 0.5, Math.PI * 0.85);
        this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 2, 4, (-f.facing as 1 | -1), 180, false);
      } else if (hadStrengthGravity) {
        f.strengthHeavyGravity = false;
      }
    } else {
      f.grounded = false;
    }
  }

  private updateTrainingDummy(dt: number): void {
    const d = this.dummy;
    const p = this.player;
    if (this.isPhysicistControllingTarget(d)) {
      d.action = 'hurt';
      d.actionTime += dt;
      d.vx = 0;
      d.vy = 0;
      return;
    }

    if (d.suspendedTimer > 0) {
      d.action = 'hurt';
      d.actionTime += dt;
      d.vx = approach(d.vx, 0, 2400 * dt);
      const targetApexY = ARENA.FLOOR_Y - 170;
      if (d.vy < -40 && d.y > targetApexY) {
        d.vy = approach(d.vy, 0, 1340 * dt);
      } else {
        d.vy = approach(d.vy, 0, 2600 * dt);
      }
      d.x = clamp(d.x + d.vx * dt, ARENA.LEFT_WALL + 8, ARENA.RIGHT_WALL - 8);
      d.y = clamp(d.y + d.vy * dt, 140, ARENA.FLOOR_Y);
      if (d.y <= targetApexY && d.vy < 0) {
        d.y = targetApexY;
        d.vy = 0;
      }
      d.grounded = d.y >= ARENA.FLOOR_Y;
      return;
    }

    if (d.adminFloatTimer > 0) {
      const floatTargetY = ARENA.FLOOR_Y - COMBAT_TUNING.ADMIN_GRAVITY_FLOAT_HEIGHT;
      d.action = 'hurt';
      d.actionTime += dt;
      d.vx = approach(d.vx, 0, 1400 * dt);
      d.vy = approach(d.vy, (floatTargetY - d.y) * 9, 2600 * dt);
      d.x = clamp(d.x + d.vx * dt, ARENA.LEFT_WALL + 8, ARENA.RIGHT_WALL - 8);
      d.y = clamp(d.y + d.vy * dt, 160, ARENA.FLOOR_Y - 12);
      d.grounded = false;
      d.tumbleAngle = Math.sin(this.worldTime * 10) * 0.22;
      return;
    }

    if (d.kamikazeChargeActive) {
      this.stepHorseKamikazeVictim(d, p, dt);
      return;
    }
    if (d.rodeoMountedBy !== null) {
      this.stepHorseRodeoVictim(d, p, dt);
      return;
    }
    if (d.gaggingStunTimer > 0) {
      d.action = 'hurt';
      d.actionTime = 0;
      d.actionDuration = Math.min(d.gaggingStunTimer, 0.2);
      d.vx = approach(d.vx, 0, 1650 * dt);
      this.integrateFighterPhysics(d, dt, false);
      if (d.gaggingStunTimer <= 0.02 && d.hitstunTimer <= 0 && d.guardBrokenTimer <= 0 && d.staggerTimer <= 0) {
        d.action = this.dummyMode === 'auto-block' ? 'block' : 'idle';
        d.actionTime = 0;
        d.actionDuration = 0;
      }
      return;
    }

    if (d.action === 'hurt') {
      d.actionTime += dt;
      if (d.hitstunTimer <= 0 && d.guardBrokenTimer <= 0 && d.staggerTimer <= 0 && d.actionDuration > 1.8) {
        d.actionDuration = 0.2;
      }
      if (d.grounded) {
        d.vx = approach(d.vx, 0, 1300 * dt);
        d.tumbleAngle = approach(d.tumbleAngle, 0, 14 * dt);
        d.ragdollSpinVel = 0;
      } else if (d.strengthKneeSlamPending) {
        const diveFrac = clamp((d.vy + 420) / 1120, 0, 1);
        const targetDiveAngle = d.recoilDir * (0.42 + diveFrac * (Math.PI * 0.94 - 0.42));
        d.tumbleAngle = approach(d.tumbleAngle, targetDiveAngle, 12 * dt);
      } else {
        d.tumbleAngle += d.ragdollSpinVel * dt;
      }
      if (d.actionTime >= d.actionDuration && d.grounded) {
        d.action = this.dummyMode === 'auto-block' ? 'block' : 'idle';
        d.actionTime = 0;
        d.actionDuration = 0;
        d.tumbleAngle = 0;
        d.recoilStrength = 0;
      }
    } else {
      d.vx = approach(d.vx, 0, 1500 * dt);
      d.action = this.dummyMode === 'auto-block' ? 'block' : 'idle';
      if (Math.abs(p.x - d.x) > 8) {
        d.facing = p.x >= d.x ? 1 : -1;
      }
    }

    this.integrateFighterPhysics(d, dt, d.action === 'hurt');

    // Training Dummy self-healing after idle delay
    if (d.hp < d.maxHp) {
      d.healDelayTimer -= dt;
      if (d.healDelayTimer <= 0) {
        d.isHealing = true;
        d.hp = Math.min(d.maxHp, d.hp + COMBAT_TUNING.DUMMY_HEAL_RATE * dt);
      } else {
        d.isHealing = false;
      }
    } else {
      d.isHealing = false;
    }
  }

  private startDash(f: FighterState, moveX: number): void {
    if (Math.abs(moveX) > 0.15) {
      f.facing = moveX > 0 ? 1 : -1;
    }
    f.action = 'dash';
    f.actionTime = 0;
    f.actionDuration = COMBAT_TUNING.DASH_DURATION;
    f.dashCooldown = COMBAT_TUNING.DASH_COOLDOWN;
    f.invulnTimer = COMBAT_TUNING.DASH_DURATION + 0.04;
    f.vx = -f.facing * 90;
    f.vy = Math.min(0, f.vy * 0.2);
    f.squashX = 1.18;
    f.squashY = 0.78;
    f.dashBurstLaunched = false;
    f.afterimageSpawnTimer = 0;
    this.soundQueue.push({ type: 'dash' });
  }

  private startSubSkill(f: FighterState, opp: FighterState): void {
    if (f.fighterId !== 'realman') return;
    if (Math.abs(opp.x - f.x) > 10) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }
    f.attackSeqId = ++this.globalAttackSeq;
    f.action = 'subskill';
    f.actionTime = 0;
    f.actionDuration = COMBAT_TUNING.REALMAN_COMB_DURATION;
    f.realManCombTimer = COMBAT_TUNING.REALMAN_COMB_DURATION;
    f.realManCombArmorUsed = false;
    f.realManPhase = 'comb';
    f.realManTimer = 0;
    f.vx = 0;
    f.vy = 0;
    f.hitApplied = false;
    this.spawnFloatingNumber(f.x, f.y - 104, '> SLICK BACK', '#fef08a', 0.98, false);
    this.soundQueue.push({ type: 'swing_light' });
  }

  private startBasicAttack(f: FighterState, opp: FighterState, moveX: number): void {
    if (Math.abs(moveX) > 0.15) {
      f.facing = moveX > 0 ? 1 : -1;
    } else {
      const dx = opp.x - f.x;
      if (Math.abs(dx) < 310) {
        f.facing = dx >= 0 ? 1 : -1;
      }
    }

    f.attackSeqId = ++this.globalAttackSeq;
    f.strikeLungeApplied = false;
    f.hitApplied = false;

    // Universal Horse Devolution: ANY devolved fighter only has Quadruped Ram on M1 with cooldown!
    if (f.horseDevolutionTimer > 0) {
      f.comboStep = 1;
      f.comboWindowTimer = 0;
      f.action = 'attack1';
      f.actionTime = 0;
      f.actionDuration = 0.44;
      f.horseRamCooldown = COMBAT_TUNING.HORSE_DEVOLVED_RAM_COOLDOWN;
      f.vx *= 0.25;
      this.soundQueue.push({ type: 'hoof_clop' });
      return;
    }

    if (f.fighterId === 'physicist') {
      const isAwk = f.awakeningTimer > 0;
      const nextStep: 1 | 2 | 3 | 4 =
        f.comboWindowTimer > 0 && f.comboStep === 1
          ? 2
          : f.comboWindowTimer > 0 && f.comboStep === 2
            ? 3
            : f.comboWindowTimer > 0 && f.comboStep === 3
              ? 4
              : 1;
      f.comboStep = nextStep;
      const baseDurs = [0.24, 0.26, 0.28, 0.36];
      const dur = baseDurs[nextStep - 1] / (isAwk ? 1.15 : 1);
      f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
      f.action = nextStep === 1 ? 'attack1' : nextStep === 2 ? 'attack2' : nextStep === 3 ? 'attack3' : 'attack4';
      f.actionTime = 0;
      f.actionDuration = dur;
      f.vx *= 0.35;
      this.soundQueue.push({ type: nextStep === 4 ? 'space_warp' : 'swing_light' });
      return;
    }

    if (f.fighterId === 'horse') {
      const isAwk = f.awakeningTimer > 0;
      const nextStep: 1 | 2 | 3 | 4 =
        f.comboWindowTimer > 0 && f.comboStep === 1
          ? 2
          : f.comboWindowTimer > 0 && f.comboStep === 2
            ? 3
            : f.comboWindowTimer > 0 && f.comboStep === 3
              ? 4
              : 1;
      f.comboStep = nextStep;
      const dur = isAwk
        ? COMBAT_TUNING.HORSE_AWAKENED_M1_DURATIONS[nextStep - 1]
        : COMBAT_TUNING.HORSE_BASE_M1_DURATIONS[nextStep - 1];
      f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
      f.action =
        nextStep === 1
          ? 'attack1'
          : nextStep === 2
            ? 'attack2'
            : nextStep === 3
              ? 'attack3'
              : 'attack4';
      f.actionTime = 0;
      f.actionDuration = dur;
      f.vx *= 0.28;
      if (!f.grounded) {
        f.vy = Math.min(f.vy, -130);
      }
      this.soundQueue.push({ type: 'hoof_clop' });
      return;
    }

    if (f.fighterId === 'realman') {
      const isAwk = f.awakeningTimer > 0;
      const nextStep: 1 | 2 | 3 | 4 =
        f.comboWindowTimer > 0 && f.comboStep === 1
          ? 2
          : f.comboWindowTimer > 0 && f.comboStep === 2
            ? 3
            : f.comboWindowTimer > 0 && f.comboStep === 3
              ? 4
              : 1;
      f.comboStep = nextStep;
      const dur = isAwk
        ? COMBAT_TUNING.REALMAN_AWAKENED_M1_DURATIONS[nextStep - 1]
        : COMBAT_TUNING.REALMAN_ATTACK_DURATIONS[nextStep - 1];
      f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
      f.action =
        nextStep === 1
          ? 'attack1'
          : nextStep === 2
            ? 'attack2'
            : nextStep === 3
              ? 'attack3'
              : 'attack4';
      f.actionTime = 0;
      f.actionDuration = dur;
      f.vx *= 0.28;
      if (!f.grounded) {
        f.vy = Math.min(f.vy, -135);
      }
      return;
    }

    if (f.fighterId === 'strength') {
      const isAwk = f.awakeningTimer > 0;
      const nextStep: 1 | 2 | 3 | 4 =
        f.comboWindowTimer > 0 && f.comboStep === 1
          ? 2
          : f.comboWindowTimer > 0 && f.comboStep === 2
            ? 3
            : isAwk && f.comboWindowTimer > 0 && f.comboStep === 3
              ? 4
              : 1;
      f.comboStep = nextStep;
      const dur = isAwk
        ? COMBAT_TUNING.STRENGTH_AWAKENED_M1_DURATIONS[nextStep - 1]
        : COMBAT_TUNING.STRENGTH_ATTACK_DURATIONS[Math.min(2, nextStep - 1)];
      f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
      f.action =
        nextStep === 1
          ? 'attack1'
          : nextStep === 2
            ? 'attack2'
            : nextStep === 3
              ? 'attack3'
              : 'attack4';
      f.actionTime = 0;
      f.actionDuration = dur;
      f.vx *= 0.25;
      if (!isAwk && nextStep === 3 && f.grounded) {
        // Double-Axe Handle Slam leaps smoothly upward on wind-up!
        f.grounded = false;
        f.vy = -340;
      } else if (!f.grounded) {
        f.vy = Math.min(f.vy, -125);
      }
      return;
    }

    if (f.fighterId === 'american') {
      const nextStep: 1 | 2 | 3 | 4 =
        f.comboWindowTimer > 0 && f.comboStep === 1
          ? 2
          : f.comboWindowTimer > 0 && f.comboStep === 2
            ? 3
            : f.comboWindowTimer > 0 && f.comboStep === 3
              ? 4
              : 1;
      f.comboStep = nextStep;
      const isAwk = f.awakeningTimer > 0;
      const dur = isAwk
        ? COMBAT_TUNING.AMERICAN_AWAKENED_M1_DURATIONS[nextStep - 1]
        : COMBAT_TUNING.AMERICAN_ATTACK_DURATIONS[nextStep - 1];
      f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
      f.action =
        nextStep === 1
          ? 'attack1'
          : nextStep === 2
            ? 'attack2'
            : nextStep === 3
              ? 'attack3'
              : 'attack4';
      f.actionTime = 0;
      f.actionDuration = dur;
      if (isAwk && nextStep <= 3) {
        f.barrageShotsLeft = 3;
        f.barrageTimer = 0.04;
        f.americanMinigunSpeed = 48;
      }
      f.vx *= 0.28;
      if (!f.grounded) f.vy = Math.min(f.vy, -135);
      return;
    }

    if (f.fighterId === 'tdl') {
      const nextStep: 1 | 2 | 3 | 4 =
        f.comboWindowTimer > 0 && f.comboStep === 1
          ? 2
          : f.comboWindowTimer > 0 && f.comboStep === 2
            ? 3
            : f.comboWindowTimer > 0 && f.comboStep === 3
              ? 4
              : 1;
      f.comboStep = nextStep;
      const dur =
        f.awakeningTimer > 0
          ? COMBAT_TUNING.TDL_AWAKENED_M1_DURATIONS[nextStep - 1]
          : COMBAT_TUNING.TDL_ATTACK_DURATIONS[nextStep - 1];
      f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
      f.action =
        nextStep === 1
          ? 'attack1'
          : nextStep === 2
            ? 'attack2'
            : nextStep === 3
              ? 'attack3'
              : 'attack4';
      f.actionTime = 0;
      f.actionDuration = dur;
      f.vx *= 0.24;
      if (!f.grounded) f.vy = Math.min(f.vy, -145);
      return;
    }

    if (f.fighterId === 'admin') {
      const nextStep: 1 | 2 | 3 | 4 =
        f.comboWindowTimer > 0 && f.comboStep === 1
          ? 2
          : f.comboWindowTimer > 0 && f.comboStep === 2
            ? 3
            : f.comboWindowTimer > 0 && f.comboStep === 3
              ? 4
              : 1;
      f.comboStep = nextStep;
      // Strict Combo Window Rule: executing the 4th M1 hit immediately reverts Skill 1 from > SYSTEM_LOCKOUT back to > multi_thread!
      if (nextStep === 4) {
        f.lockoutWindowTimer = 0;
      }
      const isAwk = f.awakeningTimer > 0;
      const dur = isAwk
        ? COMBAT_TUNING.ADMIN_AWAKENED_M1_DURATIONS[nextStep - 1]
        : COMBAT_TUNING.ADMIN_ATTACK_DURATIONS[nextStep - 1];
      f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
      f.action =
        nextStep === 1
          ? 'attack1'
          : nextStep === 2
            ? 'attack2'
            : nextStep === 3
              ? 'attack3'
              : 'attack4';
      f.actionTime = 0;
      f.actionDuration = dur;
      const m1Cmd = isAwk
        ? nextStep === 1
          ? '> cut(0x01)'
          : nextStep === 2
            ? '> rise(0x02)'
            : nextStep === 3
              ? '> arm_lockout()'
              : '> exec kill -9'
        : nextStep === 1
          ? '> emit </>;'
          : nextStep === 2
            ? '> sweep --scan'
            : nextStep === 3
              ? '> draw_hitbox()'
              : '> exec enter_slam()';
      if (nextStep === 4) {
        this.triggerAdminTerminalPop(f, m1Cmd, '#00ff66');
      } else {
        f.adminTerminalLog = m1Cmd;
        f.adminTerminalFlash = Math.max(f.adminTerminalFlash, 0.22);
      }
      if (isAwk) {
        // Trigger dual floating mini-cursors darting forward on every awakened blade swing!
        f.adminCursorStrikeTimer = 0.24;
        this.spawnSparkBurst(
          f.x + f.facing * 42,
          f.y - 54,
          6,
          '#00ff66',
          360,
          f.facing === 1 ? 0 : Math.PI,
          1.35
        );
      }
      this.soundQueue.push({ type: 'key_click' });
      f.vx *= 0.24;
      if (!f.grounded) f.vy = Math.min(f.vy, -145);
      return;
    }

    if (f.fighterId === 'azure') {
      const nextStep: 1 | 2 | 3 | 4 =
        f.comboWindowTimer > 0 && f.comboStep === 1
          ? 2
          : f.comboWindowTimer > 0 && f.comboStep === 2
            ? 3
            : f.comboWindowTimer > 0 && f.comboStep === 3
              ? 4
              : 1;
      f.comboStep = nextStep;
      const baseDur = COMBAT_TUNING.AZURE_ATTACK_DURATIONS[nextStep - 1];
      const dur =
        f.awakeningTimer > 0 ? baseDur / COMBAT_TUNING.AZURE_AWAKENED_SPEED_MULT : baseDur;
      f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
      f.action =
        nextStep === 1
          ? 'attack1'
          : nextStep === 2
            ? 'attack2'
            : nextStep === 3
              ? 'attack3'
              : 'attack4';
      f.actionTime = 0;
      f.actionDuration = dur;
      // Coiled martial wind-up: step-in lunge & unarmed kinetic burst fire strictly on peak extension!
      f.vx *= 0.25;
      if (!f.grounded) f.vy = Math.min(f.vy, -145);
      return;
    }

    if (f.fighterId === 'void') {
      const nextStep: 1 | 2 | 3 =
        f.comboWindowTimer > 0 && f.comboStep === 1
          ? 2
          : f.comboWindowTimer > 0 && f.comboStep === 2
            ? 3
            : 1;
      f.comboStep = nextStep;
      const dur = COMBAT_TUNING.VOID_ATTACK_DURATIONS[nextStep - 1];
      f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
      f.action = nextStep === 1 ? 'attack1' : nextStep === 2 ? 'attack2' : 'attack3';
      f.actionTime = 0;
      f.actionDuration = dur;
      // Coiled scythe wind-up: lunge & crescent arc fire strictly on peak extension!
      f.vx *= 0.22;
      if (!f.grounded) f.vy = Math.min(f.vy, -130);
      return;
    }

    // Crimson Swordsman 3-hit Katana Combo (rooted wind-up -> peak-extension lunge + blade arc)
    const nextStep: 1 | 2 | 3 =
      f.comboWindowTimer > 0 && f.comboStep === 1
        ? 2
        : f.comboWindowTimer > 0 && f.comboStep === 2
          ? 3
          : 1;
    f.comboStep = nextStep;
    const dur = COMBAT_TUNING.ATTACK_DURATIONS[nextStep - 1];
    f.comboWindowTimer = COMBAT_TUNING.COMBO_WINDOW + dur;
    f.action = nextStep === 1 ? 'attack1' : nextStep === 2 ? 'attack2' : 'attack3';
    f.actionTime = 0;
    f.actionDuration = dur;
    f.vx *= 0.22;
    if (!f.grounded) f.vy = Math.min(f.vy, -135);
  }

  private startSkill1(f: FighterState, opp: FighterState, moveX: number): void {
    if (f === this.player) this.playerSkill1BufferTimer = 0;
    if (f === this.dummy) this.dummySkill1BufferTimer = 0;
    if (Math.abs(moveX) > 0.15) {
      f.facing = moveX > 0 ? 1 : -1;
    } else if (Math.abs(opp.x - f.x) > 10) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    f.attackSeqId = ++this.globalAttackSeq;
    f.strikeLungeApplied = false;
    const isAwakened = f.awakeningTimer > 0;

    if (f.fighterId === 'physicist') {
      this.startPhysicistSkill1(f, opp, isAwakened);
      return;
    }

    if (f.fighterId === 'horse') {
      f.action = 'skill1';
      f.actionTime = 0;
      f.hitApplied = false;
      f.horseTimer = 0;
      f.horseBottleVisible = false;
      f.horseWhipVisible = false;
      f.horseRearTowardsOpp = false;
      f.horseSomersaultAngle = 0;
      f.horseWhipHits = 0;

      if (isAwakened) {
        if (opp.horseDevolutionTimer > 0) {
          // Ult Chain 2+1: > TURBO RODEO (14.5s total | 16.0s CD | hyper-speed 5.0s mount + 10.0s post-devolution)
          f.skill1Cooldown = COMBAT_TUNING.HORSE_TURBO_RODEO_COOLDOWN;
          f.actionDuration = COMBAT_TUNING.HORSE_TURBO_RODEO_DURATION;
          f.horsePhase = 'turbo_leap';
          f.horseChainWindow = 'none';
          f.horseChainTimer = 0;
          f.horseWhipVisible = true;
          f.grounded = false;
          const dx = opp.x - f.x;
          if (Math.abs(dx) > 8) f.facing = dx >= 0 ? 1 : -1;
          f.vx = clamp(dx * 1.9, -740, 740);
          f.vy = -540;
          this.soundQueue.push({ type: 'horse_neigh' });
          this.soundQueue.push({ type: 'whip_crack' });
          this.spawnFloatingNumber(f.x, f.y - 116, '> TURBO RODEO!', '#facc15', 1.24, true);
          return;
        }
        // Awakened S1: > COWBOY RODEO (13.5s total | 15.0s CD | UNBLOCKABLE dropkick -> 5.0s whip ride -> backflip & taunt)
        f.skill1Cooldown = COMBAT_TUNING.HORSE_RODEO_COOLDOWN;
        f.actionDuration = COMBAT_TUNING.HORSE_RODEO_DURATION;
        f.horsePhase = 'rodeo_leap';
        f.horseChainWindow = 'none';
        f.horseChainTimer = 0;
        f.horseWhipVisible = true;
        f.grounded = false;
        const dx = opp.x - f.x;
        if (Math.abs(dx) > 8) f.facing = dx >= 0 ? 1 : -1;
        f.vx = clamp(dx * 1.8, -680, 680);
        f.vy = -520;
        this.soundQueue.push({ type: 'hoof_clop' });
        this.soundQueue.push({ type: 'whip_crack' });
        this.spawnFloatingNumber(f.x, f.y - 112, '> COWBOY RODEO', '#f59e0b', 1.18, true);
        return;
      }

      // Base Chain 2+1: > SKY-HIGH NUCLEAR FART (14.0s total | 16.0s CD | triggered during pounce_rear!)
      if (f.horsePhase === 'pounce_rear' || f.horseChainWindow === 'base_s2') {
        f.skill1Cooldown = COMBAT_TUNING.HORSE_NUKE_FART_COOLDOWN;
        f.actionDuration = COMBAT_TUNING.HORSE_NUKE_FART_DURATION;
        f.horsePhase = 'nuke_rise';
        f.horseChainWindow = 'none';
        f.horseChainTimer = 0;
        f.grounded = false;
        f.vy = -740;
        f.vx = clamp((opp.x - f.x) * 2.2, -480, 480);
        if (!opp.grounded || opp.suspendedTimer > 0) {
          opp.suspendedTimer = Math.max(opp.suspendedTimer, 1.6);
        }
        this.soundQueue.push({ type: 'horse_neigh' });
        this.spawnShockwave(f.x, f.y - 40, 150, '#84cc16', 5, 0.26, 0.5, false);
        this.spawnFloatingNumber(f.x, f.y - 118, '> SKY-HIGH NUCLEAR FART!', '#84cc16', 1.24, true);
        return;
      }

      // Base S1: > SUPER BOMB (10.0s total | 12.0s CD | trot -> rear turn -> 3.0s strain -> sustained toxic stream -> smug recovery)
      f.skill1Cooldown = COMBAT_TUNING.HORSE_SUPER_BOMB_COOLDOWN;
      f.actionDuration = COMBAT_TUNING.HORSE_SUPER_BOMB_DURATION;
      f.horsePhase = 'super_bomb_trot';
      f.horseChainWindow = 'none';
      f.horseChainTimer = 0;
      f.vx = f.facing * 220;
      this.soundQueue.push({ type: 'hoof_clop' });
      this.spawnFloatingNumber(f.x, f.y - 108, '> SUPER BOMB', '#84cc16', 1.12, false);
      return;
    }

    if (f.fighterId === 'realman') {
      const hasFresh = f.realManFreshHair;
      f.action = 'skill1';
      f.actionTime = 0;
      f.hitApplied = false;
      f.realManFlurryHits = 0;
      f.realManCounterArmed = false;
      f.realManSunglassesOff = false;
      f.realManPhoneInHand = false;
      f.realManSmokeVanished = false;
      f.realManPeaceSign = false;
      f.realManGlarePull = false;

      if (isAwakened) {
        if (hasFresh) {
          // Enhanced Ult S1 (FRESH HAIR | 15.0s CD): > FAN DOGPILE COUNTER (Unrestricted ~5.0s on trigger)
          f.realManFreshHair = false;
          f.skill1Cooldown = COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN;
          const pPose = f.slot === 'player' ? this.playerPose : this.dummyPose;
          this.spawnSparkBurst(pPose.head.x, pPose.head.y - 10, 10, '#fef08a', 240, f.facing === 1 ? Math.PI : 0, 1.3);
          f.realManChainOpener = 'none';
          f.realManChainTimer = 0;
          f.actionDuration = COMBAT_TUNING.REALMAN_DOGPILE_STANCE_DURATION;
          f.realManPhase = 'dogpile_stance';
          f.realManTimer = 0;
          f.realManCounterArmed = true;
          f.vx = 0;
          f.vy = 0;
          this.soundQueue.push({ type: 'chad_glint' });
          this.spawnShockwave(f.x, f.y - 62, 118, '#facc15', 4.2, 0.26, 1, false);
          this.spawnFloatingNumber(f.x, f.y - 110, '> FAN DOGPILE COUNTER', '#facc15', 1.15, true);
          return;
        }
        // Ult S1 (10.0s CD | UNBLOCKABLE | Unrestricted ~6.4s): > LAMBO & FAN STAMPEDE
        f.skill1Cooldown = COMBAT_TUNING.REALMAN_ULT_S1_COOLDOWN;
        f.realManChainOpener = 'none';
        f.realManChainTimer = 0;
        f.actionDuration = COMBAT_TUNING.REALMAN_STAMPEDE_DURATION;
        f.realManPhase = 'stampede_summon';
        f.realManTimer = 0;
        f.vx = 0;
        this.spawnRealManLambo(f, 'stampede_out');
        this.soundQueue.push({ type: 'lambo_rev' });
        this.spawnFloatingNumber(f.x, f.y - 112, '> LAMBO & FAN STAMPEDE', '#facc15', 1.18, true);
        return;
      }

      if (hasFresh) {
        // Enhanced Base S1 (FRESH HAIR | 15.0s CD | Blockable | <= 5.0s): > PAPARAZZI BARRAGE
        f.realManFreshHair = false;
        f.skill1Cooldown = COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN;
        const pPose = f.slot === 'player' ? this.playerPose : this.dummyPose;
        this.spawnSparkBurst(pPose.head.x, pPose.head.y - 10, 10, '#fef08a', 230, f.facing === 1 ? Math.PI : 0, 1.3);
        f.realManChainOpener = 'none';
        f.realManChainTimer = 0;
        f.actionDuration = COMBAT_TUNING.REALMAN_PAPARAZZI_DURATION;
        f.realManPhase = 'paparazzi_pose';
        f.realManTimer = 0;
        f.vx = 0;
        f.vy = 0;
        this.spawnRealManPaparazziFans(f);
        this.soundQueue.push({ type: 'chad_glint' });
        this.soundQueue.push({ type: 'crowd_roar' });
        this.spawnFloatingNumber(f.x, f.y - 110, '> PAPARAZZI BARRAGE', '#fef08a', 1.16, true);
        return;
      }

      // Base Chain 2+1 (16.0s CD | <= 5.0s): > LAMBORGHINI HIT & RUN — STRICTLY while S2 sunglasses disc is mid-air!
      const midAirDisc = this.findInFlightRealManGlasses(f.slot);
      if (midAirDisc) {
        midAirDisc.empoweredLambo = true;
        f.skill1Cooldown = COMBAT_TUNING.REALMAN_CHAIN_COOLDOWN;
        f.skill2Cooldown = Math.max(f.skill2Cooldown, COMBAT_TUNING.REALMAN_CHAIN_COOLDOWN);
        f.realManChainOpener = 'none';
        f.realManChainTimer = 0;
        f.realManSunglassesOff = true;
        f.actionDuration = 0.72;
        f.realManPhase = 'lambo_glare';
        f.realManTimer = 0;
        f.vx = 0;
        this.soundQueue.push({ type: 'chad_glint' });
        this.spawnFloatingNumber(f.x, f.y - 112, 'CHAIN 2+1! > LAMBO HIT & RUN', '#facc15', 1.22, true);
        return;
      }

      // Base Normal S1 (8.0s CD | Blockable | <= 5.0s): > FLASH GLARE (320px glare cone, 2.0s stun)
      f.skill1Cooldown = COMBAT_TUNING.REALMAN_BASE_S1_COOLDOWN;
      f.actionDuration = COMBAT_TUNING.REALMAN_FLASH_GLARE_DURATION;
      f.realManPhase = 'flash_glare_windup';
      f.realManTimer = 0;
      f.realManGlarePull = true;
      f.vx = 0;
      this.soundQueue.push({ type: 'chad_glint' });
      this.spawnFloatingNumber(f.x, f.y - 106, '> FLASH GLARE', '#fef08a', 1.05, false);
      return;
    }

    if (f.fighterId === 'strength') {
      if (isAwakened) {
        // Awakened Skill 1: > SAVAGE RAGDOLL — continuous 420px grounded sprint (ZERO teleport!), blockable rush grab -> 3-slam ankle whip!
        f.action = 'skill1';
        f.actionTime = 0;
        f.actionDuration = COMBAT_TUNING.STRENGTH_RAGDOLL_SPRINT_DURATION;
        f.skill1Cooldown = COMBAT_TUNING.STRENGTH_RAGDOLL_COOLDOWN;
        f.hitApplied = false;
        f.strengthPhase = 'ragdoll_sprint';
        f.strengthTimer = 0;
        f.vx = f.facing * COMBAT_TUNING.STRENGTH_RAGDOLL_SPRINT_SPEED;
        f.vy = Math.min(0, f.vy * 0.2);
        f.squashX = 1.18;
        f.squashY = 0.84;
        this.soundQueue.push({ type: 'dash' });
        this.spawnSparkBurst(f.x - f.facing * 14, ARENA.FLOOR_Y - 4, 10, '#fca5a5', 260, f.facing === 1 ? Math.PI : 0, 0.9);
        return;
      }
      // Base Skill 1: > SKULL-CRUSHER KNEE — 0.45s sprinter crouch anticipation -> 440px grounded sprint (ZERO teleport!) -> X-Ray knee!
      f.action = 'skill1';
      f.actionTime = 0;
      f.actionDuration = COMBAT_TUNING.STRENGTH_KNEE_SPRINT_END;
      f.skill1Cooldown = COMBAT_TUNING.STRENGTH_KNEE_COOLDOWN;
      f.hitApplied = false;
      f.strengthPhase = 'knee_crouch';
      f.strengthTimer = 0;
      f.vx = 0;
      f.vy = Math.min(0, f.vy * 0.2);
      f.squashX = 1.16;
      f.squashY = 0.84;
      this.soundQueue.push({ type: 'heavy_thud' });
      this.spawnShockwave(f.x, ARENA.FLOOR_Y - 6, 98, '#f8fafc', 3.6, 0.24, 0.34, false);
      return;
    }

    if (f.fighterId === 'american') {
      if (isAwakened) {
        // Awakened Skill 1: > EAGLE AIRSTRIKE — brief tactical radio call-in stance (1.55s) summoning 3 fighter jets dropping 10 bombs over 3.5s!
        f.action = 'skill1';
        f.actionTime = 0;
        f.actionDuration = COMBAT_TUNING.AMERICAN_AIRSTRIKE_CALL_LOCK;
        f.skill1Cooldown = COMBAT_TUNING.AWAKENED_SKILL1_COOLDOWN;
        f.hitApplied = false;
        f.americanCallInTimer = COMBAT_TUNING.AMERICAN_AIRSTRIKE_CALL_LOCK;
        f.americanCallInKind = 'airstrike';
        f.invulnTimer = 0.28;
        f.vx *= 0.2;
        this.soundQueue.push({ type: 'key_click' });
        this.spawnShockwave(f.x + f.facing * 12, f.y - 84, 72, '#3b82f6', 3.5, 0.22, 1, false);
        return;
      }
      // Base Skill 1: > LIBERTY SUPLEX — grounded shoulder sprint (zero teleport!), blockable pushback on guard, WWE overhead German Suplex slam on unblocked hit!
      f.action = 'skill1';
      f.actionTime = 0;
      f.actionDuration = 0.9;
      f.skill1Cooldown = COMBAT_TUNING.AMERICAN_SUPLEX_COOLDOWN;
      f.hitApplied = false;
      f.americanSuplexPhase = 'rush';
      f.americanSuplexTimer = 0;
      f.vx = f.facing * COMBAT_TUNING.AMERICAN_SUPLEX_RUSH_SPEED;
      f.vy = Math.min(0, f.vy * 0.2);
      f.squashX = 1.18;
      f.squashY = 0.84;
      this.soundQueue.push({ type: 'dash' });
      this.spawnSparkBurst(f.x - f.facing * 14, ARENA.FLOOR_Y - 4, 8, '#e7e5e4', 240, f.facing === 1 ? Math.PI : 0, 0.9);
      return;
    }

    if (f.fighterId === 'tdl') {
      if (isAwakened) {
        // Awakened Skill 1: Glitch-Step Execution — vanishes into red static, blinks through enemy 4 times + screen-wide crimson X-slash!
        f.action = 'skill1';
        f.actionTime = 0;
        f.actionDuration = 0.78;
        f.skill1Cooldown = COMBAT_TUNING.AWAKENED_SKILL1_COOLDOWN;
        f.invulnTimer = 0.72;
        f.hitApplied = false;
        f.glitchStepsLeft = COMBAT_TUNING.TDL_GLITCH_STEP_HITS;
        f.glitchStepTimer = 0.06;
        f.glitchStepXFlashDone = false;
        f.vx = 0;
        f.vy = 0;
        f.afterimageSpawnTimer = 0;
        this.soundQueue.push({ type: 'glitch_blink' });
        this.spawnShockwave(f.x, f.y - 54, 145, '#ff1744', 5, 0.22, 1, true);
        this.spawnCrackleCluster(f.x, f.y - 54, 7, '#ff5252');
        return;
      }
      // Base Skill 1: Virabot Swarm — launches 4 agile red Virabot spiders!
      f.action = 'skill1';
      f.actionTime = 0;
      f.actionDuration = 0.36;
      f.skill1Cooldown = COMBAT_TUNING.TDL_SKILL1_COOLDOWN;
      f.hitApplied = false;
      f.vx = -f.facing * 85;
      f.squashX = 0.9;
      f.squashY = 1.12;
      this.soundQueue.push({ type: 'virabot_launch' });
      this.spawnShockwave(f.x + f.facing * 26, f.y - 58, 108, '#ff1744', 4.5, 0.2, 1, true);
      return;
    }

    if (f.fighterId === 'admin') {
      const meta = getAdminSkillMeta(isAwakened, f.adminBlocks, f.adminSaveStateActive);
      const variant = meta.s1Variant;
      f.adminBlocks = Math.max(0, f.adminBlocks - meta.cost);
      f.adminActiveSkill = variant;
      f.action = 'skill1';
      f.actionTime = 0;
      f.hitApplied = false;
      f.adminLockoutDashActive = false;

      if (variant === 'system_lockout') {
        // Awakened Tier 2 S1 (Cost 4): > SYSTEM_LOCKOUT (Unblockable Command-Grab Dash -> 2.4s Inspection & 10s Seal!)
        f.actionDuration = 0.42;
        f.skill1Cooldown = COMBAT_TUNING.AWAKENED_SKILL1_COOLDOWN;
        f.adminLockoutDashActive = true;
        f.invulnTimer = 0.16;
        f.vx = f.facing * 1020;
        f.vy = Math.min(0, f.vy * 0.2);
        f.afterimageSpawnTimer = 0;
        this.triggerAdminTerminalPop(f, '> lock_target_skills()', '#ff2a4b');
        this.soundQueue.push({ type: 'lockout_grab' });
        this.spawnAdminTag(f.x, f.y - 98, 'cmd_tag', '> SYSTEM_LOCKOUT', '#ff2a4b', 152, 26, f.facing, 0.44);
        this.spawnShockwave(f.x, f.y - 54, 150, '#00ff66', 5, 0.24, 1, true);
        return;
      }

      if (variant === 'cmd_meteor') {
        // Awakened Tier 1 S1 (Cost 2): > cmd_meteor (5 overhead Terminal portals rain vertical emerald laser-code pillars!)
        f.actionDuration = 0.52;
        f.skill1Cooldown = COMBAT_TUNING.AWAKENED_SKILL1_COOLDOWN;
        f.invulnTimer = 0.14;
        f.vx = -f.facing * 75;
        f.vy = Math.min(0, f.vy * 0.2);
        this.triggerAdminTerminalPop(f, '> exec cmd_meteor()', '#00ff66');
        this.soundQueue.push({ type: 'rift_open' });
        this.spawnAdminTag(f.x, f.y - 102, 'cmd_tag', '> cmd_meteor', '#00ff66', 124, 24, f.facing, 0.44);
        this.spawnShockwave(f.x, f.y - 76, 138, '#00ff66', 4.6, 0.22, 1, true);
        return;
      }

      if (variant === 'thread_slash') {
        // Awakened Tier 0 S1 (Cost 0): > thread_slash (X-arc blade swing launching 2 interlocking emerald code-crescent waves!)
        f.actionDuration = 0.4;
        f.skill1Cooldown = COMBAT_TUNING.AWAKENED_SKILL1_COOLDOWN * 0.85;
        f.vx = f.facing * 160;
        f.vy = Math.min(0, f.vy * 0.2);
        this.triggerAdminTerminalPop(f, '> exec thread_slash()', '#00ff66');
        this.soundQueue.push({ type: 'swing_heavy' });
        this.spawnAdminTag(f.x, f.y - 98, 'cmd_tag', '> thread_slash', '#00ff66', 128, 24, f.facing, 0.4);
        return;
      }

      if (variant === 'zero_day_blitz') {
        // Base Tier 2 S1 (Cost 4): > zero_day_blitz (3-angle blink around opponent creating glowing laser-wire triangle -> detonation!)
        f.actionDuration = 0.78;
        f.skill1Cooldown = COMBAT_TUNING.ADMIN_SKILL1_COOLDOWN + 0.6;
        f.invulnTimer = 0.72;
        f.adminBlinkStep = 0;
        f.adminBlinkTimer = 0.06;
        f.vx = 0;
        f.vy = 0;
        f.afterimageSpawnTimer = 0;
        const cx = clamp(opp.x, ARENA.LEFT_WALL + 160, ARENA.RIGHT_WALL - 160);
        this.spawnAdminLaserTriangle(
          f.slot,
          cx - 128,
          ARENA.FLOOR_Y - 128,
          cx + 128,
          ARENA.FLOOR_Y - 46,
          cx,
          ARENA.FLOOR_Y - 186
        );
        this.triggerAdminTerminalPop(f, '> exec zero_day_blitz()', '#00ff66');
        this.soundQueue.push({ type: 'glitch_blink' });
        this.spawnAdminTag(f.x, f.y - 102, 'cmd_tag', '> zero_day_blitz', '#00ff66', 142, 24, f.facing, 0.46);
        this.spawnShockwave(f.x, f.y - 54, 140, '#00ff66', 5, 0.22, 1, true);
        return;
      }

      if (variant === 'cursor_slingshot') {
        // Base Tier 1 S1 (Cost 2): > cursor_slingshot (fires mouse-cursor tether -> reels in for flying knee!)
        f.actionDuration = 0.56;
        f.skill1Cooldown = COMBAT_TUNING.ADMIN_SKILL1_COOLDOWN;
        f.invulnTimer = 0.12;
        f.vx = -f.facing * 60;
        f.vy = Math.min(0, f.vy * 0.25);
        this.triggerAdminTerminalPop(f, '> exec cursor_slingshot()', '#00ff66');
        this.soundQueue.push({ type: 'cursor_zip' });
        this.spawnAdminTag(f.x, f.y - 98, 'cmd_tag', '> cursor_slingshot', '#00ff66', 146, 24, f.facing, 0.42);
        return;
      }

      // Base Tier 0 S1 (Cost 0): > gravity_box (flicks wrist tossing wireframe cube -> 2.2s zero-G field on floor!)
      f.actionDuration = 0.36;
      f.skill1Cooldown = COMBAT_TUNING.ADMIN_SKILL1_COOLDOWN;
      f.vx = -f.facing * 55;
      f.vy = Math.min(0, f.vy * 0.25);
      this.triggerAdminTerminalPop(f, '> exec gravity_box()', '#00ff66');
      this.soundQueue.push({ type: 'key_click' });
      this.spawnAdminTag(f.x, f.y - 98, 'cmd_tag', '> gravity_box', '#00ff66', 124, 24, f.facing, 0.4);
      return;
    }

    if (f.fighterId === 'azure') {
      if (isAwakened) {
        // Awakened Skill 1 (Azure Rework Part 2): Ten-Thousand Dragon Fist -> 1-Hand Charge -> Undulating Dragon Punch Finisher!
        f.action = 'skill1';
        f.actionTime = 0;
        f.actionDuration = 1.85;
        f.skill1Cooldown = COMBAT_TUNING.AWAKENED_SKILL1_COOLDOWN;
        f.hitApplied = false;
        f.azureUltS1Phase = 'barrage';
        f.azureUltS1Timer = 0;
        f.barrageShotsLeft = COMBAT_TUNING.AWAKENED_AZURE_DRAGON_FIST_COUNT;
        f.barrageTimer = 0.05;
        f.vx = f.facing * 220;
        f.vy = Math.min(0, f.vy * 0.2);
        f.squashX = 0.88;
        f.squashY = 1.14;
        f.afterimageSpawnTimer = 0;
        this.soundQueue.push({ type: 'dragon_roar' });
        this.spawnShockwave(f.x + f.facing * 26, f.y - 54, 130, '#38bdf8', 5, 0.24, 1, true);
        return;
      }
      // Base Skill 1: Shockwave Palm (ranged cyan wind blast)
      f.action = 'skill1';
      f.actionTime = 0;
      f.actionDuration = 0.34;
      f.skill1Cooldown = COMBAT_TUNING.SKILL1_COOLDOWN;
      f.hitApplied = false;
      f.vx = -f.facing * 110;
      f.squashX = 0.88;
      f.squashY = 1.12;
      this.soundQueue.push({ type: 'wind_blast' });
      return;
    }

    if (f.fighterId === 'void') {
      if (isAwakened) {
        // Awakened Skill 1: Void Rift Annihilation (tears open 3 spatial portals around opponent -> 3 converging shadow spears!)
        f.action = 'skill1';
        f.actionTime = 0;
        f.actionDuration = 0.54;
        f.skill1Cooldown = COMBAT_TUNING.AWAKENED_SKILL1_COOLDOWN;
        f.hitApplied = false;
        f.vx = -f.facing * 95;
        f.vy = Math.min(0, f.vy * 0.25);
        this.soundQueue.push({ type: 'rift_open' });
        this.spawnShockwave(f.x, f.y - 60, 128, '#9333ea', 4.8, 0.24, 1, true);
        return;
      }
      // Base Skill 1: Reworked Directional Shadow Step (fixed 240px forward dash + 180ms dark-smoke telegraph, NO auto-aim!)
      f.action = 'skill1';
      f.actionTime = 0;
      f.actionDuration = 0.48;
      f.skill1Cooldown = COMBAT_TUNING.VOID_SKILL1_COOLDOWN;
      f.invulnTimer = COMBAT_TUNING.VOID_SKILL1_INVULN;
      f.hitApplied = false;
      f.shadowDashTargetX = clamp(
        f.x + f.facing * COMBAT_TUNING.VOID_SKILL1_DASH_DIST,
        ARENA.LEFT_WALL + 24,
        ARENA.RIGHT_WALL - 24
      );
      f.vx = 0;
      f.vy = 0;
      f.afterimageSpawnTimer = 0;
      this.soundQueue.push({ type: 'teleport' });
      this.spawnShockwave(f.x, f.y - 52, 82, '#581c87', 3.8, 0.18, 0.85, false);
      this.spawnShockwave(f.shadowDashTargetX, f.y - 52, 68, '#7e22ce', 3.2, 0.18, 0.85, false);
      this.spawnSparkBurst(f.x, f.y - 52, 8, '#6b21a8', 190, 0, Math.PI * 2);
      this.spawnSparkBurst(f.shadowDashTargetX, f.y - 52, 6, '#3b0764', 140, -Math.PI * 0.5, Math.PI * 2);
      return;
    }

    if (isAwakened) {
      // Crimson Rework Package C — Awakened S1: Phantom Quartet Ambush (12s CD, Unblockable, Dodgeable by Double-Jump)
      f.action = 'skill1';
      f.actionTime = 0;
      f.actionDuration = 0.72;
      f.skill1Cooldown = 12.0;
      f.invulnTimer = 0.24;
      f.hitApplied = false;
      f.awakeningDashStep = 0;
      f.crimsonUltS1Phase = 'windup';
      f.crimsonUltS1Timer = 0;
      f.crimsonUltS1Hidden = false;
      f.crimsonUltS1TargetX = opp.x;
      f.crimsonUltS1TargetY = ARENA.FLOOR_Y - 220;
      f.vx = -f.facing * 70;
      f.vy = 0;
      f.afterimageSpawnTimer = 0;
      this.soundQueue.push({ type: 'skill1' });
      this.spawnShockwave(f.x, f.y - 54, 120, '#ff1f44', 4.5, 0.2, 1, true);
      return;
    }

    // Crimson Base Skill 1: Iaido Blink Slash
    f.action = 'skill1';
    f.actionTime = 0;
    f.actionDuration = COMBAT_TUNING.SKILL1_DURATION;
    f.skill1Cooldown = COMBAT_TUNING.SKILL1_COOLDOWN;
    f.invulnTimer = 0.24;
    f.hitApplied = false;
    f.vx = -f.facing * 120;
    f.vy = 0;
    f.afterimageSpawnTimer = 0;
    this.soundQueue.push({ type: 'skill1' });
  }

  private startSkill2(f: FighterState, opp: FighterState, moveX: number): void {
    if (f === this.player) this.playerSkill2BufferTimer = 0;
    if (f === this.dummy) this.dummySkill2BufferTimer = 0;
    if (Math.abs(moveX) > 0.15) {
      f.facing = moveX > 0 ? 1 : -1;
    } else if (Math.abs(opp.x - f.x) > 10) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    f.attackSeqId = ++this.globalAttackSeq;
    f.strikeLungeApplied = false;
    const isAwakened = f.awakeningTimer > 0;

    if (f.fighterId === 'physicist') {
      this.startPhysicistSkill2(f, opp, isAwakened);
      return;
    }

    if (f.fighterId === 'horse') {
      const prevPhase = f.horsePhase;
      const prevChainWindow = f.horseChainWindow;
      f.action = 'skill2';
      f.actionTime = 0;
      f.hitApplied = false;
      f.horseTimer = 0;
      f.horseBottleVisible = false;
      f.horseWhipVisible = false;
      f.horseRearTowardsOpp = false;
      f.horseSomersaultAngle = 0;
      f.horseWhipHits = 0;

      if (isAwakened) {
        if (prevPhase === 'rodeo_ride' || prevChainWindow === 'awk_s1') {
          // Ult Chain 1+2: > KAMIKAZE HORSE MISSILE (15.0s total | 16.0s CD | gravity backflip -> slow-mo rocket horse -> wall detonation -> grounded pose)
          f.skill2Cooldown = COMBAT_TUNING.HORSE_KAMIKAZE_COOLDOWN;
          f.actionDuration = COMBAT_TUNING.HORSE_KAMIKAZE_DURATION;
          f.horsePhase = 'kamikaze_backflip';
          f.horseChainWindow = 'none';
          f.horseChainTimer = 0;
          f.horseWhipVisible = false;
          opp.rodeoMountedBy = null;
          opp.rodeoIsTurbo = false;
          opp.horseDevolutionTimer = Math.max(opp.horseDevolutionTimer, COMBAT_TUNING.HORSE_DEVOLUTION_DURATION);
          opp.kamikazeChargeActive = false;
          opp.kamikazeOwnerSlot = f.slot;
          const chargeDir: 1 | -1 = opp.x >= ARENA.WIDTH * 0.5 ? 1 : -1;
          opp.facing = chargeDir;
          f.facing = chargeDir;
          f.grounded = false;
          f.vx = -chargeDir * 290;
          f.vy = -520;
          this.soundQueue.push({ type: 'devolve_curse' });
          this.soundQueue.push({ type: 'horse_neigh' });
          this.spawnShockwave(opp.x, opp.y - 52, 185, '#ef4444', 5.8, 0.3, 1, true);
          this.spawnFloatingNumber(f.x, f.y - 118, '> KAMIKAZE HORSE MISSILE!', '#ef4444', 1.28, true);
          return;
        }
        // Awakened S2: > HORSE DEVOLUTION (12.0s total | 15.0s CD | inhale -> sonic neigh 20s horse polymorph -> commanding aura)
        f.skill2Cooldown = COMBAT_TUNING.HORSE_DEVOLUTION_COOLDOWN;
        f.actionDuration = COMBAT_TUNING.HORSE_DEVOLUTION_ANIM_DURATION;
        f.horsePhase = 'devolve_rear';
        f.horseChainWindow = 'none';
        f.horseChainTimer = 0;
        f.vx = 0;
        this.soundQueue.push({ type: 'sunglasses_ting' });
        this.spawnShockwave(f.x, f.y - 62, 130, '#dc2626', 4.5, 0.24, 1, false);
        this.spawnFloatingNumber(f.x, f.y - 110, '> HORSE DEVOLUTION', '#dc2626', 1.18, true);
        return;
      }

      // Base Chain 1+2: > LAXATIVE ERUPTION (14.5s total | 16.0s CD | triggered during super_bomb_strain)
      if (prevPhase === 'super_bomb_strain' || prevChainWindow === 'base_s1') {
        f.skill2Cooldown = COMBAT_TUNING.HORSE_LAXATIVE_COOLDOWN;
        f.actionDuration = COMBAT_TUNING.HORSE_LAXATIVE_DURATION;
        f.horsePhase = 'laxative_pull';
        f.horseChainWindow = 'none';
        f.horseChainTimer = 0;
        f.horseBottleVisible = true;
        f.horseRearTowardsOpp = false;
        f.vx = 0;
        this.soundQueue.push({ type: 'hoof_clop' });
        this.spawnFloatingNumber(f.x, f.y - 116, '> LAXATIVE ERUPTION!', '#84cc16', 1.24, true);
        return;
      }

      // Base S2: > CRATER POUNCE & FLIP (10.5s total | 12.0s CD | coiled crouch -> crater pounce w/ 1.45s suspension -> rear -> 360° spike -> crater land)
      f.skill2Cooldown = COMBAT_TUNING.HORSE_POUNCE_COOLDOWN;
      f.actionDuration = COMBAT_TUNING.HORSE_POUNCE_DURATION;
      f.horsePhase = 'pounce_crouch';
      f.horseChainWindow = 'none';
      f.horseChainTimer = 0;
      f.vx = -f.facing * 120;
      this.soundQueue.push({ type: 'hoof_clop' });
      this.spawnFloatingNumber(f.x, f.y - 108, '> CRATER POUNCE & FLIP', '#f59e0b', 1.12, false);
      return;
    }

    if (f.fighterId === 'realman') {
      const hasFresh = f.realManFreshHair;
      f.action = 'skill2';
      f.actionTime = 0;
      f.hitApplied = false;
      f.realManFlurryHits = 0;
      f.realManCounterArmed = false;
      f.realManSunglassesOff = false;
      f.realManPhoneInHand = false;
      f.realManSmokeVanished = false;
      f.realManPeaceSign = false;
      f.realManGlarePull = false;

      if (isAwakened) {
        if (hasFresh) {
          // Enhanced Ult S2 (FRESH HAIR | 15.0s CD | Unrestricted ~8.0s): > CANCELLED + SNIPER
          f.realManFreshHair = false;
          f.skill2Cooldown = COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN;
          const pPose = f.slot === 'player' ? this.playerPose : this.dummyPose;
          this.spawnSparkBurst(pPose.head.x, pPose.head.y - 10, 10, '#fef08a', 250, f.facing === 1 ? Math.PI : 0, 1.3);
          f.realManChainOpener = 'none';
          f.realManChainTimer = 0;
          f.actionDuration = COMBAT_TUNING.REALMAN_Z_SNIPER_DURATION;
          f.realManPhase = 'z_photo';
          f.realManTimer = 0;
          f.realManPhoneInHand = true;
          f.realManFlurryHits = 1; // 1 = sniper-enhanced Z-Feed flag
          f.vx = 0;
          this.soundQueue.push({ type: 'phone_ping' });
          this.spawnFloatingNumber(f.x, f.y - 110, '> DARK WEB BOUNTY ON "Z"', '#ef4444', 1.18, true);
          return;
        }
        // Ult S2 (10.0s CD | Unrestricted ~5.8s): > CANCELLED ON "Z"
        f.skill2Cooldown = COMBAT_TUNING.REALMAN_ULT_S2_COOLDOWN;
        f.realManChainOpener = 'none';
        f.realManChainTimer = 0;
        f.actionDuration = COMBAT_TUNING.REALMAN_Z_FEED_DURATION;
        f.realManPhase = 'z_photo';
        f.realManTimer = 0;
        f.realManPhoneInHand = true;
        f.realManFlurryHits = 0; // 0 = standard Z-Feed
        f.vx = 0;
        this.soundQueue.push({ type: 'phone_ping' });
        this.spawnFloatingNumber(f.x, f.y - 110, '> CANCELLED ON "Z"', '#ef4444', 1.14, true);
        return;
      }

      if (hasFresh) {
        // Enhanced Base S2 (FRESH HAIR | 15.0s CD | <= 5.0s): > UNTOUCHABLE AURA WALK (60s: -30% spd, -20% dmg dealt)
        f.realManFreshHair = false;
        f.skill2Cooldown = COMBAT_TUNING.REALMAN_ENHANCED_COOLDOWN;
        const pPose = f.slot === 'player' ? this.playerPose : this.dummyPose;
        this.spawnSparkBurst(pPose.head.x, pPose.head.y - 10, 10, '#fef08a', 230, f.facing === 1 ? Math.PI : 0, 1.3);
        f.realManChainOpener = 'none';
        f.realManChainTimer = 0;
        f.actionDuration = COMBAT_TUNING.REALMAN_AURA_WALK_DURATION;
        f.realManPhase = 'aura_walk_stance';
        f.realManTimer = 0;
        f.vx = 0;
        this.soundQueue.push({ type: 'aura_step' });
        this.spawnFloatingNumber(f.x, f.y - 110, '> UNTOUCHABLE AURA WALK', '#facc15', 1.16, true);
        return;
      }

      // Base Chain 1+2 (16.0s CD | <= 5.0s): > PAPARAZZI AIR COMBO — triggered pressing S2 while target is stunned by S1!
      if (opp.flashGlareStunTimer > 0 && opp.flashGlareSourceSlot === f.slot) {
        f.skill2Cooldown = COMBAT_TUNING.REALMAN_CHAIN_COOLDOWN;
        f.skill1Cooldown = Math.max(f.skill1Cooldown, COMBAT_TUNING.REALMAN_CHAIN_COOLDOWN);
        f.realManChainOpener = 'none';
        f.realManChainTimer = 0;
        opp.flashGlareStunTimer = 0;
        opp.flashGlareSourceSlot = null;
        f.actionDuration = COMBAT_TUNING.REALMAN_AIR_COMBO_DURATION;
        f.realManPhase = 'air_flick';
        f.realManTimer = 0;
        f.realManSunglassesOff = true;
        f.vx = 0;
        this.spawnRealManGlassesDisc(f, opp, 'sky_flick');
        this.soundQueue.push({ type: 'chad_glint' });
        this.spawnFloatingNumber(f.x, f.y - 112, 'CHAIN 1+2! > PAPARAZZI AIR COMBO', '#facc15', 1.22, true);
        return;
      }

      // Base Normal S2 (8.0s CD | Blockable | <= 5.0s): > SELFIE BEATDOWN (420px spinning sunglasses throw)
      f.skill2Cooldown = COMBAT_TUNING.REALMAN_BASE_S2_COOLDOWN;
      f.actionDuration = COMBAT_TUNING.REALMAN_SELFIE_THROW_DURATION;
      f.realManPhase = 'selfie_throw';
      f.realManTimer = 0;
      f.vx = 0;
      this.soundQueue.push({ type: 'swing_light' });
      this.spawnFloatingNumber(f.x, f.y - 106, '> SELFIE BEATDOWN', '#fef08a', 1.05, false);
      return;
    }

    if (f.fighterId === 'strength') {
      if (isAwakened) {
        // Awakened Skill 2: > APEX DEVASTATION — 0.24s double-knee coil -> 480px blistering low sprint (pierces block -> 10.0s cinematic finisher pausing Awakening timer!)
        f.action = 'skill2';
        f.actionTime = 0;
        f.actionDuration = COMBAT_TUNING.STRENGTH_APEX_SPRINT_DURATION;
        f.skill2Cooldown = COMBAT_TUNING.STRENGTH_APEX_COOLDOWN;
        f.hitApplied = false;
        f.strengthPhase = 'apex_coil';
        f.strengthTimer = 0;
        f.vx = 0;
        f.vy = Math.min(0, f.vy * 0.2);
        f.squashX = 1.2;
        f.squashY = 0.8;
        this.soundQueue.push({ type: 'heavy_thud' });
        this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y, 1.3, true, f.facing);
        this.spawnShockwave(f.x, ARENA.FLOOR_Y - 6, 136, '#ef4444', 5, 0.26, 0.34, true);
        return;
      }
      // Base Skill 2: > UNSTOPPABLE BULLDOZER — 0.5s shoulder brace -> 480px Super Armor charge dragging target -> vaulting uppercut + 4.5s cracks!
      f.action = 'skill2';
      f.actionTime = 0;
      f.actionDuration = COMBAT_TUNING.STRENGTH_DOZER_TOTAL_DURATION;
      f.skill2Cooldown = COMBAT_TUNING.STRENGTH_DOZER_COOLDOWN;
      f.hitApplied = false;
      f.strengthPhase = 'dozer_brace';
      f.strengthTimer = 0;
      f.superArmorTimer = 1.75;
      f.vx = 0;
      f.vy = Math.min(0, f.vy * 0.2);
      f.squashX = 1.14;
      f.squashY = 0.86;
      this.strengthBulldozer = {
        active: true,
        attackerSlot: f.slot,
        victimSlot: opp.slot,
        facing: f.facing,
        timer: 0,
        duration: COMBAT_TUNING.STRENGTH_DOZER_TOTAL_DURATION,
        latched: false,
        uppercutDone: false,
      };
      this.soundQueue.push({ type: 'ground_drag' });
      this.spawnSparkBurst(f.x - f.facing * 18, ARENA.FLOOR_Y - 3, 8, '#fbbf24', 240, f.facing === 1 ? Math.PI : 0, 0.7);
      return;
    }

    if (f.fighterId === 'american') {
      if (isAwakened) {
        // Awakened Skill 2: > NUCLEAR FREEDOM — brief tactical briefcase call-in stance (1.65s) launching ballistic missile -> 4.0s atomic mushroom cloud!
        f.action = 'skill2';
        f.actionTime = 0;
        f.actionDuration = COMBAT_TUNING.AMERICAN_NUKE_CALL_LOCK;
        f.skill2Cooldown = COMBAT_TUNING.AWAKENED_SKILL2_COOLDOWN;
        f.hitApplied = false;
        f.americanCallInTimer = COMBAT_TUNING.AMERICAN_NUKE_CALL_LOCK;
        f.americanCallInKind = 'nuke';
        f.invulnTimer = 0.3;
        f.vx *= 0.2;
        this.soundQueue.push({ type: 'key_click' });
        this.spawnShockwave(f.x + f.facing * 22, f.y - 52, 85, '#dc2626', 4, 0.24, 1, false);
        return;
      }
      // Base Skill 2: > STAR-SPANGLED SHIELD — hurls spinning shield 650px outbound deflecting projectiles & curving smoothly back into catching hand!
      f.action = 'skill2';
      f.actionTime = 0;
      f.actionDuration = 0.44;
      f.skill2Cooldown = COMBAT_TUNING.AMERICAN_SHIELD_COOLDOWN;
      f.hitApplied = false;
      f.vx = -f.facing * 75;
      f.squashX = 0.92;
      f.squashY = 1.1;
      this.soundQueue.push({ type: 'swing_heavy' });
      return;
    }

    if (f.fighterId === 'tdl') {
      if (isAwakened) {
        // Awakened Skill 2: Vira-Core Cataclysm — charges pulsing dark-red core between both Vira-Blades -> colossal annihilation beam!
        f.action = 'skill2';
        f.actionTime = 0;
        f.actionDuration = 1.24;
        f.skill2Cooldown = COMBAT_TUNING.AWAKENED_SKILL2_COOLDOWN;
        f.hitApplied = false;
        f.cataclysmBeamFired = false;
        f.invulnTimer = 0.36;
        f.vx = -f.facing * 80;
        f.vy = Math.min(0, f.vy * 0.2);
        f.squashX = 0.88;
        f.squashY = 1.14;
        this.soundQueue.push({ type: 'cutscene_riser' });
        this.spawnShockwave(f.x + f.facing * 36, f.y - 58, 165, '#ff1744', 5.5, 0.28, 1, true);
        this.spawnCrackleCluster(f.x + f.facing * 38, f.y - 58, 7, '#ff5252');
        return;
      }
      // Base Skill 2: Crimson Meteor Volley — backflips mid-air firing 4 angled dark-red plasma fireballs!
      f.action = 'skill2';
      f.actionTime = 0;
      f.actionDuration = 0.62;
      f.skill2Cooldown = COMBAT_TUNING.TDL_SKILL2_COOLDOWN;
      f.hitApplied = false;
      f.barrageShotsLeft = COMBAT_TUNING.TDL_METEOR_COUNT;
      f.barrageTimer = 0.09;
      f.grounded = false;
      f.vy = -610;
      f.vx = -f.facing * 265;
      f.squashX = 0.84;
      f.squashY = 1.24;
      f.afterimageSpawnTimer = 0;
      this.soundQueue.push({ type: 'jump' });
      this.spawnShockwave(f.x, ARENA.FLOOR_Y - 4, 118, '#ff1744', 4.5, 0.2, 0.36, true);
      return;
    }

    if (f.fighterId === 'admin') {
      // Special Case: Awakened [SAVE_STATE] active -> Press 2 instantly rewinds Admin back for 0 blocks & detonates shockwave!
      if (isAwakened && f.adminSaveStateActive) {
        const oldX = f.x;
        const oldY = f.y;
        const destX = f.adminSaveStateX;
        const destY = f.adminSaveStateY;
        const destFacing = f.adminSaveStateFacing;
        const poseNow = f.slot === 'player' ? this.playerPose : this.dummyPose;
        this.spawnAfterimage(poseNow, f.fighterId, '#00ff66', 0.26);

        f.adminSaveStateActive = false;
        f.adminSaveStateTimer = 0;
        f.adminActiveSkill = 'ctrl_z_rewind';
        f.action = 'skill2';
        f.actionTime = 0;
        f.actionDuration = 0.24;
        f.skill2Cooldown = COMBAT_TUNING.AWAKENED_SKILL2_COOLDOWN;
        f.invulnTimer = 0.2;
        f.hitApplied = true;
        f.x = destX;
        f.y = destY;
        f.vx = 0;
        f.vy = 0;
        f.facing = destFacing;
        f.grounded = destY >= ARENA.FLOOR_Y - 2;

        this.triggerAdminTerminalPop(f, '> CTRL+Z // REWIND_OK', '#00ff66');
        this.soundQueue.push({ type: 'rewind_snap' });
        this.spawnSlashLine(oldX, oldY - 54, destX, destY - 54, 24, '#00ff66', '#ecfdf5', 0.24);
        this.spawnShockwave(oldX, oldY - 52, 185, '#00ff66', 6, 0.28, 1, true);
        this.spawnShockwave(destX, destY - 52, 118, '#a7f3d0', 4, 0.22, 1, false);
        this.spawnSparkBurst(oldX, oldY - 52, 14, '#00ff66', 440, 0, Math.PI * 2);
        this.addShake(0.62, destFacing, 0);

        // Detonate shockwave at Admin's previous location!
        if (Math.hypot(opp.x - oldX, opp.y - oldY) <= 178) {
          this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
          const dir: 1 | -1 = opp.x >= oldX ? 1 : -1;
          this.applyHit(f, opp, {
            damage: COMBAT_TUNING.ADMIN_REWIND_BOOM_DAMAGE,
            knockbackX: dir * 560,
            knockbackY: -310,
            energyGain: 0,
            hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: false,
            impactX: opp.x,
            impactY: opp.y - 54,
            slashAngle: dir === 1 ? -0.35 : Math.PI + 0.35,
            accentColor: '#00ff66',
            hitSound: 'digital_impact',
          });
        }
        return;
      }

      const meta = getAdminSkillMeta(isAwakened, f.adminBlocks, false);
      const variant = meta.s2Variant;
      f.adminBlocks = Math.max(0, f.adminBlocks - meta.cost);
      f.adminActiveSkill = variant;
      f.action = 'skill2';
      f.actionTime = 0;
      f.hitApplied = false;

      if (variant === 'kernel_panic') {
        // Awakened Tier 2 S2 (Cost 4): > kernel_panic (lifts enemy mid-air -> 0.35s green/black error screen -> skyward emerald data-beam!)
        f.actionDuration = COMBAT_TUNING.ADMIN_KERNEL_PANIC_DURATION;
        f.skill2Cooldown = COMBAT_TUNING.AWAKENED_SKILL2_COOLDOWN + 0.6;
        f.invulnTimer = 0.55;
        f.vx = 0;
        f.vy = 0;
        const beamX =
          Math.abs(opp.x - f.x) <= 580
            ? clamp(opp.x, ARENA.LEFT_WALL + 48, ARENA.RIGHT_WALL - 48)
            : clamp(f.x + f.facing * 240, ARENA.LEFT_WALL + 48, ARENA.RIGHT_WALL - 48);
        if (Math.abs(opp.x - beamX) <= 145 && opp.invulnTimer <= 0) {
          opp.suspendedTimer = 1.05;
          opp.y = Math.min(opp.y, ARENA.FLOOR_Y - 125);
          opp.vx = 0;
          opp.vy = 0;
          opp.grounded = false;
        }
        this.adminKernelPanic = {
          active: true,
          attackerSlot: f.slot,
          victimSlot: opp.slot,
          x: beamX,
          y: ARENA.FLOOR_Y - 125,
          timer: 0,
          duration: COMBAT_TUNING.ADMIN_KERNEL_PANIC_DURATION,
          errorFlashTimer: COMBAT_TUNING.ADMIN_KERNEL_PANIC_ERROR_FLASH,
          errorFlashDone: false,
          beamFired: false,
          beamLife: 0,
          tickTimer: 0,
        };
        this.triggerAdminTerminalPop(f, '> KERNEL_PANIC // 0xDEAD', '#00ff66');
        this.soundQueue.push({ type: 'kernel_panic' });
        this.spawnAdminTag(f.x, f.y - 104, 'cmd_tag', '> kernel_panic', '#00ff66', 136, 26, f.facing, 0.5);
        this.spawnShockwave(beamX, ARENA.FLOOR_Y - 4, 210, '#00ff66', 6, 0.34, 0.34, true);
        return;
      }

      if (variant === 'ctrl_z_rewind') {
        // Awakened Tier 1 S2 (Cost 2, Press 1): > ctrl_z_rewind (snaps fingers dropping 3.0s [SAVE_STATE] hologram!)
        f.actionDuration = 0.24;
        f.skill2Cooldown = 0.22; // Short debounce so Press 2 Rewind can trigger immediately!
        f.adminSaveStateActive = true;
        f.adminSaveStateX = f.x;
        f.adminSaveStateY = f.y;
        f.adminSaveStateFacing = f.facing;
        f.adminSaveStateTimer = COMBAT_TUNING.ADMIN_SAVE_STATE_DURATION;
        f.hitApplied = true;
        f.vx *= 0.4;
        this.triggerAdminTerminalPop(f, '> SAVE_STATE [3.0s]', '#00ff66');
        this.soundQueue.push({ type: 'rewind_snap' });
        this.spawnAdminTag(f.x, f.y - 100, 'cmd_tag', '[SAVE_STATE]', '#00ff66', 118, 24, f.facing, 0.44);
        this.spawnShockwave(f.x, f.y - 48, 110, '#00ff66', 4, 0.24, 1, false);
        return;
      }

      if (variant === 'pulse_wave') {
        // Awakened Tier 0 S2 (Cost 0): > pulse_wave (foot stomp erupting 4 sequential jagged emerald binary spikes!)
        f.actionDuration = 0.44;
        f.skill2Cooldown = COMBAT_TUNING.AWAKENED_SKILL2_COOLDOWN * 0.85;
        f.adminSpikeEnergyAwarded = 0;
        f.vx = -f.facing * 50;
        this.triggerAdminTerminalPop(f, '> exec pulse_wave()', '#00ff66');
        this.soundQueue.push({ type: 'stone_slam' });
        this.spawnAdminTag(f.x, f.y - 100, 'cmd_tag', '> pulse_wave', '#00ff66', 120, 24, f.facing, 0.44);
        return;
      }

      if (variant === 'task_terminate') {
        // Base Tier 2 S2 (Cost 4): > task_terminate (leaps high with colossal [END TASK] warhammer -> slams crater + data-pillar!)
        f.actionDuration = 0.78;
        f.skill2Cooldown = COMBAT_TUNING.ADMIN_SKILL2_COOLDOWN + 0.6;
        f.invulnTimer = 0.28;
        f.diveKickLaunched = false;
        f.adminHammerImpactDone = false;
        f.grounded = false;
        const dxToOpp = clamp(opp.x - f.x, -340, 340);
        f.vx = Math.abs(dxToOpp) > 40 ? dxToOpp * 1.4 : f.facing * 240;
        f.vy = -590;
        f.squashX = 0.84;
        f.squashY = 1.24;
        this.triggerAdminTerminalPop(f, '> exec task_terminate()', '#00ff66');
        this.soundQueue.push({ type: 'jump' });
        this.spawnAdminTag(f.x, f.y - 110, 'end_task_hammer', '[END TASK]', '#00ff66', 120, 38, f.facing, 0.68);
        this.spawnShockwave(f.x, ARENA.FLOOR_Y - 4, 130, '#00ff66', 4.6, 0.22, 0.34, true);
        return;
      }

      if (variant === 'popup_crush') {
        // Base Tier 1 S2 (Cost 2): > popup_crush (twin [FATAL ERROR] windows flank opponent and clamp shut on clap!)
        f.actionDuration = 0.52;
        f.skill2Cooldown = COMBAT_TUNING.ADMIN_SKILL2_COOLDOWN;
        f.vx = -f.facing * 45;
        const targetX =
          Math.abs(opp.x - f.x) <= 480
            ? clamp(opp.x, ARENA.LEFT_WALL + 110, ARENA.RIGHT_WALL - 110)
            : clamp(f.x + f.facing * 220, ARENA.LEFT_WALL + 110, ARENA.RIGHT_WALL - 110);
        this.spawnAdminPopupCrush(f.slot, targetX, Math.min(opp.y - 56, ARENA.FLOOR_Y - 58));
        this.triggerAdminTerminalPop(f, '> exec popup_crush()', '#00ff66');
        this.soundQueue.push({ type: 'key_click' });
        this.spawnAdminTag(f.x, f.y - 102, 'cmd_tag', '> popup_crush', '#00ff66', 126, 24, f.facing, 0.44);
        return;
      }

      // Base Tier 0 S2 (Cost 0): > firewall (hexagonal emerald counter shield for 0.65s -> [403 FORBIDDEN] blast!)
      f.actionDuration = COMBAT_TUNING.ADMIN_FIREWALL_DURATION;
      f.skill2Cooldown = COMBAT_TUNING.ADMIN_SKILL2_COOLDOWN;
      f.adminFirewallTimer = COMBAT_TUNING.ADMIN_FIREWALL_DURATION;
      f.adminFirewallTriggered = false;
      f.vx = 0;
      f.hitApplied = true;
      this.triggerAdminTerminalPop(f, '> enable firewall', '#00ff66');
      this.soundQueue.push({ type: 'key_click' });
      this.spawnAdminTag(f.x, f.y - 102, 'cmd_tag', '> firewall', '#00ff66', 102, 24, f.facing, 0.46);
      this.spawnShockwave(f.x + f.facing * 18, f.y - 56, 98, '#00ff66', 4, 0.24, 1, false);
      return;
    }

    if (f.fighterId === 'azure') {
      if (isAwakened) {
        // Awakened Skill 2 (Azure Rework Part 2): Thanh Long Giang Thien Cuoc (15.0s Cutscene, 125 DMG, 10s Frozen CD, Auto-Aim)
        f.action = 'skill2';
        f.actionTime = 0;
        f.actionDuration = 16.0;
        f.hitApplied = false;
        f.diveKickLaunched = false;
        f.azureUltS2Phase = 'windup';
        f.azureUltS2Timer = 0;
        f.vx = 0;
        f.vy = 0;
        f.facing = opp.x >= f.x ? 1 : -1;
        f.squashX = 1.12;
        f.squashY = 0.90;
        f.afterimageSpawnTimer = 0;
        const az = this.azureUltS2;
        az.active = true;
        az.ownerSlot = f.slot;
        az.phase = 'windup';
        az.timer = 0;
        az.phaseDuration = COMBAT_TUNING.AZURE_ULT_S2_WINDUP;
        az.realElapsed = 0;
        az.startX = f.x;
        az.skyY = ARENA.FLOOR_Y - 270;
        az.targetX = clamp(opp.x, ARENA.LEFT_WALL + 80, ARENA.RIGHT_WALL - 80);
        az.targetY = ARENA.FLOOR_Y;
        az.facing = f.facing;
        az.stompTriggered = false;
        az.impactApplied = false;
        az.dragonProgress = 0;
        az.tornadoProgress = 0;
        this.soundQueue.push({ type: 'azure_ult_charge' });
        this.spawnShockwave(f.x, f.y - 24, 130, '#38bdf8', 4.5, 0.26, 0.4, true);
        return;
      }

      // Base Skill 2 (Azure Rework Part 1 Skeleton): High-Jump Meteor Dive Kick
      // Phases: startup (0.10s interruptible) -> air_rise (~155px jump height) -> apex_hang (0.08s) -> descend_strike -> recovery (0.20s)
      f.action = 'skill2';
      f.actionTime = 0;
      f.actionDuration = 1.45;
      f.skill2Cooldown = COMBAT_TUNING.SKILL2_COOLDOWN;
      f.hitApplied = false;
      f.diveKickLaunched = false;
      f.azureBaseS2Phase = 'startup';
      f.azureBaseS2Timer = 0;
      f.vx *= 0.25;
      f.vy = 0;
      f.squashX = 1.18;
      f.squashY = 0.84;
      f.afterimageSpawnTimer = 0;
      return;
    }

    if (f.fighterId === 'void') {
      if (isAwakened) {
        // Awakened Skill 2: Singularity Collapse (true black hole levitates & crushes enemy mid-air -> inverted B&W detonation!)
        f.action = 'skill2';
        f.actionTime = 0;
        f.actionDuration = 0.52;
        f.skill2Cooldown = COMBAT_TUNING.AWAKENED_SKILL2_COOLDOWN;
        f.hitApplied = true;
        f.vx = -f.facing * 85;
        this.soundQueue.push({ type: 'vortex_pull' });
        this.soundQueue.push({ type: 'rift_open' });

        const targetX = clamp(
          Math.abs(opp.x - f.x) < 420 ? opp.x : f.x + f.facing * 240,
          ARENA.LEFT_WALL + 110,
          ARENA.RIGHT_WALL - 110
        );
        const targetY = ARENA.FLOOR_Y - 128;
        this.spawnVortex(
          f.slot,
          targetX,
          targetY,
          155,
          820,
          1.45,
          true,
          true,
          true,
          COMBAT_TUNING.AWAKENED_VOID_COLLAPSE_TICK
        );
        this.spawnShockwave(targetX, targetY, 240, '#e11d48', 6.5, 0.34, 1, true);
        this.addShake(0.62, f.facing, -1);
        return;
      }

      // Base Skill 2: Rebalanced Soul Pull
      f.action = 'skill2';
      f.actionTime = 0;
      f.actionDuration = 0.44;
      f.skill2Cooldown = COMBAT_TUNING.VOID_SKILL2_COOLDOWN;
      f.hitApplied = true;
      f.vx = -f.facing * 75;
      this.soundQueue.push({ type: 'vortex_pull' });

      const vx = clamp(f.x + f.facing * 170, ARENA.LEFT_WALL + 80, ARENA.RIGHT_WALL - 80);
      const vy = ARENA.FLOOR_Y - 76;
      this.spawnVortex(
        f.slot,
        vx,
        vy,
        COMBAT_TUNING.VOID_PULL_RADIUS,
        COMBAT_TUNING.VOID_PULL_STRENGTH,
        1.05,
        false,
        false,
        false,
        COMBAT_TUNING.VOID_PULL_TICK_DAMAGE
      );
      this.spawnShockwave(vx, vy, 118, '#a855f7', 4.2, 0.22, 1, true);
      return;
    }

    if (isAwakened) {
      // Crimson Rework v2.5.0 — Awakened Skill 2: CRIMSON WALL-PIN EXECUTION
      // 0.50s interruptible backward-lean javelin windup (NO 15s CD yet!) -> throw katana (15.0s CD starts here!)
      // Unblockable, Double-Jump dodgeable (<148px) -> impale chest -> fly to ACTUAL arena wall -> blink-teleport ->
      // slow-mo blade yank ("phụt cà chua" #1, 50 DMG) -> overhead flaming katana -> slow-mo execution cleave ("phụt cà chua" #2, 110 DMG) = 200 DMG!
      f.action = 'skill2';
      f.actionTime = 0;
      f.actionDuration = 1.05;
      f.hitApplied = false;
      f.crimsonWallExecPhase = 'windup';
      f.crimsonWallExecTimer = 0;
      f.crimsonKatanaThrown = false;
      f.vx = 0;
      f.vy = 0;
      f.squashX = 1.08;
      f.squashY = 0.92;

      const ex = this.crimsonWallExec;
      ex.active = true;
      ex.ownerSlot = f.slot;
      ex.phase = 'windup';
      ex.timer = 0;
      ex.phaseDuration = 0.5;
      ex.throwDir = f.facing;
      ex.bladeStartX = f.x + f.facing * 26;
      ex.bladeX = ex.bladeStartX;
      ex.bladeY = f.y - 54;
      ex.targetWallX = f.facing === 1 ? ARENA.RIGHT_WALL - 26 : ARENA.LEFT_WALL + 26;
      ex.wallPinY = ARENA.FLOOR_Y - 78;
      ex.impaleStartX = opp.x;
      ex.impaleStartY = opp.y;
      ex.realElapsed = 0;
      ex.bloodJetTimer = 0;
      ex.flameIntensity = 0;
      ex.wallDripIntensity = 0;
      ex.blinkArrived = false;
      ex.yankApplied = false;
      ex.cleaveApplied = false;

      this.soundQueue.push({ type: 'wall_exec_windup' });
      return;
    }

    // Crimson Base Skill 2: Rising Crescent (opens 0.5s Air Special combo window for S1!)
    f.action = 'skill2';
    f.actionTime = 0;
    f.actionDuration = COMBAT_TUNING.SKILL2_DURATION;
    f.skill2Cooldown = COMBAT_TUNING.SKILL2_COOLDOWN;
    f.crimsonSpecialPhase = 'none';
    f.crimsonSpecialTimer = 0;
    f.crimsonUltS1Phase = 'none';
    f.crimsonUltS1Timer = 0;
    f.crimsonUltS1Hidden = false;
    if (this.crimsonUltS1ActiveSlot === f.slot) this.crimsonUltS1ActiveSlot = null;
    f.crimsonAirComboWindow = 0.5;
    f.hitApplied = false;
    f.grounded = false;
    f.vx = f.facing * 240;
    f.vy = -660;
    f.squashX = 0.8;
    f.squashY = 1.28;
    f.afterimageSpawnTimer = 0;
    this.soundQueue.push({ type: 'skill2' });
    this.soundQueue.push({ type: 'stone_slam' });

    this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y, 1.15, true, f.facing);
    this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 4, 10, (-f.facing as 1 | -1), 460, true);
    this.spawnSlashArc(f.x + f.facing * 22, f.y - 46, f.facing, 185, 1.25, -1.9, 44, '#ff1f44', '#ffffff', 0.18, -0.14);
    this.spawnShockwave(f.x, ARENA.FLOOR_Y - 4, 118, '#ff2a4b', 4.5, 0.2, 0.34, true);
    this.spawnCrackleCluster(f.x + f.facing * 56, f.y - 90, 4, '#fef08a');
  }

  private startAwakening(f: FighterState, opp: FighterState, fromRemote = false): void {
    const profile = getFighterProfile(f.fighterId);
    const cutsceneDur =
      f.fighterId === 'tdl'
        ? COMBAT_TUNING.TDL_AWAKENING_CUTSCENE_DURATION
        : f.fighterId === 'admin'
          ? COMBAT_TUNING.ADMIN_AWAKENING_CUTSCENE_DURATION
          : f.fighterId === 'american'
            ? COMBAT_TUNING.AMERICAN_AWAKENING_CUTSCENE_DURATION
            : f.fighterId === 'strength'
              ? COMBAT_TUNING.STRENGTH_AWAKENING_CUTSCENE_DURATION
              : f.fighterId === 'realman'
                ? COMBAT_TUNING.REALMAN_AWAKENING_CUTSCENE_DURATION
                : f.fighterId === 'horse'
                  ? COMBAT_TUNING.HORSE_AWAKENING_CUTSCENE_DURATION
                  : f.fighterId === 'physicist'
                    ? COMBAT_TUNING.PHYSICIST_AWAKENING_CUTSCENE_DURATION
                    : f.fighterId === 'azure'
                      ? COMBAT_TUNING.AZURE_AWAKENING_CUTSCENE_DURATION
                      : COMBAT_TUNING.AWAKENING_CUTSCENE_DURATION;
    f.awakeningTimer = COMBAT_TUNING.AWAKENING_DURATION;
    f.energy = f.maxEnergy;
    f.skill1Cooldown = 0;
    f.skill2Cooldown = 0;
    f.recoveryTimer = 0;
    f.finisherRecoveryActive = false;
    f.awakeningDashStep = 0;
    f.barrageShotsLeft = 0;
    f.barrageTimer = 0;
    f.glitchStepsLeft = 0;
    f.glitchStepTimer = 0;
    f.glitchStepXFlashDone = false;
    f.cataclysmBeamFired = false;
    f.lockoutWindowTimer = 0;
    f.adminLockoutDashActive = false;
    f.adminRmBeamFired = false;
    f.americanSuplexPhase = 'none';
    f.americanSuplexTimer = 0;
    f.americanMinigunSpeed = 0;
    f.americanCallInTimer = 0;
    f.americanCallInKind = 'none';
    f.superArmorTimer = 0;
    f.strengthPhase = 'none';
    f.strengthTimer = 0;
    f.strengthAdrenalineLevel = 0;
    // Confirmed Decision: preserve f.realManFreshHair state unchanged across Awakening!
    f.realManPhase = 'none';
    f.realManTimer = 0;
    f.realManCombTimer = 0;
    f.realManChainOpener = 'none';
    f.realManChainTimer = 0;
    f.realManCounterArmed = false;
    f.realManSunglassesOff = false;
    f.realManPhoneInHand = false;
    f.realManSmokeVanished = false;
    f.realManPeaceSign = false;
    f.realManGlarePull = false;
    f.horsePhase = 'none';
    f.horseTimer = 0;
    f.horseChainWindow = 'none';
    if (f.fighterId === 'physicist') {
      this.initPhysicistAwakeningScene(f, opp);
    }
    f.horseChainTimer = 0;
    f.horseBottleVisible = false;
    f.horseWhipVisible = false;
    f.horseSunglassesOn = false;
    f.horseGlintTimer = 0;
    f.horseRearTowardsOpp = false;
    f.horseSomersaultAngle = 0;
    f.hitApplied = false;
    f.action = 'awaken';
    f.actionTime = 0;
    f.actionDuration = cutsceneDur;
    f.invulnTimer = cutsceneDur + 0.2;
    f.vx = 0;
    f.vy = 0;
    if (Math.abs(opp.x - f.x) > 8) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    this.awakeningCutsceneTimer = cutsceneDur;
    this.awakeningCutsceneDuration = cutsceneDur;
    this.awakeningCutsceneElapsed = 0;
    this.awakeningCutsceneStage = 1;
    this.awakeningCutsceneSlot = f.slot;
    if (this.gameMode === 'pvp' && !fromRemote && this.pvpRole) {
      const isLocalActor =
        (this.pvpRole === 'host' && f === this.player) ||
        (this.pvpRole === 'guest' && f === this.dummy);
      if (isLocalActor) {
        this.pendingCutsceneStarts.push({ duration: cutsceneDur, fighterId: f.fighterId });
      }
    }
    this.awakeningCutsceneFighterId = f.fighterId;
    this.cutsceneBeatsTriggered = 0;
    this.cutsceneCamZoom =
      f.fighterId === 'tdl' || f.fighterId === 'admin'
        ? 1.72
        : f.fighterId === 'american'
          ? 1.62
          : f.fighterId === 'strength'
            ? 1.4
            : f.fighterId === 'realman' || f.fighterId === 'horse'
              ? 1.48
              : f.fighterId === 'void'
                ? 1.48
                : 1.56;
    this.cutsceneCamOffsetX =
      f.fighterId === 'tdl'
        ? f.facing * 24
        : f.fighterId === 'admin'
          ? f.facing * 18
          : f.fighterId === 'american'
            ? f.facing * 12
            : f.fighterId === 'strength' || f.fighterId === 'realman' || f.fighterId === 'horse'
              ? f.facing * 8
              : 0;
    this.cutsceneCamOffsetY =
      f.fighterId === 'void'
        ? -44
        : f.fighterId === 'american'
          ? -24
          : f.fighterId === 'strength'
            ? 12
            : f.fighterId === 'realman' || f.fighterId === 'horse'
              ? -16
              : f.fighterId === 'tdl' || f.fighterId === 'admin'
                ? -18
                : -10;

    this.ultCenterX = f.x;
    this.ultCenterY = f.y - 58;
    this.ultOwnerColor = profile.awakening.auraColor;
    this.ultDarkenAlpha =
      f.fighterId === 'void'
        ? 0.94
        : f.fighterId === 'tdl' || f.fighterId === 'admin'
          ? 0.88
          : f.fighterId === 'strength'
            ? 0.7
            : f.fighterId === 'realman' || f.fighterId === 'horse'
              ? 0.78
              : f.fighterId === 'american'
                ? 0.56
                : 0.8;

    this.triggerImpactFlash(
      f.fighterId === 'admin'
        ? 'emerald_black'
        : f.fighterId === 'american'
          ? 'freedom_invert'
          : f.fighterId === 'strength' || f.fighterId === 'realman' || f.fighterId === 'horse'
            ? 'apex_bw'
            : f.fighterId === 'crimson' || f.fighterId === 'tdl'
              ? 'crimson_black'
              : 'bw',
      2
    );
    this.addShake(0.86, f.facing, 0);
    this.soundQueue.push({ type: 'cutscene_riser' });
    this.soundQueue.push({ type: 'awaken_cutscene' });
    this.spawnShockwave(f.x, f.y - 56, 260, profile.awakening.auraColor, 7, 0.38, 1, true);
    this.spawnShockwave(f.x, f.y - 56, 165, '#ffffff', 4.5, 0.24, 1, false);
    this.spawnSparkBurst(f.x, f.y - 54, 18, profile.awakening.auraColor, 520, -Math.PI * 0.5, Math.PI * 2);
  }

  private updateUltimate(f: FighterState, _opp: FighterState, dt: number): void {
    f.actionTime += dt;
    if (f.actionTime >= f.actionDuration) {
      f.action = f.grounded ? 'idle' : 'fall';
      f.actionTime = 0;
      f.actionDuration = 0;
    }
  }

  private updateActiveCombatAction(f: FighterState, opp: FighterState, dt: number): void {
    const progress = f.actionDuration > 0 ? f.actionTime / f.actionDuration : 1;

    if (f.action === 'dash') {
      if (!f.dashBurstLaunched && progress >= 0.2) {
        f.dashBurstLaunched = true;
        f.vx = f.facing * COMBAT_TUNING.DASH_SPEED;
        f.squashX = 1.32;
        f.squashY = 0.74;
        const prof = getFighterProfile(f.fighterId);
        this.spawnSparkBurst(f.x, f.y - 36, 12, prof.theme.glow, 320, f.facing === 1 ? Math.PI : 0, 1.15);
        this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 3, 6, (-f.facing as 1 | -1), 280, false);
        this.spawnShockwave(f.x, f.y - 38, 72, prof.theme.glow, 3.5, 0.2, 0.55, false);
      } else if (f.dashBurstLaunched) {
        f.vx = approach(f.vx, f.facing * 260, 2900 * dt);
      }
      return;
    }

    if (f.action === 'subskill' && f.fighterId === 'realman') {
      f.vx = approach(f.vx, 0, 2600 * dt);
      f.realManCombTimer = Math.max(0, f.actionDuration - f.actionTime);
      f.realManPhase = 'comb';
      f.realManTimer = clamp(progress, 0, 1);
      if (this.rand() < dt * 11) {
        const combPose = f.slot === 'player' ? this.playerPose : this.dummyPose;
        this.spawnSpark(
          combPose.handR.x + (this.rand() - 0.5) * 10,
          combPose.handR.y + (this.rand() - 0.5) * 8,
          -f.facing * (35 + this.rand() * 55),
          -40 - this.rand() * 50,
          2.2,
          '#fde047',
          0.34,
          0.92,
          -18,
          1.25
        );
      }
      return;
    }

    if (isM1Action(f.action)) {
      const peakStart =
        f.fighterId === 'realman'
          ? f.action === 'attack4'
            ? 0.44
            : 0.36
          : f.fighterId === 'void'
            ? COMBAT_TUNING.M1_PEAK_START + 0.02
            : COMBAT_TUNING.M1_PEAK_START;
      const isAwakened = f.awakeningTimer > 0;

      // Crisp forward step-in lunge + archetype-accurate VFX fire strictly on the peak extension frame!
      if (!f.strikeLungeApplied && progress >= peakStart) {
        f.strikeLungeApplied = true;

        if (f.horseDevolutionTimer > 0) {
          // Universal Devolved Quadruped Ram lunge
          f.vx = f.facing * 420;
          this.soundQueue.push({ type: 'hoof_slam' });
          this.spawnShockwave(f.x + f.facing * 36, f.y - 44, 72, '#f59e0b', 3.4, 0.2, 0.7, false);
        } else if (f.fighterId === 'physicist') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          const formulas = ['F = ma', 'p = mv', 'Δx / Δt', 'E = mc²'];
          f.vx = f.facing * (isFinisher ? 220 : 150);
          this.spawnSlashArc(
            f.x + f.facing * 24,
            f.y - 54,
            f.facing,
            isFinisher ? 128 : 96,
            stepIdx === 2 ? 0.95 : -0.85,
            stepIdx === 2 ? -0.95 : 0.72,
            isFinisher ? 22 : 14,
            '#cbd5e1',
            '#ffffff',
            isFinisher ? 0.2 : 0.14,
            stepIdx === 2 ? -0.25 : 0
          );
          spawnPhysicistFormula(
            this.physicistScene,
            formulas[stepIdx],
            f.x + f.facing * 56,
            f.y - 68 - stepIdx * 6,
            f.facing * 45,
            -22,
            0.36,
            isFinisher ? 1.15 : 0.92
          );
          if (isFinisher) {
            this.spawnShockwave(f.x + f.facing * 58, f.y - 56, 124, '#e2e8f0', 4.4, 0.22, 0.85, false);
          }
          this.spawnSparkBurst(f.x + f.facing * 44, f.y - 54, isFinisher ? 10 : 5, '#e2e8f0', isFinisher ? 340 : 210, f.facing === 1 ? 0 : Math.PI, 0.85);
        } else if (f.fighterId === 'horse') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          f.vx = f.facing * (isFinisher ? 260 : 185);
          this.soundQueue.push({ type: isFinisher ? 'hoof_slam' : 'hoof_clop' });
          this.spawnShockwave(
            f.x + f.facing * (isFinisher ? 52 : 38),
            f.y - (isFinisher ? 48 : 44),
            isFinisher ? 115 : 68,
            isAwakened ? '#facc15' : '#f59e0b',
            isFinisher ? 4.8 : 3.0,
            isFinisher ? 0.24 : 0.16,
            0.75,
            isFinisher
          );
          this.spawnSparkBurst(
            f.x + f.facing * 42,
            f.y - 46,
            isFinisher ? 12 : 6,
            isFinisher ? '#facc15' : '#dc2626',
            isFinisher ? 420 : 250,
            f.facing === 1 ? 0 : Math.PI,
            0.85
          );
        } else if (f.fighterId === 'realman') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          const actorPose = f.slot === 'player' ? this.playerPose : this.dummyPose;
          const anchor =
            stepIdx === 1 || isFinisher
              ? actorPose.footR
              : stepIdx === 2
                ? actorPose.kneeR
                : actorPose.handR;
          const cx = anchor.x + f.facing * 6;
          const cy = anchor.y;
          const baseDir = f.facing === 1 ? 0 : Math.PI;
          const primaryArc = isAwakened ? '#facc15' : '#fde047';
          const coreArc = '#ffffff';
          f.vx = f.facing * (isAwakened ? (isFinisher ? 520 : 320) : isFinisher ? 340 : 255);
          this.soundQueue.push({
            type: isFinisher ? 'heavy_thud' : stepIdx === 2 ? 'hit_heavy' : isAwakened ? 'sonic_punch' : 'swing_light',
          });
          if (stepIdx === 0) {
            // Hit 1 (Wing Chun Snap Jab): tight white-gold wind ring + crisp straight smear
            this.spawnSlashArc(cx - f.facing * 4, cy, f.facing, isAwakened ? 114 : 96, -0.75, 0.5, isAwakened ? 20 : 16, primaryArc, coreArc, 0.14, 0.06);
            this.spawnShockwave(cx + f.facing * 8, cy, isAwakened ? 78 : 64, '#fef08a', 3.4, 0.16, 0.48, false);
          } else if (stepIdx === 1) {
            // Hit 2 (Whip Roundhouse Kick): sweeping golden-white crescent across mid-level
            this.spawnSlashArc(cx - f.facing * 6, cy, f.facing, isAwakened ? 134 : 118, 0.92, -1.08, isAwakened ? 24 : 20, primaryArc, '#fef9c3', 0.16, -0.16);
          } else if (stepIdx === 2) {
            // Hit 3 (Clinched Rising Knee): sharp upward shock-cone into opponent's midsection
            this.spawnSlashArc(cx - f.facing * 4, cy, f.facing, isAwakened ? 118 : 102, 1.15, -0.78, isAwakened ? 22 : 18, primaryArc, coreArc, 0.15, -0.26);
            this.spawnKineticCone(cx, cy, f.facing === 1 ? -0.58 : Math.PI + 0.58, isAwakened ? 114 : 96, 38, primaryArc, coreArc, 0.15);
          } else {
            // Hit 4 (360° Spinning Heel Finisher): blazing golden-white heel arc + ground shockwave
            this.spawnSlashArc(f.x + f.facing * 14, f.y - 58, f.facing, isAwakened ? 156 : 140, -1.55, 0.88, isAwakened ? 32 : 26, '#facc15', '#ffffff', 0.2, -0.18);
            this.spawnShockwave(f.x + f.facing * 12, ARENA.FLOOR_Y - 4, isAwakened ? 195 : 175, '#facc15', 5.2, 0.26, 0.28, true);
          }
          this.spawnSparkBurst(cx + f.facing * 8, cy, isFinisher ? 12 : 6, '#fef08a', isFinisher ? 440 : 320, baseDir, 0.9);
        } else if (f.fighterId === 'strength') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const cx = f.x + f.facing * 44;
          const cy = f.y - 54;
          const baseDir = f.facing === 1 ? 0 : Math.PI;
          if (isAwakened) {
            // Awakened 4-Hit Savage Fury Combo — fiery red-orange air-friction arcs dragging target forward!
            const isFinisher = stepIdx === 3;
            f.vx = f.facing * (isFinisher ? 340 : 295);
            this.soundQueue.push({ type: isFinisher ? 'heavy_thud' : 'sonic_punch' });
            this.spawnKineticCone(cx, cy, baseDir + (stepIdx === 1 ? -0.18 : 0.05), isFinisher ? 138 : 114, isFinisher ? 58 : 44, '#ea580c', '#ffffff', 0.16);
            this.spawnShockwave(cx + f.facing * 28, cy, isFinisher ? 168 : 104, '#ef4444', isFinisher ? 5.8 : 4.2, 0.2, 0.82, isFinisher);
            this.spawnSparkBurst(cx + f.facing * 24, cy, isFinisher ? 14 : 8, '#fb923c', 440, baseDir, 1.0);
            if (isFinisher && f.grounded) {
              this.spawnStoneCrack('floor', f.x + f.facing * 52, ARENA.FLOOR_Y, 1.35, true, f.facing);
              this.spawnRockDebris(f.x + f.facing * 52, ARENA.FLOOR_Y - 4, 10, f.facing, 480, true);
            }
          } else {
            // Base 3-Hit Heavy Impact Combo
            const isFinisher = stepIdx === 2;
            f.vx = f.facing * (isFinisher ? 310 : stepIdx === 1 ? 260 : 240);
            if (stepIdx === 0) {
              // 1. Chest-Caving Straight Punch: white-gold pressure ring & back-air shockwave
              this.soundQueue.push({ type: 'sonic_punch' });
              this.spawnKineticCone(cx, cy, baseDir, 118, 44, '#f59e0b', '#ffffff', 0.16);
              this.spawnShockwave(cx + f.facing * 32, cy, 118, '#fef08a', 4.6, 0.2, 0.85, true);
              this.spawnShockwave(f.x - f.facing * 18, cy, 86, '#f8fafc', 3.4, 0.18, 0.65, false);
              this.spawnSparkBurst(cx + f.facing * 24, cy, 8, '#fde68a', 360, baseDir, 0.8);
            } else if (stepIdx === 1) {
              // 2. Rib-Crushing Liver Hook: 45 deg hip pivot + sharp sonic-boom cone behind fist
              this.soundQueue.push({ type: 'sonic_punch' });
              this.spawnKineticCone(cx, cy - 2, baseDir - f.facing * 0.22, 134, 52, '#f8fafc', '#fef08a', 0.17);
              this.spawnShockwave(cx + f.facing * 26, cy - 4, 132, '#f8fafc', 5, 0.2, 0.78, true);
              this.spawnSparkBurst(cx + f.facing * 22, cy - 4, 10, '#ffffff', 420, baseDir - f.facing * 0.2, 0.9);
            } else {
              // 3. Double-Axe Handle Slam Finisher: clasps both fists overhead slamming down cracking floor!
              f.vy = Math.max(f.vy, 680);
              this.soundQueue.push({ type: 'heavy_thud' });
              this.soundQueue.push({ type: 'stone_slam' });
              this.spawnKineticCone(cx, cy + 10, Math.PI * 0.5, 148, 64, '#f59e0b', '#ffffff', 0.2);
              this.spawnStoneCrack('floor', f.x + f.facing * 52, ARENA.FLOOR_Y, 1.45, false, f.facing);
              this.spawnRockDebris(f.x + f.facing * 52, ARENA.FLOOR_Y - 4, 11, f.facing, 500, false);
              this.spawnShockwave(f.x + f.facing * 52, ARENA.FLOOR_Y - 6, 195, '#f8fafc', 6.5, 0.26, 0.36, true);
            }
          }
        } else if (f.fighterId === 'american') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          if (isAwakened) {
            if (isFinisher) {
              // Awakened M1 Hit 4: Steps forward swinging massive Minigun barrel like a battering ram + explosive muzzle blast!
              f.vx = f.facing * 390;
              f.americanMinigunSpeed = 42;
              this.soundQueue.push({ type: 'swing_heavy' });
              this.soundQueue.push({ type: 'carpet_bomb' });
              const mx = f.x + f.facing * 56;
              const my = f.y - 52;
              this.spawnSlashArc(mx, my, f.facing, 185, -1.5, 0.9, 40, '#f59e0b', '#ffffff', 0.18, 0.1);
              this.spawnShockwave(mx + f.facing * 26, my, 190, '#f97316', 6.5, 0.24, 1, true);
              this.spawnShockwave(mx + f.facing * 26, my, 120, '#fef08a', 4.2, 0.18, 1, false);
              this.spawnSparkBurst(mx + f.facing * 22, my, 14, '#fbbf24', 480, f.facing === 1 ? 0 : Math.PI, 1.3);
            } else {
              // Awakened M1 Hits 1-3: Rotary Minigun burst sweep with muzzle flash & bouncing brass casings
              f.vx = f.facing * 120;
              f.americanMinigunSpeed = 52;
            }
          } else {
            // Base M1 (Boxing -> Bat -> Home Run Uppercut, NO GUNS!)
            f.vx = f.facing * (isFinisher ? 340 : stepIdx === 2 ? 295 : 250);
            const cx = f.x + f.facing * 40;
            const cy = f.y - 56;
            const baseDir = f.facing === 1 ? 0 : Math.PI;
            if (stepIdx === 0) {
              // 1. Left Jab with red-white-blue wind spiral
              this.soundQueue.push({ type: 'swing_light' });
              this.spawnKineticCone(cx, cy, baseDir, 96, 36, '#dc2626', '#ffffff', 0.15);
              this.spawnShockwave(cx + f.facing * 28, cy, 72, '#2563eb', 3.4, 0.16, 1, false);
              this.spawnSparkBurst(cx + f.facing * 22, cy, 6, '#ffffff', 300, baseDir, 0.7);
            } else if (stepIdx === 1) {
              // 2. Right Heavy Hook with hip pivot
              this.soundQueue.push({ type: 'swing_heavy' });
              this.spawnKineticCone(cx, cy - 4, baseDir - f.facing * 0.1, 114, 46, '#2563eb', '#fef2f2', 0.16);
              this.spawnShockwave(cx + f.facing * 32, cy - 4, 92, '#dc2626', 4.4, 0.18, 0.82, true);
              this.spawnSparkBurst(cx + f.facing * 26, cy - 4, 8, '#ef4444', 360, baseDir, 0.9);
            } else if (stepIdx === 2) {
              // 3. Two-Handed Horizontal Baseball Bat Swing — thick crimson-white Bezier arc + wood/metal sparks
              this.soundQueue.push({ type: 'swing_heavy' });
              this.spawnSlashArc(cx, cy, f.facing, 174, -1.65, 0.92, 38, '#dc2626', '#ffffff', 0.17, 0.08);
              this.spawnSparkBurst(cx + f.facing * 36, cy, 10, '#fbbf24', 390, baseDir, 1.1);
            } else {
              // 4. Home Run Uppercut Finisher — coiled 270° upward baseball bat arc!
              this.soundQueue.push({ type: 'swing_heavy' });
              this.spawnSlashArc(cx + f.facing * 8, cy - 6, f.facing, 198, 1.35, -2.25, 44, '#dc2626', '#ffffff', 0.22, -0.24);
              this.spawnShockwave(cx + f.facing * 34, cy - 16, 148, '#2563eb', 5, 0.22, 0.85, true);
              this.spawnSparkBurst(cx + f.facing * 32, cy - 18, 12, '#ffffff', 430, baseDir - f.facing * 0.55, 0.95);
              if (f.grounded) {
                this.spawnSparkBurst(f.x - f.facing * 12, ARENA.FLOOR_Y - 3, 6, '#d6d3d1', 180, f.facing === 1 ? Math.PI : 0, 0.7);
              }
            }
          }
        } else if (f.fighterId === 'tdl') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          f.vx = f.facing * (isFinisher ? 360 : isAwakened ? 310 : 275);
          this.soundQueue.push({ type: isFinisher ? 'swing_heavy' : 'swing_light' });

          if (isAwakened) {
            // Awakened TDL M1: Ultra-fast Vira-Blade twin-arm slashes leaving jagged red glitch-tear trails!
            const cx = f.x + f.facing * 42;
            const cy = f.y - 56;
            if (stepIdx === 0) {
              this.spawnSlashArc(cx, cy, f.facing, 178, -1.6, 0.72, 34, '#ff1744', '#ffe4e6', 0.14, 0.12);
              this.spawnCrackleBolt(cx - 45, cy - 26, cx + f.facing * 82, cy + 18, '#ff1744', 0.15);
            } else if (stepIdx === 1) {
              this.spawnSlashArc(cx, cy - 4, f.facing, 186, 1.0, -1.72, 36, '#ff1744', '#ffe4e6', 0.14, -0.18);
              this.spawnCrackleBolt(cx - 42, cy + 28, cx + f.facing * 86, cy - 30, '#ff5252', 0.15);
            } else if (stepIdx === 2) {
              this.spawnSlashLine(cx - 58, cy - 44, cx + 76, cy + 42, 26, '#ff1744', '#ffe4e6', 0.15);
              this.spawnSlashLine(cx - 58, cy + 42, cx + 76, cy - 44, 26, '#b91c1c', '#fda4af', 0.15);
              this.spawnCrackleCluster(cx + f.facing * 24, cy, 5, '#ff1744');
            } else {
              this.spawnSlashLine(cx - 72, cy - 68, cx + 92, cy + 56, 38, '#ff1744', '#ffffff', 0.18);
              this.spawnSlashLine(cx - 72, cy + 56, cx + 92, cy - 68, 38, '#dc2626', '#ffe4e6', 0.18);
              this.spawnShockwave(cx + f.facing * 36, cy, 178, '#ff1744', 5.5, 0.2, 0.65, true);
              this.spawnCrackleCluster(cx + f.facing * 32, cy, 6, '#ff5252');
              if (f.grounded) {
                this.spawnMoltenScar(f.x + f.facing * 12, ARENA.FLOOR_Y + 2, f.x + f.facing * 170, ARENA.FLOOR_Y + 2, 6, 'ground');
              }
            }
          } else {
            // Base TDL M1: Explosive red-energy punch -> spinning sweep kick -> double-palm thrust -> blazing crimson uppercut!
            const originX = f.x + f.facing * (isFinisher ? 44 : 40);
            const originY = stepIdx === 1 ? ARENA.FLOOR_Y - 14 : stepIdx === 3 ? f.y - 68 : f.y - 54;
            const baseDir = f.facing === 1 ? 0 : Math.PI;
            const dirAngle =
              stepIdx === 0
                ? baseDir
                : stepIdx === 1
                  ? baseDir + f.facing * 0.14
                  : stepIdx === 2
                    ? baseDir
                    : baseDir - f.facing * 1.05;
            this.spawnKineticCone(
              originX,
              originY,
              dirAngle,
              isFinisher ? 132 : stepIdx === 2 ? 112 : 90,
              isFinisher ? 58 : stepIdx === 2 ? 48 : 36,
              '#ff1744',
              '#ffe4e6',
              isFinisher ? 0.18 : 0.14
            );
            this.spawnShockwave(
              originX + Math.cos(dirAngle) * 34,
              originY + Math.sin(dirAngle) * 34,
              isFinisher ? 148 : stepIdx === 1 ? 110 : 88,
              '#ff1744',
              isFinisher ? 5.5 : 3.8,
              isFinisher ? 0.2 : 0.15,
              stepIdx === 1 ? 0.34 : 0.85,
              isFinisher || stepIdx === 2
            );
            this.spawnSparkBurst(
              originX + Math.cos(dirAngle) * 24,
              originY + Math.sin(dirAngle) * 24,
              isFinisher ? 12 : 6,
              '#ff5252',
              isFinisher ? 440 : 320,
              dirAngle,
              0.9
            );
            if (isFinisher && f.grounded) {
              this.spawnStoneCrack('floor', f.x + f.facing * 36, ARENA.FLOOR_Y, 1.1, true, f.facing);
              this.spawnRockDebris(f.x + f.facing * 42, ARENA.FLOOR_Y - 2, 7, f.facing, 380, true);
            }
          }
        } else if (f.fighterId === 'admin') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          f.vx = f.facing * (isFinisher ? 350 : isAwakened ? 305 : 265);
          this.soundQueue.push({ type: isFinisher ? 'swing_heavy' : 'swing_light' });

          const cx = f.x + f.facing * 44;
          const cy = f.y - 54;
          if (isAwakened) {
            // Awakened Digital Blade Combo: Tapered emerald Bezier slash trails + binary sparks!
            if (stepIdx === 0) {
              this.spawnSlashArc(cx, cy, f.facing, 178, -1.65, 0.74, 34, '#00ff66', '#ecfdf5', 0.14, 0.14);
            } else if (stepIdx === 1) {
              this.spawnSlashArc(cx, cy - 4, f.facing, 186, 1.0, -1.72, 36, '#10b981', '#ecfdf5', 0.14, -0.18);
            } else if (stepIdx === 2) {
              this.spawnSlashLine(cx - 56, cy - 18, cx + f.facing * 98, cy - 18, 28, '#00ff66', '#ffffff', 0.16);
              this.spawnAdminTag(cx + f.facing * 36, cy - 28, 'code_burst', '[>_]', '#00ff66', 44, 24, f.facing, 0.28);
            } else {
              this.spawnSlashArc(cx + f.facing * 8, cy - 6, f.facing, 210, -2.0, 0.92, 44, '#00ff66', '#ffffff', 0.18, 0.08);
              this.spawnShockwave(cx + f.facing * 42, cy, 168, '#00ff66', 5.2, 0.2, 0.65, true);
              if (f.grounded) {
                this.spawnStoneCrack('floor', f.x + f.facing * 44, ARENA.FLOOR_Y, 1.15, false, f.facing);
              }
            }
            this.spawnSparkBurst(cx + f.facing * 20, cy, isFinisher ? 12 : 7, '#00ff66', 380, f.facing === 1 ? 0 : Math.PI, 1.1);
          } else {
            // Base 4-Hit Terminal Martial Arts Combo:
            // 1: Palm strike (</>) | 2: Low spinning sweep (scanline arc) | 3: Elbow thrust (HITBOX rect) | 4: Airborne axe-kick ([ENTER])
            if (stepIdx === 0) {
              this.spawnSlashArc(cx, cy, f.facing, 124, -0.7, 0.75, 22, '#00ff66', '#ecfdf5', 0.14, 0.05);
              this.spawnAdminTag(cx + f.facing * 24, cy - 6, 'code_burst', '</>', '#00ff66', 48, 26, f.facing, 0.34);
            } else if (stepIdx === 1) {
              this.spawnSlashArc(cx, ARENA.FLOOR_Y - 16, f.facing, 138, 0.2, -0.95, 24, '#00ff66', '#a7f3d0', 0.15, 0.25);
              this.spawnAdminTag(cx + f.facing * 20, ARENA.FLOOR_Y - 18, 'scanline_arc', '0101', '#00ff66', 118, 22, f.facing, 0.3);
            } else if (stepIdx === 2) {
              this.spawnKineticCone(cx, cy, f.facing === 1 ? 0 : Math.PI, 108, 44, '#00ff66', '#ecfdf5', 0.14);
              this.spawnAdminTag(f.x + f.facing * 82, cy, 'hitbox_rect', 'HITBOX', '#00ff66', 74, 86, f.facing, 0.32);
            } else {
              this.spawnSlashArc(cx + f.facing * 8, cy - 10, f.facing, 168, -1.85, 0.85, 36, '#00ff66', '#ffffff', 0.18, 0.12);
              this.spawnAdminTag(f.x + f.facing * 72, ARENA.FLOOR_Y - 46, 'enter_key', '[ENTER]', '#00ff66', 84, 42, f.facing, 0.42);
              this.spawnShockwave(f.x + f.facing * 64, ARENA.FLOOR_Y - 4, 152, '#00ff66', 5.2, 0.22, 0.34, true);
              if (f.grounded) {
                this.spawnStoneCrack('floor', f.x + f.facing * 56, ARENA.FLOOR_Y, 1.15, false, f.facing);
                this.spawnRockDebris(f.x + f.facing * 56, ARENA.FLOOR_Y - 4, 8, f.facing, 410, false);
              }
            }
            this.spawnSparkBurst(cx + f.facing * 18, stepIdx === 1 ? ARENA.FLOOR_Y - 16 : cy, isFinisher ? 12 : 6, '#00ff66', 340, f.facing === 1 ? 0 : Math.PI, 1.0);
          }
        } else if (f.fighterId === 'azure') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          const lungeBoost = isAwakened ? 1.24 : 1;
          f.vx = f.facing * (isFinisher ? 350 : 265) * lungeBoost;
          this.soundQueue.push({ type: isFinisher ? 'swing_heavy' : 'swing_light' });

          // Unarmed Azure Martial Artist (Base & Awakened): ZERO sword slash arcs! Tight kinetic air-pressure cones + radial rings!
          const originX = f.x + f.facing * (isFinisher ? 44 : 38);
          const originY = f.y - (stepIdx === 2 ? 64 : 54);
          const baseDir = f.facing === 1 ? 0 : Math.PI;
          const dirAngle =
            stepIdx === 0
              ? baseDir + f.facing * 0.03
              : stepIdx === 1
                ? baseDir - f.facing * 0.06
                : stepIdx === 2
                  ? baseDir - f.facing * 0.62
                  : baseDir - f.facing * 0.08;

          const coneScale = isAwakened ? 1.38 : 1;
          this.spawnKineticCone(
            originX,
            originY,
            dirAngle,
            (isFinisher ? 116 : stepIdx === 2 ? 96 : 82) * coneScale,
            (isFinisher ? 54 : stepIdx === 2 ? 42 : 34) * coneScale,
            isAwakened ? '#0ea5e9' : isFinisher ? '#0284c7' : '#38bdf8',
            '#ffffff',
            isFinisher ? 0.17 : 0.14
          );
          this.spawnShockwave(
            originX + Math.cos(dirAngle) * (isFinisher ? 48 : 34),
            originY + Math.sin(dirAngle) * (isFinisher ? 48 : 34),
            (isFinisher ? 128 : 74) * (isAwakened ? 1.35 : 1),
            isAwakened ? '#0ea5e9' : '#38bdf8',
            isFinisher || isAwakened ? 5 : 3.2,
            isFinisher ? 0.18 : 0.14,
            isFinisher ? 0.72 : 1,
            isFinisher || isAwakened
          );
          if (isAwakened) {
            this.spawnShockwave(
              originX + Math.cos(dirAngle) * 62,
              originY + Math.sin(dirAngle) * 62,
              96,
              '#bae6fd',
              3.2,
              0.15,
              0.7,
              false
            );
          }
          this.spawnSparkBurst(
            originX + Math.cos(dirAngle) * 28,
            originY + Math.sin(dirAngle) * 28,
            isFinisher || isAwakened ? 10 : 5,
            '#bae6fd',
            isFinisher ? 420 : 290,
            dirAngle,
            0.85
          );
          if (isFinisher && f.grounded) {
            this.spawnMoltenScar(
              f.x + f.facing * 12,
              ARENA.FLOOR_Y + 2,
              f.x + f.facing * 138,
              ARENA.FLOOR_Y + 2,
              5,
              'ground'
            );
            this.spawnRockDebris(f.x + f.facing * 56, ARENA.FLOOR_Y - 2, 6, f.facing, 340, true);
          }
        } else if (f.fighterId === 'void') {
          const stepIdx = f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : 2;
          const isFinisher = stepIdx === 2;
          f.vx = f.facing * (isFinisher ? 325 : 240);
          this.soundQueue.push({ type: isFinisher ? 'swing_heavy' : 'swing_light' });

          // Awakened Void Reaper M1: 360-degree Eclipse Halberd Cyclone drags enemies into the center!
          if (isAwakened) {
            const distToOpp = Math.abs(opp.x - f.x);
            if (distToOpp > 42 && distToOpp < 390 && opp.invulnTimer <= 0) {
              const pullDir = opp.x >= f.x ? -1 : 1;
              opp.vx += pullDir * 600;
              opp.vy = Math.min(opp.vy, -95);
            }
            this.spawnShockwave(f.x, f.y - 54, 198, '#9333ea', 5.2, 0.2, 0.65, true);
            this.spawnShockwave(f.x, f.y - 54, 140, '#e11d48', 3.6, 0.16, 0.65, false);
          }

          // Scythe / Awakened 360 Eclipse Halberd crescent slash arcs
          const cx = isAwakened ? f.x : f.x + f.facing * 30;
          const cy = f.y - 54;
          if (stepIdx === 0) {
            this.spawnSlashArc(cx, cy, f.facing, isAwakened ? 196 : 152, -1.85, 0.88, isAwakened ? 36 : 30, '#9333ea', '#fda4af', 0.15, 0.14);
            if (isAwakened) {
              this.spawnSlashArc(cx, cy, (-f.facing as 1 | -1), 192, -1.85, 0.88, 30, '#e11d48', '#f5d0fe', 0.15, -0.14);
            }
          } else if (stepIdx === 1) {
            this.spawnSlashArc(cx + (isAwakened ? 0 : f.facing * 6), cy - 4, f.facing, isAwakened ? 202 : 160, 1.05, -1.78, isAwakened ? 38 : 32, '#e11d48', '#f5d0fe', 0.16, -0.18);
            if (isAwakened) {
              this.spawnSlashArc(cx, cy - 4, (-f.facing as 1 | -1), 196, 1.05, -1.78, 32, '#9333ea', '#f5d0fe', 0.16, 0.16);
            }
          } else {
            this.spawnSlashArc(cx + (isAwakened ? 0 : f.facing * 10), cy - 6, f.facing, isAwakened ? 218 : 184, -2.15, 0.96, 46, '#e11d48', '#ffffff', 0.18, 0.1);
            this.spawnSlashArc(cx + (isAwakened ? 0 : f.facing * 10), cy - 6, isAwakened ? (-f.facing as 1 | -1) : f.facing, isAwakened ? 212 : 168, 1.25, -1.85, 36, '#9333ea', '#f5d0fe', 0.17, -0.14);
            this.spawnShockwave(cx + (isAwakened ? 0 : f.facing * 54), cy - 6, isAwakened ? 195 : 130, '#e11d48', 4.8, 0.18, 0.65, true);
            if (f.grounded) {
              this.spawnMoltenScar(f.x - (isAwakened ? 140 : -10) * f.facing, ARENA.FLOOR_Y + 2, f.x + f.facing * 155, ARENA.FLOOR_Y + 2, 5.2, 'ground');
              this.spawnRockDebris(f.x + f.facing * 52, ARENA.FLOOR_Y - 2, 6, f.facing, 340, true);
            }
          }
        } else {
          const stepIdx = f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : 2;
          const isFinisher = stepIdx === 2;
          f.vx = f.facing * (isFinisher ? 340 : 255);
          this.soundQueue.push({ type: isFinisher ? 'swing_heavy' : 'swing_light' });

          // Awakened Crimson Swordsman M1: Dual-Katana X-Cross Blitz with Teleport Micro-Steps & Flying Crimson Crescents!
          if (isAwakened) {
            const dxOpp = opp.x - f.x;
            const distOpp = Math.abs(dxOpp);
            if (distOpp > 62 && distOpp < 340) {
              const stepDist = Math.min(78, distOpp - 52);
              const microDir: 1 | -1 = dxOpp >= 0 ? 1 : -1;
              f.facing = microDir;
              const poseNow = f.slot === 'player' ? this.playerPose : this.dummyPose;
              this.spawnAfterimage(poseNow, f.fighterId, '#ff1f44', 0.16);
              f.x = clamp(f.x + microDir * stepDist, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20);
              this.spawnShockwave(f.x, f.y - 54, 88, '#ff1f44', 3.4, 0.14, 0.6, false);
            }

            // Launch spinning crimson crescent blade (only when katana is in hand — bare-hand Domain fights pure fists!)
            this.spawnProjectile(
              f.slot,
              'crimson_crescent',
              f.x + f.facing * 56,
              f.y - 54,
              f.facing,
              1120,
              COMBAT_TUNING.AWAKENED_CRIMSON_CRESCENT_DAMAGE,
              36,
              116,
              '#ff1f44',
              '#fef08a',
              false,
              undefined,
              undefined,
              isFinisher
            );

            // Dual-katana X-cross slash visual!
            const cx = f.x + f.facing * 42;
            const cy = f.y - 54;
            this.spawnSlashLine(cx - 56, cy - 48, cx + 68, cy + 46, isFinisher ? 34 : 24, '#ff1744', '#ffffff', 0.16);
            this.spawnSlashLine(cx - 56, cy + 46, cx + 68, cy - 48, isFinisher ? 34 : 24, '#f97316', '#fef08a', 0.16);
          }

          // Katana crescent slash arcs strictly along blade sweep path (135ms–180ms)
          const cx = f.x + f.facing * 34;
          const cy = f.y - 54;
          if (stepIdx === 0) {
            this.spawnSlashArc(cx, cy - 4, f.facing, isAwakened ? 174 : 158, -1.7, 0.78, 34, '#ff2a4b', '#ffffff', 0.14, 0.15);
          } else if (stepIdx === 1) {
            this.spawnSlashArc(cx + f.facing * 8, cy + 2, f.facing, isAwakened ? 184 : 168, 0.98, -1.68, 36, '#ff1f44', '#ffffff', 0.15, -0.18);
          } else {
            this.spawnSlashArc(cx + f.facing * 14, cy - 6, f.facing, isAwakened ? 218 : 202, -2.1, 0.92, 48, '#ff0e38', '#ffffff', 0.18, 0.08);
            this.spawnShockwave(cx + f.facing * 56, cy - 6, 138, '#ff2a4b', 4.8, 0.18, 0.56, true);
            if (f.grounded) {
              this.spawnMoltenScar(f.x + f.facing * 10, ARENA.FLOOR_Y + 2, f.x + f.facing * 155, ARENA.FLOOR_Y + 2, 5.5, 'ground');
              this.spawnRockDebris(f.x + f.facing * 64, ARENA.FLOOR_Y - 2, 7, f.facing, 360, true);
            }
          }
        }
      }

      f.vx = approach(f.vx, 0, (f.strikeLungeApplied ? 1350 : 2400) * dt);

      // Awakened American M1 Hits 1–3: Smooth sweeping Rotary Minigun tracer stream + bouncing golden brass casings!
      if (
        f.fighterId === 'american' &&
        isAwakened &&
        f.action !== 'attack4' &&
        f.barrageShotsLeft > 0 &&
        f.barrageTimer <= 0 &&
        progress >= 0.22
      ) {
        const shotIdx = 3 - f.barrageShotsLeft;
        f.barrageShotsLeft -= 1;
        f.barrageTimer = 0.068;
        f.americanMinigunSpeed = 52;

        const muzzleX = f.x + f.facing * 68;
        const muzzleY = f.y - 52 + (shotIdx - 1) * 7;
        const endX = clamp(muzzleX + f.facing * 315, ARENA.LEFT_WALL, ARENA.RIGHT_WALL);
        const endY = muzzleY + (shotIdx - 1) * 16;

        this.soundQueue.push({ type: 'minigun_fire' });
        this.spawnSlashLine(muzzleX, muzzleY, endX, endY, 12, '#f59e0b', '#ffffff', 0.09);
        this.spawnShockwave(muzzleX, muzzleY, 54, '#fbbf24', 3.4, 0.12, 1, false);
        this.spawnSparkBurst(muzzleX, muzzleY, 4, '#fef08a', 380, f.facing === 1 ? 0 : Math.PI, 0.65);

        // Eject 2 spinning golden brass shell casings per burst that bounce on floor for 3.0s!
        this.spawnAmericanCasing(f.x + f.facing * 26, f.y - 54, f.facing);
        this.spawnAmericanCasing(f.x + f.facing * 24, f.y - 56, f.facing);

        // Check tracer hit along sweeping fire arc
        const dxToOpp = (opp.x - f.x) * f.facing;
        const dyToOpp = Math.abs(opp.y - f.y);
        if (dxToOpp >= -18 && dxToOpp <= 325 && dyToOpp <= 112) {
          this.applyHit(f, opp, {
            damage: Math.round(COMBAT_TUNING.AMERICAN_AWAKENED_M1_DAMAGES[Math.min(2, shotIdx)] * 0.45),
            knockbackX: f.facing * 125,
            knockbackY: -45,
            energyGain: 0,
            hitstop: 0.018,
            isHeavy: false,
            isFinisher: false,
            piercesBlock: false,
            impactX: opp.x - f.facing * 10,
            impactY: opp.y - 52 + (shotIdx - 1) * 8,
            slashAngle: 0.06 * (shotIdx - 1),
            accentColor: '#fbbf24',
            hitSound: 'hit_slash',
            allowParry: shotIdx === 0,
          });
        }
      }

      // Hitboxes ONLY active during peak limb/blade extension, NEVER during wind-up!
      if (!f.hitApplied && progress >= peakStart && progress <= COMBAT_TUNING.M1_PEAK_END) {
        if (f.horseDevolutionTimer > 0) {
          if (this.isTargetInMeleeRange(f, opp, 126, 108)) {
            f.hitApplied = true;
            this.applyHit(f, opp, {
              damage: COMBAT_TUNING.HORSE_DEVOLVED_RAM_DAMAGE,
              knockbackX: f.facing * 240,
              knockbackY: 0,
              energyGain: 2,
              hitstop: 0.055,
              isHeavy: false,
              isFinisher: false,
              piercesBlock: false,
              impactX: opp.x,
              impactY: opp.y - 48,
              slashAngle: 0,
              accentColor: '#f59e0b',
              hitSound: 'hoof_slam',
            });
          }
          return;
        } else if (f.fighterId === 'physicist') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          const reach = isAwakened
            ? isFinisher
              ? 166
              : 142
            : isFinisher
              ? 156
              : 132;
          const height = 116;
          if (this.isTargetInMeleeRange(f, opp, reach, height)) {
            f.hitApplied = true;
            const dmg = isAwakened
              ? PHYSICIST_TUNING.AWAKENED_M1_DAMAGES[stepIdx]
              : PHYSICIST_TUNING.BASE_M1_DAMAGES[stepIdx];
            const pushVx = isFinisher
              ? isAwakened
                ? 960
                : 840
              : [185, 205, 225][stepIdx];
            const pushVy = isFinisher
              ? isAwakened
                ? -480
                : -440
              : stepIdx === 2
                ? -35
                : 0;
            if (isFinisher) {
              this.spawnShockwave(opp.x, opp.y - 54, 175, '#f8fafc', 5.2, 0.26, 0.92, false);
              this.spawnSparkBurst(opp.x, opp.y - 54, 14, '#ffffff', 360, f.facing === 1 ? 0 : Math.PI, 0.9);
            }
            this.applyHit(f, opp, {
              damage: dmg,
              knockbackX: f.facing * pushVx,
              knockbackY: pushVy,
              energyGain: isFinisher ? COMBAT_TUNING.ENERGY_M1_FINISHER : COMBAT_TUNING.ENERGY_M1_HIT,
              hitstop: isFinisher ? 0.075 : 0.044,
              isHeavy: isFinisher,
              isFinisher,
              piercesBlock: false,
              impactX: opp.x,
              impactY: opp.y - 54,
              slashAngle: stepIdx === 2 ? -0.45 : 0,
              accentColor: '#e2e8f0',
              hitSound: isFinisher ? 'space_warp' : 'punch_light',
            });
          }
          return;
        } else if (f.fighterId === 'horse') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          const reach = isFinisher
            ? COMBAT_TUNING.HORSE_MELEE_REACH_FINISHER
            : COMBAT_TUNING.HORSE_MELEE_REACH_LIGHT;
          if (this.isTargetInMeleeRange(f, opp, reach, COMBAT_TUNING.HORSE_MELEE_HEIGHT)) {
            f.hitApplied = true;
            const dmg = isAwakened
              ? COMBAT_TUNING.HORSE_AWAKENED_M1_DAMAGES[stepIdx]
              : COMBAT_TUNING.HORSE_BASE_M1_DAMAGES[stepIdx];
            if (isFinisher) {
              this.triggerImpactFlash('bw', 2);
              this.spawnShockwave(opp.x, opp.y - 52, 165, '#f59e0b', 5.6, 0.28, 0.9, true);
              this.spawnSparkBurst(opp.x, opp.y - 52, 14, '#fef08a', 460, f.facing === 1 ? 0 : Math.PI, 1.15);
            }
            this.applyHit(f, opp, {
              damage: dmg,
              knockbackX: f.facing * (isFinisher ? 680 : COMBAT_TUNING.HORSE_M1_LIGHT_PUSH_VX),
              knockbackY: isFinisher ? -480 : 0,
              energyGain: isFinisher ? COMBAT_TUNING.ENERGY_M1_FINISHER : COMBAT_TUNING.ENERGY_M1_HIT,
              hitstop: isFinisher ? COMBAT_TUNING.HORSE_FINISHER_HITSTOP : 0.062,
              isHeavy: isFinisher,
              isFinisher,
              piercesBlock: false,
              impactX: opp.x,
              impactY: opp.y - 52,
              slashAngle: isFinisher ? -0.35 : 0,
              accentColor: isAwakened ? '#facc15' : '#dc2626',
              hitSound: isFinisher ? 'hoof_slam' : 'punch_light',
            });
          }
          return;
        } else if (f.fighterId === 'realman') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = stepIdx === 3;
          const reach = isFinisher
            ? COMBAT_TUNING.REALMAN_MELEE_REACH_FINISHER
            : COMBAT_TUNING.REALMAN_MELEE_REACH_LIGHT;
          const livePose = f.slot === 'player' ? this.playerPose : this.dummyPose;
          const limbAnchor =
            stepIdx === 1 || stepIdx === 3
              ? livePose.footR
              : stepIdx === 2
                ? livePose.kneeR
                : livePose.handR;
          if (this.isTargetInMeleeRange(f, opp, reach, COMBAT_TUNING.REALMAN_MELEE_HEIGHT)) {
            f.hitApplied = true;
            const impactDir = f.facing === 1 ? 0 : Math.PI;
            // Ground dust puff on planted foot + directional impact sparks right on contact!
            this.spawnSparkBurst(
              f.x - f.facing * 10,
              ARENA.FLOOR_Y - 3,
              isFinisher ? 8 : 4,
              '#cbd5e1',
              isFinisher ? 260 : 150,
              f.facing === 1 ? Math.PI - 0.25 : 0.25,
              0.75
            );
            this.spawnSparkBurst(
              opp.x - f.facing * 6,
              isFinisher ? opp.y - 70 : limbAnchor.y,
              isFinisher ? 16 : 9,
              isFinisher || isAwakened ? '#fef08a' : '#f8fafc',
              isFinisher ? 540 : 380,
              stepIdx === 2 ? (f.facing === 1 ? -0.6 : Math.PI + 0.6) : impactDir,
              0.95
            );
            if (isFinisher) {
              // CONFIRMED PHASE 1 RULE: Monochrome Impact Frame + heavy shake + 85ms hitstop on BOTH Base & Awakened Hit 4!
              this.triggerImpactFlash('bw', 2);
              this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, isAwakened);
              this.addShake(isAwakened ? 0.92 : 0.78, f.facing, -0.18);
              this.spawnSlashArc(
                f.x + f.facing * 16,
                f.y - 58,
                f.facing,
                isAwakened ? 112 : 102,
                -1.45,
                0.88,
                isAwakened ? 22 : 18,
                '#facc15',
                '#ffffff',
                0.22,
                -0.18
              );
              this.spawnShockwave(opp.x, opp.y - 68, isAwakened ? 190 : 165, '#facc15', 5.6, 0.26, 0.9, true);
            } else if (stepIdx === 0) {
              this.spawnShockwave(opp.x - f.facing * 6, limbAnchor.y, 76, '#fef08a', 3.4, 0.16, 0.5, false);
            } else if (stepIdx === 1) {
              this.spawnSlashLine(
                limbAnchor.x - f.facing * 22,
                limbAnchor.y + 8,
                opp.x + f.facing * 14,
                limbAnchor.y - 8,
                isAwakened ? 15 : 12,
                '#facc15',
                '#ffffff',
                0.15
              );
            } else {
              this.spawnKineticCone(
                opp.x - f.facing * 6,
                limbAnchor.y,
                f.facing === 1 ? -0.58 : Math.PI + 0.58,
                104,
                38,
                '#facc15',
                '#ffffff',
                0.16
              );
            }

            const hitstopDur = isFinisher
              ? COMBAT_TUNING.REALMAN_HEEL_KICK_HITSTOP
              : stepIdx === 0
                ? 0.06
                : 0.065;
            const dmg = isAwakened
              ? COMBAT_TUNING.REALMAN_AWAKENED_M1_DAMAGES[stepIdx]
              : COMBAT_TUNING.REALMAN_BASE_M1_DAMAGES[stepIdx];
            this.applyHit(f, opp, {
              damage: dmg,
              // HARD RULE (Real Man): Hits 1-3 apply ONLY ~22px push & ZERO vertical launch; ONLY Hit 4 launches!
              knockbackX: f.facing * (isFinisher ? (isAwakened ? 1160 : 1140) : COMBAT_TUNING.REALMAN_M1_LIGHT_PUSH_VX),
              knockbackY: isFinisher ? (isAwakened ? -340 : -320) : 0,
              energyGain: isAwakened
                ? 0
                : isFinisher
                  ? COMBAT_TUNING.ENERGY_M1_FINISHER
                  : COMBAT_TUNING.ENERGY_M1_HIT,
              hitstop: hitstopDur,
              isHeavy: isFinisher,
              isFinisher,
              piercesBlock: false,
              impactX: opp.x - f.facing * 6,
              impactY: isFinisher ? opp.y - 70 : limbAnchor.y,
              slashAngle: isFinisher ? -0.22 : stepIdx === 1 ? -0.18 : 0.12,
              accentColor: isFinisher || isAwakened ? '#facc15' : '#fef08a',
              hitSound: isFinisher ? 'heavy_thud' : stepIdx === 2 ? 'hit_heavy' : 'sonic_punch',
            });
          }
          return;
        } else if (f.fighterId === 'strength') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const isFinisher = isAwakened ? stepIdx === 3 : stepIdx === 2;
          const reach = isAwakened ? 158 : isFinisher ? 156 : 142;
          if (this.isTargetInMeleeRange(f, opp, reach, 128)) {
            f.hitApplied = true;
            if (isAwakened) {
              const dmg = COMBAT_TUNING.STRENGTH_AWAKENED_M1_DAMAGES[stepIdx];
              if (isFinisher) {
                // Hit 4: Collar-grab floor slam bouncing victim sharply upward!
                this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
                this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, 1.45, true, f.facing);
                this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 10, f.facing, 480, true);
              }
              this.applyHit(f, opp, {
                damage: dmg,
                knockbackX: f.facing * (isFinisher ? 440 : 185), // Hits 1-3 drag target forward tightly!
                knockbackY: isFinisher ? -610 : -70,
                energyGain: 0,
                hitstop: isFinisher ? COMBAT_TUNING.STRENGTH_FINISHER_HITSTOP : COMBAT_TUNING.HITSTOP_LIGHT,
                isHeavy: true,
                isFinisher,
                piercesBlock: false,
                impactX: opp.x - f.facing * 12,
                impactY: opp.y - 54,
                slashAngle: isFinisher ? Math.PI * 0.5 : 0.08,
                accentColor: '#f97316',
                hitSound: isFinisher ? 'heavy_thud' : 'sonic_punch',
              });
            } else {
              // Base 3-Hit Heavy Impact Combo
              const dmg = COMBAT_TUNING.STRENGTH_ATTACK_DAMAGES[Math.min(2, stepIdx)];
              if (isFinisher) {
                this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
                this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, 1.5, false, f.facing);
                this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 11, f.facing, 500, false);
              }
              this.applyHit(f, opp, {
                damage: dmg,
                knockbackX: f.facing * (isFinisher ? 780 : stepIdx === 1 ? 260 : 210),
                knockbackY: isFinisher ? -520 : stepIdx === 1 ? -110 : -55,
                energyGain: isFinisher ? COMBAT_TUNING.STRENGTH_FINISHER_ENERGY : COMBAT_TUNING.ENERGY_M1_HIT,
                hitstop: isFinisher ? COMBAT_TUNING.STRENGTH_FINISHER_HITSTOP : COMBAT_TUNING.HITSTOP_LIGHT * 1.15,
                isHeavy: true,
                isFinisher,
                piercesBlock: false,
                impactX: opp.x - f.facing * 12,
                impactY: opp.y - 56,
                slashAngle: isFinisher ? 0.65 : stepIdx === 1 ? -0.35 : 0.04,
                accentColor: isFinisher ? '#f59e0b' : '#f8fafc',
                hitSound: isFinisher ? 'heavy_thud' : 'sonic_punch',
              });
            }
          }
          return;
        }

        if (f.fighterId === 'american') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          // Awakened M1 Hits 1-3 are handled by sweeping Rotary Minigun bursts above
          if (isAwakened && stepIdx < 3) {
            f.hitApplied = true;
            return;
          }
          const isFinisher = stepIdx === 3;
          const reach = isAwakened ? 215 : stepIdx === 3 ? 168 : stepIdx === 2 ? 156 : 134;
          if (this.isTargetInMeleeRange(f, opp, reach, 124)) {
            f.hitApplied = true;
            if (isAwakened) {
              // Awakened M1 Hit 4: Heavy Minigun Stock Slam + Explosive Muzzle Blast!
              this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
              this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, 1.4, true, f.facing);
              this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 10, f.facing, 500, true);
              this.applyHit(f, opp, {
                damage: COMBAT_TUNING.AMERICAN_AWAKENED_M1_DAMAGES[3],
                knockbackX: f.facing * 820,
                knockbackY: -460,
                energyGain: 0,
                hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
                isHeavy: true,
                isFinisher: true,
                piercesBlock: false,
                impactX: opp.x - f.facing * 12,
                impactY: opp.y - 54,
                slashAngle: -0.25,
                accentColor: '#f97316',
                hitSound: 'carpet_bomb',
              });
            } else {
              // Base 4-Hit Boxing & Baseball Bat Combo
              const dmg = COMBAT_TUNING.AMERICAN_ATTACK_DAMAGES[stepIdx];
              if (stepIdx === 1) {
                // Right Heavy Hook visibly snaps opponent's head back!
                opp.recoilStrength = Math.max(opp.recoilStrength, 1.38);
              }
              if (isFinisher) {
                // Home Run Uppercut Finisher: 70ms hitstop freeze + wooden CRACK + diagonal launch + 2.5s star-spangled trail!
                this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
                this.spawnShockwave(opp.x, opp.y - 54, 185, '#dc2626', 6, 0.28, 1, true);
                this.spawnShockwave(opp.x, opp.y - 54, 130, '#ffffff', 4.2, 0.24, 1, false);
                this.spawnShockwave(opp.x, opp.y - 54, 96, '#2563eb', 3.5, 0.22, 1, false);
                this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, 1.25, false, f.facing);
                this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 9, f.facing, 470, false);
              }
              const beforeHp = opp.hp;
              this.applyHit(f, opp, {
                damage: dmg,
                knockbackX: f.facing * (isFinisher ? 830 : stepIdx === 2 ? 320 : 195),
                knockbackY: isFinisher ? -540 : stepIdx === 2 ? -140 : -55,
                energyGain: isFinisher ? COMBAT_TUNING.ENERGY_M1_FINISHER : COMBAT_TUNING.ENERGY_M1_HIT,
                hitstop: isFinisher ? COMBAT_TUNING.AMERICAN_HOMERUN_HITSTOP : COMBAT_TUNING.HITSTOP_LIGHT * 0.9,
                isHeavy: isFinisher || stepIdx >= 1,
                isFinisher,
                piercesBlock: false,
                impactX: opp.x - f.facing * 12,
                impactY: opp.y - 56,
                slashAngle: isFinisher ? -0.95 : stepIdx === 2 ? 0.14 : 0.04,
                accentColor: isFinisher ? '#dc2626' : stepIdx === 2 ? '#ef4444' : '#3b82f6',
                hitSound: isFinisher ? 'bat_crack' : stepIdx === 2 ? 'bat_crack' : stepIdx === 1 ? 'punch_heavy' : 'punch_light',
              });
              if (
                isFinisher &&
                opp.hp < beforeHp &&
                opp.action !== 'block' &&
                !(opp.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive)
              ) {
                opp.americanHomeRunTrailTimer = COMBAT_TUNING.AMERICAN_HOMERUN_TRAIL_DURATION;
              }
            }
          }
          return;
        }

        if (f.fighterId === 'tdl') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const reach = (stepIdx === 3 ? 156 : 136) + (isAwakened ? 34 : 0);
          if (this.isTargetInMeleeRange(f, opp, reach, 122)) {
            f.hitApplied = true;
            const isFinisher = stepIdx === 3;
            const dmg = isAwakened
              ? Math.round(COMBAT_TUNING.TDL_ATTACK_DAMAGES[stepIdx] * 1.18)
              : COMBAT_TUNING.TDL_ATTACK_DAMAGES[stepIdx];
            if (isFinisher) {
              this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
              this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, isAwakened ? 1.45 : 1.2, true, f.facing);
              this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 10, f.facing, 480, true);
            }
            const beforeHp = opp.hp;
            this.applyHit(f, opp, {
              damage: dmg,
              knockbackX: f.facing * (isFinisher ? 680 : stepIdx === 2 ? 320 : 185),
              knockbackY: isFinisher ? (isAwakened ? -440 : -580) : stepIdx === 1 ? -190 : -65,
              energyGain: isFinisher ? COMBAT_TUNING.ENERGY_M1_FINISHER : COMBAT_TUNING.ENERGY_M1_HIT,
              hitstop: isFinisher ? COMBAT_TUNING.HITSTOP_HEAVY : COMBAT_TUNING.HITSTOP_LIGHT * 0.9,
              isHeavy: isFinisher || stepIdx === 2,
              isFinisher,
              piercesBlock: false,
              impactX: opp.x - f.facing * 12,
              impactY: opp.y - 54,
              slashAngle: stepIdx === 3 ? -1.1 : stepIdx === 1 ? 0.25 : 0.08,
              accentColor: '#ff1744',
              hitSound: isAwakened
                ? isFinisher
                  ? 'hit_heavy'
                  : 'hit_slash'
                : isFinisher
                  ? 'punch_heavy'
                  : 'punch_light',
            });
            // Confirmed Phase 7 rule: Awakened Vira-Blade M1 applies refreshing 2.0s corruption burn stacking up to 3x!
            if (isAwakened && opp.hp < beforeHp && opp.action !== 'block' && !(opp.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive)) {
              opp.corruptionStacks = Math.min(
                COMBAT_TUNING.TDL_CORRUPTION_MAX_STACKS,
                opp.corruptionStacks + 1
              );
              opp.corruptionTimer = COMBAT_TUNING.TDL_CORRUPTION_DURATION;
              if (opp.corruptionTickTimer <= 0) {
                opp.corruptionTickTimer = COMBAT_TUNING.TDL_CORRUPTION_TICK_INTERVAL;
              }
              this.spawnCrackleCluster(opp.x, opp.y - 56, 3, '#ff1744');
            }
          }
          return;
        }

        if (f.fighterId === 'admin') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const reach = (stepIdx === 3 ? 156 : 136) + (isAwakened ? 28 : 0);
          if (this.isTargetInMeleeRange(f, opp, reach, 120)) {
            f.hitApplied = true;
            const isFinisher = stepIdx === 3;
            const dmg = isAwakened
              ? Math.round(COMBAT_TUNING.ADMIN_ATTACK_DAMAGES[stepIdx] * 1.16)
              : COMBAT_TUNING.ADMIN_ATTACK_DAMAGES[stepIdx];
            if (isFinisher) {
              this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
              this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, 1.2, false, f.facing);
              this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 9, f.facing, 460, false);
            }
            if (!isAwakened && stepIdx === 2) {
              // Frame the opponent cleanly inside a flashing green HITBOX wireframe!
              this.spawnAdminTag(opp.x, opp.y - 54, 'hitbox_rect', 'HITBOX', '#00ff66', 68, 96, f.facing, 0.36);
            }
            this.applyHit(f, opp, {
              damage: dmg,
              knockbackX: f.facing * (isFinisher ? 720 : stepIdx === 2 ? 270 : 185),
              knockbackY: isFinisher ? -430 : stepIdx === 1 ? -160 : -65,
              energyGain: isFinisher ? COMBAT_TUNING.ENERGY_M1_FINISHER : COMBAT_TUNING.ENERGY_M1_HIT,
              hitstop: isFinisher ? COMBAT_TUNING.HITSTOP_HEAVY : COMBAT_TUNING.HITSTOP_LIGHT * 0.9,
              isHeavy: isFinisher || stepIdx === 2,
              isFinisher,
              piercesBlock: false,
              impactX: opp.x - f.facing * 12,
              impactY: opp.y - 54,
              slashAngle: stepIdx === 3 ? 0.65 : stepIdx === 1 ? 0.2 : 0.08,
              accentColor: '#00ff66',
              hitSound: isFinisher ? 'hit_heavy' : 'digital_impact',
            });
          }
          return;
        }

        if (f.fighterId === 'azure') {
          const stepIdx =
            f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : f.action === 'attack3' ? 2 : 3;
          const reach = (stepIdx === 3 ? 164 : 130) + (isAwakened ? 30 : 0);
          if (this.isTargetInMeleeRange(f, opp, reach, 118)) {
            f.hitApplied = true;
            const isFinisher = stepIdx === 3;
            const dmg = isAwakened
              ? Math.round(COMBAT_TUNING.AZURE_ATTACK_DAMAGES[stepIdx] * 1.25)
              : COMBAT_TUNING.AZURE_ATTACK_DAMAGES[stepIdx];
            // Awakened Azure M1: launches target airborne on Hits 2 & 3, then slams them violently downward on Hit 4!
            let kbY = isFinisher ? -390 : stepIdx === 2 ? -330 : -55;
            if (isAwakened) {
              if (stepIdx === 1) kbY = -420;
              else if (stepIdx === 2) kbY = -520;
              else if (isFinisher) kbY = !opp.grounded ? 620 : -340;
            }
            if (isFinisher) {
              this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
              this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, isAwakened ? 1.45 : 1.15, true, f.facing);
              this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, isAwakened ? 11 : 8, f.facing, 480, true);
              if (isAwakened) {
                this.spawnShockwave(opp.x, opp.y - 42, 165, '#38bdf8', 5.5, 0.24, 0.55, true);
              }
            }
            this.applyHit(f, opp, {
              damage: dmg,
              knockbackX: f.facing * (isFinisher ? 780 : isAwakened ? 175 : 195),
              knockbackY: kbY,
              energyGain: isFinisher ? COMBAT_TUNING.ENERGY_M1_FINISHER : COMBAT_TUNING.ENERGY_M1_HIT,
              hitstop: isFinisher ? COMBAT_TUNING.HITSTOP_HEAVY : COMBAT_TUNING.HITSTOP_LIGHT * 0.85,
              isHeavy: isFinisher,
              isFinisher,
              piercesBlock: false,
              impactX: opp.x - f.facing * 12,
              impactY: opp.y - 56,
              slashAngle: stepIdx === 2 ? -0.95 : 0.1,
              accentColor: '#38bdf8',
              hitSound: isFinisher ? 'punch_heavy' : 'punch_light',
            });
          }
          return;
        }

        if (f.fighterId === 'void') {
          const stepIdx = f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : 2;
          const reach = isAwakened
            ? COMBAT_TUNING.AWAKENED_VOID_HALBERD_REACH
            : stepIdx === 2
              ? COMBAT_TUNING.VOID_REACH_FINISHER
              : COMBAT_TUNING.VOID_REACH_LIGHT;
          // Awakened Void M1 hits in BOTH directions (360-degree halberd cyclone)!
          const inRange = isAwakened
            ? Math.abs(opp.x - f.x) <= reach && Math.abs(opp.y - f.y) <= 118
            : this.isTargetInMeleeRange(f, opp, reach, 108);
          if (inRange) {
            f.hitApplied = true;
            const isFinisher = stepIdx === 2;
            const dmg = isAwakened
              ? Math.round(COMBAT_TUNING.VOID_ATTACK_DAMAGES[stepIdx] * 1.24)
              : COMBAT_TUNING.VOID_ATTACK_DAMAGES[stepIdx];
            if (isFinisher) {
              this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
              this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, 1.25, true, f.facing);
              this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 9, f.facing, 460, true);
            }
            const pullTowardCenter = opp.x >= f.x ? -1 : 1;
            this.applyHit(f, opp, {
              damage: dmg,
              knockbackX: isAwakened
                ? isFinisher
                  ? (opp.x >= f.x ? 1 : -1) * 760
                  : pullTowardCenter * 220
                : f.facing * (isFinisher ? 740 : 210),
              knockbackY: isFinisher ? -385 : !opp.grounded ? -245 : -85,
              energyGain: isFinisher ? COMBAT_TUNING.ENERGY_M1_FINISHER : COMBAT_TUNING.ENERGY_M1_HIT,
              hitstop: isFinisher ? COMBAT_TUNING.HITSTOP_HEAVY : COMBAT_TUNING.HITSTOP_LIGHT,
              isHeavy: isFinisher,
              isFinisher,
              piercesBlock: false,
              impactX: opp.x - f.facing * 14,
              impactY: opp.y - 56,
              slashAngle: stepIdx === 0 ? 0.5 : stepIdx === 1 ? -0.55 : 0.15,
              accentColor: '#e11d48',
              hitSound: isFinisher ? 'hit_heavy' : 'hit_slash',
            });
          }
          return;
        }

        // Crimson Swordsman 3-hit Katana / Awakened Dual-Katana X-Cross Combo
        const stepIdx = f.action === 'attack1' ? 0 : f.action === 'attack2' ? 1 : 2;
        const reach = (stepIdx === 2 ? 172 : 142) + (isAwakened ? 24 : 0);
        if (this.isTargetInMeleeRange(f, opp, reach, 108)) {
          f.hitApplied = true;
          const isFinisher = stepIdx === 2;
          const dmg = isAwakened
            ? Math.round(COMBAT_TUNING.ATTACK_DAMAGES[stepIdx] * 1.18)
            : COMBAT_TUNING.ATTACK_DAMAGES[stepIdx];
          if (isFinisher) {
            this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
            this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, 1.15, true, f.facing);
            this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 9, f.facing, 460, true);
          }
          this.applyHit(f, opp, {
            damage: dmg,
            knockbackX: f.facing * (isFinisher ? 760 : 200),
            knockbackY: isFinisher ? -370 : !opp.grounded ? -245 : -70,
            energyGain: isFinisher ? COMBAT_TUNING.ENERGY_M1_FINISHER : COMBAT_TUNING.ENERGY_M1_HIT,
            hitstop: isFinisher ? COMBAT_TUNING.HITSTOP_HEAVY : COMBAT_TUNING.HITSTOP_LIGHT,
            isHeavy: isFinisher,
            isFinisher,
            piercesBlock: false,
            impactX: opp.x - f.facing * 14,
            impactY: opp.y - 54,
            slashAngle: stepIdx === 0 ? 0.45 : stepIdx === 1 ? -0.62 : 0.12,
          });
        }
      }
      return;
    }

    if (f.action === 'skill1') {
      const isAwakened = f.awakeningTimer > 0;

      if (f.fighterId === 'horse') {
        this.updateHorseSkill1(f, opp, dt);
        return;
      }

      if (f.fighterId === 'realman') {
        // 1. Base Normal S1: > FLASH GLARE (two fingers dip sunglasses -> advancing 320px blinding light cone -> damage synced strictly to wavefront arrival!)
        if (f.realManPhase === 'flash_glare_windup' || f.realManPhase === 'flash_glare_beam') {
          f.vx = approach(f.vx, 0, 2500 * dt);
          if (f.realManPhase === 'flash_glare_windup') {
            f.realManTimer = clamp(f.actionTime / 0.26, 0, 1);
            f.realManGlarePull = true;
            if (f.actionTime >= 0.26) {
              f.realManPhase = 'flash_glare_beam';
              f.realManTimer = 0;
              f.hitApplied = true;
              this.soundQueue.push({ type: 'flash_glare' });
              this.spawnRealManGlareCone(f, COMBAT_TUNING.REALMAN_FLASH_GLARE_RANGE, 'glare', -1, true, false);
              this.triggerRealManCameraFlash('viewfinder', 0.26, '✨ FLASH GLARE!');
            }
            return;
          }
          f.realManTimer = clamp((f.actionTime - 0.26) / Math.max(0.01, f.actionDuration - 0.26), 0, 1);
          f.realManGlarePull = f.realManTimer < 0.72;
          return;
        }

        // 2. Base Chain 2+1: > LAMBORGHINI HIT & RUN (glare -> 1.0s white smoke vanish -> rear Lamborghini ram -> exit pose!)
        if (
          f.realManPhase === 'lambo_glare' ||
          f.realManPhase === 'lambo_vanish' ||
          f.realManPhase === 'lambo_ram' ||
          f.realManPhase === 'lambo_exit'
        ) {
          if (f.realManPhase === 'lambo_glare') {
            f.vx = approach(f.vx, 0, 2600 * dt);
            f.realManTimer = clamp(f.actionTime / 0.45, 0, 1);
            // Only advance to vanish if empowered sunglasses disc landed (actionDuration > 1.5s)
            if (f.actionDuration > 1.5 && f.actionTime >= 0.45) {
              f.realManPhase = 'lambo_vanish';
              f.realManTimer = 0;
              f.realManSmokeVanished = true;
              f.invulnTimer = Math.max(f.invulnTimer, 1.85);
              this.soundQueue.push({ type: 'lambo_rev' });
              this.spawnShockwave(f.x, f.y - 54, 185, '#f8fafc', 6.0, 0.34, 0.9, true);
              this.spawnSparkBurst(f.x, f.y - 52, 16, '#e2e8f0', 320, 0, Math.PI * 2);
              this.spawnFloatingNumber(f.x, f.y - 104, '💨 VANISHED!', '#f8fafc', 1.18, true);
            }
            return;
          }
          if (f.realManPhase === 'lambo_vanish') {
            // Exact 1.0s white smoke vanish before Lamborghini roars in from behind!
            f.vx = 0;
            f.realManSmokeVanished = true;
            f.invulnTimer = Math.max(f.invulnTimer, 0.6);
            f.realManTimer = clamp((f.actionTime - 0.45) / COMBAT_TUNING.REALMAN_LAMBO_VANISH_TIME, 0, 1);
            if (f.actionTime >= 0.45 + COMBAT_TUNING.REALMAN_LAMBO_VANISH_TIME) {
              f.realManPhase = 'lambo_ram';
              f.realManTimer = 0;
              this.spawnRealManLambo(f, 'ram');
              this.soundQueue.push({ type: 'lambo_rev' });
              this.addShake(0.55, f.facing, 0);
            }
            return;
          }
          if (f.realManPhase === 'lambo_ram') {
            f.realManSmokeVanished = true;
            f.invulnTimer = Math.max(f.invulnTimer, 0.4);
            f.realManTimer = clamp((f.actionTime - 1.45) / 1.0, 0, 1);
            if (this.realManLambo.active && this.realManLambo.owner === f.slot) {
              f.x = clamp(this.realManLambo.x, ARENA.LEFT_WALL + 42, ARENA.RIGHT_WALL - 42);
              f.y = ARENA.FLOOR_Y;
              f.vx = 0;
            }
            if (f.actionTime >= 2.45) {
              f.realManPhase = 'lambo_exit';
              f.realManTimer = 0;
              f.realManSmokeVanished = false;
              if (this.realManLambo.active && this.realManLambo.owner === f.slot) {
                this.realManLambo.phase = 'parked';
                this.realManLambo.vx = 0;
              }
              this.soundQueue.push({ type: 'chad_glint' });
              this.spawnShockwave(f.x, f.y - 60, 195, '#facc15', 5.4, 0.3, 1, true);
              this.spawnFloatingNumber(f.x, f.y - 114, 'UNBOTHERED ✨', '#facc15', 1.28, true);
            }
            return;
          }
          // lambo_exit (2.45s–3.40s)
          f.realManSmokeVanished = false;
          f.vx = approach(f.vx, 0, 2600 * dt);
          f.realManTimer = clamp((f.actionTime - 2.45) / Math.max(0.01, f.actionDuration - 2.45), 0, 1);
          return;
        }

        // 3. Enhanced Base S1 (FRESH HAIR): > PAPARAZZI BARRAGE (6 DSLR reporters behind Real Man fire sequential lens-anchored beams -> collision-synced dmg + 0.5s micro-stun!)
        if (f.realManPhase === 'paparazzi_pose' || f.realManPhase === 'paparazzi_barrage') {
          f.vx = approach(f.vx, 0, 2600 * dt);
          if (f.realManPhase === 'paparazzi_pose') {
            f.realManTimer = clamp(f.actionTime / 0.46, 0, 1);
            if (f.actionTime >= 0.46) {
              f.realManPhase = 'paparazzi_barrage';
              f.realManTimer = 0;
            }
            return;
          }
          f.realManTimer = clamp((f.actionTime - 0.46) / Math.max(0.01, f.actionDuration - 0.46), 0, 1);
          // 6 rapid sequential DSLR reporter flashes shooting strictly out of each reporter's (lensX, lensY)!
          const shotTimes = [0.54, 0.80, 1.06, 1.32, 1.58, 1.84];
          for (let w = 0; w < shotTimes.length; w++) {
            if (f.realManFlurryHits === w && f.actionTime >= shotTimes[w]) {
              f.realManFlurryHits = w + 1;
              const fn = this.realManFans[w];
              if (fn && fn.active && fn.owner === f.slot && fn.role === 'paparazzi') {
                fn.flashTimer = 0.26;
                const lens = getRealManFanLensPos(fn, this.worldTime);
                const aimDx = (opp.x - lens.x) * f.facing;
                const aimDy = opp.y - 68 - lens.y;
                const beamAngle = clamp(Math.atan2(aimDy, Math.max(120, Math.abs(aimDx))), -0.24, 0.24);
                const beamRange = clamp(Math.max(460, Math.abs(opp.x - lens.x) + 120), 460, 760);
                this.soundQueue.push({ type: 'camera_shutter' });
                if (w === 0 || w === 3) {
                  this.triggerRealManCameraFlash('viewfinder', 0.16, '📸 PAPARAZZI!');
                }
                // Shutter particles burst directly out of the reporter's DSLR lens!
                this.spawnSparkBurst(
                  lens.x,
                  lens.y,
                  5,
                  '#fef9c3',
                  320,
                  f.facing === 1 ? beamAngle : Math.PI - beamAngle,
                  0.45
                );
                this.spawnRealManGlareCone(f, beamRange, 'paparazzi', w, w === 0, w === shotTimes.length - 1, lens.x, lens.y, beamAngle);
              }
            }
          }
          // Disperse reporters cleanly after final flash fades
          if (f.actionTime >= 2.26) {
            for (const fn of this.realManFans) {
              if (fn.active && fn.owner === f.slot && fn.role === 'paparazzi') {
                fn.vx = -f.facing * 460;
                fn.facing = (-f.facing) as 1 | -1;
              }
            }
          }
          return;
        }

        // 4. Ult S1: > LAMBO & FAN STAMPEDE (UNBLOCKABLE! Hits synced strictly to Lambo bumper + charging fan crowd collisions!)
        if (
          f.realManPhase === 'stampede_summon' ||
          f.realManPhase === 'stampede_drive' ||
          f.realManPhase === 'stampede_return' ||
          f.realManPhase === 'stampede_exit'
        ) {
          f.invulnTimer = Math.max(f.invulnTimer, 0.35);
          if (f.realManPhase === 'stampede_summon') {
            f.vx = approach(f.vx, 0, 2600 * dt);
            f.realManTimer = clamp(f.actionTime / 0.85, 0, 1);
            if (f.actionTime >= 0.52) {
              f.realManSmokeVanished = true; // Hops inside Lamborghini
            }
            if (f.actionTime >= 0.85) {
              f.realManPhase = 'stampede_drive';
              f.realManTimer = 0;
              f.realManSmokeVanished = true;
              if (this.realManLambo.active && this.realManLambo.owner === f.slot) {
                this.realManLambo.vx = f.facing * 1280;
              }
              this.spawnRealManStampedeFans(f);
              this.soundQueue.push({ type: 'lambo_rev' });
              this.soundQueue.push({ type: 'crowd_roar' });
              this.spawnFloatingNumber(opp.x, opp.y - 124, 'UNBLOCKABLE STAMPEDE!', '#facc15', 1.36, true);
            }
            return;
          }
          if (f.realManPhase === 'stampede_drive') {
            f.realManSmokeVanished = true;
            f.realManTimer = clamp((f.actionTime - 0.85) / 3.3, 0, 1);
            // Hit 0: Strictly synced to Lamborghini front bumper crossing opponent hurtbox!
            if (f.realManFlurryHits === 0) {
              const car = this.realManLambo;
              const bumperX = car.x + car.facing * 108;
              const carContact =
                car.active &&
                car.owner === f.slot &&
                ((car.facing === 1 && bumperX >= opp.x - 28 && car.x - 108 <= opp.x + 28) ||
                  (car.facing === -1 && bumperX <= opp.x + 28 && car.x + 108 >= opp.x - 28));
              if (carContact || f.actionTime >= 1.85) {
                f.realManFlurryHits = 1;
                this.soundQueue.push({ type: 'heavy_thud' });
                this.addShake(0.62, f.facing, 0.2);
                this.spawnShockwave(opp.x, ARENA.FLOOR_Y - 12, 185, '#facc15', 5.2, 0.26, 0.4, true);
                this.spawnSparkBurst(opp.x, ARENA.FLOOR_Y - 22, 12, '#fef08a', 420, f.facing === 1 ? -0.2 : Math.PI + 0.2, 0.9);
                this.applyHit(f, opp, {
                  damage: COMBAT_TUNING.REALMAN_STAMPEDE_TICK_DAMAGE,
                  knockbackX: f.facing * 120,
                  knockbackY: 0,
                  energyGain: 0,
                  hitstop: 0.068,
                  isHeavy: true,
                  isFinisher: false,
                  piercesBlock: true,
                  impactX: opp.x,
                  impactY: ARENA.FLOOR_Y - 26,
                  slashAngle: 0,
                  accentColor: '#facc15',
                  hitSound: 'heavy_thud',
                  allowParry: false,
                });
                opp.tumbleAngle = f.facing * (Math.PI * 0.48);
                opp.hitstunTimer = Math.max(opp.hitstunTimer, 0.78);
              }
            } else if (f.realManFlurryHits >= 1 && f.realManFlurryHits < 4) {
              // Hits 1-3: Strictly synced to charging stampede fan crowd waves physically crossing opp.x!
              const waveIdx = f.realManFlurryHits; // 1, 2, 3
              const fanLeadIdx = waveIdx * 4 - 2; // fan indices 2, 6, 10
              const leadFan = this.realManFans[fanLeadIdx];
              const fanContact =
                leadFan &&
                leadFan.active &&
                leadFan.role === 'stampede' &&
                Math.abs(leadFan.x - opp.x) <= 68;
              const fallbackTime = 1.65 + waveIdx * 0.62;
              if (fanContact || f.actionTime >= fallbackTime) {
                f.realManFlurryHits = waveIdx + 1;
                const isLast = waveIdx === 3;
                this.soundQueue.push({ type: isLast ? 'heavy_thud' : 'crowd_roar' });
                this.addShake(isLast ? 0.88 : 0.48, f.facing, 0.25);
                if (isLast) this.triggerImpactFlash('bw', 2);
                this.spawnShockwave(opp.x, ARENA.FLOOR_Y - 8, isLast ? 260 : 165, '#facc15', isLast ? 6.8 : 4.2, 0.28, 0.34, true);
                this.spawnSparkBurst(opp.x, ARENA.FLOOR_Y - 12, isLast ? 16 : 11, '#fef08a', isLast ? 480 : 360, f.facing === 1 ? -0.35 : Math.PI + 0.35, 0.95);
                this.applyHit(f, opp, {
                  damage: isLast ? COMBAT_TUNING.REALMAN_STAMPEDE_FINISH_DAMAGE : COMBAT_TUNING.REALMAN_STAMPEDE_TICK_DAMAGE,
                  knockbackX: f.facing * (isLast ? 640 : 120),
                  knockbackY: isLast ? -320 : 0,
                  energyGain: 0,
                  hitstop: isLast ? 0.08 : 0.06,
                  isHeavy: true,
                  isFinisher: isLast,
                  piercesBlock: true, // STRICTLY UNBLOCKABLE!
                  impactX: opp.x,
                  impactY: ARENA.FLOOR_Y - 26,
                  slashAngle: 0,
                  accentColor: '#facc15',
                  hitSound: 'heavy_thud',
                  allowParry: false,
                });
                opp.tumbleAngle = f.facing * (Math.PI * 0.48);
                opp.hitstunTimer = Math.max(opp.hitstunTimer, isLast ? 1.2 : 0.72);
              }
            }
            if (f.actionTime >= 4.15) {
              f.realManPhase = 'stampede_return';
              f.realManTimer = 0;
              this.spawnRealManLambo(f, 'stampede_in');
              this.soundQueue.push({ type: 'lambo_drift' });
            }
            return;
          }
          if (f.realManPhase === 'stampede_return') {
            f.realManSmokeVanished = true;
            f.realManTimer = clamp((f.actionTime - 4.15) / 1.3, 0, 1);
            if (this.realManLambo.active && this.realManLambo.owner === f.slot) {
              f.x = clamp(this.realManLambo.x, ARENA.LEFT_WALL + 48, ARENA.RIGHT_WALL - 48);
              f.y = ARENA.FLOOR_Y;
              f.vx = 0;
            }
            if (f.actionTime >= 5.45) {
              f.realManPhase = 'stampede_exit';
              f.realManTimer = 0;
              f.realManSmokeVanished = false;
              if (this.realManLambo.active && this.realManLambo.owner === f.slot) {
                this.realManLambo.phase = 'parked';
                this.realManLambo.vx = 0;
              }
              this.soundQueue.push({ type: 'chad_glint' });
              this.spawnShockwave(f.x, f.y - 60, 220, '#facc15', 6.2, 0.34, 1, true);
            }
            return;
          }
          // stampede_exit (5.45s–6.40s)
          f.realManSmokeVanished = false;
          f.vx = approach(f.vx, 0, 2600 * dt);
          f.realManTimer = clamp((f.actionTime - 5.45) / Math.max(0.01, f.actionDuration - 5.45), 0, 1);
          return;
        }

        // 5. Enhanced Ult S1 (FRESH HAIR): > FAN DOGPILE COUNTER (fearless pose -> parry & shove -> fan mob physically converges then pummels!)
        if (
          f.realManPhase === 'dogpile_stance' ||
          f.realManPhase === 'dogpile_parry' ||
          f.realManPhase === 'dogpile_mob'
        ) {
          f.vx = approach(f.vx, 0, 2600 * dt);
          if (f.realManPhase === 'dogpile_stance') {
            f.realManTimer = clamp(progress, 0, 1);
            f.realManCounterArmed = progress < 0.94;
            if (this.rand() < dt * 9) {
              this.spawnSpark(
                f.x + (this.rand() - 0.5) * 34,
                f.y - 54 + (this.rand() - 0.5) * 44,
                (this.rand() - 0.5) * 40,
                -45 - this.rand() * 45,
                2.4,
                '#facc15',
                0.3,
                0.92,
                -15,
                1.2
              );
            }
            return;
          }
          if (f.realManPhase === 'dogpile_parry') {
            f.invulnTimer = Math.max(f.invulnTimer, 0.5);
            f.realManTimer = clamp(f.actionTime / 0.65, 0, 1);
            if (f.actionTime >= 0.65) {
              f.realManPhase = 'dogpile_mob';
              f.realManTimer = 0;
              opp.crowdDogpileTimer = 3.6;
              this.spawnRealManDogpileFans(f, opp);
              this.soundQueue.push({ type: 'crowd_roar' });
              this.spawnFloatingNumber(opp.x, opp.y - 124, 'FAN DOGPILE!', '#facc15', 1.42, true);
            }
            return;
          }
          // dogpile_mob (0.65s–5.0s): fan mob ONLY starts dealing pummel damage once fans physically arrive at opp.x!
          f.invulnTimer = Math.max(f.invulnTimer, 0.35);
          f.realManTimer = clamp((f.actionTime - 0.65) / Math.max(0.01, f.actionDuration - 0.65), 0, 1);
          let fansAtTarget = 0;
          for (const fn of this.realManFans) {
            if (fn.active && fn.owner === f.slot && fn.role === 'dogpile' && Math.abs(fn.x - opp.x) <= 78) {
              fansAtTarget += 1;
            }
          }
          const beatTimes = [1.30, 1.98, 2.66, 3.42];
          for (let b = 0; b < beatTimes.length; b++) {
            if (f.realManFlurryHits === b && f.actionTime >= beatTimes[b] && (fansAtTarget >= 3 || f.actionTime >= beatTimes[b] + 0.35)) {
              f.realManFlurryHits = b + 1;
              const isLast = b === 3;
              this.soundQueue.push({ type: isLast ? 'heavy_thud' : 'sonic_punch' });
              this.addShake(isLast ? 0.82 : 0.44, f.facing, 0.15);
              if (isLast) this.triggerImpactFlash('bw', 2);
              this.spawnSparkBurst(opp.x, opp.y - 34, isLast ? 15 : 10, '#fef08a', 390, 0, Math.PI * 2);
              this.spawnShockwave(opp.x, opp.y - 32, isLast ? 220 : 138, '#facc15', isLast ? 5.6 : 3.6, 0.24, 0.85, true);
              this.applyHit(f, opp, {
                damage: COMBAT_TUNING.REALMAN_DOGPILE_MOB_TICK_DAMAGE,
                knockbackX: f.facing * (isLast ? 760 : 40),
                knockbackY: isLast ? -340 : 0,
                energyGain: 0,
                hitstop: isLast ? 0.08 : 0.06,
                isHeavy: isLast,
                isFinisher: isLast,
                piercesBlock: true,
                impactX: opp.x,
                impactY: opp.y - 38,
                slashAngle: 0,
                accentColor: '#facc15',
                hitSound: isLast ? 'heavy_thud' : 'sonic_punch',
                allowParry: false,
              });
              if (!isLast) {
                opp.tumbleAngle = f.facing * (Math.PI * 0.48);
                opp.hitstunTimer = Math.max(opp.hitstunTimer, 0.85);
              }
            }
          }
          if (f.actionTime >= 3.85) {
            opp.crowdDogpileTimer = 0;
            for (const fn of this.realManFans) {
              if (fn.active && fn.owner === f.slot && fn.role === 'dogpile') {
                const outDir: 1 | -1 = fn.x >= opp.x ? 1 : -1;
                fn.vx = outDir * 520;
                fn.facing = outDir;
              }
            }
          }
          return;
        }
        return;
      }

      if (f.fighterId === 'strength') {
        if (isAwakened) {
          // Awakened Skill 1: > SAVAGE RAGDOLL — continuous grounded 420px sprint (blockable rush grab!)
          f.strengthPhase = 'ragdoll_sprint';
          f.strengthTimer = progress;
          if (progress < 0.78) {
            f.vx = approach(f.vx, f.facing * COMBAT_TUNING.STRENGTH_RAGDOLL_SPRINT_SPEED, 2200 * dt);
          } else {
            f.vx = approach(f.vx, 0, 2800 * dt);
          }
          if (f.grounded) {
            f.gaitPhase += dt * 18;
            if (this.rand() < dt * 24) {
              this.spawnSparkBurst(f.x - f.facing * 12, ARENA.FLOOR_Y - 3, 3, '#fca5a5', 210, f.facing === 1 ? Math.PI - 0.35 : 0.35, 0.75);
            }
          }
          if (!f.hitApplied && f.actionTime >= 0.04 && progress <= 0.84) {
            const dxToOpp = (opp.x - f.x) * f.facing;
            const dyToOpp = Math.abs(opp.y - f.y);
            if (dxToOpp >= -24 && dxToOpp <= 104 && dyToOpp <= 78 && opp.invulnTimer <= 0) {
              f.hitApplied = true;
              const oppBlocking =
                opp.action === 'block' || (opp.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive);
              if (oppBlocking) {
                // CONFIRMED PHASE 1 RULE: > SAVAGE RAGDOLL is blockable -> heavy guard drain (44) & pushback, NO grab!
                if (!opp.isDummy) {
                  opp.guardStamina = Math.max(0, opp.guardStamina - COMBAT_TUNING.STRENGTH_RAGDOLL_GUARD_DRAIN);
                }
                this.applyHit(f, opp, {
                  damage: 24,
                  knockbackX: f.facing * 320,
                  knockbackY: 0,
                  energyGain: 0,
                  hitstop: 0.045,
                  isHeavy: true,
                  isFinisher: false,
                  piercesBlock: false,
                  impactX: (f.x + opp.x) * 0.5,
                  impactY: f.y - 54,
                  slashAngle: 0,
                  accentColor: '#f97316',
                  hitSound: 'block_clang',
                });
                f.vx = -f.facing * 380;
                opp.vx = f.facing * 260;
                f.strengthPhase = 'none';
                f.actionTime = f.actionDuration;
                return;
              }
              // Unblocked -> synchronized 3-Slam Overhead Ankle Whip!
              this.strengthRagdoll = {
                active: true,
                attackerSlot: f.slot,
                victimSlot: opp.slot,
                facing: f.facing,
                timer: 0,
                duration: COMBAT_TUNING.STRENGTH_RAGDOLL_GRAB_DURATION,
                startX: f.x,
                slamsDone: 0,
                hurlDone: false,
              };
              f.strengthPhase = 'ragdoll_slam';
              f.strengthTimer = 0;
              this.soundQueue.push({ type: 'heavy_thud' });
              this.addShake(0.45, f.facing, 0);
              return;
            }
          }
          return;
        }

        // Base Skill 1: > SKULL-CRUSHER KNEE — 0.0–0.45s crouch anticipation -> 0.45–1.1s 440px grounded sprint!
        if (f.actionTime < COMBAT_TUNING.STRENGTH_KNEE_CROUCH_TIME) {
          f.strengthPhase = 'knee_crouch';
          f.strengthTimer = clamp(f.actionTime / COMBAT_TUNING.STRENGTH_KNEE_CROUCH_TIME, 0, 1);
          f.vx = approach(f.vx, 0, 2600 * dt);
          if (this.rand() < dt * 16) {
            this.spawnSpark(
              f.x - f.facing * 20 + (this.rand() - 0.5) * 26,
              f.y - 34 + (this.rand() - 0.5) * 22,
              f.facing * 70,
              -35 - this.rand() * 45,
              2.2,
              '#f8fafc',
              0.24,
              0.92,
              0,
              1.3
            );
          }
          return;
        }

        // 0.45s–1.1s: Physical Sprint Lunge (ZERO teleport!) kicking dense dust plumes
        const sprintProg = clamp(
          (f.actionTime - COMBAT_TUNING.STRENGTH_KNEE_CROUCH_TIME) /
            (COMBAT_TUNING.STRENGTH_KNEE_SPRINT_END - COMBAT_TUNING.STRENGTH_KNEE_CROUCH_TIME),
          0,
          1
        );
        if (f.strengthPhase !== 'knee_sprint') {
          f.strengthPhase = 'knee_sprint';
          this.soundQueue.push({ type: 'dash' });
          this.spawnSparkBurst(f.x - f.facing * 12, ARENA.FLOOR_Y - 3, 10, '#e7e5e4', 240, f.facing === 1 ? Math.PI : 0, 0.8);
        }
        f.strengthTimer = sprintProg;
        if (sprintProg < 0.8) {
          f.vx = approach(f.vx, f.facing * COMBAT_TUNING.STRENGTH_KNEE_SPRINT_SPEED, 2600 * dt);
        } else {
          f.vx = approach(f.vx, 0, 2800 * dt);
        }
        if (f.grounded) {
          f.gaitPhase += dt * 18;
          if (this.rand() < dt * 26) {
            this.spawnSparkBurst(f.x - f.facing * 12, ARENA.FLOOR_Y - 3, 3, '#e7e5e4', 200, f.facing === 1 ? Math.PI - 0.35 : 0.35, 0.75);
          }
        }

        if (!f.hitApplied && sprintProg <= 0.88) {
          const dxToOpp = (opp.x - f.x) * f.facing;
          const dyToOpp = Math.abs(opp.y - f.y);
          if (dxToOpp >= -24 && dxToOpp <= 104 && dyToOpp <= 78 && opp.invulnTimer <= 0) {
            f.hitApplied = true;
            const oppBlocking =
              opp.action === 'block' || (opp.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive);
            if (oppBlocking) {
              // CONFIRMED PHASE 1 RULE: Base > SKULL-CRUSHER KNEE is blockable -> heavy guard drain (42) & pushback, NO grab!
              if (!opp.isDummy) {
                opp.guardStamina = Math.max(0, opp.guardStamina - COMBAT_TUNING.STRENGTH_KNEE_GUARD_DRAIN);
              }
              this.applyHit(f, opp, {
                damage: 24,
                knockbackX: f.facing * 310,
                knockbackY: 0,
                energyGain: 3,
                hitstop: 0.045,
                isHeavy: true,
                isFinisher: false,
                piercesBlock: false,
                impactX: (f.x + opp.x) * 0.5,
                impactY: f.y - 54,
                slashAngle: 0,
                accentColor: '#f8fafc',
                hitSound: 'block_clang',
              });
              f.vx = -f.facing * 380;
              opp.vx = f.facing * 420;
              f.strengthPhase = 'none';
              f.actionTime = f.actionDuration;
              return;
            }
            // Unblocked -> Enter Head Clamp & 0.2x Slow-Mo X-Ray Knee Grab!
            this.strengthKneeGrab = {
              active: true,
              attackerSlot: f.slot,
              victimSlot: opp.slot,
              facing: f.facing,
              timer: 0,
              duration: COMBAT_TUNING.STRENGTH_KNEE_GRAB_DURATION,
              startX: f.x,
              kneeHitDone: false,
              launchDone: false,
            };
            f.strengthPhase = 'knee_impact';
            f.strengthTimer = 0;
            this.soundQueue.push({ type: 'heavy_thud' });
            this.addShake(0.42, f.facing, 0);
            return;
          }
        }
        return;
      }

      if (f.fighterId === 'american') {
        if (isAwakened) {
          // Awakened Skill 1: > EAGLE AIRSTRIKE — holds brief tactical radio call-in stance while 3 fighter jets roar across sky!
          f.vx = approach(f.vx, 0, 1500 * dt);
          if (!f.hitApplied && f.actionTime >= 0.36) {
            f.hitApplied = true;
            this.spawnAmericanAirstrike(f, opp);
          }
          return;
        }

        // Base Skill 1: > LIBERTY SUPLEX — Phase 1 grounded shoulder sprint (zero teleport!) with continuous dust plumes
        f.americanSuplexPhase = 'rush';
        f.americanSuplexTimer = progress;
        const decelStart = 0.72;
        if (progress < decelStart) {
          f.vx = approach(f.vx, f.facing * COMBAT_TUNING.AMERICAN_SUPLEX_RUSH_SPEED, 1800 * dt);
        } else {
          // Grounded deceleration skid at end of whiffed rush
          f.vx = approach(f.vx, 0, 2600 * dt);
        }
        if (f.grounded) {
          f.gaitPhase += dt * 16;
          if (this.rand() < dt * 22) {
            this.spawnSparkBurst(
              f.x - f.facing * 12,
              ARENA.FLOOR_Y - 3,
              3,
              '#e7e5e4',
              190,
              f.facing === 1 ? Math.PI - 0.35 : 0.35,
              0.75
            );
          }
        }

        if (!f.hitApplied && f.actionTime >= 0.05 && progress <= 0.8) {
          const dxToOpp = (opp.x - f.x) * f.facing;
          const dyToOpp = Math.abs(opp.y - f.y);
          if (dxToOpp >= -24 && dxToOpp <= 102 && dyToOpp <= 76 && opp.invulnTimer <= 0) {
            f.hitApplied = true;
            const oppBlocking =
              opp.action === 'block' || (opp.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive);
            if (oppBlocking) {
              // CONFIRMED PHASE 1 RULE: > LIBERTY SUPLEX is a BLOCKABLE rush grab -> absorbs cleanly with guard drain & mutual pushback (NO grab)!
              this.applyHit(f, opp, {
                damage: 24,
                knockbackX: f.facing * 310,
                knockbackY: 0,
                energyGain: 3,
                hitstop: 0.045,
                isHeavy: true,
                isFinisher: false,
                piercesBlock: false,
                impactX: (f.x + opp.x) * 0.5,
                impactY: f.y - 54,
                slashAngle: 0,
                accentColor: '#3b82f6',
                hitSound: 'block_clang',
              });
              f.vx = -f.facing * 390;
              opp.vx = f.facing * 260;
              f.americanSuplexPhase = 'none';
              f.actionTime = f.actionDuration; // end sprint immediately on block pushback
              this.spawnShockwave((f.x + opp.x) * 0.5, f.y - 54, 128, '#93c5fd', 4.5, 0.22, 1, false);
              return;
            }

            // Unblocked contact -> enter synchronized 3-Phase WWE German Suplex Grab & Crater Slam!
            const startX = clamp((f.x + opp.x) * 0.5, ARENA.LEFT_WALL + 96, ARENA.RIGHT_WALL - 96);
            this.americanSuplexGrab = {
              active: true,
              attackerSlot: f.slot,
              victimSlot: opp.slot,
              timer: 0,
              duration: COMBAT_TUNING.AMERICAN_SUPLEX_GRAB_DURATION,
              startX,
              startY: ARENA.FLOOR_Y,
              facing: f.facing,
              slammed: false,
            };
            f.x = startX;
            f.americanSuplexPhase = 'lift';
            f.americanSuplexTimer = 0;
            this.soundQueue.push({ type: 'punch_heavy' });
            this.addShake(0.45, f.facing, 0);
            this.spawnShockwave(opp.x, opp.y - 56, 125, '#dc2626', 4.8, 0.22, 1, true);
            return;
          }
        }
        return;
      }

      if (f.fighterId === 'tdl') {
        if (isAwakened) {
          // Awakened TDL Skill 1: Glitch-Step Execution — blinks through enemy 4 times from alternating angles -> massive screen-wide crimson X-slash!
          f.glitchStepTimer -= dt;
          if (f.glitchStepsLeft > 0 && f.glitchStepTimer <= 0) {
            const stepNum = COMBAT_TUNING.TDL_GLITCH_STEP_HITS - f.glitchStepsLeft; // 0, 1, 2, 3
            f.glitchStepsLeft -= 1;
            f.glitchStepTimer = 0.115;

            const side: 1 | -1 = stepNum % 2 === 0 ? 1 : -1;
            const prevX = f.x;
            const prevY = f.y - 52;
            const targetX = clamp(opp.x + side * 96, ARENA.LEFT_WALL + 30, ARENA.RIGHT_WALL - 30);
            const targetY = stepNum % 2 === 1 ? Math.max(ARENA.FLOOR_Y - 125, opp.y - 45) : Math.min(ARENA.FLOOR_Y, opp.y);

            const poseNow = f.slot === 'player' ? this.playerPose : this.dummyPose;
            this.spawnAfterimage(poseNow, f.fighterId, '#ff1744', 0.2);

            f.x = targetX;
            f.y = targetY;
            f.grounded = f.y >= ARENA.FLOOR_Y - 2;
            f.facing = opp.x >= f.x ? 1 : -1;
            f.vx = 0;
            f.vy = 0;

            this.soundQueue.push({ type: 'glitch_blink' });
            this.spawnSlashLine(prevX, prevY, f.x, f.y - 52, 26, '#ff1744', '#ffe4e6', 0.22);
            this.spawnCrackleBolt(prevX, prevY, f.x, f.y - 52, '#ff5252', 0.18);
            this.spawnShockwave(opp.x, opp.y - 54, 138, '#ff1744', 4.8, 0.2, 1, true);
            this.addShake(0.45, side, stepNum % 2 === 1 ? -1 : 1);

            if (Math.hypot(opp.x - f.x, opp.y - f.y) < 260) {
              this.applyHit(f, opp, {
                damage: COMBAT_TUNING.TDL_GLITCH_STEP_DAMAGE,
                knockbackX: f.facing * 85,
                knockbackY: -95,
                energyGain: 0,
                hitstop: 0.028,
                isHeavy: false,
                isFinisher: false,
                piercesBlock: false,
                impactX: opp.x,
                impactY: opp.y - 54,
                slashAngle: side * 0.65,
                accentColor: '#ff1744',
                hitSound: 'hit_slash',
                allowParry: false,
              });
            }
          } else if (f.glitchStepsLeft === 0 && !f.glitchStepXFlashDone && f.glitchStepTimer <= 0) {
            // Finisher: Massive screen-wide crimson X-slash!
            f.glitchStepXFlashDone = true;
            f.y = ARENA.FLOOR_Y;
            f.grounded = true;
            const cx = opp.x;
            const cy = opp.y - 58;
            this.triggerImpactFlash('crimson_black', 3);
            this.soundQueue.push({ type: 'ult_finish' });
            this.soundQueue.push({ type: 'glitch_lightning' });
            this.addShake(0.96, f.facing, 0);
            this.spawnSlashLine(cx - 420, cy - 260, cx + 420, cy + 260, 52, '#ff1744', '#ffffff', 0.34);
            this.spawnSlashLine(cx - 420, cy + 260, cx + 420, cy - 260, 52, '#b91c1c', '#ffe4e6', 0.34);
            this.spawnMoltenScar(cx - 180, cy - 110, cx + 180, cy + 110, 7, 'air');
            this.spawnMoltenScar(cx - 180, cy + 110, cx + 180, cy - 110, 7, 'air');
            this.spawnShockwave(cx, cy, 310, '#ff1744', 8, 0.36, 1, true);
            this.spawnStoneCrack('floor', cx, ARENA.FLOOR_Y, 1.55, true, f.facing);
            this.spawnRockDebris(cx, ARENA.FLOOR_Y - 4, 14, f.facing, 540, true);

            if (Math.hypot(opp.x - f.x, opp.y - f.y) < 340) {
              this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
              this.applyHit(f, opp, {
                damage: COMBAT_TUNING.TDL_GLITCH_STEP_FINISHER_DAMAGE,
                knockbackX: f.facing * 780,
                knockbackY: -440,
                energyGain: 0,
                hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
                isHeavy: true,
                isFinisher: true,
                piercesBlock: false,
                impactX: opp.x,
                impactY: opp.y - 56,
                slashAngle: 0.6,
                accentColor: '#ff1744',
                hitSound: 'hit_heavy',
                allowParry: false,
              });
            }
          }
          return;
        }

        // Base TDL Skill 1: Virabot Swarm — spawns 4 agile red Virabot spiders!
        if (!f.hitApplied && progress >= 0.26) {
          f.hitApplied = true;
          const handX = f.x + f.facing * 38;
          const handY = f.y - 54;
          for (let i = 0; i < COMBAT_TUNING.TDL_VIRABOT_COUNT; i++) {
            const speed = 370 + i * 75;
            const hopVy = -190 - i * 68;
            this.spawnVirabotSpider(
              f.slot,
              handX + f.facing * (i * 8),
              handY - i * 4,
              f.facing * speed,
              hopVy,
              COMBAT_TUNING.TDL_VIRABOT_DAMAGE
            );
          }
          this.spawnSparkBurst(handX, handY, 12, '#ff1744', 360, f.facing === 1 ? 0 : Math.PI, 1.2);
          this.addShake(0.36, f.facing, 0);
        }
        f.vx = approach(f.vx, 0, 1250 * dt);
        return;
      }

      if (f.fighterId === 'admin') {
        const variant = f.adminActiveSkill;

        if (variant === 'system_lockout' || f.adminLockoutDashActive) {
          // Awakened Tier 2 S1: > SYSTEM_LOCKOUT Unblockable Command-Grab Dash with green glitch afterimages!
          f.vx = approach(f.vx, f.facing * 720, 1100 * dt);
          f.afterimageSpawnTimer -= dt;
          if (f.afterimageSpawnTimer <= 0) {
            f.afterimageSpawnTimer = 0.045;
            const poseNow = f.slot === 'player' ? this.playerPose : this.dummyPose;
            this.spawnAfterimage(poseNow, f.fighterId, '#00ff66', 0.22);
          }
          if (!f.hitApplied && f.actionTime >= 0.04) {
            const dxToOpp = (opp.x - f.x) * f.facing;
            const dyToOpp = Math.abs(opp.y - f.y);
            // Unblockable command grab: pierces Guard/Block, dodgeable via Jump or Dash (invulnTimer)!
            if (dxToOpp >= -24 && dxToOpp <= 116 && dyToOpp <= 78 && opp.invulnTimer <= 0) {
              f.hitApplied = true;
              this.lockoutGrab = {
                active: true,
                attackerSlot: f.slot,
                victimSlot: opp.slot,
                victimFighterId: opp.fighterId,
                victimIsDummy: opp.isDummy,
                timer: 0,
                duration: COMBAT_TUNING.ADMIN_LOCKOUT_GRAB_DURATION,
                centerX: (f.x + opp.x) * 0.5,
                centerY: ARENA.FLOOR_Y,
                facing: f.facing,
                lockedRowsCount: 0,
                lockedStampDone: false,
                kickDone: false,
              };
              this.triggerAdminTerminalPop(f, '> lock_target_skills()', '#00ff66');
              this.soundQueue.push({ type: 'lockout_grab' });
              this.addShake(0.68, f.facing, 0);
              this.spawnShockwave(opp.x, opp.y - 84, 155, '#00ff66', 5.2, 0.26, 1, true);
              return;
            }
          }
          return;
        }

        if (variant === 'cmd_meteor') {
          // Awakened Tier 1 S1: > cmd_meteor — opens 5 overhead Terminal portals raining emerald laser-code pillars!
          f.vx = approach(f.vx, 0, 1450 * dt);
          if (!f.hitApplied && progress >= 0.28) {
            f.hitApplied = true;
            const anchorX =
              Math.abs(opp.x - f.x) <= 680
                ? opp.x
                : clamp(f.x + f.facing * 260, ARENA.LEFT_WALL + 140, ARENA.RIGHT_WALL - 140);
            for (let i = 0; i < COMBAT_TUNING.ADMIN_CMD_METEOR_COUNT; i++) {
              const offset = (i - 2) * 76 * f.facing;
              const px = clamp(anchorX + offset, ARENA.LEFT_WALL + 44, ARENA.RIGHT_WALL - 44);
              this.spawnAdminTerminalPortal(
                f.slot,
                px,
                ARENA.FLOOR_Y - 268 - (i % 2) * 26,
                i * 0.095,
                COMBAT_TUNING.ADMIN_CMD_METEOR_DAMAGE
              );
            }
            this.soundQueue.push({ type: 'rm_beam_charge' });
            this.addShake(0.45, 0, -1);
          }
          return;
        }

        if (variant === 'thread_slash') {
          // Awakened Tier 0 S1: > thread_slash — X-arc swing launching 2 interlocking emerald code-crescent waves!
          f.vx = approach(f.vx, 0, 1450 * dt);
          if (!f.hitApplied && progress >= 0.34) {
            f.hitApplied = true;
            const cx = f.x + f.facing * 46;
            const cy = f.y - 58;
            this.soundQueue.push({ type: 'ult_slash' });
            this.spawnSlashLine(cx - 56, cy - 48, cx + 68, cy + 48, 28, '#00ff66', '#ffffff', 0.18);
            this.spawnSlashLine(cx - 56, cy + 48, cx + 68, cy - 48, 28, '#10b981', '#ecfdf5', 0.18);
            this.spawnProjectile(
              f.slot,
              'code_crescent',
              cx + f.facing * 12,
              cy - 14,
              f.facing,
              960,
              COMBAT_TUNING.ADMIN_THREAD_SLASH_DAMAGE,
              34,
              104,
              '#00ff66',
              '#ecfdf5',
              false
            );
            this.spawnProjectile(
              f.slot,
              'code_crescent',
              cx - f.facing * 18,
              cy + 14,
              f.facing,
              860,
              COMBAT_TUNING.ADMIN_THREAD_SLASH_DAMAGE,
              34,
              104,
              '#10b981',
              '#ffffff',
              false
            );
            this.spawnShockwave(cx, cy, 128, '#00ff66', 4.4, 0.2, 1, false);
            this.addShake(0.42, f.facing, 0);
          }
          return;
        }

        if (variant === 'zero_day_blitz') {
          // Base Tier 2 S1: > zero_day_blitz — 3 triangular blinks around opponent connecting glowing laser wires!
          f.vx = 0;
          f.vy = 0;
          f.adminBlinkTimer -= dt;
          if (f.adminBlinkStep < 3 && f.adminBlinkTimer <= 0) {
            const tri = this.adminLaserTriangles.find((t) => t.active && t.owner === f.slot);
            if (tri) {
              const pts = [
                { x: tri.p0x, y: tri.p0y },
                { x: tri.p1x, y: tri.p1y },
                { x: tri.p2x, y: tri.p2y },
              ];
              const pt = pts[f.adminBlinkStep];
              const poseNow = f.slot === 'player' ? this.playerPose : this.dummyPose;
              this.spawnAfterimage(poseNow, f.fighterId, '#00ff66', 0.24);
              f.x = clamp(pt.x, ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
              f.y = Math.min(ARENA.FLOOR_Y, pt.y + 42);
              f.grounded = f.y >= ARENA.FLOOR_Y;
              f.facing = opp.x >= f.x ? 1 : -1;
              f.adminBlinkStep += 1;
              f.adminBlinkTimer = 0.14;
              tri.visibleEdges = f.adminBlinkStep;

              this.soundQueue.push({ type: 'glitch_blink' });
              this.spawnSlashLine(f.x, f.y - 46, opp.x, opp.y - 54, 20, '#00ff66', '#ffffff', 0.22);
              this.spawnSparkBurst(opp.x, opp.y - 54, 8, '#00ff66', 380, 0, Math.PI * 2);

              if (Math.hypot(opp.x - f.x, opp.y - f.y) <= 270) {
                this.applyHit(f, opp, {
                  damage: COMBAT_TUNING.ADMIN_ZERO_DAY_BLINK_DAMAGE,
                  knockbackX: f.facing * 90,
                  knockbackY: -120,
                  energyGain: 2,
                  hitstop: 0.022,
                  isHeavy: false,
                  isFinisher: false,
                  piercesBlock: false,
                  impactX: opp.x,
                  impactY: opp.y - 54,
                  slashAngle: (f.adminBlinkStep - 1) * 1.1,
                  accentColor: '#00ff66',
                  hitSound: 'digital_impact',
                  allowParry: false,
                });
              }
            }
          }
          return;
        }

        if (variant === 'cursor_slingshot') {
          // Base Tier 1 S1: > cursor_slingshot — launches green mouse-cursor tether; reels Admin in for flying knee!
          f.vx = approach(f.vx, 0, 1200 * dt);
          if (!f.hitApplied && progress >= 0.22) {
            f.hitApplied = true;
            this.spawnAdminCursorTether(f.slot, f.x + f.facing * 26, f.y - 58, f.facing);
          }
          return;
        }

        // Base Tier 0 S1: > gravity_box — tosses wireframe cube that expands into 2.2s zero-G field on floor!
        f.vx = approach(f.vx, 0, 1300 * dt);
        if (!f.hitApplied && progress >= 0.34) {
          f.hitApplied = true;
          this.spawnAdminGravityZone(f.slot, f.x + f.facing * 32, f.y - 62, f.facing);
          this.soundQueue.push({ type: 'gravity_hum' });
          this.spawnShockwave(f.x + f.facing * 32, f.y - 62, 68, '#00ff66', 3.4, 0.18, 1, false);
        }
        return;
      }

      if (f.fighterId === 'azure') {
        if (isAwakened) {
          // Awakened Skill 1 (Azure Rework Part 2): 15-shot barrage -> 1-hand raised charge -> undulating Dragon Punch projectile!
          f.azureUltS1Timer += dt;
          if (f.azureUltS1Phase === 'barrage') {
            f.vx = f.facing * 200;
            if (f.barrageShotsLeft > 0 && f.barrageTimer <= 0) {
              const shotIdx = COMBAT_TUNING.AWAKENED_AZURE_DRAGON_FIST_COUNT - f.barrageShotsLeft;
              f.barrageShotsLeft -= 1;
              f.barrageTimer = 0.048;
              const ySpread = ((shotIdx % 5) - 2) * 16;
              const angleSpread = ((shotIdx % 3) - 1) * 0.045 * f.facing;
              const spawnX = f.x + f.facing * 42;
              const spawnY = f.y - 58 + ySpread;
              const speed = 1140 + (shotIdx % 3) * 70;
              const vx = Math.cos(angleSpread) * speed * f.facing;
              const vy = Math.sin(angleSpread) * speed;

              this.spawnProjectile(
                f.slot,
                'dragon_head',
                spawnX,
                spawnY,
                f.facing,
                speed,
                COMBAT_TUNING.AWAKENED_AZURE_DRAGON_FIST_DAMAGE,
                30,
                46,
                '#38bdf8',
                '#ffffff',
                false,
                vx,
                vy
              );
              this.spawnKineticCone(
                spawnX - f.facing * 8,
                spawnY,
                Math.atan2(vy, vx),
                84,
                32,
                '#0ea5e9',
                '#ffffff',
                0.11
              );
              if (shotIdx % 2 === 0) {
                this.soundQueue.push({ type: 'dragon_fist_shot' });
                this.addShake(0.18, f.facing, 0);
              }
            }
            if (f.barrageShotsLeft <= 0) {
              f.azureUltS1Phase = 'finisher_charge';
              f.azureUltS1Timer = 0;
              f.hitApplied = false;
              f.vx *= 0.2;
              this.soundQueue.push({ type: 'azure_ult_charge' });
              this.spawnShockwave(f.x - f.facing * 10, f.y - 88, 128, '#5eead4', 4.5, 0.28, 1, true);
              this.spawnFloorDustPlume(f.x - f.facing * 20, -f.facing, 4, 1.0);
            }
          } else if (f.azureUltS1Phase === 'finisher_charge') {
            f.vx = approach(f.vx, 0, 1900 * dt);
            if (this.rand() < 0.45) {
              const ang = this.rand() * Math.PI * 2;
              const rad = 36 + this.rand() * 28;
              const cx = f.x - f.facing * 12;
              const cy = f.y - 84;
              this.spawnSpark(
                cx + Math.cos(ang) * rad,
                cy + Math.sin(ang) * rad,
                -Math.cos(ang) * 180,
                -Math.sin(ang) * 180,
                2.2,
                this.rand() < 0.35 ? '#fbbf24' : '#5eead4',
                0.18,
                0.9,
                0,
                1.2
              );
            }
            if (f.azureUltS1Timer >= 0.30) {
              f.azureUltS1Phase = 'finisher_punch';
              f.azureUltS1Timer = 0;
              f.hitApplied = false;
              f.vx = f.facing * 360;
              f.squashX = 1.18;
              f.squashY = 0.85;
              this.spawnFloorDustPlume(f.x - f.facing * 18, -f.facing, 6, 1.3);
            }
          } else if (f.azureUltS1Phase === 'finisher_punch') {
            f.vx = approach(f.vx, 0, 1500 * dt);
            // Fire undulating Thanh Long dragon at exact punch extension beat (0.05s into punch)
            if (!f.hitApplied && f.azureUltS1Timer >= 0.05) {
              f.hitApplied = true;
              const spawnX = f.x + f.facing * 56;
              const spawnY = f.y - 58;
              this.spawnProjectile(
                f.slot,
                'azure_dragon_punch',
                spawnX,
                spawnY,
                f.facing,
                960,
                COMBAT_TUNING.AZURE_ULT_S1_FINISHER_DAMAGE,
                48,
                76,
                '#2dd4bf',
                '#fde68a',
                false,
                f.facing * 960,
                0
              );
              this.soundQueue.push({ type: 'azure_dragon_punch_fire' });
              this.addShake(0.64, f.facing, 0);
              this.spawnImpactCore(spawnX, spawnY, 0, 1.25, '#2dd4bf', '#fde68a', true);
              this.spawnShockwave(spawnX, spawnY, 185, '#5eead4', 6.0, 0.28, 1, true);
              this.spawnShockwave(spawnX, spawnY, 118, '#fbbf24', 3.6, 0.22, 1, false);
            }
            if (f.azureUltS1Timer >= 0.16) {
              f.azureUltS1Phase = 'recovery';
              f.azureUltS1Timer = 0;
            }
          } else if (f.azureUltS1Phase === 'recovery') {
            f.vx = approach(f.vx, 0, 1700 * dt);
            if (f.azureUltS1Timer >= 0.20) {
              f.azureUltS1Phase = 'none';
              f.azureUltS1Timer = 0;
              f.actionTime = f.actionDuration;
            }
          }
          return;
        }

        if (!f.hitApplied && progress >= 0.28) {
          f.hitApplied = true;
          const spawnX = f.x + f.facing * 42;
          const spawnY = f.y - 54;
          this.spawnProjectile(
            f.slot,
            'palm',
            spawnX,
            spawnY,
            f.facing,
            980,
            COMBAT_TUNING.AZURE_SKILL1_DAMAGE,
            38,
            76,
            '#38bdf8',
            '#ffffff',
            false
          );
          this.spawnShockwave(spawnX, spawnY, 120, '#38bdf8', 5, 0.24, 0.42, true);
          this.spawnCrackleCluster(spawnX + f.facing * 20, spawnY, 6, '#bae6fd');
          this.addShake(0.45, f.facing, 0);
        }
        f.vx = approach(f.vx, 0, 1200 * dt);
        return;
      }

      if (f.fighterId === 'void') {
        if (isAwakened) {
          // Awakened Skill 1: Void Rift Annihilation (tears open 3 spatial portals around opponent -> fires 3 converging shadow spears!)
          if (!f.hitApplied && progress >= 0.22) {
            f.hitApplied = true;
            const focusX = clamp(
              Math.abs(opp.x - f.x) < 580 ? opp.x : f.x + f.facing * 280,
              ARENA.LEFT_WALL + 140,
              ARENA.RIGHT_WALL - 140
            );
            const focusY = Math.min(opp.y - 54, ARENA.FLOOR_Y - 56);
            const riftOffsets = [
              { dx: -210, dy: -148 },
              { dx: 0, dy: -215 },
              { dx: 210, dy: -148 },
            ];
            for (let i = 0; i < COMBAT_TUNING.AWAKENED_VOID_RIFT_COUNT; i++) {
              const off = riftOffsets[i];
              const rx = clamp(focusX + off.dx, ARENA.LEFT_WALL + 56, ARENA.RIGHT_WALL - 56);
              const ry = Math.max(120, focusY + off.dy);
              this.spawnVoidRift(
                f.slot,
                rx,
                ry,
                focusX,
                focusY,
                0.24,
                COMBAT_TUNING.AWAKENED_VOID_RIFT_SPEAR_DAMAGE
              );
              this.spawnShockwave(rx, ry, 108, '#9333ea', 4.5, 0.24, 1, true);
            }
            this.soundQueue.push({ type: 'rift_open' });
            this.addShake(0.58, f.facing, -1);
          }
          f.vx = approach(f.vx, 0, 1300 * dt);
          return;
        }

        // Base Shadow Step: 180ms dark-smoke telegraph -> fixed 240px directional shadow dash (no auto-aim)
        if (!f.hitApplied) {
          if (f.actionTime < COMBAT_TUNING.VOID_SKILL1_TELEGRAPH) {
            // Emit swirling dark-smoke telegraph wisps at origin & destination so opponents can dash or jump away
            if (this.rand() < 0.65) {
              this.spawnSpark(
                f.x + (this.rand() - 0.5) * 28,
                f.y - 24 - this.rand() * 58,
                f.facing * (40 + this.rand() * 70),
                -40 - this.rand() * 55,
                3.4,
                this.rand() < 0.5 ? '#2e1065' : '#6b21a8',
                0.22,
                0.92,
                -40,
                0.8
              );
              this.spawnSpark(
                f.shadowDashTargetX + (this.rand() - 0.5) * 34,
                f.y - 16 - this.rand() * 64,
                (this.rand() - 0.5) * 60,
                -55 - this.rand() * 65,
                3.6,
                this.rand() < 0.55 ? '#1e1b4b' : '#9333ea',
                0.22,
                0.92,
                -30,
                0.7
              );
            }
          } else {
            f.hitApplied = true;
            const originX = f.x;
            const originY = f.y - 52;
            f.x = f.shadowDashTargetX;
            f.vx = f.facing * 120;
            f.invulnTimer = 0;

            const slashX = f.x + f.facing * 44;
            const slashY = f.y - 54;
            this.spawnSlashLine(originX, originY, f.x, f.y - 52, 20, '#6b21a8', '#e9d5ff', 0.22);
            this.spawnSlashLine(slashX - 78, slashY - 42, slashX + 78, slashY + 42, 30, '#e11d48', '#ffffff', 0.26);
            this.spawnSlashLine(slashX - 78, slashY + 42, slashX + 78, slashY - 42, 26, '#9333ea', '#f5d0fe', 0.24);
            this.spawnMoltenScar(slashX - 58, slashY - 26, slashX + 58, slashY + 26, 5.5, 'air');
            this.spawnShockwave(f.x, f.y - 52, 118, '#a855f7', 4.6, 0.24, 0.85, true);
            this.addShake(0.54, f.facing, 0);

            const dxToOpp = (opp.x - f.x) * f.facing;
            const dyToOpp = Math.abs(opp.y - f.y);
            if (dxToOpp >= -48 && dxToOpp <= 118 && dyToOpp <= 95) {
              this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
              this.applyHit(f, opp, {
                damage: COMBAT_TUNING.VOID_SKILL1_DAMAGE,
                knockbackX: f.facing * 420,
                knockbackY: -220,
                energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
                hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
                isHeavy: true,
                isFinisher: true,
                piercesBlock: false,
                impactX: opp.x,
                impactY: opp.y - 54,
                slashAngle: 0.45,
                accentColor: '#e11d48',
                hitSound: 'hit_heavy',
              });
            } else {
              f.recoveryTimer = 0.26;
            }
          }
        } else {
          f.vx = approach(f.vx, 0, 1400 * dt);
        }
        return;
      }

      // Crimson Swordsman Skill 1
      if (f.fighterId === 'crimson' && (isAwakened || f.crimsonUltS1Phase !== 'none')) {
        this.updateCrimsonUltS1(f, opp, dt);
        return;
      }

      // Crimson Base Skill 1: Iaido Blink Slash
      if (!f.hitApplied && progress >= 0.28) {
        f.hitApplied = true;
        const startX = f.x;
        const startY = f.y - 52;
        const blinkDist = 290;
        const endX = clamp(f.x + f.facing * blinkDist, ARENA.LEFT_WALL, ARENA.RIGHT_WALL);

        this.spawnSmearWedge(
          startX,
          startY - 30,
          startX,
          startY + 26,
          endX,
          startY + 22,
          endX,
          startY - 34,
          '#ff1744',
          '#ffffff',
          0.2
        );

        f.x = endX;
        f.vx = f.facing * 180;
        f.squashX = 1.34;
        f.squashY = 0.74;

        this.spawnSlashLine(startX - f.facing * 48, startY, endX + f.facing * 95, startY - 12, 44, '#ff1744', '#ffffff', 0.34);
        this.spawnMoltenScar(startX - f.facing * 18, startY, endX + f.facing * 50, startY - 10, 7.5, 'air');
        this.spawnMoltenScar(startX, ARENA.FLOOR_Y + 2, endX, ARENA.FLOOR_Y + 2, 6.5, 'ground');
        this.spawnStoneCrack('floor', startX, ARENA.FLOOR_Y, 1.1, true, f.facing);
        this.spawnRockDebris(startX, ARENA.FLOOR_Y - 4, 11, (-f.facing as 1 | -1), 440, true);
        this.spawnRockDebris((startX + endX) * 0.5, ARENA.FLOOR_Y - 4, 10, f.facing, 420, true);
        this.spawnCrackleBolt(startX - f.facing * 20, startY, endX + f.facing * 60, startY - 10, '#fef08a', 0.28);
        this.spawnCrackleBolt(startX, startY + 8, endX + f.facing * 40, startY - 18, '#ff8fa3', 0.24);
        this.spawnShockwave(startX, startY, 130, '#ff1f44', 5, 0.26, 0.48, true);
        this.addShake(0.78, f.facing, 0);

        const minX = Math.min(startX, endX) - 62;
        const maxX = Math.max(startX, endX) + 62;
        const dy = Math.abs(opp.y - f.y);
        if (opp.x >= minX && opp.x <= maxX && dy < 115) {
          this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
          this.applyHit(f, opp, {
            damage: COMBAT_TUNING.SKILL1_DAMAGE,
            knockbackX: f.facing * 480,
            knockbackY: -260,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
            hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: false,
            impactX: opp.x,
            impactY: opp.y - 54,
            slashAngle: -0.05,
          });
        }
      } else if (f.hitApplied) {
        f.vx = approach(f.vx, 0, 1450 * dt);
      }
      return;
    }

    if (f.action === 'skill2') {
      const isAwakened = f.awakeningTimer > 0;

      if (f.fighterId === 'horse') {
        this.updateHorseSkill2(f, opp, dt);
        return;
      }

      if (f.fighterId === 'realman') {
        // 1. Base Normal S2: > SELFIE BEATDOWN (420px sunglasses throw -> dash punch 1.5s stun -> peace-sign selfie -> 1-hand flurry -> kick!)
        if (
          f.realManPhase === 'selfie_throw' ||
          f.realManPhase === 'selfie_dash' ||
          f.realManPhase === 'selfie_punch' ||
          f.realManPhase === 'selfie_snap' ||
          f.realManPhase === 'selfie_flurry' ||
          f.realManPhase === 'selfie_kick'
        ) {
          if (f.realManPhase === 'selfie_throw') {
            f.vx = approach(f.vx, 0, 2500 * dt);
            f.realManTimer = clamp(f.actionTime / Math.max(0.01, f.actionDuration), 0, 1);
            if (!f.hitApplied && f.actionTime >= 0.16) {
              f.hitApplied = true;
              f.realManSunglassesOff = true;
              f.realManChainOpener = 'base_s2';
              f.realManChainTimer = 0.65;
              this.spawnRealManGlassesDisc(f, opp, 'throw');
            }
            return;
          }
          if (f.realManPhase === 'selfie_dash') {
            // Continuous velocity sprint (ZERO coordinate snapping!)
            f.realManTimer = Math.min(1, f.realManTimer + dt / 0.44);
            f.vx = approach(f.vx, f.facing * 840, 2800 * dt);
            f.gaitPhase += dt * 21;
            if (this.rand() < dt * 24) {
              this.spawnSparkBurst(
                f.x - f.facing * 12,
                ARENA.FLOOR_Y - 3,
                2,
                '#e2e8f0',
                160,
                f.facing === 1 ? Math.PI - 0.3 : 0.3,
                0.7
              );
            }
            if (this.isTargetInMeleeRange(f, opp, 108, 120) || f.realManTimer >= 1) {
              if (Math.abs(opp.x - f.x) > 6) f.facing = opp.x >= f.x ? 1 : -1;
              f.realManPhase = 'selfie_punch';
              f.realManTimer = 0;
              f.hitApplied = false;
              f.vx = f.facing * 120;
            }
            return;
          }
          if (f.realManPhase === 'selfie_punch') {
            f.vx = approach(f.vx, 0, 2600 * dt);
            f.realManTimer = Math.min(1, f.realManTimer + dt / 0.38);
            if (!f.hitApplied && f.realManTimer >= 0.36) {
              f.hitApplied = true;
              if (this.isTargetInMeleeRange(f, opp, 148, 122)) {
                this.spawnSparkBurst(opp.x, opp.y - 68, 10, '#fef08a', 420, f.facing === 1 ? 0 : Math.PI, 0.9);
                this.applyHit(f, opp, {
                  damage: COMBAT_TUNING.REALMAN_SELFIE_PUNCH_DAMAGE,
                  knockbackX: f.facing * 42,
                  knockbackY: 0,
                  energyGain: 3,
                  hitstop: 0.064,
                  isHeavy: true,
                  isFinisher: false,
                  piercesBlock: false,
                  impactX: opp.x,
                  impactY: opp.y - 68,
                  slashAngle: 0,
                  accentColor: '#fef08a',
                  hitSound: 'hit_heavy',
                });
                if (opp.action === 'hurt') {
                  opp.hitstunTimer = Math.max(opp.hitstunTimer, COMBAT_TUNING.REALMAN_SELFIE_PUNCH_STUN);
                  opp.actionDuration = Math.max(opp.actionDuration, COMBAT_TUNING.REALMAN_SELFIE_PUNCH_STUN);
                  opp.flashGlareStunTimer = Math.max(opp.flashGlareStunTimer, COMBAT_TUNING.REALMAN_SELFIE_PUNCH_STUN);
                }
              }
            }
            if (f.realManTimer >= 1) {
              f.realManPhase = 'selfie_snap';
              f.realManTimer = 0;
              f.hitApplied = false;
              f.realManPhoneInHand = true;
              f.realManPeaceSign = true;
              // Turn back toward opponent for cheeky peace-sign selfie!
              f.facing = (-f.facing) as 1 | -1;
            }
            return;
          }
          if (f.realManPhase === 'selfie_snap') {
            f.vx = approach(f.vx, 0, 2600 * dt);
            f.realManTimer = Math.min(1, f.realManTimer + dt / 0.68);
            if (!f.hitApplied && f.realManTimer >= 0.42) {
              f.hitApplied = true;
              this.soundQueue.push({ type: 'camera_shutter' });
              this.triggerRealManCameraFlash('viewfinder', 0.38, '📸 SELFIE!');
              this.spawnFloatingNumber(f.x, f.y - 118, 'SELFIE! ✌️📸', '#fef08a', 1.32, true);
              this.spawnSparkBurst(f.x + f.facing * 24, f.y - 76, 10, '#ffffff', 320, 0, Math.PI * 2);
            }
            if (f.realManTimer >= 1) {
              // Spin back around facing opponent — keep smartphone in right hand during rapid 1-hand punch flurry!
              f.facing = opp.x >= f.x ? 1 : -1;
              f.realManPeaceSign = false;
              f.realManPhoneInHand = true;
              f.realManPhase = 'selfie_flurry';
              f.realManTimer = 0;
              f.realManFlurryHits = 0;
            }
            return;
          }
          if (f.realManPhase === 'selfie_flurry') {
            f.vx = approach(f.vx, f.facing * 45, 2200 * dt);
            f.realManTimer = Math.min(1, f.realManTimer + dt / 0.82);
            const hitPoints = [0.18, 0.40, 0.62, 0.84];
            for (let h = 0; h < hitPoints.length; h++) {
              if (f.realManFlurryHits === h && f.realManTimer >= hitPoints[h]) {
                f.realManFlurryHits = h + 1;
                if (this.isTargetInMeleeRange(f, opp, 142, 122)) {
                  this.spawnSparkBurst(opp.x, opp.y - 62, 7, '#fef08a', 340, f.facing === 1 ? 0 : Math.PI, 0.85);
                  this.applyHit(f, opp, {
                    damage: COMBAT_TUNING.REALMAN_SELFIE_FLURRY_HIT_DAMAGE,
                    knockbackX: f.facing * 28,
                    knockbackY: 0,
                    energyGain: 1,
                    hitstop: h === 3 ? 0.06 : 0.045,
                    isHeavy: false,
                    isFinisher: false,
                    piercesBlock: false,
                    impactX: opp.x,
                    impactY: opp.y - 62 + (h % 2 === 0 ? -6 : 6),
                    slashAngle: h % 2 === 0 ? 0.14 : -0.14,
                    accentColor: '#f8fafc',
                    hitSound: 'sonic_punch',
                    allowParry: false,
                  });
                }
              }
            }
            if (f.realManTimer >= 1) {
              f.realManPhase = 'selfie_kick';
              f.realManTimer = 0;
              f.hitApplied = false;
              f.actionDuration = Math.min(f.actionDuration, f.actionTime + 0.54);
            }
            return;
          }
          // selfie_kick: spin kick away & pocket phone (synced strictly to kick peak 0.36!)
          f.vx = approach(f.vx, 0, 2500 * dt);
          f.realManTimer = Math.min(1, f.realManTimer + dt / 0.54);
          if (!f.hitApplied && f.realManTimer >= 0.36) {
            f.hitApplied = true;
            f.realManPhoneInHand = false;
            if (this.isTargetInMeleeRange(f, opp, 156, 128)) {
              this.triggerImpactFlash('bw', 2);
              this.addShake(0.76, f.facing, -0.15);
              this.spawnShockwave(opp.x, opp.y - 64, 190, '#facc15', 5.4, 0.26, 0.9, true);
              this.spawnSparkBurst(opp.x, opp.y - 66, 14, '#fef08a', 520, f.facing === 1 ? -0.18 : Math.PI + 0.18, 0.95);
              this.applyHit(f, opp, {
                damage: COMBAT_TUNING.REALMAN_SELFIE_KICK_DAMAGE,
                knockbackX: f.facing * 1020,
                knockbackY: -310,
                energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT,
                hitstop: 0.078,
                isHeavy: true,
                isFinisher: true,
                piercesBlock: false,
                impactX: opp.x,
                impactY: opp.y - 66,
                slashAngle: -0.2,
                accentColor: '#facc15',
                hitSound: 'heavy_thud',
                allowParry: false,
              });
            }
          }
          return;
        }

        // 2. Base Chain 1+2: > PAPARAZZI AIR COMBO (sky flick -> white flash behind -> upward kick -> flash up, catch glasses -> skyward uppercut!)
        if (
          f.realManPhase === 'air_flick' ||
          f.realManPhase === 'air_flash1' ||
          f.realManPhase === 'air_kickup' ||
          f.realManPhase === 'air_flash2' ||
          f.realManPhase === 'air_catch_uppercut'
        ) {
          if (f.realManPhase === 'air_flick') {
            f.vx = approach(f.vx, 0, 2600 * dt);
            f.realManTimer = clamp(f.actionTime / 0.42, 0, 1);
            if (f.actionTime >= 0.42) {
              f.realManPhase = 'air_flash1';
              f.realManTimer = 0;
              f.hitApplied = false;
              this.soundQueue.push({ type: 'camera_shutter' });
              this.triggerRealManCameraFlash('full_white', 0.28, '📸 FLASH!');
            }
            return;
          }
          if (f.realManPhase === 'air_flash1') {
            f.realManTimer = clamp((f.actionTime - 0.42) / 0.22, 0, 1);
            // Rapid reposition explicitly masked behind full-screen white camera flash!
            if (!f.hitApplied && f.actionTime >= 0.5) {
              f.hitApplied = true;
              const behindX = clamp(opp.x + f.facing * 72, ARENA.LEFT_WALL + 36, ARENA.RIGHT_WALL - 36);
              f.x = behindX;
              f.facing = opp.x >= f.x ? 1 : -1;
            }
            if (f.actionTime >= 0.64) {
              f.realManPhase = 'air_kickup';
              f.realManTimer = 0;
              f.hitApplied = false;
            }
            return;
          }
          if (f.realManPhase === 'air_kickup') {
            f.vx = approach(f.vx, 0, 2600 * dt);
            f.realManTimer = clamp((f.actionTime - 0.64) / 0.54, 0, 1);
            if (!f.hitApplied && f.realManTimer >= 0.36) {
              f.hitApplied = true;
              if (this.isTargetInMeleeRange(f, opp, 165, 140)) {
                this.spawnShockwave(opp.x, opp.y - 44, 175, '#fef08a', 5.2, 0.24, 0.85, true);
                this.spawnSparkBurst(opp.x, opp.y - 54, 12, '#fef08a', 460, -Math.PI * 0.45, 0.9);
                this.applyHit(f, opp, {
                  damage: COMBAT_TUNING.REALMAN_AIR_KICK_DAMAGE,
                  knockbackX: f.facing * 85,
                  knockbackY: -780,
                  energyGain: 4,
                  hitstop: 0.068,
                  isHeavy: true,
                  isFinisher: false,
                  piercesBlock: true,
                  impactX: opp.x,
                  impactY: opp.y - 54,
                  slashAngle: -Math.PI * 0.42,
                  accentColor: '#fef08a',
                  hitSound: 'heavy_thud',
                  allowParry: false,
                });
              }
            }
            if (f.actionTime >= 1.18) {
              f.realManPhase = 'air_flash2';
              f.realManTimer = 0;
              f.hitApplied = false;
              this.soundQueue.push({ type: 'camera_shutter' });
              this.triggerRealManCameraFlash('full_white', 0.26, '📸 FLASH!');
            }
            return;
          }
          if (f.realManPhase === 'air_flash2') {
            f.realManTimer = clamp((f.actionTime - 1.18) / 0.28, 0, 1);
            // Second white-flash masked leap up beside airborne opponent to catch falling glasses!
            if (!f.hitApplied && f.actionTime >= 1.28) {
              f.hitApplied = true;
              f.x = clamp(opp.x - f.facing * 64, ARENA.LEFT_WALL + 36, ARENA.RIGHT_WALL - 36);
              f.y = Math.min(ARENA.FLOOR_Y - 125, opp.y + 14);
              f.grounded = false;
              f.vy = -120;
              f.realManSunglassesOff = false;
              for (const gd of this.realManGlassesDiscs) {
                if (gd.active && gd.owner === f.slot && gd.mode === 'sky_flick') {
                  gd.active = false;
                }
              }
              this.soundQueue.push({ type: 'chad_glint' });
            }
            if (f.actionTime >= 1.46) {
              f.realManPhase = 'air_catch_uppercut';
              f.realManTimer = 0;
              f.hitApplied = false;
            }
            return;
          }
          // air_catch_uppercut (1.46s–2.55s): catches sunglasses onto face & delivers skyward rising uppercut at exact apex 0.30!
          f.realManTimer = clamp((f.actionTime - 1.46) / Math.max(0.01, f.actionDuration - 1.46), 0, 1);
          if (!f.hitApplied && f.realManTimer >= 0.30) {
            f.hitApplied = true;
            this.triggerImpactFlash('apex_bw', 2);
            this.addShake(0.92, f.facing, -0.35);
            this.spawnShockwave(opp.x, opp.y - 54, 240, '#facc15', 7.0, 0.3, 1, true);
            this.spawnSparkBurst(opp.x, opp.y - 58, 16, '#fef08a', 560, -Math.PI * 0.4, 1.1);
            this.spawnFloatingNumber(opp.x, opp.y - 118, 'AIR UPPERCUT! ✨', '#facc15', 1.46, true);
            this.applyHit(f, opp, {
              damage: COMBAT_TUNING.REALMAN_AIR_UPPERCUT_DAMAGE,
              knockbackX: f.facing * 1080,
              knockbackY: -620,
              energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT,
              hitstop: 0.085,
              isHeavy: true,
              isFinisher: true,
              piercesBlock: true,
              impactX: opp.x,
              impactY: opp.y - 62,
              slashAngle: -Math.PI * 0.45,
              accentColor: '#facc15',
              hitSound: 'heavy_thud',
              allowParry: false,
            });
          }
          return;
        }

        // 3. Enhanced Base S2 (FRESH HAIR): > UNTOUCHABLE AURA WALK (commanding walk emitting sonic pressure rings -> 60s -30% spd / -20% dmg!)
        if (f.realManPhase === 'aura_walk_stance' || f.realManPhase === 'aura_walk_stride') {
          if (f.realManPhase === 'aura_walk_stance') {
            f.vx = approach(f.vx, 0, 2600 * dt);
            f.realManTimer = clamp(f.actionTime / 0.36, 0, 1);
            if (f.actionTime >= 0.36) {
              f.realManPhase = 'aura_walk_stride';
              f.realManTimer = 0;
            }
            return;
          }
          f.realManTimer = clamp((f.actionTime - 0.36) / Math.max(0.01, f.actionDuration - 0.36), 0, 1);
          // Commanding steady forward velocity walk (ZERO teleport!)
          f.vx = approach(f.vx, f.facing * 155, 1600 * dt);
          f.gaitPhase += dt * 5.8;
          const stepTimes = [0.65, 1.25, 1.85, 2.45];
          for (let s = 0; s < stepTimes.length; s++) {
            if (f.realManFlurryHits === s && f.actionTime >= stepTimes[s]) {
              f.realManFlurryHits = s + 1;
              this.soundQueue.push({ type: 'aura_step' });
              this.addShake(0.42, 0, 0.8);
              this.spawnShockwave(f.x, ARENA.FLOOR_Y - 6, 265 + s * 22, '#facc15', 5.8, 0.34, 0.3, true);
              this.spawnShockwave(f.x, ARENA.FLOOR_Y - 6, 175 + s * 16, '#ffffff', 3.4, 0.24, 0.3, false);
              if (Math.abs(opp.x - f.x) <= 320 && Math.abs(opp.y - f.y) <= 160) {
                opp.auraWalkDebuffTimer = COMBAT_TUNING.REALMAN_AURA_WALK_DEBUFF_DURATION;
                this.spawnSparkBurst(opp.x, opp.y - 54, 10, '#fef08a', 380, f.facing === 1 ? 0 : Math.PI, 0.9);
                if (s === 0) {
                  this.spawnFloatingNumber(opp.x, opp.y - 120, 'AURA PRESSURE! 60s', '#facc15', 1.32, true);
                }
                this.applyHit(f, opp, {
                  damage: COMBAT_TUNING.REALMAN_AURA_WALK_RING_DAMAGE,
                  knockbackX: f.facing * 140,
                  knockbackY: 0,
                  energyGain: s === 0 ? COMBAT_TUNING.ENERGY_SKILL2_HIT : 0,
                  hitstop: 0.06,
                  isHeavy: s === 3,
                  isFinisher: false,
                  piercesBlock: false,
                  impactX: opp.x,
                  impactY: opp.y - 54,
                  slashAngle: 0,
                  accentColor: '#facc15',
                  hitSound: 'aura_step',
                  allowParry: s === 0,
                });
              }
            }
          }
          return;
        }

        // 4. Ult S2 & Enhanced Ult S2: > CANCELLED ON "Z" / > DARK WEB BOUNTY ON "Z"
        if (
          f.realManPhase === 'z_photo' ||
          f.realManPhase === 'z_feed' ||
          f.realManPhase === 'z_sniper_slowmo' ||
          f.realManPhase === 'z_sniper_boom'
        ) {
          f.vx = approach(f.vx, 0, 2600 * dt);
          if (f.realManPhase === 'z_photo') {
            f.realManPhoneInHand = true;
            f.realManTimer = clamp(f.actionTime / 0.75, 0, 1);
            if (!f.hitApplied && f.actionTime >= 0.34) {
              f.hitApplied = true;
              this.soundQueue.push({ type: 'camera_shutter' });
              this.triggerRealManCameraFlash('full_white', 0.28, '📸 POSTING TO "Z"');
              this.spawnFloatingNumber(opp.x, opp.y - 114, 'CAUGHT IN 4K 📸', '#ef4444', 1.24, true);
            }
            if (f.actionTime >= 0.75) {
              const isSniper = f.realManFlurryHits === 1;
              f.realManPhase = 'z_feed';
              f.realManTimer = 0;
              const oppPose = opp.slot === 'player' ? this.playerPose : this.dummyPose;
              this.realManZFeed = {
                active: true,
                fullscreenActive: true,
                phase: 'feed_scroll',
                phaseTimer: 0,
                owner: f.slot,
                victimSlot: opp.slot,
                victimFighterId: opp.fighterId,
                timer: 0,
                duration: isSniper
                  ? COMBAT_TUNING.REALMAN_Z_SNIPER_DURATION - 0.75
                  : COMBAT_TUNING.REALMAN_Z_FEED_DURATION - 0.75,
                isSniperEnhanced: isSniper,
                scrollProgress: 0,
                slowMoActive: false,
                laserLockActive: false,
                laserLockTimer: 0,
                laserSweepProgress: 0,
                backlashWaveProgress: 0,
                shotFired: false,
                debuffApplied: false,
                heartbeatCount: 0,
                targetHeadX: oppPose.head.x,
                targetHeadY: oppPose.head.y,
              };
            }
            return;
          }
          // z_feed / z_sniper_slowmo / z_sniper_boom progress driven cleanly alongside realManZFeed
          f.realManPhoneInHand = f.realManPhase === 'z_feed';
          if (f.realManPhase === 'z_feed') {
            f.realManTimer = this.realManZFeed.active ? this.realManZFeed.scrollProgress : 1;
          }
          return;
        }
        return;
      }

      if (f.fighterId === 'strength') {
        if (isAwakened) {
          // Awakened Skill 2: > APEX DEVASTATION — 0.0–0.24s double-knee coil -> 0.24–0.70s blistering 480px low sprint (PIERCES BLOCK -> 10.0s cinematic finisher!)
          if (f.actionTime < COMBAT_TUNING.STRENGTH_APEX_COIL_TIME) {
            f.strengthPhase = 'apex_coil';
            f.strengthTimer = clamp(f.actionTime / COMBAT_TUNING.STRENGTH_APEX_COIL_TIME, 0, 1);
            f.vx = approach(f.vx, 0, 2600 * dt);
            return;
          }
          const sp = clamp(
            (f.actionTime - COMBAT_TUNING.STRENGTH_APEX_COIL_TIME) /
              (COMBAT_TUNING.STRENGTH_APEX_SPRINT_DURATION - COMBAT_TUNING.STRENGTH_APEX_COIL_TIME),
            0,
            1
          );
          if (f.strengthPhase !== 'apex_sprint') {
            f.strengthPhase = 'apex_sprint';
            this.soundQueue.push({ type: 'dash' });
            this.soundQueue.push({ type: 'adrenaline_roar' });
            this.spawnSparkBurst(f.x - f.facing * 14, ARENA.FLOOR_Y - 4, 14, '#f97316', 320, f.facing === 1 ? Math.PI : 0, 0.85);
            this.spawnShockwave(f.x, ARENA.FLOOR_Y - 6, 175, '#ef4444', 5.5, 0.24, 0.36, true);
          }
          f.strengthTimer = sp;
          if (sp < 0.78) {
            f.vx = approach(f.vx, f.facing * COMBAT_TUNING.STRENGTH_APEX_SPRINT_SPEED, 3200 * dt);
          } else {
            f.vx = approach(f.vx, 0, 3200 * dt);
          }
          if (f.grounded) {
            f.gaitPhase += dt * 21;
            if (this.rand() < dt * 28) {
              this.spawnSparkBurst(f.x - f.facing * 12, ARENA.FLOOR_Y - 3, 4, '#fb923c', 240, f.facing === 1 ? Math.PI - 0.35 : 0.35, 0.75);
            }
          }

          if (!f.hitApplied && sp <= 0.86) {
            const dxToOpp = (opp.x - f.x) * f.facing;
            const dyToOpp = Math.abs(opp.y - f.y);
            if (dxToOpp >= -24 && dxToOpp <= 112 && dyToOpp <= 86 && opp.invulnTimer <= 0) {
              // CONFIRMED PHASE 1 RULE: > APEX DEVASTATION PIERCES STANDARD BLOCK & pauses Awakening timer during 10.0s cinematic finisher!
              f.hitApplied = true;
              this.strengthDevastation = {
                active: true,
                attackerSlot: f.slot,
                victimSlot: opp.slot,
                facing: f.facing,
                timer: 0,
                duration: COMBAT_TUNING.STRENGTH_APEX_FINISHER_DURATION,
                anchorX: f.x,
                kickHitDone: false,
                airTearSpawned: false,
                impactFramesFired: 0,
                skullHitDone: false,
              };
              f.strengthPhase = 'apex_kick';
              f.strengthTimer = 0;
              f.vx = 0;
              this.soundQueue.push({ type: 'heavy_thud' });
              this.addShake(0.68, f.facing, -0.4);
              this.spawnShockwave(opp.x, opp.y - 54, 185, '#ef4444', 6, 0.28, 1, true);
              return;
            }
          }
          return;
        }

        // Base Skill 2: > UNSTOPPABLE BULLDOZER — 0.0–0.5s brace -> 0.5–1.7s Super Armor ground drag -> 1.7–2.35s braking uppercut + 4.5s floor cracks!
        const dozer = this.strengthBulldozer;
        if (f.actionTime < COMBAT_TUNING.STRENGTH_DOZER_BRACE_TIME) {
          f.strengthPhase = 'dozer_brace';
          f.strengthTimer = clamp(f.actionTime / COMBAT_TUNING.STRENGTH_DOZER_BRACE_TIME, 0, 1);
          f.vx = approach(f.vx, 0, 2400 * dt);
          if (this.rand() < dt * 14) {
            this.spawnSpark(f.x - f.facing * 20, ARENA.FLOOR_Y - 3, -f.facing * (120 + this.rand() * 140), -40 - this.rand() * 80, 2.2, '#fbbf24', 0.24, 0.92, 420, 1.4);
          }
          return;
        }

        if (f.actionTime < COMBAT_TUNING.STRENGTH_DOZER_CHARGE_END) {
          // Super Armor Tackle & Ground Drag!
          if (f.strengthPhase !== 'dozer_charge') {
            f.strengthPhase = 'dozer_charge';
            f.superArmorTimer = 1.25;
            this.soundQueue.push({ type: 'ground_drag' });
            this.spawnShockwave(f.x, ARENA.FLOOR_Y - 6, 145, '#f8fafc', 4.5, 0.24, 0.36, true);
          }
          f.strengthTimer = clamp(
            (f.actionTime - COMBAT_TUNING.STRENGTH_DOZER_BRACE_TIME) /
              (COMBAT_TUNING.STRENGTH_DOZER_CHARGE_END - COMBAT_TUNING.STRENGTH_DOZER_BRACE_TIME),
            0,
            1
          );
          f.vx = approach(f.vx, f.facing * COMBAT_TUNING.STRENGTH_DOZER_SPEED, 2400 * dt);
          if (f.grounded) {
            f.gaitPhase += dt * 16;
            if (this.rand() < dt * 18) {
              this.spawnRockDebris(f.x - f.facing * 12, ARENA.FLOOR_Y - 3, 2, (-f.facing as 1 | -1), 320, false);
            }
          }

          // Check pin/drag contact
          const dxToOpp = (opp.x - f.x) * f.facing;
          const dyToOpp = Math.abs(opp.y - f.y);
          if (!dozer.latched && dxToOpp >= -24 && dxToOpp <= 92 && dyToOpp <= 78 && opp.invulnTimer <= 0) {
            const oppBlocking =
              opp.action === 'block' || (opp.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive);
            if (!oppBlocking) {
              dozer.latched = true;
              this.soundQueue.push({ type: 'heavy_thud' });
              this.addShake(0.45, f.facing, 0);
            } else if (!f.hitApplied) {
              f.hitApplied = true;
              this.applyHit(f, opp, {
                damage: 22,
                knockbackX: f.facing * 320,
                knockbackY: 0,
                energyGain: 3,
                hitstop: 0.04,
                isHeavy: true,
                isFinisher: false,
                piercesBlock: false,
                impactX: opp.x,
                impactY: opp.y - 52,
                slashAngle: 0,
                accentColor: '#f59e0b',
                hitSound: 'block_clang',
              });
            }
          }

          if (dozer.latched) {
            opp.x = clamp(f.x + f.facing * 46, ARENA.LEFT_WALL + 22, ARENA.RIGHT_WALL - 22);
            opp.y = ARENA.FLOOR_Y;
            opp.vx = f.vx;
            opp.vy = 0;
            opp.grounded = true;
            opp.action = 'hurt';
            opp.hitstunTimer = Math.max(opp.hitstunTimer, 0.35);
            dozer.timer += dt;
            if (dozer.timer >= 0.24) {
              dozer.timer = 0;
              this.soundQueue.push({ type: 'ground_drag' });
              this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 3, 4, (-f.facing as 1 | -1), 380, false);
              this.applyHit(f, opp, {
                damage: COMBAT_TUNING.STRENGTH_DOZER_DRAG_TICK_DAMAGE,
                knockbackX: f.facing * 60,
                knockbackY: 0,
                energyGain: 1,
                hitstop: 0,
                isHeavy: false,
                isFinisher: false,
                piercesBlock: true,
                impactX: opp.x,
                impactY: opp.y - 44,
                slashAngle: 0,
                accentColor: '#f59e0b',
                hitSound: 'ground_drag',
                allowParry: false,
              });
            }
          }
          return;
        }

        // 1.7s–2.35s: Braking Dust Shower & Skyward Vaulting Uppercut + 4.5s Lingering Floor Cracks!
        f.strengthPhase = 'dozer_uppercut';
        f.strengthTimer = clamp(
          (f.actionTime - COMBAT_TUNING.STRENGTH_DOZER_CHARGE_END) /
            (COMBAT_TUNING.STRENGTH_DOZER_TOTAL_DURATION - COMBAT_TUNING.STRENGTH_DOZER_CHARGE_END),
          0,
          1
        );
        f.superArmorTimer = 0;
        f.vx = approach(f.vx, 0, 2600 * dt);

        if (!dozer.uppercutDone && f.actionTime >= COMBAT_TUNING.STRENGTH_DOZER_CHARGE_END + 0.08) {
          dozer.uppercutDone = true;
          this.soundQueue.push({ type: 'heavy_thud' });
          this.soundQueue.push({ type: 'stone_slam' });
          this.addShake(0.88, f.facing, -0.8);
          this.spawnStoneCrack('floor', f.x + f.facing * 26, ARENA.FLOOR_Y, 1.7, false, f.facing);
          // Also spawn a 4.5s lingering crater decal on the floor
          for (let i = 0; i < this.americanSuplexCraters.length; i++) {
            const cr = this.americanSuplexCraters[i];
            if (!cr.active || i === this.americanSuplexCraters.length - 1) {
              cr.active = true;
              cr.x = clamp(f.x + f.facing * 32, ARENA.LEFT_WALL + 48, ARENA.RIGHT_WALL - 48);
              cr.y = ARENA.FLOOR_Y;
              cr.life = COMBAT_TUNING.STRENGTH_DOZER_CRACK_DURATION;
              cr.maxLife = COMBAT_TUNING.STRENGTH_DOZER_CRACK_DURATION;
              cr.seed = Math.floor(this.rand() * 997);
              break;
            }
          }
          this.spawnRockDebris(f.x + f.facing * 36, ARENA.FLOOR_Y - 4, 14, f.facing, 560, false);
          this.spawnKineticCone(f.x + f.facing * 32, f.y - 52, -Math.PI * 0.5 + f.facing * 0.18, 195, 78, '#f59e0b', '#ffffff', 0.24);
          this.spawnShockwave(f.x + f.facing * 32, ARENA.FLOOR_Y - 6, 260, '#f8fafc', 7, 0.34, 0.36, true);

          if (dozer.latched || this.isTargetInMeleeRange(f, opp, 138, 128)) {
            this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
            this.applyHit(f, opp, {
              damage: COMBAT_TUNING.STRENGTH_DOZER_UPPERCUT_DAMAGE,
              knockbackX: f.facing * 360,
              knockbackY: -760,
              energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT,
              hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
              isHeavy: true,
              isFinisher: true,
              piercesBlock: dozer.latched,
              impactX: opp.x,
              impactY: opp.y - 58,
              slashAngle: -Math.PI * 0.45,
              accentColor: '#f59e0b',
              hitSound: 'heavy_thud',
            });
          }
        }
        return;
      }

      if (f.fighterId === 'american') {
        if (isAwakened) {
          // Awakened Skill 2: > NUCLEAR FREEDOM — brief tactical briefcase call-in stance while ballistic missile streaks down!
          f.vx = approach(f.vx, 0, 1500 * dt);
          if (!f.hitApplied && f.actionTime >= 0.42) {
            f.hitApplied = true;
            this.spawnAmericanNuke(f, opp);
          }
          return;
        }

        // Base Skill 2: > STAR-SPANGLED SHIELD — winds up arm and hurls spinning tricolor shield 650px outbound!
        f.vx = approach(f.vx, 0, 1300 * dt);
        if (!f.hitApplied && progress >= 0.34) {
          f.hitApplied = true;
          f.americanShieldOut = true;
          this.spawnAmericanShield(f);
        }
        return;
      }

      if (f.fighterId === 'tdl') {
        if (isAwakened) {
          // Awakened TDL Skill 2: Vira-Core Cataclysm — charges pulsing dark-red core (0..0.32) -> unleashes colossal floor-scorching annihilation beam!
          f.vx = approach(f.vx, 0, 1400 * dt);
          if (!f.cataclysmBeamFired) {
            // Converging digital charge sparks
            if (this.rand() < 0.65) {
              const ang = this.rand() * Math.PI * 2;
              const cx = f.x + f.facing * 42;
              const cy = f.y - 58;
              this.spawnSpark(
                cx + Math.cos(ang) * 76,
                cy + Math.sin(ang) * 76,
                -Math.cos(ang) * 280,
                -Math.sin(ang) * 280,
                2.5,
                '#ff1744',
                0.22,
                0.94,
                0,
                1.6
              );
            }
            if (progress >= 0.32) {
              f.cataclysmBeamFired = true;
              const beamX = f.x + f.facing * 48;
              const beamY = f.y - 56;
              this.triggerImpactFlash('crimson_black', 3);
              this.soundQueue.push({ type: 'vira_cataclysm' });
              this.soundQueue.push({ type: 'eclipse_boom' });
              this.addShake(1.0, -f.facing, 0);
              this.spawnEnergyBeam(f.slot, beamX, beamY, f.facing, 1380, 146, 0.88, true);
              this.spawnShockwave(beamX, beamY, 260, '#ff1744', 7.5, 0.36, 1, true);
              this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y, 1.75, true, f.facing);
              this.spawnRockDebris(f.x + f.facing * 32, ARENA.FLOOR_Y - 4, 15, f.facing, 560, true);
            }
          }
          return;
        }

        // Base TDL Skill 2: Crimson Meteor Volley — backflips mid-air firing 4 angled dark-red plasma fireballs!
        if (f.barrageShotsLeft > 0 && f.barrageTimer <= 0) {
          const shotIdx = COMBAT_TUNING.TDL_METEOR_COUNT - f.barrageShotsLeft;
          f.barrageShotsLeft -= 1;
          f.barrageTimer = 0.088;

          // Fan 4 dark-red plasma fireballs angled downward across the arena floor
          const baseAng = f.facing === 1 ? 0.42 + shotIdx * 0.14 : Math.PI - (0.42 + shotIdx * 0.14);
          const speed = 940 + shotIdx * 55;
          const vx = Math.cos(baseAng) * speed;
          const vy = Math.sin(baseAng) * speed;
          const sx = f.x + f.facing * 24;
          const sy = f.y - 52;
          this.soundQueue.push({ type: 'plasma_fireball' });
          this.spawnProjectile(
            f.slot,
            'plasma_meteor',
            sx,
            sy,
            f.facing,
            speed,
            COMBAT_TUNING.TDL_METEOR_DAMAGE,
            28,
            42,
            '#dc2626',
            '#ffe4e6',
            false,
            vx,
            vy
          );
          this.spawnShockwave(sx, sy, 68, '#ff1744', 3.4, 0.16, 1, false);
          this.addShake(0.24, -f.facing, -1);
        }
        return;
      }

      if (f.fighterId === 'admin') {
        const variant = f.adminActiveSkill;

        if (variant === 'pulse_wave') {
          // Awakened Tier 0 S2: > pulse_wave — stomps floor erupting 4 sequential jagged emerald binary spikes!
          if (!f.hitApplied && progress >= 0.3) {
            f.hitApplied = true;
            this.soundQueue.push({ type: 'stone_slam' });
            for (let i = 0; i < COMBAT_TUNING.ADMIN_PULSE_SPIKE_COUNT; i++) {
              const spikeX = clamp(
                f.x + f.facing * (108 + i * 92),
                ARENA.LEFT_WALL + 42,
                ARENA.RIGHT_WALL - 42
              );
              this.spawnAdminSpike(f.slot, spikeX, i * 0.11, COMBAT_TUNING.ADMIN_PULSE_SPIKE_DAMAGE);
            }
            this.addShake(0.42, f.facing, 1);
          }
          f.vx = approach(f.vx, 0, 1250 * dt);
          return;
        }

        if (variant === 'task_terminate') {
          // Base Tier 2 S2: > task_terminate — rises with colossal [END TASK] warhammer, slams vertically into floor!
          if (!f.diveKickLaunched && progress >= 0.38) {
            f.diveKickLaunched = true;
            f.vx *= 0.25;
            f.vy = 1620;
            f.squashX = 0.78;
            f.squashY = 1.32;
            this.soundQueue.push({ type: 'swing_heavy' });
          } else if (f.diveKickLaunched && !f.adminHammerImpactDone && f.grounded) {
            this.triggerAdminTaskTerminateImpact(f, opp);
          } else if (f.adminHammerImpactDone) {
            f.vx = approach(f.vx, 0, 1500 * dt);
          }
          return;
        }

        // firewall, popup_crush, ctrl_z_rewind, kernel_panic are driven by timers / pooled constructs
        f.vx = approach(f.vx, 0, 1450 * dt);
        return;
      }

      if (f.fighterId === 'azure') {
        if (isAwakened || f.azureUltS2Phase !== 'none') {
          this.updateAzureUltS2(f, opp, dt);
          return;
        }

        // Base Skill 2 (Azure Rework Part 3 Overhaul): High-Jump Meteor Dive Kick + Instant Mid-Air Re-Press Stomp!
        f.azureBaseS2Timer += dt;
        if (f.azureBaseS2Phase === 'startup') {
          f.vx = approach(f.vx, 0, 1800 * dt);
          if (f.azureBaseS2Timer >= 0.10) {
            f.azureBaseS2Phase = 'air_rise';
            f.azureBaseS2Timer = 0;
            f.grounded = false;
            f.vy = COMBAT_TUNING.JUMP_VEL * 1.06; // -816 px/s -> ~155px jump apex
            f.vx = f.facing * 230;
            f.squashX = 0.76;
            f.squashY = 1.30;
            this.soundQueue.push({ type: 'azure_leap_burst' });
            this.addShake(0.24, 0, -1);
            this.spawnShockwave(f.x, ARENA.FLOOR_Y - 2, 132, '#38bdf8', 4.5, 0.20, 0.30, true);
            this.spawnFloorDustPlume(f.x - f.facing * 14, -f.facing, 4, 1.15);
            this.spawnFloorDustPlume(f.x + f.facing * 14, f.facing, 3, 1.0);
            this.spawnKineticCone(f.x, ARENA.FLOOR_Y - 10, -Math.PI * 0.5, 118, 48, '#38bdf8', '#e0f2fe', 0.16);
          }
        } else if (f.azureBaseS2Phase === 'air_rise') {
          if (this.rand() < 0.45) {
            this.spawnInkSmokeTrail(f.x - f.facing * 8, f.y - 18, -f.vx * 0.15, 70, 2, '#38bdf8', 12);
          }
          if (f.vy >= 0 || f.azureBaseS2Timer >= 0.44) {
            f.azureBaseS2Phase = 'apex_hang';
            f.azureBaseS2Timer = 0;
            f.vy = 0;
            f.vx *= 0.35;
            this.spawnCrackleCluster(f.x + f.facing * 12, f.y - 28, 4, '#bae6fd');
          }
        } else if (f.azureBaseS2Phase === 'apex_hang') {
          f.vy = 0;
          f.vx = approach(f.vx, 0, 900 * dt);
          if (f.azureBaseS2Timer >= 0.08) {
            this.triggerAzureBaseS2Dive(f, false);
          }
        } else if (f.azureBaseS2Phase === 'descend_strike') {
          if (this.rand() < 0.65) {
            this.spawnInkSmokeTrail(f.x - f.facing * 12, f.y - 24, -f.vx * 0.18, -f.vy * 0.15, 2, '#67e8f9', 15);
          }
          if (!f.hitApplied && Math.hypot(opp.x - f.x, opp.y - 50 - (f.y - 40)) < 108) {
            this.triggerMeteorDiveImpact(f, opp);
          }
          if (f.grounded) {
            f.azureBaseS2Phase = 'recovery';
            f.azureBaseS2Timer = 0;
          }
        } else if (f.azureBaseS2Phase === 'recovery') {
          f.vx = approach(f.vx, 0, 1500 * dt);
          if (f.azureBaseS2Timer >= 0.20) {
            f.azureBaseS2Phase = 'none';
            f.azureBaseS2Timer = 0;
            f.actionTime = f.actionDuration;
          }
        }
        return;
      }

      if (f.fighterId === 'void') {
        f.vx = approach(f.vx, 0, 900 * dt);
        return;
      }

      // Crimson Rework v2.5.0 — Awakened Skill 2: Crimson Wall-Pin Execution
      if (f.crimsonWallExecPhase !== 'none') {
        this.updateCrimsonWallExecSkill(f, opp, dt);
        return;
      }

      // Crimson Air Special: Heavenly Impale (Teleport -> Plunge Impale -> 1.0s Ground Pin -> Yank & Kick!)
      if (f.crimsonSpecialPhase !== 'none') {
        this.updateCrimsonAirSpecial(f, opp, dt);
        return;
      }

      // Crimson Base Skill 2: Rising Crescent
      if (!f.hitApplied && progress >= 0.14 && progress <= 0.62) {
        if (this.isTargetInMeleeRange(f, opp, 152, 130)) {
          f.hitApplied = true;
          this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
          this.applyHit(f, opp, {
            damage: COMBAT_TUNING.SKILL2_DAMAGE,
            knockbackX: f.facing * 220,
            knockbackY: -690,
            energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT,
            hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
            isHeavy: true,
            isFinisher: false,
            piercesBlock: false,
            impactX: opp.x,
            impactY: opp.y - 60,
            slashAngle: -1.15,
          });
        }
      }
    }
  }

  private startCrimsonAirSpecial(f: FighterState, opp: FighterState): void {
    const poseNow = f.slot === 'player' ? this.playerPose : this.dummyPose;
    this.spawnAfterimage(poseNow, f.fighterId, '#ff1f44', 0.24);
    this.spawnShockwave(f.x, f.y - 54, 110, '#ff1f44', 4.2, 0.18, 0.85, false);

    f.action = 'skill2';
    f.actionTime = 0;
    f.actionDuration = 1.9;
    f.crimsonSpecialPhase = 'teleport_lock';
    f.crimsonSpecialTimer = 0;
    f.crimsonAirComboWindow = 0;
    f.crimsonSpecialCooldown = 8.0;
    f.skill1Cooldown = Math.max(f.skill1Cooldown, 8.0);
    f.skill2Cooldown = Math.max(f.skill2Cooldown, 8.0);
    f.hitApplied = false;
    f.diveKickLaunched = false;
    f.grounded = false;
    f.vx = 0;
    f.vy = 0;
    f.facing = opp.x >= f.x ? 1 : -1;

    // Suspend opponent mid-air so they NEVER fall early before the plunge connects!
    const holdY = Math.min(opp.y, ARENA.FLOOR_Y - 155);
    opp.grounded = false;
    opp.y = clamp(holdY, 160, ARENA.FLOOR_Y - 130);
    opp.vx = 0;
    opp.vy = 0;
    opp.suspendedTimer = Math.max(opp.suspendedTimer, 0.65);
    opp.action = 'hurt';
    opp.actionTime = 0;
    opp.actionDuration = 1.75;
    opp.hitstunTimer = Math.max(opp.hitstunTimer, 1.75);
    opp.recoilStrength = 1.2;

    // Teleport Crimson directly above the suspended opponent
    f.x = clamp(opp.x - f.facing * 8, ARENA.LEFT_WALL + 36, ARENA.RIGHT_WALL - 36);
    f.y = clamp(opp.y - 165, 90, ARENA.FLOOR_Y - 220);

    this.soundQueue.push({ type: 'teleport' });
    this.spawnShockwave(f.x, f.y - 40, 125, '#ff1f44', 4.6, 0.2, 0.9, true);
    this.spawnSparkBurst(f.x, f.y - 40, 12, '#fef08a', 320, Math.PI * 0.5, 0.9);
    this.spawnFloatingNumber(f.x, f.y - 96, 'HEAVENLY IMPALE!', '#ff2a4b', 1.28, true);
  }

  private updateCrimsonAirSpecial(f: FighterState, opp: FighterState, dt: number): void {
    const t = f.actionTime;
    // Phase 1 (0.00s - 0.24s): Mid-air lock, two hands converge gripping katana straight down
    if (t < 0.24) {
      f.crimsonSpecialPhase = 'teleport_lock';
      f.crimsonSpecialTimer = clamp(t / 0.24, 0, 1);
      f.vx = 0;
      f.vy = 0;
      f.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 0.35);
      opp.recoilStrength = 1.1 + Math.sin(t * 42) * 0.18;
      return;
    }

    // Phase 2 (0.24s - 0.52s): Vertical plunge straight down impaling opponent into the floor!
    if (t < 0.52) {
      const p = clamp((t - 0.24) / 0.28, 0, 1);
      if (f.crimsonSpecialPhase !== 'plunge_impale') {
        f.crimsonSpecialPhase = 'plunge_impale';
        this.soundQueue.push({ type: 'swing_heavy' });
        this.spawnSlashLine(f.x, f.y - 20, opp.x, ARENA.FLOOR_Y, 26, '#ff1f44', '#ffffff', 0.22);
      }
      f.crimsonSpecialTimer = p;
      f.vx = 0;
      f.vy = 0;
      f.x = approach(f.x, clamp(opp.x - f.facing * 12, ARENA.LEFT_WALL + 28, ARENA.RIGHT_WALL - 28), 900 * dt);
      f.y = approach(f.y, ARENA.FLOOR_Y, 2200 * dt);
      if (f.y >= opp.y - 36) {
        opp.y = clamp(f.y, 140, ARENA.FLOOR_Y);
        opp.vy = 0;
      }
      if (!f.hitApplied && (f.y >= ARENA.FLOOR_Y - 12 || p >= 0.82)) {
        f.hitApplied = true;
        f.y = ARENA.FLOOR_Y;
        f.grounded = true;
        opp.y = ARENA.FLOOR_Y;
        opp.grounded = true;
        opp.suspendedTimer = 0;
        opp.vx = 0;
        opp.vy = 0;
        this.applyHit(f, opp, {
          damage: 28,
          knockbackX: 0,
          knockbackY: 0,
          energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT,
          hitstop: COMBAT_TUNING.HITSTOP_HEAVY * 0.85,
          isHeavy: true,
          isFinisher: false,
          piercesBlock: false,
          impactX: opp.x,
          impactY: ARENA.FLOOR_Y - 28,
          slashAngle: Math.PI * 0.5,
          accentColor: '#ff1f44',
          hitSound: 'hit_heavy',
          allowParry: false,
        });
        // Keep opponent pinned cleanly face-down to the ground for the 1.0s pin_hold phase
        opp.vx = 0;
        opp.vy = 0;
        opp.grounded = true;
        opp.hitstunTimer = Math.max(opp.hitstunTimer, 1.15);
        opp.crimsonPinnedTimer = 1.15;
        this.soundQueue.push({ type: 'stone_slam' });
        this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y, 1.35, true, f.facing);
        this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 10, f.facing, 420, true);
        this.spawnShockwave(opp.x, ARENA.FLOOR_Y - 8, 210, '#ff1f44', 6.0, 0.28, 0.42, true);
      }
      return;
    }

    // Phase 3 (0.52s - 1.52s): Exact 1.0s ground pin hold with katana impaled into floor!
    if (t < 1.52) {
      f.crimsonSpecialPhase = 'pin_hold';
      f.crimsonSpecialTimer = clamp((t - 0.52) / 1.0, 0, 1);
      f.y = ARENA.FLOOR_Y;
      f.grounded = true;
      f.vx = 0;
      f.vy = 0;
      opp.y = ARENA.FLOOR_Y;
      opp.grounded = true;
      opp.vx = 0;
      opp.vy = 0;
      opp.action = 'hurt';
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 0.25);
      opp.crimsonPinnedTimer = Math.max(opp.crimsonPinnedTimer, 0.25);
      if (this.rand() < dt * 7) {
        this.spawnSparkBurst(opp.x, ARENA.FLOOR_Y - 12, 3, '#ff2a4b', 180, -Math.PI * 0.5, 1.1);
      }
      return;
    }

    // Phase 4 (1.52s - 1.90s): Yank katana upward out of the ground -> Kick opponent away!
    const k = clamp((t - 1.52) / 0.38, 0, 1);
    if (f.crimsonSpecialPhase !== 'yank_kick') {
      f.crimsonSpecialPhase = 'yank_kick';
      opp.crimsonPinnedTimer = 0;
      this.soundQueue.push({ type: 'hit_slash' });
      this.spawnSparkBurst(opp.x, ARENA.FLOOR_Y - 24, 10, '#fef08a', 340, -Math.PI * 0.5, 0.85);
      this.spawnSlashLine(opp.x, ARENA.FLOOR_Y, opp.x + f.facing * 24, ARENA.FLOOR_Y - 125, 18, '#ff2a4b', '#ffffff', 0.16);
    }
    f.crimsonSpecialTimer = k;
    f.y = ARENA.FLOOR_Y;
    f.grounded = true;
    f.vx = 0;
    f.vy = 0;

    if (!f.diveKickLaunched && k >= 0.45) {
      f.diveKickLaunched = true;
      this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
      this.applyHit(f, opp, {
        damage: 24,
        knockbackX: f.facing * 760,
        knockbackY: -360,
        energyGain: COMBAT_TUNING.ENERGY_M1_FINISHER,
        hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
        isHeavy: true,
        isFinisher: true,
        piercesBlock: true,
        impactX: opp.x,
        impactY: opp.y - 46,
        slashAngle: -0.22,
        accentColor: '#ff1f44',
        hitSound: 'punch_heavy',
        allowParry: false,
      });
      this.spawnShockwave(opp.x, opp.y - 46, 180, '#ff1f44', 5.8, 0.24, 1, true);
    }
    if (t >= f.actionDuration - 0.01) {
      f.crimsonSpecialPhase = 'none';
      f.crimsonSpecialTimer = 0;
    }
  }

  private updateCrimsonUltS1(f: FighterState, opp: FighterState, dt: number): void {
    if (f.fighterId !== 'crimson' || f.crimsonUltS1Phase === 'none') return;
    const t = f.actionTime;

    // Stage A: Windup (0.0s - 0.24s) — katana held behind body, gathering momentum
    if (f.crimsonUltS1Phase === 'windup') {
      f.crimsonUltS1Timer = clamp(t / 0.24, 0, 1);
      f.vx = approach(f.vx, 0, 1200 * dt);
      if (t >= 0.24) {
        f.crimsonUltS1Phase = 'lunge';
        f.crimsonUltS1Timer = 0;
        f.vx = f.facing * 980;
        this.soundQueue.push({ type: 'dash' });
        this.spawnSparkBurst(f.x - f.facing * 18, f.y - 44, 10, '#ff2a4b', 340, f.facing === 1 ? Math.PI : 0, 0.75);
      }
      return;
    }

    // Stage B: Forward Lunge (0.24s - 0.56s) — UNBLOCKABLE, dodgeable by Double-Jump (altitude >= 148px clears it!)
    if (f.crimsonUltS1Phase === 'lunge') {
      const lungeElapsed = t - 0.24;
      f.crimsonUltS1Timer = clamp(lungeElapsed / 0.32, 0, 1);
      f.vx = f.facing * 980;
      f.vy = 0;

      f.afterimageSpawnTimer -= dt;
      if (f.afterimageSpawnTimer <= 0) {
        f.afterimageSpawnTimer = 0.045;
        const pose = f.slot === 'player' ? this.playerPose : this.dummyPose;
        this.spawnAfterimage(pose, f.fighterId, '#ff1f44', 0.22);
      }

      const oppAltitude = ARENA.FLOOR_Y - opp.y;
      if (
        !f.hitApplied &&
        Math.abs(opp.x - f.x) <= 104 &&
        oppAltitude < 148 &&
        opp.invulnTimer <= 0
      ) {
        f.hitApplied = true;
        f.crimsonUltS1Phase = 'kick_launch';
        f.crimsonUltS1Timer = 0;
        f.awakeningDashStep = 1;
        f.actionTime = 0;
        f.actionDuration = 2.62;
        f.invulnTimer = 2.68;
        f.vx = 0;
        f.vy = 0;
        const anchorX = clamp(opp.x, ARENA.LEFT_WALL + 210, ARENA.RIGHT_WALL - 210);
        const anchorY = ARENA.FLOOR_Y - 225;
        f.crimsonUltS1TargetX = anchorX;
        f.crimsonUltS1TargetY = anchorY;
        this.crimsonUltS1ActiveSlot = f.slot;

        opp.action = 'hurt';
        opp.grounded = false;
        opp.vx = 0;
        opp.vy = 0;
        opp.suspendedTimer = 2.35;
        opp.hitstunTimer = 2.35;
        this.applyHit(f, opp, {
          damage: 18,
          knockbackX: 0,
          knockbackY: 0,
          energyGain: 0,
          hitstop: 0.05,
          isHeavy: true,
          isFinisher: false,
          piercesBlock: true,
          impactX: opp.x,
          impactY: opp.y - 54,
          slashAngle: -Math.PI * 0.42,
          accentColor: '#ff1f44',
          hitSound: 'punch_heavy',
          allowParry: false,
        });
        this.spawnShockwave(opp.x, opp.y - 46, 185, '#ff2a4b', 6.5, 0.26, 1, true);
        this.spawnShockwave(f.x, ARENA.FLOOR_Y - 4, 150, '#fb923c', 4.5, 0.24, 0.38, true);
        this.spawnSparkBurst(opp.x, opp.y - 42, 18, '#fef08a', 460, -Math.PI * 0.5, 0.85);
        this.addShake(0.65, 0, -1);
        return;
      }

      if (lungeElapsed >= 0.32) {
        f.vx = approach(f.vx, 0, 2600 * dt);
        if (t >= f.actionDuration - 0.02) {
          f.crimsonUltS1Phase = 'none';
          f.crimsonUltS1Timer = 0;
        }
      }
      return;
    }

    // ============ CONNECTED AERIAL CUTSCENE (2.62s) ============
    const anchorX = f.crimsonUltS1TargetX;
    const anchorY = f.crimsonUltS1TargetY;
    this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.82, dt * 6);

    // Phase 1 (0.00s - 0.42s): Kinetic crescent roundhouse kick skyward + rising updraft sparks
    if (t < 0.42) {
      f.crimsonUltS1Phase = 'kick_launch';
      const p = clamp(t / 0.42, 0, 1);
      f.crimsonUltS1Timer = p;
      const easeUp = 1 - Math.pow(1 - Math.min(1, p * 1.15), 3);
      opp.x = opp.x + (anchorX - opp.x) * Math.min(1, dt * 14);
      opp.y = ARENA.FLOOR_Y + (anchorY - ARENA.FLOOR_Y) * easeUp;
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.action = 'hurt';
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 0.5);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 0.5);
      f.vx = 0;
      f.vy = 0;

      // Rapid afterimages during the sweeping crescent kick + updraft sparks under launched victim
      f.afterimageSpawnTimer -= dt;
      if (f.afterimageSpawnTimer <= 0 && p >= 0.18 && p <= 0.78) {
        f.afterimageSpawnTimer = 0.055;
        const pose = f.slot === 'player' ? this.playerPose : this.dummyPose;
        this.spawnAfterimage(pose, f.fighterId, '#ff1f44', 0.24);
        this.spawnSparkBurst(opp.x, opp.y - 16, 4, '#fb923c', 220, -Math.PI * 0.5, 0.9);
      }
      return;
    }

    // Phase 2 (0.42s - 0.92s): Parabolic spring-leap, blazing 210-deg diagonal aerial slash, then INK-SMOKE VANISH!
    if (t < 0.92) {
      f.crimsonUltS1Phase = 'leap_slash';
      const p = clamp((t - 0.42) / 0.5, 0, 1);
      f.crimsonUltS1Timer = p;
      opp.x = anchorX;
      opp.y = anchorY;
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 0.5);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 0.5);

      const leapEase = 1 - Math.pow(1 - Math.min(1, p * 2.15), 3);
      const arcLift = Math.sin(p * Math.PI) * 58;
      const sxLeap = anchorX - f.facing * 68;
      const exLeap = anchorX + f.facing * 62;
      f.x = sxLeap + (exLeap - sxLeap) * (1 - (1 - p) * (1 - p));
      f.y = ARENA.FLOOR_Y + (anchorY + 12 - ARENA.FLOOR_Y) * leapEase - arcLift;
      f.grounded = false;
      f.vx = 0;
      f.vy = 0;

      // Rapid kinetic afterimages throughout the leap & slash
      f.afterimageSpawnTimer -= dt;
      if (f.afterimageSpawnTimer <= 0 && !f.crimsonUltS1Hidden) {
        f.afterimageSpawnTimer = 0.042;
        const pose = f.slot === 'player' ? this.playerPose : this.dummyPose;
        this.spawnAfterimage(pose, f.fighterId, p < 0.32 ? '#fb923c' : '#ff1f44', 0.26);
      }

      if ((f.awakeningDashStep & 2) === 0 && p >= 0.36) {
        f.awakeningDashStep |= 2;
        this.applyHit(f, opp, {
          damage: 22,
          knockbackX: 0,
          knockbackY: 0,
          energyGain: 0,
          hitstop: 0.045,
          isHeavy: true,
          isFinisher: false,
          piercesBlock: true,
          impactX: anchorX,
          impactY: anchorY - 46,
          slashAngle: -0.45,
          accentColor: '#ff2a4b',
          hitSound: 'hit_slash',
          allowParry: false,
        });
        this.spawnSlashLine(anchorX - 130, anchorY + 8, anchorX + 135, anchorY - 102, 26, '#ff1f44', '#ffffff', 0.28);
        this.spawnSlashLine(anchorX - 105, anchorY - 14, anchorX + 110, anchorY - 76, 14, '#fb923c', '#fef08a', 0.22);
        this.spawnShockwave(anchorX, anchorY - 46, 155, '#ff2a4b', 5.5, 0.22, 1, true);
        this.spawnSparkBurst(anchorX, anchorY - 46, 22, '#fef08a', 480, 0, Math.PI * 2);
        this.addShake(0.55, f.facing, -0.4);
      }
      if ((f.awakeningDashStep & 4) === 0 && p >= 0.84) {
        f.awakeningDashStep |= 4;
        f.crimsonUltS1Hidden = true;
        this.soundQueue.push({ type: 'dash' });
        this.spawnShockwave(f.x, f.y - 46, 110, '#991b1b', 4.5, 0.24, 1, true);
        this.spawnSparkBurst(f.x, f.y - 46, 18, '#dc2626', 320, 0, Math.PI * 2);
      }
      return;
    }

    // Phase 3 (0.92s - 1.48s): Crimson VANISHED — camera pans & zooms onto suspended opponent + 4-vector lock-on!
    if (t < 1.48) {
      f.crimsonUltS1Phase = 'vanish_pan';
      const p = clamp((t - 0.92) / 0.56, 0, 1);
      f.crimsonUltS1Timer = p;
      f.crimsonUltS1Hidden = true;
      f.x = anchorX;
      f.y = anchorY - 135;
      f.grounded = false;
      f.vx = 0;
      f.vy = 0;
      opp.x = anchorX;
      opp.y = anchorY + Math.sin(t * 9) * 3;
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 0.5);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 0.5);
      if ((f.awakeningDashStep & 32) === 0 && p >= 0.55) {
        f.awakeningDashStep |= 32;
        this.soundQueue.push({ type: 'crimson_lightning' });
        this.spawnSparkBurst(anchorX, anchorY - 46, 12, '#ff1f44', 280, 0, Math.PI * 2);
      }
      return;
    }

    // Phase 4 (1.48s - 2.12s): 4 REAL Crimson Clones rush from 4 directions while REAL Crimson hovers OVERHEAD pointing katana DOWN!
    if (t < 2.12) {
      f.crimsonUltS1Phase = 'clones_rush';
      const p = clamp((t - 1.48) / 0.64, 0, 1);
      f.crimsonUltS1Timer = p;
      f.crimsonUltS1Hidden = false;
      f.x = anchorX;
      f.y = anchorY - 132 + p * 32;
      f.grounded = false;
      f.vx = 0;
      f.vy = 0;
      opp.x = anchorX;
      opp.y = anchorY;
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 0.5);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 0.5);

      if ((f.awakeningDashStep & 8) === 0) {
        f.awakeningDashStep |= 8;
        this.soundQueue.push({ type: 'crimson_lightning' });
        this.soundQueue.push({ type: 'skill1' });
        this.spawnShockwave(anchorX, anchorY - 140, 165, '#ff1f44', 6, 0.26, 1, true);
        this.spawnSparkBurst(anchorX, anchorY - 140, 16, '#fef08a', 360, Math.PI * 0.5, 1.1);
      }
      return;
    }

    // Phase 5 (2.12s - 2.62s): "XOẸT!" — All 4 clones converge + Real Crimson plunges straight DOWN!
    f.crimsonUltS1Phase = 'final_xoet';
    const p = clamp((t - 2.12) / 0.5, 0, 1);
    f.crimsonUltS1Timer = p;
    f.crimsonUltS1Hidden = false;
    const plungeEase = 1 - Math.pow(1 - Math.min(1, p * 2.8), 3);
    f.x = anchorX;
    f.y = (anchorY - 100) + (ARENA.FLOOR_Y - (anchorY - 100)) * plungeEase;
    f.grounded = f.y >= ARENA.FLOOR_Y - 1;
    f.vx = 0;
    f.vy = 0;

    if ((f.awakeningDashStep & 16) === 0 && p >= 0.14) {
      f.awakeningDashStep |= 16;
      opp.suspendedTimer = 0;
      this.triggerImpactFlash('crimson_black', 5);
      this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
      this.soundQueue.push({ type: 'ult_slash' });
      this.soundQueue.push({ type: 'eclipse_boom' });
      this.addShake(1.0, 0, 1);

      this.spawnSlashLine(anchorX - 280, anchorY - 185, anchorX + 280, anchorY + 110, 26, '#ff1f44', '#ffffff', 0.34);
      this.spawnSlashLine(anchorX + 280, anchorY - 185, anchorX - 280, anchorY + 110, 26, '#ff1f44', '#ffffff', 0.34);
      this.spawnSlashLine(anchorX - 300, anchorY - 35, anchorX + 300, anchorY - 58, 20, '#fb923c', '#ffffff', 0.28);
      this.spawnSlashLine(anchorX - 180, anchorY + 135, anchorX + 180, anchorY - 210, 18, '#f43f5e', '#fef08a', 0.28);
      this.spawnSlashLine(anchorX, anchorY - 290, anchorX, ARENA.FLOOR_Y + 16, 38, '#ff1f44', '#ffffff', 0.38);

      this.spawnStoneCrack('floor', anchorX, ARENA.FLOOR_Y, 1.75, true, f.facing);
      this.spawnShockwave(anchorX, anchorY - 46, 340, '#ff1f44', 9, 0.36, 1, true);
      this.spawnShockwave(anchorX, ARENA.FLOOR_Y - 8, 300, '#fde047', 6.5, 0.32, 0.4, true);
      this.spawnSparkBurst(anchorX, anchorY - 46, 34, '#fef08a', 620, 0, Math.PI * 2);

      this.applyHit(f, opp, {
        damage: 48,
        knockbackX: f.facing * 540,
        knockbackY: 420,
        energyGain: 0,
        hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
        isHeavy: true,
        isFinisher: true,
        piercesBlock: true,
        impactX: anchorX,
        impactY: anchorY - 46,
        slashAngle: Math.PI * 0.5,
        accentColor: '#ff1f44',
        hitSound: 'hit_heavy',
        allowParry: false,
      });
    }

    if (t >= f.actionDuration - 0.02) {
      f.crimsonUltS1Phase = 'none';
      f.crimsonUltS1Timer = 0;
      f.crimsonUltS1Hidden = false;
      f.y = ARENA.FLOOR_Y;
      f.grounded = true;
      if (this.crimsonUltS1ActiveSlot === f.slot) {
        this.crimsonUltS1ActiveSlot = null;
      }
    }
  }

  private updateCrimsonWallExecSkill(f: FighterState, opp: FighterState, dt: number): void {
    if (f.fighterId !== 'crimson' || f.crimsonWallExecPhase === 'none') return;
    const ex = this.crimsonWallExec;
    if (!ex.active || ex.ownerSlot !== f.slot) {
      f.crimsonWallExecPhase = 'none';
      f.crimsonWallExecTimer = 0;
      f.crimsonKatanaThrown = false;
      opp.crimsonWallVictimPose = 'none';
      return;
    }

    const rdt = this.lastRawDt;
    f.vx = approach(f.vx, 0, 2200 * dt);

    // Pause Awakening timer throughout the entire connected 15.00s cutscene so Ult never expires mid-execution!
    if (ex.phase !== 'windup' && ex.phase !== 'throw') {
      ex.realElapsed += rdt;
      f.actionDuration = Math.max(f.actionDuration, f.actionTime + 2.0);
      f.invulnTimer = Math.max(f.invulnTimer, 1.0);

      this.ultDarkenAlpha = approach(this.ultDarkenAlpha, 0.80, rdt * 4.5);
    }

    // ==================== PHASE 1: 0.50s INTERRUPTIBLE WINDUP (NOT counted in 15.00s!) ====================
    if (ex.phase === 'windup') {
      ex.timer += rdt;
      f.crimsonWallExecPhase = 'windup';
      f.crimsonWallExecTimer = clamp(ex.timer / 0.5, 0, 1);
      ex.throwDir = f.facing;
      ex.bladeX = f.x + f.facing * 26;
      ex.bladeY = f.y - 54;

      f.afterimageSpawnTimer -= rdt;
      if (f.afterimageSpawnTimer <= 0) {
        f.afterimageSpawnTimer = 0.09;
        this.spawnSparkBurst(ex.bladeX + f.facing * 24, ex.bladeY, 3, '#ff1f44', 150, f.facing === 1 ? Math.PI : 0, 1.1);
      }

      if (ex.timer >= 0.5) {
        // 0.50s complete! Lock 10.0s cooldown (frozen during connected cutscene) & launch un-interruptible throw!
        f.skill2Cooldown = 10.0;
        f.invulnTimer = 0.65;
        f.crimsonKatanaThrown = true;
        ex.phase = 'throw';
        ex.timer = 0;
        ex.realElapsed = 0;
        ex.phaseDuration = 0.44;
        ex.bladeStartX = f.x + ex.throwDir * 30;
        ex.bladeX = ex.bladeStartX;
        ex.bladeY = f.y - 54;
        f.crimsonWallExecPhase = 'throw';
        f.crimsonWallExecTimer = 0;
        this.soundQueue.push({ type: 'wall_exec_throw' });
        this.spawnSparkBurst(ex.bladeX, ex.bladeY, 16, '#fef08a', 460, ex.throwDir === 1 ? 0 : Math.PI, 0.55);
      }
      return;
    }

    // ==================== PHASE 2: KATANA JAVELIN THROW (Unblockable, Double-Jump Dodgeable!) ====================
    if (ex.phase === 'throw') {
      ex.timer += dt;
      f.crimsonWallExecPhase = 'throw';
      f.crimsonWallExecTimer = clamp(ex.timer / ex.phaseDuration, 0, 1);
      ex.bladeX += ex.throwDir * 1680 * dt;

      const oppAltitude = ARENA.FLOOR_Y - opp.y;
      const hitOpp =
        !f.hitApplied &&
        opp.invulnTimer <= 0 &&
        oppAltitude < 148 &&
        Math.abs(ex.bladeX - opp.x) <= 64;

      if (hitOpp) {
        f.hitApplied = true;
        // REAL spatial wall coordinate calculation (ZERO guessing!)
        ex.targetWallX = ex.throwDir === 1 ? ARENA.RIGHT_WALL - 26 : ARENA.LEFT_WALL + 26;
        ex.wallPinY = ARENA.FLOOR_Y - 78;
        ex.impaleStartX = opp.x;
        ex.impaleStartY = opp.y;

        // Enter 1.30s real-time CHEST IMPALE SLOW-MO! (0.00s -> 1.30s)
        ex.phase = 'chest_impale';
        ex.timer = 0;
        ex.realElapsed = 0;
        ex.phaseDuration = 1.3;
        f.crimsonWallExecPhase = 'chest_impale';
        f.crimsonWallExecTimer = 0;
        f.actionDuration = 18.0;
        f.invulnTimer = 16.0;

        // Lock victim impaled in chest with bespoke impale_flight arch pose
        opp.action = 'hurt';
        opp.grounded = false;
        opp.vx = 0;
        opp.vy = 0;
        opp.facing = (ex.throwDir === 1 ? -1 : 1) as 1 | -1;
        opp.crimsonWallPinTimer = 16.0;
        opp.crimsonWallVictimPose = 'impale_flight';
        opp.suspendedTimer = 16.0;
        opp.hitstunTimer = 16.0;

        // Micro Slow-Mo + Visceral Chest Impale Blood Burst + Foley!
        this.triggerSlowMo(0.85, true);
        this.addShake(0.72, ex.throwDir, 0);
        this.soundQueue.push({ type: 'wall_exec_impale' });
        ex.bloodJetTimer = 0.85;
        ex.bloodJetX = opp.x + ex.throwDir * 8;
        ex.bloodJetY = opp.y - 48;
        ex.bloodJetDir = ex.throwDir;
        ex.bloodJetStrength = 0.9;

        // Hit 1: Chest Impale (40 DMG, Unblockable!)
        this.applyHit(f, opp, {
          damage: 40,
          knockbackX: 0,
          knockbackY: 0,
          energyGain: 0,
          hitstop: 0.068,
          isHeavy: true,
          isFinisher: false,
          piercesBlock: true,
          impactX: opp.x,
          impactY: opp.y - 48,
          slashAngle: ex.throwDir === 1 ? 0 : Math.PI,
          accentColor: '#ff1f44',
          hitSound: 'hit_slash',
          allowParry: false,
        });
        this.spawnSparkBurst(opp.x, opp.y - 48, 22, '#dc2626', 480, ex.throwDir === 1 ? 0 : Math.PI, 0.85);
        return;
      }

      // Whiff check: reached wall or max travel time without hitting -> clean recovery & 10.0s CD starts!
      const hitWallMiss = ex.bladeX <= ARENA.LEFT_WALL + 12 || ex.bladeX >= ARENA.RIGHT_WALL - 12;
      if (ex.timer >= ex.phaseDuration || hitWallMiss) {
        ex.active = false;
        ex.phase = 'none';
        f.crimsonWallExecPhase = 'none';
        f.crimsonWallExecTimer = 0;
        f.crimsonKatanaThrown = false;
        f.action = 'idle';
        f.actionTime = 0;
        f.actionDuration = 0;
        f.recoveryTimer = 0.22;
      }
      return;
    }

    // ==================== PHASE 3 (0.00s -> 1.30s): CHEST IMPALE SLOW-MO ====================
    if (ex.phase === 'chest_impale') {
      ex.timer += rdt;
      const p = clamp(ex.timer / ex.phaseDuration, 0, 1);
      f.crimsonWallExecPhase = 'chest_impale';
      f.crimsonWallExecTimer = p;
      opp.x = ex.impaleStartX + ex.throwDir * (p * 18);
      opp.y = ex.impaleStartY - Math.sin(p * Math.PI * 0.5) * 14;
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.crimsonWallVictimPose = 'impale_flight';
      opp.crimsonWallPinTimer = Math.max(opp.crimsonWallPinTimer, 2.0);
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 2.0);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 2.0);
      ex.bladeX = opp.x;
      ex.bladeY = opp.y - 48;

      if (p >= 1) {
        ex.impaleStartX = opp.x;
        ex.impaleStartY = opp.y;
        ex.phase = 'impale_flight';
        ex.timer = 0;
        ex.phaseDuration = 1.3; // 1.30s -> 2.60s
        f.crimsonWallExecPhase = 'impale_flight';
        f.crimsonWallExecTimer = 0;
        this.soundQueue.push({ type: 'wall_exec_throw' });
      }
      return;
    }

    // ==================== PHASE 4 (1.30s -> 2.60s): HIGH-VELOCITY IMPALE FLIGHT -> WALL SLAM ====================
    if (ex.phase === 'impale_flight') {
      ex.timer += rdt;
      const p = clamp(ex.timer / ex.phaseDuration, 0, 1);
      f.crimsonWallExecPhase = 'impale_flight';
      f.crimsonWallExecTimer = p;
      const flyP = clamp(p / 0.62, 0, 1);
      const ease = flyP < 0.5 ? 2 * flyP * flyP : 1 - Math.pow(-2 * flyP + 2, 2) / 2;
      opp.x = ex.impaleStartX + (ex.targetWallX - ex.impaleStartX) * ease;
      opp.y = ex.impaleStartY + (ex.wallPinY - ex.impaleStartY) * ease;
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.crimsonWallPinTimer = Math.max(opp.crimsonWallPinTimer, 2.0);
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 2.0);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 2.0);
      ex.bladeX = opp.x;
      ex.bladeY = opp.y - 48;

      if (flyP >= 1 && opp.crimsonWallVictimPose !== 'wall_pin') {
        opp.crimsonWallVictimPose = 'wall_pin';
        ex.wallDripIntensity = 0.55;
        const wallX = ex.throwDir === 1 ? ARENA.RIGHT_WALL : ARENA.LEFT_WALL;
        this.spawnStoneCrack('wall', wallX, ex.wallPinY - 46, 2.1, true, ex.throwDir);
        this.spawnRockDebris(ex.targetWallX, ex.wallPinY - 46, 18, (-ex.throwDir as 1 | -1), 520, true);
        this.addShake(0.95, ex.throwDir, 0.25);
        this.soundQueue.push({ type: 'wall_exec_wall_slam' });
      }

      if (p >= 1) {
        ex.phase = 'wall_pin';
        ex.timer = 0;
        ex.phaseDuration = 2.0; // 2.60s -> 4.60s
        f.crimsonWallExecPhase = 'wall_pin';
        f.crimsonWallExecTimer = 0;
      }
      return;
    }

    // ==================== PHASE 5 (2.60s -> 4.60s): HELPLESS WALL-PIN STRUGGLE ====================
    if (ex.phase === 'wall_pin') {
      ex.timer += rdt;
      const p = clamp(ex.timer / ex.phaseDuration, 0, 1);
      f.crimsonWallExecPhase = 'wall_pin';
      f.crimsonWallExecTimer = p;
      opp.x = ex.targetWallX;
      opp.y = ex.wallPinY;
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.crimsonWallVictimPose = 'wall_pin';
      opp.crimsonWallPinTimer = Math.max(opp.crimsonWallPinTimer, 2.0);
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 2.0);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 2.0);
      ex.bladeX = ex.targetWallX;
      ex.bladeY = ex.wallPinY - 48;
      ex.wallDripIntensity = Math.min(1, 0.55 + p * 0.45);

      if (p >= 1) {
        ex.phase = 'blink_grab';
        ex.timer = 0;
        ex.phaseDuration = 1.0; // 4.60s -> 5.60s
        ex.blinkArrived = false;
        f.crimsonWallExecPhase = 'blink_grab';
        f.crimsonWallExecTimer = 0;
      }
      return;
    }

    // ==================== PHASE 6 (4.60s -> 5.60s): BLINK TELEPORT + SKID-STOP + 1:1 HILT GRAB ====================
    if (ex.phase === 'blink_grab') {
      ex.timer += rdt;
      const p = clamp(ex.timer / ex.phaseDuration, 0, 1);
      f.crimsonWallExecPhase = 'blink_grab';
      f.crimsonWallExecTimer = p;
      opp.x = ex.targetWallX;
      opp.y = ex.wallPinY;
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.crimsonWallVictimPose = 'wall_pin';
      opp.crimsonWallPinTimer = Math.max(opp.crimsonWallPinTimer, 2.0);
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 2.0);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 2.0);
      ex.bladeX = ex.targetWallX;
      ex.bladeY = ex.wallPinY - 48;

      const standX = ex.targetWallX - ex.throwDir * 66;
      if (!ex.blinkArrived) {
        ex.blinkArrived = true;
        const poseBefore = f.slot === 'player' ? this.playerPose : this.dummyPose;
        this.spawnAfterimage(poseBefore, f.fighterId, '#ff1f44', 0.42);
        this.spawnSparkBurst(f.x, f.y - 46, 16, '#991b1b', 280, 0, Math.PI * 2);
        f.x = standX - ex.throwDir * 24;
        f.y = ARENA.FLOOR_Y;
        f.grounded = true;
        f.facing = ex.throwDir;
        this.soundQueue.push({ type: 'wall_exec_blink_grab' });
        this.spawnSparkBurst(f.x, f.y - 46, 14, '#dc2626', 320, 0, Math.PI * 2);
      }
      const sp = Math.min(1, p / 0.45);
      const skid = sp >= 1 ? 1 : 1 - Math.pow(2, -10 * sp);
      f.x = standX - ex.throwDir * 24 * (1 - skid);
      f.y = ARENA.FLOOR_Y;
      f.facing = ex.throwDir;

      if (p >= 1) {
        ex.phase = 'yank_slowmo';
        ex.timer = 0;
        ex.phaseDuration = 3.5; // 5.60s -> 9.10s
        f.crimsonWallExecPhase = 'yank_slowmo';
        f.crimsonWallExecTimer = 0;
      }
      return;
    }

    // ==================== PHASE 7 (5.60s -> 9.10s): ULTRA SLOW-MO BLADE YANK ("PHỤT CÀ CHUA" #1 — 50 DMG) ====================
    if (ex.phase === 'yank_slowmo') {
      ex.timer += rdt;
      const p = clamp(ex.timer / ex.phaseDuration, 0, 1);
      f.crimsonWallExecPhase = 'yank_slowmo';
      f.crimsonWallExecTimer = p;
      f.x = ex.targetWallX - ex.throwDir * 66;
      f.y = ARENA.FLOOR_Y;
      f.facing = ex.throwDir;
      opp.x = ex.targetWallX;
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 2.0);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 2.0);

      if (!ex.yankApplied && p >= 0.17) {
        ex.yankApplied = true;
        f.crimsonKatanaThrown = false;
        // IMMEDIATELY drop victim's hands -> bespoke exhausted wall-slump pose (NO air-holding!)
        opp.crimsonWallPinTimer = 0;
        opp.crimsonWallVictimPose = 'wall_yank_slump';
        this.triggerSlowMo(1.5, true);
        this.soundQueue.push({ type: 'wall_exec_yank' });
        this.addShake(0.80, -ex.throwDir, 0);

        ex.bloodJetTimer = 1.65;
        ex.bloodJetX = ex.targetWallX - ex.throwDir * 10;
        ex.bloodJetY = ex.wallPinY - 46;
        ex.bloodJetDir = (-ex.throwDir as 1 | -1);
        ex.bloodJetStrength = 1.25;

        this.applyHit(f, opp, {
          damage: 50,
          knockbackX: 0,
          knockbackY: 0,
          energyGain: 0,
          hitstop: 0.055,
          isHeavy: true,
          isFinisher: false,
          piercesBlock: true,
          impactX: ex.targetWallX,
          impactY: ex.wallPinY - 46,
          slashAngle: ex.throwDir === 1 ? Math.PI : 0,
          accentColor: '#dc2626',
          hitSound: 'hit_slash',
          allowParry: false,
        });
        this.spawnSparkBurst(ex.targetWallX, ex.wallPinY - 46, 26, '#ef4444', 520, ex.throwDir === 1 ? Math.PI : 0, 0.95);
      }

      if (ex.yankApplied) {
        const slideP = clamp((p - 0.17) / 0.83, 0, 1);
        opp.y = ex.wallPinY + slideP * 44;
        opp.crimsonWallVictimPose = 'wall_yank_slump';
      } else {
        opp.y = ex.wallPinY;
        opp.crimsonWallVictimPose = 'wall_pin';
        ex.bladeX = ex.targetWallX;
        ex.bladeY = ex.wallPinY - 48;
      }

      if (p >= 1) {
        ex.phase = 'flame_raise';
        ex.timer = 0;
        ex.phaseDuration = 3.0; // 9.10s -> 12.10s
        f.crimsonWallExecPhase = 'flame_raise';
        f.crimsonWallExecTimer = 0;
        this.soundQueue.push({ type: 'wall_exec_flame_ignite' });
      }
      return;
    }

    // ==================== PHASE 8 (9.10s -> 12.10s): OVERHEAD SHOULDER-ARC RAISE & 4-LAYER FLAME IGNITION ====================
    if (ex.phase === 'flame_raise') {
      ex.timer += rdt;
      const p = clamp(ex.timer / ex.phaseDuration, 0, 1);
      f.crimsonWallExecPhase = 'flame_raise';
      f.crimsonWallExecTimer = p;
      f.x = ex.targetWallX - ex.throwDir * 66;
      f.y = ARENA.FLOOR_Y;
      f.facing = ex.throwDir;
      ex.flameIntensity = clamp(p / 0.55, 0, 1);

      opp.x = ex.targetWallX;
      opp.y = Math.min(ARENA.FLOOR_Y - 10, ex.wallPinY + 44 + p * 24);
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.crimsonWallVictimPose = 'wall_yank_slump';
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 2.0);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 2.0);

      if (p >= 1) {
        ex.phase = 'flame_cleave';
        ex.timer = 0;
        ex.phaseDuration = 2.9; // 12.10s -> 15.00s EXACT!
        f.crimsonWallExecPhase = 'flame_cleave';
        f.crimsonWallExecTimer = 0;
      }
      return;
    }

    // ==================== PHASE 9 (12.10s -> 15.00s): ULTRA SLOW-MO 220° BLAZING CLEAVE ("PHỤT CÀ CHUA" #2 — 110 DMG) ====================
    ex.timer += rdt;
    f.crimsonWallExecPhase = 'flame_cleave';
    const p = clamp(ex.timer / ex.phaseDuration, 0, 1);
    f.crimsonWallExecTimer = p;
    f.x = ex.targetWallX - ex.throwDir * 66;
    f.y = ARENA.FLOOR_Y;
    f.facing = ex.throwDir;

    if (p < 0.38) {
      ex.flameIntensity = 1.0;
      opp.x = ex.targetWallX;
      opp.y = Math.min(ARENA.FLOOR_Y - 10, ex.wallPinY + 68);
      opp.grounded = false;
      opp.vx = 0;
      opp.vy = 0;
      opp.crimsonWallVictimPose = 'wall_yank_slump';
      opp.suspendedTimer = Math.max(opp.suspendedTimer, 1.0);
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 1.0);
    } else {
      ex.flameIntensity = Math.max(0, 1 - (p - 0.38) * 1.45);
    }

    if (!ex.cleaveApplied && p >= 0.38) {
      ex.cleaveApplied = true;
      opp.crimsonWallPinTimer = 0;
      opp.crimsonWallVictimPose = 'cleave_launch';
      opp.suspendedTimer = 0;

      this.triggerImpactFlash('crimson_black', 3);
      this.triggerSlowMo(1.25, true);
      this.soundQueue.push({ type: 'wall_exec_flame_cleave' });
      this.addShake(1.0, ex.throwDir, 0.45);

      ex.bloodJetTimer = 1.65;
      ex.bloodJetX = ex.targetWallX - ex.throwDir * 14;
      ex.bloodJetY = opp.y - 36;
      ex.bloodJetDir = (-ex.throwDir as 1 | -1);
      ex.bloodJetStrength = 1.65;

      const cx = ex.targetWallX;
      const cy = opp.y - 34;
      this.spawnMoltenScar(cx - ex.throwDir * 170, ARENA.FLOOR_Y + 2, cx + ex.throwDir * 42, ARENA.FLOOR_Y + 2, 9.0, 'ground');
      this.spawnSparkBurst(cx, cy, 38, '#fef08a', 660, -ex.throwDir === 1 ? 0 : Math.PI, 1.45);
      this.spawnSparkBurst(cx, cy, 24, '#f97316', 540, -ex.throwDir === 1 ? 0 : Math.PI, 1.3);

      // Hit 3 Finisher: 110 DMG (40 + 50 + 110 = 200 DMG exact!)
      this.applyHit(f, opp, {
        damage: 110,
        knockbackX: -ex.throwDir * 680,
        knockbackY: -380,
        energyGain: 0,
        hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
        isHeavy: true,
        isFinisher: true,
        piercesBlock: true,
        impactX: cx,
        impactY: cy,
        slashAngle: ex.throwDir === 1 ? 0.85 : Math.PI - 0.85,
        accentColor: '#ff1f44',
        hitSound: 'hit_heavy',
        allowParry: false,
      });
    }

    if (p >= 1) {
      ex.active = false;
      ex.phase = 'none';
      ex.flameIntensity = 0;
      ex.wallDripIntensity = 0;
      f.crimsonWallExecPhase = 'none';
      f.crimsonWallExecTimer = 0;
      f.crimsonKatanaThrown = false;
      f.skill2Cooldown = 10.0; // Exact 10.0s cooldown begins counting down NOW!
      f.action = 'idle';
      f.actionTime = 0;
      f.actionDuration = 0;
      f.recoveryTimer = 0.24;
      opp.crimsonWallVictimPose = 'none';
    }
  }

  private updateCrimsonWallExecAmbient(dt: number): void {
    this.player.crimsonWallPinTimer = Math.max(0, this.player.crimsonWallPinTimer - dt);
    this.dummy.crimsonWallPinTimer = Math.max(0, this.dummy.crimsonWallPinTimer - dt);
    if (this.crimsonWallExec.bloodJetTimer > 0) {
      this.crimsonWallExec.bloodJetTimer = Math.max(0, this.crimsonWallExec.bloodJetTimer - Math.max(dt, this.lastRawDt * 0.55));
    }
    if (!this.crimsonWallExec.active) {
      if (this.player.crimsonWallVictimPose !== 'none' && this.player.grounded) this.player.crimsonWallVictimPose = 'none';
      if (this.dummy.crimsonWallVictimPose !== 'none' && this.dummy.grounded) this.dummy.crimsonWallVictimPose = 'none';
    }
  }

  private spawnAzureDragonHeadFade(x: number, y: number, facing: 1 | -1, maxAge = 0.70, scale = 1.15): void {
    for (let i = 0; i < this.azureDragonHeadFades.length; i++) {
      const dh = this.azureDragonHeadFades[i];
      if (!dh.active) {
        dh.active = true;
        dh.x = x;
        dh.y = y;
        dh.facing = facing;
        dh.age = 0;
        dh.maxAge = maxAge;
        dh.scale = scale;
        return;
      }
    }
    const dh = this.azureDragonHeadFades[0];
    dh.active = true;
    dh.x = x;
    dh.y = y;
    dh.facing = facing;
    dh.age = 0;
    dh.maxAge = maxAge;
    dh.scale = scale;
  }

  private updateAzureUltS2(f: FighterState, opp: FighterState, dt: number): void {
    const az = this.azureUltS2;
    if (!az.active || az.ownerSlot !== f.slot) {
      f.azureUltS2Phase = 'none';
      f.azureUltS2Timer = 0;
      f.actionTime = f.actionDuration;
      return;
    }

    const rDt = Math.max(dt, this.lastRawDt || dt);
    az.realElapsed += rDt;
    az.timer += rDt;
    f.azureUltS2Timer = az.timer;

    if (az.phase === 'windup') {
      f.vx = 0;
      f.vy = 0;
      f.azureUltS2Phase = 'windup';
      if (az.timer >= COMBAT_TUNING.AZURE_ULT_S2_WINDUP) {
        az.phase = 'stomp_shatter';
        az.timer = 0;
        az.phaseDuration = 1.5;
        f.azureUltS2Phase = 'stomp_shatter';
        f.invulnTimer = 15.0;
        f.skill2Cooldown = COMBAT_TUNING.AZURE_ULT_S2_COOLDOWN;
        az.stompTriggered = true;
        this.soundQueue.push({ type: 'azure_ult_stomp_shatter' });
        this.spawnFloorDustPlume(f.x - 32, -1, 8, 1.6);
        this.spawnFloorDustPlume(f.x + 32, 1, 8, 1.6);
        this.addShake(0.95, 0, 1);
        this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y, 2.15, true, f.facing);
        this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 4, 28, f.facing, 620, true);
        this.spawnShockwave(f.x, ARENA.FLOOR_Y - 4, 330, '#5eead4', 7.5, 0.40, 0.35, true);
        this.spawnShockwave(f.x, ARENA.FLOOR_Y - 6, 210, '#fbbf24', 4.2, 0.30, 0.35, false);
      }
      return;
    }

    f.invulnTimer = Math.max(f.invulnTimer, 0.4);
    f.skill2Cooldown = COMBAT_TUNING.AZURE_ULT_S2_COOLDOWN;

    if (az.phase === 'stomp_shatter') {
      f.vx = 0;
      f.vy = 0;
      f.y = ARENA.FLOOR_Y;
      f.grounded = true;
      f.azureUltS2Phase = 'stomp_shatter';
      if (az.realElapsed >= 2.0) {
        az.phase = 'sky_launch_hold';
        az.timer = 0;
        az.phaseDuration = 2.5;
        f.azureUltS2Phase = 'sky_launch_hold';
        f.grounded = false;
        this.soundQueue.push({ type: 'wind_blast' });
        this.spawnShockwave(f.x, ARENA.FLOOR_Y - 6, 240, '#bae6fd', 5.5, 0.30, 0.35, true);
      }
      return;
    }

    if (az.phase === 'sky_launch_hold') {
      f.azureUltS2Phase = 'sky_launch_hold';
      f.grounded = false;
      f.vx = 0;
      f.vy = 0;
      const launchP = clamp((az.realElapsed - 2.0) / 0.75, 0, 1);
      const eased = 1 - Math.pow(1 - launchP, 3);
      f.y = ARENA.FLOOR_Y - eased * (ARENA.FLOOR_Y - az.skyY);
      if (az.realElapsed >= 4.5) {
        az.phase = 'dragon_coil';
        az.timer = 0;
        az.phaseDuration = 5.0;
        f.azureUltS2Phase = 'dragon_coil';
        this.soundQueue.push({ type: 'azure_dragon_summon' });
        this.addShake(0.65, 0, 0);
      }
      return;
    }

    if (az.phase === 'dragon_coil') {
      f.azureUltS2Phase = 'dragon_coil';
      f.grounded = false;
      f.vx = 0;
      f.vy = 0;
      f.y = az.skyY + Math.sin(az.timer * 3.2) * 4;
      az.dragonProgress = clamp((az.realElapsed - 4.5) / 5.0, 0, 1);
      az.targetX = clamp(opp.x, ARENA.LEFT_WALL + 80, ARENA.RIGHT_WALL - 80);
      az.targetY = ARENA.FLOOR_Y;
      az.facing = az.targetX >= f.x ? 1 : -1;
      f.facing = az.facing;
      if (az.realElapsed >= 9.5) {
        az.phase = 'dive_rend';
        az.timer = 0;
        az.phaseDuration = 1.7;
        az.startX = f.x;
        f.azureUltS2Phase = 'dive_rend';
        this.soundQueue.push({ type: 'azure_ult_dive_rend' });
        const diveAngle = Math.atan2(az.targetY - f.y, az.targetX - f.x);
        this.spawnKineticCone(f.x, f.y - 20, diveAngle, 210, 84, '#38bdf8', '#ffffff', 0.28);
      }
      return;
    }

    if (az.phase === 'dive_rend') {
      f.azureUltS2Phase = 'dive_rend';
      f.grounded = false;
      const diveP = clamp((az.realElapsed - 9.5) / 1.7, 0, 1);
      const accel = diveP * diveP;
      if (diveP < 0.6) {
        az.targetX = clamp(opp.x, ARENA.LEFT_WALL + 80, ARENA.RIGHT_WALL - 80);
      }
      f.x = az.startX + (az.targetX - az.startX) * accel;
      f.y = az.skyY + (ARENA.FLOOR_Y - az.skyY) * accel;
      f.vx = 0;
      f.vy = 0;
      f.facing = az.targetX >= az.startX ? 1 : -1;
      if (diveP >= 1 || az.realElapsed >= 11.2) {
        az.phase = 'tornado_impact';
        az.timer = 0;
        az.phaseDuration = 3.8;
        f.azureUltS2Phase = 'tornado_impact';
        f.x = az.targetX;
        f.y = ARENA.FLOOR_Y;
        f.grounded = true;
        f.vx = 0;
        f.vy = 0;
        if (!az.impactApplied) {
          az.impactApplied = true;
          this.soundQueue.push({ type: 'azure_ult_tornado_boom' });
          this.spawnImpactCore(f.x, ARENA.FLOOR_Y - 24, -Math.PI * 0.5, 1.65, '#38bdf8', '#fef08a', true);
          this.spawnFloorDustPlume(f.x - 42, -1, 8, 1.6);
          this.spawnFloorDustPlume(f.x + 42, 1, 8, 1.6);
          this.addShake(1.0, 0, 1);
          this.triggerImpactFlash('bw', 3);
          this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y, 2.3, true, f.facing);
          this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 6, 26, f.facing, 680, true);
          this.spawnShockwave(f.x, ARENA.FLOOR_Y - 6, 460, '#38bdf8', 9, 0.48, 0.36, true);
          this.spawnShockwave(f.x, ARENA.FLOOR_Y - 40, 360, '#fef08a', 6, 0.40, 1, true);
          this.applyHit(f, opp, {
            damage: COMBAT_TUNING.AZURE_ULT_S2_DAMAGE,
            knockbackX: (opp.x >= f.x ? 1 : -1) * 640,
            knockbackY: -540,
            energyGain: 0,
            hitstop: 0.08,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 54,
            slashAngle: -Math.PI * 0.5,
          });
        }
      }
      return;
    }

    if (az.phase === 'tornado_impact') {
      f.azureUltS2Phase = 'tornado_impact';
      f.y = ARENA.FLOOR_Y;
      f.grounded = true;
      f.vx = 0;
      f.vy = 0;
      az.tornadoProgress = clamp((az.realElapsed - 11.2) / 3.8, 0, 1);
      if (az.realElapsed >= COMBAT_TUNING.AZURE_ULT_S2_DURATION) {
        az.active = false;
        az.phase = 'none';
        az.timer = 0;
        f.azureUltS2Phase = 'none';
        f.azureUltS2Timer = 0;
        f.skill2Cooldown = COMBAT_TUNING.AZURE_ULT_S2_COOLDOWN;
        f.action = 'idle';
        f.actionTime = 0;
        f.actionDuration = 0;
        f.recoveryTimer = 0.22;
      }
    }
  }

  private triggerAzureBaseS2Dive(f: FighterState, instantDrop: boolean): void {
    f.azureBaseS2Phase = 'descend_strike';
    f.azureBaseS2Timer = 0;
    f.diveKickLaunched = true;
    f.vx = f.facing * (instantDrop ? 620 : 740);
    f.vy = instantDrop ? 1360 : 1180;
    f.squashX = 0.78;
    f.squashY = 1.28;
    this.soundQueue.push({ type: 'azure_dive_whoosh' });
    this.addShake(instantDrop ? 0.34 : 0.26, f.facing, 1);
    const diveAngle = Math.atan2(f.vy, f.vx);
    this.spawnKineticCone(
      f.x + f.facing * 18,
      f.y - 24,
      diveAngle,
      instantDrop ? 164 : 142,
      instantDrop ? 68 : 58,
      '#38bdf8',
      '#ffffff',
      0.20
    );
    this.spawnShockwave(f.x, f.y - 32, instantDrop ? 128 : 104, '#38bdf8', 4.8, 0.18, 1, true);
    this.spawnCrackleCluster(f.x + f.facing * 14, f.y - 20, instantDrop ? 6 : 4, '#e0f2fe');
  }

  private triggerMeteorDiveImpact(f: FighterState, opp: FighterState): void {
    const isAwakened = f.awakeningTimer > 0;
    f.hitApplied = true;
    f.vx = isAwakened ? 0 : f.facing * 140;
    f.vy = 0;
    f.y = ARENA.FLOOR_Y;
    f.grounded = true;
    f.squashX = 1.42;
    f.squashY = 0.64;

    this.soundQueue.push({ type: 'azure_meteor_impact' });
    this.addShake(isAwakened ? 0.98 : 0.92, f.facing, 1);
    this.spawnImpactCore(f.x, ARENA.FLOOR_Y - 12, -Math.PI * 0.5, 1.25, '#38bdf8', '#fef08a', true);
    this.spawnFloorDustPlume(f.x - 24, -1, 6, 1.35);
    this.spawnFloorDustPlume(f.x + 24, 1, 6, 1.35);
    this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y, isAwakened ? 2.0 : 1.5, true, f.facing);
    this.spawnMoltenScar(f.x - (isAwakened ? 185 : 120), ARENA.FLOOR_Y + 3, f.x + (isAwakened ? 185 : 120), ARENA.FLOOR_Y + 3, isAwakened ? 8.5 : 7, 'ground');
    this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 4, isAwakened ? 18 : 14, f.facing, 580, true);
    this.spawnShockwave(f.x, ARENA.FLOOR_Y - 4, isAwakened ? 310 : 210, '#38bdf8', isAwakened ? 8 : 7, 0.36, 0.38, true);
    if (isAwakened) {
      this.spawnShockwave(f.x, ARENA.FLOOR_Y - 4, 210, '#e0f2fe', 5, 0.28, 0.4, false);
      this.spawnCrackleBolt(f.x, ARENA.FLOOR_Y - 340, f.x, ARENA.FLOOR_Y, '#e0f2fe', 0.22);
      this.spawnCrackleBolt(f.x - 45, ARENA.FLOOR_Y - 260, f.x - 16, ARENA.FLOOR_Y, '#38bdf8', 0.2);
    }
    this.spawnCrackleCluster(f.x, ARENA.FLOOR_Y - 22, 8, '#bae6fd');

    const radius = isAwakened ? 230 : 165;
    if (Math.abs(opp.x - f.x) < radius && Math.abs(opp.y - f.y) < 135) {
      this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
      const dir: 1 | -1 = opp.x >= f.x ? 1 : -1;
      this.applyHit(f, opp, {
        damage: isAwakened
          ? COMBAT_TUNING.AWAKENED_AZURE_STOMP_DAMAGE
          : COMBAT_TUNING.AZURE_SKILL2_DAMAGE,
        knockbackX: dir * (isAwakened ? 650 : 360),
        knockbackY: isAwakened ? -660 : -620,
        energyGain: isAwakened ? 0 : COMBAT_TUNING.ENERGY_SKILL2_HIT,
        hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
        isHeavy: true,
        isFinisher: true,
        piercesBlock: false,
        impactX: opp.x,
        impactY: opp.y - 54,
        slashAngle: 0.85,
        accentColor: '#38bdf8',
        hitSound: 'punch_heavy',
      });
    }
  }

  private updateCombatEntities(dt: number): void {
    // 1. Projectiles (Azure Shockwave Palm, Crimson Crescent, Azure 10K Dragon Head, Void Shadow Spear)
    for (const pr of this.projectiles) {
      if (!pr.active) continue;
      pr.life -= dt;
      if (pr.life <= 0) {
        pr.active = false;
        continue;
      }
      if (pr.kind === 'azure_dragon_punch') {
        const elapsedAge = Math.max(0, pr.maxLife - pr.life);
        pr.vy = Math.sin(elapsedAge * 16) * 230;
        pr.angle = Math.atan2(pr.vy, pr.vx);
        if (this.rand() < 0.55) {
          this.spawnInkSmokeTrail(
            pr.x - pr.facing * (35 + this.rand() * 90),
            pr.y + (this.rand() - 0.5) * 28,
            -pr.facing * (70 + this.rand() * 80),
            (this.rand() - 0.5) * 40,
            1,
            '#2dd4bf',
            13
          );
        }
      }
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (this.rand() < 0.42) {
        this.spawnSpark(
          pr.x - Math.cos(pr.angle) * 14,
          pr.y - Math.sin(pr.angle) * 14 + (this.rand() - 0.5) * pr.height * 0.4,
          -pr.vx * 0.16,
          -pr.vy * 0.16 + (this.rand() - 0.5) * 60,
          2.2,
          pr.color,
          0.16,
          0.92,
          0,
          1.3
        );
      }

      const attacker = pr.owner === 'player' ? this.player : this.dummy;
      const target = pr.owner === 'player' ? this.dummy : this.player;

      if (!pr.hitApplied) {
        const dx = Math.abs(target.x - pr.x);
        const dy = Math.abs(target.y - 52 - pr.y);
        if (dx < pr.radius + 26 && dy < pr.height * 0.55 + 36) {
          pr.hitApplied = true;
          if (!pr.piercing) {
            pr.active = false;
          }
          const isPalm = pr.kind === 'palm';
          const isDragon = pr.kind === 'dragon_head';
          const isDragonPunch = pr.kind === 'azure_dragon_punch';
          if (isDragonPunch) {
            this.spawnAzureDragonHeadFade(target.x, target.y - 58, pr.facing, 0.85, 1.55);
            this.soundQueue.push({ type: 'dragon_roar' });
            this.addShake(0.78, pr.facing, 0);
            this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
            this.spawnShockwave(target.x, target.y - 54, 240, '#5eead4', 6.5, 0.32, 1, true);
            this.spawnShockwave(target.x, target.y - 54, 155, '#fbbf24', 4.0, 0.24, 1, false);
            this.spawnFloorDustPlume(target.x, pr.facing, 7, 1.45);
            this.spawnImpactCore(target.x, target.y - 54, pr.angle, 1.35, '#2dd4bf', '#fde68a', true);
          }
          const isSpear = pr.kind === 'shadow_spear';
          const isCrescent = pr.kind === 'crimson_crescent' || pr.kind === 'code_crescent';
          const isCodeCrescent = pr.kind === 'code_crescent';
          const isMeteor = pr.kind === 'plasma_meteor';
          if (isPalm) {
            this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
          }
          this.spawnShockwave(
            pr.x,
            pr.y,
            isPalm ? 175 : isSpear ? 148 : isMeteor ? 132 : isCrescent ? 120 : 88,
            pr.color,
            isDragon ? 3.4 : 5,
            isDragon ? 0.14 : 0.22,
            1,
            !isDragon
          );
          if (!isDragon) {
            this.spawnCrackleCluster(pr.x, pr.y, isSpear || isMeteor ? 5 : 3, pr.coreColor);
          }
          const hitDir: 1 | -1 = pr.vx >= 0 ? 1 : -1;
          const isCrescentFinisher = isCrescent && Boolean(pr.isFinisher);
          this.applyHit(attacker, target, {
            damage: pr.damage,
            knockbackX: hitDir * (isCrescentFinisher ? 760 : isDragonPunch ? 680 : isPalm ? 620 : isSpear ? 320 : isMeteor ? 260 : isCrescent ? 240 : 120),
            knockbackY: isCrescentFinisher ? -370 : isDragonPunch ? -260 : isPalm ? -240 : isSpear ? -170 : isMeteor ? -210 : isCrescent ? -90 : -75,
            energyGain: isPalm ? COMBAT_TUNING.ENERGY_SKILL1_HIT : isMeteor ? 2 : 0,
            hitstop: isPalm || isCrescentFinisher || isDragonPunch ? COMBAT_TUNING.HITSTOP_HEAVY : isDragon ? 0.012 : COMBAT_TUNING.HITSTOP_LIGHT * 0.85,
            isHeavy: isPalm || isSpear || isMeteor || isCrescentFinisher || isDragonPunch,
            isFinisher: isPalm || isCrescentFinisher || isDragonPunch,
            piercesBlock: false,
            impactX: target.x,
            impactY: target.y - 54,
            slashAngle: pr.angle,
            accentColor: pr.color,
            hitSound: isPalm || isDragon || isDragonPunch ? 'punch_heavy' : isMeteor ? 'virabot_detonate' : isSpear ? 'hit_heavy' : isCodeCrescent ? 'digital_impact' : 'hit_slash',
            allowParry: !isDragon && !isDragonPunch,
          });
          if (!pr.piercing) continue;
        }
      }

      if (
        pr.x <= ARENA.LEFT_WALL ||
        pr.x >= ARENA.RIGHT_WALL ||
        pr.y >= ARENA.FLOOR_Y + 8 ||
        pr.y <= 40
      ) {
        const hitWall = pr.x <= ARENA.LEFT_WALL || pr.x >= ARENA.RIGHT_WALL;
        const hitFloor = pr.y >= ARENA.FLOOR_Y + 8;
        pr.active = false;
        if (hitWall && pr.kind !== 'dragon_head') {
          const wallX = pr.x <= ARENA.LEFT_WALL ? ARENA.LEFT_WALL : ARENA.RIGHT_WALL;
          const bounceDir: 1 | -1 = pr.x <= ARENA.LEFT_WALL ? 1 : -1;
          this.soundQueue.push({ type: 'stone_slam' });
          this.addShake(0.35, -bounceDir, 0);
          this.spawnStoneCrack('wall', wallX, Math.min(pr.y, ARENA.FLOOR_Y - 30), 1.05, true, bounceDir);
          this.spawnShockwave(wallX, pr.y, 110, pr.color, 4.5, 0.22, 1, false);
        } else if (hitFloor && (pr.kind === 'shadow_spear' || pr.kind === 'plasma_meteor')) {
          const fx = clamp(pr.x, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20);
          this.soundQueue.push({ type: pr.kind === 'plasma_meteor' ? 'virabot_detonate' : 'stone_slam' });
          this.spawnStoneCrack('floor', fx, ARENA.FLOOR_Y, pr.kind === 'plasma_meteor' ? 1.1 : 0.95, true, pr.facing);
          this.spawnShockwave(fx, ARENA.FLOOR_Y - 2, pr.kind === 'plasma_meteor' ? 128 : 105, '#ff1744', 4.5, 0.22, 0.4, false);
          if (pr.kind === 'plasma_meteor') {
            this.spawnMoltenScar(fx - 46, ARENA.FLOOR_Y + 2, fx + 46, ARENA.FLOOR_Y + 2, 5.5, 'ground');
            this.spawnSparkBurst(fx, ARENA.FLOOR_Y - 6, 8, '#ff5252', 360, -Math.PI * 0.5, Math.PI * 0.9);
            // Splash blast check if target is standing directly on fireball crater!
            if (!pr.hitApplied && Math.abs(target.x - fx) < 68 && Math.abs(target.y - ARENA.FLOOR_Y) < 65) {
              pr.hitApplied = true;
              this.applyHit(attacker, target, {
                damage: Math.round(pr.damage * 0.8),
                knockbackX: (target.x >= fx ? 1 : -1) * 240,
                knockbackY: -220,
                energyGain: 2,
                hitstop: 0.025,
                isHeavy: false,
                isFinisher: false,
                piercesBlock: false,
                impactX: target.x,
                impactY: target.y - 36,
                slashAngle: -Math.PI * 0.5,
                accentColor: '#ff1744',
                hitSound: 'virabot_detonate',
                allowParry: false,
              });
            }
          }
        }
      }
    }

    // 1.15 Virabot Swarm Spiders (The Dark Lord Base Skill 1 — scuttle/fly -> latch & stun -> detonate in digital red sparks!)
    for (const vb of this.virabots) {
      if (!vb.active) continue;
      vb.life -= dt;
      vb.legPhase += dt * 28;
      if (vb.life <= 0) {
        vb.active = false;
        continue;
      }

      const attacker = vb.owner === 'player' ? this.player : this.dummy;
      const target = vb.owner === 'player' ? this.dummy : this.player;

      if (vb.state === 'scuttle') {
        vb.hopCooldown = Math.max(0, vb.hopCooldown - dt);
        const dx = target.x - vb.x;
        const dy = target.y - 48 - vb.y;
        const dir = dx >= 0 ? 1 : -1;
        vb.vx = approach(vb.vx, dir * 560, 1950 * dt);
        vb.vy += ARENA.GRAVITY * 0.82 * dt;
        vb.x += vb.vx * dt;
        vb.y += vb.vy * dt;

        if (vb.y >= ARENA.FLOOR_Y - 5) {
          vb.y = ARENA.FLOOR_Y - 5;
          vb.vy = 0;
          // Agile spider pounce toward opponent when within leap distance!
          if (Math.abs(dx) < 230 && vb.hopCooldown <= 0) {
            vb.vy = dy < -40 ? -520 : -340;
            vb.vx = dir * 520;
            vb.hopCooldown = 0.42;
          }
        }
        vb.x = clamp(vb.x, ARENA.LEFT_WALL + 10, ARENA.RIGHT_WALL - 10);

        if (Math.abs(dx) < 38 && Math.abs(dy) < 52 && target.invulnTimer <= 0) {
          vb.state = 'latch';
          vb.latchTimer = COMBAT_TUNING.TDL_VIRABOT_LATCH_TIME;
          vb.latchOffsetX = clamp(vb.x - target.x, -18, 18);
          vb.latchOffsetY = clamp(vb.y - target.y, -74, -24);
          this.soundQueue.push({ type: 'virabot_latch' });
          this.spawnCrackleCluster(target.x, target.y - 52, 3, '#ff1744');
          // Brief latch micro-stun if target is not actively blocking
          if (target.action !== 'block' && !(target.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive)) {
            target.hitstunTimer = Math.max(target.hitstunTimer, 0.3);
            target.vx *= 0.3;
          }
        }
      } else if (vb.state === 'latch') {
        vb.x = target.x + vb.latchOffsetX + Math.sin(this.worldTime * 64) * 2.5;
        vb.y = target.y + vb.latchOffsetY + Math.cos(this.worldTime * 58) * 2.5;
        vb.latchTimer -= dt;
        if (this.rand() < 0.35) {
          this.spawnSpark(vb.x, vb.y, (this.rand() - 0.5) * 180, -80 - this.rand() * 140, 2.2, '#ff1744', 0.16, 0.9, 400, 1.4);
        }
        if (vb.latchTimer <= 0) {
          vb.state = 'detonate';
          vb.active = false;
          this.soundQueue.push({ type: 'virabot_detonate' });
          this.addShake(0.38, vb.x >= target.x ? -1 : 1, 0);
          this.spawnShockwave(vb.x, vb.y, 118, '#ff1744', 4.5, 0.2, 1, true);
          this.spawnSparkBurst(vb.x, vb.y, 10, '#ff1744', 420, 0, Math.PI * 2);
          this.spawnCrackleCluster(vb.x, vb.y, 4, '#fda4af');
          this.applyHit(attacker, target, {
            damage: vb.damage,
            knockbackX: (target.x >= attacker.x ? 1 : -1) * 180,
            knockbackY: -175,
            energyGain: 2,
            hitstop: 0.024,
            isHeavy: false,
            isFinisher: false,
            piercesBlock: false,
            impactX: vb.x,
            impactY: vb.y,
            slashAngle: this.rand() * Math.PI,
            accentColor: '#ff1744',
            hitSound: 'virabot_detonate',
            allowParry: false,
          });
        }
      }
    }


    // 1.4 Void Rift Portals (Awakened Void Skill 1 — 3 spatial portals firing 3 converging shadow spears!)
    for (const vr of this.voidRifts) {
      if (!vr.active) continue;
      vr.life -= dt;
      const elapsed = vr.maxLife - vr.life;
      const target = vr.owner === 'player' ? this.dummy : this.player;

      if (!vr.fired) {
        // Track opponent smoothly until discharge
        vr.targetX = target.x;
        vr.targetY = target.y - 54;
        vr.angle = Math.atan2(vr.targetY - vr.y, vr.targetX - vr.x);
        if (elapsed >= vr.chargeTime) {
          vr.fired = true;
          const speed = 1320;
          const vx = Math.cos(vr.angle) * speed;
          const vy = Math.sin(vr.angle) * speed;
          const facing: 1 | -1 = vx >= 0 ? 1 : -1;
          this.soundQueue.push({ type: 'shadow_spear' });
          this.spawnProjectile(
            vr.owner,
            'shadow_spear',
            vr.x,
            vr.y,
            facing,
            speed,
            vr.damage,
            32,
            44,
            '#e11d48',
            '#ffffff',
            true,
            vx,
            vy
          );
          this.spawnShockwave(vr.x, vr.y, 120, '#e11d48', 4.5, 0.2, 1, true);
        }
      }

      if (vr.life <= 0) {
        vr.active = false;
      }
    }

    // 1.5 Falling Spirit Blades (legacy pool cleanup)
    for (const fb of this.fallingBlades) {
      if (!fb.active) continue;
      fb.active = false;
    }

    // 2. Gravity Vortexes (Void Reaper Base Soul Pull & Awakened Singularity Collapse)
    for (const vx of this.vortexes) {
      if (!vx.active) continue;
      vx.life -= dt;
      vx.rotation += dt * (vx.isEclipse ? 9.5 : 13.5);
      if (vx.life <= 0) {
        vx.active = false;
        if (vx.isSingularity) {
          // Singularity Collapse Detonation -> Inverted Black-and-White Impact Frame!
          const attacker = vx.owner === 'player' ? this.player : this.dummy;
          const target = vx.owner === 'player' ? this.dummy : this.player;
          target.suspendedTimer = 0;
          this.triggerImpactFlash('void_invert', 4);
          this.soundQueue.push({ type: 'eclipse_snap' });
          this.soundQueue.push({ type: 'eclipse_boom' });
          this.addShake(0.98, 0, -1);
          this.spawnShockwave(vx.x, vx.y, 350, '#ffffff', 9, 0.4, 1, true);
          this.spawnShockwave(vx.x, vx.y, 260, '#e11d48', 6.5, 0.32, 1, true);
          this.spawnStoneCrack('floor', vx.x, ARENA.FLOOR_Y, 1.65, true, 1);
          this.spawnRockDebris(vx.x, ARENA.FLOOR_Y - 4, 15, 1, 560, true);

          const dist = Math.hypot(target.x - vx.x, target.y - 52 - vx.y);
          if (dist < vx.maxRadius * 2.1) {
            const dir: 1 | -1 = target.x >= vx.x ? 1 : -1;
            this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
            this.applyHit(attacker, target, {
              damage: COMBAT_TUNING.AWAKENED_VOID_COLLAPSE_BOOM,
              knockbackX: dir * 780,
              knockbackY: -520,
              energyGain: 0,
              hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
              isHeavy: true,
              isFinisher: true,
              piercesBlock: false,
              impactX: target.x,
              impactY: target.y - 54,
              slashAngle: 0.3,
              accentColor: '#e11d48',
              hitSound: 'hit_heavy',
              allowParry: false,
            });
          }
        }
        continue;
      }
      const progress = 1 - vx.life / vx.maxLife;
      const envelope = progress < 0.15 ? progress / 0.15 : Math.min(1, vx.life / 0.18);
      vx.radius = vx.maxRadius * (0.45 + 0.55 * envelope);

      const attacker = vx.owner === 'player' ? this.player : this.dummy;
      const target = vx.owner === 'player' ? this.dummy : this.player;

      const dx = vx.x - target.x;
      const dy = vx.y - (target.y - 52);
      const dist = Math.hypot(dx, dy) || 1;
      const pullRange = vx.isEclipse ? vx.maxRadius * 2.6 : vx.maxRadius * 2.15;

      // Base Soul Pull has halved pull force (escapable via sprint/jump/dash) & no velocity trap; Singularity Collapse levitates!
      if (dist < pullRange && (vx.isEclipse || target.invulnTimer <= 0)) {
        if (vx.suspendTarget) {
          target.suspendedTimer = Math.max(target.suspendedTimer, 0.14);
          target.hitstunTimer = Math.max(target.hitstunTimer, 0.2);
          target.x += dx * Math.min(1, dt * 6.5);
          target.y += dy * Math.min(1, dt * 6.5);
          target.vx = 0;
          target.vy = 0;
          target.grounded = false;
        } else if (vx.isEclipse) {
          const accel = vx.pullStrength * 1.25;
          target.vx += (dx / dist) * accel * dt * 2.2;
          target.vy += (dy / dist) * accel * dt * 1.9;
          target.vx *= Math.pow(0.32, dt);
          target.vy *= Math.pow(0.32, dt);
          if (dy < -14) target.grounded = false;
        } else {
          // Base Soul Pull: 50% lower suction force & zero velocity clamping so victims can sprint, jump, or dash out!
          const accel = vx.pullStrength * 0.72;
          target.vx += (dx / dist) * accel * dt * 1.45;
          if (!target.grounded) {
            target.vy += (dy / dist) * accel * dt * 0.75;
          }
        }
      }

      for (const r of this.rockDebris) {
        if (!r.active) continue;
        const rdx = vx.x - r.x;
        const rdy = vx.y - r.y;
        const rd = Math.hypot(rdx, rdy) || 1;
        if (rd < vx.maxRadius * 2.3) {
          r.vx += (rdx / rd) * 840 * dt;
          r.vy += (rdy / rd) * 840 * dt;
        }
      }

      if (this.rand() < 0.72) {
        const ang = this.rand() * Math.PI * 2;
        const rad = vx.radius * (0.9 + this.rand() * 0.65);
        this.spawnSpark(
          vx.x + Math.cos(ang) * rad,
          vx.y + Math.sin(ang) * rad,
          -Math.cos(ang) * 260,
          -Math.sin(ang) * 260,
          2.2,
          this.rand() < 0.5 ? '#c084fc' : '#f43f5e',
          0.26,
          0.96,
          0,
          1.3
        );
      }

      vx.tickTimer -= dt;
      if (vx.tickTimer <= 0) {
        vx.tickTimer = vx.isEclipse ? 0.16 : 0.28;
        if (dist < vx.maxRadius * 1.55) {
          if (vx.isEclipse || vx.isSingularity) {
            this.addShake(0.35, Math.sign(dx), Math.sign(dy));
            this.spawnCrackleCluster(target.x, target.y - 52, 3, '#f0abfc');
            this.applyHit(attacker, target, {
              damage: vx.damagePerTick,
              knockbackX: vx.suspendTarget ? 0 : (dx / dist) * 145,
              knockbackY: vx.suspendTarget ? 0 : -60,
              energyGain: 0,
              hitstop: 0,
              isHeavy: false,
              isFinisher: false,
              piercesBlock: true,
              impactX: target.x,
              impactY: target.y - 54,
              slashAngle: this.rand() * Math.PI,
              accentColor: '#e11d48',
              hitSound: 'hit_slash',
              allowParry: false,
            });
          } else if (target.invulnTimer <= 0 && this.koSlowMoTimer <= 0) {
            // Base Soul Pull tick: ZERO hard stun / hitstun! Applies minor slow + light chip ticks only!
            const isBlocked =
              target.action === 'block' || (target.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive);
            const tickDmg = isBlocked
              ? Math.max(1, Math.round(vx.damagePerTick * COMBAT_TUNING.BLOCK_DAMAGE_MULT))
              : vx.damagePerTick;
            this.applyLethalSafeDamage(target, tickDmg);
            target.healDelayTimer = COMBAT_TUNING.DUMMY_HEAL_DELAY;
            target.isHealing = false;
            target.hitFlashCrimsonTimer = Math.max(target.hitFlashCrimsonTimer, 0.08);
            target.slowTimer = Math.max(target.slowTimer, COMBAT_TUNING.VOID_PULL_SLOW_DURATION);
            this.grantEnergy(attacker, isBlocked ? 1 : 2);
            this.addShake(0.12, Math.sign(dx), Math.sign(dy));
            this.spawnSparkBurst(target.x, target.y - 52, 5, '#c084fc', 210, 0, Math.PI * 2);
            this.spawnFloatingNumber(
              target.x + (this.rand() - 0.5) * 24,
              target.y - 80,
              isBlocked ? `BLOCK ${tickDmg}` : `${tickDmg}`,
              isBlocked ? '#fde68a' : '#d8b4fe',
              0.88,
              false
            );
            if (this.isLethalBattleMode() && !target.isDummy && target.hp <= 0) {
              const knockDir: 1 | -1 = target.x >= vx.x ? 1 : -1;
              this.winner = attacker.slot === 'player' ? 'player' : 'bot';
              this.koSlowMoTimer = COMBAT_TUNING.KO_SLOWMO_DURATION;
              this.slowMoTimer = 0;
              this.hitstopTimer = Math.max(this.hitstopTimer, 0.095);
              this.triggerImpactFlash('void_invert');
              this.addShake(1.0, knockDir, -0.4);
              this.soundQueue.push({ type: 'ko_boom' });
              target.action = 'hurt';
              target.actionTime = 0;
              target.vx = knockDir * 680;
              target.vy = -510;
              target.grounded = false;
              target.actionDuration = 1.4;
              target.hitstunTimer = 1.4;
              target.ragdollSpinVel = knockDir * 15;
              this.spawnShockwave(target.x, target.y - 54, 300, '#a855f7', 8, 0.36, 1, true);
              this.spawnFloatingNumber(target.x, target.y - 104, 'K.O.!', '#FF2A4B', 1.75, true);
            }
          }
        }
      }
    }

    // 3. Energy Beams (TDL Awakened Skill 2: Vira-Core Cataclysm colossal screen-shaking floor-scorching annihilation beam!)
    for (const bm of this.beams) {
      if (!bm.active) continue;
      bm.life -= dt;
      if (bm.life <= 0) {
        bm.active = false;
        continue;
      }

      const attacker = bm.owner === 'player' ? this.player : this.dummy;
      const target = bm.owner === 'player' ? this.dummy : this.player;
      bm.x = attacker.x + bm.facing * 48;
      bm.y = attacker.y - 56;

      if (bm.isViraCore) {
        this.addShake(0.34, -bm.facing, (this.rand() - 0.5) * 0.6);
        bm.scorchTimer -= dt;
        if (bm.scorchTimer <= 0) {
          bm.scorchTimer = 0.14;
          const progress = 1 - bm.life / bm.maxLife;
          const scorchX = clamp(
            bm.x + bm.facing * (120 + progress * 860),
            ARENA.LEFT_WALL + 36,
            ARENA.RIGHT_WALL - 36
          );
          this.spawnMoltenScar(
            clamp(scorchX - 90, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20),
            ARENA.FLOOR_Y + 3,
            clamp(scorchX + 90, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20),
            ARENA.FLOOR_Y + 3,
            8.5,
            'ground'
          );
          this.spawnStoneCrack('floor', scorchX, ARENA.FLOOR_Y, 1.15, true, bm.facing);
          this.spawnRockDebris(scorchX, ARENA.FLOOR_Y - 4, 4, bm.facing, 420, true);
        }
        if (this.rand() < 0.72) {
          const beamSpan = this.rand() * Math.min(bm.length, 920);
          const sx = clamp(bm.x + bm.facing * beamSpan, ARENA.LEFT_WALL + 10, ARENA.RIGHT_WALL - 10);
          this.spawnSpark(
            sx,
            bm.y + (this.rand() - 0.5) * bm.thickness * 0.75,
            bm.facing * (280 + this.rand() * 340),
            (this.rand() - 0.5) * 260,
            2.6,
            this.rand() < 0.5 ? '#ff1744' : '#ffe4e6',
            0.2,
            0.94,
            180,
            2.2
          );
        }
      }

      if (bm.isAdminBeam) {
        this.addShake(0.22, -bm.facing, (this.rand() - 0.5) * 0.4);
        if (this.rand() < 0.65) {
          const beamSpan = this.rand() * Math.min(bm.length, 920);
          const sx = clamp(bm.x + bm.facing * beamSpan, ARENA.LEFT_WALL + 10, ARENA.RIGHT_WALL - 10);
          this.spawnSpark(
            sx,
            bm.y + (this.rand() - 0.5) * bm.thickness * 0.7,
            bm.facing * (280 + this.rand() * 320),
            (this.rand() - 0.5) * 220,
            2.3,
            this.rand() < 0.5 ? '#00ff66' : '#ecfdf5',
            0.18,
            0.94,
            120,
            2.0
          );
        }
      }

      bm.tickTimer -= dt;
      if (bm.tickTimer <= 0) {
        bm.tickTimer = 0.11;
        const dx = (target.x - bm.x) * bm.facing;
        const dy = Math.abs(target.y - 52 - bm.y);
        if (dx >= -24 && dx <= bm.length && dy <= bm.thickness * 0.62 + 34) {
          this.applyHit(attacker, target, {
            damage: bm.isAdminBeam
              ? COMBAT_TUNING.ADMIN_RM_BEAM_TICK_DAMAGE
              : COMBAT_TUNING.TDL_CATACLYSM_TICK_DAMAGE,
            knockbackX: bm.facing * (bm.isAdminBeam ? 360 : 420),
            knockbackY: -120,
            energyGain: 0,
            hitstop: 0.018,
            isHeavy: true,
            isFinisher: bm.life <= 0.18,
            piercesBlock: false,
            impactX: target.x,
            impactY: target.y - 54,
            slashAngle: 0,
            accentColor: bm.color,
            hitSound: bm.isAdminBeam ? 'digital_impact' : 'hit_heavy',
            allowParry: false,
          });
        }
      }
    }

    // 4. The Admin Base Skill 2: Sequential Emerald Wireframe Ground Spikes (> spawn_spike)
    for (const sp of this.adminSpikes) {
      if (!sp.active) continue;
      if (sp.delay > 0) {
        sp.delay -= dt;
        continue;
      }
      if (!sp.erupted) {
        sp.erupted = true;
        this.soundQueue.push({ type: 'spike_erupt' });
        this.spawnShockwave(sp.x, ARENA.FLOOR_Y - 4, 88, '#00ff66', 3.8, 0.2, 0.34, false);
        this.spawnSparkBurst(sp.x, ARENA.FLOOR_Y - 12, 7, '#00ff66', 360, -Math.PI * 0.5, 0.9);
      }
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        continue;
      }
      const prog = 1 - sp.life / sp.maxLife;
      if (!sp.hitApplied && prog >= 0.08 && prog <= 0.58) {
        const attacker = sp.owner === 'player' ? this.player : this.dummy;
        const target = sp.owner === 'player' ? this.dummy : this.player;
        if (
          Math.abs(target.x - sp.x) <= sp.width * 0.92 &&
          target.y >= ARENA.FLOOR_Y - sp.maxHeight - 24
        ) {
          sp.hitApplied = true;
          // Cap total energy gained across all 3 spikes to ENERGY_SKILL2_HIT (+8%)
          const remainingEnergy = Math.max(0, COMBAT_TUNING.ENERGY_SKILL2_HIT - attacker.adminSpikeEnergyAwarded);
          const gain = Math.min(remainingEnergy, 3);
          attacker.adminSpikeEnergyAwarded += gain;
          this.applyHit(attacker, target, {
            damage: sp.damage,
            knockbackX: attacker.facing * 120,
            knockbackY: -540,
            energyGain: gain,
            hitstop: 0.036,
            isHeavy: true,
            isFinisher: false,
            piercesBlock: false,
            impactX: target.x,
            impactY: target.y - 44,
            slashAngle: -Math.PI * 0.5,
            accentColor: '#00ff66',
            hitSound: 'digital_impact',
            allowParry: false,
          });
        }
      }
    }

    // 5. The Admin Tiered Skill Constructs (gravity_box, cursor_slingshot, popup_crush, zero_day_blitz, cmd_meteor, kernel_panic)
    this.updateAdminConstructs(dt);

    // 6. The American Signature & Awakened Constructs (Star-Spangled Shield, Eagle Airstrike Jets & Plumes, Nuclear Freedom Missile & Cloud)
    this.updateAmericanConstructs(dt);
  }

  private spawnAmericanFirework(x: number, targetY: number, color: string, secondaryColor: string): void {
    for (let i = 0; i < this.americanFireworks.length; i++) {
      const fw = this.americanFireworks[i];
      if (!fw.active) {
        fw.active = true;
        fw.x = x;
        fw.y = ARENA.FLOOR_Y - 12;
        fw.targetY = targetY;
        fw.vy = -680 - this.rand() * 200;
        fw.burst = false;
        fw.burstTime = 0;
        fw.color = color;
        fw.secondaryColor = secondaryColor;
        fw.life = 3.5;
        fw.maxLife = 3.5;
        fw.seed = Math.floor(this.rand() * 10000);
        return;
      }
    }
  }

  private spawnAmericanCasing(x: number, y: number, facing: 1 | -1): void {
    for (let i = 0; i < this.americanCasings.length; i++) {
      const cs = this.americanCasings[i];
      if (!cs.active) {
        cs.active = true;
        cs.x = x;
        cs.y = y;
        cs.vx = -facing * (120 + this.rand() * 150) + (this.rand() - 0.5) * 65;
        cs.vy = -190 - this.rand() * 160;
        cs.angle = this.rand() * Math.PI * 2;
        cs.vAngle = (this.rand() > 0.5 ? 1 : -1) * (14 + this.rand() * 18);
        cs.life = COMBAT_TUNING.AMERICAN_CASING_DURATION;
        cs.maxLife = COMBAT_TUNING.AMERICAN_CASING_DURATION;
        cs.bounces = 0;
        return;
      }
    }
  }

  private spawnAmericanSuplexCrater(x: number): void {
    for (let i = 0; i < this.americanSuplexCraters.length; i++) {
      const cr = this.americanSuplexCraters[i];
      if (!cr.active) {
        cr.active = true;
        cr.x = x;
        cr.y = ARENA.FLOOR_Y;
        cr.life = COMBAT_TUNING.AMERICAN_SUPLEX_CRATER_DURATION;
        cr.maxLife = COMBAT_TUNING.AMERICAN_SUPLEX_CRATER_DURATION;
        cr.seed = Math.floor(this.rand() * 10000);
        return;
      }
    }
  }

  private spawnAmericanShield(caster: FighterState): void {
    for (let i = 0; i < this.americanShields.length; i++) {
      const sh = this.americanShields[i];
      if (!sh.active) {
        sh.active = true;
        sh.owner = caster.slot;
        sh.startX = caster.x + caster.facing * 32;
        sh.startY = caster.y - 56;
        sh.x = sh.startX;
        sh.y = sh.startY;
        sh.facing = caster.facing;
        sh.vx = caster.facing * 920;
        sh.vy = 0;
        sh.spinAngle = 0;
        sh.phase = 'outbound';
        sh.hitOutbound = false;
        sh.hitReturn = false;
        sh.deflectedCount = 0;
        sh.life = COMBAT_TUNING.AMERICAN_SHIELD_DURATION;
        sh.maxLife = COMBAT_TUNING.AMERICAN_SHIELD_DURATION;
        sh.trail.length = 0;
        this.soundQueue.push({ type: 'shield_throw' });
        this.spawnShockwave(sh.x, sh.y, 92, '#2563eb', 4, 0.2, 1, false);
        this.spawnSparkBurst(sh.x, sh.y, 8, '#ffffff', 320, caster.facing === 1 ? 0 : Math.PI, 0.9);
        return;
      }
    }
  }

  private spawnAmericanAirstrike(caster: FighterState, opp: FighterState): void {
    this.soundQueue.push({ type: 'jet_flyby' });
    this.addShake(0.42, caster.facing, -0.5);
    const dir = caster.facing;
    const anchorX = clamp(
      Math.abs(opp.x - caster.x) < 760 ? opp.x : caster.x + dir * 320,
      ARENA.LEFT_WALL + 220,
      ARENA.RIGHT_WALL - 220
    );
    // Summon 3 roaring fighter jets flying in staggered formation across upper sky!
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < this.americanJets.length; i++) {
        const jt = this.americanJets[i];
        if (!jt.active) {
          jt.active = true;
          jt.owner = caster.slot;
          jt.facing = dir;
          jt.x = dir === 1 ? ARENA.LEFT_WALL - 260 - j * 140 : ARENA.RIGHT_WALL + 260 + j * 140;
          jt.y = 104 + j * 34;
          jt.vx = dir * (980 + j * 45);
          jt.delay = j * 0.65;
          jt.lane = j;
          jt.life = 4.4;
          jt.maxLife = 4.4;
          break;
        }
      }
    }
    // Schedule 10 rolling carpet bombs spaced across the target zone over ~2.6s -> 4.0s fiery mushroom plumes!
    for (let b = 0; b < COMBAT_TUNING.AMERICAN_AIRSTRIKE_BOMB_COUNT; b++) {
      const dropX = clamp(
        anchorX + dir * ((b - 4.5) * 62),
        ARENA.LEFT_WALL + 64,
        ARENA.RIGHT_WALL - 64
      );
      this.spawnAmericanBomb(caster.slot, dropX, 112 + (b % 3) * 30, 0.14 + b * 0.24);
    }
  }

  private spawnAmericanBomb(owner: FighterSlot, x: number, y: number, delay = 0): void {
    for (let i = 0; i < this.americanBombPlumes.length; i++) {
      const bp = this.americanBombPlumes[i];
      if (!bp.active) {
        bp.active = true;
        bp.owner = owner;
        bp.x = clamp(x, ARENA.LEFT_WALL + 52, ARENA.RIGHT_WALL - 52);
        bp.y = y;
        bp.vy = 520;
        bp.delay = delay;
        bp.detonated = false;
        bp.hitApplied = false;
        bp.life = COMBAT_TUNING.AMERICAN_AIRSTRIKE_PLUME_DURATION;
        bp.maxLife = COMBAT_TUNING.AMERICAN_AIRSTRIKE_PLUME_DURATION;
        bp.seed = Math.floor(this.rand() * 10000);
        return;
      }
    }
  }

  private spawnAmericanNuke(caster: FighterState, opp: FighterState): void {
    this.soundQueue.push({ type: 'missile_whistle' });
    this.addShake(0.38, 0, 1);
    const targetX = clamp(
      Math.abs(opp.x - caster.x) < 780 ? opp.x : caster.x + caster.facing * 360,
      ARENA.LEFT_WALL + 140,
      ARENA.RIGHT_WALL - 140
    );
    for (let i = 0; i < this.americanNukes.length; i++) {
      const nk = this.americanNukes[i];
      if (!nk.active) {
        nk.active = true;
        nk.owner = caster.slot;
        nk.targetX = targetX;
        nk.missileX = targetX - caster.facing * 90;
        nk.missileY = -110;
        nk.missileVy = 1120;
        nk.delay = 0;
        nk.detonated = false;
        nk.hitApplied = false;
        nk.life = COMBAT_TUNING.AMERICAN_NUKE_CLOUD_DURATION;
        nk.maxLife = COMBAT_TUNING.AMERICAN_NUKE_CLOUD_DURATION;
        nk.shockwaveRadius = 0;
        return;
      }
    }
  }

  private updateAmericanConstructs(dt: number): void {
    // 6a. > STAR-SPANGLED SHIELD (650px outbound, actively deflects enemy projectiles, curves smoothly back into catching hand!)
    for (let i = 0; i < this.americanShields.length; i++) {
      const sh = this.americanShields[i];
      if (!sh.active) continue;
      const owner = sh.owner === 'player' ? this.player : this.dummy;
      const target = sh.owner === 'player' ? this.dummy : this.player;

      sh.life -= dt;
      sh.spinAngle += dt * 26 * sh.facing;

      // Record ribbon trail (up to 16 points)
      sh.trail.push({ x: sh.x, y: sh.y });
      if (sh.trail.length > 16) sh.trail.shift();

      // Actively deflect enemy projectiles along flight path!
      for (let pIdx = 0; pIdx < this.projectiles.length; pIdx++) {
        const pr = this.projectiles[pIdx];
        if (!pr.active || pr.owner === sh.owner) continue;
        if (Math.hypot(pr.x - sh.x, pr.y - sh.y) <= 64) {
          pr.owner = sh.owner;
          pr.facing = (-pr.facing) as 1 | -1;
          pr.vx = -pr.vx * 1.15;
          pr.vy = -Math.abs(pr.vy) * 0.5 - 80;
          pr.color = '#2563eb';
          pr.coreColor = '#ffffff';
          sh.deflectedCount += 1;
          this.soundQueue.push({ type: 'shield_clang' });
          this.spawnShockwave(sh.x, sh.y, 88, '#ffffff', 4, 0.18, 1, false);
          this.spawnSparkBurst(sh.x, sh.y, 12, '#fef08a', 420, 0, Math.PI * 2);
          this.addShake(0.32, sh.facing, 0);
        }
      }

      if (sh.phase === 'outbound') {
        sh.x += sh.vx * dt;
        const distOut = Math.abs(sh.x - sh.startX);

        // Strike opponent cleanly with metallic sparks & brief stun
        if (
          !sh.hitOutbound &&
          Math.abs(target.x - sh.x) <= 48 &&
          Math.abs(target.y - 54 - sh.y) <= 68
        ) {
          sh.hitOutbound = true;
          this.applyHit(owner, target, {
            damage: COMBAT_TUNING.AMERICAN_SHIELD_DAMAGE,
            knockbackX: sh.facing * 360,
            knockbackY: -220,
            energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT,
            hitstop: 0.042,
            isHeavy: true,
            isFinisher: false,
            piercesBlock: false,
            impactX: sh.x,
            impactY: sh.y,
            slashAngle: 0,
            accentColor: '#dc2626',
            hitSound: 'shield_clang',
          });
          this.spawnShockwave(sh.x, sh.y, 120, '#ffffff', 4.8, 0.22, 1, true);
          this.spawnSparkBurst(sh.x, sh.y, 14, '#fef08a', 460, 0, Math.PI * 2);
          // Arc gracefully upward and curve back toward catching hand!
          sh.phase = 'arc_return';
          sh.vy = -340;
          sh.vx = -sh.facing * 520;
        } else if (
          distOut >= COMBAT_TUNING.AMERICAN_SHIELD_RANGE ||
          sh.x <= ARENA.LEFT_WALL + 22 ||
          sh.x >= ARENA.RIGHT_WALL - 22
        ) {
          sh.phase = 'arc_return';
          sh.vy = -300;
          sh.vx = -sh.facing * 480;
          this.soundQueue.push({ type: 'shield_clang' });
          this.spawnSparkBurst(sh.x, sh.y, 8, '#ffffff', 300, 0, Math.PI * 2);
        }
      } else {
        // Returning high curved arc straight back into The American's outstretched catching hand!
        const elapsedRet = Math.max(0, sh.maxLife - sh.life);
        const handX = owner.x + owner.facing * 26;
        const handY = owner.y - 58;
        const dx = handX - sh.x;
        const dy = handY - sh.y;
        const dist = Math.hypot(dx, dy);
        const speed = 840 + elapsedRet * 220;
        if (dist > 1) {
          const desiredVx = (dx / dist) * speed;
          const desiredVy = (dy / dist) * speed - Math.max(0, 1 - elapsedRet * 0.9) * 210;
          sh.vx += (desiredVx - sh.vx) * Math.min(1, dt * 8.5);
          sh.vy += (desiredVy - sh.vy) * Math.min(1, dt * 8.5);
        }
        sh.x += sh.vx * dt;
        sh.y = Math.min(ARENA.FLOOR_Y - 18, sh.y + sh.vy * dt);

        if (
          !sh.hitReturn &&
          !sh.hitOutbound &&
          Math.abs(target.x - sh.x) <= 44 &&
          Math.abs(target.y - 54 - sh.y) <= 64
        ) {
          sh.hitReturn = true;
          this.applyHit(owner, target, {
            damage: COMBAT_TUNING.AMERICAN_SHIELD_RETURN_DAMAGE,
            knockbackX: -sh.facing * 260,
            knockbackY: -180,
            energyGain: 3,
            hitstop: 0.03,
            isHeavy: false,
            isFinisher: false,
            piercesBlock: false,
            impactX: sh.x,
            impactY: sh.y,
            slashAngle: 0,
            accentColor: '#2563eb',
            hitSound: 'shield_clang',
          });
        }

        if (dist <= 48 || sh.life <= 0) {
          sh.active = false;
          sh.trail.length = 0;
          owner.americanShieldOut = false;
          this.soundQueue.push({ type: 'shield_clang' });
          this.spawnShockwave(handX, handY, 64, '#ffffff', 3.2, 0.16, 1, false);
          this.spawnSparkBurst(handX, handY, 6, '#93c5fd', 220, 0, Math.PI * 2);
        }
      }
    }

    // 6b. > EAGLE AIRSTRIKE Jets roaring across upper sky!
    for (let i = 0; i < this.americanJets.length; i++) {
      const jt = this.americanJets[i];
      if (!jt.active) continue;
      if (jt.delay > 0) {
        jt.delay -= dt;
        if (jt.delay <= 0) {
          this.soundQueue.push({ type: 'jet_flyby' });
        }
        continue;
      }
      jt.life -= dt;
      jt.x += jt.vx * dt;
      if (jt.life <= 0 || jt.x < -420 || jt.x > ARENA.WIDTH + 420) {
        jt.active = false;
      }
    }

    // 6c. > EAGLE AIRSTRIKE Falling Bombs & 4.0s Multi-Layered Fiery Mushroom Plumes
    for (let i = 0; i < this.americanBombPlumes.length; i++) {
      const bp = this.americanBombPlumes[i];
      if (!bp.active) continue;
      if (bp.delay > 0) {
        bp.delay -= dt;
        continue;
      }
      const attacker = bp.owner === 'player' ? this.player : this.dummy;
      const target = bp.owner === 'player' ? this.dummy : this.player;

      if (!bp.detonated) {
        bp.vy += 1280 * dt;
        bp.y += bp.vy * dt;
        if (bp.y >= ARENA.FLOOR_Y) {
          bp.y = ARENA.FLOOR_Y;
          bp.detonated = true;
          bp.life = COMBAT_TUNING.AMERICAN_AIRSTRIKE_PLUME_DURATION;
          bp.maxLife = COMBAT_TUNING.AMERICAN_AIRSTRIKE_PLUME_DURATION;
          this.soundQueue.push({ type: 'carpet_bomb' });
          this.addShake(0.46, 0, 1);
          this.spawnStoneCrack('floor', bp.x, ARENA.FLOOR_Y, 1.1, true, attacker.facing);
          this.spawnRockDebris(bp.x, ARENA.FLOOR_Y - 4, 5, attacker.facing, 420, true);
          this.spawnShockwave(bp.x, ARENA.FLOOR_Y - 6, 175, '#f97316', 5.8, 0.3, 0.36, true);
          this.spawnSparkBurst(bp.x, ARENA.FLOOR_Y - 12, 8, '#fbbf24', 440, -Math.PI * 0.5, Math.PI * 0.75);

          if (
            !bp.hitApplied &&
            Math.abs(target.x - bp.x) <= 128 &&
            target.y >= ARENA.FLOOR_Y - 260
          ) {
            bp.hitApplied = true;
            this.applyHit(attacker, target, {
              damage: COMBAT_TUNING.AMERICAN_AIRSTRIKE_BOMB_DAMAGE,
              knockbackX: attacker.facing * 140,
              knockbackY: -520, // Juggles enemies upward through carpet bombing!
              energyGain: 0,
              hitstop: 0.025,
              isHeavy: true,
              isFinisher: false,
              piercesBlock: false,
              impactX: target.x,
              impactY: target.y - 46,
              slashAngle: -Math.PI * 0.5,
              accentColor: '#f97316',
              hitSound: 'carpet_bomb',
              allowParry: false,
            });
          }
        }
      } else {
        bp.life -= dt;
        if (bp.life > 1.0 && this.rand() < dt * 4.5) {
          this.spawnSpark(
            bp.x + (this.rand() - 0.5) * 68,
            ARENA.FLOOR_Y - 14 - this.rand() * 140,
            (this.rand() - 0.5) * 90,
            -90 - this.rand() * 150,
            2.4,
            this.rand() < 0.5 ? '#f97316' : '#fef08a',
            0.35,
            0.94,
            180,
            1.4
          );
        }
        if (bp.life <= 0) {
          bp.active = false;
        }
      }
    }

    // 6d. > NUCLEAR FREEDOM Ballistic Missile -> Colossal 4.0s Multi-Frame Atomic Mushroom Cloud!
    for (let i = 0; i < this.americanNukes.length; i++) {
      const nk = this.americanNukes[i];
      if (!nk.active) continue;
      if (nk.delay > 0) {
        nk.delay -= dt;
        continue;
      }
      const attacker = nk.owner === 'player' ? this.player : this.dummy;
      const target = nk.owner === 'player' ? this.dummy : this.player;

      if (!nk.detonated) {
        nk.missileVy += 1400 * dt;
        nk.missileX += (nk.targetX - nk.missileX) * Math.min(1, dt * 6);
        nk.missileY += nk.missileVy * dt;
        if (this.rand() < dt * 28) {
          this.spawnSpark(
            nk.missileX + (this.rand() - 0.5) * 14,
            nk.missileY - 44,
            (this.rand() - 0.5) * 70,
            -260 - this.rand() * 120,
            3.2,
            this.rand() < 0.5 ? '#f97316' : '#fef08a',
            0.28,
            0.92,
            -60,
            2.2
          );
        }
        if (nk.missileY >= ARENA.FLOOR_Y) {
          nk.missileX = nk.targetX;
          nk.missileY = ARENA.FLOOR_Y;
          nk.detonated = true;
          nk.life = COMBAT_TUNING.AMERICAN_NUKE_CLOUD_DURATION;
          nk.maxLife = COMBAT_TUNING.AMERICAN_NUKE_CLOUD_DURATION;
          nk.shockwaveRadius = 40;

          this.triggerImpactFlash('freedom_invert', 4);
          this.triggerSlowMo(0.32, true);
          this.soundQueue.push({ type: 'nuke_boom' });
          this.soundQueue.push({ type: 'stone_slam' });
          this.addShake(1.0, 0, 1);

          this.spawnStoneCrack('floor', nk.targetX, ARENA.FLOOR_Y, 2.2, true, attacker.facing);
          this.spawnRockDebris(nk.targetX, ARENA.FLOOR_Y - 6, 18, attacker.facing, 620, true);
          this.spawnShockwave(nk.targetX, ARENA.FLOOR_Y - 12, 540, '#fef08a', 11, 0.52, 0.45, true);
          this.spawnShockwave(nk.targetX, ARENA.FLOOR_Y - 12, 420, '#f97316', 8.5, 0.44, 0.55, true);
          this.spawnShockwave(nk.targetX, ARENA.FLOOR_Y - 12, 320, '#dc2626', 6.5, 0.36, 0.72, false);
          this.spawnSparkBurst(nk.targetX, ARENA.FLOOR_Y - 16, 20, '#fef08a', 640, -Math.PI * 0.5, Math.PI * 0.9);

          if (!nk.hitApplied && Math.abs(target.x - nk.targetX) <= 340) {
            nk.hitApplied = true;
            const knockDir: 1 | -1 = target.x >= nk.targetX ? 1 : -1;
            this.applyHit(attacker, target, {
              damage: COMBAT_TUNING.AMERICAN_NUKE_DAMAGE,
              knockbackX: knockDir * 1180, // Massive wall-splat knockback!
              knockbackY: -590,
              energyGain: 0,
              hitstop: 0.085,
              isHeavy: true,
              isFinisher: true,
              piercesBlock: false,
              impactX: target.x,
              impactY: target.y - 54,
              slashAngle: -Math.PI * 0.5,
              accentColor: '#fef08a',
              hitSound: 'nuke_boom',
              allowParry: false,
            });
          }
        }
      } else {
        nk.life -= dt;
        const elapsed = nk.maxLife - nk.life;
        nk.shockwaveRadius = Math.min(620, elapsed * 460);
        if (nk.life > 0.6 && this.rand() < dt * 8) {
          this.spawnSpark(
            nk.targetX + (this.rand() - 0.5) * 190,
            ARENA.FLOOR_Y - 24 - this.rand() * 240,
            (this.rand() - 0.5) * 110,
            -80 - this.rand() * 140,
            2.8,
            this.rand() < 0.5 ? '#fef08a' : '#f97316',
            0.35,
            0.94,
            80,
            1.6
          );
        }
        if (nk.life <= 0) {
          nk.active = false;
        }
      }
    }
  }

  private triggerAdminTaskTerminateImpact(f: FighterState, opp: FighterState): void {
    f.adminHammerImpactDone = true;
    f.hitApplied = true;
    f.vx = 0;
    f.vy = 0;
    f.squashX = 1.38;
    f.squashY = 0.68;

    const impactX = clamp(f.x + f.facing * 42, ARENA.LEFT_WALL + 40, ARENA.RIGHT_WALL - 40);
    this.triggerImpactFlash('emerald_black', 3);
    this.soundQueue.push({ type: 'execute_slam' });
    this.soundQueue.push({ type: 'stone_slam' });
    this.addShake(0.95, 0, 1);

    this.spawnStoneCrack('floor', impactX, ARENA.FLOOR_Y, 1.85, false, f.facing);
    this.spawnRockDebris(impactX, ARENA.FLOOR_Y - 4, 16, f.facing, 560, false);
    this.spawnShockwave(impactX, ARENA.FLOOR_Y - 6, 310, '#00ff66', 8, 0.36, 0.34, true);
    this.spawnShockwave(impactX, ARENA.FLOOR_Y - 90, 200, '#a7f3d0', 5.5, 0.28, 1, true);
    this.spawnSparkBurst(impactX, ARENA.FLOOR_Y - 10, 18, '#00ff66', 540, -Math.PI * 0.5, Math.PI * 0.85);
    this.spawnAdminTag(impactX, ARENA.FLOOR_Y - 56, 'end_task_hammer', '[END TASK]', '#00ff66', 132, 42, f.facing, 0.5);

    if (Math.abs(opp.x - impactX) <= 178 && opp.y >= ARENA.FLOOR_Y - 190) {
      this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
      const knockDir: 1 | -1 = opp.x >= impactX ? 1 : -1;
      this.applyHit(f, opp, {
        damage: COMBAT_TUNING.ADMIN_TASK_TERMINATE_DAMAGE,
        knockbackX: knockDir * 640,
        knockbackY: -540,
        energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT,
        hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
        isHeavy: true,
        isFinisher: true,
        piercesBlock: false,
        impactX: opp.x,
        impactY: opp.y - 54,
        slashAngle: -Math.PI * 0.5,
        accentColor: '#00ff66',
        hitSound: 'hit_heavy',
      });
    }
  }

  private updateAdminConstructs(dt: number): void {
    // 5a. > gravity_box (Base T0 S1): tossed wireframe cube -> 2.2s zero-G field on floor lifting foes 80px for 0.6s!
    for (const gz of this.adminGravityZones) {
      if (!gz.active) continue;
      const attacker = gz.owner === 'player' ? this.player : this.dummy;
      const target = gz.owner === 'player' ? this.dummy : this.player;
      if (gz.phase === 'cube') {
        gz.vy += 1280 * dt;
        gz.x = clamp(gz.x + gz.vx * dt, ARENA.LEFT_WALL + 48, ARENA.RIGHT_WALL - 48);
        gz.y += gz.vy * dt;
        if (gz.y >= ARENA.FLOOR_Y) {
          gz.y = ARENA.FLOOR_Y;
          gz.vx = 0;
          gz.vy = 0;
          gz.phase = 'field';
          gz.maxLife = COMBAT_TUNING.ADMIN_GRAVITY_FIELD_DURATION;
          gz.life = gz.maxLife;
          this.soundQueue.push({ type: 'gravity_hum' });
          this.spawnShockwave(gz.x, ARENA.FLOOR_Y - 4, gz.radius * 1.15, '#00ff66', 4.5, 0.24, 0.34, false);
        }
        continue;
      }

      gz.life -= dt;
      gz.floatCooldown = Math.max(0, gz.floatCooldown - dt);
      if (gz.life <= 0) {
        gz.active = false;
        continue;
      }

      if (
        gz.floatCooldown <= 0 &&
        Math.abs(target.x - gz.x) <= gz.radius &&
        target.y >= ARENA.FLOOR_Y - 130 &&
        target.invulnTimer <= 0
      ) {
        gz.floatCooldown = 1.05;
        target.adminFloatTimer = COMBAT_TUNING.ADMIN_GRAVITY_FLOAT_DURATION;
        target.grounded = false;
        target.vy = -260;
        const gain = gz.energyAwarded ? 0 : COMBAT_TUNING.ENERGY_SKILL1_HIT;
        gz.energyAwarded = true;
        this.soundQueue.push({ type: 'gravity_hum' });
        this.spawnShockwave(target.x, ARENA.FLOOR_Y - 6, 98, '#00ff66', 4, 0.24, 0.34, false);
        this.applyHit(attacker, target, {
          damage: COMBAT_TUNING.ADMIN_GRAVITY_DAMAGE,
          knockbackX: 0,
          knockbackY: -220,
          energyGain: gain,
          hitstop: 0.024,
          isHeavy: false,
          isFinisher: false,
          piercesBlock: false,
          impactX: target.x,
          impactY: target.y - 54,
          slashAngle: -Math.PI * 0.5,
          accentColor: '#00ff66',
          hitSound: 'digital_impact',
          allowParry: false,
        });
      }
    }

    // 5b. > cursor_slingshot (Base T1 S1): mouse-cursor tether extends -> reels Admin straight into flying knee!
    for (const ct of this.adminCursorTethers) {
      if (!ct.active) continue;
      const attacker = ct.owner === 'player' ? this.player : this.dummy;
      const target = ct.owner === 'player' ? this.dummy : this.player;
      ct.life -= dt;
      if (ct.life <= 0) {
        ct.active = false;
        continue;
      }

      ct.startX = attacker.x + attacker.facing * 24;
      ct.startY = attacker.y - 58;

      if (ct.state === 'extend') {
        ct.tipX += ct.vx * dt;
        const travel = Math.abs(ct.tipX - ct.startX);
        if (
          !ct.hitApplied &&
          Math.abs(ct.tipX - target.x) <= 44 &&
          Math.abs(ct.tipY - (target.y - 52)) <= 66 &&
          target.invulnTimer <= 0
        ) {
          ct.hitApplied = true;
          ct.state = 'reel';
          ct.life = Math.max(ct.life, 0.24);
          ct.tipX = target.x;
          ct.tipY = target.y - 54;
          this.soundQueue.push({ type: 'cursor_zip' });
          this.spawnShockwave(target.x, target.y - 54, 88, '#00ff66', 4, 0.18, 1, false);
        } else if (
          travel >= COMBAT_TUNING.ADMIN_SLINGSHOT_RANGE ||
          ct.tipX <= ARENA.LEFT_WALL ||
          ct.tipX >= ARENA.RIGHT_WALL
        ) {
          ct.state = 'miss';
          ct.life = Math.min(ct.life, 0.08);
        }
      } else if (ct.state === 'reel') {
        ct.tipX = target.x;
        ct.tipY = target.y - 54;
        const dx = target.x - attacker.x;
        const stepX = Math.sign(dx) * Math.min(Math.abs(dx), 2100 * dt);
        attacker.x = clamp(attacker.x + stepX, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20);
        attacker.facing = dx >= 0 ? 1 : -1;
        if (!ct.kneeApplied && Math.abs(target.x - attacker.x) <= 68) {
          ct.kneeApplied = true;
          ct.active = false;
          this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
          this.spawnShockwave(target.x, target.y - 56, 175, '#00ff66', 6, 0.26, 1, true);
          this.spawnSparkBurst(target.x, target.y - 56, 14, '#00ff66', 440, 0, Math.PI * 2);
          this.applyHit(attacker, target, {
            damage: COMBAT_TUNING.ADMIN_SLINGSHOT_KNEE_DAMAGE,
            knockbackX: attacker.facing * 580,
            knockbackY: -310,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
            hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: false,
            impactX: target.x,
            impactY: target.y - 56,
            slashAngle: attacker.facing === 1 ? -0.35 : Math.PI + 0.35,
            accentColor: '#00ff66',
            hitSound: 'hit_heavy',
          });
        }
      }
    }

    // 5c. > popup_crush (Base T1 S2): twin [FATAL ERROR] windows open around opponent -> clamp shut & shatter!
    for (const pc of this.adminPopupCrushes) {
      if (!pc.active) continue;
      const attacker = pc.owner === 'player' ? this.player : this.dummy;
      const target = pc.owner === 'player' ? this.dummy : this.player;
      pc.life -= dt;
      if (pc.life <= 0) {
        pc.active = false;
        continue;
      }
      const prog = 1 - pc.life / pc.maxLife;
      if (prog < 0.38) {
        pc.phase = 'open';
        pc.gap = pc.maxGap;
      } else if (prog < 0.62) {
        pc.phase = 'slam';
        const slamT = (prog - 0.38) / 0.24;
        pc.gap = pc.maxGap * (1 - slamT * slamT);
      } else {
        pc.phase = 'shatter';
        pc.gap = 0;
        if (!pc.hitApplied) {
          pc.hitApplied = true;
          this.soundQueue.push({ type: 'popup_crush' });
          this.soundQueue.push({ type: 'glass_shatter' });
          this.addShake(0.76, 0, 0);
          this.spawnShockwave(pc.centerX, pc.centerY, 195, '#00ff66', 6, 0.26, 1, true);
          this.spawnSparkBurst(pc.centerX, pc.centerY, 16, '#00ff66', 480, 0, Math.PI * 2);
          this.spawnSparkBurst(pc.centerX, pc.centerY, 10, '#ff2a4b', 420, 0, Math.PI * 2);
          if (Math.abs(target.x - pc.centerX) <= 135 && Math.abs(target.y - 54 - pc.centerY) <= 115) {
            this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
            const knockDir: 1 | -1 = target.x >= attacker.x ? 1 : -1;
            this.applyHit(attacker, target, {
              damage: COMBAT_TUNING.ADMIN_POPUP_CRUSH_DAMAGE,
              knockbackX: knockDir * 480,
              knockbackY: -340,
              energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT,
              hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
              isHeavy: true,
              isFinisher: true,
              piercesBlock: false,
              impactX: pc.centerX,
              impactY: pc.centerY,
              slashAngle: 0,
              accentColor: '#00ff66',
              hitSound: 'hit_heavy',
            });
          }
        }
      }
    }

    // 5d. > zero_day_blitz (Base T2 S1): glowing 3-vertex laser triangle detonates simultaneously!
    for (const tri of this.adminLaserTriangles) {
      if (!tri.active) continue;
      const attacker = tri.owner === 'player' ? this.player : this.dummy;
      const target = tri.owner === 'player' ? this.dummy : this.player;
      tri.life -= dt;
      if (tri.life <= 0) {
        tri.active = false;
        continue;
      }
      if (!tri.detonated && tri.visibleEdges >= 3 && tri.life <= 0.22) {
        tri.detonated = true;
        const cx = (tri.p0x + tri.p1x + tri.p2x) / 3;
        const cy = (tri.p0y + tri.p1y + tri.p2y) / 3;
        this.triggerImpactFlash('emerald_black', 3);
        this.soundQueue.push({ type: 'execute_slam' });
        this.soundQueue.push({ type: 'glass_shatter' });
        this.addShake(0.88, attacker.facing, 0);
        this.spawnShockwave(cx, cy, 260, '#00ff66', 7, 0.3, 1, true);
        this.spawnSparkBurst(cx, cy, 18, '#00ff66', 520, 0, Math.PI * 2);
        if (Math.abs(target.x - cx) <= 185 && target.y >= ARENA.FLOOR_Y - 220) {
          this.triggerSlowMo(COMBAT_TUNING.SLOWMO_SKILL, true);
          const knockDir: 1 | -1 = target.x >= cx ? 1 : -1;
          this.applyHit(attacker, target, {
            damage: tri.damage,
            knockbackX: knockDir * 560,
            knockbackY: -380,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
            hitstop: COMBAT_TUNING.HITSTOP_HEAVY,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: false,
            impactX: target.x,
            impactY: target.y - 54,
            slashAngle: -0.45,
            accentColor: '#00ff66',
            hitSound: 'hit_heavy',
          });
        }
      }
    }

    // 5e. > cmd_meteor (Awakened T1 S1): 5 overhead Terminal portals raining vertical emerald laser-code pillars!
    for (const tp of this.adminTerminalPortals) {
      if (!tp.active) continue;
      if (tp.delay > 0) {
        tp.delay -= dt;
        continue;
      }
      const attacker = tp.owner === 'player' ? this.player : this.dummy;
      const target = tp.owner === 'player' ? this.dummy : this.player;
      if (!tp.fired) {
        tp.fired = true;
        tp.beamLife = 0.28;
        this.soundQueue.push({ type: 'spike_erupt' });
        this.spawnShockwave(tp.x, ARENA.FLOOR_Y - 4, 86, '#00ff66', 4, 0.2, 0.34, false);
        this.spawnSparkBurst(tp.x, ARENA.FLOOR_Y - 6, 6, '#00ff66', 340, -Math.PI * 0.5, 0.9);
      }
      tp.life -= dt;
      tp.beamLife = Math.max(0, tp.beamLife - dt);
      if (tp.life <= 0) {
        tp.active = false;
        continue;
      }
      if (!tp.hitApplied && tp.beamLife > 0.08) {
        if (Math.abs(target.x - tp.x) <= 48 && target.y >= tp.y) {
          tp.hitApplied = true;
          this.applyHit(attacker, target, {
            damage: tp.damage,
            knockbackX: attacker.facing * 120,
            knockbackY: -180,
            energyGain: 0,
            hitstop: 0.02,
            isHeavy: false,
            isFinisher: false,
            piercesBlock: false,
            impactX: target.x,
            impactY: target.y - 54,
            slashAngle: Math.PI * 0.5,
            accentColor: '#00ff66',
            hitSound: 'digital_impact',
            allowParry: false,
          });
        }
      }
    }

    // 5f. > kernel_panic (Awakened T2 S2): 0.35s green/black system error screen -> colossal skyward emerald data-beam!
    if (this.adminKernelPanic.active) {
      const kp = this.adminKernelPanic;
      const attacker = kp.attackerSlot === 'player' ? this.player : this.dummy;
      const target = kp.victimSlot === 'player' ? this.player : this.dummy;
      kp.timer += dt;
      kp.errorFlashTimer = Math.max(0, kp.errorFlashTimer - dt);

      if (!kp.beamFired && kp.timer >= COMBAT_TUNING.ADMIN_KERNEL_PANIC_ERROR_FLASH) {
        kp.beamFired = true;
        kp.errorFlashDone = true;
        kp.beamLife = 0.72;
        kp.tickTimer = 0;
        this.triggerImpactFlash('emerald_black', 3);
        this.soundQueue.push({ type: 'rm_beam_fire' });
        this.soundQueue.push({ type: 'execute_slam' });
        this.addShake(0.95, 0, -1);
        this.spawnStoneCrack('floor', kp.x, ARENA.FLOOR_Y, 1.9, false, attacker.facing);
        this.spawnShockwave(kp.x, ARENA.FLOOR_Y - 6, 340, '#00ff66', 9, 0.38, 0.34, true);
        this.spawnSparkBurst(kp.x, ARENA.FLOOR_Y - 12, 18, '#00ff66', 560, -Math.PI * 0.5, 0.7);
      }

      if (kp.beamFired) {
        kp.beamLife = Math.max(0, kp.beamLife - dt);
        kp.tickTimer -= dt;
        if (kp.tickTimer <= 0 && kp.beamLife > 0.04) {
          kp.tickTimer = 0.16;
          if (Math.abs(target.x - kp.x) <= 136) {
            const isFinalTick = kp.beamLife <= 0.22;
            this.applyHit(attacker, target, {
              damage: COMBAT_TUNING.ADMIN_KERNEL_PANIC_TICK_DAMAGE,
              knockbackX: (target.x >= kp.x ? 1 : -1) * (isFinalTick ? 420 : 40),
              knockbackY: isFinalTick ? -560 : -110,
              energyGain: 0,
              hitstop: isFinalTick ? 0.05 : 0.018,
              isHeavy: true,
              isFinisher: isFinalTick,
              piercesBlock: false,
              impactX: target.x,
              impactY: target.y - 54,
              slashAngle: -Math.PI * 0.5,
              accentColor: '#00ff66',
              hitSound: isFinalTick ? 'hit_heavy' : 'digital_impact',
              allowParry: false,
            });
          }
        }
      }

      if (kp.timer >= kp.duration) {
        kp.active = false;
      }
    }

    // Real Man Pooled Celebrity VFX: Camera Flash, Glare Cones, Sunglasses Discs, Lamborghini, Fan Crowds
    if (this.realManCameraFlash.active) {
      this.realManCameraFlash.timer = Math.max(0, this.realManCameraFlash.timer - dt);
      if (this.realManCameraFlash.timer <= 0) {
        this.realManCameraFlash.active = false;
      }
    }

    for (let i = 0; i < this.realManGlareCones.length; i++) {
      const gc = this.realManGlareCones[i];
      if (!gc.active) continue;
      gc.life -= dt;
      const attacker = gc.owner === 'player' ? this.player : this.dummy;
      const target = gc.owner === 'player' ? this.dummy : this.player;

      if (gc.kind === 'paparazzi' && gc.fanIndex >= 0) {
        const fn = this.realManFans[gc.fanIndex];
        if (fn && fn.active) {
          const lens = getRealManFanLensPos(fn, this.worldTime);
          gc.x = lens.x;
          gc.y = lens.y;
        }
      } else {
        const ownerPose = gc.owner === 'player' ? this.playerPose : this.dummyPose;
        gc.x = ownerPose.head.x + gc.facing * 12;
        gc.y = ownerPose.head.y;
      }

      // Advance visual beam wavefront & resolve damage strictly when the light beam hits the target's hurtbox!
      const beamSpeed = gc.kind === 'paparazzi' ? 2350 : 2100;
      gc.wavefront = Math.min(gc.range, gc.wavefront + beamSpeed * dt);
      if (!gc.hitApplied) {
        const dx = (target.x - gc.x) * gc.facing;
        const beamYAtTarget = gc.y + Math.sin(gc.beamAngle) * Math.max(0, dx);
        const dy = Math.abs(target.y - 64 - beamYAtTarget);
        if (dx >= -24 && dx <= gc.wavefront + 20 && dx <= gc.range + 16 && dy <= 128) {
          gc.hitApplied = true;
          const hpBefore = target.hp;
          const wasBlocking = target.action === 'block';
          this.spawnSparkBurst(
            target.x,
            target.y - 70,
            gc.kind === 'paparazzi' ? 10 : 14,
            '#fef08a',
            440,
            gc.facing === 1 ? 0 : Math.PI,
            0.95
          );
          if (gc.kind === 'glare') {
            this.applyHit(attacker, target, {
              damage: COMBAT_TUNING.REALMAN_FLASH_GLARE_DAMAGE,
              knockbackX: gc.facing * 52,
              knockbackY: 0,
              energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
              hitstop: 0.065,
              isHeavy: true,
              isFinisher: false,
              piercesBlock: false,
              impactX: target.x,
              impactY: target.y - 76,
              slashAngle: 0,
              accentColor: '#fef08a',
              hitSound: 'flash_glare',
            });
            if (target.action === 'hurt' && (!wasBlocking || target.guardBrokenTimer > 0) && target.hp <= hpBefore) {
              target.flashGlareStunTimer = COMBAT_TUNING.REALMAN_FLASH_GLARE_STUN;
              target.flashGlareSourceSlot = attacker.slot;
              target.hitstunTimer = Math.max(target.hitstunTimer, COMBAT_TUNING.REALMAN_FLASH_GLARE_STUN);
              target.actionDuration = Math.max(target.actionDuration, COMBAT_TUNING.REALMAN_FLASH_GLARE_STUN);
              attacker.realManChainOpener = 'base_s1';
              attacker.realManChainTimer = COMBAT_TUNING.REALMAN_FLASH_GLARE_STUN;
              this.spawnFloatingNumber(target.x, target.y - 116, 'BLINDED! 2.0s', '#fef08a', 1.32, true);
            }
          } else {
            this.applyHit(attacker, target, {
              damage: COMBAT_TUNING.REALMAN_PAPARAZZI_WAVE_DAMAGE,
              knockbackX: gc.facing * (gc.isFinisher ? 420 : 52),
              knockbackY: gc.isFinisher ? -160 : 0,
              energyGain: gc.isFirst ? COMBAT_TUNING.ENERGY_SKILL1_HIT : 0,
              hitstop: 0.06,
              isHeavy: gc.isFinisher,
              isFinisher: false,
              piercesBlock: false,
              impactX: target.x,
              impactY: target.y - 68,
              slashAngle: gc.beamAngle,
              accentColor: '#fef08a',
              hitSound: 'camera_shutter',
              allowParry: gc.isFirst,
            });
            if (target.action === 'hurt' && (!wasBlocking || target.guardBrokenTimer > 0)) {
              target.hitstunTimer = Math.max(target.hitstunTimer, COMBAT_TUNING.REALMAN_PAPARAZZI_MICRO_STUN);
              target.flashGlareStunTimer = Math.max(target.flashGlareStunTimer, COMBAT_TUNING.REALMAN_PAPARAZZI_MICRO_STUN);
            }
          }
        }
      }

      if (gc.life <= 0) gc.active = false;
    }

    for (let i = 0; i < this.realManGlassesDiscs.length; i++) {
      const gd = this.realManGlassesDiscs[i];
      if (!gd.active) continue;
      gd.life -= dt;
      gd.angle += gd.facing * 24 * dt;
      const attacker = gd.owner === 'player' ? this.player : this.dummy;
      const target = gd.owner === 'player' ? this.dummy : this.player;

      if (gd.mode === 'sky_flick') {
        gd.vy += ARENA.GRAVITY * 0.42 * dt;
        gd.x += gd.vx * dt;
        gd.y += gd.vy * dt;
        if (gd.life <= 0) gd.active = false;
        continue;
      }

      // Base S2 thrown spinning sunglasses disc (420px max range)
      gd.x += gd.vx * dt;
      gd.y += gd.vy * dt;
      const traveled = Math.abs(gd.x - gd.startX);

      if (
        !gd.resolved &&
        Math.abs(gd.x - target.x) <= 64 &&
        Math.abs(gd.y - (target.y - 62)) <= 78
      ) {
        gd.resolved = true;
        gd.inFlight = false;
        gd.active = false;
        attacker.realManChainOpener = 'none';
        attacker.realManChainTimer = 0;
        const wasBlocking = target.action === 'block';
        this.applyHit(attacker, target, {
          damage: COMBAT_TUNING.REALMAN_SELFIE_DISC_DAMAGE,
          knockbackX: gd.facing * 36,
          knockbackY: 0,
          energyGain: 3,
          hitstop: 0.04,
          isHeavy: false,
          isFinisher: false,
          piercesBlock: false,
          impactX: target.x,
          impactY: target.y - 68,
          slashAngle: 0,
          accentColor: '#fef08a',
          hitSound: 'camera_shutter',
        });

        const unblocked = target.action === 'hurt' && (!wasBlocking || target.guardBrokenTimer > 0);
        if (unblocked) {
          this.soundQueue.push({ type: 'camera_shutter' });
          this.triggerRealManCameraFlash('viewfinder', 0.42, '📸 FLASH!');
          attacker.realManSunglassesOff = false;
          if (gd.empoweredLambo) {
            // Chain 2+1 Empowered Hit -> Intimidating glare stun -> 1.0s white-smoke vanish -> rear Lamborghini ram!
            attacker.action = 'skill1';
            attacker.actionTime = 0;
            attacker.actionDuration = COMBAT_TUNING.REALMAN_LAMBO_HITRUN_DURATION;
            attacker.realManPhase = 'lambo_glare';
            attacker.realManTimer = 0;
            attacker.hitApplied = false;
            target.hitstunTimer = Math.max(target.hitstunTimer, 2.2);
            target.actionDuration = Math.max(target.actionDuration, 2.2);
            target.vx = 0;
            this.soundQueue.push({ type: 'flash_glare' });
            this.spawnFloatingNumber(target.x, target.y - 118, 'GLARE LOCKED!', '#facc15', 1.32, true);
          } else {
            // Standard Base S2 Hit -> Continuous-velocity Selfie Beatdown!
            attacker.facing = target.x >= attacker.x ? 1 : -1;
            attacker.action = 'skill2';
            attacker.actionTime = 0;
            attacker.actionDuration = COMBAT_TUNING.REALMAN_SELFIE_COMBO_DURATION;
            attacker.realManPhase = 'selfie_dash';
            attacker.realManTimer = 0;
            attacker.hitApplied = false;
            attacker.vx = attacker.facing * 840;
          }
        } else {
          // Blocked or parried: disc resolves immediately and 2+1 chain cancels!
          attacker.realManSunglassesOff = false;
        }
        continue;
      }

      if (gd.life <= 0 || traveled >= COMBAT_TUNING.REALMAN_SELFIE_THROW_RANGE) {
        gd.resolved = true;
        gd.inFlight = false;
        gd.active = false;
        attacker.realManSunglassesOff = false;
        attacker.realManChainOpener = 'none';
        attacker.realManChainTimer = 0;
      }
    }

    // Black-and-Gold Lamborghini Aventador SVJ update
    if (this.realManLambo.active) {
      const car = this.realManLambo;
      car.timer += dt;
      car.x += car.vx * dt;
      car.wheelAngle += (car.vx / 26) * dt;
      const attacker = car.owner === 'player' ? this.player : this.dummy;
      const target = car.owner === 'player' ? this.dummy : this.player;

      if (Math.abs(car.vx) > 220 && this.rand() < dt * 28) {
        this.spawnSpark(
          car.x - car.facing * 86,
          ARENA.FLOOR_Y - 6,
          -car.facing * (120 + this.rand() * 140),
          -35 - this.rand() * 55,
          3.2,
          '#e2e8f0',
          0.34,
          0.9,
          -20,
          1.3
        );
      }

      if (car.phase === 'ram') {
        car.doorOpen = approach(car.doorOpen, 0, dt * 4);
        const frontBumperX = car.x + car.facing * 108;
        const bumperHit =
          (car.facing === 1 && frontBumperX >= target.x - 24 && car.x - 90 <= target.x + 28) ||
          (car.facing === -1 && frontBumperX <= target.x + 24 && car.x + 90 >= target.x - 28);
        if (!car.ramHitDone && bumperHit) {
          car.ramHitDone = true;
          car.vx = car.facing * 240;
          this.soundQueue.push({ type: 'lambo_drift' });
          this.soundQueue.push({ type: 'heavy_thud' });
          this.triggerImpactFlash('apex_bw', 2);
          this.addShake(0.95, car.facing, -0.25);
          this.spawnShockwave(target.x, target.y - 48, 280, '#facc15', 7.5, 0.34, 0.9, true);
          this.spawnSparkBurst(target.x, target.y - 48, 18, '#fde047', 620, car.facing === 1 ? -0.35 : Math.PI + 0.35, 1.1);
          this.spawnFloatingNumber(target.x, target.y - 122, 'LAMBO HIT & RUN! 🏎️', '#facc15', 1.48, true);
          this.applyHit(attacker, target, {
            damage: COMBAT_TUNING.REALMAN_LAMBO_RAM_DAMAGE,
            knockbackX: car.facing * 1240,
            knockbackY: -560,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
            hitstop: 0.085,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: false,
            impactX: target.x,
            impactY: target.y - 52,
            slashAngle: -0.24,
            accentColor: '#facc15',
            hitSound: 'heavy_thud',
            allowParry: false,
          });
        }
        if (car.ramHitDone) {
          car.vx = approach(car.vx, 0, 900 * dt);
        }
      } else if (car.phase === 'stampede_out') {
        if (Math.abs(car.vx) > 60) {
          car.doorOpen = approach(car.doorOpen, 0, dt * 7.5);
        } else {
          car.doorOpen = approach(car.doorOpen, 0.95, dt * 4.0);
        }
      } else if (car.phase === 'stampede_in') {
        const stopX = clamp(ARENA.WIDTH * 0.5 - car.facing * 140, ARENA.LEFT_WALL + 220, ARENA.RIGHT_WALL - 220);
        const distToStop = (stopX - car.x) * car.facing;
        if (distToStop <= 24) {
          car.vx = approach(car.vx, 0, 2800 * dt);
          car.doorOpen = approach(car.doorOpen, Math.abs(car.vx) < 90 ? 0.95 : 0, dt * 4.5);
        } else {
          car.doorOpen = approach(car.doorOpen, 0, dt * 6.0);
        }
      } else if (car.phase === 'parked') {
        car.vx = approach(car.vx, 0, 2600 * dt);
        car.doorOpen = approach(car.doorOpen, 1, dt * 3.4);
      }

      if (car.timer >= car.duration) {
        car.active = false;
      }
    }

    // Pooled Stickman Fan Crowds (Paparazzi, Red-Carpet Premiere, Stampede, Dogpile)
    for (let i = 0; i < this.realManFans.length; i++) {
      const fn = this.realManFans[i];
      if (!fn.active) continue;
      fn.life -= dt;
      fn.flashTimer = Math.max(0, fn.flashTimer - dt);
      const owner = fn.owner === 'player' ? this.player : this.dummy;
      const target = fn.owner === 'player' ? this.dummy : this.player;

      if (fn.role === 'red_carpet_l' || fn.role === 'red_carpet_r') {
        const idx = i % 6;
        const targetX =
          fn.role === 'red_carpet_l'
            ? clamp(owner.x - 105 - idx * 34, ARENA.LEFT_WALL + 28, ARENA.RIGHT_WALL - 28)
            : clamp(owner.x + 105 + idx * 34, ARENA.LEFT_WALL + 28, ARENA.RIGHT_WALL - 28);
        if (Math.abs(fn.vx) < 480) {
          const dx = targetX - fn.x;
          if (Math.abs(dx) > 10) {
            fn.vx = Math.sign(dx) * 380;
            fn.stridePhase += dt * 16;
          } else {
            fn.vx = approach(fn.vx, 0, 2600 * dt);
            fn.facing = owner.x >= fn.x ? 1 : -1;
          }
        } else {
          fn.stridePhase += dt * 18;
        }
        fn.x += fn.vx * dt;
      } else if (fn.role === 'paparazzi') {
        const idx = i % 6;
        const slotX = clamp(owner.x - owner.facing * (74 + idx * 28), ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
        if (Math.abs(fn.vx) < 430) {
          const dx = slotX - fn.x;
          if (Math.abs(dx) > 8) {
            fn.vx = Math.sign(dx) * 380;
            fn.stridePhase += dt * 16;
          } else {
            fn.x = slotX;
            fn.vx = 0;
            fn.facing = owner.facing;
          }
        } else {
          fn.stridePhase += dt * 18;
        }
        fn.x += fn.vx * dt;
      } else if (fn.role === 'stampede') {
        fn.x += fn.vx * dt;
        fn.stridePhase += dt * 22;
      } else if (fn.role === 'dogpile') {
        if (Math.abs(fn.vx) < 480 && target.crowdDogpileTimer > 0) {
          const angle = this.worldTime * 9 + i * 0.9;
          const desiredX = target.x + Math.cos(angle) * (24 + (i % 4) * 14);
          fn.vx = clamp((desiredX - fn.x) * 10, -440, 440);
          fn.facing = target.x >= fn.x ? 1 : -1;
        }
        fn.x += fn.vx * dt;
        fn.stridePhase += dt * 22;
      }

      if (fn.life <= 0) fn.active = false;
    }
  }

  private findInFlightRealManGlasses(owner: FighterSlot): RealManGlassesDiscVfx | undefined {
    for (let i = 0; i < this.realManGlassesDiscs.length; i++) {
      const gd = this.realManGlassesDiscs[i];
      if (gd.active && gd.owner === owner && gd.mode === 'throw' && gd.inFlight && !gd.resolved) {
        return gd;
      }
    }
    return undefined;
  }

  private hasInFlightRealManGlasses(owner: FighterSlot): boolean {
    return this.findInFlightRealManGlasses(owner) !== undefined;
  }

  private triggerRealManCameraFlash(
    style: 'viewfinder' | 'full_white' | 'red_carpet',
    duration: number,
    label: string
  ): void {
    this.realManCameraFlash.active = true;
    this.realManCameraFlash.timer = duration;
    this.realManCameraFlash.maxTimer = duration;
    this.realManCameraFlash.style = style;
    this.realManCameraFlash.label = label;
  }

  private spawnRealManGlareCone(
    f: FighterState,
    range: number,
    kind: 'glare' | 'paparazzi' = 'glare',
    fanIndex = -1,
    isFirst = false,
    isFinisher = false,
    originX?: number,
    originY?: number,
    beamAngle = 0
  ): void {
    const slot = this.realManGlareCones.find((g) => !g.active) ?? this.realManGlareCones[0];
    if (!slot) return;
    const pose = f.slot === 'player' ? this.playerPose : this.dummyPose;
    slot.active = true;
    slot.kind = kind;
    slot.owner = f.slot;
    slot.fanIndex = fanIndex;
    slot.x = originX ?? pose.head.x + f.facing * 12;
    slot.y = originY ?? pose.head.y;
    slot.facing = f.facing;
    slot.range = range;
    slot.wavefront = 0;
    slot.beamAngle = beamAngle;
    slot.hitApplied = false;
    slot.isFirst = isFirst;
    slot.isFinisher = isFinisher;
    slot.maxLife = kind === 'paparazzi' ? 0.34 : 0.42;
    slot.life = slot.maxLife;
  }

  private spawnRealManGlassesDisc(
    f: FighterState,
    opp: FighterState,
    mode: 'throw' | 'sky_flick'
  ): void {
    const slot = this.realManGlassesDiscs.find((g) => !g.active) ?? this.realManGlassesDiscs[0];
    if (!slot) return;
    const pose = f.slot === 'player' ? this.playerPose : this.dummyPose;
    slot.active = true;
    slot.owner = f.slot;
    slot.facing = f.facing;
    slot.mode = mode;
    slot.startX = pose.handR.x;
    slot.startY = pose.handR.y;
    slot.x = slot.startX;
    slot.y = slot.startY;
    slot.angle = 0;
    slot.empoweredLambo = false;
    slot.resolved = false;
    if (mode === 'sky_flick') {
      slot.vx = (opp.x - pose.handR.x) * 0.45;
      slot.vy = -560;
      slot.inFlight = false;
      slot.maxLife = 1.65;
      slot.life = 1.65;
    } else {
      slot.vx = f.facing * COMBAT_TUNING.REALMAN_SELFIE_THROW_SPEED;
      slot.vy = 0;
      slot.inFlight = true;
      slot.maxLife = COMBAT_TUNING.REALMAN_SELFIE_THROW_RANGE / COMBAT_TUNING.REALMAN_SELFIE_THROW_SPEED + 0.08;
      slot.life = slot.maxLife;
    }
    this.soundQueue.push({ type: 'swing_light' });
  }

  private spawnRealManLambo(
    f: FighterState,
    phase: 'ram' | 'stampede_out' | 'stampede_in'
  ): void {
    const car = this.realManLambo;
    car.active = true;
    car.owner = f.slot;
    car.facing = f.facing;
    car.y = ARENA.FLOOR_Y;
    car.wheelAngle = 0;
    car.headlights = 1;
    car.phase = phase;
    car.timer = 0;
    car.ramHitDone = false;
    if (phase === 'ram') {
      car.x = clamp(f.x - f.facing * 420, ARENA.LEFT_WALL - 140, ARENA.RIGHT_WALL + 140);
      car.vx = f.facing * 1380;
      car.doorOpen = 0;
      car.duration = 2.05;
    } else if (phase === 'stampede_out') {
      car.x = clamp(f.x - f.facing * 24, ARENA.LEFT_WALL + 90, ARENA.RIGHT_WALL - 90);
      car.vx = 0;
      car.doorOpen = 0.9;
      car.duration = 3.2;
    } else {
      car.x = f.facing === 1 ? ARENA.LEFT_WALL - 120 : ARENA.RIGHT_WALL + 120;
      car.vx = f.facing * 1160;
      car.doorOpen = 0;
      car.duration = 2.35;
    }
  }

  private spawnRealManPaparazziFans(f: FighterState): void {
    for (let i = 0; i < 6; i++) {
      const fn = this.realManFans[i];
      if (!fn) continue;
      fn.active = true;
      fn.owner = f.slot;
      fn.role = 'paparazzi';
      fn.facing = f.facing;
      // Spawn cleanly behind Real Man so all 6 DSLR reporters lock into staggered formation before shot #1!
      fn.x = clamp(f.x - f.facing * (165 + i * 28), ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20);
      fn.y = ARENA.FLOOR_Y;
      fn.vx = f.facing * 360;
      fn.prop = 'dslr'; // ALL 6 reporters hold detailed DSLR cameras with visible lenses!
      fn.flashTimer = 0;
      fn.hitDone = false;
      fn.maxLife = 2.85;
      fn.life = 2.85;
      fn.scale = 0.92 + (i % 3) * 0.05;
    }
  }

  private spawnRealManRedCarpetCrowds(actor: FighterState): void {
    for (let i = 0; i < 12; i++) {
      const fn = this.realManFans[i];
      if (!fn) continue;
      const isLeft = i < 6;
      const idx = i % 6;
      fn.active = true;
      fn.owner = actor.slot;
      fn.role = isLeft ? 'red_carpet_l' : 'red_carpet_r';
      fn.facing = isLeft ? 1 : -1;
      fn.x = isLeft ? actor.x - 420 - idx * 42 : actor.x + 420 + idx * 42;
      fn.y = ARENA.FLOOR_Y;
      fn.vx = isLeft ? 380 : -380;
      fn.prop = idx === 0 || idx === 3 ? 'tripod' : idx % 2 === 0 ? 'dslr' : 'phone';
      fn.flashTimer = 0;
      fn.hitDone = false;
      fn.maxLife = 5.4;
      fn.life = 5.4;
      fn.scale = 0.88 + (idx % 3) * 0.06;
    }
  }

  private spawnRealManStampedeFans(f: FighterState): void {
    const startEdge = f.facing === 1 ? ARENA.LEFT_WALL - 140 : ARENA.RIGHT_WALL + 140;
    for (let i = 0; i < 14; i++) {
      const fn = this.realManFans[i];
      if (!fn) continue;
      fn.active = true;
      fn.owner = f.slot;
      fn.role = 'stampede';
      fn.facing = f.facing;
      fn.x = startEdge - f.facing * (i * 58 + (i % 3) * 24);
      fn.y = ARENA.FLOOR_Y;
      fn.vx = f.facing * (680 + (i % 4) * 55);
      fn.prop = i % 3 === 0 ? 'phone' : 'none';
      fn.flashTimer = 0;
      fn.hitDone = false;
      fn.maxLife = 3.5;
      fn.life = 3.5;
      fn.scale = 0.88 + (i % 4) * 0.04;
    }
  }

  private spawnRealManDogpileFans(f: FighterState, opp: FighterState): void {
    for (let i = 0; i < 10; i++) {
      const fn = this.realManFans[i];
      if (!fn) continue;
      const fromLeft = i % 2 === 0;
      fn.active = true;
      fn.owner = f.slot;
      fn.role = 'dogpile';
      fn.facing = fromLeft ? 1 : -1;
      fn.x = opp.x + (fromLeft ? -260 - i * 18 : 260 + i * 18);
      fn.y = ARENA.FLOOR_Y;
      fn.vx = fromLeft ? 420 : -420;
      fn.prop = 'none';
      fn.flashTimer = 0;
      fn.hitDone = false;
      fn.maxLife = 4.2;
      fn.life = 4.2;
      fn.scale = 0.9 + (i % 3) * 0.04;
    }
  }

  private collectDebugHitboxes(): void {
    // Green hurtboxes for Player 1 & Training Dummy
    this.debugHitboxes.push(
      {
        x: this.player.x - 24,
        y: this.player.y - 106,
        w: 48,
        h: 106,
        kind: 'hurtbox',
        owner: 'player',
        label: 'P1 HURT',
      },
      {
        x: this.dummy.x - 24,
        y: this.dummy.y - 106,
        w: 48,
        h: 106,
        kind: 'hurtbox',
        owner: 'opponent',
        label: 'DUMMY HURT',
      }
    );

    // Active rush / grab hitboxes
    const fighters = [this.player, this.dummy];
    for (const f of fighters) {
      if (
        f.americanSuplexPhase === 'rush' ||
        f.strengthPhase === 'knee_sprint' ||
        f.strengthPhase === 'dozer_charge' ||
        f.strengthPhase === 'ragdoll_sprint' ||
        f.strengthPhase === 'apex_sprint' ||
        f.realManPhase === 'selfie_dash' ||
        f.realManPhase === 'aura_walk_stride' ||
        f.adminLockoutDashActive
      ) {
        const reach = f.fighterId === 'realman' ? 128 : f.strengthPhase === 'dozer_charge' ? 110 : 96;
        const x1 = f.facing === 1 ? f.x - 16 : f.x - reach;
        this.debugHitboxes.push({
          x: x1,
          y: f.y - 108,
          w: reach + 16,
          h: 108,
          kind: 'hitbox',
          owner: f.slot,
          label: f.fighterId === 'realman' ? 'CELEB' : 'GRAB',
        });
      }
    }

    // Active Real Man Celebrity props (Sunglasses Discs, Flash Glare Cones, Lamborghini)
    for (let i = 0; i < this.realManGlassesDiscs.length; i++) {
      const gd = this.realManGlassesDiscs[i];
      if (!gd.active) continue;
      this.debugHitboxes.push({
        x: gd.x - 28,
        y: gd.y - 18,
        w: 56,
        h: 36,
        kind: 'hitbox',
        owner: gd.owner,
        label: gd.empoweredLambo ? '2+1 SHADES' : 'SHADES',
      });
    }
    for (let i = 0; i < this.realManGlareCones.length; i++) {
      const gc = this.realManGlareCones[i];
      if (!gc.active) continue;
      this.debugHitboxes.push({
        x: gc.facing === 1 ? gc.x : gc.x - gc.range,
        y: gc.y - 52,
        w: gc.range,
        h: 104,
        kind: 'hitbox',
        owner: gc.owner,
        label: 'FLASH GLARE',
      });
    }
    if (this.realManLambo.active) {
      this.debugHitboxes.push({
        x: this.realManLambo.x - 105,
        y: this.realManLambo.y - 68,
        w: 210,
        h: 68,
        kind: 'hitbox',
        owner: this.realManLambo.owner,
        label: 'LAMBO',
      });
    }

    // Active projectiles
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;
      this.debugHitboxes.push({
        x: p.x - p.radius,
        y: p.y - p.height * 0.5,
        w: p.radius * 2,
        h: p.height,
        kind: 'hitbox',
        owner: p.owner,
        label: 'PROJ',
      });
    }

    // Active beams
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      if (!b.active) continue;
      const x1 = b.facing === 1 ? b.x : b.x - b.length;
      this.debugHitboxes.push({
        x: x1,
        y: b.y - b.thickness * 0.5,
        w: b.length,
        h: b.thickness,
        kind: 'hitbox',
        owner: b.owner,
        label: 'BEAM',
      });
    }

    // Active shields
    for (let i = 0; i < this.americanShields.length; i++) {
      const sh = this.americanShields[i];
      if (!sh.active) continue;
      this.debugHitboxes.push({
        x: sh.x - 28,
        y: sh.y - 28,
        w: 56,
        h: 56,
        kind: 'hitbox',
        owner: sh.owner,
        label: 'SHIELD',
      });
    }

    // Active vortexes & gravity fields
    for (let i = 0; i < this.vortexes.length; i++) {
      const vx = this.vortexes[i];
      if (!vx.active) continue;
      this.debugHitboxes.push({
        x: vx.x - vx.radius,
        y: vx.y - vx.radius,
        w: vx.radius * 2,
        h: vx.radius * 2,
        kind: 'hitbox',
        owner: vx.owner,
        label: 'VORTEX',
      });
    }
    for (let i = 0; i < this.adminGravityZones.length; i++) {
      const gz = this.adminGravityZones[i];
      if (!gz.active) continue;
      const r = gz.phase === 'field' ? gz.radius : 26;
      this.debugHitboxes.push({
        x: gz.x - r,
        y: gz.y - r,
        w: r * 2,
        h: r * 2,
        kind: 'hitbox',
        owner: gz.owner,
        label: 'GRAVITY',
      });
    }
    for (let i = 0; i < this.adminSpikes.length; i++) {
      const sp = this.adminSpikes[i];
      if (!sp.active || !sp.erupted) continue;
      this.debugHitboxes.push({
        x: sp.x - sp.width * 0.5,
        y: ARENA.FLOOR_Y - sp.maxHeight,
        w: sp.width,
        h: sp.maxHeight,
        kind: 'hitbox',
        owner: sp.owner,
        label: 'SPIKE',
      });
    }
    for (let i = 0; i < this.adminPopupCrushes.length; i++) {
      const pc = this.adminPopupCrushes[i];
      if (!pc.active || pc.phase === 'shatter') continue;
      this.debugHitboxes.push({
        x: pc.centerX - pc.gap - 34,
        y: pc.centerY - 62,
        w: (pc.gap + 34) * 2,
        h: 124,
        kind: 'hitbox',
        owner: pc.owner,
        label: 'CLAMP',
      });
    }
    for (let i = 0; i < this.adminCursorTethers.length; i++) {
      const ct = this.adminCursorTethers[i];
      if (!ct.active || ct.state === 'miss') continue;
      this.debugHitboxes.push({
        x: ct.tipX - 24,
        y: ct.tipY - 24,
        w: 48,
        h: 48,
        kind: 'hitbox',
        owner: ct.owner,
        label: 'TETHER',
      });
    }
    for (let i = 0; i < this.americanBombPlumes.length; i++) {
      const bp = this.americanBombPlumes[i];
      if (!bp.active || !bp.detonated) continue;
      this.debugHitboxes.push({
        x: bp.x - 68,
        y: ARENA.FLOOR_Y - 165,
        w: 136,
        h: 165,
        kind: 'hitbox',
        owner: bp.owner,
        label: 'BOMB',
      });
    }
  }

  private isGodModeProtected(f: FighterState): boolean {
    if (this.gameMode !== 'training') return false;
    return f.slot === 'player' ? this.trainingP1GodMode : this.trainingDummyGodMode;
  }

  private applyLethalSafeDamage(target: FighterState, rawDamage: number): void {
    if (this.gameMode === 'pvp' && rawDamage > 0) {
      const localAttackedRemote =
        (this.pvpRole === 'host' && target === this.dummy) ||
        (this.pvpRole === 'guest' && target === this.player);
      if (localAttackedRemote) {
        this.localHitClaimSeq += 1;
        const meta = this.pendingHitMeta;
        this.pendingHitClaims.push({
          hitId: this.localHitClaimSeq,
          dmg: Math.max(1, Math.round(rawDamage)),
          kbx: meta?.kbx ?? 0,
          kby: meta?.kby ?? 0,
          stun: meta?.stun ?? 0.36,
          heavy: meta?.heavy ?? false,
          pierce: meta?.pierce ?? false,
          blocked: meta?.blocked ?? false,
        });
      }
    }
    const nextHp = target.hp - rawDamage;
    if (this.isGodModeProtected(target)) {
      if (nextHp <= 0) {
        // God Mode: never drop below 1 HP and auto-heal on lethal hits!
        target.hp = target.maxHp;
        target.ghostHp = target.maxHp;
        this.spawnShockwave(target.x, target.y - 54, 118, '#10b981', 4.5, 0.24, 1, false);
        this.spawnFloatingNumber(target.x, target.y - 108, 'GOD HEAL', '#34d399', 1.12, true);
      } else {
        target.hp = Math.max(1, nextHp);
      }
      return;
    }

    if (this.gameMode === 'training') {
      target.hp = Math.max(0, nextHp);
      if (target.hp <= 0) {
        if (target.slot === 'player') {
          // Non-God P1 in Training Mode: show brief K.O. RESET and revive without kicking to Bot KO screen
          target.hp = target.maxHp;
          target.ghostHp = target.maxHp;
          this.spawnFloatingNumber(target.x, target.y - 108, 'P1 RESET', '#f87171', 1.15, true);
        } else {
          // Non-God Dummy in Training Mode: allows reaching 0 HP to verify lethal combos, then auto-heals after brief beat
          target.healDelayTimer = 1.4;
          this.spawnFloatingNumber(target.x, target.y - 108, 'LETHAL K.O.!', '#f59e0b', 1.25, true);
        }
      }
      return;
    }

    target.hp = Math.max(0, nextHp);
  }

  private isTargetInMeleeRange(
    attacker: FighterState,
    target: FighterState,
    reachX: number,
    reachY: number
  ): boolean {
    if (this.gameMode === 'training' && this.trainingShowHitboxes) {
      const x1 = attacker.facing === 1 ? attacker.x - 32 : attacker.x - reachX;
      const boxH = Math.min(reachY, 118);
      this.debugHitboxes.push({
        x: x1,
        y: attacker.y - boxH,
        w: reachX + 32,
        h: boxH,
        kind: 'hitbox',
        owner: attacker.slot,
        label: attacker.action.toUpperCase(),
      });
    }
    const dx = (target.x - attacker.x) * attacker.facing;
    const dy = Math.abs(target.y - attacker.y);
    return dx >= -32 && dx <= reachX && dy <= reachY;
  }

  private cancelActiveSkillState(victim: FighterState, other: FighterState): void {
    victim.crimsonSpecialPhase = 'none';
    victim.crimsonSpecialTimer = 0;
    victim.crimsonAirComboWindow = 0;
    victim.horsePhase = 'none';
    victim.horseTimer = 0;
    victim.horseChainWindow = 'none';
    victim.horseChainTimer = 0;
    victim.realManPhase = 'none';
    victim.realManTimer = 0;
    victim.realManCounterArmed = false;
    victim.realManFlurryHits = 0;
    victim.realManChainOpener = 'none';
    victim.strengthPhase = 'none';
    victim.americanSuplexPhase = 'none';
    victim.americanSuplexTimer = 0;
    victim.suspendedTimer = 0;
    victim.rodeoMountedBy = null;
    if (other.rodeoMountedBy === victim.slot) {
      other.rodeoMountedBy = null;
    }
    if (this.lockoutGrab.active && this.lockoutGrab.attackerSlot === victim.slot) {
      this.lockoutGrab.active = false;
    }
    if (this.americanSuplexGrab.active && this.americanSuplexGrab.attackerSlot === victim.slot) {
      this.americanSuplexGrab.active = false;
    }
    if (this.strengthKneeGrab.active && this.strengthKneeGrab.attackerSlot === victim.slot) {
      this.strengthKneeGrab.active = false;
    }
    if (this.strengthBulldozer.active && this.strengthBulldozer.attackerSlot === victim.slot) {
      this.strengthBulldozer.active = false;
    }
    if (this.strengthRagdoll.active && this.strengthRagdoll.attackerSlot === victim.slot) {
      this.strengthRagdoll.active = false;
    }
    if (this.strengthDevastation.active && this.strengthDevastation.attackerSlot === victim.slot) {
      this.strengthDevastation.active = false;
    }
    if (this.physicistScene.activeSkill !== 'none' && this.physicistScene.ownerSlot === victim.slot) {
      this.cleanupPhysicistAll();
    }
  }

  private applyHit(attacker: FighterState, defender: FighterState, opts: HitPayload): void {
    // Respect invulnerability frames (Dash, Blink vanish, Ultimate) unless piercing
    if (defender.invulnTimer > 0 && !opts.piercesBlock) return;
    if (this.koSlowMoTimer > 0) return;

    const accent = opts.accentColor ?? '#ff2a4b';
    const allowParry = opts.allowParry !== false;

    // 0.35 Real Man Enhanced Ult S1 (FRESH HAIR): > FAN DOGPILE COUNTER (One-Hand Parry + Shove Flat -> Fan Mob Dogpile!)
    if (
      defender.fighterId === 'realman' &&
      defender.realManCounterArmed &&
      defender.realManPhase === 'dogpile_stance'
    ) {
      defender.realManCounterArmed = false;
      defender.invulnTimer = COMBAT_TUNING.REALMAN_DOGPILE_COUNTER_DURATION + 0.25;
      const counterDir: 1 | -1 = attacker.x >= defender.x ? 1 : -1;
      defender.facing = counterDir;
      defender.action = 'skill1';
      defender.actionTime = 0;
      defender.actionDuration = COMBAT_TUNING.REALMAN_DOGPILE_COUNTER_DURATION;
      defender.realManPhase = 'dogpile_parry';
      defender.realManTimer = 0;
      defender.realManFlurryHits = 0;
      defender.hitApplied = false;
      defender.vx = 0;

      // One-hand shove slams attacker flat onto the ground!
      this.applyLethalSafeDamage(attacker, COMBAT_TUNING.REALMAN_DOGPILE_SHOVE_DAMAGE);
      attacker.healDelayTimer = COMBAT_TUNING.DUMMY_HEAL_DELAY;
      attacker.action = 'hurt';
      attacker.hitstunTimer = 1.6;
      attacker.actionDuration = 1.6;
      attacker.staggerTimer = 1.2;
      attacker.vx = counterDir * 240;
      attacker.vy = 0;
      attacker.tumbleAngle = counterDir * (Math.PI * 0.48);
      if (!attacker.isDummy && attacker.slot === 'opponent') {
        this.botBrain.cancelOnHit(defender.attackSeqId);
      }
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.085);
      this.addShake(0.75, counterDir, 0.15);
      this.soundQueue.push({ type: 'jaw_clang' });
      this.soundQueue.push({ type: 'chad_glint' });
      this.spawnShockwave(defender.x + counterDir * 18, defender.y - 68, 195, '#facc15', 6.2, 0.28, 1, true);
      this.spawnSparkBurst(defender.x + counterDir * 18, defender.y - 68, 16, '#ffffff', 520, 0, Math.PI * 2);
      this.spawnFloatingNumber(defender.x, defender.y - 118, 'ONE-HAND PARRY!', '#facc15', 1.44, true);
      return;
    }

    // 0.40 Real Man Sub-Skill (> SLICK BACK): Minor 1-hit Super-Armor against first light M1, heavy/skills interrupt!
    if (defender.fighterId === 'realman' && defender.action === 'subskill') {
      const isLightM1 = isM1Action(attacker.action) && !opts.isHeavy && !opts.isFinisher && opts.damage <= 28;
      if (isLightM1 && !defender.realManCombArmorUsed) {
        defender.realManCombArmorUsed = true;
        const reducedDmg = Math.max(1, Math.round(opts.damage * 0.5));
        this.applyLethalSafeDamage(defender, reducedDmg);
        defender.hitFlashTimer = 0.06;
        this.soundQueue.push({ type: 'sonic_punch' });
        this.spawnFloatingNumber(defender.x, defender.y - 108, 'UNBOTHERED', '#fde047', 1.12, true);
        this.spawnSparkBurst(opts.impactX, opts.impactY, 7, '#fde047', 260, 0, Math.PI * 2);
        return;
      }
      // Heavy hit, skill, or 2nd M1 interrupts hair combing cleanly
      defender.realManPhase = 'none';
      defender.realManTimer = 0;
      defender.realManCombTimer = 0;
      defender.realManCombArmorUsed = false;
    }

    // 0.5 The Admin Base Tier 0 Skill 2: > firewall Hexagonal Counter-Shield ([403 FORBIDDEN] blast!)
    if (
      defender.fighterId === 'admin' &&
      defender.adminFirewallTimer > 0 &&
      !defender.adminFirewallTriggered
    ) {
      defender.adminFirewallTriggered = true;
      defender.adminFirewallTimer = 0;
      defender.blockFlashTimer = 0.34;
      defender.parryFlashTimer = 0.32;
      defender.invulnTimer = Math.max(defender.invulnTimer, 0.2);
      this.grantEnergy(defender, COMBAT_TUNING.ENERGY_SKILL2_HIT);
      this.triggerAdminTerminalPop(defender, '> 403 FORBIDDEN // BLOCKED', '#00ff66');

      const pulseDir: 1 | -1 = attacker.x >= defender.x ? 1 : -1;
      const counterDmg = COMBAT_TUNING.ADMIN_FIREWALL_COUNTER_DAMAGE;
      this.applyLethalSafeDamage(attacker, counterDmg);
      attacker.healDelayTimer = COMBAT_TUNING.DUMMY_HEAL_DELAY;
      attacker.isHealing = false;
      attacker.hitFlashTimer = 0.085;
      attacker.hitFlashCrimsonTimer = 0.18;
      attacker.action = 'hurt';
      attacker.actionTime = 0;
      attacker.actionDuration = 0.44;
      attacker.hitstunTimer = 0.44;
      attacker.staggerTimer = 0.44;
      attacker.recoveryTimer = 0;
      attacker.finisherRecoveryActive = false;
      attacker.hitApplied = true;
      attacker.strikeLungeApplied = true;
      attacker.attackBufferTimer = 0;
      attacker.dashBufferTimer = 0;
      attacker.jumpBufferTimer = 0;
      attacker.vx = pulseDir * 560;
      attacker.vy = -250;
      attacker.grounded = false;
      attacker.recoilDir = pulseDir;
      attacker.recoilStrength = 1.15;
      if (!attacker.isDummy && attacker.slot === 'opponent') {
        this.botBrain.cancelOnHit(defender.attackSeqId);
      }

      this.hitstopTimer = Math.max(this.hitstopTimer, 0.085);
      this.addShake(0.76, pulseDir, 0);
      this.soundQueue.push({ type: 'firewall_counter' });
      this.spawnAdminTag(
        defender.x + defender.facing * 26,
        defender.y - 84,
        'forbidden_403',
        '[403 FORBIDDEN]',
        '#00ff66',
        142,
        30,
        defender.facing,
        0.52
      );
      this.spawnShockwave(defender.x, defender.y - 56, 210, '#00ff66', 6.5, 0.28, 1, true);
      this.spawnShockwave(defender.x, defender.y - 56, 130, '#ffffff', 4, 0.2, 1, false);
      this.spawnSparkBurst(defender.x + defender.facing * 24, defender.y - 56, 16, '#00ff66', 500, 0, Math.PI * 2);
      this.spawnFloatingNumber(defender.x, defender.y - 106, '403 FORBIDDEN!', '#00ff66', 1.32, true);
      this.spawnFloatingNumber(attacker.x, attacker.y - 84, `${counterDmg}`, '#a7f3d0', 1.15, true);

      if (this.isLethalBattleMode() && !attacker.isDummy && attacker.hp <= 0) {
        this.winner = defender.slot === 'player' ? 'player' : 'bot';
        this.koSlowMoTimer = COMBAT_TUNING.KO_SLOWMO_DURATION;
        this.slowMoTimer = 0;
        this.soundQueue.push({ type: 'ko_boom' });
        this.spawnFloatingNumber(attacker.x, attacker.y - 110, 'K.O.!', '#00ff66', 1.75, true);
      }
      return;
    }

    // 1. Check Timed Parry (only for real combatants guarding within the initial 155ms window)
    if (
      !defender.isDummy &&
      defender.action === 'block' &&
      defender.parryWindowTimer > 0 &&
      !opts.piercesBlock &&
      allowParry
    ) {
      defender.parryWindowTimer = 0;
      defender.parryFlashTimer = 0.3;
      defender.blockFlashTimer = 0.28;
      this.grantEnergy(defender, COMBAT_TUNING.PARRY_ENERGY_GAIN);
      if (defender.slot === 'player') this.playerParries += 1;
      else this.botParries += 1;

      // Interrupt & stagger attacker wide open for a punish!
      attacker.action = 'hurt';
      attacker.actionTime = 0;
      attacker.actionDuration = COMBAT_TUNING.PARRY_STAGGER;
      attacker.hitstunTimer = COMBAT_TUNING.PARRY_STAGGER;
      attacker.staggerTimer = COMBAT_TUNING.PARRY_STAGGER;
      attacker.recoveryTimer = COMBAT_TUNING.PARRY_STAGGER;
      attacker.finisherRecoveryActive = false;
      attacker.hitApplied = true;
      attacker.strikeLungeApplied = true;
      attacker.dashBurstLaunched = false;
      attacker.diveKickLaunched = false;
      attacker.attackBufferTimer = 0;
      attacker.dashBufferTimer = 0;
      attacker.jumpBufferTimer = 0;
      attacker.vx = -attacker.facing * 280;
      attacker.recoilStrength = 0.9;
      attacker.recoilDir = attacker.facing === 1 ? -1 : 1;
      if (!attacker.isDummy && attacker.slot === 'opponent') {
        this.botBrain.cancelOnHit(defender.attackSeqId);
      }

      this.hitstopTimer = Math.max(this.hitstopTimer, COMBAT_TUNING.HITSTOP_PARRY);
      this.addShake(0.65, -attacker.facing, 0);
      this.soundQueue.push({ type: 'parry_clang' });

      this.triggerImpactFlash('bw', 2, opts.impactX, opts.impactY);
      this.chromaKick = Math.max(this.chromaKick, 0.58);
      this.cameraZoomKick = Math.max(this.cameraZoomKick, 0.065);
      this.spawnScreenRipple(opts.impactX, opts.impactY, 210, 0.3, '#fbbf24', 0.95, true);
      this.spawnShockwave(opts.impactX, opts.impactY, 140, '#fbbf24', 6, 0.22, 1, true);
      this.spawnShockwave(opts.impactX, opts.impactY, 85, '#ffffff', 3.5, 0.16, 1, false);
      this.spawnSparkBurst(opts.impactX, opts.impactY, 20, '#fef08a', 520, 0, Math.PI * 2);
      this.spawnFloatingNumber(defender.x, defender.y - 104, 'PERFECT PARRY!', '#fbbf24', 1.42, true);
      return;
    }

    // 2. Check Standard Block (Manual Hold Block OR Training Dummy Auto-Block, never while executing a forced Dummy move!)
    const isBlocked =
      !opts.piercesBlock &&
      (defender.action === 'block' ||
        (defender.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive));

    if (isBlocked) {
      const chip = Math.max(1, Math.round(opts.damage * COMBAT_TUNING.BLOCK_DAMAGE_MULT));
      if (this.gameMode === 'pvp' && chip > 0) {
        const localAttackedRemote =
          (this.pvpRole === 'host' && defender === this.dummy) ||
          (this.pvpRole === 'guest' && defender === this.player);
        if (localAttackedRemote) {
          this.localHitClaimSeq += 1;
          this.pendingHitClaims.push({
            hitId: this.localHitClaimSeq,
            dmg: chip,
            kbx: opts.knockbackX,
            kby: 0,
            stun: 0.16,
            heavy: Boolean(opts.isHeavy),
            pierce: false,
            blocked: true,
          });
        }
      }
      defender.hp = Math.max(1, defender.hp - chip);
      defender.healDelayTimer = COMBAT_TUNING.DUMMY_HEAL_DELAY;
      defender.isHealing = false;
      defender.blockFlashTimer = 0.24;
      defender.vx = Math.sign(opts.knockbackX || attacker.facing) * 145;
      this.grantEnergy(attacker, Math.round(opts.energyGain * 0.45));

      // Symmetric Guard Stamina drain & GUARD BREAK stun at 0 for real fighters and AI-Fight Dummy!
      if (!defender.isDummy || this.trainingDummyBehavior === 'ai-fight') {
        const isStrengthM1 = attacker.fighterId === 'strength' && isM1Action(attacker.action);
        const staminaDrain = isStrengthM1
          ? opts.isFinisher
            ? COMBAT_TUNING.STRENGTH_GUARD_COST_FINISHER
            : COMBAT_TUNING.STRENGTH_GUARD_COST_M1
          : opts.isFinisher
            ? COMBAT_TUNING.GUARD_COST_FINISHER
            : opts.isHeavy
              ? COMBAT_TUNING.GUARD_COST_HEAVY
              : COMBAT_TUNING.GUARD_COST_LIGHT;
        defender.guardStamina = Math.max(0, defender.guardStamina - staminaDrain);

        if (defender.guardStamina <= 0) {
          const breakDir: 1 | -1 = (opts.knockbackX || attacker.facing) >= 0 ? 1 : -1;
          defender.guardStamina = 0;
          defender.guardBrokenTimer = COMBAT_TUNING.GUARD_BREAK_STUN;
          defender.hitstunTimer = COMBAT_TUNING.GUARD_BREAK_STUN;
          defender.staggerTimer = COMBAT_TUNING.GUARD_BREAK_STUN;
          defender.guardCooldown = COMBAT_TUNING.GUARD_DROP_COOLDOWN;
          this.cancelActiveSkillState(defender, attacker);
          defender.action = 'hurt';
          defender.actionTime = 0;
          defender.actionDuration = COMBAT_TUNING.GUARD_BREAK_STUN;
          defender.hitApplied = true;
          defender.strikeLungeApplied = true;
          defender.dashBurstLaunched = false;
          defender.diveKickLaunched = false;
          defender.parryWindowTimer = 0;
          defender.attackBufferTimer = 0;
          defender.dashBufferTimer = 0;
          defender.jumpBufferTimer = 0;
          defender.recoveryTimer = 0;
          defender.finisherRecoveryActive = false;
          defender.vx = breakDir * 255;
          defender.recoilDir = breakDir;
          defender.recoilStrength = 1.15;
          if (defender.slot === 'opponent') {
            this.botBrain.cancelOnHit(attacker.attackSeqId);
          }

          this.hitstopTimer = Math.max(this.hitstopTimer, COMBAT_TUNING.HITSTOP_HEAVY);
          this.addShake(0.76, breakDir, 0);
          this.triggerImpactFlash('crimson_black', 2, opts.impactX, opts.impactY);
          this.soundQueue.push({ type: 'guard_break' });
          this.spawnShockwave(opts.impactX, opts.impactY, 150, '#f59e0b', 6.2, 0.24, 1, true);
          this.spawnSparkBurst(opts.impactX, opts.impactY, 18, '#fef08a', 520, 0, Math.PI * 2);
          if (attacker.slot === 'player') {
            this.playerGuardBreaks += 1;
          }
          this.spawnFloatingNumber(defender.x, defender.y - 104, 'GUARD BREAK!', '#f59e0b', 1.38, true);
          return;
        }
      }

      if (
        defender.slot === 'opponent' &&
        (!defender.isDummy || this.trainingDummyBehavior === 'ai-fight')
      ) {
        const blockedHeavyOrFinisher =
          opts.isFinisher ||
          opts.isHeavy ||
          attacker.action === 'skill1' ||
          attacker.action === 'skill2';
        this.botBrain.onBlockSuccess(blockedHeavyOrFinisher, attacker.attackSeqId);
      }

      this.hitstopTimer = Math.max(this.hitstopTimer, COMBAT_TUNING.HITSTOP_BLOCK);
      this.addShake(0.32, Math.sign(opts.knockbackX || attacker.facing), 0);
      this.soundQueue.push({ type: 'block_clang' });
      this.spawnSparkBurst(opts.impactX, opts.impactY, 12, '#fde68a', 390, opts.slashAngle + Math.PI, 1.5);
      this.spawnShockwave(opts.impactX, opts.impactY, 76, '#fbbf24', 3.6, 0.18, 1, false);
      this.spawnImpactCore(opts.impactX, opts.impactY, opts.slashAngle, 0.85, '#f59e0b', '#fef9c3', false);
      this.spawnFloorDustPlume(defender.x, Math.sign(opts.knockbackX || attacker.facing), 2, 0.75);
      this.spawnFloatingNumber(defender.x, defender.y - 96, `BLOCK ${chip}`, '#fde68a', 0.9, false);
      return;
    }

    // 2.5 Super Strength Bulldozer Armor & Horse Selective Cinematic-Lock Super Armor
    const horseCinematicArmor = this.isHorseSuperArmored(defender);
    if (
      horseCinematicArmor ||
      (defender.superArmorTimer > 0 &&
        !opts.isHeavy &&
        !opts.isFinisher &&
        !opts.piercesBlock)
    ) {
      const armorDmg = Math.max(1, Math.round(opts.damage * 0.5));
      this.applyLethalSafeDamage(defender, armorDmg);
      defender.healDelayTimer = COMBAT_TUNING.DUMMY_HEAL_DELAY;
      defender.isHealing = false;
      defender.hitFlashTimer = 0.05;
      defender.hitFlashCrimsonTimer = 0.1;
      this.soundQueue.push({ type: 'heavy_thud' });
      this.addShake(0.28, Math.cos(opts.slashAngle), Math.sin(opts.slashAngle));
      this.spawnSparkBurst(opts.impactX, opts.impactY, 8, '#fb923c', 360, opts.slashAngle, 1.3);
      this.spawnShockwave(opts.impactX, opts.impactY, 88, '#f97316', 4, 0.16, 1, false);
      this.spawnFloatingNumber(defender.x, defender.y - 98, `ARMOR ${armorDmg}`, '#fb923c', 1.0, false);
      return;
    }

    // 3. Clean Unblocked Hit -> IRONCLAD HITSTUN & IMMEDIATE ATTACK/AI INTERRUPT!
    if (this.physicistScene.activeSkill !== 'none' && this.physicistScene.ownerSlot === defender.slot) {
      this.cleanupPhysicistAll();
    }
    // Interrupt-on-Hit: hitting Crimson during his 0.50s Wall-Pin Execution windup immediately cancels the skill (NO 15s CD consumed!)
    if (defender.crimsonWallExecPhase === 'windup') {
      defender.crimsonWallExecPhase = 'none';
      defender.crimsonWallExecTimer = 0;
      defender.crimsonKatanaThrown = false;
      if (this.crimsonWallExec.ownerSlot === defender.slot) {
        this.crimsonWallExec.active = false;
        this.crimsonWallExec.phase = 'none';
      }
      this.spawnFloatingNumber(defender.x, defender.y - 110, 'INTERRUPTED!', '#fde047', 1.15, true);
    }
    if (defender.azureUltS2Phase === 'windup') {
      defender.azureUltS2Phase = 'none';
      defender.azureUltS2Timer = 0;
      if (this.azureUltS2.ownerSlot === defender.slot) {
        this.azureUltS2.active = false;
        this.azureUltS2.phase = 'none';
      }
      this.spawnFloatingNumber(defender.x, defender.y - 110, 'INTERRUPTED!', '#fde047', 1.15, true);
    }
    // Apply outgoing damage dealt reduction from Real Man's Aura Walk (-20% for 60s) & Cancelled on "Z" (-40% for 20s)!
    const auraDmgMult =
      attacker.auraWalkDebuffTimer > 0 ? COMBAT_TUNING.REALMAN_AURA_WALK_DMG_MULT : 1;
    const cancelledZDmgMult =
      attacker.cancelledZDebuffTimer > 0 ? COMBAT_TUNING.REALMAN_Z_DMG_MULT : 1;
    const effectiveDamage = Math.max(1, Math.round(opts.damage * auraDmgMult * cancelledZDmgMult));
    const estStun = opts.isFinisher
      ? COMBAT_TUNING.HITSTUN_HEAVY
      : opts.isHeavy
        ? COMBAT_TUNING.HITSTUN_MEDIUM
        : COMBAT_TUNING.HITSTUN_LIGHT;
    this.pendingHitMeta = {
      kbx: opts.knockbackX,
      kby: opts.knockbackY,
      stun: estStun,
      heavy: Boolean(opts.isHeavy || opts.isFinisher),
      pierce: Boolean(opts.piercesBlock),
      blocked: false,
    };
    this.applyLethalSafeDamage(defender, effectiveDamage);
    this.pendingHitMeta = null;
    defender.healDelayTimer = COMBAT_TUNING.DUMMY_HEAL_DELAY;
    defender.isHealing = false;
    defender.hitFlashTimer = opts.isHeavy ? 0.085 : 0.055;
    defender.hitFlashCrimsonTimer = opts.isHeavy ? 0.2 : 0.12;

    let hitstunDur: number = opts.isFinisher
      ? COMBAT_TUNING.HITSTUN_HEAVY
      : opts.isHeavy
        ? COMBAT_TUNING.HITSTUN_MEDIUM
        : COMBAT_TUNING.HITSTUN_LIGHT;

    // Heavyweight Base M1 Deeper Hitstun (+150ms advantage for Super Strength!)
    if (
      attacker.fighterId === 'strength' &&
      attacker.awakeningTimer <= 0 &&
      isM1Action(attacker.action)
    ) {
      hitstunDur += COMBAT_TUNING.STRENGTH_HITSTUN_BONUS;
    }

    // True Combo Continuity Rule: on every non-finisher M1 hit, guarantee HITSTUN >= 320ms AND
    // at least +130ms positive frame advantage beyond the attacker's remaining swing + inter-hit recovery
    // (and strictly greater than the next M1's startup so victims mashing back NEVER interrupt a combo!).
    if (isM1Action(attacker.action) && !opts.isFinisher) {
      const speedDiv =
        attacker.fighterId === 'azure' && attacker.awakeningTimer > 0
          ? COMBAT_TUNING.AZURE_AWAKENED_SPEED_MULT
          : attacker.fighterId === 'tdl' && attacker.awakeningTimer > 0
            ? 1.25
            : attacker.fighterId === 'admin' && attacker.awakeningTimer > 0
              ? 1.22
              : attacker.fighterId === 'realman' && attacker.awakeningTimer > 0
                ? 1.2
                : 1;
      const remainingSwing = Math.max(0, attacker.actionDuration - attacker.actionTime);
      const interHitRec = COMBAT_TUNING.M1_INTER_HIT_RECOVERY / speedDiv;
      const durations =
        attacker.fighterId === 'azure'
          ? COMBAT_TUNING.AZURE_ATTACK_DURATIONS
          : attacker.fighterId === 'void'
            ? COMBAT_TUNING.VOID_ATTACK_DURATIONS
            : attacker.fighterId === 'tdl'
              ? attacker.awakeningTimer > 0
                ? COMBAT_TUNING.TDL_AWAKENED_M1_DURATIONS
                : COMBAT_TUNING.TDL_ATTACK_DURATIONS
              : attacker.fighterId === 'admin'
                ? attacker.awakeningTimer > 0
                  ? COMBAT_TUNING.ADMIN_AWAKENED_M1_DURATIONS
                  : COMBAT_TUNING.ADMIN_ATTACK_DURATIONS
                : attacker.fighterId === 'strength'
                  ? attacker.awakeningTimer > 0
                    ? COMBAT_TUNING.STRENGTH_AWAKENED_M1_DURATIONS
                    : COMBAT_TUNING.STRENGTH_ATTACK_DURATIONS
                  : attacker.fighterId === 'realman'
                    ? attacker.awakeningTimer > 0
                      ? COMBAT_TUNING.REALMAN_AWAKENED_M1_DURATIONS
                      : COMBAT_TUNING.REALMAN_ATTACK_DURATIONS
                    : COMBAT_TUNING.ATTACK_DURATIONS;
      const currIdx =
        attacker.action === 'attack1' ? 0 : attacker.action === 'attack2' ? 1 : 2;
      const nextDur = durations[Math.min(durations.length - 1, currIdx + 1)];
      const nextPeakStartup = (nextDur * COMBAT_TUNING.M1_PEAK_START) / speedDiv;
      const frameAdvantage = Math.max(COMBAT_TUNING.M1_FRAME_ADVANTAGE_MIN, nextPeakStartup + 0.045);
      hitstunDur = Math.max(hitstunDur, remainingSwing + interHitRec + frameAdvantage);
    }

    // The Admin 4-Block Terminal Memory Charge Rule:
    // Every 4 unblocked M1 hits landed grants +1 Terminal Block (max 4, never decays!).
    if (attacker.fighterId === 'admin' && isM1Action(attacker.action)) {
      attacker.adminM1Charge += 1;
      if (attacker.adminM1Charge >= COMBAT_TUNING.ADMIN_HITS_PER_BLOCK) {
        attacker.adminM1Charge = 0;
        if (attacker.adminBlocks < COMBAT_TUNING.ADMIN_MAX_BLOCKS) {
          attacker.adminBlocks += 1;
          this.soundQueue.push({ type: 'block_charge' });
          this.triggerAdminTerminalPop(attacker, `> mem_alloc [${attacker.adminBlocks}/4]`, '#00ff66');
          this.spawnShockwave(attacker.x, attacker.y - 62, 114, '#00ff66', 4.2, 0.24, 1, false);
          this.spawnFloatingNumber(
            attacker.x,
            attacker.y - 108,
            `+1 BLOCK [${attacker.adminBlocks}/4]`,
            '#00ff66',
            1.14,
            true
          );
        }
      }
    }

    // Immediately cancel victim's active skill phase, animation, hitbox, queued buffers & Bot AI loop!
    this.cancelActiveSkillState(defender, attacker);
    defender.action = 'hurt';
    defender.actionTime = 0;
    defender.actionDuration = Math.min(1.6, Math.max(hitstunDur, opts.isHeavy ? 0.38 : 0.34));
    defender.hitstunTimer = hitstunDur;
    defender.hitApplied = true;
    defender.strikeLungeApplied = true;
    defender.dashBurstLaunched = false;
    defender.diveKickLaunched = false;
    defender.attackBufferTimer = 0;
    defender.dashBufferTimer = 0;
    defender.jumpBufferTimer = 0;
    defender.recoveryTimer = 0;
    defender.finisherRecoveryActive = false;
    defender.parryWindowTimer = 0;
    if (!defender.isDummy && defender.slot === 'opponent') {
      this.botBrain.cancelOnHit(attacker.attackSeqId);
    }

    // Never let a weaker follow-up projectile/tick downgrade an active same-direction launch!
    const wasAlreadyLaunched =
      defender.action === 'hurt' &&
      defender.hitstunTimer > 0.12 &&
      !opts.isFinisher &&
      Math.sign(defender.vx) === Math.sign(opts.knockbackX) &&
      Math.abs(defender.vx) > Math.abs(opts.knockbackX) + 80;
    if (wasAlreadyLaunched) {
      defender.vy = !defender.grounded && defender.vy < opts.knockbackY ? defender.vy : opts.knockbackY;
    } else {
      defender.vx = opts.knockbackX;
      defender.vy = opts.knockbackY;
    }
    if (defender.vy < -110) {
      defender.grounded = false;
    }
    this.impactEpicenterX = opts.impactX;
    this.impactEpicenterY = opts.impactY;
    // Super Strength Realistic Continuous Gravity (g = 2400 px/s^2) & Zero Mid-Air Freeze!
    if (attacker.fighterId === 'strength') {
      defender.strengthHeavyGravity = true;
      defender.suspendedTimer = 0;
      if (isM1Action(attacker.action)) {
        // Strictly grounded melee footwork step-in (<=14px micro-shift + forward momentum; ZERO teleportation!)
        const gapX = (defender.x - attacker.x) * attacker.facing;
        if (gapX > 50 && gapX < 130) {
          const stepPx = Math.min(14, gapX - 46);
          attacker.x = clamp(attacker.x + attacker.facing * stepPx, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20);
          attacker.vx = attacker.facing * Math.max(Math.abs(attacker.vx), 260);
        }
      }
    }

    const knockDir: 1 | -1 = (opts.knockbackX || attacker.facing) >= 0 ? 1 : -1;
    defender.recoilDir = knockDir;
    defender.recoilStrength = opts.isFinisher ? 1.4 : opts.isHeavy ? 1.15 : 0.78;
    defender.ragdollSpinVel = knockDir * (opts.isHeavy ? 13 : 8.5);
    defender.squashX = 0.76;
    defender.squashY = 1.24;

    // Exact Phase 5 Ult Gauge Gains (+2 M1, +5 finisher, +7/+8 skills, +3 damage taken; 0 during Awakening)
    this.grantEnergy(attacker, opts.energyGain);
    if (!defender.isDummy) {
      this.grantEnergy(defender, COMBAT_TUNING.ENERGY_DAMAGE_TAKEN);
    }

    // Combo Counter Tracking
    if (attacker.slot === 'player') {
      this.comboCount += 1;
      this.comboDamage += effectiveDamage;
      this.comboTimer = COMBAT_TUNING.COMBO_DECAY;
      this.comboPulse = 1;
      this.playerTotalDamage += effectiveDamage;
      if (this.comboCount > this.playerMaxCombo) {
        this.playerMaxCombo = this.comboCount;
      }
    } else {
      this.botComboCount += 1;
      this.botComboDamage += effectiveDamage;
      this.botComboTimer = COMBAT_TUNING.COMBO_DECAY;
      if (this.botComboCount > this.botMaxCombo) {
        this.botMaxCombo = this.botComboCount;
      }
    }

    // Lethal KO Check (1v1 Bot Battle Mode)!
    const isLethalKo = !defender.isDummy && defender.hp <= 0;
    if (isLethalKo) {
      this.winner = attacker.slot === 'player' ? 'player' : 'bot';
      this.koSlowMoTimer = COMBAT_TUNING.KO_SLOWMO_DURATION;
      this.slowMoTimer = 0;
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.095);
      this.triggerImpactFlash('crimson_black', 3, opts.impactX, opts.impactY);
      this.addShake(1.0, knockDir, -0.4);
      this.soundQueue.push({ type: 'ko_boom' });

      defender.vx = knockDir * 720;
      defender.vy = -540;
      defender.grounded = false;
      defender.actionDuration = 1.4;
      defender.hitstunTimer = 1.4;
      defender.ragdollSpinVel = knockDir * 16;

      this.spawnShockwave(opts.impactX, opts.impactY, 320, accent, 8.5, 0.36, 1, true);
      this.spawnShockwave(opts.impactX, opts.impactY, 210, '#ffffff', 5.5, 0.28, 1, true);
      this.triggerFeedbackTier('large', opts.impactX, opts.impactY, knockDir, -0.35, accent);
      this.chromaKick = Math.max(this.chromaKick, 1.0);
      this.cameraZoomKick = Math.max(this.cameraZoomKick, 0.12);
      this.spawnBloodBurst(opts.impactX, opts.impactY, knockDir, opts.slashAngle, true, true);
      this.spawnSparkBurst(opts.impactX, opts.impactY, 22, '#ffffff', 640, opts.slashAngle, Math.PI * 2);
      this.spawnImpactCore(opts.impactX, opts.impactY, opts.slashAngle, 1.65, accent, '#ffffff', true);
      this.spawnInkSmokeTrail(opts.impactX, opts.impactY, knockDir * 240, -90, 6, accent, 18);
      this.spawnFloorDustPlume(defender.x, knockDir, 6, 1.4, true);
      this.spawnGroundScorch(defender.x, ARENA.FLOOR_Y, 62, accent, true);
      this.spawnFloatingNumber(defender.x, defender.y - 104, 'K.O.!', '#FF2A4B', 1.75, true);
      return;
    }

    const feedbackTier: FeedbackTier =
      opts.isFinisher || opts.isHeavy ? 'large' : 'medium';
    this.triggerFeedbackTier(
      feedbackTier,
      opts.impactX,
      opts.impactY,
      Math.cos(opts.slashAngle),
      Math.sin(opts.slashAngle),
      accent,
      false
    );
    if (opts.hitstop > 0) {
      this.hitstopTimer = Math.max(this.hitstopTimer, opts.hitstop);
    }
    // Visual-only squash & stretch recoil impulse on defender (never touches collision body)
    defender.squashX = opts.isFinisher ? 1.24 : opts.isHeavy ? 1.16 : 1.09;
    defender.squashY = opts.isFinisher ? 0.8 : opts.isHeavy ? 0.86 : 0.92;
    this.soundQueue.push({
      type: opts.hitSound ?? (opts.isHeavy ? 'hit_heavy' : 'hit_slash'),
    });

    this.spawnBloodBurst(opts.impactX, opts.impactY, knockDir, opts.slashAngle, opts.isHeavy, opts.isFinisher);

    const sparkCount = opts.isFinisher ? 16 : opts.isHeavy ? 12 : 7;
    this.spawnSparkBurst(opts.impactX, opts.impactY, sparkCount, '#ffffff', opts.isHeavy ? 520 : 360, opts.slashAngle, 1.3);
    this.spawnSparkBurst(opts.impactX, opts.impactY, Math.ceil(sparkCount * 0.6), accent, opts.isHeavy ? 410 : 280, opts.slashAngle + Math.PI, 1.5);
    this.spawnShockwave(opts.impactX, opts.impactY, opts.isFinisher ? 160 : opts.isHeavy ? 120 : 76, accent, opts.isHeavy ? 5.5 : 3.5, opts.isHeavy ? 0.22 : 0.16, 1, opts.isHeavy);
    this.spawnCrackleCluster(opts.impactX, opts.impactY, opts.isHeavy ? 4 : 2, opts.accentColor ? '#e0f2fe' : '#fef08a');

    if (opts.isHeavy || opts.isFinisher) {
      this.spawnRockDebris(defender.x, ARENA.FLOOR_Y - 4, opts.isFinisher ? 7 : 4, knockDir, 360, opts.isFinisher);
    }
    this.spawnImpactCore(
      opts.impactX,
      opts.impactY,
      opts.slashAngle,
      opts.isFinisher ? 1.45 : opts.isHeavy ? 1.18 : 0.88,
      accent,
      '#ffffff',
      opts.isHeavy || opts.isFinisher
    );
    this.spawnInkSmokeTrail(
      opts.impactX,
      opts.impactY,
      knockDir * (opts.isHeavy ? 185 : 115),
      -42,
      opts.isFinisher ? 5 : opts.isHeavy ? 4 : 2,
      accent,
      opts.isHeavy ? 15 : 11
    );
    if (defender.y >= ARENA.FLOOR_Y - 120) {
      this.spawnFloorDustPlume(defender.x, knockDir, opts.isFinisher ? 4 : opts.isHeavy ? 3 : 2, opts.isFinisher ? 1.15 : opts.isHeavy ? 0.92 : 0.68);
    }

    const dmgText = opts.isFinisher ? `${effectiveDamage}!` : `${effectiveDamage}`;
    this.spawnFloatingNumber(
      defender.x + (this.rand() - 0.5) * 28,
      defender.y - 86 - (this.rand() - 0.5) * 14,
      dmgText,
      opts.isFinisher ? '#fef08a' : opts.isHeavy ? accent : '#ffffff',
      opts.isFinisher ? 1.45 : opts.isHeavy ? 1.2 : 1,
      opts.isHeavy || opts.isFinisher
    );
  }

  private spawnBloodBurst(
    x: number,
    y: number,
    dir: 1 | -1,
    slashAngle: number,
    isHeavy: boolean,
    isFinisher: boolean
  ): void {
    const count = isFinisher ? 20 : isHeavy ? 14 : 8;
    const baseAngle = dir === 1 ? -0.35 + slashAngle * 0.25 : Math.PI + 0.35 + slashAngle * 0.25;

    for (let i = 0; i < count; i++) {
      this.enforceParticleBudget();
      let chosen = -1;
      let oldestSeq = Infinity;
      for (let slot = 0; slot < this.bloodDroplets.length; slot++) {
        const b = this.bloodDroplets[slot];
        if (!b.active) {
          chosen = slot;
          break;
        }
        if (b.spawnSeq < oldestSeq) {
          oldestSeq = b.spawnSeq;
          chosen = slot;
        }
      }
      if (chosen >= 0) {
        const b = this.bloodDroplets[chosen];
        const spread = (this.rand() - 0.5) * (isHeavy ? 1.5 : 1.1);
        const ang = baseAngle + spread;
        const speed = (isFinisher ? 330 : isHeavy ? 260 : 190) + this.rand() * (isHeavy ? 440 : 290);
        b.active = true;
        b.spawnSeq = ++this.particleSeq;
        b.x = x + (this.rand() - 0.5) * 12;
        b.y = y + (this.rand() - 0.5) * 12;
        b.vx = Math.cos(ang) * speed;
        b.vy = Math.sin(ang) * speed - (80 + this.rand() * 130);
        b.radius = ((isHeavy ? 2.4 : 1.9) + this.rand() * (isFinisher ? 3.0 : 2.1)) * COMBAT_TUNING.PARTICLE_SIZE_SCALE;
        b.color = this.rand() < 0.45 ? '#dc2626' : this.rand() < 0.78 ? '#991b1b' : '#ef4444';
        b.maxLife = 0.48 + this.rand() * 0.36;
        b.life = b.maxLife;
        b.canWallStain = this.rand() < (isHeavy ? 0.45 : 0.25);
      }
    }

    const mistCount = isFinisher ? 3 : isHeavy ? 2 : 1;
    for (let i = 0; i < mistCount; i++) {
      this.enforceParticleBudget();
      let chosen = -1;
      let oldestSeq = Infinity;
      for (let slot = 0; slot < this.bloodMist.length; slot++) {
        const m = this.bloodMist[slot];
        if (!m.active) {
          chosen = slot;
          break;
        }
        if (m.spawnSeq < oldestSeq) {
          oldestSeq = m.spawnSeq;
          chosen = slot;
        }
      }
      if (chosen >= 0) {
        const m = this.bloodMist[chosen];
        m.active = true;
        m.spawnSeq = ++this.particleSeq;
        m.x = x + dir * (6 + this.rand() * 18);
        m.y = y + (this.rand() - 0.5) * 18;
        m.vx = dir * (60 + this.rand() * 130);
        m.vy = -25 + (this.rand() - 0.5) * 80;
        m.radius = (11 + this.rand() * 8) * COMBAT_TUNING.PARTICLE_SIZE_SCALE;
        m.maxRadius = ((isHeavy ? 46 : 32) + this.rand() * 18) * COMBAT_TUNING.PARTICLE_SIZE_SCALE;
        m.maxLife = 0.22 + this.rand() * 0.12;
        m.life = m.maxLife;
      }
    }

    if (isHeavy || this.rand() < 0.5) {
      const wallX = clamp(x + dir * (28 + this.rand() * 55), ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20);
      const wallY = clamp(y + (this.rand() - 0.5) * 44, 240, ARENA.FLOOR_Y - 28);
      this.spawnBloodStain('wall', wallX, wallY, isFinisher ? 18 : isHeavy ? 14 : 10, isFinisher ? 13 : 9, baseAngle);
    }
  }

  private spawnBloodStain(
    surface: 'floor' | 'wall',
    x: number,
    y: number,
    rx: number,
    ry: number,
    angle: number
  ): void {
    let chosen = -1;
    let oldestSeq = Infinity;
    for (let i = 0; i < this.bloodStains.length; i++) {
      const d = this.bloodStains[i];
      if (!d.active) {
        chosen = i;
        break;
      }
      if (d.spawnSeq < oldestSeq) {
        oldestSeq = d.spawnSeq;
        chosen = i;
      }
    }
    if (chosen < 0) chosen = 0;
    const st = this.bloodStains[chosen];
    st.active = true;
    st.spawnSeq = ++this.decalSeq;
    st.surface = surface;
    st.x = x;
    st.y = y;
    st.rx = rx;
    st.ry = ry;
    st.angle = angle;
    st.color = surface === 'floor' ? '#7f1d1d' : '#991b1b';
    st.maxLife = 10 + this.rand() * 3.5;
    st.life = st.maxLife;
    st.dropletCount = 3 + Math.floor(this.rand() * 4);
    st.seed = Math.floor(this.rand() * 10000);
    this.enforceDecalBudget();
  }

  private spawnRockDebris(
    x: number,
    y: number,
    count: number,
    dir: 1 | -1,
    speed: number,
    glowing: boolean
  ): void {
    for (let i = 0; i < count; i++) {
      this.enforceParticleBudget();
      let chosen = -1;
      let oldestSeq = Infinity;
      for (let slot = 0; slot < this.rockDebris.length; slot++) {
        const r = this.rockDebris[slot];
        if (!r.active) {
          chosen = slot;
          break;
        }
        if (r.spawnSeq < oldestSeq) {
          oldestSeq = r.spawnSeq;
          chosen = slot;
        }
      }
      if (chosen >= 0) {
        const r = this.rockDebris[chosen];
        r.active = true;
        r.spawnSeq = ++this.particleSeq;
        r.x = x + (this.rand() - 0.5) * 24;
        r.y = y - this.rand() * 8;
        const spread = (this.rand() - 0.5) * 1.4;
        const launchSpeed = speed * (0.45 + this.rand() * 0.85);
        r.vx = dir * Math.abs(Math.cos(spread)) * launchSpeed + (this.rand() - 0.5) * 160;
        r.vy = -(210 + this.rand() * 400);
        r.angle = this.rand() * Math.PI * 2;
        r.vAngle = (this.rand() - 0.5) * 22;
        r.size = Math.max(2.6, (4.5 + this.rand() * 7.0) * COMBAT_TUNING.PARTICLE_SIZE_SCALE);
        r.sides = 4 + Math.floor(this.rand() * 3);
        r.maxLife = 0.55 + this.rand() * 0.42;
        r.life = r.maxLife;
        r.glowing = glowing && this.rand() < 0.45;
      }
    }
  }

  private spawnStoneCrack(
    surface: 'floor' | 'wall',
    x: number,
    y: number,
    scale: number,
    molten: boolean,
    dir: 1 | -1
  ): void {
    let chosen = -1;
    let oldestSeq = Infinity;
    for (let i = 0; i < this.stoneCracks.length; i++) {
      const d = this.stoneCracks[i];
      if (!d.active) {
        chosen = i;
        break;
      }
      if (d.spawnSeq < oldestSeq) {
        oldestSeq = d.spawnSeq;
        chosen = i;
      }
    }
    if (chosen < 0) chosen = 0;
    const sc = this.stoneCracks[chosen];
    sc.active = true;
    sc.spawnSeq = ++this.decalSeq;
    sc.fadeOutTimer = -1;
    sc.surface = surface;
    sc.x = x;
    sc.y = y;
    sc.scale = scale;
    sc.molten = molten;
    sc.dir = dir;
    sc.seed = Math.floor(this.rand() * 10000);
    this.enforceDecalBudget();
  }

  private spawnMoltenScar(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    kind: 'ground' | 'air'
  ): void {
    let chosen = -1;
    let oldestSeq = Infinity;
    for (let i = 0; i < this.moltenScars.length; i++) {
      const d = this.moltenScars[i];
      if (!d.active) {
        chosen = i;
        break;
      }
      if (d.spawnSeq < oldestSeq) {
        oldestSeq = d.spawnSeq;
        chosen = i;
      }
    }
    if (chosen < 0) chosen = 0;
    const ms = this.moltenScars[chosen];
    ms.active = true;
    ms.spawnSeq = ++this.decalSeq;
    ms.fadeOutTimer = -1;
    ms.x1 = x1;
    ms.y1 = y1;
    ms.x2 = x2;
    ms.y2 = y2;
    ms.thickness = thickness;
    ms.kind = kind;
    ms.age = 0;
    this.enforceDecalBudget();
  }

  private spawnProjectile(
    owner: FighterSlot,
    kind: ProjectileVfx['kind'],
    x: number,
    y: number,
    facing: 1 | -1,
    speed: number,
    damage: number,
    radius: number,
    height: number,
    color: string,
    coreColor: string,
    piercing: boolean,
    customVx?: number,
    customVy?: number,
    isFinisher = false
  ): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (!pr.active) {
        const vx = customVx !== undefined ? customVx : facing * speed;
        const vy = customVy !== undefined ? customVy : 0;
        pr.active = true;
        pr.owner = owner;
        pr.kind = kind;
        pr.isFinisher = isFinisher;
        pr.x = x;
        pr.y = y;
        pr.vx = vx;
        pr.vy = vy;
        pr.angle = Math.atan2(vy, vx);
        pr.radius = radius;
        pr.height = height;
        pr.facing = facing;
        pr.color = color;
        pr.coreColor = coreColor;
        pr.maxLife = kind === 'shadow_spear' ? 0.95 : kind === 'dragon_head' ? 0.85 : kind === 'crimson_crescent' ? 0.92 : 0.88;
        pr.life = pr.maxLife;
        pr.hitApplied = false;
        pr.piercing = piercing;
        pr.damage = damage;
        return;
      }
    }
  }

  private spawnVoidRift(
    owner: FighterSlot,
    x: number,
    y: number,
    targetX: number,
    targetY: number,
    chargeTime: number,
    damage: number
  ): void {
    for (let i = 0; i < this.voidRifts.length; i++) {
      const vr = this.voidRifts[i];
      if (!vr.active) {
        vr.active = true;
        vr.owner = owner;
        vr.x = x;
        vr.y = y;
        vr.targetX = targetX;
        vr.targetY = targetY;
        vr.angle = Math.atan2(targetY - y, targetX - x);
        vr.chargeTime = chargeTime;
        vr.maxLife = chargeTime + 0.36;
        vr.life = vr.maxLife;
        vr.fired = false;
        vr.damage = damage;
        return;
      }
    }
  }

  private spawnVortex(
    owner: FighterSlot,
    x: number,
    y: number,
    maxRadius: number,
    pullStrength: number,
    duration: number,
    isEclipse: boolean,
    isSingularity: boolean,
    suspendTarget: boolean,
    damagePerTick: number
  ): void {
    for (let i = 0; i < this.vortexes.length; i++) {
      const vx = this.vortexes[i];
      if (!vx.active) {
        vx.active = true;
        vx.owner = owner;
        vx.x = x;
        vx.y = y;
        vx.radius = maxRadius * 0.4;
        vx.maxRadius = maxRadius;
        vx.pullStrength = pullStrength;
        vx.color = isEclipse ? '#e11d48' : '#9333ea';
        vx.coreColor = isEclipse ? '#ff1f4b' : '#c084fc';
        vx.maxLife = duration;
        vx.life = duration;
        vx.tickTimer = 0.08;
        vx.isEclipse = isEclipse;
        vx.isSingularity = isSingularity;
        vx.suspendTarget = suspendTarget;
        vx.damagePerTick = damagePerTick;
        vx.rotation = 0;
        return;
      }
    }
  }

  private spawnVirabotSpider(
    owner: FighterSlot,
    x: number,
    y: number,
    vx: number,
    vy: number,
    damage: number
  ): void {
    for (let i = 0; i < this.virabots.length; i++) {
      const vb = this.virabots[i];
      if (!vb.active) {
        vb.active = true;
        vb.owner = owner;
        vb.x = x;
        vb.y = y;
        vb.vx = vx;
        vb.vy = vy;
        vb.state = 'scuttle';
        vb.latchOffsetX = 0;
        vb.latchOffsetY = -48;
        vb.latchTimer = COMBAT_TUNING.TDL_VIRABOT_LATCH_TIME;
        vb.legPhase = this.rand() * Math.PI * 2;
        vb.maxLife = 2.6;
        vb.life = vb.maxLife;
        vb.damage = damage;
        vb.hopCooldown = 0.12;
        return;
      }
    }
  }

  private spawnEnergyBeam(
    owner: FighterSlot,
    x: number,
    y: number,
    facing: 1 | -1,
    length: number,
    thickness: number,
    duration: number,
    isViraCore = false,
    isAdminBeam = false
  ): void {
    for (let i = 0; i < this.beams.length; i++) {
      const bm = this.beams[i];
      if (!bm.active) {
        bm.active = true;
        bm.owner = owner;
        bm.x = x;
        bm.y = y;
        bm.facing = facing;
        bm.length = length;
        bm.thickness = thickness;
        bm.color = isAdminBeam ? '#00ff66' : isViraCore ? '#ff1744' : '#0ea5e9';
        bm.coreColor = isAdminBeam ? '#ecfdf5' : isViraCore ? '#ffe4e6' : '#ffffff';
        bm.maxLife = duration;
        bm.life = duration;
        bm.tickTimer = 0.04;
        bm.isViraCore = isViraCore;
        bm.isAdminBeam = isAdminBeam;
        bm.scorchTimer = 0.02;
        return;
      }
    }
  }

  private spawnAdminSpike(
    owner: FighterSlot,
    x: number,
    delay: number,
    damage: number
  ): void {
    for (let i = 0; i < this.adminSpikes.length; i++) {
      const sp = this.adminSpikes[i];
      if (!sp.active) {
        sp.active = true;
        sp.owner = owner;
        sp.x = x;
        sp.width = 48;
        sp.maxHeight = 158 + this.rand() * 28;
        sp.delay = delay;
        sp.maxLife = 0.44;
        sp.life = sp.maxLife;
        sp.hitApplied = false;
        sp.erupted = false;
        sp.damage = damage;
        return;
      }
    }
  }

  private spawnAdminGravityZone(
    owner: FighterSlot,
    x: number,
    y: number,
    facing: 1 | -1
  ): void {
    for (let i = 0; i < this.adminGravityZones.length; i++) {
      const gz = this.adminGravityZones[i];
      if (!gz.active) {
        gz.active = true;
        gz.owner = owner;
        gz.phase = 'cube';
        gz.x = x;
        gz.y = y;
        gz.vx = facing * 460;
        gz.vy = -190;
        gz.radius = COMBAT_TUNING.ADMIN_GRAVITY_FIELD_RADIUS;
        gz.maxLife = COMBAT_TUNING.ADMIN_GRAVITY_FIELD_DURATION;
        gz.life = gz.maxLife;
        gz.floatCooldown = 0;
        gz.energyAwarded = false;
        return;
      }
    }
  }

  private spawnAdminCursorTether(
    owner: FighterSlot,
    x: number,
    y: number,
    facing: 1 | -1
  ): void {
    for (let i = 0; i < this.adminCursorTethers.length; i++) {
      const ct = this.adminCursorTethers[i];
      if (!ct.active) {
        ct.active = true;
        ct.owner = owner;
        ct.startX = x;
        ct.startY = y;
        ct.tipX = x;
        ct.tipY = y;
        ct.vx = facing * 1720;
        ct.facing = facing;
        ct.state = 'extend';
        ct.maxLife = 0.48;
        ct.life = ct.maxLife;
        ct.hitApplied = false;
        ct.kneeApplied = false;
        return;
      }
    }
  }

  private spawnAdminPopupCrush(owner: FighterSlot, centerX: number, centerY: number): void {
    for (let i = 0; i < this.adminPopupCrushes.length; i++) {
      const pc = this.adminPopupCrushes[i];
      if (!pc.active) {
        pc.active = true;
        pc.owner = owner;
        pc.centerX = centerX;
        pc.centerY = centerY;
        pc.maxGap = 170;
        pc.gap = 170;
        pc.phase = 'open';
        pc.maxLife = 0.56;
        pc.life = pc.maxLife;
        pc.hitApplied = false;
        return;
      }
    }
  }

  private spawnAdminLaserTriangle(
    owner: FighterSlot,
    p0x: number,
    p0y: number,
    p1x: number,
    p1y: number,
    p2x: number,
    p2y: number
  ): void {
    for (let i = 0; i < this.adminLaserTriangles.length; i++) {
      const tri = this.adminLaserTriangles[i];
      if (!tri.active) {
        tri.active = true;
        tri.owner = owner;
        tri.p0x = p0x;
        tri.p0y = p0y;
        tri.p1x = p1x;
        tri.p1y = p1y;
        tri.p2x = p2x;
        tri.p2y = p2y;
        tri.visibleEdges = 0;
        tri.maxLife = 0.72;
        tri.life = tri.maxLife;
        tri.detonated = false;
        tri.damage = COMBAT_TUNING.ADMIN_ZERO_DAY_DETONATE_DAMAGE;
        return;
      }
    }
  }

  private spawnAdminTerminalPortal(
    owner: FighterSlot,
    x: number,
    y: number,
    delay: number,
    damage: number
  ): void {
    for (let i = 0; i < this.adminTerminalPortals.length; i++) {
      const tp = this.adminTerminalPortals[i];
      if (!tp.active) {
        tp.active = true;
        tp.owner = owner;
        tp.x = x;
        tp.y = y;
        tp.delay = delay;
        tp.fired = false;
        tp.maxLife = 0.44;
        tp.life = tp.maxLife;
        tp.beamLife = 0;
        tp.hitApplied = false;
        tp.damage = damage;
        return;
      }
    }
  }

  private triggerAdminTerminalPop(f: FighterState, cmd: string, color = '#00ff66'): void {
    f.adminTerminalLog = cmd;
    f.adminTerminalFlash = 0.72;
    // Emit rising miniature '0' / '1' binary particles right from the detached over-shoulder terminal!
    const termX = f.x - f.facing * 38;
    const termY = f.y - 108;
    for (let i = 0; i < 4; i++) {
      const bit = (i + Math.floor(this.worldTime * 30)) % 2 === 0 ? '0' : '1';
      this.spawnAdminTag(
        termX + (this.rand() - 0.5) * 34,
        termY + (this.rand() - 0.5) * 10,
        'binary_mote',
        bit,
        color,
        12,
        12,
        f.facing,
        0.52 + this.rand() * 0.24
      );
    }
  }

  private spawnAdminTag(
    x: number,
    y: number,
    kind: AdminTagVfx['kind'],
    text: string,
    color: string,
    width: number,
    height: number,
    facing: 1 | -1,
    duration: number
  ): void {
    for (let i = 0; i < this.adminTags.length; i++) {
      const tg = this.adminTags[i];
      if (!tg.active) {
        tg.active = true;
        tg.x = x;
        tg.y = y;
        tg.vx = kind === 'code_burst' ? facing * 95 : kind === 'binary_mote' ? (this.rand() - 0.5) * 28 : 0;
        tg.vy =
          kind === 'cmd_tag'
            ? -24
            : kind === 'enter_key'
              ? 85
              : kind === 'binary_mote'
                ? -44 - this.rand() * 26
                : 0;
        tg.kind = kind;
        tg.text = text;
        tg.color = color;
        tg.width = width;
        tg.height = height;
        tg.facing = facing;
        tg.life = duration;
        tg.maxLife = duration;
        return;
      }
    }
  }

  private spawnSmearWedge(
    p0x: number,
    p0y: number,
    p1x: number,
    p1y: number,
    p2x: number,
    p2y: number,
    p3x: number,
    p3y: number,
    color: string,
    coreColor: string,
    duration: number
  ): void {
    const life = Math.min(duration, COMBAT_TUNING.TRAIL_LIFE_MAX);
    for (let i = 0; i < this.smears.length; i++) {
      const s = this.smears[i];
      if (!s.active) {
        s.active = true;
        s.p0x = p0x;
        s.p0y = p0y;
        s.p1x = p1x;
        s.p1y = p1y;
        s.p2x = p2x;
        s.p2y = p2y;
        s.p3x = p3x;
        s.p3y = p3y;
        s.color = color;
        s.coreColor = coreColor;
        s.life = life;
        s.maxLife = life;
        return;
      }
    }
  }

  private spawnKineticCone(
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    color: string,
    coreColor: string,
    duration: number
  ): void {
    for (let i = 0; i < this.kineticCones.length; i++) {
      const kc = this.kineticCones[i];
      if (!kc.active) {
        kc.active = true;
        kc.x = x;
        kc.y = y;
        kc.angle = angle;
        kc.length = length;
        kc.width = width;
        kc.color = color;
        kc.coreColor = coreColor;
        kc.life = duration;
        kc.maxLife = duration;
        return;
      }
    }
  }

  private spawnCrackleBolt(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    duration: number
  ): void {
    this.enforceParticleBudget();
    let chosen = -1;
    let oldestSeq = Infinity;
    for (let i = 0; i < this.crackleBolts.length; i++) {
      const c = this.crackleBolts[i];
      if (!c.active) {
        chosen = i;
        break;
      }
      if (c.spawnSeq < oldestSeq) {
        oldestSeq = c.spawnSeq;
        chosen = i;
      }
    }
    if (chosen >= 0) {
      const c = this.crackleBolts[chosen];
      const life = Math.min(duration, COMBAT_TUNING.TRAIL_LIFE_MAX);
      c.active = true;
      c.spawnSeq = ++this.particleSeq;
      c.x1 = x1;
      c.y1 = y1;
      c.x2 = x2;
      c.y2 = y2;
      c.color = color;
      c.life = life;
      c.maxLife = life;
      c.seed = Math.floor(this.rand() * 10000);
    }
  }

  private spawnCrackleCluster(x: number, y: number, count: number, color: string): void {
    for (let i = 0; i < count; i++) {
      const a = this.rand() * Math.PI * 2;
      const len = (28 + this.rand() * 44) * COMBAT_TUNING.PARTICLE_SIZE_SCALE;
      this.spawnCrackleBolt(
        x + (this.rand() - 0.5) * 20,
        y + (this.rand() - 0.5) * 20,
        x + Math.cos(a) * len,
        y + Math.sin(a) * len,
        color,
        0.12 + this.rand() * 0.06
      );
    }
  }

  private triggerSlowMo(duration: number, withBoom: boolean): void {
    if (this.koSlowMoTimer > 0) return;
    this.slowMoTimer = Math.max(this.slowMoTimer, duration);
    this.slowMoDuration = Math.max(this.slowMoDuration, duration);
    this.timeScale = COMBAT_TUNING.SLOWMO_SCALE;
    if (withBoom) {
      this.soundQueue.push({ type: 'slowmo_boom' });
    }
  }

  private triggerImpactFlash(
    mode: ImpactFlashMode = 'bw',
    frames: number = COMBAT_TUNING.IMPACT_FLASH_FRAMES,
    epicX?: number,
    epicY?: number
  ): void {
    if (this.reduceFlashing) return;
    // Strict photosensitivity cap: <= 3 flashes per rolling 1.0s window
    const now = this.worldTime;
    while (this.impactFlashTimestamps.length > 0 && now - this.impactFlashTimestamps[0] > 1.0) {
      this.impactFlashTimestamps.shift();
    }
    if (this.impactFlashTimestamps.length >= 3) {
      return;
    }
    this.impactFlashTimestamps.push(now);
    if (epicX !== undefined) this.impactEpicenterX = epicX;
    if (epicY !== undefined) this.impactEpicenterY = epicY;
    this.impactFlashMode = mode;
    this.impactFlashFrames = Math.max(this.impactFlashFrames, Math.min(4, frames));
    this.impactFlashInvert = mode === 'void_invert';
  }

  private updateImpactFlash(): void {
    if (this.impactFlashFrames > 0) {
      this.impactFlashFrames -= 1;
      this.impactFlashInvert = this.impactFlashFrames % 2 === 1;
    }
  }

  private addShake(amount: number, dirX: number, dirY: number): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
    const len = Math.hypot(dirX, dirY) || 1;
    this.shakeDirX = dirX / len;
    this.shakeDirY = dirY / len;
  }

  private updateCameraShake(dt: number): void {
    this.shakeTime += dt;
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    const sq = this.shakeTrauma * this.shakeTrauma;
    const mag = sq * 22;
    if (mag > 0.15) {
      const t = this.shakeTime;
      const waveX = Math.sin(t * 47.3) * 0.55 + Math.sin(t * 91.7 + 1.3) * 0.3 + Math.sin(t * 143.1 + 2.7) * 0.15;
      const waveY = Math.cos(t * 53.1 + 0.7) * 0.55 + Math.sin(t * 87.9 + 2.1) * 0.3 + Math.cos(t * 137.3 + 0.4) * 0.15;
      const dirKick = Math.sin(t * 64.0) * 0.62;
      const s = this.shakeScale;
      this.shakeOffsetX = s > 0 ? (waveX * mag * 0.78 + this.shakeDirX * mag * dirKick) * s : 0;
      this.shakeOffsetY = s > 0 ? (waveY * mag * 0.78 + this.shakeDirY * mag * dirKick) * s : 0;
      this.shakeRoll = s > 0 ? (Math.sin(t * 41.7 + 0.9) * 0.65 + Math.cos(t * 79.3) * 0.35) * sq * 0.016 * s : 0;
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
      this.shakeRoll = 0;
    }
  }

  private updateCamera(dt: number): void {
    const midX = (this.player.x + this.dummy.x) * 0.5;
    const midY = Math.min(this.player.y, this.dummy.y) - 96;
    const separation = Math.abs(this.player.x - this.dummy.x);

    const inCutscene = this.awakeningCutsceneTimer > 0;
    const crimsonUltActor = this.crimsonUltS1ActiveSlot
      ? this.crimsonUltS1ActiveSlot === 'player' ? this.player : this.dummy
      : null;
    const inCrimsonUltS1 =
      crimsonUltActor !== null &&
      crimsonUltActor.crimsonUltS1Phase !== 'none' &&
      crimsonUltActor.crimsonUltS1Phase !== 'windup' &&
      crimsonUltActor.crimsonUltS1Phase !== 'lunge';
    const inCrimsonWallExec =
      this.crimsonWallExec.active &&
      this.crimsonWallExec.phase !== 'none' &&
      this.crimsonWallExec.phase !== 'windup';
    const inAzureUltS2 =
      this.azureUltS2.active &&
      this.azureUltS2.phase !== 'none' &&
      this.azureUltS2.phase !== 'windup';
    const inLockoutGrab = this.lockoutGrab.active;
    const inSuplexGrab = this.americanSuplexGrab.active;
    const inStrengthKnee = this.strengthKneeGrab.active;
    const inStrengthRagdoll = this.strengthRagdoll.active;
    const inStrengthApex = this.strengthDevastation.active;
    const inRealManSniperSlowMo =
      this.realManZFeed.active &&
      !this.realManZFeed.fullscreenActive &&
      this.realManZFeed.slowMoActive;
    const inRealManLambo = this.realManLambo.active;
    const maxCombo = Math.max(this.comboCount, this.botComboCount);
    const comboZoomBoost = Math.min(0.18, maxCombo * 0.032);
    const slowMoZoomBoost = this.koSlowMoTimer > 0 ? 0.24 : this.slowMoTimer > 0 ? 0.14 : 0;

    const inPhysicistCam = this.physicistScene.activeSkill !== 'none' && this.physicistScene.cameraOverride !== null;
    let targetZoom = 1.04;
    if (inPhysicistCam && this.physicistScene.cameraOverride) {
      targetZoom = this.physicistScene.cameraOverride.zoom;
    } else if (inCutscene) {
      targetZoom = this.cutsceneCamZoom;
    } else if (inCrimsonUltS1 && crimsonUltActor) {
      if (crimsonUltActor.crimsonUltS1Phase === 'kick_launch') {
        targetZoom = 1.08;
      } else if (crimsonUltActor.crimsonUltS1Phase === 'leap_slash') {
        targetZoom = 1.18;
      } else if (crimsonUltActor.crimsonUltS1Phase === 'vanish_pan') {
        targetZoom = 1.48;
      } else if (crimsonUltActor.crimsonUltS1Phase === 'clones_rush') {
        targetZoom = 1.16;
      } else {
        targetZoom = 1.02;
      }
    } else if (inCrimsonWallExec) {
      const ph = this.crimsonWallExec.phase;
      targetZoom =
        ph === 'yank_slowmo'
          ? 1.46
          : ph === 'flame_cleave'
          ? 1.38
          : ph === 'flame_raise'
          ? 1.24
          : ph === 'wall_pin' || ph === 'blink_grab'
          ? 1.40
          : ph === 'chest_impale'
          ? 1.32
          : ph === 'windup'
          ? 1.08
          : 1.16;
    } else if (inAzureUltS2) {
      const ph = this.azureUltS2.phase;
      targetZoom =
        ph === 'stomp_shatter'
          ? 1.42
          : ph === 'sky_launch_hold'
          ? 1.18
          : ph === 'dragon_coil'
          ? 0.86
          : ph === 'dive_rend'
          ? 1.06
          : 0.82;
    } else if (inLockoutGrab) {
      targetZoom = 1.44;
    } else if (inRealManSniperSlowMo) {
      targetZoom = 1.54;
    } else if (inRealManLambo) {
      targetZoom = 0.94;
    } else if (inStrengthApex) {
      const t = this.strengthDevastation.timer;
      if (t < COMBAT_TUNING.STRENGTH_APEX_ACT1_END) {
        targetZoom = t >= 0.55 && t <= 1.0 ? 1.56 : 1.26;
      } else if (t < COMBAT_TUNING.STRENGTH_APEX_ACT2_END) {
        // Tight close-up directly onto Super Strength's coiled fist & knuckle pressure rings!
        targetZoom = 1.68;
      } else {
        targetZoom = t < 5.39 ? 1.54 : 0.96;
      }
    } else if (inStrengthKnee) {
      targetZoom = this.strengthKneeGrab.timer < 0.86 ? 1.54 : 1.02;
    } else if (inStrengthRagdoll) {
      targetZoom = 1.24;
    } else if (inSuplexGrab) {
      targetZoom = this.americanSuplexGrab.slammed ? 1.18 : 1.32;
    } else if (this.koSlowMoTimer > 0) {
      targetZoom = 1.34;
    } else if (separation < 240) {
      targetZoom = 1.14 + comboZoomBoost + slowMoZoomBoost;
    } else if (separation > 780) {
      targetZoom = 0.82;
    } else {
      const t = (separation - 240) / (780 - 240);
      targetZoom = 1.14 - t * 0.32 + comboZoomBoost * (1 - t * 0.5) + slowMoZoomBoost;
    }
    targetZoom = clamp(targetZoom, inPhysicistCam ? 0.68 : 0.8, inCutscene || inPhysicistCam ? 1.95 : inStrengthApex ? 1.74 : inRealManSniperSlowMo || inLockoutGrab || inStrengthKnee ? 1.58 : 1.4);

    let focusX = midX;
    let focusY = midY;
    if (inPhysicistCam && this.physicistScene.cameraOverride) {
      focusX = this.physicistScene.cameraOverride.x;
      focusY = this.physicistScene.cameraOverride.y;
    } else if (inCutscene) {
      focusX = this.ultCenterX + this.cutsceneCamOffsetX;
      focusY = this.ultCenterY + this.cutsceneCamOffsetY;
    } else if (inCrimsonUltS1 && crimsonUltActor) {
      focusX = crimsonUltActor.crimsonUltS1TargetX;
      focusY =
        crimsonUltActor.crimsonUltS1Phase === 'kick_launch'
          ? ARENA.FLOOR_Y - 140
          : crimsonUltActor.crimsonUltS1Phase === 'leap_slash'
          ? crimsonUltActor.crimsonUltS1TargetY - 32
          : crimsonUltActor.crimsonUltS1Phase === 'vanish_pan'
          ? crimsonUltActor.crimsonUltS1TargetY - 42
          : crimsonUltActor.crimsonUltS1TargetY - 72;
    } else if (inCrimsonWallExec) {
      const ex = this.crimsonWallExec;
      if (ex.phase === 'throw' || ex.phase === 'chest_impale' || ex.phase === 'impale_flight') {
        focusX = ex.bladeX;
        focusY = ex.bladeY - 12;
      } else {
        focusX = ex.targetWallX - ex.throwDir * 36;
        focusY = ex.wallPinY - 38;
      }
    } else if (inAzureUltS2) {
      const az = this.azureUltS2;
      const actor = az.ownerSlot === 'player' ? this.player : this.dummy;
      if (az.phase === 'stomp_shatter') {
        focusX = actor.x;
        focusY = ARENA.FLOOR_Y - 14;
      } else if (az.phase === 'sky_launch_hold' || az.phase === 'dragon_coil') {
        // Positive +58 offset compensates for renderer's 0.62 floorAnchorRatio -> centers airborne Azure in viewport!
        focusX = actor.x;
        focusY = actor.y + 58;
      } else if (az.phase === 'dive_rend') {
        focusX = actor.x * 0.6 + az.targetX * 0.4;
        focusY = actor.y + 28;
      } else {
        focusX = az.targetX;
        focusY = ARENA.FLOOR_Y - 62;
      }
    } else if (inLockoutGrab) {
      // Position locked fighters in lower-center so the holographic Target Inspector sits cleanly directly above them
      focusX = this.lockoutGrab.centerX;
      focusY = this.lockoutGrab.centerY - 122;
    } else if (inRealManSniperSlowMo) {
      focusX = this.realManZFeed.targetHeadX;
      focusY = this.realManZFeed.targetHeadY - 14;
    } else if (inRealManLambo) {
      focusX = (this.realManLambo.x + midX) * 0.5;
      focusY = ARENA.FLOOR_Y - 104;
    } else if (inStrengthApex) {
      const attacker = this.strengthDevastation.attackerSlot === 'player' ? this.player : this.dummy;
      const victim = this.strengthDevastation.victimSlot === 'player' ? this.player : this.dummy;
      const atkPose = attacker.slot === 'player' ? this.playerPose : this.dummyPose;
      const vicPose = victim.slot === 'player' ? this.playerPose : this.dummyPose;
      const t = this.strengthDevastation.timer;
      if (t < COMBAT_TUNING.STRENGTH_APEX_ACT1_END) {
        focusX = (attacker.x + victim.x) * 0.5;
        focusY = victim.y - 54;
      } else if (t < COMBAT_TUNING.STRENGTH_APEX_ACT2_END) {
        focusX = atkPose.handR.x + this.strengthDevastation.facing * 12;
        focusY = atkPose.handR.y - 8;
      } else if (t < 5.39) {
        focusX = vicPose.head.x;
        focusY = vicPose.head.y + 8;
      } else {
        focusX = midX;
        focusY = ARENA.FLOOR_Y - 90;
      }
    } else if (inStrengthKnee) {
      const attacker = this.strengthKneeGrab.attackerSlot === 'player' ? this.player : this.dummy;
      const victim = this.strengthKneeGrab.victimSlot === 'player' ? this.player : this.dummy;
      focusX = this.strengthKneeGrab.timer < 0.86 ? (attacker.x + victim.x) * 0.5 : midX;
      focusY = this.strengthKneeGrab.timer < 0.86 ? ARENA.FLOOR_Y - 72 : Math.min(ARENA.FLOOR_Y - 96, victim.y - 36);
    } else if (inStrengthRagdoll) {
      const attacker = this.strengthRagdoll.attackerSlot === 'player' ? this.player : this.dummy;
      focusX = attacker.x;
      focusY = ARENA.FLOOR_Y - 92;
    } else if (inSuplexGrab) {
      focusX = this.americanSuplexGrab.startX - this.americanSuplexGrab.facing * 24;
      focusY = ARENA.FLOOR_Y - 118;
    } else if (this.koSlowMoTimer > 0 && this.winner) {
      const loser = this.winner === 'player' ? this.dummy : this.player;
      focusX = midX * 0.35 + loser.x * 0.65;
      focusY = loser.y - 80;
    }

    const cinematicCam =
      inPhysicistCam ||
      inCutscene ||
      inAzureUltS2 ||
      inLockoutGrab ||
      inSuplexGrab ||
      inStrengthKnee ||
      inStrengthRagdoll ||
      inStrengthApex ||
      (this.realManZFeed.active && !this.realManZFeed.fullscreenActive && this.realManZFeed.slowMoActive);
    // Eased velocity look-ahead so fast dashes & launches lead smoothly without whipping
    const avgVx = (this.player.vx + this.dummy.vx) * 0.5;
    const targetLookAhead = cinematicCam ? 0 : clamp(avgVx * 0.12, -92, 92);
    const lookAlpha = 1 - Math.exp(-5.5 * dt);
    this.cameraLookAheadX += (targetLookAhead - this.cameraLookAheadX) * lookAlpha;
    const aimedFocusX = focusX + this.cameraLookAheadX;

    // Clamp the visible viewport rectangle based on current zoom so camera never exposes outside arena
    const halfViewW = 640 / Math.max(0.78, targetZoom);
    const minCamX = cinematicCam ? 160 : clamp(halfViewW * 0.72, 220, 560);
    const clampedX = clamp(aimedFocusX, minCamX, ARENA.WIDTH - minCamX);
    const clampedY = clamp(focusY, cinematicCam ? 180 : 270, ARENA.FLOOR_Y - (cinematicCam ? 12 : 88));

    const panRate = cinematicCam ? 11.5 : 7.5;
    const zoomRate = cinematicCam ? 9.5 : 6.2;
    const panAlpha = 1 - Math.exp(-panRate * dt);
    const zoomAlpha = 1 - Math.exp(-zoomRate * dt);
    this.cameraX += (clampedX - this.cameraX) * panAlpha;
    this.cameraY += (clampedY - this.cameraY) * panAlpha;
    this.cameraZoom += (targetZoom - this.cameraZoom) * zoomAlpha;
  }

  public setStage(stageId: ArenaStageId): void {
    this.stageId = stageId;
  }

  public setAccessibility(shakeScale: number, reduceFlashing: boolean): void {
    this.shakeScale = clamp(shakeScale, 0, 1);
    this.reduceFlashing = reduceFlashing;
    if (this.shakeScale === 0) {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
      this.shakeRoll = 0;
    }
  }

  public triggerFeedbackTier(
    tier: FeedbackTier,
    x: number,
    y: number,
    dirX = 0,
    dirY = 0,
    color = '#ff2a4b',
    applyHitstop = true
  ): void {
    if (tier === 'small') {
      this.addShake(0.14, dirX, dirY);
      return;
    }
    if (tier === 'medium') {
      this.addShake(0.36, dirX, dirY);
      if (applyHitstop) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.048);
      }
      this.chromaKick = Math.max(this.chromaKick, 0.34);
      this.cameraZoomKick = Math.max(this.cameraZoomKick, 0.028);
      this.spawnScreenRipple(x, y, 145, 0.24, color, 0.65);
      return;
    }
    // large tier: finishers, heavy hits, ults, guard breaks, KOs
    this.addShake(0.76, dirX, dirY);
    if (applyHitstop) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.105);
    }
    this.impactEpicenterX = x;
    this.impactEpicenterY = y;
    this.chromaKick = Math.max(this.chromaKick, 0.88);
    this.cameraZoomKick = Math.max(this.cameraZoomKick, 0.085);
    this.spawnScreenRipple(x, y, 240, 0.34, color, 1.0);
  }

  public spawnScreenRipple(
    x: number,
    y: number,
    maxRadius: number,
    duration: number,
    color: string,
    strength = 1,
    bypassThrottle = false
  ): void {
    if (!bypassThrottle && this.screenRippleCooldown > 0) return;
    this.screenRippleCooldown = 0.2;
    let slot = this.screenRipples.find((r) => !r.active);
    if (!slot) {
      // Reuse oldest active ripple in ring buffer
      slot = this.screenRipples.reduce((a, b) => (a.life < b.life ? a : b));
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = 16;
    slot.maxRadius = maxRadius;
    slot.life = duration;
    slot.maxLife = duration;
    slot.color = color;
    slot.strength = clamp(strength, 0.2, 1.2);
  }

  public spawnGroundScorch(
    x: number,
    y: number,
    radius: number,
    hotColor: string,
    bypassThrottle = false
  ): void {
    if (!bypassThrottle && this.groundScorchCooldown > 0) return;
    this.groundScorchCooldown = 0.55;
    let slot = this.groundScorches.find((g) => !g.active);
    if (!slot) {
      slot = this.groundScorches.reduce((a, b) => (a.life < b.life ? a : b));
    }
    slot.active = true;
    slot.x = clamp(x, 60, ARENA.WIDTH - 60);
    slot.y = y;
    slot.radius = radius;
    slot.life = 8.0;
    slot.maxLife = 8.0;
    slot.hotColor = hotColor;
  }

  public updatePostFx(realDt: number): void {
    if (this.groundScorchCooldown > 0) this.groundScorchCooldown = Math.max(0, this.groundScorchCooldown - realDt);
    if (this.floorDustCooldown > 0) this.floorDustCooldown = Math.max(0, this.floorDustCooldown - realDt);
    if (this.screenRippleCooldown > 0) this.screenRippleCooldown = Math.max(0, this.screenRippleCooldown - realDt);
    if (this.chromaKick > 0) {
      this.chromaKick *= Math.exp(-8.5 * realDt);
      if (this.chromaKick < 0.005) this.chromaKick = 0;
    }
    if (this.cameraZoomKick > 0) {
      this.cameraZoomKick *= Math.exp(-10.5 * realDt);
      if (this.cameraZoomKick < 0.001) this.cameraZoomKick = 0;
    }
    for (let i = 0; i < this.screenRipples.length; i++) {
      const sr = this.screenRipples[i];
      if (!sr.active) continue;
      sr.life -= realDt;
      if (sr.life <= 0) {
        sr.active = false;
        continue;
      }
      const p = 1 - sr.life / sr.maxLife;
      const eased = 1 - Math.pow(1 - p, 3);
      sr.radius = 16 + (sr.maxRadius - 16) * eased;
    }
    for (let i = 0; i < this.groundScorches.length; i++) {
      const gs = this.groundScorches[i];
      if (!gs.active) continue;
      gs.life -= realDt;
      if (gs.life <= 0) gs.active = false;
    }
  }

  private updateVfx(simDt: number, realDt: number): void {
    for (let i = 0; i < this.azureDragonHeadFades.length; i++) {
      const dh = this.azureDragonHeadFades[i];
      if (!dh.active) continue;
      dh.age += realDt;
      if (dh.age >= dh.maxAge) dh.active = false;
    }
    this.updatePostFx(realDt);
    for (let i = 0; i < this.slashArcs.length; i++) {
      const a = this.slashArcs[i];
      if (!a.active) continue;
      a.life -= simDt;
      if (a.life <= 0) a.active = false;
    }
    for (let i = 0; i < this.impactCores.length; i++) {
      const ic = this.impactCores[i];
      if (!ic.active) continue;
      ic.life -= simDt;
      if (ic.life <= 0) ic.active = false;
    }
    for (let i = 0; i < this.inkSmokeWisps.length; i++) {
      const sw = this.inkSmokeWisps[i];
      if (!sw.active) continue;
      sw.life -= simDt;
      if (sw.life <= 0) {
        sw.active = false;
        continue;
      }
      const drag = Math.pow(0.91, simDt * 60);
      sw.vx *= drag;
      sw.vy = sw.vy * drag - 32 * simDt;
      sw.x += sw.vx * simDt;
      sw.y += sw.vy * simDt;
      sw.rotation += sw.rotSpeed * simDt;
      sw.radius += 26 * simDt;
    }
    for (let i = 0; i < this.floorDustPuffs.length; i++) {
      const fd = this.floorDustPuffs[i];
      if (!fd.active) continue;
      fd.life -= simDt;
      if (fd.life <= 0) {
        fd.active = false;
        continue;
      }
      const drag = Math.pow(0.89, simDt * 60);
      fd.vx *= drag;
      fd.vy = fd.vy * drag - 18 * simDt;
      fd.x += fd.vx * simDt;
      fd.y = Math.min(ARENA.FLOOR_Y + 3, fd.y + fd.vy * simDt);
      fd.radius += 22 * simDt;
      fd.stretchX += 0.65 * simDt;
    }
    for (let i = 0; i < this.kineticCones.length; i++) {
      const kc = this.kineticCones[i];
      if (!kc.active) continue;
      kc.life -= simDt;
      if (kc.life <= 0) kc.active = false;
    }
    for (let i = 0; i < this.smears.length; i++) {
      const m = this.smears[i];
      if (!m.active) continue;
      m.life -= simDt;
      if (m.life <= 0) m.active = false;
    }
    for (let i = 0; i < this.crackleBolts.length; i++) {
      const c = this.crackleBolts[i];
      if (!c.active) continue;
      c.life -= simDt;
      if (c.life <= 0) c.active = false;
    }
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.life -= simDt;
      if (s.life <= 0) {
        s.active = false;
        continue;
      }
      s.vx *= Math.pow(s.drag, simDt * 60);
      s.vy = s.vy * Math.pow(s.drag, simDt * 60) + s.gravity * simDt;
      s.x += s.vx * simDt;
      s.y += s.vy * simDt;
      if (s.y > ARENA.FLOOR_Y) {
        s.y = ARENA.FLOOR_Y;
        s.vy *= -0.35;
        s.vx *= 0.72;
      }
    }
    for (let i = 0; i < this.bloodDroplets.length; i++) {
      const b = this.bloodDroplets[i];
      if (!b.active) continue;
      b.life -= simDt;
      if (b.life <= 0) {
        b.active = false;
        continue;
      }
      b.vy += 1750 * simDt;
      b.vx *= Math.pow(0.985, simDt * 60);
      b.x += b.vx * simDt;
      b.y += b.vy * simDt;

      if (b.y >= ARENA.FLOOR_Y) {
        b.active = false;
        if (this.rand() < 0.42) {
          this.spawnBloodStain('floor', clamp(b.x, ARENA.LEFT_WALL - 30, ARENA.RIGHT_WALL + 30), ARENA.FLOOR_Y + 2 + this.rand() * 14, b.radius * (2.6 + this.rand() * 2.0), b.radius * (0.7 + this.rand() * 0.5), 0);
        }
      } else if (b.canWallStain && b.life < b.maxLife * 0.52 && b.y > 235 && b.y < ARENA.FLOOR_Y - 22 && this.rand() < 0.08) {
        b.active = false;
        this.spawnBloodStain('wall', b.x, b.y, b.radius * 2.2, b.radius * 1.9, Math.atan2(b.vy, b.vx));
      }
    }
    for (let i = 0; i < this.bloodMist.length; i++) {
      const m = this.bloodMist[i];
      if (!m.active) continue;
      m.life -= simDt;
      if (m.life <= 0) {
        m.active = false;
        continue;
      }
      m.x += m.vx * simDt;
      m.y += m.vy * simDt;
      m.vx *= Math.pow(0.9, simDt * 60);
      m.vy *= Math.pow(0.9, simDt * 60);
      m.radius = m.maxRadius * (1 - (m.life / m.maxLife) * 0.65);
    }
    for (let i = 0; i < this.bloodStains.length; i++) {
      const st = this.bloodStains[i];
      if (!st.active) continue;
      st.life -= realDt;
      if (st.life <= 0) st.active = false;
    }
    for (let i = 0; i < this.stoneCracks.length; i++) {
      const sc = this.stoneCracks[i];
      if (!sc.active) continue;
      if (sc.fadeOutTimer >= 0) {
        sc.fadeOutTimer -= realDt;
        if (sc.fadeOutTimer <= 0) {
          sc.active = false;
          sc.fadeOutTimer = -1;
        }
      }
    }
    for (let i = 0; i < this.rockDebris.length; i++) {
      const r = this.rockDebris[i];
      if (!r.active) continue;
      r.life -= simDt;
      if (r.life <= 0) {
        r.active = false;
        continue;
      }
      r.vy += 1900 * simDt;
      r.x += r.vx * simDt;
      r.y += r.vy * simDt;
      r.angle += r.vAngle * simDt;
      if (r.y >= ARENA.FLOOR_Y) {
        r.y = ARENA.FLOOR_Y;
        r.vy *= -0.42;
        r.vx *= 0.68;
        r.vAngle *= 0.7;
      }
    }
    for (let i = 0; i < this.moltenScars.length; i++) {
      const ms = this.moltenScars[i];
      if (!ms.active) continue;
      ms.age += realDt;
      if (ms.fadeOutTimer >= 0) {
        ms.fadeOutTimer -= realDt;
        if (ms.fadeOutTimer <= 0) {
          ms.active = false;
          ms.fadeOutTimer = -1;
        }
      }
    }
    for (let i = 0; i < this.shockwaves.length; i++) {
      const w = this.shockwaves[i];
      if (!w.active) continue;
      w.life -= simDt;
      if (w.life <= 0) {
        w.active = false;
        continue;
      }
      const prog = 1 - w.life / w.maxLife;
      w.radius = w.maxRadius * (1 - (1 - prog) * (1 - prog));
    }
    for (let i = 0; i < this.afterimages.length; i++) {
      const img = this.afterimages[i];
      if (!img.active) continue;
      img.life -= simDt;
      if (img.life <= 0) img.active = false;
    }
    for (let i = 0; i < this.floatingNumbers.length; i++) {
      const fn = this.floatingNumbers[i];
      if (!fn.active) continue;
      fn.life -= realDt;
      if (fn.life <= 0) {
        fn.active = false;
        continue;
      }
      fn.x += fn.vx * realDt;
      fn.y += fn.vy * realDt;
      fn.vy += 210 * realDt;
    }
    for (let i = 0; i < this.adminTags.length; i++) {
      const tg = this.adminTags[i];
      if (!tg.active) continue;
      tg.life -= realDt;
      if (tg.life <= 0) {
        tg.active = false;
        continue;
      }
      tg.x += tg.vx * realDt;
      tg.y += tg.vy * realDt;
      if (tg.kind === 'enter_key' && tg.y > ARENA.FLOOR_Y - 22) {
        tg.y = ARENA.FLOOR_Y - 22;
        tg.vy = 0;
      }
    }
    // Phase 9: The American 3.0s bouncing brass casings, 3.5s suplex craters & 3.5s cascading fireworks
    for (let i = 0; i < this.americanCasings.length; i++) {
      const cs = this.americanCasings[i];
      if (!cs.active) continue;
      cs.life -= realDt;
      if (cs.life <= 0) {
        cs.active = false;
        continue;
      }
      cs.vy += 1780 * simDt;
      cs.x += cs.vx * simDt;
      cs.y += cs.vy * simDt;
      cs.angle += cs.vAngle * simDt;
      if (cs.y >= ARENA.FLOOR_Y - 2) {
        cs.y = ARENA.FLOOR_Y - 2;
        if (Math.abs(cs.vy) > 45) {
          cs.vy *= -0.46;
          cs.vx *= 0.68;
          cs.vAngle *= 0.62;
          cs.bounces += 1;
        } else {
          cs.vy = 0;
          cs.vx *= Math.pow(0.82, simDt * 60);
          cs.vAngle *= 0.5;
        }
      }
    }
    for (let i = 0; i < this.americanSuplexCraters.length; i++) {
      const cr = this.americanSuplexCraters[i];
      if (!cr.active) continue;
      cr.life -= realDt;
      if (cr.life <= 0) cr.active = false;
    }
    for (let i = 0; i < this.americanFireworks.length; i++) {
      const fw = this.americanFireworks[i];
      if (!fw.active) continue;
      if (!fw.burst) {
        fw.y += fw.vy * realDt;
        fw.vy += 320 * realDt;
        if (fw.y <= fw.targetY || fw.vy >= -40) {
          fw.burst = true;
          fw.burstTime = 0;
          fw.life = 3.5;
          fw.maxLife = 3.5;
        }
      } else {
        fw.burstTime += realDt;
        fw.life -= realDt;
        if (fw.life <= 0) fw.active = false;
      }
    }
    // Phase 11: Super Strength spatial air-tear rifts
    for (let i = 0; i < this.strengthAirTears.length; i++) {
      const at = this.strengthAirTears[i];
      if (!at.active) continue;
      at.life -= realDt;
      if (at.life <= 0) at.active = false;
    }

    // Fighter #9 Horse: Toxic Gas Clouds (Super Bomb, Laxative Eruption DoT, Nuclear Column)
    for (let i = 0; i < this.horseGasClouds.length; i++) {
      const g = this.horseGasClouds[i];
      if (!g.active) continue;
      g.life -= simDt;
      if (g.life <= 0) {
        g.active = false;
        continue;
      }
      g.x += g.vx * simDt;
      g.y += g.vy * simDt;
      g.vx *= Math.pow(0.95, simDt * 60);
      g.radius = approach(g.radius, g.maxRadius, simDt * (g.kind === 'nuke_column' ? 420 : 210));
      g.tickTimer -= simDt;
      const attacker = g.owner === 'player' ? this.player : this.dummy;
      const target = g.owner === 'player' ? this.dummy : this.player;

      if (g.kind === 'super_bomb' && !attacker.hitApplied && g.hitCount === 0) {
        const dx = Math.abs(target.x - g.x);
        const dy = Math.abs(target.y - 46 - g.y);
        if (dx <= g.radius + 32 && dy <= g.radius + 48) {
          g.hitCount = 1;
          attacker.hitApplied = true;
          const prevHp = target.hp;
          const wasBlocked =
            target.action === 'block' ||
            (target.isDummy && this.dummyMode === 'auto-block' && !this.dummyForcedActive);
          this.applyHit(attacker, target, {
            damage: COMBAT_TUNING.HORSE_SUPER_BOMB_DAMAGE,
            knockbackX: g.facing * 240,
            knockbackY: 0,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
            hitstop: 0.072,
            isHeavy: true,
            isFinisher: false,
            piercesBlock: false,
            impactX: target.x,
            impactY: target.y - 54,
            slashAngle: 0,
            accentColor: '#84cc16',
            hitSound: 'fart_blast',
          });
          if (!wasBlocked && target.hp < prevHp && target.gaggingStunTimer <= 0) {
            const gagDur = Math.min(1.1, COMBAT_TUNING.HORSE_GAGGING_STUN_DURATION);
            target.gaggingStunTimer = gagDur;
            target.actionDuration = Math.min(target.actionDuration || gagDur, gagDur);
            this.spawnFloatingNumber(target.x, target.y - 112, 'GAGGING! 1.1s', '#84cc16', 1.15, true);
          }
        }
      } else if (g.kind === 'laxative' && g.tickTimer <= 0 && g.hitCount < 4) {
        const dx = Math.abs(target.x - g.x);
        const dy = Math.abs(target.y - 46 - g.y);
        if (dx <= g.radius + 28 && dy <= g.radius + 46) {
          g.tickTimer = 0.28;
          g.hitCount += 1;
          this.applyHit(attacker, target, {
            damage: COMBAT_TUNING.HORSE_LAXATIVE_GAS_DOT,
            knockbackX: g.facing * 95,
            knockbackY: 0,
            energyGain: 1,
            hitstop: 0.025,
            isHeavy: false,
            isFinisher: false,
            piercesBlock: false,
            impactX: target.x,
            impactY: target.y - 48,
            slashAngle: 0,
            accentColor: '#84cc16',
            hitSound: 'fart_strain',
          });
        }
      }
    }

    // Fighter #9 Horse: Flying Brown Mud Projectiles (contact dmg + -20% speed debuff + persistent splat decals)
    for (let i = 0; i < this.horseMudProjectiles.length; i++) {
      const m = this.horseMudProjectiles[i];
      if (!m.active) continue;
      m.life -= simDt;
      if (m.life <= 0) {
        m.active = false;
        continue;
      }
      m.vy += 1260 * simDt;
      m.x += m.vx * simDt;
      m.y += m.vy * simDt;
      m.spin += m.spinVel * simDt;

      const attacker = m.owner === 'player' ? this.player : this.dummy;
      const target = m.owner === 'player' ? this.dummy : this.player;
      if (Math.abs(target.x - m.x) <= m.radius + 28 && Math.abs(target.y - 48 - m.y) <= m.radius + 46) {
        m.active = false;
        const showSlowText = target.mudSlowTimer <= 4.2;
        target.mudSlowTimer = Math.max(target.mudSlowTimer, COMBAT_TUNING.HORSE_MUD_SLOW_DURATION);
        this.soundQueue.push({ type: 'mud_splat' });
        this.applyHit(attacker, target, {
          damage: COMBAT_TUNING.HORSE_LAXATIVE_MUD_DAMAGE,
          knockbackX: (m.vx >= 0 ? 1 : -1) * 140,
          knockbackY: 0,
          energyGain: 1,
          hitstop: 0.032,
          isHeavy: false,
          isFinisher: false,
          piercesBlock: false,
          impactX: m.x,
          impactY: m.y,
          slashAngle: 0,
          accentColor: '#78350f',
          hitSound: 'mud_splat',
        });
        if (showSlowText) {
          this.spawnFloatingNumber(target.x, target.y - 98, 'SPLAT! -20% SPD', '#b45309', 0.96, false);
        }
        this.spawnHorseSplatDecal(
          'floor',
          clamp(target.x + (this.rand() - 0.5) * 32, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20),
          ARENA.FLOOR_Y + 2,
          20 + this.rand() * 14,
          7 + this.rand() * 4
        );
        this.spawnSparkBurst(m.x, m.y, 7, '#78350f', 260, Math.atan2(m.vy, m.vx) + Math.PI, 1.4);
        continue;
      }

      if (m.y >= ARENA.FLOOR_Y - 3) {
        m.active = false;
        this.soundQueue.push({ type: 'mud_splat' });
        this.spawnHorseSplatDecal(
          'floor',
          clamp(m.x, ARENA.LEFT_WALL + 14, ARENA.RIGHT_WALL - 14),
          ARENA.FLOOR_Y + 2,
          22 + this.rand() * 16,
          7 + this.rand() * 5
        );
        this.spawnSparkBurst(m.x, ARENA.FLOOR_Y - 4, 5, '#78350f', 200, -Math.PI * 0.5, Math.PI * 0.85);
      } else if (m.x <= ARENA.LEFT_WALL + 8 || m.x >= ARENA.RIGHT_WALL - 8) {
        m.active = false;
        const wallX = m.x <= ARENA.LEFT_WALL + 8 ? ARENA.LEFT_WALL + 6 : ARENA.RIGHT_WALL - 6;
        this.soundQueue.push({ type: 'mud_splat' });
        this.spawnHorseSplatDecal(
          'wall',
          wallX,
          clamp(m.y, 200, ARENA.FLOOR_Y - 24),
          16 + this.rand() * 10,
          22 + this.rand() * 12
        );
        this.spawnSparkBurst(wallX, m.y, 5, '#78350f', 200, wallX < 500 ? 0 : Math.PI, 1.2);
      }
    }

    // Fighter #9 Horse: Leather Whip Arcs, Neigh Waves & Persistent Splat Decals
    for (let i = 0; i < this.horseWhipArcs.length; i++) {
      const w = this.horseWhipArcs[i];
      if (!w.active) continue;
      w.life -= realDt;
      if (w.life <= 0) w.active = false;
    }
    for (let i = 0; i < this.horseNeighWaves.length; i++) {
      const nw = this.horseNeighWaves[i];
      if (!nw.active) continue;
      nw.life -= realDt;
      nw.radius = approach(nw.radius, nw.maxRadius, realDt * 760);
      if (nw.life <= 0) nw.active = false;
    }
    for (let i = 0; i < this.horseSplatDecals.length; i++) {
      const sd = this.horseSplatDecals[i];
      if (!sd.active) continue;
      if (sd.fadeOutTimer >= 0) {
        sd.fadeOutTimer -= realDt;
        sd.life = Math.min(sd.life, Math.max(0, sd.fadeOutTimer));
        if (sd.fadeOutTimer <= 0) {
          sd.active = false;
          sd.fadeOutTimer = -1;
          continue;
        }
      } else {
        sd.life -= realDt;
        if (sd.life <= 0) {
          sd.active = false;
          sd.fadeOutTimer = -1;
        }
      }
    }
  }

  private spawnStrengthAirTear(
    x: number,
    y: number,
    angle: number,
    length: number,
    color: string,
    maxLife: number
  ): void {
    for (let i = 0; i < this.strengthAirTears.length; i++) {
      const at = this.strengthAirTears[i];
      if (!at.active) {
        at.active = true;
        at.x = x;
        at.y = y;
        at.angle = angle;
        at.length = length;
        at.jaggedSeed = Math.floor(this.rand() * 997);
        at.life = maxLife;
        at.maxLife = maxLife;
        at.color = color;
        return;
      }
    }
  }

  private spawnImpactCore(
    x: number,
    y: number,
    angle: number,
    scale: number,
    color: string,
    coreColor: string,
    heavy: boolean
  ): void {
    let slot = this.impactCores.find((c) => !c.active);
    if (!slot) {
      slot = this.impactCores.reduce((a, b) => (a.life < b.life ? a : b));
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.angle = angle;
    slot.scale = scale;
    slot.color = color;
    slot.coreColor = coreColor;
    slot.life = heavy ? 0.21 : 0.15;
    slot.maxLife = slot.life;
    slot.seed = this.rand() * 100;
    slot.heavy = heavy;
  }

  private spawnInkSmokeTrail(
    x: number,
    y: number,
    vx: number,
    vy: number,
    count: number,
    rimColor: string,
    baseRadius = 12
  ): void {
    const n = Math.min(8, Math.max(1, count));
    for (let k = 0; k < n; k++) {
      let slot = this.inkSmokeWisps.find((w) => !w.active);
      if (!slot) {
        slot = this.inkSmokeWisps.reduce((a, b) => (a.life < b.life ? a : b));
      }
      slot.active = true;
      slot.x = x + (this.rand() - 0.5) * 20;
      slot.y = y + (this.rand() - 0.5) * 20;
      slot.vx = vx * (0.55 + this.rand() * 0.7) + (this.rand() - 0.5) * 75;
      slot.vy = vy * (0.35 + this.rand() * 0.4) - 8 - this.rand() * 20;
      slot.radius = baseRadius * (0.72 + this.rand() * 0.65);
      slot.rotation = this.rand() * Math.PI * 2;
      slot.rotSpeed = (this.rand() - 0.5) * 5.2;
      slot.stretch = 1.25 + this.rand() * 0.75;
      slot.life = 0.22 + this.rand() * 0.16;
      slot.maxLife = slot.life;
      slot.color = '#09080f';
      slot.rimColor = rimColor;
    }
  }

  private spawnFloorDustPlume(
    x: number,
    dir: number,
    count: number,
    intensity = 1,
    bypassThrottle = false
  ): void {
    if (!bypassThrottle && this.floorDustCooldown > 0) return;
    this.floorDustCooldown = 0.22;
    const n = Math.min(5, Math.max(1, count));
    const dustColor =
      this.stageId === 'lava'
        ? '#3b241e'
        : this.stageId === 'pagoda'
          ? '#1e2436'
          : '#2b2520';
    for (let k = 0; k < n; k++) {
      let slot = this.floorDustPuffs.find((p) => !p.active);
      if (!slot) {
        slot = this.floorDustPuffs.reduce((a, b) => (a.life < b.life ? a : b));
      }
      const spreadDir = k === 0 ? -dir * 0.45 : dir * (0.4 + this.rand() * 0.95);
      slot.active = true;
      slot.x = x + (this.rand() - 0.5) * 26;
      slot.y = ARENA.FLOOR_Y - 2 - this.rand() * 8;
      slot.vx = spreadDir * (120 + this.rand() * 210) * intensity;
      slot.vy = -(16 + this.rand() * 42) * intensity;
      slot.radius = (11 + this.rand() * 11) * (0.85 + intensity * 0.25);
      slot.stretchX = 1.55 + this.rand() * 0.75;
      slot.life = 0.3 + this.rand() * 0.22;
      slot.maxLife = slot.life;
      slot.color = dustColor;
    }
  }

  private spawnSlashArc(
    x: number,
    y: number,
    facing: 1 | -1,
    radius: number,
    startAngle: number,
    endAngle: number,
    thickness: number,
    color: string,
    coreColor: string,
    duration: number,
    tilt: number
  ): void {
    for (let i = 0; i < this.slashArcs.length; i++) {
      const a = this.slashArcs[i];
      if (!a.active) {
        a.active = true;
        a.kind = 'arc';
        a.x = x;
        a.y = y;
        a.facing = facing;
        a.radius = radius;
        a.startAngle = startAngle;
        a.endAngle = endAngle;
        a.thickness = thickness;
        a.color = color;
        a.coreColor = coreColor;
        a.life = duration;
        a.maxLife = duration;
        a.tilt = tilt;
        const midAng = (startAngle + endAngle) * 0.5;
        const tipX = x + Math.cos(midAng) * radius * 0.78 * facing;
        const tipY = y + Math.sin(midAng) * radius * 0.78;
        this.spawnInkSmokeTrail(tipX, tipY, facing * 90, -24, thickness >= 34 ? 3 : 2, color, Math.min(18, thickness * 0.42));
        return;
      }
    }
  }

  private spawnSlashLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    color: string,
    coreColor: string,
    duration: number
  ): void {
    for (let i = 0; i < this.slashArcs.length; i++) {
      const a = this.slashArcs[i];
      if (!a.active) {
        a.active = true;
        a.kind = 'line';
        a.x = x1;
        a.y = y1;
        a.x2 = x2;
        a.y2 = y2;
        a.thickness = thickness;
        a.color = color;
        a.coreColor = coreColor;
        a.life = duration;
        a.maxLife = duration;
        return;
      }
    }
  }

  private spawnSpark(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    duration: number,
    drag: number,
    gravity: number,
    streak: number
  ): void {
    this.enforceParticleBudget();
    let chosen = -1;
    let oldestSeq = Infinity;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!s.active) {
        chosen = i;
        break;
      }
      if (s.spawnSeq < oldestSeq) {
        oldestSeq = s.spawnSeq;
        chosen = i;
      }
    }
    if (chosen >= 0) {
      const s = this.sparks[chosen];
      s.active = true;
      s.spawnSeq = ++this.particleSeq;
      s.x = x;
      s.y = y;
      s.vx = vx;
      s.vy = vy;
      s.size = Math.max(1.1, size * COMBAT_TUNING.PARTICLE_SIZE_SCALE);
      s.color = color;
      s.life = duration;
      s.maxLife = duration;
      s.drag = drag;
      s.gravity = gravity;
      s.streak = streak;
    }
  }

  private spawnSparkBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    speed: number,
    baseAngle: number,
    spread: number
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = baseAngle + (this.rand() - 0.5) * spread;
      const spd = speed * (0.4 + this.rand() * 0.9);
      this.spawnSpark(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        2.0 + this.rand() * 2.4,
        color,
        0.13 + this.rand() * 0.14,
        0.92,
        920,
        1.1 + this.rand() * 0.7
      );
    }
  }

  private spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    lineWidth: number,
    duration: number,
    ovalY: number,
    distortion: boolean
  ): void {
    for (let i = 0; i < this.shockwaves.length; i++) {
      const w = this.shockwaves[i];
      if (!w.active) {
        w.active = true;
        w.x = x;
        w.y = y;
        w.radius = 12;
        w.maxRadius = maxRadius;
        w.color = color;
        w.lineWidth = lineWidth;
        w.life = duration;
        w.maxLife = duration;
        w.ovalY = ovalY;
        w.distortion = distortion;
        return;
      }
    }
  }

  private spawnAfterimage(
    pose: SkeletonPose,
    fighterId: FighterId,
    tint: string,
    duration: number
  ): void {
    for (let i = 0; i < this.afterimages.length; i++) {
      const img = this.afterimages[i];
      if (!img.active) {
        img.active = true;
        img.pose = this.clonePose(pose);
        img.fighterId = fighterId;
        img.tint = tint;
        img.life = duration;
        img.maxLife = duration;
        return;
      }
    }
  }

  private spawnFloatingNumber(
    x: number,
    y: number,
    text: string,
    color: string,
    scale: number,
    isCrit: boolean
  ): void {
    for (let i = 0; i < this.floatingNumbers.length; i++) {
      const fn = this.floatingNumbers[i];
      if (!fn.active) {
        fn.active = true;
        fn.x = x;
        fn.y = y;
        fn.vx = (this.rand() - 0.5) * 65;
        fn.vy = -125 - this.rand() * 55;
        fn.text = text;
        fn.color = color;
        fn.scale = scale;
        fn.tilt = (this.rand() - 0.5) * 0.28;
        fn.isCrit = isCrit;
        fn.life = isCrit ? 0.85 : 0.68;
        fn.maxLife = fn.life;
        return;
      }
    }
  }

  private isHorseSuperArmored(f: FighterState): boolean {
    if (f.fighterId !== 'horse') return false;
    if (f.action !== 'skill1' && f.action !== 'skill2') return false;
    return (
      f.horsePhase === 'super_bomb_blast' ||
      f.horsePhase === 'pounce_somersault' ||
      f.horsePhase === 'laxative_gulp' ||
      f.horsePhase === 'laxative_clench' ||
      f.horsePhase === 'laxative_erupt' ||
      f.horsePhase === 'nuke_rise' ||
      f.horsePhase === 'nuke_clench' ||
      f.horsePhase === 'nuke_blast' ||
      f.horsePhase === 'rodeo_ride' ||
      f.horsePhase === 'devolve_neigh' ||
      f.horsePhase === 'kamikaze_backflip' ||
      f.horsePhase === 'kamikaze_slowmo' ||
      f.horsePhase === 'kamikaze_crash' ||
      f.horsePhase === 'kamikaze_pose' ||
      f.horsePhase === 'turbo_ride'
    );
  }

  private updateHorseSkill1(f: FighterState, opp: FighterState, dt: number): void {
    // Phase 5: 1.85x snappy combat pacing so Horse's 10s-15s skills execute briskly without skipping beats
    const pace = 1.85;
    f.horseTimer += dt * pace;
    f.actionTime += dt * (pace - 1);

    // 1. Base S1: > SUPER BOMB (10.0s exact: trot 0-1.5s -> rear turn 1.5-2.5s -> strain 2.5-5.5s -> sustained blast 5.5-8.5s -> smug recovery 8.5-10.0s)
    if (
      f.horsePhase === 'super_bomb_trot' ||
      f.horsePhase === 'super_bomb_turn' ||
      f.horsePhase === 'super_bomb_strain' ||
      f.horsePhase === 'super_bomb_blast' ||
      f.horsePhase === 'super_bomb_recover'
    ) {
      if (f.horsePhase === 'super_bomb_trot') {
        const desiredDist = 175;
        const dx = opp.x - f.x;
        const dir: 1 | -1 = dx >= 0 ? 1 : -1;
        f.facing = dir;
        if (Math.abs(dx) > desiredDist + 20) {
          f.vx = approach(f.vx, dir * 240, 1500 * dt);
        } else if (Math.abs(dx) < desiredDist - 24) {
          f.vx = approach(f.vx, -dir * 180, 1500 * dt);
        } else {
          f.vx = approach(f.vx, 0, 1900 * dt);
        }
        const prevGait = f.gaitPhase;
        f.gaitPhase += dt * Math.max(4.5, Math.abs(f.vx) / 30);
        if (Math.floor(prevGait / Math.PI) !== Math.floor(f.gaitPhase / Math.PI)) {
          this.soundQueue.push({ type: 'hoof_clop' });
          this.spawnSparkBurst(f.x - dir * 10, ARENA.FLOOR_Y - 3, 3, '#cbd5e1', 125, dir === 1 ? Math.PI - 0.3 : 0.3, 0.7);
        }
        if (f.horseTimer >= 1.5) {
          f.horsePhase = 'super_bomb_turn';
          f.horseTimer = 0;
          f.horseRearTowardsOpp = true;
          f.vx = 0;
          this.soundQueue.push({ type: 'hoof_clop' });
        }
        return;
      }
      if (f.horsePhase === 'super_bomb_turn') {
        f.vx = approach(f.vx, 0, 2400 * dt);
        f.horseRearTowardsOpp = true;
        if (f.horseTimer >= 1.0) {
          f.horsePhase = 'super_bomb_strain';
          f.horseTimer = 0;
          f.horseChainWindow = 'base_s1';
          f.horseChainTimer = COMBAT_TUNING.HORSE_SUPER_BOMB_STRAIN_DURATION;
          this.soundQueue.push({ type: 'fart_strain' });
          this.spawnFloatingNumber(f.x, f.y - 104, 'STRAINING... [S2 CHAIN!]', '#84cc16', 0.96, false);
        }
        return;
      }
      if (f.horsePhase === 'super_bomb_strain') {
        f.vx = 0;
        f.horseRearTowardsOpp = true;
        f.horseChainWindow = 'base_s1';
        f.horseChainTimer = Math.max(0.05, COMBAT_TUNING.HORSE_SUPER_BOMB_STRAIN_DURATION - f.horseTimer);
        if (this.rand() < dt * 9) {
          this.spawnSpark(
            f.x + (this.rand() - 0.5) * 34,
            f.y - 68 + (this.rand() - 0.5) * 14,
            (this.rand() - 0.5) * 48,
            -58 - this.rand() * 44,
            2.4,
            '#38bdf8',
            0.38,
            0.94,
            320,
            1.15
          );
        }
        if (f.horseTimer >= COMBAT_TUNING.HORSE_SUPER_BOMB_STRAIN_DURATION) {
          f.horsePhase = 'super_bomb_blast';
          f.horseTimer = 0;
          f.horseGasTickTimer = 0;
          f.horseChainWindow = 'none';
          f.horseChainTimer = 0;
          f.vx = -f.facing * 240;
          this.soundQueue.push({ type: 'fart_blast' });
          this.addShake(0.76, f.facing, 0);
          const originX = f.x + f.facing * 28;
          const originY = f.y - 46;
          this.spawnShockwave(originX, originY, 165, '#84cc16', 5.2, 0.3, 0.78, true);
          for (let k = 0; k < 5; k++) {
            this.spawnHorseGasCloud(
              f.slot,
              originX + f.facing * (18 + k * 24),
              originY + (this.rand() - 0.5) * 18,
              f.facing * (440 + k * 52),
              (this.rand() - 0.5) * 36,
              78 + k * 14,
              1.25 + k * 0.14,
              'super_bomb',
              f.facing
            );
          }
          this.spawnSparkBurst(originX, originY, 12, '#a3e635', 440, f.facing === 1 ? 0 : Math.PI, 0.7);
        }
        return;
      }
      if (f.horsePhase === 'super_bomb_blast') {
        f.horseRearTowardsOpp = true;
        f.vx = approach(f.vx, 0, 1100 * dt);
        f.horseGasTickTimer -= dt;
        if (f.horseGasTickTimer <= 0 && f.horseTimer < 2.55) {
          f.horseGasTickTimer = 0.32;
          const originX = f.x + f.facing * 28;
          const originY = f.y - 46;
          this.spawnHorseGasCloud(
            f.slot,
            originX + f.facing * 14,
            originY + (this.rand() - 0.5) * 16,
            f.facing * (410 + this.rand() * 120),
            (this.rand() - 0.5) * 34,
            82 + this.rand() * 24,
            1.15,
            'super_bomb',
            f.facing
          );
          if (this.rand() < 0.4) {
            this.soundQueue.push({ type: 'fart_strain' });
          }
        }
        if (f.horseTimer >= 3.0) {
          f.horsePhase = 'super_bomb_recover';
          f.horseTimer = 0;
          f.horseRearTowardsOpp = false;
          this.soundQueue.push({ type: 'hoof_clop' });
        }
        return;
      }
      // super_bomb_recover (8.5s -> 10.0s): smug proud settle
      f.horseRearTowardsOpp = false;
      f.vx = approach(f.vx, 0, 1800 * dt);
      return;
    }

    // 2. Base Chain 2+1: > SKY-HIGH NUCLEAR FART (14.0s exact: rise 0-2.5s -> clench 2.5-5.5s -> blast 5.5-11.5s -> descend 11.5-14.0s)
    if (
      f.horsePhase === 'nuke_rise' ||
      f.horsePhase === 'nuke_clench' ||
      f.horsePhase === 'nuke_blast' ||
      f.horsePhase === 'nuke_descend'
    ) {
      if (f.horsePhase === 'nuke_rise') {
        if (!opp.grounded || opp.suspendedTimer > 0) {
          opp.suspendedTimer = Math.max(opp.suspendedTimer, 0.45);
        }
        const targetX = opp.x;
        const targetY = ARENA.FLOOR_Y - 265;
        f.vx = clamp((targetX - f.x) * 6.5, -520, 520);
        f.vy = clamp((targetY - f.y) * 5.2, -740, 260);
        if (f.horseTimer >= 2.5) {
          f.horsePhase = 'nuke_clench';
          f.horseTimer = 0;
          f.vx = 0;
          f.vy = 0;
          f.horseRearTowardsOpp = false;
          this.soundQueue.push({ type: 'fart_strain' });
          this.spawnShockwave(f.x, f.y - 38, 135, '#84cc16', 4.6, 0.3, 1, false);
        }
        return;
      }
      if (f.horsePhase === 'nuke_clench') {
        f.vx = 0;
        f.vy = 0;
        if (!opp.grounded || opp.suspendedTimer > 0) {
          opp.suspendedTimer = Math.max(opp.suspendedTimer, 0.35);
        }
        if (this.rand() < dt * 11) {
          this.spawnSpark(
            f.x + (this.rand() - 0.5) * 44,
            f.y - 42 + (this.rand() - 0.5) * 24,
            (this.rand() - 0.5) * 60,
            (this.rand() - 0.5) * 60,
            2.6,
            '#a3e635',
            0.34,
            0.93,
            -20,
            1.2
          );
        }
        if (f.horseTimer >= 3.0) {
          f.horsePhase = 'nuke_blast';
          f.horseTimer = 0;
          f.horseGasTickTimer = 0.45;
          f.vy = -120;
          opp.suspendedTimer = 0;
          this.soundQueue.push({ type: 'nuke_fart' });
          this.triggerImpactFlash('bw', 3);
          this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
          this.addShake(1.0, 0, 1);
          this.spawnHorseGasCloud(
            f.slot,
            f.x,
            ARENA.FLOOR_Y - 125,
            0,
            0,
            245,
            5.6,
            'nuke_column',
            f.facing
          );
          this.spawnStoneCrack('floor', opp.x, ARENA.FLOOR_Y + 2, 1.85, true, f.facing);
          this.spawnRockDebris(opp.x, ARENA.FLOOR_Y - 4, 14, f.facing, 560, true);
          this.spawnShockwave(opp.x, ARENA.FLOOR_Y - 12, 320, '#84cc16', 7.8, 0.4, 0.42, true);
          this.spawnFloatingNumber(opp.x, opp.y - 122, 'NUCLEAR IMPACT!!', '#a3e635', 1.36, true);
          this.applyHit(f, opp, {
            damage: COMBAT_TUNING.HORSE_NUKE_FART_DAMAGE,
            knockbackX: f.facing * 260,
            knockbackY: 920,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT + 5,
            hitstop: 0.09,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 44,
            slashAngle: Math.PI * 0.5,
            accentColor: '#84cc16',
            hitSound: 'nuke_fart',
          });
        }
        return;
      }
      if (f.horsePhase === 'nuke_blast') {
        const hoverY = ARENA.FLOOR_Y - 285;
        f.vx = approach(f.vx, 0, 1200 * dt);
        f.vy = clamp((hoverY - f.y) * 4.0, -240, 240);
        f.horseGasTickTimer -= dt;
        if (f.horseGasTickTimer <= 0 && f.horseTimer < 5.0) {
          f.horseGasTickTimer = 0.55;
          this.spawnShockwave(f.x, ARENA.FLOOR_Y - 10, 250, '#a3e635', 4.6, 0.32, 0.4, true);
          this.spawnSparkBurst(f.x, ARENA.FLOOR_Y - 18, 8, '#a3e635', 340, -Math.PI * 0.5, Math.PI * 0.85);
        }
        if (f.horseTimer >= 6.0) {
          f.horsePhase = 'nuke_descend';
          f.horseTimer = 0;
          f.vy = 140;
        }
        return;
      }
      // nuke_descend (11.5s -> 14.0s): graceful landing back to ARENA.FLOOR_Y
      f.horseRearTowardsOpp = false;
      f.vx = approach(f.vx, 0, 1400 * dt);
      if (!f.grounded) {
        f.vy = clamp(Math.max(f.vy, 280), -120, 520);
      } else {
        f.vy = 0;
      }
      return;
    }

    // 3. Awakened S1 (> COWBOY RODEO 13.5s) & Ult Chain 2+1 (> TURBO RODEO 14.5s)
    const isTurbo =
      f.horsePhase === 'turbo_leap' ||
      f.horsePhase === 'turbo_ride' ||
      f.horsePhase === 'turbo_dismount';
    if (
      f.horsePhase === 'rodeo_leap' ||
      f.horsePhase === 'rodeo_ride' ||
      f.horsePhase === 'rodeo_dismount' ||
      isTurbo
    ) {
      if (f.horsePhase === 'rodeo_leap' || f.horsePhase === 'turbo_leap') {
        const dx = opp.x - f.x;
        const dy = opp.y - f.y;
        if (Math.abs(dx) > 8) f.facing = dx >= 0 ? 1 : -1;
        f.vx = approach(f.vx, Math.sign(dx || f.facing) * (isTurbo ? 780 : 660), 2200 * dt);
        if (!f.hitApplied && Math.abs(dx) <= 104 && Math.abs(dy) <= 114) {
          f.hitApplied = true;
          f.horsePhase = isTurbo ? 'turbo_ride' : 'rodeo_ride';
          f.horseTimer = 0;
          f.horseWhipTickTimer = 0.24;
          f.horseWhipVisible = true;
          f.horseChainWindow = isTurbo ? 'none' : 'awk_s1';
          f.horseChainTimer = isTurbo ? 0 : COMBAT_TUNING.HORSE_RODEO_RIDE_DURATION;
          opp.rodeoMountedBy = f.slot;
          opp.rodeoIsTurbo = isTurbo;
          opp.rodeoWallCrashCooldown = 0;
          opp.facing = f.facing;
          this.soundQueue.push({ type: 'hoof_slam' });
          this.spawnShockwave(opp.x, opp.y - 52, 175, isTurbo ? '#facc15' : '#f59e0b', 5.4, 0.28, 0.85, true);
          this.spawnFloatingNumber(opp.x, opp.y - 110, isTurbo ? 'TURBO MOUNT!!' : 'UNBLOCKABLE MOUNT!', '#facc15', 1.18, true);
          this.applyHit(f, opp, {
            damage: COMBAT_TUNING.HORSE_RODEO_DROPKICK_DAMAGE,
            knockbackX: 0,
            knockbackY: 0,
            energyGain: 0,
            hitstop: 0.078,
            isHeavy: true,
            isFinisher: false,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 52,
            slashAngle: 0,
            accentColor: '#f59e0b',
            hitSound: 'hoof_slam',
          });
          // Re-assert rodeo mount cleanly after applyHit!
          opp.rodeoMountedBy = f.slot;
          opp.rodeoIsTurbo = isTurbo;
          opp.facing = f.facing;
          opp.grounded = true;
          opp.y = ARENA.FLOOR_Y;
          return;
        }
        if ((f.horseTimer >= 0.72 && f.grounded) || f.horseTimer >= 1.8) {
          // Clean whiff exit ONLY when dropkick misses completely
          f.horsePhase = isTurbo ? 'turbo_dismount' : 'rodeo_dismount';
          f.horseTimer = 0;
          f.actionTime = Math.max(f.actionTime, f.actionDuration - 0.45);
          f.horseWhipVisible = false;
        }
        return;
      }

      if (f.horsePhase === 'rodeo_ride' || f.horsePhase === 'turbo_ride') {
        const rideDur = isTurbo
          ? COMBAT_TUNING.HORSE_TURBO_RODEO_RIDE_DURATION
          : COMBAT_TUNING.HORSE_RODEO_RIDE_DURATION;
        f.horseWhipVisible = true;
        f.facing = opp.facing;
        f.x = opp.x - opp.facing * 8;
        f.y = opp.y - 44;
        f.vx = opp.vx;
        f.vy = 0;
        f.grounded = false;
        if (!isTurbo) {
          f.horseChainWindow = 'awk_s1';
          f.horseChainTimer = Math.max(0.05, rideDur - f.horseTimer);
        }

        // Timed leather whip lashes with golden-orange Mach-cone arcs + exact impact-synced damage!
        f.horseWhipTickTimer -= dt;
        const whipInterval = isTurbo
          ? COMBAT_TUNING.HORSE_TURBO_WHIP_INTERVAL
          : COMBAT_TUNING.HORSE_RODEO_WHIP_INTERVAL;
        if (f.horseWhipTickTimer <= 0) {
          f.horseWhipTickTimer = whipInterval;
          f.horseWhipSwingTimer = 0.24;
          f.horseWhipHits += 1;
          this.soundQueue.push({ type: 'whip_crack' });
          const handX = f.x + f.facing * 18;
          const handY = f.y - 54;
          const rearX = opp.x - opp.facing * 26;
          const rearY = opp.y - 42;
          this.spawnHorseWhipArc(handX, handY, rearX, rearY, f.facing, isTurbo ? '#facc15' : '#f97316');
          this.spawnShockwave(rearX, rearY, isTurbo ? 115 : 88, '#f59e0b', 4.2, 0.2, 0.72, false);
          this.spawnSparkBurst(rearX, rearY, 8, isTurbo ? '#fef08a' : '#f59e0b', 340, f.facing === 1 ? Math.PI : 0, 1.1);
          this.applyHit(f, opp, {
            damage: COMBAT_TUNING.HORSE_RODEO_WHIP_DAMAGE + (isTurbo ? 4 : 0),
            knockbackX: 0,
            knockbackY: 0,
            energyGain: 0,
            hitstop: 0.042,
            isHeavy: false,
            isFinisher: false,
            piercesBlock: true,
            impactX: rearX,
            impactY: rearY,
            slashAngle: -0.35,
            accentColor: '#f59e0b',
            hitSound: 'whip_crack',
          });
          opp.rodeoMountedBy = f.slot;
          opp.rodeoIsTurbo = isTurbo;
        }

        if (f.horseTimer >= rideDur) {
          f.horsePhase = isTurbo ? 'turbo_dismount' : 'rodeo_dismount';
          f.horseTimer = 0;
          f.horseChainWindow = 'none';
          f.horseChainTimer = 0;
          f.horseWhipVisible = false;
          opp.rodeoMountedBy = null;
          opp.rodeoIsTurbo = false;
          if (isTurbo) {
            opp.horseDevolutionTimer = COMBAT_TUNING.HORSE_TURBO_POST_DEVOLUTION;
          }
          f.vx = -f.facing * 260;
          f.vy = -520;
          f.grounded = false;
          opp.vx = f.facing * 420;
          opp.vy = -260;
          this.soundQueue.push({ type: 'hoof_clop' });
          this.soundQueue.push({ type: 'sunglasses_ting' });
          f.horseGlintTimer = 1.4;
        }
        return;
      }

      // Stylish backflip dismount & grounded Apex Stallion taunt (plays full remaining 13.5s / 14.5s duration!)
      if (!f.grounded) {
        f.horseSomersaultAngle -= f.facing * dt * (Math.PI * 3.8);
      } else {
        f.horseSomersaultAngle = 0;
        f.vx = approach(f.vx, 0, 1400 * dt);
        if (Math.abs(opp.x - f.x) > 12) {
          f.facing = opp.x >= f.x ? 1 : -1;
        }
      }
      return;
    }
  }

  private actionTimeClampFinish(f: FighterState, remaining: number): void {
    f.actionTime = Math.max(f.actionTime, Math.max(0, f.actionDuration - remaining));
  }

  private updateHorseSkill2(f: FighterState, opp: FighterState, dt: number): void {
    // Phase 5: 1.85x snappy combat pacing for Horse S2 & Chain skills
    const pace = 1.85;
    f.horseTimer += dt * pace;
    f.actionTime += dt * (pace - 1);

    // 1. Base S2: > CRATER POUNCE & FLIP (10.5s exact: crouch 0-1.5s -> crater pounce + 1.45s mid-air suspension -> rear -> 360° spike -> crater land!)
    if (
      f.horsePhase === 'pounce_crouch' ||
      f.horsePhase === 'pounce_leap' ||
      f.horsePhase === 'pounce_rear' ||
      f.horsePhase === 'pounce_somersault' ||
      f.horsePhase === 'pounce_land'
    ) {
      if (f.horsePhase === 'pounce_crouch') {
        f.vx = approach(f.vx, 0, 1300 * dt);
        if (this.rand() < dt * 7) {
          this.spawnSparkBurst(f.x - f.facing * 14, ARENA.FLOOR_Y - 3, 2, '#d6d3d1', 110, f.facing === 1 ? Math.PI - 0.35 : 0.35, 0.7);
        }
        if (f.horseTimer >= 1.5) {
          f.horsePhase = 'pounce_leap';
          f.horseTimer = 0;
          f.grounded = false;
          const dx = clamp(opp.x - f.x, -440, 440);
          f.facing = dx >= 0 ? 1 : -1;
          f.vx = clamp(dx * 1.95, -680, 680);
          f.vy = -620;
          this.soundQueue.push({ type: 'hoof_clop' });
          this.spawnSparkBurst(f.x, ARENA.FLOOR_Y - 4, 10, '#cbd5e1', 280, -Math.PI * 0.5, 1.2);
        }
        return;
      }
      if (f.horsePhase === 'pounce_leap') {
        if ((f.grounded && f.horseTimer >= 0.2) || f.horseTimer >= 1.55) {
          if (!f.grounded) {
            f.y = ARENA.FLOOR_Y;
            f.vy = 0;
            f.grounded = true;
          }
          f.horsePhase = 'pounce_rear';
          f.horseTimer = 0;
          f.vx = 0;
          this.soundQueue.push({ type: 'hoof_slam' });
          this.addShake(0.78, 0, 1);
          this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y + 2, 1.5, false, f.facing);
          this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 4, 11, f.facing, 440, false);
          this.spawnShockwave(f.x, ARENA.FLOOR_Y - 8, 220, '#f59e0b', 5.4, 0.3, 0.38, true);
          if (Math.abs(opp.x - f.x) <= 235 && Math.abs(opp.y - f.y) <= 145) {
            f.hitApplied = true;
            f.horseChainWindow = 'base_s2';
            f.horseChainTimer = 1.05;
            this.applyHit(f, opp, {
              damage: COMBAT_TUNING.HORSE_POUNCE_IMPACT_DAMAGE,
              knockbackX: f.facing * 72,
              knockbackY: -680,
              energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT * 0.5,
              hitstop: 0.068,
              isHeavy: true,
              isFinisher: false,
              piercesBlock: false,
              impactX: opp.x,
              impactY: opp.y - 46,
              slashAngle: -Math.PI * 0.4,
              accentColor: '#f59e0b',
              hitSound: 'hoof_slam',
            });
            // Set 1.45s mid-air suspension AFTER applyHit so opponent rises smoothly to ~170px apex and stays suspended!
            opp.suspendedTimer = COMBAT_TUNING.HORSE_POUNCE_SUSPEND_DURATION;
            opp.grounded = false;
            opp.vy = -680;
            this.spawnFloatingNumber(f.x, f.y - 114, '[S1 CHAIN -> NUKE!]', '#84cc16', 0.98, false);
          }
        }
        return;
      }
      if (f.horsePhase === 'pounce_rear') {
        f.vx = approach(f.vx, 0, 2200 * dt);
        if (f.horseTimer >= 1.0) {
          f.horsePhase = 'pounce_somersault';
          f.horseTimer = 0;
          f.horseChainWindow = 'none';
          f.horseChainTimer = 0;
          f.hitApplied = false;
          f.grounded = false;
          f.vx = clamp((opp.x - f.x) * 2.2, -520, 520);
          f.vy = -660;
          if (opp.suspendedTimer > 0) {
            opp.suspendedTimer = Math.max(opp.suspendedTimer, 0.55);
          }
          this.soundQueue.push({ type: 'horse_neigh' });
        }
        return;
      }
      if (f.horsePhase === 'pounce_somersault') {
        f.horseSomersaultAngle += f.facing * dt * (Math.PI * 3.1);
        if (!f.hitApplied && f.horseTimer >= 0.24 && Math.abs(opp.x - f.x) <= 185 && Math.abs(opp.y - f.y) <= 185) {
          f.hitApplied = true;
          opp.suspendedTimer = 0;
          this.soundQueue.push({ type: 'hoof_slam' });
          this.triggerImpactFlash('bw', 2);
          this.addShake(0.88, 0, 1);
          this.spawnShockwave(opp.x, opp.y - 42, 195, '#dc2626', 5.8, 0.3, 0.85, true);
          this.spawnSparkBurst(opp.x, opp.y - 42, 14, '#facc15', 480, Math.PI * 0.5, 1.1);
          this.applyHit(f, opp, {
            damage: COMBAT_TUNING.HORSE_POUNCE_SPIKE_DAMAGE,
            knockbackX: f.facing * 240,
            knockbackY: 840,
            energyGain: COMBAT_TUNING.ENERGY_SKILL2_HIT,
            hitstop: 0.085,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: false,
            impactX: opp.x,
            impactY: opp.y - 42,
            slashAngle: Math.PI * 0.45,
            accentColor: '#dc2626',
            hitSound: 'hoof_slam',
          });
        }
        if ((f.grounded && f.horseTimer >= 0.42) || f.horseTimer >= 2.15) {
          if (!f.grounded) {
            f.y = ARENA.FLOOR_Y;
            f.vy = 0;
            f.grounded = true;
          }
          opp.suspendedTimer = 0;
          f.horsePhase = 'pounce_land';
          f.horseTimer = 0;
          f.horseSomersaultAngle = 0;
          f.vx = 0;
          this.soundQueue.push({ type: 'hoof_slam' });
          this.spawnStoneCrack('floor', f.x, ARENA.FLOOR_Y + 2, 1.25, false, f.facing);
          this.spawnRockDebris(f.x, ARENA.FLOOR_Y - 4, 8, f.facing, 340, false);
        }
        return;
      }
      // pounce_land: crater pose & confident stomp recovery for full 10.5s total duration
      f.vx = approach(f.vx, 0, 1800 * dt);
      return;
    }

    // 2. Base Chain 1+2: > LAXATIVE ERUPTION (14.5s exact: pull 0-1.5s -> gulp 1.5-4.0s -> clench 4.0-5.5s -> erupt 5.5-12.5s -> recover 12.5-14.5s)
    if (
      f.horsePhase === 'laxative_pull' ||
      f.horsePhase === 'laxative_gulp' ||
      f.horsePhase === 'laxative_clench' ||
      f.horsePhase === 'laxative_erupt' ||
      f.horsePhase === 'laxative_recover'
    ) {
      if (f.horsePhase === 'laxative_pull') {
        f.vx = approach(f.vx, 0, 2200 * dt);
        f.horseBottleVisible = true;
        f.horseRearTowardsOpp = false;
        if (f.horseTimer >= 1.5) {
          f.horsePhase = 'laxative_gulp';
          f.horseTimer = 0;
          this.soundQueue.push({ type: 'laxative_gulp' });
          this.spawnFloatingNumber(f.x, f.y - 106, 'GLUG... GLUG...', '#38bdf8', 1.0, false);
        }
        return;
      }
      if (f.horsePhase === 'laxative_gulp') {
        f.vx = approach(f.vx, 0, 2400 * dt);
        f.horseBottleVisible = true;
        f.horseRearTowardsOpp = false;
        if (f.horseTimer >= 1.2 && f.horseTimer - dt < 1.2) {
          this.soundQueue.push({ type: 'laxative_gulp' });
        }
        if (f.horseTimer >= 2.5) {
          f.horsePhase = 'laxative_clench';
          f.horseTimer = 0;
          f.horseBottleVisible = false;
          f.horseRearTowardsOpp = true;
          this.soundQueue.push({ type: 'fart_strain' });
          this.addShake(0.45, 0, 1);
          this.spawnShockwave(f.x, f.y - 48, 125, '#84cc16', 4.2, 0.28, 0.85, false);
          this.spawnFloatingNumber(f.x, f.y - 108, 'RUMBLE!!', '#a3e635', 1.15, true);
        }
        return;
      }
      if (f.horsePhase === 'laxative_clench') {
        f.vx = 0;
        f.horseBottleVisible = false;
        f.horseRearTowardsOpp = true;
        if (this.rand() < dt * 10) {
          this.spawnSpark(
            f.x + (this.rand() - 0.5) * 34,
            f.y - 54 + (this.rand() - 0.5) * 18,
            (this.rand() - 0.5) * 50,
            -60 - this.rand() * 45,
            2.5,
            '#a3e635',
            0.35,
            0.94,
            280,
            1.15
          );
        }
        if (f.horseTimer >= 1.5) {
          f.horsePhase = 'laxative_erupt';
          f.horseTimer = 0;
          f.horseGasTickTimer = 0.02;
          this.soundQueue.push({ type: 'fart_blast' });
          this.addShake(0.82, -f.facing, 0);
          this.spawnShockwave(f.x + f.facing * 24, f.y - 46, 185, '#84cc16', 5.6, 0.32, 0.8, true);
        }
        return;
      }
      if (f.horsePhase === 'laxative_erupt') {
        f.horseRearTowardsOpp = true;
        f.vx = approach(f.vx, -f.facing * 95, 900 * dt);
        f.horseGasTickTimer -= dt;
        if (f.horseGasTickTimer <= 0 && f.horseTimer < 6.6) {
          f.horseGasTickTimer = 0.32;
          const ox = f.x + f.facing * 28;
          const oy = f.y - 46;
          this.spawnHorseGasCloud(
            f.slot,
            ox,
            oy + (this.rand() - 0.5) * 18,
            f.facing * (360 + this.rand() * 140),
            (this.rand() - 0.5) * 44,
            72 + this.rand() * 26,
            1.15,
            'laxative',
            f.facing
          );
          for (let k = 0; k < 2; k++) {
            this.spawnHorseMudProjectile(
              f.slot,
              ox,
              oy - 4,
              f.facing * (280 + this.rand() * 350),
              -260 - this.rand() * 250,
              8 + this.rand() * 4.5
            );
          }
          if (this.rand() < 0.45) {
            this.soundQueue.push({ type: 'fart_strain' });
          }
        }
        if (f.horseTimer >= 7.0) {
          f.horsePhase = 'laxative_recover';
          f.horseTimer = 0;
          f.horseRearTowardsOpp = false;
          this.soundQueue.push({ type: 'hoof_clop' });
        }
        return;
      }
      // laxative_recover (12.5s -> 14.5s): exhausted relief panting
      f.horseRearTowardsOpp = false;
      f.vx = approach(f.vx, 0, 1800 * dt);
      return;
    }

    // 3. Awakened S2: > HORSE DEVOLUTION (12.0s exact: inhale 0-2.2s -> sonic neigh 2.2-6.5s -> commanding aura 6.5-12.0s)
    if (
      f.horsePhase === 'devolve_rear' ||
      f.horsePhase === 'devolve_neigh' ||
      f.horsePhase === 'devolve_aura'
    ) {
      f.vx = approach(f.vx, 0, 2200 * dt);
      if (f.horsePhase === 'devolve_rear') {
        if (this.rand() < dt * 10) {
          const ang = this.rand() * Math.PI * 2;
          const dist = 56 + this.rand() * 36;
          this.spawnSpark(
            f.x + Math.cos(ang) * dist,
            f.y - 68 + Math.sin(ang) * dist,
            -Math.cos(ang) * 165,
            -Math.sin(ang) * 165,
            2.5,
            this.rand() < 0.5 ? '#dc2626' : '#f59e0b',
            0.35,
            0.94,
            0,
            1.2
          );
        }
        if (f.horseTimer >= 2.2) {
          f.horsePhase = 'devolve_neigh';
          f.horseTimer = 0;
          f.horseGasTickTimer = 0.85;
          this.soundQueue.push({ type: 'horse_neigh' });
          this.soundQueue.push({ type: 'devolve_curse' });
          this.addShake(0.84, f.facing, 0);
          for (let w = 0; w < 3; w++) {
            this.spawnHorseNeighWave(
              f.x + f.facing * 24,
              f.y - 84,
              230 + w * 105,
              w % 2 === 0 ? '#dc2626' : '#f59e0b'
            );
          }
          if (!f.hitApplied && Math.abs(opp.x - f.x) <= COMBAT_TUNING.HORSE_DEVOLUTION_RANGE && Math.abs(opp.y - f.y) <= 185) {
            f.hitApplied = true;
            opp.horseDevolutionTimer = COMBAT_TUNING.HORSE_DEVOLUTION_DURATION;
            opp.horseRamCooldown = 0;
            this.triggerImpactFlash('bw', 2);
            this.spawnShockwave(opp.x, opp.y - 52, 235, '#f59e0b', 6.2, 0.36, 1, true);
            this.spawnFloatingNumber(opp.x, opp.y - 120, 'DEVOLVED! 20.0s HORSE', '#dc2626', 1.24, true);
            this.applyHit(f, opp, {
              damage: COMBAT_TUNING.HORSE_DEVOLUTION_DAMAGE,
              knockbackX: f.facing * 220,
              knockbackY: 0,
              energyGain: 0,
              hitstop: 0.075,
              isHeavy: true,
              isFinisher: false,
              piercesBlock: false,
              impactX: opp.x,
              impactY: opp.y - 52,
              slashAngle: 0,
              accentColor: '#dc2626',
              hitSound: 'devolve_curse',
            });
          }
        }
        return;
      }
      if (f.horsePhase === 'devolve_neigh') {
        f.horseGasTickTimer -= dt;
        if (f.horseGasTickTimer <= 0 && f.horseTimer < 3.8) {
          f.horseGasTickTimer = 0.95;
          this.spawnHorseNeighWave(f.x + f.facing * 24, f.y - 84, 340, '#f59e0b');
        }
        if (f.horseTimer >= 4.3) {
          f.horsePhase = 'devolve_aura';
          f.horseTimer = 0;
          f.horseGlintTimer = 1.6;
          this.soundQueue.push({ type: 'sunglasses_ting' });
        }
        return;
      }
      // devolve_aura (6.5s -> 12.0s): commanding Apex Stallion aura pose
      if (this.rand() < dt * 8) {
        this.spawnSpark(
          f.x + (this.rand() - 0.5) * 60,
          ARENA.FLOOR_Y - 6,
          (this.rand() - 0.5) * 35,
          -90 - this.rand() * 90,
          2.4,
          this.rand() < 0.5 ? '#f59e0b' : '#dc2626',
          0.44,
          0.95,
          -30,
          1.2
        );
      }
      return;
    }

    // 4. Ult Chain 1+2: > KAMIKAZE HORSE MISSILE (15.0s exact: gravity backflip 0-1.8s -> slow-mo rocket horse 1.8-7.5s -> wall explosion 7.5-11.0s -> grounded cool pose 11.0-15.0s)
    if (
      f.horsePhase === 'kamikaze_backflip' ||
      f.horsePhase === 'kamikaze_slowmo' ||
      f.horsePhase === 'kamikaze_crash' ||
      f.horsePhase === 'kamikaze_pose'
    ) {
      if (f.horsePhase === 'kamikaze_backflip') {
        if (!f.grounded) {
          f.horseSomersaultAngle -= f.facing * dt * (Math.PI * 3.8);
        } else {
          f.horseSomersaultAngle = 0;
          f.vx = approach(f.vx, 0, 1800 * dt);
        }
        // Keep devolved opponent pawing & igniting boosters on the floor before launching
        opp.vx = approach(opp.vx, 0, 1800 * dt);
        if (this.rand() < dt * 16) {
          this.spawnSpark(
            opp.x - opp.facing * 22,
            opp.y - 38 + (this.rand() - 0.5) * 16,
            -opp.facing * (120 + this.rand() * 140),
            -40 - this.rand() * 50,
            2.8,
            this.rand() < 0.5 ? '#ef4444' : '#facc15',
            0.28,
            0.92,
            -20,
            1.35
          );
        }
        if (f.horseTimer >= 1.8) {
          f.horsePhase = 'kamikaze_slowmo';
          f.horseTimer = 0;
          f.horseSomersaultAngle = 0;
          opp.horseDevolutionTimer = COMBAT_TUNING.HORSE_DEVOLUTION_DURATION;
          opp.kamikazeChargeActive = true;
          opp.kamikazeOwnerSlot = f.slot;
          this.triggerSlowMo(0.62, false);
          this.soundQueue.push({ type: 'horse_neigh' });
          this.spawnFloatingNumber(opp.x, opp.y - 118, 'HORSE MISSILE LOCKED!!', '#ef4444', 1.28, true);
        }
        return;
      }
      if (f.horsePhase === 'kamikaze_slowmo') {
        f.horseSomersaultAngle = 0;
        f.vx = approach(f.vx, 0, 2000 * dt);
        if (!f.grounded) f.vy = Math.max(f.vy, 380);
        if (!opp.kamikazeChargeActive || f.horseTimer >= 5.7) {
          f.horsePhase = 'kamikaze_crash';
          f.horseTimer = 0;
        }
        return;
      }
      if (f.horsePhase === 'kamikaze_crash') {
        f.horseSomersaultAngle = 0;
        f.vx = approach(f.vx, 0, 2200 * dt);
        if (f.horseTimer >= 3.5 || f.actionTime >= 11.0) {
          f.horsePhase = 'kamikaze_pose';
          f.horseTimer = 0;
          f.horseGlintTimer = 1.8;
          this.soundQueue.push({ type: 'sunglasses_ting' });
        }
        return;
      }
      // kamikaze_pose (11.0s -> 15.0s): grounded arms-crossed cool pose on ARENA.FLOOR_Y
      f.horseSomersaultAngle = 0;
      f.vx = approach(f.vx, 0, 2200 * dt);
      if (!f.grounded) {
        f.vy = Math.max(f.vy, 420);
      }
      return;
    }
  }

  private stepHorseRodeoVictim(victim: FighterState, rider: FighterState, dt: number): void {
    const isTurbo = victim.rodeoIsTurbo;
    victim.action = 'hurt';
    victim.actionTime += dt;
    victim.attackBufferTimer = 0;
    victim.dashBufferTimer = 0;
    victim.jumpBufferTimer = 0;
    victim.parryWindowTimer = 0;
    const speed = isTurbo ? 780 : 540;
    victim.vx = victim.facing * speed;
    victim.x += victim.vx * dt;
    victim.y = ARENA.FLOOR_Y;
    victim.grounded = true;
    victim.gaitPhase += dt * (isTurbo ? 22 : 16);

    const hitLeft = victim.x <= ARENA.LEFT_WALL + 18;
    const hitRight = victim.x >= ARENA.RIGHT_WALL - 18;
    if (hitLeft || hitRight) {
      victim.x = hitLeft ? ARENA.LEFT_WALL + 18 : ARENA.RIGHT_WALL - 18;
      const newFacing: 1 | -1 = hitLeft ? 1 : -1;
      victim.facing = newFacing;
      victim.vx = newFacing * speed;
      if (victim.rodeoWallCrashCooldown <= 0) {
        victim.rodeoWallCrashCooldown = COMBAT_TUNING.HORSE_RODEO_WALL_COOLDOWN;
        const wallDmg = isTurbo
          ? COMBAT_TUNING.HORSE_TURBO_WALL_CRASH_DAMAGE
          : COMBAT_TUNING.HORSE_RODEO_WALL_CRASH_DAMAGE;
        this.soundQueue.push({ type: 'stone_slam' });
        this.addShake(isTurbo ? 0.92 : 0.78, -newFacing, 0);
        this.spawnStoneCrack('wall', victim.x, victim.y - 54, isTurbo ? 1.5 : 1.2, isTurbo, newFacing);
        this.spawnShockwave(victim.x, victim.y - 54, isTurbo ? 210 : 165, isTurbo ? '#facc15' : '#ef4444', 5.2, 0.28, 0.9, true);
        this.spawnFloatingNumber(victim.x, victim.y - 108, isTurbo ? 'TURBO WALL CRASH!' : 'WALL CRASH!', '#ef4444', 1.16, true);
        this.applyHit(rider, victim, {
          damage: wallDmg,
          knockbackX: 0,
          knockbackY: 0,
          energyGain: 0,
          hitstop: 0.065,
          isHeavy: true,
          isFinisher: false,
          piercesBlock: true,
          impactX: victim.x,
          impactY: victim.y - 52,
          slashAngle: 0,
          accentColor: '#ef4444',
          hitSound: 'stone_slam',
        });
        victim.rodeoMountedBy = rider.slot;
        victim.rodeoIsTurbo = isTurbo;
        victim.facing = newFacing;
        victim.vx = newFacing * speed;
      }
    }
  }

  private stepHorseKamikazeVictim(victim: FighterState, rider: FighterState, dt: number): void {
    victim.action = 'hurt';
    victim.actionTime += dt;
    victim.attackBufferTimer = 0;
    victim.dashBufferTimer = 0;
    victim.jumpBufferTimer = 0;
    victim.parryWindowTimer = 0;
    victim.vx = victim.facing * 1040;
    victim.x += victim.vx * dt;
    victim.y = ARENA.FLOOR_Y;
    victim.grounded = true;
    victim.gaitPhase += dt * 28;

    if (this.rand() < dt * 28) {
      this.spawnSpark(
        victim.x - victim.facing * 26 + (this.rand() - 0.5) * 14,
        victim.y - 44 + (this.rand() - 0.5) * 20,
        -victim.facing * (220 + this.rand() * 240),
        -75 - this.rand() * 95,
        3.4,
        this.rand() < 0.45 ? '#ef4444' : this.rand() < 0.78 ? '#f97316' : '#fef08a',
        0.3,
        0.92,
        -40,
        1.55
      );
    }

    const hitLeft = victim.x <= ARENA.LEFT_WALL + 14;
    const hitRight = victim.x >= ARENA.RIGHT_WALL - 14;
    if (hitLeft || hitRight) {
      victim.x = hitLeft ? ARENA.LEFT_WALL + 14 : ARENA.RIGHT_WALL - 14;
      victim.kamikazeChargeActive = false;
      victim.horseDevolutionTimer = COMBAT_TUNING.HORSE_DEVOLUTION_DURATION;
      const bounceDir: 1 | -1 = hitLeft ? 1 : -1;
      this.soundQueue.push({ type: 'kamikaze_boom' });
      this.triggerImpactFlash('apex_bw', 3);
      this.triggerSlowMo(COMBAT_TUNING.SLOWMO_FINISHER, true);
      this.addShake(1.0, -bounceDir, 0);
      this.spawnStoneCrack('wall', victim.x, victim.y - 54, 1.9, true, bounceDir);
      this.spawnRockDebris(victim.x, victim.y - 50, 14, bounceDir, 560, true);
      this.spawnShockwave(victim.x, victim.y - 54, 340, '#ef4444', 7.8, 0.38, 1, true);
      this.spawnShockwave(victim.x, victim.y - 54, 220, '#fef08a', 5.2, 0.3, 1, false);
      this.spawnSparkBurst(victim.x, victim.y - 54, 18, '#f97316', 580, bounceDir === 1 ? 0 : Math.PI, 1.4);
      this.spawnFloatingNumber(victim.x, victim.y - 118, 'WALL DETONATION!!', '#ef4444', 1.32, true);
      this.applyHit(rider, victim, {
        damage: COMBAT_TUNING.HORSE_KAMIKAZE_WALL_DAMAGE,
        knockbackX: bounceDir * 680,
        knockbackY: -440,
        energyGain: 0,
        hitstop: 0.09,
        isHeavy: true,
        isFinisher: true,
        piercesBlock: true,
        impactX: victim.x,
        impactY: victim.y - 54,
        slashAngle: 0,
        accentColor: '#ef4444',
        hitSound: 'kamikaze_boom',
      });
    }
  }

  private spawnHorseGasCloud(
    owner: 'player' | 'opponent',
    x: number,
    y: number,
    vx: number,
    vy: number,
    maxRadius: number,
    life: number,
    kind: 'super_bomb' | 'laxative' | 'nuke_column',
    facing: 1 | -1
  ): void {
    for (let i = 0; i < this.horseGasClouds.length; i++) {
      const g = this.horseGasClouds[i];
      if (!g.active) {
        g.active = true;
        g.owner = owner;
        g.x = x;
        g.y = y;
        g.vx = vx;
        g.vy = vy;
        g.radius = Math.min(48, maxRadius * 0.25);
        g.maxRadius = maxRadius;
        g.life = life;
        g.maxLife = life;
        g.kind = kind;
        g.facing = facing;
        g.tickTimer = 0.04;
        g.hitCount = 0;
        return;
      }
    }
  }

  private spawnHorseMudProjectile(
    owner: 'player' | 'opponent',
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number
  ): void {
    for (let i = 0; i < this.horseMudProjectiles.length; i++) {
      const m = this.horseMudProjectiles[i];
      if (!m.active) {
        m.active = true;
        m.owner = owner;
        m.x = x;
        m.y = y;
        m.vx = vx;
        m.vy = vy;
        m.radius = radius;
        m.spin = 0;
        m.spinVel = (vx >= 0 ? 1 : -1) * (9 + this.rand() * 7);
        m.life = 2.6;
        m.maxLife = 2.6;
        return;
      }
    }
  }

  private spawnHorseWhipArc(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    facing: 1 | -1,
    color: string
  ): void {
    for (let i = 0; i < this.horseWhipArcs.length; i++) {
      const w = this.horseWhipArcs[i];
      if (!w.active) {
        w.active = true;
        w.x1 = x1;
        w.y1 = y1;
        w.x2 = x2;
        w.y2 = y2;
        w.cx = (x1 + x2) * 0.5 - facing * 42;
        w.cy = Math.min(y1, y2) - 68;
        w.life = 0.24;
        w.maxLife = 0.24;
        w.color = color;
        return;
      }
    }
  }

  private spawnHorseNeighWave(x: number, y: number, maxRadius: number, color: string): void {
    for (let i = 0; i < this.horseNeighWaves.length; i++) {
      const nw = this.horseNeighWaves[i];
      if (!nw.active) {
        nw.active = true;
        nw.x = x;
        nw.y = y;
        nw.radius = 24;
        nw.maxRadius = maxRadius;
        nw.life = 0.44;
        nw.maxLife = 0.44;
        nw.color = color;
        return;
      }
    }
  }

  private spawnHorseSplatDecal(
    surface: 'floor' | 'wall',
    x: number,
    y: number,
    rx: number,
    ry: number
  ): void {
    let chosen = -1;
    let oldestSeq = Infinity;
    for (let i = 0; i < this.horseSplatDecals.length; i++) {
      const sd = this.horseSplatDecals[i];
      if (!sd.active) {
        chosen = i;
        break;
      }
      if (sd.spawnSeq < oldestSeq) {
        oldestSeq = sd.spawnSeq;
        chosen = i;
      }
    }
    if (chosen >= 0) {
      const sd = this.horseSplatDecals[chosen];
      sd.active = true;
      sd.spawnSeq = ++this.decalSeq;
      sd.surface = surface;
      sd.x = x;
      sd.y = y;
      sd.rx = rx;
      sd.ry = ry;
      sd.seed = Math.floor(this.rand() * 997);
      sd.life = 14.0;
      sd.maxLife = 14.0;
      sd.fadeOutTimer = -1;
      this.enforceDecalBudget();
    }
  }

  public isPhysicistControllingTarget(f: FighterState): boolean {
    const s = this.physicistScene;
    const finalLaunchFired =
      s.hitSet.has('s1_punch') ||
      s.hitSet.has('s2_detonate') ||
      s.hitSet.has('ult_s1_detonate') ||
      s.hitSet.has('ult_s2_detonate') ||
      s.hitSet.has('ult12_final_pop');
    return (
      s.activeSkill !== 'none' &&
      s.hitLanded &&
      !s.whiffed &&
      !s.blocked &&
      !finalLaunchFired &&
      s.ownerSlot !== null &&
      s.ownerSlot !== f.slot
    );
  }

  public cleanupPhysicistAll(): void {
    const owner = this.physicistScene.ownerSlot === 'player' ? this.player : this.physicistScene.ownerSlot === 'opponent' ? this.dummy : null;
    const target = this.physicistScene.ownerSlot === 'player' ? this.dummy : this.physicistScene.ownerSlot === 'opponent' ? this.player : null;
    cleanupPhysicistState(this.physicistScene, this.player, this.dummy);
    if (owner) {
      if (owner.action === 'skill1' || owner.action === 'skill2') {
        owner.action = owner.grounded ? 'idle' : 'fall';
      }
      owner.actionTime = 0;
      owner.actionDuration = 0;
      owner.recoveryTimer = 0;
      owner.skillLockoutTimer = 0;
    }
    if (target) {
      if (target.hitstunTimer > 0.35) target.hitstunTimer = 0;
      target.staggerTimer = 0;
      target.suspendedTimer = 0;
      if (target.grounded && target.action === 'hurt' && target.hitstunTimer <= 0) {
        target.action = 'idle';
        target.actionTime = 0;
      }
    }
    if (this.koSlowMoTimer <= 0 && this.slowMoTimer <= 0) {
      this.timeScale = 1;
    }
  }

  private initPhysicistAwakeningScene(f: FighterState, _opp: FighterState): void {
    const s = this.physicistScene;
    cleanupPhysicistState(s, this.player, this.dummy);
    s.activeSkill = 'awakening';
    s.ownerSlot = f.slot;
    s.castId += 1;
    s.elapsed = 0;
    s.duration = PHYSICIST_TUNING.AWAKENING_CUTSCENE_DURATION;
    s.hitLanded = true;
    s.timeScaleOverride = 1.0;
    f.physicistSkillTag = 'awakening';
    f.physicistHitActive = true;
    s.apple.active = true;
    s.apple.x = clamp(f.x + f.facing * 180, ARENA.LEFT_WALL + 140, ARENA.RIGHT_WALL - 140);
    s.apple.y = ARENA.FLOOR_Y - 540;
    s.apple.vy = 0;
    s.apple.impacted = false;
    s.apple.warpStrength = 0;
    s.cameraOverride = { x: s.apple.x, y: s.apple.y, zoom: 1.55 };
  }

  private updatePhysicistAwakeningCutscene(
    actor: FighterState,
    _opp: FighterState,
    dt: number,
    elapsed: number
  ): void {
    const s = this.physicistScene;
    if (s.activeSkill !== 'awakening') {
      this.initPhysicistAwakeningScene(actor, _opp);
    }
    s.elapsed = elapsed;
    actor.physicistSkillTag = 'awakening';
    if (s.snapSpark.active) {
      s.snapSpark.life -= dt;
      if (s.snapSpark.life <= 0) s.snapSpark.active = false;
    }

    if (elapsed < 4.5) {
      const p = clamp(elapsed / 4.5, 0, 1);
      const eased = p * p * 0.85 + p * 0.15;
      s.apple.active = true;
      s.apple.y = ARENA.FLOOR_Y - 540 + eased * (540 - 16);
      s.cameraOverride = { x: s.apple.x, y: Math.min(ARENA.FLOOR_Y - 70, s.apple.y), zoom: 1.55 - p * 0.12 };
    } else if (elapsed < 10.5) {
      s.apple.y = ARENA.FLOOR_Y - 12;
      if (!s.hitSet.has('apple_impact')) {
        s.hitSet.add('apple_impact');
        s.apple.impacted = true;
        this.soundQueue.push({ type: 'space_warp' });
        this.spawnShockwave(s.apple.x, ARENA.FLOOR_Y - 6, 260, '#e2e8f0', 5.2, 0.35, 0.35, false);
        this.addShake(0.42, 0, 1);
        spawnPhysicistFormula(s, 'Fg = G·m₁m₂/r²', s.apple.x, ARENA.FLOOR_Y - 48, 0, -34, 2.0, 1.25, 0.25);
      }
      const p = clamp((elapsed - 4.5) / 6.0, 0, 1);
      s.apple.warpStrength = 0.4 + p * 0.95;
      if (elapsed > 6.0 && !s.hitSet.has('f_einstein')) {
        s.hitSet.add('f_einstein');
        this.soundQueue.push({ type: 'gravity_pull' });
        spawnPhysicistFormula(s, 'Gμν = (8πG/c⁴)Tμν', s.apple.x - 95, ARENA.FLOOR_Y - 120, 18, -28, 1.8, 1.12, 0.35);
      }
      if (elapsed > 7.6 && !s.hitSet.has('f_emc2')) {
        s.hitSet.add('f_emc2');
        spawnPhysicistFormula(s, 'E = mc²', s.apple.x + 95, ARENA.FLOOR_Y - 145, -16, -26, 1.7, 1.28, 0.35);
      }
      if (elapsed > 9.0 && !s.hitSet.has('f_schro')) {
        s.hitSet.add('f_schro');
        spawnPhysicistFormula(s, 'iℏ ∂ψ/∂t = Ĥψ', s.apple.x, ARENA.FLOOR_Y - 185, 0, -22, 1.5, 1.12, 0.35);
      }
      s.cameraOverride = { x: s.apple.x, y: ARENA.FLOOR_Y - 105, zoom: 1.28 - p * 0.14 };
    } else if (elapsed < 13.8) {
      const p = clamp((elapsed - 10.5) / 3.3, 0, 1);
      const smooth = p * p * (3 - 2 * p);
      s.apple.active = false;
      s.apple.warpStrength = Math.max(0, 1.2 * (1 - p));
      s.cameraOverride = {
        x: s.apple.x + (actor.x - s.apple.x) * smooth,
        y: (ARENA.FLOOR_Y - 105) + ((actor.y - 84) - (ARENA.FLOOR_Y - 105)) * smooth,
        zoom: 1.14 + smooth * 0.34,
      };
    } else {
      s.apple.impacted = false;
      s.cameraOverride = { x: actor.x, y: actor.y - 84, zoom: 1.48 };
      if (!s.hitSet.has('awaken_snap')) {
        s.hitSet.add('awaken_snap');
        s.chromaticKick = 1.0;
        const actorPose = actor.slot === 'player' ? this.playerPose : this.dummyPose;
        triggerPhysicistSnapSpark(s, actorPose.handR.x, actorPose.handR.y, 0.65);
        this.soundQueue.push({ type: 'physicist_snap' });
        this.spawnShockwave(actorPose.handR.x, actorPose.handR.y, 300, '#ffffff', 6.4, 0.32, 0.9, true);
        if (physicistCanTriggerFlash(s, this.worldTime)) {
          this.triggerImpactFlash('bw', 2);
        }
        this.addShake(0.55, actor.facing, 0);
      }
    }

    for (let i = s.formulas.length - 1; i >= 0; i--) {
      const m = s.formulas[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life -= dt;
      const ratio = clamp(m.life / Math.max(0.01, m.maxLife), 0, 1);
      m.alpha = ratio < 0.4 ? (ratio / 0.4) * (ratio / 0.4) : 1;
      if (m.life <= 0) s.formulas.splice(i, 1);
    }
  }

  private startPhysicistSkill1(f: FighterState, opp: FighterState, isAwakened: boolean): void {
    const s = this.physicistScene;
    cleanupPhysicistState(s, this.player, this.dummy);
    s.ownerSlot = f.slot;
    s.castId += 1;
    s.elapsed = 0;
    s.whiffed = false;
    s.blocked = false;
    s.hitLanded = false;
    s.branchWindowOpen = false;
    s.hitSet.clear();
    f.action = 'skill1';
    f.actionTime = 0;
    f.hitApplied = false;
    f.vx = 0;
    if (Math.abs(opp.x - f.x) > 4) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    if (!isAwakened) {
      s.activeSkill = 'base_s1';
      s.duration = PHYSICIST_TUNING.BASE_S1_DURATION;
      f.physicistSkillTag = 'base_s1';
      f.physicistHitActive = false;
      f.actionDuration = PHYSICIST_TUNING.BASE_S1_DURATION;
      f.skill1Cooldown = PHYSICIST_TUNING.BASE_S1_COOLDOWN;
      setPhysicistPhase(s, f, 's1_snap');
    } else {
      s.activeSkill = 'ult_s1';
      s.duration = PHYSICIST_TUNING.ULT_S1_HIT_DURATION;
      f.physicistSkillTag = 'ult_s1';
      f.physicistHitActive = false;
      f.actionDuration = PHYSICIST_TUNING.ULT_S1_HIT_DURATION;
      f.skill1Cooldown = PHYSICIST_TUNING.ULT_S1_COOLDOWN;
      setPhysicistPhase(s, f, 'u1_probe');
      this.soundQueue.push({ type: 'space_warp' });
      const pose = f.slot === 'player' ? this.playerPose : this.dummyPose;
      s.lanceBeam.active = true;
      s.lanceBeam.x1 = pose.handR.x;
      s.lanceBeam.y1 = pose.handR.y;
      s.lanceBeam.x2 = clamp(f.x + f.facing * PHYSICIST_TUNING.ULT_S1_PROBE_RANGE, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20);
      s.lanceBeam.y2 = pose.handR.y;
      s.lanceBeam.alpha = 1;
      spawnPhysicistFormula(s, 'rs = 2GM/c²', f.x + f.facing * 120, f.y - 84, f.facing * 45, -10, 0.9, 1.05, 0.2);
    }
  }

  private startPhysicistSkill2(f: FighterState, opp: FighterState, isAwakened: boolean): void {
    const s = this.physicistScene;
    if (isAwakened && canPhysicistBranchUlt12(s, f)) {
      this.startPhysicistUltChain12(f, opp);
      return;
    }
    cleanupPhysicistState(s, this.player, this.dummy);
    s.ownerSlot = f.slot;
    s.castId += 1;
    s.elapsed = 0;
    s.whiffed = false;
    s.blocked = false;
    s.hitLanded = false;
    s.branchWindowOpen = false;
    s.hitSet.clear();
    f.action = 'skill2';
    f.actionTime = 0;
    f.hitApplied = false;
    f.vx = 0;
    if (Math.abs(opp.x - f.x) > 4) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    if (!isAwakened) {
      s.activeSkill = 'base_s2';
      s.duration = PHYSICIST_TUNING.BASE_S2_HIT_DURATION;
      f.physicistSkillTag = 'base_s2';
      f.physicistHitActive = false;
      f.actionDuration = PHYSICIST_TUNING.BASE_S2_HIT_DURATION;
      f.skill2Cooldown = PHYSICIST_TUNING.BASE_S2_COOLDOWN;
      setPhysicistPhase(s, f, 's2_aim');
      s.vectorRail.active = true;
      s.vectorRail.x1 = f.x + f.facing * 36;
      s.vectorRail.x2 = clamp(f.x + f.facing * 580, ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
      s.vectorRail.y = ARENA.FLOOR_Y - 56;
      s.vectorRail.facing = f.facing;
      s.vectorRail.alpha = 1;
      this.soundQueue.push({ type: 'space_warp' });
      spawnPhysicistFormula(s, 'v = Δx/Δt', f.x + f.facing * 145, ARENA.FLOOR_Y - 82, f.facing * 45, 0, 0.9, 0.96, 0.1);
      spawnPhysicistFormula(s, 'a = dv/dt', f.x + f.facing * 280, ARENA.FLOOR_Y - 62, f.facing * 55, 0, 0.9, 0.92, 0.1);
    } else {
      s.activeSkill = 'ult_s2';
      s.duration = PHYSICIST_TUNING.ULT_S2_HIT_DURATION;
      f.physicistSkillTag = 'ult_s2';
      f.physicistHitActive = false;
      f.actionDuration = PHYSICIST_TUNING.ULT_S2_HIT_DURATION;
      f.skill2Cooldown = PHYSICIST_TUNING.ULT_S2_COOLDOWN;
      setPhysicistPhase(s, f, 'u2_probe');
      this.soundQueue.push({ type: 'gravity_pull' });
      spawnPhysicistFormula(s, 'F = -∇U', f.x + f.facing * 110, f.y - 78, f.facing * 28, -8, 0.9, 1.1, 0.2);
    }
  }

  private startPhysicistUltChain12(f: FighterState, opp: FighterState): void {
    const s = this.physicistScene;
    const prevSphereX = s.sphere.active ? s.sphere.x : opp.x;
    const prevSphereY = s.sphere.active ? s.sphere.y : ARENA.FLOOR_Y - 260;
    s.activeSkill = 'ult_chain_12';
    s.ownerSlot = f.slot;
    s.castId += 1;
    s.elapsed = 0;
    s.duration = PHYSICIST_TUNING.ULT_CHAIN_12_DURATION;
    s.whiffed = false;
    s.blocked = false;
    s.hitLanded = true;
    s.branchWindowOpen = false;
    s.countdownNumber = 0;
    s.sphereVy = 0;
    s.hitSet.clear();
    s.timeScaleOverride = 1.0;
    f.physicistSkillTag = 'ult_chain_12';
    f.physicistHitActive = true;
    setPhysicistPhase(s, f, 'u12_pull_sphere');
    s.sphere.active = true;
    s.sphere.x = clamp(prevSphereX, ARENA.LEFT_WALL + 220, ARENA.RIGHT_WALL - 220);
    s.sphere.y = Math.min(prevSphereY, ARENA.FLOOR_Y - 260);
    s.sphere.radius = Math.max(56, s.sphere.radius);
    s.sphere.burning = false;
    s.sphere.fractured = false;
    s.sphere.crackProgress = 0;
    s.sphere.shellShattered = false;
    s.blackHole.active = true;
    s.blackHole.trueMode = false;
    s.blackHole.collapsing = false;
    s.blackHole.vanishPop = 0;
    s.blackHole.x = s.sphere.x;
    s.blackHole.y = s.sphere.y;
    s.blackHole.radius = 28;
    s.blackHole.intensity = 1;
    f.action = 'skill2';
    f.actionTime = 0;
    f.actionDuration = PHYSICIST_TUNING.ULT_CHAIN_12_DURATION;
    f.skill1Cooldown = PHYSICIST_TUNING.ULT_S1_COOLDOWN;
    f.skill2Cooldown = PHYSICIST_TUNING.ULT_S2_COOLDOWN;
    f.vx = 0;
    f.vy = 0;
    opp.vx = 0;
    opp.vy = 0;
    opp.grounded = false;
    this.soundQueue.push({ type: 'black_hole_hum' });
    spawnPhysicistFormula(s, 'E = mc²', s.sphere.x - 110, s.sphere.y - 80, 12, 4, 1.8, 1.25, 0.3);
    spawnPhysicistFormula(s, 'Gμν = (8πG/c⁴)Tμν', s.sphere.x + 110, s.sphere.y - 80, -12, 4, 1.8, 1.15, 0.3);
  }

  private updatePhysicistScene(dt: number): void {
    const s = this.physicistScene;
    const f = s.ownerSlot === 'player' ? this.player : this.dummy;
    const opp = s.ownerSlot === 'player' ? this.dummy : this.player;

    // Ironclad Interrupt / State-Validity Guard: if caster was hit, staggered, KO'd, or left skill action, CANCEL immediately!
    if (
      !f ||
      !opp ||
      f.hp <= 0 ||
      f.action === 'hurt' ||
      f.hitstunTimer > 0 ||
      (f.action !== 'skill1' && f.action !== 'skill2')
    ) {
      this.cleanupPhysicistAll();
      return;
    }

    s.elapsed += dt;
    s.phaseElapsed += dt;
    f.actionTime = s.elapsed;
    f.physicistPhase = s.phase;
    f.physicistPhaseTime = s.phaseElapsed;
    s.chromaticKick = Math.max(0, s.chromaticKick - dt * 2.5);
    if (s.snapSpark.active) {
      s.snapSpark.life -= dt;
      if (s.snapSpark.life <= 0) s.snapSpark.active = false;
    }
    const fPose = f.slot === 'player' ? this.playerPose : this.dummyPose;

    for (let i = s.formulas.length - 1; i >= 0; i--) {
      const m = s.formulas[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life -= dt;
      const ratio = clamp(m.life / Math.max(0.01, m.maxLife), 0, 1);
      m.alpha = ratio < 0.4 ? (ratio / 0.4) * (ratio / 0.4) : 1;
      if (m.life <= 0) s.formulas.splice(i, 1);
    }
    for (let i = s.debris.length - 1; i >= 0; i--) {
      const d = s.debris[i];
      if (s.blackHole.active) {
        const dx = s.blackHole.x - d.x;
        const dy = s.blackHole.y - d.y;
        const dist = Math.hypot(dx, dy) + 1;
        const pull = s.blackHole.trueMode ? 1350 : 620;
        d.vx += (dx / dist) * pull * dt;
        d.vy += (dy / dist) * pull * dt;
        d.vx *= 0.96;
        d.vy *= 0.96;
        if (dist < s.blackHole.radius * 0.7) {
          s.debris.splice(i, 1);
          continue;
        }
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += d.vrot * dt;
    }

    const pt = s.phaseElapsed;
    const isCutsceneUlt =
      s.activeSkill === 'ult_s1' || s.activeSkill === 'ult_s2' || s.activeSkill === 'ult_chain_12';
    const finalLaunchFired =
      s.hitSet.has('s1_punch') ||
      s.hitSet.has('s2_detonate') ||
      s.hitSet.has('ult_s1_detonate') ||
      s.hitSet.has('ult_s2_detonate') ||
      s.hitSet.has('ult12_final_pop');

    // If opponent is already KO'd mid-cutscene (outside final launch), release cleanly
    if (opp.hp <= 0 && !finalLaunchFired && !s.whiffed && !s.blocked) {
      this.cleanupPhysicistAll();
      return;
    }

    // Continuous victim stun-lock while caught in active sequence; confirmed cutscene Ults get cutscene invuln
    if (s.hitLanded && !s.whiffed && !s.blocked && !finalLaunchFired) {
      opp.action = 'hurt';
      opp.hitstunTimer = Math.max(opp.hitstunTimer, 0.22);
      opp.attackBufferTimer = 0;
      opp.dashBufferTimer = 0;
      opp.jumpBufferTimer = 0;
      if (isCutsceneUlt) {
        f.invulnTimer = Math.max(f.invulnTimer, 0.25);
      }
    }

    // Shared Whiff / Block Recovery exit handler
    if (s.phase === 'whiff_recover' || s.phase === 'block_recover') {
      s.gravityPull.active = false;
      s.lanceBeam.active = false;
      s.vectorRail.active = false;
      s.cameraOverride = null;
      s.timeScaleOverride = 1.0;
      f.vx = approach(f.vx, 0, 2200 * dt);
      f.x = clamp(f.x + f.vx * dt, ARENA.LEFT_WALL + 14, ARENA.RIGHT_WALL - 14);
      if (pt >= 0.55) {
        this.cleanupPhysicistAll();
      }
      return;
    }

    // ─── BASE S1: > GRAVITY SNAP & WARP PUNCH (Spatial Arrival Trigger — Zero Blind Waiting!) ───
    if (s.activeSkill === 'base_s1') {
      f.physicistSkillTag = 'base_s1';
      f.physicistHitActive = s.hitLanded;
      f.vx = approach(f.vx, 0, 1800 * dt);

      if (s.phase === 's1_snap') {
        if (pt >= 0.22 && !s.hitSet.has('s1_snap_star')) {
          s.hitSet.add('s1_snap_star');
          this.soundQueue.push({ type: 'physicist_snap' });
          triggerPhysicistSnapSpark(s, fPose.handR.x, fPose.handR.y, 0.45);
          this.spawnShockwave(fPose.handR.x, fPose.handR.y, 95, '#FFFFFF', 3.4, 0.24, 0.85, false);
          const midX = (f.x + opp.x) * 0.5;
          spawnPhysicistFormula(s, 'Fg = G·m₁m₂/r²', midX, f.y - 102, 0, -6, 1.1, 1.08, 0.15);
          spawnPhysicistFormula(s, '∇·g = -4πGρ', midX, f.y - 70, 0, -4, 1.1, 0.96, 0.15);
        }
        if (pt >= 0.45 && !s.hitSet.has('s1_pull_probe')) {
          s.hitSet.add('s1_pull_probe');
          const distToOpp = Math.abs(opp.x - f.x);
          if (distToOpp > PHYSICIST_TUNING.BASE_S1_PULL_RANGE) {
            s.whiffed = true;
            setPhysicistPhase(s, f, 'whiff_recover');
            return;
          }
          if (opp.action === 'block') {
            s.blocked = true;
            this.soundQueue.push({ type: 'punch_light' });
            this.spawnShockwave(opp.x, opp.y - 54, 110, '#e2e8f0', 3.8, 0.2, 0.75, false);
            this.spawnSparkBurst(opp.x - f.facing * 12, opp.y - 56, 10, '#f8fafc', 260, f.facing === 1 ? Math.PI : 0, 0.9);
            opp.vx = f.facing * 140;
            f.vx = -f.facing * 150;
            setPhysicistPhase(s, f, 'block_recover');
            return;
          }
          s.hitLanded = true;
          f.physicistHitActive = true;
          this.soundQueue.push({ type: 'gravity_pull' });
          this.applyHit(f, opp, {
            damage: PHYSICIST_TUNING.BASE_S1_PULL_DMG,
            knockbackX: 0,
            knockbackY: 0,
            energyGain: 6,
            hitstop: 0.03,
            isHeavy: false,
            isFinisher: false,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 54,
            slashAngle: 0,
            accentColor: '#e2e8f0',
            hitSound: 'gravity_pull',
          });
          setPhysicistPhase(s, f, 's1_pull');
        }
        return;
      }

      if (s.phase === 's1_pull') {
        s.gravityPull.active = true;
        s.gravityPull.originX = fPose.handR.x;
        s.gravityPull.originY = fPose.handR.y;
        s.gravityPull.targetX = opp.x;
        s.gravityPull.targetY = opp.y - 54;
        s.gravityPull.strength = 1;

        const targetX = clamp(f.x + f.facing * 76, ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
        const dx = targetX - opp.x;
        const prevOppX = opp.x;
        // Ramped gravitational pull velocity (immune to ground-friction wiping opp.vx every frame)
        const pullSpeed = Math.min(920, 440 + pt * 1100);
        if (Math.abs(dx) > 10) {
          const stepX = Math.sign(dx) * Math.min(Math.abs(dx), pullSpeed * dt);
          opp.x = clamp(opp.x + stepX, ARENA.LEFT_WALL + 14, ARENA.RIGHT_WALL - 14);
        }
        opp.vx = 0;
        if (opp.y < ARENA.FLOOR_Y) {
          opp.y = Math.min(ARENA.FLOOR_Y, opp.y + 480 * dt);
          opp.vy = 0;
        }
        const pullPulse = Math.floor(pt / 0.3);
        if (pullPulse >= 0 && !s.hitSet.has(`s1_pull_p_${pullPulse}`)) {
          s.hitSet.add(`s1_pull_p_${pullPulse}`);
          this.spawnShockwave(opp.x, opp.y - 54, 88, '#cbd5e1', 2.8, 0.22, 0.65, false);
          this.spawnSparkBurst(opp.x, opp.y - 54, 6, '#e2e8f0', 220, f.facing === 1 ? Math.PI : 0, 0.7);
          if (pullPulse > 0) this.soundQueue.push({ type: 'gravity_pull' });
        }
        s.cameraOverride = { x: (f.x + opp.x) * 0.5, y: ARENA.FLOOR_Y - 76, zoom: 1.08 + clamp(pt * 0.14, 0, 0.14) };

        // STRICT SPATIAL ARRIVAL CHECK: Only transition to charge when opponent has ACTUALLY arrived in front of caster!
        const distToTarget = Math.abs(targetX - opp.x);
        const distToCaster = Math.abs(opp.x - f.x);
        const arrived = distToTarget <= 14;
        const atWall = opp.x <= ARENA.LEFT_WALL + 20 || opp.x >= ARENA.RIGHT_WALL - 20;
        const wallStalled = atWall && pt > 0.15 && Math.abs(opp.x - prevOppX) < 0.5;
        if (arrived || (wallStalled && distToCaster <= 125)) {
          s.gravityPull.active = false;
          opp.vx = 0;
          if (distToCaster > 4) f.facing = opp.x >= f.x ? 1 : -1;
          setPhysicistPhase(s, f, 's1_charge');
        } else if (wallStalled || pt >= 1.8) {
          // Safety escape: if target could not reach punch range, cancel cleanly instead of punching thin air
          s.gravityPull.active = false;
          opp.vx = 0;
          s.whiffed = true;
          setPhysicistPhase(s, f, 'whiff_recover');
        }
        return;
      }

      if (s.phase === 's1_charge') {
        opp.vx = 0;
        const chargeP = clamp(pt / 1.15, 0, 1);
        s.cameraOverride = { x: (f.x + opp.x) * 0.5, y: ARENA.FLOOR_Y - 72, zoom: 1.2 + chargeP * 0.16 };
        if (!s.hitSet.has('s1_charge')) {
          s.hitSet.add('s1_charge');
          this.soundQueue.push({ type: 'space_warp' });
          const hx = fPose.handR.x;
          const hy = fPose.handR.y;
          spawnPhysicistFormula(s, 'F = ma', hx - 22, hy - 22, 10, 6, 1.05, 0.92, 0.2);
          spawnPhysicistFormula(s, 'p = mv', hx + 22, hy - 20, -10, 6, 1.05, 0.9, 0.2);
          spawnPhysicistFormula(s, 'Δp = F·Δt', hx, hy + 18, 0, -6, 1.05, 0.88, 0.2);
        }
        const chargeTick = Math.floor(pt / 0.28);
        if (chargeTick >= 0 && !s.hitSet.has(`s1_chg_${chargeTick}`)) {
          s.hitSet.add(`s1_chg_${chargeTick}`);
          const hx = fPose.handR.x;
          const hy = fPose.handR.y;
          this.spawnShockwave(hx, hy, 54 + chargeTick * 16, '#f8fafc', 3.2 + chargeTick * 0.35, 0.22, 0.85, false);
          this.spawnSparkBurst(hx, hy, 8 + chargeTick * 2, '#ffffff', 200 + chargeTick * 35, 0, Math.PI * 2);
          this.addShake(0.12 + chargeTick * 0.04, f.facing, 0);
          if (chargeTick % 2 === 1) {
            this.soundQueue.push({ type: 'space_warp' });
          } else if (chargeTick >= 2) {
            this.soundQueue.push({ type: 'physicist_snap' });
            triggerPhysicistSnapSpark(s, hx, hy, 0.26);
          }
        }
        if (pt >= 1.15) {
          setPhysicistPhase(s, f, 's1_punch');
        }
        return;
      }

      if (s.phase === 's1_punch') {
        if (pt >= 0.06 && !s.hitSet.has('s1_punch')) {
          s.hitSet.add('s1_punch');
          f.vx = f.facing * 260;
          this.soundQueue.push({ type: 'supersonic_boom' });
          this.spawnShockwave(fPose.handR.x + f.facing * 12, fPose.handR.y, 210, '#f8fafc', 5.8, 0.28, 0.92, false);
          this.spawnSparkBurst(opp.x, opp.y - 58, 20, '#ffffff', 400, f.facing === 1 ? 0 : Math.PI, 1.0);
          this.addShake(0.62, f.facing, 0);
          if (Math.abs(opp.x - f.x) <= 145) {
            this.applyHit(f, opp, {
              damage: PHYSICIST_TUNING.BASE_S1_PUNCH_DMG,
            knockbackX: f.facing * 720,
            knockbackY: -320,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
            hitstop: 0.08,
            isHeavy: true,
            isFinisher: false,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 58,
            slashAngle: 0,
            accentColor: '#f8fafc',
              hitSound: 'space_warp',
            });
          }
        }
        s.cameraOverride = { x: (f.x + opp.x) * 0.5, y: ARENA.FLOOR_Y - 76, zoom: 1.24 };
        f.x = clamp(f.x + f.vx * dt, ARENA.LEFT_WALL + 14, ARENA.RIGHT_WALL - 14);
        if (pt >= 0.5) {
          s.cameraOverride = null;
          setPhysicistPhase(s, f, 's1_recover');
        }
        return;
      }

      // s1_recover
      s.cameraOverride = null;
      f.x = clamp(f.x + f.vx * dt, ARENA.LEFT_WALL + 14, ARENA.RIGHT_WALL - 14);
      if (pt >= 0.35) {
        this.cleanupPhysicistAll();
      }
      return;
    }

    // ─── BASE S2: > VECTOR OVERDRIVE (Spatial Contact / Wall Trigger!) ───
    if (s.activeSkill === 'base_s2') {
      f.physicistSkillTag = 'base_s2';
      f.physicistHitActive = s.hitLanded;

      if (s.phase === 's2_aim') {
        s.vectorRail.active = true;
        s.vectorRail.x1 = fPose.handR.x;
        s.vectorRail.y = clamp(fPose.handR.y, ARENA.FLOOR_Y - 76, ARENA.FLOOR_Y - 46);
        s.vectorRail.x2 = clamp(f.x + f.facing * 580, ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
        const railTick = Math.floor(pt / 0.26);
        if (railTick >= 1 && !s.hitSet.has(`s2_rail_${railTick}`)) {
          s.hitSet.add(`s2_rail_${railTick}`);
          this.spawnSparkBurst(fPose.handR.x + f.facing * 24, s.vectorRail.y, 7, '#f8fafc', 260, f.facing === 1 ? 0 : Math.PI, 0.35);
          this.soundQueue.push({ type: 'physicist_snap' });
        }
        if (pt >= 0.55) {
          setPhysicistPhase(s, f, 's2_dash');
        }
        return;
      }

      if (s.phase === 's2_dash') {
        if (!s.hitSet.has('s2_dash_sfx')) {
          s.hitSet.add('s2_dash_sfx');
          this.soundQueue.push({ type: 'supersonic_boom' });
          this.spawnShockwave(f.x, f.y - 54, 145, '#e2e8f0', 4.6, 0.22, 0.78, false);
        }
        const dashSpeed = 1150;
        f.vx = f.facing * dashSpeed;
        const prevX = f.x;
        f.x = clamp(f.x + f.vx * dt, ARENA.LEFT_WALL + 18, ARENA.RIGHT_WALL - 18);
        const oppHeightOffFloor = ARENA.FLOOR_Y - opp.y;
        const crossedX =
          (f.facing === 1 && prevX - 34 <= opp.x && f.x + 42 >= opp.x) ||
          (f.facing === -1 && prevX + 34 >= opp.x && f.x - 42 <= opp.x) ||
          Math.abs(f.x - opp.x) <= 58;
        if (crossedX && oppHeightOffFloor <= PHYSICIST_TUNING.BASE_S2_RAIL_MAX_HEIGHT && !s.hitSet.has('s2_contact')) {
          s.hitSet.add('s2_contact');
          s.vectorRail.active = false;
          if (opp.action === 'block') {
            this.applyHit(f, opp, {
              damage: 14,
              knockbackX: f.facing * 200,
              knockbackY: 0,
              energyGain: 4,
              hitstop: 0.045,
              isHeavy: false,
              isFinisher: false,
              piercesBlock: false,
              impactX: opp.x,
              impactY: opp.y - 54,
              slashAngle: 0,
              accentColor: '#e2e8f0',
              hitSound: 'punch_light',
            });
            f.vx = -f.facing * 210;
            s.blocked = true;
            setPhysicistPhase(s, f, 'block_recover');
            return;
          }
          s.hitLanded = true;
          f.physicistHitActive = true;
          f.vx = 0;
          opp.vx = 0;
          opp.vy = 0;
          f.x = clamp(opp.x - f.facing * 52, ARENA.LEFT_WALL + 24, ARENA.RIGHT_WALL - 24);
          this.applyHit(f, opp, {
            damage: PHYSICIST_TUNING.BASE_S2_CONTACT_DMG,
            knockbackX: 0,
            knockbackY: 0,
            energyGain: 6,
            hitstop: 0.04,
            isHeavy: false,
            isFinisher: false,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 54,
            slashAngle: 0,
            accentColor: '#f8fafc',
            hitSound: 'space_warp',
          });
          s.timeScaleOverride = 0.22;
          s.cameraOverride = { x: (f.x + opp.x) * 0.5, y: opp.y - 64, zoom: 1.42 };
          spawnPhysicistFormula(s, 'Ek = ½mv²', (f.x + opp.x) * 0.5, opp.y - 68, 0, -4, 1.25, 1.08, 0.18);
          spawnPhysicistFormula(s, 'J = ∫F dt', (f.x + opp.x) * 0.5, opp.y - 38, 0, 3, 1.25, 0.94, 0.18);
          setPhysicistPhase(s, f, 's2_hold');
          return;
        }
        const hitWall = (f.facing === 1 && f.x >= ARENA.RIGHT_WALL - 20) || (f.facing === -1 && f.x <= ARENA.LEFT_WALL + 20);
        if (hitWall || pt >= 0.55) {
          s.vectorRail.active = false;
          s.whiffed = true;
          setPhysicistPhase(s, f, 'whiff_recover');
        }
        return;
      }

      if (s.phase === 's2_hold') {
        s.timeScaleOverride = 0.22;
        const holdP = clamp(pt / 1.1, 0, 1);
        s.cameraOverride = { x: (f.x + opp.x) * 0.5, y: opp.y - 64, zoom: 1.38 + holdP * 0.16 };
        const holdTick = Math.floor(pt / 0.28);
        if (holdTick >= 0 && !s.hitSet.has(`s2_hold_${holdTick}`)) {
          s.hitSet.add(`s2_hold_${holdTick}`);
          this.spawnShockwave(opp.x, opp.y - 54, 72 + holdTick * 20, '#f8fafc', 3.4 + holdTick * 0.3, 0.24, 0.85, false);
          this.spawnSparkBurst(opp.x + f.facing * 12, opp.y - 54, 9 + holdTick, '#ffffff', 240 + holdTick * 30, f.facing === 1 ? 0 : Math.PI, 0.85);
          this.addShake(0.14 + holdTick * 0.04, f.facing, 0);
          this.soundQueue.push({ type: holdTick % 2 === 0 ? 'gravity_pull' : 'space_warp' });
        }
        if (pt >= 1.1) {
          s.timeScaleOverride = 1.0;
          setPhysicistPhase(s, f, 's2_detonate');
        }
        return;
      }

      if (s.phase === 's2_detonate') {
        s.timeScaleOverride = 1.0;
        if (!s.hitSet.has('s2_detonate')) {
          s.hitSet.add('s2_detonate');
          this.soundQueue.push({ type: 'sphere_detonate' });
          this.spawnShockwave(opp.x, opp.y - 54, 240, '#ffffff', 6.2, 0.28, 0.95, true);
          this.spawnSparkBurst(opp.x, opp.y - 54, 24, '#ffffff', 440, f.facing === 1 ? 0 : Math.PI, 1.1);
          this.addShake(0.7, f.facing, 0);
          this.applyHit(f, opp, {
            damage: PHYSICIST_TUNING.BASE_S2_DETONATE_DMG,
            knockbackX: f.facing * 780,
            knockbackY: -340,
            energyGain: COMBAT_TUNING.ENERGY_SKILL1_HIT,
            hitstop: 0.08,
            isHeavy: true,
            isFinisher: false,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 54,
            slashAngle: 0,
            accentColor: '#f8fafc',
            hitSound: 'space_warp',
          });
        }
        s.cameraOverride = { x: (f.x + opp.x) * 0.5, y: ARENA.FLOOR_Y - 88, zoom: 1.2 };
        if (pt >= 0.5) {
          s.cameraOverride = null;
          setPhysicistPhase(s, f, 's2_recover');
        }
        return;
      }

      s.cameraOverride = null;
      if (pt >= 0.35) {
        this.cleanupPhysicistAll();
      }
      return;
    }

    // ─── ULT S1: > SCHWARZSCHILD COLLAPSE (Spatial Lift + Real Gravity Meteor Impact!) ───
    if (s.activeSkill === 'ult_s1') {
      f.physicistSkillTag = 'ult_s1';
      f.physicistHitActive = s.hitLanded;

      if (s.phase === 'u1_probe') {
        s.lanceBeam.x1 = fPose.handR.x;
        s.lanceBeam.y1 = fPose.handR.y;
        s.lanceBeam.x2 = clamp(f.x + f.facing * PHYSICIST_TUNING.ULT_S1_PROBE_RANGE, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20);
        s.lanceBeam.y2 = fPose.handR.y;
        s.lanceBeam.alpha = clamp(1 - pt / 0.6, 0.25, 1);

        if (pt >= 0.16 && pt < 0.55 && !s.hitSet.has('ult_s1_probe')) {
          if (this.isTargetInMeleeRange(f, opp, PHYSICIST_TUNING.ULT_S1_PROBE_RANGE, 150)) {
            s.hitSet.add('ult_s1_probe');
            s.lanceBeam.active = false;
            if (opp.action === 'block') {
              s.blocked = true;
              this.soundQueue.push({ type: 'punch_light' });
              this.spawnShockwave(opp.x, opp.y - 54, 115, '#e2e8f0', 4.0, 0.22, 0.8, false);
              this.spawnSparkBurst(opp.x, opp.y - 54, 12, '#f8fafc', 280, f.facing === 1 ? Math.PI : 0, 0.9);
              setPhysicistPhase(s, f, 'block_recover');
              return;
            }
            s.hitLanded = true;
            f.physicistHitActive = true;
            opp.vx = 0;
            opp.vy = 0;
            this.soundQueue.push({ type: 'physicist_snap' });
            triggerPhysicistSnapSpark(s, fPose.handR.x, fPose.handR.y, 0.55);
            this.applyHit(f, opp, {
              damage: PHYSICIST_TUNING.ULT_S1_LIFT_DMG,
              knockbackX: 0,
              knockbackY: 0,
              energyGain: 0,
              hitstop: 0.04,
              isHeavy: false,
              isFinisher: false,
              piercesBlock: true,
              impactX: opp.x,
              impactY: opp.y - 54,
              slashAngle: 0,
              accentColor: '#e2e8f0',
              hitSound: 'space_warp',
            });
            setPhysicistPhase(s, f, 'u1_bh_form');
            return;
          }
        }
        if (pt >= 0.55) {
          s.lanceBeam.active = false;
          s.whiffed = true;
          setPhysicistPhase(s, f, 'whiff_recover');
        }
        return;
      }

      const skyX = clamp(opp.x, ARENA.LEFT_WALL + 210, ARENA.RIGHT_WALL - 210);
      const skyY = ARENA.FLOOR_Y - 310;
      s.branchWindowOpen = s.phase === 'u1_lift_accrete';

      if (s.phase === 'u1_bh_form') {
        if (!s.hitSet.has('ult_s1_bh')) {
          s.hitSet.add('ult_s1_bh');
          s.blackHole.active = true;
          s.blackHole.trueMode = false;
          s.blackHole.x = skyX;
          s.blackHole.y = skyY;
          s.blackHole.intensity = 1;
          this.soundQueue.push({ type: 'black_hole_hum' });
          spawnPhysicistFormula(s, 'rs = 2GM/c²', skyX, skyY, 0, 0, 1.5, 1.35, 0.35);
        }
        const p = clamp(pt / 1.45, 0, 1);
        s.blackHole.radius = 12 + p * 38;
        if (Math.random() < 0.35) {
          spawnPhysicistDebris(s, skyX + (Math.random() - 0.5) * 420, ARENA.FLOOR_Y - 10, (Math.random() - 0.5) * 60, -180 - Math.random() * 120, 6 + Math.random() * 10);
        }
        const bhPulse = Math.floor(pt / 0.45);
        if (bhPulse >= 0 && !s.hitSet.has(`u1_bh_p_${bhPulse}`)) {
          s.hitSet.add(`u1_bh_p_${bhPulse}`);
          this.spawnShockwave(skyX, skyY, 120 + bhPulse * 18, '#cbd5e1', 3.4, 0.28, 0.8, false);
          this.addShake(0.14, 0, 1);
          this.soundQueue.push({ type: 'gravity_pull' });
        }
        s.cameraOverride = { x: skyX, y: skyY + 75, zoom: 1.06 - p * 0.12 };
        if (pt >= 1.45) {
          s.sphere.active = true;
          s.sphere.x = skyX;
          s.sphere.y = skyY;
          s.sphere.radius = 30;
          s.sphere.burning = false;
          setPhysicistPhase(s, f, 'u1_lift_accrete');
        }
        return;
      }

      if (s.phase === 'u1_lift_accrete') {
        s.sphere.active = true;
        s.sphere.x = skyX;
        s.sphere.y = skyY;
        s.sphere.radius = approach(s.sphere.radius, 82, 26 * dt);
        s.sphere.burning = false;
        opp.grounded = false;
        opp.vx = 0;
        opp.vy = 0;
        opp.x = approach(opp.x, skyX, 580 * dt);
        opp.y = approach(opp.y, skyY + 10, 520 * dt);
        if (Math.random() < 0.55) {
          spawnPhysicistDebris(s, skyX + (Math.random() - 0.5) * 440, ARENA.FLOOR_Y - 10, (Math.random() - 0.5) * 80, -210 - Math.random() * 140, 8 + Math.random() * 12);
        }
        const rockPulse = Math.floor(pt / 0.55);
        if (rockPulse >= 0 && !s.hitSet.has(`u1_rock_p_${rockPulse}`)) {
          s.hitSet.add(`u1_rock_p_${rockPulse}`);
          this.spawnShockwave(skyX, skyY, s.sphere.radius * 1.9, '#94a3b8', 3.6, 0.26, 0.75, false);
          this.spawnSparkBurst(skyX, skyY, 10, '#e2e8f0', 220, 0, Math.PI * 2);
          this.addShake(0.18, 0, 1);
          this.soundQueue.push({ type: rockPulse % 2 === 0 ? 'space_warp' : 'gravity_pull' });
        }
        s.cameraOverride = { x: skyX, y: skyY + 60, zoom: 0.92 };

        // REACTIVE TRIGGER: Once opponent is inside core AND meteor reaches full mass (or 2.8s cap) -> DROP!
        const oppReachedCore = Math.hypot(opp.x - skyX, opp.y - (skyY + 10)) <= 16;
        const sphereFull = s.sphere.radius >= 80;
        if ((oppReachedCore && sphereFull && pt >= 1.6) || pt >= 2.8) {
          s.blackHole.active = false;
          s.sphere.burning = true;
          s.sphereVy = 120;
          this.soundQueue.push({ type: 'supersonic_boom' });
          setPhysicistPhase(s, f, 'u1_reentry');
        }
        return;
      }

      if (s.phase === 'u1_reentry') {
        s.blackHole.active = false;
        s.sphere.burning = true;
        // Real gravity-accelerated descent!
        s.sphereVy += 1350 * dt;
        s.sphere.y += s.sphereVy * dt;
        opp.vx = 0;
        opp.vy = 0;
        opp.x = s.sphere.x;
        opp.y = s.sphere.y;
        const dropRatio = clamp((s.sphere.y - skyY) / Math.max(1, ARENA.FLOOR_Y - 56 - skyY), 0, 1);
        const firePulse = Math.floor(pt / 0.22);
        if (firePulse >= 0 && !s.hitSet.has(`u1_fire_p_${firePulse}`)) {
          s.hitSet.add(`u1_fire_p_${firePulse}`);
          this.spawnSparkBurst(s.sphere.x, s.sphere.y + s.sphere.radius * 0.5, 14, '#f97316', 300, -Math.PI / 2, 1.3);
          this.spawnShockwave(s.sphere.x, s.sphere.y + 18, s.sphere.radius * 1.8, '#fb923c', 4.0, 0.24, 0.6, false);
          this.addShake(0.22 + dropRatio * 0.25, 0, 1);
        }
        s.timeScaleOverride = dropRatio > 0.45 && dropRatio < 0.88 ? 0.35 : 1.0;
        s.cameraOverride = { x: s.sphere.x, y: Math.min(ARENA.FLOOR_Y - 96, s.sphere.y + 30), zoom: 0.96 + dropRatio * 0.22 };

        // REACTIVE FLOOR CONTACT TRIGGER: Detonate on exact ground touch!
        if (s.sphere.y + s.sphere.radius * 0.65 >= ARENA.FLOOR_Y || pt >= 2.2) {
          s.timeScaleOverride = 1.0;
          s.sphere.active = false;
          setPhysicistPhase(s, f, 'u1_detonate');
        }
        return;
      }

      if (s.phase === 'u1_detonate') {
        s.timeScaleOverride = 1.0;
        s.sphere.active = false;
        if (!s.hitSet.has('ult_s1_detonate')) {
          s.hitSet.add('ult_s1_detonate');
          this.soundQueue.push({ type: 'sphere_detonate' });
          if (physicistCanTriggerFlash(s, this.worldTime)) {
            this.triggerImpactFlash('bw', 3);
          }
          this.spawnShockwave(s.sphere.x, ARENA.FLOOR_Y - 12, 380, '#f97316', 7.8, 0.4, 0.48, true);
          this.spawnShockwave(s.sphere.x, ARENA.FLOOR_Y - 12, 260, '#ffffff', 5.4, 0.3, 0.62, false);
          this.spawnSparkBurst(s.sphere.x, ARENA.FLOOR_Y - 24, 32, '#fb923c', 500, -Math.PI / 2, Math.PI);
          this.addShake(0.92, 0, 1);
          opp.y = Math.min(opp.y, ARENA.FLOOR_Y - 24);
          this.applyHit(f, opp, {
            damage: PHYSICIST_TUNING.ULT_S1_METEOR_DMG,
            knockbackX: f.facing * 820,
            knockbackY: -520,
            energyGain: 0,
            hitstop: 0.1,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: true,
            impactX: opp.x,
            impactY: ARENA.FLOOR_Y - 40,
            slashAngle: 0,
            accentColor: '#f97316',
            hitSound: 'sphere_detonate',
          });
        }
        s.cameraOverride = null;
        if (pt >= 0.55) {
          setPhysicistPhase(s, f, 'u1_recover');
        }
        return;
      }

      if (pt >= 0.4) {
        this.cleanupPhysicistAll();
      }
      return;
    }

    // ─── ULT S2: > RELATIVISTIC SHATTER (Spatial Halfway Pull + Face-Contact Arrival!) ───
    if (s.activeSkill === 'ult_s2') {
      f.physicistSkillTag = 'ult_s2';
      f.physicistHitActive = s.hitLanded;

      if (s.phase === 'u2_probe') {
        s.gravityPull.active = true;
        s.gravityPull.originX = fPose.handR.x;
        s.gravityPull.originY = fPose.handR.y;
        s.gravityPull.targetX = opp.x;
        s.gravityPull.targetY = opp.y - 54;
        if (pt >= 0.16 && pt < 0.55 && !s.hitSet.has('ult_s2_probe')) {
          if (this.isTargetInMeleeRange(f, opp, PHYSICIST_TUNING.ULT_S2_PROBE_RANGE, 150)) {
            s.hitSet.add('ult_s2_probe');
            if (opp.action === 'block') {
              s.gravityPull.active = false;
              s.blocked = true;
              this.soundQueue.push({ type: 'punch_light' });
              this.spawnShockwave(opp.x, opp.y - 54, 115, '#e2e8f0', 4.0, 0.22, 0.8, false);
              this.spawnSparkBurst(opp.x, opp.y - 54, 12, '#f8fafc', 280, f.facing === 1 ? Math.PI : 0, 0.9);
              setPhysicistPhase(s, f, 'block_recover');
              return;
            }
            s.hitLanded = true;
            f.physicistHitActive = true;
            opp.vx = 0;
            opp.vy = 0;
            opp.grounded = false;
            setPhysicistPhase(s, f, 'u2_pull_half');
            return;
          }
        }
        if (pt >= 0.55) {
          s.gravityPull.active = false;
          s.whiffed = true;
          setPhysicistPhase(s, f, 'whiff_recover');
        }
        return;
      }

      if (s.phase === 'u2_pull_half') {
        s.gravityPull.active = true;
        s.gravityPull.originX = fPose.handR.x;
        s.gravityPull.originY = fPose.handR.y;
        s.gravityPull.targetX = opp.x;
        s.gravityPull.targetY = opp.y - 54;
        const halfwayX = clamp(f.x + f.facing * 155, ARENA.LEFT_WALL + 60, ARENA.RIGHT_WALL - 60);
        const prevOppX = opp.x;
        opp.grounded = false;
        opp.vx = 0;
        opp.vy = 0;
        opp.x = approach(opp.x, halfwayX, 520 * dt);
        opp.y = approach(opp.y, ARENA.FLOOR_Y - 28, 280 * dt);
        const pullPulse = Math.floor(pt / 0.36);
        if (pullPulse >= 0 && !s.hitSet.has(`u2_pull_p_${pullPulse}`)) {
          s.hitSet.add(`u2_pull_p_${pullPulse}`);
          this.spawnShockwave(opp.x, opp.y - 54, 95, '#e2e8f0', 3.0, 0.24, 0.7, false);
          this.spawnSparkBurst(opp.x, opp.y - 54, 7, '#ffffff', 220, f.facing === 1 ? Math.PI : 0, 0.8);
          this.soundQueue.push({ type: 'gravity_pull' });
        }
        s.cameraOverride = { x: (f.x + opp.x) * 0.5, y: ARENA.FLOOR_Y - 84, zoom: 1.15 };

        // REACTIVE HALFWAY ARRIVAL: Immediately snap & charge the instant opp reaches halfwayX!
        const reachedHalf = Math.abs(opp.x - halfwayX) <= 16;
        const stalled = pt > 0.12 && Math.abs(opp.x - prevOppX) < 0.5;
        if (reachedHalf || stalled || pt >= 1.5) {
          s.gravityPull.active = false;
          if (Math.abs(opp.x - f.x) > 4) f.facing = opp.x >= f.x ? 1 : -1;
          setPhysicistPhase(s, f, 'u2_snap_charge');
        }
        return;
      }

      if (s.phase === 'u2_snap_charge') {
        s.gravityPull.active = false;
        opp.vx = 0;
        opp.vy = 0;
        if (!s.hitSet.has('ult_s2_snap')) {
          s.hitSet.add('ult_s2_snap');
          this.soundQueue.push({ type: 'physicist_snap' });
          triggerPhysicistSnapSpark(s, fPose.handR.x, fPose.handR.y, 0.55);
          spawnPhysicistFormula(s, 'γ = 1/√(1-v²/c²)', (f.x + opp.x) * 0.5, ARENA.FLOOR_Y - 134, 0, -6, 1.15, 1.18, 0.3);
          spawnPhysicistFormula(s, 'E = mc²', (f.x + opp.x) * 0.5, ARENA.FLOOR_Y - 98, 0, -4, 1.15, 1.25, 0.3);
        }
        const chgPulse = Math.floor(pt / 0.32);
        if (chgPulse >= 0 && !s.hitSet.has(`u2_chg_p_${chgPulse}`)) {
          s.hitSet.add(`u2_chg_p_${chgPulse}`);
          this.spawnShockwave(f.x, f.y - 54, 65 + chgPulse * 20, '#ffffff', 3.4, 0.22, 0.82, false);
          this.spawnSparkBurst(f.x, f.y - 54, 9, '#f8fafc', 260, 0, Math.PI * 2);
          this.addShake(0.15, f.facing, 0);
          if (chgPulse > 0) this.soundQueue.push({ type: 'space_warp' });
        }
        s.cameraOverride = { x: (f.x + opp.x) * 0.5, y: ARENA.FLOOR_Y - 92, zoom: 1.28 };
        if (pt >= 0.95) {
          setPhysicistPhase(s, f, 'u2_dash');
        }
        return;
      }

      if (s.phase === 'u2_dash') {
        opp.vx = 0;
        opp.vy = 0;
        if (!s.hitSet.has('ult_s2_boom')) {
          s.hitSet.add('ult_s2_boom');
          this.soundQueue.push({ type: 'supersonic_boom' });
          this.spawnShockwave((f.x + opp.x) * 0.5, ARENA.FLOOR_Y - 68, 200, '#ffffff', 5.4, 0.25, 0.9, false);
        }
        const dashPulse = Math.floor(pt / 0.16);
        if (dashPulse >= 0 && !s.hitSet.has(`u2_dash_p_${dashPulse}`)) {
          s.hitSet.add(`u2_dash_p_${dashPulse}`);
          this.spawnShockwave(f.x, f.y - 56, 110, '#f8fafc', 3.4, 0.18, 0.85, false);
          this.spawnSparkBurst(f.x, f.y - 56, 10, '#ffffff', 340, f.facing === 1 ? Math.PI : 0, 0.7);
          this.addShake(0.22, f.facing, 0);
        }
        const faceTargetX = clamp(opp.x - f.facing * 44, ARENA.LEFT_WALL + 20, ARENA.RIGHT_WALL - 20);
        const prevFx = f.x;
        f.x = approach(f.x, faceTargetX, 1180 * dt);
        s.cameraOverride = { x: (f.x + opp.x) * 0.5, y: ARENA.FLOOR_Y - 82, zoom: 1.44 };

        // REACTIVE FACE-CONTACT ARRIVAL: Immediately shatter pocket on face impact!
        const reachedFace = Math.abs(f.x - faceTargetX) <= 16;
        const stalled = pt > 0.12 && Math.abs(f.x - prevFx) < 0.5;
        if (reachedFace || stalled || pt >= 0.8) {
          this.applyHit(f, opp, {
            damage: PHYSICIST_TUNING.ULT_S2_DASH_DMG,
            knockbackX: 0,
            knockbackY: 0,
            energyGain: 0,
            hitstop: 0.05,
            isHeavy: true,
            isFinisher: false,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 60,
            slashAngle: 0,
            accentColor: '#ffffff',
            hitSound: 'supersonic_boom',
          });
          setPhysicistPhase(s, f, 'u2_shatter');
        }
        return;
      }

      if (s.phase === 'u2_shatter') {
        s.timeScaleOverride = 0.22;
        const p = clamp(pt / 1.45, 0, 1);
        s.shatterPocket.active = true;
        s.shatterPocket.x = (f.x + opp.x) * 0.5;
        s.shatterPocket.y = ARENA.FLOOR_Y - 76;
        s.shatterPocket.crackProgress = p;
        s.shatterPocket.exploded = false;
        const crackTick = Math.floor(pt / 0.34);
        if (crackTick >= 0 && !s.hitSet.has(`u2_crack_${crackTick}`)) {
          s.hitSet.add(`u2_crack_${crackTick}`);
          this.soundQueue.push({ type: 'glass_shatter' });
          this.spawnSparkBurst(s.shatterPocket.x, s.shatterPocket.y, 14, '#ffffff', 300, 0, Math.PI * 2);
          this.addShake(0.2 + crackTick * 0.05, f.facing, 0);
        }
        s.cameraOverride = { x: s.shatterPocket.x, y: s.shatterPocket.y, zoom: 1.44 - p * 0.54 };
        if (pt >= 1.45) {
          s.timeScaleOverride = 1.0;
          setPhysicistPhase(s, f, 'u2_detonate');
        }
        return;
      }

      if (s.phase === 'u2_detonate') {
        s.timeScaleOverride = 1.0;
        s.shatterPocket.exploded = true;
        s.shatterPocket.active = false;
        if (!s.hitSet.has('ult_s2_detonate')) {
          s.hitSet.add('ult_s2_detonate');
          this.soundQueue.push({ type: 'glass_shatter' });
          this.soundQueue.push({ type: 'sphere_detonate' });
          if (physicistCanTriggerFlash(s, this.worldTime)) {
            this.triggerImpactFlash('bw', 3);
          }
          this.spawnShockwave(opp.x, opp.y - 60, 360, '#ffffff', 7.4, 0.36, 0.92, true);
          this.spawnSparkBurst(opp.x, opp.y - 60, 32, '#ffffff', 500, 0, Math.PI * 2);
          this.addShake(0.9, f.facing, 0);
          this.applyHit(f, opp, {
            damage: PHYSICIST_TUNING.ULT_S2_SHATTER_DMG,
            knockbackX: f.facing * 920,
            knockbackY: -420,
            energyGain: 0,
            hitstop: 0.095,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 60,
            slashAngle: 0,
            accentColor: '#ffffff',
            hitSound: 'glass_shatter',
          });
        }
        s.cameraOverride = null;
        if (pt >= 0.55) {
          setPhysicistPhase(s, f, 'u2_recover');
        }
        return;
      }

      if (pt >= 0.4) {
        this.cleanupPhysicistAll();
      }
      return;
    }

    // ─── ULT CHAIN 1+2: > ABSOLUTE EVENT HORIZON (Reactive Phase Machine — Zero Dead Air, 320 Total Damage!) ───
    if (s.activeSkill === 'ult_chain_12') {
      f.physicistSkillTag = 'ult_chain_12';
      f.physicistHitActive = true;
      const cx = s.sphere.x;
      const cy = s.sphere.y;

      if (s.phase === 'u12_pull_sphere') {
        s.sphere.active = true;
        s.sphere.radius = approach(s.sphere.radius, 102, 22 * dt);
        s.blackHole.active = true;
        s.blackHole.trueMode = false;
        s.blackHole.radius = approach(s.blackHole.radius, 42, 10 * dt);
        opp.grounded = false;
        opp.vx = 0;
        opp.vy = 0;
        opp.x = approach(opp.x, cx, 480 * dt);
        opp.y = approach(opp.y, cy, 480 * dt);
        if (Math.random() < 0.55) {
          spawnPhysicistDebris(s, cx + (Math.random() - 0.5) * 520, ARENA.FLOOR_Y - 12, (Math.random() - 0.5) * 90, -230, 10 + Math.random() * 14);
        }
        const buildPulse = Math.floor(pt / 0.65);
        if (buildPulse >= 0 && !s.hitSet.has(`u12_bld_${buildPulse}`)) {
          s.hitSet.add(`u12_bld_${buildPulse}`);
          this.spawnShockwave(cx, cy, s.sphere.radius * 2.0, '#cbd5e1', 3.8, 0.3, 0.75, false);
          this.addShake(0.18, 0, 1);
          this.soundQueue.push({ type: buildPulse % 2 === 0 ? 'gravity_pull' : 'space_warp' });
        }
        s.cameraOverride = { x: cx, y: cy + 50, zoom: 0.94 - clamp(pt / 3.0, 0, 1) * 0.08 };
        if ((Math.hypot(opp.x - cx, opp.y - cy) <= 14 && s.sphere.radius >= 98) || pt >= 2.8) {
          setPhysicistPhase(s, f, 'u12_fusion');
        }
        return;
      }

      if (s.phase === 'u12_fusion') {
        const p = clamp(pt / 2.2, 0, 1);
        opp.vx = 0;
        opp.vy = 0;
        if (!s.hitSet.has('ult12_fusion')) {
          s.hitSet.add('ult12_fusion');
          this.soundQueue.push({ type: 'space_warp' });
          spawnPhysicistFormula(s, 'E = mc²', cx - 120, cy - 20, 22, 4, 1.8, 1.35, 0.4);
          spawnPhysicistFormula(s, 'Gμν = (8πG/c⁴)Tμν', cx + 120, cy + 20, -22, -4, 1.8, 1.22, 0.4);
        }
        s.sphere.burning = p > 0.3;
        const fusPulse = Math.floor(pt / 0.52);
        if (fusPulse >= 0 && !s.hitSet.has(`u12_fus_${fusPulse}`)) {
          s.hitSet.add(`u12_fus_${fusPulse}`);
          this.spawnShockwave(cx, cy, s.sphere.radius * 1.9, s.sphere.burning ? '#fb923c' : '#e2e8f0', 4.4, 0.28, 0.82, false);
          this.spawnSparkBurst(cx, cy, 14, s.sphere.burning ? '#f97316' : '#ffffff', 280, 0, Math.PI * 2);
          this.addShake(0.22 + p * 0.22, 0, 1);
          this.soundQueue.push({ type: 'space_warp' });
        }
        s.cameraOverride = { x: cx, y: cy + 25, zoom: 0.86 + p * 0.24 };
        if (pt >= 2.2) {
          setPhysicistPhase(s, f, 'u12_countdown');
        }
        return;
      }

      if (s.phase === 'u12_countdown') {
        const p = clamp(pt / 2.0, 0, 1);
        opp.vx = 0;
        opp.vy = 0;
        s.countdownNumber = pt < 1.0 ? 2 : 1;
        s.sphere.burning = true;
        s.sphere.fractured = true;
        s.sphere.crackProgress = p;
        if (!s.hitSet.has('ult12_cd_2')) {
          s.hitSet.add('ult12_cd_2');
          this.soundQueue.push({ type: 'glass_shatter' });
          this.soundQueue.push({ type: 'physicist_snap' });
          this.spawnSparkBurst(cx, cy, 20, '#fb923c', 340, 0, Math.PI * 2);
          this.addShake(0.4, 0, 1);
        }
        if (pt >= 1.0 && !s.hitSet.has('ult12_cd_1')) {
          s.hitSet.add('ult12_cd_1');
          this.soundQueue.push({ type: 'glass_shatter' });
          this.soundQueue.push({ type: 'physicist_snap' });
          this.spawnShockwave(cx, cy, s.sphere.radius * 2.4, '#fef08a', 5.4, 0.28, 0.85, false);
          this.spawnSparkBurst(cx, cy, 26, '#fef08a', 400, 0, Math.PI * 2);
          this.addShake(0.58, 0, 1);
        }
        s.cameraOverride = { x: cx, y: cy + 10, zoom: 1.1 + p * 0.14 };
        if (pt >= 2.0) {
          s.countdownNumber = 0;
          setPhysicistPhase(s, f, 'u12_shatter');
        }
        return;
      }

      if (s.phase === 'u12_shatter') {
        s.countdownNumber = 0;
        s.sphere.shellShattered = true;
        s.sphere.active = false;
        s.blackHole.active = true;
        s.blackHole.trueMode = true;
        s.blackHole.radius = 94;
        s.blackHole.intensity = 1.45;
        opp.vx = 0;
        opp.vy = 0;
        if (!s.hitSet.has('ult12_shatter')) {
          s.hitSet.add('ult12_shatter');
          this.soundQueue.push({ type: 'glass_shatter' });
          this.soundQueue.push({ type: 'sphere_detonate' });
          this.soundQueue.push({ type: 'black_hole_hum' });
          if (physicistCanTriggerFlash(s, this.worldTime)) {
            this.triggerImpactFlash('bw', 3);
          }
          this.spawnShockwave(cx, cy, 430, '#ffffff', 8.2, 0.42, 0.92, true);
          this.spawnSparkBurst(cx, cy, 34, '#ffffff', 540, 0, Math.PI * 2);
          this.addShake(0.96, 0, 1);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.1);
          this.applyHit(f, opp, {
            damage: PHYSICIST_TUNING.ULT_12_SHATTER_DMG,
            knockbackX: 0,
            knockbackY: 0,
            energyGain: 0,
            hitstop: 0.08,
            isHeavy: true,
            isFinisher: false,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 36,
            slashAngle: 0,
            accentColor: '#ffffff',
            hitSound: 'sphere_detonate',
          });
        }
        s.cameraOverride = { x: cx, y: cy + 30, zoom: 0.84 };
        if (pt >= 1.0) {
          setPhysicistPhase(s, f, 'u12_crush');
        }
        return;
      }

      if (s.phase === 'u12_crush') {
        const p = clamp(pt / 4.2, 0, 1);
        s.blackHole.active = true;
        s.blackHole.trueMode = true;
        s.blackHole.radius = 94 + Math.sin(s.elapsed * 9) * 6;
        opp.vx = 0;
        opp.vy = 0;
        opp.x = cx + Math.cos(s.elapsed * 10) * (36 * (1 - p * 0.5));
        opp.y = cy + Math.sin(s.elapsed * 10) * (24 * (1 - p * 0.5));
        const tickIdx = Math.floor(pt / 0.68);
        const tickKey = `ult12_crush_${tickIdx}`;
        if (tickIdx >= 0 && tickIdx < 6 && !s.hitSet.has(tickKey)) {
          s.hitSet.add(tickKey);
          this.soundQueue.push({ type: tickIdx % 2 === 0 ? 'gravity_pull' : 'black_hole_hum' });
          this.spawnShockwave(cx, cy, 245, '#e2e8f0', 4.6, 0.3, 0.85, false);
          this.spawnSparkBurst(cx, cy, 16, '#ffffff', 320, 0, Math.PI * 2);
          this.addShake(0.38, 0, 0);
          this.applyHit(f, opp, {
            damage: PHYSICIST_TUNING.ULT_12_CRUSH_TICK_DMG,
            knockbackX: 0,
            knockbackY: 0,
            energyGain: 0,
            hitstop: 0,
            isHeavy: false,
            isFinisher: false,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 36,
            slashAngle: 0,
            accentColor: '#e2e8f0',
            hitSound: 'gravity_pull',
          });
        }
        if (Math.random() < 0.6) {
          spawnPhysicistDebris(s, cx + (Math.random() - 0.5) * 760, ARENA.FLOOR_Y - 8, 0, -280, 10 + Math.random() * 14);
        }
        s.cameraOverride = { x: cx, y: ARENA.FLOOR_Y - 190, zoom: 0.72 };
        if (pt >= 4.2) {
          setPhysicistPhase(s, f, 'u12_hawking');
        }
        return;
      }

      if (s.phase === 'u12_hawking') {
        const p = clamp(pt / 1.6, 0, 1);
        s.blackHole.collapsing = true;
        s.blackHole.radius = Math.max(2, 94 * (1 - p));
        s.blackHole.vanishPop = p >= 0.7 ? clamp((p - 0.7) / 0.3, 0, 1) : 0;
        if (!s.hitSet.has('ult12_hawking')) {
          s.hitSet.add('ult12_hawking');
          this.soundQueue.push({ type: 'physicist_snap' });
          triggerPhysicistSnapSpark(s, fPose.handR.x, fPose.handR.y, 0.6);
          spawnPhysicistFormula(s, 'TH = ℏc³ / 8πGMkB', cx, cy - 36, 0, -14, 1.4, 1.3, 0.35);
        }
        if (p >= 0.7 && !s.hitSet.has('ult12_final_pop')) {
          s.hitSet.add('ult12_final_pop');
          s.blackHole.active = false;
          this.soundQueue.push({ type: 'sphere_detonate' });
          this.spawnShockwave(cx, cy, 400, '#ffffff', 7.6, 0.38, 0.92, true);
          this.spawnSparkBurst(cx, cy, 34, '#ffffff', 520, 0, Math.PI * 2);
          this.applyHit(f, opp, {
            damage: PHYSICIST_TUNING.ULT_12_FINAL_POP_DMG,
            knockbackX: f.facing * 860,
            knockbackY: -460,
            energyGain: 0,
            hitstop: 0.095,
            isHeavy: true,
            isFinisher: true,
            piercesBlock: true,
            impactX: opp.x,
            impactY: opp.y - 40,
            slashAngle: 0,
            accentColor: '#ffffff',
            hitSound: 'sphere_detonate',
          });
        }
        s.cameraOverride = null;
        if (pt >= 1.6) {
          f.energy = 0;
          f.awakeningTimer = 0;
          opp.grounded = false;
          opp.vy = Math.max(opp.vy, 180);
          setPhysicistPhase(s, f, 'u12_recover');
        }
        return;
      }

      if (pt >= 0.4) {
        this.cleanupPhysicistAll();
      }
      return;
    }
  }
}
