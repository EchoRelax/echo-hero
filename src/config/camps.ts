import { enemies, type EnemyDefinition } from './balance'
import { zones, radialPoint, type ZoneId } from './zones'

type Species = keyof typeof enemies
type Tier = 0 | 1 | 2 | 3

interface CampLayout {
  id: string
  zone: ZoneId
  name: string
  side: number
  depth: number
  tier: Tier
  species: readonly Species[]
  eliteDen?: boolean
}

const campLayouts = [
  // Green Valley: 4 core camps + 2 flank camps + 1 Elite Den
  { id: 'brook', zone: 'valley', name: 'Brook Meadow', side: 0, depth: 13, tier: 0, species: ['slime', 'slime', 'slime'] },
  { id: 'fern', zone: 'valley', name: 'Fern Hollow', side: -10, depth: 27, tier: 1, species: ['beetle', 'slime', 'slime', 'beetle', 'slime'] },
  { id: 'mossglade', zone: 'valley', name: 'Mossy Glade', side: 15, depth: 23, tier: 1, species: ['slime', 'beetle', 'slime', 'beetle'] },
  { id: 'briar', zone: 'valley', name: 'Briarwood', side: 11, depth: 41, tier: 2, species: ['thorn', 'slime', 'thorn', 'slime', 'thorn', 'thorn'] },
  { id: 'oldgrove', zone: 'valley', name: 'Elder Grove', side: -21, depth: 39, tier: 2, species: ['thorn', 'mossback', 'thorn', 'beetle', 'mossback'] },
  { id: 'ironbark', zone: 'valley', name: 'Ironbark Rise', side: -9, depth: 54, tier: 3, species: ['ironbark', 'ironbark', 'mossback', 'ironbark', 'ironbark', 'mossback'] },
  { id: 'valleyDen', zone: 'valley', name: 'Thornking Lair', side: 22, depth: 52, tier: 3, species: ['mossback', 'ironbark', 'thorn', 'ironbark'], eliteDen: true },

  // Ash Canyon: 4 core camps + 2 flank camps + 1 Elite Den
  { id: 'embers', zone: 'canyon', name: 'Ember Wash', side: 0, depth: 15, tier: 0, species: ['imp', 'imp', 'imp', 'imp', 'imp'] },
  { id: 'quarry', zone: 'canyon', name: 'Scoria Quarry', side: -10, depth: 27, tier: 1, species: ['stone', 'imp', 'stone', 'imp', 'stone'] },
  { id: 'cinderpit', zone: 'canyon', name: 'Cinder Pit', side: 16, depth: 25, tier: 1, species: ['imp', 'cinder', 'stone', 'imp', 'cinder'] },
  { id: 'basalt', zone: 'canyon', name: 'Basalt Shelf', side: 11, depth: 41, tier: 2, species: ['basalt', 'cinder', 'cinder', 'basalt', 'cinder', 'basalt'] },
  { id: 'ashridge', zone: 'canyon', name: 'Ash Ridge', side: -21, depth: 40, tier: 2, species: ['cinder', 'basalt', 'cinder', 'stone', 'basalt'] },
  { id: 'kiln', zone: 'canyon', name: 'The Kilns', side: -9, depth: 54, tier: 3, species: ['kiln', 'kiln', 'cinder', 'kiln', 'kiln', 'cinder'] },
  { id: 'canyonDen', zone: 'canyon', name: 'Molten Heart Den', side: 22, depth: 51, tier: 3, species: ['kiln', 'basalt', 'cinder', 'kiln'], eliteDen: true },

  // Storm Ruins: 4 core camps + 2 flank camps + 1 Elite Den
  { id: 'spire', zone: 'ruins', name: 'Fallen Spire', side: 0, depth: 15, tier: 0, species: ['wisp', 'wisp', 'wisp', 'wisp', 'wisp'] },
  { id: 'conduit', zone: 'ruins', name: 'Broken Conduit', side: -10, depth: 27, tier: 1, species: ['thunder', 'conductor', 'conductor', 'thunder', 'conductor'] },
  { id: 'voltarch', zone: 'ruins', name: 'Volt Archway', side: 16, depth: 25, tier: 1, species: ['wisp', 'thunder', 'conductor', 'wisp', 'thunder'] },
  { id: 'ring', zone: 'ruins', name: 'Thunder Ring', side: 11, depth: 41, tier: 2, species: ['tempest', 'conductor', 'tempest', 'conductor', 'tempest', 'conductor'] },
  { id: 'galeedge', zone: 'ruins', name: 'Gale Terrace', side: -21, depth: 40, tier: 2, species: ['conductor', 'tempest', 'thunder', 'conductor', 'tempest'] },
  { id: 'crown', zone: 'ruins', name: 'Crown Terrace', side: -10, depth: 52, tier: 3, species: ['tempest', 'tempest', 'crown', 'tempest', 'crown', 'tempest'] },
  { id: 'ruinsDen', zone: 'ruins', name: 'Stormlord Sanctum', side: 22, depth: 51, tier: 3, species: ['crown', 'tempest', 'conductor', 'crown'], eliteDen: true },
] as const satisfies readonly CampLayout[]

export interface Camp {
  id: string
  zone: ZoneId
  name: string
  x: number
  z: number
  tier: Tier
  species: readonly Species[]
  eliteDen?: boolean
}

export const camps = campLayouts.map(camp => {
  const zone = zones.find(zone => zone.id === camp.zone)!
  const point = radialPoint(zone, camp.side, camp.depth)
  return { ...camp, ...point, eliteDen: 'eliteDen' in camp && camp.eliteDen === true }
})

export type CampId = typeof camps[number]['id']
export const campOffsets = [[0, -0.5], [-3.6, 0.8], [3.6, 0.8], [-2.7, -4.8], [2.7, -4.8], [0, 4.4]] as const
export const campColors = ['#d1ef9d', '#ffdc94', '#ffa877', '#ff8d91']

// Each biome has its own curve: onboarding, steady progression, then farming.
const economy = {
  valley: { health: [2, 18, 40, 80], damage: [3, 6, 10, 14], gold: [3, 6, 10, 16], xp: [4, 7, 10, 15] },
  canyon: { health: [130, 210, 330, 520], damage: [18, 23, 29, 37], gold: [35, 50, 75, 110], xp: [24, 32, 44, 60] },
  ruins: { health: [750, 1300, 2300, 4000], damage: [48, 65, 90, 120], gold: [190, 320, 550, 900], xp: [85, 120, 170, 240] },
}

export function campStats(camp: Pick<Camp, 'zone' | 'tier' | 'eliteDen'>) {
  const { tier } = camp
  const base = economy[camp.zone]
  const denMult = camp.eliteDen ? 1.45 : 1
  return {
    health: Math.round(base.health[tier] * denMult),
    damage: Math.round(base.damage[tier] * (camp.eliteDen ? 1.2 : 1)),
    gold: Math.round(base.gold[tier] * (camp.eliteDen ? 1.65 : 1)),
    xp: Math.round(base.xp[tier] * (camp.eliteDen ? 1.5 : 1)),
    respawnTime: camp.eliteDen ? 10 : 3 + tier * 0.4,
  }
}

export function campEnemy(camp: Camp, species: Species): EnemyDefinition {
  return { ...enemies[species], ...campStats(camp), detection: camp.tier === 0 ? 3.4 : 4.6 }
}
