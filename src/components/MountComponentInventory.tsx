import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Download,
  Link2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  COMPONENT_RARITIES,
  MOUNT_DAMAGE_POOLS,
  countInventoryUnits,
  createEmptyInventory,
  encodeInventoryParam,
  parseInventoryJson,
  type ComponentInventoryMap,
  type ComponentRarityKey,
  type InventoryProfile,
} from '../data/mountComponents';

interface MountComponentInventoryProps {
  inventory: ComponentInventoryMap;
  profiles: InventoryProfile[];
  activeProfileId: string;
  onChange: (next: ComponentInventoryMap) => void;
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: () => void;
  onRenameProfile: (profileId: string, nextName: string) => void;
  onDeleteProfile: (profileId: string) => void;
}

export function MountComponentInventory({
  inventory,
  profiles,
  activeProfileId,
  onChange,
  onSelectProfile,
  onCreateProfile,
  onRenameProfile,
  onDeleteProfile,
}: MountComponentInventoryProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [fallbackShareUrl, setFallbackShareUrl] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [isOpen, setIsOpen] = useState<boolean>(() => {
    for (const pool of MOUNT_DAMAGE_POOLS) {
      const counts = inventory[pool.key];
      if (!counts) continue;
      for (const r of COMPONENT_RARITIES) {
        if ((counts[r.key] ?? 0) > 0) return false;
      }
    }
    return true;
  });
  function handleCountChange(poolKey: string, rarityKey: ComponentRarityKey, rawValue: string) {
    const cleaned = rawValue.replace(/[^0-9]/g, '');
    const nextVal = cleaned === '' ? 0 : Math.min(999, parseInt(cleaned, 10));
    onChange({
      ...inventory,
      [poolKey]: {
        ...inventory[poolKey],
        [rarityKey]: Number.isNaN(nextVal) ? 0 : nextVal,
      },
    });
  }

  function handleStep(poolKey: string, rarityKey: ComponentRarityKey, delta: number) {
    const current = inventory[poolKey]?.[rarityKey] ?? 0;
    const nextVal = Math.max(0, Math.min(999, current + delta));
    onChange({
      ...inventory,
      [poolKey]: {
        ...inventory[poolKey],
        [rarityKey]: nextVal,
      },
    });
  }

  function handleReset() {
    setImportError(null);
    onChange(createEmptyInventory());
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const nextInventory = parseInventoryJson(parsed);
      setImportError(null);
      onChange(nextInventory);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Unable to parse the selected inventory JSON file.'
      );
    }
  }

  const summary = useMemo(() => {
    const byRarity: Record<ComponentRarityKey, number> = {
      red: 0,
      yellowPlus: 0,
      yellow: 0,
      purplePlus: 0,
      purple: 0,
    };
    let grandUnits = 0;

    const rows = MOUNT_DAMAGE_POOLS.map((pool) => {
      const counts = inventory[pool.key] ?? {
        red: 0,
        yellowPlus: 0,
        yellow: 0,
        purplePlus: 0,
        purple: 0,
      };
      let rowUnits = 0;

      COMPONENT_RARITIES.forEach((r) => {
        const count = counts[r.key] ?? 0;
        byRarity[r.key] += count;
        rowUnits += count;
      });

      grandUnits += rowUnits;

      return {
        pool,
        counts,
        rowUnits,
      };
    });

    return {
      rows,
      byRarity,
      grandUnits,
    };
  }, [inventory]);


  function handleExportJson() {
    const normalized = createEmptyInventory();
    for (const pool of MOUNT_DAMAGE_POOLS) {
      const counts = inventory[pool.key];
      if (!counts) continue;
      for (const r of COMPONENT_RARITIES) {
        normalized[pool.key][r.key] = counts[r.key] ?? 0;
      }
    }
    const blob = new Blob([JSON.stringify(normalized, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inventory.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopyShareLink() {
    const encoded = encodeInventoryParam(inventory);
    const url = new URL(window.location.href);
    url.searchParams.set('inv', encoded);
    const customName = activeProfile?.name.trim() ?? '';
    if (customName && customName.toLowerCase() !== 'my inventory') {
      url.searchParams.set('name', customName);
    } else {
      url.searchParams.delete('name');
    }
    url.hash = '';
    const shareUrl = url.toString();

    try {
      await navigator.clipboard.writeText(shareUrl);
      setFallbackShareUrl(null);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setShareCopied(false);
      setFallbackShareUrl(shareUrl);
    }
  }

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];

  function startRename() {
    setRenameDraft(activeProfile?.name ?? '');
    setIsRenaming(true);
  }

  function commitRename() {
    if (activeProfile && renameDraft.trim()) {
      onRenameProfile(activeProfile.id, renameDraft);
    }
    setIsRenaming(false);
  }

  function handleSelectChange(nextId: string) {
    setIsRenaming(false);
    setFallbackShareUrl(null);
    onSelectProfile(nextId);
  }

  function handleCreateClick() {
    setIsRenaming(false);
    setFallbackShareUrl(null);
    setIsOpen(true);
    onCreateProfile();
  }

  function handleDeleteClick() {
    if (!activeProfile || profiles.length <= 1) return;
    setIsRenaming(false);
    setFallbackShareUrl(null);
    onDeleteProfile(activeProfile.id);
  }

  return (
    <section id="component-inventory" className="pt-12 border-t border-slate-200 dark:border-slate-800 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            aria-expanded={isOpen}
            className="group inline-flex items-center gap-2.5 text-left cursor-pointer select-none"
          >
            <ChevronRight
              className={`w-6 h-6 text-slate-500 dark:text-slate-400 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-transform duration-150 shrink-0 ${
                isOpen ? 'rotate-90' : ''
              }`}
            />
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
              Mount Component Inventory
            </h2>
          </button>
          <p className="mt-1.5 text-base text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
            Enter how many Red, Yellow+, Yellow, Purple+, and Purple components you own for each
            mount damage pool. Counts save automatically in your browser and feed directly into the
            Mount Board Optimizer below.
          </p>
          {!isOpen && (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Total: <span className="text-sky-600 dark:text-sky-400">{summary.grandUnits}</span>
              </span>
              {COMPONENT_RARITIES.map((r) => (
                <span key={r.key}>
                  <span className={r.textClass}>{r.label}:</span> {summary.byRarity[r.key]}
                </span>
              ))}
              <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="font-sans font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 underline underline-offset-2 cursor-pointer"
              >
                Show table
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
            aria-label="Import inventory JSON file"
          />
          <button
            type="button"
            onClick={handleCopyShareLink}
            disabled={summary.grandUnits === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            {shareCopied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Link Copied
              </>
            ) : (
              <>
                <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Share Link
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Import Inventory
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={summary.grandUnits === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            <Download className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Export Inventory JSON
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={summary.grandUnits === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            <RotateCcw className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            Clear All
          </button>
        </div>
      </div>

      {/* Inventory Profile Switcher Bar */}
      <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
          <label
            htmlFor="inventory-profile-select"
            className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0"
          >
            Active Inventory
          </label>

          {isRenaming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitRename();
              }}
              className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[200px]"
            >
              <input
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setIsRenaming(false);
                }}
                maxLength={40}
                autoFocus
                aria-label="Inventory name"
                className="px-2.5 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 min-w-[180px]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white dark:text-slate-950 bg-slate-900 dark:bg-sky-400 rounded-lg hover:bg-slate-800 dark:hover:bg-sky-300 transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={() => setIsRenaming(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
            </form>
          ) : (
            <select
              id="inventory-profile-select"
              value={activeProfileId}
              onChange={(e) => handleSelectChange(e.target.value)}
              className="px-3 py-1.5 text-sm font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 min-w-[210px] max-w-full cursor-pointer"
            >
              {profiles.map((p) => {
                const units = countInventoryUnits(p.inventory);
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} ({units} {units === 1 ? 'unit' : 'units'})
                  </option>
                );
              })}
            </select>
          )}
        </div>

        {!isRenaming && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={startRename}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              Rename
            </button>
            <button
              type="button"
              onClick={handleCreateClick}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              New Inventory
            </button>
            {profiles.length > 1 && (
              <button
                type="button"
                onClick={handleDeleteClick}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
          </div>
        )}
      </div>

      {fallbackShareUrl && (
        <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5 shadow-sm">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400 shrink-0">
            Inventory Share Link:
          </span>
          <input
            type="text"
            readOnly
            value={fallbackShareUrl}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Inventory share URL"
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
          />
          <button
            type="button"
            onClick={() => setFallbackShareUrl(null)}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 self-end sm:self-center cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {importError && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl p-4 flex items-start gap-3 text-rose-900 dark:text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="text-sm leading-relaxed">{importError}</div>
        </div>
      )}

      {isOpen && (
        <>
          {/* Mobile View: Stacked Pool Cards with Touch Steppers */}
      <div className="md:hidden space-y-4">
        {summary.rows.map(({ pool, counts, rowUnits }) => (
          <div
            key={pool.key}
            className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-3">
              <span className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {pool.label}
              </span>
              <span className="text-sm font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {rowUnits} {rowUnits === 1 ? 'unit' : 'units'}
              </span>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {COMPONENT_RARITIES.map((r, idx) => {
                const count = counts[r.key] ?? 0;
                const unitPct = pool.values[idx];
                return (
                  <div
                    key={r.key}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className={`text-sm font-semibold ${r.textClass}`}>{r.label}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {r.tierName} · ×{unitPct}%
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStep(pool.key, r.key, -1)}
                        disabled={count <= 0}
                        aria-label={`Decrease ${pool.label} ${r.label} count`}
                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={count > 0 ? String(count) : ''}
                        placeholder="0"
                        aria-label={`${pool.label} ${r.label} count`}
                        onChange={(e) => handleCountChange(pool.key, r.key, e.target.value)}
                        className="w-14 h-9 px-2 text-center text-base font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 focus:bg-white dark:focus:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => handleStep(pool.key, r.key, 1)}
                        disabled={count >= 999}
                        aria-label={`Increase ${pool.label} ${r.label} count`}
                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 shadow-sm">
          <div className="flex items-center justify-between gap-2 text-base font-semibold">
            <span className="text-slate-900 dark:text-slate-100">Total Components</span>
            <span className="font-mono tabular-nums text-sky-600 dark:text-sky-400">
              {summary.grandUnits}
            </span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {COMPONENT_RARITIES.map((r) => (
              <span key={r.key}>
                <span className={r.textClass}>{r.label}:</span> {summary.byRarity[r.key]}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Desktop View: Matrix Table */}
      <div className="hidden md:block bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto shadow-sm">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-sm font-medium text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4 min-w-[175px]">Damage Pool</th>
              {COMPONENT_RARITIES.map((r) => (
                <th key={r.key} className="py-3 px-3 text-right whitespace-nowrap">
                  <div className={`font-semibold ${r.textClass}`}>{r.label}</div>
                  <div className="text-xs font-normal text-slate-400 dark:text-slate-500">{r.tierName}</div>
                </th>
              ))}
              <th className="py-3 px-4 text-right whitespace-nowrap text-slate-700 dark:text-slate-300 font-semibold">Units</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
            {summary.rows.map(({ pool, counts, rowUnits }) => (
              <tr key={pool.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-200 whitespace-nowrap">
                  {pool.label}
                </td>
                {COMPONENT_RARITIES.map((r, idx) => {
                  const count = counts[r.key] ?? 0;
                  const unitPct = pool.values[idx];
                  return (
                    <td key={r.key} className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={count > 0 ? String(count) : ''}
                          placeholder="0"
                          aria-label={`${pool.label} ${r.label} count`}
                          onChange={(e) => handleCountChange(pool.key, r.key, e.target.value)}
                          className="w-16 px-2 py-1 text-right text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 focus:bg-white dark:focus:bg-slate-900"
                        />
                        <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500 w-12 text-left">
                          ×{unitPct}%
                        </span>
                      </div>
                    </td>
                  );
                })}
                <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-200">
                  {rowUnits}
                </td>
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-sm font-semibold text-slate-900 dark:text-slate-200">
              <td className="py-3 px-4 text-slate-700 dark:text-slate-300">Total Components</td>
              {COMPONENT_RARITIES.map((r) => (
                <td
                  key={r.key}
                  className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 pr-16"
                >
                  {summary.byRarity[r.key]}
                </td>
              ))}
              <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-600 dark:text-sky-400 font-bold">
                {summary.grandUnits}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
        </>
      )}
    </section>
  );
}
