import type { BossDefinition } from './bosses'
import { enemies, type EnemyDefinition } from './balance'

export const glacierName = 'Hollow Glacier'
// North rim of the main camp clearing — completely clear of the 4 construction pads
export const glacierRift = { x: 0, z: -7.4 }
export const glacierArena = { x: 0, z: 0 }
export const glacierArenaRadius = 17.5
export const glacierExitPos = { x: 0, z: 14.2 }
export const glacierCampShards = 8
export const windSlow = .10

export const frostYeti: BossDefinition = {
  name: 'Rimeback Yeti', health: 14000, xp: 3200, gold: 3000,
  engageRadius: 28, resetRadius: 40, recovery: 1.05, enrageAt: .35, enrageTempo: .82,
  basic: { range: 3.15, damage: 95, windup: .58, cooldown: 1.3 },
  attacks: [
    { name: 'Glacier Stomp', kind: 'circle', radius: 4.5, damage: 140, warning: 1.2, ice: true },
    { name: 'Breaking Ice', kind: 'line', length: 13.5, width: 2.3, damage: 125, warning: 1.05, rays: 3, ice: true },
    { name: 'Icefall', kind: 'storm', radius: 1.85, damage: 130, warning: 1.25, ice: true },
  ],
}

const common = { ...enemies.ironbark, gold: 210, xp: 130, detection: 34, leash: 42, armor: .12, respawnTime: 999 }
export const snowEnemies = {
  hare: { ...common, name: 'Drift Hare', model: 'snowHare', color: '#eef7fc', health: 1100, damage: 55, speed: 4.1, dash: 5.8 },
  beetle: { ...common, name: 'Glacier Scarab', model: 'iceScarab', color: '#65bad6', health: 1650, damage: 68, speed: 2.75, armor: .22 },
  spirit: { ...common, name: 'Northwind Spirit', model: 'snowSpirit', color: '#b7f9ff', health: 1350, damage: 72, speed: 3.35, range: 2.15 },
} satisfies Record<string, EnemyDefinition>
export type SnowSpecies = keyof typeof snowEnemies

export type ArenaPerkId =
  | 'giantBlade'
  | 'attackFrenzy'
  | 'runeOvercharge'
  | 'swiftDash'
  | 'vampirism'
  | 'lethalCrit'
  | 'frostBulwark'
  | 'shardMagnet'

export interface ArenaPerkDefinition {
  id: ArenaPerkId
  name: string
  description: string
  tone: 'offense' | 'speed' | 'defense'
}

export const arenaPerks: readonly ArenaPerkDefinition[] = [
  { id: 'giantBlade', name: 'Titan Cleave', description: '+30% damage & +18% sword reach', tone: 'offense' },
  { id: 'attackFrenzy', name: 'Storm Frenzy', description: '+28% attack speed', tone: 'speed' },
  { id: 'runeOvercharge', name: 'Arcane Surge', description: '+55% rune damage', tone: 'offense' },
  { id: 'swiftDash', name: 'Windstep', description: '+18% movement speed & faster dash', tone: 'speed' },
  { id: 'vampirism', name: 'Bloodfang', description: 'Restore 7% max HP on every kill', tone: 'defense' },
  { id: 'lethalCrit', name: 'Razor Focus', description: '+15% crit chance & +45% crit damage', tone: 'offense' },
  { id: 'frostBulwark', name: 'Glacier Aegis', description: '+35% max HP & full heal now', tone: 'defense' },
  { id: 'shardMagnet', name: 'Crystal Hoard', description: '+35% wave Shards & Gold rewards', tone: 'speed' },
] as const

export interface ArenaRunModifiers {
  damageMult: number
  reachMult: number
  attackSpeedMult: number
  runeDamageMult: number
  moveSpeedMult: number
  dashCooldownMult: number
  killHealFrac: number
  critChanceAdd: number
  critDamageAdd: number
  healthMult: number
  rewardMult: number
}

export function defaultArenaModifiers(): ArenaRunModifiers {
  return {
    damageMult: 1,
    reachMult: 1,
    attackSpeedMult: 1,
    runeDamageMult: 1,
    moveSpeedMult: 1,
    dashCooldownMult: 1,
    killHealFrac: 0,
    critChanceAdd: 0,
    critDamageAdd: 0,
    healthMult: 1,
    rewardMult: 1,
  }
}

export function applyArenaPerk(mods: ArenaRunModifiers, id: ArenaPerkId) {
  switch (id) {
    case 'giantBlade': mods.damageMult += 0.30; mods.reachMult += 0.18; break
    case 'attackFrenzy': mods.attackSpeedMult += 0.28; break
    case 'runeOvercharge': mods.runeDamageMult += 0.55; break
    case 'swiftDash': mods.moveSpeedMult += 0.18; mods.dashCooldownMult *= 0.72; break
    case 'vampirism': mods.killHealFrac += 0.07; break
    case 'lethalCrit': mods.critChanceAdd += 0.15; mods.critDamageAdd += 0.45; break
    case 'frostBulwark': mods.healthMult += 0.35; break
    case 'shardMagnet': mods.rewardMult += 0.35; break
  }
}

// Legacy camp list kept empty-compatible for SaveSystem migrations
export const glacierCamps = [] as const satisfies readonly { id: string; x: number; z: number; pack: readonly SnowSpecies[] }[]
