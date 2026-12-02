import type { AdResult, AdType, GamePlatform, GameStorage } from './types'
export type { AdResult, AdType, GameStorage } from './types'

interface AdCallbacks {
  adStarted?: () => void
  adFinished?: () => void
  adError?: (error: unknown, errorData?: { reason?: string; message?: string }) => void
}

interface PortalSettings { muteAudio?: boolean }
interface CrazyGamesSdk {
  init(): Promise<void>
  environment: 'local' | 'crazygames' | 'disabled'
  data: GameStorage
  ad?: {
    requestAd(type: AdType, callbacks?: AdCallbacks): void
    hasAdblock?(): Promise<boolean>
  }
  game: {
    settings: PortalSettings
    addSettingsChangeListener(listener: (settings: PortalSettings) => void): void
    loadingStart(): void
    loadingStop(): void
    gameplayStart(): void
    gameplayStop(): void
    happytime(): void
    reportGameCompletedPercentage?(percentage: number): void
  }
  user?: {
    systemInfo?: { locale?: string }
    addAuthListener?(listener: () => void): void
  }
}

declare global {
  interface Window { CrazyGames?: { SDK: CrazyGamesSdk } }
}

const sdkUrl = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'
const migrationKey = 'echo-hunt-sdk-migration-v1'
const saveKeys = ['echo-hunt-progress', 'echo-hunt-settings']

async function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error(message)), 10000)
    })])
  } finally { clearTimeout(timeout) }
}

export class CrazyGamesPlatform implements GamePlatform {
  readonly id = 'crazygames' as const
  private client?: CrazyGamesSdk
  private initialization?: Promise<void>
  private loading = false
  private playing = false
  private muted = false
  private adMuted = false
  private adInProgress = false
  private storageLocked = false
  private audioListeners = new Set<(muted: boolean) => void>()

  get enabled() { return this.client !== undefined }
  get adsEnabled() { return typeof this.client?.ad?.requestAd === 'function' }
  get adActive() { return this.adInProgress }
  get data() { return this.client?.data }
  get locale() { return this.client?.user?.systemInfo?.locale }

  initialize() {
    return this.initialization ??= this.initializeOnce()
  }

  private async initializeOnce() {
    if (import.meta.env.VITE_GAME_PLATFORM === 'crazygames-basic') return
    // Standalone playtests remain offline. The portal build loads the official SDK.
    if (!window.CrazyGames?.SDK && import.meta.env.VITE_GAME_PLATFORM !== 'crazygames') return
    if (!window.CrazyGames?.SDK) {
      const script = document.createElement('script')
      script.src = sdkUrl
      script.async = true
      try {
        await withTimeout(new Promise<void>((resolve, reject) => {
          script.onload = () => resolve()
          script.onerror = () => reject(new Error('CrazyGames SDK download failed'))
          document.head.append(script)
        }), 'CrazyGames SDK download timed out')
      } catch (error) { script.remove(); throw error }
    }
    const sdk = window.CrazyGames?.SDK
    if (!sdk) throw new Error('CrazyGames SDK is missing after loading')
    await withTimeout(sdk.init(), 'CrazyGames SDK initialization timed out')
    if (sdk.environment === 'disabled') return
    // Read before any game can save. A failed Data module must never become an empty save.
    for (const key of saveKeys) sdk.data.getItem(key)
    if (sdk.data.getItem(migrationKey) !== '1') {
      for (const key of saveKeys) {
        if (sdk.data.getItem(key) !== null) continue
        let legacy: string | null = null
        try { legacy = window.localStorage.getItem(key) } catch { /* Local storage may be blocked. */ }
        if (legacy !== null) sdk.data.setItem(key, legacy)
      }
      sdk.data.setItem(migrationKey, '1')
    }
    this.client = sdk
    // The Data module reloads on sign-in. Do not save the old guest run into the new account on pagehide.
    sdk.user?.addAuthListener?.(() => { this.storageLocked = true })
    const settingsChanged = (settings: PortalSettings) => {
      this.muted = settings.muteAudio === true
      this.notifyAudio()
    }
    settingsChanged(sdk.game.settings)
    sdk.game.addSettingsChangeListener(settingsChanged)
  }

  private notifyAudio() {
    const muted = this.muted || this.adMuted
    for (const listener of this.audioListeners) listener(muted)
  }

  onAudioChanged(listener: (muted: boolean) => void) {
    this.audioListeners.add(listener)
    listener(this.muted || this.adMuted)
    return () => this.audioListeners.delete(listener)
  }

  onPauseChanged(_listener: (paused: boolean) => void) {
    return () => {}
  }

  requestAd(type: AdType): Promise<AdResult> {
    const ad = this.client?.ad
    if (!ad || typeof ad.requestAd !== 'function' || this.adInProgress) return Promise.resolve('unavailable')
    this.adInProgress = true
    this.adMuted = true
    this.notifyAudio()
    this.setGameplay(false)
    return new Promise<AdResult>(resolve => {
      let settled = false
      let timer = setTimeout(() => {
        console.warn(`CrazyGames ${type} ad timed out before starting`)
        finish('error')
      }, 12_000)
      const finish = (result: AdResult) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        this.adInProgress = false
        this.adMuted = false
        this.notifyAudio()
        resolve(result)
      }
      try {
        ad.requestAd(type, {
          adStarted: () => {
            clearTimeout(timer)
            timer = setTimeout(() => {
              console.warn(`CrazyGames ${type} ad timed out while playing`)
              finish('error')
            }, 90_000)
            this.adMuted = true
            this.notifyAudio()
            this.setGameplay(false)
          },
          adFinished: () => finish('completed'),
          adError: (error, errorData) => {
            console.warn(`CrazyGames ${type} ad error`, error, errorData)
            finish('error')
          },
        })
      } catch (error) {
        console.warn(`CrazyGames ${type} ad unavailable`, error)
        finish('error')
      }
    })
  }

  assertWritable() {
    if (this.storageLocked) throw new Error('CrazyGames account is changing; waiting for the SDK reload')
  }

  private call(action: (sdk: CrazyGamesSdk) => void) {
    if (!this.client) return
    try { action(this.client) } catch (error) { console.warn('CrazyGames event unavailable', error) }
  }

  loadingStart() {
    if (this.loading) return
    this.loading = true
    this.call(sdk => sdk.game.loadingStart())
  }

  loadingStop() {
    if (!this.loading) return
    this.loading = false
    this.call(sdk => sdk.game.loadingStop())
  }

  setGameplay(playing: boolean) {
    if (this.playing === playing) return
    this.playing = playing
    this.call(sdk => playing ? sdk.game.gameplayStart() : sdk.game.gameplayStop())
  }

  bossDefeated() { this.call(sdk => sdk.game.happytime()) }

  reportProgress(percentage: number) {
    this.call(sdk => sdk.game.reportGameCompletedPercentage?.(Math.max(0, Math.min(100, percentage))))
  }
}
