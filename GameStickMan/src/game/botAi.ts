import {
  ARENA,
  COMBAT_TUNING,
  type BotDifficulty,
  type FighterState,
  type InputState,
  type ProjectileVfx,
} from './types';

function emptyInput(): InputState {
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

function isAttackingAction(action: FighterState['action']): boolean {
  return (
    action === 'attack1' ||
    action === 'attack2' ||
    action === 'attack3' ||
    action === 'attack4' ||
    action === 'skill1' ||
    action === 'skill2'
  );
}

function isHeavyOrGuardBreakThreat(opponent: FighterState): boolean {
  if (opponent.action === 'skill1') {
    if (opponent.fighterId === 'strength') return true; // Skull-Crusher Knee / Savage Ragdoll
    if (opponent.fighterId === 'american' && opponent.awakeningTimer <= 0) return true; // Liberty Suplex
    if (
      opponent.fighterId === 'admin' &&
      (opponent.adminActiveSkill === 'system_lockout' ||
        (opponent.awakeningTimer > 0 && opponent.adminBlocks >= 4) ||
        opponent.adminActiveSkill === 'zero_day_blitz')
    ) {
      return true;
    }
    if (opponent.fighterId === 'horse' && opponent.awakeningTimer > 0) return true; // Cowboy Rodeo / Turbo Rodeo unblockable!
  }
  if (opponent.action === 'skill2') {
    if (opponent.fighterId === 'strength') return true; // Unstoppable Bulldozer / Apex Devastation (pierces block!)
    if (opponent.fighterId === 'american' && opponent.awakeningTimer > 0) return true; // Nuclear Freedom
    if (
      opponent.fighterId === 'admin' &&
      (opponent.adminActiveSkill === 'task_terminate' ||
        opponent.adminActiveSkill === 'kernel_panic')
    ) {
      return true;
    }
    if (opponent.fighterId === 'tdl' && opponent.awakeningTimer > 0) return true; // Vira-Core Cataclysm
    if (
      opponent.fighterId === 'realman' &&
      (opponent.realManPhase === 'selfie_dash' ||
        opponent.realManPhase === 'lambo_ram' ||
        opponent.realManPhase === 'stampede_drive' ||
        opponent.realManPhase === 'aura_walk_stride')
    ) {
      return true;
    }
    if (
      opponent.fighterId === 'horse' &&
      (opponent.horsePhase === 'super_bomb_blast' ||
        opponent.horsePhase === 'laxative_clench' ||
        opponent.horsePhase === 'laxative_erupt' ||
        opponent.horsePhase === 'nuke_clench' ||
        opponent.horsePhase === 'nuke_blast' ||
        opponent.horsePhase === 'devolve_neigh' ||
        opponent.horsePhase === 'kamikaze_backflip')
    ) {
      return true;
    }
  }
  return false;
}

export class SmartBotBrain {
  private decisionTimer = 0.1;
  private blockHoldTimer = 0;
  private punishWindowTimer = 0;
  private retreatTimer = 0;
  private desiredMoveX = 0;

  // Humanized Threat Reaction Queue (160ms–260ms realistic human reaction window, zero 0ms input reading)
  private lastSeenAttackSeq = -1;
  private pendingThreatTimer = 0;
  private pendingThreatAction: 'none' | 'block' | 'evade' = 'none';
  private pendingThreatIsHeavy = false;
  private projectileReactTimer = 0;
  private projectileReactAction: 'none' | 'block' | 'evade' = 'none';
  private trackingProjectile = false;

  public reset(): void {
    this.decisionTimer = 0.14;
    this.blockHoldTimer = 0;
    this.punishWindowTimer = 0;
    this.retreatTimer = 0;
    this.desiredMoveX = 0;
    this.lastSeenAttackSeq = -1;
    this.pendingThreatTimer = 0;
    this.pendingThreatAction = 'none';
    this.pendingThreatIsHeavy = false;
    this.projectileReactTimer = 0;
    this.projectileReactAction = 'none';
    this.trackingProjectile = false;
  }

  /** Immediately cancels any queued Bot decisions/blocks on the exact frame unblocked damage lands. */
  public cancelOnHit(opponentAttackSeqId: number): void {
    this.decisionTimer = 0.09;
    this.blockHoldTimer = 0;
    this.punishWindowTimer = 0;
    this.retreatTimer = 0;
    this.desiredMoveX = 0;
    this.pendingThreatTimer = 0;
    this.pendingThreatAction = 'none';
    this.trackingProjectile = false;
    this.projectileReactTimer = 0;
    this.projectileReactAction = 'none';
    if (opponentAttackSeqId > this.lastSeenAttackSeq) {
      this.lastSeenAttackSeq = opponentAttackSeqId;
    }
  }

  /**
   * Called when the Bot successfully blocks a strike:
   * Immediately drops guard on heavy finishers or skills and arms an instant punish window.
   */
  public onBlockSuccess(blockedHeavyOrFinisher: boolean, opponentAttackSeqId: number): void {
    if (opponentAttackSeqId > this.lastSeenAttackSeq) {
      this.lastSeenAttackSeq = opponentAttackSeqId;
    }
    this.pendingThreatTimer = 0;
    this.pendingThreatAction = 'none';
    if (blockedHeavyOrFinisher) {
      this.blockHoldTimer = 0;
      this.punishWindowTimer = 0.45;
      this.decisionTimer = 0;
    } else {
      // Shorten remaining block hold slightly so Bot doesn't hold guard awkwardly after a single poke
      this.blockHoldTimer = Math.min(this.blockHoldTimer, 0.14);
    }
  }

  private buildEvadeInput(
    bot: FighterState,
    dirToOpp: 1 | -1,
    rand: () => number
  ): InputState {
    const input = emptyInput();
    const nearLeftWall = bot.x < ARENA.LEFT_WALL + 165;
    const nearRightWall = bot.x > ARENA.RIGHT_WALL - 165;
    const escapeDir: 1 | -1 =
      (dirToOpp === 1 && nearLeftWall) || (dirToOpp === -1 && nearRightWall)
        ? dirToOpp
        : (-dirToOpp as 1 | -1);

    if (bot.dashCooldown <= 0) {
      input.moveX = escapeDir;
      input.dashJustPressed = true;
      this.desiredMoveX = escapeDir;
      this.decisionTimer = 0.12;
      return input;
    }
    if (bot.grounded || bot.jumpsLeft > 0) {
      input.moveX = rand() < 0.35 ? dirToOpp : escapeDir;
      input.jumpJustPressed = true;
      input.jumpHeld = true;
      this.desiredMoveX = input.moveX;
      this.decisionTimer = 0.14;
      return input;
    }
    input.moveX = escapeDir;
    this.desiredMoveX = escapeDir;
    return input;
  }

  public decide(
    bot: FighterState,
    opponent: FighterState,
    difficulty: BotDifficulty,
    projectiles: ProjectileVfx[],
    dt: number,
    rand: () => number
  ): InputState {
    const input = emptyInput();
    const isAggro = difficulty === 'aggressive';

    // 0. IRONCLAD Hitstun / Guard Break / Hurt / Awakening Cutscene Lockout:
    // Completely overrides AI decision loop until hitstunTimer <= 0 (zero mid-hit countering!)
    if (
      bot.hitstunTimer > 0 ||
      bot.gaggingStunTimer > 0 ||
      bot.rodeoMountedBy !== null ||
      bot.kamikazeChargeActive ||
      bot.guardBrokenTimer > 0 ||
      bot.staggerTimer > 0 ||
      bot.suspendedTimer > 0 ||
      bot.action === 'hurt' ||
      bot.action === 'awaken'
    ) {
      this.cancelOnHit(opponent.attackSeqId);
      return input;
    }

    this.decisionTimer = Math.max(0, this.decisionTimer - dt);
    this.blockHoldTimer = Math.max(0, this.blockHoldTimer - dt);
    this.punishWindowTimer = Math.max(0, this.punishWindowTimer - dt);
    this.retreatTimer = Math.max(0, this.retreatTimer - dt);

    const dx = opponent.x - bot.x;
    const dist = Math.abs(dx);
    const dirToOpp: 1 | -1 = dx >= 0 ? 1 : -1;
    const oppAirborne = !opponent.grounded && opponent.y < ARENA.FLOOR_Y - 38;
    const botNearLeft = bot.x < ARENA.LEFT_WALL + 220;
    const botNearRight = bot.x > ARENA.RIGHT_WALL - 220;
    const botCornered = (dirToOpp === 1 && botNearLeft) || (dirToOpp === -1 && botNearRight);
    const oppCornered =
      opponent.x < ARENA.LEFT_WALL + 290 || opponent.x > ARENA.RIGHT_WALL - 290;

    // 1. Optimal weapon range per fighter archetype
    const idealRange =
      bot.fighterId === 'azure'
        ? 92
        : bot.fighterId === 'void'
          ? 132
          : bot.fighterId === 'tdl'
            ? 106
            : bot.fighterId === 'admin'
              ? 110
              : bot.fighterId === 'american'
                ? bot.awakeningTimer > 0
                  ? 235
                  : 118
                : bot.fighterId === 'strength'
                  ? 104
                  : bot.fighterId === 'horse'
                    ? bot.awakeningTimer > 0
                      ? 114
                      : 118
                    : 122;
    const strikeReach =
      bot.fighterId === 'azure'
        ? 122
        : bot.fighterId === 'void'
          ? 142
          : bot.fighterId === 'tdl'
            ? bot.awakeningTimer > 0
              ? 156
              : 128
            : bot.fighterId === 'admin'
              ? bot.awakeningTimer > 0
                ? 152
                : 130
              : bot.fighterId === 'american'
                ? bot.awakeningTimer > 0
                  ? 295
                  : 142
                : bot.fighterId === 'strength'
                  ? 136
                  : bot.fighterId === 'horse'
                    ? 138
                    : 138;

    // 2. Human-Like Threat Perception (160ms–260ms reaction window, <=260px block gate, zero fake/idle blocking)
    const maxBlockChance = isAggro
      ? COMBAT_TUNING.BOT_BLOCK_CHANCE_AGGRO
      : COMBAT_TUNING.BOT_BLOCK_CHANCE_NORMAL;
    const lowGuardStamina =
      bot.guardStamina < bot.maxGuardStamina * COMBAT_TUNING.BOT_LOW_GUARD_RATIO;
    const canGuardNow =
      bot.grounded &&
      bot.guardCooldown <= 0 &&
      bot.guardBrokenTimer <= 0 &&
      !lowGuardStamina &&
      bot.guardStamina >= COMBAT_TUNING.GUARD_COST_LIGHT &&
      bot.action !== 'ultimate' &&
      bot.action !== 'dash' &&
      bot.recoveryTimer <= 0;

    const oppFacingBot = Math.sign(bot.x - opponent.x) === opponent.facing || dist < 44;
    const oppHeavyGuardBreak = isHeavyOrGuardBreakThreat(opponent);
    const oppWhiffRecovering =
      opponent.staggerTimer > 0 ||
      opponent.guardBrokenTimer > 0 ||
      opponent.finisherRecoveryActive ||
      (opponent.recoveryTimer > 0.12 && dist <= COMBAT_TUNING.BOT_THREAT_RANGE);

    // Incoming projectile check strictly within <= 260px threat range
    let hasIncomingProj = false;
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (!p.active || p.owner === bot.slot) continue;
      const toBot = bot.x - p.x;
      if (Math.sign(toBot) === p.facing && Math.abs(toBot) <= COMBAT_TUNING.BOT_THREAT_RANGE) {
        hasIncomingProj = true;
        break;
      }
    }

    // Active melee/skill threat within <= 260px (extend to 330px ONLY for rush-grab/guard-break evasion)
    const oppInBlockRange =
      isAttackingAction(opponent.action) &&
      opponent.actionDuration > 0 &&
      oppFacingBot &&
      dist <= COMBAT_TUNING.BOT_THREAT_RANGE;
    const oppInEvadeRange =
      oppHeavyGuardBreak &&
      opponent.actionDuration > 0 &&
      oppFacingBot &&
      dist <= 330;
    const oppThreatening = oppInBlockRange || oppInEvadeRange;

    // NEVER hold idle/fake block when no threat is within 260px, when opponent is whiff-recovering,
    // when guard stamina < 25%, or against unblockables/guard-breaks!
    if (
      !oppInBlockRange &&
      !hasIncomingProj
    ) {
      this.blockHoldTimer = 0;
    }
    if (oppWhiffRecovering || lowGuardStamina || oppHeavyGuardBreak) {
      this.blockHoldTimer = 0;
      if (oppWhiffRecovering && dist <= COMBAT_TUNING.BOT_THREAT_RANGE) {
        this.punishWindowTimer = Math.max(this.punishWindowTimer, 0.32);
      }
    }

    // Continue holding existing active guard commitment ONLY while a real threat exists within 260px
    if (
      this.blockHoldTimer > 0 &&
      (oppInBlockRange || hasIncomingProj) &&
      !oppHeavyGuardBreak &&
      !lowGuardStamina &&
      bot.grounded &&
      bot.guardStamina >= COMBAT_TUNING.BOT_LOW_GUARD_RATIO * bot.maxGuardStamina &&
      bot.guardBrokenTimer <= 0
    ) {
      input.blockHeld = true;
      return input;
    }

    // Observe newly started opponent attacks with realistic human reaction window (160ms–260ms)
    if (oppThreatening) {
      if (opponent.attackSeqId !== this.lastSeenAttackSeq) {
        this.lastSeenAttackSeq = opponent.attackSeqId;
        const minReact = COMBAT_TUNING.BOT_REACTION_MIN; // 0.16s (160ms)
        const maxReact = COMBAT_TUNING.BOT_REACTION_MAX; // 0.26s (260ms)
        const span = maxReact - minReact;
        // Aggressive reacts near 160ms–220ms; Normal near 190ms–260ms (both strictly inside 160ms–260ms)
        const rMin = isAggro ? minReact : minReact + span * 0.3;
        const rSpan = isAggro ? span * 0.6 : span * 0.7;
        this.pendingThreatTimer = rMin + rand() * rSpan;
        this.pendingThreatIsHeavy =
          opponent.action === 'skill1' ||
          opponent.action === 'skill2' ||
          opponent.action === 'attack3' ||
          opponent.action === 'attack4';

        // Prioritize dash/jump evasion when guard stamina < 25% OR opponent winds up grab / heavy guard-break!
        if (oppHeavyGuardBreak || lowGuardStamina) {
          const evadeChance = isAggro ? 0.86 : 0.64;
          this.pendingThreatAction = rand() < evadeChance ? 'evade' : 'none';
        } else if (oppInBlockRange && rand() < maxBlockChance) {
          this.pendingThreatAction = 'block';
        } else if (this.pendingThreatIsHeavy && rand() < (isAggro ? 0.34 : 0.18)) {
          this.pendingThreatAction = 'evade';
        } else {
          this.pendingThreatAction = 'none';
        }
      } else if (this.pendingThreatTimer > 0) {
        this.pendingThreatTimer = Math.max(0, this.pendingThreatTimer - dt);
        if (this.pendingThreatTimer <= 0 && this.pendingThreatAction !== 'none') {
          const chosen = this.pendingThreatAction;
          this.pendingThreatAction = 'none';
          if (chosen === 'evade' && bot.recoveryTimer <= 0 && bot.action !== 'ultimate') {
            return this.buildEvadeInput(bot, dirToOpp, rand);
          }
          if (chosen === 'block' && canGuardNow && oppInBlockRange && !oppHeavyGuardBreak) {
            input.blockJustPressed = true;
            input.blockHeld = true;
            this.blockHoldTimer = this.pendingThreatIsHeavy ? 0.24 : 0.18;
            return input;
          }
        }
      }
    } else {
      this.pendingThreatTimer = 0;
      this.pendingThreatAction = 'none';
    }

    // Observe incoming projectiles within 260px with realistic 160ms–260ms reaction window
    if (hasIncomingProj) {
      if (!this.trackingProjectile) {
        this.trackingProjectile = true;
        this.projectileReactTimer =
          COMBAT_TUNING.BOT_REACTION_MIN +
          rand() * (COMBAT_TUNING.BOT_REACTION_MAX - COMBAT_TUNING.BOT_REACTION_MIN);
        if (lowGuardStamina) {
          this.projectileReactAction = rand() < (isAggro ? 0.8 : 0.55) ? 'evade' : 'none';
        } else {
          this.projectileReactAction = rand() < maxBlockChance ? 'block' : 'none';
        }
      } else if (this.projectileReactTimer > 0) {
        this.projectileReactTimer = Math.max(0, this.projectileReactTimer - dt);
        if (this.projectileReactTimer <= 0 && this.projectileReactAction !== 'none') {
          const chosen = this.projectileReactAction;
          this.projectileReactAction = 'none';
          if (chosen === 'evade' && bot.recoveryTimer <= 0 && bot.action !== 'ultimate') {
            return this.buildEvadeInput(bot, dirToOpp, rand);
          }
          if (chosen === 'block' && canGuardNow) {
            input.blockJustPressed = true;
            input.blockHeld = true;
            this.blockHoldTimer = 0.2;
            return input;
          }
        }
      }
    } else {
      this.trackingProjectile = false;
      this.projectileReactTimer = 0;
      this.projectileReactAction = 'none';
    }

    // 3. Dash-Cancel combo finisher recovery to keep pressure or evade punish
    if (bot.finisherRecoveryActive && bot.recoveryTimer > 0.08 && bot.dashCooldown <= 0) {
      const cancelChance = isAggro ? 0.72 : 0.28;
      if (this.decisionTimer <= 0 && rand() < cancelChance) {
        this.decisionTimer = isAggro ? 0.1 : 0.22;
        input.moveX = isAggro && dist > 110 ? dirToOpp : -dirToOpp;
        input.dashJustPressed = true;
        return input;
      }
    }

    // 4. Respect own recovery frames honestly (never cheat recovery locks)
    if (bot.recoveryTimer > 0 || bot.action === 'ultimate') {
      return input;
    }

    // 4b. SYSTEM_LOCKOUT Debuff: When sealed for 10s, Bot can ONLY move, jump, dash, and block (ZERO M1/Skills/Ult!)
    if (bot.skillLockoutTimer > 0) {
      if (this.decisionTimer <= 0) {
        this.decisionTimer = 0.14 + rand() * 0.14;
        if (dist < 185) {
          if (bot.dashCooldown <= 0 && rand() < (isAggro ? 0.65 : 0.42)) {
            input.moveX = botCornered ? dirToOpp : -dirToOpp;
            input.dashJustPressed = true;
            return input;
          }
          if (bot.grounded && rand() < 0.32) {
            input.jumpJustPressed = true;
            input.jumpHeld = true;
          }
          this.desiredMoveX = botCornered ? dirToOpp : -dirToOpp;
        } else {
          this.desiredMoveX = dist > 360 ? dirToOpp : -dirToOpp * 0.5;
        }
      }
      input.moveX = this.desiredMoveX;
      return input;
    }

    // 4b2. HORSE DEVOLUTION Debuff: While transformed into a quadruped horse (20s/10s),
    // Skills & Ultimate are locked; Bot closes distance and charges with cooldown-gated Ram M1!
    if (bot.horseDevolutionTimer > 0) {
      input.moveX = dirToOpp;
      if (dist <= 132 && bot.horseRamCooldown <= 0 && this.decisionTimer <= 0) {
        input.attackJustPressed = true;
        this.decisionTimer = isAggro ? 0.14 : 0.24;
        return input;
      }
      if (dist > 260 && bot.dashCooldown <= 0 && this.decisionTimer <= 0) {
        input.dashJustPressed = true;
        this.decisionTimer = 0.18;
        return input;
      }
      this.desiredMoveX = dirToOpp;
      return input;
    }

    // 4b3. Horse Active Mid-Skill Chain Windows (1+2 Laxative Eruption / 2+1 Nuclear Fart / Ult 1+2 Kamikaze Missile)
    if (bot.fighterId === 'horse' && bot.horseChainTimer > 0 && this.decisionTimer <= 0) {
      if (bot.awakeningTimer <= 0) {
        if (bot.horseChainWindow === 'base_s1' && bot.skill2Cooldown <= 0 && rand() < (isAggro ? 0.78 : 0.48)) {
          input.moveX = dirToOpp;
          input.skill2JustPressed = true;
          this.decisionTimer = 0.35;
          return input;
        }
        if (bot.horseChainWindow === 'base_s2' && bot.skill1Cooldown <= 0 && rand() < (isAggro ? 0.8 : 0.5)) {
          input.moveX = dirToOpp;
          input.skill1JustPressed = true;
          this.decisionTimer = 0.35;
          return input;
        }
      } else if (
        bot.horseChainWindow === 'awk_s1' &&
        bot.horseTimer > 1.8 &&
        rand() < (isAggro ? 0.55 : 0.35)
      ) {
        input.moveX = dirToOpp;
        input.skill2JustPressed = true;
        this.decisionTimer = 0.4;
        return input;
      }
    }

    // 4c. IMMEDIATE POST-BLOCK / WHIFF PUNISH COUNTER:
    // Right after blocking a heavy finisher/skill or seeing a whiffed recovery, punish cleanly!
    if ((this.punishWindowTimer > 0 || oppWhiffRecovering) && dist <= COMBAT_TUNING.BOT_THREAT_RANGE) {
      this.punishWindowTimer = 0;
      input.moveX = dirToOpp;

      // The Admin specialized punish: cash in 4 Full Blocks on recovering opponent!
      if (bot.fighterId === 'admin' && bot.adminBlocks >= 4) {
        if (bot.awakeningTimer > 0 && opponent.skillLockoutTimer <= 0 && bot.skill1Cooldown <= 0 && dist <= 260) {
          input.skill1JustPressed = true;
          this.decisionTimer = 0.2;
          return input;
        }
        if (bot.awakeningTimer <= 0) {
          if (bot.skill2Cooldown <= 0 && dist <= 260) {
            input.skill2JustPressed = true; // > task_terminate
            this.decisionTimer = 0.2;
            return input;
          }
          if (bot.skill1Cooldown <= 0 && dist <= 260) {
            input.skill1JustPressed = true; // > zero_day_blitz
            this.decisionTimer = 0.2;
            return input;
          }
        }
      }

      if (dist <= strikeReach + 12) {
        // Fast M1 combo or fast skill counter
        if (
          bot.fighterId !== 'admin' &&
          bot.skill2Cooldown <= 0 &&
          rand() < (isAggro ? 0.45 : 0.25)
        ) {
          input.skill2JustPressed = true;
        } else {
          input.attackJustPressed = true;
        }
        this.decisionTimer = isAggro ? 0.08 : 0.14;
        return input;
      }
      if (bot.dashCooldown <= 0 && dist > strikeReach + 12) {
        input.dashJustPressed = true;
        this.decisionTimer = 0.1;
        return input;
      }
    }

    // 5. Trigger Full Awakening Cutscene & 10s Awakened Mode at 100% Energy!
    if (bot.energy >= bot.maxEnergy && bot.awakeningTimer <= 0) {
      const ultChance = isAggro ? 0.9 : 0.65;
      if (dist < 680 && this.decisionTimer <= 0 && rand() < ultChance) {
        input.moveX = dirToOpp;
        input.ultimateJustPressed = true;
        this.decisionTimer = 0.28;
        return input;
      }
    }

    // 6. Aerial Juggle Follow-Up when opponent is launched!
    if (oppAirborne && dist < 170) {
      const juggleChance = isAggro ? 0.86 : 0.45;
      if (bot.grounded && this.decisionTimer <= 0 && rand() < juggleChance) {
        input.moveX = dirToOpp;
        input.jumpJustPressed = true;
        input.jumpHeld = true;
        this.decisionTimer = isAggro ? 0.08 : 0.16;
        return input;
      }
      if (!bot.grounded && Math.abs(bot.y - opponent.y) < 95 && dist < strikeReach + 18) {
        input.moveX = dirToOpp;
        if (bot.fighterId === 'azure' && bot.skill2Cooldown <= 0 && rand() < 0.45) {
          input.skill2JustPressed = true;
        } else {
          input.attackJustPressed = true;
        }
        return input;
      }
    }

    // 7. Chain active M1 combo smoothly once inside the late link window (respecting pacing!)
    const inComboAction =
      bot.action === 'attack1' || bot.action === 'attack2' || bot.action === 'attack3';
    if (inComboAction && bot.actionDuration > 0) {
      const prog = bot.actionTime / bot.actionDuration;
      if (prog >= 0.72 && dist < strikeReach + 24) {
        const chainChance = bot.fighterId === 'admin' ? (isAggro ? 0.95 : 0.78) : isAggro ? 0.92 : 0.68;
        if (this.decisionTimer <= 0 && rand() < chainChance) {
          input.moveX = dirToOpp;
          input.attackJustPressed = true;
          this.decisionTimer = isAggro ? 0.09 : 0.16;
          return input;
        }
      }
    }

    // 8. Decision cadence tick for neutral spacing, whiff punishing & signature skills
    if (this.decisionTimer <= 0) {
      this.decisionTimer = isAggro ? 0.07 + rand() * 0.06 : 0.15 + rand() * 0.12;

      const isAwakened = bot.awakeningTimer > 0;
      const skillRoll = rand();

      // Specialized 4-Block Terminal AI for The Admin (Base & Awakened SUDO ROOT)
      if (bot.fighterId === 'admin') {
        const blocks = bot.adminBlocks;
        const oppLowHp = opponent.hp <= opponent.maxHp * 0.45;
        const botLowHp = bot.hp <= bot.maxHp * 0.4;

        if (isAwakened) {
          // AWAKENED (SUDO ROOT):
          // (A) Instant free recall if [SAVE_STATE] hologram is already active and pressured/low HP
          if (
            bot.adminSaveStateActive &&
            bot.skill2Cooldown <= 0 &&
            (botCornered || botLowHp || dist < 165)
          ) {
            input.skill2JustPressed = true;
            this.decisionTimer = 0.2;
            return input;
          }

          // (B) Defensive > ctrl_z_rewind (2 Blocks) whenever cornered OR pressured below 40% HP!
          if (
            !bot.adminSaveStateActive &&
            blocks >= 2 &&
            blocks < 4 &&
            bot.skill2Cooldown <= 0 &&
            (botCornered || (botLowHp && dist <= 260))
          ) {
            input.moveX = dirToOpp;
            input.skill2JustPressed = true;
            this.decisionTimer = 0.22;
            return input;
          }

          // (C) Aggressively cash in 4 Full Blocks for > SYSTEM_LOCKOUT (sealing all 4 player buttons for 10s!)
          if (blocks >= 4) {
            if (opponent.skillLockoutTimer <= 0 && bot.skill1Cooldown <= 0) {
              if (dist <= 270) {
                input.moveX = dirToOpp;
                input.skill1JustPressed = true; // > SYSTEM_LOCKOUT
                this.decisionTimer = 0.24;
                return input;
              }
              // Close the gap aggressively to land SYSTEM_LOCKOUT!
              if (bot.dashCooldown <= 0 && dist <= 520) {
                input.moveX = dirToOpp;
                input.dashJustPressed = true;
                this.decisionTimer = 0.12;
                return input;
              }
              this.desiredMoveX = dirToOpp;
              input.moveX = dirToOpp;
              return input;
            }
            // If opponent is already locked out (or S1 on CD), unleash > kernel_panic
            if (bot.skill2Cooldown <= 0 && dist <= 500) {
              input.moveX = dirToOpp;
              input.skill2JustPressed = true;
              this.decisionTimer = 0.24;
              return input;
            }
          }

          // (D) Below 4 Blocks in Awakened Mode: prioritize fast M1 strings to reach 4 Blocks for SYSTEM_LOCKOUT!
          if (dist <= strikeReach + 10) {
            input.moveX = dirToOpp;
            input.attackJustPressed = true;
            this.decisionTimer = isAggro ? 0.08 : 0.14;
            return input;
          }
          // Only spend 0-block > thread_slash at mid-range when closing in
          if (blocks < 2 && bot.skill1Cooldown <= 0 && dist >= 190 && dist <= 460 && skillRoll < 0.42) {
            input.moveX = dirToOpp;
            input.skill1JustPressed = true;
            return input;
          }
        } else {
          // BASE FORM (THE ADMIN):
          // (A) 4 Full Blocks: hold for recovering/staggered OR low-HP opponent, then unleash > zero_day_blitz or > task_terminate!
          if (blocks >= 4) {
            if (oppWhiffRecovering || oppLowHp) {
              if (bot.skill2Cooldown <= 0 && dist <= 310) {
                input.moveX = dirToOpp;
                input.skill2JustPressed = true; // > task_terminate
                this.decisionTimer = 0.24;
                return input;
              }
              if (bot.skill1Cooldown <= 0 && dist <= 420) {
                input.moveX = dirToOpp;
                input.skill1JustPressed = true; // > zero_day_blitz
                this.decisionTimer = 0.24;
                return input;
              }
            }
            // Otherwise stay patient at 4 blocks, pressuring with safe M1s until an opening appears!
          } else if (blocks >= 2) {
            // (B) 2-3 Blocks: spend deliberately ONLY for > cursor_slingshot when zoned OR > popup_crush near corner!
            if (bot.skill1Cooldown <= 0 && dist >= 220 && dist <= 420) {
              input.moveX = dirToOpp;
              input.skill1JustPressed = true; // > cursor_slingshot gap-closer
              this.decisionTimer = 0.22;
              return input;
            }
            if (bot.skill2Cooldown <= 0 && oppCornered && dist <= 390) {
              input.moveX = dirToOpp;
              input.skill2JustPressed = true; // > popup_crush corner clamp
              this.decisionTimer = 0.22;
              return input;
            }
            // Otherwise hold blocks & use safe M1 strings to build toward 4 Full Blocks!
          } else {
            // (C) 0-1 Blocks: prioritize safe M1 strings; reactive > firewall against close threat or > gravity_box at mid-spacing
            if (bot.skill2Cooldown <= 0 && oppInBlockRange && dist <= 185 && skillRoll < (isAggro ? 0.5 : 0.3)) {
              input.moveX = dirToOpp;
              input.skill2JustPressed = true; // > firewall counter shield
              return input;
            }
            if (bot.skill1Cooldown <= 0 && dist >= 165 && dist <= 290 && skillRoll < (isAggro ? 0.28 : 0.18)) {
              input.moveX = dirToOpp;
              input.skill1JustPressed = true; // > gravity_box
              return input;
            }
          }

          // Safe M1 priority in close range to build Terminal Blocks steadily
          if (dist <= strikeReach) {
            input.moveX = dirToOpp;
            input.attackJustPressed = true;
            this.decisionTimer = isAggro ? 0.08 : 0.14;
            return input;
          }
        }
      } else if (bot.fighterId === 'realman') {
        // Specialized A-List Celebrity Martial Artist AI for Real Man:
        // 0. Priority Chain Follow-ups (1+2 Paparazzi Air Combo / 2+1 Lamborghini Hit & Run)
        if (bot.realManChainTimer > 0 && !bot.realManFreshHair && !isAwakened) {
          if (bot.realManChainOpener === 'base_s1' && bot.skill2Cooldown <= 0) {
            input.moveX = dirToOpp;
            input.skill2JustPressed = true;
            this.decisionTimer = 0.22;
            return input;
          }
          if (bot.realManChainOpener === 'base_s2' && bot.skill1Cooldown <= 0) {
            input.moveX = dirToOpp;
            input.skill1JustPressed = true;
            this.decisionTimer = 0.22;
            return input;
          }
        }

        // 1. Safe hair combing (> SLICK BACK) when hair is messy & safe distance
        const safeToComb =
          !bot.realManFreshHair &&
          bot.grounded &&
          bot.action === 'idle' &&
          (dist >= 340 || (opponent.action === 'hurt' && dist >= 220)) &&
          skillRoll < (isAggro ? 0.54 : 0.36);
        if (safeToComb) {
          input.subSkillJustPressed = true;
          this.decisionTimer = 0.35;
          return input;
        }

        if (bot.realManFreshHair) {
          if (isAwakened) {
            // Awakened Fresh Hair: > FAN DOGPILE COUNTER against attacks or > CANCELLED + SNIPER at range!
            if (
              bot.skill1Cooldown <= 0 &&
              dist <= 230 &&
              isAttackingAction(opponent.action) &&
              skillRoll < (isAggro ? 0.72 : 0.48)
            ) {
              input.moveX = dirToOpp;
              input.skill1JustPressed = true;
              this.decisionTimer = 0.28;
              return input;
            }
            if (bot.skill2Cooldown <= 0 && dist <= 560 && (oppWhiffRecovering || skillRoll < 0.65)) {
              input.moveX = dirToOpp;
              input.skill2JustPressed = true;
              this.decisionTimer = 0.28;
              return input;
            }
          } else {
            // Base Fresh Hair: > PAPARAZZI BARRAGE at mid-range; > UNTOUCHABLE AURA WALK to apply 60s debuff!
            if (bot.skill1Cooldown <= 0 && dist >= 110 && dist <= 360 && skillRoll < 0.62) {
              input.moveX = dirToOpp;
              input.skill1JustPressed = true;
              this.decisionTimer = 0.25;
              return input;
            }
            if (
              bot.skill2Cooldown <= 0 &&
              dist <= 320 &&
              (opponent.auraWalkDebuffTimer <= 0 || oppWhiffRecovering) &&
              skillRoll < 0.6
            ) {
              input.moveX = dirToOpp;
              input.skill2JustPressed = true;
              this.decisionTimer = 0.25;
              return input;
            }
          }
        } else {
          // Normal Celebrity Skills:
          if (isAwakened) {
            if (bot.skill1Cooldown <= 0 && dist <= 520 && skillRoll < 0.58) {
              input.moveX = dirToOpp;
              input.skill1JustPressed = true; // > LAMBO & FAN STAMPEDE
              return input;
            }
            if (
              bot.skill2Cooldown <= 0 &&
              dist <= 560 &&
              (opponent.cancelledZDebuffTimer <= 0 || skillRoll < 0.45)
            ) {
              input.moveX = dirToOpp;
              input.skill2JustPressed = true; // > CANCELLED ON "Z"
              return input;
            }
          } else {
            if (bot.skill1Cooldown <= 0 && dist <= 310 && skillRoll < (isAggro ? 0.54 : 0.36)) {
              input.moveX = dirToOpp;
              input.skill1JustPressed = true; // > FLASH GLARE
              return input;
            }
            if (bot.skill2Cooldown <= 0 && dist >= 100 && dist <= 410 && skillRoll < (isAggro ? 0.52 : 0.34)) {
              input.moveX = dirToOpp;
              input.skill2JustPressed = true; // > SELFIE BEATDOWN
              return input;
            }
          }
        }
      } else if (bot.fighterId === 'azure') {
        if (
          bot.skill1Cooldown <= 0 &&
          dist >= (isAwakened ? 150 : 165) &&
          dist <= (isAwakened ? 780 : 520) &&
          skillRoll < (isAwakened ? 0.62 : isAggro ? 0.48 : 0.28)
        ) {
          input.moveX = dirToOpp;
          input.skill1JustPressed = true;
          return input;
        }
        if (
          bot.skill2Cooldown <= 0 &&
          dist >= (isAwakened ? 110 : 125) &&
          dist <= (isAwakened ? 720 : 280) &&
          skillRoll < (isAwakened ? 0.54 : isAggro ? 0.36 : 0.2)
        ) {
          input.moveX = dirToOpp;
          input.skill2JustPressed = true;
          return input;
        }
      } else if (bot.fighterId === 'void') {
        if (
          bot.skill1Cooldown <= 0 &&
          dist >= (isAwakened ? 140 : 155) &&
          dist <= (isAwakened ? 860 : 295) &&
          skillRoll < (isAwakened ? 0.58 : isAggro ? 0.32 : 0.18)
        ) {
          input.moveX = dirToOpp;
          input.skill1JustPressed = true;
          return input;
        }
        if (
          bot.skill2Cooldown <= 0 &&
          dist >= 110 &&
          dist <= (isAwakened ? 460 : 220) &&
          skillRoll < (isAwakened ? 0.54 : isAggro ? 0.38 : 0.22)
        ) {
          input.moveX = dirToOpp;
          input.skill2JustPressed = true;
          return input;
        }
      } else if (bot.fighterId === 'tdl') {
        if (
          bot.skill1Cooldown <= 0 &&
          dist >= (isAwakened ? 110 : 155) &&
          dist <= (isAwakened ? 760 : 620) &&
          skillRoll < (isAwakened ? 0.64 : isAggro ? 0.46 : 0.28)
        ) {
          input.moveX = dirToOpp;
          input.skill1JustPressed = true;
          return input;
        }
        if (
          bot.skill2Cooldown <= 0 &&
          dist >= (isAwakened ? 140 : 120) &&
          dist <= (isAwakened ? 820 : 480) &&
          skillRoll < (isAwakened ? 0.58 : isAggro ? 0.42 : 0.25)
        ) {
          input.moveX = dirToOpp;
          input.skill2JustPressed = true;
          return input;
        }
      } else if (bot.fighterId === 'american') {
        if (
          !isAwakened &&
          hasIncomingProj &&
          bot.skill2Cooldown <= 0 &&
          !bot.americanShieldOut &&
          skillRoll < (isAggro ? 0.72 : 0.45)
        ) {
          input.moveX = dirToOpp;
          input.skill2JustPressed = true;
          return input;
        }
        if (
          bot.skill1Cooldown <= 0 &&
          dist >= (isAwakened ? 180 : 130) &&
          dist <= (isAwakened ? 820 : 380) &&
          skillRoll < (isAwakened ? 0.62 : isAggro ? 0.46 : 0.28)
        ) {
          input.moveX = dirToOpp;
          input.skill1JustPressed = true;
          return input;
        }
        if (
          bot.skill2Cooldown <= 0 &&
          (isAwakened || !bot.americanShieldOut) &&
          dist >= (isAwakened ? 200 : 175) &&
          dist <= (isAwakened ? 860 : 610) &&
          skillRoll < (isAwakened ? 0.58 : isAggro ? 0.42 : 0.25)
        ) {
          input.moveX = dirToOpp;
          input.skill2JustPressed = true;
          return input;
        }
      } else if (bot.fighterId === 'strength') {
        if (
          bot.skill2Cooldown <= 0 &&
          dist >= 120 &&
          dist <= 450 &&
          skillRoll < (isAwakened ? 0.62 : isAggro ? 0.48 : 0.28)
        ) {
          input.moveX = dirToOpp;
          input.skill2JustPressed = true;
          return input;
        }
        if (
          bot.skill1Cooldown <= 0 &&
          dist >= 110 &&
          dist <= 410 &&
          skillRoll < (isAwakened ? 0.58 : isAggro ? 0.45 : 0.26)
        ) {
          input.moveX = dirToOpp;
          input.skill1JustPressed = true;
          return input;
        }
      } else if (bot.fighterId === 'physicist') {
        if (isAwakened) {
          if (bot.skill1Cooldown <= 0 && dist <= 220 && skillRoll < (isAggro ? 0.56 : 0.36)) {
            input.moveX = dirToOpp;
            input.skill1JustPressed = true;
            this.decisionTimer = 0.28;
            return input;
          }
          if (bot.skill2Cooldown <= 0 && dist <= 300 && skillRoll < (isAggro ? 0.52 : 0.34)) {
            input.moveX = dirToOpp;
            input.skill2JustPressed = true;
            this.decisionTimer = 0.28;
            return input;
          }
        } else {
          if (bot.skill1Cooldown <= 0 && dist >= 90 && dist <= 320 && skillRoll < (isAggro ? 0.48 : 0.3)) {
            input.moveX = dirToOpp;
            input.skill1JustPressed = true;
            this.decisionTimer = 0.3;
            return input;
          }
          if (bot.skill2Cooldown <= 0 && dist >= 130 && dist <= 460 && skillRoll < (isAggro ? 0.44 : 0.26)) {
            input.moveX = dirToOpp;
            input.skill2JustPressed = true;
            this.decisionTimer = 0.3;
            return input;
          }
        }
      } else if (bot.fighterId === 'horse') {
        if (isAwakened) {
          // Ult Chain 2+1 (> TURBO RODEO) whenever opponent is already devolved into a horse!
          if (
            opponent.horseDevolutionTimer > 0 &&
            bot.skill1Cooldown <= 0 &&
            dist <= 420 &&
            skillRoll < (isAggro ? 0.78 : 0.52)
          ) {
            input.moveX = dirToOpp;
            input.skill1JustPressed = true;
            this.decisionTimer = 0.24;
            return input;
          }
          // > HORSE DEVOLUTION at mid-range when opponent is not yet devolved
          if (
            bot.skill2Cooldown <= 0 &&
            opponent.horseDevolutionTimer <= 0 &&
            dist <= 390 &&
            skillRoll < (isAggro ? 0.58 : 0.4)
          ) {
            input.moveX = dirToOpp;
            input.skill2JustPressed = true;
            this.decisionTimer = 0.24;
            return input;
          }
          // > COWBOY RODEO (Unblockable)
          if (
            bot.skill1Cooldown <= 0 &&
            dist <= 330 &&
            skillRoll < (isAggro ? 0.62 : 0.42)
          ) {
            input.moveX = dirToOpp;
            input.skill1JustPressed = true;
            this.decisionTimer = 0.24;
            return input;
          }
        } else {
          // Base S1 > SUPER BOMB (340px toxic gas cone)
          if (
            bot.skill1Cooldown <= 0 &&
            dist <= 325 &&
            skillRoll < (isAggro ? 0.46 : 0.3)
          ) {
            input.moveX = dirToOpp;
            input.skill1JustPressed = true;
            this.decisionTimer = 0.24;
            return input;
          }
          // Base S2 > CRATER POUNCE & FLIP
          if (
            bot.skill2Cooldown <= 0 &&
            dist >= 95 &&
            dist <= 370 &&
            skillRoll < (isAggro ? 0.48 : 0.3)
          ) {
            input.moveX = dirToOpp;
            input.skill2JustPressed = true;
            this.decisionTimer = 0.24;
            return input;
          }
        }
      } else {
        // Crimson Swordsman
        if (
          bot.skill1Cooldown <= 0 &&
          dist >= (isAwakened ? 120 : 150) &&
          dist <= (isAwakened ? 480 : 330) &&
          skillRoll < (isAwakened ? 0.6 : isAggro ? 0.44 : 0.26)
        ) {
          input.moveX = dirToOpp;
          input.skill1JustPressed = true;
          return input;
        }
        if (
          bot.skill2Cooldown <= 0 &&
          dist <= (isAwakened ? 520 : 145) &&
          skillRoll < (isAwakened ? 0.54 : isAggro ? 0.38 : 0.22)
        ) {
          input.moveX = dirToOpp;
          input.skill2JustPressed = true;
          return input;
        }
      }

      // Close-range M1 engagement (or ranged Crimson Awakened sword waves / American Minigun sweep!)
      const effectiveStrikeReach =
        isAwakened && bot.fighterId === 'crimson'
          ? 420
          : isAwakened && bot.fighterId === 'american'
            ? 300
            : strikeReach;
      if (dist <= effectiveStrikeReach) {
        const atkChance = isAggro ? 0.82 : 0.56;
        if (rand() < atkChance) {
          input.moveX = dirToOpp;
          input.attackJustPressed = true;
          return input;
        }
        this.retreatTimer = isAggro ? 0.16 : 0.32;
      } else if (dist > 310 && bot.dashCooldown <= 0 && rand() < (isAggro ? 0.55 : 0.28)) {
        input.moveX = dirToOpp;
        input.dashJustPressed = true;
        return input;
      }

      // Spacing movement intent
      if (this.retreatTimer > 0) {
        const nearCorner =
          (dirToOpp === 1 && bot.x < ARENA.LEFT_WALL + 110) ||
          (dirToOpp === -1 && bot.x > ARENA.RIGHT_WALL - 110);
        this.desiredMoveX = nearCorner ? dirToOpp : -dirToOpp;
      } else if (dist > idealRange + 24) {
        this.desiredMoveX = dirToOpp;
      } else if (dist < idealRange - 36 && !isAggro) {
        this.desiredMoveX = -dirToOpp;
      } else {
        this.desiredMoveX = rand() < 0.65 ? dirToOpp : 0;
      }
    }

    input.moveX = this.desiredMoveX;
    return input;
  }
}
