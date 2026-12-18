import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronRight, Download, Link2, Loader2 } from 'lucide-react';
import { MountIcon } from './MountIcon';
import type { ProfileAnalysis } from '../types';
import {
  analyzeProfileClient,
  formatShortMultiplier,
  formatSioMultiplierScore,
  profileAnalysisToCsv,
} from '../utils/clientProfileAnalyzer';
import { computeBaseMultiplier } from '../utils/mountOptimizer';
import shareButtonGuideImg from '../assets/images/sio_share_button_crop.png';

interface ProfileAnalyzerProps {
  analysis: ProfileAnalysis | null;
  onAnalysisChange: (next: ProfileAnalysis | null) => void;
}

function formatPct(val: number): string {
  return `${Number.isInteger(val) ? val : val.toFixed(2).replace(/\.?0+$/, '')}%`;
}

function formatNum(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
}

export function ProfileAnalyzer({
  analysis,
  onAnalysisChange,
}: ProfileAnalyzerProps) {
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inventoryGuideOpen, setInventoryGuideOpen] = useState(false);
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const [showAnalysisBreakdown] = useState(false);

  async function runAnalyze(targetUrl: string) {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setError('Paste a sio-tools.exp0.dev profile URL (?code=..., ?raw=...) or short code first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await analyzeProfileClient(trimmed, {
        includeUniversalModule: true,
      });
      onAnalysisChange(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze profile URL');
    } finally {
      setLoading(false);
    }
  }

  const baseMultiplier = useMemo(() => {
    if (!analysis) return null;
    return computeBaseMultiplier(analysis.damage_pools);
  }, [analysis]);

  function handleDownloadProfileJson() {
    if (!analysis) return;
    const { raw_config: _rawConfig, ...exportableAnalysis } = analysis;
    const payload = {
      ...exportableAnalysis,
      include_universal_module: true,
      base_multiplier: baseMultiplier ?? analysis.base_multiplier,
      damage_pools: analysis.damage_pools.map((row) => ({
        ...row,
        adjusted_value: row.adjusted_with_universal_module,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sio_profile_damage_pools.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleDownloadProfileCsv() {
    if (!analysis) return;
    const csvText = profileAnalysisToCsv(analysis, baseMultiplier);
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sio_profile_damage_pools.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section id="profile-analyzer" className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1
            className="font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight"
            style={{ fontSize: 'clamp(2rem, 3.2vw, 2.75rem)', textWrap: 'balance' }}
          >
            Import Profile
          </h1>
          <p className="mt-2 text-lg text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
            Share a <span className="font-mono text-base text-sky-600 dark:text-sky-400">sio-tools.exp0.dev</span> profile URL to extract mount specific damage pools for the optimizer to use for component allocation analysis.{' '}
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              The multiplier gains from this app do not take into account non-mount pools. The comparison is only for mount specific damage pools.
            </strong>
          </p>
        </div>

        {analysis && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadProfileJson}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <Download className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Export Profile JSON
            </button>
            <button
              type="button"
              onClick={handleDownloadProfileCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <Download className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Export Profile CSV
            </button>
          </div>
        )}
      </div>

      {/* URL Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runAnalyze(urlInput);
        }}
        className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-sm"
      >
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://sio-tools.exp0.dev/?code=..."
              aria-label="Profile URL"
              className="w-full pl-9 pr-3 py-2.5 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 focus:bg-white dark:focus:bg-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 bg-slate-900 dark:bg-sky-400 rounded-lg hover:bg-slate-800 dark:hover:bg-sky-300 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Analyzing...' : 'Analyze Profile'}
            </button>
          </div>
        </div>

        <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-3 border-t border-slate-100 dark:border-slate-800/80">
          <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            On <span className="font-mono text-slate-700 dark:text-slate-300">sio-tools.exp0.dev</span>, click{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-200">Share</span> to copy your share profile URL:
          </div>
          <img
            src={shareButtonGuideImg}
            alt="Share button in sio-tools.exp0.dev profile controls"
            referrerPolicy="no-referrer"
            className="h-11 w-auto max-w-full rounded-lg border border-slate-200 dark:border-slate-700/80 shadow-sm object-contain self-start sm:self-auto"
          />
        </div>

        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          <button
            type="button"
            onClick={() => setInventoryGuideOpen((prev) => !prev)}
            aria-expanded={inventoryGuideOpen}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer select-none"
          >
            <ChevronRight
              className={`w-3.5 h-3.5 transition-transform duration-150 ${inventoryGuideOpen ? 'rotate-90' : ''}`}
            />
            <span>Inputting your component inventory</span>
          </button>
          {inventoryGuideOpen && (
            <ul className="mt-2 list-disc pl-5 space-y-1">
              <li>save your current boards in game to a slot</li>
              <li>empty all boards of components</li>
              <li>filter your components by a type</li>
              <li>
                enter the number of red, y+, y, etc pieces into{' '}
                <a
                  href="#component-inventory"
                  className="font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 underline underline-offset-2"
                >
                  Mount Component Inventory
                </a>
              </li>
              <li>repeat for all mount pool types to complete your component inventory</li>
            </ul>
          )}
        </div>

        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          <button
            type="button"
            onClick={() => setWorkflowOpen((prev) => !prev)}
            aria-expanded={workflowOpen}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer select-none"
          >
            <ChevronRight
              className={`w-3.5 h-3.5 transition-transform duration-150 ${workflowOpen ? 'rotate-90' : ''}`}
            />
            <span>Recommended Phase3 steps</span>
          </button>
          {workflowOpen && (
            <ul className="mt-2 list-disc pl-5 space-y-1">
              <li>on siotools, select LME battle Phase as the scenario and enter in the debuffs + debuff pools</li>
              <li>set all your mount pools to 0</li>
              <li>optimize equipment, tech, etc</li>
              <li>share profile to use with this tool</li>
              <li>enter the mount pool totals from this tool into the mounts on siotools</li>
              <li>batch optimize equipment, tech, etc</li>
              <li>share profile to use with this tool</li>
              <li>update new mount pool totals from this tool into the mounts on siotools</li>
              <li>batch optimize equipment, tech, etc (this should converge the loadout)</li>
            </ul>
          )}
        </div>
      </form>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl p-4 flex items-start gap-3 text-rose-900 dark:text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="text-sm leading-relaxed">{error}</div>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !analysis && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden animate-pulse">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
              <div className="h-4 w-56 bg-slate-200 dark:bg-slate-800 rounded" />
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div key={idx} className="px-4 py-3 flex items-center justify-between gap-4">
                  <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-3.5 w-16 bg-slate-100 dark:bg-slate-800/60 rounded" />
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-6 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden animate-pulse">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
              <div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="p-3.5 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0" />
                  <div className="flex-1 flex items-center justify-between gap-4">
                    <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800/60 rounded" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Results View */}
      {analysis && showAnalysisBreakdown && (
        <div className="space-y-6">
          {/* Base Multiplier Score */}
          {baseMultiplier && (
            <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Base Multiplier Score
                </h3>
                <span className="text-sm text-slate-500 dark:text-slate-400">
                  Product of adjusted pools (mounts &amp; Universal Module subtracted)
                </span>
              </div>

              <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="shrink-0">
                  <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Total Base Multiplier</div>
                  <div className="mt-1 text-4xl font-bold font-mono tabular-nums text-slate-900 dark:text-sky-400 tracking-tight">
                    {formatShortMultiplier(baseMultiplier.score)}
                  </div>
                  {analysis.sio_baseline_multiplier_score != null && (
                    <div className="mt-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      sio-tools Multiplier:{' '}
                      <strong className="font-semibold text-slate-900 dark:text-slate-200">
                        {formatSioMultiplierScore(analysis.sio_baseline_multiplier_score)}
                      </strong>
                      {analysis.sio_multiplier_score != null &&
                        analysis.sio_multiplier_score !== analysis.sio_baseline_multiplier_score && (
                          <span className="text-slate-400 dark:text-slate-500">
                            {' '}
                            (Imported: {formatSioMultiplierScore(analysis.sio_multiplier_score)})
                          </span>
                        )}
                    </div>
                  )}
                </div>

                <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-6">
                  <div>
                    <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Crit</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatShortMultiplier(baseMultiplier.factors.crit.factor)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {formatNum(baseMultiplier.factors.crit.crit_rate_pct)}% rate · {formatNum(baseMultiplier.factors.crit.crit_damage_pct)}% dmg
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Skill Damage</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatShortMultiplier(baseMultiplier.factors.skill_damage.factor)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      +{formatNum(baseMultiplier.factors.skill_damage.pool_pct)}%
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Shield Damage</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatShortMultiplier(baseMultiplier.factors.shield_damage.factor)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      +{formatNum(baseMultiplier.factors.shield_damage.pool_pct)}%
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Lac + Divine Fire</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatShortMultiplier(baseMultiplier.factors.laceration_and_divine_fire.factor)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {formatNum(baseMultiplier.factors.laceration_and_divine_fire.laceration_pct)}% +{' '}
                      {formatNum(baseMultiplier.factors.laceration_and_divine_fire.divine_fire_pct)}%×
                      {formatNum(baseMultiplier.factors.laceration_and_divine_fire.divine_fire_uptime_pct)}%
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Damage to Bosses</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatShortMultiplier(baseMultiplier.factors.damage_to_bosses.factor)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      +{formatNum(baseMultiplier.factors.damage_to_bosses.pool_pct)}%
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Elemental</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatShortMultiplier(baseMultiplier.factors.elemental.factor)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {formatNum(baseMultiplier.factors.elemental.chilled_pct)}%+
                      {formatNum(baseMultiplier.factors.elemental.poisoned_pct)}%+
                      {formatNum(baseMultiplier.factors.elemental.weakened_pct)}% ={' '}
                      {formatNum(baseMultiplier.factors.elemental.combined_pool_pct)}%
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Damage Pools Subtraction Table */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto shadow-sm">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between gap-4">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Result Damage Pools (After Mount Subtraction)
                </h3>
                <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">10 pools extracted</span>
              </div>

              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-sm font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Damage Pool</th>
                    <th className="py-2.5 px-4 text-right">Adjusted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
                  {analysis.damage_pools.map((row) => {
                    const adjusted = row.adjusted_with_universal_module;
                    return (
                      <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-200">{row.label}</div>
                          {(row.uptime_pct != null || row.flux != null) && (
                            <div className="text-xs text-slate-500 tabular-nums">
                              {row.uptime_pct != null ? `Uptime ${row.uptime_pct}%` : ''}
                              {row.uptime_pct != null && row.flux != null ? ' · ' : ''}
                              {row.flux != null ? `±${row.flux}% flux` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-sky-400">
                          {formatPct(adjusted)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mount Section — Sync & Star Summary */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between gap-4">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Mount Section — Sync Rates
                </h3>
                <span className="text-sm text-slate-500 dark:text-slate-400">Profile mount status</span>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {analysis.mounts.map((m) => (
                  <div key={m.name} className="p-3.5 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/20 transition-colors">
                    <MountIcon slug={m.slug} name={m.name} rarity={m.rarity} size={40} />
                    <div className="min-w-0 flex-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-200">{m.name}</span>
                      <span className="text-sm font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {m.active ? (
                          <span className="text-sky-600 dark:text-sky-400 font-medium">Active</span>
                        ) : m.enabled ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">Enabled</span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">Disabled</span>
                        )}{' '}
                        · {m.stars}★ · Stats ({m.sync_rate_pct}%)
                      </span>
                    </div>
                  </div>
                ))}

                <div className="p-3.5 bg-slate-50/50 dark:bg-slate-900/40 flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-200">Universal Module</span>
                  <span className="text-sm font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Level {analysis.universal_module.level} · Stats (
                    {analysis.universal_module.sync_rate_pct}%)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
