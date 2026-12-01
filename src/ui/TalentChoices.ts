import { gsap } from 'gsap'
import { talents, talentKeys, type Talent } from '../config/balance'
import { t } from '../i18n'
import type { Progression } from '../systems/Progression'
import { upgradeIcon, shieldIcon, bagIcon } from './CartoonIcons'

const icons: Record<Talent, string> = { warrior: upgradeIcon, resilience: shieldIcon, gatherer: bagIcon }
const bonus: Record<Talent, (rank?: number) => string> = {
  warrior: (rank = 1) => t`+${Math.round(talents.warrior.gain * rank * 100)}% damage`,
  resilience: (rank = 1) => t`+${new Intl.NumberFormat(document.documentElement.lang).format(talents.resilience.gain * rank * 100)}% health`,
  gatherer: (rank = 1) => t`+${Math.round(talents.gatherer.gain * rank * 100)}% capacity`,
}

export class TalentChoices {
  private root = document.createElement('section')
  private entrance?: gsap.core.Timeline
  private heading: HTMLElement
  private status: HTMLElement
  private summary: HTMLElement
  private choices: HTMLElement
  private buttons: { key: Talent; button: HTMLButtonElement }[]

  constructor(parent: HTMLElement, choose: (key: Talent) => void) {
    this.root.className = 'overlay talent-overlay'
    this.root.hidden = true
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-labelledby', 'talent-title')
    this.root.innerHTML = `<div class="panel talent-draft"><div class="talent-heading"><h2 id="talent-title" tabindex="-1"></h2><span class="talent-status"></span></div><p class="talent-summary"></p><div class="talent-choices"></div></div>`
    parent.prepend(this.root)
    this.heading = this.root.querySelector('h2')!
    this.status = this.root.querySelector('.talent-status')!
    this.summary = this.root.querySelector('.talent-summary')!
    this.choices = this.root.querySelector('.talent-choices')!
    this.buttons = talentKeys.map(key => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = `talent-choice talent-${key}`
      button.dataset.talent = key
      button.addEventListener('click', () => {
        choose(key)
        if (!this.root.hidden) this.heading.focus({ preventScroll: true })
      })
      this.choices.append(button)
      return { key, button }
    })
    this.root.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return
      event.preventDefault()
      const current = this.buttons.findIndex(({ button }) => button === document.activeElement)
      const next = current === -1 ? (event.shiftKey ? 2 : 0) : (current + (event.shiftKey ? 2 : 1)) % 3
      this.buttons[next].button.focus()
    })
  }

  show(visible: boolean) {
    if (this.root.hidden === !visible) return
    this.entrance?.revert()
    this.root.hidden = !visible
    if (!visible) return
    this.heading.focus({ preventScroll: true })
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.entrance = gsap.timeline().from(this.buttons.map(({ button }) => button), {
      opacity: 0, y: reduced ? 0 : 26, duration: .42, stagger: .09, ease: 'power2.out',
    })
  }

  update(progress: Progression) {
    const available = progress.talentPoints
    this.heading.textContent = t`Level ${progress.level}!`
    this.status.textContent = available > 1 ? t`Choices: ${available}` : ''
    this.choices.hidden = available === 0
    this.summary.textContent = t('Choose one permanent bonus.')
    for (const { key, button } of this.buttons) {
      const stat = talents[key].stat
      const current = progress.stat(stat)
      const next = progress.stat(stat, progress.rank(stat), key)
      const currentLabel = current === next && key === 'warrior' ? `+${Math.round(progress.damageBonus * 100)}%` : String(current)
      const nextLabel = current === next && key === 'warrior' ? `+${Math.round((progress.damageBonus + talents.warrior.gain) * 100)}%` : String(next)
      button.disabled = available === 0
      button.innerHTML = `<span class="talent-icon">${icons[key]}</span><span class="talent-copy"><strong>${t(talents[key].label)}</strong><span>${bonus[key]()}</span></span><span class="talent-preview">${currentLabel} <span aria-hidden="true">›</span> <b>${nextLabel}</b></span>`
      button.setAttribute('aria-label', t`Choose ${talents[key].label}: ${currentLabel} to ${nextLabel}`)
    }
  }
}
