import { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Cpu } from 'lucide-react';
import {
  COMPONENT_RARITIES,
  MOUNT_BOARD_SLOTS,
  RARITY_TEXT_CLASS,
  extractComponentsFromAnalysis,
  type ComponentInventoryMap,
  type ComponentRarityKey,
} from '../data/mountComponents';
import type { ProfileAnalysis } from '../types';
import {
  computeSioMultiplierScoreForBoards,
  formatSioMultiplierScore,
} from '../utils/clientProfileAnalyzer';
import {
  optimizeMountBoards,
  optimizeMountBoardsWithRefining,
} from '../utils/mountOptimizer';
import { MountIcon } from './MountIcon';
import { PoolIcon } from './PoolIcon';
import { SioShareLinkBar } from './SioShareLinkBar';

interface MountBoardOptimizerProps {
  analysis: ProfileAnalysis | null;
  inventory: ComponentInventoryMap;
}

function formatPct(val: number): string {
  return `${Number.isInteger(val) ? val : val.toFixed(2).replace(/\.?0+$/, '')}%`;
}

function renderRarityLabel(label: string) {
  if (!label.endsWith('+')) return label;
  return (
    <>
      {label.slice(0, -1)}
      <span className="text-lg font-extrabold leading-none inline-block align-baseline ml-px">+</span>
    </>
  );
}

const REFINABLE_RARITIES = COMPONENT_RARITIES.filter(
  (rar) => rar.key === 'red' || rar.key === 'yellowPlus' || rar.key === 'yellow'
);

export function MountBoardOptimizer({ analysis, inventory }: MountBoardOptimizerProps) {
  const [refinableRarities, setRefinableRarities] = useState<Record<ComponentRarityKey, boolean>>({
    red: true,
    yellowPlus: true,
    yellow: false,
    purplePlus: false,
    purple: false,
  });
  const [refiningOpen, setRefiningOpen] = useState(false);
  const [maxRefinementsInput, setMaxRefinementsInput] = useState('');
  const [groupByPool, setGroupByPool] = useState(true);

  const parsedMaxRefinements = useMemo<number | null>(() => {
    const trimmed = maxRefinementsInput.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.floor(num);
  }, [maxRefinementsInput]);

  const result = useMemo(() => {
    if (!analysis) return null;
    return optimizeMountBoards(analysis, inventory, { groupSameSyncByPool: groupByPool });
  }, [analysis, inventory, groupByPool]);

  const refinedResult = useMemo(() => {
    if (!analysis || !refiningOpen) return null;
    return optimizeMountBoardsWithRefining(analysis, inventory, {
      refinableRarities,
      maxRefinements: parsedMaxRefinements,
      groupSameSyncByPool: groupByPool,
    });
  }, [analysis, inventory, refinableRarities, parsedMaxRefinements, refiningOpen, groupByPool]);

  const optimizedSioMultiplier = useMemo(() => {
    if (!analysis || !result) return null;
    return computeSioMultiplierScoreForBoards(analysis, result.boards);
  }, [analysis, result]);

  const refinedSioMultiplier = useMemo(() => {
    if (!analysis || !refinedResult) return null;
    return computeSioMultiplierScoreForBoards(analysis, refinedResult.boards);
  }, [analysis, refinedResult]);

  const remainingTotal = result
    ? result.remainingInventory.reduce((acc, r) => acc + r.totalRemaining, 0)
    : 0;

  const refinedRemainingTotal = refinedResult
    ? refinedResult.remainingInventory.reduce((acc, r) => acc + r.totalRemaining, 0)
    : 0;

  const sioVsImportedPct =
    optimizedSioMultiplier != null &&
    analysis?.sio_multiplier_score != null &&
    analysis.sio_multiplier_score > 0
      ? ((optimizedSioMultiplier - analysis.sio_multiplier_score) /
          analysis.sio_multiplier_score) *
        100
      : null;

  const importedMountEstimate = useMemo(() => {
    if (!analysis) return null;
    return extractComponentsFromAnalysis(analysis);
  }, [analysis]);

  const overCapImportedBoards = useMemo(() => {
    if (!importedMountEstimate) return [];
    const list: { name: string; estimatedCount: number; capacity: number }[] = [];
    for (const [name, count] of Object.entries(importedMountEstimate.byMount)) {
      const cap = MOUNT_BOARD_SLOTS[name];
      if (cap != null && count > cap) {
        list.push({ name, estimatedCount: count, capacity: cap });
      }
    }
    return list;
  }, [importedMountEstimate]);

  const refinedSioVsCurrentPct =
    refinedSioMultiplier != null &&
    optimizedSioMultiplier != null &&
    optimizedSioMultiplier > 0
      ? ((refinedSioMultiplier - optimizedSioMultiplier) / optimizedSioMultiplier) * 100
      : null;

  return (
    <section id="board-optimizer" className="pt-12 border-t border-slate-200 dark:border-slate-800 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Mount Board Optimizer
          </h2>
          <p className="mt-1.5 text-base text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
            Maximizes your Base Multiplier Score by assigning your Mount Component Inventory across
            all enabled boards (Doomsteed 24, Netherflame Stalker 24, Warskitter 24, Universal Module
            24, Hoverboard 18, Scooter 14 slots) weighted by sync rate.
          </p>
        </div>
      </div>

      {!analysis && (
        <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="space-y-1.5 max-w-2xl">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Import a profile to optimize mount boards
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              The optimizer starts from your imported profile&apos;s adjusted damage pools and each
              mount&apos;s sync rate, then populates all enabled boards (including the 24-slot
              Universal Module when enabled) using your Mount Component Inventory above.
            </p>
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-6">
          {result.totalInventoryComponents === 0 && (
            <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
              <div className="text-sm text-slate-600 dark:text-slate-400">
                Your Mount Component Inventory currently has 0 components. Enter counts in the{' '}
                <a href="#component-inventory" className="font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 underline underline-offset-2">
                  Mount Component Inventory
                </a>{' '}
                table above to see optimal board placements.
              </div>
            </div>
          )}

          {/* Score Comparison Summary */}
          {optimizedSioMultiplier != null && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
              <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
                sio-tools Multiplier
              </div>
              <div className="flex flex-wrap items-end gap-x-3.5 gap-y-2">
                {analysis?.sio_multiplier_score != null && (
                  <>
                    <div className="flex flex-col">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Imported
                      </span>
                      <span className="mt-0.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatSioMultiplierScore(analysis.sio_multiplier_score)}
                      </span>
                    </div>
                    <span className="text-xl sm:text-2xl font-mono text-slate-400 dark:text-slate-500 pb-0.5">
                      -&gt;
                    </span>
                  </>
                )}
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Optimized
                  </span>
                  <span className="mt-0.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
                    {formatSioMultiplierScore(optimizedSioMultiplier)}
                  </span>
                </div>
                {sioVsImportedPct != null && (
                  <span
                    className={`text-lg sm:text-xl font-bold font-mono tabular-nums pb-0.5 ${
                      sioVsImportedPct >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {sioVsImportedPct >= 0 ? '+' : ''}
                    {sioVsImportedPct.toFixed(1)}%
                  </span>
                )}
              </div>
              {sioVsImportedPct != null && sioVsImportedPct < -0.05 && (
                <p className="text-xs text-amber-700 dark:text-amber-400/90 leading-relaxed">
                  Your current inventory produces a lower total than the mount stats already entered in the imported profile
                  {importedMountEstimate && importedMountEstimate.totalCount > result.totalInventoryComponents
                    ? ` (${result.totalInventoryComponents} owned components in inventory vs ~${importedMountEstimate.totalCount} entered in imported profile)`
                    : ''}
                  {overCapImportedBoards.length > 0
                    ? `; note that ${overCapImportedBoards
                        .map((b) => `${b.name} has ~${b.estimatedCount} components entered vs ${b.capacity} board slots`)
                        .join(', ')}`
                    : ''}
                  .
                </p>
              )}
            </div>
          )}

          {analysis && (
            <SioShareLinkBar
              analysis={analysis}
              boards={result.boards}
              title="sio-tools Share Link (Optimized Mounts)"
            />
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Optimal Placement per Mount Board */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Optimal Component Placement by Board
                </h3>
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={groupByPool}
                    onClick={() => setGroupByPool((prev) => !prev)}
                    className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer select-none whitespace-nowrap"
                    title="Combine components by damage pool across boards with the same sync rate"
                  >
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                        groupByPool ? 'bg-sky-600 dark:bg-sky-500' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transform transition-transform ${
                          groupByPool ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                    <span>Group by pool</span>
                  </button>
                  <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                    {result.totalInventoryComponents} owned components
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {result.boards.map((board) => (
                  <div key={board.name} className="p-4 hover:bg-slate-50 dark:hover:bg-slate-800/20 transition-colors">
                    <div className="flex items-start gap-3">
                      {board.isUniversalModule ? (
                        <div
                          style={{ width: 42, height: 42 }}
                          className="flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-sky-400 shrink-0"
                          aria-label={board.name}
                        >
                          <Cpu className="w-5 h-5" />
                        </div>
                      ) : (
                        <MountIcon slug={board.slug} name={board.name} rarity={board.rarity} size={42} />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-2">
                          <span className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            {board.name}
                          </span>
                          <span className="text-xs sm:text-sm font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {board.isUniversalModule ? (
                              <>
                                {board.enabled ? (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">Enabled</span>
                                ) : (
                                  <span className="text-slate-400 dark:text-slate-500">Disabled</span>
                                )}{' '}
                                · Level {board.level ?? 0} · Sync {board.syncRatePct}% ·{' '}
                              </>
                            ) : (
                              <>
                                {board.active ? (
                                  <span className="text-sky-600 dark:text-sky-400 font-medium">Active</span>
                                ) : board.enabled ? (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">Enabled</span>
                                ) : (
                                  <span className="text-slate-400 dark:text-slate-500">Disabled</span>
                                )}{' '}
                                · {board.stars}★ · Sync {board.syncRatePct}% ·{' '}
                              </>
                            )}
                            <strong className="text-slate-800 dark:text-slate-200">
                              {board.usedSlots}/{board.capacity} slots
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 sm:pl-[54px]">
                      {!board.includedInOptimization ? (
                        <p className="text-sm text-slate-400 dark:text-slate-500">
                          {board.isUniversalModule
                            ? 'Universal Module disabled (Level 0)'
                            : 'Disabled in imported profile (0% sync)'}
                        </p>
                      ) : board.poolGroups.length === 0 ? (
                        <p className="text-sm text-slate-400 dark:text-slate-500">No components placed</p>
                      ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
                          {board.poolGroups.map((pg) => (
                            <li
                              key={pg.poolKey}
                              className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 text-sm"
                            >
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <PoolIcon poolKey={pg.poolKey} label={pg.poolLabel} />
                                <span className="font-medium text-slate-800 dark:text-slate-200">{pg.poolLabel}</span>
                                <span className="text-sm font-mono text-slate-500 dark:text-slate-400">
                                  (
                                  {pg.byRarity.map((r, idx) => (
                                    <span key={r.rarityKey}>
                                      {idx > 0 && ', '}
                                      <span className={`font-semibold ${RARITY_TEXT_CLASS[r.rarityKey]}`}>
                                        {r.count}× {renderRarityLabel(r.rarityLabel)}
                                      </span>
                                    </span>
                                  ))}
                                  )
                                </span>
                              </div>
                              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                +{formatPct(pg.rawPct)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Projected Pools + Unplaced Inventory */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Projected Result Damage Pools
                  </h3>
                  <span className="text-sm text-slate-500 dark:text-slate-400">Baseline + Optimized</span>
                </div>

                {/* Mobile List View (No Horizontal Scroll) */}
                <ul className="md:hidden divide-y divide-slate-200 dark:divide-slate-800/80">
                  {result.projectedPools.map((p) => (
                    <li key={p.key} className="px-4 py-3 space-y-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-200">
                          {p.label}
                        </span>
                        <span className="text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatPct(p.projectedTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span>Base: {formatPct(p.baselineAdjusted)}</span>
                        <span className={p.optimizedMountEffective > 0 ? 'text-sky-600 dark:text-sky-400 font-medium' : ''}>
                          {p.optimizedMountEffective > 0
                            ? `+${formatPct(p.optimizedMountEffective)} eff`
                            : 'No gain'}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-sm font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4">Damage Pool</th>
                        <th className="py-2.5 px-2.5 text-right">Base</th>
                        <th className="py-2.5 px-2.5 text-right">+Opt. Eff.</th>
                        <th className="py-2.5 px-4 text-right">Projected</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
                      {result.projectedPools.map((p) => (
                        <tr key={p.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-200">{p.label}</td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatPct(p.baselineAdjusted)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-sky-600 dark:text-sky-400 font-medium">
                            {p.optimizedMountEffective > 0
                              ? `+${formatPct(p.optimizedMountEffective)}`
                              : '—'}
                          </td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {formatPct(p.projectedTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Unplaced Inventory
                  </h3>
                  <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                    {remainingTotal} left over
                  </span>
                </div>

                {remainingTotal === 0 ? (
                  <div className="p-4 text-sm text-slate-500 dark:text-slate-400">
                    {result.totalInventoryComponents === 0
                      ? 'No components in inventory.'
                      : 'All available components fit onto the enabled boards.'}
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
                    {result.remainingInventory
                      .filter((r) => r.totalRemaining > 0)
                      .map((r) => {
                        const parts = COMPONENT_RARITIES.filter((rar) => r.counts[rar.key] > 0)
                          .map((rar) => `${r.counts[rar.key]}× ${rar.label}`)
                          .join(', ');
                        return (
                          <li
                            key={r.poolKey}
                            className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/20 transition-colors"
                          >
                            <span className="font-medium text-slate-800 dark:text-slate-200">{r.poolLabel}</span>
                            <span className="font-mono tabular-nums text-xs sm:text-sm text-slate-600 dark:text-slate-400 sm:text-right">{parts}</span>
                          </li>
                        );
                      })}
                  </ul>
                )}
              </div>
            </div>
          </div>
          {/* Refining Sub-section */}
          <div id="board-optimizer-refining" className="pt-8 border-t border-slate-200 dark:border-slate-800 space-y-6">
            <div>
              <button
                type="button"
                onClick={() => setRefiningOpen((prev) => !prev)}
                aria-expanded={refiningOpen}
                className="group inline-flex items-center gap-2 text-left cursor-pointer select-none"
              >
                <ChevronRight
                  className={`w-5 h-5 text-slate-500 dark:text-slate-400 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-transform duration-150 shrink-0 ${
                    refiningOpen ? 'rotate-90' : ''
                  }`}
                />
                <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                  Refining
                </h3>
              </button>
              <p className="mt-1.5 text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
                Optimal board allocation if you refine components in your existing inventory to the
                best damage pools while keeping each component&apos;s rarity.
              </p>
            </div>

            {refiningOpen && refinedResult && (
              <>
                {/* Refining Controls */}
              <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Rarities to Refine
                    </span>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setRefinableRarities({
                            red: true,
                            yellowPlus: true,
                            yellow: true,
                            purplePlus: false,
                            purple: false,
                          })
                        }
                        className="text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        All
                      </button>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          setRefinableRarities({
                            red: false,
                            yellowPlus: false,
                            yellow: false,
                            purplePlus: false,
                            purple: false,
                          })
                        }
                        className="text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                      >
                        None
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {REFINABLE_RARITIES.map((rar) => {
                      const enabled = refinableRarities[rar.key];
                      return (
                        <label
                          key={rar.key}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium cursor-pointer select-none transition-colors ${
                            enabled
                              ? 'bg-slate-50 dark:bg-slate-800/90 border-slate-300 dark:border-slate-700 shadow-xs'
                              : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-800/80 opacity-60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(e) =>
                              setRefinableRarities((prev) => ({
                                ...prev,
                                [rar.key]: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-500 focus:ring-sky-500/30"
                          />
                          <span className={`font-semibold ${RARITY_TEXT_CLASS[rar.key]}`}>
                            {rar.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2 lg:pl-6 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 shrink-0">
                  <label
                    htmlFor="max-refinements-input"
                    className="text-sm font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
                  >
                    Max components to refine
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="max-refinements-input"
                      type="number"
                      min={0}
                      max={999}
                      step={1}
                      value={maxRefinementsInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d+$/.test(val)) {
                          setMaxRefinementsInput(val);
                        }
                      }}
                      placeholder="No limit"
                      className="w-28 px-3 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                    />
                    {maxRefinementsInput !== '' && (
                      <button
                        type="button"
                        onClick={() => setMaxRefinementsInput('')}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        No limit
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Refining Score Summary */}
              {refinedSioMultiplier != null && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
                  <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    sio-tools Multiplier
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-end gap-x-3.5 gap-y-2">
                    {optimizedSioMultiplier != null && (
                      <>
                        <div className="flex flex-col">
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            Optimized
                          </span>
                          <span className="mt-0.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatSioMultiplierScore(optimizedSioMultiplier)}
                          </span>
                        </div>
                        <span className="text-xl sm:text-2xl font-mono text-slate-400 dark:text-slate-500 pb-0.5">
                          -&gt;
                        </span>
                      </>
                    )}
                    <div className="flex flex-col">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Refined
                      </span>
                      <span className="mt-0.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
                        {formatSioMultiplierScore(refinedSioMultiplier)}
                      </span>
                    </div>
                    {refinedSioVsCurrentPct != null && (
                      <span
                        className={`text-lg sm:text-xl font-bold font-mono tabular-nums pb-0.5 ${
                          refinedSioVsCurrentPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {refinedSioVsCurrentPct >= 0 ? '+' : ''}
                        {refinedSioVsCurrentPct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                </div>
              )}

              {analysis && (
                <SioShareLinkBar
                  analysis={analysis}
                  boards={refinedResult.boards}
                  title="sio-tools Share Link (Refined Mounts)"
                />
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left: Recommended Refinements + Refined Projected Pools + Unplaced */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                      <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Recommended Refinements
                      </h4>
                      <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                        {refinedResult.totalRefinements} total
                      </span>
                    </div>

                    {refinedResult.totalInventoryComponents === 0 ? (
                      <div className="p-4 text-sm text-slate-500 dark:text-slate-400">
                        No components in inventory to refine.
                      </div>
                    ) : refinedResult.refinements.length === 0 ? (
                      <div className="p-4 text-sm text-emerald-700 dark:text-emerald-400">
                        No refinements needed — your existing component pools already achieve the optimal score.
                      </div>
                    ) : (
                      <ul className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
                        {refinedResult.refinements.map((step, idx) => (
                          <li
                            key={`${step.rarityKey}-${step.fromPoolKey}-${step.toPoolKey}-${idx}`}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/20 transition-colors"
                          >
                            <span className={`font-mono font-semibold whitespace-nowrap ${RARITY_TEXT_CLASS[step.rarityKey]}`}>
                              {step.count}× {step.rarityLabel}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm sm:justify-end">
                              <span className="text-slate-600 dark:text-slate-400">
                                {step.fromPoolLabel}{' '}
                                <span className="font-mono text-slate-400 dark:text-slate-500">
                                  (+{formatPct(step.fromUnitPct)})
                                </span>
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {step.toPoolLabel}{' '}
                                <span className="font-mono text-sky-600 dark:text-sky-400">
                                  (+{formatPct(step.toUnitPct)})
                                </span>
                              </span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                      <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Refined Projected Result Damage Pools
                      </h4>
                      <span className="text-sm text-slate-500 dark:text-slate-400">Baseline + Refined</span>
                    </div>

                    <ul className="md:hidden divide-y divide-slate-200 dark:divide-slate-800/80">
                      {refinedResult.projectedPools.map((p) => (
                        <li key={p.key} className="px-4 py-3 space-y-1">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-200">
                              {p.label}
                            </span>
                            <span className="text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatPct(p.projectedTotal)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            <span>Base: {formatPct(p.baselineAdjusted)}</span>
                            <span className={p.optimizedMountEffective > 0 ? 'text-sky-600 dark:text-sky-400 font-medium' : ''}>
                              {p.optimizedMountEffective > 0
                                ? `+${formatPct(p.optimizedMountEffective)} eff`
                                : 'No gain'}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-sm font-medium text-slate-500 dark:text-slate-400">
                            <th className="py-2.5 px-4">Damage Pool</th>
                            <th className="py-2.5 px-2.5 text-right">Base</th>
                            <th className="py-2.5 px-2.5 text-right">+Ref. Eff.</th>
                            <th className="py-2.5 px-4 text-right">Projected</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
                          {refinedResult.projectedPools.map((p) => (
                            <tr key={p.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                              <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-200">{p.label}</td>
                              <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {formatPct(p.baselineAdjusted)}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono tabular-nums text-sky-600 dark:text-sky-400 font-medium">
                                {p.optimizedMountEffective > 0
                                  ? `+${formatPct(p.optimizedMountEffective)}`
                                  : '—'}
                              </td>
                              <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatPct(p.projectedTotal)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {refinedRemainingTotal > 0 && (
                    <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
                      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                        <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          Unplaced Inventory (Not Refined)
                        </h4>
                        <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                          {refinedRemainingTotal} left over
                        </span>
                      </div>
                      <ul className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
                        {refinedResult.remainingInventory
                          .filter((r) => r.totalRemaining > 0)
                          .map((r) => {
                            const parts = COMPONENT_RARITIES.filter((rar) => r.counts[rar.key] > 0)
                              .map((rar) => `${r.counts[rar.key]}× ${rar.label}`)
                              .join(', ');
                            return (
                              <li
                                key={r.poolKey}
                                className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/20 transition-colors"
                              >
                                <span className="font-medium text-slate-800 dark:text-slate-200">{r.poolLabel}</span>
                                <span className="font-mono tabular-nums text-xs sm:text-sm text-slate-600 dark:text-slate-400 sm:text-right">
                                  {parts}
                                </span>
                              </li>
                            );
                          })}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Right: Refined Optimal Placement by Board */}
                <div className="lg:col-span-7 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
                    <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Refined Optimal Component Placement by Board
                    </h4>
                    <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={groupByPool}
                        onClick={() => setGroupByPool((prev) => !prev)}
                        className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer select-none whitespace-nowrap"
                        title="Combine components by damage pool across boards with the same sync rate"
                      >
                        <span
                          className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                            groupByPool ? 'bg-sky-600 dark:bg-sky-500' : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transform transition-transform ${
                              groupByPool ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </span>
                        <span>Group by pool</span>
                      </button>
                      <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                        {refinedResult.totalSlotsUsed}/{refinedResult.totalEnabledCapacity} slots used
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                    {refinedResult.boards.map((board) => (
                      <div key={board.name} className="p-4 hover:bg-slate-50 dark:hover:bg-slate-800/20 transition-colors">
                        <div className="flex items-start gap-3">
                          {board.isUniversalModule ? (
                            <div
                              style={{ width: 42, height: 42 }}
                              className="flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-sky-400 shrink-0"
                              aria-label={board.name}
                            >
                              <Cpu className="w-5 h-5" />
                            </div>
                          ) : (
                            <MountIcon slug={board.slug} name={board.name} rarity={board.rarity} size={42} />
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-2">
                              <span className="text-base font-semibold text-slate-900 dark:text-slate-100">
                                {board.name}
                              </span>
                              <span className="text-xs sm:text-sm font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {board.isUniversalModule ? (
                                  <>
                                    {board.enabled ? (
                                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">Enabled</span>
                                    ) : (
                                      <span className="text-slate-400 dark:text-slate-500">Disabled</span>
                                    )}{' '}
                                    · Level {board.level ?? 0} · Sync {board.syncRatePct}% ·{' '}
                                  </>
                                ) : (
                                  <>
                                    {board.active ? (
                                      <span className="text-sky-600 dark:text-sky-400 font-medium">Active</span>
                                    ) : board.enabled ? (
                                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">Enabled</span>
                                    ) : (
                                      <span className="text-slate-400 dark:text-slate-500">Disabled</span>
                                    )}{' '}
                                    · {board.stars}★ · Sync {board.syncRatePct}% ·{' '}
                                  </>
                                )}
                                <strong className="text-slate-800 dark:text-slate-200">
                                  {board.usedSlots}/{board.capacity} slots
                                </strong>
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 sm:pl-[54px]">
                          {!board.includedInOptimization ? (
                            <p className="text-sm text-slate-400 dark:text-slate-500">
                              {board.isUniversalModule
                                ? 'Universal Module disabled (Level 0)'
                                : 'Disabled in imported profile (0% sync)'}
                            </p>
                          ) : board.poolGroups.length === 0 ? (
                            <p className="text-sm text-slate-400 dark:text-slate-500">No components placed</p>
                          ) : (
                            <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
                              {board.poolGroups.map((pg) => (
                                <li
                                  key={pg.poolKey}
                                  className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 text-sm"
                                >
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <PoolIcon poolKey={pg.poolKey} label={pg.poolLabel} />
                                    <span className="font-medium text-slate-800 dark:text-slate-200">{pg.poolLabel}</span>
                                    <span className="text-sm font-mono text-slate-500 dark:text-slate-400">
                                      (
                                      {pg.byRarity.map((r, idx) => (
                                        <span key={r.rarityKey}>
                                          {idx > 0 && ', '}
                                          <span className={`font-semibold ${RARITY_TEXT_CLASS[r.rarityKey]}`}>
                                            {r.count}× {renderRarityLabel(r.rarityLabel)}
                                          </span>
                                        </span>
                                      ))}
                                      )
                                    </span>
                                  </div>
                                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                    +{formatPct(pg.rawPct)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
