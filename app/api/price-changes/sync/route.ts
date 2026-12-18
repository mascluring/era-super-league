import { NextResponse } from 'next/server';
import { syncPriceChangesAndNotify } from '@/lib/price-change-sync';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

export async function POST() {
  try {
    const result = await syncPriceChangesAndNotify({ sendTodayIfAlreadySaved: true });
    return NextResponse.json(
      {
        ok: true,
        dateStr: result.dateStr,
        message: result.message,
        insertedCount: result.insertedCount,
        risersCount: result.risersCount,
        fallersCount: result.fallersCount,
        email: result.email,
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Gagal sinkronisasi perubahan harga' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
