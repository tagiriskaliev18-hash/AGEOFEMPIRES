import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CIVS, TEAM_COLORS } from '../data/civs.ts';
import type { TeamId } from '../data/types.ts';
import { UNITS } from '../data/units.ts';

export interface LoadedModelAsset {
  path: string;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  isFallback: boolean;
}

export interface ClonedModelInstance {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

export interface StaticSubmesh {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
  castShadow: boolean;
  receiveShadow: boolean;
  isCanopy: boolean;
}

export interface OkamiMaterialOptions {
  playerColor?: THREE.Color;
  isCanopy?: boolean;
  isBuilding?: boolean;
  swayWind?: boolean;
  isGoldMine?: boolean;
  isLantern?: boolean;
  canopyGlowColor?: THREE.Color;
  canopyGlowStrength?: number;
  sunRimStrength?: number;
  inkStrength?: number;
}

export type LoadProgressCallback = (pct: number, label: string) => void;

export type OutlineHighlightMode =
  | 'selected_ally'
  | 'selected_enemy'
  | 'hover_ally'
  | 'hover_enemy'
  | 'hover_resource';

interface HighlightOutlineSpec {
  color: number;
  pulseColor: number;
  scale: number;
  pulseAmount: number;
  breathAmp: number;
  glowBoost: number;
}

const HIGHLIGHT_OUTLINE_SPECS: Record<OutlineHighlightMode, HighlightOutlineSpec> = {
  selected_ally: {
    color: 0xffd84d,
    pulseColor: 0xfff6c2,
    scale: 1.65,
    pulseAmount: 0.65,
    breathAmp: 0.055,
    glowBoost: 1.22,
  },
  selected_enemy: {
    color: 0xff3828,
    pulseColor: 0xff8a75,
    scale: 1.65,
    pulseAmount: 0.45,
    breathAmp: 0.05,
    glowBoost: 1.2,
  },
  hover_ally: {
    color: 0xfff0b0,
    pulseColor: 0xffffff,
    scale: 1.38,
    pulseAmount: 0.25,
    breathAmp: 0.025,
    glowBoost: 1.1,
  },
  hover_enemy: {
    color: 0xff6b52,
    pulseColor: 0xffb09e,
    scale: 1.45,
    pulseAmount: 0.3,
    breathAmp: 0.03,
    glowBoost: 1.12,
  },
  hover_resource: {
    color: 0x7ef2a6,
    pulseColor: 0xd4ffe4,
    scale: 1.35,
    pulseAmount: 0.25,
    breathAmp: 0.025,
    glowBoost: 1.08,
  },
};

const FOLIAGE_PATHS = new Set<string>([
  'models/tree_sakura.glb',
  'models/tree_bamboo.glb',
  'models/tree_maple.glb',
  'models/tree_pine.glb',
  'models/res_berry_bush.glb',
]);

const NOOP_RAYCAST = (): void => {};

export const NATURE_WILDLIFE_PATHS: readonly string[] = [
  'models/tree_sakura.glb',
  'models/tree_bamboo.glb',
  'models/tree_maple.glb',
  'models/tree_pine.glb',
  'models/res_gold_mine.glb',
  'models/res_stone_mine.glb',
  'models/res_berry_bush.glb',
  'models/animal_deer.glb',
  'models/animal_fox.glb',
  'models/animal_amaterasu_wolf.glb',
  'models/yokai_oni.glb',
  'models/yokai_tengu.glb',
  'models/yokai_kitsune.glb',
  'models/yokai_kappa.glb',
];

export const LANDMARK_PROP_PATHS: readonly string[] = [
  'models/prop_drum_bridge.glb',
  'models/prop_torii_gate.glb',
  'models/prop_stone_lantern.glb',
  'models/prop_jizo_shrine.glb',
  'models/prop_chochin_stand.glb',
  'models/era3_pagoda_tier.glb',
  'models/era4_tenshu_crown.glb',
  'models/era_forge_tatara.glb',
];

export const SCAFFOLDING_MODEL_PATH = 'models/bldg_scaffolding.glb';

function isCanopyMeshName(name: string): boolean {
  return /leaf|leaves|foliage|canopy|frond|bush|blossom|petal|crown|needle|bamboo_leaf/i.test(name);
}

function getFoliageGlowSpec(path: string): { color: THREE.Color; strength: number; boostHex: number } | null {
  if (path.includes('tree_sakura')) {
    return { color: new THREE.Color(0xffbdd2), strength: 0.28, boostHex: 0xffd1e0 };
  }
  if (path.includes('tree_maple')) {
    return { color: new THREE.Color(0xff7236), strength: 0.20, boostHex: 0xff8c4a };
  }
  if (path.includes('tree_bamboo')) {
    return { color: new THREE.Color(0x4be08a), strength: 0.18, boostHex: 0x6ce89c };
  }
  if (path.includes('tree_pine')) {
    return { color: new THREE.Color(0x3ba86b), strength: 0.10, boostHex: 0x57b87d };
  }
  if (path.includes('res_berry_bush')) {
    return { color: new THREE.Color(0x6bd466), strength: 0.12, boostHex: 0x7cde76 };
  }
  return null;
}

export class AssetManager {
  private readonly loader = new GLTFLoader();
  private readonly assets = new Map<string, LoadedModelAsset>();
  private readonly teamMaterialCache = new Map<string, THREE.Material>();
  private readonly hitFlashMaterialCache = new Map<string, THREE.Material>();
  private readonly outlineMaterialCache = new Map<string, THREE.MeshBasicMaterial>();
  private readonly nightGlowMaterials: Array<{ mat: THREE.MeshStandardMaterial; baseIntensity: number }> = [];
  public readonly sharedTime = { value: 0 };
  public readonly sharedSunDir = { value: new THREE.Vector3(0.52, 0.82, 0.40).normalize() };
  public readonly sharedCloudShadowStrength = { value: 0.45 };
  private maxAnisotropy = 8;
  private lastNightGlow = -1;
  private loaded = false;

  public setMaxAnisotropy(maxAniso: number): void {
    this.maxAnisotropy = Math.max(1, Math.min(16, Math.floor(maxAniso)));
  }

  public setNightGlow(nightFactor: number): void {
    const clamped = Math.max(0, Math.min(1, nightFactor));
    if (this.lastNightGlow >= 0 && Math.abs(clamped - this.lastNightGlow) <= 0.015) {
      return;
    }
    this.lastNightGlow = clamped;
    const boost = 1.0 + clamped * 2.1;
    for (let i = 0; i < this.nightGlowMaterials.length; i++) {
      const entry = this.nightGlowMaterials[i]!;
      entry.mat.emissiveIntensity = entry.baseIntensity * boost;
    }
  }

  public isLoaded(): boolean {
    return this.loaded;
  }

  public isAssetFallback(path: string): boolean {
    return this.assets.get(path)?.isFallback ?? true;
  }

  public update(elapsedSeconds: number): void {
    this.sharedTime.value = elapsedSeconds;
  }

  private resolveUrl(path: string): string {
    let url: string;
    if (
      path.startsWith('http') ||
      path.startsWith('/') ||
      path.startsWith('./assets/') ||
      path.startsWith('assets/')
    ) {
      url = path.startsWith('assets/') ? `./${path}` : path;
    } else {
      url = `./assets/${path}`;
    }
    if (url.toLowerCase().endsWith('.glb') && !url.includes('?')) {
      return `${url}?v=okami9`;
    }
    return url;
  }

  public getLoadSummary(): { loadedReal: number; fallbacks: number; failedPaths: string[] } {
    let loadedReal = 0;
    let fallbacks = 0;
    const failedPaths: string[] = [];
    for (const asset of this.assets.values()) {
      if (asset.isFallback) {
        fallbacks++;
        failedPaths.push(asset.path);
      } else {
        loadedReal++;
      }
    }
    return { loadedReal, fallbacks, failedPaths };
  }

  public getAllAssetPaths(): string[] {
    const unique = new Set<string>();
    for (const civ of Object.values(CIVS)) {
      for (const bldgPath of Object.values(civ.buildingModels)) {
        unique.add(bldgPath);
      }
    }
    for (const unit of Object.values(UNITS)) {
      unique.add(unit.modelPath);
    }
    unique.add(SCAFFOLDING_MODEL_PATH);
    for (const p of NATURE_WILDLIFE_PATHS) {
      unique.add(p);
    }
    for (const p of LANDMARK_PROP_PATHS) {
      unique.add(p);
    }
    return Array.from(unique);
  }

  public async loadAll(onProgress?: LoadProgressCallback): Promise<void> {
    const paths = this.getAllAssetPaths();
    const total = paths.length;
    let completed = 0;

    onProgress?.(0, 'Загрузка мира Суми-э и моделей...');

    const concurrency = 6;
    let cursor = 0;

    const worker = async (): Promise<void> => {
      while (cursor < paths.length) {
        const idx = cursor++;
        const path = paths[idx]!;
        await this.loadSingleAsset(path);
        completed++;
        const pct = Math.round((completed / Math.max(1, total)) * 100);
        onProgress?.(pct, this.formatProgressLabel(path));
      }
    };

    const workers: Promise<void>[] = [];
    for (let i = 0; i < Math.min(concurrency, paths.length); i++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    this.loaded = true;
    onProgress?.(100, 'Кисть Суми-э и модели готовы');
  }

  private async loadSingleAsset(path: string): Promise<void> {
    if (this.assets.has(path)) return;

    try {
      const gltf: GLTF = await this.loader.loadAsync(this.resolveUrl(path));
      const root = gltf.scene;
      this.prepareLoadedScene(path, root);
      this.assets.set(path, {
        path,
        scene: root,
        animations: gltf.animations ?? [],
        isFallback: false,
      });
    } catch (err) {
      console.warn(`[AssetManager] Failed to load "${path}", using Okami fallback placeholder.`, err);
      const fallback = this.createFallbackScene(path);
      this.prepareLoadedScene(path, fallback);
      this.assets.set(path, {
        path,
        scene: fallback,
        animations: [],
        isFallback: true,
      });
    }
  }

  /**
   * Creates a shared BackSide inverted-hull sumi-e calligraphy ink outline material.
   * Supports static meshes, animated SkinnedMeshes (USE_SKINNING), and InstancedMeshes (USE_INSTANCING).
   */
  public createMangaOutlineMaterial(
    thickness = 1.0,
    isFoliage = false,
    map: THREE.Texture | null = null,
    swayWind = false,
  ): THREE.MeshBasicMaterial {
    const mapKey = isFoliage && map ? map.uuid : 'nomap';
    const cacheKey = `${thickness.toFixed(2)}_${isFoliage ? 1 : 0}_${mapKey}_${swayWind ? 1 : 0}`;
    return this.buildOutlineMaterial(cacheKey, {
      color: 0x0d0814,
      thickness,
      isFoliage,
      map,
      swayWind,
      pulseSpec: null,
    });
  }

  /**
   * Returns a cached glowing 3D BackSide silhouette highlight outline material
   * for selected or hovered allies, enemies, and resources.
   */
  public getHighlightOutlineMaterial(
    mode: OutlineHighlightMode,
    isFoliage = false,
    map: THREE.Texture | null = null,
    swayWind = false,
  ): THREE.MeshBasicMaterial {
    const spec = HIGHLIGHT_OUTLINE_SPECS[mode];
    const thickness = isFoliage ? spec.scale * 0.78 : spec.scale;
    const mapKey = isFoliage && map ? map.uuid : 'nomap';
    const cacheKey = `hl_${mode}_${thickness.toFixed(2)}_${isFoliage ? 1 : 0}_${mapKey}_${swayWind ? 1 : 0}`;
    return this.buildOutlineMaterial(cacheKey, {
      color: spec.color,
      thickness,
      isFoliage,
      map,
      swayWind,
      pulseSpec: spec,
    });
  }

  private buildWindSwayGlsl(): string {
    return `#include <begin_vertex>
          float windHeight = max( 0.0, transformed.y - 0.35 );
          #ifdef USE_INSTANCING
            vec4 windWorldPos = modelMatrix * instanceMatrix * vec4( transformed, 1.0 );
          #else
            vec4 windWorldPos = modelMatrix * vec4( transformed, 1.0 );
          #endif
          vec2 windDir = normalize( vec2( 0.82, 0.57 ) );
          float windAlong = dot( windWorldPos.xz, windDir );
          float gustBase = sin( uTime * 0.85 - windAlong * 0.14 + sin( windWorldPos.x * 0.06 + windWorldPos.z * 0.05 ) * 1.2 );
          float gustMacro = gustBase * gustBase;
          float swayPhase = windAlong * 0.48 + windWorldPos.z * 0.22;
          float flutter = sin( uTime * 2.15 + swayPhase ) * 0.036 + cos( uTime * 3.4 + swayPhase * 1.65 ) * 0.012;
          float swayMag = ( 0.35 + 0.95 * gustMacro ) * flutter + gustMacro * 0.028;
          transformed.x += windDir.x * swayMag * windHeight;
          transformed.z += windDir.y * swayMag * windHeight;`;
  }

  private buildOutlineMaterial(
    cacheKey: string,
    opts: {
      color: number;
      thickness: number;
      isFoliage: boolean;
      map: THREE.Texture | null;
      swayWind: boolean;
      pulseSpec: HighlightOutlineSpec | null;
    },
  ): THREE.MeshBasicMaterial {
    const cached = this.outlineMaterialCache.get(cacheKey);
    if (cached) return cached;

    const { color, thickness, isFoliage, map, swayWind, pulseSpec } = opts;
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.BackSide,
      depthWrite: true,
    });

    if (isFoliage && map) {
      mat.map = map;
    }

    mat.onBeforeCompile = (shader) => {
      const needsTime = swayWind || pulseSpec !== null;
      shader.uniforms.uOutlineScale = { value: thickness };
      let vertHeader = 'uniform float uOutlineScale;\n';
      if (needsTime) {
        shader.uniforms.uTime = this.sharedTime;
        vertHeader += 'uniform float uTime;\n';
      }
      if (pulseSpec) {
        shader.uniforms.uBreathAmp = { value: pulseSpec.breathAmp };
        shader.uniforms.uPulseColor = { value: new THREE.Color(pulseSpec.pulseColor) };
        shader.uniforms.uPulseAmount = { value: pulseSpec.pulseAmount };
        shader.uniforms.uGlowBoost = { value: pulseSpec.glowBoost };
        vertHeader += 'uniform float uBreathAmp;\n';
      }
      shader.vertexShader = vertHeader + shader.vertexShader;

      if (swayWind) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          this.buildWindSwayGlsl(),
        );
      }

      const breathExpr = pulseSpec ? ' * ( 1.0 + uBreathAmp * sin( uTime * 4.2 ) )' : '';
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `#if defined( USE_ENVMAP ) || defined( USE_SKINNING )
          vec3 oNorm = normalize( objectNormal );
        #else
          vec3 oNorm = normalize( normal );
        #endif

        vec4 baseWorldPos = vec4( transformed, 1.0 );
        vec3 viewNorm = oNorm;
        #ifdef USE_BATCHING
          baseWorldPos = batchingMatrix * baseWorldPos;
          viewNorm = mat3( batchingMatrix ) * viewNorm;
        #endif
        #ifdef USE_INSTANCING
          baseWorldPos = instanceMatrix * baseWorldPos;
          viewNorm = mat3( instanceMatrix ) * viewNorm;
        #endif
        vec4 mvPosition = modelViewMatrix * baseWorldPos;
        vec3 wp = ( modelMatrix * baseWorldPos ).xyz;
        viewNorm = normalize( normalMatrix * viewNorm );

        float camDist = max( 8.0, -mvPosition.z );
        float distThickness = camDist <= 55.0
          ? camDist * 0.00142
          : 55.0 * 0.00142 + ( camDist - 55.0 ) * 0.00102;
        float pxScale = clamp( distThickness, 0.015, 0.145 ) * uOutlineScale${breathExpr};
        // Smooth, expressive calligraphic fude brush-pressure taper (low-frequency = zero jagged shimmer!)
        float brushPressure = clamp(
          0.74 + 0.34 * sin( wp.x * 0.95 + wp.y * 1.45 + wp.z * 0.85 ) * cos( wp.y * 1.10 - wp.x * 0.72 ),
          0.38,
          1.18
        );
        mvPosition.xyz += viewNorm * ( pxScale * brushPressure );
        gl_Position = projectionMatrix * mvPosition;`,
      );

      if (isFoliage) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec4 outlineTex = texture2D( map, vMapUv );
            if ( outlineTex.a < 0.38 ) discard;
          #endif`,
        );
      }

      if (pulseSpec) {
        shader.fragmentShader =
          'uniform float uTime;\nuniform vec3 uPulseColor;\nuniform float uPulseAmount;\nuniform float uGlowBoost;\n' +
          shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float okamiPulse = 0.5 + 0.5 * sin( uTime * 4.2 );
          diffuseColor.rgb = mix( diffuseColor.rgb, uPulseColor, okamiPulse * uPulseAmount ) * uGlowBoost;`,
        );
      }
    };

    mat.customProgramCacheKey = () => `manga-outline-v6-${cacheKey}`;
    this.outlineMaterialCache.set(cacheKey, mat);
    return mat;
  }

  /**
   * Attaches BackSide manga ink silhouette meshes to every mesh in a hierarchy.
   * Safe for static meshes and animated SkinnedMeshes (sharing source skeleton).
   */
  public attachMangaOutlines(root: THREE.Object3D, thickness = 1.08, isFoliageModel = false): void {
    const meshes: THREE.Mesh[] = [];
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || m.userData?.isMangaOutline) return;
      meshes.push(m);
    });

    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i]!;
      const geo = mesh.geometry;
      if (!geo || !geo.attributes?.position) continue;
      const triCount = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
      const minTris = isFoliageModel ? 80 : 28;
      if (triCount < minTris || triCount > 45000) continue;

      const firstMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const stdMat = firstMat instanceof THREE.MeshStandardMaterial ? firstMat : null;
      if (firstMat) {
        const isFoliageAlpha =
          isFoliageModel && (firstMat.alphaTest > 0 || firstMat.transparent);
        const isTranslucentFx =
          firstMat.transparent &&
          (firstMat.opacity < 0.85 || firstMat.blending === THREE.AdditiveBlending);
        const isAlphaCutoutCard =
          firstMat.alphaTest > 0 &&
          (isFoliageModel ||
            /shide|petal|leaf|flame|glow|aura|portal|beam/i.test(`${mesh.name} ${firstMat.name}`));
        if (isFoliageAlpha || isTranslucentFx || isAlphaCutoutCard) {
          continue;
        }
      }
      const isFoliage =
        isFoliageModel &&
        Boolean(
          (stdMat && (stdMat.alphaTest > 0 || stdMat.transparent)) ||
            isCanopyMeshName(mesh.name) ||
            (firstMat && isCanopyMeshName(firstMat.name)),
        );
      const swayWind = Boolean(firstMat?.userData?.okamiOptions?.swayWind);
      const foliageMap = isFoliage && stdMat ? stdMat.map : null;
      const outlineThickness = isFoliage ? thickness * 0.72 : thickness;
      const outlineMat = this.createMangaOutlineMaterial(
        outlineThickness,
        isFoliage,
        foliageMap,
        swayWind,
      );

      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        const srcSkinned = mesh as THREE.SkinnedMesh;
        const outline = new THREE.SkinnedMesh(srcSkinned.geometry, outlineMat);
        outline.name = '__manga_outline';
        outline.userData.isMangaOutline = true;
        outline.userData.baseOutlineMat = outlineMat;
        outline.userData.isFoliage = isFoliage;
        outline.userData.foliageMap = foliageMap;
        outline.userData.swayWind = swayWind;
        outline.userData.ownerMesh = srcSkinned;
        outline.frustumCulled = false;
        outline.castShadow = false;
        outline.receiveShadow = false;
        outline.raycast = NOOP_RAYCAST;
        outline.bind(srcSkinned.skeleton, srcSkinned.bindMatrix);
        outline.matrixAutoUpdate = srcSkinned.matrixAutoUpdate;
        outline.position.copy(srcSkinned.position);
        outline.quaternion.copy(srcSkinned.quaternion);
        outline.scale.copy(srcSkinned.scale);
        outline.visible = srcSkinned.visible;
        srcSkinned.parent?.add(outline);
        srcSkinned.userData.mangaOutline = outline;
      } else {
        const outline = new THREE.Mesh(mesh.geometry, outlineMat);
        outline.name = '__manga_outline';
        outline.userData.isMangaOutline = true;
        outline.userData.baseOutlineMat = outlineMat;
        outline.userData.isFoliage = isFoliage;
        outline.userData.foliageMap = foliageMap;
        outline.userData.swayWind = swayWind;
        outline.userData.ownerMesh = mesh;
        outline.castShadow = false;
        outline.receiveShadow = false;
        outline.raycast = NOOP_RAYCAST;
        mesh.add(outline);
        mesh.userData.mangaOutline = outline;
      }
    }
  }

  /**
   * Applies the signature Ōkami Sumi-e + Ukiyo-e Watercolor + Manga Ink shader via onBeforeCompile:
   * - Optional 0 A.D. player-color alpha mask (`mix(uPlayerColor, vec3(1.0), pcSample.a)`)
   * - 3-band graphic manga cel ramp with dry-brush terminator wobble & 1.26x ukiyo-e pigment boost
   * - G-Pen interior crease inking (`fwidth(normal)` + `fwidth(luma)`)
   * - Directional sumi-e crosshatching (`38 deg` + `-52 deg`) & 45-deg manga screentone dots (`網点`)
   * - Screen-space washi rice-paper fiber weave & leaf-edge manga ink contours
   * - Tapered sumi-e black calligraphy ink contours + crisp sunlit comic rim highlight
   */
  public applyOkamiMaterial(mat: THREE.Material, opts: OkamiMaterialOptions = {}): void {
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;

    const isCanopy = opts.isCanopy ?? false;
    const isBuilding = opts.isBuilding ?? false;
    const swayWind = opts.swayWind ?? false;
    const isGoldMine = opts.isGoldMine ?? false;
    const isLantern = opts.isLantern ?? false;
    const usePlayerColor = Boolean(opts.playerColor && !mat.transparent && mat.alphaTest === 0 && mat.map);
    const playerColor = opts.playerColor ?? new THREE.Color(0xffffff);
    const canopyGlowColor = opts.canopyGlowColor ?? null;
    const canopyGlowStrength = opts.canopyGlowStrength ?? 0.0;
    const sunRimStrength = opts.sunRimStrength ?? (isCanopy ? 0.30 : 0.48);
    const inkStrength = opts.inkStrength ?? (isCanopy ? 0.32 : 0.94);

    // Keep userData metadata so getTeamMaterial can preserve canopy/building/options safely
    mat.userData.okamiOptions = {
      isCanopy,
      isBuilding,
      swayWind,
      isGoldMine,
      isLantern,
      canopyGlowColor,
      canopyGlowStrength,
      sunRimStrength,
      inkStrength,
    };

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.sharedTime;
      shader.uniforms.uSunDir = this.sharedSunDir;
      shader.uniforms.uCloudShadowStrength = this.sharedCloudShadowStrength;

      let vertHeader = 'varying vec3 vOkamiWorldPos;\nvarying vec3 vOkamiWorldNormal;\n';
      if (swayWind) {
        vertHeader += 'uniform float uTime;\n';
      }
      shader.vertexShader = vertHeader + shader.vertexShader;

      if (swayWind) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          this.buildWindSwayGlsl(),
        );
      }

      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 oWp = vec4( transformed, 1.0 );
          vec3 oWn = objectNormal;
          #ifdef USE_BATCHING
            oWp = batchingMatrix * oWp;
            oWn = mat3( batchingMatrix ) * oWn;
          #endif
          #ifdef USE_INSTANCING
            oWp = instanceMatrix * oWp;
            oWn = mat3( instanceMatrix ) * oWn;
          #endif
          vOkamiWorldPos = ( modelMatrix * oWp ).xyz;
          vOkamiWorldNormal = normalize( mat3( modelMatrix ) * oWn );
        }`,
      );

      let fragHeader = `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uCloudShadowStrength;
      varying vec3 vOkamiWorldPos;
      varying vec3 vOkamiWorldNormal;
      float okamiHash21( vec2 p ) {
        p = fract( p * vec2( 127.1, 311.7 ) );
        p += dot( p, p + 34.23 );
        return fract( p.x * p.y );
      }
      float okamiValueNoise( vec2 p ) {
        vec2 i = floor( p );
        vec2 f = fract( p );
        vec2 u = f * f * ( 3.0 - 2.0 * f );
        return mix(
          mix( okamiHash21( i ), okamiHash21( i + vec2( 1.0, 0.0 ) ), u.x ),
          mix( okamiHash21( i + vec2( 0.0, 1.0 ) ), okamiHash21( i + vec2( 1.0, 1.0 ) ), u.x ),
          u.y
        );
      }
      // Smooth world-space anisotropic fude brush-stroke field (zero screen-space moire or shimmer!)
      float okamiBrushField( vec3 wp ) {
        vec2 bUv = vec2( wp.x * 0.78 + wp.z * 0.62, wp.y * 1.15 - wp.x * 0.28 + wp.z * 0.24 );
        float broad = okamiValueNoise( vec2( bUv.x * 0.85, bUv.y * 2.1 ) );
        float bristle = okamiValueNoise( vec2( bUv.x * 1.45 + broad * 0.65, bUv.y * 4.4 ) );
        return broad * 0.62 + bristle * 0.38;
      }
      float okamiBuildingWallBrush( vec2 p ) {
        vec2 dUv = vec2( p.x * 0.78 + p.y * 0.62, -p.x * 0.62 + p.y * 0.78 );
        float press = okamiValueNoise( vec2( dUv.x * 0.90, dUv.y * 2.25 ) );
        float phase = dUv.y * 2.35 + ( okamiValueNoise( vec2( dUv.x * 1.25, dUv.y * 1.05 ) ) - 0.5 ) * 0.52;
        float ribbon = abs( fract( phase ) - 0.5 ) * 2.0;
        float bristle = okamiValueNoise( vec2( dUv.x * 1.75, dUv.y * 7.40 ) );
        float width = mix( 0.14, 0.40, smoothstep( 0.24, 0.82, press ) );
        float diagStroke = ( 1.0 - smoothstep( width * 0.38, width + 0.16, ribbon ) ) * smoothstep( 0.24, 0.74, bristle + press * 0.34 );
        float timberPhase = abs( fract( p.y * 1.65 + ( okamiValueNoise( p * 0.85 ) - 0.5 ) * 0.34 ) - 0.5 ) * 2.0;
        float timberGrain = ( 1.0 - smoothstep( 0.16, 0.44, timberPhase ) ) * 0.42;
        return clamp( max( diagStroke, timberGrain ), 0.0, 1.0 );
      }
      float okamiBuildingRoofBrush( vec2 p, vec2 slopeXZ ) {
        vec2 dir = length( slopeXZ ) > 0.04 ? normalize( slopeXZ ) : vec2( 0.7071, 0.7071 );
        vec2 perp = vec2( -dir.y, dir.x );
        float along = dot( p, dir );
        float across = dot( p, perp );
        float press = okamiValueNoise( vec2( across * 1.15, along * 1.85 ) );
        float tileRib = abs( fract( across * 2.15 + ( press - 0.5 ) * 0.26 ) - 0.5 ) * 2.0;
        float shingleTier = abs( fract( along * 1.55 + ( okamiValueNoise( p * 0.95 ) - 0.5 ) * 0.22 ) - 0.5 ) * 2.0;
        float ribInk = ( 1.0 - smoothstep( 0.10, 0.30, tileRib ) ) * smoothstep( 0.22, 0.72, press + 0.28 );
        float tierInk = ( 1.0 - smoothstep( 0.08, 0.26, shingleTier ) ) * 0.70;
        return clamp( max( ribInk, tierInk ), 0.0, 1.0 );
      }
      float okamiSolidHatch( vec3 wp, vec3 wn, float farBlend ) {
        vec3 an = abs( wn );
        vec3 triW = pow( max( an, vec3( 0.001 ) ), vec3( 4.0 ) );
        triW /= max( 0.0001, triW.x + triW.y + triW.z );
        vec2 pN = wp.zy * triW.x + wp.xz * triW.y + wp.xy * triW.z;
        vec2 pF = pN * 0.44;
        vec2 dN = vec2( pN.x * 0.78 + pN.y * 0.62, -pN.x * 0.62 + pN.y * 0.78 );
        vec2 dF = vec2( pF.x * 0.78 + pF.y * 0.62, -pF.x * 0.62 + pF.y * 0.78 );
        float nNear = okamiValueNoise( vec2( dN.x * 1.25, dN.y * 1.05 ) );
        float nFar  = okamiValueNoise( vec2( dF.x * 1.25, dF.y * 1.05 ) );
        float rNear = abs( fract( dN.y * 2.30 + ( nNear - 0.5 ) * 0.45 ) - 0.5 ) * 2.0;
        float rFar  = abs( fract( dF.y * 2.30 + ( nFar  - 0.5 ) * 0.45 ) - 0.5 ) * 2.0;
        float hNear = ( 1.0 - smoothstep( 0.14, 0.44, rNear ) ) * smoothstep( 0.26, 0.76, okamiValueNoise( vec2( dN.x * 1.50, dN.y * 6.40 ) ) + 0.25 );
        float hFar  = ( 1.0 - smoothstep( 0.14, 0.44, rFar  ) ) * smoothstep( 0.26, 0.76, okamiValueNoise( vec2( dF.x * 1.50, dF.y * 6.40 ) ) + 0.25 );
        return mix( hNear, hFar, farBlend );
      }
      // Anti-aliased world-space 45-deg comic Ben-Day halftone dots (fades cleanly before Nyquist aliasing)
      float okamiBenDayDots( vec3 wp, vec3 wn, float farBlend ) {
        if ( farBlend > 0.98 ) return 0.0;
        vec3 an = abs( wn );
        vec3 triW = pow( max( an, vec3( 0.001 ) ), vec3( 4.0 ) );
        triW /= max( 0.0001, triW.x + triW.y + triW.z );
        vec2 p = wp.zy * triW.x + wp.xz * triW.y + wp.xy * triW.z;
        vec2 rotP = vec2( p.x * 0.7071 + p.y * 0.7071, -p.x * 0.7071 + p.y * 0.7071 ) * 3.8;
        vec2 cell = fract( rotP ) - 0.5;
        float d = length( cell );
        float fw = max( 0.04, length( fwidth( rotP ) ) );
        float aaFade = 1.0 - smoothstep( 0.25, 0.55, fw );
        float dotMask = 1.0 - smoothstep( 0.22 - fw * 0.6, 0.22 + fw * 0.6, d );
        return dotMask * aaFade * ( 1.0 - farBlend );
      }\n`;
      if (usePlayerColor) {
        shader.uniforms.uPlayerColor = { value: playerColor };
        fragHeader += 'uniform vec3 uPlayerColor;\n';
      }
      if (canopyGlowColor && canopyGlowStrength > 0.001) {
        shader.uniforms.uOkamiCanopyGlow = { value: canopyGlowColor };
        fragHeader += 'uniform vec3 uOkamiCanopyGlow;\n';
      }
      shader.fragmentShader = fragHeader + shader.fragmentShader;

      if (usePlayerColor) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          #ifdef USE_MAP
            vec4 pcSample = texture2D( map, vMapUv );
            diffuseColor.rgb *= mix( uPlayerColor, vec3( 1.0 ), pcSample.a );
            diffuseColor.a = 1.0;
          #endif`,
        );
      }

      const canopyBounceCode =
        canopyGlowColor && canopyGlowStrength > 0.001
          ? `totalEmissiveRadiance += mix( diffuseColor.rgb, uOkamiCanopyGlow, 0.55 ) * ${canopyGlowStrength.toFixed(3)};`
          : '';

      const lanternFlickerCode = isLantern
        ? `float lanternFlicker = 0.90 + 0.10 * sin( uTime * 6.5 + vOkamiWorldPos.x * 3.1 );
        totalEmissiveRadiance *= lanternFlicker;`
        : '';

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float okamiAlbedoLum = max( 0.045, dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) ) );
        float okamiDirectLum = dot( reflectedLight.directDiffuse, vec3( 0.299, 0.587, 0.114 ) );
        float okamiLightLvl = clamp( okamiDirectLum / okamiAlbedoLum, 0.0, 1.8 );

        // Drifting World-Space Cloud Shadows BEFORE cel-ramp quantization (fwidth soft comic edge)
        vec2 cloudProjXZ = vOkamiWorldPos.xz - ( uSunDir.xz / max( 0.25, uSunDir.y ) ) * vOkamiWorldPos.y;
        vec2 cloudUv = cloudProjXZ * 0.015 + vec2( uTime * 0.022, uTime * 0.013 );
        float cloudField = okamiValueNoise( cloudUv ) * 0.64 + okamiValueNoise( cloudUv * 2.15 + vec2( 7.3, -4.1 ) ) * 0.36;
        float cloudFw = max( 0.025, fwidth( cloudField ) * 1.4 );
        float cloudClear = smoothstep( 0.44 - cloudFw, 0.56 + cloudFw, cloudField );
        float cloudMask = mix( 1.0, mix( 0.56, 1.0, cloudClear ), clamp( uCloudShadowStrength, 0.0, 1.0 ) );

        // World-space dry-brush fude terminator — anchored cleanly on the 3D surface (zero screen-space shimmer!)
        float okamiBrushStroke = okamiBrushField( vOkamiWorldPos );
        float brushNoise = okamiBrushStroke - 0.5;
        float okamiWobbledLvl = okamiLightLvl * cloudMask + brushNoise * 0.14;

        // 3 crisp graphic-novel comic cel bands with dry-brush terminator wobble
        float okamiBandMid = smoothstep( 0.16, 0.24, okamiWobbledLvl );
        float okamiBandHigh = smoothstep( 0.56, 0.65, okamiWobbledLvl );
        float okamiCelWeight = mix( 0.34, mix( 1.02, 1.30, okamiBandHigh ), okamiBandMid );
        float okamiDirectScale = okamiCelWeight / max( 0.16, okamiLightLvl );

        // Juicy comic saturation & vibrance boost + warm golden-ivory sunlit highlight shift
        float okamiDdLum = dot( reflectedLight.directDiffuse, vec3( 0.299, 0.587, 0.114 ) );
        vec3 okamiVividDirect = max( vec3( 0.0 ), mix( vec3( okamiDdLum ), reflectedLight.directDiffuse, ${isCanopy ? '1.22' : '1.38'} ) );

        // Watercolor pigment pooling along the shadow-to-light brush terminator
        float pigmentEdge = okamiBandMid * ( 1.0 - smoothstep( 0.24, 0.48, okamiWobbledLvl ) );
        vec3 okamiMidBoost = mix( vec3( 1.18 ), vec3( 1.10, 1.02, 1.14 ), pigmentEdge * 0.42 );
        vec3 okamiWarmHi = vec3( 1.12, 1.05, 0.88 );
        vec3 okamiBandTint = mix( okamiMidBoost, okamiWarmHi, okamiBandHigh );
        vec3 cloudDirectTint = mix( vec3( 1.0 ), mix( vec3( 0.74, 0.78, 0.96 ), vec3( 1.0 ), cloudClear ), clamp( uCloudShadowStrength, 0.0, 1.0 ) );
        reflectedLight.directDiffuse = mix(
          vec3( 0.0 ),
          okamiVividDirect * okamiBandTint * cloudDirectTint * okamiDirectScale,
          okamiBandMid
        );

        // Toksvig / fwidth-stabilized crisp comic cel specular (zero sub-pixel sparkle on distant roofs/spears!)
        vec3 okamiSpecN = normalize( vOkamiWorldNormal );
        vec3 okamiSpecV = normalize( cameraPosition - vOkamiWorldPos );
        vec3 okamiSpecL = normalize( uSunDir );
        vec3 okamiSpecH = normalize( okamiSpecL + okamiSpecV );
        float okamiNdotH = max( dot( okamiSpecN, okamiSpecH ), 0.0 );
        float nCurvature = length( fwidth( vOkamiWorldNormal ) );
        float toksvigRough = clamp( max( material.roughness, 0.18 ) + nCurvature * 0.65, 0.18, 0.96 );
        float specThresh = mix( 0.92, 0.72, toksvigRough );
        float specFw = clamp( fwidth( okamiNdotH ) * 1.35 + nCurvature * 0.28, 0.015, 0.24 );
        float specBand = smoothstep( specThresh - specFw, specThresh + specFw, okamiNdotH );
        float specCurvFade = 1.0 - smoothstep( 0.45, 1.35, nCurvature );
        float specGlossWeight = ( 1.0 - smoothstep( 0.40, 0.88, toksvigRough ) ) * mix( 0.45, 1.0, metalnessFactor );
        vec3 comicSpecTint = mix( vec3( 1.0, 0.96, 0.82 ), diffuseColor.rgb * 1.15 + vec3( 0.35, 0.30, 0.18 ), metalnessFactor * 0.55 );
        reflectedLight.directSpecular = comicSpecTint * specBand * specCurvFade * specGlossWeight * okamiBandMid * cloudMask * ${isCanopy ? '0.0' : '0.68'};
        reflectedLight.indirectSpecular *= mix( 0.32, 0.65, specCurvFade ) * ( 1.0 - smoothstep( 0.55, 0.92, toksvigRough ) );

        // Luminous royal-indigo / amethyst shadow wash (never muddy grey!)
        float okamiIdLum = dot( reflectedLight.indirectDiffuse, vec3( 0.299, 0.587, 0.114 ) );
        vec3 okamiVividIndirect = max( vec3( 0.0 ), mix( vec3( okamiIdLum ), reflectedLight.indirectDiffuse, ${isCanopy ? '1.14' : '1.24'} ) );
        vec3 okamiIndigoTint = vec3( 0.22, 0.24, 0.52 ) * diffuseColor.rgb * ( 0.52 + okamiBrushStroke * 0.18 );
        vec3 okamiShadowAmbient = max( okamiVividIndirect * vec3( 0.70, 0.72, 1.18 ), okamiIndigoTint );
        reflectedLight.indirectDiffuse = mix( okamiShadowAmbient, okamiVividIndirect * 1.12, okamiBandMid );
        ${canopyBounceCode}
        ${lanternFlickerCode}`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `vec3 nF = normalize( normal );
        vec3 okamiWn = normalize( vOkamiWorldNormal );
        float okamiShadowFactor = 1.0 - clamp( okamiWobbledLvl / 0.72, 0.0, 1.0 );
        float okamiFarBlend = smoothstep( 36.0, 96.0, length( vViewPosition ) );
        float okamiDeepShadow = smoothstep( 0.52, 0.74, okamiShadowFactor );

        ${
          isBuilding
            ? `vec3 aw = abs( okamiWn );
        vec3 tw = pow( max( aw, vec3( 0.001 ) ), vec3( 4.0 ) );
        tw /= max( 0.0001, tw.x + tw.y + tw.z );
        float roofWeight = smoothstep( 0.34, 0.64, okamiWn.y );
        float wallNear = okamiBuildingWallBrush( vOkamiWorldPos.zy ) * tw.x
                       + okamiBuildingWallBrush( vOkamiWorldPos.xy ) * tw.z
                       + okamiBuildingWallBrush( vOkamiWorldPos.xz ) * tw.y;
        float wallFar  = okamiBuildingWallBrush( vOkamiWorldPos.zy * 0.44 ) * tw.x
                       + okamiBuildingWallBrush( vOkamiWorldPos.xy * 0.44 ) * tw.z
                       + okamiBuildingWallBrush( vOkamiWorldPos.xz * 0.44 ) * tw.y;
        float roofNear = okamiBuildingRoofBrush( vOkamiWorldPos.xz, okamiWn.xz );
        float roofFar  = okamiBuildingRoofBrush( vOkamiWorldPos.xz * 0.44, okamiWn.xz );
        float bldgHatch = mix( mix( wallNear, roofNear, roofWeight ), mix( wallFar, roofFar, roofWeight ), okamiFarBlend );
        float bldgWash = ( okamiBrushStroke - 0.5 ) * 0.11;
        outgoingLight *= ( 1.0 + bldgWash );
        float bldgShadowMask = smoothstep( 0.24, 0.78, okamiShadowFactor );
        float bldgHatchAmt = bldgHatch * mix( 0.12, 0.58, bldgShadowMask ) * mix( 1.0, 0.82, okamiFarBlend );
        outgoingLight = mix(
          outgoingLight,
          outgoingLight * vec3( 0.42, 0.40, 0.58 ) + vec3( 0.008, 0.008, 0.020 ),
          bldgHatchAmt
        );
        float bldgBenDay = okamiBenDayDots( vOkamiWorldPos, okamiWn, okamiFarBlend );
        outgoingLight = mix(
          outgoingLight,
          outgoingLight * vec3( 0.40, 0.38, 0.58 ) + vec3( 0.008, 0.008, 0.020 ),
          bldgBenDay * okamiDeepShadow * 0.28
        );`
            : `// Painterly world-space sumi-e ink wash + crosshatch + Ben-Day dots in deep shadows (zero distant shimmer!)
        float shadowBrushWash = smoothstep( 0.38, 0.82, okamiShadowFactor ) * ( 0.28 + 0.72 * ( 1.0 - okamiBrushStroke ) );
        float litBrushSheen = ( okamiBrushStroke - 0.5 ) * ${isCanopy ? '0.09' : '0.11'};
        outgoingLight *= ( 1.0 + litBrushSheen );
        outgoingLight = mix(
          outgoingLight,
          outgoingLight * vec3( 0.52, 0.54, 0.72 ) + vec3( 0.010, 0.012, 0.028 ),
          shadowBrushWash * ${isCanopy ? '0.24' : '0.46'}
        );
        float solidHatch = okamiSolidHatch( vOkamiWorldPos, okamiWn, okamiFarBlend );
        float solidShadowMask = smoothstep( 0.26, 0.78, okamiShadowFactor );
        outgoingLight = mix(
          outgoingLight,
          ${isCanopy ? 'outgoingLight * vec3( 0.72, 0.66, 0.78 )' : 'outgoingLight * vec3( 0.44, 0.42, 0.60 ) + vec3( 0.008, 0.008, 0.020 )'},
          solidHatch * solidShadowMask * ${isCanopy ? '0.13' : '0.42'}
        );
        ${
          !isCanopy
            ? `float solidBenDay = okamiBenDayDots( vOkamiWorldPos, okamiWn, okamiFarBlend );
        outgoingLight = mix(
          outgoingLight,
          outgoingLight * vec3( 0.40, 0.38, 0.58 ) + vec3( 0.008, 0.008, 0.020 ),
          solidBenDay * okamiDeepShadow * 0.34
        );`
            : ''
        }`
        }
        ${
          !isCanopy
            ? `// Crisp G-Pen interior crease inking across buildings, characters, heroes, demons, dragons, animals & mines
        float gPenCrease = smoothstep( 0.22, 0.55, length( fwidth( nF ) ) * 1.35 ) * mix( 0.58, 0.26, okamiFarBlend );
        outgoingLight = mix( outgoingLight, vec3( 0.020, 0.014, 0.032 ), gPenCrease );`
            : ''
        }

        // Bold sumi-e calligraphy ink rim + warm golden-white comic highlight along sunlit edges (fwidth-stabilized!)
        float rim = 1.0 - clamp( abs( dot( nF, normalize( vViewPosition ) ) ), 0.0, 1.0 );
        float rimFw = clamp( fwidth( rim ), 0.015, 0.16 );
        float ink = smoothstep( 0.58 - rimFw * 0.6, 0.84 + rimFw * 0.8, rim ) * ( 1.0 - smoothstep( 0.10, 0.16, rimFw ) * 0.45 );
        float sunRim = smoothstep( 0.42 - rimFw * 0.6, 0.62 + rimFw * 0.7, rim ) * ( 1.0 - ink ) * smoothstep( 0.20, 0.72, okamiLightLvl * cloudMask ) * max( 0.26, nF.y ) * ( 1.0 - smoothstep( 0.11, 0.16, rimFw ) * 0.55 );
        outgoingLight += vec3( 1.0, 0.95, 0.80 ) * sunRim * ${(sunRimStrength * 1.25).toFixed(3)};
        outgoingLight = mix( outgoingLight, vec3( 0.016, 0.012, 0.024 ), ink * ${(inkStrength * 0.94).toFixed(3)} );

        ${
          isGoldMine
            ? `// Sparkling Gold-Vein Shimmer: fwidth-anti-aliased golden diamond gleam pulsing softly across gold ore veins
        float goldMask = smoothstep( 0.12, 0.34, diffuseColor.r - diffuseColor.b ) * smoothstep( 0.16, 0.42, diffuseColor.g );
        vec2 goldGrid = vOkamiWorldPos.xz * 2.1 + vec2( vOkamiWorldPos.y * 1.4, -vOkamiWorldPos.y * 1.1 );
        vec2 gCell = floor( goldGrid );
        vec2 gLocal = fract( goldGrid ) - 0.5;
        float gHash = okamiHash21( gCell );
        float gDiamond = abs( gLocal.x ) + abs( gLocal.y );
        float gFw = clamp( length( fwidth( goldGrid ) ), 0.04, 0.45 );
        float gPulse = pow( 0.5 + 0.5 * sin( uTime * 2.4 + gHash * 6.2831 ), 4.0 );
        float gStar = ( 1.0 - smoothstep( 0.08, 0.22 + gFw * 0.65, gDiamond ) ) * ( 1.0 - smoothstep( 0.24, 0.42, gFw ) );
        float gShimmer = gStar * gPulse * step( 0.58, gHash ) * goldMask;
        outgoingLight += vec3( 1.0, 0.88, 0.42 ) * gShimmer * 1.35;`
            : ''
        }

        // Soft watercolor petal/leaf rim ink on tree canopies (clean painted foliage clouds, no harsh black speckle)
        ${
          isCanopy
            ? `#ifdef USE_ALPHATEST
                float leafEdgeInk = 1.0 - smoothstep( 0.41, 0.56, diffuseColor.a );
                outgoingLight = mix( outgoingLight, vec3( 0.16, 0.10, 0.20 ), leafEdgeInk * 0.44 );
              #endif`
            : ''
        }
        #include <opaque_fragment>`,
      );
    };

    const pcKey = usePlayerColor ? playerColor.getHexString() : 'none';
    const glowKey = canopyGlowColor ? canopyGlowColor.getHexString() : '0';
    mat.customProgramCacheKey = () =>
      `okami-comic-v10-${pcKey}-${isCanopy ? 1 : 0}-${isBuilding ? 1 : 0}-${swayWind ? 1 : 0}-${isGoldMine ? 1 : 0}-${isLantern ? 1 : 0}-${glowKey}-${inkStrength.toFixed(2)}`;
    mat.needsUpdate = true;
  }

  private applyTextureAnisotropy(tex: THREE.Texture | null): void {
    if (!tex) return;
    if (tex.anisotropy !== this.maxAnisotropy) {
      tex.anisotropy = this.maxAnisotropy;
      tex.needsUpdate = true;
    }
  }

  private prepareLoadedScene(path: string, root: THREE.Object3D): void {
    const isFoliageModel = FOLIAGE_PATHS.has(path);
    const isBuildingPath = path.includes('bldg_') || path.includes('era') || path.includes('prop_');
    const glowSpec = getFoliageGlowSpec(path);
    const isSakuraOrMaple = path.includes('tree_sakura') || path.includes('tree_maple');
    const isLantern = path.includes('prop_stone_lantern') || path.includes('prop_chochin_stand');
    const isGoldMine = path.includes('res_gold_mine');
    const isNightGlowPath =
      isLantern || path.includes('prop_jizo_shrine') || isGoldMine;

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;

      const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh === true;
      if (isSkinned) {
        mesh.frustumCulled = false;
      }

      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      let hasCanopyMat = false;

      for (const mat of materials) {
        if (!mat) continue;

        if (mat instanceof THREE.MeshStandardMaterial) {
          this.applyTextureAnisotropy(mat.map);
          this.applyTextureAnisotropy(mat.normalMap);
          this.applyTextureAnisotropy(mat.roughnessMap);
          this.applyTextureAnisotropy(mat.metalnessMap);
          this.applyTextureAnisotropy(mat.emissiveMap);
          this.applyTextureAnisotropy(mat.aoMap);

          if (mat.normalMap) {
            mat.normalScale.set(0.42, 0.42);
          }

          if (mat.aoMap) {
            mat.aoMapIntensity = 0.85;
          }

          if (mat.metalness > 0.28) {
            mat.envMapIntensity = Math.max(mat.envMapIntensity, 1.25);
          } else {
            mat.envMapIntensity = Math.max(mat.envMapIntensity, 0.95);
          }

          const isCanopyPart =
            isFoliageModel &&
            (mat.alphaTest > 0 ||
              mat.transparent ||
              isCanopyMeshName(mesh.name) ||
              isCanopyMeshName(mat.name));

          if (isCanopyPart) {
            hasCanopyMat = true;
            this.applyFoliageOkamiPolish(mat, glowSpec, isSakuraOrMaple);
          } else {
            const hasEmissiveColor = mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.04;
            const isGlowMatName = /Chochin|Candle|Lantern|Crystal|Glow/i.test(mat.name);
            if (isLantern && hasEmissiveColor) {
              mat.emissiveIntensity = Math.max(mat.emissiveIntensity, 1.85);
            }
            if ((isGlowMatName || isNightGlowPath) && hasEmissiveColor) {
              const baseIntensity = Math.max(0.35, mat.emissiveIntensity);
              mat.emissiveIntensity = baseIntensity;
              if (!this.nightGlowMaterials.some((entry) => entry.mat === mat)) {
                this.nightGlowMaterials.push({ mat, baseIntensity });
              }
            }
            this.applyOkamiMaterial(mat, {
              isCanopy: false,
              isBuilding: isBuildingPath,
              swayWind: false,
              isGoldMine,
              isLantern: isLantern && (hasEmissiveColor || isGlowMatName),
            });
          }
        }
      }

      if (isFoliageModel && (hasCanopyMat || isCanopyMeshName(mesh.name))) {
        mesh.castShadow = !path.includes('berry_bush');
        mesh.receiveShadow = true;
      } else {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
  }

  private applyFoliageOkamiPolish(
    mat: THREE.MeshStandardMaterial,
    glowSpec: { color: THREE.Color; strength: number; boostHex: number } | null,
    isSakuraOrMaple: boolean,
  ): void {
    if (mat.alphaTest > 0 || mat.transparent) {
      mat.alphaTest = 0.4;
      mat.transparent = false;
      mat.side = THREE.DoubleSide;
    }
    mat.roughness = 0.72;

    if (glowSpec) {
      // Lift dark foliage albedo slightly so trees glow vibrantly like Ōkami Guardian Saplings
      const boost = new THREE.Color(glowSpec.boostHex);
      mat.color.lerp(boost, isSakuraOrMaple ? 0.34 : 0.26);
    }

    this.applyOkamiMaterial(mat, {
      isCanopy: true,
      swayWind: true,
      canopyGlowColor: glowSpec?.color,
      canopyGlowStrength: glowSpec?.strength ?? 0.14,
      sunRimStrength: 0.30,
      inkStrength: 0.22,
    });
  }

  public getTeamMaterial(baseMat: THREE.Material, teamId: TeamId): THREE.Material {
    const cacheKey = `${baseMat.uuid}_${teamId}`;
    const cached = this.teamMaterialCache.get(cacheKey);
    if (cached) return cached;

    if (!(baseMat instanceof THREE.MeshStandardMaterial)) {
      const cloned = baseMat.clone();
      this.teamMaterialCache.set(cacheKey, cloned);
      return cloned;
    }

    const cloned = baseMat.clone();
    if (cloned.aoMap) {
      cloned.aoMapIntensity = 0.85;
    }

    const playerColor = new THREE.Color(TEAM_COLORS[teamId].hex);
    const existingOpts = (baseMat.userData?.okamiOptions as OkamiMaterialOptions | undefined) ?? {};

    this.applyOkamiMaterial(cloned, {
      ...existingOpts,
      playerColor: !cloned.transparent && cloned.alphaTest === 0 && cloned.map ? playerColor : undefined,
    });

    this.teamMaterialCache.set(cacheKey, cloned);
    return cloned;
  }

  public getHitFlashMaterial(baseMat: THREE.Material): THREE.Material {
    const cached = this.hitFlashMaterialCache.get(baseMat.uuid);
    if (cached) return cached;

    const cloned = baseMat.clone();
    if (cloned instanceof THREE.MeshStandardMaterial) {
      cloned.emissive = new THREE.Color(0xff9a52);
      cloned.emissiveIntensity = Math.max(0.85, cloned.emissiveIntensity);
      if (baseMat.onBeforeCompile && baseMat.customProgramCacheKey) {
        cloned.onBeforeCompile = baseMat.onBeforeCompile;
        cloned.customProgramCacheKey = baseMat.customProgramCacheKey;
      }
      if (baseMat.userData?.okamiOptions) {
        cloned.userData.okamiOptions = baseMat.userData.okamiOptions;
      }
    }
    this.hitFlashMaterialCache.set(baseMat.uuid, cloned);
    return cloned;
  }

  public getStaticSubmeshes(path: string): StaticSubmesh[] {
    let asset = this.assets.get(path);
    if (!asset) {
      const fallback = this.createFallbackScene(path);
      this.prepareLoadedScene(path, fallback);
      asset = { path, scene: fallback, animations: [], isFallback: true };
      this.assets.set(path, asset);
    }

    asset.scene.updateMatrixWorld(true);
    const isFoliageModel = FOLIAGE_PATHS.has(path);
    const submeshes: StaticSubmesh[] = [];

    asset.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;

      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat) return;

      const hasAlpha =
        mat instanceof THREE.MeshStandardMaterial &&
        (mat.alphaTest > 0 || mat.transparent);
      const isCanopy =
        isFoliageModel &&
        (hasAlpha || isCanopyMeshName(mesh.name) || isCanopyMeshName(mat.name));

      submeshes.push({
        geometry: mesh.geometry,
        material: mat,
        localMatrix: mesh.matrixWorld.clone(),
        castShadow: isCanopy ? !path.includes('berry_bush') : true,
        receiveShadow: true,
        isCanopy,
      });
    });

    return submeshes;
  }

  public cloneAnimatedModel(path: string, teamId: TeamId | null = null): ClonedModelInstance {
    let asset = this.assets.get(path);
    if (!asset) {
      const fallback = this.createFallbackScene(path);
      this.prepareLoadedScene(path, fallback);
      asset = { path, scene: fallback, animations: [], isFallback: true };
      this.assets.set(path, asset);
    }

    const clonedScene = SkeletonUtils.clone(asset.scene);
    const isFoliageModel = FOLIAGE_PATHS.has(path);

    clonedScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;

      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        mesh.frustumCulled = false;
      }

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      let hasLeafAlpha = false;

      if (teamId !== null) {
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => (m ? this.getTeamMaterial(m, teamId) : m));
        } else if (mesh.material) {
          mesh.material = this.getTeamMaterial(mesh.material, teamId);
        }
      }

      for (const m of mats) {
        if (m && isFoliageModel && (m.alphaTest > 0 || m.transparent)) {
          hasLeafAlpha = true;
        }
      }

      if (isFoliageModel && (hasLeafAlpha || isCanopyMeshName(mesh.name))) {
        mesh.castShadow = !path.includes('berry_bush');
        mesh.receiveShadow = true;
      } else {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    const outlineThickness = path.includes('animal_')
      ? 0.85
      : path.includes('unit_') || path.includes('demon_') || path.includes('yokai_')
        ? 1.04
        : path.includes('bldg_')
          ? 1.02
          : 0.98;
    this.attachMangaOutlines(clonedScene, outlineThickness, isFoliageModel);

    return {
      scene: clonedScene,
      animations: asset.animations,
    };
  }

  private createFallbackScene(path: string): THREE.Group {
    const group = new THREE.Group();
    let geo: THREE.BufferGeometry;
    let color = 0x8b7d6b;
    let yOffset = 0.75;
    let emissive = 0x000000;
    let metalness = 0.06;
    let roughness = 0.78;

    if (path.includes('tree_bamboo')) {
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2;
        const stalk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.11, 3.6, 6),
          new THREE.MeshStandardMaterial({ color: 0x3f8f4f, roughness: 0.72 }),
        );
        stalk.position.set(Math.cos(ang) * 0.28, 1.8, Math.sin(ang) * 0.28);
        stalk.rotation.z = (i - 1) * 0.06;
        group.add(stalk);
      }
      const canopy = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.05, 1),
        new THREE.MeshStandardMaterial({ color: 0x45c470, roughness: 0.72 }),
      );
      canopy.name = 'foliage_canopy';
      canopy.scale.set(1.25, 0.72, 1.25);
      canopy.position.y = 3.45;
      group.add(canopy);
      return group;
    }

    if (path.includes('tree_')) {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.25, 1.85, 7),
        new THREE.MeshStandardMaterial({ color: 0x4f3526, roughness: 0.88 }),
      );
      trunk.position.y = 0.92;
      group.add(trunk);

      const isPine = path.includes('pine');
      const canopyColor = path.includes('sakura')
        ? 0xffbdd2
        : path.includes('maple')
          ? 0xe85a2a
          : isPine
            ? 0x2e7d4f
            : 0x4fb35e;

      const canopy = new THREE.Mesh(
        isPine ? new THREE.ConeGeometry(1.15, 2.9, 8) : new THREE.DodecahedronGeometry(1.2, 1),
        new THREE.MeshStandardMaterial({ color: canopyColor, roughness: 0.74 }),
      );
      canopy.name = 'foliage_canopy';
      canopy.position.y = isPine ? 2.65 : 2.35;
      if (!isPine) canopy.scale.set(1.18, 0.85, 1.18);
      group.add(canopy);
      return group;
    }

    if (path.includes('prop_drum_bridge')) {
      const deckMat = new THREE.MeshStandardMaterial({ color: 0xc93528, roughness: 0.72 });
      const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x3d281f, roughness: 0.82 });
      const arch = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 10.6), darkWoodMat);
      arch.position.y = 0.52;
      group.add(arch);
      for (const side of [-1.6, 1.6]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 10.6), deckMat);
        rail.position.set(side, 0.98, 0);
        group.add(rail);
      }
      return group;
    }

    if (path.includes('prop_torii_gate')) {
      const vermilionMat = new THREE.MeshStandardMaterial({ color: 0xd13224, roughness: 0.68 });
      const capMat = new THREE.MeshStandardMaterial({ color: 0x201c24, roughness: 0.75 });
      for (const sx of [-1.65, 1.65]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.2, 8), vermilionMat);
        pillar.position.set(sx, 2.1, 0);
        group.add(pillar);
      }
      const nuki = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 0.22), vermilionMat);
      nuki.position.set(0, 3.25, 0);
      const kasagi = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.28, 0.42), capMat);
      kasagi.position.set(0, 4.08, 0);
      group.add(nuki, kasagi);
      return group;
    }

    if (path.includes('prop_stone_lantern')) {
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7e838c, roughness: 0.86 });
      const glowMat = new THREE.MeshStandardMaterial({
        color: 0xffe49c,
        emissive: 0xffaa38,
        emissiveIntensity: 1.8,
        roughness: 0.4,
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 1.25, 6), stoneMat);
      base.position.y = 0.62;
      const fireBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), glowMat);
      fireBox.position.y = 1.42;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.34, 6), stoneMat);
      cap.position.y = 1.76;
      group.add(base, fireBox, cap);
      return group;
    }

    if (path.includes('prop_jizo_shrine')) {
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7a808a, roughness: 0.86 });
      const bibMat = new THREE.MeshStandardMaterial({ color: 0xd13628, roughness: 0.72 });
      const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.45, 0.85), stoneMat);
      pedestal.position.y = 0.22;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.75, 8), stoneMat);
      body.position.y = 0.82;
      const bib = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.24, 8), bibMat);
      bib.position.y = 1.02;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 6), stoneMat);
      head.position.y = 1.32;
      group.add(pedestal, body, bib, head);
      return group;
    }

    if (path.includes('prop_chochin_stand')) {
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.82 });
      const lanternMat = new THREE.MeshStandardMaterial({
        name: 'ChochinGlow',
        color: 0xffefd0,
        emissive: 0xff9d3b,
        emissiveIntensity: 1.7,
        roughness: 0.45,
      });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.4, 6), woodMat);
      post.position.y = 1.2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 0.08), woodMat);
      arm.position.set(0.32, 2.25, 0);
      const chochin = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.56, 8), lanternMat);
      chochin.position.set(0.58, 1.88, 0);
      group.add(post, arm, chochin);
      return group;
    }

    if (path.includes('res_gold_mine')) {
      geo = new THREE.DodecahedronGeometry(1.3, 1);
      color = 0xe8b93c;
      yOffset = 0.75;
    } else if (path.includes('res_stone_mine')) {
      geo = new THREE.DodecahedronGeometry(1.35, 1);
      color = 0x7d8799;
      yOffset = 0.75;
    } else if (path.includes('res_berry_bush')) {
      geo = new THREE.SphereGeometry(0.85, 8, 6);
      color = 0x56b84f;
      yOffset = 0.55;
    } else if (path.includes('animal_')) {
      geo = new THREE.BoxGeometry(0.55, 0.65, 1.05);
      color = path.includes('amaterasu') ? 0xfff8ed : path.includes('fox') ? 0xd96b27 : 0xa6784e;
      emissive = path.includes('amaterasu') ? 0xffe299 : 0x000000;
      yOffset = 0.42;
    } else if (path.includes('unit_cavalry')) {
      geo = new THREE.BoxGeometry(0.8, 1.15, 1.45);
      color = 0xc94230;
      yOffset = 0.62;
    } else if (path.includes('unit_ozutsu')) {
      geo = new THREE.CylinderGeometry(0.32, 0.42, 1.8, 8);
      geo.rotateX(Math.PI / 2);
      color = 0x3b3f4a;
      metalness = 0.55;
      roughness = 0.45;
      yOffset = 0.65;
    } else if (path.includes('unit_')) {
      geo = new THREE.CapsuleGeometry(0.28, 0.9, 4, 8);
      color = path.includes('daimyo') ? 0xd9a83c : path.includes('shinobi') ? 0x2a2936 : 0xb8ad9b;
      yOffset = 0.75;
    } else if (path.includes('scaffolding')) {
      geo = new THREE.BoxGeometry(2.6, 2.2, 2.6);
      color = 0x997347;
      yOffset = 1.1;
    } else {
      const isLarge = path.includes('_tc') || path.includes('_castle') || path.includes('_market');
      const size = isLarge ? 4.4 : path.includes('_wall') ? 1.8 : 2.8;
      const height = path.includes('_tower') ? 5.0 : isLarge ? 3.4 : 2.2;
      geo = new THREE.BoxGeometry(size, height, size);
      color = 0xdccbb0;
      yOffset = height * 0.5;
    }

    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color,
        emissive,
        emissiveIntensity: emissive ? 0.55 : 0,
        roughness,
        metalness,
      }),
    );
    mesh.position.y = yOffset;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return group;
  }

  private formatProgressLabel(path: string): string {
    const file = path.split('/').pop() ?? path;
    if (file.startsWith('bldg_scaffolding')) return 'Строительные леса...';
    if (file.startsWith('bldg_')) return `Японское зодчество: ${file.replace('bldg_jp_', '').replace('.glb', '')}`;
    if (file.startsWith('unit_')) return `Самураи и войска: ${file.replace('unit_', '').replace('.glb', '')}`;
    if (file.startsWith('animal_')) return `Духи и звери: ${file.replace('animal_', '').replace('.glb', '')}`;
    if (file.startsWith('yokai_')) return `Мифические ёкаи: ${file.replace('yokai_', '').replace('.glb', '')}`;
    if (file.startsWith('prop_') || file.startsWith('era')) return `Японское зодчество эпох: ${file.replace('.glb', '')}`;
    return `Природа Синсю: ${file.replace('.glb', '')}`;
  }

  public prewarmTeamMaterials(): void {
    for (const [path, asset] of this.assets.entries()) {
      if (
        FOLIAGE_PATHS.has(path) ||
        path.includes('res_') ||
        path.includes('scaffolding') ||
        path.includes('prop_') ||
        path.includes('era') ||
        path.includes('yokai_') ||
        path.includes('hero_onijutsu') ||
        path.includes('hero_dzumamoto') ||
        path.includes('hero_shiro') ||
        path.includes('terracotta_warrior') ||
        path.includes('hero_altar')
      ) {
        continue;
      }
      asset.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat) continue;
          const m0 = this.getTeamMaterial(mat, 0);
          const m1 = this.getTeamMaterial(mat, 1);
          this.getHitFlashMaterial(m0);
          this.getHitFlashMaterial(m1);
        }
      });
    }
  }

  public dispose(): void {
    for (const mat of this.teamMaterialCache.values()) {
      mat.dispose();
    }
    this.teamMaterialCache.clear();
    for (const mat of this.hitFlashMaterialCache.values()) {
      mat.dispose();
    }
    this.hitFlashMaterialCache.clear();
    for (const mat of this.outlineMaterialCache.values()) {
      mat.dispose();
    }
    this.outlineMaterialCache.clear();
    this.nightGlowMaterials.length = 0;
    this.assets.clear();
  }
}
