import React, { useRef, useState } from 'react';
import {
  COMBAT_TUNING,
  getAdminSkillMeta,
  getFighterProfile,
  getHorseSkillMeta,
  getRealManSkillMeta,
  DEFAULT_GAME_PREFS,
  type HudSnapshot,
  type UserGamePrefs,
} from '../game/types';

export interface TouchInputCallbacks {
  setMoveX: (x: number) => void;
  setJumpHeld: (held: boolean) => void;
  setBlockHeld: (held: boolean) => void;
  triggerBlock: () => void;
  triggerJump: () => void;
  triggerAttack: () => void;
  triggerDash: () => void;
  triggerSkill1: () => void;
  triggerSkill2: () => void;
  triggerSubSkill: () => void;
  triggerUltimate: () => void;
}

interface TouchControlsProps {
  hud: HudSnapshot;
  callbacks: TouchInputCallbacks;
  prefs?: UserGamePrefs;
  editMode?: boolean;
  onUpdatePrefs?: (patch: Partial<UserGamePrefs>) => void;
  onExitEditMode?: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  hud,
  callbacks,
  prefs = DEFAULT_GAME_PREFS,
  editMode = false,
  onUpdatePrefs,
  onExitEditMode,
}) => {
  const dragRef = useRef<{
    target: 'joy' | 'btn';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const startClusterDrag = (target: 'joy' | 'btn', e: React.PointerEvent<HTMLDivElement>) => {
    if (!editMode) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      target,
      startX: e.clientX,
      startY: e.clientY,
      origX: target === 'joy' ? prefs.touchJoyOffsetX : prefs.touchBtnOffsetX,
      origY: target === 'joy' ? prefs.touchJoyOffsetY : prefs.touchBtnOffsetY,
    };
  };

  const moveClusterDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!editMode || !d || !onUpdatePrefs) return;
    e.preventDefault();
    e.stopPropagation();
    const isCssLandscape =
      typeof document !== 'undefined' && document.documentElement.dataset.cssLandscape === 'true';
    const rawDx = e.clientX - d.startX;
    const rawDy = e.clientY - d.startY;
    const dx = isCssLandscape ? rawDy : rawDx;
    const dy = isCssLandscape ? -rawDx : rawDy;
    const nx = Math.max(-160, Math.min(160, Math.round(d.origX + dx)));
    const ny = Math.max(-140, Math.min(40, Math.round(d.origY + dy)));
    if (d.target === 'joy') {
      onUpdatePrefs({ touchJoyOffsetX: nx, touchJoyOffsetY: ny });
    } else {
      onUpdatePrefs({ touchBtnOffsetX: nx, touchBtnOffsetY: ny });
    }
  };

  const endClusterDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    dragRef.current = null;
  };
  const isOnlineGuest = hud.gameMode === 'pvp' && hud.pvpRole === 'guest';
  const activeFighterId = isOnlineGuest ? hud.opponentFighterId : hud.fighterId;
  const profile = getFighterProfile(activeFighterId);
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyJumpLatched = useRef(false);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });

  const MAX_RADIUS = 40;

  const updateJoystick = (clientX: number, clientY: number) => {
    const base = joyBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const isCssLandscape =
      typeof document !== 'undefined' && document.documentElement.dataset.cssLandscape === 'true';
    const sdx = clientX - cx;
    const sdy = clientY - cy;
    // Under rotate(90deg) CSS Force-Landscape, screen +Y maps to local +X and screen -X maps to local +Y
    const dx = isCssLandscape ? sdy : sdx;
    const dy = isCssLandscape ? -sdx : sdy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_RADIUS);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped : 0;

    setKnob({ x: kx, y: ky, active: true });

    const normX = Math.abs(kx) < 7 ? 0 : kx / MAX_RADIUS;
    callbacks.setMoveX(normX);

    // Upward tilt on joystick triggers Jump / Double-Jump with clean re-arm
    const upPressed = ky < -24;
    if (upPressed && !joyJumpLatched.current) {
      joyJumpLatched.current = true;
      callbacks.triggerJump();
      callbacks.setJumpHeld(true);
    } else if (!upPressed && joyJumpLatched.current) {
      joyJumpLatched.current = false;
      callbacks.setJumpHeld(false);
    }
  };

  const releaseJoystick = (pointerId: number) => {
    if (joyPointerId.current !== pointerId) return;
    joyPointerId.current = null;
    joyJumpLatched.current = false;
    setKnob({ x: 0, y: 0, active: false });
    callbacks.setMoveX(0);
    callbacks.setJumpHeld(false);
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    releaseJoystick(e.pointerId);
  };

  const dashPct =
    hud.dashCooldown > 0 ? Math.min(1, hud.dashCooldown / hud.dashMaxCooldown) : 0;
  const s1Pct =
    hud.skill1Cooldown > 0 ? Math.min(1, hud.skill1Cooldown / hud.skill1MaxCooldown) : 0;
  const s2Pct =
    hud.skill2Cooldown > 0 ? Math.min(1, hud.skill2Cooldown / hud.skill2MaxCooldown) : 0;
  const isAwakened = (isOnlineGuest ? hud.opponentAwakeningTimer : hud.playerAwakeningTimer) > 0;
  const isLockedOut = (isOnlineGuest ? hud.opponentSkillLockoutTimer : hud.playerSkillLockoutTimer) > 0;
  const isDevolvedHorse = (isOnlineGuest ? hud.opponentHorseDevolutionTimer : hud.playerHorseDevolutionTimer) > 0;
  const isSkillOrUltLocked = isLockedOut || isDevolvedHorse;
  const isAdmin = activeFighterId === 'admin';
  const isRealMan = activeFighterId === 'realman';
  const isHorse = activeFighterId === 'horse';
  const realManFresh = isRealMan && (isOnlineGuest ? hud.opponentFreshHair : hud.playerFreshHair);
  const realManMeta = isRealMan
    ? getRealManSkillMeta(
        isAwakened,
        hud.playerFreshHair,
        hud.playerChainOpener,
        hud.playerChainTimer,
        hud.skill1Cooldown,
        hud.skill2Cooldown
      )
    : null;
  const horseMeta = isHorse
    ? getHorseSkillMeta(
        isAwakened,
        hud.playerHorseChainWindow,
        hud.playerHorseChainTimer,
        hud.opponentHorseDevolutionTimer,
        hud.skill1Cooldown,
        hud.skill2Cooldown
      )
    : null;
  const s1ChainReady =
    (Boolean(realManMeta?.s1ChainReady) || Boolean(horseMeta?.s1ChainReady)) &&
    !isSkillOrUltLocked;
  const s2ChainReady =
    (Boolean(realManMeta?.s2ChainReady) || Boolean(horseMeta?.s2ChainReady)) &&
    !isSkillOrUltLocked;
  const adminSaveActive = isAdmin && hud.playerAdminSaveStateTimer > 0;
  const adminMeta = isAdmin
    ? getAdminSkillMeta(
        isAwakened,
        isOnlineGuest ? hud.opponentAdminBlocks : hud.playerAdminBlocks,
        adminSaveActive
      )
    : null;
  const adminTier = adminMeta ? adminMeta.tier : 0;
  const isLockoutReady = hud.playerLockoutReady && !isSkillOrUltLocked;
  const ultEnergyPct = isAwakened
    ? Math.max(0, Math.min(100, (hud.playerAwakeningTimer / hud.awakeningMaxDuration) * 100))
    : Math.max(0, Math.min(100, (hud.playerEnergy / hud.playerMaxEnergy) * 100));
  const ramPct =
    isDevolvedHorse && hud.playerHorseRamCooldown > 0
      ? Math.min(1, hud.playerHorseRamCooldown / COMBAT_TUNING.HORSE_DEVOLVED_RAM_COOLDOWN)
      : 0;

  const m1Label = isDevolvedHorse
    ? hud.playerHorseRamCooldown > 0
      ? hud.playerHorseRamCooldown.toFixed(1)
      : 'RAM'
    : isAwakened
      ? profile.awakening.m1Short
      : 'ATK';
  const s1Label = adminMeta
    ? adminMeta.s1Short
    : realManMeta
      ? realManMeta.s1Short
      : horseMeta
        ? horseMeta.s1Short
        : isAwakened
          ? profile.awakening.skill1Short
          : profile.skills.skill1Short;
  const s2Label = adminMeta
    ? adminMeta.s2Short
    : realManMeta
      ? realManMeta.s2Short
      : horseMeta
        ? horseMeta.s2Short
        : isAwakened
          ? profile.awakening.skill2Short
          : profile.skills.skill2Short;
  const s1FullName = adminMeta
    ? adminMeta.s1Name
    : realManMeta
      ? realManMeta.s1Name
      : horseMeta
        ? horseMeta.s1Name
        : isAwakened
          ? profile.awakening.skill1Name
          : profile.skills.skill1Name;
  const s2FullName = adminMeta
    ? adminMeta.s2Name
    : realManMeta
      ? realManMeta.s2Name
      : horseMeta
        ? horseMeta.s2Name
        : isAwakened
          ? profile.awakening.skill2Name
          : profile.skills.skill2Name;
  const s1CostBadge =
    adminMeta && adminMeta.cost > 0
      ? `${adminMeta.cost}■ · L`
      : s1ChainReady
        ? 'CHAIN · L'
        : realManFresh
          ? '★ · L'
          : 'S1 · L';
  const s2CostBadge = adminSaveActive
    ? `${hud.playerAdminSaveStateTimer.toFixed(1)}s · U`
    : adminMeta && adminMeta.cost > 0
      ? `${adminMeta.cost}■ · U`
      : s2ChainReady
        ? 'CHAIN · U'
        : realManFresh
          ? '★ · U'
          : 'S2 · U';

  const renderLockOverlay = (compact = false, includeDevolution = false) => {
    const locked = includeDevolution ? isSkillOrUltLocked : isLockedOut;
    if (!locked) return null;
    const lockSecs = isLockedOut
      ? hud.playerSkillLockoutTimer
      : hud.playerHorseDevolutionTimer;
    return (
      <div
        data-testid="skill-lock-chain-overlay"
        className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center rounded-full bg-[#2A050A]/86 border border-[#FF2A4B]"
      >
        {/* Crossed crimson digital chain bars */}
        <div className="pointer-events-none absolute inset-x-1 top-1/2 h-[2px] -translate-y-1/2 rotate-35 bg-[#FF2A4B]/75" />
        <div className="pointer-events-none absolute inset-x-1 top-1/2 h-[2px] -translate-y-1/2 -rotate-35 bg-[#FF2A4B]/75" />
        <svg
          viewBox="0 0 24 24"
          className={`relative z-10 text-[#FFE4E6] ${compact ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5'}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="11" width="16" height="10" rx="2" fill="#450A0A" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
        <span className="relative z-10 mt-0.5 font-mono text-[9px] sm:text-[10px] font-extrabold text-[#FDA4AF] tabular-nums leading-none">
          {lockSecs.toFixed(1)}s
        </span>
      </div>
    );
  };

  const hideControls = hud.awakeningCutsceneActive || hud.realManZCutsceneFullscreen;

  return (
    <div
      data-testid="touch-controls"
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-4 pb-3.5 sm:px-7 sm:pb-6 transition-opacity duration-200 ${
        hideControls ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {editMode && (
        <div
          data-testid="touch-edit-banner"
          className="pointer-events-auto fixed top-2 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 border border-[#F59E0B] bg-[#11131B]/95 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FEF08A] shadow-xl"
        >
          <span>Drag Controls</span>
          <button
            type="button"
            onClick={() =>
              onUpdatePrefs?.({
                touchJoyOffsetX: 0,
                touchJoyOffsetY: 0,
                touchBtnOffsetX: 0,
                touchBtnOffsetY: 0,
                touchScale: 1,
                touchOpacity: 0.9,
              })
            }
            className="border border-[#334155] bg-[#1E2436] px-2 py-0.5 text-[10px] text-[#E2E8F0] hover:text-white cursor-pointer"
          >
            Reset
          </button>
          <button
            type="button"
            data-testid="touch-edit-done-btn"
            onClick={() => onExitEditMode?.()}
            className="bg-[#DC2626] px-2.5 py-0.5 text-[10px] text-white hover:bg-[#EF4444] cursor-pointer"
          >
            Done
          </button>
        </div>
      )}

      {/* Bottom-Left: Multi-Touch Virtual Joystick + Dedicated Jump Tap */}
      <div
        onPointerDown={(e) => startClusterDrag('joy', e)}
        onPointerMove={moveClusterDrag}
        onPointerUp={endClusterDrag}
        onPointerCancel={endClusterDrag}
        className={`${hideControls ? 'pointer-events-none' : 'pointer-events-auto'} flex items-end gap-3 origin-bottom-left ${
          editMode ? 'outline-2 outline-dashed outline-[#F59E0B] p-1 cursor-grab active:cursor-grabbing' : ''
        }`}
        style={{
          touchAction: 'none',
          opacity: editMode ? 1 : prefs.touchOpacity,
          transform: `translate3d(${prefs.touchJoyOffsetX}px, ${prefs.touchJoyOffsetY}px, 0) scale(${prefs.touchScale})`,
        }}
      >
        <div
          ref={joyBaseRef}
          data-testid="virtual-joystick"
          role="application"
          aria-label="Virtual movement joystick"
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          style={{ touchAction: 'none' }}
          className="relative flex h-[112px] w-[112px] sm:h-[124px] sm:w-[124px] items-center justify-center rounded-full border-2 border-[#33394D]/90 bg-[#0B0C12]/65 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          <span className="pointer-events-none absolute top-2 text-[9px] font-bold tracking-widest text-[#94A3B8]/80">
            JUMP
          </span>
          <span className="pointer-events-none absolute left-2.5 text-[10px] font-bold text-[#94A3B8]/70">
            ◀
          </span>
          <span className="pointer-events-none absolute right-2.5 text-[10px] font-bold text-[#94A3B8]/70">
            ▶
          </span>

          <div className="pointer-events-none h-11 w-11 rounded-full border border-white/10" />

          {/* Tactile Thumb Knob (Dynamic Fighter Accent when active) */}
          <div
            className="pointer-events-none absolute h-12 w-12 rounded-full border-2 transition-colors duration-75"
            style={{
              transform: `translate3d(${knob.x.toFixed(1)}px, ${knob.y.toFixed(1)}px, 0)`,
              borderColor: knob.active ? profile.theme.glow : '#64748B',
              backgroundColor: knob.active ? `${profile.theme.primary}D9` : 'rgba(30, 34, 48, 0.9)',
              boxShadow: knob.active ? `0 0 18px ${profile.theme.glow}80` : undefined,
            }}
          />
        </div>

        {/* Dedicated Jump button */}
        <button
          type="button"
          aria-label="Jump"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            callbacks.triggerJump();
            callbacks.setJumpHeld(true);
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            callbacks.setJumpHeld(false);
          }}
          onPointerCancel={() => callbacks.setJumpHeld(false)}
          style={{ touchAction: 'none' }}
          className="mb-1 flex h-12 w-12 sm:h-13 sm:w-13 flex-col items-center justify-center rounded-full border border-[#3B4258] bg-[#10121B]/80 text-[#E2E8F0] active:scale-95 active:border-white active:bg-[#1E2333] cursor-pointer"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m18 15-6-6-6 6" />
          </svg>
          <span className="font-display text-[10px] font-bold tracking-wider leading-none">
            JUMP
          </span>
        </button>
      </div>

      {/* Bottom-Right: Arc-Arranged Tactile Action Buttons + Dedicated Block/Parry */}
      <div
        onPointerDown={(e) => startClusterDrag('btn', e)}
        onPointerMove={moveClusterDrag}
        onPointerUp={endClusterDrag}
        onPointerCancel={endClusterDrag}
        className={`${hideControls ? 'pointer-events-none' : 'pointer-events-auto'} relative h-[168px] w-[248px] sm:h-[188px] sm:w-[276px] origin-bottom-right ${
          editMode ? 'outline-2 outline-dashed outline-[#38BDF8] cursor-grab active:cursor-grabbing' : ''
        }`}
        style={{
          touchAction: 'none',
          opacity: editMode ? 1 : prefs.touchOpacity,
          transform: `translate3d(${prefs.touchBtnOffsetX}px, ${prefs.touchBtnOffsetY}px, 0) scale(${prefs.touchScale})`,
        }}
      >
        {/* AWAKENING / ULTIMATE Button */}
        <button
          type="button"
          data-testid="ult-btn"
          data-skill-locked={isSkillOrUltLocked ? 'true' : 'false'}
          aria-label={`Awaken ${profile.awakening.title}`}
          onPointerDown={(e) => {
            e.preventDefault();
            callbacks.triggerUltimate();
          }}
          style={{
            touchAction: 'none',
            borderColor: isSkillOrUltLocked
              ? '#FF2A4B'
              : isAwakened || hud.ultimateReady
                ? '#FBBF24'
                : '#33394D',
            backgroundColor:
              isAwakened || hud.ultimateReady ? profile.theme.darkBg : 'rgba(15, 17, 26, 0.82)',
            boxShadow:
              !isSkillOrUltLocked && (isAwakened || hud.ultimateReady)
                ? `0 0 24px ${profile.awakening.auraColor}BB`
                : undefined,
          }}
          className={`absolute left-[42px] sm:left-[48px] top-0 flex h-[54px] w-[54px] sm:h-[60px] sm:w-[60px] flex-col items-center justify-center rounded-full border-2 transition-transform duration-100 active:scale-95 overflow-hidden cursor-pointer ${
            isAwakened || hud.ultimateReady ? 'text-[#FEF3C7]' : 'text-[#94A3B8]'
          }`}
        >
          {!hud.ultimateReady && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0"
              style={{
                height: `${ultEnergyPct}%`,
                backgroundColor: isAwakened ? 'rgba(251, 191, 36, 0.35)' : `${profile.theme.primary}55`,
              }}
            />
          )}
          <span className="relative z-10 font-display text-sm sm:text-base font-extrabold tracking-wider leading-none">
            {isAwakened ? 'AWK' : 'ULT'}
          </span>
          <span className="relative z-10 text-[9px] font-bold tabular-nums opacity-95">
            {isAwakened
              ? `${hud.playerAwakeningTimer.toFixed(1)}s`
              : hud.ultimateReady
                ? 'I · MAX'
                : `${hud.playerEnergy}%`}
          </span>
          {renderLockOverlay(true, true)}
        </button>

        {/* SKILL 2 Button (Morphs by Admin Terminal Block tier + Real Man/Horse CHAIN glow!) */}
        <button
          type="button"
          data-testid="skill2-btn"
          data-skill-locked={isSkillOrUltLocked ? 'true' : 'false'}
          data-chain-ready={s2ChainReady ? 'true' : 'false'}
          data-admin-tier={isAdmin ? String(adminTier) : undefined}
          aria-label={`Skill 2 ${s2FullName}`}
          onPointerDown={(e) => {
            e.preventDefault();
            callbacks.triggerSkill2();
          }}
          style={{
            touchAction: 'none',
            borderColor: isLockedOut
              ? '#FF2A4B'
              : s2ChainReady
                ? '#FACC15'
                : adminSaveActive
                  ? '#00FF66'
                  : s2Pct > 0
                    ? '#33394D'
                    : realManFresh
                      ? '#FACC15'
                      : isAdmin && adminTier === 2
                        ? '#ECFDF5'
                        : isAdmin && adminTier === 1
                          ? '#00FF66'
                          : isAwakened
                            ? '#FBBF24'
                            : `${profile.theme.glow}85`,
            backgroundColor: s2ChainReady
              ? '#3B2305'
              : adminSaveActive
                ? '#052E16'
                : realManFresh && s2Pct <= 0
                  ? '#261D07'
                  : isAdmin && adminTier === 2 && s2Pct <= 0
                    ? '#072215'
                    : undefined,
            boxShadow: s2ChainReady
              ? '0 0 24px rgba(250, 204, 21, 0.92), inset 0 0 10px rgba(254, 240, 138, 0.5)'
              : !isLockedOut && (adminSaveActive || (isAdmin && adminTier >= 1 && s2Pct <= 0))
                ? adminTier === 2 || adminSaveActive
                  ? '0 0 20px rgba(0, 255, 102, 0.8)'
                  : '0 0 12px rgba(0, 255, 102, 0.5)'
                : !isLockedOut && realManFresh && s2Pct <= 0
                  ? '0 0 18px rgba(250, 204, 21, 0.7)'
                  : !isLockedOut && isAwakened && s2Pct <= 0
                    ? `0 0 16px ${profile.awakening.auraColor}80`
                    : undefined,
          }}
          className={`absolute right-[14px] top-[2px] flex h-[54px] w-[54px] sm:h-[60px] sm:w-[60px] flex-col items-center justify-center rounded-full border-2 bg-[#121520]/88 text-[#F1F5F9] active:scale-95 overflow-hidden cursor-pointer ${
            adminSaveActive || s2ChainReady ? 'animate-pulse' : ''
          }`}
        >
          {s2Pct > 0 && !adminSaveActive && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#05060A]/80"
              style={{ height: `${Math.round(s2Pct * 100)}%` }}
            />
          )}
          <span
            className={`relative z-10 font-display font-bold tracking-wider leading-none whitespace-nowrap ${
              s2ChainReady
                ? 'text-[9.5px] sm:text-[10.5px] text-[#FEF08A]'
                : adminSaveActive || (isAdmin && adminTier === 2)
                  ? 'text-[9px] sm:text-[10px] text-[#ECFDF5]'
                  : isAdmin && adminTier === 1
                    ? 'text-[10px] sm:text-xs text-[#00FF66]'
                    : isAwakened
                      ? s2Label.length > 6
                        ? 'text-[9px] sm:text-[10px] text-[#FEF08A]'
                        : 'text-[10px] sm:text-xs text-[#FEF08A]'
                      : s2Label.length > 6
                        ? 'text-[10px] sm:text-xs'
                        : 'text-xs sm:text-sm'
            }`}
          >
            {hud.skill2Cooldown > 0 && !adminSaveActive ? hud.skill2Cooldown.toFixed(1) : s2Label}
          </span>
          <span
            className={`relative z-10 text-[8.5px] sm:text-[9px] font-bold tabular-nums ${
              s2ChainReady
                ? 'text-[#FACC15]'
                : adminSaveActive
                  ? 'text-[#00FF66]'
                  : isAdmin && adminTier >= 1
                    ? 'text-[#A7F3D0]'
                    : 'text-[#94A3B8]'
            }`}
          >
            {s2CostBadge}
          </span>
          {renderLockOverlay(true, true)}
        </button>

        {/* SKILL 1 Button (Morphs by Admin Terminal Block tier + Real Man/Horse CHAIN glow!) */}
        <button
          type="button"
          data-testid="skill1-btn"
          data-skill-locked={isSkillOrUltLocked ? 'true' : 'false'}
          data-lockout-ready={isLockoutReady ? 'true' : 'false'}
          data-chain-ready={s1ChainReady ? 'true' : 'false'}
          data-admin-tier={isAdmin ? String(adminTier) : undefined}
          aria-label={`Skill 1 ${s1FullName}`}
          onPointerDown={(e) => {
            e.preventDefault();
            callbacks.triggerSkill1();
          }}
          style={{
            touchAction: 'none',
            borderColor: isLockedOut
              ? '#FF2A4B'
              : isLockoutReady
                ? '#FF2A4B'
                : s1ChainReady
                  ? '#FACC15'
                  : s1Pct > 0
                    ? '#33394D'
                    : realManFresh
                      ? '#FACC15'
                      : isAdmin && adminTier === 2
                        ? '#ECFDF5'
                        : isAdmin && adminTier === 1
                          ? '#00FF66'
                          : isAwakened
                            ? '#FBBF24'
                            : `${profile.theme.glow}85`,
            backgroundColor: isLockoutReady
              ? '#190810'
              : s1ChainReady
                ? '#3B2305'
                : realManFresh && s1Pct <= 0
                  ? '#261D07'
                  : isAdmin && adminTier === 2 && s1Pct <= 0
                    ? '#072215'
                    : undefined,
            boxShadow: isLockoutReady
              ? '0 0 22px rgba(255, 42, 75, 0.85), inset 0 0 12px rgba(0, 255, 102, 0.55)'
              : s1ChainReady
                ? '0 0 24px rgba(250, 204, 21, 0.92), inset 0 0 10px rgba(254, 240, 138, 0.5)'
                : !isLockedOut && isAdmin && adminTier >= 1 && s1Pct <= 0
                  ? adminTier === 2
                    ? '0 0 20px rgba(0, 255, 102, 0.8)'
                    : '0 0 12px rgba(0, 255, 102, 0.5)'
                  : !isLockedOut && realManFresh && s1Pct <= 0
                    ? '0 0 18px rgba(250, 204, 21, 0.7)'
                    : !isLockedOut && isAwakened && s1Pct <= 0
                      ? `0 0 16px ${profile.awakening.auraColor}80`
                      : undefined,
          }}
          className={`absolute left-[46px] sm:left-[54px] top-[62px] sm:top-[68px] flex h-[54px] w-[54px] sm:h-[60px] sm:w-[60px] flex-col items-center justify-center rounded-full border-2 bg-[#121520]/88 text-[#F1F5F9] active:scale-95 overflow-hidden cursor-pointer ${
            isLockoutReady || s1ChainReady ? 'animate-pulse' : ''
          }`}
        >
          {s1Pct > 0 && !isLockoutReady && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#05060A]/80"
              style={{ height: `${Math.round(s1Pct * 100)}%` }}
            />
          )}
          <span
            className={`relative z-10 font-display font-extrabold tracking-wider leading-none whitespace-nowrap ${
              isLockoutReady
                ? 'text-[9px] sm:text-[10px] text-[#00FF66]'
                : s1ChainReady
                  ? 'text-[9.5px] sm:text-[10.5px] text-[#FEF08A]'
                  : isAdmin && adminTier === 2
                    ? 'text-[9px] sm:text-[10px] text-[#ECFDF5]'
                    : isAdmin && adminTier === 1
                      ? 'text-[10px] sm:text-xs text-[#00FF66]'
                      : isAwakened
                        ? 'text-[10px] sm:text-xs text-[#FEF08A]'
                        : s1Label.length > 6
                          ? 'text-[10px] sm:text-xs'
                          : 'text-xs sm:text-sm'
            }`}
          >
            {isLockoutReady
              ? '[>_LOCK]'
              : hud.skill1Cooldown > 0
                ? hud.skill1Cooldown.toFixed(1)
                : s1Label}
          </span>
          <span
            className={`relative z-10 text-[8px] sm:text-[9px] font-bold ${
              isLockoutReady
                ? 'text-[#FDA4AF]'
                : s1ChainReady
                  ? 'text-[#FACC15]'
                  : isAdmin && adminTier >= 1
                    ? 'text-[#A7F3D0]'
                    : 'text-[#94A3B8]'
            }`}
          >
            {isLockoutReady ? '4■ · L' : s1CostBadge}
          </span>
          {renderLockOverlay(true, true)}
        </button>

        {/* REAL MAN SIGNATURE SUB-SKILL: COMB · R (> SLICK BACK) */}
        {isRealMan && (
          <button
            type="button"
            data-testid="comb-btn"
            data-fresh={hud.playerFreshHair ? 'true' : 'false'}
            aria-label="Comb Hair Slick Back"
            onPointerDown={(e) => {
              e.preventDefault();
              callbacks.triggerSubSkill();
            }}
            style={{
              touchAction: 'none',
              borderColor: hud.playerCombing
                ? '#F59E0B'
                : hud.playerFreshHair
                  ? '#FACC15'
                  : '#94A3B8',
              backgroundColor: hud.playerCombing
                ? '#3A2306'
                : hud.playerFreshHair
                  ? '#261D07'
                  : 'rgba(18, 21, 32, 0.9)',
              boxShadow: hud.playerFreshHair
                ? '0 0 18px rgba(250, 204, 21, 0.65)'
                : undefined,
            }}
            className="absolute left-[-18px] sm:left-[-18px] top-[46px] sm:top-[54px] flex h-[50px] w-[50px] sm:h-[54px] sm:w-[54px] flex-col items-center justify-center rounded-full border-2 text-[#FEF9C3] active:scale-95 overflow-hidden cursor-pointer"
          >
            <span className="font-display text-[10px] sm:text-xs font-extrabold tracking-wider leading-none whitespace-nowrap">
              {hud.playerCombing ? 'STYL' : hud.playerFreshHair ? '★FRESH' : 'COMB'}
            </span>
            <span className="text-[8.5px] sm:text-[9px] font-bold text-[#FDE68A]/90">R</span>
          </button>
        )}

        {/* BLOCK / TIMED PARRY Hold Button */}
        <button
          type="button"
          data-testid="block-btn"
          aria-label="Block and timed parry"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            callbacks.triggerBlock();
            callbacks.setBlockHeld(true);
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            callbacks.setBlockHeld(false);
          }}
          onPointerCancel={() => callbacks.setBlockHeld(false)}
          style={{
            touchAction: 'none',
            borderColor: hud.playerGuardBroken
              ? '#EF4444'
              : hud.playerBlocking
                ? '#FBBF24'
                : hud.playerGuardCooldown > 0
                  ? '#475569'
                  : '#64748B',
            backgroundColor: hud.playerGuardBroken
              ? 'rgba(127, 29, 29, 0.85)'
              : hud.playerBlocking
                ? 'rgba(180, 83, 9, 0.85)'
                : 'rgba(18, 21, 32, 0.86)',
            boxShadow: hud.playerBlocking ? '0 0 20px rgba(251, 191, 36, 0.65)' : undefined,
          }}
          className="absolute bottom-[6px] left-0 flex h-[54px] w-[54px] sm:h-[58px] sm:w-[58px] flex-col items-center justify-center rounded-full border-2 text-[#FEF3C7] active:scale-95 overflow-hidden cursor-pointer"
        >
          {hud.playerGuardCooldown > 0 && !hud.playerGuardBroken && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#05060A]/80"
              style={{ height: `${Math.min(100, Math.round((hud.playerGuardCooldown / 1.2) * 100))}%` }}
            />
          )}
          <span className="relative z-10 font-display text-xs sm:text-sm font-extrabold tracking-wider leading-none tabular-nums">
            {hud.playerGuardBroken
              ? 'BRK'
              : hud.playerGuardCooldown > 0
                ? hud.playerGuardCooldown.toFixed(1)
                : 'BLK'}
          </span>
          <span className="relative z-10 text-[9px] font-semibold text-[#FDE68A]/90">
            S · H
          </span>
        </button>

        {/* DASH / CANCEL Button */}
        <button
          type="button"
          aria-label="Dash"
          onPointerDown={(e) => {
            e.preventDefault();
            callbacks.triggerDash();
          }}
          style={{ touchAction: 'none' }}
          className="absolute bottom-0 left-[96px] sm:left-[108px] flex h-[54px] w-[54px] sm:h-[58px] sm:w-[58px] flex-col items-center justify-center rounded-full border-2 border-[#475569] bg-[#121520]/85 text-[#E2E8F0] active:scale-95 active:border-white overflow-hidden cursor-pointer"
        >
          {dashPct > 0 && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#05060A]/75"
              style={{ height: `${Math.round(dashPct * 100)}%` }}
            />
          )}
          <span className="relative z-10 font-display text-xs sm:text-sm font-bold tracking-wider leading-none">
            DASH
          </span>
          <span className="relative z-10 text-[9px] font-semibold text-[#94A3B8]">
            K
          </span>
        </button>

        {/* PRIMARY ATTACK Button (Dynamic Fighter Theme + Awakened Swap) */}
        <button
          type="button"
          data-testid="attack-btn"
          data-skill-locked={isLockedOut ? 'true' : 'false'}
          aria-label={isAwakened ? profile.awakening.m1Name : 'Attack'}
          onPointerDown={(e) => {
            e.preventDefault();
            callbacks.triggerAttack();
          }}
          style={{
            touchAction: 'none',
            borderColor: isLockedOut ? '#FF2A4B' : isAwakened ? '#FBBF24' : profile.theme.glow,
            backgroundColor: `${profile.theme.darkBg}E0`,
            boxShadow: isLockedOut
              ? undefined
              : isAwakened
                ? `0 6px 28px ${profile.awakening.auraColor}BB`
                : `0 6px 24px ${profile.theme.primary}75`,
          }}
          className="absolute bottom-0 right-0 flex h-[76px] w-[76px] sm:h-[84px] sm:w-[84px] flex-col items-center justify-center rounded-full border-2 text-white active:scale-95 overflow-hidden cursor-pointer"
        >
          {ramPct > 0 && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#05060A]/80"
              style={{ height: `${Math.round(ramPct * 100)}%` }}
            />
          )}
          <svg
            viewBox="0 0 24 24"
            className="relative z-10 h-6 w-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {profile.weaponStyle === 'feral_stallion' || isDevolvedHorse ? (
              <>
                {/* Stylized Iron Horseshoe Icon for Horse / Devolved Ram */}
                <path d="M6 5v7a6 6 0 0 0 12 0V5" />
                <path d="M4 5h4" />
                <path d="M16 5h4" />
                <circle cx="8" cy="14" r="0.8" fill="currentColor" />
                <circle cx="12" cy="16" r="0.8" fill="currentColor" />
                <circle cx="16" cy="14" r="0.8" fill="currentColor" />
              </>
            ) : profile.weaponStyle === 'fists' ? (
              <>
                <path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
                <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
                <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
                <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
              </>
            ) : profile.weaponStyle === 'dual_scythes' ? (
              <>
                <path d="M5 19 19 5" />
                <path d="M19 5c-4-1-8 0-11 3" />
                <path d="M19 19 5 5" />
              </>
            ) : profile.weaponStyle === 'virabot' ? (
              <>
                <polygon points="12 3 17 8 15 16 12 19 9 16 7 8" />
                <path d="M7 9 3 7" />
                <path d="M7 13 3 15" />
                <path d="M17 9 21 7" />
                <path d="M17 13 21 15" />
              </>
            ) : profile.weaponStyle === 'terminal' ? (
              <>
                <polyline points="4 17 10 11 4 5" />
                <line x1="12" y1="19" x2="20" y2="19" />
              </>
            ) : profile.weaponStyle === 'liberty_brawler' ? (
              <polygon points="12 2.5 14.9 8.6 21.6 9.5 16.7 14.1 17.9 20.8 12 17.6 6.1 20.8 7.3 14.1 2.4 9.5 9.1 8.6" />
            ) : profile.weaponStyle === 'apex_brawler' ? (
              <>
                <rect x="6" y="7" width="12" height="10" rx="3" />
                <line x1="9" y1="7" x2="9" y2="12" />
                <line x1="12" y1="7" x2="12" y2="12" />
                <line x1="15" y1="7" x2="15" y2="12" />
                <path d="M8 17v3h8v-3" />
                <path d="M3 10l-1 2 1 2" />
                <path d="M21 10l1 2-1 2" />
              </>
            ) : profile.weaponStyle === 'stylish_martial' ? (
              <>
                <rect x="4" y="9" width="7" height="5" rx="1.5" />
                <rect x="13" y="9" width="7" height="5" rx="1.5" />
                <path d="M11 11h2" />
                <path d="M2 10h2" />
                <path d="M20 10h2" />
              </>
            ) : (
              <>
                <path d="M19 5 5 19" />
                <path d="M15 5h4v4" />
                <path d="m7 13 4 4" />
              </>
            )}
          </svg>
          <span
            className={`relative z-10 font-display font-extrabold tracking-wider leading-none mt-0.5 whitespace-nowrap ${
              isDevolvedHorse
                ? 'text-xs text-[#FDE68A]'
                : isAwakened
                  ? m1Label.length > 7
                    ? 'text-[10px] sm:text-[11px] text-[#FEF08A]'
                    : 'text-xs text-[#FEF08A]'
                  : 'text-sm'
            }`}
          >
            {m1Label} · J
          </span>
          {renderLockOverlay(false)}
        </button>
      </div>
    </div>
  );
};
