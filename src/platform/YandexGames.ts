import type { AdResult, AdType, GamePlatform, GameStorage } from './types'

interface YandexFullscreenCallbacks {
  onOpen?: () => void
  onClose?: (wasShown: boolean) => void
  onError?: (error: unknown) => void
  onOffline?: () => void
}

interface YandexRewardedCallbacks {
  onOpen?: () => void
  onRewarded?: () => void
  onClose?: () => void
  onError?: (error: unknown) => void
}

interface YandexPlayer {
  getData(keys?: string[]): Promise<Record<string, unknown>>
  setData(data: Record<string, unknown>, flush?: boolean): Promise<void>
  getMode?(): string
}

interface YandexSdk {
  environment?: {
    i18n?: { lang?: string; tld?: string }
  }
  adv?: {
    showFullscreenAdv?(options?: { callbacks?: YandexFullscreenCallbacks }): void
    showRewardedVideo?(options?: { callbacks?: YandexRewardedCallbacks }): void
  }
  features?: {
    LoadingAPI?: { ready?(): void }
    GameplayAPI?: { start?(): void; stop?(): void }
  }
  getPlayer?(options?: { scopes?: boolean }): Promise<YandexPlayer>
  getStorage?(): Promise<GameStorage>
  on?(event: 'game_api_pause' | 'game_api_resume', listener: () => void): void
  off?(event: 'game_api_pause' | 'game_api_resume', listener: () => void): void
}

declare global {
  interface Window {
    YaGames?: {
      init(): Promise<YandexSdk>
    }
  }
}

const sdkUrl = '/sdk.js'
const saveKeys = ['echo-hunt-progress', 'echo-hunt-settings']
const cloudDebounceMs = 800

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error(message)), ms)
    })])
  } finally { clearTimeout(timeout) }
}

function safeLocalStorage(): GameStorage | undefined {
  try {
    window.localStorage.getItem('__eh_probe')
    return window.localStorage
  } catch {
    return undefined
  }
}

export class YandexGamesPlatform implements GamePlatform {
  readonly id = 'yandex' as const
  private ysdk?: YandexSdk
  private player?: YandexPlayer
  private safeStorage?: GameStorage
  private cache = new Map<string, string>()
  private storageAdapter?: GameStorage
  private initialization?: Promise<void>
  private readyReported = false
  private playing = false
  private adMuted = false
  private adInProgress = false
  private platformPaused = false
  private flushTimer?: ReturnType<typeof setTimeout>
  private dirty = false
  private audioListeners = new Set<(muted: boolean) => void>()
  private pauseListeners = new Set<(paused: boolean) => void>()

  get enabled() { return this.ysdk !== undefined }
  get adsEnabled() {
    const adv = this.ysdk?.adv
    return typeof adv?.showRewardedVideo === 'function' || typeof adv?.showFullscreenAdv === 'function'
  }
  get adActive() { return this.adInProgress }
  get data() { return this.storageAdapter }
  get locale() { return this.ysdk?.environment?.i18n?.lang }

  initialize() {
    return this.initialization ??= this.initializeOnce()
  }

  private async initializeOnce() {
    if (!window.YaGames && import.meta.env.VITE_GAME_PLATFORM === 'yandex') {
      try {
        await this.loadScript()
      } catch (error) {
        // Local previews without the Yandex host do not serve /sdk.js; allow offline local play.
        console.warn('Yandex Games SDK script unavailable; continuing in local mode', error)
        return
      }
    }
    if (!window.YaGames) return

    let sdk: YandexSdk
    try {
      sdk = await withTimeout(window.YaGames.init(), 10000, 'Yandex Games SDK initialization timed out')
    } catch (error) {
      console.warn('Yandex Games SDK init failed; continuing in local mode', error)
      return
    }

    this.ysdk = sdk

    if (typeof sdk.getStorage === 'function') {
      try {
        this.safeStorage = await withTimeout(sdk.getStorage(), 4000, 'Yandex safeStorage timed out')
      } catch (error) {
        console.warn('Yandex safeStorage unavailable', error)
      }
    }

    if (typeof sdk.getPlayer === 'function') {
      try {
        // scopes: false never triggers an authorization popup during startup.
        this.player = await withTimeout(sdk.getPlayer({ scopes: false }), 5000, 'Yandex getPlayer timed out')
      } catch (error) {
        console.warn('Yandex player unavailable', error)
      }
    }

    await this.hydrateStorage()

    sdk.on?.('game_api_pause', () => {
      if (this.platformPaused) return
      this.platformPaused = true
      this.notifyAudio()
      this.setGameplay(false)
      for (const listener of this.pauseListeners) listener(true)
    })
    sdk.on?.('game_api_resume', () => {
      if (!this.platformPaused) return
      this.platformPaused = false
      this.notifyAudio()
      for (const listener of this.pauseListeners) listener(false)
    })

    window.addEventListener('pagehide', () => this.flush())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.flush()
    })
  }

  private loadScript(): Promise<void> {
    if (document.querySelector(`script[src="${sdkUrl}"]`)) {
      return window.YaGames ? Promise.resolve() : Promise.reject(new Error('Yandex SDK script loaded without YaGames'))
    }
    const script = document.createElement('script')
    script.src = sdkUrl
    script.async = true
    return withTimeout(new Promise<void>((resolve, reject) => {
      script.onload = () => resolve()
      script.onerror = () => reject(new Error('Yandex Games SDK download failed'))
      document.head.append(script)
    }), 5000, 'Yandex Games SDK download timed out').catch(error => {
      script.remove()
      throw error
    })
  }

  private async hydrateStorage() {
    const fallback = this.safeStorage ?? safeLocalStorage()
    let cloudData: Record<string, unknown> | undefined
    let cloudReadSucceeded = false
    if (this.player) {
      try {
        cloudData = await withTimeout(this.player.getData(saveKeys), 5000, 'Yandex getData timed out')
        cloudReadSucceeded = true
      } catch (error) {
        console.warn('Yandex cloud data read failed', error)
      }
    }
    let migrated = false
    for (const key of saveKeys) {
      const cloudValue = cloudData?.[key]
      if (typeof cloudValue === 'string') {
        this.cache.set(key, cloudValue)
        try { fallback?.setItem(key, cloudValue) } catch { /* ignore fallback errors */ }
        continue
      }
      let localValue: string | null = null
      try { localValue = fallback?.getItem(key) ?? null } catch { /* ignore */ }
      if (localValue !== null) {
        this.cache.set(key, localValue)
        migrated = true
      }
    }

    this.storageAdapter = {
      getItem: key => {
        if (this.cache.has(key)) return this.cache.get(key)!
        try {
          const value = fallback?.getItem(key) ?? null
          if (value !== null) this.cache.set(key, value)
          return value
        } catch {
          return null
        }
      },
      setItem: (key, value) => {
        this.cache.set(key, value)
        try { fallback?.setItem(key, value) } catch { /* ignore */ }
        this.scheduleCloudSync()
      },
      removeItem: key => {
        this.cache.delete(key)
        try { fallback?.removeItem(key) } catch { /* ignore */ }
        this.dirty = true
        void this.flush()
      },
    }

    if (migrated && this.player && cloudReadSucceeded) {
      this.dirty = true
      void this.flush()
    }
  }

  private scheduleCloudSync() {
    if (!this.player) return
    this.dirty = true
    if (this.flushTimer !== undefined) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined
      void this.flush()
    }, cloudDebounceMs)
  }

  flush(): Promise<void> {
    if (this.flushTimer !== undefined) {
      clearTimeout(this.flushTimer)
      this.flushTimer = undefined
    }
    if (!this.dirty || !this.player) return Promise.resolve()
    this.dirty = false
    const payload: Record<string, string> = {}
    for (const key of saveKeys) {
      const value = this.cache.get(key)
      if (value !== undefined) payload[key] = value
    }
    return this.player.setData(payload, true).catch(error => {
      this.dirty = true
      console.warn('Yandex cloud save failed', error)
    })
  }

  private notifyAudio() {
    const muted = this.adMuted || this.platformPaused
    for (const listener of this.audioListeners) listener(muted)
  }

  onAudioChanged(listener: (muted: boolean) => void) {
    this.audioListeners.add(listener)
    listener(this.adMuted || this.platformPaused)
    return () => this.audioListeners.delete(listener)
  }

  onPauseChanged(listener: (paused: boolean) => void) {
    this.pauseListeners.add(listener)
    if (this.platformPaused) listener(true)
    return () => this.pauseListeners.delete(listener)
  }

  assertWritable() {
    // Yandex Games saves are always writable through the in-memory + safeStorage + cloud cache.
  }

  loadingStart() {
    // Yandex Games tracks loading automatically until LoadingAPI.ready() is called.
  }

  loadingStop() {
    if (this.readyReported) return
    this.readyReported = true
    try { this.ysdk?.features?.LoadingAPI?.ready?.() } catch (error) { console.warn('Yandex LoadingAPI unavailable', error) }
  }

  setGameplay(playing: boolean) {
    const effective = playing && !this.platformPaused && !this.adInProgress
    if (this.playing === effective) return
    this.playing = effective
    try {
      const api = this.ysdk?.features?.GameplayAPI
      if (effective) api?.start?.()
      else api?.stop?.()
    } catch (error) {
      console.warn('Yandex GameplayAPI unavailable', error)
    }
  }

  bossDefeated() {
    // No Yandex equivalent to happytime.
  }

  reportProgress(_percentage: number) {
    // No Yandex equivalent to reportGameCompletedPercentage.
  }

  requestAd(type: AdType): Promise<AdResult> {
    const adv = this.ysdk?.adv
    if (!adv || this.adInProgress) return Promise.resolve('unavailable')
    if (type === 'midgame' && typeof adv.showFullscreenAdv !== 'function') return Promise.resolve('unavailable')
    if (type === 'rewarded' && typeof adv.showRewardedVideo !== 'function') return Promise.resolve('unavailable')

    this.adInProgress = true
    this.adMuted = true
    this.notifyAudio()
    this.setGameplay(false)

    return new Promise<AdResult>(resolve => {
      let settled = false
      let timer = setTimeout(() => {
        console.warn(`Yandex ${type} ad timed out before opening`)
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
      const onOpened = () => {
        clearTimeout(timer)
        timer = setTimeout(() => {
          console.warn(`Yandex ${type} ad timed out while open`)
          finish('error')
        }, 90_000)
        this.adMuted = true
        this.notifyAudio()
        this.setGameplay(false)
      }

      try {
        if (type === 'midgame') {
          adv.showFullscreenAdv!({
            callbacks: {
              onOpen: onOpened,
              onClose: () => finish('completed'),
              onError: error => {
                console.warn('Yandex fullscreen ad error', error)
                finish('error')
              },
              onOffline: () => finish('error'),
            },
          })
        } else {
          let rewarded = false
          adv.showRewardedVideo!({
            callbacks: {
              onOpen: onOpened,
              onRewarded: () => { rewarded = true },
              onClose: () => finish(rewarded ? 'completed' : 'error'),
              onError: error => {
                console.warn('Yandex rewarded ad error', error)
                finish('error')
              },
            },
          })
        }
      } catch (error) {
        console.warn(`Yandex ${type} ad unavailable`, error)
        finish('error')
      }
    })
  }
}
