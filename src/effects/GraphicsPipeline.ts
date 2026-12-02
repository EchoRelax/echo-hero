import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { Quality } from '../systems/Settings'

export interface ResolvedQuality {
  tier: 'low' | 'medium' | 'high'
  pixelRatio: number
  shadows: boolean
  shadowMapSize: number
  postProcess: boolean
  bloomStrength: number
  sharpen: number
}

const StylizedGradeShader = {
  uniforms: {
    tDiffuse: { value: null as T.Texture | null },
    uResolution: { value: new T.Vector2(1, 1) },
    uVignette: { value: 0.11 },
    uVibrance: { value: 0.04 },
    uContrast: { value: 1.01 },
    uSharpen: { value: 0.07 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uVignette;
    uniform float uVibrance;
    uniform float uContrast;
    uniform float uSharpen;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 color = base.rgb;

      // Subtle unsharp mask to keep stylized low-poly edges crisp
      if (uSharpen > 0.001) {
        vec2 texel = 1.0 / uResolution;
        vec3 neighbors = (
          texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb +
          texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb +
          texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb +
          texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb
        ) * 0.25;
        color = max(vec3(0.0), color + (color - neighbors) * uSharpen);
      }

      // Gentle vibrance (boosts muted tones without clipping already-saturated colors)
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float maxC = max(color.r, max(color.g, color.b));
      float minC = min(color.r, min(color.g, color.b));
      float sat = maxC - minC;
      color = mix(vec3(luma), color, 1.0 + uVibrance * (1.0 - clamp(sat, 0.0, 1.0)));

      // Subtle contrast pivot around mid-tones in linear space
      color = max(vec3(0.0), (color - 0.18) * uContrast + 0.18);

      // Soft cinematic vignette
      vec2 centered = vUv * 2.0 - 1.0;
      float dist2 = dot(centered, centered);
      float vig = 1.0 - smoothstep(0.55, 1.65, dist2) * uVignette;
      color *= vig;

      gl_FragColor = vec4(color, base.a);
    }
  `,
}

export function resolveQuality(quality: Quality): ResolvedQuality {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (quality === 'low') {
    return {
      tier: 'low',
      pixelRatio: Math.min(devicePixelRatio, 0.85),
      shadows: false,
      shadowMapSize: 512,
      postProcess: false,
      bloomStrength: 0,
      sharpen: 0,
    }
  }
  if (quality === 'high') {
    return {
      tier: 'high',
      pixelRatio: Math.min(devicePixelRatio, 2),
      shadows: true,
      shadowMapSize: 2048,
      postProcess: true,
      bloomStrength: 0.18,
      sharpen: 0.08,
    }
  }
  // 'auto': balanced for mobile vs desktop
  return {
    tier: coarse ? 'medium' : 'high',
    pixelRatio: Math.min(devicePixelRatio, coarse ? 1.25 : 1.5),
    shadows: true,
    shadowMapSize: coarse ? 1024 : 2048,
    postProcess: !coarse,
    bloomStrength: coarse ? 0.12 : 0.15,
    sharpen: coarse ? 0 : 0.06,
  }
}

/**
 * Recursively configures shadow casting/receiving on stylized scene meshes,
 * skipping transparent VFX, outline back-face shells, sprites, and ground decals.
 */
export function configureShadows(root: T.Object3D, cast = true, receive = true) {
  root.traverse(object => {
    if (!(object instanceof T.Mesh)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    const skipCast = object.userData.noCastShadow === true || materials.some(mat =>
      mat.transparent ||
      mat.depthWrite === false ||
      mat.side === T.BackSide ||
      mat instanceof T.MeshBasicMaterial ||
      mat instanceof T.ShaderMaterial,
    )
    if (!skipCast) {
      if (cast) object.castShadow = true
      if (receive) object.receiveShadow = true
    } else if (receive && !materials.some(mat => mat.depthWrite === false || mat.side === T.BackSide)) {
      object.receiveShadow = true
    }
  })
}

/**
 * Adds a subtle stylized Fresnel rim highlight to all MeshStandardMaterials under root,
 * separating characters and bosses cleanly from the terrain while keeping hit-flash emissives intact.
 */
export function applyRimLight(root: T.Object3D, color = '#fff0cc', strength = 0.36, power = 3.0) {
  const rimColor = new T.Color(color)
  const seen = new Set<T.Material>()
  root.traverse(object => {
    if (!(object instanceof T.Mesh)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    for (const mat of materials) {
      if (!(mat instanceof T.MeshStandardMaterial) || seen.has(mat)) continue
      if (mat.transparent || mat.depthWrite === false || mat.side === T.BackSide) continue
      if (mat.userData.rimApplied) continue
      seen.add(mat)
      mat.userData.rimApplied = true
      const prevCompile = mat.onBeforeCompile
      mat.onBeforeCompile = (shader, renderer) => {
        prevCompile?.call(mat, shader, renderer)
        shader.uniforms.uRimColor = { value: rimColor }
        shader.uniforms.uRimStrength = { value: strength }
        shader.uniforms.uRimPower = { value: power }
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform vec3 uRimColor;
            uniform float uRimStrength;
            uniform float uRimPower;`,
          )
          .replace(
            '#include <dithering_fragment>',
            `vec3 rimV = normalize(vViewPosition);
            float rimNdotV = clamp(dot(normalize(normal), rimV), 0.0, 1.0);
            float rimFactor = pow(1.0 - rimNdotV, uRimPower) * uRimStrength;
            gl_FragColor.rgb += uRimColor * rimFactor;
            #include <dithering_fragment>`,
          )
      }
      mat.customProgramCacheKey = () => `rim-${color}-${strength}-${power}`
      mat.needsUpdate = true
    }
  })
}

export class GraphicsPipeline {
  private composer: EffectComposer
  private renderPass: RenderPass
  private bloomPass: UnrealBloomPass
  private gradePass: ShaderPass
  private outputPass: OutputPass
  private envMap: T.Texture
  private resolved: ResolvedQuality
  private width = 1
  private height = 1
  private lastPixelRatio = 0
  private lastQuality?: Quality
  private readonly postSupported: boolean

  constructor(
    private readonly renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.Camera,
    quality: Quality,
  ) {
    this.resolved = resolveQuality(quality)
    this.lastQuality = quality
    this.renderer.toneMapping = T.NeutralToneMapping
    this.renderer.toneMappingExposure = 1.00
    this.renderer.shadowMap.enabled = this.resolved.shadows
    this.renderer.shadowMap.type = T.PCFSoftShadowMap

    // Procedural IBL environment map (0 KB asset download) for metallic & icy reflections
    const pmrem = new T.PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.envMap = pmrem.fromScene(room, 0.04).texture
    room.dispose()
    pmrem.dispose()

    // Check half-float color renderability before enabling HDR bloom composer
    this.postSupported = Boolean(
      this.renderer.extensions.has('EXT_color_buffer_float') ||
      this.renderer.extensions.has('EXT_color_buffer_half_float'),
    )

    // WebGL2 MSAA HalfFloat render target for sharp edges + HDR bloom
    const samples = this.renderer.capabilities.isWebGL2 ? 4 : 0
    const target = new T.WebGLRenderTarget(1, 1, {
      type: this.postSupported ? T.HalfFloatType : T.UnsignedByteType,
      samples,
    })

    this.composer = new EffectComposer(this.renderer, target)
    this.renderPass = new RenderPass(scene, camera)
    this.bloomPass = new UnrealBloomPass(new T.Vector2(1, 1), this.resolved.bloomStrength, 0.30, 1.35)
    this.gradePass = new ShaderPass(StylizedGradeShader)
    this.outputPass = new OutputPass()

    this.composer.addPass(this.renderPass)
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(this.gradePass)
    this.composer.addPass(this.outputPass)

    this.attachScene(scene)
  }

  get config(): ResolvedQuality {
    return this.resolved
  }

  attachScene(scene: T.Scene, camera?: T.Camera) {
    this.renderPass.scene = scene
    if (camera) this.renderPass.camera = camera
    scene.environment = this.envMap
    scene.environmentIntensity = 0.24
  }

  applyQuality(quality: Quality) {
    if (this.lastQuality === quality) return
    this.lastQuality = quality
    this.resolved = resolveQuality(quality)
    this.renderer.shadowMap.enabled = this.resolved.shadows
    this.bloomPass.strength = this.resolved.bloomStrength
    this.gradePass.uniforms.uSharpen.value = this.resolved.sharpen
    this.resize(this.width, this.height)
  }

  resize(width: number, height: number) {
    const nextW = Math.max(1, width)
    const nextH = Math.max(1, height)
    const nextPr = this.resolved.pixelRatio
    if (nextW === this.width && nextH === this.height && nextPr === this.lastPixelRatio) return
    const sizeChanged = nextW !== this.width || nextH !== this.height
    const prChanged = nextPr !== this.lastPixelRatio
    this.width = nextW
    this.height = nextH
    this.lastPixelRatio = nextPr
    this.renderer.setPixelRatio(nextPr)
    this.renderer.setSize(this.width, this.height, false)
    if (this.postSupported) {
      if (prChanged) this.composer.setPixelRatio(nextPr)
      if (sizeChanged || !prChanged) this.composer.setSize(this.width, this.height)
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(this.width * nextPr)),
        Math.max(1, Math.floor(this.height * nextPr)),
      )
      this.gradePass.uniforms.uResolution.value.set(
        this.width * nextPr,
        this.height * nextPr,
      )
    }
  }

  render(scene: T.Scene, camera: T.Camera) {
    if (!this.resolved.postProcess || !this.postSupported) {
      this.renderer.render(scene, camera)
      return
    }
    this.renderPass.scene = scene
    this.renderPass.camera = camera
    this.composer.render()
  }
}
