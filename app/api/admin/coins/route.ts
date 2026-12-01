import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { createSupabaseServiceClient, verifyTelegramInitData, isStreetLifeAdmin } from '@/lib/taskAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const initData = request.headers.get('x-telegram-init-data') || '';
    const admin = verifyTelegramInitData(initData);
    if (!isStreetLifeAdmin(admin.id)) {
      return NextResponse.json({ ok: false, error: 'Access denied. Admin only.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const targetTelegramId = Number(body.targetTelegramId);
    const amount = Number(body.amount);
    if (!Number.isSafeInteger(targetTelegramId) || targetTelegramId <= 0) {
      return NextResponse.json({ ok: false, error: 'Enter the target player’s numeric Telegram ID.' }, { status: 400 });
    }
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1000000000) {
      return NextResponse.json({ ok: false, error: 'Enter a valid coin amount.' }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc('admin_credit_streetlife_coins', {
      p_target_telegram_id: targetTelegramId,
      p_amount: amount,
      p_request_id: randomUUID(),
    });
    if (error) {
      console.error('Admin Street Coin credit failed:', error);
      const notFound = /not found/i.test(error.message || '');
      return NextResponse.json(
        { ok: false, error: notFound ? 'That Telegram account is not registered in Street Life.' : 'Could not save the admin coin credit.' },
        { status: notFound ? 404 : 500 },
      );
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.success || !Number.isSafeInteger(Number(row.balance))) {
      return NextResponse.json({ ok: false, error: 'The server did not confirm the coin credit.' }, { status: 500 });
    }

    return NextResponse.json(
      { ok: true, targetTelegramId, amount, balance: Number(row.balance) },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Telegram verification failed.';
    return NextResponse.json({ ok: false, error: message }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
}
