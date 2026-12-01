/**
 * Per-game display names are isolated by verified Telegram account on this device.
 * Names are cosmetic only; the room server still validates membership independently.
 */
export function gameNameStorageKey(gameId: string): string {
  if (typeof window === 'undefined') return `streetlife_game_name_${gameId}_guest`;
  const telegramId = window.Telegram?.WebApp?.initDataUnsafe?.user?.id;
  const accountKey = telegramId ? String(telegramId) : 'guest';
  return `streetlife_game_name_${gameId}_${accountKey}`;
}
