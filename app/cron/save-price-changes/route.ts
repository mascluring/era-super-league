import { NextResponse } from 'next/server';
import { unstable_noStore as noStore } from 'next/cache';
import crypto from 'crypto';
import { syncPriceChangesAndNotify } from '@/lib/price-change-sync';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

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

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

export async function GET(request: Request) {
  noStore();
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized' },
        { status: 401, headers: NO_CACHE_HEADERS }
      );
    }

    const result = await syncPriceChangesAndNotify({ sendTodayIfAlreadySaved: false });
    return NextResponse.json(result, { headers: NO_CACHE_HEADERS });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Gagal menyimpan snapshot perubahan harga' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
