import * as T from 'three'
import { effects, runes, type RuneId } from '../config/runes'
import { RootBurst } from './RootBurst'

const ringGeo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
const shardGeo = new T.OctahedronGeometry(0.14, 0)

function createShockwaveMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color('#ffffff') },
      uProgress: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    toneMapped: false,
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
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float angle = atan(vUv.y, vUv.x);
        float ripple = 0.03 * sin(angle * 7.0 + uProgress * 9.0) + 0.02 * cos(angle * 13.0 - uProgress * 6.0);
        float edge = mix(0.28, 0.96, uProgress) + ripple;
        float width = mix(0.24, 0.09, uProgress);
        float ring = smoothstep(edge - width, edge, r) * (1.0 - smoothstep(edge, edge + 0.06, r));
        float core = smoothstep(edge - width * 0.35, edge, r) * (1.0 - smoothstep(edge, edge + 0.03, r));
        float fill = (1.0 - smoothstep(0.0, edge, r)) * (1.0 - uProgress) * 0.25;
        float fade = 1.0 - smoothstep(0.55, 1.0, uProgress);
        vec3 col = mix(uColor * 1.3, vec3(1.6), core * 0.65);
        float alpha = (ring * 0.95 + fill) * fade;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
}

function createEchoWaveGeometry() {
  const segs = 28
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const span = Math.PI * 0.72
  const outerR = 1.45
  const innerR = 0.62

  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const a = (t - 0.5) * span
    const taper = Math.sin(t * Math.PI)
    const rOut = outerR * (0.72 + 0.28 * taper)
    const rIn = outerR - (outerR - innerR) * (0.15 + 0.85 * taper)
    // Forward-bowed crescent blade in XZ plane
    positions.push(Math.sin(a) * rIn, 0.68, Math.cos(a) * rIn - 0.45)
    positions.push(Math.sin(a) * rOut, 0.74 + taper * 0.14, Math.cos(a) * rOut - 0.45)
    uvs.push(t, 0, t, 1)
    if (i < segs) {
      const b = i * 2
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return geo
}

const echoWaveGeo = createEchoWaveGeometry()

function createEchoWaveMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color('#6ff7e8') },
      uAlpha: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      varying vec2 vUv;
      void main() {
        float tip = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float edge = smoothstep(0.0, 0.82, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float hotCore = smoothstep(0.68, 0.90, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        float tail = smoothstep(0.0, 0.55, vUv.y) * 0.48;
        vec3 col = mix(uColor * 1.35, vec3(1.85, 1.95, 2.0), hotCore * 0.85);
        float alpha = (edge * 0.92 + tail) * tip * uAlpha;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
}

const arcSegments = 7

function createLightningRibbon() {
  const vertexCount = (arcSegments + 1) * 2
  const positions = new Float32Array(vertexCount * 3)
  const uvs = new Float32Array(vertexCount * 2)
  const indices: number[] = []
  for (let i = 0; i <= arcSegments; i++) {
    const t = i / arcSegments
    uvs[i * 4] = t; uvs[i * 4 + 1] = 0
    uvs[i * 4 + 2] = t; uvs[i * 4 + 3] = 1
    if (i < arcSegments) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geometry.setIndex(indices)

  const material = new T.ShaderMaterial({
    uniforms: {
      uAlpha: { value: 1 },
      uColor: { value: new T.Color('#8ec8ff') },
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float across = abs(vUv.y - 0.5) * 2.0;
        float core = 1.0 - smoothstep(0.0, 0.45, across);
        float glow = 1.0 - smoothstep(0.15, 1.0, across);
        float tip = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        vec3 col = mix(uColor * 1.45, vec3(1.85, 1.95, 2.25), core);
        gl_FragColor = vec4(col, glow * tip * uAlpha);
      }
    `,
  })

  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 4
  return mesh
}

interface FlyingWaveVfx {
  mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  dirX: number
  dirZ: number
  traveled: number
  maxLength: number
  baseScale: number
}

interface ShatterShard {
  mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
}

export class SpellVfx {
  private roots: RootBurst
  private rings: { mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>; time: number; radius: number }[]
  private arcs: { mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>; time: number }[]
  private waves: FlyingWaveVfx[]
  private shards: ShatterShard[]
  private flashLight: T.PointLight
  private flashLife = 0
  private ringIndex = 0
  private arcIndex = 0
  private dropIndex = 0
  private waveIndex = 0
  private shardIndex = 0
  private drops: { ice: T.Mesh; time: number }[]

  constructor(scene: T.Object3D) {
    this.roots = new RootBurst(scene, effects.root.radius)
    this.rings = Array.from({ length: 10 }, () => {
      const mesh = new T.Mesh(ringGeo, createShockwaveMaterial())
      mesh.visible = false
      mesh.renderOrder = 3
      scene.add(mesh)
      return { mesh, time: 0, radius: 0 }
    })
    this.arcs = Array.from({ length: 10 }, () => {
      const mesh = createLightningRibbon()
      scene.add(mesh)
      return { mesh, time: 0 }
    })
    this.waves = Array.from({ length: 6 }, () => {
      const mesh = new T.Mesh(echoWaveGeo, createEchoWaveMaterial())
      mesh.visible = false
      mesh.renderOrder = 4
      scene.add(mesh)
      return { mesh, dirX: 0, dirZ: 1, traveled: 0, maxLength: effects.echo.length, baseScale: 1 }
    })
    this.shards = Array.from({ length: 48 }, () => {
      const mat = new T.MeshBasicMaterial({
        color: new T.Color('#ffaa44').multiplyScalar(1.5),
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      })
      const mesh = new T.Mesh(shardGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 4
      scene.add(mesh)
      return { mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.45 }
    })

    const crystal = new T.IcosahedronGeometry(.92, 0)
    const surface = new T.MeshStandardMaterial({
      color: '#9ee8ff',
      emissive: '#38b6ff',
      emissiveIntensity: 1.2,
      roughness: .18,
      metalness: .15,
      flatShading: true,
    })
    this.drops = Array.from({ length: 6 }, () => {
      const ice = new T.Mesh(crystal, surface)
      ice.scale.y = 1.52
      ice.visible = false
      scene.add(ice)
      return { ice, time: 0 }
    })
    this.flashLight = new T.PointLight('#ffffff', 0, 11, 1.7)
    this.flashLight.position.set(0, 1.4, 0)
    scene.add(this.flashLight)
  }

  private triggerFlash(point: T.Vector3, color: string, intensity = 14) {
    this.flashLight.position.set(point.x, 1.35, point.z)
    this.flashLight.color.set(color)
    this.flashLight.intensity = intensity
    this.flashLife = 0.24
  }

  echoWave(origin: T.Vector3, yaw: number, color: string, widthScale = 1) {
    const wave = this.waves[this.waveIndex++ % this.waves.length]
    wave.dirX = Math.sin(yaw)
    wave.dirZ = Math.cos(yaw)
    wave.traveled = 0
    wave.maxLength = effects.echo.length
    wave.baseScale = widthScale
    wave.mesh.position.set(origin.x, 0, origin.z)
    wave.mesh.rotation.y = yaw
    wave.mesh.scale.set(widthScale, 1, widthScale)
    wave.mesh.material.uniforms.uColor.value.set(color)
    wave.mesh.material.uniforms.uAlpha.value = 1
    wave.mesh.visible = true
    this.triggerFlash(origin, color, 12)
  }

  shatter(point: T.Vector3, element: 'fire' | 'ice') {
    const count = 10
    const primary = element === 'fire' ? '#ff7d2e' : '#8ef0ff'
    const secondary = element === 'fire' ? '#ffe57a' : '#e6feff'
    this.triggerFlash(point, primary, 17)
    for (let i = 0; i < count; i++) {
      const shard = this.shards[this.shardIndex++ % this.shards.length]
      const angle = (i / count) * Math.PI * 2 + this.shardIndex * 0.37
      const speed = 3.2 + (i % 4) * 1.15
      shard.mesh.position.set(point.x, 0.65, point.z)
      shard.vx = Math.cos(angle) * speed
      shard.vy = 3.6 + (i % 3) * 1.35
      shard.vz = Math.sin(angle) * speed
      shard.maxLife = 0.36 + (i % 3) * 0.08
      shard.life = shard.maxLife
      shard.mesh.material.color.set(i % 2 === 0 ? primary : secondary).multiplyScalar(1.55)
      shard.mesh.material.opacity = 1
      shard.mesh.scale.set(element === 'ice' ? 0.9 : 1.15, element === 'ice' ? 1.6 : 1.0, 0.9)
      shard.mesh.visible = true
    }
  }

  icefall(point: T.Vector3) {
    const drop = this.drops[this.dropIndex++ % this.drops.length]
    drop.time = 0
    drop.ice.visible = true
    drop.ice.rotation.set(.24, .65, .34)
    drop.ice.position.copy(point).setY(7.3)
    this.triggerFlash(point, '#7ce4ff', 12)
  }

  burst(point: T.Vector3, element: RuneId, radius: number) {
    this.triggerFlash(point, runes[element].color, 16)
    if (element === 'root') {
      this.roots.trigger(point)
      return
    }
    const ring = this.rings[this.ringIndex++ % this.rings.length]
    ring.time = 0.48
    ring.radius = radius
    ring.mesh.position.copy(point).setY(0.12)
    ring.mesh.material.uniforms.uColor.value.set(runes[element].color)
    ring.mesh.material.uniforms.uProgress.value = 0
    ring.mesh.scale.setScalar(radius * 1.05)
    ring.mesh.visible = true
  }

  arc(from: T.Vector3, to: T.Vector3) {
    const arc = this.arcs[this.arcIndex++ % this.arcs.length]
    const positions = arc.mesh.geometry.getAttribute('position') as T.BufferAttribute
    const dx = to.x - from.x
    const dz = to.z - from.z
    const len = Math.max(0.001, Math.hypot(dx, dz))
    const perpX = -dz / len
    const perpZ = dx / len
    for (let i = 0; i <= arcSegments; i++) {
      const t = i / arcSegments
      const jag = i === 0 || i === arcSegments ? 0 : ((i % 2 ? 1 : -1) * (0.24 + (i * 7 % 5) * 0.055))
      const cx = T.MathUtils.lerp(from.x, to.x, t) + perpX * jag
      const cy = 1.0 + Math.sin(t * Math.PI) * 0.62 + (i % 2 ? 0.08 : -0.05)
      const cz = T.MathUtils.lerp(from.z, to.z, t) + perpZ * jag
      const halfWidth = 0.16 + 0.09 * Math.sin(t * Math.PI)
      positions.setXYZ(i * 2, cx - perpX * halfWidth, cy, cz - perpZ * halfWidth)
      positions.setXYZ(i * 2 + 1, cx + perpX * halfWidth, cy, cz + perpZ * halfWidth)
    }
    positions.needsUpdate = true
    arc.time = 0.28
    arc.mesh.material.uniforms.uAlpha.value = 1
    arc.mesh.visible = true
    this.triggerFlash(to, '#b0d8ff', 14)
  }

  update(dt: number) {
    this.roots.update(dt)
    if (this.flashLife > 0) {
      this.flashLife = Math.max(0, this.flashLife - dt)
      this.flashLight.intensity = (this.flashLife / 0.24) * 15
    }
    for (const wave of this.waves) {
      if (!wave.mesh.visible) continue
      const step = effects.echo.speed * dt
      wave.traveled += step
      wave.mesh.position.x += wave.dirX * step
      wave.mesh.position.z += wave.dirZ * step
      const p = wave.traveled / wave.maxLength
      wave.mesh.scale.set(wave.baseScale * (1 + p * 0.35), 1, wave.baseScale * (1 + p * 0.18))
      wave.mesh.material.uniforms.uAlpha.value = 1 - T.MathUtils.smoothstep(p, 0.58, 1)
      wave.mesh.visible = p < 1
    }
    for (const shard of this.shards) {
      if (!shard.mesh.visible) continue
      shard.life = Math.max(0, shard.life - dt)
      if (shard.life <= 0) { shard.mesh.visible = false; continue }
      const t = shard.life / shard.maxLife
      shard.vy -= 12.5 * dt
      shard.mesh.position.x += shard.vx * dt
      shard.mesh.position.y = Math.max(0.08, shard.mesh.position.y + shard.vy * dt)
      shard.mesh.position.z += shard.vz * dt
      shard.mesh.rotation.x += dt * 10
      shard.mesh.rotation.y += dt * 8
      shard.mesh.material.opacity = t
      shard.mesh.scale.multiplyScalar(1 - dt * 1.1)
    }
    for (const drop of this.drops) {
      if (!drop.ice.visible) continue
      drop.time += dt
      const progress = Math.min(1, drop.time / effects.ice.delay)
      drop.ice.position.y = 7.3 - 6.6 * progress ** 2
      drop.ice.rotation.y += dt * 4.5
      drop.ice.rotation.z += dt * 1.3
      drop.ice.visible = progress < 1
    }
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue
      ring.time = Math.max(0, ring.time - dt)
      ring.mesh.visible = ring.time > 0
      ring.mesh.material.uniforms.uProgress.value = 1 - ring.time / 0.48
    }
    for (const arc of this.arcs) {
      if (!arc.mesh.visible) continue
      arc.time = Math.max(0, arc.time - dt)
      arc.mesh.visible = arc.time > 0
      arc.mesh.material.uniforms.uAlpha.value = arc.time / 0.28
    }
  }

  clear() {
    this.roots.clear()
    this.flashLife = 0
    this.flashLight.intensity = 0
    for (const effect of [...this.rings, ...this.arcs]) effect.mesh.visible = false
    for (const drop of this.drops) drop.ice.visible = false
    for (const wave of this.waves) wave.mesh.visible = false
    for (const shard of this.shards) shard.mesh.visible = false
  }
}
