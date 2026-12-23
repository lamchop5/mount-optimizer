import {
  COMPONENT_RARITIES,
  MOUNT_BOARD_SLOTS,
  MOUNT_DAMAGE_POOLS,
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

export interface RefinementStep {
  rarityKey: ComponentRarityKey;
  rarityLabel: string;
  fromPoolKey: string;
  fromPoolLabel: string;
  toPoolKey: string;
  toPoolLabel: string;
  count: number;
  fromUnitPct: number;
  toUnitPct: number;
}

export interface MountBoardRefiningOptimizationResult extends MountBoardOptimizationResult {
  unrefinedScore: BaseMultiplierSnapshot;
  totalRefinements: number;
  maxRefinements: number | null;
  refinableRarities: Record<ComponentRarityKey, boolean>;
  refinements: RefinementStep[];
}

export function getEffectiveBoardSyncRate(
  mount: ProfileAnalysis['mounts'][number]
): { included: boolean; syncRate: number; syncRatePct: number } {
  if (mount.enabled && mount.sync_rate > 0) {
    return {
      included: true,
      syncRate: mount.sync_rate,
      syncRatePct: mount.sync_rate_pct,
    };
  }
  return { included: false, syncRate: 0, syncRatePct: 0 };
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
  weakenedVal: number,
  shieldUptime = 1,
  lacUptime = 1,
  chilledUptime = 1,
  poisonedUptime = 1,
  weakenedUptime = 1,
  exposedDamageVal = 0,
  bossFloor = -Infinity
): number {
  const kRate = Math.min(1, Math.max(0, critRatePct / 100));
  const critDmgMult = Math.max(2, critDamageVal / 100);
  const critF = kRate * critDmgMult + (1 - kRate);
  const skillF = 1 + Math.max(0, skillVal) / 100;
  const shieldF = 1 + Math.max(0, shieldVal * shieldUptime) / 100;
  const lacF = 1 + (Math.max(0, lacVal * lacUptime) + dfEffectiveVal) / 100;
  const bossF = 1 + Math.max(bossFloor, bossVal) / 100;
  const elemF =
    1 +
    (Math.max(0, chilledVal * chilledUptime) +
      Math.max(0, poisonedVal * poisonedUptime) +
      Math.max(0, weakenedVal * weakenedUptime) +
      exposedDamageVal) /
      100;
  return critF * skillF * shieldF * lacF * bossF * elemF;
}

function safeLogScore(score: number): number {
  if (score > 1e-12) return Math.log(score);
  return -30 + score;
}

const BOARD_DISPLAY_ORDER = [
  'Electric Scooter',
  'Tech Hoverboard',
  'Doomsteed',
  'Netherflame Stalker',
  'Ruinous Warskitter',
  'Universal Module',
];

interface ConsolidationMetrics {
  /** Sum of distinct damage pool types across all boards in the group (primary objective). */
  totalPairs: number;
  /** Maximum distinct damage pool types on any single board in the group (secondary objective). */
  maxPoolsPerBoard: number;
  /** Number of pools split across more than one board (tertiary objective). */
  splitPools: number;
}

function computeConsolidationMetrics(assign: number[][], numPools: number, numBoards: number): ConsolidationMetrics {
  let totalPairs = 0;
  let maxPoolsPerBoard = 0;
  let splitPools = 0;

  for (let b = 0; b < numBoards; b++) {
    let cnt = 0;
    for (let p = 0; p < numPools; p++) {
      if (assign[p][b] > 0) cnt++;
    }
    totalPairs += cnt;
    if (cnt > maxPoolsPerBoard) maxPoolsPerBoard = cnt;
  }

  for (let p = 0; p < numPools; p++) {
    let boardsUsed = 0;
    for (let b = 0; b < numBoards; b++) {
      if (assign[p][b] > 0) boardsUsed++;
    }
    if (boardsUsed > 1) splitPools++;
  }

  return { totalPairs, maxPoolsPerBoard, splitPools };
}

function isBetterConsolidation(a: ConsolidationMetrics, b: ConsolidationMetrics): boolean {
  if (a.totalPairs !== b.totalPairs) return a.totalPairs < b.totalPairs;
  if (a.maxPoolsPerBoard !== b.maxPoolsPerBoard) return a.maxPoolsPerBoard < b.maxPoolsPerBoard;
  if (a.splitPools !== b.splitPools) return a.splitPools < b.splitPools;
  return false;
}

function cloneMatrix(m: number[][]): number[][] {
  return m.map((row) => row.slice());
}

/**
 * Exact zero-split bin packing: attempts to place every non-empty pool wholly onto a single board
 * while respecting board remaining capacities and `maxPoolsPerBoard <= maxAllowed`.
 */
function tryExactZeroSplitPacking(
  poolRem: number[],
  boardRem: number[],
  maxAllowed: number,
  nodeBudget: { left: number }
): number[][] | null {
  const numPools = poolRem.length;
  const numBoards = boardRem.length;
  const activePoolOrder = Array.from({ length: numPools }, (_, p) => p)
    .filter((p) => poolRem[p] > 0)
    .sort((a, b) => poolRem[b] - poolRem[a]);

  if (activePoolOrder.length === 0) {
    return Array.from({ length: numPools }, () => new Array<number>(numBoards).fill(0));
  }

  const rem = boardRem.slice();
  const boardPoolCount = new Array<number>(numBoards).fill(0);
  const assign = Array.from({ length: numPools }, () => new Array<number>(numBoards).fill(0));

  const dfs = (idx: number): boolean => {
    if (idx === activePoolOrder.length) return true;
    if (nodeBudget.left <= 0) return false;
    nodeBudget.left--;

    const p = activePoolOrder[idx];
    const sz = poolRem[p];
    const seenState = new Set<string>();

    // Prefer boards with fewer pools first, then tighter fit
    const boardOrder = Array.from({ length: numBoards }, (_, b) => b).sort((a, b) => {
      if (boardPoolCount[a] !== boardPoolCount[b]) return boardPoolCount[a] - boardPoolCount[b];
      if (rem[a] !== rem[b]) return rem[a] - rem[b];
      return a - b;
    });

    for (const b of boardOrder) {
      if (rem[b] < sz) continue;
      if (boardPoolCount[b] >= maxAllowed) continue;

      const sig = `${rem[b]}:${boardPoolCount[b]}`;
      if (seenState.has(sig)) continue;
      seenState.add(sig);

      rem[b] -= sz;
      boardPoolCount[b]++;
      assign[p][b] = sz;

      if (dfs(idx + 1)) return true;

      assign[p][b] = 0;
      boardPoolCount[b]--;
      rem[b] += sz;
    }

    return false;
  };

  return dfs(0) ? assign : null;
}

/**
 * Eliminates cycles in the bipartite (pool, board) allocation graph.
 * Any alternating cycle with positive flow can be rotated to zero out at least one edge,
 * strictly reducing totalPairs while preserving every pool sum and board load.
 */
function eliminateCycles(assign: number[][], numPools: number, numBoards: number): boolean {
  let improved = false;
  let changed = true;
  while (changed) {
    changed = false;
    // Nodes: 0..numPools-1 are pools; numPools..numPools+numBoards-1 are boards
    const totalNodes = numPools + numBoards;
    const parent = new Array<number>(totalNodes).fill(-1);
    const color = new Array<number>(totalNodes).fill(0); // 0=unvisited, 1=in stack, 2=done

    const findCycle = (u: number, prev: number): number[] | null => {
      color[u] = 1;
      parent[u] = prev;
      if (u < numPools) {
        for (let b = 0; b < numBoards; b++) {
          if (assign[u][b] <= 0) continue;
          const v = numPools + b;
          if (v === prev) continue;
          if (color[v] === 1) {
            const cycle = [v];
            let cur = u;
            while (cur !== v) {
              cycle.push(cur);
              cur = parent[cur];
            }
            return cycle;
          }
          if (color[v] === 0) {
            const found = findCycle(v, u);
            if (found) return found;
          }
        }
      } else {
        const b = u - numPools;
        for (let p = 0; p < numPools; p++) {
          if (assign[p][b] <= 0) continue;
          const v = p;
          if (v === prev) continue;
          if (color[v] === 1) {
            const cycle = [v];
            let cur = u;
            while (cur !== v) {
              cycle.push(cur);
              cur = parent[cur];
            }
            return cycle;
          }
          if (color[v] === 0) {
            const found = findCycle(v, u);
            if (found) return found;
          }
        }
      }
      color[u] = 2;
      return null;
    };

    for (let start = 0; start < totalNodes; start++) {
      if (color[start] !== 0) continue;
      const cycle = findCycle(start, -1);
      if (!cycle || cycle.length < 4 || cycle.length % 2 !== 0) continue;

      // Collect edges as (p, b) pairs alternating subtract/add
      const edges: Array<{ p: number; b: number; parity: 0 | 1 }> = [];
      for (let i = 0; i < cycle.length; i++) {
        const a = cycle[i];
        const c = cycle[(i + 1) % cycle.length];
        const p = a < numPools ? a : c;
        const b = (a < numPools ? c : a) - numPools;
        edges.push({ p, b, parity: (i % 2) as 0 | 1 });
      }

      let minEven = Infinity;
      let minOdd = Infinity;
      for (const e of edges) {
        if (e.parity === 0) {
          if (assign[e.p][e.b] < minEven) minEven = assign[e.p][e.b];
        } else {
          if (assign[e.p][e.b] < minOdd) minOdd = assign[e.p][e.b];
        }
      }

      const subParity: 0 | 1 = minEven <= minOdd ? 0 : 1;
      const delta = Math.min(minEven, minOdd);
      if (delta <= 0) continue;

      for (const e of edges) {
        assign[e.p][e.b] += e.parity === subParity ? -delta : delta;
      }
      changed = true;
      improved = true;
      break;
    }
  }
  return improved;
}

/**
 * Local post-pass that preserves every pool sum and board capacity while reducing:
 * 1) totalPairs (distinct pool-board entries),
 * 2) maxPoolsPerBoard (balancing pool variety across mounts),
 * 3) splitPools.
 */
function refineConsolidatedMatrix(assign: number[][], boardCaps: number[]): void {
  const numPools = assign.length;
  const numBoards = boardCaps.length;

  const boardUsed = (b: number): number => {
    let s = 0;
    for (let p = 0; p < numPools; p++) s += assign[p][b];
    return s;
  };
  const boardPools = (b: number): number => {
    let c = 0;
    for (let p = 0; p < numPools; p++) if (assign[p][b] > 0) c++;
    return c;
  };

  let curMetrics = computeConsolidationMetrics(assign, numPools, numBoards);

  for (let iter = 0; iter < 100; iter++) {
    let improved = false;

    if (eliminateCycles(assign, numPools, numBoards)) {
      curMetrics = computeConsolidationMetrics(assign, numPools, numBoards);
      improved = true;
    }

    // 1. Direct move of an entire (p, b1) chunk onto another board b2
    if (!improved) {
      for (let p = 0; p < numPools && !improved; p++) {
        for (let b1 = 0; b1 < numBoards && !improved; b1++) {
          const amt = assign[p][b1];
          if (amt <= 0) continue;
          for (let b2 = 0; b2 < numBoards; b2++) {
            if (b1 === b2) continue;
            if (boardCaps[b2] - boardUsed(b2) < amt) continue;

            const alreadyOnB2 = assign[p][b2] > 0;
            const c1 = boardPools(b1);
            const c2 = boardPools(b2);
            // Move if it merges p into b2 (strictly reduces totalPairs) OR balances maxPoolsPerBoard
            if (!alreadyOnB2 && c1 <= c2 + 1) continue;

            assign[p][b1] = 0;
            assign[p][b2] += amt;
            const nextMetrics = computeConsolidationMetrics(assign, numPools, numBoards);
            if (isBetterConsolidation(nextMetrics, curMetrics)) {
              curMetrics = nextMetrics;
              improved = true;
              break;
            }
            assign[p][b2] -= amt;
            assign[p][b1] = amt;
          }
        }
      }
    }

    // 2. Balance/merge via swapping part of a shared pool (pShared on both b1 and b2)
    //    with a full chunk (pMove on b1) so pMove disappears from b1.
    if (!improved) {
      for (let b1 = 0; b1 < numBoards && !improved; b1++) {
        const free1 = boardCaps[b1] - boardUsed(b1);
        for (let b2 = 0; b2 < numBoards && !improved; b2++) {
          if (b1 === b2) continue;
          const free2 = boardCaps[b2] - boardUsed(b2);

          for (let pMove = 0; pMove < numPools && !improved; pMove++) {
            const amtMove = assign[pMove][b1];
            if (amtMove <= 0) continue;

            for (let pShared = 0; pShared < numPools; pShared++) {
              if (pShared === pMove) continue;
              if (assign[pShared][b1] <= 0 || assign[pShared][b2] <= 0) continue;

              const needBack = Math.max(0, amtMove - free2);
              if (needBack <= 0) continue;
              if (assign[pShared][b2] < needBack) continue;
              if (needBack - amtMove > free1) continue;

              assign[pMove][b1] = 0;
              assign[pMove][b2] += amtMove;
              assign[pShared][b2] -= needBack;
              assign[pShared][b1] += needBack;

              const nextMetrics = computeConsolidationMetrics(assign, numPools, numBoards);
              if (isBetterConsolidation(nextMetrics, curMetrics)) {
                curMetrics = nextMetrics;
                improved = true;
                break;
              }

              assign[pShared][b1] -= needBack;
              assign[pShared][b2] += needBack;
              assign[pMove][b2] -= amtMove;
              assign[pMove][b1] = amtMove;
            }
          }
        }
      }
    }

    // 3. Direct swap of two full chunks (p1 on b1, p2 on b2) that merges at least one pool
    if (!improved) {
      for (let b1 = 0; b1 < numBoards && !improved; b1++) {
        const free1 = boardCaps[b1] - boardUsed(b1);
        for (let b2 = b1 + 1; b2 < numBoards && !improved; b2++) {
          const free2 = boardCaps[b2] - boardUsed(b2);
          for (let p1 = 0; p1 < numPools && !improved; p1++) {
            const a1 = assign[p1][b1];
            if (a1 <= 0) continue;
            for (let p2 = 0; p2 < numPools; p2++) {
              if (p1 === p2) continue;
              const a2 = assign[p2][b2];
              if (a2 <= 0) continue;
              if (a2 - a1 > free1 || a1 - a2 > free2) continue;

              assign[p1][b1] = 0;
              assign[p1][b2] += a1;
              assign[p2][b2] = 0;
              assign[p2][b1] += a2;

              const nextMetrics = computeConsolidationMetrics(assign, numPools, numBoards);
              if (isBetterConsolidation(nextMetrics, curMetrics)) {
                curMetrics = nextMetrics;
                improved = true;
                break;
              }

              assign[p2][b1] -= a2;
              assign[p2][b2] = a2;
              assign[p1][b2] -= a1;
              assign[p1][b1] = a1;
            }
          }
        }
      }
    }

    if (!improved) break;
  }
}

/**
 * Given a pool total vector and board capacity vector (all sharing the same sync rate),
 * computes an assignment matrix `assign[p][b]` minimizing:
 * 1. total distinct pool types across all boards,
 * 2. max distinct pool types on any single board,
 * 3. number of pools split across boards.
 */
function solvePoolConsolidation(poolTotals: number[], boardCaps: number[]): number[][] {
  const numPools = poolTotals.length;
  const numBoards = boardCaps.length;

  let bestAssign: number[][] | null = null;
  let bestMetrics: ConsolidationMetrics | null = null;

  const consider = (candidate: number[][], polish = true) => {
    const work = cloneMatrix(candidate);
    if (polish) {
      refineConsolidatedMatrix(work, boardCaps);
    }
    const metrics = computeConsolidationMetrics(work, numPools, numBoards);
    if (!bestMetrics || isBetterConsolidation(metrics, bestMetrics)) {
      bestAssign = work;
      bestMetrics = metrics;
    }
  };

  // Stage A: Exact zero-split packing (minimizes maxPoolsPerBoard among zero-split solutions)
  const minPossibleMax = Math.max(1, Math.ceil(numPools / numBoards));
  const zeroSplitBudget = { left: 40000 };
  for (let maxAllowed = minPossibleMax; maxAllowed <= numPools; maxAllowed++) {
    const packed = tryExactZeroSplitPacking(poolTotals, boardCaps, maxAllowed, zeroSplitBudget);
    if (packed) {
      return packed;
    }
    if (zeroSplitBudget.left <= 0) break;
  }

  // Stage B1: Recursive full-board peeling + exact zero-split residual
  // Finds exact optimal splits even when smaller boards should absorb a large pool whole
  // (e.g., caps=[24, 18, 18], pools=[36, 12, 12] -> [12+12, 18, 18]).
  const peelBudget = { left: 20000 };
  const peelPoolRem = poolTotals.slice();
  const peelBoardRem = boardCaps.slice();
  const peelAssign = Array.from({ length: numPools }, () => new Array<number>(numBoards).fill(0));

  const peelDfs = () => {
    if (peelBudget.left <= 0) return;
    peelBudget.left--;

    // Check if remaining pools already pack with zero splits
    const activeCount = peelPoolRem.filter((n) => n > 0).length;
    if (activeCount === 0) {
      consider(peelAssign, true);
      return;
    }

    const residualBudget = { left: 2000 };
    const residual = tryExactZeroSplitPacking(peelPoolRem, peelBoardRem, activeCount, residualBudget);
    if (residual) {
      const merged = cloneMatrix(peelAssign);
      for (let p = 0; p < numPools; p++) {
        for (let b = 0; b < numBoards; b++) {
          merged[p][b] += residual[p][b];
        }
      }
      // Try minimizing maxPoolsPerBoard on this peel combination first, then polish
      const minMax = Math.max(1, Math.ceil(activeCount / Math.max(1, peelBoardRem.filter((c) => c > 0).length)));
      for (let maxAllowed = minMax; maxAllowed < activeCount; maxAllowed++) {
        const tightBudget = { left: 1000 };
        const tight = tryExactZeroSplitPacking(peelPoolRem, peelBoardRem, maxAllowed, tightBudget);
        if (tight) {
          const tightMerged = cloneMatrix(peelAssign);
          for (let p = 0; p < numPools; p++) {
            for (let b = 0; b < numBoards; b++) {
              tightMerged[p][b] += tight[p][b];
            }
          }
          consider(tightMerged, true);
          break;
        }
      }
      consider(merged, true);
      return;
    }

    // Peel one board wholly filled by a single pool (symmetry breaking on identical sizes)
    const seenBoardCap = new Set<number>();
    const openBoards = Array.from({ length: numBoards }, (_, b) => b)
      .filter((b) => peelBoardRem[b] > 0)
      .sort((a, b) => peelBoardRem[b] - peelBoardRem[a]);

    for (const b of openBoards) {
      const cap = peelBoardRem[b];
      if (seenBoardCap.has(cap)) continue;

      const eligiblePools = Array.from({ length: numPools }, (_, p) => p)
        .filter((p) => peelPoolRem[p] >= cap)
        .sort((p1, p2) => {
          const e1 = peelPoolRem[p1] === cap ? 0 : 1;
          const e2 = peelPoolRem[p2] === cap ? 0 : 1;
          if (e1 !== e2) return e1 - e2;
          return peelPoolRem[p2] - peelPoolRem[p1];
        });

      if (eligiblePools.length === 0) continue;
      seenBoardCap.add(cap);

      const seenPoolRem = new Set<number>();
      for (const p of eligiblePools) {
        const pRem = peelPoolRem[p];
        if (seenPoolRem.has(pRem)) continue;
        seenPoolRem.add(pRem);

        peelPoolRem[p] -= cap;
        peelBoardRem[b] = 0;
        peelAssign[p][b] += cap;

        peelDfs();

        peelAssign[p][b] -= cap;
        peelBoardRem[b] = cap;
        peelPoolRem[p] += cap;

        if (peelBudget.left <= 0) return;
      }
    }
  };

  peelDfs();

  // Stage B2: Multi-order contiguous fill + whole-fit-first greedy strategies
  const poolOrders = [
    Array.from({ length: numPools }, (_, p) => p).sort((a, b) => poolTotals[b] - poolTotals[a]),
    Array.from({ length: numPools }, (_, p) => p).sort((a, b) => poolTotals[a] - poolTotals[b]),
  ];
  const boardOrders = [
    Array.from({ length: numBoards }, (_, b) => b),
    Array.from({ length: numBoards }, (_, b) => b).sort((a, b) => boardCaps[b] - boardCaps[a]),
    Array.from({ length: numBoards }, (_, b) => b).sort((a, b) => boardCaps[a] - boardCaps[b]),
  ];

  for (const pOrder of poolOrders) {
    for (const bOrder of boardOrders) {
      for (const wholeFirst of [true, false]) {
        const remCap = boardCaps.slice();
        const remPool = poolTotals.slice();
        const cand = Array.from({ length: numPools }, () => new Array<number>(numBoards).fill(0));

        if (wholeFirst) {
          // Place any pool that fits completely onto a single board first
          for (const p of pOrder) {
            const sz = remPool[p];
            if (sz <= 0) continue;
            let chosenB = -1;
            let bestSlack = Infinity;
            for (const b of bOrder) {
              if (remCap[b] >= sz) {
                const slack = remCap[b] - sz;
                if (slack < bestSlack) {
                  bestSlack = slack;
                  chosenB = b;
                }
              }
            }
            if (chosenB !== -1) {
              cand[p][chosenB] += sz;
              remCap[chosenB] -= sz;
              remPool[p] = 0;
            }
          }
        }

        // Pour remaining pools contiguously across open boards
        for (const p of pOrder) {
          while (remPool[p] > 0) {
            // If remaining count fits wholly on one board, prefer exact/tightest fit
            let singleB = -1;
            let bestSlack = Infinity;
            for (const b of bOrder) {
              if (remCap[b] >= remPool[p]) {
                const slack = remCap[b] - remPool[p];
                if (slack < bestSlack) {
                  bestSlack = slack;
                  singleB = b;
                }
              }
            }
            if (singleB !== -1) {
              cand[p][singleB] += remPool[p];
              remCap[singleB] -= remPool[p];
              remPool[p] = 0;
              break;
            }

            let targetB = -1;
            for (const b of bOrder) {
              if (remCap[b] <= 0) continue;
              if (targetB === -1 || remCap[b] > remCap[targetB]) {
                targetB = b;
              }
            }
            if (targetB === -1) break;
            const take = Math.min(remPool[p], remCap[targetB]);
            cand[p][targetB] += take;
            remCap[targetB] -= take;
            remPool[p] -= take;
          }
        }

        consider(cand, true);
      }
    }
  }

  return bestAssign ?? Array.from({ length: numPools }, () => new Array<number>(numBoards).fill(0));
}

/**
 * Redistributes components across active mount boards sharing the exact same sync rate
 * so components of the same damage pool are grouped together to minimize distinct pool types per mount.
 * Preserves every pool total, effective multiplier, refinement count, and board capacity.
 */
function consolidateSameSyncBoards(
  alloc: number[][],
  boardMeta: Array<{ name: string; included: boolean; syncRate: number; capacity: number }>,
  itemPoolKeys: string[],
  itemRarityRanks: number[]
): void {
  const groups = new Map<number, number[]>();
  for (let bi = 0; bi < boardMeta.length; bi++) {
    const b = boardMeta[bi];
    if (!b.included || b.syncRate <= 0 || b.capacity <= 0) continue;
    const key = Math.round(b.syncRate * 1e6);
    const list = groups.get(key);
    if (list) list.push(bi);
    else groups.set(key, [bi]);
  }

  for (const boardIndices of groups.values()) {
    if (boardIndices.length < 2) continue;

    // Sort boards in UI display order for predictable placement
    boardIndices.sort((a, b) => {
      const ia = BOARD_DISPLAY_ORDER.indexOf(boardMeta[a].name);
      const ib = BOARD_DISPLAY_ORDER.indexOf(boardMeta[b].name);
      const ra = ia === -1 ? BOARD_DISPLAY_ORDER.length : ia;
      const rb = ib === -1 ? BOARD_DISPLAY_ORDER.length : ib;
      return ra - rb;
    });

    // Aggregate counts by poolKey across the boards in this same-sync group
    const poolOrder: string[] = [];
    const poolTotalsMap = new Map<string, number>();
    const poolItemsMap = new Map<string, Array<{ itemIdx: number; count: number; rarityRank: number }>>();

    const numItems = itemPoolKeys.length;
    for (let ti = 0; ti < numItems; ti++) {
      let totalCnt = 0;
      for (const bi of boardIndices) {
        totalCnt += alloc[bi][ti] ?? 0;
      }
      if (totalCnt <= 0) continue;
      const pk = itemPoolKeys[ti];
      if (!poolTotalsMap.has(pk)) {
        poolOrder.push(pk);
        poolTotalsMap.set(pk, 0);
        poolItemsMap.set(pk, []);
      }
      poolTotalsMap.set(pk, poolTotalsMap.get(pk)! + totalCnt);
      poolItemsMap.get(pk)!.push({
        itemIdx: ti,
        count: totalCnt,
        rarityRank: itemRarityRanks[ti],
      });
    }

    if (poolOrder.length === 0) continue;

    const poolTotals = poolOrder.map((pk) => poolTotalsMap.get(pk)!);
    const boardCaps = boardIndices.map((bi) => boardMeta[bi].capacity);
    const assign = solvePoolConsolidation(poolTotals, boardCaps);

    // Clear old assignments for this group and write back consolidated assignments
    for (const bi of boardIndices) {
      for (let ti = 0; ti < numItems; ti++) {
        alloc[bi][ti] = 0;
      }
    }

    for (let p = 0; p < poolOrder.length; p++) {
      const pk = poolOrder[p];
      // Assign highest rarity items first for tidy reading when a pool splits across boards
      const items = poolItemsMap.get(pk)!.sort((a, b) => a.rarityRank - b.rarityRank);
      let itemCursor = 0;
      let itemRem = items[0].count;

      for (let b = 0; b < boardIndices.length; b++) {
        let need = assign[p][b];
        if (need <= 0) continue;
        const bi = boardIndices[b];
        while (need > 0 && itemCursor < items.length) {
          const take = Math.min(need, itemRem);
          alloc[bi][items[itemCursor].itemIdx] += take;
          need -= take;
          itemRem -= take;
          if (itemRem === 0) {
            itemCursor++;
            itemRem = itemCursor < items.length ? items[itemCursor].count : 0;
          }
        }
      }
    }
  }
}

export function optimizeMountBoards(
  analysis: ProfileAnalysis,
  inventory: ComponentInventoryMap,
  options: { groupSameSyncByPool?: boolean } = {}
): MountBoardOptimizationResult {
  const groupSameSyncByPool = options.groupSameSyncByPool ?? true;

  const baseVals: Record<string, number> = {};
  const resultVals: Record<string, number> = {};
  const uptimesPct: Record<string, number> = {};
  let dfUptimePct = 100;

  for (const row of analysis.damage_pools) {
    baseVals[row.key] = row.adjusted_with_universal_module;
    resultVals[row.key] = row.result_value;
    if (row.uptime_pct != null) {
      uptimesPct[row.key] = row.uptime_pct;
    }
    if (row.key === 'divineFire' && row.uptime_pct != null) {
      dfUptimePct = row.uptime_pct;
    }
  }

  const shieldUptime = (uptimesPct.shieldDamage ?? 100) / 100;
  const lacUptime = (uptimesPct.laceration ?? 100) / 100;
  const chilledUptime = (uptimesPct.chilled ?? 100) / 100;
  const poisonedUptime = (uptimesPct.poisoned ?? 100) / 100;
  const weakenedUptime = (uptimesPct.weakened ?? 100) / 100;
  const exposedDamageVal = analysis.profile_meta?.exposed_damage ?? 0;
  const bossFloor = analysis.profile_meta?.game_mode === 'lme2' ? 0 : -Infinity;

  const isPoolActive = (poolKey: string): boolean => {
    switch (poolKey) {
      case 'critDamage':
        return (baseVals.critRate ?? 0) > 0;
      case 'shieldDamage':
        return shieldUptime > 0;
      case 'laceration':
        return lacUptime > 0;
      case 'chilled':
        return chilledUptime > 0;
      case 'poisoned':
        return poisonedUptime > 0;
      case 'weakened':
        return weakenedUptime > 0;
      default:
        return true;
    }
  };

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
      const syncInfo = getEffectiveBoardSyncRate(m);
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
  const dfEffectiveVal = Math.max(0, baseVals.divineFire ?? 0) * (dfUptimePct / 100);

  // Exclude pools whose effective uptime or crit prerequisite makes marginal gain 0
  const activeItemIndices = items
    .map((_, idx) => idx)
    .filter((ti) => isPoolActive(items[ti].poolKey));

  // Threshold each pool must exceed before marginal additions increase the multiplier
  const getPoolThreshold = (poolKey: string): number => {
    if (poolKey === 'critDamage') return 200;
    if (poolKey === 'damageBoss') return bossFloor;
    return 0;
  };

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
      (baseVals.weakened ?? 0) + (added.weakened ?? 0),
      shieldUptime,
      lacUptime,
      chilledUptime,
      poisonedUptime,
      weakenedUptime,
      exposedDamageVal,
      bossFloor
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
        const candLog = safeLogScore(evalTotals(added));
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

  const eligiblePools = MOUNT_DAMAGE_POOLS.map((p) => p.key).filter(isPoolActive);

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
      const curLog = safeLogScore(evalTotals(added));
      let bestTi = -1;
      let bestMetric = 0;

      for (const ti of activeItemIndices) {
        const rem = items[ti].available - usedItem[ti];
        if (rem <= 0) continue;
        const pk = items[ti].poolKey;
        if (forbiddenPools && forbiddenPools.has(pk)) continue;

        const unitDelta = items[ti].unitPct * sync;
        added[pk] += unitDelta;
        const nextLog = safeLogScore(evalTotals(added));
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
  let bestScore = evalTotals(createEmptyAdded());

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
    const baseLog = safeLogScore(evalTotals(baseAdded));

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

  // Consolidate components by damage pool across boards sharing the same sync rate
  if (groupSameSyncByPool) {
    const rarityRankByKey = new Map<ComponentRarityKey, number>(
      COMPONENT_RARITIES.map((r, idx) => [r.key, idx])
    );
    consolidateSameSyncBoards(
      bestAlloc,
      boardMeta,
      items.map((it) => it.poolKey),
      items.map((it) => rarityRankByKey.get(it.rarityKey) ?? COMPONENT_RARITIES.length)
    );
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

export function optimizeMountBoardsWithRefining(
  analysis: ProfileAnalysis,
  inventory: ComponentInventoryMap,
  options: {
    refinableRarities?: Partial<Record<ComponentRarityKey, boolean>>;
    maxRefinements?: number | null;
    groupSameSyncByPool?: boolean;
  } = {}
): MountBoardRefiningOptimizationResult {
  const groupSameSyncByPool = options.groupSameSyncByPool ?? true;
  const refinableRarities: Record<ComponentRarityKey, boolean> = {
    red: options.refinableRarities?.red ?? true,
    yellowPlus: options.refinableRarities?.yellowPlus ?? true,
    yellow: options.refinableRarities?.yellow ?? false,
    purplePlus: false,
    purple: false,
  };
  const maxRef: number | null =
    options.maxRefinements != null && Number.isFinite(options.maxRefinements)
      ? Math.max(0, Math.floor(options.maxRefinements))
      : null;

  const unrefinedResult = optimizeMountBoards(analysis, inventory, { groupSameSyncByPool });

  const baseVals: Record<string, number> = {};
  const uptimesPct: Record<string, number> = {};
  let dfUptimePct = 100;
  for (const row of analysis.damage_pools) {
    baseVals[row.key] = row.adjusted_with_universal_module;
    if (row.uptime_pct != null) {
      uptimesPct[row.key] = row.uptime_pct;
    }
    if (row.key === 'divineFire' && row.uptime_pct != null) {
      dfUptimePct = row.uptime_pct;
    }
  }

  const shieldUptime = (uptimesPct.shieldDamage ?? 100) / 100;
  const lacUptime = (uptimesPct.laceration ?? 100) / 100;
  const chilledUptime = (uptimesPct.chilled ?? 100) / 100;
  const poisonedUptime = (uptimesPct.poisoned ?? 100) / 100;
  const weakenedUptime = (uptimesPct.weakened ?? 100) / 100;
  const exposedDamageVal = analysis.profile_meta?.exposed_damage ?? 0;
  const bossFloor = analysis.profile_meta?.game_mode === 'lme2' ? 0 : -Infinity;

  const isPoolActive = (poolKey: string): boolean => {
    switch (poolKey) {
      case 'critDamage':
        return (baseVals.critRate ?? 0) > 0;
      case 'shieldDamage':
        return shieldUptime > 0;
      case 'laceration':
        return lacUptime > 0;
      case 'chilled':
        return chilledUptime > 0;
      case 'poisoned':
        return poisonedUptime > 0;
      case 'weakened':
        return weakenedUptime > 0;
      default:
        return true;
    }
  };

  const R = COMPONENT_RARITIES.length;
  const P = MOUNT_DAMAGE_POOLS.length;
  const RP = R * P;
  const slotIdx = (rIdx: number, pIdx: number) => rIdx * P + pIdx;

  // Total owned per rarity & owned[rIdx][pIdx]
  const totalByRarity = new Array<number>(R).fill(0);
  const ownedMatrix: number[][] = Array.from({ length: R }, () => new Array<number>(P).fill(0));

  for (let pIdx = 0; pIdx < P; pIdx++) {
    const pool = MOUNT_DAMAGE_POOLS[pIdx];
    const counts = inventory[pool.key];
    if (!counts) continue;
    for (let rIdx = 0; rIdx < R; rIdx++) {
      const rar = COMPONENT_RARITIES[rIdx];
      const cnt = Math.max(0, Math.floor(counts[rar.key] ?? 0));
      ownedMatrix[rIdx][pIdx] = cnt;
      totalByRarity[rIdx] += cnt;
    }
  }

  const totalInventoryComponents = totalByRarity.reduce((acc, n) => acc + n, 0);
  const refinableMask = COMPONENT_RARITIES.map((r) => refinableRarities[r.key]);

  const umLevel = analysis.universal_module.level ?? 0;
  const umEnabled = umLevel > 0;
  const umSyncRate = umEnabled
    ? analysis.universal_module.sync_rate > 0
      ? analysis.universal_module.sync_rate
      : 1
    : 0;
  const umSyncRatePct = umEnabled
    ? analysis.universal_module.sync_rate_pct > 0
      ? analysis.universal_module.sync_rate_pct
      : 100
    : 0;

  const boardMeta = [
    ...analysis.mounts.map((m) => {
      const capacity = MOUNT_BOARD_SLOTS[m.name] ?? 24;
      const syncInfo = getEffectiveBoardSyncRate(m);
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

  const activeIndices = boardMeta
    .map((b, idx) => ({ idx, syncRate: b.syncRate, included: b.included, capacity: b.capacity }))
    .filter((b) => b.included && b.syncRate > 0 && b.capacity > 0)
    .sort((a, b) => b.syncRate - a.syncRate)
    .map((b) => b.idx);

  const critRatePct = baseVals.critRate ?? 0;
  const dfEffectiveVal = Math.max(0, baseVals.divineFire ?? 0) * (dfUptimePct / 100);

  const eligiblePoolIndices = MOUNT_DAMAGE_POOLS.map((_, idx) => idx).filter((pIdx) =>
    isPoolActive(MOUNT_DAMAGE_POOLS[pIdx].key)
  );

  const getPoolThreshold = (poolKey: string): number => {
    if (poolKey === 'critDamage') return 200;
    if (poolKey === 'damageBoss') return bossFloor;
    return 0;
  };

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
      (baseVals.weakened ?? 0) + (added.weakened ?? 0),
      shieldUptime,
      lacUptime,
      chilledUptime,
      poisonedUptime,
      weakenedUptime,
      exposedDamageVal,
      bossFloor
    );

  const computeAddedFromMatrix = (alloc: number[][]): Record<string, number> => {
    const added = createEmptyAdded();
    for (const bi of activeIndices) {
      const sync = boardMeta[bi].syncRate;
      const row = alloc[bi];
      for (let rIdx = 0; rIdx < R; rIdx++) {
        for (const pIdx of eligiblePoolIndices) {
          const cnt = row[slotIdx(rIdx, pIdx)];
          if (cnt > 0) {
            const pool = MOUNT_DAMAGE_POOLS[pIdx];
            added[pool.key] += cnt * pool.values[rIdx] * sync;
          }
        }
      }
    }
    return added;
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

  const addDeltaRef = (
    rIdx: number,
    pIdx: number,
    usedMatrix: number[][],
    usedRarity: number[],
    refinementsUsed: number,
    mask: boolean[]
  ): number | null => {
    if (usedRarity[rIdx] >= totalByRarity[rIdx]) return null;
    if (usedMatrix[rIdx][pIdx] < ownedMatrix[rIdx][pIdx]) return 0;
    if (!mask[rIdx]) return null;
    if (maxRef !== null && refinementsUsed + 1 > maxRef) return null;
    return 1;
  };

  const replaceDeltaRef = (
    rOut: number,
    pOut: number,
    rIn: number,
    pIn: number,
    usedMatrix: number[][],
    usedRarity: number[],
    refinementsUsed: number,
    mask: boolean[]
  ): number | null => {
    if (rOut === rIn && pOut === pIn) return 0;
    const dOut = usedMatrix[rOut][pOut] > ownedMatrix[rOut][pOut] ? -1 : 0;
    const newUsedInTotal = usedRarity[rIn] - (rOut === rIn ? 1 : 0);
    if (newUsedInTotal >= totalByRarity[rIn]) return null;
    const curUsedInPool = usedMatrix[rIn][pIn];
    let dIn = 0;
    if (curUsedInPool >= ownedMatrix[rIn][pIn]) {
      if (!mask[rIn]) return null;
      dIn = 1;
    }
    const net = dOut + dIn;
    if (maxRef !== null && refinementsUsed + net > maxRef) return null;
    return net;
  };

  const evaluateRefinedPoolFlipPeak = (
    pIdx: number,
    added: Record<string, number>,
    usedMatrix: number[][],
    usedRarity: number[],
    refinementsUsed: number,
    remSlotSyncs: number[],
    curLog: number,
    mask: boolean[]
  ): { avgGain: number; firstRIdx: number } => {
    const pool = MOUNT_DAMAGE_POOLS[pIdx];
    const threshold = getPoolThreshold(pool.key);
    const curPoolVal = (baseVals[pool.key] ?? 0) + added[pool.key];
    if (curPoolVal > threshold + 1e-9 || remSlotSyncs.length === 0) {
      return { avgGain: 0, firstRIdx: -1 };
    }

    const deficit = threshold - curPoolVal;
    const units: { rIdx: number; unitPct: number }[] = [];
    let budgetLeft = maxRef === null ? Number.MAX_SAFE_INTEGER : Math.max(0, maxRef - refinementsUsed);

    for (let rIdx = 0; rIdx < R; rIdx++) {
      const totalRem = totalByRarity[rIdx] - usedRarity[rIdx];
      if (totalRem <= 0) continue;
      const ownRem = Math.max(0, ownedMatrix[rIdx][pIdx] - usedMatrix[rIdx][pIdx]);
      const freeOwnedToUse = Math.min(totalRem, ownRem);
      const unitPct = pool.values[rIdx];
      for (let c = 0; c < freeOwnedToUse; c++) {
        units.push({ rIdx, unitPct });
      }
      if (mask[rIdx] && budgetLeft > 0) {
        const extraRefinable = Math.min(totalRem - freeOwnedToUse, budgetLeft);
        for (let c = 0; c < extraRefinable; c++) {
          units.push({ rIdx, unitPct });
        }
        budgetLeft -= extraRefinable;
      }
    }
    if (units.length === 0) return { avgGain: 0, firstRIdx: -1 };
    units.sort((a, b) => b.unitPct - a.unitPct);

    const maxK = Math.min(units.length, remSlotSyncs.length);
    let cumDelta = 0;
    let bestAvg = 0;

    for (let k = 1; k <= maxK; k++) {
      cumDelta += units[k - 1].unitPct * remSlotSyncs[k - 1];
      if (cumDelta > deficit + 1e-9) {
        added[pool.key] += cumDelta;
        const candLog = safeLogScore(evalTotals(added));
        added[pool.key] -= cumDelta;
        const gain = candLog - curLog;
        if (gain > 1e-12) {
          const avg = gain / k;
          if (avg > bestAvg) bestAvg = avg;
        }
      }
    }

    return { avgGain: bestAvg, firstRIdx: units[0].rIdx };
  };

  const fillRefinedGreedily = (
    alloc: number[][],
    usedMatrix: number[][],
    usedRarity: number[],
    usedSlots: number[],
    added: Record<string, number>,
    refinementsUsedRef: { val: number },
    mask: boolean[],
    lookaheadForThresholds: boolean,
    forbiddenPoolIndices?: Set<number>
  ): void => {
    const totalCap = activeIndices.reduce((acc, bi) => acc + boardMeta[bi].capacity, 0);
    const alreadyPlaced = usedSlots.reduce((acc, c) => acc + c, 0);
    const remainingCap = Math.min(totalCap - alreadyPlaced, totalInventoryComponents - alreadyPlaced);

    for (let step = 0; step < remainingCap; step++) {
      const targetBi = activeIndices.find((bi) => usedSlots[bi] < boardMeta[bi].capacity);
      if (targetBi === undefined) break;

      const sync = boardMeta[targetBi].syncRate;
      const curLog = safeLogScore(evalTotals(added));
      let bestPIdx = -1;
      let bestRIdx = -1;
      let bestDeltaRef = 0;
      let bestMetric = 0;

      for (let rIdx = 0; rIdx < R; rIdx++) {
        if (usedRarity[rIdx] >= totalByRarity[rIdx]) continue;
        for (const pIdx of eligiblePoolIndices) {
          if (forbiddenPoolIndices && forbiddenPoolIndices.has(pIdx)) continue;
          const dRef = addDeltaRef(rIdx, pIdx, usedMatrix, usedRarity, refinementsUsedRef.val, mask);
          if (dRef === null) continue;

          const pool = MOUNT_DAMAGE_POOLS[pIdx];
          const unitDelta = pool.values[rIdx] * sync;
          added[pool.key] += unitDelta;
          const nextLog = safeLogScore(evalTotals(added));
          added[pool.key] -= unitDelta;

          const gain = nextLog - curLog;
          if (gain > 1e-12) {
            const metric = gain + unitDelta * 1e-9 + (dRef === 0 ? 1e-11 : 0);
            if (metric > bestMetric) {
              bestMetric = metric;
              bestPIdx = pIdx;
              bestRIdx = rIdx;
              bestDeltaRef = dRef;
            }
          }
        }
      }

      if (lookaheadForThresholds) {
        const remSlotSyncs = getRemainingSlotSyncs(usedSlots);
        for (const pIdx of eligiblePoolIndices) {
          if (forbiddenPoolIndices && forbiddenPoolIndices.has(pIdx)) continue;
          const { avgGain, firstRIdx } = evaluateRefinedPoolFlipPeak(
            pIdx,
            added,
            usedMatrix,
            usedRarity,
            refinementsUsedRef.val,
            remSlotSyncs,
            curLog,
            mask
          );
          if (avgGain > 1e-12 && firstRIdx !== -1) {
            const dRef = addDeltaRef(firstRIdx, pIdx, usedMatrix, usedRarity, refinementsUsedRef.val, mask);
            if (dRef !== null) {
              const metric = avgGain + MOUNT_DAMAGE_POOLS[pIdx].values[firstRIdx] * sync * 1e-9;
              if (metric > bestMetric) {
                bestMetric = metric;
                bestPIdx = pIdx;
                bestRIdx = firstRIdx;
                bestDeltaRef = dRef;
              }
            }
          }
        }
      }

      if (bestPIdx === -1 || bestRIdx === -1 || bestMetric <= 1e-12) break;
      alloc[targetBi][slotIdx(bestRIdx, bestPIdx)] += 1;
      usedMatrix[bestRIdx][bestPIdx] += 1;
      usedRarity[bestRIdx] += 1;
      usedSlots[targetBi] += 1;
      refinementsUsedRef.val += bestDeltaRef;
      added[MOUNT_DAMAGE_POOLS[bestPIdx].key] += MOUNT_DAMAGE_POOLS[bestPIdx].values[bestRIdx] * sync;
    }
  };

  const refineRefinedSolution = (
    alloc: number[][],
    mask: boolean[],
    includeBudgetTrades = true
  ) => {
    const usedMatrix: number[][] = Array.from({ length: R }, () => new Array<number>(P).fill(0));
    const usedRarity = new Array<number>(R).fill(0);
    const usedSlots = new Array<number>(boardMeta.length).fill(0);

    for (const bi of activeIndices) {
      for (let rIdx = 0; rIdx < R; rIdx++) {
        for (const pIdx of eligiblePoolIndices) {
          const cnt = alloc[bi][slotIdx(rIdx, pIdx)];
          if (cnt > 0) {
            usedMatrix[rIdx][pIdx] += cnt;
            usedRarity[rIdx] += cnt;
            usedSlots[bi] += cnt;
          }
        }
      }
    }

    let refinementsUsed = 0;
    for (let rIdx = 0; rIdx < R; rIdx++) {
      for (let pIdx = 0; pIdx < P; pIdx++) {
        if (usedMatrix[rIdx][pIdx] > ownedMatrix[rIdx][pIdx]) {
          refinementsUsed += usedMatrix[rIdx][pIdx] - ownedMatrix[rIdx][pIdx];
        }
      }
    }

    const added = computeAddedFromMatrix(alloc);
    let currentScore = evalTotals(added);

    for (let iter = 0; iter < 400; iter++) {
      let improved = false;

      // 1. Insert any unused eligible component into any open slot
      for (const bi of activeIndices) {
        if (usedSlots[bi] >= boardMeta[bi].capacity) continue;
        const sync = boardMeta[bi].syncRate;
        let bestR = -1;
        let bestP = -1;
        let bestDRef = 0;
        let bestScore = currentScore;

        for (let rIdx = 0; rIdx < R; rIdx++) {
          if (usedRarity[rIdx] >= totalByRarity[rIdx]) continue;
          for (const pIdx of eligiblePoolIndices) {
            const dRef = addDeltaRef(rIdx, pIdx, usedMatrix, usedRarity, refinementsUsed, mask);
            if (dRef === null) continue;
            const pool = MOUNT_DAMAGE_POOLS[pIdx];
            const delta = pool.values[rIdx] * sync;
            added[pool.key] += delta;
            const cand = evalTotals(added);
            added[pool.key] -= delta;
            if (cand > bestScore + 1e-11) {
              bestScore = cand;
              bestR = rIdx;
              bestP = pIdx;
              bestDRef = dRef;
            }
          }
        }

        if (bestR !== -1 && bestP !== -1) {
          alloc[bi][slotIdx(bestR, bestP)] += 1;
          usedMatrix[bestR][bestP] += 1;
          usedRarity[bestR] += 1;
          usedSlots[bi] += 1;
          refinementsUsed += bestDRef;
          added[MOUNT_DAMAGE_POOLS[bestP].key] += MOUNT_DAMAGE_POOLS[bestP].values[bestR] * sync;
          currentScore = bestScore;
          improved = true;
        }
      }

      // 2. Replace/refine a placed component (same rarity or unused rarity, respecting limits)
      for (const bi of activeIndices) {
        const sync = boardMeta[bi].syncRate;
        for (let rOut = 0; rOut < R; rOut++) {
          for (const pOut of eligiblePoolIndices) {
            if (alloc[bi][slotIdx(rOut, pOut)] === 0) continue;
            const outPool = MOUNT_DAMAGE_POOLS[pOut];
            const outDelta = outPool.values[rOut] * sync;

            let bestRIn = -1;
            let bestPIn = -1;
            let bestNetRef = 0;
            let bestCand = currentScore;

            for (let rIn = 0; rIn < R; rIn++) {
              for (const pIn of eligiblePoolIndices) {
                if (rIn === rOut && pIn === pOut) continue;
                const netRef = replaceDeltaRef(
                  rOut,
                  pOut,
                  rIn,
                  pIn,
                  usedMatrix,
                  usedRarity,
                  refinementsUsed,
                  mask
                );
                if (netRef === null) continue;

                const inPool = MOUNT_DAMAGE_POOLS[pIn];
                const inDelta = inPool.values[rIn] * sync;
                added[outPool.key] -= outDelta;
                added[inPool.key] += inDelta;
                const cand = evalTotals(added);
                added[inPool.key] -= inDelta;
                added[outPool.key] += outDelta;

                if (cand > bestCand + 1e-11) {
                  bestCand = cand;
                  bestRIn = rIn;
                  bestPIn = pIn;
                  bestNetRef = netRef;
                }
              }
            }

            if (bestRIn !== -1 && bestPIn !== -1) {
              const inPool = MOUNT_DAMAGE_POOLS[bestPIn];
              alloc[bi][slotIdx(rOut, pOut)] -= 1;
              alloc[bi][slotIdx(bestRIn, bestPIn)] += 1;
              usedMatrix[rOut][pOut] -= 1;
              usedMatrix[bestRIn][bestPIn] += 1;
              usedRarity[rOut] -= 1;
              usedRarity[bestRIn] += 1;
              refinementsUsed += bestNetRef;
              added[outPool.key] -= outDelta;
              added[inPool.key] += inPool.values[bestRIn] * sync;
              currentScore = bestCand;
              improved = true;
            }
          }
        }
      }

      // 3. Move placed component from lower-sync board to free slot on higher-sync board
      for (let a = 0; a < activeIndices.length; a++) {
        const bHigh = activeIndices[a];
        if (usedSlots[bHigh] >= boardMeta[bHigh].capacity) continue;
        const syncHigh = boardMeta[bHigh].syncRate;

        for (let b = a + 1; b < activeIndices.length; b++) {
          const bLow = activeIndices[b];
          const syncLow = boardMeta[bLow].syncRate;
          if (syncHigh <= syncLow) continue;

          for (let rIdx = 0; rIdx < R; rIdx++) {
            for (const pIdx of eligiblePoolIndices) {
              const sIdx = slotIdx(rIdx, pIdx);
              if (alloc[bLow][sIdx] === 0 || usedSlots[bHigh] >= boardMeta[bHigh].capacity) continue;
              const pool = MOUNT_DAMAGE_POOLS[pIdx];
              const gain = pool.values[rIdx] * (syncHigh - syncLow);
              added[pool.key] += gain;
              const cand = evalTotals(added);
              if (cand > currentScore + 1e-11) {
                alloc[bLow][sIdx] -= 1;
                alloc[bHigh][sIdx] += 1;
                usedSlots[bLow] -= 1;
                usedSlots[bHigh] += 1;
                currentScore = cand;
                improved = true;
              } else {
                added[pool.key] -= gain;
              }
            }
          }
        }
      }

      // 4. Swap components across boards of differing sync rates
      for (let a = 0; a < activeIndices.length; a++) {
        const b1 = activeIndices[a];
        const s1 = boardMeta[b1].syncRate;
        for (let b = a + 1; b < activeIndices.length; b++) {
          const b2 = activeIndices[b];
          const s2 = boardMeta[b2].syncRate;
          if (Math.abs(s1 - s2) < 1e-9) continue;

          for (let r1 = 0; r1 < R; r1++) {
            for (const p1 of eligiblePoolIndices) {
              const sIdx1 = slotIdx(r1, p1);
              if (alloc[b1][sIdx1] <= 0) continue;

              for (let r2 = 0; r2 < R; r2++) {
                for (const p2 of eligiblePoolIndices) {
                  const sIdx2 = slotIdx(r2, p2);
                  if (sIdx1 === sIdx2 || alloc[b2][sIdx2] <= 0) continue;

                  const pool1 = MOUNT_DAMAGE_POOLS[p1];
                  const pool2 = MOUNT_DAMAGE_POOLS[p2];
                  const d1 = pool1.values[r1] * (s2 - s1);
                  const d2 = pool2.values[r2] * (s1 - s2);
                  added[pool1.key] += d1;
                  added[pool2.key] += d2;
                  const cand = evalTotals(added);
                  if (cand > currentScore + 1e-11) {
                    alloc[b1][sIdx1] -= 1;
                    alloc[b1][sIdx2] += 1;
                    alloc[b2][sIdx2] -= 1;
                    alloc[b2][sIdx1] += 1;
                    currentScore = cand;
                    improved = true;
                    break;
                  } else {
                    added[pool1.key] -= d1;
                    added[pool2.key] -= d2;
                  }
                }
                if (alloc[b1][sIdx1] <= 0) break;
              }
            }
          }
        }
      }

      // 5. Trade one refinement budget when capped (revert 1 refined slot, refine 1 slot elsewhere)
      if (includeBudgetTrades && maxRef !== null && maxRef > 0 && refinementsUsed >= maxRef) {
        let traded = false;
        for (const b1 of activeIndices) {
          const s1 = boardMeta[b1].syncRate;
          for (let r1 = 0; r1 < R; r1++) {
            for (const p1Out of eligiblePoolIndices) {
              if (
                alloc[b1][slotIdx(r1, p1Out)] === 0 ||
                usedMatrix[r1][p1Out] <= ownedMatrix[r1][p1Out]
              ) {
                continue;
              }
              const pool1Out = MOUNT_DAMAGE_POOLS[p1Out];
              const delta1Out = pool1Out.values[r1] * s1;

              for (let r1In = 0; r1In < R; r1In++) {
                for (const p1In of eligiblePoolIndices) {
                  if (r1In === r1 && p1In === p1Out) continue;
                  const remInTotal = usedRarity[r1In] - (r1In === r1 ? 1 : 0);
                  if (remInTotal >= totalByRarity[r1In]) continue;
                  const availOwnIn =
                    ownedMatrix[r1In][p1In] - usedMatrix[r1In][p1In] + (r1In === r1 && p1In === p1Out ? 1 : 0);
                  if (availOwnIn <= 0) continue; // must free 1 refinement unit

                  const pool1In = MOUNT_DAMAGE_POOLS[p1In];
                  const delta1In = pool1In.values[r1In] * s1;

                  // Apply revert temporarily
                  alloc[b1][slotIdx(r1, p1Out)] -= 1;
                  alloc[b1][slotIdx(r1In, p1In)] += 1;
                  usedMatrix[r1][p1Out] -= 1;
                  usedMatrix[r1In][p1In] += 1;
                  usedRarity[r1] -= 1;
                  usedRarity[r1In] += 1;
                  refinementsUsed -= 1;
                  added[pool1Out.key] -= delta1Out;
                  added[pool1In.key] += delta1In;

                  let bestTradeScore = currentScore;
                  let bestB2 = -1;
                  let bestR2Out = -1;
                  let bestP2Out = -1;
                  let bestR2In = -1;
                  let bestP2In = -1;

                  for (const b2 of activeIndices) {
                    const s2 = boardMeta[b2].syncRate;
                    for (let r2Out = 0; r2Out < R; r2Out++) {
                      for (const p2Out of eligiblePoolIndices) {
                        if (alloc[b2][slotIdx(r2Out, p2Out)] === 0) continue;
                        const pool2Out = MOUNT_DAMAGE_POOLS[p2Out];
                        const d2Out = pool2Out.values[r2Out] * s2;

                        for (let r2In = 0; r2In < R; r2In++) {
                          for (const p2In of eligiblePoolIndices) {
                            if (r2In === r2Out && p2In === p2Out) continue;
                            const net2 = replaceDeltaRef(
                              r2Out,
                              p2Out,
                              r2In,
                              p2In,
                              usedMatrix,
                              usedRarity,
                              refinementsUsed,
                              mask
                            );
                            if (net2 === null) continue;
                            const pool2In = MOUNT_DAMAGE_POOLS[p2In];
                            const d2In = pool2In.values[r2In] * s2;
                            added[pool2Out.key] -= d2Out;
                            added[pool2In.key] += d2In;
                            const cand = evalTotals(added);
                            added[pool2In.key] -= d2In;
                            added[pool2Out.key] += d2Out;
                            if (cand > bestTradeScore + 1e-11) {
                              bestTradeScore = cand;
                              bestB2 = b2;
                              bestR2Out = r2Out;
                              bestP2Out = p2Out;
                              bestR2In = r2In;
                              bestP2In = p2In;
                            }
                          }
                        }
                      }
                    }
                  }

                  if (bestB2 !== -1) {
                    const net2 = replaceDeltaRef(
                      bestR2Out,
                      bestP2Out,
                      bestR2In,
                      bestP2In,
                      usedMatrix,
                      usedRarity,
                      refinementsUsed,
                      mask
                    )!;
                    alloc[bestB2][slotIdx(bestR2Out, bestP2Out)] -= 1;
                    alloc[bestB2][slotIdx(bestR2In, bestP2In)] += 1;
                    usedMatrix[bestR2Out][bestP2Out] -= 1;
                    usedMatrix[bestR2In][bestP2In] += 1;
                    usedRarity[bestR2Out] -= 1;
                    usedRarity[bestR2In] += 1;
                    refinementsUsed += net2;
                    added[MOUNT_DAMAGE_POOLS[bestP2Out].key] -=
                      MOUNT_DAMAGE_POOLS[bestP2Out].values[bestR2Out] * boardMeta[bestB2].syncRate;
                    added[MOUNT_DAMAGE_POOLS[bestP2In].key] +=
                      MOUNT_DAMAGE_POOLS[bestP2In].values[bestR2In] * boardMeta[bestB2].syncRate;
                    currentScore = bestTradeScore;
                    improved = true;
                    traded = true;
                    break;
                  } else {
                    // Rollback revert
                    added[pool1In.key] -= delta1In;
                    added[pool1Out.key] += delta1Out;
                    refinementsUsed += 1;
                    usedRarity[r1In] -= 1;
                    usedRarity[r1] += 1;
                    usedMatrix[r1In][p1In] -= 1;
                    usedMatrix[r1][p1Out] += 1;
                    alloc[b1][slotIdx(r1In, p1In)] -= 1;
                    alloc[b1][slotIdx(r1, p1Out)] += 1;
                  }
                }
                if (traded) break;
              }
              if (traded) break;
            }
            if (traded) break;
          }
          if (traded) break;
        }
      }

      if (!improved) break;
    }

    return { alloc, score: currentScore };
  };

  let bestAlloc = boardMeta.map(() => new Array<number>(RP).fill(0));
  let bestScore = evalTotals(createEmptyAdded());

  if (totalInventoryComponents > 0 && activeIndices.length > 0) {
    // Seed from unrefined optimal allocation (0 refinements — guarantees refinedScore >= unrefinedScore)
    const unrefinedBoardByName = new Map(unrefinedResult.boards.map((b) => [b.name, b]));
    const unrefinedSeed = boardMeta.map((bm) => {
      const row = new Array<number>(RP).fill(0);
      const ub = unrefinedBoardByName.get(bm.name);
      if (ub) {
        for (const pg of ub.poolGroups) {
          const pIdx = MOUNT_DAMAGE_POOLS.findIndex((p) => p.key === pg.poolKey);
          if (pIdx === -1) continue;
          for (const rar of pg.byRarity) {
            const rIdx = COMPONENT_RARITIES.findIndex((r) => r.key === rar.rarityKey);
            if (rIdx !== -1) {
              row[slotIdx(rIdx, pIdx)] += rar.count;
            }
          }
        }
      }
      return row;
    });

    const solveForMask = (mask: boolean[]) => {
      const candidateStarts: number[][][] = [unrefinedSeed.map((row) => [...row])];

      // 1. Greedy (direct + lookahead)
      for (const lookahead of [false, true]) {
        const alloc = boardMeta.map(() => new Array<number>(RP).fill(0));
        const usedMatrix: number[][] = Array.from({ length: R }, () => new Array<number>(P).fill(0));
        const usedRarity = new Array<number>(R).fill(0);
        const usedSlots = new Array<number>(boardMeta.length).fill(0);
        const added = createEmptyAdded();
        const refRef = { val: 0 };
        fillRefinedGreedily(alloc, usedMatrix, usedRarity, usedSlots, added, refRef, mask, lookahead);
        candidateStarts.push(alloc);
      }

      // 2. Incremental greedy refinement path from unrefinedSeed (up to maxRef)
      if (maxRef !== null && maxRef > 0) {
        const stepAlloc = unrefinedSeed.map((row) => [...row]);
        const stepUsedMatrix: number[][] = Array.from({ length: R }, () => new Array<number>(P).fill(0));
        const stepUsedRarity = new Array<number>(R).fill(0);
        const stepUsedSlots = new Array<number>(boardMeta.length).fill(0);
        for (const bi of activeIndices) {
          for (let rIdx = 0; rIdx < R; rIdx++) {
            for (const pIdx of eligiblePoolIndices) {
              const cnt = stepAlloc[bi][slotIdx(rIdx, pIdx)];
              if (cnt > 0) {
                stepUsedMatrix[rIdx][pIdx] += cnt;
                stepUsedRarity[rIdx] += cnt;
                stepUsedSlots[bi] += cnt;
              }
            }
          }
        }
        const stepAdded = computeAddedFromMatrix(stepAlloc);
        let stepRefUsed = 0;
        const maxSteps = Math.min(maxRef, totalInventoryComponents);

        for (let k = 0; k < maxSteps; k++) {
          let bestMoveScore = evalTotals(stepAdded);
          let moveAction:
            | { type: 'insert'; bi: number; r: number; p: number; dRef: number }
            | { type: 'replace'; bi: number; rOut: number; pOut: number; rIn: number; pIn: number; dRef: number }
            | null = null;

          for (const bi of activeIndices) {
            const sync = boardMeta[bi].syncRate;
            if (stepUsedSlots[bi] < boardMeta[bi].capacity) {
              for (let r = 0; r < R; r++) {
                for (const p of eligiblePoolIndices) {
                  const dRef = addDeltaRef(r, p, stepUsedMatrix, stepUsedRarity, stepRefUsed, mask);
                  if (dRef === null) continue;
                  const pool = MOUNT_DAMAGE_POOLS[p];
                  const d = pool.values[r] * sync;
                  stepAdded[pool.key] += d;
                  const cand = evalTotals(stepAdded);
                  stepAdded[pool.key] -= d;
                  if (cand > bestMoveScore + 1e-11) {
                    bestMoveScore = cand;
                    moveAction = { type: 'insert', bi, r, p, dRef };
                  }
                }
              }
            }

            for (let rOut = 0; rOut < R; rOut++) {
              for (const pOut of eligiblePoolIndices) {
                if (stepAlloc[bi][slotIdx(rOut, pOut)] === 0) continue;
                const outPool = MOUNT_DAMAGE_POOLS[pOut];
                const dOut = outPool.values[rOut] * sync;
                for (let rIn = 0; rIn < R; rIn++) {
                  for (const pIn of eligiblePoolIndices) {
                    if (rIn === rOut && pIn === pOut) continue;
                    const dRef = replaceDeltaRef(
                      rOut,
                      pOut,
                      rIn,
                      pIn,
                      stepUsedMatrix,
                      stepUsedRarity,
                      stepRefUsed,
                      mask
                    );
                    if (dRef === null) continue;
                    const inPool = MOUNT_DAMAGE_POOLS[pIn];
                    const dIn = inPool.values[rIn] * sync;
                    stepAdded[outPool.key] -= dOut;
                    stepAdded[inPool.key] += dIn;
                    const cand = evalTotals(stepAdded);
                    stepAdded[inPool.key] -= dIn;
                    stepAdded[outPool.key] += dOut;
                    if (cand > bestMoveScore + 1e-11) {
                      bestMoveScore = cand;
                      moveAction = { type: 'replace', bi, rOut, pOut, rIn, pIn, dRef };
                    }
                  }
                }
              }
            }
          }

          if (!moveAction) break;
          if (moveAction.type === 'insert') {
            const { bi, r, p, dRef } = moveAction;
            stepAlloc[bi][slotIdx(r, p)] += 1;
            stepUsedMatrix[r][p] += 1;
            stepUsedRarity[r] += 1;
            stepUsedSlots[bi] += 1;
            stepRefUsed += dRef;
            stepAdded[MOUNT_DAMAGE_POOLS[p].key] += MOUNT_DAMAGE_POOLS[p].values[r] * boardMeta[bi].syncRate;
          } else {
            const { bi, rOut, pOut, rIn, pIn, dRef } = moveAction;
            stepAlloc[bi][slotIdx(rOut, pOut)] -= 1;
            stepAlloc[bi][slotIdx(rIn, pIn)] += 1;
            stepUsedMatrix[rOut][pOut] -= 1;
            stepUsedMatrix[rIn][pIn] += 1;
            stepUsedRarity[rOut] -= 1;
            stepUsedRarity[rIn] += 1;
            stepRefUsed += dRef;
            stepAdded[MOUNT_DAMAGE_POOLS[pOut].key] -=
              MOUNT_DAMAGE_POOLS[pOut].values[rOut] * boardMeta[bi].syncRate;
            stepAdded[MOUNT_DAMAGE_POOLS[pIn].key] +=
              MOUNT_DAMAGE_POOLS[pIn].values[rIn] * boardMeta[bi].syncRate;
          }
          candidateStarts.push(stepAlloc.map((row) => [...row]));
        }
      }

      // 3. Threshold-flipping subsets
      const baseUsedMatrix: number[][] = Array.from({ length: R }, () => new Array<number>(P).fill(0));
      const baseUsedRarity = new Array<number>(R).fill(0);
      const baseUsedSlots = new Array<number>(boardMeta.length).fill(0);
      const baseAdded = createEmptyAdded();
      const baseSlotSyncs = getRemainingSlotSyncs(baseUsedSlots);
      const baseLog = safeLogScore(evalTotals(baseAdded));

      const flippablePoolIndices = eligiblePoolIndices
        .map((pIdx) => ({
          pIdx,
          ...evaluateRefinedPoolFlipPeak(
            pIdx,
            baseAdded,
            baseUsedMatrix,
            baseUsedRarity,
            0,
            baseSlotSyncs,
            baseLog,
            mask
          ),
        }))
        .filter((entry) => entry.avgGain > 1e-12 && entry.firstRIdx !== -1)
        .sort((a, b) => b.avgGain - a.avgGain)
        .map((entry) => entry.pIdx);

      if (flippablePoolIndices.length > 0) {
        const subsets: number[][] = [];
        const n = flippablePoolIndices.length;
        if (n <= 4) {
          for (let m = 0; m < 1 << n; m++) {
            const sub: number[] = [];
            for (let i = 0; i < n; i++) {
              if (m & (1 << i)) sub.push(flippablePoolIndices[i]);
            }
            subsets.push(sub);
          }
        } else {
          subsets.push([]);
          for (let i = 0; i < n; i++) subsets.push([flippablePoolIndices[i]]);
          for (let k = 2; k <= n; k++) subsets.push(flippablePoolIndices.slice(0, k));
        }

        for (const sub of subsets.slice(0, 24)) {
          const alloc = boardMeta.map(() => new Array<number>(RP).fill(0));
          const usedMatrix: number[][] = Array.from({ length: R }, () => new Array<number>(P).fill(0));
          const usedRarity = new Array<number>(R).fill(0);
          const usedSlots = new Array<number>(boardMeta.length).fill(0);
          const added = createEmptyAdded();
          const refRef = { val: 0 };
          let ok = true;

          for (const pIdx of sub) {
            const pool = MOUNT_DAMAGE_POOLS[pIdx];
            const threshold = getPoolThreshold(pool.key);
            while ((baseVals[pool.key] ?? 0) + added[pool.key] <= threshold + 1e-9) {
              const targetBi = activeIndices.find((bi) => usedSlots[bi] < boardMeta[bi].capacity);
              if (targetBi === undefined) {
                ok = false;
                break;
              }
              let chosenRIdx = -1;
              let chosenDRef = 0;
              for (let rIdx = 0; rIdx < R; rIdx++) {
                const dRef = addDeltaRef(rIdx, pIdx, usedMatrix, usedRarity, refRef.val, mask);
                if (dRef !== null && usedMatrix[rIdx][pIdx] < ownedMatrix[rIdx][pIdx]) {
                  chosenRIdx = rIdx;
                  chosenDRef = dRef;
                  break;
                }
              }
              if (chosenRIdx === -1) {
                for (let rIdx = 0; rIdx < R; rIdx++) {
                  const dRef = addDeltaRef(rIdx, pIdx, usedMatrix, usedRarity, refRef.val, mask);
                  if (dRef !== null) {
                    chosenRIdx = rIdx;
                    chosenDRef = dRef;
                    break;
                  }
                }
              }
              if (chosenRIdx === -1) {
                ok = false;
                break;
              }
              alloc[targetBi][slotIdx(chosenRIdx, pIdx)] += 1;
              usedMatrix[chosenRIdx][pIdx] += 1;
              usedRarity[chosenRIdx] += 1;
              usedSlots[targetBi] += 1;
              refRef.val += chosenDRef;
              added[pool.key] += pool.values[chosenRIdx] * boardMeta[targetBi].syncRate;
            }
            if (!ok) break;
          }

          if (ok) {
            const chosen = new Set(sub);
            const forbidden = new Set(flippablePoolIndices.filter((pIdx) => !chosen.has(pIdx)));
            fillRefinedGreedily(alloc, usedMatrix, usedRarity, usedSlots, added, refRef, mask, true, forbidden);
            candidateStarts.push(alloc);
          }
        }
      }

      const seen = new Set<string>();
      const polished: { alloc: number[][]; score: number }[] = [];
      for (const startAlloc of candidateStarts) {
        const key = startAlloc.map((row) => row.join(',')).join('|');
        if (seen.has(key)) continue;
        seen.add(key);

        polished.push(refineRefinedSolution(startAlloc, mask, false));
      }

      polished.sort((a, b) => b.score - a.score);
      let maskBest = polished[0] ?? { alloc: unrefinedSeed.map((r) => [...r]), score: evalTotals(createEmptyAdded()) };

      if (maxRef !== null && maxRef > 0) {
        for (const cand of polished.slice(0, 2)) {
          const traded = refineRefinedSolution(cand.alloc.map((r) => [...r]), mask, true);
          if (traded.score > maskBest.score + 1e-11) {
            maskBest = traded;
          }
        }
      }

      return maskBest;
    };

    // Guarantee monotonicity across subsets: an enabled rarity never forces a refinement
    // when locking any subset of enabled rarities achieves a higher score.
    const activeRefinableRarities = Array.from({ length: R }, (_, rIdx) => rIdx).filter(
      (rIdx) => refinableMask[rIdx] && totalByRarity[rIdx] > 0
    );

    const subMasksToEvaluate: boolean[][] = [];
    if (activeRefinableRarities.length === 0 || maxRef === 0) {
      subMasksToEvaluate.push(refinableMask);
    } else {
      const k = activeRefinableRarities.length;
      for (let m = 1; m < 1 << k; m++) {
        const subMask = new Array<boolean>(R).fill(false);
        for (let i = 0; i < k; i++) {
          if (m & (1 << i)) {
            subMask[activeRefinableRarities[i]] = true;
          }
        }
        subMasksToEvaluate.push(subMask);
      }
    }

    for (const subMask of subMasksToEvaluate) {
      const res = solveForMask(subMask);
      if (res.score > bestScore + 1e-11) {
        bestAlloc = res.alloc;
        bestScore = res.score;
      }
    }

    // Final polish under the full requested mask in case remaining unlocked rarities add more value
    const finalPolished = refineRefinedSolution(bestAlloc.map((row) => [...row]), refinableMask, true);
    if (finalPolished.score > bestScore + 1e-11) {
      bestAlloc = finalPolished.alloc;
      bestScore = finalPolished.score;
    }
  }

  // Re-label interchangeable elemental pools (chilled/poisoned/weakened) to match owned inventory first
  // so we never recommend pointless elemental-to-elemental refinements when base values are >= 0 and uptimes match.
  const elementalKeys = ['chilled', 'poisoned', 'weakened'] as const;
  const elementalIndices = elementalKeys.map((k) => MOUNT_DAMAGE_POOLS.findIndex((p) => p.key === k));
  const elementalAllNonNegative = elementalKeys.every((k) => (baseVals[k] ?? 0) >= -1e-9);
  const elementalEqualUptime =
    chilledUptime > 0 &&
    Math.abs(chilledUptime - poisonedUptime) < 1e-9 &&
    Math.abs(chilledUptime - weakenedUptime) < 1e-9;

  if (elementalAllNonNegative && elementalEqualUptime && elementalIndices.every((idx) => idx !== -1)) {
    for (let rIdx = 0; rIdx < R; rIdx++) {
      // If rarity is locked (not refinable), bestAlloc already obeys ownedMatrix per elemental pool
      if (!refinableMask[rIdx]) continue;

      const elemSlots: number[] = [];
      for (const bi of activeIndices) {
        for (const eIdx of elementalIndices) {
          const cnt = bestAlloc[bi][slotIdx(rIdx, eIdx)];
          for (let c = 0; c < cnt; c++) {
            elemSlots.push(bi);
          }
          bestAlloc[bi][slotIdx(rIdx, eIdx)] = 0;
        }
      }

      if (elemSlots.length > 0) {
        const assignedPools: number[] = [];
        for (const eIdx of elementalIndices) {
          const keepCount = Math.min(ownedMatrix[rIdx][eIdx], elemSlots.length - assignedPools.length);
          for (let k = 0; k < keepCount; k++) {
            assignedPools.push(eIdx);
          }
        }
        while (assignedPools.length < elemSlots.length) {
          assignedPools.push(elementalIndices[0]);
        }

        for (let i = 0; i < elemSlots.length; i++) {
          bestAlloc[elemSlots[i]][slotIdx(rIdx, assignedPools[i])] += 1;
        }
      }
    }
  }

  // Compute target usage per rarity & pool, plus minimal refinement transitions from ownedMatrix
  const usedTargetMatrix: number[][] = Array.from({ length: R }, () => new Array<number>(P).fill(0));
  for (const bi of activeIndices) {
    for (let rIdx = 0; rIdx < R; rIdx++) {
      for (let pIdx = 0; pIdx < P; pIdx++) {
        usedTargetMatrix[rIdx][pIdx] += bestAlloc[bi][slotIdx(rIdx, pIdx)];
      }
    }
  }

  const refinements: RefinementStep[] = [];
  const remainingUnrefinedCounts: number[][] = Array.from({ length: R }, () =>
    new Array<number>(P).fill(0)
  );

  for (let rIdx = 0; rIdx < R; rIdx++) {
    const rar = COMPONENT_RARITIES[rIdx];
    const surplusByPool = new Array<number>(P).fill(0);
    const deficitByPool = new Array<number>(P).fill(0);

    for (let pIdx = 0; pIdx < P; pIdx++) {
      const owned = ownedMatrix[rIdx][pIdx];
      const used = usedTargetMatrix[rIdx][pIdx];
      if (owned > used) {
        surplusByPool[pIdx] = owned - used;
      } else if (used > owned) {
        deficitByPool[pIdx] = used - owned;
      }
    }

    let sIdx = 0;
    let dIdx = 0;
    while (sIdx < P && dIdx < P) {
      while (sIdx < P && surplusByPool[sIdx] === 0) sIdx++;
      while (dIdx < P && deficitByPool[dIdx] === 0) dIdx++;
      if (sIdx >= P || dIdx >= P) break;

      const move = Math.min(surplusByPool[sIdx], deficitByPool[dIdx]);
      const fromPool = MOUNT_DAMAGE_POOLS[sIdx];
      const toPool = MOUNT_DAMAGE_POOLS[dIdx];
      refinements.push({
        rarityKey: rar.key,
        rarityLabel: rar.label,
        fromPoolKey: fromPool.key,
        fromPoolLabel: fromPool.label,
        toPoolKey: toPool.key,
        toPoolLabel: toPool.label,
        count: move,
        fromUnitPct: fromPool.values[rIdx],
        toUnitPct: toPool.values[rIdx],
      });
      surplusByPool[sIdx] -= move;
      deficitByPool[dIdx] -= move;
    }

    for (let pIdx = 0; pIdx < P; pIdx++) {
      remainingUnrefinedCounts[rIdx][pIdx] = surplusByPool[pIdx];
    }
  }

  // Consolidate components by damage pool across boards sharing the same sync rate
  if (groupSameSyncByPool) {
    const refinedItemPoolKeys = new Array<string>(RP);
    const refinedItemRarityRanks = new Array<number>(RP);
    for (let rIdx = 0; rIdx < R; rIdx++) {
      for (let pIdx = 0; pIdx < P; pIdx++) {
        const idx = slotIdx(rIdx, pIdx);
        refinedItemPoolKeys[idx] = MOUNT_DAMAGE_POOLS[pIdx].key;
        refinedItemRarityRanks[idx] = rIdx;
      }
    }
    consolidateSameSyncBoards(bestAlloc, boardMeta, refinedItemPoolKeys, refinedItemRarityRanks);
  }

  // Build final structured output matching MountBoardOptimizationResult
  const totalAddedRaw: Record<string, number> = {};
  const totalAddedEffective: Record<string, number> = {};

  const boards: OptimizedMountBoard[] = boardMeta.map((b, bi) => {
    const row = bestAlloc[bi];
    const poolGroups: OptimizedPoolGroup[] = [];
    let usedSlots = 0;

    for (let pIdx = 0; pIdx < P; pIdx++) {
      const pool = MOUNT_DAMAGE_POOLS[pIdx];
      const byRarity: OptimizedPoolGroup['byRarity'] = [];
      let totalCount = 0;
      let rawPct = 0;

      for (let rIdx = 0; rIdx < R; rIdx++) {
        const cnt = row[slotIdx(rIdx, pIdx)];
        if (cnt <= 0) continue;
        const rar = COMPONENT_RARITIES[rIdx];
        const unitPct = pool.values[rIdx];
        usedSlots += cnt;
        totalCount += cnt;
        rawPct += cnt * unitPct;
        byRarity.push({
          rarityKey: rar.key,
          rarityLabel: rar.label,
          count: cnt,
          unitPct,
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

  const remainingInventory: RemainingInventoryRow[] = MOUNT_DAMAGE_POOLS.map((pool, pIdx) => {
    const counts: Record<ComponentRarityKey, number> = {
      red: 0,
      yellowPlus: 0,
      yellow: 0,
      purplePlus: 0,
      purple: 0,
    };
    let totalRemaining = 0;
    for (let rIdx = 0; rIdx < R; rIdx++) {
      const rem = remainingUnrefinedCounts[rIdx][pIdx];
      counts[COMPONENT_RARITIES[rIdx].key] = rem;
      totalRemaining += rem;
    }
    return {
      poolKey: pool.key,
      poolLabel: pool.label,
      counts,
      totalRemaining,
    };
  });

  const totalRefinements = refinements.reduce((acc, r) => acc + r.count, 0);

  return {
    baselineScore: unrefinedResult.baselineScore,
    importedResultScore: unrefinedResult.importedResultScore,
    unrefinedScore: unrefinedResult.optimizedScore,
    optimizedScore,
    totalSlotsCapacity: unrefinedResult.totalSlotsCapacity,
    totalEnabledCapacity: unrefinedResult.totalEnabledCapacity,
    totalSlotsUsed: boards.reduce((acc, b) => acc + b.usedSlots, 0),
    totalInventoryComponents,
    totalRefinements,
    maxRefinements: maxRef,
    refinableRarities,
    refinements,
    boards,
    projectedPools,
    remainingInventory,
  };
}
