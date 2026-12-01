import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { camps } from '../config/camps'
import { radialPoint, zonePoint, zones, type Zone } from '../config/zones'

export interface AnimatedFeature {
  update(dt: number, time: number): void
}

/**
 * Builds scenic cobblestone / dirt stepping pathways, dramatic Elite Den lairs,
 * and 3 iconic monumental biome landmarks (one per biome).
 */
export function buildWorldFeatures(
  scene: T.Scene,
  block: (x: number, z: number, radius: number) => void,
): AnimatedFeature[] {
  const animated: AnimatedFeature[] = []

  for (const zone of zones) {
    buildBiomePaths(scene, zone)
    animated.push(...buildEliteDen(scene, zone, block))
    animated.push(...buildMajorLandmark(scene, zone, block))
  }
  return animated
}

function buildBiomePaths(scene: T.Scene, zone: Zone) {
  const stoneColor = zone.id === 'valley' ? ['#c9b584', '#b5a676', '#a89a6e']
    : zone.id === 'canyon' ? ['#8f614d', '#7a5244', '#a87458']
    : ['#7d709c', '#6a5d87', '#9486b5']

  const boss = zonePoint(zone, 0, zone.arena)
  const local = camps.filter(c => c.zone === zone.id)
  const core = local.filter(c => !c.eliteDen && Math.abs(c.side) <= 12).sort((a, b) => a.depth - b.depth)
  const den = local.find(c => c.eliteDen)

  const mainRoute = [radialPoint(zone, 0, 10.5), ...core, boss]
  const segments: [{ x: number; z: number }, { x: number; z: number }][] = []
  for (let i = 1; i < mainRoute.length; i++) segments.push([mainRoute[i - 1], mainRoute[i]])
  if (den && core.length >= 3) segments.push([core[2], den])

  const pieces: T.BufferGeometry[] = []
  const transform = new T.Object3D()
  let seed = zone.id === 'valley' ? 11 : zone.id === 'canyon' ? 37 : 73
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }

  for (const [a, b] of segments) {
    const dx = b.x - a.x
    const dz = b.z - a.z
    const dist = Math.hypot(dx, dz)
    const steps = Math.max(3, Math.floor(dist / 1.85))
    const perpX = -dz / Math.max(0.01, dist)
    const perpZ = dx / Math.max(0.01, dist)

    for (let i = 1; i < steps; i++) {
      const t = i / steps
      const wobble = Math.sin(t * Math.PI * 2 + seed * 0.01) * 0.45
      const cx = a.x + dx * t + perpX * wobble
      const cz = a.z + dz * t + perpZ * wobble

      // Cluster of 1-2 flat stepping slabs
      const stones = i % 2 === 0 ? 2 : 1
      for (let s = 0; s < stones; s++) {
        const ox = (rand() - 0.5) * 0.85
        const oz = (rand() - 0.5) * 0.85
        const r = 0.42 + rand() * 0.34
        const slab = new T.CylinderGeometry(r * 0.9, r, 0.04, 6).toNonIndexed()
        slab.deleteAttribute('uv')
        transform.position.set(cx + ox, 0.02, cz + oz)
        transform.rotation.set(0, rand() * Math.PI * 2, 0)
        transform.scale.set(1.15, 1, 0.85)
        transform.updateMatrix()
        slab.applyMatrix4(transform.matrix)
        const tint = new T.Color(stoneColor[Math.floor(rand() * stoneColor.length)])
        const colors = new Float32Array(slab.getAttribute('position').count * 3)
        for (let k = 0; k < colors.length; k += 3) tint.toArray(colors, k)
        slab.setAttribute('color', new T.BufferAttribute(colors, 3))
        pieces.push(slab)
      }
    }
  }

  if (!pieces.length) return
  const merged = mergeGeometries(pieces)!
  pieces.forEach(p => p.dispose())
  const mesh = new T.Mesh(
    merged,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }),
  )
  mesh.userData.noCastShadow = true
  mesh.receiveShadow = true
  scene.add(mesh)
}

function buildEliteDen(
  scene: T.Scene,
  zone: Zone,
  block: (x: number, z: number, radius: number) => void,
): AnimatedFeature[] {
  const den = camps.find(c => c.zone === zone.id && c.eliteDen)
  if (!den) return []

  const group = new T.Group()
  group.position.set(den.x, 0, den.z)

  // Glowing golden-amber danger ring on ground
  const ringMat = new T.MeshBasicMaterial({
    color: new T.Color('#ffd052').multiplyScalar(1.35),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    toneMapped: false,
  })
  const ring = new T.Mesh(new T.RingGeometry(4.75, 5.15, 40).rotateX(-Math.PI / 2), ringMat)
  ring.position.y = 0.045
  group.add(ring)

  // Outer carved stone circle of 5 menacing monoliths
  const stoneColor = zone.id === 'valley' ? '#586958' : zone.id === 'canyon' ? '#573d3d' : '#53456e'
  const stoneMat = new T.MeshStandardMaterial({ color: stoneColor, flatShading: true, roughness: 0.9 })
  const brazierMat = new T.MeshBasicMaterial({
    color: new T.Color(zone.id === 'ruins' ? '#b38aff' : '#ff9f38').multiplyScalar(1.45),
    toneMapped: false,
  })
  const embers: T.Object3D[] = []

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.35
    const px = Math.cos(a) * 5.6
    const pz = Math.sin(a) * 5.6
    const h = 1.65 + (i % 2) * 0.55
    const pillar = new T.Mesh(new T.CylinderGeometry(0.32, 0.54, h, 5), stoneMat)
    pillar.position.set(px, h * 0.5, pz)
    pillar.rotation.set((i % 2 ? 0.08 : -0.06), a, 0.07)
    pillar.castShadow = true
    pillar.receiveShadow = true
    group.add(pillar)

    const ember = new T.Mesh(new T.OctahedronGeometry(0.19, 0), brazierMat)
    ember.position.set(px, h + 0.32, pz)
    group.add(ember)
    embers.push(ember)

    block(den.x + px, den.z + pz, 0.58)
  }

  scene.add(group)
  return [{
    update(_dt, time) {
      ringMat.opacity = 0.48 + Math.sin(time * 2.8) * 0.16
      for (let i = 0; i < embers.length; i++) {
        embers[i].rotation.y = time * 1.8 + i
        embers[i].scale.setScalar(0.9 + Math.sin(time * 4.2 + i * 1.3) * 0.16)
      }
    },
  }]
}

function buildMajorLandmark(
  scene: T.Scene,
  zone: Zone,
  block: (x: number, z: number, radius: number) => void,
): AnimatedFeature[] {
  const animated: AnimatedFeature[] = []
  const group = new T.Group()

  if (zone.id === 'valley') {
    // Iconic Landmark 1: Overgrown Ancient Watchtower Ruin
    const p = radialPoint(zone, -18, 19.5)
    group.position.set(p.x, 0, p.z)
    group.rotation.y = 0.65

    const stone = new T.MeshStandardMaterial({ color: '#838c7c', flatShading: true, roughness: 0.94 })
    const moss = new T.MeshStandardMaterial({ color: '#5c8c42', flatShading: true, roughness: 0.92 })
    const wood = new T.MeshStandardMaterial({ color: '#785038', flatShading: true, roughness: 0.9 })

    const base = new T.Mesh(new T.CylinderGeometry(1.75, 2.05, 1.4, 8), stone)
    base.position.y = 0.7
    base.castShadow = true; base.receiveShadow = true
    const mid = new T.Mesh(new T.CylinderGeometry(1.45, 1.65, 2.3, 8), stone)
    mid.position.y = 2.45
    mid.castShadow = true; mid.receiveShadow = true
    group.add(base, mid)

    // Mossy cap & broken battlements
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      const h = i % 2 === 0 ? 0.75 : 0.42
      const merlon = new T.Mesh(new T.BoxGeometry(0.62, h, 0.42), i === 2 ? moss : stone)
      merlon.position.set(Math.cos(a) * 1.32, 3.6 + h * 0.5, Math.sin(a) * 1.32)
      merlon.rotation.y = -a
      merlon.castShadow = true
      group.add(merlon)
    }
    const mossPatch = new T.Mesh(new T.DodecahedronGeometry(0.95, 0), moss)
    mossPatch.position.set(1.2, 1.15, 0.75)
    mossPatch.scale.set(1.1, 0.65, 0.9)
    mossPatch.castShadow = true
    group.add(mossPatch)

    // Timber crane beam with glowing golden lantern
    const beam = new T.Mesh(new T.BoxGeometry(0.18, 0.18, 1.8), wood)
    beam.position.set(0, 3.35, 1.4)
    beam.castShadow = true
    const lantern = new T.Mesh(
      new T.OctahedronGeometry(0.26, 0),
      new T.MeshBasicMaterial({ color: new T.Color('#ffd870').multiplyScalar(1.5), toneMapped: false }),
    )
    lantern.position.set(0, 2.85, 2.15)
    const light = new T.PointLight('#ffbd59', 8, 9, 1.7)
    light.position.copy(lantern.position)
    group.add(beam, lantern, light)

    block(p.x, p.z, 2.15)
    animated.push({
      update(_dt, time) {
        lantern.position.y = 2.85 + Math.sin(time * 2.5) * 0.08
        lantern.rotation.y = time * 1.1
        light.intensity = 7.5 + Math.sin(time * 7.2) * 1.4
      },
    })
  } else if (zone.id === 'canyon') {
    // Iconic Landmark 2: Molten Magma Fissure & Obsidian Crown
    const p = radialPoint(zone, -18, 22)
    group.position.set(p.x, 0, p.z)
    group.rotation.y = -0.45

    const obsidian = new T.MeshStandardMaterial({ color: '#3b2e38', flatShading: true, roughness: 0.72, metalness: 0.2 })
    const bone = new T.MeshStandardMaterial({ color: '#d9caa5', flatShading: true, roughness: 0.88 })
    const lavaMat = new T.MeshBasicMaterial({
      color: new T.Color('#ff661a').multiplyScalar(1.45),
      toneMapped: false,
    })

    const crater = new T.Mesh(new T.RingGeometry(1.75, 2.85, 10).rotateX(-Math.PI / 2), obsidian)
    crater.position.y = 0.06
    crater.userData.noCastShadow = true
    const lavaPool = new T.Mesh(new T.CircleGeometry(1.9, 12).rotateX(-Math.PI / 2), lavaMat)
    lavaPool.position.y = 0.045
    lavaPool.userData.noCastShadow = true
    const glow = new T.PointLight('#ff6e24', 11, 11, 1.6)
    glow.position.set(0, 1.2, 0)
    group.add(crater, lavaPool, glow)

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const spire = new T.Mesh(new T.ConeGeometry(0.58, 1.9 + (i % 3) * 0.75, 5), obsidian)
      spire.position.set(Math.cos(a) * 2.4, 0.9, Math.sin(a) * 2.4)
      spire.rotation.set(Math.sin(a) * 0.25, a, -Math.cos(a) * 0.25)
      spire.castShadow = true; spire.receiveShadow = true
      group.add(spire)
    }
    // Giant bleached titan ribs arching over the lava crater
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const rib = new T.Mesh(new T.CylinderGeometry(0.12, 0.22, 2.7, 6), bone)
        rib.position.set(side * 1.45, 1.25, (i - 1) * 0.95)
        rib.rotation.z = side * 0.55
        rib.castShadow = true
        group.add(rib)
      }
    }

    block(p.x, p.z, 2.65)
    animated.push({
      update(_dt, time) {
        const pulse = 1.35 + Math.sin(time * 3.1) * 0.18
        lavaMat.color.set('#ff661a').multiplyScalar(pulse)
        glow.intensity = 9.5 + Math.sin(time * 3.1) * 2.5
      },
    })
  } else {
    // Iconic Landmark 3: Levitating Storm Monolith
    const p = radialPoint(zone, -18, 22)
    group.position.set(p.x, 0, p.z)

    const slate = new T.MeshStandardMaterial({ color: '#584c73', flatShading: true, roughness: 0.85 })
    const crystalMat = new T.MeshStandardMaterial({
      color: '#9ee8ff',
      emissive: '#4c7dff',
      emissiveIntensity: 1.25,
      roughness: 0.18,
      metalness: 0.25,
      flatShading: true,
    })

    const dais = new T.Mesh(new T.CylinderGeometry(2.1, 2.5, 0.45, 8), slate)
    dais.position.y = 0.22
    dais.castShadow = true; dais.receiveShadow = true
    group.add(dais)

    const monolith = new T.Mesh(new T.OctahedronGeometry(1.15, 0), crystalMat)
    monolith.scale.set(0.75, 2.15, 0.75)
    monolith.position.y = 2.9
    monolith.castShadow = true

    const ring = new T.Mesh(
      new T.TorusGeometry(1.85, 0.075, 8, 32),
      new T.MeshBasicMaterial({ color: new T.Color('#9cd8ff').multiplyScalar(1.45), toneMapped: false }),
    )
    ring.position.y = 2.75
    ring.rotation.x = 1.22

    const light = new T.PointLight('#84c8ff', 11, 12, 1.6)
    light.position.set(0, 2.8, 0)
    group.add(monolith, ring, light)

    block(p.x, p.z, 2.35)
    animated.push({
      update(dt, time) {
        monolith.rotation.y += dt * 0.65
        monolith.position.y = 2.9 + Math.sin(time * 2.1) * 0.26
        ring.rotation.z -= dt * 1.1
        ring.rotation.y += dt * 0.5
      },
    })
  }

  scene.add(group)
  return animated
}
