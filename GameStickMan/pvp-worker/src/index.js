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
]);

const ROOM_CODE_RE = /^[A-Z0-9]{4}$/;
const MAX_FRAME_BYTES = 16384;
const MAX_MSGS_PER_SEC = 120;

function isAllowedOrigin(origin) {
  if (!origin || origin === 'null') return false;
  if (origin === 'https://crimson-edge.pages.dev') return true;
  if (/^https:\/\/[a-z0-9-]+\.crimson-edge\.pages\.dev$/.test(origin)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin)) return true;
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
          for (const info of this.clients.values()) { info.rematch = false; info.lastGuestStateSeq = -1; }
          this.broadcast({
            type: 'match_start',
            hostFighter: lobby.host.fighterId,
            guestFighter: lobby.guest.fighterId,
            startTime: now + 600,
          });
        }
        break;
      }
      case 'rematch': {
        meta.rematch = true;
        const lobby = this.getLobbyState();
        this.broadcast({ type: 'lobby_update', players: lobby });
        if (lobby.host && lobby.guest && lobby.host.rematch && lobby.guest.rematch) {
          for (const info of this.clients.values()) { info.rematch = false; info.lastGuestStateSeq = -1; }
          this.started = true;
          this.broadcast({
            type: 'match_start',
            hostFighter: lobby.host.fighterId,
            guestFighter: lobby.guest.fighterId,
            startTime: now + 400,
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
