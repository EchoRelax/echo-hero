import type { BossId } from '../config/bosses'
import type { RuneSlots } from '../config/runes'
import type { ZoneId } from '../config/zones'

type Quest = { text: string; type: 'DefeatBoss'; boss: BossId }

export const quests: readonly Quest[] = [
  { text: 'Defeat the Ancient Root Guardian', type: 'DefeatBoss', boss: 'rootGuardian' },
  { text: 'Defeat the Ash Golem', type: 'DefeatBoss', boss: 'ashGolem' },
  { text: 'Defeat the Storm Lord', type: 'DefeatBoss', boss: 'stormLord' },
]

export interface QuestProgress {
  completed: number
  kills: Record<ZoneId, number>
  visited: ZoneId[]
}

interface HuntFacts {
  level: number
  upgrades: number
  defeated: ReadonlySet<BossId>
  slots: RuneSlots
}

export function newQuests(): QuestProgress {
  return { completed: 0, kills: { valley: 0, canyon: 0, ruins: 0 }, visited: ['valley'] }
}

export class QuestSystem {
  constructor(readonly data: QuestProgress) {}

  visit(zone: ZoneId) {
    if (this.data.visited.includes(zone)) return false
    this.data.visited.push(zone)
    return true
  }

  kill(zone: ZoneId) {
    this.data.kills[zone]++
  }

  update(facts: HuntFacts) {
    const defeatedCount = quests.filter(quest => facts.defeated.has(quest.boss)).length
    this.data.completed = defeatedCount
    const next = quests.find(quest => !facts.defeated.has(quest.boss))
    if (next) {
      return {
        text: next.text,
        value: defeatedCount,
        goal: quests.length,
        step: Math.min(quests.length, defeatedCount + 1),
        total: quests.length,
      }
    }
    return {
      text: 'Wild Relics complete',
      value: quests.length,
      goal: quests.length,
      step: quests.length,
      total: quests.length,
    }
  }
}
