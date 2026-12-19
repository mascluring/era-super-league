'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, RefreshCw, TrendingUp, TrendingDown, DollarSign, Clock, AlertCircle, Calendar, Mail, Send, CheckCircle2, Copy, Check } from 'lucide-react';

const getTeamShirtUrl = (shortName: string) => {
  const teamCodes: Record<string, string> = {
    ARS: '3', AVL: '7', BOU: '91', BRE: '94', BHA: '36',
    CHE: '8', COV: '9', CRY: '31', EVE: '11', FUL: '54',
    HUL: '88', IPS: '40', LEE: '2', LIV: '14', MCI: '43',
    MUN: '1', NEW: '4', NFO: '17', TOT: '6', SUN: '56'
  };
  const code = teamCodes[shortName?.toUpperCase()] || '1';
  return `https://fantasy.premierleague.com/dist/img/shirts/standard/shirt_${code}-66.png`;
};

function TeamShirt({ team }: { team: string }) {
  return (
    <img 
      src={getTeamShirtUrl(team)} 
      alt={team} 
      className="w-10 h-10 object-contain drop-shadow-md" 
      loading="lazy" 
    />
  );
}

function formatReadableDate(dateStr?: string | null) {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function buildWhatsAppText(dateLabel: string, risers: any[], fallers: any[]) {
  const sortByOwnership = (a: any, b: any) =>
    Number(b.selectedByPercent || 0) - Number(a.selectedByPercent || 0);

  const sortedRisers = [...risers].sort(sortByOwnership);
  const sortedFallers = [...fallers].sort(sortByOwnership);

  const formatPlayer = (p: any, sign: '+' | '-') =>
    `• *${p.webName}* (${p.teamShortName || '-'}) → £${p.nowCost}m (${sign}${p.priceChange}) | Own: ${p.selectedByPercent}%`;

  const lines: string[] = [
    `*FPL PRICE CHANGES* 📈📉`,
    `📅 ${dateLabel}`,
    '',
    `🟢 *NAIK HARGA (${sortedRisers.length})*`,
    ...(sortedRisers.length > 0
      ? sortedRisers.map((p) => formatPlayer(p, '+'))
      : ['• _Tidak ada pemain naik harga_']),
    '',
    `🔴 *TURUN HARGA (${sortedFallers.length})*`,
    ...(sortedFallers.length > 0
      ? sortedFallers.map((p) => formatPlayer(p, '-'))
      : ['• _Tidak ada pemain turun harga_']),
    '',
    `_Era Super League • Update Harian FPL_`,
  ];

  return lines.join('\n');
}

export default function PriceChangesPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [syncMessage, setSyncMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [dateFilter, setDateFilter] = useState('');
  const dateFilterRef = useRef('');
  const requestIdRef = useRef(0);

  useEffect(() => {
    dateFilterRef.current = dateFilter;
  }, [dateFilter]);

  const loadData = useCallback(async (date?: string, options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    const requestId = ++requestIdRef.current;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const params = new URLSearchParams();
      if (date) params.set('date', date);
      params.set('_t', String(Date.now()));
      const url = `/api/price-changes?${params.toString()}`;
      const res = await fetch(url, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error || `Gagal memuat data (${res.status})`);
      if (requestId === requestIdRef.current) {
        setData(json);
        if (silent) setError('');
      }
    } catch (err: any) {
      if (!silent && requestId === requestIdRef.current) {
        setError(err?.message || 'Gagal memuat data');
      }
    } finally {
      if (!silent && requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData('');
  }, [loadData]);

  useEffect(() => {
    const refreshSilently = () => {
      if (document.visibilityState === 'visible') {
        loadData(dateFilterRef.current, { silent: true });
      }
    };

    const intervalId = window.setInterval(refreshSilently, 60_000);
    window.addEventListener('focus', refreshSilently);
    document.addEventListener('visibilitychange', refreshSilently);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshSilently);
      document.removeEventListener('visibilitychange', refreshSilently);
    };
  }, [loadData]);

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const date = e.target.value;
    setDateFilter(date);
    loadData(date);
  };

  const handleFilterToday = () => {
    const target = data?.todayWib || new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().split('T')[0];
    setDateFilter(target);
    loadData(target);
  };

  const handleClearFilter = () => {
    setDateFilter('');
    loadData('');
  };

  const handleCopyWhatsApp = async () => {
    const targetDate = dateFilter || data?.latestDate;
    const targetRisers = targetDate
      ? risers.filter((p: any) => !p.rawDate || p.rawDate === targetDate)
      : risers;
    const targetFallers = targetDate
      ? fallers.filter((p: any) => !p.rawDate || p.rawDate === targetDate)
      : fallers;

    const dateLabel = targetDate ? formatReadableDate(targetDate) : 'Terbaru';
    const text = buildWhatsAppText(dateLabel, targetRisers, targetFallers);

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        setSyncMessage({ ok: false, text: 'Gagal menyalin teks ke clipboard browser.' });
      }
    }
  };

  const handleSyncAndEmail = async () => {
    setSyncing(true);
    setSyncMessage(null);
    setError('');
    try {
      const res = await fetch('/api/price-changes/sync', { method: 'POST', cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `Sinkronisasi gagal (${res.status})`);
      }

      const emailInfo = json.email;
      let text = `${json.message} (${json.risersCount ?? 0} naik, ${json.fallersCount ?? 0} turun).`;
      if (emailInfo?.sent) {
        text += ` Laporan email terkirim ke ${emailInfo.recipient}.`;
      } else if (emailInfo?.error) {
        text += ` Catatan email: ${emailInfo.error}`;
      }
      setSyncMessage({ ok: Boolean(emailInfo?.sent || json.insertedCount > 0), text });
      await loadData(dateFilter);
    } catch (err: any) {
      setSyncMessage({ ok: false, text: err?.message || 'Gagal melakukan sinkronisasi.' });
    } finally {
      setSyncing(false);
    }
  };

  const risers = data?.risers || [];
  const fallers = data?.fallers || [];

  return (
    <main className="container page-shell py-8">
      <div className="my-4">
        <Link href="/" className="back-link inline-flex items-center gap-2 text-slate-300 hover:text-white">
          <ArrowLeft size={16} /> Kembali ke Klasemen Utama
        </Link>
      </div>

      <header className="card p-6 my-4 bg-slate-900/90 border-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="eyebrow text-amber-400 text-xs font-bold uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <DollarSign size={14} /> FPL DAILY PRICE CHANGES
            </div>
            <h1 className="text-3xl font-black text-white">Perubahan Harga Pemain</h1>
            <p className="text-slate-400 text-sm mt-1">
              Daftar pemain yang mengalami perubahan harga pasar di Fantasy Premier League.
              {data?.latestDate && (
                <span className="block text-xs text-cyan-300 font-semibold mt-1">
                  Update terakhir tercatat: {formatReadableDate(data.latestDate)}
                  {data.latestCounts
                    ? ` (${data.latestCounts.risers} naik, ${data.latestCounts.fallers} turun)`
                    : ''}
                </span>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-4">
              <button
                type="button"
                onClick={handleSyncAndEmail}
                disabled={syncing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs uppercase tracking-wide transition-colors disabled:opacity-60 cursor-pointer"
              >
                {syncing ? <RefreshCw size={14} className="spin" /> : <Send size={14} />}
                {syncing ? 'Menyinkronkan...' : 'Sync FPL & Kirim Email'}
              </button>
              <button
                type="button"
                onClick={() => loadData(dateFilter)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 transition-colors disabled:opacity-60 cursor-pointer"
                title="Muat ulang data terbaru dari Supabase tanpa mengirim email"
              >
                <RefreshCw size={14} className={loading ? 'spin' : ''} />
                Refresh
              </button>
              <button
                type="button"
                onClick={handleCopyWhatsApp}
                disabled={loading || (risers.length === 0 && fallers.length === 0)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs uppercase tracking-wide border transition-colors disabled:opacity-50 cursor-pointer ${
                  copied
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                }`}
                title="Salin ringkasan perubahan harga dalam format WhatsApp yang rapi"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Tersalin (Format WA)!' : 'Copy Format WhatsApp'}
              </button>
              <button
                type="button"
                onClick={handleFilterToday}
                className={`px-3 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  dateFilter && dateFilter === data?.todayWib
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                }`}
              >
                Hari Ini
              </button>
              {dateFilter && (
                <button
                  type="button"
                  onClick={handleClearFilter}
                  className="px-3 py-2 rounded-lg text-xs font-bold bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 cursor-pointer"
                >
                  Semua Tanggal
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <input 
              type="date" 
              value={dateFilter} 
              onChange={handleDateChange}
              className="bg-slate-800 text-white p-2 rounded-lg border border-slate-700"
            />
            <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700 flex items-center gap-3">
              <Clock size={18} className="text-cyan-400 shrink-0" />
              <div className="text-xs">
                <span className="text-slate-400 block font-semibold">JADWAL UPDATE FPL:</span>
                <span className="text-white font-bold">Setiap Hari Pukul 07.10 WIB</span>
              </div>
            </div>
            <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700 flex items-center gap-3">
              <Mail size={18} className="text-emerald-400 shrink-0" />
              <div className="text-xs">
                <span className="text-slate-400 block font-semibold">LAPORAN EMAIL OTOMATIS:</span>
                <span className="text-white font-bold">agus.triyono@gmail.com</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {syncMessage && (
        <div
          className={`card p-4 my-4 flex items-center gap-3 text-sm ${
            syncMessage.ok
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
              : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
          }`}
        >
          {syncMessage.ok ? (
            <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle size={18} className="text-amber-400 shrink-0" />
          )}
          <span>{syncMessage.text}</span>
        </div>
      )}

      {error && (
        <div className="card p-4 my-4 border-rose-500/40 bg-rose-950/30 text-rose-200 flex items-center gap-3 text-sm">
          <AlertCircle size={18} className="text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="card text-center py-16 text-slate-400">
          <RefreshCw className="spin mx-auto mb-3" size={28} /> Memuat data perubahan harga...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 my-6">
          <section className="card p-6 border-emerald-500/30">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <h2 className="text-lg font-bold text-emerald-400 flex items-center gap-2"><TrendingUp size={20} /> Pemain Naik Harga</h2>
              <span className="bg-emerald-500/20 text-emerald-300 font-mono font-bold text-xs px-2.5 py-1 rounded-full border border-emerald-500/30">{risers.length} Pemain</span>
            </div>
            {risers.length > 0 ? (
              <div className="space-y-3">
                {risers.map((p: any, idx: number) => (
                  <div key={`${p.id}-${idx}`} className="flex items-center justify-between bg-slate-950/60 p-3 rounded-xl border border-slate-800 hover:border-emerald-500/40 transition-colors">
                    <div className="flex items-center gap-3">
                      <TeamShirt team={p.teamShortName} />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="bg-slate-800 text-slate-300 text-[10px] font-mono px-2 py-0.5 rounded border border-slate-700 flex items-center gap-1">
                            <Calendar size={10} /> {p.changeDate}
                          </span>
                          <b className="text-white text-sm block">{p.webName}</b>
                        </div>
                        <small className="text-slate-400 text-xs">{p.teamShortName} • Ownership: {p.selectedByPercent}%</small>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-slate-400 block font-mono">£{p.nowCost}m</span>
                      <span className="text-emerald-400 font-bold font-mono text-sm">+£{p.priceChange}m ↗</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="text-center text-slate-500 py-6">Tidak ada data.</p>}
          </section>

          <section className="card p-6 border-rose-500/30">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <h2 className="text-lg font-bold text-rose-400 flex items-center gap-2"><TrendingDown size={20} /> Pemain Turun Harga</h2>
              <span className="bg-rose-500/20 text-rose-300 font-mono font-bold text-xs px-2.5 py-1 rounded-full border border-rose-500/30">{fallers.length} Pemain</span>
            </div>
            {fallers.length > 0 ? (
              <div className="space-y-3">
                {fallers.map((p: any, idx: number) => (
                  <div key={`${p.id}-${idx}`} className="flex items-center justify-between bg-slate-950/60 p-3 rounded-xl border border-slate-800 hover:border-rose-500/40 transition-colors">
                    <div className="flex items-center gap-3">
                      <TeamShirt team={p.teamShortName} />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="bg-slate-800 text-slate-300 text-[10px] font-mono px-2 py-0.5 rounded border border-slate-700 flex items-center gap-1">
                            <Calendar size={10} /> {p.changeDate}
                          </span>
                          <b className="text-white text-sm block">{p.webName}</b>
                        </div>
                        <small className="text-slate-400 text-xs">{p.teamShortName} • Ownership: {p.selectedByPercent}%</small>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-slate-400 block font-mono">£{p.nowCost}m</span>
                      <span className="text-rose-400 font-bold font-mono text-sm">-£{p.priceChange}m ↘</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="text-center text-slate-500 py-6">Tidak ada data.</p>}
          </section>
        </div>
      )}

      <footer className="mt-12 text-center text-xs text-slate-500 pb-6">ERA SUPER LEAGUE • V6.3 Price Changes • League ID 134820</footer>
    </main>
  );
}
