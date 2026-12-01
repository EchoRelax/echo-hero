import { masteryBranches, masteryLimit, masteryPrerequisite, masteryPrice, type MasteryKey } from '../config/mastery'
import { upgrades } from '../config/balance'
import type { GlacierProgress } from '../systems/GlacierProgress'
import { t } from '../i18n'
import { closeIcon, emptyRuneIcon } from './CartoonIcons'

export class MasteryMenu {
  private readonly overlay = document.createElement('section')
  private readonly title: HTMLElement
  private readonly balance: HTMLElement
  private readonly rows: { node: typeof masteryBranches[number]['nodes'][number]; button: HTMLButtonElement }[]

  constructor(parent: HTMLElement, close: () => void, buy: (key: MasteryKey) => void) {
    this.overlay.className = 'overlay mastery-overlay'
    this.overlay.hidden = true
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-labelledby', 'mastery-title')
    this.overlay.innerHTML = `<div class="panel mastery-panel">
      <header class="modal-header"><h2 id="mastery-title" tabindex="-1"></h2><span class="mastery-balance"></span>
      <button type="button" class="panel-close mastery-close">${closeIcon}</button></header>
      <div class="modal-body mastery-body" tabindex="0"><p></p><div class="mastery-branches"></div></div>
    </div>`
    parent.append(this.overlay)
    this.title = this.overlay.querySelector('h2')!
    this.balance = this.overlay.querySelector('.mastery-balance')!
    this.overlay.querySelector('.mastery-close')!.addEventListener('click', close)
    this.rows = masteryBranches.flatMap(branch => {
      const group = document.createElement('section')
      group.className = 'mastery-branch'
      group.innerHTML = '<h3></h3>'
      group.dataset.title = branch.title
      this.overlay.querySelector('.mastery-branches')!.append(group)
      return branch.nodes.map(node => {
        const button = document.createElement('button')
        button.type = 'button'
        button.dataset.mastery = node.stat
        button.addEventListener('click', () => {
          buy(node.stat)
          if (button.disabled) this.title.focus({ preventScroll: true })
        })
        group.append(button)
        return { node, button }
      })
    })
  }

  show(visible: boolean) {
    this.overlay.hidden = !visible
    if (visible) this.title.focus({ preventScroll: true })
  }

  update(progress: GlacierProgress) {
    this.title.textContent = t('Glacier Mastery')
    this.balance.innerHTML = `${emptyRuneIcon} ${progress.shards}`
    this.overlay.querySelector('.mastery-close')!.setAttribute('aria-label', t('Close mastery'))
    this.overlay.querySelector('.mastery-body p')!.textContent = t('Spend shards on permanent upgrades. Buy the first rank of a node to unlock the next one in its branch.')
    for (const branch of this.overlay.querySelectorAll<HTMLElement>('.mastery-branch')) branch.querySelector('h3')!.textContent = t(branch.dataset.title!)
    for (const { node, button } of this.rows) {
      const rank = progress.mastery[node.stat] ?? 0
      const previous = masteryPrerequisite(node.stat)
      const locked = previous && !progress.mastery[previous.stat]
      const price = masteryPrice(node, rank)
      const gain = node.stat === 'regeneration' ? t`+${node.gain} HP/s per rank`
        : node.stat === 'doubleAttack' ? t`+${node.gain} percentage points per rank` : t`+${node.gain}% per rank`
      const label = locked ? t`Requires ${upgrades[previous.stat].label}` : rank === masteryLimit ? t('MAX') : `${emptyRuneIcon} ${price}`
      button.disabled = Boolean(locked) || rank === masteryLimit || progress.shards < price
      button.innerHTML = `<strong>${t(upgrades[node.stat].label)}</strong><small>${gain} · ${rank}/${masteryLimit}</small><span>${label}</span>`
    }
  }
}
