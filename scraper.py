#!/usr/bin/env python3
"""
sio-tools.exp0.dev Mount & Profile Damage Pool Scraper

1. Mount Reference Mode (default):
   Dynamically scrapes mount metadata, star-level damage scaling, passive skill
   lines, upgrade shard/core costs, sync rates, surge/module parameters, puzzle
   stat tables, and mount icon URLs from https://sio-tools.exp0.dev/.

2. Profile URL Mode (--profile <URL>):
   Resolves a sio-tools.exp0.dev profile URL (?code=..., ?raw=..., is.gd,
   da.gd, ulvis.net), decodes the compressed loadout using the site's live
   codec/calculator chunks via Node.js, extracts the 10 Result damage pools,
   extracts each mount's "Stats (%)" values, and subtracts entered mount
   damage pools from the Result damage pools.

Examples:
    python3 scraper.py --summary
    python3 scraper.py --json -o mounts.json
    python3 scraper.py --format csv -o mounts.csv
    python3 scraper.py --profile "https://sio-tools.exp0.dev/?code=abc123" --summary
    python3 scraper.py --profile "https://sio-tools.exp0.dev/?raw=XQAA..." --json
"""

from __future__ import annotations

import argparse
import concurrent.futures
import csv
import io
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any

BASE_URL = "https://sio-tools.exp0.dev"
API_URL = "https://sio-api.exp0.dev"
CDN_URL = "https://sio-cdn.exp0.dev"

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

STAT_LABELS = {
    "critRate": "Crit Rate",
    "critDamage": "Crit Damage",
    "skillDamage": "Skill Damage",
    "shieldDamage": "Shield Damage",
    "laceration": "Laceration",
    "divineFire": "Divine Fire",
    "damageBoss": "Damage to Bosses",
    "chilled": "Chilled",
    "poisoned": "Poisoned",
    "weakened": "Weakened",
}

RESULT_DAMAGE_POOLS = [
    ("critRate", "Crit Rate"),
    ("critDamage", "Crit Damage"),
    ("skillDamage", "Skill Damage"),
    ("shieldDamage", "Shield Damage"),
    ("laceration", "Laceration"),
    ("divineFire", "Divine Fire"),
    ("damageBoss", "Damage to Bosses"),
    ("chilled", "Chilled"),
    ("poisoned", "Poisoned"),
    ("weakened", "Weakened"),
]

# Embedded Node.js runner that loads the live Turbopack calculation/codec chunks
# from sio-tools.exp0.dev inside a sandboxed VM to decode profile URLs and run
# the exact Result damage-pool calculator.
NODE_PROFILE_RUNNER_JS = r"""
const fs = require("fs");
const vm = require("vm");

async function main() {
  const input = JSON.parse(fs.readFileSync(0, "utf-8"));
  const { baseUrl, runtimePath, chunkPaths, moduleIds, rawCode, mode } = input;
  const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  const fetched = new Map();
  await Promise.all([runtimePath, ...chunkPaths].map(async (p) => {
    const res = await fetch(baseUrl + p, { headers: { "User-Agent": ua } });
    if (!res.ok) throw new Error(`Failed to fetch chunk ${p}: ${res.status}`);
    fetched.set(p, await res.text());
  }));

  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Map, Set, WeakMap,
    Array, Object, Number, String, Boolean, Math, Date, JSON, RegExp, Error, TypeError,
    Reflect, Proxy, Symbol, URL, URLSearchParams, Int32Array, Float64Array, Uint8Array, ArrayBuffer,
    encodeURIComponent, decodeURIComponent, encodeURI, decodeURI, parseInt, parseFloat, isNaN, isFinite,
    crypto: globalThis.crypto,
    fetch: globalThis.fetch,
    process: { env: {}, version: "v22.0.0", browser: true, nextTick: (fn, ...a) => Promise.resolve().then(() => fn(...a)) },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: { userAgent: ua, language: "en-US", languages: ["en-US"] },
    location: { href: baseUrl + "/", origin: baseUrl, pathname: "/", search: "", hash: "" },
    matchMedia: () => ({ matches: false, addListener: () => {}, removeListener: () => {} }),
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.document = {
    currentScript: null,
    head: {
      appendChild(el) {
        if (!el || !el.src) return;
        const path = el.src.startsWith("/") ? el.src : new URL(el.src, baseUrl).pathname;
        (async () => {
          try {
            const code = fetched.get(path) || await (await fetch(baseUrl + path, { headers: { "User-Agent": ua } })).text();
            ctx.document.currentScript = { src: baseUrl + path, getAttribute: (k) => (k === "src" ? path : null) };
            vm.runInContext(code, ctx, { filename: path });
            if (el.onload) el.onload();
          } catch (err) {
            if (el.onerror) el.onerror(err);
          }
        })();
      }
    },
    getElementsByTagName: () => [{ src: baseUrl + runtimePath }],
    querySelectorAll: () => [],
    createComment: () => ({ replaceWith: () => {} }),
    createElement: () => ({ style: {}, addEventListener: () => {} }),
    addEventListener: () => {},
  };

  vm.createContext(ctx);
  vm.runInContext(fetched.get(runtimePath), ctx, { filename: runtimePath });

  for (const p of chunkPaths) {
    const code = fetched.get(p);
    if (!code || code.includes("runtimeModuleIds")) continue;
    ctx.document.currentScript = { src: baseUrl + p, getAttribute: (k) => (k === "src" ? p : null) };
    vm.runInContext(code, ctx, { filename: p });
  }

  vm.runInContext(`
    globalThis.__sioExposed = {};
    globalThis.TURBOPACK.push(["__sio_probe.js", 9999999, e => {
      globalThis.__sioExposed.codec = e.i(${Number(moduleIds.codec)});
      globalThis.__sioExposed.calc = e.i(${Number(moduleIds.calc)});
      globalThis.__sioExposed.mountsCalc = e.i(${Number(moduleIds.mountsCalc)});
      globalThis.__sioExposed.defaults = e.i(${Number(moduleIds.defaults)});
      globalThis.__sioExposed.consts = e.i(${Number(moduleIds.consts)});
      globalThis.__sioExposed.db = e.i(${Number(moduleIds.db)});
    }]);
    globalThis.TURBOPACK.push(["__sio_probe_entry.js", { otherChunks: [], runtimeModuleIds: [9999999] }]);
  `, ctx);

  await new Promise((r) => setTimeout(r, 30));

  const { codec, calc, mountsCalc, defaults, consts, db } = ctx.__sioExposed;
  if (!codec || !calc || !mountsCalc) {
    throw new Error("Failed to initialize live sio-tools calculation modules");
  }

  if (mode === "make_sample") {
    const sample = JSON.parse(JSON.stringify(defaults.f));
    sample.mounts = {
      active: "Doomsteed",
      data: {
        Doomsteed: {
          enabled: true,
          stars: 8,
          limitBoost: 0,
          stats: { critDamage: 33, skillDamage: 42, poisoned: 42, damageBoss: 5 },
        },
        "Ruinous Warskitter": {
          enabled: true,
          stars: 8,
          limitBoost: 2,
          stats: { skillDamage: 42, shieldDamage: 21, laceration: 8 },
        },
        "Netherflame Stalker": {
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
    const encoded = await codec.f(sample);
    process.stdout.write(JSON.stringify({ raw: encoded, url: baseUrl + "/?raw=" + encoded }));
    return;
  }

  let config;
  if (rawCode.trim().startsWith("{")) {
    config = JSON.parse(rawCode);
  } else {
    config = await codec.O(rawCode.trim(), true);
  }

  const withMounts = calc.J(config);
  const mountsContrib = mountsCalc.C({ mounts: config.mounts || { data: {} } });

  // Also compute with per-mount puzzle stats zeroed out to verify exact Result parity
  const cfgNoMountStats = JSON.parse(JSON.stringify(config));
  if (cfgNoMountStats.mounts && cfgNoMountStats.mounts.data) {
    for (const mName of Object.keys(cfgNoMountStats.mounts.data)) {
      if (cfgNoMountStats.mounts.data[mName]) {
        cfgNoMountStats.mounts.data[mName].stats = {};
      }
    }
  }
  const withoutPerMountStats = calc.J(cfgNoMountStats);

  const cfgNoMountOrModuleStats = JSON.parse(JSON.stringify(cfgNoMountStats));
  if (cfgNoMountOrModuleStats.mounts && cfgNoMountOrModuleStats.mounts.universalModule) {
    cfgNoMountOrModuleStats.mounts.universalModule.stats = {};
  }
  const withoutPerMountAndModuleStats = calc.J(cfgNoMountOrModuleStats);

  const mountOrder = Object.keys((db && db.DATABASE && db.DATABASE.mounts) || {});
  const mountsInput = config.mounts || { data: {} };
  const mountDetails = mountOrder.map((name) => {
    const entry = (mountsInput.data && mountsInput.data[name]) || {};
    const dbMount = db.DATABASE.mounts[name] || {};
    const rarity = dbMount.rarity || "Unknown";
    const enabled = Boolean(entry.enabled);
    const active = mountsInput.active === name;
    const stars = Number(entry.stars || 0);
    const limitBoost = Number(entry.limitBoost || 0);
    const syncRate = enabled ? mountsCalc.Q(active, rarity, stars, limitBoost) : 0;
    const rawStats = entry.stats || {};
    const enteredStats = {};
    const effectiveStats = {};
    for (const k of consts.PUZZLE_STATS || []) {
      const val = Number(rawStats[k] || 0);
      if (val !== 0) {
        enteredStats[k] = val;
        if (enabled && syncRate > 0) {
          effectiveStats[k] = Math.round(val * syncRate * 10000) / 10000;
        }
      }
    }
    return {
      name,
      rarity,
      enabled,
      active,
      stars,
      limit_boost: limitBoost,
      sync_rate: syncRate,
      sync_rate_pct: Math.round(syncRate * 10000) / 100,
      entered_stats: enteredStats,
      effective_stats: effectiveStats,
    };
  });

  const um = mountsInput.universalModule || {};
  const umLevel = Number(um.level || 0);
  const umEntered = {};
  const umEffective = {};
  for (const k of consts.PUZZLE_STATS || []) {
    const val = Number((um.stats && um.stats[k]) || 0);
    if (val !== 0) {
      umEntered[k] = val;
      if (umLevel > 0) umEffective[k] = val;
    }
  }

  process.stdout.write(JSON.stringify({
    meta: config.meta || {},
    result_stats: withMounts.stats || {},
    without_mount_stats: withoutPerMountStats.stats || {},
    without_mount_and_module_stats: withoutPerMountAndModuleStats.stats || {},
    mounts_active: mountsInput.active || null,
    mounts_contrib: mountsContrib || {},
    mount_details: mountDetails,
    universal_module: {
      level: umLevel,
      sync_rate: umLevel > 0 ? 1 : 0,
      sync_rate_pct: umLevel > 0 ? 100 : 0,
      entered_stats: umEntered,
      effective_stats: umEffective,
    },
    puzzle_stats_keys: consts.PUZZLE_STATS || [],
  }));
}

main().catch((err) => {
  process.stderr.write((err && err.stack) ? err.stack : String(err));
  process.exit(1);
});
"""


def fetch_text(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(url, headers=DEFAULT_HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def fetch_json(url: str, timeout: int = 20) -> dict[str, Any]:
    return json.loads(fetch_text(url, timeout=timeout))


def extract_chunk_urls(html: str) -> list[str]:
    paths = sorted(set(re.findall(r"/_next/static/chunks/[^\"'\s>]+\.js", html)))
    return [f"{BASE_URL}{p}" for p in paths]


def extract_i18n_mount_strings(html: str) -> dict[str, str]:
    """Extract English mount names & notes embedded in Next.js RSC payload."""
    normalized = html.replace('\\"', '"')
    strings: dict[str, str] = {}
    for m in re.finditer(r'"(shared\.mounts:[^"]+|pages\.calc:mounts\.[^"]+)"\s*:\s*"([^"]*)"', normalized):
        strings[m.group(1)] = m.group(2)
    return strings


def find_matching_delimiter(text: str, start_idx: int, open_ch: str, close_ch: str) -> int:
    """Return index of matching closing brace/bracket starting from open_ch at start_idx."""
    depth = 0
    in_str: str | None = None
    escape = False
    i = start_idx
    n = len(text)
    while i < n:
        ch = text[i]
        if in_str is not None:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == in_str:
                in_str = None
        else:
            if ch in ('"', "'", "`"):
                in_str = ch
            elif ch == open_ch:
                depth += 1
            elif ch == close_ch:
                depth -= 1
                if depth == 0:
                    return i
        i += 1
    raise ValueError(f"Unmatched {open_ch} starting at {start_idx}")


def js_literal_to_python(expr: str, env: dict[str, Any] | None = None) -> Any:
    """
    Safely parse a minified JS object/array literal (with unquoted keys,
    numeric keys, leading-dot floats like .6, scientific notation like 1e3,
    !0/!1 booleans, and simple identifier/property lookups from `env`) into Python.
    """
    env = env or {}
    pos = 0
    n = len(expr)

    def skip_ws() -> None:
        nonlocal pos
        while pos < n and expr[pos].isspace():
            pos += 1

    def parse_value() -> Any:
        nonlocal pos
        skip_ws()
        if pos >= n:
            raise ValueError("Unexpected end of JS literal")
        ch = expr[pos]
        if ch == "{":
            return parse_object()
        if ch == "[":
            return parse_array()
        if ch in ('"', "'"):
            return parse_string()
        if ch == "!" and pos + 1 < n and expr[pos + 1] in ("0", "1"):
            pos += 2
            return expr[pos - 1] == "0"
        if ch in "-+0123456789.":
            return parse_number()
        m = re.match(r"[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*", expr[pos:])
        if m:
            ident = m.group(0)
            pos += len(ident)
            if ident == "true":
                return True
            if ident == "false":
                return False
            if ident in ("null", "undefined"):
                return None
            return resolve_ident(ident)
        raise ValueError(f"Unexpected token at pos {pos}: {expr[pos:pos+30]!r}")

    def resolve_ident(ident: str) -> Any:
        if ident in env:
            return env[ident]
        parts = ident.split(".")
        cur: Any = env
        for idx, part in enumerate(parts):
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            elif idx == 0 and len(parts) > 1:
                tail = ".".join(parts[1:])
                if tail in env:
                    return env[tail]
                sub: Any = env
                ok = True
                for p in parts[1:]:
                    if isinstance(sub, dict) and p in sub:
                        sub = sub[p]
                    else:
                        ok = False
                        break
                if ok:
                    return sub
                return ident
            else:
                return ident
        return cur

    def parse_string() -> str:
        nonlocal pos
        quote = expr[pos]
        pos += 1
        out: list[str] = []
        while pos < n:
            ch = expr[pos]
            pos += 1
            if ch == "\\":
                if pos < n:
                    esc = expr[pos]
                    pos += 1
                    mapping = {"n": "\n", "r": "\r", "t": "\t", "\\": "\\", '"': '"', "'": "'"}
                    out.append(mapping.get(esc, esc))
            elif ch == quote:
                return "".join(out)
            else:
                out.append(ch)
        raise ValueError("Unterminated string")

    def parse_number() -> int | float:
        nonlocal pos
        m = re.match(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?", expr[pos:])
        if not m:
            raise ValueError(f"Invalid number at {pos}: {expr[pos:pos+20]!r}")
        raw = m.group(0)
        pos += len(raw)
        if "." in raw or "e" in raw or "E" in raw:
            val = float(raw)
            return int(val) if val.is_integer() and "." not in raw else val
        return int(raw)

    def parse_array() -> list[Any]:
        nonlocal pos
        pos += 1
        items: list[Any] = []
        while True:
            skip_ws()
            if pos < n and expr[pos] == "]":
                pos += 1
                return items
            items.append(parse_value())
            skip_ws()
            if pos < n and expr[pos] == ",":
                pos += 1
                continue
            if pos < n and expr[pos] == "]":
                pos += 1
                return items
            raise ValueError(f"Expected ',' or ']' at {pos}: {expr[pos:pos+20]!r}")

    def parse_object() -> dict[str, Any]:
        nonlocal pos
        pos += 1
        obj: dict[str, Any] = {}
        while True:
            skip_ws()
            if pos < n and expr[pos] == "}":
                pos += 1
                return obj
            if expr[pos] in ('"', "'"):
                key = parse_string()
            elif expr[pos] == "[":
                pos += 1
                key_val = parse_value()
                skip_ws()
                if pos >= n or expr[pos] != "]":
                    raise ValueError(f"Expected ']' after computed key at {pos}")
                pos += 1
                key = str(key_val)
            else:
                m = re.match(r"[A-Za-z0-9_$]+", expr[pos:])
                if not m:
                    raise ValueError(f"Expected object key at {pos}: {expr[pos:pos+20]!r}")
                key = m.group(0)
                pos += len(key)
            skip_ws()
            if pos >= n or expr[pos] != ":":
                raise ValueError(f"Expected ':' after key {key!r} at {pos}")
            pos += 1
            val = parse_value()
            obj[str(key)] = val
            skip_ws()
            if pos < n and expr[pos] == ",":
                pos += 1
                continue
            if pos < n and expr[pos] == "}":
                pos += 1
                return obj
            raise ValueError(f"Expected ',' or '}}' at {pos}: {expr[pos:pos+20]!r}")

    return parse_value()


def cumulative(arr: list[int | float]) -> list[int | float]:
    total = 0
    out: list[int | float] = []
    for x in arr:
        total += x
        out.append(total)
    return out


def extract_mount_constants(chunk_texts: list[str]) -> dict[str, Any]:
    """Locate the module exporting MOUNTS_LINES_LIMITS / MOUNT_RARITY / PUZZLE_STAT."""
    for text in chunk_texts:
        idx = text.find("MOUNTS_LINES_LIMITS")
        if idx == -1:
            continue
        mod_start = max(0, text.rfind("use strict", 0, idx))
        mod_end = min(len(text), text.find("])}", idx) + 3)
        segment = text[mod_start:mod_end]

        export_pos = segment.find('.s(["MOUNTS_LINES_LIMITS"')
        if export_pos == -1:
            export_pos = segment.find("MOUNTS_LINES_LIMITS")
        header = segment[:export_pos]

        local_env: dict[str, Any] = {}
        for m in re.finditer(r"(?:let|const|var|,)\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(\{)", header):
            vname = m.group(1)
            brace_idx = m.start(2)
            try:
                end_idx = find_matching_delimiter(header, brace_idx, "{", "}")
                val = js_literal_to_python(header[brace_idx : end_idx + 1], local_env)
                local_env[vname] = val
            except Exception:
                pass

        for m in re.finditer(
            r"(?:let|const|var|,)\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*\(\s*0\s*,\s*[A-Za-z_$][A-Za-z0-9_$]*\.f\s*\)\(\s*(\[[^\]]+\])\s*\)",
            header,
        ):
            vname = m.group(1)
            arr_raw = m.group(2)
            try:
                raw_list = js_literal_to_python(arr_raw, local_env)
                local_env[f"{vname}_raw"] = raw_list
                local_env[vname] = cumulative(raw_list)
            except Exception:
                pass

        raw_shards = None
        raw_cores = None
        for _, val in local_env.items():
            if isinstance(val, dict) and set(val.keys()) == {"Better", "Excellent", "Legend"}:
                sample = val.get("Better")
                if isinstance(sample, list) and len(sample) == 9:
                    if sample == [0] * 9:
                        raw_cores = val
                    elif sample[0] >= 20:
                        raw_shards = val

        s_idx = segment.find(".s([", max(0, export_pos - 20))
        if s_idx != -1:
            arr_start = s_idx + 3
            arr_end = find_matching_delimiter(segment, arr_start, "[", "]")
            export_list_str = segment[arr_start : arr_end + 1]

            constants: dict[str, Any] = {}
            constants["MOUNT_RARITY"] = local_env.get("r", {"Legend": "Legend", "Excellent": "Excellent", "Better": "Better"})
            constants["MOUNT_RARITIES"] = list(constants["MOUNT_RARITY"].keys())
            constants["PUZZLE_RARITY"] = local_env.get("o", {})
            constants["PUZZLE_RARITIES"] = list(constants["PUZZLE_RARITY"].keys())
            constants["PUZZLE_STAT"] = local_env.get("c", {})
            constants["PUZZLE_STATS"] = list(constants["PUZZLE_STAT"].keys())
            constants["SYNC_RATES"] = local_env.get("d", {})
            constants["MOUNT_LIMIT_BOOST_SHARDS_RAW"] = local_env.get("g_raw", [])
            constants["MOUNT_LIMIT_BOOST_SHARDS_CUMULATED"] = local_env.get("g", [])
            constants["MOUNT_MODULE_CORES_RAW"] = local_env.get("D_raw", [])
            constants["MOUNT_MODULE_CORES_CUMULATED"] = local_env.get("D", [])
            constants["MOUNT_CORES_PER_STAR"] = raw_cores or {}
            constants["MOUNT_CORES_CUMULATED"] = {k: cumulative(v) for k, v in (raw_cores or {}).items()}
            constants["MOUNT_SHARDS_PER_STAR"] = raw_shards or {}
            constants["MOUNT_SHARDS_CUMULATED"] = {k: cumulative(v) for k, v in (raw_shards or {}).items()}

            for key in [
                "MOUNTS_LINES_LIMITS",
                "MOUNT_ENERGY_PER_STAR",
                "MOUNT_LIMIT_BOOST_RATES",
                "MOUNT_MODULE_ENERGY",
                "MOUNT_MODULE_ROWS",
                "MOUNT_SKILL_CHARGE",
                "MOUNT_SURGE_MAX_STACKS",
                "MOUNT_SURGE_PER_STACK",
            ]:
                km = re.search(rf'"{key}"\s*,\s*0\s*,\s*([{{\[])', export_list_str)
                if km:
                    vstart = km.start(1)
                    open_ch = km.group(1)
                    close_ch = "}" if open_ch == "{" else "]"
                    vend = find_matching_delimiter(export_list_str, vstart, open_ch, close_ch)
                    constants[key] = js_literal_to_python(export_list_str[vstart : vend + 1], local_env)

            return constants
    raise RuntimeError("Could not locate mount constants module in Next.js chunks")


def extract_database_mounts(chunk_texts: list[str], mount_rarities: dict[str, str]) -> dict[str, Any]:
    """Locate `mounts:{...}` inside DATABASE_RAW."""
    env = {"MOUNT_RARITY": mount_rarities}
    for text in chunk_texts:
        for m in re.finditer(r"\bmounts\s*:\s*\{", text):
            brace_idx = m.end() - 1
            preview = text[brace_idx : brace_idx + 300]
            if "MOUNT_RARITY" in preview and "lines:" in preview and "damage:" in preview:
                end_idx = find_matching_delimiter(text, brace_idx, "{", "}")
                return js_literal_to_python(text[brace_idx : end_idx + 1], env)
    raise RuntimeError("Could not locate DATABASE.mounts in Next.js chunks")


def extract_base_damage(chunk_texts: list[str], mount_names: list[str]) -> dict[str, float]:
    """Locate BASE_DAMAGE object and extract values for all discovered mounts."""
    for text in chunk_texts:
        km = re.search(r'"BASE_DAMAGE"\s*,\s*0\s*,\s*\{', text)
        if not km:
            continue
        brace_idx = km.end() - 1
        end_idx = find_matching_delimiter(text, brace_idx, "{", "}")
        raw_obj = text[brace_idx : end_idx + 1]
        base_dmg: dict[str, float] = {}
        for name in mount_names:
            m = re.search(rf'(?:"{re.escape(name)}"|\b{re.escape(name)})\s*:\s*([0-9.]+)', raw_obj)
            if m:
                val = float(m.group(1))
                base_dmg[name] = int(val) if val.is_integer() else val
        if base_dmg:
            return base_dmg
    return {}


def slugify_mount(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


def fetch_html_and_chunks() -> tuple[str, list[str], list[str]]:
    html = fetch_text(BASE_URL)
    chunk_urls = extract_chunk_urls(html)
    if not chunk_urls:
        raise RuntimeError("No Next.js static chunks found on homepage")

    def safe_fetch(u: str) -> str:
        try:
            return fetch_text(u)
        except Exception:
            return ""

    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        chunk_texts = list(pool.map(safe_fetch, chunk_urls))

    return html, chunk_urls, chunk_texts


def scrape_mounts() -> dict[str, Any]:
    html, chunk_urls, chunk_texts = fetch_html_and_chunks()
    i18n = extract_i18n_mount_strings(html)

    constants = extract_mount_constants(chunk_texts)
    raw_mounts = extract_database_mounts(chunk_texts, constants["MOUNT_RARITY"])
    mount_names = list(raw_mounts.keys())
    base_damages = extract_base_damage(chunk_texts, mount_names)

    rarity_order = constants.get("MOUNT_RARITIES", ["Legend", "Excellent", "Better"])

    def rarity_rank(item: tuple[str, dict[str, Any]]) -> tuple[int, str]:
        r = item[1].get("rarity", "")
        return (rarity_order.index(r) if r in rarity_order else 99, item[0])

    mounts_list: list[dict[str, Any]] = []
    for name, mdata in sorted(raw_mounts.items(), key=rarity_rank):
        rarity = mdata.get("rarity", "Unknown")
        slug = slugify_mount(name)
        base_dmg = base_damages.get(name)
        lines_raw = mdata.get("lines", {})
        damage_raw = mdata.get("damage", {})
        alert_key = mdata.get("alert")
        alert_text = i18n.get(alert_key, "") if alert_key else None

        shards_per_star = constants.get("MOUNT_SHARDS_PER_STAR", {}).get(rarity, [])
        shards_cum = constants.get("MOUNT_SHARDS_CUMULATED", {}).get(rarity, [])
        cores_per_star = constants.get("MOUNT_CORES_PER_STAR", {}).get(rarity, [])
        cores_cum = constants.get("MOUNT_CORES_CUMULATED", {}).get(rarity, [])
        sync_rates = constants.get("SYNC_RATES", {}).get(rarity, [])
        lines_limits = constants.get("MOUNTS_LINES_LIMITS", [])
        energy_per_star = constants.get("MOUNT_ENERGY_PER_STAR", {}).get(rarity, 0)
        skill_charge = constants.get("MOUNT_SKILL_CHARGE", {}).get(rarity, {})

        stars_progression: list[dict[str, Any]] = []
        for star in range(9):
            star_key = str(star)
            lines_limit = lines_limits[star] if star < len(lines_limits) else 8
            prev_limit = lines_limits[star - 1] if star > 0 and (star - 1) < len(lines_limits) else 0

            cumulative_lines: dict[str, float] = {}
            newly_unlocked_lines: dict[str, float] = {}
            for slot in range(1, lines_limit + 1):
                slot_stats = lines_raw.get(str(slot), {})
                for stat_k, stat_v in slot_stats.items():
                    cumulative_lines[stat_k] = cumulative_lines.get(stat_k, 0) + stat_v
                    if star == 0 or slot > prev_limit:
                        newly_unlocked_lines[stat_k] = newly_unlocked_lines.get(stat_k, 0) + stat_v

            dmg_mult = damage_raw.get(star_key)
            effective_dmg = (
                round(dmg_mult * base_dmg, 2)
                if dmg_mult is not None and base_dmg is not None
                else None
            )

            stars_progression.append(
                {
                    "star": star,
                    "damage_multiplier": dmg_mult,
                    "effective_damage": effective_dmg,
                    "sync_rate": sync_rates[star] if star < len(sync_rates) else None,
                    "lines_limit": lines_limit,
                    "unlocked_lines": newly_unlocked_lines,
                    "cumulative_lines": cumulative_lines,
                    "shards_needed": shards_per_star[star] if star < len(shards_per_star) else None,
                    "shards_cumulative": shards_cum[star] if star < len(shards_cum) else None,
                    "cores_needed": cores_per_star[star] if star < len(cores_per_star) else None,
                    "cores_cumulative": cores_cum[star] if star < len(cores_cum) else None,
                    "energy": star * energy_per_star,
                }
            )

        mounts_list.append(
            {
                "name": name,
                "slug": slug,
                "rarity": rarity,
                "icon_url": f"{CDN_URL}/icons/mounts/{slug}.webp",
                "fallback_icon_url": f"{BASE_URL}/icons/mounts/{slug}.webp",
                "base_damage": base_dmg,
                "energy_per_star": energy_per_star,
                "max_energy": 8 * energy_per_star,
                "total_shards_to_max": shards_cum[-1] if shards_cum else None,
                "total_cores_to_max": cores_cum[-1] if cores_cum else None,
                "skill_charge": skill_charge,
                "estimated_damage_warning": alert_text,
                "lines_by_slot": {str(k): v for k, v in sorted(((int(k), v) for k, v in lines_raw.items()))},
                "stars": stars_progression,
            }
        )

    return {
        "source": BASE_URL,
        "scraped_at": datetime.now(timezone.utc).isoformat(),
        "chunks_scanned": len(chunk_urls),
        "mount_count": len(mounts_list),
        "mounts": mounts_list,
        "system_constants": {
            "rarities": rarity_order,
            "lines_limits_by_star": constants.get("MOUNTS_LINES_LIMITS", []),
            "energy_per_star_by_rarity": constants.get("MOUNT_ENERGY_PER_STAR", {}),
            "skill_charge_by_rarity": constants.get("MOUNT_SKILL_CHARGE", {}),
            "limit_boost": {
                "rates_pct": constants.get("MOUNT_LIMIT_BOOST_RATES", []),
                "shards_per_level": constants.get("MOUNT_LIMIT_BOOST_SHARDS_RAW", []),
                "shards_cumulative": constants.get("MOUNT_LIMIT_BOOST_SHARDS_CUMULATED", []),
            },
            "universal_module": {
                "cores_per_level": constants.get("MOUNT_MODULE_CORES_RAW", []),
                "cores_cumulative": constants.get("MOUNT_MODULE_CORES_CUMULATED", []),
                "energy_thresholds": constants.get("MOUNT_MODULE_ENERGY", []),
                "rows_unlocked": constants.get("MOUNT_MODULE_ROWS", []),
                "surge_max_stacks": constants.get("MOUNT_SURGE_MAX_STACKS", []),
                "surge_per_stack_pct": constants.get("MOUNT_SURGE_PER_STACK", []),
            },
            "puzzles": {
                "rarities": constants.get("PUZZLE_RARITIES", []),
                "stats": constants.get("PUZZLE_STATS", []),
                "stat_values_by_rarity": constants.get("PUZZLE_STAT", {}),
            },
            "stat_labels": STAT_LABELS,
        },
    }


def _find_module_id_before(text: str, marker: str, lookback: int = 4000) -> str | None:
    idx = text.find(marker)
    if idx == -1:
        return None
    prefix = text[max(0, idx - lookback) : idx]
    matches = list(re.finditer(r'(?:^|[,}\]])((?:\d+,)*\d+),[A-Za-z_$]=>\{"use strict"', prefix))
    if matches:
        return matches[-1].group(1).split(",")[0]
    return None


def discover_calculator_modules(chunk_texts: list[str]) -> dict[str, str]:
    """Dynamically locate the Turbopack module IDs for codec, calc, mountsCalc, defaults, consts, and db."""
    ids: dict[str, str] = {}
    for text in chunk_texts:
        if "codec" not in ids and "The broken config property is omitted" in text:
            cid = _find_module_id_before(text, "The broken config property is omitted", 1500)
            if cid:
                ids["codec"] = cid
            idx = text.find("The broken config property is omitted")
            dm = re.search(r"o=e\.i\((\d+)\)", text[max(0, idx - 500) : idx])
            if dm:
                ids["defaults"] = dm.group(1)

        if "calc" not in ids and "relicCores:" in text and "Judgment Necklace" in text:
            cid = _find_module_id_before(text, "relicCores:", 4500)
            if cid:
                ids["calc"] = cid

        if "mountsCalc" not in ids and "MOUNTS_LINES_LIMITS" in text and "mountSurge" in text:
            idx = text.find("mountSurge")
            mm = re.search(r"\],(\d+)\);", text[idx : idx + 500])
            if mm:
                ids["mountsCalc"] = mm.group(1)
            # Extract db and consts directly from mountsCalc's own imports
            mod_head = text[max(0, idx - 1200) : idx]
            db_var = re.search(r"([A-Za-z_$]+)\.DATABASE\.mounts", text[idx : idx + 600])
            if db_var:
                db_imp = re.search(rf"\b{re.escape(db_var.group(1))}=e\.i\((\d+)\)", mod_head)
                if db_imp:
                    ids["db"] = db_imp.group(1)
            const_var = re.search(r"([A-Za-z_$]+)\.PUZZLE_STATS", text[idx : idx + 1000])
            if const_var:
                const_imp = re.search(rf"\b{re.escape(const_var.group(1))}=e\.i\((\d+)\)", mod_head)
                if const_imp:
                    ids["consts"] = const_imp.group(1)

        if "consts" not in ids and "MOUNTS_LINES_LIMITS" in text and 'e.s(["MOUNTS_LINES_LIMITS"' in text:
            cid = _find_module_id_before(text, 'e.s(["MOUNTS_LINES_LIMITS"', 2500)
            if cid:
                ids["consts"] = cid

    # Sensible fallbacks if any pattern shifted minimally
    ids.setdefault("codec", "521170")
    ids.setdefault("calc", "279511")
    ids.setdefault("mountsCalc", "612985")
    ids.setdefault("defaults", "322392")
    ids.setdefault("consts", "564383")
    ids.setdefault("db", "305754")
    return ids


def expand_short_code(code: str) -> str:
    """Expand a sio-tools.exp0.dev ?code=... string via sio-api.exp0.dev or shortener API."""
    code = code.strip()
    if code.startswith("~"):
        slug = code[1:]
        full_url = fetch_text(f"{API_URL}/dagd/coshorten/{urllib.parse.quote(slug)}").strip()
    elif code.startswith("_"):
        slug = code[1:]
        payload = fetch_json(f"{API_URL}/ulvis/API/read/get.php?id={urllib.parse.quote(slug)}&type=json")
        if not payload.get("success") or not (payload.get("data") or {}).get("full"):
            raise ValueError(f"Invalid ulvis share code: {code}")
        full_url = payload["data"]["full"]
    else:
        payload = fetch_json(
            f"{API_URL}/isgd/forward.php?format=json&shorturl={urllib.parse.quote(f'https://is.gd/{code}')}"
        )
        full_url = payload.get("url") or ""
        if not full_url:
            err = payload.get("errormessage") or "Invalid or expired is.gd share code"
            raise ValueError(err)

    parsed = urllib.parse.urlparse(full_url)
    qs = urllib.parse.parse_qs(parsed.query)
    if "raw" in qs and qs["raw"]:
        return qs["raw"][0]
    if "raw=" in full_url:
        return full_url.split("raw=")[-1]
    raise ValueError(f"Expanded URL did not contain raw profile data: {full_url}")


def resolve_profile_raw_code(profile_input: str) -> tuple[str, str]:
    """
    Accept a full sio-tools.exp0.dev URL (?code=... or ?raw=...), a shortener URL
    (is.gd, da.gd, ulvis.net), or a raw compressed string, and return (resolved_type, raw_code).
    """
    s = profile_input.strip()
    if not s:
        raise ValueError("Profile URL or code cannot be empty")

    if s.startswith("{"):
        return ("json", s)

    if s.startswith("http://") or s.startswith("https://"):
        parsed = urllib.parse.urlparse(s)
        host = (parsed.netloc or "").lower()
        qs = urllib.parse.parse_qs(parsed.query)

        if "raw" in qs and qs["raw"]:
            return ("raw_url", qs["raw"][0])
        if "code" in qs and qs["code"]:
            return ("short_code", expand_short_code(qs["code"][0]))

        # Check hash fragment if someone pasted a hash-based query
        if parsed.fragment and "raw=" in parsed.fragment:
            frag_qs = urllib.parse.parse_qs(parsed.fragment.lstrip("?#"))
            if "raw" in frag_qs and frag_qs["raw"]:
                return ("raw_url", frag_qs["raw"][0])

        # Direct shortener URLs
        path_slug = parsed.path.strip("/")
        if "is.gd" in host and path_slug:
            return ("is_gd", expand_short_code(path_slug))
        if "da.gd" in host and path_slug:
            return ("da_gd", expand_short_code("~" + path_slug))
        if "ulvis.net" in host and path_slug:
            return ("ulvis", expand_short_code("_" + path_slug))

        # Generic HTTP redirect check
        req = urllib.request.Request(s, headers=DEFAULT_HEADERS)
        with urllib.request.urlopen(req, timeout=15) as resp:
            final_url = resp.geturl()
        if final_url != s:
            return resolve_profile_raw_code(final_url)

        raise ValueError("URL does not contain a ?code= or ?raw= profile parameter")

    # Raw compressed LZMA string or bare short code
    if s.startswith("XQAA") or len(s) > 40:
        return ("raw_string", s)
    return ("short_code", expand_short_code(s))


def run_node_profile_runner(
    chunk_paths: list[str], module_ids: dict[str, str], raw_code: str = "", mode: str = "analyze"
) -> dict[str, Any]:
    node_bin = shutil.which("node")
    if not node_bin:
        raise RuntimeError("Node.js is required on PATH to evaluate sio-tools.exp0.dev profile calculations")

    runtime_path = next((p for p in chunk_paths if "turbopack-" in p), None)
    if not runtime_path:
        raise RuntimeError("Could not locate Turbopack runtime chunk on sio-tools.exp0.dev")

    other_paths = [p for p in chunk_paths if p != runtime_path]
    payload = {
        "baseUrl": BASE_URL,
        "runtimePath": runtime_path,
        "chunkPaths": other_paths,
        "moduleIds": module_ids,
        "rawCode": raw_code,
        "mode": mode,
    }
    proc = subprocess.run(
        [node_bin, "-e", NODE_PROFILE_RUNNER_JS],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        timeout=60,
    )
    if proc.returncode != 0:
        err_msg = proc.stderr.strip() or f"Node runner exited with status {proc.returncode}"
        raise RuntimeError(err_msg)
    return json.loads(proc.stdout)


def _round_num(val: float | int | None) -> float:
    if val is None:
        return 0.0
    rounded = round(float(val), 4)
    return int(rounded) if rounded.is_integer() else rounded


def analyze_profile(profile_input: str, include_universal_module: bool = False) -> dict[str, Any]:
    resolved_via, raw_code = resolve_profile_raw_code(profile_input)
    html, chunk_urls, chunk_texts = fetch_html_and_chunks()
    chunk_paths = [urllib.parse.urlparse(u).path for u in chunk_urls]
    module_ids = discover_calculator_modules(chunk_texts)

    eval_out = run_node_profile_runner(chunk_paths, module_ids, raw_code=raw_code, mode="analyze")

    result_stats: dict[str, Any] = eval_out.get("result_stats", {})
    without_mount_stats: dict[str, Any] = eval_out.get("without_mount_stats", {})
    without_mount_and_mod_stats: dict[str, Any] = eval_out.get("without_mount_and_module_stats", {})
    mount_details: list[dict[str, Any]] = eval_out.get("mount_details", [])
    universal_module: dict[str, Any] = eval_out.get("universal_module", {})
    meta: dict[str, Any] = eval_out.get("meta", {})

    # Sum raw entered & effective sync-scaled mount "stats (%)" per damage pool
    mount_raw_sums: dict[str, float] = {}
    mount_effective_sums: dict[str, float] = {}
    for m in mount_details:
        m["slug"] = slugify_mount(m["name"])
        m["has_stats_entered"] = any(v != 0 for v in m.get("entered_stats", {}).values())
        for k, v in m.get("entered_stats", {}).items():
            if m.get("enabled"):
                mount_raw_sums[k] = _round_num(mount_raw_sums.get(k, 0.0) + float(v))
        for k, v in m.get("effective_stats", {}).items():
            mount_effective_sums[k] = _round_num(mount_effective_sums.get(k, 0.0) + float(v))

    um_effective = universal_module.get("effective_stats", {})

    damage_pools: list[dict[str, Any]] = []
    for key, label in RESULT_DAMAGE_POOLS:
        raw_result_val = float(result_stats.get(key) or 0.0)
        # In sio-tools.exp0.dev Result UI, critDamage is displayed with a floor of 200%
        displayed_result_val = max(200.0, raw_result_val) if key == "critDamage" else raw_result_val
        mount_sub = float(mount_effective_sums.get(key, 0.0))
        mount_raw_entered = float(mount_raw_sums.get(key, 0.0))
        um_sub = float(um_effective.get(key, 0.0))

        subtracted_mount_only = _round_num(raw_result_val - mount_sub)
        subtracted_with_module = _round_num(raw_result_val - mount_sub - um_sub)
        selected_subtracted = subtracted_with_module if include_universal_module else subtracted_mount_only

        # Exact calculator verification without mounts' puzzle stats
        verified_no_mounts = float(
            (without_mount_and_mod_stats if include_universal_module else without_mount_stats).get(key) or 0.0
        )

        entry: dict[str, Any] = {
            "key": key,
            "label": label,
            "result_value": _round_num(raw_result_val),
            "displayed_result_value": _round_num(displayed_result_val),
            "mount_raw_entered_sum": _round_num(mount_raw_entered),
            "mount_effective_subtracted": _round_num(mount_sub),
            "universal_module_value": _round_num(um_sub),
            "adjusted_value": selected_subtracted,
            "adjusted_mount_only": subtracted_mount_only,
            "adjusted_with_universal_module": subtracted_with_module,
            "verified_recalculated_value": _round_num(verified_no_mounts),
        }
        if f"{key}Uptime" in result_stats:
            entry["uptime_pct"] = _round_num(float(result_stats[f"{key}Uptime"]) * 100.0)
        if f"{key}Flux" in result_stats:
            entry["flux"] = _round_num(float(result_stats[f"{key}Flux"]))
        damage_pools.append(entry)

    base_multiplier_mount_only = compute_base_multiplier_score(damage_pools, "adjusted_mount_only")
    base_multiplier_with_module = compute_base_multiplier_score(damage_pools, "adjusted_with_universal_module")
    selected_base_multiplier = (
        base_multiplier_with_module if include_universal_module else base_multiplier_mount_only
    )

    return {
        "source": BASE_URL,
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
        "profile_input": profile_input if len(profile_input) <= 180 else profile_input[:180] + "...",
        "resolved_via": resolved_via,
        "include_universal_module": include_universal_module,
        "profile_meta": {
            "main_hero": meta.get("mainHero"),
            "game_mode": meta.get("gameMode"),
            "synergy": meta.get("synergy"),
            "synergy_level": meta.get("synergyLevel"),
            "active_mount": eval_out.get("mounts_active"),
        },
        "base_multiplier": {
            **selected_base_multiplier,
            "mount_only": base_multiplier_mount_only,
            "with_universal_module": base_multiplier_with_module,
        },
        "damage_pools": damage_pools,
        "mounts": mount_details,
        "universal_module": universal_module,
    }


def compute_base_multiplier_score(
    damage_pools: list[dict[str, Any]], value_field: str = "adjusted_value"
) -> dict[str, Any]:
    by_key = {row["key"]: row for row in damage_pools}

    def val(key: str) -> float:
        return float((by_key.get(key) or {}).get(value_field, 0.0) or 0.0)

    crit_rate_pct = val("critRate")
    crit_damage_pct = val("critDamage")
    crit_rate_clamped = min(1.0, max(0.0, crit_rate_pct / 100.0))
    crit_dmg_mult = max(2.0, crit_damage_pct / 100.0)
    crit_factor = crit_rate_clamped * crit_dmg_mult + (1.0 - crit_rate_clamped)

    skill_pct = max(0.0, val("skillDamage"))
    skill_factor = 1.0 + skill_pct / 100.0

    shield_pct = max(0.0, val("shieldDamage"))
    shield_factor = 1.0 + shield_pct / 100.0

    df_row = by_key.get("divineFire") or {}
    df_uptime_pct = float(df_row["uptime_pct"]) if "uptime_pct" in df_row and df_row["uptime_pct"] is not None else 100.0
    df_raw_pct = max(0.0, val("divineFire"))
    df_effective_pct = df_raw_pct * (df_uptime_pct / 100.0)
    laceration_pct = max(0.0, val("laceration"))
    lac_divine_pct = laceration_pct + df_effective_pct
    lac_divine_factor = 1.0 + lac_divine_pct / 100.0

    boss_pct = max(0.0, val("damageBoss"))
    boss_factor = 1.0 + boss_pct / 100.0

    chilled_pct = max(0.0, val("chilled"))
    poisoned_pct = max(0.0, val("poisoned"))
    weakened_pct = max(0.0, val("weakened"))
    elemental_pct = chilled_pct + poisoned_pct + weakened_pct
    elemental_factor = 1.0 + elemental_pct / 100.0

    score = (
        crit_factor
        * skill_factor
        * shield_factor
        * lac_divine_factor
        * boss_factor
        * elemental_factor
    )

    return {
        "score": round(score, 4),
        "factors": {
            "crit": {
                "factor": round(crit_factor, 4),
                "crit_rate_pct": _round_num(crit_rate_pct),
                "crit_damage_pct": _round_num(crit_damage_pct),
            },
            "skill_damage": {"factor": round(skill_factor, 4), "pool_pct": _round_num(skill_pct)},
            "shield_damage": {"factor": round(shield_factor, 4), "pool_pct": _round_num(shield_pct)},
            "laceration_and_divine_fire": {
                "factor": round(lac_divine_factor, 4),
                "laceration_pct": _round_num(laceration_pct),
                "divine_fire_pct": _round_num(df_raw_pct),
                "divine_fire_uptime_pct": _round_num(df_uptime_pct),
                "divine_fire_effective_pct": _round_num(df_effective_pct),
                "combined_pool_pct": _round_num(lac_divine_pct),
            },
            "damage_to_bosses": {"factor": round(boss_factor, 4), "pool_pct": _round_num(boss_pct)},
            "elemental": {
                "factor": round(elemental_factor, 4),
                "chilled_pct": _round_num(chilled_pct),
                "poisoned_pct": _round_num(poisoned_pct),
                "weakened_pct": _round_num(weakened_pct),
                "combined_pool_pct": _round_num(elemental_pct),
            },
        },
    }


def generate_sample_profile_url() -> dict[str, str]:
    _, chunk_urls, chunk_texts = fetch_html_and_chunks()
    chunk_paths = [urllib.parse.urlparse(u).path for u in chunk_urls]
    module_ids = discover_calculator_modules(chunk_texts)
    return run_node_profile_runner(chunk_paths, module_ids, mode="make_sample")


def to_csv(data: dict[str, Any]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Mount",
            "Rarity",
            "Base Damage",
            "Star",
            "Damage Multiplier",
            "Effective Damage",
            "Sync Rate",
            "Lines Limit",
            "Shards Needed",
            "Shards Cumulative",
            "Cores Needed",
            "Cores Cumulative",
            "Energy",
            "Unlocked Passive Lines",
            "Cumulative Passive Lines",
        ]
    )
    for m in data["mounts"]:
        for s in m["stars"]:
            unlocked = "; ".join(f"{k}: +{v}%" for k, v in s["unlocked_lines"].items())
            cumul = "; ".join(f"{k}: +{v}%" for k, v in s["cumulative_lines"].items())
            writer.writerow(
                [
                    m["name"],
                    m["rarity"],
                    m["base_damage"],
                    s["star"],
                    s["damage_multiplier"],
                    s["effective_damage"],
                    s["sync_rate"],
                    s["lines_limit"],
                    s["shards_needed"],
                    s["shards_cumulative"],
                    s["cores_needed"],
                    s["cores_cumulative"],
                    s["energy"],
                    unlocked,
                    cumul,
                ]
            )
    return buf.getvalue()


def profile_to_csv(analysis: dict[str, Any]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Section",
            "Name",
            "Result (%)",
            "Mount Raw Entered (%)",
            "Mount Effective Subtracted (%)",
            "Universal Module (%)",
            "Adjusted Result (%)",
            "Details",
        ]
    )
    for p in analysis["damage_pools"]:
        writer.writerow(
            [
                "Damage Pool",
                p["label"],
                p["result_value"],
                p["mount_raw_entered_sum"],
                p["mount_effective_subtracted"],
                p["universal_module_value"],
                p["adjusted_value"],
                f"key={p['key']}",
            ]
        )
    for m in analysis["mounts"]:
        entered = "; ".join(f"{k}: {v}%" for k, v in m["entered_stats"].items())
        effective = "; ".join(f"{k}: {v}%" for k, v in m["effective_stats"].items())
        writer.writerow(
            [
                "Mount Stats",
                m["name"],
                "",
                entered or "0",
                effective or "0",
                "",
                "",
                f"enabled={m['enabled']}; active={m['active']}; stars={m['stars']}; sync={m['sync_rate_pct']}%",
            ]
        )
    bm = analysis.get("base_multiplier")
    if bm:
        el = bm["factors"]["elemental"]
        ld = bm["factors"]["laceration_and_divine_fire"]
        writer.writerow(
            [
                "Base Multiplier Score",
                "Total Score",
                "",
                "",
                "",
                "",
                bm["score"],
                f"Elemental={el['combined_pool_pct']}% ({el['factor']}x); Lac+DivineFire={ld['combined_pool_pct']}% ({ld['factor']}x)",
            ]
        )
    return buf.getvalue()


def print_summary(data: dict[str, Any]) -> None:
    print(f"Source: {data['source']}  |  Scraped: {data['scraped_at']}  |  Mounts: {data['mount_count']}")
    print("-" * 88)
    print(f"{'Mount':<22} {'Rarity':<10} {'BaseDmg':>8} {'8★ Mult':>8} {'8★ Power':>9} {'Shards':>7} {'Cores':>6}")
    print("-" * 88)
    for m in data["mounts"]:
        s8 = m["stars"][-1]
        print(
            f"{m['name']:<22} {m['rarity']:<10} "
            f"{str(m['base_damage']):>8} {str(s8['damage_multiplier']):>8} "
            f"{str(s8['effective_damage']):>9} {str(m['total_shards_to_max']):>7} "
            f"{str(m['total_cores_to_max']):>6}"
        )


def print_profile_summary(analysis: dict[str, Any]) -> None:
    meta = analysis["profile_meta"]
    print(
        f"Profile Hero: {meta.get('main_hero')} | Mode: {meta.get('game_mode')} | "
        f"Active Mount: {meta.get('active_mount') or 'None'}"
    )
    print("-" * 92)
    print(f"{'Damage Pool':<20} {'Result (%)':>12} {'Mount Raw':>12} {'Mount Eff':>12} {'Uni Mod':>10} {'Adjusted (%)':>14}")
    print("-" * 92)
    for p in analysis["damage_pools"]:
        print(
            f"{p['label']:<20} {p['result_value']:>12} {p['mount_raw_entered_sum']:>12} "
            f"{p['mount_effective_subtracted']:>12} {p['universal_module_value']:>10} {p['adjusted_value']:>14}"
        )
    print("\nMount Stats (%):")
    for m in analysis["mounts"]:
        status = "ACTIVE" if m["active"] else ("ENABLED" if m["enabled"] else "OFF")
        stats_str = ", ".join(
            f"{STAT_LABELS.get(k, k)}={v}% (eff {m['effective_stats'].get(k, 0)}%)"
            for k, v in m["entered_stats"].items()
        )
        print(f"  - {m['name']} [{status}, {m['stars']}★, Sync {m['sync_rate_pct']}%]: {stats_str or 'No stats entered'}")
    bm = analysis.get("base_multiplier")
    if bm:
        f = bm["factors"]
        print(f"\nBase Multiplier Score: {bm['score']:,.2f}x")
        print(
            f"  Crit={f['crit']['factor']}x | Skill={f['skill_damage']['factor']}x | "
            f"Shield={f['shield_damage']['factor']}x | Lac+DivineFire={f['laceration_and_divine_fire']['factor']}x | "
            f"Boss={f['damage_to_bosses']['factor']}x | Elemental={f['elemental']['factor']}x"
        )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Scrape Survivor.io mount data and profile damage pools from https://sio-tools.exp0.dev/"
    )
    parser.add_argument("--profile", type=str, default=None, help="Profile URL (?code=... or ?raw=...) or short code to analyze")
    parser.add_argument(
        "--include-universal-module",
        action="store_true",
        help="Also subtract Universal Module stats (%) alongside per-mount stats (%)",
    )
    parser.add_argument("--sample-profile-url", action="store_true", help="Generate a valid sample profile URL for testing")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    parser.add_argument("--format", choices=["json", "csv"], default="json", help="Output format when writing or printing")
    parser.add_argument("--summary", action="store_true", help="Print compact summary table to stdout")
    parser.add_argument("--mount", type=str, default=None, help="Filter mount reference results to a specific mount name")
    parser.add_argument("-o", "--output", type=str, default=None, help="Write output to file path")
    args = parser.parse_args(argv)

    try:
        if args.sample_profile_url:
            sample = generate_sample_profile_url()
            print(json.dumps(sample, indent=2) if args.json else sample["url"])
            return 0

        if args.profile:
            analysis = analyze_profile(args.profile, include_universal_module=args.include_universal_module)
            if args.summary and not args.json and args.format != "csv":
                print_profile_summary(analysis)
                if not args.output:
                    return 0
            rendered = profile_to_csv(analysis) if args.format == "csv" else json.dumps(analysis, indent=2)
            if args.output:
                with open(args.output, "w", encoding="utf-8", newline="") as f:
                    f.write(rendered)
                if not args.json:
                    print(f"Saved profile {args.format.upper()} -> {args.output}")
            else:
                print(rendered)
            return 0

        data = scrape_mounts()
    except (urllib.error.URLError, RuntimeError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    if args.mount:
        q = args.mount.strip().lower()
        data["mounts"] = [
            m for m in data["mounts"] if q in m["name"].lower() or q == m["slug"]
        ]
        data["mount_count"] = len(data["mounts"])

    if args.summary and not args.json and args.format != "csv":
        print_summary(data)
        if not args.output:
            return 0

    rendered = to_csv(data) if args.format == "csv" else json.dumps(data, indent=2)

    if args.output:
        with open(args.output, "w", encoding="utf-8", newline="") as f:
            f.write(rendered)
        if not args.json:
            print(f"Saved {args.format.upper()} ({data['mount_count']} mounts) -> {args.output}")
    else:
        print(rendered)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
