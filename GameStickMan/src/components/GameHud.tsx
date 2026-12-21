import React, { useState } from 'react';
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

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  isFullscreen: boolean;
  adminDrawerOpen: boolean;
  onToggleAdminDrawer: () => void;
  onToggleDummyMode: () => void;
  onResetRefill: () => void;
  onRematch: () => void;
  onNextArcadeStage?: () => void;
  onSwitchFighter: () => void;
  onToggleFullscreen: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  prefs?: UserGamePrefs;
  onUpdatePrefs?: (patch: Partial<UserGamePrefs>) => void;
  onStartTouchEdit?: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  isFullscreen,
  adminDrawerOpen,
  onToggleAdminDrawer,
  onToggleDummyMode,
  onResetRefill,
  onRematch,
  onNextArcadeStage,
  onSwitchFighter,
  onToggleFullscreen,
  onToggleMute,
  onTogglePause,
  prefs = DEFAULT_GAME_PREFS,
  onUpdatePrefs,
  onStartTouchEdit,
}) => {
  const [pauseTab, setPauseTab] = useState<'match' | 'settings'>('match');
  const profile = getFighterProfile(hud.fighterId);
  const opponentProfile = getFighterProfile(hud.opponentFighterId);
  const isBotMatch = !hud.opponentIsDummy;

  const playerHpPct = Math.max(0, Math.min(100, (hud.playerHp / hud.playerMaxHp) * 100));
  const playerGhostPct = Math.max(0, Math.min(100, (hud.playerGhostHp / hud.playerMaxHp) * 100));
  const playerAwakened = hud.playerAwakeningTimer > 0;
  const energyPct = playerAwakened
    ? Math.max(0, Math.min(100, (hud.playerAwakeningTimer / hud.awakeningMaxDuration) * 100))
    : Math.max(0, Math.min(100, (hud.playerEnergy / hud.playerMaxEnergy) * 100));
  const playerGuardPct = Math.max(
    0,
    Math.min(100, (hud.playerGuardStamina / hud.playerMaxGuardStamina) * 100)
  );

  const dummyHpPct = Math.max(0, Math.min(100, (hud.dummyHp / hud.dummyMaxHp) * 100));
  const dummyGhostPct = Math.max(0, Math.min(100, (hud.dummyGhostHp / hud.dummyMaxHp) * 100));
  const oppAwakened = hud.opponentAwakeningTimer > 0;
  const oppEnergyPct = oppAwakened
    ? Math.max(0, Math.min(100, (hud.opponentAwakeningTimer / hud.awakeningMaxDuration) * 100))
    : Math.max(0, Math.min(100, (hud.opponentEnergy / hud.opponentMaxEnergy) * 100));
  const oppGuardPct = Math.max(
    0,
    Math.min(100, (hud.opponentGuardStamina / hud.opponentMaxGuardStamina) * 100)
  );
  const playerAdminMeta =
    hud.fighterId === 'admin'
      ? getAdminSkillMeta(playerAwakened, hud.playerAdminBlocks, hud.playerAdminSaveStateTimer > 0)
      : null;
  const playerRealManMeta =
    hud.fighterId === 'realman'
      ? getRealManSkillMeta(
          playerAwakened,
          hud.playerFreshHair,
          hud.playerChainOpener,
          hud.playerChainTimer,
          hud.skill1Cooldown,
          hud.skill2Cooldown
        )
      : null;
  const playerHorseMeta =
    hud.fighterId === 'horse'
      ? getHorseSkillMeta(
          playerAwakened,
          hud.playerHorseChainWindow,
          hud.playerHorseChainTimer,
          hud.opponentHorseDevolutionTimer,
          hud.skill1Cooldown,
          hud.skill2Cooldown
        )
      : null;

  const hideHud = hud.awakeningCutsceneActive || hud.realManZCutsceneFullscreen || hud.koBannerActive;

  const toolbarButtons = (
    <div
      className={`${hideHud ? 'pointer-events-none' : 'pointer-events-auto'} flex items-center justify-center gap-0.5 sm:gap-1 shrink-0`}
    >
      <button
        type="button"
        tabIndex={-1}
        data-testid="switch-fighter-btn"
        onClick={(e) => {
          e.currentTarget.blur();
          onSwitchFighter();
        }}
        aria-label="Switch fighter"
        title="Return to Character Select"
        className="inline-flex items-center gap-1.5 px-1.5 sm:px-2 h-5 sm:h-6 text-[9px] sm:text-[10px] font-semibold tracking-wide bg-[#12141D]/92 border border-[#2B3040] text-[#F1F5F9] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        style={{ borderColor: `${profile.theme.glow}75` }}
      >
        <svg
          viewBox="0 0 24 24"
          className="w-3.5 h-3.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M16 3h5v5" />
          <path d="M4 20 21 3" />
          <path d="M21 16v5h-5" />
          <path d="M15 15l6 6" />
          <path d="M4 4l5 5" />
        </svg>
        <span>Swap</span>
      </button>

      {isBotMatch ? (
        <button
          type="button"
          tabIndex={-1}
          data-testid="toolbar-rematch-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onRematch();
          }}
          aria-label="Restart match"
          title="Restart 1v1 Match (Backspace)"
          className="inline-flex items-center gap-1 px-1.5 sm:px-2 h-5 sm:h-6 text-[9px] sm:text-[10px] font-semibold tracking-wide bg-[#12141D]/90 border border-[#2B3040] text-[#E2E8F0] hover:border-[#64748B] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-3.5 h-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          <span>Restart</span>
        </button>
      ) : (
        <>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDummyMode();
            }}
            aria-label={`Dummy mode: ${hud.dummyMode === 'auto-block' ? 'Auto-Block' : 'Stationary'}`}
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 h-5 sm:h-6 text-[9px] sm:text-[10px] font-semibold tracking-wide border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hud.dummyMode === 'auto-block'
                ? 'bg-[#2A2112] border-[#F59E0B]/70 text-[#FDE68A]'
                : 'bg-[#12141D]/90 border-[#2B3040] text-[#E2E8F0] hover:border-[#475569]'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="w-3.5 h-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {hud.dummyMode === 'auto-block' ? (
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              ) : (
                <>
                  <circle cx="12" cy="12" r="9" />
                  <circle cx="12" cy="12" r="3" />
                </>
              )}
            </svg>
            <span>{hud.dummyMode === 'auto-block' ? 'Auto-Block' : 'Stationary'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onResetRefill();
            }}
            aria-label="Reset arena and refill energy"
            title="Reset & Refill 100% Energy (Backspace)"
            className="inline-flex items-center gap-1 px-1.5 sm:px-2 h-5 sm:h-6 text-[9px] sm:text-[10px] font-semibold tracking-wide bg-[#12141D]/90 border border-[#2B3040] text-[#E2E8F0] hover:border-[#64748B] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-3.5 h-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span>Refill</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="training-admin-toggle-btn"
            aria-label="Toggle Training Admin Panel"
            aria-expanded={adminDrawerOpen}
            title="Training Mode Admin Panel"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAdminDrawer();
            }}
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 h-5 sm:h-6 text-[9px] sm:text-[10px] font-mono font-bold tracking-wider uppercase border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              adminDrawerOpen
                ? 'bg-[#2C1F08] border-[#F59E0B] text-[#FEF08A]'
                : 'bg-[#12141D]/92 border-[#2B3040] text-[#FDE68A] hover:border-[#F59E0B]/80 hover:text-white'
            }`}
          >
            <span aria-hidden="true">⚙</span>
            <span>ADMIN</span>
          </button>
        </>
      )}

      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleFullscreen();
        }}
        aria-label={isFullscreen ? 'Exit fullscreen' : 'Toggle fullscreen landscape'}
        title="Fullscreen & Lock Landscape"
        className="inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 bg-[#12141D]/90 border border-[#2B3040] text-[#CBD5E1] hover:text-white hover:border-[#475569] transition-colors shrink-0 cursor-pointer"
      >
        <svg
          viewBox="0 0 24 24"
          className="w-4 h-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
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
      </button>

      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleMute();
        }}
        aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        title="Mute / Unmute (M)"
        className="inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 bg-[#12141D]/90 border border-[#2B3040] text-[#CBD5E1] hover:text-white hover:border-[#475569] transition-colors shrink-0 cursor-pointer"
      >
        <svg
          viewBox="0 0 24 24"
          className="w-4 h-4"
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
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onTogglePause();
        }}
        data-testid="pause-btn"
        aria-label="Pause game"
        title="Pause (Esc / P)"
        className="inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 bg-[#12141D]/90 border border-[#2B3040] text-[#CBD5E1] hover:text-white hover:border-[#475569] transition-colors shrink-0 cursor-pointer"
      >
        <svg
          viewBox="0 0 24 24"
          className="w-4 h-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="6" y="4" width="4" height="16" />
          <rect x="14" y="4" width="4" height="16" />
        </svg>
      </button>
    </div>
  );

  return (
    <>
      {/* Top World-Matched Ink-Wash HUD with Dynamic Fighter Accents (Fades out during 4.5s Awakening Cinema) */}
      <div
        data-testid="game-hud"
        className={`pointer-events-none fixed inset-x-0 top-0 z-20 px-2 pt-1.5 sm:px-3 sm:pt-2 transition-opacity duration-200 ${
          hideHud ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="w-full">
          <div className="flex items-start justify-between gap-2 sm:gap-3">
            {/* Left Corner Cluster: Compact Player Fighter HP & Ultimate Meter */}
            <div className="w-[27%] sm:w-[23%] lg:w-[21%] max-w-[215px] min-w-0">
              <div className="mb-0.5 flex items-baseline justify-between gap-1.5">
                <span
                  data-testid="hud-fighter-name"
                  className="font-display text-xs sm:text-sm font-bold tracking-wider uppercase truncate hud-text-stroke text-[#F8FAFC]"
                >
                  {profile.name}
                </span>
                <span
                  data-testid="hud-player-hp"
                  className="font-display text-[11px] sm:text-xs font-bold text-[#CBD5E1] tabular-nums shrink-0 hud-text-stroke"
                >
                  {hud.playerHp}
                </span>
              </div>
              {hud.gameMode === 'bot' && hud.bestOfRounds === 3 && (
                <div className="mb-0.5 flex items-center gap-1" data-testid="player-round-pips" aria-label={`Player rounds won: ${hud.playerRoundWins}`}>
                  {[0, 1].map((idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 w-3 border transition-colors ${
                        idx < hud.playerRoundWins
                          ? 'border-[#FBBF24] bg-[#FBBF24]'
                          : 'border-[#334155] bg-[#11131B]'
                      }`}
                    />
                  ))}
                </div>
              )}

              {/* Slanted Dynamic-Accent Player HP Bar (Compact Corner) */}
              <div className="relative h-2 sm:h-2.5 w-full bg-[#11131B] border border-[#2C3140] blade-clip-left overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 bg-[#E2E8F0]/75 transition-[width] duration-300 ease-out"
                  style={{ width: `${playerGhostPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 transition-colors duration-200"
                  style={{
                    width: `${playerHpPct}%`,
                    backgroundColor: profile.theme.primary,
                  }}
                />
                <div className="absolute inset-x-0 top-0 h-[1px] bg-white/30" />
              </div>

              {/* Player Awakening / Ultimate Energy Bar */}
              <div className="mt-1 flex items-center gap-1.5" data-testid="player-awakening-bar">
                <div
                  className="relative h-1.5 flex-1 bg-[#11131B] border blade-clip-left overflow-hidden"
                  style={{
                    borderColor: playerAwakened ? '#FBBF24' : '#272B38',
                    boxShadow: playerAwakened ? `0 0 12px ${profile.awakening.auraColor}90` : undefined,
                  }}
                >
                  <div
                    className="absolute inset-y-0 left-0 transition-[width] duration-100"
                    style={{
                      width: `${energyPct}%`,
                      backgroundColor: playerAwakened
                        ? '#FBBF24'
                        : hud.ultimateReady
                          ? '#F59E0B'
                          : profile.theme.glow,
                    }}
                  />
                </div>
                <span
                  data-testid="player-energy-label"
                  className="font-display text-[11px] sm:text-xs font-bold tracking-wider tabular-nums shrink-0 hud-text-stroke whitespace-nowrap"
                  style={{
                    color: playerAwakened
                      ? '#FEF08A'
                      : hud.ultimateReady
                        ? '#FBBF24'
                        : profile.theme.bright,
                  }}
                >
                  {playerAwakened
                    ? `AWAKENED · ${hud.playerAwakeningTimer.toFixed(1)}s`
                    : hud.ultimateReady
                      ? 'AWAKEN READY'
                      : `${hud.playerEnergy}%`}
                </span>
              </div>

              {/* Thin Gold Player Guard Stamina Bar */}
              <div className="mt-0.5 flex items-center gap-1.5" data-testid="player-guard-bar">
                <div className="relative h-1 flex-1 bg-[#11131B] border border-[#272B38] blade-clip-left overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 transition-[width] duration-100"
                    style={{
                      width: `${playerGuardPct}%`,
                      backgroundColor: hud.playerGuardBroken
                        ? '#EF4444'
                        : hud.playerGuardCooldown > 0
                          ? '#92400E'
                          : '#F59E0B',
                    }}
                  />
                </div>
                <span
                  className={`font-display text-[10px] font-bold tracking-wider uppercase tabular-nums shrink-0 hud-text-stroke ${
                    hud.playerGuardBroken
                      ? 'text-[#F87171]'
                      : hud.playerGuardCooldown > 0
                        ? 'text-[#FCD34D]'
                        : 'text-[#FDE68A]'
                  }`}
                >
                  {hud.playerGuardBroken
                    ? 'BROKEN'
                    : hud.playerGuardCooldown > 0
                      ? `CD ${hud.playerGuardCooldown.toFixed(1)}s`
                      : `GRD ${hud.playerGuardStamina}`}
                </span>
              </div>

              {hud.fighterId === 'admin' && (
                <div
                  className="mt-1.5 flex items-center gap-2"
                  data-testid="player-admin-blocks-bar"
                  data-blocks={hud.playerAdminBlocks}
                >
                  <div className="flex flex-1 items-center gap-1">
                    {Array.from({ length: COMBAT_TUNING.ADMIN_MAX_BLOCKS }).map((_, idx) => {
                      const filled = idx < hud.playerAdminBlocks;
                      const isFull = hud.playerAdminBlocks >= COMBAT_TUNING.ADMIN_MAX_BLOCKS;
                      return (
                        <div
                          key={idx}
                          className="relative h-2 flex-1 border transition-colors duration-150"
                          style={{
                            borderColor: filled
                              ? isFull
                                ? '#ECFDF5'
                                : '#00FF66'
                              : '#1E3A2F',
                            backgroundColor: filled
                              ? isFull
                                ? '#00FF66'
                                : '#10B981'
                              : '#07120D',
                            boxShadow: filled
                              ? isFull
                                ? '0 0 10px rgba(0, 255, 102, 0.85)'
                                : '0 0 6px rgba(0, 255, 102, 0.45)'
                              : undefined,
                          }}
                        />
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <div className="flex items-center gap-[2px]" aria-hidden="true">
                      {Array.from({ length: COMBAT_TUNING.ADMIN_HITS_PER_BLOCK }).map((_, pi) => (
                        <span
                          key={pi}
                          className="inline-block h-1.5 w-1"
                          style={{
                            backgroundColor:
                              hud.playerAdminBlocks >= COMBAT_TUNING.ADMIN_MAX_BLOCKS ||
                              pi < hud.playerAdminM1Charge
                                ? '#00FF66'
                                : '#1F2937',
                          }}
                        />
                      ))}
                    </div>
                    <span
                      data-testid="player-admin-blocks-label"
                      className="font-mono text-[10px] font-extrabold tracking-wider uppercase tabular-nums hud-text-stroke"
                      style={{
                        color:
                          hud.playerAdminBlocks >= COMBAT_TUNING.ADMIN_MAX_BLOCKS
                            ? '#ECFDF5'
                            : hud.playerAdminBlocks >= 2
                              ? '#00FF66'
                              : '#6EE7B7',
                      }}
                    >
                      {hud.playerAdminBlocks >= COMBAT_TUNING.ADMIN_MAX_BLOCKS
                        ? 'ROOT 4/4'
                        : `MEM ${hud.playerAdminBlocks}/4`}
                    </span>
                  </div>
                </div>
              )}

              {hud.fighterId === 'realman' && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <div
                    data-testid="player-fresh-hair-badge"
                    data-fresh={hud.playerFreshHair ? 'true' : 'false'}
                    data-combing={hud.playerCombing ? 'true' : 'false'}
                    className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider uppercase ${
                      hud.playerCombing
                        ? 'border-[#F59E0B] bg-[#311F06]/92 text-[#FDE68A]'
                        : hud.playerFreshHair
                          ? 'border-[#FACC15] bg-[#292006]/94 text-[#FEF9C3]'
                          : 'border-[#334155] bg-[#111520]/90 text-[#CBD5E1]'
                    }`}
                  >
                    {hud.playerFreshHair ? (
                      <svg
                        viewBox="0 0 24 24"
                        className="h-3 w-3 text-[#FACC15] shrink-0"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" />
                      </svg>
                    ) : (
                      <svg
                        viewBox="0 0 24 24"
                        className="h-3 w-3 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M4 16l3-8 4 5 3-9 3 6 3-4v10" />
                      </svg>
                    )}
                    <span>
                      {hud.playerCombing
                        ? 'COMBING...'
                        : hud.playerFreshHair
                          ? 'FRESH HAIR · READY'
                          : 'HAIR: MESSY · [R] COMB'}
                    </span>
                  </div>
                  {playerRealManMeta?.chainLabel && (
                    <div
                      data-testid="player-chain-ready-badge"
                      className="inline-flex items-center gap-1 border border-[#FACC15] bg-[#3B2305]/95 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FEF08A] uppercase tabular-nums animate-pulse"
                    >
                      <span>⚡ {playerRealManMeta.chainLabel}</span>
                      <span>· {hud.playerChainTimer.toFixed(1)}s</span>
                    </div>
                  )}
                </div>
              )}

              {hud.playerFlashStunTimer > 0 && (
                <div
                  data-testid="player-flash-stun-badge"
                  className="mt-1 inline-flex items-center gap-1.5 border border-[#FACC15]/85 bg-[#2A1E04]/92 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FEF08A] uppercase tabular-nums"
                >
                  <span>FLASH STUNNED · {hud.playerFlashStunTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.playerAuraWalkDebuffTimer > 0 && (
                <div
                  data-testid="player-aura-debuff-badge"
                  className="mt-1 inline-flex items-center gap-1.5 border border-[#F59E0B]/80 bg-[#271806]/92 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FDE68A] uppercase tabular-nums"
                >
                  <span>AURA PRESSURE · -30% SPD · -20% DMG · {hud.playerAuraWalkDebuffTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.playerCancelledZDebuffTimer > 0 && (
                <div
                  data-testid="player-cancelled-z-badge"
                  className="mt-1 inline-flex items-center gap-1.5 border border-[#FB7185]/85 bg-[#2C0A15]/94 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FDA4AF] uppercase tabular-nums"
                >
                  <span>CANCELLED ON "Z" · -60% SPD · -40% DMG · {hud.playerCancelledZDebuffTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.fighterId === 'horse' && playerHorseMeta?.chainLabel && (
                <div
                  data-testid="player-horse-chain-badge"
                  className="mt-1.5 inline-flex items-center gap-1.5 border border-[#FACC15] bg-[#3B1806]/95 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FEF08A] uppercase tabular-nums animate-pulse"
                >
                  <span>⚡ {playerHorseMeta.chainLabel}</span>
                  {hud.playerHorseChainTimer > 0 && (
                    <span>· {hud.playerHorseChainTimer.toFixed(1)}s</span>
                  )}
                </div>
              )}

              {hud.playerGaggingTimer > 0 && (
                <div
                  data-testid="player-gagging-badge"
                  className="mt-1 inline-flex items-center gap-1.5 border border-[#4ADE80]/90 bg-[#052E16]/94 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#BBF7D0] uppercase tabular-nums"
                >
                  <span>GAGGING · {hud.playerGaggingTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.playerMudSlowTimer > 0 && (
                <div
                  data-testid="player-mud-slow-badge"
                  className="mt-1 inline-flex items-center gap-1.5 border border-[#D97706]/85 bg-[#2A1504]/92 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FDE68A] uppercase tabular-nums"
                >
                  <span>MUD SLOW -20% · {hud.playerMudSlowTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.playerHorseDevolutionTimer > 0 && (
                <div
                  data-testid="player-horse-devolution-badge"
                  className="mt-1 inline-flex items-center gap-1.5 border border-[#DC2626]/90 bg-[#2C090C]/95 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FDE68A] uppercase tabular-nums"
                >
                  <span>HORSE FORM · {hud.playerHorseDevolutionTimer.toFixed(1)}s · RAM ONLY</span>
                </div>
              )}

              {hud.playerSkillLockoutTimer > 0 && (
                <div
                  data-testid="player-lockout-badge"
                  className="mt-1 inline-flex items-center gap-1.5 border border-[#FF2A4B]/80 bg-[#2A050A]/90 px-2 py-0.5 text-[10px] font-mono font-bold tracking-wider text-[#FDA4AF] uppercase tabular-nums"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3 w-3 text-[#FF2A4B] shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                  <span>SKILLS LOCKED · {hud.playerSkillLockoutTimer.toFixed(1)}s</span>
                </div>
              )}
            </div>

            {/* Always-Top-Center Micro Toolbar (Single Row on Mobile & Desktop — Zero Arena Obstruction!) */}
            <div
              data-testid="top-center-toolbar"
              className="flex items-center justify-center flex-wrap gap-0.5 min-w-0 px-0.5"
            >
              {hud.gameMode === 'arcade' && (
                <span
                  data-testid="arcade-stage-pill"
                  className="h-5 sm:h-6 inline-flex items-center px-1.5 bg-[#2A1D08] border border-[#F59E0B]/60 text-[9px] sm:text-[10px] font-mono font-extrabold text-[#FDE68A] uppercase tracking-wider whitespace-nowrap"
                >
                  STG {hud.arcadeStage}/{hud.arcadeTotalStages}
                </span>
              )}
              {hud.gameMode === 'survival' && (
                <span
                  data-testid="survival-wave-pill"
                  className="h-5 sm:h-6 inline-flex items-center px-1.5 bg-[#2A0E16] border border-[#F43F5E]/60 text-[9px] sm:text-[10px] font-mono font-extrabold text-[#FECDD3] uppercase tracking-wider whitespace-nowrap"
                >
                  WAVE {hud.survivalWave}
                </span>
              )}
              {toolbarButtons}
            </div>

            {/* Right Corner Cluster: Compact Training Dummy OR Opponent HP & Energy */}
            <div className="w-[27%] sm:w-[23%] lg:w-[21%] max-w-[215px] min-w-0 text-right">
              <div className="mb-0.5 flex items-baseline justify-between gap-1.5">
                <span
                  data-testid="hud-opponent-hp"
                  className="font-display text-[11px] sm:text-xs font-bold text-[#CBD5E1] tabular-nums shrink-0 hud-text-stroke"
                >
                  {hud.dummyHp}
                </span>
                <span
                  data-testid="hud-opponent-name"
                  className={`font-display text-xs sm:text-sm font-bold tracking-wider uppercase truncate hud-text-stroke ${
                    isBotMatch ? 'text-[#F8FAFC]' : 'text-[#D6D1C7]'
                  }`}
                >
                  {isBotMatch ? opponentProfile.name : `Dummy · ${opponentProfile.shortName}`}
                </span>
              </div>

              {hud.gameMode === 'bot' && hud.bestOfRounds === 3 && (
                <div className="mb-0.5 flex items-center justify-end gap-1" data-testid="opponent-round-pips" aria-label={`Opponent rounds won: ${hud.opponentRoundWins}`}>
                  {[0, 1].map((idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 w-3 border transition-colors ${
                        idx < hud.opponentRoundWins
                          ? 'border-[#F87171] bg-[#EF4444]'
                          : 'border-[#334155] bg-[#11131B]'
                      }`}
                    />
                  ))}
                </div>
              )}
              {/* Slanted Opponent HP Bar (Compact Corner) */}
              <div className="relative h-2 sm:h-2.5 w-full bg-[#11131B] border border-[#2C3140] blade-clip-right overflow-hidden">
                <div
                  className="absolute inset-y-0 right-0 bg-white/75 transition-[width] duration-300 ease-out"
                  style={{ width: `${dummyGhostPct}%` }}
                />
                <div
                  className="absolute inset-y-0 right-0 transition-colors duration-150"
                  style={{
                    width: `${dummyHpPct}%`,
                    backgroundColor: isBotMatch
                      ? opponentProfile.theme.primary
                      : hud.dummyHealing
                        ? '#10B981'
                        : opponentProfile.theme.primary,
                  }}
                />
                <div className="absolute inset-x-0 top-0 h-[1px] bg-white/30" />
              </div>

              {/* Bot Ultimate Meter & Thin Gold Guard Stamina Bar OR Training Dummy Status */}
              {isBotMatch ? (
                <>
                  <div className="mt-1.5 flex items-center justify-end gap-2" data-testid="opponent-awakening-bar">
                    <span
                      className="font-display text-[11px] sm:text-xs font-bold tracking-wider uppercase tabular-nums shrink-0 hud-text-stroke whitespace-nowrap"
                      style={{
                        color: oppAwakened
                          ? '#FEF08A'
                          : hud.opponentUltimateReady
                            ? '#FBBF24'
                            : opponentProfile.theme.bright,
                      }}
                    >
                      {oppAwakened
                        ? `AWAKENED · ${hud.opponentAwakeningTimer.toFixed(1)}s`
                        : hud.opponentUltimateReady
                          ? 'CPU AWAKEN'
                          : `CPU · ${hud.botDifficulty === 'aggressive' ? 'AGG' : 'NRM'} ${hud.opponentEnergy}%`}
                    </span>
                    <div
                      className="relative h-2 flex-1 bg-[#11131B] border blade-clip-right overflow-hidden"
                      style={{
                        borderColor: oppAwakened ? '#FBBF24' : '#272B38',
                        boxShadow: oppAwakened ? `0 0 12px ${opponentProfile.awakening.auraColor}90` : undefined,
                      }}
                    >
                      <div
                        className="absolute inset-y-0 right-0 transition-[width] duration-100"
                        style={{
                          width: `${oppEnergyPct}%`,
                          backgroundColor: oppAwakened
                            ? '#FBBF24'
                            : hud.opponentUltimateReady
                              ? '#F59E0B'
                              : opponentProfile.theme.glow,
                        }}
                      />
                    </div>
                  </div>

                  <div
                    className="mt-1 flex items-center justify-end gap-2"
                    data-testid="opponent-guard-bar"
                  >
                    <span
                      className={`font-display text-[10px] font-bold tracking-wider uppercase tabular-nums shrink-0 hud-text-stroke ${
                        hud.opponentGuardBroken
                          ? 'text-[#F87171]'
                          : hud.opponentGuardCooldown > 0
                            ? 'text-[#FCD34D]'
                            : 'text-[#FDE68A]'
                      }`}
                    >
                      {hud.opponentGuardBroken
                        ? 'BROKEN'
                        : hud.opponentGuardCooldown > 0
                          ? `CD ${hud.opponentGuardCooldown.toFixed(1)}s`
                          : `GRD ${hud.opponentGuardStamina}`}
                    </span>
                    <div className="relative h-1.5 flex-1 bg-[#11131B] border border-[#272B38] blade-clip-right overflow-hidden">
                      <div
                        className="absolute inset-y-0 right-0 transition-[width] duration-100"
                        style={{
                          width: `${oppGuardPct}%`,
                          backgroundColor: hud.opponentGuardBroken
                            ? '#EF4444'
                            : hud.opponentGuardCooldown > 0
                              ? '#92400E'
                              : '#F59E0B',
                        }}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="mt-1 flex items-center justify-end gap-2 text-[11px] font-semibold tracking-wider uppercase hud-text-stroke">
                  {oppAwakened && (
                    <span className="font-display font-bold text-[#FEF08A] tabular-nums whitespace-nowrap">
                      AWAKENED · {hud.opponentAwakeningTimer.toFixed(1)}s
                    </span>
                  )}
                  <span
                    data-testid="hud-dummy-behavior-label"
                    className={
                      hud.dummyHealing
                        ? 'text-[#34D399]'
                        : hud.trainingDummyBehavior === 'ai-fight'
                          ? 'text-[#F87171]'
                          : hud.trainingDummyBehavior === 'spam-m1'
                            ? 'text-[#FB923C]'
                            : hud.trainingDummyBehavior === 'auto-block'
                              ? 'text-[#FBBF24]'
                              : 'text-[#94A3B8]'
                    }
                  >
                    {hud.dummyHealing
                      ? 'Self-Healing'
                      : hud.trainingDummyBehavior === 'ai-fight'
                        ? 'AI Fight'
                        : hud.trainingDummyBehavior === 'spam-m1'
                          ? 'Spam M1'
                          : hud.trainingDummyBehavior === 'auto-block'
                            ? 'Auto Block'
                            : 'Stationary'}
                  </span>
                </div>
              )}

              {hud.opponentFighterId === 'admin' && (
                <div
                  className="mt-1.5 flex items-center justify-end gap-2"
                  data-testid="opponent-admin-blocks-bar"
                  data-blocks={hud.opponentAdminBlocks}
                >
                  <span
                    className="font-mono text-[10px] font-extrabold tracking-wider uppercase tabular-nums shrink-0 hud-text-stroke"
                    style={{
                      color:
                        hud.opponentAdminBlocks >= COMBAT_TUNING.ADMIN_MAX_BLOCKS
                          ? '#ECFDF5'
                          : hud.opponentAdminBlocks >= 2
                            ? '#00FF66'
                            : '#6EE7B7',
                    }}
                  >
                    {hud.opponentAdminBlocks >= COMBAT_TUNING.ADMIN_MAX_BLOCKS
                      ? 'ROOT 4/4'
                      : `MEM ${hud.opponentAdminBlocks}/4`}
                  </span>
                  <div className="flex flex-1 items-center gap-1">
                    {Array.from({ length: COMBAT_TUNING.ADMIN_MAX_BLOCKS }).map((_, idx) => {
                      const mirrorIdx = COMBAT_TUNING.ADMIN_MAX_BLOCKS - 1 - idx;
                      const filled = mirrorIdx < hud.opponentAdminBlocks;
                      const isFull = hud.opponentAdminBlocks >= COMBAT_TUNING.ADMIN_MAX_BLOCKS;
                      return (
                        <div
                          key={idx}
                          className="relative h-2 flex-1 border transition-colors duration-150"
                          style={{
                            borderColor: filled
                              ? isFull
                                ? '#ECFDF5'
                                : '#00FF66'
                              : '#1E3A2F',
                            backgroundColor: filled
                              ? isFull
                                ? '#00FF66'
                                : '#10B981'
                              : '#07120D',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {hud.opponentFighterId === 'realman' && (
                <div
                  data-testid="opponent-fresh-hair-badge"
                  data-fresh={hud.opponentFreshHair ? 'true' : 'false'}
                  data-combing={hud.opponentCombing ? 'true' : 'false'}
                  className={`mt-1.5 inline-flex items-center justify-end gap-1.5 border px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider uppercase ${
                    hud.opponentCombing
                      ? 'border-[#F59E0B] bg-[#311F06]/92 text-[#FDE68A]'
                      : hud.opponentFreshHair
                        ? 'border-[#FACC15] bg-[#292006]/94 text-[#FEF9C3]'
                        : 'border-[#334155] bg-[#111520]/90 text-[#CBD5E1]'
                  }`}
                >
                  <span>
                    {hud.opponentCombing
                      ? 'COMBING...'
                      : hud.opponentFreshHair
                        ? 'FRESH HAIR · READY'
                        : 'HAIR: MESSY'}
                  </span>
                  {hud.opponentFreshHair && (
                    <svg
                      viewBox="0 0 24 24"
                      className="h-3 w-3 text-[#FACC15] shrink-0"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" />
                    </svg>
                  )}
                </div>
              )}

              {hud.opponentFlashStunTimer > 0 && (
                <div
                  data-testid="opponent-flash-stun-badge"
                  className="mt-1 inline-flex items-center justify-end gap-1.5 border border-[#FACC15]/85 bg-[#2A1E04]/92 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FEF08A] uppercase tabular-nums"
                >
                  <span>FLASH STUNNED · {hud.opponentFlashStunTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.opponentAuraWalkDebuffTimer > 0 && (
                <div
                  data-testid="opponent-aura-debuff-badge"
                  className="mt-1 inline-flex items-center justify-end gap-1.5 border border-[#F59E0B]/80 bg-[#271806]/92 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FDE68A] uppercase tabular-nums"
                >
                  <span>AURA PRESSURE · -30% SPD · -20% DMG · {hud.opponentAuraWalkDebuffTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.opponentCancelledZDebuffTimer > 0 && (
                <div
                  data-testid="opponent-cancelled-z-badge"
                  className="mt-1 inline-flex items-center justify-end gap-1.5 border border-[#FB7185]/85 bg-[#2C0A15]/94 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FDA4AF] uppercase tabular-nums"
                >
                  <span>CANCELLED ON "Z" · -60% SPD · -40% DMG · {hud.opponentCancelledZDebuffTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.opponentGaggingTimer > 0 && (
                <div
                  data-testid="opponent-gagging-badge"
                  className="mt-1 inline-flex items-center justify-end gap-1.5 border border-[#4ADE80]/90 bg-[#052E16]/94 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#BBF7D0] uppercase tabular-nums"
                >
                  <span>GAGGING · {hud.opponentGaggingTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.opponentMudSlowTimer > 0 && (
                <div
                  data-testid="opponent-mud-slow-badge"
                  className="mt-1 inline-flex items-center justify-end gap-1.5 border border-[#D97706]/85 bg-[#2A1504]/92 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FDE68A] uppercase tabular-nums"
                >
                  <span>MUD SLOW -20% · {hud.opponentMudSlowTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.opponentHorseDevolutionTimer > 0 && (
                <div
                  data-testid="opponent-horse-devolution-badge"
                  className="mt-1 inline-flex items-center justify-end gap-1.5 border border-[#DC2626]/90 bg-[#2C090C]/95 px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-[#FDE68A] uppercase tabular-nums"
                >
                  <span>HORSE FORM · {hud.opponentHorseDevolutionTimer.toFixed(1)}s</span>
                </div>
              )}

              {hud.opponentSkillLockoutTimer > 0 && (
                <div
                  data-testid="opponent-lockout-badge"
                  className="mt-1 inline-flex items-center justify-end gap-1.5 border border-[#FF2A4B]/80 bg-[#2A050A]/90 px-2 py-0.5 text-[10px] font-mono font-bold tracking-wider text-[#FDA4AF] uppercase tabular-nums"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3 w-3 text-[#FF2A4B] shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                  <span>SKILLS LOCKED · {hud.opponentSkillLockoutTimer.toFixed(1)}s</span>
                </div>
              )}
            </div>
          </div>



          {/* Live Combo Counters (Left = Bot Combo on Player, Right = Player Combo on Opponent) */}
          {(hud.comboCount > 0 || hud.botComboCount > 0) && (
            <div className="mt-2 sm:mt-3 flex items-start justify-between gap-4">
              <div>
                {hud.botComboCount > 0 && (
                  <div
                    key={`bot-${hud.botComboCount}`}
                    data-testid="bot-combo-counter"
                    className="inline-flex flex-col items-start origin-left animate-combo-pop"
                  >
                    <div className="flex items-baseline gap-1.5">
                      <span
                        className="font-display italic font-extrabold text-3xl sm:text-5xl leading-none tabular-nums hud-text-stroke"
                        style={{ color: opponentProfile.theme.glow }}
                      >
                        {hud.botComboCount}
                      </span>
                      <span className="font-display italic font-bold text-base sm:text-xl tracking-wider text-white uppercase hud-text-stroke">
                        {hud.botComboCount === 1 ? 'Hit' : 'Hits'}
                      </span>
                    </div>
                    <span className="font-display font-bold text-xs tracking-widest text-[#E2E8F0] tabular-nums uppercase hud-text-stroke">
                      CPU {hud.botComboDamage} DMG
                    </span>
                  </div>
                )}
              </div>

              <div>
                {hud.comboCount > 0 && (
                  <div
                    key={`player-${hud.comboCount}`}
                    data-testid="combo-counter"
                    className="inline-flex flex-col items-end origin-right animate-combo-pop"
                  >
                    <div className="flex items-baseline gap-1.5">
                      <span
                        className="font-display italic font-extrabold text-4xl sm:text-6xl leading-none tabular-nums hud-text-stroke"
                        style={{ color: profile.theme.glow }}
                      >
                        {hud.comboCount}
                      </span>
                      <span className="font-display italic font-bold text-lg sm:text-2xl tracking-wider text-white uppercase hud-text-stroke">
                        {hud.comboCount === 1 ? 'Hit' : 'Hits'}
                      </span>
                    </div>
                    <span className="font-display font-bold text-xs sm:text-sm tracking-widest text-[#E2E8F0] tabular-nums uppercase hud-text-stroke">
                      {hud.comboDamage} DMG
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Non-blocking Round / Stage / Wave Callout Banner */}
      {hud.phase === 'playing' && hud.roundBannerText && !hud.awakeningCutsceneActive && !hud.koBannerActive && (
        <div
          data-testid="round-banner"
          className="pointer-events-none fixed inset-x-0 top-16 sm:top-20 z-30 flex justify-center"
        >
          <div className="border border-[#FBBF24]/50 bg-[#0B0D14]/88 px-5 py-1.5 backdrop-blur-sm shadow-2xl">
            <span className="font-display italic text-xl sm:text-3xl font-extrabold tracking-[0.2em] uppercase text-[#FEF08A]">
              {hud.roundBannerText}
            </span>
          </div>
        </div>
      )}

      {/* KO / Post-Match Stats & Grade Overlay */}
      {hud.phase === 'ko' && (() => {
        const isArcadeMidClear =
          hud.gameMode === 'arcade' &&
          hud.winner === 'player' &&
          hud.arcadeStage < hud.arcadeTotalStages;
        const isArcadeClear =
          hud.gameMode === 'arcade' &&
          hud.winner === 'player' &&
          hud.arcadeStage >= hud.arcadeTotalStages;
        const headingText = isArcadeClear
          ? 'Tower Cleared'
          : isArcadeMidClear
            ? `Stage ${hud.arcadeStage} Clear`
            : hud.gameMode === 'survival'
              ? `Wave ${hud.survivalWave} Ended`
              : hud.winner === 'player'
                ? 'Victory'
                : 'Defeat';
        const rankColor =
          hud.matchRank === 'S'
            ? '#FACC15'
            : hud.matchRank === 'A'
              ? '#38BDF8'
              : hud.matchRank === 'B'
                ? '#4ADE80'
                : '#94A3B8';
        const mins = Math.floor(hud.matchElapsedSec / 60);
        const secs = String(hud.matchElapsedSec % 60).padStart(2, '0');
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={headingText}
            data-testid="ko-overlay"
            className="fixed inset-0 z-40 flex items-center justify-center bg-[#06070B]/82 p-3 sm:p-4"
          >
            <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto border border-[#2C3140] bg-[#10121B]/96 p-4 sm:p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div
                    className="h-[3px] w-14 mb-2"
                    style={{
                      backgroundColor: hud.winner === 'player' ? profile.theme.glow : '#EF4444',
                    }}
                  />
                  <h2
                    data-testid="ko-heading"
                    className="font-display italic text-3xl sm:text-5xl font-extrabold tracking-wider uppercase leading-none"
                    style={{
                      color: hud.winner === 'player' ? profile.theme.bright : '#F87171',
                    }}
                  >
                    {headingText}
                  </h2>
                  <p className="mt-1 text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                    {profile.name} vs {opponentProfile.name}
                    {hud.gameMode === 'bot' && hud.bestOfRounds === 3
                      ? ` · BO3 (${hud.playerRoundWins}-${hud.opponentRoundWins})`
                      : hud.gameMode === 'arcade'
                        ? ` · Arcade ${hud.arcadeStage}/${hud.arcadeTotalStages}`
                        : hud.gameMode === 'survival'
                          ? ` · Survival Wave ${hud.survivalWave}`
                          : ''}
                  </p>
                </div>
                <div
                  data-testid="match-rank-badge"
                  className="shrink-0 flex flex-col items-center justify-center h-14 w-14 border-2 bg-[#0A0C12]"
                  style={{ borderColor: rankColor }}
                >
                  <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-[#94A3B8]">
                    RANK
                  </span>
                  <span
                    className="font-display italic text-3xl font-black leading-none"
                    style={{ color: rankColor }}
                  >
                    {hud.matchRank}
                  </span>
                </div>
              </div>

              {/* 6-Metric Post-Match Telemetry Grid */}
              <div className="mt-4 grid grid-cols-3 gap-2 border-y border-[#232735] py-3 text-center">
                <div>
                  <div className="text-[9px] font-bold uppercase tracking-widest text-[#94A3B8]">
                    Damage
                  </div>
                  <div className="mt-0.5 font-display text-lg sm:text-xl font-extrabold text-white tabular-nums">
                    {hud.playerTotalDamage}
                  </div>
                </div>
                <div className="border-x border-[#232735]">
                  <div className="text-[9px] font-bold uppercase tracking-widest text-[#94A3B8]">
                    Max Combo
                  </div>
                  <div className="mt-0.5 font-display text-lg sm:text-xl font-extrabold text-white tabular-nums">
                    {hud.playerMaxCombo}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase tracking-widest text-[#94A3B8]">
                    Parries
                  </div>
                  <div className="mt-0.5 font-display text-lg sm:text-xl font-extrabold text-[#FBBF24] tabular-nums">
                    {hud.playerParries}
                  </div>
                </div>
                <div className="pt-2 border-t border-[#232735]/70">
                  <div className="text-[9px] font-bold uppercase tracking-widest text-[#94A3B8]">
                    Guard Breaks
                  </div>
                  <div className="mt-0.5 font-display text-lg sm:text-xl font-extrabold text-[#FB923C] tabular-nums">
                    {hud.playerGuardBreaks}
                  </div>
                </div>
                <div className="pt-2 border-t border-x border-[#232735]/70">
                  <div className="text-[9px] font-bold uppercase tracking-widest text-[#94A3B8]">
                    Time
                  </div>
                  <div className="mt-0.5 font-display text-lg sm:text-xl font-extrabold text-white tabular-nums">
                    {mins}:{secs}
                  </div>
                </div>
                <div className="pt-2 border-t border-[#232735]/70">
                  <div className="text-[9px] font-bold uppercase tracking-widest text-[#94A3B8]">
                    {hud.gameMode === 'survival' ? 'Wave' : 'HP Left'}
                  </div>
                  <div className="mt-0.5 font-display text-lg sm:text-xl font-extrabold text-[#4ADE80] tabular-nums">
                    {hud.gameMode === 'survival'
                      ? hud.survivalWave
                      : hud.winner === 'player'
                        ? hud.playerHp
                        : hud.dummyHp}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2">
                {isArcadeMidClear && onNextArcadeStage ? (
                  <button
                    type="button"
                    data-testid="next-arcade-stage-btn"
                    onClick={onNextArcadeStage}
                    className="w-full text-white font-display italic font-extrabold text-lg sm:text-xl tracking-widest uppercase py-2.5 transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: profile.theme.primary,
                      boxShadow: `0 0 24px ${profile.theme.primary}55`,
                    }}
                  >
                    Next Stage ({hud.arcadeStage + 1}/{hud.arcadeTotalStages})
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="rematch-btn"
                    onClick={onRematch}
                    className="w-full text-white font-display italic font-extrabold text-lg sm:text-xl tracking-widest uppercase py-2.5 transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: profile.theme.primary,
                      boxShadow: `0 0 24px ${profile.theme.primary}55`,
                    }}
                  >
                    {hud.gameMode === 'arcade' || hud.gameMode === 'survival' ? 'Play Again' : 'Rematch'}
                  </button>
                )}
                <button
                  type="button"
                  data-testid="back-to-select-btn"
                  onClick={onSwitchFighter}
                  className="w-full bg-[#191D28] hover:bg-[#232938] border border-[#2E3445] text-[#E2E8F0] font-semibold text-xs sm:text-sm py-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Back to Character Select
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Compact Never-Softlock Pause Modal with Package 4 Settings & Touch HUD Editor */}
      {hud.phase === 'paused' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Game Paused"
          data-testid="pause-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) onTogglePause();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080C]/80 p-2 sm:p-4"
        >
          <div className="w-full max-w-sm max-h-[88dvh] overflow-y-auto bg-[#11131B] border border-[#2C3140] p-3.5 sm:p-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="font-display italic text-xl font-extrabold tracking-wider text-white uppercase leading-none">
                  Paused
                </h2>
                <div className="inline-flex border border-[#2B3040] bg-[#0B0D14]">
                  <button
                    type="button"
                    data-testid="pause-tab-match"
                    onClick={() => setPauseTab('match')}
                    className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider cursor-pointer ${
                      pauseTab === 'match' ? 'bg-[#252C3F] text-white' : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    Match
                  </button>
                  <button
                    type="button"
                    data-testid="pause-tab-settings"
                    onClick={() => setPauseTab('settings')}
                    className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border-l border-[#2B3040] cursor-pointer ${
                      pauseTab === 'settings' ? 'bg-[#252C3F] text-white' : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    HUD &amp; FX
                  </button>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close pause menu"
                onClick={onTogglePause}
                className="w-7 h-7 inline-flex items-center justify-center border border-[#2E3445] bg-[#1B1E29] text-[#CBD5E1] hover:text-white cursor-pointer shrink-0"
              >
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {pauseTab === 'match' ? (
              <>
                {/* Primary Actions Always Pinned at Top (Never Clipped on Landscape Mobile!) */}
                <div className="mt-2.5 flex flex-col gap-1.5">
                  <button
                    type="button"
                    data-testid="pause-resume-btn"
                    onClick={onTogglePause}
                    className="w-full text-white font-display font-bold text-base tracking-wider uppercase py-1.5 transition-colors cursor-pointer"
                    style={{ backgroundColor: profile.theme.primary }}
                  >
                    Resume
                  </button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid="pause-restart-btn"
                      onClick={() => {
                        if (isBotMatch) {
                          onRematch();
                        } else {
                          onResetRefill();
                          onTogglePause();
                        }
                      }}
                      className="bg-[#1B1E29] hover:bg-[#242938] border border-[#2E3445] text-[#F1F5F9] font-semibold text-xs py-1.5 transition-colors cursor-pointer"
                    >
                      {isBotMatch ? 'Restart Match' : 'Reset & Refill'}
                    </button>
                    <button
                      type="button"
                      data-testid="pause-switch-btn"
                      onClick={onSwitchFighter}
                      className="bg-[#1B1E29] hover:bg-[#242938] border border-[#2E3445] text-[#CBD5E1] font-semibold text-xs py-1.5 transition-colors cursor-pointer"
                    >
                      Switch Fighter
                    </button>
                  </div>
                </div>

                {/* Compact Controls Reference */}
                <div className="mt-2.5 grid grid-cols-2 gap-y-1 gap-x-3 border-t border-[#232735] pt-2 text-[11px]">
                  <div className="text-[#94A3B8]">Move / Jump</div>
                  <div className="text-right font-semibold text-[#F1F5F9]">A D · W / Space</div>
                  <div className="text-[#94A3B8]">Block / Perfect Parry</div>
                  <div className="text-right font-semibold text-[#FDE68A]">S · ↓ · H (140ms)</div>
                  <div className="text-[#94A3B8] truncate">
                    {playerAwakened ? profile.awakening.m1Name : profile.skills.comboName}
                  </div>
                  <div className="text-right font-semibold text-[#F1F5F9]">J</div>
                  <div className="text-[#94A3B8]">Dash / Cancel</div>
                  <div className="text-right font-semibold text-[#F1F5F9]">K</div>
                  <div className="text-[#94A3B8] truncate">
                    {playerAwakened ? profile.awakening.skill1Name : profile.skills.skill1Name}
                  </div>
                  <div className="text-right font-semibold text-[#F1F5F9]">L</div>
                  <div className="text-[#94A3B8] truncate">
                    {playerAwakened ? profile.awakening.skill2Name : profile.skills.skill2Name}
                  </div>
                  <div className="text-right font-semibold text-[#F1F5F9]">U</div>
                  <div className="text-[#94A3B8] truncate">{profile.awakening.title}</div>
                  <div className="text-right font-semibold text-[#FBBF24]">I</div>
                </div>
              </>
            ) : (
              <div className="mt-2.5 flex flex-col gap-2 text-xs">
                {/* Accessibility: Screen Shake & Reduce Flashing */}
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1] font-medium">Shake ({Math.round(prefs.shakeScale * 100)}%)</span>
                  <input
                    type="range"
                    data-testid="pref-shake-slider"
                    min={0}
                    max={100}
                    value={Math.round(prefs.shakeScale * 100)}
                    onChange={(e) => onUpdatePrefs?.({ shakeScale: Number(e.target.value) / 100 })}
                    className="w-32 accent-[#DC2626]"
                  />
                </label>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1] font-medium">Reduce Flashing</span>
                  <button
                    type="button"
                    data-testid="pref-reduce-flash-btn"
                    aria-pressed={prefs.reduceFlashing}
                    onClick={() => onUpdatePrefs?.({ reduceFlashing: !prefs.reduceFlashing })}
                    className={`px-2.5 py-0.5 text-[10px] font-bold uppercase border cursor-pointer ${
                      prefs.reduceFlashing
                        ? 'bg-[#15803D] border-[#22C55E] text-white'
                        : 'bg-[#1B1E29] border-[#2E3445] text-[#94A3B8]'
                    }`}
                  >
                    {prefs.reduceFlashing ? 'ON' : 'OFF'}
                  </button>
                </div>

                {/* Audio Volume Sliders */}
                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1] font-medium">Music ({Math.round(prefs.musicVolume * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(prefs.musicVolume * 100)}
                    onChange={(e) => onUpdatePrefs?.({ musicVolume: Number(e.target.value) / 100 })}
                    className="w-32 accent-[#F59E0B]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1] font-medium">SFX ({Math.round(prefs.sfxVolume * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(prefs.sfxVolume * 100)}
                    onChange={(e) => onUpdatePrefs?.({ sfxVolume: Number(e.target.value) / 100 })}
                    className="w-32 accent-[#38BDF8]"
                  />
                </label>

                {/* Mobile Touch HUD Size & Opacity + Drag Editor */}
                <label className="flex items-center justify-between gap-2 border-t border-[#232735] pt-2">
                  <span className="text-[#CBD5E1] font-medium">Touch Size ({Math.round(prefs.touchScale * 100)}%)</span>
                  <input
                    type="range"
                    min={75}
                    max={130}
                    value={Math.round(prefs.touchScale * 100)}
                    onChange={(e) => onUpdatePrefs?.({ touchScale: Number(e.target.value) / 100 })}
                    className="w-32 accent-[#A855F7]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2">
                  <span className="text-[#CBD5E1] font-medium">Touch Opacity ({Math.round(prefs.touchOpacity * 100)}%)</span>
                  <input
                    type="range"
                    min={35}
                    max={100}
                    value={Math.round(prefs.touchOpacity * 100)}
                    onChange={(e) => onUpdatePrefs?.({ touchOpacity: Number(e.target.value) / 100 })}
                    className="w-32 accent-[#A855F7]"
                  />
                </label>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    data-testid="pref-edit-touch-btn"
                    onClick={() => onStartTouchEdit?.()}
                    className="bg-[#1E2436] hover:bg-[#2A324B] border border-[#38BDF8]/60 text-[#BAE6FD] font-bold text-[11px] uppercase py-1.5 cursor-pointer"
                  >
                    Drag Touch HUD
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdatePrefs?.(DEFAULT_GAME_PREFS)}
                    className="bg-[#1B1E29] hover:bg-[#242938] border border-[#2E3445] text-[#CBD5E1] font-semibold text-[11px] uppercase py-1.5 cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
