'use client';

import { gameNameStorageKey } from '@/lib/gameIdentity';
import React, { useState, useEffect, useRef } from 'react';
import {
  Swords,
  Shield,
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
  Skull,
  Crosshair,
  Volume2,
} from 'lucide-react';
import { playClickSound, playSuccessSound } from '@/lib/sound';
import { useLanguage } from '@/src/contexts/LanguageContext';

export type TurfRole = 'attacker' | 'defender';

export interface TurfLobbyPlayer {
  id: string;
  name: string;
  role: TurfRole;
  avatar: string;
  color: string;
  isHost: boolean;
  ready: boolean;
  ping: number;
}

interface TurfWarLobbyProps {
  onBack: () => void;
  onStartMatch: (roomCode: string, isHost: boolean, role: TurfRole, players: TurfLobbyPlayer[]) => void;
  currentCoins: number;
  initialRoomCode?: string;
  onToast: (msg: string) => void;
}

const ROLES_INFO = {
  attacker: {
    title: 'ATTACKER',
    icon: '⚔️',
    color: '#EF4444',
    badge: 'STRIKE FORCE',
    perk: '+20% Gun Damage & Faster Laser Spread',
    desc: 'Charge enemy waves, breach armored syndicate buses, and hunt hostile bosses.',
  },
  defender: {
    title: 'DEFENDER',
    icon: '🛡️',
    color: '#3B82F6',
    badge: 'FORTRESS GUARD',
    perk: '+35% Max Armor Shield & Zone Health Regeneration',
    desc: 'Protect turf control capture zones, absorb heavy fire, and revive fallen teammates.',
  },
};

const AVATARS = ['🔥', '💀', '👑', '⚡', '🦁', '🎯', '🚀', '💣'];
const COLORS = ['#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'];

export function TurfWarLobby({
  onBack,
  onStartMatch,
  currentCoins,
  initialRoomCode,
  onToast,
}: TurfWarLobbyProps) {
  const { t } = useLanguage();
  const [myId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const telegramId = window.Telegram?.WebApp?.initDataUnsafe?.user?.id;
      if (telegramId) return String(telegramId);
      let saved = localStorage.getItem('street_turf_player_id');
      if (!saved) {
        saved = `turf_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        localStorage.setItem('street_turf_player_id', saved);
      }
      return saved;
    }
    return `turf_${Date.now()}`;
  });

  const [myName, setMyName] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const tg = window.Telegram?.WebApp?.initDataUnsafe?.user?.username;
        if (tg) return `@${tg}`;
      } catch {}
      const saved = localStorage.getItem(gameNameStorageKey('turfwar'));
      if (saved) return saved;
    }
    return `Hustler_${Math.floor(100 + Math.random() * 900)}`;
  });

  const [myRole, setMyRole] = useState<TurfRole>('attacker');
  const [myAvatar, setMyAvatar] = useState<string>(AVATARS[0]);
  const [myColor, setMyColor] = useState<string>(COLORS[0]);

  // Room state
  const [roomCode, setRoomCode] = useState<string>(initialRoomCode || '');
  const [inputCode, setInputCode] = useState<string>('');
  const [isHost, setIsHost] = useState<boolean>(false);
  const [inRoom, setInRoom] = useState<boolean>(false);
  const [players, setPlayers] = useState<TurfLobbyPlayer[]>([]);
  const [copied, setCopied] = useState<boolean>(false);
  const startedRef = useRef(false);

  const roomRequest = async (action: string, extra: Record<string, unknown> = {}) => {
    const initData = window.Telegram?.WebApp?.initData || '';
    const response = await fetch('/api/turfwar/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      cache: 'no-store',
      body: JSON.stringify({
        action, initData, playerName: myName, role: myRole, avatar: myAvatar, color: myColor, ...extra,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.ok) throw new Error(data?.error || 'Could not connect to the Turf War room.');
    return data;
  };

  // Auto-join shared invite links using the same server-backed room flow.
  useEffect(() => {
    if (initialRoomCode) joinRoomWithCode(initialRoomCode, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoomCode]);

  // Cross-device lobby presence and host-start updates are polled from the server.
  useEffect(() => {
    if (!roomCode || !inRoom) return;
    let active = true;
    const poll = async () => {
      try {
        const data = await roomRequest('poll', { roomCode });
        if (!active) return;
        setPlayers(data.players || []);
        if (data.status === 'started' && !startedRef.current) {
          startedRef.current = true;
          const current = (data.players || []) as TurfLobbyPlayer[];
          playSuccessSound();
          onToast(t('turf_toast_match_started', 'Match started! Loading 1-Hour Turf Warzone...'));
          onStartMatch(roomCode, isHost, myRole, current);
        }
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'Lost connection to the Turf War room.';
        if (/expired|not a member|not found/i.test(message)) {
          onToast(message);
          setInRoom(false);
        }
      }
    };
    void poll();
    const timer = window.setInterval(poll, 1200);
    return () => { active = false; window.clearInterval(timer); };
    // room identity controls this polling lifecycle; roomRequest reads current profile state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, inRoom]);

  // Create a room on the shared server so every Telegram device can discover it.
  const handleCreateRoom = async () => {
    playClickSound();
    try {
      const data = await roomRequest('create');
      startedRef.current = false;
      setRoomCode(data.roomCode);
      setIsHost(true);
      setPlayers(data.players || []);
      setInRoom(true);
      onToast(t('turf_toast_room_created', 'Squad Room Created: {code}').replace('{code}', data.roomCode));
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Could not create Turf War room.');
    }
  };

  // Join by code using server membership, not browser-local BroadcastChannel.
  const joinRoomWithCode = async (targetCode: string, host = false) => {
    const clean = targetCode.trim().toUpperCase();
    if (!clean) {
      onToast(t('turf_toast_valid_room', 'Enter a valid room code!'));
      return;
    }
    playClickSound();
    try {
      const data = await roomRequest('join', { roomCode: clean });
      startedRef.current = false;
      setRoomCode(data.roomCode);
      setIsHost(Boolean(data.isHost || host));
      setPlayers(data.players || []);
      setInRoom(true);
      onToast(t('turf_toast_joined_room', 'Joined room {code}! Connecting...').replace('{code}', data.roomCode));
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Could not join this Turf War room.');
    }
  };

  // Random join searches the same live server room list as manual code joining.
  const handleRandomJoin = async () => {
    playClickSound();
    try {
      const data = await roomRequest('random_join');
      startedRef.current = false;
      setRoomCode(data.roomCode);
      setIsHost(false);
      setPlayers(data.players || []);
      setInRoom(true);
      onToast(t('turf_toast_joined_room', 'Joined room {code}! Connecting...').replace('{code}', data.roomCode));
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'No open Turf War room is available.');
    }
  };

  const handleToggleReady = async () => {
    playClickSound();
    const current = players.find((p) => p.id === myId);
    const nextReady = !current?.ready;
    setPlayers((prev) => prev.map((p) => p.id === myId ? { ...p, ready: nextReady } : p));
    try { await roomRequest('ready', { roomCode, ready: nextReady }); }
    catch (error) { onToast(error instanceof Error ? error.message : 'Could not update ready status.'); }
  };

  const handleChangeRole = async (role: TurfRole) => {
    playClickSound();
    setMyRole(role);
    setPlayers((prev) => prev.map((p) => p.id === myId ? { ...p, role } : p));
    if (inRoom && roomCode) {
      try { await roomRequest('role', { roomCode, role }); }
      catch (error) { onToast(error instanceof Error ? error.message : 'Could not update your role.'); }
    }
  };

  const handleHostStart = async () => {
    if (!isHost || !roomCode) return;
    playSuccessSound();
    try {
      const data = await roomRequest('start', { roomCode });
      const matchPlayers = (data.players || players) as TurfLobbyPlayer[];
      setPlayers(matchPlayers);
      startedRef.current = true;
      onStartMatch(roomCode, true, myRole, matchPlayers);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Could not start Turf War.');
    }
  };

  const handleLeaveRoom = async () => {
    try { await roomRequest('leave', { roomCode }); } catch {}
    startedRef.current = false;
    setInRoom(false);
    setRoomCode('');
    setPlayers([]);
    setIsHost(false);
  };

  // Copy Room Code
  const handleCopyCode = () => {
    playClickSound();
    navigator.clipboard?.writeText(roomCode);
    setCopied(true);
    onToast(t('turf_toast_copied_code', 'Copied room code: {code}').replace('{code}', roomCode));
    setTimeout(() => setCopied(false), 2000);
  };

  // -------------------------------------------------------------
  // VIEW 1: LOBBY BROWSER (CREATE / JOIN / RANDOM)
  // -------------------------------------------------------------
  if (!inRoom) {
    return (
      <div className="w-full max-w-md mx-auto p-4 flex flex-col min-h-[90vh] justify-between text-white animate-in fade-in select-none font-sans">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between mb-4">
            <button
              onClick={onBack}
              type="button"
              className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white transition-all cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFD700]/10 border border-[#FFD700]/30 text-[#FFD700] text-xs font-black">
              <Coins className="w-3.5 h-3.5 text-[#FFD700]" />
              <span>{currentCoins.toLocaleString()} SC</span>
            </div>
          </div>

          {/* Banner */}
          <div className="text-center mb-6">
            <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-red-600 to-amber-600 mx-auto flex items-center justify-center text-3xl shadow-[0_0_30px_rgba(239,68,68,0.5)] mb-3 border border-white/20">
              ⚔️
            </div>
            <h1 className="text-2xl font-black uppercase tracking-tight text-white flex items-center justify-center gap-2">
              <span>{t('turf_lobby_title', 'TURF WAR MULTIPLAYER')}</span>
            </h1>
            <p className="text-xs text-[#FFD700] font-bold mt-1 tracking-wide">
              {t('turf_lobby_subtitle', 'UNLIMITED PROGRESS • 1 HOUR PER MATCH • 4 PLAYERS')}
            </p>
          </div>

          {/* Player Profile & Role Pre-select */}
          <div className="p-4 rounded-3xl bg-[#141622] border border-white/10 shadow-xl mb-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">{myAvatar}</span>
                <input
                  type="text"
                  value={myName}
                  onChange={(e) => { const next = e.target.value.slice(0, 18); setMyName(next); try { localStorage.setItem(gameNameStorageKey('turfwar'), next); } catch {} }}
                  maxLength={18}
                  className="bg-transparent border-b border-white/20 text-xs font-black uppercase text-white focus:outline-none focus:border-[#FFD700] px-1 py-0.5"
                  placeholder={t("turf_name_placeholder", "Your Hustler Name")}
                />
                <button type="button" onClick={() => { const clean = myName.trim().replace(/\s+/g, " "); if (!clean) return; setMyName(clean); localStorage.setItem(gameNameStorageKey("turfwar"), clean); onToast("Turf War name saved."); }} className="rounded-lg bg-amber-400 px-2 py-1.5 text-[9px] font-black text-black">SAVE</button>
              </div>
              <span className="text-[10px] text-gray-400 font-mono uppercase">{t('turf_lobby_hero', 'LOBBY HERO')}</span>
            </div>

            {/* Avatar & Color Pickers */}
            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <div className="flex items-center gap-1">
                {AVATARS.slice(0, 5).map((av) => (
                  <button
                    key={av}
                    onClick={() => setMyAvatar(av)}
                    type="button"
                    className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs transition-all ${
                      myAvatar === av ? 'bg-[#FFD700] scale-110 shadow-md' : 'bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                {COLORS.slice(0, 5).map((col) => (
                  <button
                    key={col}
                    onClick={() => setMyColor(col)}
                    type="button"
                    style={{ backgroundColor: col }}
                    className={`w-5 h-5 rounded-full transition-transform ${
                      myColor === col ? 'ring-2 ring-white scale-125' : 'opacity-70'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Role Switcher */}
            <div>
              <span className="text-[10px] text-gray-400 font-black uppercase tracking-wider block mb-1.5">
                {t('turf_role_select', 'SELECT 1-HOUR ROLE:')}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['attacker', 'defender'] as TurfRole[]).map((r) => {
                  const info = ROLES_INFO[r];
                  const isSel = myRole === r;
                  return (
                    <button
                      key={r}
                      onClick={() => handleChangeRole(r)}
                      type="button"
                      className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        isSel
                          ? 'bg-[#FFD700]/15 border-[#FFD700] shadow-[0_0_15px_rgba(255,215,0,0.3)]'
                          : 'bg-black/40 border-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-black uppercase text-white flex items-center gap-1">
                          <span>{info.icon}</span>
                          <span>{r === 'attacker' ? t('turf_role_attacker', 'ATTACKER') : t('turf_role_defender', 'DEFENDER')}</span>
                        </span>
                        <span
                          className={`text-[8px] font-black px-1.5 py-0.5 rounded-md ${
                            r === 'attacker' ? 'bg-red-500/20 text-red-400' : 'bg-blue-500/20 text-blue-400'
                          }`}
                        >
                          {r === 'attacker' ? t('turf_role_attacker_badge', 'STRIKE FORCE') : t('turf_role_defender_badge', 'FORTRESS GUARD')}
                        </span>
                      </div>
                      <p className="text-[9px] text-gray-400 leading-tight line-clamp-2">
                        {r === 'attacker' ? t('turf_role_attacker_perk', '+20% Gun Damage & Faster Laser Spread') : t('turf_role_defender_perk', '+35% Max Armor Shield & Zone Health Regeneration')}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Action 1: Create Custom Squad Room */}
          <div className="p-4 rounded-3xl bg-gradient-to-b from-[#1C1E2B] to-[#12131C] border border-[#FFD700]/50 shadow-xl mb-3">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-[#FFD700]/20 text-[#FFD700] flex items-center justify-center">
                <Crown className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-black uppercase text-white">{t('turf_create_squad_room', 'Create Squad Room (Host)')}</h3>
                <p className="text-[10px] text-gray-400">{t('turf_create_squad_desc', 'Generate 4-player room code & lead the war')}</p>
              </div>
            </div>
            <button
              onClick={handleCreateRoom}
              type="button"
              className="w-full py-3 rounded-2xl bg-[#FFD700] hover:bg-[#FFD700]/90 text-black font-black text-xs uppercase tracking-wider shadow-lg shadow-[#FFD700]/20 active:scale-95 transition-all cursor-pointer"
            >
              {t('turf_create_room', 'CREATE TURF ROOM')}
            </button>
          </div>

          {/* Action 2: Quick Random Join */}
          <div className="p-4 rounded-3xl bg-gradient-to-b from-[#1A1F2E] to-[#121520] border border-sky-500/40 shadow-xl mb-3">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center">
                <Radio className="w-4 h-4 animate-pulse" />
              </div>
              <div>
                <h3 className="text-xs font-black uppercase text-white">{t('turf_quick_random_join', 'Quick Random Join')}</h3>
                <p className="text-[10px] text-gray-400">{t('turf_random_join_desc', 'Drop into any open active city warfare match')}</p>
              </div>
            </div>
            <button
              onClick={handleRandomJoin}
              type="button"
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-sky-500/30 active:scale-95 transition-all cursor-pointer"
            >
              {t('turf_random_join_button', 'RANDOM JOIN SQUAD')}
            </button>
          </div>

          {/* Action 3: Join with Code */}
          <div className="p-3.5 rounded-3xl bg-black/60 border border-white/10 shadow-xl flex items-center gap-2">
            <input
              type="text"
              placeholder={t("turf_enter_code_placeholder", "ENTER CODE (TURF-XXXX)")}
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value.toUpperCase())}
              maxLength={12}
              className="flex-1 bg-transparent px-3 py-2 text-xs text-white uppercase font-mono font-bold tracking-widest placeholder:text-gray-600 focus:outline-none"
            />
            <button
              onClick={() => joinRoomWithCode(inputCode, false)}
              type="button"
              className="px-5 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white font-black text-xs uppercase active:scale-95 cursor-pointer"
            >
              {t('turf_join', 'JOIN')}
            </button>
          </div>
        </div>

        {/* Rules Card Footer */}
        <div className="p-3.5 rounded-2xl bg-black/40 border border-white/5 text-[10px] text-gray-400 space-y-1 my-3">
          <div className="text-white font-black uppercase flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#FFD700]" />
            <span>{t('turf_rules', 'TURF WAR RULES')}</span>
          </div>
          <p>• {t('turf_rules_waves', 'Unlimited Waves: Enemies grow stronger every wave without end.')}</p>
          <p>• {t('turf_rules_hour', '1 Hour Match: Survive for 3600 seconds to claim the +1,000 SC Vault Bonus.')}</p>
          <p>• {t('turf_rules_rewards', 'Rewards: +10 SC per kill • +100 SC per wave survived.')}</p>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW 2: ACTIVE SQUAD LOBBY ROOM
  // -------------------------------------------------------------
  const allReady = players.every((p) => p.ready);

  return (
    <div className="w-full max-w-md mx-auto p-4 flex flex-col min-h-[90vh] justify-between text-white animate-in zoom-in-95 select-none font-sans">
      <div>
        {/* Header with Exit */}
        <div className="flex items-center justify-between mb-3">
          <button
            onClick={() => {
              playClickSound();
              void handleLeaveRoom();
            }}
            type="button"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600/20 border border-red-500/40 text-red-400 text-xs font-black">
            <Radio className="w-3.5 h-3.5 animate-pulse" />
            <span>{t('turf_lobby_ready', 'LOBBY READY')} ({players.length}/4)</span>
          </div>
        </div>

        {/* Big Room Code Header */}
        <div className="p-4 rounded-3xl bg-gradient-to-b from-[#1C1E2E] to-[#11121C] border-2 border-[#FFD700] text-center shadow-[0_0_35px_rgba(255,215,0,0.25)] mb-4">
          <span className="text-[10px] text-gray-400 uppercase font-mono tracking-widest block mb-1">
            {t('turf_room_frequency', 'SQUAD ROOM FREQUENCY')}
          </span>
          <div className="flex items-center justify-center gap-3">
            <span className="text-3xl font-black font-mono tracking-wider text-white">
              {roomCode}
            </span>
            <button
              onClick={handleCopyCode}
              type="button"
              className="p-2 rounded-2xl bg-[#FFD700] text-black active:scale-95 hover:brightness-110 shadow cursor-pointer"
              title={t("turf_copy_room_code", "Copy Room Code")}
            >
              {copied ? <Check className="w-5 h-5 text-black" /> : <Copy className="w-5 h-5 text-black" />}
            </button>
          </div>
          <p className="text-[11px] text-gray-300 mt-2">
            {t('turf_share_room_code', 'Share this code with teammates to join before the 1-hour warfare begins!')}
          </p>
        </div>

        {/* 4 Squad Player Slots */}
        <div className="space-y-2.5 mb-4">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-black uppercase text-gray-400">{t('turf_squad_members', 'Squad Members (Max 4)')}</span>
            <span className="text-[10px] font-mono text-emerald-400">Live server sync</span>
          </div>

          {[0, 1, 2, 3].map((slotIdx) => {
            const p = players[slotIdx];
            if (p) {
              const isMe = p.id === myId;
              const roleInfo = ROLES_INFO[p.role];
              return (
                <div
                  key={p.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between transition-all ${
                    isMe
                      ? 'bg-gradient-to-r from-amber-500/15 to-[#FFD700]/15 border-[#FFD700]'
                      : 'bg-[#141520] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center text-lg border-2"
                      style={{ borderColor: p.color, backgroundColor: `${p.color}25` }}
                    >
                      {p.avatar}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-white">{p.name}</span>
                        {p.isHost && (
                          <span className="px-1.5 py-0.2 rounded-md bg-[#FFD700] text-black text-[9px] font-black uppercase">
                            HOST
                          </span>
                        )}
                        {isMe && (
                          <span className="text-[9px] text-[#FFD700] font-mono font-bold">({t('turf_you', 'YOU')})</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span
                          className={`text-[9px] font-black uppercase px-1.5 py-0.2 rounded ${
                            p.role === 'attacker'
                              ? 'bg-red-500/20 text-red-400'
                              : 'bg-blue-500/20 text-blue-400'
                          }`}
                        >
                          {roleInfo.icon} {roleInfo.title}
                        </span>
                        <span className="text-[9px] text-gray-400 font-mono">{p.ping}ms</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    {p.ready ? (
                      <span className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500 text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                        {t('turf_ready', 'READY')}
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-full bg-white/10 text-gray-400 text-[10px] font-bold uppercase">
                        {t('turf_waiting', 'WAITING')}
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={`empty_${slotIdx}`}
                className="p-3 rounded-2xl border border-dashed border-white/15 bg-black/30 flex items-center justify-center text-gray-500 text-xs font-mono"
              >
                {t('turf_empty_slot', '+ Empty Squad Slot')}
              </div>
            );
          })}
        </div>

        {/* Change Role While in Lobby */}
        <div className="p-3 rounded-2xl bg-black/40 border border-white/10 mb-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] text-gray-400 font-black uppercase">{t('turf_your_role', 'Your 1-Hour Role:')}</span>
            <span className="text-xs font-black text-[#FFD700] uppercase">
              {ROLES_INFO[myRole].icon} {ROLES_INFO[myRole].title}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['attacker', 'defender'] as TurfRole[]).map((r) => (
              <button
                key={r}
                onClick={() => handleChangeRole(r)}
                type="button"
                className={`py-2 px-3 rounded-xl text-xs font-black uppercase transition-all ${
                  myRole === r
                    ? 'bg-white/20 text-white border border-[#FFD700]'
                    : 'bg-white/5 text-gray-400 hover:text-white'
                }`}
              >
                {ROLES_INFO[r].icon} {ROLES_INFO[r].title}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Lobby Action Controls */}
      <div className="space-y-2 pt-2">
        {isHost ? (
          <button
            onClick={handleHostStart}
            type="button"
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-[#FFD700] to-yellow-400 text-black font-black text-sm uppercase tracking-wider shadow-[0_0_30px_rgba(255,215,0,0.5)] active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <Play className="w-5 h-5 fill-black" />
            <span>{t('turf_start_host', 'START 1-HOUR TURF WAR (HOST)')}</span>
          </button>
        ) : (
          <button
            onClick={handleToggleReady}
            type="button"
            className={`w-full py-4 rounded-2xl font-black text-sm uppercase tracking-wider active:scale-95 transition-all cursor-pointer ${
              players.find((p) => p.id === myId)?.ready
                ? 'bg-emerald-600 text-white shadow-[0_0_20px_rgba(16,185,129,0.5)]'
                : 'bg-[#FFD700] text-black shadow-lg shadow-[#FFD700]/30'
            }`}
          >
            {players.find((p) => p.id === myId)?.ready ? t('turf_ready_wait_host', 'READY! (WAITING FOR HOST)') : t('turf_press_ready', 'PRESS TO BE READY')}
          </button>
        )}

        <div className="text-center text-[10px] text-gray-500 font-mono">
          {t('turf_match_summary', 'Unlimited Waves • 1-Hour Match Countdown • 10 SC / Kill')}
        </div>
      </div>
    </div>
  );
}

export default TurfWarLobby;
