import { computeQuadrupedPose, computeSkeletonPose, smoothQuadrupedPose } from './rig';
import { DojoSimulation } from './simulation';
import { drawThanhLongDragon, drawThanhLongHeadCloseup, drawTaperedRibbon, drawCalligraphicQiWisp } from './azureDragonModel';
import { drawPhysicistAwakenedAura, drawPhysicistSceneVfx } from './physicistRenderer';
import { Scp097AnimController, evaluateScp097TargetPose, type Scp097AnimState } from './scp097Anim';
import { drawScp097AnimPose } from './scp097Model';
import {
  ARENA,
  COMBAT_TUNING,
  getFighterProfile,
  type AdminCursorTetherVfx,
  type AdminGravityZoneVfx,
  type AdminKernelPanicState,
  type AdminLaserTriangleVfx,
  type AdminPopupCrushVfx,
  type AdminSpikeVfx,
  type AdminTagVfx,
  type AdminTerminalPortalVfx,
  type AmericanBombPlumeVfx,
  type AmericanCasingVfx,
  type AmericanFireworkVfx,
  type AmericanJetVfx,
  type AmericanNukeVfx,
  type AmericanShieldVfx,
  type AmericanSuplexCraterVfx,
  type ArenaStageId,
  type BloodStainDecal,
  type GroundScorchDecal,
  ImpactCoreVfx,
  ShockwaveVfx,
  InkSmokeWispVfx,
  FloorDustPuffVfx,
  type CrackleBoltVfx,
  type EnergyBeamVfx,
  type FallingBladeVfx,
  type FighterId,
  type FighterState,
  type HorseGasCloudVfx,
  type HorseMudProjectileVfx,
  type HorseNeighWaveVfx,
  type HorseSplatDecal,
  type HorseWhipArcVfx,
  type KineticConeVfx,
  type MoltenScarDecal,
  type ProjectileVfx,
  type QuadrupedLegPose,
  type QuadrupedPose,
  type RealManCameraFlashState,
  type RealManFanAgentVfx,
  type RealManLamboVfx,
  type RockDebrisVfx,
  type ScarfNode,
  type SkeletonPose,
  type SlashArcVfx,
  type SmearWedgeVfx,
  type StoneCrackDecal,
  type StrengthAirTearVfx,
  type StrengthXRayOverlayState,
  type Vec2,
  type VirabotSpiderVfx,
  type VoidRiftVfx,
  type VortexVfx,
} from './types';

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

interface RealManTrailPoint {
  x: number;
  y: number;
  active: boolean;
}

interface RealManJointTrail {
  points: RealManTrailPoint[];
  head: number;
  count: number;
}

interface RealManSlotTrails {
  handR: RealManJointTrail;
  handL: RealManJointTrail;
  footR: RealManJointTrail;
  footL: RealManJointTrail;
  lastWorldTime: number;
  lastAnchorX: number;
  lastAnchorY: number;
}

const REALMAN_TRAIL_CAPACITY = 10;

function createRealManJointTrail(): RealManJointTrail {
  const points: RealManTrailPoint[] = [];
  for (let i = 0; i < REALMAN_TRAIL_CAPACITY; i++) {
    points.push({ x: 0, y: 0, active: false });
  }
  return { points, head: 0, count: 0 };
}

function createRealManSlotTrails(): RealManSlotTrails {
  return {
    handR: createRealManJointTrail(),
    handL: createRealManJointTrail(),
    footR: createRealManJointTrail(),
    footL: createRealManJointTrail(),
    lastWorldTime: -1,
    lastAnchorX: 0,
    lastAnchorY: 0,
  };
}

function seededNoise(seed: number, idx: number): number {
  const n = Math.sin(seed * 12.9898 + idx * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

export type QualityTier = 'HIGH' | 'MEDIUM' | 'LOW';

export class DojoRenderer {
  public qualityTier: QualityTier = 'HIGH';
  private vignetteCanvas: HTMLCanvasElement | null = null;
  private scp097Anims: Record<'player' | 'opponent', { ctrl: Scp097AnimController; wasGrounded: boolean; landTimer: number; wasDown: boolean; getupTimer: number; lastWorldTime: number }> = {
    player: { ctrl: new Scp097AnimController('idle'), wasGrounded: true, landTimer: 0, wasDown: false, getupTimer: 0, lastWorldTime: 0 },
    opponent: { ctrl: new Scp097AnimController('idle'), wasGrounded: true, landTimer: 0, wasDown: false, getupTimer: 0, lastWorldTime: 0 },
  };

  private drawLiveScp097(
    ctx: CanvasRenderingContext2D,
    slot: 'player' | 'opponent',
    f: FighterState,
    worldTime: number,
    floorY: number,
    isImpactFrame: boolean
  ): void {
    const track = this.scp097Anims[slot];
    const rawDt = worldTime > track.lastWorldTime ? worldTime - track.lastWorldTime : 1 / 60;
    const dt = Math.min(Math.max(rawDt, 1 / 240), 1 / 30);
    track.lastWorldTime = worldTime;

    if (!track.wasGrounded && f.grounded) {
      track.landTimer = 0.18;
    }
    track.wasGrounded = f.grounded;
    if (track.landTimer > 0) track.landTimer = Math.max(0, track.landTimer - dt);

    const isDown = f.grounded && f.action === 'hurt' && Math.abs(f.tumbleAngle) > 0.65;
    if (track.wasDown && !isDown && f.grounded && f.action !== 'hurt') {
      track.getupTimer = 0.42;
    }
    track.wasDown = isDown;
    if (track.getupTimer > 0) track.getupTimer = Math.max(0, track.getupTimer - dt);

    let targetState: Scp097AnimState = 'idle';
    if (f.guardBrokenTimer > 0) {
      targetState = 'guard_break';
    } else if (isDown) {
      targetState = 'knockdown';
    } else if (f.action === 'hurt' || f.hitstunTimer > 0) {
      targetState = 'hitstun';
    } else if (track.getupTimer > 0 && f.action === 'idle') {
      targetState = 'getup';
    } else if (f.action === 'block') {
      targetState = 'guard';
    } else if (f.action === 'dash') {
      targetState = f.vx * f.facing < -15 ? 'backstep' : 'dash';
    } else if (!f.grounded) {
      if (f.vy < -160) targetState = 'jump_rise';
      else if (Math.abs(f.vy) <= 160) targetState = 'jump_apex';
      else targetState = 'jump_fall';
    } else if (track.landTimer > 0 && Math.abs(f.vx) < 120) {
      targetState = 'jump_land';
    } else if (Math.abs(f.vx) > 210) {
      targetState = 'run';
    } else if (Math.abs(f.vx) > 25) {
      targetState = 'walk';
    } else {
      targetState = 'idle';
    }

    const pose = track.ctrl.update(dt, targetState);
    const groundOffsetY = Math.max(0, floorY - f.y);
    const flashMode =
      isImpactFrame
        ? 'impact'
        : f.hitFlashTimer > 0
          ? 'white'
          : f.hitFlashCrimsonTimer > 0
            ? 'crimson'
            : 'none';
    drawScp097AnimPose(ctx, f.x, f.y, f.facing, pose, 1.0, groundOffsetY, flashMode);
  }
  private vignetteW = 0;
  private vignetteH = 0;
  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
  }

  private ensureVignetteCache(viewW: number, viewH: number): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const w = Math.max(1, Math.round(viewW * 0.5));
    const h = Math.max(1, Math.round(viewH * 0.5));
    if (this.vignetteCanvas && this.vignetteW === w && this.vignetteH === h) {
      return this.vignetteCanvas;
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (g) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const outerR = Math.hypot(cx, cy);
      const grad = g.createRadialGradient(cx, cy, outerR * 0.54, cx, cy, outerR);
      grad.addColorStop(0, 'rgba(2, 6, 18, 0)');
      grad.addColorStop(1, 'rgba(2, 6, 18, 1)');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }
    this.vignetteCanvas = c;
    this.vignetteW = w;
    this.vignetteH = h;
    return c;
  }
  private bgCanvas: HTMLCanvasElement | null = null;
  private bgCacheStage: ArenaStageId | null = null;
  private rainDrops: Array<{ x: number; y: number; len: number; speed: number; alpha: number }> = [];
  private lavaEmbers: Array<{ x: number; y: number; vx: number; vy: number; size: number; phase: number; alpha: number }> = [];
  private mistSprite: HTMLCanvasElement | null = null;
  private realManAuraSprite: HTMLCanvasElement | null = null;
  private dustMotes: DustMote[] = [];
  private readonly bgPadX = 440;
  private readonly realManTrails: Record<'player' | 'opponent', RealManSlotTrails> = {
    player: createRealManSlotTrails(),
    opponent: createRealManSlotTrails(),
  };
  private prevQuadPoses: Record<'player' | 'opponent', QuadrupedPose | null> = {
    player: null,
    opponent: null,
  };

  private getSmoothedQuadPose(
    slot: 'player' | 'opponent',
    fighter: FighterState,
    worldTime: number,
    dt: number
  ): QuadrupedPose {
    const target = computeQuadrupedPose(fighter, worldTime);
    const fastMove =
      fighter.action === 'attack1' ||
      fighter.action === 'attack2' ||
      fighter.action === 'attack3' ||
      fighter.action === 'attack4' ||
      fighter.action === 'skill1' ||
      fighter.action === 'skill2';
    const smoothed = smoothQuadrupedPose(
      this.prevQuadPoses[slot],
      target,
      dt,
      fastMove ? 26 : 20
    );
    this.prevQuadPoses[slot] = smoothed;
    return smoothed;
  }

  constructor() {
    for (let i = 0; i < 34; i++) {
      this.dustMotes.push({
        x: (i * 197) % ARENA.WIDTH,
        y: 80 + ((i * 89) % (ARENA.FLOOR_Y - 90)),
        vx: -10 - (i % 5) * 4,
        vy: -4 + (i % 3) * 2.5,
        size: 1.2 + (i % 3) * 0.9,
        alpha: 0.12 + (i % 4) * 0.06,
      });
    }
    for (let i = 0; i < 64; i++) {
      this.rainDrops.push({
        x: ((i * 173) % (ARENA.WIDTH + 600)) - 300,
        y: (i * 67) % ARENA.FLOOR_Y,
        len: 16 + (i % 4) * 7,
        speed: 780 + (i % 5) * 95,
        alpha: 0.16 + (i % 4) * 0.07,
      });
    }
    for (let i = 0; i < 42; i++) {
      this.lavaEmbers.push({
        x: (i * 151) % ARENA.WIDTH,
        y: ARENA.FLOOR_Y - ((i * 43) % 420),
        vx: (i % 2 === 0 ? 1 : -1) * (10 + (i % 5) * 5),
        vy: -(38 + (i % 6) * 14),
        size: 1.6 + (i % 3) * 1.1,
        phase: i * 0.7,
        alpha: 0.35 + (i % 4) * 0.14,
      });
    }
  }

  private ensureMistSprite(): HTMLCanvasElement {
    if (this.mistSprite) return this.mistSprite;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const mctx = c.getContext('2d')!;
    const grad = mctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(220, 38, 38, 0.95)');
    grad.addColorStop(0.55, 'rgba(153, 27, 27, 0.5)');
    grad.addColorStop(1, 'rgba(127, 29, 29, 0)');
    mctx.fillStyle = grad;
    mctx.fillRect(0, 0, 64, 64);
    this.mistSprite = c;
    return c;
  }

  private ensureBackgroundCache(stageId: ArenaStageId): HTMLCanvasElement {
    if (this.bgCanvas && this.bgCacheStage === stageId) return this.bgCanvas;
    if (stageId === 'pagoda') {
      this.bgCanvas = this.buildPagodaBackground();
      this.bgCacheStage = stageId;
      return this.bgCanvas;
    }
    if (stageId === 'lava') {
      this.bgCanvas = this.buildLavaBackground();
      this.bgCacheStage = stageId;
      return this.bgCanvas;
    }
    const padX = this.bgPadX;
    const totalW = ARENA.WIDTH + padX * 2;
    const totalH = 920;
    const c = document.createElement('canvas');
    c.width = totalW;
    c.height = totalH;
    const ctx = c.getContext('2d')!;

    ctx.save();
    ctx.translate(padX, 0);

    // Brighter Misty Twilight Dojo sky gradient for razor-sharp un-outlined stickman silhouette contrast
    const sky = ctx.createLinearGradient(0, -160, 0, ARENA.FLOOR_Y);
    sky.addColorStop(0, '#1B2538');
    sky.addColorStop(0.48, '#364766');
    sky.addColorStop(0.84, '#5B7090');
    sky.addColorStop(1, '#798EAB');
    ctx.fillStyle = sky;
    ctx.fillRect(-padX, -160, totalW, ARENA.FLOOR_Y + 160);

    // Pale silver twilight moon glow in upper-right sky
    const moonX = 1360;
    const moonY = 166;
    const moonHalo = ctx.createRadialGradient(moonX, moonY, 22, moonX, moonY, 310);
    moonHalo.addColorStop(0, 'rgba(241, 245, 249, 0.44)');
    moonHalo.addColorStop(0.4, 'rgba(203, 213, 225, 0.16)');
    moonHalo.addColorStop(1, 'rgba(51, 65, 85, 0)');
    ctx.fillStyle = moonHalo;
    ctx.fillRect(moonX - 320, moonY - 320, 640, 640);

    ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(54, 71, 102, 0.34)';
    ctx.beginPath();
    ctx.ellipse(moonX - 36, moonY + 18, 134, 12, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(moonX + 48, moonY - 12, 98, 9, 0.05, 0, Math.PI * 2);
    ctx.fill();

    // Distant twilight sumi-e mountain ridge silhouettes
    ctx.fillStyle = '#263348';
    ctx.beginPath();
    ctx.moveTo(-padX, ARENA.FLOOR_Y);
    ctx.lineTo(-padX, 370);
    ctx.lineTo(-160, 310);
    ctx.lineTo(190, 315);
    ctx.lineTo(390, 385);
    ctx.lineTo(620, 290);
    ctx.lineTo(840, 365);
    ctx.lineTo(1070, 305);
    ctx.lineTo(1320, 365);
    ctx.lineTo(1560, 295);
    ctx.lineTo(1820, 360);
    ctx.lineTo(2080, 308);
    ctx.lineTo(ARENA.WIDTH + padX, 375);
    ctx.lineTo(ARENA.WIDTH + padX, ARENA.FLOOR_Y);
    ctx.closePath();
    ctx.fill();

    // Soft backlit twilight dojo interior wall & luminous rice-paper shoji panels
    const wallTop = 210;
    const wallGrad = ctx.createLinearGradient(0, wallTop, 0, ARENA.FLOOR_Y);
    wallGrad.addColorStop(0, 'rgba(38, 49, 69, 0.82)');
    wallGrad.addColorStop(0.55, 'rgba(65, 82, 108, 0.78)');
    wallGrad.addColorStop(1, 'rgba(98, 117, 144, 0.82)');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(-padX, wallTop, totalW, ARENA.FLOOR_Y - wallTop);

    const panelY = 250;
    const panelH = ARENA.FLOOR_Y - panelY - 24;
    const panelXs = [-360, -110, 140, 390, 640, 890, 1140, 1390, 1640, 1890, 2140];
    for (const px of panelXs) {
      const panelW = 200;
      const shojiGrad = ctx.createLinearGradient(px, panelY, px, panelY + panelH);
      shojiGrad.addColorStop(0, 'rgba(226, 232, 240, 0.36)');
      shojiGrad.addColorStop(0.65, 'rgba(203, 213, 225, 0.28)');
      shojiGrad.addColorStop(1, 'rgba(186, 200, 220, 0.2)');
      ctx.fillStyle = shojiGrad;
      ctx.fillRect(px, panelY, panelW, panelH);

      ctx.strokeStyle = 'rgba(27, 34, 49, 0.72)';
      ctx.lineWidth = 3;
      ctx.strokeRect(px, panelY, panelW, panelH);

      ctx.lineWidth = 1.4;
      for (let gx = 1; gx < 4; gx++) {
        const lx = px + (panelW / 4) * gx;
        ctx.beginPath();
        ctx.moveTo(lx, panelY);
        ctx.lineTo(lx, panelY + panelH);
        ctx.stroke();
      }
      for (let gy = 1; gy < 5; gy++) {
        const ly = panelY + (panelH / 5) * gy;
        ctx.beginPath();
        ctx.moveTo(px, ly);
        ctx.lineTo(px + panelW, ly);
        ctx.stroke();
      }
    }

    // Structural dark cedar beams & pillars across hall
    ctx.fillStyle = '#182030';
    ctx.fillRect(-padX, 198, totalW, 26);
    const pillarXs = [-410, -155, 92, 352, 608, 864, 1118, 1365, 1615, 1865, 2115];
    for (const px of pillarXs) {
      ctx.fillStyle = '#1E2738';
      ctx.fillRect(px, 210, 30, ARENA.FLOOR_Y - 210);
      ctx.fillStyle = 'rgba(241, 245, 249, 0.14)';
      ctx.fillRect(px + 26, 210, 2, ARENA.FLOOR_Y - 210);
    }

    // Luminous drifting low-lying twilight mist veil right behind combat lane (makes dark & crimson silhouettes POP!)
    const mistBand = ctx.createLinearGradient(0, ARENA.FLOOR_Y - 190, 0, ARENA.FLOOR_Y);
    mistBand.addColorStop(0, 'rgba(226, 232, 240, 0)');
    mistBand.addColorStop(0.65, 'rgba(203, 213, 225, 0.16)');
    mistBand.addColorStop(1, 'rgba(226, 232, 240, 0.28)');
    ctx.fillStyle = mistBand;
    ctx.fillRect(-padX, ARENA.FLOOR_Y - 190, totalW, 190);

    // Warm crimson paper lanterns
    const lanternXs = [240, 740, 1180, 1680];
    for (const lx of lanternXs) {
      const glow = ctx.createRadialGradient(lx, 256, 4, lx, 256, 78);
      glow.addColorStop(0, 'rgba(248, 113, 113, 0.24)');
      glow.addColorStop(0.5, 'rgba(220, 38, 38, 0.08)');
      glow.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx, 256, 78, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lx, 224);
      ctx.lineTo(lx, 240);
      ctx.stroke();

      ctx.fillStyle = '#991B1B';
      ctx.beginPath();
      ctx.ellipse(lx, 256, 11, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FECACA';
      ctx.beginPath();
      ctx.ellipse(lx, 256, 4, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#182030';
      ctx.fillRect(lx - 7, 239, 14, 3);
      ctx.fillRect(lx - 7, 270, 14, 3);
    }

    // Center calligraphy hanging scroll
    const scrollX = ARENA.WIDTH * 0.5 - 39;
    const scrollY = 248;
    ctx.fillStyle = '#182030';
    ctx.fillRect(scrollX - 6, scrollY - 5, 90, 6);
    ctx.fillRect(scrollX - 6, scrollY + 162, 90, 6);
    ctx.fillStyle = '#CBD5E1';
    ctx.globalAlpha = 0.28;
    ctx.fillRect(scrollX, scrollY, 78, 162);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(scrollX, scrollY, 78, 162);

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.56)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(scrollX + 22, scrollY + 34);
    ctx.lineTo(scrollX + 56, scrollY + 30);
    ctx.moveTo(scrollX + 39, scrollY + 26);
    ctx.quadraticCurveTo(scrollX + 41, scrollY + 78, scrollX + 36, scrollY + 126);
    ctx.moveTo(scrollX + 20, scrollY + 62);
    ctx.quadraticCurveTo(scrollX + 39, scrollY + 56, scrollX + 58, scrollY + 66);
    ctx.moveTo(scrollX + 24, scrollY + 94);
    ctx.lineTo(scrollX + 54, scrollY + 114);
    ctx.stroke();

    ctx.fillStyle = 'rgba(220, 38, 38, 0.72)';
    ctx.fillRect(scrollX + 52, scrollY + 132, 13, 13);

    // Weathered slate-timber dojo floor with clean horizon separation
    const floorGrad = ctx.createLinearGradient(0, ARENA.FLOOR_Y, 0, totalH);
    floorGrad.addColorStop(0, '#3D4B61');
    floorGrad.addColorStop(0.16, '#293447');
    floorGrad.addColorStop(1, '#131926');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(-padX, ARENA.FLOOR_Y, totalW, totalH - ARENA.FLOOR_Y);

    const rimGrad = ctx.createLinearGradient(-padX, 0, ARENA.WIDTH + padX, 0);
    rimGrad.addColorStop(0, 'rgba(203, 213, 225, 0.16)');
    rimGrad.addColorStop(0.5, 'rgba(248, 250, 252, 0.65)');
    rimGrad.addColorStop(1, 'rgba(203, 213, 225, 0.16)');
    ctx.fillStyle = rimGrad;
    ctx.fillRect(-padX, ARENA.FLOOR_Y, totalW, 2.8);

    ctx.strokeStyle = 'rgba(241, 245, 249, 0.085)';
    ctx.lineWidth = 1.5;
    const center = ARENA.WIDTH * 0.5;
    for (let i = -18; i <= 18; i++) {
      const topX = center + i * 92;
      const botX = center + i * 165;
      ctx.beginPath();
      ctx.moveTo(topX, ARENA.FLOOR_Y + 2);
      ctx.lineTo(botX, totalH);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-padX, ARENA.FLOOR_Y + 46);
    ctx.lineTo(ARENA.WIDTH + padX, ARENA.FLOOR_Y + 46);
    ctx.moveTo(-padX, ARENA.FLOOR_Y + 108);
    ctx.lineTo(ARENA.WIDTH + padX, ARENA.FLOOR_Y + 108);
    ctx.moveTo(-padX, ARENA.FLOOR_Y + 190);
    ctx.lineTo(ARENA.WIDTH + padX, ARENA.FLOOR_Y + 190);
    ctx.stroke();

    // High-visibility boundary pillars at LEFT_WALL & RIGHT_WALL for wall-bounce readability
    ctx.fillStyle = 'rgba(239, 68, 68, 0.68)';
    ctx.fillRect(ARENA.LEFT_WALL - 3, ARENA.FLOOR_Y - 18, 6, 18);
    ctx.fillRect(ARENA.RIGHT_WALL - 3, ARENA.FLOOR_Y - 18, 6, 18);

    ctx.restore();
    this.bgCanvas = c;
    this.bgCacheStage = 'dojo';
    return c;
  }

  private buildPagodaBackground(): HTMLCanvasElement {
    const padX = this.bgPadX;
    const totalW = ARENA.WIDTH + padX * 2;
    const totalH = 920;
    const c = document.createElement('canvas');
    c.width = totalW;
    c.height = totalH;
    const ctx = c.getContext('2d')!;
    ctx.save();
    ctx.translate(padX, 0);

    // Deep stormy indigo night sky
    const sky = ctx.createLinearGradient(0, -160, 0, ARENA.FLOOR_Y);
    sky.addColorStop(0, '#090F1E');
    sky.addColorStop(0.5, '#15223B');
    sky.addColorStop(0.85, '#243554');
    sky.addColorStop(1, '#314568');
    ctx.fillStyle = sky;
    ctx.fillRect(-padX, -160, totalW, ARENA.FLOOR_Y + 160);

    // Storm moon veiled behind clouds
    const moonX = 420;
    const moonY = 155;
    const halo = ctx.createRadialGradient(moonX, moonY, 18, moonX, moonY, 260);
    halo.addColorStop(0, 'rgba(191, 219, 254, 0.34)');
    halo.addColorStop(0.5, 'rgba(96, 165, 250, 0.11)');
    halo.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(moonX - 270, moonY - 270, 540, 540);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 44, 0, Math.PI * 2);
    ctx.fill();

    // Distant pine hills
    ctx.fillStyle = '#0F182B';
    ctx.beginPath();
    ctx.moveTo(-padX, ARENA.FLOOR_Y);
    ctx.lineTo(-padX, 390);
    ctx.lineTo(140, 340);
    ctx.lineTo(480, 388);
    ctx.lineTo(860, 325);
    ctx.lineTo(1260, 382);
    ctx.lineTo(1640, 336);
    ctx.lineTo(ARENA.WIDTH + padX, 395);
    ctx.lineTo(ARENA.WIDTH + padX, ARENA.FLOOR_Y);
    ctx.closePath();
    ctx.fill();

    // Iconic 3-Tiered Pagoda Silhouette in Center Background
    const pagX = ARENA.WIDTH * 0.5;
    const tiers = [
      { y: ARENA.FLOOR_Y - 120, w: 320, h: 120, roofW: 410 },
      { y: ARENA.FLOOR_Y - 220, w: 240, h: 100, roofW: 330 },
      { y: ARENA.FLOOR_Y - 305, w: 168, h: 85, roofW: 245 },
    ];
    for (const tier of tiers) {
      ctx.fillStyle = '#111827';
      ctx.fillRect(pagX - tier.w * 0.5, tier.y, tier.w, tier.h);
      // Warm backlit interior window slits
      ctx.fillStyle = 'rgba(245, 158, 11, 0.32)';
      const winCount = 3;
      const winSpan = tier.w * 0.64;
      for (let wi = 0; wi < winCount; wi++) {
        const wx = pagX - winSpan * 0.5 + (winSpan / (winCount - 1)) * wi - 10;
        ctx.fillRect(wx, tier.y + tier.h * 0.32, 20, tier.h * 0.42);
      }
      // Curved upturned pagoda eaves
      ctx.fillStyle = '#1E1B2E';
      ctx.beginPath();
      ctx.moveTo(pagX - tier.roofW * 0.5, tier.y + 8);
      ctx.quadraticCurveTo(pagX - tier.w * 0.45, tier.y + 18, pagX - tier.w * 0.38, tier.y - 18);
      ctx.lineTo(pagX + tier.w * 0.38, tier.y - 18);
      ctx.quadraticCurveTo(pagX + tier.w * 0.45, tier.y + 18, pagX + tier.roofW * 0.5, tier.y + 8);
      ctx.lineTo(pagX + tier.roofW * 0.44, tier.y + 22);
      ctx.lineTo(pagX - tier.roofW * 0.44, tier.y + 22);
      ctx.closePath();
      ctx.fill();
      // Crimson trim under roof
      ctx.fillStyle = 'rgba(185, 28, 28, 0.62)';
      ctx.fillRect(pagX - tier.w * 0.52, tier.y + 18, tier.w * 1.04, 4);
    }
    // Spire
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(pagX - 4, ARENA.FLOOR_Y - 375, 8, 70);

    // Warm Hanging Paper Lanterns along courtyard posts
    const lanternXs = [180, 560, 1240, 1620];
    for (const lx of lanternXs) {
      // Wooden torii-style post
      ctx.fillStyle = '#171C28';
      ctx.fillRect(lx - 6, ARENA.FLOOR_Y - 210, 12, 210);
      ctx.fillRect(lx - 26, ARENA.FLOOR_Y - 210, 52, 8);
      // Warm radial lantern glow
      const ly = ARENA.FLOOR_Y - 178;
      const lg = ctx.createRadialGradient(lx, ly, 4, lx, ly, 92);
      lg.addColorStop(0, 'rgba(251, 191, 36, 0.65)');
      lg.addColorStop(0.4, 'rgba(245, 158, 11, 0.22)');
      lg.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = lg;
      ctx.fillRect(lx - 96, ly - 96, 192, 192);
      // Lantern body
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 11, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 5, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wet Dark Slate Temple Floor with Lantern Reflections
    const floorGrad = ctx.createLinearGradient(0, ARENA.FLOOR_Y, 0, totalH);
    floorGrad.addColorStop(0, '#263449');
    floorGrad.addColorStop(0.18, '#162030');
    floorGrad.addColorStop(1, '#0B101A');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(-padX, ARENA.FLOOR_Y, totalW, totalH - ARENA.FLOOR_Y);

    // Subtle specular wet reflections under each lantern
    for (const lx of lanternXs) {
      const refl = ctx.createLinearGradient(lx, ARENA.FLOOR_Y, lx, ARENA.FLOOR_Y + 130);
      refl.addColorStop(0, 'rgba(251, 191, 36, 0.26)');
      refl.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = refl;
      ctx.fillRect(lx - 22, ARENA.FLOOR_Y + 3, 44, 126);
    }

    // Crisp wet horizon rim
    const rimGrad = ctx.createLinearGradient(-padX, 0, ARENA.WIDTH + padX, 0);
    rimGrad.addColorStop(0, 'rgba(148, 163, 184, 0.18)');
    rimGrad.addColorStop(0.5, 'rgba(226, 232, 240, 0.62)');
    rimGrad.addColorStop(1, 'rgba(148, 163, 184, 0.18)');
    ctx.fillStyle = rimGrad;
    ctx.fillRect(-padX, ARENA.FLOOR_Y, totalW, 3);

    // Stone slab perspective grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1.5;
    const center = ARENA.WIDTH * 0.5;
    for (let i = -18; i <= 18; i++) {
      ctx.beginPath();
      ctx.moveTo(center + i * 96, ARENA.FLOOR_Y + 2);
      ctx.lineTo(center + i * 172, totalH);
      ctx.stroke();
    }

    // Wall bounce markers
    ctx.fillStyle = 'rgba(245, 158, 11, 0.78)';
    ctx.fillRect(ARENA.LEFT_WALL - 3, ARENA.FLOOR_Y - 18, 6, 18);
    ctx.fillRect(ARENA.RIGHT_WALL - 3, ARENA.FLOOR_Y - 18, 6, 18);

    ctx.restore();
    return c;
  }

  private buildLavaBackground(): HTMLCanvasElement {
    const padX = this.bgPadX;
    const totalW = ARENA.WIDTH + padX * 2;
    const totalH = 920;
    const c = document.createElement('canvas');
    c.width = totalW;
    c.height = totalH;
    const ctx = c.getContext('2d')!;
    ctx.save();
    ctx.translate(padX, 0);

    // Smoky volcanic sky with warm orange horizon underglow (high contrast for dark stickmen)
    const sky = ctx.createLinearGradient(0, -160, 0, ARENA.FLOOR_Y);
    sky.addColorStop(0, '#1A0B0B');
    sky.addColorStop(0.45, '#3B1512');
    sky.addColorStop(0.82, '#7C2D12');
    sky.addColorStop(1, '#C2410C');
    ctx.fillStyle = sky;
    ctx.fillRect(-padX, -160, totalW, ARENA.FLOOR_Y + 160);

    // Volcanic calderas & jagged obsidian mountain spires
    ctx.fillStyle = '#240E0C';
    ctx.beginPath();
    ctx.moveTo(-padX, ARENA.FLOOR_Y);
    ctx.lineTo(-padX, 340);
    ctx.lineTo(-80, 230);
    ctx.lineTo(190, 370);
    ctx.lineTo(440, 215);
    ctx.lineTo(710, 360);
    ctx.lineTo(960, 260);
    ctx.lineTo(1230, 355);
    ctx.lineTo(1490, 205);
    ctx.lineTo(1760, 345);
    ctx.lineTo(ARENA.WIDTH + padX, 275);
    ctx.lineTo(ARENA.WIDTH + padX, ARENA.FLOOR_Y);
    ctx.closePath();
    ctx.fill();

    // Glowing magma waterfalls / lava veins in distant cliffs
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.52)';
    ctx.lineWidth = 4;
    const veins = [440, 960, 1490];
    for (const vx of veins) {
      ctx.beginPath();
      ctx.moveTo(vx, 255);
      ctx.quadraticCurveTo(vx + 18, 360, vx - 12, ARENA.FLOOR_Y);
      ctx.stroke();
    }

    // Obsidian Stone Bridge Floor over Molten Chasm
    const floorGrad = ctx.createLinearGradient(0, ARENA.FLOOR_Y, 0, totalH);
    floorGrad.addColorStop(0, '#3F2723');
    floorGrad.addColorStop(0.16, '#241513');
    floorGrad.addColorStop(0.62, '#160B0A');
    floorGrad.addColorStop(1, '#431407');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(-padX, ARENA.FLOOR_Y, totalW, totalH - ARENA.FLOOR_Y);

    // Glowing molten magma rim along bridge edge
    const rimGrad = ctx.createLinearGradient(-padX, 0, ARENA.WIDTH + padX, 0);
    rimGrad.addColorStop(0, 'rgba(251, 146, 60, 0.35)');
    rimGrad.addColorStop(0.5, 'rgba(254, 215, 170, 0.85)');
    rimGrad.addColorStop(1, 'rgba(251, 146, 60, 0.35)');
    ctx.fillStyle = rimGrad;
    ctx.fillRect(-padX, ARENA.FLOOR_Y, totalW, 3);

    // Glowing magma fissures across obsidian floor
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.32)';
    ctx.lineWidth = 2;
    const center = ARENA.WIDTH * 0.5;
    for (let i = -10; i <= 10; i++) {
      if (i % 2 !== 0) continue;
      const topX = center + i * 115;
      const botX = center + i * 190;
      ctx.beginPath();
      ctx.moveTo(topX, ARENA.FLOOR_Y + 4);
      ctx.lineTo((topX + botX) * 0.5 + 14, ARENA.FLOOR_Y + 90);
      ctx.lineTo(botX, totalH);
      ctx.stroke();
    }

    // Wall bounce markers
    ctx.fillStyle = 'rgba(249, 115, 22, 0.85)';
    ctx.fillRect(ARENA.LEFT_WALL - 3, ARENA.FLOOR_Y - 18, 6, 18);
    ctx.fillRect(ARENA.RIGHT_WALL - 3, ARENA.FLOOR_Y - 18, 6, 18);

    ctx.restore();
    return c;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    sim: DojoSimulation,
    viewW: number,
    viewH: number,
    dt: number
  ): void {
    const bg = this.ensureBackgroundCache(sim.stageId);

    for (const m of this.dustMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 0) m.x += ARENA.WIDTH;
      if (m.y < 60) m.y = ARENA.FLOOR_Y - 40;
      if (m.y > ARENA.FLOOR_Y - 12) m.y = 70;
    }

    const isImpactFrame = !sim.reduceFlashing && sim.impactFlashFrames > 0;
    const invertBw = sim.impactFlashInvert;
    const flashMode = sim.impactFlashMode;

    ctx.save();
    ctx.fillStyle = isImpactFrame
      ? flashMode === 'crimson_black'
        ? invertBw
          ? '#070204'
          : '#DC2626'
        : flashMode === 'emerald_black'
          ? invertBw
            ? '#040B07'
            : '#00FF66'
          : flashMode === 'freedom_invert'
            ? invertBw
              ? '#0A1128'
              : '#DC2626'
            : flashMode === 'apex_bw'
              ? invertBw
                ? '#050507'
                : '#FFFFFF'
              : flashMode === 'void_invert'
                ? invertBw
                  ? '#030206'
                  : '#F8FAFC'
                : invertBw
                  ? '#050507'
                  : '#F8FAFC'
      : '#182030';
    ctx.fillRect(0, 0, viewW, viewH);

    const baseScale = Math.max(viewW / 1280, viewH / 720);
    const mobileAdjust = viewW < 640 ? 0.72 : 1;
    const scale = baseScale * (sim.cameraZoom + sim.cameraZoomKick) * mobileAdjust;

    const screenCenterX = viewW * 0.5;
    const floorAnchorRatio = viewW < 640 ? 0.54 : 0.62;
    const screenCenterY = viewH * floorAnchorRatio;

    ctx.translate(
      screenCenterX + sim.shakeOffsetX,
      screenCenterY + sim.shakeOffsetY
    );
    if (Math.abs(sim.shakeRoll) > 0.0002) {
      ctx.rotate(sim.shakeRoll);
    }
    ctx.scale(scale, scale);
    ctx.translate(-sim.cameraX, -sim.cameraY);

    if (!isImpactFrame) {
      // 1. Cached Edge-to-Edge Dark Ink-Wash Dojo Background
      ctx.drawImage(bg, -this.bgPadX, 0);

      // 2. Fading Wall & Floor Crimson Blood Stains
      for (const st of sim.bloodStains) {
        if (!st.active) continue;
        this.drawBloodStain(ctx, st);
      }

      // 3. Persistent Stone Floor & Wall Fracture Cracks (until Refill)
      for (const crack of sim.stoneCracks) {
        if (!crack.active) continue;
        this.drawStoneCrack(ctx, crack, sim.worldTime);
      }

      // 4. Persistent Glowing Molten Ground & Air Slash Scars (until Refill)
      for (const scar of sim.moltenScars) {
        if (!scar.active) continue;
        this.drawMoltenScar(ctx, scar, sim.worldTime);
      }

      // 4a. Cooling Ground Impact Scorch Marks (Package 1+2)
      for (const gs of sim.groundScorches) {
        if (!gs.active) continue;
        this.drawGroundScorch(ctx, gs);
      }

      // 4a-2. Low Dark Ground Dust Plumes (Goi 1: 5-Layer Impact)
      for (const fd of sim.floorDustPuffs) {
        if (!fd.active) continue;
        this.drawFloorDustPuff(ctx, fd);
      }

      // 4b. Persistent Horse Mud/Splat Decals (capped <= 30 total persistent decals)
      for (const sd of sim.horseSplatDecals) {
        if (!sd.active) continue;
        this.drawHorseSplatDecal(ctx, sd);
      }

      // Dynamic per-stage atmospheric layer (Dojo dust / Pagoda storm rain + soft distant lightning / Lava rising embers)
      this.drawStageAtmosphere(ctx, sim, dt);

      // Subtle slow-motion cinematic edge tint, 4.5s 3-act Awakening backdrop & Ultimate darken
      if (sim.awakeningCutsceneTimer > 0 && sim.awakeningCutsceneFighterId) {
        this.drawCutsceneWorldBackdrop(ctx, sim);
      } else if (sim.ultDarkenAlpha > 0.01) {
        ctx.fillStyle = `rgba(6, 4, 10, ${sim.ultDarkenAlpha.toFixed(3)})`;
        ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = sim.ultDarkenAlpha * 0.62;
        ctx.strokeStyle = sim.ultOwnerColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sim.ultCenterX, sim.ultCenterY, 152, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (sim.koSlowMoTimer > 0) {
        ctx.fillStyle = 'rgba(18, 4, 10, 0.34)';
        ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);
      } else if (sim.slowMoTimer > 0) {
        ctx.fillStyle =
          sim.fighterId === 'azure'
            ? 'rgba(4, 14, 24, 0.22)'
            : sim.fighterId === 'void'
              ? 'rgba(18, 4, 22, 0.24)'
              : sim.fighterId === 'tdl'
                ? 'rgba(22, 2, 6, 0.26)'
                : sim.fighterId === 'admin'
                  ? 'rgba(2, 20, 10, 0.24)'
                  : sim.fighterId === 'strength'
                    ? 'rgba(20, 4, 8, 0.32)'
                    : 'rgba(18, 4, 10, 0.22)';
        ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);
      }

      // 4.5 Gravitational Dark Vortexes, Singularity Collapse, Void Rifts, Magma Pillars & Admin Spikes
      for (const v of sim.vortexes) {
        if (!v.active) continue;
        this.drawVortex(ctx, v, sim.worldTime);
      }

      for (const vr of sim.voidRifts) {
        if (!vr.active) continue;
        this.drawVoidRift(ctx, vr, sim.worldTime);
      }


      for (const gz of sim.adminGravityZones) {
        if (!gz.active) continue;
        this.drawAdminGravityZone(ctx, gz, sim.worldTime);
      }

      for (const sp of sim.adminSpikes) {
        if (!sp.active) continue;
        this.drawAdminSpike(ctx, sp, sim.worldTime);
      }

      for (const lt of sim.adminLaserTriangles) {
        if (!lt.active) continue;
        this.drawAdminLaserTriangle(ctx, lt, sim.worldTime);
      }

      // Phase 9: The American 3.5s Liberty Suplex Craters & Rising Red-White-Blue Energy Geysers
      for (const cr of sim.americanSuplexCraters) {
        if (!cr.active) continue;
        this.drawAmericanSuplexCrater(ctx, cr, sim.worldTime);
      }

      if (sim.player.adminSaveStateActive) {
        this.drawAdminSaveStateHologram(ctx, sim.player, sim.worldTime);
      }
      if (sim.dummy.adminSaveStateActive) {
        this.drawAdminSaveStateHologram(ctx, sim.dummy, sim.worldTime);
      }

      // 5. Tumbling Angular Rock Debris Chunks
      for (const r of sim.rockDebris) {
        if (!r.active) continue;
        this.drawRockDebris(ctx, r);
      }
    } else {
      // High-contrast Impact Frames: B&W, Asura Crimson/Black, Admin Emerald/Black, Freedom Patriotic, or Void Space-Tear
      const primaryInk =
        flashMode === 'crimson_black'
          ? invertBw
            ? '#FF2A4B'
            : '#050205'
          : flashMode === 'emerald_black'
            ? invertBw
              ? '#00FF66'
              : '#040B07'
            : flashMode === 'freedom_invert'
              ? invertBw
                ? '#F8FAFC'
                : '#0A1128'
              : invertBw
                ? '#FFFFFF'
                : '#050507';
      ctx.strokeStyle = primaryInk;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-400, ARENA.FLOOR_Y);
      ctx.lineTo(ARENA.WIDTH + 400, ARENA.FLOOR_Y);
      ctx.stroke();

      ctx.lineWidth = flashMode === 'crimson_black' || flashMode === 'emerald_black' ? 4.2 : 3;
      for (let i = 0; i < 28; i++) {
        const ang = (i / 28) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(sim.ultCenterX + Math.cos(ang) * 115, sim.ultCenterY + Math.sin(ang) * 115);
        ctx.lineTo(sim.ultCenterX + Math.cos(ang) * 760, sim.ultCenterY + Math.sin(ang) * 760);
        ctx.stroke();
      }

      // Void Eclipse inverted diagonal Space-Tear crack across the world
      if (flashMode === 'void_invert') {
        const cx = sim.ultCenterX;
        const cy = sim.ultCenterY;
        ctx.save();
        ctx.fillStyle = invertBw ? '#FFFFFF' : '#030206';
        ctx.beginPath();
        ctx.moveTo(cx - 720, cy - 390);
        ctx.lineTo(cx - 80, cy - 36);
        ctx.lineTo(cx + 12, cy - 18);
        ctx.lineTo(cx + 740, cy + 360);
        ctx.lineTo(cx + 700, cy + 410);
        ctx.lineTo(cx - 18, cy + 28);
        ctx.lineTo(cx - 120, cy + 8);
        ctx.lineTo(cx - 760, cy - 340);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = invertBw ? '#030206' : '#FFFFFF';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(cx - 720, cy - 365);
        ctx.lineTo(cx - 95, cy - 14);
        ctx.lineTo(cx + 15, cy + 8);
        ctx.lineTo(cx + 720, cy + 385);
        ctx.stroke();
        ctx.restore();
      } else if (flashMode === 'apex_bw') {
        // Stark anime B&W Impact Frame shards radiating from Apex Devastation strike point
        const cx = sim.ultCenterX;
        const cy = sim.ultCenterY;
        ctx.save();
        ctx.fillStyle = invertBw ? '#FFFFFF' : '#050507';
        for (let s = 0; s < 14; s++) {
          const ang = (s / 14) * Math.PI * 2 + (invertBw ? 0.14 : 0);
          const spread = 0.055 + (s % 3) * 0.025;
          const r0 = 75 + (s % 2) * 32;
          const r1 = 760;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
          ctx.lineTo(cx + Math.cos(ang - spread) * r1, cy + Math.sin(ang - spread) * r1);
          ctx.lineTo(cx + Math.cos(ang + spread) * r1, cy + Math.sin(ang + spread) * r1);
          ctx.closePath();
          ctx.fill();
        }
        ctx.strokeStyle = invertBw ? '#FFFFFF' : '#050507';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(cx, cy, 118, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6. Ground Shadows
    if (!isImpactFrame) {
      if (!(sim.player.fighterId === 'realman' && sim.player.realManSmokeVanished)) {
        this.drawGroundShadow(ctx, sim.player.x, sim.player.y);
      }
      if (!(sim.dummy.fighterId === 'realman' && sim.dummy.realManSmokeVanished)) {
        this.drawGroundShadow(ctx, sim.dummy.x, sim.dummy.y);
      }
    }

    // 7. Background Particles, Blood, Shockwaves, Kinetic Cones, Sparks, Afterimages & Smears (BEHIND fighters so silhouettes stay razor-clear!)
    if (!isImpactFrame) {
      const mistSprite = this.ensureMistSprite();
      for (const m of sim.bloodMist) {
        if (!m.active) continue;
        ctx.globalAlpha = (m.life / m.maxLife) * 0.4;
        const r = m.radius;
        ctx.drawImage(mistSprite, m.x - r, m.y - r, r * 2, r * 2);
      }

      ctx.lineCap = 'round';
      for (const b of sim.bloodDroplets) {
        if (!b.active) continue;
        ctx.globalAlpha = Math.min(1, (b.life / b.maxLife) * 2.2);
        ctx.strokeStyle = b.color;
        ctx.lineWidth = b.radius * 1.15;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02);
        ctx.stroke();

        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Goi 1: Dark Calligraphic Ink-Smoke Afterimage Wisps (rendered behind bright slashes/impacts)
      for (const sw of sim.inkSmokeWisps) {
        if (!sw.active) continue;
        this.drawInkSmokeWisp(ctx, sw);
      }

      // Additive organic shockwaves, kinetic air-shear crescents, tapered ink slashes & needle sparks
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (const w of sim.shockwaves) {
        if (!w.active) continue;
        this.drawOrganicShockwave(ctx, w);
      }

      for (const kc of sim.kineticCones) {
        if (!kc.active) continue;
        this.drawKineticCone(ctx, kc);
      }

      for (const arc of sim.slashArcs) {
        if (!arc.active) continue;
        this.drawSlashVfx(ctx, arc);
      }

      // Goi 1: Tapered Velocity-Aligned Diamond Needle Sparks (replaces plain line+dot geometry)
      for (const s of sim.sparks) {
        if (!s.active) continue;
        const st = s.life / s.maxLife;
        const speed = Math.hypot(s.vx, s.vy);
        const angle = speed > 1 ? Math.atan2(s.vy, s.vx) : 0;
        const tailLen = Math.max(5, Math.min(46, speed * 0.032 * s.streak));
        const halfW = Math.max(0.85, s.size * (0.48 + st * 0.42));

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(angle);
        ctx.globalAlpha = Math.min(1, st * 1.55);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.moveTo(halfW * 1.9, 0);
        ctx.lineTo(0, -halfW);
        ctx.lineTo(-tailLen, 0);
        ctx.lineTo(0, halfW);
        ctx.closePath();
        ctx.fill();

        if (st > 0.38) {
          ctx.globalAlpha = Math.min(0.98, (st - 0.35) * 1.65);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.moveTo(halfW * 1.4, 0);
          ctx.lineTo(0, -halfW * 0.45);
          ctx.lineTo(-tailLen * 0.55, 0);
          ctx.lineTo(0, halfW * 0.45);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.restore();

      // Goi 1: Razor-Sharp Asymmetric Hot-Core Impact Stars (never giant white discs!)
      for (const ic of sim.impactCores) {
        if (!ic.active) continue;
        this.drawImpactCore(ctx, ic);
      }

      const afterStride = this.qualityTier === 'LOW' ? 3 : this.qualityTier === 'MEDIUM' ? 2 : 1;
      for (let ai = 0; ai < sim.afterimages.length; ai += afterStride) {
        const img = sim.afterimages[ai];
        if (!img.active) continue;
        const alpha = (img.life / img.maxLife) * 0.46;
        ctx.save();
        ctx.globalAlpha = alpha;
        this.drawStickmanSkeleton(
          ctx,
          img.pose,
          img.tint,
          img.tint,
          img.tint,
          img.fighterId,
          false,
          0,
          sim.worldTime
        );
        ctx.restore();
      }

      for (const sm of sim.smears) {
        if (!sm.active) continue;
        this.drawSmearWedge(ctx, sm);
      }
    }

    // 7.5 Super Strength Body-Mapped X-Ray Background Inversion Scrim (dark charcoal/crimson behind stickmen)
    if (!isImpactFrame && sim.strengthXRay.active && sim.strengthXRay.kind !== 'heart_adrenaline') {
      const xr = sim.strengthXRay;
      const fadeIn = Math.min(1, xr.progress * 7.5);
      const fadeOut = Math.min(1, xr.life / 0.14);
      const scrimAlpha = Math.max(0, Math.min(fadeIn, fadeOut) * xr.intensity);
      if (scrimAlpha > 0.02) {
        ctx.save();
        ctx.fillStyle = `rgba(11, 5, 8, ${(0.86 * scrimAlpha).toFixed(3)})`;
        ctx.fillRect(-460, -260, ARENA.WIDTH + 920, 1240);
        ctx.fillStyle = `rgba(128, 14, 28, ${(0.18 * scrimAlpha).toFixed(3)})`;
        ctx.fillRect(-460, -260, ARENA.WIDTH + 920, 1240);
        // Subtle crisp crimson horizon reference line so grounded stance stays readable
        ctx.strokeStyle = `rgba(220, 38, 38, ${(0.34 * scrimAlpha).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-460, ARENA.FLOOR_Y);
        ctx.lineTo(ARENA.WIDTH + 460, ARENA.FLOOR_Y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Opponent Slot (Rendered ON TOP of background particles for razor-sharp silhouette clarity)
    const oppInCombatXRay =
      !isImpactFrame &&
      sim.strengthXRay.active &&
      sim.strengthXRay.kind !== 'heart_adrenaline' &&
      sim.strengthXRay.targetSlot === 'opponent';
    if (sim.dummy.isDummy && !sim.trainingDummyUseFighterVisuals) {
      const dummyColor = isImpactFrame
        ? invertBw
          ? '#FFFFFF'
          : '#050507'
        : oppInCombatXRay
          ? '#0E1522'
          : sim.dummy.hitFlashTimer > 0
            ? '#FFFFFF'
            : sim.dummy.hitFlashCrimsonTimer > 0
              ? '#FF2A4B'
              : sim.dummy.blockFlashTimer > 0
                ? '#FDE68A'
                : '#D6D1C7';
      const dummyOutline = isImpactFrame
        ? invertBw
          ? '#050507'
          : '#FFFFFF'
        : oppInCombatXRay
          ? '#38BDF8'
          : sim.dummy.hitFlashTimer > 0
            ? '#FF2A4B'
            : '#0B0C10';

      const dummyAsQuadruped = this.shouldRenderAsQuadruped(sim.dummy, sim);
      if (dummyAsQuadruped) {
        const qPose = this.getSmoothedQuadPose('opponent', sim.dummy, sim.worldTime, dt);
        this.drawQuadrupedHorse(
          ctx,
          sim.dummy,
          qPose,
          sim.worldTime,
          isImpactFrame,
          isImpactFrame ? dummyColor : '#0B0C10',
          isImpactFrame ? dummyOutline : '#E5C07B',
          '#D6D1C7'
        );
      } else {
        this.drawStickmanSkeleton(
          ctx,
          sim.dummyPose,
          dummyColor,
          dummyOutline,
          '#94a3b8',
          null,
          !isImpactFrame,
          0,
          sim.worldTime
        );
      }

      if (!isImpactFrame && (sim.dummyMode === 'auto-block' || sim.dummy.blockFlashTimer > 0)) {
        this.drawGuardArc(
          ctx,
          sim.dummy.x,
          sim.dummy.y,
          sim.dummy.facing,
          sim.dummy.blockFlashTimer > 0 ? 0.9 : 0.24,
          false
        );
      }

      if (!isImpactFrame && sim.dummy.corruptionStacks > 0) {
        this.drawCorruptionSparks(ctx, sim.dummyPose, sim.dummy.corruptionStacks, sim.worldTime);
      }

      if (!isImpactFrame && sim.dummy.slowTimer > 0) {
        this.drawSlowMist(ctx, sim.dummy.x, sim.dummy.y, sim.worldTime);
      }

      if (!isImpactFrame && sim.dummy.skillLockoutTimer > 0) {
        this.drawSkillLockoutChains(ctx, sim.dummy, sim.dummyPose, sim.worldTime);
      }

      if (!isImpactFrame && sim.dummy.gaggingStunTimer > 0) {
        this.drawGaggingStatusIcon(
          ctx,
          sim.dummy.x,
          dummyAsQuadruped ? sim.dummy.y - 82 : sim.dummyPose.head.y - 30,
          sim.worldTime
        );
      }
    } else {
      const botProfile = getFighterProfile(sim.dummy.fighterId);
      const botVisualAwakened = this.isFighterVisuallyTransformed(sim.dummy, sim);
      const botWingUnfurl = this.getVoidWingUnfurl(sim.dummy, sim);
      const botImpactBody =
        flashMode === 'crimson_black'
          ? invertBw
            ? '#FF2A4B'
            : '#070204'
          : flashMode === 'emerald_black'
            ? invertBw
              ? '#00FF66'
              : '#040B07'
            : invertBw
              ? '#FFFFFF'
              : '#050507';
      const botImpactRim =
        flashMode === 'crimson_black'
          ? invertBw
            ? '#070204'
            : '#FF2A4B'
          : flashMode === 'emerald_black'
            ? invertBw
              ? '#040B07'
              : '#00FF66'
            : invertBw
              ? '#050507'
              : '#FFFFFF';

      const botRealManHidden = (sim.dummy.fighterId === 'realman' && sim.dummy.realManSmokeVanished) || sim.dummy.crimsonUltS1Hidden;
      const botAsQuadruped = this.shouldRenderAsQuadruped(sim.dummy, sim);
      if (
        !isImpactFrame &&
        !botAsQuadruped &&
        sim.dummy.fighterId !== 'strength' &&
        sim.dummy.fighterId !== 'realman' &&
        sim.dummy.fighterId !== 'horse' &&
        sim.dummy.fighterId !== 'physicist' &&
        (sim.dummy.awakeningTimer > 0 || sim.dummy.action === 'awaken') &&
        !botRealManHidden
      ) {
        this.drawAwakeningAura(ctx, sim.dummy.x, sim.dummy.y, botProfile.awakening.auraColor, sim.worldTime);
      } else if (!isImpactFrame && !botAsQuadruped && sim.dummy.fighterId === 'strength' && botVisualAwakened) {
        this.drawStrengthGroundRing(ctx, sim.dummy.x, sim.dummy.y, sim.worldTime);
      } else if (!isImpactFrame && !botAsQuadruped && sim.dummy.fighterId === 'realman' && botVisualAwakened && !botRealManHidden) {
        this.drawRealManGroundRing(ctx, sim.dummy.x, sim.dummy.y, sim.worldTime);
      } else if (!isImpactFrame && !botAsQuadruped && sim.dummy.fighterId === 'horse' && botVisualAwakened) {
        this.drawHorseGroundRing(ctx, sim.dummy.x, sim.dummy.y, sim.worldTime);
      } else if (!isImpactFrame && !botAsQuadruped && sim.dummy.fighterId === 'physicist' && botVisualAwakened) {
        drawPhysicistAwakenedAura(ctx, sim.dummy, sim.worldTime);
      }

      if (!botAsQuadruped && botWingUnfurl > 0.02) {
        this.drawVoidShadowWings(ctx, sim.dummyPose, sim.dummy.facing, botWingUnfurl, sim.worldTime, isImpactFrame, botImpactBody);
      }

      if (!botAsQuadruped && sim.dummy.fighterId === 'crimson') {
        this.drawScarf(
          ctx,
          sim.dummy.scarf,
          isImpactFrame ? botImpactBody : botProfile.theme.scarfMain,
          isImpactFrame ? botImpactBody : botProfile.theme.scarfHighlight,
          !isImpactFrame && botVisualAwakened,
          sim.worldTime
        );
      } else if (!botAsQuadruped && sim.dummy.fighterId === 'void') {
        this.drawVoidTatteredCloak(
          ctx,
          sim.dummy.scarf,
          !isImpactFrame && botVisualAwakened,
          sim.worldTime,
          isImpactFrame ? botImpactBody : undefined
        );
      } else if (!botAsQuadruped && sim.dummy.fighterId === 'admin') {
        this.drawAdminBinaryScarf(
          ctx,
          sim.dummy.scarf,
          !isImpactFrame && botVisualAwakened,
          sim.worldTime,
          isImpactFrame ? botImpactBody : undefined
        );
      } else if (!botAsQuadruped && sim.dummy.fighterId === 'american') {
        this.drawAmericanTricolorScarf(
          ctx,
          sim.dummy.scarf,
          !isImpactFrame && botVisualAwakened,
          sim.worldTime,
          isImpactFrame ? botImpactBody : undefined
        );
      } else if (!botAsQuadruped && sim.dummy.fighterId === 'strength') {
        this.drawScarf(
          ctx,
          sim.dummy.scarf,
          isImpactFrame ? botImpactBody : '#F8FAFC',
          isImpactFrame ? botImpactBody : '#CBD5E1',
          !isImpactFrame && botVisualAwakened,
          sim.worldTime
        );
      }

      const botBaseBody =
        sim.dummy.fighterId === 'tdl'
          ? '#FF001A'
          : sim.dummy.fighterId === 'azure'
            ? '#1D4ED8'
            : sim.dummy.fighterId === 'void'
              ? '#0C0A14'
              : sim.dummy.fighterId === 'admin'
                ? botVisualAwakened
                  ? '#F8FAFC'
                  : '#070A09'
                : sim.dummy.fighterId === 'american'
                  ? '#0A0D14'
                  : sim.dummy.fighterId === 'strength' ||
                      sim.dummy.fighterId === 'realman' ||
                      sim.dummy.fighterId === 'horse'
                    ? '#08080A'
                    : '#111318';
      const botStroke = isImpactFrame
        ? botImpactBody
        : oppInCombatXRay
          ? '#0E1522'
          : sim.dummy.hitFlashTimer > 0
            ? '#FFFFFF'
            : sim.dummy.hitFlashCrimsonTimer > 0
              ? '#FF2A4B'
              : botBaseBody;
      const botRim = isImpactFrame ? botImpactRim : oppInCombatXRay ? '#38BDF8' : botBaseBody;
      const botBlade = isImpactFrame ? botImpactBody : '#F8FAFC';

      const botAct = sim.dummy.action;
      const botAura =
        sim.dummy.awakeningTimer > 0 || botAct === 'awaken' || botAct === 'ultimate'
          ? 1
          : botAct === 'skill1' ||
              botAct === 'skill2' ||
              botAct === 'attack1' ||
              botAct === 'attack2' ||
              botAct === 'attack3' ||
              botAct === 'attack4'
            ? 0.82
            : 0.42;

      const botVoidTelegraphing =
        !isImpactFrame &&
        !botAsQuadruped &&
        sim.dummy.fighterId === 'void' &&
        sim.dummy.action === 'skill1' &&
        !sim.dummy.hitApplied &&
        sim.dummy.awakeningTimer <= 0;

      if (botVoidTelegraphing) {
        this.drawVoidShadowStepTelegraph(ctx, sim.dummy, sim.worldTime);
      }

      if (botAsQuadruped) {
        const qPose = this.getSmoothedQuadPose('opponent', sim.dummy, sim.worldTime, dt);
        const devolvedAccent =
          sim.dummy.horseDevolutionTimer > 0
            ? botProfile.theme.scarfMain || botProfile.theme.primary
            : undefined;
        this.drawQuadrupedHorse(
          ctx,
          sim.dummy,
          qPose,
          sim.worldTime,
          isImpactFrame,
          isImpactFrame ? botImpactBody : '#09090D',
          isImpactFrame ? botImpactRim : devolvedAccent || '#F59E0B',
          devolvedAccent
        );
      } else if (sim.dummy.fighterId === 'scp097') {
        this.drawLiveScp097(ctx, 'opponent', sim.dummy, sim.worldTime, ARENA.FLOOR_Y, isImpactFrame);
      } else if (!botRealManHidden) {
        if (botVoidTelegraphing) {
          ctx.save();
          ctx.globalAlpha = 0.26;
        }
        this.drawStickmanSkeleton(
          ctx,
          sim.dummyPose,
          botStroke,
          botRim,
          botBlade,
          sim.dummy.fighterId,
          !isImpactFrame,
          botAura,
          sim.worldTime,
          botVisualAwakened,
          sim.dummy.adminTerminalLog,
          sim.dummy.facing,
          sim.dummy.adminTerminalFlash,
          sim.dummy.adminBlocks,
          sim.dummy
        );
        if (botVoidTelegraphing) {
          ctx.restore();
        }

        if (sim.dummy.fighterId === 'horse') {
          this.drawBipedalHorseExtras(
            ctx,
            sim.dummy,
            sim.dummyPose,
            sim.worldTime,
            isImpactFrame,
            botImpactBody,
            botVisualAwakened
          );
        }

        if (botVisualAwakened) {
          this.drawTransformedExtras(ctx, sim.dummy, sim.dummyPose, sim.worldTime, isImpactFrame, botImpactBody);
        }
      }

      if (!isImpactFrame && !botAsQuadruped && sim.dummy.fighterId === 'admin') {
        if (sim.dummy.adminFirewallTimer > 0) {
          this.drawAdminFirewallShield(ctx, sim.dummy, sim.worldTime);
        }
        if (sim.dummy.action === 'skill2' && sim.dummy.adminActiveSkill === 'task_terminate') {
          this.drawAdminTaskHammer(ctx, sim.dummy, sim.dummyPose, sim.worldTime);
        }
      }

      if (
        !isImpactFrame &&
        (sim.dummy.action === 'block' ||
          (sim.dummy.isDummy && sim.dummyMode === 'auto-block') ||
          sim.dummy.blockFlashTimer > 0 ||
          sim.dummy.parryFlashTimer > 0)
      ) {
        const isParry = sim.dummy.parryFlashTimer > 0;
        const shieldAlpha = isParry
          ? 0.96
          : sim.dummy.blockFlashTimer > 0
            ? 0.9
            : sim.dummy.action === 'block'
              ? 0.48
              : 0.28;
        this.drawGuardArc(ctx, sim.dummy.x, sim.dummy.y, sim.dummy.facing, shieldAlpha, isParry);
      }

      if (!isImpactFrame && (sim.dummy.staggerTimer > 0 || sim.dummy.guardBrokenTimer > 0)) {
        this.drawStaggerSparks(
          ctx,
          botAsQuadruped ? sim.dummy.x : sim.dummyPose.head.x,
          botAsQuadruped ? sim.dummy.y - 76 : sim.dummyPose.head.y - 18,
          sim.worldTime
        );
      }

      if (!isImpactFrame && sim.dummy.corruptionStacks > 0) {
        this.drawCorruptionSparks(ctx, sim.dummyPose, sim.dummy.corruptionStacks, sim.worldTime);
      }

      if (!isImpactFrame && sim.dummy.slowTimer > 0) {
        this.drawSlowMist(ctx, sim.dummy.x, sim.dummy.y, sim.worldTime);
      }

      if (!isImpactFrame && sim.dummy.skillLockoutTimer > 0) {
        this.drawSkillLockoutChains(ctx, sim.dummy, sim.dummyPose, sim.worldTime);
      }

      if (!isImpactFrame && sim.dummy.gaggingStunTimer > 0) {
        this.drawGaggingStatusIcon(
          ctx,
          sim.dummy.x,
          botAsQuadruped ? sim.dummy.y - 82 : sim.dummyPose.head.y - 30,
          sim.worldTime
        );
      }
    }

    // 9. Active Player Flowing Verlet Scarf + Articulated Rig + Signature Weapon/Transformed Form + Guard Arc
    const fighterProfile = getFighterProfile(sim.fighterId);
    const playerVisualAwakened = this.isFighterVisuallyTransformed(sim.player, sim);
    const playerWingUnfurl = this.getVoidWingUnfurl(sim.player, sim);
    const playerImpactBody =
      flashMode === 'crimson_black'
        ? invertBw
          ? '#FF2A4B'
          : '#070204'
        : flashMode === 'emerald_black'
          ? invertBw
            ? '#00FF66'
            : '#040B07'
          : invertBw
            ? '#FFFFFF'
            : '#050507';
    const playerImpactRim =
      flashMode === 'crimson_black'
        ? invertBw
          ? '#070204'
          : '#FF2A4B'
        : flashMode === 'emerald_black'
          ? invertBw
            ? '#040B07'
            : '#00FF66'
          : invertBw
            ? '#050507'
            : '#FFFFFF';

    const playerRealManHidden = (sim.fighterId === 'realman' && sim.player.realManSmokeVanished) || sim.player.crimsonUltS1Hidden;
    const playerAsQuadruped = this.shouldRenderAsQuadruped(sim.player, sim);
    if (
      !isImpactFrame &&
      !playerAsQuadruped &&
      sim.fighterId !== 'strength' &&
      sim.fighterId !== 'realman' &&
      sim.fighterId !== 'horse' &&
      sim.fighterId !== 'physicist' &&
      (sim.player.awakeningTimer > 0 || sim.player.action === 'awaken') &&
      !playerRealManHidden
    ) {
      this.drawAwakeningAura(ctx, sim.player.x, sim.player.y, fighterProfile.awakening.auraColor, sim.worldTime);
    } else if (!isImpactFrame && !playerAsQuadruped && sim.fighterId === 'strength' && playerVisualAwakened) {
      this.drawStrengthGroundRing(ctx, sim.player.x, sim.player.y, sim.worldTime);
    } else if (!isImpactFrame && !playerAsQuadruped && sim.fighterId === 'realman' && playerVisualAwakened && !playerRealManHidden) {
      this.drawRealManGroundRing(ctx, sim.player.x, sim.player.y, sim.worldTime);
    } else if (!isImpactFrame && !playerAsQuadruped && sim.fighterId === 'horse' && playerVisualAwakened) {
      this.drawHorseGroundRing(ctx, sim.player.x, sim.player.y, sim.worldTime);
    } else if (!isImpactFrame && !playerAsQuadruped && sim.fighterId === 'physicist' && playerVisualAwakened) {
      drawPhysicistAwakenedAura(ctx, sim.player, sim.worldTime);
    }

    if (!playerAsQuadruped && playerWingUnfurl > 0.02) {
      this.drawVoidShadowWings(ctx, sim.playerPose, sim.player.facing, playerWingUnfurl, sim.worldTime, isImpactFrame, playerImpactBody);
    }

    if (!playerAsQuadruped && sim.fighterId === 'crimson') {
      this.drawScarf(
        ctx,
        sim.player.scarf,
        isImpactFrame ? playerImpactBody : fighterProfile.theme.scarfMain,
        isImpactFrame ? playerImpactBody : fighterProfile.theme.scarfHighlight,
        !isImpactFrame && playerVisualAwakened,
        sim.worldTime
      );
    } else if (!playerAsQuadruped && sim.fighterId === 'void') {
      this.drawVoidTatteredCloak(
        ctx,
        sim.player.scarf,
        !isImpactFrame && playerVisualAwakened,
        sim.worldTime,
        isImpactFrame ? playerImpactBody : undefined
      );
    } else if (!playerAsQuadruped && sim.fighterId === 'admin') {
      this.drawAdminBinaryScarf(
        ctx,
        sim.player.scarf,
        !isImpactFrame && playerVisualAwakened,
        sim.worldTime,
        isImpactFrame ? playerImpactBody : undefined
      );
    } else if (!playerAsQuadruped && sim.fighterId === 'american') {
      this.drawAmericanTricolorScarf(
        ctx,
        sim.player.scarf,
        !isImpactFrame && playerVisualAwakened,
        sim.worldTime,
        isImpactFrame ? playerImpactBody : undefined
      );
    } else if (!playerAsQuadruped && sim.fighterId === 'strength') {
      this.drawScarf(
        ctx,
        sim.player.scarf,
        isImpactFrame ? playerImpactBody : '#F8FAFC',
        isImpactFrame ? playerImpactBody : '#CBD5E1',
        !isImpactFrame && playerVisualAwakened,
        sim.worldTime
      );
    }

    const playerBaseBody =
      sim.fighterId === 'tdl'
        ? '#FF001A'
        : sim.fighterId === 'azure'
          ? '#1D4ED8'
          : sim.fighterId === 'void'
            ? '#0C0A14'
            : sim.fighterId === 'admin'
              ? playerVisualAwakened
                ? '#F8FAFC'
                : '#070A09'
              : sim.fighterId === 'american'
                ? '#0A0D14'
                : sim.fighterId === 'strength' ||
                    sim.fighterId === 'realman' ||
                    sim.fighterId === 'horse'
                  ? '#08080A'
                  : '#111318';
    const playerInCombatXRay =
      !isImpactFrame &&
      sim.strengthXRay.active &&
      sim.strengthXRay.kind !== 'heart_adrenaline' &&
      sim.strengthXRay.targetSlot === 'player';
    const playerStroke = isImpactFrame
      ? playerImpactBody
      : playerInCombatXRay
        ? '#0E1522'
        : sim.player.hitFlashTimer > 0
          ? '#FFFFFF'
          : sim.player.hitFlashCrimsonTimer > 0
            ? '#FF2A4B'
            : playerBaseBody;
    const playerRim = isImpactFrame ? playerImpactRim : playerInCombatXRay ? '#38BDF8' : playerBaseBody;
    const bladeColor = isImpactFrame ? playerImpactBody : '#F8FAFC';

    const playerAction = sim.player.action;
    const combatAura =
      sim.player.awakeningTimer > 0 || playerAction === 'awaken' || playerAction === 'ultimate'
        ? 1
        : playerAction === 'skill1' ||
            playerAction === 'skill2' ||
            playerAction === 'attack1' ||
            playerAction === 'attack2' ||
            playerAction === 'attack3' ||
            playerAction === 'attack4'
          ? 0.82
          : 0.42;

    const playerVoidTelegraphing =
      !isImpactFrame &&
      !playerAsQuadruped &&
      sim.fighterId === 'void' &&
      sim.player.action === 'skill1' &&
      !sim.player.hitApplied &&
      sim.player.awakeningTimer <= 0;

    if (playerVoidTelegraphing) {
      this.drawVoidShadowStepTelegraph(ctx, sim.player, sim.worldTime);
    }

    if (playerAsQuadruped) {
      const qPose = this.getSmoothedQuadPose('player', sim.player, sim.worldTime, dt);
      const devolvedAccent =
        sim.player.horseDevolutionTimer > 0
          ? fighterProfile.theme.scarfMain || fighterProfile.theme.primary
          : undefined;
      this.drawQuadrupedHorse(
        ctx,
        sim.player,
        qPose,
        sim.worldTime,
        isImpactFrame,
        isImpactFrame ? playerImpactBody : '#09090D',
        isImpactFrame ? playerImpactRim : devolvedAccent || '#F59E0B',
        devolvedAccent
      );
    } else if (sim.fighterId === 'scp097') {
      this.drawLiveScp097(ctx, 'player', sim.player, sim.worldTime, ARENA.FLOOR_Y, isImpactFrame);
    } else if (!playerRealManHidden) {
      if (playerVoidTelegraphing) {
        ctx.save();
        ctx.globalAlpha = 0.26;
      }
      this.drawStickmanSkeleton(
        ctx,
        sim.playerPose,
        playerStroke,
        playerRim,
        bladeColor,
        sim.fighterId,
        !isImpactFrame,
        combatAura,
        sim.worldTime,
        playerVisualAwakened,
        sim.player.adminTerminalLog,
        sim.player.facing,
        sim.player.adminTerminalFlash,
        sim.player.adminBlocks,
        sim.player
      );
      if (playerVoidTelegraphing) {
        ctx.restore();
      }

      if (sim.fighterId === 'horse') {
        this.drawBipedalHorseExtras(
          ctx,
          sim.player,
          sim.playerPose,
          sim.worldTime,
          isImpactFrame,
          playerImpactBody,
          playerVisualAwakened
        );
      }

      if (playerVisualAwakened) {
        this.drawTransformedExtras(ctx, sim.player, sim.playerPose, sim.worldTime, isImpactFrame, playerImpactBody);
      }
    }

    if (!isImpactFrame && !playerAsQuadruped && sim.fighterId === 'admin') {
      if (sim.player.adminFirewallTimer > 0) {
        this.drawAdminFirewallShield(ctx, sim.player, sim.worldTime);
      }
      if (sim.player.action === 'skill2' && sim.player.adminActiveSkill === 'task_terminate') {
        this.drawAdminTaskHammer(ctx, sim.player, sim.playerPose, sim.worldTime);
      }
    }

    if (
      !isImpactFrame &&
      (sim.player.action === 'block' ||
        sim.player.blockFlashTimer > 0 ||
        sim.player.parryFlashTimer > 0)
    ) {
      const isParry = sim.player.parryFlashTimer > 0;
      const shieldAlpha = isParry ? 0.98 : sim.player.blockFlashTimer > 0 ? 0.92 : 0.54;
      this.drawGuardArc(ctx, sim.player.x, sim.player.y, sim.player.facing, shieldAlpha, isParry);
    }

    if (!isImpactFrame && (sim.player.staggerTimer > 0 || sim.player.guardBrokenTimer > 0)) {
      this.drawStaggerSparks(
        ctx,
        playerAsQuadruped ? sim.player.x : sim.playerPose.head.x,
        playerAsQuadruped ? sim.player.y - 76 : sim.playerPose.head.y - 18,
        sim.worldTime
      );
    }

    if (!isImpactFrame && sim.player.corruptionStacks > 0) {
      this.drawCorruptionSparks(ctx, sim.playerPose, sim.player.corruptionStacks, sim.worldTime);
    }

    if (!isImpactFrame && sim.player.slowTimer > 0) {
      this.drawSlowMist(ctx, sim.player.x, sim.player.y, sim.worldTime);
    }

    if (!isImpactFrame && sim.player.skillLockoutTimer > 0) {
      this.drawSkillLockoutChains(ctx, sim.player, sim.playerPose, sim.worldTime);
    }

    // Crimson Rework Package C (v2.3.1 Cinema Rebuild): World-Space Cinema VFX + 4 REAL Crimson Clones!
    this.drawCrimsonUltS1WorldVfx(ctx, sim.player, sim.worldTime);
    this.drawCrimsonUltS1WorldVfx(ctx, sim.dummy, sim.worldTime);
    this.drawCrimsonUltS1Clones(ctx, sim.player, sim.worldTime);
    this.drawCrimsonUltS1Clones(ctx, sim.dummy, sim.worldTime);
    this.drawCrimsonWallExecVfx(ctx, sim);
    this.drawAzureReworkVfx(ctx, sim);

    if (!isImpactFrame && sim.player.gaggingStunTimer > 0) {
      this.drawGaggingStatusIcon(
        ctx,
        sim.player.x,
        playerAsQuadruped ? sim.player.y - 82 : sim.playerPose.head.y - 30,
        sim.worldTime
      );
    }

    // 10. Foreground Virabot Spiders, Admin Terminal Tags, Projectiles, Falling Spirit Blades, Beams & Crackle Bolts
    if (!isImpactFrame) {
      for (const vb of sim.virabots) {
        if (!vb.active) continue;
        this.drawVirabotSpider(ctx, vb, sim.worldTime);
      }

      for (const ct of sim.adminCursorTethers) {
        if (!ct.active) continue;
        this.drawAdminCursorTether(ctx, ct, sim.worldTime);
      }

      for (const pc of sim.adminPopupCrushes) {
        if (!pc.active) continue;
        this.drawAdminPopupCrush(ctx, pc, sim.worldTime);
      }

      for (const tp of sim.adminTerminalPortals) {
        if (!tp.active) continue;
        this.drawAdminTerminalPortal(ctx, tp, sim.worldTime);
      }

      if (sim.adminKernelPanic.active && sim.adminKernelPanic.beamFired && sim.adminKernelPanic.beamLife > 0) {
        this.drawAdminKernelPanicBeam(ctx, sim.adminKernelPanic, sim.worldTime);
      }

      for (const tag of sim.adminTags) {
        if (!tag.active) continue;
        this.drawAdminTag(ctx, tag, sim.worldTime);
      }

      // Phase 9: The American Foreground VFX (Bouncing Brass Casings, Star-Spangled Shield, Eagle Airstrike Jets & Plumes, Nuclear Freedom Missile & Mushroom Cloud)
      for (const cs of sim.americanCasings) {
        if (!cs.active) continue;
        this.drawAmericanCasing(ctx, cs);
      }
      for (const sh of sim.americanShields) {
        if (!sh.active) continue;
        this.drawAmericanShield(ctx, sh, sim.worldTime);
      }
      for (const jt of sim.americanJets) {
        if (!jt.active || jt.delay > 0) continue;
        this.drawAmericanJet(ctx, jt, sim.worldTime);
      }
      for (const bp of sim.americanBombPlumes) {
        if (!bp.active) continue;
        this.drawAmericanBombPlume(ctx, bp, sim.worldTime);
      }
      for (const nk of sim.americanNukes) {
        if (!nk.active) continue;
        this.drawAmericanNuke(ctx, nk, sim.worldTime);
      }

      // Fighter #9: Horse Foreground VFX (Toxic Gas Clouds / Nuclear Column, Brown Mud Projectiles, Whip Cracks, Sonic Neigh Waves)
      for (const gc of sim.horseGasClouds) {
        if (!gc.active) continue;
        this.drawHorseGasCloud(ctx, gc, sim.worldTime);
      }
      for (const mp of sim.horseMudProjectiles) {
        if (!mp.active) continue;
        this.drawHorseMudProjectile(ctx, mp);
      }
      for (const wa of sim.horseWhipArcs) {
        if (!wa.active) continue;
        this.drawHorseWhipArc(ctx, wa);
      }
      for (const nw of sim.horseNeighWaves) {
        if (!nw.active) continue;
        this.drawHorseNeighWave(ctx, nw);
      }
      if (sim.physicistScene.activeSkill !== 'none' || sim.physicistScene.formulas.length > 0) {
        drawPhysicistSceneVfx(ctx, sim.physicistScene, sim.worldTime, isImpactFrame);
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (const proj of sim.projectiles) {
        if (!proj.active) continue;
        this.drawProjectile(ctx, proj, sim.worldTime);
      }

      for (const fb of sim.fallingBlades) {
        if (!fb.active) continue;
        this.drawFallingBlade(ctx, fb);
      }

      for (const beam of sim.beams) {
        if (!beam.active) continue;
        this.drawEnergyBeam(ctx, beam, sim.worldTime);
      }

      for (const cb of sim.crackleBolts) {
        if (!cb.active) continue;
        this.drawCrackleBolt(ctx, cb);
      }

      ctx.restore();

      // Phase 10: Super Strength Razor-Thin Spatial Air-Tear Cracks & Knuckle Pressure Rings (Apex Devastation Act II)
      if (
        sim.strengthDevastation.active &&
        sim.strengthDevastation.timer >= COMBAT_TUNING.STRENGTH_APEX_ACT1_END &&
        sim.strengthDevastation.timer < COMBAT_TUNING.STRENGTH_APEX_ACT2_END
      ) {
        const atkPose = sim.strengthDevastation.attackerSlot === 'player' ? sim.playerPose : sim.dummyPose;
        const act2T =
          (sim.strengthDevastation.timer - COMBAT_TUNING.STRENGTH_APEX_ACT1_END) /
          (COMBAT_TUNING.STRENGTH_APEX_ACT2_END - COMBAT_TUNING.STRENGTH_APEX_ACT1_END);
        this.drawStrengthKnucklePressureRings(ctx, atkPose.handR.x, atkPose.handR.y, act2T, sim.worldTime);
      }
      for (const at of sim.strengthAirTears) {
        if (!at.active) continue;
        this.drawStrengthAirTear(ctx, at);
      }

      // Phase 11: Real Man World Props (Blue Plastic Street Stool, Milk Tea, Flipped Dining Table & Porcelain Bowls)
      this.drawRealManPropsWorld(ctx, sim);

      // Phase 10: Super Strength & Real Man True 1:1 Body-Mapped Skeletal X-Ray Shader (aligned inside live stickman bones)
      if (sim.strengthXRay.active) {
        const xrTargetPose = sim.strengthXRay.targetSlot === 'player' ? sim.playerPose : sim.dummyPose;
        this.drawStrengthXRayWorld(ctx, sim.strengthXRay, xrTargetPose, sim.worldTime);
      }

      // 11. Stylized Angled Floating Damage Numbers
      for (const fn of sim.floatingNumbers) {
        if (!fn.active) continue;
        const t = fn.life / fn.maxLife;
        const pop = t > 0.8 ? 1 + (t - 0.8) * 1.8 : 1;
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 2.2);
        ctx.translate(fn.x, fn.y);
        ctx.rotate(fn.tilt);
        ctx.scale(pop, pop);
        ctx.font = `italic 800 ${Math.round(28 * fn.scale)}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = fn.isCrit ? 6 : 4.5;
        ctx.strokeStyle = 'rgba(7, 8, 12, 0.96)';
        ctx.strokeText(fn.text, 0, 0);
        ctx.fillStyle = fn.color;
        ctx.fillText(fn.text, 0, 0);
        if (fn.isCrit) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.fillText(fn.text, -1, -1.5);
        }
        ctx.restore();
      }
      // 11.5 Training Mode Developer Tool: Semi-Transparent Green Hurtboxes & Red Active Attack Hitboxes
      if (sim.gameMode === 'training' && sim.trainingShowHitboxes && sim.debugHitboxes.length > 0) {
        this.drawDebugHitboxes(ctx, sim);
      }
    }

    ctx.restore();

    // 11.9 Lightweight HUD-Isolated Post-FX Pass (Vignette + Event-Driven Chromatic Edge Kick)
    if (!isImpactFrame) {
      this.drawCinematicPostProcess(ctx, viewW, viewH, sim);
    }

    // 12. Unskippable Cinematic Awakening Letterbox & Title Overlay (Zero ctx.filter / shadowBlur)
    if (sim.awakeningCutsceneTimer > 0 && sim.awakeningCutsceneFighterId && !isImpactFrame) {
      this.drawAwakeningCutscene(ctx, viewW, viewH, sim);
    }

    // 12.1 Super Strength > APEX DEVASTATION & Real Man "Z" Social Media Feed + Camera Flash Overlays
    if (sim.strengthDevastation.active && !isImpactFrame) {
      this.drawStrengthDevastationLetterbox(ctx, viewW, viewH, sim);
    }
    if (sim.crimsonUltS1ActiveSlot && !isImpactFrame) {
      this.drawCrimsonUltS1Letterbox(ctx, viewW, viewH, sim);
    }
    if (
      sim.crimsonWallExec.active &&
      sim.crimsonWallExec.phase !== 'none' &&
      sim.crimsonWallExec.phase !== 'windup' &&
      sim.crimsonWallExec.phase !== 'throw' &&
      !isImpactFrame
    ) {
      this.drawCrimsonWallExecLetterbox(ctx, viewW, viewH, sim);
    }
    if (
      sim.azureUltS2.active &&
      sim.azureUltS2.phase !== 'none' &&
      sim.azureUltS2.phase !== 'windup' &&
      !isImpactFrame
    ) {
      const barH = Math.round(viewH * 0.085);
      ctx.save();
      ctx.fillStyle = 'rgba(4, 10, 18, 0.92)';
      ctx.fillRect(0, 0, viewW, barH);
      ctx.fillRect(0, viewH - barH, viewW, barH);
      ctx.restore();
    }
    if (sim.realManZFeed.active && !isImpactFrame) {
      this.drawRealManZFeedOverlay(ctx, viewW, viewH, sim);
    }
    if (sim.realManCameraFlash.active) {
      this.drawRealManCameraFlashOverlay(ctx, viewW, viewH, sim.realManCameraFlash);
    }

    // 12.2 The Admin 2.4s Close-Up > SYSTEM_LOCKOUT Terminal Overlay
    if (sim.lockoutGrab.active && !isImpactFrame) {
      this.drawSystemLockoutOverlay(ctx, viewW, viewH, sim);
    }

    // 12.3 The Admin > kernel_panic 0.35s Stylized Green-and-Black System Error Screen Overlay
    if (sim.adminKernelPanic.active && sim.adminKernelPanic.errorFlashTimer > 0 && !isImpactFrame) {
      this.drawKernelPanicErrorScreen(ctx, viewW, viewH, sim.adminKernelPanic, sim.worldTime);
    }

    // 12.5 TDL Act III Camera-Lens Crack Overlay (Full intensity in Act III, fades smoothly over first 2.0s of combat)
    if (sim.viewportCrackTimer > 0 && !isImpactFrame) {
      const crackAlpha = Math.min(
        1,
        sim.viewportCrackTimer / Math.max(0.01, sim.viewportCrackMaxDuration)
      );
      this.drawViewportCrack(ctx, viewW, viewH, crackAlpha, sim.worldTime);
    }

    // 13. Dramatic Screen-Space K.O. Slash Banner during lethal slow-motion
    if (sim.koSlowMoTimer > 0 && !isImpactFrame) {
      this.drawKoBanner(ctx, viewW, viewH, sim.koSlowMoTimer);
    }
  }

  private drawAwakeningAura(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
    worldTime: number
  ): void {
    const pulse = 0.9 + Math.sin(worldTime * 15) * 0.1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(x, y - 50);

    // 1. Grounded dual-layer floor caustic/energy ring
    ctx.globalAlpha = 0.58;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 47, 38 * pulse, 9.5 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(0, 47, 25 * pulse, 6 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 2. Soft core body glow
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 6, 32 * pulse, 60 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. 5 buoyancy-driven rising tapered energy/flame ribbons
    for (let i = 0; i < 5; i++) {
      const phase = (worldTime * 2.1 + i * 0.2) % 1;
      const rise = -Math.log(1 + phase * 3.8) * 62;
      const baseX = (i - 2) * 12 + Math.sin(worldTime * 11 + i * 1.9) * 5;
      const tipX = baseX * 0.55 + Math.sin(worldTime * 14 + i * 2.4) * 7;
      const w = (1 - phase) * 8.5 + 1.5;
      const h = 24 + (1 - phase) * 26;
      const alpha = Math.sin(phase * Math.PI);

      ctx.globalAlpha = alpha * 0.42;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(baseX - w, 46 + rise * 0.45);
      ctx.quadraticCurveTo(baseX, 46 + rise - h * 0.5, tipX, 46 + rise - h);
      ctx.quadraticCurveTo(baseX + w * 0.6, 46 + rise - h * 0.45, baseX + w, 46 + rise * 0.45);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = alpha * 0.32;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(baseX - w * 0.38, 46 + rise * 0.45);
      ctx.quadraticCurveTo(baseX, 46 + rise - h * 0.45, tipX, 46 + rise - h * 0.78);
      ctx.quadraticCurveTo(baseX + w * 0.25, 46 + rise - h * 0.45, baseX + w * 0.38, 46 + rise * 0.45);
      ctx.closePath();
      ctx.fill();
    }

    // 4. Rising pressure ring + 4 spiraling ember motes
    ctx.globalAlpha = 0.36;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    const hShift = (worldTime * 95) % 48;
    ctx.beginPath();
    ctx.ellipse(0, 36 - hShift, 29 * (1 - hShift / 74), 6, 0, 0, Math.PI * 2);
    ctx.stroke();

    for (let m = 0; m < 4; m++) {
      const mp = (worldTime * 1.6 + m * 0.25) % 1;
      const ang = worldTime * 5.2 + m * 1.57;
      const mx = Math.cos(ang) * (26 * (1 - mp * 0.45));
      const my = 44 - mp * 96;
      ctx.globalAlpha = Math.sin(mp * Math.PI) * 0.85;
      ctx.fillStyle = m % 2 === 0 ? '#ffffff' : color;
      ctx.beginPath();
      ctx.arc(mx, my, 1.9 * (1 - mp * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private ensureRealManAuraSprite(): HTMLCanvasElement | null {
    if (this.realManAuraSprite) return this.realManAuraSprite;
    if (typeof document === 'undefined') return null;
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const gctx = c.getContext('2d');
    if (gctx) {
      const grad = gctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.5);
      grad.addColorStop(0, 'rgba(254, 249, 195, 0.55)');
      grad.addColorStop(0.28, 'rgba(250, 204, 21, 0.34)');
      grad.addColorStop(0.58, 'rgba(245, 158, 11, 0.14)');
      grad.addColorStop(0.82, 'rgba(245, 158, 11, 0.04)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, size, size);
    }
    this.realManAuraSprite = c;
    return c;
  }

  private isFighterVisuallyTransformed(fighter: FighterState, sim: DojoSimulation): boolean {
    if (fighter.action === 'awaken') {
      if (fighter.fighterId === 'admin') {
        return sim.awakeningCutsceneElapsed >= COMBAT_TUNING.ADMIN_AWAKENING_ACT1_END;
      }
      if (fighter.fighterId === 'american') {
        return sim.awakeningCutsceneElapsed >= 11.15;
      }
      if (fighter.fighterId === 'strength') {
        return sim.awakeningCutsceneElapsed >= COMBAT_TUNING.STRENGTH_AWAKENING_ACT2_END;
      }
      if (fighter.fighterId === 'horse') {
        return sim.awakeningCutsceneElapsed >= COMBAT_TUNING.HORSE_AWAKENING_ACT2_END;
      }
      if (fighter.fighterId === 'azure') {
        return sim.awakeningCutsceneElapsed >= 3.35;
      }
      return sim.awakeningCutsceneStage >= 2;
    }
    return fighter.awakeningTimer > 0;
  }

  private getVoidWingUnfurl(fighter: FighterState, sim: DojoSimulation): number {
    if (fighter.fighterId !== 'void') return 0;
    if (fighter.action === 'awaken') {
      return Math.min(1, Math.max(0, (sim.awakeningCutsceneElapsed - 0.25) / 1.15));
    }
    return fighter.awakeningTimer > 0 ? 1 : 0;
  }

  private drawCrimsonUltS1WorldVfx(ctx: CanvasRenderingContext2D, fighter: FighterState, worldTime: number): void {
    const phase = fighter.crimsonUltS1Phase;
    if (phase === 'none' || phase === 'windup' || phase === 'lunge') return;
    const tx = fighter.crimsonUltS1TargetX;
    const ty = fighter.crimsonUltS1TargetY - 46;
    const p = fighter.crimsonUltS1Timer;
    const f = fighter.facing;

    ctx.save();

    if (phase === 'kick_launch') {
      // 1. Curved crimson-white crescent roundhouse kick smear arc around kicking leg
      if (p >= 0.16 && p <= 0.86) {
        const kAlpha = Math.sin(((p - 0.16) / 0.7) * Math.PI);
        ctx.save();
        ctx.translate(fighter.x + f * 8, fighter.y - 44);
        if (f === -1) ctx.scale(-1, 1);
        ctx.globalCompositeOperation = 'lighter';

        // Outer crimson flame crescent
        ctx.globalAlpha = kAlpha * 0.78;
        ctx.strokeStyle = '#FF1F44';
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, 68, 0.75, -1.62, true);
        ctx.stroke();

        // Mid amber-orange crescent
        ctx.globalAlpha = kAlpha * 0.85;
        ctx.strokeStyle = '#FB923C';
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.arc(0, 0, 70, 0.55, -1.58, true);
        ctx.stroke();

        // Hot white razor core
        ctx.globalAlpha = kAlpha * 0.96;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(0, 0, 72, 0.35, -1.52, true);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Ground dust shock-cone from pivot foot
      const coneAlpha = Math.max(0, 1 - p * 1.45);
      if (coneAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = coneAlpha * 0.55;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(fighter.x, ARENA.FLOOR_Y - 3, 28 + p * 95, 7 + p * 14, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 3. 3 Rising spiral updraft wind rings under the launched enemy!
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let r = 0; r < 3; r++) {
        const rp = (p * 1.4 + r * 0.28) % 1;
        const ry = ARENA.FLOOR_Y - 12 - rp * (ARENA.FLOOR_Y - fighter.crimsonUltS1TargetY + 20);
        const rx = 24 + (1 - rp) * 42;
        ctx.globalAlpha = Math.sin(rp * Math.PI) * 0.72;
        ctx.strokeStyle = r === 1 ? '#FFFFFF' : '#FF2A4B';
        ctx.lineWidth = r === 1 ? 2.4 : 4;
        ctx.beginPath();
        ctx.ellipse(tx, ry, rx, rx * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    } else if (phase === 'leap_slash') {
      // 1. Parabolic takeoff wind-ribbon behind leaping Crimson
      if (p < 0.75) {
        const wAlpha = Math.sin((p / 0.75) * Math.PI) * 0.65;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = wAlpha;
        ctx.strokeStyle = '#FF2A4B';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx - f * 72, ARENA.FLOOR_Y - 18);
        ctx.quadraticCurveTo(tx - f * 24, ty - 75, fighter.x, fighter.y - 44);
        ctx.stroke();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      // 2. 3-Layer blazing 210-deg diagonal crescent aerial slash arc!
      if (p >= 0.28 && p <= 0.92) {
        const sAlpha = Math.sin(((p - 0.28) / 0.64) * Math.PI);
        ctx.save();
        ctx.translate(tx, ty);
        if (f === -1) ctx.scale(-1, 1);
        ctx.rotate(-0.32);
        ctx.globalCompositeOperation = 'lighter';

        ctx.globalAlpha = sAlpha * 0.85;
        ctx.strokeStyle = '#FF1F44';
        ctx.lineWidth = 28;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, 96, -2.55, 0.52, false);
        ctx.stroke();

        ctx.globalAlpha = sAlpha * 0.9;
        ctx.strokeStyle = '#FB923C';
        ctx.lineWidth = 13;
        ctx.beginPath();
        ctx.arc(0, 0, 98, -2.35, 0.45, false);
        ctx.stroke();

        ctx.globalAlpha = sAlpha;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 100, -2.1, 0.38, false);
        ctx.stroke();
        ctx.restore();
      }

      // 3. Dark-crimson ink-smoke vanish ring when Crimson disappears!
      if (p >= 0.78) {
        const vp = (p - 0.78) / 0.22;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - vp) * 0.85;
        ctx.fillStyle = '#14060A';
        for (let k = 0; k < 6; k++) {
          const ka = (k / 6) * Math.PI * 2 + vp * 1.4;
          const dist = 12 + vp * 52;
          ctx.beginPath();
          ctx.arc(fighter.x + Math.cos(ka) * dist, fighter.y - 46 + Math.sin(ka) * dist, 14 * (1 - vp * 0.6), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = '#FF1F44';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(fighter.x, fighter.y - 46, 18 + vp * 68, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (phase === 'vanish_pan' || phase === 'clones_rush') {
      // 4-Vector Glowing Crimson Lock-On Telegraph Lines + Reticle + Overhead Targeting Beam!
      const lockAlpha = phase === 'clones_rush' ? 0.92 : Math.max(0, (p - 0.35) / 0.65) * 0.78;
      if (lockAlpha > 0.02) {
        const origins = [
          { ox: -340, oy: -185 },
          { ox: 340, oy: -185 },
          { ox: -320, oy: 135 },
          { ox: 320, oy: 135 },
        ];
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < origins.length; i++) {
          const { ox, oy } = origins[i];
          ctx.globalAlpha = lockAlpha * 0.42;
          ctx.strokeStyle = '#FF1F44';
          ctx.lineWidth = phase === 'clones_rush' ? 6 : 3.5;
          ctx.beginPath();
          ctx.moveTo(tx + ox, ty + oy);
          ctx.lineTo(tx - ox * 0.25, ty - oy * 0.25);
          ctx.stroke();

          ctx.globalAlpha = lockAlpha * 0.88;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(tx + ox, ty + oy);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }

        // Pulsing diamond lock-on reticle on the suspended opponent
        const pulse = 1 + Math.sin(worldTime * 34) * 0.14;
        const rSize = (phase === 'clones_rush' ? 30 : 44 - p * 14) * pulse;
        ctx.translate(tx, ty);
        ctx.rotate(Math.PI * 0.25 + worldTime * 1.4);
        ctx.globalAlpha = lockAlpha * 0.9;
        ctx.strokeStyle = '#FF1F44';
        ctx.lineWidth = 3;
        ctx.strokeRect(-rSize, -rSize, rSize * 2, rSize * 2);
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-rSize * 0.65, -rSize * 0.65, rSize * 1.3, rSize * 1.3);
        ctx.restore();
      }

      // Vertical crimson kill-beam from real Crimson's downward-pointing katana straight to victim!
      if (phase === 'clones_rush') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.55 + p * 0.4;
        ctx.strokeStyle = '#FF1F44';
        ctx.lineWidth = 10 * (0.5 + p * 0.7);
        ctx.beginPath();
        ctx.moveTo(tx, fighter.y - 18);
        ctx.lineTo(tx, ty + 18);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.restore();
      }
    } else if (phase === 'final_xoet') {
      // Vertical molten light pillar on XOẸT!
      const pillarAlpha = Math.max(0, 1 - p * 1.5);
      if (pillarAlpha > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = pillarAlpha * 0.72;
        ctx.fillStyle = '#FF1F44';
        ctx.fillRect(tx - 34 * pillarAlpha, ty - 260, 68 * pillarAlpha, ARENA.FLOOR_Y - (ty - 260) + 12);
        ctx.globalAlpha = pillarAlpha * 0.95;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(tx - 10 * pillarAlpha, ty - 260, 20 * pillarAlpha, ARENA.FLOOR_Y - (ty - 260) + 12);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawCrimsonUltS1Clones(ctx: CanvasRenderingContext2D, fighter: FighterState, worldTime: number): void {
    if (fighter.crimsonUltS1Phase !== 'clones_rush' && fighter.crimsonUltS1Phase !== 'final_xoet') return;
    const tx = fighter.crimsonUltS1TargetX;
    const ty = fighter.crimsonUltS1TargetY - 46;
    const isFinal = fighter.crimsonUltS1Phase === 'final_xoet';
    const p = fighter.crimsonUltS1Timer;
    const origins = [
      { ox: -320, oy: -170 },
      { ox: 320, oy: -170 },
      { ox: -300, oy: 125 },
      { ox: 300, oy: 125 },
    ];

    // Build a synthetic REAL Crimson clone FighterState centered at (0, 0) in lunging katana stance!
    const cloneFighter: FighterState = {
      ...fighter,
      x: 0,
      y: 46,
      vx: 980,
      vy: 0,
      facing: 1,
      action: 'skill1',
      crimsonUltS1Phase: 'lunge',
      crimsonUltS1Timer: p,
      crimsonUltS1Hidden: false,
      awakeningTimer: Math.max(fighter.awakeningTimer, 5),
      squashX: 1.08,
      squashY: 0.94,
    };

    ctx.save();
    for (let i = 0; i < origins.length; i++) {
      const { ox, oy } = origins[i];
      const travel = isFinal ? 1.0 + p * 0.78 : Math.pow(p, 1.48) * 0.94;
      const cx = tx + ox * (1 - travel);
      const cy = ty + oy * (1 - travel);
      const angle = Math.atan2(ty - cy, tx - cx);
      const alpha = isFinal ? Math.max(0, 1 - p * 1.65) : Math.min(0.96, 0.35 + p * 0.9);
      if (alpha <= 0.02) continue;

      // 1. Tapered dark-crimson ink-smoke & blazing crimson energy ribbon trail behind each clone
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.72;
      ctx.strokeStyle = i % 2 === 0 ? '#FF1F44' : '#FB923C';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(angle) * 115, cy - Math.sin(angle) * 115);
      ctx.lineTo(cx, cy);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(angle) * 85, cy - Math.sin(angle) * 85);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.restore();

      // 2. Compute genuine full Crimson SkeletonPose (identical body, joints, headband & katana!)
      const clonePose = computeSkeletonPose(cloneFighter, worldTime + i * 0.21);
      const flipY = Math.cos(angle) < 0 ? -1 : 1;

      // 2a. Trailing speed afterimage silhouette slightly behind the clone
      ctx.save();
      ctx.translate(cx - Math.cos(angle) * 26, cy - Math.sin(angle) * 26);
      ctx.rotate(angle);
      if (flipY === -1) ctx.scale(1, -1);
      ctx.globalAlpha = alpha * 0.34;
      this.drawStickmanSkeleton(
        ctx,
        clonePose,
        '#4C0519',
        '#FF1F44',
        '#FF2A4B',
        'crimson',
        true,
        0.9,
        worldTime + i * 0.21,
        true,
        '',
        1,
        0,
        0,
        cloneFighter
      );
      ctx.restore();

      // 2b. Full-detail REAL Crimson Clone using drawStickmanSkeleton!
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      if (flipY === -1) ctx.scale(1, -1);
      ctx.globalAlpha = alpha;
      this.drawStickmanSkeleton(
        ctx,
        clonePose,
        '#260911',
        '#FF2A4B',
        '#FF2A4B',
        'crimson',
        true,
        1.0,
        worldTime + i * 0.21,
        true,
        '',
        1,
        0,
        0,
        cloneFighter
      );
      ctx.restore();
    }
    ctx.restore();
  }

  private drawCrimsonUltS1Letterbox(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    sim: DojoSimulation
  ): void {
    const actor = sim.crimsonUltS1ActiveSlot === 'opponent' ? sim.dummy : sim.player;
    const phase = actor.crimsonUltS1Phase;
    if (phase === 'none' || phase === 'windup' || phase === 'lunge') return;

    const p = actor.crimsonUltS1Timer;
    const barEase =
      phase === 'kick_launch'
        ? Math.min(1, p * 3.2)
        : phase === 'final_xoet'
        ? Math.max(0, 1 - Math.max(0, (p - 0.55) / 0.45))
        : 1;
    const barH = Math.round(52 * barEase);

    ctx.save();

    // 1. Subtle dark-crimson cinema tension vignette
    const vig = ctx.createRadialGradient(
      viewW * 0.5,
      viewH * 0.5,
      Math.min(viewW, viewH) * 0.28,
      viewW * 0.5,
      viewH * 0.5,
      Math.max(viewW, viewH) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(40, 4, 12, ${(0.52 * barEase).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, viewW, viewH);

    // 2. Dynamic radial anime speed-lines during high-impact beats
    if (phase === 'kick_launch' || phase === 'leap_slash' || phase === 'clones_rush' || phase === 'final_xoet') {
      const cx = viewW * 0.5;
      const cy = viewH * 0.5;
      const maxR = Math.hypot(cx, cy);
      const count = phase === 'clones_rush' || phase === 'final_xoet' ? 32 : 22;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + Math.sin(sim.worldTime * 22 + i * 3.1) * 0.04;
        const innerR = maxR * (0.46 + ((i * 37) % 19) * 0.015);
        ctx.globalAlpha = (phase === 'final_xoet' ? 0.36 : 0.22) * barEase;
        ctx.strokeStyle = i % 3 === 0 ? '#FFFFFF' : '#FF1F44';
        ctx.lineWidth = i % 4 === 0 ? 2.8 : 1.4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
        ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Top & Bottom Cinematic Black Letterbox Bars with crimson inner trim
    ctx.fillStyle = '#050203';
    ctx.fillRect(0, 0, viewW, barH);
    ctx.fillRect(0, viewH - barH, viewW, barH);

    if (barH > 4) {
      ctx.fillStyle = 'rgba(255, 31, 68, 0.72)';
      ctx.fillRect(0, barH - 1.5, viewW, 1.5);
      ctx.fillRect(0, viewH - barH, viewW, 1.5);
    }

    ctx.restore();
  }


  private drawAzureReworkVfx(ctx: CanvasRenderingContext2D, sim: DojoSimulation): void {
    const t = sim.worldTime;

    // 0. Azure Base Skill 2 (Part 3 Overhaul): Organic Ink-Wind Slipstream & Rising Jade Qi Ribbons
    for (const f of [sim.player, sim.dummy]) {
      if (f.fighterId !== 'azure' || f.awakeningTimer > 0 || f.action !== 'skill2') continue;
      if (f.azureBaseS2Phase === 'air_rise' || f.azureBaseS2Phase === 'apex_hang') {
        ctx.save();
        ctx.translate(f.x, f.y - 24);
        // Spiraling jade-cyan qi ribbons coiling around Azure's leap
        for (let r = 0; r < 2; r++) {
          ctx.beginPath();
          const ph = t * 14 + r * Math.PI;
          for (let i = 0; i <= 14; i++) {
            const frac = i / 14;
            const ang = ph + frac * Math.PI * 2.4;
            const rx = (28 + frac * 18) * (1 - frac * 0.3);
            const ry = -28 + frac * 62;
            const px = Math.cos(ang) * rx;
            const py = ry + Math.sin(ang) * 9;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = r === 0 ? '#38bdf8' : '#fef08a';
          ctx.lineWidth = r === 0 ? 3.5 : 2.0;
          ctx.globalAlpha = r === 0 ? 0.72 : 0.55;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        ctx.restore();
      } else if (f.azureBaseS2Phase === 'descend_strike') {
        // Tapered comet slipstream & ink-wind ribbons tearing air behind the diving heel!
        const ang = Math.atan2(f.vy || 1100, f.vx || f.facing * 700);
        ctx.save();
        ctx.translate(f.x + f.facing * 18, f.y - 12);
        ctx.rotate(ang);
        // Outer dark ink slipstream wake
        ctx.globalAlpha = 0.52;
        ctx.strokeStyle = '#0f1f26';
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.quadraticCurveTo(-55, -24, -148, -42);
        ctx.moveTo(10, 0);
        ctx.quadraticCurveTo(-55, 24, -148, 42);
        ctx.stroke();
        // Crisp cyan-white air-shear ribbons
        ctx.globalAlpha = 0.88;
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(26, 0);
        ctx.quadraticCurveTo(-48, -18, -138, -34);
        ctx.moveTo(26, 0);
        ctx.quadraticCurveTo(-48, 18, -138, 34);
        ctx.stroke();
        // Golden constellation streak along dive axis
        ctx.globalAlpha = 0.82;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(32, 0);
        ctx.lineTo(-110, 0);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (
      sim.awakeningCutsceneTimer > 0 &&
      sim.awakeningCutsceneFighterId === 'azure' &&
      sim.awakeningCutsceneElapsed >= 2.86 &&
      sim.awakeningCutsceneElapsed <= 5.43
    ) {
      const actor = sim.awakeningCutsceneSlot === 'opponent' ? sim.dummy : sim.player;
      const el = sim.awakeningCutsceneElapsed;
      const fadeIn = Math.min(1, (el - 2.86) / 0.16);
      const fadeOut = el > 4.88 ? Math.max(0, 1 - (el - 4.88) / 0.55) : 1;
      const masterAlpha = fadeIn * fadeOut;

      // 11-band conical Dragon Ink-Wind Tornado enveloping Azure & the descending Thanh Long
      const tornadoAlpha = masterAlpha * (el < 3.48 ? Math.min(1, (el - 2.86) / 0.32) : 0.92);
      if (tornadoAlpha > 0.02) {
        for (let b = 0; b < 11; b++) {
          const frac = b / 10;
          const bandY = actor.y + 70 - frac * 340;
          const coneR = 68 + frac * 155;
          const spin = t * (7.5 + b * 0.45) + b * 0.85;
          const ribbonPts: Array<{ x: number; y: number }> = [];
          for (let s = 0; s <= 12; s++) {
            const ang = spin + (s / 12) * Math.PI * 1.45;
            ribbonPts.push({
              x: actor.x + Math.cos(ang) * coneR,
              y: bandY + Math.sin(ang) * (coneR * 0.24) - s * 2.2,
            });
          }
          const col = b % 3 === 0 ? '#0c2430' : b % 3 === 1 ? '#2dd4bf' : '#99f6e4';
          drawTaperedRibbon(ctx, ribbonPts, 14 - frac * 3, 2.5, col, tornadoAlpha * (0.42 + (b % 2) * 0.18));
        }
        // Calligraphic amber-orange qi sparks swirling in tornado
        for (let w = 0; w < 6; w++) {
          const ang = t * 5.2 + w * 1.05;
          const h = (w / 5) * 240;
          drawCalligraphicQiWisp(
            ctx,
            actor.x + Math.cos(ang) * (95 + h * 0.35),
            actor.y + 20 - h,
            ang + Math.PI * 0.5,
            34,
            5.5,
            tornadoAlpha * 0.85
          );
        }
      }

      // Approved v4 Thanh Long plunging straight down from sky (2.86-3.48s) -> sweeping orbit (3.48-4.95s)
      const pts: Array<{ x: number; y: number }> = [];
      const plungeEnd = 3.48;
      for (let i = 0; i < 14; i++) {
        const segEl = el - i * 0.042;
        if (segEl <= plungeEnd) {
          const p = Math.max(0, Math.min(1, (segEl - 2.86) / (plungeEnd - 2.86)));
          const easedP = 1 - Math.pow(1 - p, 2.2);
          const sway = Math.sin(p * Math.PI * 2.2 + i * 0.3) * 32 * (1 - p * 0.35);
          pts.push({
            x: actor.x + sway + (1 - easedP) * 28,
            y: actor.y - 390 + easedP * 365,
          });
        } else {
          const orbT = (segEl - plungeEnd) * 3.1;
          const radX = 188;
          const radY = 86;
          pts.push({
            x: actor.x + Math.cos(orbT - Math.PI * 0.45) * radX,
            y: actor.y - 42 + Math.sin(orbT - Math.PI * 0.45) * radY,
          });
        }
      }
      drawThanhLongDragon(ctx, pts, {
        alpha: 0.98 * masterAlpha,
        baseRadius: 27,
        headScale: 1.24,
        time: t,
        showLimbs: true,
        showConstellations: true,
        showQiWisps: true,
        jawOpen: el < 3.65 ? 0.88 : 0.62,
      });
    }

    // P2 OVERHAUL: 1-Hand Dragon Qi Vortex converging onto Azure's raised charging fist
    const azureSlots: Array<{ f: FighterState; pose: SkeletonPose }> = [
      { f: sim.player, pose: sim.playerPose },
      { f: sim.dummy, pose: sim.dummyPose },
    ];
    for (const item of azureSlots) {
      const af = item.f;
      if (af.fighterId !== 'azure' || af.action !== 'skill1' || af.azureUltS1Phase !== 'finisher_charge') continue;
      const chP = Math.min(1, af.azureUltS1Timer / 0.36);
      const hx = item.pose.handR.x;
      const hy = item.pose.handR.y;
      ctx.save();
      // Soft radial jade-gold qi core at the raised fist
      const rad = 20 + chP * 30;
      const g = ctx.createRadialGradient(hx, hy, 2, hx, hy, rad);
      g.addColorStop(0, `rgba(254, 240, 138, ${(0.75 * chP).toFixed(3)})`);
      g.addColorStop(0.42, `rgba(94, 234, 212, ${(0.55 * chP).toFixed(3)})`);
      g.addColorStop(1, 'rgba(13, 36, 48, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(hx, hy, rad, 0, Math.PI * 2);
      ctx.fill();

      // 4 inward-spiraling tapered ink-jade qi ribbons converging into the fist
      for (let rIdx = 0; rIdx < 4; rIdx++) {
        const baseAng = t * 11 + rIdx * (Math.PI * 0.5);
        const rPts: Array<{ x: number; y: number }> = [];
        for (let s = 0; s <= 7; s++) {
          const u = s / 7;
          const dist = (1 - u) * (58 - chP * 14) + 4;
          const ang = baseAng + u * 2.1;
          rPts.push({ x: hx + Math.cos(ang) * dist, y: hy + Math.sin(ang) * dist });
        }
        drawTaperedRibbon(ctx, rPts, 2.0, 7.5 * chP + 1.5, rIdx % 2 === 0 ? '#5eead4' : '#0f2933', 0.85 * chP);
      }

      // Orbiting calligraphic amber-orange qi wisps around charging fist
      for (let w = 0; w < 3; w++) {
        const wang = t * 9 + w * 2.09;
        drawCalligraphicQiWisp(
          ctx,
          hx + Math.cos(wang) * (24 + (1 - chP) * 18),
          hy + Math.sin(wang) * (24 + (1 - chP) * 18),
          wang + Math.PI * 0.5,
          22 + chP * 12,
          4.2,
          0.9 * chP
        );
      }
      ctx.restore();
    }

    // P2 OVERHAUL: Real v4 Roaring Thanh Long Head Closeup on Ult S1 Finisher Hit (NO geometric polygon / mắt giun!)
    for (let i = 0; i < sim.azureDragonHeadFades.length; i++) {
      const dh = sim.azureDragonHeadFades[i];
      if (!dh.active) continue;
      const p = Math.min(1, dh.age / Math.max(0.01, dh.maxAge));
      const punchIn = 1 - Math.pow(1 - Math.min(1, p / 0.16), 3);
      const fadeOut = p < 0.28 ? 1 : Math.pow(1 - (p - 0.28) / 0.72, 1.5);
      const alpha = Math.max(0, Math.min(1, fadeOut));
      const sc = dh.scale * (0.78 + punchIn * 0.42 + p * 0.26);
      const headAngle = dh.facing === 1 ? -0.06 : Math.PI + 0.06;
      const lungeX = dh.x + dh.facing * (p * 34);

      ctx.save();
      // Ink-jade wind burst ribbons sweeping back behind the roaring dragon head
      for (let k = 0; k < 5; k++) {
        const spread = (k - 2) * 0.28;
        const rPts: Array<{ x: number; y: number }> = [];
        for (let s = 0; s <= 6; s++) {
          const u = s / 6;
          const dist = 18 * sc + u * (95 + p * 55) * sc;
          const ang = (dh.facing === 1 ? Math.PI : 0) + spread + Math.sin(u * 4 + k) * 0.12;
          rPts.push({ x: lungeX + Math.cos(ang) * dist, y: dh.y + Math.sin(ang) * dist });
        }
        drawTaperedRibbon(ctx, rPts, 9 * sc, 1.5, k % 2 === 0 ? '#2dd4bf' : '#0b1e28', alpha * 0.65);
      }

      // Calligraphic amber-orange qi sparks bursting out on roar
      for (let w = 0; w < 4; w++) {
        const wang = (dh.facing === 1 ? 0 : Math.PI) + (w - 1.5) * 0.52;
        const wdist = (32 + p * 78) * sc;
        drawCalligraphicQiWisp(
          ctx,
          lungeX + Math.cos(wang) * wdist,
          dh.y + Math.sin(wang) * wdist,
          wang,
          30 * sc,
          5.2 * sc,
          alpha * 0.9
        );
      }

      // Full sculpted v4 Thanh Long roaring dragon head closeup
      drawThanhLongHeadCloseup(
        ctx,
        lungeX,
        dh.y,
        headAngle,
        sc,
        alpha * 0.98,
        t,
        dh.facing < 0,
        0.95 - p * 0.35
      );
      ctx.restore();
    }

    const az = sim.azureUltS2;
    if (!az.active || az.phase === 'none' || az.phase === 'windup') return;
    const actor = az.ownerSlot === 'player' ? sim.player : sim.dummy;
    const actorPose = az.ownerSlot === 'player' ? sim.playerPose : sim.dummyPose;

    if (az.phase === 'stomp_shatter') {
      // P3 OVERHAUL: Erupting jade-ink ground fissure pillars & earth-qi ribbons around stomping Azure
      const p = Math.min(1, az.timer / 1.5);
      const fade = p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
      for (let k = 0; k < 6; k++) {
        const side = k % 2 === 0 ? 1 : -1;
        const baseX = actor.x + side * (26 + Math.floor(k / 2) * 34);
        const h = (85 + (k % 3) * 38) * Math.min(1, az.timer / 0.22);
        const rPts = [
          { x: baseX, y: ARENA.FLOOR_Y },
          { x: baseX + side * 12, y: ARENA.FLOOR_Y - h * 0.45 },
          { x: baseX + side * (18 + Math.sin(t * 14 + k) * 8), y: ARENA.FLOOR_Y - h },
        ];
        drawTaperedRibbon(ctx, rPts, 10, 1.5, k % 2 === 0 ? '#0c2430' : '#2dd4bf', 0.78 * fade);
      }
      for (let w = 0; w < 4; w++) {
        const wx = actor.x + (w - 1.5) * 44;
        drawCalligraphicQiWisp(ctx, wx, ARENA.FLOOR_Y - 28 - ((t * 95 + w * 26) % 75), -Math.PI * 0.5, 26, 4.5, 0.82 * fade);
      }
    } else if (az.phase === 'sky_launch_hold') {
      // P3 OVERHAUL: Upward sonic ink-jade launch ribbons + chambered kick-leg dragon qi vortex
      if (az.timer < 0.85) {
        const fade = 1 - az.timer / 0.85;
        for (let k = 0; k < 5; k++) {
          const ox = (k - 2) * 20;
          const rPts = [
            { x: actor.x + ox, y: actor.y + 8 },
            { x: actor.x + ox * 1.3, y: actor.y + 78 },
            { x: actor.x + ox * 1.7, y: Math.min(ARENA.FLOOR_Y, actor.y + 180) },
          ];
          drawTaperedRibbon(ctx, rPts, 8, 1.5, k % 2 === 0 ? '#5eead4' : '#0c2430', 0.72 * fade);
        }
      } else {
        const ch = Math.min(1, (az.timer - 0.85) / 0.8);
        const fx = actorPose.footR.x;
        const fy = actorPose.footR.y;
        for (let rIdx = 0; rIdx < 3; rIdx++) {
          const baseAng = t * 9 + rIdx * 2.09;
          const rPts: Array<{ x: number; y: number }> = [];
          for (let s = 0; s <= 6; s++) {
            const u = s / 6;
            const dist = (1 - u) * 52 + 6;
            rPts.push({ x: fx + Math.cos(baseAng + u * 2.0) * dist, y: fy + Math.sin(baseAng + u * 2.0) * dist });
          }
          drawTaperedRibbon(ctx, rPts, 1.8, 6.5 * ch + 1.5, rIdx === 0 ? '#0c2430' : '#5eead4', 0.8 * ch);
        }
        drawCalligraphicQiWisp(ctx, fx + az.facing * 18, fy - 12, -0.4 * az.facing, 26, 4.5, 0.85 * ch);
      }
    } else if (az.phase === 'dragon_coil') {
      // P3 OVERHAUL: Approved v4 Thanh Long flies out from BEHIND along a STRAIGHT-ISH gently undulating path (ZERO circling / PowerPoint merge!)
      const dp = az.dragonProgress;
      const dir = az.facing;
      const fadeIn = Math.min(1, dp / 0.12);
      const fadeOut = dp > 0.88 ? Math.max(0, 1 - (dp - 0.88) / 0.12) : 1;
      const alpha = fadeIn * fadeOut;

      // Head glides cleanly from far behind (-560px) straight past Azure (+210px) along a gentle serpentine wave
      const glideP = 1 - Math.pow(1 - Math.min(1, dp / 0.78), 2.1);
      const headX = actor.x + dir * (-540 + glideP * 740);
      const bodyLen = 420;
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < 15; i++) {
        const u = i / 14;
        const bx = headX - dir * u * bodyLen;
        // Subtle straight-ish gentle undulation + slight downward tilt toward target in final 20%
        const wave = Math.sin(t * 7.2 - u * Math.PI * 2.15) * (18 + u * 22);
        const aimDip = Math.max(0, (dp - 0.72) / 0.28) * (1 - u) * 42;
        pts.push({
          x: bx,
          y: actor.y - 46 + wave + aimDip,
        });
      }

      // 4 horizontal wind-qi ribbons streaming along the straight-ish dragon wake
      for (let k = 0; k < 4; k++) {
        const wPts: Array<{ x: number; y: number }> = [];
        for (let i = 0; i < 12; i++) {
          const u = i / 11;
          const bx = headX - dir * (u * (bodyLen + 70) - 24);
          const by =
            actor.y -
            46 +
            Math.sin(t * 7.2 - u * Math.PI * 2.15) * (18 + u * 22) +
            Math.sin(t * 11 - u * Math.PI * 2.8 + k * 1.57) * (32 + u * 16);
          wPts.push({ x: bx, y: by });
        }
        drawTaperedRibbon(ctx, wPts, 10 - k * 1.6, 1.8, k % 2 === 0 ? '#0c2430' : '#5eead4', alpha * 0.68);
      }

      // Full approved v4 Thanh Long Dragon (source-over ink wash!)
      drawThanhLongDragon(ctx, pts, {
        alpha: 0.99 * alpha,
        baseRadius: 26,
        headScale: 1.24,
        time: t,
        showLimbs: true,
        showConstellations: true,
        showQiWisps: true,
        flipY: dir < 0,
        jawOpen: 0.85,
      });

      // Charged kick-leg qi resonance around Azure's raised foot
      const fx = actorPose.footR.x;
      const fy = actorPose.footR.y;
      drawCalligraphicQiWisp(ctx, fx + dir * 16, fy - 14, -0.3 * dir, 30, 5.0, 0.9 * alpha);
      drawCalligraphicQiWisp(ctx, fx - dir * 18, fy + 10, 0.4 * dir, 26, 4.5, 0.85 * alpha);
    } else if (az.phase === 'dive_rend') {
      // P3 OVERHAUL: Multi-layered ink-jade air-rending Mach sheath + v4 Thanh Long surging alongside Azure's dive kick!
      const dx = az.targetX - actor.x;
      const dy = az.targetY - actor.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const nx = -uy;
      const ny = ux;

      // 6 tapered air-rending wind ribbons tearing backward from the diving kick
      for (let k = 0; k < 6; k++) {
        const side = k % 2 === 0 ? 1 : -1;
        const spread = (1 + Math.floor(k / 2)) * 22;
        const rPts = [
          { x: actor.x + ux * 54, y: actor.y - 16 + uy * 54 },
          { x: actor.x - ux * 50 + nx * side * spread * 0.7, y: actor.y - 16 - uy * 50 + ny * side * spread * 0.7 },
          { x: actor.x - ux * 195 + nx * side * spread * 1.45, y: actor.y - 16 - uy * 195 + ny * side * spread * 1.45 },
        ];
        const col = k < 2 ? '#e0f2fe' : k < 4 ? '#2dd4bf' : '#0b1e28';
        drawTaperedRibbon(ctx, rPts, 11 - Math.floor(k / 2) * 2.2, 1.5, col, 0.82);
      }

      // Streamlined v4 Thanh Long plunging in lockstep with Azure's dive kick
      const dPts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < 12; i++) {
        const u = i / 11;
        const sway = Math.sin(t * 20 - u * Math.PI * 2.4) * (10 + u * 22);
        dPts.push({
          x: actor.x + ux * (42 - u * 310) + nx * sway,
          y: actor.y - 18 + uy * (42 - u * 310) + ny * sway,
        });
      }
      drawThanhLongDragon(ctx, dPts, {
        alpha: 0.96,
        baseRadius: 22,
        headScale: 1.16,
        time: t,
        showLimbs: true,
        showConstellations: true,
        showQiWisps: true,
        flipY: az.facing < 0,
        jawOpen: 0.92,
      });
    } else if (az.phase === 'tornado_impact') {
      // P3 OVERHAUL: Colossal 14-band Ink-Jade-Gold Dragon Tornado + Spiraling v4 Thanh Long (ZERO flat ellipses!)
      const tp = az.tornadoProgress;
      const fade = tp > 0.78 ? Math.max(0, 1 - (tp - 0.78) / 0.22) : 1;
      const height = 460 * Math.min(1, tp * 3.8);

      // 14 tapered conical ink-jade-gold tornado bands spiraling upward
      for (let b = 0; b < 14; b++) {
        const frac = b / 13;
        const bandY = ARENA.FLOOR_Y - 10 - frac * height;
        const coneR = 62 + frac * 175 + Math.sin(t * 10 + b) * 10;
        const spin = t * (8.5 + b * 0.45) + b * 0.78;
        const rPts: Array<{ x: number; y: number }> = [];
        for (let s = 0; s <= 12; s++) {
          const ang = spin + (s / 12) * Math.PI * 1.42;
          rPts.push({
            x: az.targetX + Math.cos(ang) * coneR,
            y: bandY + Math.sin(ang) * (coneR * 0.22) - s * 2.5,
          });
        }
        const col = b % 3 === 0 ? '#091a24' : b % 3 === 1 ? '#2dd4bf' : '#99f6e4';
        drawTaperedRibbon(ctx, rPts, 15 - frac * 3.5, 2.2, col, fade * (0.48 + (b % 2) * 0.22));
      }

      // 8 calligraphic amber-orange qi sparks ascending the tornado wall
      for (let w = 0; w < 8; w++) {
        const wang = t * 6.5 + w * 0.785;
        const h = ((w / 8) + tp * 0.6) % 1 * height;
        const rad = 75 + (h / Math.max(1, height)) * 165;
        drawCalligraphicQiWisp(
          ctx,
          az.targetX + Math.cos(wang) * rad,
          ARENA.FLOOR_Y - 24 - h,
          wang + Math.PI * 0.45,
          36,
          6.0,
          fade * 0.9
        );
      }

      // Colossal approved v4 Thanh Long spiraling majestically up the tornado
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < 16; i++) {
        const frac = Math.max(0.05, Math.min(0.98, 0.96 - i * 0.058));
        const ang = t * 5.8 - i * 0.42;
        const rad = 52 + frac * 130;
        pts.push({
          x: az.targetX + Math.cos(ang) * rad,
          y: ARENA.FLOOR_Y - 20 - frac * height,
        });
      }
      drawThanhLongDragon(ctx, pts, {
        alpha: 0.99 * fade,
        baseRadius: 30,
        headScale: 1.38,
        time: t,
        showLimbs: true,
        showConstellations: true,
        showQiWisps: true,
        jawOpen: 0.95,
      });
    }
  }

  private drawCrimsonWallExecVfx(ctx: CanvasRenderingContext2D, sim: DojoSimulation): void {
    const ex = sim.crimsonWallExec;
    const t = sim.worldTime;

    // 1. Gravity-driven Wall Blood Drip Rivulets (persists organically on wall during wall_pin -> flame_cleave!)
    if (ex.active && ex.wallDripIntensity > 0.02) {
      const wallX = ex.throwDir === 1 ? ARENA.RIGHT_WALL - 6 : ARENA.LEFT_WALL + 6;
      const baseY = ex.wallPinY - 48;
      ctx.save();
      ctx.globalAlpha = 0.78 * ex.wallDripIntensity;
      for (let d = 0; d < 7; d++) {
        const offsetY = (seededNoise(d, 31) - 0.5) * 44;
        const dripLen = (24 + seededNoise(d, 47) * 86) * ex.wallDripIntensity;
        const dripW = 1.6 + seededNoise(d, 59) * 3.0;
        const dx = wallX - ex.throwDir * (2 + seededNoise(d, 71) * 5);
        const dy = baseY + offsetY;
        ctx.strokeStyle = d % 2 === 0 ? '#7F1D1D' : '#991B1B';
        ctx.lineWidth = dripW;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(dx, dy);
        ctx.quadraticCurveTo(dx - ex.throwDir * 2.5, dy + dripLen * 0.55, dx, dy + dripLen);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Ballistic Parabolic Arterial "Phụt Cà Chua" Fountain (ZERO straight lines or stiff ellipses!)
    if (ex.bloodJetTimer > 0) {
      const p = Math.min(1, ex.bloodJetTimer / 1.4);
      const age = 1 - p;
      const bx = ex.bloodJetX;
      const by = ex.bloodJetY;
      const dir = ex.bloodJetDir;
      const str = ex.bloodJetStrength;

      ctx.save();
      // Layer A: Subtle crimson atmospheric mist around wound
      const mistR = (38 + age * 66) * str;
      const mistG = ctx.createRadialGradient(bx + dir * 20, by, 4, bx + dir * 20, by, mistR);
      mistG.addColorStop(0, `rgba(185, 28, 28, ${(0.52 * p).toFixed(3)})`);
      mistG.addColorStop(0.55, `rgba(127, 29, 29, ${(0.26 * p).toFixed(3)})`);
      mistG.addColorStop(1, 'rgba(69, 10, 10, 0)');
      ctx.fillStyle = mistG;
      ctx.beginPath();
      ctx.arc(bx + dir * 20, by, mistR, 0, Math.PI * 2);
      ctx.fill();

      // Layer B: Curved parabolic ballistic blood ribbons arching naturally under gravity!
      const ribbonCount = Math.round(11 * str);
      const gravity = 260 * str;
      for (let i = 0; i < ribbonCount; i++) {
        const ang = (seededNoise(i, 13) - 0.52) * 1.15;
        const speed = (125 + seededNoise(i, 29) * 195) * str;
        const vx = dir * Math.cos(ang) * speed;
        const vy = Math.sin(ang) * speed - 48 * str;
        const uHead = Math.min(1.05, 0.22 + age * 0.92);
        const uTail = Math.max(0, uHead - (0.32 + seededNoise(i, 41) * 0.25));
        const uMid = (uHead + uTail) * 0.5;

        const x0 = bx + vx * uTail;
        const y0 = by + vy * uTail + 0.5 * gravity * uTail * uTail;
        const xm = bx + vx * uMid;
        const ym = by + vy * uMid + 0.5 * gravity * uMid * uMid;
        const x1 = bx + vx * uHead;
        const y1 = by + vy * uHead + 0.5 * gravity * uHead * uHead;

        ctx.globalAlpha = Math.min(1, p * 1.25);
        ctx.strokeStyle = i % 3 === 0 ? '#EF4444' : i % 2 === 0 ? '#B91C1C' : '#7F1D1D';
        ctx.lineWidth = (2.0 + seededNoise(i, 53) * 3.8) * Math.max(0.25, p);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(xm, ym - 6, x1, y1);
        ctx.stroke();

        // Organic teardrop head & mist droplets
        const dropR = (1.8 + seededNoise(i, 67) * 2.8) * Math.max(0.3, p);
        ctx.fillStyle = i % 2 === 0 ? '#DC2626' : '#991B1B';
        ctx.beginPath();
        ctx.moveTo(x1 + dir * dropR * 1.8, y1);
        ctx.quadraticCurveTo(x1, y1 - dropR, x1 - dir * dropR * 1.2, y1);
        ctx.quadraticCurveTo(x1, y1 + dropR, x1 + dir * dropR * 1.8, y1);
        ctx.fill();
      }
      ctx.restore();
    }

    if (!ex.active || ex.phase === 'none') return;
    const owner = ex.ownerSlot === 'player' ? sim.player : sim.dummy;
    const ownerPose = ex.ownerSlot === 'player' ? sim.playerPose : sim.dummyPose;
    const opp = ex.ownerSlot === 'player' ? sim.dummy : sim.player;
    const dir = ex.throwDir;

    ctx.save();

    // 3. Windup (0.0s - 0.50s): Organic Calligraphic Swirling Wind Ribbons + Blade Spine Glint (ZERO ellipses/laser lines!)
    if (ex.phase === 'windup') {
      const p = owner.crimsonWallExecTimer;
      const bx = ownerPose.swordBase.x;
      const by = ownerPose.swordBase.y;
      const tx = ownerPose.swordTip.x;
      const ty = ownerPose.swordTip.y;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 5 curved calligraphic wind ribbons spiraling inward toward katana tip
      for (let w = 0; w < 5; w++) {
        const phase = t * 7.5 + w * 1.25;
        const startDist = (68 - p * 34) + (w % 3) * 16;
        const spreadY = Math.sin(phase) * (28 - p * 12) + (w - 2) * 11;
        const sx = tx + dir * startDist;
        const sy = ty + spreadY;
        const cx = tx + dir * (startDist * 0.42);
        const cy = ty + spreadY * 0.35 - Math.cos(phase) * 14;
        ctx.globalAlpha = (0.28 + p * 0.55) * (0.65 + 0.35 * Math.sin(phase));
        ctx.strokeStyle = w % 2 === 0 ? '#FF1F44' : '#FCA5A5';
        ctx.lineWidth = 1.4 + p * 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(cx, cy, tx - dir * 8, ty);
        ctx.stroke();
      }

      // Metallic glint traveling from hilt -> tip along the katana spine
      const glintF = (p * 1.4) % 1;
      const gx = bx + (tx - bx) * glintF;
      const gy = by + (ty - by) * glintF;
      ctx.globalAlpha = 0.9 * Math.sin(glintF * Math.PI);
      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.moveTo(gx - 12, gy);
      ctx.quadraticCurveTo(gx, gy - 3, gx + 12, gy);
      ctx.quadraticCurveTo(gx, gy + 3, gx - 12, gy);
      ctx.fill();
      ctx.restore();
    }

    // 4. Thrown / Chest-Impaled / Wall-Pinned Katana (rendered in world-space while out of Crimson's hand!)
    if (
      ex.phase === 'throw' ||
      ex.phase === 'chest_impale' ||
      ex.phase === 'impale_flight' ||
      ex.phase === 'wall_pin' ||
      ex.phase === 'blink_grab' ||
      (ex.phase === 'yank_slowmo' && !ex.yankApplied)
    ) {
      const kx = ex.bladeX;
      const ky = ex.bladeY;
      // Subtle metallic vibration immediately after wall slam
      const vib = ex.phase === 'wall_pin' ? Math.sin(t * 78) * Math.max(0, 1 - owner.crimsonWallExecTimer * 2.2) * 2.4 : 0;

      // Tapered Organic Mach Sonic Cone & Ragged Crimson Slipstream (ZERO stiff ellipses!)
      if (ex.phase === 'throw' || ex.phase === 'impale_flight') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const trailLen = ex.phase === 'impale_flight' ? 195 : 155;
        // Tapered calligraphic crimson slipstream body
        const tg = ctx.createLinearGradient(kx - dir * trailLen, ky, kx + dir * 28, ky);
        tg.addColorStop(0, 'rgba(185, 28, 28, 0)');
        tg.addColorStop(0.55, 'rgba(255, 31, 68, 0.72)');
        tg.addColorStop(1, 'rgba(255, 251, 235, 0.96)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.moveTo(kx + dir * 32, ky);
        ctx.quadraticCurveTo(kx - dir * 18, ky - 14, kx - dir * trailLen, ky - 2);
        ctx.lineTo(kx - dir * trailLen, ky + 2);
        ctx.quadraticCurveTo(kx - dir * 18, ky + 14, kx + dir * 32, ky);
        ctx.closePath();
        ctx.fill();

        // Swept-back curved sonic shear ribbons (upper & lower V-cone)
        for (const side of [-1, 1]) {
          ctx.globalAlpha = 0.82;
          ctx.strokeStyle = '#FDE68A';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(kx + dir * 28, ky);
          ctx.quadraticCurveTo(kx - dir * 12, ky + side * 22, kx - dir * 74, ky + side * 38);
          ctx.stroke();

          ctx.globalAlpha = 0.52;
          ctx.strokeStyle = '#FF1F44';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(kx + dir * 16, ky);
          ctx.quadraticCurveTo(kx - dir * 28, ky + side * 30, kx - dir * 115, ky + side * 48);
          ctx.stroke();
        }
        ctx.restore();
      }

      // World-space Katana (sharp steel blade + crimson hamon + gold tsuba + crimson-wrapped tsuka hilt)
      ctx.save();
      ctx.translate(kx, ky + vib);
      if (dir === -1) ctx.scale(-1, 1);

      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(-26, -2.2);
      ctx.lineTo(36, -1.5);
      ctx.lineTo(45, 0);
      ctx.lineTo(36, 2.2);
      ctx.lineTo(-26, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FF2A4B';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Gold tsuba guard
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-26, -9.5);
      ctx.lineTo(-26, 9.5);
      ctx.stroke();

      // Crimson-wrapped tsuka hilt (where victim's 2 hands clutch & Crimson grabs!)
      ctx.strokeStyle = '#991B1B';
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.lineTo(-48, 0);
      ctx.stroke();
      ctx.restore();
    }

    // 5. 4-LAYER ORGANIC BUOYANCY FIRE SYSTEM (flame_raise & flame_cleave — ZERO geometric circles!)
    if ((ex.phase === 'flame_raise' || ex.phase === 'flame_cleave') && ex.flameIntensity > 0.03) {
      const fi = ex.flameIntensity;
      const bx = ownerPose.swordBase.x;
      const by = ownerPose.swordBase.y;
      const tx = ownerPose.swordTip.x;
      const ty = ownerPose.swordTip.y;

      // Layer 0: Motivated warm fire rim-light cast onto the slumped opponent & arena wall!
      ctx.save();
      const midX = (bx + tx) * 0.5;
      const midY = (by + ty) * 0.5;
      const lightR = 230 * fi;
      const warmG = ctx.createRadialGradient(midX, midY, 12, midX, midY, lightR);
      warmG.addColorStop(0, `rgba(249, 115, 22, ${(0.26 * fi).toFixed(3)})`);
      warmG.addColorStop(0.55, `rgba(185, 28, 28, ${(0.14 * fi).toFixed(3)})`);
      warmG.addColorStop(1, 'rgba(185, 28, 28, 0)');
      ctx.fillStyle = warmG;
      ctx.beginPath();
      ctx.arc(midX, midY, lightR, 0, Math.PI * 2);
      ctx.fill();

      // Layer 1: Dark backlit Cauliflower Smoke Billows rising softly above the blade
      for (let s = 0; s < 6; s++) {
        const frac = (s + 0.5) / 6;
        const sx = bx + (tx - bx) * frac + Math.sin(t * 5 + s * 2.1) * 14;
        const sy = by + (ty - by) * frac - (28 + ((t * 42 + s * 17) % 52)) * fi;
        const sr = (14 + seededNoise(s, 83) * 16) * fi;
        ctx.globalAlpha = 0.24 * fi;
        ctx.fillStyle = '#1C1917';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.arc(sx + sr * 0.55, sy - sr * 0.25, sr * 0.72, 0, Math.PI * 2);
        ctx.arc(sx - sr * 0.5, sy - sr * 0.15, sr * 0.68, 0, Math.PI * 2);
        ctx.fill();
      }

      // Layer 2: 14 Overlapping Buoyancy-Driven Bezier Flame Tongues (4-Stop Temperature Color Ramp!)
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 14; k++) {
        const frac = k / 13;
        const fx = bx + (tx - bx) * frac;
        const fy = by + (ty - by) * frac;
        // Buoyancy upward stretch + multi-frequency organic sway
        const wave1 = Math.sin(t * 17 + k * 1.45);
        const wave2 = Math.cos(t * 26 - k * 2.15);
        const hBase = (24 + frac * 22 + wave1 * 10 + wave2 * 6) * fi;
        const sway1 = wave1 * 11 + wave2 * 5;
        const sway2 = -wave2 * 14 + dir * -6;
        const baseW = (6.5 + (1 - Math.abs(frac - 0.55)) * 5.5) * fi;

        // Stop 1: Deep crimson outer envelope (#B91C1C)
        ctx.globalAlpha = 0.62 * fi;
        ctx.fillStyle = '#B91C1C';
        ctx.beginPath();
        ctx.moveTo(fx - baseW, fy);
        ctx.bezierCurveTo(fx - baseW * 1.1 + sway1 * 0.4, fy - hBase * 0.55, fx + sway2 * 0.6, fy - hBase * 1.15, fx + sway2, fy - hBase * 1.65);
        ctx.bezierCurveTo(fx + baseW * 0.9 + sway1 * 0.5, fy - hBase * 0.95, fx + baseW * 1.1, fy - hBase * 0.35, fx + baseW, fy);
        ctx.closePath();
        ctx.fill();

        // Stop 2: Blazing orange mid body (#F97316)
        ctx.globalAlpha = 0.78 * fi;
        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.moveTo(fx - baseW * 0.68, fy);
        ctx.bezierCurveTo(fx - baseW * 0.7 + sway1 * 0.35, fy - hBase * 0.45, fx + sway2 * 0.4, fy - hBase * 0.85, fx + sway2 * 0.65, fy - hBase * 1.18);
        ctx.bezierCurveTo(fx + baseW * 0.6 + sway1 * 0.3, fy - hBase * 0.62, fx + baseW * 0.7, fy - hBase * 0.25, fx + baseW * 0.68, fy);
        ctx.closePath();
        ctx.fill();

        // Stop 3: Bright yellow inner tongue (#FDE047)
        ctx.globalAlpha = 0.86 * fi;
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.moveTo(fx - baseW * 0.36, fy);
        ctx.quadraticCurveTo(fx + sway1 * 0.25, fy - hBase * 0.55, fx + sway2 * 0.35, fy - hBase * 0.72);
        ctx.quadraticCurveTo(fx + baseW * 0.35, fy - hBase * 0.3, fx + baseW * 0.36, fy);
        ctx.closePath();
        ctx.fill();
      }

      // Stop 4: Continuous White-Hot Blade Spine Core (#FFFBEB)
      ctx.globalAlpha = 0.94 * fi;
      ctx.strokeStyle = '#FFFBEB';
      ctx.lineWidth = 4.2 * fi;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      // Layer 3: Detached Licking Flame Wisps & Curl-Drifting Cooling Embers
      for (let e = 0; e < 12; e++) {
        const life = ((t * 1.45 + seededNoise(e, 101)) % 1);
        const frac = seededNoise(e, 113);
        const ex0 = bx + (tx - bx) * frac + Math.sin(t * 7 + e * 2.3) * (16 + life * 22);
        const ey0 = by + (ty - by) * frac - (24 + life * 88) * fi;
        const fade = Math.sin(life * Math.PI) * fi;
        if (e < 5) {
          // Detached licking flame wisp
          const wH = (12 + (1 - life) * 14) * fi;
          ctx.globalAlpha = 0.68 * fade;
          ctx.fillStyle = life < 0.45 ? '#F97316' : '#DC2626';
          ctx.beginPath();
          ctx.moveTo(ex0 - 3.5, ey0);
          ctx.quadraticCurveTo(ex0 + Math.sin(t * 14 + e) * 6, ey0 - wH * 0.6, ex0, ey0 - wH);
          ctx.quadraticCurveTo(ex0 + 4, ey0 - wH * 0.4, ex0 + 3.5, ey0);
          ctx.fill();
        } else {
          // Curl-drifting cooling ember (white -> orange -> deep crimson)
          ctx.globalAlpha = 0.92 * fade;
          ctx.fillStyle = life < 0.3 ? '#FFFBEB' : life < 0.65 ? '#FB923C' : '#DC2626';
          ctx.beginPath();
          ctx.arc(ex0, ey0, (1.4 + (1 - life) * 2.0) * fi, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 6. 220-deg TAPERED CALLIGRAPHIC BLAZING CLEAVE RIBBON (ZERO uniform ctx.arc strokes!)
    if (ex.phase === 'flame_cleave') {
      const p = owner.crimsonWallExecTimer;
      if (p >= 0.36 && p <= 0.94) {
        const aAlpha = Math.sin(((p - 0.36) / 0.58) * Math.PI);
        const cx = ex.targetWallX - dir * 32;
        const cy = opp.y - 34;
        ctx.save();
        ctx.translate(cx, cy);
        if (dir === -1) ctx.scale(-1, 1);
        ctx.globalCompositeOperation = 'lighter';

        const drawTaperedCrescent = (
          startA: number,
          endA: number,
          radius: number,
          maxThick: number,
          fill: string,
          alpha: number,
          jagAmp: number
        ) => {
          const steps = 26;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = fill;
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const ang = startA + (endA - startA) * u;
            const env = Math.sin(u * Math.PI);
            const jag = jagAmp > 0 ? Math.sin(u * 29 + t * 24) * jagAmp * env : 0;
            const rOut = radius + (maxThick * 0.65) * env + jag;
            const px = Math.cos(ang) * rOut;
            const py = Math.sin(ang) * rOut;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          for (let i = steps; i >= 0; i--) {
            const u = i / steps;
            const ang = startA + (endA - startA) * u;
            const env = Math.sin(u * Math.PI);
            const rIn = radius - (maxThick * 0.35) * env;
            ctx.lineTo(Math.cos(ang) * rIn, Math.sin(ang) * rIn);
          }
          ctx.closePath();
          ctx.fill();
        };

        // Layered tapered fire-and-blood crescent (crimson outer flame -> blazing orange -> white-hot razor edge!)
        drawTaperedCrescent(-2.55, 0.92, 118, 44, '#DC2626', aAlpha * 0.84, 9);
        drawTaperedCrescent(-2.42, 0.88, 121, 24, '#F97316', aAlpha * 0.92, 4);
        drawTaperedCrescent(-2.22, 0.82, 124, 9, '#FFFBEB', aAlpha, 0);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawCrimsonWallExecLetterbox(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    sim: DojoSimulation
  ): void {
    const ex = sim.crimsonWallExec;
    const owner = ex.ownerSlot === 'player' ? sim.player : sim.dummy;
    const p = owner.crimsonWallExecTimer;
    const barEase =
      ex.phase === 'chest_impale'
        ? Math.min(1, p * 3.0)
        : ex.phase === 'flame_cleave' && p > 0.78
        ? Math.max(0, 1 - (p - 0.78) / 0.22)
        : 1;
    const barH = Math.round(52 * barEase);

    ctx.save();
    // Dark crimson cinema tension vignette
    const vig = ctx.createRadialGradient(
      viewW * 0.5,
      viewH * 0.5,
      Math.min(viewW, viewH) * 0.25,
      viewW * 0.5,
      viewH * 0.5,
      Math.max(viewW, viewH) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(45, 4, 12, ${(0.56 * barEase).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, viewW, viewH);

    // Radial anime speed-lines during yank_slowmo & flame_cleave
    if (ex.phase === 'yank_slowmo' || ex.phase === 'flame_cleave') {
      const cx = viewW * 0.5;
      const cy = viewH * 0.5;
      const maxR = Math.hypot(cx, cy);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2 + Math.sin(sim.worldTime * 18 + i * 2.7) * 0.03;
        const innerR = maxR * (0.48 + ((i * 29) % 17) * 0.015);
        ctx.globalAlpha = (ex.phase === 'flame_cleave' ? 0.34 : 0.2) * barEase;
        ctx.strokeStyle = i % 3 === 0 ? '#FEF08A' : '#FF1F44';
        ctx.lineWidth = i % 4 === 0 ? 2.6 : 1.4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
        ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Cinematic black letterbox bars with crimson trim
    ctx.fillStyle = '#050203';
    ctx.fillRect(0, 0, viewW, barH);
    ctx.fillRect(0, viewH - barH, viewW, barH);
    if (barH > 4) {
      ctx.fillStyle = 'rgba(255, 31, 68, 0.78)';
      ctx.fillRect(0, barH - 1.5, viewW, 1.5);
      ctx.fillRect(0, viewH - barH, viewW, 1.5);
    }
    ctx.restore();
  }

  private drawCutsceneWorldBackdrop(ctx: CanvasRenderingContext2D, sim: DojoSimulation): void {
    const fighterId = sim.awakeningCutsceneFighterId;
    if (!fighterId) return;
    const actor = sim.awakeningCutsceneSlot === 'opponent' ? sim.dummy : sim.player;
    const elapsed = sim.awakeningCutsceneElapsed;
    const stage = sim.awakeningCutsceneStage;

    ctx.save();

    if (fighterId === 'crimson') {
      // ENHANCED PAINTERLY BLOOD MOON AWAKENING (v2.4.0): Atmospheric Crimson Sky, Cratered Sumi-e Blood Moon,
      // Backlit Ink Clouds, Volumetric Moonlight Shafts, Floor Mist, Panting Breath & "XOẸT!" Unsheathe Flash!
      const revealT = Math.min(1, Math.max(0, (elapsed - 0.25) / 1.35));
      const easeReveal = 1 - Math.pow(1 - revealT, 3);

      // 1. Deep twilight-crimson nocturnal sky gradient
      const skyGrad = ctx.createLinearGradient(0, -240, 0, ARENA.FLOOR_Y + 80);
      skyGrad.addColorStop(0, `rgba(7, 2, 5, ${(0.88 + easeReveal * 0.08).toFixed(3)})`);
      skyGrad.addColorStop(0.55, `rgba(26, 4, 11, ${(0.78 + easeReveal * 0.14).toFixed(3)})`);
      skyGrad.addColorStop(1, `rgba(48, 7, 16, ${(0.72 + easeReveal * 0.2).toFixed(3)})`);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);

      const moonX = actor.x + actor.facing * 42;
      const moonY = ARENA.FLOOR_Y - 255 + (1 - easeReveal) * 44;
      const moonR = 128 + easeReveal * 18;

      if (easeReveal > 0.01) {
        // 2. Multi-layer atmospheric crimson corona bloom behind the Blood Moon
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const outerHalo = ctx.createRadialGradient(moonX, moonY, moonR * 0.55, moonX, moonY, moonR * 2.85);
        outerHalo.addColorStop(0, `rgba(220, 38, 38, ${(0.42 * easeReveal).toFixed(3)})`);
        outerHalo.addColorStop(0.42, `rgba(153, 27, 27, ${(0.22 * easeReveal).toFixed(3)})`);
        outerHalo.addColorStop(1, 'rgba(60, 5, 12, 0)');
        ctx.fillStyle = outerHalo;
        ctx.beginPath();
        ctx.arc(moonX, moonY, moonR * 2.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 3. Painterly Blood Moon disc with shaded lunar maria & warm glowing rim (NO flat geometric circle!)
        ctx.save();
        ctx.globalAlpha = easeReveal * 0.96;
        ctx.beginPath();
        ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
        ctx.clip();

        const moonGrad = ctx.createRadialGradient(
          moonX - moonR * 0.28,
          moonY - moonR * 0.26,
          moonR * 0.08,
          moonX,
          moonY,
          moonR * 1.05
        );
        moonGrad.addColorStop(0, '#FCA5A5');
        moonGrad.addColorStop(0.28, '#EF4444');
        moonGrad.addColorStop(0.68, '#B91C1C');
        moonGrad.addColorStop(1, '#450A0A');
        ctx.fillStyle = moonGrad;
        ctx.fillRect(moonX - moonR - 2, moonY - moonR - 2, moonR * 2 + 4, moonR * 2 + 4);

        // Organic sumi-e lunar maria / crater ink shadows
        const maria = [
          { dx: -0.32, dy: -0.18, rx: 0.34, ry: 0.24, rot: -0.35, a: 0.34 },
          { dx: 0.24, dy: -0.28, rx: 0.28, ry: 0.19, rot: 0.42, a: 0.28 },
          { dx: 0.16, dy: 0.22, rx: 0.42, ry: 0.28, rot: -0.22, a: 0.36 },
          { dx: -0.22, dy: 0.36, rx: 0.26, ry: 0.18, rot: 0.28, a: 0.26 },
          { dx: -0.02, dy: 0.02, rx: 0.22, ry: 0.16, rot: 0.65, a: 0.22 },
          { dx: 0.42, dy: -0.02, rx: 0.2, ry: 0.26, rot: -0.15, a: 0.3 },
        ];
        for (const m of maria) {
          ctx.save();
          ctx.translate(moonX + m.dx * moonR, moonY + m.dy * moonR);
          ctx.rotate(m.rot);
          const cg = ctx.createRadialGradient(0, 0, moonR * 0.02, 0, 0, moonR * Math.max(m.rx, m.ry));
          cg.addColorStop(0, `rgba(42, 6, 12, ${m.a})`);
          cg.addColorStop(0.65, `rgba(69, 10, 18, ${(m.a * 0.55).toFixed(3)})`);
          cg.addColorStop(1, 'rgba(69, 10, 18, 0)');
          ctx.fillStyle = cg;
          ctx.scale(m.rx / Math.max(m.rx, m.ry), m.ry / Math.max(m.rx, m.ry));
          ctx.beginPath();
          ctx.arc(0, 0, moonR * Math.max(m.rx, m.ry), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();

        // Crisp illuminated lunar rim crescent
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = easeReveal * 0.62;
        ctx.strokeStyle = '#FECACA';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(moonX, moonY, moonR - 1.5, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
        ctx.restore();

        // 4. Volumetric crimson moonlight shafts slanting down onto Crimson
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let s = 0; s < 3; s++) {
          const sx = moonX + (s - 1) * 95;
          const beam = ctx.createLinearGradient(sx, moonY, actor.x + (s - 1) * 70, ARENA.FLOOR_Y);
          beam.addColorStop(0, `rgba(255, 42, 75, ${(0.09 * easeReveal).toFixed(3)})`);
          beam.addColorStop(1, 'rgba(255, 42, 75, 0)');
          ctx.fillStyle = beam;
          ctx.beginPath();
          ctx.moveTo(sx - 35, moonY);
          ctx.lineTo(sx + 35, moonY);
          ctx.lineTo(actor.x + (s - 1) * 110 + 105, ARENA.FLOOR_Y + 12);
          ctx.lineTo(actor.x + (s - 1) * 110 - 85, ARENA.FLOOR_Y + 12);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        // 5. Layered drifting sumi-e ink clouds crossing the Blood Moon with crimson backlit edges
        const drawInkCloud = (cx: number, cy: number, scaleX: number, scaleY: number, alpha: number) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(scaleX, scaleY);
          ctx.globalAlpha = alpha * easeReveal;
          ctx.fillStyle = '#0D0306';
          ctx.beginPath();
          ctx.moveTo(-120, 14);
          ctx.bezierCurveTo(-95, -26, -42, -32, -8, -14);
          ctx.bezierCurveTo(22, -38, 78, -28, 118, 6);
          ctx.bezierCurveTo(138, 18, 92, 26, 44, 20);
          ctx.bezierCurveTo(6, 28, -68, 28, -120, 14);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 68, 96, 0.36)';
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.restore();
        };
        const drift = elapsed * 24;
        drawInkCloud(moonX - 150 + drift * 0.9, moonY + 42, 1.35, 0.85, 0.84);
        drawInkCloud(moonX + 125 - drift * 0.75, moonY - 54, 1.15, 0.7, 0.72);
        drawInkCloud(moonX + 35 + drift * 0.55, moonY + 86, 1.65, 0.65, 0.78);

        // 6. Low-lying crimson floor mist blending seamlessly into the dojo floor
        const mistGrad = ctx.createLinearGradient(0, ARENA.FLOOR_Y - 82, 0, ARENA.FLOOR_Y + 36);
        mistGrad.addColorStop(0, 'rgba(30, 5, 12, 0)');
        mistGrad.addColorStop(0.65, `rgba(68, 10, 22, ${(0.42 * easeReveal).toFixed(3)})`);
        mistGrad.addColorStop(1, `rgba(12, 3, 6, ${(0.88 * easeReveal).toFixed(3)})`);
        ctx.fillStyle = mistGrad;
        ctx.fillRect(-440, ARENA.FLOOR_Y - 82, ARENA.WIDTH + 880, 130);
      }

      // Drifting crimson embers & ash particles floating across the battlefield memory
      if (easeReveal > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 22; i++) {
          const seed = i * 37.13;
          const ex = actor.x + ((seededNoise(i, 1) - 0.5) * 1050) + Math.sin(sim.worldTime * 1.4 + seed) * 24;
          const ey = ARENA.FLOOR_Y - 12 - ((sim.worldTime * (36 + (i % 5) * 14) + seed * 19) % 440);
          const r = 1.6 + (i % 3) * 1.1;
          ctx.globalAlpha = easeReveal * (0.45 + 0.35 * Math.sin(sim.worldTime * 6 + seed));
          ctx.fillStyle = i % 3 === 0 ? '#FEF08A' : i % 2 === 0 ? '#FB923C' : '#FF2A4B';
          ctx.beginPath();
          ctx.arc(ex, ey, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Act I (0.38s-1.68s): Visible white panting breath puffs exhaling from Crimson while kneeling
      if (elapsed >= 0.38 && elapsed <= 1.68) {
        const cycle = ((elapsed - 0.38) * 1.4) % 1;
        const puffAlpha = Math.sin(cycle * Math.PI) * 0.52;
        const mouthX = actor.x + actor.facing * (24 + cycle * 32);
        const mouthY = ARENA.FLOOR_Y - 46 - cycle * 14;
        ctx.save();
        ctx.globalAlpha = puffAlpha;
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.ellipse(mouthX, mouthY, 8 + cycle * 16, 4 + cycle * 9, actor.facing * -0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = puffAlpha * 0.65;
        ctx.beginPath();
        ctx.ellipse(mouthX + actor.facing * 10, mouthY - 5, 6 + cycle * 12, 3.5 + cycle * 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Act II (2.75s-3.18s): Crisp steel star-glint on the katana hilt right before drawing
      if (elapsed >= 2.75 && elapsed < 3.22) {
        const gT = Math.sin(((elapsed - 2.75) / 0.47) * Math.PI);
        const gx = actor.x + actor.facing * 14;
        const gy = ARENA.FLOOR_Y - 42;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, gT * 1.2);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(gx - 34 * gT, gy);
        ctx.lineTo(gx + 34 * gT, gy);
        ctx.moveTo(gx, gy - 34 * gT);
        ctx.lineTo(gx, gy + 34 * gT);
        ctx.stroke();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(gx, gy, 7 * gT, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Act III (3.20s-3.85s): Explosive razor-sharp "XOẸT!" horizontal unsheathe flash tearing across the war sky!
      if (stage === 3 && elapsed >= 3.20 && elapsed <= 3.90) {
        const slashT = (elapsed - 3.20) / 0.70;
        const alpha = Math.pow(1 - slashT, 1.4);
        const reach = 120 + Math.min(1, slashT * 4.5) * 680;
        const sy = ARENA.FLOOR_Y - 62;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Outer crimson bloom ribbon
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = '#FF1F44';
        ctx.lineWidth = 28 * alpha + 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(actor.x - actor.facing * reach * 0.65, sy + 24);
        ctx.lineTo(actor.x + actor.facing * reach, sy - 38);
        ctx.stroke();
        // Razor-white hot steel core
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 10 * alpha + 1.5;
        ctx.beginPath();
        ctx.moveTo(actor.x - actor.facing * reach * 0.6, sy + 22);
        ctx.lineTo(actor.x + actor.facing * reach * 0.96, sy - 35);
        ctx.stroke();
        ctx.restore();
      }
    } else if (fighterId === 'azure') {
      // P1B OVERHAUL: Atmospheric dark ink-sky backdrop only (NO premature Ult coils, NO green worm rising from floor!)
      const darken = Math.min(0.78, 0.35 + elapsed * 0.14);
      ctx.fillStyle = `rgba(3, 10, 20, ${darken.toFixed(3)})`;
      ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);
    } else if (fighterId === 'void') {
      // Abyssal Eclipse Sovereign: arena lights snuff out into pitch darkness + lunar eclipse halo + space-tear
      const blackout = Math.min(0.95, 0.55 + elapsed * 0.42);
      ctx.fillStyle = `rgba(2, 1, 6, ${blackout.toFixed(3)})`;
      ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);

      const ex = actor.x;
      const ey = actor.y - 68;
      const haloR = stage >= 2 ? 128 : 96;

      // Dark Eclipse disc with blazing violet-crimson corona behind levitating Reaper
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = '#7E22CE';
      ctx.beginPath();
      ctx.arc(ex, ey, haloR * 1.38, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#E11D48';
      ctx.lineWidth = stage >= 2 ? 7 : 4;
      ctx.beginPath();
      ctx.arc(ex, ey, haloR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = '#F5D0FE';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ex, ey, haloR - 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#030106';
      ctx.beginPath();
      ctx.arc(ex, ey, haloR - 5, 0, Math.PI * 2);
      ctx.fill();

      // Act III finger-snap lingering diagonal white-violet space-tear rift
      if (stage === 3) {
        const tearT = Math.min(1, (elapsed - 3.2) / 0.35);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.92 * tearT;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(ex - 420 * tearT, ey - 210 * tearT);
        ctx.lineTo(ex - 40, ey - 18);
        ctx.lineTo(ex + 30, ey + 14);
        ctx.lineTo(ex + 420 * tearT, ey + 210 * tearT);
        ctx.stroke();

        ctx.strokeStyle = '#C084FC';
        ctx.lineWidth = 18;
        ctx.globalAlpha = 0.42 * tearT;
        ctx.stroke();
        ctx.restore();
      }
    } else if (fighterId === 'tdl') {
      // The Virabot Lord (5.0s): Act I (0-1.8s) Wrist Overload & Binary Glitch Lightning -> Act II (1.8-3.5s) Virabot Swarm Forging Vira-Blade -> Act III (3.5-5.0s) Camera-Lens Slash
      const darken = Math.min(0.92, 0.56 + elapsed * 0.14);
      ctx.fillStyle = `rgba(6, 1, 3, ${darken.toFixed(3)})`;
      ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);

      const actorPose = sim.awakeningCutsceneSlot === 'opponent' ? sim.dummyPose : sim.playerPose;
      const wristX = actorPose.elbowR.x + (actorPose.handR.x - actorPose.elbowR.x) * 0.68;
      const wristY = actorPose.elbowR.y + (actorPose.handR.y - actorPose.elbowR.y) * 0.68;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Digital glitch grid scanlines across dark arena backdrop
      const scanStep = Math.floor(sim.worldTime * 16);
      ctx.fillStyle = '#FF1744';
      for (let i = 0; i < 8; i++) {
        const ny = seededNoise(scanStep + i * 7, 1);
        const nx = seededNoise(scanStep + i * 13, 2);
        const bw = 46 + seededNoise(i, 3) * 180;
        const bh = 2 + (i % 3) * 1.5;
        ctx.globalAlpha = stage === 1 ? 0.24 : 0.34;
        ctx.fillRect(actor.x + (nx - 0.5) * 720, ARENA.FLOOR_Y - 40 - ny * 360, bw, bh);
      }

      if (stage === 1) {
        // Act I (0.0s - 1.8s): Virabot Wristband Overload Target Ring + Jagged Red Binary Lightning
        const overload = Math.min(1, elapsed / 1.6);
        const pulse = 0.85 + Math.sin(sim.worldTime * 32) * 0.15;

        // Concentric pulsing red digital overload rings centered on right wrist
        ctx.globalAlpha = 0.55 * overload;
        ctx.strokeStyle = '#FF1744';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(wristX, wristY, (22 + overload * 34) * pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = '#FFE4E6';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(wristX, wristY, 14 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        // Jagged red binary glitch lightning arcing outward from right wrist
        const boltCount = 5;
        for (let b = 0; b < boltCount; b++) {
          const baseAng = (b / boltCount) * Math.PI * 2 + Math.sin(sim.worldTime * 7 + b) * 0.35;
          const reach = 135 + overload * 210;
          ctx.strokeStyle = b % 2 === 0 ? '#FF1744' : '#FF5252';
          ctx.globalAlpha = 0.72 + Math.sin(sim.worldTime * 38 + b) * 0.22;
          ctx.lineWidth = b % 2 === 0 ? 3.8 : 2.2;
          ctx.beginPath();
          ctx.moveTo(wristX, wristY);
          for (let seg = 1; seg <= 6; seg++) {
            const f = seg / 6;
            const perp = (seededNoise(Math.floor(sim.worldTime * 26) + b * 17, seg) - 0.5) * 44;
            const px = wristX + Math.cos(baseAng) * reach * f - Math.sin(baseAng) * perp;
            const py = wristY + Math.sin(baseAng) * reach * f + Math.cos(baseAng) * perp;
            ctx.lineTo(px, py);
          }
          ctx.stroke();
        }

        // Crisp binary telemetry codes pulsing in world space around wrist overload
        ctx.font = '700 13px monospace';
        ctx.textAlign = 'center';
        const codes = ['0101', '1011', 'VIRA', '0010', 'ERR!'];
        for (let c = 0; c < codes.length; c++) {
          const a = sim.worldTime * 2.4 + (c / codes.length) * Math.PI * 2;
          const r = 68 + (c % 2) * 32;
          ctx.globalAlpha = 0.55 + Math.sin(sim.worldTime * 20 + c) * 0.25;
          ctx.fillStyle = c % 2 === 0 ? '#FF1744' : '#FDA4AF';
          ctx.fillText(codes[c], wristX + Math.cos(a) * r, wristY + Math.sin(a) * r);
        }
      } else if (stage === 2) {
        // Act II (1.8s - 3.5s): 14 Red Virabot Spiders spiraling radially into TDL's forearm forging the Crimson Vira-Blade + Red-Black Flames!
        const forgeT = Math.min(1, (elapsed - 1.8) / 1.55);

        // Tight layered crimson energy core + radiating jagged digital rays (zero flat disc edge)
        ctx.fillStyle = '#B91C1C';
        ctx.globalAlpha = 0.08 + forgeT * 0.08;
        ctx.beginPath();
        ctx.arc(actor.x, actor.y - 58, 96 + forgeT * 28, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FF1744';
        ctx.globalAlpha = 0.14 + forgeT * 0.10;
        ctx.beginPath();
        ctx.arc(actor.x, actor.y - 58, 52 + forgeT * 18, 0, Math.PI * 2);
        ctx.fill();

        // Radiating crimson glitch-forge energy spikes behind TDL
        for (let rIdx = 0; rIdx < 8; rIdx++) {
          const rayAng = (rIdx / 8) * Math.PI * 2 + sim.worldTime * 0.9;
          const rayLen = 88 + forgeT * 78 + (rIdx % 2) * 34;
          ctx.strokeStyle = rIdx % 2 === 0 ? '#FF1744' : '#FCA5A5';
          ctx.globalAlpha = 0.34 + forgeT * 0.28;
          ctx.lineWidth = rIdx % 2 === 0 ? 3.2 : 1.8;
          ctx.beginPath();
          ctx.moveTo(actor.x + Math.cos(rayAng) * 24, actor.y - 58 + Math.sin(rayAng) * 24);
          ctx.lineTo(actor.x + Math.cos(rayAng) * rayLen, actor.y - 58 + Math.sin(rayAng) * rayLen);
          ctx.stroke();
        }

        // Contracting crimson Virabot forge ring around right forearm
        ctx.globalAlpha = 0.58;
        ctx.strokeStyle = '#FF1744';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(wristX, wristY, 118 * (1 - forgeT * 0.65), 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = '#FFE4E6';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(wristX, wristY, 142 * (1 - forgeT * 0.55), 0, Math.PI * 2);
        ctx.stroke();

        // Swirling swarm of 14 Virabots converging into right forearm
        for (let i = 0; i < 14; i++) {
          const spiderProg = Math.min(1, Math.max(0, forgeT * 1.35 - (i % 5) * 0.1));
          const rad = (1 - spiderProg) * (190 + (i % 3) * 55) + 12;
          const ang = (i / 14) * Math.PI * 2 + forgeT * 5.8;
          const sx = wristX + Math.cos(ang) * rad;
          const sy = wristY + Math.sin(ang) * rad * 0.78;
          const legWiggle = Math.sin(sim.worldTime * 36 + i * 2) * 3;

          ctx.globalAlpha = 0.92 * (1 - spiderProg * 0.35);
          ctx.strokeStyle = '#FF1744';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let leg = -1; leg <= 1; leg++) {
            const ly = leg * 4;
            ctx.moveTo(sx - 3, sy + ly);
            ctx.lineTo(sx - 11, sy + ly * 1.4 + legWiggle);
            ctx.moveTo(sx + 3, sy + ly);
            ctx.lineTo(sx + 11, sy + ly * 1.4 - legWiggle);
          }
          ctx.stroke();

          ctx.fillStyle = '#FFE4E6';
          ctx.beginPath();
          ctx.moveTo(sx, sy - 4.5);
          ctx.lineTo(sx + 4.5, sy);
          ctx.lineTo(sx, sy + 4.5);
          ctx.lineTo(sx - 4.5, sy);
          ctx.closePath();
          ctx.fill();
        }
      } else if (stage === 3) {
        // Act III (3.5s - 5.0s): Massive crimson lens-slash pressure ring & surging digital aura
        const slashT = Math.min(1, Math.max(0, (elapsed - 3.6) / 0.85));
        ctx.globalAlpha = (1 - slashT) * 0.88;
        ctx.strokeStyle = '#FF1744';
        ctx.lineWidth = 10 * (1 - slashT) + 2;
        ctx.beginPath();
        ctx.ellipse(actor.x, ARENA.FLOOR_Y - 10, 75 + slashT * 490, 24 + slashT * 105, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Diagonal crimson lens-cleave flash streak right at slash apex
        if (elapsed >= 3.6 && elapsed <= 4.15) {
          const streakFade = Math.max(0, 1 - (elapsed - 3.6) / 0.55);
          ctx.globalAlpha = streakFade * 0.95;
          ctx.strokeStyle = '#FF1744';
          ctx.lineWidth = 22 * streakFade;
          ctx.beginPath();
          ctx.moveTo(actor.x - 520, actor.y - 310);
          ctx.lineTo(actor.x + 520, actor.y + 180);
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 6 * streakFade;
          ctx.stroke();
        }
      }

      ctx.restore();
    } else if (fighterId === 'american') {
      // DEMOCRACY BREATHING: FULL AUTO — Unskippable 15.0s 5-Act World Spectacle!
      this.drawAmericanCutsceneWorld(ctx, actor, elapsed, sim);
    } else if (fighterId === 'strength') {
      // ADRENALINE OVERDRIVE — Unskippable 10.0s 3-Act World Spectacle!
      this.drawStrengthCutsceneWorld(ctx, actor, elapsed, sim);
    } else if (fighterId === 'realman') {
      // UNBOTHERED GIGACHAD — Unskippable 8.0s 3-Act World Spectacle!
      this.drawRealManCutsceneWorld(ctx, actor, elapsed, sim);
    } else if (fighterId === 'admin') {
      // SUDO ROOT ACCESS (5.0s): Act I (0-1.6s) 6 Spiraling Terminal Windows -> Act II (1.6-3.4s) Shattering Emerald Chains + White-Emerald Shift -> Act III (3.4-5.0s) Giant [EXECUTE] Key Slam + Floor Shockwave
      const darken = Math.min(0.9, 0.54 + elapsed * 0.14);
      ctx.fillStyle = `rgba(2, 11, 7, ${darken.toFixed(3)})`;
      ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);

      // Subtle scrolling emerald Matrix columns in background
      ctx.save();
      ctx.font = '700 12px monospace';
      ctx.textAlign = 'center';
      const cols = 14;
      const glyphs = ['0', '1', 'A', 'F', '>', '_', 'X', 'E'];
      for (let c = 0; c < cols; c++) {
        const cx = actor.x + (c - (cols - 1) * 0.5) * 62;
        const speed = 120 + (c % 4) * 45;
        const baseOff = (sim.worldTime * speed + c * 57) % 360;
        for (let r = 0; r < 5; r++) {
          const gy = ARENA.FLOOR_Y - 380 + ((baseOff + r * 72) % 360);
          ctx.fillStyle = r === 0 ? '#A7F3D0' : '#00FF66';
          ctx.globalAlpha = r === 0 ? 0.42 : 0.2;
          ctx.fillText(glyphs[(Math.floor(sim.worldTime * 10) + c * 3 + r) % glyphs.length], cx, gy);
        }
      }
      ctx.restore();

      if (stage === 1) {
        // Act I (0.0s - 1.6s): 6 spiraling translucent dark-glass Terminal windows popping open around The Admin
        const winSpecs = [
          { ang: -2.42, rad: 158, w: 154, h: 66, delay: 0.05, title: 'tty0 :: sudo', lines: ['> SUDO GRANT_ROOT', '> AUTH_TOKEN: 0xFF'] },
          { ang: -0.92, rad: 162, w: 166, h: 68, delay: 0.24, title: 'core :: clock', lines: ['> OVERCLOCKING_CORE...', '> CPU_FREQ: 9999MHz'] },
          { ang: -3.02, rad: 185, w: 150, h: 62, delay: 0.46, title: 'sys :: mount', lines: ['> MOUNT /DEV/ARENA', '> HOOK_PHYSICS: OK'] },
          { ang: -1.62, rad: 188, w: 158, h: 64, delay: 0.68, title: 'net :: kernel', lines: ['> LOAD data_blade.ko', '> CURSORS: ONLINE'] },
          { ang: -2.08, rad: 218, w: 156, h: 62, delay: 0.92, title: 'mem :: stack', lines: ['> LOCK_BLOCKS: KEEP', '> ZERO_DECAY: TRUE'] },
          { ang: -1.24, rad: 215, w: 164, h: 66, delay: 1.12, title: 'root :: exec', lines: ['> ROOT_PRIVILEGES:', '>   GRANTED [0x00]'] },
        ];
        for (let i = 0; i < winSpecs.length; i++) {
          const ws = winSpecs[i];
          if (elapsed < ws.delay) continue;
          const pop = Math.min(1, (elapsed - ws.delay) / 0.14);
          const orbitAng = ws.ang + (elapsed - ws.delay) * 0.22 * (i % 2 === 0 ? 1 : -1);
          const wx = actor.x + Math.cos(orbitAng) * ws.rad - ws.w * 0.5;
          const wy = actor.y - 68 + Math.sin(orbitAng) * ws.rad * 0.72 - ws.h * 0.5;
          ctx.save();
          ctx.translate(wx + ws.w * 0.5, wy + ws.h * 0.5);
          ctx.scale(0.65 + pop * 0.35, 0.45 + pop * 0.55);
          ctx.translate(-ws.w * 0.5, -ws.h * 0.5);

          ctx.fillStyle = 'rgba(4, 16, 10, 0.84)';
          ctx.fillRect(0, 0, ws.w, ws.h);
          ctx.strokeStyle = '#00FF66';
          ctx.lineWidth = 1.6;
          // Crisp corner brackets
          const br = 8;
          ctx.beginPath();
          ctx.moveTo(0, br); ctx.lineTo(0, 0); ctx.lineTo(br, 0);
          ctx.moveTo(ws.w - br, 0); ctx.lineTo(ws.w, 0); ctx.lineTo(ws.w, br);
          ctx.moveTo(0, ws.h - br); ctx.lineTo(0, ws.h); ctx.lineTo(br, ws.h);
          ctx.moveTo(ws.w - br, ws.h); ctx.lineTo(ws.w, ws.h); ctx.lineTo(ws.w, ws.h - br);
          ctx.stroke();

          ctx.fillStyle = 'rgba(0, 255, 102, 0.18)';
          ctx.fillRect(0, 0, ws.w, 14);
          ctx.fillStyle = '#A7F3D0';
          ctx.font = '700 8.5px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(ws.title, 6, 10);

          ctx.fillStyle = '#00FF66';
          ctx.font = '700 9.5px monospace';
          for (let li = 0; li < ws.lines.length; li++) {
            const revealChars = Math.min(
              ws.lines[li].length,
              Math.floor(Math.max(0, elapsed - ws.delay - li * 0.12) * 48)
            );
            ctx.fillText(ws.lines[li].slice(0, revealChars), 7, 29 + li * 16);
          }
          ctx.restore();
        }
      } else if (stage === 2) {
        // Act II (1.6s - 3.4s): Emerald lightning chains shatter outward around limbs + radiant white-emerald aura
        const shatterT = Math.min(1, Math.max(0, (elapsed - COMBAT_TUNING.ADMIN_AWAKENING_ACT1_END) / 1.55));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Radiant emerald energy core glow behind transforming white-emerald Admin
        ctx.fillStyle = '#059669';
        ctx.globalAlpha = 0.16 + shatterT * 0.14;
        ctx.beginPath();
        ctx.arc(actor.x, actor.y - 56, 86 + shatterT * 42, 0, Math.PI * 2);
        ctx.fill();

        // 6 shattering emerald lightning chain strands breaking outward
        for (let b = 0; b < 6; b++) {
          const ang = (b / 6) * Math.PI * 2 + 0.35;
          const burstDist = 30 + shatterT * 185;
          ctx.strokeStyle = b % 2 === 0 ? '#00FF66' : '#ECFDF5';
          ctx.globalAlpha = Math.max(0.2, 0.94 - shatterT * 0.42);
          ctx.lineWidth = b % 2 === 0 ? 3.5 : 2.2;
          ctx.beginPath();
          ctx.moveTo(actor.x + Math.cos(ang) * (20 + shatterT * 36), actor.y - 56 + Math.sin(ang) * (20 + shatterT * 36));
          for (let seg = 1; seg <= 5; seg++) {
            const f = seg / 5;
            const jit = (seededNoise(Math.floor(sim.worldTime * 22) + b * 11, seg) - 0.5) * 32;
            const px = actor.x + Math.cos(ang) * (20 + burstDist * f) - Math.sin(ang) * jit;
            const py = actor.y - 56 + Math.sin(ang) * (20 + burstDist * f) + Math.cos(ang) * jit;
            ctx.lineTo(px, py);
          }
          ctx.stroke();

          // Flying broken emerald chain-link rects
          const lx = actor.x + Math.cos(ang) * (48 + shatterT * 165);
          const ly = actor.y - 56 + Math.sin(ang) * (48 + shatterT * 145);
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(ang + shatterT * 3.5);
          ctx.strokeStyle = '#6EE7B7';
          ctx.lineWidth = 2;
          ctx.strokeRect(-7, -3.5, 14, 7);
          ctx.restore();
        }
        ctx.restore();
      } else if (stage === 3) {
        // Act III (3.4s - 5.0s): Giant floating [EXECUTE] key block + digital floor shockwave!
        const slamT = Math.min(1, Math.max(0, (elapsed - COMBAT_TUNING.ADMIN_AWAKENING_ACT2_END) / 0.45));
        const pressed = elapsed >= 3.85;
        const keyX = actor.x + actor.facing * 44;
        const keyY = ARENA.FLOOR_Y - (pressed ? 24 : 38);
        const keyW = 148;
        const keyH = 44;

        ctx.save();
        // Keycap body (3D mechanical key bevel)
        ctx.fillStyle = pressed ? 'rgba(0, 255, 102, 0.34)' : 'rgba(5, 22, 13, 0.9)';
        ctx.strokeStyle = pressed ? '#ECFDF5' : '#00FF66';
        ctx.lineWidth = pressed ? 3.2 : 2.4;
        ctx.fillRect(keyX - keyW * 0.5, keyY - keyH * 0.5, keyW, keyH);
        ctx.strokeRect(keyX - keyW * 0.5, keyY - keyH * 0.5, keyW, keyH);

        // Inner bevel rim
        ctx.strokeStyle = 'rgba(167, 243, 208, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(keyX - keyW * 0.5 + 5, keyY - keyH * 0.5 + 5, keyW - 10, keyH - 10);

        ctx.font = '800 18px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = pressed ? '#FFFFFF' : '#00FF66';
        ctx.fillText('[ EXECUTE ]', keyX, keyY + 1);

        // Digital emerald floor shockwave expanding after slam (elapsed >= 3.85)
        if (pressed) {
          const waveT = Math.min(1, (elapsed - 3.85) / 0.95);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = (1 - waveT) * 0.92;
          ctx.strokeStyle = '#00FF66';
          ctx.lineWidth = 9 * (1 - waveT) + 2;
          ctx.beginPath();
          ctx.ellipse(keyX, ARENA.FLOOR_Y - 6, 60 + waveT * 580, 18 + waveT * 88, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.globalAlpha = (1 - waveT) * 0.72;
          ctx.strokeStyle = '#ECFDF5';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(keyX, ARENA.FLOOR_Y - 6, 38 + waveT * 420, 12 + waveT * 62, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          // Hover pulse bracket around keycap before slam
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.45 * slamT;
          ctx.strokeStyle = '#00FF66';
          ctx.lineWidth = 2;
          ctx.strokeRect(keyX - keyW * 0.5 - 8, keyY - keyH * 0.5 - 8, keyW + 16, keyH + 16);
        }
        ctx.restore();
      }
    } else if (fighterId === 'horse') {
      // Horse 15.0s Awakening Cutscene ("THE REAL HORSE STANDS UP") World Backdrop
      const darken = Math.min(0.84, 0.42 + elapsed * 0.08);
      ctx.fillStyle = `rgba(10, 4, 6, ${darken.toFixed(3)})`;
      ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);

      const act1End = COMBAT_TUNING.HORSE_AWAKENING_ACT1_END;
      const act2End = COMBAT_TUNING.HORSE_AWAKENING_ACT2_END;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Dramatic vertical golden-crimson power pillar rising behind Horse
      const pillarW = elapsed < act1End ? 74 + (elapsed / act1End) * 44 : elapsed < act2End ? 118 : 184;
      const pillarAlpha = elapsed < act1End ? 0.14 + (elapsed / act1End) * 0.14 : elapsed < act2End ? 0.22 : 0.34;
      ctx.fillStyle = elapsed >= act2End ? '#F59E0B' : '#DC2626';
      ctx.globalAlpha = pillarAlpha;
      ctx.fillRect(actor.x - pillarW * 0.5, -240, pillarW, ARENA.FLOOR_Y + 240);

      // Rotating golden-crimson anime sunburst rays during Act III climax
      if (elapsed >= act2End) {
        const burstT = Math.min(1, (elapsed - act2End) / 1.8);
        const rayCount = 12;
        ctx.save();
        ctx.translate(actor.x, actor.y - 54);
        ctx.rotate(sim.worldTime * 0.45);
        for (let i = 0; i < rayCount; i++) {
          const ang = (i / rayCount) * Math.PI * 2;
          ctx.fillStyle = i % 2 === 0 ? '#F59E0B' : '#EF4444';
          ctx.globalAlpha = 0.14 * burstT;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 560 * burstT, ang, ang + 0.11);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Ground golden shockwave rings pulsing beneath hooves during Act I stand-up
      const ringPhase = (sim.worldTime * 1.4) % 1;
      ctx.strokeStyle = elapsed >= act2End ? '#FACC15' : '#EF4444';
      ctx.globalAlpha = (1 - ringPhase) * 0.55;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(actor.x, ARENA.FLOOR_Y - 4, 38 + ringPhase * 190, 9 + ringPhase * 34, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }


  private drawVoidShadowWings(
    ctx: CanvasRenderingContext2D,
    pose: SkeletonPose,
    facing: 1 | -1,
    unfurl: number,
    worldTime: number,
    isImpactFrame: boolean,
    impactColor: string
  ): void {
    const cx = pose.spine.x - facing * 4;
    const cy = pose.spine.y - 6;

    ctx.save();
    ctx.translate(cx, cy);

    const sides: Array<-1 | 1> = [-1, 1];
    for (const side of sides) {
      for (let p = 0; p < 3; p++) {
        const flutter = Math.sin(worldTime * 7.5 + p * 1.4 + side) * 6;
        const spanX = (54 + p * 26) * unfurl * side;
        const spanY = (-46 + p * 24 + flutter) * unfurl;
        const tipX = spanX * 1.24;
        const tipY = spanY + (p === 0 ? -18 : 14) * unfurl;

        if (!isImpactFrame) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.42 * unfurl;
          ctx.strokeStyle = p === 0 ? '#E11D48' : '#A855F7';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(spanX * 0.7, spanY - 16, tipX, tipY);
          ctx.stroke();
          ctx.restore();
        }

        ctx.fillStyle = isImpactFrame ? impactColor : '#0A0614';
        ctx.strokeStyle = isImpactFrame ? impactColor : p === 0 ? '#E11D48' : '#9333EA';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(spanX * 0.65, spanY - 14, tipX, tipY);
        ctx.lineTo(spanX * 0.86, spanY + 9 * unfurl);
        ctx.lineTo(spanX * 0.64, spanY + 3 * unfurl);
        ctx.lineTo(spanX * 0.56, spanY + 15 * unfurl);
        ctx.lineTo(spanX * 0.3, spanY + 5 * unfurl);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawTransformedExtras(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    pose: SkeletonPose,
    worldTime: number,
    isImpactFrame: boolean,
    impactColor: string
  ): void {
    if (fighter.fighterId === 'crimson') {
      // 1. Spectral Second Demon-Arm holding a Twin Odachi!
      const f = fighter.facing;
      const sway = Math.sin(worldTime * 9) * 8;
      const isSwinging =
        fighter.action === 'attack1' ||
        fighter.action === 'attack2' ||
        fighter.action === 'attack3' ||
        fighter.action === 'skill1';
      const shX = pose.shoulderL.x - f * 6;
      const shY = pose.shoulderL.y - 4;
      const elX = shX + f * (isSwinging ? 24 : -18);
      const elY = shY + (isSwinging ? -22 : -18) + sway * 0.4;
      const hdX = elX + f * (isSwinging ? 32 : 16);
      const hdY = elY + (isSwinging ? 14 : -14) + sway * 0.5;
      const bladeAngle = isSwinging
        ? f === 1
          ? 0.32
          : Math.PI - 0.32
        : f === 1
          ? -0.78
          : Math.PI + 0.78;
      const odachiLen = 88;
      const tipX = hdX + Math.cos(bladeAngle) * odachiLen;
      const tipY = hdY + Math.sin(bladeAngle) * odachiLen;

      ctx.save();
      if (!isImpactFrame) {
        ctx.globalCompositeOperation = 'lighter';
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Spectral demon arm silhouette
      ctx.strokeStyle = isImpactFrame ? impactColor : 'rgba(255, 42, 75, 0.78)';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(shX, shY);
      ctx.lineTo(elX, elY);
      ctx.lineTo(hdX, hdY);
      ctx.stroke();

      if (!isImpactFrame) {
        ctx.strokeStyle = 'rgba(254, 226, 226, 0.72)';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }

      // Spectral Twin Odachi tapered curved blade silhouette
      const midX = (hdX + tipX) * 0.5 - Math.sin(bladeAngle) * 8;
      const midY = (hdY + tipY) * 0.5 + Math.cos(bladeAngle) * 8;
      const bpx = -Math.sin(bladeAngle);
      const bpy = Math.cos(bladeAngle);
      ctx.fillStyle = isImpactFrame ? impactColor : '#FF1F44';
      ctx.beginPath();
      ctx.moveTo(hdX + bpx * 3.8, hdY + bpy * 3.8);
      ctx.quadraticCurveTo(midX + bpx * 4.2, midY + bpy * 4.2, tipX, tipY);
      ctx.quadraticCurveTo(midX - bpx * 1.4, midY - bpy * 1.4, hdX - bpx * 2.2, hdY - bpy * 2.2);
      ctx.closePath();
      ctx.fill();

      if (!isImpactFrame) {
        ctx.strokeStyle = '#FEF3C7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(hdX + bpx * 1.6, hdY + bpy * 1.6);
        ctx.quadraticCurveTo(midX + bpx * 2.2, midY + bpy * 2.2, tipX, tipY);
        ctx.stroke();
      }
      ctx.restore();

    } else if (fighter.fighterId === 'azure' && !isImpactFrame) {
      // Celestial Dragon Overdrive: blazing organic cyan qi-flames licking dynamically off fists & heels + meridian runes!
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const limbs = [pose.handR, pose.handL, pose.footR, pose.footL];
      for (let i = 0; i < limbs.length; i++) {
        const p = limbs[i];
        const flicker = Math.sin(worldTime * 26 + i * 2.1);
        const sway = Math.cos(worldTime * 22 + i * 1.7) * 5.5;
        const h1 = 22 + flicker * 5;
        const h2 = 15 - flicker * 4;

        // Outer cobalt-cyan organic qi flame tongue
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = '#0EA5E9';
        ctx.beginPath();
        ctx.moveTo(p.x - 7, p.y + 3);
        ctx.quadraticCurveTo(p.x - 8, p.y - h1 * 0.55, p.x + sway, p.y - h1);
        ctx.quadraticCurveTo(p.x + 8, p.y - h1 * 0.45, p.x + 7, p.y + 3);
        ctx.closePath();
        ctx.fill();

        // Secondary licking side flame wisp
        ctx.globalAlpha = 0.62;
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(p.x - 4.5, p.y + 1);
        ctx.quadraticCurveTo(p.x - 10, p.y - h2 * 0.65, p.x - 4 - sway * 0.6, p.y - h2 - 5);
        ctx.quadraticCurveTo(p.x + 2, p.y - h2 * 0.5, p.x + 4.5, p.y + 1);
        ctx.closePath();
        ctx.fill();

        // White-hot inner qi-flame filament
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#F0F9FF';
        ctx.beginPath();
        ctx.moveTo(p.x - 3, p.y + 1);
        ctx.quadraticCurveTo(p.x - 1, p.y - h1 * 0.4, p.x + sway * 0.45, p.y - h1 * 0.68);
        ctx.quadraticCurveTo(p.x + 2, p.y - h1 * 0.35, p.x + 3, p.y + 1);
        ctx.closePath();
        ctx.fill();
      }

      // 5 Floating Orbiting Meridian Runes around fighter torso
      const cx = pose.spine.x;
      const cy = pose.spine.y;
      for (let r = 0; r < 5; r++) {
        const ang = worldTime * 3.8 + (r / 5) * Math.PI * 2;
        const rx = cx + Math.cos(ang) * 44;
        const ry = cy + Math.sin(ang) * 18 - 6;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(worldTime * 4 + r);
        ctx.globalAlpha = 0.86;
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(6, 0);
        ctx.lineTo(0, 7);
        ctx.lineTo(-6, 0);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    } else if (fighter.fighterId === 'void' && !isImpactFrame) {
      // Abyssal Eclipse Sovereign persistent visuals: two tilted orbiting dark-matter rings around fighter!
      const cx = pose.spine.x;
      const cy = pose.spine.y - 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalCompositeOperation = 'lighter';

      const tilts = [0.34, -0.42];
      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.rotate(tilts[i] + Math.sin(worldTime * 2.5 + i) * 0.08);
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = i === 0 ? '#A855F7' : '#E11D48';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 56 + i * 8, 15 + i * 3, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Orbiting dark-matter bead
        const ba = worldTime * (i === 0 ? 5.2 : -4.4) + i * Math.PI;
        const bx = Math.cos(ba) * (56 + i * 8);
        const by = Math.sin(ba) * (15 + i * 3);
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#F5D0FE';
        ctx.beginPath();
        ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    } else if (fighter.fighterId === 'tdl' && !isImpactFrame) {
      // The Dark Lord (Awakened Vira-Blade Mode): Intense red-black digital flames + glitch aura + Vira-Core Cataclysm charge sphere!
      const cx = pose.spine.x;
      const cy = pose.spine.y;

      // 1. Sleek curved dark-crimson Bezier flame wisps & micro glitch embers (zero flat triangles!)
      ctx.save();
      for (let i = 0; i < 6; i++) {
        const phase = (worldTime * 3.4 + i * 0.29) % 1;
        const side = i % 2 === 0 ? 1 : -1;
        const baseSpread = side * (16 + (i % 3) * 10);
        const sway = Math.sin(worldTime * 16 + i * 2.1) * 7;
        const fx = cx + baseSpread + sway * phase;
        const fy = cy + 26 - phase * 86;
        const h = (1 - phase) * 26 + 8;
        const w = (1 - phase) * 5.2 + 1.5;

        ctx.globalAlpha = (1 - phase) * 0.58;
        ctx.fillStyle = i % 2 === 0 ? '#0A0204' : '#B91C1C';
        ctx.beginPath();
        ctx.moveTo(fx, fy + h * 0.45);
        ctx.quadraticCurveTo(fx - w * 1.4, fy - h * 0.1, fx + sway * 0.35, fy - h);
        ctx.quadraticCurveTo(fx + w * 1.15, fy - h * 0.15, fx, fy + h * 0.45);
        ctx.closePath();
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        const phase = (worldTime * 4.2 + i * 0.19) % 1;
        const fx = cx + (seededNoise(Math.floor(worldTime * 14) + i * 5, 1) - 0.5) * 64;
        const fy = cy + 28 - phase * 94;
        ctx.globalAlpha = (1 - phase) * 0.78;
        ctx.fillStyle = i % 2 === 0 ? '#FF0022' : '#FDA4AF';
        ctx.fillRect(fx - 2.5, fy - 1.5, i % 2 === 0 ? 5.5 : 3.2, i % 2 === 0 ? 2.2 : 3.8);
      }

      // 2. Pulsing dark-red Vira-Core Cataclysm charge orb between both raised Vira-Blades!
      if (fighter.action === 'skill2' && fighter.awakeningTimer > 0 && !fighter.cataclysmBeamFired) {
        const orbX = (pose.handR.x + pose.handL.x) * 0.5 + fighter.facing * 22;
        const orbY = (pose.handR.y + pose.handL.y) * 0.5 - 4;
        const chargeT = Math.min(1, fighter.actionTime / 0.28);
        const r = (14 + chargeT * 26) * (0.9 + Math.sin(worldTime * 44) * 0.1);

        ctx.globalAlpha = 0.45 + chargeT * 0.4;
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.arc(orbX, orbY, r * 1.65, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.92;
        ctx.strokeStyle = '#FF1744';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(orbX, orbY, r * 1.2, 0, Math.PI * 2);
        ctx.stroke();

        // Rotating square digital glitch containment frame around core
        ctx.save();
        ctx.translate(orbX, orbY);
        ctx.rotate(worldTime * 7.5);
        ctx.strokeStyle = '#FFE4E6';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(-r * 0.95, -r * 0.95, r * 1.9, r * 1.9);
        ctx.restore();

        // Pitch-black unstable singularity heart with white-red spark rim
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#080104';
        ctx.beginPath();
        ctx.arc(orbX, orbY, r * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FF1744';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.restore();
    } else if (fighter.fighterId === 'admin' && !isImpactFrame) {
      // The Admin (Awakened Root Access): Radiant emerald ground ring, rising filaments & DUAL floating mini-cursors!
      const fxBase = fighter.x;
      const fyBase = fighter.y;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Crisp energized emerald ground ring pulsing beneath his radiant white-emerald silhouette
      const ringPulse = 1 + Math.sin(worldTime * 9) * 0.08;
      ctx.strokeStyle = 'rgba(0, 255, 102, 0.58)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(fxBase, fyBase - 2, 34 * ringPulse, 7.5 * ringPulse, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle rising emerald energy wisps flanking the outside of his stance
      for (let i = 0; i < 4; i++) {
        const phase = (worldTime * 1.4 + i * 0.25) % 1;
        const side = i % 2 === 0 ? -1 : 1;
        const wx = fxBase + side * (24 + (i > 1 ? 10 : 0));
        const wy = fyBase - 12 - phase * 76;
        ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.52;
        ctx.strokeStyle = i % 2 === 0 ? '#00FF66' : '#ECFDF5';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx, wy - 14);
        ctx.stroke();
      }

      // Dual floating emerald mini-cursors orbiting Awakened Admin & darting forward on Awakened M1 swings!
      const strikeT = Math.min(1, fighter.adminCursorStrikeTimer / 0.24);
      const dartArc = Math.sin(strikeT * Math.PI);
      const cursorSpecs = [
        { homeX: -fighter.facing * 26, homeY: -78, targetX: fighter.facing * 92, targetY: -64, phase: 0 },
        { homeX: fighter.facing * 22, homeY: -92, targetX: fighter.facing * 108, targetY: -44, phase: 2.1 },
      ];
      for (let ci = 0; ci < cursorSpecs.length; ci++) {
        const cs = cursorSpecs[ci];
        const bobX = Math.cos(worldTime * 4.2 + cs.phase) * 5;
        const bobY = Math.sin(worldTime * 5.6 + cs.phase) * 4.5;
        const startX = fxBase + cs.homeX + bobX;
        const startY = fyBase + cs.homeY + bobY;
        const curX = startX + (cs.targetX - cs.homeX) * dartArc;
        const curY = startY + (cs.targetY - cs.homeY) * dartArc;

        if (dartArc > 0.08) {
          // Crisp white-cored emerald Bezier dart trail
          const ctrlX = (startX + curX) * 0.5;
          const ctrlY = (startY + curY) * 0.5 + (ci === 0 ? -24 : 24) * dartArc;
          ctx.globalAlpha = 0.72 * dartArc;
          ctx.strokeStyle = '#00FF66';
          ctx.lineWidth = 4.2 * dartArc;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, curX, curY);
          ctx.stroke();

          ctx.globalAlpha = 0.95 * dartArc;
          ctx.strokeStyle = '#ECFDF5';
          ctx.lineWidth = 1.6 * dartArc;
          ctx.stroke();
        }

        // Crisp stylized pixel arrow cursor icon
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.95;
        ctx.translate(curX, curY);
        ctx.rotate(dartArc > 0.1 ? (fighter.facing === 1 ? 0.65 : -2.45) : (fighter.facing === 1 ? 0.25 : -0.85));
        ctx.fillStyle = '#00FF66';
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(7, 5);
        ctx.lineTo(1.5, 3);
        ctx.lineTo(-2.5, 8);
        ctx.lineTo(-4.5, 2.5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ECFDF5';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  private drawCorruptionSparks(
    ctx: CanvasRenderingContext2D,
    pose: SkeletonPose,
    stacks: number,
    worldTime: number
  ): void {
    const cx = pose.spine.x;
    const cy = pose.spine.y;
    const count = Math.min(6, stacks * 2 + 1);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
      const ang = worldTime * 7.5 + (i / count) * Math.PI * 2;
      const jitterX = (seededNoise(Math.floor(worldTime * 18) + i * 9, 1) - 0.5) * 16;
      const jitterY = (seededNoise(Math.floor(worldTime * 18) + i * 13, 2) - 0.5) * 28;
      const sx = cx + Math.cos(ang) * 20 + jitterX;
      const sy = cy + Math.sin(ang) * 24 + jitterY;

      ctx.globalAlpha = 0.88;
      ctx.fillStyle = i % 2 === 0 ? '#FF1744' : '#FFE4E6';
      ctx.fillRect(sx - 3, sy - 2, i % 2 === 0 ? 6 : 4, i % 2 === 0 ? 3 : 4);
    }

    // Crisp micro stack indicator ticks floating beside torso (1 to 3 glowing crimson blocks)
    for (let s = 0; s < stacks; s++) {
      const bx = cx - (stacks - 1) * 6 + s * 12;
      const by = pose.head.y - 24;
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = '#FF1744';
      ctx.fillRect(bx - 3.5, by - 3.5, 7, 7);
      ctx.fillStyle = '#FFE4E6';
      ctx.fillRect(bx - 1.5, by - 1.5, 3, 3);
    }
    ctx.restore();
  }

  private drawVirabotSpider(
    ctx: CanvasRenderingContext2D,
    vb: VirabotSpiderVfx,
    worldTime: number
  ): void {
    const isLatched = vb.state === 'latch';
    const pulse = isLatched ? 0.78 + Math.sin(worldTime * 48) * 0.22 : 1;

    ctx.save();
    ctx.translate(vb.x, vb.y);

    // Latched detonation warning pulse ring
    if (isLatched) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.7 * pulse;
      ctx.strokeStyle = '#FF1744';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 14 + (1 - pulse) * 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 6 Articulated Jagged Crimson Spider Legs (3 per side driven by legPhase)
    ctx.strokeStyle = '#FF1744';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';
    for (let side = -1; side <= 1; side += 2) {
      for (let leg = 0; leg < 3; leg++) {
        const spreadY = (leg - 1) * 5.5;
        const swing = Math.sin(vb.legPhase + leg * 1.9 + (side === 1 ? 0 : Math.PI)) * (isLatched ? 2.4 : 4.6);
        const kneeX = side * (9 + (leg === 1 ? 2.5 : 0));
        const kneeY = spreadY - 4.5 + swing * 0.45;
        const footX = side * (16 + (leg === 1 ? 3 : 0));
        const footY = spreadY + 5.5 + swing;

        ctx.beginPath();
        ctx.moveTo(side * 4, spreadY * 0.5);
        ctx.lineTo(kneeX, kneeY);
        ctx.lineTo(footX, footY);
        ctx.stroke();
      }
    }

    // Pitch-black geometric arachnid carapace with glowing red rim
    ctx.fillStyle = '#090205';
    ctx.strokeStyle = '#FF1744';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(7.5, -2.5);
    ctx.lineTo(5.5, 7);
    ctx.lineTo(0, 9.5);
    ctx.lineTo(-5.5, 7);
    ctx.lineTo(-7.5, -2.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing digital crimson core diamond
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = isLatched ? '#FFFFFF' : '#FF5252';
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(3.8, 0);
    ctx.lineTo(0, 4);
    ctx.lineTo(-3.8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private drawViewportCrack(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    alpha: number,
    worldTime: number
  ): void {
    const pulse = 0.88 + Math.sin(worldTime * 18) * 0.12;
    const cx = viewW * 0.52;
    const cy = viewH * 0.46;

    // Main diagonal Vira-Blade lens slash endpoints across viewport
    const s1x = viewW * 0.14;
    const s1y = viewH * 0.18;
    const s2x = viewW * 0.88;
    const s2y = viewH * 0.78;

    // Spiderweb fracture rays radiating from glass impact epicenter
    const branches: Array<Array<[number, number]>> = [
      [[cx, cy], [cx - viewW * 0.11, cy - viewH * 0.14], [cx - viewW * 0.24, cy - viewH * 0.26], [cx - viewW * 0.34, cy - viewH * 0.38]],
      [[cx, cy], [cx + viewW * 0.12, cy - viewH * 0.11], [cx + viewW * 0.27, cy - viewH * 0.17], [cx + viewW * 0.42, cy - viewH * 0.25]],
      [[cx, cy], [cx + viewW * 0.14, cy + viewH * 0.08], [cx + viewW * 0.29, cy + viewH * 0.18], [cx + viewW * 0.44, cy + viewH * 0.36]],
      [[cx, cy], [cx - viewW * 0.09, cy + viewH * 0.12], [cx - viewW * 0.21, cy + viewH * 0.24], [cx - viewW * 0.35, cy + viewH * 0.41]],
      [[cx, cy], [cx - viewW * 0.03, cy - viewH * 0.16], [cx - viewW * 0.06, cy - viewH * 0.34]],
      [[cx, cy], [cx + viewW * 0.04, cy + viewH * 0.18], [cx + viewW * 0.09, cy + viewH * 0.39]],
      [[cx, cy], [cx - viewW * 0.18, cy + viewH * 0.02], [cx - viewW * 0.36, cy - viewH * 0.04]],
      [[cx, cy], [cx + viewW * 0.19, cy - viewH * 0.02], [cx + viewW * 0.37, cy + viewH * 0.05]],
      // Cross-fracture spiderweb chords between main rays
      [[cx - viewW * 0.11, cy - viewH * 0.14], [cx - viewW * 0.03, cy - viewH * 0.16], [cx + viewW * 0.12, cy - viewH * 0.11]],
      [[cx - viewW * 0.09, cy + viewH * 0.12], [cx + viewW * 0.04, cy + viewH * 0.18], [cx + viewW * 0.14, cy + viewH * 0.08]],
    ];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';

    // 1. Dark fractured glass shadow offset for razor depth
    ctx.globalAlpha = alpha * 0.65;
    ctx.strokeStyle = '#070104';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(s1x + 2, s1y + 2);
    ctx.lineTo(cx + 2, cy + 2);
    ctx.lineTo(s2x + 2, s2y + 2);
    for (const br of branches) {
      ctx.moveTo(br[0][0] + 1.5, br[0][1] + 1.5);
      for (let i = 1; i < br.length; i++) {
        ctx.lineTo(br[i][0] + 1.5, br[i][1] + 1.5);
      }
    }
    ctx.stroke();

    // 2. Additive glowing crimson lens fracture aura
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.45 * pulse;
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(s1x, s1y);
    ctx.lineTo(cx, cy);
    ctx.lineTo(s2x, s2y);
    ctx.stroke();

    ctx.globalAlpha = alpha * 0.85 * pulse;
    ctx.strokeStyle = '#FF1744';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(s1x, s1y);
    ctx.lineTo(cx, cy);
    ctx.lineTo(s2x, s2y);
    for (const br of branches) {
      ctx.moveTo(br[0][0], br[0][1]);
      for (let i = 1; i < br.length; i++) {
        ctx.lineTo(br[i][0], br[i][1]);
      }
    }
    ctx.stroke();

    // 3. White-rose blazing razor fracture filament along main diagonal gash & hub
    ctx.globalAlpha = alpha * 0.95;
    ctx.strokeStyle = '#FFE4E6';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(s1x, s1y);
    ctx.lineTo(cx, cy);
    ctx.lineTo(s2x, s2y);
    for (let b = 0; b < 4; b++) {
      const br = branches[b];
      ctx.moveTo(br[0][0], br[0][1]);
      ctx.lineTo(br[1][0], br[1][1]);
    }
    ctx.stroke();

    // Fractured glass impact star core
    ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = '#FFE4E6';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawVoidRift(ctx: CanvasRenderingContext2D, vr: VoidRiftVfx, worldTime: number): void {
    const t = vr.life / vr.maxLife;
    const open = Math.min(1, (vr.maxLife - vr.life) / 0.12);
    const fade = Math.min(1, t * 2.8) * open;
    const pulse = 0.92 + Math.sin(worldTime * 22) * 0.08;

    ctx.save();
    ctx.translate(vr.x, vr.y);
    ctx.rotate(vr.angle);

    // Outer violet-crimson jagged spatial tear
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade * 0.72;
    ctx.fillStyle = '#9333EA';
    ctx.beginPath();
    ctx.ellipse(0, 0, 22 * pulse, 52 * pulse * open, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = fade * 0.95;
    ctx.strokeStyle = vr.fired ? '#FFFFFF' : '#E11D48';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 15 * pulse, 44 * pulse * open, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Targeting convergence beam while charging
    if (!vr.fired) {
      ctx.globalAlpha = fade * 0.45;
      ctx.strokeStyle = '#F0ABFC';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(150, 0);
      ctx.stroke();
    }
    ctx.restore();

    // Pitch-black abyssal portal core
    ctx.globalAlpha = fade;
    ctx.fillStyle = '#030107';
    ctx.beginPath();
    ctx.ellipse(0, 0, 12 * pulse, 38 * pulse * open, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawAwakeningCutscene(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    sim: DojoSimulation
  ): void {
    const fighterId = sim.awakeningCutsceneFighterId!;
    const profile = getFighterProfile(fighterId);
    const total = Math.max(0.01, sim.awakeningCutsceneDuration);
    const elapsed = sim.awakeningCutsceneElapsed;
    const enter = Math.min(1, elapsed / 0.24);
    const exit = Math.min(1, sim.awakeningCutsceneTimer / 0.22);
    const alpha = Math.min(enter, exit);
    const aura = profile.awakening.auraColor;
    const progress = Math.min(1, Math.max(0, elapsed / total));

    ctx.save();
    // Unskippable 4.5s Cinematic Black Letterbox Bars (11.5% height)
    const barH = Math.round(Math.max(44, viewH * 0.115) * enter);
    ctx.fillStyle = '#040509';
    ctx.fillRect(0, 0, viewW, barH);
    ctx.fillRect(0, viewH - barH, viewW, barH);

    // Accent trim lines & subtle cinematic progress rail on letterbox edges
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(0, barH - 2, viewW, 2);
    ctx.fillRect(0, viewH - barH, viewW, 2);

    ctx.fillStyle = aura;
    ctx.globalAlpha = alpha * 0.92;
    ctx.fillRect(0, barH - 2, viewW * progress, 2.5);
    ctx.fillRect(viewW * (1 - progress), viewH - barH, viewW * progress, 2.5);

    // Razor-crisp Vector Calligraphic Awakening Crest positioned opposite the transforming fighter
    const isPlayerActor = sim.awakeningCutsceneSlot !== 'opponent';
    const crestX = isPlayerActor ? viewW * 0.81 : viewW * 0.19;
    const crestY = fighterId === 'realman' ? viewH * 0.27 : viewH * 0.48;
    const crestR = Math.round(Math.min(viewW, viewH) * 0.105);
    const stagePulse = sim.awakeningCutsceneStage === 3 ? 1.08 : sim.awakeningCutsceneStage === 2 ? 1.03 : 0.96;

    ctx.save();
    ctx.translate(crestX, crestY);
    ctx.scale(stagePulse, stagePulse);
    ctx.globalAlpha = alpha * 0.88;

    // Outer sumi-e ink brush ring
    ctx.strokeStyle = '#040509';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, crestR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = aura;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, crestR, -0.35, Math.PI * 1.82);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, crestR * 0.82, 0.4, Math.PI * 1.65);
    ctx.stroke();

    // Fighter-specific razor-crisp vector sigil inside ring (zero bitmap font fallback!)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (fighterId === 'crimson') {
      // Twin crossed Asura odachi slash X + crescent blood-moon arc
      ctx.strokeStyle = aura;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-crestR * 0.56, -crestR * 0.56);
      ctx.lineTo(crestR * 0.56, crestR * 0.56);
      ctx.moveTo(crestR * 0.56, -crestR * 0.56);
      ctx.lineTo(-crestR * 0.56, crestR * 0.56);
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    } else if (fighterId === 'azure') {
      // Celestial Dragon diamond meridian seal + rising chi bolt
      ctx.strokeStyle = aura;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(0, -crestR * 0.62);
      ctx.lineTo(crestR * 0.56, 0);
      ctx.lineTo(0, crestR * 0.62);
      ctx.lineTo(-crestR * 0.56, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-crestR * 0.24, crestR * 0.34);
      ctx.lineTo(crestR * 0.12, -crestR * 0.04);
      ctx.lineTo(-crestR * 0.1, -crestR * 0.04);
      ctx.lineTo(crestR * 0.26, -crestR * 0.42);
      ctx.stroke();
    } else if (fighterId === 'tdl') {
      // The Virabot Lord: Angular hexagonal Virabot Spider Emblem + diagonal Vira-Blade slash!
      ctx.strokeStyle = '#FF1744';
      ctx.lineWidth = 3.5;
      // 6 splayed geometric spider legs
      for (let side = -1; side <= 1; side += 2) {
        for (let leg = -1; leg <= 1; leg++) {
          const ly = leg * crestR * 0.22;
          ctx.beginPath();
          ctx.moveTo(side * crestR * 0.24, ly * 0.6);
          ctx.lineTo(side * crestR * 0.48, ly - crestR * 0.08);
          ctx.lineTo(side * crestR * 0.66, ly + crestR * 0.14);
          ctx.stroke();
        }
      }
      // Pitch-black crimson-rimmed hexagonal carapace
      ctx.fillStyle = '#080104';
      ctx.beginPath();
      ctx.moveTo(0, -crestR * 0.44);
      ctx.lineTo(crestR * 0.34, -crestR * 0.16);
      ctx.lineTo(crestR * 0.26, crestR * 0.36);
      ctx.lineTo(0, crestR * 0.48);
      ctx.lineTo(-crestR * 0.26, crestR * 0.36);
      ctx.lineTo(-crestR * 0.34, -crestR * 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Diagonal blazing white-crimson Vira-Blade slash across crest
      ctx.strokeStyle = '#FFE4E6';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-crestR * 0.64, -crestR * 0.52);
      ctx.lineTo(crestR * 0.64, crestR * 0.52);
      ctx.stroke();
    } else if (fighterId === 'admin') {
      // SUDO ROOT ACCESS: Crisp glowing emerald >_ terminal prompt vector sigil!
      ctx.fillStyle = '#03120A';
      ctx.fillRect(-crestR * 0.58, -crestR * 0.42, crestR * 1.16, crestR * 0.84);
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 3.6;
      ctx.strokeRect(-crestR * 0.58, -crestR * 0.42, crestR * 1.16, crestR * 0.84);
      // Chevron '>'
      ctx.strokeStyle = '#ECFDF5';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-crestR * 0.32, -crestR * 0.18);
      ctx.lineTo(-crestR * 0.04, 0);
      ctx.lineTo(-crestR * 0.32, crestR * 0.18);
      ctx.stroke();
      // Underscore '_'
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(crestR * 0.06, crestR * 0.18);
      ctx.lineTo(crestR * 0.36, crestR * 0.18);
      ctx.stroke();
    } else if (fighterId === 'american') {
      // DEMOCRACY BREATHING: 5-Point White Star & Swept Patriot Wings vector crest!
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(0, 0, crestR * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      // Crisp 5-point star inside crest
      this.traceStarPath(ctx, 0, 0, crestR * 0.44, crestR * 0.19, 5);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (fighterId === 'strength') {
      // ADRENALINE OVERDRIVE: Clenched Power Fist + Pulsing Crimson Heartbeat Waveform Crest!
      ctx.fillStyle = '#0A0608';
      ctx.beginPath();
      ctx.arc(0, 0, crestR * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 4.5;
      ctx.stroke();

      // Crisp ECG adrenaline heartbeat pulse line across crest
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-crestR * 0.48, 4);
      ctx.lineTo(-crestR * 0.24, 4);
      ctx.lineTo(-crestR * 0.14, -crestR * 0.34);
      ctx.lineTo(0, crestR * 0.28);
      ctx.lineTo(crestR * 0.14, -crestR * 0.16);
      ctx.lineTo(crestR * 0.24, 4);
      ctx.lineTo(crestR * 0.48, 4);
      ctx.stroke();
    } else if (fighterId === 'realman') {
      // UNBOTHERED GIGACHAD: Crisp Black Sunglasses + Golden Comb Emblem!
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(0, 0, crestR * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Sleek sunglasses silhouette inside crest
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(-crestR * 0.42, -crestR * 0.14, crestR * 0.34, crestR * 0.22);
      ctx.fillRect(crestR * 0.08, -crestR * 0.14, crestR * 0.34, crestR * 0.22);
      ctx.fillRect(-crestR * 0.12, -crestR * 0.08, crestR * 0.24, crestR * 0.07);
      // Golden glint diagonal
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-crestR * 0.36, crestR * 0.04);
      ctx.lineTo(-crestR * 0.16, -crestR * 0.12);
      ctx.stroke();
    } else if (fighterId === 'physicist') {
      // THE PHYSICIST Monochrome Singularity & Orbital Atom Crest
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.arc(0, 0, crestR * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, crestR * 0.25, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3 + 0.35);
        ctx.strokeStyle = i === 0 ? '#F8FAFC' : '#CBD5E1';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, crestR * 0.56, crestR * 0.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (fighterId === 'horse') {
      // Apex Stallion Crest: Iron Horseshoe U-arc + Sleek Black Gangster Sunglasses + Golden Specular Glint
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(0, crestR * 0.06, crestR * 0.48, Math.PI * 0.22, Math.PI * 0.78, true);
      ctx.stroke();
      // Nail studs on horseshoe tips
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.arc(-crestR * 0.36, crestR * 0.34, 3.2, 0, Math.PI * 2);
      ctx.arc(crestR * 0.36, crestR * 0.34, 3.2, 0, Math.PI * 2);
      ctx.fill();
      // Sleek black gangster rectangular sunglasses across center
      ctx.fillStyle = '#09090D';
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2.2;
      ctx.fillRect(-crestR * 0.48, -crestR * 0.14, crestR * 0.38, crestR * 0.22);
      ctx.strokeRect(-crestR * 0.48, -crestR * 0.14, crestR * 0.38, crestR * 0.22);
      ctx.fillRect(crestR * 0.1, -crestR * 0.14, crestR * 0.38, crestR * 0.22);
      ctx.strokeRect(crestR * 0.1, -crestR * 0.14, crestR * 0.38, crestR * 0.22);
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(-crestR * 0.1, -crestR * 0.08, crestR * 0.2, crestR * 0.06);
      // Specular white-gold glint slash
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-crestR * 0.42, crestR * 0.05);
      ctx.lineTo(-crestR * 0.18, -crestR * 0.12);
      ctx.stroke();
    } else {
      // Abyssal Eclipse double crescent + diagonal void rift slash
      ctx.fillStyle = '#040208';
      ctx.beginPath();
      ctx.arc(0, 0, crestR * 0.54, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#E11D48';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, crestR * 0.54, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-crestR * 0.68, -crestR * 0.34);
      ctx.lineTo(crestR * 0.68, crestR * 0.34);
      ctx.stroke();
    }

    // Crisp Barlow Condensed Act Numeral beneath crest
    const actLabel =
      fighterId === 'american'
        ? elapsed < COMBAT_TUNING.AMERICAN_AWAKENING_ACT1_END
          ? 'ACT I · UNSHEATHE'
          : elapsed < COMBAT_TUNING.AMERICAN_AWAKENING_ACT2_END
            ? 'ACT II · EAGLE SUMMON'
            : elapsed < COMBAT_TUNING.AMERICAN_AWAKENING_ACT3_END
              ? 'ACT III · SUPPLY DROP'
              : elapsed < COMBAT_TUNING.AMERICAN_AWAKENING_ACT4_END
                ? 'ACT IV · SPIN-UP'
                : 'ACT V · FULL AUTO'
        : fighterId === 'strength'
          ? elapsed < COMBAT_TUNING.STRENGTH_AWAKENING_ACT1_END
            ? 'ACT I · CRITICAL'
            : elapsed < COMBAT_TUNING.STRENGTH_AWAKENING_ACT2_END
              ? 'ACT II · ADRENALINE SURGE'
              : 'ACT III · OVERDRIVE'
          : fighterId === 'realman'
            ? elapsed < COMBAT_TUNING.REALMAN_AWAKENING_ACT1_END
              ? 'ACT I · UNBOTHERED'
              : elapsed < COMBAT_TUNING.REALMAN_AWAKENING_ACT2_END
                ? 'ACT II · RED CARPET'
                : 'ACT III · GIGACHAD'
            : fighterId === 'horse'
              ? elapsed < COMBAT_TUNING.HORSE_AWAKENING_ACT1_END
                ? 'ACT I · STAND UP'
                : elapsed < COMBAT_TUNING.HORSE_AWAKENING_ACT2_END
                  ? 'ACT II · SHADES ON'
                  : 'ACT III · APEX STALLION'
              : sim.awakeningCutsceneStage === 1
                ? 'ACT I · IGNITE'
                : sim.awakeningCutsceneStage === 2
                  ? 'ACT II · TRANSFORM'
                  : 'ACT III · UNLEASH';
    ctx.font = `italic 800 ${Math.round(Math.max(13, crestR * 0.22))}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#040509';
    ctx.strokeText(actLabel, 0, crestR + 12);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(actLabel, 0, crestR + 12);
    ctx.restore();

    // Super Strength 10.0s, Real Man 8.0s & Horse 15.0s Screen-Space Overlays
    if (fighterId === 'strength') {
      this.drawStrengthCutsceneScreenOverlay(ctx, viewW, viewH, elapsed, exit, sim.worldTime);
    } else if (fighterId === 'realman') {
      this.drawRealManCutsceneScreenOverlay(ctx, viewW, viewH, elapsed, exit);
    } else if (fighterId === 'horse') {
      this.drawHorseCutsceneScreenOverlay(ctx, viewW, viewH, elapsed, exit, sim.worldTime);
    }

    // Act V Climax Impact Typography Slam: Bold distressed "FREEDOM DELIVERED" (13.5s–15.0s)
    if (fighterId === 'american' && elapsed >= COMBAT_TUNING.AMERICAN_AWAKENING_ACT4_END) {
      const slamT = Math.min(1, (elapsed - COMBAT_TUNING.AMERICAN_AWAKENING_ACT4_END) / 0.16);
      const scalePop = 1.48 - slamT * 0.48;
      const stampAlpha = Math.min(1, slamT * 2.2) * exit;
      const fontSize = Math.round(Math.max(40, Math.min(viewW * 0.088, 108)));
      ctx.save();
      ctx.translate(viewW * 0.5, viewH * 0.44);
      ctx.scale(scalePop, scalePop);
      ctx.rotate(-0.045);
      ctx.globalAlpha = stampAlpha;
      ctx.font = `italic 900 ${fontSize}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Distressed crimson/navy stencil backing bars
      const barW = Math.min(viewW * 0.76, fontSize * 8.2);
      ctx.fillStyle = 'rgba(10, 17, 40, 0.86)';
      ctx.fillRect(-barW * 0.5, -fontSize * 0.62, barW, fontSize * 1.24);
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-barW * 0.5, -fontSize * 0.62, barW, 6);
      ctx.fillStyle = '#2563EB';
      ctx.fillRect(-barW * 0.5, fontSize * 0.62 - 6, barW, 6);

      // Patriotic layered chromatic impact offset
      ctx.fillStyle = '#2563EB';
      ctx.fillText('FREEDOM DELIVERED', -5, 4);
      ctx.fillStyle = '#DC2626';
      ctx.fillText('FREEDOM DELIVERED', 5, -3);
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#040509';
      ctx.strokeText('FREEDOM DELIVERED', 0, 0);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText('FREEDOM DELIVERED', 0, 0);

      // Subtle distressed stencil scratch lines across letters
      ctx.strokeStyle = 'rgba(10, 17, 40, 0.45)';
      ctx.lineWidth = 2.2;
      for (let s = -2; s <= 2; s++) {
        ctx.beginPath();
        ctx.moveTo(-barW * 0.44, s * 11);
        ctx.lineTo(barW * 0.44, s * 11 - 3);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Crisp Awakening Title Banner seated cleanly inside the bottom letterbox bar
    const titleY = viewH - barH * 0.5;
    const bannerSize = Math.round(Math.max(20, Math.min(viewW * 0.036, barH * 0.54)));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `italic 900 ${bannerSize}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(profile.awakening.title, viewW * 0.5, titleY);
    ctx.restore();

    ctx.restore();
  }

  private drawAdminSpike(
    ctx: CanvasRenderingContext2D,
    sp: AdminSpikeVfx,
    worldTime: number
  ): void {
    const t = sp.life / Math.max(0.01, sp.maxLife);
    const hw = sp.width * 0.5;

    ctx.save();
    ctx.translate(sp.x, ARENA.FLOOR_Y);

    if (sp.delay > 0) {
      // Pre-eruption ground wireframe warning bracket
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, hw * 0.9, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const elapsed = Math.max(0, sp.maxLife - sp.life);
    const rise = Math.min(1, elapsed / 0.085);
    const fade = Math.min(1, t * 2.6);
    const h = sp.maxHeight * rise;
    if (h < 4) {
      ctx.restore();
      return;
    }

    // Ground wireframe emergence base ring
    ctx.globalAlpha = fade * 0.85;
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, hw * 1.15, 6, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Jagged emerald wireframe spike silhouette (pitch-dark green fill + crisp glowing wireframe edges)
    ctx.fillStyle = 'rgba(3, 24, 14, 0.82)';
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.lineTo(-hw * 0.62, -h * 0.44);
    ctx.lineTo(-hw * 0.82, -h * 0.52);
    ctx.lineTo(0, -h);
    ctx.lineTo(hw * 0.72, -h * 0.56);
    ctx.lineTo(hw * 0.52, -h * 0.38);
    ctx.lineTo(hw, 0);
    ctx.closePath();
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Internal wireframe facet lines & white-hot central spine
    ctx.strokeStyle = '#A7F3D0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -h);
    ctx.moveTo(-hw * 0.62, -h * 0.44);
    ctx.lineTo(hw * 0.52, -h * 0.38);
    ctx.stroke();

    // Tiny digital pixel flicker near tip
    const flicker = Math.sin(worldTime * 42 + sp.x) * 3;
    ctx.fillStyle = '#ECFDF5';
    ctx.fillRect(-2 + flicker, -h - 6, 4, 4);
    ctx.restore();
  }

  private drawAdminTag(
    ctx: CanvasRenderingContext2D,
    tag: AdminTagVfx,
    worldTime: number
  ): void {
    const t = tag.life / tag.maxLife;
    const alpha = Math.min(1, t * 2.6);

    ctx.save();
    ctx.translate(tag.x, tag.y);
    ctx.globalAlpha = alpha;

    if (tag.kind === 'hitbox_rect') {
      // Flashing green HITBOX wireframe rectangle framing target on M1 Hit 3!
      const flash = Math.floor(worldTime * 28) % 2 === 0;
      const hw = tag.width * 0.5;
      const hh = tag.height * 0.5;
      ctx.fillStyle = flash ? 'rgba(0, 255, 102, 0.14)' : 'rgba(0, 255, 102, 0.04)';
      ctx.fillRect(-hw, -hh, tag.width, tag.height);
      ctx.strokeStyle = flash ? '#ECFDF5' : '#00FF66';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-hw, -hh, tag.width, tag.height);

      // Corner reticle ticks
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 3;
      const c = 8;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh + c); ctx.lineTo(-hw, -hh); ctx.lineTo(-hw + c, -hh);
      ctx.moveTo(hw - c, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(hw, -hh + c);
      ctx.moveTo(-hw, hh - c); ctx.lineTo(-hw, hh); ctx.lineTo(-hw + c, hh);
      ctx.moveTo(hw - c, hh); ctx.lineTo(hw, hh); ctx.lineTo(hw, hh - c);
      ctx.stroke();

      ctx.font = '800 11px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#00FF66';
      ctx.fillText(tag.text, -hw + 2, -hh - 5);
    } else if (tag.kind === 'enter_key') {
      // Glowing [ENTER] mechanical keycap block slammed onto opponent on M1 Hit 4!
      const pop = 0.85 + (1 - t) * 0.35;
      ctx.scale(pop, pop);
      const w = tag.width;
      const h = tag.height;
      ctx.fillStyle = 'rgba(4, 24, 14, 0.9)';
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 2.6;
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeStyle = '#ECFDF5';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-w * 0.5 + 4, -h * 0.5 + 4, w - 8, h - 8);

      ctx.font = '800 13px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ECFDF5';
      ctx.fillText(tag.text, 0, 1);
    } else if (tag.kind === 'scanline_arc') {
      // Glowing emerald ground scanline sweep arc on M1 Hit 2 low spinning kick
      ctx.globalCompositeOperation = 'lighter';
      ctx.scale(tag.facing, 1);
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, tag.width * 0.5, tag.height * 0.5, 0, -Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.strokeStyle = '#ECFDF5';
      ctx.lineWidth = 1.5;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 18 - 8, i * 2);
        ctx.lineTo(i * 18 + 12, i * 2);
        ctx.stroke();
      }
    } else if (tag.kind === 'binary_mote') {
      // Tiny rising '0' / '1' binary particle emitted from Admin's reactive floating terminal
      ctx.globalCompositeOperation = 'lighter';
      ctx.font = '800 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = tag.color;
      ctx.fillText(tag.text, 0, 0);
    } else if (tag.kind === 'code_burst') {
      // Crisp </> code burst on M1 Hit 1 palm strike
      const pop = 0.9 + (1 - t) * 0.45;
      ctx.scale(pop, pop);
      ctx.font = '900 22px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#03120A';
      ctx.strokeText(tag.text, 0, 0);
      ctx.fillStyle = tag.color;
      ctx.fillText(tag.text, 0, 0);
    } else if (tag.kind === 'forbidden_403') {
      // Flashing white-emerald [403 FORBIDDEN] firewall counter badge!
      const pop = 0.88 + (1 - t) * 0.34;
      ctx.scale(pop, pop);
      const w = 136;
      const h = 28;
      ctx.fillStyle = 'rgba(4, 24, 15, 0.92)';
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeStyle = '#ECFDF5';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-w * 0.5 + 3, -h * 0.5 + 3, w - 6, h - 6);
      ctx.font = '800 12px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ECFDF5';
      ctx.fillText(tag.text, 0, 0.5);
    } else if (tag.kind === 'end_task_hammer') {
      // Heavy [END TASK] impact stamp erupting from warhammer crater
      const pop = 0.92 + (1 - t) * 0.36;
      ctx.scale(pop, pop);
      const w = 132;
      const h = 32;
      ctx.fillStyle = 'rgba(5, 22, 13, 0.94)';
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 2.8;
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
      ctx.font = '900 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ECFDF5';
      ctx.fillText(tag.text, 0, 1);
    } else {
      // Sleek dark-glass corner-bracket command tag (e.g. > gravity_box, > firewall)
      ctx.font = '700 11.5px monospace';
      const padX = 10;
      const w = Math.max(92, tag.text.length * 7.4 + padX * 2);
      const h = 22;
      const hw = w * 0.5;
      const hh = h * 0.5;
      ctx.fillStyle = 'rgba(4, 14, 10, 0.76)';
      ctx.fillRect(-hw, -hh, w, h);
      ctx.strokeStyle = tag.color;
      ctx.lineWidth = 1.6;
      const b = 6;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh + b); ctx.lineTo(-hw, -hh); ctx.lineTo(-hw + b, -hh);
      ctx.moveTo(hw - b, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(hw, -hh + b);
      ctx.moveTo(-hw, hh - b); ctx.lineTo(-hw, hh); ctx.lineTo(-hw + b, hh);
      ctx.moveTo(hw - b, hh); ctx.lineTo(hw, hh); ctx.lineTo(hw, hh - b);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ECFDF5';
      ctx.fillText(tag.text, 0, 0.5);
    }

    ctx.restore();
  }

  private drawAdminGravityZone(
    ctx: CanvasRenderingContext2D,
    gz: AdminGravityZoneVfx,
    worldTime: number
  ): void {
    ctx.save();
    if (gz.phase === 'cube') {
      // Tumbling glowing emerald wireframe cube mid-air before hitting floor
      ctx.translate(gz.x, gz.y);
      ctx.rotate(worldTime * 11);
      const s = 13;
      ctx.fillStyle = 'rgba(0, 255, 102, 0.16)';
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 2;
      ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.strokeStyle = '#ECFDF5';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(-s * 0.55, -s * 0.55, s * 1.1, s * 1.1);
      ctx.restore();
      return;
    }

    const fade = Math.min(1, gz.life / 0.35);
    const hw = gz.radius;
    const h = 112;
    ctx.translate(gz.x, ARENA.FLOOR_Y);
    ctx.globalAlpha = fade;

    // Translucent emerald zero-gravity wireframe volume
    ctx.fillStyle = 'rgba(0, 255, 102, 0.085)';
    ctx.fillRect(-hw, -h, hw * 2, h);

    // Crisp floor base glow strip & vertical side brackets
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-hw, 0); ctx.lineTo(hw, 0);
    ctx.moveTo(-hw, 0); ctx.lineTo(-hw, -26);
    ctx.moveTo(hw, 0); ctx.lineTo(hw, -26);
    ctx.moveTo(-hw, -h + 16); ctx.lineTo(-hw, -h); ctx.lineTo(-hw + 20, -h);
    ctx.moveTo(hw - 20, -h); ctx.lineTo(hw, -h); ctx.lineTo(hw, -h + 16);
    ctx.stroke();

    // Rising upward anti-gravity arrows (▲▲▲)
    ctx.globalCompositeOperation = 'lighter';
    ctx.font = '800 12px monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < 5; i++) {
      const p = (worldTime * 1.5 + i * 0.2) % 1;
      const ax = -hw * 0.72 + (i / 4) * hw * 1.44;
      const ay = -12 - p * (h - 24);
      ctx.globalAlpha = fade * Math.sin(p * Math.PI) * 0.85;
      ctx.fillStyle = i % 2 === 0 ? '#00FF66' : '#ECFDF5';
      ctx.fillText('▲', ax, ay);
    }

    ctx.restore();
  }

  private drawAdminFirewallShield(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    worldTime: number
  ): void {
    const cx = fighter.x + fighter.facing * 24;
    const cy = fighter.y - 54;
    const pulse = 0.94 + Math.sin(worldTime * 18) * 0.06;
    const triggered = fighter.adminFirewallTriggered;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    // Hexagonal emerald energy shield
    const drawHex = (r: number) => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3 - Math.PI / 6;
        const hx = Math.cos(ang) * r * 0.72;
        const hy = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
    };

    drawHex(42);
    ctx.fillStyle = triggered ? 'rgba(236, 253, 245, 0.35)' : 'rgba(0, 255, 102, 0.16)';
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = triggered ? '#ECFDF5' : '#00FF66';
    ctx.lineWidth = triggered ? 3.5 : 2.4;
    ctx.stroke();

    drawHex(28);
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.65)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Inner firewall horizontal scan bars
    ctx.strokeStyle = 'rgba(0, 255, 102, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-16, -12); ctx.lineTo(16, -12);
    ctx.moveTo(-18, 0); ctx.lineTo(18, 0);
    ctx.moveTo(-16, 12); ctx.lineTo(16, 12);
    ctx.stroke();
    ctx.restore();
  }

  private drawAdminCursorTether(
    ctx: CanvasRenderingContext2D,
    ct: AdminCursorTetherVfx,
    worldTime: number
  ): void {
    const t = ct.life / Math.max(0.01, ct.maxLife);
    const alpha = Math.min(1, t * 2.5);
    const latched = ct.state === 'reel';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;

    // Glowing green mouse-cursor tether line
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = latched ? 3.8 : 2.4;
    ctx.beginPath();
    ctx.moveTo(ct.startX, ct.startY);
    ctx.lineTo(ct.tipX, ct.tipY);
    ctx.stroke();

    ctx.strokeStyle = '#ECFDF5';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Target click reticle ring at cursor tip
    const ang = Math.atan2(ct.tipY - ct.startY, ct.tipX - ct.startX);
    ctx.translate(ct.tipX, ct.tipY);
    if (latched) {
      const r = 14 + Math.sin(worldTime * 32) * 3;
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Glowing emerald mouse cursor arrowhead
    ctx.rotate(ang + Math.PI * 0.25);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#00FF66';
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(10, 8);
    ctx.lineTo(2, 5);
    ctx.lineTo(-3, 12);
    ctx.lineTo(-6, 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ECFDF5';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  private drawAdminPopupCrush(
    ctx: CanvasRenderingContext2D,
    pc: AdminPopupCrushVfx,
    worldTime: number
  ): void {
    const t = pc.life / Math.max(0.01, pc.maxLife);
    const alpha = Math.min(1, t * 2.8);
    const clamped = pc.phase === 'slam' || pc.phase === 'shatter';
    const w = 94;
    const h = 68;

    const drawWindow = (cx: number, side: -1 | 1) => {
      ctx.save();
      ctx.translate(cx, pc.centerY);
      ctx.globalAlpha = alpha;

      // Dark translucent glass error panel
      ctx.fillStyle = clamped ? 'rgba(69, 10, 10, 0.88)' : 'rgba(6, 20, 14, 0.86)';
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);

      // Header bar
      ctx.fillStyle = clamped ? 'rgba(255, 42, 75, 0.42)' : 'rgba(0, 255, 102, 0.28)';
      ctx.fillRect(-w * 0.5, -h * 0.5, w, 15);

      ctx.strokeStyle = clamped ? '#FF2A4B' : '#00FF66';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);

      ctx.font = '800 8.5px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ECFDF5';
      ctx.fillText('FATAL ERROR', -w * 0.5 + 6, -h * 0.5 + 8);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FF2A4B';
      ctx.fillText('[X]', w * 0.5 - 5, -h * 0.5 + 8);

      // Bold error icon & stack hex
      ctx.font = '900 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = clamped ? '#FDA4AF' : '#00FF66';
      ctx.fillText('[FATAL ERROR]', 0, 2);
      ctx.font = '700 8.5px monospace';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
      ctx.fillText(side < 0 ? 'ERR 0x404_L' : 'ERR 0x500_R', 0, 19);

      // Impact glitch scanline on clamp
      if (clamped && Math.floor(worldTime * 40) % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
        ctx.fillRect(-w * 0.5 - 4, -4, w + 8, 6);
      }
      ctx.restore();
    };

    drawWindow(pc.centerX - pc.gap, -1);
    drawWindow(pc.centerX + pc.gap, 1);
  }

  private drawAdminLaserTriangle(
    ctx: CanvasRenderingContext2D,
    lt: AdminLaserTriangleVfx,
    worldTime: number
  ): void {
    const t = lt.life / Math.max(0.01, lt.maxLife);
    const alpha = Math.min(1, t * 2.4);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;

    // 3 converging emerald-white laser edges forming a wireframe triangle
    ctx.strokeStyle = lt.detonated ? '#ECFDF5' : '#00FF66';
    ctx.lineWidth = lt.detonated ? 5.5 : 2.8;
    ctx.beginPath();
    ctx.moveTo(lt.p0x, lt.p0y);
    if (lt.visibleEdges >= 1) ctx.lineTo(lt.p1x, lt.p1y);
    if (lt.visibleEdges >= 2) ctx.lineTo(lt.p2x, lt.p2y);
    if (lt.visibleEdges >= 3) ctx.closePath();
    ctx.stroke();

    if (lt.visibleEdges >= 3) {
      ctx.fillStyle = lt.detonated ? 'rgba(0, 255, 102, 0.26)' : 'rgba(0, 255, 102, 0.08)';
      ctx.fill();
    }

    // Glowing vertices marking Admin's 3 blink-slash origins
    const pts = [
      { x: lt.p0x, y: lt.p0y },
      { x: lt.p1x, y: lt.p1y },
      { x: lt.p2x, y: lt.p2y },
    ];
    const shown = Math.min(3, Math.max(1, lt.visibleEdges));
    for (let i = 0; i < shown; i++) {
      const r = 5 + Math.sin(worldTime * 30 + i) * 1.6;
      ctx.fillStyle = '#ECFDF5';
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawAdminTaskHammer(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    pose: SkeletonPose,
    worldTime: number
  ): void {
    const handX = (pose.handL.x + pose.handR.x) * 0.5;
    const handY = (pose.handL.y + pose.handR.y) * 0.5;
    const isSlamming = fighter.adminHammerImpactDone || fighter.actionTime > 0.26;
    const angle = isSlamming
      ? fighter.facing === 1
        ? 1.15
        : Math.PI - 1.15
      : fighter.facing === 1
        ? -1.65
        : -Math.PI + 1.65;

    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(angle);

    // Sleek cybernetic handle shaft
    ctx.strokeStyle = '#070A09';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(68, 0);
    ctx.stroke();

    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(66, 0);
    ctx.stroke();

    // Colossal glowing green [END TASK] hammerhead
    const hx = 64;
    const hw = 54;
    const hh = 86;
    ctx.fillStyle = 'rgba(4, 24, 14, 0.92)';
    ctx.fillRect(hx - hw * 0.5, -hh * 0.5, hw, hh);
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 3.2;
    ctx.strokeRect(hx - hw * 0.5, -hh * 0.5, hw, hh);
    ctx.strokeStyle = '#ECFDF5';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(hx - hw * 0.5 + 5, -hh * 0.5 + 5, hw - 10, hh - 10);

    // Hammer label
    ctx.save();
    ctx.translate(hx, 0);
    ctx.rotate(Math.PI * 0.5);
    ctx.font = '900 12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = Math.floor(worldTime * 20) % 2 === 0 ? '#ECFDF5' : '#00FF66';
    ctx.fillText('END TASK', 0, 0);
    ctx.restore();

    ctx.restore();
  }

  private drawAdminTerminalPortal(
    ctx: CanvasRenderingContext2D,
    tp: AdminTerminalPortalVfx,
    worldTime: number
  ): void {
    const t = tp.life / Math.max(0.01, tp.maxLife);
    const alpha = Math.min(1, t * 2.5);
    const w = 68;
    const h = 34;

    ctx.save();
    ctx.translate(tp.x, tp.y);
    ctx.globalAlpha = alpha;

    // Overhead dark-glass terminal portal window
    ctx.fillStyle = 'rgba(4, 18, 11, 0.86)';
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 2;
    ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    ctx.fillStyle = 'rgba(0, 255, 102, 0.25)';
    ctx.fillRect(-w * 0.5, -h * 0.5, w, 9);

    ctx.font = '800 8px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ECFDF5';
    ctx.fillText('> meteor', 0, 4);

    // Downward glowing data-spear rain beam once fired
    if (tp.fired) {
      ctx.globalCompositeOperation = 'lighter';
      const beamLen = Math.max(80, ARENA.FLOOR_Y - tp.y);
      const pulse = 0.8 + Math.sin(worldTime * 36 + tp.x) * 0.2;
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 10 * pulse * alpha;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(0, beamLen);
      ctx.stroke();

      ctx.strokeStyle = '#ECFDF5';
      ctx.lineWidth = 3.5 * alpha;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAdminSaveStateHologram(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    worldTime: number
  ): void {
    const x = fighter.adminSaveStateX;
    const y = fighter.adminSaveStateY;
    const flicker = 0.55 + Math.sin(worldTime * 18) * 0.16;

    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = flicker;

    // Ground hologram ring
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -2, 24, 6, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Translucent emerald stickman echo silhouette (hollow head + athletic stance)
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    // Legs
    ctx.moveTo(-10, -2); ctx.lineTo(-4, -36); ctx.lineTo(10, -2);
    // Torso
    ctx.moveTo(-2, -36); ctx.lineTo(0, -68);
    // Arms
    ctx.moveTo(-14, -52); ctx.lineTo(0, -64); ctx.lineTo(14 * fighter.adminSaveStateFacing, -54);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -82, 10, 0, Math.PI * 2);
    ctx.stroke();

    // Floating [SAVE_STATE] tag with live timer
    ctx.font = '800 9.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ECFDF5';
    ctx.fillText(`[SAVE_STATE ${fighter.adminSaveStateTimer.toFixed(1)}s]`, 0, -100);
    ctx.restore();
  }

  private drawAdminKernelPanicBeam(
    ctx: CanvasRenderingContext2D,
    kp: AdminKernelPanicState,
    worldTime: number
  ): void {
    const t = kp.beamLife / 0.72;
    const alpha = Math.min(1, t * 2.2);
    const halfW = 116 * (0.72 + Math.sin(worldTime * 48) * 0.08) * Math.min(1, t * 2.6);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(kp.x, ARENA.FLOOR_Y);

    // Outer colossal emerald data-pillar erupting straight into the sky
    ctx.globalAlpha = alpha * 0.42;
    ctx.fillStyle = '#00FF66';
    ctx.fillRect(-halfW * 1.25, -860, halfW * 2.5, 860);

    // Inner bright jade column
    ctx.globalAlpha = alpha * 0.72;
    ctx.fillStyle = '#34D399';
    ctx.fillRect(-halfW * 0.78, -860, halfW * 1.56, 860);

    // Blinding white-hot kernel core
    ctx.globalAlpha = alpha * 0.96;
    ctx.fillStyle = '#ECFDF5';
    ctx.fillRect(-halfW * 0.34, -860, halfW * 0.68, 860);

    // Ground detonation rings
    ctx.strokeStyle = '#00FF66';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(0, -4, halfW * 1.65, 22, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ECFDF5';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -4, halfW * 1.05, 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Rising binary hex streaks inside the column
    ctx.font = '900 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#052E16';
    for (let i = 0; i < 6; i++) {
      const yOff = -((worldTime * 760 + i * 115) % 680) - 24;
      const xOff = (i % 2 === 0 ? -1 : 1) * halfW * 0.42;
      ctx.fillText(i % 2 === 0 ? '0xDEAD' : 'PANIC', xOff, yOff);
    }

    ctx.restore();
  }

  private drawKernelPanicErrorScreen(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    kp: AdminKernelPanicState,
    worldTime: number
  ): void {
    const t = kp.errorFlashTimer / Math.max(0.01, COMBAT_TUNING.ADMIN_KERNEL_PANIC_ERROR_FLASH);
    const alpha = Math.min(0.92, t * 2.4);

    ctx.save();
    ctx.globalAlpha = alpha;
    // Deep green-and-black stylized fatal kernel error screen
    ctx.fillStyle = 'rgba(2, 14, 8, 0.88)';
    ctx.fillRect(0, 0, viewW, viewH);

    // Horizontal CRT scanlines
    ctx.fillStyle = 'rgba(0, 255, 102, 0.08)';
    for (let y = 0; y < viewH; y += 6) {
      ctx.fillRect(0, y, viewW, 2);
    }

    // Glitch tear bar
    const tearY = ((worldTime * 900) % viewH);
    ctx.fillStyle = 'rgba(0, 255, 102, 0.22)';
    ctx.fillRect(0, tearY, viewW, 18);

    // Centered bold system crash header & hex dump
    const cx = viewW * 0.5;
    const cy = viewH * 0.46;
    ctx.fillStyle = '#00FF66';
    ctx.fillRect(cx - 210, cy - 64, 420, 34);

    ctx.font = '900 20px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#021208';
    ctx.fillText('*** KERNEL_PANIC // 0x0000DEAD ***', cx, cy - 47);

    ctx.font = '700 13px monospace';
    ctx.fillStyle = '#00FF66';
    ctx.fillText('FATAL EXCEPTION IN TARGET_ENTITY [PID:0001]', cx, cy - 4);
    ctx.fillStyle = '#A7F3D0';
    ctx.fillText('STACK_OVERFLOW -> EXECUTING ORBITAL PURGE...', cx, cy + 20);
    ctx.fillStyle = '#FF2A4B';
    ctx.fillText('[ABORT] [RETRY] [TERMINATE_ALL]', cx, cy + 48);

    ctx.restore();
  }

  private drawSkillLockoutChains(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    pose: SkeletonPose,
    worldTime: number
  ): void {
    const cx = pose.spine.x;
    const cy = pose.spine.y;
    const pulse = 0.78 + Math.sin(worldTime * 16) * 0.22;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#FF2A4B';
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.78 * pulse;

    // Two crossed crimson digital lock bands wrapping the fighter's torso
    ctx.beginPath();
    ctx.ellipse(cx, cy, 24, 9, 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 24, 9, -0.42, 0, Math.PI * 2);
    ctx.stroke();

    // Small glowing crimson padlock sigil floating above head
    const lx = pose.head.x;
    const ly = pose.head.y - 26;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = '#FF2A4B';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(lx, ly - 4, 4.5, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#450A0A';
    ctx.fillRect(lx - 6.5, ly - 4, 13, 10);
    ctx.strokeRect(lx - 6.5, ly - 4, 13, 10);
    ctx.fillStyle = '#FFE4E6';
    ctx.fillRect(lx - 1.2, ly - 1, 2.4, 4.2);

    // Compact remaining seconds readout beside padlock
    ctx.font = '800 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FDA4AF';
    ctx.fillText(`${fighter.skillLockoutTimer.toFixed(1)}s`, lx, ly - 12);
    ctx.restore();
  }

  private getLockoutTargetSourceLines(fighterId: FighterId, isDummy: boolean): {
    entityLabel: string;
    codeLines: string[];
    rowSymbols: [string, string, string, string];
  } {
    if (isDummy) {
      return {
        entityLabel: 'TRAINING_DUMMY',
        codeLines: [
          'const target = attach("training_dummy.bin");',
          'hook(target.m1_combo,    () => guard_stance());',
          'hook(target.skill_1,     () => auto_recovery());',
          'hook(target.skill_2,     () => hitstun_test());',
          'hook(target.ultimate,    () => reset_state());',
          'assert(root_privs === 0x00, "SUDO_OK");',
          'const slots = target.exportActiveSkills();',
          'prepareLockVector(slots, { ttl: 10000 });',
        ],
        rowSymbols: ['guard_stance()', 'auto_recovery()', 'hitstun_test()', 'reset_state()'],
      };
    }
    switch (fighterId) {
      case 'crimson':
        return {
          entityLabel: 'CRIMSON_SWORDSMAN',
          codeLines: [
            'const target = attach("crimson_edge.ts");',
            'hook(target.m1_combo,    () => katana_3hit());',
            'hook(target.skill_1,     () => iaido_blink());',
            'hook(target.skill_2,     () => blazing_wave());',
            'hook(target.ultimate,    () => asura_blood_moon());',
            'scan(target.awakened,    "phantom_quartet()");',
            'const slots = target.exportActiveSkills();',
            'prepareLockVector(slots, { ttl: 10000 });',
          ],
          rowSymbols: ['katana_3hit()', 'iaido_blink()', 'blazing_wave()', 'asura_blood_moon()'],
        };
      case 'azure':
        return {
          entityLabel: 'AZURE_MARTIAL_ARTIST',
          codeLines: [
            'const target = attach("azure_fist.ts");',
            'hook(target.m1_combo,    () => qi_4hit_rush());',
            'hook(target.skill_1,     () => sonic_palm());',
            'hook(target.skill_2,     () => meteor_dive());',
            'hook(target.ultimate,    () => dragon_ascension());',
            'scan(target.awakened,    "ten_thousand_fists()");',
            'const slots = target.exportActiveSkills();',
            'prepareLockVector(slots, { ttl: 10000 });',
          ],
          rowSymbols: ['qi_4hit_rush()', 'sonic_palm()', 'meteor_dive()', 'dragon_ascension()'],
        };
      case 'void':
        return {
          entityLabel: 'VOID_REAPER',
          codeLines: [
            'const target = attach("void_reaper.ts");',
            'hook(target.m1_combo,    () => scythe_cleave());',
            'hook(target.skill_1,     () => shadow_step());',
            'hook(target.skill_2,     () => soul_pull());',
            'hook(target.ultimate,    () => abyssal_eclipse());',
            'scan(target.awakened,    "singularity_collapse()");',
            'const slots = target.exportActiveSkills();',
            'prepareLockVector(slots, { ttl: 10000 });',
          ],
          rowSymbols: ['scythe_cleave()', 'shadow_step()', 'soul_pull()', 'abyssal_eclipse()'],
        };
      case 'tdl':
        return {
          entityLabel: 'THE_DARK_LORD',
          codeLines: [
            'const target = attach("dark_lord.sys");',
            'hook(target.m1_combo,    () => virabot_rush());',
            'hook(target.skill_1,     () => virabot_swarm());',
            'hook(target.skill_2,     () => crimson_volley());',
            'hook(target.ultimate,    () => vira_blade_lord());',
            'scan(target.awakened,    "vira_cataclysm()");',
            'const slots = target.exportActiveSkills();',
            'prepareLockVector(slots, { ttl: 10000 });',
          ],
          rowSymbols: ['virabot_rush()', 'virabot_swarm()', 'crimson_volley()', 'vira_blade_lord()'],
        };
      default:
        return {
          entityLabel: 'THE_ADMIN',
          codeLines: [
            'const target = attach("admin_root.sh");',
            'hook(target.m1_combo,    () => terminal_4hit());',
            'hook(target.skill_1,     () => ping_dash());',
            'hook(target.skill_2,     () => spawn_spike());',
            'hook(target.ultimate,    () => sudo_root_access());',
            'scan(target.awakened,    "rm_beam()");',
            'const slots = target.exportActiveSkills();',
            'prepareLockVector(slots, { ttl: 10000 });',
          ],
          rowSymbols: ['terminal_4hit()', 'ping_dash()', 'spawn_spike()', 'sudo_root_access()'],
        };
    }
  }

  private drawSystemLockoutOverlay(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    sim: DojoSimulation
  ): void {
    const t = sim.lockoutGrab.timer; // 0.00s -> 2.40s
    const lockedRows = sim.lockoutGrab.lockedRowsCount; // 0 -> 4
    const allLocked = lockedRows >= 4;
    const inspecting = t >= 0.4;
    const locking = t >= 1.4;
    const shattering = t >= 2.0;
    const shatterT = shattering ? Math.min(1, (t - 2.0) / 0.4) : 0;
    const enter = Math.min(1, t / 0.18);

    ctx.save();

    // 1. Sleek cinematic top/bottom letterbox framing the 2.4s sequence
    const barH = Math.round(Math.max(24, viewH * 0.068) * enter);
    ctx.fillStyle = 'rgba(3, 10, 7, 0.9)';
    ctx.fillRect(0, 0, viewW, barH);
    ctx.fillRect(0, viewH - barH, viewW, barH);
    const barAccent = allLocked ? '#FF2A4B' : '#00FF66';
    ctx.fillStyle = barAccent;
    ctx.fillRect(0, barH - 2, viewW, 2);
    ctx.fillRect(0, viewH - barH, viewW, 2);

    // 2. Subtle Matrix code rain in outer margins (leaving center fighters crisp and visible)
    ctx.save();
    ctx.font = '700 12px monospace';
    ctx.textAlign = 'center';
    const rainCols = Math.min(16, Math.max(8, Math.floor(viewW / 80)));
    const rainChars = ['0', '1', '>', 'A', 'F', '9', '_'];
    for (let c = 0; c < rainCols; c++) {
      const rx = ((c + 0.5) / rainCols) * viewW;
      // Keep central fighter band lighter so Admin & Opponent silhouettes stay crystal-clear
      const inCenterBand = Math.abs(rx - viewW * 0.5) < viewW * 0.22;
      const scroll = (sim.worldTime * (210 + (c % 3) * 65) + c * 97) % viewH;
      for (let r = 0; r < 3; r++) {
        const ry = (scroll + r * 52) % viewH;
        ctx.fillStyle = allLocked && r === 0 ? '#FF2A4B' : '#00FF66';
        ctx.globalAlpha = (1 - shatterT) * (inCenterBand ? 0.08 : r === 0 ? 0.34 : 0.15);
        ctx.fillText(rainChars[(Math.floor(t * 22) + c + r * 2) % rainChars.length], rx, ry);
      }
    }
    ctx.restore();

    // 3. Phase 1 (0.0s - 0.4s): Subtle target-lock reticle banner before Inspector window pops open
    if (!inspecting) {
      const pulse = 0.65 + Math.sin(t * 36) * 0.35;
      ctx.save();
      ctx.font = '800 13px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(0, 255, 102, ${pulse})`;
      ctx.fillText('> TARGET_LOCKED // MOUNTING MEMORY HOOK...', viewW * 0.5, barH + 26);
      ctx.restore();
      ctx.restore();
      return;
    }

    // 4. Centered Holographic Target Inspector Panel positioned DIRECTLY ABOVE the locked fighters!
    const winW = Math.min(520, Math.max(320, viewW * 0.48));
    const winH = Math.min(232, Math.max(182, viewH * 0.34));
    const winX = viewW * 0.5 - winW * 0.5;
    const winY = Math.max(barH + 14, viewH * 0.11);

    const sourceData = this.getLockoutTargetSourceLines(
      sim.lockoutGrab.victimFighterId,
      sim.lockoutGrab.victimIsDummy
    );

    if (!shattering) {
      const openT = Math.min(1, (t - 0.4) / 0.16);
      const scalePop = 0.72 + openT * 0.28;
      // Brief slam-shut compression right before 2.00s shatter!
      const slamT = t >= 1.94 ? Math.min(1, (t - 1.94) / 0.06) : 0;
      const scaleY = scalePop * (1 - slamT * 0.28);
      const jitterActive =
        (t >= 1.4 && (t - 1.4) % 0.15 < 0.05 && t < 1.98) || (allLocked && t < 1.95);
      const jitterX = jitterActive ? (seededNoise(Math.floor(t * 95), 1) - 0.5) * 9 : 0;
      const jitterY = jitterActive ? (seededNoise(Math.floor(t * 95), 2) - 0.5) * 6 : 0;

      ctx.save();
      ctx.translate(winX + winW * 0.5 + jitterX, winY + winH * 0.5 + jitterY);
      ctx.scale(scalePop, scaleY);
      ctx.translate(-winW * 0.5, -winH * 0.5);

      // Semi-transparent holographic dark glass
      ctx.fillStyle = 'rgba(4, 14, 10, 0.8)';
      ctx.fillRect(0, 0, winW, winH);

      // Subtle animated horizontal scanlines across glass
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, winW, winH);
      ctx.clip();
      const scanY = ((t * 220) % (winH + 30)) - 15;
      ctx.fillStyle = allLocked ? 'rgba(255, 42, 75, 0.14)' : 'rgba(0, 255, 102, 0.11)';
      ctx.fillRect(0, scanY, winW, 18);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
      for (let sy = 4; sy < winH; sy += 6) {
        ctx.fillRect(0, sy, winW, 1);
      }
      ctx.restore();

      // Sleek Corner Bracket Borders (instead of a heavy solid box)
      const borderColor = allLocked ? '#FF2A4B' : locking ? '#F43F5E' : '#00FF66';
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2.6;
      const br = 18;
      ctx.beginPath();
      ctx.moveTo(0, br); ctx.lineTo(0, 0); ctx.lineTo(br, 0);
      ctx.moveTo(winW - br, 0); ctx.lineTo(winW, 0); ctx.lineTo(winW, br);
      ctx.moveTo(0, winH - br); ctx.lineTo(0, winH); ctx.lineTo(br, winH);
      ctx.moveTo(winW - br, winH); ctx.lineTo(winW, winH); ctx.lineTo(winW, winH - br);
      ctx.stroke();

      // Faint hairline perimeter accent
      ctx.strokeStyle = allLocked ? 'rgba(255, 42, 75, 0.32)' : 'rgba(0, 255, 102, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, winW - 1, winH - 1);

      // Header bar with tiny glowing status dot + > INSPECTING TARGET_ENTITY...
      ctx.fillStyle = allLocked ? 'rgba(220, 38, 38, 0.26)' : 'rgba(0, 255, 102, 0.14)';
      ctx.fillRect(1, 1, winW - 2, 28);
      ctx.fillStyle = allLocked ? '#FF2A4B' : '#00FF66';
      ctx.beginPath();
      ctx.arc(14, 15, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '800 11.5px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = allLocked ? '#FECACA' : '#A7F3D0';
      const headerTxt = locking
        ? `> LOCKING TARGET_ENTITY :: ${sourceData.entityLabel}`
        : `> INSPECTING TARGET_ENTITY... [${sourceData.entityLabel}]`;
      ctx.fillText(headerTxt, 26, 15);

      // Phase 2A (0.40s - 1.02s): Rapid scrolling fighter-specific source code lines!
      if (t < 1.02) {
        const scrollT = (t - 0.4) / 0.62; // 0 -> 1
        ctx.save();
        ctx.beginPath();
        ctx.rect(12, 36, winW - 24, winH - 48);
        ctx.clip();
        ctx.font = '700 12px monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const lineH = 22;
        const lines = sourceData.codeLines;
        const scrollOffset = scrollT * lines.length * lineH * 1.15;
        for (let i = 0; i < lines.length * 2; i++) {
          const ly = 40 + i * lineH - scrollOffset;
          if (ly < 24 || ly > winH - 12) continue;
          const idx = i % lines.length;
          const isHighlight = idx >= 1 && idx <= 4;
          ctx.fillStyle = isHighlight ? '#00FF66' : 'rgba(167, 243, 208, 0.58)';
          ctx.fillText(lines[idx], 18, ly);
        }
        ctx.restore();
      } else {
        // Phase 2B & Phase 3 (1.02s - 2.00s): 4 Distinct Target Skill Rows + Bright Red Sequential Cursor!
        const rows: { id: string; sym: string }[] = [
          { id: '[01] M1_COMBO', sym: sourceData.rowSymbols[0] },
          { id: '[02] SKILL_1', sym: sourceData.rowSymbols[1] },
          { id: '[03] SKILL_2', sym: sourceData.rowSymbols[2] },
          { id: '[04] ULTIMATE', sym: sourceData.rowSymbols[3] },
        ];
        const rowStartY = 54;
        const rowStep = (winH - 72) / 4;
        const activeCursorRow = locking ? Math.min(3, Math.max(0, lockedRows - 1)) : -1;

        for (let i = 0; i < rows.length; i++) {
          const ry = rowStartY + i * rowStep;
          const isLocked = i < lockedRows;
          const isCursorOn = locking && i === activeCursorRow;

          // Row glass strip
          ctx.fillStyle = isLocked
            ? 'rgba(153, 27, 27, 0.34)'
            : 'rgba(6, 78, 59, 0.22)';
          ctx.fillRect(14, ry - 14, winW - 28, 28);

          // Bright red active cursor frame snapping down each row
          if (isCursorOn) {
            ctx.strokeStyle = '#FF2A4B';
            ctx.lineWidth = 2.2;
            ctx.strokeRect(14, ry - 14, winW - 28, 28);
            ctx.fillStyle = '#FF2A4B';
            ctx.fillRect(14, ry - 14, 5, 28);
          }

          ctx.font = '800 12.5px monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = isLocked ? '#FECACA' : '#ECFDF5';
          ctx.fillText(rows[i].id, 26, ry);

          // Real grabbed fighter function signature in center column
          ctx.font = '600 11px monospace';
          ctx.fillStyle = isLocked ? 'rgba(252, 165, 165, 0.65)' : 'rgba(167, 243, 208, 0.72)';
          ctx.fillText(rows[i].sym, 166, ry);

          // Right column status: [BLOCKED] stamped in glowing red or [HOOKED]
          ctx.font = '800 12.5px monospace';
          ctx.textAlign = 'right';
          if (isLocked) {
            ctx.fillStyle = '#FF2A4B';
            ctx.fillText('[BLOCKED]', winW - 22, ry);
          } else {
            ctx.fillStyle = '#00FF66';
            ctx.fillText('[TARGETED]', winW - 22, ry);
          }
        }

        // Brief crimson seal flash once all 4 rows are stamped [BLOCKED]
        if (allLocked && t < 1.94) {
          ctx.fillStyle = 'rgba(255, 42, 75, 0.16)';
          ctx.fillRect(0, 0, winW, winH);
        }
      }

      ctx.restore();
    } else {
      // 2.00s - 2.40s: Target Inspector Panel shatters outward into glowing emerald & crimson digital pixels!
      ctx.save();
      const shards = 24;
      for (let i = 0; i < shards; i++) {
        const col = i % 6;
        const row = Math.floor(i / 6);
        const baseX = winX + (col + 0.5) * (winW / 6);
        const baseY = winY + (row + 0.5) * (winH / 4);
        const ang = Math.atan2(baseY - (winY + winH * 0.5), baseX - viewW * 0.5) + (seededNoise(i, 11) - 0.5) * 0.55;
        const dist = shatterT * (180 + (i % 4) * 85);
        const sx = baseX + Math.cos(ang) * dist;
        const sy = baseY + Math.sin(ang) * dist + shatterT * shatterT * 70;
        const sw = (winW / 8) * (1 - shatterT * 0.45);
        const sh = (winH / 7) * (1 - shatterT * 0.45);

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(shatterT * (i % 2 === 0 ? 3.2 : -3.4));
        ctx.globalAlpha = Math.max(0, 1 - shatterT);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(220, 38, 38, 0.85)' : 'rgba(4, 24, 14, 0.88)';
        ctx.strokeStyle = i % 2 === 0 ? '#FF2A4B' : '#00FF66';
        ctx.lineWidth = 1.8;
        ctx.fillRect(-sw * 0.5, -sh * 0.5, sw, sh);
        ctx.strokeRect(-sw * 0.5, -sh * 0.5, sw, sh);
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private drawGuardArc(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    facing: 1 | -1,
    alpha: number,
    isParry: boolean
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const shieldX = x + facing * 24;
    const shieldY = y - 52;
    const startA = facing === 1 ? -1.1 : Math.PI - 1.1;

    ctx.strokeStyle = isParry
      ? `rgba(254, 249, 195, ${alpha})`
      : `rgba(251, 191, 36, ${alpha})`;
    ctx.lineWidth = isParry ? 7 : alpha > 0.7 ? 5.2 : 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(shieldX, shieldY, isParry ? 44 : 38, startA, startA + 2.2);
    ctx.stroke();

    if (isParry) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(shieldX, shieldY, 54, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawStaggerSparks(
    ctx: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    worldTime: number
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const ang = worldTime * 9 + (i * Math.PI * 2) / 3;
      const sx = hx + Math.cos(ang) * 18;
      const sy = hy + Math.sin(ang) * 6;
      ctx.fillStyle = i === 0 ? '#FEF08A' : '#F59E0B';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawVoidShadowStepTelegraph(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    worldTime: number
  ): void {
    const progress = Math.min(1, fighter.actionTime / Math.max(0.01, COMBAT_TUNING.VOID_SKILL1_TELEGRAPH));
    const tx = fighter.shadowDashTargetX;
    const ty = fighter.y;

    ctx.save();

    // 1. Directional low dark-smoke streak connecting vanish point -> 240px arrival spot
    const trailGrad = ctx.createLinearGradient(fighter.x, ty - 42, tx, ty - 42);
    trailGrad.addColorStop(0, 'rgba(15, 10, 26, 0.45)');
    trailGrad.addColorStop(0.55, 'rgba(88, 28, 135, 0.35)');
    trailGrad.addColorStop(1, 'rgba(168, 85, 247, 0.58)');
    ctx.strokeStyle = trailGrad;
    ctx.lineWidth = 10 * (1 - progress * 0.35);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fighter.x, ty - 44);
    ctx.lineTo(tx, ty - 44);
    ctx.stroke();

    // 2. Swirling dark-smoke cloud shrouding Void's origin
    for (let i = 0; i < 6; i++) {
      const ang = worldTime * 9 + (i * Math.PI * 2) / 6;
      const ox = fighter.x + Math.cos(ang) * (14 + progress * 10);
      const oy = ty - 48 + Math.sin(ang) * 28;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(12, 8, 22, 0.58)' : 'rgba(76, 29, 149, 0.42)';
      ctx.beginPath();
      ctx.arc(ox, oy, 15 - progress * 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Clear dark-smoke emergence telegraph cloud & contracting warning ring at destination (tx, ty)
    for (let i = 0; i < 7; i++) {
      const ang = -worldTime * 11 + (i * Math.PI * 2) / 7;
      const spread = (1 - progress * 0.45) * 24;
      const sx = tx + Math.cos(ang) * spread;
      const sy = ty - 48 + Math.sin(ang) * 32;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(10, 6, 20, 0.68)' : 'rgba(107, 33, 168, 0.48)';
      ctx.beginPath();
      ctx.arc(sx, sy, 12 + progress * 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground warning ellipse contracting as emergence approaches
    ctx.strokeStyle = `rgba(192, 132, 252, ${0.42 + progress * 0.5})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(tx, ty - 3, 44 - progress * 16, 11 - progress * 3, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawSlowMist(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    worldTime: number
  ): void {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const phase = worldTime * 5 + i * 1.57;
      const mx = x + Math.cos(phase) * 22;
      const my = y - 8 - ((worldTime * 22 + i * 7) % 18);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(147, 51, 234, 0.36)' : 'rgba(192, 132, 252, 0.3)';
      ctx.beginPath();
      ctx.arc(mx, my, 7.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawKoBanner(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    timer: number
  ): void {
    const progress = Math.min(1, (1.1 - timer) / 0.16);
    const scale = 1.65 - progress * 0.65;
    const alpha = Math.min(1, timer * 2.5);
    const fontSize = Math.round(Math.min(viewW, viewH) * 0.24);

    ctx.save();
    ctx.translate(viewW * 0.5, viewH * 0.45);
    ctx.rotate(-0.045);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;

    // Crimson brush slash behind K.O.
    ctx.fillStyle = 'rgba(220, 38, 38, 0.84)';
    ctx.beginPath();
    ctx.moveTo(-viewW * 0.55, -fontSize * 0.34);
    ctx.lineTo(viewW * 0.55, -fontSize * 0.46);
    ctx.lineTo(viewW * 0.52, fontSize * 0.38);
    ctx.lineTo(-viewW * 0.55, fontSize * 0.28);
    ctx.closePath();
    ctx.fill();

    ctx.font = `italic 900 ${fontSize}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(8, fontSize * 0.08);
    ctx.strokeStyle = '#05060A';
    ctx.strokeText('K.O.', 0, 0);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText('K.O.', 0, 0);
    ctx.restore();
  }

  private drawBloodStain(ctx: CanvasRenderingContext2D, st: BloodStainDecal): void {
    const fade = Math.min(1, st.life / 2.2);
    const baseAlpha = (st.surface === 'floor' ? 0.72 : 0.54) * fade;
    ctx.save();
    ctx.globalAlpha = baseAlpha;
    ctx.translate(st.x, st.y);

    if (st.surface === 'floor') {
      // Sleek perspective-flattened blood pool + directional forward splash streaks
      ctx.fillStyle = st.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, st.rx * 1.18, st.ry * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#450a0a';
      ctx.beginPath();
      ctx.ellipse(st.rx * 0.12, 0, st.rx * 0.65, st.ry * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      // Razor-thin directional ground splash streaks
      ctx.fillStyle = st.color;
      for (let i = 0; i < st.dropletCount; i++) {
        const n1 = seededNoise(st.seed, i);
        const n2 = seededNoise(st.seed, i + 11);
        const n3 = seededNoise(st.seed, i + 23);
        const sx = (n1 - 0.5) * st.rx * 2.6;
        const sy = (n2 - 0.5) * st.ry * 1.4;
        const len = 4 + n3 * 12;
        ctx.beginPath();
        ctx.ellipse(sx, sy, len, 0.9 + n2 * 1.1, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // Wall splatter: kinetic directional ink-splatter fan + pointed splash streaks + thin gravity drips
    const sprayDir = Math.cos(st.angle) >= 0 ? 1 : -1;
    const baseRad = Math.min(st.rx, 18);

    // Tapered jagged splash rays radiating along impact direction
    ctx.fillStyle = st.color;
    const rays = 5 + (st.dropletCount % 4);
    for (let i = 0; i < rays; i++) {
      const n1 = seededNoise(st.seed, i * 2);
      const n2 = seededNoise(st.seed, i * 2 + 1);
      const n3 = seededNoise(st.seed, i + 19);
      const ang = st.angle + (n1 - 0.5) * 1.85;
      const len = baseRad * (0.9 + n2 * 1.9);
      const halfW = 1.4 + n3 * 3.1;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const px = -sin;
      const py = cos;

      ctx.beginPath();
      ctx.moveTo(px * halfW, py * halfW);
      ctx.lineTo(cos * len, sin * len);
      ctx.lineTo(-px * halfW, -py * halfW);
      ctx.closePath();
      ctx.fill();
    }

    // Irregular jagged core blot (compressed ellipse, never a big cartoon circle)
    ctx.fillStyle = '#5c0b0b';
    ctx.beginPath();
    ctx.ellipse(0, 0, baseRad * 0.52, baseRad * 0.34, st.angle, 0, Math.PI * 2);
    ctx.fill();

    // Fine satellite spray specks
    ctx.fillStyle = st.color;
    for (let i = 0; i < st.dropletCount; i++) {
      const a = st.angle + (seededNoise(st.seed, i + 31) - 0.5) * 2.4;
      const dist = baseRad * (0.7 + seededNoise(st.seed, i + 43) * 2.1);
      const dx = Math.cos(a) * dist + sprayDir * 4;
      const dy = Math.sin(a) * dist;
      const rx = 1.6 + seededNoise(st.seed, i + 57) * 3.4;
      const ry = 0.7 + seededNoise(st.seed, i + 67) * 1.3;
      ctx.beginPath();
      ctx.ellipse(dx, dy, rx, ry, a, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2 thin vertical gravity drip trails down the dojo wall
    ctx.strokeStyle = '#6b0f14';
    ctx.lineCap = 'round';
    for (let d = 0; d < 2; d++) {
      const dx = (seededNoise(st.seed, 80 + d) - 0.5) * baseRad * 0.9;
      const dripLen = 14 + seededNoise(st.seed, 90 + d) * 34;
      ctx.lineWidth = 1.2 + d * 0.5;
      ctx.beginPath();
      ctx.moveTo(dx, 2);
      ctx.lineTo(dx, dripLen);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawStoneCrack(
    ctx: CanvasRenderingContext2D,
    crack: StoneCrackDecal,
    worldTime: number
  ): void {
    const decalAlpha =
      crack.fadeOutTimer >= 0
        ? Math.max(0, Math.min(1, crack.fadeOutTimer / COMBAT_TUNING.DECAL_FADE_DURATION))
        : 1;
    ctx.save();
    ctx.globalAlpha = decalAlpha;
    ctx.translate(crack.x, crack.y);
    const rays = crack.surface === 'floor' ? 7 : 6;
    const pulse = 0.72 + Math.sin(worldTime * 4.2 + crack.seed) * 0.28;
    const isFloor = crack.surface === 'floor';

    // Impact crater chipped center pit
    ctx.fillStyle = '#040508';
    ctx.beginPath();
    ctx.ellipse(0, 0, 10 * crack.scale, (isFloor ? 3.2 : 7) * crack.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    interface CrackSeg {
      m1x: number;
      m1y: number;
      m2x: number;
      m2y: number;
      ex: number;
      ey: number;
      fx: number;
      fy: number;
      w: number;
    }
    const segs: CrackSeg[] = [];

    for (let i = 0; i < rays; i++) {
      const n1 = seededNoise(crack.seed, i * 4);
      const n2 = seededNoise(crack.seed, i * 4 + 1);
      const n3 = seededNoise(crack.seed, i * 4 + 2);
      const n4 = seededNoise(crack.seed, i * 4 + 3);

      let ang: number;
      if (isFloor) {
        ang = (i / (rays - 1)) * Math.PI * 0.96 + 0.02 + (n1 - 0.5) * 0.22;
      } else {
        const base = crack.dir === 1 ? 0 : Math.PI;
        ang = base + (i / (rays - 1) - 0.5) * 2.1 + (n1 - 0.5) * 0.2;
      }

      const len = (34 + n2 * 64) * crack.scale;
      const yScale = isFloor ? 0.26 : 1;
      const m1x = Math.cos(ang) * len * 0.36 + (n3 - 0.5) * 10 * crack.scale;
      const m1y = Math.sin(ang) * len * 0.36 * yScale + (n4 - 0.5) * 4 * crack.scale;
      const m2x = Math.cos(ang) * len * 0.72 + (n4 - 0.5) * 14 * crack.scale;
      const m2y = Math.sin(ang) * len * 0.72 * yScale + (n1 - 0.5) * 5 * crack.scale;
      const ex = Math.cos(ang) * len;
      const ey = Math.sin(ang) * len * yScale;

      // Secondary hairline fork branching off mid-segment
      const forkAng = ang + (n3 > 0.5 ? 0.45 : -0.45);
      const forkLen = len * (0.28 + n4 * 0.18);
      const fx = m1x + Math.cos(forkAng) * forkLen;
      const fy = m1y + Math.sin(forkAng) * forkLen * yScale;

      segs.push({ m1x, m1y, m2x, m2y, ex, ey, fx, fy, w: (2.2 + n2 * 1.4) * crack.scale });
    }

    // Tapered dark basalt fissures (thick at crater -> sharp 0.6px hairline tip)
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    for (const s of segs) {
      // Subtle moonlit stone bevel on upper edge
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(s.m1x, s.m1y - 1);
      ctx.lineTo(s.m2x, s.m2y - 0.8);
      ctx.stroke();

      // Root segment (thickest)
      ctx.strokeStyle = '#050609';
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(s.m1x, s.m1y);
      ctx.stroke();

      // Mid segment (narrower)
      ctx.lineWidth = Math.max(1, s.w * 0.58);
      ctx.beginPath();
      ctx.moveTo(s.m1x, s.m1y);
      ctx.lineTo(s.m2x, s.m2y);
      ctx.stroke();

      // Hairline tip + branching fork
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(s.m2x, s.m2y);
      ctx.lineTo(s.ex, s.ey);
      ctx.moveTo(s.m1x, s.m1y);
      ctx.lineTo(s.fx, s.fy);
      ctx.stroke();
    }

    // Persistent glowing molten inner veins near the crater core (single composite switch)
    if (crack.molten) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, 68, 34, ${(0.75 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.6 * crack.scale;
      ctx.beginPath();
      for (const s of segs) {
        ctx.moveTo(0, 0);
        ctx.lineTo(s.m1x, s.m1y);
        ctx.lineTo(s.m2x * 0.85, s.m2y * 0.85);
      }
      ctx.stroke();

      ctx.strokeStyle = `rgba(254, 240, 138, ${(0.62 * pulse).toFixed(3)})`;
      ctx.lineWidth = 0.8 * crack.scale;
      ctx.beginPath();
      for (const s of segs) {
        ctx.moveTo(0, 0);
        ctx.lineTo(s.m1x * 0.72, s.m1y * 0.72);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawMoltenScar(
    ctx: CanvasRenderingContext2D,
    scar: MoltenScarDecal,
    worldTime: number
  ): void {
    const pulse = 0.74 + Math.sin(worldTime * 5.2 + scar.x1 * 0.05) * 0.26;
    const cool = Math.max(0.42, 1 - scar.age * 0.03);
    const dx = scar.x2 - scar.x1;
    const dy = scar.y2 - scar.y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const midX = (scar.x1 + scar.x2) * 0.5;
    const midY = (scar.y1 + scar.y2) * 0.5;

    // Razor-tapered needle-tip blade gash (0px ends -> sharp core peak, never a blunt tube)
    const halfW = scar.kind === 'air' ? Math.min(4.2, scar.thickness * 0.55) : Math.min(3.6, scar.thickness * 0.48);

    const decalAlpha =
      scar.fadeOutTimer >= 0
        ? Math.max(0, Math.min(1, scar.fadeOutTimer / COMBAT_TUNING.DECAL_FADE_DURATION))
        : 1;
    ctx.save();
    ctx.globalAlpha = decalAlpha;
    // 1. Charred obsidian scorch trench for ground scars
    if (scar.kind === 'ground') {
      ctx.fillStyle = 'rgba(4, 5, 8, 0.92)';
      ctx.beginPath();
      ctx.moveTo(scar.x1, scar.y1);
      ctx.quadraticCurveTo(midX + nx * halfW * 1.9, midY + ny * halfW * 1.9, scar.x2, scar.y2);
      ctx.quadraticCurveTo(midX - nx * halfW * 1.9, midY - ny * halfW * 1.9, scar.x1, scar.y1);
      ctx.closePath();
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'lighter';
    // 2. Soft outer ember bloom (tapered diamond)
    ctx.fillStyle = `rgba(255, 42, 75, ${(0.34 * cool * pulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(scar.x1, scar.y1);
    ctx.quadraticCurveTo(midX + nx * halfW * 2.1, midY + ny * halfW * 2.1, scar.x2, scar.y2);
    ctx.quadraticCurveTo(midX - nx * halfW * 2.1, midY - ny * halfW * 2.1, scar.x1, scar.y1);
    ctx.closePath();
    ctx.fill();

    // 3. Sharp crimson-vermilion molten seam
    ctx.fillStyle = `rgba(255, 78, 52, ${(0.78 * cool * pulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(scar.x1, scar.y1);
    ctx.quadraticCurveTo(midX + nx * halfW * 0.85, midY + ny * halfW * 0.85, scar.x2, scar.y2);
    ctx.quadraticCurveTo(midX - nx * halfW * 0.85, midY - ny * halfW * 0.85, scar.x1, scar.y1);
    ctx.closePath();
    ctx.fill();

    // 4. Razor-thin incandescent amber-white core filament
    ctx.fillStyle = `rgba(254, 243, 199, ${(0.92 * cool * pulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(scar.x1, scar.y1);
    ctx.quadraticCurveTo(midX + nx * halfW * 0.28, midY + ny * halfW * 0.28, scar.x2, scar.y2);
    ctx.quadraticCurveTo(midX - nx * halfW * 0.28, midY - ny * halfW * 0.28, scar.x1, scar.y1);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawRockDebris(ctx: CanvasRenderingContext2D, r: RockDebrisVfx): void {
    const alpha = Math.min(1, r.life * 2.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(r.x, r.y);
    ctx.rotate(r.angle);

    ctx.beginPath();
    for (let i = 0; i < r.sides; i++) {
      const a = (i / r.sides) * Math.PI * 2;
      const rad = r.size * (i % 2 === 0 ? 1 : 0.72);
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    ctx.fillStyle = r.glowing ? '#451a1a' : '#262b38';
    ctx.fill();
    ctx.strokeStyle = r.glowing ? '#fb923c' : '#64748b';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }

  private drawSmearWedge(ctx: CanvasRenderingContext2D, sm: SmearWedgeVfx): void {
    const t = sm.life / sm.maxLife;
    if (t <= 0.01) return;

    // Derive curved motion-blur control points bowed along swing velocity for sakuga smear arcs
    const baseMidX = (sm.p0x + sm.p3x) * 0.5;
    const baseMidY = (sm.p0y + sm.p3y) * 0.5;
    const tipMidX = (sm.p1x + sm.p2x) * 0.5;
    const tipMidY = (sm.p1y + sm.p2y) * 0.5;
    const radialX = tipMidX - baseMidX;
    const radialY = tipMidY - baseMidY;
    const radialLen = Math.hypot(radialX, radialY) || 1;
    const bowOut = Math.min(26, radialLen * 0.22);
    const tipCtrlX = tipMidX + (radialX / radialLen) * bowOut;
    const tipCtrlY = tipMidY + (radialY / radialLen) * bowOut;
    const baseCtrlX = baseMidX + (radialX / radialLen) * (bowOut * 0.28);
    const baseCtrlY = baseMidY + (radialY / radialLen) * (bowOut * 0.28);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Wide translucent curved motion-blur fan
    ctx.globalAlpha = t * 0.44;
    ctx.fillStyle = sm.color;
    ctx.beginPath();
    ctx.moveTo(sm.p0x, sm.p0y);
    ctx.lineTo(sm.p1x, sm.p1y);
    ctx.quadraticCurveTo(tipCtrlX, tipCtrlY, sm.p2x, sm.p2y);
    ctx.lineTo(sm.p3x, sm.p3y);
    ctx.quadraticCurveTo(baseCtrlX, baseCtrlY, sm.p0x, sm.p0y);
    ctx.closePath();
    ctx.fill();

    // 2. Inner high-speed velocity streaks inside the smear wedge
    ctx.globalAlpha = t * 0.58;
    ctx.strokeStyle = sm.color;
    ctx.lineWidth = Math.max(1.2, 2.2 * t);
    ctx.lineCap = 'round';
    for (let s = 0; s < 2; s++) {
      const f = s === 0 ? 0.55 : 0.78;
      const sx = sm.p0x + (sm.p1x - sm.p0x) * f;
      const sy = sm.p0y + (sm.p1y - sm.p0y) * f;
      const ex = sm.p3x + (sm.p2x - sm.p3x) * f;
      const ey = sm.p3y + (sm.p2y - sm.p3y) * f;
      const cx = baseCtrlX + (tipCtrlX - baseCtrlX) * f;
      const cy = baseCtrlY + (tipCtrlY - baseCtrlY) * f;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.stroke();
    }

    // 3. Crisp white-hot leading tip arc
    ctx.globalAlpha = t * 0.88;
    ctx.strokeStyle = sm.coreColor;
    ctx.lineWidth = 3.2 * t + 0.8;
    ctx.beginPath();
    ctx.moveTo(sm.p1x, sm.p1y);
    ctx.quadraticCurveTo(tipCtrlX, tipCtrlY, sm.p2x, sm.p2y);
    ctx.stroke();
    ctx.restore();
  }

  private drawCrackleBolt(ctx: CanvasRenderingContext2D, cb: CrackleBoltVfx): void {
    const t = cb.life / cb.maxLife;
    if (t <= 0.01) return;
    // Stepped-leader rapid growth in first 22% of life -> return-stroke flare -> smooth afterglow
    const age = 1 - t;
    const leaderFrac = Math.min(1, age / 0.22);
    const returnFlare = age >= 0.18 && age <= 0.36 ? 1.35 : 1.0;

    const segments = 8;
    // Quantized ~30 Hz bolt shape re-roll (never erratic 60Hz jitter)
    const stepSeed = cb.seed + Math.floor((cb.maxLife - cb.life) * 30);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';

    const dx = (cb.x2 - cb.x1) * leaderFrac;
    const dy = (cb.y2 - cb.y1) * leaderFrac;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    const pts: Array<{ x: number; y: number }> = [{ x: cb.x1, y: cb.y1 }];
    for (let i = 1; i < segments; i++) {
      const f = i / segments;
      const env = Math.sin(f * Math.PI);
      const jitter = (seededNoise(stepSeed, i) - 0.5) * 32 * (0.4 + 0.6 * env);
      pts.push({
        x: cb.x1 + dx * f + nx * jitter,
        y: cb.y1 + dy * f + ny * jitter,
      });
    }
    pts.push({ x: cb.x1 + dx, y: cb.y1 + dy });

    const traceMain = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    };

    // 1. Wide outer corona halo
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(0.55, t * 0.72 * returnFlare);
    ctx.strokeStyle = cb.color;
    ctx.lineWidth = (6.8 * t + 2.0) * returnFlare;
    traceMain();
    ctx.stroke();

    // 2. Saturated main lightning trunk
    ctx.globalAlpha = Math.min(1, t * 1.48 * returnFlare);
    ctx.strokeStyle = cb.color;
    ctx.lineWidth = (2.8 * t + 0.9) * returnFlare;
    traceMain();
    ctx.stroke();

    // 3. Branching tree: 3 secondary forks + fine tertiary twigs
    for (let b = 0; b < 3; b++) {
      const anchorIdx = Math.min(pts.length - 2, 2 + b * 2);
      const anchor = pts[anchorIdx];
      const side = b % 2 === 0 ? 1 : -1;
      const branchLen = len * (0.2 + seededNoise(stepSeed, 20 + b) * 0.18);
      const mx = anchor.x + (dx / len) * branchLen * 0.45 + nx * side * branchLen * 0.42;
      const my = anchor.y + (dy / len) * branchLen * 0.45 + ny * side * branchLen * 0.42;
      const bx = anchor.x + (dx / len) * branchLen * 0.78 + nx * side * branchLen * 0.78;
      const by = anchor.y + (dy / len) * branchLen * 0.78 + ny * side * branchLen * 0.78;

      ctx.globalAlpha = Math.min(0.88, t * 1.15);
      ctx.strokeStyle = cb.color;
      ctx.lineWidth = Math.max(0.85, 1.65 * t);
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      ctx.lineTo(mx, my);
      ctx.lineTo(bx, by);
      ctx.stroke();

      // White-hot inner filament on fork
      ctx.globalAlpha = Math.min(0.85, t * 1.1);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(0.5, 0.75 * t);
      ctx.stroke();

      // Tertiary fine twig splitting off fork midpoint
      const twigX = mx + (dx / len) * branchLen * 0.38 - nx * side * branchLen * 0.24;
      const twigY = my + (dy / len) * branchLen * 0.38 - ny * side * branchLen * 0.24;
      ctx.globalAlpha = Math.min(0.65, t * 0.85);
      ctx.strokeStyle = cb.color;
      ctx.lineWidth = Math.max(0.55, 0.9 * t);
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(twigX, twigY);
      ctx.stroke();
    }

    // 4. Thin white-hot main filament core
    ctx.globalAlpha = Math.min(1, t * 1.55);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(0.9, 1.25 * t * returnFlare);
    traceMain();
    ctx.stroke();
    ctx.restore();
  }

  private drawGroundShadow(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const height = Math.max(0, ARENA.FLOOR_Y - y);
    const factor = Math.max(0.28, 1 - height / 360);
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.52 * factor).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, ARENA.FLOOR_Y + 3, 28 * factor, 7 * factor, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawScarf(
    ctx: CanvasRenderingContext2D,
    scarf: ScarfNode[],
    mainColor: string,
    highlightColor: string,
    flameMode = false,
    worldTime = 0
  ): void {
    if (scarf.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (flameMode) {
      // Asura Blazing Crimson Flame-Ribbon Scarf!
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < scarf.length - 1; i++) {
        const a = scarf[i];
        const b = scarf[i + 1];
        const flick = Math.sin(worldTime * 28 + i * 1.6) * 3.5;
        const w = (15.5 + flick) * (1 - i / (scarf.length + 1.4));
        ctx.strokeStyle = 'rgba(255, 42, 75, 0.62)';
        ctx.lineWidth = Math.max(3, w);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y - Math.abs(flick) * 0.6);
        ctx.stroke();

        ctx.strokeStyle = i < 2 ? '#F97316' : '#FEF08A';
        ctx.lineWidth = Math.max(1.5, w * 0.42);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y - Math.abs(flick) * 0.4);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let i = 0; i < scarf.length - 1; i++) {
      const a = scarf[i];
      const b = scarf[i + 1];
      const width = (flameMode ? 11 : 9.2) * (1 - i / (scarf.length + 1.1));
      ctx.strokeStyle = flameMode ? (i < 2 ? '#DC2626' : '#FF2A4B') : i < 2 ? mainColor : highlightColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    ctx.fillStyle = flameMode ? '#FF2A4B' : mainColor;
    ctx.beginPath();
    ctx.arc(scarf[0].x, scarf[0].y, flameMode ? 6.4 : 5.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawAdminBinaryScarf(
    ctx: CanvasRenderingContext2D,
    scarf: ScarfNode[],
    awakened = false,
    worldTime = 0,
    impactColor?: string
  ): void {
    if (scarf.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (!impactColor && awakened) {
      // Awakened energized emerald data-stream glow behind the thin scarf
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < scarf.length - 1; i++) {
        const a = scarf[i];
        const b = scarf[i + 1];
        const w = 10.5 * (1 - i / (scarf.length + 1.2));
        ctx.strokeStyle = 'rgba(0, 255, 102, 0.44)';
        ctx.lineWidth = Math.max(2.5, w);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Thin, sleek obsidian scarf body with glowing emerald edge filament
    for (let i = 0; i < scarf.length - 1; i++) {
      const a = scarf[i];
      const b = scarf[i + 1];
      const w = (awakened ? 6.4 : 5.6) * (1 - i / (scarf.length + 1.3));
      ctx.strokeStyle = impactColor ?? '#070A09';
      ctx.lineWidth = Math.max(1.8, w);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      if (!impactColor) {
        ctx.strokeStyle = awakened ? '#6EE7B7' : '#00FF66';
        ctx.lineWidth = Math.max(1.0, w * 0.28);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y - w * 0.32);
        ctx.lineTo(b.x, b.y - w * 0.32);
        ctx.stroke();
      }
    }

    // Compact neck collar knot
    ctx.fillStyle = impactColor ?? '#070A09';
    ctx.beginPath();
    ctx.arc(scarf[0].x, scarf[0].y, 4.4, 0, Math.PI * 2);
    ctx.fill();

    // Crisp miniature scrolling binary glyphs ('0' / '1') trailing along the scarf tail
    if (!impactColor) {
      ctx.font = '800 7px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const bitTick = Math.floor(worldTime * (awakened ? 16 : 9));
      for (let i = 1; i < scarf.length; i++) {
        const node = scarf[i];
        const bit = (bitTick + i * 3) % 2 === 0 ? '0' : '1';
        ctx.globalAlpha = (awakened ? 0.96 : 0.8) * (1 - i / (scarf.length + 1.5));
        ctx.fillStyle = awakened && i % 2 === 1 ? '#ECFDF5' : '#00FF66';
        ctx.fillText(bit, node.x, node.y + (i % 2 === 0 ? -1.5 : 2));
      }
    }

    ctx.restore();
  }

  private drawVoidTatteredCloak(
    ctx: CanvasRenderingContext2D,
    scarf: ScarfNode[],
    awakened = false,
    worldTime = 0,
    impactColor?: string
  ): void {
    if (scarf.length < 3) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const n = scarf.length;
    const anchor = scarf[0];
    // Infer windward cloak direction cleanly from Verlet ribbon so idle & moving drapes both billow gracefully
    const tailDx = scarf[n - 1].x - anchor.x;
    const drapeSign = Math.abs(tailDx) > 3 ? Math.sign(tailDx) : -1;

    // Draw 3 overlapping tattered dark-violet cloak strips with tapered ragged tips
    const strips: Array<{
      yOffset: number;
      xBias: number;
      baseW: number;
      lenScale: number;
      phase: number;
      fill: string;
      rim: string;
    }> = [
      {
        yOffset: 4,
        xBias: drapeSign * 14,
        baseW: awakened ? 11.5 : 9.5,
        lenScale: 1.08,
        phase: 0.4,
        fill: impactColor ?? (awakened ? '#1B0B32' : '#160D28'),
        rim: impactColor ?? (awakened ? '#9333EA' : '#4C1D95'),
      },
      {
        yOffset: 0,
        xBias: drapeSign * 6,
        baseW: awakened ? 9.5 : 8.0,
        lenScale: 0.96,
        phase: 1.9,
        fill: impactColor ?? (awakened ? '#2A104C' : '#21133B'),
        rim: impactColor ?? (awakened ? '#E11D48' : '#6D28D9'),
      },
      {
        yOffset: 9,
        xBias: drapeSign * 22,
        baseW: awakened ? 7.2 : 6.0,
        lenScale: 0.86,
        phase: 3.3,
        fill: impactColor ?? '#120A21',
        rim: impactColor ?? (awakened ? '#C084FC' : '#5B21B6'),
      },
    ];

    for (let s = 0; s < strips.length; s++) {
      const st = strips[s];
      const spine: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const flutter = Math.sin(worldTime * 9.5 + st.phase + i * 1.25) * (1.8 + u * 4.5);
        const px = anchor.x + (scarf[i].x - anchor.x) * st.lenScale + st.xBias * u + flutter * 0.4;
        const py = anchor.y + (scarf[i].y - anchor.y) * st.lenScale + st.yOffset * u + u * 18 + flutter * 0.55;
        spine.push({ x: px, y: py });
      }

      // Build smooth tapered tattered ribbon around curved spine (never self-intersects when vertical)
      ctx.fillStyle = st.fill;
      ctx.beginPath();
      ctx.moveTo(spine[0].x, spine[0].y - 3);
      for (let i = 1; i < n; i++) {
        const u = i / (n - 1);
        const w = st.baseW * (1 - u * 0.72);
        ctx.lineTo(spine[i].x + drapeSign * w * 0.42, spine[i].y - w * 0.55);
      }
      // Sharp tattered forked tip
      const last = spine[n - 1];
      ctx.lineTo(last.x + drapeSign * 11, last.y + 4);
      ctx.lineTo(last.x + drapeSign * 3, last.y + 6);
      ctx.lineTo(last.x + drapeSign * 7, last.y + 11);
      for (let i = n - 1; i >= 0; i--) {
        const u = i / (n - 1);
        const w = st.baseW * (1 - u * 0.65);
        ctx.lineTo(spine[i].x - drapeSign * w * 0.35, spine[i].y + w * 0.85);
      }
      ctx.closePath();
      ctx.fill();

      if (!impactColor) {
        // Crisp tattered edge highlight along upper contour
        ctx.strokeStyle = st.rim;
        ctx.lineWidth = s === 1 ? 1.8 : 1.3;
        ctx.beginPath();
        ctx.moveTo(spine[0].x, spine[0].y - 2);
        for (let i = 1; i < n; i++) {
          const u = i / (n - 1);
          const w = st.baseW * (1 - u * 0.72);
          ctx.lineTo(spine[i].x + drapeSign * w * 0.42, spine[i].y - w * 0.55);
        }
        ctx.stroke();
      }
    }

    // Shoulder mantle collar clasp
    ctx.fillStyle = impactColor ?? '#2E1065';
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y + 1, 6.0, 0, Math.PI * 2);
    ctx.fill();
    if (!impactColor) {
      ctx.fillStyle = awakened ? '#FF2A5B' : '#A855F7';
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y + 1, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, proj: ProjectileVfx, worldTime = 0): void {
    const t = proj.life / proj.maxLife;
    const alpha = Math.min(1, t * 2.4);
    const r = proj.radius;
    const hh = proj.height * 0.5;

    ctx.save();
    ctx.translate(proj.x, proj.y);

    if (proj.kind === 'crimson_crescent' || proj.kind === 'code_crescent') {
      // Goi 2: Calligraphic razor sword-wave (proj.angle already encodes exact 360deg left/right flight direction!)
      const isCode = proj.kind === 'code_crescent';
      ctx.rotate(proj.angle);

      // 0. Dark ink contrast wake behind crescent so sword wave pops on every stage
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.52;
      ctx.fillStyle = '#09070f';
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, -hh * 1.12);
      ctx.quadraticCurveTo(r * 1.28, 0, -r * 0.85, hh * 1.12);
      ctx.quadraticCurveTo(-r * 0.08, 0, -r * 0.85, -hh * 1.12);
      ctx.closePath();
      ctx.fill();

      // 1. Wide luminous outer aura
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = isCode ? '#059669' : '#DC2626';
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -hh * 1.16);
      ctx.quadraticCurveTo(r * 1.32, 0, -r * 0.6, hh * 1.16);
      ctx.quadraticCurveTo(r * 0.2, 0, -r * 0.6, -hh * 1.16);
      ctx.closePath();
      ctx.fill();

      // 2. Main saturated sword-wave body with ragged torn trailing edge
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.96;
      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, -hh);
      ctx.quadraticCurveTo(r * 1.08, 0, -r * 0.34, hh);
      // Torn trailing edge notches
      ctx.lineTo(r * 0.16, hh * 0.56);
      ctx.lineTo(-r * 0.12, hh * 0.24);
      ctx.lineTo(r * 0.36, 0);
      ctx.lineTo(-r * 0.12, -hh * 0.24);
      ctx.lineTo(r * 0.16, -hh * 0.56);
      ctx.closePath();
      ctx.fill();

      // 3. Needle-sharp white-hot leading cutting edge
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = proj.coreColor;
      ctx.lineWidth = isCode ? 3.5 : 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, -hh * 0.86);
      ctx.quadraticCurveTo(r * 0.94, 0, -r * 0.14, hh * 0.86);
      ctx.stroke();

      // 4. Staggered outer wind-shear filament + oriented diamond ember shards
      ctx.globalAlpha = alpha * 0.58;
      ctx.strokeStyle = proj.coreColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(r * 0.08, -hh * 0.98);
      ctx.quadraticCurveTo(r * 1.22, 0, r * 0.08, hh * 0.98);
      ctx.stroke();

      ctx.fillStyle = isCode ? '#ECFDF5' : proj.coreColor;
      for (let i = 0; i < 4; i++) {
        const ey = (i - 1.5) * hh * 0.42;
        const ex = -r * (0.45 + ((worldTime * 18 + i * 0.37) % 0.65));
        ctx.globalAlpha = alpha * (0.45 + (i % 2) * 0.35);
        ctx.beginPath();
        ctx.moveTo(ex + 6, ey);
        ctx.lineTo(ex, ey - 1.6);
        ctx.lineTo(ex - 7, ey);
        ctx.lineTo(ex, ey + 1.6);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
      return;
    }

    if (proj.kind === 'dragon_head') {
      // P2 POLISH: Rapid-fire Dragon-Qi Martial Fist / Air-Blast (crisp shock-fist + subtle dragon-qi wisps, reserving full Thanh Long for the finisher!)
      ctx.rotate(proj.angle);
      const pulse = 0.94 + Math.sin(worldTime * 44 + proj.x * 0.03) * 0.06;

      // Tapered ink-cyan slipstream wake trailing behind the energy fist
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      const wakePts = [
        { x: r * 0.35, y: 0 },
        { x: -r * 0.8, y: Math.sin(worldTime * 30 + proj.x * 0.02) * r * 0.12 },
        { x: -r * 2.0, y: -Math.sin(worldTime * 30 + proj.x * 0.02) * r * 0.14 },
        { x: -r * 2.9, y: 0 },
      ];
      drawTaperedRibbon(ctx, wakePts, r * 0.72, 1.5, '#0c2430', alpha * 0.58);
      drawTaperedRibbon(ctx, wakePts, r * 0.42, 1.0, '#38bdf8', alpha * 0.72);
      ctx.restore();

      // Aerodynamic crescent shock-front (punch air-wave)
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.65;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = r * 0.18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, -r * 0.62 * pulse);
      ctx.quadraticCurveTo(r * 0.75, -r * 0.42 * pulse, r * 1.12 * pulse, 0);
      ctx.quadraticCurveTo(r * 0.75, r * 0.42 * pulse, -r * 0.45, r * 0.62 * pulse);
      ctx.stroke();

      // Glowing compressed martial qi fist silhouette (knuckle-front dome + tapered back)
      const fistGrad = ctx.createRadialGradient(r * 0.35, 0, r * 0.08, r * 0.1, 0, r * 0.95);
      fistGrad.addColorStop(0, '#ffffff');
      fistGrad.addColorStop(0.35, '#bae6fd');
      fistGrad.addColorStop(0.75, '#0ea5e9');
      fistGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = fistGrad;
      ctx.beginPath();
      ctx.moveTo(r * 0.95 * pulse, -r * 0.16);
      ctx.quadraticCurveTo(r * 1.08 * pulse, 0, r * 0.95 * pulse, r * 0.16);
      ctx.quadraticCurveTo(r * 0.3, r * 0.48 * pulse, -r * 0.65, r * 0.28);
      ctx.quadraticCurveTo(-r * 0.95, 0, -r * 0.65, -r * 0.28);
      ctx.quadraticCurveTo(r * 0.3, -r * 0.48 * pulse, r * 0.95 * pulse, -r * 0.16);
      ctx.closePath();
      ctx.fill();

      // Subtle hint of dragon-qi amber spark & whisker streak
      ctx.globalCompositeOperation = 'source-over';
      drawCalligraphicQiWisp(ctx, -r * 0.75, -r * 0.24, 0.1, r * 0.95, r * 0.12, alpha * 0.65);

      ctx.restore();
      return;
    }

    if (proj.kind === 'azure_dragon_punch') {
      // P2 OVERHAUL: Full undulating v4 Thanh Long Ink-Wash Dragon + swirling wind ribbons (source-over so obsidian ink never bleaches!)
      ctx.globalCompositeOperation = 'source-over';
      const elapsedAge = Math.max(0, proj.maxLife - proj.life);
      const dir = proj.facing;
      const bodyLen = 360;
      const spinePts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < 14; i++) {
        const u = i / 13;
        const bx = -dir * u * bodyLen;
        const waveAmp = 14 + u * 34;
        const by = Math.sin(elapsedAge * 16 - u * Math.PI * 2.45) * waveAmp;
        spinePts.push({ x: bx, y: by });
      }

      // 3 swirling tapered wind-qi ribbons enveloping the flying Thanh Long
      for (let k = 0; k < 3; k++) {
        const wPts: Array<{ x: number; y: number }> = [];
        for (let i = 0; i < 12; i++) {
          const u = i / 11;
          const bx = -dir * (u * (bodyLen + 55) - 16);
          const helix = Math.sin(elapsedAge * 20 - u * Math.PI * 3.2 + k * 2.09);
          const by =
            Math.sin(elapsedAge * 16 - u * Math.PI * 2.45) * (14 + u * 34) +
            helix * (30 + u * 18);
          wPts.push({ x: bx, y: by });
        }
        const col = k === 0 ? '#091a24' : k === 1 ? '#2dd4bf' : '#99f6e4';
        drawTaperedRibbon(ctx, wPts, 11 - k * 2, 1.8, col, alpha * (k === 0 ? 0.68 : 0.74));
      }

      // Draw full approved v4 Thanh Long Dragon along the undulating spine
      drawThanhLongDragon(ctx, spinePts, {
        alpha: alpha * 0.99,
        baseRadius: 23,
        headScale: 1.18,
        time: worldTime,
        showLimbs: true,
        showConstellations: true,
        showQiWisps: true,
        flipY: dir < 0,
        jawOpen: 0.90,
      });

      // Subtle aerodynamic air-cone glint shearing ahead of snout
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.45;
      const coneGrad = ctx.createLinearGradient(dir * 68, 0, -dir * 45, 0);
      coneGrad.addColorStop(0, '#e0f2fe');
      coneGrad.addColorStop(0.5, '#2dd4bf');
      coneGrad.addColorStop(1, 'rgba(13, 36, 48, 0)');
      ctx.strokeStyle = coneGrad;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-dir * 38, -42);
      ctx.quadraticCurveTo(dir * 30, -22, dir * 64, 0);
      ctx.quadraticCurveTo(dir * 30, 22, -dir * 38, 42);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
      return;
    }

    if (proj.kind === 'shadow_spear') {
      // Goi 2: Faceted crystal/void spatial lance with dark core plane, bright leading facet & ink wake
      ctx.rotate(proj.angle);
      const len = r * 3.2;
      const hw = r * 0.44;

      // Dark void-ink torn wake
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.55;
      ctx.fillStyle = '#090612';
      ctx.beginPath();
      ctx.moveTo(len * 0.72, 0);
      ctx.lineTo(-len * 0.05, -hw * 1.45);
      ctx.lineTo(-len * 1.05, -hw * 0.35);
      ctx.lineTo(-len * 0.72, 0);
      ctx.lineTo(-len * 1.05, hw * 0.35);
      ctx.lineTo(-len * 0.05, hw * 1.45);
      ctx.closePath();
      ctx.fill();

      // Upper lit crystal facet
      ctx.globalAlpha = alpha * 0.96;
      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.moveTo(len * 0.64, 0);
      ctx.lineTo(0, -hw * 0.92);
      ctx.lineTo(-len * 0.82, 0);
      ctx.closePath();
      ctx.fill();

      // Lower darker shaded crystal facet
      ctx.fillStyle = '#4C1D95';
      ctx.beginPath();
      ctx.moveTo(len * 0.64, 0);
      ctx.lineTo(0, hw * 0.92);
      ctx.lineTo(-len * 0.82, 0);
      ctx.closePath();
      ctx.fill();

      // Crisp crystal ridge & fracture glints
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = proj.coreColor;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-len * 0.76, 0);
      ctx.lineTo(len * 0.6, 0);
      ctx.stroke();

      ctx.strokeStyle = '#F5D0FE';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(len * 0.62, 0);
      ctx.lineTo(0, -hw * 0.92);
      ctx.stroke();

      ctx.restore();
      return;
    }

    if (proj.kind === 'plasma_meteor') {
      // Goi 2: Buoyancy-turbulent fireball with temperature ramp (white -> gold -> orange -> crimson -> dark smoke)
      ctx.rotate(proj.angle);
      const pulse = 0.9 + Math.sin(worldTime * 46) * 0.1;

      // Dark charred smoke tail
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.55;
      ctx.fillStyle = '#14090a';
      ctx.beginPath();
      ctx.moveTo(r * 0.7, 0);
      ctx.quadraticCurveTo(-r * 0.4, -r * 1.15 * pulse, -r * 2.6, -r * 0.32);
      ctx.lineTo(-r * 1.7, 0);
      ctx.lineTo(-r * 2.6, r * 0.32);
      ctx.quadraticCurveTo(-r * 0.4, r * 1.15 * pulse, r * 0.7, 0);
      ctx.closePath();
      ctx.fill();

      // Crimson outer licking flames
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.75;
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.moveTo(r * 1.05, 0);
      ctx.quadraticCurveTo(r * 0.1, -r * 0.98 * pulse, -r * 2.1, -r * 0.25);
      ctx.lineTo(-r * 1.3, 0);
      ctx.lineTo(-r * 2.1, r * 0.25);
      ctx.quadraticCurveTo(r * 0.1, r * 0.98 * pulse, r * 1.05, 0);
      ctx.closePath();
      ctx.fill();

      // Orange-gold molten body
      ctx.globalAlpha = alpha * 0.95;
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.ellipse(r * 0.15, 0, r * 0.88, r * 0.64 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();

      // White-hot incandescent core
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#FEFCE8';
      ctx.beginPath();
      ctx.ellipse(r * 0.3, 0, r * 0.44, r * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      return;
    }

    // Goi 2: Clear luminous hydro-plasma shockwave palm (dark inner edge + bright silver-cyan specular rim + trailing droplets)
    ctx.scale(proj.facing, 1);

    // Dark contrast backing so cyan wave reads clearly
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha * 0.42;
    ctx.fillStyle = '#081424';
    ctx.beginPath();
    ctx.moveTo(r * 0.85, 0);
    ctx.quadraticCurveTo(r * 0.12, -r * 1.25, -r * 1.02, -r * 0.72);
    ctx.quadraticCurveTo(-r * 0.32, 0, -r * 1.02, r * 0.72);
    ctx.quadraticCurveTo(r * 0.12, r * 1.25, r * 0.85, 0);
    ctx.closePath();
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.48;
    ctx.fillStyle = proj.color;
    ctx.beginPath();
    ctx.moveTo(r * 0.82, 0);
    ctx.quadraticCurveTo(r * 0.15, -r * 1.2, -r * 0.92, -r * 0.68);
    ctx.quadraticCurveTo(-r * 0.3, 0, -r * 0.92, r * 0.68);
    ctx.quadraticCurveTo(r * 0.15, r * 1.2, r * 0.82, 0);
    ctx.closePath();
    ctx.fill();

    // Bright silver-cyan leading specular crescent
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = proj.coreColor;
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.22, -r * 0.56);
    ctx.quadraticCurveTo(r * 0.7, 0, -r * 0.22, r * 0.56);
    ctx.stroke();

    // Staggered curved sonic slipstream arcs & aerated droplets
    ctx.globalAlpha = alpha * 0.68;
    ctx.strokeStyle = proj.color;
    ctx.lineWidth = 2.2;
    for (let k = 0; k < 2; k++) {
      const ox = -r * (0.48 + k * 0.48);
      const sy = r * (0.46 - k * 0.16);
      ctx.beginPath();
      ctx.moveTo(ox - r * 0.14, -sy);
      ctx.quadraticCurveTo(ox + r * 0.22, 0, ox - r * 0.14, sy);
      ctx.stroke();
    }

    ctx.fillStyle = '#E0F2FE';
    for (let d = 0; d < 4; d++) {
      const dx = -r * (0.5 + ((worldTime * 14 + d * 0.31) % 0.95));
      const dy = (d - 1.5) * r * 0.34;
      ctx.globalAlpha = alpha * 0.72;
      ctx.beginPath();
      ctx.ellipse(dx, dy, 3.6, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawFallingBlade(ctx: CanvasRenderingContext2D, fb: FallingBladeVfx): void {
    const alpha = fb.impacted ? Math.max(0, fb.impactLife / 0.34) : fb.delay > 0 ? 0.55 : 1;
    ctx.save();
    ctx.translate(fb.x, fb.y);

    // Telegraph ground ring while poised in sky
    if (fb.delay > 0) {
      const groundDy = ARENA.FLOOR_Y - fb.y;
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = fb.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, groundDy, 24, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(fb.angle);
    const len = fb.length;

    // Outer crimson spirit katana aura
    ctx.globalAlpha = alpha * 0.45;
    ctx.fillStyle = fb.color;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(-9, -len * 0.72);
    ctx.lineTo(0, -len * 1.08);
    ctx.lineTo(9, -len * 0.72);
    ctx.closePath();
    ctx.fill();

    // Crisp white-hot spirit blade core
    ctx.globalAlpha = alpha * 0.96;
    ctx.fillStyle = fb.coreColor;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(-3.6, -len * 0.72);
    ctx.lineTo(0, -len * 0.98);
    ctx.lineTo(3.6, -len * 0.72);
    ctx.closePath();
    ctx.fill();

    // Spirit katana guard & hilt
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-9, -len * 0.72);
    ctx.lineTo(9, -len * 0.72);
    ctx.stroke();

    ctx.restore();
  }

  private drawVortex(ctx: CanvasRenderingContext2D, v: VortexVfx, worldTime: number): void {
    const t = v.life / v.maxLife;
    const fade = Math.min(1, t * 3.5);
    const pulse = 0.92 + Math.sin(worldTime * 16 + v.rotation) * 0.08;
    const outerR = v.radius * pulse;
    const coreR = outerR * (v.isEclipse ? 0.36 : 0.28);

    ctx.save();
    ctx.translate(v.x, v.y);

    // 1. Fast zero-allocation dark gravity well concentric rings (zero per-frame gradient!)
    ctx.globalAlpha = fade * (v.isEclipse ? 0.34 : 0.26);
    ctx.fillStyle = v.isEclipse ? '#3e082a' : '#380c58';
    ctx.beginPath();
    ctx.arc(0, 0, outerR * 1.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = fade * (v.isEclipse ? 0.56 : 0.42);
    ctx.fillStyle = v.isEclipse ? '#220419' : '#1c0630';
    ctx.beginPath();
    ctx.arc(0, 0, outerR * 0.7, 0, Math.PI * 2);
    ctx.fill();

    // 2. Swirling spiral accretion filaments
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const arms = v.isEclipse ? 6 : 4;
    for (let i = 0; i < arms; i++) {
      const baseA = v.rotation + (i / arms) * Math.PI * 2;
      ctx.globalAlpha = fade * (i % 2 === 0 ? 0.85 : 0.55);
      ctx.strokeStyle = i % 2 === 0 ? v.color : v.coreColor;
      ctx.lineWidth = v.isEclipse ? 4.2 : 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let step = 0; step <= 10; step++) {
        const f = step / 10;
        const r = coreR + (outerR - coreR) * f;
        const a = baseA + f * 2.2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r * (v.isEclipse ? 0.92 : 0.85);
        if (step === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Eclipse corona ring
    ctx.globalAlpha = fade * 0.92;
    ctx.strokeStyle = v.isEclipse ? '#FF1F4B' : v.coreColor;
    ctx.lineWidth = v.isEclipse ? 5 : 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 1.12, 0, Math.PI * 2);
    ctx.stroke();

    if (v.isEclipse || v.suspendTarget) {
      ctx.globalAlpha = fade * (v.suspendTarget ? 0.8 : 0.55);
      ctx.strokeStyle = v.suspendTarget ? '#FFFFFF' : '#F0ABFC';
      ctx.lineWidth = v.suspendTarget ? 2.8 : 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, outerR * 0.94, outerR * 0.26, Math.sin(worldTime * 3.8) * 0.24, 0, Math.PI * 2);
      ctx.stroke();

      // Singularity Collapse inward gravitational traction beams
      if (v.suspendTarget) {
        ctx.globalAlpha = fade * 0.62;
        ctx.strokeStyle = '#E11D48';
        ctx.lineWidth = 2.2;
        for (let i = 0; i < 8; i++) {
          const a = -worldTime * 4.5 + (i / 8) * Math.PI * 2;
          const rStart = outerR * (1.28 - ((worldTime * 2 + i * 0.2) % 0.6));
          const rEnd = coreR * 1.15;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * rStart, Math.sin(a) * rStart);
          ctx.lineTo(Math.cos(a) * rEnd, Math.sin(a) * rEnd);
          ctx.stroke();
        }
      }
    }
    ctx.restore();

    // 3. Pure pitch-black singularity core
    ctx.globalAlpha = fade;
    ctx.fillStyle = '#020105';
    ctx.beginPath();
    ctx.arc(0, 0, coreR * (v.suspendTarget ? 1.14 : 1), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawEnergyBeam(
    ctx: CanvasRenderingContext2D,
    beam: EnergyBeamVfx,
    worldTime: number
  ): void {
    const t = beam.life / beam.maxLife;
    const ramp = Math.min(1, (1 - t) * 8);
    const fade = Math.min(1, t * 2.8) * ramp;
    const flutter = 0.88 + Math.sin(worldTime * 68) * 0.12;
    const halfH = beam.thickness * 0.5 * (0.45 + 0.55 * fade) * flutter;
    const segs = 16;

    ctx.save();
    ctx.translate(beam.x, beam.y);
    ctx.scale(beam.facing, 1);

    // Helper: undulating organic plasma ribbon along beam.length (replaces flat fillRect bars)
    const fillUndulatingBeam = (
      hScale: number,
      waveAmp: number,
      phaseShift: number,
      fillStyle: string,
      layerAlpha: number
    ) => {
      ctx.globalAlpha = fade * layerAlpha;
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const x = u * beam.length;
        const muzzleFlare = u < 0.08 ? 0.7 + (u / 0.08) * 0.3 : 1;
        const w = halfH * hScale * muzzleFlare + Math.sin(u * 14 - worldTime * 34 + phaseShift) * waveAmp;
        if (i === 0) ctx.moveTo(x, -w);
        else ctx.lineTo(x, -w);
      }
      for (let i = segs; i >= 0; i--) {
        const u = i / segs;
        const x = u * beam.length;
        const muzzleFlare = u < 0.08 ? 0.7 + (u / 0.08) * 0.3 : 1;
        const w = halfH * hScale * muzzleFlare + Math.cos(u * 13 - worldTime * 31 - phaseShift) * waveAmp;
        ctx.lineTo(x, w);
      }
      ctx.closePath();
      ctx.fill();
    };

    // 0. Dark ink-corona framing envelope for crisp anime beam contrast
    ctx.globalCompositeOperation = 'source-over';
    fillUndulatingBeam(beam.isViraCore ? 1.95 : 1.62, halfH * 0.18, 0, '#09060d', 0.42);

    // 1. Massive outer additive bloom
    ctx.globalCompositeOperation = 'lighter';
    if (beam.isViraCore) {
      const floorDy = ARENA.FLOOR_Y - beam.y;
      ctx.globalAlpha = fade * 0.42;
      ctx.fillStyle = '#991B1B';
      ctx.fillRect(0, floorDy - 18, beam.length, 32);
      fillUndulatingBeam(1.85, halfH * 0.22, 1.1, '#7F1D1D', 0.48);
    } else {
      fillUndulatingBeam(1.55, halfH * 0.16, 1.1, beam.color, 0.36);
    }

    // 2. Main undulating plasma stream
    fillUndulatingBeam(1.02, halfH * 0.11, 2.4, beam.color, 0.9);

    // 3. Blinding vibrating white-hot core
    fillUndulatingBeam(0.42, halfH * 0.06, 4.0, beam.coreColor, 1.0);

    // 4. Muzzle starburst flare at origin (replaces flat ellipse cap)
    ctx.globalAlpha = fade * 0.95;
    ctx.fillStyle = beam.coreColor;
    ctx.beginPath();
    ctx.moveTo(halfH * 1.4, 0);
    ctx.lineTo(halfH * 0.2, -halfH * 0.35);
    ctx.lineTo(0, -halfH * 1.65);
    ctx.lineTo(-halfH * 0.25, -halfH * 0.35);
    ctx.lineTo(-halfH * 0.9, 0);
    ctx.lineTo(-halfH * 0.25, halfH * 0.35);
    ctx.lineTo(0, halfH * 1.65);
    ctx.lineTo(halfH * 0.2, halfH * 0.35);
    ctx.closePath();
    ctx.fill();

    // 5. Two counter-twisting helical energy ribbons spiraling down the beam axis
    ctx.lineCap = 'round';
    for (let hIdx = 0; hIdx < 2; hIdx++) {
      ctx.globalAlpha = fade * (hIdx === 0 ? 0.78 : 0.56);
      ctx.strokeStyle = hIdx === 0 ? beam.coreColor : beam.color;
      ctx.lineWidth = Math.max(1.8, halfH * (hIdx === 0 ? 0.16 : 0.22));
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        const x = u * beam.length;
        const y = Math.sin(u * 18 - worldTime * 28 + hIdx * Math.PI) * halfH * 0.88;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 6. Pulsing shock compression arcs racing outward along beam
    ctx.globalAlpha = fade * 0.75;
    ctx.strokeStyle = beam.coreColor;
    ctx.lineWidth = beam.isViraCore ? 3.5 : 2.6;
    const spacing = beam.isViraCore ? 125 : 140;
    const offset = (worldTime * (beam.isViraCore ? 1450 : 1100)) % spacing;
    for (let rx = offset; rx < beam.length; rx += spacing) {
      ctx.beginPath();
      ctx.moveTo(rx - 14, -halfH * 1.25);
      ctx.quadraticCurveTo(rx + 18, 0, rx - 14, halfH * 1.25);
      ctx.stroke();
    }

    if (beam.isViraCore) {
      const seedStep = Math.floor(worldTime * 30);
      ctx.strokeStyle = '#FF5252';
      ctx.lineWidth = 3;
      for (let v = 0; v < 2; v++) {
        ctx.beginPath();
        ctx.moveTo(0, (v === 0 ? -1 : 1) * halfH * 0.65);
        for (let seg = 1; seg <= 9; seg++) {
          const sx = (seg / 9) * beam.length;
          const sy =
            (v === 0 ? -1 : 1) * halfH * 0.72 +
            (seededNoise(seedStep + v * 17, seg) - 0.5) * halfH * 1.1;
          ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
    }

    if (beam.isAdminBeam) {
      ctx.font = '800 13px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const codeStep = 110;
      const codeOffset = (worldTime * 1550) % codeStep;
      const tokens = ['01101', 'RM -RF', '0xFF00', '10110', 'SUDO'];
      for (let rx = codeOffset; rx < beam.length; rx += codeStep) {
        const idx = Math.floor(rx / codeStep) % tokens.length;
        ctx.globalAlpha = fade * 0.92;
        ctx.fillStyle = '#ECFDF5';
        ctx.fillText(tokens[idx], rx, (idx % 2 === 0 ? -1 : 1) * halfH * 0.55);
      }
    }

    ctx.restore();
  }

  private drawScytheWeapon(
    ctx: CanvasRenderingContext2D,
    base: { x: number; y: number },
    tip: { x: number; y: number },
    bladeColor: string,
    drawRim: boolean,
    bladeFlip: 1 | -1
  ): void {
    const dx = tip.x - base.x;
    const dy = tip.y - base.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy * bladeFlip;
    const py = ux * bladeFlip;

    // Sleek obsidian polearm haft extending behind grip to curved crescent head
    const tailX = base.x - ux * 28;
    const tailY = base.y - uy * 28;
    ctx.strokeStyle = '#181326';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();

    // Subtle dark-violet haft binding sheen
    if (drawRim) {
      ctx.strokeStyle = '#6D28D9';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(base.x - ux * 8, base.y - uy * 8);
      ctx.lineTo(base.x + ux * 10, base.y + uy * 10);
      ctx.stroke();
    }

    // Sweeping razor-curved crescent war-scythe blade hooked gracefully back from tip
    const hookBackX = tip.x - ux * 32 + px * 38;
    const hookBackY = tip.y - uy * 32 + py * 38;
    const outerCtrlX = tip.x + ux * 18 + px * 25;
    const outerCtrlY = tip.y + uy * 18 + py * 25;
    const innerCtrlX = tip.x - ux * 6 + px * 13;
    const innerCtrlY = tip.y - uy * 6 + py * 13;

    // Dark obsidian-violet blade spine
    ctx.fillStyle = drawRim ? '#271A42' : bladeColor;
    ctx.beginPath();
    ctx.moveTo(tip.x - ux * 4, tip.y - uy * 4);
    ctx.quadraticCurveTo(outerCtrlX, outerCtrlY, hookBackX, hookBackY);
    ctx.quadraticCurveTo(innerCtrlX, innerCtrlY, tip.x - ux * 13, tip.y - uy * 13);
    ctx.closePath();
    ctx.fill();

    // Gleaming razor inner crescent edge
    ctx.strokeStyle = drawRim ? '#F5D0FE' : bladeColor;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(tip.x - ux * 12, tip.y - uy * 12);
    ctx.quadraticCurveTo(innerCtrlX + px * 1.2, innerCtrlY + py * 1.2, hookBackX, hookBackY);
    ctx.stroke();

    // Crisp violet-crimson mounting collar at scythe neck
    ctx.strokeStyle = '#A855F7';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(tip.x - ux * 7 - px * 4.5, tip.y - uy * 7 - py * 4.5);
    ctx.lineTo(tip.x - ux * 7 + px * 5.5, tip.y - uy * 7 + py * 5.5);
    ctx.stroke();
  }

  private drawEclipseHalberd(
    ctx: CanvasRenderingContext2D,
    base: { x: number; y: number },
    tip: { x: number; y: number },
    bladeColor: string,
    drawRim: boolean
  ): void {
    const dx = tip.x - base.x;
    const dy = tip.y - base.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;

    // Massive 156px Twin-Bladed Eclipse Halberd polearm extending cleanly out both ends of grip
    const endA = { x: base.x + ux * 82, y: base.y + uy * 82 };
    const endB = { x: base.x - ux * 74, y: base.y - uy * 74 };

    if (drawRim) {
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
      ctx.lineWidth = 7.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(endB.x, endB.y);
      ctx.lineTo(endA.x, endA.y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#140C24';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(endB.x, endB.y);
    ctx.lineTo(endA.x, endA.y);
    ctx.stroke();

    // Draw giant twin opposing crescent eclipse blades at both polearm tips!
    const drawHalberdHead = (head: { x: number; y: number }, dir: 1 | -1, side: 1 | -1) => {
      const dux = ux * dir;
      const duy = uy * dir;
      const dpx = px * side;
      const dpy = py * side;
      const hookX = head.x - dux * 34 + dpx * 44;
      const hookY = head.y - duy * 34 + dpy * 44;
      const outX = head.x + dux * 22 + dpx * 30;
      const outY = head.y + duy * 22 + dpy * 30;
      const inX = head.x - dux * 6 + dpx * 15;
      const inY = head.y - duy * 6 + dpy * 15;

      if (drawRim) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = dir === 1 ? 'rgba(225, 29, 72, 0.72)' : 'rgba(168, 85, 247, 0.72)';
        ctx.beginPath();
        ctx.moveTo(head.x - dux * 6, head.y - duy * 6);
        ctx.quadraticCurveTo(outX + dpx * 6, outY + dpy * 6, hookX, hookY);
        ctx.quadraticCurveTo(inX, inY, head.x - dux * 16, head.y - duy * 16);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = bladeColor;
      ctx.beginPath();
      ctx.moveTo(head.x - dux * 4, head.y - duy * 4);
      ctx.quadraticCurveTo(outX, outY, hookX, hookY);
      ctx.quadraticCurveTo(inX, inY, head.x - dux * 14, head.y - duy * 14);
      ctx.closePath();
      ctx.fill();
    };

    drawHalberdHead(endA, 1, 1);
    drawHalberdHead(endB, -1, -1);

    // Glowing Eclipse Ring Collar at shaft core
    if (drawRim) {
      ctx.strokeStyle = '#E11D48';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(base.x, base.y, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  public drawStickmanSkeleton(
    ctx: CanvasRenderingContext2D,
    pose: SkeletonPose,
    bodyColor: string,
    rimColor: string,
    bladeColor: string,
    fighterId: FighterId | null,
    drawRim: boolean,
    combatAura = 0.45,
    worldTime = 0,
    isTransformed = false,
    adminTerminalLog = '> ready_',
    facing: 1 | -1 = 1,
    adminTerminalFlash = 0,
    adminBlocks = 0,
    fighter?: FighterState
  ): void {
    const strengthWeight = fighterId === 'strength' ? 1.25 : 0;
    const drawTaperedBezierSegment = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      bendScale: number,
      rStart: number,
      rEnd: number,
      color: string
    ) => {
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy);
      if (len < 0.8) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(ax, ay, Math.max(rStart, rEnd), 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;
      const mx = (ax + bx) * 0.5 + px * bendScale;
      const my = (ay + by) * 0.5 + py * bendScale;
      const rMid = (rStart + rEnd) * 0.54;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(ax + px * rStart, ay + py * rStart);
      ctx.quadraticCurveTo(mx + px * rMid, my + py * rMid, bx + px * rEnd, by + py * rEnd);
      ctx.lineTo(bx - px * rEnd, by - py * rEnd);
      ctx.quadraticCurveTo(mx - px * rMid, my - py * rMid, ax - px * rStart, ay - py * rStart);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ax, ay, rStart, 0, Math.PI * 2);
      ctx.arc(bx, by, rEnd, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawLimbs = (color: string, widthBonus: number) => {
      if (fighterId === 'realman') {
        const bulk = isTransformed ? 0.85 : 0;
        const rb = widthBonus * 0.5 + bulk;
        // Organic curved Bezier tapered limbs matching Super Strength / Alan Becker craft
        // Back leg (thigh + calf)
        drawTaperedBezierSegment(pose.hip.x, pose.hip.y, pose.kneeL.x, pose.kneeL.y, -facing * 1.4, 4.4 + rb, 3.6 + rb, color);
        drawTaperedBezierSegment(pose.kneeL.x, pose.kneeL.y, pose.footL.x, pose.footL.y, facing * 1.2, 3.5 + rb, 2.7 + rb, color);
        // Back arm (upper + forearm)
        drawTaperedBezierSegment(pose.shoulderL.x, pose.shoulderL.y, pose.elbowL.x, pose.elbowL.y, -facing * 1.3, 3.7 + rb, 3.1 + rb, color);
        drawTaperedBezierSegment(pose.elbowL.x, pose.elbowL.y, pose.handL.x, pose.handL.y, facing * 1.1, 3.1 + rb, 2.5 + rb, color);
        // Dynamic curved Alan Becker spine
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.lineWidth = 7.6 + widthBonus + bulk * 1.4;
        ctx.beginPath();
        ctx.moveTo(pose.hip.x, pose.hip.y);
        ctx.quadraticCurveTo(pose.spine.x, pose.spine.y, pose.neck.x, pose.neck.y);
        ctx.stroke();
        // Front leg (thigh + calf)
        drawTaperedBezierSegment(pose.hip.x, pose.hip.y, pose.kneeR.x, pose.kneeR.y, facing * 1.5, 4.6 + rb, 3.7 + rb, color);
        drawTaperedBezierSegment(pose.kneeR.x, pose.kneeR.y, pose.footR.x, pose.footR.y, -facing * 1.1, 3.6 + rb, 2.8 + rb, color);
        // Front arm (bicep + tapered forearm)
        drawTaperedBezierSegment(pose.shoulderR.x, pose.shoulderR.y, pose.elbowR.x, pose.elbowR.y, facing * 1.5, 3.9 + rb, 3.3 + rb, color);
        drawTaperedBezierSegment(pose.elbowR.x, pose.elbowR.y, pose.handR.x, pose.handR.y, -facing * 1.2, 3.3 + rb, 2.6 + rb, color);
        // Solid head (slightly sculpted crown & crisp chin volume)
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(pose.head.x, pose.head.y, 11.5 + widthBonus * 0.45 + (isTransformed ? 0.35 : 0), 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      const wb = widthBonus + strengthWeight;
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Back leg
      ctx.lineWidth = 6.6 + wb;
      ctx.beginPath();
      ctx.moveTo(pose.hip.x, pose.hip.y);
      ctx.lineTo(pose.kneeL.x, pose.kneeL.y);
      ctx.lineTo(pose.footL.x, pose.footL.y);
      ctx.stroke();

      // Back arm
      ctx.lineWidth = 6.0 + wb;
      ctx.beginPath();
      ctx.moveTo(pose.shoulderL.x, pose.shoulderL.y);
      ctx.lineTo(pose.elbowL.x, pose.elbowL.y);
      ctx.lineTo(pose.handL.x, pose.handL.y);
      ctx.stroke();

      // Dynamic curved Alan Becker spine (quadratic Bezier through spine control point)
      ctx.lineWidth = 7.4 + wb;
      ctx.beginPath();
      ctx.moveTo(pose.hip.x, pose.hip.y);
      ctx.quadraticCurveTo(pose.spine.x, pose.spine.y, pose.neck.x, pose.neck.y);
      ctx.stroke();

      // Front leg
      ctx.lineWidth = 6.8 + wb;
      ctx.beginPath();
      ctx.moveTo(pose.hip.x, pose.hip.y);
      ctx.lineTo(pose.kneeR.x, pose.kneeR.y);
      ctx.lineTo(pose.footR.x, pose.footR.y);
      ctx.stroke();

      // Front arm
      ctx.lineWidth = 6.2 + wb;
      ctx.beginPath();
      ctx.moveTo(pose.shoulderR.x, pose.shoulderR.y);
      ctx.lineTo(pose.elbowR.x, pose.elbowR.y);
      ctx.lineTo(pose.handR.x, pose.handR.y);
      ctx.stroke();

      if (fighterId === 'horse') {
        // Bipedal Apex Stallion mounts a full sculpted equine head in drawBipedalHorseExtras — ZERO stickman ball head!
      } else if (fighterId === 'tdl' || fighterId === 'admin') {
        // Authentic Alan Becker hollow circular head for The Dark Lord & The Admin (lineWidth matched to limbs)
        ctx.strokeStyle = color;
        ctx.lineWidth = 6.0 + widthBonus * 0.65;
        ctx.beginPath();
        ctx.arc(pose.head.x, pose.head.y, 11.4, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Crisp solid circular head for Crimson, Azure, Void, American, Super Strength, and Training Dummy
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(pose.head.x, pose.head.y, 11.4 + widthBonus * 0.45 + (fighterId === 'strength' ? 0.55 : 0), 0, Math.PI * 2);
        ctx.fill();
      }
    };

    // Helper for crisp perpendicular athletic wraps / bands along a limb segment
    const drawLimbBand = (
      a: { x: number; y: number },
      b: { x: number; y: number },
      tPos: number,
      bandThickness: number,
      halfSpan: number,
      color: string
    ) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;
      const cx = a.x + dx * tPos;
      const cy = a.y + dy * tPos;

      ctx.strokeStyle = color;
      ctx.lineWidth = bandThickness;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(cx - px * halfSpan, cy - py * halfSpan);
      ctx.lineTo(cx + px * halfSpan, cy + py * halfSpan);
      ctx.stroke();
    };

    ctx.save();
    // Live joint-anchored anime motion-smear ribbons behind Real Man (strictly synced to live limb coordinates!)
    if (fighterId === 'realman' && drawRim && fighter) {
      this.updateAndDrawRealManLimbTrails(ctx, fighter, pose, isTransformed, worldTime);
    }

    // Clean, un-outlined Alan Becker silhouettes for all playable fighters (subtle emerald inner-rim on Awakened white Admin; rim on Training Dummy)
    if (drawRim && fighterId === null) {
      drawLimbs(rimColor, 1.8);
    } else if (drawRim && fighterId === 'admin' && isTransformed) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55;
      drawLimbs('#00FF66', 2.4);
      ctx.restore();
    } else if (drawRim && fighterId === 'physicist') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = isTransformed ? 0.85 : 0.62;
      drawLimbs('#F8FAFC', isTransformed ? 3.0 : 2.1);
      ctx.restore();
    }
    drawLimbs(fighterId === 'physicist' && drawRim ? '#1E293B' : bodyColor, 0);
    if (fighterId === 'physicist' && drawRim) {
      // Crisp monochrome physicist rim-lit spectacles + silver wrist accents
      ctx.save();
      const fDir = fighter ? fighter.facing : 1;
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 1.6;
      ctx.fillStyle = 'rgba(248, 250, 252, 0.22)';
      ctx.beginPath();
      ctx.arc(pose.head.x + fDir * 4.5, pose.head.y - 1, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc(pose.handR.x, pose.handR.y, 2.8, 0, Math.PI * 2);
      ctx.arc(pose.handL.x, pose.handL.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Training Dummy target markings
    if (fighterId === null && drawRim) {
      ctx.strokeStyle = '#78716C';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(pose.head.x - 10, pose.head.y - 2);
      ctx.lineTo(pose.head.x + 10, pose.head.y - 2);
      ctx.stroke();

      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pose.spine.x, pose.spine.y, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Playable fighter signature gear & authentic weapons
    if (fighterId === 'crimson' && drawRim) {
      // Crisp crimson cloth headband tied across solid charcoal head (always visible, even bare-handed in Domain!)
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pose.head.x - 9.8, pose.head.y - 3.2);
      ctx.lineTo(pose.head.x + 9.8, pose.head.y - 3.2);
      ctx.stroke();
    }
    if (fighterId === 'crimson' && pose.hasSword) {

      // Razor-sharp curved tapered steel katana
      const dx = pose.swordTip.x - pose.swordBase.x;
      const dy = pose.swordTip.y - pose.swordBase.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      // Symmetric katana sori curvature for BOTH right (+1) and left (-1) facing!
      const px = -uy * facing;
      const py = ux * facing;

      const curveMidX = (pose.swordBase.x + pose.swordTip.x) * 0.5 + px * 4.4;
      const curveMidY = (pose.swordBase.y + pose.swordTip.y) * 0.5 + py * 4.4;
      const spineMidX = curveMidX - px * 2.2;
      const spineMidY = curveMidY - py * 2.2;

      // Tapered steel blade polygon (dark steel mune + gleaming razor ha)
      ctx.fillStyle = drawRim ? '#334155' : bladeColor;
      ctx.beginPath();
      ctx.moveTo(pose.swordBase.x - px * 1.4, pose.swordBase.y - py * 1.4);
      ctx.quadraticCurveTo(spineMidX, spineMidY, pose.swordTip.x, pose.swordTip.y);
      ctx.quadraticCurveTo(curveMidX + px * 2.2, curveMidY + py * 2.2, pose.swordBase.x + px * 2.4, pose.swordBase.y + py * 2.4);
      ctx.closePath();
      ctx.fill();

      // Gleaming razor cutting edge highlight
      ctx.strokeStyle = drawRim ? (isTransformed ? '#FDA4AF' : '#F8FAFC') : bladeColor;
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pose.swordBase.x + px * 2.0, pose.swordBase.y + py * 2.0);
      ctx.quadraticCurveTo(curveMidX + px * 2.0, curveMidY + py * 2.0, pose.swordTip.x, pose.swordTip.y);
      ctx.stroke();

      // Crimson-wrapped katana hilt (tsuka)
      ctx.strokeStyle = '#991B1B';
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pose.swordBase.x - ux * 15, pose.swordBase.y - uy * 15);
      ctx.lineTo(pose.swordBase.x, pose.swordBase.y);
      ctx.stroke();

      // Forged brass tsuba guard
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3.1;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(pose.swordBase.x - px * 6.8, pose.swordBase.y - py * 6.8);
      ctx.lineTo(pose.swordBase.x + px * 6.8, pose.swordBase.y + py * 6.8);
      ctx.stroke();
    } else if (fighterId === 'azure') {
      if (drawRim) {
        // Crisp white martial headband across cobalt-blue head
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pose.head.x - 9.8, pose.head.y - 3.2);
        ctx.lineTo(pose.head.x + 9.8, pose.head.y - 3.2);
        ctx.stroke();

        // Crisp white martial hand wraps (both wrists + fists)
        drawLimbBand(pose.elbowL, pose.handL, 0.72, 6.2, 4.4, '#F8FAFC');
        drawLimbBand(pose.elbowR, pose.handR, 0.72, 6.4, 4.5, '#F8FAFC');
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(pose.handL.x, pose.handL.y, 3.8, 0, Math.PI * 2);
        ctx.arc(pose.handR.x, pose.handR.y, 4.0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp white martial ankle wraps (both ankles)
        drawLimbBand(pose.kneeL, pose.footL, 0.78, 6.2, 4.6, '#F8FAFC');
        drawLimbBand(pose.kneeR, pose.footR, 0.78, 6.4, 4.7, '#F8FAFC');
      }
    } else if (fighterId === 'void' && pose.weaponStyle === 'dual_scythes') {
      if (drawRim) {
        // Subtle dark-violet hood band & piercing crimson-violet eye glint
        ctx.strokeStyle = '#5B21B6';
        ctx.lineWidth = 3.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pose.head.x - 9.6, pose.head.y - 3.8);
        ctx.lineTo(pose.head.x + 9.6, pose.head.y - 3.8);
        ctx.stroke();

        ctx.fillStyle = isTransformed ? '#FF2A5B' : '#E879F9';
        ctx.beginPath();
        ctx.arc(pose.head.x + 4.4, pose.head.y - 0.5, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (isTransformed) {
        // Awakened Abyssal Eclipse Sovereign wields the Twin-Bladed Eclipse Halberd
        this.drawEclipseHalberd(ctx, pose.swordBase, pose.swordTip, bladeColor, drawRim);
      } else {
        // Base Void Reaper wields a single sleek curved crescent war-scythe
        this.drawScytheWeapon(ctx, pose.swordBase, pose.swordTip, bladeColor, drawRim, facing);
      }
    } else if (fighterId === 'tdl') {
      // Exact reference match: Matte black wristbands on BOTH forearms
      if (drawRim) {
        drawLimbBand(pose.elbowL, pose.handL, 0.66, 8.6, 5.2, '#070709');
        drawLimbBand(pose.elbowR, pose.handR, 0.62, 9.2, 5.5, '#070709');

        // Subtle crimson overload seam on right Virabot wristband when Base energy/aura surges
        if (!isTransformed && combatAura > 0.62) {
          const rx = pose.elbowR.x + (pose.handR.x - pose.elbowR.x) * 0.62;
          const ry = pose.elbowR.y + (pose.handR.y - pose.elbowR.y) * 0.62;
          const pulse = 0.75 + Math.sin(worldTime * 18) * 0.25;
          ctx.fillStyle = '#FF0022';
          ctx.beginPath();
          ctx.arc(rx, ry, 2.1 * pulse, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (isTransformed) {
        // Awakened Mode: Single iconic Right-Arm Vira-Blade projecting directly from right black wristband!
        this.drawViraBlade(ctx, pose.swordBase, pose.swordTip, pose.handR, bladeColor, drawRim, worldTime, facing);
      }
    } else if (fighterId === 'admin') {
      if (drawRim) {
        // 1. Hollow Head Inner Eye Accent: Razor-sharp glowing emerald eye slit inside hollow circular head
        ctx.save();
        const eyeX = pose.head.x + facing * 2.8;
        const eyeY = pose.head.y - 0.8;
        const eyePulse = 0.88 + Math.sin(worldTime * (isTransformed ? 14 : 7)) * 0.12;

        // Subtle emerald visor flare when Awakened
        if (isTransformed) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = 'rgba(0, 255, 102, 0.78)';
          ctx.lineWidth = 4.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(eyeX - facing * 3.8, eyeY + 0.5);
          ctx.lineTo(eyeX + facing * 4.8, eyeY - 1.0);
          ctx.stroke();
          // Trailing anime eye-flare streak behind hollow head during Awakening
          ctx.strokeStyle = 'rgba(110, 231, 183, 0.52)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(eyeX - facing * 2, eyeY);
          ctx.lineTo(eyeX - facing * 15, eyeY - 2.4);
          ctx.stroke();
          ctx.restore();
        }

        // Sharp glowing emerald eye slit
        ctx.strokeStyle = '#00FF66';
        ctx.lineWidth = isTransformed ? 2.6 : 2.1;
        ctx.lineCap = 'round';
        ctx.globalAlpha = eyePulse;
        ctx.beginPath();
        ctx.moveTo(eyeX - facing * 3.0, eyeY + 0.5);
        ctx.lineTo(eyeX + facing * 3.8, eyeY - 0.8);
        ctx.stroke();

        // Crisp white-hot eye glint
        ctx.strokeStyle = '#ECFDF5';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(eyeX - facing * 1.0, eyeY + 0.2);
        ctx.lineTo(eyeX + facing * 2.6, eyeY - 0.5);
        ctx.stroke();

        // 2. Subtle glowing emerald inner chest/core accent node along upper spine
        const coreX = pose.spine.x + (pose.neck.x - pose.spine.x) * 0.35;
        const coreY = pose.spine.y + (pose.neck.y - pose.spine.y) * 0.35;
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(0, 255, 102, 0.38)';
        ctx.beginPath();
        ctx.arc(coreX, coreY, isTransformed ? 4.8 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isTransformed ? '#ECFDF5' : '#00FF66';
        ctx.beginPath();
        ctx.arc(coreX, coreY, isTransformed ? 2.2 : 1.5, 0, Math.PI * 2);
        ctx.fill();

        // 3. 4 Tiny Orbiting Emerald Diamond-Glyphs behind shoulder mirroring 4-Block Terminal Memory Gauge!
        const shoulderAnchorX = pose.spine.x - facing * 22;
        const shoulderAnchorY = pose.spine.y - 26;
        for (let bi = 0; bi < COMBAT_TUNING.ADMIN_MAX_BLOCKS; bi++) {
          const filled = bi < adminBlocks;
          const arcOff = (bi - 1.5) * 9.2;
          const bob = Math.sin(worldTime * 5.2 + bi * 1.15) * 2.4;
          const dx = shoulderAnchorX - facing * Math.abs(bi - 1.5) * 2.5;
          const dy = shoulderAnchorY + arcOff + bob;
          const r = filled ? 4.0 : 3.2;

          ctx.save();
          ctx.translate(dx, dy);
          ctx.beginPath();
          ctx.moveTo(0, -r);
          ctx.lineTo(r * 0.85, 0);
          ctx.lineTo(0, r);
          ctx.lineTo(-r * 0.85, 0);
          ctx.closePath();

          if (filled) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = '#00FF66';
            ctx.fill();
            ctx.strokeStyle = '#ECFDF5';
            ctx.lineWidth = 1.0;
            ctx.stroke();
          } else {
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 0.36;
            ctx.strokeStyle = '#00FF66';
            ctx.lineWidth = 1.1;
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.restore();

        // 4. Detached Sleek Holographic Terminal floating gracefully above & behind back/shoulder (offsetY: -54)!
        this.drawAdminHolographicTerminal(
          ctx,
          pose.spine.x - facing * 38,
          pose.spine.y - 54,
          facing,
          adminTerminalLog,
          adminTerminalFlash,
          isTransformed,
          worldTime
        );
      }

      if (isTransformed && pose.hasSword) {
        // Awakened Mode: Long, razor-sharp curved emerald energy katana / data-blade!
        this.drawAdminDigitalBlade(ctx, pose.swordBase, pose.swordTip, bladeColor, drawRim, worldTime, facing);
      }
    } else if (fighterId === 'american') {
      const headTilt = Math.atan2(pose.head.y - pose.neck.y, pose.head.x - pose.neck.x) + Math.PI * 0.5;
      const clampedTilt = Math.max(-0.48, Math.min(0.48, headTilt));
      const shieldOut = fighter?.americanShieldOut ?? false;
      const minigunSpin = fighter?.americanMinigunSpin ?? worldTime * 14;
      const minigunSpeed = fighter?.americanMinigunSpeed ?? (isTransformed ? 0.55 : 0);
      const callInKind = fighter?.americanCallInKind ?? 'none';
      const inAct1BatToss = fighter?.action === 'awaken' && fighter.actionTime >= 0.45;
      const inSuplexGrapple = !isTransformed && fighter?.action === 'skill1';
      const inAct1AviatorGlint =
        fighter?.action === 'awaken' && fighter.actionTime >= 1.25 && fighter.actionTime < 2.85;

      // 1. Back-mounted Star-Spangled Round Shield in Base Form (hidden while airborne in Skill 2)
      if (!isTransformed && !shieldOut && drawRim) {
        const backX = pose.spine.x - facing * 13;
        const backY = pose.spine.y - 4;
        ctx.save();
        ctx.translate(backX, backY);
        ctx.rotate(-facing * 0.22);
        ctx.scale(0.46, 1);
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(0, 0, 12.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.arc(0, 0, 8.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1D4ED8';
        ctx.beginPath();
        ctx.arc(0, 0, 5.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        this.traceStarPath(ctx, 0, 0, 4.3, 1.9, 5);
        ctx.fill();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Classic Star-Spangled Cowboy Hat + Opaque Black Aviator Sunglasses
      if (drawRim) {
        ctx.save();
        ctx.translate(pose.head.x, pose.head.y);
        ctx.rotate(clampedTilt * 0.72);

        // Opaque Black Aviator Sunglasses across front of face
        const gx = facing * 3.2;
        const gy = -1.2;
        // Thin gold aviator bridge & temple
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(gx - facing * 8.5, gy - 1.2);
        ctx.lineTo(gx + facing * 7.8, gy - 1.2);
        ctx.stroke();

        // Twin teardrop opaque black aviator lenses
        ctx.fillStyle = '#04060A';
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 1.1;
        // Rear lens
        ctx.beginPath();
        ctx.ellipse(gx - facing * 1.4, gy + 0.6, 3.8, 2.9, facing * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Front lens
        ctx.beginPath();
        ctx.ellipse(gx + facing * 4.7, gy + 0.5, 4.1, 3.0, -facing * 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Crisp white diagonal aviator reflection highlight
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.86)';
        ctx.lineWidth = 1.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(gx + facing * 3.1, gy - 0.9);
        ctx.lineTo(gx + facing * 5.6, gy + 1.3);
        ctx.moveTo(gx - facing * 2.5, gy - 0.7);
        ctx.lineTo(gx - facing * 0.6, gy + 1.0);
        ctx.stroke();

        // Dramatic Aviator Gleam Cross-Flare (Act I Aviator wipe or Awakened hype)
        if (inAct1AviatorGlint || isTransformed) {
          const glintPulse = inAct1AviatorGlint
            ? Math.sin(((fighter!.actionTime - 1.25) / 1.6) * Math.PI)
            : 0.42 + Math.sin(worldTime * 8) * 0.18;
          const glintR = inAct1AviatorGlint ? 22 * Math.max(0.2, glintPulse) : 8 * glintPulse;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.translate(gx + facing * 5.2, gy - 0.2);
          ctx.fillStyle = 'rgba(254, 240, 138, 0.95)';
          ctx.beginPath();
          ctx.moveTo(0, -glintR);
          ctx.lineTo(glintR * 0.16, -glintR * 0.16);
          ctx.lineTo(glintR * 1.35, 0);
          ctx.lineTo(glintR * 0.16, glintR * 0.16);
          ctx.lineTo(0, glintR);
          ctx.lineTo(-glintR * 0.16, glintR * 0.16);
          ctx.lineTo(-glintR * 1.35, 0);
          ctx.lineTo(-glintR * 0.16, -glintR * 0.16);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Classic Star-Spangled Cowboy Hat sitting cleanly atop head
        const hatY = -9.6;
        // Upturned curved cowboy hat brim
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-18.5, hatY - 2.6);
        ctx.quadraticCurveTo(0, hatY + 5.2, 18.5, hatY - 2.6);
        ctx.quadraticCurveTo(0, hatY + 1.2, -18.5, hatY - 2.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Dented cowboy crown (classic cattleman crease)
        ctx.fillStyle = '#172554';
        ctx.beginPath();
        ctx.moveTo(-10.8, hatY + 0.5);
        ctx.lineTo(-8.8, hatY - 12.2);
        ctx.quadraticCurveTo(-4.2, hatY - 14.4, 0, hatY - 11.4);
        ctx.quadraticCurveTo(4.2, hatY - 14.4, 8.8, hatY - 12.2);
        ctx.lineTo(10.8, hatY + 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Patriotic Crimson Hatband + Crisp White Star
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(-10.2, hatY - 3.6, 20.4, 3.6);
        ctx.fillStyle = '#F8FAFC';
        this.traceStarPath(ctx, facing * 2.2, hatY - 6.8, 3.4, 1.45, 5);
        ctx.fill();
        // Tiny flank stars
        this.traceStarPath(ctx, -facing * 4.8, hatY - 6.6, 1.9, 0.85, 5);
        ctx.fill();
        ctx.restore();
      }

      // 3. Base Weapon: Wooden / Brushed-Alloy Baseball Bat (stowed during Suplex grapple and after Act I toss)
      if (!isTransformed && pose.hasSword && !inAct1BatToss && !inSuplexGrapple) {
        const dx = pose.swordTip.x - pose.swordBase.x;
        const dy = pose.swordTip.y - pose.swordBase.y;
        const len = Math.hypot(dx, dy);
        if (len > 10) {
          const ux = dx / len;
          const uy = dy / len;
          const px = -uy;
          const py = ux;

          // Tapered wooden/alloy baseball bat profile (knob -> thin grip -> thick barrel -> rounded cap)
          ctx.save();
          // Bat body gradient along length
          const batGrad = ctx.createLinearGradient(
            pose.swordBase.x,
            pose.swordBase.y,
            pose.swordTip.x,
            pose.swordTip.y
          );
          if (drawRim) {
            batGrad.addColorStop(0, '#1E293B');
            batGrad.addColorStop(0.28, '#92400E');
            batGrad.addColorStop(0.65, '#D97706');
            batGrad.addColorStop(1, '#FDE68A');
          } else {
            batGrad.addColorStop(0, bladeColor);
            batGrad.addColorStop(1, bladeColor);
          }

          const g0 = len * 0.24;
          const b1 = len * 0.62;
          ctx.fillStyle = batGrad;
          ctx.beginPath();
          ctx.moveTo(pose.swordBase.x - ux * 4 - px * 2.8, pose.swordBase.y - uy * 4 - py * 2.8);
          ctx.lineTo(pose.swordBase.x + ux * g0 - px * 2.1, pose.swordBase.y + uy * g0 - py * 2.1);
          ctx.lineTo(pose.swordBase.x + ux * b1 - px * 4.8, pose.swordBase.y + uy * b1 - py * 4.8);
          ctx.lineTo(pose.swordTip.x - px * 5.2, pose.swordTip.y - py * 5.2);
          ctx.quadraticCurveTo(
            pose.swordTip.x + ux * 4.5,
            pose.swordTip.y + uy * 4.5,
            pose.swordTip.x + px * 5.2,
            pose.swordTip.y + py * 5.2
          );
          ctx.lineTo(pose.swordBase.x + ux * b1 + px * 4.8, pose.swordBase.y + uy * b1 + py * 4.8);
          ctx.lineTo(pose.swordBase.x + ux * g0 + px * 2.1, pose.swordBase.y + uy * g0 + py * 2.1);
          ctx.lineTo(pose.swordBase.x - ux * 4 + px * 2.8, pose.swordBase.y - uy * 4 + py * 2.8);
          ctx.closePath();
          ctx.fill();

          if (drawRim) {
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 1.25;
            ctx.stroke();

            // Patriotic Crimson & Blue Grip/Barrel Rings
            const ring1X = pose.swordBase.x + ux * (len * 0.56);
            const ring1Y = pose.swordBase.y + uy * (len * 0.56);
            const ring2X = pose.swordBase.x + ux * (len * 0.65);
            const ring2Y = pose.swordBase.y + uy * (len * 0.65);
            ctx.strokeStyle = '#DC2626';
            ctx.lineWidth = 3.0;
            ctx.beginPath();
            ctx.moveTo(ring1X - px * 4.4, ring1Y - py * 4.4);
            ctx.lineTo(ring1X + px * 4.4, ring1Y + py * 4.4);
            ctx.stroke();
            ctx.strokeStyle = '#2563EB';
            ctx.beginPath();
            ctx.moveTo(ring2X - px * 4.8, ring2Y - py * 4.8);
            ctx.lineTo(ring2X + px * 4.8, ring2Y + py * 4.8);
            ctx.stroke();

            // Crisp specular highlight ridge along barrel
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
            ctx.lineWidth = 1.4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(pose.swordBase.x + ux * (len * 0.38) - px * 1.6, pose.swordBase.y + uy * (len * 0.38) - py * 1.6);
            ctx.lineTo(pose.swordBase.x + ux * (len * 0.92) - px * 2.4, pose.swordBase.y + uy * (len * 0.92) - py * 2.4);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 4. Awakened Weapon: Massive 6-Barrel Rotary Minigun ("DEMOCRACY BREATHING: FULL AUTO")
      if (isTransformed && pose.hasSword) {
        const dx = pose.swordTip.x - pose.swordBase.x;
        const dy = pose.swordTip.y - pose.swordBase.y;
        const len = Math.hypot(dx, dy);
        if (len > 14) {
          const angle = Math.atan2(dy, dx);
          const isFiring =
            fighter != null &&
            (fighter.action === 'attack1' ||
              fighter.action === 'attack2' ||
              fighter.action === 'attack3' ||
              fighter.action === 'attack4') &&
            fighter.actionTime > 0.05 &&
            fighter.actionTime < fighter.actionDuration * 0.78;

          ctx.save();
          ctx.translate(pose.swordBase.x, pose.swordBase.y);
          ctx.rotate(angle);

          // Rear electric drive motor & heavy receiver housing
          ctx.fillStyle = drawRim ? '#1E293B' : bladeColor;
          ctx.strokeStyle = '#090D16';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(-12, -9.5, 30, 19, 3);
          ctx.fill();
          if (drawRim) ctx.stroke();

          // Top chainsaw-style carry handle
          ctx.strokeStyle = drawRim ? '#475569' : bladeColor;
          ctx.lineWidth = 3.0;
          ctx.beginPath();
          ctx.moveTo(-4, -9.5);
          ctx.lineTo(1, -17);
          ctx.lineTo(19, -17);
          ctx.lineTo(23, -9.5);
          ctx.stroke();

          // Under-slung Ammo Drum + Gold Brass Feed Belt
          if (drawRim) {
            ctx.fillStyle = '#334155';
            ctx.fillRect(-4, 9, 17, 10);
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(-4, 9, 17, 10);
            ctx.fillStyle = '#FACC15';
            for (let bi = 0; bi < 4; bi++) {
              ctx.fillRect(-1 + bi * 3.5, 11, 2.2, 6);
            }
            // Patriotic star badge on receiver
            ctx.fillStyle = '#DC2626';
            ctx.fillRect(0, -5, 14, 10);
            ctx.fillStyle = '#1D4ED8';
            ctx.fillRect(0, -5, 7, 5);
            ctx.fillStyle = '#FFFFFF';
            this.traceStarPath(ctx, 3.5, -2.5, 2.2, 1.0, 5);
            ctx.fill();
          }

          // 6 Rotating Clustered Barrels with continuous phase spin & motion blur at high RPM
          const barrelStart = 18;
          const barrelEnd = Math.max(46, len);
          const barrelLen = barrelEnd - barrelStart;
          const numBarrels = 6;
          for (let b = 0; b < numBarrels; b++) {
            const theta = minigunSpin + (b / numBarrels) * Math.PI * 2;
            const by = Math.sin(theta) * 6.8;
            const depth = Math.cos(theta);
            const shade = depth > 0 ? '#94A3B8' : '#334155';
            ctx.fillStyle = drawRim ? shade : bladeColor;
            ctx.fillRect(barrelStart, by - 1.55, barrelLen, 3.1);
            if (drawRim && depth > 0.25) {
              ctx.fillStyle = 'rgba(248, 250, 252, 0.42)';
              ctx.fillRect(barrelStart, by - 1.1, barrelLen, 1.0);
            }
          }

          // High-RPM Spin Blur Veil + Glowing Orange Heat Vents along barrels
          if (drawRim && minigunSpeed > 0.22) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = `rgba(248, 250, 252, ${0.14 * minigunSpeed})`;
            ctx.fillRect(barrelStart + 2, -7.2, barrelLen - 4, 14.4);
            ctx.fillStyle = `rgba(249, 115, 22, ${0.38 * minigunSpeed})`;
            ctx.fillRect(barrelEnd - 22, -6.4, 20, 12.8);
            ctx.restore();
          }

          // Heavy Barrel Clamp Rings (mid + muzzle)
          ctx.fillStyle = drawRim ? '#0F172A' : bladeColor;
          ctx.fillRect(barrelStart + barrelLen * 0.45, -8.4, 5, 16.8);
          ctx.fillRect(barrelEnd - 6, -8.4, 6, 16.8);
          if (drawRim) {
            ctx.fillStyle = '#EF4444';
            ctx.fillRect(barrelEnd - 4.5, -8.4, 2, 16.8);
          }

          // Blazing Multi-Spike Muzzle Flash when firing Awakened M1!
          if (drawRim && isFiring) {
            const flashScale = 0.8 + Math.sin(worldTime * 85) * 0.28;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.translate(barrelEnd + 4, 0);
            ctx.fillStyle = 'rgba(251, 146, 60, 0.85)';
            ctx.beginPath();
            ctx.moveTo(0, -14 * flashScale);
            ctx.lineTo(14 * flashScale, -5 * flashScale);
            ctx.lineTo(38 * flashScale, 0);
            ctx.lineTo(14 * flashScale, 5 * flashScale);
            ctx.lineTo(0, 14 * flashScale);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#FEF9C3';
            ctx.beginPath();
            ctx.moveTo(0, -7 * flashScale);
            ctx.lineTo(24 * flashScale, 0);
            ctx.lineTo(0, 7 * flashScale);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }

          ctx.restore();
        }
      }

      // 5. Tactical Call-In Props during Locked Stance (Radio for Eagle Airstrike / Red Briefcase for Nuclear Freedom)
      if (drawRim && callInKind === 'airstrike') {
        const rx = pose.handL.x;
        const ry = pose.handL.y;
        ctx.save();
        ctx.translate(rx, ry);
        // Black military handset
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.2;
        ctx.fillRect(-4, -9, 8, 15);
        ctx.strokeRect(-4, -9, 8, 15);
        // Whip antenna
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(facing * 2, -9);
        ctx.lineTo(facing * 4, -27);
        ctx.stroke();
        // Blinking tactical comms LED
        ctx.fillStyle = Math.sin(worldTime * 28) > 0 ? '#22C55E' : '#FACC15';
        ctx.beginPath();
        ctx.arc(0, -5, 1.8, 0, Math.PI * 2);
        ctx.fill();
        // Pulsing radio transmission arcs radiating from antenna tip
        ctx.globalCompositeOperation = 'lighter';
        for (let w = 0; w < 3; w++) {
          const prog = (worldTime * 3.2 + w * 0.33) % 1;
          ctx.strokeStyle = `rgba(96, 165, 250, ${(1 - prog) * 0.85})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(facing * 4, -27, 6 + prog * 28, -Math.PI * 0.72, -Math.PI * 0.08);
          ctx.stroke();
        }
        ctx.restore();
      } else if (drawRim && callInKind === 'nuke') {
        const bx = pose.handL.x + facing * 8;
        const by = pose.handL.y + 2;
        ctx.save();
        ctx.translate(bx, by);
        // Armored Crimson/Black Nuclear Football Briefcase (open clamshell)
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 1.8;
        // Lower console tray
        ctx.fillRect(-13, -2, 26, 12);
        ctx.strokeRect(-13, -2, 26, 12);
        // Raised upper screen lid
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(-12, -16, 24, 14);
        ctx.strokeRect(-12, -16, 24, 14);
        // Glowing Amber/Red Tactical Targeting Screen
        ctx.fillStyle = Math.sin(worldTime * 22) > 0 ? '#EF4444' : '#F59E0B';
        ctx.fillRect(-9, -13, 18, 8);
        // Raised Glowing Red Launch Button
        ctx.fillStyle = '#FF1E42';
        ctx.beginPath();
        ctx.arc(2, 3, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(254, 202, 202, 0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(2, 3, 6 + Math.sin(worldTime * 24) * 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (fighterId === 'strength') {
      if (drawRim) {
        const adrenaline = isTransformed ? 1 : fighter ? fighter.strengthAdrenalineLevel : 0;
        const hasArmor = fighter != null && fighter.superArmorTimer > 0;

        // 1. Crisp white cloth headband tied cleanly across pitch-black head
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 3.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pose.head.x - 10.6, pose.head.y - 3.4);
        ctx.lineTo(pose.head.x + 10.6, pose.head.y - 3.4);
        ctx.stroke();

        // 2. Crisp white athletic wrist & ankle wraps + clenched fist tape
        drawLimbBand(pose.elbowL, pose.handL, 0.72, 7.2, 5.2, '#F8FAFC');
        drawLimbBand(pose.elbowR, pose.handR, 0.72, 7.6, 5.4, '#F8FAFC');
        drawLimbBand(pose.kneeL, pose.footL, 0.78, 7.0, 5.3, '#F8FAFC');
        drawLimbBand(pose.kneeR, pose.footR, 0.78, 7.2, 5.4, '#F8FAFC');
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(pose.handL.x, pose.handL.y, 4.4, 0, Math.PI * 2);
        ctx.arc(pose.handR.x, pose.handR.y, 4.7, 0, Math.PI * 2);
        ctx.fill();

        // 3. Glowing crimson-orange Adrenaline veins surging through spine, shoulders & arms (Act II/III + Awakened)
        if (adrenaline > 0.04) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const pulse = 0.72 + Math.sin(worldTime * 16) * 0.28;
          ctx.globalAlpha = Math.min(1, adrenaline * 0.92 * pulse);
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          // Central surging spine artery
          ctx.beginPath();
          ctx.moveTo(pose.hip.x, pose.hip.y - 2);
          ctx.quadraticCurveTo(pose.spine.x, pose.spine.y, pose.neck.x, pose.neck.y);
          ctx.stroke();

          // Branching veins into shoulders & forearms
          ctx.strokeStyle = '#F97316';
          ctx.lineWidth = 1.65;
          ctx.beginPath();
          ctx.moveTo(pose.neck.x, pose.neck.y + 3);
          ctx.lineTo(pose.shoulderR.x, pose.shoulderR.y);
          ctx.lineTo(pose.elbowR.x, pose.elbowR.y);
          ctx.lineTo(pose.handR.x, pose.handR.y);
          ctx.moveTo(pose.neck.x, pose.neck.y + 3);
          ctx.lineTo(pose.shoulderL.x, pose.shoulderL.y);
          ctx.lineTo(pose.elbowL.x, pose.elbowL.y);
          ctx.lineTo(pose.handL.x, pose.handL.y);
          ctx.stroke();

          // Bright incandescent inner core pulse along spine
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 0.95;
          ctx.beginPath();
          ctx.moveTo(pose.spine.x, pose.spine.y + 4);
          ctx.lineTo(pose.neck.x, pose.neck.y);
          ctx.stroke();
          ctx.restore();
        }

        // 4. Blazing crimson-gold eyes when Awakened (Adrenaline Overdrive)
        if (isTransformed) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const ex = pose.head.x + facing * 4.4;
          const ey = pose.head.y - 0.6;
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ex - facing * 2.5, ey + 0.6);
          ctx.lineTo(ex + facing * 3.8, ey - 1.2);
          ctx.stroke();
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          // Trailing crimson-gold overdrive eye flare streak
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - facing * 17, ey - 4.2);
          ctx.stroke();
          ctx.restore();
        }

        // 5. Subtle curling pressurized air-vapor trails around clenched fists (crimson-white steam when Awakened)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const vaporColor = isTransformed ? 'rgba(254, 202, 202, 0.62)' : 'rgba(248, 250, 252, 0.48)';
        const hands = [pose.handR, pose.handL];
        for (let hi = 0; hi < hands.length; hi++) {
          const h = hands[hi];
          const phase = worldTime * (isTransformed ? 6.2 : 3.8) + hi * 2.1;
          ctx.strokeStyle = vaporColor;
          ctx.lineWidth = isTransformed ? 2.0 : 1.45;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(h.x, h.y);
          ctx.quadraticCurveTo(
            h.x - facing * (6 + Math.sin(phase) * 4),
            h.y - 7 - (phase % 1) * 8,
            h.x - facing * (12 + Math.cos(phase) * 5),
            h.y - 14 - Math.sin(phase * 0.7) * 5
          );
          ctx.stroke();
        }
        ctx.restore();

        // 6. Super Armor Amber-Orange Kinetic Aura around leading shoulder/chest during > UNSTOPPABLE BULLDOZER
        if (hasArmor) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const armorPulse = 0.72 + Math.sin(worldTime * 28) * 0.25;
          ctx.strokeStyle = `rgba(249, 115, 22, ${armorPulse.toFixed(2)})`;
          ctx.lineWidth = 4.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(pose.shoulderR.x + facing * 6, pose.spine.y - 2, 26, -Math.PI * 0.45, Math.PI * 0.45, facing < 0);
          ctx.stroke();
          ctx.strokeStyle = `rgba(254, 240, 138, ${(armorPulse * 0.85).toFixed(2)})`;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(pose.shoulderR.x + facing * 12, pose.spine.y - 2, 32, -Math.PI * 0.36, Math.PI * 0.36, facing < 0);
          ctx.stroke();
          ctx.restore();
        }
      }
    } else if (fighterId === 'realman') {
      if (drawRim) {
        const freshHair = fighter ? fighter.realManFreshHair : false;
        const isAwakenCut = fighter != null && fighter.action === 'awaken';
        const sunglassesOff = fighter != null && fighter.realManSunglassesOff;
        const glarePull = fighter != null && fighter.realManGlarePull;
        const phoneInHand = fighter != null && fighter.realManPhoneInHand;
        const peaceSign = fighter != null && fighter.realManPeaceSign;
        const counterArmed = fighter != null && fighter.realManCounterArmed;
        const isCombing = fighter != null && fighter.action === 'subskill';
        const isAwakenWink =
          isAwakenCut &&
          fighter != null &&
          fighter.actionTime >= 0.42 &&
          fighter.actionTime < COMBAT_TUNING.REALMAN_AWAKENING_ACT1_END + 0.35;
        const vx = fighter ? fighter.vx : 0;
        const vy = fighter ? fighter.vy : 0;
        const clothLagX = Math.max(-14, Math.min(14, -vx * 0.022)) + Math.sin(worldTime * 6.8) * 1.4;
        const clothLagY = Math.max(-5, Math.min(5, -vy * 0.012));

        // 0. AWAKENED "UNBOTHERED GIGACHAD": Soft Feathered Golden Red-Carpet Aura Halo behind Open Black Blazer!
        if (isTransformed) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const auraPulse = 0.82 + Math.sin(worldTime * 11.5) * 0.18;
          const auraSprite = this.ensureRealManAuraSprite();
          if (auraSprite) {
            ctx.globalAlpha = 0.72 * auraPulse;
            ctx.drawImage(auraSprite, pose.spine.x - 66, pose.spine.y - 78, 132, 144);
          }

          // Sleek rising curved golden flame tongues framing the open black blazer
          ctx.globalAlpha = 1;
          ctx.strokeStyle = `rgba(250, 204, 21, ${(0.58 * auraPulse).toFixed(3)})`;
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          for (let fi = -2; fi <= 2; fi++) {
            const phase = worldTime * 9.5 + fi * 1.4;
            const fx = pose.hip.x + fi * 9.5 + Math.sin(phase) * 3.2;
            const fy = pose.hip.y + 8 - ((worldTime * 48 + (fi + 3) * 19) % 44);
            ctx.beginPath();
            ctx.moveTo(fx, fy + 16);
            ctx.quadraticCurveTo(fx + Math.cos(phase) * 4.5, fy + 6, fx - facing * 2.2, fy - 10);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 1. Tailored Black Slacks (curved Bezier trousers + pressed crease + dress loafers)
        ctx.save();
        const drawSlackLeg = (
          hipPt: { x: number; y: number },
          kneePt: { x: number; y: number },
          footPt: { x: number; y: number },
          isFront: boolean
        ) => {
          const cuffX = kneePt.x + (footPt.x - kneePt.x) * 0.88;
          const cuffY = kneePt.y + (footPt.y - kneePt.y) * 0.88;
          const baseCol = isFront ? '#0B0F1A' : '#06080E';
          drawTaperedBezierSegment(hipPt.x, hipPt.y, kneePt.x, kneePt.y, facing * (isFront ? 1.5 : -1.2), 6.2, 5.1, baseCol);
          drawTaperedBezierSegment(kneePt.x, kneePt.y, cuffX, cuffY, -facing * (isFront ? 1.1 : -0.9), 5.0, 4.0, baseCol);

          const dx = cuffX - kneePt.x;
          const dy = cuffY - kneePt.y;
          const len = Math.hypot(dx, dy) || 1;
          const px = -dy / len;
          const py = dx / len;
          ctx.strokeStyle = isTransformed ? 'rgba(250, 204, 21, 0.55)' : isFront ? '#475569' : '#334155';
          ctx.lineWidth = 1.3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cuffX - px * 4.2, cuffY - py * 4.2);
          ctx.lineTo(cuffX + px * 4.2, cuffY + py * 4.2);
          ctx.stroke();

          if (isFront) {
            ctx.strokeStyle = isTransformed ? 'rgba(254, 240, 138, 0.45)' : 'rgba(148, 163, 184, 0.48)';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(hipPt.x + facing * 2.0, hipPt.y + 1);
            ctx.quadraticCurveTo(kneePt.x + facing * 2.4, kneePt.y, cuffX + facing * 1.2, cuffY);
            ctx.stroke();
          }

          // Polished black Italian dress loafer with subtle metallic toe sheen
          ctx.fillStyle = '#09090B';
          ctx.strokeStyle = isTransformed ? '#FACC15' : '#475569';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.ellipse(footPt.x + facing * 3.8, footPt.y - 1.6, 8.2, 3.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isTransformed ? '#FEF08A' : 'rgba(226, 232, 240, 0.65)';
          ctx.beginPath();
          ctx.ellipse(footPt.x + facing * 6.5, footPt.y - 2.6, 2.8, 1.0, -facing * 0.2, 0, Math.PI * 2);
          ctx.fill();
        };
        drawSlackLeg(pose.hip, pose.kneeL, pose.footL, false);
        drawSlackLeg(pose.hip, pose.kneeR, pose.footR, true);
        ctx.restore();

        // 2. Fitted White Tee + Open Tailored Black Blazer (with Golden Aura Rim-Light when Awakened!)
        ctx.save();
        const topL = { x: pose.shoulderL.x - facing * 1.8, y: pose.shoulderL.y - 2.2 };
        const topR = { x: pose.shoulderR.x + facing * 2.2, y: pose.shoulderR.y - 2.2 };
        const waistL = { x: pose.hip.x - facing * 5.8, y: pose.hip.y + 0.6 };
        const waistR = { x: pose.hip.x + facing * 6.4, y: pose.hip.y + 0.6 };
        const spineShift = (pose.spine.x - (pose.neck.x + pose.hip.x) * 0.5) * 0.85;
        const midBackX = (topL.x + waistL.x) * 0.5 + spineShift - facing * 1.4;
        const midBackY = (topL.y + waistL.y) * 0.5;
        const midFrontX = (topR.x + waistR.x) * 0.5 + spineShift + facing * 1.6;
        const midFrontY = (topR.y + waistR.y) * 0.5;

        // 2a. Fitted Crisp White Crew-Neck Tee underneath open blazer
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = isTransformed ? '#FDE047' : '#CBD5E1';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(topL.x + facing * 1.2, topL.y + 0.8);
        ctx.quadraticCurveTo(pose.neck.x, pose.neck.y + 5.4, topR.x - facing * 1.2, topR.y + 0.8);
        ctx.quadraticCurveTo(midFrontX - facing * 0.6, midFrontY, waistR.x - facing * 0.6, waistR.y);
        ctx.quadraticCurveTo(pose.hip.x, pose.hip.y + 2.0, waistL.x + facing * 0.6, waistL.y);
        ctx.quadraticCurveTo(midBackX + facing * 0.6, midBackY, topL.x + facing * 1.2, topL.y + 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Tailored belt + metallic gold buckle over white tee waist
        ctx.strokeStyle = '#09090B';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(waistL.x, waistL.y + 0.8);
        ctx.quadraticCurveTo(pose.hip.x, pose.hip.y + 2.0, waistR.x, waistR.y + 0.8);
        ctx.stroke();
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(pose.hip.x + facing * 2.0 - 2.3, pose.hip.y - 0.6, 4.6, 3.2);

        // 2b. Open Tailored Black Blazer / Suit Jacket (billowing curved panels + dynamic centrifugal flare on attack4 360° spin!)
        let spinFlare = 0;
        if (fighter && fighter.action === 'attack4' && fighter.actionDuration > 0) {
          const p4 = fighter.actionTime / fighter.actionDuration;
          if (p4 >= 0.16 && p4 <= 0.62) {
            spinFlare = Math.sin(((p4 - 0.16) / 0.46) * Math.PI);
          }
        }
        const tailBackX = waistL.x - facing * (6.5 + spinFlare * 19.5) + clothLagX * (0.85 + spinFlare * 0.4);
        const tailBackY = waistL.y + 13.5 - spinFlare * 8.5 + clothLagY;
        const tailFrontX = waistR.x + facing * (4.5 + spinFlare * 13.5) + clothLagX * 0.45;
        const tailFrontY = waistR.y + 12.2 - spinFlare * 6.5 + clothLagY;

        // Back blazer panel (sweeps with motion physics + centrifugal spin flare)
        ctx.fillStyle = '#0B0E17';
        ctx.strokeStyle = isTransformed || spinFlare > 0.25 ? '#FACC15' : '#334155';
        ctx.lineWidth = isTransformed || spinFlare > 0.25 ? 1.85 : 1.35;
        ctx.beginPath();
        ctx.moveTo(pose.neck.x - facing * 2.0, pose.neck.y - 1.0);
        ctx.lineTo(topL.x - facing * 2.8, topL.y + 0.5);
        ctx.quadraticCurveTo(
          midBackX - facing * (4.2 + spinFlare * 9.5) + clothLagX * 0.4,
          midBackY + 2 - spinFlare * 3.5,
          tailBackX,
          tailBackY
        );
        ctx.quadraticCurveTo(
          pose.hip.x - facing * (3.5 + spinFlare * 6.5) + clothLagX * 0.35,
          waistL.y + 10.5 - spinFlare * 5.0,
          waistL.x + facing * 2.2,
          waistL.y + 1.8
        );
        ctx.quadraticCurveTo(pose.spine.x - facing * 1.4, pose.spine.y - 2, pose.neck.x - facing * 2.0, pose.neck.y - 1.0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Front open blazer lapel panel (frames white tee cleanly + flares on 360° spin)
        ctx.fillStyle = '#111827';
        ctx.strokeStyle = isTransformed || spinFlare > 0.25 ? '#FEF08A' : '#475569';
        ctx.lineWidth = isTransformed || spinFlare > 0.25 ? 1.85 : 1.35;
        ctx.beginPath();
        ctx.moveTo(pose.neck.x + facing * 2.6, pose.neck.y - 0.8);
        ctx.lineTo(topR.x + facing * 2.8, topR.y + 0.6);
        ctx.quadraticCurveTo(
          midFrontX + facing * (3.2 + spinFlare * 7.5) + clothLagX * 0.25,
          midFrontY + 2 - spinFlare * 2.5,
          tailFrontX,
          tailFrontY
        );
        ctx.quadraticCurveTo(
          pose.hip.x + facing * (4.2 + spinFlare * 5.0) + clothLagX * 0.2,
          waistR.y + 9.2 - spinFlare * 4.0,
          waistR.x - facing * 1.2,
          waistR.y + 1.4
        );
        ctx.quadraticCurveTo(pose.spine.x + facing * 3.8, pose.spine.y - 1.5, pose.neck.x + facing * 2.6, pose.neck.y - 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Golden-white centrifugal spin-flare air ribbon around flaring blazer coattails on Hit 4
        if (spinFlare > 0.28) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = `rgba(254, 240, 138, ${(0.72 * spinFlare).toFixed(2)})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(pose.hip.x, pose.hip.y - 4, 22 + spinFlare * 10, -0.35, Math.PI * 1.05);
          ctx.stroke();
          ctx.restore();
        }

        // Crisp notched silk lapel collar + metallic gold pocket square
        ctx.strokeStyle = isTransformed ? '#FACC15' : '#94A3B8';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(pose.neck.x + facing * 2.5, pose.neck.y + 0.2);
        ctx.lineTo(pose.spine.x + facing * 6.2, pose.spine.y - 4.8);
        ctx.lineTo(pose.spine.x + facing * 3.4, pose.spine.y + 2.2);
        ctx.stroke();

        // Gold pocket square accent
        ctx.fillStyle = isTransformed ? '#FEF08A' : '#FACC15';
        ctx.beginPath();
        ctx.moveTo(pose.spine.x + facing * 4.6, pose.spine.y - 4.4);
        ctx.lineTo(pose.spine.x + facing * 7.8, pose.spine.y - 6.0);
        ctx.lineTo(pose.spine.x + facing * 7.4, pose.spine.y - 3.2);
        ctx.closePath();
        ctx.fill();

        // Tailored Black Blazer Sleeves over Curved Bezier Arms (with golden rim sheen when Awakened!)
        drawTaperedBezierSegment(pose.shoulderL.x, pose.shoulderL.y, pose.elbowL.x, pose.elbowL.y, -facing * 1.2, 5.2, 4.3, '#0B0F1A');
        drawTaperedBezierSegment(pose.elbowL.x, pose.elbowL.y, pose.handL.x, pose.handL.y, -facing * 0.8, 4.2, 3.2, '#0B0F1A');
        drawTaperedBezierSegment(pose.shoulderR.x, pose.shoulderR.y, pose.elbowR.x, pose.elbowR.y, facing * 1.3, 5.5, 4.5, '#111827');
        drawTaperedBezierSegment(pose.elbowR.x, pose.elbowR.y, pose.handR.x, pose.handR.y, facing * 0.9, 4.4, 3.4, '#111827');

        // Crisp white shirt cuffs peeking at wrists
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(pose.handL.x, pose.handL.y, 2.9, 0, Math.PI * 2);
        ctx.arc(pose.handR.x, pose.handR.y, 3.1, 0, Math.PI * 2);
        ctx.fill();

        // Awakened Blazer Golden Rim-Lighting along shoulders, lapels & sleeves
        if (isTransformed) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const rimPulse = 0.8 + Math.sin(worldTime * 11) * 0.2;
          ctx.strokeStyle = `rgba(250, 204, 21, ${(0.88 * rimPulse).toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pose.head.x + facing * 8.5, pose.head.y - 7.5);
          ctx.quadraticCurveTo(pose.head.x + facing * 13.0, pose.head.y + 1.5, pose.head.x + facing * 7.8, pose.head.y + 9.2);
          ctx.stroke();

          ctx.strokeStyle = `rgba(254, 240, 138, ${(0.9 * rimPulse).toFixed(2)})`;
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          ctx.moveTo(topR.x + facing * 2.4, topR.y + 0.5);
          ctx.quadraticCurveTo(midFrontX + facing * 3.8 + clothLagX * 0.25, midFrontY + 2, tailFrontX, tailFrontY);
          ctx.moveTo(pose.shoulderR.x, pose.shoulderR.y - 2.5);
          ctx.lineTo(pose.elbowR.x + facing * 2.0, pose.elbowR.y - 1.5);
          ctx.lineTo(pose.handR.x + facing * 1.8, pose.handR.y - 1.5);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();

        // 3. One-Hand Parry Golden Barrier Arc during > FAN DOGPILE COUNTER stance
        if (counterArmed) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const cPulse = 0.72 + Math.sin(worldTime * 20) * 0.28;
          ctx.strokeStyle = `rgba(250, 204, 21, ${cPulse.toFixed(2)})`;
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(pose.handR.x + facing * 8, pose.handR.y, 20, -Math.PI * 0.45, Math.PI * 0.45, facing < 0);
          ctx.stroke();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(pose.handR.x + facing * 12, pose.handR.y, 13, -Math.PI * 0.36, Math.PI * 0.36, facing < 0);
          ctx.stroke();
          ctx.restore();
        }

        // 4. Dynamic Velocity-Lagged Glossy Styled Hair (Default) OR Sculpted Pompadour (FRESH HAIR)
        const lagX = Math.max(-6.5, Math.min(6.5, -vx * 0.014)) + Math.sin(worldTime * 5.2) * 0.9;
        const lagY = Math.max(-3.5, Math.min(3.5, -vy * 0.009));
        ctx.save();
        ctx.translate(pose.head.x, pose.head.y);
        if (!freshHair) {
          ctx.fillStyle = '#07080B';
          ctx.strokeStyle = isTransformed ? '#FACC15' : '#475569';
          ctx.lineWidth = isTransformed ? 1.45 : 1.15;
          ctx.beginPath();
          ctx.moveTo(-facing * 9.8, -3.5);
          ctx.quadraticCurveTo(-facing * 14.5 + lagX * 0.9, -9.5 + lagY, -facing * 14.2 + lagX, -14.2 + lagY * 0.8);
          ctx.quadraticCurveTo(-facing * 9.5 + lagX * 0.5, -12.2, -facing * 6.8, -10.5);
          ctx.quadraticCurveTo(-facing * 7.2 + lagX * 0.8, -16.5 + lagY, -facing * 3.2 + lagX * 0.95, -20.2 + lagY);
          ctx.quadraticCurveTo(-facing * 0.8 + lagX * 0.4, -15.2, facing * 0.8, -12.6);
          ctx.quadraticCurveTo(facing * 3.5 + lagX * 0.7, -18.5 + lagY, facing * 7.6 + lagX * 0.85, -19.4 + lagY);
          ctx.quadraticCurveTo(facing * 7.8 + lagX * 0.3, -14.0, facing * 7.8, -11.4);
          ctx.quadraticCurveTo(facing * 12.2 + lagX * 0.65, -14.2 + lagY * 0.7, facing * 13.6 + lagX * 0.75, -11.8 + lagY * 0.6);
          ctx.quadraticCurveTo(facing * 11.4, -7.8, facing * 9.5, -5.2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = isTransformed ? 'rgba(254, 240, 138, 0.55)' : 'rgba(148, 163, 184, 0.38)';
          ctx.lineWidth = 1.1;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-facing * 6.5, -9.0);
          ctx.quadraticCurveTo(-facing * 3.5 + lagX * 0.5, -14.5, -facing * 2.5 + lagX * 0.7, -17.5);
          ctx.moveTo(facing * 1.5, -10.5);
          ctx.quadraticCurveTo(facing * 4.5 + lagX * 0.4, -14.8, facing * 6.4 + lagX * 0.6, -16.8);
          ctx.stroke();
        } else {
          // Glossy Sculpted Swept-Back Pompadour + Golden-White Aura & Animated "TING!" Star Flare
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const auraPulse = 0.58 + Math.sin(worldTime * 8.5) * 0.25;
          ctx.strokeStyle = `rgba(250, 204, 21, ${(0.45 * auraPulse).toFixed(2)})`;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(facing * 11.8, -5.5);
          ctx.quadraticCurveTo(facing * 16.0, -18.8, facing * 2.8, -19.8);
          ctx.quadraticCurveTo(-facing * 9.8, -20.5, -facing * 15.8 + lagX * 0.3, -9.8);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = '#090C14';
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(facing * 10.6, -5.0);
          ctx.quadraticCurveTo(facing * 15.0, -17.5, facing * 2.8, -18.5);
          ctx.quadraticCurveTo(-facing * 8.8, -19.4, -facing * 15.2 + lagX * 0.35, -10.2 + lagY * 0.25);
          ctx.quadraticCurveTo(-facing * 12.0, -4.6, -facing * 7.6, -5.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = '#FEF9C3';
          ctx.lineWidth = 2.1;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(facing * 9.6, -11.6);
          ctx.quadraticCurveTo(facing * 1.2, -16.6, -facing * 10.2 + lagX * 0.2, -11.0);
          ctx.stroke();

          // Animated 4-point golden-white "TING!" star flare
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const sparklePulse = 0.65 + Math.sin(worldTime * 9.5) * 0.35;
          const sx = facing * 10.2;
          const sy = -16.4;
          const arm = 6.2 + sparklePulse * 5.2;
          ctx.strokeStyle = `rgba(254, 240, 138, ${sparklePulse.toFixed(2)})`;
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          ctx.moveTo(sx - arm, sy);
          ctx.lineTo(sx + arm, sy);
          ctx.moveTo(sx, sy - arm);
          ctx.lineTo(sx, sy + arm);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 5. Sleek Rectangular Black Sunglasses with Diagonal Specular Glint (pulled slightly down on Glare, removed when thrown/cutscene!)
        if (!sunglassesOff) {
          ctx.globalCompositeOperation = 'source-over';
          const glassTilt = glarePull ? facing * 0.24 : 0;
          const glassDropY = glarePull ? 3.2 : 0;
          ctx.save();
          ctx.translate(facing * 4.8, -1.8 + glassDropY);
          ctx.rotate(glassTilt);
          ctx.strokeStyle = '#1E293B';
          ctx.lineWidth = 1.65;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-facing * 6.2, -1.1);
          ctx.lineTo(-facing * 13.8, -2.0);
          ctx.stroke();
          ctx.fillStyle = '#030305';
          ctx.strokeStyle = isTransformed || freshHair ? '#FACC15' : '#E2E8F0';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.roundRect(-6.8, -3.5, 13.6, 6.4, 1.7);
          ctx.fill();
          ctx.stroke();
          // Clipped diagonal specular sheen sweeping smoothly across lenses
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(-6.0, -2.8, 12.0, 5.0, 1.2);
          ctx.clip();
          const glintCycle = (worldTime * 0.58) % 1.3;
          const sheenX = -10 + Math.min(1, glintCycle) * 24;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.beginPath();
          ctx.moveTo(sheenX, -3.4);
          ctx.lineTo(sheenX + 2.6, -3.4);
          ctx.lineTo(sheenX - 0.6, 3.2);
          ctx.lineTo(sheenX - 3.2, 3.2);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          ctx.restore();
        }

        // Blinding Golden Eye-Gleam Star Flare during > FLASH GLARE pull OR Act I Red-Carpet Wink!
        if (glarePull || isAwakenWink) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const wx = facing * 6.8;
          const wy = -3.8;
          const wArm = 11.5 + Math.sin(worldTime * 24) * 4.5;
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(wx - wArm, wy);
          ctx.lineTo(wx + wArm, wy);
          ctx.moveTo(wx, wy - wArm * 0.8);
          ctx.lineTo(wx, wy + wArm * 0.8);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(wx, wy, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();

        // 6. Held Props: Sleek Glowing Smartphone (`phoneInHand`), Peace Sign (`peaceSign`), Golden Pocket Comb (`isCombing`)
        if (phoneInHand) {
          ctx.save();
          ctx.translate(pose.handR.x + facing * 4, pose.handR.y - 3);
          ctx.rotate(facing * -0.18);
          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.roundRect(-4.5, -8.5, 9.0, 16.5, 2.2);
          ctx.fill();
          ctx.stroke();
          // Glowing screen face
          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(-3.1, -6.5, 6.2, 11.5);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(-2.0, -5.0, 4.0, 1.4);
          ctx.fillRect(-2.0, -2.5, 3.2, 1.1);
          ctx.restore();
        }

        if (peaceSign) {
          ctx.save();
          ctx.strokeStyle = '#F8FAFC';
          ctx.lineWidth = 2.1;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pose.handL.x, pose.handL.y);
          ctx.lineTo(pose.handL.x - facing * 4, pose.handL.y - 10);
          ctx.moveTo(pose.handL.x, pose.handL.y);
          ctx.lineTo(pose.handL.x + facing * 3, pose.handL.y - 10.5);
          ctx.stroke();
          ctx.restore();
        }

        if (isCombing) {
          const combAng = Math.atan2(pose.handR.y - pose.elbowR.y, pose.handR.x - pose.elbowR.x);
          this.drawGoldenPocketComb(ctx, pose.handR.x, pose.handR.y, combAng, 1.08);
        }
      }
    }

    ctx.restore();
  }

  private drawAdminHolographicTerminal(
    ctx: CanvasRenderingContext2D,
    anchorX: number,
    anchorY: number,
    facing: 1 | -1,
    terminalLog: string,
    terminalFlash: number,
    isTransformed: boolean,
    worldTime: number
  ): void {
    const hoverY = Math.sin(worldTime * 3.6) * 3.2;
    const popProgress = Math.min(1, terminalFlash / 0.32);
    // Smooth scale: 0.75 compact idle -> 1.15 reactive pop on skill cast or combo finisher!
    const scale = 0.75 + popProgress * 0.4;
    const glitching = terminalFlash > 0.5;
    const glitchX = glitching ? (seededNoise(Math.floor(worldTime * 90), 5) - 0.5) * 8 : 0;
    const isCrimsonCmd = terminalLog.includes('lock') || terminalLog.includes('LOCK');
    const accent = isCrimsonCmd ? '#FF2A4B' : '#00FF66';

    const cleanCmd = terminalLog.replace(/^root@arena:~#\s*/i, '').trim() || '> ready_';
    const displayCmd = cleanCmd.length > 26 ? `${cleanCmd.slice(0, 25)}…` : cleanCmd;
    ctx.save();
    ctx.font = '700 7.2px monospace';
    const measuredCmdW = ctx.measureText(displayCmd).width;
    const w = Math.max(78, Math.ceil(measuredCmdW) + 14);
    const h = 22;
    const hw = w * 0.5;
    const hh = h * 0.5;
    ctx.translate(anchorX + glitchX, anchorY + hoverY);
    // Subtle cyberpunk perspective tilt so it floats organically behind his shoulder
    ctx.transform(1, -0.045 * facing, -0.08 * facing, 1, 0, 0);
    ctx.scale(scale, scale);

    // Semi-transparent dark glass panel (rgba(4, 14, 10, 0.72))
    ctx.fillStyle = 'rgba(4, 14, 10, 0.72)';
    ctx.fillRect(-hw, -hh, w, h);

    // Quick horizontal scanline glitch flash during active pop
    if (glitching) {
      const sliceY = ((worldTime * 180) % h) - hh;
      ctx.fillStyle = isCrimsonCmd ? 'rgba(255, 42, 75, 0.28)' : 'rgba(0, 255, 102, 0.28)';
      ctx.fillRect(-hw - 3, sliceY, w + 6, 4);
    }

    // Crisp Corner Bracket Borders (instead of a heavy solid box)
    ctx.strokeStyle = isTransformed && !isCrimsonCmd ? '#6EE7B7' : accent;
    ctx.lineWidth = 1.5;
    const br = 5.5;
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + br); ctx.lineTo(-hw, -hh); ctx.lineTo(-hw + br, -hh);
    ctx.moveTo(hw - br, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(hw, -hh + br);
    ctx.moveTo(-hw, hh - br); ctx.lineTo(-hw, hh); ctx.lineTo(-hw + br, hh);
    ctx.moveTo(hw - br, hh); ctx.lineTo(hw, hh); ctx.lineTo(hw, hh - br);
    ctx.stroke();

    // Tiny glowing status dot + quiet header line
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(-hw + 5.5, -hh + 5.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '700 5.5px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(167, 243, 208, 0.72)';
    ctx.fillText('root@arena', -hw + 10, -hh + 5.5);

    // Crisp readable monospace emerald command text
    ctx.font = '700 7.2px monospace';
    ctx.fillStyle = isCrimsonCmd ? '#FDA4AF' : '#00FF66';
    ctx.fillText(displayCmd, -hw + 5, 4.5);

    ctx.restore();
  }

  private drawAdminDigitalBlade(
    ctx: CanvasRenderingContext2D,
    base: { x: number; y: number },
    tip: { x: number; y: number },
    bladeColor: string,
    drawRim: boolean,
    worldTime: number,
    facing: 1 | -1 = 1
  ): void {
    const dx = tip.x - base.x;
    const dy = tip.y - base.y;
    const len = Math.hypot(dx, dy);
    if (len < 12) return;
    const angle = Math.atan2(dy, dx);
    // Subtle classic katana sori curvature bending gently upward relative to facing
    const curve = -len * 0.085 * facing;

    ctx.save();
    ctx.translate(base.x, base.y);
    ctx.rotate(angle);
    if (facing < 0) ctx.scale(1, -1);

    // 1. Sleek deep-emerald cybernetic hilt & minimalist glowing tsuba emitter
    ctx.strokeStyle = drawRim ? '#065F46' : bladeColor;
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();

    if (drawRim) {
      // Glowing emerald emitter guard
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -7.5);
      ctx.lineTo(0, 7.5);
      ctx.stroke();

      // Additive emerald aura hugging the curved katana edge
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.42;
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.quadraticCurveTo(len * 0.56, curve * 1.15, len + 2, 0);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Long, razor-sharp curved emerald energy katana body tapering to a needle tip
    ctx.fillStyle = drawRim ? 'rgba(6, 78, 59, 0.84)' : bladeColor;
    ctx.beginPath();
    ctx.moveTo(0, -3.2 * facing);
    ctx.quadraticCurveTo(len * 0.54, curve - 4.0 * facing, len, 0);
    ctx.quadraticCurveTo(len * 0.54, curve + 2.4 * facing, 0, 2.2 * facing);
    ctx.closePath();
    ctx.fill();

    if (drawRim) {
      // Glowing emerald back-spine & inner circuit pulse
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 2.0 * facing);
      ctx.quadraticCurveTo(len * 0.54, curve + 2.2 * facing, len, 0);
      ctx.stroke();

      // Bright white-hot razor cutting edge along outer katana curve!
      ctx.strokeStyle = '#ECFDF5';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(1, -2.8 * facing);
      ctx.quadraticCurveTo(len * 0.54, curve - 3.6 * facing, len, 0);
      ctx.stroke();

      // Subtle streaming energy pulse sliding along the data-blade edge
      const pulseT = (worldTime * 2.4) % 1;
      const px = len * (0.15 + pulseT * 0.72);
      const py = 2 * (1 - pulseT) * pulseT * curve;
      ctx.fillStyle = '#ECFDF5';
      ctx.fillRect(px - 4, py - 1.2, 8, 2.2);
    }

    ctx.restore();
  }

  private drawViraBlade(
    ctx: CanvasRenderingContext2D,
    base: { x: number; y: number },
    tip: { x: number; y: number },
    handR: { x: number; y: number },
    bladeColor: string,
    drawRim: boolean,
    worldTime: number,
    facing: 1 | -1 = 1
  ): void {
    const dx = tip.x - base.x;
    const dy = tip.y - base.y;
    const len = Math.hypot(dx, dy);
    if (len < 12) return;
    const angle = Math.atan2(dy, dx);
    const s = len / 92; // Normalize canonical 92px Vira-Blade geometry to actual rig span
    const jit = (idx: number) => Math.sin(worldTime * 22 + idx * 2.17) * 0.85 * s;

    ctx.save();
    ctx.translate(base.x, base.y);
    ctx.rotate(angle);

    // Build exact reference Vira-Blade polygon:
    // Rear swept-back jagged wing barbs flaring past the elbow -> serrated flame edges -> needle V-tip
    const traceViraOuterPath = (expand: number) => {
      const e = expand * s;
      ctx.beginPath();
      // Start at hollow crescent wrist collar apex (just ahead of black wristband)
      ctx.moveTo(-4 * s, -6.5 * s);
      // Upper swept-back jagged wing barb (flaring rear-upward past elbow)
      ctx.lineTo(-14 * s + jit(1), -17 * s - e);
      ctx.lineTo(-22 * s, -22 * s - e);
      ctx.lineTo(-37 * s + jit(2), -34 * s - e * 1.2); // Upper wing needle barb tip
      ctx.lineTo(-27 * s, -20 * s - e * 0.6);
      ctx.lineTo(-31 * s + jit(3), -21 * s - e * 0.8); // Secondary wing jag
      ctx.lineTo(-16 * s, -12 * s - e * 0.4);
      // Upper serrated flame-jagged outer blade edge tapering to needle V-tip
      ctx.lineTo(-2 * s, -16.5 * s - e);
      ctx.lineTo(7 * s + jit(4), -19.5 * s - e);
      ctx.lineTo(14 * s, -15.5 * s - e * 0.7);
      ctx.lineTo(24 * s + jit(5), -17.2 * s - e);
      ctx.lineTo(31 * s, -13.2 * s - e * 0.7);
      ctx.lineTo(42 * s + jit(6), -13.8 * s - e * 0.8);
      ctx.lineTo(50 * s, -10.2 * s - e * 0.5);
      ctx.lineTo(66 * s, -6.8 * s - e * 0.4);
      // Needle-sharp V-tip
      ctx.lineTo((94 + expand * 2.4) * s, 0);
      // Lower serrated flame-jagged outer blade edge (symmetrical)
      ctx.lineTo(66 * s, 6.8 * s + e * 0.4);
      ctx.lineTo(50 * s, 10.2 * s + e * 0.5);
      ctx.lineTo(42 * s - jit(6), 13.8 * s + e * 0.8);
      ctx.lineTo(31 * s, 13.2 * s + e * 0.7);
      ctx.lineTo(24 * s - jit(5), 17.2 * s + e);
      ctx.lineTo(14 * s, 15.5 * s + e * 0.7);
      ctx.lineTo(7 * s - jit(4), 19.5 * s + e);
      ctx.lineTo(-2 * s, 16.5 * s + e);
      // Lower swept-back jagged wing barb (flaring rear-downward past elbow)
      ctx.lineTo(-16 * s, 12 * s + e * 0.4);
      ctx.lineTo(-31 * s - jit(3), 21 * s + e * 0.8);
      ctx.lineTo(-27 * s, 20 * s + e * 0.6);
      ctx.lineTo(-37 * s - jit(2), 34 * s + e * 1.2); // Lower wing needle barb tip
      ctx.lineTo(-22 * s, 22 * s + e);
      ctx.lineTo(-14 * s - jit(1), 17 * s + e);
      ctx.lineTo(-4 * s, 6.5 * s);
      // Hollow semicircular wrist notch wrapping around the black wristband & red fist
      ctx.quadraticCurveTo(4 * s, 0, -4 * s, -6.5 * s);
      ctx.closePath();
    };

    if (drawRim) {
      // 1. Vibrant crimson-red jagged flame-serrated outer outline (#FF0022)
      traceViraOuterPath(2.4);
      ctx.fillStyle = '#FF0022';
      ctx.fill();
    }

    // 2. Pitch-black Vira-Blade core (#050505)
    traceViraOuterPath(0);
    ctx.fillStyle = drawRim ? '#050505' : bladeColor;
    ctx.fill();

    if (drawRim) {
      // Crisp crimson rim stroke along the serrated contour for razor sharpness at any zoom
      ctx.strokeStyle = '#FF0022';
      ctx.lineWidth = 1.6 * s;
      ctx.lineJoin = 'miter';
      ctx.stroke();

      // 3. Re-stamp matte black wristband & TDL's red fist inside the hollow crescent wrist notch (exact Image 1 match)
      ctx.fillStyle = '#070709';
      ctx.beginPath();
      ctx.arc(0, 0, 6.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FF0022';
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath();
      ctx.arc(0, 0, 6.5 * s, -Math.PI * 0.58, Math.PI * 0.58);
      ctx.stroke();

      // Red fist tucked cleanly into the crescent notch
      const localHandDist = Math.min(13 * s, Math.max(6 * s, Math.hypot(handR.x - base.x, handR.y - base.y)));
      ctx.fillStyle = '#FF001A';
      ctx.beginPath();
      ctx.ellipse(localHandDist * 0.62, 0, 6.2 * s, 4.6 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // 4. Exact reference THREE sharp red parallel energy prongs/stripes running down the center of the black core
      const prongStartX = localHandDist * 0.96;
      const prongSpecs: Array<{ y: number; len: number; w: number }> = [
        { y: -4.2 * s, len: 31 * s, w: 1.9 * s },
        { y: 0, len: 36 * s, w: 2.3 * s },
        { y: 4.2 * s, len: 31 * s, w: 1.9 * s },
      ];
      for (let i = 0; i < prongSpecs.length; i++) {
        const pr = prongSpecs[i];
        ctx.fillStyle = '#FF0022';
        ctx.beginPath();
        ctx.moveTo(prongStartX, pr.y - pr.w * 0.55);
        ctx.lineTo(prongStartX + pr.len, pr.y);
        ctx.lineTo(prongStartX, pr.y + pr.w * 0.55);
        ctx.closePath();
        ctx.fill();

        // Crisp hot-pink/white inner glint along prong spine
        ctx.fillStyle = '#FFE4E6';
        ctx.beginPath();
        ctx.moveTo(prongStartX + 1.5 * s, pr.y - pr.w * 0.22);
        ctx.lineTo(prongStartX + pr.len * 0.78, pr.y);
        ctx.lineTo(prongStartX + 1.5 * s, pr.y + pr.w * 0.22);
        ctx.closePath();
        ctx.fill();
      }

      // 5. Detached crimson flame-glitch flecks drifting off the rear wing edges (exact Image 2 detail)
      const emberCoords = [
        { x: -17, y: -23, r: 2.1 },
        { x: -24, y: 25, r: 1.9 },
        { x: -11, y: -15, r: 1.5 },
        { x: -13, y: 16, r: 1.6 },
      ];
      ctx.fillStyle = '#FF0022';
      for (let i = 0; i < emberCoords.length; i++) {
        const em = emberCoords[i];
        const drift = Math.sin(worldTime * 14 + i * 1.9) * 2.4 * s;
        ctx.beginPath();
        ctx.ellipse(
          em.x * s + drift,
          em.y * s - drift * 0.4,
          em.r * s * 1.3,
          em.r * s * 0.85,
          i % 2 === 0 ? -0.6 : 0.6,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    ctx.restore();
  }

  public renderPreview(
    ctx: CanvasRenderingContext2D,
    fighterId: FighterId,
    pose: SkeletonPose,
    scarf: ScarfNode[],
    width: number,
    height: number,
    worldTime: number,
    selected: boolean
  ): void {
    const profile = getFighterProfile(fighterId);
    ctx.clearRect(0, 0, width, height);

    // Brighter misty twilight card wash so un-outlined dark stickmen & crimson TDL pop cleanly
    const cx = width * 0.5;
    const floorY = height * 0.8;
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, selected ? '#2B3A54' : '#222F45');
    bgGrad.addColorStop(0.68, selected ? '#415574' : '#31425E');
    bgGrad.addColorStop(1, '#1A2334');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    const floorGlow = ctx.createRadialGradient(cx, floorY, 6, cx, floorY, width * 0.5);
    floorGlow.addColorStop(0, selected ? `${profile.theme.glow}4A` : `${profile.theme.primary}26`);
    floorGlow.addColorStop(1, 'rgba(26, 35, 52, 0)');
    ctx.fillStyle = floorGlow;
    ctx.fillRect(0, 0, width, height);

    // Crisp twilight horizon timber line
    ctx.strokeStyle = selected ? `${profile.theme.glow}99` : 'rgba(203, 213, 225, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(width * 0.12, floorY);
    ctx.lineTo(width * 0.88, floorY);
    ctx.stroke();

    // Grounded contact shadow
    ctx.fillStyle = 'rgba(8, 12, 22, 0.52)';
    ctx.beginPath();
    ctx.ellipse(cx - 4, floorY + 2, 25, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw scaled Alan Becker fighter anchored cleanly inside preview frame with full weapon clearance
    const scale = Math.min(width / 218, height / 165) * 0.96;
    ctx.save();
    ctx.translate(cx - 8, floorY);
    ctx.scale(scale, scale);

    if (fighterId === 'scp097') {
      const previewPose = evaluateScp097TargetPose('idle', worldTime, 0);
      drawScp097AnimPose(ctx, 8, 0, 1, previewPose, 1.04, 0);
      ctx.restore();
      return;
    }
        if (fighterId === 'horse') {
      // Live animated Feral Quadruped Horse preview on Character Select card 9 of 9!
      const previewHorse = {
        id: 'player',
        slot: 'player',
        isDummy: false,
        fighterId: 'horse',
        x: 6,
        y: 0,
        vx: 0,
        vy: 0,
        facing: 1,
        grounded: true,
        action: 'idle',
        actionTime: 0,
        actionDuration: 0,
        gaitPhase: worldTime * 4,
        squashX: 1,
        squashY: 1,
        awakeningTimer: 0,
        horsePhase: 'none',
        horseTimer: 0,
        horseRearTowardsOpp: false,
        horseSomersaultAngle: 0,
        horseBottleVisible: false,
        horseDevolutionTimer: 0,
        rodeoMountedBy: null,
        kamikazeChargeActive: false,
        gaggingStunTimer: 0,
        hitstunTimer: 0,
        guardBrokenTimer: 0,
      } as unknown as FighterState;
      const qPose = computeQuadrupedPose(previewHorse, worldTime);
      ctx.scale(0.76, 0.76);
      this.drawQuadrupedHorse(ctx, previewHorse, qPose, worldTime, false, '#09090D', '#F59E0B');
      ctx.restore();
      return;
    }

    if (fighterId === 'crimson') {
      this.drawScarf(ctx, scarf, profile.theme.scarfMain, profile.theme.scarfHighlight);
    } else if (fighterId === 'void') {
      this.drawVoidTatteredCloak(ctx, scarf, false, worldTime);
    } else if (fighterId === 'admin') {
      this.drawAdminBinaryScarf(ctx, scarf, false, worldTime);
    } else if (fighterId === 'american') {
      this.drawAmericanTricolorScarf(ctx, scarf, false, worldTime);
    } else if (fighterId === 'strength') {
      this.drawScarf(ctx, scarf, '#F8FAFC', '#CBD5E1', false, worldTime);
    }

    const previewBodyColor =
      fighterId === 'tdl'
        ? '#FF001A'
        : fighterId === 'azure'
          ? '#1D4ED8'
          : fighterId === 'void'
            ? '#0C0A14'
            : fighterId === 'admin'
              ? '#070A09'
              : fighterId === 'american'
                ? '#0A0D14'
                : fighterId === 'strength' || fighterId === 'realman'
                  ? '#08080A'
                  : '#111318';

    this.drawStickmanSkeleton(
      ctx,
      pose,
      previewBodyColor,
      '#CBD5E1',
      '#F8FAFC',
      fighterId,
      true,
      selected ? 0.92 : 0.55,
      worldTime,
      false,
      selected ? '> exec ready()' : '> ready_',
      1,
      selected && worldTime % 3.2 < 0.45 ? 0.45 - (worldTime % 3.2) : 0,
      fighterId === 'admin' ? 2 : 0
    );

    if ((fighterId === 'tdl' || fighterId === 'admin') && selected) {
      // Subtle floating digital glitch sparks around TDL (crimson) or Admin (emerald) on Character Select spotlight
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = fighterId === 'admin' ? '#00FF66' : '#FF0022';
      for (let i = 0; i < 4; i++) {
        const ang = worldTime * 3.4 + i * 1.57;
        const gx = Math.cos(ang) * 34;
        const gy = -46 + Math.sin(ang * 1.3) * 26;
        ctx.globalAlpha = 0.72;
        ctx.fillRect(gx - 2.5, gy - 1.5, 5, 3);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawFloorDustPuff(ctx: CanvasRenderingContext2D, fd: FloorDustPuffVfx): void {
    const t = fd.life / fd.maxLife;
    if (t <= 0.01) return;
    // Soft translucent mist puff (NEVER a dark solid oval stain under the enemy's feet!)
    const alpha = Math.min(0.28, Math.sin(t * Math.PI) * 0.34);
    const r = Math.min(28, fd.radius * 0.85);

    ctx.save();
    ctx.translate(fd.x, fd.y - r * 0.25);
    ctx.scale(Math.min(1.5, fd.stretchX * 0.75), 0.55);
    const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, r);
    grad.addColorStop(0, `rgba(226, 232, 240, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(148, 163, 184, ${(alpha * 0.45).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawInkSmokeWisp(ctx: CanvasRenderingContext2D, sw: InkSmokeWispVfx): void {
    const t = sw.life / sw.maxLife;
    if (t <= 0.01) return;
    const alpha = Math.min(0.54, Math.sin(t * Math.PI) * 0.68);
    const r = sw.radius;
    const speed = Math.hypot(sw.vx, sw.vy);
    const velAngle = speed > 8 ? Math.atan2(sw.vy, sw.vx) : sw.rotation;

    ctx.save();
    ctx.translate(sw.x, sw.y);
    ctx.rotate(velAngle);

    // Soft multi-lobe curved cauliflower smoke puff (zero spiky polygons, zero hard outline!)
    const lobes = [
      { ox: 0, oy: 0, rx: r * 1.22, ry: r * 0.68, a: 0.72 },
      { ox: -r * 0.55, oy: -r * 0.16, rx: r * 0.85, ry: r * 0.52, a: 0.52 },
      { ox: -r * 1.05, oy: r * 0.12, rx: r * 0.62, ry: r * 0.36, a: 0.36 },
    ];
    for (const lb of lobes) {
      const grad = ctx.createRadialGradient(lb.ox, lb.oy, lb.ry * 0.1, lb.ox, lb.oy, lb.rx);
      grad.addColorStop(0, 'rgba(10, 9, 16, 0.82)');
      grad.addColorStop(0.58, 'rgba(15, 13, 22, 0.42)');
      grad.addColorStop(1, 'rgba(15, 13, 22, 0)');
      ctx.globalAlpha = alpha * lb.a;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(lb.ox, lb.oy, lb.rx, lb.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft warm/colored light-catch curl on the leading edge of the smoke puff
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.28;
    ctx.strokeStyle = sw.rimColor;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, -0.85, 0.85);
    ctx.stroke();
    ctx.restore();
  }

  private drawImpactCore(ctx: CanvasRenderingContext2D, ic: ImpactCoreVfx): void {
    const t = ic.life / ic.maxLife;
    if (t <= 0.01) return;
    const alpha = Math.min(1, t * 1.9);
    const expand = 0.75 + (1 - t) * 0.45;
    const s = ic.scale * expand;

    ctx.save();
    ctx.translate(ic.x, ic.y);
    ctx.rotate(ic.angle);

    // 1. Compact dark ink contrast backing so the white-hot core pops cleanly on any stage
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha * 0.65;
    ctx.fillStyle = '#09070d';
    const traceSakugaStar = (lenMain: number, lenCross: number, waist: number) => {
      ctx.beginPath();
      ctx.moveTo(lenMain, 0);
      ctx.lineTo(waist, -waist);
      ctx.lineTo(0, -lenCross);
      ctx.lineTo(-waist, -waist);
      ctx.lineTo(-lenMain * 0.78, 0);
      ctx.lineTo(-waist, waist);
      ctx.lineTo(0, lenCross);
      ctx.lineTo(waist, waist);
      ctx.closePath();
      ctx.fill();
    };
    traceSakugaStar(36 * s, 21 * s, 5.2 * s);

    // 2. Saturated outer energy star
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = ic.color;
    traceSakugaStar(32 * s, 18 * s, 4.1 * s);

    // 3. Diagonal secondary micro-spikes on heavy/finisher hits
    if (ic.heavy) {
      ctx.save();
      ctx.rotate(0.68 + (ic.seed % 0.4));
      ctx.globalAlpha = alpha * 0.75;
      traceSakugaStar(24 * s, 11 * s, 2.4 * s);
      ctx.restore();
    }

    // 4. Needle-sharp white-hot core (small, never hides fighter body)
    ctx.globalAlpha = alpha;
    ctx.fillStyle = ic.coreColor;
    traceSakugaStar(20 * s, 10 * s, 2.5 * s);
    ctx.restore();
  }

  private drawOrganicShockwave(ctx: CanvasRenderingContext2D, w: ShockwaveVfx): void {
    const t = w.life / w.maxLife;
    if (t <= 0.01) return;
    const ry = w.radius * w.ovalY;
    const segs = 28;
    const seed = (w.x * 0.013 + w.y * 0.017) % 10;

    const tracePerturbedRing = (rMult: number, jagAmp: number) => {
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = u * Math.PI * 2;
        const noise =
          1 +
          jagAmp * Math.sin(a * 5 + seed) +
          jagAmp * 0.55 * Math.cos(a * 9 - seed * 1.7);
        const px = w.x + Math.cos(a) * w.radius * rMult * noise;
        const py = w.y + Math.sin(a) * ry * rMult * noise;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };

    // Layer 1: Wide outer atmospheric halo
    ctx.globalAlpha = t * 0.24;
    ctx.strokeStyle = w.color;
    ctx.lineWidth = w.lineWidth * t * 2.2 + 2.0;
    tracePerturbedRing(1.03, 0.045);
    ctx.stroke();

    // Layer 2: Organic ragged pressure ring
    ctx.globalAlpha = t * 0.86;
    ctx.strokeStyle = w.color;
    ctx.lineWidth = w.lineWidth * t + 1.1;
    tracePerturbedRing(1.0, 0.055);
    ctx.stroke();

    // Layer 3: Asymmetric white-hot leading crescent segments (not a uniform compass circle)
    ctx.globalAlpha = t * 0.78;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(0.9, w.lineWidth * 0.36 * t);
    for (let arcIdx = 0; arcIdx < 3; arcIdx++) {
      const aStart = seed + arcIdx * 2.1;
      const aEnd = aStart + 1.15;
      ctx.beginPath();
      for (let k = 0; k <= 8; k++) {
        const a = aStart + (aEnd - aStart) * (k / 8);
        const n = 1 + 0.04 * Math.sin(a * 5 + seed);
        const px = w.x + Math.cos(a) * w.radius * 0.94 * n;
        const py = w.y + Math.sin(a) * ry * 0.94 * n;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Layer 4: Outer refraction echo with broken wind ticks on heavy impacts
    if (w.distortion) {
      ctx.globalAlpha = t * 0.42;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(0.9, w.lineWidth * 0.38 * t);
      tracePerturbedRing(1.15, 0.065);
      ctx.stroke();
    }
  }

  private drawKineticCone(ctx: CanvasRenderingContext2D, kc: KineticConeVfx): void {
    const t = kc.life / kc.maxLife;
    if (t <= 0.01) return;
    const alpha = Math.min(1, t * 1.65);
    const len = kc.length * (0.72 + (1 - t) * 0.46);
    const halfW = kc.width * 0.5 * (0.48 + 0.52 * t);

    ctx.save();
    ctx.translate(kc.x, kc.y);
    ctx.rotate(kc.angle);

    // 1. Dark torn wind-shear wake underlay (eliminates flat geometric triangle look)
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha * 0.34;
    ctx.fillStyle = '#09070e';
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.quadraticCurveTo(len * 0.45, -halfW * 1.05, len * 0.92, -halfW * 0.72);
    ctx.quadraticCurveTo(len * 0.62, 0, len * 0.92, halfW * 0.72);
    ctx.quadraticCurveTo(len * 0.45, halfW * 1.05, -6, 0);
    ctx.closePath();
    ctx.fill();

    // 2. 3 Staggered Mach compression air-shear crescents
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const bands = [
      { pos: 0.95, span: 1.05, width: 3.6, a: 0.9, col: kc.color },
      { pos: 0.62, span: 0.82, width: 2.6, a: 0.68, col: kc.coreColor },
      { pos: 0.34, span: 0.56, width: 1.8, a: 0.45, col: kc.color },
    ];
    for (const b of bands) {
      ctx.globalAlpha = alpha * b.a;
      ctx.strokeStyle = b.col;
      ctx.lineWidth = Math.max(1.1, b.width * t);
      ctx.beginPath();
      ctx.moveTo(len * (b.pos - 0.34), -halfW * b.span);
      ctx.quadraticCurveTo(len * (b.pos + 0.08), 0, len * (b.pos - 0.34), halfW * b.span);
      ctx.stroke();
    }

    // 3. Needle-tapered white-hot kinetic spear core
    ctx.globalAlpha = alpha;
    ctx.fillStyle = kc.coreColor;
    ctx.beginPath();
    ctx.moveTo(len * 1.02, 0);
    ctx.lineTo(len * 0.25, -Math.max(1.5, halfW * 0.22));
    ctx.lineTo(0, 0);
    ctx.lineTo(len * 0.25, Math.max(1.5, halfW * 0.22));
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawSlashVfx(ctx: CanvasRenderingContext2D, arc: SlashArcVfx): void {
    const t = arc.life / arc.maxLife;
    if (t <= 0.01) return;
    const alpha = Math.min(1, t * 1.55);

    if (arc.kind === 'line') {
      // Razor-tapered calligraphic cut ribbon with dark ink underlay, white-hot core & diamond ember shards
      const w = arc.thickness * (0.28 + t * 0.88);
      const midX = (arc.x + arc.x2) * 0.5;
      const midY = (arc.y + arc.y2) * 0.5;
      const dx = arc.x2 - arc.x;
      const dy = arc.y2 - arc.y;
      const len = Math.hypot(dx, dy) || 1;
      const ang = Math.atan2(dy, dx);
      const nx = -dy / len;
      const ny = dx / len;
      const bow = Math.min(20, len * 0.052);

      ctx.save();
      // 0. Dark ink contrast wake behind blade line
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.48;
      ctx.fillStyle = '#09070e';
      ctx.beginPath();
      ctx.moveTo(arc.x, arc.y);
      ctx.quadraticCurveTo(midX + nx * (w * 1.4 + bow), midY + ny * (w * 1.4 + bow), arc.x2, arc.y2);
      ctx.quadraticCurveTo(midX - nx * (w * 1.15 - bow), midY - ny * (w * 1.15 - bow), arc.x, arc.y);
      ctx.closePath();
      ctx.fill();

      // 1. Wide additive outer color wake
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.36;
      ctx.fillStyle = arc.color;
      ctx.beginPath();
      ctx.moveTo(arc.x, arc.y);
      ctx.quadraticCurveTo(midX + nx * (w * 1.62 + bow), midY + ny * (w * 1.62 + bow), arc.x2, arc.y2);
      ctx.quadraticCurveTo(midX - nx * (w * 1.28 - bow), midY - ny * (w * 1.28 - bow), arc.x, arc.y);
      ctx.closePath();
      ctx.fill();

      // 2. Rich saturated blade ribbon
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = arc.color;
      ctx.beginPath();
      ctx.moveTo(arc.x, arc.y);
      ctx.quadraticCurveTo(midX + nx * (w + bow), midY + ny * (w + bow), arc.x2, arc.y2);
      ctx.quadraticCurveTo(midX - nx * (w * 0.72 - bow), midY - ny * (w * 0.72 - bow), arc.x, arc.y);
      ctx.closePath();
      ctx.fill();

      // 3. Needle-sharp white-hot core shifted toward cutting edge
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.fillStyle = arc.coreColor;
      ctx.beginPath();
      ctx.moveTo(arc.x, arc.y);
      ctx.quadraticCurveTo(midX + nx * (w * 0.44 + bow), midY + ny * (w * 0.44 + bow), arc.x2, arc.y2);
      ctx.quadraticCurveTo(midX - nx * (w * 0.14 - bow), midY - ny * (w * 0.14 - bow), arc.x, arc.y);
      ctx.closePath();
      ctx.fill();

      // 4. Oriented diamond ember shards along wake (zero flat rectangles)
      ctx.fillStyle = arc.coreColor;
      for (let i = 0; i < 5; i++) {
        const u = 0.16 + i * 0.17;
        const spread = (i % 2 === 0 ? 1 : -1) * w * (0.52 + (1 - t) * 1.18);
        const ex = arc.x + dx * u + nx * (spread + bow * 0.5);
        const ey = arc.y + dy * u + ny * (spread + bow * 0.5);
        const sl = (4.5 + (i % 3) * 2.2) * t + 1.2;
        const sw = (1.3 + (i % 2) * 0.6) * t + 0.5;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(ang);
        ctx.globalAlpha = alpha * (0.55 + (i % 2) * 0.3);
        ctx.beginPath();
        ctx.moveTo(sl, 0);
        ctx.lineTo(0, -sw);
        ctx.lineTo(-sl, 0);
        ctx.lineTo(0, sw);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    // Goi 1: Calligraphic Sumi-e + Sakuga 18-Segment Ragged Tapered Motion Ribbon
    ctx.save();
    ctx.translate(arc.x, arc.y);
    ctx.scale(arc.facing, 1);
    ctx.rotate(arc.tilt);

    const a0 = arc.startAngle;
    const a1 = arc.endAngle;
    const segs = 18;
    const baseThickness = arc.thickness * (0.46 + 0.64 * t);
    const seed = (arc.radius * 0.17 + arc.tilt * 13.7) % 10;

    const fillTaperedArcRibbon = (
      outerMult: number,
      innerMult: number,
      radialBias: number,
      fillStyle: string,
      layerAlpha: number,
      raggedInner: number
    ) => {
      ctx.globalAlpha = layerAlpha;
      ctx.fillStyle = fillStyle;
      ctx.beginPath();

      // Forward sweep along outer razor cutting edge
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const ang = a0 + (a1 - a0) * u;
        const taper = Math.pow(Math.sin(u * Math.PI), 0.68) * (0.48 + 0.52 * u);
        const r = arc.radius + radialBias * taper + baseThickness * outerMult * taper;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }

      // Return sweep along ragged calligraphic trailing edge (organic ink-brush tears, never compass-smooth)
      for (let i = segs; i >= 0; i--) {
        const u = i / segs;
        const ang = a0 + (a1 - a0) * u;
        const taper = Math.pow(Math.sin(u * Math.PI), 0.68) * (0.48 + 0.52 * u);
        const brushTear =
          raggedInner > 0
            ? 1 + raggedInner * (Math.sin(i * 2.3 + seed) * 0.58 + Math.cos(i * 4.7 - seed) * 0.42)
            : 1;
        const r = Math.max(
          12,
          arc.radius + radialBias * taper - baseThickness * innerMult * taper * brushTear
        );
        ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      ctx.closePath();
      ctx.fill();
    };

    // 0. Dark ink contrast wake underlay (makes bright slashes pop with crisp depth on any stage)
    ctx.globalCompositeOperation = 'source-over';
    fillTaperedArcRibbon(0.92, 0.92, -3, '#09070e', alpha * 0.46, 0.36);

    // 1. Wide luminous outer energy wake
    ctx.globalCompositeOperation = 'lighter';
    fillTaperedArcRibbon(1.22, 0.74, 2, arc.color, alpha * 0.34, 0.24);

    // 2. Rich saturated calligraphic main blade ribbon with torn ink trailing edge
    ctx.globalCompositeOperation = 'source-over';
    fillTaperedArcRibbon(0.76, 0.48, 3, arc.color, alpha * 0.9, 0.28);

    // 3. White-hot leading razor core shifted toward outer cutting edge
    ctx.globalCompositeOperation = 'lighter';
    fillTaperedArcRibbon(0.4, 0.03, 6.5, arc.coreColor, alpha * 0.98, 0.08);

    // 4. Staggered outer wind-shear pressure filaments racing ahead of the blade
    ctx.lineCap = 'round';
    for (let f = 0; f < 2; f++) {
      const fStart = a0 + (a1 - a0) * (0.28 + f * 0.14);
      const fEnd = a0 + (a1 - a0) * (0.86 + f * 0.11);
      const fR = arc.radius + baseThickness * (0.72 + f * 0.36) + (1 - t) * 14;
      ctx.globalAlpha = alpha * (0.58 - f * 0.22);
      ctx.strokeStyle = f === 0 ? arc.coreColor : arc.color;
      ctx.lineWidth = Math.max(0.8, (2.0 - f * 0.65) * t);
      ctx.beginPath();
      for (let k = 0; k <= 8; k++) {
        const ang = fStart + (fEnd - fStart) * (k / 8);
        const px = Math.cos(ang) * fR;
        const py = Math.sin(ang) * fR;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // 5. Oriented diamond ember shards peeling off the trailing wake
    const emberCount = 6;
    for (let i = 0; i < emberCount; i++) {
      const u = 0.12 + i * 0.15;
      const ang = a0 + (a1 - a0) * u;
      const driftR =
        arc.radius + ((i % 2 === 0 ? 1 : -1) * baseThickness * (0.45 + (1 - t) * 1.05));
      const ex = Math.cos(ang) * driftR;
      const ey = Math.sin(ang) * driftR;
      const sl = (3.4 + (i % 3) * 1.8) * t + 0.8;
      const sw = (1.1 + (i % 2) * 0.5) * t + 0.4;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang + Math.PI * 0.5);
      ctx.globalAlpha = alpha * (0.58 + (i % 2) * 0.3);
      ctx.fillStyle = i % 2 === 0 ? arc.coreColor : arc.color;
      ctx.beginPath();
      ctx.moveTo(sl, 0);
      ctx.lineTo(0, -sw);
      ctx.lineTo(-sl, 0);
      ctx.lineTo(0, sw);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  // ============================================================================
  // THE AMERICAN (LIBERTY BRAWLER -> DEMOCRACY OVERDRIVE) VFX & 15s CUTSCENE
  // Strictly zero shadowBlur / zero ctx.filter — layered Canvas 2D + additive glow
  // ============================================================================

  private traceStarPath(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    outerR: number,
    innerR: number,
    points = 5
  ): void {
    ctx.beginPath();
    const step = Math.PI / points;
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = i * step - Math.PI * 0.5;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  private drawAmericanTricolorScarf(
    ctx: CanvasRenderingContext2D,
    scarf: ScarfNode[],
    awakened: boolean,
    worldTime: number,
    impactColor?: string
  ): void {
    if (scarf.length < 3) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawBand = (offsetY: number, width: number, color: string, alpha = 1) => {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(scarf[0].x, scarf[0].y + offsetY);
      for (let i = 1; i < scarf.length - 1; i++) {
        const mx = (scarf[i].x + scarf[i + 1].x) * 0.5;
        const my = (scarf[i].y + scarf[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(scarf[i].x, scarf[i].y + offsetY, mx, my + offsetY);
      }
      const last = scarf[scarf.length - 1];
      ctx.lineTo(last.x, last.y + offsetY);
      ctx.stroke();
    };

    if (impactColor) {
      drawBand(0, 10.5, impactColor, 1);
      ctx.restore();
      return;
    }

    if (awakened) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.28 + Math.sin(worldTime * 11) * 0.08;
      drawBand(0, 16, '#F59E0B', pulse);
      ctx.restore();
    }

    // Subtle dark cloth backing outline so white stripe pops crisply against bright skies
    drawBand(0, 11.4, '#090D16', 0.85);
    // Top Crimson Stripe
    drawBand(-2.9, 3.6, '#DC2626', 0.98);
    // Center Crisp White Stripe
    drawBand(0, 3.5, '#F8FAFC', 0.98);
    // Bottom Royal Blue Stripe
    drawBand(2.9, 3.6, '#1D4ED8', 0.98);

    // Crisp White Freedom Stars near flowing tail end of scarf
    ctx.fillStyle = '#FFFFFF';
    const starIdxA = Math.min(scarf.length - 2, 5);
    const starIdxB = Math.min(scarf.length - 1, 8);
    this.traceStarPath(ctx, scarf[starIdxA].x, scarf[starIdxA].y + 2.4, 2.8, 1.2, 5);
    ctx.fill();
    this.traceStarPath(ctx, scarf[starIdxB].x, scarf[starIdxB].y, 3.2, 1.4, 5);
    ctx.fill();

    ctx.restore();
  }

  private drawAmericanSuplexCrater(
    ctx: CanvasRenderingContext2D,
    cr: AmericanSuplexCraterVfx,
    worldTime: number
  ): void {
    const t = Math.max(0, Math.min(1, cr.life / cr.maxLife));
    const age = cr.maxLife - cr.life;
    const fade = Math.min(1, t * 2.4);

    ctx.save();
    ctx.translate(cr.x, cr.y);

    // 1. Deep fractured impact basin ellipse on dojo floor
    ctx.globalAlpha = fade * 0.78;
    ctx.fillStyle = '#090B10';
    ctx.beginPath();
    ctx.ellipse(0, 3, 94, 17, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner glowing liberty ember seam early in the 3.5s crater lifetime
    if (age < 1.8) {
      const heatAlpha = (1 - age / 1.8) * 0.65;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = heatAlpha;
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.ellipse(0, 2, 68, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.ellipse(0, 2, 34, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Jagged radial stone cracks radiating outward
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.globalAlpha = fade * 0.92;
    for (let i = 0; i < 8; i++) {
      const ang = ((i / 8) * Math.PI * 2) + (cr.seed % 0.7);
      const reach = 64 + ((i * 19 + Math.floor(cr.seed * 17)) % 56);
      const midR = reach * 0.52;
      const jitter = (i % 2 === 0 ? 1 : -1) * 9;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 18, Math.sin(ang) * 4);
      ctx.lineTo(Math.cos(ang) * midR + jitter, Math.sin(ang) * (midR * 0.22) + 2);
      ctx.lineTo(Math.cos(ang) * reach, Math.sin(ang) * (reach * 0.24) + 3);
      ctx.stroke();
    }

    // 3. Upheaved angular stone slabs around crater rim
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.4;
    for (let s = 0; s < 6; s++) {
      const side = s % 2 === 0 ? -1 : 1;
      const sx = side * (36 + s * 11);
      const sy = -2 - (s % 3) * 3;
      const tilt = side * (0.28 + (s % 3) * 0.14);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(tilt);
      ctx.beginPath();
      ctx.moveTo(-12, 4);
      ctx.lineTo(-7, -7);
      ctx.lineTo(9, -5);
      ctx.lineTo(13, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 4. Lingering rising dust & golden star wisps over 3.5s duration
    for (let w = 0; w < 5; w++) {
      const drift = (age * 28 + w * 19) % 72;
      const wx = Math.sin(worldTime * 2.2 + w * 1.9 + cr.seed) * (32 + w * 12);
      const wy = -6 - drift;
      const wAlpha = fade * (1 - drift / 72) * 0.36;
      ctx.globalAlpha = wAlpha;
      ctx.fillStyle = w % 2 === 0 ? '#CBD5E1' : '#FCA5A5';
      ctx.beginPath();
      ctx.arc(wx, wy, 9 + (drift / 72) * 12, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawAmericanCasing(ctx: CanvasRenderingContext2D, cs: AmericanCasingVfx): void {
    const t = Math.max(0, Math.min(1, cs.life / cs.maxLife));
    const alpha = Math.min(1, t * 2.8);
    ctx.save();
    ctx.translate(cs.x, cs.y);
    ctx.rotate(cs.angle);
    ctx.globalAlpha = alpha;
    // Golden brass rifle shell casing with bright metallic glint
    ctx.fillStyle = '#CA8A04';
    ctx.fillRect(-4.5, -1.7, 9, 3.4);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(-3.6, -1.2, 6.4, 1.3);
    ctx.fillStyle = '#78350F';
    ctx.fillRect(3.2, -1.7, 1.4, 3.4);
    ctx.restore();
  }

  private drawAmericanShield(
    ctx: CanvasRenderingContext2D,
    sh: AmericanShieldVfx,
    worldTime: number
  ): void {
    ctx.save();

    // 1. Multi-layer Red-White-Blue Ribbon Flight Trail
    if (sh.trail.length >= 2) {
      const drawRibbon = (offsetY: number, width: number, color: string, baseAlpha: number) => {
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < sh.trail.length; i++) {
          const u = i / sh.trail.length;
          ctx.globalAlpha = baseAlpha * u * u;
          ctx.lineWidth = Math.max(1.2, width * u);
          ctx.beginPath();
          ctx.moveTo(sh.trail[i - 1].x, sh.trail[i - 1].y + offsetY);
          ctx.lineTo(sh.trail[i].x, sh.trail[i].y + offsetY);
          ctx.stroke();
        }
      };
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawRibbon(-5.5, 6.2, '#EF4444', 0.65);
      drawRibbon(0, 5.8, '#F8FAFC', 0.78);
      drawRibbon(5.5, 6.2, '#3B82F6', 0.65);
      ctx.restore();
    }

    // 2. Deflection Energy Halo if it bounced an enemy projectile
    if (sh.deflectedCount > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.85)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(sh.x, sh.y, 26 + Math.sin(worldTime * 36) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Spinning Star-Spangled Round Shield (foreshortened aerodynamic disc)
    ctx.translate(sh.x, sh.y);
    ctx.scale(1.0, 0.56);
    ctx.rotate(sh.spinAngle);

    // Metallic rim glow
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.fill();

    // Outer Crimson Ring
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(0, 0, 21.5, 0, Math.PI * 2);
    ctx.fill();

    // Pure White Ring
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(0, 0, 16.2, 0, Math.PI * 2);
    ctx.fill();

    // Inner Crimson Ring
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(0, 0, 11.4, 0, Math.PI * 2);
    ctx.fill();

    // Royal Blue Core
    ctx.fillStyle = '#1D4ED8';
    ctx.beginPath();
    ctx.arc(0, 0, 7.4, 0, Math.PI * 2);
    ctx.fill();

    // Center Crisp White 5-Point Star
    ctx.fillStyle = '#FFFFFF';
    this.traceStarPath(ctx, 0, 0, 6.4, 2.8, 5);
    ctx.fill();

    // Specular spin gleam across shield edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, 0, 20.5, -0.7, 0.65);
    ctx.stroke();

    ctx.restore();
  }

  private drawAmericanJet(
    ctx: CanvasRenderingContext2D,
    jt: AmericanJetVfx,
    worldTime: number
  ): void {
    if (jt.delay > 0) return;
    const t = Math.max(0, Math.min(1, jt.life / jt.maxLife));
    const alpha = Math.min(1, t * 3.0);

    ctx.save();
    ctx.translate(jt.x, jt.y);
    ctx.scale(jt.facing, 1);
    ctx.globalAlpha = alpha;

    // 1. Long Patriotic Red-White-Blue Supersonic Contrails streaming behind jet
    const contrailLen = 290;
    const drawContrail = (yOff: number, color: string, w: number) => {
      const grad = ctx.createLinearGradient(-28, yOff, -28 - contrailLen, yOff);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-28, yOff);
      ctx.lineTo(-28 - contrailLen, yOff + Math.sin(worldTime * 14 + jt.lane) * 5);
      ctx.stroke();
    };
    drawContrail(-10, 'rgba(239, 68, 68, 0.75)', 4.5);
    drawContrail(0, 'rgba(248, 250, 252, 0.85)', 5.2);
    drawContrail(10, 'rgba(59, 130, 246, 0.75)', 4.5);

    // 2. Blazing Supersonic Afterburner Flame Cone
    const burnPulse = 0.85 + Math.sin(worldTime * 60 + jt.lane * 2) * 0.2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(249, 115, 22, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-26, -5);
    ctx.lineTo(-26 - 38 * burnPulse, 0);
    ctx.lineTo(-26, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#93C5FD';
    ctx.beginPath();
    ctx.moveTo(-26, -2.8);
    ctx.lineTo(-26 - 21 * burnPulse, 0);
    ctx.lineTo(-26, 2.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Sleek F-22 / Eagle Swept-Wing Silhouette
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.6;
    // Main swept delta wings
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-18, -22);
    ctx.lineTo(-25, -20);
    ctx.lineTo(-16, -2);
    ctx.lineTo(-16, 2);
    ctx.lineTo(-25, 20);
    ctx.lineTo(-18, 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fuselage nose cone & spine
    ctx.fillStyle = '#64748B';
    ctx.beginPath();
    ctx.moveTo(38, 0);
    ctx.lineTo(14, -7.5);
    ctx.lineTo(-27, -6.5);
    ctx.lineTo(-27, 6.5);
    ctx.lineTo(14, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Golden-tinted stealth cockpit canopy
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.ellipse(15, 0, 9.5, 3.3, 0, 0, Math.PI * 2);
    ctx.fill();

    // USAF Wing Star Accent
    ctx.fillStyle = '#F8FAFC';
    this.traceStarPath(ctx, -10, -11, 3.6, 1.6, 5);
    ctx.fill();

    ctx.restore();
  }

  private drawAmericanBombPlume(
    ctx: CanvasRenderingContext2D,
    bp: AmericanBombPlumeVfx,
    worldTime: number
  ): void {
    if (bp.delay > 0) return;

    if (!bp.detonated) {
      // Falling iron aerial bomb with tail fins & bright targeting reticle on floor below
      ctx.save();
      ctx.translate(bp.x, bp.y);
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.5, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tail fins
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-8, -14, 16, 4.5);
      // Yellow nose stripe
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(-5, 5, 10, 2.5);
      ctx.restore();

      // Subtle crimson ground drop target ring
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(bp.x, ARENA.FLOOR_Y + 2, 26, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 4.0s Detonated Fiery Carpet-Bomb Mushroom Plume!
    const age = bp.maxLife - bp.life;
    const t = Math.max(0, Math.min(1, bp.life / bp.maxLife));
    const grow = Math.min(1, age / 0.34);
    const fade = Math.min(1, t * 2.1);
    const plumeH = 95 + grow * 145 + age * 14;
    const capR = 38 + grow * 42 + age * 6;

    ctx.save();
    ctx.translate(bp.x, ARENA.FLOOR_Y);

    // 1. Billowing Dark Smoke Column & Cap (lingers dramatically through the full 4.0s!)
    ctx.globalAlpha = fade * 0.62;
    ctx.fillStyle = '#1E1B18';
    ctx.beginPath();
    ctx.roundRect(-18 - grow * 10, -plumeH, 36 + grow * 20, plumeH, 16);
    ctx.fill();
    for (let c = 0; c < 4; c++) {
      const ang = (c / 4) * Math.PI * 2 + bp.seed + worldTime * 0.55;
      const cx = Math.cos(ang) * (capR * 0.44);
      const cy = -plumeH + Math.sin(ang) * (capR * 0.24);
      ctx.beginPath();
      ctx.arc(cx, cy, capR * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Incandescent Orange-Crimson Fireball Core (brightest 0..2.2s, glows like embers after)
    const fireAlpha = Math.max(0, 1 - age / 2.6) * fade;
    if (fireAlpha > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fireAlpha * 0.85;
      ctx.fillStyle = '#EA580C';
      ctx.beginPath();
      ctx.arc(0, -plumeH * 0.88, capR * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-14, -plumeH * 0.9, 28, plumeH * 0.9, 12);
      ctx.fill();

      // White-hot flash core in first 0.55s
      if (age < 0.55) {
        ctx.globalAlpha = (1 - age / 0.55) * 0.95;
        ctx.fillStyle = '#FEF9C3';
        ctx.beginPath();
        ctx.arc(0, -plumeH * 0.78, capR * 0.58, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Base Scorch Fire Ring on Floor
    ctx.globalAlpha = fade * 0.7;
    ctx.fillStyle = age < 1.2 ? '#F97316' : '#44403C';
    ctx.beginPath();
    ctx.ellipse(0, 2, 46 + grow * 36, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawAmericanNuke(
    ctx: CanvasRenderingContext2D,
    nk: AmericanNukeVfx,
    worldTime: number
  ): void {
    if (nk.delay > 0) return;

    if (!nk.detonated) {
      // High-speed whistling Ballistic Freedom Missile descending from sky!
      ctx.save();
      ctx.translate(nk.missileX, nk.missileY);

      // Blazing rocket exhaust plume upward
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const exhaustLen = 115 + Math.sin(worldTime * 55) * 22;
      const exGrad = ctx.createLinearGradient(0, -28, 0, -28 - exhaustLen);
      exGrad.addColorStop(0, '#FEF08A');
      exGrad.addColorStop(0.35, '#F97316');
      exGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = exGrad;
      ctx.beginPath();
      ctx.moveTo(-11, -28);
      ctx.lineTo(0, -28 - exhaustLen);
      ctx.lineTo(11, -28);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Heavy missile fuselage (white/steel + crimson warhead tip + fins)
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 34);
      ctx.lineTo(11, 12);
      ctx.lineTo(11, -28);
      ctx.lineTo(-11, -28);
      ctx.lineTo(-11, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crimson nuclear nose cone
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.moveTo(0, 34);
      ctx.lineTo(10.5, 13);
      ctx.lineTo(-10.5, 13);
      ctx.closePath();
      ctx.fill();

      // Royal blue star band & stabilizer fins
      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(-11, -6, 22, 11);
      ctx.fillStyle = '#FFFFFF';
      this.traceStarPath(ctx, 0, -0.5, 4.6, 2.0, 5);
      ctx.fill();

      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.moveTo(-11, -16);
      ctx.lineTo(-22, -30);
      ctx.lineTo(-11, -28);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(11, -16);
      ctx.lineTo(22, -30);
      ctx.lineTo(11, -28);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Pulsing Nuclear Ground Zero Target Reticle on Dojo Floor
      const pulse = 0.65 + Math.sin(worldTime * 26) * 0.35;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.85 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(nk.targetX, ARENA.FLOOR_Y + 2, 110 * pulse, 20 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.9 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(nk.targetX, ARENA.FLOOR_Y + 2, 54, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 4.0s COLOSSAL ATOMIC MUSHROOM CLOUD, SPHERICAL SHOCKWAVE DOME & GROUND FIRE RING!
    const age = nk.maxLife - nk.life;
    const t = Math.max(0, Math.min(1, nk.life / nk.maxLife));
    const fade = Math.min(1, t * 2.2);
    const rise = Math.min(1, age / 0.65);
    const stemH = 140 + rise * 255 + age * 20;
    const capRx = 85 + rise * 140 + age * 14;
    const capRy = 52 + rise * 68 + age * 7;

    ctx.save();
    ctx.translate(nk.targetX, ARENA.FLOOR_Y);

    // 1. Expanding Spherical Atmospheric Mach Shockwave Dome
    if (age < 1.35) {
      const domeProg = age / 1.35;
      const domeR = 70 + nk.shockwaveRadius * 0.95;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - domeProg) * 0.55;
      ctx.strokeStyle = '#FEF9C3';
      ctx.lineWidth = Math.max(2, 14 * (1 - domeProg));
      ctx.beginPath();
      ctx.arc(0, 0, domeR, Math.PI, 0);
      ctx.stroke();

      ctx.fillStyle = 'rgba(254, 240, 138, 0.14)';
      ctx.beginPath();
      ctx.arc(0, 0, domeR, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2. Racing Ground Fire Ring across Arena Floor
    const fireRingR = 90 + Math.min(440, age * 310);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade * 0.72;
    ctx.strokeStyle = '#F97316';
    ctx.lineWidth = Math.max(4, 20 * t);
    ctx.beginPath();
    ctx.ellipse(0, 4, fireRingR, 28, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = Math.max(2, 8 * t);
    ctx.beginPath();
    ctx.ellipse(0, 4, fireRingR * 0.88, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3. Towering Nuclear Stem (Dark outer smoke + incandescent glowing core)
    ctx.globalAlpha = fade * 0.86;
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.moveTo(-66, 6);
    ctx.quadraticCurveTo(-36, -stemH * 0.45, -48, -stemH);
    ctx.lineTo(48, -stemH);
    ctx.quadraticCurveTo(36, -stemH * 0.45, 66, 6);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade * Math.max(0.25, 1 - age / 3.0) * 0.9;
    const stemGrad = ctx.createLinearGradient(0, 0, 0, -stemH);
    stemGrad.addColorStop(0, '#FEF08A');
    stemGrad.addColorStop(0.45, '#F97316');
    stemGrad.addColorStop(1, '#DC2626');
    ctx.fillStyle = stemGrad;
    ctx.beginPath();
    ctx.moveTo(-36, 2);
    ctx.quadraticCurveTo(-18, -stemH * 0.5, -26, -stemH);
    ctx.lineTo(26, -stemH);
    ctx.quadraticCurveTo(18, -stemH * 0.5, 36, 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 4. Mid-Stem Swirling White Vapor Condensation Ring (Wilson Cloud Collar)
    ctx.globalAlpha = fade * 0.58;
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.ellipse(0, -stemH * 0.58, capRx * 0.72, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // 5. Colossal Billowing Atomic Mushroom Cap!
    ctx.globalAlpha = fade * 0.92;
    ctx.fillStyle = '#1C1917';
    ctx.beginPath();
    ctx.ellipse(0, -stemH - capRy * 0.2, capRx, capRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing fiery outer billows around mushroom crown
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade * Math.max(0.22, 1 - age / 3.4);
    for (let i = -2; i <= 2; i++) {
      const bx = i * capRx * 0.36;
      const by = -stemH - capRy * (0.28 + (1 - Math.abs(i) * 0.22) * 0.32);
      const br = capRy * (0.64 - Math.abs(i) * 0.08);
      ctx.fillStyle = i % 2 === 0 ? '#F97316' : '#EF4444';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    // Blinding incandescent nuclear crown core
    ctx.fillStyle = age < 0.7 ? '#FFFFFF' : '#FEF08A';
    ctx.globalAlpha = fade * Math.max(0.18, 1 - age / 2.2);
    ctx.beginPath();
    ctx.ellipse(0, -stemH - capRy * 0.12, capRx * 0.62, capRy * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private drawAmericanCutsceneWorld(
    ctx: CanvasRenderingContext2D,
    actor: FighterState,
    elapsed: number,
    sim: DojoSimulation
  ): void {
    const f = actor.facing;

    // ACT I (0.45s..2.95s): Tossed Spinning Baseball Bat arcing gracefully out of frame!
    if (elapsed >= 0.45 && elapsed <= 2.95) {
      const t = (elapsed - 0.45) / 2.5;
      const batX = actor.x + f * (28 - t * 260);
      const batY = actor.y - 78 - Math.sin(t * Math.PI) * 235 + t * 80;
      const spin = t * Math.PI * 9.5 * -f;
      const alpha = Math.max(0, 1 - Math.max(0, (t - 0.72) / 0.28));
      ctx.save();
      ctx.translate(batX, batY);
      ctx.rotate(spin);
      ctx.globalAlpha = alpha;
      // Subtle spin motion streak
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.38)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 26, -0.8, 0.8);
      ctx.stroke();
      // Spinning wooden baseball bat
      ctx.fillStyle = '#D97706';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-28, -4.2, 56, 8.4, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(6, -4.2, 5, 8.4);
      ctx.fillStyle = '#2563EB';
      ctx.fillRect(12, -4.2, 5, 8.4);
      ctx.restore();
    }

    // ACT II (3.0s..6.8s): Twilight Sky Veil + 3.5s Patriotic Fireworks + Colossal Spectral Bald Eagle!
    if (elapsed >= 2.85 && elapsed <= 7.2) {
      const skyFadeIn = Math.min(1, (elapsed - 2.85) / 0.5);
      const skyFadeOut = elapsed > 6.3 ? Math.max(0, 1 - (elapsed - 6.3) / 0.9) : 1;
      const skyAlpha = skyFadeIn * skyFadeOut;

      // Deep Twilight Starry Sky Backdrop
      ctx.save();
      ctx.globalAlpha = skyAlpha * 0.56;
      const twilight = ctx.createLinearGradient(0, -140, 0, ARENA.FLOOR_Y);
      twilight.addColorStop(0, '#091533');
      twilight.addColorStop(0.55, '#1E1B4B');
      twilight.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = twilight;
      ctx.fillRect(actor.x - 1050, -160, 2100, ARENA.FLOOR_Y + 180);
      ctx.restore();

      // Cascading 3.5s Patriotic Red-White-Blue Fireworks from sim.americanFireworks
      for (let i = 0; i < sim.americanFireworks.length; i++) {
        const fw = sim.americanFireworks[i];
        if (!fw.active) continue;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (!fw.burst) {
          // Rising firework rocket tail
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(fw.x, fw.y);
          ctx.lineTo(fw.x, fw.y + 34);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(fw.x, fw.y, 4, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Expanding Chrysanthemum / Starburst Shell
          const bt = fw.burstTime;
          const bAlpha = Math.max(0, Math.min(1, fw.life / Math.max(0.01, fw.maxLife * 0.65)));
          const rays = 14;
          const outerR = Math.min(138, 18 + bt * 155 - bt * bt * 24);
          const droop = bt * bt * 38;
          for (let r = 0; r < rays; r++) {
            const ang = (r / rays) * Math.PI * 2 + fw.seed;
            const px = fw.x + Math.cos(ang) * outerR;
            const py = fw.y + Math.sin(ang) * outerR + droop;
            const tailR = Math.max(4, outerR * 0.58);
            const tx = fw.x + Math.cos(ang) * tailR;
            const ty = fw.y + Math.sin(ang) * tailR + droop * 0.5;
            ctx.globalAlpha = bAlpha * 0.9;
            ctx.strokeStyle = r % 2 === 0 ? fw.color : fw.secondaryColor;
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(px, py);
            ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            this.traceStarPath(ctx, px, py, 4.2 * bAlpha + 1, 1.8 * bAlpha + 0.5, 5);
            ctx.fill();
          }
          // Glowing central burst halo
          ctx.globalAlpha = bAlpha * 0.45;
          ctx.fillStyle = fw.color;
          ctx.beginPath();
          ctx.arc(fw.x, fw.y, outerR * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // COLOSSAL SPECTRAL BALD EAGLE swooping majestically across the entire arena sky! (3.35s..6.65s)
      if (elapsed >= 3.35 && elapsed <= 6.65) {
        const eProg = (elapsed - 3.35) / 3.3;
        const eagleX = actor.x + f * (-640 + eProg * 1280);
        const eagleY = actor.y - 255 + Math.sin(eProg * Math.PI) * -58;
        const wingFlap = Math.sin(eProg * Math.PI * 5.5) * 42;
        const eAlpha =
          Math.min(1, eProg / 0.16) * Math.min(1, (1 - eProg) / 0.2);

        ctx.save();
        ctx.translate(eagleX, eagleY);
        ctx.scale(f, 1);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = eAlpha * 0.78;

        // Sweeping luminous red/white/blue freedom contrail behind colossal eagle
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.52)';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(-40, -18);
        ctx.quadraticCurveTo(-220, -42, -460, -12);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.quadraticCurveTo(-220, -12, -480, 14);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.55)';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(-40, 18);
        ctx.quadraticCurveTo(-220, 18, -450, 40);
        ctx.stroke();

        // Colossal Swept Spectral Wings (420px wide each side!)
        ctx.fillStyle = 'rgba(147, 197, 253, 0.42)';
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 3.2;
        // Upper/Far Wing
        ctx.beginPath();
        ctx.moveTo(20, -12);
        ctx.quadraticCurveTo(-90, -155 - wingFlap, -275, -128 - wingFlap * 1.15);
        ctx.quadraticCurveTo(-185, -45 - wingFlap * 0.3, -95, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Lower/Near Wing
        ctx.beginPath();
        ctx.moveTo(12, 6);
        ctx.quadraticCurveTo(-110, 118 + wingFlap * 0.85, -310, 62 + wingFlap * 0.95);
        ctx.quadraticCurveTo(-175, 16, -75, -4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Feather tip strokes on wings
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.78)';
        ctx.lineWidth = 2.2;
        for (let fi = 0; fi < 5; fi++) {
          ctx.beginPath();
          ctx.moveTo(-175 - fi * 22, -98 - wingFlap * 0.85 + fi * 12);
          ctx.lineTo(-240 - fi * 20, -126 - wingFlap * 1.05 + fi * 16);
          ctx.stroke();
        }

        // Eagle Torso, White Crown Head, Fierce Eye & Hooked Golden Beak
        ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
        ctx.beginPath();
        ctx.ellipse(-18, 2, 72, 24, -0.06, 0, Math.PI * 2);
        ctx.fill();
        // White bald-eagle head
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(62, -14, 25, 0, Math.PI * 2);
        ctx.fill();
        // Iconic hooked golden beak
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.moveTo(81, -20);
        ctx.quadraticCurveTo(116, -18, 108, 2);
        ctx.lineTo(80, -4);
        ctx.closePath();
        ctx.fill();
        // Fierce golden eagle eye
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(70, -19, 3.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    // ACT III & IV (6.55s..13.6s): Orbital Military Supply Crate Plunge + Hydraulic Steam Doors!
    if (elapsed >= 6.55 && elapsed <= 13.6) {
      const crateX = actor.x + f * 78;
      const landed = elapsed >= 7.95;
      const dropProg = Math.min(1, (elapsed - 6.55) / 1.4);
      const easedDrop = dropProg * dropProg * dropProg;
      const crateY = landed ? ARENA.FLOOR_Y : ARENA.FLOOR_Y - (1 - easedDrop) * 760;
      const doorOpen = elapsed >= 9.05 ? Math.min(1, (elapsed - 9.05) / 0.65) : 0;
      const crateFade = elapsed > 12.6 ? Math.max(0, 1 - (elapsed - 12.6) / 1.0) : 1;

      ctx.save();
      ctx.globalAlpha = crateFade;

      // Atmospheric Fiery Re-Entry Plasma Trail while falling (6.55s..7.95s)
      if (!landed) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fireGrad = ctx.createLinearGradient(crateX, crateY, crateX - f * 90, crateY - 380);
        fireGrad.addColorStop(0, '#FEF08A');
        fireGrad.addColorStop(0.35, '#F97316');
        fireGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.strokeStyle = fireGrad;
        ctx.lineWidth = 54;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(crateX, crateY - 20);
        ctx.lineTo(crateX - f * 75, crateY - 360);
        ctx.stroke();
        ctx.restore();
      }

      // Armored Military Supply Drop Pod (Olive-Steel + Hazard Stripes + USAF Star)
      ctx.translate(crateX, crateY);
      // Ground impact scorch & cracks once landed
      if (landed) {
        ctx.fillStyle = 'rgba(9, 11, 16, 0.72)';
        ctx.beginPath();
        ctx.ellipse(0, 4, 78, 13, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Interior Golden Beacon Glow radiating when hydraulic doors open!
      if (doorOpen > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const beamGrad = ctx.createLinearGradient(0, -10, 0, -240);
        beamGrad.addColorStop(0, `rgba(250, 204, 21, ${0.72 * doorOpen})`);
        beamGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(-28, -4);
        ctx.lineTo(-68, -230);
        ctx.lineTo(68, -230);
        ctx.lineTo(28, -4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Crate chassis body
      ctx.fillStyle = '#365314';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.4;
      ctx.fillRect(-38, -74, 76, 74);
      ctx.strokeRect(-38, -74, 76, 74);

      // Steel corner reinforcements & yellow/black hazard strip
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(-40, -76, 80, 10);
      ctx.fillRect(-40, -10, 80, 10);
      ctx.fillStyle = '#FACC15';
      for (let h = 0; h < 5; h++) {
        ctx.fillRect(-34 + h * 15, -8, 8, 5);
      }

      // Hydraulic side doors swinging open outward at 9.05s!
      const doorSwing = doorOpen * 1.32;
      // Left door
      ctx.save();
      ctx.translate(-38, -10);
      ctx.rotate(-doorSwing);
      ctx.fillStyle = '#3F6212';
      ctx.strokeStyle = '#0F172A';
      ctx.fillRect(0, -64, 38, 64);
      ctx.strokeRect(0, -64, 38, 64);
      ctx.restore();
      // Right door
      ctx.save();
      ctx.translate(38, -10);
      ctx.rotate(doorSwing);
      ctx.fillStyle = '#3F6212';
      ctx.strokeStyle = '#0F172A';
      ctx.fillRect(-38, -64, 38, 64);
      ctx.strokeRect(-38, -64, 38, 64);
      ctx.restore();

      // White Star stencil when doors are still closed
      if (doorOpen < 0.25) {
        ctx.fillStyle = '#F8FAFC';
        this.traceStarPath(ctx, 0, -40, 14, 6, 5);
        ctx.fill();
      }

      // Pressurized Hydraulic Steam Plumes venting sideways at 9.05s..11.6s!
      if (elapsed >= 9.05 && elapsed <= 11.6) {
        const sProg = (elapsed - 9.05) / 2.55;
        const sAlpha = Math.sin(sProg * Math.PI) * 0.65;
        ctx.globalAlpha = sAlpha * crateFade;
        ctx.fillStyle = '#E2E8F0';
        for (let k = 0; k < 6; k++) {
          const dir = k % 2 === 0 ? -1 : 1;
          const sx = dir * (42 + sProg * 120 + k * 14);
          const sy = -28 - k * 8 - sProg * 36;
          ctx.beginPath();
          ctx.arc(sx, sy, 14 + sProg * 26, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    // ACT IV (10.8s..13.5s): Minigun Spin-Up Airflow Vortices & Rising Heat Smoke!
    if (elapsed >= 10.8 && elapsed <= 13.5) {
      const spinT = Math.min(1, (elapsed - 10.8) / 2.4);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(actor.x + f * 32, actor.y - 44);
      for (let r = 0; r < 3; r++) {
        const ringPhase = (sim.worldTime * (3 + spinT * 7) + r * 0.33) % 1;
        ctx.strokeStyle =
          r === 0
            ? `rgba(250, 204, 21, ${(1 - ringPhase) * 0.68 * spinT})`
            : `rgba(248, 250, 252, ${(1 - ringPhase) * 0.45 * spinT})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(f * 36, 0, 12 + ringPhase * 28, 22 + ringPhase * 42, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ACT V (13.5s..15.0s): Concentric High-Energy Red-White-Blue Freedom Shockwave Rings!
    if (elapsed >= 13.5) {
      const finT = Math.min(1, (elapsed - 13.5) / 1.5);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(actor.x, actor.y - 46);
      const ringColors = ['#EF4444', '#F8FAFC', '#3B82F6', '#FACC15'];
      for (let i = 0; i < ringColors.length; i++) {
        const rProg = Math.max(0, Math.min(1, finT * 1.25 - i * 0.1));
        if (rProg <= 0) continue;
        ctx.globalAlpha = (1 - rProg) * 0.85;
        ctx.strokeStyle = ringColors[i];
        ctx.lineWidth = Math.max(2, 12 * (1 - rProg));
        ctx.beginPath();
        ctx.arc(0, 0, 35 + rProg * 560, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 10: SUPER STRENGTH — X-RAY CUTAWAYS, SPATIAL AIR TEARS & ADRENALINE OVERDRIVE
  // (Strict Zero-shadowBlur / Zero-ctx.filter Architecture)
  // ═══════════════════════════════════════════════════════════════════════════

  private drawStrengthGroundRing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    worldTime: number
  ): void {
    // Only render subtle pressurized floor ring when grounded (NEVER floats under airborne feet!)
    if (y < ARENA.FLOOR_Y - 4) return;
    const pulse = (worldTime * 1.8) % 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(239, 68, 68, ${((1 - pulse) * 0.34).toFixed(3)})`;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.ellipse(x, ARENA.FLOOR_Y + 1, 15 + pulse * 24, 3.0 + pulse * 4.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawStrengthKnucklePressureRings(
    ctx: CanvasRenderingContext2D,
    kx: number,
    ky: number,
    act2Progress: number,
    worldTime: number
  ): void {
    const p = Math.max(0, Math.min(1, act2Progress));
    ctx.save();
    ctx.translate(kx, ky);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    // 3 razor-thin concentric white-crimson air compression rings pulling inward around coiled knuckles
    for (let i = 0; i < 3; i++) {
      const phase = (worldTime * 2.4 + i * 0.33) % 1;
      const radius = (34 - phase * 26) * (0.7 + p * 0.45);
      const alpha = Math.sin(phase * Math.PI) * (0.38 + p * 0.45);
      if (alpha <= 0.02 || radius < 4) continue;

      ctx.strokeStyle = i === 0 ? `rgba(255, 255, 255, ${alpha.toFixed(3)})` : `rgba(239, 68, 68, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = i === 0 ? 1.0 : 1.25;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * 0.62, -0.35 + i * 0.45, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle crisp white pressure core pinpoint right on the knuckles
    ctx.strokeStyle = `rgba(255, 241, 242, ${(0.45 + p * 0.45).toFixed(3)})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5 + Math.sin(worldTime * 28) * 1.2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawStrengthAirTear(ctx: CanvasRenderingContext2D, at: StrengthAirTearVfx): void {
    const t = at.life / Math.max(0.01, at.maxLife);
    const alpha = Math.min(1, t * 2.2) * 0.86;
    const len = Math.min(54, at.length * (0.48 + (1 - t) * 0.46));

    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(at.angle);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';

    // Sleek, razor-thin translucent crystalline spatial fracture sliver (ZERO thick zigzags!)
    const midX = len * 0.52;
    const midY = (seededNoise(at.jaggedSeed, 1) - 0.5) * 4.2;
    const tipY = (seededNoise(at.jaggedSeed, 2) - 0.5) * 5.0;
    const forkAng = (seededNoise(at.jaggedSeed, 3) > 0.5 ? 1 : -1) * (0.34 + seededNoise(at.jaggedSeed, 4) * 0.25);
    const forkLen = len * 0.34;

    // Outer translucent crimson-rose hairline halo
    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = '#F43F5E';
    ctx.lineWidth = 1.65 * t + 0.55;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(midX, midY);
    ctx.lineTo(len, tipY);
    ctx.moveTo(midX, midY);
    ctx.lineTo(midX + Math.cos(forkAng) * forkLen, midY + Math.sin(forkAng) * forkLen);
    ctx.stroke();

    // Razor-thin translucent white glass-crack core
    ctx.globalAlpha = alpha * 0.92;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.lineWidth = 0.85 * t + 0.35;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(midX, midY);
    ctx.lineTo(len, tipY);
    ctx.moveTo(midX, midY);
    ctx.lineTo(midX + Math.cos(forkAng) * forkLen, midY + Math.sin(forkAng) * forkLen);
    ctx.stroke();

    ctx.restore();
  }

  private drawStrengthXRayWorld(
    ctx: CanvasRenderingContext2D,
    xr: StrengthXRayOverlayState,
    targetPose: SkeletonPose,
    worldTime: number
  ): void {
    const fadeIn = Math.min(1, xr.progress * 7.5);
    const fadeOut = Math.min(1, xr.life / 0.14);
    const alpha = Math.max(0, Math.min(fadeIn, fadeOut) * xr.intensity);
    if (alpha <= 0.02) return;

    const p = xr.progress;
    const head = targetPose.head;
    const neck = targetPose.neck;
    const spine = targetPose.spine;
    const hip = targetPose.hip;

    const torsoDx = hip.x - neck.x;
    const torsoDy = hip.y - neck.y;
    const torsoLen = Math.max(18, Math.hypot(torsoDx, torsoDy));
    const torsoAngle = Math.atan2(torsoDy, torsoDx);
    const headAngle = Math.atan2(neck.y - head.y, neck.x - head.x) - Math.PI * 0.5;
    const headR = 10.6;

    // Helper: draw glowing white-cyan anatomical cranium + jaw aligned 1:1 inside targetPose.head
    const drawMappedCranium = (crackIntensity: number) => {
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(headAngle);

      // Subtle translucent dark X-Ray interior fill inside the stickman's real head circle
      ctx.fillStyle = 'rgba(4, 10, 18, 0.88)';
      ctx.beginPath();
      ctx.arc(0, 0, headR, 0, Math.PI * 2);
      ctx.fill();

      // Glowing white-cyan cranium dome
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, -0.6, headR * 0.84, Math.PI * 0.88, Math.PI * 2.12);
      ctx.stroke();

      ctx.strokeStyle = '#F0F9FF';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.arc(0, -0.6, headR * 0.84, Math.PI * 0.88, Math.PI * 2.12);
      ctx.stroke();

      // Delicate jawbone / mandible contour inside lower head
      const jawShift = crackIntensity * 2.1;
      ctx.strokeStyle = '#BAE6FD';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(-headR * 0.52, headR * 0.24);
      ctx.lineTo(-headR * 0.3 + jawShift * 0.3, headR * 0.72 + jawShift * 0.25);
      ctx.lineTo(headR * 0.32 + jawShift * 0.3, headR * 0.72 + jawShift * 0.25);
      ctx.lineTo(headR * 0.52, headR * 0.24);
      ctx.stroke();

      // Minimal radiographic orbital brow & nasal bridge tick (anatomical, zero cartoon clip-art)
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.75)';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(-4.4, -0.8);
      ctx.lineTo(-1.4, -0.4);
      ctx.moveTo(1.4, -0.4);
      ctx.lineTo(4.4, -0.8);
      ctx.moveTo(0, -0.2);
      ctx.lineTo(0, 2.8);
      ctx.stroke();

      ctx.restore();
    };

    // Helper: draw glowing white-cyan anatomical spine + curved ribcage aligned 1:1 along neck -> spine -> hip
    const drawMappedTorsoBones = (ribSnapProgress: number, includeFullBodyGlow: boolean) => {
      // Subtle radiographic limb bone lines inside shoulders/arms/legs so victim reads as a full X-Ray silhouette
      if (includeFullBodyGlow) {
        const limbPairs: Array<[{ x: number; y: number }, { x: number; y: number }]> = [
          [targetPose.shoulderL, targetPose.elbowL],
          [targetPose.elbowL, targetPose.handL],
          [targetPose.shoulderR, targetPose.elbowR],
          [targetPose.elbowR, targetPose.handR],
          [hip, targetPose.kneeL],
          [targetPose.kneeL, targetPose.footL],
          [hip, targetPose.kneeR],
          [targetPose.kneeR, targetPose.footR],
        ];
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)';
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        for (const [a, b] of limbPairs) {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      }

      // Clavicle bar across live shoulders
      ctx.strokeStyle = '#BAE6FD';
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(targetPose.shoulderL.x, targetPose.shoulderL.y);
      ctx.lineTo(neck.x, neck.y);
      ctx.lineTo(targetPose.shoulderR.x, targetPose.shoulderR.y);
      ctx.stroke();

      // Continuous glowing segmented spine along live neck -> spine -> hip curve
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(neck.x, neck.y);
      ctx.quadraticCurveTo(spine.x, spine.y, hip.x, hip.y);
      ctx.stroke();

      ctx.strokeStyle = '#F0F9FF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(neck.x, neck.y);
      ctx.quadraticCurveTo(spine.x, spine.y, hip.x, hip.y);
      ctx.stroke();

      // Transform into 1:1 torso local space (+X down from neck to hip, +Y perpendicular rib width)
      ctx.save();
      ctx.translate(neck.x, neck.y);
      ctx.rotate(torsoAngle);

      // Cervical + thoracic vertebrae notches along spine
      ctx.fillStyle = '#E0F2FE';
      for (let v = 0; v < 6; v++) {
        const vx = torsoLen * (0.08 + v * 0.16);
        ctx.fillRect(vx - 1.1, -1.7, 2.2, 3.4);
      }

      // 4 pairs of curved anatomical ribs scaled 1:1 to stickman torso
      const snapped = ribSnapProgress > 0.22;
      const gap = snapped ? Math.min(1, (ribSnapProgress - 0.22) / 0.55) * 4.2 : 0;
      const bendIn = Math.min(1, ribSnapProgress * 1.9) * 2.8;

      for (let r = 0; r < 4; r++) {
        const rx = torsoLen * (0.16 + r * 0.13);
        const halfSpan = r === 0 ? 7.8 : r === 1 ? 9.6 : r === 2 ? 9.2 : 7.4;
        const isStruckRib = r <= 2 && ribSnapProgress > 0.01;

        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.2;
        if (isStruckRib && snapped) {
          // Fractured rib segments visibly snapping outward with clean bone break gap!
          ctx.beginPath();
          // Upper/left rib pair
          ctx.moveTo(rx, -1.6);
          ctx.quadraticCurveTo(rx + 2.4, -halfSpan * 0.65, rx + 0.8 - gap * 0.45, -halfSpan * 0.82);
          ctx.moveTo(rx + 1.8 + gap * 0.55, -halfSpan * 0.92);
          ctx.lineTo(rx - 0.8 + gap * 0.35, -halfSpan - 1.6);
          // Lower/right rib pair
          ctx.moveTo(rx, 1.6);
          ctx.quadraticCurveTo(rx + 2.4, halfSpan * 0.65, rx + 0.8 - gap * 0.45, halfSpan * 0.82);
          ctx.moveTo(rx + 1.8 + gap * 0.55, halfSpan * 0.92);
          ctx.lineTo(rx - 0.8 + gap * 0.35, halfSpan + 1.6);
          ctx.stroke();

          ctx.strokeStyle = '#F0F9FF';
          ctx.lineWidth = 1.25;
          ctx.stroke();
        } else {
          const flex = isStruckRib ? bendIn : 0;
          ctx.beginPath();
          ctx.moveTo(rx, -1.4);
          ctx.quadraticCurveTo(rx + 2.8 - flex * 0.4, -halfSpan * 0.85, rx - 0.6, -halfSpan + flex * 0.3);
          ctx.moveTo(rx, 1.4);
          ctx.quadraticCurveTo(rx + 2.8 - flex * 0.4, halfSpan * 0.85, rx - 0.6, halfSpan - flex * 0.3);
          ctx.stroke();

          ctx.strokeStyle = '#F0F9FF';
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
      }

      // Pelvis iliac crest arc at hip
      ctx.strokeStyle = '#BAE6FD';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(torsoLen - 1.5, 0, 5.4, -Math.PI * 0.48, Math.PI * 0.48);
      ctx.stroke();

      ctx.restore();
    };

    // Helper: draw razor-thin crimson bone fracture crack splitting right across the struck bone at exact contact point
    const drawBoneFractureCrack = (fx: number, fy: number, baseAngle: number, reach: number, fracProgress: number) => {
      const fProg = Math.max(0.15, Math.min(1, fracProgress));
      ctx.save();
      ctx.translate(fx, fy);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'miter';

      const drawRays = (strokeStyle: string, lineWidth: number) => {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        // Primary bone-splitting fracture line + 4 razor-thin branching micro-cracks
        const rayAngles = [0, -0.52, 0.48, Math.PI * 0.88, -Math.PI * 0.82];
        const rayLengths = [1.0, 0.68, 0.72, 0.52, 0.46];
        for (let i = 0; i < rayAngles.length; i++) {
          const ang = baseAngle + rayAngles[i];
          const len = reach * rayLengths[i] * fProg;
          const kink = (i % 2 === 0 ? 1 : -1) * Math.min(3.5, len * 0.18);
          const mx = Math.cos(ang) * len * 0.52 - Math.sin(ang) * kink;
          const my = Math.sin(ang) * len * 0.52 + Math.cos(ang) * kink;
          const ex = Math.cos(ang) * len;
          const ey = Math.sin(ang) * len;
          ctx.moveTo(0, 0);
          ctx.lineTo(mx, my);
          ctx.lineTo(ex, ey);
        }
        ctx.stroke();
      };

      drawRays('#EF4444', 2.0);
      drawRays('#FFFFFF', 0.85);

      // Tiny crisp impact origin star spark on the exact fractured bone surface
      const r = 3.2 + (1 - fProg) * 3.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.moveTo(0, -r);
      ctx.lineTo(0, r);
      ctx.stroke();
      ctx.restore();
    };

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (xr.kind === 'heart_adrenaline') {
      // Act II Awakening Cutscene: True 1:1 Body-Mapped X-Ray inside Super Strength's live crouched torso & limbs!
      const beatCycle = (worldTime * 2.65) % 1;
      const thump =
        beatCycle < 0.14
          ? Math.sin((beatCycle / 0.14) * Math.PI)
          : beatCycle > 0.22 && beatCycle < 0.34
            ? Math.sin(((beatCycle - 0.22) / 0.12) * Math.PI) * 0.72
            : 0;
      const heartScale = 1 + thump * 0.3;

      // Body-mapped cranium + thoracic ribcage + spine inside Super Strength's actual crouched silhouette
      drawMappedCranium(0);
      drawMappedTorsoBones(0, false);

      // Heart center positioned 1:1 inside upper thoracic cavity (32% down neck -> hip)
      const heartX = neck.x + torsoDx * 0.32;
      const heartY = neck.y + torsoDy * 0.32;

      // Branching surging crimson-orange Adrenaline veins racing outward along his REAL limbs!
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const veinProg = Math.min(1, p * 1.15);
      const limbPaths: Array<Array<{ x: number; y: number }>> = [
        [{ x: heartX, y: heartY }, targetPose.shoulderR, targetPose.elbowR, targetPose.handR],
        [{ x: heartX, y: heartY }, targetPose.shoulderL, targetPose.elbowL, targetPose.handL],
        [{ x: heartX, y: heartY }, spine, hip, targetPose.kneeR, targetPose.footR],
        [{ x: heartX, y: heartY }, spine, hip, targetPose.kneeL, targetPose.footL],
        [{ x: heartX, y: heartY }, neck, head],
      ];

      for (let li = 0; li < limbPaths.length; li++) {
        const pts = limbPaths[li];
        const totalSegs = pts.length - 1;
        const reach = veinProg * totalSegs;
        ctx.strokeStyle = li % 2 === 0 ? '#EF4444' : '#F97316';
        ctx.lineWidth = 1.65 + thump * 0.9;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let si = 0; si < totalSegs; si++) {
          const segT = Math.max(0, Math.min(1, reach - si));
          if (segT <= 0) break;
          const nx = pts[si].x + (pts[si + 1].x - pts[si].x) * segT;
          const ny = pts[si].y + (pts[si + 1].y - pts[si].y) * segT;
          ctx.lineTo(nx, ny);
        }
        ctx.stroke();
      }

      // Razor-thin expanding heartbeat sonar ring centered directly on his chest heart
      if (thump > 0.05) {
        ctx.strokeStyle = `rgba(248, 113, 113, ${(thump * 0.85).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(heartX, heartY, 9 + (1 - thump) * 32, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Compact anatomical beating heart nestled inside his ribcage
      ctx.save();
      ctx.translate(heartX, heartY);
      ctx.rotate(torsoAngle - Math.PI * 0.5);
      ctx.scale(heartScale, heartScale);
      ctx.fillStyle = '#DC2626';
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(0, 6.4);
      ctx.bezierCurveTo(-7.2, 1.5, -6.8, -6.2, -1.2, -4.4);
      ctx.bezierCurveTo(0, -7.2, 5.8, -6.6, 5.8, -1.2);
      ctx.bezierCurveTo(5.8, 3.2, 2.6, 4.8, 0, 6.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();
    } else if (xr.kind === 'knee_skull_rib') {
      // Base Skill 1: 1:1 Body-Mapped Ribs + Cranium inside victim's actual body with sharp crimson fracture right at knee contact!
      const snap = Math.max(0, Math.min(1, (p - 0.08) / 0.65));
      drawMappedTorsoBones(snap, true);
      drawMappedCranium(snap * 0.6);

      const cx = (spine.x + neck.x) * 0.5;
      const cy = (spine.y + neck.y) * 0.5;
      const contactX = xr.impactX !== 0 ? cx + (xr.impactX - cx) * 0.35 : cx;
      const contactY = xr.impactY !== 0 ? cy + (xr.impactY - cy) * 0.35 : cy;
      drawBoneFractureCrack(contactX, contactY, xr.fractureAngle, 24, snap);
    } else if (xr.kind === 'ragdoll_crack') {
      // Awakened Skill 1: Brief 1:1 spine & rib fracture flash inside victim's body on floor slam
      const snap = Math.min(1, p * 1.5);
      drawMappedTorsoBones(snap * 0.85, false);
      drawMappedCranium(snap * 0.4);
      drawBoneFractureCrack(spine.x, spine.y, xr.fractureAngle, 18, snap);
    } else if (xr.kind === 'apex_ribs') {
      // Apex Devastation Act I: Airborne Rib-Shattering Knee — 3 curved ribs snapping inside victim's actual chest!
      const snap = Math.min(1, p * 1.55);
      drawMappedTorsoBones(snap, true);
      drawMappedCranium(snap * 0.25);

      const ribCenterX = neck.x + torsoDx * 0.42;
      const ribCenterY = neck.y + torsoDy * 0.42;
      drawBoneFractureCrack(ribCenterX, ribCenterY, xr.fractureAngle, 26, snap);
    } else if (xr.kind === 'apex_skull') {
      // Apex Devastation Act III: Direct Skull Impact — razor-sharp crimson fracture splitting right across victim's actual cranium!
      const frac = Math.min(1, p * 1.65);
      drawMappedTorsoBones(0.25, true);
      drawMappedCranium(frac);

      // Pin fracture origin right onto the side of victim's actual cranium where the fist lands!
      const fistSideX = head.x - xr.facing * (headR * 0.68);
      const fistSideY = head.y - 0.5;
      drawBoneFractureCrack(fistSideX, fistSideY, xr.fractureAngle, 22, frac);
    } else if (xr.kind === 'flick_skull') {
      // Real Man Awakened Fresh Hair S2 (> THE "BRO, STOP" FLICK): 1:1 Body-Mapped Skull-Rattle X-Ray inside victim's head!
      const rattleAmp = (1 - p) * 3.2;
      const rattleX = Math.sin(worldTime * 72) * rattleAmp;
      const rattleY = Math.cos(worldTime * 58) * rattleAmp * 0.6;
      ctx.save();
      ctx.translate(rattleX, rattleY);
      drawMappedCranium(Math.min(1, p * 1.8));
      const foreheadX = head.x - xr.facing * (headR * 0.58);
      const foreheadY = head.y - headR * 0.35;
      drawBoneFractureCrack(foreheadX, foreheadY, xr.fractureAngle, 24, Math.min(1, p * 1.85));
      // Golden-white forehead flick shock ring directly on the cranium contact point
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(foreheadX, foreheadY, 4 + p * 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawStrengthCutsceneWorld(
    ctx: CanvasRenderingContext2D,
    actor: FighterState,
    elapsed: number,
    sim: DojoSimulation
  ): void {
    const act1End = COMBAT_TUNING.STRENGTH_AWAKENING_ACT1_END;
    const act2End = COMBAT_TUNING.STRENGTH_AWAKENING_ACT2_END;

    // Deep dramatic dojo darkening throughout the 10.0s sequence
    const darken =
      elapsed < act1End
        ? 0.45 + (elapsed / act1End) * 0.25
        : elapsed < act2End
          ? 0.84
          : 0.72;
    ctx.fillStyle = `rgba(8, 3, 5, ${darken.toFixed(3)})`;
    ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);

    if (elapsed >= act1End && elapsed < act2End) {
      // ACT II: Subtle razor-thin crimson heartbeat sonar ring radiating outward from chest
      const beatT = ((elapsed - act1End) * 1.45) % 1;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(220, 38, 38, ${((1 - beatT) * 0.36).toFixed(2)})`;
      ctx.lineWidth = 2.0 * (1 - beatT) + 0.8;
      ctx.beginPath();
      ctx.arc(actor.x, actor.y - 52, 24 + beatT * 320, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (elapsed >= act2End) {
      // ACT III (6.5s..10.0s): Berserk Adrenaline Overdrive Roar + Pressurized Crimson-Gold Shockwave Rings!
      const p = Math.min(1, (elapsed - act2End) / (COMBAT_TUNING.STRENGTH_AWAKENING_CUTSCENE_DURATION - act2End));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ringColors = ['#DC2626', '#F97316', '#FEF08A', '#F8FAFC'];
      for (let i = 0; i < ringColors.length; i++) {
        const rProg = (sim.worldTime * 1.9 + i * 0.25) % 1;
        ctx.globalAlpha = (1 - rProg) * (0.82 - p * 0.15);
        ctx.strokeStyle = ringColors[i];
        ctx.lineWidth = Math.max(2, 11 * (1 - rProg));
        ctx.beginPath();
        ctx.ellipse(actor.x, ARENA.FLOOR_Y - 12, 48 + rProg * 490, 16 + rProg * 95, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Rising pressurized adrenaline steam pillars around Super Strength
      for (let k = -3; k <= 3; k++) {
        const px = actor.x + k * 36;
        const drift = ((sim.worldTime * 220 + Math.abs(k) * 44) % 210);
        ctx.globalAlpha = (1 - drift / 210) * 0.45;
        ctx.strokeStyle = k % 2 === 0 ? '#F97316' : '#F8FAFC';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(px, ARENA.FLOOR_Y - drift);
        ctx.lineTo(px, ARENA.FLOOR_Y - drift - 68);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawStrengthCutsceneScreenOverlay(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    elapsed: number,
    exit: number,
    worldTime: number
  ): void {
    const act1End = COMBAT_TUNING.STRENGTH_AWAKENING_ACT1_END;
    const act2End = COMBAT_TUNING.STRENGTH_AWAKENING_ACT2_END;

    if (elapsed < act1End) {
      // ACT I: Pulsing crimson CRITICAL edge borders + minimalist medical ECG corner readout
      const pulse = 0.35 + Math.abs(Math.sin(worldTime * 4.5)) * 0.42;
      ctx.save();
      ctx.strokeStyle = `rgba(220, 38, 38, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, viewW - 14, viewH - 14);

      const boxX = 28;
      const boxY = Math.round(viewH * 0.16);
      ctx.fillStyle = 'rgba(12, 4, 6, 0.82)';
      ctx.fillRect(boxX, boxY, 176, 46);
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(boxX, boxY, 176, 46);

      ctx.font = 'italic 800 15px "Barlow Condensed", sans-serif';
      ctx.fillStyle = '#F87171';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('VITALS // CRITICAL', boxX + 10, boxY + 6);

      // Slow weak ECG trace
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(boxX + 10, boxY + 34);
      ctx.lineTo(boxX + 58, boxY + 34);
      ctx.lineTo(boxX + 66, boxY + 22);
      ctx.lineTo(boxX + 74, boxY + 40);
      ctx.lineTo(boxX + 82, boxY + 34);
      ctx.lineTo(boxX + 166, boxY + 34);
      ctx.stroke();
      ctx.restore();
    } else if (elapsed < act2End) {
      // ACT II: Rapid accelerating ECG surge telemetry
      const surgeT = (elapsed - act1End) / (act2End - act1End);
      const bpm = Math.round(72 + surgeT * 168);
      const boxX = 28;
      const boxY = Math.round(viewH * 0.16);
      ctx.save();
      ctx.fillStyle = 'rgba(15, 4, 6, 0.86)';
      ctx.fillRect(boxX, boxY, 194, 48);
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX, boxY, 194, 48);
      ctx.font = 'italic 800 15px "Barlow Condensed", sans-serif';
      ctx.fillStyle = '#FDBA74';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`ADRENALINE // ${bpm} BPM`, boxX + 10, boxY + 6);

      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let x = 0; x <= 172; x += 4) {
        const ph = ((x * 0.09 + worldTime * (4 + surgeT * 8)) % 1);
        const spike = ph > 0.42 && ph < 0.5 ? -14 : ph >= 0.5 && ph < 0.56 ? 9 : 0;
        const py = boxY + 34 + spike;
        if (x === 0) ctx.moveTo(boxX + 10 + x, py);
        else ctx.lineTo(boxX + 10 + x, py);
      }
      ctx.stroke();
      ctx.restore();
    } else {
      // ACT III: Explosive radial speedlines + bold "ADRENALINE OVERDRIVE" impact slam
      const slamT = Math.min(1, (elapsed - act2End) / 0.22);
      const scalePop = 1.42 - slamT * 0.42;
      ctx.save();
      // Subtle radial speedlines around screen borders
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.34)';
      ctx.lineWidth = 2.6;
      const cx = viewW * 0.5;
      const cy = viewH * 0.5;
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + worldTime * 0.4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * Math.min(viewW, viewH) * 0.38, cy + Math.sin(ang) * Math.min(viewW, viewH) * 0.38);
        ctx.lineTo(cx + Math.cos(ang) * viewW * 0.78, cy + Math.sin(ang) * viewW * 0.78);
        ctx.stroke();
      }

      if (elapsed >= act2End + 0.12 && elapsed <= act2End + 2.4) {
        const bannerFade = Math.min(1, slamT * 2.4) * Math.min(1, (act2End + 2.4 - elapsed) / 0.4) * exit;
        const fontSize = Math.round(Math.max(36, Math.min(viewW * 0.08, 92)));
        ctx.translate(viewW * 0.5, viewH * 0.28);
        ctx.scale(scalePop, scalePop);
        ctx.rotate(-0.03);
        ctx.globalAlpha = bannerFade;
        ctx.font = `italic 900 ${fontSize}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#DC2626';
        ctx.fillText('ADRENALINE OVERDRIVE', 4, 4);
        ctx.lineWidth = 6.5;
        ctx.strokeStyle = '#040509';
        ctx.strokeText('ADRENALINE OVERDRIVE', 0, 0);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('ADRENALINE OVERDRIVE', 0, 0);
      }
      ctx.restore();
    }
  }

  private drawStrengthDevastationLetterbox(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    sim: DojoSimulation
  ): void {
    const dev = sim.strengthDevastation;
    const elapsed = dev.timer;
    const enter = Math.min(1, elapsed / 0.2);
    const exit = Math.min(1, (dev.duration - elapsed) / 0.35);
    const alpha = Math.max(0, Math.min(enter, exit));
    const barH = Math.round(Math.max(32, viewH * 0.085) * enter);

    ctx.save();
    ctx.fillStyle = '#040508';
    ctx.fillRect(0, 0, viewW, barH);
    ctx.fillRect(0, viewH - barH, viewW, barH);

    ctx.fillStyle = '#DC2626';
    ctx.globalAlpha = alpha * 0.92;
    const prog = Math.min(1, elapsed / Math.max(0.01, dev.duration));
    ctx.fillRect(0, barH - 2, viewW * prog, 2.5);
    ctx.fillRect(viewW * (1 - prog), viewH - barH, viewW * prog, 2.5);

    const label =
      elapsed < COMBAT_TUNING.STRENGTH_APEX_ACT1_END
        ? 'APEX DEVASTATION · ACT I · RIB-SHATTERING KNEE'
        : elapsed < COMBAT_TUNING.STRENGTH_APEX_ACT2_END
          ? 'APEX DEVASTATION · ACT II · FIST COIL & AIR-TEAR'
          : 'APEX DEVASTATION · ACT III · DIRECT SKULL IMPACT';
    ctx.font = `italic 900 ${Math.round(Math.max(15, Math.min(viewW * 0.025, barH * 0.52)))}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(label, viewW * 0.5, viewH - barH * 0.5);
    ctx.restore();
  }

  private drawDebugHitboxes(ctx: CanvasRenderingContext2D, sim: DojoSimulation): void {
    ctx.save();
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    for (let i = 0; i < sim.debugHitboxes.length; i++) {
      const box = sim.debugHitboxes[i];
      const isHurtbox = box.kind === 'hurtbox';
      ctx.fillStyle = isHurtbox ? 'rgba(34, 197, 94, 0.20)' : 'rgba(239, 68, 68, 0.30)';
      ctx.strokeStyle = isHurtbox ? '#22C55E' : '#EF4444';
      ctx.lineWidth = isHurtbox ? 1.6 : 2.1;

      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.strokeRect(box.x, box.y, box.w, box.h);

      // Corner ticks & concise monospace tag
      const tag =
        box.label.startsWith('P1 ') || box.label.startsWith('DUMMY ')
          ? box.label.replace('DUMMY ', 'DMY ')
          : `${box.owner === 'player' ? 'P1' : 'DMY'} ${box.label}`;
      const tagW = Math.min(box.w + 48, tag.length * 6.2 + 8);
      const tagY = Math.max(24, box.y - 15);
      ctx.fillStyle = isHurtbox ? 'rgba(5, 46, 22, 0.85)' : 'rgba(69, 10, 10, 0.88)';
      ctx.fillRect(box.x, tagY, tagW, 14);
      ctx.fillStyle = isHurtbox ? '#86EFAC' : '#FCA5A5';
      ctx.fillText(tag, box.x + 4, tagY + 2);
    }

    ctx.restore();
  }

  private drawRealManGroundRing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    worldTime: number
  ): void {
    const pulse = 0.78 + Math.sin(worldTime * 8.5) * 0.22;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(250, 204, 21, ${(0.58 * pulse).toFixed(2)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 34 * (0.94 + pulse * 0.08), 8.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(254, 240, 138, ${(0.42 * pulse).toFixed(2)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 46, 11.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private pushRealManJointSample(trail: RealManJointTrail, x: number, y: number): void {
    const slot = trail.points[trail.head];
    slot.x = x;
    slot.y = y;
    slot.active = true;
    trail.head = (trail.head + 1) % REALMAN_TRAIL_CAPACITY;
    if (trail.count < REALMAN_TRAIL_CAPACITY) {
      trail.count++;
    }
  }

  private clearRealManJointTrail(trail: RealManJointTrail): void {
    trail.head = 0;
    trail.count = 0;
    for (let i = 0; i < REALMAN_TRAIL_CAPACITY; i++) {
      trail.points[i].active = false;
    }
  }

  private drawRealManJointRibbon(
    ctx: CanvasRenderingContext2D,
    trail: RealManJointTrail,
    maxHalfW: number,
    outerRgb: string,
    coreRgb: string,
    intensity: number
  ): void {
    if (trail.count < 3 || intensity <= 0.05) return;
    // Measure total path travel so stationary poses stay crystal clean
    const oldestIdx = (trail.head - trail.count + REALMAN_TRAIL_CAPACITY) % REALMAN_TRAIL_CAPACITY;
    const newestIdx = (trail.head - 1 + REALMAN_TRAIL_CAPACITY) % REALMAN_TRAIL_CAPACITY;
    const prevIdx = (trail.head - 2 + REALMAN_TRAIL_CAPACITY) % REALMAN_TRAIL_CAPACITY;
    const newest = trail.points[newestIdx];
    const prev = trail.points[prevIdx];
    const stepSpeed = Math.hypot(newest.x - prev.x, newest.y - prev.y);
    const totalSpan = Math.hypot(newest.x - trail.points[oldestIdx].x, newest.y - trail.points[oldestIdx].y);
    if (stepSpeed < 3.2 && totalSpan < 14) return;

    const speedGain = Math.min(1, Math.max(stepSpeed / 18, totalSpan / 58)) * intensity;
    if (speedGain <= 0.08) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Tapered multi-segment alpha-fading anime ribbon (needle-sharp tail -> luminous anchor tip)
    for (let s = 1; s < trail.count; s++) {
      const i0 = (oldestIdx + s - 1) % REALMAN_TRAIL_CAPACITY;
      const i1 = (oldestIdx + s) % REALMAN_TRAIL_CAPACITY;
      const p0 = trail.points[i0];
      const p1 = trail.points[i1];
      const t = s / (trail.count - 1);
      const ease = t * t;
      const segW = Math.max(0.8, maxHalfW * 2 * ease);

      ctx.strokeStyle = `rgba(${outerRgb}, ${(0.48 * ease * speedGain).toFixed(3)})`;
      ctx.lineWidth = segW;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      if (t > 0.35) {
        ctx.strokeStyle = `rgba(${coreRgb}, ${(0.78 * ease * speedGain).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.6, segW * 0.36);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    }

    // Crisp velocity-bowed motion-smear wedge strictly anchored to live joint during snap acceleration
    if (stepSpeed >= 12 && trail.count >= 4) {
      const pBack = trail.points[(trail.head - 3 + REALMAN_TRAIL_CAPACITY) % REALMAN_TRAIL_CAPACITY];
      const dx = newest.x - pBack.x;
      const dy = newest.y - pBack.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len;
      const py = dx / len;
      const w = maxHalfW * (1.25 + Math.min(0.8, stepSpeed * 0.02));
      ctx.fillStyle = `rgba(${outerRgb}, ${(0.34 * speedGain).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(pBack.x, pBack.y);
      ctx.quadraticCurveTo((pBack.x + newest.x) * 0.5 + px * w, (pBack.y + newest.y) * 0.5 + py * w, newest.x, newest.y);
      ctx.quadraticCurveTo((pBack.x + newest.x) * 0.5 - px * w * 0.45, (pBack.y + newest.y) * 0.5 - py * w * 0.45, pBack.x, pBack.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private updateAndDrawRealManLimbTrails(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    pose: SkeletonPose,
    isTransformed: boolean,
    worldTime: number
  ): void {
    const slotKey = fighter.slot === 'player' ? 'player' : 'opponent';
    const slot = this.realManTrails[slotKey];

    // Reset ring buffer cleanly on arena reset, rewind, or teleport
    const anchorJump = Math.hypot(pose.hip.x - slot.lastAnchorX, pose.hip.y - slot.lastAnchorY);
    if (slot.lastWorldTime < 0 || worldTime < slot.lastWorldTime || anchorJump > 185) {
      this.clearRealManJointTrail(slot.handR);
      this.clearRealManJointTrail(slot.handL);
      this.clearRealManJointTrail(slot.footR);
      this.clearRealManJointTrail(slot.footL);
      slot.lastWorldTime = -1;
    }

    // Record live pose coordinates once per simulation tick advance (freezes cleanly during hitstop!)
    if (worldTime > slot.lastWorldTime + 0.0005 || slot.lastWorldTime < 0) {
      this.pushRealManJointSample(slot.handR, pose.handR.x, pose.handR.y);
      this.pushRealManJointSample(slot.handL, pose.handL.x, pose.handL.y);
      this.pushRealManJointSample(slot.footR, pose.footR.x, pose.footR.y);
      this.pushRealManJointSample(slot.footL, pose.footL.x, pose.footL.y);
      slot.lastWorldTime = worldTime;
      slot.lastAnchorX = pose.hip.x;
      slot.lastAnchorY = pose.hip.y;
    }

    const act = fighter.action;
    const isM1Strike =
      act === 'attack1' || act === 'attack2' || act === 'attack3' || act === 'attack4';
    const isGold =
      isM1Strike || isTransformed || fighter.realManFreshHair || fighter.realManCounterArmed || fighter.realManGlarePull;
    const outerRgb = isGold ? '250, 204, 21' : '226, 232, 240';
    const coreRgb = isGold ? '255, 251, 224' : '255, 255, 255';

    const handRWeight =
      act === 'attack1' || act === 'attack3' || act === 'attack4' || act === 'skill1' || act === 'skill2' || act === 'subskill'
        ? 1.0
        : 0.32;
    const handLWeight = act === 'attack3' || act === 'attack4' || act === 'skill2' || act === 'dash' ? 0.88 : 0.24;
    const footRWeight =
      act === 'attack2' || act === 'attack3' || act === 'attack4' || act === 'skill1' || act === 'dash'
        ? 1.0
        : 0.28;
    const footLWeight = act === 'attack4' || act === 'dash' ? 0.85 : 0.22;

    const kickBoost = act === 'attack4' ? 1.32 : act === 'attack2' ? 1.18 : 1.0;
    this.drawRealManJointRibbon(ctx, slot.handR, isGold ? 6.4 : 5.2, outerRgb, coreRgb, handRWeight);
    this.drawRealManJointRibbon(ctx, slot.handL, isGold ? 5.2 : 4.4, outerRgb, coreRgb, handLWeight);
    this.drawRealManJointRibbon(ctx, slot.footR, (isGold ? 6.6 : 5.4) * kickBoost, outerRgb, coreRgb, footRWeight);
    this.drawRealManJointRibbon(ctx, slot.footL, isGold ? 5.4 : 4.5, outerRgb, coreRgb, footLWeight);
  }

  private drawHoneycombSandal(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    scale = 1,
    facing: 1 | -1 = 1,
    spinBlur = 0
  ): void {
    // Classic golden-yellow ergonomic honeycomb sandal matching user's reference photo:
    // contoured sole with arch cutout & upturned front toe lip, wide curved strap, side vent cutout & dense honeycomb perforations
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale * facing, scale);

    if (spinBlur > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(250, 204, 21, ${(0.52 * spinBlur).toFixed(2)})`;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -1, 13.2, -Math.PI * 0.72, -Math.PI * 0.05);
      ctx.stroke();
      ctx.strokeStyle = `rgba(254, 249, 195, ${(0.65 * spinBlur).toFixed(2)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -1, 10.6, Math.PI * 0.25, Math.PI * 0.88);
      ctx.stroke();
      ctx.restore();
    }

    // 1. Underside contoured sole shadow + arch cutout
    ctx.fillStyle = '#A16207';
    ctx.strokeStyle = '#713F12';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-9.4, 0.2);
    ctx.quadraticCurveTo(-9.8, 3.6, -6.2, 3.6);
    ctx.lineTo(-2.8, 3.6);
    // Ergonomic arch cutout underneath midsole
    ctx.quadraticCurveTo(-1.0, 2.1, 1.2, 3.3);
    ctx.quadraticCurveTo(6.2, 3.3, 9.6, 0.8);
    ctx.quadraticCurveTo(10.6, -0.5, 9.5, -1.7);
    ctx.lineTo(-8.8, -1.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 2. Classic golden-yellow contoured midsole & upturned front toe lip
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#854D0E';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-9.2, -1.6);
    ctx.quadraticCurveTo(-3.2, -1.2, 3.6, -1.2);
    ctx.quadraticCurveTo(7.4, -1.2, 9.8, -2.5);
    ctx.quadraticCurveTo(10.4, -0.6, 8.8, 0.8);
    ctx.quadraticCurveTo(4.2, 1.8, -0.8, 1.4);
    ctx.quadraticCurveTo(-4.8, 1.8, -8.8, 1.2);
    ctx.quadraticCurveTo(-9.8, -0.1, -9.2, -1.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Footbed top rim highlight
    ctx.strokeStyle = '#FEF9C3';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-8.2, -1.3);
    ctx.quadraticCurveTo(-4.2, -1.1, -1.8, -1.1);
    ctx.stroke();

    // 3. Wide curved ergonomic honeycomb upper strap
    ctx.fillStyle = '#FDE047';
    ctx.strokeStyle = '#854D0E';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-2.6, -1.0);
    ctx.quadraticCurveTo(-0.8, -6.4, 2.2, -6.2);
    ctx.quadraticCurveTo(5.6, -5.8, 7.6, -1.4);
    ctx.quadraticCurveTo(2.4, -0.8, -2.6, -1.0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Top specular crest highlight along strap
    ctx.strokeStyle = '#FEF9C3';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(0.2, -5.1);
    ctx.quadraticCurveTo(2.8, -5.6, 5.2, -4.3);
    ctx.stroke();

    // Iconic curved side arch cutout vent on strap (from reference photo)
    ctx.fillStyle = '#713F12';
    ctx.beginPath();
    ctx.ellipse(2.3, -2.5, 0.95, 1.85, -0.38, 0, Math.PI * 2);
    ctx.fill();

    // Dense staggered 2-row honeycomb ventilation holes across strap
    ctx.fillStyle = '#854D0E';
    ctx.beginPath();
    // Upper row
    ctx.arc(-0.4, -4.1, 0.62, 0, Math.PI * 2);
    ctx.arc(1.2, -4.7, 0.62, 0, Math.PI * 2);
    ctx.arc(3.0, -4.7, 0.62, 0, Math.PI * 2);
    ctx.arc(4.7, -4.1, 0.62, 0, Math.PI * 2);
    // Lower row
    ctx.arc(-1.0, -2.6, 0.62, 0, Math.PI * 2);
    ctx.arc(0.5, -2.9, 0.62, 0, Math.PI * 2);
    ctx.arc(4.1, -2.7, 0.62, 0, Math.PI * 2);
    ctx.arc(5.8, -2.4, 0.62, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawGoldenPocketComb(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    scale = 1
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    // Curved beveled metallic gold spine
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-11, -1.6);
    ctx.quadraticCurveTo(0, -3.6, 11, -1.6);
    ctx.quadraticCurveTo(11.6, 0.2, 10.6, 1.2);
    ctx.lineTo(-10.6, 1.2);
    ctx.quadraticCurveTo(-11.6, 0.2, -11, -1.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Specular metallic highlight ridge along spine
    ctx.strokeStyle = '#FEF9C3';
    ctx.lineWidth = 1.05;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8.5, -1.2);
    ctx.quadraticCurveTo(0, -2.4, 8.5, -1.2);
    ctx.stroke();

    // 9 fine tapered golden comb teeth
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (let ti = -8.8; ti <= 8.8; ti += 2.2) {
      ctx.moveTo(ti, 1.2);
      ctx.lineTo(ti, 6.4);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawPlasticStreetStool(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    color: 'red' | 'blue',
    scale = 1
  ): void {
    const main = color === 'red' ? '#DC2626' : '#2563EB';
    const top = color === 'red' ? '#EF4444' : '#3B82F6';
    const dark = color === 'red' ? '#7F1D1D' : '#1E3A8A';
    const highlight = color === 'red' ? '#FCA5A5' : '#93C5FD';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    // Molded single-piece stackable plastic body with iconic arched side cutout between legs
    ctx.fillStyle = main;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-14.5, -10.5);
    ctx.quadraticCurveTo(-16.2, 2.5, -17.5, 15.5);
    ctx.lineTo(-11.4, 15.5);
    ctx.quadraticCurveTo(-10.2, 3.0, -7.2, -1.2);
    ctx.quadraticCurveTo(0, -5.2, 7.2, -1.2);
    ctx.quadraticCurveTo(10.2, 3.0, 11.4, 15.5);
    ctx.lineTo(17.5, 15.5);
    ctx.quadraticCurveTo(16.2, 2.5, 14.5, -10.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner molded structural rib + subtle plastic sheen on left leg
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-11.5, 4.5);
    ctx.quadraticCurveTo(0, 2.5, 11.5, 4.5);
    ctx.stroke();
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-13.8, -6.5);
    ctx.lineTo(-15.2, 12.2);
    ctx.stroke();

    // Rounded beveled molded seat top with rim highlight & iconic center finger-hole
    ctx.fillStyle = top;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.55;
    ctx.beginPath();
    ctx.roundRect(-16.6, -15.6, 33.2, 8.2, 3.4);
    ctx.fill();
    ctx.stroke();

    // Specular rim highlight + recessed center oval finger-hole
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-13.0, -13.9);
    ctx.lineTo(13.0, -13.9);
    ctx.stroke();
    ctx.fillStyle = '#09090B';
    ctx.strokeStyle = dark;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(0, -11.4, 3.4, 1.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawRealManPropsWorld(ctx: CanvasRenderingContext2D, sim: DojoSimulation): void {
    const fighters = [sim.player, sim.dummy];

    // 0. Per-fighter Celebrity Status Tags (Flashed, Aura Walk 60s, Cancelled on "Z" 20s, Dogpile)
    for (const f of fighters) {
      const pose = f.slot === 'player' ? sim.playerPose : sim.dummyPose;
      if (f.flashGlareStunTimer > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const sp = 0.65 + Math.sin(sim.worldTime * 22) * 0.35;
        ctx.strokeStyle = `rgba(254, 240, 138, ${sp.toFixed(2)})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.ellipse(pose.head.x, pose.head.y - 18, 16, 5.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (f.auraWalkDebuffTimer > 0 || f.cancelledZDebuffTimer > 0) {
        ctx.save();
        const isZ = f.cancelledZDebuffTimer > 0;
        const label = isZ
          ? `CANCELLED ON "Z" ${Math.ceil(f.cancelledZDebuffTimer)}s`
          : `INTIMIDATED ${Math.ceil(f.auraWalkDebuffTimer)}s`;
        ctx.translate(pose.head.x, pose.head.y - 32);
        ctx.font = 'italic 900 12px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.4;
        ctx.strokeStyle = '#09090B';
        ctx.strokeText(label, 0, 0);
        ctx.fillStyle = isZ ? '#FB7185' : '#FACC15';
        ctx.fillText(label, 0, 0);
        ctx.restore();
      }
    }

    // 1. Advancing Sunglasses Glare & Lens-Anchored DSLR Paparazzi Flash Beams (> FLASH GLARE & > PAPARAZZI BARRAGE)
    for (let i = 0; i < sim.realManGlareCones.length; i++) {
      const gc = sim.realManGlareCones[i];
      if (!gc.active) continue;
      const frac = Math.min(1, gc.life / Math.max(0.01, gc.maxLife));
      const len = Math.max(22, gc.wavefront);
      const isPaparazzi = gc.kind === 'paparazzi';
      const spreadY = isPaparazzi ? 46 * (len / Math.max(120, gc.range)) + 14 : 84 * (len / Math.max(120, gc.range)) + 18;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(gc.x, gc.y);
      ctx.scale(gc.facing, 1);
      ctx.rotate(gc.beamAngle);

      // Soft blinding flash cone shooting strictly from (gc.x, gc.y) lens/sunglasses origin
      ctx.fillStyle = isPaparazzi
        ? `rgba(255, 253, 232, ${(0.36 * frac).toFixed(3)})`
        : `rgba(254, 249, 195, ${(0.34 * frac).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, -spreadY);
      ctx.lineTo(len, spreadY);
      ctx.closePath();
      ctx.fill();

      // Razor golden-white outer flash rails
      ctx.strokeStyle = `rgba(250, 204, 21, ${(0.9 * frac).toFixed(3)})`;
      ctx.lineWidth = isPaparazzi ? 2.6 : 3.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, -spreadY * 0.68);
      ctx.moveTo(0, 0);
      ctx.lineTo(len, spreadY * 0.68);
      ctx.stroke();

      // High-intensity blinding white central beam core + wavefront flash cap
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.96 * frac).toFixed(3)})`;
      ctx.lineWidth = isPaparazzi ? 4.4 : 4.0;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len * 0.96, 0);
      ctx.stroke();

      // Lens muzzle flare ring strictly anchored at (0, 0) = (lensX, lensY)
      if (isPaparazzi) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.95 * frac).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(0, 0, 7.5 + (1 - frac) * 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(250, 204, 21, ${(0.88 * frac).toFixed(2)})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(0, 0, 14 + (1 - frac) * 10, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Spinning Rectangular Sunglasses Disc Projectiles (> SELFIE BEATDOWN & Chain 1+2 Sky Flick)
    for (let i = 0; i < sim.realManGlassesDiscs.length; i++) {
      const gd = sim.realManGlassesDiscs[i];
      if (!gd.active) continue;
      ctx.save();
      ctx.translate(gd.x, gd.y);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = gd.empoweredLambo ? 'rgba(250, 204, 21, 0.92)' : 'rgba(226, 232, 240, 0.78)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, 15.5, gd.angle, gd.angle + Math.PI * 1.35);
      ctx.stroke();
      ctx.restore();

      ctx.rotate(gd.angle);
      ctx.fillStyle = '#030305';
      ctx.strokeStyle = gd.empoweredLambo ? '#FACC15' : '#F8FAFC';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-10.5, -4.4, 21.0, 8.8, 2.2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.moveTo(-4, -3.8);
      ctx.lineTo(-1, -3.8);
      ctx.lineTo(-4.5, 3.8);
      ctx.lineTo(-7.5, 3.8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 3. Matte-Obsidian & Metallic-Gold Lamborghini Aventador SVJ (Chain 2+1 & Ult S1 Stampede)
    if (sim.realManLambo.active) {
      this.drawRealManLambo(ctx, sim.realManLambo, sim.worldTime);
    }

    // 4. Pooled Stickman Fan Crowds (Paparazzi, Red-Carpet Premiere, Stampede, Dogpile)
    for (let i = 0; i < sim.realManFans.length; i++) {
      const fn = sim.realManFans[i];
      if (!fn.active) continue;
      this.drawRealManFanAgent(ctx, fn, sim.worldTime);
    }

    // 5. World-Space Dark-Red "Z" Viral Backlash Shockwave slamming onto victim (Phase 4)
    if (sim.realManZFeed.active && sim.realManZFeed.phase === 'arena_backlash') {
      const zf = sim.realManZFeed;
      const tx = zf.targetHeadX;
      const ty = zf.targetHeadY + 18;
      const p = Math.max(0, Math.min(1, zf.backlashWaveProgress));
      const inv = 1 - p;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Converging dark-red digital backlash shockwave ring slamming onto victim
      const radius = 28 + inv * 195;
      ctx.strokeStyle = `rgba(220, 38, 38, ${(0.45 + p * 0.52).toFixed(2)})`;
      ctx.lineWidth = 4.5 + p * 6.5;
      ctx.beginPath();
      ctx.arc(tx, ty, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(254, 202, 202, ${(0.35 + p * 0.55).toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(12, radius * 0.64), 0, Math.PI * 2);
      ctx.stroke();

      // Orbiting angry "Z" icons slamming inward toward victim hurtbox!
      ctx.font = 'italic 900 22px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2 + p * 1.45;
        const dist = 20 + inv * 175;
        const ix = tx + Math.cos(ang) * dist;
        const iy = ty + Math.sin(ang) * dist * 0.72;
        ctx.fillStyle = k % 2 === 0 ? '#EF4444' : '#FACC15';
        ctx.fillText(k % 3 === 0 ? '😡' : 'Z', ix, iy);
      }

      if (p >= 0.82) {
        const flashA = Math.min(1, (p - 0.82) / 0.18);
        ctx.fillStyle = `rgba(239, 68, 68, ${(0.45 * flashA).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(tx, ty, 78 * flashA, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. World-Space Sweeping Red Sniper Laser Beam, Crosshair (`🎯`) & "BOOM!" Execution (Enhanced Ult S2)
    if (sim.realManZFeed.active && (sim.realManZFeed.laserLockActive || sim.realManZFeed.phase === 'sniper_boom')) {
      const zf = sim.realManZFeed;
      const headX = zf.targetHeadX;
      const headY = zf.targetHeadY;
      const sweep = Math.max(0, Math.min(1, zf.laserSweepProgress));
      const sweepEase = 1 - Math.pow(1 - sweep, 3);
      // Sweep cleanly from offset across the arena onto the opponent's live head, then lock dead-center for 0.6s!
      const tx = headX + (1 - sweepEase) * -210;
      const ty = headY + (1 - sweepEase) * -125 + Math.sin(sweepEase * Math.PI) * 32;
      const lockFrac = Math.max(0, Math.min(1, zf.laserLockTimer / 0.6));
      const pulse = 0.76 + Math.sin(sim.worldTime * 34) * 0.24;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (zf.phase === 'sniper_boom') {
        const boomFade = Math.max(0, 1 - zf.phaseTimer / 0.55);
        // Blazing crimson-white sniper bullet tracer slamming straight through victim's head
        ctx.strokeStyle = `rgba(239, 68, 68, ${(0.95 * boomFade).toFixed(2)})`;
        ctx.lineWidth = 10 * boomFade + 2;
        ctx.beginPath();
        ctx.moveTo(headX + 560, headY - 420);
        ctx.lineTo(headX - 80, headY + 60);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.98 * boomFade).toFixed(2)})`;
        ctx.lineWidth = 4 * boomFade + 1;
        ctx.beginPath();
        ctx.moveTo(headX + 560, headY - 420);
        ctx.lineTo(headX, headY);
        ctx.stroke();

        // Comic-impact "BOOM!" callout burst above victim head!
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(1, boomFade * 1.6);
        const popScale = 1 + (1 - boomFade) * 0.22;
        ctx.translate(headX, headY - 62);
        ctx.scale(popScale, popScale);
        ctx.font = 'italic 900 42px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#09090B';
        ctx.strokeText('BOOM!', 0, 0);
        ctx.fillStyle = '#EF4444';
        ctx.fillText('BOOM!', 0, 0);
        ctx.fillStyle = '#FEF08A';
        ctx.fillText('BOOM!', -1.5, -1.5);
      } else {
        // Sweeping & locking razor red sniper laser descending from distant upper-right rooftop
        ctx.strokeStyle = `rgba(239, 68, 68, ${(0.62 * pulse).toFixed(3)})`;
        ctx.lineWidth = 1.8 + lockFrac * 1.1;
        ctx.beginPath();
        ctx.moveTo(headX + 540, headY - 420);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        // Tightening concentric red sniper scope rings + crosshair ticks
        const outerR = 30 - lockFrac * 12 + pulse * 2.5;
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(tx, ty, outerR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(254, 202, 202, 0.92)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(tx, ty, 9.5, 0, Math.PI * 2);
        ctx.moveTo(tx - outerR - 8, ty);
        ctx.lineTo(tx - 11, ty);
        ctx.moveTo(tx + 11, ty);
        ctx.lineTo(tx + outerR + 8, ty);
        ctx.moveTo(tx, ty - outerR - 8);
        ctx.lineTo(tx, ty - 11);
        ctx.moveTo(tx, ty + 11);
        ctx.lineTo(tx, ty + outerR + 8);
        ctx.stroke();

        // Blazing red laser dot core locked on forehead
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(tx, ty, 4.4 + lockFrac * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(tx, ty, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawRealManLambo(
    ctx: CanvasRenderingContext2D,
    car: RealManLamboVfx,
    worldTime: number
  ): void {
    const f = car.facing;
    const speedRatio = Math.min(1, Math.abs(car.vx) / 1100);
    const open = Math.max(0, Math.min(1, car.doorOpen));

    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.scale(f, 1);

    // 1. Grounded underbody shadow ellipse
    ctx.fillStyle = 'rgba(2, 4, 9, 0.65)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 118, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Headlight beam cone slicing forward across the dojo floor
    if (car.headlights > 0.1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(254, 249, 195, 0.22)';
      ctx.beginPath();
      ctx.moveTo(104, -19);
      ctx.lineTo(295, -56);
      ctx.lineTo(295, 4);
      ctx.lineTo(104, -12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 3. Exhaust blue-gold V12 backfire flame when accelerating!
    if (speedRatio > 0.22) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flameLen = 28 + speedRatio * 44 + Math.sin(worldTime * 48) * 10;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.78)';
      ctx.beginPath();
      ctx.moveTo(-104, -14);
      ctx.lineTo(-104 - flameLen, -18);
      ctx.lineTo(-104 - flameLen * 0.6, -11);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.beginPath();
      ctx.moveTo(-104, -14);
      ctx.lineTo(-104 - flameLen * 0.55, -16);
      ctx.lineTo(-104 - flameLen * 0.3, -12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 4. Elevated Carbon-Fiber Aventador SVJ Rear Wing Spoiler
    ctx.fillStyle = '#090C12';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.4;
    // Wing struts
    ctx.fillRect(-98, -46, 5, 16);
    ctx.fillRect(-84, -46, 4, 15);
    // Wing blade + gold endplate
    ctx.beginPath();
    ctx.moveTo(-110, -49);
    ctx.lineTo(-76, -45);
    ctx.lineTo(-78, -41);
    ctx.lineTo(-112, -45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 5. Matte-Obsidian Sculpted Wedge Aventador SVJ Monocoque Body
    ctx.fillStyle = '#0B0E16';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-108, -11); // Rear diffuser base
    ctx.lineTo(-104, -31); // Rear deck edge
    ctx.lineTo(-68, -37); // Rear haunch shoulder
    ctx.lineTo(-34, -54); // Fastback louvered roofline
    ctx.lineTo(8, -54); // Cabin roof apex
    ctx.lineTo(44, -36); // Steep windshield base
    ctx.lineTo(94, -24); // Sharp downward Aventador hood
    ctx.lineTo(112, -13); // Aggressive front splitter nose
    ctx.lineTo(108, -7); // Splitter lip
    ctx.lineTo(-106, -7); // Low carbon side-skirt bottom
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 6. Upper metallic sheen facet along hood & roof
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.moveTo(-34, -52);
    ctx.lineTo(7, -52);
    ctx.lineTo(42, -35);
    ctx.lineTo(92, -23);
    ctx.lineTo(40, -31);
    ctx.lineTo(4, -47);
    ctx.closePath();
    ctx.fill();

    // 7. Signature Metallic Gold SVJ Aero Trim, Side Air Intake & Gold "SVJ" Fender Accent!
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    // Lower carbon splitter + rocker panel gold pinstripe
    ctx.moveTo(-102, -8.5);
    ctx.lineTo(107, -8.5);
    // Razor character crease rising from front fender into rear intake
    ctx.moveTo(86, -21);
    ctx.lineTo(26, -28);
    ctx.lineTo(-36, -25);
    ctx.lineTo(-64, -35);
    ctx.stroke();

    // Angular sculpted side air-intake scoop
    ctx.fillStyle = '#030407';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-26, -20);
    ctx.lineTo(-50, -33);
    ctx.lineTo(-54, -14);
    ctx.lineTo(-22, -13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 8. Cockpit Interior Glow when Scissor Door Opens + Tinted Windshield
    if (open > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(250, 204, 21, ${(0.42 * open).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(24, -37);
      ctx.lineTo(4, -52);
      ctx.lineTo(-26, -51);
      ctx.lineTo(-22, -32);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Windshield glass
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(41, -37);
    ctx.lineTo(7, -52);
    ctx.lineTo(-2, -52);
    ctx.lineTo(24, -36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Side Scissor Door + Window (pivots smoothly UPWARD around A-pillar hinge when car.doorOpen > 0!)
    ctx.save();
    ctx.translate(22, -35);
    ctx.rotate(open * 0.92);
    ctx.fillStyle = '#141926';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-18, -16);
    ctx.lineTo(-48, -15);
    ctx.lineTo(-46, 2);
    ctx.lineTo(-42, 18);
    ctx.lineTo(-2, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Door side window glass
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.moveTo(-4, -2);
    ctx.lineTo(-18, -13);
    ctx.lineTo(-42, -12);
    ctx.lineTo(-38, -2);
    ctx.closePath();
    ctx.fill();
    // Diagonal glass reflection
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-26, -12);
    ctx.lineTo(-32, -3);
    ctx.stroke();
    ctx.restore();

    // 9. Signature Glowing Y-Shaped Aventador Headlight & Crimson Rear Taillight
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(104, -19);
    ctx.lineTo(92, -23);
    ctx.lineTo(84, -26);
    ctx.moveTo(92, -23);
    ctx.lineTo(86, -19);
    ctx.stroke();
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(106, -18);
    ctx.lineTo(82, -25);
    ctx.stroke();
    // Crimson Y-taillight
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-104, -26);
    ctx.lineTo(-93, -29);
    ctx.stroke();
    ctx.restore();

    // Front golden crest badge on nose
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(107, -15, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // 10. Spinning Multi-Spoke Obsidian Forged Alloy Wheels with Metallic Gold Brake Calipers
    const drawSvjWheel = (wx: number, wy: number, r: number) => {
      ctx.fillStyle = '#020305';
      ctx.beginPath();
      ctx.arc(wx, wy, r + 3.5, Math.PI, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090A0F';
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(wx, wy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(wx - 4.5, wy - 2.5, 4.4, -0.7, 1.1);
      ctx.lineTo(wx - 2.5, wy);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(car.wheelAngle);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.6;
      for (let sp = 0; sp < 7; sp++) {
        const a = (sp / 7) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (r - 3.2), Math.sin(a) * (r - 3.2));
        ctx.stroke();
      }
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, r - 3.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(0, 0, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawSvjWheel(68, -16, 17.5);
    drawSvjWheel(-66, -17, 18.5);

    ctx.restore();
  }

  private drawRealManFanAgent(
    ctx: CanvasRenderingContext2D,
    fn: RealManFanAgentVfx,
    worldTime: number
  ): void {
    const s = fn.scale;
    const f = fn.facing;
    const isMoving = Math.abs(fn.vx) > 25;
    const stride = isMoving ? Math.sin(fn.stridePhase) : 0;
    const bob = isMoving ? Math.abs(Math.cos(fn.stridePhase)) * 3.2 : Math.sin(worldTime * 5 + fn.x * 0.04) * 1.1;

    ctx.save();
    ctx.translate(fn.x, fn.y - bob);
    ctx.scale(s, s);
    ctx.globalAlpha = Math.min(1, fn.life / 0.22);

    const hipY = -36;
    const neckY = -66;
    const headY = -78;
    const lean = isMoving ? f * 7.5 : f * 2.0;

    // Curved Alan Becker mini-stickman body (crisp slate-black silhouette)
    ctx.strokeStyle = fn.role === 'stampede' || fn.role === 'dogpile' ? '#111827' : '#0F172A';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.lineWidth = 5.2;
    const legSpan = isMoving ? 15 : 8;
    ctx.beginPath();
    ctx.moveTo(0, hipY);
    ctx.quadraticCurveTo(-stride * legSpan * 0.6 + f * 3, hipY + 18, -stride * legSpan, 0);
    ctx.moveTo(0, hipY);
    ctx.quadraticCurveTo(stride * legSpan * 0.6 + f * 3, hipY + 18, stride * legSpan, 0);
    ctx.stroke();

    ctx.lineWidth = 6.0;
    ctx.beginPath();
    ctx.moveTo(0, hipY);
    ctx.quadraticCurveTo(lean * 0.4, (hipY + neckY) * 0.5, lean, neckY);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(lean, headY, 9.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = fn.role === 'stampede' ? '#FACC15' : '#475569';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Arms & Prop (DSLR camera, 3-legged tripod camera, glowing smartphone, or frantic waving fists!)
    const handX = lean + f * (fn.prop === 'none' ? 18 : 16);
    const handY =
      fn.prop === 'phone'
        ? neckY - 8
        : fn.prop === 'dslr' || fn.prop === 'tripod'
          ? neckY + 1
          : neckY - 6 + Math.sin(fn.stridePhase * 2) * 8;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(lean, neckY + 4);
    ctx.quadraticCurveTo(lean + f * 8, neckY + 11, handX, handY);
    ctx.stroke();

    if (fn.prop === 'tripod') {
      const tx = lean + f * 24;
      const ty = neckY + 3;
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(tx, ty + 4);
      ctx.lineTo(tx - 11, 0);
      ctx.moveTo(tx, ty + 4);
      ctx.lineTo(tx + 11, 0);
      ctx.moveTo(tx, ty + 4);
      ctx.lineTo(tx, 0);
      ctx.stroke();

      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(tx - 8, ty - 7, 16, 11, 2.2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(tx + f * 7.5, ty - 1.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (fn.prop === 'dslr') {
      // Detailed DSLR camera body + top pentaprism & flash shoe + protruding telephoto lens anchored at (handX + f * 10.5, handY - 0.5)
      ctx.fillStyle = '#111827';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(handX - 6.5, handY - 5.2, 13.0, 9.8, 2.0);
      ctx.fill();
      ctx.stroke();
      // Top pentaprism & flash hot-shoe
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(handX - 2.6, handY - 7.8, 5.4, 2.8);
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(handX + f * 2.2 - 1.2, handY - 6.4, 2.4, 1.4);
      // Protruding cylindrical telephoto lens barrel extending cleanly to lens tip (handX + f * 10.5)
      const barrelStart = f === 1 ? handX + 5.2 : handX - 10.5;
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(barrelStart, handY - 3.7, 5.4, 6.4, 1.0);
      ctx.fill();
      ctx.stroke();
      // Metallic gold zoom ring
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(handX + f * 8.0, handY - 3.6);
      ctx.lineTo(handX + f * 8.0, handY + 2.6);
      ctx.stroke();
      // Visible front glass lens element strictly at (handX + f * 10.5, handY - 0.5)
      ctx.fillStyle = fn.flashTimer > 0 ? '#FFFFFF' : '#38BDF8';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(handX + f * 10.5, handY - 0.5, 1.8, 2.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (fn.prop === 'phone') {
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(handX - 3.5, handY - 7, 7, 13, 1.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7DD3FC';
      ctx.fillRect(handX - 2.2, handY - 5.2, 4.4, 9.2);
    }

    // Bright White Star-Burst DSLR Camera Flash strictly anchored to front lens (lensX, lensY)!
    if (fn.flashTimer > 0) {
      const ft = Math.min(1, fn.flashTimer / 0.24);
      const fx = fn.prop === 'tripod' ? lean + f * 32.5 : handX + f * 10.5;
      const fy = fn.prop === 'tripod' ? neckY + 1.5 : handY - 0.5;
      const r = 18 + (1 - ft) * 24;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.92 * ft).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(254, 249, 195, ${(0.96 * ft).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(fx - r, fy);
      ctx.lineTo(fx + r, fy);
      ctx.moveTo(fx, fy - r);
      ctx.lineTo(fx, fy + r);
      ctx.moveTo(fx - r * 0.65, fy - r * 0.65);
      ctx.lineTo(fx + r * 0.65, fy + r * 0.65);
      ctx.moveTo(fx + r * 0.65, fy - r * 0.65);
      ctx.lineTo(fx - r * 0.65, fy + r * 0.65);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawRealManCutsceneWorld(
    ctx: CanvasRenderingContext2D,
    actor: FighterState,
    elapsed: number,
    sim: DojoSimulation
  ): void {
    const act1End = COMBAT_TUNING.REALMAN_AWAKENING_ACT1_END;
    const act2End = COMBAT_TUNING.REALMAN_AWAKENING_ACT2_END;

    // Dramatic dark red-carpet premiere backdrop
    const darken = elapsed < act1End ? 0.68 : elapsed < act2End ? 0.8 : 0.84;
    ctx.fillStyle = `rgba(6, 7, 11, ${darken.toFixed(3)})`;
    ctx.fillRect(-440, -240, ARENA.WIDTH + 880, 1200);

    // Overhead Golden-White Red-Carpet Premiere Spotlights sweeping across Real Man!
    if (elapsed >= act1End * 0.65) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const swayL = Math.sin(sim.worldTime * 1.8) * 65;
      const swayR = Math.cos(sim.worldTime * 1.5) * 65;
      ctx.fillStyle = 'rgba(254, 249, 195, 0.14)';
      ctx.beginPath();
      ctx.moveTo(actor.x - 240, -180);
      ctx.lineTo(actor.x - 90 + swayL, ARENA.FLOOR_Y + 12);
      ctx.lineTo(actor.x + 70 + swayL, ARENA.FLOOR_Y + 12);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(250, 204, 21, 0.12)';
      ctx.beginPath();
      ctx.moveTo(actor.x + 240, -180);
      ctx.lineTo(actor.x - 70 + swayR, ARENA.FLOOR_Y + 12);
      ctx.lineTo(actor.x + 90 + swayR, ARENA.FLOOR_Y + 12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Velvet Red Carpet + Golden VIP Stanchion Posts unrolling across the floor in Act II & III!
    if (elapsed >= act1End) {
      const carpetT = Math.min(1, (elapsed - act1End) / 0.45);
      const halfW = 340 * carpetT;
      ctx.save();
      ctx.fillStyle = '#991B1B';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(actor.x - halfW, ARENA.FLOOR_Y + 14);
      ctx.lineTo(actor.x - halfW * 0.88, ARENA.FLOOR_Y - 6);
      ctx.lineTo(actor.x + halfW * 0.88, ARENA.FLOOR_Y - 6);
      ctx.lineTo(actor.x + halfW, ARENA.FLOOR_Y + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Golden VIP stanchion posts + curved red velvet ropes framing both sides
      for (const side of [-1, 1]) {
        const p1x = actor.x + side * 95;
        const p2x = actor.x + side * 215;
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(p1x, ARENA.FLOOR_Y - 4);
        ctx.lineTo(p1x, ARENA.FLOOR_Y - 42);
        ctx.moveTo(p2x, ARENA.FLOOR_Y - 4);
        ctx.lineTo(p2x, ARENA.FLOOR_Y - 42);
        ctx.stroke();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(p1x, ARENA.FLOOR_Y - 44, 4.0, 0, Math.PI * 2);
        ctx.arc(p2x, ARENA.FLOOR_Y - 44, 4.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(p1x, ARENA.FLOOR_Y - 38);
        ctx.quadraticCurveTo((p1x + p2x) * 0.5, ARENA.FLOOR_Y - 18, p2x, ARENA.FLOOR_Y - 38);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Act III (6.2–8.0s): Radiating Golden-White Unbothered GigaChad Rays behind Open Black Blazer!
    if (elapsed >= act2End) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rayCount = 14;
      for (let r = 0; r < rayCount; r++) {
        const ang = (r / rayCount) * Math.PI * 2 + sim.worldTime * 0.45;
        ctx.strokeStyle = r % 2 === 0 ? 'rgba(250, 204, 21, 0.30)' : 'rgba(248, 250, 252, 0.22)';
        ctx.lineWidth = r % 2 === 0 ? 4.2 : 2.0;
        ctx.beginPath();
        ctx.moveTo(actor.x + Math.cos(ang) * 32, actor.y - 54 + Math.sin(ang) * 32);
        ctx.lineTo(actor.x + Math.cos(ang) * 380, actor.y - 54 + Math.sin(ang) * 380);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawRealManCutsceneScreenOverlay(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    elapsed: number,
    exit: number
  ): void {
    const act2End = COMBAT_TUNING.REALMAN_AWAKENING_ACT2_END;
    if (elapsed < act2End) return;

    // Act III Impact Banner: Bold gold-trimmed premiere title "UNBOTHERED GIGACHAD"
    const slamT = Math.min(1, (elapsed - act2End) / 0.18);
    const scalePop = 1.4 - slamT * 0.4;
    const alpha = Math.min(1, slamT * 2.2) * exit;
    const fontSize = Math.round(Math.max(32, Math.min(viewW * 0.068, 86)));

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(viewW * 0.5, viewH * 0.22);
    ctx.scale(scalePop, scalePop);
    ctx.rotate(-0.02);

    const barW = Math.min(viewW * 0.88, fontSize * 11.4);
    ctx.fillStyle = 'rgba(5, 6, 9, 0.9)';
    ctx.fillRect(-barW * 0.5, -fontSize * 0.68, barW, fontSize * 1.36);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(-barW * 0.5, -fontSize * 0.68, barW, 3);
    ctx.fillRect(-barW * 0.5, fontSize * 0.68 - 3, barW, 3);

    ctx.font = `italic 900 ${fontSize}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#050507';
    ctx.strokeText('UNBOTHERED GIGACHAD', 0, 2);
    ctx.fillStyle = '#FACC15';
    ctx.fillText('UNBOTHERED GIGACHAD', 0, 2);
    ctx.restore();
  }

  private drawRealManZFeedOverlay(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    sim: DojoSimulation
  ): void {
    const zf = sim.realManZFeed;
    // Full-screen interactive "Z" social media viewport ONLY during Phases 2 & 3 (never overlaps HUD or arena combat!)
    if (!zf.fullscreenActive) return;

    const enter = Math.min(1, zf.timer / 0.16);
    const isSlowMo = zf.phase === 'slowmo_bounty';
    const isCursorPhase = zf.phase === 'cursor_tap';
    const isCommentsOpen = zf.phase === 'comment_scroll' || isSlowMo;
    const victimProfile = getFighterProfile(zf.victimFighterId);

    ctx.save();
    ctx.globalAlpha = enter;

    // 1. Sleek Full-Screen Dark-Mode Cinema Backdrop
    ctx.fillStyle = isSlowMo ? 'rgba(12, 4, 7, 0.96)' : 'rgba(5, 7, 11, 0.94)';
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle dark-mode ambient edge bands flanking the centered "Z" viewport
    const cardW = Math.min(540, Math.max(320, Math.round(viewW * 0.56)));
    const cardH = Math.min(viewH - 32, 690);
    const cardX = Math.round((viewW - cardW) * 0.5);
    const cardY = Math.round((viewH - cardH) * 0.5);
    const padX = Math.max(16, Math.round(cardW * 0.045));
    const innerW = cardW - padX * 2;

    // Centered Dark-Mode "Z" App Shell Frame
    ctx.fillStyle = '#090B10';
    ctx.strokeStyle = isSlowMo ? '#EF4444' : 'rgba(250, 204, 21, 0.55)';
    ctx.lineWidth = isSlowMo ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 16);
    ctx.fill();
    ctx.stroke();

    // Clip all internal feed content strictly inside the centered "Z" viewport (zero text overflow!)
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cardX + 1, cardY + 1, cardW - 2, cardH - 2, 15);
    ctx.clip();

    // 2. Sticky Top "Z" Navigation Header (54px)
    const headerH = 54;
    ctx.fillStyle = '#0E121B';
    ctx.fillRect(cardX, cardY, cardW, headerH);
    ctx.strokeStyle = isSlowMo ? 'rgba(239, 68, 68, 0.4)' : 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cardX, cardY + headerH);
    ctx.lineTo(cardX + cardW, cardY + headerH);
    ctx.stroke();

    // Iconic bold italic "Z" brand mark
    ctx.font = 'italic 900 30px "Barlow Condensed", sans-serif';
    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Z', cardX + padX, cardY + 28);

    // Tab labels
    ctx.font = '700 13px sans-serif';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText('For You', cardX + padX + 38, cardY + 27);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(cardX + padX + 38, cardY + headerH - 3, 46, 3);

    // Right status indicator
    ctx.font = '800 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = isSlowMo ? '#F87171' : '#FACC15';
    ctx.fillText(
      isSlowMo ? '● DARK WEB · 0.2x SLOW-MO' : '● TRENDING #1 · VIRAL',
      cardX + cardW - padX,
      cardY + 28
    );

    // 3. Scrollable Feed Body Region (clipped below sticky header)
    const bodyTop = cardY + headerH + 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cardX + 2, bodyTop, cardW - 4, cardH - headerH - 4);
    ctx.clip();

    // Unified single-axis feed scroll (zero overlap possible between post, header, and replies!):
    // - feed_scroll (0..1.25s): rapidly scrolls past 3 blurred dummy posts before braking cleanly onto @RealMan's post
    // - cursor_tap (1.25..1.95s): holds @RealMan's post steady while cursor taps Comment button
    // - comment_scroll (1.95..3.20s / 2.85s): scrolls post + expanded replies smoothly upward together
    // - slowmo_bounty (2.85..4.60s): brakes to 0.2x slow-motion centering @Anonymous_99's crimson hitman comment!
    let postTopY = bodyTop + 14;

    if (zf.phase === 'feed_scroll') {
      const t = Math.max(0, Math.min(1, zf.phaseTimer / 1.12));
      const easeBrake = 1 - Math.pow(1 - t, 4);
      // Starts 480px below and rockets upward into locked top position!
      postTopY = bodyTop + 14 + (1 - easeBrake) * 480;
    } else if (zf.phase === 'comment_scroll') {
      const maxT = zf.isSniperEnhanced ? 0.9 : 1.25;
      const t = Math.max(0, Math.min(1, zf.phaseTimer / maxT));
      const scrollEase = 1 - Math.pow(1 - t, 2.2);
      postTopY = bodyTop + 14 - scrollEase * (zf.isSniperEnhanced ? 240 : 210);
    } else if (isSlowMo) {
      const t = Math.max(0, Math.min(1, zf.phaseTimer / 1.75));
      // Dramatic 0.2x slow-motion crawl easing dead-center onto @Anonymous_99!
      const slowCrawl = 1 - Math.pow(1 - t, 2.6);
      postTopY = bodyTop + 14 - 240 - slowCrawl * 112;
    }

    // 3a. Blurred/Stylized Dummy Posts scrolled past above @RealMan's post during rapid feed scroll!
    if (zf.phase === 'feed_scroll' && postTopY > bodyTop + 20) {
      const dummyH = 132;
      for (let d = 1; d <= 3; d++) {
        const dy = postTopY - d * (dummyH + 12);
        if (dy + dummyH < bodyTop || dy > cardY + cardH) continue;
        ctx.fillStyle = 'rgba(20, 26, 39, 0.72)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cardX + padX, dy, innerW, dummyH, 12);
        ctx.fill();
        ctx.stroke();

        // Stylized muted avatar & blurred skeleton lines (zero ctx.filter for 60fps!)
        ctx.fillStyle = 'rgba(100, 116, 139, 0.35)';
        ctx.beginPath();
        ctx.arc(cardX + padX + 26, dy + 28, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.beginPath();
        ctx.roundRect(cardX + padX + 50, dy + 19, innerW * 0.36, 10, 5);
        ctx.roundRect(cardX + padX + 50, dy + 35, innerW * 0.22, 8, 4);
        ctx.roundRect(cardX + padX + 16, dy + 56, innerW - 32, 11, 5);
        ctx.roundRect(cardX + padX + 16, dy + 74, (innerW - 32) * 0.74, 11, 5);
        ctx.roundRect(cardX + padX + 16, dy + 94, innerW - 32, 24, 6);
        ctx.fill();
      }
    }

    // 3b. @RealMan Verified Viral Post Card
    const postCardH = 266;
    const postX = cardX + padX;
    ctx.fillStyle = '#111622';
    ctx.strokeStyle = isSlowMo ? 'rgba(239, 68, 68, 0.42)' : 'rgba(250, 204, 21, 0.48)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(postX, postTopY, innerW, postCardH, 12);
    ctx.fill();
    ctx.stroke();

    // @RealMan Gold Avatar Circle + Verified Badge
    const avX = postX + 26;
    const avY = postTopY + 26;
    ctx.fillStyle = '#090B10';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(avX, avY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Mini Real Man sunglasses glyph inside avatar
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(avX, avY - 1, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#030305';
    ctx.fillRect(avX - 6, avY - 3, 12, 3.6);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 15px sans-serif';
    ctx.fillStyle = '#FACC15';
    ctx.fillText('@RealMan ✓', postX + 50, postTopY + 20);
    ctx.font = '600 11px sans-serif';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('Verified VIP · Just now · 🌐 Public', postX + 50, postTopY + 37);

    // Exact requested viral post headline
    ctx.font = '700 16px sans-serif';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText('Kẻ này đã lăng mạ tôi...', postX + 16, postTopY + 66, innerW - 32);

    // Framed Snapshot Thumbnail of Opponent (live vector portrait using victim fighter colors!)
    const thumbX = postX + 16;
    const thumbY = postTopY + 82;
    const thumbW = innerW - 32;
    const thumbH = 132;
    ctx.fillStyle = '#0B1120';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(thumbX, thumbY, thumbW, thumbH, 9);
    ctx.fill();
    ctx.stroke();

    // Dojo horizon & spotlight inside snapshot thumbnail
    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    ctx.fillRect(thumbX + 1, thumbY + thumbH - 30, thumbW - 2, 29);
    ctx.fillStyle = `${victimProfile.theme.glow}26`;
    ctx.beginPath();
    ctx.arc(thumbX + thumbW * 0.5, thumbY + thumbH * 0.54, 48, 0, Math.PI * 2);
    ctx.fill();

    // Opponent stickman caught on camera inside thumbnail
    const vx = thumbX + thumbW * 0.5;
    const vy = thumbY + thumbH - 18;
    ctx.strokeStyle = '#030508';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(vx, vy - 34);
    ctx.lineTo(vx - 14, vy);
    ctx.moveTo(vx, vy - 34);
    ctx.lineTo(vx + 16, vy);
    ctx.moveTo(vx, vy - 34);
    ctx.lineTo(vx - 3, vy - 68);
    ctx.moveTo(vx - 3, vy - 62);
    ctx.lineTo(vx - 24, vy - 76);
    ctx.moveTo(vx - 3, vy - 62);
    ctx.lineTo(vx + 22, vy - 72);
    ctx.stroke();
    ctx.strokeStyle = victimProfile.theme.primary;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = '#030508';
    ctx.beginPath();
    ctx.arc(vx - 4, vy - 80, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = victimProfile.theme.glow;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Camera viewfinder corners + victim tag inside thumbnail
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 1.6;
    const bLen = 12;
    ctx.beginPath();
    ctx.moveTo(thumbX + 8, thumbY + 8 + bLen);
    ctx.lineTo(thumbX + 8, thumbY + 8);
    ctx.lineTo(thumbX + 8 + bLen, thumbY + 8);
    ctx.moveTo(thumbX + thumbW - 8 - bLen, thumbY + 8);
    ctx.lineTo(thumbX + thumbW - 8, thumbY + 8);
    ctx.lineTo(thumbX + thumbW - 8, thumbY + 8 + bLen);
    ctx.stroke();

    ctx.fillStyle = 'rgba(220, 38, 38, 0.9)';
    ctx.beginPath();
    ctx.roundRect(thumbX + 10, thumbY + thumbH - 25, 118, 18, 4);
    ctx.fill();
    ctx.font = '800 10px "Barlow Condensed", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(`CAUGHT IN 4K · ${victimProfile.shortName}`, thumbX + 16, thumbY + thumbH - 16, 108);

    // Interactive Post Action Row (Comment button + Repost + Likes)
    const actionY = postTopY + 240;
    const commentBtnX = postX + 54;
    const commentBtnY = actionY;
    const commentPressed = isCursorPhase && zf.phaseTimer >= 0.42;
    const commentHighlighted = commentPressed || isCommentsOpen;

    ctx.fillStyle = commentHighlighted ? 'rgba(250, 204, 21, 0.22)' : 'rgba(30, 41, 59, 0.65)';
    ctx.strokeStyle = commentHighlighted ? '#FACC15' : 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = commentHighlighted ? 1.8 : 1.0;
    ctx.beginPath();
    ctx.roundRect(postX + 14, actionY - 15, 92, 30, 15);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 13px sans-serif';
    ctx.fillStyle = commentHighlighted ? '#FACC15' : '#E2E8F0';
    ctx.fillText('💬 12.4K', postX + 26, actionY + 1);

    ctx.font = '700 13px sans-serif';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('🔁 4.8M', postX + 126, actionY + 1);
    ctx.fillText('❤️ 9.2M', postX + 216, actionY + 1);
    ctx.fillStyle = '#EF4444';
    ctx.fillText('😡 3.1M', postX + 302, actionY + 1, Math.max(40, innerW - 310));

    // 3c. Preview Feed Cards below post prior to comment expansion (eliminates empty void during feed_scroll / cursor_tap!)
    if (!isCommentsOpen) {
      const previewTop = postTopY + postCardH + 14;
      // Collapsed reply-bar tease
      ctx.fillStyle = 'rgba(17, 22, 34, 0.86)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(postX, previewTop, innerW, 42, 10);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 12px sans-serif';
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('💬 12,482 replies · 🔥 #RealMan #CancelledOnZ', postX + 16, previewTop + 21, innerW - 32);

      // Two muted next-post skeleton cards filling out the live dark-mode feed cleanly
      for (let b = 0; b < 2; b++) {
        const by = previewTop + 54 + b * 144;
        if (by > cardY + cardH) break;
        ctx.fillStyle = 'rgba(17, 22, 34, 0.58)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(postX, by, innerW, 132, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(100, 116, 139, 0.28)';
        ctx.beginPath();
        ctx.arc(postX + 26, by + 28, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.beginPath();
        ctx.roundRect(postX + 48, by + 19, innerW * 0.34, 9, 4);
        ctx.roundRect(postX + 48, by + 34, innerW * 0.2, 7, 3);
        ctx.roundRect(postX + 16, by + 56, innerW - 32, 10, 5);
        ctx.roundRect(postX + 16, by + 74, (innerW - 32) * 0.72, 10, 5);
        ctx.roundRect(postX + 16, by + 94, innerW - 32, 22, 6);
        ctx.fill();
      }
    }

    // 3d. Expanded Comment Thread (Phase 3: Comment Section Dive + Enhanced 0.2x Slow-Mo Assassin Reveal)
    if (isCommentsOpen) {
      const threadHeaderY = postTopY + postCardH + 14;
      ctx.fillStyle = '#0D111A';
      ctx.fillRect(postX, threadHeaderY - 4, innerW, 24);
      ctx.font = '800 12px "Barlow Condensed", sans-serif';
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('COMMENTS · TOP REPLIES (12,482)', postX + 4, threadHeaderY + 8);

      const comments = [
        { handle: '@FanClub_01', body: 'HUỶ DIỆT NÓ! Dám đụng vào Idol à?! 😡🤬', tag: 'VIP FAN', hot: false },
        { handle: '@VIP_Army', body: 'Ratio + Cancelled + Blocked forever!! 👎😡', tag: 'TOP 1%', hot: false },
        { handle: '@GigaStan99', body: 'Không thể tha thứ! -50% ULT ngay lập tức! 🤬', tag: 'STAN', hot: false },
        { handle: '@RealStan_VN', body: 'Hội fan kéo tới võ đài ngay bây giờ!! 😡👎', tag: 'VERIFIED', hot: false },
        { handle: '@Anonymous_99', body: 'Đã thuê sát thủ xử lý kẻ này.', tag: 'DARK WEB', hot: true },
      ];

      const commentCount = zf.isSniperEnhanced ? 5 : 4;
      let cy = threadHeaderY + 28;
      for (let i = 0; i < commentCount; i++) {
        const c = comments[i];
        const isAssassinSpotlight = c.hot && isSlowMo;
        const rowH = isAssassinSpotlight ? 92 : 66;
        if (cy + rowH >= bodyTop - 10 && cy <= cardY + cardH + 20) {
          ctx.save();
          if (isAssassinSpotlight) {
            const glowPulse = 0.72 + Math.sin(zf.phaseTimer * Math.PI * 3.8) * 0.28;
            ctx.fillStyle = 'rgba(127, 29, 29, 0.94)';
            ctx.strokeStyle = `rgba(239, 68, 68, ${glowPulse.toFixed(2)})`;
            ctx.lineWidth = 2.8;
          } else {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
            ctx.lineWidth = 1.0;
          }
          ctx.beginPath();
          ctx.roundRect(postX, cy, innerW, rowH, 10);
          ctx.fill();
          ctx.stroke();

          // Comment avatar dot
          ctx.fillStyle = isAssassinSpotlight ? '#450A0A' : '#1E293B';
          ctx.strokeStyle = isAssassinSpotlight ? '#EF4444' : '#38BDF8';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(postX + 22, cy + 24, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.font = isAssassinSpotlight ? '900 15px sans-serif' : '700 13px sans-serif';
          ctx.fillStyle = isAssassinSpotlight ? '#FCA5A5' : '#38BDF8';
          ctx.fillText(c.handle, postX + 42, cy + 21);

          // Small role tag pill
          ctx.fillStyle = isAssassinSpotlight ? '#DC2626' : 'rgba(51, 65, 85, 0.85)';
          ctx.beginPath();
          ctx.roundRect(postX + innerW - 76, cy + 12, 66, 17, 4);
          ctx.fill();
          ctx.font = '800 10px "Barlow Condensed", sans-serif';
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.fillText(c.tag, postX + innerW - 43, cy + 21);
          ctx.textAlign = 'left';

          // Exact requested comment text cleanly constrained to card width
          ctx.font = isAssassinSpotlight ? '800 17px sans-serif' : '600 13.5px sans-serif';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText(c.body, postX + 42, cy + (isAssassinSpotlight ? 56 : 45), innerW - 56);

          if (isAssassinSpotlight) {
            ctx.font = '700 11px "Barlow Condensed", sans-serif';
            ctx.fillStyle = '#FECACA';
            ctx.fillText('🎯 TARGET ACQUIRED · SNIPER CONTRACT CONFIRMED', postX + 42, cy + 78, innerW - 56);
          }
          ctx.restore();
        }
        cy += rowH + 10;
      }

      // Deterministic flying angry fan emojis rising along the right margin during comment storm!
      if (!isSlowMo) {
        const emojis = ['😡', '🤬', '👎', '😡', '🤬', '👎'];
        ctx.font = '22px sans-serif';
        ctx.textAlign = 'center';
        for (let e = 0; e < emojis.length; e++) {
          const prog = (zf.phaseTimer * 1.45 + e * 0.21) % 1;
          const ex = cardX + cardW - 30 + Math.sin(prog * 8 + e * 1.7) * 12;
          const ey = cardY + cardH - 28 - prog * (cardH - 110);
          ctx.globalAlpha = enter * Math.sin(prog * Math.PI);
          ctx.fillText(emojis[e], ex, ey);
        }
        ctx.globalAlpha = enter;
      }
    }

    // 3d. Animated White Cursor / Finger tapping directly on the Comment button (Phase 3a)
    if (isCursorPhase) {
      const moveT = Math.max(0, Math.min(1, zf.phaseTimer / 0.38));
      const easeMove = 1 - Math.pow(1 - moveT, 3);
      const startX = cardX + cardW - 56;
      const startY = cardY + cardH - 80;
      const curX = startX + (commentBtnX - startX) * easeMove;
      const curY = startY + (commentBtnY - startY) * easeMove;
      const tapTime = Math.max(0, zf.phaseTimer - 0.42);
      const tapScale = tapTime > 0 && tapTime < 0.18 ? 0.84 : 1.0;

      // Expanding white-gold tap ring when cursor clicks Comment!
      if (tapTime > 0) {
        const ringT = Math.min(1, tapTime / 0.26);
        ctx.save();
        ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - ringT).toFixed(2)})`;
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.arc(commentBtnX, commentBtnY, 10 + ringT * 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Crisp animated white pointer cursor
      ctx.save();
      ctx.translate(curX, curY);
      ctx.scale(tapScale, tapScale);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#090B10';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 26);
      ctx.lineTo(7, 20);
      ctx.lineTo(13, 30);
      ctx.lineTo(17, 28);
      ctx.lineTo(11, 18);
      ctx.lineTo(20, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // end scrollable body clip
    ctx.restore(); // end centered card clip

    // 4. Pulsing Dark-Red Crimson Vignette around entire screen during 0.2x Slow-Mo Assassin Reveal!
    if (isSlowMo) {
      const beatPulse = 0.55 + Math.sin(zf.phaseTimer * Math.PI * 3.8) * 0.45;
      const vig = ctx.createRadialGradient(
        viewW * 0.5,
        viewH * 0.5,
        Math.min(viewW, viewH) * 0.28,
        viewW * 0.5,
        viewH * 0.5,
        Math.max(viewW, viewH) * 0.72
      );
      vig.addColorStop(0, 'rgba(127, 29, 29, 0)');
      vig.addColorStop(1, `rgba(153, 27, 27, ${(0.42 + beatPulse * 0.24).toFixed(2)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    ctx.restore();
  }

  private drawRealManCameraFlashOverlay(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    flash: RealManCameraFlashState
  ): void {
    const frac = Math.max(0, Math.min(1, flash.timer / Math.max(0.01, flash.maxTimer)));
    ctx.save();

    if (flash.style === 'full_white') {
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.92 * frac).toFixed(3)})`;
      ctx.fillRect(0, 0, viewW, viewH);
    } else if (flash.style === 'red_carpet') {
      ctx.fillStyle = `rgba(254, 252, 232, ${(0.34 * frac).toFixed(3)})`;
      ctx.fillRect(0, 0, viewW, viewH);
    } else {
      // Crisp DSLR Viewfinder Snapshot Frame + Bright Shutter Flash
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.42 * frac).toFixed(3)})`;
      ctx.fillRect(0, 0, viewW, viewH);

      const pad = Math.round(Math.min(viewW, viewH) * 0.06);
      const corner = 34;
      ctx.strokeStyle = `rgba(250, 204, 21, ${(0.9 * Math.min(1, frac * 1.4)).toFixed(2)})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      // 4 viewfinder L-brackets
      ctx.moveTo(pad, pad + corner);
      ctx.lineTo(pad, pad);
      ctx.lineTo(pad + corner, pad);
      ctx.moveTo(viewW - pad - corner, pad);
      ctx.lineTo(viewW - pad, pad);
      ctx.lineTo(viewW - pad, pad + corner);
      ctx.moveTo(pad, viewH - pad - corner);
      ctx.lineTo(pad, viewH - pad);
      ctx.lineTo(pad + corner, viewH - pad);
      ctx.moveTo(viewW - pad - corner, viewH - pad);
      ctx.lineTo(viewW - pad, viewH - pad);
      ctx.lineTo(viewW - pad, viewH - pad - corner);
      ctx.stroke();

      if (flash.label) {
        ctx.font = 'italic 900 22px "Barlow Condensed", sans-serif';
        ctx.fillStyle = '#FACC15';
        ctx.textAlign = 'left';
        ctx.fillText(flash.label, pad + 14, pad + 26);
      }
    }

    ctx.restore();
  }

  // =========================================================================
  // FIGHTER #9: HORSE (FERAL QUADRUPED -> BIPEDAL GANGSTER STALLION) RENDERER
  // =========================================================================

  private shouldRenderAsQuadruped(fighter: FighterState, sim: DojoSimulation): boolean {
    if (fighter.horseDevolutionTimer > 0) return true;
    if (fighter.fighterId !== 'horse') return false;
    if (fighter.action === 'awaken') {
      return sim.awakeningCutsceneElapsed < COMBAT_TUNING.HORSE_AWAKENING_ACT1_END;
    }
    return fighter.awakeningTimer <= 0;
  }

  private drawHorseGroundRing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    worldTime: number
  ): void {
    const pulse = 1 + Math.sin(worldTime * 8.5) * 0.08;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.56)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 36 * pulse, 8 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 46 * (2 - pulse), 10 * (2 - pulse), 0, 0, Math.PI * 2);
    ctx.stroke();

    // Rising golden-crimson embers around Awakened Gangster Stallion's hooves
    for (let i = 0; i < 4; i++) {
      const phase = (worldTime * 1.3 + i * 0.25) % 1;
      const side = i % 2 === 0 ? -1 : 1;
      const wx = x + side * (22 + (i > 1 ? 10 : 0));
      const wy = y - 10 - phase * 74;
      ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.6;
      ctx.fillStyle = i % 2 === 0 ? '#F59E0B' : '#EF4444';
      ctx.beginPath();
      ctx.arc(wx, wy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawQuadrupedHorse(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    pose: QuadrupedPose,
    worldTime: number,
    isImpactFrame: boolean,
    bodyColor: string,
    rimColor: string,
    devolvedAccent?: string
  ): void {
    const f = pose.facing;
    const hitFlash = !isImpactFrame && fighter.hitFlashTimer > 0;
    const hitCrimson = !isImpactFrame && fighter.hitFlashCrimsonTimer > 0;
    const fillMain = hitFlash ? '#FFFFFF' : hitCrimson ? '#FF2A4B' : bodyColor;
    const fillFar = hitFlash ? '#F1F5F9' : hitCrimson ? '#DC2626' : '#050508';
    const accentGlow = isImpactFrame ? rimColor : devolvedAccent || '#DC2626';
    const accentGold = isImpactFrame ? rimColor : devolvedAccent || '#F59E0B';

    const drawTaperedLimb = (
      a: Vec2,
      b: Vec2,
      rA: number,
      rB: number,
      color: string
    ) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.8) return;
      const px = -dy / len;
      const py = dx / len;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(a.x + px * rA, a.y + py * rA);
      ctx.lineTo(b.x + px * rB, b.y + py * rB);
      ctx.arc(b.x, b.y, rB, Math.atan2(py, px), Math.atan2(-py, -px), false);
      ctx.lineTo(a.x - px * rA, a.y - py * rA);
      ctx.arc(a.x, a.y, rA, Math.atan2(-py, -px), Math.atan2(py, px), false);
      ctx.closePath();
      ctx.fill();
    };

    // True 3-segment anatomical equine leg: hip/shoulder -> knee/backward hock -> fetlock ankle -> beveled iron horseshoe!
    const drawLeg = (leg: QuadrupedLegPose, color: string, isNear: boolean, isHind: boolean) => {
      const scale = isNear ? 1 : 0.88;
      // 1. Muscular tapered upper leg (gaskin/thigh on hind, forearm/shoulder on front)
      drawTaperedLimb(leg.hip, leg.knee, (isHind ? 8.2 : 6.6) * scale, (isHind ? 4.4 : 4.2) * scale, color);
      // 2. Sleek slender cannon bone (knee/hock -> fetlock ankle)
      drawTaperedLimb(leg.knee, leg.ankle, 3.8 * scale, 2.8 * scale, color);
      // 3. Angled fetlock pastern (ankle -> hoof)
      drawTaperedLimb(leg.ankle, leg.hoof, 3.0 * scale, 2.5 * scale, color);

      // Subtle crimson-gold rim contour along near leg edge
      if (!isImpactFrame && isNear && !hitFlash) {
        ctx.strokeStyle = accentGold;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 1.3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(leg.hip.x + f * 2.5, leg.hip.y);
        ctx.lineTo(leg.knee.x + f * 1.8, leg.knee.y);
        ctx.lineTo(leg.ankle.x + f * 1.4, leg.ankle.y);
        ctx.lineTo(leg.hoof.x + f * 1.2, leg.hoof.y - 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Beveled iron horseshoe wedge block
      const hx = leg.hoof.x;
      const hy = leg.hoof.y;
      ctx.fillStyle = isImpactFrame ? bodyColor : '#334155';
      ctx.strokeStyle = isImpactFrame ? rimColor : '#94A3B8';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(hx - f * 3.8, hy - 3.6);
      ctx.lineTo(hx + f * 3.4, hy - 3.0);
      ctx.lineTo(hx + f * 5.6, hy + 0.5);
      ctx.lineTo(hx - f * 4.2, hy + 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };

    ctx.save();

    // 0A. Radial speed lines & pressure aura during mid-air Nuclear Fart Clench!
    if (!isImpactFrame && fighter.horsePhase === 'nuke_clench') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#A3E635';
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + worldTime * 3.2;
        const innerR = 38 + Math.sin(worldTime * 28 + i) * 6;
        const outerR = 76 + (i % 2) * 18;
        ctx.globalAlpha = 0.52;
        ctx.beginPath();
        ctx.moveTo(pose.spine.x + Math.cos(ang) * innerR, pose.spine.y + Math.sin(ang) * innerR);
        ctx.lineTo(pose.spine.x + Math.cos(ang) * outerR, pose.spine.y + Math.sin(ang) * outerR);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 0B. Kamikaze Horse Missile multi-layered rear thruster flames!
    if (!isImpactFrame && fighter.kamikazeChargeActive) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const flicker = 0.85 + Math.sin(worldTime * 52) * 0.22;
      const tailX = pose.hip.x - f * 18;
      const tailY = pose.hip.y + 1;
      // Outer crimson plasma plume
      ctx.fillStyle = '#EF4444';
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY - 15);
      ctx.quadraticCurveTo(tailX - f * 64 * flicker, tailY - 2, tailX - f * 108 * flicker, tailY + 2);
      ctx.quadraticCurveTo(tailX - f * 58 * flicker, tailY + 17, tailX, tailY + 15);
      ctx.closePath();
      ctx.fill();

      // Mid fiery orange rocket cone
      ctx.fillStyle = '#F97316';
      ctx.globalAlpha = 0.84;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY - 10);
      ctx.quadraticCurveTo(tailX - f * 44 * flicker, tailY, tailX - f * 74 * flicker, tailY + 1);
      ctx.quadraticCurveTo(tailX - f * 40 * flicker, tailY + 11, tailX, tailY + 10);
      ctx.closePath();
      ctx.fill();

      // Blinding white-gold thruster core
      ctx.fillStyle = '#FEF9C3';
      ctx.globalAlpha = 0.94;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY - 5);
      ctx.quadraticCurveTo(tailX - f * 26 * flicker, tailY, tailX - f * 44 * flicker, tailY);
      ctx.quadraticCurveTo(tailX - f * 24 * flicker, tailY + 6, tailX, tailY + 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 1. Far-side legs (backLeft, frontLeft)
    drawLeg(pose.backLeft, fillFar, false, true);
    drawLeg(pose.frontLeft, fillFar, false, false);

    // 2. Full-Length Multi-Strand Flowing Thoroughbred Tail reaching down toward hind hocks!
    ctx.lineCap = 'round';
    ctx.strokeStyle = fillMain;
    ctx.lineWidth = 11.5;
    ctx.beginPath();
    ctx.moveTo(pose.tailBase.x, pose.tailBase.y);
    ctx.quadraticCurveTo(pose.tailMid.x, pose.tailMid.y, pose.tailTip.x, pose.tailTip.y);
    ctx.stroke();

    // Secondary tapered wispy lower tail strand
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(pose.tailBase.x - f * 2, pose.tailBase.y + 2);
    ctx.quadraticCurveTo(pose.tailMid.x - f * 4, pose.tailMid.y + 4, pose.tailTip.x - f * 5, pose.tailTip.y + 5);
    ctx.stroke();

    if (!isImpactFrame) {
      ctx.strokeStyle = accentGlow;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pose.tailBase.x, pose.tailBase.y - 2);
      ctx.quadraticCurveTo(pose.tailMid.x, pose.tailMid.y - 2, pose.tailTip.x, pose.tailTip.y);
      ctx.stroke();

      ctx.strokeStyle = accentGold;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pose.tailBase.x - f * 1, pose.tailBase.y);
      ctx.quadraticCurveTo(pose.tailMid.x - f * 2, pose.tailMid.y + 2, pose.tailTip.x - f * 3, pose.tailTip.y + 3);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 3. Sleek Muscular Curved Bezier Thoroughbred Torso (arched croup, prominent withers, deep chest, tucked athletic flank)
    const dx = pose.chest.x - pose.hip.x;
    const dy = pose.chest.y - pose.hip.y;
    const bodyAngle = Math.atan2(dy, dx);
    const bodyLen = Math.hypot(dx, dy) || 60;

    ctx.save();
    ctx.translate(pose.spine.x, pose.spine.y);
    ctx.rotate(bodyAngle);
    ctx.fillStyle = fillMain;
    ctx.beginPath();
    // Rounded muscular hindquarters -> sleek thoroughbred back dip -> proud withers -> deep chest -> tucked athletic flank
    ctx.moveTo(-bodyLen * 0.56, 1);
    ctx.bezierCurveTo(-bodyLen * 0.56, -15.5, -bodyLen * 0.22, -16, -bodyLen * 0.02, -12.5);
    ctx.bezierCurveTo(bodyLen * 0.18, -10.5, bodyLen * 0.34, -15.5, bodyLen * 0.54, -11);
    ctx.bezierCurveTo(bodyLen * 0.65, -5.5, bodyLen * 0.62, 10.5, bodyLen * 0.42, 14.2);
    ctx.bezierCurveTo(bodyLen * 0.16, 16, -bodyLen * 0.12, 12.2, -bodyLen * 0.3, 10.2);
    ctx.bezierCurveTo(-bodyLen * 0.46, 9.8, -bodyLen * 0.55, 13.5, -bodyLen * 0.56, 1);
    ctx.closePath();
    ctx.fill();

    // Glowing crimson-gold anatomical dorsal & shoulder rim highlights
    if (!isImpactFrame && !hitFlash) {
      ctx.strokeStyle = accentGold;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-bodyLen * 0.5, -9.5);
      ctx.bezierCurveTo(-bodyLen * 0.22, -15.5, bodyLen * 0.08, -11, bodyLen * 0.48, -11);
      ctx.stroke();

      ctx.strokeStyle = accentGlow;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bodyLen * 0.36, -5);
      ctx.quadraticCurveTo(bodyLen * 0.52, 3, bodyLen * 0.38, 11);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Devolved enemy horse signature neck bandana/scarf accent so you immediately recognize WHO got polymorphed!
    if (!isImpactFrame && devolvedAccent) {
      const flutter = Math.sin(worldTime * 11) * 4.5;
      ctx.fillStyle = devolvedAccent;
      ctx.strokeStyle = '#09090D';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(pose.neckBase.x, pose.neckBase.y + 1, 11.5, 6.2, -0.3 * f, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = devolvedAccent;
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pose.neckBase.x - f * 6, pose.neckBase.y + 1);
      ctx.quadraticCurveTo(
        pose.neckBase.x - f * 22,
        pose.neckBase.y + 5 + flutter * 0.5,
        pose.neckBase.x - f * 34,
        pose.neckBase.y + 11 + flutter
      );
      ctx.stroke();
    }

    // 4. Strong 45° Arched Muscular Thoroughbred Neck seamlessly blended into chest & jaw (zero sharp corner)
    const neckMidX = (pose.neckBase.x + pose.head.x) * 0.5;
    const neckMidY = (pose.neckBase.y + pose.head.y) * 0.5;
    ctx.fillStyle = fillMain;
    ctx.beginPath();
    ctx.moveTo(pose.chest.x - f * 10, pose.chest.y - 9);
    ctx.quadraticCurveTo(neckMidX - f * 10, neckMidY - 8, pose.head.x - f * 6, pose.head.y - 5);
    ctx.lineTo(pose.head.x + f * 3.5, pose.head.y + 6);
    ctx.quadraticCurveTo(neckMidX + f * 6.5, neckMidY + 5, pose.chest.x + f * 8, pose.chest.y + 4);
    ctx.closePath();
    ctx.fill();

    // 5. Thick Flowing Multi-Strand Mane draped along the neck crest
    if (pose.manePoints.length >= 3) {
      ctx.strokeStyle = fillMain;
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pose.manePoints[0].x, pose.manePoints[0].y);
      for (let i = 1; i < pose.manePoints.length; i++) {
        ctx.lineTo(pose.manePoints[i].x, pose.manePoints[i].y);
      }
      ctx.stroke();

      // Secondary fluttering mane locks along crest
      for (let i = 1; i < pose.manePoints.length - 1; i++) {
        const mp = pose.manePoints[i];
        ctx.strokeStyle = fillMain;
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        ctx.moveTo(mp.x + f * 2, mp.y);
        ctx.lineTo(mp.x - f * (7 + (i % 2) * 3), mp.y + 4);
        ctx.stroke();
      }

      if (!isImpactFrame) {
        ctx.strokeStyle = accentGlow;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(pose.manePoints[0].x - f * 1.5, pose.manePoints[0].y);
        for (let i = 1; i < pose.manePoints.length; i++) {
          ctx.lineTo(pose.manePoints[i].x - f * 1.5, pose.manePoints[i].y);
        }
        ctx.stroke();

        ctx.strokeStyle = accentGold;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(pose.manePoints[0].x - f * 3, pose.manePoints[0].y + 1);
        for (let i = 1; i < pose.manePoints.length; i++) {
          ctx.lineTo(pose.manePoints[i].x - f * 3, pose.manePoints[i].y + 1);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // 6. Chiseled Angular Thoroughbred Head, Straight Nasal Bridge, Rounded Jaw & Gold-Trimmed Leather Halter!
    const headAng = Math.atan2(pose.muzzle.y - pose.head.y, pose.muzzle.x - pose.head.x);
    const snoutLen = Math.hypot(pose.muzzle.x - pose.head.x, pose.muzzle.y - pose.head.y) || 25;

    // Alert pointed equine ears at poll
    const drawEar = (tip: Vec2, offsetX: number, isNear: boolean) => {
      ctx.fillStyle = isNear ? fillMain : fillFar;
      ctx.beginPath();
      ctx.moveTo(pose.head.x + offsetX - 3.5 * f, pose.head.y - 5);
      ctx.quadraticCurveTo((pose.head.x + tip.x) * 0.5 - 2.5 * f, (pose.head.y + tip.y) * 0.5, tip.x, tip.y);
      ctx.quadraticCurveTo((pose.head.x + tip.x) * 0.5 + 3.5 * f, (pose.head.y + tip.y) * 0.5 + 2, pose.head.x + offsetX + 4.5 * f, pose.head.y - 1);
      ctx.closePath();
      ctx.fill();
    };
    drawEar(pose.earL, -3 * f, false);
    drawEar(pose.earR, 2.5 * f, true);

    ctx.save();
    ctx.translate(pose.head.x, pose.head.y);
    ctx.rotate(headAng);
    const flipY = f === -1 ? -1 : 1;
    ctx.scale(1, flipY);

    ctx.fillStyle = fillMain;
    ctx.beginPath();
    // Chiseled thoroughbred profile: strong poll -> straight nasal bridge -> sculpted soft muzzle -> rounded jowl/cheek
    ctx.moveTo(-10, -7);
    ctx.bezierCurveTo(-2, -12, 8, -9, snoutLen, -4.6);
    ctx.bezierCurveTo(snoutLen + 5.5, -3.2, snoutLen + 5.5, 4.8, snoutLen - 1.5, 5.8);
    ctx.bezierCurveTo(snoutLen * 0.58, 6.2, 6, 12.2, -5.5, 9.8);
    ctx.bezierCurveTo(-12.5, 8.2, -13, -1.5, -10, -7);
    ctx.closePath();
    ctx.fill();

    if (!isImpactFrame && !hitFlash) {
      // Crimson-gold nasal bridge specular rim
      ctx.strokeStyle = accentGold;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4, -9.2);
      ctx.quadraticCurveTo(snoutLen * 0.48, -7.8, snoutLen + 1, -3.6);
      ctx.stroke();

      // Subtle dark-leather thoroughbred halter + muted gold brass buckles (matching reference silhouette!)
      ctx.strokeStyle = '#3F2A1D';
      ctx.lineWidth = 1.8;
      // Cheek strap (poll -> noseband)
      ctx.beginPath();
      ctx.moveTo(-5, -8);
      ctx.lineTo(snoutLen - 5.5, 4.5);
      // Noseband wrap
      ctx.moveTo(snoutLen - 4.2, -4.8);
      ctx.lineTo(snoutLen - 6.5, 5.2);
      // Throat latch
      ctx.moveTo(-5.5, -7.5);
      ctx.lineTo(-4.5, 8.8);
      ctx.stroke();

      // Gold halter brass buckle accents
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(-5, -1.2, 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(snoutLen - 5.4, 2.2, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Flared dark nostril
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(snoutLen - 1.2, -0.4, 2.1, 1.3, 0.22, 0, Math.PI * 2);
      ctx.fill();

      // Expressive comic eye!
      const eyeX = 3.8;
      const eyeY = -2.4;
      if (pose.eyeMood === 'dizzy') {
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.arc(eyeX, eyeY, 3.6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(eyeX - 2, eyeY - 2);
        ctx.lineTo(eyeX + 2, eyeY + 2);
        ctx.moveTo(eyeX + 2, eyeY - 2);
        ctx.lineTo(eyeX - 2, eyeY + 2);
        ctx.stroke();
      } else if (pose.eyeMood === 'strain') {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(eyeX - 3, eyeY - 2.5);
        ctx.lineTo(eyeX + 2, eyeY);
        ctx.lineTo(eyeX - 3, eyeY + 2.5);
        ctx.stroke();
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(-4, -9.5);
        ctx.quadraticCurveTo(-8.5, -4.5, -4, -3);
        ctx.quadraticCurveTo(0.5, -4.5, -4, -9.5);
        ctx.fill();
      } else if (pose.eyeMood === 'shocked') {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(eyeX, eyeY, 4.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#09090D';
        ctx.beginPath();
        ctx.arc(eyeX + 1, eyeY, 1.7, 0, Math.PI * 2);
        ctx.fill();
      } else if (pose.eyeMood === 'smug') {
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(eyeX, eyeY + 0.5, 3.3, 0, Math.PI);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(eyeX - 3.6, eyeY - 0.5);
        ctx.lineTo(eyeX + 3.6, eyeY - 1.2);
        ctx.stroke();
      } else {
        ctx.fillStyle = pose.eyeMood === 'angry' ? '#FACC15' : '#F8FAFC';
        ctx.beginPath();
        ctx.ellipse(eyeX, eyeY, 3.3, 2.5, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#09090D';
        ctx.beginPath();
        ctx.arc(eyeX + 1, eyeY, 1.3, 0, Math.PI * 2);
        ctx.fill();
        if (pose.eyeMood === 'angry') {
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(eyeX - 3.6, eyeY - 3.7);
          ctx.lineTo(eyeX + 3.6, eyeY - 1.4);
          ctx.stroke();
        }
      }
    }
    ctx.restore();

    // 7. Near-side legs (backRight, frontRight)
    drawLeg(pose.backRight, fillMain, true, true);
    drawLeg(pose.frontRight, fillMain, true, false);

    // 8. Labeled Amber "LAX" Laxative Bottle prop when pulling / chugging (> LAXATIVE ERUPTION)
    if (!isImpactFrame && fighter.horseBottleVisible) {
      const isPulling = fighter.horsePhase === 'laxative_pull';
      const bx = isPulling ? pose.frontRight.hoof.x + f * 6 : pose.muzzle.x + f * 6;
      const by = isPulling ? pose.frontRight.hoof.y - 10 : pose.muzzle.y - 6;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(isPulling ? f * 0.15 : f * -0.84);
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-7, -14, 14, 22, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#92400E';
      ctx.fillRect(-3.5, -20, 7, 7);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(-4.5, -23, 9, 4);
      ctx.fillStyle = '#ECFCCB';
      ctx.fillRect(-6, -7, 12, 10);
      ctx.fillStyle = '#15803D';
      ctx.font = '900 7px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LAX', 0, -2);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawBipedalHorseExtras(
    ctx: CanvasRenderingContext2D,
    fighter: FighterState,
    pose: SkeletonPose,
    worldTime: number,
    isImpactFrame: boolean,
    impactColor: string,
    visualAwakened: boolean
  ): void {
    const f = fighter.facing;
    const hitFlash = !isImpactFrame && fighter.hitFlashTimer > 0;
    const fillMain = isImpactFrame ? impactColor : hitFlash ? '#FFFFFF' : '#09090D';
    const goldRim = isImpactFrame ? impactColor : '#F59E0B';
    const crimsonRim = isImpactFrame ? impactColor : '#EF4444';

    ctx.save();

    // 1. Full-Length Flowing Stallion Tail behind hip
    const tailWave = Math.sin(worldTime * 7.2) * 5.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = fillMain;
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(pose.hip.x - f * 4, pose.hip.y + 1);
    ctx.quadraticCurveTo(pose.hip.x - f * 22, pose.hip.y + 10 + tailWave * 0.4, pose.hip.x - f * 30, pose.hip.y + 30 + tailWave);
    ctx.stroke();

    if (!isImpactFrame) {
      ctx.strokeStyle = visualAwakened ? goldRim : crimsonRim;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(pose.hip.x - f * 5, pose.hip.y);
      ctx.quadraticCurveTo(pose.hip.x - f * 22, pose.hip.y + 8 + tailWave * 0.4, pose.hip.x - f * 30, pose.hip.y + 28 + tailWave);
      ctx.stroke();
    }

    // 2. Complete Sculpted Thoroughbred Equine Head, Muscular Neck, Pointed Ears & Flowing Mane (ZERO stickman ball head!)
    const hx = pose.head.x;
    const hy = pose.head.y;
    const headPitch =
      fighter.horsePhase === 'devolve_rear'
        ? -0.34
        : fighter.horsePhase === 'devolve_neigh'
          ? 0.24
          : fighter.horsePhase === 'kamikaze_pose' || fighter.horsePhase === 'devolve_aura'
            ? -0.14
            : 0.04;

    // Muscular equine neck taper connecting pose.neck cleanly to the chiseled cranium
    ctx.fillStyle = fillMain;
    ctx.beginPath();
    ctx.moveTo(pose.neck.x - f * 7.5, pose.neck.y + 6);
    ctx.quadraticCurveTo(pose.neck.x - f * 9, (pose.neck.y + hy) * 0.5, hx - f * 9.5, hy - 5);
    ctx.lineTo(hx + f * 4.5, hy + 7);
    ctx.quadraticCurveTo(pose.neck.x + f * 6, (pose.neck.y + hy) * 0.5 + 3, pose.neck.x + f * 6.5, pose.neck.y + 6);
    ctx.closePath();
    ctx.fill();

    // Multi-strand flowing crimson-gold mane cascading down back of equine neck
    const maneWave = Math.sin(worldTime * 8.5) * 3.5;
    ctx.strokeStyle = fillMain;
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(hx - f * 7, hy - 11);
    ctx.quadraticCurveTo(pose.neck.x - f * 16 + maneWave * 0.3, pose.neck.y - 2, pose.neck.x - f * 13 + maneWave, pose.neck.y + 15);
    ctx.stroke();
    if (!isImpactFrame) {
      ctx.strokeStyle = crimsonRim;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = goldRim;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(hx - f * 8.5, hy - 10);
      ctx.quadraticCurveTo(pose.neck.x - f * 18 + maneWave * 0.3, pose.neck.y - 1, pose.neck.x - f * 15 + maneWave, pose.neck.y + 13);
      ctx.stroke();
    }

    // Draw true sculpted angular equine head rotated cleanly by headPitch
    ctx.save();
    ctx.translate(hx, hy);
    ctx.scale(f, 1);
    ctx.rotate(headPitch);

    // Alert pointed equine ears at poll
    ctx.fillStyle = '#050508';
    ctx.beginPath();
    ctx.moveTo(-6, -9);
    ctx.quadraticCurveTo(-9, -18, -8, -25);
    ctx.quadraticCurveTo(-4, -18, -1, -11);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = fillMain;
    ctx.beginPath();
    ctx.moveTo(-1, -10);
    ctx.quadraticCurveTo(0, -19, 3, -26);
    ctx.quadraticCurveTo(6, -18, 6.5, -9);
    ctx.closePath();
    ctx.fill();

    // True chiseled equine cranium, rounded thoroughbred jowl & long straight nasal bridge -> muzzle!
    ctx.fillStyle = fillMain;
    ctx.beginPath();
    ctx.moveTo(-10, -8);
    ctx.bezierCurveTo(-2, -13.5, 9, -10, 26, -3.8);
    ctx.bezierCurveTo(31, -2.2, 31, 5.2, 24.5, 6.6);
    ctx.bezierCurveTo(16, 8.2, 5, 11.8, -6.5, 9.6);
    ctx.bezierCurveTo(-13.5, 8.2, -13.5, -2, -10, -8);
    ctx.closePath();
    ctx.fill();

    if (!isImpactFrame && !hitFlash) {
      // Golden-crimson rim along brow & straight equine nasal bridge
      ctx.strokeStyle = goldRim;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(-5, -10.2);
      ctx.quadraticCurveTo(10, -8.5, 26, -3);
      ctx.stroke();

      // Flared dark equine nostril & subtle smirk line
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(24.5, 0.2, 2.2, 1.3, 0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(16, 5.2);
      ctx.quadraticCurveTo(22, 5.5, 27, 3.6);
      ctx.stroke();

      // Subtle gold halter cheek buckle accent
      ctx.strokeStyle = '#3F2A1D';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4, -9);
      ctx.lineTo(18, 5.2);
      ctx.stroke();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(-3.5, -1.5, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Sleek Black Rectangular Sunglasses resting snugly across the equine snout bridge!
    if (fighter.horseSunglassesOn || visualAwakened) {
      ctx.save();
      ctx.translate(9.5, -3.2);
      ctx.rotate(0.14);
      // Temple arm reaching cleanly back to equine ear base
      ctx.strokeStyle = isImpactFrame ? impactColor : '#09090D';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-7, -1.5);
      ctx.lineTo(-14, -4.2);
      ctx.stroke();

      ctx.fillStyle = isImpactFrame ? impactColor : '#050508';
      ctx.strokeStyle = isImpactFrame ? impactColor : '#FACC15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-8.5, -4.5, 18.5, 7.6, 1.8);
      ctx.fill();
      ctx.stroke();

      if (!isImpactFrame) {
        // Crisp diagonal specular glint slash across black rectangular lens
        ctx.strokeStyle = '#FEF9C3';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-5, 1.6);
        ctx.lineTo(0.2, -3.6);
        ctx.moveTo(2.5, 1.6);
        ctx.lineTo(6.2, -2.8);
        ctx.stroke();

        // Iconic golden 4-point star "TING!" glint!
        if (
          fighter.horseGlintTimer > 0 ||
          (fighter.action === 'awaken' && fighter.actionTime >= 7.2 && fighter.actionTime <= 9.6)
        ) {
          const glintScale = 0.85 + Math.sin(worldTime * 22) * 0.3;
          ctx.save();
          ctx.translate(6, -3);
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const r = (i % 2 === 0 ? 15 : 3.2) * glintScale;
            const a = (i * Math.PI) / 4;
            if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
    }
    ctx.restore();

    // 4. Beveled Sparking Iron Hooves at bipedal feet
    if (!isImpactFrame) {
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.4;
      for (const foot of [pose.footL, pose.footR]) {
        ctx.beginPath();
        ctx.moveTo(foot.x - f * 4.5, foot.y - 4.2);
        ctx.lineTo(foot.x + f * 4.5, foot.y - 3.6);
        ctx.lineTo(foot.x + f * 6.8, foot.y + 0.5);
        ctx.lineTo(foot.x - f * 4.8, foot.y + 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // 5. Coiled Mahogany Leather Cowboy Whip in right hand during Rodeo / Turbo Rodeo!
    if (!isImpactFrame && fighter.horseWhipVisible) {
      const hxR = pose.handR.x;
      const hyR = pose.handR.y;
      const crack = fighter.horseWhipSwingTimer > 0;
      const whipEndX = hxR + f * (crack ? 68 : 26);
      const whipEndY = hyR + (crack ? 18 : -18 + Math.sin(worldTime * 18) * 10);
      const whipCtrlX = hxR + f * (crack ? 36 : -14);
      const whipCtrlY = hyR - 34;

      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hxR, hyR);
      ctx.quadraticCurveTo(whipCtrlX, whipCtrlY, whipEndX, whipEndY);
      ctx.stroke();

      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawHorseSplatDecal(ctx: CanvasRenderingContext2D, sd: HorseSplatDecal): void {
    const fade =
      sd.fadeOutTimer >= 0
        ? Math.max(0, sd.fadeOutTimer / 0.45)
        : Math.min(1, sd.life / Math.max(0.25, sd.maxLife * 0.25));
    if (fade <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = 0.86 * fade;
    ctx.translate(sd.x, sd.y);

    // Rich shaded mud/splat main puddle
    ctx.fillStyle = '#451A03';
    ctx.beginPath();
    ctx.ellipse(0, 0, sd.rx, sd.ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner lighter brown splat highlight & perimeter splatter droplets
    ctx.fillStyle = '#78350F';
    ctx.beginPath();
    ctx.ellipse(-sd.rx * 0.14, -sd.ry * 0.14, sd.rx * 0.68, sd.ry * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#92400E';
    for (let i = 0; i < 6; i++) {
      const a = sd.seed * 6.28 + i * 1.05;
      const dist = 0.96 + ((i * 37) % 10) * 0.055;
      ctx.beginPath();
      ctx.ellipse(
        Math.cos(a) * sd.rx * dist,
        Math.sin(a) * sd.ry * dist,
        3.0 + (i % 2) * 1.6,
        1.9 + (i % 2) * 0.9,
        a,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    ctx.restore();
  }

  private drawHorseGasCloud(
    ctx: CanvasRenderingContext2D,
    gc: HorseGasCloudVfx,
    worldTime: number
  ): void {
    const frac = Math.max(0, Math.min(1, gc.life / Math.max(0.01, gc.maxLife)));
    const fadeIn = Math.min(1, (1 - frac) * 7 + 0.25);
    const alpha = Math.min(1, frac * 2.1) * fadeIn;

    ctx.save();
    if (gc.kind === 'nuke_column') {
      // Buoyancy-driven Sky-High Nuclear Fart radiation pillar + cauliflower mushroom cap
      const colW = gc.radius * 0.78;
      const colTop = Math.min(gc.y, ARENA.FLOOR_Y - 460);
      const colH = ARENA.FLOOR_Y - colTop;

      // Layered turbulent rising stem billows (buoyancy stretch instead of rigid box)
      const stemLayers = 9;
      for (let s = 0; s < stemLayers; s++) {
        const hNorm = s / (stemLayers - 1);
        const yPos = ARENA.FLOOR_Y - hNorm * colH;
        const sway = Math.sin(worldTime * 6.5 - hNorm * 5.2 + s) * (10 + hNorm * 14);
        const swell = colW * (0.62 - hNorm * 0.14 + Math.sin(worldTime * 9 + s * 1.4) * 0.06);
        ctx.fillStyle = `rgba(20, 83, 45, ${(0.58 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(gc.x + sway, yPos, swell * 0.72, colH / stemLayers * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(34, 197, 94, ${(0.52 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(gc.x + sway * 0.6, yPos, swell * 0.5, colH / stemLayers * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // White-lime hot inner fission core
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const coreGrad = ctx.createLinearGradient(gc.x - colW * 0.3, ARENA.FLOOR_Y, gc.x + colW * 0.3, colTop);
      coreGrad.addColorStop(0, `rgba(217, 249, 157, ${(0.78 * alpha).toFixed(3)})`);
      coreGrad.addColorStop(0.55, `rgba(132, 204, 22, ${(0.62 * alpha).toFixed(3)})`);
      coreGrad.addColorStop(1, `rgba(236, 252, 203, ${(0.45 * alpha).toFixed(3)})`);
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.roundRect(gc.x - colW * 0.22, colTop + 26, colW * 0.44, Math.max(20, colH - 26), 18);
      ctx.fill();
      ctx.restore();

      // Cauliflower multi-ring mushroom cap with lit underside
      const capY = colTop + 34;
      const capR = gc.radius * 1.22;
      for (let i = -3; i <= 3; i++) {
        const t = i / 3;
        const lx = gc.x + t * capR * 0.92 + Math.sin(worldTime * 5 + i) * 4;
        const ly = capY + Math.abs(t) * 26 + Math.cos(worldTime * 6.5 + i * 1.3) * 5;
        const lr = capR * (0.48 - Math.abs(t) * 0.14);
        ctx.fillStyle = `rgba(21, 128, 61, ${(0.78 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(163, 230, 53, ${(0.58 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(lx - t * 6, ly - lr * 0.18, lr * 0.64, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ground shock collar + pressure haze
      ctx.strokeStyle = `rgba(190, 242, 100, ${(0.88 * alpha).toFixed(3)})`;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(gc.x, ARENA.FLOOR_Y - 6, gc.radius * (1.2 + (1 - frac) * 0.35), 24, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Buoyancy-driven Cauliflower Toxic Gas Plume (dark rim -> acid emerald -> hot lime core + drifting spores)
      const r = gc.radius * (0.88 + (1 - frac) * 0.28);
      const liftY = -(1 - frac) * 22;
      const lobes = 8;

      // Outer dark emerald shadow billows
      for (let i = 0; i < lobes; i++) {
        const ang = (i / lobes) * Math.PI * 2 + worldTime * (1.2 + (i % 3) * 0.28);
        const dist = r * (0.42 + (i % 2) * 0.16);
        const lx = gc.x + Math.cos(ang) * dist;
        const ly = gc.y + liftY + Math.sin(ang) * dist * 0.72;
        const lr = r * (0.46 + (i % 3) * 0.08);
        ctx.fillStyle = `rgba(20, 83, 45, ${(0.54 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Mid acid-green swirling cauliflower folds
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 - worldTime * 1.7 + 0.5;
        const dist = r * 0.28;
        const lx = gc.x + Math.cos(ang) * dist;
        const ly = gc.y + liftY * 1.15 + Math.sin(ang) * dist * 0.65;
        const lr = r * 0.42;
        ctx.fillStyle = `rgba(34, 197, 94, ${(0.52 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Luminous lime inner core & rising toxic embers
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const coreGrad = ctx.createRadialGradient(gc.x, gc.y + liftY, r * 0.08, gc.x, gc.y + liftY, r * 0.68);
      coreGrad.addColorStop(0, `rgba(217, 249, 157, ${(0.72 * alpha).toFixed(3)})`);
      coreGrad.addColorStop(0.5, `rgba(132, 204, 22, ${(0.42 * alpha).toFixed(3)})`);
      coreGrad.addColorStop(1, 'rgba(34, 197, 94, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(gc.x, gc.y + liftY, r * 0.68, 0, Math.PI * 2);
      ctx.fill();

      // Rising curl-drifting toxic motes
      ctx.fillStyle = `rgba(217, 249, 157, ${(0.75 * alpha).toFixed(3)})`;
      for (let m = 0; m < 4; m++) {
        const mx = gc.x + Math.sin(worldTime * 4.5 + m * 1.9 + gc.x * 0.02) * r * 0.55;
        const my = gc.y + liftY - (m * 10 + ((worldTime * 48 + m * 17) % 36));
        ctx.beginPath();
        ctx.arc(mx, my, 2.2 + (m % 2), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawGroundScorch(ctx: CanvasRenderingContext2D, gs: GroundScorchDecal): void {
    const t = gs.life / gs.maxLife;
    if (t <= 0.01) return;
    // Clean, razor-thin jagged floor fissure crack (ZERO solid black oval blob!)
    const heat = Math.max(0, (gs.life - (gs.maxLife - 1.1)) / 1.1);
    const fade = Math.min(1, t * 2.8);
    const halfW = Math.min(48, gs.radius * 0.72);
    ctx.save();
    ctx.translate(gs.x, gs.y + 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';

    // Thin dark fracture line along floor
    ctx.globalAlpha = 0.55 * fade;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-halfW, 1.5);
    ctx.lineTo(-halfW * 0.45, -1.2);
    ctx.lineTo(-halfW * 0.1, 1.8);
    ctx.lineTo(halfW * 0.38, -1.0);
    ctx.lineTo(halfW, 1.4);
    ctx.stroke();

    // Brief cooling ember hairline inside the crack
    if (heat > 0.04) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = heat * 0.62;
      ctx.strokeStyle = gs.hotColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-halfW * 0.72, 0.8);
      ctx.lineTo(-halfW * 0.32, -0.8);
      ctx.lineTo(0, 1.1);
      ctx.lineTo(halfW * 0.34, -0.6);
      ctx.lineTo(halfW * 0.7, 0.8);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawStageAtmosphere(
    ctx: CanvasRenderingContext2D,
    sim: DojoSimulation,
    dt: number
  ): void {
    if (this.qualityTier === 'LOW') return;

    if (sim.stageId === 'pagoda') {
      // Safe periodic distant storm lightning glow (<= 1 soft flash every 6.5s, strictly within photosensitivity limits)
      const cycle = sim.worldTime % 6.5;
      if (cycle < 0.22) {
        const boltAlpha = Math.sin((cycle / 0.22) * Math.PI) * 0.14;
        ctx.fillStyle = `rgba(191, 219, 254, ${boltAlpha.toFixed(3)})`;
        ctx.fillRect(-this.bgPadX, -180, ARENA.WIDTH + this.bgPadX * 2, ARENA.FLOOR_Y + 180);
      }

      // Diagonal animated storm rain streaks + ground splash ticks
      ctx.save();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
      ctx.lineWidth = 1.25;
      const count = this.qualityTier === 'HIGH' ? this.rainDrops.length : 30;
      for (let i = 0; i < count; i++) {
        const rd = this.rainDrops[i];
        rd.y += rd.speed * dt;
        rd.x -= rd.speed * 0.22 * dt;
        if (rd.y >= ARENA.FLOOR_Y) {
          // Subtle splash tick on wet slate floor
          ctx.globalAlpha = rd.alpha * 0.9;
          ctx.beginPath();
          ctx.ellipse(rd.x, ARENA.FLOOR_Y + 2, 5, 1.4, 0, 0, Math.PI * 2);
          ctx.stroke();
          rd.y = -20 - ((i * 19) % 120);
          rd.x = ((i * 173 + sim.worldTime * 40) % (ARENA.WIDTH + 500)) - 200;
          continue;
        }
        ctx.globalAlpha = rd.alpha;
        ctx.beginPath();
        ctx.moveTo(rd.x, rd.y);
        ctx.lineTo(rd.x - rd.len * 0.22, rd.y + rd.len);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (sim.stageId === 'lava') {
      // Buoyant curl-drifting volcanic embers rising from magma chasm
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const count = this.qualityTier === 'HIGH' ? this.lavaEmbers.length : 20;
      for (let i = 0; i < count; i++) {
        const em = this.lavaEmbers[i];
        em.y += em.vy * dt;
        em.x += (em.vx + Math.sin(sim.worldTime * 2.4 + em.phase) * 18) * dt;
        if (em.y < 40) {
          em.y = ARENA.FLOOR_Y + 8;
          em.x = ((i * 151 + sim.worldTime * 35) % ARENA.WIDTH);
        }
        const heightFade = Math.min(1, (em.y - 40) / 160);
        ctx.globalAlpha = em.alpha * heightFade;
        ctx.fillStyle = i % 3 === 0 ? '#fde047' : '#fb923c';
        ctx.beginPath();
        ctx.arc(em.x, em.y, em.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // Default 'dojo': gentle drifting twilight dust motes
    if (this.qualityTier === 'HIGH') {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.25)';
      for (const m of this.dustMotes) {
        ctx.globalAlpha = m.alpha;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawCinematicPostProcess(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    sim: DojoSimulation
  ): void {
    // 1. Subtle dynamic vignette (deepens slightly during Ult/Awakening/SlowMo to make silhouettes pop)
    const dramaticBoost =
      sim.awakeningCutsceneTimer > 0
        ? 0.22
        : sim.koSlowMoTimer > 0
          ? 0.24
          : sim.slowMoTimer > 0
            ? 0.14
            : sim.ultDarkenAlpha * 0.2;
    const vigAlpha = Math.min(0.46, 0.18 + dramaticBoost);
    const cx = viewW * 0.5;
    const cy = viewH * 0.5;
    const outerR = Math.hypot(cx, cy);
    ctx.save();
    if (this.qualityTier !== 'LOW') {
      const vigImg = this.ensureVignetteCache(viewW, viewH);
      if (vigImg) {
        ctx.globalAlpha = vigAlpha;
        ctx.drawImage(vigImg, 0, 0, viewW, viewH);
        ctx.globalAlpha = 1;
      }
    }

    // 2. Event-driven Chromatic Aberration Edge Kick on heavy hits / ultimates (HUD remains 100% crisp)
    const chromaKick = Math.max(
      0,
      sim.chromaKick,
      (sim.shakeTrauma - 0.34) * 1.25,
      sim.slowMoTimer > 0 ? 0.38 : 0
    );
    if (this.qualityTier !== 'LOW' && chromaKick > 0.04) {
      const edgeW = Math.max(16, viewW * 0.055 * Math.min(1, chromaKick));
      const a = Math.min(0.28, chromaKick * 0.21);
      ctx.globalCompositeOperation = 'lighter';
      const leftGrad = ctx.createLinearGradient(0, 0, edgeW, 0);
      leftGrad.addColorStop(0, `rgba(239, 68, 68, ${a.toFixed(3)})`);
      leftGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, edgeW, viewH);

      const rightGrad = ctx.createLinearGradient(viewW, 0, viewW - edgeW, 0);
      rightGrad.addColorStop(0, `rgba(56, 189, 248, ${a.toFixed(3)})`);
      rightGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = rightGrad;
      ctx.fillRect(viewW - edgeW, 0, edgeW, viewH);
    }

    // 2.5 Overlapping Screen-Space Refractive Shockwave Ripples (HUD-isolated, bypassed on LOW quality)
    if (this.qualityTier !== 'LOW') {
      const baseScale = Math.max(viewW / 1280, viewH / 720);
      const mobileAdjust = viewW < 640 ? 0.72 : 1;
      const camScale = baseScale * (sim.cameraZoom + sim.cameraZoomKick) * mobileAdjust;
      const screenCenterX = viewW * 0.5 + sim.shakeOffsetX;
      const screenCenterY = viewH * (viewW < 640 ? 0.54 : 0.62) + sim.shakeOffsetY;

      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < sim.screenRipples.length; i++) {
        const sr = sim.screenRipples[i];
        if (!sr.active) continue;
        const t = sr.life / sr.maxLife;
        if (t <= 0.01) continue;
        const sx = screenCenterX + (sr.x - sim.cameraX) * camScale;
        const sy = screenCenterY + (sr.y - sim.cameraY) * camScale;
        const r = sr.radius * camScale;
        const chromaShift = Math.max(2, 8 * t * sr.strength);
        const segs = 28;
        const phase = i * 1.9 + (1 - t) * 4.5;

        const tracePerturbedRing = (ox: number, oy: number, rad: number, amp: number) => {
          ctx.beginPath();
          for (let s = 0; s <= segs; s++) {
            const ang = (s / segs) * Math.PI * 2;
            const wobble =
              1 +
              amp *
                (Math.sin(ang * 5 + phase) * 0.55 +
                  Math.cos(ang * 9 - phase * 1.4) * 0.35 +
                  Math.sin(ang * 13 + phase * 0.7) * 0.1);
            const px = ox + Math.cos(ang) * rad * wobble;
            const py = oy + Math.sin(ang) * rad * wobble;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        };

        // Outer crimson shifted refractive lens-bend ring
        ctx.globalAlpha = t * 0.36 * sr.strength;
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = Math.max(1.4, 4.2 * t);
        tracePerturbedRing(sx - chromaShift, sy, r, 0.045 * t);
        ctx.stroke();

        // Outer cyan shifted refractive lens-bend ring
        ctx.strokeStyle = '#38bdf8';
        tracePerturbedRing(sx + chromaShift, sy, r, 0.045 * t);
        ctx.stroke();

        // Crisp inner hot lensing crest
        ctx.globalAlpha = t * 0.52 * sr.strength;
        ctx.strokeStyle = sr.color;
        ctx.lineWidth = Math.max(1.1, 2.6 * t);
        tracePerturbedRing(sx, sy, r * 0.93, 0.032 * t);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 2.6 Two-Tone Ink Impact Frame Converging Radial Speed Lines (HUD-isolated, honors reduceFlashing)
    if (!sim.reduceFlashing && sim.impactFlashFrames > 0) {
      const baseScale = Math.max(viewW / 1280, viewH / 720);
      const mobileAdjust = viewW < 640 ? 0.72 : 1;
      const camScale = baseScale * (sim.cameraZoom + sim.cameraZoomKick) * mobileAdjust;
      const screenCenterX = viewW * 0.5 + sim.shakeOffsetX;
      const screenCenterY = viewH * (viewW < 640 ? 0.54 : 0.62) + sim.shakeOffsetY;
      const ex = Math.max(viewW * 0.12, Math.min(viewW * 0.88, screenCenterX + (sim.impactEpicenterX - sim.cameraX) * camScale));
      const ey = Math.max(viewH * 0.14, Math.min(viewH * 0.86, screenCenterY + (sim.impactEpicenterY - sim.cameraY) * camScale));
      const spikeCount = 26;
      const maxSpan = Math.hypot(viewW, viewH) * 0.92;
      const spikeColor = sim.impactFlashInvert
        ? sim.impactFlashMode === 'crimson_black'
          ? '#ff1f44'
          : '#f8fafc'
        : '#09090b';

      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = spikeColor;
      ctx.globalAlpha = 0.78;
      for (let i = 0; i < spikeCount; i++) {
        const ang = (i / spikeCount) * Math.PI * 2 + (sim.impactFlashFrames * 0.17);
        const innerR = 72 + (i % 4) * 24;
        const spread = i % 3 === 0 ? 0.024 : 0.012;
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(ang) * innerR, ey + Math.sin(ang) * innerR);
        ctx.lineTo(ex + Math.cos(ang - spread) * maxSpan, ey + Math.sin(ang - spread) * maxSpan);
        ctx.lineTo(ex + Math.cos(ang + spread) * maxSpan, ey + Math.sin(ang + spread) * maxSpan);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 2.8 Cinematic KO Finisher Letterbox Bars (smoothly frames the lethal slow-motion blow)
    if (sim.koSlowMoTimer > 0) {
      ctx.globalCompositeOperation = 'source-over';
      const barH = Math.round(viewH * 0.085);
      ctx.fillStyle = 'rgba(4, 5, 10, 0.92)';
      ctx.fillRect(0, 0, viewW, barH);
      ctx.fillRect(0, viewH - barH, viewW, barH);
    }

    // 3. Event-driven outer-edge anime radial speed lines (strictly off center playfield, isolated from HUD)
    const speedIntensity = Math.max(
      0,
      (sim.shakeTrauma - 0.48) * 1.9,
      sim.koSlowMoTimer > 0 ? 0.85 : 0
    );
    if (speedIntensity > 0.05) {
      const clamped = Math.min(1, speedIntensity);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ffffff';
      const lineCount = 16;
      for (let i = 0; i < lineCount; i++) {
        const ang = (i / lineCount) * Math.PI * 2 + Math.floor(sim.worldTime * 24) * 0.13;
        const innerR = outerR * (0.78 - clamped * 0.08 + (i % 3) * 0.025);
        const x1 = cx + Math.cos(ang) * innerR;
        const y1 = cy + Math.sin(ang) * innerR;
        const x2 = cx + Math.cos(ang) * (outerR * 1.04);
        const y2 = cy + Math.sin(ang) * (outerR * 1.04);
        ctx.globalAlpha = clamped * (i % 2 === 0 ? 0.22 : 0.12);
        ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.1;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawHorseMudProjectile(ctx: CanvasRenderingContext2D, mp: HorseMudProjectileVfx): void {
    ctx.save();

    // Tapered velocity motion trail behind flying brown mud/poop blob!
    const speed = Math.hypot(mp.vx, mp.vy);
    if (speed > 40) {
      const ux = mp.vx / speed;
      const uy = mp.vy / speed;
      const trailLen = Math.min(42, speed * 0.065);
      const px = -uy;
      const py = ux;
      ctx.fillStyle = 'rgba(120, 53, 15, 0.58)';
      ctx.beginPath();
      ctx.moveTo(mp.x + px * mp.radius * 0.72, mp.y + py * mp.radius * 0.72);
      ctx.lineTo(mp.x - ux * trailLen, mp.y - uy * trailLen);
      ctx.lineTo(mp.x - px * mp.radius * 0.72, mp.y - py * mp.radius * 0.72);
      ctx.closePath();
      ctx.fill();
    }

    ctx.translate(mp.x, mp.y);
    ctx.rotate(mp.spin);

    // Shaded organic flying brown mud/poop blob (rounded multi-lobe silhouette)
    ctx.fillStyle = '#451A03';
    ctx.beginPath();
    ctx.arc(0, 0, mp.radius, 0, Math.PI * 2);
    ctx.arc(mp.radius * 0.45, -mp.radius * 0.25, mp.radius * 0.62, 0, Math.PI * 2);
    ctx.arc(-mp.radius * 0.4, mp.radius * 0.22, mp.radius * 0.56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#78350F';
    ctx.beginPath();
    ctx.arc(-mp.radius * 0.15, -mp.radius * 0.2, mp.radius * 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Specular wet mud sheen
    ctx.fillStyle = '#D97706';
    ctx.globalAlpha = 0.58;
    ctx.beginPath();
    ctx.arc(-mp.radius * 0.28, -mp.radius * 0.34, mp.radius * 0.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawHorseWhipArc(ctx: CanvasRenderingContext2D, wa: HorseWhipArcVfx): void {
    const frac = Math.max(0, Math.min(1, wa.life / Math.max(0.01, wa.maxLife)));
    ctx.save();
    ctx.lineCap = 'round';

    // Outer mahogany leather whip motion trail
    ctx.strokeStyle = wa.color || '#F59E0B';
    ctx.globalAlpha = frac * 0.92;
    ctx.lineWidth = 6 * frac + 1.8;
    ctx.beginPath();
    ctx.moveTo(wa.x1, wa.y1);
    ctx.quadraticCurveTo(wa.cx, wa.cy, wa.x2, wa.y2);
    ctx.stroke();

    // Incandescent white-gold Mach-crack core
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#FEF9C3';
    ctx.lineWidth = 2.6 * frac + 0.8;
    ctx.stroke();

    // Golden-orange Mach-cone shockwave rings anchored at the exact whip crack point!
    const tipAng = Math.atan2(wa.y2 - wa.cy, wa.x2 - wa.cx);
    ctx.save();
    ctx.translate(wa.x2, wa.y2);
    ctx.rotate(tipAng);
    for (let ring = 0; ring < 2; ring++) {
      const expand = (1 - frac) * (24 + ring * 14) + 8 + ring * 6;
      ctx.strokeStyle = ring === 0 ? '#FACC15' : '#F97316';
      ctx.globalAlpha = frac * (0.9 - ring * 0.25);
      ctx.lineWidth = (3.4 - ring) * frac + 1.2;
      ctx.beginPath();
      ctx.ellipse(-ring * 8, 0, expand * 0.36, expand * 0.92, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Sonic crack starburst at exact whip impact point
    const starR = 16 * frac + 4;
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = frac;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? starR : starR * 0.28;
      const a = (i * Math.PI) / 4;
      const px = wa.x2 + Math.cos(a) * r;
      const py = wa.y2 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawHorseNeighWave(ctx: CanvasRenderingContext2D, nw: HorseNeighWaveVfx): void {
    const frac = Math.max(0, Math.min(1, nw.life / Math.max(0.01, nw.maxLife)));
    const baseAng = nw.facing === 1 ? 0 : Math.PI;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let ring = 0; ring < 3; ring++) {
      const r = Math.max(8, nw.radius - ring * 22);
      ctx.strokeStyle = ring === 0 ? '#FEF08A' : nw.color || '#EF4444';
      ctx.globalAlpha = frac * (0.9 - ring * 0.22);
      ctx.lineWidth = (7 - ring * 1.8) * frac + 1.5;
      ctx.beginPath();
      ctx.arc(nw.x, nw.y, r, baseAng - 0.85, baseAng + 0.85);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawGaggingStatusIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    worldTime: number
  ): void {
    const bob = Math.sin(worldTime * 11) * 3.5;
    const wobble = Math.sin(worldTime * 15) * 0.1;
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(wobble);

    // Rising nauseous multi-tone toxic green bubbles with specular highlights
    for (let i = 0; i < 4; i++) {
      const phase = (worldTime * 1.8 + i * 0.25) % 1;
      const bx = (i - 1.5) * 9.5 + Math.sin(worldTime * 6 + i) * 2.5;
      const by = -12 - phase * 22;
      const br = 2.6 + (1 - phase) * 2.6;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(132, 204, 22, 0.82)' : 'rgba(21, 128, 61, 0.78)';
      ctx.strokeStyle = 'rgba(217, 249, 157, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Specular bubble shine dot
      ctx.fillStyle = '#ECFCCB';
      ctx.beginPath();
      ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }

    // Green nauseated gagging face badge
    ctx.fillStyle = '#4D7C0F';
    ctx.strokeStyle = '#BEF264';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Squeezed > < sick eyes
    ctx.strokeStyle = '#ECFCCB';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(-2.5, -2);
    ctx.lineTo(-6, 0);
    ctx.moveTo(6, -4);
    ctx.lineTo(2.5, -2);
    ctx.lineTo(6, 0);
    ctx.stroke();

    // Wavy queasy gagging mouth
    ctx.beginPath();
    ctx.moveTo(-5.5, 5);
    ctx.quadraticCurveTo(-2.5, 2.5, 0, 5);
    ctx.quadraticCurveTo(2.5, 7.5, 5.5, 4.5);
    ctx.stroke();

    ctx.restore();
  }

  private drawHorseCutsceneScreenOverlay(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    elapsed: number,
    exit: number,
    worldTime: number
  ): void {
    const act1End = COMBAT_TUNING.HORSE_AWAKENING_ACT1_END;
    const act2End = COMBAT_TUNING.HORSE_AWAKENING_ACT2_END;

    ctx.save();
    if (elapsed < act1End) {
      // Act I (0–5s): Dramatic golden-crimson headline "THE REAL HORSE STANDS UP"
      const enter = Math.min(1, elapsed / 0.55);
      const fadeOut = Math.min(1, (act1End - elapsed) / 0.45);
      const alpha = enter * fadeOut * exit;
      const fontSize = Math.round(Math.max(28, Math.min(viewW * 0.056, 66)));
      ctx.globalAlpha = alpha;
      ctx.font = `italic 900 ${fontSize}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#040509';
      ctx.strokeText('THE REAL HORSE STANDS UP', viewW * 0.5, viewH * 0.2);
      ctx.fillStyle = '#FEF08A';
      ctx.fillText('THE REAL HORSE STANDS UP', viewW * 0.5, viewH * 0.2);
    } else if (elapsed < act2End) {
      // Act II (5–10s): Sunglasses glint "TING!" callout right when shades snap on (7.4s–9.6s)
      if (elapsed >= 7.35 && elapsed <= 9.7) {
        const popT = Math.min(1, (elapsed - 7.35) / 0.18);
        const fadeOut = Math.min(1, (9.7 - elapsed) / 0.35);
        const scale = 1.35 - popT * 0.35;
        ctx.save();
        ctx.translate(viewW * 0.5, viewH * 0.22);
        ctx.scale(scale, scale);
        ctx.rotate(-0.06);
        ctx.globalAlpha = Math.min(1, popT * 2) * fadeOut * exit;
        const fontSize = Math.round(Math.max(38, Math.min(viewW * 0.072, 84)));
        ctx.font = `italic 900 ${fontSize}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#040509';
        ctx.strokeText('TING!', 0, 0);
        ctx.fillStyle = '#FACC15';
        ctx.fillText('TING!', 0, 0);
        ctx.restore();
      }
    } else {
      // Act III (10–15s): Impact typography stamp "APEX STALLION"
      const slamT = Math.min(1, (elapsed - act2End) / 0.2);
      const scalePop = 1.42 - slamT * 0.42;
      const pulse = 1 + Math.sin(worldTime * 14) * 0.025;
      const fontSize = Math.round(Math.max(38, Math.min(viewW * 0.078, 92)));
      ctx.save();
      ctx.translate(viewW * 0.5, viewH * 0.22);
      ctx.scale(scalePop * pulse, scalePop * pulse);
      ctx.rotate(-0.03);
      ctx.globalAlpha = Math.min(1, slamT * 2) * exit;
      ctx.font = `italic 900 ${fontSize}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#DC2626';
      ctx.fillText('APEX STALLION', 4, 3);
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#040509';
      ctx.strokeText('APEX STALLION', 0, 0);
      ctx.fillStyle = '#FEF08A';
      ctx.fillText('APEX STALLION', 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
}


