import { closeIcon, coinIcon, upgradeIcon, heartIcon, regenerationIcon, attackSpeedIcon, pickupIcon, criticalChanceIcon, criticalDamageIcon, movementIcon, doubleAttackIcon, tripleAttackIcon, bagIcon, lightningIcon } from './CartoonIcons'
import { t, localize, getLanguage } from '../i18n'
import { upgradeKeys, upgrades, type Upgrade } from '../config/balance'
import { Progression } from '../systems/Progression'
import { recommendedTraining } from '../systems/Training'

const formatStat: Record<Upgrade, (value: number) => string> = {
  damage: value => t`${value}`,
  health: value => String(value),
  regeneration: value => String(value),
  speed: value => (Math.round(value * 100) / 100).toFixed(2),
  pickup: value => (Math.round(value * 10) / 10).toFixed(1),
  criticalChance: value => t`${Math.round(value * 100)}%`,
  criticalDamage: value => t`×${(Math.round(value * 100) / 100).toFixed(2)}`,
  movement: value => (Math.round(value * 100) / 100).toFixed(2),
  doubleAttack: value => t`${Math.round(value * 100)}%`,
  tripleAttack: value => t`${Math.round(value * 100)}%`,
  capacity: value => String(value),
  runeDamage: value => t`×${(Math.round(value * 100) / 100).toFixed(2)}`,

}

const labels: Record<Upgrade, string> = {
  damage: 'Damage', health: 'Health', regeneration: 'Regeneration', speed: 'Attack Speed',
  pickup: 'Pickup Radius', criticalChance: 'Crit chance', criticalDamage: 'Crit damage',
  movement: 'Movement', doubleAttack: 'Double strike', tripleAttack: 'Triple strike',
  capacity: 'Capacity', runeDamage: 'Rune Damage',
}
const icons: Record<Upgrade, string> = {
  damage: upgradeIcon, health: heartIcon, regeneration: regenerationIcon, speed: attackSpeedIcon,
  pickup: pickupIcon, criticalChance: criticalChanceIcon, criticalDamage: criticalDamageIcon,
  movement: movementIcon, doubleAttack: doubleAttackIcon, tripleAttack: tripleAttackIcon,
  capacity: bagIcon, runeDamage: lightningIcon,
}
const units: Partial<Record<Upgrade, string>> = { health: 'HP', regeneration: 'HP/s', speed: 's', pickup: 'm', movement: 'm/s' }
const compactPrices = {
  en: new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }),
  ru: new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 }),
}

const descriptions: Record<Upgrade, string> = {
  damage: "Increase your power",
  health: "Increase your health",
  regeneration: "Recover health faster",
  speed: "Strike more often",
  pickup: "Collect loot from farther away",
  criticalChance: "Land more critical hits",
  criticalDamage: "Strengthen critical hits",
  movement: "Move faster",
  doubleAttack: "Attack twice more often",
  tripleAttack: "Attack three times more often",
  capacity: "Carry more coins",
  runeDamage: "Strengthen rune damage",
}

export class UpgradesMenu {
  private readonly overlay = document.createElement('section')
  private readonly gold: HTMLElement
  private readonly close: HTMLButtonElement
  private readonly title: HTMLElement
  private readonly freeNotice: HTMLElement
  private readonly list: HTMLElement
  private readonly rows: { key: Upgrade; detail: HTMLElement; buy: HTMLButtonElement }[]

  constructor(parent: HTMLElement, close: () => void, buy: (key: Upgrade) => void) {
    this.overlay.className = 'overlay upgrade-overlay'
    this.overlay.hidden = true
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-labelledby', 'upgrades-title')
    this.overlay.innerHTML = `
      <div class="panel upgrades-panel">
        <header class="modal-header">
          <h2 id="upgrades-title" tabindex="-1">Upgrades</h2>
          <span class="modal-wallet">${coinIcon}<span class="upgrade-gold"></span></span>
          <button class="panel-close close-upgrades" type="button" aria-label="Close upgrades">${closeIcon}</button>
        </header>
        <div class="free-upgrade-notice" role="status" hidden></div>
        <div class="modal-body upgrade-list" tabindex="0" role="region" aria-label="Upgrades"></div>
      </div>`
    parent.append(this.overlay)
    this.gold = this.overlay.querySelector('.upgrade-gold')!
    this.close = this.overlay.querySelector('.close-upgrades')!
    this.close.addEventListener('click', close)
    this.title = this.overlay.querySelector('#upgrades-title')!
    this.freeNotice = this.overlay.querySelector('.free-upgrade-notice')!
    this.list = this.overlay.querySelector('.upgrade-list')!
    this.rows = upgradeKeys.map(key => {
      const row = document.createElement('div')
      row.className = 'upgrade-row'
      row.dataset.upgrade = key
      row.innerHTML = `<div class="upgrade-info"><div class="upgrade-label"><span class="upgrade-icon">${icons[key]}</span><strong>${labels[key]}</strong></div><div class="upgrade-stats"></div></div><button class="upgrade-buy" type="button"></button>`
      row.title = descriptions[key]
      const button = row.querySelector('button')!
      button.addEventListener('click', () => {
        buy(key)
        if (button.disabled) this.close.focus()
      })
      this.list.append(row)
      return { key, detail: row.querySelector<HTMLElement>('.upgrade-stats')!, buy: button }
    })
    localize(this.overlay)
  }

  setVisible(visible: boolean) {
    this.overlay.hidden = !visible
    if (visible) {
      this.overlay.querySelector<HTMLElement>('#upgrades-title')!.focus({ preventScroll: true })
      this.overlay.querySelector('.upgrade-list')!.scrollTop = 0
    }
  }

  update(progress: Progression, freeUpgrades = 0) {
    this.title.textContent = t('Upgrades')
    this.gold.textContent = String(progress.gold)
    this.gold.parentElement!.setAttribute('aria-label', t`${progress.gold} Gold banked`)
    const hasFree = freeUpgrades > 0
    this.freeNotice.hidden = !hasFree
    if (hasFree) {
      this.freeNotice.textContent = freeUpgrades > 1
        ? t`Free upgrades available (${freeUpgrades}) — pick any stat!`
        : t('Free upgrade ready — pick any stat!')
    }
    const recommended = recommendedTraining(progress)
    for (const { key, detail, buy } of this.rows) {
      const rank = progress.rank(key)
      buy.closest('.upgrade-row')?.classList.toggle('recommended-upgrade', key === recommended)
      const maxed = rank === upgrades[key].limit
      const price = progress.price(key)
      const stat = formatStat[key](progress.stat(key))
      const next = maxed ? '' : formatStat[key](progress.stat(key, rank + 1))
      const unit = units[key] ? `<span class="upgrade-stat-unit">${t(units[key]!)}</span>` : ''
      detail.innerHTML = `<span>${stat}</span>${maxed ? '' : ` <span class="upgrade-stat-arrow" aria-hidden="true">›</span> <span class="upgrade-stat-next">${next}</span>`}${unit}`
      detail.setAttribute('aria-label', maxed ? t`Current value: ${stat}` : t`Current value: ${stat}, after upgrade: ${next}`)
      const freeClaim = !maxed && hasFree
      buy.classList.toggle('free-upgrade', freeClaim)
      if (freeClaim) {
        buy.textContent = t('Free')
        buy.title = t`Claim free ${upgrades[key].label} upgrade`
        buy.setAttribute('aria-label', t`Claim free ${upgrades[key].label} upgrade`)
        buy.disabled = false
      } else {
        buy.innerHTML = maxed ? t("MAX") : `${coinIcon}<span>${compactPrices[getLanguage()].format(price).replace(/\s/g, '')}</span>`
        buy.title = ''
        buy.setAttribute('aria-label', maxed ? t`${upgrades[key].label}, maximum reached` : t`Buy ${upgrades[key].label} for ${price} Gold`)
        buy.disabled = maxed || progress.gold < price
      }
    }
  }

}
