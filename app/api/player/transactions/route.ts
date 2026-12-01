import { NextResponse } from 'next/server';
import { createSupabaseServiceClient, verifyTelegramInitData } from '@/lib/taskAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type LedgerRow = {
  id: string;
  amount: number;
  description: string;
  created_at: string;
  type: 'referral' | 'boss_kill' | 'wave_complete' | 'daily_reward' | 'bank_heist' | 'race_reward' | 'rider_delivery' | 'ad_reward' | 'welcome_bonus' | 'withdrawal' | 'conversion' | 'task_reward';
};

export async function GET(request: Request) {
  try {
    const initData = request.headers.get('x-telegram-init-data') || '';
    const user = verifyTelegramInitData(initData);
    const telegramId = String(user.id);
    const supabase = createSupabaseServiceClient();

    const [wallet, tasks, daily] = await Promise.all([
      supabase.from('streetgangstar_wallet_transactions')
        .select('id,amount,item_key,purchase_mode,created_at')
        .eq('telegram_id', telegramId).order('created_at', { ascending: false }).limit(50),
      supabase.from('task_coin_transactions')
        .select('id,amount,description,created_at')
        .eq('player_telegram_id', telegramId).order('created_at', { ascending: false }).limit(50),
      supabase.from('daily_login_claims')
        .select('id,reward_sc,claim_date,created_at')
        .eq('telegram_id', telegramId).order('created_at', { ascending: false }).limit(30),
    ]);

    const errors = [wallet.error, tasks.error, daily.error].filter(Boolean);
    if (errors.length) {
      console.error('Player transaction ledger lookup failed:', errors);
      return NextResponse.json({ ok: false, error: 'Transaction history is temporarily unavailable.' }, {
        status: 500, headers: { 'Cache-Control': 'no-store' },
      });
    }

    const ledgerDailyDates = new Set(
      (wallet.data || [])
        .filter((row: any) => row.item_key === 'daily_login_reward')
        .map((row: any) => String(row.purchase_key || '').split(':').pop())
    );

    const rows: LedgerRow[] = [
      ...(wallet.data || []).map((row: any) => ({
        id: String(row.id),
        amount: Number(row.amount),
        description: row.amount < 0 ? `Purchase: ${String(row.item_key || 'game item').replaceAll('_', ' ')}` : `Wallet credit: ${String(row.item_key || 'Street Life')}`,
        created_at: row.created_at,
        type: 'task_reward' as const,
      })),
      ...(tasks.data || []).map((row: any) => ({
        id: String(row.id),
        amount: Number(row.amount),
        description: String(row.description || 'Verified task reward'),
        created_at: row.created_at,
        type: 'task_reward' as const,
      })),
      ...(daily.data || []).filter((row: any) => !ledgerDailyDates.has(String(row.claim_date))).map((row: any) => ({
        id: String(row.id),
        amount: Number(row.reward_sc),
        description: `Daily login reward (day ${String(row.claim_date || '').slice(0, 10)})`,
        created_at: row.created_at,
        type: 'daily_reward' as const,
      })),
    ];

    const transactions = rows
      .filter((row) => Number.isSafeInteger(row.amount) && Number.isFinite(Date.parse(row.created_at)))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 30)
      .map((row) => ({
        id: row.id,
        type: row.type,
        description: row.description,
        amount: row.amount,
        timestamp: Date.parse(row.created_at),
      }));

    return NextResponse.json({ ok: true, transactions }, {
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Telegram verification failed.';
    return NextResponse.json({ ok: false, error: message }, {
      status: 401, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
