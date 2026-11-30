import { NextResponse } from 'next/server';
import { createSupabaseServiceClient, verifyTelegramInitData } from '@/lib/taskAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const BUCKET = 'streetlife-room-music';
const MAX_BYTES = 12 * 1024 * 1024;
const AUDIO_MIME_BY_EXTENSION: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm',
};

async function authorize(body: any) {
  const user = verifyTelegramInitData(String(body?.initData || ''));
  const telegramId = String(user.id);
  const roomCode = String(body?.roomCode || '').trim().toUpperCase();
  if (!/^TURF-[A-Z0-9]{4}$/.test(roomCode)) throw new Error('Invalid Turf War room code.');
  const db = createSupabaseServiceClient();
  const { data: room, error: roomError } = await db.from('streetlife_turfwar_rooms')
    .select('room_code,host_telegram_id,status,expires_at,music_object_path,music_title,music_started_at')
    .eq('room_code', roomCode).maybeSingle();
  if (roomError) throw roomError;
  if (!room || new Date(room.expires_at).getTime() <= Date.now()) throw new Error('This Turf War room has expired.');
  const { data: member, error: memberError } = await db.from('streetlife_turfwar_room_players')
    .select('is_host').eq('room_code', roomCode).eq('telegram_id', telegramId).maybeSingle();
  if (memberError) throw memberError;
  if (!member) throw new Error('You are not a member of this room.');
  return { db, room, telegramId, isHost: Boolean(member.is_host) && String(room.host_telegram_id) === telegramId };
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') || '';
    let body: any = {};
    let audio: File | null = null;
    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      body = { initData: form.get('initData'), roomCode: form.get('roomCode') };
      const candidate = form.get('audio');
      if (candidate instanceof File) audio = candidate;
    } else body = await request.json();

    const { db, room, telegramId, isHost } = await authorize(body);
    const action = contentType.includes('multipart/form-data') ? 'upload' : String(body.action || 'state');

    if (action === 'upload') {
      if (!isHost) return NextResponse.json({ error: 'Only the host can share room music.' }, { status: 403 });
      if (!audio || audio.size <= 0 || audio.size > MAX_BYTES) {
        return NextResponse.json({ error: 'Choose an audio file smaller than 12 MB.' }, { status: 400 });
      }
      const extension = audio.name.split('.').pop()?.toLowerCase() || '';
      const normalizedMime = AUDIO_MIME_BY_EXTENSION[extension];
      if (!normalizedMime || (audio.type && audio.type !== 'application/octet-stream' && !audio.type.startsWith('audio/'))) {
        return NextResponse.json({ error: 'This audio format is not supported. Try MP3, M4A, AAC, WAV or OGG.' }, { status: 400 });
      }
      const path = `${room.room_code}/${telegramId}/${Date.now()}-${audio.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-80)}`;
      const bytes = new Uint8Array(await audio.arrayBuffer());
      const { error: uploadError } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: normalizedMime, upsert: false });
      if (uploadError) throw uploadError;
      if (room.music_object_path) await db.storage.from(BUCKET).remove([room.music_object_path]);
      const title = audio.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Host Music';
      const { error: updateError } = await db.from('streetlife_turfwar_rooms').update({
        music_object_path: path, music_title: title, music_started_at: new Date().toISOString(),
        music_updated_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq('room_code', room.room_code).eq('host_telegram_id', telegramId);
      if (updateError) throw updateError;
    } else if (action === 'stop') {
      if (!isHost) return NextResponse.json({ error: 'Only the host can stop shared music.' }, { status: 403 });
      if (room.music_object_path) await db.storage.from(BUCKET).remove([room.music_object_path]);
      const { error } = await db.from('streetlife_turfwar_rooms').update({
        music_object_path: null, music_title: null, music_started_at: null,
        music_updated_at: new Date().toISOString(),
      }).eq('room_code', room.room_code).eq('host_telegram_id', telegramId);
      if (error) throw error;
      return NextResponse.json({ ok: true, available: false }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const { data: current, error: currentError } = await db.from('streetlife_turfwar_rooms')
      .select('music_object_path,music_title,music_started_at').eq('room_code', room.room_code).maybeSingle();
    if (currentError) throw currentError;
    if (!current?.music_object_path) return NextResponse.json({ ok: true, available: false, isHost }, { headers: { 'Cache-Control': 'no-store' } });
    const { data: signed, error: signedError } = await db.storage.from(BUCKET).createSignedUrl(current.music_object_path, 86400);
    if (signedError) throw signedError;
    return NextResponse.json({
      ok: true, available: true, isHost, title: current.music_title,
      startedAt: current.music_started_at, url: signed.signedUrl,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not access room music.';
    const status = /initData|session expired|signature/i.test(message) ? 401 : /Only the host/i.test(message) ? 403 : 500;
    console.error('Turf War music API error:', error);
    return NextResponse.json({ error: message }, { status });
  }
}
