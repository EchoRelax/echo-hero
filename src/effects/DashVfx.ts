import * as T from 'three'

const ringGeo = new T.RingGeometry(0.32, 0.54, 24).rotateX(-Math.PI / 2)
const streakGeo = new T.PlaneGeometry(0.36, 1.35).rotateX(-Math.PI / 2)
const moteGeo = new T.OctahedronGeometry(0.09, 0)

interface DashRing {
  mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  age: number
  maxAge: number
}

interface DashStreak {
  mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  age: number
  maxAge: number
}

interface DashMote {
  mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  vx: number
  vy: number
  vz: number
  age: number
  maxAge: number
}

export class DashVfx {
  private rings: DashRing[]
  private streaks: DashStreak[]
  private motes: DashMote[]
  private ringCursor = 0
  private streakCursor = 0
  private moteCursor = 0
  private trailTimer = 0

  constructor(scene: T.Object3D) {
    this.rings = Array.from({ length: 4 }, () => {
      const mat = new T.MeshBasicMaterial({
        color: new T.Color('#8ff4ff').multiplyScalar(1.45),
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        toneMapped: false,
      })
      const mesh = new T.Mesh(ringGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 3
      scene.add(mesh)
      return { mesh, age: 0, maxAge: 0.28 }
    })

    this.streaks = Array.from({ length: 8 }, () => {
      const mat = new T.MeshBasicMaterial({
        color: new T.Color('#b8fbff').multiplyScalar(1.35),
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        toneMapped: false,
      })
      const mesh = new T.Mesh(streakGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 3
      scene.add(mesh)
      return { mesh, age: 0, maxAge: 0.24 }
    })

    this.motes = Array.from({ length: 18 }, () => {
      const mat = new T.MeshBasicMaterial({
        color: new T.Color('#d4feff').multiplyScalar(1.5),
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      })
      const mesh = new T.Mesh(moteGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 4
      scene.add(mesh)
      return { mesh, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 0.3 }
    })
  }

  burst(origin: T.Vector3, yaw: number, color = '#8ff4ff') {
    const ring = this.rings[this.ringCursor++ % this.rings.length]
    ring.age = 0
    ring.mesh.position.set(origin.x, 0.14, origin.z)
    ring.mesh.scale.setScalar(0.65)
    ring.mesh.material.color.set(color).multiplyScalar(1.45)
    ring.mesh.material.opacity = 0.9
    ring.mesh.visible = true

    this.spawnStreak(origin, yaw, color)
    for (let i = 0; i < 6; i++) {
      const mote = this.motes[this.moteCursor++ % this.motes.length]
      const spread = (i / 6) * Math.PI * 2
      mote.age = 0
      mote.maxAge = 0.24 + (i % 3) * 0.05
      mote.mesh.position.set(origin.x + Math.cos(spread) * 0.25, 0.55 + (i % 2) * 0.25, origin.z + Math.sin(spread) * 0.25)
      mote.vx = -Math.sin(yaw) * 2.2 + Math.cos(spread) * 1.4
      mote.vy = 1.2 + (i % 2) * 0.7
      mote.vz = -Math.cos(yaw) * 2.2 + Math.sin(spread) * 1.4
      mote.mesh.scale.setScalar(1)
      mote.mesh.material.color.set(color).multiplyScalar(1.5)
      mote.mesh.material.opacity = 1
      mote.mesh.visible = true
    }
    this.trailTimer = 0.04
  }

  emitTrail(origin: T.Vector3, yaw: number, dt: number, color = '#8ff4ff') {
    this.trailTimer -= dt
    if (this.trailTimer > 0) return
    this.trailTimer = 0.045
    this.spawnStreak(origin, yaw, color)
    const mote = this.motes[this.moteCursor++ % this.motes.length]
    mote.age = 0
    mote.maxAge = 0.22
    mote.mesh.position.set(origin.x, 0.65, origin.z)
    mote.vx = -Math.sin(yaw) * 1.5
    mote.vy = 0.9
    mote.vz = -Math.cos(yaw) * 1.5
    mote.mesh.scale.setScalar(0.85)
    mote.mesh.material.color.set(color).multiplyScalar(1.5)
    mote.mesh.material.opacity = 0.9
    mote.mesh.visible = true
  }

  private spawnStreak(origin: T.Vector3, yaw: number, color: string) {
    const streak = this.streaks[this.streakCursor++ % this.streaks.length]
    streak.age = 0
    streak.mesh.position.set(origin.x, 0.42, origin.z)
    streak.mesh.rotation.y = yaw
    streak.mesh.scale.set(1, 1, 1)
    streak.mesh.material.color.set(color).multiplyScalar(1.35)
    streak.mesh.material.opacity = 0.72
    streak.mesh.visible = true
  }

  update(dt: number) {
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue
      ring.age += dt
      const t = ring.age / ring.maxAge
      ring.mesh.visible = t < 1
      ring.mesh.scale.setScalar(0.65 + t * 2.1)
      ring.mesh.material.opacity = (1 - t) * 0.85
    }
    for (const streak of this.streaks) {
      if (!streak.mesh.visible) continue
      streak.age += dt
      const t = streak.age / streak.maxAge
      streak.mesh.visible = t < 1
      streak.mesh.scale.set(1 - t * 0.65, 1, 1 + t * 0.45)
      streak.mesh.material.opacity = (1 - t) * 0.68
    }
    for (const mote of this.motes) {
      if (!mote.mesh.visible) continue
      mote.age += dt
      const t = mote.age / mote.maxAge
      if (t >= 1) { mote.mesh.visible = false; continue }
      mote.mesh.position.x += mote.vx * dt
      mote.mesh.position.y += mote.vy * dt
      mote.mesh.position.z += mote.vz * dt
      mote.mesh.rotation.y += dt * 8
      mote.mesh.scale.setScalar(1 - t)
      mote.mesh.material.opacity = 1 - t
    }
  }

  clear() {
    for (const r of this.rings) r.mesh.visible = false
    for (const s of this.streaks) s.mesh.visible = false
    for (const m of this.motes) m.mesh.visible = false
  }
}
