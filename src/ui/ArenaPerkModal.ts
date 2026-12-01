import { t } from '../i18n'
import type { ArenaPerkDefinition, ArenaPerkId } from '../config/glacier'
import { criticalDamageIcon, shieldIcon, upgradeIcon } from './CartoonIcons'

export class ArenaPerkModal {
  private overlay = document.createElement('section')
  private title: HTMLElement
  private sub: HTMLElement
  private grid: HTMLElement

  constructor(parent: HTMLElement, private readonly onChoose: (id: ArenaPerkId) => void) {
    this.overlay.className = 'overlay arena-perk-overlay'
    this.overlay.hidden = true
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-labelledby', 'arena-perk-title')
    this.overlay.innerHTML = `
      <div class="panel arena-perk-panel">
        <h2 id="arena-perk-title" tabindex="-1"></h2>
        <p class="arena-perk-sub"></p>
        <div class="arena-perk-grid"></div>
      </div>`
    parent.append(this.overlay)
    this.title = this.overlay.querySelector('#arena-perk-title')!
    this.sub = this.overlay.querySelector('.arena-perk-sub')!
    this.grid = this.overlay.querySelector('.arena-perk-grid')!
  }

  open(wave: number, perks: ArenaPerkDefinition[]) {
    this.title.textContent = t`Wave ${wave} cleared!`
    this.sub.textContent = t('Choose an arena blessing for this run:')
    this.grid.replaceChildren()
    for (const perk of perks) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = `arena-perk-card tone-${perk.tone}`
      const icon = perk.tone === 'defense' ? shieldIcon : perk.tone === 'speed' ? criticalDamageIcon : upgradeIcon
      button.innerHTML = `<span class="arena-perk-icon" aria-hidden="true">${icon}</span><strong>${t(perk.name)}</strong><span>${t(perk.description)}</span>`
      button.addEventListener('click', () => this.onChoose(perk.id))
      this.grid.append(button)
    }
    this.overlay.hidden = false
    this.title.focus({ preventScroll: true })
  }

  close() {
    this.overlay.hidden = true
  }
}
