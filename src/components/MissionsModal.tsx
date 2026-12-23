import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Clock,
  Compass,
  Eye,
  Flag,
  MapPin,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  appendCameraGateToDraft,
  computeSafeCheckpointAltitudeM,
  createDefaultCustomMissionDraft,
  estimateMissionParTimeSec,
  validateAndBuildCustomMission,
  type CustomMissionDraft,
} from '../geo/customMissions';
import { proceduralElevationAt } from '../geo/geodesy';
import { MISSION_CATALOG } from '../geo/missions';
import {
  buildMissionElevationProfile,
  type MissionDebriefRecord,
  type MissionPersonalBest,
} from '../geo/missionScoring';
import { REGION_PRESETS } from '../geo/regions';
import type {
  ActiveMissionState,
  MissionCheckpoint,
  MissionDefinition,
  VehicleType,
  WeatherMode,
} from '../geo/types';

interface MissionsModalProps {
  open: boolean;
  activeMission: ActiveMissionState | null;
  bestTimesSec: Record<string, number>;
  missionRecords?: Record<string, MissionPersonalBest>;
  recentDebriefs?: MissionDebriefRecord[];
  customMissions?: MissionDefinition[];
  activeRegionId?: string;
  cameraTelemetry?: {
    lat: number;
    lng: number;
    terrainElevationM: number;
    cameraAltitudeM: number;
  };
  terrainSampler?: (lat: number, lng: number) => number;
  onSaveCustomMission?: (mission: MissionDefinition) => void;
  onDeleteCustomMission?: (missionId: string) => void;
  onStartMission: (mission: MissionDefinition) => void;
  onAbortMission: () => void;
  onOpenDebrief?: (debrief: MissionDebriefRecord) => void;
  onClose: () => void;
}

const VEHICLE_OPTIONS: Array<{ value: VehicleType; label: string }> = [
  { value: 'aeroplane', label: 'Aeroplane' },
  { value: 'fighter', label: 'Fighter Jet' },
  { value: 'helicopter', label: 'Helicopter' },
  { value: 'boat', label: 'Patrol Boat' },
  { value: 'car', label: 'Rally Car' },
  { value: 'bike', label: 'Trail Bike' },
];

const CATEGORY_OPTIONS: Array<{ value: MissionDefinition['category']; label: string }> = [
  { value: 'slalom-race', label: '3D Gate Race' },
  { value: 'rescue-medevac', label: 'Rescue & Drop' },
  { value: 'rally-trial', label: 'Rally Trial' },
  { value: 'maritime-intercept', label: 'Maritime Intercept' },
  { value: 'ils-training', label: 'ILS Approach' },
];

const WEATHER_OPTIONS: WeatherMode[] = ['clear', 'clouds', 'rain', 'storm', 'snow'];

const CHECKPOINT_KINDS: Array<{ value: MissionCheckpoint['kind']; label: string }> = [
  { value: 'gate', label: 'Gate' },
  { value: 'cargo-drop', label: 'Supply Drop' },
  { value: 'landing-zone', label: 'Landing LZ' },
  { value: 'intercept', label: 'Intercept' },
];

export function MissionsModal({
  open,
  activeMission,
  bestTimesSec,
  missionRecords = {},
  recentDebriefs = [],
  customMissions = [],
  activeRegionId = REGION_PRESETS[0].id,
  cameraTelemetry,
  terrainSampler = proceduralElevationAt,
  onSaveCustomMission,
  onDeleteCustomMission,
  onStartMission,
  onAbortMission,
  onOpenDebrief,
  onClose,
}: MissionsModalProps) {
  const allMissions = useMemo(
    () => [...customMissions, ...MISSION_CATALOG],
    [customMissions],
  );

  const [selectedMissionId, setSelectedMissionId] = useState<string>(
    () => activeMission?.mission.id ?? allMissions[0]?.id ?? '',
  );
  const [focusedGateIdx, setFocusedGateIdx] = useState<number>(0);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderError, setBuilderError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CustomMissionDraft>(() =>
    createDefaultCustomMissionDraft(activeRegionId, 'slalom-race', 'aeroplane', terrainSampler),
  );

  useEffect(() => {
    if (activeMission?.mission.id) {
      setSelectedMissionId(activeMission.mission.id);
    }
  }, [activeMission?.mission.id]);

  useEffect(() => {
    if (!allMissions.some((m) => m.id === selectedMissionId) && allMissions[0]) {
      setSelectedMissionId(allMissions[0].id);
    }
  }, [allMissions, selectedMissionId]);

  useEffect(() => {
    setFocusedGateIdx(0);
  }, [selectedMissionId, builderOpen]);

  useEffect(() => {
    if (!open) {
      setBuilderOpen(false);
      setBuilderError(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (builderOpen) {
          setBuilderOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, builderOpen, onClose]);

  const selectedMission = useMemo(
    () => allMissions.find((m) => m.id === selectedMissionId) ?? allMissions[0],
    [allMissions, selectedMissionId],
  );

  const previewMission: MissionDefinition | undefined = useMemo(() => {
    if (!builderOpen) return selectedMission;
    const built = validateAndBuildCustomMission({
      ...draft,
      title: draft.title.trim() || 'Draft Route',
    });
    if (built.mission) return built.mission;
    return {
      id: draft.id || 'draft-preview',
      title: draft.title || 'Custom Draft',
      category: draft.category,
      regionId: draft.regionId,
      vehicleType: draft.vehicleType,
      difficulty: draft.difficulty,
      briefing: draft.briefing,
      weatherOverride: draft.weatherOverride,
      rewardXp: 300,
      parTimeSec: estimateMissionParTimeSec(draft.checkpoints, draft.vehicleType),
      checkpoints: draft.checkpoints,
      isCustom: true,
    };
  }, [builderOpen, draft, selectedMission]);

  const elevationProfile = useMemo(
    () =>
      previewMission && previewMission.checkpoints.length >= 2
        ? buildMissionElevationProfile(previewMission, terrainSampler)
        : null,
    [previewMission, terrainSampler],
  );

  if (!open) return null;

  const openNewBuilder = () => {
    setDraft(
      createDefaultCustomMissionDraft(activeRegionId, 'slalom-race', 'aeroplane', terrainSampler),
    );
    setBuilderError(null);
    setBuilderOpen(true);
  };

  const openEditBuilder = (m: MissionDefinition) => {
    setDraft({
      id: m.id,
      title: m.title,
      category: m.category,
      regionId: m.regionId,
      vehicleType: m.vehicleType,
      difficulty: m.difficulty,
      briefing: m.briefing,
      weatherOverride: m.weatherOverride ?? 'clear',
      parTimeSec: m.parTimeSec,
      checkpoints: m.checkpoints.map((cp) => ({ ...cp })),
    });
    setBuilderError(null);
    setBuilderOpen(true);
  };

  const handleSaveDraft = (launchImmediately: boolean) => {
    const { mission, error } = validateAndBuildCustomMission(draft);
    if (!mission || error) {
      setBuilderError(error ?? 'Unable to save mission.');
      return;
    }
    setBuilderError(null);
    onSaveCustomMission?.(mission);
    setSelectedMissionId(mission.id);
    setBuilderOpen(false);
    if (launchImmediately) {
      onStartMission(mission);
      onClose();
    }
  };

  const selectedRecord = previewMission ? missionRecords[previewMission.id] : undefined;
  const selectedDebrief = previewMission
    ? recentDebriefs.find((d) => d.missionId === previewMission.id)
    : undefined;
  const selectedBestTime = previewMission
    ? selectedRecord?.bestTimeSec ?? bestTimesSec[previewMission.id]
    : undefined;
  const isSelectedActive =
    Boolean(previewMission) &&
    activeMission?.mission.id === previewMission.id &&
    !activeMission.completed;
  const focusedCheckpoint =
    previewMission?.checkpoints[
      Math.min(focusedGateIdx, Math.max(0, (previewMission?.checkpoints.length ?? 1) - 1))
    ];

  // SVG route elevation profile geometry
  const profW = 360;
  const profH = 110;
  const padX = 14;
  const padY = 14;
  const plotW = profW - padX * 2;
  const plotH = profH - padY * 2;
  const totalDist = Math.max(0.1, elevationProfile?.totalDistanceKm ?? 1);
  const minE = elevationProfile?.minElevM ?? 0;
  const maxE = Math.max(minE + 100, elevationProfile?.maxElevM ?? 1000);

  const toX = (distKm: number) => padX + (distKm / totalDist) * plotW;
  const toY = (elevM: number) =>
    padY + plotH - ((elevM - minE) / (maxE - minE)) * plotH;

  const terrainPolyPoints = elevationProfile
    ? [
        `${padX},${padY + plotH}`,
        ...elevationProfile.points.map((p) => `${toX(p.distKm).toFixed(1)},${toY(p.terrainElevM).toFixed(1)}`),
        `${(padX + plotW).toFixed(1)},${padY + plotH}`,
      ].join(' ')
    : '';
  const routePathPoints = elevationProfile
    ? elevationProfile.points
        .map((p) => `${toX(p.distKm).toFixed(1)},${toY(p.targetAltM).toFixed(1)}`)
        .join(' ')
    : '';

  return (
    <div
      data-testid="missions-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Missions, Interactive Briefing, and Custom Mission Creator"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 px-4 py-6 pointer-events-auto overflow-y-auto"
    >
      <div className="w-full max-w-5xl hud-glass-elevated rounded-2xl p-5 text-slate-100">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Flag className="w-4 h-4" aria-hidden="true" />
              <span>Tactical Operations, Briefings &amp; Mission Creator</span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-white mt-0.5">
              {builderOpen
                ? 'Custom Gate Race & Rescue Mission Creator'
                : 'Select Mission & Inspect Route Profile'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {onSaveCustomMission && (
              <button
                type="button"
                data-testid="open-custom-mission-builder"
                onClick={() => (builderOpen ? setBuilderOpen(false) : openNewBuilder())}
                className={`hud-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  builderOpen
                    ? 'bg-white/10 border-white/20 text-slate-200 hover:bg-white/18'
                    : 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/32'
                }`}
              >
                {builderOpen ? (
                  <span>Back to Missions</span>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Create Mission</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              data-testid="missions-modal-close"
              aria-label="Close missions modal"
              className="hud-btn p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {activeMission && !activeMission.completed && !builderOpen && (
          <div className="mt-3.5 px-3.5 py-2.5 rounded-xl bg-sky-500/15 border border-sky-400/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-sky-300" aria-hidden="true" />
              <span>
                Active: <strong className="text-white">{activeMission.mission.title}</strong> · Gate{' '}
                {activeMission.currentIndex + 1}/{activeMission.mission.checkpoints.length} ·{' '}
                <span className="font-mono-tabular text-sky-300">
                  {activeMission.elapsedSec.toFixed(1)}s
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={onAbortMission}
              className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-[11px] font-medium cursor-pointer"
            >
              Abort Mission
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-4">
          {/* Left Column: Mission Catalog OR Custom Mission Builder Form */}
          {builderOpen ? (
            <div
              data-testid="custom-mission-builder"
              className="lg:col-span-6 space-y-3 max-h-[62vh] overflow-y-auto terra-scroll pr-1"
            >
              <div className="rounded-xl bg-white/[0.04] border border-white/12 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block text-[11px]">
                    <span className="text-slate-400 uppercase font-mono-tabular text-[10px]">
                      Mission Title
                    </span>
                    <input
                      type="text"
                      value={draft.title}
                      maxLength={54}
                      data-testid="custom-mission-title-input"
                      onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                      className="mt-1 w-full rounded-lg bg-slate-950/80 border border-white/15 focus:border-cyan-400 px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                  </label>

                  <label className="block text-[11px]">
                    <span className="text-slate-400 uppercase font-mono-tabular text-[10px]">
                      Operation Type
                    </span>
                    <select
                      value={draft.category}
                      data-testid="custom-mission-category-select"
                      onChange={(e) => {
                        const nextCat = e.target.value as MissionDefinition['category'];
                        setDraft((d) =>
                          createDefaultCustomMissionDraft(
                            d.regionId,
                            nextCat,
                            nextCat === 'rescue-medevac'
                              ? 'helicopter'
                              : nextCat === 'maritime-intercept'
                                ? 'boat'
                                : nextCat === 'rally-trial'
                                  ? 'car'
                                  : d.vehicleType,
                            terrainSampler,
                          ),
                        );
                      }}
                      className="mt-1 w-full rounded-lg bg-slate-950/80 border border-white/15 focus:border-cyan-400 px-2.5 py-1.5 text-xs text-white outline-none"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-[11px]">
                    <span className="text-slate-400 uppercase font-mono-tabular text-[10px]">
                      Region Seed
                    </span>
                    <select
                      value={draft.regionId}
                      data-testid="custom-mission-region-select"
                      onChange={(e) => {
                        const nextReg = e.target.value;
                        setDraft((d) => ({
                          ...createDefaultCustomMissionDraft(
                            nextReg,
                            d.category,
                            d.vehicleType,
                            terrainSampler,
                          ),
                          id: d.id,
                          title: d.title,
                          weatherOverride: d.weatherOverride,
                        }));
                      }}
                      className="mt-1 w-full rounded-lg bg-slate-950/80 border border-white/15 focus:border-cyan-400 px-2.5 py-1.5 text-xs text-white outline-none"
                    >
                      {REGION_PRESETS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[11px]">
                      <span className="text-slate-400 uppercase font-mono-tabular text-[10px]">
                        Vehicle
                      </span>
                      <select
                        value={draft.vehicleType}
                        data-testid="custom-mission-vehicle-select"
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            vehicleType: e.target.value as VehicleType,
                          }))
                        }
                        className="mt-1 w-full rounded-lg bg-slate-950/80 border border-white/15 focus:border-cyan-400 px-2 py-1.5 text-xs text-white outline-none"
                      >
                        {VEHICLE_OPTIONS.map((v) => (
                          <option key={v.value} value={v.value}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-[11px]">
                      <span className="text-slate-400 uppercase font-mono-tabular text-[10px]">
                        Weather
                      </span>
                      <select
                        value={draft.weatherOverride}
                        data-testid="custom-mission-weather-select"
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            weatherOverride: e.target.value as WeatherMode,
                          }))
                        }
                        className="mt-1 w-full rounded-lg bg-slate-950/80 border border-white/15 focus:border-cyan-400 px-2 py-1.5 text-xs text-white capitalize outline-none"
                      >
                        {WEATHER_OPTIONS.map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <label className="block text-[11px]">
                  <span className="text-slate-400 uppercase font-mono-tabular text-[10px]">
                    Mission Briefing Notes
                  </span>
                  <input
                    type="text"
                    value={draft.briefing}
                    maxLength={140}
                    onChange={(e) => setDraft((d) => ({ ...d, briefing: e.target.value }))}
                    className="mt-1 w-full rounded-lg bg-slate-950/80 border border-white/15 focus:border-cyan-400 px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                  />
                </label>

                {/* Checkpoints / Gates Builder List */}
                <div className="pt-2 border-t border-white/10 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10.5px] font-mono-tabular uppercase tracking-wider text-cyan-300 font-semibold">
                      Gates &amp; Checkpoints ({draft.checkpoints.length})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="custom-mission-add-camera-gate"
                        onClick={() => {
                          const camLat = cameraTelemetry?.lat ?? REGION_PRESETS[0].lat;
                          const camLng = cameraTelemetry?.lng ?? REGION_PRESETS[0].lng;
                          const camAlt = cameraTelemetry?.cameraAltitudeM ?? 2200;
                          setDraft((d) =>
                            appendCameraGateToDraft(d, camLat, camLng, camAlt, terrainSampler),
                          );
                        }}
                        className="hud-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/32 border border-sky-400/45 text-sky-200 text-[11px] font-semibold cursor-pointer"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>Add Gate @ Camera</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {draft.checkpoints.map((cp, idx) => (
                      <div
                        key={cp.id}
                        data-testid={`custom-gate-row-${idx}`}
                        className="rounded-lg bg-black/35 border border-white/10 p-2 space-y-1.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular text-amber-300 font-semibold shrink-0">
                            G{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={cp.label}
                            aria-label={`Gate ${idx + 1} label`}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraft((d) => ({
                                ...d,
                                checkpoints: d.checkpoints.map((item, i) =>
                                  i === idx ? { ...item, label: val } : item,
                                ),
                              }));
                            }}
                            className="flex-1 min-w-0 rounded bg-slate-950/85 border border-white/12 px-2 py-0.5 text-[11px] text-white outline-none"
                          />
                          <select
                            value={cp.kind}
                            aria-label={`Gate ${idx + 1} type`}
                            onChange={(e) => {
                              const val = e.target.value as MissionCheckpoint['kind'];
                              setDraft((d) => ({
                                ...d,
                                checkpoints: d.checkpoints.map((item, i) =>
                                  i === idx ? { ...item, kind: val } : item,
                                ),
                              }));
                            }}
                            className="rounded bg-slate-950/85 border border-white/12 px-1.5 py-0.5 text-[10.5px] text-sky-200 outline-none"
                          >
                            {CHECKPOINT_KINDS.map((k) => (
                              <option key={k.value} value={k.value}>
                                {k.label}
                              </option>
                            ))}
                          </select>
                          {draft.checkpoints.length > 2 && (
                            <button
                              type="button"
                              aria-label={`Remove Gate ${idx + 1}`}
                              onClick={() =>
                                setDraft((d) => ({
                                  ...d,
                                  checkpoints: d.checkpoints.filter((_, i) => i !== idx),
                                }))
                              }
                              className="p-1 text-slate-400 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-4 gap-1.5 font-mono-tabular text-[10px]">
                          <label className="block">
                            <span className="text-slate-400">Lat</span>
                            <input
                              type="number"
                              step="0.001"
                              value={cp.lat}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setDraft((d) => ({
                                  ...d,
                                  checkpoints: d.checkpoints.map((item, i) =>
                                    i === idx ? { ...item, lat: val } : item,
                                  ),
                                }));
                              }}
                              className="w-full rounded bg-slate-950/80 border border-white/10 px-1.5 py-0.5 text-slate-200 outline-none"
                            />
                          </label>
                          <label className="block">
                            <span className="text-slate-400">Lng</span>
                            <input
                              type="number"
                              step="0.001"
                              value={cp.lng}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setDraft((d) => ({
                                  ...d,
                                  checkpoints: d.checkpoints.map((item, i) =>
                                    i === idx ? { ...item, lng: val } : item,
                                  ),
                                }));
                              }}
                              className="w-full rounded bg-slate-950/80 border border-white/10 px-1.5 py-0.5 text-slate-200 outline-none"
                            />
                          </label>
                          <label className="block">
                            <span className="text-slate-400">Alt (m)</span>
                            <input
                              type="number"
                              step="25"
                              value={cp.targetAltM}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setDraft((d) => ({
                                  ...d,
                                  checkpoints: d.checkpoints.map((item, i) =>
                                    i === idx ? { ...item, targetAltM: val } : item,
                                  ),
                                }));
                              }}
                              className="w-full rounded bg-slate-950/80 border border-white/10 px-1.5 py-0.5 text-sky-300 outline-none"
                            />
                          </label>
                          <label className="block">
                            <span className="text-slate-400">Ring (m)</span>
                            <input
                              type="number"
                              step="20"
                              min={150}
                              max={1200}
                              value={cp.radiusM}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setDraft((d) => ({
                                  ...d,
                                  checkpoints: d.checkpoints.map((item, i) =>
                                    i === idx ? { ...item, radiusM: val } : item,
                                  ),
                                }));
                              }}
                              className="w-full rounded bg-slate-950/80 border border-white/10 px-1.5 py-0.5 text-amber-200 outline-none"
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

              </div>
            </div>
          ) : (
            <div className="lg:col-span-6 space-y-2.5 max-h-[62vh] overflow-y-auto terra-scroll pr-1">
              {allMissions.map((m) => {
                const record = missionRecords[m.id];
                const best = record?.bestTimeSec ?? bestTimesSec[m.id];
                const isSelected = selectedMission?.id === m.id;
                const isActive = activeMission?.mission.id === m.id && !activeMission.completed;
                const diffBadge =
                  m.difficulty === 'Ace'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                    : m.difficulty === 'Tactical'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40';

                return (
                  <div
                    key={m.id}
                    className={`w-full rounded-xl p-3 border transition-colors space-y-2 ${
                      isSelected
                        ? 'bg-sky-500/15 border-sky-400/65 shadow-[0_0_16px_rgba(56,189,248,0.16)]'
                        : isActive
                          ? 'bg-sky-500/8 border-sky-400/40'
                          : 'bg-white/[0.04] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`mission-card-${m.id}`}
                      onClick={() => setSelectedMissionId(m.id)}
                      className="w-full text-left cursor-pointer space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono-tabular font-semibold uppercase border ${diffBadge}`}
                          >
                            {m.difficulty} · {m.vehicleType.toUpperCase()}
                          </span>
                          {m.isCustom && (
                            <span
                              data-testid={`mission-custom-badge-${m.id}`}
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold uppercase bg-cyan-500/20 text-cyan-200 border border-cyan-400/45"
                            >
                              CUSTOM
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-mono-tabular">
                          {record?.bestGrade && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/45 text-amber-200 font-bold">
                              RANK {record.bestGrade}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <Award className="w-3.5 h-3.5" aria-hidden="true" />
                            +{m.rewardXp} XP
                          </span>
                        </div>
                      </div>

                      <div>
                        <h3 className="text-sm font-semibold text-white">{m.title}</h3>
                        <p className="text-[11.5px] text-slate-300 leading-snug mt-0.5">{m.briefing}</p>
                      </div>
                    </button>

                    <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400 pt-1.5 border-t border-white/8">
                      <span>
                        {m.checkpoints.length} Gates · Par {m.parTimeSec}s
                      </span>
                      <div className="flex items-center gap-2">
                        {typeof best === 'number' && (
                          <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                            <Trophy className="w-3 h-3" aria-hidden="true" />
                            {best.toFixed(1)}s
                            {record ? ` (${record.bestScore} pts)` : ''}
                          </span>
                        )}
                        {m.isCustom && onSaveCustomMission && (
                          <button
                            type="button"
                            aria-label={`Edit ${m.title}`}
                            data-testid={`mission-edit-${m.id}`}
                            onClick={() => openEditBuilder(m)}
                            className="p-1 rounded bg-white/8 hover:bg-white/16 text-cyan-200 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                        {m.isCustom && onDeleteCustomMission && (
                          <button
                            type="button"
                            aria-label={`Delete ${m.title}`}
                            data-testid={`mission-delete-${m.id}`}
                            onClick={() => onDeleteCustomMission(m.id)}
                            className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Right Column: Interactive Mission Briefing & Live Route Elevation Profile */}
          {previewMission && elevationProfile && (
            <div
              data-testid="mission-briefing-panel"
              className="lg:col-span-6 rounded-xl bg-white/[0.04] border border-white/12 p-4 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                      {builderOpen
                        ? 'Live Route Clearance Preview'
                        : 'Interactive Mission Briefing'}
                    </div>
                    <h3 className="text-base font-semibold text-white mt-0.5">
                      {previewMission.title}
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {previewMission.briefing}
                    </p>
                  </div>
                </div>

                {/* Briefing Parameters */}
                <div className="grid grid-cols-4 gap-2 text-[11px] font-mono-tabular">
                  <div className="rounded-lg bg-black/30 border border-white/8 p-2">
                    <div className="text-[9.5px] text-slate-400">DISTANCE</div>
                    <div className="text-white font-semibold mt-0.5">
                      {elevationProfile.totalDistanceKm.toFixed(1)} km
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/30 border border-white/8 p-2">
                    <div className="text-[9.5px] text-slate-400">PAR TIME</div>
                    <div className="text-sky-300 font-semibold mt-0.5">
                      {previewMission.parTimeSec}s
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/30 border border-white/8 p-2">
                    <div className="text-[9.5px] text-slate-400">WEATHER</div>
                    <div className="text-amber-300 font-semibold capitalize mt-0.5">
                      {previewMission.weatherOverride ?? 'Clear'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/30 border border-white/8 p-2">
                    <div className="text-[9.5px] text-slate-400">BEST</div>
                    <div className="text-emerald-300 font-semibold mt-0.5">
                      {typeof selectedBestTime === 'number'
                        ? `${selectedBestTime.toFixed(1)}s`
                        : 'Unset'}
                    </div>
                  </div>
                </div>

                {/* Interactive Route Terrain vs Gate Altitude Profile */}
                <div className="rounded-xl bg-[#070b11]/85 border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[10.5px] font-mono-tabular">
                    <span className="text-sky-300 font-semibold">
                      ROUTE ALTITUDE &amp; TERRAIN CLEARANCE
                    </span>
                    <span className="text-slate-400">
                      {Math.round(minE)}m – {Math.round(maxE)}m
                    </span>
                  </div>

                  <svg
                    viewBox={`0 0 ${profW} ${profH}`}
                    className="w-full h-28 overflow-visible"
                    aria-label="Mission vertical route elevation profile"
                  >
                    <polygon points={terrainPolyPoints} fill="rgba(16, 185, 129, 0.22)" />
                    <polyline
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="1.4"
                      points={elevationProfile.points
                        .map((p) => `${toX(p.distKm).toFixed(1)},${toY(p.terrainElevM).toFixed(1)}`)
                        .join(' ')}
                    />
                    <polyline
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2"
                      strokeDasharray="4 3"
                      points={routePathPoints}
                    />
                    {elevationProfile.gateNodes.map((node, idx) => {
                      const cx = toX(node.distKm);
                      const cy = toY(node.targetAltM);
                      const active = idx === focusedGateIdx;
                      return (
                        <g
                          key={node.checkpointIndex ?? idx}
                          onClick={() => setFocusedGateIdx(idx)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={cx}
                            cy={cy}
                            r={active ? 6.5 : 4.5}
                            fill={active ? '#fbbf24' : '#38bdf8'}
                            stroke="#090d14"
                            strokeWidth="1.5"
                          />
                          <text
                            x={cx}
                            y={cy - 9}
                            textAnchor="middle"
                            fontSize="9"
                            fill={active ? '#fde68a' : '#bae6fd'}
                            fontWeight="700"
                          >
                            G{idx + 1}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {/* Gate Selector Pills */}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {previewMission.checkpoints.map((cp, idx) => (
                      <button
                        key={cp.id}
                        type="button"
                        data-testid={`briefing-gate-tab-${idx}`}
                        onClick={() => setFocusedGateIdx(idx)}
                        className={`px-2 py-1 rounded-md text-[10.5px] font-mono-tabular border cursor-pointer transition-colors ${
                          focusedGateIdx === idx
                            ? 'bg-amber-400/20 border-amber-300/60 text-amber-200 font-semibold'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        Gate {idx + 1}
                      </button>
                    ))}
                  </div>

                  {focusedCheckpoint && (
                    <div
                      data-testid="briefing-gate-detail"
                      className="rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            {focusedCheckpoint.label}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-slate-400">
                            {focusedCheckpoint.lat.toFixed(3)}°, {focusedCheckpoint.lng.toFixed(3)}° ·{' '}
                            <span className="uppercase text-sky-300">{focusedCheckpoint.kind}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular shrink-0">
                        <div className="text-sky-300 font-semibold">
                          ALT {focusedCheckpoint.targetAltM}m
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Ring {focusedCheckpoint.radiusM}m
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Briefing Action Footer */}
              {!builderOpen && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                  {selectedDebrief && onOpenDebrief ? (
                    <button
                      type="button"
                      data-testid="briefing-view-debrief-btn"
                      onClick={() => {
                        onClose();
                        onOpenDebrief(selectedDebrief);
                      }}
                      className="hud-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/45 text-cyan-200 text-xs font-semibold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Last Debrief ({selectedDebrief.grade})</span>
                    </button>
                  ) : (
                    <span className="text-[11px] font-mono-tabular text-slate-400 inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      Zero-login local progress
                    </span>
                  )}

                  <button
                    type="button"
                    data-testid={`mission-launch-${previewMission.id}`}
                    onClick={() => {
                      onStartMission(previewMission);
                      onClose();
                    }}
                    className="hud-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-b from-sky-400 to-sky-500 hover:from-sky-300 hover:to-sky-400 text-slate-950 font-semibold text-xs cursor-pointer shadow-[0_4px_16px_rgba(56,189,248,0.28)]"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>{isSelectedActive ? 'Restart Mission' : 'Launch Mission'}</span>
                  </button>
                </div>
              )}
              {/* Builder Action Footer (pinned cleanly inside right panel) */}
              {builderOpen && (
                <div className="space-y-2 pt-2 border-t border-white/10">
                  {builderError && (
                    <div
                      role="alert"
                      data-testid="custom-mission-error"
                      className="rounded-lg bg-rose-500/20 border border-rose-400/50 px-3 py-1.5 text-xs text-rose-200"
                    >
                      {builderError}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      data-testid="custom-mission-save-btn"
                      onClick={() => handleSaveDraft(false)}
                      className="hud-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/18 border border-white/20 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                      <span>Save Custom Mission</span>
                    </button>
                    <button
                      type="button"
                      data-testid="custom-mission-launch-btn"
                      onClick={() => handleSaveDraft(true)}
                      className="hud-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-b from-sky-400 to-sky-500 hover:from-sky-300 hover:to-sky-400 text-slate-950 text-xs font-semibold cursor-pointer shadow-[0_4px_16px_rgba(56,189,248,0.28)]"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      <span>Save &amp; Launch</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
