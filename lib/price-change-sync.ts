import { createClient } from '@supabase/supabase-js';
import { getBootstrap } from '@/lib/fpl';
import {
  sendPriceChangeEmail,
  type EmailSendResult,
  type PriceChangeRecord,
} from '@/lib/price-change-email';

const noCacheFetch: typeof fetch = (input, init) => {
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined)
  );
  headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  headers.set('Pragma', 'no-cache');
  return fetch(input, { ...init, cache: 'no-store', headers });
};

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl) throw new Error('NEXT_PUBLIC_SUPABASE_URL environment variable is required');
  if (!supabaseKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable is required');
  }
  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: noCacheFetch },
  });
}

export function getTodayWibDateStr(): string {
  const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return todayWib.toISOString().split('T')[0];
}

const lastManualEmailSentAt = new Map<string, number>();
const MANUAL_EMAIL_COOLDOWN_MS = 5 * 60 * 1000;

export type SyncPriceChangesResult = {
  ok: true;
  dateStr: string;
  message: string;
  insertedCount: number;
  risersCount: number;
  fallersCount: number;
  email: EmailSendResult & { skippedCooldown?: boolean };
  data: PriceChangeRecord[];
};

export async function syncPriceChangesAndNotify(options?: {
  sendTodayIfAlreadySaved?: boolean;
}): Promise<SyncPriceChangesResult> {
  const sendTodayIfAlreadySaved = Boolean(options?.sendTodayIfAlreadySaved);
  const supabase = getSupabaseAdmin();
  const dateStr = getTodayWibDateStr();
  const recordsToInsert: PriceChangeRecord[] = [];
  let fplFetchError: string | null = null;

  try {
    const boot = await getBootstrap();
    const elements = boot?.elements || [];
    const teamsMap = new Map<number, any>((boot?.teams || []).map((t: any) => [t.id, t]));

    const candidates = elements.filter(
      (el: any) => el.cost_change_event !== 0 || el.cost_change_event_fall > 0
    );
    const playerIds = candidates.map((el: any) => el.id);

    if (playerIds.length > 0) {
      const { data: lastChanges, error: lastChangesError } = await supabase
        .from('price_changes')
        .select('player_id, now_cost, change_type, change_date')
        .in('player_id', playerIds)
        .order('change_date', { ascending: false })
        .order('id', { ascending: false });

      if (lastChangesError) {
        throw new Error(`Database Error: ${lastChangesError.message}`);
      }

      const lastChangesMap = new Map<
        number,
        { now_cost: number; change_type: string; change_date: string }
      >();
      lastChanges?.forEach((row: any) => {
        if (!lastChangesMap.has(row.player_id)) {
          lastChangesMap.set(row.player_id, {
            now_cost: Number(row.now_cost),
            change_type: row.change_type,
            change_date: row.change_date,
          });
        }
      });

      candidates.forEach((el: any) => {
        const costChange = el.cost_change_event || 0;
        const costChangeFall = el.cost_change_event_fall || 0;
        const nowCost = Number((el.now_cost / 10).toFixed(1));
        const team = teamsMap.get(el.team) || {};
        const isRiser = costChange > 0;
        const changeType = isRiser ? 'Riser' : 'Faller';

        const lastRecord = lastChangesMap.get(el.id);
        const alreadySavedToday = lastRecord?.change_date === dateStr;
        const shouldInsert =
          !alreadySavedToday &&
          (!lastRecord || lastRecord.now_cost !== nowCost || lastRecord.change_type !== changeType);

        if (shouldInsert) {
          const priceChangeVal = isRiser
            ? Number((costChange * 0.1).toFixed(1))
            : -Number((Math.abs(costChangeFall || costChange) * 0.1).toFixed(1));

          recordsToInsert.push({
            player_id: el.id,
            web_name: el.web_name,
            team_short_name: team.short_name || '',
            change_type: changeType,
            price_change: priceChangeVal,
            now_cost: nowCost,
            selected_by_percent: el.selected_by_percent,
            change_date: dateStr,
          });
        }
      });
    }
  } catch (err: any) {
    fplFetchError = err?.message || 'FPL API unavailable';
  }

  if (recordsToInsert.length > 0) {
    const { error } = await supabase
      .from('price_changes')
      .upsert(recordsToInsert, { onConflict: 'player_id,change_date' });

    if (error) {
      throw new Error(`Database Error: ${error.message}`);
    }

    const risers = recordsToInsert.filter((r) => r.change_type === 'Riser' || r.price_change > 0);
    const fallers = recordsToInsert.filter((r) => r.change_type === 'Faller' || r.price_change < 0);
    const emailResult = await sendPriceChangeEmail({ dateStr, risers, fallers });
    if (emailResult.sent) {
      lastManualEmailSentAt.set(dateStr, Date.now());
    }

    return {
      ok: true,
      dateStr,
      message: `Berhasil menyimpan ${recordsToInsert.length} perubahan harga harian.`,
      insertedCount: recordsToInsert.length,
      risersCount: risers.length,
      fallersCount: fallers.length,
      email: emailResult,
      data: recordsToInsert,
    };
  }

  // No new rows inserted today (or FPL API blocked) — check today's existing Supabase rows
  const { data: todayRows, error: todayErr } = await supabase
    .from('price_changes')
    .select('player_id, web_name, team_short_name, change_type, price_change, now_cost, selected_by_percent, change_date')
    .eq('change_date', dateStr)
    .order('id', { ascending: false });

  if (todayErr) {
    throw new Error(`Database Error: ${todayErr.message}`);
  }

  const todayRecords: PriceChangeRecord[] = (todayRows || []).map((r: any) => ({
    player_id: r.player_id,
    web_name: r.web_name,
    team_short_name: r.team_short_name,
    change_type: r.change_type,
    price_change: Number(r.price_change),
    now_cost: Number(r.now_cost),
    selected_by_percent: r.selected_by_percent,
    change_date: r.change_date,
  }));

  if (fplFetchError && todayRecords.length === 0) {
    throw new Error(fplFetchError);
  }

  const risers = todayRecords.filter((r) => r.change_type === 'Riser' || r.price_change > 0);
  const fallers = todayRecords.filter((r) => r.change_type === 'Faller' || r.price_change < 0);

  if (!sendTodayIfAlreadySaved || todayRecords.length === 0) {
    return {
      ok: true,
      dateStr,
      message:
        todayRecords.length > 0
          ? `Data perubahan harga tanggal ${dateStr} sudah tersimpan di Supabase (${todayRecords.length} pemain).`
          : 'Tidak ada perubahan harga baru hari ini.',
      insertedCount: 0,
      risersCount: risers.length,
      fallersCount: fallers.length,
      email: {
        sent: false,
        provider: 'none',
        recipient: (process.env.PRICE_CHANGE_NOTIFY_EMAIL || 'agus.triyono@gmail.com').trim(),
      },
      data: [],
    };
  }

  const lastSent = lastManualEmailSentAt.get(dateStr) || 0;
  if (Date.now() - lastSent < MANUAL_EMAIL_COOLDOWN_MS) {
    return {
      ok: true,
      dateStr,
      message: `Data hari ini (${todayRecords.length} pemain) sudah sinkron dan email baru saja dikirim.`,
      insertedCount: 0,
      risersCount: risers.length,
      fallersCount: fallers.length,
      email: {
        sent: false,
        skippedCooldown: true,
        provider: 'none',
        recipient: (process.env.PRICE_CHANGE_NOTIFY_EMAIL || 'agus.triyono@gmail.com').trim(),
        error: 'Email laporan hari ini baru saja dikirim. Tunggu beberapa menit sebelum mengirim ulang.',
      },
      data: [],
    };
  }

  const emailResult = await sendPriceChangeEmail({ dateStr, risers, fallers });
  if (emailResult.sent) {
    lastManualEmailSentAt.set(dateStr, Date.now());
  }

  return {
    ok: true,
    dateStr,
    message: fplFetchError
      ? `Data hari ini (${todayRecords.length} pemain) diambil dari Supabase (FPL API sempat menolak akses: ${fplFetchError}).`
      : `Data hari ini (${todayRecords.length} pemain) sudah ada di Supabase.`,
    insertedCount: 0,
    risersCount: risers.length,
    fallersCount: fallers.length,
    email: emailResult,
    data: [],
  };
}
