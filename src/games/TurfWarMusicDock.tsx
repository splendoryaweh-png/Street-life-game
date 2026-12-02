'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Music2, Play, Pause, Square, Volume2, VolumeX, Upload, Headphones, X } from 'lucide-react';

type Props = { roomCode: string; isHost: boolean; apiEndpoint?: string; game?: 'turfwar' | 'gangstar' | 'multiplayer' };
const AUDIO_EXTENSIONS = ['mp3','m4a','aac','wav','ogg','oga','opus','webm'];
function isSupportedAudioFile(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  return file.type.startsWith('audio/') || AUDIO_EXTENSIONS.includes(extension);
}

function syncAudioToHostPosition(audio: HTMLAudioElement, startedAt: string) {
  const seek = () => {
    const duration = audio.duration;
    const started = new Date(startedAt).getTime();
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(started)) return;
    const elapsed = Math.max(0, (Date.now() - started) / 1000);
    audio.currentTime = elapsed % duration;
  };
  if (audio.readyState >= 1) seek();
  else audio.addEventListener('loadedmetadata', seek, { once: true });
}

export function TurfWarMusicDock({ roomCode, isHost, apiEndpoint = '/api/turfwar/music', game = 'turfwar' }: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'off' | 'mine' | 'host'>('off');
  const [title, setTitle] = useState('');
  const [hostTitle, setHostTitle] = useState('');
  const [hostAvailable, setHostAvailable] = useState(false);
  const [hostStartedAt, setHostStartedAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [volume, setVolume] = useState(0.65);
  const [muted, setMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const hostUrlRef = useRef<string | null>(null);
  const selectedFileRef = useRef<File | null>(null);

  const initData = () => window.Telegram?.WebApp?.initData || '';
  const api = useCallback(async (action: string) => {
    const response = await fetch(apiEndpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      cache: 'no-store', body: JSON.stringify({ action: (game === 'gangstar' || game === 'multiplayer') ? (action === 'state' ? 'music_state' : action === 'stop' ? 'music_stop' : action) : action, initData: initData(), roomCode }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || 'Room music is unavailable.');
    return data;
  }, [roomCode, apiEndpoint, game]);

  const refresh = useCallback(async () => {
    try {
      const data = await api('state');
      setHostAvailable(Boolean(data.available));
      setHostTitle(data.title || '');
      const started = data.startedAt || '';
      if (data.available && started && started !== hostStartedAt) {
        setHostStartedAt(started);
        hostUrlRef.current = data.url;
        // A listener who has selected Host Music follows a newly shared host track automatically.
        if (mode === 'host' && audioRef.current) {
          const audio = audioRef.current;
          audio.pause();
          audio.src = data.url;
          syncAudioToHostPosition(audio, started);
          void audio.play().catch(() => setError('Host Music is ready. Tap Play to resume.'));
        }
      }
      if (!data.available) {
        setHostStartedAt('');
        hostUrlRef.current = null;
        // Keep Host Music selected while the room is quiet, so playback starts
        // automatically when the host shares the next track.
        if (mode === 'host') {
          audioRef.current?.pause();
          if (audioRef.current) audioRef.current.removeAttribute('src');
          setTitle('Waiting for Host Music');
        }
      }
    } catch { /* Keep the game running if the music status check briefly fails. */ }
  }, [api, hostStartedAt, mode]);

  useEffect(() => {
    const initial = window.setTimeout(() => { void refresh(); }, 0);
    const timer = window.setInterval(() => { void refresh(); }, 4000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [volume, muted]);

  useEffect(() => () => {
    audioRef.current?.pause();
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    if (hostUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(hostUrlRef.current);
  }, []);

  const stopLocal = () => {
    audioRef.current?.pause();
    if (audioRef.current) audioRef.current.removeAttribute('src');
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = null;
    selectedFileRef.current = null;
  };

  const chooseMine = async (file?: File) => {
    if (!file) return;
    if (!isSupportedAudioFile(file)) { setError('Choose an MP3, M4A, AAC, WAV, OGG or WebM audio file.'); return; }
    stopLocal();
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    selectedFileRef.current = file;
    if (audioRef.current) {
      audioRef.current.src = url;
      try { await audioRef.current.play(); setMode('mine'); setTitle(file.name); setError(''); }
      catch { setMode('mine'); setTitle(file.name); setError('Tap Play to start this track.'); }
    }
  };

  const shareHostTrack = async (file?: File) => {
    if (!file) return;
    if (!isSupportedAudioFile(file)) { setError('Choose an MP3, M4A, AAC, WAV, OGG or WebM audio file.'); return; }
    setBusy(true); setError('');
    try {
      const form = new FormData();
      form.append('initData', initData());
      form.append('roomCode', roomCode);
      form.append('audio', file);
      const response = await fetch(apiEndpoint, { method: 'POST', body: form, cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not share this track.');
      stopLocal();
      const localUrl = URL.createObjectURL(file);
      objectUrlRef.current = localUrl;
      selectedFileRef.current = file;
      if (audioRef.current) {
        audioRef.current.src = localUrl;
        try { await audioRef.current.play(); } catch { /* User can press play. */ }
      }
      setMode('mine');
      setTitle(file.name);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not share this track.'); }
    finally { setBusy(false); }
  };

  const listenToHost = async () => {
    setBusy(true); setError('');
    try {
      const data = await api('state');
      // Allow players to choose Host Music before the host starts a track.
      // They will remain silent and automatically join when a track becomes available.
      if (!data.available || !data.url) {
        audioRef.current?.pause();
        if (audioRef.current) audioRef.current.removeAttribute('src');
        setHostStartedAt('');
        hostUrlRef.current = null;
        setMode('host');
        setTitle('Waiting for Host Music');
        return;
      }
      // Preserve the selected local track so players can switch back without re-uploading.
      audioRef.current?.pause();
      hostUrlRef.current = data.url;
      setHostStartedAt(data.startedAt || '');
      setHostTitle(data.title || 'Host Music');
      if (audioRef.current) {
        audioRef.current.src = data.url;
        if (data.startedAt) syncAudioToHostPosition(audioRef.current, data.startedAt);
        await audioRef.current.play();
      }
      setMode('host');
      setTitle(data.title || 'Host Music');
    } catch (e) { setError(e instanceof Error ? e.message : 'Tap Listen again to start playback.'); }
    finally { setBusy(false); }
  };

  const stopHostMusic = async () => {
    setBusy(true); setError('');
    try {
      await api('stop');
      setHostAvailable(false);
      setHostTitle('');
      setHostStartedAt('');
      // Stopping the shared room track must not erase this player's private music.
      if (objectUrlRef.current && audioRef.current) {
        audioRef.current.src = objectUrlRef.current;
        try {
          await audioRef.current.play();
          setMode('mine');
          setTitle(selectedFileRef.current?.name || title || 'My Music');
        } catch {
          setMode('mine');
          setTitle(selectedFileRef.current?.name || title || 'My Music');
          setError('Host Music stopped. Tap Play to resume My Music.');
        }
      } else {
        audioRef.current?.pause();
        if (audioRef.current) audioRef.current.removeAttribute('src');
        setMode('off');
        setTitle('');
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not stop shared music.'); }
    finally { setBusy(false); }
  };

  const listenToMine = async () => {
    if (!objectUrlRef.current || !audioRef.current) {
      setError('Choose a song from your phone first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      audioRef.current.src = objectUrlRef.current;
      await audioRef.current.play();
      setMode('mine');
      setTitle(selectedFileRef.current?.name || title || 'My Music');
    } catch {
      setError('Tap Play to start your music.');
    } finally {
      setBusy(false);
    }
  };

  const stopListening = () => {
    audioRef.current?.pause();
    if (audioRef.current) audioRef.current.removeAttribute('src');
    // Retain the selected local file for switching back later.
    setMode('off');
    setTitle('');
  };

  return (
    <>
      <audio ref={audioRef} loop preload="none" onEnded={() => { if (mode === 'mine') setMode('off'); }} />
      <button type="button" onClick={() => setOpen(v => !v)} aria-label="Open Street Life Music"
        className="absolute top-16 right-3 z-30 rounded-full border border-fuchsia-400/40 bg-slate-950/90 p-3 text-fuchsia-200 shadow-lg backdrop-blur">
        <Music2 className="h-5 w-5" />
      </button>
      {open && <div className="absolute top-28 right-3 z-40 w-[min(19rem,calc(100vw-1.5rem))] rounded-2xl border border-fuchsia-400/30 bg-slate-950/95 p-3 text-white shadow-2xl backdrop-blur-xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-black text-sm"><Music2 className="h-4 w-4 text-fuchsia-300" /> STREET LIFE MUSIC</div>
            <div className="mt-2 inline-flex rounded-full border border-white/10 bg-black/40 p-1">
              <button type="button" disabled={!objectUrlRef.current || busy} onClick={() => void listenToMine()} aria-pressed={mode === 'mine'} className={`rounded-full px-3 py-1.5 text-[10px] font-black disabled:opacity-40 ${mode === 'mine' ? 'bg-fuchsia-500 text-white' : 'text-slate-300'}`}>MY MUSIC</button>
              <button type="button" disabled={busy} onClick={() => void listenToHost()} aria-pressed={mode === 'host'} className={`rounded-full px-3 py-1.5 text-[10px] font-black disabled:opacity-40 ${mode === 'host' ? 'bg-emerald-400 text-black' : 'text-slate-300'}`}>HOST MUSIC</button>
            </div>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close music panel" className="shrink-0 rounded-lg p-1 text-slate-300"><X className="h-4 w-4" /></button>
        </div>
        <label className="mb-2 block rounded-xl border border-white/10 bg-white/5 p-3">
          <span className="flex items-center gap-2 text-xs font-bold"><Upload className="h-4 w-4" /> My Music <span className="ml-auto text-[10px] text-slate-400">Only you hear this</span></span>
          <input className="mt-2 block w-full text-[10px] text-slate-300 file:mr-2 file:rounded-lg file:border-0 file:bg-fuchsia-500 file:px-3 file:py-2 file:text-[10px] file:font-bold file:text-white" type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.webm" onChange={e => { const file = e.target.files?.[0]; if (file) void chooseMine(file); e.currentTarget.value = ''; }} />
        </label>
        <div className="rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold"><Headphones className="h-4 w-4 text-amber-300" /> Host Music
            <span className={`ml-auto text-[9px] ${hostAvailable ? 'text-emerald-300' : 'text-slate-500'}`}>{hostAvailable ? 'HOST IS SHARING' : 'NOT AVAILABLE'}</span>
          </div>
          {hostAvailable ? <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-[10px] text-slate-300">{hostTitle || 'Shared track'}</span>
            <button type="button" disabled={busy} onClick={() => void listenToHost()} className="shrink-0 rounded-lg bg-emerald-500 px-3 py-2 text-[10px] font-black text-black disabled:opacity-50"><Play className="mr-1 inline h-3 w-3" /> Listen</button>
          </div> : <p className="text-[10px] text-slate-500">Host music appears here only while the host is sharing a track.</p>}
          {isHost && <label className="mt-3 block">
            <span className="mb-1 block text-[10px] font-bold text-amber-200">Share a song with this room (max 12 MB)</span>
            <input type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.webm" disabled={busy} className="block w-full text-[10px] text-slate-300 file:mr-2 file:rounded-lg file:border-0 file:bg-amber-400 file:px-3 file:py-2 file:text-[10px] file:font-bold file:text-black" onChange={e => { const file = e.target.files?.[0]; if (file) void shareHostTrack(file); e.currentTarget.value = ''; }} />
          </label>}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <button type="button" onClick={() => { if (audioRef.current?.paused) void audioRef.current.play().catch(() => setError('Tap Play again to start audio.')); else audioRef.current?.pause(); }} className="rounded-lg bg-white/10 p-2"><Play className="h-4 w-4" /></button>
          <button type="button" onClick={stopListening} className="rounded-lg bg-white/10 p-2"><Square className="h-4 w-4" /></button>
          <button type="button" onClick={() => setMuted(v => !v)} className="rounded-lg bg-white/10 p-2">{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</button>
          <input aria-label="Music volume" type="range" min="0" max="1" step="0.05" value={volume} onChange={e => setVolume(Number(e.target.value))} className="min-w-0 flex-1 accent-fuchsia-400" />
        </div>
        {isHost && hostAvailable && <button type="button" disabled={busy} onClick={() => void stopHostMusic()} className="mt-2 w-full rounded-lg border border-red-400/30 bg-red-500/10 py-2 text-[10px] font-bold text-red-200 disabled:opacity-50">Stop Host Music for Everyone</button>}
        {mode !== 'off' && <p className="mt-2 truncate text-[10px] text-fuchsia-200">Now playing: {title}</p>}
        {error && <p role="status" className="mt-2 text-[10px] text-red-300">{error}</p>}
        {busy && <p className="mt-2 text-[10px] text-slate-400">Connecting music…</p>}
      </div>}
    </>
  );
}
