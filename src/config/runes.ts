import type { BossId } from './bosses'

export type RuneUnlock = BossId | 'altar'

interface RuneDefinition {
  name: string
  description: string
  dashDescription: string
  unlock: RuneUnlock
  interval: number
  color: string
}

export const runes = {
  echo: {
    name: 'Echo Rune',
    unlock: 'altar',
    interval: 3,
    color: '#6ff7e8',
    description: 'Every third strike sends a piercing spectral blade wave forward through all enemies.',
    dashDescription: 'Dash launches an Echo Wave forward.',
  },
  root: {
    name: 'Root Rune',
    unlock: 'rootGuardian',
    interval: 4,
    color: '#c6fb82',
    description: 'Every fourth strike erupts thorns that pull enemies inward, dealing 14 damage and slowing by 45%.',
    dashDescription: 'Dash leaves snaring thorns behind.',
  },
  fire: {
    name: 'Fire Rune',
    unlock: 'ashGolem',
    interval: 3,
    color: '#ffa365',
    description: 'Every third strike unleashes a fire nova and ignites foes. Burning enemies explode on death!',
    dashDescription: 'Dash ignites a blazing nova.',
  },
  lightning: {
    name: 'Lightning Rune',
    unlock: 'stormLord',
    interval: 4,
    color: '#c3c5ff',
    description: 'Every fourth strike chains 22 lightning damage across up to four nearby enemies.',
    dashDescription: 'Dash zaps nearby foes with chain lightning.',
  },
  ice: {
    name: 'Ice Rune',
    unlock: 'frostYeti',
    interval: 4,
    color: '#a5ecff',
    description: 'Every fourth strike drops a glacier boulder and chills foes. Chilled enemies shatter on death!',
    dashDescription: 'Dash triggers a freezing frost nova.',
  },
} as const satisfies Record<string, RuneDefinition>

export type RuneId = keyof typeof runes
export const runeIds = Object.keys(runes) as RuneId[]
export type RuneSlots = [RuneId | null, RuneId | null]

export const effects = {
  echo: { damage: 11, length: 7.8, width: 1.75, speed: 17.5 },
  root: { damage: 14, radius: 3.3, slow: 0.45, duration: 2.6, pull: 0.85 },
  fire: { damage: 18, radius: 3.0, tickDamage: 6, ticks: 3, tickInterval: 0.75, deathBlastDamage: 16, deathBlastRadius: 2.7 },
  lightning: { damage: 22, reach: 4.8, jumps: 4 },
  ice: { damage: 140, radius: 2.85, delay: 0.56, slow: 0.42, duration: 3.2, shatterDamage: 65, shatterRadius: 2.8 },
  echoRoot: { bonus: 6 },
  echoFire: { bonus: 7 },
  echoLightning: { jumps: 2 },
  echoIce: { bonus: 22 },
  burningRoots: { damage: 12 },
  stormVines: { jumps: 2 },
  plasmaBurst: { damage: 16, radius: 2.3 },
}

export const synergies = {
  echoRoot: {
    pair: ['echo', 'root'],
    name: 'Briar Wave',
    description: 'Echo waves snare and slow every enemy they pierce.',
  },
  echoFire: {
    pair: ['echo', 'fire'],
    name: 'Solar Arc',
    description: 'Echo waves ignite every pierced enemy in flames.',
  },
  echoLightning: {
    pair: ['echo', 'lightning'],
    name: 'Volt Slash',
    description: 'Echo waves discharge chain lightning on impact.',
  },
  echoIce: {
    pair: ['echo', 'ice'],
    name: 'Glacial Crescent',
    description: 'Echo waves chill and deal bonus frost damage.',
  },
  burningRoots: {
    pair: ['root', 'fire'],
    name: 'Burning Roots',
    description: 'Enemies affected by both thorns and Burning take bonus fire damage.',
  },
  stormVines: {
    pair: ['root', 'lightning'],
    name: 'Storm Vines',
    description: 'Hitting a rooted enemy lets lightning jump to two extra targets.',
  },
  plasmaBurst: {
    pair: ['fire', 'lightning'],
    name: 'Plasma Burst',
    description: 'Lightning detonates Burning enemies for extra area damage.',
  },
} as const

export type Synergy = keyof typeof synergies

export function synergyFor(slots: RuneSlots): Synergy | undefined {
  return (Object.keys(synergies) as Synergy[]).find(key => synergies[key].pair.every(id => slots.includes(id)))
}
