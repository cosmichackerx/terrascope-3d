import crypto from 'node:crypto';
import type {
  MultiplayerRoomMode,
  MultiplayerSessionInfo,
  RaceLeaderboardEntry,
  RemotePlayerState,
  SessionChatMessage,
  TerrainWaypoint,
  VehicleType,
} from '../geo/types';
import type { WsConnection } from './rfc6455';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const PLAYER_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#22d3ee'];

interface RoomState {
  info: MultiplayerSessionInfo;
  players: Map<string, RemotePlayerState>;
  connections: Map<string, { conn: WsConnection; pilotId: string }>;
  leaderboard: Map<string, RaceLeaderboardEntry>;
  sharedWaypoints: TerrainWaypoint[];
  emptySince: number | null;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function generateSessionCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(Math.max(0, Math.min(0.9999, rng())) * CODE_ALPHABET.length);
    code += CODE_ALPHABET[idx];
  }
  return code;
}

function sanitizeText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

function sanitizeVehicleType(value: unknown): VehicleType {
  if (
    value === 'aeroplane' ||
    value === 'fighter' ||
    value === 'balloon' ||
    value === 'helicopter' ||
    value === 'boat' ||
    value === 'car' ||
    value === 'bike'
  ) {
    return value;
  }
  return 'aeroplane';
}

function numOr(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

export class MultiplayerHub {
  private rooms = new Map<string, RoomState>();
  private connMembership = new Map<string, { code: string; pilotId: string }>();

  createSession(params: {
    sessionName?: string;
    hostCallsign?: string;
    regionId?: string;
    isPrivate?: boolean;
    roomMode?: MultiplayerRoomMode;
  }): MultiplayerSessionInfo {
    let code = generateSessionCode();
    while (this.rooms.has(code)) {
      code = generateSessionCode();
    }
    const roomMode: MultiplayerRoomMode =
      params.roomMode === 'race' || params.roomMode === 'formation' ? params.roomMode : 'freeflight';
    const info: MultiplayerSessionInfo = {
      code,
      sessionName: sanitizeText(params.sessionName, `Flight Session ${code}`, 42),
      hostCallsign: sanitizeText(params.hostCallsign, 'HOST-01', 16).toUpperCase(),
      regionId: sanitizeText(params.regionId, 'islamabad', 28),
      isPrivate: params.isPrivate !== false,
      roomMode,
      createdAt: Date.now(),
      playerCount: 0,
    };
    this.rooms.set(code, {
      info,
      players: new Map(),
      connections: new Map(),
      leaderboard: new Map(),
      sharedWaypoints: [],
      emptySince: Date.now(),
    });
    return info;
  }

  getSessionInfo(rawCode: string): MultiplayerSessionInfo | null {
    const code = normalizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) return null;
    return {
      ...room.info,
      playerCount: room.players.size,
    };
  }

  getStats(): { activeSessions: number; activePilots: number } {
    let activePilots = 0;
    for (const room of this.rooms.values()) {
      activePilots += room.players.size;
    }
    return { activeSessions: this.rooms.size, activePilots };
  }

  pruneExpiredRooms(maxIdleMs = 15 * 60 * 1000): number {
    const now = Date.now();
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      if (room.players.size === 0 && room.emptySince && now - room.emptySince > maxIdleMs) {
        this.rooms.delete(code);
        removed++;
      }
    }
    return removed;
  }

  private broadcastToRoom(
    room: RoomState,
    payload: unknown,
    excludeConnId?: string,
  ): void {
    for (const [cid, entry] of room.connections.entries()) {
      if (excludeConnId && cid === excludeConnId) continue;
      entry.conn.sendJson(payload);
    }
  }

  private joinRoomInternal(
    conn: WsConnection,
    room: RoomState,
    rawPilot: Record<string, unknown>,
  ): void {
    // Leave any previous room this socket belonged to
    this.leaveConnection(conn.id);

    const pilotId = sanitizeText(rawPilot.pilotId, conn.id, 48);
    const callsign = sanitizeText(rawPilot.callsign, 'PILOT-01', 16).toUpperCase();
    const vehicleType = sanitizeVehicleType(rawPilot.vehicleType);
    const regionId = sanitizeText(rawPilot.regionId, room.info.regionId, 28);
    const color =
      typeof rawPilot.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawPilot.color)
        ? rawPilot.color
        : PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];

    const player: RemotePlayerState = {
      pilotId,
      callsign,
      vehicleType,
      lat: numOr(rawPilot.lat, 33.712, -89.9, 89.9),
      lng: numOr(rawPilot.lng, 73.052, -180, 180),
      altitudeM: numOr(rawPilot.altitudeM, 2850, -200, 30000),
      headingDeg: numOr(rawPilot.headingDeg, 35, 0, 360),
      pitchDeg: numOr(rawPilot.pitchDeg, 0, -85, 85),
      rollDeg: numOr(rawPilot.rollDeg, 0, -85, 85),
      speedKnots: numOr(rawPilot.speedKnots, 165, 0, 900),
      color,
      regionId,
      updatedAt: Date.now(),
    };

    room.emptySince = null;
    room.players.set(pilotId, player);
    room.connections.set(conn.id, { conn, pilotId });
    room.info.playerCount = room.players.size;
    this.connMembership.set(conn.id, { code: room.info.code, pilotId });

    // Send authoritative room state to the joining client
    conn.sendJson({
      type: 'session:joined',
      session: { ...room.info, playerCount: room.players.size },
      pilotId,
      players: Array.from(room.players.values()),
      leaderboard: Array.from(room.leaderboard.values()),
      sharedWaypoints: room.sharedWaypoints,
    });

    // Notify existing room members idempotently
    this.broadcastToRoom(
      room,
      {
        type: 'player:joined',
        code: room.info.code,
        player,
        playerCount: room.players.size,
      },
      conn.id,
    );
  }

  handleMessage(conn: WsConnection, rawText: string): void {
    let msg: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object') return;
      msg = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';

    if (type === 'session:create') {
      const roomMode: MultiplayerRoomMode =
        msg.roomMode === 'race' || msg.roomMode === 'formation' ? msg.roomMode : 'freeflight';
      const info = this.createSession({
        sessionName: typeof msg.sessionName === 'string' ? msg.sessionName : undefined,
        hostCallsign: typeof msg.callsign === 'string' ? msg.callsign : undefined,
        regionId: typeof msg.regionId === 'string' ? msg.regionId : undefined,
        isPrivate: msg.isPrivate !== false,
        roomMode,
      });
      const room = this.rooms.get(info.code);
      if (room) {
        this.joinRoomInternal(conn, room, msg);
      }
      return;
    }

    if (type === 'session:join') {
      const code = normalizeRoomCode(typeof msg.code === 'string' ? msg.code : '');
      const room = this.rooms.get(code);
      if (!room) {
        conn.sendJson({
          type: 'session:error',
          message: `Private session "${code || 'UNKNOWN'}" was not found.`,
        });
        return;
      }
      this.joinRoomInternal(conn, room, msg);
      return;
    }

    if (type === 'player:telemetry') {
      const member = this.connMembership.get(conn.id);
      if (!member) return;
      const room = this.rooms.get(member.code);
      if (!room) return;
      const existing = room.players.get(member.pilotId);
      if (!existing) return;

      const t = (msg.telemetry && typeof msg.telemetry === 'object' ? msg.telemetry : msg) as Record<
        string,
        unknown
      >;
      const updated: RemotePlayerState = {
        ...existing,
        callsign: sanitizeText(t.callsign, existing.callsign, 16).toUpperCase(),
        vehicleType: t.vehicleType ? sanitizeVehicleType(t.vehicleType) : existing.vehicleType,
        lat: numOr(t.lat, existing.lat, -89.9, 89.9),
        lng: numOr(t.lng, existing.lng, -180, 180),
        altitudeM: numOr(t.altitudeM, existing.altitudeM, -200, 30000),
        headingDeg: numOr(t.headingDeg, existing.headingDeg, 0, 360),
        pitchDeg: numOr(t.pitchDeg, existing.pitchDeg, -85, 85),
        rollDeg: numOr(t.rollDeg, existing.rollDeg, -85, 85),
        speedKnots: numOr(t.speedKnots, existing.speedKnots, 0, 900),
        regionId: sanitizeText(t.regionId, existing.regionId, 28),
        updatedAt: Date.now(),
      };
      room.players.set(member.pilotId, updated);
      this.broadcastToRoom(
        room,
        {
          type: 'player:updated',
          code: room.info.code,
          player: updated,
        },
        conn.id,
      );
      return;
    }

    if (type === 'session:chat') {
      const member = this.connMembership.get(conn.id);
      if (!member) return;
      const room = this.rooms.get(member.code);
      if (!room) return;
      const existing = room.players.get(member.pilotId);
      if (!existing) return;
      const text = sanitizeText(msg.text, '', 140);
      if (!text) return;
      const chat: SessionChatMessage = {
        id: crypto.randomUUID(),
        pilotId: member.pilotId,
        callsign: existing.callsign,
        text,
        sentAt: Date.now(),
      };
      this.broadcastToRoom(room, {
        type: 'session:chat',
        code: room.info.code,
        chat,
      });
      return;
    }

    if (type === 'race:progress') {
      const member = this.connMembership.get(conn.id);
      if (!member) return;
      const room = this.rooms.get(member.code);
      if (!room) return;
      const existing = room.players.get(member.pilotId);
      if (!existing) return;
      const entry: RaceLeaderboardEntry = {
        pilotId: member.pilotId,
        callsign: existing.callsign,
        checkpointIdx: Math.round(numOr(msg.checkpointIdx, 0, 0, 50)),
        elapsedMs: Math.round(numOr(msg.elapsedMs, 0, 0, 3_600_000)),
        finished: Boolean(msg.finished),
        formationBonusXp: Math.round(numOr(msg.formationBonusXp, 0, 0, 10_000)),
      };
      room.leaderboard.set(member.pilotId, entry);
      const sorted = Array.from(room.leaderboard.values()).sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (a.checkpointIdx !== b.checkpointIdx) return b.checkpointIdx - a.checkpointIdx;
        return a.elapsedMs - b.elapsedMs;
      });
      this.broadcastToRoom(room, {
        type: 'race:leaderboard',
        code: room.info.code,
        leaderboard: sorted,
      });
      return;
    }

    if (type === 'waypoints:share' && Array.isArray(msg.waypoints)) {
      const member = this.connMembership.get(conn.id);
      if (!member) return;
      const room = this.rooms.get(member.code);
      if (!room) return;
      const existing = room.players.get(member.pilotId);
      if (!existing) return;
      const cleaned: TerrainWaypoint[] = msg.waypoints
        .slice(0, 12)
        .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
        .map((w, idx) => ({
          id: sanitizeText(w.id, `swp-${idx}`, 28),
          index: idx + 1,
          label: sanitizeText(w.label, `WP-${idx + 1}`, 24),
          lat: numOr(w.lat, 0, -89.9, 89.9),
          lng: numOr(w.lng, 0, -180, 180),
          elevationM: numOr(w.elevationM, 0, -200, 9000),
          targetAltM: numOr(w.targetAltM, 1200, 0, 20000),
        }));
      room.sharedWaypoints = cleaned;
      this.broadcastToRoom(
        room,
        {
          type: 'waypoints:shared',
          code: room.info.code,
          fromCallsign: existing.callsign,
          waypoints: cleaned,
        },
        conn.id,
      );
      return;
    }

    if (type === 'radio:callout') {
      const member = this.connMembership.get(conn.id);
      if (!member) return;
      const room = this.rooms.get(member.code);
      if (!room) return;
      const existing = room.players.get(member.pilotId);
      if (!existing) return;
      const callout = sanitizeText(msg.callout, '', 64);
      if (!callout) return;
      const chat: SessionChatMessage = {
        id: crypto.randomUUID(),
        pilotId: member.pilotId,
        callsign: existing.callsign,
        text: `[RADIO] ${callout}`,
        sentAt: Date.now(),
      };
      this.broadcastToRoom(room, {
        type: 'radio:callout',
        code: room.info.code,
        pilotId: member.pilotId,
        callsign: existing.callsign,
        callout,
        chat,
      });
      return;
    }

    if (type === 'session:leave') {
      this.leaveConnection(conn.id);
      conn.sendJson({ type: 'session:left' });
    }
  }

  leaveConnection(connId: string): void {
    const member = this.connMembership.get(connId);
    if (!member) return;
    this.connMembership.delete(connId);

    const room = this.rooms.get(member.code);
    if (!room) return;
    room.connections.delete(connId);

    // Only remove player if no other active connection in the room holds that pilotId
    let stillConnected = false;
    for (const entry of room.connections.values()) {
      if (entry.pilotId === member.pilotId) {
        stillConnected = true;
        break;
      }
    }
    if (!stillConnected) {
      room.players.delete(member.pilotId);
      room.info.playerCount = room.players.size;
      if (room.players.size === 0) {
        room.emptySince = Date.now();
      }
      this.broadcastToRoom(room, {
        type: 'player:left',
        code: room.info.code,
        pilotId: member.pilotId,
        playerCount: room.players.size,
      });
    }
  }
}
