'use client';
import React, { useRef, useEffect, useState, useCallback } from 'react';
import { gameNameStorageKey } from '@/lib/gameIdentity';
import { Shield, Zap, Volume2, VolumeX, Heart, Coins, ShoppingBag, X, ArrowLeft, Users } from 'lucide-react';
import { playShootSound, playReloadSound, playPickupSound, playCoinSound, playSuccessSound, playSirenSound, playClickSound } from '@/lib/sound';
import { addGameCoins } from '@/lib/storage';
import { getTelegramInitData } from '@/lib/telegram';
import { showAdsgramRewardedAd } from '@/lib/adsgram';
import { getRandomCityByCountry, CityData, isPointInsideBuilding } from './CityGenerator';
import { getGangStarText, GangStarTextKey } from './language';
import { StreetGangStarIntro } from './Intro';
import { StreetJoystick } from './StreetJoystick';
import { playerHealthAfterHits, tankDamagePerHit, isPlayerDown } from './CombatRules';
export type WeaponType = 'pistol' | 'shotgun_laser' | 'ak_laser' | 'sniper_laser';
export interface WeaponDef { id: WeaponType; nameKey: GangStarTextKey; damage: number; maxAmmo: number; fireRateMs: number; laserColor: string; price: number; bulletSpeed: number; spread: number; }
export const WEAPONS: Record<WeaponType, WeaponDef> = {
  pistol: { id: 'pistol', nameKey: 'weapon_pistol', damage: 30, maxAmmo: 30, fireRateMs: 240, laserColor: '#38BDF8', price: 0, bulletSpeed: 18, spread: 1 },
  shotgun_laser: { id: 'shotgun_laser', nameKey: 'weapon_shotgun', damage: 40, maxAmmo: 10, fireRateMs: 650, laserColor: '#FACC15', price: 50, bulletSpeed: 16, spread: 3 },
  ak_laser: { id: 'ak_laser', nameKey: 'weapon_ak', damage: 35, maxAmmo: 60, fireRateMs: 120, laserColor: '#EC4899', price: 100, bulletSpeed: 20, spread: 1 },
  sniper_laser: { id: 'sniper_laser', nameKey: 'weapon_sniper', damage: 65, maxAmmo: 5, fireRateMs: 900, laserColor: '#22C55E', price: 200, bulletSpeed: 58, spread: 5 },
};
export interface LaserBeam { id: string; x1: number; y1: number; x2: number; y2: number; color: string; life: number; maxLife: number; isPlayer: boolean; damage: number; isPlayerShot?: boolean; shooterId?: string; }
export interface CityCar { id: string; x: number; y: number; vx: number; vy: number; speed: number; direction: 'horizontal' | 'vertical'; width: number; height: number; angle?: number; targetAngle?: number; color: string; isOccupied: boolean; hasDriver: boolean; driverType: 'civilian' | 'player' | 'gangster' | null; health: number; maxHealth: number; lastTurnAt?: number; }
export interface Civilian { id: string; x: number; y: number; vx: number; vy: number; speed: number; facingAngle: number; state: 'walking' | 'scared' | 'saved'; color: string; hitCount?: number; fleeAngle?: number; }
export interface Gangster { id: string; type: 'fighter_motor' | 'fighter_bus'; x: number; y: number; vx: number; vy: number; health: number; maxHealth: number; speed: number; facingAngle: number; gun: WeaponType; lastShootTime: number; vehicleType: 'motorcycle' | 'bus' | 'tank'; isPlayerOwned?: boolean; driverId?: string | null; ownerId?: string; isMissileTank?: boolean; }
export interface SparkParticle { x: number; y: number; vx: number; vy: number; color: string; life: number; }
export interface EjectedDriver { id: string; x: number; y: number; facingAngle: number; state: 'falling' | 'standing'; stateAt: number; lastShootTime: number; hitCount?: number; hasFired?: boolean; escapeAngle?: number; }
interface StreetGangStarProps { onBack: () => void; onToast: (msg: string) => void; language?: string; initialCountry?: string; }
export function StreetGangStar({ onBack, onToast, language = 'en', initialCountry = 'NG' }: StreetGangStarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const t = useCallback((key: GangStarTextKey) => getGangStarText(language, key), [language]);
  const [showIntro, setShowIntro] = useState<boolean>(true);
  const [playerDisplayName] = useState<string>(() => { if (typeof window !== 'undefined') return localStorage.getItem(gameNameStorageKey('gangstar')) || 'Street Player'; return 'Street Player'; });
  const [showAvatarModal, setShowAvatarModal] = useState<boolean>(false);
  const [avatarColor, setAvatarColor] = useState<string>(() => { if (typeof window !== 'undefined') { return localStorage.getItem('gangstar_avatar_color') || '#FFD700'; } return '#FFD700'; });
  const [showShopModal, setShowShopModal] = useState<boolean>(false);
  const [tankPurchaseBusy, setTankPurchaseBusy] = useState(false);
  const tankPurchaseKeyRef = useRef<string | null>(null);
  const weaponPurchaseKeysRef = useRef<Partial<Record<WeaponType, string>>>({});
  const [weaponPurchaseBusy, setWeaponPurchaseBusy] = useState(false);
  const [accountBalance, setAccountBalance] = useState<number | null>(null);
  const [showTeamModal, setShowTeamModal] = useState<boolean>(false);
  const [showPauseMenu, setShowPauseMenu] = useState(false);
  const [playerTeam, setPlayerTeam] = useState<'blue' | 'red'>('blue');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [cityData] = useState<CityData>(() => getRandomCityByCountry(initialCountry, 'single_player_seed'));
  const [hudHealth, setHudHealth] = useState<number>(100);
  const [hudAmmo, setHudAmmo] = useState<number>(30);
  const [hudMaxAmmo, setHudMaxAmmo] = useState<number>(30);
  const [hudCoins, setHudCoins] = useState<number>(0);
  const [hudGun, setHudGun] = useState<WeaponType>('pistol');
  const [hudInCover, setHudInCover] = useState<boolean>(false);
  const [hudInCar, setHudInCar] = useState<boolean>(false);
  const [hudIsNearCar, setHudIsNearCar] = useState<boolean>(false);
  const [civiliansSavedCount, setCiviliansSavedCount] = useState<number>(0);
  const [gangstersKilledCount, setGangstersKilledCount] = useState<number>(0);
  const [showDeathAdPrompt, setShowDeathAdPrompt] = useState(false);
  const [deathAdWatching, setDeathAdWatching] = useState(false);
  const gameStateRef = useRef({
    player: { x: cityData.spawnPoints[0].x, y: cityData.spawnPoints[0].y, vx: 0, vy: 0, speed: 4.5, health: 100, maxHealth: 100, hitCount: 0, ammo: 30, maxAmmo: 30, gun: 'pistol' as WeaponType, coins: 0, facingAngle: 0, isCover: false, inCarId: null as string | null, lastShootTime: 0, isReloading: false, jumpOffset: 0, jumpVy: 0, isJumping: false },
    unlockedGuns: { pistol: true, shotgun_laser: false, ak_laser: false, sniper_laser: false } as Record<WeaponType, boolean>,
    cars: [] as CityCar[], civilians: [] as Civilian[], gangsters: [] as Gangster[], ejectedDrivers: [] as EjectedDriver[], lasers: [] as LaserBeam[], sparks: [] as SparkParticle[],
    keys: { w: false, a: false, s: false, d: false, shift: false, mouseLeft: false },
    joystickMovement: { dx: 0, dy: 0, isMoving: false }, isRunActive: false, isMouseActive: false, mousePos: { x: 0, y: 0 }, screenDim: { w: 800, h: 600 }, lastSpawnTime: Date.now(), isRunning: false,
  });
  const playSfx = useCallback((name: 'shoot' | 'reload' | 'pickup' | 'coin' | 'success' | 'siren' | 'click') => {
    if (!soundEnabled) return;
    if (name === 'shoot') playShootSound(); else if (name === 'reload') playReloadSound(); else if (name === 'pickup') playPickupSound(); else if (name === 'coin') playCoinSound(); else if (name === 'success') playSuccessSound(); else if (name === 'siren') playSirenSound(); else if (name === 'click') playClickSound();
  }, [soundEnabled]);
  const initTrafficAndCivilians = useCallback(() => {
    const s = gameStateRef.current; const cars: CityCar[] = []; const colors = ['#38BDF8', '#F97316', '#A855F7', '#EF4444', '#10B981', '#E2E8F0', '#FACC15'];
    cityData.roads.forEach((road, idx) => { if (idx < 10) { const isHoriz = road.direction === 'horizontal'; const carW = isHoriz ? 54 : 30; const carH = isHoriz ? 30 : 54; const startX = isHoriz ? (idx * 380) % cityData.mapWidth : road.x + 30; const startY = isHoriz ? road.y + 40 : (idx * 380) % cityData.mapHeight; const speed = 2.4 + (idx % 3) * 0.5; cars.push({ id: `car_${idx}`, x: startX, y: startY, vx: isHoriz ? speed : 0, vy: isHoriz ? 0 : speed, speed, direction: road.direction, width: carW, height: carH, color: colors[idx % colors.length], isOccupied: false, hasDriver: true, driverType: 'civilian', health: 10, maxHealth: 10 }); } });
    s.cars = cars; const civs: Civilian[] = []; const civColors = ['#94A3B8', '#CBD5E1', '#E2E8F0', '#F1F5F9', '#64748B'];
    for (let i = 0; i < 15; i++) { civs.push({ id: `civ_${i}`, x: 1200 + ((i * 170) % 1800), y: 1100 + ((i * 190) % 1800), vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 1.5, speed: 1.2, facingAngle: Math.random() * Math.PI * 2, state: 'walking', color: civColors[i % civColors.length] }); } s.civilians = civs;
  }, [cityData]);
  const setupGame = useCallback(() => {
    const s = gameStateRef.current; s.player.x = cityData.spawnPoints[0].x; s.player.y = cityData.spawnPoints[0].y; s.player.health = 100; s.player.hitCount = 0; s.player.ammo = WEAPONS.pistol.maxAmmo; s.player.maxAmmo = WEAPONS.pistol.maxAmmo; s.player.gun = 'pistol'; s.player.isCover = false; s.player.inCarId = null; s.gangsters = []; s.ejectedDrivers = []; s.lasers = []; s.sparks = []; s.lastSpawnTime = Date.now(); s.isRunning = true;
    setHudHealth(100); setHudAmmo(WEAPONS.pistol.maxAmmo); setHudMaxAmmo(WEAPONS.pistol.maxAmmo); setHudGun('pistol'); setHudInCover(false); setHudInCar(false); setAccountBalance(null); initTrafficAndCivilians();
  }, [initTrafficAndCivilians]);
  const handleStartFromIntro = () => { setShowIntro(false); setupGame(); };
  const handleWatchAdRevive = async () => {
    if (deathAdWatching) return;
    setDeathAdWatching(true);
    try {
      await showAdsgramRewardedAd();
      const s = gameStateRef.current;
      s.player.health = 60;
      s.player.hitCount = 0;
      s.player.x = cityData.spawnPoints[0].x;
      s.player.y = cityData.spawnPoints[0].y;
      s.player.inCarId = null;
      s.player.isCover = false;
      s.isRunning = true;
      setHudHealth(60);
      setHudInCar(false);
      setHudInCover(false);
      setShowDeathAdPrompt(false);
      onToast('Revived! You are back in the streets with 60% health.');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Ad not completed. Revive was not granted.');
    } finally {
      setDeathAdWatching(false);
    }
  };

  const handleReload = useCallback(() => { const s = gameStateRef.current; if (s.player.isReloading) return; const wDef = WEAPONS[s.player.gun]; if (s.player.ammo >= wDef.maxAmmo) return; s.player.isReloading = true; playSfx('reload'); onToast(t('reload_alert')); setTimeout(() => { s.player.ammo = wDef.maxAmmo; s.player.isReloading = false; setHudAmmo(wDef.maxAmmo); }, 900); }, [onToast, playSfx, t]);
  const handleToggleCar = useCallback(() => {
    const s = gameStateRef.current; const p = s.player; if (p.inCarId) { const tank = s.gangsters.find((g) => g.id === p.inCarId && g.vehicleType === 'tank'); if (tank) { tank.driverId = null; tank.isPlayerOwned = true; p.x = tank.x + 54; p.y = tank.y + 18; } else { const car = s.cars.find((c) => c.id === p.inCarId); if (car) { car.isOccupied = false; car.hasDriver = false; car.driverType = null; p.x = car.x + 30; p.y = car.y + 30; } } p.inCarId = null; setHudInCar(false); playSfx('click'); onToast(t('car_exit')); return; }
    let nearestTank: Gangster | undefined; let tankDistance = 92; for (const g of s.gangsters) { if (g.vehicleType !== 'tank') continue; const dist = Math.hypot(g.x - p.x, g.y - p.y); if (dist < tankDistance && !g.driverId) { tankDistance = dist; nearestTank = g; } } if (nearestTank) { nearestTank.isPlayerOwned = true; nearestTank.driverId = 'single_player'; p.inCarId = nearestTank.id; p.x = nearestTank.x; p.y = nearestTank.y; setHudInCar(true); playSfx('siren'); onToast('ARMOURED TANK HIJACKED! You are protected while inside.'); return; }
    let nearestCar: CityCar | null = null; let minDist = 70; for (const c of s.cars) { const dist = Math.hypot(c.x - p.x, c.y - p.y); if (dist < minDist) { minDist = dist; nearestCar = c; } }
    if (nearestCar) { if (nearestCar.hasDriver && nearestCar.driverType === 'civilian') { s.ejectedDrivers.push({ id: `ejected_${nearestCar.id}_${Date.now()}`, x: nearestCar.x - 24, y: nearestCar.y + 18, facingAngle: Math.atan2(p.y - nearestCar.y, p.x - nearestCar.x), state: 'falling', stateAt: Date.now(), lastShootTime: 0, hitCount: 0, hasFired: false, escapeAngle: Math.atan2(nearestCar.y - p.y, nearestCar.x - p.x) }); nearestCar.hasDriver = false; nearestCar.driverType = 'player'; nearestCar.isOccupied = true; p.inCarId = nearestCar.id; setHudInCar(true); playSfx('siren'); onToast(t('car_hijacked')); } else if (!nearestCar.isOccupied) { nearestCar.isOccupied = true; nearestCar.hasDriver = true; nearestCar.driverType = 'player'; p.inCarId = nearestCar.id; setHudInCar(true); playSfx('click'); onToast(t('car_enter')); } }
  }, [onToast, playSfx, t]);
  const handleToggleCover = useCallback(() => {
    const s = gameStateRef.current; const p = s.player; p.isCover = !p.isCover; setHudInCover(p.isCover); playSfx('click'); onToast(p.isCover ? 'SHIELD ON 🛡️ - Bullet Protection!' : 'Shield OFF');
  }, [onToast, playSfx]);
  const handleJump = useCallback(() => { const s = gameStateRef.current; const p = s.player; if (p.isJumping || p.inCarId) return; p.isJumping = true; p.jumpVy = 8.5; playPickupSound(); onToast('LEAP JUMP! 🚀'); }, [onToast]);
  const shootPlayerLaser = useCallback(() => {
    const s = gameStateRef.current; const p = s.player; if (p.isReloading) return; if (p.ammo <= 0) { handleReload(); return; } const wDef = WEAPONS[s.player.gun]; const now = Date.now(); if (now - p.lastShootTime < wDef.fireRateMs) return; p.lastShootTime = now; p.ammo -= 1; setHudAmmo(p.ammo); playSfx('shoot');
    const startX = p.inCarId ? (s.cars.find((c) => c.id === p.inCarId)?.x || p.x) : p.x + Math.cos(p.facingAngle) * 22; const startY = p.inCarId ? (s.cars.find((c) => c.id === p.inCarId)?.y || p.y) : p.y + Math.sin(p.facingAngle) * 22; const baseAngle = p.facingAngle; const spreadAngles = wDef.spread === 3 ? [baseAngle - 0.14, baseAngle, baseAngle + 0.14] : [baseAngle];
    spreadAngles.forEach((ang) => { const beamLength = 450; const endX = startX + Math.cos(ang) * beamLength; const endY = startY + Math.sin(ang) * beamLength; s.lasers.push({ id: `laser_${Date.now()}_${Math.random()}`, x1: startX, y1: startY, x2: endX, y2: endY, color: wDef.laserColor, life: 7, maxLife: 7, isPlayer: true, damage: wDef.damage }); });
  }, [handleReload, playSfx]);
  const handleBuyWeapon = async (wKey: WeaponType) => {
    if (weaponPurchaseBusy) return;
    const s = gameStateRef.current;
    const wDef = WEAPONS[wKey];
    if (s.unlockedGuns[wKey]) {
      s.player.gun = wKey; s.player.ammo = wDef.maxAmmo; s.player.maxAmmo = wDef.maxAmmo;
      setHudGun(wKey); setHudAmmo(wDef.maxAmmo); setHudMaxAmmo(wDef.maxAmmo); setShowShopModal(false);
      return;
    }
    if (wDef.price <= 0) return;
    const initData = getTelegramInitData();
    if (!initData) { onToast('Open Street Life inside Telegram to buy weapons with your real SC balance.'); return; }
    const purchaseKey = weaponPurchaseKeysRef.current[wKey] || `weapon_${wKey}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    weaponPurchaseKeysRef.current[wKey] = purchaseKey;
    setWeaponPurchaseBusy(true);
    const purchaseController = new AbortController();
    const purchaseTimeout = window.setTimeout(() => purchaseController.abort(), 20000);
    try {
      const response = await fetch('/api/streetgangstar/rooms', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'purchase_weapon', initData, purchaseKey, weaponKey: wKey }),
        signal: purchaseController.signal,
      });
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.error || 'Weapon purchase failed.');
      weaponPurchaseKeysRef.current[wKey] = undefined;
      s.unlockedGuns[wKey] = true; s.player.gun = wKey; s.player.ammo = wDef.maxAmmo; s.player.maxAmmo = wDef.maxAmmo;
      setHudGun(wKey); setHudAmmo(wDef.maxAmmo); setHudMaxAmmo(wDef.maxAmmo);
      setAccountBalance(Number(result.balance_after));
      playSfx('success'); onToast(`${t('purchased')} ${t(wDef.nameKey)} — ${Number(result.cost || wDef.price).toLocaleString()} SC deducted.`);
      setShowShopModal(false);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        onToast('Purchase timed out before confirmation. Check your SC balance before trying again; duplicate charging is protected.');
      } else {
        onToast(error instanceof Error ? error.message : 'Could not buy this weapon.');
      }
    } finally {
      window.clearTimeout(purchaseTimeout);
      setWeaponPurchaseBusy(false);
    }
  };

  const handleBuyTank = async () => {
    if (tankPurchaseBusy) return;
    const s = gameStateRef.current;
    if (s.gangsters.some((g) => g.vehicleType === 'tank' && g.isPlayerOwned && g.health > 0)) { onToast('You already have an active tank.'); return; }
    const initData = getTelegramInitData();
    if (!initData) { onToast('Open Street Life inside Telegram to securely purchase a tank with SC. Browser preview supports gameplay testing, but cannot charge your account.'); return; }
    setTankPurchaseBusy(true);
    const tankKey = tankPurchaseKeyRef.current || `single_tank_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    tankPurchaseKeyRef.current = tankKey;
    try {
      const response = await fetch('/api/streetgangstar/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'purchase_singleplayer_tank', initData, tankKey }),
      });
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.error || 'Tank purchase failed.');
      const p = s.player;
      tankPurchaseKeyRef.current = null;
      const tank: Gangster = {
        id: tankKey, type: 'fighter_motor', x: Math.min(cityData.mapWidth - 100, p.x + 100), y: p.y + 24,
        vx: 0, vy: 0, health: 20, maxHealth: 20, speed: 1.5, facingAngle: p.facingAngle,
        gun: 'ak_laser', lastShootTime: Date.now(), vehicleType: 'tank', isPlayerOwned: true, driverId: 'single_player',
      };
      s.gangsters.push(tank);
      p.inCarId = tankKey;
      p.x = tank.x;
      p.y = tank.y;
      setHudInCar(true);
      setAccountBalance(Number(result.balance_after));
      playSfx('success');
      setShowShopModal(false);
      onToast('ARMOURED TANK PURCHASED! 450 SC deducted from your Street Life balance. You are protected while driving.');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Could not buy the armoured tank.');
    } finally {
      setTankPurchaseBusy(false);
    }
  };

  useEffect(() => {
    if (!showShopModal) return;
    let cancelled = false;
    fetch('/api/streetgangstar/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get_balance', initData: getTelegramInitData() }),
    }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.error || 'Balance unavailable.');
      if (!cancelled) setAccountBalance(Number(result.balance) || 0);
    }).catch(() => {
      if (!cancelled) setAccountBalance(null);
    });
    return () => { cancelled = true; };
  }, [showShopModal]);

  useEffect(() => {
    const initData = getTelegramInitData();
    if (!initData) return;
    let cancelled = false;
    fetch('/api/streetgangstar/rooms', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get_inventory', initData }),
    }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.error || 'Inventory unavailable.');
      if (cancelled) return;
      const s = gameStateRef.current;
      for (const weaponKey of result.ownedWeapons || []) {
        if (weaponKey in s.unlockedGuns) s.unlockedGuns[weaponKey as WeaponType] = true;
      }
      if (result.ownsArmouredTank && !s.gangsters.some((g) => g.id === 'owned_armoured_tank')) {
        const p = s.player;
        const tank: Gangster = {
          id: 'owned_armoured_tank', type: 'fighter_motor',
          x: Math.min(cityData.mapWidth - 100, p.x + 100), y: p.y + 24,
          vx: 0, vy: 0, health: 20, maxHealth: 20, speed: 1.5,
          facingAngle: p.facingAngle, gun: 'ak_laser', lastShootTime: Date.now(),
          vehicleType: 'tank', isPlayerOwned: true, driverId: 'single_player',
        };
        s.gangsters.push(tank);
        p.inCarId = tank.id; p.x = tank.x; p.y = tank.y;
        setHudInCar(true);
      }
    }).catch(() => {
      // Keep the game playable if inventory lookup is temporarily unavailable.
    });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (showIntro) return; const onKeyDown = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); const s = gameStateRef.current; if (k === 'w' || e.key === 'ArrowUp') s.keys.w = true; if (k === 'a' || e.key === 'ArrowLeft') s.keys.a = true; if (k === 's' || e.key === 'ArrowDown') s.keys.s = true; if (k === 'd' || e.key === 'ArrowRight') s.keys.d = true; if (e.key === 'Shift') s.keys.shift = true; if (e.code === 'Space') handleJump(); if (k === 'r') handleReload(); if (k === 'e') handleToggleCar(); if (k === 'q') handleToggleCover(); if (k === 'b') { setShowShopModal((prev) => !prev); playSfx('click'); } if (k === 't') { setShowTeamModal((prev) => !prev); playSfx('click'); } };
    const onKeyUp = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); const s = gameStateRef.current; if (k === 'w' || e.key === 'ArrowUp') s.keys.w = false; if (k === 'a' || e.key === 'ArrowLeft') s.keys.a = false; if (k === 's' || e.key === 'ArrowDown') s.keys.s = false; if (k === 'd' || e.key === 'ArrowRight') s.keys.d = false; if (e.key === 'Shift') s.keys.shift = false; };
    window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); };
  }, [showIntro, handleReload, handleToggleCar, handleToggleCover, handleJump, playSfx]);
  useEffect(() => {
    if (showIntro || showPauseMenu) return; const canvas = canvasRef.current; if (!canvas) return; const ctx = canvas.getContext('2d'); if (!ctx) return; let animId: number;
    const handleResize = () => { if (!canvas) return; canvas.width = window.innerWidth; canvas.height = window.innerHeight; gameStateRef.current.screenDim = { w: canvas.width, h: canvas.height }; }; handleResize(); window.addEventListener('resize', handleResize);
    const onMouseMove = (e: MouseEvent) => { const rect = canvas.getBoundingClientRect(); gameStateRef.current.mousePos = { x: e.clientX - rect.left, y: e.clientY - rect.top }; gameStateRef.current.isMouseActive = true; };
    const onMouseDown = (e: MouseEvent) => { if (e.button === 0) { gameStateRef.current.keys.mouseLeft = true; shootPlayerLaser(); } };
    const onMouseUp = (e: MouseEvent) => { if (e.button === 0) { gameStateRef.current.keys.mouseLeft = false; } };
    canvas.addEventListener('mousemove', onMouseMove); canvas.addEventListener('mousedown', onMouseDown); window.addEventListener('mouseup', onMouseUp);
    const loop = () => {
      const s = gameStateRef.current; const p = s.player; const now = Date.now();
      if (!s.isRunning) { animId = requestAnimationFrame(loop); return; }
      if (s.keys.mouseLeft) { shootPlayerLaser(); }
      if (now - s.lastSpawnTime >= 5000) {
        s.lastSpawnTime = now; const edge = cityData.gangsterSpawnEdges[Math.floor(Math.random() * cityData.gangsterSpawnEdges.length)]; const roll = Math.random(); const isBus = roll > 0.72; const isTank = roll > 0.42 && !isBus;
        s.gangsters.push({ id: `gangster_${Date.now()}_${Math.random()}`, type: isBus ? 'fighter_bus' : 'fighter_motor', x: edge.x, y: edge.y, vx: 0, vy: 0, health: isTank ? 20 : 6, maxHealth: isTank ? 20 : 6, speed: isTank ? 1.5 : isBus ? 1.8 : 3.2, facingAngle: 0, gun: isBus ? 'shotgun_laser' : 'ak_laser', lastShootTime: now, vehicleType: isTank ? 'tank' : isBus ? 'bus' : 'motorcycle' });
      }
      if (p.isJumping) { p.jumpOffset += p.jumpVy; p.jumpVy -= 0.65; if (p.jumpOffset <= 0) { p.jumpOffset = 0; p.jumpVy = 0; p.isJumping = false; } }
      let nearCarFound = false; for (const car of s.cars) { if (Math.hypot(car.x - p.x, car.y - p.y) < 75) { nearCarFound = true; break; } } if (!nearCarFound) { for (const vehicle of s.gangsters) { if (vehicle.vehicleType === 'tank' && vehicle.health > 0 && Math.hypot(vehicle.x - p.x, vehicle.y - p.y) < 105) { nearCarFound = true; break; } } } setHudIsNearCar((prev) => (prev !== nearCarFound ? nearCarFound : prev));
      const isSprinting = s.keys.shift || s.isRunActive;
      if (p.inCarId) {
        const tank = s.gangsters.find((g) => g.id === p.inCarId && g.vehicleType === 'tank'); const car = s.cars.find((c) => c.id === p.inCarId); const vehicle: any = tank || car; if (vehicle) { const driveSpeed = tank ? (isSprinting ? 6.2 : 4.2) : (isSprinting ? 7.5 : 5.0); let driveX = 0; let driveY = 0; if (s.joystickMovement.isMoving) { driveX = s.joystickMovement.dx; driveY = s.joystickMovement.dy; } else { if (s.keys.w) driveY -= 1; if (s.keys.s) driveY += 1; if (s.keys.a) driveX -= 1; if (s.keys.d) driveX += 1; } const magnitude = Math.hypot(driveX, driveY); if (magnitude > 0.08) { driveX /= Math.max(1, magnitude); driveY /= Math.max(1, magnitude); const targetAngle = Math.atan2(driveY, driveX); if (tank) tank.facingAngle = targetAngle; else if (car) { car.targetAngle = targetAngle; let turnDelta = ((car.targetAngle - (car.angle || 0) + Math.PI * 3) % (Math.PI * 2)) - Math.PI; car.angle = (car.angle || 0) + turnDelta * 0.22; } p.facingAngle = targetAngle; vehicle.x += driveX * driveSpeed; vehicle.y += driveY * driveSpeed; } vehicle.x = Math.max(80, Math.min(cityData.mapWidth - 80, vehicle.x)); vehicle.y = Math.max(80, Math.min(cityData.mapHeight - 80, vehicle.y)); p.x = vehicle.x; p.y = vehicle.y; }
      } else {
        const moveSpeed = isSprinting ? p.speed * 1.65 : p.speed; let dx = 0; let dy = 0; if (s.joystickMovement.isMoving) { dx = s.joystickMovement.dx; dy = s.joystickMovement.dy; if (!s.isMouseActive) { p.facingAngle = Math.atan2(dy, dx); } } else { if (s.keys.w) dy -= 1; if (s.keys.s) dy += 1; if (s.keys.a) dx -= 1; if (s.keys.d) dx += 1; if (dx !== 0 && dy !== 0) { dx *= 0.7071; dy *= 0.7071; } }
        const nextX = p.x + dx * moveSpeed; const nextY = p.y + dy * moveSpeed; const hit = isPointInsideBuilding(nextX, nextY, cityData.buildings, 12); if (!hit.inside || hit.nearDoor || p.jumpOffset > 15) { p.x = Math.max(40, Math.min(cityData.mapWidth - 40, nextX)); p.y = Math.max(40, Math.min(cityData.mapHeight - 40, nextY)); }
      }
      const cameraX = Math.max(0, Math.min(cityData.mapWidth - s.screenDim.w, p.x - s.screenDim.w / 2)); const cameraY = Math.max(0, Math.min(cityData.mapHeight - s.screenDim.h, p.y - s.screenDim.h / 2));
      if (s.isMouseActive) { const playerScreenX = p.x - cameraX; const playerScreenY = p.y - cameraY; p.facingAngle = Math.atan2(s.mousePos.y - playerScreenY, s.mousePos.x - playerScreenX); }
      s.cars.forEach((car) => {
        if (car.isOccupied) return;
        if (car.direction === 'horizontal') {
          car.x += car.vx;
          if (car.x > cityData.mapWidth + 80) car.x = -80;
          if (car.x < -80) car.x = cityData.mapWidth + 80;
          const junction = cityData.roads.some((road) => road.direction === 'vertical' && Math.abs(car.x - (road.x + road.width / 2)) < 3 && cityData.roads.some((cross) => cross.direction === 'horizontal' && Math.abs(car.y - (cross.y + cross.height / 2)) < cross.height / 2));
          if (junction && Date.now() - (car.lastTurnAt || 0) > 1200 && Math.random() < 0.35) {
            const turnSpeed = car.speed * (Math.random() < 0.5 ? -1 : 1);
            car.direction = 'vertical'; car.vx = 0; car.vy = turnSpeed;
            [car.width, car.height] = [car.height, car.width]; car.lastTurnAt = Date.now();
          }
        } else {
          car.y += car.vy;
          if (car.y > cityData.mapHeight + 80) car.y = -80;
          if (car.y < -80) car.y = cityData.mapHeight + 80;
          const junction = cityData.roads.some((road) => road.direction === 'horizontal' && Math.abs(car.y - (road.y + road.height / 2)) < 3 && cityData.roads.some((cross) => cross.direction === 'vertical' && Math.abs(car.x - (cross.x + cross.width / 2)) < cross.width / 2));
          if (junction && Date.now() - (car.lastTurnAt || 0) > 1200 && Math.random() < 0.35) {
            const turnSpeed = car.speed * (Math.random() < 0.5 ? -1 : 1);
            car.direction = 'horizontal'; car.vy = 0; car.vx = turnSpeed;
            [car.width, car.height] = [car.height, car.width]; car.lastTurnAt = Date.now();
          }
        }
      });
      s.civilians.forEach((civ) => {
        if ((civ.hitCount || 0) > 0) {
          const fleeAngle = civ.fleeAngle ?? civ.facingAngle;
          const fleeSpeed = (civ.hitCount || 0) >= 2 ? 5.8 : 3.4;
          civ.x += Math.cos(fleeAngle) * fleeSpeed; civ.y += Math.sin(fleeAngle) * fleeSpeed; civ.facingAngle = fleeAngle;
        } else {
          let threatNear = false; let threatX = 0; let threatY = 0; for (const g of s.gangsters) { const d = Math.hypot(g.x - civ.x, g.y - civ.y); if (d < 110) { threatNear = true; threatX = g.x; threatY = g.y; break; } }
          if (threatNear) { civ.state = 'scared'; const awayAngle = Math.atan2(civ.y - threatY, civ.x - threatX); civ.x += Math.cos(awayAngle) * 2.8; civ.y += Math.sin(awayAngle) * 2.8; civ.facingAngle = awayAngle; } else { if (civ.state === 'scared') { civ.state = 'saved'; setCiviliansSavedCount((c) => c + 1); p.coins += 2; setHudCoins(p.coins); } civ.x += Math.cos(civ.facingAngle) * civ.speed; civ.y += Math.sin(civ.facingAngle) * civ.speed; if (Math.random() < 0.02) { civ.facingAngle += (Math.random() - 0.5) * 1.5; } }
        }
        civ.x = Math.max(80, Math.min(cityData.mapWidth - 80, civ.x)); civ.y = Math.max(80, Math.min(cityData.mapHeight - 80, civ.y));
      });
      for (let gIdx = s.gangsters.length - 1; gIdx >= 0; gIdx--) {
        const g = s.gangsters[gIdx]; if (g.isPlayerOwned || g.driverId) continue; let targetX = p.x; let targetY = p.y; let targetDist = Math.hypot(p.x - g.x, p.y - g.y); for (const c of s.civilians) { const cDist = Math.hypot(c.x - g.x, c.y - g.y); if (cDist < targetDist) { targetDist = cDist; targetX = c.x; targetY = c.y; } }
        const aimAngle = Math.atan2(targetY - g.y, targetX - g.x); g.facingAngle = aimAngle; g.x += Math.cos(aimAngle) * g.speed; g.y += Math.sin(aimAngle) * g.speed;
        if (targetDist < 260 && now - g.lastShootTime >= 650) { g.lastShootTime = now; const beamLen = 320; const laserEndX = g.x + Math.cos(aimAngle) * beamLen; const laserEndY = g.y + Math.sin(aimAngle) * beamLen; s.lasers.push({ id: `laser_g_${now}_${Math.random()}`, x1: g.x + Math.cos(aimAngle) * 16, y1: g.y + Math.sin(aimAngle) * 16, x2: laserEndX, y2: laserEndY, color: '#EF4444', life: 6, maxLife: 6, isPlayer: false, damage: 100 / 15 }); if (targetDist < 350) { playSfx('shoot'); } }
      }

      // Hijacked-car drivers fire once, then retreat; they can still be killed with three shots.
      function driverShotDistance(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
        const dx = x2 - x1, dy = y2 - y1, lengthSq = dx * dx + dy * dy;
        if (!lengthSq) return Math.hypot(px - x1, py - y1);
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSq));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      }
      for (let driverIdx = s.ejectedDrivers.length - 1; driverIdx >= 0; driverIdx--) {
        const driver = s.ejectedDrivers[driverIdx];
        if (driver.state === 'falling' && now - driver.stateAt >= 520) { driver.state = 'standing'; driver.stateAt = now; }
        if (driver.state !== 'standing') continue;
        if (!driver.hasFired) {
          const distance = Math.hypot(p.x - driver.x, p.y - driver.y);
          const aim = Math.atan2(p.y - driver.y, p.x - driver.x); driver.facingAngle = aim;
          if (distance >= 520) { driver.hasFired = true; driver.escapeAngle = Math.atan2(driver.y - p.y, driver.x - p.x); continue; }
          if (distance < 520) {
            driver.x += Math.cos(aim) * 1.25; driver.y += Math.sin(aim) * 1.25;
            if (now - driver.lastShootTime >= 900) {
              driver.lastShootTime = now; driver.hasFired = true; driver.escapeAngle = aim + Math.PI;
              const sx = driver.x + Math.cos(aim) * 18, sy = driver.y + Math.sin(aim) * 18;
              s.lasers.push({ id: `driver_laser_${driver.id}_${now}`, x1: sx, y1: sy, x2: sx + Math.cos(aim) * 330, y2: sy + Math.sin(aim) * 330, color: '#FB923C', life: 6, maxLife: 6, isPlayer: false, damage: 100 / 15 });
            }
          }
        } else {
          const escape = driver.escapeAngle ?? (driver.facingAngle + Math.PI);
          driver.facingAngle = escape; driver.x += Math.cos(escape) * 3.6; driver.y += Math.sin(escape) * 3.6;
          if (driver.x < -40 || driver.y < -40 || driver.x > cityData.mapWidth + 40 || driver.y > cityData.mapHeight + 40) s.ejectedDrivers.splice(driverIdx, 1);
        }
      }
      // ===== FIXED HIT LOGIC START =====
      function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
        const l2 = (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
        if (l2 === 0) return Math.hypot(px - x1, py - y1);
        let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
      }
      for (let lIdx = s.lasers.length - 1; lIdx >= 0; lIdx--) {
        const l = s.lasers[lIdx]; l.life -= 1;
        if (l.isPlayer) {
          let hit = false;
          for (let gIdx = s.gangsters.length - 1; gIdx >= 0; gIdx--) {
            const g = s.gangsters[gIdx];
            if (g.id === p.inCarId) continue;
            if (distToSegment(g.x, g.y, l.x1, l.y1, l.x2, l.y2) < 38) {
              const playerIsDrivingTank = s.gangsters.some((vehicle) => vehicle.id === p.inCarId && vehicle.vehicleType === 'tank');
              g.health -= tankDamagePerHit(playerIsDrivingTank, g.vehicleType === 'tank'); // 10 tank hits vs 20 ordinary hits
              for (let sp = 0; sp < 6; sp++) { s.sparks.push({ x: g.x, y: g.y, vx: (Math.random() - 0.5) * 7, vy: (Math.random() - 0.5) * 7, color: l.color, life: 16 }); }
              s.lasers.splice(lIdx, 1); hit = true;
              if (g.health <= 0) {
                for (let sp = 0; sp < 16; sp++) { s.sparks.push({ x: g.x, y: g.y, vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10, color: sp % 2 ? '#ff0000' : '#ffaa00', life: 22 }); }
                s.gangsters.splice(gIdx, 1); p.coins += 5; setHudCoins(p.coins); setGangstersKilledCount(k => k + 1); addGameCoins(5, '+5 SC', 'task_reward'); playSfx('coin');
              }
              break;
            }
          }
          if (hit) continue;
          for (let driverIdx = s.ejectedDrivers.length - 1; driverIdx >= 0; driverIdx--) {
            const driver = s.ejectedDrivers[driverIdx];
            if (driverShotDistance(driver.x, driver.y, l.x1, l.y1, l.x2, l.y2) < 27) {
              driver.hitCount = (driver.hitCount || 0) + 1; s.lasers.splice(lIdx, 1); hit = true;
              for (let sp = 0; sp < 7; sp++) s.sparks.push({ x: driver.x, y: driver.y, vx: (Math.random() - 0.5) * 7, vy: (Math.random() - 0.5) * 7, color: l.color, life: 18 });
              if (driver.hitCount >= 3) {
                for (let sp = 0; sp < 16; sp++) s.sparks.push({ x: driver.x, y: driver.y, vx: (Math.random() - 0.5) * 9, vy: (Math.random() - 0.5) * 9, color: sp % 2 ? '#991B1B' : '#DC2626', life: 24 });
                s.ejectedDrivers.splice(driverIdx, 1);
              }
              break;
            }
          }
          if (hit) continue;
          for (let civIdx = s.civilians.length - 1; civIdx >= 0; civIdx--) {
            const civ = s.civilians[civIdx];
            if (distToSegment(civ.x, civ.y, l.x1, l.y1, l.x2, l.y2) < 30) {
              civ.hitCount = (civ.hitCount || 0) + 1; civ.state = 'scared'; civ.fleeAngle = Math.atan2(civ.y - p.y, civ.x - p.x); s.lasers.splice(lIdx, 1); hit = true;
              for (let sp = 0; sp < 7; sp++) s.sparks.push({ x: civ.x, y: civ.y, vx: (Math.random() - 0.5) * 7, vy: (Math.random() - 0.5) * 7, color: l.color, life: 18 });
              if (civ.hitCount >= 3) { for (let sp = 0; sp < 14; sp++) s.sparks.push({ x: civ.x, y: civ.y, vx: (Math.random() - 0.5) * 9, vy: (Math.random() - 0.5) * 9, color: sp % 2 ? '#991B1B' : '#DC2626', life: 24 }); s.civilians.splice(civIdx, 1); }
              break;
            }
          }
          if (hit) continue;
          for (let cIdx = s.cars.length - 1; cIdx >= 0; cIdx--) {
            const car = s.cars[cIdx];
            if (distToSegment(car.x, car.y, l.x1, l.y1, l.x2, l.y2) < 48) {
              car.health -= 1; // 10 shots explode
              s.lasers.splice(lIdx, 1); hit = true;
              for (let sp = 0; sp < 3; sp++) { s.sparks.push({ x: car.x, y: car.y, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.5) * 5, color: '#f97316', life: 10 }); }
              if (car.health <= 0) {
                for (let sp = 0; sp < 20; sp++) { s.sparks.push({ x: car.x, y: car.y, vx: (Math.random() - 0.5) * 12, vy: (Math.random() - 0.5) * 12, color: sp % 2 ? '#ff0000' : '#ffaa00', life: 26 }); }
                s.cars.splice(cIdx, 1);
              }
              break;
            }
          }
          if (hit) continue;
        } else {
          // Hostile gangster lasers can hit civilians too; three confirmed hits remove a civilian.
          let civilianHit = false;
          for (let civIdx = s.civilians.length - 1; civIdx >= 0; civIdx--) {
            const civ = s.civilians[civIdx];
            if (distToSegment(civ.x, civ.y, l.x1, l.y1, l.x2, l.y2) < 30) {
              civ.hitCount = (civ.hitCount || 0) + 1;
              s.lasers.splice(lIdx, 1);
              civilianHit = true;
              for (let sp = 0; sp < 7; sp++) s.sparks.push({ x: civ.x, y: civ.y, vx: (Math.random() - 0.5) * 7, vy: (Math.random() - 0.5) * 7, color: l.color, life: 18 });
              if (civ.hitCount >= 3) {
                for (let sp = 0; sp < 14; sp++) s.sparks.push({ x: civ.x, y: civ.y, vx: (Math.random() - 0.5) * 9, vy: (Math.random() - 0.5) * 9, color: sp % 2 ? '#991B1B' : '#DC2626', life: 24 });
                s.civilians.splice(civIdx, 1);
              }
              break;
            }
          }
          if (civilianHit) continue;
          if (p.inCarId) { const occupiedCar = s.cars.find((car) => car.id === p.inCarId); if (occupiedCar && (distToSegment(occupiedCar.x, occupiedCar.y, l.x1, l.y1, l.x2, l.y2) < 52 || Math.hypot(occupiedCar.x - l.x2, occupiedCar.y - l.y2) < 58)) { occupiedCar.health -= 1; s.lasers.splice(lIdx, 1); for (let sp = 0; sp < 6; sp++) s.sparks.push({ x: occupiedCar.x, y: occupiedCar.y, vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8, color: '#F97316', life: 18 }); if (occupiedCar.health <= 0) { for (let sp = 0; sp < 28; sp++) s.sparks.push({ x: occupiedCar.x, y: occupiedCar.y, vx: (Math.random() - 0.5) * 15, vy: (Math.random() - 0.5) * 15, color: sp % 2 ? '#EF4444' : '#FACC15', life: 30 }); s.cars = s.cars.filter((car) => car.id !== occupiedCar.id); p.inCarId = null; setHudInCar(false); p.health = 0; setHudHealth(0); s.isRunning = false; playSfx('siren'); onToast(t('player_down')); setShowDeathAdPrompt(true); } continue; } }
          const occupiedTank = p.inCarId ? s.gangsters.find((g) => g.id === p.inCarId && g.vehicleType === 'tank') : undefined;
          if (occupiedTank && distToSegment(occupiedTank.x, occupiedTank.y, l.x1, l.y1, l.x2, l.y2) < 54) { occupiedTank.health -= 1; s.lasers.splice(lIdx, 1); for (let sp = 0; sp < 8; sp++) s.sparks.push({ x: occupiedTank.x, y: occupiedTank.y, vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8, color: '#FACC15', life: 18 }); if (occupiedTank.health <= 0) { const tx = occupiedTank.x, ty = occupiedTank.y; for (let sp = 0; sp < 22; sp++) s.sparks.push({ x: tx, y: ty, vx: (Math.random() - 0.5) * 13, vy: (Math.random() - 0.5) * 13, color: sp % 2 ? '#F97316' : '#FACC15', life: 28 }); s.gangsters = s.gangsters.filter((g) => g.id !== occupiedTank.id); p.inCarId = null; p.x = tx + 58; p.y = ty + 20; setHudInCar(false); onToast('YOUR TANK WAS DESTROYED! You are exposed again.'); } continue; }
          if (!occupiedTank && (Math.hypot(p.x - l.x2, p.y - l.y2) < 42 || distToSegment(p.x, p.y, l.x1, l.y1, l.x2, l.y2) < 30)) {
            const dmg = l.damage;
            p.hitCount += 1;
            p.health = playerHealthAfterHits(p.hitCount); setHudHealth(p.health); s.lasers.splice(lIdx, 1);
            for (let sp = 0; sp < 4; sp++) { s.sparks.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.5) * 5, color: '#38BDF8', life: 12 }); }
            if (isPlayerDown(p.hitCount) || p.health <= 0) { p.hitCount = 15; playSfx('siren'); onToast(t('player_down')); s.isRunning = false; setHudHealth(0); setShowDeathAdPrompt(true); }
          }
        }
        if (l.life <= 0 && s.lasers[lIdx]) { s.lasers.splice(lIdx, 1); }
      }
      // ===== FIXED HIT LOGIC END =====

      for (let spIdx = s.sparks.length - 1; spIdx >= 0; spIdx--) { const sp = s.sparks[spIdx]; sp.x += sp.vx; sp.y += sp.vy; sp.life -= 1; if (sp.life <= 0) s.sparks.splice(spIdx, 1); }
      ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.save(); ctx.translate(-cameraX, -cameraY);
      ctx.fillStyle = cityData.theme.groundGrassColor; ctx.fillRect(0, 0, cityData.mapWidth, cityData.mapHeight);
      cityData.roads.forEach((road) => { ctx.fillStyle = cityData.theme.asphaltColor; ctx.fillRect(road.x, road.y, road.width, road.height); ctx.strokeStyle = cityData.theme.curbColor; ctx.lineWidth = 4; ctx.strokeRect(road.x, road.y, road.width, road.height); ctx.strokeStyle = cityData.theme.roadMarkingColor; ctx.lineWidth = 2.5; ctx.setLineDash([25, 25]); if (road.direction === 'horizontal') { const midY = road.y + road.height / 2; ctx.beginPath(); ctx.moveTo(road.x, midY); ctx.lineTo(road.x + road.width, midY); ctx.stroke(); } else { const midX = road.x + road.width / 2; ctx.beginPath(); ctx.moveTo(midX, road.y); ctx.lineTo(midX, road.y + road.height); ctx.stroke(); } ctx.setLineDash([]); });
      cityData.compounds.forEach((comp) => { ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'; ctx.fillRect(comp.x, comp.y, comp.width, comp.height); ctx.strokeStyle = comp.fenceColor; ctx.lineWidth = 6; ctx.strokeRect(comp.x, comp.y, comp.width, comp.height); comp.gates.forEach((gate) => { ctx.clearRect(gate.x, gate.y, gate.width, gate.height); ctx.strokeStyle = '#FACC15'; ctx.lineWidth = 2; ctx.strokeRect(gate.x, gate.y, gate.width, gate.height); }); });
      cityData.buildings.forEach((bld) => { ctx.fillStyle = 'rgba(0, 0, 0, 0.4)'; ctx.fillRect(bld.x + 8, bld.y + 12, bld.width, bld.height); ctx.fillStyle = bld.wallColor; ctx.fillRect(bld.x, bld.y, bld.width, bld.height); ctx.strokeStyle = bld.roofColor; ctx.lineWidth = 5; ctx.strokeRect(bld.x + 6, bld.y + 6, bld.width - 12, bld.height - 12); ctx.fillStyle = '#FFD700'; ctx.fillRect(bld.door.x, bld.door.y, bld.door.width, bld.door.height); ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 11px sans-serif'; ctx.fillText(bld.name, bld.x + 14, bld.y + 24); });
      s.cars.forEach((car) => { ctx.save(); ctx.translate(car.x, car.y); if (car.isOccupied) ctx.rotate(car.angle || 0); ctx.fillStyle = car.color; ctx.beginPath(); ctx.roundRect(-car.width / 2, -car.height / 2, car.width, car.height, 6); ctx.fill(); ctx.fillStyle = '#0F172A'; ctx.fillRect(-car.width / 4, -car.height / 4, car.width / 2, car.height / 2); ctx.fillStyle = '#FEF08A'; if (car.direction === 'horizontal') { ctx.fillRect(car.width / 2 - 3, -car.height / 2 + 2, 4, 4); ctx.fillRect(car.width / 2 - 3, car.height / 2 - 6, 4, 4); } else { ctx.fillRect(-car.width / 2 + 2, car.height / 2 - 3, 4, 4); ctx.fillRect(car.width / 2 - 6, car.height / 2 - 3, 4, 4); } ctx.restore(); });
      function drawHuman(ctx: any, x: number, y: number, angle: number, shirtColor: string, type: string, hasGun: boolean, isShield: boolean) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
        ctx.fillStyle = type === 'gangster' ? '#111827' : '#1E293B'; ctx.fillRect(-4, 7, 3.5, 11); ctx.fillRect(1.5, 7, 3.5, 11);
        ctx.fillStyle = '#000'; ctx.fillRect(-4.5, 17, 5, 2.5); ctx.fillRect(1, 17, 5, 2.5);
        ctx.fillStyle = shirtColor; ctx.beginPath(); ctx.roundRect(-8, -7, 16, 16, 3); ctx.fill();
        ctx.fillStyle = '#FDBA74'; ctx.fillRect(-9, -4, 3, 10);
        ctx.save(); ctx.translate(6, -1); ctx.rotate(0.15); ctx.fillStyle = '#FDBA74'; ctx.fillRect(0, -2, 8, 3); if (hasGun) { ctx.fillStyle = '#1F2937'; ctx.fillRect(7, -2, 18, 3); } ctx.restore();
        ctx.fillStyle = '#FDBA74'; ctx.beginPath(); ctx.arc(0, -12, 7, 0, Math.PI * 2); ctx.fill();
        if (type === 'gangster') { ctx.fillStyle = '#000'; ctx.fillRect(-7, -14, 14, 4); ctx.fillStyle = '#DC2626'; ctx.fillRect(-7, -12, 14, 2); } else { ctx.fillStyle = '#FFD700'; ctx.beginPath(); ctx.arc(0, -17, 5, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
        if (isShield) { ctx.save(); ctx.translate(x, y); ctx.strokeStyle = '#38BDF8'; ctx.lineWidth = 3; ctx.shadowColor = '#38BDF8'; ctx.shadowBlur = 15; ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.stroke(); ctx.strokeStyle = 'rgba(56,189,248,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.stroke(); ctx.shadowBlur = 0; ctx.restore(); }
      }
      s.civilians.forEach((civ) => {
        const isScared = civ.state === 'scared'; drawHuman(ctx, civ.x, civ.y, civ.facingAngle, isScared ? '#F87171' : civ.color, 'civilian', false, false);
        if (isScared) { ctx.fillStyle = '#EF4444'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('!', civ.x - 4, civ.y - 26); }
      });
      s.gangsters.forEach((g) => {
        if (g.vehicleType === 'bus' || g.vehicleType === 'tank') {
          ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.facingAngle);
          if (g.vehicleType === 'tank') { ctx.fillStyle = g.isPlayerOwned ? '#166534' : '#475569'; ctx.beginPath(); ctx.roundRect(-38, -23, 76, 46, 9); ctx.fill(); ctx.strokeStyle = '#CBD5E1'; ctx.lineWidth = 3; ctx.strokeRect(-32, -18, 64, 36); ctx.fillStyle = '#1E293B'; for (let wheel = -27; wheel <= 27; wheel += 18) { ctx.beginPath(); ctx.arc(wheel, -21, 6, 0, Math.PI * 2); ctx.arc(wheel, 21, 6, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = '#64748B'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#94A3B8'; ctx.fillRect(5, -4, 37, 8); ctx.fillStyle = '#FACC15'; ctx.fillRect(34, -7, 5, 3); }
          else { ctx.fillStyle = '#7F1D1D'; ctx.beginPath(); ctx.roundRect(-34, -20, 68, 40, 8); ctx.fill(); ctx.fillStyle = '#1F2937'; ctx.fillRect(-26, -14, 12, 8); ctx.fillRect(-8, -14, 12, 8); ctx.fillRect(10, -14, 12, 8); ctx.fillStyle = '#FEF08A'; ctx.fillRect(32, -8, 4, 4); ctx.fillRect(32, 6, 4, 4); }
          ctx.restore();
          if (g.vehicleType === 'bus') { drawHuman(ctx, g.x - 10, g.y, g.facingAngle, '#991B1B', 'gangster', true, false); drawHuman(ctx, g.x + 14, g.y, g.facingAngle, '#DC2626', 'gangster', true, false); }
        } else {
          ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.facingAngle); ctx.fillStyle = '#18181B'; ctx.beginPath(); ctx.roundRect(-16, -5, 32, 10, 4); ctx.fill(); ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.arc(-10, 0, 5, 0, Math.PI*2); ctx.arc(10, 0, 5, 0, Math.PI*2); ctx.fill(); ctx.restore();
          drawHuman(ctx, g.x, g.y - 4, g.facingAngle, '#DC2626', 'gangster', true, false);
        }
        ctx.fillStyle = '#000'; ctx.fillRect(g.x - 16, g.y - 34, 32, 5); ctx.fillStyle = g.vehicleType === 'bus' ? '#FACC15' : '#EF4444'; ctx.fillRect(g.x - 16, g.y - 34, 32 * (g.health / g.maxHealth), 5);
      });

      s.ejectedDrivers.forEach((driver) => { const fallProgress = driver.state === 'falling' ? Math.min(1, (now - driver.stateAt) / 520) : 1; ctx.save(); ctx.globalAlpha = driver.state === 'falling' ? 1 - fallProgress * 0.15 : 1; drawHuman(ctx, driver.x, driver.y + (driver.state === 'falling' ? 10 * (1 - fallProgress) : 0), driver.facingAngle + (driver.state === 'falling' ? (1 - fallProgress) * Math.PI / 2 : 0), '#A3A3A3', 'gangster', true, false); ctx.restore(); });
      s.sparks.forEach((sp) => { ctx.fillStyle = sp.color; ctx.beginPath(); ctx.arc(sp.x, sp.y, 2.8, 0, Math.PI * 2); ctx.fill(); });
      s.lasers.forEach((l) => { ctx.save(); ctx.strokeStyle = l.color; ctx.shadowColor = l.color; ctx.shadowBlur = 14; ctx.lineWidth = l.isPlayer ? 3.8 : 2.8; ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke(); ctx.restore(); });
      if (!p.inCarId) {
        ctx.save(); ctx.translate(p.x, p.y - (p.jumpOffset || 0)); ctx.fillStyle = 'rgba(0,0,0,0.4)'; const shadowScale = Math.max(0.4, 1 - (p.jumpOffset || 0) / 45); ctx.beginPath(); ctx.ellipse(0, 12, 14 * shadowScale, 7 * shadowScale, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        drawHuman(ctx, p.x, p.y - (p.jumpOffset || 0), p.facingAngle, avatarColor, 'player', true, p.isCover);
      }
      ctx.save(); ctx.translate(p.x, p.y - (p.jumpOffset || 0)); ctx.fillStyle = '#FFD700'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(playerDisplayName, 0, -24); ctx.restore();
      ctx.restore();
      const mmSize = 62; const mmX = s.screenDim.w - mmSize - 12; const mmY = s.screenDim.h - mmSize - 190;
      ctx.save(); ctx.fillStyle = 'rgba(8,10,18,0.9)'; ctx.beginPath(); ctx.roundRect(mmX, mmY, mmSize, mmSize, 10); ctx.fill(); ctx.strokeStyle = 'rgba(255,215,0,0.6)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = 'rgba(148,163,184,0.6)'; s.civilians.forEach((c) => { const cx = mmX + (c.x / cityData.mapWidth) * mmSize; const cy = mmY + (c.y / cityData.mapHeight) * mmSize; ctx.fillRect(cx - 1, cy - 1, 1.5, 1.5); });
      ctx.fillStyle = '#EF4444'; s.gangsters.forEach((g) => { const gx = mmX + (g.x / cityData.mapWidth) * mmSize; const gy = mmY + (g.y / cityData.mapHeight) * mmSize; ctx.beginPath(); ctx.arc(gx, gy, 1.8, 0, Math.PI * 2); ctx.fill(); });
      const px = mmX + (p.x / cityData.mapWidth) * mmSize; const py = mmY + (p.y / cityData.mapHeight) * mmSize; ctx.fillStyle = '#38BDF8'; ctx.beginPath(); ctx.arc(px, py, 2.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFD700'; ctx.font = 'bold 6px monospace'; ctx.textAlign = 'right'; ctx.fillText('RADAR', mmX + mmSize - 4, mmY + mmSize - 4); ctx.restore();
      animId = requestAnimationFrame(loop);
    };
    animId = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(animId); window.removeEventListener('resize', handleResize); canvas.removeEventListener('mousemove', onMouseMove); canvas.removeEventListener('mousedown', onMouseDown); window.removeEventListener('mouseup', onMouseUp); };
  }, [showIntro, showPauseMenu, cityData, avatarColor, playerTeam, shootPlayerLaser, playSfx, onToast, t]);
  if (showIntro) { return (<StreetGangStarIntro language={language} cityName={cityData.cityName} streetName={cityData.streetName} onStartGame={handleStartFromIntro} onBack={onBack} />); }
  return (
    <div className="fixed inset-0 z-50 bg-black text-white select-none overflow-hidden font-sans">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full cursor-crosshair" />
      <div className="absolute top-3 left-3 z-30 flex flex-col gap-1 max-w-[185px] scale-[0.75] origin-top-left pointer-events-none">
        <div className="p-2.5 rounded-2xl bg-black/80 border border-white/15 backdrop-blur-md shadow-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => { playSfx('click'); setShowPauseMenu(true); }} type="button" className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 pointer-events-auto text-white active:scale-95 transition-all"><ArrowLeft className="w-4 h-4 text-[#FFD700]" /></button>
            <div><div className="flex items-center gap-1.5"><span className="text-xs font-black uppercase text-white tracking-wider">{cityData.streetName}</span><span className={`text-[9px] font-black px-1.5 py-0.2 rounded-full uppercase ${playerTeam === 'blue' ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40' : 'bg-red-500/20 text-red-400 border border-red-500/40'}`}>{playerTeam === 'blue' ? 'BLUE' : 'RED'}</span></div><p className="text-[10px] text-gray-400">{cityData.cityName}</p></div>
          </div><button onClick={() => setSoundEnabled((prev) => !prev)} type="button" className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 pointer-events-auto text-gray-300">{soundEnabled ? <Volume2 className="w-4 h-4 text-[#FFD700]" /> : <VolumeX className="w-4 h-4 text-red-400" />}</button>
        </div>
        <div className="p-2.5 rounded-2xl bg-black/85 border border-[#FFD700]/30 backdrop-blur-md shadow-xl space-y-2">
          <div><div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider mb-1"><span className="flex items-center gap-1 text-red-400"><Heart className="w-3.5 h-3.5 fill-red-500 text-red-500" /><span>{t('health')}</span></span><span className="font-mono text-white">{hudHealth}%</span></div><div className="w-full h-2.5 bg-black rounded-full overflow-hidden border border-white/10"><div className="h-full bg-gradient-to-r from-red-600 via-rose-500 to-amber-500 transition-all duration-200" style={{ width: `${Math.max(0, Math.min(100, hudHealth))}%` }} /></div></div>
          <div><div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider mb-1"><span className="flex items-center gap-1 text-[#FFD700]"><Zap className="w-3.5 h-3.5 fill-[#FFD700] text-[#FFD700]" /><span>{t('ammo')}</span></span><span className="font-mono text-white">{hudAmmo} / {hudMaxAmmo}</span></div><div className="w-full h-2 bg-black rounded-full overflow-hidden border border-white/10"><div className="h-full bg-gradient-to-r from-amber-500 to-[#FFD700] transition-all duration-200" style={{ width: `${Math.max(0, Math.min(100, (hudAmmo / hudMaxAmmo) * 100))}%` }} /></div></div>
          <div className="flex items-center justify-between pt-1 border-t border-white/10 text-[11px] font-mono"><div className="flex items-center gap-1 text-[#FFD700] font-black"><Coins className="w-3.5 h-3.5" /><span>{hudCoins} SC</span></div><span className="text-[10px] text-gray-400 font-bold">K:{gangstersKilledCount} S:{civiliansSavedCount}</span></div>
          <div className="flex items-center gap-1.5 pt-1">{hudInCover && (<span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-sky-500/30 text-sky-300 border border-sky-400 animate-pulse">🛡️ SHIELD ACTIVE</span>)}{hudInCar && (<span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">DRIVING [E]</span>)}</div>
        </div>
      </div>
      <div className="absolute top-3 right-24 z-30 flex items-center gap-2 pointer-events-auto">
        <button onClick={() => { playSfx('click'); setShowShopModal(true); }} type="button" className="px-3 py-2 rounded-2xl bg-black/85 border border-[#FFD700]/70 text-[#FFD700] font-black text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-[0_0_15px_rgba(255,215,0,0.25)] active:scale-95 transition-all cursor-pointer backdrop-blur-md"><ShoppingBag className="w-4 h-4" /><span className="hidden sm:inline">SHOP [B]</span></button>
        <button onClick={() => { playSfx('click'); setShowAvatarModal(true); }} type="button" className="p-2 rounded-2xl bg-black/85 border border-white/20 text-white font-black text-xs uppercase active:scale-95 transition-all cursor-pointer hover:border-[#FFD700] backdrop-blur-md"><Users className="w-4 h-4" /></button>
      </div>
      <StreetJoystick onMove={(movement) => { gameStateRef.current.joystickMovement = movement; if (movement.isMoving) { gameStateRef.current.isMouseActive = false; } }} onJump={handleJump} onShoot={shootPlayerLaser} onRunToggle={(running) => { gameStateRef.current.isRunActive = running; }} onHijackOrEnterCar={handleToggleCar} isNearCar={hudIsNearCar} isInCar={hudInCar} isCover={hudInCover} onCoverToggle={handleToggleCover} onReload={handleReload} ammo={hudAmmo} maxAmmo={hudMaxAmmo} />
      {showShopModal && (<div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"><div className="w-full max-w-sm max-h-[88vh] overflow-y-auto rounded-3xl bg-[#12131C] border-2 border-[#FFD700] p-5 shadow-[0_0_35px_rgba(255,215,0,0.3)] text-left relative animate-in zoom-in-95"><div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4"><div className="flex items-center gap-2 text-[#FFD700]"><ShoppingBag className="w-5 h-5" /><h3 className="text-base font-black uppercase tracking-wider">{t('gun_shop')}</h3></div><button onClick={() => setShowShopModal(false)} type="button" className="p-1 rounded-xl bg-white/10 hover:bg-white/20 text-white"><X className="w-5 h-5" /></button></div><div className="mb-3 rounded-xl border border-emerald-400/30 bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-200">Street Life main balance: <b>{accountBalance === null ? (getTelegramInitData() ? 'Loading balance…' : 'Unavailable in browser preview — open in Telegram') : `${accountBalance.toLocaleString()} SC`}</b></div><div className="space-y-2.5">{(Object.keys(WEAPONS) as WeaponType[]).map((wKey) => { const w = WEAPONS[wKey]; const isOwned = gameStateRef.current.unlockedGuns[wKey]; const isEquipped = hudGun === wKey; return (<div key={wKey} className={`p-3 rounded-2xl border flex items-center justify-between transition-all ${isEquipped ? 'bg-[#FFD700]/15 border-[#FFD700]' : 'bg-black/60 border-white/10'}`}><div><h4 className="text-xs font-black text-white">{t(w.nameKey)}</h4><p className="text-[10px] text-gray-400">DMG: {w.damage} | Ammo: {w.maxAmmo}</p></div>{isEquipped ? (<span className="text-[10px] font-mono text-[#FFD700] font-black uppercase">EQUIPPED</span>) : isOwned ? (<button onClick={() => { gameStateRef.current.player.gun = wKey; gameStateRef.current.player.ammo = w.maxAmmo; gameStateRef.current.player.maxAmmo = w.maxAmmo; setHudGun(wKey); setHudAmmo(w.maxAmmo); setHudMaxAmmo(w.maxAmmo); playSfx('click'); setShowShopModal(false); }} type="button" className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs uppercase active:scale-95">EQUIP</button>) : (<button onClick={() => handleBuyWeapon(wKey)} disabled={weaponPurchaseBusy} type="button" className="px-3 py-1.5 rounded-xl bg-[#FFD700] text-black font-black text-xs uppercase active:scale-95 hover:brightness-110 shadow-md disabled:opacity-50">{weaponPurchaseBusy ? 'PROCESSING…' : `${w.price} SC`}</button>)}</div>); })}</div><div className="mt-4 rounded-2xl border border-amber-300/40 bg-amber-950/25 p-3"><div className="flex items-center justify-between gap-3"><div><h4 className="text-xs font-black uppercase text-amber-200">Armoured Tank</h4><p className="mt-1 text-[10px] text-gray-300">Heavy armour · 20 HP · protects the driver · replacement costs 450 SC if destroyed</p></div><span className="text-xs font-black text-amber-300">450 SC</span></div><button type="button" disabled={tankPurchaseBusy || !getTelegramInitData() || gameStateRef.current.gangsters.some((g) => g.vehicleType === 'tank' && g.isPlayerOwned && g.health > 0)} onClick={handleBuyTank} className="mt-3 w-full rounded-xl bg-amber-400 px-3 py-2.5 text-xs font-black uppercase text-black disabled:opacity-50">{tankPurchaseBusy ? 'PURCHASING…' : !getTelegramInitData() ? 'OPEN IN TELEGRAM TO BUY' : gameStateRef.current.gangsters.some((g) => g.vehicleType === 'tank' && g.isPlayerOwned && g.health > 0) ? 'YOU ALREADY HAVE A TANK' : 'BUY ARMOURED TANK · 450 SC'}</button><p className="mt-2 text-[9px] text-gray-400">{getTelegramInitData() ? '450 SC will be deducted from your main Street Life balance only after server confirmation.' : 'Purchases are disabled in browser preview. Open Street Life inside Telegram to use your real SC balance.'}</p></div></div></div>)}
      {showAvatarModal && (<div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"><div className="w-full max-w-sm rounded-3xl bg-[#12131C] border-2 border-white/20 p-5 shadow-2xl text-left relative animate-in zoom-in-95"><div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4"><h3 className="text-sm font-black uppercase tracking-wider text-white">{t('customize_avatar')}</h3><button onClick={() => setShowAvatarModal(false)} type="button" className="p-1 rounded-xl bg-white/10 hover:bg-white/20 text-white"><X className="w-5 h-5" /></button></div><div className="mb-4"><span className="text-xs font-bold text-gray-300 block mb-2">{t('choose_color')}</span><div className="flex items-center gap-2">{['#FFD700', '#22C55E', '#3B82F6', '#EF4444', '#A855F7', '#E2E8F0'].map((col) => (<button key={col} onClick={() => { setAvatarColor(col); if (typeof window !== 'undefined') { localStorage.setItem('gangstar_avatar_color', col); } playSfx('click'); }} type="button" className={`w-9 h-9 rounded-2xl border-2 transition-all cursor-pointer ${avatarColor === col ? 'scale-110 border-white shadow-lg' : 'border-transparent'}`} style={{ backgroundColor: col }} />))}</div></div><button onClick={() => setShowAvatarModal(false)} type="button" className="w-full py-3 rounded-2xl bg-[#FFD700] text-black font-black text-xs uppercase active:scale-95 cursor-pointer shadow-lg shadow-[#FFD700]/30">{t('close')}</button></div></div>)}
      {showDeathAdPrompt && (
        <div className="absolute inset-0 z-[90] bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#14151C] border-2 border-red-500/60 p-6 text-center shadow-[0_0_35px_rgba(239,68,68,0.3)]">
            <div className="text-4xl mb-3">💀</div>
            <h3 className="text-xl font-black text-white uppercase">YOU ARE DOWN</h3>
            <p className="text-xs text-gray-300 mt-2">Watch a rewarded ad to revive and continue your Street Gang Star mission.</p>
            <button onClick={handleWatchAdRevive} disabled={deathAdWatching} type="button" className="w-full mt-5 py-3 rounded-xl bg-gradient-to-r from-yellow-400 to-amber-500 text-black font-black text-xs uppercase flex items-center justify-center gap-2 disabled:opacity-60">
              <span>📺</span>{deathAdWatching ? 'Loading Ad...' : 'Watch Ad to Revive (60% Health)'}
            </button>
            <button onClick={() => { setShowDeathAdPrompt(false); onBack(); }} type="button" className="w-full mt-2 py-2.5 rounded-xl bg-white/10 text-white font-bold text-xs uppercase">Exit to Games</button>
          </div>
        </div>
      )}
      {showTeamModal && (<div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"><div className="w-full max-w-sm rounded-3xl bg-[#12131C] border-2 border-white/20 p-5 shadow-2xl text-left relative animate-in zoom-in-95"><div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4"><h3 className="text-sm font-black uppercase tracking-wider text-white">{t('team_join')}</h3><button onClick={() => setShowTeamModal(false)} type="button" className="p-1 rounded-xl bg-white/10 hover:bg-white/20 text-white"><X className="w-5 h-5" /></button></div><div className="space-y-3"><button onClick={() => { setPlayerTeam('blue'); setShowTeamModal(false); playSfx('click'); onToast('Joined Blue Syndicate Defend Team!'); }} type="button" className={`w-full p-4 rounded-2xl border text-left transition-all ${playerTeam === 'blue' ? 'bg-sky-950/60 border-sky-400 shadow-[0_0_15px_rgba(56,189,248,0.3)]' : 'bg-black/50 border-white/10'}`}><h4 className="text-xs font-black uppercase text-sky-400">{t('team_blue')}</h4><p className="text-[11px] text-gray-300 mt-1">{t('team_blue_desc')}</p></button><button onClick={() => { setPlayerTeam('red'); setShowTeamModal(false); playSfx('click'); onToast('Joined Red Corsairs Free-For-All!'); }} type="button" className={`w-full p-4 rounded-2xl border text-left transition-all ${playerTeam === 'red' ? 'bg-red-950/60 border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.3)]' : 'bg-black/50 border-white/10'}`}><h4 className="text-xs font-black uppercase text-red-400">{t('team_red')}</h4><p className="text-[11px] text-gray-300 mt-1">{t('team_red_desc')}</p></button></div></div></div>)}
      {showPauseMenu && (<div className="absolute inset-0 z-[120] flex items-center justify-center bg-black/85 p-5 backdrop-blur-md"><div className="w-full max-w-xs rounded-3xl border border-amber-300/60 bg-[#12131C] p-5 text-center shadow-2xl"><h2 className="text-lg font-black uppercase text-white">Game Paused</h2><p className="mt-2 text-xs text-gray-300">Your progress in this session will stop while paused.</p><button type="button" onClick={() => setShowPauseMenu(false)} className="mt-5 w-full rounded-xl bg-amber-400 px-4 py-3 text-xs font-black uppercase text-black">Resume Game</button><button type="button" onClick={() => { setShowPauseMenu(false); onBack(); }} className="mt-2 w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-xs font-black uppercase text-white">Exit to Games</button></div></div>)}
    </div>
  );
}
