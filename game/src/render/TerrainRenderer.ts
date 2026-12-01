import * as THREE from 'three';

export interface TerrainMapLike {
  gridSize: number;
  worldSize: number;
  cellSize: number;
  waterLevel: number;
  heights: Float32Array;
  biomeWeights: Uint8Array;
  sampleHeight(x: number, z: number): number;
  playerBase?: { x: number; z: number };
  aiBase?: { x: number; z: number };
  fords?: Array<{ x: number; z: number; angle?: number }>;
  toriiSpots?: Array<{ x: number; z: number; rotation?: number; angle?: number }>;
  initialBuildings?: Array<{ x: number; z: number }>;
}

export interface FogLike {
  gridSize: number;
  version?: number;
  getPlayerFogData(): Uint8Array;
}

const TERRAIN_LAYERS = ['grass', 'mud', 'road', 'rock', 'sand'] as const;
const TEXTURE_ARRAY_SIZE = 512;
const SKIRT_HALF_EXTENT = 235; // 470m x 470m outer skirt
const SKIRT_RINGS = 12;

export class TerrainRenderer {
  public readonly group = new THREE.Group();
  private readonly map: TerrainMapLike;

  private terrainMesh: THREE.Mesh;
  private terrainMat: THREE.MeshStandardMaterial;
  private biomeTexture: THREE.DataTexture;
  private fogTexture: THREE.DataTexture;
  private fogDataBuffer: Uint8Array;
  private lastFogVersion = -1;
  private fogUploadAccum = 0;
  private fogUploadedOnce = false;

  private albedoArray: THREE.DataArrayTexture;
  private normalArray: THREE.DataArrayTexture;
  private roughArray: THREE.DataArrayTexture;

  private readonly uAlbedoArray = { value: null as unknown as THREE.DataArrayTexture };
  private readonly uNormalArray = { value: null as unknown as THREE.DataArrayTexture };
  private readonly uRoughArray = { value: null as unknown as THREE.DataArrayTexture };
  private readonly uBiomeMap = { value: null as unknown as THREE.DataTexture };
  private readonly uFogMap = { value: null as unknown as THREE.DataTexture };
  private readonly uWorldSize = { value: 300 };
  private readonly uWorldHalf = { value: 150 };
  private readonly uWaterLevel = { value: 0 };
  private readonly uTime = { value: 0 };
  private readonly uCloudShadowStrength = { value: 0.48 };

  private decalTexture: THREE.CanvasTexture | null = null;
  private decalMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly decals = new Map<number, THREE.Mesh>();

  constructor(map: TerrainMapLike) {
    this.map = map;
    this.uWorldSize.value = map.worldSize;
    this.uWorldHalf.value = map.worldSize * 0.5;
    this.uWaterLevel.value = map.waterLevel;

    // 1. Biome RGBA DataTexture (128x128)
    this.biomeTexture = new THREE.DataTexture(
      new Uint8Array(map.biomeWeights),
      map.gridSize,
      map.gridSize,
      THREE.RGBAFormat,
      THREE.UnsignedByteType,
    );
    this.biomeTexture.magFilter = THREE.LinearFilter;
    this.biomeTexture.minFilter = THREE.LinearFilter;
    this.biomeTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.biomeTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.biomeTexture.needsUpdate = true;
    this.uBiomeMap.value = this.biomeTexture;

    // 2. Fog-of-War RedFormat DataTexture (128x128)
    this.fogDataBuffer = new Uint8Array(map.gridSize * map.gridSize);
    this.fogDataBuffer.fill(2);
    this.fogTexture = new THREE.DataTexture(
      this.fogDataBuffer,
      map.gridSize,
      map.gridSize,
      THREE.RedFormat,
      THREE.UnsignedByteType,
    );
    this.fogTexture.magFilter = THREE.LinearFilter;
    this.fogTexture.minFilter = THREE.LinearFilter;
    this.fogTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.fogTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.fogTexture.needsUpdate = true;
    this.uFogMap.value = this.fogTexture;

    // 3. Initial 1x1x5 placeholder texture arrays while PBR textures decode
    this.albedoArray = this.createPlaceholderArray(
      [
        [72, 168, 56, 255],
        [46, 132, 62, 255],
        [218, 174, 96, 255],
        [72, 88, 136, 255],
        [216, 190, 128, 255],
      ],
      THREE.SRGBColorSpace,
    );
    this.normalArray = this.createPlaceholderArray(
      [
        [128, 128, 255, 255],
        [128, 128, 255, 255],
        [128, 128, 255, 255],
        [128, 128, 255, 255],
        [128, 128, 255, 255],
      ],
      THREE.NoColorSpace,
    );
    this.roughArray = this.createPlaceholderArray(
      [
        [220, 220, 220, 255],
        [215, 215, 215, 255],
        [225, 225, 225, 255],
        [205, 205, 205, 255],
        [210, 210, 210, 255],
      ],
      THREE.NoColorSpace,
    );

    this.uAlbedoArray.value = this.albedoArray;
    this.uNormalArray.value = this.normalArray;
    this.uRoughArray.value = this.roughArray;

    // 4. PBR Terrain Material preserving PCFShadowMap + Sun + Hemi + PMREM
    this.terrainMat = this.createTerrainMaterial();

    // 5. Build playable heightfield + seamless rolling outer skirt
    const geometry = this.buildUnifiedTerrainGeometry();
    this.terrainMesh = new THREE.Mesh(geometry, this.terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.castShadow = false;
    this.terrainMesh.name = 'terrain_surface';
    this.group.add(this.terrainMesh);

    // 6. Elevated terrain-hugging Fog-of-War Ink-Cloud Shroud Canopy:
    //    Guarantees ZERO water rivers, grass tufts, flowers, pebbles, reeds, or shadows ever peek through unexplored fog!
    this.fogCanopyMesh = this.buildFogCanopyMesh();
    this.group.add(this.fogCanopyMesh);
  }

  private readonly fogCanopyMesh: THREE.Mesh;

  private buildFogCanopyMesh(): THREE.Mesh {
    const segs = 64;
    const span = this.map.worldSize + 12;
    const geo = new THREE.PlaneGeometry(span, span, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const half = this.map.worldSize * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const cx = Math.max(-half, Math.min(half, x));
      const cz = Math.max(-half, Math.min(half, z));
      const h = Math.max(this.map.waterLevel, this.map.sampleHeight(cx, cz));
      pos.setY(i, h + 1.15);
    }
    pos.needsUpdate = true;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uFogMap: this.uFogMap,
        uWorldSize: { value: this.map.worldSize },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFogMap;
        uniform float uWorldSize;
        varying vec3 vWorldPos;
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        void main() {
          vec2 uv = clamp((vWorldPos.xz + uWorldSize * 0.5) / uWorldSize, 0.001, 0.999);
          float fogRaw = texture2D(uFogMap, uv).r * 255.0;
          float alpha = 1.0 - smoothstep(0.18, 0.92, fogRaw);
          if (alpha <= 0.01) discard;
          vec2 sc = vWorldPos.xz * 0.042;
          float w = vnoise(sc + vec2(3.1, 7.4));
          float c = vnoise(sc * 1.7 + vec2(w * 1.9, -w * 1.5));
          float pat = smoothstep(0.32, 0.76, c);
          vec3 parchment = vec3(0.865, 0.802, 0.675) * (1.0 + (w - 0.5) * 0.08);
          vec3 sumiCloud = vec3(0.50, 0.43, 0.36);
          vec3 col = mix(parchment, sumiCloud, pat * 0.54);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 8;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.raycast = () => {};
    return mesh;
  }

  public async loadTextures(): Promise<void> {
    const size = TEXTURE_ARRAY_SIZE;
    const albedoData = new Uint8Array(size * size * 4 * TERRAIN_LAYERS.length);
    const normalData = new Uint8Array(size * size * 4 * TERRAIN_LAYERS.length);
    const roughData = new Uint8Array(size * size * 4 * TERRAIN_LAYERS.length);

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const loadImage = (url: string): Promise<HTMLImageElement | null> =>
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => {
          console.warn(`[TerrainRenderer] Failed to load texture: ${url}`);
          resolve(null);
        };
        img.src = url;
      });

    const writeLayer = (
      dst: Uint8Array,
      layerIdx: number,
      img: HTMLImageElement | null,
      fallbackRgba: [number, number, number, number],
    ): void => {
      const layerStride = size * size * 4;
      const offset = layerIdx * layerStride;
      if (img && ctx) {
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        const pixels = ctx.getImageData(0, 0, size, size).data;
        dst.set(pixels, offset);
      } else {
        for (let i = 0; i < size * size; i++) {
          const p = offset + i * 4;
          dst[p] = fallbackRgba[0];
          dst[p + 1] = fallbackRgba[1];
          dst[p + 2] = fallbackRgba[2];
          dst[p + 3] = fallbackRgba[3];
        }
      }
    };

    const fallbackAlbedos: Array<[number, number, number, number]> = [
      [72, 168, 56, 255],
      [46, 132, 62, 255],
      [218, 174, 96, 255],
      [72, 88, 136, 255],
      [216, 190, 128, 255],
    ];

    await Promise.all(
      TERRAIN_LAYERS.map(async (layer, idx) => {
        const [albImg, nrmImg, rghImg] = await Promise.all([
          loadImage(`assets/textures/terrain/${layer}_albedo.jpg`),
          loadImage(`assets/textures/terrain/${layer}_normal.png`),
          loadImage(`assets/textures/terrain/${layer}_rough.jpg`),
        ]);
        writeLayer(albedoData, idx, albImg, fallbackAlbedos[idx]!);
        writeLayer(normalData, idx, nrmImg, [128, 128, 255, 255]);
        writeLayer(roughData, idx, rghImg, [216, 216, 216, 255]);
      }),
    );

    const nextAlbedo = this.createArrayTexture(albedoData, size, TERRAIN_LAYERS.length, THREE.SRGBColorSpace);
    const nextNormal = this.createArrayTexture(normalData, size, TERRAIN_LAYERS.length, THREE.NoColorSpace);
    const nextRough = this.createArrayTexture(roughData, size, TERRAIN_LAYERS.length, THREE.NoColorSpace);

    this.albedoArray.dispose();
    this.normalArray.dispose();
    this.roughArray.dispose();

    this.albedoArray = nextAlbedo;
    this.normalArray = nextNormal;
    this.roughArray = nextRough;

    this.uAlbedoArray.value = nextAlbedo;
    this.uNormalArray.value = nextNormal;
    this.uRoughArray.value = nextRough;
  }

  public update(elapsedSeconds: number, cloudStrength = 0.48): void {
    this.uTime.value = elapsedSeconds;
    this.uCloudShadowStrength.value = cloudStrength;
  }

  public updateFog(fog: FogLike, dt = 0.016): void {
    if (fog.version !== undefined) {
      if (this.fogUploadedOnce && fog.version === this.lastFogVersion) {
        return;
      }
      this.lastFogVersion = fog.version;
    } else {
      this.fogUploadAccum += dt;
      if (this.fogUploadedOnce && this.fogUploadAccum < 0.22) {
        return;
      }
      this.fogUploadAccum = 0;
    }

    const src = fog.getPlayerFogData();
    if (src.length === this.fogDataBuffer.length) {
      this.fogDataBuffer.set(src);
      this.fogTexture.needsUpdate = true;
      this.fogUploadedOnce = true;
    }
  }

  public getFogTexture(): THREE.DataTexture {
    return this.fogTexture;
  }

  public getRaycastTarget(): THREE.Mesh {
    return this.terrainMesh;
  }

  public addBuildingDecal(buildingId: number, x: number, z: number, radius: number): void {
    this.removeBuildingDecal(buildingId);

    if (!this.decalTexture) {
      this.decalTexture = this.createFoundationDecalTexture();
      this.decalMaterial = new THREE.MeshStandardMaterial({
        map: this.decalTexture,
        transparent: true,
        depthWrite: false,
        roughness: 0.94,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    }

    const segs = 8;
    const size = radius * 2;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = x + lx;
      const wz = z + lz;
      pos.setY(i, this.map.sampleHeight(wx, wz) + 0.045);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, this.decalMaterial!);
    mesh.position.set(x, 0, z);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.renderOrder = 1;
    this.group.add(mesh);
    this.decals.set(buildingId, mesh);
  }

  public removeBuildingDecal(buildingId: number): void {
    const existing = this.decals.get(buildingId);
    if (!existing) return;
    this.group.remove(existing);
    existing.geometry.dispose();
    this.decals.delete(buildingId);
  }

  public clearDecals(): void {
    for (const id of Array.from(this.decals.keys())) {
      this.removeBuildingDecal(id);
    }
  }

  private createPlaceholderArray(
    layers: Array<[number, number, number, number]>,
    colorSpace: THREE.ColorSpace,
  ): THREE.DataArrayTexture {
    const data = new Uint8Array(layers.length * 4);
    for (let i = 0; i < layers.length; i++) {
      const c = layers[i]!;
      data[i * 4] = c[0];
      data[i * 4 + 1] = c[1];
      data[i * 4 + 2] = c[2];
      data[i * 4 + 3] = c[3];
    }
    const tex = new THREE.DataArrayTexture(data, 1, 1, layers.length);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  private createArrayTexture(
    data: Uint8Array<ArrayBuffer>,
    size: number,
    depth: number,
    colorSpace: THREE.ColorSpace,
  ): THREE.DataArrayTexture {
    const tex = new THREE.DataArrayTexture(data, size, size, depth);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }

  private buildUnifiedTerrainGeometry(): THREE.BufferGeometry {
    const n = this.map.gridSize;
    const pad = SKIRT_RINGS;
    const total = n + pad * 2;
    const half = this.map.worldSize * 0.5;
    const cell = this.map.cellSize;
    const edgeCoord = half - 0.5 * cell; // 95.25m for 128 * 1.5
    const skirtSpan = SKIRT_HALF_EXTENT - edgeCoord;

    const axisCoord = (idx: number): number => {
      if (idx < pad) {
        const t = (pad - idx) / pad;
        const eased = t * (0.45 + 0.55 * t);
        return -edgeCoord - skirtSpan * eased;
      }
      if (idx >= pad + n) {
        const t = (idx - (pad + n - 1)) / pad;
        const eased = t * (0.45 + 0.55 * t);
        return edgeCoord + skirtSpan * eased;
      }
      const gx = idx - pad;
      return -half + (gx + 0.5) * cell;
    };

    const vertexCount = total * total;
    const positions = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);

    for (let iz = 0; iz < total; iz++) {
      const z = axisCoord(iz);
      const cz = Math.max(0, Math.min(n - 1, iz - pad));
      for (let ix = 0; ix < total; ix++) {
        const x = axisCoord(ix);
        const cx = Math.max(0, Math.min(n - 1, ix - pad));
        const edgeH = this.map.heights[cz * n + cx] ?? 0;

        let y = edgeH;
        if (ix < pad || ix >= pad + n || iz < pad || iz >= pad + n) {
          const outX = Math.max(0, Math.abs(x) - edgeCoord);
          const outZ = Math.max(0, Math.abs(z) - edgeCoord);
          const outDist = Math.hypot(outX, outZ);
          const ratio = Math.min(1, outDist / skirtSpan);
          const roll =
            Math.sin(x * 0.042 + z * 0.025) * 1.8 +
            Math.cos(z * 0.055 - x * 0.03) * 1.2 +
            1.6;
          // Preserve low river valley near NW/SE diagonal extensions
          const diagDist = Math.abs(x - z) * Math.SQRT1_2;
          const riverValleyMask = Math.min(1, Math.max(0, (diagDist - 8) / 14));
          y = edgeH + roll * ratio * riverValleyMask;
        }

        const vIdx = iz * total + ix;
        positions[vIdx * 3] = x;
        positions[vIdx * 3 + 1] = y;
        positions[vIdx * 3 + 2] = z;

        uvs[vIdx * 2] = (x + half) / this.map.worldSize;
        uvs[vIdx * 2 + 1] = (z + half) / this.map.worldSize;
      }
    }

    const quadCount = (total - 1) * (total - 1);
    const indices = new Uint32Array(quadCount * 6);
    let ptr = 0;
    for (let iz = 0; iz < total - 1; iz++) {
      for (let ix = 0; ix < total - 1; ix++) {
        const i00 = iz * total + ix;
        const i10 = i00 + 1;
        const i01 = i00 + total;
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
    return geo;
  }

  private createTerrainMaterial(): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.02,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uAlbedoArray = this.uAlbedoArray;
      shader.uniforms.uNormalArray = this.uNormalArray;
      shader.uniforms.uRoughArray = this.uRoughArray;
      shader.uniforms.uBiomeMap = this.uBiomeMap;
      shader.uniforms.uFogMap = this.uFogMap;
      shader.uniforms.uWorldSize = this.uWorldSize;
      shader.uniforms.uWorldHalf = this.uWorldHalf;
      shader.uniforms.uWaterLevel = this.uWaterLevel;
      shader.uniforms.uTime = this.uTime;
      shader.uniforms.uCloudShadowStrength = this.uCloudShadowStrength;

      shader.vertexShader =
        `varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;
        varying vec3 vTerrainViewTangent;
        varying vec3 vTerrainViewBitangent;\n` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vTerrainWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        vTerrainWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );
        vTerrainViewTangent = normalize( normalMatrix * vec3( 1.0, 0.0, 0.0 ) );
        vTerrainViewBitangent = normalize( normalMatrix * vec3( 0.0, 0.0, -1.0 ) );`,
      );

      shader.fragmentShader =
        `uniform sampler2DArray uAlbedoArray;
        uniform sampler2DArray uNormalArray;
        uniform sampler2DArray uRoughArray;
        uniform sampler2D uBiomeMap;
        uniform sampler2D uFogMap;
        uniform float uWorldSize;
        uniform float uWorldHalf;
        uniform float uWaterLevel;
        uniform float uTime;
        uniform float uCloudShadowStrength;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;
        varying vec3 vTerrainViewTangent;
        varying vec3 vTerrainViewBitangent;

        float terrainHash( vec2 p ) {
          p = fract( p * vec2( 127.1, 311.7 ) );
          p += dot( p, p + 34.23 );
          return fract( p.x * p.y );
        }

        float terrainMacroNoise( vec2 p ) {
          vec2 i = floor( p );
          vec2 f = fract( p );
          vec2 u = f * f * ( 3.0 - 2.0 * f );
          return mix(
            mix( terrainHash( i ), terrainHash( i + vec2( 1.0, 0.0 ) ), u.x ),
            mix( terrainHash( i + vec2( 0.0, 1.0 ) ), terrainHash( i + vec2( 1.0, 1.0 ) ), u.x ),
            u.y
          );
        }

        float terrainSumiStroke( vec2 p ) {
          vec2 dUv = vec2( p.x * 0.78 + p.y * 0.62, -p.x * 0.62 + p.y * 0.78 );
          float press = terrainMacroNoise( vec2( dUv.x * 0.85, dUv.y * 2.25 ) );
          float phase = dUv.y * 2.35 + ( terrainMacroNoise( vec2( dUv.x * 1.25, dUv.y * 1.05 ) ) - 0.5 ) * 0.56;
          float ribbon = abs( fract( phase ) - 0.5 ) * 2.0;
          float bristle = terrainMacroNoise( vec2( dUv.x * 1.75, dUv.y * 7.80 ) );
          float width = mix( 0.12, 0.42, smoothstep( 0.24, 0.82, press ) );
          return ( 1.0 - smoothstep( width * 0.40, width + 0.16, ribbon ) ) * smoothstep( 0.24, 0.72, bristle + press * 0.34 );
        }

        void computeTerrainWeights(
          out float wGrass,
          out float wMud,
          out float wRoad,
          out float wRock,
          out float wSand,
          out vec2 mapUv
        ) {
          mapUv = clamp( ( vTerrainWorldPos.xz + uWorldHalf ) / uWorldSize, vec2( 0.004 ), vec2( 0.996 ) );
          vec4 bw = texture2D( uBiomeMap, mapUv );
          float nearWater = 1.0 - smoothstep( uWaterLevel + 0.05, uWaterLevel + 0.85, vTerrainWorldPos.y );
          float underwater = 1.0 - smoothstep( uWaterLevel - 0.35, uWaterLevel + 0.25, vTerrainWorldPos.y );
          float slopeRock = smoothstep( 0.88, 0.70, vTerrainWorldNormal.y );

          wGrass = bw.r;
          wMud = bw.g;
          wRoad = bw.b;
          wSand = bw.a * nearWater + underwater * 0.45;
          wRock = bw.a * ( 1.0 - nearWater ) + slopeRock * 0.75;

          float invSum = 1.0 / max( 0.0001, wGrass + wMud + wRoad + wRock + wSand );
          wGrass *= invSum;
          wMud *= invSum;
          wRoad *= invSum;
          wRock *= invSum;
          wSand *= invSum;
        }\n` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float twGrass, twMud, twRoad, twRock, twSand;
        vec2 tMapUv;
        computeTerrainWeights( twGrass, twMud, twRoad, twRock, twSand, tMapUv );

        vec2 tUv = vTerrainWorldPos.xz * 0.115;
        vec2 tUvMacro = vTerrainWorldPos.xz * 0.034 + vec2( 0.37, 0.71 );
        float macroA = terrainMacroNoise( vTerrainWorldPos.xz * 0.036 );
        float macroB = terrainMacroNoise( vTerrainWorldPos.xz * 0.082 + vec2( 11.4, 7.2 ) );
        // Expressive, sweeping Ōkami fude brush-stroke washes anchored in world space (zero high-freq shimmer!)
        float flowWarp = ( macroA - 0.5 ) * 1.45 + ( macroB - 0.5 ) * 0.45;
        float brushSweep = terrainMacroNoise( vec2(
          vTerrainWorldPos.x * 0.058 + vTerrainWorldPos.z * 0.038,
          vTerrainWorldPos.z * 0.145 - vTerrainWorldPos.x * 0.095 + flowWarp
        ) );
        float brushBristle = terrainMacroNoise( vec2(
          vTerrainWorldPos.x * 0.16 + vTerrainWorldPos.z * 0.11,
          vTerrainWorldPos.z * 0.042 - vTerrainWorldPos.x * 0.028 + flowWarp * 0.9
        ) );
        // Soft watercolor pigment pooling where broad wet brush washes meet
        float washEdge = smoothstep( 0.34, 0.50, brushSweep ) * ( 1.0 - smoothstep( 0.52, 0.68, brushSweep ) );
        float strokeMod = 0.90 + brushSweep * 0.16 + ( brushBristle - 0.5 ) * 0.12 - washEdge * 0.06;

        vec3 blendedAlbedo = vec3( 0.0 );
        if ( twGrass > 0.002 ) {
          vec3 gClose = texture( uAlbedoArray, vec3( tUv, 0.0 ) ).rgb;
          vec3 gMacro = texture( uAlbedoArray, vec3( tUvMacro, 0.0 ) ).rgb;
          vec3 albGrass = mix( gClose, gMacro, 0.58 );
          float gLum = dot( albGrass, vec3( 0.299, 0.587, 0.114 ) );
          // Lush vibrant comic-book Japanese meadows: sunlit spring-lime vs jade-emerald troughs
          vec3 sunlitMatcha = vec3( 0.46, 0.82, 0.18 );
          vec3 jadeEmerald = vec3( 0.13, 0.56, 0.24 );
          float meadowMix = clamp( macroA * 0.38 + brushSweep * 0.44 + brushBristle * 0.18, 0.0, 1.0 );
          vec3 shinshuGrass = mix( jadeEmerald, sunlitMatcha, smoothstep( 0.28, 0.56, meadowMix ) );
          // Rich emerald-teal shadow trough accent along brush transitions
          shinshuGrass = mix( shinshuGrass, vec3( 0.09, 0.44, 0.24 ), washEdge * 0.34 );
          albGrass = mix( albGrass * vec3( 0.86, 1.02, 0.68 ), shinshuGrass * ( 0.78 + gLum * 0.38 ), 0.90 );
          albGrass *= strokeMod;
          blendedAlbedo += albGrass * twGrass;
        }
        if ( twMud > 0.002 ) {
          vec3 mClose = texture( uAlbedoArray, vec3( tUv, 1.0 ) ).rgb;
          vec3 mMacro = texture( uAlbedoArray, vec3( tUvMacro, 1.0 ) ).rgb;
          vec3 albMud = mix( mClose, mMacro, 0.55 );
          float mLum = dot( albMud, vec3( 0.299, 0.587, 0.114 ) );
          // Lush enchanted mossy emerald-teal grove floor
          vec3 groveJadeMoss = mix( vec3( 0.11, 0.44, 0.22 ), vec3( 0.32, 0.64, 0.20 ), smoothstep( 0.24, 0.72, brushSweep ) );
          albMud = mix( albMud * vec3( 0.80, 0.94, 0.68 ), groveJadeMoss * ( 0.76 + mLum * 0.40 ), 0.88 );
          albMud *= strokeMod;
          blendedAlbedo += albMud * twMud;
        }
        if ( twRoad > 0.002 ) {
          vec3 rClose = texture( uAlbedoArray, vec3( tUv * 1.05, 2.0 ) ).rgb;
          vec3 rMacro = texture( uAlbedoArray, vec3( tUvMacro * 1.1, 2.0 ) ).rgb;
          vec3 albRoad = mix( rClose, rMacro, 0.52 );
          float rLum = dot( albRoad, vec3( 0.299, 0.587, 0.114 ) );
          // Warm vibrant golden-ochre parchment temple path framed by crisp comic black ink borders
          vec3 templeOchre = vec3( 0.86, 0.68, 0.38 );
          float shoulderMask = smoothstep( 0.06, 0.36, twRoad ) * ( 1.0 - smoothstep( 0.54, 0.88, twRoad ) );
          float roadEdgeWobble = ( brushBristle - 0.5 ) * 0.06;
          float roadInkBorder = smoothstep( 0.14 + roadEdgeWobble, 0.24 + roadEdgeWobble, twRoad )
                              * ( 1.0 - smoothstep( 0.27 + roadEdgeWobble, 0.40 + roadEdgeWobble, twRoad ) );
          albRoad = mix( albRoad, templeOchre * ( 0.80 + rLum * 0.36 ), 0.86 );
          albRoad *= mix( vec3( 1.0 ), vec3( 0.74, 0.58, 0.36 ), shoulderMask * 0.56 );
          albRoad = mix( albRoad, vec3( 0.022, 0.016, 0.032 ), roadInkBorder * 0.82 );
          albRoad *= 0.94 + 0.14 * brushSweep;
          blendedAlbedo += albRoad * twRoad;
        }
        if ( twRock > 0.002 ) {
          vec3 rClose = texture( uAlbedoArray, vec3( tUv * 0.85, 3.0 ) ).rgb;
          vec3 rMacro = texture( uAlbedoArray, vec3( tUvMacro, 3.0 ) ).rgb;
          vec3 albRock = mix( rClose, rMacro, 0.54 );
          float rkLum = dot( albRock, vec3( 0.299, 0.587, 0.114 ) );
          // Dramatic comic-book cobalt-slate cliffs with bold black ridge ink strokes
          vec3 slateIndigo = mix( vec3( 0.18, 0.24, 0.42 ), vec3( 0.36, 0.42, 0.58 ), smoothstep( 0.28, 0.72, brushSweep ) );
          albRock = mix( albRock, slateIndigo * ( 0.76 + rkLum * 0.42 ), 0.88 );
          float cliffEdgeInk = smoothstep( 0.68, 0.80, vTerrainWorldNormal.y ) * ( 1.0 - smoothstep( 0.82, 0.92, vTerrainWorldNormal.y ) );
          albRock = mix( albRock, vec3( 0.016, 0.012, 0.028 ), cliffEdgeInk * 0.84 );
          albRock *= 0.90 + 0.18 * macroA;
          blendedAlbedo += albRock * twRock;
        }
        if ( twSand > 0.002 ) {
          vec3 sClose = texture( uAlbedoArray, vec3( tUv, 4.0 ) ).rgb;
          vec3 sMacro = texture( uAlbedoArray, vec3( tUvMacro, 4.0 ) ).rgb;
          vec3 albSand = mix( sClose, sMacro, 0.54 );
          float sLum = dot( albSand, vec3( 0.299, 0.587, 0.114 ) );
          vec3 riverPebbleIvory = vec3( 0.84, 0.74, 0.50 );
          albSand = mix( albSand, riverPebbleIvory * ( 0.80 + sLum * 0.36 ), 0.82 );
          albSand *= 0.94 + 0.12 * brushSweep;
          blendedAlbedo += albSand * twSand;
        }

        // Anti-aliased multi-scale hand-brushed topographic ink strokes on steep slopes & cliff ridges
        float tCamDist = length( vViewPosition );
        float tFarBlend = smoothstep( 36.0, 96.0, tCamDist );
        float tSlope = 1.0 - clamp( vTerrainWorldNormal.y, 0.0, 1.0 );
        float tSlopeMask = smoothstep( 0.20, 0.34, tSlope );

        float topoCoordNear = vTerrainWorldPos.y * 1.15 + ( brushBristle - 0.5 ) * 0.22;
        float topoFwNear = clamp( fwidth( topoCoordNear ), 0.02, 0.48 );
        float topoDistNear = abs( fract( topoCoordNear ) - 0.5 ) * 2.0;
        float topoInkNear = ( 1.0 - smoothstep( 0.05, 0.16 + topoFwNear * 1.2, topoDistNear ) )
                          * tSlopeMask
                          * ( 1.0 - smoothstep( 0.26, 0.46, topoFwNear ) );

        float topoCoordMacro = vTerrainWorldPos.y * 0.48 + ( brushBristle - 0.5 ) * 0.35;
        float topoFwMacro = clamp( fwidth( topoCoordMacro ), 0.02, 0.48 );
        float topoDistMacro = abs( fract( topoCoordMacro ) - 0.5 ) * 2.0;
        float topoInkMacro = ( 1.0 - smoothstep( 0.06, 0.19 + topoFwMacro * 1.25, topoDistMacro ) )
                           * tSlopeMask
                           * ( 1.0 - smoothstep( 0.32, 0.47, topoFwMacro ) );

        float topoInkLine = clamp( mix( topoInkNear, max( topoInkNear * 0.35, topoInkMacro ), tFarBlend ), 0.0, 1.0 );
        blendedAlbedo = mix( blendedAlbedo, vec3( 0.018, 0.014, 0.030 ), topoInkLine * mix( 0.78, 0.62, tFarBlend ) );

        float wetBank = 1.0 - smoothstep( uWaterLevel - 0.15, uWaterLevel + 0.35, vTerrainWorldPos.y );
        vec3 wetTint = mix( vec3( 1.0 ), vec3( 0.56, 0.60, 0.66 ), wetBank * 0.72 );
        diffuseColor.rgb *= blendedAlbedo * wetTint;`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float blendedRough = 0.0;
        if ( twGrass > 0.002 ) blendedRough += texture( uRoughArray, vec3( tUv, 0.0 ) ).g * twGrass;
        if ( twMud > 0.002 )  blendedRough += texture( uRoughArray, vec3( tUv, 1.0 ) ).g * twMud;
        if ( twRoad > 0.002 ) blendedRough += texture( uRoughArray, vec3( tUv * 1.05, 2.0 ) ).g * twRoad;
        if ( twRock > 0.002 ) blendedRough += texture( uRoughArray, vec3( tUv * 0.85, 3.0 ) ).g * twRock;
        if ( twSand > 0.002 ) blendedRough += texture( uRoughArray, vec3( tUv, 4.0 ) ).g * twSand;
        float wetRoughMask = 1.0 - smoothstep( uWaterLevel - 0.15, uWaterLevel + 0.35, vTerrainWorldPos.y );
        roughnessFactor = clamp( mix( max( 0.84, roughness * blendedRough ), 0.34, wetRoughMask * 0.58 ), 0.34, 0.98 );`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 blendedN = vec3( 0.0, 0.0, 0.001 );
        if ( twGrass > 0.002 ) blendedN += ( texture( uNormalArray, vec3( tUv, 0.0 ) ).xyz * 2.0 - 1.0 ) * twGrass;
        if ( twMud > 0.002 )  blendedN += ( texture( uNormalArray, vec3( tUv, 1.0 ) ).xyz * 2.0 - 1.0 ) * twMud;
        if ( twRoad > 0.002 ) blendedN += ( texture( uNormalArray, vec3( tUv * 1.05, 2.0 ) ).xyz * 2.0 - 1.0 ) * twRoad;
        if ( twRock > 0.002 ) blendedN += ( texture( uNormalArray, vec3( tUv * 0.85, 3.0 ) ).xyz * 2.0 - 1.0 ) * twRock;
        if ( twSand > 0.002 ) blendedN += ( texture( uNormalArray, vec3( tUv, 4.0 ) ).xyz * 2.0 - 1.0 ) * twSand;
        blendedN = normalize( blendedN );
        // Soft painterly normal strength — eliminates high-frequency micro-bump shimmer across meadows!
        blendedN.xy *= 0.36;
        vec3 tT = normalize( vTerrainViewTangent - normal * dot( normal, vTerrainViewTangent ) );
        vec3 tB = normalize( vTerrainViewBitangent - normal * dot( normal, vTerrainViewBitangent ) );
        normal = normalize( mat3( tT, tB, normal ) * blendedN );`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Crisp 3-step comic cel ramp + vibrant royal-indigo shadows + 1.26x comic saturation boost
        float tAlbedoLum = max( 0.04, dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) ) );
        float tDirectLum = dot( reflectedLight.directDiffuse, vec3( 0.299, 0.587, 0.114 ) );
        float tLightLvl = clamp( tDirectLum / tAlbedoLum, 0.0, 1.6 );

        // Drifting painted cloud shadows BEFORE tBrushLight cel quantization
        vec2 tCloudUv = vTerrainWorldPos.xz * 0.015 + vec2( uTime * 0.022, uTime * 0.013 );
        float tCloudField = terrainMacroNoise( tCloudUv ) * 0.65 + terrainMacroNoise( tCloudUv * 2.1 + vec2( 7.3, -4.1 ) ) * 0.35;
        float tCloudFw = max( 0.025, fwidth( tCloudField ) * 1.4 );
        float tCloudClear = smoothstep( 0.44 - tCloudFw, 0.56 + tCloudFw, tCloudField );
        float tCloudMask = mix( 1.0, mix( 0.54, 1.0, tCloudClear ), clamp( uCloudShadowStrength, 0.0, 1.0 ) );

        float tBrushLight = tLightLvl * tCloudMask + ( brushSweep - 0.5 ) * 0.12;
        float tBandMid = smoothstep( 0.16, 0.26, tBrushLight );
        float tBandHi = smoothstep( 0.56, 0.68, tBrushLight );
        float tDdLum = dot( reflectedLight.directDiffuse, vec3( 0.299, 0.587, 0.114 ) );
        vec3 tVividDirect = max( vec3( 0.0 ), mix( vec3( tDdLum ), reflectedLight.directDiffuse, 1.26 ) );
        vec3 tCloudTint = mix( vec3( 1.0 ), mix( vec3( 0.72, 0.77, 0.96 ), vec3( 1.0 ), tCloudClear ), clamp( uCloudShadowStrength, 0.0, 1.0 ) );
        reflectedLight.directDiffuse = tVividDirect * tCloudTint * mix( 0.58, mix( 1.10, 1.24, tBandHi ), tBandMid );

        float tIdLum = dot( reflectedLight.indirectDiffuse, vec3( 0.299, 0.587, 0.114 ) );
        vec3 tVividIndirect = max( vec3( 0.0 ), mix( vec3( tIdLum ), reflectedLight.indirectDiffuse, 1.22 ) );
        vec3 tIndigoShadow = vec3( 0.20, 0.25, 0.52 ) * diffuseColor.rgb * 0.54;
        reflectedLight.indirectDiffuse = mix( max( tVividIndirect * vec3( 0.74, 0.78, 1.18 ), tIndigoShadow ), tVividIndirect * 1.12, tBandMid );`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `// Painterly world-space sumi-e ink wash inside cast shadows (zero screen-space halftone or line shimmer!)
        float tShadowFactor = 1.0 - clamp( tBrushLight / 0.58, 0.0, 1.0 );
        float tShadowBrush = smoothstep( 0.32, 0.78, tShadowFactor ) * ( 0.35 + 0.65 * ( 1.0 - brushBristle ) );
        outgoingLight = mix(
          outgoingLight,
          outgoingLight * vec3( 0.56, 0.58, 0.80 ) + vec3( 0.010, 0.012, 0.028 ),
          tShadowBrush * 0.44
        );
        // Crisp multi-scale diagonal comic ink hatching on steep slopes & shadowed cliff faces
        float tHatchFar = smoothstep( 38.0, 105.0, length( vViewPosition ) );
        float tHatchNear = terrainSumiStroke( vTerrainWorldPos.xz * 0.65 );
        float tHatchMacro = terrainSumiStroke( vTerrainWorldPos.xz * 0.28 );
        float tSumiHatch = mix( tHatchNear, tHatchMacro, tHatchFar );
        float tSlopeShade = max( smoothstep( 0.16, 0.36, tSlope ), smoothstep( 0.30, 0.78, tShadowFactor ) * 0.85 );
        float tHatchStrength = tSumiHatch * tSlopeShade * mix( 0.38, 0.22, tHatchFar );
        outgoingLight = mix(
          outgoingLight,
          outgoingLight * vec3( 0.46, 0.48, 0.64 ) + vec3( 0.008, 0.009, 0.020 ),
          tHatchStrength
        );
        #include <opaque_fragment>`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `// Silky, large-scale world-anchored washi paper warmth (zero screen-space 2px pixel grain!)
        float tPaperWarmth = ( brushSweep - 0.5 ) * 0.035;
        gl_FragColor.rgb *= ( 1.0 + tPaperWarmth );

        // Warm-Foreground -> Watercolor-Indigo Hiroshige Aerial Perspective (STRICTLY before Fog-of-War shroudScroll!)
        // 0..42m stays 100% punchy with ZERO fog wash; outer hills/skirts softly shift to luminous Prussian-indigo / warm horizon glow.
        float tAerialDist = length( vViewPosition );
        float tIndigoBand = smoothstep( 42.0, 155.0, tAerialDist );
        float tHorizonBand = smoothstep( 115.0, 245.0, tAerialDist );
        vec3 hiroshigeIndigo = vec3( 0.40, 0.54, 0.78 );
        vec3 hiroshigeHorizon = vec3( 0.90, 0.84, 0.72 );
        vec3 aerialTarget = mix( hiroshigeIndigo, hiroshigeHorizon, tHorizonBand );
        float aerialMix = clamp( tIndigoBand * 0.44 + tHorizonBand * 0.36, 0.0, 0.76 );
        gl_FragColor.rgb = mix( gl_FragColor.rgb, aerialTarget, aerialMix );

        float fogRaw = texture2D( uFogMap, tMapUv ).r * 255.0;
        float exploredT = smoothstep( 0.15, 0.85, fogRaw );
        float visibleT = smoothstep( 1.15, 1.85, fogRaw );

        float luma = dot( gl_FragColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
        // Explored (fog == 1): soft sepia-indigo watercolor memory wash
        vec3 memoryWash = mix( vec3( luma ) * vec3( 0.74, 0.70, 0.65 ), gl_FragColor.rgb * vec3( 0.64, 0.68, 0.80 ), 0.52 );

        // Unexplored (fog == 0): silky hand-brushed sumi-e ink-wash scroll with flowing cloud strokes (no halftone dots!)
        vec2 scrollCoord = vTerrainWorldPos.xz * 0.042;
        float warpN = terrainMacroNoise( scrollCoord + vec2( 3.1, 7.4 ) );
        float cloudN = terrainMacroNoise( scrollCoord * 1.7 + vec2( warpN * 1.9, -warpN * 1.5 ) );
        float cloudPattern = smoothstep( 0.32, 0.76, cloudN );
        float cloudInkEdgeA = smoothstep( 0.35, 0.42, cloudN ) * ( 1.0 - smoothstep( 0.43, 0.51, cloudN ) );
        float cloudInkEdgeB = smoothstep( 0.62, 0.68, cloudN ) * ( 1.0 - smoothstep( 0.69, 0.76, cloudN ) );
        float cloudInkLine = clamp( cloudInkEdgeA + cloudInkEdgeB * 0.65, 0.0, 1.0 );

        vec3 parchment = vec3( 0.865, 0.802, 0.675 ) * ( 1.0 + ( warpN - 0.5 ) * 0.08 );
        vec3 sumiCloud = vec3( 0.50, 0.43, 0.36 );
        vec3 shroudScroll = mix( parchment, sumiCloud, cloudPattern * 0.54 );
        shroudScroll = mix( shroudScroll, vec3( 0.16, 0.125, 0.110 ), cloudInkLine * 0.62 );

        vec3 litOrMemory = mix( memoryWash, gl_FragColor.rgb, visibleT );
        gl_FragColor.rgb = mix( shroudScroll, litOrMemory, exploredT );`,
      );
    };
    mat.customProgramCacheKey = () => 'okami-shinshu-terrain-comic-v8';
    return mat;
  }

  private createFoundationDecalTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const cx = size * 0.5;
    const cy = size * 0.5;

    // Soft radial compacted warm temple ochre earth base
    const grad = ctx.createRadialGradient(cx, cy, size * 0.12, cx, cy, size * 0.49);
    grad.addColorStop(0.0, 'rgba(156, 134, 98, 0.84)');
    grad.addColorStop(0.55, 'rgba(148, 126, 92, 0.62)');
    grad.addColorStop(0.82, 'rgba(138, 118, 86, 0.24)');
    grad.addColorStop(1.0, 'rgba(138, 118, 86, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Deterministic temple gravel & flagstone specks
    let seed = 1337;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 160; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * size * 0.42;
      const sx = cx + Math.cos(a) * r;
      const sy = cy + Math.sin(a) * r;
      const rad = 2 + rand() * 5.5;
      const falloff = Math.max(0, 1 - r / (size * 0.46));
      const isStone = rand() > 0.5;
      const alpha = (0.16 + rand() * 0.30) * falloff;
      ctx.fillStyle = isStone
        ? `rgba(116, 124, 142, ${alpha.toFixed(3)})`
        : `rgba(182, 160, 124, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rad, rad * (0.65 + rand() * 0.45), rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  public dispose(): void {
    this.clearDecals();
    this.decalTexture?.dispose();
    this.decalMaterial?.dispose();
    this.terrainMesh.geometry.dispose();
    this.terrainMat.dispose();
    this.fogCanopyMesh.geometry.dispose();
    (this.fogCanopyMesh.material as THREE.Material).dispose();
    this.biomeTexture.dispose();
    this.fogTexture.dispose();
    this.albedoArray.dispose();
    this.normalArray.dispose();
    this.roughArray.dispose();
  }
}
