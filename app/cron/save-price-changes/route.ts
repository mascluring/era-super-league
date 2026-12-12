import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getBootstrap } from '@/lib/fpl';
import { createClient } from '@supabase/supabase-js';
import { sendPriceChangeEmail, type PriceChangeRecord } from '@/lib/price-change-email';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Inisialisasi client Supabase
function getSupabase() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl) throw new Error('NEXT_PUBLIC_SUPABASE_URL environment variable is required');
  if (!supabaseKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable is required');
  return createClient(supabaseUrl, supabaseKey);
}

function isAuthorizedCron(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return true;
  const authHeader = request.headers.get('authorization') || '';
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabase();
    // 1. Ambil data bootstrap dari FPL API
    const boot = await getBootstrap();
    const elements = boot?.elements || [];
    const teamsMap = new Map<number, any>((boot?.teams || []).map((t: any) => [t.id, t]));

    // Format tanggal WIB hari ini (YYYY-MM-DD)
    const todayWib = new Date(new Date().getTime() + 7 * 60 * 60 * 1000);
    const dateStr = todayWib.toISOString().split('T')[0];

    const recordsToInsert: PriceChangeRecord[] = [];

    // 2. Filter pemain yang harganya berubah (cost_change_event !== 0)
    const candidates = elements.filter((el: any) => el.cost_change_event !== 0 || el.cost_change_event_fall > 0);
    const playerIds = candidates.map((el: any) => el.id);

    if (playerIds.length === 0) {
      return NextResponse.json({
        ok: true,
        message: 'Tidak ada perubahan harga hari ini.',
        insertedCount: 0,
        emailSent: false,
      });
    }

    // Fetch last records to avoid duplicates
    const { data: lastChanges, error: lastChangesError } = await supabase
      .from('price_changes')
      .select('player_id, now_cost, change_type, change_date')
      .in('player_id', playerIds)
      .order('change_date', { ascending: false })
      .order('id', { ascending: false });

    if (lastChangesError) {
      throw new Error(`Database Error: ${lastChangesError.message}`);
    }

    const lastChangesMap = new Map<number, { now_cost: number; change_type: string; change_date: string }>();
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
        // Hitung nominal perubahan harga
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

    if (recordsToInsert.length === 0) {
      return NextResponse.json({
        ok: true,
        message: 'Tidak ada perubahan harga baru hari ini.',
        insertedCount: 0,
        emailSent: false,
      });
    }

    // 3. Simpan ke Supabase (menggunakan upsert agar tidak duplicate jika cron berjalan 2x)
    const { error } = await supabase
      .from('price_changes')
      .upsert(recordsToInsert, { onConflict: 'player_id,change_date' });

    if (error) {
      throw new Error(`Database Error: ${error.message}`);
    }

    // 4. Kirim email laporan pemain naik & turun harga setelah data masuk ke Supabase
    const risers = recordsToInsert.filter((r) => r.change_type === 'Riser' || r.price_change > 0);
    const fallers = recordsToInsert.filter((r) => r.change_type === 'Faller' || r.price_change < 0);
    const emailResult = await sendPriceChangeEmail({ dateStr, risers, fallers });

    return NextResponse.json({
      ok: true,
      message: `Berhasil menyimpan ${recordsToInsert.length} perubahan harga harian.`,
      insertedCount: recordsToInsert.length,
      risersCount: risers.length,
      fallersCount: fallers.length,
      email: emailResult,
      data: recordsToInsert,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Gagal menyimpan snapshot perubahan harga' },
      { status: 500 }
    );
  }
}
