import type { Upgrade } from './balance'

export const masteryBranches = [
  { title: 'Blade', nodes: [
    { stat: 'damage', gain: 8, cost: 12 },
    { stat: 'speed', gain: 5, cost: 28 },
    { stat: 'criticalDamage', gain: 12, cost: 52 },
  ] },
  { title: 'Bulwark', nodes: [
    { stat: 'health', gain: 8, cost: 12 },
    { stat: 'regeneration', gain: 3, cost: 28 },
    { stat: 'movement', gain: 4, cost: 52 },
  ] },
  { title: 'Runecraft', nodes: [
    { stat: 'runeDamage', gain: 12, cost: 12 },
    { stat: 'pickup', gain: 8, cost: 28 },
    { stat: 'doubleAttack', gain: 3, cost: 52 },
  ] },
] as const satisfies readonly { title: string; nodes: readonly { stat: Upgrade; gain: number; cost: number }[] }[]

export const masteryNodes = masteryBranches.flatMap(branch => [...branch.nodes] as readonly MasteryNode[])
type MasteryNode = typeof masteryBranches[number]['nodes'][number]
export type MasteryKey = MasteryNode['stat']
export type MasteryRanks = Partial<Record<MasteryKey, number>>
export const masteryLimit = 5

export function masteryPrice(node: MasteryNode, rank: number) {
  return Math.ceil(node.cost * 1.45 ** rank)
}

export function masteryPrerequisite(key: MasteryKey) {
  const branch = masteryBranches.find(branch => branch.nodes.some(node => node.stat === key))
  return branch?.nodes[branch.nodes.findIndex(node => node.stat === key) - 1]
}
