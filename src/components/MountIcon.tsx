import { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';

interface MountIconProps {
  slug: string;
  name: string;
  rarity: string;
  size?: number;
}

const RARITY_ACCENT: Record<string, string> = {
  Legend: 'bg-rose-950/50 border-rose-800/60 text-rose-300',
  Excellent: 'bg-violet-950/50 border-violet-800/60 text-violet-300',
  Better: 'bg-sky-950/50 border-sky-800/60 text-sky-300',
};

export function MountIcon({ slug, name, rarity, size = 48 }: MountIconProps) {
  const [sourceIndex, setSourceIndex] = useState(0);
  const accent = RARITY_ACCENT[rarity] ?? 'bg-slate-900 border-slate-800 text-slate-300';

  useEffect(() => {
    setSourceIndex(0);
  }, [slug]);

  const sources = [
    `https://sio-cdn.exp0.dev/icons/mounts/${slug}.webp`,
    `https://sio-tools.exp0.dev/icons/mounts/${slug}.webp`,
  ];

  if (sourceIndex >= sources.length || !slug) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center rounded-lg border shrink-0 ${accent}`}
        aria-label={name}
      >
        <Shield className="w-5 h-5" />
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`flex items-center justify-center rounded-lg border overflow-hidden shrink-0 p-1 ${accent}`}
    >
      <img
        src={sources[sourceIndex]}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setSourceIndex((prev) => prev + 1)}
        className="w-full h-full object-contain"
      />
    </div>
  );
}
