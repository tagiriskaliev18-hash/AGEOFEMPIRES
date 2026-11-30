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

          // Hokusai / Ōkami ukiyo-e palette: translucent jade-turquoise (#2ca3b5) -> rich Prussian blue (#104d73)
          vec3 shallowCol = vec3(0.095, 0.425, 0.495); // linear-calibrated #2ca3b5 jade-turquoise
          vec3 deepCol = vec3(0.022, 0.125, 0.255);    // linear-calibrated #104d73 Prussian blue
          float absorb = 1.0 - exp(-depth * 1.45);
          // Woodblock 3-step depth quantization blended smoothly
          float depthBand = mix(absorb, floor(absorb * 3.0 + 0.5) / 3.0, 0.42);
          vec3 waterBody = mix(shallowCol, deepCol, clamp(depthBand, 0.0, 1.0));

          // Stylized Ukiyo-e / Manga curving ink-wave foam ribbons & scrolling spiral crests (波)
          vec2 flowDir = vec2(0.70710678, 0.70710678);
          vec2 perpDir = vec2(-0.70710678, 0.70710678);
          float uAlong = dot(vWorldPos.xz, flowDir);
          float vAcross = dot(vWorldPos.xz, perpDir);

          float spiralCurl = sin(vAcross * 0.78 + sin(uAlong * 0.32 - uTime * 0.95) * 1.6);
          float wavePhase = uAlong * 0.72 - uTime * 1.55 + spiralCurl * 1.35;
          float waveSin = sin(wavePhase);
          float crestNoise = fbmRipples(vec2(uAlong * 0.24 - uTime * 0.55, vAcross * 0.72));
          float waveVal = waveSin + (crestNoise - 0.5) * 0.42;

          float depthMask = smoothstep(0.14, 0.55, depth);
          float ribbonMask = smoothstep(0.78, 0.92, waveVal) * depthMask;
          // Crisp black sumi-e ink outline tightly hugging the Hokusai foam wave crests
          float crestInkOutline = smoothstep(0.65, 0.76, waveVal) * (1.0 - smoothstep(0.79, 0.87, waveVal)) * depthMask;
          float inkShadowMask = smoothstep(0.48, 0.70, waveVal) * (1.0 - ribbonMask) * depthMask;

          // Comic horizontal white-and-ink sparkle dashes gliding down the river
          float laneId = floor(vAcross * 2.2);
          float laneHash = hash21(vec2(laneId, 3.7));
          float laneBand = 1.0 - smoothstep(0.05, 0.16, abs(fract(vAcross * 2.2) - 0.5) * 2.0);
          float dashPhase = fract(uAlong * 0.28 - uTime * (0.95 + laneHash * 0.45) + laneHash * 7.0);
          float dashLen = smoothstep(0.04, 0.14, dashPhase) * (1.0 - smoothstep(0.32, 0.48, dashPhase));
          float dashMask = laneBand * dashLen * step(0.42, laneHash) * smoothstep(0.16, 0.58, depth);
          float isWhiteDash = step(0.66, laneHash);

          waterBody = mix(waterBody, vec3(0.015, 0.058, 0.12), inkShadowMask * 0.58);
          vec3 col = mix(waterBody, mix(uSkyColor * 0.68, vec3(0.22, 0.68, 0.74), 0.45), clamp(fresnel * 0.65, 0.0, 0.75));
          col = mix(col, vec3(0.012, 0.012, 0.022), dashMask * (1.0 - isWhiteDash) * 0.78);
          col = mix(col, vec3(0.95, 0.97, 0.94), dashMask * isWhiteDash * 0.86);
          col = mix(col, vec3(0.012, 0.012, 0.022), crestInkOutline * 0.90);
          col = mix(col, vec3(0.96, 0.98, 0.95), ribbonMask * 0.92);

          // Crisp sunlit ivory specular glints + shallow ford riffle sparkle
          vec3 H = normalize(L + V);
          float ndoth = max(dot(N, H), 0.0);
          float specCore = pow(ndoth, 160.0);
          float specGlint = pow(ndoth, 42.0) * 0.28;
          float shallowMask = (1.0 - smoothstep(0.02, 0.24, depth)) * smoothstep(0.005, 0.03, depth);
          float fordSparkle = shallowMask * pow(ndoth, 34.0) * 1.1;
          col += uSunColor * (specCore * 2.1 + specGlint + fordSparkle);

          float edgeAlpha = smoothstep(0.0, 0.12, depth);
          float shallowTrans = smoothstep(0.02, 0.24, depth);
          float bodyAlpha = mix(0.32, mix(0.64, 0.95, clamp(absorb, 0.0, 1.0)), shallowTrans);
          float alpha = max(edgeAlpha * bodyAlpha, max(ribbonMask * 0.90, crestInkOutline * 0.88));

          // Guard shoreline foam rings + dark inked shoreline contour line where water meets land
          if (depth < 0.46) {
            float foamZone = 1.0 - smoothstep(0.01, 0.44, depth);
            float foamNoise = fbmRipples(vWorldPos.xz * 1.35 + vec2(uTime * 0.24, -uTime * 0.18));
            float foamWave = 0.5 + 0.5 * sin(depth * 24.0 - uTime * 2.8 + foamNoise * 3.8);
            float foamRing = foamZone * smoothstep(0.46, 0.66, foamWave * 0.68 + foamNoise * 0.42);
            float foamInkEdge = foamZone * smoothstep(0.30, 0.46, foamWave * 0.68 + foamNoise * 0.42) * (1.0 - foamRing);
            float bankDepth = depth + (foamNoise - 0.5) * 0.03;
            float shoreInkLine = smoothstep(0.015, 0.045, bankDepth) * (1.0 - smoothstep(0.075, 0.125, bankDepth));

            col = mix(col, vec3(0.015, 0.016, 0.026), foamInkEdge * 0.72);
            col = mix(col, vec3(0.95, 0.97, 0.95), clamp(foamRing * 0.90, 0.0, 0.94));
            col = mix(col, vec3(0.012, 0.011, 0.020), shoreInkLine * 0.92);
            alpha = max(alpha, max(foamRing * 0.88 * edgeAlpha, shoreInkLine * 0.90));
          }

          // Distance atmospheric haze matching warm washi FogExp2
          float distCam = length(cameraPosition - vWorldPos);
          float haze = 1.0 - exp(-uFogDensity * uFogDensity * distCam * distCam);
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

          vec2 scrollCoord = vWorldPos.xz * 0.045;
          float warpN = valueNoise(scrollCoord + vec2(3.1, 7.4));
          float cloudN = valueNoise(scrollCoord * 1.8 + vec2(warpN * 1.8, -warpN * 1.4));
          float cloudPattern = smoothstep(0.34, 0.74, cloudN);
          float cloudInkEdgeA = smoothstep(0.35, 0.42, cloudN) * (1.0 - smoothstep(0.43, 0.50, cloudN));
          float cloudInkEdgeB = smoothstep(0.63, 0.68, cloudN) * (1.0 - smoothstep(0.69, 0.75, cloudN));
          float cloudInkLine = clamp(cloudInkEdgeA + cloudInkEdgeB * 0.75, 0.0, 1.0);
          vec2 fStUv = vec2(gl_FragCoord.x - gl_FragCoord.y, gl_FragCoord.x + gl_FragCoord.y) * (0.70710678 / 5.5);
          float fDot = 1.0 - smoothstep(0.16, 0.26, length(fract(fStUv) - 0.5));
          vec3 parchment = vec3(0.855, 0.788, 0.655);
          vec3 sumiCloud = vec3(0.48, 0.41, 0.34);
          vec3 shroudScroll = mix(parchment, sumiCloud, cloudPattern * 0.56);
          shroudScroll = mix(shroudScroll, vec3(0.34, 0.28, 0.23), fDot * cloudPattern * 0.38);
          shroudScroll = mix(shroudScroll, vec3(0.12, 0.095, 0.085), cloudInkLine * 0.72);

          gl_FragColor.rgb = mix(shroudScroll, mix(memoryWash, gl_FragColor.rgb, visibleT), exploredT);
        }
      `,
    });

    const geo = this.buildDiagonalRiverRibbon(map.worldSize * 0.76, minV, maxV);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = map.waterLevel;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'river_water';
  }

  private buildDiagonalRiverRibbon(uHalfExtent: number, vMin: number, vMax: number): THREE.BufferGeometry {
    const segsU = 96;
    const segsV = 20;
    const cols = segsV + 1;
    const rows = segsU + 1;
    const vertCount = rows * cols;

    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const invSqrt2 = Math.SQRT1_2;

    for (let iu = 0; iu < rows; iu++) {
      const tu = iu / segsU;
      const u = -uHalfExtent + tu * (uHalfExtent * 2);
      for (let iv = 0; iv < cols; iv++) {
        const tv = iv / segsV;
        const v = vMin + tv * (vMax - vMin);
        const x = (u + v) * invSqrt2;
        const z = (u - v) * invSqrt2;
        const idx = iu * cols + iv;
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = 0;
        positions[idx * 3 + 2] = z;
        uvs[idx * 2] = tu;
        uvs[idx * 2 + 1] = tv;
      }
    }

    const indices = new Uint16Array(segsU * segsV * 6);
    let ptr = 0;
    for (let iu = 0; iu < segsU; iu++) {
      for (let iv = 0; iv < segsV; iv++) {
        const i00 = iu * cols + iv;
        const i10 = i00 + 1;
        const i01 = i00 + cols;
        const i11 = i01 + 1;
        indices[ptr++] = i00;
        indices[ptr++] = i01;
        indices[ptr++] = i10;
        indices[ptr++] = i10;
        indices[ptr++] = i01;
        indices[ptr++] = i11;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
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
