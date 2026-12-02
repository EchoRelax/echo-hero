import { progressionBalance, talentKeys, upgradeKeys, upgrades } from '../config/balance'
import { levelThreshold, newProgress, type ProgressData } from './Progression'
import type { BossId } from '../config/bosses'
import { camps } from '../config/camps'
import { runeIds, runes, type RuneSlots, type RuneId } from '../config/runes'
import { zones } from '../config/zones'
import { newQuests, quests, type QuestProgress } from './QuestSystem'
import type { HuntRecord } from './HuntReadiness'
import { gameStorage } from '../platform'
import { readGlacier, type GlacierProgress } from './GlacierProgress'
import { newCampState, readCampState, type CampState } from '../config/camp'
import { shrineCooldownSeconds, shrineMeta, type ShrineKind } from '../world/WorldShrines'

const key = 'echo-hunt-progress'
const version = 10

export interface SavedShrineBuff {
  kind: ShrineKind
  remaining: number
}

export interface HuntSave {
  progress: ProgressData
  defeatedBosses: BossId[]
  slots: RuneSlots
  quests: QuestProgress
  hunt: HuntRecord
  glacier: GlacierProgress
  camp: CampState
  grantedRunes?: RuneId[]
  boostSeconds?: number
  freeUpgrades?: number
  shrineCooldowns?: Record<string, number>
  activeShrine?: SavedShrineBuff
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isProgress(value: unknown): value is ProgressData {
  if (value === null || typeof value !== 'object') return false
  const data = value as Partial<ProgressData>
  const ranks = data.upgrades
  return isCount(data.level) && data.level > 0 &&
    isCount(data.xp) && data.xp < levelThreshold(data.level) &&
    isCount(data.gold) && ranks !== null && typeof ranks === 'object' &&
    ['damage', 'health', 'speed', 'pickup'].every(key => isCount((ranks as Record<string, unknown>)[key]))
}

export class SaveSystem {
  load(): HuntSave {
    try {
      const raw = gameStorage.getItem(key)
      if (raw) {
        const save = JSON.parse(raw)
        if ([1, 2, 3, 4, 5, 6, 7, 8, 9, version].includes(save?.version) && isProgress(save.progress)) {
          const defeatedBosses: BossId[] = []
          if (save.version >= 2 && Array.isArray(save.defeatedBosses)) {
            for (const zone of zones) {
              if (save.defeatedBosses.includes(zone.boss)) defeatedBosses.push(zone.boss)
            }
          }
          const glacierUnlocked = defeatedBosses.length === zones.length
          if (glacierUnlocked && save.defeatedBosses.includes('frostYeti')) defeatedBosses.push('frostYeti')
          const camp = readCampState(save.camp)
          const slots: RuneSlots = [null, null]
          const grantedRunes = Array.isArray(save.grantedRunes) ? runeIds.filter(id => save.grantedRunes.includes(id)) : []
          const rawSlots = save.version === 2 ? [save.equippedRune] : save.slots
          if (Array.isArray(rawSlots)) {
            for (const slot of [0, 1] as const) {
              const rune = runeIds.find(id => {
                if (id !== rawSlots[slot]) return false
                if (grantedRunes.includes(id)) return true
                const req = runes[id].unlock
                return req === 'altar' ? camp.levels.altar >= 1 : defeatedBosses.includes(req)
              })
              if (rune && !slots.includes(rune)) slots[slot] = rune
            }
          }
          const questProgress = newQuests()
          if (save.version < 3) {
            const { level, xp } = save.progress
            const levels = level - 1
            const total = xp + levels * (2 * progressionBalance.firstLevelXp + (levels - 1) * progressionBalance.xpIncrease) / 2
            const legacyGuardianXp = defeatedBosses.includes('rootGuardian') ? 75 : 0
            questProgress.kills.valley = Math.max(0, Math.floor((total - legacyGuardianXp) / 15))
          } else {
            const stored = save.quests
            if (isCount(stored?.completed)) questProgress.completed = Math.min(quests.length, stored.completed)
            for (const [index, zone] of zones.entries()) {
              const kills = stored?.kills?.[zone.id]
              if (isCount(kills)) questProgress.kills[zone.id] = kills
              if (index > 0 && Array.isArray(stored?.visited) && stored.visited.includes(zone.id)) {
                questProgress.visited.push(zone.id)
              }
            }
          }
          const hunt: HuntRecord = { campKills: {} }
          const seconds = save.hunt?.firstBossSeconds
          if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0) hunt.firstBossSeconds = seconds
          else if (!defeatedBosses.includes('rootGuardian')) hunt.firstBossSeconds = 0
          for (const camp of camps) {
            const kills = save.hunt?.campKills?.[camp.id]
            if (isCount(kills)) hunt.campKills[camp.id] = kills
          }
          const progress = { ...newProgress(), ...save.progress, upgrades: newProgress().upgrades }
          for (const key of upgradeKeys) {
            const rank = save.progress.upgrades[key]
            if (isCount(rank)) progress.upgrades[key] = Math.min(rank, upgrades[key].limit)
          }
          progress.cargo = isCount(save.progress.cargo) ? save.progress.cargo : 0
          progress.baseUnlocked = save.progress.baseUnlocked === true || progress.gold > 0 || progress.cargo > 0
          const reached = Math.floor(progress.level / 5)
          progress.milestonePaid = isCount(save.progress.milestonePaid) ? Math.min(reached, save.progress.milestonePaid) : reached
          progress.talents = { ...newProgress().talents }
          progress.legacyTalents = {}
          progress.talentsEarned = isCount(save.progress.talentsEarned)
            ? Math.min(progress.level - 1, save.progress.talentsEarned)
            : reached
          let remaining = progress.talentsEarned
          for (const key of talentKeys) {
            const rank = save.progress.talents?.[key]
            if (isCount(rank)) {
              progress.talents[key] = Math.min(remaining, rank)
              const legacy = save.version < 9 ? rank : save.progress.legacyTalents?.[key]
              if (isCount(legacy)) progress.legacyTalents[key] = Math.min(progress.talents[key], legacy)
              remaining -= progress.talents[key]
            }
          }
          const boostSeconds = typeof save.boostSeconds === 'number' && Number.isFinite(save.boostSeconds) && save.boostSeconds > 0
            ? Math.min(3600, save.boostSeconds) : 0
          const freeUpgrades = isCount(save.freeUpgrades) ? Math.min(99, save.freeUpgrades) : 0
          const shrineCooldowns: Record<string, number> = {}
          if (save.shrineCooldowns && typeof save.shrineCooldowns === 'object') {
            for (const [id, secs] of Object.entries(save.shrineCooldowns as Record<string, unknown>)) {
              if (typeof secs === 'number' && Number.isFinite(secs) && secs > 0) {
                shrineCooldowns[id] = Math.min(shrineCooldownSeconds, Math.ceil(secs))
              }
            }
          }
          let activeShrine: SavedShrineBuff | undefined
          if (save.activeShrine && typeof save.activeShrine === 'object') {
            const rawKind = (save.activeShrine as Record<string, unknown>).kind
            const rawRem = (save.activeShrine as Record<string, unknown>).remaining
            if (typeof rawKind === 'string' && rawKind in shrineMeta && typeof rawRem === 'number' && Number.isFinite(rawRem) && rawRem > 0) {
              activeShrine = { kind: rawKind as ShrineKind, remaining: Math.min(shrineMeta[rawKind as ShrineKind].duration, rawRem) }
            }
          }
          return { progress, defeatedBosses, slots, quests: questProgress, hunt, glacier: readGlacier(save.glacier, save.echo, glacierUnlocked), camp, grantedRunes, boostSeconds, freeUpgrades, shrineCooldowns, activeShrine }
        }
      }
    } catch {
      // Invalid JSON or browser storage disabled.
    }
    return { progress: newProgress(), defeatedBosses: [], slots: [null, null], quests: newQuests(), hunt: { campKills: {}, firstBossSeconds: 0 }, glacier: readGlacier(null, null, false), camp: newCampState(), boostSeconds: 0 }
  }

  reset() {
    try {
      gameStorage.removeItem(key)
      return gameStorage.getItem(key) === null
    } catch { return false }
  }

  write(save: HuntSave) {
    try {
      gameStorage.setItem(key, JSON.stringify({ version, ...save }))
      return true
    } catch {
      return false
    }
  }
}
