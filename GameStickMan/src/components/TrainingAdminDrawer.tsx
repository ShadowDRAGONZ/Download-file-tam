import React from 'react';
import {
  FIGHTER_LIST,
  getFighterProfile,
  getTrainingSkillOptions,
  type DummyBehavior,
  type FighterId,
  type GameSpeedOption,
  type HudSnapshot,
} from '../game/types';

export interface TrainingAdminCallbacks {
  onSetNoCooldown: (enabled: boolean) => void;
  onSetInfiniteAwakening: (enabled: boolean) => void;
  onSetP1GodMode: (enabled: boolean) => void;
  onSetDummyGodMode: (enabled: boolean) => void;
  onFillMaxResources: () => void;
  onSetDummyFighter: (id: FighterId) => void;
  onSetDummyBehavior: (behavior: DummyBehavior) => void;
  onSetForcedSkill: (skillId: string) => void;
  onTriggerForcedSkill: () => void;
  onSetAutoLoop: (enabled: boolean) => void;
  onResetCenter: () => void;
  onSetGameSpeed: (speed: GameSpeedOption) => void;
  onSetShowHitboxes: (enabled: boolean) => void;
  onClose: () => void;
}

interface TrainingAdminDrawerProps {
  hud: HudSnapshot;
  callbacks: TrainingAdminCallbacks;
}

const BEHAVIORS: Array<{ id: DummyBehavior; label: string }> = [
  { id: 'stationary', label: 'Stationary' },
  { id: 'auto-block', label: 'Auto Block' },
  { id: 'spam-m1', label: 'Spam M1' },
  { id: 'ai-fight', label: 'AI Fight' },
];

const SPEEDS: GameSpeedOption[] = [0.25, 0.5, 1, 2];

export const TrainingAdminDrawer: React.FC<TrainingAdminDrawerProps> = ({ hud, callbacks }) => {
  const dummyProfile = getFighterProfile(hud.trainingDummyFighterId);
  const skillOptions = getTrainingSkillOptions(hud.trainingDummyFighterId);

  return (
    <aside
      data-testid="training-admin-drawer"
      aria-label="Training Mode Admin Panel"
      className="pointer-events-auto fixed right-3 sm:right-5 top-[106px] sm:top-[114px] z-30 w-[308px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-336px)] min-h-[200px] overflow-y-auto border border-[#2C3346] bg-[#0A0C10]/88 text-[#E2E8F0] shadow-2xl"
    >
      {/* Header Bar */}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#23293A] bg-[#0F131C]/96 px-2.5 py-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[11px] font-extrabold tracking-wider text-[#F59E0B] uppercase whitespace-nowrap">
            ⚙ ADMIN LAB
          </span>
          <span className="font-mono text-[10px] font-semibold tracking-wider text-[#94A3B8] uppercase truncate">
            {hud.trainingGameSpeed === 1 ? '1.0x' : `${hud.trainingGameSpeed}x`}
          </span>
        </div>
        <button
          type="button"
          tabIndex={-1}
          data-testid="admin-close-btn"
          aria-label="Close Admin Panel"
          onClick={(e) => {
            e.currentTarget.blur();
            callbacks.onClose();
          }}
          className="inline-flex h-5 w-5 items-center justify-center border border-[#2D3548] bg-[#141925] text-[11px] font-bold text-[#CBD5E1] hover:border-[#64748B] hover:text-white transition-colors cursor-pointer shrink-0"
        >
          ✕
        </button>
      </div>

      <div className="space-y-1.5 p-2 text-xs">
        {/* 1. Resources & Cheats */}
        <section aria-label="Resources and Cheats" className="space-y-1.5">
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-[10px] font-bold tracking-widest text-[#94A3B8] uppercase">
              Resources & Cheats
            </h3>
            <span className="font-mono text-[10px] text-[#64748B] uppercase">Live</span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              data-testid="admin-toggle-no-cooldown"
              aria-pressed={hud.trainingNoCooldown}
              onClick={(e) => {
                e.currentTarget.blur();
                callbacks.onSetNoCooldown(!hud.trainingNoCooldown);
              }}
              className={`flex items-center justify-between gap-1 border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                hud.trainingNoCooldown
                  ? 'border-[#10B981] bg-[#063122] text-[#A7F3D0]'
                  : 'border-[#272E40] bg-[#121621] text-[#CBD5E1] hover:border-[#475569]'
              }`}
            >
              <span className="truncate">No Cooldown</span>
              <span className="font-mono text-[10px] font-extrabold shrink-0">
                {hud.trainingNoCooldown ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="admin-toggle-inf-awaken"
              aria-pressed={hud.trainingInfiniteAwakening}
              onClick={(e) => {
                e.currentTarget.blur();
                callbacks.onSetInfiniteAwakening(!hud.trainingInfiniteAwakening);
              }}
              className={`flex items-center justify-between gap-1 border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                hud.trainingInfiniteAwakening
                  ? 'border-[#F59E0B] bg-[#312106] text-[#FDE68A]'
                  : 'border-[#272E40] bg-[#121621] text-[#CBD5E1] hover:border-[#475569]'
              }`}
            >
              <span className="truncate">Inf Awaken</span>
              <span className="font-mono text-[10px] font-extrabold shrink-0">
                {hud.trainingInfiniteAwakening ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="admin-toggle-p1-god"
              aria-pressed={hud.trainingP1GodMode}
              onClick={(e) => {
                e.currentTarget.blur();
                callbacks.onSetP1GodMode(!hud.trainingP1GodMode);
              }}
              className={`flex items-center justify-between gap-1 border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                hud.trainingP1GodMode
                  ? 'border-[#38BDF8] bg-[#0A2538] text-[#BAE6FD]'
                  : 'border-[#272E40] bg-[#121621] text-[#CBD5E1] hover:border-[#475569]'
              }`}
            >
              <span className="truncate">P1 God Mode</span>
              <span className="font-mono text-[10px] font-extrabold shrink-0">
                {hud.trainingP1GodMode ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="admin-toggle-dummy-god"
              aria-pressed={hud.trainingDummyGodMode}
              onClick={(e) => {
                e.currentTarget.blur();
                callbacks.onSetDummyGodMode(!hud.trainingDummyGodMode);
              }}
              className={`flex items-center justify-between gap-1 border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                hud.trainingDummyGodMode
                  ? 'border-[#38BDF8] bg-[#0A2538] text-[#BAE6FD]'
                  : 'border-[#272E40] bg-[#121621] text-[#CBD5E1] hover:border-[#475569]'
              }`}
            >
              <span className="truncate">Dummy God</span>
              <span className="font-mono text-[10px] font-extrabold shrink-0">
                {hud.trainingDummyGodMode ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>

          <button
            type="button"
            tabIndex={-1}
            data-testid="admin-max-resource-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              callbacks.onFillMaxResources();
            }}
            className="w-full border border-[#10B981]/80 bg-[#082B1E] hover:bg-[#0D3D2B] px-2.5 py-1.5 font-mono text-[11px] font-bold tracking-wider text-[#6EE7B7] uppercase transition-colors whitespace-nowrap cursor-pointer"
          >
            Max Resource (Ult + 4■ / Fresh Hair)
          </button>
        </section>

        {/* 2. Dummy Control & Skill Trigger */}
        <section aria-label="Dummy Control and Skill Trigger" className="space-y-1.5 border-t border-[#202636] pt-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-mono text-[10px] font-bold tracking-widest text-[#94A3B8] uppercase">
              Dummy Control & Trigger
            </h3>
            <span
              className="font-mono text-[10px] font-bold uppercase truncate"
              style={{ color: dummyProfile.theme.bright }}
            >
              {dummyProfile.shortName}
            </span>
          </div>

          {/* Dummy Fighter Selector */}
          <label className="block space-y-1">
            <span className="block text-[10px] font-semibold tracking-wider text-[#94A3B8] uppercase">
              Dummy Fighter
            </span>
            <select
              tabIndex={-1}
              data-testid="admin-dummy-fighter-select"
              aria-label="Dummy Fighter"
              value={hud.trainingDummyFighterId}
              onChange={(e) => {
                callbacks.onSetDummyFighter(e.target.value as FighterId);
                e.currentTarget.blur();
              }}
              className="w-full border border-[#2C3448] bg-[#111520] px-2 py-1.5 text-xs font-semibold text-[#F8FAFC] focus:border-[#F59E0B] focus:outline-none cursor-pointer"
            >
              {FIGHTER_LIST.map((f) => (
                <option key={f.id} value={f.id} className="bg-[#0E111A] text-[#F8FAFC]">
                  {f.name} ({f.shortName})
                </option>
              ))}
            </select>
          </label>

          {/* Dummy Behavior Selector */}
          <div className="space-y-1">
            <span className="block text-[10px] font-semibold tracking-wider text-[#94A3B8] uppercase">
              Dummy Behavior
            </span>
            <div className="grid grid-cols-2 gap-1">
              {BEHAVIORS.map((b) => {
                const active = hud.trainingDummyBehavior === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    tabIndex={-1}
                    data-testid={`admin-behavior-${b.id}`}
                    aria-pressed={active}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      callbacks.onSetDummyBehavior(b.id);
                    }}
                    className={`border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'border-[#F59E0B] bg-[#302008] text-[#FDE68A]'
                        : 'border-[#272E40] bg-[#121621] text-[#CBD5E1] hover:border-[#475569]'
                    }`}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Force Dummy Skill Dropdown + Trigger + Auto Loop */}
          <div className="space-y-1.5 border border-[#242B3D] bg-[#0D1018] p-2">
            <label className="block space-y-1">
              <span className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#94A3B8] uppercase">
                <span>Force Dummy Skill</span>
                <span className="font-mono text-[9px] text-[#64748B]">
                  {skillOptions.length} moves
                </span>
              </span>
              <select
                tabIndex={-1}
                data-testid="admin-forced-skill-select"
                aria-label="Force Dummy Skill"
                value={hud.trainingForcedSkillId}
                onChange={(e) => {
                  callbacks.onSetForcedSkill(e.target.value);
                  e.currentTarget.blur();
                }}
                className="w-full border border-[#2C3448] bg-[#121723] px-2 py-1.5 text-[11px] font-semibold text-[#F8FAFC] focus:border-[#F59E0B] focus:outline-none cursor-pointer"
              >
                {skillOptions.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#0E111A] text-[#F8FAFC]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                data-testid="admin-trigger-skill-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  callbacks.onTriggerForcedSkill();
                }}
                className="border border-[#F59E0B] bg-[#B45309] hover:bg-[#D97706] px-2 py-1.5 font-mono text-[11px] font-extrabold tracking-wider text-white uppercase transition-colors whitespace-nowrap cursor-pointer"
              >
                ⚡ TRIGGER
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="admin-toggle-auto-loop"
                aria-pressed={hud.trainingAutoLoop}
                onClick={(e) => {
                  e.currentTarget.blur();
                  callbacks.onSetAutoLoop(!hud.trainingAutoLoop);
                }}
                className={`border px-2 py-1.5 font-mono text-[11px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap cursor-pointer ${
                  hud.trainingAutoLoop
                    ? 'border-[#10B981] bg-[#063122] text-[#6EE7B7]'
                    : 'border-[#272E40] bg-[#121621] text-[#CBD5E1] hover:border-[#475569]'
                }`}
              >
                {hud.trainingAutoLoop
                  ? `Loop ${hud.trainingAutoLoopCountdown.toFixed(1)}s`
                  : 'Auto Loop OFF'}
              </button>
            </div>
          </div>

          <button
            type="button"
            tabIndex={-1}
            data-testid="admin-reset-center-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              callbacks.onResetCenter();
            }}
            className="w-full border border-[#334155] bg-[#141925] hover:bg-[#1E2638] px-2.5 py-1.5 text-[11px] font-semibold tracking-wider text-[#E2E8F0] uppercase transition-colors whitespace-nowrap cursor-pointer"
          >
            Reset Center
          </button>
        </section>

        {/* 3. Developer Tools */}
        <section aria-label="Developer Tools" className="space-y-1.5 border-t border-[#202636] pt-2">
          <h3 className="font-mono text-[10px] font-bold tracking-widest text-[#94A3B8] uppercase">
            Developer Tools
          </h3>

          <div className="space-y-1">
            <span className="block text-[10px] font-semibold tracking-wider text-[#94A3B8] uppercase">
              Game Speed
            </span>
            <div className="grid grid-cols-4 gap-1">
              {SPEEDS.map((spd) => {
                const active = hud.trainingGameSpeed === spd;
                const label = spd === 1 ? '1.0x' : spd === 2 ? '2.0x' : `${spd}x`;
                return (
                  <button
                    key={spd}
                    type="button"
                    tabIndex={-1}
                    data-testid={`admin-speed-${spd}`}
                    aria-pressed={active}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      callbacks.onSetGameSpeed(spd);
                    }}
                    className={`border py-1.5 font-mono text-[11px] font-bold tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'border-[#38BDF8] bg-[#0B2A40] text-[#E0F2FE]'
                        : 'border-[#272E40] bg-[#121621] text-[#CBD5E1] hover:border-[#475569]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            tabIndex={-1}
            data-testid="admin-toggle-hitboxes"
            aria-pressed={hud.trainingShowHitboxes}
            onClick={(e) => {
              e.currentTarget.blur();
              callbacks.onSetShowHitboxes(!hud.trainingShowHitboxes);
            }}
            className={`flex w-full items-center justify-between gap-2 border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              hud.trainingShowHitboxes
                ? 'border-[#22C55E] bg-[#072C16] text-[#BBF7D0]'
                : 'border-[#272E40] bg-[#121621] text-[#CBD5E1] hover:border-[#475569]'
            }`}
          >
            <span>Show Hitboxes (Hurtbox / Active)</span>
            <span className="font-mono text-[10px] font-extrabold shrink-0">
              {hud.trainingShowHitboxes ? 'ON' : 'OFF'}
            </span>
          </button>
        </section>
      </div>
    </aside>
  );
};
