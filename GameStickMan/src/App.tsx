/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppIntroCutscene } from './components/AppIntroCutscene';
import { CharacterSelectOverlay } from './components/CharacterSelectOverlay';
import { OtaUpdateBanner } from './components/OtaUpdateBanner';
import { APP_VERSION, checkForOtaUpdate, formatDisplayVersion, type OtaCheckResult } from './game/otaUpdater';
import { GameHud } from './components/GameHud';
import { OrientationOverlay, useOrientationLock } from './components/OrientationGuard';
import { TouchControls, type TouchInputCallbacks } from './components/TouchControls';
import {
  TrainingAdminDrawer,
  type TrainingAdminCallbacks,
} from './components/TrainingAdminDrawer';
import { ProceduralAudio } from './game/audio';
import { encodeInputBits, generateLocalRoomCode, PvpClient, sanitizeRoomCode, type PvpLobbyState } from './game/netPvp';
import { DojoRenderer } from './game/renderer';
import { createEmptyInput, DojoSimulation } from './game/simulation';
import {
  ARENA,
  FIGHTER_LIST,
  DEFAULT_CAREER_RECORDS,
  DEFAULT_GAME_PREFS,
  type CareerRecords,
  type ArenaStageId,
  type UserGamePrefs,
  type BotDifficulty,
  type BotFighterChoice,
  type DummyBehavior,
  type FighterId,
  type GameMode,
  type GameSpeedOption,
  type HudSnapshot,
} from './game/types';

function hudChanged(a: HudSnapshot, b: HudSnapshot): boolean {
  return (
    a.phase !== b.phase ||
    a.stageId !== b.stageId ||
    a.gameMode !== b.gameMode ||
    a.botDifficulty !== b.botDifficulty ||
    a.botFighterChoice !== b.botFighterChoice ||
    a.fighterId !== b.fighterId ||
    a.opponentFighterId !== b.opponentFighterId ||
    a.opponentIsDummy !== b.opponentIsDummy ||
    a.playerHp !== b.playerHp ||
    a.playerGhostHp !== b.playerGhostHp ||
    a.playerEnergy !== b.playerEnergy ||
    a.playerBlocking !== b.playerBlocking ||
    a.playerGuardStamina !== b.playerGuardStamina ||
    a.playerGuardCooldown !== b.playerGuardCooldown ||
    a.playerGuardBroken !== b.playerGuardBroken ||
    a.dummyHp !== b.dummyHp ||
    a.dummyGhostHp !== b.dummyGhostHp ||
    a.opponentEnergy !== b.opponentEnergy ||
    a.opponentUltimateReady !== b.opponentUltimateReady ||
    a.opponentGuardStamina !== b.opponentGuardStamina ||
    a.opponentGuardCooldown !== b.opponentGuardCooldown ||
    a.opponentGuardBroken !== b.opponentGuardBroken ||
    a.dummyMode !== b.dummyMode ||
    a.dummyHealing !== b.dummyHealing ||
    a.comboCount !== b.comboCount ||
    a.comboDamage !== b.comboDamage ||
    a.botComboCount !== b.botComboCount ||
    a.botComboDamage !== b.botComboDamage ||
    a.dashCooldown !== b.dashCooldown ||
    a.skill1Cooldown !== b.skill1Cooldown ||
    a.skill2Cooldown !== b.skill2Cooldown ||
    a.ultimateReady !== b.ultimateReady ||
    a.ultimateActive !== b.ultimateActive ||
    a.playerAwakeningTimer !== b.playerAwakeningTimer ||
    a.opponentAwakeningTimer !== b.opponentAwakeningTimer ||
    a.awakeningCutsceneActive !== b.awakeningCutsceneActive ||
    a.awakeningCutsceneStage !== b.awakeningCutsceneStage ||
    a.realManZCutsceneFullscreen !== b.realManZCutsceneFullscreen ||
    a.winner !== b.winner ||
    a.koBannerActive !== b.koBannerActive ||
    a.playerMaxCombo !== b.playerMaxCombo ||
    a.playerParries !== b.playerParries ||
    a.bestOfRounds !== b.bestOfRounds ||
    a.currentRound !== b.currentRound ||
    a.playerRoundWins !== b.playerRoundWins ||
    a.opponentRoundWins !== b.opponentRoundWins ||
    a.roundBannerText !== b.roundBannerText ||
    a.arcadeStage !== b.arcadeStage ||
    a.survivalWave !== b.survivalWave ||
    a.playerTotalDamage !== b.playerTotalDamage ||
    a.playerGuardBreaks !== b.playerGuardBreaks ||
    a.matchElapsedSec !== b.matchElapsedSec ||
    a.matchRank !== b.matchRank ||
    a.playerLockoutReady !== b.playerLockoutReady ||
    a.playerLockoutWindowTimer !== b.playerLockoutWindowTimer ||
    a.playerSkillLockoutTimer !== b.playerSkillLockoutTimer ||
    a.opponentSkillLockoutTimer !== b.opponentSkillLockoutTimer ||
    a.lockoutGrabActive !== b.lockoutGrabActive ||
    a.playerAdminBlocks !== b.playerAdminBlocks ||
    a.playerAdminM1Charge !== b.playerAdminM1Charge ||
    a.playerAdminSaveStateTimer !== b.playerAdminSaveStateTimer ||
    a.opponentAdminBlocks !== b.opponentAdminBlocks ||
    a.opponentAdminM1Charge !== b.opponentAdminM1Charge ||
    a.playerFreshHair !== b.playerFreshHair ||
    a.playerCombing !== b.playerCombing ||
    a.opponentFreshHair !== b.opponentFreshHair ||
    a.opponentCombing !== b.opponentCombing ||
    a.playerChainOpener !== b.playerChainOpener ||
    a.playerChainTimer !== b.playerChainTimer ||
    a.playerAuraWalkDebuffTimer !== b.playerAuraWalkDebuffTimer ||
    a.playerCancelledZDebuffTimer !== b.playerCancelledZDebuffTimer ||
    a.playerFlashStunTimer !== b.playerFlashStunTimer ||
    a.opponentAuraWalkDebuffTimer !== b.opponentAuraWalkDebuffTimer ||
    a.opponentCancelledZDebuffTimer !== b.opponentCancelledZDebuffTimer ||
    a.opponentFlashStunTimer !== b.opponentFlashStunTimer ||
    a.trainingNoCooldown !== b.trainingNoCooldown ||
    a.trainingInfiniteAwakening !== b.trainingInfiniteAwakening ||
    a.trainingP1GodMode !== b.trainingP1GodMode ||
    a.trainingDummyGodMode !== b.trainingDummyGodMode ||
    a.trainingDummyFighterId !== b.trainingDummyFighterId ||
    a.trainingDummyBehavior !== b.trainingDummyBehavior ||
    a.trainingForcedSkillId !== b.trainingForcedSkillId ||
    a.trainingAutoLoop !== b.trainingAutoLoop ||
    a.trainingAutoLoopCountdown !== b.trainingAutoLoopCountdown ||
    a.trainingGameSpeed !== b.trainingGameSpeed ||
    a.trainingShowHitboxes !== b.trainingShowHitboxes
  );
}

function parseFighterParam(raw: string | null): FighterId | null {
  if (
    raw === 'crimson' ||
    raw === 'azure' ||
    raw === 'void' ||
    raw === 'tdl' ||
    raw === 'admin' ||
    raw === 'american' ||
    raw === 'strength' ||
    raw === 'realman' ||
    raw === 'physicist' ||
    raw === 'scp097'
  ) {
    return raw;
  }
  return null;
}

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const simRef = useRef<DojoSimulation | null>(null);
  const rendererRef = useRef<DojoRenderer | null>(null);
  const audioRef = useRef<ProceduralAudio | null>(null);
  const pvpRef = useRef<PvpClient | null>(null);
  const pvpSeqRef = useRef<number>(0);
  const pvpTickRef = useRef<number>(0);
  const pvpLobbyRef = useRef<PvpLobbyState>({
    connected: false,
    connecting: false,
    roomCode: '',
    slot: null,
    pingMs: null,
    error: null,
    opponentLeft: false,
    players: { host: null, guest: null },
  });
  const introDoneRef = useRef(false);
  const [pvpLobby, setPvpLobby] = useState<PvpLobbyState>({
    connected: false,
    connecting: false,
    roomCode: '',
    slot: null,
    pingMs: null,
    error: null,
    opponentLeft: false,
    players: { host: null, guest: null },
  });

  // Unified keyboard + touch input hub (never triggers React renders)
  const keysHeldRef = useRef<Set<string>>(new Set());
  const touchMoveXRef = useRef(0);
  const touchJumpHeldRef = useRef(false);
  const touchBlockHeldRef = useRef(false);
  const edgeQueueRef = useRef({
    jump: false,
    attack: false,
    dash: false,
    block: false,
    skill1: false,
    skill2: false,
    subSkill: false,
    ultimate: false,
  });

  // Lazily construct simulation once (lands directly on Character Select unless ?autostart=1)
  if (!simRef.current) {
    const initialSim = new DojoSimulation();
    try {
      const savedStage = window.localStorage.getItem('crimson_edge_stage');
      if (savedStage === 'dojo' || savedStage === 'pagoda' || savedStage === 'lava') {
        initialSim.setStage(savedStage);
      }
    } catch {
      // Ignore storage access restrictions
    }
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const requestedFighter = parseFighterParam(params?.get('fighter') ?? null);
    if (requestedFighter) {
      initialSim.selectFighter(requestedFighter, false);
    }
    const requestedDifficulty = params?.get('difficulty');
    if (requestedDifficulty === 'normal' || requestedDifficulty === 'aggressive') {
      initialSim.setBotDifficulty(requestedDifficulty);
    }
    const requestedBot = params?.get('bot');
    if (
      requestedBot === 'random' ||
      requestedBot === 'crimson' ||
      requestedBot === 'azure' ||
      requestedBot === 'void' ||
      requestedBot === 'tdl' ||
      requestedBot === 'admin' ||
      requestedBot === 'american' ||
      requestedBot === 'strength' ||
      requestedBot === 'realman'
    ) {
      initialSim.setBotFighterChoice(requestedBot);
    }
    if (params?.get('mode') === 'bot') {
      initialSim.setGameMode('bot');
    }
    if (params?.get('autostart') === '1') {
      initialSim.resetAndRefill(false);
      initialSim.setPhase('playing');
    }
    simRef.current = initialSim;
  }
  if (!rendererRef.current) {
    rendererRef.current = new DojoRenderer();
  }
  useEffect(() => {
    const onVisibility = () => {
      audioRef.current?.handleVisibilityChange(document.hidden);
    };
    const onFirstGesture = () => {
      audioRef.current?.unlock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  useEffect(() => {
    const client = new PvpClient({
      onLobbyChange: (next) => {
        pvpLobbyRef.current = next;
        setPvpLobby(next);
      },
      onMatchStart: (hostFighter, guestFighter, mySlot) => {
        const sim = simRef.current;
        if (!sim) return;
        sim.startOnlinePvpMatch(hostFighter, guestFighter, mySlot);
        const snap = sim.getHudSnapshot();
        hudRef.current = snap;
        document.body.dataset.state = snap.phase;
        setHud(snap);
      },
      onGuestInput: (bits) => {
        simRef.current?.setRemoteGuestInput(bits);
      },
      onHostInput: (bits) => {
        simRef.current?.setRemoteHostInput(bits);
      },
      onGuestState: (gs) => {
        simRef.current?.applyGuestState(gs);
      },
      onPeerSync: (pkt) => {
        simRef.current?.applyRemotePeerSync(pkt);
      },
      onVitalsSync: (v) => {
        simRef.current?.applyServerVitals(v);
      },
      onHitConfirmed: (hit) => {
        simRef.current?.applyRemoteHitConfirmed(hit);
      },
      onCutsceneStart: (cs) => {
        simRef.current?.applyRemoteCutsceneStart(cs);
      },
      onStateSnapshot: (snap) => {
        const sim = simRef.current;
        if (sim && sim.gameMode === 'pvp' && sim.pvpRole === 'guest') {
          sim.applyNetSnapshot(snap);
        }
      },
    });
    pvpRef.current = client;

    // Auto-join invite link ?room=XXXX (strictly sanitized)
    const params = new URLSearchParams(window.location.search);
    const inviteCode = sanitizeRoomCode(params.get('room') ?? '');
    if (inviteCode.length === 4) {
      simRef.current?.setGameMode('pvp');
      const snap = simRef.current?.getHudSnapshot();
      if (snap) {
        hudRef.current = snap;
        setHud(snap);
      }
      client.connectRoom(inviteCode, simRef.current?.fighterId ?? 'crimson');
    }

    return () => {
      client.disconnect();
      pvpRef.current = null;
    };
  }, []);

  if (!audioRef.current) {
    audioRef.current = new ProceduralAudio();
    if (typeof window !== 'undefined') {
      (window as unknown as { __crimsonAudio?: ProceduralAudio }).__crimsonAudio = audioRef.current;
    }
  }

  const [hud, setHud] = useState<HudSnapshot>(() => simRef.current!.getHudSnapshot());
  const hudRef = useRef<HudSnapshot>(hud);
  const [muted, setMuted] = useState(false);
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);
  const [touchEditMode, setTouchEditMode] = useState(false);
  const [careerRecords, setCareerRecords] = useState<CareerRecords>(() => {
    try {
      const raw = window.localStorage.getItem('crimson_edge_records');
      if (!raw) return DEFAULT_CAREER_RECORDS;
      const p = JSON.parse(raw) as Partial<CareerRecords>;
      const clampInt = (v: unknown, max: number) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0;
      return {
        arcadeBestFloor: clampInt(p.arcadeBestFloor, 5),
        arcadeClears: clampInt(p.arcadeClears, 9999),
        survivalBestWave: clampInt(p.survivalBestWave, 9999),
      };
    } catch {
      return DEFAULT_CAREER_RECORDS;
    }
  });

  useEffect(() => {
    setCareerRecords((prev) => {
      let next = prev;
      if (hud.gameMode === 'arcade' && hud.phase === 'ko' && hud.winner === 'player') {
        const bestFloor = Math.max(prev.arcadeBestFloor, hud.arcadeStage);
        const clears = hud.arcadeStage >= hud.arcadeTotalStages ? prev.arcadeClears + 1 : prev.arcadeClears;
        if (bestFloor !== prev.arcadeBestFloor || clears !== prev.arcadeClears) {
          next = { ...prev, arcadeBestFloor: bestFloor, arcadeClears: clears };
        }
      } else if (hud.gameMode === 'survival' && hud.survivalWave > prev.survivalBestWave) {
        next = { ...prev, survivalBestWave: hud.survivalWave };
      }
      if (next !== prev) {
        try {
          window.localStorage.setItem('crimson_edge_records', JSON.stringify(next));
        } catch {
          // ignore storage quota
        }
      }
      return next;
    });
  }, [hud.gameMode, hud.phase, hud.winner, hud.arcadeStage, hud.arcadeTotalStages, hud.survivalWave]);
  const [gamePrefs, setGamePrefs] = useState<UserGamePrefs>(() => {
    try {
      const raw = window.localStorage.getItem('crimson_edge_prefs');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UserGamePrefs>;
        return {
          shakeScale: typeof parsed.shakeScale === 'number' ? Math.max(0, Math.min(1, parsed.shakeScale)) : DEFAULT_GAME_PREFS.shakeScale,
          reduceFlashing: Boolean(parsed.reduceFlashing),
          musicVolume: typeof parsed.musicVolume === 'number' ? Math.max(0, Math.min(1, parsed.musicVolume)) : DEFAULT_GAME_PREFS.musicVolume,
          sfxVolume: typeof parsed.sfxVolume === 'number' ? Math.max(0, Math.min(1, parsed.sfxVolume)) : DEFAULT_GAME_PREFS.sfxVolume,
          touchScale: typeof parsed.touchScale === 'number' ? Math.max(0.75, Math.min(1.3, parsed.touchScale)) : DEFAULT_GAME_PREFS.touchScale,
          touchOpacity: typeof parsed.touchOpacity === 'number' ? Math.max(0.35, Math.min(1, parsed.touchOpacity)) : DEFAULT_GAME_PREFS.touchOpacity,
          touchJoyOffsetX: typeof parsed.touchJoyOffsetX === 'number' ? Math.max(-160, Math.min(160, parsed.touchJoyOffsetX)) : 0,
          touchJoyOffsetY: typeof parsed.touchJoyOffsetY === 'number' ? Math.max(-140, Math.min(40, parsed.touchJoyOffsetY)) : 0,
          touchBtnOffsetX: typeof parsed.touchBtnOffsetX === 'number' ? Math.max(-160, Math.min(160, parsed.touchBtnOffsetX)) : 0,
          touchBtnOffsetY: typeof parsed.touchBtnOffsetY === 'number' ? Math.max(-140, Math.min(40, parsed.touchBtnOffsetY)) : 0,
        };
      }
    } catch {
      // Ignore malformed storage
    }
    return DEFAULT_GAME_PREFS;
  });

  const handleUpdatePrefs = useCallback((patch: Partial<UserGamePrefs>) => {
    setGamePrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem('crimson_edge_prefs', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    simRef.current?.setAccessibility(gamePrefs.shakeScale, gamePrefs.reduceFlashing);
    audioRef.current?.setMusicVolume(gamePrefs.musicVolume);
    audioRef.current?.setVolume(gamePrefs.sfxVolume);
  }, [gamePrefs.shakeScale, gamePrefs.reduceFlashing, gamePrefs.musicVolume, gamePrefs.sfxVolume]);
  const [introDone, setIntroDone] = useState(() => {
    if (typeof window === 'undefined') return true;
    // Allow automated screenshot/test query ?skipIntro=1, otherwise show 5s boot loading + cutscene!
    return new URLSearchParams(window.location.search).get('skipIntro') === '1';
  });
  const [otaUpdate, setOtaUpdate] = useState<OtaCheckResult | null>(null);
  const [otaDismissed, setOtaDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    void checkForOtaUpdate().then((res) => {
      if (active && res.available && res.manifest) {
        setOtaUpdate(res);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const orientation = useOrientationLock();

  useEffect(() => {
    introDoneRef.current = introDone;
  }, [introDone]);

  useEffect(() => {
    if (hud.phase === 'playing') {
      canvasRef.current?.focus?.();
    }
  }, [hud.phase]);

  // Package 3: Adaptive Web Audio battle music reacts to combat state, low HP (<=30%) & Awakening
  useEffect(() => {
    const inCombat = hud.phase === 'playing' && !hud.awakeningCutsceneActive && !hud.koBannerActive;
    const minHpPct = Math.min(
      hud.playerHp / Math.max(1, hud.playerMaxHp),
      hud.dummyHp / Math.max(1, hud.dummyMaxHp)
    );
    const intenseMusic =
      minHpPct <= 0.3 || hud.playerAwakeningTimer > 0 || hud.opponentAwakeningTimer > 0;
    audioRef.current?.updateMusicState(inCombat, intenseMusic);
  }, [
    hud.phase,
    hud.awakeningCutsceneActive,
    hud.koBannerActive,
    hud.playerHp,
    hud.playerMaxHp,
    hud.dummyHp,
    hud.dummyMaxHp,
    hud.playerAwakeningTimer,
    hud.opponentAwakeningTimer,
  ]);

  // Strictly read-only AI Work Mode telemetry bridge (~280B JSON, zero mutation hooks)
  useEffect(() => {
    const win = window as unknown as {
      __CRIMSON_AI_STATE__?: () => Record<string, unknown> | null;
    };
    win.__CRIMSON_AI_STATE__ = () => {
      const sim = simRef.current;
      if (!sim) return null;
      const base = sim.exportAiTelemetry();
      const lobby = pvpLobbyRef.current;
      const mySlot = lobby.slot;
      const myReady =
        mySlot === 'host'
          ? Boolean(lobby.players.host?.ready)
          : mySlot === 'guest'
            ? Boolean(lobby.players.guest?.ready)
            : false;
      const oppReady =
        mySlot === 'host'
          ? Boolean(lobby.players.guest?.ready)
          : mySlot === 'guest'
            ? Boolean(lobby.players.host?.ready)
            : false;
      return {
        ...base,
        phase: introDoneRef.current ? base.phase : 'intro',
        pvp: {
          connected: lobby.connected,
          roomCode: lobby.roomCode,
          slot: mySlot,
          myReady,
          oppReady,
          pingMs: lobby.pingMs,
        },
      };
    };
    return () => {
      delete win.__CRIMSON_AI_STATE__;
    };
  }, []);

  const clearInputs = useCallback(() => {
    keysHeldRef.current.clear();
    touchMoveXRef.current = 0;
    touchJumpHeldRef.current = false;
    touchBlockHeldRef.current = false;
    edgeQueueRef.current.jump = false;
    edgeQueueRef.current.attack = false;
    edgeQueueRef.current.dash = false;
    edgeQueueRef.current.block = false;
    edgeQueueRef.current.skill1 = false;
    edgeQueueRef.current.skill2 = false;
    edgeQueueRef.current.subSkill = false;
    edgeQueueRef.current.ultimate = false;
  }, []);

  const syncHudImmediate = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    const snap = sim.getHudSnapshot();
    hudRef.current = snap;
    setHud(snap);
    document.body.dataset.state = snap.phase;
    document.body.dataset.fighter = snap.fighterId;
    document.body.dataset.mode = snap.gameMode;
  }, []);

  const handleSelectFighter = useCallback(
    (id: FighterId) => {
      const sim = simRef.current;
      if (!sim) return;
      audioRef.current?.unlock();
      sim.selectFighter(id, false);
      if (pvpRef.current?.state.connected) {
        pvpRef.current.selectFighter(id);
      }
      audioRef.current?.play({ type: 'ui_select' });
      syncHudImmediate();
    },
    [syncHudImmediate]
  );

  const handleSelectStage = useCallback(
    (stage: ArenaStageId) => {
      const sim = simRef.current;
      if (!sim) return;
      audioRef.current?.unlock();
      sim.setStage(stage);
      try {
        window.localStorage.setItem('crimson_edge_stage', stage);
      } catch {
        // Ignore storage errors
      }
      audioRef.current?.play({ type: 'ui_select' });
      syncHudImmediate();
    },
    [syncHudImmediate]
  );

  const handleSetGameMode = useCallback(
    (mode: GameMode) => {
      const sim = simRef.current;
      if (!sim) return;
      audioRef.current?.unlock();
      if (mode !== 'training') {
        setAdminDrawerOpen(false);
      }
      sim.setGameMode(mode);
      audioRef.current?.play({ type: 'ui_select' });
      syncHudImmediate();
    },
    [syncHudImmediate]
  );

  const handleSetBestOfRounds = useCallback((rounds: 1 | 3) => {
    const sim = simRef.current;
    if (!sim) return;
    sim.setBestOfRounds(rounds);
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleNextArcadeStage = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.advanceArcadeStage();
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleSetBotDifficulty = useCallback(
    (difficulty: BotDifficulty) => {
      const sim = simRef.current;
      if (!sim) return;
      audioRef.current?.unlock();
      sim.setBotDifficulty(difficulty);
      audioRef.current?.play({ type: 'ui_select' });
      syncHudImmediate();
    },
    [syncHudImmediate]
  );

  const handleSetBotFighterChoice = useCallback(
    (choice: BotFighterChoice) => {
      const sim = simRef.current;
      if (!sim) return;
      audioRef.current?.unlock();
      sim.setBotFighterChoice(choice);
      audioRef.current?.play({ type: 'ui_select' });
      syncHudImmediate();
    },
    [syncHudImmediate]
  );

  const handlePvpCreateRoom = useCallback(() => {
    audioRef.current?.unlock();
    const code = generateLocalRoomCode();
    pvpRef.current?.connectRoom(code, simRef.current?.fighterId ?? 'crimson');
  }, []);

  const handlePvpJoinRoom = useCallback((code: string) => {
    audioRef.current?.unlock();
    pvpRef.current?.connectRoom(code, simRef.current?.fighterId ?? 'crimson');
  }, []);

  const handlePvpQuickMatch = useCallback(() => {
    audioRef.current?.unlock();
    void pvpRef.current?.quickMatch(simRef.current?.fighterId ?? 'crimson');
  }, []);

  const handlePvpToggleReady = useCallback(() => {
    audioRef.current?.unlock();
    const st = pvpRef.current?.state;
    if (!st || !st.connected || !st.slot) return;
    const myReady = st.slot === 'host' ? Boolean(st.players.host?.ready) : Boolean(st.players.guest?.ready);
    pvpRef.current?.setReady(!myReady);
  }, []);

  const handlePvpLeaveRoom = useCallback(() => {
    pvpRef.current?.disconnect();
  }, []);

    const handleEnterArena = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    clearInputs();
    sim.resetAndRefill(false);
    sim.setPhase('playing');
    audioRef.current?.play({ type: 'ui_select' });
    syncHudImmediate();
  }, [clearInputs, syncHudImmediate]);

  const handleRematch = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    clearInputs();
    sim.rematch();
    audioRef.current?.play({ type: 'ui_select' });
    syncHudImmediate();
  }, [clearInputs, syncHudImmediate]);

  const handleTogglePause = useCallback(() => {
    const sim = simRef.current;
    if (!sim || sim.phase === 'select' || sim.phase === 'ko' || sim.awakeningCutsceneTimer > 0) return;
    clearInputs();
    sim.setPhase(sim.phase === 'paused' ? 'playing' : 'paused');
    syncHudImmediate();
  }, [clearInputs, syncHudImmediate]);

  const handleSwitchFighter = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    clearInputs();
    setAdminDrawerOpen(false);
    sim.resetAndRefill(false);
    sim.setPhase('select');
    syncHudImmediate();
  }, [clearInputs, syncHudImmediate]);

  const handleToggleDummyMode = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    audioRef.current?.unlock();
    sim.toggleDummyMode();
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleResetRefill = useCallback(() => {
    const sim = simRef.current;
    if (!sim || sim.awakeningCutsceneTimer > 0) return;
    audioRef.current?.unlock();
    if (sim.gameMode === 'bot') {
      sim.rematch();
    } else {
      sim.resetAndRefill(true);
    }
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleToggleMute = useCallback(() => {
    audioRef.current?.unlock();
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleToggleAdminDrawer = useCallback(() => {
    audioRef.current?.unlock();
    setAdminDrawerOpen((prev) => !prev);
  }, []);

  const trainingAdminCallbacks = useMemo<TrainingAdminCallbacks>(
    () => ({
      onSetNoCooldown: (enabled: boolean) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingNoCooldown(enabled);
        syncHudImmediate();
      },
      onSetInfiniteAwakening: (enabled: boolean) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingInfiniteAwakening(enabled);
        syncHudImmediate();
      },
      onSetP1GodMode: (enabled: boolean) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingP1GodMode(enabled);
        syncHudImmediate();
      },
      onSetDummyGodMode: (enabled: boolean) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingDummyGodMode(enabled);
        syncHudImmediate();
      },
      onFillMaxResources: () => {
        audioRef.current?.unlock();
        simRef.current?.fillMaxResources();
        syncHudImmediate();
      },
      onSetDummyFighter: (id: FighterId) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingDummyFighter(id);
        audioRef.current?.play({ type: 'ui_select' });
        syncHudImmediate();
      },
      onSetDummyBehavior: (behavior: DummyBehavior) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingDummyBehavior(behavior);
        audioRef.current?.play({ type: 'ui_select' });
        syncHudImmediate();
      },
      onSetForcedSkill: (skillId: string) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingForcedSkill(skillId);
        syncHudImmediate();
      },
      onTriggerForcedSkill: () => {
        audioRef.current?.unlock();
        simRef.current?.triggerDummyForcedSkill();
        syncHudImmediate();
      },
      onSetAutoLoop: (enabled: boolean) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingAutoLoop(enabled);
        syncHudImmediate();
      },
      onResetCenter: () => {
        audioRef.current?.unlock();
        simRef.current?.resetCenterPositions();
        audioRef.current?.play({ type: 'ui_select' });
        syncHudImmediate();
      },
      onSetGameSpeed: (speed: GameSpeedOption) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingGameSpeed(speed);
        audioRef.current?.play({ type: 'ui_select' });
        syncHudImmediate();
      },
      onSetShowHitboxes: (enabled: boolean) => {
        audioRef.current?.unlock();
        simRef.current?.setTrainingShowHitboxes(enabled);
        syncHudImmediate();
      },
      onClose: () => {
        setAdminDrawerOpen(false);
      },
    }),
    [syncHudImmediate]
  );

  const touchCallbacks = useMemo<TouchInputCallbacks>(
    () => ({
      setMoveX: (x: number) => {
        audioRef.current?.unlock();
        touchMoveXRef.current = x;
      },
      setJumpHeld: (held: boolean) => {
        touchJumpHeldRef.current = held;
      },
      setBlockHeld: (held: boolean) => {
        touchBlockHeldRef.current = held;
      },
      triggerBlock: () => {
        audioRef.current?.unlock();
        edgeQueueRef.current.block = true;
      },
      triggerJump: () => {
        audioRef.current?.unlock();
        edgeQueueRef.current.jump = true;
      },
      triggerAttack: () => {
        audioRef.current?.unlock();
        edgeQueueRef.current.attack = true;
      },
      triggerDash: () => {
        audioRef.current?.unlock();
        edgeQueueRef.current.dash = true;
      },
      triggerSkill1: () => {
        audioRef.current?.unlock();
        edgeQueueRef.current.skill1 = true;
      },
      triggerSkill2: () => {
        audioRef.current?.unlock();
        edgeQueueRef.current.skill2 = true;
      },
      triggerSubSkill: () => {
        audioRef.current?.unlock();
        edgeQueueRef.current.subSkill = true;
      },
      triggerUltimate: () => {
        audioRef.current?.unlock();
        edgeQueueRef.current.ultimate = true;
      },
    }),
    []
  );

  // Sync body dataset attributes on initial mount
  useEffect(() => {
    document.body.dataset.state = simRef.current?.phase ?? 'select';
    document.body.dataset.fighter = simRef.current?.fighterId ?? 'crimson';
    document.body.dataset.mode = simRef.current?.gameMode ?? 'training';
  }, []);

  // Keyboard listeners + blur/visibility hygiene
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const sim = simRef.current;
      if (!sim) return;
      if (document.activeElement?.tagName === 'SELECT') return;

      const code = e.code;

      if (code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      // Character Select keyboard navigation
      if (sim.phase === 'select') {
        if (code === 'ArrowLeft' || code === 'KeyA') {
          e.preventDefault();
          const idx = FIGHTER_LIST.findIndex((f) => f.id === sim.fighterId);
          const next = FIGHTER_LIST[(idx - 1 + FIGHTER_LIST.length) % FIGHTER_LIST.length];
          handleSelectFighter(next.id);
          return;
        }
        if (code === 'ArrowRight' || code === 'KeyD') {
          e.preventDefault();
          const idx = FIGHTER_LIST.findIndex((f) => f.id === sim.fighterId);
          const next = FIGHTER_LIST[(idx + 1) % FIGHTER_LIST.length];
          handleSelectFighter(next.id);
          return;
        }
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          handleEnterArena();
        }
        return;
      }

      // KO overlay quick rematch
      if (sim.phase === 'ko') {
        if (code === 'Enter' || code === 'Space' || code === 'KeyR') {
          e.preventDefault();
          handleRematch();
        } else if (code === 'Escape') {
          e.preventDefault();
          handleSwitchFighter();
        }
        return;
      }

      // Unskippable 4.5s Awakening cutscene blocks Esc/P/R and combat interrupts
      if (sim.awakeningCutsceneTimer > 0) {
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        handleTogglePause();
        return;
      }

      if (code === 'Backspace' && sim.phase === 'playing') {
        e.preventDefault();
        handleResetRefill();
        return;
      }

      if (sim.phase !== 'playing') return;

      audioRef.current?.unlock();

      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }

      const alreadyHeld = keysHeldRef.current.has(code);
      keysHeldRef.current.add(code);

      if (!alreadyHeld) {
        if (code === 'KeyW' || code === 'Space' || code === 'ArrowUp') {
          edgeQueueRef.current.jump = true;
        } else if (code === 'KeyS' || code === 'ArrowDown' || code === 'KeyH') {
          edgeQueueRef.current.block = true;
        } else if (code === 'KeyJ') {
          edgeQueueRef.current.attack = true;
        } else if (code === 'KeyK' || code === 'ShiftLeft' || code === 'ShiftRight') {
          edgeQueueRef.current.dash = true;
        } else if (code === 'KeyL') {
          edgeQueueRef.current.skill1 = true;
        } else if (code === 'KeyU') {
          edgeQueueRef.current.skill2 = true;
        } else if (code === 'KeyR' && (sim.gameMode === 'pvp' && sim.pvpRole === 'guest' ? sim.opponentFighterId : sim.fighterId) === 'realman') {
          e.preventDefault();
          edgeQueueRef.current.subSkill = true;
        } else if (code === 'KeyI' || code === 'KeyO') {
          edgeQueueRef.current.ultimate = true;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onBlur = () => {
      clearInputs();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        clearInputs();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    clearInputs,
    handleEnterArena,
    handleRematch,
    handleResetRefill,
    handleSelectFighter,
    handleSwitchFighter,
    handleToggleMute,
    handleTogglePause,
  ]);

  // Isolated 60FPS Canvas Fixed-Timestep Loop (mounted once)
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const sim = simRef.current;
    const renderer = rendererRef.current;
    const audio = audioRef.current;
    if (!canvas || !container || !sim || !renderer || !audio) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let viewW = container.clientWidth || window.innerWidth;
    let viewH = container.clientHeight || window.innerHeight;

    let qualityTier: 'HIGH' | 'MEDIUM' | 'LOW' = 'HIGH';
    let emaFrameMs = 16.67;
    let slowAccumSec = 0;
    let fastAccumSec = 0;
    let lastSentInputBits = -1;
    let inputHeartbeatTick = 0;

    const getDprCap = () => (qualityTier === 'LOW' ? 1.0 : qualityTier === 'MEDIUM' ? 1.2 : 1.5);

    const resizeCanvas = () => {
      viewW = Math.max(1, container.clientWidth || window.innerWidth);
      viewH = Math.max(1, container.clientHeight || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, getDprCap());
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;

    const frame = (now: number) => {
      const frameDeltaMs = Math.max(1, Math.min(now - lastTime, 100));
      const rawDt = Math.min(frameDeltaMs / 1000, 0.05);
      lastTime = now;

      // Phase C Adaptive Quality Governor (HIGH / MEDIUM / LOW with smooth hysteresis)
      emaFrameMs = emaFrameMs * 0.9 + frameDeltaMs * 0.1;
      if (emaFrameMs > 21.5) {
        slowAccumSec += rawDt;
        fastAccumSec = 0;
        if (qualityTier === 'HIGH' && slowAccumSec > 1.2) {
          qualityTier = 'MEDIUM';
          slowAccumSec = 0;
          renderer.setQualityTier(qualityTier);
          resizeCanvas();
        } else if (qualityTier === 'MEDIUM' && emaFrameMs > 27 && slowAccumSec > 1.0) {
          qualityTier = 'LOW';
          slowAccumSec = 0;
          renderer.setQualityTier(qualityTier);
          resizeCanvas();
        }
      } else if (emaFrameMs < 15.5) {
        fastAccumSec += rawDt;
        slowAccumSec = 0;
        if (qualityTier === 'LOW' && fastAccumSec > 3.0) {
          qualityTier = 'MEDIUM';
          fastAccumSec = 0;
          renderer.setQualityTier(qualityTier);
          resizeCanvas();
        } else if (qualityTier === 'MEDIUM' && fastAccumSec > 3.5) {
          qualityTier = 'HIGH';
          fastAccumSec = 0;
          renderer.setQualityTier(qualityTier);
          resizeCanvas();
        }
      } else {
        slowAccumSec = Math.max(0, slowAccumSec - rawDt * 0.5);
        fastAccumSec = Math.max(0, fastAccumSec - rawDt * 0.5);
      }
      const timeSpeed = sim.getEffectiveTimeSpeed();
      const maxSteps = Math.max(4, Math.ceil(4 * timeSpeed));
      accumulator = Math.min(accumulator + rawDt * timeSpeed, ARENA.FIXED_DT * maxSteps);

      let steps = 0;
      while (accumulator >= ARENA.FIXED_DT && steps < maxSteps) {
        const held = keysHeldRef.current;
        let keyMoveX = 0;
        if (held.has('KeyA') || held.has('ArrowLeft')) keyMoveX -= 1;
        if (held.has('KeyD') || held.has('ArrowRight')) keyMoveX += 1;

        const moveX = keyMoveX !== 0 ? keyMoveX : touchMoveXRef.current;
        const jumpHeld =
          held.has('KeyW') ||
          held.has('Space') ||
          held.has('ArrowUp') ||
          touchJumpHeldRef.current;
        const blockHeld =
          held.has('KeyS') ||
          held.has('ArrowDown') ||
          held.has('KeyH') ||
          touchBlockHeldRef.current;

        const input = createEmptyInput();
        input.moveX = moveX;
        input.jumpHeld = jumpHeld;
        input.blockHeld = blockHeld;
        input.jumpJustPressed = edgeQueueRef.current.jump;
        input.blockJustPressed = edgeQueueRef.current.block;
        input.attackJustPressed = edgeQueueRef.current.attack;
        input.dashJustPressed = edgeQueueRef.current.dash;
        input.skill1JustPressed = edgeQueueRef.current.skill1;
        input.skill2JustPressed = edgeQueueRef.current.skill2;
        input.subSkillJustPressed = edgeQueueRef.current.subSkill;
        input.ultimateJustPressed = edgeQueueRef.current.ultimate;

        // Clear single-frame edges right after consuming
        edgeQueueRef.current.jump = false;
        edgeQueueRef.current.block = false;
        edgeQueueRef.current.attack = false;
        edgeQueueRef.current.dash = false;
        edgeQueueRef.current.skill1 = false;
        edgeQueueRef.current.skill2 = false;
        edgeQueueRef.current.subSkill = false;
        edgeQueueRef.current.ultimate = false;

        // Roblox-Style Neutral Room Server Online PvP: 50-50 symmetric coalesced 30Hz peer_sync + server vitals!
        const pvpBits = sim.gameMode === 'pvp' && sim.phase === 'playing' ? encodeInputBits(input) : 0;
        const hasPvpEdgeAction = (pvpBits & 0x07f4) !== 0;
        sim.step(ARENA.FIXED_DT, input);
        const sounds = sim.drainSounds();
        for (let i = 0; i < sounds.length; i++) {
          audio.play(sounds[i]);
        }
        if (sim.gameMode === 'pvp' && sim.phase === 'playing') {
          pvpTickRef.current += 1;
          inputHeartbeatTick += 1;
          if (hasPvpEdgeAction || pvpTickRef.current % 2 === 0 || (pvpBits !== lastSentInputBits && inputHeartbeatTick >= 2)) {
            lastSentInputBits = pvpBits;
            inputHeartbeatTick = 0;
            pvpRef.current?.sendPeerSync(sim.exportLocalPeerSync(pvpBits));
          }
          sim.pvpPingMs = pvpRef.current?.state.pingMs ?? 60;
          const claims = sim.drainPendingHitClaims();
          for (let i = 0; i < claims.length; i++) {
            pvpRef.current?.sendHitClaim(claims[i]);
          }
          const cutscenes = sim.drainPendingCutsceneStarts();
          for (let i = 0; i < cutscenes.length; i++) {
            pvpRef.current?.sendCutsceneStart(cutscenes[i]);
          }
        }

        accumulator -= ARENA.FIXED_DT;
        steps += 1;
      }

      // Render frame at display refresh rate
      renderer.render(ctx, sim, viewW, viewH, rawDt * timeSpeed);

      // Sync React HUD only when observable state changes
      const nextHud = sim.getHudSnapshot();
      if (hudChanged(hudRef.current, nextHud)) {
        hudRef.current = nextHud;
        document.body.dataset.state = nextHud.phase;
        setHud(nextHud);
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <main
      className={`${
        orientation.isCssLandscape ? 'css-force-landscape' : 'relative h-full w-full'
      } overflow-hidden bg-[#090A0E] select-none`}
    >
      {/* Isolated Full-Viewport Canvas Layer */}
      <div
        ref={containerRef}
        className="fixed inset-0 z-0 h-full w-full"
        style={{ touchAction: 'none' }}
      >
        <canvas
          ref={canvasRef}
          tabIndex={-1}
          data-testid="dojo-canvas"
          className="block h-full w-full"
          style={{ touchAction: 'none' }}
        />
      </div>

      {/* Direct Landing: Dark Ink-Wash Character Selection Screen */}
      {hud.phase === 'select' && (
        <CharacterSelectOverlay
          selectedFighterId={hud.fighterId}
          stageId={hud.stageId}
          gameMode={hud.gameMode}
          botDifficulty={hud.botDifficulty}
          botFighterChoice={hud.botFighterChoice}
          bestOfRounds={hud.bestOfRounds}
          careerRecords={careerRecords}
          onSetBestOfRounds={handleSetBestOfRounds}
          muted={muted}
          isFullscreen={orientation.isFullscreen}
          onSelectFighter={handleSelectFighter}
          onSelectStage={handleSelectStage}
          onSetGameMode={handleSetGameMode}
          onSetBotDifficulty={handleSetBotDifficulty}
          onSetBotFighterChoice={handleSetBotFighterChoice}
          onEnterArena={handleEnterArena}
          onToggleMute={handleToggleMute}
          onToggleFullscreen={orientation.toggleLandscapeFullscreen}
          pvpLobby={pvpLobby}
          onPvpCreateRoom={handlePvpCreateRoom}
          onPvpJoinRoom={handlePvpJoinRoom}
          onPvpQuickMatch={handlePvpQuickMatch}
          onPvpToggleReady={handlePvpToggleReady}
          onPvpLeaveRoom={handlePvpLeaveRoom}
        />
      )}

      {/* Active Arena HUD + Multi-Touch Controls + KO Overlay */}
      {hud.phase !== 'select' && (
        <>
          {hud.gameMode === 'pvp' && (
            <div className="fixed top-2 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 border border-[#2B3040] bg-[#0D0F18]/90 px-3 py-1 text-[11px] font-mono uppercase tracking-wider text-[#E2E8F0]">
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
              <span>ONLINE · {pvpLobby.roomCode || 'PVP'}</span>
              {pvpLobby.pingMs !== null && (
                <span className="text-[#94A3B8]">{pvpLobby.pingMs}ms</span>
              )}
              {pvpLobby.opponentLeft && (
                <span className="text-[#F87171] font-bold">· OPPONENT LEFT</span>
              )}
            </div>
          )}
          <GameHud
            hud={hud}
            muted={muted}
            isFullscreen={orientation.isFullscreen}
            adminDrawerOpen={adminDrawerOpen}
            onToggleAdminDrawer={handleToggleAdminDrawer}
            onToggleDummyMode={handleToggleDummyMode}
            onResetRefill={handleResetRefill}
            onRematch={handleRematch}
            onNextArcadeStage={handleNextArcadeStage}
            onSwitchFighter={handleSwitchFighter}
            onToggleFullscreen={orientation.toggleLandscapeFullscreen}
            onToggleMute={handleToggleMute}
            onTogglePause={handleTogglePause}
            prefs={gamePrefs}
            onUpdatePrefs={handleUpdatePrefs}
            onStartTouchEdit={() => {
              setTouchEditMode(true);
              handleTogglePause();
            }}
          />
          {hud.phase === 'playing' &&
            hud.gameMode === 'training' &&
            adminDrawerOpen &&
            !hud.awakeningCutsceneActive &&
            !hud.realManZCutsceneFullscreen && (
              <TrainingAdminDrawer hud={hud} callbacks={trainingAdminCallbacks} />
            )}
          {hud.phase === 'playing' && !hud.koBannerActive && (
            <TouchControls
              hud={hud}
              callbacks={touchCallbacks}
              prefs={gamePrefs}
              editMode={touchEditMode}
              onUpdatePrefs={handleUpdatePrefs}
              onExitEditMode={() => setTouchEditMode(false)}
            />
          )}
        </>
      )}

      {/* Mobile Portrait Orientation Prompt (Fullscreen & Lock Landscape + Continue in Portrait) */}
      <OrientationOverlay
        visible={introDone && orientation.isPortraitMobile && !orientation.portraitDismissed && !orientation.isCssLandscape}
        onLockLandscape={orientation.toggleLandscapeFullscreen}
        onContinuePortrait={orientation.dismissPortrait}
      />

      {/* 5-Second App Boot Loading & Cinematic Cutscene */}
      {!introDone && (
        <AppIntroCutscene
          appVersion={formatDisplayVersion(otaUpdate?.currentVersion || APP_VERSION)}
          onComplete={() => setIntroDone(true)}
        />
      )}

      {/* Secure Self-Extracting OTA Update Notification */}
      {introDone && otaUpdate?.available && otaUpdate.manifest && (otaUpdate.mandatory || !otaDismissed) && (
        <OtaUpdateBanner
          currentVersion={otaUpdate.currentVersion}
          manifest={otaUpdate.manifest}
          isNativeAndroid={otaUpdate.isNativeAndroid}
          mandatory={otaUpdate.mandatory}
          onDismiss={() => {
            if (!otaUpdate.mandatory) setOtaDismissed(true);
          }}
        />
      )}
    </main>
  );
}
