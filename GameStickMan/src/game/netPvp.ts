import type { FighterId, FighterAction, InputState, SoundEvent } from './types';

export const PVP_WORKER_ORIGIN = 'https://crimson-edge-pvp.yesdopdop49.workers.dev';
export const PVP_WS_ORIGIN = 'wss://crimson-edge-pvp.yesdopdop49.workers.dev';

const ALLOWED_PVP_FIGHTERS = new Set<string>([
  'crimson',
  'azure',
  'void',
  'tdl',
  'admin',
  'american',
  'strength',
  'realman',
  'physicist',
  'scp097',
]);

export type PvpSlot = 'host' | 'guest';

export interface PvpSlotInfo {
  fighterId: FighterId;
  ready: boolean;
  rematch: boolean;
}

export interface PvpLobbyState {
  connected: boolean;
  connecting: boolean;
  roomCode: string;
  slot: PvpSlot | null;
  pingMs: number | null;
  error: string | null;
  opponentLeft: boolean;
  players: {
    host: PvpSlotInfo | null;
    guest: PvpSlotInfo | null;
  };
}

export interface NetFighterSnapshot {
  f: FighterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fc: 1 | -1;
  hp: number;
  mhp: number;
  en: number;
  gd: number;
  act: FighterAction;
  at: number;
  ad: number;
  cs: number;
  awk: number;
  gr: boolean;
}

export interface PeerSyncPacket {
  slot?: PvpSlot;
  seq: number;
  b: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fc: 1 | -1;
  gr: boolean;
  act: FighterAction;
  at: number;
  ad: number;
  cs: number;
  en: number;
  gd: number;
  awk: number;
}

export interface HitClaimPacket {
  hitId: number;
  dmg: number;
  kbx?: number;
  kby?: number;
  stun?: number;
  heavy?: boolean;
  pierce?: boolean;
  blocked?: boolean;
}

export interface HitConfirmedPacket {
  attackerSlot: PvpSlot;
  hitId: number;
  dmg: number;
  kbx: number;
  kby: number;
  stun: number;
  heavy: boolean;
  pierce: boolean;
  blocked: boolean;
}

export interface CutsceneSyncPacket {
  owner?: PvpSlot;
  duration: number;
  fighterId: FighterId;
}

export interface VitalsSyncPacket {
  p1Hp: number;
  p2Hp: number;
  winner: 'player' | 'opponent' | null;
}

export interface GuestStateSync {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fc: 1 | -1;
  gr?: boolean;
  seq?: number;
}

export interface PvpStateSnapshot {
  t: number;
  p1: NetFighterSnapshot;
  p2: NetFighterSnapshot;
  c1: number;
  c2: number;
  w: 'player' | 'opponent' | null;
  ko: number;
  sfx?: SoundEvent['type'][];
}

export const INPUT_BIT = {
  LEFT: 1 << 0,
  RIGHT: 1 << 1,
  JUMP: 1 << 2,
  BLOCK: 1 << 3,
  ATTACK: 1 << 4,
  DASH: 1 << 5,
  SKILL1: 1 << 6,
  SKILL2: 1 << 7,
  ULT: 1 << 8,
  SUBSKILL: 1 << 9,
  BLOCK_JUST: 1 << 10,
  JUMP_HELD: 1 << 11,
} as const;

export function encodeInputBits(inp: InputState): number {
  let b = 0;
  if (inp.moveX < 0) b |= INPUT_BIT.LEFT;
  if (inp.moveX > 0) b |= INPUT_BIT.RIGHT;
  if (inp.jumpJustPressed) b |= INPUT_BIT.JUMP;
  if (inp.blockHeld) b |= INPUT_BIT.BLOCK;
  if (inp.attackJustPressed) b |= INPUT_BIT.ATTACK;
  if (inp.dashJustPressed) b |= INPUT_BIT.DASH;
  if (inp.skill1JustPressed) b |= INPUT_BIT.SKILL1;
  if (inp.skill2JustPressed) b |= INPUT_BIT.SKILL2;
  if (inp.ultimateJustPressed) b |= INPUT_BIT.ULT;
  if (inp.subSkillJustPressed) b |= INPUT_BIT.SUBSKILL;
  if (inp.blockJustPressed) b |= INPUT_BIT.BLOCK_JUST;
  if (inp.jumpHeld) b |= INPUT_BIT.JUMP_HELD;
  return b;
}

export function decodeInputBits(bits: number): InputState {
  const left = (bits & INPUT_BIT.LEFT) !== 0;
  const right = (bits & INPUT_BIT.RIGHT) !== 0;
  return {
    moveX: left && !right ? -1 : right && !left ? 1 : 0,
    jumpHeld: (bits & (INPUT_BIT.JUMP | INPUT_BIT.JUMP_HELD)) !== 0,
    jumpJustPressed: (bits & INPUT_BIT.JUMP) !== 0,
    blockHeld: (bits & INPUT_BIT.BLOCK) !== 0,
    blockJustPressed: (bits & INPUT_BIT.BLOCK_JUST) !== 0,
    attackJustPressed: (bits & INPUT_BIT.ATTACK) !== 0,
    dashJustPressed: (bits & INPUT_BIT.DASH) !== 0,
    skill1JustPressed: (bits & INPUT_BIT.SKILL1) !== 0,
    skill2JustPressed: (bits & INPUT_BIT.SKILL2) !== 0,
    subSkillJustPressed: (bits & INPUT_BIT.SUBSKILL) !== 0,
    ultimateJustPressed: (bits & INPUT_BIT.ULT) !== 0,
  };
}

export function sanitizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export function generateLocalRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < 4; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[buf[i] % chars.length];
  return code;
}

export interface PvpClientCallbacks {
  onLobbyChange: (state: PvpLobbyState) => void;
  onMatchStart: (hostFighter: FighterId, guestFighter: FighterId, mySlot: PvpSlot) => void;
  onGuestInput: (bits: number, seq: number) => void;
  onHostInput?: (bits: number, seq: number) => void;
  onGuestState?: (state: GuestStateSync) => void;
  onPeerSync?: (packet: PeerSyncPacket) => void;
  onVitalsSync?: (vitals: VitalsSyncPacket) => void;
  onHitConfirmed?: (hit: HitConfirmedPacket) => void;
  onCutsceneStart?: (cutscene: CutsceneSyncPacket) => void;
  onStateSnapshot: (snap: PvpStateSnapshot) => void;
}

export class PvpClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private intentionalDisconnect = false;
  private lastFighterId: FighterId = 'crimson';
  private callbacks: PvpClientCallbacks;
  public state: PvpLobbyState = {
    connected: false,
    connecting: false,
    roomCode: '',
    slot: null,
    pingMs: null,
    error: null,
    opponentLeft: false,
    players: { host: null, guest: null },
  };

  constructor(callbacks: PvpClientCallbacks) {
    this.callbacks = callbacks;
  }

  private emit(): void {
    this.callbacks.onLobbyChange({
      ...this.state,
      players: {
        host: this.state.players.host ? { ...this.state.players.host } : null,
        guest: this.state.players.guest ? { ...this.state.players.guest } : null,
      },
    });
  }

  public async quickMatch(initialFighter: FighterId): Promise<void> {
    this.disconnect();
    this.intentionalDisconnect = false;
    this.reconnectAttempts = 0;
    this.state.connecting = true;
    this.state.error = null;
    this.emit();
    try {
      const resp = await fetch(`${PVP_WORKER_ORIGIN}/api/quickmatch`, {
        method: 'POST',
      });
      if (!resp.ok) {
        throw new Error(`Matchmaker error (${resp.status})`);
      }
      const data = (await resp.json()) as { roomCode?: string };
      const code = sanitizeRoomCode(data.roomCode ?? '');
      if (code.length !== 4) throw new Error('Invalid room code received');
      this.connectRoom(code, initialFighter);
    } catch {
      this.state.connecting = false;
      this.state.error = 'Could not reach PvP matchmaker. Try creating a private room.';
      this.emit();
    }
  }

  public connectRoom(rawCode: string, initialFighter: FighterId): void {
    const code = sanitizeRoomCode(rawCode);
    if (code.length !== 4) {
      this.state.error = 'Room code must be 4 letters/numbers.';
      this.emit();
      return;
    }
    this.disconnect();
    this.state.connecting = true;
    this.state.roomCode = code;
    this.state.error = null;
    this.state.opponentLeft = false;
    this.emit();

    const safeFighter: FighterId = ALLOWED_PVP_FIGHTERS.has(initialFighter)
      ? initialFighter
      : 'crimson';
    this.lastFighterId = safeFighter;

    try {
      const ws = new WebSocket(`${PVP_WS_ORIGIN}/ws/room/${code}`);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.state.connecting = false;
        this.state.connected = true;
        this.state.error = null;
        this.send({ type: 'select_fighter', fighterId: safeFighter });
        this.send({ type: 'ping', ts: Date.now() });
        this.pingTimer = window.setInterval(() => {
          this.send({ type: 'ping', ts: Date.now() });
        }, 2000);
        this.emit();
      };

      ws.onmessage = (evt) => {
        if (typeof evt.data !== 'string') return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(evt.data) as Record<string, unknown>;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'welcome':
            this.state.slot = msg.slot === 'guest' ? 'guest' : 'host';
            if (msg.players && typeof msg.players === 'object') {
              this.state.players = msg.players as PvpLobbyState['players'];
            }
            this.emit();
            break;
          case 'lobby_update':
            if (msg.players && typeof msg.players === 'object') {
              this.state.players = msg.players as PvpLobbyState['players'];
              this.state.opponentLeft = false;
            }
            this.emit();
            break;
          case 'opponent_left':
            this.state.opponentLeft = true;
            if (msg.players && typeof msg.players === 'object') {
              this.state.players = msg.players as PvpLobbyState['players'];
            }
            this.emit();
            break;
          case 'pong':
            if (typeof msg.ts === 'number') {
              this.state.pingMs = Math.max(1, Math.min(999, Math.round(Date.now() - msg.ts)));
              this.emit();
            }
            break;
          case 'match_start': {
            const hf =
              typeof msg.hostFighter === 'string' && ALLOWED_PVP_FIGHTERS.has(msg.hostFighter)
                ? (msg.hostFighter as FighterId)
                : 'crimson';
            const gf =
              typeof msg.guestFighter === 'string' && ALLOWED_PVP_FIGHTERS.has(msg.guestFighter)
                ? (msg.guestFighter as FighterId)
                : 'azure';
            if (this.state.slot) {
              this.callbacks.onMatchStart(hf, gf, this.state.slot);
            }
            break;
          }
          case 'guest_input':
            if (typeof msg.bits === 'number' && typeof msg.seq === 'number') {
              this.callbacks.onGuestInput(msg.bits, msg.seq);
            }
            break;
          case 'host_input':
            if (typeof msg.bits === 'number') {
              this.callbacks.onHostInput?.(msg.bits | 0, Number(msg.seq) || 0);
            }
            break;
          case 'guest_state':
            if (
              typeof msg.x === 'number' &&
              Number.isFinite(msg.x) &&
              typeof msg.y === 'number' &&
              Number.isFinite(msg.y)
            ) {
              this.callbacks.onGuestState?.({
                x: msg.x,
                y: msg.y,
                vx: typeof msg.vx === 'number' && Number.isFinite(msg.vx) ? msg.vx : 0,
                vy: typeof msg.vy === 'number' && Number.isFinite(msg.vy) ? msg.vy : 0,
                fc: msg.fc === 1 ? 1 : -1,
                gr: Boolean(msg.gr),
                seq: typeof msg.seq === 'number' && Number.isFinite(msg.seq) ? (msg.seq | 0) : 0,
              });
            }
            break;
          case 'peer_sync':
            if (typeof msg.x === 'number' && Number.isFinite(msg.x) && typeof msg.y === 'number' && Number.isFinite(msg.y)) {
              this.callbacks.onPeerSync?.({
                slot: msg.slot === 'guest' ? 'guest' : 'host',
                seq: typeof msg.seq === 'number' && Number.isFinite(msg.seq) ? (msg.seq | 0) : 0,
                b: typeof msg.b === 'number' ? (msg.b | 0) & 0x3fff : 0,
                x: msg.x,
                y: msg.y,
                vx: typeof msg.vx === 'number' && Number.isFinite(msg.vx) ? msg.vx : 0,
                vy: typeof msg.vy === 'number' && Number.isFinite(msg.vy) ? msg.vy : 0,
                fc: msg.fc === 1 ? 1 : -1,
                gr: Boolean(msg.gr),
                act: (typeof msg.act === 'string' ? msg.act : 'idle') as FighterAction,
                at: typeof msg.at === 'number' && Number.isFinite(msg.at) ? msg.at : 0,
                ad: typeof msg.ad === 'number' && Number.isFinite(msg.ad) ? msg.ad : 0,
                cs: typeof msg.cs === 'number' && Number.isFinite(msg.cs) ? (msg.cs | 0) : 0,
                en: typeof msg.en === 'number' && Number.isFinite(msg.en) ? msg.en : 0,
                gd: typeof msg.gd === 'number' && Number.isFinite(msg.gd) ? msg.gd : 100,
                awk: typeof msg.awk === 'number' && Number.isFinite(msg.awk) ? msg.awk : 0,
              });
            }
            break;
          case 'vitals_sync':
            if (typeof msg.p1Hp === 'number' && typeof msg.p2Hp === 'number') {
              this.callbacks.onVitalsSync?.({
                p1Hp: msg.p1Hp,
                p2Hp: msg.p2Hp,
                winner: msg.winner === 'player' || msg.winner === 'opponent' ? msg.winner : null,
              });
            }
            break;
          case 'hit_confirmed':
            if (typeof msg.dmg === 'number' && Number.isFinite(msg.dmg)) {
              this.callbacks.onHitConfirmed?.({
                attackerSlot: msg.attackerSlot === 'guest' ? 'guest' : 'host',
                hitId: typeof msg.hitId === 'number' ? (msg.hitId | 0) : 0,
                dmg: msg.dmg,
                kbx: typeof msg.kbx === 'number' && Number.isFinite(msg.kbx) ? msg.kbx : 0,
                kby: typeof msg.kby === 'number' && Number.isFinite(msg.kby) ? msg.kby : 0,
                stun: typeof msg.stun === 'number' && Number.isFinite(msg.stun) ? msg.stun : 0.36,
                heavy: Boolean(msg.heavy),
                pierce: Boolean(msg.pierce),
                blocked: Boolean(msg.blocked),
              });
            }
            break;
          case 'cutscene_start':
            if (typeof msg.duration === 'number' && Number.isFinite(msg.duration)) {
              const fid =
                typeof msg.fighterId === 'string' && ALLOWED_PVP_FIGHTERS.has(msg.fighterId)
                  ? (msg.fighterId as FighterId)
                  : 'crimson';
              this.callbacks.onCutsceneStart?.({
                owner: msg.owner === 'guest' ? 'guest' : 'host',
                duration: msg.duration,
                fighterId: fid,
              });
            }
            break;
          case 'state_snapshot':
            if (msg.s && typeof msg.s === 'object') {
              this.callbacks.onStateSnapshot(msg.s as PvpStateSnapshot);
            }
            break;
          default:
            break;
        }
      };

      ws.onerror = () => {
        this.state.error = 'Connection failed (room may be full or unreachable).';
        this.state.connecting = false;
        this.emit();
      };

      ws.onclose = () => {
        if (this.pingTimer !== null) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.state.connected = false;
        this.state.connecting = false;
        this.emit();
        if (!this.intentionalDisconnect && this.state.roomCode.length === 4 && this.reconnectAttempts < 3) {
          this.reconnectAttempts += 1;
          const delayMs = this.reconnectAttempts * 800;
          const retryCode = this.state.roomCode;
          const retryFighter = this.lastFighterId;
          if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = null;
            if (!this.intentionalDisconnect && !this.state.connected) {
              this.connectRoom(retryCode, retryFighter);
            }
          }, delayMs);
        }
      };
    } catch {
      this.state.connecting = false;
      this.state.error = 'Unable to open WebSocket connection.';
      this.emit();
    }
  }

  private send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // Ignore send errors on closing socket
      }
    }
  }

  public selectFighter(fighterId: FighterId): void {
    if (!ALLOWED_PVP_FIGHTERS.has(fighterId)) return;
    this.send({ type: 'select_fighter', fighterId });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'ready', ready });
  }

  public requestRematch(): void {
    this.send({ type: 'rematch' });
  }

  public sendGuestInput(bits: number, seq: number): void {
    this.send({ type: 'guest_input', bits, seq });
  }

  public sendHostInput(bits: number, seq: number): void {
    this.send({ type: 'host_input', bits, seq });
  }

  public sendGuestState(state: GuestStateSync): void {
    this.send({ type: 'guest_state', ...state });
  }

  public sendSnapshot(snap: PvpStateSnapshot): void {
    this.send({ type: 'state_snapshot', s: snap });
  }

  public sendPeerSync(packet: PeerSyncPacket): void {
    this.send({ type: 'peer_sync', ...packet });
  }

  public sendHitClaim(claim: HitClaimPacket): void {
    this.send({
      type: 'hit_claim',
      hitId: claim.hitId,
      dmg: claim.dmg,
      kbx: claim.kbx ?? 0,
      kby: claim.kby ?? 0,
      stun: claim.stun ?? 0.36,
      heavy: Boolean(claim.heavy),
      pierce: Boolean(claim.pierce),
      blocked: Boolean(claim.blocked),
    });
  }

  public sendCutsceneStart(pkt: CutsceneSyncPacket): void {
    this.send({
      type: 'cutscene_start',
      duration: pkt.duration,
      fighterId: pkt.fighterId,
    });
  }

  public disconnect(): void {
    this.intentionalDisconnect = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.state = {
      connected: false,
      connecting: false,
      roomCode: '',
      slot: null,
      pingMs: null,
      error: null,
      opponentLeft: false,
      players: { host: null, guest: null },
    };
    this.emit();
  }
}
