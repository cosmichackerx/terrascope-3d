import { useState } from 'react';
import { Award, Check, CheckCircle2, Download, Lock, Medal, Shield, Sparkles, X, Zap } from 'lucide-react';
import {
  ACHIEVEMENT_BADGES,
  computeRankProgress,
  getSkillUpgradeCost,
  PILOT_SKILL_TREE,
} from '../geo/proficiency';
import type { PilotProficiencyState, SkillId } from '../geo/types';

interface PilotProficiencyModalProps {
  open: boolean;
  proficiency: PilotProficiencyState;
  blackboxReportsCount?: number;
  onUpgradeSkill: (skillId: SkillId) => void;
  onExportMissionJson?: () => void;
  onClose: () => void;
}

export function PilotProficiencyModal({
  open,
  proficiency,
  blackboxReportsCount = 0,
  onUpgradeSkill,
  onExportMissionJson,
  onClose,
}: PilotProficiencyModalProps) {
  const [exportedJustNow, setExportedJustNow] = useState(false);
  if (!open) return null;

  const rankProgress = computeRankProgress(proficiency);

  return (
    <div
      data-testid="pilot-proficiency-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Pilot proficiency and skill upgrades"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/72 backdrop-blur-sm px-4 pointer-events-auto overflow-y-auto py-6"
    >
      <div className="w-full max-w-xl hud-glass-elevated rounded-2xl p-5 text-slate-100">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="flex-1">
            <div className="flex items-center gap-2 text-sky-400 text-xs font-semibold uppercase tracking-wider">
              <Award className="w-4 h-4" aria-hidden="true" />
              <span>Pilot Proficiency · {proficiency.rank}</span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-white mt-0.5">
              Flight Record, Achievements & Skills
            </h2>
            {/* Rank Progression Bar */}
            <div className="mt-2 max-w-xs">
              <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 mb-1">
                <span>RANK: {rankProgress.rank.toUpperCase()}</span>
                <span>
                  {rankProgress.nextRank === 'MAX'
                    ? 'MAX RANK'
                    : `NEXT: ${rankProgress.nextRank.toUpperCase()} (${rankProgress.progressPct}%)`}
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all duration-300"
                  style={{ width: `${rankProgress.progressPct}%` }}
                />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onExportMissionJson && (
              <button
                type="button"
                data-testid="export-mission-json-btn"
                onClick={() => {
                  onExportMissionJson();
                  setExportedJustNow(true);
                  window.setTimeout(() => setExportedJustNow(false), 2200);
                }}
                title={`Export pilot proficiency, ${proficiency.flightHours.toFixed(2)}h flight hours, and ${blackboxReportsCount} blackbox mission report(s) as JSON`}
                className={`hud-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  exportedJustNow
                    ? 'bg-emerald-500/22 border border-emerald-400/50 text-emerald-200'
                    : 'bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200'
                }`}
              >
                {exportedJustNow ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{exportedJustNow ? 'Exported JSON' : 'Export JSON'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close pilot proficiency modal"
              className="hud-btn p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Career Telemetry Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4 font-mono-tabular">
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
            <div className="text-[10px] text-slate-400">HOURS</div>
            <div className="text-sm font-bold text-white mt-0.5">
              {proficiency.flightHours.toFixed(2)}h
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
            <div className="text-[10px] text-slate-400">DISTANCE</div>
            <div className="text-sm font-bold text-cyan-300 mt-0.5">
              {proficiency.totalDistanceKm.toFixed(1)} km
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
            <div className="text-[10px] text-slate-400">LANDINGS</div>
            <div className="text-sm font-bold text-emerald-400 mt-0.5">
              {proficiency.landingsCount}
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
            <div className="text-[10px] text-slate-400">PRECISION</div>
            <div className="text-sm font-bold text-sky-400 mt-0.5">
              {proficiency.avgLandingPrecisionPct}%
            </div>
          </div>
          <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5 col-span-2 sm:col-span-1">
            <div className="text-[10px] text-slate-400">XP</div>
            <div
              data-testid="proficiency-xp"
              className="text-sm font-bold text-amber-400 mt-0.5"
            >
              {proficiency.xp} XP
            </div>
          </div>
        </div>

        {/* Skill Tree */}
        <div className="mt-4 space-y-2.5">
          {PILOT_SKILL_TREE.map((skill) => {
            const level = proficiency.skills[skill.id];
            const isMax = level >= skill.maxLevel;
            const cost = getSkillUpgradeCost(skill.id, level);
            const canAfford = !isMax && proficiency.xp >= cost;

            return (
              <div
                key={skill.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/[0.04] border border-white/10 rounded-xl p-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {skill.id === 'advancedStability' ? (
                      <Shield className="w-4 h-4 text-sky-400" aria-hidden="true" />
                    ) : skill.id === 'fuelEfficiency' ? (
                      <Zap className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-amber-400" aria-hidden="true" />
                    )}
                    <span className="text-sm font-semibold text-white">{skill.name}</span>
                    <span className="text-[11px] font-mono-tabular text-slate-400">
                      LVL {level}/{skill.maxLevel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{skill.description}</p>
                  <div className="flex items-center gap-2 pt-0.5">
                    <div className="flex items-center gap-1">
                      {Array.from({ length: skill.maxLevel }, (_, idx) => (
                        <span
                          key={idx}
                          className={`w-5 h-1.5 rounded-sm ${
                            idx < level ? 'bg-sky-400' : 'bg-white/12'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[11px] text-sky-300 font-mono-tabular">
                      {skill.effectPerLevel}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canAfford || isMax}
                  onClick={() => onUpgradeSkill(skill.id)}
                  data-testid={`skill-upgrade-${skill.id}`}
                  className={`hud-btn px-3 py-1.5 rounded-lg text-xs font-semibold font-mono-tabular whitespace-nowrap ${
                    isMax
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 cursor-default inline-flex items-center gap-1'
                      : canAfford
                        ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer shadow-sm'
                        : 'bg-white/8 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {isMax ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Maxed</span>
                    </>
                  ) : (
                    `Upgrade · ${cost} XP`
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Unlockable Achievement Stickers */}
        <div className="mt-4 pt-3 border-t border-white/10">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Achievement Stickers ({proficiency.achievements.length}/{ACHIEVEMENT_BADGES.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ACHIEVEMENT_BADGES.map((badge) => {
              const unlocked = proficiency.achievements.includes(badge.id);
              return (
                <div
                  key={badge.id}
                  data-testid={`badge-${badge.id}`}
                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 border text-xs ${
                    unlocked
                      ? 'bg-amber-500/12 border-amber-400/40 text-amber-200'
                      : 'bg-white/3 border-white/8 text-slate-500'
                  }`}
                >
                  {unlocked ? (
                    <Medal className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{badge.title}</div>
                    <div className="text-[10px] opacity-80 truncate">{badge.subtitle}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
