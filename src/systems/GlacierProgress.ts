import { masteryLimit, masteryNodes, type MasteryRanks } from '../config/mastery'

export interface GlacierProgress {
  location: 'campaign' | 'glacier'
  visited: boolean
  cleared: string[]
  bestWave: number
  shards: number
  mastery: MasteryRanks
}

export function readGlacier(raw: unknown, oldEcho: unknown, unlocked: boolean): GlacierProgress {
  const data = raw as Partial<GlacierProgress> | null | undefined
  const legacy = oldEcho as Pick<GlacierProgress, 'shards' | 'mastery'> | null | undefined
  const account = data ?? legacy
  const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0
  return {
    location: unlocked && data?.location === 'glacier' ? 'glacier' : 'campaign',
    visited: unlocked && (data?.visited === true || data?.location === 'glacier'),
    cleared: [],
    bestWave: unlocked ? count(data?.bestWave) : 0,
    shards: count(account?.shards),
    mastery: Object.fromEntries(masteryNodes.map(({ stat }) => [stat, Math.min(masteryLimit, count(account?.mastery?.[stat]))])),
  }
}
