import * as T from 'three'

const center = new T.Vector2(-8.7, 4.3)
const radius = new T.Vector2(4.05, 2.55)

function basin(scale: number) {
  const contour = new T.Shape()
  for (let i = 0; i < 48; i++) {
    const angle = i / 48 * Math.PI * 2
    const shape = scale * (1 + Math.sin(angle * 3 + 0.3) * 0.10 + Math.sin(angle * 5 - 0.6) * 0.052)
    const x = Math.cos(angle) * radius.x * shape
    const z = Math.sin(angle) * radius.y * shape
    if (i === 0) contour.moveTo(x, -z)
    else contour.lineTo(x, -z)
  }
  contour.closePath()
  return new T.ShapeGeometry(contour).rotateX(-Math.PI / 2)
}

export class Brook {
  private uniforms = T.UniformsUtils.merge([T.UniformsLib.fog, {
    time: { value: 0 },
    basinRadius: { value: radius },
    bedSand: { value: new T.Color('#c8ae74') },
    bedStone: { value: new T.Color('#6f857b') },
    shallow: { value: new T.Color('#3ca8a4') },
    deep: { value: new T.Color('#134b63') },
    sky: { value: new T.Color('#9ad1e0') },
    sunColor: { value: new T.Color('#fff2cc') },
    sunDir: { value: new T.Vector3(-14, 20, -10).normalize() },
  }])

  constructor(scene: T.Scene, block: (x: number, z: number, radius: number) => void) {
    const shore = new T.Mesh(basin(1.18), new T.MeshStandardMaterial({ color: '#d8be86', roughness: 0.96 }))
    shore.position.set(center.x, 0.017, center.y)
    shore.userData.noCastShadow = true
    shore.receiveShadow = true

    const surface = new T.Mesh(basin(1), new T.ShaderMaterial({
      uniforms: this.uniforms,
      fog: true,
      transparent: true,
      vertexShader: /* glsl */ `
        varying vec2 vLocal;
        varying vec3 vWorldPos;
        #include <fog_pars_vertex>
        void main() {
          vLocal = position.xz;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vec4 mvPosition = viewMatrix * worldPos;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vLocal;
        varying vec3 vWorldPos;
        uniform vec2 basinRadius;
        uniform vec3 bedSand;
        uniform vec3 bedStone;
        uniform vec3 shallow;
        uniform vec3 deep;
        uniform vec3 sky;
        uniform vec3 sunColor;
        uniform vec3 sunDir;
        uniform float time;
        #include <fog_pars_fragment>

        float bHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float bNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(bHash(i), bHash(i + vec2(1.0, 0.0)), f.x),
            mix(bHash(i + vec2(0.0, 1.0)), bHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        float rippleHeight(vec2 p, float t) {
          mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
          float h = 0.0;
          h += (bNoise(p * 1.2 + vec2(t * 0.22, -t * 0.15)) * 2.0 - 1.0) * 0.26;
          h += (bNoise(rot * p * 2.3 + vec2(-t * 0.30, t * 0.24)) * 2.0 - 1.0) * 0.13;
          h += (bNoise(p * 4.2 + vec2(t * 0.42, t * 0.32)) * 2.0 - 1.0) * 0.05;
          return h;
        }

        float caustics(vec2 p, float t) {
          vec2 a = p * 1.35 + vec2(t * 0.14, -t * 0.11);
          vec2 b = p * 1.60 - vec2(t * 0.11, t * 0.14);
          float n1 = abs(bNoise(a) * 2.0 - 1.0);
          float n2 = abs(bNoise(b + n1 * 0.45) * 2.0 - 1.0);
          return pow(1.0 - clamp(min(n1, n2), 0.0, 1.0), 3.4);
        }

        void main() {
          // Radial depth profile matching the organic contour
          float angle = atan(vLocal.y, vLocal.x);
          float contour = 1.0 + sin(angle * 3.0 + 0.3) * 0.10 + sin(angle * 5.0 - 0.6) * 0.052;
          float edge = length(vLocal / (basinRadius * contour));
          float depth = clamp(1.0 - smoothstep(0.12, 0.98, edge), 0.0, 1.0);

          // Calm 3D ripple normal
          float eps = 0.065;
          float hC = rippleHeight(vLocal, time);
          float hX = rippleHeight(vLocal + vec2(eps, 0.0), time);
          float hZ = rippleHeight(vLocal + vec2(0.0, eps), time);
          vec3 N = normalize(vec3((hC - hX) * 0.28, eps * 3.6, (hC - hZ) * 0.28));

          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(sunDir);
          vec3 H = normalize(L + V);

          // Refracted sandy/pebbled riverbed visible through shallow water
          vec2 refracted = vLocal + N.xz * (0.14 + depth * 0.16);
          float pebble = bNoise(refracted * 3.0);
          float fineSand = bNoise(refracted * 8.5);
          vec3 bedColor = mix(bedSand, bedStone, smoothstep(0.45, 0.80, pebble) * 0.5);
          bedColor *= 0.90 + fineSand * 0.14;

          // Gentle underwater caustics projected onto the riverbed
          float caust = caustics(refracted, time);
          bedColor += sunColor * caust * (0.16 + 0.18 * (1.0 - depth));

          // Beer-Lambert light absorption with depth
          vec3 waterTint = mix(shallow, deep, smoothstep(0.12, 0.85, depth));
          float transmittance = exp(-depth * 2.05);
          vec3 underwater = mix(waterTint, bedColor * mix(vec3(1.0), shallow * 1.12, depth * 0.6), transmittance);

          // Smooth Schlick Fresnel sky reflection
          float NdotV = clamp(dot(N, V), 0.0, 1.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);
          vec3 color = mix(underwater, sky, clamp(fresnel * 0.54, 0.05, 0.54));

          // Subtle sunlight glints on calm ripples
          float NdotH = clamp(dot(N, H), 0.0, 1.0);
          color += sunColor * (pow(NdotH, 38.0) * 0.14 + pow(NdotH, 200.0) * 0.55);

          // Soft, slow shoreline ripple edge
          float lap = sin(edge * 16.0 - time * 1.15 + bNoise(vLocal * 1.8) * 2.4) * 0.5 + 0.5;
          float shoreBand = smoothstep(0.80, 0.96, edge) * (1.0 - smoothstep(0.96, 1.02, edge));
          float foamMask = shoreBand * smoothstep(0.55, 0.88, lap);
          color = mix(color, vec3(0.92, 0.98, 1.0), foamMask * 0.28);

          // Soft water feathering right at the wet sand edge
          float alpha = smoothstep(1.01, 0.90, edge);
          gl_FragColor = vec4(color, alpha);
          #include <fog_fragment>
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }))
    surface.position.set(center.x, 0.028, center.y)
    surface.userData.noCastShadow = true
    scene.add(shore, surface)
    for (const dx of [-2.2, 0, 2.2]) block(center.x + dx, center.y, dx === 0 ? 2.38 : 1.69)

    const stone = new T.DodecahedronGeometry(1)
    const rock = new T.MeshStandardMaterial({ color: '#829b9b', flatShading: true, roughness: 0.85 })
    const bank = new T.InstancedMesh(stone, rock, 13)
    const transform = new T.Object3D()
    for (let i = 0; i < bank.count; i++) {
      const angle = 0.44 + i * 2.399
      const size = 0.16 + i % 4 * 0.071
      transform.position.set(center.x + Math.cos(angle) * radius.x * 1.13, size * 0.38, center.y + Math.sin(angle) * radius.y * 1.12)
      transform.rotation.set(0.16, i * 0.89, 0)
      transform.scale.set(size * 1.32, size * 0.70, size)
      transform.updateMatrix()
      bank.setMatrixAt(i, transform.matrix)
    }
    scene.add(bank)
  }

  update(dt: number) {
    this.uniforms.time.value += dt
  }
}
