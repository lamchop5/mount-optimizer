import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, Loader2, RotateCw } from 'lucide-react';
import type { ProfileAnalysis } from '../types';
import {
  buildOptimizedSioToolsUrl,
  shortenSioToolsUrl,
} from '../utils/clientProfileAnalyzer';
import type { OptimizedMountBoard } from '../utils/mountOptimizer';

interface SioShareLinkBarProps {
  analysis: ProfileAnalysis;
  boards: OptimizedMountBoard[];
  title: string;
}

export function SioShareLinkBar({ analysis, boards, title }: SioShareLinkBarProps) {
  const [shortUrl, setShortUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setShortUrl(null);
    setError(null);
    setCopied(false);

    if (!analysis.raw_config) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const encoded = await buildOptimizedSioToolsUrl(analysis, boards);
        if (cancelled) return;
        const codeUrl = await shortenSioToolsUrl(encoded.url);
        if (!cancelled) {
          setShortUrl(codeUrl);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to create short ?code= link.');
          setLoading(false);
        }
      }
    }, 600);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [analysis, boards, retryNonce]);

  if (!analysis.raw_config) return null;

  async function handleCopy() {
    if (!shortUrl) return;
    try {
      await navigator.clipboard.writeText(shortUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Clipboard copy was blocked by the browser.');
    }
  }

  return (
    <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-sm">
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          <span>{title}</span>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
          {error ? (
            <span className="text-rose-600 dark:text-rose-400">{error}</span>
          ) : shortUrl ? (
            <span className="font-mono text-sky-600 dark:text-sky-400">{shortUrl}</span>
          ) : (
            <span>Generating short ?code= link...</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {error && (
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Retry
          </button>
        )}

        <button
          type="button"
          onClick={handleCopy}
          disabled={!shortUrl || loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              Copy Link
            </>
          )}
        </button>

        {shortUrl ? (
          <a
            href={shortUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white dark:text-slate-950 bg-slate-900 dark:bg-sky-400 rounded-lg hover:bg-slate-800 dark:hover:bg-sky-300 transition-colors whitespace-nowrap shadow-xs"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open in sio-tools
          </a>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white/70 dark:text-slate-950/60 bg-slate-900/40 dark:bg-sky-400/40 rounded-lg whitespace-nowrap">
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Open in sio-tools
          </span>
        )}
      </div>
    </div>
  );
}
