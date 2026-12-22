import { getSioEngine } from '../lib/sioEngineBundle';
import type {
  BaseMultiplierSnapshot,
  ProfileAnalysis,
  ProfileDamagePoolRow,
  ProfileMountStats,
} from '../types';
import { computeBaseMultiplierFromValues, type OptimizedMountBoard } from './mountOptimizer';

const BASE_URL = 'https://sio-tools.exp0.dev';
const API_URL = 'https://sio-api.exp0.dev';

const RESULT_DAMAGE_POOLS: ReadonlyArray<readonly [string, string]> = [
  ['critRate', 'Crit Rate'],
  ['critDamage', 'Crit Damage'],
  ['skillDamage', 'Skill Damage'],
  ['shieldDamage', 'Shield Damage'],
  ['laceration', 'Laceration'],
  ['divineFire', 'Divine Fire'],
  ['damageBoss', 'Damage to Bosses'],
  ['chilled', 'Chilled'],
  ['poisoned', 'Poisoned'],
  ['weakened', 'Weakened'],
];

function slugifyMount(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function roundNum(val: number | null | undefined): number {
  if (val == null || !Number.isFinite(val)) return 0;
  return Math.round(val * 10000) / 10000;
}

function extractRawFromExpandedUrl(fullUrl: string): string {
  try {
    const parsed = new URL(fullUrl);
    const raw = parsed.searchParams.get('raw');
    if (raw) return raw;
    if (parsed.hash && parsed.hash.includes('raw=')) {
      const fragQs = new URLSearchParams(parsed.hash.replace(/^[?#]+/, ''));
      const fragRaw = fragQs.get('raw');
      if (fragRaw) return fragRaw;
    }
  } catch {
    // Fall through to string split
  }
  if (fullUrl.includes('raw=')) {
    const tail = fullUrl.split('raw=').pop() ?? '';
    return tail.split('&')[0].split('#')[0];
  }
  throw new Error(`Expanded URL did not contain raw profile data: ${fullUrl}`);
}

async function expandShortCodeClient(code: string): Promise<string> {
  const trimmed = code.trim();
  let fullUrl = '';

  if (trimmed.startsWith('~')) {
    const slug = trimmed.slice(1);
    const res = await fetch(`${API_URL}/dagd/coshorten/${encodeURIComponent(slug)}`);
    if (!res.ok) {
      throw new Error(`Failed to expand da.gd share code "${trimmed}" (${res.status})`);
    }
    fullUrl = (await res.text()).trim();
  } else if (trimmed.startsWith('_')) {
    const slug = trimmed.slice(1);
    const res = await fetch(
      `${API_URL}/ulvis/API/read/get.php?id=${encodeURIComponent(slug)}&type=json`
    );
    if (!res.ok) {
      throw new Error(`Failed to expand ulvis share code "${trimmed}" (${res.status})`);
    }
    const payload = (await res.json()) as {
      success?: boolean;
      data?: { full?: string };
    };
    if (!payload?.success || !payload?.data?.full) {
      throw new Error(`Invalid ulvis share code: ${trimmed}`);
    }
    fullUrl = payload.data.full;
  } else {
    const res = await fetch(
      `${API_URL}/isgd/forward.php?format=json&shorturl=${encodeURIComponent(
        `https://is.gd/${trimmed}`
      )}`
    );
    if (!res.ok) {
      throw new Error(`Failed to expand is.gd share code "${trimmed}" (${res.status})`);
    }
    const payload = (await res.json()) as {
      url?: string;
      errormessage?: string;
    };
    if (!payload?.url) {
      throw new Error(payload?.errormessage || 'Invalid or expired is.gd share code');
    }
    fullUrl = payload.url;
  }

  return extractRawFromExpandedUrl(fullUrl);
}

async function resolveProfileRawCodeClient(
  profileInput: string
): Promise<{ resolvedVia: string; rawCode: string }> {
  const s = profileInput.trim();
  if (!s) {
    throw new Error('Profile URL or code cannot be empty.');
  }

  if (s.startsWith('{')) {
    return { resolvedVia: 'json', rawCode: s };
  }

  if (s.startsWith('http://') || s.startsWith('https://')) {
    let parsed: URL;
    try {
      parsed = new URL(s);
    } catch {
      throw new Error('Invalid profile URL format.');
    }

    const host = parsed.hostname.toLowerCase();
    const rawParam = parsed.searchParams.get('raw');
    if (rawParam) {
      return { resolvedVia: 'raw_url', rawCode: rawParam };
    }

    const codeParam = parsed.searchParams.get('code');
    if (codeParam) {
      return {
        resolvedVia: 'short_code',
        rawCode: await expandShortCodeClient(codeParam),
      };
    }

    if (parsed.hash && parsed.hash.includes('raw=')) {
      const fragQs = new URLSearchParams(parsed.hash.replace(/^[?#]+/, ''));
      const fragRaw = fragQs.get('raw');
      if (fragRaw) {
        return { resolvedVia: 'raw_url', rawCode: fragRaw };
      }
    }

    const pathSlug = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (host.includes('is.gd') && pathSlug) {
      return {
        resolvedVia: 'is_gd',
        rawCode: await expandShortCodeClient(pathSlug),
      };
    }
    if (host.includes('da.gd') && pathSlug) {
      return {
        resolvedVia: 'da_gd',
        rawCode: await expandShortCodeClient('~' + pathSlug),
      };
    }
    if (host.includes('ulvis.net') && pathSlug) {
      return {
        resolvedVia: 'ulvis',
        rawCode: await expandShortCodeClient('_' + pathSlug),
      };
    }

    throw new Error('URL does not contain a ?code= or ?raw= profile parameter.');
  }

  if (s.startsWith('XQAA') || s.length > 40) {
    return { resolvedVia: 'raw_string', rawCode: s };
  }

  return {
    resolvedVia: 'short_code',
    rawCode: await expandShortCodeClient(s),
  };
}

function buildBaseMultiplierSnapshot(
  damagePools: ProfileDamagePoolRow[],
  valueField: 'adjusted_mount_only' | 'adjusted_with_universal_module'
): BaseMultiplierSnapshot {
  const values: Record<string, number> = {};
  let dfUptimePct = 100;
  for (const row of damagePools) {
    values[row.key] = row[valueField];
    if (row.key === 'divineFire' && row.uptime_pct != null) {
      dfUptimePct = row.uptime_pct;
    }
  }
  return computeBaseMultiplierFromValues(values, dfUptimePct);
}

export async function analyzeProfileClient(
  profileInput: string,
  options: { includeUniversalModule?: boolean } = {}
): Promise<ProfileAnalysis> {
  const includeUniversalModule = options.includeUniversalModule !== false;
  const trimmed = profileInput.trim();
  if (!trimmed) {
    throw new Error('Please supply a sio-tools.exp0.dev profile URL or share code.');
  }
  if (trimmed.length > 16000) {
    throw new Error('Profile URL is too long.');
  }

  const { resolvedVia, rawCode } = await resolveProfileRawCodeClient(trimmed);
  const { codec, calc, mountsCalc, consts, db } = getSioEngine();

  let config: Record<string, unknown>;
  if (rawCode.trim().startsWith('{')) {
    config = JSON.parse(rawCode) as Record<string, unknown>;
  } else {
    config = await codec.O(rawCode.trim(), true);
  }

  const withMounts = calc.J(config);

  // Zero per-mount puzzle stats to verify Result parity
  const cfgNoMountStats = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
  const mountsObjNoStats = cfgNoMountStats.mounts as
    | { data?: Record<string, { stats?: Record<string, number> }>; universalModule?: { stats?: Record<string, number> } }
    | undefined;
  if (mountsObjNoStats?.data) {
    for (const mName of Object.keys(mountsObjNoStats.data)) {
      if (mountsObjNoStats.data[mName]) {
        mountsObjNoStats.data[mName].stats = {};
      }
    }
  }
  const withoutPerMountStats = calc.J(cfgNoMountStats);

  const cfgNoMountOrModuleStats = JSON.parse(JSON.stringify(cfgNoMountStats)) as Record<
    string,
    unknown
  >;
  const mountsObjNoMod = cfgNoMountOrModuleStats.mounts as
    | { universalModule?: { stats?: Record<string, number> } }
    | undefined;
  if (mountsObjNoMod?.universalModule) {
    mountsObjNoMod.universalModule.stats = {};
  }
  const withoutPerMountAndModuleStats = calc.J(cfgNoMountOrModuleStats);

  const puzzleKeys = consts.PUZZLE_STATS ?? [];
  const mountOrder = Object.keys(db.DATABASE?.mounts ?? {});
  const mountsInput = (config.mounts as {
    active?: string | null;
    data?: Record<
      string,
      {
        enabled?: boolean;
        stars?: number;
        limitBoost?: number;
        stats?: Record<string, number>;
      }
    >;
    universalModule?: {
      level?: number;
      stats?: Record<string, number>;
    };
  }) ?? { data: {} };

  const mountRawSums: Record<string, number> = {};
  const mountEffectiveSums: Record<string, number> = {};

  const mountDetails: ProfileMountStats[] = mountOrder.map((name) => {
    const entry = mountsInput.data?.[name] ?? {};
    const dbMount = db.DATABASE.mounts[name] ?? {};
    const rarity = dbMount.rarity || 'Unknown';
    const enabled = Boolean(entry.enabled);
    const active = mountsInput.active === name;
    const stars = Number(entry.stars || 0);
    const limitBoost = Number(entry.limitBoost || 0);
    const syncRate = enabled ? mountsCalc.Q(active, rarity, stars, limitBoost) : 0;

    const rawStats = entry.stats ?? {};
    const enteredStats: Record<string, number> = {};
    const effectiveStats: Record<string, number> = {};

    for (const k of puzzleKeys) {
      const val = Number(rawStats[k] || 0);
      if (val !== 0) {
        enteredStats[k] = val;
        if (enabled) {
          mountRawSums[k] = roundNum((mountRawSums[k] ?? 0) + val);
        }
        if (enabled && syncRate > 0) {
          const eff = roundNum(val * syncRate);
          effectiveStats[k] = eff;
          mountEffectiveSums[k] = roundNum((mountEffectiveSums[k] ?? 0) + eff);
        }
      }
    }

    return {
      name,
      slug: slugifyMount(name),
      rarity,
      enabled,
      active,
      stars,
      limit_boost: limitBoost,
      sync_rate: syncRate,
      sync_rate_pct: Math.round(syncRate * 10000) / 100,
      entered_stats: enteredStats,
      effective_stats: effectiveStats,
      has_stats_entered: Object.values(enteredStats).some((v) => v !== 0),
    };
  });

  const um = mountsInput.universalModule ?? {};
  const umLevel = Number(um.level || 0);
  const umEntered: Record<string, number> = {};
  const umEffective: Record<string, number> = {};
  for (const k of puzzleKeys) {
    const val = Number(um.stats?.[k] || 0);
    if (val !== 0) {
      umEntered[k] = val;
      if (umLevel > 0) {
        umEffective[k] = val;
      }
    }
  }

  const resultStats = withMounts.stats ?? {};
  const withoutMountStats = withoutPerMountStats.stats ?? {};
  const withoutMountAndModStats = withoutPerMountAndModuleStats.stats ?? {};

  const damagePools: ProfileDamagePoolRow[] = RESULT_DAMAGE_POOLS.map(([key, label]) => {
    const rawResultVal = Number(resultStats[key] ?? 0);
    const displayedResultVal = key === 'critDamage' ? Math.max(200, rawResultVal) : rawResultVal;
    const mountSub = Number(mountEffectiveSums[key] ?? 0);
    const mountRawEntered = Number(mountRawSums[key] ?? 0);
    const umSub = Number(umEffective[key] ?? 0);

    const subtractedMountOnly = roundNum(rawResultVal - mountSub);
    const subtractedWithModule = roundNum(rawResultVal - mountSub - umSub);
    const selectedSubtracted = includeUniversalModule ? subtractedWithModule : subtractedMountOnly;
    const verifiedNoMounts = Number(
      (includeUniversalModule ? withoutMountAndModStats : withoutMountStats)[key] ?? 0
    );

    const row: ProfileDamagePoolRow = {
      key,
      label,
      result_value: roundNum(rawResultVal),
      displayed_result_value: roundNum(displayedResultVal),
      mount_raw_entered_sum: roundNum(mountRawEntered),
      mount_effective_subtracted: roundNum(mountSub),
      universal_module_value: roundNum(umSub),
      adjusted_value: selectedSubtracted,
      adjusted_mount_only: subtractedMountOnly,
      adjusted_with_universal_module: subtractedWithModule,
      verified_recalculated_value: roundNum(verifiedNoMounts),
    };

    const uptimeVal = resultStats[`${key}Uptime`];
    if (uptimeVal != null) {
      row.uptime_pct = roundNum(Number(uptimeVal) * 100);
    }
    const fluxVal = resultStats[`${key}Flux`];
    if (fluxVal != null) {
      row.flux = roundNum(Number(fluxVal));
    }

    return row;
  });

  const baseMultiplierMountOnly = buildBaseMultiplierSnapshot(damagePools, 'adjusted_mount_only');
  const baseMultiplierWithModule = buildBaseMultiplierSnapshot(
    damagePools,
    'adjusted_with_universal_module'
  );
  const selectedBaseMultiplier = includeUniversalModule
    ? baseMultiplierWithModule
    : baseMultiplierMountOnly;

  const meta = (config.meta as {
    mainHero?: string | null;
    gameMode?: string | null;
    synergy?: boolean | null;
    synergyLevel?: number | null;
  }) ?? {};

  return {
    source: BASE_URL,
    analyzed_at: new Date().toISOString(),
    profile_input: trimmed.length <= 180 ? trimmed : `${trimmed.slice(0, 180)}...`,
    resolved_via: resolvedVia,
    include_universal_module: includeUniversalModule,
    profile_meta: {
      main_hero: meta.mainHero ?? null,
      game_mode: meta.gameMode ?? null,
      synergy: meta.synergy ?? null,
      synergy_level: meta.synergyLevel ?? null,
      active_mount: mountsInput.active ?? null,
      exposed_damage: roundNum(Number(resultStats.exposedDamage ?? 0)),
    },
    base_multiplier: {
      ...selectedBaseMultiplier,
      mount_only: baseMultiplierMountOnly,
      with_universal_module: baseMultiplierWithModule,
    },
    damage_pools: damagePools,
    mounts: mountDetails,
    universal_module: {
      level: umLevel,
      sync_rate: umLevel > 0 ? 1 : 0,
      sync_rate_pct: umLevel > 0 ? 100 : 0,
      entered_stats: umEntered,
      effective_stats: umEffective,
    },
    sio_multiplier_score:
      typeof withMounts.multiplier === 'number' && Number.isFinite(withMounts.multiplier)
        ? withMounts.multiplier
        : null,
    sio_baseline_multiplier_score:
      typeof withoutPerMountAndModuleStats.multiplier === 'number' &&
      Number.isFinite(withoutPerMountAndModuleStats.multiplier)
        ? withoutPerMountAndModuleStats.multiplier
        : null,
    raw_config: config,
  };
}

function csvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function profileAnalysisToCsv(
  analysis: ProfileAnalysis,
  baseMultiplierOverride?: BaseMultiplierSnapshot | null
): string {
  const lines: string[] = [
    [
      'Section',
      'Name',
      'Result (%)',
      'Mount Raw Entered (%)',
      'Mount Effective Subtracted (%)',
      'Universal Module (%)',
      'Adjusted Result (%)',
      'Details',
    ].join(','),
  ];

  for (const p of analysis.damage_pools) {
    lines.push(
      [
        'Damage Pool',
        csvCell(p.label),
        p.result_value,
        p.mount_raw_entered_sum,
        p.mount_effective_subtracted,
        p.universal_module_value,
        p.adjusted_with_universal_module,
        csvCell(`key=${p.key}`),
      ].join(',')
    );
  }

  for (const m of analysis.mounts) {
    const entered = Object.entries(m.entered_stats)
      .map(([k, v]) => `${k}: ${v}%`)
      .join('; ');
    const effective = Object.entries(m.effective_stats)
      .map(([k, v]) => `${k}: ${v}%`)
      .join('; ');
    lines.push(
      [
        'Mount Stats',
        csvCell(m.name),
        '',
        csvCell(entered || '0'),
        csvCell(effective || '0'),
        '',
        '',
        csvCell(
          `enabled=${m.enabled}; active=${m.active}; stars=${m.stars}; sync=${m.sync_rate_pct}%`
        ),
      ].join(',')
    );
  }

  const bm = baseMultiplierOverride ?? analysis.base_multiplier;
  if (bm) {
    const el = bm.factors.elemental;
    const ld = bm.factors.laceration_and_divine_fire;
    lines.push(
      [
        'Base Multiplier Score',
        'Total Score',
        '',
        '',
        '',
        '',
        bm.score,
        csvCell(
          `Elemental=${el.combined_pool_pct}% (${el.factor}x); Lac+DivineFire=${ld.combined_pool_pct}% (${ld.factor}x)`
        ),
      ].join(',')
    );
  }

  return lines.join('\n');
}

export async function generateSampleProfileUrlClient(): Promise<{ raw: string; url: string }> {
  const { codec, defaults } = getSioEngine();
  const sample = JSON.parse(JSON.stringify(defaults.f)) as Record<string, unknown>;
  sample.mounts = {
    active: 'Doomsteed',
    data: {
      Doomsteed: {
        enabled: true,
        stars: 8,
        limitBoost: 0,
        stats: { critDamage: 33, skillDamage: 42, poisoned: 42, damageBoss: 5 },
      },
      'Ruinous Warskitter': {
        enabled: true,
        stars: 8,
        limitBoost: 2,
        stats: { skillDamage: 42, shieldDamage: 21, laceration: 8 },
      },
      'Netherflame Stalker': {
        enabled: true,
        stars: 5,
        limitBoost: 0,
        stats: { chilled: 35, critDamage: 28 },
      },
    },
    universalModule: {
      level: 4,
      stats: { critDamage: 15, skillDamage: 19 },
    },
  };
  const raw = await codec.f(sample);
  return { raw, url: `${BASE_URL}/?raw=${raw}` };
}

const MOUNT_STAT_KEYS = [
  'critDamage',
  'skillDamage',
  'shieldDamage',
  'laceration',
  'damageBoss',
  'chilled',
  'poisoned',
  'weakened',
] as const;

const SIO_SI_UNITS: ReadonlyArray<{ value: number; symbol: string }> = [
  { value: 1e30, symbol: 'N' },
  { value: 1e27, symbol: 'O' },
  { value: 1e24, symbol: 'Sp' },
  { value: 1e21, symbol: 'Sx' },
  { value: 1e18, symbol: 'Qi' },
  { value: 1e15, symbol: 'Q' },
  { value: 1e12, symbol: 'T' },
  { value: 1e9, symbol: 'B' },
  { value: 1e6, symbol: 'M' },
  { value: 1e3, symbol: 'K' },
];

export function formatSioMultiplierScore(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—';
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs < 1e3) {
    return new Intl.NumberFormat('en-US', {
      useGrouping: true,
      maximumFractionDigits: 2,
    }).format(val);
  }
  for (const unit of SIO_SI_UNITS) {
    if (abs >= unit.value) {
      const scaled = val / unit.value;
      return (
        new Intl.NumberFormat('en-US', {
          useGrouping: false,
          maximumFractionDigits: 2,
        }).format(scaled) + unit.symbol
      );
    }
  }
  return String(val);
}

export function formatShortMultiplier(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs < 1e3) {
    return `${val.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}×`;
  }
  for (const unit of SIO_SI_UNITS) {
    if (abs >= unit.value) {
      const scaled = val / unit.value;
      return `${new Intl.NumberFormat('en-US', {
        useGrouping: false,
        maximumFractionDigits: 2,
      }).format(scaled)}${unit.symbol}×`;
    }
  }
  return `${val}×`;
}

function applyBoardsToConfig(
  analysis: ProfileAnalysis,
  boards: OptimizedMountBoard[]
): Record<string, unknown> {
  const { defaults } = getSioEngine();
  const baseConfig = analysis.raw_config ?? defaults.f;
  const cloned = JSON.parse(JSON.stringify(baseConfig)) as Record<string, unknown>;

  const existingMounts = (cloned.mounts as {
    active?: string | null;
    data?: Record<
      string,
      {
        enabled?: boolean;
        stars?: number;
        limitBoost?: number;
        stats?: Record<string, number>;
      }
    >;
    universalModule?: {
      level?: number;
      stats?: Record<string, number>;
    };
  }) ?? {};

  const nextData = { ...(existingMounts.data ?? {}) };
  const nextUniversal = { ...(existingMounts.universalModule ?? { level: 0, stats: {} }) };

  for (const board of boards) {
    const nextStats: Record<string, number> = {};
    for (const k of MOUNT_STAT_KEYS) {
      nextStats[k] = 0;
    }
    for (const pg of board.poolGroups) {
      nextStats[pg.poolKey] = pg.rawPct;
    }

    if (board.isUniversalModule) {
      nextUniversal.level = board.level ?? nextUniversal.level ?? 0;
      nextUniversal.stats = nextStats;
    } else {
      const prevEntry = nextData[board.name] ?? {};
      nextData[board.name] = {
        ...prevEntry,
        enabled: Boolean(prevEntry.enabled ?? board.enabled),
        stars: prevEntry.stars ?? board.stars,
        stats: nextStats,
      };
    }
  }

  cloned.mounts = {
    ...existingMounts,
    data: nextData,
    universalModule: nextUniversal,
  };

  return cloned;
}

export function computeSioMultiplierScoreForBoards(
  analysis: ProfileAnalysis,
  boards: OptimizedMountBoard[]
): number | null {
  if (!analysis.raw_config) return null;
  try {
    const { calc } = getSioEngine();
    const cloned = applyBoardsToConfig(analysis, boards);
    const computed = calc.J(cloned);
    return typeof computed?.multiplier === 'number' && Number.isFinite(computed.multiplier)
      ? computed.multiplier
      : null;
  } catch {
    return null;
  }
}

export async function buildOptimizedSioToolsUrl(
  analysis: ProfileAnalysis,
  boards: OptimizedMountBoard[]
): Promise<{ raw: string; url: string }> {
  const { codec } = getSioEngine();
  const cloned = applyBoardsToConfig(analysis, boards);
  const raw = await codec.f(cloned);
  return { raw, url: `${BASE_URL}/?raw=${raw}` };
}

const shortUrlCache = new Map<string, Promise<string>>();

export async function shortenSioToolsUrl(fullUrl: string): Promise<string> {
  const cached = shortUrlCache.get(fullUrl);
  if (cached) return cached;

  const request = (async () => {
    const res = await fetch(
      `${API_URL}/isgd/create.php?format=json&url=${encodeURIComponent(fullUrl)}`
    );
    if (!res.ok) {
      throw new Error(`Short link service returned ${res.status}`);
    }
    const payload = (await res.json()) as {
      shorturl?: string;
      errormessage?: string;
    };
    if (!payload?.shorturl) {
      throw new Error(payload?.errormessage || 'Unable to generate short link');
    }
    const parsed = new URL(payload.shorturl);
    const code = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (!code) {
      throw new Error('Short link service returned an empty code');
    }
    return `${BASE_URL}/?code=${code}`;
  })();

  shortUrlCache.set(fullUrl, request);
  try {
    return await request;
  } catch (err) {
    shortUrlCache.delete(fullUrl);
    throw err;
  }
}
