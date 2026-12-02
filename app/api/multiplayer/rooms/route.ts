import { NextResponse } from 'next/server';
import { randomInt } from 'node:crypto';
import { createSupabaseServiceClient, verifyTelegramInitData } from '@/lib/taskAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };
const clean = (v: unknown, max: number, fallback = '') =>
  typeof v === 'string' ? v.trim().slice(0, max) || fallback : fallback;
const makeCode = (game: 'dice' | 'race') => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const suffix = Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('');
  return game === 'race' ? `RACE-${suffix}` : `STREET${randomInt(100, 1000)}`;
};
const publicPlayer = (p: any) => ({
  id: String(p.telegram_id), name: p.player_name, avatar: p.avatar,
  ready: Boolean(p.ready), isBot: Boolean(p.is_bot), isHost: Boolean(p.is_host),
  carSkin: p.car_skin || undefined, ping: 0, latency: 0,
});

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') || '';
    const isMultipart = contentType.includes('multipart/form-data');
    const form = isMultipart ? await request.formData() : null;
    const body: any = isMultipart ? Object.fromEntries(form!.entries()) : await request.json();
    const audio = isMultipart ? form!.get('audio') : null;
    const user = verifyTelegramInitData(String(body?.initData || ''));
    const telegramId = String(user.id);
    const db = createSupabaseServiceClient();
    const { data: account, error: accountError } = await db.from('players')
      .select('telegram_id, username, first_name').eq('telegram_id', user.id).maybeSingle();
    if (accountError) throw accountError;
    if (!account) return NextResponse.json({ error: 'Register your Street Life account before multiplayer.' }, { status: 403 });

    const action = isMultipart ? 'music_upload' : clean(body?.action, 24);
    const game = body?.gameType === 'race' ? 'race' : body?.gameType === 'dice' ? 'dice' : null;
    const playerName = clean(body?.playerName, 32,
      user.username ? `@${user.username}` : account.username || account.first_name || 'Street Player');
    const avatar = clean(body?.avatar, 12, game === 'race' ? '🏁' : '🎲');

    if (action === 'create') {
      if (!game) return NextResponse.json({ error: 'Choose a supported game.' }, { status: 400 });
      for (let attempt = 0; attempt < 8; attempt++) {
        const roomCode = makeCode(game);
        const { error: roomError } = await db.from('streetlife_game_rooms').insert({
          room_code: roomCode, game_type: game, host_telegram_id: telegramId,
          status: 'waiting', room_mode: clean(body?.mode, 60, game === 'race' ? 'Highway Race' : 'Street Ludo Gang'),
          max_players: game === 'race' ? 4 : 4,
          expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        });
        if (roomError?.code === '23505') continue;
        if (roomError) throw roomError;
        const { error: memberError } = await db.from('streetlife_game_room_players').insert({
          room_code: roomCode, telegram_id: telegramId, player_name: playerName,
          avatar, car_skin: body?.carSkin && typeof body.carSkin === 'object' ? body.carSkin : null,
          ready: true, is_host: true,
        });
        if (memberError) {
          await db.from('streetlife_game_rooms').delete().eq('room_code', roomCode);
          throw memberError;
        }
        return NextResponse.json({ ok: true, roomCode, isHost: true, status: 'waiting',
          players: [{ id: telegramId, name: playerName, avatar, ready: true, isBot: false, isHost: true,
            carSkin: body?.carSkin || undefined }] }, { headers: noStore });
      }
      return NextResponse.json({ error: 'Could not create a unique room. Try again.' }, { status: 503 });
    }

    if (action === 'join' || action === 'random_join') {
      const roomCodeInput = clean(body?.roomCode, 16).toUpperCase();
      const targetGame = game || (roomCodeInput.startsWith('RACE-') ? 'race' : 'dice');
      let candidates: any[] = [];
      if (action === 'random_join') {
        const { data, error } = await db.from('streetlife_game_rooms')
          .select('room_code').eq('game_type', targetGame).eq('status', 'waiting')
          .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: true }).limit(30);
        if (error) throw error;
        candidates = data || [];
      } else {
        if (!(targetGame === 'race' ? /^RACE-[A-Z0-9]{4}$/ : /^STREET\d{3}$/).test(roomCodeInput)) {
          return NextResponse.json({ error: 'Enter the complete room code.' }, { status: 400 });
        }
        candidates = [{ room_code: roomCodeInput }];
      }

      for (const candidate of candidates) {
        const code = candidate.room_code;
        const { data: room, error: roomError } = await db.from('streetlife_game_rooms')
          .select('room_code,game_type,host_telegram_id,status,expires_at,max_players').eq('room_code', code).maybeSingle();
        if (roomError) throw roomError;
        if (!room || room.game_type !== targetGame || !['waiting','playing'].includes(room.status) ||
            new Date(room.expires_at).getTime() <= Date.now()) continue;
        const { data: existing, error: existingError } = await db.from('streetlife_game_room_players')
          .select('telegram_id').eq('room_code', code).eq('telegram_id', telegramId).maybeSingle();
        if (existingError) throw existingError;
        // Active matches accept late joiners; the client hydrates the current turn and token state.
        if (!existing) {
          const { data: currentPlayers, error: countError } = await db.from('streetlife_game_room_players')
            .select('telegram_id,is_bot,last_seen_at').eq('room_code', code);
          if (countError) throw countError;
          const activeCount = (currentPlayers || []).filter((p: any) =>
            Boolean(p.is_bot) || Date.now() - new Date(p.last_seen_at).getTime() < 45000
          ).length;
          if (activeCount >= room.max_players) continue;
          const { error: insertError } = await db.from('streetlife_game_room_players').insert({
            room_code: code, telegram_id: telegramId, player_name: playerName, avatar,
            car_skin: body?.carSkin && typeof body.carSkin === 'object' ? body.carSkin : null,
            ready: false, is_host: false,
          });
          if (insertError?.code !== '23505' && insertError) throw insertError;
        } else {
          const { error: touchError } = await db.from('streetlife_game_room_players')
            .update({ last_seen_at: new Date().toISOString() }).eq('room_code', code).eq('telegram_id', telegramId);
          if (touchError) throw touchError;
        }
        const { data: players, error: playersError } = await db.from('streetlife_game_room_players')
          .select('*').eq('room_code', code).order('created_at', { ascending: true });
        if (playersError) throw playersError;
        return NextResponse.json({ ok: true, roomCode: code, isHost: room.host_telegram_id === telegramId, status: room.status,
          players: (players || []).map(publicPlayer) }, { headers: noStore });
      }
      return NextResponse.json({ error: action === 'random_join' ? 'No open room is available right now.' : 'Room not found, full, or already started.' }, { status: 404 });
    }

    const roomCode = clean(body?.roomCode, 16).toUpperCase();
    if (!/^(RACE-[A-Z0-9]{4}|STREET\d{3})$/.test(roomCode)) {
      return NextResponse.json({ error: 'Invalid room code.' }, { status: 400 });
    }
    const { data: room, error: roomError } = await db.from('streetlife_game_rooms')
      .select('room_code,game_type,host_telegram_id,status,room_state,expires_at,max_players')
      .eq('room_code', roomCode).maybeSingle();
    if (roomError) throw roomError;
    if (!room || new Date(room.expires_at).getTime() <= Date.now()) {
      return NextResponse.json({ error: 'This room has expired.' }, { status: 404 });
    }
    const { data: member, error: memberError } = await db.from('streetlife_game_room_players')
      .select('is_host').eq('room_code', roomCode).eq('telegram_id', telegramId).maybeSingle();
    if (memberError) throw memberError;
    if (!member) return NextResponse.json({ error: 'You are not a member of this room.' }, { status: 403 });

    if (['music_state', 'music_stop', 'music_upload'].includes(action)) {
      const music = (room.room_state && typeof room.room_state === 'object' && !Array.isArray(room.room_state))
        ? ((room.room_state as Record<string, any>)._streetlife_music || {}) : {};
      if (action === 'music_upload') {
        if (!member.is_host || room.host_telegram_id !== telegramId) {
          return NextResponse.json({ error: 'Only the host can share room music.' }, { status: 403 });
        }
        const file = audio as File | null;
        const allowed = ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/x-m4a'];
        if (!file || !file.type.startsWith('audio/') || !allowed.includes(file.type) || file.size <= 0 || file.size > 12 * 1024 * 1024) {
          return NextResponse.json({ error: 'Choose an MP3, M4A, WAV or OGG file smaller than 12 MB.' }, { status: 400 });
        }
        const path = `multiplayer/${roomCode}/${telegramId}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const bytes = Buffer.from(await file.arrayBuffer());
        const { error: uploadError } = await db.storage.from('streetlife-room-music').upload(path, bytes, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        const nextMusic = { path, title: file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Host Music', startedAt: new Date().toISOString() };
        const nextState = { ...((room.room_state && typeof room.room_state === 'object' && !Array.isArray(room.room_state)) ? room.room_state : {}), _streetlife_music: nextMusic };
        const { error: updateError } = await db.from('streetlife_game_rooms').update({ room_state: nextState, updated_at: new Date().toISOString() }).eq('room_code', roomCode);
        if (updateError) {
          await db.storage.from('streetlife-room-music').remove([path]);
          throw updateError;
        }
        // Keep the previous track until the room points to the new upload successfully.
        if (music.path) await db.storage.from('streetlife-room-music').remove([String(music.path)]);
        return NextResponse.json({ ok: true, available: true, title: nextMusic.title, startedAt: nextMusic.startedAt }, { headers: noStore });
      }
      if (action === 'music_stop') {
        if (!member.is_host || room.host_telegram_id !== telegramId) {
          return NextResponse.json({ error: 'Only the host can stop shared room music.' }, { status: 403 });
        }
        if (music.path) await db.storage.from('streetlife-room-music').remove([String(music.path)]);
        const nextState = { ...((room.room_state && typeof room.room_state === 'object' && !Array.isArray(room.room_state)) ? room.room_state : {}) };
        delete nextState._streetlife_music;
        const { error: updateError } = await db.from('streetlife_game_rooms').update({ room_state: nextState, updated_at: new Date().toISOString() }).eq('room_code', roomCode);
        if (updateError) throw updateError;
        return NextResponse.json({ ok: true, available: false }, { headers: noStore });
      }
      if (!music.path) return NextResponse.json({ ok: true, available: false, isHost: Boolean(member.is_host) }, { headers: noStore });
      const { data: signed, error: signedError } = await db.storage.from('streetlife-room-music').createSignedUrl(String(music.path), 86400);
      if (signedError || !signed?.signedUrl) throw signedError || new Error('Could not create a room music link.');
      return NextResponse.json({ ok: true, available: true, isHost: Boolean(member.is_host), title: music.title || 'Host Music', startedAt: music.startedAt || '', url: signed.signedUrl }, { headers: noStore });
    }

    if (action === 'poll') {
      await db.from('streetlife_game_room_players').update({ last_seen_at: new Date().toISOString() })
        .eq('room_code', roomCode).eq('telegram_id', telegramId);
      const since = Math.max(0, Number(body?.sinceEventId) || 0);
      const [{ data: players, error: playersError }, { data: events, error: eventsError }] = await Promise.all([
        room.status === 'playing'
          ? db.from('streetlife_game_room_players').select('*').eq('room_code', roomCode).order('created_at', { ascending: true })
          : db.from('streetlife_game_room_players').select('*').eq('room_code', roomCode)
              .gte('last_seen_at', new Date(Date.now() - 45000).toISOString()).order('created_at', { ascending: true }),
        db.from('streetlife_game_room_events').select('id,telegram_id,event_type,payload,created_at')
          .eq('room_code', roomCode).gt('id', since).order('id', { ascending: true }).limit(100),
      ]);
      if (playersError) throw playersError;
      if (eventsError) throw eventsError;
      return NextResponse.json({ ok: true, room, players: (players || []).map(publicPlayer),
        events: events || [], lastEventId: events?.length ? events[events.length - 1].id : since }, { headers: noStore });
    }

    if (action === 'rename') {
      const nextName = clean(body?.playerName, 24);
      if (!nextName) return NextResponse.json({ error: 'Enter a valid display name.' }, { status: 400 });
      const { error } = await db.from('streetlife_game_room_players').update({
        player_name: nextName, last_seen_at: new Date().toISOString(),
      }).eq('room_code', roomCode).eq('telegram_id', telegramId);
      if (error) throw error;
      return NextResponse.json({ ok: true, playerName: nextName }, { headers: noStore });
    }

    if (action === 'ready') {
      const patch: Record<string, unknown> = { ready: Boolean(body?.ready), last_seen_at: new Date().toISOString() };
      if (body?.carSkin && typeof body.carSkin === 'object') patch.car_skin = body.carSkin;
      const { error } = await db.from('streetlife_game_room_players').update(patch)
        .eq('room_code', roomCode).eq('telegram_id', telegramId);
      if (error) throw error;
      return NextResponse.json({ ok: true }, { headers: noStore });
    }

    if (action === 'bot_add') {
      if (!member.is_host || room.host_telegram_id !== telegramId) {
        return NextResponse.json({ error: 'Only the host can add an AI player.' }, { status: 403 });
      }
      const { data: currentPlayers, error: countError } = await db.from('streetlife_game_room_players')
        .select('telegram_id,is_bot,last_seen_at').eq('room_code', roomCode);
      if (countError) throw countError;
      const activeCount = (currentPlayers || []).filter((p: any) =>
        Boolean(p.is_bot) || Date.now() - new Date(p.last_seen_at).getTime() < 45000
      ).length;
      if (activeCount >= room.max_players) return NextResponse.json({ error: 'This room is full.' }, { status: 409 });
      const bot = body?.bot && typeof body.bot === 'object' ? body.bot : {};
      const botId = clean(bot.id, 80);
      if (!/^bot_[a-zA-Z0-9_-]+$/.test(botId)) return NextResponse.json({ error: 'Invalid AI player.' }, { status: 400 });
      const { error } = await db.from('streetlife_game_room_players').insert({
        room_code: roomCode, telegram_id: botId, player_name: clean(bot.name, 32, 'Street AI Bot'),
        avatar: '🤖', ready: true, is_host: false, is_bot: true,
        player_state: {},
      });
      if (error?.code !== '23505' && error) throw error;
      return NextResponse.json({ ok: true }, { headers: noStore });
    }

    if (action === 'start') {
      if (!member.is_host || room.host_telegram_id !== telegramId) {
        return NextResponse.json({ error: 'Only the host can start this match.' }, { status: 403 });
      }
      const { error } = await db.from('streetlife_game_rooms').update({
        status: 'playing', updated_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 90 * 60 * 1000).toISOString(),
      }).eq('room_code', roomCode).eq('host_telegram_id', telegramId);
      if (error) throw error;
      return NextResponse.json({ ok: true }, { headers: noStore });
    }

    if (action === 'state') {
      const incoming = body?.state && typeof body.state === 'object' && !Array.isArray(body.state)
        ? { ...body.state } : {};
      // Room gameplay updates must never erase or let clients forge the host-music channel.
      delete incoming._streetlife_music;
      const current = room.room_state && typeof room.room_state === 'object' && !Array.isArray(room.room_state)
        ? room.room_state as Record<string, any> : {};
      const nextState = { ...incoming };
      if (current._streetlife_music) nextState._streetlife_music = current._streetlife_music;
      const { error } = await db.from('streetlife_game_rooms').update({
        room_state: nextState, updated_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 90 * 60 * 1000).toISOString(),
      }).eq('room_code', roomCode);
      if (error) throw error;
      return NextResponse.json({ ok: true }, { headers: noStore });
    }

    if (action === 'event') {
      const type = ['chat','reaction','game_update'].includes(body?.eventType) ? body.eventType : null;
      if (!type) return NextResponse.json({ error: 'Invalid room event.' }, { status: 400 });
      const payload = body?.payload && typeof body.payload === 'object' ? body.payload : {};
      if (type === 'game_update' && payload.roomSnapshot && typeof payload.roomSnapshot === 'object' && !Array.isArray(payload.roomSnapshot)) {
        const currentState = room.room_state && typeof room.room_state === 'object' && !Array.isArray(room.room_state)
          ? room.room_state as Record<string, any> : {};
        const currentDice = currentState._streetdice && typeof currentState._streetdice === 'object'
          ? currentState._streetdice : {};
        const nextState = { ...currentState, _streetdice: { ...currentDice, ...payload.roomSnapshot } };
        const { error: snapshotError } = await db.from('streetlife_game_rooms').update({ room_state: nextState, updated_at: new Date().toISOString() }).eq('room_code', roomCode);
        if (snapshotError) throw snapshotError;
      }
      const { error } = await db.from('streetlife_game_room_events').insert({
        room_code: roomCode, telegram_id: telegramId, event_type: type, payload,
      });
      if (error) throw error;
      return NextResponse.json({ ok: true }, { headers: noStore });
    }

    if (action === 'leave') {
      if (member.is_host) {
        const { data: next } = await db.from('streetlife_game_room_players')
          .select('telegram_id').eq('room_code', roomCode).neq('telegram_id', telegramId).eq('is_bot', false)
          .order('created_at', { ascending: true }).limit(1).maybeSingle();
        if (next) {
          await db.from('streetlife_game_room_players').update({ is_host: true, ready: true })
            .eq('room_code', roomCode).eq('telegram_id', next.telegram_id);
          await db.from('streetlife_game_rooms').update({
            host_telegram_id: next.telegram_id, updated_at: new Date().toISOString(),
          }).eq('room_code', roomCode);
        } else {
          await db.from('streetlife_game_rooms').update({ status: 'closed' }).eq('room_code', roomCode);
        }
      }
      const { error } = await db.from('streetlife_game_room_players').delete()
        .eq('room_code', roomCode).eq('telegram_id', telegramId);
      if (error) throw error;
      return NextResponse.json({ ok: true }, { headers: noStore });
    }

    return NextResponse.json({ error: 'Unsupported multiplayer action.' }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Multiplayer request failed.';
    const status = /Telegram|initData|session expired|signature/i.test(message) ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
