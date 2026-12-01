import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { createSupabaseServiceClient, verifyTelegramInitData } from '@/lib/taskAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const user = verifyTelegramInitData(request.headers.get('x-telegram-init-data') || '');
    const body = await request.json().catch(() => ({}));
    const amount = Number(body.amount);
    const itemKey = String(body.itemKey || '');
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1000000000) {
      return NextResponse.json({ ok: false, error: 'Invalid coin spend amount.' }, { status: 400 });
    }
    if (!/^[A-Za-z0-9:_-]{1,120}$/.test(itemKey)) {
      return NextResponse.json({ ok: false, error: 'Invalid purchase item.' }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase.rpc('spend_streetlife_coins', {
      p_telegram_id: user.id,
      p_amount: amount,
      p_item_key: itemKey,
      p_request_id: randomUUID(),
    });
    if (error) {
      console.error('Street Coin spend failed:', error);
      return NextResponse.json({ ok: false, error: 'Could not save this purchase. No item was delivered.' }, { status: 500 });
    }

    const row = Array.isArray(data) ? data[0] : data;
    const balance = Number(row?.balance);
    if (!row?.success) {
      return NextResponse.json({ ok: false, error: row?.message || 'Insufficient Street Coins.', balance: Number.isSafeInteger(balance) ? balance : undefined }, { status: 409 });
    }
    if (!Number.isSafeInteger(balance) || balance < 0) {
      return NextResponse.json({ ok: false, error: 'The server returned an invalid wallet balance.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, balance, amount }, {
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Telegram verification failed.';
    return NextResponse.json({ ok: false, error: message }, {
      status: 401,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
