import { NextResponse } from 'next/server';
import { createSupabaseServiceClient, verifyTelegramInitData } from '@/lib/taskAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const initData = request.headers.get('x-telegram-init-data') || '';
    const user = verifyTelegramInitData(initData);
    const supabase = createSupabaseServiceClient();

    const { data, error } = await supabase.rpc('claim_streetlife_daily_login', {
      p_telegram_id: user.id,
    });

    if (error) {
      console.error('Daily login claim failed:', error);
      const status = error.message?.includes('Registered player not found') ? 404 : 500;
      return NextResponse.json({ error: status === 404 ? 'Register your player account before claiming.' : 'Daily reward is temporarily unavailable. Please try again.' }, { status });
    }

    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.success) {
      return NextResponse.json({ error: 'Daily reward could not be claimed.' }, { status: 409 });
    }

    // Read the balance after the atomic claim so the client never calculates
    // a wallet total from a stale browser snapshot.
    const { data: player, error: balanceError } = await supabase
      .from('players')
      .select('coins')
      .eq('telegram_id', String(user.id))
      .maybeSingle();

    if (balanceError || !player) {
      console.error('Daily login balance refresh failed:', balanceError);
      return NextResponse.json(
        { ok: false, error: 'Reward status was saved, but your balance could not be refreshed. Reopen the game.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const balance = Number(player.coins);
    if (!Number.isSafeInteger(balance) || balance < 0) {
      return NextResponse.json(
        { ok: false, error: 'The saved Street Coin balance is invalid. Please contact support.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json({
      ok: true,
      alreadyClaimed: Boolean(result.already_claimed),
      reward: Number(result.reward_sc),
      streak: Number(result.streak_day),
      perk: result.perk,
      claimDate: result.claim_date,
      balance,
    }, { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Telegram verification failed.';
    return NextResponse.json({ error: message }, { status: 401 });
  }
}
