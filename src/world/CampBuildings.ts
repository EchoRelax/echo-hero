import * as T from 'three'
import {
  altarRuneDamageBonus,
  campBuildings,
  maxBuildingLevel,
  totemSpeedBonus,
  treasuryCap,
  treasuryCapacityBonus,
  treasuryRatePerSec,
  weapons,
  type BuildingDefinition,
  type BuildingId,
  type CampState,
} from '../config/camp'
import { getLanguage, t } from '../i18n'
import { coinIcon } from '../ui/CartoonIcons'

const padRadius = 1.65
const padGeo = new T.PlaneGeometry(padRadius * 2, padRadius * 2).rotateX(-Math.PI / 2)
const coinGeo = new T.CylinderGeometry(0.15, 0.15, 0.055, 10)
const coinMat = new T.MeshBasicMaterial({ color: new T.Color('#ffe066').multiplyScalar(1.3), toneMapped: false })

function createPadMaterial(accent: string) {
  return new T.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: new T.Color(accent) },
      uReady: { value: 0 },
      uMaxed: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uReady;
      uniform float uMaxed;
      varying vec2 vUv;

      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;

        float angle = fract((atan(vUv.x, -vUv.y) / 6.2831853) + 1.0);
        float outerRing = smoothstep(0.84, 0.90, r) * (1.0 - smoothstep(0.95, 1.0, r));
        float innerDisc = (1.0 - smoothstep(0.82, 0.88, r)) * 0.22;
        float progressArc = smoothstep(0.76, 0.83, r) * (1.0 - smoothstep(0.95, 1.0, r)) * step(angle, max(0.001, uProgress));

        float pulse = 0.85 + 0.15 * sin(uTime * 4.5);
        vec3 baseCol = mix(uColor, vec3(0.42, 0.96, 0.56), uReady * 0.65);
        vec3 col = mix(vec3(0.12, 0.17, 0.28), baseCol, outerRing);
        col = mix(col, vec3(1.15, 1.0, 0.55), progressArc);

        float alpha = innerDisc + outerRing * (0.62 + uReady * 0.28 * pulse) + progressArc * 0.9;
        if (uMaxed > 0.5) {
          col = uColor * 0.95;
          alpha = outerRing * 0.36 + innerDisc * 0.35;
        }
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  })
}

interface FlyingCoin {
  mesh: T.Mesh
  start: T.Vector3
  end: T.Vector3
  age: number
  duration: number
}

interface BuildingSlot {
  def: BuildingDefinition
  root: T.Group
  padMat: T.ShaderMaterial
  structure: T.Group
  tierGroups: [T.Group, T.Group, T.Group]
  animatedParts: T.Object3D[]
  label: HTMLElement
  nameEl: HTMLElement
  subEl: HTMLElement
  costEl: HTMLElement
  vaultEl: HTMLElement
  popAnim: number
  lastTextKey: string
}

export interface CampUpdateCallbacks {
  spendGold: (maxAmount: number) => number
  collectVault: (amount: number, position: T.Vector3) => void
  onUpgrade: (id: BuildingId, newLevel: number, position: T.Vector3) => void
  onCoinTick: () => void
}

export class CampBuildings {
  readonly root = new T.Group()
  private slots: BuildingSlot[] = []
  private labelLayer: HTMLElement
  private flyingCoins: FlyingCoin[] = []
  private coinCursor = 0
  private drainTimer = 0
  private vaultAccum = 0
  private vaultCollectTimer = 0
  private time = 0
  private projected = new T.Vector3()
  private visible = true

  constructor(scene: T.Scene, uiRoot: HTMLElement, private readonly state: CampState) {
    this.root.name = 'CampBuildings'
    scene.add(this.root)

    this.labelLayer = document.createElement('div')
    this.labelLayer.className = 'camp-labels'
    this.labelLayer.setAttribute('aria-hidden', 'true')
    uiRoot.append(this.labelLayer)

    for (let i = 0; i < 16; i++) {
      const mesh = new T.Mesh(coinGeo, coinMat)
      mesh.visible = false
      mesh.renderOrder = 4
      this.root.add(mesh)
      this.flyingCoins.push({ mesh, start: new T.Vector3(), end: new T.Vector3(), age: 1, duration: 0.32 })
    }

    for (const def of campBuildings) {
      const group = new T.Group()
      group.position.set(def.x, 0, def.z)

      const padMat = createPadMaterial(def.accent)
      const pad = new T.Mesh(padGeo, padMat)
      pad.position.y = 0.052
      pad.userData.noCastShadow = true
      group.add(pad)

      const structure = new T.Group()
      // Offset structure slightly away from camp center so player stands comfortably on the pad front
      const outLen = Math.hypot(def.x, def.z) || 1
      structure.position.set((def.x / outLen) * 1.45, 0, (def.z / outLen) * 1.45)
      structure.rotation.y = Math.atan2(-def.x, -def.z)
      group.add(structure)

      const { tierGroups, animatedParts } = this.buildStructure(def.id)
      structure.add(tierGroups[0], tierGroups[1], tierGroups[2])

      const label = document.createElement('div')
      label.className = 'camp-pad-label'
      label.dataset.building = def.id
      label.hidden = true
      label.innerHTML = `<div class="camp-pad-top"><strong class="camp-pad-name"></strong><span class="camp-pad-cost">${coinIcon}<b></b></span></div><div class="camp-pad-sub"></div><div class="camp-pad-vault" hidden>${coinIcon}<b></b></div>`
      this.labelLayer.append(label)

      this.root.add(group)
      this.slots.push({
        def,
        root: group,
        padMat,
        structure,
        tierGroups,
        animatedParts,
        label,
        nameEl: label.querySelector('.camp-pad-name')!,
        subEl: label.querySelector('.camp-pad-sub')!,
        costEl: label.querySelector('.camp-pad-cost')!,
        vaultEl: label.querySelector('.camp-pad-vault')!,
        popAnim: 1,
        lastTextKey: '',
      })
    }
    this.syncVisuals()
  }

  setVisible(visible: boolean) {
    this.visible = visible
    this.labelLayer.hidden = !visible
  }

  syncVisuals() {
    for (const slot of this.slots) {
      const lvl = this.state.levels[slot.def.id]
      const maxLvl = slot.def.costs.length
      const maxed = lvl >= maxLvl
      slot.tierGroups[0].visible = lvl >= 1
      slot.tierGroups[1].visible = maxed ? lvl >= 1 : lvl >= 2
      slot.tierGroups[2].visible = maxed ? lvl >= 1 : lvl >= 4
      const cost = !maxed ? slot.def.costs[lvl] : 0
      const paid = this.state.invested[slot.def.id]
      slot.padMat.uniforms.uProgress.value = cost > 0 ? paid / cost : 1
      slot.padMat.uniforms.uMaxed.value = maxed ? 1 : 0
    }
  }

  update(
    dt: number,
    playerPos: T.Vector3,
    availableGold: number,
    camera: T.Camera,
    uiRoot: HTMLElement,
    active: boolean,
    callbacks: CampUpdateCallbacks,
  ) {
    this.time += dt

    // Passive Treasury gold generation (works even while hunting outside camp!)
    const treasuryLvl = this.state.levels.treasury
    if (active && treasuryLvl > 0) {
      const cap = treasuryCap(treasuryLvl)
      if (this.state.vaultGold < cap) {
        this.vaultAccum += treasuryRatePerSec(treasuryLvl) * dt
        if (this.vaultAccum >= 1) {
          const add = Math.floor(this.vaultAccum)
          this.vaultAccum -= add
          this.state.vaultGold = Math.min(cap, this.state.vaultGold + add)
        }
      }
    }

    // Update flying coins
    for (const coin of this.flyingCoins) {
      if (!coin.mesh.visible) continue
      coin.age += dt
      const p = coin.age / coin.duration
      if (p >= 1) { coin.mesh.visible = false; continue }
      coin.mesh.position.lerpVectors(coin.start, coin.end, p)
      coin.mesh.position.y += Math.sin(p * Math.PI) * 1.45
      coin.mesh.rotation.x += dt * 12
      coin.mesh.rotation.z += dt * 9
    }

    this.drainTimer = Math.max(0, this.drainTimer - dt)
    this.vaultCollectTimer = Math.max(0, this.vaultCollectTimer - dt)

    for (const slot of this.slots) {
      const id = slot.def.id
      const lvl = this.state.levels[id]
      const maxLvl = slot.def.costs.length
      const maxed = lvl >= maxLvl
      const cost = maxed ? 0 : slot.def.costs[lvl]
      const paid = this.state.invested[id]
      const remaining = Math.max(0, cost - paid)

      slot.padMat.uniforms.uTime.value = this.time
      slot.padMat.uniforms.uMaxed.value = maxed ? 1 : 0
      slot.padMat.uniforms.uReady.value = !maxed && availableGold > 0 ? 1 : 0
      slot.padMat.uniforms.uProgress.value = cost > 0 ? paid / cost : 1

      // Bouncy pop-in scale animation on upgrade
      if (slot.popAnim < 1) {
        slot.popAnim = Math.min(1, slot.popAnim + dt * 3.4)
        const s = 1 + Math.sin(slot.popAnim * Math.PI) * 0.28
        slot.structure.scale.set(s, s * (0.85 + 0.15 * slot.popAnim), s)
      } else {
        slot.structure.scale.setScalar(1)
      }

      // Idle animations on built structures (spinning crystals, flickering coals, bobbing totem)
      if (lvl > 0) {
        for (const [idx, part] of slot.animatedParts.entries()) {
          if (id === 'altar') {
            part.rotation.y = this.time * (idx === 0 ? 1.4 : idx === 1 ? -1.1 : 0.85)
            if (idx === 0) part.position.y = 1.65 + Math.sin(this.time * 2.8) * 0.14
          } else if (id === 'forge') {
            const flick = 1 + Math.sin(this.time * 12 + idx * 2.1) * 0.14
            part.scale.set(flick, flick * 1.05, flick)
          } else if (id === 'treasury') {
            part.rotation.y = this.time * 1.6 + idx
            part.position.y = 1.35 + Math.sin(this.time * 3.2 + idx * 1.7) * 0.12
          } else if (id === 'totem') {
            part.rotation.y = this.time * (idx % 2 ? -1.3 : 1.3)
          }
        }
      }

      const distSq = (playerPos.x - slot.def.x) ** 2 + (playerPos.z - slot.def.z) ** 2

      // Auto-collect passive gold when walking near Treasury (throttled to avoid per-frame save/SFX spam)
      if (active && id === 'treasury' && this.state.vaultGold >= 1 && distSq <= (padRadius + 1.2) ** 2) {
        if (this.vaultCollectTimer <= 0 || this.state.vaultGold >= treasuryCap(lvl)) {
          const collected = Math.floor(this.state.vaultGold)
          this.state.vaultGold -= collected
          this.vaultCollectTimer = 0.65
          callbacks.collectVault(collected, slot.root.position)
        }
      }

      // Pour gold into construction pad while standing inside it
      if (active && !maxed && remaining > 0 && availableGold > 0 && distSq <= (padRadius + 0.25) ** 2 && this.drainTimer <= 0) {
        const chunk = Math.min(remaining, Math.max(1, Math.ceil(cost / 16)))
        const spent = callbacks.spendGold(chunk)
        if (spent > 0) {
          this.drainTimer = 0.06
          this.state.invested[id] += spent
          this.spawnFlyingCoin(playerPos, slot.root.position)
          callbacks.onCoinTick()

          if (this.state.invested[id] >= cost) {
            this.state.invested[id] = 0
            this.state.levels[id] = lvl + 1
            slot.popAnim = 0
            this.syncVisuals()
            callbacks.onUpgrade(id, this.state.levels[id], slot.root.position)
          }
        }
      }

      // Project crisp HTML label above pad when player is in/near the hub
      this.updateLabel(slot, playerPos, availableGold, camera, uiRoot, active)
    }
  }

  private spawnFlyingCoin(from: T.Vector3, to: T.Vector3) {
    const coin = this.flyingCoins[this.coinCursor++ % this.flyingCoins.length]
    coin.start.set(from.x, 0.9, from.z)
    coin.end.set(to.x, 0.35, to.z)
    coin.age = 0
    coin.duration = 0.26
    coin.mesh.position.copy(coin.start)
    coin.mesh.visible = true
  }

  private updateLabel(
    slot: BuildingSlot,
    playerPos: T.Vector3,
    availableGold: number,
    camera: T.Camera,
    uiRoot: HTMLElement,
    active: boolean,
  ) {
    if (!this.visible || !active) {
      slot.label.hidden = true
      return
    }
    const distFromHub = Math.hypot(playerPos.x, playerPos.z)
    if (distFromHub > 17) {
      slot.label.hidden = true
      return
    }
    this.projected.set(slot.def.x, 0.35, slot.def.z).project(camera)
    if (this.projected.z < -1 || this.projected.z > 1 || Math.abs(this.projected.x) > 1.05 || Math.abs(this.projected.y) > 1.05) {
      slot.label.hidden = true
      return
    }
    slot.label.hidden = false
    const x = (this.projected.x + 1) * uiRoot.clientWidth / 2
    const y = (1 - this.projected.y) * uiRoot.clientHeight / 2
    slot.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`

    const id = slot.def.id
    const lvl = this.state.levels[id]
    const maxLvl = slot.def.costs.length
    const maxed = lvl >= maxLvl
    const cost = maxed ? 0 : slot.def.costs[lvl]
    const remaining = Math.max(0, cost - this.state.invested[id])
    const affordable = !maxed && availableGold >= remaining
    const partial = !maxed && availableGold > 0
    const vault = id === 'treasury' ? Math.floor(this.state.vaultGold) : 0
    const key = `${lvl}:${remaining}:${affordable}:${partial}:${vault}:${getLanguage()}`

    if (slot.lastTextKey !== key) {
      slot.lastTextKey = key
      slot.nameEl.textContent = lvl > 0 && maxLvl > 1 ? `${t(slot.def.name)} ${lvl}/${maxLvl}` : t(slot.def.name)
      slot.subEl.textContent = this.bonusLabel(id, lvl)
      slot.label.classList.toggle('affordable', affordable)
      slot.label.classList.toggle('can-feed', partial && !affordable)
      slot.label.classList.toggle('maxed', maxed)
      const costNum = slot.costEl.querySelector('b')!
      if (maxed) {
        costNum.textContent = t('MAX')
      } else {
        costNum.textContent = String(remaining)
      }
      slot.vaultEl.hidden = vault < 1
      if (vault >= 1) slot.vaultEl.querySelector('b')!.textContent = `+${vault}`
    }
  }

  private bonusLabel(id: BuildingId, level: number) {
    const next = Math.min(maxBuildingLevel, level + 1)
    switch (id) {
      case 'forge': {
        const w = weapons[next]
        return level >= maxBuildingLevel
          ? t(weapons[maxBuildingLevel].name)
          : `${t(w.name)} (+${Math.round(w.damageBonus * 100)}%)`
      }
      case 'treasury':
        return `+${treasuryCapacityBonus(1)} · +${treasuryRatePerSec(1)}/${t('s')}`
      case 'altar':
        return level === 0
          ? `${t('Echo Rune')} · +20%`
          : `${t('Rune Damage')} +${Math.round(altarRuneDamageBonus(next) * 100)}%`
      case 'totem':
        return `${t('Movement')} +${Math.round(totemSpeedBonus(next) * 100)}%`
    }
  }

  private buildStructure(id: BuildingId) {
    const tierGroups: [T.Group, T.Group, T.Group] = [new T.Group(), new T.Group(), new T.Group()]
    const animatedParts: T.Object3D[] = []

    const stone = new T.MeshStandardMaterial({ color: '#6b7485', flatShading: true, roughness: 0.9 })
    const darkMetal = new T.MeshStandardMaterial({ color: '#39404f', flatShading: true, roughness: 0.45, metalness: 0.55 })
    const wood = new T.MeshStandardMaterial({ color: '#825236', flatShading: true, roughness: 0.88 })
    const gold = new T.MeshStandardMaterial({ color: '#f2c14e', flatShading: true, roughness: 0.3, metalness: 0.6 })

    const addBox = (parent: T.Group, mat: T.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat)
      m.position.set(x, y, z)
      m.castShadow = true
      m.receiveShadow = true
      parent.add(m)
      return m
    }

    if (id === 'forge') {
      // Tier 1: stone base + iron anvil + glowing coal pit
      addBox(tierGroups[0], stone, 1.5, 0.25, 1.3, 0, 0.125, 0)
      addBox(tierGroups[0], darkMetal, 0.72, 0.28, 0.42, -0.35, 0.40, 0.15)
      addBox(tierGroups[0], darkMetal, 0.96, 0.18, 0.48, -0.35, 0.62, 0.15)
      const coal = new T.Mesh(
        new T.DodecahedronGeometry(0.32, 0),
        new T.MeshBasicMaterial({ color: new T.Color('#ff6b1f').multiplyScalar(1.45), toneMapped: false }),
      )
      coal.position.set(0.38, 0.52, -0.1)
      coal.scale.set(1.1, 0.65, 1.1)
      tierGroups[0].add(coal)
      animatedParts.push(coal)

      // Tier 2+: stone forge hood + flame + warm light
      addBox(tierGroups[1], stone, 0.95, 1.15, 0.82, 0.38, 0.82, -0.25)
      const roof = new T.Mesh(new T.ConeGeometry(0.82, 0.85, 4).rotateY(Math.PI / 4), stone)
      roof.position.set(0.38, 1.82, -0.25)
      roof.castShadow = true
      tierGroups[1].add(roof)
      const flame = new T.Mesh(
        new T.OctahedronGeometry(0.24, 0),
        new T.MeshBasicMaterial({ color: new T.Color('#ffc94d').multiplyScalar(1.55), toneMapped: false }),
      )
      flame.position.set(0.38, 0.80, 0.08)
      tierGroups[1].add(flame)
      animatedParts.push(flame)
      const light = new T.PointLight('#ff8c38', 7, 7, 1.8)
      light.position.set(0.38, 1.0, 0.2)
      tierGroups[1].add(light)

      // Tier 4+: glowing forged sword display stand
      addBox(tierGroups[2], wood, 0.9, 0.16, 0.36, -0.45, 0.32, -0.42)
      const rackBlade = new T.Mesh(
        new T.BoxGeometry(0.14, 1.25, 0.06),
        new T.MeshStandardMaterial({ color: '#8be4fd', emissive: '#349ec9', emissiveIntensity: 0.9, roughness: 0.25 }),
      )
      rackBlade.position.set(-0.45, 1.05, -0.42)
      rackBlade.rotation.z = 0.18
      rackBlade.castShadow = true
      tierGroups[2].add(rackBlade)
    } else if (id === 'treasury') {
      // Tier 1: strongbox chest + coin pile
      addBox(tierGroups[0], wood, 1.25, 0.68, 0.84, 0, 0.34, 0)
      for (const x of [-0.4, 0.4]) addBox(tierGroups[0], gold, 0.14, 0.72, 0.88, x, 0.36, 0)
      addBox(tierGroups[0], gold, 0.42, 0.22, 0.34, 0.55, 0.11, 0.45)

      // Tier 2+: gilded canopy + stacked bullion bars
      for (const x of [-0.68, 0.68]) addBox(tierGroups[1], wood, 0.14, 1.45, 0.14, x, 0.72, -0.35)
      addBox(tierGroups[1], gold, 1.55, 0.14, 1.05, 0, 1.48, -0.1)
      addBox(tierGroups[1], gold, 0.52, 0.24, 0.36, -0.58, 0.12, 0.48)

      // Tier 4+: gleaming floating gold crystal emblem
      for (let i = 0; i < 2; i++) {
        const gem = new T.Mesh(
          new T.OctahedronGeometry(0.18, 0),
          new T.MeshBasicMaterial({ color: new T.Color('#ffe578').multiplyScalar(1.45), toneMapped: false }),
        )
        gem.position.set((i === 0 ? -0.32 : 0.32), 1.35, 0.18)
        tierGroups[2].add(gem)
        animatedParts.push(gem)
      }
    } else if (id === 'altar') {
      // Tier 1: stone pedestal + levitating arcane crystal
      const base = new T.Mesh(new T.CylinderGeometry(0.75, 0.92, 0.55, 6), stone)
      base.position.y = 0.275
      base.castShadow = true
      base.receiveShadow = true
      tierGroups[0].add(base)

      const crystal = new T.Mesh(
        new T.OctahedronGeometry(0.42, 0),
        new T.MeshStandardMaterial({ color: '#b49cff', emissive: '#6e4cff', emissiveIntensity: 1.15, roughness: 0.2, flatShading: true }),
      )
      crystal.scale.set(0.85, 1.55, 0.85)
      crystal.position.y = 1.65
      crystal.castShadow = true
      tierGroups[0].add(crystal)
      animatedParts.push(crystal)

      // Tier 2+: orbiting arcane ring
      const ring1 = new T.Mesh(
        new T.TorusGeometry(0.85, 0.055, 8, 28),
        new T.MeshBasicMaterial({ color: new T.Color('#9e8aff').multiplyScalar(1.45), toneMapped: false }),
      )
      ring1.position.y = 1.55
      ring1.rotation.x = 1.22
      tierGroups[1].add(ring1)
      animatedParts.push(ring1)

      // Tier 4+: outer runic pillars + second counter-rotating ring
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2
        const pillar = addBox(tierGroups[2], stone, 0.26, 1.25, 0.26, Math.cos(a) * 0.92, 0.62, Math.sin(a) * 0.92)
        pillar.rotation.y = a
      }
      const ring2 = new T.Mesh(
        new T.TorusGeometry(1.08, 0.045, 8, 32),
        new T.MeshBasicMaterial({ color: new T.Color('#7ae8ff').multiplyScalar(1.4), toneMapped: false }),
      )
      ring2.position.y = 1.65
      ring2.rotation.x = 0.72
      tierGroups[2].add(ring2)
      animatedParts.push(ring2)
    } else {
      // Hunt Totem
      // Tier 1: carved totem pillar + glowing spirit eyes
      const trunk = new T.Mesh(new T.CylinderGeometry(0.32, 0.42, 1.65, 7), wood)
      trunk.position.y = 0.82
      trunk.castShadow = true
      trunk.receiveShadow = true
      tierGroups[0].add(trunk)
      const eyeMat = new T.MeshBasicMaterial({ color: new T.Color('#7bffb0').multiplyScalar(1.45), toneMapped: false })
      for (const x of [-0.14, 0.14]) {
        const eye = new T.Mesh(new T.OctahedronGeometry(0.08, 0), eyeMat)
        eye.position.set(x, 1.22, 0.34)
        tierGroups[0].add(eye)
      }

      // Tier 2+: outstretched spirit wings + orbiting emerald orb
      addBox(tierGroups[1], wood, 1.65, 0.28, 0.18, 0, 1.38, 0)
      const crown = new T.Mesh(new T.ConeGeometry(0.42, 0.65, 6), gold)
      crown.position.y = 1.95
      crown.castShadow = true
      tierGroups[1].add(crown)
      const orbit = new T.Group()
      orbit.position.y = 1.35
      for (let i = 0; i < 2; i++) {
        const wisp = new T.Mesh(new T.OctahedronGeometry(0.11, 0), eyeMat)
        wisp.position.set(i === 0 ? 0.85 : -0.85, 0, 0)
        orbit.add(wisp)
      }
      tierGroups[1].add(orbit)
      animatedParts.push(orbit)

      // Tier 4+: golden halo & emerald spire
      const halo = new T.Mesh(
        new T.TorusGeometry(0.62, 0.05, 8, 24),
        new T.MeshBasicMaterial({ color: new T.Color('#80ffb8').multiplyScalar(1.45), toneMapped: false }),
      )
      halo.position.y = 2.0
      halo.rotation.x = Math.PI / 2
      tierGroups[2].add(halo)
      animatedParts.push(halo)
    }

    return { tierGroups, animatedParts }
  }
}
