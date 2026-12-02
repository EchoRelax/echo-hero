import { Vector3 } from 'three'
import { effects, runes, type RuneId, type Synergy } from '../config/runes'
import type { CombatTarget } from './RuneSystem'

interface Status {
  rooted: number
  chilled: number
  burnTicks: number
  untilTick: number
}

interface EchoWave {
  origin: Vector3
  pos: Vector3
  dirX: number
  dirZ: number
  traveled: number
  maxLength: number
  width: number
  damage: number
  hitSet: Set<CombatTarget>
  synergy?: Synergy
  lightningFired: boolean
}

export interface SpellOutput {
  hit(target: CombatTarget, damage: number, element: RuneId): void
  pull(target: CombatTarget, dx: number, dz: number): void
  burst(point: Vector3, element: RuneId, radius: number): void
  arc(from: Vector3, to: Vector3): void
  icefall(point: Vector3): void
  echoWave(origin: Vector3, yaw: number, color: string, widthScale?: number): void
  shatter(point: Vector3, element: 'fire' | 'ice'): void
}

export class CombatEffects {
  private statuses = new Map<CombatTarget, Status>()
  private icefalls: { point: Vector3; time: number }[] = []
  private waves: EchoWave[] = []
  private detonating = new Set<CombatTarget>()

  constructor(private readonly output: SpellOutput) {}

  clear(target?: CombatTarget) {
    if (target) this.statuses.delete(target)
    else {
      this.statuses.clear()
      this.icefalls.length = 0
      this.waves.length = 0
      this.detonating.clear()
    }
  }

  isSlowed(target: CombatTarget) {
    const status = this.statuses.get(target)
    return Boolean(status && (status.chilled > 0 || status.rooted > 0))
  }

  /** Trigger Chain Combustion (Fire) or Frost Shatter (Ice) when an afflicted enemy dies. */
  onTargetDefeated(target: CombatTarget, targets: readonly CombatTarget[]) {
    if (this.detonating.has(target)) return
    const status = this.statuses.get(target)
    if (!status) return
    const wasBurning = status.burnTicks > 0
    const wasChilled = status.chilled > 0
    this.statuses.delete(target)
    if (!wasBurning && !wasChilled) return

    this.detonating.add(target)
    try {
      if (wasBurning) {
        const { deathBlastDamage, deathBlastRadius } = effects.fire
        this.output.burst(target.position, 'fire', deathBlastRadius)
        this.output.shatter(target.position, 'fire')
        for (const neighbor of this.inArea(target.position, targets, deathBlastRadius)) {
          if (neighbor === target) continue
          this.output.hit(neighbor, deathBlastDamage, 'fire')
          if (!neighbor.health.alive) continue
          const st = this.status(neighbor)
          if (!st.burnTicks) st.untilTick = effects.fire.tickInterval
          st.burnTicks = Math.max(st.burnTicks, 2)
        }
      }
      if (wasChilled) {
        const { shatterDamage, shatterRadius, slow, duration } = effects.ice
        this.output.burst(target.position, 'ice', shatterRadius)
        this.output.shatter(target.position, 'ice')
        for (const neighbor of this.inArea(target.position, targets, shatterRadius)) {
          if (neighbor === target) continue
          this.output.hit(neighbor, shatterDamage, 'ice')
          if (!neighbor.health.alive) continue
          this.status(neighbor).chilled = duration * 0.75
          neighbor.slow?.(slow, duration * 0.75)
        }
      }
    } finally {
      this.detonating.delete(target)
    }
  }

  update(dt: number, targets: readonly CombatTarget[]) {
    for (const [target, status] of this.statuses) {
      if (!target.health.alive) {
        this.statuses.delete(target)
        continue
      }
      status.rooted = Math.max(0, status.rooted - dt)
      status.chilled = Math.max(0, status.chilled - dt)
      if (status.burnTicks > 0) {
        status.untilTick -= dt
        if (status.untilTick <= 0) {
          status.untilTick += effects.fire.tickInterval
          this.output.hit(target, effects.fire.tickDamage, 'fire')
          if (!target.health.alive) continue
          status.burnTicks--
        }
      }
      if (!status.rooted && !status.chilled && !status.burnTicks) this.statuses.delete(target)
    }

    // Update flying piercing Echo Waves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i]
      const step = effects.echo.speed * dt
      wave.traveled += step
      wave.pos.x += wave.dirX * step
      wave.pos.z += wave.dirZ * step

      const radiusSq = wave.width ** 2
      for (const target of targets) {
        if (!target.health.alive || target.targetable === false || wave.hitSet.has(target)) continue
        const dx = target.position.x - wave.pos.x
        const dz = target.position.z - wave.pos.z
        if (dx * dx + dz * dz > radiusSq) continue
        wave.hitSet.add(target)

        let elem: RuneId = 'echo'
        let dmg = wave.damage
        if (wave.synergy === 'echoRoot') dmg += effects.echoRoot.bonus
        else if (wave.synergy === 'echoFire') { dmg += effects.echoFire.bonus; elem = 'fire' }
        else if (wave.synergy === 'echoIce') { dmg += effects.echoIce.bonus; elem = 'ice' }

        this.output.hit(target, dmg, elem)
        if (wave.synergy === 'echoLightning' && !wave.lightningFired) {
          wave.lightningFired = true
          this.lightning(target.position, targets, wave.synergy, effects.echoLightning.jumps, target)
        }
        if (!target.health.alive) continue

        if (wave.synergy === 'echoRoot') {
          this.status(target).rooted = effects.root.duration
          target.slow?.(effects.root.slow, effects.root.duration)
        } else if (wave.synergy === 'echoFire') {
          const st = this.status(target)
          if (!st.burnTicks) st.untilTick = effects.fire.tickInterval
          st.burnTicks = effects.fire.ticks
        } else if (wave.synergy === 'echoIce') {
          this.status(target).chilled = effects.ice.duration
          target.slow?.(effects.ice.slow, effects.ice.duration)
        }
      }

      if (wave.traveled >= wave.maxLength) this.waves.splice(i, 1)
    }

    for (let i = this.icefalls.length - 1; i >= 0; i--) {
      const drop = this.icefalls[i]
      drop.time -= dt
      if (drop.time > 0) continue
      this.icefalls.splice(i, 1)
      const { radius, damage, slow, duration } = effects.ice
      this.output.burst(drop.point, 'ice', radius)
      this.output.shatter(drop.point, 'ice')
      for (const target of this.inArea(drop.point, targets, radius)) {
        this.output.hit(target, damage, 'ice')
        if (!target.health.alive) continue
        this.status(target).chilled = duration
        target.slow?.(slow, duration)
      }
    }
  }

  cast(rune: RuneId, origin: Vector3, yaw: number, targets: readonly CombatTarget[], synergy?: Synergy) {
    if (rune === 'echo') {
      this.launchEchoWave(origin, yaw, synergy, 1)
      return
    }
    if (rune === 'ice') {
      this.icefalls.push({ point: origin.clone(), time: effects.ice.delay })
      this.output.icefall(origin)
      return
    }
    if (rune === 'lightning') {
      this.lightning(origin, targets, synergy)
      return
    }
    this.castAreaRune(rune, origin, targets, synergy)
  }

  /** Instant elemental burst triggered when hero Dashes with a rune equipped. */
  castDash(rune: RuneId, origin: Vector3, yaw: number, targets: readonly CombatTarget[], synergy?: Synergy) {
    if (rune === 'echo') {
      this.launchEchoWave(origin, yaw, synergy, 1.25)
      return
    }
    if (rune === 'lightning') {
      this.lightning(origin, targets, synergy, 3)
      return
    }
    if (rune === 'ice') {
      const radius = effects.ice.radius * 0.95
      this.output.burst(origin, 'ice', radius)
      this.output.shatter(origin, 'ice')
      for (const target of this.inArea(origin, targets, radius)) {
        this.output.hit(target, Math.round(effects.ice.damage * 0.45), 'ice')
        if (!target.health.alive) continue
        this.status(target).chilled = effects.ice.duration
        target.slow?.(effects.ice.slow, effects.ice.duration)
      }
      return
    }
    this.castAreaRune(rune, origin, targets, synergy)
  }

  private launchEchoWave(origin: Vector3, yaw: number, synergy?: Synergy, scale = 1) {
    const dirX = Math.sin(yaw)
    const dirZ = Math.cos(yaw)
    const color = synergy === 'echoFire' ? '#ff9d47'
      : synergy === 'echoRoot' ? '#b8ff75'
      : synergy === 'echoLightning' ? '#b6beff'
      : synergy === 'echoIce' ? '#8ceeff'
      : runes.echo.color
    const start = origin.clone()
    this.output.echoWave(start, yaw, color, scale)
    this.waves.push({
      origin: start,
      pos: start.clone(),
      dirX,
      dirZ,
      traveled: 0,
      maxLength: effects.echo.length,
      width: effects.echo.width * scale,
      damage: Math.round(effects.echo.damage * (scale > 1 ? 1.15 : 1)),
      hitSet: new Set(),
      synergy,
      lightningFired: false,
    })
  }

  private castAreaRune(rune: 'root' | 'fire', origin: Vector3, targets: readonly CombatTarget[], synergy?: Synergy) {
    const config = effects[rune]
    this.output.burst(origin, rune, config.radius)
    if (rune === 'fire') this.output.shatter(origin, 'fire')
    for (const target of this.inArea(origin, targets, config.radius)) {
      this.output.hit(target, config.damage, rune)
      if (!target.health.alive) continue
      const status = this.status(target)
      if (rune === 'root') {
        status.rooted = effects.root.duration
        target.slow?.(effects.root.slow, effects.root.duration)
        // Gently pull smaller mobs inward toward the root burst center respecting world collisions
        const dx = origin.x - target.position.x
        const dz = origin.z - target.position.z
        const dist = Math.hypot(dx, dz)
        if (dist > 0.9 && target.slow) {
          const pull = Math.min(effects.root.pull, dist - 0.8)
          this.output.pull(target, (dx / dist) * pull, (dz / dist) * pull)
        }
      } else {
        if (!status.burnTicks) status.untilTick = effects.fire.tickInterval
        status.burnTicks = effects.fire.ticks
      }
      if (synergy === 'burningRoots' && status.rooted > 0 && status.burnTicks > 0) {
        this.output.hit(target, effects.burningRoots.damage, 'fire')
      }
    }
  }

  private lightning(origin: Vector3, targets: readonly CombatTarget[], synergy?: Synergy, customJumps?: number, exclude?: CombatTarget) {
    const config = effects.lightning
    let point = origin
    let limit = customJumps ?? config.jumps
    const struck = new Set<CombatTarget>()
    if (exclude) struck.add(exclude)
    for (let i = 0; i < limit; i++) {
      let nearest: CombatTarget | undefined
      let distance = config.reach ** 2
      for (const target of targets) {
        if (!target.health.alive || target.targetable === false || struck.has(target)) continue
        const squared = target.position.distanceToSquared(point)
        if (squared > distance) continue
        nearest = target
        distance = squared
      }
      if (!nearest) break
      struck.add(nearest)
      this.output.arc(point, nearest.position)
      const status = this.statuses.get(nearest)
      const detonatePlasma = synergy === 'plasmaBurst' && Boolean(status && status.burnTicks > 0)
      if (detonatePlasma && status) status.burnTicks = 0
      this.output.hit(nearest, config.damage, 'lightning')
      if (synergy === 'stormVines' && status?.rooted && limit === (customJumps ?? config.jumps)) {
        limit += effects.stormVines.jumps
      }
      if (detonatePlasma) {
        const { radius, damage } = effects.plasmaBurst
        this.output.burst(nearest.position, 'lightning', radius)
        this.output.shatter(nearest.position, 'fire')
        for (const target of this.inArea(nearest.position, targets, radius)) this.output.hit(target, damage, 'lightning')
      }
      point = nearest.position
    }
  }

  private status(target: CombatTarget) {
    let status = this.statuses.get(target)
    if (!status) {
      status = { rooted: 0, chilled: 0, burnTicks: 0, untilTick: 0 }
      this.statuses.set(target, status)
    }
    return status
  }

  private inArea(point: Vector3, targets: readonly CombatTarget[], radius: number) {
    return targets.filter(target => target.health.alive && target.targetable !== false && target.position.distanceToSquared(point) <= radius ** 2)
  }
}
