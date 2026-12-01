import * as T from 'three'
import { glacierArenaRadius } from '../config/glacier'
import { configureShadows } from '../effects/GraphicsPipeline'
import { World } from './World'
import { applyGroundDetail, createGlacierIceMaterial } from './WorldShaders'

const snow = applyGroundDetail(new T.MeshStandardMaterial({ color: '#c6deee', flatShading: true, roughness: .92 }), 'snow')
const rock = new T.MeshStandardMaterial({ color: '#4c6483', flatShading: true, roughness: .82 })
const ice = new T.MeshStandardMaterial({ color: '#70bddc', flatShading: true, roughness: .22, metalness: .22 })
const glowIce = new T.MeshBasicMaterial({ color: new T.Color('#8eeeff').multiplyScalar(1.35), toneMapped: false })
const lake = createGlacierIceMaterial()
const pine = new T.MeshStandardMaterial({ color: '#4d7f91', flatShading: true })
const timber = new T.MeshStandardMaterial({ color: '#645068', flatShading: true })
const boulder = new T.IcosahedronGeometry(1, 0)
const needle = new T.ConeGeometry(1, 1, 5)
const floor = new T.CircleGeometry(1, 64).rotateX(-Math.PI / 2)
const box = new T.BoxGeometry(1, 1, 1)

function mesh(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material,
  x: number, y: number, z: number, sx: number, sy: number, sz: number) {
  const result = new T.Mesh(geometry, material)
  result.position.set(x, y, z)
  result.scale.set(sx, sy, sz)
  parent.add(result)
  return result
}

export class GlacierWorld extends World {
  private readonly snowFog = new T.FogExp2('#96b8cc', .012)
  private readonly flakes = new Float32Array(360 * 3)
  private readonly snowGeometry = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(this.flakes, 3))
  private readonly snowMaterial = new T.PointsMaterial({ color: '#e8fcff', size: .13, transparent: true, opacity: .72, depthWrite: false })
  private readonly obeliskCrystals: T.Object3D[] = []
  private weatherTime = 0
  private readonly random = T.MathUtils.seededRandom

  constructor() {
    super(false)
    this.random(2483)
    this.scene.background = new T.Color('#8ab0c8')
    this.scene.fog = this.snowFog
    this.sky.color.set('#d8f0ff')
    this.sky.groundColor.set('#596e8c')
    this.sky.intensity = 0.85
    this.sun.color.set('#eef6ff')
    this.sun.intensity = 1.15
    this.rimLight.color.set('#8ec4e8')
    this.rimLight.intensity = 0.22

    // Deep abyss floor
    const baseRock = mesh(this.scene, floor, rock, 0, -.92, 0, 88, 1, 88)
    baseRock.userData.noCastShadow = true

    // Circular colosseum snowy outer floor + frozen ice combat center
    const snowFloor = mesh(this.scene, floor, snow, 0, -.01, 0, glacierArenaRadius + 2.2, 1, glacierArenaRadius + 2.2)
    snowFloor.userData.noCastShadow = true

    const iceFloor = mesh(this.scene, floor, lake, 0, .012, 0, 12.2, 1, 12.2)
    iceFloor.userData.noCastShadow = true

    // Crisp snow & runic arena rings
    const innerRim = new T.RingGeometry(11.8, 12.35, 64).rotateX(-Math.PI / 2)
    const innerRimMesh = mesh(this.scene, innerRim, snow, 0, .025, 0, 1, 1, 1)
    innerRimMesh.userData.noCastShadow = true

    const outerRim = new T.RingGeometry(glacierArenaRadius - 0.15, glacierArenaRadius + 0.35, 64).rotateX(-Math.PI / 2)
    const outerRimMesh = mesh(this.scene, outerRim, ice, 0, .028, 0, 1, 1, 1)
    outerRimMesh.userData.noCastShadow = true

    // Dramatic encircling snow-capped cliffs
    for (let i = 0; i < 34; i++) {
      const angle = (i / 34) * Math.PI * 2
      const dist = glacierArenaRadius + 2.6 + this.random() * 1.6
      const px = Math.cos(angle) * dist
      const pz = Math.sin(angle) * dist
      const size = 1.8 + this.random() * 2.4
      const cliff = mesh(this.scene, boulder, rock, px, size * .58, pz, size, size * 1.35, size)
      cliff.rotation.y = angle
      mesh(this.scene, boulder, snow, px, size * 1.4, pz, size * .86, size * .36, size * .86)
    }

    // 10 towering glowing ice obelisks framing the Wave Arena
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2 + Math.PI * 0.1
      const dist = glacierArenaRadius + 1.25
      const px = Math.cos(angle) * dist
      const pz = Math.sin(angle) * dist
      const pillar = mesh(this.scene, boulder, rock, px, 1.35, pz, 1.15, 2.7, 1.15)
      pillar.rotation.z = Math.cos(angle) * .18
      mesh(this.scene, needle, ice, px, 3.35, pz, .78, 2.35, .78)
      const crystal = mesh(this.scene, new T.OctahedronGeometry(0.32, 0), glowIce, px, 4.95, pz, 1, 1.5, 1)
      this.obeliskCrystals.push(crystal)
    }

    // Scenic snow-covered pines outside the arena wall
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2 + this.random() * 0.18
      const dist = glacierArenaRadius + 5.2 + this.random() * 6.5
      const x = Math.cos(angle) * dist
      const z = Math.sin(angle) * dist
      const height = 2.8 + this.random() * 2.2
      mesh(this.scene, box, timber, x, height * .24, z, .28, height * .48, .28)
      for (let tier = 0; tier < 3; tier++) {
        const radius = (1.06 - tier * .21) * height / 3
        mesh(this.scene, needle, pine, x, height * (.41 + tier * .2), z, radius, height * .53, radius)
        mesh(this.scene, needle, snow, x, height * (.51 + tier * .2), z, radius * .83, height * .44, radius * .83)
      }
    }

    // Cracked ice details across the frozen combat floor
    const points: number[] = []
    for (let i = 0; i < 42; i++) {
      const angle = this.random() * Math.PI * 2
      const span = 0.2 + this.random() * 0.72
      const x = Math.cos(angle) * span * 11
      const z = Math.sin(angle) * span * 11
      points.push(x, .03, z, x + 0.9, .03, z - 0.95, x + 0.9, .03, z - 0.95, x + 1.9, .03, z - 0.75)
    }
    const crackGeo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3))
    this.scene.add(new T.LineSegments(crackGeo, new T.LineBasicMaterial({ color: '#dff9ff', transparent: true, opacity: .48 })))

    // Snowfall particles
    const snowPoints = new T.Points(this.snowGeometry, this.snowMaterial)
    snowPoints.frustumCulled = false
    snowPoints.name = 'Glacier snowfall'
    this.scene.add(snowPoints)
    for (let i = 0; i < this.flakes.length; i += 3) {
      this.flakes[i] = this.random() * 36 - 18
      this.flakes[i + 1] = this.random() * 11
      this.flakes[i + 2] = this.random() * 36 - 18
    }
    configureShadows(this.scene, true, true)
  }

  override animate(dt: number) {
    super.animate(dt)
    lake.uniforms.uTime.value += dt
    for (let i = 0; i < this.obeliskCrystals.length; i++) {
      const c = this.obeliskCrystals[i]
      c.rotation.y += dt * 1.1
      c.position.y = 4.95 + Math.sin(this.weatherTime * 2.4 + i * 0.9) * 0.22
    }
  }

  get gusting() { return this.weatherTime % 36 >= 22 }

  weather(dt: number, focus: T.Vector3) {
    this.weatherTime += dt
    const wind = this.gusting ? 1 : .28
    this.snowFog.density = T.MathUtils.damp(this.snowFog.density, this.gusting ? .021 : .012, 1.5, dt)
    this.snowMaterial.opacity = .36 + wind * .38
    for (let i = 0; i < this.flakes.length; i += 3) {
      this.flakes[i] = focus.x + T.MathUtils.euclideanModulo(this.flakes[i] - focus.x + 18 + dt * 5 * wind, 36) - 18
      this.flakes[i + 1] = T.MathUtils.euclideanModulo(this.flakes[i + 1] - dt * (1 + wind), 11)
      this.flakes[i + 2] = focus.z + T.MathUtils.euclideanModulo(this.flakes[i + 2] - focus.z + 18 + dt * wind, 36) - 18
    }
    this.snowGeometry.getAttribute('position').needsUpdate = true
  }

  protected override playable(x: number, z: number, radius: number) {
    return x * x + z * z <= (glacierArenaRadius - radius) ** 2
  }
}
