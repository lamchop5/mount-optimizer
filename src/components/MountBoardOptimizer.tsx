import { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Cpu, Download } from 'lucide-react';
import {
  COMPONENT_RARITIES,
  type ComponentInventoryMap,
  type ComponentRarityKey,
} from '../data/mountComponents';
import type { ProfileAnalysis } from '../types';
import {
  optimizeMountBoards,
  optimizeMountBoardsWithRefining,
} from '../utils/mountOptimizer';
import { MountIcon } from './MountIcon';
import { SioShareLinkBar } from './SioShareLinkBar';

const RARITY_TEXT_CLASS: Record<ComponentRarityKey, string> = {
  red: 'text-rose-600 dark:text-rose-400',
  yellowPlus: 'text-amber-500 dark:text-amber-300',
  yellow: 'text-amber-600 dark:text-amber-400',
  purplePlus: 'text-violet-500 dark:text-violet-300',
  purple: 'text-violet-600 dark:text-violet-400',
};

interface MountBoardOptimizerProps {
  analysis: ProfileAnalysis | null;
  inventory: ComponentInventoryMap;
}

function formatPct(val: number): string {
  return `${Number.isInteger(val) ? val : val.toFixed(2).replace(/\.?0+$/, '')}%`;
}

function formatScore(val: number): string {
  return `${val.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}×`;
}

export function MountBoardOptimizer({ analysis, inventory }: MountBoardOptimizerProps) {
  const [includeDisabledMounts, setIncludeDisabledMounts] = useState(false);
  const [refinableRarities, setRefinableRarities] = useState<Record<ComponentRarityKey, boolean>>({
    red: true,
    yellowPlus: true,
    yellow: true,
    purplePlus: true,
    purple: true,
  });
  const [refiningOpen, setRefiningOpen] = useState(false);
  const [maxRefinementsInput, setMaxRefinementsInput] = useState('');

  const parsedMaxRefinements = useMemo<number | null>(() => {
    const trimmed = maxRefinementsInput.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.floor(num);
  }, [maxRefinementsInput]);

  const result = useMemo(() => {
    if (!analysis) return null;
    return optimizeMountBoards(analysis, inventory, {
      includeDisabledMounts,
    });
  }, [analysis, inventory, includeDisabledMounts]);

  const refinedResult = useMemo(() => {
    if (!analysis || !refiningOpen) return null;
    return optimizeMountBoardsWithRefining(analysis, inventory, {
      includeDisabledMounts,
      refinableRarities,
      maxRefinements: parsedMaxRefinements,
    });
  }, [analysis, inventory, includeDisabledMounts, refinableRarities, parsedMaxRefinements, refiningOpen]);

  function handleExportCsv() {
    if (!result) return;
    const lines: string[] = [
      'Section,Mount / Pool,Details,Raw (%),Effective (%),Slots / Projected Total (%)',
    ];

    for (const b of result.boards) {
      if (b.poolGroups.length === 0) {
        lines.push(
          [
            'Mount Board',
            `"${b.name}"`,
            `"${b.includedInOptimization ? 'Empty' : 'Disabled (0% sync)'}"`,
            0,
            0,
            `"${b.usedSlots}/${b.capacity}"`,
          ].join(',')
        );
      } else {
        for (const pg of b.poolGroups) {
          const breakdown = pg.byRarity.map((r) => `${r.count}x ${r.rarityLabel}`).join(' + ');
          lines.push(
            [
              'Mount Board',
              `"${b.name}"`,
              `"${pg.poolLabel}: ${breakdown}"`,
              pg.rawPct,
              pg.effectivePct,
              `"${b.usedSlots}/${b.capacity}"`,
            ].join(',')
          );
        }
      }
    }

    for (const p of result.projectedPools) {
      lines.push(
        [
          'Projected Pool',
          `"${p.label}"`,
          `"Baseline ${p.baselineAdjusted}%"`,
          p.optimizedMountRaw,
          p.optimizedMountEffective,
          p.projectedTotal,
        ].join(',')
      );
    }

    lines.push(
      [
        'Score Summary',
        'Optimized Base Multiplier Score',
        `"Baseline ${result.baselineScore.score}x | Imported ${result.importedResultScore.score}x"`,
        '',
        '',
        result.optimizedScore.score,
      ].join(',')
    );

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'optimized_mount_boards.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const vsBaselinePct =
    result && result.baselineScore.score > 0
      ? ((result.optimizedScore.score - result.baselineScore.score) /
          result.baselineScore.score) *
        100
      : 0;

  const vsImportedPct =
    result && result.importedResultScore.score > 0
      ? ((result.optimizedScore.score - result.importedResultScore.score) /
          result.importedResultScore.score) *
        100
      : 0;

  const remainingTotal = result
    ? result.remainingInventory.reduce((acc, r) => acc + r.totalRemaining, 0)
    : 0;

  const refinedVsUnrefinedPct =
    refinedResult && refinedResult.unrefinedScore.score > 0
      ? ((refinedResult.optimizedScore.score - refinedResult.unrefinedScore.score) /
          refinedResult.unrefinedScore.score) *
        100
      : 0;

  const refinedVsBaselinePct =
    refinedResult && refinedResult.baselineScore.score > 0
      ? ((refinedResult.optimizedScore.score - refinedResult.baselineScore.score) /
          refinedResult.baselineScore.score) *
        100
      : 0;

  const refinedRemainingTotal = refinedResult
    ? refinedResult.remainingInventory.reduce((acc, r) => acc + r.totalRemaining, 0)
    : 0;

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

        {result && (
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeDisabledMounts}
                onChange={(e) => setIncludeDisabledMounts(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-500 focus:ring-sky-500/30"
              />
              <span>Include disabled mounts (star sync rate)</span>
            </label>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={result.totalSlotsUsed === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <Download className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Export Optimized CSV
            </button>
          </div>
        )}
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
          <div className="bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden shadow-sm">
            <div className="bg-white dark:bg-slate-900 p-4">
              <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Baseline (No Mounts)</div>
              <div className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-200 break-words">
                {formatScore(result.baselineScore.score)}
              </div>
              <div className="mt-1 text-sm text-slate-500">
                Adjusted pools before components
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4">
              <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Imported Profile Score</div>
              <div className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-200 break-words">
                {formatScore(result.importedResultScore.score)}
              </div>
              <div className="mt-1 text-sm text-slate-500">
                Using boards in imported URL
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4">
              <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Optimized Score</div>
              <div className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400 break-words">
                {formatScore(result.optimizedScore.score)}
              </div>
              <div className="mt-1 text-sm font-mono tabular-nums text-slate-600 dark:text-slate-400">
                <span className="text-sky-600 dark:text-sky-400 font-medium">
                  +{vsBaselinePct.toFixed(1)}% vs base
                </span>
                {' · '}
                <span className={vsImportedPct >= 0 ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400 font-medium'}>
                  {vsImportedPct >= 0 ? '+' : ''}
                  {vsImportedPct.toFixed(1)}% vs imported
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4">
              <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Board Slots Populated</div>
              <div className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {result.totalSlotsUsed}{' '}
                <span className="text-lg font-normal text-slate-400 dark:text-slate-500">
                  / {result.totalEnabledCapacity}
                </span>
              </div>
              <div className="mt-1 text-sm text-slate-500 tabular-nums">
                {result.totalSlotsCapacity} total slots across {result.boards.length} boards
              </div>
            </div>
          </div>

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
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Optimal Component Placement by Board
                </h3>
                <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                  {result.totalInventoryComponents} owned components
                </span>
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
                                ) : includeDisabledMounts ? (
                                  <span className="text-amber-600 dark:text-amber-400 font-medium">Included</span>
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
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="font-medium text-slate-800 dark:text-slate-200">{pg.poolLabel}</span>
                                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                                  (
                                  {pg.byRarity.map((r, idx) => (
                                    <span key={r.rarityKey}>
                                      {idx > 0 && ', '}
                                      <span className={`font-semibold ${RARITY_TEXT_CLASS[r.rarityKey]}`}>
                                        {r.count}× {r.rarityLabel}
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
                            purplePlus: true,
                            purple: true,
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
                    {COMPONENT_RARITIES.map((rar) => {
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
              <div className="bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden shadow-sm">
                <div className="bg-white dark:bg-slate-900 p-4">
                  <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    Current Inventory Optimal
                  </div>
                  <div className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-200 break-words">
                    {formatScore(refinedResult.unrefinedScore.score)}
                  </div>
                  <div className="mt-1 text-sm text-slate-500">Before refining pools</div>
                </div>

                <div className="bg-white dark:bg-slate-900 p-4">
                  <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    Refined Optimal Score
                  </div>
                  <div className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400 break-words">
                    {formatScore(refinedResult.optimizedScore.score)}
                  </div>
                  <div className="mt-1 text-sm font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      {refinedVsUnrefinedPct >= 0 ? '+' : ''}
                      {refinedVsUnrefinedPct.toFixed(1)}% vs current
                    </span>
                    {' · '}
                    <span className="text-sky-600 dark:text-sky-400 font-medium">
                      +{refinedVsBaselinePct.toFixed(1)}% vs base
                    </span>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 p-4">
                  <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    Components to Refine
                  </div>
                  <div className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {refinedResult.totalRefinements}
                    {refinedResult.maxRefinements !== null && (
                      <span className="text-lg font-normal text-slate-400 dark:text-slate-500">
                        {' '}
                        / {refinedResult.maxRefinements}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm text-slate-500 tabular-nums">
                    {refinedResult.totalRefinements === 0
                      ? refinedResult.maxRefinements === 0
                        ? 'Refining limit set to 0'
                        : Object.values(refinedResult.refinableRarities).every((v) => !v)
                          ? 'All rarities disabled for refining'
                          : 'Already at optimal pool mix'
                      : `across ${refinedResult.refinements.length} pool ${
                          refinedResult.refinements.length === 1 ? 'change' : 'changes'
                        }`}
                  </div>
                </div>
              </div>

              {analysis && (
                <SioShareLinkBar
                  analysis={analysis}
                  boards={refinedResult.boards}
                  title="sio-tools Share Link (Refined Mounts)"
                />
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left: Refined Optimal Placement by Board */}
                <div className="lg:col-span-7 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                    <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Refined Optimal Component Placement by Board
                    </h4>
                    <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                      {refinedResult.totalSlotsUsed}/{refinedResult.totalEnabledCapacity} slots used
                    </span>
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
                                    ) : includeDisabledMounts ? (
                                      <span className="text-amber-600 dark:text-amber-400 font-medium">Included</span>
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
                                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                    <span className="font-medium text-slate-800 dark:text-slate-200">{pg.poolLabel}</span>
                                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                                      (
                                      {pg.byRarity.map((r, idx) => (
                                        <span key={r.rarityKey}>
                                          {idx > 0 && ', '}
                                          <span className={`font-semibold ${RARITY_TEXT_CLASS[r.rarityKey]}`}>
                                            {r.count}× {r.rarityLabel}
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

                {/* Right: Recommended Refinements + Refined Projected Pools + Unplaced */}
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
              </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
