import { CrazyGamesPlatform } from './CrazyGames'
import { YandexGamesPlatform } from './YandexGames'
import type { GamePlatform, GameStorage } from './types'

export type { AdResult, AdType, GamePlatform, GameStorage } from './types'

export const platform: GamePlatform = import.meta.env.VITE_GAME_PLATFORM === 'yandex'
  ? new YandexGamesPlatform()
  : new CrazyGamesPlatform()

/** One authoritative provider per session: never fall back from portal data to stale local data. */
export const gameStorage: GameStorage = {
  getItem: key => (platform.data ?? window.localStorage).getItem(key),
  setItem: (key, value) => { platform.assertWritable(); (platform.data ?? window.localStorage).setItem(key, value) },
  removeItem: key => { platform.assertWritable(); (platform.data ?? window.localStorage).removeItem(key) },
}
