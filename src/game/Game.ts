import { HomeCamp } from '../world/HomeCamp'
import { localize, onLanguageChange, t } from '../i18n'
import { platform, type AdType } from '../platform'
import { AudioSystem } from '../audio/AudioSystem'
import { loadSettings, storeSettings } from '../systems/Settings'
import { Group, OrthographicCamera, Vector3, WebGLRenderer } from 'three'
import { hero, upgradeKeys, upgrades, type Upgrade, type Talent } from '../config/balance'
import { bosses, type BossId } from '../config/bosses'
import { campEnemy, campOffsets, camps } from '../config/camps'
import type { RuneId } from '../config/runes'
import { zones, zoneAt, zonePoint, type Zone } from '../config/zones'
import { SpellVfx } from '../effects/SpellVfx'
import { ImpactVfx } from '../effects/ImpactVfx'
import { SwordSweepVfx } from '../effects/SwordSweepVfx'
import { DashVfx } from '../effects/DashVfx'
import { applyRimLight, configureShadows, GraphicsPipeline } from '../effects/GraphicsPipeline'
import { resizeLook } from '../effects/SceneLook'
import { WorldVitals } from '../effects/WorldVitals'
import { BossController } from '../entities/BossController'
import { Enemy } from '../entities/Enemy'
import { Player } from '../entities/Player'
import { TreantModel } from '../entities/TreantModel'
import { Boss2Model } from '../entities/Boss2Model'
import { StoneBossController } from '../entities/StoneBossController'
import { Boss3Model } from '../entities/Boss3Model'
import { StormBossController } from '../entities/StormBossController'
import { InputManager } from '../input/InputManager'
import { LootSystem, type LootKind } from '../systems/LootSystem'
import { CombatEffects } from '../systems/CombatEffects'
import { ComboSystem } from '../systems/ComboSystem'
import { HuntReadiness } from '../systems/HuntReadiness'
import { Progression } from '../systems/Progression'
import { QuestSystem } from '../systems/QuestSystem'
import { RuneSystem, type CombatTarget } from '../systems/RuneSystem'
import { SaveSystem } from '../systems/SaveSystem'
import { SpawnSystem } from '../systems/SpawnSystem'
import { HUD, type OverlayMode } from '../ui/HUD'
import { World } from '../world/World'
import { CampBuildings } from '../world/CampBuildings'
import { WorldShrines, shrineMeta, type ShrineBuff } from '../world/WorldShrines'
import { activeWeaponTier, campWeapon, totemEliteChanceBonus } from '../config/camp'
import { GuideArrow } from '../effects/GuideArrow'
import { runes, runeIds } from '../config/runes'
import { GlacierRegion } from '../world/GlacierRegion'
import { IceRift, RiftPassage } from '../world/IceRift'
import { glacierExitPos, glacierName, glacierRift, windSlow, type ArenaPerkId } from '../config/glacier'
import { QuestTracker } from '../ui/QuestTracker'
import { masteryLimit, masteryNodes, masteryPrerequisite, masteryPrice, type MasteryKey } from '../config/mastery'

const autosaveInterval = 15
const boostDuration = 180
const reviveShieldDuration = 2.5
const sweepCosine = Math.cos(hero.sweepAngle / 2)
interface Encounter {
  zone: Zone
  camps: (typeof camps)[number][]
  enemies: Enemy[]
  boss?: BossController | StoneBossController | StormBossController
  targets: CombatTarget[]
  removeObstacle?: () => void
}

export class Game {
  private settings = loadSettings()
  private audio = new AudioSystem(this.settings)
  private restarting = false
  private settingsReturn: 'active' | 'paused' = 'active'
  private bossWarning = ''
  private campaign = new World()
  private world = this.campaign
  private campaignHome = new HomeCamp(this.campaign.scene)
  private home = this.campaignHome
  private campBuildings: CampBuildings
  private shrines: WorldShrines
  private activeShrine?: ShrineBuff
  private shrineTimer = 0
  private campaignRift = new IceRift(this.campaign.scene, glacierRift.x, glacierRift.z)
  private glacier?: GlacierRegion
  private glacierExit?: IceRift
  private passage: RiftPassage
  private sceneEffects = new Group()
  private extraAttacks = 0
  private extraDelay = 0
  private comboYaw = 0
  private saves = new SaveSystem()
  private saved = this.saves.load()
  private glacierData = this.saved.glacier
  private campData = this.saved.camp
  private defeated = new Set(this.saved.defeatedBosses)
  private progress = new Progression(this.saved.progress, this.glacierData.mastery, this.campData, () => this.defeated.has('frostYeti'))
  private questTracker: QuestTracker
  private runes = new RuneSystem(this.saved.slots)
  private quests = new QuestSystem(this.saved.quests)
  private hunt = new HuntReadiness(this.saved.hunt)
  private sidebar = document.createElement('div')
  private checkpoint: Zone = zones[0]
  private player = new Player(this.progress.stat('health'))
  private enemies = camps.flatMap(camp => camp.species.map((species, index) => {
    const [dx, dz] = campOffsets[index]
    return new Enemy(campEnemy(camp, species), new Vector3(camp.x + dx, 0, camp.z + dz), camp.id)
  }))
  private encounters = zones.map(zone => this.createEncounter(zone))
  private encounter = this.encounters[zones.indexOf(this.checkpoint)]
  private spawns = new SpawnSystem(this.enemies)
  private campaignLoot = new LootSystem(this.campaign.scene)
  private loot = this.campaignLoot
  private spells = new SpellVfx(this.sceneEffects)
  private impacts = new ImpactVfx(this.sceneEffects)
  private sweep = new SwordSweepVfx(this.sceneEffects)
  private dashVfx = new DashVfx(this.sceneEffects)
  private combo = new ComboSystem()
  private guideArrow = new GuideArrow(this.sceneEffects)
  private vitals: WorldVitals
  private effects = new CombatEffects({
    hit: (target, damage, element) => this.hit(target, damage, element),
    pull: (target, dx, dz) => {
      if (target instanceof Enemy) this.world.move(target.position, dx, dz, 0.43, target.zone)
    },
    burst: (point, element, radius) => this.spells.burst(point, element, radius),
    arc: (from, to) => this.spells.arc(from, to),
    icefall: point => this.spells.icefall(point),
    echoWave: (origin, yaw, color, widthScale) => this.spells.echoWave(origin, yaw, color, widthScale),
    shatter: (point, element) => this.spells.shatter(point, element),
  })
  private camera = new OrthographicCamera(-9, 9, 7, -7, 0.1, 90)
  private renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  private pipeline: GraphicsPipeline
  private hud: HUD
  private input: InputManager
  private mode: OverlayMode = 'active'
  private rewardRune?: RuneId
  private docSuspended = platform.enabled && document.hidden
  private platformPaused = false
  private focusSuspended = this.docSuspended
  private time = 0
  private previous = 0
  private movement = new Vector3()
  private look = new Vector3()
  private cameraOffset = new Vector3(0, 17.5, 12.25)
  private shakeTrauma = 0
  private shakeOffset = new Vector3()
  private runeOrigin = new Vector3()
  private nextSave = autosaveInterval
  private rest = 0
  private collect = (kind: LootKind, amount: number) => this.collectReward(kind, amount)
  private cargoSpace = () => this.progress.stat('capacity') - this.progress.cargo
  private devInvincible = false
  private grantedRunes = new Set(this.saved.grantedRunes ?? [])
  private boostSeconds = this.saved.boostSeconds ?? 0
  private reviveShield = 0
  private droppedCargo = 0
  private adBusy = false

  constructor(private readonly root: HTMLElement) {
    this.pipeline = new GraphicsPipeline(this.renderer, this.campaign.scene, this.camera, this.settings.quality)
    root.prepend(this.renderer.domElement)
    this.vitals = new WorldVitals(this.sceneEffects, root)
    this.campBuildings = new CampBuildings(this.campaign.scene, root, this.campData)
    this.shrines = new WorldShrines(
      this.campaign.scene,
      root,
      (x, z, r) => this.campaign.addObstacle(x, z, r),
      id => void this.refreshShrineWithAd(id),
    )
    this.shrines.restoreCooldowns(this.saved.shrineCooldowns)
    if (this.saved.activeShrine) {
      this.activeShrine = shrineMeta[this.saved.activeShrine.kind]
      this.shrineTimer = this.saved.activeShrine.remaining
    }
    this.campaign.scene.add(this.sceneEffects)
    this.renderer.domElement.setAttribute('aria-label', 'Echo Hunt 3D game view')
    localize(this.renderer.domElement)
    this.hud = new HUD(root, {
      settings: this.settings,
      toggleSettings: () => this.toggleSettings(),
      changeSettings: () => { this.audio.apply(this.settings); this.applyQuality(); this.resize(); return storeSettings(this.settings) },
      resetProgress: () => this.resetProgress(),
      pause: () => this.togglePause(),
      respawn: () => void this.respawnFromDeath(),
      revive: () => void this.reviveWithAd(),
      toggleUpgrades: () => this.toggleUpgrades(),
      toggleRunes: () => this.toggleRunes(),
      dash: () => this.triggerDash(),
      equip: (slot, id) => this.equipRune(slot, id),
      equipReward: (slot, id) => this.equipRewardRune(slot, id),
      buy: key => this.buyUpgrade(key),
      adUpgrade: key => void this.upgradeWithAd(key),
      adBoost: () => void this.activateBoostWithAd(),
      chooseTalent: key => this.chooseTalent(key),
      chooseArenaPerk: id => this.chooseArenaPerk(id),
      toggleMastery: () => this.toggleMastery(),
      buyMastery: key => this.buyMastery(key),
    })
    this.input = new InputManager(root, () => this.togglePause(), () => this.triggerDash())
    this.passage = new RiftPassage(root, () => void this.travelRift())
    this.sidebar.className = 'hunt-sidebar'
    root.append(this.sidebar)
    this.questTracker = new QuestTracker(this.sidebar)
    onLanguageChange(() => {
      this.hud.updateProgress(this.progress, platform.adsEnabled)
      this.hud.updateRunes(this.runeAccess, this.runes.active)
      this.hud.updateGlacier(this.glacierData, this.glacierUnlocked)
      this.hud.updateBoost(this.boostSeconds, platform.adsEnabled)
      this.updateHUD()
      this.updateQuest()
    })
    root.addEventListener('contextmenu', event => event.preventDefault())
    root.addEventListener('dragstart', event => event.preventDefault())
    root.addEventListener('click', event => {
      if (event.target instanceof Element && event.target.closest('button:not(:disabled)')) this.audio.play('click')
    })
    this.world.scene.add(this.player.model.root, ...this.enemies.map(enemy => enemy.model.root))
    // Guarantee a Golden Champion in every Elite Den + one roaming Golden Elite per zone
    for (const camp of camps) {
      if (!('eliteDen' in camp) || !camp.eliteDen) continue
      const leader = this.enemies.find(enemy => enemy.camp === camp.id)
      if (leader) {
        leader.alwaysElite = true
        leader.setElite(true)
      }
    }
    for (const zone of zones) {
      const candidates = this.enemies.filter(enemy => enemy.zone === zone && enemy.camp !== 'brook' && !enemy.alwaysElite)
      if (candidates.length > 0) candidates[Math.floor(candidates.length / 2)].setElite(true)
    }
    applyRimLight(this.player.model.root, '#fff3cf', 0.42, 2.8)
    for (const enemy of this.enemies) applyRimLight(enemy.model.root, '#dceeff', 0.28, 3.0)
    configureShadows(this.world.scene, true, true)
    this.applyQuality()
    this.world.setDefeated(this.defeated)
    this.resize()
    this.hud.updateProgress(this.progress, platform.adsEnabled)
    this.hud.updateRunes(this.runeAccess, this.runes.active)
    this.hud.updateGlacier(this.glacierData, this.glacierUnlocked)
    this.hud.updateBoost(this.boostSeconds, platform.adsEnabled)
    this.campaignRift.root.visible = this.glacierUnlocked
    this.updateQuest()
    this.reportBossProgress()
    platform.loadingStop()
    this.syncWeapon()
    if (this.glacierData.location === 'glacier') this.switchRegion(true)
    this.respawn()
    new ResizeObserver(() => this.resize()).observe(root)
    platform.onPauseChanged(paused => {
      this.platformPaused = paused
      this.syncSuspension(true)
    })
    document.addEventListener('visibilitychange', () => {
      if (platform.enabled) {
        this.docSuspended = document.hidden
        this.syncSuspension(false)
        if (document.hidden) { this.save(); platform.flush?.() }
        return
      }
      if (!document.hidden) return
      if (this.mode === 'active') this.setMode('paused')
      this.save()
    })
    window.addEventListener('blur', () => {
      if (platform.enabled) {
        if (!this.adBusy) {
          this.docSuspended = true
          this.syncSuspension(false)
        }
      } else if (this.mode === 'active') this.setMode('paused')
      this.save()
    })
    const resumeFromFocus = () => {
      if (platform.enabled && !document.hidden && this.docSuspended) {
        this.docSuspended = false
        this.syncSuspension(false)
      }
    }
    window.addEventListener('focus', resumeFromFocus)
    root.addEventListener('pointerdown', resumeFromFocus, { capture: true })
    window.addEventListener('keydown', resumeFromFocus, { capture: true })
    window.addEventListener('pagehide', () => { this.save(); platform.flush?.() })
    this.renderer.setAnimationLoop(now => this.frame(now))
    if (import.meta.env.DEV) {
      void import('../dev/DevTools').then(({ DevTools }) => new DevTools(root, {
        invincible: enabled => {
          this.devInvincible = enabled
          if (enabled) { this.player.health.restore(); if (this.mode === 'dead') this.setMode('active') }
          return enabled ? 'Бессмертие включено.' : 'Бессмертие выключено.'
        },
        gold: amount => this.devGrant('gold', amount),
        xp: amount => this.devGrant('xp', amount),
        rune: (id, slot) => this.devRune(id, slot),
      }))
    }
  }

  private createEncounter(zone: Zone): Encounter {
    const enemies = this.enemies.filter(enemy => enemy.zone === zone)
    const localCamps = camps.filter(camp => camp.zone === zone.id)
    const targets: CombatTarget[] = [...enemies]
    if (this.defeated.has(zone.boss)) return { zone, camps: localCamps, enemies, targets }
    const position = new Vector3(zonePoint(zone, 0, zone.arena).x, 0, zonePoint(zone, 0, zone.arena).z)
    const boss = this.createBoss(zone.boss, position)
    targets.push(boss)
    return { zone, camps: localCamps, enemies, targets, boss, removeObstacle: this.world.addTrackedObstacle(boss.position, 1.05) }
  }

  private createBoss(id: keyof typeof bosses, position: Vector3) {
    if (id === 'ashGolem') {
      const model = new Boss2Model()
      applyRimLight(model.root, '#ffd6a3', 0.46, 2.7)
      return new StoneBossController(model, position, this.world.scene)
    }
    if (id === 'stormLord') {
      const model = new Boss3Model()
      applyRimLight(model.root, '#b8e0ff', 0.50, 2.6)
      return new StormBossController(model, position, this.world.scene)
    }
    const model = new TreantModel()
    applyRimLight(model.root, '#e4ffb8', 0.44, 2.8)
    return new BossController(id, bosses[id], model, position, this.world.scene)
  }

  private get glacierUnlocked() { return zones.every(zone => this.defeated.has(zone.boss)) }
  private get inGlacier() { return this.world !== this.campaign }

  private async travelRift() {
    if (!this.glacierUnlocked || this.mode !== 'active') return
    const returning = this.inGlacier
    const rift = returning ? this.glacierExit : this.campaignRift
    if (!rift || this.player.position.distanceToSquared(rift.root.position) > 3 ** 2) return
    this.setMode('travel')
    this.player.model.animate('idle', false, this.time, 0, -1, false, this.movement.set(0, 0, 0))
    await this.passage.play(this.player.model.root, rift.root.position, returning, () => {
      this.switchRegion(!returning)
      this.respawn(false)
      this.save()
    })
    this.setMode('active')
  }

  private switchRegion(toGlacier: boolean) {
    if (toGlacier && !this.glacier) {
      this.glacier = new GlacierRegion()
      this.glacierExit = new IceRift(this.glacier.world.scene, glacierExitPos.x, glacierExitPos.z)
      configureShadows(this.glacier.world.scene, true, true)
    }
    this.world = toGlacier ? this.glacier!.world : this.campaign
    this.home = toGlacier ? this.glacier!.home : this.campaignHome
    this.loot = toGlacier ? this.glacier!.loot : this.campaignLoot
    this.world.scene.add(this.sceneEffects, this.player.model.root)
    this.pipeline.attachScene(this.world.scene, this.camera)
    this.applyQuality()
    this.glacierData.location = toGlacier ? 'glacier' : 'campaign'
    this.glacierData.visited ||= toGlacier
    if (toGlacier) {
      this.glacier!.startRun()
      this.encounter = { zone: zones[0], camps: [], enemies: this.glacier!.enemies, boss: this.glacier!.boss, targets: this.glacier!.targets }
    } else {
      this.player.health.setMax(this.progress.stat('health'))
      this.checkpoint = zones[0]
      this.encounter = this.encounters[0]
    }
    this.hud.updateWeather(false)
    this.updateQuest()
  }

  private get arenaMods() {
    return this.inGlacier && this.glacier ? this.glacier.modifiers : undefined
  }

  private effectiveMaxHealth() {
    return Math.round(this.progress.stat('health') * (this.arenaMods?.healthMult ?? 1))
  }

  private awardShards(amount: number, point: Vector3) {
    this.glacierData.shards += amount
    this.camera.updateMatrixWorld()
    this.hud.receiveShards(point, this.camera, amount)
    this.hud.updateGlacier(this.glacierData, this.glacierUnlocked)
  }

  private get runeAccess(): ReadonlySet<RuneId> {
    const unlocked = new Set<RuneId>(this.grantedRunes)
    for (const id of runeIds) {
      const req = runes[id].unlock
      if (req === 'altar' ? this.campData.levels.altar >= 1 : this.defeated.has(req)) unlocked.add(id)
    }
    return unlocked
  }

  private get activeTargets() {
    return this.inGlacier ? this.encounter.targets : this.encounters.flatMap(encounter => encounter.targets)
  }

  private get dashColor() {
    return this.runes.primary ? runes[this.runes.primary].color : '#8ff4ff'
  }

  private devGrant(kind: 'gold' | 'xp', amount: number) {
    if (!import.meta.env.DEV) return ''
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) return 'Введите целое число от 1 до 1000000.'
    if (kind === 'gold') this.progress.addGold(amount); else this.grantXp(amount)
    this.hud.updateProgress(this.progress); this.save()
    return `Получено ${amount} ${kind === 'gold' ? 'золота' : 'опыта'}.`
  }

  private devRune(id: RuneId, slot: 0 | 1) {
    if (!import.meta.env.DEV || !runeIds.includes(id) || (slot !== 0 && slot !== 1)) return ''
    this.grantedRunes.add(id)
    this.runes.equip(slot, id, this.runeAccess)
    this.hud.updateRunes(this.runeAccess, this.runes.active); this.save()
    return `Руна выдана и надета в слот ${slot + 1}.`
  }

  private updateZone() {
    if (this.inGlacier) return
    const zone = zoneAt(this.player.position.x, this.player.position.z)
    if (zone === this.encounter.zone) return
    if (this.encounter.boss && this.encounter.boss.health.alive) {
      this.effects.clear(this.encounter.boss)
      this.encounter.boss.reset()
    }
    this.encounter = this.encounters[zones.indexOf(zone)]
    if (this.quests.visit(zone.id)) {
      this.save()
    }
  }

  private frame(now: number) {
    const dt = Math.min(0.05, Math.max(0, (now - (this.previous || now)) / 1000))
    this.previous = now
    if (this.mode === 'active' && !this.focusSuspended) {
      this.sweep.update(dt)
      this.dashVfx.update(dt)
      this.update(dt)
      this.world.animate(dt)
      this.impacts.update(dt)
      this.follow(1 - Math.exp(-8 * dt), dt)
    } else if (this.mode === 'dead') {
      this.player.updateModel(dt, this.time, this.movement)
    }
    if (this.mode === 'active' && !this.focusSuspended && this.progress.talentPoints > 0) this.setMode('talent')
    const rift = this.inGlacier ? this.glacierExit! : this.campaignRift
    rift.root.visible = this.glacierUnlocked
    rift.update(dt)
    this.passage.update(this.mode === 'active' && this.glacierUnlocked && this.player.position.distanceToSquared(rift.root.position) <= 3 ** 2, this.inGlacier)
    if (this.inGlacier) this.glacier!.world.weather(this.mode === 'active' ? dt : 0, this.player.position)
    else this.world.updateAtmosphere(this.encounter.zone, dt, this.look, this.pipeline.config.pixelRatio)
    if (this.mode === 'travel') this.follow(1 - Math.exp(-6 * dt))
    this.world.updateSunShadow(this.look)
    this.hud.updateWeather(this.chilled)
    this.camera.updateMatrixWorld()
    this.campBuildings.setVisible(!this.inGlacier && this.mode === 'active')
    this.campBuildings.update(
      this.mode === 'active' && !this.focusSuspended ? dt : 0,
      this.player.position,
      this.progress.gold + this.progress.cargo,
      this.camera,
      this.root,
      !this.inGlacier && this.mode === 'active' && !this.focusSuspended,
      {
        spendGold: amount => {
          const spent = this.progress.spendGold(amount)
          if (spent > 0) this.hud.updateProgress(this.progress, platform.adsEnabled)
          return spent
        },
        collectVault: (amount, pos) => {
          this.progress.addGold(amount)
          this.audio.play('gold')
          this.hud.deposit(pos, this.camera, amount)
          this.hud.updateProgress(this.progress, platform.adsEnabled)
          this.save()
        },
        onUpgrade: (id, lvl, pos) => {
          if (id === 'forge') this.syncWeapon()
          if (id === 'altar' && lvl === 1) {
            const emptySlot = this.runes.active.indexOf(null)
            if (emptySlot === 0 || emptySlot === 1) this.runes.equip(emptySlot, 'echo', this.runeAccess)
            this.hud.updateRunes(this.runeAccess, this.runes.active)
          }
          this.audio.play('level')
          this.impacts.trigger(pos, this.player.position, true)
          this.addShake(0.36)
          this.hud.updateProgress(this.progress, platform.adsEnabled)
          this.save()
        },
        onCoinTick: () => this.audio.play('gold'),
      },
    )
    this.shrines.setVisible(!this.inGlacier && this.mode === 'active')
    this.shrines.update(
      this.mode === 'active' && !this.focusSuspended ? dt : 0,
      this.player.position,
      this.camera,
      this.root,
      !this.inGlacier && this.mode === 'active' && !this.focusSuspended,
      platform.adsEnabled,
      (buff, pos) => this.activateShrineBuff(buff, pos),
    )
    this.vitals.update(this.camera, this.player, this.inGlacier ? this.glacier!.enemies : this.enemies, this.mode === 'active' && !this.focusSuspended ? dt : 0)
    this.hud.renderPlayer(this.camera, this.player.position, this.mode === 'active' && this.player.health.alive)
    this.pipeline.render(this.world.scene, this.camera)
    this.hud.renderDamage(this.camera, this.mode === 'active' && !this.focusSuspended ? dt : 0)
  }

  private get chilled() {
    return this.inGlacier && this.glacier!.world.gusting && !this.home.contains(this.player.position)
  }

  private get boostMultiplier() { return this.boostSeconds > 0 ? 2 : 1 }

  private update(dt: number) {
    this.time += dt
    if (this.reviveShield > 0) this.reviveShield = Math.max(0, this.reviveShield - dt)
    if (this.boostSeconds > 0) {
      this.boostSeconds = Math.max(0, this.boostSeconds - dt)
      this.hud.updateBoost(this.boostSeconds, platform.adsEnabled)
    }
    if (this.shrineTimer > 0) {
      this.shrineTimer = Math.max(0, this.shrineTimer - dt)
      if (this.shrineTimer === 0) this.activeShrine = undefined
    }
    this.hud.updateShrineBuff(this.activeShrine, this.shrineTimer)

    const movement = this.input.read(this.movement)
    const player = this.player
    const { x, z } = player.position
    const mods = this.arenaMods
    const shrineSpeed = this.activeShrine?.kind === 'vitality' ? 1.30 : 1
    player.move(
      this.world,
      movement,
      dt,
      this.progress.stat('movement') * (mods?.moveSpeedMult ?? 1) * shrineSpeed * (this.chilled ? 1 - windSlow : 1),
    )
    if (player.dashing) this.dashVfx.emitTrail(player.position, player.dashYaw, dt, this.dashColor)
    this.combo.update(dt)
    this.hud.updateDash(player.dashCooldownRatio)
    this.hud.updateCombo(this.combo.count, this.combo.goldMultiplier, this.combo.ratio)
    this.updateZone()
    if (player.position.x !== x || player.position.z !== z) this.audio.play('step')

    // Handle boss defeat before advancing Glacier wave transitions
    if (this.encounter.boss && !this.encounter.boss.health.alive) {
      this.winBoss(this.encounter.boss)
      return
    }

    // Advance Endless Glacier Wave Arena loop
    if (this.inGlacier && this.glacier) {
      const event = this.glacier.update(dt, totemEliteChanceBonus(this.campData.levels.totem))
      this.encounter.enemies = this.glacier.enemies
      this.encounter.boss = this.glacier.boss
      this.encounter.targets = this.glacier.targets
      if (event?.kind === 'waveStarted') {
        this.addShake(event.bossWave ? 0.44 : 0.18)
        this.audio.play(event.bossWave ? 'warning' : 'equip')
        this.updateQuest()
      } else if (event?.kind === 'waveCleared') {
        if (event.wave > this.glacierData.bestWave) this.glacierData.bestWave = event.wave
        this.awardShards(event.shards, this.player.position)
        this.progress.addGold(event.gold)
        this.hud.deposit(this.player.position, this.camera, event.gold)
        this.hud.updateProgress(this.progress, platform.adsEnabled)
        this.player.health.heal(this.player.health.max * 0.35)
        this.audio.play('level')
        this.save()
        this.updateQuest()
        if (event.offerPerk) {
          this.hud.openArenaPerks(event.wave, this.glacier.rollPerks())
          this.setMode('perk')
          return
        }
      } else if (this.glacier.state === 'between') {
        this.updateQuest()
      }
    }

    const { boss } = this.encounter
    const enemies = this.inGlacier ? this.glacier!.enemies : this.enemies
    const targets = this.inGlacier ? this.encounter.targets : this.encounters.flatMap(encounter => encounter.targets)
    const shrineAttackMult = this.activeShrine?.kind === 'fury' ? 1.40 : 1
    const attackInterval = this.progress.stat('speed') / ((mods?.attackSpeedMult ?? 1) * shrineAttackMult)
    const effectiveRange = hero.range * (mods?.reachMult ?? 1)
    this.effects.update(dt, targets)
    this.home.update(dt, this.inGlacier || this.progress.baseUnlocked)

    if (this.progress.cargo > 0 && this.home.contains(player.position)) {
      const deposited = this.progress.deposit()
      this.audio.play('gold')
      this.hud.deposit(player.position, this.camera, deposited)
      this.hud.updateProgress(this.progress)
      this.save()
    }
    const bonusDelay = Math.min(0.085, attackInterval * 0.3)
    if (this.extraAttacks > 0) {
      this.extraDelay -= dt
      if (this.extraDelay <= 0) {
        this.extraAttacks--
        this.extraDelay = bonusDelay
        this.strike(targets, false, this.comboYaw)
      }
    }

    if (player.advanceAttack(dt, attackInterval)) {
      this.comboYaw = player.model.root.rotation.y
      this.strike(targets)
      const roll = Math.random()
      const bonus = roll < this.progress.stat('tripleAttack') ? 2
        : Math.random() < this.progress.stat('doubleAttack') ? 1 : 0
      if (bonus > 0) {
        this.extraAttacks = Math.min(4, this.extraAttacks + bonus)
        this.extraDelay = Math.min(this.extraDelay > 0 ? this.extraDelay : bonusDelay, bonusDelay)
      }
    }
    if (boss && !boss.health.alive) {
      this.winBoss(boss)
      return
    }

    let closest: CombatTarget | undefined
    let rangeSquared = effectiveRange ** 2
    for (const enemy of targets) {
      if (!enemy.health.alive || enemy.targetable === false) continue
      const distance = enemy.position.distanceToSquared(player.position)
      if (distance <= rangeSquared) {
        closest = enemy
        rangeSquared = distance
      }
    }
    const canAttack = closest !== undefined && rangeSquared <= effectiveRange ** 2
    if (player.attack.update(dt, canAttack, attackInterval) && closest) {
      player.startAttack(closest.position)
      this.audio.play('swing')
    }

    for (const enemy of enemies) {
      const damage = enemy.update(this.world, player.position, dt, this.time)
      if (damage > 0) this.hurtPlayer(damage)
      if (!player.health.alive) break
    }
    for (let i = 0; i < enemies.length; i++) {
      for (let j = i + 1; j < enemies.length; j++) enemies[i].separate(enemies[j], this.world, dt)
    }

    if (player.health.alive && boss) {
      const wasActive = boss.active
      const damage = boss.update(player.position, dt, this.time)
      const warning = boss.warningName
      if (warning && warning !== this.bossWarning) this.audio.play('warning')
      this.bossWarning = warning ?? ''
      if (wasActive && !boss.active) this.effects.clear(boss)
      if (damage > 0) this.hurtPlayer(damage)
    }
    this.spells.update(dt)
    if (player.health.alive) {
      player.health.heal(this.progress.stat('regeneration') * dt)
      this.recoverAtCheckpoint(dt)
      const pickupRange = this.progress.stat('pickup') + (this.activeShrine?.kind === 'fortune' ? 2.5 : 0)
      this.loot.update(dt, player.position, pickupRange, this.collect, this.cargoSpace)
      if (!this.inGlacier) {
        this.spawns.update(dt, 0.16 + totemEliteChanceBonus(this.campData.levels.totem))
      }
    }
    player.updateModel(dt, this.time, movement, closest?.health.alive ? closest.position : undefined)
    this.updateHUD()
    if (!player.health.alive) {
      this.droppedCargo = this.progress.dropCargo()
      this.hud.updateProgress(this.progress, platform.adsEnabled)
      this.setMode('dead')
      this.save()
    } else if (this.time >= this.nextSave) {
      this.save()
    }
  }

  private recoverAtCheckpoint(dt: number) {
    const { position, health } = this.player
    const { boss, enemies } = this.encounter
    if ((this.inGlacier || this.progress.baseUnlocked) && this.home.contains(position)) {
      const needsHealing = health.current < health.max
      health.heal(health.max / 3 * dt)
      this.rest = needsHealing && health.current < health.max ? this.rest + dt : 0
      return
    }
    const safe = !boss?.active && health.current < health.max &&
      position.x ** 2 + position.z ** 2 < 1.5 ** 2 &&
      !enemies.some(enemy => enemy.health.alive && enemy.position.distanceToSquared(position) < 6 ** 2)
    this.rest = safe ? this.rest + dt : 0
    if (this.rest >= 2) {
      health.restore()
      this.rest = 0
    }
  }

  private updateHUD() {
    const glacierBoss = this.encounter.boss
    const objective = this.inGlacier
      ? (glacierBoss && !glacierBoss.active ? glacierBoss.position : undefined)
      : this.glacierUnlocked ? this.campaignRift.root.position : undefined
    this.guideArrow.update(this.player.position, objective, this.time)
    const { boss } = this.encounter
    if (boss?.active) {
      this.hud.update({
        name: boss.config.name, health: boss.health.current, max: boss.health.max,
        engaged: true, enraged: boss.enraged, warning: boss.warningName,
      })
      return
    }
    this.hud.update({ name: '', health: 0, max: 1, engaged: false })
  }

  private strike(targets: readonly CombatTarget[], advanceRunes = true, yaw = this.player.model.root.rotation.y) {
    const origin = this.player.position
    const mods = this.arenaMods
    this.sweep.trigger(origin, yaw)
    const forwardX = Math.sin(yaw), forwardZ = Math.cos(yaw)
    const shrineDamageMult = this.activeShrine?.kind === 'fury' ? 1.50 : 1
    const damage = Math.round(this.progress.stat('damage') * (mods?.damageMult ?? 1) * shrineDamageMult)
    const reachSq = (hero.range * (mods?.reachMult ?? 1)) ** 2
    let nearestHit = Infinity
    for (const target of targets) {
      if (!target.health.alive || target.targetable === false) continue
      const dx = target.position.x - origin.x, dz = target.position.z - origin.z
      const distanceSquared = dx * dx + dz * dz
      if (distanceSquared > reachSq) continue
      if (dx * forwardX + dz * forwardZ < Math.sqrt(distanceSquared) * sweepCosine) continue
      if (distanceSquared < nearestHit) {
        nearestHit = distanceSquared
        this.runeOrigin.copy(target.position)
      }
      const critical = Math.random() < (this.progress.stat('criticalChance') + (mods?.critChanceAdd ?? 0))
      const iceBonus = this.defeated.has('frostYeti') && this.effects.isSlowed(target) ? 1.25 : 1
      const criticalBonus = critical ? (this.progress.stat('criticalDamage') + (mods?.critDamageAdd ?? 0)) : 1
      this.hit(target, Math.ceil(damage * iceBonus * criticalBonus), undefined, critical)
    }
    // A sweep advances the rune chain once, regardless of how many enemies it hits.
    if (advanceRunes && nearestHit < Infinity) this.runes.strike(this.runeOrigin, yaw, targets, this.effects)
  }

  private triggerDash() {
    if (this.mode !== 'active' || this.focusSuspended) return
    const dir = this.input.read(this.movement)
    if (!this.player.tryDash(dir, this.arenaMods?.dashCooldownMult ?? 1)) return
    this.dashVfx.burst(this.player.position, this.player.dashYaw, this.dashColor)
    this.runes.dashProc(this.player.position, this.player.dashYaw, this.activeTargets, this.effects)
    this.audio.play('swing')
    this.addShake(0.18)
    this.hud.updateDash(this.player.dashCooldownRatio)
    if (this.encounter.boss && !this.encounter.boss.health.alive) this.winBoss(this.encounter.boss)
  }

  private syncWeapon() {
    const tier = activeWeaponTier(this.campData, this.defeated.has('frostYeti'))
    const weapon = campWeapon(this.campData, this.defeated.has('frostYeti'))
    this.player.model.equipWeapon(tier)
    this.sweep.setWeapon(weapon)
  }

  private addShake(amount: number) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount)
  }

  private hit(target: CombatTarget, amount: number, element?: RuneId, critical = false) {
    if (!target.health.alive || target.targetable === false) return
    const runeMult = this.progress.stat('runeDamage') * (this.arenaMods?.runeDamageMult ?? 1)
    const dealt = target.damage(element ? Math.max(1, Math.round(amount * runeMult)) : amount)
    if (dealt > 0 && target instanceof Enemy) this.vitals.reveal(target)
    if (dealt > 0) this.audio.play((element === 'echo' ? 'swing' : element === 'ice' ? 'root' : element) ?? (target.health.alive ? 'hit' : 'kill'))
    if (element) this.hud.runeDamage(target.position, dealt, element)
    else {
      if (critical) {
        this.hud.criticalDamage(target.position, dealt)
        this.addShake(0.18)
      } else this.hud.damage(target.position, dealt, false)
      this.impacts.trigger(target.position, this.player.position, !target.health.alive)
    }
    if (target instanceof Enemy && !target.health.alive) {
      this.effects.onTargetDefeated(target, this.activeTargets)
      this.combo.registerKill()
      const shrineGoldMult = this.activeShrine?.kind === 'fortune' ? 2 : 1
      const bonusGold = Math.round(target.goldReward * this.combo.goldMultiplier * shrineGoldMult)
      if (target.elite) {
        // Golden Elite jackpot shower!
        const piles = 4
        const burstPos = new Vector3()
        for (let i = 0; i < piles; i++) {
          const angle = (i / piles) * Math.PI * 2
          burstPos.set(target.position.x + Math.cos(angle) * 0.65, 0, target.position.z + Math.sin(angle) * 0.65)
          this.loot.spawn(burstPos, Math.round(target.xpReward / piles), Math.round(bonusGold / piles))
        }
        this.addShake(0.42)
      } else {
        this.loot.spawn(target.position, target.xpReward, bonusGold)
        this.addShake(0.15)
      }
      if (this.inGlacier) {
        const vamp = this.arenaMods?.killHealFrac ?? 0
        if (vamp > 0) this.player.health.heal(this.player.health.max * vamp)
        this.updateQuest()
      } else {
        this.quests.kill(target.zone.id)
        if (target.camp) this.hunt.kill(target.camp)
      }
      this.save()
    }
  }

  private hurtPlayer(damage: number) {
    if (import.meta.env.DEV && this.devInvincible) return
    if (this.reviveShield > 0 || this.player.invulnerable || !this.player.health.alive) return
    const dealt = this.player.damage(damage)
    if (dealt <= 0) return
    this.addShake(0.36)
    this.audio.play('hurt')
    this.hud.damage(this.player.position, dealt, true)
    this.impacts.trigger(this.player.position, this.player.position, false)
    let overlay = document.querySelector<HTMLElement>('#player-hit-flash')
    if (!overlay) {
      overlay = document.createElement('div')
      overlay.id = 'player-hit-flash'
      Object.assign(overlay.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '90' })
      document.querySelector('#game')?.append(overlay)
    }
    for (const animation of overlay.getAnimations()) animation.cancel()
    overlay.animate([
      { boxShadow: 'inset 0 0 65px 14px rgba(175, 45, 31, .16)' },
      { boxShadow: 'inset 0 0 65px 14px rgba(175, 45, 31, 0)' },
    ], { duration: 220, easing: 'ease-out' })
  }

  private winBoss(boss: BossController | StoneBossController | StormBossController) {
    this.addShake(0.68)
    this.extraAttacks = 0
    const bossPos = boss.position.clone()
    const firstTimeYeti = boss.id === 'frostYeti' && !this.defeated.has('frostYeti')
    if (boss instanceof BossController && boss.id === 'frostYeti') boss.dispose()
    else boss.remove()
    this.encounter.boss = undefined
    this.encounter.removeObstacle?.()
    this.encounter.removeObstacle = undefined
    this.defeated.add(boss.id)
    if (boss.id === 'frostYeti') {
      this.glacier!.boss = undefined
      this.syncWeapon()
      this.awardShards(firstTimeYeti ? 40 : 25, bossPos)
    }
    this.world.setDefeated(this.defeated)
    this.loot.spawn(bossPos, 0, boss.config.gold)
    this.grantXp(boss.config.xp * this.boostMultiplier)
    this.hud.updateProgress(this.progress, platform.adsEnabled)
    this.hud.updateRunes(this.runeAccess, this.runes.active)
    this.hud.updateGlacier(this.glacierData, this.glacierUnlocked)
    this.save()
    this.updateHUD()
    if (boss.id !== 'frostYeti' || firstTimeYeti) {
      this.rewardRune = runeIds.find(id => runes[id].unlock === boss.id)
      this.setMode('victory', boss.id)
    }
    this.reportBossProgress()
    platform.bossDefeated()
    this.audio.play('victory')
  }

  private reportBossProgress() {
    platform.reportProgress(Math.round(this.defeated.size / (zones.length + 1) * 100))
  }

  private collectReward(kind: LootKind, amount: number) {
    const multiplier = this.boostMultiplier
    const gained = kind === 'gold' ? this.progress.loadCargo(amount * multiplier) : amount * multiplier
    if (gained === 0) return 0
    const consumed = kind === 'gold' && multiplier > 1 ? Math.min(amount, Math.ceil(gained / multiplier)) : kind === 'gold' ? gained : amount
    this.audio.play(kind)
    if (kind === 'xp') this.grantXp(gained)
    this.hud.reward(this.player.position, gained, kind)
    this.hud.updateProgress(this.progress, platform.adsEnabled)
    this.save()
    return consumed
  }

  private grantXp(amount: number) {
    const previous = { level: this.progress.level, health: this.progress.stat('health'), damage: this.progress.stat('damage') }
    if (this.progress.addXp(amount)) {
      const bonus = this.progress.claimMilestones()
      if (bonus > 0) this.hud.reward(this.player.position, bonus, 'gold')
      this.audio.play('level')
      this.player.health.grow(this.effectiveMaxHealth())
      this.player.health.restore()
      this.hud.levelUp(this.progress, previous)
    }
  }

  private equipRune(slot: 0 | 1, id: RuneId | null) {
    if (this.mode !== 'runes' || !this.runes.equip(slot, id, this.runeAccess)) return
    this.hud.updateRunes(this.runeAccess, this.runes.active)
    this.audio.play('equip')
    this.save()
  }

  private equipRewardRune(slot: 0 | 1, id: RuneId) {
    if (this.mode !== 'victory' || id !== this.rewardRune || !this.runeAccess.has(id)) return
    // A rune granted by the dev panel may already occupy the selected slot.
    if (this.runes.active[slot] !== id && !this.runes.equip(slot, id, this.runeAccess)) return
    this.rewardRune = undefined
    this.hud.updateRunes(this.runeAccess, this.runes.active)
    this.save()
    this.setMode('active')
    this.audio.play('equip')
  }

  private buyUpgrade(key: Upgrade) {
    if (this.mode !== 'upgrades' || !this.progress.buy(key)) return
    this.audio.play('buy')
    if (key === 'health') this.player.health.grow(this.effectiveMaxHealth())
    this.hud.updateProgress(this.progress, platform.adsEnabled)
    this.updateHUD()
    this.save()
  }

  private async runAd(type: AdType, onComplete: () => void, onUnavailable: () => void) {
    if (this.adBusy) return
    this.adBusy = true
    this.setMode('ad')
    try {
      const result = await platform.requestAd(type)
      if (platform.enabled && !document.hidden) {
        this.docSuspended = false
        this.syncSuspension(false)
        try { window.focus() } catch { /* ignore cross-origin focus error */ }
      }
      if (result === 'completed') onComplete()
      else onUnavailable()
    } finally {
      this.adBusy = false
    }
  }

  private async respawnFromDeath() {
    if (this.mode !== 'dead' || this.adBusy) return
    if (!platform.adsEnabled) {
      this.respawn()
      return
    }
    await this.runAd('midgame', () => this.respawn(), () => this.respawn())
  }

  private async reviveWithAd() {
    if (this.mode !== 'dead' || this.adBusy || !platform.adsEnabled) return
    await this.runAd('rewarded', () => this.reviveInPlace(), () => {
      this.setMode('dead')
      this.hud.showAdError()
    })
  }

  private reviveInPlace() {
    this.rest = 0
    this.extraAttacks = 0
    this.reviveShield = reviveShieldDuration
    if (this.droppedCargo > 0) {
      this.progress.loadCargo(this.droppedCargo)
      this.droppedCargo = 0
      this.hud.updateProgress(this.progress, platform.adsEnabled)
    }
    this.player.revive()
    this.impacts.clear()
    this.sweep.clear()
    this.hud.clearDamage()
    this.setMode('active')
    this.audio.play('level')
    this.updateHUD()
    this.save()
  }

  private async upgradeWithAd(key: Upgrade) {
    if (this.mode !== 'upgrades' || this.adBusy || !platform.adsEnabled) return
    if (this.progress.rank(key) >= upgrades[key].limit || this.progress.gold >= this.progress.price(key)) return
    await this.runAd('rewarded', () => {
      if (this.progress.grantUpgrade(key)) {
        this.audio.play('buy')
        if (key === 'health') this.player.health.grow(this.effectiveMaxHealth())
        this.hud.updateProgress(this.progress, platform.adsEnabled)
        this.updateHUD()
        this.save()
      }
      this.setMode('upgrades')
    }, () => {
      this.setMode('upgrades')
      this.hud.showAdError()
    })
  }

  private activateShrineBuff(buff: ShrineBuff, position: Vector3) {
    this.activeShrine = buff
    this.shrineTimer = buff.duration
    if (buff.kind === 'vitality') this.player.health.restore()
    this.audio.play('level')
    this.impacts.trigger(position, this.player.position, true)
    this.addShake(0.32)
    this.hud.updateShrineBuff(this.activeShrine, this.shrineTimer)
    this.save()
  }

  private async refreshShrineWithAd(shrineId: string) {
    if (this.mode !== 'active' || this.adBusy || !platform.adsEnabled) return
    await this.runAd('rewarded', () => {
      const activated = this.shrines.instantActivate(shrineId)
      this.setMode('active')
      if (activated) this.activateShrineBuff(activated.buff, activated.position)
    }, () => {
      this.setMode('active')
      this.hud.showAdError()
    })
  }

  private async activateBoostWithAd() {
    if (this.mode !== 'active' || this.adBusy || !platform.adsEnabled || this.boostSeconds > 0) return
    await this.runAd('rewarded', () => {
      this.boostSeconds = boostDuration
      this.hud.updateBoost(this.boostSeconds, platform.adsEnabled)
      this.audio.play('equip')
      this.save()
      this.setMode('active')
    }, () => {
      this.setMode('active')
      this.hud.showAdError()
    })
  }

  private chooseTalent(key: Talent) {
    if (this.mode !== 'talent' || !this.progress.chooseTalent(key)) return
    this.player.health.grow(this.effectiveMaxHealth())
    this.audio.play('buy')
    this.hud.updateProgress(this.progress)
    this.updateHUD()
    this.save()
    if (!this.progress.talentPoints) this.setMode('active')
  }

  private chooseArenaPerk(id: ArenaPerkId) {
    if (this.mode !== 'perk' || !this.glacier) return
    this.glacier.choosePerk(id)
    if (id === 'frostBulwark') {
      this.player.health.setMax(Math.round(this.progress.stat('health') * this.glacier.modifiers.healthMult))
    }
    this.audio.play('equip')
    this.setMode('active')
  }

  private toggleMastery() {
    if (this.mode === 'mastery') this.setMode('active')
    else if (this.mode === 'active' && this.glacierUnlocked) this.setMode('mastery')
  }

  private buyMastery(key: MasteryKey) {
    if (this.mode !== 'mastery' || !this.glacierUnlocked) return
    const node = masteryNodes.find(item => item.stat === key)
    if (!node) return
    const rank = this.glacierData.mastery[key] ?? 0
    const previous = masteryPrerequisite(key)
    const price = masteryPrice(node, rank)
    if (rank >= masteryLimit || this.glacierData.shards < price || (previous && !this.glacierData.mastery[previous.stat])) return
    this.glacierData.shards -= price
    this.glacierData.mastery[key] = rank + 1
    this.player.health.grow(this.effectiveMaxHealth())
    this.hud.updateGlacier(this.glacierData, this.glacierUnlocked)
    this.hud.updateProgress(this.progress)
    this.audio.play('buy')
    this.save()
  }

  private save() {
    if (this.restarting) return
    this.updateQuest()
    this.hud.setSaveAvailable(this.saves.write({
      progress: this.progress.snapshot(), defeatedBosses: [...this.defeated], slots: this.runes.active, quests: this.quests.data,
      hunt: this.hunt.record,
      glacier: this.glacierData, camp: this.campData, grantedRunes: [...this.grantedRunes],
      boostSeconds: Math.ceil(this.boostSeconds),
      shrineCooldowns: this.shrines.getCooldowns(),
      activeShrine: this.activeShrine && this.shrineTimer > 0.5
        ? { kind: this.activeShrine.kind, remaining: Math.ceil(this.shrineTimer) }
        : undefined,
    }))
    this.nextSave = this.time + autosaveInterval
  }

  private updateQuest() {
    this.quests.update({
      level: this.progress.level, upgrades: upgradeKeys.reduce((total, key) => total + this.progress.rank(key), 0),
      defeated: this.defeated, slots: this.runes.active,
    })
    if (!this.glacierUnlocked) {
      this.questTracker.updateBossGoals(
        'Location Bosses',
        zones.map(zone => ({ name: bosses[zone.boss].name, defeated: this.defeated.has(zone.boss) })),
      )
    } else if (!this.inGlacier) {
      const sub = this.glacierData.bestWave > 0
        ? t`Endless Wave Arena · Best: Wave ${this.glacierData.bestWave}`
        : 'Jump into the rift near the camp'
      this.questTracker.update(glacierName, sub, this.glacierData.bestWave, Math.max(5, this.glacierData.bestWave), true)
    } else if (this.glacier) {
      const wave = Math.max(1, this.glacier.wave)
      const best = Math.max(this.glacierData.bestWave, this.glacier.wave)
      const header = this.glacier.bossWave && this.glacier.state === 'fighting'
        ? t`BOSS WAVE ${wave}!`
        : t`Glacier Arena · Wave ${this.glacier.state === 'between' ? this.glacier.wave + 1 : wave}`
      if (this.glacier.state === 'between') {
        const secs = Math.max(1, Math.ceil(this.glacier.countdown))
        this.questTracker.update(header, t`Next wave in ${secs}s · Best: ${best}`, 0, 1, true)
      } else {
        const left = this.glacier.remainingCount
        const total = Math.max(1, this.glacier.waveTotal)
        this.questTracker.update(header, t`Enemies left: ${left} · Best: ${best}`, total - left, total, true)
      }
    }
  }

  private applyQuality() {
    this.pipeline.applyQuality(this.settings.quality)
    const { shadows, shadowMapSize, tier } = this.pipeline.config
    this.campaign.setShadowConfig(shadows, shadowMapSize, tier !== 'low')
    this.glacier?.world.setShadowConfig(shadows, shadowMapSize, tier !== 'low')
  }

  private resize() {
    const width = Math.max(1, this.root.clientWidth)
    const height = Math.max(1, this.root.clientHeight)
    const aspect = width / height
    const halfHeight = Math.max(7.35, 5.2 / aspect)
    this.camera.left = -halfHeight * aspect
    this.camera.right = halfHeight * aspect
    this.camera.top = halfHeight
    this.camera.bottom = -halfHeight
    this.camera.updateProjectionMatrix()
    this.pipeline.resize(width, height)
    resizeLook(width, height)
  }

  private follow(blend: number, dt = 0) {
    this.look.lerp(this.player.position, blend)
    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.6)
      const mag = this.shakeTrauma * this.shakeTrauma * 0.42
      this.shakeOffset.set(
        Math.sin(this.time * 47.3) * mag,
        Math.cos(this.time * 39.1) * mag * 0.5,
        Math.sin(this.time * 53.7 + 1.7) * mag,
      )
    } else {
      this.shakeOffset.set(0, 0, 0)
    }
    this.camera.position.copy(this.look).add(this.cameraOffset).add(this.shakeOffset)
    this.camera.lookAt(this.look.x + this.shakeOffset.x * 0.6, this.look.y, this.look.z + this.shakeOffset.z * 0.6)
  }

  private togglePause() {
    if (this.mode === 'victory' || this.mode === 'talent' || this.mode === 'perk' || this.mode === 'travel' || this.mode === 'ad') return
    if (this.mode === 'mastery') { this.toggleMastery(); return }
    if (this.mode === 'settings') this.toggleSettings()
    else if (this.mode === 'upgrades') this.toggleUpgrades()
    else if (this.mode === 'runes') this.toggleRunes()
    else if (this.mode !== 'dead') this.setMode(this.mode === 'active' ? 'paused' : 'active')
  }

  private toggleUpgrades() {
    if (this.mode === 'active') this.setMode('upgrades')
    else if (this.mode === 'upgrades') this.setMode('active')
  }

  private toggleRunes() {
    if (this.mode === 'active') this.setMode('runes')
    else if (this.mode === 'runes') this.setMode('active')
  }

  private toggleSettings() {
    if (this.mode === 'settings') this.setMode(this.settingsReturn)
    else if (this.mode === 'active' || this.mode === 'paused') {
      this.settingsReturn = this.mode
      this.setMode('settings')
      this.save()
    }
  }

  private resetProgress() {
    if (this.mode !== 'settings' || !this.saves.reset()) return false
    this.restarting = true
    this.audio.stop()
    const pending = platform.flush?.()
    if (pending && typeof (pending as Promise<void>).then === 'function') {
      void Promise.race([pending, new Promise<void>(resolve => setTimeout(resolve, 2000))])
        .finally(() => window.location.reload())
    } else {
      window.location.reload()
    }
    return true
  }

  private setMode(mode: OverlayMode, victory?: BossId) {
    if (mode === 'active' && this.progress.talentPoints > 0) mode = 'talent'
    this.sidebar.hidden = mode !== 'active'
    this.passage.update(false, this.inGlacier)
    this.mode = mode
    if (mode !== 'active') {
      this.guideArrow.root.visible = false
    }
    this.audio.stop()
    if (mode === 'dead') this.audio.play('death')
    this.input.setActive(mode === 'active' && !this.focusSuspended)
    this.hud.showOverlay(mode, victory, mode === 'dead' ? this.droppedCargo : 0)
    platform.setGameplay(mode === 'active' && !this.focusSuspended)
  }

  private syncSuspension(fromPlatform: boolean) {
    const suspended = this.docSuspended || this.platformPaused
    if (this.focusSuspended !== suspended) {
      this.focusSuspended = suspended
      this.audio.setSuspended(suspended)
      this.input.setActive(this.mode === 'active' && !suspended)
    }
    // CrazyGames handles focus telemetry itself; Yandex uses explicit game_api_pause / GameplayAPI.
    if (fromPlatform || platform.id === 'yandex') {
      platform.setGameplay(this.mode === 'active' && !suspended)
    }
  }

  private respawn(reveal = true) {
    this.rest = 0
    this.extraAttacks = 0
    this.reviveShield = 0
    this.droppedCargo = 0
    this.player.health.setMax(this.progress.stat('health'))
    this.player.reset(this.inGlacier ? 8.5 : this.progress.baseUnlocked ? 0 : 8)
    if (this.inGlacier && this.glacier) {
      this.glacier.startRun()
      this.encounter = { zone: zones[0], camps: [], enemies: this.glacier.enemies, boss: this.glacier.boss, targets: this.glacier.targets }
    } else {
      this.encounter = this.encounters[zones.indexOf(this.checkpoint)]
      for (const enemy of this.enemies) {
        if (enemy.health.alive) enemy.reset()
      }
      for (const encounter of this.encounters) encounter.boss?.reset()
    }
    this.runes.resetChain()
    this.effects.clear()
    this.spells.clear()
    this.impacts.clear()
    this.sweep.clear()
    this.dashVfx.clear()
    this.combo.reset()
    this.shakeTrauma = 0
    this.hud.updateDash(0)
    this.hud.updateCombo(0, 1, 0)
    this.vitals.clear()
    this.hud.clearDamage()
    this.follow(1)
    if (reveal) this.setMode('active')
    this.updateHUD()
  }
}
