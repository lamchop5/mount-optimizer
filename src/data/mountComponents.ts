import type { ProfileAnalysis } from '../types';

export type ComponentRarityKey = 'red' | 'yellowPlus' | 'yellow' | 'purplePlus' | 'purple';

export type ComponentInventoryMap = Record<string, Record<ComponentRarityKey, number>>;

export interface RarityDef {
  key: ComponentRarityKey;
  label: string;
  tierName: string;
  textClass: string;
}

export const RARITY_TEXT_CLASS: Record<ComponentRarityKey, string> = {
  red: 'text-rose-600 dark:text-rose-400',
  yellowPlus: 'text-orange-600 dark:text-orange-400',
  yellow: 'text-yellow-600 dark:text-yellow-300',
  purplePlus: 'text-fuchsia-600 dark:text-fuchsia-300',
  purple: 'text-indigo-700 dark:text-indigo-400',
};

export const COMPONENT_RARITIES: RarityDef[] = [
  { key: 'red', label: 'Red', tierName: 'Legend', textClass: RARITY_TEXT_CLASS.red },
  { key: 'yellowPlus', label: 'Yellow+', tierName: 'Epic+', textClass: RARITY_TEXT_CLASS.yellowPlus },
  { key: 'yellow', label: 'Yellow', tierName: 'Epic', textClass: RARITY_TEXT_CLASS.yellow },
  { key: 'purplePlus', label: 'Purple+', tierName: 'Excellent+', textClass: RARITY_TEXT_CLASS.purplePlus },
  { key: 'purple', label: 'Purple', tierName: 'Excellent', textClass: RARITY_TEXT_CLASS.purple },
];

export interface PoolDef {
  key: string;
  label: string;
  /** Stat % per component for [red, yellowPlus, yellow, purplePlus, purple] */
  values: [number, number, number, number, number];
}

export const MOUNT_DAMAGE_POOLS: PoolDef[] = [
  { key: 'critDamage', label: 'Crit Damage', values: [33, 28, 22, 18, 15] },
  { key: 'skillDamage', label: 'Skill Damage', values: [42, 35, 27, 23, 19] },
  { key: 'shieldDamage', label: 'Shield Damage', values: [21, 18, 14, 11, 9] },
  { key: 'laceration', label: 'Laceration', values: [8, 7, 6, 5, 4] },
  { key: 'damageBoss', label: 'Damage to Bosses', values: [5, 4, 3.5, 3, 2.5] },
  { key: 'chilled', label: 'Chilled', values: [42, 35, 27, 23, 19] },
  { key: 'poisoned', label: 'Poisoned', values: [42, 35, 27, 23, 19] },
  { key: 'weakened', label: 'Weakened', values: [42, 35, 27, 23, 19] },
];

export const MOUNT_BOARD_SLOTS: Record<string, number> = {
  'Electric Scooter': 14,
  'Tech Hoverboard': 18,
  Doomsteed: 24,
  'Netherflame Stalker': 24,
  'Ruinous Warskitter': 24,
};

export const UNIVERSAL_MODULE_SLOTS = 24;

export const MOUNT_SYNC_RATES: Record<string, number[]> = {
  Legend: [0.6, 0.65, 0.75, 0.92, 1.12, 1.32, 1.52, 1.75, 2.0],
  Excellent: [0.45, 0.48, 0.52, 0.57, 0.62, 0.69, 0.75, 0.82, 1.0],
  Better: [0.3, 0.32, 0.35, 0.4, 0.45, 0.52, 0.6, 0.7, 0.8],
};

export const MOUNT_LIMIT_BOOST_RATES = [0, 3, 7, 12, 17, 23, 29, 36, 44, 52, 61];

export const INVENTORY_STORAGE_KEY = 'sio_mount_component_inventory_v1';

export function createEmptyInventory(): ComponentInventoryMap {
  const initial: ComponentInventoryMap = {};
  for (const pool of MOUNT_DAMAGE_POOLS) {
    initial[pool.key] = {
      red: 0,
      yellowPlus: 0,
      yellow: 0,
      purplePlus: 0,
      purple: 0,
    };
  }
  return initial;
}

export function parseInventoryJson(raw: unknown): ComponentInventoryMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid inventory JSON: expected an object.');
  }

  const candidate =
    'inventory' in raw &&
    raw.inventory &&
    typeof raw.inventory === 'object' &&
    !Array.isArray(raw.inventory)
      ? (raw.inventory as Record<string, unknown>)
      : (raw as Record<string, unknown>);

  const base = createEmptyInventory();
  let matchedPool = false;

  for (const pool of MOUNT_DAMAGE_POOLS) {
    const savedPool = candidate[pool.key];
    if (!savedPool || typeof savedPool !== 'object' || Array.isArray(savedPool)) continue;
    matchedPool = true;
    const poolRecord = savedPool as Partial<Record<ComponentRarityKey, unknown>>;
    for (const r of COMPONENT_RARITIES) {
      const num = Number(poolRecord[r.key]);
      if (Number.isFinite(num) && num >= 0) {
        base[pool.key][r.key] = Math.min(999, Math.floor(num));
      }
    }
  }

  if (!matchedPool) {
    throw new Error(
      'Invalid inventory JSON: no recognized damage pool keys (e.g. critDamage, skillDamage) found.'
    );
  }

  return base;
}

export function loadSavedInventory(): ComponentInventoryMap {
  const base = createEmptyInventory();
  try {
    const raw = localStorage.getItem(INVENTORY_STORAGE_KEY);
    if (!raw) return base;
    return parseInventoryJson(JSON.parse(raw));
  } catch {
    return base;
  }
}

export function encodeInventoryParam(inventory: ComponentInventoryMap): string {
  return MOUNT_DAMAGE_POOLS.map((pool) => {
    const counts = inventory[pool.key];
    const vals = COMPONENT_RARITIES.map((r) => {
      const n = Number(counts?.[r.key] ?? 0);
      if (!Number.isFinite(n) || n <= 0) return 0;
      return Math.min(999, Math.floor(n));
    });
    if (vals.every((v) => v === 0)) return '0';
    return vals.join('.');
  }).join('-');
}

export function decodeInventoryParam(param: string): ComponentInventoryMap | null {
  const trimmed = param.trim();
  if (!trimmed) return null;

  const segments = trimmed.split('-');
  if (segments.length === 0 || segments.length > MOUNT_DAMAGE_POOLS.length) {
    return null;
  }

  const next = createEmptyInventory();
  for (let pIdx = 0; pIdx < segments.length; pIdx++) {
    const seg = segments[pIdx];
    const pool = MOUNT_DAMAGE_POOLS[pIdx];
    if (seg === '0') continue;

    const parts = seg.split('.');
    if (parts.length !== COMPONENT_RARITIES.length) {
      return null;
    }

    for (let rIdx = 0; rIdx < COMPONENT_RARITIES.length; rIdx++) {
      const part = parts[rIdx];
      if (!/^\d{1,3}$/.test(part)) {
        return null;
      }
      const num = parseInt(part, 10);
      next[pool.key][COMPONENT_RARITIES[rIdx].key] = Math.min(999, Math.max(0, num));
    }
  }

  return next;
}

export const INVENTORY_PROFILES_STORAGE_KEY = 'sio_mount_component_inventories_v1';

export interface InventoryProfile {
  id: string;
  name: string;
  inventory: ComponentInventoryMap;
}

export interface InventoryProfilesStore {
  activeId: string;
  profiles: InventoryProfile[];
}

export function countInventoryUnits(inventory: ComponentInventoryMap): number {
  let total = 0;
  for (const pool of MOUNT_DAMAGE_POOLS) {
    const counts = inventory[pool.key];
    if (!counts) continue;
    for (const r of COMPONENT_RARITIES) {
      total += Math.max(0, Math.floor(counts[r.key] ?? 0));
    }
  }
  return total;
}

export function createInventoryProfileId(prefix = 'inv'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createUniqueProfileName(existing: InventoryProfile[], baseName: string): string {
  const taken = new Set(existing.map((p) => p.name.trim().toLowerCase()));
  if (!taken.has(baseName.trim().toLowerCase())) {
    return baseName;
  }
  let idx = 2;
  while (taken.has(`${baseName} ${idx}`.toLowerCase())) {
    idx += 1;
  }
  return `${baseName} ${idx}`;
}

export function loadInventoryProfilesStore(): InventoryProfilesStore {
  const fallbackProfile: InventoryProfile = {
    id: 'default',
    name: 'My Inventory',
    inventory: loadSavedInventory(),
  };

  try {
    const raw = localStorage.getItem(INVENTORY_PROFILES_STORAGE_KEY);
    if (!raw) {
      return { activeId: fallbackProfile.id, profiles: [fallbackProfile] };
    }
    const parsed = JSON.parse(raw) as Partial<InventoryProfilesStore> | null;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.profiles)) {
      return { activeId: fallbackProfile.id, profiles: [fallbackProfile] };
    }

    const profiles: InventoryProfile[] = [];
    for (const entry of parsed.profiles) {
      if (!entry || typeof entry !== 'object') continue;
      const id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : createInventoryProfileId();
      const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim().slice(0, 40) : 'Inventory';
      let inv = createEmptyInventory();
      try {
        inv = parseInventoryJson(entry.inventory);
      } catch {
        inv = createEmptyInventory();
      }
      profiles.push({ id, name, inventory: inv });
    }

    if (profiles.length === 0) {
      return { activeId: fallbackProfile.id, profiles: [fallbackProfile] };
    }

    const activeId =
      typeof parsed.activeId === 'string' && profiles.some((p) => p.id === parsed.activeId)
        ? parsed.activeId
        : profiles[0].id;

    return { activeId, profiles };
  } catch {
    return { activeId: fallbackProfile.id, profiles: [fallbackProfile] };
  }
}

export function applySharedInventoryToStore(
  store: InventoryProfilesStore,
  sharedInventory: ComponentInventoryMap,
  sharedName?: string | null
): InventoryProfilesStore {
  const encodedTarget = encodeInventoryParam(sharedInventory);
  const cleanedName = sharedName?.trim().slice(0, 40) ?? '';
  const baseName =
    cleanedName && cleanedName.toLowerCase() !== 'my inventory'
      ? cleanedName
      : 'Shared Inventory';

  const existingSharedMatch = store.profiles.find(
    (p) =>
      p.id.startsWith('shared_') &&
      encodeInventoryParam(p.inventory) === encodedTarget
  );
  if (existingSharedMatch) {
    return {
      ...store,
      activeId: existingSharedMatch.id,
    };
  }

  const sharedProfile: InventoryProfile = {
    id: createInventoryProfileId('shared'),
    name: createUniqueProfileName(store.profiles, baseName),
    inventory: sharedInventory,
  };

  return {
    activeId: sharedProfile.id,
    profiles: [...store.profiles, sharedProfile],
  };
}

export function decomposeStatToComponents(
  poolKey: string,
  totalVal: number
): Record<ComponentRarityKey, number> | null {
  const pool = MOUNT_DAMAGE_POOLS.find((p) => p.key === poolKey);
  if (!pool || totalVal <= 0) return null;
  const vals = pool.values; // [red, y+, y, p+, p]

  let best: Record<ComponentRarityKey, number> | null = null;
  let minComps = 999;

  for (let r = Math.min(24, Math.floor(totalVal / vals[0] + 1e-4)); r >= 0; r--) {
    const remR = totalVal - r * vals[0];
    if (remR < -1e-4) continue;
    if (Math.abs(remR) < 1e-4) {
      if (r < minComps) {
        minComps = r;
        best = { red: r, yellowPlus: 0, yellow: 0, purplePlus: 0, purple: 0 };
      }
      break;
    }
    for (let yp = Math.min(24 - r, Math.floor(remR / vals[1] + 1e-4)); yp >= 0; yp--) {
      const remYp = remR - yp * vals[1];
      if (remYp < -1e-4) continue;
      if (Math.abs(remYp) < 1e-4) {
        if (r + yp < minComps) {
          minComps = r + yp;
          best = { red: r, yellowPlus: yp, yellow: 0, purplePlus: 0, purple: 0 };
        }
        break;
      }
      for (let y = Math.min(24 - r - yp, Math.floor(remYp / vals[2] + 1e-4)); y >= 0; y--) {
        const remY = remYp - y * vals[2];
        if (remY < -1e-4) continue;
        if (Math.abs(remY) < 1e-4) {
          if (r + yp + y < minComps) {
            minComps = r + yp + y;
            best = { red: r, yellowPlus: yp, yellow: y, purplePlus: 0, purple: 0 };
          }
          break;
        }
        for (let pp = Math.min(24 - r - yp - y, Math.floor(remY / vals[3] + 1e-4)); pp >= 0; pp--) {
          const remPp = remY - pp * vals[3];
          if (remPp < -1e-4) continue;
          if (Math.abs(remPp) < 1e-4) {
            if (r + yp + y + pp < minComps) {
              minComps = r + yp + y + pp;
              best = { red: r, yellowPlus: yp, yellow: y, purplePlus: pp, purple: 0 };
            }
            break;
          }
          for (let p = Math.min(24 - r - yp - y - pp, Math.floor(remPp / vals[4] + 1e-4)); p >= 0; p--) {
            const remP = remPp - p * vals[4];
            if (Math.abs(remP) < 1e-4) {
              const total = r + yp + y + pp + p;
              if (total < minComps) {
                minComps = total;
                best = { red: r, yellowPlus: yp, yellow: y, purplePlus: pp, purple: p };
              }
            }
          }
        }
      }
    }
  }

  // Fallback: greedy approximation if not an exact match
  if (!best && totalVal > 0) {
    let rem = totalVal;
    const approx: Record<ComponentRarityKey, number> = {
      red: 0,
      yellowPlus: 0,
      yellow: 0,
      purplePlus: 0,
      purple: 0,
    };
    const rarKeys: ComponentRarityKey[] = ['red', 'yellowPlus', 'yellow', 'purplePlus', 'purple'];
    for (let i = 0; i < vals.length; i++) {
      const cnt = Math.floor(rem / vals[i] + 1e-4);
      if (cnt > 0) {
        approx[rarKeys[i]] = cnt;
        rem -= cnt * vals[i];
      }
    }
    best = approx;
  }

  return best;
}

export function extractComponentsFromAnalysis(analysis: ProfileAnalysis): {
  inventory: ComponentInventoryMap;
  totalCount: number;
  byMount: Record<string, number>;
} {
  const inv = createEmptyInventory();
  let totalCount = 0;
  const byMount: Record<string, number> = {};

  for (const m of analysis.mounts) {
    let mCount = 0;
    for (const [k, v] of Object.entries(m.entered_stats)) {
      if (v <= 0) continue;
      const dec = decomposeStatToComponents(k, v);
      if (dec) {
        for (const [rKey, c] of Object.entries(dec)) {
          inv[k][rKey as ComponentRarityKey] += c;
          mCount += c;
          totalCount += c;
        }
      }
    }
    byMount[m.name] = mCount;
  }

  if (analysis.universal_module?.entered_stats) {
    let umCount = 0;
    for (const [k, v] of Object.entries(analysis.universal_module.entered_stats)) {
      if (v <= 0) continue;
      const dec = decomposeStatToComponents(k, v);
      if (dec) {
        for (const [rKey, c] of Object.entries(dec)) {
          inv[k][rKey as ComponentRarityKey] += c;
          umCount += c;
          totalCount += c;
        }
      }
    }
    byMount['Universal Module'] = umCount;
  }

  return { inventory: inv, totalCount, byMount };
}

