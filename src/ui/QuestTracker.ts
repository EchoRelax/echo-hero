import { t } from '../i18n'
import { upgradeIcon, emptyRuneIcon } from './CartoonIcons'

export interface BossGoalItem {
  name: string
  defeated: boolean
}

export class QuestTracker {
  private readonly card = document.createElement('aside')
  private readonly title: HTMLElement
  private readonly objective: HTMLElement
  private readonly list: HTMLUListElement
  private readonly count: HTMLElement
  private readonly meter: HTMLProgressElement

  constructor(parent: HTMLElement) {
    this.card.className = 'quest-tracker'
    this.card.innerHTML = `<header>${upgradeIcon}<strong></strong></header><div class="quest-objective" aria-live="polite"></div><ul class="quest-boss-list" hidden></ul><footer><progress></progress><span></span></footer>`
    parent.prepend(this.card)
    this.title = this.card.querySelector('strong')!
    this.objective = this.card.querySelector('.quest-objective')!
    this.list = this.card.querySelector('.quest-boss-list')!
    this.count = this.card.querySelector('footer span')!
    this.meter = this.card.querySelector('progress')!
  }

  private setHeader(title: string, glacier: boolean) {
    const label = t(title)
    if (this.title.textContent !== label || this.card.classList.contains('quest-glacier') !== glacier) {
      this.card.classList.toggle('quest-glacier', glacier)
      this.card.querySelector('header svg')?.remove()
      this.title.insertAdjacentHTML('beforebegin', glacier ? emptyRuneIcon : upgradeIcon)
      this.title.textContent = label
    }
  }

  updateBossGoals(title: string, goals: BossGoalItem[]) {
    this.setHeader(title, false)
    this.objective.hidden = true
    this.list.hidden = false
    const defeatedCount = goals.filter(g => g.defeated).length
    const html = goals
      .map(g => `<li class="${g.defeated ? 'done' : ''}"><span class="boss-mark" aria-hidden="true">${g.defeated ? '✓' : '•'}</span><span>${t(g.name)}</span></li>`)
      .join('')
    if (this.list.innerHTML !== html) this.list.innerHTML = html
    this.count.textContent = `${defeatedCount}/${goals.length}`
    this.meter.max = goals.length
    this.meter.value = defeatedCount
    this.meter.setAttribute('aria-label', `${t(title)} ${defeatedCount}/${goals.length}`)
  }

  update(title: string, objective: string, value: number, goal: number, glacier = false) {
    this.setHeader(title, glacier)
    this.list.hidden = true
    this.objective.hidden = false
    const text = t(objective)
    if (this.objective.textContent !== text) this.objective.textContent = text
    this.count.textContent = `${value}/${goal}`
    this.meter.max = goal
    this.meter.value = value
    this.meter.setAttribute('aria-label', text)
  }
}
