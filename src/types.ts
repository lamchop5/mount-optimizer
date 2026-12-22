export interface MountStarProgression {
  star: number;
  damage_multiplier: number | null;
  effective_damage: number | null;
  sync_rate: number | null;
  lines_limit: number | null;
  unlocked_lines: Record<string, number>;
  cumulative_lines: Record<string, number>;
  shards_needed: number | null;
  shards_cumulative: number | null;
  cores_needed: number | null;
  cores_cumulative: number | null;
  energy: number;
}

export interface MountSkillCharge {
  perSecond?: number[];
  drainSeconds?: number;
}

export interface ScrapedMount {
  name: string;
  slug: string;
  rarity: string;
  icon_url: string;
  fallback_icon_url: string;
  base_damage: number | null;
  energy_per_star: number;
  max_energy: number;
  total_shards_to_max: number | null;
  total_cores_to_max: number | null;
  skill_charge: MountSkillCharge;
  estimated_damage_warning: string | null;
  lines_by_slot: Record<string, Record<string, number>>;
  stars: MountStarProgression[];
}

export interface MountSystemConstants {
  rarities: string[];
  lines_limits_by_star: number[];
  energy_per_star_by_rarity: Record<string, number>;
  skill_charge_by_rarity: Record<string, MountSkillCharge>;
  limit_boost: {
    rates_pct: number[];
    shards_per_level: number[];
    shards_cumulative: number[];
  };
  universal_module: {
    cores_per_level: number[];
    cores_cumulative: number[];
    energy_thresholds: number[];
    rows_unlocked: number[];
    surge_max_stacks: number[];
    surge_per_stack_pct: number[];
  };
  puzzles: {
    rarities: string[];
    stats: string[];
    stat_values_by_rarity: Record<string, number[]>;
  };
  stat_labels: Record<string, string>;
}

export interface ScrapePayload {
  source: string;
  scraped_at: string;
  chunks_scanned: number;
  mount_count: number;
  mounts: ScrapedMount[];
  system_constants: MountSystemConstants;
}

export interface ProfileDamagePoolRow {
  key: string;
  label: string;
  result_value: number;
  displayed_result_value: number;
  mount_raw_entered_sum: number;
  mount_effective_subtracted: number;
  universal_module_value: number;
  adjusted_value: number;
  adjusted_mount_only: number;
  adjusted_with_universal_module: number;
  verified_recalculated_value: number;
  uptime_pct?: number;
  flux?: number;
}

export interface ProfileMountStats {
  name: string;
  slug: string;
  rarity: string;
  enabled: boolean;
  active: boolean;
  stars: number;
  limit_boost: number;
  sync_rate: number;
  sync_rate_pct: number;
  entered_stats: Record<string, number>;
  effective_stats: Record<string, number>;
  has_stats_entered: boolean;
}

export interface ProfileUniversalModule {
  level: number;
  sync_rate: number;
  sync_rate_pct: number;
  entered_stats: Record<string, number>;
  effective_stats: Record<string, number>;
}

export interface BaseMultiplierSnapshot {
  score: number;
  factors: {
    crit: {
      factor: number;
      crit_rate_pct: number;
      crit_damage_pct: number;
    };
    skill_damage: {
      factor: number;
      pool_pct: number;
    };
    shield_damage: {
      factor: number;
      pool_pct: number;
    };
    laceration_and_divine_fire: {
      factor: number;
      laceration_pct: number;
      divine_fire_pct: number;
      divine_fire_uptime_pct: number;
      divine_fire_effective_pct: number;
      combined_pool_pct: number;
    };
    damage_to_bosses: {
      factor: number;
      pool_pct: number;
    };
    elemental: {
      factor: number;
      chilled_pct: number;
      poisoned_pct: number;
      weakened_pct: number;
      combined_pool_pct: number;
    };
  };
}

export interface ProfileAnalysis {
  source: string;
  analyzed_at: string;
  profile_input: string;
  resolved_via: string;
  include_universal_module: boolean;
  profile_meta: {
    main_hero: string | null;
    game_mode: string | null;
    synergy: boolean | null;
    synergy_level: number | null;
    active_mount: string | null;
    exposed_damage?: number;
  };
  base_multiplier?: BaseMultiplierSnapshot & {
    mount_only: BaseMultiplierSnapshot;
    with_universal_module: BaseMultiplierSnapshot;
  };
  damage_pools: ProfileDamagePoolRow[];
  mounts: ProfileMountStats[];
  universal_module: ProfileUniversalModule;
  sio_multiplier_score?: number | null;
  sio_baseline_multiplier_score?: number | null;
  raw_config?: Record<string, unknown>;
}
