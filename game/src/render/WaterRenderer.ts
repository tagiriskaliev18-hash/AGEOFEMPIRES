import * as THREE from 'three';
import type { TerrainMapLike } from './TerrainRenderer.ts';

export class WaterRenderer {
  public readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly heightTexture: THREE.DataTexture;

  constructor(
    map: TerrainMapLike,
    fogTexture: THREE.DataTexture,
    sunDir = new THREE.Vector3(0.6375, 0.5878, 0.4981).normalize(),
    sunColor = new THREE.Color(0xffe3b0),
  ) {
    // Encode terrain height [-3.0 .. +7.0] into RedFormat UnsignedByteType for universal WebGL2 LinearFilter support
    const count = map.gridSize * map.gridSize;
    const heightBytes = new Uint8Array(count);
    const half = map.worldSize * 0.5;
    const invSqrt2 = Math.SQRT1_2;

    let minV = Infinity;
    let maxV = -Infinity;
    for (let cz = 0; cz < map.gridSize; cz++) {
      const z = -half + (cz + 0.5) * map.cellSize;
      for (let cx = 0; cx < map.gridSize; cx++) {
        const i = cz * map.gridSize + cx;
        const h = map.heights[i] ?? 0;
        const norm = Math.max(0, Math.min(1, (h + 3.0) / 10.0));
        heightBytes[i] = Math.round(norm * 255);

        if (h <= map.waterLevel + 0.35) {
          const x = -half + (cx + 0.5) * map.cellSize;
          const v = (x - z) * invSqrt2;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
    }

    if (!Number.isFinite(minV) || !Number.isFinite(maxV)) {
      minV = -24;
      maxV = 24;
    } else {
      minV -= 6;
      maxV += 6;
    }

    this.heightTexture = new THREE.DataTexture(
      heightBytes,
      map.gridSize,
      map.gridSize,
      THREE.RedFormat,
      THREE.UnsignedByteType,
    );
    this.heightTexture.magFilter = THREE.LinearFilter;
    this.heightTexture.minFilter = THREE.LinearFilter;
    this.heightTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.heightTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.heightTexture.needsUpdate = true;

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: sunDir.clone().normalize() },
        uSunColor: { value: sunColor.clone() },
        uHeightMap: { value: this.heightTexture },
        uFogMap: { value: fogTexture },
        uWorldSize: { value: map.worldSize },
        uWorldHalf: { value: half },
        uWaterLevel: { value: map.waterLevel },
        uSkyColor: { value: new THREE.Color(0x5292cc) },
        uFogColor: { value: new THREE.Color(0xe6dcc4) },
        uFogDensity: { value: 0.0026 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec2 vMapUv;
        uniform float uWorldSize;
        uniform float uWorldHalf;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vMapUv = clamp((wp.xz + uWorldHalf) / uWorldSize, vec2(0.004), vec2(0.996));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform sampler2D uHeightMap;
        uniform sampler2D uFogMap;
        uniform float uWaterLevel;
        uniform vec3 uSkyColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying vec3 vWorldPos;
        varying vec2 vMapUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        // Crisp 2-octave ripples
        float fbmRipples(vec2 p) {
          return 0.65 * valueNoise(p) + 0.35 * valueNoise(p * 2.09 + vec2(13.1, 7.4));
        }

        // 2-octave dual-scrolling wave height
        float sampleDualWave(vec2 worldXZ, float t) {
          vec2 flowDir = vec2(0.70710678, 0.70710678);
          vec2 crossDir = vec2(0.4596194, -0.4596194);
          float wA = valueNoise(worldXZ * 0.46 + flowDir * t * 0.44);
          float wB = valueNoise(worldXZ * 0.96 - crossDir * t * 0.34);
          return 0.58 * wA + 0.42 * wB;
        }

        vec3 computeWaveNormal(vec2 worldXZ, float t) {
          float eps = 0.08;
          float hC = sampleDualWave(worldXZ, t);
          float hX = sampleDualWave(worldXZ + vec2(eps, 0.0), t);
          float hZ = sampleDualWave(worldXZ + vec2(0.0, eps), t);

          float dx = (hX - hC) / eps;
          float dz = (hZ - hC) / eps;
          return normalize(vec3(-dx * 0.44, 1.0, -dz * 0.44));
        }

        void main() {
          float terrainH = texture2D(uHeightMap, vMapUv).r * 10.0 - 3.0;
          float depth = uWaterLevel - terrainH;

          if (depth <= 0.0) {
            discard;
          }

          vec3 N = computeWaveNormal(vWorldPos.xz, uTime);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          // Delicate turquoise sky reflection
          float ndotv = clamp(dot(N, V), 0.0, 1.0);
          float fresnel = 0.14 + 0.86 * pow(1.0 - ndotv, 3.2);

          // Jewel-like comic-book Hokusai palette: electric turquoise-jade -> vibrant cobalt-Prussian blue
          vec3 shallowCol = vec3(0.08, 0.64, 0.74);
          vec3 deepCol = vec3(0.02, 0.22, 0.48);
          float absorb = 1.0 - exp(-depth * 1.45);
          // Crisp 3-band comic cel-stepped depth (0.68 quantization blend)
          float depthBand = mix(absorb, floor(absorb * 3.0 + 0.5) / 3.0, 0.68);
          vec3 waterBody = mix(shallowCol, deepCol, clamp(depthBand, 0.0, 1.0));

          // Broad, calm Hokusai ukiyo-e calligraphic wave ribbons (smooth painted strokes, zero high-freq shimmer!)
          vec2 flowDir = vec2(0.70710678, 0.70710678);
          vec2 perpDir = vec2(-0.70710678, 0.70710678);
          float uAlong = dot(vWorldPos.xz, flowDir);
          float vAcross = dot(vWorldPos.xz, perpDir);

          float spiralCurl = sin(vAcross * 0.52 + sin(uAlong * 0.22 - uTime * 0.70) * 1.45);
          float wavePhase = uAlong * 0.48 - uTime * 1.15 + spiralCurl * 1.15;
          float waveSin = sin(wavePhase);
          float crestNoise = fbmRipples(vec2(uAlong * 0.16 - uTime * 0.38, vAcross * 0.46));
          float waveVal = waveSin + (crestNoise - 0.5) * 0.36;

          float camDist = length(cameraPosition - vWorldPos);
          float waveFw = clamp(fwidth(waveVal), 0.012, 0.48);
          float ribbonAaFade = 1.0 - smoothstep(0.24, 0.46, waveFw);
          float depthMask = smoothstep(0.16, 0.58, depth);
          float ribbonMask = smoothstep(0.76 - waveFw * 0.65, 0.92 + waveFw * 0.65, waveVal) * depthMask * ribbonAaFade;
          // Bold crisp black comic ink outline hugging the Hokusai foam wave crests (fwidth anti-aliased!)
          float crestInkOutline = smoothstep(0.62 - waveFw * 0.6, 0.75 + waveFw * 0.5, waveVal)
                                * (1.0 - smoothstep(0.78 - waveFw * 0.5, 0.88 + waveFw * 0.6, waveVal))
                                * depthMask * ribbonAaFade;
          float inkShadowMask = smoothstep(0.42, 0.68, waveVal) * (1.0 - ribbonMask) * depthMask;

          // Vivid brushed current strokes
          float currentWash = smoothstep(0.54, 0.80, valueNoise(vec2(uAlong * 0.14 - uTime * 0.35, vAcross * 0.62)));

          waterBody = mix(waterBody, vec3(0.014, 0.08, 0.22), inkShadowMask * 0.54);
          waterBody = mix(waterBody, vec3(0.14, 0.74, 0.82), currentWash * 0.30 * depthMask);
          vec3 col = mix(waterBody, mix(uSkyColor * 0.76, vec3(0.24, 0.82, 0.90), 0.54), clamp(fresnel * 0.60, 0.0, 0.72));
          col = mix(col, vec3(0.014, 0.012, 0.028), crestInkOutline * 0.94);
          col = mix(col, vec3(0.99, 0.99, 0.98), ribbonMask * 0.96);

          // Bright stylized comic cel sun sheen & fwidth-anti-aliased specular glints + stochastic cellular water glints
          vec3 H = normalize(L + V);
          float ndoth = max(dot(N, H), 0.0);
          float ndothFw = clamp(fwidth(ndoth), 0.008, 0.18);
          float specSilky = pow(ndoth, 22.0) * 0.24;
          float specComicGlint = smoothstep(0.87 - ndothFw, 0.92 + ndothFw, ndoth) * 0.56 * (1.0 - smoothstep(0.10, 0.18, ndothFw) * 0.65);

          vec2 glintUv = vWorldPos.xz * 2.4 + vec2(uTime * 0.35, uTime * 0.25);
          vec2 glintCell = floor(glintUv);
          vec2 glintLocal = fract(glintUv) - 0.5;
          float gRnd = hash21(glintCell);
          float gRnd2 = hash21(glintCell + vec2(17.3, 9.1));
          vec2 glintOffset = (vec2(gRnd, gRnd2) - 0.5) * 0.45;
          float glintDist = length(glintLocal - glintOffset);
          float glintFw = clamp(length(fwidth(glintUv)), 0.04, 0.48);
          float glintPulse = pow(0.5 + 0.5 * sin(uTime * 3.1 + gRnd * 6.2831), 5.0);
          float glintDot = (1.0 - smoothstep(0.06, 0.18 + glintFw * 0.7, glintDist)) * (1.0 - smoothstep(0.24, 0.44, glintFw));
          float glintViewMask = smoothstep(0.18, 0.65, ndoth) * smoothstep(88.0, 28.0, camDist) * depthMask;
          float cellularGlint = glintDot * glintPulse * step(0.62, gRnd2) * glintViewMask;

          col += uSunColor * (specSilky + specComicGlint + cellularGlint * 1.15);

          float edgeAlpha = smoothstep(0.0, 0.12, depth);
          float shallowTrans = smoothstep(0.02, 0.24, depth);
          float bodyAlpha = mix(0.32, mix(0.64, 0.95, clamp(absorb, 0.0, 1.0)), shallowTrans);
          float alpha = max(edgeAlpha * bodyAlpha, max(ribbonMask * 0.94, crestInkOutline * 0.92));

          // Precompute fwidth derivatives outside divergent branch for clean zero-seam shoreline AA
          float shoreDistFade = smoothstep(95.0, 45.0, camDist);
          float foamNoisePre = fbmRipples(vWorldPos.xz * 1.35 + vec2(uTime * 0.24, -uTime * 0.18));
          float bankDepthPre = depth + (foamNoisePre - 0.5) * 0.03;
          float bankFw = clamp(fwidth(bankDepthPre), 0.008, 0.12);
          float foamWavePre = 0.5 + 0.5 * sin(depth * 24.0 - uTime * 2.8 + foamNoisePre * 3.8);
          float foamWaveFw = clamp(fwidth(foamWavePre), 0.02, 0.45);

          // Guard shoreline foam rings + dark inked shoreline contour line where water meets land
          if (depth < 0.46) {
            float foamZone = 1.0 - smoothstep(0.01, 0.44, depth);
            float foamCombined = foamWavePre * 0.68 + foamNoisePre * 0.42;
            float foamRing = foamZone * smoothstep(0.46 - foamWaveFw * 0.6, 0.66 + foamWaveFw * 0.6, foamCombined) * shoreDistFade;
            float foamInkEdge = foamZone * smoothstep(0.30 - foamWaveFw * 0.6, 0.46 + foamWaveFw * 0.5, foamCombined) * (1.0 - foamRing) * shoreDistFade;
            float shoreInkLine = smoothstep(0.015 - bankFw * 0.5, 0.045 + bankFw * 0.5, bankDepthPre)
                               * (1.0 - smoothstep(0.075 - bankFw * 0.5, 0.125 + bankFw * 0.8, bankDepthPre))
                               * (1.0 - smoothstep(0.08, 0.12, bankFw) * 0.55);

            col = mix(col, vec3(0.014, 0.012, 0.024), foamInkEdge * 0.88);
            col = mix(col, vec3(0.99, 0.99, 0.98), clamp(foamRing * 0.95, 0.0, 0.97));
            col = mix(col, vec3(0.012, 0.010, 0.022), shoreInkLine * 0.94);
            alpha = max(alpha, max(foamRing * 0.90 * edgeAlpha, shoreInkLine * 0.92));
          }

          // Distance atmospheric haze matching warm washi FogExp2
          float haze = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
          col = mix(col, uFogColor, clamp(haze, 0.0, 1.0));

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>

          // Painted Scroll 3-state Fog-of-War applied in display space to match TerrainRenderer
          float fogRaw = texture2D(uFogMap, vMapUv).r * 255.0;
          float exploredT = smoothstep(0.15, 0.85, fogRaw);
          float visibleT = smoothstep(1.15, 1.85, fogRaw);

          float luma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 memoryWash = mix(vec3(luma) * vec3(0.72, 0.68, 0.64), gl_FragColor.rgb * vec3(0.62, 0.66, 0.78), 0.52);

          vec2 scrollCoord = vWorldPos.xz * 0.042;
          float warpN = valueNoise(scrollCoord + vec2(3.1, 7.4));
          float cloudN = valueNoise(scrollCoord * 1.7 + vec2(warpN * 1.9, -warpN * 1.5));
          float cloudPattern = smoothstep(0.32, 0.76, cloudN);
          float cloudInkEdgeA = smoothstep(0.35, 0.42, cloudN) * (1.0 - smoothstep(0.43, 0.51, cloudN));
          float cloudInkEdgeB = smoothstep(0.62, 0.68, cloudN) * (1.0 - smoothstep(0.69, 0.76, cloudN));
          float cloudInkLine = clamp(cloudInkEdgeA + cloudInkEdgeB * 0.65, 0.0, 1.0);
          vec3 parchment = vec3(0.865, 0.802, 0.675) * (1.0 + (warpN - 0.5) * 0.08);
          vec3 sumiCloud = vec3(0.50, 0.43, 0.36);
          vec3 shroudScroll = mix(parchment, sumiCloud, cloudPattern * 0.54);
          shroudScroll = mix(shroudScroll, vec3(0.16, 0.125, 0.110), cloudInkLine * 0.62);

          gl_FragColor.rgb = mix(shroudScroll, mix(memoryWash, gl_FragColor.rgb, visibleT), exploredT);
        }
      `,
    });

    // Full-map water plane supports ALL 2/3/4/5-player river topologies (diagonal, 3-arm star, 4-way cross, 5-player circular moat!)
    // Fragment shader cleanly discards dry land pixels above waterLevel.
    const geo = new THREE.PlaneGeometry(map.worldSize + 8, map.worldSize + 8, 64, 64);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = map.waterLevel;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'river_water';
  }

  public update(elapsedSeconds: number): void {
    const timeUniform = this.material.uniforms.uTime;
    if (timeUniform) {
      timeUniform.value = elapsedSeconds;
    }
  }

  public updateLighting(
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyColor: THREE.Color,
    fogColor: THREE.Color,
    fogDensity: number,
  ): void {
    (this.material.uniforms.uSunDir!.value as THREE.Vector3).copy(sunDir);
    (this.material.uniforms.uSunColor!.value as THREE.Color).copy(sunColor);
    (this.material.uniforms.uSkyColor!.value as THREE.Color).copy(skyColor);
    (this.material.uniforms.uFogColor!.value as THREE.Color).copy(fogColor);
    this.material.uniforms.uFogDensity!.value = fogDensity;
  }

  public setFogTexture(fogTexture: THREE.DataTexture): void {
    const fogUniform = this.material.uniforms.uFogMap;
    if (fogUniform) {
      fogUniform.value = fogTexture;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.heightTexture.dispose();
  }
}
