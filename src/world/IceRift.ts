import * as T from 'three'
import { gsap } from 'gsap'
import { getLanguage, t } from '../i18n'
import { iceIcon } from '../ui/CartoonIcons'

const outer = new T.RingGeometry(.98, 1.18, 6).rotateX(-Math.PI / 2)
const well = new T.CircleGeometry(.98, 6).rotateX(-Math.PI / 2)
const shard = new T.OctahedronGeometry(.27)

export class IceRift {
  readonly root = new T.Group()
  private glints = new T.Group()
  private ring = new T.Mesh(outer, new T.MeshBasicMaterial({ color: new T.Color('#8decff').multiplyScalar(1.35), toneMapped: false }))
  private time = 0

  constructor(scene: T.Scene, x: number, z: number) {
    this.root.name = 'Glacier rift'
    this.root.position.set(x, 0, z)
    const pool = new T.Mesh(well, new T.MeshBasicMaterial({ color: '#242650' }))
    pool.position.y = .092
    this.ring.position.y = .102
    this.root.add(pool, this.ring, this.glints)
    const surface = new T.MeshBasicMaterial({ color: new T.Color('#9bdbff').multiplyScalar(1.25), toneMapped: false })
    for (let i = 0; i < 7; i++) {
      const angle = i * Math.PI * 2 / 7
      const gem = new T.Mesh(shard, surface)
      gem.position.set(Math.cos(angle) * 1.12, .48, Math.sin(angle) * 1.12)
      gem.rotation.z = -.4 + .8 * Math.sin(angle)
      gem.scale.y = 1.9
      this.glints.add(gem)
    }
    const glow = new T.PointLight('#9befff', 9, 6, 1.8)
    glow.position.y = .75
    this.root.add(glow)
    scene.add(this.root)
  }

  update(dt: number) {
    if (!this.root.visible) return
    this.time += dt
    this.glints.rotation.y += dt * .75
    this.ring.rotation.y -= dt * .35
    this.glints.children.forEach((gem, i) => { gem.position.y = .55 + Math.sin(this.time * 3 + i) * .24 })
  }
}

export class RiftPassage {
  private readonly button = document.createElement('button')
  private readonly overlay = document.createElement('div')
  private readonly status: HTMLElement
  private last = ''

  constructor(root: HTMLElement, travel: () => void) {
    this.button.type = 'button'
    this.button.className = 'rift-enter'
    this.button.hidden = true
    this.button.addEventListener('click', travel)
    root.append(this.button)
    this.overlay.className = 'rift-loading'
    this.overlay.hidden = true
    this.overlay.setAttribute('role', 'status')
    this.overlay.innerHTML = `${iceIcon}<strong></strong>`
    this.status = this.overlay.querySelector('strong')!
    root.append(this.overlay)
    window.addEventListener('keydown', event => {
      if (event.code !== 'KeyE' || event.repeat || this.button.hidden || (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable]'))) return
      event.preventDefault()
      travel()
    })
  }

  update(show: boolean, returning: boolean) {
    this.button.hidden = !show
    const key = `${returning}:${getLanguage()}`
    if (key === this.last) return
    this.last = key
    this.button.textContent = t(returning ? 'Return through the rift [E]' : 'Jump into the rift [E]')
  }

  async play(hero: T.Object3D, rift: T.Vector3, returning: boolean, load: () => void) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const original = hero.position.clone()
    const rotation = hero.rotation.y
    this.button.hidden = true
    this.status.textContent = t(returning ? 'Returning to camp' : 'Crossing into Hollow Glacier')
    hero.rotation.y = Math.atan2(rift.x - original.x, rift.z - original.z)
    if (!reduced) {
      await gsap.timeline()
        .to(hero.position, { x: rift.x, z: rift.z, duration: .56, ease: 'power2.in' }, 0)
        .to(hero.position, { y: 1.55, duration: .26, ease: 'power2.out' }, 0)
        .to(hero.position, { y: -.7, duration: .3, ease: 'power2.in' }, .26)
    }
    this.overlay.hidden = false
    await gsap.fromTo(this.overlay, { opacity: 0 }, { opacity: 1, duration: .24 })
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    try { load() }
    catch (error) {
      hero.position.copy(original)
      hero.rotation.y = rotation
      console.error('Could not load the rift destination', error)
    } finally {
      await gsap.to(this.overlay, { opacity: 0, duration: .34 })
      this.overlay.hidden = true
    }
  }
}
