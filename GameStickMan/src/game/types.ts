export type GamePhase = 'select' | 'playing' | 'paused' | 'ko';

export type GameMode = 'training' | 'bot' | 'arcade' | 'survival' | 'pvp';

export type MatchRank = 'S' | 'A' | 'B' | 'C';

export interface CareerRecords {
  arcadeBestFloor: number;
  arcadeClears: number;
  survivalBestWave: number;
}

export const DEFAULT_CAREER_RECORDS: CareerRecords = {
  arcadeBestFloor: 0,
  arcadeClears: 0,
  survivalBestWave: 0,
};

export type BotDifficulty = 'normal' | 'aggressive';

export type DummyMode = 'stationary' | 'auto-block';

export type DummyBehavior = 'stationary' | 'auto-block' | 'spam-m1' | 'ai-fight';

export type GameSpeedOption = 0.25 | 0.5 | 1 | 2;

export interface TrainingForcedSkillOption {
  id: string;
  label: string;
  category: 'base' | 'subskill' | 'chain' | 'awaken' | 'awakened';
  slot: 'm1' | 'subskill' | 'skill1' | 'skill2' | 'ultimate';
  requiresAwakening: boolean;
  requiredAdminBlocks?: 0 | 2 | 4;
  requiresFreshHair?: boolean;
  chainMode?: 'base_12' | 'base_21' | 'awk_12' | 'awk_21' | 'ult_12';
}

export interface DebugHitboxRect {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'hurtbox' | 'hitbox';
  owner: FighterSlot;
  label: string;
}

export type FighterId =
  | 'crimson'
  | 'azure'
  | 'void'
  | 'tdl'
  | 'admin'
  | 'american'
  | 'strength'
  | 'realman'
  | 'physicist'
  | 'horse'
  | 'scp097';

export type BotFighterChoice = 'random' | FighterId;

export type FighterSlot = 'player' | 'opponent';

export type WeaponStyle =
  | 'katana'
  | 'fists'
  | 'dual_scythes'
  | 'virabot'
  | 'terminal'
  | 'liberty_brawler'
  | 'apex_brawler'
  | 'stylish_martial'
  | 'feral_stallion';

export type ImpactFlashMode =
  | 'bw'
  | 'crimson_black'
  | 'void_invert'
  | 'emerald_black'
  | 'freedom_invert'
  | 'apex_bw';

export type FighterAction =
  | 'idle'
  | 'run'
  | 'jump'
  | 'fall'
  | 'dash'
  | 'attack1'
  | 'attack2'
  | 'attack3'
  | 'attack4'
  | 'subskill'
  | 'skill1'
  | 'skill2'
  | 'ultimate'
  | 'awaken'
  | 'hurt'
  | 'block';

export interface FighterTheme {
  primary: string;
  primaryHover: string;
  glow: string;
  bright: string;
  soft: string;
  darkBg: string;
  scarfMain: string;
  scarfHighlight: string;
  afterimage: string;
}

export interface FighterProfile {
  id: FighterId;
  name: string;
  shortName: string;
  archetype: string;
  weaponLabel: string;
  weaponStyle: WeaponStyle;
  maxComboHits: 3 | 4;
  moveSpeedMult: number;
  tagline: string;
  stats: {
    speed: number;
    power: number;
    range: number;
    technique: number;
  };
  skills: {
    comboName: string;
    skill1Name: string;
    skill1Short: string;
    skill1Desc: string;
    skill2Name: string;
    skill2Short: string;
    skill2Desc: string;
    ultName: string;
    ultDesc: string;
  };
  awakening: {
    kanji: string;
    title: string;
    m1Short: string;
    m1Name: string;
    skill1Short: string;
    skill1Name: string;
    skill2Short: string;
    skill2Name: string;
    auraColor: string;
  };
  theme: FighterTheme;
}

export const FIGHTER_ROSTER: Record<FighterId, FighterProfile> = {
  crimson: {
    id: 'crimson',
    name: 'Crimson Swordsman',
    shortName: 'Crimson',
    archetype: 'Balanced Blade',
    weaponLabel: 'Katana',
    weaponStyle: 'katana',
    maxComboHits: 3,
    moveSpeedMult: 1,
    tagline: 'Razor iaijutsu precision, molten blink cuts, and Asura Blood-Moon wrath.',
    stats: {
      speed: 85,
      power: 86,
      range: 84,
      technique: 88,
    },
    skills: {
      comboName: '3-Hit Katana Combo',
      skill1Name: 'Iaido Blink Slash',
      skill1Short: 'IAIDO',
      skill1Desc: 'Instant dash-cut through target leaving molten scars',
      skill2Name: 'Rising Crescent',
      skill2Short: 'RISE',
      skill2Desc: 'Upward launcher slash that shatters the floor',
      ultName: 'Asura Blood-Moon Awakening',
      ultDesc: '4.5s Blood Moon Cinematic -> 10s Asura Mode: X-Cross Blitz, Phantom Quartet & Wall-Pin Execution (15s)',
    },
    awakening: {
      kanji: '修羅',
      title: 'ASURA BLOOD-MOON AWAKENING',
      m1Short: 'X-BLITZ',
      m1Name: 'Asura X-Cross Blitz',
      skill1Short: 'QUARTET',
      skill1Name: 'Phantom Quartet Ambush',
      skill2Short: 'EXECUTE',
      skill2Name: 'Crimson Wall-Pin Execution',
      auraColor: '#FF2A4B',
    },
    theme: {
      primary: '#DC2626',
      primaryHover: '#EF4444',
      glow: '#FF2A4B',
      bright: '#FCA5A5',
      soft: '#F87171',
      darkBg: '#7F1D1D',
      scarfMain: '#DC2626',
      scarfHighlight: '#FF3B5C',
      afterimage: '#EF4444',
    },
  },
  azure: {
    id: 'azure',
    name: 'Azure Martial Artist',
    shortName: 'Azure',
    archetype: 'Rushdown Brawler',
    weaponLabel: 'Fists & Kicks',
    weaponStyle: 'fists',
    maxComboHits: 4,
    moveSpeedMult: 1.13,
    tagline: 'Blistering 4-hit martial flurries, sonic wind palms, and Celestial Dragon Overdrive.',
    stats: {
      speed: 96,
      power: 84,
      range: 70,
      technique: 92,
    },
    skills: {
      comboName: '4-Hit Strike & Roundhouse',
      skill1Name: 'Shockwave Palm',
      skill1Short: 'PALM',
      skill1Desc: 'Ranged cyan wind blast that slams targets back',
      skill2Name: 'Meteor Dive Kick',
      skill2Short: 'METEOR',
      skill2Desc: 'High-jump meteor slam (re-press mid-air for instant drop)',
      ultName: 'Celestial Dragon Ascension',
      ultDesc: '5.8s Dragon Ascension -> 10s Mode: 10K Dragon Fist Finisher & 15s Thanh Long Sky-Fall Kick (125 DMG)',
    },
    awakening: {
      kanji: '天龍',
      title: 'CELESTIAL DRAGON ASCENSION',
      m1Short: 'RUSH',
      m1Name: 'Dragon Afterimage Rush',
      skill1Short: '10K FIST',
      skill1Name: 'Ten-Thousand Dragon Fist',
      skill2Short: 'DRAGON',
      skill2Name: 'Thanh Long Sky-Fall Kick',
      auraColor: '#38BDF8',
    },
    theme: {
      primary: '#0284C7',
      primaryHover: '#0EA5E9',
      glow: '#38BDF8',
      bright: '#BAE6FD',
      soft: '#38BDF8',
      darkBg: '#0C4A6E',
      scarfMain: '#0284C7',
      scarfHighlight: '#38BDF8',
      afterimage: '#38BDF8',
    },
  },
  void: {
    id: 'void',
    name: 'Void Reaper',
    shortName: 'Void',
    archetype: 'Mid-Range Control',
    weaponLabel: 'War-Scythe',
    weaponStyle: 'dual_scythes',
    maxComboHits: 3,
    moveSpeedMult: 0.96,
    tagline: 'Obsidian cloak, razor crescent war-scythe, shadow blinks, and Abyssal Eclipse dominion.',
    stats: {
      speed: 80,
      power: 88,
      range: 86,
      technique: 85,
    },
    skills: {
      comboName: '3-Hit Crescent Scythe Sweep',
      skill1Name: 'Shadow Step',
      skill1Short: 'STEP',
      skill1Desc: 'Telegraphed 240px directional shadow dash into a forward scythe cross-slash',
      skill2Name: 'Soul Pull',
      skill2Short: 'VORTEX',
      skill2Desc: 'Focused dark vortex that gently drags & slows nearby foes',
      ultName: 'Abyssal Eclipse Sovereign',
      ultDesc: '4.5s Cinematic -> 10s Eclipse Mode: Halberd Cyclone, Void Rift Annihilation & Singularity Collapse',
    },
    awakening: {
      kanji: '深淵',
      title: 'ABYSSAL ECLIPSE SOVEREIGN',
      m1Short: 'CYCLONE',
      m1Name: 'Eclipse Halberd Cyclone',
      skill1Short: 'RIFTS',
      skill1Name: 'Void Rift Annihilation',
      skill2Short: 'COLLAPSE',
      skill2Name: 'Singularity Collapse',
      auraColor: '#C084FC',
    },
    theme: {
      primary: '#9333EA',
      primaryHover: '#A855F7',
      glow: '#E11D48',
      bright: '#F0ABFC',
      soft: '#C084FC',
      darkBg: '#581C87',
      scarfMain: '#581C87',
      scarfHighlight: '#E11D48',
      afterimage: '#A855F7',
    },
  },
  tdl: {
    id: 'tdl',
    name: 'The Dark Lord',
    shortName: 'TDL',
    archetype: 'Virus Warlord',
    weaponLabel: 'Virabot Bands',
    weaponStyle: 'virabot',
    maxComboHits: 4,
    moveSpeedMult: 1.07,
    tagline: 'Crimson hollow-headed Virabot overlord with latching swarms, plasma volleys, and Vira-Blade wrath.',
    stats: {
      speed: 91,
      power: 93,
      range: 85,
      technique: 90,
    },
    skills: {
      comboName: '4-Hit Virabot Rush',
      skill1Name: 'Virabot Swarm',
      skill1Short: 'SWARM',
      skill1Desc: 'Unleashes 4 agile red Virabot spiders that latch, stun, and detonate',
      skill2Name: 'Crimson Meteor Volley',
      skill2Short: 'VOLLEY',
      skill2Desc: 'Mid-air backflip firing 4 angled dark-red plasma fireballs',
      ultName: 'The Virabot Lord',
      ultDesc: '5.0s Cinematic -> 10s Vira-Blade Mode: Glitch Slashes, Glitch-Step Execution & Vira-Core Cataclysm',
    },
    awakening: {
      kanji: 'VIRA',
      title: 'THE VIRABOT LORD',
      m1Short: 'VIRA-BLITZ',
      m1Name: 'Vira-Blade Glitch Slashes',
      skill1Short: 'GLITCH',
      skill1Name: 'Glitch-Step Execution',
      skill2Short: 'CATACLYSM',
      skill2Name: 'Vira-Core Cataclysm',
      auraColor: '#FF0022',
    },
    theme: {
      primary: '#FF001A',
      primaryHover: '#FF1F38',
      glow: '#FF0022',
      bright: '#FDA4AF',
      soft: '#FB7185',
      darkBg: '#450A0A',
      scarfMain: '#FF001A',
      scarfHighlight: '#FF3B5C',
      afterimage: '#FF001A',
    },
  },
  admin: {
    id: 'admin',
    name: 'The Admin',
    shortName: 'Admin',
    archetype: 'Terminal Tactician',
    weaponLabel: 'Root Console',
    weaponStyle: 'terminal',
    maxComboHits: 4,
    moveSpeedMult: 1.05,
    tagline:
      'Alan Becker-inspired terminal tactician wielding a 4-Block Terminal Memory Gauge that evolves his skills across 3 tiers.',
    stats: {
      speed: 90,
      power: 88,
      range: 86,
      technique: 96,
    },
    skills: {
      comboName: '4-Hit System Strike Combo',
      skill1Name: '> gravity_box',
      skill1Short: 'GRAVITY',
      skill1Desc:
        '0-1■ > gravity_box (zero-G field) · 2-3■ > cursor_slingshot (tether knee) · 4■ > zero_day_blitz (3-angle laser triangle)',
      skill2Name: '> firewall',
      skill2Short: 'FIREWALL',
      skill2Desc:
        '0-1■ > firewall (counter shield) · 2-3■ > popup_crush (error window clamp) · 4■ > task_terminate ([END TASK] warhammer)',
      ultName: 'SUDO ROOT ACCESS',
      ultDesc:
        '5.0s Cinematic -> 10s Radiant Root Mode (keeps Terminal Blocks): Digital Blade + Dual Cursors, > thread_slash / > cmd_meteor / > SYSTEM_LOCKOUT & > pulse_wave / > ctrl_z_rewind / > kernel_panic',
    },
    awakening: {
      kanji: 'ROOT',
      title: 'SUDO ROOT ACCESS',
      m1Short: 'CODE-BLADE',
      m1Name: 'Digital Blade & Cursors',
      skill1Short: 'T-SLASH',
      skill1Name: '> thread_slash',
      skill2Short: 'PULSE',
      skill2Name: '> pulse_wave',
      auraColor: '#00FF66',
    },
    theme: {
      primary: '#059669',
      primaryHover: '#10B981',
      glow: '#00FF66',
      bright: '#A7F3D0',
      soft: '#34D399',
      darkBg: '#064E3B',
      scarfMain: '#00FF66',
      scarfHighlight: '#6EE7B7',
      afterimage: '#00FF66',
    },
  },
  american: {
    id: 'american',
    name: 'The American',
    shortName: 'American',
    archetype: 'Liberty Brawler',
    weaponLabel: 'Bat & Shield',
    weaponStyle: 'liberty_brawler',
    maxComboHits: 4,
    moveSpeedMult: 0.98,
    tagline: 'Grounded boxing, WWE German Suplex, ricochet shield, and Democracy Breathing rotary firepower.',
    stats: {
      speed: 84,
      power: 94,
      range: 88,
      technique: 86,
    },
    skills: {
      comboName: '4-Hit Boxing & Home Run Bat Combo',
      skill1Name: '> LIBERTY SUPLEX',
      skill1Short: 'SUPLEX',
      skill1Desc: 'Grounded shoulder sprint into high-arch WWE German Suplex crater slam (blockable)',
      skill2Name: '> STAR-SPANGLED SHIELD',
      skill2Short: 'SHIELD',
      skill2Desc: '650px projectile-deflecting ricochet shield throw that arcs back into hand',
      ultName: 'DEMOCRACY BREATHING: FULL AUTO',
      ultDesc: '15.0s Unskippable Cinematic -> 10s Democracy Overdrive: Rotary Minigun, Eagle Airstrike & Nuclear Freedom',
    },
    awakening: {
      kanji: '★',
      title: 'DEMOCRACY BREATHING: FULL AUTO',
      m1Short: 'MINIGUN',
      m1Name: 'Rotary Minigun & Stock Slam',
      skill1Short: 'AIRSTRIKE',
      skill1Name: '> EAGLE AIRSTRIKE',
      skill2Short: 'NUKE',
      skill2Name: '> NUCLEAR FREEDOM',
      auraColor: '#EF4444',
    },
    theme: {
      primary: '#DC2626',
      primaryHover: '#EF4444',
      glow: '#3B82F6',
      bright: '#93C5FD',
      soft: '#DBEAFE',
      darkBg: '#121826',
      scarfMain: '#DC2626',
      scarfHighlight: '#2563EB',
      afterimage: '#3B82F6',
    },
  },
  strength: {
    id: 'strength',
    name: 'Super Strength',
    shortName: 'Strength',
    archetype: 'Apex Brawler',
    weaponLabel: 'Bare Fists & X-Ray',
    weaponStyle: 'apex_brawler',
    maxComboHits: 3,
    moveSpeedMult: 0.94,
    tagline: 'Pure zero-teleport kinetic brutality, X-Ray bone-breaking grapples, and Adrenaline Overdrive.',
    stats: {
      speed: 74,
      power: 98,
      range: 76,
      technique: 82,
    },
    skills: {
      comboName: '3-Hit Heavy Impact Combo',
      skill1Name: '> SKULL-CRUSHER KNEE',
      skill1Short: 'KNEE',
      skill1Desc: 'Grounded 440px sprint grab into zoomed 0.2x X-Ray skull & ribcage knee strike',
      skill2Name: '> UNSTOPPABLE BULLDOZER',
      skill2Short: 'BULLDOZE',
      skill2Desc: 'Super-Armor shoulder tackle dragging foes across stone into a vaulting uppercut',
      ultName: 'ADRENALINE OVERDRIVE',
      ultDesc: '10s Near-Death X-Ray Heart Awakening -> Savage Fury, > SAVAGE RAGDOLL & 10s > APEX DEVASTATION',
    },
    awakening: {
      kanji: '剛力',
      title: 'ADRENALINE OVERDRIVE',
      m1Short: 'FURY',
      m1Name: 'Savage Fury Combo',
      skill1Short: 'RAGDOLL',
      skill1Name: '> SAVAGE RAGDOLL',
      skill2Short: 'APEX',
      skill2Name: '> APEX DEVASTATION',
      auraColor: '#EA580C',
    },
    theme: {
      primary: '#EA580C',
      primaryHover: '#F97316',
      glow: '#EF4444',
      bright: '#FDBA74',
      soft: '#FED7AA',
      darkBg: '#18100E',
      scarfMain: '#F8FAFC',
      scarfHighlight: '#E2E8F0',
      afterimage: '#F97316',
    },
  },
  realman: {
    id: 'realman',
    name: 'Real Man',
    shortName: 'Real Man',
    archetype: 'A-List Celebrity',
    weaponLabel: 'Celebrity Martial Arts & Fame',
    weaponStyle: 'stylish_martial',
    maxComboHits: 4,
    moveSpeedMult: 1.04,
    tagline:
      'A-List Celebrity Martial Artist with DSLR flash combos, 1+2 / 2+1 Lamborghini chaining, Fresh Hair specials, and Unbothered GigaChad Awakening.',
    stats: {
      speed: 93,
      power: 92,
      range: 88,
      technique: 99,
    },
    skills: {
      comboName: '4-Hit Celebrity Martial Combo',
      skill1Name: '> FLASH GLARE',
      skill1Short: 'GLARE',
      skill1Desc:
        '8.0s CD · Blockable 320px star glare cone (2.0s stun) · Chain S2+S1 (mid-air): > LAMBORGHINI HIT & RUN · FRESH (15s): > PAPARAZZI BARRAGE',
      skill2Name: '> SELFIE BEATDOWN',
      skill2Short: 'SELFIE',
      skill2Desc:
        '8.0s CD · 420px spinning sunglasses -> viewfinder flash, phone selfie & flurry · Chain S1+S2: > PAPARAZZI AIR COMBO · FRESH (15s): > UNTOUCHABLE AURA WALK',
      ultName: 'UNBOTHERED GIGACHAD',
      ultDesc:
        'Red-Carpet Premiere -> Golden-Aura Blazer GigaChad: > LAMBO & FAN STAMPEDE (Unblockable) & > CANCELLED ON "Z" · FRESH: > FAN DOGPILE COUNTER & > DARK WEB BOUNTY ON "Z"',
    },
    awakening: {
      kanji: '漢',
      title: 'UNBOTHERED GIGACHAD',
      m1Short: 'GIGA M1',
      m1Name: 'Golden Celebrity Martial Combo',
      skill1Short: 'LAMBO',
      skill1Name: '> LAMBO & FAN STAMPEDE',
      skill2Short: 'Z-POST',
      skill2Name: '> CANCELLED ON "Z"',
      auraColor: '#F59E0B',
    },
    theme: {
      primary: '#D97706',
      primaryHover: '#F59E0B',
      glow: '#F59E0B',
      bright: '#FEF08A',
      soft: '#FDE047',
      darkBg: '#1C160C',
      scarfMain: '#F8FAFC',
      scarfHighlight: '#FACC15',
      afterimage: '#F59E0B',
    },
  },
  physicist: {
    id: 'physicist',
    name: 'The Physicist',
    shortName: 'Physicist',
    archetype: 'Spatial & Physics Manipulator',
    weaponLabel: 'Gravity, Vectors & Spacetime',
    weaponStyle: 'fists',
    maxComboHits: 4,
    moveSpeedMult: 1.03,
    tagline:
      'Monochrome grey-white spatial manipulator wielding formula-forged gravity pulls, supersonic vector rails, planetary reentry collapse, and Absolute Event Horizon.',
    stats: {
      speed: 92,
      power: 94,
      range: 95,
      technique: 99,
    },
    skills: {
      comboName: '4-Hit Physics Formula Strikes',
      skill1Name: '> GRAVITY SNAP & WARP PUNCH',
      skill1Short: 'GRAVITY',
      skill1Desc:
        '12.0s CD · 8.0s Blockable · Snaps fingers to pull opponent with Fg = G·m₁m₂/r², charges orbiting formulas, and drives a spatial lens-bend punch.',
      skill2Name: '> VECTOR OVERDRIVE',
      skill2Short: 'VECTOR',
      skill2Desc:
        '12.0s CD · 8.0s on Hit · Blockable & Double-Jump Dodgeable · Projects ground vector rail, dashes supersonic, slow-mo palm-on-stomach Ek = ½mv² detonation.',
      ultName: "NEWTON'S FALL",
      ultDesc:
        '15.0s Apple-Drop Spacetime Awakening -> Awakened Form: > SCHWARZSCHILD COLLAPSE, > RELATIVISTIC SHATTER, and 30.0s Chain 1+2 > ABSOLUTE EVENT HORIZON.',
    },
    awakening: {
      kanji: '理',
      title: 'THE PHYSICIST — AWAKENED',
      m1Short: 'QUANTUM M1',
      m1Name: '4-Hit Relativistic Formula Combo',
      skill1Short: 'COLLAPSE',
      skill1Name: '> SCHWARZSCHILD COLLAPSE',
      skill2Short: 'SHATTER',
      skill2Name: '> RELATIVISTIC SHATTER',
      auraColor: '#E2E8F0',
    },
    theme: {
      primary: '#E2E8F0',
      primaryHover: '#FFFFFF',
      glow: '#94A3B8',
      bright: '#F8FAFC',
      soft: '#CBD5E1',
      darkBg: '#0B1120',
      scarfMain: '#334155',
      scarfHighlight: '#F8FAFC',
      afterimage: '#CBD5E1',
    },
  },
  scp097: {
    id: 'scp097',
    name: 'SCP-097',
    shortName: 'SCP-097',
    archetype: 'Uncanny Anomaly (No Skills Yet)',
    weaponLabel: 'Gaunt Limbs (Step 1C Preview)',
    weaponStyle: 'fists',
    maxComboHits: 4,
    moveSpeedMult: 1.02,
    tagline:
      'Gaunt chalk-pale humanoid anomaly with hunched predatory locomotion, stiff-torso backstep, and forearm face-guard. Core locomotion & animations ready — skills coming in Step 2.',
    stats: {
      speed: 88,
      power: 84,
      range: 92,
      technique: 86,
    },
    skills: {
      comboName: 'Chưa gắn đòn đánh (Bước 1C)',
      skill1Name: 'Skill 1 — Chưa gắn',
      skill1Short: 'LOCKED',
      skill1Desc: 'Chưa làm skill ở Bước 1C. Chỉ test model & animation di chuyển, nhảy, dash, backstep, guard.',
      skill2Name: 'Skill 2 — Chưa gắn',
      skill2Short: 'LOCKED',
      skill2Desc: 'Chưa làm skill ở Bước 1C. Sẽ bổ sung bộ skill ở bước tiếp theo.',
      ultName: 'AWAKENING — CHƯA GẮN',
      ultDesc: 'Chưa gắn Ultimate/Awakening ở Bước 1C.',
    },
    awakening: {
      kanji: '異',
      title: 'SCP-097 — PREVIEW',
      m1Short: 'LOCKED',
      m1Name: 'Chưa gắn đòn đánh',
      skill1Short: 'LOCKED',
      skill1Name: 'Skill 1 — Chưa gắn',
      skill2Short: 'LOCKED',
      skill2Name: 'Skill 2 — Chưa gắn',
      auraColor: '#CBD5E1',
    },
    theme: {
      primary: '#E5E5E2',
      primaryHover: '#F5F5F2',
      glow: '#94A3B8',
      bright: '#F8FAFC',
      soft: '#C9CAC6',
      darkBg: '#0E1015',
      scarfMain: '#141417',
      scarfHighlight: '#ECECF0',
      afterimage: '#C9CAC6',
    },
  },
  horse: {
    id: 'horse',
    name: 'Horse',
    shortName: 'Horse',
    archetype: 'Feral Stallion',
    weaponLabel: 'Iron Hooves & Leather Whip',
    weaponStyle: 'feral_stallion',
    maxComboHits: 4,
    moveSpeedMult: 1.09,
    tagline:
      'Sleek pitch-black quadruped brawler with toxic gas chains, crater somersaults, and the 15s upright Apex Stallion Awakening.',
    stats: {
      speed: 96,
      power: 94,
      range: 86,
      technique: 92,
    },
    skills: {
      comboName: '4-Hit Quadruped Hoof Combo',
      skill1Name: '> SUPER BOMB',
      skill1Short: 'BOMB',
      skill1Desc:
        'Blockable 340px toxic gas blast (2.0s Gagging stun) · Chain S1+S2 during strain: > LAXATIVE ERUPTION (gas DoT + mud slow)',
      skill2Name: '> CRATER POUNCE & FLIP',
      skill2Short: 'POUNCE',
      skill2Desc:
        'Crater pounce launch into 360° somersault spike · Chain S2+S1 on launch: > SKY-HIGH NUCLEAR FART',
      ultName: 'THE REAL HORSE STANDS UP',
      ultDesc:
        '15.0s Cinematic -> Bipedal Gangster APEX STALLION: > COWBOY RODEO (Unblockable), > HORSE DEVOLUTION (20s Curse), > KAMIKAZE HORSE MISSILE & > TURBO RODEO',
    },
    awakening: {
      kanji: '駿馬',
      title: 'APEX STALLION',
      m1Short: 'APEX M1',
      m1Name: 'Apex Stallion Hoof Combo',
      skill1Short: 'RODEO',
      skill1Name: '> COWBOY RODEO',
      skill2Short: 'DEVOLVE',
      skill2Name: '> HORSE DEVOLUTION',
      auraColor: '#F59E0B',
    },
    theme: {
      primary: '#DC2626',
      primaryHover: '#EF4444',
      glow: '#F59E0B',
      bright: '#FDE68A',
      soft: '#FBBF24',
      darkBg: '#120C0A',
      scarfMain: '#DC2626',
      scarfHighlight: '#F59E0B',
      afterimage: '#F59E0B',
    },
  },
};

export type CrimsonSpecialPhase = 'none' | 'teleport_lock' | 'plunge_impale' | 'pin_hold' | 'yank_kick';

export type HorsePhase =
  | 'none'
  | 'super_bomb_trot'
  | 'super_bomb_turn'
  | 'super_bomb_strain'
  | 'super_bomb_blast'
  | 'super_bomb_recover'
  | 'pounce_crouch'
  | 'pounce_leap'
  | 'pounce_rear'
  | 'pounce_somersault'
  | 'pounce_land'
  | 'laxative_pull'
  | 'laxative_gulp'
  | 'laxative_clench'
  | 'laxative_erupt'
  | 'laxative_recover'
  | 'nuke_rise'
  | 'nuke_clench'
  | 'nuke_blast'
  | 'nuke_descend'
  | 'rodeo_leap'
  | 'rodeo_ride'
  | 'rodeo_dismount'
  | 'devolve_rear'
  | 'devolve_neigh'
  | 'devolve_aura'
  | 'kamikaze_backflip'
  | 'kamikaze_slowmo'
  | 'kamikaze_crash'
  | 'kamikaze_pose'
  | 'turbo_leap'
  | 'turbo_ride'
  | 'turbo_dismount';

export type HorseChainWindow = 'none' | 'base_s1' | 'base_s2' | 'awk_s1';

export interface HorseSkillMeta {
  s1Name: string;
  s1Short: string;
  s2Name: string;
  s2Short: string;
  s1ChainReady: boolean;
  s2ChainReady: boolean;
  chainLabel: string;
}

export function getHorseSkillMeta(
  awakened: boolean,
  chainWindow: HorseChainWindow = 'none',
  chainTimer = 0,
  opponentDevolutionTimer = 0,
  s1Cooldown = 0,
  s2Cooldown = 0
): HorseSkillMeta {
  if (!awakened) {
    const s2ChainReady = chainTimer > 0 && chainWindow === 'base_s1' && s2Cooldown <= 0;
    const s1ChainReady = chainTimer > 0 && chainWindow === 'base_s2' && s1Cooldown <= 0;
    return {
      s1Name: s1ChainReady ? '> SKY-HIGH NUCLEAR FART' : '> SUPER BOMB',
      s1Short: s1ChainReady ? 'NUKE!' : 'BOMB',
      s2Name: s2ChainReady ? '> LAXATIVE ERUPTION' : '> CRATER POUNCE & FLIP',
      s2Short: s2ChainReady ? 'LAXATIVE!' : 'POUNCE',
      s1ChainReady,
      s2ChainReady,
      chainLabel: s2ChainReady
        ? 'CHAIN 1+2 · > LAXATIVE ERUPTION'
        : s1ChainReady
          ? 'CHAIN 2+1 · > SKY-HIGH NUCLEAR FART'
          : '',
    };
  }
  const s2ChainReady = chainTimer > 0 && chainWindow === 'awk_s1' && s2Cooldown <= 0;
  const s1ChainReady = opponentDevolutionTimer > 0 && s1Cooldown <= 0;
  return {
    s1Name: s1ChainReady ? '> TURBO RODEO' : '> COWBOY RODEO',
    s1Short: s1ChainReady ? 'TURBO!' : 'RODEO',
    s2Name: s2ChainReady ? '> KAMIKAZE HORSE MISSILE' : '> HORSE DEVOLUTION',
    s2Short: s2ChainReady ? 'MISSILE!' : 'DEVOLVE',
    s1ChainReady,
    s2ChainReady,
    chainLabel: s2ChainReady
      ? 'CHAIN 1+2 · > KAMIKAZE HORSE MISSILE'
      : s1ChainReady
        ? 'CHAIN 2+1 · > TURBO RODEO'
        : '',
  };
}

export type RealManChainOpener = 'none' | 'base_s1' | 'base_s2' | 'awk_s1' | 'awk_s2';

export interface RealManSkillMeta {
  s1Name: string;
  s1Short: string;
  s2Name: string;
  s2Short: string;
  enhanced: boolean;
  s1ChainReady: boolean;
  s2ChainReady: boolean;
  chainLabel: string;
}

export function getRealManSkillMeta(
  awakened: boolean,
  freshHair: boolean,
  chainOpener: RealManChainOpener = 'none',
  chainTimer = 0,
  s1Cooldown = 0,
  s2Cooldown = 0
): RealManSkillMeta {
  const hasChainWindow = chainTimer > 0 && !freshHair;

  if (!awakened) {
    if (freshHair) {
      return {
        s1Name: '> PAPARAZZI BARRAGE',
        s1Short: 'PAPARAZ',
        s2Name: '> UNTOUCHABLE AURA WALK',
        s2Short: 'AURA',
        enhanced: true,
        s1ChainReady: false,
        s2ChainReady: false,
        chainLabel: '',
      };
    }
    const s2ChainReady = hasChainWindow && chainOpener === 'base_s1' && s2Cooldown <= 0;
    const s1ChainReady = hasChainWindow && chainOpener === 'base_s2' && s1Cooldown <= 0;
    return {
      s1Name: s1ChainReady ? '> LAMBORGHINI HIT & RUN' : '> FLASH GLARE',
      s1Short: s1ChainReady ? 'LAMBO!' : 'GLARE',
      s2Name: s2ChainReady ? '> PAPARAZZI AIR COMBO' : '> SELFIE BEATDOWN',
      s2Short: s2ChainReady ? 'AIR CMB' : 'SELFIE',
      enhanced: false,
      s1ChainReady,
      s2ChainReady,
      chainLabel: s2ChainReady
        ? 'CHAIN S1+S2 · > PAPARAZZI AIR COMBO'
        : s1ChainReady
          ? 'CHAIN S2+S1 · > LAMBORGHINI HIT & RUN'
          : '',
    };
  }
  if (freshHair) {
    return {
      s1Name: '> FAN DOGPILE COUNTER',
      s1Short: 'DOGPILE',
      s2Name: '> DARK WEB BOUNTY ON "Z"',
      s2Short: 'BOUNTY',
      enhanced: true,
      s1ChainReady: false,
      s2ChainReady: false,
      chainLabel: '',
    };
  }
  return {
    s1Name: '> LAMBO & FAN STAMPEDE',
    s1Short: 'STAMPEDE',
    s2Name: '> CANCELLED ON "Z"',
    s2Short: 'Z-POST',
    enhanced: false,
    s1ChainReady: false,
    s2ChainReady: false,
    chainLabel: '',
  };
}

export type AdminSkillVariant =
  | 'none'
  | 'gravity_box'
  | 'firewall'
  | 'cursor_slingshot'
  | 'popup_crush'
  | 'zero_day_blitz'
  | 'task_terminate'
  | 'thread_slash'
  | 'pulse_wave'
  | 'cmd_meteor'
  | 'ctrl_z_rewind'
  | 'system_lockout'
  | 'kernel_panic';

export interface AdminTierSkillMeta {
  tier: 0 | 1 | 2;
  cost: 0 | 2 | 4;
  s1Variant: AdminSkillVariant;
  s1Name: string;
  s1Short: string;
  s2Variant: AdminSkillVariant;
  s2Name: string;
  s2Short: string;
}

export function getAdminSkillMeta(
  awakened: boolean,
  blocks: number,
  saveStateActive = false
): AdminTierSkillMeta {
  const tier: 0 | 1 | 2 = blocks >= 4 ? 2 : blocks >= 2 ? 1 : 0;
  const cost: 0 | 2 | 4 = tier === 2 ? 4 : tier === 1 ? 2 : 0;

  if (!awakened) {
    if (tier === 2) {
      return {
        tier,
        cost,
        s1Variant: 'zero_day_blitz',
        s1Name: '> zero_day_blitz',
        s1Short: '0-DAY',
        s2Variant: 'task_terminate',
        s2Name: '> task_terminate',
        s2Short: 'ENDTASK',
      };
    }
    if (tier === 1) {
      return {
        tier,
        cost,
        s1Variant: 'cursor_slingshot',
        s1Name: '> cursor_slingshot',
        s1Short: 'SLING',
        s2Variant: 'popup_crush',
        s2Name: '> popup_crush',
        s2Short: 'CRUSH',
      };
    }
    return {
      tier,
      cost,
      s1Variant: 'gravity_box',
      s1Name: '> gravity_box',
      s1Short: 'GRAVITY',
      s2Variant: 'firewall',
      s2Name: '> firewall',
      s2Short: 'FIREWALL',
    };
  }

  // Awakened Form (10s Radiant Root Mode)
  if (saveStateActive) {
    // Active [SAVE_STATE] hologram: S2 is always instant free REWIND!
    const base = getAdminSkillMeta(true, blocks, false);
    return {
      ...base,
      s2Variant: 'ctrl_z_rewind',
      s2Name: '> ctrl_z_rewind (RETURN)',
      s2Short: 'REWIND',
    };
  }
  if (tier === 2) {
    return {
      tier,
      cost,
      s1Variant: 'system_lockout',
      s1Name: '> SYSTEM_LOCKOUT',
      s1Short: 'LOCKOUT',
      s2Variant: 'kernel_panic',
      s2Name: '> kernel_panic',
      s2Short: 'PANIC',
    };
  }
  if (tier === 1) {
    return {
      tier,
      cost,
      s1Variant: 'cmd_meteor',
      s1Name: '> cmd_meteor',
      s1Short: 'METEOR',
      s2Variant: 'ctrl_z_rewind',
      s2Name: '> ctrl_z_rewind',
      s2Short: 'CTRL+Z',
    };
  }
  return {
    tier,
    cost,
    s1Variant: 'thread_slash',
    s1Name: '> thread_slash',
    s1Short: 'T-SLASH',
    s2Variant: 'pulse_wave',
    s2Name: '> pulse_wave',
    s2Short: 'PULSE',
  };
}

export const FIGHTER_LIST: FighterProfile[] = [
  FIGHTER_ROSTER.crimson,
  FIGHTER_ROSTER.azure,
  FIGHTER_ROSTER.void,
  FIGHTER_ROSTER.tdl,
  FIGHTER_ROSTER.admin,
  FIGHTER_ROSTER.american,
  FIGHTER_ROSTER.strength,
  FIGHTER_ROSTER.realman,
  FIGHTER_ROSTER.physicist,
  FIGHTER_ROSTER.scp097,
];

export function getFighterProfile(id: FighterId): FighterProfile {
  return FIGHTER_ROSTER[id] ?? FIGHTER_ROSTER.crimson;
}

export function getTrainingSkillOptions(fighterId: FighterId): TrainingForcedSkillOption[] {
  if (fighterId === 'scp097') return [];
  const profile = getFighterProfile(fighterId);
  if (fighterId === 'admin') {
    return [
      {
        id: 'base_m1',
        label: 'Base M1 · 4-Hit System Strike',
        category: 'base',
        slot: 'm1',
        requiresAwakening: false,
      },
      {
        id: 'admin_base_t0_s1',
        label: 'Base S1 [0■] · > gravity_box',
        category: 'base',
        slot: 'skill1',
        requiresAwakening: false,
        requiredAdminBlocks: 0,
      },
      {
        id: 'admin_base_t0_s2',
        label: 'Base S2 [0■] · > firewall',
        category: 'base',
        slot: 'skill2',
        requiresAwakening: false,
        requiredAdminBlocks: 0,
      },
      {
        id: 'admin_base_t1_s1',
        label: 'Base S1 [2■] · > cursor_slingshot',
        category: 'base',
        slot: 'skill1',
        requiresAwakening: false,
        requiredAdminBlocks: 2,
      },
      {
        id: 'admin_base_t1_s2',
        label: 'Base S2 [2■] · > popup_crush',
        category: 'base',
        slot: 'skill2',
        requiresAwakening: false,
        requiredAdminBlocks: 2,
      },
      {
        id: 'admin_base_t2_s1',
        label: 'Base S1 [4■] · > zero_day_blitz',
        category: 'base',
        slot: 'skill1',
        requiresAwakening: false,
        requiredAdminBlocks: 4,
      },
      {
        id: 'admin_base_t2_s2',
        label: 'Base S2 [4■] · > task_terminate',
        category: 'base',
        slot: 'skill2',
        requiresAwakening: false,
        requiredAdminBlocks: 4,
      },
      {
        id: 'awaken_cutscene',
        label: 'Awakening · SUDO ROOT ACCESS',
        category: 'awaken',
        slot: 'ultimate',
        requiresAwakening: false,
      },
      {
        id: 'admin_awk_t0_s1',
        label: 'Awakened S1 [0■] · > thread_slash',
        category: 'awakened',
        slot: 'skill1',
        requiresAwakening: true,
        requiredAdminBlocks: 0,
      },
      {
        id: 'admin_awk_t0_s2',
        label: 'Awakened S2 [0■] · > pulse_wave',
        category: 'awakened',
        slot: 'skill2',
        requiresAwakening: true,
        requiredAdminBlocks: 0,
      },
      {
        id: 'admin_awk_t1_s1',
        label: 'Awakened S1 [2■] · > cmd_meteor',
        category: 'awakened',
        slot: 'skill1',
        requiresAwakening: true,
        requiredAdminBlocks: 2,
      },
      {
        id: 'admin_awk_t1_s2',
        label: 'Awakened S2 [2■] · > ctrl_z_rewind',
        category: 'awakened',
        slot: 'skill2',
        requiresAwakening: true,
        requiredAdminBlocks: 2,
      },
      {
        id: 'admin_awk_t2_s1',
        label: 'Awakened S1 [4■] · > SYSTEM_LOCKOUT',
        category: 'awakened',
        slot: 'skill1',
        requiresAwakening: true,
        requiredAdminBlocks: 4,
      },
      {
        id: 'admin_awk_t2_s2',
        label: 'Awakened S2 [4■] · > kernel_panic',
        category: 'awakened',
        slot: 'skill2',
        requiresAwakening: true,
        requiredAdminBlocks: 4,
      },
    ];
  }

  if (fighterId === 'realman') {
    return [
      {
        id: 'base_m1',
        label: 'Base M1 · 4-Hit Celebrity Martial Combo',
        category: 'base',
        slot: 'm1',
        requiresAwakening: false,
      },
      {
        id: 'realman_comb',
        label: 'Sub-Skill [R] · > SLICK BACK (2.0s Comb)',
        category: 'subskill',
        slot: 'subskill',
        requiresAwakening: false,
      },
      {
        id: 'realman_base_s1',
        label: 'Base S1 · > FLASH GLARE (8s CD)',
        category: 'base',
        slot: 'skill1',
        requiresAwakening: false,
        requiresFreshHair: false,
      },
      {
        id: 'realman_base_s2',
        label: 'Base S2 · > SELFIE BEATDOWN (8s CD)',
        category: 'base',
        slot: 'skill2',
        requiresAwakening: false,
        requiresFreshHair: false,
      },
      {
        id: 'realman_chain_base_12',
        label: 'Base Chain [1+2] · > PAPARAZZI AIR COMBO (16s CD)',
        category: 'chain',
        slot: 'skill2',
        requiresAwakening: false,
        requiresFreshHair: false,
        chainMode: 'base_12',
      },
      {
        id: 'realman_chain_base_21',
        label: 'Base Chain [2+1] · > LAMBORGHINI HIT & RUN (16s CD)',
        category: 'chain',
        slot: 'skill1',
        requiresAwakening: false,
        requiresFreshHair: false,
        chainMode: 'base_21',
      },
      {
        id: 'realman_fresh_s1',
        label: 'Base S1 [FRESH] · > PAPARAZZI BARRAGE (15s CD)',
        category: 'base',
        slot: 'skill1',
        requiresAwakening: false,
        requiresFreshHair: true,
      },
      {
        id: 'realman_fresh_s2',
        label: 'Base S2 [FRESH] · > UNTOUCHABLE AURA WALK (15s CD)',
        category: 'base',
        slot: 'skill2',
        requiresAwakening: false,
        requiresFreshHair: true,
      },
      {
        id: 'awaken_cutscene',
        label: 'Awakening · RED-CARPET PREMIERE',
        category: 'awaken',
        slot: 'ultimate',
        requiresAwakening: false,
      },
      {
        id: 'realman_awk_s1',
        label: 'Ult S1 · > LAMBO & FAN STAMPEDE (Unblockable)',
        category: 'awakened',
        slot: 'skill1',
        requiresAwakening: true,
        requiresFreshHair: false,
      },
      {
        id: 'realman_awk_s2',
        label: 'Ult S2 · > CANCELLED ON "Z"',
        category: 'awakened',
        slot: 'skill2',
        requiresAwakening: true,
        requiresFreshHair: false,
      },
      {
        id: 'realman_awk_fresh_s1',
        label: 'Ult S1 [FRESH] · > FAN DOGPILE COUNTER (15s CD)',
        category: 'awakened',
        slot: 'skill1',
        requiresAwakening: true,
        requiresFreshHair: true,
      },
      {
        id: 'realman_awk_fresh_s2',
        label: 'Ult S2 [FRESH] · > DARK WEB BOUNTY ON "Z" (15s CD)',
        category: 'awakened',
        slot: 'skill2',
        requiresAwakening: true,
        requiresFreshHair: true,
      },
    ];
  }

  if (fighterId === 'physicist') {
    return [
      {
        id: 'base_m1',
        label: 'Base M1 · 4-Hit Physics Formula Strikes',
        category: 'base',
        slot: 'm1',
        requiresAwakening: false,
      },
      {
        id: 'physicist_base_s1',
        label: 'Base S1 · > GRAVITY SNAP & WARP PUNCH (8.0s · Blockable)',
        category: 'base',
        slot: 'skill1',
        requiresAwakening: false,
      },
      {
        id: 'physicist_base_s2',
        label: 'Base S2 · > VECTOR OVERDRIVE (8.0s · Double-Jump Dodgeable)',
        category: 'base',
        slot: 'skill2',
        requiresAwakening: false,
      },
      {
        id: 'awaken_cutscene',
        label: "Awakening · > NEWTON'S FALL (15.0s Cinematic)",
        category: 'awaken',
        slot: 'ultimate',
        requiresAwakening: false,
      },
      {
        id: 'physicist_ult_s1',
        label: 'Ult S1 · > SCHWARZSCHILD COLLAPSE (15.0s)',
        category: 'awakened',
        slot: 'skill1',
        requiresAwakening: true,
      },
      {
        id: 'physicist_ult_s2',
        label: 'Ult S2 · > RELATIVISTIC SHATTER (15.0s)',
        category: 'awakened',
        slot: 'skill2',
        requiresAwakening: true,
      },
      {
        id: 'physicist_ult_chain_12',
        label: 'Ult Chain [1+2] · > ABSOLUTE EVENT HORIZON (30.0s Finale)',
        category: 'chain',
        slot: 'skill2',
        requiresAwakening: true,
        chainMode: 'ult_12',
      },
    ];
  }

  if (fighterId === 'horse') {
    return [
      {
        id: 'base_m1',
        label: 'Base M1 · 4-Hit Quadruped Hoof Combo',
        category: 'base',
        slot: 'm1',
        requiresAwakening: false,
      },
      {
        id: 'horse_base_s1',
        label: 'Base S1 · > SUPER BOMB (Blockable)',
        category: 'base',
        slot: 'skill1',
        requiresAwakening: false,
      },
      {
        id: 'horse_base_s2',
        label: 'Base S2 · > CRATER POUNCE & FLIP',
        category: 'base',
        slot: 'skill2',
        requiresAwakening: false,
      },
      {
        id: 'horse_chain_base_12',
        label: 'Base Chain [1+2] · > LAXATIVE ERUPTION',
        category: 'chain',
        slot: 'skill2',
        requiresAwakening: false,
        chainMode: 'base_12',
      },
      {
        id: 'horse_chain_base_21',
        label: 'Base Chain [2+1] · > SKY-HIGH NUCLEAR FART',
        category: 'chain',
        slot: 'skill1',
        requiresAwakening: false,
        chainMode: 'base_21',
      },
      {
        id: 'awaken_cutscene',
        label: 'Awakening · THE REAL HORSE STANDS UP (15s)',
        category: 'awaken',
        slot: 'ultimate',
        requiresAwakening: false,
      },
      {
        id: 'horse_awk_m1',
        label: 'Awakened M1 · 4-Hit Apex Stallion Combo',
        category: 'awakened',
        slot: 'm1',
        requiresAwakening: true,
      },
      {
        id: 'horse_awk_s1',
        label: 'Ult S1 · > COWBOY RODEO (Unblockable)',
        category: 'awakened',
        slot: 'skill1',
        requiresAwakening: true,
      },
      {
        id: 'horse_awk_s2',
        label: 'Ult S2 · > HORSE DEVOLUTION (20s Curse)',
        category: 'awakened',
        slot: 'skill2',
        requiresAwakening: true,
      },
      {
        id: 'horse_chain_awk_12',
        label: 'Ult Chain [1+2] · > KAMIKAZE HORSE MISSILE',
        category: 'chain',
        slot: 'skill2',
        requiresAwakening: true,
        chainMode: 'awk_12',
      },
      {
        id: 'horse_chain_awk_21',
        label: 'Ult Chain [2+1] · > TURBO RODEO',
        category: 'chain',
        slot: 'skill1',
        requiresAwakening: true,
        chainMode: 'awk_21',
      },
    ];
  }

  return [
    {
      id: 'base_m1',
      label: `Base M1 · ${profile.skills.comboName}`,
      category: 'base',
      slot: 'm1',
      requiresAwakening: false,
    },
    {
      id: 'base_s1',
      label: `Base S1 · ${profile.skills.skill1Name}`,
      category: 'base',
      slot: 'skill1',
      requiresAwakening: false,
    },
    {
      id: 'base_s2',
      label: `Base S2 · ${profile.skills.skill2Name}`,
      category: 'base',
      slot: 'skill2',
      requiresAwakening: false,
    },
    {
      id: 'awaken_cutscene',
      label: `Awakening · ${profile.awakening.title}`,
      category: 'awaken',
      slot: 'ultimate',
      requiresAwakening: false,
    },
    {
      id: 'awakened_s1',
      label: `Awakened S1 · ${profile.awakening.skill1Name}`,
      category: 'awakened',
      slot: 'skill1',
      requiresAwakening: true,
    },
    {
      id: 'awakened_s2',
      label: `Awakened S2 · ${profile.awakening.skill2Name}`,
      category: 'awakened',
      slot: 'skill2',
      requiresAwakening: true,
    },
  ];
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface ScarfNode {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
}

export interface SkeletonPose {
  hip: Vec2;
  spine: Vec2;
  neck: Vec2;
  head: Vec2;
  shoulderL: Vec2;
  elbowL: Vec2;
  handL: Vec2;
  shoulderR: Vec2;
  elbowR: Vec2;
  handR: Vec2;
  kneeL: Vec2;
  footL: Vec2;
  kneeR: Vec2;
  footR: Vec2;
  swordBase: Vec2;
  swordTip: Vec2;
  offhandBase: Vec2;
  offhandTip: Vec2;
  hasSword: boolean;
  weaponStyle: WeaponStyle;
}

export interface QuadrupedLegPose {
  hip: Vec2;
  knee: Vec2;
  ankle: Vec2;
  hoof: Vec2;
}

export interface QuadrupedPose {
  hip: Vec2;
  spine: Vec2;
  chest: Vec2;
  neckBase: Vec2;
  head: Vec2;
  muzzle: Vec2;
  earL: Vec2;
  earR: Vec2;
  frontLeft: QuadrupedLegPose;
  frontRight: QuadrupedLegPose;
  backLeft: QuadrupedLegPose;
  backRight: QuadrupedLegPose;
  tailBase: Vec2;
  tailMid: Vec2;
  tailTip: Vec2;
  manePoints: Vec2[];
  facing: 1 | -1;
  eyeMood: 'normal' | 'angry' | 'strain' | 'smug' | 'shocked' | 'dizzy';
}

export interface FighterState {
  id: 'player' | 'dummy';
  slot: FighterSlot;
  isDummy: boolean;
  fighterId: FighterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  jumpsLeft: number;
  coyoteTimer: number;
  hp: number;
  maxHp: number;
  ghostHp: number;
  energy: number;
  maxEnergy: number;
  action: FighterAction;
  actionTime: number;
  actionDuration: number;
  comboStep: 0 | 1 | 2 | 3 | 4;
  comboWindowTimer: number;
  recoveryTimer: number;
  finisherRecoveryActive: boolean;
  hitApplied: boolean;
  strikeLungeApplied: boolean;
  attackSeqId: number;
  hitstunTimer: number;
  guardStamina: number;
  maxGuardStamina: number;
  guardCooldown: number;
  guardBrokenTimer: number;
  hitFlashTimer: number;
  hitFlashCrimsonTimer: number;
  blockFlashTimer: number;
  parryWindowTimer: number;
  parryFlashTimer: number;
  staggerTimer: number;
  invulnTimer: number;
  dashCooldown: number;
  skill1Cooldown: number;
  skill2Cooldown: number;
  gaitPhase: number;
  leanAngle: number;
  squashX: number;
  squashY: number;
  tumbleAngle: number;
  airFlipAngle: number;
  isDoubleJumping: boolean;
  recoilStrength: number;
  recoilDir: 1 | -1;
  ragdollSpinVel: number;
  wallSplatCooldown: number;
  healDelayTimer: number;
  isHealing: boolean;
  // Per-fighter combat sub-timers (symmetric for Player & Bot)
  jumpBufferTimer: number;
  attackBufferTimer: number;
  dashBufferTimer: number;
  dashBurstLaunched: boolean;
  diveKickLaunched: boolean;
  afterimageSpawnTimer: number;
  ultSlashesFired: number;
  ultSlashTimer: number;
  ultFinisherDone: boolean;
  ultCenterX: number;
  ultCenterY: number;
  // Phase 5 & 6 Awakening Mode State
  awakeningTimer: number;
  awakeningDashStep: number;
  barrageShotsLeft: number;
  barrageTimer: number;
  suspendedTimer: number;
  // Phase 7: The Dark Lord (TDL) Corruption, Glitch-Step & Vira-Core State
  corruptionStacks: number;
  corruptionTimer: number;
  corruptionTickTimer: number;
  glitchStepsLeft: number;
  glitchStepTimer: number;
  glitchStepXFlashDone: boolean;
  cataclysmBeamFired: boolean;
  // Reworked Void Reaper Status & Shadow Dash Telegraph State
  slowTimer: number;
  shadowDashTargetX: number;
  // Phase 8/9: The Admin (Terminal Tactician) 4-Block Memory Gauge & 12-Skill State
  lockoutWindowTimer: number;
  skillLockoutTimer: number;
  adminLockoutDashActive: boolean;
  adminRmBeamFired: boolean;
  adminTerminalLog: string;
  adminTerminalFlash: number;
  adminSpikeEnergyAwarded: number;
  adminBlocks: number;
  adminM1Charge: number;
  adminActiveSkill: AdminSkillVariant;
  adminFirewallTimer: number;
  adminFirewallTriggered: boolean;
  adminFloatTimer: number;
  adminSaveStateActive: boolean;
  adminSaveStateX: number;
  adminSaveStateY: number;
  adminSaveStateFacing: 1 | -1;
  adminSaveStateTimer: number;
  adminBlinkStep: number;
  adminBlinkTimer: number;
  adminHammerImpactDone: boolean;
  adminCursorStrikeTimer: number;
  // Phase 10: The American (Liberty Brawler -> Democracy Overdrive) Grounded Kinematics & Weapon State
  americanSuplexPhase: 'none' | 'rush' | 'lift' | 'slam';
  americanSuplexTimer: number;
  americanMinigunSpin: number;
  americanMinigunSpeed: number;
  americanCallInTimer: number;
  americanCallInKind: 'none' | 'airstrike' | 'nuke';
  americanShieldOut: boolean;
  americanHomeRunTrailTimer: number;
  // Phase 11: Super Strength (Apex Brawler -> Adrenaline Overdrive) Grounded Kinematics & Super Armor State
  superArmorTimer: number;
  strengthPhase:
    | 'none'
    | 'knee_crouch'
    | 'knee_sprint'
    | 'knee_impact'
    | 'knee_recover'
    | 'dozer_brace'
    | 'dozer_charge'
    | 'dozer_uppercut'
    | 'ragdoll_sprint'
    | 'ragdoll_slam'
    | 'apex_coil'
    | 'apex_sprint'
    | 'apex_kick'
    | 'apex_fist_coil'
    | 'apex_impact';
  strengthTimer: number;
  strengthAdrenalineLevel: number;
  strengthHeavyGravity: boolean;
  strengthKneeSlamPending: boolean;
  // Phase 14: Real Man Rebuild (A-List Celebrity Martial Artist -> Unbothered GigaChad)
  useFighterRig?: boolean;
  realManFreshHair: boolean;
  realManCombTimer: number;
  realManCombArmorUsed: boolean;
  realManChainOpener: RealManChainOpener;
  realManChainTimer: number;
  realManCounterArmed: boolean;
  realManSunglassesOff: boolean;
  realManPhoneInHand: boolean;
  realManSmokeVanished: boolean;
  realManPeaceSign: boolean;
  realManGlarePull: boolean;
  // Celebrity debuffs & stuns applied to targets
  flashGlareStunTimer: number;
  flashGlareSourceSlot: FighterSlot | null;
  auraWalkDebuffTimer: number;
  cancelledZDebuffTimer: number;
  crowdDogpileTimer: number;
  /** Grounded face-down prone pin timer during Crimson Heavenly Impale pin_hold */
  crimsonPinnedTimer: number;
  /** Crimson Rework Package C: Awakened S1 4-Clone Aerial Ambush state machine */
  crimsonUltS1Phase: 'none' | 'windup' | 'lunge' | 'kick_launch' | 'leap_slash' | 'vanish_pan' | 'clones_rush' | 'final_xoet';
  crimsonUltS1Timer: number;
  crimsonUltS1Hidden: boolean;
  crimsonUltS1TargetX: number;
  crimsonUltS1TargetY: number;
  crimsonWallExecPhase: CrimsonWallExecPhase;
  crimsonWallExecTimer: number;
  crimsonWallPinTimer: number;
  crimsonWallVictimPose: CrimsonWallVictimPose;
  azureBaseS2Phase: 'none' | 'startup' | 'air_rise' | 'apex_hang' | 'descend_strike' | 'recovery';
  azureBaseS2Timer: number;
  azureUltS1Phase: AzureUltS1Phase;
  azureUltS1Timer: number;
  azureUltS2Phase: AzureUltS2Phase;
  azureUltS2Timer: number;
  crimsonKatanaThrown: boolean;
  realManPhase:
    | 'none'
    | 'comb'
    | 'flash_glare_windup'
    | 'flash_glare_beam'
    | 'selfie_throw'
    | 'selfie_dash'
    | 'selfie_punch'
    | 'selfie_snap'
    | 'selfie_flurry'
    | 'selfie_kick'
    | 'air_flick'
    | 'air_flash1'
    | 'air_kickup'
    | 'air_flash2'
    | 'air_catch_uppercut'
    | 'lambo_glare'
    | 'lambo_vanish'
    | 'lambo_ram'
    | 'lambo_exit'
    | 'paparazzi_pose'
    | 'paparazzi_barrage'
    | 'aura_walk_stance'
    | 'aura_walk_stride'
    | 'stampede_summon'
    | 'stampede_drive'
    | 'stampede_return'
    | 'stampede_exit'
    | 'z_photo'
    | 'z_feed'
    | 'z_sniper_slowmo'
    | 'z_sniper_boom'
    | 'dogpile_stance'
    | 'dogpile_parry'
    | 'dogpile_mob';
  realManTimer: number;
  realManFlurryHits: number;
  // Fighter #9: Horse (Feral Quadruped -> Bipedal Gangster Stallion) & Universal Devolution State
  // Fighter #1: Crimson Swordsman Air Special (S2 -> S1 within 0.5s mid-air)
  crimsonSpecialPhase: CrimsonSpecialPhase;
  crimsonSpecialTimer: number;
  crimsonAirComboWindow: number;
  crimsonSpecialCooldown: number;
  horsePhase: HorsePhase;
  horseTimer: number;
  horseChainWindow: HorseChainWindow;
  horseChainTimer: number;
  horseWhipTickTimer: number;
  horseWhipSwingTimer: number;
  horseWhipHits: number;
  horseGasTickTimer: number;
  horseBottleVisible: boolean;
  horseWhipVisible: boolean;
  horseSunglassesOn: boolean;
  horseGlintTimer: number;
  horseSomersaultAngle: number;
  horseSpinAngle: number;
  horseRearTowardsOpp: boolean;
  gaggingStunTimer: number;
  mudSlowTimer: number;
  horseDevolutionTimer: number;
  horseRamCooldown: number;
  physicistSkillTag?: 'none' | 'base_s1' | 'base_s2' | 'ult_s1' | 'ult_s2' | 'ult_chain_12' | 'awakening';
  physicistPhase?: string;
  physicistPhaseTime?: number;
  physicistHitActive?: boolean;
  rodeoMountedBy: FighterSlot | null;
  rodeoWallCrashCooldown: number;
  rodeoIsTurbo: boolean;
  kamikazeChargeActive: boolean;
  kamikazeOwnerSlot: FighterSlot | null;
  kamikazeCrashDone: boolean;
  scarf: ScarfNode[];
}

export interface InputState {
  moveX: number; // -1..1
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  attackJustPressed: boolean;
  dashJustPressed: boolean;
  blockHeld: boolean;
  blockJustPressed: boolean;
  subSkillJustPressed: boolean;
  skill1JustPressed: boolean;
  skill2JustPressed: boolean;
  ultimateJustPressed: boolean;
}

export interface SlashArcVfx {
  active: boolean;
  x: number;
  y: number;
  facing: 1 | -1;
  radius: number;
  startAngle: number;
  endAngle: number;
  thickness: number;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
  tilt: number;
  kind: 'arc' | 'line';
  x2: number;
  y2: number;
}

export interface SmearWedgeVfx {
  active: boolean;
  p0x: number;
  p0y: number;
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
  p3x: number;
  p3y: number;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
}

export interface KineticConeVfx {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
}

export interface ProjectileVfx {
  active: boolean;
  owner: FighterSlot;
  kind: 'palm' | 'crimson_crescent' | 'dragon_head' | 'azure_dragon_punch' | 'shadow_spear' | 'plasma_meteor' | 'code_crescent';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  height: number;
  facing: 1 | -1;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
  hitApplied: boolean;
  piercing: boolean;
  damage: number;
  isFinisher?: boolean;
}

export interface VoidRiftVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  angle: number;
  life: number;
  maxLife: number;
  chargeTime: number;
  fired: boolean;
  damage: number;
}

export interface FallingBladeVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  vy: number;
  delay: number;
  angle: number;
  length: number;
  color: string;
  coreColor: string;
  hitApplied: boolean;
  impacted: boolean;
  impactLife: number;
  damage: number;
}

export interface VortexVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  pullStrength: number;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
  tickTimer: number;
  isEclipse: boolean;
  isSingularity: boolean;
  suspendTarget: boolean;
  damagePerTick: number;
  rotation: number;
}

export interface VirabotSpiderVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: 'scuttle' | 'latch' | 'detonate';
  latchOffsetX: number;
  latchOffsetY: number;
  latchTimer: number;
  legPhase: number;
  life: number;
  maxLife: number;
  damage: number;
  hopCooldown: number;
}

export interface EnergyBeamVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  facing: 1 | -1;
  length: number;
  thickness: number;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
  tickTimer: number;
  isViraCore: boolean;
  isAdminBeam?: boolean;
  scorchTimer: number;
}

export interface AdminSpikeVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  width: number;
  maxHeight: number;
  delay: number;
  life: number;
  maxLife: number;
  hitApplied: boolean;
  erupted: boolean;
  damage: number;
}

export interface AdminTagVfx {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind:
    | 'code_burst'
    | 'hitbox_rect'
    | 'enter_key'
    | 'cmd_tag'
    | 'scanline_arc'
    | 'binary_mote'
    | 'forbidden_403'
    | 'end_task_hammer';
  text: string;
  color: string;
  width: number;
  height: number;
  facing: 1 | -1;
  life: number;
  maxLife: number;
}

export interface AdminGravityZoneVfx {
  active: boolean;
  owner: FighterSlot;
  phase: 'cube' | 'field';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  floatCooldown: number;
  energyAwarded: boolean;
}

export interface AdminCursorTetherVfx {
  active: boolean;
  owner: FighterSlot;
  startX: number;
  startY: number;
  tipX: number;
  tipY: number;
  vx: number;
  facing: 1 | -1;
  state: 'extend' | 'reel' | 'miss';
  life: number;
  maxLife: number;
  hitApplied: boolean;
  kneeApplied: boolean;
}

export interface AdminPopupCrushVfx {
  active: boolean;
  owner: FighterSlot;
  centerX: number;
  centerY: number;
  gap: number;
  maxGap: number;
  phase: 'open' | 'slam' | 'shatter';
  life: number;
  maxLife: number;
  hitApplied: boolean;
}

export interface AdminLaserTriangleVfx {
  active: boolean;
  owner: FighterSlot;
  p0x: number;
  p0y: number;
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
  visibleEdges: number;
  life: number;
  maxLife: number;
  detonated: boolean;
  damage: number;
}

export interface AdminTerminalPortalVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  delay: number;
  fired: boolean;
  life: number;
  maxLife: number;
  beamLife: number;
  hitApplied: boolean;
  damage: number;
}

export interface AdminKernelPanicState {
  active: boolean;
  attackerSlot: FighterSlot;
  victimSlot: FighterSlot;
  x: number;
  y: number;
  timer: number;
  duration: number;
  errorFlashTimer: number;
  errorFlashDone: boolean;
  beamFired: boolean;
  beamLife: number;
  tickTimer: number;
}

export interface LockoutGrabState {
  active: boolean;
  attackerSlot: FighterSlot;
  victimSlot: FighterSlot;
  victimFighterId: FighterId;
  victimIsDummy: boolean;
  timer: number;
  duration: number;
  centerX: number;
  centerY: number;
  facing: 1 | -1;
  lockedRowsCount: number;
  lockedStampDone: boolean;
  kickDone: boolean;
}

export interface AmericanSuplexGrabState {
  active: boolean;
  attackerSlot: FighterSlot;
  victimSlot: FighterSlot;
  timer: number;
  duration: number;
  startX: number;
  startY: number;
  facing: 1 | -1;
  slammed: boolean;
}

export interface AmericanShieldVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  vx: number;
  vy: number;
  startX: number;
  startY: number;
  facing: 1 | -1;
  phase: 'outbound' | 'arc_return';
  spinAngle: number;
  life: number;
  maxLife: number;
  hitOutbound: boolean;
  hitReturn: boolean;
  deflectedCount: number;
  trail: Vec2[];
}

export interface AmericanCasingVfx {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  life: number;
  maxLife: number;
  bounces: number;
}

export interface AmericanSuplexCraterVfx {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  seed: number;
}

export interface AmericanJetVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  delay: number;
  life: number;
  maxLife: number;
  lane: number;
}

export interface AmericanBombPlumeVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  vy: number;
  delay: number;
  detonated: boolean;
  life: number;
  maxLife: number;
  hitApplied: boolean;
  seed: number;
}

export interface AmericanNukeVfx {
  active: boolean;
  owner: FighterSlot;
  targetX: number;
  missileX: number;
  missileY: number;
  missileVy: number;
  delay: number;
  detonated: boolean;
  life: number;
  maxLife: number;
  hitApplied: boolean;
  shockwaveRadius: number;
}

export interface AmericanFireworkVfx {
  active: boolean;
  x: number;
  y: number;
  targetY: number;
  vy: number;
  burst: boolean;
  burstTime: number;
  life: number;
  maxLife: number;
  color: string;
  secondaryColor: string;
  seed: number;
}

export interface StrengthXRayOverlayState {
  active: boolean;
  kind:
    | 'none'
    | 'knee_skull_rib'
    | 'heart_adrenaline'
    | 'ragdoll_crack'
    | 'apex_ribs'
    | 'apex_skull'
    | 'flick_skull';
  targetSlot: FighterSlot;
  x: number;
  y: number;
  impactX: number;
  impactY: number;
  fractureAngle: number;
  facing: 1 | -1;
  progress: number;
  life: number;
  maxLife: number;
  intensity: number;
}

export interface RealManGlassesDiscVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  vx: number;
  vy: number;
  startX: number;
  startY: number;
  facing: 1 | -1;
  angle: number;
  mode: 'throw' | 'sky_flick';
  inFlight: boolean;
  empoweredLambo: boolean;
  resolved: boolean;
  life: number;
  maxLife: number;
}

export interface RealManLamboVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  wheelAngle: number;
  doorOpen: number;
  headlights: number;
  phase: 'ram' | 'stampede_out' | 'stampede_in' | 'parked';
  timer: number;
  duration: number;
  ramHitDone: boolean;
}

export interface RealManFanAgentVfx {
  active: boolean;
  owner: FighterSlot;
  role: 'paparazzi' | 'red_carpet_l' | 'red_carpet_r' | 'stampede' | 'dogpile';
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  stridePhase: number;
  prop: 'dslr' | 'tripod' | 'phone' | 'none';
  flashTimer: number;
  hitDone: boolean;
  life: number;
  maxLife: number;
  scale: number;
}

export function getRealManFanLensPos(
  fn: RealManFanAgentVfx,
  worldTime: number
): { x: number; y: number } {
  const s = fn.scale;
  const f = fn.facing;
  const isMoving = Math.abs(fn.vx) > 25;
  const bob = isMoving
    ? Math.abs(Math.cos(fn.stridePhase)) * 3.2
    : Math.sin(worldTime * 5 + fn.x * 0.04) * 1.1;
  const lean = isMoving ? f * 7.5 : f * 2.0;
  const neckY = -66;
  if (fn.prop === 'tripod') {
    return {
      x: fn.x + (lean + f * 32.5) * s,
      y: fn.y - bob + (neckY + 1.5) * s,
    };
  }
  const handX = lean + f * 16;
  const handY = fn.prop === 'phone' ? neckY - 8 : neckY + 1;
  return {
    x: fn.x + (handX + f * 10.5) * s,
    y: fn.y - bob + (handY - 0.5) * s,
  };
}

export type RealManZCutscenePhase =
  | 'feed_scroll'
  | 'cursor_tap'
  | 'comment_scroll'
  | 'slowmo_bounty'
  | 'arena_backlash'
  | 'sniper_sweep'
  | 'sniper_boom';

export interface RealManZFeedState {
  active: boolean;
  fullscreenActive: boolean;
  phase: RealManZCutscenePhase;
  phaseTimer: number;
  owner: FighterSlot;
  victimSlot: FighterSlot;
  victimFighterId: FighterId;
  timer: number;
  duration: number;
  isSniperEnhanced: boolean;
  scrollProgress: number;
  slowMoActive: boolean;
  laserLockActive: boolean;
  laserLockTimer: number;
  laserSweepProgress: number;
  backlashWaveProgress: number;
  shotFired: boolean;
  debuffApplied: boolean;
  heartbeatCount: number;
  targetHeadX: number;
  targetHeadY: number;
}

export interface RealManCameraFlashState {
  active: boolean;
  timer: number;
  maxTimer: number;
  style: 'viewfinder' | 'full_white' | 'red_carpet';
  label: string;
}

export interface RealManGlareConeVfx {
  active: boolean;
  kind: 'glare' | 'paparazzi';
  owner: FighterSlot;
  fanIndex: number;
  x: number;
  y: number;
  facing: 1 | -1;
  range: number;
  wavefront: number;
  beamAngle: number;
  hitApplied: boolean;
  isFirst: boolean;
  isFinisher: boolean;
  life: number;
  maxLife: number;
}

export interface HorseGasCloudVfx {
  active: boolean;
  owner: FighterSlot;
  kind: 'super_bomb' | 'laxative' | 'nuke_column';
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  hitCount: number;
  tickTimer: number;
}

export interface HorseMudProjectileVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  spin: number;
  spinVel: number;
  life: number;
  maxLife: number;
  hitApplied: boolean;
}

export interface HorseWhipArcVfx {
  active: boolean;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface HorseNeighWaveVfx {
  active: boolean;
  owner: FighterSlot;
  x: number;
  y: number;
  facing: 1 | -1;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface HorseSplatDecal {
  active: boolean;
  spawnSeq: number;
  surface: 'floor' | 'wall';
  x: number;
  y: number;
  rx: number;
  ry: number;
  seed: number;
  life: number;
  maxLife: number;
  fadeOutTimer: number;
}

export interface StrengthAirTearVfx {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  length: number;
  jaggedSeed: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface StrengthKneeGrabState {
  active: boolean;
  attackerSlot: FighterSlot;
  victimSlot: FighterSlot;
  facing: 1 | -1;
  timer: number;
  duration: number;
  startX: number;
  kneeHitDone: boolean;
  launchDone: boolean;
}

export interface StrengthBulldozerState {
  active: boolean;
  attackerSlot: FighterSlot;
  victimSlot: FighterSlot;
  facing: 1 | -1;
  timer: number;
  duration: number;
  latched: boolean;
  uppercutDone: boolean;
}

export interface StrengthRagdollState {
  active: boolean;
  attackerSlot: FighterSlot;
  victimSlot: FighterSlot;
  facing: 1 | -1;
  timer: number;
  duration: number;
  startX: number;
  slamsDone: number;
  hurlDone: boolean;
}

export interface StrengthDevastationState {
  active: boolean;
  attackerSlot: FighterSlot;
  victimSlot: FighterSlot;
  facing: 1 | -1;
  timer: number;
  duration: number;
  anchorX: number;
  kickHitDone: boolean;
  airTearSpawned: boolean;
  impactFramesFired: number;
  skullHitDone: boolean;
}

export interface SparkParticle {
  active: boolean;
  spawnSeq: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  drag: number;
  gravity: number;
  streak: number;
}

export interface BloodDropletVfx {
  active: boolean;
  spawnSeq: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  canWallStain: boolean;
}

export interface BloodMistVfx {
  active: boolean;
  spawnSeq: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
}

export interface BloodStainDecal {
  active: boolean;
  spawnSeq: number;
  surface: 'floor' | 'wall';
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  color: string;
  life: number;
  maxLife: number;
  dropletCount: number;
  seed: number;
}

export interface RockDebrisVfx {
  active: boolean;
  spawnSeq: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  size: number;
  sides: number;
  life: number;
  maxLife: number;
  glowing: boolean;
}

export interface StoneCrackDecal {
  active: boolean;
  spawnSeq: number;
  fadeOutTimer: number;
  surface: 'floor' | 'wall';
  x: number;
  y: number;
  scale: number;
  molten: boolean;
  seed: number;
  dir: 1 | -1;
}

export interface MoltenScarDecal {
  active: boolean;
  spawnSeq: number;
  fadeOutTimer: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  kind: 'ground' | 'air';
  age: number;
}

export interface CrackleBoltVfx {
  active: boolean;
  spawnSeq: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
  seed: number;
}

export interface ShockwaveVfx {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
  ovalY: number;
  distortion: boolean;
}

export type ArenaStageId = 'dojo' | 'pagoda' | 'lava';

export interface ArenaStageMeta {
  id: ArenaStageId;
  name: string;
  shortName: string;
  subtitle: string;
  accent: string;
  bgHex: string;
}

export const ARENA_STAGES: readonly ArenaStageMeta[] = [
  {
    id: 'dojo',
    name: 'Twilight Ink Dojo',
    shortName: 'INK DOJO',
    subtitle: 'Misty Sumi-e Sanctuary',
    accent: '#94A3B8',
    bgHex: '#182030',
  },
  {
    id: 'pagoda',
    name: 'Rainy Pagoda Night',
    shortName: 'PAGODA RAIN',
    subtitle: 'Storm & Paper Lanterns',
    accent: '#F59E0B',
    bgHex: '#0F172A',
  },
  {
    id: 'lava',
    name: 'Volcanic Lava Chasm',
    shortName: 'LAVA CHASM',
    subtitle: 'Obsidian Bridge & Embers',
    accent: '#F97316',
    bgHex: '#1A0B0A',
  },
] as const;

export type FeedbackTier = 'small' | 'medium' | 'large';

export interface UserGamePrefs {
  shakeScale: number;
  reduceFlashing: boolean;
  musicVolume: number;
  sfxVolume: number;
  touchScale: number;
  touchOpacity: number;
  touchJoyOffsetX: number;
  touchJoyOffsetY: number;
  touchBtnOffsetX: number;
  touchBtnOffsetY: number;
}

export const DEFAULT_GAME_PREFS: UserGamePrefs = {
  shakeScale: 1,
  reduceFlashing: false,
  musicVolume: 0.55,
  sfxVolume: 0.85,
  touchScale: 1,
  touchOpacity: 0.9,
  touchJoyOffsetX: 0,
  touchJoyOffsetY: 0,
  touchBtnOffsetX: 0,
  touchBtnOffsetY: 0,
};

export interface ScreenRippleVfx {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  strength: number;
}

export interface GroundScorchDecal {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  hotColor: string;
}

export interface ImpactCoreVfx {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  scale: number;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
  seed: number;
  heavy: boolean;
}

export interface InkSmokeWispVfx {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  rotSpeed: number;
  stretch: number;
  life: number;
  maxLife: number;
  color: string;
  rimColor: string;
}

export interface FloorDustPuffVfx {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  stretchX: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface AfterimageVfx {
  active: boolean;
  pose: SkeletonPose;
  fighterId: FighterId;
  life: number;
  maxLife: number;
  tint: string;
}

export interface FloatingNumberVfx {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  tilt: number;
  isCrit: boolean;
  life: number;
  maxLife: number;
}

export interface SoundEvent {
  type:
    | 'swing_light'
    | 'swing_heavy'
    | 'hit_slash'
    | 'hit_heavy'
    | 'punch_light'
    | 'punch_heavy'
    | 'wind_blast'
    | 'meteor_slam'
    | 'energy_beam'
    | 'teleport'
    | 'vortex_pull'
    | 'eclipse_boom'
    | 'ui_select'
    | 'block_clang'
    | 'parry_clang'
    | 'guard_break'
    | 'ko_boom'
    | 'dash'
    | 'jump'
    | 'land'
    | 'stone_slam'
    | 'slowmo_boom'
    | 'skill1'
    | 'skill2'
    | 'ult_activate'
    | 'ult_slash'
    | 'ult_finish'
    | 'wall_exec_windup'
    | 'wall_exec_throw'
    | 'wall_exec_impale'
    | 'wall_exec_wall_slam'
    | 'wall_exec_blink_grab'
    | 'wall_exec_yank'
    | 'wall_exec_flame_ignite'
    | 'wall_exec_flame_cleave'
    | 'awaken_cutscene'
    | 'spirit_blade'
    | 'cutscene_riser'
    | 'crimson_lightning'
    | 'dragon_roar'
    | 'eclipse_snap'
    | 'glass_shatter'
    | 'magma_erupt'
    | 'dragon_fist_shot'
    | 'azure_leap_burst'
    | 'azure_dive_whoosh'
    | 'azure_meteor_impact'
    | 'azure_ult_charge'
    | 'azure_ult_stomp_shatter'
    | 'azure_dragon_summon'
    | 'azure_dragon_punch_fire'
    | 'azure_ult_dive_rend'
    | 'azure_ult_tornado_boom'
    | 'rift_open'
    | 'shadow_spear'
    | 'virabot_launch'
    | 'virabot_latch'
    | 'virabot_detonate'
    | 'plasma_fireball'
    | 'glitch_lightning'
    | 'lens_crack'
    | 'glitch_blink'
    | 'vira_cataclysm'
    | 'key_click'
    | 'digital_impact'
    | 'spike_erupt'
    | 'lockout_grab'
    | 'lockout_row_snap'
    | 'access_denied'
    | 'rm_beam_charge'
    | 'rm_beam_fire'
    | 'execute_slam'
    | 'block_charge'
    | 'firewall_counter'
    | 'gravity_hum'
    | 'cursor_zip'
    | 'popup_crush'
    | 'rewind_snap'
    | 'kernel_panic'
    | 'bat_crack'
    | 'shield_throw'
    | 'shield_clang'
    | 'suplex_slam'
    | 'eagle_screech'
    | 'firework_pop'
    | 'crate_impact'
    | 'steam_hiss'
    | 'minigun_spinup'
    | 'minigun_fire'
    | 'casing_clink'
    | 'jet_flyby'
    | 'carpet_bomb'
    | 'missile_whistle'
    | 'nuke_boom'
    | 'bone_crack'
    | 'heavy_thud'
    | 'sonic_punch'
    | 'heartbeat_thump'
    | 'adrenaline_roar'
    | 'neck_crack'
    | 'ground_drag'
    | 'ragdoll_slam'
    | 'air_tear'
    | 'apex_boom'
    | 'comb_ting'
    | 'sandal_slap'
    | 'sandal_whoosh'
    | 'plastic_shatter'
    | 'jaw_clang'
    | 'cringe_wink'
    | 'towel_crack'
    | 'bass_flex'
    | 'nokia_bonk'
    | 'tea_sip'
    | 'finger_catch'
    | 'one_inch_boom'
    | 'table_crash'
    | 'bro_flick'
    | 'chad_glint'
    | 'camera_shutter'
    | 'flash_glare'
    | 'lambo_rev'
    | 'lambo_drift'
    | 'phone_ping'
    | 'crowd_roar'
    | 'aura_step'
    | 'sniper_lock'
    | 'sniper_boom'
    | 'hoof_clop'
    | 'hoof_slam'
    | 'horse_neigh'
    | 'fart_strain'
    | 'fart_blast'
    | 'laxative_gulp'
    | 'mud_splat'
    | 'nuke_fart'
    | 'sunglasses_ting'
    | 'whip_crack'
    | 'devolve_curse'
    | 'kamikaze_boom'
    | 'physicist_snap'
    | 'gravity_pull'
    | 'black_hole_hum'
    | 'space_warp'
    | 'glass_shatter'
    | 'supersonic_boom'
    | 'sphere_detonate';
  intensity?: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  stageId: ArenaStageId;
  gameMode: GameMode;
  pvpRole: 'host' | 'guest' | null;
  botDifficulty: BotDifficulty;
  botFighterChoice: BotFighterChoice;
  fighterId: FighterId;
  opponentFighterId: FighterId;
  opponentIsDummy: boolean;
  playerHp: number;
  playerMaxHp: number;
  playerGhostHp: number;
  playerEnergy: number;
  playerMaxEnergy: number;
  playerBlocking: boolean;
  playerGuardStamina: number;
  playerMaxGuardStamina: number;
  playerGuardCooldown: number;
  playerGuardBroken: boolean;
  dummyHp: number;
  dummyMaxHp: number;
  dummyGhostHp: number;
  opponentEnergy: number;
  opponentMaxEnergy: number;
  opponentUltimateReady: boolean;
  opponentGuardStamina: number;
  opponentMaxGuardStamina: number;
  opponentGuardCooldown: number;
  opponentGuardBroken: boolean;
  dummyMode: DummyMode;
  dummyHealing: boolean;
  comboCount: number;
  comboDamage: number;
  comboPulse: number;
  botComboCount: number;
  botComboDamage: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  skill1Cooldown: number;
  skill1MaxCooldown: number;
  skill2Cooldown: number;
  skill2MaxCooldown: number;
  ultimateReady: boolean;
  ultimateActive: boolean;
  playerAwakeningTimer: number;
  opponentAwakeningTimer: number;
  awakeningMaxDuration: number;
  awakeningCutsceneActive: boolean;
  awakeningCutsceneStage: 0 | 1 | 2 | 3;
  awakeningCutsceneFighterId: FighterId | null;
  winner: 'player' | 'bot' | null;
  koBannerActive: boolean;
  playerMaxCombo: number;
  botMaxCombo: number;
  playerParries: number;
  botParries: number;
  // Package 5: BO3 Rounds, Arcade Tower, Endless Survival & Post-Match Stats
  bestOfRounds: 1 | 3;
  currentRound: number;
  playerRoundWins: number;
  opponentRoundWins: number;
  roundBannerText: string;
  arcadeStage: number;
  arcadeTotalStages: number;
  survivalWave: number;
  playerTotalDamage: number;
  playerGuardBreaks: number;
  matchElapsedSec: number;
  matchRank: MatchRank;
  // The Admin Terminal Tactician 4-Block Memory Gauge & Lockout Indicators
  playerLockoutReady: boolean;
  playerLockoutWindowTimer: number;
  playerSkillLockoutTimer: number;
  opponentSkillLockoutTimer: number;
  lockoutGrabActive: boolean;
  playerAdminBlocks: number;
  playerAdminM1Charge: number;
  playerAdminSaveStateTimer: number;
  opponentAdminBlocks: number;
  opponentAdminM1Charge: number;
  // Training Mode Admin Panel State
  trainingNoCooldown: boolean;
  trainingInfiniteAwakening: boolean;
  trainingP1GodMode: boolean;
  trainingDummyGodMode: boolean;
  trainingDummyFighterId: FighterId;
  trainingDummyBehavior: DummyBehavior;
  trainingForcedSkillId: string;
  trainingAutoLoop: boolean;
  trainingAutoLoopCountdown: number;
  trainingGameSpeed: GameSpeedOption;
  trainingShowHitboxes: boolean;
  // Real Man Fresh Hair, Comb, Skill Chaining & Celebrity Debuffs
  playerFreshHair: boolean;
  playerCombing: boolean;
  playerChainOpener: RealManChainOpener;
  playerChainTimer: number;
  playerAuraWalkDebuffTimer: number;
  playerCancelledZDebuffTimer: number;
  playerFlashStunTimer: number;
  opponentFreshHair: boolean;
  opponentCombing: boolean;
  opponentAuraWalkDebuffTimer: number;
  opponentCancelledZDebuffTimer: number;
  opponentFlashStunTimer: number;
  realManZCutsceneFullscreen: boolean;
  // Fighter #9 Horse Chain & Status Indicators
  playerHorseChainWindow: HorseChainWindow;
  playerHorseChainTimer: number;
  playerGaggingTimer: number;
  playerMudSlowTimer: number;
  playerHorseDevolutionTimer: number;
  playerHorseRamCooldown: number;
  opponentGaggingTimer: number;
  opponentMudSlowTimer: number;
  opponentHorseDevolutionTimer: number;
}

export const ARENA = {
  WIDTH: 1920,
  FLOOR_Y: 560,
  LEFT_WALL: 88,
  RIGHT_WALL: 1832,
  GRAVITY: 2150,
  FIXED_DT: 1 / 60,
} as const;

export const COMBAT_TUNING = {
  MOVE_SPEED: 445,
  AIR_ACCEL: 2450,
  GROUND_ACCEL: 3500,
  JUMP_VEL: -770,
  DOUBLE_JUMP_VEL: -700,
  DASH_SPEED: 1180,
  DASH_DURATION: 0.19,
  DASH_COOLDOWN: 0.55,
  SKILL1_COOLDOWN: 3.8,
  SKILL1_DURATION: 0.3,
  SKILL1_DAMAGE: 60,
  SKILL2_COOLDOWN: 4.4,
  SKILL2_DURATION: 0.36,
  SKILL2_DAMAGE: 52,
  AZURE_SKILL1_DAMAGE: 52,
  AZURE_SKILL2_DAMAGE: 56,
  // Void Reaper balanced tuning (Reworked directional Shadow Step + escapable Soul Pull)
  VOID_REACH_LIGHT: 146,
  VOID_REACH_FINISHER: 172,
  VOID_STARTUP_RATIO: 0.34,
  VOID_SKILL1_COOLDOWN: 5.6,
  VOID_SKILL1_DASH_DIST: 240,
  VOID_SKILL1_TELEGRAPH: 0.18,
  VOID_SKILL1_DAMAGE: 43,
  VOID_SKILL1_INVULN: 0.11,
  VOID_SKILL2_COOLDOWN: 7.6,
  VOID_PULL_RADIUS: 55,
  VOID_PULL_STRENGTH: 195,
  VOID_PULL_TICK_DAMAGE: 8,
  VOID_PULL_SLOW_DURATION: 0.45,
  VOID_PULL_SLOW_MULT: 0.76,
  // M1 Combo Pacing & Recovery Frames (160ms-190ms inter-hit recovery, 360ms finisher recovery)
  M1_INTER_HIT_RECOVERY: 0.175,
  M1_FINISHER_RECOVERY: 0.36,
  ATTACK_DAMAGES: [20, 24, 37] as const,
  ATTACK_DURATIONS: [0.27, 0.29, 0.4] as const,
  AZURE_ATTACK_DAMAGES: [14, 17, 21, 40] as const,
  AZURE_ATTACK_DURATIONS: [0.22, 0.23, 0.26, 0.38] as const,
  VOID_ATTACK_DAMAGES: [21, 25, 41] as const,
  VOID_ATTACK_DURATIONS: [0.32, 0.34, 0.45] as const,
  COMBO_WINDOW: 0.54,
  COMBO_DECAY: 2.5,
  // Strict Performance & Entity Budgets
  MAX_ACTIVE_PARTICLES: 120,
  MAX_PERSISTENT_DECALS: 30,
  DECAL_FADE_DURATION: 1.5,
  PARTICLE_SIZE_SCALE: 0.6,
  TRAIL_LIFE_MIN: 0.12,
  TRAIL_LIFE_MAX: 0.18,
  // Mandatory Hitstun Durations (>= 320ms light hitstun for guaranteed +130ms+ frame advantage)
  HITSTUN_LIGHT: 0.34,
  HITSTUN_MEDIUM: 0.38,
  HITSTUN_HEAVY: 0.44,
  M1_FRAME_ADVANTAGE_MIN: 0.165,
  // Peak-Extension Hitbox Window (never active during wind-up < 0.36)
  M1_PEAK_START: 0.38,
  M1_PEAK_END: 0.58,
  // Block, Timed Parry, Guard Stamina & Guard Break
  PARRY_WINDOW: 0.14,
  PARRY_STAGGER: 0.44,
  PARRY_ENERGY_GAIN: 8,
  BLOCK_DAMAGE_MULT: 0.2,
  GUARD_MAX_STAMINA: 100,
  GUARD_HOLD_DRAIN_PER_SEC: 10,
  GUARD_REGEN_PER_SEC: 24,
  GUARD_DROP_COOLDOWN: 1.2,
  GUARD_BREAK_STUN: 0.78,
  GUARD_COST_LIGHT: 18,
  GUARD_COST_HEAVY: 28,
  GUARD_COST_FINISHER: 36,
  // Humanized Bot Reaction (160ms-260ms human window), Threat Range Gate & Guard-Break Awareness
  BOT_REACTION_MIN: 0.16,
  BOT_REACTION_MAX: 0.26,
  BOT_THREAT_RANGE: 260,
  BOT_LOW_GUARD_RATIO: 0.25,
  BOT_BLOCK_CHANCE_NORMAL: 0.28,
  BOT_BLOCK_CHANCE_AGGRO: 0.48,
  TRAINING_AUTO_LOOP_INTERVAL: 3.5,
  // Balanced Ult Gauge Gain
  ENERGY_M1_HIT: 2,
  ENERGY_M1_FINISHER: 5,
  ENERGY_SKILL1_HIT: 7,
  ENERGY_SKILL2_HIT: 8,
  ENERGY_DAMAGE_TAKEN: 3,
  // Phase 6 Cinematic 4.5s Awakening Engine + Redesigned 10s Movesets
  AWAKENING_CUTSCENE_DURATION: 4.5,
  AWAKENING_ACT1_END: 1.5,
  AWAKENING_ACT2_END: 3.2,
  AWAKENING_DURATION: 10.0,
  AWAKENED_SKILL1_COOLDOWN: 5.4,
  AWAKENED_SKILL2_COOLDOWN: 5.8,
  AZURE_AWAKENED_SPEED_MULT: 1.3,
  AZURE_AWAKENING_CUTSCENE_DURATION: 5.8,
  AZURE_ULT_S1_FINISHER_DAMAGE: 28,
  AZURE_ULT_S2_DURATION: 15.0,
  AZURE_ULT_S2_WINDUP: 0.5,
  AZURE_ULT_S2_DAMAGE: 125,
  AZURE_ULT_S2_COOLDOWN: 10.0,
  // Crimson Awakened: X-Cross Blitz (Phantom Quartet & Wall-Pin Execution use dedicated tuning)
  AWAKENED_CRIMSON_CRESCENT_DAMAGE: 20,
  // Azure Awakened: Afterimage Rush, Ten-Thousand Dragon Fist (15 shots), World-Breaker Stomp
  AWAKENED_AZURE_DRAGON_FIST_COUNT: 15,
  AWAKENED_AZURE_DRAGON_FIST_DAMAGE: 9,
  AWAKENED_AZURE_STOMP_DAMAGE: 124,
  // Void Awakened: 360 Halberd Cyclone, Void Rift Annihilation (3 portals), Singularity Collapse
  AWAKENED_VOID_HALBERD_REACH: 196,
  AWAKENED_VOID_RIFT_COUNT: 3,
  AWAKENED_VOID_RIFT_SPEAR_DAMAGE: 30,
  AWAKENED_VOID_COLLAPSE_TICK: 11,
  AWAKENED_VOID_COLLAPSE_BOOM: 62,
  // Phase 7: The Dark Lord (TDL) Base + 5.0s Awakening Cutscene + 10s Vira-Blade Moveset
  TDL_ATTACK_DAMAGES: [18, 20, 24, 38] as const,
  TDL_ATTACK_DURATIONS: [0.24, 0.26, 0.28, 0.39] as const,
  TDL_AWAKENED_M1_DURATIONS: [0.18, 0.19, 0.21, 0.3] as const,
  TDL_SKILL1_COOLDOWN: 3.3,
  TDL_VIRABOT_COUNT: 4,
  TDL_VIRABOT_DAMAGE: 16,
  TDL_VIRABOT_LATCH_TIME: 0.42,
  TDL_SKILL2_COOLDOWN: 3.1,
  TDL_METEOR_COUNT: 4,
  TDL_METEOR_DAMAGE: 18,
  TDL_AWAKENING_CUTSCENE_DURATION: 5.0,
  TDL_AWAKENING_ACT1_END: 1.8,
  TDL_AWAKENING_ACT2_END: 3.5,
  TDL_VIEWPORT_CRACK_FADE: 2.0,
  TDL_CORRUPTION_DURATION: 2.0,
  TDL_CORRUPTION_MAX_STACKS: 3,
  TDL_CORRUPTION_TICK_INTERVAL: 0.4,
  TDL_CORRUPTION_TICK_DAMAGE: 4,
  TDL_GLITCH_STEP_HITS: 4,
  TDL_GLITCH_STEP_DAMAGE: 15,
  TDL_GLITCH_STEP_FINISHER_DAMAGE: 42,
  TDL_CATACLYSM_TICK_DAMAGE: 18,
  // Phase 8/9: The Admin (Terminal Tactician) 4-Block Memory System & 12 Balanced Skills
  ADMIN_ATTACK_DAMAGES: [16, 19, 23, 38] as const,
  ADMIN_ATTACK_DURATIONS: [0.24, 0.25, 0.27, 0.39] as const,
  ADMIN_AWAKENED_M1_DURATIONS: [0.19, 0.2, 0.22, 0.32] as const,
  ADMIN_MAX_BLOCKS: 4,
  ADMIN_HITS_PER_BLOCK: 4,
  ADMIN_SKILL1_COOLDOWN: 3.4,
  ADMIN_SKILL2_COOLDOWN: 3.6,
  // Base Tier 0 (0-1 Blocks)
  ADMIN_GRAVITY_FIELD_DURATION: 2.2,
  ADMIN_GRAVITY_FIELD_RADIUS: 108,
  ADMIN_GRAVITY_FLOAT_HEIGHT: 80,
  ADMIN_GRAVITY_FLOAT_DURATION: 0.6,
  ADMIN_GRAVITY_DAMAGE: 18,
  ADMIN_FIREWALL_DURATION: 0.65,
  ADMIN_FIREWALL_COUNTER_DAMAGE: 36,
  // Base Tier 1 (2-3 Blocks, Cost 2)
  ADMIN_SLINGSHOT_RANGE: 420,
  ADMIN_SLINGSHOT_KNEE_DAMAGE: 54,
  ADMIN_POPUP_CRUSH_DAMAGE: 60,
  // Base Tier 2 (4 Blocks, Cost 4)
  ADMIN_ZERO_DAY_BLINK_DAMAGE: 18,
  ADMIN_ZERO_DAY_DETONATE_DAMAGE: 44,
  ADMIN_TASK_TERMINATE_DAMAGE: 78,
  // 5.0s Unskippable Awakening Cutscene Beats (0.0-1.6 / 1.6-3.4 / 3.4-5.0)
  ADMIN_AWAKENING_CUTSCENE_DURATION: 5.0,
  ADMIN_AWAKENING_ACT1_END: 1.6,
  ADMIN_AWAKENING_ACT2_END: 3.4,
  // Awakened Tier 0 (0-1 Blocks)
  ADMIN_THREAD_SLASH_DAMAGE: 24,
  ADMIN_PULSE_SPIKE_COUNT: 4,
  ADMIN_PULSE_SPIKE_DAMAGE: 17,
  // Awakened Tier 1 (2-3 Blocks, Cost 2)
  ADMIN_CMD_METEOR_COUNT: 5,
  ADMIN_CMD_METEOR_DAMAGE: 18,
  ADMIN_SAVE_STATE_DURATION: 3.0,
  ADMIN_REWIND_BOOM_DAMAGE: 56,
  // Awakened Tier 2 (4 Blocks, Cost 4)
  ADMIN_LOCKOUT_GRAB_DURATION: 2.4,
  ADMIN_LOCKOUT_GRAB_DAMAGE: 54,
  ADMIN_LOCKOUT_DEBUFF_DURATION: 10.0,
  ADMIN_KERNEL_PANIC_ERROR_FLASH: 0.35,
  ADMIN_KERNEL_PANIC_TICK_DAMAGE: 22,
  ADMIN_KERNEL_PANIC_DURATION: 1.15,
  // Legacy aliases retained safely for shared helpers
  ADMIN_PING_DASH_DIST: 250,
  ADMIN_PING_DASH_DAMAGE: 50,
  ADMIN_SPIKE_COUNT: 3,
  ADMIN_SPIKE_DAMAGE: 18,
  ADMIN_MULTI_THREAD_DAMAGE: 26,
  ADMIN_LOCKOUT_WINDOW: 1.2,
  ADMIN_RM_BEAM_CHARGE_TIME: 0.3,
  ADMIN_RM_BEAM_TICK_DAMAGE: 15,
  // Phase 10: The American (Liberty Brawler -> Democracy Overdrive) Balanced Tuning
  AMERICAN_ATTACK_DAMAGES: [15, 19, 24, 40] as const,
  AMERICAN_ATTACK_DURATIONS: [0.24, 0.26, 0.3, 0.42] as const,
  AMERICAN_AWAKENED_M1_DURATIONS: [0.22, 0.22, 0.24, 0.38] as const,
  AMERICAN_AWAKENED_M1_DAMAGES: [20, 22, 24, 44] as const,
  AMERICAN_HOMERUN_HITSTOP: 0.07,
  AMERICAN_HOMERUN_TRAIL_DURATION: 2.5,
  AMERICAN_SUPLEX_COOLDOWN: 3.8,
  AMERICAN_SUPLEX_RUSH_SPEED: 640,
  AMERICAN_SUPLEX_RUSH_DURATION: 0.62,
  AMERICAN_SUPLEX_GRAB_DURATION: 2.1,
  AMERICAN_SUPLEX_DAMAGE: 64,
  AMERICAN_SUPLEX_CRATER_DURATION: 3.5,
  AMERICAN_SHIELD_COOLDOWN: 3.5,
  AMERICAN_SHIELD_RANGE: 650,
  AMERICAN_SHIELD_DURATION: 3.5,
  AMERICAN_SHIELD_DAMAGE: 44,
  AMERICAN_SHIELD_RETURN_DAMAGE: 22,
  AMERICAN_AWAKENING_CUTSCENE_DURATION: 15.0,
  AMERICAN_AWAKENING_ACT1_END: 3.0,
  AMERICAN_AWAKENING_ACT2_END: 6.5,
  AMERICAN_AWAKENING_ACT3_END: 10.5,
  AMERICAN_AWAKENING_ACT4_END: 13.5,
  AMERICAN_CASING_DURATION: 3.0,
  AMERICAN_AIRSTRIKE_CALL_LOCK: 1.55,
  AMERICAN_AIRSTRIKE_BOMB_COUNT: 10,
  AMERICAN_AIRSTRIKE_BOMB_DAMAGE: 22,
  AMERICAN_AIRSTRIKE_PLUME_DURATION: 4.0,
  AMERICAN_NUKE_CALL_LOCK: 1.65,
  AMERICAN_NUKE_DAMAGE: 148,
  AMERICAN_NUKE_CLOUD_DURATION: 4.0,
  // Phase 11: Super Strength (Apex Brawler -> Adrenaline Overdrive) Heavyweight Balanced Tuning
  STRENGTH_ATTACK_DAMAGES: [26, 30, 44] as const,
  STRENGTH_ATTACK_DURATIONS: [0.33, 0.35, 0.46] as const,
  STRENGTH_AWAKENED_M1_DAMAGES: [22, 24, 28, 42] as const,
  STRENGTH_AWAKENED_M1_DURATIONS: [0.22, 0.24, 0.25, 0.38] as const,
  STRENGTH_HITSTUN_BONUS: 0.15, // +150ms deeper hitstun on heavyweight Base M1
  STRENGTH_GUARD_COST_M1: 30,
  STRENGTH_GUARD_COST_FINISHER: 44,
  STRENGTH_FINISHER_HITSTOP: 0.075,
  STRENGTH_FINISHER_ENERGY: 6,
  STRENGTH_KNEE_COOLDOWN: 4.0,
  STRENGTH_KNEE_CROUCH_TIME: 0.45,
  STRENGTH_KNEE_SPRINT_END: 1.1,
  STRENGTH_KNEE_SPRINT_RANGE: 440,
  STRENGTH_KNEE_SPRINT_SPEED: 675,
  STRENGTH_KNEE_GRAB_DURATION: 3.1, // 1.1s -> 4.2s total sequence
  STRENGTH_KNEE_DAMAGE: 64,
  STRENGTH_KNEE_GUARD_DRAIN: 42,
  STRENGTH_DOZER_COOLDOWN: 4.2,
  STRENGTH_DOZER_BRACE_TIME: 0.5,
  STRENGTH_DOZER_CHARGE_END: 1.7,
  STRENGTH_DOZER_TOTAL_DURATION: 2.35, // active action finishes smoothly while 4.5s cracks linger
  STRENGTH_DOZER_RANGE: 480,
  STRENGTH_DOZER_SPEED: 430,
  STRENGTH_DOZER_DRAG_TICK_DAMAGE: 9,
  STRENGTH_DOZER_UPPERCUT_DAMAGE: 40,
  STRENGTH_DOZER_CRACK_DURATION: 4.5,
  STRENGTH_AWAKENING_CUTSCENE_DURATION: 10.0,
  STRENGTH_AWAKENING_ACT1_END: 2.8,
  STRENGTH_AWAKENING_ACT2_END: 6.5,
  STRENGTH_RAGDOLL_COOLDOWN: 4.4,
  STRENGTH_RAGDOLL_SPRINT_RANGE: 420,
  STRENGTH_RAGDOLL_SPRINT_SPEED: 740,
  STRENGTH_RAGDOLL_SPRINT_DURATION: 0.58,
  STRENGTH_RAGDOLL_GRAB_DURATION: 3.4,
  STRENGTH_RAGDOLL_SLAM_DAMAGE: 34,
  STRENGTH_RAGDOLL_HURL_DAMAGE: 38,
  STRENGTH_RAGDOLL_GUARD_DRAIN: 44,
  STRENGTH_APEX_COOLDOWN: 6.5,
  STRENGTH_APEX_COIL_TIME: 0.24,
  STRENGTH_APEX_SPRINT_DURATION: 0.7,
  STRENGTH_GRAVITY: 2400,
  STRENGTH_KNEE_LAUNCH_VY: -950,
  STRENGTH_KNEE_LAUNCH_VX: 280,
  STRENGTH_KNEE_SLAM_GRAVITY: 2600,
  STRENGTH_KNEE_FLOOR_BOUNCE_VY: -320,
  STRENGTH_XRAY_SLOWMO_DURATION: 0.45,
  STRENGTH_APEX_SPRINT_RANGE: 480,
  STRENGTH_APEX_SPRINT_SPEED: 880,
  STRENGTH_APEX_FINISHER_DURATION: 6.5,
  STRENGTH_APEX_ACT1_END: 2.2,
  STRENGTH_APEX_ACT2_END: 4.5,
  STRENGTH_APEX_KICK_DAMAGE: 36,
  STRENGTH_APEX_SKULL_DAMAGE: 74,
  // Phase 14: Real Man Rebuild (A-List Celebrity Martial Artist -> Unbothered GigaChad)
  REALMAN_COMB_DURATION: 2.0,
  REALMAN_ATTACK_DAMAGES: [15, 18, 22, 42] as const,
  REALMAN_BASE_M1_DAMAGES: [15, 18, 22, 42] as const,
  REALMAN_ATTACK_DURATIONS: [0.24, 0.26, 0.28, 0.42] as const,
  REALMAN_AWAKENED_M1_DAMAGES: [19, 23, 27, 50] as const,
  REALMAN_AWAKENED_M1_DURATIONS: [0.2, 0.22, 0.23, 0.36] as const,
  REALMAN_M1_LIGHT_PUSH_VX: 62, // ~22px net ground displacement on Hits 1-3, ZERO vertical launch
  REALMAN_M1_LIGHT_HITSTOP: 0.062, // Crisp 62ms impact hitstop synced to limb extension
  REALMAN_HEEL_KICK_HITSTOP: 0.085, // Heavy 85ms impact hitstop on 360° Spinning Heel Kick Finisher
  REALMAN_MELEE_REACH_LIGHT: 126, // Generous 110px-150px forward melee reach
  REALMAN_MELEE_REACH_FINISHER: 148,
  REALMAN_MELEE_HEIGHT: 112,
  REALMAN_SPRINT_SPEED: 760,
  // Strict Cooldown Rules: Base Normal 8.0s | Hair-Comb Enhanced 15.0s | Combined Chains 16.0s | Ult Normal 10.0s
  REALMAN_BASE_S1_COOLDOWN: 8.0,
  REALMAN_BASE_S2_COOLDOWN: 8.0,
  REALMAN_ENHANCED_COOLDOWN: 15.0,
  REALMAN_CHAIN_COOLDOWN: 16.0,
  REALMAN_ULT_S1_COOLDOWN: 10.0,
  REALMAN_ULT_S2_COOLDOWN: 10.0,
  // Base S1: > FLASH GLARE (8.0s CD | Blockable | 320px cone | 2.0s stun)
  REALMAN_FLASH_GLARE_RANGE: 320,
  REALMAN_FLASH_GLARE_STUN: 2.0,
  REALMAN_FLASH_GLARE_DURATION: 0.92,
  REALMAN_FLASH_GLARE_DAMAGE: 36,
  // Base S2: > SELFIE BEATDOWN (8.0s CD | Blockable | 420px disc throw | 1.5s punch stun | peace-sign selfie + 1-hand flurry + kick)
  REALMAN_SELFIE_THROW_RANGE: 420,
  REALMAN_SELFIE_THROW_SPEED: 880,
  REALMAN_SELFIE_PUNCH_STUN: 1.5,
  REALMAN_SELFIE_THROW_DURATION: 0.72,
  REALMAN_SELFIE_COMBO_DURATION: 3.1,
  REALMAN_SELFIE_DISC_DAMAGE: 16,
  REALMAN_SELFIE_PUNCH_DAMAGE: 22,
  REALMAN_SELFIE_FLURRY_HIT_DAMAGE: 9,
  REALMAN_SELFIE_KICK_DAMAGE: 32,
  // Base Chain 1+2: > PAPARAZZI AIR COMBO (16.0s CD | <= 5.0s)
  REALMAN_AIR_COMBO_DURATION: 2.55,
  REALMAN_AIR_KICK_DAMAGE: 34,
  REALMAN_AIR_UPPERCUT_DAMAGE: 68,
  // Base Chain 2+1: > LAMBORGHINI HIT & RUN (16.0s CD | <= 5.0s | 1.0s white-smoke vanish + rear Lambo ram)
  REALMAN_LAMBO_HITRUN_DURATION: 3.4,
  REALMAN_LAMBO_VANISH_TIME: 1.0,
  REALMAN_LAMBO_RAM_DAMAGE: 96,
  // Enhanced Base S1 (FRESH HAIR): > PAPARAZZI BARRAGE (15.0s CD | Blockable | 5-6 fans | 0.5s micro-stuns)
  REALMAN_PAPARAZZI_DURATION: 2.85,
  REALMAN_PAPARAZZI_MICRO_STUN: 0.5,
  REALMAN_PAPARAZZI_WAVE_DAMAGE: 18,
  // Enhanced Base S2 (FRESH HAIR): > UNTOUCHABLE AURA WALK (15.0s CD | 60s debuff: -30% speed, -20% damage dealt)
  REALMAN_AURA_WALK_DURATION: 3.2,
  REALMAN_AURA_WALK_RING_DAMAGE: 20,
  REALMAN_AURA_WALK_DEBUFF_DURATION: 60.0,
  REALMAN_AURA_WALK_SPEED_MULT: 0.7, // -30% movement speed
  REALMAN_AURA_WALK_DMG_MULT: 0.8, // -20% damage dealt
  // Awakening Cutscene (~8.0s Unrestricted: sunglasses off wink -> twin red-carpet fan crowds with tripods/DSLRs)
  REALMAN_AWAKENING_CUTSCENE_DURATION: 8.0,
  PHYSICIST_AWAKENING_CUTSCENE_DURATION: 15.0,
  REALMAN_AWAKENING_ACT1_END: 2.2,
  REALMAN_AWAKENING_ACT2_END: 6.2,
  // Ult S1: > LAMBO & FAN STAMPEDE (UNBLOCKABLE | Unrestricted ~6.4s)
  REALMAN_STAMPEDE_DURATION: 6.4,
  REALMAN_STAMPEDE_TICK_DAMAGE: 24,
  REALMAN_STAMPEDE_FINISH_DAMAGE: 56,
  // Ult S2: > CANCELLED ON "Z" (Full-screen feed cutscene -> arena backlash shockwave | 20s viral debuff)
  REALMAN_Z_FEED_DURATION: 4.7,
  REALMAN_Z_POST_DAMAGE: 44,
  REALMAN_Z_DEBUFF_DURATION: 20.0,
  REALMAN_Z_ULT_DRAIN_RATIO: 0.5, // drains 50% of Ult gauge
  REALMAN_Z_DMG_MULT: 0.6, // -40% damage dealt
  REALMAN_Z_SPEED_MULT: 0.4, // -60% movement speed
  // Enhanced Ult S1 (FRESH HAIR | 15.0s CD): > FAN DOGPILE COUNTER (Unrestricted ~5.0s on trigger)
  REALMAN_DOGPILE_STANCE_DURATION: 2.2,
  REALMAN_DOGPILE_COUNTER_DURATION: 5.0,
  REALMAN_DOGPILE_SHOVE_DAMAGE: 26,
  REALMAN_DOGPILE_MOB_TICK_DAMAGE: 22,
  // Enhanced Ult S2 (FRESH HAIR | 15.0s CD): > DARK WEB BOUNTY ON "Z" (Full-screen slow-mo reveal -> 0.6s sniper lock -> BOOM!)
  REALMAN_Z_SNIPER_DURATION: 7.5,
  REALMAN_Z_SNIPER_BONUS_DAMAGE: 135,
  // Fighter #9: Horse (Feral Quadruped -> Bipedal Gangster Stallion) Tuning
  HORSE_BASE_M1_DAMAGES: [16, 20, 24, 42] as const,
  HORSE_BASE_M1_DURATIONS: [0.24, 0.26, 0.29, 0.42] as const,
  HORSE_AWAKENED_M1_DAMAGES: [20, 24, 28, 48] as const,
  HORSE_AWAKENED_M1_DURATIONS: [0.21, 0.22, 0.24, 0.38] as const,
  HORSE_M1_LIGHT_PUSH_VX: 66,
  HORSE_FINISHER_HITSTOP: 0.085,
  HORSE_MELEE_REACH_LIGHT: 128,
  HORSE_MELEE_REACH_FINISHER: 152,
  HORSE_MELEE_HEIGHT: 112,
  // Cooldowns & Mandatory Exact Animation Durations (10.0s–15.0s multi-beat choreographies)
  HORSE_BASE_S1_COOLDOWN: 12.0,
  HORSE_BASE_S2_COOLDOWN: 12.0,
  HORSE_CHAIN_COOLDOWN: 16.0,
  HORSE_ULT_S1_COOLDOWN: 15.0,
  HORSE_ULT_S2_COOLDOWN: 15.0,
  // Base S1: > SUPER BOMB (Exact 10.0s anim | 12.0s CD | 2.5–5.5s strain [1+2 chain] | 5.5–8.5s gas | 2.0s Gagging stun)
  HORSE_SUPER_BOMB_COOLDOWN: 12.0,
  HORSE_SUPER_BOMB_DURATION: 10.0,
  HORSE_SUPER_BOMB_STRAIN_DURATION: 3.0,
  HORSE_SUPER_BOMB_RANGE: 360,
  HORSE_SUPER_BOMB_DAMAGE: 44,
  HORSE_GAGGING_STUN_DURATION: 2.0,
  // Base S2: > CRATER POUNCE & FLIP (Exact 10.5s anim | 12.0s CD | 1.45s mid-air suspension | 360° somersault spike 840 vy)
  HORSE_POUNCE_COOLDOWN: 12.0,
  HORSE_POUNCE_DURATION: 10.5,
  HORSE_POUNCE_SUSPEND_DURATION: 1.45,
  HORSE_POUNCE_IMPACT_DAMAGE: 32,
  HORSE_POUNCE_SPIKE_DAMAGE: 44,
  // Base Chain 1+2: > LAXATIVE ERUPTION (Exact 14.5s anim | 16.0s CD | LAX bottle + slow-mo gulp + gas DoT + mud barrage)
  HORSE_LAXATIVE_COOLDOWN: 16.0,
  HORSE_LAXATIVE_DURATION: 14.5,
  HORSE_LAXATIVE_GAS_DOT: 10,
  HORSE_LAXATIVE_MUD_DAMAGE: 14,
  HORSE_MUD_SLOW_DURATION: 5.0,
  HORSE_MUD_SLOW_MULT: 0.8,
  // Base Chain 2+1: > SKY-HIGH NUCLEAR FART (Exact 14.0s anim | 16.0s CD | sky rocket + air clench + nuclear column)
  HORSE_NUKE_FART_COOLDOWN: 16.0,
  HORSE_NUKE_FART_DURATION: 14.0,
  HORSE_NUKE_FART_DAMAGE: 96,
  // Full 15.0s Unskippable Awakening Cutscene ("THE REAL HORSE STANDS UP")
  HORSE_AWAKENING_CUTSCENE_DURATION: 15.0,
  HORSE_AWAKENING_ACT1_END: 5.0,
  HORSE_AWAKENING_ACT2_END: 10.0,
  // Awakened S1: > COWBOY RODEO (Exact 13.5s anim | 15.0s CD | UNBLOCKABLE | 5.0s ride | 1.0s wall-crash cooldown)
  HORSE_RODEO_COOLDOWN: 15.0,
  HORSE_RODEO_DURATION: 13.5,
  HORSE_RODEO_RIDE_DURATION: 5.0,
  HORSE_RODEO_DROPKICK_DAMAGE: 26,
  HORSE_RODEO_WHIP_DAMAGE: 12,
  HORSE_RODEO_WHIP_INTERVAL: 0.85,
  HORSE_RODEO_WALL_CRASH_DAMAGE: 28,
  HORSE_RODEO_WALL_COOLDOWN: 1.0,
  // Awakened S2: > HORSE DEVOLUTION (Exact 12.0s anim | 15.0s CD | 20.0s quadruped polymorph | locks S1/S2/Ult | Ram M1)
  HORSE_DEVOLUTION_COOLDOWN: 15.0,
  HORSE_DEVOLUTION_ANIM_DURATION: 12.0,
  HORSE_DEVOLUTION_RANGE: 440,
  HORSE_DEVOLUTION_DAMAGE: 28,
  HORSE_DEVOLUTION_DURATION: 20.0,
  HORSE_DEVOLVED_RAM_DAMAGE: 18,
  HORSE_DEVOLVED_RAM_COOLDOWN: 1.15,
  // Ult Chain 1+2: > KAMIKAZE HORSE MISSILE (Exact 15.0s anim | 16.0s CD | grounded gravity backflip + 0.25x slow-mo wall detonation)
  HORSE_KAMIKAZE_COOLDOWN: 16.0,
  HORSE_KAMIKAZE_DURATION: 15.0,
  HORSE_KAMIKAZE_WALL_DAMAGE: 112,
  // Ult Chain 2+1: > TURBO RODEO (Exact 14.5s anim | 16.0s CD | 5.0s overdrive whip rodeo + 10.0s post-ride devolution)
  HORSE_TURBO_RODEO_COOLDOWN: 16.0,
  HORSE_TURBO_RODEO_DURATION: 14.5,
  HORSE_TURBO_RODEO_RIDE_DURATION: 5.0,
  HORSE_TURBO_WHIP_INTERVAL: 0.62,
  HORSE_TURBO_WALL_CRASH_DAMAGE: 44,
  HORSE_TURBO_POST_DEVOLUTION: 10.0,
  // High-Velocity Wall-Splat Rebound Physics
  WALL_BOUNCE_MIN_SPEED: 340,
  WALL_BOUNCE_REBOUND_MIN: 580,
  WALL_BOUNCE_REBOUND_MAX: 740,
  WALL_BOUNCE_LIFT_VY: -340,
  // Expanded Tactical Health Pools
  DUMMY_MAX_HP: 1800,
  PLAYER_MAX_HP: 1500,
  BOT_MAX_HP: 1500,
  DUMMY_HEAL_DELAY: 2.8,
  DUMMY_HEAL_RATE: 420,
  // Hitstop & Slow-mo
  HITSTOP_LIGHT: 0.048,
  HITSTOP_HEAVY: 0.072,
  HITSTOP_WALL: 0.068,
  HITSTOP_BLOCK: 0.044,
  HITSTOP_PARRY: 0.085,
  SLOWMO_SCALE: 0.2,
  SLOWMO_FINISHER: 0.2,
  SLOWMO_SKILL: 0.16,
  SLOWMO_ULT_FINISH: 0.28,
  KO_SLOWMO_SCALE: 0.15,
  KO_SLOWMO_DURATION: 1.1,
  IMPACT_FLASH_FRAMES: 2,
} as const;

export type CrimsonWallExecPhase =
  | 'none'
  | 'windup'
  | 'throw'
  | 'chest_impale'
  | 'impale_flight'
  | 'wall_pin'
  | 'blink_grab'
  | 'yank_slowmo'
  | 'flame_raise'
  | 'flame_cleave';

export type CrimsonWallVictimPose =
  | 'none'
  | 'impale_flight'
  | 'wall_pin'
  | 'wall_yank_slump'
  | 'cleave_launch';

export type AzureUltS1Phase = 'none' | 'barrage' | 'finisher_charge' | 'finisher_punch' | 'recovery';

export type AzureUltS2Phase =
  | 'none'
  | 'windup'
  | 'stomp_shatter'
  | 'sky_launch_hold'
  | 'dragon_coil'
  | 'dive_rend'
  | 'tornado_impact';

export interface AzureUltS2State {
  active: boolean;
  ownerSlot: 'player' | 'opponent';
  phase: AzureUltS2Phase;
  timer: number;
  phaseDuration: number;
  realElapsed: number;
  startX: number;
  skyY: number;
  targetX: number;
  targetY: number;
  facing: 1 | -1;
  stompTriggered: boolean;
  impactApplied: boolean;
  dragonProgress: number;
  tornadoProgress: number;
}

export interface AzureDragonHeadFadeVfx {
  active: boolean;
  x: number;
  y: number;
  facing: 1 | -1;
  age: number;
  maxAge: number;
  scale: number;
}

export interface CrimsonWallExecState {
  active: boolean;
  ownerSlot: 'player' | 'opponent';
  phase: CrimsonWallExecPhase;
  timer: number;
  phaseDuration: number;
  realElapsed: number;
  throwDir: 1 | -1;
  bladeX: number;
  bladeY: number;
  bladeStartX: number;
  targetWallX: number;
  wallPinY: number;
  impaleStartX: number;
  impaleStartY: number;
  bloodJetTimer: number;
  bloodJetX: number;
  bloodJetY: number;
  bloodJetDir: 1 | -1;
  bloodJetStrength: number;
  flameIntensity: number;
  wallDripIntensity: number;
  blinkArrived: boolean;
  yankApplied: boolean;
  cleaveApplied: boolean;
}
