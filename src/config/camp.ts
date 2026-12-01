export type BuildingId = 'forge' | 'treasury' | 'altar' | 'totem'

export interface WeaponDefinition {
  id: string
  name: string
  damageBonus: number // fractional bonus, e.g. 0.25 = +25%
  reachScale: number  // visual sweep scale
  bladeColor: string
  emissiveColor: string
  guardColor: string
  sweepOuter: string
  sweepMid: string
  sweepCore: string
  trailColor: string
}

export const weapons: readonly WeaponDefinition[] = [
  {
    id: 'hunter',
    name: 'Hunter Blade',
    damageBonus: 0,
    reachScale: 1.0,
    bladeColor: '#d0d8e4',
    emissiveColor: '#000000',
    guardColor: '#9c7848',
    sweepOuter: '#ff8c32',
    sweepMid: '#ffb444',
    sweepCore: '#fffbe0',
    trailColor: '#fff4b4',
  },
  {
    id: 'bronze',
    name: 'Sunbronze Cleaver',
    damageBonus: 0.22,
    reachScale: 1.07,
    bladeColor: '#e8a848',
    emissiveColor: '#6e3d0a',
    guardColor: '#694a2e',
    sweepOuter: '#ff9624',
    sweepMid: '#ffd04c',
    sweepCore: '#fffce0',
    trailColor: '#ffe788',
  },
  {
    id: 'emerald',
    name: 'Emerald Fang',
    damageBonus: 0.48,
    reachScale: 1.13,
    bladeColor: '#4be384',
    emissiveColor: '#136b38',
    guardColor: '#365949',
    sweepOuter: '#27b85e',
    sweepMid: '#72f598',
    sweepCore: '#edffcf',
    trailColor: '#9effb3',
  },
  {
    id: 'inferno',
    name: 'Inferno Edge',
    damageBonus: 0.82,
    reachScale: 1.19,
    bladeColor: '#ff6c36',
    emissiveColor: '#942108',
    guardColor: '#402c32',
    sweepOuter: '#ff3b14',
    sweepMid: '#ff8f32',
    sweepCore: '#fff1a8',
    trailColor: '#ffad54',
  },
  {
    id: 'tempest',
    name: 'Tempest Claymore',
    damageBonus: 1.25,
    reachScale: 1.25,
    bladeColor: '#9f87ff',
    emissiveColor: '#44269e',
    guardColor: '#342c54',
    sweepOuter: '#6e42ff',
    sweepMid: '#9eb8ff',
    sweepCore: '#eefaff',
    trailColor: '#c4d4ff',
  },
  {
    id: 'rimecleaver',
    name: 'Rimecleaver',
    damageBonus: 1.80,
    reachScale: 1.30,
    bladeColor: '#8be4fd',
    emissiveColor: '#247594',
    guardColor: '#334561',
    sweepOuter: '#24a8f0',
    sweepMid: '#7ce8ff',
    sweepCore: '#f0feff',
    trailColor: '#aef3ff',
  },
] as const

export interface BuildingDefinition {
  id: BuildingId
  name: string
  x: number
  z: number
  costs: readonly [number, number, number, number, number]
  accent: string
}

export const campBuildings: readonly BuildingDefinition[] = [
  { id: 'forge', name: 'Forge', x: -5.6, z: 1.4, costs: [35, 140, 420, 1100, 2600], accent: '#ff9640' },
  { id: 'treasury', name: 'Treasury', x: 5.5, z: 2.0, costs: [45, 160, 460, 1150, 2500], accent: '#ffd35c' },
  { id: 'altar', name: 'Rune Altar', x: -4.7, z: 5.5, costs: [60, 200, 540, 1300, 2800], accent: '#9d82ff' },
  { id: 'totem', name: 'Hunt Totem', x: 4.8, z: 5.6, costs: [50, 175, 480, 1200, 2600], accent: '#62e39a' },
] as const

export const buildingIds: readonly BuildingId[] = ['forge', 'treasury', 'altar', 'totem']
export const maxBuildingLevel = 5

export interface CampState {
  levels: Record<BuildingId, number>
  invested: Record<BuildingId, number>
  vaultGold: number
}

export function newCampState(): CampState {
  return {
    levels: { forge: 0, treasury: 0, altar: 0, totem: 0 },
    invested: { forge: 0, treasury: 0, altar: 0, totem: 0 },
    vaultGold: 0,
  }
}

export function readCampState(raw: unknown): CampState {
  const state = newCampState()
  if (!raw || typeof raw !== 'object') return state
  const data = raw as Partial<CampState>
  for (const id of buildingIds) {
    const lvl = data.levels?.[id]
    if (typeof lvl === 'number' && Number.isSafeInteger(lvl) && lvl >= 0) {
      state.levels[id] = Math.min(maxBuildingLevel, lvl)
    }
    const inv = data.invested?.[id]
    if (typeof inv === 'number' && Number.isSafeInteger(inv) && inv >= 0) {
      const def = campBuildings.find(b => b.id === id)!
      const nextCost = state.levels[id] < maxBuildingLevel ? def.costs[state.levels[id]] : 0
      state.invested[id] = Math.min(nextCost, inv)
    }
  }
  if (typeof data.vaultGold === 'number' && Number.isFinite(data.vaultGold) && data.vaultGold >= 0) {
    state.vaultGold = Math.min(treasuryCap(state.levels.treasury), Math.floor(data.vaultGold))
  }
  return state
}

export function activeWeaponTier(camp: CampState, yetiDefeated: boolean) {
  return Math.min(weapons.length - 1, Math.max(camp.levels.forge, yetiDefeated ? 5 : 0))
}

export function campWeapon(camp: CampState, yetiDefeated: boolean): WeaponDefinition {
  return weapons[activeWeaponTier(camp, yetiDefeated)]
}

export function treasuryCapacityBonus(level: number) {
  return [0, 15, 35, 65, 105, 160][Math.min(maxBuildingLevel, Math.max(0, level))]
}

export function treasuryRatePerSec(level: number) {
  return [0, 0.8, 2.2, 5.5, 12, 24][Math.min(maxBuildingLevel, Math.max(0, level))]
}

export function treasuryCap(level: number) {
  return [0, 50, 160, 420, 950, 2200][Math.min(maxBuildingLevel, Math.max(0, level))]
}

export function altarRuneDamageBonus(level: number) {
  return [0, 0.2, 0.45, 0.75, 1.15, 1.6][Math.min(maxBuildingLevel, Math.max(0, level))]
}

export function totemSpeedBonus(level: number) {
  return [0, 0.05, 0.10, 0.15, 0.20, 0.26][Math.min(maxBuildingLevel, Math.max(0, level))]
}

export function totemPickupBonus(level: number) {
  return [0, 0.4, 0.8, 1.2, 1.6, 2.2][Math.min(maxBuildingLevel, Math.max(0, level))]
}

export function totemEliteChanceBonus(level: number) {
  return [0, 0.04, 0.08, 0.12, 0.16, 0.22][Math.min(maxBuildingLevel, Math.max(0, level))]
}
