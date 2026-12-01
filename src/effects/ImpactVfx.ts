import * as T from 'three'

function sparkTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const glow = context.createRadialGradient(32, 32, 0, 32, 32, 31)
  glow.addColorStop(0, '#fff7c2ff')
  glow.addColorStop(0.45, '#ffbe55d0')
  glow.addColorStop(1, '#ff9a3400')
  context.fillStyle = glow
  context.fillRect(0, 0, 64, 64)
  for (const [radius, color] of [[28, '#fb8a37'], [22, '#ffcd68'], [16, '#fff7bd']] as const) {
    context.fillStyle = color
    context.beginPath()
    for (let i = 0; i < 12; i++) {
      const angle = i / 12 * Math.PI * 2
      const length = radius * (i % 2 ? 0.39 : 1)
      const x = 32 + Math.cos(angle) * length
      const y = 32 + Math.sin(angle) * length
      if (i === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    }
    context.closePath()
    context.fill()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

const emberGeo = new T.OctahedronGeometry(0.085, 0)

interface Ember {
  mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
}

export class ImpactVfx {
  private sparks: { sprite: T.Sprite; life: number; peak: number }[]
  private embers: Ember[]
  private cursor = 0
  private emberCursor = 0
  private readonly duration = 0.23

  constructor(scene: T.Object3D) {
    const map = sparkTexture()
    this.sparks = Array.from({ length: 8 }, () => {
      const sprite = new T.Sprite(new T.SpriteMaterial({
        map,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }))
      sprite.visible = false
      sprite.renderOrder = 4
      scene.add(sprite)
      return { sprite, life: 0, peak: 1 }
    })
    this.embers = Array.from({ length: 32 }, () => {
      const mat = new T.MeshBasicMaterial({
        color: new T.Color('#ffd37a').multiplyScalar(1.35),
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      })
      const mesh = new T.Mesh(emberGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 4
      scene.add(mesh)
      return { mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.35 }
    })
  }

  trigger(point: T.Vector3, from: T.Vector3, defeat: boolean) {
    const spark = this.sparks[this.cursor++ % this.sparks.length]
    spark.life = this.duration
    spark.peak = defeat ? 1.75 : 1.12
    spark.sprite.position.copy(point).lerp(from, 0.13).setY(defeat ? 0.92 : 0.79)
    spark.sprite.material.rotation = this.cursor * 1.93
    spark.sprite.material.opacity = 1
    spark.sprite.scale.setScalar(spark.peak * 0.55)
    spark.sprite.visible = true

    // Spawn burst of flying glowing 3D embers
    const count = defeat ? 8 : 4
    for (let i = 0; i < count; i++) {
      const ember = this.embers[this.emberCursor++ % this.embers.length]
      const angle = (i / count) * Math.PI * 2 + this.cursor * 0.73
      const speed = (defeat ? 3.4 : 2.2) + (i % 3) * 0.75
      ember.mesh.position.set(point.x, defeat ? 0.85 : 0.72, point.z)
      ember.vx = Math.cos(angle) * speed
      ember.vy = (defeat ? 3.8 : 2.6) + (i % 2) * 1.1
      ember.vz = Math.sin(angle) * speed
      ember.maxLife = defeat ? 0.44 : 0.30
      ember.life = ember.maxLife
      ember.mesh.scale.setScalar(defeat ? 1.25 : 0.85)
      ember.mesh.material.color.set(defeat ? '#ff9d47' : '#ffe38c').multiplyScalar(1.4)
      ember.mesh.material.opacity = 1
      ember.mesh.visible = true
    }
  }

  update(dt: number) {
    for (const spark of this.sparks) {
      if (!spark.sprite.visible) continue
      spark.life = Math.max(0, spark.life - dt)
      const age = 1 - spark.life / this.duration
      spark.sprite.visible = spark.life > 0
      spark.sprite.scale.setScalar(spark.peak * (0.55 + 0.74 * Math.sin(age * 2.35)))
      spark.sprite.material.opacity = 1 - T.MathUtils.smoothstep(age, 0.35, 1)
      spark.sprite.position.y += dt * 0.38
    }
    for (const ember of this.embers) {
      if (!ember.mesh.visible) continue
      ember.life = Math.max(0, ember.life - dt)
      if (ember.life <= 0) {
        ember.mesh.visible = false
        continue
      }
      const t = ember.life / ember.maxLife
      ember.vy -= 11.5 * dt
      ember.mesh.position.x += ember.vx * dt
      ember.mesh.position.y = Math.max(0.08, ember.mesh.position.y + ember.vy * dt)
      ember.mesh.position.z += ember.vz * dt
      ember.mesh.rotation.x += dt * 9
      ember.mesh.rotation.y += dt * 7
      ember.mesh.scale.setScalar(t)
      ember.mesh.material.opacity = t
    }
  }

  clear() {
    for (const spark of this.sparks) spark.sprite.visible = false
    for (const ember of this.embers) ember.mesh.visible = false
  }
}
