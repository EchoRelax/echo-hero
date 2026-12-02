import { t, localize, getLanguage } from '../i18n'
import { Camera, Vector3 } from 'three'
import { upgradeKeys, upgrades, progressionBalance, type Upgrade, type Talent } from '../config/balance'
import type { BossId } from '../config/bosses'
import { runes, type RuneId, type RuneSlots } from '../config/runes'
import type { LootKind } from '../systems/LootSystem'
import type { Progression } from '../systems/Progression'
import { SettingsMenu } from './SettingsMenu'
import type { Settings } from '../systems/Settings'
import { UpgradesMenu } from './UpgradesMenu'
import { runeIcons, RuneMenu } from './RuneMenu'
import { RuneReward } from './RuneReward'
import { GoldTransfer } from './GoldTransfer'
import { TalentChoices } from './TalentChoices'
import { ArenaPerkModal } from './ArenaPerkModal'
import { MasteryMenu } from './MasteryMenu'
import type { GlacierProgress } from '../systems/GlacierProgress'
import type { ArenaPerkDefinition, ArenaPerkId } from '../config/glacier'
import type { MasteryKey } from '../config/mastery'
import type { ShrineBuff } from '../world/WorldShrines'
import './endgame-ui.css'

import { adIcon, coinIcon, criticalDamageIcon, dashIcon, emptyRuneIcon, lockIcon, upgradeIcon, settingsIcon, pauseIcon, iceIcon } from './CartoonIcons'
import { windSlow } from '../config/glacier'
import { platform } from '../platform'
const compactNumbers = {
  en: new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }),
  ru: new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 }),
}

export type OverlayMode = 'active' | 'paused' | 'dead' | 'upgrades' | 'runes' | 'victory' | 'settings' | 'talent' | 'perk' | 'mastery' | 'travel' | 'ad'

interface DamageLabel {
  element: HTMLSpanElement
  point: Vector3
  life: number
}

export class HUD {
  private settingsMenu: SettingsMenu
  private pauseSettings: HTMLButtonElement
  private cargoBar: HTMLProgressElement
  private cargoLabel: HTMLElement
  private cargoHint: HTMLElement
  private cargo: HTMLElement
  private goldTransfer: GoldTransfer
  private enemyBar: HTMLProgressElement
  private enemyValue: HTMLElement
  private enemyPlate: HTMLElement
  private enemyName: HTMLElement
  private warning: HTMLElement
  private slots: HTMLElement[]
  private xpTrack: HTMLElement
  private xpFill: HTMLElement
  private xpValue: HTMLElement
  private lastXpLevel = 0
  private lastXpAmount = -1
  private xpPulseTimer = 0
  private level: HTMLElement
  private gold: HTMLElement
  private bankGold = 0
  private pendingGold = 0
  private saveStatus: HTMLElement
  private overlay: HTMLElement
  private title: HTMLElement
  private message: HTMLElement
  private overlayAction: HTMLButtonElement
  private adRevive: HTMLButtonElement
  private adBoost: HTMLButtonElement
  private adFreeBanner: HTMLButtonElement
  private freeUpgradeBadge: HTMLElement
  private lastFreeBannerKey = ''
  private adScrim: HTMLElement
  private adNotice: HTMLElement
  private adNoticeUntil = 0
  private lastBoostKey = ''
  private upgradesButton: HTMLButtonElement
  private masteryButton: HTMLButtonElement
  private dashButton: HTMLButtonElement
  private dashCooldownFill: HTMLElement
  private comboBadge: HTMLElement
  private comboCount: HTMLElement
  private comboBonus: HTMLElement
  private comboBar: HTMLElement
  private lastComboKey = ''
  private shrineBuffPill: HTMLElement
  private lastShrineKey = ''
  private shardWallet: HTMLElement
  private frostBadge: HTMLElement
  private shardCount: HTMLElement
  private shardTransfer: GoldTransfer
  private bankShards = 0
  private pendingShards = 0
  private talentChoices: TalentChoices
  private arenaPerkModal: ArenaPerkModal
  private masteryMenu: MasteryMenu
  private levelNotice = document.createElement('aside')
  private noticeUntil = 0
  private pauseButton: HTMLButtonElement
  private upgradesMenu: UpgradesMenu
  private runeMenu: RuneMenu
  private runeReward: RuneReward
  private runesButtons: HTMLButtonElement[]
  private lastRuneButton = 0
  private background: HTMLElement[]
  private labels: DamageLabel[]
  private labelIndex = 0
  private projected = new Vector3()

  constructor(private readonly root: HTMLElement, actions: {
    settings: Settings
    toggleSettings: () => void
    changeSettings: () => boolean
    resetProgress: () => boolean
    pause: () => void
    respawn: () => void
    revive: () => void
    toggleUpgrades: () => void
    toggleRunes: () => void
    dash: () => void
    equip: (slot: 0 | 1, id: RuneId | null) => void
    equipReward: (slot: 0 | 1, id: RuneId) => void
    buy: (key: Upgrade) => void
    adFreeUpgrade: () => void
    adBoost: () => void
    chooseTalent: (key: Talent) => void
    chooseArenaPerk: (id: ArenaPerkId) => void
    toggleMastery: () => void
    buyMastery: (key: MasteryKey) => void
  }) {
    const ui = document.createElement('div')
    ui.className = 'hud'
    ui.innerHTML = `
      <header class="top">
        <div class="status-cluster">
          <div class="progression">
            <div class="level-medal"><span>LVL</span><strong class="level"></strong></div>
            <div class="xp-track" role="progressbar" aria-label="Level experience" aria-valuemin="0"><div class="xp-bar-bg"><div class="xp-fill"></div></div><strong class="xp-value"></strong></div>
            <div class="frost-status" role="status" hidden>${iceIcon}<span></span></div>
          </div>
          <div class="resources">
            <div class="wallet" aria-label="Banked gold" title="Banked gold · Spend on upgrades">${coinIcon}<strong></strong></div>
            <div class="shard-wallet" aria-label="Glacier shards" title="Glacier shards">${emptyRuneIcon}<strong>0</strong></div>
          </div>
        </div>
        <div class="top-actions">
          <button class="ad-boost" type="button" hidden></button>
          <button class="open-settings icon-button" type="button" aria-label="Settings" title="Settings">${settingsIcon}</button>
          <button class="pause icon-button" type="button" aria-label="Pause" title="Pause (Esc)">${pauseIcon}</button>
        </div>
        <aside class="combo-badge" role="status" aria-live="off" hidden>
          <div class="combo-head"><strong class="combo-count">×2</strong><span class="combo-bonus"></span></div>
          <div class="combo-timer"><div class="combo-timer-fill"></div></div>
        </aside>
        <aside class="shrine-buff-pill" role="status" aria-live="off" hidden></aside>
      </header>
      <div class="encounter">
        <div class="enemy plate" hidden>
          <div class="meter-header"><span class="enemy-name"></span><strong class="enemy-value"></strong></div>
          <progress aria-label="Enemy health"></progress>
        </div>
        <p class="boss-warning" role="status" hidden></p>
      </div>
      <footer class="bottom">
        <span class="save-status" role="status" hidden>Saving unavailable</span>
        <div class="bottom-actions" role="group" aria-label="Runes and upgrades">
          <button class="open-runes action-tile" type="button" aria-label="Rune slot 1, empty" title="Rune slot 1"><span class="rune-slot">${emptyRuneIcon}</span><span class="tile-badge" aria-hidden="true">1</span></button>
          <button class="open-runes action-tile" type="button" aria-label="Rune slot 2, empty" title="Rune slot 2"><span class="rune-slot">${emptyRuneIcon}</span><span class="tile-badge" aria-hidden="true">2</span></button>
          <span class="action-divider" aria-hidden="true"></span>
          <button class="open-upgrades action-tile" type="button" aria-label="Upgrades" title="Upgrades">${upgradeIcon}<span class="tile-badge free-badge" aria-hidden="true" hidden>1</span></button>
          <button class="open-mastery action-tile locked" type="button" disabled aria-label="Glacier Mastery" title="Defeat the three bosses to unlock Glacier Mastery">${emptyRuneIcon}<span class="tile-lock" aria-hidden="true">${lockIcon}</span></button>
          <span class="action-divider" aria-hidden="true"></span>
          <button class="dash-tile action-tile" type="button" aria-label="Dash" title="Dash (Space)">${dashIcon}<span class="dash-cd" aria-hidden="true"></span><span class="tile-badge dash-key" aria-hidden="true">Space</span></button>
        </div>
      </footer>
      <button class="ad-free-upgrade-banner" type="button" hidden></button>
      <div class="feedback" aria-hidden="true"></div>
      <div class="cargo" title="Carried coins · Deposit at your camp" hidden><strong class="cargo-value"></strong><progress aria-label="Coins carried"></progress><span class="cargo-hint" hidden></span></div>
      <section class="overlay" role="dialog" aria-modal="true" aria-labelledby="overlay-title" hidden>
        <div class="panel">
          <h2 id="overlay-title"></h2><p></p><button class="ad-revive" type="button" hidden></button><button class="overlay-action" type="button"></button><button class="pause-settings" type="button">Settings</button>
        </div>
      </section>
      <div class="ad-scrim" role="status" aria-live="polite" hidden><div class="ad-scrim-card"></div></div>
      <aside class="ad-notice" role="status" aria-live="polite" hidden></aside>`
    localize(ui)
    root.append(ui)

    this.cargoBar = ui.querySelector('.cargo progress')!
    this.cargo = ui.querySelector('.cargo')!
    this.cargoLabel = ui.querySelector('.cargo-value')!
    this.cargoHint = ui.querySelector('.cargo-hint')!
    this.enemyBar = ui.querySelector<HTMLProgressElement>('.enemy progress')!
    this.enemyValue = ui.querySelector('.enemy-value')!
    this.enemyPlate = ui.querySelector('.enemy')!
    this.enemyName = ui.querySelector('.enemy-name')!
    this.warning = ui.querySelector('.boss-warning')!
    this.slots = Array.from(ui.querySelectorAll('.rune-slot'))
    this.xpTrack = ui.querySelector('.xp-track')!
    this.xpFill = ui.querySelector('.xp-fill')!
    this.xpValue = ui.querySelector('.xp-value')!
    this.level = ui.querySelector('.level')!
    this.gold = ui.querySelector('.wallet strong')!
    this.goldTransfer = new GoldTransfer(ui, this.gold.parentElement!)
    this.shardWallet = ui.querySelector('.shard-wallet')!
    this.frostBadge = ui.querySelector('.frost-status')!
    this.shardCount = this.shardWallet.querySelector('strong')!
    this.shardTransfer = new GoldTransfer(ui, this.shardWallet, emptyRuneIcon, 'flying-shard')
    this.saveStatus = ui.querySelector('.save-status')!
    this.overlay = ui.querySelector('.overlay')!
    this.title = ui.querySelector('#overlay-title')!
    this.message = this.overlay.querySelector('p')!
    this.adRevive = this.overlay.querySelector('.ad-revive')!
    this.overlayAction = this.overlay.querySelector('.overlay-action')!
    this.adBoost = ui.querySelector('.ad-boost')!
    this.adFreeBanner = ui.querySelector('.ad-free-upgrade-banner')!
    this.adScrim = ui.querySelector('.ad-scrim')!
    this.adNotice = ui.querySelector('.ad-notice')!
    this.background = Array.from(ui.querySelectorAll('.top, .encounter, .bottom, .cargo, .ad-free-upgrade-banner'))
    this.upgradesButton = ui.querySelector('.open-upgrades')!
    this.freeUpgradeBadge = this.upgradesButton.querySelector('.free-badge')!
    this.masteryButton = ui.querySelector('.open-mastery')!
    this.dashButton = ui.querySelector('.dash-tile')!
    this.dashCooldownFill = this.dashButton.querySelector('.dash-cd')!
    this.comboBadge = ui.querySelector('.combo-badge')!
    this.comboCount = this.comboBadge.querySelector('.combo-count')!
    this.comboBonus = this.comboBadge.querySelector('.combo-bonus')!
    this.comboBar = this.comboBadge.querySelector('.combo-timer-fill')!
    this.shrineBuffPill = ui.querySelector('.shrine-buff-pill')!
    this.pauseButton = ui.querySelector('.pause')!
    this.runesButtons = Array.from(ui.querySelectorAll<HTMLButtonElement>('.open-runes'))
    this.upgradesButton.addEventListener('click', actions.toggleUpgrades)
    this.masteryButton.addEventListener('click', actions.toggleMastery)
    this.dashButton.addEventListener('pointerdown', event => { event.preventDefault(); actions.dash() })
    this.dashButton.addEventListener('click', event => { if (event.detail === 0) actions.dash() })
    this.pauseButton.addEventListener('click', actions.pause)
    this.adBoost.addEventListener('click', actions.adBoost)
    this.adFreeBanner.addEventListener('click', actions.adFreeUpgrade)
    this.adRevive.addEventListener('click', actions.revive)
    this.runesButtons.forEach((button, index) => button.addEventListener('click', () => {
      this.lastRuneButton = index
      actions.toggleRunes()
    }))
    this.overlayAction.addEventListener('click', () => {
      if (this.overlay.dataset.mode === 'paused') actions.pause()
      else actions.respawn()
    })
    this.pauseSettings = ui.querySelector('.pause-settings')!
    this.pauseSettings.addEventListener('click', actions.toggleSettings)
    ui.querySelector('.open-settings')!.addEventListener('click', actions.toggleSettings)
    this.settingsMenu = new SettingsMenu(ui, actions.settings, { close: actions.toggleSettings, change: actions.changeSettings, reset: actions.resetProgress })
    this.upgradesMenu = new UpgradesMenu(ui, actions.toggleUpgrades, actions.buy)
    this.talentChoices = new TalentChoices(ui, actions.chooseTalent)
    this.arenaPerkModal = new ArenaPerkModal(ui, actions.chooseArenaPerk)
    this.masteryMenu = new MasteryMenu(ui, actions.toggleMastery, actions.buyMastery)
    this.runeMenu = new RuneMenu(ui, actions.toggleRunes, actions.equip)
    this.runeReward = new RuneReward(ui, actions.equipReward)
    this.levelNotice.className = 'level-notice'
    this.levelNotice.hidden = true
    this.levelNotice.setAttribute('role', 'status')
    this.levelNotice.setAttribute('aria-live', 'polite')
    ui.append(this.levelNotice)

    const feedback = ui.querySelector('.feedback')!
    this.labels = Array.from({ length: 10 }, () => {
      const element = document.createElement('span')
      element.hidden = true
      feedback.append(element)
      return { element, point: new Vector3(), life: 0 }
    })
  }

  update(enemy: { name: string; health: number; max: number; engaged: boolean; enraged?: boolean; warning?: string }) {
    this.updateMeter(this.enemyBar, this.enemyValue, enemy.health, enemy.max)
    this.enemyPlate.hidden = !enemy.engaged || enemy.health === 0
    if (this.enemyName.textContent !== t(enemy.name)) {
      this.enemyName.textContent = t(enemy.name)
      this.enemyBar.setAttribute('aria-label', t`${enemy.name} health`)
    }
    const warning = enemy.warning ?? (enemy.enraged ? t("Enraged") : '')
    if (this.warning.textContent !== t(warning)) this.warning.textContent = t(warning)
    this.warning.hidden = !warning
  }

  updateRunes(unlocked: ReadonlySet<RuneId>, slots: RuneSlots) {
    this.runeMenu.update(unlocked, slots)
    this.runeReward.updateSlots(slots)
    slots.forEach((id, index) => {
      this.slots[index].dataset.rune = id ?? 'empty'
      this.slots[index].innerHTML = id ? runeIcons[id] : emptyRuneIcon
      const button = this.runesButtons[index]
      button.dataset.rune = id ?? 'empty'
      button.classList.toggle('attuned', !!id)
      button.setAttribute('aria-label', t`Rune slot ${index + 1}: ${id ? runes[id].name : t("empty")}`)
      button.title = id ? t(runes[id].name) : t`Empty rune slot ${index + 1}`
      this.slots[index].style.color = id ? runes[id].color : ''
      this.slots[index].title = id ? t(runes[id].name) : t`Empty slot ${index + 1}`
    })
  }

  updateProgress(progress: Progression, freeUpgrades = 0, adsEnabled = platform.adsEnabled) {
    const upgradeLabel = t('Upgrades')
    this.upgradesButton.title = upgradeLabel
    this.upgradesButton.setAttribute('aria-label', upgradeLabel)
    this.freeUpgradeBadge.hidden = freeUpgrades <= 0
    if (freeUpgrades > 0) this.freeUpgradeBadge.textContent = String(freeUpgrades)
    this.level.textContent = String(progress.level)
    this.bankGold = progress.gold
    this.renderGold()
    this.gold.parentElement!.setAttribute('aria-label', t`${progress.gold} banked gold`)
    this.gold.parentElement!.title = t`${progress.gold} banked gold · Spend on upgrades`
    this.updateXpBar(progress.level, progress.xp, progress.nextLevel)
    this.upgradesMenu.update(progress, freeUpgrades)
    this.talentChoices.update(progress)
    this.updateMeter(this.cargoBar, this.cargoLabel, progress.cargo, progress.stat('capacity'))
    this.cargo.classList.toggle('full', progress.cargo >= progress.stat('capacity'))
    this.cargo.setAttribute('aria-label', t`Carried coins: ${progress.cargo} / ${progress.stat('capacity')}`)
    this.cargoHint.textContent = progress.cargo >= progress.stat('capacity') ? t("Cargo full · Return to your camp") : progress.baseUnlocked ? t("Deposit at your camp to spend coins") : t("Collect your first coin to unlock camp")
    const hasUpgradeRoom = upgradeKeys.some(key => progress.rank(key) < upgrades[key].limit)
    const showBanner = hasUpgradeRoom && (adsEnabled || freeUpgrades > 0)
    this.adFreeBanner.hidden = !showBanner
    if (showBanner) {
      const ready = freeUpgrades > 0
      const key = `${ready ? freeUpgrades : 'ad'}:${getLanguage()}`
      if (key !== this.lastFreeBannerKey) {
        this.lastFreeBannerKey = key
        this.adFreeBanner.classList.toggle('ready', ready)
        const title = ready
          ? (freeUpgrades > 1 ? t`Free Upgrade (${freeUpgrades})` : t('Free Upgrade'))
          : t('Free Upgrade')
        const cta = ready ? `<span>${t('Tap to choose!')}</span>` : `${adIcon}<span>${t('Watch Ad')}</span>`
        this.adFreeBanner.innerHTML = `<span class="banner-icon">${upgradeIcon}</span><span class="banner-copy"><strong class="banner-title">${title}</strong><span class="banner-cta">${cta}</span></span>`
        const aria = ready ? t('Free upgrade ready — pick any stat!') : t('Watch an ad to get 1 free upgrade')
        this.adFreeBanner.title = aria
        this.adFreeBanner.setAttribute('aria-label', aria)
      }
    }
  }

  updateBoost(seconds: number, adsEnabled: boolean) {
    const active = seconds > 0
    const visible = adsEnabled || active
    this.adBoost.hidden = !visible
    if (!visible) return
    const total = Math.ceil(seconds)
    const key = `${active ? total : 'ready'}:${getLanguage()}`
    if (key === this.lastBoostKey) return
    this.lastBoostKey = key
    this.adBoost.classList.toggle('active', active)
    if (active) {
      const minutes = Math.floor(total / 60)
      const remainder = String(total % 60).padStart(2, '0')
      const timer = `${minutes}:${remainder}`
      this.adBoost.disabled = true
      this.adBoost.innerHTML = `${criticalDamageIcon}<span>2× ${timer}</span>`
      const label = t`2× Gold & XP active (${timer})`
      this.adBoost.title = label
      this.adBoost.setAttribute('aria-label', label)
    } else {
      this.adBoost.disabled = false
      this.adBoost.innerHTML = `${adIcon}<span>2×</span>`
      const label = t('Watch an ad for 2× Gold & XP (3 min)')
      this.adBoost.title = label
      this.adBoost.setAttribute('aria-label', label)
    }
  }

  showAdError() {
    this.adNotice.textContent = t('Ad is unavailable right now. Try again later.')
    this.adNotice.hidden = false
    this.adNoticeUntil = performance.now() + 3500
  }

  updateGlacier(progress: GlacierProgress, unlocked: boolean) {
    this.bankShards = progress.shards
    const shardLabel = t`${progress.shards} Glacier shards`
    this.shardWallet.title = shardLabel
    this.shardWallet.setAttribute('aria-label', shardLabel)
    this.masteryButton.disabled = !unlocked
    this.masteryButton.classList.toggle('locked', !unlocked)
    const masteryTitle = t(unlocked ? 'Glacier Mastery' : 'Defeat the three bosses to unlock Glacier Mastery')
    this.masteryButton.title = masteryTitle
    this.masteryButton.setAttribute('aria-label', masteryTitle)
    this.renderShards()
    this.masteryMenu.update(progress)
  }

  openArenaPerks(wave: number, perks: ArenaPerkDefinition[]) {
    this.arenaPerkModal.open(wave, perks)
  }

  updateDash(cooldownRatio: number) {
    const ready = cooldownRatio <= 0.001
    this.dashButton.classList.toggle('cooling', !ready)
    this.dashCooldownFill.style.transform = `scaleY(${cooldownRatio.toFixed(3)})`
  }

  updateCombo(streak: number, multiplier: number, ratio: number) {
    const show = streak >= 2 && ratio > 0
    this.comboBadge.hidden = !show
    if (!show) {
      this.lastComboKey = ''
      return
    }
    this.comboBar.style.transform = `scaleX(${ratio.toFixed(3)})`
    const key = `${streak}:${getLanguage()}`
    if (key !== this.lastComboKey) {
      const prevStreak = this.lastComboKey.split(':')[0]
      this.lastComboKey = key
      this.comboCount.textContent = `×${streak}`
      const pct = Math.round((multiplier - 1) * 100)
      this.comboBonus.textContent = pct > 0 ? t`+${pct}% gold` : t('Combo')
      this.comboBadge.dataset.tier = multiplier >= 2 ? 'max' : multiplier >= 1.5 ? 'high' : multiplier > 1 ? 'mid' : 'low'
      if (prevStreak !== String(streak)) {
        this.comboBadge.classList.remove('pop')
        void this.comboBadge.offsetWidth
        this.comboBadge.classList.add('pop')
      }
    }
  }

  updateShrineBuff(buff: ShrineBuff | undefined, remaining: number) {
    const show = Boolean(buff && remaining > 0)
    this.shrineBuffPill.hidden = !show
    if (!show || !buff) {
      this.lastShrineKey = ''
      return
    }
    const secs = Math.ceil(remaining)
    const key = `${buff.kind}:${secs}:${getLanguage()}`
    if (key === this.lastShrineKey) return
    this.lastShrineKey = key
    this.shrineBuffPill.dataset.kind = buff.kind
    this.shrineBuffPill.innerHTML = `${criticalDamageIcon}<span>${t(buff.name)} · ${secs}${t('s')}</span>`
  }

  updateWeather(chilled: boolean) {
    this.frostBadge.hidden = !chilled
    if (!chilled) return
    const label = t`Whiteout · −${Math.round(windSlow * 100)}% movement speed`
    const text = this.frostBadge.querySelector('span')!
    if (text.textContent !== label) text.textContent = label
  }

  receiveShards(point: Vector3, camera: Camera, amount: number) {
    if (amount <= 0) return
    this.pendingShards += amount
    this.projected.copy(point).project(camera)
    const x = Math.min(.9, Math.max(-.9, this.projected.x))
    const y = Math.min(.9, Math.max(-.9, this.projected.y))
    this.shardTransfer.play((x + 1) * this.root.clientWidth / 2,
      (1 - y) * this.root.clientHeight / 2, amount, arrived => {
        this.pendingShards -= arrived
        this.renderShards()
      })
  }

  private renderShards() {
    this.shardCount.textContent = compactNumbers[getLanguage()].format(Math.max(0, this.bankShards - this.pendingShards))
  }

  setSaveAvailable(available: boolean) {
    this.saveStatus.hidden = available
  }

  private updateXpBar(level: number, value: number, max: number) {
    const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
    this.xpTrack.setAttribute('aria-valuemax', String(max))
    this.xpTrack.setAttribute('aria-valuenow', String(Math.ceil(value)))
    this.xpValue.textContent = t`${Math.ceil(value)} / ${max}${t(" XP")}`
    if (this.lastXpLevel === 0) {
      // Initial render without animated jump from 0
      this.xpFill.style.transition = 'none'
      this.xpFill.style.width = `${pct}%`
      void this.xpFill.offsetWidth
      this.xpFill.style.transition = ''
    } else if (level > this.lastXpLevel) {
      // Leveled up: reset smoothly to 0 then glide up to remainder XP
      this.xpFill.style.transition = 'none'
      this.xpFill.style.width = '0%'
      void this.xpFill.offsetWidth
      this.xpFill.style.transition = ''
      this.xpFill.style.width = `${pct}%`
      this.pulseXpBar()
    } else {
      this.xpFill.style.width = `${pct}%`
      if (value > this.lastXpAmount) this.pulseXpBar()
    }
    this.lastXpLevel = level
    this.lastXpAmount = value
  }

  private pulseXpBar() {
    this.xpFill.classList.add('xp-gain')
    window.clearTimeout(this.xpPulseTimer)
    this.xpPulseTimer = window.setTimeout(() => this.xpFill.classList.remove('xp-gain'), 260)
  }

  private updateMeter(bar: HTMLProgressElement, label: HTMLElement, value: number, max: number, suffix = '') {
    bar.max = max
    bar.value = value
    label.textContent = t`${Math.ceil(value)} / ${max}${suffix}`
  }

  showOverlay(mode: OverlayMode, victory?: BossId, lostCoins = 0) {
    if (mode !== 'active') {
      this.cargo.hidden = true
      this.goldTransfer.clear()
      this.pendingGold = 0
      this.renderGold()
      this.shardTransfer.clear()
      this.pendingShards = 0
      this.renderShards()
    }
    const previous = this.overlay.dataset.mode
    this.overlay.parentElement!.classList.toggle('showing-rune-reward', mode === 'victory')
    for (const element of this.background) element.inert = mode !== 'active'
    this.overlay.hidden = mode !== 'paused' && mode !== 'dead'
    this.overlay.dataset.mode = mode
    this.adScrim.hidden = mode !== 'ad'
    if (mode === 'ad') this.adScrim.firstElementChild!.textContent = t('Loading ad…')
    this.pauseSettings.hidden = mode !== 'paused'
    this.adRevive.hidden = mode !== 'dead' || !platform.adsEnabled
    this.settingsMenu.show(mode === 'settings')
    this.upgradesMenu.setVisible(mode === 'upgrades')
    this.talentChoices.show(mode === 'talent')
    if (mode !== 'perk') this.arenaPerkModal.close()
    this.masteryMenu.show(mode === 'mastery')
    this.runeMenu.show(mode === 'runes')
    this.runeReward.show(mode === 'victory' ? victory : undefined)
    if (mode === 'active') {
      if (previous === 'settings') this.root.querySelector<HTMLButtonElement>('.open-settings')?.focus()
      if (previous === 'upgrades') this.upgradesButton.focus()
      if (previous === 'mastery') this.masteryButton.focus()
      if (previous === 'paused') this.pauseButton.focus()
      if (previous === 'runes' || previous === 'victory') this.runesButtons[this.lastRuneButton].focus()
      return
    }
    if (mode !== 'paused' && mode !== 'dead') return
    const paused = mode === 'paused'
    this.title.textContent = paused ? t("Hunt paused") : t("Hunter fallen")
    this.message.textContent = paused
      ? t("The valley will wait.")
      : lostCoins > 0
        ? t`You lost ${lostCoins} carried coins. Return to camp and try again.`
        : t("Return to the checkpoint and try again.")
    this.overlayAction.textContent = paused ? t("Resume hunt") : t("Respawn")
    if (!paused && platform.adsEnabled) {
      this.adRevive.innerHTML = `${adIcon}<span>${t('Revive here')}</span>`
      this.adRevive.setAttribute('aria-label', t('Watch an ad to revive here with full health'))
      this.adRevive.focus()
    } else {
      this.overlayAction.focus()
    }
  }

  damage(point: Vector3, amount: number, isHero: boolean) {
    this.floatText(point, String(amount), isHero ? 'damage taken' : 'damage', 0.7)
  }

  criticalDamage(point: Vector3, amount: number) {
    this.floatText(point, t`${amount} CRIT`, 'damage critical', 0.85)
  }

  runeDamage(point: Vector3, amount: number, element: RuneId) {
    this.floatText(point, String(amount), `damage ${element}-damage`, 0.9, 0.58)
  }

  reward(point: Vector3, amount: number, kind: LootKind) {
    this.floatText(point, kind === 'xp' ? t`+${amount} XP` : t`+${amount} Gold`, `damage reward-${kind}`, 1.2, kind === 'xp' ? 0 : 0.55)
  }

  renderPlayer(camera: Camera, point: Vector3, visible: boolean) {
    this.projected.copy(point).setY(point.y + .05).project(camera)
    this.cargo.hidden = !visible || this.projected.z < -1 || this.projected.z > 1
    if (this.cargo.hidden) return
    const x = Math.max(76, Math.min(this.root.clientWidth - 76, (this.projected.x + 1) * this.root.clientWidth / 2))
    const y = Math.max(0, Math.min(this.root.clientHeight - 42, (1 - this.projected.y) * this.root.clientHeight / 2 + 18))
    this.cargo.style.transform = `translate(${x}px,${y}px) translate(-50%,0)`
  }

  deposit(point: Vector3, camera: Camera, amount: number) {
    camera.updateMatrixWorld()
    this.projected.copy(point).setY(point.y + .5).project(camera)
    this.pendingGold += amount
    this.goldTransfer.play((this.projected.x + 1) * this.root.clientWidth / 2, (1 - this.projected.y) * this.root.clientHeight / 2, amount, arrived => {
      this.pendingGold = Math.max(0, this.pendingGold - arrived)
      this.renderGold()
    })
  }

  private renderGold() {
    this.gold.textContent = compactNumbers[getLanguage()].format(Math.max(0, this.bankGold - this.pendingGold))
  }

  levelUp(progress: Progression, previous: { level: number; health: number; damage: number }) {
    const health = progress.stat('health') - previous.health
    const damage = progress.stat('damage')
    const percent = Math.round((progress.level - previous.level) * progressionBalance.damagePerLevel * 100)
    const benefit = damage === previous.damage ? t`+${percent}% damage` : t`Damage ${previous.damage} → ${damage}`
    this.levelNotice.innerHTML = `<strong>${t`Level ${progress.level}!`}</strong><span>${t`+${health} HP`} · ${benefit}</span><small>${t('Health restored')}</small>`
    this.levelNotice.hidden = false
    this.noticeUntil = performance.now() + 4500
  }

  private floatText(point: Vector3, text: string, classes: string, life: number, lift = 0) {
    const label = this.labels[this.labelIndex]
    this.labelIndex = (this.labelIndex + 1) % this.labels.length
    label.point.copy(point)
    label.point.y = 1.65 + lift
    label.life = life
    label.element.textContent = text
    label.element.className = classes
    label.element.hidden = false
  }

  clearDamage() {
    for (const label of this.labels) {
      label.life = 0
      label.element.hidden = true
    }
  }

  renderDamage(camera: Camera, dt: number) {
    const now = performance.now()
    if (!this.levelNotice.hidden && now >= this.noticeUntil) this.levelNotice.hidden = true
    if (!this.adNotice.hidden && now >= this.adNoticeUntil) this.adNotice.hidden = true
    for (const label of this.labels) {
      if (label.life <= 0) continue
      label.life -= dt
      label.element.hidden = label.life <= 0
      if (label.life <= 0) continue
      label.point.y += dt * 1.05
      this.projected.copy(label.point).project(camera)
      const x = (this.projected.x + 1) * this.root.clientWidth / 2
      const y = (1 - this.projected.y) * this.root.clientHeight / 2
      label.element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
      label.element.style.opacity = String(Math.min(1, label.life * 3.5))
    }
  }
}
