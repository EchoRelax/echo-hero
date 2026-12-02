import * as T from 'three'
import { radialPoint, zones } from '../config/zones'
import { getLanguage, t } from '../i18n'
import { adIcon } from '../ui/CartoonIcons'

export type ShrineKind = 'fury' | 'fortune' | 'vitality'

export interface ShrineBuff {
  kind: ShrineKind
  name: string
  summary: string
  color: string
  duration: number
}

export const shrineMeta: Record<ShrineKind, ShrineBuff> = {
  fury: { kind: 'fury', name: 'Shrine of Fury', summary: '+50% damage & +40% attack speed', color: '#ff643d', duration: 30 },
  fortune: { kind: 'fortune', name: 'Shrine of Fortune', summary: '2× gold & wide loot magnet', color: '#ffd54a', duration: 30 },
  vitality: { kind: 'vitality', name: 'Shrine of Vitality', summary: 'Full heal & +30% movement speed', color: '#4ff2c4', duration: 30 },
}

export const shrineCooldownSeconds = 180 // 3 minutes; instant refresh via rewarded ad
const activationRadius = 2.25
const activationTime = 0.75

interface ShrinePlacement {
  id: string
  zoneIndex: number
  kind: ShrineKind
  side: number
  depth: number
}

const placements: readonly ShrinePlacement[] = [
  // Green Valley
  { id: 'v-vitality', zoneIndex: 0, kind: 'vitality', side: 13.5, depth: 32 },
  { id: 'v-fury', zoneIndex: 0, kind: 'fury', side: -16.5, depth: 47 },
  { id: 'v-fortune', zoneIndex: 0, kind: 'fortune', side: 23.0, depth: 30 },
  // Ash Canyon
  { id: 'c-fury', zoneIndex: 1, kind: 'fury', side: 14.0, depth: 34 },
  { id: 'c-vitality', zoneIndex: 1, kind: 'vitality', side: -16.5, depth: 48 },
  { id: 'c-fortune', zoneIndex: 1, kind: 'fortune', side: 23.0, depth: 30 },
  // Storm Ruins
  { id: 'r-fortune', zoneIndex: 2, kind: 'fortune', side: 14.0, depth: 34 },
  { id: 'r-fury', zoneIndex: 2, kind: 'fury', side: -16.5, depth: 48 },
  { id: 'r-vitality', zoneIndex: 2, kind: 'vitality', side: 23.0, depth: 30 },
]

export function shrineWorldPoints() {
  return placements.map(item => radialPoint(zones[item.zoneIndex], item.side, item.depth))
}

const padGeo = new T.PlaneGeometry(activationRadius * 2, activationRadius * 2).rotateX(-Math.PI / 2)

function createShrineRingMaterial(hex: string) {
  return new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color(hex) },
      uProgress: { value: 0 },
      uReady: { value: 1 },
      uTime: { value: 0 },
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
      uniform vec3 uColor;
      uniform float uProgress;
      uniform float uReady;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float angle = fract((atan(vUv.x, -vUv.y) / 6.2831853) + 1.0);
        float outer = smoothstep(0.84, 0.90, r) * (1.0 - smoothstep(0.95, 1.0, r));
        float arc = smoothstep(0.75, 0.83, r) * (1.0 - smoothstep(0.95, 1.0, r)) * step(angle, max(0.001, uProgress));
        float inner = (1.0 - smoothstep(0.0, 0.82, r)) * 0.14 * uReady;
        float pulse = 0.82 + 0.18 * sin(uTime * 3.8);
        vec3 col = mix(vec3(0.35, 0.42, 0.55), uColor * 1.25, uReady);
        col = mix(col, vec3(1.5), arc * 0.65);
        float alpha = outer * (uReady > 0.5 ? 0.72 * pulse : 0.30) + inner + arc * 0.9;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  })
}

interface ShrineNode {
  id: string
  kind: ShrineKind
  root: T.Group
  crystal: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  halo: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  light: T.PointLight
  padMat: T.ShaderMaterial
  position: T.Vector3
  cooldown: number
  charge: number
  label: HTMLElement
  titleEl: HTMLElement
  subEl: HTMLElement
  lastKey: string
}

function formatCooldown(seconds: number) {
  const total = Math.ceil(seconds)
  const mins = Math.floor(total / 60)
  const secs = String(total % 60).padStart(2, '0')
  return `${mins}:${secs}`
}

export class WorldShrines {
  readonly root = new T.Group()
  private shrines: ShrineNode[] = []
  private labelLayer: HTMLElement
  private adButton: HTMLButtonElement
  private activeAdShrine?: ShrineNode
  private projected = new T.Vector3()
  private time = 0
  private visible = true

  constructor(
    scene: T.Scene,
    uiRoot: HTMLElement,
    block: (x: number, z: number, radius: number) => void,
    onRequestAdRefresh: (shrineId: string) => void,
  ) {
    this.root.name = 'WorldShrines'
    scene.add(this.root)

    this.labelLayer = document.createElement('div')
    this.labelLayer.className = 'shrine-labels'
    this.labelLayer.setAttribute('aria-hidden', 'true')
    uiRoot.append(this.labelLayer)

    this.adButton = document.createElement('button')
    this.adButton.type = 'button'
    this.adButton.className = 'shrine-ad-refresh'
    this.adButton.hidden = true
    this.adButton.addEventListener('click', () => {
      if (this.activeAdShrine) onRequestAdRefresh(this.activeAdShrine.id)
    })
    uiRoot.append(this.adButton)

    const stoneMat = new T.MeshStandardMaterial({ color: '#6b7585', flatShading: true, roughness: 0.88 })
    const darkStone = new T.MeshStandardMaterial({ color: '#444c5c', flatShading: true, roughness: 0.9 })

    for (const item of placements) {
      const zone = zones[item.zoneIndex]
      const pt = radialPoint(zone, item.side, item.depth)
      const meta = shrineMeta[item.kind]

      const group = new T.Group()
      group.position.set(pt.x, 0, pt.z)

      const padMat = createShrineRingMaterial(meta.color)
      const pad = new T.Mesh(padGeo, padMat)
      pad.position.y = 0.048
      pad.userData.noCastShadow = true
      group.add(pad)

      // Stepped carved stone altar
      const base = new T.Mesh(new T.CylinderGeometry(0.75, 0.95, 0.34, 6), darkStone)
      base.position.y = 0.17
      base.castShadow = true; base.receiveShadow = true
      const plinth = new T.Mesh(new T.CylinderGeometry(0.46, 0.62, 0.72, 6), stoneMat)
      plinth.position.y = 0.66
      plinth.castShadow = true; plinth.receiveShadow = true
      group.add(base, plinth)

      // 3 angled surround runestones
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5
        const pillar = new T.Mesh(new T.BoxGeometry(0.24, 0.88, 0.24), stoneMat)
        pillar.position.set(Math.cos(a) * 0.92, 0.44, Math.sin(a) * 0.92)
        pillar.rotation.set(Math.sin(a) * 0.16, -a, -Math.cos(a) * 0.16)
        pillar.castShadow = true; pillar.receiveShadow = true
        group.add(pillar)
      }

      // Levitating HDR shrine crystal
      const crystalMat = new T.MeshStandardMaterial({
        color: meta.color,
        emissive: meta.color,
        emissiveIntensity: 1.25,
        roughness: 0.18,
        metalness: 0.2,
        flatShading: true,
      })
      const crystal = new T.Mesh(new T.OctahedronGeometry(0.42, 0), crystalMat)
      crystal.scale.set(0.82, 1.55, 0.82)
      crystal.position.y = 1.75
      crystal.castShadow = true

      const haloMat = new T.MeshBasicMaterial({
        color: new T.Color(meta.color).multiplyScalar(1.4),
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      })
      const halo = new T.Mesh(new T.TorusGeometry(0.74, 0.042, 8, 24), haloMat)
      halo.position.y = 1.72
      halo.rotation.x = 1.18

      const light = new T.PointLight(meta.color, 7.5, 8.5, 1.7)
      light.position.set(0, 1.85, 0)
      group.add(crystal, halo, light)

      block(pt.x, pt.z, 0.95)
      this.root.add(group)

      const label = document.createElement('div')
      label.className = 'shrine-label'
      label.dataset.kind = item.kind
      label.hidden = true
      label.innerHTML = `<strong class="shrine-title"></strong><span class="shrine-sub"></span>`
      this.labelLayer.append(label)

      this.shrines.push({
        id: item.id,
        kind: item.kind,
        root: group,
        crystal,
        halo,
        light,
        padMat,
        position: group.position,
        cooldown: 0,
        charge: 0,
        label,
        titleEl: label.querySelector('.shrine-title')!,
        subEl: label.querySelector('.shrine-sub')!,
        lastKey: '',
      })
    }
  }

  setVisible(visible: boolean) {
    this.visible = visible
    this.labelLayer.hidden = !visible
    if (!visible) this.adButton.hidden = true
  }

  getCooldowns(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const node of this.shrines) {
      if (node.cooldown > 0.5) out[node.id] = Math.ceil(node.cooldown)
    }
    return out
  }

  restoreCooldowns(saved?: Record<string, number>) {
    if (!saved) return
    for (const node of this.shrines) {
      const value = saved[node.id]
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        node.cooldown = Math.min(shrineCooldownSeconds, value)
      }
    }
  }

  /** Instantly resets a shrine's cooldown (called after rewarded ad completes) and returns its buff info. */
  instantActivate(shrineId: string): { buff: ShrineBuff; position: T.Vector3 } | undefined {
    const node = this.shrines.find(s => s.id === shrineId)
    if (!node) return undefined
    node.cooldown = shrineCooldownSeconds
    node.charge = 0
    return { buff: shrineMeta[node.kind], position: node.position }
  }

  update(
    dt: number,
    playerPos: T.Vector3,
    camera: T.Camera,
    uiRoot: HTMLElement,
    active: boolean,
    adsEnabled: boolean,
    onActivate: (buff: ShrineBuff, position: T.Vector3) => void,
  ) {
    this.time += dt
    let nearestCooling: ShrineNode | undefined

    for (const node of this.shrines) {
      if (node.cooldown > 0) node.cooldown = Math.max(0, node.cooldown - dt)
      const ready = node.cooldown <= 0

      // Animate crystal & halo based on readiness
      node.padMat.uniforms.uTime.value = this.time
      node.padMat.uniforms.uReady.value = ready ? 1 : 0
      node.crystal.rotation.y += dt * (ready ? 1.5 : 0.25)
      node.crystal.position.y = (ready ? 1.78 : 1.32) + Math.sin(this.time * (ready ? 2.8 : 1.2)) * (ready ? 0.14 : 0.04)
      node.crystal.material.emissiveIntensity = ready ? 1.25 : 0.14
      node.halo.visible = ready
      if (ready) {
        node.halo.rotation.z -= dt * 1.4
        node.halo.rotation.y += dt * 0.7
      }
      node.light.intensity = ready ? 7.5 + Math.sin(this.time * 3.5) * 1.2 : 0

      const distSq = (playerPos.x - node.position.x) ** 2 + (playerPos.z - node.position.z) ** 2
      const insidePad = active && distSq <= (activationRadius + 0.35) ** 2

      if (insidePad && ready) {
        node.charge = Math.min(activationTime, node.charge + dt)
        if (node.charge >= activationTime) {
          node.charge = 0
          node.cooldown = shrineCooldownSeconds
          onActivate(shrineMeta[node.kind], node.position)
        }
      } else {
        node.charge = Math.max(0, node.charge - dt * 2.5)
      }

      if (insidePad && !ready && adsEnabled) {
        nearestCooling = node
      }

      node.padMat.uniforms.uProgress.value = ready ? node.charge / activationTime : 0
      this.updateLabel(node, distSq, camera, uiRoot, active)
    }

    // Show rewarded-ad refresh prompt when standing near a cooling shrine
    this.activeAdShrine = nearestCooling
    if (this.visible && active && nearestCooling) {
      const meta = shrineMeta[nearestCooling.kind]
      const label = `${adIcon}<span>${t`Refresh ${meta.name}`} (${formatCooldown(nearestCooling.cooldown)})</span>`
      if (this.adButton.innerHTML !== label) this.adButton.innerHTML = label
      this.adButton.hidden = false
    } else {
      this.adButton.hidden = true
    }
  }

  private updateLabel(
    node: ShrineNode,
    distSq: number,
    camera: T.Camera,
    uiRoot: HTMLElement,
    active: boolean,
  ) {
    if (!this.visible || !active || distSq > 15 ** 2) {
      node.label.hidden = true
      return
    }
    this.projected.set(node.position.x, 2.55, node.position.z).project(camera)
    if (this.projected.z < -1 || this.projected.z > 1 || Math.abs(this.projected.x) > 1.05 || Math.abs(this.projected.y) > 1.05) {
      node.label.hidden = true
      return
    }
    node.label.hidden = false
    const x = (this.projected.x + 1) * uiRoot.clientWidth / 2
    const y = (1 - this.projected.y) * uiRoot.clientHeight / 2
    node.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`

    const ready = node.cooldown <= 0
    const meta = shrineMeta[node.kind]
    const cdText = ready ? '' : formatCooldown(node.cooldown)
    const key = `${ready}:${cdText}:${getLanguage()}`
    if (node.lastKey !== key) {
      node.lastKey = key
      node.label.classList.toggle('cooling', !ready)
      node.titleEl.textContent = t(meta.name)
      node.subEl.textContent = ready ? t(meta.summary) : t`Cooldown ${cdText}`
    }
  }
}
