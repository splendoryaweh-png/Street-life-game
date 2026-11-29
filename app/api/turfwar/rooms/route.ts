import { NextResponse } from 'next/server';
import { randomInt } from 'node:crypto';
import { createSupabaseServiceClient, verifyTelegramInitData } from '@/lib/taskAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const AVATARS = ['🔥', '💀', '👑', '⚡', '🦁', '🎯', '🚀', '💣'];
const COLORS = ['#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'];

function clean(value: unknown, max: number, fallback: string): string {
  return typeof value === 'string' ? value.trim().slice(0, max) || fallback : fallback;
}
function makeCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `TURF-${Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('')}`;
}
function publicPlayer(row: any) {
  return {
    id: String(row.telegram_id),
    name: row.player_name,
    role: row.role,
    avatar: row.avatar,
    color: row.color,
    isHost: Boolean(row.is_host),
    ready: Boolean(row.ready),
    ping: 0,
  };
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const user = verifyTelegramInitData(String(body?.initData || ''));
    const telegramId = String(user.id);
    const db = createSupabaseServiceClient();
    const { data: account, error: accountError } = await db.from('players')
      .select('telegram_id, username, first_name').eq('telegram_id', user.id).maybeSingle();
    if (accountError) throw accountError;
    if (!account) return NextResponse.json({ error: 'Register your Street Life account before joining Turf War.' }, { status: 403 });

    const playerName = clean(body?.playerName, 18, user.username ? `@${user.username}` : account.username || account.first_name || 'Street Player');
    const role = body?.role === 'defender' ? 'defender' : 'attacker';
    const avatar = AVATARS.includes(body?.avatar) ? body.avatar : AVATARS[0];
    const color = COLORS.includes(body?.color) ? body.color : COLORS[0];
    const action = body?.action;

    if (action === 'create') {
      for (let attempt = 0; attempt < 6; attempt++) {
        const roomCode = makeCode();
        const { error: roomError } = await db.from('streetlife_turfwar_rooms').insert({
          room_code: roomCode, host_telegram_id: telegramId, status: 'waiting',
          expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        });
        if (roomError?.code === '23505') continue;
        if (roomError) throw roomError;
        const { error: memberError } = await db.from('streetlife_turfwar_room_players').insert({
          room_code: roomCode, telegram_id: telegramId, player_name: playerName,
          role, avatar, color, is_host: true, ready: true,
        });
        if (memberError) {
          await db.from('streetlife_turfwar_rooms').delete().eq('room_code', roomCode);
          throw memberError;
        }
        return NextResponse.json({ ok: true, roomCode, isHost: true, players: [{
          id: telegramId, name: playerName, role, avatar, color, isHost: true, ready: true, ping: 0,
        }] }, { headers: { 'Cache-Control': 'no-store' } });
      }
      return NextResponse.json({ error: 'Could not create a room. Please try again.' }, { status: 503 });
    }

    if (action === 'join' || action === 'random_join') {
      let roomCode = clean(body?.roomCode, 12, '').toUpperCase();
      let candidates: any[] = [];
      if (action === 'random_join') {
        const { data, error } = await db.from('streetlife_turfwar_rooms').select('room_code')
          .eq('status', 'waiting').gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false }).limit(20);
        if (error) throw error;
        candidates = data || [];
      } else {
        if (!/^TURF-[A-Z0-9]{4}$/.test(roomCode)) return NextResponse.json({ error: 'Enter the complete Turf War code (TURF-XXXX).' }, { status: 400 });
        candidates = [{ room_code: roomCode }];
      }

      let joinedCode = '';
      for (const candidate of candidates) {
        const code = candidate.room_code;
        const { data: room, error: roomError } = await db.from('streetlife_turfwar_rooms')
          .select('room_code, host_telegram_id, status, expires_at').eq('room_code', code).maybeSingle();
        if (roomError) throw roomError;
        if (!room || room.status !== 'waiting' || new Date(room.expires_at).getTime() <= Date.now()) continue;

        const { data: existing, error: existingError } = await db.from('streetlife_turfwar_room_players')
          .select('telegram_id').eq('room_code', code).eq('telegram_id', telegramId).maybeSingle();
        if (existingError) throw existingError;
        if (!existing) {
          const { count, error: countError } = await db.from('streetlife_turfwar_room_players')
            .select('telegram_id', { count: 'exact', head: true }).eq('room_code', code);
          if (countError) throw countError;
          if ((count || 0) >= 4) {
            if (action === 'join') return NextResponse.json({ error: 'This Turf War room is full.' }, { status: 409 });
            continue;
          }
          const { error: insertError } = await db.from('streetlife_turfwar_room_players').insert({
            room_code: code, telegram_id: telegramId, player_name: playerName, role, avatar, color,
            is_host: false, ready: false,
          });
          if (insertError?.code === '23505') {
            // The same Telegram account joined concurrently; continue as an existing member.
          } else if (insertError) throw insertError;
        } else {
          const { error: touchError } = await db.from('streetlife_turfwar_room_players').update({ last_seen_at: new Date().toISOString() })
            .eq('room_code', code).eq('telegram_id', telegramId);
          if (touchError) throw touchError;
        }
        joinedCode = code;
        break;
      }
      if (!joinedCode) return NextResponse.json({ error: action === 'random_join' ? 'No open Turf War room is available right now.' : 'Room not found, already started, or expired.' }, { status: 404 });
      roomCode = joinedCode;
      const { data: rows, error: rowsError } = await db.from('streetlife_turfwar_room_players')
        .select('*').eq('room_code', roomCode).order('created_at', { ascending: true });
      if (rowsError) throw rowsError;
      return NextResponse.json({ ok: true, roomCode, isHost: false, players: (rows || []).map(publicPlayer) }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const roomCode = clean(body?.roomCode, 12, '').toUpperCase();
    if (!/^TURF-[A-Z0-9]{4}$/.test(roomCode)) return NextResponse.json({ error: 'Invalid Turf War room code.' }, { status: 400 });
    const { data: room, error: roomError } = await db.from('streetlife_turfwar_rooms')
      .select('room_code, host_telegram_id, status, expires_at, music_object_path').eq('room_code', roomCode).maybeSingle();
    if (roomError) throw roomError;
    if (!room || new Date(room.expires_at).getTime() <= Date.now()) return NextResponse.json({ error: 'This Turf War room has expired.' }, { status: 404 });
    const { data: membership, error: memberError } = await db.from('streetlife_turfwar_room_players')
      .select('is_host').eq('room_code', roomCode).eq('telegram_id', telegramId).maybeSingle();
    if (memberError) throw memberError;
    if (!membership) return NextResponse.json({ error: 'You are not a member of this Turf War room.' }, { status: 403 });

    if (action === 'poll') {
      await db.from('streetlife_turfwar_room_players').update({ last_seen_at: new Date().toISOString() })
        .eq('room_code', roomCode).eq('telegram_id', telegramId);
      const { data: rows, error: rowsError } = await db.from('streetlife_turfwar_room_players')
        .select('*').eq('room_code', roomCode).gte('last_seen_at', new Date(Date.now() - 45000).toISOString())
        .order('created_at', { ascending: true });
      if (rowsError) throw rowsError;
      return NextResponse.json({ ok: true, status: room.status, players: (rows || []).map(publicPlayer) }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'ready' || action === 'role') {
      const patch = action === 'ready'
        ? { ready: Boolean(body?.ready), last_seen_at: new Date().toISOString() }
        : { role, last_seen_at: new Date().toISOString() };
      const { error } = await db.from('streetlife_turfwar_room_players').update(patch)
        .eq('room_code', roomCode).eq('telegram_id', telegramId);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (action === 'start') {
      if (!membership.is_host || room.host_telegram_id !== telegramId) return NextResponse.json({ error: 'Only the room host can start Turf War.' }, { status: 403 });
      const { data: rows, error: rowsError } = await db.from('streetlife_turfwar_room_players')
        .select('*').eq('room_code', roomCode).order('created_at', { ascending: true });
      if (rowsError) throw rowsError;
      const { error: updateError } = await db.from('streetlife_turfwar_rooms').update({
        status: 'started', updated_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 75 * 60 * 1000).toISOString(),
      }).eq('room_code', roomCode).eq('host_telegram_id', telegramId);
      if (updateError) throw updateError;
      return NextResponse.json({ ok: true, players: (rows || []).map(publicPlayer) });
    }

    if (action === 'leave') {
      if (membership.is_host) {
        await db.from('streetlife_turfwar_rooms').update({
          expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          music_object_path: null, music_title: null, music_started_at: null,
          music_updated_at: new Date().toISOString(),
        }).eq('room_code', roomCode);
        if (room.music_object_path) await db.storage.from('streetlife-room-music').remove([room.music_object_path]);
      } else {
        const { error } = await db.from('streetlife_turfwar_room_players').delete().eq('room_code', roomCode).eq('telegram_id', telegramId);
        if (error) throw error;
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unsupported Turf War action.' }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Turf War room request failed.';
    const status = /Telegram|initData|session expired|signature/i.test(message) ? 401 : 500;
    console.error('Turf War room API error:', error);
    return NextResponse.json({ error: message }, { status });
  }
}
