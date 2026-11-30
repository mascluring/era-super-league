import { NextResponse } from 'next/server';
import { getLeague, getEntryHistory, LEAGUE_ID, type Standing } from '@/lib/fpl';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

type HistoryRow = { event: number; points: number; total_points: number; rank?: number };
type ManagerHistory = { current?: HistoryRow[] };

export async function GET() {
  const started = Date.now();

  try {
    // FPL classic standings return 50 managers per page. Read every page.
    const managers: Standing[] = [];
    let page = 1;
    let hasNext = true;
    let league: any = null;

    while (hasNext) {
      if (page > 20) throw new Error('Pagination melebihi batas aman 1.000 manager.');
      const response = await getLeague(page);
      league = response.league ?? league;

      const rows = response.standings?.results ?? [];
      if (!rows.length && response.standings?.has_next) {
        throw new Error(`Halaman klasemen ${page} kosong tetapi masih ada halaman berikutnya.`);
      }

      managers.push(...rows);
      hasNext = Boolean(response.standings?.has_next);
      page += 1;
    }

    const uniqueManagers = Array.from(
      new Map(managers.map((manager) => [manager.entry, manager])).values()
    );

    if (!uniqueManagers.length) {
      throw new Error('FPL tidak mengembalikan manager untuk mini-league ini.');
    }

    // Fetch manager histories in small batches to avoid flooding the FPL API.
    const histories = new Map<number, ManagerHistory>();
    const failed: number[] = [];
    const batchSize = 12;

    for (let i = 0; i < uniqueManagers.length; i += batchSize) {
      const batch = uniqueManagers.slice(i, i + batchSize);
      const results = await Promise.allSettled(
        batch.map((manager) => getEntryHistory(manager.entry))
      );

      results.forEach((result, index) => {
        const entry = batch[index].entry;
        if (result.status === 'fulfilled') {
          histories.set(entry, result.value as ManagerHistory);
        } else {
          failed.push(entry);
        }
      });
    }

    // Do not return a misleading partial race if any manager history failed.
    if (failed.length) {
      throw new Error(
        `Riwayat ${failed.length} manager gagal dimuat. Silakan refresh; grafik parsial tidak ditampilkan agar hasil tetap akurat.`
      );
    }

    const gameweeks = Array.from(
      new Set(
        Array.from(histories.values()).flatMap((history) =>
          (history.current ?? []).map((row) => row.event)
        )
      )
    ).sort((a, b) => a - b);

    if (!gameweeks.length) {
      throw new Error('Riwayat Gameweek belum tersedia dari FPL.');
    }

    const managerRows = uniqueManagers.map((manager) => ({
      entry: manager.entry,
      team: manager.entry_name,
      manager: manager.player_name ?? 'Manager',
    }));

    const snapshots = gameweeks.map((gameweek) => {
      const rows = managerRows
        .map((manager) => {
          const history = histories.get(manager.entry)?.current ?? [];
          const record = history.find((item) => item.event === gameweek);

          return {
            ...manager,
            points: record?.points ?? 0,
            totalPoints: record?.total_points ?? 0,
          };
        })
        .sort(
          (a, b) =>
            b.totalPoints - a.totalPoints || a.team.localeCompare(b.team)
        );

      return {
        gameweek,
        managers: rows.map((row, index) => ({ ...row, rank: index + 1 })),
      };
    });

    const initialSnapshot = {
      gameweek: 0,
      managers: managerRows.map((manager) => ({
        ...manager,
        points: 0,
        totalPoints: 0,
        rank: 1,
      })),
    };

    const allGameweeks = [0, ...gameweeks];
    const allSnapshots = [initialSnapshot, ...snapshots];

    return NextResponse.json(
      {
        ok: true,
        leagueId: LEAGUE_ID,
        leagueName: league?.name ?? 'Era Super League',
        managerCount: managerRows.length,
        gameweeks: allGameweeks,
        latestGameweek: gameweeks[gameweeks.length - 1],
        snapshots: allSnapshots,
        source: 'Fantasy Premier League API',
        generatedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
      },
      { headers: { 'Cache-Control': 's-maxage=300, stale-while-revalidate=600' } }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        ok: false,
        leagueId: LEAGUE_ID,
        error: error?.message ?? 'Gagal mengambil data race chart dari FPL.',
        durationMs: Date.now() - started,
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
