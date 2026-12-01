'use client';

import { gameNameStorageKey } from '@/lib/gameIdentity';
import React, { useState, useEffect, useRef } from 'react';
import {
  Flag,
  Users,
  Copy,
  Check,
  Play,
  ArrowLeft,
  Crown,
  Sparkles,
  Clock,
  Coins,
  Flame,
  Radio,
  Zap,
  Gauge,
  Shield,
  Volume2,
  Trophy,
} from 'lucide-react';
import { playClickSound, playSuccessSound } from '@/lib/sound';

export interface RaceCarSkin {
  id: string;
  name: string;
  color: string;
  accent: string;
  topSpeed: number; // km/h
  handling: number; // 1-10
  nitroBoost: number; // 1-10
}

export const RACE_CARS: RaceCarSkin[] = [
  {
    id: 'crimson_fury',
    name: 'Crimson Fury',
    color: '#DC2626',
    accent: '#EF4444',
    topSpeed: 180,
    handling: 8,
    nitroBoost: 9,
  },
  {
    id: 'cyber_neon',
    name: 'Cyber Neon',
    color: '#06B6D4',
    accent: '#22D3EE',
    topSpeed: 175,
    handling: 9,
    nitroBoost: 8,
  },
  {
    id: 'viper_gold',
    name: 'Viper Gold',
    color: '#F59E0B',
    accent: '#FBBF24',
    topSpeed: 185,
    handling: 7,
    nitroBoost: 9,
  },
  {
    id: 'midnight_stealth',
    name: 'Midnight Stealth',
    color: '#4F46E5',
    accent: '#818CF8',
    topSpeed: 178,
    handling: 8,
    nitroBoost: 8,
  },
];

export interface RaceLobbyPlayer {
  id: string;
  name: string;
  carSkin: RaceCarSkin;
  avatar: string;
  isHost: boolean;
  ready: boolean;
  ping: number;
}

interface StreetRaceLobbyProps {
  onBack: () => void;
  onStartRace: (roomCode: string, isHost: boolean, selectedCar: RaceCarSkin, players: RaceLobbyPlayer[]) => void;
  currentCoins: number;
  initialRoomCode?: string;
  onToast: (msg: string) => void;
}

export const StreetRaceLobby: React.FC<StreetRaceLobbyProps> = ({
  onBack,
  onStartRace,
  currentCoins,
  initialRoomCode,
  onToast,
}) => {
  const [roomCode, setRoomCode] = useState<string>(
    initialRoomCode || `RACE-${Math.random().toString(36).substring(2, 6).toUpperCase()}`
  );
  const [joinInputCode, setJoinInputCode] = useState('');
  const [isJoinedRoom, setIsJoinedRoom] = useState(false);
  const [isHost, setIsHost] = useState(true);
  const [selectedCar, setSelectedCar] = useState<RaceCarSkin>(RACE_CARS[0]);
  const [copied, setCopied] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [myName, setMyName] = useState<string>(() => { if (typeof window === 'undefined') return 'Street Racer'; return localStorage.getItem(gameNameStorageKey('race')) || `Racer_${Math.floor(100 + Math.random() * 900)}`; });

  // My player
  const [myId] = useState<string>(() => {
    try { return String(window.Telegram?.WebApp?.initDataUnsafe?.user?.id || ''); } catch { return ''; }
  });
  const startedRef = useRef(false);
  const requestRoom = async (payload: Record<string, unknown>) => {
    const initData = window.Telegram?.WebApp?.initData || '';
    if (!initData) throw new Error('Open Street Life inside Telegram to use multiplayer.');
    const response = await fetch('/api/multiplayer/rooms', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, playerName: payload.playerName || myName, initData }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || 'Multiplayer request failed.');
    return result;
  };
  const [players, setPlayers] = useState<RaceLobbyPlayer[]>([]);

  // Server-backed room presence and cross-device lobby updates.
  useEffect(() => {
    if (!isJoinedRoom || !roomCode) return;
    let active = true;
    const poll = async () => {
      try {
        const data = await requestRoom({ action: 'poll', roomCode, gameType: 'race' });
        if (!active) return;
        setPlayers(data.players || []);
        if (data.room?.status === 'playing' && !startedRef.current) {
          startedRef.current = true;
          playSuccessSound();
          onStartRace(roomCode, false, selectedCar, data.players || []);
        }
      } catch (error) {
        if (active) onToast(error instanceof Error ? error.message : 'Connection interrupted.');
      }
    };
    poll();
    const timer = window.setInterval(poll, 1800);
    return () => { active = false; window.clearInterval(timer); };
  }, [isJoinedRoom, roomCode, selectedCar, onStartRace]);

  useEffect(() => {
    if (!isJoinedRoom || !roomCode) return;
    requestRoom({ action: 'ready', roomCode, ready: isReady, carSkin: selectedCar })
      .catch((error) => console.warn('[StreetRace] car selection sync failed:', error));
  }, [isJoinedRoom, roomCode, isReady, selectedCar]);

  // Create a persistent room that can be found from any phone.
  const handleCreateRoom = async () => {
    try {
      playClickSound();
      const data = await requestRoom({ action: 'create', gameType: 'race', avatar: '🏎️', carSkin: selectedCar });
      startedRef.current = false;
      setRoomCode(data.roomCode); setIsHost(true); setIsJoinedRoom(true); setIsReady(true);
      setPlayers(data.players || []);
      onToast(`Race Room Created: ${data.roomCode}`);
    } catch (error) { onToast(error instanceof Error ? error.message : 'Could not create race room.'); }
  };

  // Join an existing room using its server-verified code.
  const handleJoinWithCode = async () => {
    if (!joinInputCode.trim()) { onToast('Enter a valid room code'); return; }
    try {
      const data = await requestRoom({ action: 'join', gameType: 'race', roomCode: joinInputCode.trim(), avatar: '🏁', carSkin: selectedCar });
      startedRef.current = false;
      setRoomCode(data.roomCode); setIsHost(Boolean(data.isHost)); setIsJoinedRoom(true); setIsReady(false);
      setPlayers(data.players || []);
      playClickSound(); onToast(`Joined Race Room ${data.roomCode}!`);
    } catch (error) { onToast(error instanceof Error ? error.message : 'Could not join race room.'); }
  };

  // Random match joins a real open server room, not a local-only placeholder.
  const handleQuickMatch = async () => {
    try {
      const data = await requestRoom({ action: 'random_join', gameType: 'race', avatar: '⚡', carSkin: selectedCar });
      startedRef.current = false;
      setRoomCode(data.roomCode); setIsHost(false); setIsJoinedRoom(true); setIsReady(false);
      setPlayers(data.players || []);
      playClickSound(); onToast('Joined an open Highway Lobby!');
    } catch (error) { onToast(error instanceof Error ? error.message : 'No open race room is available.'); }
  };

  // Copy Room Code
  const handleCopyCode = () => {
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    playClickSound();
    setTimeout(() => setCopied(false), 2000);
    onToast('Room Code Copied to Clipboard!');
  };

  // Ready status is saved on the server for every device in the room.
  const handleToggleReady = async () => {
    if (!roomCode) return;
    const next = !isReady;
    try {
      await requestRoom({ action: 'ready', roomCode, ready: next, carSkin: selectedCar });
      setIsReady(next); playClickSound();
    } catch (error) { onToast(error instanceof Error ? error.message : 'Could not update ready status.'); }
  };

  // Only the server-confirmed host can start the shared race.
  const handleLaunchRace = async () => {
    try {
      if (!isHost) return;
      const data = await requestRoom({ action: 'start', roomCode, gameType: 'race' });
      startedRef.current = true;
      playSuccessSound();
      onStartRace(roomCode, true, selectedCar, data.players || players);
    } catch (error) { onToast(error instanceof Error ? error.message : 'Could not start race.'); }
  };

  const handleExitLobby = async () => {
    if (isJoinedRoom && roomCode) {
      try { await requestRoom({ action: 'leave', roomCode }); } catch {}
    }
    onBack();
  };

  useEffect(() => {
    if (!initialRoomCode || isJoinedRoom) return;
    let active = true;
    requestRoom({ action: 'join', gameType: 'race', roomCode: initialRoomCode, avatar: '🏁', carSkin: selectedCar })
      .then((data) => {
        if (!active) return;
        startedRef.current = false;
        setRoomCode(data.roomCode); setIsHost(Boolean(data.isHost)); setIsJoinedRoom(true);
        setIsReady(false); setPlayers(data.players || []);
      })
      .catch((error) => { if (active) onToast(error instanceof Error ? error.message : 'Could not join race room.'); });
    return () => { active = false; };
  }, [initialRoomCode]);

  return (
    <div className="min-h-screen bg-slate-950 text-white font-sans flex flex-col p-4 md:p-6 select-none">
      {/* HEADER */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <button
            onClick={handleExitLobby}
            className="p-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:bg-slate-800 transition-all"
          >
            <ArrowLeft className="w-5 h-5 text-white" />
          </button>
          <div>
            <h1 className="text-xl md:text-2xl font-black tracking-wider flex items-center gap-2 text-transparent bg-clip-text bg-gradient-to-r from-red-500 via-amber-400 to-yellow-300">
              <Flag className="w-6 h-6 text-red-500 inline" /> STREET RACE MULTIPLAYER
            </h1>
            <p className="text-xs text-slate-400 font-medium">
              7KM Curved Highway Endurance • 3rd Person Back View • 10-30 Mins Pacing
            </p>
          </div>
        </div>

        {/* Balance */}
        <div className="flex items-center gap-2 bg-slate-900/90 border border-amber-500/30 px-3.5 py-1.5 rounded-xl shadow-lg shadow-amber-500/10">
          <Coins className="w-4 h-4 text-amber-400" />
          <span className="font-mono text-sm font-black text-amber-300">
            {currentCoins.toLocaleString()} SC
          </span>
        </div>
      </div>

      <div className="mt-4 max-w-6xl mx-auto w-full flex gap-2 rounded-xl border border-amber-400/30 bg-slate-900/80 p-3">
        <input value={myName} maxLength={24} onChange={(e) => { const value = e.target.value.slice(0,24); setMyName(value); try { localStorage.setItem(gameNameStorageKey('race'), value); } catch {} }} className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-black/40 px-3 py-2 text-xs text-white" placeholder="Your Street Race name" />
        <button type="button" onClick={() => { const value = myName.trim().replace(/\s+/g, ' '); if (!value) return; setMyName(value); localStorage.setItem(gameNameStorageKey('race'), value); if (isJoinedRoom && roomCode) void requestRoom({ action: 'rename', roomCode, playerName: value }).then(() => onToast('Street Race name saved.')).catch((e) => onToast(e instanceof Error ? e.message : 'Could not save name.')); else onToast('Street Race name saved.'); }} className="rounded-lg bg-amber-400 px-3 py-2 text-[10px] font-black text-black">SAVE NAME</button>
      </div>
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 max-w-6xl mx-auto w-full">
        {/* LEFT COLUMN: ROOM SETUP OR LOBBY SLOTS (7 COLS) */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {!isJoinedRoom ? (
            /* CREATE / JOIN ACTIONS */
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 flex flex-col gap-5 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-sm font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
                  <Radio className="w-4 h-4 text-emerald-400 animate-pulse" /> MULTIPLAYER ROOM SELECTION
                </span>
                <span className="text-xs text-slate-400">Max 4 Racers</span>
              </div>

              {/* 1. Create Room */}
              <button
                onClick={handleCreateRoom}
                className="w-full py-4 rounded-xl bg-gradient-to-r from-red-600 to-rose-500 hover:brightness-110 font-black text-base flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 transition-all active:scale-[0.99]"
              >
                <Crown className="w-5 h-5 text-amber-300" /> CREATE NEW 7KM RACE ROOM
              </button>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-slate-800"></div>
                <span className="flex-shrink mx-4 text-xs font-mono text-slate-500 uppercase">OR</span>
                <div className="flex-grow border-t border-slate-800"></div>
              </div>

              {/* 2. Join with Code */}
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="ENTER ROOM CODE (E.G. RACE-A1B2)"
                  value={joinInputCode}
                  onChange={(e) => setJoinInputCode(e.target.value.toUpperCase())}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-red-500 uppercase"
                />
                <button
                  onClick={handleJoinWithCode}
                  className="px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 font-bold text-sm text-white transition-all"
                >
                  Join Code
                </button>
              </div>

              {/* 3. Quick Match */}
              <button
                onClick={handleQuickMatch}
                className="w-full py-3 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 font-bold text-sm text-amber-400 flex items-center justify-center gap-2 transition-all"
              >
                <Zap className="w-4 h-4" /> Quick Match (Public Highway)
              </button>
            </div>
          ) : (
            /* ACTIVE LOBBY ROOM */
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col gap-5 shadow-xl">
              {/* Room Code Display */}
              <div className="flex items-center justify-between bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div>
                  <span className="text-[11px] font-mono text-slate-400 uppercase tracking-widest block">
                    ROOM CODE
                  </span>
                  <span className="text-2xl font-black text-amber-400 font-mono tracking-widest">
                    {roomCode}
                  </span>
                </div>
                <button
                  onClick={handleCopyCode}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 transition-all"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'Copied!' : 'Copy Code'}
                </button>
              </div>

              {/* Racers in Room */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-cyan-400" /> RACERS IN ROOM ({players.length}/4)
                  </span>
                  <span className="text-xs text-emerald-400 font-mono">SERVER ROOM SYNC ACTIVE</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {[0, 1, 2, 3].map((slotIdx) => {
                    const player = players[slotIdx];
                    if (player) {
                      return (
                        <div
                          key={player.id}
                          className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 flex items-center justify-between"
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="w-10 h-10 rounded-xl flex items-center justify-center text-lg font-black"
                              style={{ backgroundColor: player.carSkin.color + '22', color: player.carSkin.color }}
                            >
                              {player.avatar}
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-bold text-white">{player.name}</span>
                                {player.isHost && (
                                  <Crown className="w-3.5 h-3.5 text-amber-400" />
                                )}
                              </div>
                              <span className="text-xs text-slate-400 font-mono">
                                {player.carSkin.name}
                              </span>
                            </div>
                          </div>
                          <div className="text-right">
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                player.ready
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              }`}
                            >
                              {player.ready ? 'READY' : 'WAITING'}
                            </span>
                            <span className="block text-[10px] text-slate-500 font-mono mt-0.5">
                              {player.ping}ms
                            </span>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={slotIdx}
                        className="bg-slate-950/40 p-3.5 rounded-xl border border-dashed border-slate-800 flex items-center justify-center text-xs text-slate-600 font-mono"
                      >
                        + WAITING FOR RACER {slotIdx + 1}...
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Ready / Launch Actions */}
              <div className="flex gap-3 pt-2">
                {!isHost && (
                  <button
                    onClick={handleToggleReady}
                    className={`flex-1 py-3.5 rounded-xl font-black text-sm transition-all flex items-center justify-center gap-2 ${
                      isReady
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 text-amber-400 border border-slate-700'
                    }`}
                  >
                    <Check className="w-4 h-4" /> {isReady ? 'READY TO RACE' : 'CLICK WHEN READY'}
                  </button>
                )}

                {isHost && (
                  <button
                    onClick={handleLaunchRace}
                    className="flex-1 py-3.5 rounded-xl bg-gradient-to-r from-red-600 via-amber-500 to-yellow-400 hover:brightness-110 font-black text-slate-950 text-base shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 transition-all"
                  >
                    <Play className="w-5 h-5 fill-slate-950" /> START 7KM HIGHWAY RACE
                  </button>
                )}
              </div>
            </div>
          )}

          {/* CAR SELECTOR */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-3 flex items-center gap-1.5">
              <Gauge className="w-4 h-4 text-amber-400" /> SELECT YOUR RACING MACHINE
            </span>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {RACE_CARS.map((car) => {
                const isSelected = selectedCar.id === car.id;


  return (
                  <div
                    key={car.id}
                    onClick={() => {
                      setSelectedCar(car);
                      playClickSound();
                    }}
                    className={`cursor-pointer p-3 rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-slate-800 border-amber-400 shadow-md shadow-amber-500/20'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div
                      className="w-full h-8 rounded-lg mb-2 flex items-center justify-center font-black text-xs"
                      style={{ backgroundColor: car.color }}
                    >
                      🏎️
                    </div>
                    <span className="text-xs font-bold text-white block truncate">{car.name}</span>
                    <span className="text-[10px] text-amber-400 font-mono block">
                      {car.topSpeed} km/h max
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: RULES & REWARDS (5 COLS) */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {/* Rules Card */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex flex-col gap-4 shadow-xl">
            <div className="flex items-center gap-2 text-amber-400">
              <Trophy className="w-5 h-5" />
              <h3 className="text-sm font-black uppercase tracking-wider">7KM HIGHWAY RULES</h3>
            </div>

            <div className="space-y-3 text-xs text-slate-300">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-white block">10 to 30 Minute Race Pace:</span>
                  Realistic 7km highway endurance. Avoid crashes, maintain 120-180 km/h, and draft behind rivals.
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-start gap-2.5">
                <Flame className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-white block">Highway Curves & Obstacles:</span>
                  Highway bends continuously using dynamic curves. Dodge broken cars, oil slicks, and traffic cones!
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-start gap-2.5">
                <Shield className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-white block">Crash Recovery & Off-Road:</span>
                  Hitting obstacles stops your car for 3s recovery. Driving on the shoulder reduces speed to 20%.
                </div>
              </div>
            </div>

            {/* Payouts */}
            <div className="border-t border-slate-800 pt-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                FINISH LINE STREET COIN REWARDS
              </span>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30">
                  <span className="text-[10px] text-amber-400 font-bold block">1ST PLACE</span>
                  <span className="text-sm font-black text-white font-mono">+500 SC</span>
                </div>
                <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
                  <span className="text-[10px] text-slate-400 font-bold block">2ND PLACE</span>
                  <span className="text-sm font-black text-white font-mono">+300 SC</span>
                </div>
                <div className="p-2 rounded-xl bg-slate-800 border border-slate-700">
                  <span className="text-[10px] text-slate-400 font-bold block">3RD PLACE</span>
                  <span className="text-sm font-black text-white font-mono">+100 SC</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StreetRaceLobby;
