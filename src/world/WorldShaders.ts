import * as T from 'three'
import { zones, type Zone } from '../config/zones'

export const windUniform = { value: 0 }

/**
 * Injects gentle GPU vertex-shader wind sway into a MeshStandardMaterial.
 * Higher vertices sway more; bases anchored at y <= 0 remain still.
 */
export function applyWindSway(material: T.MeshStandardMaterial, strength = 0.08, speed = 1.65) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uWindTime = windUniform
    shader.uniforms.uWindStrength = { value: strength }
    shader.uniforms.uWindSpeed = { value: speed }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform float uWindStrength;
        uniform float uWindSpeed;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayHeight = max(0.0, position.y - 0.15);
        #ifdef USE_INSTANCING
          vec3 windAnchor = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 windAnchor = vec3(0.0);
        #endif
        float phase = (windAnchor.x * 0.27 + windAnchor.z * 0.19) + position.y * 0.45;
        float gust = sin(uWindTime * uWindSpeed + phase) + 0.35 * sin(uWindTime * uWindSpeed * 2.17 + phase * 1.7);
        transformed.x += gust * uWindStrength * swayHeight;
        transformed.z += cos(uWindTime * uWindSpeed * 0.85 + phase * 1.1) * uWindStrength * 0.65 * swayHeight;`,
      )
  }
  material.customProgramCacheKey = () => `wind-sway-${strength}-${speed}`
  return material
}

export type GroundStyle = 'meadow' | 'canyon' | 'storm' | 'camp' | 'snow'

const groundStyleId: Record<GroundStyle, number> = {
  meadow: 0,
  canyon: 1,
  storm: 2,
  camp: 3,
  snow: 4,
}

/**
 * Injects world-space stylized procedural texture detail (grass patches, sandstone grain,
 * arcane slate veins, packed camp soil, or glistening snow drifts) into a MeshStandardMaterial
 * while keeping full PBR lighting and real-time shadows intact.
 */
export function applyGroundDetail(material: T.MeshStandardMaterial, style: GroundStyle) {
  const mode = groundStyleId[style]
  material.onBeforeCompile = shader => {
    shader.uniforms.uGroundStyle = { value: mode }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGroundWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGroundWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGroundStyle;
        varying vec3 vGroundWorldPos;
        float gHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float gNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x),
            mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float gFbm(vec2 p) {
          mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
          float v = gNoise(p) * 0.56;
          p = rot * p * 2.08 + vec2(7.3, 11.9);
          v += gNoise(p) * 0.29;
          p = rot * p * 2.12 + vec2(19.1, 4.7);
          v += gNoise(p) * 0.15;
          return v;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 gp = vGroundWorldPos.xz;
        float macro = gFbm(gp * 0.14);
        float med = gFbm(gp * 0.45 + 13.7);
        float micro = gNoise(gp * 2.4);
        if (uGroundStyle < 0.5) {
          // Meadow: seamless hand-painted sunlit grass clearings & soft moss patches
          vec3 deepGrass = diffuseColor.rgb * vec3(0.85, 0.94, 0.84);
          vec3 warmMeadow = diffuseColor.rgb * vec3(1.06, 1.04, 0.92);
          diffuseColor.rgb = mix(deepGrass, warmMeadow, smoothstep(0.26, 0.74, macro));
          float tuft = smoothstep(0.56, 0.78, med);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.90, 0.97, 0.88), tuft * 0.45);
          diffuseColor.rgb *= 0.975 + micro * 0.045;
        } else if (uGroundStyle < 1.5) {
          // Canyon: seamless warm sandstone & dry earth patches
          float strata = sin(gp.x * 0.24 + gp.y * 0.19 + macro * 4.5) * 0.5 + 0.5;
          vec3 darkSand = diffuseColor.rgb * vec3(0.84, 0.79, 0.76);
          vec3 warmOchre = diffuseColor.rgb * vec3(1.06, 1.02, 0.94);
          diffuseColor.rgb = mix(darkSand, warmOchre, mix(macro, strata, 0.36));
          diffuseColor.rgb *= 0.96 + (med * 0.04 + micro * 0.045);
        } else if (uGroundStyle < 2.5) {
          // Storm: twilight slate + faint arcane veins
          vec3 deepSlate = diffuseColor.rgb * vec3(0.84, 0.82, 0.92);
          vec3 mistSlate = diffuseColor.rgb * vec3(1.06, 1.04, 1.10);
          diffuseColor.rgb = mix(deepSlate, mistSlate, smoothstep(0.28, 0.74, macro));
          float vein = 1.0 - smoothstep(0.0, 0.065, abs(gFbm(gp * 0.32 + 3.1) - 0.5));
          diffuseColor.rgb += vec3(0.05, 0.07, 0.15) * vein * 0.55;
          diffuseColor.rgb *= 0.965 + micro * 0.05;
        } else if (uGroundStyle < 3.5) {
          // Camp: warm trampled soil + subtle sandy grain
          vec3 packed = diffuseColor.rgb * vec3(0.90, 0.87, 0.82);
          vec3 warmDirt = diffuseColor.rgb * vec3(1.04, 1.02, 0.97);
          diffuseColor.rgb = mix(packed, warmDirt, smoothstep(0.26, 0.74, macro));
          diffuseColor.rgb *= 0.965 + med * 0.04 + micro * 0.035;
        } else {
          // Snow: smooth wind-swept drifts without harsh highlights
          float drift = sin(gp.x * 0.24 - gp.y * 0.16 + macro * 3.8) * 0.5 + 0.5;
          vec3 coolShadow = diffuseColor.rgb * vec3(0.85, 0.91, 0.99);
          vec3 brightSnow = diffuseColor.rgb * vec3(0.99, 1.00, 1.02);
          diffuseColor.rgb = mix(coolShadow, brightSnow, mix(macro, drift, 0.42));
          float glint = pow(gHash(floor(gp * 4.5)), 28.0);
          diffuseColor.rgb += vec3(0.10, 0.14, 0.18) * glint;
        }`,
      )
  }
  material.customProgramCacheKey = () => `ground-detail-${style}`
  return material
}

/**
 * Physically-inspired semi-realistic ocean shader with multi-octave wave normals,
 * Schlick Fresnel sky reflections, Beer-Lambert depth absorption, subsurface
 * scattering, underwater caustics, and dual-lobe sun specular glints.
 */
export function createOceanMaterial() {
  const uniforms = T.UniformsUtils.merge([T.UniformsLib.fog, {
    uTime: { value: 0 },
    uDeep: { value: new T.Color('#0d3b54') },
    uMid: { value: new T.Color('#19647d') },
    uShallow: { value: new T.Color('#3ca3a0') },
    uSkyColor: { value: new T.Color('#83bdd1') },
    uSunColor: { value: new T.Color('#fff0c9') },
    uSunDir: { value: new T.Vector3(-14, 20, -10).normalize() },
  }])

  return new T.ShaderMaterial({
    uniforms,
    fog: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vSwell;
      #include <fog_pars_vertex>
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        // Subtle physical ocean swell displacement (calm, slow breathing)
        float swell =
          sin(worldPos.x * 0.11 + worldPos.z * 0.08 + uTime * 0.42) * 0.025 +
          cos(worldPos.x * 0.07 - worldPos.z * 0.12 + uTime * 0.34) * 0.020;
        worldPos.y += swell;
        vWorldPos = worldPos.xyz;
        vSwell = swell;
        vec4 mvPosition = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uMid;
      uniform vec3 uShallow;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      varying float vSwell;
      #include <fog_pars_fragment>

      float wHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float wNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x),
          mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      // Calm multi-directional wave height field for serene 3D surface normals
      float waveHeight(vec2 p, float t) {
        mat2 r1 = mat2(0.80, -0.60, 0.60, 0.80);
        mat2 r2 = mat2(0.54,  0.84, -0.84, 0.54);
        float h = 0.0;
        // Slow gentle swell
        h += sin(p.x * 0.22 + p.y * 0.15 + t * 0.42) * 0.14;
        h += cos(p.x * 0.14 - p.y * 0.24 + t * 0.34) * 0.12;
        // Soft wind drift
        vec2 p1 = r1 * p * 0.45 + vec2(t * 0.20, -t * 0.14);
        h += (wNoise(p1) * 2.0 - 1.0) * 0.11;
        vec2 p2 = r2 * p * 0.90 + vec2(-t * 0.26, t * 0.22);
        h += (wNoise(p2) * 2.0 - 1.0) * 0.055;
        // Very gentle micro-ripples
        vec2 p3 = r1 * p * 1.9 + vec2(t * 0.38, t * 0.28);
        h += (wNoise(p3) * 2.0 - 1.0) * 0.022;
        return h;
      }

      // Soft underwater caustic shimmer
      float caustics(vec2 p, float t) {
        vec2 a = p * 0.48 + vec2(t * 0.10, -t * 0.08);
        vec2 b = p * 0.56 - vec2(t * 0.08, t * 0.11);
        float n1 = abs(wNoise(a) * 2.0 - 1.0);
        float n2 = abs(wNoise(b + n1 * 0.55) * 2.0 - 1.0);
        return pow(1.0 - clamp(min(n1, n2), 0.0, 1.0), 3.6);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float dist = length(p);

        // Compute gentle 3D normal via finite differences
        float eps = 0.16;
        float hC = waveHeight(p, uTime);
        float hX = waveHeight(p + vec2(eps, 0.0), uTime);
        float hZ = waveHeight(p + vec2(0.0, eps), uTime);
        vec3 N = normalize(vec3((hC - hX) * 0.65, eps * 3.4, (hC - hZ) * 0.65));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        // Depth-based Beer-Lambert water absorption (shallower near islands)
        float shallowMask = 1.0 - smoothstep(18.0, 78.0, dist);
        float depth = mix(1.0, 0.18, shallowMask);
        vec3 waterBody = mix(uShallow, uMid, smoothstep(0.15, 0.62, depth));
        waterBody = mix(waterBody, uDeep, smoothstep(0.50, 1.0, depth));

        // Soft sky + sun shading on water volume
        float NdotL = clamp(dot(N, L), 0.0, 1.0);
        waterBody *= 0.78 + 0.26 * NdotL;

        // Subtle subsurface turquoise glow on wave crests
        float sss = pow(clamp(dot(V, -L + N * 0.45), 0.0, 1.0), 2.5) * (0.28 + max(0.0, hC) * 0.65);
        waterBody += vec3(0.05, 0.28, 0.28) * (sss * 0.42 + max(0.0, vSwell * 6.0) * 0.08);

        // Gentle underwater caustics in shallower water
        vec2 refracted = p + N.xz * 0.45;
        float caust = caustics(refracted, uTime) * shallowMask;
        waterBody += uSunColor * caust * 0.14;

        // Smooth Schlick Fresnel sky reflection
        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.4);
        vec3 skyReflect = mix(uSkyColor * 0.82, uSkyColor * 1.12 + uSunColor * 0.12, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 color = mix(waterBody, skyReflect, clamp(fresnel * 0.65, 0.06, 0.65));

        // Soft sun sheen + calm sparkles
        float NdotH = clamp(dot(N, H), 0.0, 1.0);
        float broadSpec = pow(NdotH, 32.0) * 0.16;
        float sharpGlint = pow(NdotH, 220.0) * 0.65;
        color += uSunColor * (broadSpec + sharpGlint);

        // Very light foam whispers on the highest swells only
        float foamNoise = wNoise(p * 1.1 + vec2(uTime * 0.12, -uTime * 0.10));
        float crestFoam = smoothstep(0.32, 0.54, hC + (foamNoise - 0.5) * 0.22) * (0.10 + shallowMask * 0.12);
        color = mix(color, mix(uSkyColor, vec3(0.94, 0.98, 1.0), 0.7), crestFoam * 0.26);

        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * Stylized shimmering ice lake shader for the Glacier region.
 */
export function createGlacierIceMaterial() {
  const uniforms = T.UniformsUtils.merge([T.UniformsLib.fog, {
    uTime: { value: 0 },
    uBase: { value: new T.Color('#6ec0e0') },
    uDeep: { value: new T.Color('#3f89b0') },
    uGlint: { value: new T.Color('#e6fbff') },
  }])

  return new T.ShaderMaterial({
    uniforms,
    fog: true,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      #include <fog_pars_vertex>
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPosition = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBase;
      uniform vec3 uDeep;
      uniform vec3 uGlint;
      varying vec3 vWorldPos;
      #include <fog_pars_fragment>

      void main() {
        vec2 p = vWorldPos.xz;
        float diag = sin((p.x + p.y * 0.75) * 0.38) * 0.5 + 0.5;
        float sheen = smoothstep(0.68, 0.98, sin((p.x * 0.55 - p.y * 0.42) + uTime * 0.55) * 0.5 + 0.5);
        float frost = abs(sin(p.x * 0.9 + sin(p.y * 0.65))) * abs(cos(p.y * 0.85 - cos(p.x * 0.55)));
        float sparkle = pow(max(0.0, sin(p.x * 2.1 + uTime * 0.9) * cos(p.y * 1.9 - uTime * 0.7)), 14.0);

        vec3 color = mix(uDeep, uBase, 0.45 + diag * 0.45);
        color = mix(color, uGlint, sheen * 0.24 + smoothstep(0.65, 0.95, frost) * 0.16);
        color += uGlint * sparkle * 0.42;

        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

const biomeParticleColors = [
  new T.Color('#f7ff9c'), // Forest: sunlit fireflies / pollen
  new T.Color('#ffaa55'), // Canyon: warm drifting embers
  new T.Color('#b8d4ff'), // Storm: arcane motes
]

/**
 * Ambient floating atmospheric motes/fireflies/embers centered around the camera focus.
 */
export class BiomeParticles {
  readonly points: T.Points
  private readonly positions: Float32Array
  private readonly phases: Float32Array
  private readonly material: T.ShaderMaterial
  private readonly color = biomeParticleColors[0].clone()
  private time = 0
  private readonly count: number

  constructor(count = 110) {
    this.count = count
    this.positions = new Float32Array(count * 3)
    this.phases = new Float32Array(count)
    const sizes = new Float32Array(count)

    let seed = 4219
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
    for (let i = 0; i < count; i++) {
      this.positions[i * 3] = (rand() - 0.5) * 28
      this.positions[i * 3 + 1] = 0.4 + rand() * 5.2
      this.positions[i * 3 + 2] = (rand() - 0.5) * 24
      this.phases[i] = rand() * Math.PI * 2
      sizes[i] = 2.6 + rand() * 3.4
    }

    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.BufferAttribute(this.positions, 3))
    geometry.setAttribute('aSize', new T.BufferAttribute(sizes, 1))
    geometry.setAttribute('aPhase', new T.BufferAttribute(this.phases, 1))

    this.material = new T.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: this.color },
        uScale: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float pulse = 0.45 + 0.55 * sin(uTime * 2.2 + aPhase);
          vAlpha = pulse * smoothstep(0.15, 0.9, position.y) * smoothstep(5.8, 4.2, position.y);
          gl_PointSize = aSize * uScale * (0.75 + 0.4 * pulse);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.05, d);
          // HDR > 1.0 core so motes gently catch bloom
          gl_FragColor = vec4(uColor * (1.1 + glow * 0.45), glow * vAlpha * 0.78);
        }
      `,
    })

    this.points = new T.Points(geometry, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = 2
  }

  update(dt: number, focus: T.Vector3, zone: Zone, pixelRatio: number) {
    this.time += dt
    this.material.uniforms.uTime.value = this.time
    this.material.uniforms.uScale.value = Math.min(2, pixelRatio)

    const target = biomeParticleColors[Math.max(0, zones.indexOf(zone))]
    this.color.lerp(target, 1 - Math.exp(-2.8 * dt))

    const spanX = 28
    const spanZ = 24
    for (let i = 0; i < this.count; i++) {
      const idx = i * 3
      const phase = this.phases[i]
      let x = this.positions[idx] + Math.sin(this.time * 0.7 + phase) * dt * 0.45
      let y = this.positions[idx + 1] + dt * (0.28 + (i % 3) * 0.1)
      let z = this.positions[idx + 2] + Math.cos(this.time * 0.6 + phase * 1.3) * dt * 0.35

      if (y > 5.8) y -= 5.4
      x = focus.x + T.MathUtils.euclideanModulo(x - focus.x + spanX * 0.5, spanX) - spanX * 0.5
      z = focus.z + T.MathUtils.euclideanModulo(z - focus.z + spanZ * 0.5, spanZ) - spanZ * 0.5

      this.positions[idx] = x
      this.positions[idx + 1] = y
      this.positions[idx + 2] = z
    }
    this.points.geometry.getAttribute('position').needsUpdate = true
  }
}
