import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  LogOut,
  Navigation,
  Plane,
  Radio,
  Send,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  buildSessionShareUrl,
  normalizeSessionCode,
  type MultiplayerConnectionState,
} from '../geo/multiplayerClient';
import type {
  MultiplayerRoomMode,
  MultiplayerSessionInfo,
  RaceLeaderboardEntry,
  RemotePlayerState,
  SessionChatMessage,
} from '../geo/types';

interface MultiplayerLobbyModalProps {
  open: boolean;
  connectionState: MultiplayerConnectionState;
  session: MultiplayerSessionInfo | null;
  selfPilotId: string;
  pilotCallsign: string;
  remotePlayers: RemotePlayerState[];
  chatMessages: SessionChatMessage[];
  leaderboard?: RaceLeaderboardEntry[];
  roomMode?: MultiplayerRoomMode;
  errorMessage: string | null;
  onChangeCallsign: (callsign: string) => void;
  onCreateSession: (sessionName: string, roomMode?: MultiplayerRoomMode) => void;
  onJoinSession: (code: string) => void;
  onLeaveSession: () => void;
  onSendChat: (text: string) => void;
  onSendRadioCallout?: (callout: string) => void;
  onShareWaypoints?: () => void;
  onLocatePlayer: (player: RemotePlayerState) => void;
  onSpectatePlayer?: (player: RemotePlayerState, mode: 'follow' | 'tower') => void;
  onLaunchPilotInSession: () => void;
  onClose: () => void;
}

export function MultiplayerLobbyModal({
  open,
  connectionState,
  session,
  selfPilotId,
  pilotCallsign,
  remotePlayers,
  chatMessages,
  leaderboard = [],
  roomMode = 'freeflight',
  errorMessage,
  onChangeCallsign,
  onCreateSession,
  onJoinSession,
  onLeaveSession,
  onSendChat,
  onSendRadioCallout,
  onShareWaypoints,
  onLocatePlayer,
  onSpectatePlayer,
  onLaunchPilotInSession,
  onClose,
}: MultiplayerLobbyModalProps) {
  const [sessionName, setSessionName] = useState('Alpine Wing');
  const [selectedRoomMode, setSelectedRoomMode] = useState<MultiplayerRoomMode>(roomMode);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [chatText, setChatText] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  const copyText = (text: string, kind: 'code' | 'link') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedType(kind);
    window.setTimeout(() => setCopiedType(null), 1800);
  };

  const shareUrl =
    session && typeof window !== 'undefined'
      ? buildSessionShareUrl(window.location.origin, session.code)
      : '';

  const connLabel =
    connectionState === 'connected'
      ? 'WebSocket Live'
      : connectionState === 'connecting'
        ? 'Connecting…'
        : connectionState === 'reconnecting'
          ? 'Reconnecting…'
          : 'Ready';

  const connColor =
    connectionState === 'connected'
      ? 'text-emerald-300 border-emerald-400/35 bg-emerald-500/15'
      : connectionState === 'reconnecting' || connectionState === 'connecting'
        ? 'text-amber-300 border-amber-400/35 bg-amber-500/15'
        : 'text-slate-300 border-white/15 bg-white/8';

  return (
    <div
      data-testid="multiplayer-lobby-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Multiplayer Private Flight Session Lobby"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/72 backdrop-blur-sm px-4 py-6 pointer-events-auto overflow-y-auto"
    >
      <div className="w-full max-w-2xl hud-glass-elevated !border-emerald-400/30 rounded-2xl p-5 text-slate-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold uppercase tracking-wider">
              <Users className="w-4 h-4" aria-hidden="true" />
              <span>Multiplayer Flight Lobby</span>
              <span
                data-testid="mp-connection-badge"
                className={`px-2 py-0.5 rounded-md border text-[10px] font-mono-tabular ${connColor}`}
              >
                {connLabel}
              </span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-white mt-0.5">
              {session
                ? `${session.sessionName} · Private Airspace`
                : 'Create or Join a Private Flight Session'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="mp-modal-close"
            aria-label="Close multiplayer lobby"
            className="hud-btn p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Pilot Identity */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Shield className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <span>Your Callsign:</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={pilotCallsign}
              maxLength={14}
              onChange={(e) => onChangeCallsign(e.target.value.toUpperCase())}
              data-testid="mp-callsign-input"
              aria-label="Multiplayer pilot callsign"
              className="w-36 bg-[#131b26] border border-white/15 focus:border-emerald-400 rounded-md px-2.5 py-1 text-xs font-mono-tabular font-semibold text-sky-300 uppercase outline-none"
            />
            <span className="text-[10px] font-mono-tabular text-slate-500">
              ID {selfPilotId.replace(/^pilot-/, '').slice(0, 6)}
            </span>
          </div>
        </div>

        {errorMessage && (
          <div
            data-testid="mp-error-banner"
            className="mt-3 px-3 py-2 rounded-lg bg-rose-500/18 border border-rose-400/40 text-xs text-rose-200"
          >
            {errorMessage}
          </div>
        )}

        {!session ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            {/* Create Private Session */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onCreateSession(sessionName.trim() || 'Private Flight', selectedRoomMode);
              }}
              className="bg-white/[0.04] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold uppercase tracking-wider">
                  <Radio className="w-4 h-4" aria-hidden="true" />
                  <span>Host Private Session</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Generate a shareable 6-character code so friends can fly alongside you on the 3D
                  Cesium globe in real time.
                </p>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">Session Name</span>
                  <input
                    type="text"
                    value={sessionName}
                    maxLength={36}
                    onChange={(e) => setSessionName(e.target.value)}
                    data-testid="mp-session-name-input"
                    placeholder="e.g. Margalla Formation"
                    className="w-full bg-white/[0.05] border border-white/15 focus:border-emerald-400 rounded-lg px-3 py-2 text-xs text-white outline-none"
                  />
                </label>
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  {(
                    [
                      { id: 'freeflight', label: 'Free Flight' },
                      { id: 'race', label: 'Air Race' },
                      { id: 'formation', label: 'Formation' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setSelectedRoomMode(mode.id)}
                      className={`py-1 rounded-md text-[10.5px] font-medium cursor-pointer border ${
                        selectedRoomMode === mode.id
                          ? 'bg-emerald-500/22 border-emerald-400/50 text-emerald-200 font-semibold'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                data-testid="mp-create-session-btn"
                className="hud-btn w-full py-2 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 text-slate-950 text-xs font-semibold cursor-pointer shadow-sm"
              >
                Create Private Session
              </button>
            </form>

            {/* Join Existing Session */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const normalized = normalizeSessionCode(joinCodeInput);
                if (normalized) onJoinSession(normalized);
              }}
              className="bg-white/[0.04] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sky-300 text-xs font-semibold uppercase tracking-wider">
                  <Navigation className="w-4 h-4" aria-hidden="true" />
                  <span>Join via Code</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Enter a 6-character flight code shared by another pilot to sync positions and
                  aircraft trails.
                </p>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">Session Code</span>
                  <input
                    type="text"
                    value={joinCodeInput}
                    maxLength={8}
                    onChange={(e) => setJoinCodeInput(normalizeSessionCode(e.target.value))}
                    data-testid="mp-join-code-input"
                    placeholder="ABC234"
                    className="w-full bg-white/[0.05] border border-white/15 focus:border-sky-400 rounded-lg px-3 py-2 text-sm font-mono-tabular font-bold tracking-widest text-white uppercase outline-none"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={normalizeSessionCode(joinCodeInput).length < 4}
                data-testid="mp-join-session-btn"
                className="hud-btn w-full py-2 rounded-xl bg-gradient-to-b from-sky-400 to-sky-500 hover:from-sky-300 hover:to-sky-400 disabled:bg-white/10 disabled:bg-none disabled:text-slate-500 text-slate-950 text-xs font-semibold cursor-pointer shadow-sm"
              >
                Join Private Session
              </button>
            </form>
          </div>
        ) : (
          <div className="mt-4 space-y-3.5">
            {/* Shareable Session Code Card */}
            <div className="bg-emerald-950/30 border border-emerald-400/35 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
                  Private Session Code · {remotePlayers.length + 1} Connected
                </div>
                <div
                  data-testid="mp-session-code"
                  className="text-2xl font-mono-tabular font-bold tracking-[0.22em] text-white mt-0.5"
                >
                  {session.code}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(session.code, 'code')}
                  data-testid="mp-copy-code-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/18 text-xs font-medium text-white cursor-pointer"
                >
                  {copiedType === 'code' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                  )}
                  <span>{copiedType === 'code' ? 'Copied' : 'Copy Code'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyText(shareUrl, 'link')}
                  data-testid="mp-copy-link-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-medium text-emerald-200 cursor-pointer"
                >
                  {copiedType === 'link' ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedType === 'link' ? 'Link Copied' : 'Share Invite Link'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Live Session Pilot Roster */}
              <div className="bg-white/4 border border-white/10 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  <span>Active Pilots ({remotePlayers.length + 1})</span>
                  <span className="text-emerald-300 font-mono-tabular">LIVE SYNC</span>
                </div>

                <div
                  data-testid="mp-player-roster"
                  className="space-y-1.5 max-h-44 overflow-y-auto terra-scroll pr-1"
                >
                  <div className="flex items-center justify-between px-2.5 py-2 rounded-md bg-sky-500/14 border border-sky-400/30 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono-tabular font-semibold text-sky-200 truncate">
                        {pilotCallsign} <span className="text-[10px] text-sky-400">(YOU)</span>
                      </div>
                      <div className="text-[10px] text-slate-400">Broadcasting live telemetry</div>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-[10px] font-mono-tabular text-sky-200">
                      LOCAL
                    </span>
                  </div>

                  {remotePlayers.length === 0 ? (
                    <div className="px-2.5 py-4 text-center text-[11px] text-slate-400">
                      Waiting for another pilot to join with code{' '}
                      <strong className="text-white font-mono-tabular">{session.code}</strong>.
                    </div>
                  ) : (
                    remotePlayers.map((rp) => (
                      <div
                        key={rp.pilotId}
                        data-testid={`mp-remote-player-${rp.pilotId}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-white/5 border border-white/8 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-mono-tabular font-semibold text-white truncate">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: rp.color }}
                              aria-hidden="true"
                            />
                            <span>{rp.callsign}</span>
                          </div>
                          <div className="text-[10px] font-mono-tabular text-slate-400">
                            {rp.vehicleType.toUpperCase()} · {Math.round(rp.speedKnots)}kt ·{' '}
                            {Math.round(rp.altitudeM)}m
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onLocatePlayer(rp)}
                            data-testid={`mp-locate-${rp.pilotId}`}
                            className="px-2 py-1 rounded bg-white/10 hover:bg-sky-500/25 text-[10.5px] font-medium text-sky-200 cursor-pointer"
                          >
                            Locate
                          </button>
                          {onSpectatePlayer && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onSpectatePlayer(rp, 'follow');
                                  onClose();
                                }}
                                className="px-1.5 py-1 rounded bg-white/8 hover:bg-emerald-500/25 text-[10px] font-medium text-emerald-200 cursor-pointer"
                                title="Follow Chase Spectator Cam"
                              >
                                Follow
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onSpectatePlayer(rp, 'tower');
                                  onClose();
                                }}
                                className="px-1.5 py-1 rounded bg-white/8 hover:bg-amber-500/25 text-[10px] font-medium text-amber-200 cursor-pointer"
                                title="ATC Control Tower Cam"
                              >
                                Tower
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {leaderboard.length > 0 && (
                  <div className="pt-2 border-t border-white/10">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300 mb-1">
                      Race &amp; Formation Splits ({session.roomMode ?? 'freeflight'})
                    </div>
                    <div className="space-y-1 max-h-24 overflow-y-auto terra-scroll">
                      {leaderboard.slice(0, 5).map((row, idx) => (
                        <div
                          key={row.pilotId}
                          className="flex items-center justify-between text-[10.5px] font-mono-tabular px-2 py-1 rounded bg-white/4"
                        >
                          <span className="text-slate-200">
                            #{idx + 1} {row.callsign}
                          </span>
                          <span className="text-sky-300">
                            CP {row.checkpointIdx} · {(row.elapsedMs / 1000).toFixed(1)}s
                            {row.formationBonusXp > 0 ? ` (+${row.formationBonusXp}XP)` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Session Radio Chat & Tactical Callouts */}
              <div className="bg-white/4 border border-white/10 rounded-lg p-3 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    Session Radio Feed
                  </span>
                  {onShareWaypoints && (
                    <button
                      type="button"
                      onClick={onShareWaypoints}
                      className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-[10px] font-medium text-sky-200 cursor-pointer"
                    >
                      Share Route Pins
                    </button>
                  )}
                </div>

                {onSendRadioCallout && (
                  <div className="flex flex-wrap gap-1">
                    {['On Final', 'Form Up', 'Clear Left', 'Mayday'].map((callout) => (
                      <button
                        key={callout}
                        type="button"
                        onClick={() => onSendRadioCallout(callout)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono-tabular font-semibold cursor-pointer border ${
                          callout === 'Mayday'
                            ? 'bg-rose-500/20 border-rose-400/40 text-rose-200 hover:bg-rose-500/35'
                            : 'bg-white/8 border-white/12 text-slate-200 hover:bg-white/16'
                        }`}
                      >
                        {callout}
                      </button>
                    ))}
                  </div>
                )}

                <div
                  data-testid="mp-chat-feed"
                  className="h-28 overflow-y-auto terra-scroll space-y-1.5 pr-1 text-[11px]"
                >
                  {chatMessages.length === 0 ? (
                    <div className="text-slate-500 italic py-4 text-center">
                      No radio traffic yet. Say hello to your wingmates.
                    </div>
                  ) : (
                    chatMessages.map((m) => (
                      <div key={m.id} className="leading-snug">
                        <span className="font-mono-tabular font-semibold text-emerald-300">
                          [{m.callsign}]
                        </span>{' '}
                        <span className="text-slate-200">{m.text}</span>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatText.trim()) return;
                    onSendChat(chatText);
                    setChatText('');
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={chatText}
                    maxLength={140}
                    onChange={(e) => setChatText(e.target.value)}
                    data-testid="mp-chat-input"
                    placeholder="Transmit radio message…"
                    className="flex-1 bg-[#131b26] border border-white/15 focus:border-emerald-400 rounded-md px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="mp-chat-send"
                    aria-label="Send radio message"
                    className="p-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </div>

            {/* Session Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onLeaveSession}
                data-testid="mp-leave-session-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-500/18 hover:bg-rose-500/30 border border-rose-400/35 text-xs font-medium text-rose-200 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Leave Session</span>
              </button>

              <button
                type="button"
                onClick={onLaunchPilotInSession}
                data-testid="mp-fly-session-btn"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                <Plane className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Fly in Session</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
