export interface GameStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type AdType = 'midgame' | 'rewarded'
export type AdResult = 'completed' | 'error' | 'unavailable'

export interface GamePlatform {
  readonly id: 'crazygames' | 'yandex'
  readonly enabled: boolean
  readonly adsEnabled: boolean
  readonly adActive: boolean
  readonly data?: GameStorage
  readonly locale?: string
  initialize(): Promise<void>
  onAudioChanged(listener: (muted: boolean) => void): () => void
  onPauseChanged(listener: (paused: boolean) => void): () => void
  requestAd(type: AdType): Promise<AdResult>
  assertWritable(): void
  loadingStart(): void
  loadingStop(): void
  setGameplay(playing: boolean): void
  bossDefeated(): void
  reportProgress(percentage: number): void
  flush?(): Promise<void> | void
}
