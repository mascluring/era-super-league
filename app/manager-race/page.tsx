"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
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
} from "lucide-react";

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

function rankColor(rank: number) {
  if (rank === 1) return "#f5c451";
  if (rank === 2) return "#b9c6d8";
  if (rank === 3) return "#c88b61";
  return "#38bdf8";
}

export default function ManagerRacePage() {
  const [data, setData] = useState<RaceData | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(900);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

      setData(json);
      setIndex(Math.max(0, (json.snapshots?.length ?? 1) - 1));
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
      setIndex((current) => Math.min(current + 1, data.snapshots.length - 1));
    }, speed);

    return () => window.clearInterval(timer);
  }, [playing, speed, data]);

  useEffect(() => {
    if (playing && data?.snapshots?.length && index >= data.snapshots.length - 1) {
      setPlaying(false);
    }
  }, [playing, index, data]);

  const snapshot = data?.snapshots?.[index];
  const previous = index > 0 ? data?.snapshots?.[index - 1] : undefined;
  const previousRanks = useMemo(() => {
    return new Map(
      (previous?.managers ?? []).map((manager) => [manager.entry, manager.rank])
    );
  }, [previous]);

  const maxPoints = Math.max(
    1,
    ...(snapshot?.managers ?? []).map((manager) => manager.totalPoints)
  );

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

  return (
    <main className="race-page">
      <div className="race-wrap">
        <header className="race-header">
          <Link href="/" className="race-back">
            <ArrowLeft size={16} /> Dashboard utama
          </Link>
          <div className="race-brand">
            <span className="race-brand-icon"><Trophy size={19} /></span>
            <span>ERA SUPER LEAGUE <small>MANAGER RACE</small></span>
          </div>
          <button className="race-refresh" onClick={loadData} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} />
            {loading ? "Memuat" : "Refresh data"}
          </button>
        </header>

        <section className="race-hero">
          <div className="race-eyebrow"><span className="live-dot" /> FPL LIVE DATA · LEAGUE ID 134820</div>
          <h1>The Race <em>for the Title.</em></h1>
          <p>
            Perjalanan seluruh manager Era Super League dari Gameweek pertama
            hingga Gameweek terbaru. Siapa memimpin, siapa mengejar?
          </p>
          <div className="race-stats">
            <div><Users size={17} /><strong>{data ? numberFormat.format(data.managerCount) : "—"}</strong><span>Manager</span></div>
            <div><BarChart3 size={17} /><strong>{data ? data.latestGameweek : "—"}</strong><span>Gameweek terbaru</span></div>
            <div><Trophy size={17} /><strong>{snapshot?.managers?.[0]?.totalPoints != null ? numberFormat.format(snapshot.managers[0].totalPoints) : "—"}</strong><span>Poin pemimpin</span></div>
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
            <strong>Mengambil klasemen dan riwayat semua manager…</strong>
            <p>Permintaan dilakukan bertahap agar API FPL tidak dibebani sekaligus.</p>
          </section>
        )}

        {data && snapshot && (
          <>
            <section className="race-control-card">
              <div className="race-control-top">
                <div>
                  <span className="race-label">CURRENT SNAPSHOT</span>
                  <h2>Gameweek {snapshot.gameweek}</h2>
                  <p>{data.leagueName} · {data.managerCount} manager ditampilkan</p>
                </div>
                <div className="race-gw-pill">GW {snapshot.gameweek} <span>/ {data.latestGameweek}</span></div>
              </div>

              <div className="race-timeline">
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
                  <span>GW {data.gameweeks[0]}</span>
                  <span>GW {data.latestGameweek}</span>
                </div>
              </div>

              <div className="race-controls">
                <button aria-label="Ke GW pertama" onClick={goToStart}><SkipBack size={17} /></button>
                <button className="race-play" onClick={togglePlay}>
                  {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
                  {playing ? "Pause" : index === data.snapshots.length - 1 ? "Replay race" : "Play race"}
                </button>
                <button aria-label="Ke GW terakhir" onClick={goToEnd}><SkipForward size={17} /></button>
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

            <section className="race-chart-card">
              <div className="race-chart-heading">
                <div>
                  <span className="race-label">LIVE LEADERBOARD</span>
                  <h2>Manager standings</h2>
                </div>
                <span className="race-sort-note">Urutan berubah mengikuti total poin</span>
              </div>

              <div className="race-chart-legend">
                <span><i className="legend-gold" /> 1st</span>
                <span><i className="legend-silver" /> 2nd</span>
                <span><i className="legend-bronze" /> 3rd</span>
                <span><i className="legend-blue" /> Other managers</span>
              </div>

              <div className="race-list">
                {snapshot.managers.map((manager) => {
                  const oldRank = previousRanks.get(manager.entry);
                  const movement = oldRank == null ? null : oldRank - manager.rank;
                  const width = Math.max(1.5, (manager.totalPoints / maxPoints) * 100);

                  return (
                    <div className="race-row" key={manager.entry}>
                      <div className="race-rank">{String(manager.rank).padStart(2, "0")}</div>
                      <div className="race-manager">
                        <strong title={manager.team}>{manager.team}</strong>
                        <span title={manager.manager}>{manager.manager}</span>
                      </div>
                      <div className="race-bar-track">
                        <div
                          className="race-bar"
                          style={{
                            width: `${width}%`,
                            background: `linear-gradient(90deg, ${rankColor(manager.rank)}88, ${rankColor(manager.rank)})`,
                          }}
                        />
                      </div>
                      <div className="race-points">
                        <strong>{numberFormat.format(manager.totalPoints)}</strong>
                        <span>pts</span>
                      </div>
                      <div className={`race-movement ${movement == null ? "neutral" : movement > 0 ? "up" : movement < 0 ? "down" : "neutral"}`}>
                        {movement == null ? "—" : movement > 0 ? `▲ ${movement}` : movement < 0 ? `▼ ${Math.abs(movement)}` : "–"}
                      </div>
                    </div>
                  );
                })}
              </div>
              <footer className="race-chart-footer">
                <span>Menampilkan {snapshot.managers.length} dari {data.managerCount} manager</span>
                <span>Movement dibandingkan GW sebelumnya</span>
              </footer>
            </section>
          </>
        )}

        <footer className="race-footer">
          <span>Data bersumber dari Fantasy Premier League API.</span>
          <span>Last loaded: {data?.generatedAt ? new Date(data.generatedAt).toLocaleString("id-ID") : "—"}</span>
        </footer>
      </div>

      <style jsx global>{`
        .race-page{min-height:100vh;background:#080d18;color:#f8fafc;padding:26px 18px 50px;font-family:Arial,Helvetica,sans-serif}
        .race-wrap{max-width:1180px;margin:0 auto}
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
        .race-hero>p{max-width:640px;color:#aebbd0;font-size:14px;line-height:1.7;margin:0}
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
        .race-controls{display:flex;align-items:center;gap:9px;margin-top:17px}
        .race-controls button{display:inline-flex;align-items:center;justify-content:center;gap:7px;background:#1b273b;color:#dce5f3;border:1px solid #34445f;border-radius:9px;padding:10px 12px;cursor:pointer}
        .race-controls .race-play{background:#f5c451;border-color:#f5c451;color:#171717;font-weight:800;min-width:125px}
        .race-speed{display:flex;align-items:center;gap:8px;margin-left:auto;color:#91a0b8;font-size:11px}
        .race-speed select{background:#1b273b;color:#fff;border:1px solid #34445f;border-radius:8px;padding:8px}
        .race-chart-card{padding:24px}
        .race-chart-heading h2{margin-bottom:0}
        .race-sort-note{color:#8493aa;font-size:11px}
        .race-chart-legend{display:flex;gap:18px;flex-wrap:wrap;color:#91a0b8;font-size:10px;margin:18px 0 14px}
        .race-chart-legend span{display:flex;align-items:center;gap:6px}
        .race-chart-legend i{display:inline-block;width:8px;height:8px;border-radius:50%}
        .legend-gold{background:#f5c451}.legend-silver{background:#b9c6d8}.legend-bronze{background:#c88b61}.legend-blue{background:#38bdf8}
        .race-list{max-height:690px;overflow:auto;padding-right:5px}
        .race-row{display:grid;grid-template-columns:34px minmax(130px,190px) minmax(70px,1fr) 76px 64px;align-items:center;gap:12px;padding:9px 4px;border-bottom:1px solid #202c40;min-height:48px}
        .race-rank{font-size:12px;font-weight:900;color:#8fa0ba;text-align:center;font-variant-numeric:tabular-nums}
        .race-manager{min-width:0;display:flex;flex-direction:column;gap:3px}
        .race-manager strong{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .race-manager span{font-size:10px;color:#8594aa;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .race-bar-track{height:13px;background:#1b2739;border-radius:20px;overflow:hidden}
        .race-bar{height:100%;border-radius:20px;transition:width .55s cubic-bezier(.2,.8,.2,1),background .3s}
        .race-points{display:flex;align-items:baseline;justify-content:flex-end;gap:4px;font-variant-numeric:tabular-nums}
        .race-points strong{font-size:13px}.race-points span{font-size:9px;color:#8090a8}
        .race-movement{text-align:right;font-size:10px;font-weight:800;font-variant-numeric:tabular-nums}
        .race-movement.up{color:#34d399}.race-movement.down{color:#fb7185}.race-movement.neutral{color:#718096}
        .race-chart-footer,.race-footer{display:flex;justify-content:space-between;gap:12px;color:#77869e;font-size:10px;margin-top:15px}
        .race-footer{padding:20px 4px}
        .race-error,.race-loading{margin:18px 0;padding:24px;border:1px solid #7f3341;background:#291722;border-radius:14px;color:#fecdd3}
        .race-error p,.race-loading p{font-size:13px;color:#d5aeb7}
        .race-error button{padding:8px 12px;border-radius:8px;border:0;background:#fda4af;color:#241018;font-weight:700;cursor:pointer}
        .race-loading{border-color:#34445f;background:#101827;color:#dce5f3;text-align:center}
        .race-loader{display:block;width:24px;height:24px;border:3px solid #34445f;border-top-color:#f5c451;border-radius:50%;animation:race-spin .8s linear infinite;margin:0 auto 12px}
        .spin{animation:race-spin .8s linear infinite}
        @keyframes race-spin{to{transform:rotate(360deg)}}
        @media(max-width:700px){.race-page{padding:16px 10px 30px}.race-header{flex-wrap:wrap}.race-brand{order:-1;width:100%;justify-content:center;margin-bottom:8px}.race-hero{padding:26px 22px}.race-control-card,.race-chart-card{padding:17px 13px}.race-sort-note{display:none}.race-row{grid-template-columns:25px minmax(88px,1fr) minmax(50px,.8fr) 55px 43px;gap:7px;padding:8px 0}.race-manager strong{font-size:10px}.race-manager span{font-size:9px}.race-points strong{font-size:11px}.race-points span{display:none}.race-movement{font-size:9px}.race-bar-track{height:10px}.race-chart-footer,.race-footer{font-size:9px;flex-direction:column}.race-controls{gap:6px}.race-controls button{padding:9px}.race-controls .race-play{min-width:100px}.race-speed{font-size:10px}}
      `}</style>
    </main>
  );
}
