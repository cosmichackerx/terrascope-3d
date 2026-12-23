import type {
  MultiplayerRoomMode,
  MultiplayerSessionInfo,
  RaceLeaderboardEntry,
  RemotePlayerState,
  SessionChatMessage,
  TerrainWaypoint,
  VehicleType,
} from './types';

export function normalizeSessionCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function buildSessionShareUrl(origin: string, code: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanCode = normalizeSessionCode(code);
  return `${cleanOrigin}/?session=${encodeURIComponent(cleanCode)}`;
}

export type MultiplayerConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export interface MultiplayerClientCallbacks {
  onConnectionChange?: (state: MultiplayerConnectionState) => void;
  onSessionJoined?: (
    session: MultiplayerSessionInfo,
    selfPilotId: string,
    players: RemotePlayerState[],
  ) => void;
  onPlayersChange?: (players: RemotePlayerState[], playerCount: number) => void;
  onChatMessage?: (chat: SessionChatMessage) => void;
  onLeaderboardChange?: (entries: RaceLeaderboardEntry[]) => void;
  onSharedWaypoints?: (fromCallsign: string, waypoints: TerrainWaypoint[]) => void;
  onRadioCallout?: (callsign: string, callout: string, chat: SessionChatMessage) => void;
  onSessionLeft?: () => void;
  onError?: (message: string) => void;
}

export interface TelemetryPayload {
  callsign: string;
  vehicleType: VehicleType;
  lat: number;
  lng: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  speedKnots: number;
  regionId: string;
}

type QueuedAction = Record<string, unknown>;

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private state: MultiplayerConnectionState = 'disconnected';
  private callbacks: MultiplayerClientCallbacks;
  private pilotId: string;
  private currentSession: MultiplayerSessionInfo | null = null;
  private players = new Map<string, RemotePlayerState>();
  private pendingQueue: QueuedAction[] = [];
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private manuallyClosed = false;
  private lastJoinSpec:
    | { mode: 'create'; sessionName: string; callsign: string; regionId: string; telemetry: TelemetryPayload }
    | { mode: 'join'; code: string; callsign: string; regionId: string; telemetry: TelemetryPayload }
    | null = null;

  constructor(pilotId: string, callbacks: MultiplayerClientCallbacks = {}) {
    this.pilotId = pilotId;
    this.callbacks = callbacks;
  }

  getConnectionState(): MultiplayerConnectionState {
    return this.state;
  }

  getSelfPilotId(): string {
    return this.pilotId;
  }

  getCurrentSession(): MultiplayerSessionInfo | null {
    return this.currentSession;
  }

  getRemotePlayers(): RemotePlayerState[] {
    return Array.from(this.players.values()).filter((p) => p.pilotId !== this.pilotId);
  }

  getAllPlayers(): RemotePlayerState[] {
    return Array.from(this.players.values());
  }

  private setState(next: MultiplayerConnectionState): void {
    this.state = next;
    this.callbacks.onConnectionChange?.(next);
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws/multiplayer`;
  }

  connect(): void {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manuallyClosed = false;
    this.setState(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    const socket = new WebSocket(this.getWsUrl());
    this.ws = socket;

    socket.onopen = () => {
      this.reconnectAttempts = 0;
      this.setState('connected');
      if (this.lastJoinSpec && this.currentSession) {
        if (this.lastJoinSpec.mode === 'join') {
          this.sendImmediate({
            type: 'session:join',
            code: this.lastJoinSpec.code,
            pilotId: this.pilotId,
            ...this.lastJoinSpec.telemetry,
          });
        }
      }
      while (this.pendingQueue.length > 0) {
        const next = this.pendingQueue.shift();
        if (next) this.sendImmediate(next);
      }
    };

    socket.onmessage = (evt) => {
      if (typeof evt.data !== 'string') return;
      this.handleServerMessage(evt.data);
    };

    socket.onerror = () => {
      // onclose handles reconnect cleanly
    };

    socket.onclose = () => {
      if (this.ws === socket) {
        this.ws = null;
      }
      if (this.manuallyClosed) {
        this.setState('disconnected');
        return;
      }
      if (this.currentSession || this.pendingQueue.length > 0) {
        this.scheduleReconnect();
      } else {
        this.setState('disconnected');
      }
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.manuallyClosed) return;
    this.reconnectAttempts = Math.min(6, this.reconnectAttempts + 1);
    const delayMs = Math.min(8000, 500 * Math.pow(1.7, this.reconnectAttempts - 1));
    this.setState('reconnecting');
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private sendImmediate(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private sendOrQueue(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return;
    }
    this.pendingQueue.push(payload);
    this.connect();
  }

  createPrivateSession(
    sessionName: string,
    telemetry: TelemetryPayload,
    roomMode: MultiplayerRoomMode = 'freeflight',
  ): void {
    this.lastJoinSpec = {
      mode: 'create',
      sessionName,
      callsign: telemetry.callsign,
      regionId: telemetry.regionId,
      telemetry,
    };
    this.sendOrQueue({
      type: 'session:create',
      pilotId: this.pilotId,
      sessionName,
      roomMode,
      isPrivate: true,
      ...telemetry,
    });
  }

  joinSession(code: string, telemetry: TelemetryPayload): void {
    const cleanCode = normalizeSessionCode(code);
    if (!cleanCode) {
      this.callbacks.onError?.('Enter a valid session code.');
      return;
    }
    this.lastJoinSpec = {
      mode: 'join',
      code: cleanCode,
      callsign: telemetry.callsign,
      regionId: telemetry.regionId,
      telemetry,
    };
    this.sendOrQueue({
      type: 'session:join',
      code: cleanCode,
      pilotId: this.pilotId,
      ...telemetry,
    });
  }

  sendTelemetry(telemetry: TelemetryPayload): void {
    if (!this.currentSession) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.sendImmediate({
      type: 'player:telemetry',
      telemetry,
    });
  }

  sendRaceProgress(progress: {
    checkpointIdx: number;
    elapsedMs: number;
    finished: boolean;
    formationBonusXp?: number;
  }): void {
    if (!this.currentSession) return;
    this.sendOrQueue({
      type: 'race:progress',
      ...progress,
    });
  }

  shareWaypoints(waypoints: TerrainWaypoint[]): void {
    if (!this.currentSession || waypoints.length === 0) return;
    this.sendOrQueue({
      type: 'waypoints:share',
      waypoints,
    });
  }

  sendRadioCallout(callout: string): void {
    if (!this.currentSession || !callout.trim()) return;
    this.sendOrQueue({
      type: 'radio:callout',
      callout: callout.trim().slice(0, 64),
    });
  }

  sendChat(text: string): void {
    if (!this.currentSession || !text.trim()) return;
    this.sendOrQueue({
      type: 'session:chat',
      text: text.trim().slice(0, 140),
    });
  }

  leaveSession(): void {
    this.lastJoinSpec = null;
    this.currentSession = null;
    this.players.clear();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendImmediate({ type: 'session:leave' });
    }
    this.callbacks.onPlayersChange?.([], 0);
    this.callbacks.onSessionLeft?.();
  }

  disconnect(): void {
    this.manuallyClosed = true;
    this.lastJoinSpec = null;
    this.currentSession = null;
    this.players.clear();
    this.pendingQueue = [];
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'client disconnect');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setState('disconnected');
  }

  private handleServerMessage(rawText: string): void {
    let msg: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object') return;
      msg = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';

    if (type === 'session:joined' && msg.session && typeof msg.session === 'object') {
      const session = msg.session as MultiplayerSessionInfo;
      const players = Array.isArray(msg.players) ? (msg.players as RemotePlayerState[]) : [];
      this.currentSession = session;
      if (this.lastJoinSpec && this.lastJoinSpec.mode === 'create') {
        this.lastJoinSpec = {
          mode: 'join',
          code: session.code,
          callsign: this.lastJoinSpec.callsign,
          regionId: this.lastJoinSpec.regionId,
          telemetry: this.lastJoinSpec.telemetry,
        };
      }
      this.players.clear();
      for (const p of players) {
        this.players.set(p.pilotId, p);
      }
      this.callbacks.onSessionJoined?.(session, this.pilotId, this.getRemotePlayers());
      this.callbacks.onPlayersChange?.(this.getRemotePlayers(), this.players.size);
      if (Array.isArray(msg.leaderboard)) {
        this.callbacks.onLeaderboardChange?.(msg.leaderboard as RaceLeaderboardEntry[]);
      }
      if (Array.isArray(msg.sharedWaypoints) && msg.sharedWaypoints.length > 0) {
        this.callbacks.onSharedWaypoints?.(session.hostCallsign, msg.sharedWaypoints as TerrainWaypoint[]);
      }
      return;
    }

    if (type === 'race:leaderboard' && Array.isArray(msg.leaderboard)) {
      this.callbacks.onLeaderboardChange?.(msg.leaderboard as RaceLeaderboardEntry[]);
      return;
    }

    if (type === 'waypoints:shared' && Array.isArray(msg.waypoints)) {
      const from = typeof msg.fromCallsign === 'string' ? msg.fromCallsign : 'TEAM';
      this.callbacks.onSharedWaypoints?.(from, msg.waypoints as TerrainWaypoint[]);
      return;
    }

    if (type === 'radio:callout' && msg.chat && typeof msg.chat === 'object') {
      const callsign = typeof msg.callsign === 'string' ? msg.callsign : 'PILOT';
      const callout = typeof msg.callout === 'string' ? msg.callout : '';
      this.callbacks.onRadioCallout?.(callsign, callout, msg.chat as SessionChatMessage);
      return;
    }

    if (type === 'player:joined' && msg.player && typeof msg.player === 'object') {
      const player = msg.player as RemotePlayerState;
      this.players.set(player.pilotId, player);
      if (this.currentSession) {
        this.currentSession = {
          ...this.currentSession,
          playerCount: this.players.size,
        };
      }
      this.callbacks.onPlayersChange?.(this.getRemotePlayers(), this.players.size);
      return;
    }

    if (type === 'player:updated' && msg.player && typeof msg.player === 'object') {
      const player = msg.player as RemotePlayerState;
      this.players.set(player.pilotId, player);
      this.callbacks.onPlayersChange?.(this.getRemotePlayers(), this.players.size);
      return;
    }

    if (type === 'player:left' && typeof msg.pilotId === 'string') {
      this.players.delete(msg.pilotId);
      if (this.currentSession) {
        this.currentSession = {
          ...this.currentSession,
          playerCount: this.players.size,
        };
      }
      this.callbacks.onPlayersChange?.(this.getRemotePlayers(), this.players.size);
      return;
    }

    if (type === 'session:chat' && msg.chat && typeof msg.chat === 'object') {
      this.callbacks.onChatMessage?.(msg.chat as SessionChatMessage);
      return;
    }

    if (type === 'session:left') {
      this.currentSession = null;
      this.players.clear();
      this.callbacks.onPlayersChange?.([], 0);
      this.callbacks.onSessionLeft?.();
      return;
    }

    if (type === 'session:error' && typeof msg.message === 'string') {
      this.callbacks.onError?.(msg.message);
    }
  }
}
