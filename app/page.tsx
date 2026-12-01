'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, useSyncExternalStore } from 'react';
import nextDynamic from 'next/dynamic';

const LazyScreenLoading = () => (
  <div className="w-full min-h-[45vh] flex items-center justify-center text-xs font-bold tracking-widest text-[#FFD700]">
    LOADING STREET LIFE...
  </div>
);
import { NavTab, TelegramUser, LeaderboardEntry, UserGameState } from '@/types/game';
import {
  subscribeGameState,
  getGameStateSnapshot,
  SERVER_GAME_STATE_SNAPSHOT,
  getLeaderboard,
  saveDailyClaim,
  saveHasPlayedToday,
  resetDailyTestState,
  applyInviteCode,
  simulateReferralInvited,
  tickGameState,
  setAuthoritativeStreetCoin,
  setAuthoritativeTransactions,
} from '@/lib/storage';
import { initTelegramWebApp, getTelegramInitData, BotNotification } from '@/lib/telegram';
import { playCoinSound, playClickSound, playSuccessSound } from '@/lib/sound';
import Link from 'next/link';
import { Bot, X, Eye, EyeOff, Wallet, CheckSquare, Tv, Gift, Swords, Mic2, Gamepad2, Shield } from 'lucide-react';
import { TopBar } from '@/components/TopBar';
import { CenterLogo } from '@/components/CenterLogo';
import { HeroBalanceCard } from '@/components/HeroBalanceCard';
import { DailyRewardStrip } from '@/components/DailyRewardStrip';
import { ReferralCard } from '@/components/ReferralCard';
import { Leaderboard } from '@/components/Leaderboard';
import { GameCards } from '@/components/GameCards';
const BankScreen = nextDynamic(() => import('@/components/BankScreen').then((m) => m.BankScreen), { loading: () => <LazyScreenLoading /> });
const InventoryScreen = nextDynamic(() => import('@/components/InventoryScreen').then((m) => m.InventoryScreen), { loading: () => <LazyScreenLoading /> });
const WatchScreen = nextDynamic(() => import('@/components/WatchScreen').then((m) => m.WatchScreen), { loading: () => <LazyScreenLoading /> });
const TasksScreen = nextDynamic(() => import('@/components/TasksScreen').then((m) => m.TasksScreen), { loading: () => <LazyScreenLoading /> });
const GamesScreen = nextDynamic(() => import('@/components/GamesScreen').then((m) => m.GamesScreen), { loading: () => <LazyScreenLoading /> });
import { BottomNav } from '@/components/BottomNav';
import { TabPlaceholder } from '@/components/TabPlaceholder';
const StudioScreen = nextDynamic(() => import('@/components/StudioScreen').then((m) => m.StudioScreen), { loading: () => <LazyScreenLoading /> });
const ProfileScreen = nextDynamic(() => import('@/components/ProfileScreen').then((m) => m.ProfileScreen), { loading: () => <LazyScreenLoading /> });
const AdminPanelScreen = nextDynamic(() => import('@/components/AdminPanelScreen').then((m) => m.AdminPanelScreen), { loading: () => <LazyScreenLoading /> });
const ToughWarScreen = nextDynamic(() => import('@/components/ToughWarScreen').then((m) => m.ToughWarScreen), { loading: () => <LazyScreenLoading /> });
import { ProfileModal } from '@/components/ProfileModal';
import { TonModal } from '@/components/TonModal';
const StreetGalaxyShooterModal = nextDynamic(() => import('@/components/StreetGalaxyShooterModal').then((m) => m.StreetGalaxyShooterModal), { loading: () => <LazyScreenLoading /> });
const StreetRaceModal = nextDynamic(() => import('@/components/StreetRaceModal').then((m) => m.StreetRaceModal), { loading: () => <LazyScreenLoading /> });
const StreetRiderModal = nextDynamic(() => import('@/components/StreetRiderModal').then((m) => m.StreetRiderModal), { loading: () => <LazyScreenLoading /> });
import { TransactionsModal } from '@/components/TransactionsModal';
import { HowToPlayModal } from '@/components/HowToPlayModal';
import { useLanguage } from '@/src/contexts/LanguageContext';

function getTelegramUserSnapshot(): TelegramUser | null {
  if (typeof window === 'undefined') return null;
  // Telegram may inject WebApp.initData after the first React render.
  // Read the live value instead of permanently caching an initial null.
  return window.Telegram?.WebApp?.initDataUnsafe?.user || null;
}

function subscribeTelegramUser(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('load', callback);
  window.addEventListener('streetlife_telegram_user_ready', callback);
  return () => {
    window.removeEventListener('load', callback);
    window.removeEventListener('streetlife_telegram_user_ready', callback);
  };
}

export default function StreetLifeApp() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<NavTab>('HOME');
  const [leaderboard] = useState<LeaderboardEntry[]>(() => getLeaderboard());
  const [isLeaderboardVisible, setIsLeaderboardVisible] = useState(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Reactive Game State Store (streetLife_save_v2)
  const gameState: UserGameState = useSyncExternalStore(
    subscribeGameState,
    getGameStateSnapshot,
    () => SERVER_GAME_STATE_SNAPSHOT
  );

  // Reactive Telegram User Store
  const telegramUser = useSyncExternalStore<TelegramUser | null>(
    subscribeTelegramUser,
    getTelegramUserSnapshot,
    () => null
  );

  const [isMounted, setIsMounted] = useState<boolean>(false);
  const activeGameState = isMounted ? gameState : SERVER_GAME_STATE_SNAPSHOT;
  const activeTelegramUser = isMounted ? telegramUser : null;

  // Admin access is tied to the verified Telegram numeric ID, never a username or email.
  const isStreetLifeAdmin = String(activeTelegramUser?.id ?? '') === '7184752443';

  // Modals
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isTonModalOpen, setIsTonModalOpen] = useState(false);
  const [isShooterModalOpen, setIsShooterModalOpen] = useState(false);
  const [isRaceModalOpen, setIsRaceModalOpen] = useState(false);
  const [isRiderModalOpen, setIsRiderModalOpen] = useState(false);
  const [isTransactionsOpen, setIsTransactionsOpen] = useState(false);
  const [showNovelModal, setShowNovelModal] = useState<boolean>(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [is3DGameActive, setIs3DGameActive] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [botAlert, setBotAlert] = useState<BotNotification | null>(null);
  const [isChromeHidden, setIsChromeHidden] = useState<boolean>(false);

  const closeAllModals = () => {
    setIsProfileOpen(false);
    setIsTonModalOpen(false);
    setIsShooterModalOpen(false);
    setIsRaceModalOpen(false);
    setIsRiderModalOpen(false);
    setIsTransactionsOpen(false);
    setShowNovelModal(false);
    setIsHowToPlayOpen(false);
  };

  // Initial loading window + background police heat decay timer + bot notification listener
  useEffect(() => {
    // Read a referral code passed through the STREET LIFE Telegram bot.
    // Telegram Mini Apps provide start_param; browser testing can use startapp/start.
    try {
      const telegramStartParam = (
        window.Telegram?.WebApp?.initDataUnsafe as
          | { start_param?: string }
          | undefined
      )?.start_param;

      const urlParams = new URLSearchParams(window.location.search);
      const browserStartParam =
        urlParams.get('startapp') || urlParams.get('start');

      const referralCode = (telegramStartParam || browserStartParam || '').trim();

      if (referralCode) {
        const result = applyInviteCode(referralCode);

        if (result.success) {
          playSuccessSound();
          playCoinSound();
          window.setTimeout(() => setToastMessage(result.message), 0);
        }
      }
    } catch (error) {
      console.error('Telegram referral-link processing failed:', error);
    }

    if (typeof window !== 'undefined') {
      try {
        window?.Telegram?.WebApp?.ready?.();
        window?.Telegram?.WebApp?.expand?.();
      } catch {}
    }

    initTelegramWebApp();
    // Notify the external store after Telegram's WebApp bridge is initialized.
    window.dispatchEvent(new Event('streetlife_telegram_user_ready'));

    const timer = setTimeout(() => {
      setIsMounted(true);
      setIsLoading(false);
    }, 600);

    // Periodic police heat decay (-1% every 2 min) & cooldown check
    const decayTimer = setInterval(() => {
      tickGameState();
    }, 10000);

    // Real-time listener for automated Telegram Bot notifications
    const handleBotNotification = (e: Event) => {
      const customEvent = e as CustomEvent<BotNotification>;

      if (customEvent.detail) {
        setBotAlert(customEvent.detail);
        playSuccessSound();
      }
    };

    window.addEventListener('streetlife_bot_notification', handleBotNotification);

    return () => {
      clearTimeout(timer);
      clearInterval(decayTimer);
      window.removeEventListener('streetlife_bot_notification', handleBotNotification);
    };
  }, []);

  // Register the Telegram player on the server as soon as the signed Mini App
  // session is available. Daily login and other account-backed rewards require
  // this players row to exist before their first claim.
  useEffect(() => {
    if (!isMounted || !activeTelegramUser) return;
    const initData = getTelegramInitData();
    if (!initData) return;

    let active = true;
    void fetch('/api/player/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-telegram-init-data': initData,
      },
      cache: 'no-store',
    })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.ok) {
          throw new Error(result.error || 'Player registration failed.');
        }
        // Load the canonical account wallet only after server-side Telegram verification.
        const balanceResponse = await fetch('/api/player/balance', {
          method: 'GET',
          headers: { 'x-telegram-init-data': initData },
          cache: 'no-store',
        });
        const balanceResult = await balanceResponse.json().catch(() => ({}));
        if (!balanceResponse.ok || !Number.isSafeInteger(balanceResult.coins) || balanceResult.coins < 0) {
          throw new Error(balanceResult.error || 'Could not load your saved Street Coin balance.');
        }
        if (active) setAuthoritativeStreetCoin(balanceResult.coins);
        // Load only ledger-backed transactions for this signed Telegram account.
        const transactionsResponse = await fetch('/api/player/transactions', {
          method: 'GET',
          headers: { 'x-telegram-init-data': initData },
          cache: 'no-store',
        });
        const transactionsResult = await transactionsResponse.json().catch(() => ({}));
        if (active && transactionsResponse.ok && transactionsResult.ok && Array.isArray(transactionsResult.transactions)) {
          setAuthoritativeTransactions(transactionsResult.transactions);
        } else if (active) {
          setAuthoritativeTransactions([]);
          console.error('Could not load server transaction history:', transactionsResult.error || 'Invalid transaction response.');
        }
      })
      .catch((error) => {
        if (active) console.error('Telegram player registration failed:', error);
      });

    return () => {
      active = false;
    };
  }, [isMounted, activeTelegramUser]);

  useEffect(() => {
    let active = true;
    const refreshFeatureVisibility = async () => {
      const initData = getTelegramInitData();
      if (!initData) return;
      try {
        const response = await fetch('/api/feature-settings', {
          headers: { 'x-telegram-init-data': initData },
          cache: 'no-store',
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Feature settings unavailable.');
        if (active) setIsLeaderboardVisible(result.leaderboardVisible === true);
      } catch (error) {
        console.error('Could not load player feature settings:', error);
        if (active) setIsLeaderboardVisible(false);
      }
    };
    void refreshFeatureVisibility();
    const refreshTimer = window.setInterval(() => void refreshFeatureVisibility(), 15000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);

    setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  };

  // Claim through Telegram-verified server; never trust the amount supplied by the browser.
  const handleClaimDailyReward = async (_displayAmount: number, _displayPerk?: string): Promise<{ coins: number; perk: string }> => {
    const initData = getTelegramInitData();
    if (!initData) {
      showToast('Open STREET LIFE inside Telegram to claim your secure daily reward.');
      throw new Error('Telegram session is required.');
    }
    const response = await fetch('/api/daily-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-telegram-init-data': initData },
      cache: 'no-store',
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) {
      const message = result.error || 'Daily reward could not be claimed. Please try again.';
      showToast(message);
      throw new Error(message);
    }
    const reward = Number(result.reward);
    const streak = Number(result.streak);
    if (!Number.isSafeInteger(reward) || reward <= 0 || !Number.isInteger(streak) || streak < 1 || streak > 7) {
      throw new Error('The server returned an invalid daily reward.');
    }
    const serverBalance = Number(result.balance);
    if (!Number.isSafeInteger(serverBalance) || serverBalance < 0) {
      throw new Error('The server did not return a valid saved Street Coin balance.');
    }
    // The database has already credited the reward. Use its exact balance;
    // never add the reward to a possibly stale value held by this browser.
    setAuthoritativeStreetCoin(serverBalance);
    if (!result.alreadyClaimed) {
      saveDailyClaim(serverBalance, streak);
      playSuccessSound();
      showToast(`Claimed +${reward} Street Coins ${result.perk ? `& ${result.perk}` : ''}! Total: ${serverBalance.toLocaleString()} SC`);
    } else {
      showToast('You have already claimed today’s server-verified reward.');
    }
    return { coins: reward, perk: String(result.perk || '') };
  };

  // Simulate Playing 1 Game (Unlock daily reward)
  const handleSimulatePlayGame = () => {
    playCoinSound();
    saveHasPlayedToday(true);
    showToast('Game completed! Daily Reward is now unlocked 🔓');
  };

  // Reset test lock
  const handleResetTestLock = () => {
    playClickSound();
    resetDailyTestState();
    showToast('Daily Reward locked again for testing 🔒');
  };

  const handleComingSoonGame = (title: string) => {
    playClickSound();
    showToast(`${title} will arrive in future updates!`);
  };

  const handleApplyInvite = (code: string) => {
    const res = applyInviteCode(code);

    if (res.success) {
      playSuccessSound();
      playCoinSound();
    } else {
      playClickSound();
    }

    showToast(res.message);
  };

  const handleSimulateReferral = () => {
    playCoinSound();
    simulateReferralInvited();
    showToast('🤝 Someone joined via your invite! +10 Coins earned.');
  };

  return (
    <div id="street-life-scroll-root" className="w-full bg-[#0A0A0A] text-white flex flex-col items-center justify-between selection:bg-[#FFD700] selection:text-black">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#FFD700] text-black font-bold text-xs shadow-xl shadow-[#FFD700]/30 animate-in fade-in slide-in-from-top duration-200">
          {toastMessage}
        </div>
      )}

      {/* AUTOMATED TELEGRAM BOT NOTIFICATION BANNER */}
      {botAlert && (
        <div className="fixed top-16 left-4 right-4 z-[260] max-w-md mx-auto animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="rounded-2xl bg-[#0D1520]/95 border-2 border-cyan-400 p-3.5 shadow-[0_0_30px_rgba(6,182,212,0.4)] backdrop-blur-xl flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-cyan-400 animate-pulse" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-400 flex items-center gap-1">
                  Telegram Bot Notification • @Streetlifebot_bot
                </span>
                <button
                  onClick={() => setBotAlert(null)}
                  type="button"
                  className="p-1 rounded-full text-gray-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <h4 className="text-xs font-black text-white mt-0.5">{botAlert.title}</h4>
              <p className="text-[11px] text-gray-300 mt-0.5 leading-snug">{botAlert.message}</p>

              {botAlert.reward && (
                <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFD700]/20 text-[#FFD700] text-[10px] font-black border border-[#FFD700]/30">
                  <span>🪙 +{botAlert.reward} SC Credited</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOP BAR (Fixed Top with Hide/Show animation) */}
      <div
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
          isChromeHidden
            ? '-translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <TopBar
          telegramUser={activeTelegramUser}
          streetCoin={activeGameState.streetCoin}
          onOpenProfile={() => {
            closeAllModals();
            setActiveTab('PROFILE');
          }}
          onConnectWallet={() => setIsTonModalOpen(true)}
          onOpenTransactions={() => setIsTransactionsOpen(true)}
        />
      </div>

      {/* IMMERSIVE TOGGLE BUTTON (Player can hide and show top and bottom buttons) */}
      <button
        onClick={() => {
          playClickSound();
          setIsChromeHidden((prev) => !prev);
          showToast(
            !isChromeHidden
              ? '🕶️ Top & bottom controls hidden.'
              : '👁️ Top & bottom controls visible.'
          );
        }}
        type="button"
        title={isChromeHidden ? 'Show top & bottom bars' : 'Hide top & bottom bars'}
        className={`fixed z-50 transition-all duration-300 ${
          isChromeHidden
            ? 'top-3 right-3 bg-[#FFD700] text-black shadow-[0_0_15px_rgba(255,215,0,0.6)]'
            : 'bottom-20 right-3 bg-black/80 text-[#FFD700] border border-[#FFD700]/40 shadow-lg'
        } p-2.5 rounded-full flex items-center justify-center active:scale-95 cursor-pointer backdrop-blur-md`}
      >
        {isChromeHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
      </button>

      {/* MAIN CONTAINER (Mobile-First max-w-md centered, fully scrollable) */}
      <main
        className={`w-full max-w-md mx-auto ${
          isChromeHidden ? 'pt-3 pb-16' : 'pt-14 pb-28'
        } flex-1 flex flex-col min-h-0 overflow-visible transition-all duration-300`}
      >
        {activeTab === 'STUDIO' ? (
          <StudioScreen
            gameState={activeGameState}
            onToast={showToast}
            onNavigateTab={(tab) => {
              closeAllModals();
              setActiveTab(tab as NavTab);
            }}
          />
        ) : activeTab === 'GAMES' || activeTab === 'CRIB' ? (
          <GamesScreen
            gameState={activeGameState}
            onToast={showToast}
            onGameActiveChange={(isActive) => setIs3DGameActive(isActive)}
            onBackHome={() => {
              setIs3DGameActive(false);
              closeAllModals();
              setActiveTab('HOME');
            }}
          />
        ) : activeTab === 'SHOP' || activeTab === 'INVENTORY' ? (
          <InventoryScreen gameState={activeGameState} onToast={showToast} />
        ) : activeTab === 'WAR' ? (
          <ToughWarScreen gameState={activeGameState} onToast={showToast} />
        ) : activeTab === 'PROFILE' ? (
          <ProfileScreen
            gameState={activeGameState}
            telegramUser={activeTelegramUser}
            onOpenAdmin={() => {
              if (!isStreetLifeAdmin) {
                showToast('Admin access is restricted.');
                return;
              }
              closeAllModals();
              setActiveTab('ADMIN');
            }}
            onOpenTransactions={() => setIsTransactionsOpen(true)}
            onToast={showToast}
            onNavigateTab={(tab) => {
              closeAllModals();
              setActiveTab(tab);
            }}
          />
        ) : activeTab === 'ADMIN' && isStreetLifeAdmin ? (
          <AdminPanelScreen
            gameState={activeGameState}
            onToast={showToast}
            onBack={() => {
              closeAllModals();
              setActiveTab('PROFILE');
            }}
          />
        ) : activeTab === 'ADMIN' ? (
          <div className="w-full min-h-[60vh] flex items-center justify-center px-6 text-center">
            <p className="text-sm font-bold text-red-400">Admin access is restricted.</p>
          </div>
        ) : activeTab === 'BANK' ? (
          <BankScreen
            gameState={activeGameState}
            onToast={showToast}
            onBack={() => {
              closeAllModals();
              setActiveTab('HOME');
            }}
          />
        ) : activeTab === 'WATCH' ? (
          <WatchScreen
            gameState={activeGameState}
            onNavigateTab={(tab) => {
              closeAllModals();
              setActiveTab(tab);
            }}
            onToast={showToast}
            onBack={() => {
              closeAllModals();
              setActiveTab('HOME');
            }}
          />
        ) : activeTab === 'TASKS' ? (
          <TasksScreen
            gameState={activeGameState}
            onToast={showToast}
            onNavigateTab={(tab) => {
              closeAllModals();
              setActiveTab(tab);
            }}
            onBack={() => {
              closeAllModals();
              setActiveTab('HOME');
            }}
          />
        ) : (
          <div className="w-full flex-1 min-h-[calc(100dvh-5rem)] pb-40 pt-4 px-4 space-y-4">
            {/* CENTER LOGO */}
            <CenterLogo />

            {/* HOW TO PLAY QUICK GUIDE */}
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setIsHowToPlayOpen(true);
              }}
              className="w-full rounded-2xl border border-[#FFD700]/35 bg-gradient-to-r from-[#FFD700]/15 to-white/[0.03] p-3 flex items-center gap-3 text-left shadow-lg active:scale-[0.99] transition-transform"
            >
              <span className="w-10 h-10 shrink-0 rounded-xl bg-[#FFD700] text-black flex items-center justify-center text-xl font-black">?</span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-black text-[#FFD700]">{t('how_to_play', 'How to Play')}</span>
                <span className="block text-[11px] text-gray-300 mt-0.5">{t('home_guide_desc', 'Learn the controls, multiplayer, Studio and Street Coins')}</span>
              </span>
              <span className="text-[#FFD700] text-lg font-black" aria-hidden="true">›</span>
            </button>

            {/* HERO BALANCE CARD with Transactions History CTA & Street Novel CTA */}
            <HeroBalanceCard
              streetCoin={activeGameState.streetCoin}
              onOpenTransactions={() => setIsTransactionsOpen(true)}
              onOpenNovel={() => setShowNovelModal(true)}
            />

            {/* SYNDICATE QUICK ACCESS DOCK (One-tap shortcuts to all modules) */}
            <div className="rounded-2xl bg-[#121214] border border-white/10 p-3 shadow-xl">
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#FFD700] flex items-center gap-1">
                  <span>⚡ {t('quick_hustle_hub', 'Quick Hustle Hub')}</span>
                </span>
                <span className="text-[9px] font-mono text-gray-400">{t('all_modules_active', 'All Modules Active')}</span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center">
                <button
                  onClick={() => {
                    playClickSound();
                    closeAllModals();
                    setActiveTab('TASKS');
                  }}
                  type="button"
                  className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 hover:border-cyan-400/40 flex flex-col items-center gap-1 active:scale-95 transition-all cursor-pointer group"
                >
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <CheckSquare className="w-4 h-4" />
                  </div>
                  <span className="text-[9.5px] font-black text-white group-hover:text-cyan-400 truncate w-full">
                    {t('hub_tasks', 'Tasks')}
                  </span>
                </button>

                <button
                  onClick={() => {
                    playClickSound();
                    closeAllModals();
                    setActiveTab('BANK');
                  }}
                  type="button"
                  className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 hover:border-[#FFD700]/40 flex flex-col items-center gap-1 active:scale-95 transition-all cursor-pointer group"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#FFD700]/15 border border-[#FFD700]/30 text-[#FFD700] flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <span className="text-[9.5px] font-black text-white group-hover:text-[#FFD700] truncate w-full">
                    {t('hub_bank', 'Bank')}
                  </span>
                </button>

                <button
                  onClick={() => {
                    playClickSound();
                    closeAllModals();
                    setActiveTab('WATCH');
                  }}
                  type="button"
                  className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 hover:border-purple-400/40 flex flex-col items-center gap-1 active:scale-95 transition-all cursor-pointer group"
                >
                  <div className="w-8 h-8 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Tv className="w-4 h-4" />
                  </div>
                  <span className="text-[9.5px] font-black text-white group-hover:text-purple-400 truncate w-full">
                    {t('watch', 'Watch')}
                  </span>
                </button>

                <Link
                  href="/daily-free"
                  onClick={() => playClickSound()}
                  className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 hover:border-emerald-400/40 flex flex-col items-center gap-1 active:scale-95 transition-all cursor-pointer group"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Gift className="w-4 h-4" />
                  </div>
                  <span className="text-[9.5px] font-black text-white group-hover:text-emerald-400 truncate w-full">
                    {t('hub_daily_free', 'Daily Free')}
                  </span>
                </Link>

                <button
                  onClick={() => {
                    playClickSound();
                    closeAllModals();
                    setActiveTab('WAR');
                  }}
                  type="button"
                  className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 hover:border-red-400/40 flex flex-col items-center gap-1 active:scale-95 transition-all cursor-pointer group"
                >
                  <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Swords className="w-4 h-4" />
                  </div>
                  <span className="text-[9.5px] font-black text-white group-hover:text-red-400 truncate w-full">
                    {t('warzone', 'Warzone')}
                  </span>
                </button>

                <button
                  onClick={() => {
                    playClickSound();
                    closeAllModals();
                    setActiveTab('STUDIO');
                  }}
                  type="button"
                  className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 hover:border-amber-400/40 flex flex-col items-center gap-1 active:scale-95 transition-all cursor-pointer group"
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Mic2 className="w-4 h-4" />
                  </div>
                  <span className="text-[9.5px] font-black text-white group-hover:text-amber-400 truncate w-full">
                    {t('studio', 'Studio')}
                  </span>
                </button>

                <button
                  onClick={() => {
                    playClickSound();
                    closeAllModals();
                    setActiveTab('GAMES');
                  }}
                  type="button"
                  className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 hover:border-yellow-400/40 flex flex-col items-center gap-1 active:scale-95 transition-all cursor-pointer group"
                >
                  <div className="w-8 h-8 rounded-lg bg-yellow-500/15 border border-yellow-500/30 text-yellow-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Gamepad2 className="w-4 h-4" />
                  </div>
                  <span className="text-[9.5px] font-black text-white group-hover:text-yellow-400 truncate w-full">
                    {t('games', 'Games')}
                  </span>
                </button>

                {isStreetLifeAdmin && (
                  <button
                    onClick={() => {
                      playClickSound();
                      closeAllModals();
                      setActiveTab('ADMIN');
                    }}
                    type="button"
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 hover:border-amber-400/40 flex flex-col items-center gap-1 active:scale-95 transition-all cursor-pointer group"
                  >
                    <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/20 text-[#FFD700] flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Shield className="w-4 h-4" />
                    </div>
                    <span className="text-[9.5px] font-black text-white group-hover:text-[#FFD700] truncate w-full">
                      {t('admin', 'Admin')}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* DAILY REWARD STRIP */}
            <DailyRewardStrip
              hasPlayedToday={activeGameState.hasPlayedToday}
              dailyStreak={activeGameState.dailyStreak}
              lastClaimDate={activeGameState.lastClaimDate}
              onClaim={handleClaimDailyReward}
              onSimulatePlayGame={handleSimulatePlayGame}
              onResetTestLock={handleResetTestLock}
            />

            {/* SYNDICATE REFERRALS (Kept on HOME tab) */}
            <ReferralCard
              myReferralCode={activeGameState.myReferralCode}
              referralsCount={activeGameState.referralsCount}
              hasClaimedWelcomeBonus={activeGameState.hasClaimedWelcomeBonus}
              appliedReferralCode={activeGameState.appliedReferralCode}
              onApplyInviteCode={handleApplyInvite}
              onSimulateReferral={handleSimulateReferral}
              onToast={showToast}
            />

            {/* LEADERBOARD - controlled by Admin Panel feature visibility */}
            {isLeaderboardVisible && (
              <Leaderboard
                entries={leaderboard}
                userCoins={activeGameState.streetCoin}
                userName={activeTelegramUser?.first_name ? `${activeTelegramUser.first_name}` : 'You'}
                isLoading={isLoading}
              />
            )}

            {/* GAME CARDS (3 working games: Galaxy Shooter, Street Race, Street Rider) */}
            <GameCards
              onPlayShooter={() => setIsShooterModalOpen(true)}
              onPlayRace={() => setIsRaceModalOpen(true)}
              onPlayRider={() => setIsRiderModalOpen(true)}
              onComingSoonGame={handleComingSoonGame}
              isLoading={isLoading}
            />
          </div>
        )}
      </main>

      {/* BOTTOM NAV (Fixed Bottom, 6 Tabs) - Hidden when 3D game is active or player toggles hidden */}
      {!is3DGameActive && (
        <div
          className={`fixed bottom-0 left-0 right-0 z-40 transition-all duration-300 ${
            isChromeHidden
              ? 'translate-y-full opacity-0 pointer-events-none'
              : 'translate-y-0 opacity-100'
          }`}
        >
          <BottomNav
            activeTab={activeTab}
            onTabChange={(tab) => {
              playClickSound();
              closeAllModals();
              setActiveTab(tab);
            }}
          />
        </div>
      )}

      {/* MODALS */}
      <HowToPlayModal isOpen={isHowToPlayOpen} onClose={() => setIsHowToPlayOpen(false)} />

      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        telegramUser={activeTelegramUser}
        myReferralCode={activeGameState.myReferralCode}
        deviceId={activeGameState.deviceId}
        streetCoin={activeGameState.streetCoin}
        dailyStreak={activeGameState.dailyStreak}
        onOpenTransactions={() => setIsTransactionsOpen(true)}
      />

      <TonModal
        isOpen={isTonModalOpen}
        onClose={() => setIsTonModalOpen(false)}
        streetCoin={activeGameState.streetCoin}
        onToast={showToast}
      />

      {/* GAME 1: Street Galaxy Shooter */}
      <StreetGalaxyShooterModal
        isOpen={isShooterModalOpen}
        onClose={() => setIsShooterModalOpen(false)}
        initialLevel={activeGameState.shooterLevel || 1}
        onToast={showToast}
      />

      {/* GAME 2: Street Race (3D Follow Cam, Traffic Avoidance, Coins, Garage) */}
      <StreetRaceModal
        isOpen={isRaceModalOpen}
        onClose={() => setIsRaceModalOpen(false)}
        streetCoin={activeGameState.streetCoin}
        ownedCars={activeGameState.ownedCars || ['basic']}
        selectedCar={activeGameState.selectedCar || 'basic'}
        onToast={showToast}
      />

      {/* GAME 3: Street Rider (2km Delivery, 60s Countdown, Bike Garage, +100 Coins) */}
      <StreetRiderModal
        isOpen={isRiderModalOpen}
        onClose={() => setIsRiderModalOpen(false)}
        streetCoin={activeGameState.streetCoin}
        ownedBikes={activeGameState.ownedBikes || ['scooter']}
        selectedBike={activeGameState.selectedBike || 'scooter'}
        missionNumber={activeGameState.riderMission || 1}
        onToast={showToast}
      />

      {/* Transactions Ledger Modal (Last 10 Coin Earning Events) */}
      <TransactionsModal
        isOpen={isTransactionsOpen}
        onClose={() => setIsTransactionsOpen(false)}
        transactions={activeGameState.transactions || []}
        currentBalance={activeGameState.streetCoin}
      />

      {/* Street Novel Modal (Center popup, coming soon with extensible novelContent div) */}
      {showNovelModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setShowNovelModal(false)}
        >
          <div
            className="relative w-full max-w-sm rounded-2xl bg-[#111] border-2 border-[#FFD700] p-6 shadow-[0_0_35px_rgba(255,215,0,0.35)] text-center animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Title: "📚 STREET NOVEL" in yellow bold */}
            <h3 className="text-lg font-bold text-[#FFD700] uppercase tracking-wider mb-3">
              📚 STREET NOVEL
            </h3>

            {/* Extensible novel content container */}
            <div id="novelContent" className="space-y-2 mb-6">
              <div className="text-2xl font-bold text-white">
                Coming Soon
              </div>
              <p className="text-xs text-gray-400 max-w-xs mx-auto leading-relaxed">
                The streets have stories. Chapters will unlock as your empire grows.
              </p>
            </div>

            {/* Close Button: yellow background, black text */}
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setShowNovelModal(false);
              }}
              className="w-full py-2.5 rounded-xl bg-[#FFD700] hover:bg-[#FFD700]/90 text-black font-bold text-xs uppercase tracking-wider shadow-lg active:scale-95 transition-all cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
