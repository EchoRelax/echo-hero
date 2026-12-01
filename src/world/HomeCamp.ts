import * as T from 'three'

function createCampGlowTexture() {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255, 175, 72, 0.52)')
  grad.addColorStop(0.45, 'rgba(255, 128, 42, 0.22)')
  grad.addColorStop(1, 'rgba(255, 100, 20, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

const fireGlowTex = createCampGlowTexture()
const emberCount = 18

export class HomeCamp {
  readonly root = new T.Group()
  readonly radius: number
  private fireGroup = new T.Group()
  private outerFlame: T.Mesh
  private innerFlame: T.Mesh
  private sideTongue: T.Mesh
  private fireLight: T.PointLight
  private groundGlow: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>
  private embers: T.Points
  private emberPositions: Float32Array
  private emberSeeds: Float32Array
  private time = 0

  constructor(scene: T.Scene, private readonly scale = 1) {
    this.radius = 3.5 * scale
    this.root.scale.setScalar(scale)
    this.root.position.set(0, 0, 0)
    this.root.visible = true

    const stone = new T.MeshStandardMaterial({ color: '#929b8a', flatShading: true, roughness: 0.92 })
    const wood = new T.MeshStandardMaterial({ color: '#80513a', flatShading: true, roughness: 0.9 })
    const gold = new T.MeshStandardMaterial({ color: '#e8b75c', flatShading: true, roughness: 0.35, metalness: 0.45 })

    const ring = new T.Mesh(new T.RingGeometry(3.41, 3.5, 64), gold)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.065
    this.root.add(ring)

    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4
      const rock = new T.Mesh(new T.DodecahedronGeometry(0.2), stone)
      rock.position.set(-0.82 + Math.cos(angle) * 0.44, 0.12, -0.45 + Math.sin(angle) * 0.44)
      rock.rotation.set(i * 0.5, angle, i * 0.3)
      this.root.add(rock)
    }
    for (const yaw of [-0.6, 0.6]) {
      const log = new T.Mesh(new T.CylinderGeometry(0.09, 0.12, 0.75, 6), wood)
      log.rotation.set(Math.PI / 2, 0, yaw)
      log.position.set(-0.82, 0.15, -0.45)
      this.root.add(log)
    }

    // Living multi-layered campfire
    this.fireGroup.position.set(-0.82, 0, -0.45)
    this.root.add(this.fireGroup)

    this.outerFlame = new T.Mesh(
      new T.OctahedronGeometry(0.32, 0),
      new T.MeshBasicMaterial({ color: new T.Color('#ff7b29').multiplyScalar(1.25), toneMapped: false }),
    )
    this.outerFlame.position.set(0, 0.50, 0)
    this.outerFlame.scale.set(0.82, 1.55, 0.82)

    this.innerFlame = new T.Mesh(
      new T.OctahedronGeometry(0.20, 0),
      new T.MeshBasicMaterial({ color: new T.Color('#fff2a6').multiplyScalar(1.55), toneMapped: false }),
    )
    this.innerFlame.position.set(0.02, 0.42, 0.02)
    this.innerFlame.scale.set(0.65, 1.35, 0.65)

    this.sideTongue = new T.Mesh(
      new T.OctahedronGeometry(0.17, 0),
      new T.MeshBasicMaterial({ color: new T.Color('#ffaa38').multiplyScalar(1.3), toneMapped: false }),
    )
    this.sideTongue.position.set(-0.12, 0.42, 0.08)
    this.sideTongue.scale.set(0.55, 1.25, 0.55)

    this.groundGlow = new T.Mesh(
      new T.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({
        map: fireGlowTex,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }),
    )
    this.groundGlow.position.y = 0.072

    this.fireLight = new T.PointLight('#ff9c42', this.scale > 1 ? 15 : 8.5, this.scale > 1 ? 12 : 9.5, 1.7)
    this.fireLight.position.set(0, 0.95, 0)

    // Rising glowing fire embers
    this.emberPositions = new Float32Array(emberCount * 3)
    this.emberSeeds = new Float32Array(emberCount)
    for (let i = 0; i < emberCount; i++) {
      this.emberSeeds[i] = i / emberCount
    }
    const emberGeo = new T.BufferGeometry()
    emberGeo.setAttribute('position', new T.BufferAttribute(this.emberPositions, 3))
    emberGeo.setAttribute('aSeed', new T.BufferAttribute(this.emberSeeds, 1))
    const emberMat = new T.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        varying float vLife;
        void main() {
          float life = fract(uTime * 0.48 + aSeed);
          vLife = life;
          float angle = aSeed * 18.85 + life * 4.5;
          float radius = 0.14 + life * 0.42;
          vec3 pos = vec3(
            cos(angle) * radius,
            0.35 + life * 2.15,
            sin(angle) * radius
          );
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = mix(5.5, 1.6, life);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vLife;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.05, d);
          float alpha = core * smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife));
          vec3 col = mix(vec3(1.8, 1.35, 0.55), vec3(1.5, 0.45, 0.12), vLife);
          gl_FragColor = vec4(col, alpha * 0.92);
        }
      `,
    })
    this.embers = new T.Points(emberGeo, emberMat)
    this.embers.frustumCulled = false
    this.embers.renderOrder = 3

    this.fireGroup.add(this.outerFlame, this.innerFlame, this.sideTongue, this.groundGlow, this.fireLight, this.embers)

    const chest = new T.Mesh(new T.BoxGeometry(0.83, 0.55, 0.58), wood)
    chest.position.set(0.9, 0.3, -0.5)
    this.root.add(chest)
    for (const x of [0.65, 1.15]) {
      const strap = new T.Mesh(new T.BoxGeometry(0.09, 0.58, 0.61), gold)
      strap.position.set(x, 0.3, -0.5)
      this.root.add(strap)
    }
    scene.add(this.root)
  }

  update(dt: number, unlocked: boolean) {
    this.root.visible = true
    this.fireGroup.visible = unlocked
    if (!unlocked) return
    this.time += dt

    const flicker = Math.sin(this.time * 11.5) * 0.5 + Math.sin(this.time * 23.1 + 1.4) * 0.35 + Math.cos(this.time * 6.7) * 0.15
    this.outerFlame.scale.set(
      0.82 + flicker * 0.06,
      1.55 + flicker * 0.24,
      0.82 - flicker * 0.05,
    )
    this.outerFlame.rotation.y += dt * 0.85
    this.outerFlame.rotation.z = Math.sin(this.time * 5.2) * 0.09

    this.innerFlame.scale.set(
      0.64 - flicker * 0.05,
      1.35 + Math.sin(this.time * 14.3 + 0.8) * 0.22,
      0.64 + flicker * 0.05,
    )
    this.innerFlame.rotation.y -= dt * 1.2

    this.sideTongue.scale.y = 1.15 + Math.sin(this.time * 13.0 + 2.1) * 0.28
    this.sideTongue.rotation.z = 0.18 + Math.cos(this.time * 7.5) * 0.14

    const baseIntensity = this.scale > 1 ? 15 : 8.5
    this.fireLight.intensity = baseIntensity + flicker * (this.scale > 1 ? 2.8 : 1.7)
    this.groundGlow.material.opacity = 0.68 + flicker * 0.12
    const glowScale = 1 + flicker * 0.06
    this.groundGlow.scale.set(glowScale, 1, glowScale)

    ;(this.embers.material as T.ShaderMaterial).uniforms.uTime.value = this.time
  }

  contains(position: T.Vector3) {
    return (position.x - this.root.position.x) ** 2 + (position.z - this.root.position.z) ** 2 <= this.radius ** 2
  }
}
