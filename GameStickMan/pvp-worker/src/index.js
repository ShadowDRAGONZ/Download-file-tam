/**
 * CRIMSON EDGE — Hardened Online 1v1 PvP WebSocket Server
 * Security controls (web-security-defender):
 *  - Strict Origin allowlist (CSWSH prevention)
 *  - Room code regex ^[A-Z0-9]{4}$ & 8-fighter allowlist
 *  - Server-authoritative slot enforcement (host/guest, max 2 players/room)
 *  - Frame size cap (16KB) + per-socket rate limiting (120 msg/s, 3-strike close 1008)
 *  - Strict security headers + exact-match CORS + zero stack trace leakage
 */

const ALLOWED_FIGHTERS = new Set([
  'crimson',
  'azure',
  'void',
  'tdl',
  'admin',
  'american',
  'strength',
  'realman',
  'physicist',
]);

const ROOM_CODE_RE = /^[A-Z0-9]{4}$/;
const ACTION_RE = /^[a-z0-9_]{1,24}$/;
const MAX_FRAME_BYTES = 16384;
const MAX_MSGS_PER_SEC = 240;

function isAllowedOrigin(origin) {
  if (!origin || origin === 'null') return false;
  if (origin === 'https://crimson-edge.pages.dev') return true;
  if (/^https:\/\/[a-z0-9-]+\.crimson-edge\.pages\.dev$/.test(origin)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin)) return true;
  // Capacitor Android/iOS native WebView exact-match origins (androidScheme: 'https')
  if (origin === 'https://localhost' || origin === 'capacitor://localhost') return true;
  return false;
}

function securityHeaders(origin) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': 'no-store',
    'X-Frame-Options': 'DENY',
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return headers;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(4);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[buf[i] % chars.length];
  return out;
}

export class MatchRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.clients = new Map(); // ws -> { slot, fighterId, ready, rematch, winStart, winCount, strikes }
    this.started = false;
    this.matchState = this.createFreshMatchState();
  }

  createFreshMatchState() {
    return {
      p1Hp: 1500,
      p2Hp: 1500,
      winner: null,
      cutsceneUntilMs: 0,
      seenHits: new Set(),
    };
  }

  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    // QuickMatch queue helper on singleton "QUEUE" room
    if (url.pathname === '/internal/quickmatch') {
      const now = Date.now();
      const pending = await this.state.storage.get('pendingRoom');
      if (pending && now - pending.createdAt < 45000) {
        await this.state.storage.delete('pendingRoom');
        return new Response(JSON.stringify({ roomCode: pending.code, matched: true }), {
          headers: { 'Content-Type': 'application/json', ...securityHeaders(origin) },
        });
      }
      const code = generateRoomCode();
      await this.state.storage.put('pendingRoom', { code, createdAt: now });
      return new Response(JSON.stringify({ roomCode: code, matched: false }), {
        headers: { 'Content-Type': 'application/json', ...securityHeaders(origin) },
      });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response(JSON.stringify({ error: 'WebSocket upgrade required' }), {
        status: 426,
        headers: { 'Content-Type': 'application/json', ...securityHeaders(origin) },
      });
    }

    if (this.clients.size >= 2) {
      return new Response(JSON.stringify({ error: 'Room is full (max 2 players)' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json', ...securityHeaders(origin) },
      });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    let hasHost = false;
    for (const info of this.clients.values()) {
      if (info.slot === 'host') hasHost = true;
    }
    const slot = hasHost ? 'guest' : 'host';
    const meta = {
      slot,
      fighterId: slot === 'host' ? 'crimson' : 'azure',
      ready: false,
      rematch: false,
      winStart: Date.now(),
      winCount: 0,
      strikes: 0,
      lastGuestStateSeq: -1,
      lastSyncSeq: -1,
      lastHitMs: 0,
      lastCutsceneMs: 0,
    };
    this.clients.set(server, meta);

    this.sendSafe(server, {
      type: 'welcome',
      slot,
      roomCode: url.searchParams.get('code') || 'ROOM',
      players: this.getLobbyState(),
    });
    this.broadcast({ type: 'lobby_update', players: this.getLobbyState() });

    server.addEventListener('message', (evt) => this.handleMessage(server, evt.data));
    server.addEventListener('close', () => this.handleDisconnect(server));
    server.addEventListener('error', () => this.handleDisconnect(server));

    return new Response(null, { status: 101, webSocket: client });
  }

  getLobbyState() {
    const out = { host: null, guest: null };
    for (const info of this.clients.values()) {
      out[info.slot] = {
        fighterId: info.fighterId,
        ready: info.ready,
        rematch: info.rematch,
      };
    }
    return out;
  }

  sendSafe(ws, payload) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket
    }
  }

  broadcast(payload, excludeWs = null) {
    const raw = JSON.stringify(payload);
    for (const ws of this.clients.keys()) {
      if (ws === excludeWs) continue;
      try {
        ws.send(raw);
      } catch {
        // Ignore
      }
    }
  }

  handleDisconnect(ws) {
    const meta = this.clients.get(ws);
    if (!meta) return;
    this.clients.delete(ws);
    this.started = false;
    this.broadcast({
      type: 'opponent_left',
      slot: meta.slot,
      players: this.getLobbyState(),
    });
  }

  handleMessage(ws, raw) {
    const meta = this.clients.get(ws);
    if (!meta) return;

    // 1. Frame size cap
    const byteLen = typeof raw === 'string' ? raw.length : raw?.byteLength ?? 0;
    if (byteLen === 0 || byteLen > MAX_FRAME_BYTES) {
      meta.strikes++;
      if (meta.strikes >= 3) {
        try { ws.close(1008, 'Payload too large'); } catch {}
      }
      return;
    }

    // 2. Per-socket sliding-window rate limiting
    const now = Date.now();
    if (now - meta.winStart >= 1000) {
      if (meta.winCount <= MAX_MSGS_PER_SEC) {
        meta.strikes = 0;
      }
      meta.winStart = now;
      meta.winCount = 0;
    }
    meta.winCount++;
    if (meta.winCount > MAX_MSGS_PER_SEC) {
      meta.strikes++;
      if (meta.strikes >= 3) {
        try { ws.close(1008, 'Rate limit exceeded'); } catch {}
      }
      return;
    }

    if (typeof raw !== 'string') return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'ping': {
        const ts = typeof msg.ts === 'number' && Number.isFinite(msg.ts) ? msg.ts : now;
        this.sendSafe(ws, { type: 'pong', ts, serverTime: now });
        break;
      }
      case 'select_fighter': {
        if (typeof msg.fighterId !== 'string' || !ALLOWED_FIGHTERS.has(msg.fighterId)) return;
        meta.fighterId = msg.fighterId;
        meta.ready = false;
        this.broadcast({ type: 'lobby_update', players: this.getLobbyState() });
        break;
      }
      case 'ready': {
        meta.ready = Boolean(msg.ready);
        const lobby = this.getLobbyState();
        this.broadcast({ type: 'lobby_update', players: lobby });
        if (lobby.host && lobby.guest && lobby.host.ready && lobby.guest.ready && !this.started) {
          this.started = true;
          this.matchState = this.createFreshMatchState();
          for (const info of this.clients.values()) { info.rematch = false; info.lastGuestStateSeq = -1; info.lastSyncSeq = -1; info.lastHitMs = 0; info.lastCutsceneMs = 0; }
          this.broadcast({
            type: 'match_start',
            hostFighter: lobby.host.fighterId,
            guestFighter: lobby.guest.fighterId,
            startTime: now + 600,
          });
          this.broadcast({
            type: 'vitals_sync',
            p1Hp: this.matchState.p1Hp,
            p2Hp: this.matchState.p2Hp,
            winner: null,
          });
        }
        break;
      }
      case 'rematch': {
        meta.rematch = true;
        const lobby = this.getLobbyState();
        this.broadcast({ type: 'lobby_update', players: lobby });
        if (lobby.host && lobby.guest && lobby.host.rematch && lobby.guest.rematch) {
          this.matchState = this.createFreshMatchState();
          for (const info of this.clients.values()) { info.rematch = false; info.lastGuestStateSeq = -1; info.lastSyncSeq = -1; info.lastHitMs = 0; info.lastCutsceneMs = 0; }
          this.started = true;
          this.broadcast({
            type: 'match_start',
            hostFighter: lobby.host.fighterId,
            guestFighter: lobby.guest.fighterId,
            startTime: now + 400,
          });
          this.broadcast({
            type: 'vitals_sync',
            p1Hp: this.matchState.p1Hp,
            p2Hp: this.matchState.p2Hp,
            winner: null,
          });
        }
        break;
      }
      case 'guest_input': {
        // Strictly enforce slot authority: ONLY guest can send guest_input
        if (meta.slot !== 'guest') return;
        const bits = typeof msg.bits === 'number' ? (msg.bits | 0) & 0x3fff : 0;
        const seq = typeof msg.seq === 'number' ? (msg.seq | 0) : 0;
        this.broadcast({ type: 'guest_input', bits, seq }, ws);
        break;
      }
      case 'host_input': {
        // Strictly enforce slot authority: ONLY host can send host_input
        if (meta.slot !== 'host') return;
        const bits = typeof msg.bits === 'number' ? (msg.bits | 0) & 0x3fff : 0;
        const seq = typeof msg.seq === 'number' ? (msg.seq | 0) : 0;
        this.broadcast({ type: 'host_input', bits, seq }, ws);
        break;
      }
      case 'guest_state': {
        // Strictly enforce slot authority: ONLY guest can send guest_state (Roblox Client Ownership)
        if (meta.slot !== 'guest') return;
        const seq = typeof msg.seq === 'number' && Number.isFinite(msg.seq) ? (msg.seq | 0) : 0;
        if (seq > 0 && seq <= meta.lastGuestStateSeq) return; // Drop out-of-order / replayed packets
        if (seq > 0) meta.lastGuestStateSeq = seq;
        const clampNum = (v, min, max, fallback) =>
          typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
        const x = clampNum(msg.x, -100, 2600, 1200);
        const y = clampNum(msg.y, -400, 1200, 620);
        const vx = clampNum(msg.vx, -3000, 3000, 0);
        const vy = clampNum(msg.vy, -3000, 3000, 0);
        const fc = msg.fc === 1 ? 1 : -1;
        const gr = Boolean(msg.gr);
        this.broadcast({ type: 'guest_state', x, y, vx, vy, fc, gr, seq }, ws);
        break;
      }
      case 'state_snapshot': {
        // Strictly enforce slot authority: ONLY host can send state_snapshot
        if (meta.slot !== 'host') return;
        if (!msg.s || typeof msg.s !== 'object') return;
        this.broadcast({ type: 'state_snapshot', s: msg.s }, ws);
        break;
      }
      case 'peer_sync': {
        // Roblox-style symmetric 50-50 peer sync: BOTH host and guest use the exact same compact packet
        const seq = typeof msg.seq === 'number' && Number.isFinite(msg.seq) ? (msg.seq | 0) : 0;
        if (seq > 0 && seq <= meta.lastSyncSeq) return; // Drop out-of-order / replayed packets
        if (seq > 0) meta.lastSyncSeq = seq;
        const clampNum = (v, min, max, fallback) =>
          typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
        const b = typeof msg.b === 'number' ? (msg.b | 0) & 0x3fff : 0;
        const x = clampNum(msg.x, -100, 2600, meta.slot === 'host' ? 720 : 1200);
        const y = clampNum(msg.y, -400, 1200, 620);
        const vx = clampNum(msg.vx, -3000, 3000, 0);
        const vy = clampNum(msg.vy, -3000, 3000, 0);
        const fc = msg.fc === 1 ? 1 : -1;
        const gr = Boolean(msg.gr);
        const act = typeof msg.act === 'string' && ACTION_RE.test(msg.act) ? msg.act : 'idle';
        const at = clampNum(msg.at, 0, 30, 0);
        const ad = clampNum(msg.ad, 0, 30, 0);
        const cs = typeof msg.cs === 'number' && Number.isFinite(msg.cs) ? Math.max(0, Math.min(4, msg.cs | 0)) : 0;
        const en = clampNum(msg.en, 0, 100, 0);
        const gd = clampNum(msg.gd, 0, 100, 100);
        const awk = clampNum(msg.awk, 0, 30, 0);
        this.broadcast(
          { type: 'peer_sync', slot: meta.slot, seq, b, x, y, vx, vy, fc, gr, act, at, ad, cs, en, gd, awk },
          ws
        );
        break;
      }
      case 'cutscene_start': {
        // Server-authoritative Awakening/Ult cutscene sync + hit immunity window (anti-abuse 8s cooldown)
        if (!this.started || this.matchState.winner) return;
        if (now - meta.lastCutsceneMs < 8000) return;
        const duration = typeof msg.duration === 'number' && Number.isFinite(msg.duration)
          ? Math.max(1.0, Math.min(16.0, msg.duration))
          : 4.5;
        const fighterId = typeof msg.fighterId === 'string' && ALLOWED_FIGHTERS.has(msg.fighterId)
          ? msg.fighterId
          : meta.fighterId;
        meta.lastCutsceneMs = now;
        this.matchState.cutsceneUntilMs = Math.max(this.matchState.cutsceneUntilMs, now + Math.round(duration * 1000));
        this.broadcast({ type: 'cutscene_start', owner: meta.slot, duration, fighterId }, ws);
        break;
      }
      case 'hit_claim': {
        // Neutral Server-Authoritative HP, KO & Interrupt arbitration (anti-one-shot, anti-spam, cutscene-immune)
        if (!this.started || this.matchState.winner) return;
        if (now < this.matchState.cutsceneUntilMs) return; // Block all hits during active Awakening cutscene
        const hitId = typeof msg.hitId === 'number' && Number.isFinite(msg.hitId) ? (msg.hitId | 0) : 0;
        const dedupKey = meta.slot + ':' + hitId;
        if (hitId > 0 && this.matchState.seenHits.has(dedupKey)) return;
        if (now - meta.lastHitMs < 35) return; // Anti-spam cooldown (max ~28 hits/sec)
        const rawDmg = typeof msg.dmg === 'number' && Number.isFinite(msg.dmg) ? msg.dmg : 0;
        if (rawDmg <= 0) return;
        const dmg = Math.max(1, Math.min(220, Math.round(rawDmg)));
        const clampNum = (v, min, max, fallback) =>
          typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
        const kbx = clampNum(msg.kbx, -1400, 1400, 0);
        const kby = clampNum(msg.kby, -900, 400, 0);
        const stun = clampNum(msg.stun, 0.12, 1.4, 0.36);
        const heavy = Boolean(msg.heavy);
        const pierce = Boolean(msg.pierce);
        const blocked = Boolean(msg.blocked);
        meta.lastHitMs = now;
        if (hitId > 0) {
          this.matchState.seenHits.add(dedupKey);
          if (this.matchState.seenHits.size > 512) this.matchState.seenHits.clear();
        }
        if (meta.slot === 'host') {
          this.matchState.p2Hp = Math.max(0, this.matchState.p2Hp - dmg);
          if (this.matchState.p2Hp <= 0) this.matchState.winner = 'player';
        } else {
          this.matchState.p1Hp = Math.max(0, this.matchState.p1Hp - dmg);
          if (this.matchState.p1Hp <= 0) this.matchState.winner = 'opponent';
        }
        this.broadcast({
          type: 'vitals_sync',
          p1Hp: this.matchState.p1Hp,
          p2Hp: this.matchState.p2Hp,
          winner: this.matchState.winner,
        });
        // Relay authoritative hit interrupt + knockback + hitstun to the victim client so skills cancel cleanly!
        this.broadcast(
          { type: 'hit_confirmed', attackerSlot: meta.slot, hitId, dmg, kbx, kby, stun, heavy, pierce, blocked },
          ws
        );
        break;
      }
      default:
        break;
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') {
      if (origin && !isAllowedOrigin(origin)) {
        return new Response('Forbidden Origin', { status: 403, headers: securityHeaders(null) });
      }
      return new Response(null, { status: 204, headers: securityHeaders(origin) });
    }

    if (url.pathname === '/health') {
      return new Response(
        JSON.stringify({ status: 'ok', service: 'crimson-edge-pvp', fighters: ALLOWED_FIGHTERS.size }),
        { headers: { 'Content-Type': 'application/json', ...securityHeaders(origin) } }
      );
    }

    // Strict CSWSH Origin check on API & WebSocket endpoints
    if (!isAllowedOrigin(origin)) {
      return new Response(JSON.stringify({ error: 'Forbidden origin' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json', ...securityHeaders(null) },
      });
    }

    if (url.pathname === '/api/quickmatch' && request.method === 'POST') {
      const id = env.MATCH_ROOM.idFromName('__QUICKMATCH_QUEUE__');
      const stub = env.MATCH_ROOM.get(id);
      return stub.fetch(new Request('https://internal/internal/quickmatch', { headers: request.headers }));
    }

    const match = url.pathname.match(/^\/ws\/room\/([A-Za-z0-9]+)$/);
    if (match) {
      const code = match[1].toUpperCase();
      if (!ROOM_CODE_RE.test(code)) {
        return new Response(JSON.stringify({ error: 'Invalid room code (must be 4 alphanumeric chars)' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...securityHeaders(origin) },
        });
      }
      const id = env.MATCH_ROOM.idFromName(code);
      const stub = env.MATCH_ROOM.get(id);
      const forwardUrl = new URL(request.url);
      forwardUrl.searchParams.set('code', code);
      return stub.fetch(new Request(forwardUrl.toString(), request));
    }

    return new Response(JSON.stringify({ error: 'Not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', ...securityHeaders(origin) },
    });
  },
};
