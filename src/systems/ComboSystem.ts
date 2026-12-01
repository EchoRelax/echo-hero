const comboWindow = 4.8

export class ComboSystem {
  count = 0
  private remaining = 0

  get active() { return this.count >= 2 && this.remaining > 0 }
  get ratio() { return this.remaining > 0 ? Math.min(1, this.remaining / comboWindow) : 0 }

  get goldMultiplier() {
    if (this.count >= 15) return 2.0
    if (this.count >= 10) return 1.75
    if (this.count >= 6) return 1.5
    if (this.count >= 3) return 1.25
    return 1.0
  }

  registerKill() {
    this.count++
    this.remaining = comboWindow
    return this.count
  }

  update(dt: number) {
    if (this.remaining <= 0) return
    this.remaining = Math.max(0, this.remaining - dt)
    if (this.remaining === 0) this.count = 0
  }

  reset() {
    this.count = 0
    this.remaining = 0
  }
}
