export interface SioEngine {
  codec: {
    f: (config: Record<string, unknown>) => Promise<string>;
    O: (rawCode: string, silent?: boolean) => Promise<Record<string, unknown>>;
    Y: (config: Record<string, unknown>) => string;
    j: (jsonStr: string, silent?: boolean) => Record<string, unknown>;
  };
  calc: {
    J: (config: Record<string, unknown>) => {
      stats: Record<string, number | undefined>;
      damageFactor: number;
      ceDamage: number;
      atk: number;
      relicCores: number;
      multiplier: number;
    };
  };
  mountsCalc: {
    C: (input: { mounts: Record<string, unknown> }) => Record<string, number>;
    Q: (active: boolean, rarity: string, stars: number, limitBoost?: number) => number;
    L: (mounts: Record<string, unknown>) => number;
  };
  defaults: {
    f: Record<string, unknown>;
  };
  consts: {
    PUZZLE_STATS: string[];
    MOUNT_RARITY: Record<string, string>;
    SYNC_RATES: Record<string, number[]>;
  };
  db: {
    DATABASE: {
      mounts: Record<
        string,
        {
          rarity?: string;
          lines?: Record<string, Record<string, number>>;
          damage?: Record<string, number>;
        }
      >;
    };
  };
}

export function getSioEngine(): SioEngine;
