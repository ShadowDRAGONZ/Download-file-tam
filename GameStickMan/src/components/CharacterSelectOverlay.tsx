import React, { useEffect, useRef, useState } from 'react';
import { DojoRenderer } from '../game/renderer';
import { computeSkeletonPose, createScarf, stepScarfVerlet } from '../game/rig';
import {
  ARENA_STAGES,
  FIGHTER_LIST,
  type ArenaStageId,
  getFighterProfile,
  type BotDifficulty,
  type BotFighterChoice,
  type FighterAction,
  type FighterId,
  type FighterProfile,
  type FighterState,
  type CareerRecords,
  type GameMode,
} from '../game/types';
import { exportSelectedFighterZip } from '../utils/fighterExport';
import { exportFullGameZip } from '../utils/fullGameExport';
import { sanitizeRoomCode, type PvpLobbyState } from '../game/netPvp';

interface FighterPreviewCanvasProps {
  fighterId: FighterId;
  selected: boolean;
}

const previewRenderer = new DojoRenderer();

const FighterPreviewCanvas: React.FC<FighterPreviewCanvasProps> = ({ fighterId, selected }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scarf = createScarf(0, -68, 1);
    const dummyState: FighterState = {
      id: 'player',
      slot: 'player',
      isDummy: false,
      useFighterRig: true,
      fighterId,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: true,
      jumpsLeft: 2,
      coyoteTimer: 0,
      hp: 1000,
      maxHp: 1000,
      ghostHp: 1000,
      energy: 100,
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
      guardStamina: 100,
      maxGuardStamina: 100,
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
      ultCenterX: 0,
      ultCenterY: 0,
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
      shadowDashTargetX: 0,
      lockoutWindowTimer: 0,
      skillLockoutTimer: 0,
      adminLockoutDashActive: false,
      adminRmBeamFired: false,
      adminTerminalLog: '> ready_',
      adminTerminalFlash: 0,
      adminSpikeEnergyAwarded: 0,
      adminBlocks: 2,
      adminM1Charge: 0,
      adminActiveSkill: 'none',
      adminFirewallTimer: 0,
      adminFirewallTriggered: false,
      adminFloatTimer: 0,
      adminSaveStateActive: false,
      adminSaveStateX: 0,
      adminSaveStateY: 0,
      adminSaveStateFacing: 1,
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
      scarf,
    };

    const flourishSeq: FighterAction[] =
      fighterId === 'azure' ||
      fighterId === 'tdl' ||
      fighterId === 'admin' ||
      fighterId === 'american' ||
      fighterId === 'realman' ||
      fighterId === 'horse' ||
      fighterId === 'physicist'
        ? ['attack1', 'attack2', 'attack4']
        : fighterId === 'strength'
          ? ['attack1', 'attack2', 'attack3']
          : ['attack1', 'attack3'];
    let flourishIdx = 0;
    let cooldown = selectedRef.current ? 0.55 : 1.8;
    let worldTime =
      fighterId === 'azure'
        ? 1.4
        : fighterId === 'void'
          ? 2.7
          : fighterId === 'tdl'
            ? 3.9
            : fighterId === 'admin'
              ? 4.8
              : fighterId === 'american'
                ? 5.6
                : fighterId === 'strength'
                  ? 6.3
                  : fighterId === 'realman'
                    ? 7.1
                    : fighterId === 'horse'
                      ? 7.9
                      : fighterId === 'physicist'
                        ? 8.7
                        : 0;
    let lastNow = performance.now();
    let rafId = 0;

    const renderLoop = (now: number) => {
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      worldTime += dt;

      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(120, Math.round(rect.width));
      const cssH = Math.max(88, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      if (dummyState.action === 'idle') {
        if (fighterId !== 'scp097') {
        cooldown -= dt;
        if (cooldown <= 0) {
          const nextAction = flourishSeq[flourishIdx % flourishSeq.length];
          flourishIdx += 1;
          dummyState.action = nextAction;
          dummyState.actionTime = 0;
          dummyState.actionDuration = nextAction === 'attack1' ? 0.34 : 0.48;
          cooldown = selectedRef.current ? 1.65 : 3.4;
        }
        }
      } else {
        dummyState.actionTime += dt;
        if (dummyState.actionTime >= dummyState.actionDuration) {
          dummyState.action = 'idle';
          dummyState.actionTime = 0;
          dummyState.actionDuration = 0;
        }
      }

      const pose = computeSkeletonPose(dummyState, worldTime);
      stepScarfVerlet(scarf, pose.neck.x, pose.neck.y, 1, worldTime, dt);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      previewRenderer.renderPreview(
        ctx,
        fighterId,
        pose,
        scarf,
        cssW,
        cssH,
        worldTime,
        selectedRef.current
      );

      rafId = window.requestAnimationFrame(renderLoop);
    };

    rafId = window.requestAnimationFrame(renderLoop);
    return () => window.cancelAnimationFrame(rafId);
  }, [fighterId]);

  return (
    <canvas
      ref={canvasRef}
      data-testid={`preview-canvas-${fighterId}`}
      className="block h-full w-full"
    />
  );
};

interface CharacterSelectOverlayProps {
  selectedFighterId: FighterId;
  stageId: ArenaStageId;
  gameMode: GameMode;
  botDifficulty: BotDifficulty;
  botFighterChoice: BotFighterChoice;
  bestOfRounds: 1 | 3;
  careerRecords: CareerRecords;
  onSetBestOfRounds: (rounds: 1 | 3) => void;
  muted: boolean;
  isFullscreen: boolean;
  onSelectFighter: (id: FighterId) => void;
  onSelectStage: (stage: ArenaStageId) => void;
  onSetGameMode: (mode: GameMode) => void;
  onSetBotDifficulty: (difficulty: BotDifficulty) => void;
  onSetBotFighterChoice: (choice: BotFighterChoice) => void;
  onEnterArena: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  pvpLobby: PvpLobbyState;
  onPvpCreateRoom: () => void;
  onPvpJoinRoom: (code: string) => void;
  onPvpQuickMatch: () => void;
  onPvpToggleReady: () => void;
  onPvpLeaveRoom: () => void;
}

const STAT_ROWS: Array<{ key: keyof FighterProfile['stats']; label: string }> = [
  { key: 'speed', label: 'Speed' },
  { key: 'power', label: 'Power' },
  { key: 'range', label: 'Range' },
  { key: 'technique', label: 'Tech' },
];

const BOT_SHORT_LABELS: Partial<Record<FighterId, string>> = {
  crimson: 'Crimson',
  azure: 'Azure',
  void: 'Void',
  tdl: 'TDL',
  admin: 'Admin',
  american: 'American',
  strength: 'Strength',
  realman: 'Real Man',
  physicist: 'The Physicist',
  scp097: 'SCP-097',
};

const BOT_OPPONENT_OPTIONS: Array<{ value: BotFighterChoice; label: string }> = [
  { value: 'random', label: 'Random' },
  ...FIGHTER_LIST.map((fighter) => ({
    value: fighter.id as BotFighterChoice,
    label: BOT_SHORT_LABELS[fighter.id] ?? fighter.name,
  })),
];

export const CharacterSelectOverlay: React.FC<CharacterSelectOverlayProps> = ({
  selectedFighterId,
  stageId,
  gameMode,
  botDifficulty,
  botFighterChoice,
  bestOfRounds,
  careerRecords,
  onSetBestOfRounds,
  muted,
  isFullscreen,
  onSelectFighter,
  onSelectStage,
  onSetGameMode,
  onSetBotDifficulty,
  onSetBotFighterChoice,
  onEnterArena,
  onToggleMute,
  onToggleFullscreen,
  pvpLobby,
  onPvpCreateRoom,
  onPvpJoinRoom,
  onPvpQuickMatch,
  onPvpToggleReady,
  onPvpLeaveRoom,
}) => {
  const [roomInput, setRoomInput] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const active = getFighterProfile(selectedFighterId);
  const cardRefs = useRef<Partial<Record<FighterId, HTMLButtonElement | null>>>({});
  const botOpponentTrackRef = useRef<HTMLDivElement | null>(null);
  const [botScrollState, setBotScrollState] = useState({ canLeft: false, canRight: false });
  const [exporting, setExporting] = useState(false);
  const [exportedFlash, setExportedFlash] = useState(false);
  const flashTimerRef = useRef<number | null>(null);
  const [exportingFullGame, setExportingFullGame] = useState(false);
  const [exportedFullGameFlash, setExportedFullGameFlash] = useState(false);
  const fullGameFlashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const el = cardRefs.current[selectedFighterId];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedFighterId]);

  const updateBotScrollState = () => {
    const el = botOpponentTrackRef.current;
    if (!el) return;
    const canLeft = el.scrollLeft > 2;
    const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setBotScrollState((prev) =>
      prev.canLeft === canLeft && prev.canRight === canRight ? prev : { canLeft, canRight }
    );
  };

  useEffect(() => {
    if (gameMode !== 'bot') return;
    const raf = window.requestAnimationFrame(updateBotScrollState);
    window.addEventListener('resize', updateBotScrollState);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateBotScrollState);
    };
  }, [gameMode]);

  const handleScrollBotOpponents = (delta: -1 | 1) => {
    const el = botOpponentTrackRef.current;
    if (!el) return;
    el.scrollBy({ left: delta * 180, behavior: 'smooth' });
  };

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      if (fullGameFlashTimerRef.current !== null) {
        window.clearTimeout(fullGameFlashTimerRef.current);
      }
    };
  }, []);

  const handleExportSource = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportSelectedFighterZip(selectedFighterId);
      setExportedFlash(true);
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => {
        setExportedFlash(false);
      }, 1100);
    } finally {
      setExporting(false);
    }
  };

  const handleExportFullGame = async () => {
    if (exportingFullGame) return;
    setExportingFullGame(true);
    try {
      await exportFullGameZip();
      setExportedFullGameFlash(true);
      if (fullGameFlashTimerRef.current !== null) {
        window.clearTimeout(fullGameFlashTimerRef.current);
      }
      fullGameFlashTimerRef.current = window.setTimeout(() => {
        setExportedFullGameFlash(false);
      }, 1100);
    } finally {
      setExportingFullGame(false);
    }
  };

  const handleStepFighter = (delta: -1 | 1) => {
    const idx = FIGHTER_LIST.findIndex((f) => f.id === selectedFighterId);
    const nextIdx = (idx + delta + FIGHTER_LIST.length) % FIGHTER_LIST.length;
    onSelectFighter(FIGHTER_LIST[nextIdx].id);
  };

  return (
    <div
      data-testid="character-select"
      className="fixed inset-0 z-30 flex flex-col justify-between overflow-x-hidden overflow-y-auto bg-gradient-to-b from-[#07080C]/90 via-[#090B12]/76 to-[#07080C]/94 px-3 py-2.5 sm:px-6 sm:py-4 [@media(max-height:520px)]:py-1.5"
    >
      {/* Top Header: Calligraphic Crimson Edge Crest + Mode Controls + Landscape/Audio */}
      <header className="mx-auto flex w-full max-w-6xl flex-col gap-2 [@media(max-height:520px)]:gap-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <svg
              viewBox="0 0 360 56"
              className="h-8 sm:h-11 [@media(max-height:520px)]:h-6 w-auto shrink-0"
              role="img"
              aria-label="Crimson Edge"
            >
              <path
                d="M8 46 Q 170 30 352 40"
                stroke={active.theme.glow}
                strokeWidth="4.5"
                strokeLinecap="round"
                fill="none"
                opacity="0.92"
              />
              <text
                x="8"
                y="34"
                fill="#F8FAFC"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="800"
                fontStyle="italic"
                fontSize="36"
                letterSpacing="3"
              >
                CRIMSON EDGE
              </text>
            </svg>
            <span className="hidden lg:inline-block text-xs font-semibold uppercase tracking-[0.2em] text-[#94A3B8] whitespace-nowrap">
              Ink-Wash Stickman Dojo
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Primary Mode Segmented Control */}
            <div
              role="group"
              aria-label="Arena mode"
              className="inline-flex border border-[#2B3040] bg-[#0D0F17]/95"
            >
              <button
                type="button"
                data-testid="mode-training"
                aria-pressed={gameMode === 'training'}
                onClick={() => onSetGameMode('training')}
                className={`h-8 sm:h-9 [@media(max-height:520px)]:h-7 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap cursor-pointer ${
                  gameMode === 'training'
                    ? 'text-white'
                    : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
                style={
                  gameMode === 'training'
                    ? { backgroundColor: active.theme.primary }
                    : undefined
                }
              >
                Training
              </button>
              <button
                type="button"
                data-testid="mode-bot"
                aria-pressed={gameMode === 'bot'}
                onClick={() => onSetGameMode('bot')}
                className={`h-8 sm:h-9 [@media(max-height:520px)]:h-7 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider border-l border-[#2B3040] transition-colors whitespace-nowrap cursor-pointer ${
                  gameMode === 'bot' ? 'text-white' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
                style={
                  gameMode === 'bot'
                    ? { backgroundColor: active.theme.primary }
                    : undefined
                }
              >
                1v1 Bot
              </button>
              <button
                type="button"
                data-testid="mode-arcade"
                aria-pressed={gameMode === 'arcade'}
                onClick={() => onSetGameMode('arcade')}
                className={`h-8 sm:h-9 [@media(max-height:520px)]:h-7 px-2 sm:px-3 text-[10px] sm:text-xs font-bold uppercase tracking-wider border-l border-[#2B3040] transition-colors whitespace-nowrap cursor-pointer ${
                  gameMode === 'arcade' ? 'text-white' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
                style={
                  gameMode === 'arcade'
                    ? { backgroundColor: active.theme.primary }
                    : undefined
                }
              >
                Arcade
              </button>
              <button
                type="button"
                data-testid="mode-survival"
                aria-pressed={gameMode === 'survival'}
                onClick={() => onSetGameMode('survival')}
                className={`h-8 sm:h-9 [@media(max-height:520px)]:h-7 px-2 sm:px-3 text-[10px] sm:text-xs font-bold uppercase tracking-wider border-l border-[#2B3040] transition-colors whitespace-nowrap cursor-pointer ${
                  gameMode === 'survival' ? 'text-white' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
                style={
                  gameMode === 'survival'
                    ? { backgroundColor: active.theme.primary }
                    : undefined
                }
              >
                Survival
              </button>
              <button
                type="button"
                data-testid="mode-pvp"
                aria-pressed={gameMode === 'pvp'}
                onClick={() => onSetGameMode('pvp')}
                className={`h-8 sm:h-9 [@media(max-height:520px)]:h-7 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider border-l border-[#2B3040] transition-colors whitespace-nowrap cursor-pointer ${
                  gameMode === 'pvp' ? 'text-white' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
                style={
                  gameMode === 'pvp'
                    ? { backgroundColor: active.theme.primary }
                    : undefined
                }
              >
                Online PvP
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen and lock landscape'}
              title="Fullscreen & Lock Landscape"
              className="inline-flex items-center gap-1.5 h-8 sm:h-9 [@media(max-height:520px)]:h-7 px-2.5 sm:px-3 border border-[#2B3040] bg-[#11131B]/90 text-[#E2E8F0] hover:border-[#64748B] hover:text-white text-[11px] sm:text-xs font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-3.5 w-3.5 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {isFullscreen ? (
                  <>
                    <polyline points="4 14 10 14 10 20" />
                    <polyline points="20 10 14 10 14 4" />
                    <line x1="14" y1="10" x2="21" y2="3" />
                    <line x1="3" y1="21" x2="10" y2="14" />
                  </>
                ) : (
                  <>
                    <polyline points="15 3 21 3 21 9" />
                    <polyline points="9 21 3 21 3 15" />
                    <line x1="21" y1="3" x2="14" y2="10" />
                    <line x1="3" y1="21" x2="10" y2="14" />
                  </>
                )}
              </svg>
              <span className="hidden sm:inline">{isFullscreen ? 'Exit Full' : 'Landscape'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute / Unmute (M)"
              className="inline-flex h-8 w-8 sm:h-9 sm:w-9 [@media(max-height:520px)]:h-7 [@media(max-height:520px)]:w-7 items-center justify-center border border-[#2B3040] bg-[#11131B]/90 text-[#CBD5E1] hover:border-[#64748B] hover:text-white transition-colors cursor-pointer"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                {muted ? (
                  <>
                    <line x1="22" y1="9" x2="16" y2="15" />
                    <line x1="16" y1="9" x2="22" y2="15" />
                  </>
                ) : (
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                )}
              </svg>
            </button>

            <button
              type="button"
              data-testid="export-fighter-source-btn"
              onClick={handleExportSource}
              disabled={exporting}
              aria-label={`Export ${active.name} source code (.zip)`}
              title="Export Selected Fighter Code (.zip)"
              className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 [@media(max-height:520px)]:h-7 [@media(max-height:520px)]:w-7 items-center justify-center border bg-[#11131B]/90 transition-colors cursor-pointer disabled:opacity-60 ${
                exportedFlash
                  ? 'border-[#34D399] text-[#6EE7B7]'
                  : 'border-[#2B3040] text-[#CBD5E1] hover:border-[#64748B] hover:text-white'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {exportedFlash ? (
                  <polyline points="20 6 9 17 4 12" />
                ) : (
                  <>
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </>
                )}
              </svg>
            </button>

            <button
              type="button"
              data-testid="export-full-game-btn"
              onClick={handleExportFullGame}
              disabled={exportingFullGame}
              aria-label="Export Full Game Source (.zip)"
              title="Export Full Game Source (.zip)"
              className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 [@media(max-height:520px)]:h-7 [@media(max-height:520px)]:w-7 items-center justify-center border bg-[#11131B]/90 transition-colors cursor-pointer disabled:opacity-60 ${
                exportedFullGameFlash
                  ? 'border-[#34D399] text-[#6EE7B7]'
                  : 'border-[#2B3040] text-[#CBD5E1] hover:border-[#64748B] hover:text-white'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {exportedFullGameFlash ? (
                  <polyline points="20 6 9 17 4 12" />
                ) : (
                  <>
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                    <line x1="12" y1="11" x2="12" y2="17" />
                    <polyline points="9 14 12 17 15 14" />
                  </>
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Online 1v1 PvP Lobby Bar */}
        {gameMode === 'pvp' && (
          <div
            data-testid="pvp-lobby-bar"
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-[#252A38] bg-[#0D0F18]/94 px-3 py-2 sm:px-4"
          >
            {!pvpLobby.connected ? (
              <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="pvp-create-room"
                    disabled={pvpLobby.connecting}
                    onClick={onPvpCreateRoom}
                    className="h-8 px-3 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-white border border-[#3B4254] transition-colors cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: active.theme.primary }}
                  >
                    Create Room
                  </button>
                  <button
                    type="button"
                    data-testid="pvp-quick-match"
                    disabled={pvpLobby.connecting}
                    onClick={onPvpQuickMatch}
                    className="h-8 px-3 text-[11px] sm:text-xs font-bold uppercase tracking-wider border border-[#2B3040] bg-[#141724] text-[#E2E8F0] hover:border-[#64748B] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {pvpLobby.connecting ? 'Connecting...' : 'Quick Match'}
                  </button>
                  <div className="flex items-center border border-[#2B3040] bg-[#11131B]">
                    <input
                      type="text"
                      data-testid="pvp-room-input"
                      value={roomInput}
                      onChange={(e) => setRoomInput(sanitizeRoomCode(e.target.value))}
                      placeholder="CODE"
                      maxLength={4}
                      className="w-18 h-8 bg-transparent px-2 text-xs font-mono font-bold uppercase tracking-widest text-white placeholder-[#64748B] focus:outline-none"
                    />
                    <button
                      type="button"
                      data-testid="pvp-join-room"
                      disabled={pvpLobby.connecting || roomInput.length !== 4}
                      onClick={() => onPvpJoinRoom(roomInput)}
                      className="h-8 px-3 border-l border-[#2B3040] text-[11px] font-bold uppercase tracking-wider text-[#E2E8F0] hover:bg-[#1E2436] disabled:opacity-40 cursor-pointer"
                    >
                      Join
                    </button>
                  </div>
                </div>
                {pvpLobby.error && (
                  <span className="text-xs font-semibold text-[#F87171]">{pvpLobby.error}</span>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="px-2.5 py-1 border border-[#2B3040] bg-[#141724] text-xs font-mono font-bold tracking-widest text-white">
                    ROOM {pvpLobby.roomCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const shareUrl = `${window.location.origin}${window.location.pathname}?room=${pvpLobby.roomCode}`;
                      navigator.clipboard?.writeText(shareUrl).catch(() => {});
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 1800);
                    }}
                    className="h-7 px-2.5 border border-[#2B3040] bg-[#11131B] text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1] hover:text-white cursor-pointer"
                  >
                    {copiedLink ? 'Copied' : 'Copy Link'}
                  </button>
                  {pvpLobby.pingMs !== null && (
                    <span className="text-[11px] font-mono text-[#94A3B8]">
                      {pvpLobby.pingMs}ms
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="text-[#E2E8F0]">
                    P1: <strong>{pvpLobby.players.host ? pvpLobby.players.host.fighterId.toUpperCase() : 'OPEN'}</strong>{' '}
                    <span className={pvpLobby.players.host?.ready ? 'text-[#4ADE80]' : 'text-[#94A3B8]'}>
                      {pvpLobby.players.host?.ready ? '[READY]' : '[PICKING]'}
                    </span>
                  </span>
                  <span className="text-[#475569]">VS</span>
                  <span className="text-[#E2E8F0]">
                    P2: <strong>{pvpLobby.players.guest ? pvpLobby.players.guest.fighterId.toUpperCase() : 'WAITING...'}</strong>{' '}
                    {pvpLobby.players.guest && (
                      <span className={pvpLobby.players.guest.ready ? 'text-[#4ADE80]' : 'text-[#94A3B8]'}>
                        {pvpLobby.players.guest.ready ? '[READY]' : '[PICKING]'}
                      </span>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="pvp-ready-btn"
                    disabled={!pvpLobby.players.host || !pvpLobby.players.guest}
                    onClick={onPvpToggleReady}
                    className="h-8 px-3.5 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-40 cursor-pointer"
                    style={{
                      backgroundColor:
                        (pvpLobby.slot === 'host' ? pvpLobby.players.host?.ready : pvpLobby.players.guest?.ready)
                          ? '#16A34A'
                          : active.theme.primary,
                    }}
                  >
                    {(pvpLobby.slot === 'host' ? pvpLobby.players.host?.ready : pvpLobby.players.guest?.ready)
                      ? 'Ready ✓'
                      : 'Ready Up'}
                  </button>
                  <button
                    type="button"
                    onClick={onPvpLeaveRoom}
                    className="h-8 px-2.5 border border-[#2B3040] bg-[#11131B] text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Leave
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Arena Stage Selector Bar (3 Selectable Stages with custom SVG icons, zero emojis) */}
        <div
          data-testid="stage-selector-bar"
          className="flex flex-wrap items-center justify-between gap-2 border border-[#252A38] bg-[#0D0F18]/92 px-2.5 py-1.5 sm:px-4 sm:py-2 [@media(max-height:520px)]:py-1 w-full min-w-0"
        >
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-[#94A3B8] whitespace-nowrap">
            Arena Stage
          </span>
          <div role="group" aria-label="Arena Stage" className="inline-flex border border-[#2B3040] bg-[#11131B]">
            {ARENA_STAGES.map((st, idx) => {
              const isSelected = stageId === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  data-testid={`stage-btn-${st.id}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectStage(st.id)}
                  className={`h-7 sm:h-8 [@media(max-height:520px)]:h-6 px-2.5 sm:px-3.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                    idx > 0 ? 'border-l border-[#2B3040]' : ''
                  } ${
                    isSelected
                      ? 'text-white bg-[#1E2436]'
                      : 'text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#171B26]'
                  }`}
                  style={
                    isSelected
                      ? { boxShadow: `inset 0 -2px 0 0 ${st.accent}` }
                      : undefined
                  }
                >
                  {st.id === 'dojo' && (
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M11.5 9.8A4.8 4.8 0 0 1 6.2 4.5a4.8 4.8 0 1 0 5.3 5.3Z" />
                    </svg>
                  )}
                  {st.id === 'pagoda' && (
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M2.5 7.5 8 3l5.5 4.5M4 11.5h8M5.5 7.5v4M10.5 7.5v4M3 14h10" />
                    </svg>
                  )}
                  {st.id === 'lava' && (
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M2 13.5 6.2 5.5h3.6l4.2 8H2Z" />
                      <path d="M6.8 5.5c.2-1.2 1.2-2.2 1.2-3 0 .8 1 1.8 1.2 3" />
                    </svg>
                  )}
                  <span>{st.shortName}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 1v1 Bot Options Bar (Difficulty + Opponent Fighter) */}
        {(gameMode === 'arcade' || gameMode === 'survival') && (
          <div
            data-testid="mode-info-bar"
            className="flex flex-wrap items-center justify-between gap-2 border border-[#252A38] bg-[#0D0F18]/92 px-3 py-1.5 sm:px-4 sm:py-2 w-full"
          >
            <div className="text-[11px] sm:text-xs font-semibold text-[#CBD5E1]">
              {gameMode === 'arcade'
                ? '5-Stage Escalating Ladder · Dojo → Pagoda → Lava · +45% HP heal between floors'
                : 'Infinite Escalating Waves · +32% HP heal per wave · Survive as long as possible'}
            </div>
            <div className="flex items-center gap-3 text-[10px] sm:text-xs font-mono font-bold uppercase tracking-wider text-[#FBBF24]">
              {gameMode === 'arcade' ? (
                <>
                  <span>Best Floor: {careerRecords.arcadeBestFloor}/5</span>
                  <span>Clears: {careerRecords.arcadeClears}</span>
                </>
              ) : (
                <span>Best Wave: {careerRecords.survivalBestWave}</span>
              )}
            </div>
          </div>
        )}
        {gameMode === 'bot' && (
          <div
            data-testid="bot-config-bar"
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border border-[#252A38] bg-[#0D0F18]/92 px-2.5 py-1.5 sm:px-4 sm:py-2 [@media(max-height:520px)]:py-1 w-full min-w-0 overflow-hidden"
          >
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-[#94A3B8] whitespace-nowrap">
                AI Difficulty
              </span>
              <div role="group" aria-label="AI Difficulty" className="inline-flex border border-[#2B3040]">
                <button
                  type="button"
                  data-testid="difficulty-normal"
                  aria-pressed={botDifficulty === 'normal'}
                  onClick={() => onSetBotDifficulty('normal')}
                  className={`h-6 sm:h-7 px-2.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap cursor-pointer ${
                    botDifficulty === 'normal'
                      ? 'bg-[#252C3F] text-white'
                      : 'bg-transparent text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Normal
                </button>
                <button
                  type="button"
                  data-testid="difficulty-aggressive"
                  aria-pressed={botDifficulty === 'aggressive'}
                  onClick={() => onSetBotDifficulty('aggressive')}
                  className={`h-6 sm:h-7 px-2.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider border-l border-[#2B3040] transition-colors whitespace-nowrap cursor-pointer ${
                    botDifficulty === 'aggressive'
                      ? 'bg-[#991B1B] text-white'
                      : 'bg-transparent text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Aggressive
                </button>
              </div>
              <div role="group" aria-label="Match format" className="inline-flex border border-[#2B3040]">
                <button
                  type="button"
                  data-testid="format-bo1"
                  aria-pressed={bestOfRounds === 1}
                  onClick={() => onSetBestOfRounds(1)}
                  className={`h-6 sm:h-7 px-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap cursor-pointer ${
                    bestOfRounds === 1 ? 'bg-[#252C3F] text-white' : 'bg-transparent text-[#94A3B8] hover:text-white'
                  }`}
                >
                  BO1
                </button>
                <button
                  type="button"
                  data-testid="format-bo3"
                  aria-pressed={bestOfRounds === 3}
                  onClick={() => onSetBestOfRounds(3)}
                  className={`h-6 sm:h-7 px-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider border-l border-[#2B3040] transition-colors whitespace-nowrap cursor-pointer ${
                    bestOfRounds === 3 ? 'bg-[#B45309] text-white' : 'bg-transparent text-[#94A3B8] hover:text-white'
                  }`}
                >
                  BO3
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 max-w-full">
              <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-[#94A3B8] whitespace-nowrap shrink-0">
                Opponent
              </span>
              <div className="flex items-center min-w-0 flex-1 border border-[#2B3040] bg-[#090B12]/90">
                <button
                  type="button"
                  data-testid="bot-opponent-scroll-left"
                  aria-label="Scroll bot opponents left"
                  disabled={!botScrollState.canLeft}
                  onClick={() => handleScrollBotOpponents(-1)}
                  className="flex h-6 w-6 sm:h-7 sm:w-7 shrink-0 items-center justify-center border-r border-[#2B3040] bg-[#111420] text-[#CBD5E1] hover:bg-[#1C2233] hover:text-white disabled:opacity-30 disabled:cursor-default transition-colors cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </button>
                <div
                  ref={botOpponentTrackRef}
                  data-testid="bot-opponent-track"
                  role="group"
                  aria-label="Bot Opponent"
                  onScroll={updateBotScrollState}
                  className="flex items-center min-w-0 flex-1 overflow-x-auto scroll-smooth touch-pan-x [scrollbar-width:thin] [scrollbar-color:#334155_transparent]"
                >
                  {BOT_OPPONENT_OPTIONS.map((opt, idx) => {
                    const isActive = botFighterChoice === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        data-testid={`bot-choice-${opt.value}`}
                        aria-pressed={isActive}
                        onClick={() => onSetBotFighterChoice(opt.value)}
                        className={`h-6 sm:h-7 px-2.5 shrink-0 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap cursor-pointer ${
                          idx > 0 ? 'border-l border-[#2B3040]' : ''
                        } ${
                          isActive
                            ? 'bg-[#252C3F] text-white'
                            : 'bg-transparent text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  data-testid="bot-opponent-scroll-right"
                  aria-label="Scroll bot opponents right"
                  disabled={!botScrollState.canRight}
                  onClick={() => handleScrollBotOpponents(1)}
                  className="flex h-6 w-6 sm:h-7 sm:w-7 shrink-0 items-center justify-center border-l border-[#2B3040] bg-[#111420] text-[#CBD5E1] hover:bg-[#1C2233] hover:text-white disabled:opacity-30 disabled:cursor-default transition-colors cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Center Stage: Single Scrollable Horizontal 7-Fighter Carousel */}
      <section className="mx-auto my-2 sm:my-3 [@media(max-height:520px)]:my-1 flex w-full max-w-6xl flex-col items-center gap-2.5 [@media(max-height:520px)]:gap-1.5 shrink-0">
        <div className="relative flex w-full items-center gap-2 sm:gap-3">
          {/* Left Carousel Step Button (>= 44x44px touch target) */}
          <button
            type="button"
            data-testid="carousel-prev"
            aria-label="Previous fighter"
            onClick={() => handleStepFighter(-1)}
            className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center border border-[#2D3345] bg-[#0D1019]/92 text-[#E2E8F0] hover:border-[#64748B] hover:bg-[#171B2A] hover:text-white active:scale-95 transition-colors cursor-pointer"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>

          {/* Horizontal Snap-Scrolling 7-Fighter Track */}
          <div
            data-testid="roster-grid"
            className="flex flex-1 items-stretch gap-3 sm:gap-3.5 overflow-x-auto snap-x snap-mandatory scroll-smooth px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {FIGHTER_LIST.map((fighter) => {
              const isSelected = fighter.id === selectedFighterId;
              return (
                <button
                  key={fighter.id}
                  ref={(node) => {
                    cardRefs.current[fighter.id] = node;
                  }}
                  type="button"
                  data-testid={`fighter-card-${fighter.id}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectFighter(fighter.id)}
                  className={`group relative flex w-[184px] sm:w-[218px] lg:w-[238px] shrink-0 snap-center flex-col overflow-hidden border text-left transition-all duration-150 cursor-pointer ${
                    isSelected
                      ? 'bg-[#121520]/96 shadow-2xl'
                      : 'border-[#252A38] bg-[#0D0F17]/84 hover:border-[#475569] hover:bg-[#121520]/90'
                  }`}
                  style={
                    isSelected
                      ? {
                          borderColor: fighter.theme.glow,
                          boxShadow: `0 0 28px ${fighter.theme.primary}4A`,
                        }
                      : undefined
                  }
                >
                  <div
                    className="h-[3px] w-full transition-opacity"
                    style={{
                      backgroundColor: fighter.theme.glow,
                      opacity: isSelected ? 1 : 0.28,
                    }}
                  />

                  {/* Live Articulated Stickman Canvas Stage */}
                  <div
                    className={`relative w-full bg-gradient-to-b from-[#1E2A3F] to-[#2C3E5A] ${
                      gameMode === 'bot'
                        ? 'h-[146px] sm:h-[186px] lg:h-[214px] [@media(max-height:520px)]:h-[112px]'
                        : 'h-[164px] sm:h-[212px] lg:h-[246px] [@media(max-height:520px)]:h-[124px]'
                    }`}
                  >
                    <FighterPreviewCanvas fighterId={fighter.id} selected={isSelected} />
                    <div className="pointer-events-none absolute top-2 right-2.5 text-[10px] sm:text-xs font-display font-bold tracking-widest uppercase text-[#CBD5E1]">
                      {fighter.maxComboHits}-Hit
                    </div>
                  </div>

                  {/* Fighter Name & Archetype Metadata */}
                  <div className="flex flex-col gap-0.5 px-2.5 py-2 sm:px-3.5 sm:py-2.5 [@media(max-height:520px)]:px-2 [@media(max-height:520px)]:py-1.5 border-t border-[#222634]">
                    <h2 className="font-display italic text-base sm:text-xl lg:text-2xl [@media(max-height:520px)]:text-sm font-extrabold tracking-wide text-white uppercase leading-tight truncate">
                      {fighter.name}
                    </h2>
                    <p
                      className="text-[10px] sm:text-xs [@media(max-height:520px)]:text-[9px] font-semibold tracking-wider uppercase truncate"
                      style={{ color: isSelected ? fighter.theme.bright : '#94A3B8' }}
                    >
                      {fighter.weaponLabel} · {fighter.archetype}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Carousel Step Button (>= 44x44px touch target) */}
          <button
            type="button"
            data-testid="carousel-next"
            aria-label="Next fighter"
            onClick={() => handleStepFighter(1)}
            className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center border border-[#2D3345] bg-[#0D1019]/92 text-[#E2E8F0] hover:border-[#64748B] hover:bg-[#171B2A] hover:text-white active:scale-95 transition-colors cursor-pointer"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>

        {/* Compact 7-Fighter Carousel Position Indicators */}
        <div
          data-testid="carousel-dots"
          className="flex items-center justify-center gap-2"
          role="tablist"
          aria-label="Fighter roster indicators"
        >
          {FIGHTER_LIST.map((fighter, idx) => {
            const isSelected = fighter.id === selectedFighterId;
            return (
              <button
                key={fighter.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`Select ${fighter.name} (${idx + 1} of ${FIGHTER_LIST.length})`}
                onClick={() => onSelectFighter(fighter.id)}
                className="group flex h-5 items-center justify-center px-1 cursor-pointer"
              >
                <span
                  className="block h-1.5 transition-all duration-200"
                  style={{
                    width: isSelected ? '26px' : '9px',
                    backgroundColor: isSelected ? fighter.theme.glow : '#334155',
                  }}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Bottom Fighter Dossier: Archetype Stat Bars + Signature Kit + Enter Arena CTA */}
      <footer className="mx-auto w-full max-w-6xl border border-[#262B3A] bg-[#0E1018]/92 px-3 py-2 sm:px-5 sm:py-3.5 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-1.5 shrink-0">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-4">
          {/* Archetype Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-1.5 md:w-[24%] lg:w-[30%] shrink-0">
            {STAT_ROWS.map((stat) => {
              const val = active.stats[stat.key];
              return (
                <div key={stat.key} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-1 text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase">
                    <span className="text-[#94A3B8] truncate">{stat.label}</span>
                    <span className="font-display font-bold text-[#F8FAFC] tabular-nums shrink-0">
                      {val}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full bg-[#1C202E] overflow-hidden">
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${val}%`,
                        backgroundColor: active.theme.glow,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Moveset Summary */}
          <div className="hidden sm:grid sm:grid-cols-[1.05fr_1.15fr_1.35fr] gap-2.5 md:flex-1 border-t md:border-t-0 md:border-l border-[#232837] pt-2 md:pt-0 md:pl-4 text-[11px] leading-tight">
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-widest uppercase text-[#94A3B8]">
                S1 · {active.skills.skill1Short}
              </div>
              <div className="mt-0.5 font-semibold text-[#F1F5F9] whitespace-nowrap truncate">
                {active.skills.skill1Name}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-widest uppercase text-[#94A3B8]">
                S2 · {active.skills.skill2Short}
              </div>
              <div className="mt-0.5 font-semibold text-[#F1F5F9] whitespace-nowrap truncate">
                {active.skills.skill2Name}
              </div>
            </div>
            <div className="min-w-0">
              <div
                className="text-[10px] font-bold tracking-widest uppercase"
                style={{ color: active.theme.bright }}
              >
                Ultimate
              </div>
              <div className="mt-0.5 font-semibold text-white whitespace-nowrap truncate">
                {active.skills.ultName}
              </div>
            </div>
          </div>

          {/* Primary Enter Arena / Fight Bot CTA */}
          <div className="flex items-center justify-between gap-3 md:justify-end shrink-0">
            <span className="text-[11px] font-medium text-[#94A3B8] sm:hidden truncate">
              {active.skills.skill1Name} · {active.skills.ultName}
            </span>
            <button
              type="button"
              data-start="true"
              data-testid="enter-arena-btn"
              onClick={
                gameMode === 'pvp'
                  ? pvpLobby.connected
                    ? onPvpToggleReady
                    : onPvpQuickMatch
                  : onEnterArena
              }
              className="group relative inline-flex items-center justify-center gap-2 px-5 sm:px-8 [@media(max-height:520px)]:px-5 py-2 sm:py-3 [@media(max-height:520px)]:py-1.5 text-white font-display italic font-extrabold text-lg sm:text-2xl [@media(max-height:520px)]:text-lg tracking-[0.14em] uppercase blade-clip-left transition-transform duration-150 active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: active.theme.primary,
                color: active.id === 'physicist' || active.id === 'scp097' ? '#0F172A' : '#FFFFFF',
                boxShadow: `0 0 28px ${active.theme.primary}66`,
              }}
            >
              <span>
                {gameMode === 'pvp'
                  ? pvpLobby.connected
                    ? (pvpLobby.slot === 'host' ? pvpLobby.players.host?.ready : pvpLobby.players.guest?.ready)
                      ? 'Waiting...'
                      : 'Ready Up'
                    : 'Quick Match'
                  : gameMode === 'arcade'
                    ? 'Start Tower'
                    : gameMode === 'survival'
                      ? 'Start Survival'
                      : gameMode === 'bot'
                        ? 'Fight Bot'
                        : 'Enter Arena'}
              </span>
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-1"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14" />
                <path d="m13 5 7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
