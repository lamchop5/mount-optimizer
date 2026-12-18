import { useEffect, useMemo, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { MountBoardOptimizer } from './components/MountBoardOptimizer';
import { MountComponentInventory } from './components/MountComponentInventory';
import { ProfileAnalyzer } from './components/ProfileAnalyzer';
import {
  INVENTORY_PROFILES_STORAGE_KEY,
  applySharedInventoryToStore,
  createEmptyInventory,
  createInventoryProfileId,
  createUniqueProfileName,
  decodeInventoryParam,
  loadInventoryProfilesStore,
  type ComponentInventoryMap,
  type InventoryProfilesStore,
} from './data/mountComponents';
import type { ProfileAnalysis } from './types';

const THEME_STORAGE_KEY = 'sio_theme_preference_v1';

function clearUrlInvParam() {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.searchParams.has('inv')) {
      url.searchParams.delete('inv');
      changed = true;
    }
    if (url.searchParams.has('name')) {
      url.searchParams.delete('name');
      changed = true;
    }
    if (changed) {
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // Ignore history errors
  }
}

function applyUrlSharedInventory(store: InventoryProfilesStore): InventoryProfilesStore {
  try {
    const params = new URLSearchParams(window.location.search);
    const invParam = params.get('inv');
    if (invParam) {
      const decoded = decodeInventoryParam(invParam);
      if (decoded) {
        return applySharedInventoryToStore(store, decoded, params.get('name'));
      }
    }
  } catch {
    // Ignore malformed URLs and fall back to saved store
  }
  return store;
}

export default function App() {
  const [analysis, setAnalysis] = useState<ProfileAnalysis | null>(null);
  const [inventoryStore, setInventoryStore] = useState<InventoryProfilesStore>(() =>
    applyUrlSharedInventory(loadInventoryProfilesStore())
  );
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light') return false;
      if (saved === 'dark') return true;
      localStorage.setItem(THEME_STORAGE_KEY, 'dark');
      return true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(INVENTORY_PROFILES_STORAGE_KEY, JSON.stringify(inventoryStore));
    } catch {
      // Ignore storage quota issues
    }
  }, [inventoryStore]);

  useEffect(() => {
    function handlePopState() {
      setInventoryStore((prev) => applyUrlSharedInventory(prev));
    }
    function handleStorage(e: StorageEvent) {
      if (e.key === INVENTORY_PROFILES_STORAGE_KEY) {
        setInventoryStore(loadInventoryProfilesStore());
      }
    }
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  const activeInventory = useMemo(() => {
    const match = inventoryStore.profiles.find((p) => p.id === inventoryStore.activeId);
    return match?.inventory ?? inventoryStore.profiles[0]?.inventory ?? createEmptyInventory();
  }, [inventoryStore]);

  function handleInventoryChange(nextInventory: ComponentInventoryMap) {
    clearUrlInvParam();
    setInventoryStore((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === prev.activeId ? { ...p, inventory: nextInventory } : p
      ),
    }));
  }

  function handleSelectProfile(profileId: string) {
    clearUrlInvParam();
    setInventoryStore((prev) => {
      if (!prev.profiles.some((p) => p.id === profileId)) return prev;
      return { ...prev, activeId: profileId };
    });
  }

  function handleCreateProfile() {
    clearUrlInvParam();
    setInventoryStore((prev) => {
      const nextProfile = {
        id: createInventoryProfileId(),
        name: createUniqueProfileName(prev.profiles, 'Inventory'),
        inventory: createEmptyInventory(),
      };
      return {
        activeId: nextProfile.id,
        profiles: [...prev.profiles, nextProfile],
      };
    });
  }

  function handleRenameProfile(profileId: string, nextName: string) {
    const trimmed = nextName.trim().slice(0, 40);
    if (!trimmed) return;
    setInventoryStore((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => (p.id === profileId ? { ...p, name: trimmed } : p)),
    }));
  }

  function handleDeleteProfile(profileId: string) {
    clearUrlInvParam();
    setInventoryStore((prev) => {
      if (prev.profiles.length <= 1) return prev;
      const remaining = prev.profiles.filter((p) => p.id !== profileId);
      const nextActiveId =
        prev.activeId === profileId ? remaining[0].id : prev.activeId;
      return {
        activeId: nextActiveId,
        profiles: remaining,
      };
    });
  }

  return (
    <div id="top" className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 selection:bg-sky-500/30 selection:text-sky-200 transition-colors">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-950/90 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <a
              href="#top"
              className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              Mount Components Optimizer
            </a>
            <span className="hidden sm:inline-block text-xs font-mono tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sky-600 dark:text-sky-400 font-semibold uppercase">
              {isDark ? 'Dark Theme' : 'Light Theme'}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-base font-medium text-slate-600 dark:text-slate-400">
            <a
              href="#profile-analyzer"
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Profile Analyzer
            </a>
            <a
              href="#component-inventory"
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Component Inventory
            </a>
            <a
              href="#board-optimizer"
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Board Optimizer
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center p-2 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-sky-600" />}
            </button>
            <a
              href="https://sio-tools.exp0.dev/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              Open sio-tools.exp0.dev
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-6 py-10 space-y-12">
        <ProfileAnalyzer analysis={analysis} onAnalysisChange={setAnalysis} />
        <MountComponentInventory
          inventory={activeInventory}
          profiles={inventoryStore.profiles}
          activeProfileId={inventoryStore.activeId}
          onChange={handleInventoryChange}
          onSelectProfile={handleSelectProfile}
          onCreateProfile={handleCreateProfile}
          onRenameProfile={handleRenameProfile}
          onDeleteProfile={handleDeleteProfile}
        />
        <MountBoardOptimizer analysis={analysis} inventory={activeInventory} />
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950/80 mt-12">
        <div className="max-w-[1280px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <span>
            SIO Profile Analyzer · Live data sourced from{' '}
            <a
              href="https://sio-tools.exp0.dev/"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 text-slate-600 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400"
            >
              sio-tools.exp0.dev
            </a>
          </span>
          <span className="text-slate-400 dark:text-slate-500 font-mono text-xs">
            Result damage pools &amp; mount board optimizer
          </span>
        </div>
      </footer>
    </div>
  );
}
