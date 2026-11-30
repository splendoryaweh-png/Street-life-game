import { NextResponse } from 'next/server';
import { createSupabaseServiceClient, verifyTelegramInitData } from '@/lib/taskAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Read the single authoritative Street Coin balance for the signed-in Telegram account.
export async function GET(request: Request) {
  try {
    const initData = request.headers.get('x-telegram-init-data') || '';
    const user = verifyTelegramInitData(initData);
    const supabase = createSupabaseServiceClient();

    const { data, error } = await supabase
      .from('players')
      .select('coins')
      .eq('telegram_id', String(user.id))
      .maybeSingle();

    if (error) {
      console.error('Street Coin balance lookup failed:', error);
      return NextResponse.json({ ok: false, error: 'Your Street Coin balance is temporarily unavailable.' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
    if (!data) {
      return NextResponse.json({ ok: false, error: 'Player account is not registered yet.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }

    const coins = Number(data.coins);
    if (!Number.isSafeInteger(coins) || coins < 0) {
      return NextResponse.json({ ok: false, error: 'Your saved Street Coin balance is invalid. Please contact support.' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }

    return NextResponse.json({ ok: true, coins }, { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Telegram verification failed.';
    return NextResponse.json({ ok: false, error: message }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
}
