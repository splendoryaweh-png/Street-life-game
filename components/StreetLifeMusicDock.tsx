'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Music2, Pause, Play, Square, Upload, Volume2, VolumeX, X } from 'lucide-react';

/** Device-local music player shared by every Street Life game. It never changes game SFX volume. */
const AUDIO_EXTENSIONS = ['mp3','m4a','aac','wav','ogg','oga','opus','webm'];
function isSupportedAudioFile(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  return file.type.startsWith('audio/') || AUDIO_EXTENSIONS.includes(extension);
}

/** Keep music in the ambient audio session so iOS Telegram can mix it with game SFX. */
function allowAudioMixing() {
  if (typeof navigator === 'undefined') return;
  const audioSession = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (audioSession) {
    try { audioSession.type = 'ambient'; } catch { /* Older WebKit versions may not expose writable audio sessions. */ }
  }
}
export function StreetLifeMusicDock() {
  const [open, setOpen] = useState(false);
  const [trackName, setTrackName] = useState('');
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.55);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  useEffect(() => () => {
    audioRef.current?.pause();
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
  }, []);

  const selectTrack = async (file?: File) => {
    if (!file) return;
    if (!isSupportedAudioFile(file)) { setError('Choose an MP3, M4A, AAC, WAV, OGG or WebM audio file.'); return; }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setTrackName(file.name);
    setError('');
    const audio = audioRef.current;
    if (!audio) return;
    allowAudioMixing();
    audio.src = url;
    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
      setError('Track selected. Tap Play to start it.');
    }
  };

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio || !audio.src) { setError('Choose a track from your phone first.'); return; }
    if (audio.paused) {
      allowAudioMixing();
      try { await audio.play(); setPlaying(true); setError(''); }
      catch { setError('Playback was blocked. Tap Play again.'); }
    } else {
      audio.pause();
      setPlaying(false);
    }
  };

  const stop = () => {
    const audio = audioRef.current;
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = null;
    setTrackName('');
    setPlaying(false);
    setError('');
  };

  return (
    <>
      <audio ref={audioRef} loop preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <button type="button" onClick={() => setOpen(v => !v)} aria-label="Open My Music"
        className="fixed right-3 bottom-24 z-[180] rounded-full border border-fuchsia-300/50 bg-slate-950/95 p-3 text-fuchsia-200 shadow-xl backdrop-blur">
        <Music2 className="h-5 w-5" />
      </button>
      {open && <section aria-label="My Music player" className="fixed right-3 bottom-40 z-[181] w-[min(19rem,calc(100vw-1.5rem))] rounded-2xl border border-fuchsia-300/40 bg-slate-950/95 p-3 text-white shadow-2xl backdrop-blur-xl">
        <header className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-black"><Music2 className="h-4 w-4 text-fuchsia-300" /> MY MUSIC <span className="text-[9px] font-medium text-slate-400">ONLY YOU HEAR THIS</span></div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close My Music" className="rounded-lg p-1 text-slate-300"><X className="h-4 w-4" /></button>
        </header>
        <label className="block rounded-xl border border-white/10 bg-white/5 p-3">
          <span className="flex items-center gap-2 text-xs font-bold"><Upload className="h-4 w-4" /> Choose music from this phone</span>
          <input type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.webm" onChange={e => { const file = e.target.files?.[0]; if (file) void selectTrack(file); e.currentTarget.value = ''; }}
            className="mt-2 block w-full text-[10px] text-slate-300 file:mr-2 file:rounded-lg file:border-0 file:bg-fuchsia-500 file:px-3 file:py-2 file:text-[10px] file:font-bold file:text-white" />
        </label>
        {trackName && <p className="mt-2 truncate text-[10px] text-fuchsia-200">{trackName}</p>}
        <div className="mt-3 flex items-center gap-2">
          <button type="button" onClick={() => void togglePlayback()} aria-label={playing ? 'Pause music' : 'Play music'} className="rounded-lg bg-white/10 p-2">{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
          <button type="button" onClick={stop} aria-label="Stop music" className="rounded-lg bg-white/10 p-2"><Square className="h-4 w-4" /></button>
          <button type="button" onClick={() => setMuted(v => !v)} aria-label={muted ? 'Unmute music' : 'Mute music'} className="rounded-lg bg-white/10 p-2">{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</button>
          <input aria-label="Music volume" type="range" min="0" max="1" step="0.05" value={volume} onChange={e => setVolume(Number(e.target.value))} className="min-w-0 flex-1 accent-fuchsia-400" />
        </div>
        {error && <p role="status" className="mt-2 text-[10px] text-amber-200">{error}</p>}
      </section>}
    </>
  );
}
