import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function getSupabase() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl) throw new Error('NEXT_PUBLIC_SUPABASE_URL environment variable is required');
  if (!supabaseKey) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable is required');
  return createClient(supabaseUrl, supabaseKey);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const dateFilter = searchParams.get('date');
    const supabase = getSupabase();

    let query = supabase
      .from('price_changes')
      .select('*')
      .order('change_date', { ascending: false })
      .order('id', { ascending: false });

    if (dateFilter) {
      query = query.eq('change_date', dateFilter);
    } else {
      // If no date, maybe we just want the latest? 
      // The current implementation loads all of them and they get displayed.
      // Let's stick with the current behavior if no date.
    }

    const { data: priceChanges, error } = await query;

    if (error) throw new Error(error.message);

    const risers: any[] = [];
    const fallers: any[] = [];
    let latestDate: string | null = null;

    (priceChanges || []).forEach((item: any) => {
      if (!latestDate && item.change_date) {
        latestDate = item.change_date;
      }
      const dateObj = new Date(`${item.change_date}T00:00:00Z`);
      const formattedDate = Number.isNaN(dateObj.getTime())
        ? String(item.change_date || '')
        : dateObj.toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'short',
            timeZone: 'UTC',
          });

      const playerData = {
        id: item.player_id,
        webName: item.web_name,
        teamShortName: item.team_short_name,
        nowCost: Number(item.now_cost).toFixed(1),
        priceChange: Math.abs(Number(item.price_change)).toFixed(1),
        selectedByPercent: item.selected_by_percent || '0.0',
        jerseyUrl: item.jersey_url || `https://fantasy.premierleague.com/dist/img/shirts/standard/shirt_1-66.png`,
        changeDate: formattedDate,
        rawDate: item.change_date,
      };

      if (item.change_type === 'Riser' || item.price_change > 0) {
        risers.push(playerData);
      } else {
        fallers.push(playerData);
      }
    });

    const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().split('T')[0];

    return NextResponse.json({
      ok: true,
      latestDate,
      todayWib,
      risers,
      fallers,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
