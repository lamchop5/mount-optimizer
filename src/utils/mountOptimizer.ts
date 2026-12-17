import {
  COMPONENT_RARITIES,
  MOUNT_BOARD_SLOTS,
  MOUNT_DAMAGE_POOLS,
  MOUNT_LIMIT_BOOST_RATES,
  MOUNT_SYNC_RATES,
  UNIVERSAL_MODULE_SLOTS,
  type ComponentInventoryMap,
  type ComponentRarityKey,
} from '../data/mountComponents';
import type { BaseMultiplierSnapshot, ProfileAnalysis, ProfileDamagePoolRow } from '../types';

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function computeBaseMultiplierFromValues(
  values: Record<string, number>,
  divineFireUptimePct = 100
): BaseMultiplierSnapshot {
  const val = (key: string) => values[key] ?? 0;

  const critRatePct = val('critRate');
  const critDamagePct = val('critDamage');
  const critRateClamped = Math.min(1, Math.max(0, critRatePct / 100));
  const critDmgMult = Math.max(2, critDamagePct / 100);
  const critFactor = critRateClamped * critDmgMult + (1 - critRateClamped);

  const skillPct = Math.max(0, val('skillDamage'));
  const skillFactor = 1 + skillPct / 100;

  const shieldPct = Math.max(0, val('shieldDamage'));
  const shieldFactor = 1 + shieldPct / 100;

  const dfRawPct = Math.max(0, val('divineFire'));
  const dfEffectivePct = dfRawPct * (divineFireUptimePct / 100);
  const lacerationPct = Math.max(0, val('laceration'));
  const lacDivinePct = lacerationPct + dfEffectivePct;
  const lacDivineFactor = 1 + lacDivinePct / 100;

  const bossPct = Math.max(0, val('damageBoss'));
  const bossFactor = 1 + bossPct / 100;

  const chilledPct = Math.max(0, val('chilled'));
  const poisonedPct = Math.max(0, val('poisoned'));
  const weakenedPct = Math.max(0, val('weakened'));
  const elementalPct = chilledPct + poisonedPct + weakenedPct;
  const elementalFactor = 1 + elementalPct / 100;

  const score =
    critFactor *
    skillFactor *
    shieldFactor *
    lacDivineFactor *
    bossFactor *
    elementalFactor;

  return {
    score: round4(score),
    factors: {
      crit: {
        factor: round4(critFactor),
        crit_rate_pct: round4(critRatePct),
        crit_damage_pct: round4(critDamagePct),
      },
      skill_damage: {
        factor: round4(skillFactor),
        pool_pct: round4(skillPct),
      },
      shield_damage: {
        factor: round4(shieldFactor),
        pool_pct: round4(shieldPct),
      },
      laceration_and_divine_fire: {
        factor: round4(lacDivineFactor),
        laceration_pct: round4(lacerationPct),
        divine_fire_pct: round4(dfRawPct),
        divine_fire_uptime_pct: round4(divineFireUptimePct),
        divine_fire_effective_pct: round4(dfEffectivePct),
        combined_pool_pct: round4(lacDivinePct),
      },
      damage_to_bosses: {
        factor: round4(bossFactor),
        pool_pct: round4(bossPct),
      },
      elemental: {
        factor: round4(elementalFactor),
        chilled_pct: round4(chilledPct),
        poisoned_pct: round4(poisonedPct),
        weakened_pct: round4(weakenedPct),
        combined_pool_pct: round4(elementalPct),
      },
    },
  };
}

export function computeBaseMultiplier(
  damagePools: ProfileDamagePoolRow[]
): BaseMultiplierSnapshot {
  const values: Record<string, number> = {};
  let dfUptimePct = 100;
  for (const row of damagePools) {
    values[row.key] = row.adjusted_with_universal_module;
    if (row.key === 'divineFire' && row.uptime_pct != null) {
      dfUptimePct = row.uptime_pct;
    }
  }
  return computeBaseMultiplierFromValues(values, dfUptimePct);
}

interface ItemType {
  id: number;
  poolKey: string;
  poolLabel: string;
  rarityKey: ComponentRarityKey;
  rarityLabel: string;
  unitPct: number;
  available: number;
}

export interface OptimizedPoolGroup {
  poolKey: string;
  poolLabel: string;
  totalCount: number;
  rawPct: number;
  effectivePct: number;
  byRarity: {
    rarityKey: ComponentRarityKey;
    rarityLabel: string;
    count: number;
    unitPct: number;
  }[];
}

export interface OptimizedMountBoard {
  name: string;
  slug: string;
  rarity: string;
  isUniversalModule: boolean;
  level?: number;
  enabled: boolean;
  includedInOptimization: boolean;
  active: boolean;
  stars: number;
  syncRate: number;
  syncRatePct: number;
  capacity: number;
  usedSlots: number;
  poolGroups: OptimizedPoolGroup[];
}

export interface ProjectedDamagePoolRow {
  key: string;
  label: string;
  baselineAdjusted: number;
  optimizedMountRaw: number;
  optimizedMountEffective: number;
  projectedTotal: number;
  importedResult: number;
  uptimePct?: number;
}

export interface RemainingInventoryRow {
  poolKey: string;
  poolLabel: string;
  counts: Record<ComponentRarityKey, number>;
  totalRemaining: number;
}

export interface MountBoardOptimizationResult {
  baselineScore: BaseMultiplierSnapshot;
  importedResultScore: BaseMultiplierSnapshot;
  optimizedScore: BaseMultiplierSnapshot;
  totalSlotsCapacity: number;
  totalEnabledCapacity: number;
  totalSlotsUsed: number;
  totalInventoryComponents: number;
  boards: OptimizedMountBoard[];
  projectedPools: ProjectedDamagePoolRow[];
  remainingInventory: RemainingInventoryRow[];
}

export function getEffectiveBoardSyncRate(
  mount: ProfileAnalysis['mounts'][number],
  includeDisabledMounts: boolean
): { included: boolean; syncRate: number; syncRatePct: number } {
  if (mount.enabled) {
    return {
      included: mount.sync_rate > 0,
      syncRate: mount.sync_rate,
      syncRatePct: mount.sync_rate_pct,
    };
  }
  if (!includeDisabledMounts) {
    return { included: false, syncRate: 0, syncRatePct: 0 };
  }
  const rates = MOUNT_SYNC_RATES[mount.rarity];
  const baseRate = rates ? (rates[Math.min(Math.max(0, mount.stars), rates.length - 1)] ?? 0) : 0;
  const boost = mount.active ? 0 : (MOUNT_LIMIT_BOOST_RATES[mount.limit_boost] ?? 0) / 100;
  const syncRate = mount.active ? 1 : baseRate + boost;
  return {
    included: syncRate > 0,
    syncRate: round4(syncRate),
    syncRatePct: Math.round(syncRate * 10000) / 100,
  };
}

function fastScore(
  critRatePct: number,
  critDamageVal: number,
  skillVal: number,
  shieldVal: number,
  lacVal: number,
  dfEffectiveVal: number,
  bossVal: number,
  chilledVal: number,
  poisonedVal: number,
  weakenedVal: number
): number {
  const kRate = Math.min(1, Math.max(0, critRatePct / 100));
  const critDmgMult = Math.max(2, critDamageVal / 100);
  const critF = kRate * critDmgMult + (1 - kRate);
  const skillF = 1 + Math.max(0, skillVal) / 100;
  const shieldF = 1 + Math.max(0, shieldVal) / 100;
  const lacF = 1 + (Math.max(0, lacVal) + dfEffectiveVal) / 100;
  const bossF = 1 + Math.max(0, bossVal) / 100;
  const elemF =
    1 +
    (Math.max(0, chilledVal) + Math.max(0, poisonedVal) + Math.max(0, weakenedVal)) / 100;
  return critF * skillF * shieldF * lacF * bossF * elemF;
}

export function optimizeMountBoards(
  analysis: ProfileAnalysis,
  inventory: ComponentInventoryMap,
  options: {
    includeDisabledMounts?: boolean;
  } = {}
): MountBoardOptimizationResult {
  const { includeDisabledMounts = false } = options;

  const baseVals: Record<string, number> = {};
  const resultVals: Record<string, number> = {};
  let dfUptimePct = 100;

  for (const row of analysis.damage_pools) {
    baseVals[row.key] = row.adjusted_with_universal_module;
    resultVals[row.key] = row.result_value;
    if (row.key === 'divineFire' && row.uptime_pct != null) {
      dfUptimePct = row.uptime_pct;
    }
  }

  const baselineScore = computeBaseMultiplierFromValues(baseVals, dfUptimePct);
  const importedResultScore = computeBaseMultiplierFromValues(resultVals, dfUptimePct);

  // Build item catalog for all non-zero inventory entries
  const items: ItemType[] = [];
  for (const pool of MOUNT_DAMAGE_POOLS) {
    const counts = inventory[pool.key];
    if (!counts) continue;
    COMPONENT_RARITIES.forEach((r, idx) => {
      const avail = Math.max(0, Math.floor(counts[r.key] ?? 0));
      if (avail > 0) {
        items.push({
          id: items.length,
          poolKey: pool.key,
          poolLabel: pool.label,
          rarityKey: r.key,
          rarityLabel: r.label,
          unitPct: pool.values[idx],
          available: avail,
        });
      }
    });
  }

  const totalInventoryComponents = items.reduce((sum, it) => sum + it.available, 0);

  // Prepare board descriptors (5 mounts + Universal Module)
  const umLevel = analysis.universal_module.level ?? 0;
  const umEnabled = umLevel > 0;
  const umSyncRate = umEnabled ? (analysis.universal_module.sync_rate > 0 ? analysis.universal_module.sync_rate : 1) : 0;
  const umSyncRatePct = umEnabled ? (analysis.universal_module.sync_rate_pct > 0 ? analysis.universal_module.sync_rate_pct : 100) : 0;

  const boardMeta = [
    ...analysis.mounts.map((m) => {
      const capacity = MOUNT_BOARD_SLOTS[m.name] ?? 24;
      const syncInfo = getEffectiveBoardSyncRate(m, includeDisabledMounts);
      return {
        name: m.name,
        slug: m.slug,
        rarity: m.rarity,
        isUniversalModule: false,
        level: undefined as number | undefined,
        enabled: m.enabled,
        active: m.active,
        stars: m.stars,
        capacity,
        ...syncInfo,
      };
    }),
    {
      name: 'Universal Module',
      slug: 'universal_module',
      rarity: 'Legend',
      isUniversalModule: true,
      level: umLevel,
      enabled: umEnabled,
      active: false,
      stars: umLevel,
      capacity: UNIVERSAL_MODULE_SLOTS,
      included: umEnabled && umSyncRate > 0,
      syncRate: umSyncRate,
      syncRatePct: umSyncRatePct,
    },
  ];

  // Active boards sorted descending by syncRate for faster convergence
  const activeIndices = boardMeta
    .map((b, idx) => ({ idx, syncRate: b.syncRate, included: b.included, capacity: b.capacity }))
    .filter((b) => b.included && b.syncRate > 0 && b.capacity > 0)
    .sort((a, b) => b.syncRate - a.syncRate)
    .map((b) => b.idx);

  const critRatePct = baseVals.critRate ?? 0;
  const allowCritDamage = critRatePct > 0;
  const dfEffectiveVal = Math.max(0, baseVals.divineFire ?? 0) * (dfUptimePct / 100);

  // Crit Damage is only checked when Crit Rate > 0
  const activeItemIndices = items
    .map((_, idx) => idx)
    .filter((ti) => allowCritDamage || items[ti].poolKey !== 'critDamage');

  // Threshold each pool must exceed before marginal additions increase the multiplier
  const getPoolThreshold = (poolKey: string): number => (poolKey === 'critDamage' ? 200 : 0);

  const createEmptyAdded = (): Record<string, number> => ({
    critDamage: 0,
    skillDamage: 0,
    shieldDamage: 0,
    laceration: 0,
    damageBoss: 0,
    chilled: 0,
    poisoned: 0,
    weakened: 0,
  });

  const evalTotals = (added: Record<string, number>) =>
    fastScore(
      critRatePct,
      (baseVals.critDamage ?? 0) + (added.critDamage ?? 0),
      (baseVals.skillDamage ?? 0) + (added.skillDamage ?? 0),
      (baseVals.shieldDamage ?? 0) + (added.shieldDamage ?? 0),
      (baseVals.laceration ?? 0) + (added.laceration ?? 0),
      dfEffectiveVal,
      (baseVals.damageBoss ?? 0) + (added.damageBoss ?? 0),
      (baseVals.chilled ?? 0) + (added.chilled ?? 0),
      (baseVals.poisoned ?? 0) + (added.poisoned ?? 0),
      (baseVals.weakened ?? 0) + (added.weakened ?? 0)
    );

  const computeAddedFromMatrix = (alloc: number[][]): Record<string, number> => {
    const added = createEmptyAdded();
    for (const bi of activeIndices) {
      const sync = boardMeta[bi].syncRate;
      const row = alloc[bi];
      for (const ti of activeItemIndices) {
        const cnt = row[ti];
        if (cnt > 0) {
          added[items[ti].poolKey] += cnt * items[ti].unitPct * sync;
        }
      }
    }
    return added;
  };

  const refineSolution = (alloc: number[][]) => {
    const usedItem = new Array<number>(items.length).fill(0);
    const usedSlots = new Array<number>(boardMeta.length).fill(0);

    for (const bi of activeIndices) {
      for (const ti of activeItemIndices) {
        const c = alloc[bi][ti];
        usedItem[ti] += c;
        usedSlots[bi] += c;
      }
    }

    const added = computeAddedFromMatrix(alloc);
    let currentScore = evalTotals(added);

    for (let iter = 0; iter < 400; iter++) {
      let improved = false;

      // 1. Insert any unused eligible item into any free slot (prefer highest sync board)
      for (const bi of activeIndices) {
        if (usedSlots[bi] >= boardMeta[bi].capacity) continue;
        const sync = boardMeta[bi].syncRate;
        let bestTi = -1;
        let bestScore = currentScore;

        for (const ti of activeItemIndices) {
          if (usedItem[ti] >= items[ti].available) continue;
          const pk = items[ti].poolKey;
          const delta = items[ti].unitPct * sync;
          added[pk] += delta;
          const cand = evalTotals(added);
          added[pk] -= delta;
          if (cand > bestScore + 1e-11) {
            bestScore = cand;
            bestTi = ti;
          }
        }

        if (bestTi !== -1) {
          alloc[bi][bestTi] += 1;
          usedItem[bestTi] += 1;
          usedSlots[bi] += 1;
          added[items[bestTi].poolKey] += items[bestTi].unitPct * sync;
          currentScore = bestScore;
          improved = true;
        }
      }

      // 2. Replace a placed item with an unused eligible inventory item on the same board
      for (const bi of activeIndices) {
        const sync = boardMeta[bi].syncRate;
        for (const tOut of activeItemIndices) {
          if (alloc[bi][tOut] === 0) continue;
          const outKey = items[tOut].poolKey;
          const outDelta = items[tOut].unitPct * sync;

          for (const tIn of activeItemIndices) {
            if (tIn === tOut || usedItem[tIn] >= items[tIn].available) continue;
            const inKey = items[tIn].poolKey;
            const inDelta = items[tIn].unitPct * sync;

            added[outKey] -= outDelta;
            added[inKey] += inDelta;
            const cand = evalTotals(added);
            if (cand > currentScore + 1e-11) {
              alloc[bi][tOut] -= 1;
              alloc[bi][tIn] += 1;
              usedItem[tOut] -= 1;
              usedItem[tIn] += 1;
              currentScore = cand;
              improved = true;
              break;
            }
            added[inKey] -= inDelta;
            added[outKey] += outDelta;
          }
        }
      }

      // 3. Move a placed item from a lower-sync board to an open slot on a higher-sync board
      for (let a = 0; a < activeIndices.length; a++) {
        const bHigh = activeIndices[a];
        if (usedSlots[bHigh] >= boardMeta[bHigh].capacity) continue;
        const syncHigh = boardMeta[bHigh].syncRate;

        for (let b = a + 1; b < activeIndices.length; b++) {
          const bLow = activeIndices[b];
          const syncLow = boardMeta[bLow].syncRate;
          if (syncHigh <= syncLow) continue;

          for (const ti of activeItemIndices) {
            if (alloc[bLow][ti] === 0 || usedSlots[bHigh] >= boardMeta[bHigh].capacity) continue;
            const pk = items[ti].poolKey;
            const gain = items[ti].unitPct * (syncHigh - syncLow);
            added[pk] += gain;
            const cand = evalTotals(added);
            if (cand > currentScore + 1e-11) {
              alloc[bLow][ti] -= 1;
              alloc[bHigh][ti] += 1;
              usedSlots[bLow] -= 1;
              usedSlots[bHigh] += 1;
              currentScore = cand;
              improved = true;
            } else {
              added[pk] -= gain;
            }
          }
        }
      }

      // 4. Swap items between two boards of differing sync rates
      for (let a = 0; a < activeIndices.length; a++) {
        const b1 = activeIndices[a];
        const s1 = boardMeta[b1].syncRate;
        for (let b = a + 1; b < activeIndices.length; b++) {
          const b2 = activeIndices[b];
          const s2 = boardMeta[b2].syncRate;
          if (Math.abs(s1 - s2) < 1e-9) continue;

          for (const t1 of activeItemIndices) {
            if (alloc[b1][t1] <= 0) continue;
            for (const t2 of activeItemIndices) {
              if (t1 === t2 || alloc[b2][t2] <= 0) continue;
              const k1 = items[t1].poolKey;
              const k2 = items[t2].poolKey;
              const d1 = items[t1].unitPct * (s2 - s1);
              const d2 = items[t2].unitPct * (s1 - s2);
              added[k1] += d1;
              added[k2] += d2;
              const cand = evalTotals(added);
              if (cand > currentScore + 1e-11) {
                alloc[b1][t1] -= 1;
                alloc[b1][t2] += 1;
                alloc[b2][t2] -= 1;
                alloc[b2][t1] += 1;
                currentScore = cand;
                improved = true;
                break;
              } else {
                added[k1] -= d1;
                added[k2] -= d2;
              }
            }
          }
        }
      }

      if (!improved) break;
    }

    return { alloc, score: currentScore };
  };

  const getRemainingSlotSyncs = (usedSlots: number[]): number[] => {
    const syncs: number[] = [];
    for (const bi of activeIndices) {
      const remSlots = boardMeta[bi].capacity - usedSlots[bi];
      for (let s = 0; s < remSlots; s++) {
        syncs.push(boardMeta[bi].syncRate);
      }
    }
    return syncs;
  };

  // Evaluate multi-rarity batch lookahead for a pool currently at or below its threshold
  const evaluatePoolFlipPeak = (
    poolKey: string,
    added: Record<string, number>,
    usedItem: number[],
    remSlotSyncs: number[],
    curLog: number
  ): { avgGain: number; firstTi: number } => {
    const threshold = getPoolThreshold(poolKey);
    const curPoolVal = (baseVals[poolKey] ?? 0) + added[poolKey];
    if (curPoolVal > threshold + 1e-9 || remSlotSyncs.length === 0) {
      return { avgGain: 0, firstTi: -1 };
    }

    const deficit = threshold - curPoolVal;
    const poolUnits: { ti: number; unitPct: number }[] = [];
    for (const ti of activeItemIndices) {
      if (items[ti].poolKey !== poolKey) continue;
      const rem = items[ti].available - usedItem[ti];
      for (let c = 0; c < rem; c++) {
        poolUnits.push({ ti, unitPct: items[ti].unitPct });
      }
    }
    if (poolUnits.length === 0) {
      return { avgGain: 0, firstTi: -1 };
    }
    poolUnits.sort((a, b) => b.unitPct - a.unitPct);

    const maxK = Math.min(poolUnits.length, remSlotSyncs.length);
    let cumDelta = 0;
    let bestAvg = 0;

    for (let k = 1; k <= maxK; k++) {
      cumDelta += poolUnits[k - 1].unitPct * remSlotSyncs[k - 1];
      if (cumDelta > deficit + 1e-9) {
        added[poolKey] += cumDelta;
        const candLog = Math.log(evalTotals(added));
        added[poolKey] -= cumDelta;
        const gain = candLog - curLog;
        if (gain > 1e-12) {
          const avg = gain / k;
          if (avg > bestAvg) {
            bestAvg = avg;
          }
        }
      }
    }

    return { avgGain: bestAvg, firstTi: poolUnits[0].ti };
  };

  const eligiblePools = MOUNT_DAMAGE_POOLS.map((p) => p.key).filter(
    (pk) => allowCritDamage || pk !== 'critDamage'
  );

  const fillRemainingGreedily = (
    alloc: number[][],
    usedItem: number[],
    usedSlots: number[],
    added: Record<string, number>,
    lookaheadForNegativePools: boolean,
    forbiddenPools?: Set<string>
  ): void => {
    const totalCap = activeIndices.reduce((acc, bi) => acc + boardMeta[bi].capacity, 0);
    const totalEligible = activeItemIndices.reduce((acc, ti) => acc + items[ti].available, 0);
    const alreadyPlaced = usedSlots.reduce((acc, c) => acc + c, 0);
    const remainingCap = Math.min(totalCap - alreadyPlaced, totalEligible - alreadyPlaced);

    for (let step = 0; step < remainingCap; step++) {
      const targetBoardIdx = activeIndices.find((bi) => usedSlots[bi] < boardMeta[bi].capacity);
      if (targetBoardIdx === undefined) break;

      const sync = boardMeta[targetBoardIdx].syncRate;
      const curLog = Math.log(evalTotals(added));
      let bestTi = -1;
      let bestMetric = 0;

      for (const ti of activeItemIndices) {
        const rem = items[ti].available - usedItem[ti];
        if (rem <= 0) continue;
        const pk = items[ti].poolKey;
        if (forbiddenPools && forbiddenPools.has(pk)) continue;

        const unitDelta = items[ti].unitPct * sync;
        added[pk] += unitDelta;
        const nextLog = Math.log(evalTotals(added));
        added[pk] -= unitDelta;

        const gain = nextLog - curLog;
        if (gain > 1e-12) {
          const metric = gain + unitDelta * 1e-9;
          if (metric > bestMetric) {
            bestMetric = metric;
            bestTi = ti;
          }
        }
      }

      if (lookaheadForNegativePools) {
        const remSlotSyncs = getRemainingSlotSyncs(usedSlots);
        for (const pk of eligiblePools) {
          if (forbiddenPools && forbiddenPools.has(pk)) continue;
          const { avgGain, firstTi } = evaluatePoolFlipPeak(
            pk,
            added,
            usedItem,
            remSlotSyncs,
            curLog
          );
          if (avgGain > 1e-12 && firstTi !== -1) {
            const metric = avgGain + items[firstTi].unitPct * sync * 1e-9;
            if (metric > bestMetric) {
              bestMetric = metric;
              bestTi = firstTi;
            }
          }
        }
      }

      if (bestTi === -1 || bestMetric <= 1e-12) break;
      alloc[targetBoardIdx][bestTi] += 1;
      usedItem[bestTi] += 1;
      usedSlots[targetBoardIdx] += 1;
      added[items[bestTi].poolKey] += items[bestTi].unitPct * sync;
    }
  };

  const buildGreedyStart = (lookaheadForNegativePools: boolean): number[][] => {
    const alloc = boardMeta.map(() => new Array<number>(items.length).fill(0));
    const usedItem = new Array<number>(items.length).fill(0);
    const usedSlots = new Array<number>(boardMeta.length).fill(0);
    const added = createEmptyAdded();
    fillRemainingGreedily(alloc, usedItem, usedSlots, added, lookaheadForNegativePools);
    return alloc;
  };

  const buildSeededStart = (
    flipPools: string[],
    forbiddenPools: Set<string>
  ): number[][] | null => {
    const alloc = boardMeta.map(() => new Array<number>(items.length).fill(0));
    const usedItem = new Array<number>(items.length).fill(0);
    const usedSlots = new Array<number>(boardMeta.length).fill(0);
    const added = createEmptyAdded();

    for (const pk of flipPools) {
      const threshold = getPoolThreshold(pk);
      while ((baseVals[pk] ?? 0) + added[pk] <= threshold + 1e-9) {
        const targetBoardIdx = activeIndices.find((bi) => usedSlots[bi] < boardMeta[bi].capacity);
        if (targetBoardIdx === undefined) return null;

        // activeItemIndices preserves COMPONENT_RARITIES order (highest unitPct first)
        const bestTi = activeItemIndices.find(
          (ti) => items[ti].poolKey === pk && usedItem[ti] < items[ti].available
        );
        if (bestTi === undefined) return null;

        alloc[targetBoardIdx][bestTi] += 1;
        usedItem[bestTi] += 1;
        usedSlots[targetBoardIdx] += 1;
        added[pk] += items[bestTi].unitPct * boardMeta[targetBoardIdx].syncRate;
      }
    }

    fillRemainingGreedily(alloc, usedItem, usedSlots, added, true, forbiddenPools);
    return alloc;
  };

  let bestAlloc = boardMeta.map(() => new Array<number>(items.length).fill(0));
  let bestScore = baselineScore.score;

  if (activeItemIndices.length > 0 && activeIndices.length > 0) {
    const candidateStarts: number[][][] = [
      buildGreedyStart(false),
      buildGreedyStart(true),
    ];

    // Identify all eligible pools currently at or below their effective threshold that can actually flip
    const baseUsedItem = new Array<number>(items.length).fill(0);
    const baseUsedSlots = new Array<number>(boardMeta.length).fill(0);
    const baseAdded = createEmptyAdded();
    const baseSlotSyncs = getRemainingSlotSyncs(baseUsedSlots);
    const baseLog = Math.log(evalTotals(baseAdded));

    const flippablePools = eligiblePools
      .map((pk) => ({
        poolKey: pk,
        ...evaluatePoolFlipPeak(pk, baseAdded, baseUsedItem, baseSlotSyncs, baseLog),
      }))
      .filter((entry) => entry.avgGain > 1e-12 && entry.firstTi !== -1)
      .sort((a, b) => b.avgGain - a.avgGain)
      .map((entry) => entry.poolKey);

    if (flippablePools.length > 0) {
      const subsets: string[][] = [];
      const n = flippablePools.length;

      if (n <= 5) {
        for (let mask = 1; mask < 1 << n; mask++) {
          const sub: string[] = [];
          for (let i = 0; i < n; i++) {
            if (mask & (1 << i)) sub.push(flippablePools[i]);
          }
          subsets.push(sub);
        }
      } else {
        for (let i = 0; i < n; i++) {
          subsets.push([flippablePools[i]]);
        }
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            subsets.push([flippablePools[i], flippablePools[j]]);
          }
        }
        for (let k = 3; k <= n; k++) {
          subsets.push(flippablePools.slice(0, k));
        }
      }

      for (const sub of subsets.slice(0, 48)) {
        const chosen = new Set(sub);
        const forbidden = new Set(flippablePools.filter((pk) => !chosen.has(pk)));
        const seeded = buildSeededStart(sub, forbidden);
        if (seeded) candidateStarts.push(seeded);
      }
    }

    const seenStarts = new Set<string>();
    for (const startAlloc of candidateStarts) {
      const key = startAlloc.map((row) => row.join(',')).join('|');
      if (seenStarts.has(key)) continue;
      seenStarts.add(key);

      const refined = refineSolution(startAlloc);
      if (refined.score > bestScore + 1e-11) {
        bestAlloc = refined.alloc;
        bestScore = refined.score;
      }
    }
  }

  // Build final structured output
  const totalAddedRaw: Record<string, number> = {};
  const totalAddedEffective: Record<string, number> = {};
  const usedPerItem = new Array<number>(items.length).fill(0);

  const boards: OptimizedMountBoard[] = boardMeta.map((b, bi) => {
    const row = bestAlloc[bi];
    const poolGroups: OptimizedPoolGroup[] = [];
    let usedSlots = 0;

    for (const pool of MOUNT_DAMAGE_POOLS) {
      const byRarity: OptimizedPoolGroup['byRarity'] = [];
      let totalCount = 0;
      let rawPct = 0;

      for (let ti = 0; ti < items.length; ti++) {
        if (items[ti].poolKey !== pool.key) continue;
        const cnt = row[ti];
        if (cnt <= 0) continue;
        usedSlots += cnt;
        usedPerItem[ti] += cnt;
        totalCount += cnt;
        rawPct += cnt * items[ti].unitPct;
        byRarity.push({
          rarityKey: items[ti].rarityKey,
          rarityLabel: items[ti].rarityLabel,
          count: cnt,
          unitPct: items[ti].unitPct,
        });
      }

      if (totalCount > 0) {
        const effPct = round4(rawPct * b.syncRate);
        totalAddedRaw[pool.key] = round4((totalAddedRaw[pool.key] ?? 0) + rawPct);
        totalAddedEffective[pool.key] = round4((totalAddedEffective[pool.key] ?? 0) + effPct);
        poolGroups.push({
          poolKey: pool.key,
          poolLabel: pool.label,
          totalCount,
          rawPct: round4(rawPct),
          effectivePct: effPct,
          byRarity,
        });
      }
    }

    return {
      name: b.name,
      slug: b.slug,
      rarity: b.rarity,
      isUniversalModule: b.isUniversalModule,
      level: b.level,
      enabled: b.enabled,
      includedInOptimization: b.included,
      active: b.active,
      stars: b.stars,
      syncRate: b.syncRate,
      syncRatePct: b.syncRatePct,
      capacity: b.capacity,
      usedSlots,
      poolGroups,
    };
  });

  const boardOrder = [
    'Electric Scooter',
    'Tech Hoverboard',
    'Doomsteed',
    'Netherflame Stalker',
    'Ruinous Warskitter',
    'Universal Module',
  ];
  boards.sort((a, b) => {
    const ia = boardOrder.indexOf(a.name);
    const ib = boardOrder.indexOf(b.name);
    const ra = ia === -1 ? boardOrder.length : ia;
    const rb = ib === -1 ? boardOrder.length : ib;
    return ra - rb;
  });

  const projectedValues: Record<string, number> = {};
  const projectedPools: ProjectedDamagePoolRow[] = analysis.damage_pools.map((row) => {
    const base = baseVals[row.key] ?? 0;
    const addRaw = totalAddedRaw[row.key] ?? 0;
    const addEff = totalAddedEffective[row.key] ?? 0;
    const proj = round4(base + addEff);
    projectedValues[row.key] = proj;
    return {
      key: row.key,
      label: row.label,
      baselineAdjusted: base,
      optimizedMountRaw: addRaw,
      optimizedMountEffective: addEff,
      projectedTotal: proj,
      importedResult: row.result_value,
      uptimePct: row.uptime_pct,
    };
  });

  const optimizedScore = computeBaseMultiplierFromValues(projectedValues, dfUptimePct);
  if (bestScore > 0 && optimizedScore.score === 0) {
    optimizedScore.score = round4(bestScore);
  }

  const remainingInventory: RemainingInventoryRow[] = MOUNT_DAMAGE_POOLS.map((pool) => {
    const counts: Record<ComponentRarityKey, number> = {
      red: 0,
      yellowPlus: 0,
      yellow: 0,
      purplePlus: 0,
      purple: 0,
    };
    let totalRemaining = 0;
    for (let ti = 0; ti < items.length; ti++) {
      if (items[ti].poolKey !== pool.key) continue;
      const rem = Math.max(0, items[ti].available - usedPerItem[ti]);
      counts[items[ti].rarityKey] = rem;
      totalRemaining += rem;
    }
    return {
      poolKey: pool.key,
      poolLabel: pool.label,
      counts,
      totalRemaining,
    };
  });

  const totalSlotsCapacity = boardMeta.reduce((acc, b) => acc + b.capacity, 0);
  const totalEnabledCapacity = boardMeta.reduce(
    (acc, b) => (b.included ? acc + b.capacity : acc),
    0
  );
  const totalSlotsUsed = boards.reduce((acc, b) => acc + b.usedSlots, 0);

  return {
    baselineScore,
    importedResultScore,
    optimizedScore,
    totalSlotsCapacity,
    totalEnabledCapacity,
    totalSlotsUsed,
    totalInventoryComponents,
    boards,
    projectedPools,
    remainingInventory,
  };
}
