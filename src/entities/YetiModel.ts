import * as T from 'three'
import { contactShadow } from '../effects/SceneLook'
import type { BossModel } from './RootGuardianModel'

const chunk = new T.IcosahedronGeometry(1, 0)
const round = new T.IcosahedronGeometry(1, 1)
const fur = new T.MeshStandardMaterial({ color: '#ecf4f4', flatShading: true })
const shade = new T.MeshStandardMaterial({ color: '#b5cbd4', flatShading: true })
const stone = new T.MeshStandardMaterial({ color: '#51667f', flatShading: true })
const dark = new T.MeshStandardMaterial({ color: '#27364b', flatShading: true })
const ice = new T.MeshBasicMaterial({ color: '#7dedff' })

export class YetiModel implements BossModel {
  readonly root = new T.Group()
  private readonly torso = new T.Group()
  private readonly arms = [new T.Group(), new T.Group()]
  private readonly legs = [new T.Group(), new T.Group()]
  private readonly eyes: T.MeshBasicMaterial = ice.clone()

  constructor() {
    this.root.name = 'Rimeback Yeti'
    this.root.add(contactShadow(1.55), this.torso, ...this.legs)
    this.part(this.torso, round, fur, 0, 2.16, 0, 1.16, 1.17, .69)
    this.part(this.torso, round, shade, 0, 2.05, .38, .68, .8, .4)
    this.part(this.torso, round, fur, 0, 3.18, .32, .72, .65, .55)
    this.part(this.torso, round, stone, 0, 3.16, .68, .49, .36, .22)
    this.part(this.torso, chunk, dark, 0, 3.01, .88, .24, .085, .07)
    for (const [index, side] of [-1, 1].entries()) {
      const arm = this.arms[index], leg = this.legs[index]
      arm.position.set(side * 1.05, 2.67, 0)
      this.torso.add(arm)
      leg.position.set(side * .56, 1.12, .01)
      this.part(arm, round, index ? stone : fur, side * .24, -.34, 0, .63, .77, .55)
      this.part(arm, chunk, index ? stone : shade, side * .38, -1.02, .02, .5, .61, .46)
      this.part(arm, chunk, stone, side * .42, -1.37, .2, .42, .34, .41)
      this.part(leg, round, fur, 0, -.34, 0, .44, .57, .44)
      this.part(leg, chunk, stone, 0, -.84, .17, .44, .28, .57)
      this.part(this.torso, chunk, stone, side * .63, 3.58, .16, .34, .48, .28).rotation.z = -side * .45
      this.part(this.torso, chunk, this.eyes, side * .205, 3.24, .87, .14, .07, .07).rotation.z = -side * .24
      this.part(this.torso, chunk, fur, side * .15, 2.97, .89, .065, .12, .06)
      for (let i = 0; i < 5; i++) {
        const tuft = this.part(arm, chunk, i % 2 ? fur : shade, side * (.32 + i * .05), -.15 - i * .18, .47 - i * .04, .31, .43, .23)
        tuft.rotation.z = side * -.4
      }
      for (let i = 0; i < 4; i++) {
        const spike = this.part(this.torso, chunk, i === 1 ? ice : stone, side * (.48 + i * .14), 2.9 - i * .14, -.53, .25, .48 - i * .04, .3)
        spike.rotation.z = side * -.46
      }
    }
  }

  dispose() {
    this.eyes.dispose()
  }

  animate(time: number, charge: number, impact: number, enraged: boolean, hit: boolean, moving = false, special = false) {
    const step = moving ? Math.sin(time * 9) : 0
    this.torso.position.y = Math.sin(time * 3) * .04 + Math.abs(step) * .09
    this.torso.rotation.x = -charge * .27 + impact * .33
    this.eyes.color.set(hit ? '#fff6d2' : enraged ? '#c5a4ff' : '#7dedff')
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1
      this.legs[i].rotation.x = step * side * .38
      this.arms[i].rotation.x = -charge * (special || i ? 2.35 : .8) + impact * .64 - step * side * .48
      this.arms[i].rotation.z = side * (charge * .24 + impact * .09)
    }
  }

  private part(parent: T.Group, geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.scale.set(sx, sy, sz)
    parent.add(mesh)
    return mesh
  }
}
