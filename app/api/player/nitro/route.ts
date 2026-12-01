import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { createSupabaseServiceClient, verifyTelegramInitData } from '@/lib/taskAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Nitro purchases are charged only against the Telegram account verified from
// signed initData. The request ID is generated server-side to prevent clients
// from choosing another player's idempotency key.
export async function POST(request: Request) {
  try {
    const initData = request.headers.get('x-telegram-init-data') || '';
    const user = verifyTelegramInitData(initData);
    const db = createSupabaseServiceClient();
    const requestId = randomUUID();

    const { data, error } = await db.rpc('purchase_streetlife_racing_nitro', {
      p_telegram_id: user.id,
      p_request_id: requestId,
    });

    if (error) {
      console.error('Racing Nitro purchase failed:', error);
      return NextResponse.json(
        { ok: false, error: 'Racing Nitro purchase is temporarily unavailable.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.success) {
      return NextResponse.json(
        { ok: false, error: result?.message || 'Not enough Street Coins.', balance: Number(result?.balance) || 0 },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { ok: true, balance: Number(result.balance), cost: Number(result.cost), requestId },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Telegram verification failed.';
    return NextResponse.json(
      { ok: false, error: message },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
