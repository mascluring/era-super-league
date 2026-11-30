"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import {
  ArrowLeft,
  BarChart3,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  Trophy,
  Users,
  Sparkles,
  Pin,
  X,
  TrendingUp,
  TrendingDown,
  Minus,
} from "lucide-react";
import { motion } from "motion/react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

type RaceManager = {
  entry: number;
  team: string;
  manager: string;
  points: number;
  totalPoints: number;
  rank: number;
};

type RaceSnapshot = {
  gameweek: number;
  managers: RaceManager[];
};

type RaceData = {
  ok: boolean;
  leagueId: number;
  leagueName: string;
  managerCount: number;
  gameweeks: number[];
  latestGameweek: number;
  snapshots: RaceSnapshot[];
  generatedAt: string;
  error?: string;
};

const numberFormat = new Intl.NumberFormat("id-ID");

// Extensive 40-color palette for all managers
const MANAGER_PALETTE = [
  '#f59e0b', // Gold / Amber
  '#06b6d4', // Cyan
  '#10b981', // Emerald
  '#8b5cf6', // Violet
  '#f43f5e', // Rose
  '#f97316', // Orange
  '#14b8a6', // Teal
  '#6366f1', // Indigo
  '#ec4899', // Pink
  '#84cc16', // Lime
  '#38bdf8', // Sky Blue
  '#a855f7', // Purple
  '#ef4444', // Red
  '#eab308', // Yellow
  '#22c55e', // Green
  '#d946ef', // Fuchsia
  '#3b82f6', // Blue
  '#0d9488', // Dark Teal
  '#fb7185', // Light Rose
  '#fb923c', // Light Orange
  '#2dd4bf', // Light Teal
  '#818cf8', // Light Indigo
  '#f472b6', // Light Pink
  '#a3e635', // Light Lime
  '#0284c7', // Deep Sky
  '#c084fc', // Light Purple
  '#f87171', // Light Red
  '#fde047', // Light Yellow
  '#4ade80', // Light Green
  '#e879f9', // Light Fuchsia
  '#60a5fa', // Blue 400
  '#14b8a6', // Teal 400
  '#fca5a5', // Rose 300
  '#fdba74', // Orange 300
  '#86efac', // Green 300
  '#93c5fd', // Blue 300
  '#c4b5fd', // Purple 300
  '#f9a8d4', // Pink 300
  '#fde68a', // Amber 200
  '#99f6e4', // Teal 200
];

export default function ManagerRacePage() {
  const [data, setData] = useState<RaceData | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(900);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Chart type: 'bar' (Bar Chart Race) or 'line' (Line Chart Race)
  const [chartType, setChartType] = useState<'bar' | 'line'>('bar');
  // Play Mode: zoomed (window 5-6 GWs), reveal (GW0..activeGW), all (GW0..latest)
  const [playMode, setPlayMode] = useState<'zoomed' | 'reveal' | 'all'>('zoomed');
  // Metric: league rank (default on left Y-axis), total points, or GW points
  const [metric, setMetric] = useState<'rank' | 'total' | 'gw'>('rank');

  // Interactive highlighting
  const [hoveredEntry, setHoveredEntry] = useState<number | null>(null);
  const [pinnedEntry, setPinnedEntry] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    setPlaying(false);

    try {
      const response = await fetch("/api/manager-race", { cache: "no-store" });
      const json = await response.json();

      if (!response.ok || !json.ok) {
        throw new Error(json.error || `Gagal mengambil data (${response.status})`);
      }

      // Ensure Gameweek 0 snapshot is guaranteed at index 0
      const rawSnapshots: RaceSnapshot[] = json.snapshots || [];
      const hasGw0 = rawSnapshots.some((s) => s.gameweek === 0);
      let snapshots = rawSnapshots;
      let gameweeks: number[] = json.gameweeks || [];

      if (!hasGw0 && rawSnapshots.length > 0) {
        const firstSnap = rawSnapshots[0];
        const gw0Snapshot: RaceSnapshot = {
          gameweek: 0,
          managers: firstSnap.managers.map((m) => ({
            ...m,
            points: 0,
            totalPoints: 0,
            rank: 1,
          })),
        };
        snapshots = [gw0Snapshot, ...rawSnapshots];
        gameweeks = [0, ...gameweeks.filter((g) => g !== 0)];
      }

      const normalizedData: RaceData = {
        ...json,
        snapshots,
        gameweeks,
      };

      setData(normalizedData);
      setIndex(Math.max(0, snapshots.length - 1));
    } catch (err: any) {
      setError(err?.message || "Data race chart tidak dapat dimuat.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!playing || !data?.snapshots?.length) return;

    const timer = window.setInterval(() => {
      setIndex((current) => {
        const maxIdx = data.snapshots.length - 1;
        if (current >= maxIdx) {
          setPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, speed);

    return () => window.clearInterval(timer);
  }, [playing, speed, data]);

  const snapshot = data?.snapshots?.[index];
  const previous = index > 0 ? data?.snapshots?.[index - 1] : undefined;
  const previousRanks = useMemo(() => {
    return new Map(
      (previous?.managers ?? []).map((manager) => [manager.entry, manager.rank])
    );
  }, [previous]);

  const goToStart = () => {
    setPlaying(false);
    setIndex(0);
  };

  const goToEnd = () => {
    setPlaying(false);
    setIndex(Math.max(0, (data?.snapshots?.length ?? 1) - 1));
  };

  const togglePlay = () => {
    if (!data?.snapshots?.length) return;
    if (index >= data.snapshots.length - 1) setIndex(0);
    setPlaying((value) => !value);
  };

  // All managers in the league
  const allManagers = useMemo(() => {
    if (!data?.snapshots?.length) return [];
    // Get unique managers list from latest snapshot
    const latestSnap = data.snapshots[data.snapshots.length - 1];
    return [...latestSnap.managers].sort((a, b) => b.totalPoints - a.totalPoints);
  }, [data]);

  // Deterministic stable color map for every manager
  const managerColorMap = useMemo(() => {
    const map = new Map<number, string>();
    allManagers.forEach((m, idx) => {
      map.set(m.entry, MANAGER_PALETTE[idx % MANAGER_PALETTE.length]);
    });
    return map;
  }, [allManagers]);

  // Build chart data across gameweeks starting from GW0
  const chartData = useMemo(() => {
    if (!data?.gameweeks || !data?.snapshots || allManagers.length === 0) return [];

    let activeGws = data.gameweeks;
    const currentGw = snapshot?.gameweek ?? 0;

    if (playMode === 'reveal') {
      activeGws = data.gameweeks.filter((gw) => gw <= currentGw);
    } else if (playMode === 'zoomed') {
      // Rolling window of 5-6 gameweeks ending at currentGw
      const startGw = Math.max(0, currentGw - 5);
      activeGws = data.gameweeks.filter((gw) => gw >= startGw && gw <= currentGw);
    }
    // 'all' keeps all gameweeks from 0 to latest

    return activeGws.map((gw) => {
      const snap = data.snapshots.find((s) => s.gameweek === gw);
      const entry: any = { gw: `GW${gw}`, gameweek: gw };

      allManagers.forEach((m) => {
        const mgrRecord = snap?.managers.find((x) => x.entry === m.entry);
        if (metric === 'total') {
          entry[m.team] = mgrRecord?.totalPoints ?? 0;
        } else if (metric === 'gw') {
          entry[m.team] = mgrRecord?.points ?? 0;
        } else if (metric === 'rank') {
          entry[m.team] = mgrRecord?.rank ?? 1;
        }
      });
      return entry;
    });
  }, [data, snapshot, playMode, metric, allManagers]);

  // Dynamic Y-Axis min and max calculation with padding
  const yAxisDomain = useMemo(() => {
    if (!chartData.length || allManagers.length === 0) return [0, 100];

    if (metric === 'rank') {
      // Inverted domain for Top 15 so rank #1 is at the top and #15 at bottom
      return [15, 1];
    }

    let min = Infinity;
    let max = -Infinity;

    chartData.forEach((row) => {
      allManagers.forEach((m) => {
        const val = row[m.team];
        if (typeof val === 'number') {
          if (val < min) min = val;
          if (val > max) max = val;
        }
      });
    });

    if (min === Infinity || max === -Infinity) return [0, 100];

    if (metric === 'total') {
      // Always start total points from 0 if GW0 is in view
      const range = max - min;
      const padding = Math.max(10, Math.ceil(range * 0.05));
      const dynamicMin = Math.max(0, Math.floor(min === 0 ? 0 : min - padding));
      const dynamicMax = Math.ceil(max + padding);
      return [dynamicMin, dynamicMax];
    }

    // For GW points
    const range = max - min;
    const padding = Math.max(5, Math.ceil(range * 0.08));
    const dynamicMin = Math.max(0, Math.floor(min - padding));
    const dynamicMax = Math.ceil(max + padding);
    return [dynamicMin, dynamicMax];
  }, [chartData, allManagers, metric]);

  // Current snapshot managers sorted
  const currentStandings = useMemo(() => {
    if (!snapshot?.managers) return [];
    return [...snapshot.managers].sort((a, b) => {
      if (metric === 'gw') {
        return b.points - a.points || a.rank - b.rank;
      }
      return b.totalPoints - a.totalPoints || a.rank - b.rank;
    });
  }, [snapshot, metric]);

  // Top 15 managers
  const top15Managers = useMemo(() => {
    return currentStandings.slice(0, 15);
  }, [currentStandings]);

  // Max value for Bar Chart Race scale
  const barChartMaxVal = useMemo(() => {
    if (!snapshot?.managers?.length) return 100;
    if (metric === 'gw') {
      const maxGw = Math.max(...snapshot.managers.map((m) => m.points), 10);
      return Math.max(10, Math.ceil(maxGw * 1.1));
    }
    const maxTot = Math.max(...snapshot.managers.map((m) => m.totalPoints), 100);
    return Math.max(100, Math.ceil(maxTot * 1.05));
  }, [snapshot, metric]);

  // Anti-overlap calculated Y positions for 15 managers on the right Y-axis
  const CHART_HEIGHT = 640;
  const TOP_MARGIN = 25;
  const BOTTOM_MARGIN = 30;
  const PLOT_HEIGHT = CHART_HEIGHT - TOP_MARGIN - BOTTOM_MARGIN;

  const antiOverlapBadges = useMemo(() => {
    if (!snapshot?.managers || !chartData.length) return [];
    const [yMin, yMax] = yAxisDomain as [number, number];

    // Right Y-axis displays exactly 15 managers
    const sourceManagers = currentStandings.slice(0, 15);

    const items = sourceManagers.map((m) => {
      let val = 0;
      if (metric === 'total') val = m.totalPoints;
      else if (metric === 'gw') val = m.points;
      else if (metric === 'rank') val = m.rank;

      let rawY = TOP_MARGIN;
      if (metric === 'rank') {
        const frac = Math.max(0, Math.min(14, val - 1)) / 14;
        rawY = TOP_MARGIN + frac * PLOT_HEIGHT;
      } else {
        const frac = (val - yMin) / Math.max(1, yMax - yMin);
        rawY = TOP_MARGIN + (1 - frac) * PLOT_HEIGHT;
      }

      return {
        entry: m.entry,
        team: m.team,
        manager: m.manager,
        rank: m.rank,
        val,
        totalPoints: m.totalPoints,
        points: m.points,
        rawY: Math.max(TOP_MARGIN, Math.min(TOP_MARGIN + PLOT_HEIGHT, rawY)),
        adjustedY: rawY,
        color: managerColorMap.get(m.entry) || '#38bdf8',
      };
    });

    // Sort ascending by rawY (from top to bottom)
    items.sort((a, b) => a.rawY - b.rawY);

    // Anti-overlap relaxation algorithm for 15 managers
    const minDistance = 26;
    let currentY = TOP_MARGIN;

    for (let i = 0; i < items.length; i++) {
      if (items[i].rawY < currentY) {
        items[i].adjustedY = currentY;
      } else {
        items[i].adjustedY = items[i].rawY;
      }
      currentY = items[i].adjustedY + minDistance;
    }

    // Backward pass if bottom overflows
    const maxAllowedY = TOP_MARGIN + PLOT_HEIGHT + 10;
    if (currentY > maxAllowedY) {
      let bottomY = maxAllowedY;
      for (let i = items.length - 1; i >= 0; i--) {
        if (items[i].adjustedY > bottomY) {
          items[i].adjustedY = bottomY;
        }
        bottomY = items[i].adjustedY - minDistance;
      }
    }

    return items;
  }, [snapshot, chartData, metric, yAxisDomain, managerColorMap, currentStandings, allManagers.length]);

  const activeFocusEntry = pinnedEntry ?? hoveredEntry;

  return (
    <main className="race-page">
      <div className="race-wrap">
        <header className="race-header">
          <Link href="/" className="race-back">
            <ArrowLeft size={16} /> Dashboard utama
          </Link>
          <div className="race-brand">
            <span className="race-brand-icon"><Sparkles size={19} /></span>
            <span>ERA SUPER LEAGUE <small>ALL MANAGERS RACE</small></span>
          </div>
          <button className="race-refresh" onClick={loadData} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} />
            {loading ? "Memuat" : "Refresh data"}
          </button>
        </header>

        <section className="race-hero">
          <div className="race-eyebrow"><span className="live-dot" /> FPL ALL MANAGERS RACE · START FROM GW0</div>
          <h1>The Complete <em>Manager Race.</em></h1>
          <p>
            Perjalanan seluruh {data ? data.managerCount : 29} manajer dari titik start Gameweek 0 (0 poin) hingga Gameweek terbaru. Saksikan pergerakan merambat, salip-menyalip, dan dinamika klasemen liga secara penuh.
          </p>
          <div className="race-stats">
            <div><Users size={17} /><strong>{data ? `${data.managerCount} Manager` : "—"}</strong><span>Seluruh Tim Tampil</span></div>
            <div><BarChart3 size={17} /><strong>{snapshot ? `GW ${snapshot.gameweek}` : "—"}</strong><span>{snapshot?.gameweek === 0 ? "Garis Start (Awal)" : "Gameweek Aktif"}</span></div>
            <div><Trophy size={17} /><strong>{snapshot?.managers?.[0]?.team != null ? snapshot.managers[0].team : "—"}</strong><span>Pimpinan Saat Ini</span></div>
          </div>
        </section>

        {error && (
          <section className="race-error">
            <strong>Data FPL belum berhasil dimuat</strong>
            <p>{error}</p>
            <button onClick={loadData}>Coba lagi</button>
          </section>
        )}

        {loading && !data && !error && (
          <section className="race-loading">
            <span className="race-loader" />
            <strong>Mengambil riwayat seluruh manager dari Gameweek 0…</strong>
            <p>Memuat data klasemen dan riwayat lengkap agar visualisasi akurat.</p>
          </section>
        )}

        {data && snapshot && (
          <>
            <section className="race-control-card">
              <div className="race-control-top">
                <div>
                  <span className="race-label">RACE TIMELINE & CONTROLS</span>
                  <h2>{snapshot.gameweek === 0 ? "Gameweek 0 (Garis Start)" : `Gameweek ${snapshot.gameweek}`}</h2>
                  <p>
                    {snapshot.gameweek === 0 
                      ? "Titik awal musim: Semua manajer mulai bersamaan di 0 poin." 
                      : `Menampilkan posisi dan poin kumulatif seluruh ${data.managerCount} manajer.`}
                  </p>
                </div>
                <div className="race-gw-pill">
                  {snapshot.gameweek === 0 ? "START (GW0)" : `GW ${snapshot.gameweek}`} <span>/ {data.latestGameweek}</span>
                </div>
              </div>

              {/* Mode Grafik, Play Mode & Metric Toggles */}
              <div className="flex flex-wrap items-center justify-between gap-4 mt-5 pt-4 border-t border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400 font-bold uppercase">Mode Grafik:</span>
                  <button
                    onClick={() => setChartType('bar')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all flex items-center gap-1.5 ${
                      chartType === 'bar'
                        ? 'bg-amber-400 text-slate-950 shadow-md font-black ring-1 ring-amber-300'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <BarChart3 size={14} /> Bar Chart Race (Balok)
                  </button>
                  <button
                    onClick={() => setChartType('line')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all flex items-center gap-1.5 ${
                      chartType === 'line'
                        ? 'bg-amber-400 text-slate-950 shadow-md font-black ring-1 ring-amber-300'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <Sparkles size={14} /> Line Chart Race (Garis)
                  </button>
                </div>

                {chartType === 'line' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400 font-bold uppercase">Play Mode:</span>
                    {(['zoomed', 'reveal', 'all'] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => setPlayMode(mode)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all ${
                          playMode === mode
                            ? 'bg-amber-400 text-slate-950 shadow-md font-black'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                        title={
                          mode === 'zoomed' 
                            ? 'Menggeser jendela 5-6 GW terakhir' 
                            : mode === 'reveal' 
                            ? 'Garis memanjang bertahap dari GW0' 
                            : 'Seluruh rentang GW0 sampai terbaru'
                        }
                      >
                        {mode === 'zoomed' ? 'Zoomed (5 GW)' : mode === 'reveal' ? 'Reveal (0 → GW)' : 'All (Full)'}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400 font-bold uppercase">Sumbu Y Kiri:</span>
                  {(['rank', 'total', 'gw'] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setMetric(m)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all ${
                        metric === m
                          ? 'bg-amber-400 text-slate-950 shadow-md font-black ring-1 ring-amber-300'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {m === 'rank' ? 'Top 15 Ranking (#1 Teratas)' : m === 'total' ? 'Total Points' : 'GW Points'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Timeline Slider */}
              <div className="race-timeline mt-4">
                <input
                  aria-label="Pilih Gameweek"
                  type="range"
                  min={0}
                  max={Math.max(0, data.snapshots.length - 1)}
                  value={index}
                  onChange={(event) => {
                    setPlaying(false);
                    setIndex(Number(event.target.value));
                  }}
                />
                <div className="race-timeline-labels">
                  <span>GW 0 (Start)</span>
                  <span>GW {data.latestGameweek} (Terbaru)</span>
                </div>
              </div>

              {/* Play & Speed Controls */}
              <div className="race-controls">
                <button aria-label="Ke GW 0 (Start)" onClick={goToStart} title="Reset ke Garis Start (GW 0)">
                  <SkipBack size={17} /> Start (GW0)
                </button>
                <button className="race-play" onClick={togglePlay}>
                  {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
                  {playing ? "Pause" : index === data.snapshots.length - 1 ? "Replay dari GW0" : "Start Race"}
                </button>
                <button aria-label="Ke GW terakhir" onClick={goToEnd}>
                  GW Terbaru <SkipForward size={17} />
                </button>

                {pinnedEntry && (
                  <button 
                    onClick={() => setPinnedEntry(null)} 
                    className="flex items-center gap-1.5 bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs px-2.5 py-1.5 rounded-lg hover:bg-rose-500/30"
                  >
                    <X size={13} /> Reset Pin
                  </button>
                )}

                <label className="race-speed">
                  Speed
                  <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
                    <option value={1500}>0.5×</option>
                    <option value={900}>1×</option>
                    <option value={450}>2×</option>
                    <option value={180}>5×</option>
                  </select>
                </label>
              </div>
            </section>

            {/* MAIN CHART CARD */}
            <section className="race-chart-card">
              <div className="race-chart-heading">
                <div>
                  <span className="race-label">
                    {chartType === 'bar' ? 'TOP 15 BAR CHART RACE' : 'ALL MANAGERS LINE RACE'}
                  </span>
                  <h2>
                    {chartType === 'bar'
                      ? 'Bar Chart Race: Kejar-kejaran Posisi Top 15'
                      : metric === 'rank' 
                      ? 'Perjalanan Peringkat Liga (Sumbu Y Kiri: Top 15 #1 Teratas)' 
                      : metric === 'total' 
                      ? 'Akumulasi Poin Kumulatif dari GW0' 
                      : 'Poin Per Gameweek'}
                  </h2>
                </div>
                <div className="flex items-center gap-3">
                  <span className="race-sort-note">
                    {snapshot.gameweek === 0 ? 'Posisi Awal Musim' : `Snapshot: GW${snapshot.gameweek}`} · 15 Manajer Teratas
                  </span>
                </div>
              </div>

              {/* Chart Legend / Highlights */}
              <div className="flex items-center justify-between flex-wrap gap-2 my-2 text-xs text-slate-400">
                <div className="flex items-center gap-4 flex-wrap">
                  <span className="flex items-center gap-1.5"><i className="legend-gold" /> Peringkat 1</span>
                  <span className="flex items-center gap-1.5"><i className="legend-silver" /> Peringkat 2</span>
                  <span className="flex items-center gap-1.5"><i className="legend-bronze" /> Peringkat 3</span>
                  <span className="flex items-center gap-1.5"><i className="legend-blue" /> Peringkat 4–15</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="bg-slate-800 text-cyan-300 text-[11px] font-bold px-2 py-0.5 rounded border border-slate-700">
                    Sumbu Y Kiri: Top 15 Manajer (#1 Teratas)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Tip: Klik bar/badge untuk fokus
                  </span>
                </div>
              </div>

              {/* CONDITIONAL RENDERING: BAR CHART RACE vs LINE CHART RACE */}
              {chartType === 'bar' ? (
                <div className="relative w-full min-h-[660px] bg-slate-950/90 p-4 rounded-xl border border-slate-800 my-4 flex flex-col justify-between overflow-hidden">
                  {/* Giant GW Watermark in Background */}
                  <div className="absolute right-6 bottom-4 pointer-events-none select-none text-slate-800/30 font-mono font-black text-8xl md:text-9xl tracking-tighter z-0">
                    {snapshot.gameweek === 0 ? "GW 0" : `GW ${snapshot.gameweek}`}
                  </div>

                  {/* Points Scale Axis (Top Header) */}
                  <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 pb-2 mb-2 border-b border-slate-800/80">
                    <div className="w-[210px] shrink-0 font-bold uppercase tracking-wider text-[11px] text-slate-400 flex items-center justify-between pr-3">
                      <span>Sumbu Y: Peringkat</span>
                      <span>Manajer & Tim</span>
                    </div>
                    <div className="flex-1 relative h-4">
                      {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
                        const ptVal = Math.round(barChartMaxVal * pct);
                        return (
                          <div
                            key={idx}
                            className="absolute top-0 -translate-x-1/2 text-[10px] font-mono text-slate-500"
                            style={{ left: `${pct * 100}%` }}
                          >
                            {numberFormat.format(ptVal)}p
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Animated Bars Container */}
                  <div className="relative z-10 flex-1 flex flex-col justify-between gap-1.5 py-1">
                    {/* Background Grid Guidelines */}
                    <div className="absolute inset-0 pointer-events-none flex justify-between ml-[210px]">
                      {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => (
                        <div
                          key={idx}
                          className="h-full border-r border-slate-800/30"
                          style={{ width: idx === 0 ? '0%' : '25%' }}
                        />
                      ))}
                    </div>

                    {top15Managers.map((m) => {
                      const isTarget = activeFocusEntry === m.entry;
                      const hasActiveFocus = activeFocusEntry !== null;
                      const isDimmed = hasActiveFocus && !isTarget;
                      const color = managerColorMap.get(m.entry) || '#38bdf8';
                      const displayVal = metric === 'gw' ? m.points : m.totalPoints;
                      const barWidthPct = Math.max(3, Math.min(100, (displayVal / (barChartMaxVal || 1)) * 100));

                      // Rank delta from previous gameweek
                      const prevRank = previousRanks.get(m.entry);
                      let rankDelta = 0;
                      if (previous !== undefined && prevRank !== undefined) {
                        rankDelta = prevRank - m.rank;
                      }

                      // Gap to leader
                      const leaderPoints = top15Managers[0]?.totalPoints ?? 0;
                      const gapToLeader = m.totalPoints - leaderPoints;

                      const isTop1 = m.rank === 1;
                      const isTop2 = m.rank === 2;
                      const isTop3 = m.rank === 3;

                      return (
                        <motion.div
                          key={m.entry}
                          layout
                          transition={{
                            type: "spring",
                            stiffness: 280,
                            damping: 28,
                          }}
                          onClick={() => setPinnedEntry(pinnedEntry === m.entry ? null : m.entry)}
                          onMouseEnter={() => setHoveredEntry(m.entry)}
                          onMouseLeave={() => setHoveredEntry(null)}
                          className={`group relative flex items-center gap-2.5 h-[34px] rounded-lg px-2 cursor-pointer transition-all ${
                            isTarget
                              ? 'bg-amber-400/20 border border-amber-400/60 shadow-lg ring-1 ring-amber-400/50 z-20'
                              : isDimmed
                              ? 'opacity-25'
                              : 'hover:bg-slate-900/60 border border-transparent hover:border-slate-800 z-10'
                          }`}
                        >
                          {/* Sumbu Y Kiri: Peringkat #1..#15 */}
                          <div className="flex items-center gap-2 w-[210px] shrink-0">
                            <span
                              className={`w-6 h-6 rounded-md flex items-center justify-center font-mono font-black text-xs shrink-0 shadow-sm ${
                                isTop1
                                  ? 'bg-amber-400 text-slate-950 shadow-amber-400/30 ring-1 ring-amber-300'
                                  : isTop2
                                  ? 'bg-slate-300 text-slate-950'
                                  : isTop3
                                  ? 'bg-amber-700 text-white'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              #{m.rank}
                            </span>

                            {/* Delta Indicator */}
                            <div className="w-5 shrink-0 text-center font-mono text-[10px] font-bold">
                              {snapshot.gameweek === 0 ? (
                                <span className="text-slate-600">—</span>
                              ) : rankDelta > 0 ? (
                                <span className="text-emerald-400 flex items-center justify-center" title={`Naik ${rankDelta} peringkat`}>
                                  ▲{rankDelta}
                                </span>
                              ) : rankDelta < 0 ? (
                                <span className="text-rose-400 flex items-center justify-center" title={`Turun ${Math.abs(rankDelta)} peringkat`}>
                                  ▼{Math.abs(rankDelta)}
                                </span>
                              ) : (
                                <span className="text-slate-600">—</span>
                              )}
                            </div>

                            {/* Team & Manager */}
                            <div className="min-w-0 flex-1 pr-1">
                              <p className="text-xs font-bold text-slate-200 truncate group-hover:text-white leading-tight">
                                {m.team}
                              </p>
                              <p className="text-[10px] text-slate-400 truncate leading-tight">
                                {m.manager}
                              </p>
                            </div>
                          </div>

                          {/* Horizontal Bar Track */}
                          <div className="flex-1 relative h-6 bg-slate-900/80 rounded-md overflow-hidden flex items-center border border-slate-800/80">
                            <div
                              className="h-full rounded-md transition-[width] duration-300 ease-out flex items-center px-2 relative"
                              style={{
                                width: `${barWidthPct}%`,
                                backgroundColor: color,
                                boxShadow: isTarget ? `0 0 16px ${color}88` : undefined,
                              }}
                            >
                              {/* Shimmer gradient */}
                              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none" />
                            </div>

                            {/* Points text badge floating on bar */}
                            <div className="absolute left-2 flex items-center gap-2 pointer-events-none text-xs font-mono font-bold drop-shadow">
                              <span className="text-white bg-slate-950/85 px-1.5 py-0.5 rounded text-[11px] border border-slate-700/60 shadow">
                                {numberFormat.format(displayVal)} pts
                              </span>
                              {metric !== 'gw' && m.rank > 1 && gapToLeader < 0 && (
                                <span className="text-slate-300 text-[10px] font-medium hidden sm:inline bg-slate-900/70 px-1 rounded">
                                  {gapToLeader} pts
                                </span>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>

                  {/* Footer Bar Chart */}
                  <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-800/70 mt-2">
                    <span>Bar Chart Race • Sumbu Y Kiri: 15 Manajer Teratas • Animasi Reordering Smooth</span>
                    <span>{snapshot.gameweek === 0 ? "Garis Start (GW 0)" : `Posisi Aktif Gameweek ${snapshot.gameweek}`}</span>
                  </div>
                </div>
              ) : (
                /* LINE CHART RACE WITH RIGHT BADGES OVERLAY */
                <div className="relative w-full h-[640px] bg-slate-950/85 p-3 rounded-xl border border-slate-800 my-4 overflow-hidden">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: TOP_MARGIN, right: 195, left: 12, bottom: BOTTOM_MARGIN }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                      <XAxis 
                        dataKey="gw" 
                        stroke="#94a3b8" 
                        fontSize={11} 
                        tickLine={false} 
                        dy={5}
                      />
                      <YAxis 
                        stroke="#94a3b8" 
                        fontSize={11} 
                        reversed={metric === 'rank'}
                        domain={metric === 'rank' ? [1, 15] : yAxisDomain} 
                        ticks={
                          metric === 'rank'
                            ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
                            : undefined
                        }
                        allowDataOverflow={metric === 'rank'}
                        tickLine={false} 
                        allowDecimals={false}
                        width={44}
                        dx={-2}
                        tickFormatter={(v) => metric === 'rank' ? `#${v}` : numberFormat.format(v)}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '0.75rem',
                          color: '#f8fafc',
                          boxShadow: '0 10px 20px -3px rgba(0, 0, 0, 0.7)',
                          maxHeight: '340px',
                          overflowY: 'auto',
                          padding: '10px 14px',
                        }}
                        itemStyle={{ color: '#f8fafc', fontSize: '11px', padding: '1px 0' }}
                        labelStyle={{ color: '#38bdf8', fontWeight: 'bold', marginBottom: '4px' }}
                        formatter={(value: any, name: any) => [
                          metric === 'rank' ? `Peringkat #${value}` : `${numberFormat.format(value)} pts`,
                          name
                        ]}
                      />

                      {allManagers.map((m) => {
                        const color = managerColorMap.get(m.entry) || '#38bdf8';
                        const isTarget = activeFocusEntry === m.entry;
                        const hasActiveFocus = activeFocusEntry !== null;

                        // Line thickness and opacity based on focus state
                        let strokeWidth = 1.5;
                        let opacity = 0.75;

                        if (hasActiveFocus) {
                          if (isTarget) {
                            strokeWidth = 3.5;
                            opacity = 1;
                          } else {
                            strokeWidth = 1;
                            opacity = 0.15;
                          }
                        } else {
                          // Top 3 in current snapshot get a slight boost
                          const currentRankObj = snapshot.managers.find((x) => x.entry === m.entry);
                          if (currentRankObj && currentRankObj.rank <= 3) {
                            strokeWidth = 2.4;
                            opacity = 0.95;
                          }
                        }

                        return (
                          <Line
                            key={m.entry}
                            type="monotone"
                            dataKey={m.team}
                            name={`${m.team} (${m.manager})`}
                            stroke={color}
                            strokeWidth={strokeWidth}
                            strokeOpacity={opacity}
                            dot={false}
                            activeDot={{ r: 6, fill: color, stroke: '#fff', strokeWidth: 2 }}
                            isAnimationActive={true}
                            animationDuration={350}
                            connectNulls={true}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>

                  {/* ANTI-OVERLAP END-OF-LINE BADGES (RIGHT COLUMN OVERLAY) */}
                  <div 
                    className="absolute top-0 right-0 w-[190px] h-full pointer-events-none pr-2.5 overflow-hidden"
                    style={{ top: 0 }}
                  >
                    {antiOverlapBadges.map((badge) => {
                      const isTarget = activeFocusEntry === badge.entry;
                      const hasActiveFocus = activeFocusEntry !== null;
                      const isTop3 = badge.rank <= 3;

                      return (
                        <div
                          key={badge.entry}
                          onClick={() => setPinnedEntry(pinnedEntry === badge.entry ? null : badge.entry)}
                          onMouseEnter={() => setHoveredEntry(badge.entry)}
                          onMouseLeave={() => setHoveredEntry(null)}
                          className={`absolute left-0 cursor-pointer pointer-events-auto transition-all flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] select-none ${
                            isTarget
                              ? 'bg-amber-400 text-slate-950 font-black shadow-lg scale-105 z-30 border-amber-300 ring-2 ring-amber-400/50'
                              : hasActiveFocus
                              ? 'opacity-25 bg-slate-900/80 text-slate-400 border-slate-800'
                              : isTop3
                              ? 'bg-slate-900/95 text-white font-bold border-amber-500/50 shadow'
                              : 'bg-slate-900/90 text-slate-300 hover:text-white border-slate-800 hover:border-slate-600'
                          }`}
                          style={{
                            top: `${badge.adjustedY - 10}px`,
                            maxWidth: '185px',
                          }}
                          title={`${badge.rank}. ${badge.team} (${badge.manager})`}
                        >
                          <span 
                            className="w-2 h-2 rounded-full shrink-0 shadow-sm" 
                            style={{ backgroundColor: badge.color }} 
                          />
                          <span className="font-mono font-bold text-[9px] shrink-0 opacity-80">
                            #{badge.rank}
                          </span>
                          <span className="truncate max-w-[85px] leading-tight">
                            {badge.team}
                          </span>
                          <span className="font-mono font-bold text-[10px] ml-auto shrink-0 text-cyan-300">
                            {metric === 'rank' ? `${badge.totalPoints}p` : `${badge.val}p`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <footer className="race-chart-footer mt-5">
                <span>{chartType === 'bar' ? 'Top 15 Bar Chart Race' : 'All Managers Line Race'} • Sumbu Y Kiri: Top 15 Peringkat (#1 Teratas)</span>
                <span>Data resmi bersumber langsung dari FPL API</span>
              </footer>
            </section>
          </>
        )}

        <footer className="race-footer">
          <span>Data bersumber dari Fantasy Premier League API (League ID: {data?.leagueId || 134820}).</span>
          <span>Last loaded: {data?.generatedAt ? new Date(data.generatedAt).toLocaleString("id-ID") : "—"}</span>
        </footer>
      </div>

      <style jsx global>{`
        .race-page{min-height:100vh;background:#080d18;color:#f8fafc;padding:26px 18px 50px;font-family:Arial,Helvetica,sans-serif}
        .race-wrap{max-width:1300px;margin:0 auto}
        .race-header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:28px}
        .race-back,.race-refresh{display:inline-flex;align-items:center;gap:8px;color:#aebbd0;font-size:13px;text-decoration:none;background:transparent;border:1px solid #26334a;border-radius:10px;padding:10px 13px;cursor:pointer}
        .race-back:hover,.race-refresh:hover{color:#fff;border-color:#64748b}
        .race-brand{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:900;letter-spacing:1px}
        .race-brand small{display:block;color:#f5c451;font-size:9px;letter-spacing:2px;margin-top:3px}
        .race-brand-icon{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:#f5c451;color:#111827}
        .race-hero{padding:38px 40px 30px;border:1px solid #29354b;border-radius:20px;background:radial-gradient(ellipse at 80% 10%,#28315d 0%,#111b31 45%,#0d1423 100%);margin-bottom:18px}
        .race-eyebrow,.race-label{font-size:10px;font-weight:800;letter-spacing:1.8px;color:#9fb1ce}
        .live-dot{display:inline-block;width:7px;height:7px;background:#34d399;border-radius:50%;margin-right:8px;box-shadow:0 0 12px #34d399}
        .race-hero h1{font-size:clamp(32px,5vw,54px);letter-spacing:-2px;margin:15px 0 8px;line-height:1.05}
        .race-hero h1 em{font-style:normal;color:#f5c451}
        .race-hero>p{max-width:680px;color:#aebbd0;font-size:14px;line-height:1.7;margin:0}
        .race-stats{display:flex;gap:36px;margin-top:28px;flex-wrap:wrap}
        .race-stats div{display:grid;grid-template-columns:20px auto;column-gap:8px;align-items:center}
        .race-stats svg{color:#f5c451;grid-row:span 2}
        .race-stats strong{font-size:19px}
        .race-stats span{font-size:10px;color:#8fa0ba}
        .race-control-card,.race-chart-card{background:#101827;border:1px solid #26334a;border-radius:18px;padding:24px;margin-top:18px}
        .race-control-top,.race-chart-heading{display:flex;align-items:center;justify-content:space-between;gap:16px}
        .race-control-top h2,.race-chart-heading h2{font-size:22px;margin:7px 0 4px}
        .race-control-top p{font-size:12px;color:#91a0b8;margin:0}
        .race-gw-pill{border:1px solid #66552a;background:#2a2416;color:#f5c451;padding:10px 14px;border-radius:12px;font-weight:800;font-size:14px}
        .race-gw-pill span{color:#9c8957;font-weight:500}
        .race-timeline{margin:24px 0 8px}
        .race-timeline input{width:100%;accent-color:#f5c451;cursor:pointer}
        .race-timeline-labels{display:flex;justify-content:space-between;color:#8392a9;font-size:10px;margin-top:5px}
        .race-controls{display:flex;align-items:center;gap:9px;margin-top:17px;flex-wrap:wrap}
        .race-controls button{display:inline-flex;align-items:center;justify-content:center;gap:7px;background:#1b273b;color:#dce5f3;border:1px solid #34445f;border-radius:9px;padding:10px 14px;cursor:pointer;font-size:12px}
        .race-controls .race-play{background:#f5c451;border-color:#f5c451;color:#171717;font-weight:800;min-width:130px}
        .race-speed{display:flex;align-items:center;gap:8px;margin-left:auto;color:#91a0b8;font-size:11px}
        .race-speed select{background:#1b273b;color:#fff;border:1px solid #34445f;border-radius:8px;padding:8px}
        .race-sort-note{color:#8493aa;font-size:11px}
        .legend-gold{background:#f5c451;width:8px;height:8px;border-radius:50%;display:inline-block}
        .legend-silver{background:#b9c6d8;width:8px;height:8px;border-radius:50%;display:inline-block}
        .legend-bronze{background:#c88b61;width:8px;height:8px;border-radius:50%;display:inline-block}
        .legend-blue{background:#38bdf8;width:8px;height:8px;border-radius:50%;display:inline-block}
        .race-chart-footer,.race-footer{display:flex;justify-content:space-between;gap:12px;color:#77869e;font-size:10px;margin-top:15px}
        .race-footer{padding:20px 4px}
        .race-error,.race-loading{margin:18px 0;padding:24px;border:1px solid #7f3341;background:#291722;border-radius:14px;color:#fecdd3}
        .race-error p,.race-loading p{font-size:13px;color:#d5aeb7}
        .race-error button{padding:8px 12px;border-radius:8px;border:0;background:#fda4af;color:#241018;font-weight:700;cursor:pointer}
        .race-loading{border-color:#34445f;background:#101827;color:#dce5f3;text-align:center}
        .race-loader{display:block;width:24px;height:24px;border:3px solid #34445f;border-top-color:#f5c451;border-radius:50%;animation:race-spin .8s linear infinite;margin:0 auto 12px}
        .spin{animation:race-spin .8s linear infinite}
        @keyframes race-spin{to{transform:rotate(360deg)}}
        @media(max-width:700px){.race-page{padding:16px 10px 30px}.race-header{flex-wrap:wrap}.race-brand{order:-1;width:100%;justify-content:center;margin-bottom:8px}.race-hero{padding:26px 22px}.race-control-card,.race-chart-card{padding:17px 13px}.race-sort-note{display:none}.race-footer{font-size:9px;flex-direction:column}.race-controls{gap:6px}.race-controls button{padding:8px 10px;font-size:11px}.race-controls .race-play{min-width:105px}.race-speed{font-size:10px;width:100%;margin-left:0;margin-top:6px}}
      `}</style>
    </main>
  );
}
