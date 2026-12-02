import { Vector3 } from 'three'
import {
  applyArenaPerk,
  arenaPerks,
  defaultArenaModifiers,
  frostYeti,
  glacierExitPos,
  snowEnemies,
  type ArenaPerkDefinition,
  type ArenaPerkId,
  type ArenaRunModifiers,
  type SnowSpecies,
} from '../config/glacier'
import { applyRimLight, configureShadows } from '../effects/GraphicsPipeline'
import { BossController } from '../entities/BossController'
import { Enemy } from '../entities/Enemy'
import { YetiModel } from '../entities/YetiModel'
import { LootSystem } from '../systems/LootSystem'
import type { CombatTarget } from '../systems/RuneSystem'
import { GlacierWorld } from './GlacierWorld'
import { HomeCamp } from './HomeCamp'

const speciesOrder: readonly SnowSpecies[] = ['hare', 'beetle', 'spirit']

export type ArenaEvent =
  | { kind: 'waveStarted'; wave: number; bossWave: boolean }
  | { kind: 'waveCleared'; wave: number; bossWave: boolean; shards: number; gold: number; offerPerk: boolean }

export class GlacierRegion {
  readonly world = new GlacierWorld()
  readonly home: HomeCamp
  readonly loot = new LootSystem(this.world.scene)
  enemies: Enemy[] = []
  boss?: BossController
  wave = 0
  waveTotal = 0
  state: 'between' | 'fighting' = 'between'
  countdown = 1.8
  modifiers: ArenaRunModifiers = defaultArenaModifiers()
  private waveClearedPending = false

  constructor() {
    this.home = new HomeCamp(this.world.scene, 1.1)
    this.home.root.position.set(glacierExitPos.x, 0, glacierExitPos.z - 2.6)
  }

  get bossWave() {
    return this.wave > 0 && this.wave % 5 === 0
  }

  get targets(): CombatTarget[] {
    return this.boss ? [...this.enemies, this.boss] : this.enemies
  }

  get remainingCount() {
    let alive = this.enemies.filter(e => e.health.alive).length
    if (this.boss && this.boss.health.alive) alive++
    return alive
  }

  startRun() {
    this.clearEntities()
    this.loot.clear()
    this.wave = 0
    this.waveTotal = 0
    this.state = 'between'
    this.countdown = 1.8
    this.waveClearedPending = false
    this.modifiers = defaultArenaModifiers()
  }

  private clearEntities() {
    for (const enemy of this.enemies) {
      this.world.scene.remove(enemy.model.root)
      enemy.model.dispose()
    }
    this.enemies = []
    if (this.boss) {
      this.boss.dispose()
      this.boss = undefined
    }
  }

  rollPerks(): ArenaPerkDefinition[] {
    const pool = [...arenaPerks]
    const picks: ArenaPerkDefinition[] = []
    for (let i = 0; i < 3 && pool.length > 0; i++) {
      const idx = Math.floor(Math.random() * pool.length)
      picks.push(pool.splice(idx, 1)[0])
    }
    return picks
  }

  choosePerk(id: ArenaPerkId) {
    applyArenaPerk(this.modifiers, id)
  }

  update(dt: number, eliteBonus: number): ArenaEvent | undefined {
    if (this.state === 'between') {
      this.countdown = Math.max(0, this.countdown - dt)
      if (this.countdown > 0) return undefined
      this.spawnNextWave(eliteBonus)
      return { kind: 'waveStarted', wave: this.wave, bossWave: this.bossWave }
    }

    // Fighting state: check if every enemy and boss is defeated
    if (!this.waveClearedPending && this.remainingCount === 0) {
      this.waveClearedPending = true
      const isBoss = this.bossWave
      const mult = this.modifiers.rewardMult
      const shards = Math.round((isBoss ? 28 + this.wave * 4 : 6 + this.wave * 2) * mult)
      const gold = Math.round((isBoss ? 1200 + this.wave * 260 : 240 + this.wave * 95) * mult)
      const offerPerk = this.wave % 2 === 0
      this.state = 'between'
      this.countdown = 2.6
      return { kind: 'waveCleared', wave: this.wave, bossWave: isBoss, shards, gold, offerPerk }
    }
    return undefined
  }

  private spawnNextWave(eliteBonus: number) {
    this.clearEntities()
    this.wave++
    this.waveClearedPending = false
    this.state = 'fighting'

    const isBoss = this.bossWave
    const hpScale = 1 + (this.wave - 1) * 0.24
    const dmgScale = 1 + (this.wave - 1) * 0.14
    const mobCount = isBoss ? Math.min(5, 2 + Math.floor(this.wave / 5)) : Math.min(16, 4 + Math.floor(this.wave * 1.15))
    const eliteChance = Math.min(0.45, 0.14 + this.wave * 0.02 + eliteBonus)

    for (let i = 0; i < mobCount; i++) {
      const species = speciesOrder[(i + this.wave) % speciesOrder.length]
      const base = snowEnemies[species]
      const angle = (i / mobCount) * Math.PI * 2 + this.wave * 0.7
      const radius = 12.2 + (i % 3) * 1.35
      const pos = new Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius)
      const enemy = new Enemy(
        {
          ...base,
          health: Math.round(base.health * hpScale),
          damage: Math.round(base.damage * dmgScale),
        },
        pos,
      )
      if (Math.random() < eliteChance) enemy.setElite(true)
      applyRimLight(enemy.model.root, '#ccf4ff', 0.34, 2.8)
      configureShadows(enemy.model.root, true, true)
      this.world.scene.add(enemy.model.root)
      this.enemies.push(enemy)
    }

    if (isBoss) {
      const bossTier = Math.max(1, Math.floor(this.wave / 5))
      const bossHpScale = 1 + (bossTier - 1) * 0.85
      const bossDmgScale = 1 + (bossTier - 1) * 0.35
      const model = new YetiModel()
      applyRimLight(model.root, '#b8f2ff', 0.48, 2.6)
      configureShadows(model.root, true, true)
      const scaledAttacks = frostYeti.attacks.map(a => ({ ...a, damage: Math.round(a.damage * bossDmgScale) }))
      this.boss = new BossController(
        'frostYeti',
        {
          ...frostYeti,
          health: Math.round(frostYeti.health * bossHpScale),
          basic: { ...frostYeti.basic, damage: Math.round(frostYeti.basic.damage * bossDmgScale) },
          attacks: [scaledAttacks[0], ...scaledAttacks.slice(1)],
        },
        model,
        new Vector3(0, 0, -5.5),
        this.world.scene,
      )
    }

    this.waveTotal = this.remainingCount
  }
}
