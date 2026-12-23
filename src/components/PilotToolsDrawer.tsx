import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  Bookmark,
  BookOpen,
  Camera,
  Crosshair,
  Flag,
  Gauge,
  Glasses,
  Music,
  PlaneLanding,
  Radar,
  Radio,
  Route,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatedTelemetryNumber } from './AnimatedTelemetryNumber';
import {
  WORLD_AIRPORTS,
  getRunwayEndLabels,
  sortAirportsForPicker,
  type RunwayEnd,
  type RunwayPickerSortMode,
} from '../geo/airports';
import {
  APPROACH_WEATHER_PRESETS,
  clearLandingLog,
  getApproachWeatherPreset,
  getBestLandingByAirport,
  loadLandingLog,
  type ApproachWeatherPresetId,
  type TouchdownGrade,
  type TouchdownScorecard,
} from '../geo/runwayLanding';
import { computeCareerSummary } from '../geo/careerRanks';
import { getSavedReplayIds } from '../geo/approachReplay';
import {
  getDailyApproachChallenge,
  loadDailyChallengeProgress,
  type DailyApproachChallenge,
} from '../geo/dailyChallenge';
import {
  decodeChallengeCode,
  type SharedApproachChallenge,
} from '../geo/challengeShare';
import { Calendar, Link2, Video } from 'lucide-react';
import { TouchdownAnalyticsPanel } from './TouchdownAnalyticsPanel';
import {
  EMERGENCY_SCENARIOS,
  type ActiveEmergencyState,
  type EmergencyFailureType,
} from '../geo/emergencies';
import { InputBindingsPanel } from './InputBindingsPanel';
import type { InputBindingConfig } from '../geo/inputBindings';
import type { WingmanFormation, WingmanState } from '../geo/wingman';
import type {
  ActiveMissionState,
  BlackboxEvent,
  GyroscopeStatus,
  PilotProficiencyState,
} from '../geo/types';

function gradeBadgeClass(grade: TouchdownGrade): string {
  switch (grade) {
    case 'BUTTER':
      return 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200';
    case 'S':
      return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
    case 'A':
      return 'bg-sky-500/20 border-sky-400/45 text-sky-200';
    case 'B':
      return 'bg-amber-500/20 border-amber-400/45 text-amber-200';
    case 'C':
      return 'bg-orange-500/20 border-orange-400/45 text-orange-200';
    default:
      return 'bg-rose-500/20 border-rose-400/45 text-rose-200';
  }
}

function challengeBadgeClass(tag: NonNullable<(typeof WORLD_AIRPORTS)[number]['challengeTag']>): string {
  switch (tag) {
    case 'EXTREME':
      return 'bg-rose-500/22 border-rose-400/55 text-rose-200';
    case 'SHORT':
      return 'bg-amber-500/22 border-amber-400/55 text-amber-200';
    case 'CROSSWIND':
      return 'bg-sky-500/22 border-sky-400/50 text-sky-200';
    case 'TERRAIN':
      return 'bg-violet-500/22 border-violet-400/50 text-violet-200';
    default:
      return 'bg-cyan-500/22 border-cyan-400/50 text-cyan-200';
  }
}

interface PilotToolsDrawerProps {
  open: boolean;
  audioMuted: boolean;
  ambientEnabled: boolean;
  artificialHorizonEnabled: boolean;
  showTacticalRadar: boolean;
  nvgActive: boolean;
  vrModeActive: boolean;
  atcEnabled: boolean;
  gyroStatus: GyroscopeStatus;
  proficiency: PilotProficiencyState;
  blackboxEvent: BlackboxEvent | null;
  mpSessionCode: string | null;
  mpPlayerCount: number;
  activeMission: ActiveMissionState | null;
  photoModeActive: boolean;
  hudBookmarksOpen: boolean;
  hudSettingsOpen: boolean;
  nearestRunwayIcao?: string | null;
  lastTouchdown?: TouchdownScorecard | null;
  onClose: () => void;
  onToggleAudioMuted: () => void;
  onToggleAmbient?: () => void;
  onToggleArtificialHorizon?: () => void;
  onToggleRadar: () => void;
  onToggleNvg?: () => void;
  onToggleVrMode?: () => void;
  onResetVrHead?: () => void;
  onToggleAtc: () => void;
  onToggleGyroscope: () => void;
  onRecenterGyroscope: () => void;
  onOpenSkills: () => void;
  onOpenBlackbox: () => void;
  onOpenManual: () => void;
  onOpenMultiplayer?: () => void;
  onOpenMissions?: () => void;
  onOpenFlightPlan?: () => void;
  onTogglePhotoMode?: () => void;
  onToggleBookmarks?: () => void;
  onToggleSettings: () => void;
  onPracticeRunwayLanding?: (
    icao?: string,
    runwayEnd?: RunwayEnd,
    weatherPresetId?: ApproachWeatherPresetId,
  ) => void;
  onStartDailyChallenge?: (challenge: DailyApproachChallenge) => void;
  onImportChallenge?: (challenge: SharedApproachChallenge) => void;
  onWatchReplay?: (landingId: string) => void;
  activeEmergency?: ActiveEmergencyState | null;
  onTriggerEmergency?: (type: EmergencyFailureType) => void;
  onClearEmergency?: () => void;
  onCarrierApproach?: () => void;
  onCatapultLaunch?: () => void;
  wingman?: WingmanState | null;
  onToggleWingman?: () => void;
  onSetWingmanFormation?: (formation: WingmanFormation) => void;
  inputBindings?: InputBindingConfig;
  onChangeInputBindings?: (next: InputBindingConfig) => void;
  onResetInputBindings?: () => void;
}

export function PilotToolsDrawer({
  open,
  audioMuted,
  ambientEnabled,
  artificialHorizonEnabled,
  showTacticalRadar,
  nvgActive,
  vrModeActive,
  atcEnabled,
  gyroStatus,
  proficiency,
  blackboxEvent,
  mpSessionCode,
  mpPlayerCount,
  activeMission,
  photoModeActive,
  hudBookmarksOpen,
  hudSettingsOpen,
  nearestRunwayIcao,
  lastTouchdown,
  onClose,
  onToggleAudioMuted,
  onToggleAmbient,
  onToggleArtificialHorizon,
  onToggleRadar,
  onToggleNvg,
  onToggleVrMode,
  onResetVrHead,
  onToggleAtc,
  onToggleGyroscope,
  onRecenterGyroscope,
  onOpenSkills,
  onOpenBlackbox,
  onOpenManual,
  onOpenMultiplayer,
  onOpenMissions,
  onOpenFlightPlan,
  onTogglePhotoMode,
  onToggleBookmarks,
  onToggleSettings,
  onPracticeRunwayLanding,
  onStartDailyChallenge,
  onImportChallenge,
  onWatchReplay,
  activeEmergency = null,
  onTriggerEmergency,
  onClearEmergency,
  onCarrierApproach,
  onCatapultLaunch,
  wingman = null,
  onToggleWingman,
  onSetWingmanFormation,
  inputBindings,
  onChangeInputBindings,
  onResetInputBindings,
}: PilotToolsDrawerProps) {
  const [activeTab, setActiveTab] = useState<'controls' | 'runways'>('controls');
  const [bindingsOpen, setBindingsOpen] = useState(false);
  const [sortMode, setSortMode] = useState<RunwayPickerSortMode>('default');
  const [weatherPresetId, setWeatherPresetId] = useState<ApproachWeatherPresetId>('calm-vfr');
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const dailyChallenge = useMemo(() => getDailyApproachChallenge(), []);
  const dailyProgress = useMemo(
    () => loadDailyChallengeProgress(),
    [open, lastTouchdown],
  );
  const [runwayEndByIcao, setRunwayEndByIcao] = useState<Record<string, RunwayEnd>>({});
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [landingLog, setLandingLog] = useState<TouchdownScorecard[]>(() => loadLandingLog());

  useEffect(() => {
    if (open) {
      setLandingLog(loadLandingLog());
    }
  }, [open, lastTouchdown]);

  const activeWeatherPreset = useMemo(
    () => getApproachWeatherPreset(weatherPresetId),
    [weatherPresetId],
  );
  const bestByAirport = useMemo(() => getBestLandingByAirport(landingLog), [landingLog]);
  const career = useMemo(() => computeCareerSummary(landingLog), [landingLog]);
  const savedReplayIds = useMemo(() => getSavedReplayIds(), [landingLog, open]);
  const sortedAirports = useMemo(
    () => sortAirportsForPicker(WORLD_AIRPORTS, sortMode, bestByAirport, nearestRunwayIcao),
    [sortMode, bestByAirport, nearestRunwayIcao],
  );
  const gradedCount = Object.keys(bestByAirport).length;

  if (!open) return null;

  const handleClearLog = () => {
    clearLandingLog();
    setLandingLog([]);
  };

  return (
    <aside
      data-testid="pilot-tools-drawer"
      aria-label="Pilot instruments, comms, runways, and flight logbook drawer"
      className="fixed top-[54px] left-2.5 sm:left-3 z-40 w-[min(404px,calc(100vw-20px))] max-h-[calc(100vh-116px)] hud-glass-elevated !bg-[#080d17]/98 rounded-2xl p-3 text-slate-100 flex flex-col gap-2.5 overflow-y-auto terra-scroll pointer-events-auto"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
        <div>
          <div className="text-xs font-semibold tracking-tight text-white">Pilot Tools</div>
          <div className="text-[10.5px] text-slate-400">
            {activeTab === 'controls'
              ? 'Instruments, comms, approach practice & flight ops'
              : 'World runways, best grades & touchdown logbook'}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          data-testid="pilot-tools-drawer-close"
          aria-label="Close Pilot Tools Drawer"
          className="p-1 rounded-lg bg-white/6 hover:bg-white/14 text-slate-300 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Tab switcher: Controls vs Runways & Logbook */}
      <div
        role="tablist"
        aria-label="Pilot Tools sections"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'controls'}
          data-testid="pilot-tools-tab-controls"
          onClick={() => setActiveTab('controls')}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
            activeTab === 'controls'
              ? 'bg-sky-500/24 text-sky-100 border border-sky-400/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          Controls
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'runways'}
          data-testid="pilot-tools-tab-runways"
          onClick={() => setActiveTab('runways')}
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
            activeTab === 'runways'
              ? 'bg-cyan-500/22 text-cyan-100 border border-cyan-400/40'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <span>Runways &amp; Logbook</span>
          {landingLog.length > 0 && (
            <span className="font-mono-tabular text-[10px] text-cyan-300">
              {landingLog.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'runways' ? (
        <div className="flex flex-col gap-3">
          {/* Daily Featured Approach Challenge */}
          <section
            data-testid="daily-challenge-card"
            className="rounded-xl border border-amber-400/40 bg-gradient-to-br from-amber-500/14 via-sky-500/10 to-slate-900/60 p-2.5 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-wider text-amber-300">
                  <Calendar className="w-3 h-3" aria-hidden="true" />
                  <span>Daily Challenge · {dailyChallenge.dateKey}</span>
                </div>
                <div className="text-[12px] font-bold text-white leading-tight truncate mt-0.5">
                  {dailyChallenge.title}
                </div>
                <div className="text-[10px] text-slate-300 truncate">
                  {dailyChallenge.airportName}
                </div>
              </div>
              <div className="text-right shrink-0 font-mono-tabular">
                <div className="text-[10px] font-bold text-amber-200">
                  +{dailyChallenge.bonusXp} XP
                </div>
                <div className="text-[9px] text-slate-300">
                  Streak: {dailyProgress.streakDays}d
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[9.5px] font-mono-tabular">
              <span className="text-cyan-200">
                {getApproachWeatherPreset(dailyChallenge.weatherPresetId).shortLabel} · Target{' '}
                {dailyChallenge.targetGrade} ({dailyChallenge.targetScore}+)
              </span>
              {dailyProgress.bestTodayScore !== null && (
                <span
                  className={
                    dailyProgress.bestTodayScore >= dailyChallenge.targetScore
                      ? 'text-emerald-300 font-semibold'
                      : 'text-amber-200'
                  }
                >
                  {dailyProgress.bestTodayScore >= dailyChallenge.targetScore
                    ? `Cleared · ${dailyProgress.bestTodayGrade} (${dailyProgress.bestTodayScore})`
                    : `Best · ${dailyProgress.bestTodayGrade} (${dailyProgress.bestTodayScore})`}
                </span>
              )}
            </div>

            {(onStartDailyChallenge || onPracticeRunwayLanding) && (
              <button
                type="button"
                data-testid="daily-challenge-fly-btn"
                onClick={() => {
                  if (onStartDailyChallenge) {
                    onStartDailyChallenge(dailyChallenge);
                  } else if (onPracticeRunwayLanding) {
                    onPracticeRunwayLanding(
                      dailyChallenge.airportIcao,
                      dailyChallenge.runwayEnd,
                      dailyChallenge.weatherPresetId,
                    );
                  }
                  onClose();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10.5px] font-bold cursor-pointer transition-colors"
              >
                <PlaneLanding className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Fly Daily Challenge</span>
              </button>
            )}
          </section>

          {/* Import Shareable Challenge Link or TS3D Ghost Code */}
          {onImportChallenge && (
            <section
              data-testid="challenge-import-panel"
              className="rounded-xl border border-emerald-400/30 bg-emerald-500/[0.06] p-2.5 space-y-1.5"
            >
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                <Link2 className="w-3 h-3" aria-hidden="true" />
                <span>Load Shared Challenge</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={importText}
                  onChange={(e) => {
                    setImportText(e.target.value);
                    if (importError) setImportError(null);
                  }}
                  placeholder="Paste TS3D-... code or challenge URL"
                  aria-label="Shared challenge code or link"
                  data-testid="challenge-import-input"
                  className="flex-1 min-w-0 bg-black/45 border border-white/15 rounded-lg px-2 py-1 text-[10.5px] font-mono-tabular text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/60"
                />
                <button
                  type="button"
                  data-testid="challenge-import-btn"
                  onClick={() => {
                    const res = decodeChallengeCode(importText);
                    if (!res.ok) {
                      setImportError(res.error);
                      return;
                    }
                    setImportError(null);
                    setImportText('');
                    onImportChallenge(res.challenge);
                    onClose();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[10.5px] font-bold cursor-pointer shrink-0 transition-colors"
                >
                  Load
                </button>
              </div>
              {importError && (
                <p
                  data-testid="challenge-import-error"
                  className="text-[10px] text-rose-300"
                >
                  {importError}
                </p>
              )}
            </section>
          )}

          {/* Approach Weather Condition Presets */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Approach Weather
              </div>
              <span className="font-mono-tabular text-[9.5px] text-amber-300">
                {activeWeatherPreset.xpMultiplier.toFixed(
                  activeWeatherPreset.xpMultiplier % 1 === 0 ? 1 : 2,
                )}× XP
              </span>
            </div>
            <div
              role="group"
              aria-label="Approach weather presets"
              data-testid="approach-weather-bar"
              className="grid grid-cols-2 gap-1"
            >
              {APPROACH_WEATHER_PRESETS.map((preset) => {
                const active = weatherPresetId === preset.id;
                const activeStyle =
                  preset.accentColor === 'rose'
                    ? 'bg-rose-500/22 border-rose-400/55 text-rose-100'
                    : preset.accentColor === 'amber'
                      ? 'bg-amber-500/22 border-amber-400/55 text-amber-100'
                      : preset.accentColor === 'cyan'
                        ? 'bg-cyan-500/22 border-cyan-400/55 text-cyan-100'
                        : 'bg-emerald-500/22 border-emerald-400/55 text-emerald-100';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`approach-weather-${preset.id}`}
                    aria-pressed={active}
                    onClick={() => setWeatherPresetId(preset.id)}
                    className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? activeStyle
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="text-[10.5px] font-semibold leading-tight flex items-center justify-between gap-1">
                      <span className="truncate">{preset.shortLabel}</span>
                      <span className="font-mono-tabular text-[9px] opacity-80">
                        {preset.windSpeedKnots}kt
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-slate-400 leading-snug">
              {activeWeatherPreset.description}
            </p>
          </section>

          {/* Airport Runway Picker */}
          <section className="space-y-2 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Runway Picker · {WORLD_AIRPORTS.length} Airports
              </div>
              {nearestRunwayIcao && (
                <span className="font-mono-tabular text-[10px] text-cyan-300">
                  Nearest: {nearestRunwayIcao}
                </span>
              )}
            </div>

            {/* Quick-Filter / Sort Toggle */}
            <div
              role="group"
              aria-label="Sort airports"
              data-testid="runway-sort-bar"
              className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10"
            >
              {(
                [
                  { id: 'default', label: 'Nearby' },
                  { id: 'ils', label: 'ILS Cap' },
                  { id: 'length', label: 'Longest' },
                  { id: 'grade', label: 'Best Grade' },
                ] as const
              ).map((opt) => {
                const active = sortMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`runway-sort-${opt.id}`}
                    aria-pressed={active}
                    onClick={() => setSortMode(opt.id)}
                    className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/24 text-cyan-100 border border-cyan-400/45 shadow-sm'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-white/[0.04]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {sortMode === 'grade' && gradedCount === 0 && (
              <div className="rounded-lg bg-amber-500/[0.06] border border-amber-400/25 px-2.5 py-1.5 text-[10px] text-amber-200/90">
                No landing grades recorded yet — showing longest runways first until you complete a
                touchdown.
              </div>
            )}

            <div className="space-y-2" data-testid="runway-picker-list">
              {sortedAirports.map((ap) => {
                const best = bestByAirport[ap.icao];
                const isNearest = ap.icao === nearestRunwayIcao;
                const endLabels = getRunwayEndLabels(ap);
                const selectedEnd: RunwayEnd = runwayEndByIcao[ap.icao] ?? 'primary';
                const activeRwyLabel =
                  selectedEnd === 'reciprocal' ? endLabels.reciprocal : endLabels.primary;
                const elevFt = Math.round(ap.elevationM * 3.28084);
                return (
                  <div
                    key={ap.icao}
                    data-testid={`runway-picker-card-${ap.icao}`}
                    className={`rounded-xl border p-2.5 flex flex-col gap-2 transition-colors ${
                      isNearest
                        ? 'bg-cyan-500/[0.08] border-cyan-400/35'
                        : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-tabular text-xs font-bold text-white">
                            {ap.icao}
                          </span>
                          {ap.challengeTag && (
                            <span
                              data-testid={`runway-challenge-${ap.icao}`}
                              className={`text-[8.5px] font-mono-tabular font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${challengeBadgeClass(
                                ap.challengeTag,
                              )}`}
                            >
                              {ap.challengeTag}
                            </span>
                          )}
                          {isNearest && (
                            <span className="text-[9.5px] font-semibold uppercase tracking-wide text-cyan-300">
                              Nearby
                            </span>
                          )}
                          {best ? (
                            <span
                              data-testid={`runway-picker-grade-${ap.icao}`}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-mono-tabular font-semibold ${gradeBadgeClass(
                                best.grade,
                              )} ${sortMode === 'grade' ? 'ring-1 ring-amber-300/60' : ''}`}
                            >
                              <Trophy className="w-2.5 h-2.5" aria-hidden="true" />
                              {best.grade} · {best.score}
                            </span>
                          ) : (
                            <span className="text-[9.5px] font-mono-tabular text-slate-500">
                              No grade
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-200 truncate mt-0.5">{ap.name}</div>
                      </div>
                      {onPracticeRunwayLanding && (
                        <button
                          type="button"
                          data-testid={`runway-picker-fly-${ap.icao}`}
                          onClick={() => {
                            onPracticeRunwayLanding(ap.icao, selectedEnd, weatherPresetId);
                            onClose();
                          }}
                          className="hud-btn shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/22 hover:bg-cyan-500/34 border border-cyan-400/45 text-[11px] font-semibold text-cyan-100 cursor-pointer"
                        >
                          <PlaneLanding className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Fly {activeRwyLabel}</span>
                        </button>
                      )}
                    </div>

                    {/* Reciprocal Runway End Selector */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9.5px] uppercase tracking-wider text-slate-400 font-semibold">
                        Runway End
                      </span>
                      <div
                        role="group"
                        aria-label={`Select runway end for ${ap.icao}`}
                        className="inline-flex items-center p-0.5 rounded-lg bg-black/30 border border-white/10 font-mono-tabular text-[10px]"
                      >
                        <button
                          type="button"
                          data-testid={`runway-end-${ap.icao}-primary`}
                          aria-pressed={selectedEnd === 'primary'}
                          onClick={() =>
                            setRunwayEndByIcao((prev) => ({ ...prev, [ap.icao]: 'primary' }))
                          }
                          className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer transition-colors ${
                            selectedEnd === 'primary'
                              ? 'bg-cyan-500/28 text-cyan-100 border border-cyan-400/45'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          RWY {endLabels.primary}
                        </button>
                        <button
                          type="button"
                          data-testid={`runway-end-${ap.icao}-reciprocal`}
                          aria-pressed={selectedEnd === 'reciprocal'}
                          onClick={() =>
                            setRunwayEndByIcao((prev) => ({ ...prev, [ap.icao]: 'reciprocal' }))
                          }
                          className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer transition-colors ${
                            selectedEnd === 'reciprocal'
                              ? 'bg-cyan-500/28 text-cyan-100 border border-cyan-400/45'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          RWY {endLabels.reciprocal}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-[0.78fr_0.86fr_1.36fr] gap-1.5 pt-1.5 border-t border-white/[0.08] font-mono-tabular">
                      <div className="rounded-lg bg-black/25 px-2 py-1 border border-white/[0.06]">
                        <div className="text-[9px] uppercase tracking-wider text-slate-500">
                          Elev
                        </div>
                        <div className="text-[10.5px] font-semibold text-slate-100 leading-tight">
                          {Math.round(ap.elevationM)} m
                        </div>
                        <div className="text-[9px] text-slate-400 leading-tight">
                          {elevFt.toLocaleString()} ft
                        </div>
                      </div>
                      <div
                        className={`rounded-lg px-2 py-1 border transition-colors ${
                          sortMode === 'length'
                            ? 'bg-sky-500/12 border-sky-400/45'
                            : 'bg-black/25 border-white/[0.06]'
                        }`}
                      >
                        <div
                          className={`text-[9px] uppercase tracking-wider ${
                            sortMode === 'length' ? 'text-sky-300' : 'text-slate-500'
                          }`}
                        >
                          Length
                        </div>
                        <div className="text-[10.5px] font-semibold text-slate-100 leading-tight">
                          {Math.round(ap.lengthM).toLocaleString()} m
                        </div>
                        <div className="text-[9px] text-slate-400 leading-tight">
                          W {Math.round(ap.widthM)} m
                        </div>
                      </div>
                      <div
                        className={`rounded-lg px-2 py-1 border transition-colors ${
                          sortMode === 'ils'
                            ? 'bg-cyan-500/14 border-cyan-400/50'
                            : 'bg-black/25 border-white/[0.06]'
                        }`}
                      >
                        <div className="text-[9px] uppercase tracking-wider text-cyan-400/80">
                          GS {(ap.glideSlopeDeg ?? 3).toFixed(1)}°
                        </div>
                        <div className="text-[10.5px] font-semibold text-cyan-200 leading-tight truncate">
                          {ap.ilsFreqMhz ?? '110.30 MHz'}
                        </div>
                        <div className="text-[9px] text-slate-400 leading-tight truncate">
                          {ap.ilsIdent ?? ap.icao} · {ap.approachSystem ?? 'ILS CAT I'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Pilot Career Rank & Challenge Medals */}
          <section
            data-testid="pilot-career-card"
            className="rounded-xl border border-sky-400/25 bg-sky-500/[0.06] p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[9.5px] font-semibold uppercase tracking-wider text-sky-300/85">
                  Pilot Career Rank
                </div>
                <div
                  className="text-xs font-bold text-white truncate"
                  style={{ color: career.rank.accentHex }}
                >
                  {career.rank.title}
                </div>
              </div>
              <div className="text-right font-mono-tabular shrink-0">
                <div className="text-[11px] font-bold text-amber-300">{career.totalXp} XP</div>
                <div className="text-[9px] text-slate-400">
                  {career.airportsLanded}/{career.totalAirports} APTS
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="h-1.5 rounded-full bg-black/45 overflow-hidden border border-white/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${career.progressPct}%`,
                    backgroundColor: career.rank.accentHex,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[9px] font-mono-tabular text-slate-400">
                <span>
                  {career.nextRank
                    ? `Next: ${career.nextRank.title} (${career.nextRank.minXp} XP · ${career.nextRank.minLandings} ldg)`
                    : 'Max rank achieved'}
                </span>
                <span>{career.progressPct}%</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 text-[9.5px] font-mono-tabular text-center">
              <div className="rounded-lg bg-black/30 border border-white/[0.07] py-1">
                <div className="text-slate-400">AVG</div>
                <div className="text-white font-semibold">{career.avgScore}</div>
              </div>
              <div className="rounded-lg bg-black/30 border border-white/[0.07] py-1">
                <div className="text-slate-400">BUTTER</div>
                <div className="text-emerald-300 font-semibold">{career.butterCount}</div>
              </div>
              <div className="rounded-lg bg-black/30 border border-white/[0.07] py-1">
                <div className="text-slate-400">MEDALS</div>
                <div className="text-cyan-300 font-semibold">
                  {career.unlockedMedalsCount}/{career.medals.length}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1">
              {career.medals.map((medal) => {
                const unlockedCls =
                  medal.tone === 'emerald'
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
                    : medal.tone === 'amber'
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-100'
                      : medal.tone === 'cyan'
                        ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100'
                        : medal.tone === 'rose'
                          ? 'border-rose-400/40 bg-rose-500/15 text-rose-100'
                          : 'border-sky-400/40 bg-sky-500/15 text-sky-100';
                return (
                  <div
                    key={medal.id}
                    data-testid={`medal-${medal.id}`}
                    className={`rounded-lg border px-2 py-1 text-[9.5px] leading-tight ${
                      medal.unlocked
                        ? unlockedCls
                        : 'border-white/[0.06] bg-black/20 text-slate-500'
                    }`}
                  >
                    <div className="font-semibold truncate">{medal.title}</div>
                    <div className="text-[8.5px] opacity-80 truncate">{medal.description}</div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Saved Landing Logbook */}
          <section
            data-testid="pilot-landing-logbook"
            className="space-y-1.5 pt-2 border-t border-white/10"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Landing Logbook ({landingLog.length})
              </div>
              {landingLog.length > 0 && (
                <button
                  type="button"
                  data-testid="pilot-logbook-clear-btn"
                  onClick={handleClearLog}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-[10px] font-medium text-slate-300 hover:text-rose-200 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {landingLog.length === 0 ? (
              <div
                data-testid="pilot-logbook-empty"
                className="rounded-xl border border-dashed border-white/12 bg-white/[0.02] p-3 text-center text-[11px] text-slate-400"
              >
                No touchdowns logged yet. Pick any airport above and fly a 3° ILS final to record
                your first grade.
              </div>
            ) : (
              <div className="space-y-1.5">
                {landingLog.map((entry) => {
                  const isExpanded = expandedLogId === entry.id;
                  const hasReplay = savedReplayIds.has(entry.id);
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden"
                    >
                      <button
                        type="button"
                        data-testid={`logbook-entry-${entry.id}`}
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedLogId((prev) => (prev === entry.id ? null : entry.id))
                        }
                        className="w-full text-left px-2.5 py-2 space-y-1 hover:bg-white/[0.04] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-white truncate">
                            {entry.airportIcao ?? 'Off-Airport'}
                            {entry.runwayLabel ? ` RWY ${entry.runwayLabel}` : ''}{' '}
                            <span className="font-normal text-slate-400">
                              · {entry.vehicleCallsign}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 px-1.5 py-0.5 rounded border text-[9.5px] font-mono-tabular font-bold ${gradeBadgeClass(
                              entry.grade,
                            )}`}
                          >
                            {entry.grade} ({entry.score})
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono-tabular text-slate-300">
                          <span>{entry.verticalSpeedFpm} FPM</span>
                          <span>±{entry.centerlineErrorM}m CL</span>
                          <span>{entry.gearDown ? 'Gear DN' : 'Gear UP'}</span>
                          <span className="text-amber-300">+{entry.bonusXp} XP</span>
                          <span className="ml-auto text-[9px] text-cyan-300/80">
                            {isExpanded ? 'Hide map' : 'Map & GS'}
                          </span>
                        </div>
                      </button>
                      {isExpanded && (
                        <div className="px-2 pb-2 border-t border-white/[0.07] space-y-1.5">
                          <TouchdownAnalyticsPanel
                            scorecard={entry}
                            comparisonLandings={landingLog}
                            compact
                          />
                          {hasReplay && onWatchReplay && (
                            <button
                              type="button"
                              data-testid={`logbook-replay-${entry.id}`}
                              onClick={() => onWatchReplay(entry.id)}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-[10.5px] font-semibold text-cyan-200 cursor-pointer"
                            >
                              <Video className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Watch Approach Replay</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          {/* 1. Interactive Runway Landing Practice CTA */}
          {onPracticeRunwayLanding && (
            <section className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="pilot-practice-landing-btn"
                  onClick={() => {
                    onPracticeRunwayLanding(nearestRunwayIcao ?? undefined);
                    onClose();
                  }}
                  className="hud-btn flex-1 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-gradient-to-r from-cyan-500/22 to-sky-500/18 hover:from-cyan-500/32 hover:to-sky-500/28 border border-cyan-400/45 text-cyan-100 text-xs font-semibold cursor-pointer text-left"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <PlaneLanding className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      Fly 3° Final · {nearestRunwayIcao ?? 'Nearest RWY'}
                    </span>
                  </span>
                  <span className="font-mono-tabular text-[10px] text-cyan-300 shrink-0">ILS</span>
                </button>
                <button
                  type="button"
                  data-testid="pilot-open-runways-btn"
                  onClick={() => setActiveTab('runways')}
                  className="hud-btn shrink-0 px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/12 text-[11px] font-medium text-slate-200 cursor-pointer"
                >
                  All
                </button>
              </div>
              {lastTouchdown && (
                <div
                  data-testid="pilot-last-touchdown-summary"
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-between text-[10.5px] font-mono-tabular"
                >
                  <span className="text-slate-300 truncate">
                    Last: {lastTouchdown.airportIcao ?? 'Field'} · {lastTouchdown.verticalSpeedFpm}{' '}
                    FPM
                  </span>
                  <span className="font-bold text-amber-300 shrink-0">
                    {lastTouchdown.grade} ({lastTouchdown.score})
                  </span>
                </div>
              )}
            </section>
          )}

          {/* 2. Cockpit Instruments & Vision */}
      <section className="space-y-1.5 pt-1.5 border-t border-white/10">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Instruments &amp; Vision
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {onToggleArtificialHorizon && (
            <button
              type="button"
              onClick={onToggleArtificialHorizon}
              data-testid="hud-horizon-toggle"
              aria-pressed={artificialHorizonEnabled}
              className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                artificialHorizonEnabled
                  ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Gauge className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Horizon</span>
              </span>
              <span className="font-mono-tabular text-[10px]">
                {artificialHorizonEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleRadar}
            data-testid="hud-radar-toggle"
            aria-pressed={showTacticalRadar}
            className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
              showTacticalRadar
                ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Radar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Tac Radar</span>
            </span>
            <span className="font-mono-tabular text-[10px]">
              {showTacticalRadar ? 'ON' : 'OFF'}
            </span>
          </button>

          {onToggleNvg && (
            <button
              type="button"
              onClick={onToggleNvg}
              data-testid="hud-nvg-toggle"
              aria-pressed={nvgActive}
              className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                nvgActive
                  ? 'bg-emerald-500/28 border-emerald-400/70 text-emerald-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Glasses className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">NVG Mode</span>
              </span>
              <span className="font-mono-tabular text-[10px]">{nvgActive ? 'ON' : 'OFF'}</span>
            </button>
          )}

          {onToggleVrMode && (
            <button
              type="button"
              onClick={onToggleVrMode}
              data-testid="hud-vr-toggle"
              aria-pressed={vrModeActive}
              className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                vrModeActive
                  ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Glasses className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                <span className="truncate">VR Cockpit</span>
              </span>
              <span className="font-mono-tabular text-[10px]">{vrModeActive ? 'ON' : 'OFF'}</span>
            </button>
          )}

          {vrModeActive && onResetVrHead && (
            <button
              type="button"
              onClick={onResetVrHead}
              data-testid="hud-vr-recenter"
              className="hud-btn flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs text-cyan-200 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Recenter VR</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onToggleSettings();
              onClose();
            }}
            data-testid="hud-settings-btn"
            aria-expanded={hudSettingsOpen}
            className={`hud-btn flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
              hudSettingsOpen
                ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span className="truncate">Theme &amp; Sim</span>
          </button>
        </div>
      </section>

      {/* 3. Audio, Comms & Sensors */}
      <section className="space-y-1.5 pt-1.5 border-t border-white/10">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Audio, Comms &amp; Tilt
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleAudioMuted}
            aria-pressed={!audioMuted}
            className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
              !audioMuted
                ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-300'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              {audioMuted ? (
                <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">Audio</span>
            </span>
            <span className="font-mono-tabular text-[10px]">{audioMuted ? 'MUTE' : 'ON'}</span>
          </button>

          {onToggleAmbient && (
            <button
              type="button"
              onClick={onToggleAmbient}
              data-testid="hud-ambient-toggle"
              aria-pressed={ambientEnabled}
              className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                ambientEnabled
                  ? 'bg-violet-500/24 border-violet-400/45 text-violet-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Music className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Synth</span>
              </span>
              <span className="font-mono-tabular text-[10px]">
                {ambientEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleAtc}
            data-testid="hud-atc-toggle"
            aria-pressed={atcEnabled}
            className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
              atcEnabled
                ? 'bg-emerald-500/18 border-emerald-400/40 text-emerald-200'
                : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-300'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">ATC Radio</span>
            </span>
            <span className="font-mono-tabular text-[10px]">{atcEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleGyroscope}
            data-testid="hud-gyro-toggle"
            aria-pressed={gyroStatus === 'active'}
            className={`hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
              gyroStatus === 'active'
                ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Gyro Tilt</span>
            </span>
            <span className="font-mono-tabular text-[10px]">
              {gyroStatus === 'active' ? 'ON' : 'OFF'}
            </span>
          </button>

          {gyroStatus === 'active' && (
            <button
              type="button"
              onClick={onRecenterGyroscope}
              data-testid="hud-gyro-recenter"
              className="hud-btn flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs text-emerald-200 cursor-pointer col-span-2"
            >
              <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Recalibrate Neutral Gyro Tilt</span>
            </button>
          )}
        </div>
      </section>

      {/* 4. Operations, Missions & Logs */}
      <section className="space-y-1.5 pt-1.5 border-t border-white/10">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Operations &amp; Logs
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {onOpenMissions && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMissions();
              }}
              data-testid="hud-missions-btn"
              className={`hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                activeMission && !activeMission.completed
                  ? 'bg-amber-500/24 border-amber-400/50 text-amber-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-amber-200'
              }`}
            >
              <Flag className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span className="truncate">Missions</span>
            </button>
          )}

          {onOpenFlightPlan && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFlightPlan();
              }}
              data-testid="hud-flightplan-btn"
              className="hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-medium text-sky-200 cursor-pointer text-left"
            >
              <Route className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              <span className="truncate">FMS Plan</span>
            </button>
          )}

          {onTogglePhotoMode && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onTogglePhotoMode();
              }}
              data-testid="hud-photo-btn"
              aria-pressed={photoModeActive}
              className={`hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                photoModeActive
                  ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
              }`}
            >
              <Camera className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
              <span className="truncate">Photo Mode</span>
            </button>
          )}

          {onToggleBookmarks && (
            <button
              type="button"
              onClick={() => {
                onToggleBookmarks();
                onClose();
              }}
              data-testid="hud-bookmarks-btn"
              aria-expanded={hudBookmarksOpen}
              className={`hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                hudBookmarksOpen
                  ? 'bg-amber-500/22 border-amber-400/45 text-amber-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-amber-200'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span className="truncate">GPS Pins</span>
            </button>
          )}

          {onOpenMultiplayer && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMultiplayer();
              }}
              data-testid="hud-multiplayer-btn"
              className={`hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
                mpSessionCode
                  ? 'bg-emerald-500/22 border-emerald-400/45 text-emerald-200'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
              <span className="truncate font-mono-tabular">
                {mpSessionCode ? `${mpSessionCode} (${mpPlayerCount})` : 'Online Room'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenBlackbox();
            }}
            data-testid="hud-blackbox-btn"
            className={`hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer text-left ${
              blackboxEvent && blackboxEvent.type !== 'manual'
                ? 'bg-amber-500/22 border-amber-400/45 text-amber-200'
                : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
            <span className="truncate">Blackbox</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSkills();
            }}
            data-testid="hud-skills-btn"
            className="hud-btn flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-amber-300 text-xs font-medium cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Award className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{proficiency.rank}</span>
            </span>
            <span className="font-mono-tabular text-[10px]">
              <AnimatedTelemetryNumber value={proficiency.xp} /> XP
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenManual();
            }}
            data-testid="hud-manual-btn"
            className="hud-btn flex items-center gap-2 px-2.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 cursor-pointer text-left"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span className="truncate">Flight Manual</span>
          </button>
        </div>

        {onTriggerEmergency && (
          <div className="mt-2.5 pt-2.5 border-t border-white/10">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-300/90">
                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Emergency Scenarios</span>
              </div>
              {activeEmergency && onClearEmergency && (
                <button
                  type="button"
                  onClick={onClearEmergency}
                  data-testid="drawer-emergency-clear-btn"
                  className="text-[10px] font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {EMERGENCY_SCENARIOS.map((sc) => {
                const isActive = activeEmergency?.type === sc.type;
                return (
                  <button
                    key={sc.type}
                    type="button"
                    onClick={() => onTriggerEmergency(sc.type)}
                    data-testid={`emergency-btn-${sc.type}`}
                    title={sc.checklistHint}
                    className={`hud-btn flex flex-col items-start px-2.5 py-1.5 rounded-xl border text-left cursor-pointer ${
                      isActive
                        ? sc.severity === 'warning'
                          ? 'bg-rose-500/28 border-rose-400/70 text-rose-100'
                          : 'bg-amber-500/26 border-amber-400/70 text-amber-100'
                        : 'bg-white/[0.04] hover:bg-rose-500/14 border-white/10 hover:border-rose-400/40 text-slate-200'
                    }`}
                  >
                    <span className="font-mono-tabular text-[10px] font-bold tracking-wider">
                      {sc.shortCode}
                    </span>
                    <span className="text-[10px] text-slate-400 truncate w-full">{sc.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {(onCarrierApproach || onCatapultLaunch) && (
          <div className="mt-2.5 pt-2.5 border-t border-white/10">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-sky-300/90 mb-1.5">
              <PlaneLanding className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Carrier Ops · CVN-78</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {onCarrierApproach && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCarrierApproach();
                  }}
                  data-testid="carrier-approach-btn"
                  className="hud-btn px-2.5 py-1.5 rounded-xl bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/40 text-sky-100 text-[11px] font-semibold cursor-pointer text-left"
                >
                  Final Approach
                </button>
              )}
              {onCatapultLaunch && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCatapultLaunch();
                  }}
                  data-testid="carrier-catapult-btn"
                  className="hud-btn px-2.5 py-1.5 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/40 text-cyan-100 text-[11px] font-semibold cursor-pointer text-left"
                >
                  Catapult Launch
                </button>
              )}
            </div>
          </div>
        )}

        {onToggleWingman && (
          <div className="mt-2.5 pt-2.5 border-t border-white/10">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-indigo-300/90">
                <Users className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>AI Wingman · VIPER-2</span>
              </div>
              <button
                type="button"
                onClick={onToggleWingman}
                data-testid="wingman-toggle-btn"
                className={`px-2 py-0.5 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                  wingman?.enabled
                    ? 'bg-emerald-500/24 border-emerald-400/55 text-emerald-100'
                    : 'bg-white/[0.05] border-white/12 text-slate-300'
                }`}
              >
                {wingman?.enabled ? 'ON' : 'OFF'}
              </button>
            </div>
            {wingman?.enabled && onSetWingmanFormation && (
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ['echelon-right', 'Echelon R'],
                    ['echelon-left', 'Echelon L'],
                    ['trail', 'Trail'],
                    ['finger-four', 'Finger Four'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSetWingmanFormation(id)}
                    data-testid={`wingman-form-${id}`}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-medium cursor-pointer ${
                      wingman.formation === id
                        ? 'bg-indigo-500/26 border-indigo-400/60 text-indigo-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {inputBindings && onChangeInputBindings && onResetInputBindings && (
          <div className="mt-2.5 pt-2.5 border-t border-white/10">
            <button
              type="button"
              onClick={() => setBindingsOpen((v) => !v)}
              data-testid="toggle-input-bindings-btn"
              className="w-full hud-btn flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-slate-200 cursor-pointer"
            >
              <span>Remap Keys & HOTAS</span>
              <span className="text-[10px] text-slate-400">{bindingsOpen ? 'Hide' : 'Edit'}</span>
            </button>
            {bindingsOpen && (
              <InputBindingsPanel
                bindings={inputBindings}
                onChange={onChangeInputBindings}
                onReset={onResetInputBindings}
              />
            )}
          </div>
        )}
      </section>
        </>
      )}
    </aside>
  );
}
