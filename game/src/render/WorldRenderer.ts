import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILDINGS } from '../data/buildings.ts';
import { BRUSH_POWERS, TEAM_COLORS, getBuildingModelPath } from '../data/civs.ts';
import { JapaneseBuildings } from './JapaneseBuildings.ts';
import type {
  Age,
  AnimalEntity,
  BrushPowerId,
  BuildingEntity,
  BuildingKind,
  CivId,
  FogState,
  PlayableTeamId,
  PlayerState,
  ResourceNode,
  SimSnapshot,
  TeamId,
  TreasureEntity,
  UnitAnimState,
  UnitEntity,
} from '../data/types.ts';
import {
  animateEraDecorBanners,
  animateTreasureShrine,
  applyVillagerEraGear,
  buildEraBuildingDecor,
  createTreeStumpVisual,
  createTreasureShrineVisual,
  type TreasureShrineVisual,
  type VillagerEraGearState,
} from './MythicAndEraDecor.ts';
import { UNITS } from '../data/units.ts';
import {
  AssetManager,
  SCAFFOLDING_MODEL_PATH,
  type LoadProgressCallback,
  type OutlineHighlightMode,
} from './AssetManager.ts';
import { CameraController } from './CameraController.ts';
import { TerrainRenderer, type FogLike, type TerrainMapLike } from './TerrainRenderer.ts';
import { VfxSystem } from './VfxSystem.ts';
import { WaterRenderer } from './WaterRenderer.ts';

export type PickEntityType = 'unit' | 'building' | 'resource' | 'animal';

export type GraphicsQuality = 'potato' | 'low' | 'medium' | 'high';

export type TimeOfDayPhase = 'dawn' | 'day' | 'sunset' | 'night';

export interface TimeOfDayState {
  phase: TimeOfDayPhase;
  dayTime: number;
  comicIntensity: number;
  nightFactor: number;
  autoCycle: boolean;
}

export interface PickResult {
  type: PickEntityType;
  id: number;
  point: THREE.Vector3;
}

export interface HoverTarget {
  type: PickEntityType;
  id: number;
}

export interface HeroSkillPreview {
  heroX: number;
  heroZ: number;
  targetX: number;
  targetZ: number;
  shape: 'line' | 'circle' | 'unit' | 'self_aura';
  castRange: number;
  aoeRadius: number;
  lineWidth?: number;
  color: number;
  inRange: boolean;
}

interface EntityOutlineEntry {
  outline: THREE.Mesh;
  baseMat: THREE.MeshBasicMaterial;
  isFoliage: boolean;
  foliageMap: THREE.Texture | null;
  swayWind: boolean;
  isPropOutline: boolean;
}

type VillagerPropKey =
  | 'Tool_Axe'
  | 'Tool_Pick'
  | 'Tool_Hammer'
  | 'Tool_Hoe'
  | 'Tool_Knife'
  | 'Carry_Wood'
  | 'Carry_Ore'
  | 'Carry_Grain';

const VILLAGER_PROP_KEYS: readonly VillagerPropKey[] = [
  'Tool_Axe',
  'Tool_Pick',
  'Tool_Hammer',
  'Tool_Hoe',
  'Tool_Knife',
  'Carry_Wood',
  'Carry_Ore',
  'Carry_Grain',
];

interface UnitMeshMaterialEntry {
  mesh: THREE.Mesh;
  normalMaterial: THREE.Material | THREE.Material[];
  flashMaterial: THREE.Material | THREE.Material[];
}

interface SiegeCrewMember {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<UnitAnimState, THREE.AnimationAction>;
  activeAction: THREE.AnimationAction | null;
  currentState: UnitAnimState | null;
}

interface UnitVisual {
  id: number;
  kind: UnitEntity['kind'];
  team: TeamId;
  group: THREE.Group;
  modelRoot: THREE.Object3D;
  baseScale: number;
  mixer: THREE.AnimationMixer;
  actions: Map<UnitAnimState, THREE.AnimationAction>;
  activeAction: THREE.AnimationAction | null;
  currentState: UnitAnimState | null;
  pendingAnimationDt: number;
  lastAttackSeq: number;
  isFlashing: boolean;
  stealthApplied: boolean;
  meshMaterials: UnitMeshMaterialEntry[];
  props: Record<VillagerPropKey, THREE.Object3D[]>;
  hasVillagerProps: boolean;
  appliedEra: Age;
  villagerGear: VillagerEraGearState | null;
  siegeCrew?: SiegeCrewMember[];
  baseRingScale: number;
  barHeight: number;
  crestBaseY: number;
  outlineEntries: EntityOutlineEntry[];
  highlightState: OutlineHighlightMode | null;
  outlineLodVisible: boolean;
  x: number;
  y: number;
  z: number;
  rotation: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  prevRot: number;
  currX: number;
  currY: number;
  currZ: number;
  currRot: number;
  netBuf: Array<{ t: number; x: number; y: number; z: number; rot: number }>;
  dustTimer: number;
  /** Terracotta Warrior dedicated per-instance eye material & golden ignition flare */
  terracottaEyesMat?: THREE.MeshStandardMaterial;
  terracottaEyesLit?: boolean;
  terracottaEyeFlare?: THREE.Group;
  /** Status visual overlays (Dzumamoto Mini-Sun Orbs, 5s Invuln Aegis, Eclipse Curse, Solar Zenith +40%, Transcendence Floor Ring) */
  regenOrbMesh?: THREE.Object3D;
  invulnDomeMesh?: THREE.Mesh;
  curseOrbMesh?: THREE.Mesh;
  solarBuffRing?: THREE.Mesh;
  transcendenceAuraMesh?: THREE.Group;
  /** Ground-rising crater pit for Terracotta Horde [2] & Demonic Legion [4] */
  emergeCraterMesh?: THREE.Mesh;
  /** Demon Onijutsu Devour grab hand & mouth bone references + Cavalry dismount state */
  devourHandBone?: THREE.Object3D;
  devourMouthBone?: THREE.Object3D;
  horseHidden?: boolean;
  /** Shiro & Dragon Kansai flight altitude lerp and rider/dragon separation mesh groups */
  flightAlt: number;
  dragonBank?: number;
  dragonPitch?: number;
  prevYaw?: number;
  prevAlt?: number;
  kansaiMeshes?: THREE.Object3D[];
  shiroRiderMeshes?: THREE.Object3D[];
  dragonRegaliaGroup?: THREE.Object3D;
  /** Ozutsu realistic 3-phase artillery firing, muzzle recoil & roll-back physics timer */
  siegeFireElapsed?: number;
  /** Jorogumo maiden <-> spider metamorphosis node caches & blend */
  maidenSkirtNodes?: THREE.Object3D[];
  spiderPartNodes?: THREE.Object3D[];
  jorogumoVisualMorph?: number;
  /** Ondeko whirlwind dance spin yaw accumulator */
  ondekoSpinAngle?: number;
  /** Akuryo haunting crimson-ash spirit wisp trail timer */
  akuryoWispTimer?: number;
  /** Akuryo continuous possession beam VFX timer */
  possessBeamTimer?: number;
  /** Floating dark-crimson Shadow Fiend phantom sigil hovering above possessed victims */
  possessedAuraGroup?: THREE.Group;
  /** Per-unit owned regalia geometries/materials disposed on death/clear */
  ownedDisposables?: Array<{ dispose: () => void }>;
}

interface BuildingVisual {
  id: number;
  kind: BuildingKind;
  team: TeamId;
  civ: CivId;
  group: THREE.Group;
  modelRoot: THREE.Object3D;
  modelHeight: number;
  baseFitScale: number;
  baseFitScaleY: number;
  baseFitScaleZ: number;
  appliedEra: Age;
  eraDecorGroup: THREE.Group;
  eraBanners: THREE.Object3D[];
  eraPlinthHeight: number;
  eraScaleXZ: number;
  eraScaleY: number;
  eraPopTimer: number;
  scaffoldingRoot: THREE.Object3D;
  selectionRing: THREE.Mesh;
  baseRingScale: number;
  cornerBrackets: THREE.Mesh;
  outlineEntries: EntityOutlineEntry[];
  highlightState: OutlineHighlightMode | null;
  outlineLodVisible: boolean;
  hpBarGroup: THREE.Group;
  hpFill: THREE.Mesh;
  hpFillMat: THREE.MeshBasicMaterial;
  rallyGroup: THREE.Group;
  rallyFlag: THREE.Mesh;
  rallyLine: THREE.Line;
  smokeTimer: number;
  gateDoorL?: THREE.Object3D;
  gateDoorR?: THREE.Object3D;
}

interface ResourceBatch {
  kind: ResourceNode['kind'];
  meshes: Array<{
    instancedMesh: THREE.InstancedMesh;
    outlineMesh?: THREE.InstancedMesh;
    localMatrix: THREE.Matrix4;
    isCanopy: boolean;
    baseColors: Float32Array;
  }>;
  instanceIds: number[];
}

interface ResourceSlot {
  id: number;
  kind: ResourceNode['kind'];
  batchKey: string;
  batchIndex: number;
  baseMatrix: THREE.Matrix4;
  visibleInMesh: boolean;
  depleted: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
  highlightR: number;
  highlightG: number;
  highlightB: number;
}

interface ResourceHighlightVisual {
  group: THREE.Group;
  innerRing: THREE.Mesh;
  innerMat: THREE.MeshBasicMaterial;
  outerRing: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  beacon: THREE.Mesh;
  beaconMat: THREE.MeshBasicMaterial;
}

const RESOURCE_HIGHLIGHT_POOL_SIZE = 12;
const RESOURCE_COMMAND_FLASH_DUR = 1.65;
const BUILDING_COMMAND_FLASH_DUR = 1.25;

interface FoliageChunkEntry {
  mesh: THREE.InstancedMesh;
  maxCount: number;
}

type TreeResourceKind = 'tree_sakura' | 'tree_bamboo' | 'tree_maple' | 'tree_pine';

interface FallingTreeVisual {
  kind: TreeResourceKind;
  group: THREE.Group;
  modelRoot: THREE.Object3D;
  resourceId: number | null;
}

type AnimalAnimState = AnimalEntity['animState'];

interface AnimalVisual {
  id: number;
  kind: AnimalEntity['kind'];
  isMythic: boolean;
  team: TeamId | null;
  group: THREE.Group;
  modelRoot: THREE.Object3D;
  selectionRing: THREE.Mesh;
  baseRingScale: number;
  mixer: THREE.AnimationMixer | null;
  actions: Map<AnimalAnimState, THREE.AnimationAction>;
  activeAction: THREE.AnimationAction | null;
  currentState: AnimalAnimState | null;
  pendingAnimationDt: number;
  sunDiscHalo: THREE.Group | null;
  kitsuneOrbs?: THREE.Mesh[];
  hpBarGroup?: THREE.Group;
  hpFill?: THREE.Mesh;
  hpFillMat?: THREE.MeshBasicMaterial;
  sparkleTimer: number;
  x: number;
  y: number;
  z: number;
  rotation: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  prevRot: number;
  currX: number;
  currY: number;
  currZ: number;
  currRot: number;
  netBuf: Array<{ t: number; x: number; y: number; z: number; rot: number }>;
}

interface ValleyCrane {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  altitude: number;
  speed: number;
  phase: number;
  flapOffset: number;
}

interface SakuraPetalSlot {
  relX: number;
  y: number;
  relZ: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  flutterPhase: number;
  scale: number;
}

const RESOURCE_MODEL_PATHS: Record<ResourceNode['kind'], string> = {
  tree_sakura: 'models/tree_sakura.glb',
  tree_bamboo: 'models/tree_bamboo.glb',
  tree_maple: 'models/tree_maple.glb',
  tree_pine: 'models/tree_pine.glb',
  gold_mine: 'models/res_gold_mine.glb',
  stone_mine: 'models/res_stone_mine.glb',
  berry_bush: 'models/res_berry_bush.glb',
};

const ANIMAL_MODEL_PATHS: Partial<Record<AnimalEntity['kind'], string>> = {
  deer: 'models/animal_deer.glb',
  fox: 'models/animal_fox.glb',
  amaterasu_wolf: 'models/animal_amaterasu_wolf.glb',
  oni: 'models/yokai_oni.glb',
  tengu: 'models/yokai_tengu.glb',
  kitsune: 'models/yokai_kitsune.glb',
  kappa: 'models/yokai_kappa.glb',
};

const DRUM_BRIDGE_PATH = 'models/prop_drum_bridge.glb';
const TORII_GATE_PATH = 'models/prop_torii_gate.glb';
const STONE_LANTERN_PATH = 'models/prop_stone_lantern.glb';
const JIZO_SHRINE_PATH = 'models/prop_jizo_shrine.glb';
const CHOCHIN_STAND_PATH = 'models/prop_chochin_stand.glb';

const DAY_CYCLE_DURATION = 180;
const KAGURA_FIREFLY_COUNT = 220;
const MAX_RIBBON_SEGMENTS = 128;
const MAX_RIBBON_NODES = 128;
const PHASE_DAY_TIME: Record<TimeOfDayPhase, number> = {
  dawn: 0.135,
  day: 0.40,
  sunset: 0.69,
  night: 0.91,
};

const UNIT_ANIM_FALLBACKS: Record<UnitAnimState, UnitAnimState[]> = {
  Idle: ['Idle'],
  Walk: ['Walk', 'Run', 'Idle'],
  Run: ['Run', 'Walk', 'Idle'],
  Fly: ['Fly', 'Run', 'Walk', 'Idle'],
  Attack: ['Attack', 'Attack2', 'Chop', 'Idle'],
  Attack2: ['Attack2', 'Attack', 'Chop', 'Idle'],
  Chop: ['Chop', 'Attack', 'Build', 'Idle'],
  Mine: ['Mine', 'Chop', 'Attack', 'Idle'],
  Farm: ['Farm', 'Build', 'Chop', 'Idle'],
  Forage: ['Forage', 'Farm', 'Chop', 'Idle'],
  Butcher: ['Butcher', 'Chop', 'Attack', 'Idle'],
  Build: ['Build', 'Chop', 'Attack', 'Idle'],
  Carry: ['Carry', 'Walk', 'Run', 'Idle'],
  CastSlam: ['CastSlam', 'Attack', 'Idle'],
  CastSummon: ['CastSummon', 'Attack2', 'Attack', 'Idle'],
  CastDevour: ['CastDevour', 'Attack', 'Idle'],
  Emerge: ['Emerge', 'Statue', 'Idle'],
  Statue: ['Statue', 'Idle'],
  Awaken: ['Awaken', 'Idle'],
  Transform: ['Transform', 'CastSlam', 'Attack', 'Idle'],
  Eat: ['Eat', 'CastDevour', 'Attack', 'Idle'],
  DanceSpin: ['DanceSpin', 'Attack', 'Run', 'Idle'],
  Leap: ['Leap', 'Run', 'Attack', 'Idle'],
  Death: ['Death'],
};

const ANIMAL_ANIM_FALLBACKS: Record<AnimalAnimState, AnimalAnimState[]> = {
  Idle: ['Idle'],
  Walk: ['Walk', 'Run', 'Idle'],
  Run: ['Run', 'Walk', 'Idle'],
  Attack: ['Attack', 'Run', 'Idle'],
  Death: ['Death'],
};

const MAX_CONTACT_SHADOWS = 512;
const MAX_UNIT_OVERLAYS = 512;
const MAX_FORMATION_SLOTS = 96;
const MAX_FORMATION_LINE_POINTS = 128;
const SHADOW_FRUSTUM_HALF = 56;
const SAKURA_PETAL_COUNT = 240;
const SAKURA_BOX_SPAN = 76;

interface SacredSiteSnapshotItem {
  id: number;
  x: number;
  z: number;
  name: string;
  ownerTeam: TeamId | null;
  capturingTeam: TeamId | null;
  progress: number;
  contested: boolean;
  radius: number;
}

interface SacredSiteVisual {
  id: number;
  radius: number;
  orbBaseY: number;
  group: THREE.Group;
  outerRing: THREE.Mesh;
  outerRingMat: THREE.MeshBasicMaterial;
  progressRing: THREE.Mesh;
  progressRingMat: THREE.MeshBasicMaterial;
  orbMesh: THREE.Mesh;
  orbMat: THREE.MeshStandardMaterial;
  orbHalo: THREE.Mesh;
  orbHaloMat: THREE.MeshBasicMaterial;
  toriiMats: THREE.MeshStandardMaterial[];
  disposables: Array<{ dispose: () => void }>;
}

function isTreeResourceKind(kind: ResourceNode['kind']): kind is TreeResourceKind {
  return (
    kind === 'tree_sakura' ||
    kind === 'tree_bamboo' ||
    kind === 'tree_maple' ||
    kind === 'tree_pine'
  );
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Analytical ray-sphere intersection returning the closest positive ray distance `t`, or `-1` on miss.
 * Assumes `dir` is unit-length (as guaranteed by `THREE.Raycaster.setFromCamera`). Zero allocations.
 */
function intersectRaySphereT(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
): number {
  const mx = ox - cx;
  const my = oy - cy;
  const mz = oz - cz;
  const c = mx * mx + my * my + mz * mz - radius * radius;
  const b = mx * dx + my * dy + mz * dz;
  if (c > 0 && b >= 0) return -1;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const sqrtDisc = Math.sqrt(disc);
  const t0 = -b - sqrtDisc;
  if (t0 > 0) return t0;
  const t1 = -b + sqrtDisc;
  return t1 > 0 ? (c <= 0 ? 0.001 : t1) : -1;
}

/**
 * Analytical ray-AABB intersection returning closest positive `t`, or `-1` on miss. Zero allocations.
 */
function intersectRayBoxT(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): number {
  let tmin = -Infinity;
  let tmax = Infinity;

  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return -1;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return -1;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return -1;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }

  if (tmax <= 0) return -1;
  return tmin > 0 ? tmin : 0.001;
}

function createSkillRangeRingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;

  ctx.clearRect(0, 0, size, size);
  const dashes = 36;
  const arcSpan = (Math.PI * 2) / dashes;
  ctx.lineCap = 'round';
  for (let i = 0; i < dashes; i++) {
    const a0 = i * arcSpan + 0.025;
    const a1 = a0 + arcSpan * 0.62;
    ctx.strokeStyle = 'rgba(20, 12, 8, 0.55)';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.468, a0, a1);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.468, a0, a1);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.445, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hashId(id: number, salt: number): number {
  let x = (id * 73856093) ^ (salt * 19349663);
  x = ((x >>> 16) ^ x) * 0x45d9f3b;
  x = ((x >>> 16) ^ x) * 0x45d9f3b;
  x = (x >>> 16) ^ x;
  return (x >>> 0) / 4294967296;
}

function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addVertexColors(geo: THREE.BufferGeometry, bottomHex: number, topHex: number): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (geo.index) geo.dispose();
  if (!nonIndexed.attributes.normal) nonIndexed.computeVertexNormals();
  const pos = nonIndexed.attributes.position as THREE.BufferAttribute;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.001, maxY - minY);
  const cBot = new THREE.Color(bottomHex);
  const cTop = new THREE.Color(topHex);
  const tmp = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = clamp((pos.getY(i) - minY) / span, 0, 1);
    tmp.copy(cBot).lerp(cTop, t);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (nonIndexed.attributes.uv) {
    nonIndexed.deleteAttribute('uv');
  }
  return nonIndexed;
}

interface TaperedBladeOptions {
  baseWidth: number;
  height: number;
  yaw: number;
  outTilt: number;
  arch: number;
  radialOffset?: number;
  yOffset?: number;
  segments?: number;
  baseHex: number;
  midHex: number;
  tipHex: number;
}

/**
 * Builds a single curved, calligraphic tapered grass/petal/reed blade whose width
 * narrows smoothly to zero at a sharp pointed tip (zero rectangular quads).
 */
function createTaperedBladeGeometry(opts: TaperedBladeOptions): THREE.BufferGeometry {
  const segs = Math.max(2, opts.segments ?? 4);
  const r0 = opts.radialOffset ?? 0;
  const y0 = opts.yOffset ?? 0;
  const cosY = Math.cos(opts.yaw);
  const sinY = Math.sin(opts.yaw);
  // Lateral direction perpendicular to blade radial axis in XZ
  const latX = -sinY;
  const latZ = cosY;

  const cBase = new THREE.Color(opts.baseHex);
  const cMid = new THREE.Color(opts.midHex);
  const cTip = new THREE.Color(opts.tipHex);
  const tmpColor = new THREE.Color();

  const positions: number[] = [];
  const colors: number[] = [];

  const sampleColor = (t: number): THREE.Color => {
    if (t <= 0.55) {
      return tmpColor.copy(cBase).lerp(cMid, t / 0.55);
    }
    return tmpColor.copy(cMid).lerp(cTip, (t - 0.55) / 0.45);
  };

  const ringPoint = (t: number, side: -1 | 0 | 1): [number, number, number] => {
    const w = side === 0 ? 0 : opts.baseWidth * Math.pow(Math.max(0, 1 - t), 1.18);
    const r = r0 + opts.outTilt * t + opts.arch * t * t;
    const y = y0 + opts.height * t * (1 - 0.1 * Math.abs(opts.arch) * t);
    const halfW = w * 0.5 * side;
    return [r * cosY + latX * halfW, y, r * sinY + latZ * halfW];
  };

  const pushTri = (
    p0: [number, number, number],
    c0: THREE.Color,
    p1: [number, number, number],
    c1: THREE.Color,
    p2: [number, number, number],
    c2: THREE.Color,
  ): void => {
    positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    colors.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b, c2.r, c2.g, c2.b);
  };

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const l0 = ringPoint(t0, -1);
    const r0Pt = ringPoint(t0, 1);
    const col0 = sampleColor(t0).clone();
    const col1 = sampleColor(t1).clone();

    if (i === segs - 1) {
      // Pointed calligraphic tip (width -> 0)
      const tip = ringPoint(t1, 0);
      pushTri(l0, col0, r0Pt, col0, tip, col1);
    } else {
      const l1 = ringPoint(t1, -1);
      const r1 = ringPoint(t1, 1);
      pushTri(l0, col0, r0Pt, col0, r1, col1);
      pushTri(l0, col0, r1, col1, l1, col1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 5 curved, slender pointed grass blades radiating naturally (0.35..0.75m) with
 * dark emerald base fading to bright spring tip.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  // 4 broader, expressive painterly brush-stroke blades (less subpixel shimmer, stronger sumi-e look!)
  const blades: Array<{ h: number; w: number; yaw: number; tilt: number; arch: number; rOff: number }> = [
    { h: 0.42, w: 0.088, yaw: 0.25, tilt: 0.13, arch: 0.09, rOff: 0.03 },
    { h: 0.62, w: 0.098, yaw: 1.82, tilt: 0.14, arch: 0.12, rOff: 0.02 },
    { h: 0.54, w: 0.092, yaw: 3.45, tilt: 0.12, arch: 0.10, rOff: 0.02 },
    { h: 0.70, w: 0.096, yaw: 5.05, tilt: 0.10, arch: 0.13, rOff: 0.01 },
  ];
  const parts = blades.map((b) =>
    createTaperedBladeGeometry({
      baseWidth: b.w,
      height: b.h,
      yaw: b.yaw,
      outTilt: b.tilt,
      arch: b.arch,
      radialOffset: b.rOff,
      segments: 4,
      baseHex: 0x16381c,
      midHex: 0x56a83c,
      tipHex: 0xaee864,
    }),
  );
  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Slender delicate tapered stem + basal leaves + 6-petal star Higanbana spider lily crown
 * with vertex color gradient and soft sumi-ink petal tips.
 */
function createHiganbanaFlowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Crossed slender tapered stem (two perpendicular 3-segment tapered ribbons, width -> 0 at crown)
  for (let s = 0; s < 2; s++) {
    parts.push(
      createTaperedBladeGeometry({
        baseWidth: 0.026,
        height: 0.53,
        yaw: s * (Math.PI * 0.5) + 0.25,
        outTilt: 0.02,
        arch: 0.015,
        segments: 3,
        baseHex: 0x184522,
        midHex: 0x3b7634,
        tipHex: 0x629b44,
      }),
    );
  }
  // Two slender basal grass leaves
  parts.push(
    createTaperedBladeGeometry({
      baseWidth: 0.042,
      height: 0.27,
      yaw: 0.8,
      outTilt: 0.12,
      arch: 0.08,
      radialOffset: 0.01,
      segments: 3,
      baseHex: 0x174420,
      midHex: 0x428f39,
      tipHex: 0x87d454,
    }),
    createTaperedBladeGeometry({
      baseWidth: 0.038,
      height: 0.22,
      yaw: 3.7,
      outTilt: 0.11,
      arch: 0.07,
      radialOffset: 0.01,
      segments: 3,
      baseHex: 0x174420,
      midHex: 0x428f39,
      tipHex: 0x87d454,
    }),
  );

  // 6 radiating star-petals at stem crown with crimson -> vermilion -> soft sumi-ink tip
  for (let k = 0; k < 6; k++) {
    const yaw = (k * Math.PI) / 3;
    parts.push(
      createTaperedBladeGeometry({
        baseWidth: 0.032,
        height: 0.055,
        yaw,
        outTilt: 0.145,
        arch: -0.055,
        radialOffset: 0.006,
        yOffset: 0.51,
        segments: 3,
        baseHex: 0xa61826,
        midHex: 0xf43b4c,
        tipHex: 0x3b0e18,
      }),
    );
  }
  // 5 delicate arching stamens rising from the spider-lily crown
  for (let k = 0; k < 5; k++) {
    const yaw = (k * Math.PI * 2) / 5 + 0.31;
    parts.push(
      createTaperedBladeGeometry({
        baseWidth: 0.011,
        height: 0.135,
        yaw,
        outTilt: 0.075,
        arch: 0.04,
        radialOffset: 0.005,
        yOffset: 0.52,
        segments: 3,
        baseHex: 0xc92234,
        midHex: 0xff6b7c,
        tipHex: 0x47121e,
      }),
    );
  }

  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

function createPaintedEnsoRingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;

  ctx.clearRect(0, 0, size, size);
  const radial = ctx.createRadialGradient(c, c, size * 0.28, c, c, size * 0.49);
  radial.addColorStop(0.0, 'rgba(255, 224, 110, 0.0)');
  radial.addColorStop(0.62, 'rgba(255, 224, 110, 0.14)');
  radial.addColorStop(0.84, 'rgba(255, 232, 136, 0.28)');
  radial.addColorStop(1.0, 'rgba(255, 224, 110, 0.0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, size, size);

  for (let pass = 0; pass < 3; pass++) {
    const steps = 80;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const a0 = -Math.PI * 0.85 + t * Math.PI * 1.94;
      const a1 = a0 + (Math.PI * 1.94) / steps + 0.02;
      const r = size * (0.43 + (pass - 1) * 0.011 + Math.sin(t * 8.0) * 0.004);
      const width = size * (0.042 * Math.sin(t * Math.PI) + 0.014) * (pass === 1 ? 1.0 : 0.55);
      ctx.strokeStyle = pass === 1 ? 'rgba(255, 246, 212, 0.96)' : 'rgba(255, 210, 92, 0.55)';
      ctx.lineWidth = Math.max(2, width);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(c, c, r, a0, a1);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const NOOP_INDICATOR_RAYCAST = (): void => {};
const ALLY_GOLD_COLOR = new THREE.Color(0xffe166);
const ALLY_JADE_COLOR = new THREE.Color(0x68f59a);

function createResourceBeaconTexture(): THREE.CanvasTexture {
  const width = 16;
  const height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, height, 0, 0);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.14, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.36)');
  grad.addColorStop(0.82, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a 256x256 hand-painted Japanese calligraphic Ensō (円相) brush circle.
 * Uses pure white/bright ivory strokes with a crisp dark sumi-e outer shadow border
 * so material.color tints richly while staying razor-sharp on sunlit grass.
 */
function createCalligraphicEnsoTexture(variant: 'selected' | 'hover'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  if (variant === 'selected') {
    // Subtle luminous aura behind the brush ring
    const radial = ctx.createRadialGradient(c, c, size * 0.3, c, c, size * 0.49);
    radial.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    radial.addColorStop(0.65, 'rgba(255, 255, 255, 0.14)');
    radial.addColorStop(0.84, 'rgba(255, 255, 255, 0.28)');
    radial.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, size, size);

    const startA = -Math.PI * 0.84;
    const spanA = Math.PI * 1.84;
    const steps = 96;

    // 1. Crisp sumi-e ink shadow border underneath for contrast on bright grass
    ctx.lineCap = 'round';
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const a0 = startA + t * spanA;
      const a1 = a0 + spanA / steps + 0.025;
      const wobble = Math.sin(t * 9.0) * 0.0045 + Math.cos(t * 17.0) * 0.002;
      const r = size * (0.405 + wobble);
      const taper = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const w = size * (0.044 * taper + 0.016);
      ctx.strokeStyle = 'rgba(14, 11, 16, 0.88)';
      ctx.lineWidth = Math.max(3, w + 4.5);
      ctx.beginPath();
      ctx.arc(c, c, r, a0, a1);
      ctx.stroke();
    }

    // 2. Main bold tapered calligraphic brush stroke
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const a0 = startA + t * spanA;
      const a1 = a0 + spanA / steps + 0.022;
      const wobble = Math.sin(t * 9.0) * 0.0045 + Math.cos(t * 17.0) * 0.002;
      const r = size * (0.405 + wobble);
      const taper = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const w = size * (0.042 * taper + 0.011);
      const alpha = t < 0.85 ? 0.98 : 0.98 - (t - 0.85) * 2.2;
      ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0.28, alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(2, w);
      ctx.beginPath();
      ctx.arc(c, c, r, a0, a1);
      ctx.stroke();
    }

    // 3. Bristled dry-brush tail hair streaks trailing from the Ensō opening
    const tailStart = startA + spanA * 0.82;
    const tailSpan = spanA * 0.25;
    for (let b = 0; b < 5; b++) {
      const radialOffset = (b - 2) * 0.0085;
      const bristleSteps = 22;
      for (let i = 0; i < bristleSteps; i++) {
        const t = i / bristleSteps;
        const a0 = tailStart + t * tailSpan;
        const a1 = a0 + tailSpan / bristleSteps + 0.015;
        const r = size * (0.405 + radialOffset + Math.sin(t * 6.0 + b) * 0.003);
        const alpha = (1.0 - t) * (b % 2 === 0 ? 0.78 : 0.48);
        ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0.05, alpha).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, (1.0 - t * 0.75) * 2.8);
        ctx.beginPath();
        ctx.arc(c, c, r, a0, a1);
        ctx.stroke();
      }
    }

    // 4. 4 subtle cardinal Kamon diamond ticks
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      const dist = size * 0.452;
      const dx = c + Math.cos(ang) * dist;
      const dy = c + Math.sin(ang) * dist;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(ang + Math.PI / 4);
      ctx.fillStyle = 'rgba(14, 11, 16, 0.92)';
      ctx.fillRect(-7.5, -7.5, 15, 15);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.restore();
    }
  } else {
    // Hover preview: lighter dashed calligraphic brush ring
    const dashCount = 10;
    const slotAngle = (Math.PI * 2) / dashCount;
    const dashSpan = slotAngle * 0.56;
    const segs = 12;

    ctx.lineCap = 'round';
    for (let d = 0; d < dashCount; d++) {
      const baseA = d * slotAngle;
      for (let i = 0; i < segs; i++) {
        const t = i / segs;
        const a0 = baseA + t * dashSpan;
        const a1 = a0 + dashSpan / segs + 0.018;
        const r = size * (0.405 + Math.sin(t * Math.PI + d) * 0.003);
        const taper = Math.sin(t * Math.PI);
        const w = size * (0.018 * taper + 0.008);

        ctx.strokeStyle = 'rgba(14, 11, 16, 0.65)';
        ctx.lineWidth = w + 3.0;
        ctx.beginPath();
        ctx.arc(c, c, r, a0, a1);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.55 + 0.4 * taper).toFixed(3)})`;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.arc(c, c, r, a0, a1);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates 4 hand-painted Japanese calligraphic corner brackets (「 」「 」)
 * framing selected buildings around their footprint perimeter.
 */
function createBuildingBracketsTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const arm = size * 0.145;
  const edge = size * 0.445;

  for (let k = 0; k < 4; k++) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate((k * Math.PI) / 2);

    // Dark sumi-e ink shadow stroke
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(14, 11, 16, 0.88)';
    ctx.lineWidth = 11.5;
    ctx.beginPath();
    ctx.moveTo(edge - arm, -edge);
    ctx.lineTo(edge, -edge);
    ctx.lineTo(edge, -edge + arm);
    ctx.stroke();

    // Luminous calligraphic brush bracket
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.98)';
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.moveTo(edge - arm, -edge);
    ctx.lineTo(edge, -edge);
    ctx.lineTo(edge, -edge + arm);
    ctx.stroke();

    // Corner kamon diamond flourish
    ctx.save();
    ctx.translate(edge + 2, -edge - 2);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(14, 11, 16, 0.92)';
    ctx.fillRect(-6, -6, 12, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
    ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
    ctx.restore();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp floating Japanese diamond / Kamon ink crest indicator
 * rendered above selected units so they stay readable behind trees & in dense melee.
 */
function createSelectionCrestTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(Math.PI / 4);

  // Outer sumi-e ink diamond border
  ctx.fillStyle = 'rgba(14, 11, 16, 0.95)';
  ctx.fillRect(-30, -30, 60, 60);

  // Luminous body (tinted by material.color)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
  ctx.fillRect(-22, -22, 44, 44);

  // Inner ink diamond + jewel center
  ctx.fillStyle = 'rgba(14, 11, 16, 0.88)';
  ctx.fillRect(-10, -10, 20, 20);
  ctx.fillStyle = 'rgba(255, 255, 255, 1.0)';
  ctx.fillRect(-5, -5, 10, 10);

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class WorldRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  private readonly japaneseBuildings = new JapaneseBuildings();
  public readonly scene: THREE.Scene;
  public readonly cameraController: CameraController;
  public readonly assetManager: AssetManager;
  public readonly vfx: VfxSystem;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  // ~55 deg realistic afternoon sun elevation -> compact natural shadows
  private readonly sunDirection = new THREE.Vector3(0.52, 0.82, 0.40).normalize();
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly nightLanternLights: THREE.PointLight[] = [];
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private skyDomeMesh: THREE.Mesh | null = null;
  private skyDomeGeo: THREE.SphereGeometry | null = null;
  private skyDomeMat: THREE.ShaderMaterial | null = null;
  private readonly skyUniforms = {
    uTime: { value: 0 },
    uDayTime: { value: 0.28 },
    uDawnWeight: { value: 0 },
    uSunsetWeight: { value: 0 },
    uNightWeight: { value: 0 },
    uKyokuPulse: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.52, 0.82, 0.40).normalize() },
    uKyokuDir: { value: new THREE.Vector3(-0.94, 0.078, -0.32).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.34, 0.145, -0.93).normalize() },
    uHorizonFogColor: { value: new THREE.Color(0xffe9c7) },
  };

  private dayTime = 0.28;
  private autoDayCycle = true;
  private lastTimePhase: TimeOfDayPhase | null = null;
  private kyokuPulseElapsed = -1;
  private kyokuPulseSide: 'dawn' | 'sunset' = 'sunset';
  private currentSunsetWeight = 0;
  private currentNightFactor = 0;
  private currentComicIntensity = 0;
  private readonly waterSkyColor = new THREE.Color(0x5292cc);
  private readonly fogColorTarget = new THREE.Color(0xffe9c7);
  private fogDensityTarget = 0.0016;

  private shadowMapRes = 1536;
  private lastShadowCamX = 1e9;
  private lastShadowCamZ = 1e9;
  private shadowTimeAccum = 0;
  private smoothRenderDt = 1 / 60;
  private lastShadowBuildingCount = -1;
  private quality: GraphicsQuality = 'high';
  private outlinesEnabled = true;
  private shadowsActive = true;

  private map: TerrainMapLike | null = null;
  private terrainRenderer: TerrainRenderer | null = null;
  private waterRenderer: WaterRenderer | null = null;

  private readonly unitsGroup = new THREE.Group();
  private readonly buildingsGroup = new THREE.Group();
  private readonly resourcesGroup = new THREE.Group();
  private readonly stumpsGroup = new THREE.Group();
  private readonly treasuresGroup = new THREE.Group();
  private readonly animalsGroup = new THREE.Group();
  private readonly decorGroup = new THREE.Group();
  private readonly fogDecorItems: Array<{ obj: THREE.Object3D; x: number; z: number }> = [];
  private readonly cranesGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();
  private readonly wallGhostGroup = new THREE.Group();
  private readonly wallGhostPool: Array<{
    group: THREE.Group;
    meshes: THREE.Mesh[];
    lastValid: boolean | null;
  }> = [];

  private readonly unitVisuals = new Map<number, UnitVisual>();
  private readonly runawayHorses: Array<{
    group: THREE.Group;
    mixer: THREE.AnimationMixer;
    x: number;
    z: number;
    vx: number;
    vz: number;
    yaw: number;
    age: number;
    maxAge: number;
    dustTimer: number;
  }> = [];
  private readonly tmpDevourHandPos = new THREE.Vector3();
  private readonly tmpDevourMouthPos = new THREE.Vector3();
  private readonly buildingVisuals = new Map<number, BuildingVisual>();
  private readonly animalVisuals = new Map<number, AnimalVisual>();
  private readonly treasureVisuals = new Map<number, TreasureShrineVisual>();
  private readonly resourceStumps = new Map<number, THREE.Group>();
  private readonly resourceHitShakes = new Map<
    number,
    { t: number; dur: number; isMine: boolean; dirAngle: number }
  >();
  private selectedAnimalId: number | null = null;
  private selectedResourceId: number | null = null;
  private hasVillagerSelected = false;
  private localTeam: TeamId = 0;

  // Exact tick interpolation (Solo/Host) & Snapshot Timeline Interpolation Buffer (MP Client)
  private lastLocalSimTick = -1;
  private lastRemoteTick = -1;
  private remoteClock = 0;
  private remoteClockInit = false;

  // Goddess Sunmo Protective Dome Shield over Edoia City + Floating Quest Beacons
  private sunmoShieldGroup: THREE.Group | null = null;
  private sunmoDomeMesh: THREE.Mesh | null = null;
  private sunmoRingMesh: THREE.Mesh | null = null;
  private questBeacons = new Map<string, { sprite: THREE.Sprite; mat: THREE.SpriteMaterial; glyph: string }>();
  private questGlyphTextures = new Map<string, THREE.CanvasTexture>();

  public setLocalTeam(team: TeamId): void {
    this.localTeam = team;
    (this.vfx as { setLocalTeam?: (t: TeamId) => void }).setLocalTeam?.(team);
  }

  public setSelectedAnimalId(id: number | null): void {
    this.selectedAnimalId = id;
  }

  public setSelectedResourceId(id: number | null): void {
    this.selectedResourceId = id;
  }

  public flashResourceHighlight(resourceId: number): void {
    this.resourceCommandFlashes.set(resourceId, RESOURCE_COMMAND_FLASH_DUR);
  }

  public flashBuildingHighlight(buildingId: number): void {
    this.buildingCommandFlashes.set(buildingId, BUILDING_COMMAND_FLASH_DUR);
  }
  private readonly resourceLastAmountRatio = new Map<number, number>();

  // Resource InstancedMesh 3x3 spatial chunk batches + falling tree pool
  private readonly resourceBatches = new Map<string, ResourceBatch>();
  private readonly resourceSlots = new Map<number, ResourceSlot>();
  private resourceLayoutKey = '';
  private readonly fallingTreePool: FallingTreeVisual[] = [];
  private readonly fallingTreeActive = new Map<number, FallingTreeVisual>();

  // Resource target highlighting (hover, right-click flash, active villager gather target)
  private readonly resourceHighlightGroup = new THREE.Group();
  private readonly resourceHighlightPool: ResourceHighlightVisual[] = [];
  private readonly resourceOuterRingGeo: THREE.RingGeometry;
  private readonly resourceBeaconGeo: THREE.CylinderGeometry;
  private readonly resourceBeaconTex: THREE.CanvasTexture;
  private readonly resourceCommandFlashes = new Map<number, number>();
  private readonly buildingCommandFlashes = new Map<number, number>();
  private readonly activeVillagerResourceIds = new Set<number>();
  private readonly snapshotSelectedResourceIds = new Set<number>();
  private readonly highlightedResourceIds = new Set<number>();
  private readonly desiredResourceHighlights = new Set<number>();
  private readonly resourceRingAssignedIds = new Set<number>();

  // FoliageDecor 3x3 Spatial-Culled InstancedMesh Chunks + Landmarks
  private readonly grassChunks: FoliageChunkEntry[] = [];
  private readonly flowersChunks: FoliageChunkEntry[] = [];
  private readonly reedsChunks: FoliageChunkEntry[] = [];
  private readonly pebblesChunks: FoliageChunkEntry[] = [];
  private readonly decorDisposables: Array<{ dispose: () => void }> = [];

  // 240 Drifting Pink Sakura Petals (1 InstancedMesh draw call)
  private readonly sakuraPetalGeo: THREE.BufferGeometry;
  private readonly sakuraPetalMat: THREE.MeshBasicMaterial;
  private readonly sakuraPetalMesh: THREE.InstancedMesh;
  private readonly sakuraPetals: SakuraPetalSlot[] = [];

  // 220 GPU-driven Luminous Kagura Spirit Fireflies (蛍, 1 InstancedMesh draw call, zero CPU updates)
  private fireflyMesh: THREE.InstancedMesh | null = null;
  private fireflyMat: THREE.ShaderMaterial | null = null;
  private readonly uFireflyTime = { value: 0 };
  private readonly uFireflyNightGlow = { value: 0 };

  // 3D Color-Coded Shift-Queue Waypoint Ribbons (zero-GC pooled LineSegments + diamond InstancedMesh)
  private readonly waypointRibbonGroup = new THREE.Group();
  private readonly ribbonPosBuffer = new Float32Array(MAX_RIBBON_SEGMENTS * 2 * 3);
  private readonly ribbonColBuffer = new Float32Array(MAX_RIBBON_SEGMENTS * 2 * 3);
  private readonly ribbonLineGeo: THREE.BufferGeometry;
  private readonly ribbonLineMat: THREE.LineBasicMaterial;
  private readonly ribbonLines: THREE.LineSegments;
  private readonly ribbonNodeGeo: THREE.OctahedronGeometry;
  private readonly ribbonNodeMat: THREE.MeshBasicMaterial;
  private readonly ribbonNodesMesh: THREE.InstancedMesh;

  // Shared status overlay & unit accessory geometries/materials (disposed once in dispose())
  private readonly sharedCraterGeo = new THREE.CircleGeometry(0.85, 18);
  private readonly sharedCraterRimGeo = new THREE.RingGeometry(0.68, 0.9, 18);
  private readonly sharedCraterMat = new THREE.MeshBasicMaterial({
    color: 0x2e1e12,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  private readonly sharedCraterRimMat = new THREE.MeshBasicMaterial({
    color: 0xa66b3c,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  private readonly sharedDemonCraterMat = new THREE.MeshBasicMaterial({
    color: 0x260806,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  private readonly sharedDemonCraterRimMat = new THREE.MeshBasicMaterial({
    color: 0xff4410,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  private readonly sharedPossessedRingOuterGeo = new THREE.TorusGeometry(0.46, 0.046, 8, 24);
  private readonly sharedPossessedRingInnerGeo = new THREE.TorusGeometry(0.34, 0.032, 8, 24);
  private readonly sharedPossessedWispGeo = new THREE.SphereGeometry(0.085, 8, 6);
  private readonly sharedPossessedOuterMat = new THREE.MeshBasicMaterial({
    color: 0x160518,
    transparent: true,
    opacity: 0.92,
  });
  private readonly sharedPossessedInnerMat = new THREE.MeshBasicMaterial({
    color: 0xff1e44,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly sharedPossessedWispMat = new THREE.MeshBasicMaterial({
    color: 0xff2854,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly sharedPossessedWispVioletMat = new THREE.MeshBasicMaterial({
    color: 0xa228ff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly sharedRegenOrbGeo = new THREE.SphereGeometry(0.15, 10, 8);
  private readonly sharedRegenGlowGeo = new THREE.SphereGeometry(0.24, 10, 8);
  private readonly sharedRegenRayLongGeo = new THREE.ConeGeometry(0.048, 0.16, 4);
  private readonly sharedRegenRayShortGeo = new THREE.ConeGeometry(0.036, 0.11, 4);
  private readonly sharedRegenOrbMat = new THREE.MeshBasicMaterial({ color: 0xffdf42 });
  private readonly sharedRegenGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffb824,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly sharedRegenRayFillMat = new THREE.MeshBasicMaterial({ color: 0xff9e14 });
  private readonly sharedRegenRayInkMat = new THREE.MeshBasicMaterial({
    color: 0x160c06,
    side: THREE.BackSide,
  });
  private readonly sharedInvulnDomeGeo = new THREE.SphereGeometry(1, 14, 10);
  private readonly sharedInvulnDomeMat = new THREE.MeshBasicMaterial({
    color: 0xffdf62,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly sharedTranscendenceOuterGeo = new THREE.RingGeometry(11.15, 11.55, 48);
  private readonly sharedTranscendenceInnerGeo = new THREE.CircleGeometry(11.35, 40);
  private readonly sharedTranscendenceOuterMat = new THREE.MeshBasicMaterial({
    color: 0xffe466,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  private readonly sharedTranscendenceInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffc838,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  private readonly sharedCurseOrbGeo = new THREE.SphereGeometry(0.18, 10, 8);
  private readonly sharedCurseRimGeo = new THREE.TorusGeometry(0.24, 0.032, 6, 16);
  private readonly sharedCurseOrbMat = new THREE.MeshBasicMaterial({ color: 0x160726 });
  private readonly sharedCurseRimMat = new THREE.MeshBasicMaterial({
    color: 0xb642ff,
    transparent: true,
    opacity: 0.92,
  });
  private readonly sharedSolarRingGeo = new THREE.RingGeometry(0.76, 1.0, 24);
  private readonly sharedSolarRingMat = new THREE.MeshBasicMaterial({
    color: 0xffb824,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  private readonly sharedDemonHornGeo = new THREE.ConeGeometry(0.068, 0.42, 7);
  private readonly sharedDemonEyeGeo = new THREE.SphereGeometry(0.036, 7, 6);
  private readonly sharedDemonFireAuraGeo = new THREE.RingGeometry(0.46, 0.72, 24);
  private readonly sharedDemonHornMat = new THREE.MeshStandardMaterial({
    color: 0x1a0808,
    emissive: 0xc81c0c,
    emissiveIntensity: 0.9,
    roughness: 0.3,
    metalness: 0.5,
  });
  private readonly sharedDemonEyeMat = new THREE.MeshBasicMaterial({ color: 0xff5a18 });
  private readonly sharedDemonFireAuraMat = new THREE.MeshBasicMaterial({
    color: 0xff3b0e,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  private readonly sharedOzutsuBeamGeo = new THREE.BoxGeometry(0.11, 0.11, 2.35);
  private readonly sharedOzutsuCrossBarGeo = new THREE.BoxGeometry(2.05, 0.1, 0.11);
  private readonly sharedOzutsuBeamMat = new THREE.MeshStandardMaterial({
    color: 0x5c3c22,
    roughness: 0.85,
  });
  private readonly sharedTerracottaFlareGeo = new THREE.SphereGeometry(0.036, 8, 6);
  private readonly sharedTerracottaFlareMat = new THREE.MeshBasicMaterial({
    color: 0xffd244,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Ground contact AO shadows (1 InstancedMesh draw call)
  private readonly contactShadowGeo: THREE.PlaneGeometry;
  private readonly contactShadowTex: THREE.CanvasTexture;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly contactShadowMesh: THREE.InstancedMesh;

  // Celestial Brush targeting ensō ring
  private readonly brushTargetGroup = new THREE.Group();
  private readonly brushTargetMesh: THREE.Mesh;
  private readonly brushTargetMat: THREE.MeshBasicMaterial;
  private readonly brushTargetTex: THREE.CanvasTexture;
  private activeBrushTarget: BrushPowerId | null = null;

  // Hero Skill 3D Range Ring + Ground AoE / Skillshot Projection Preview (zero GC per frame)
  private readonly heroSkillPreviewGroup = new THREE.Group();
  private readonly skillRangeGroup = new THREE.Group();
  private readonly skillRangeRingMesh: THREE.Mesh;
  private readonly skillRangeRingMat: THREE.MeshBasicMaterial;
  private readonly skillRangeFillMesh: THREE.Mesh;
  private readonly skillRangeFillMat: THREE.MeshBasicMaterial;
  private readonly skillAoeGroup = new THREE.Group();
  private readonly skillAoeRingMesh: THREE.Mesh;
  private readonly skillAoeRingMat: THREE.MeshBasicMaterial;
  private readonly skillAoeFillMesh: THREE.Mesh;
  private readonly skillAoeFillMat: THREE.MeshBasicMaterial;
  private readonly skillAoeInnerMesh: THREE.Mesh;
  private readonly skillAoeInnerMat: THREE.MeshBasicMaterial;
  private readonly skillLineGroup = new THREE.Group();
  private readonly skillLineStripMesh: THREE.Mesh;
  private readonly skillLineStripMat: THREE.MeshBasicMaterial;
  private readonly skillLineEdgeL: THREE.Mesh;
  private readonly skillLineEdgeR: THREE.Mesh;
  private readonly skillLineEdgeMat: THREE.MeshBasicMaterial;
  private readonly skillLineArrowMesh: THREE.Mesh;
  private readonly skillLineArrowMat: THREE.MeshBasicMaterial;
  private heroSkillPreviewActive = false;
  private heroSkillPreviewBaseAoe = 1;

  // 8 gliding white Japanese red-crowned cranes (鶴)
  private readonly cranes: ValleyCrane[] = [];
  private readonly craneDisposables: Array<{ dispose: () => void }> = [];

  // Shared pre-allocated ghost materials (prevents per-building WebGL shader compile freezes)
  private readonly sharedGhostMatOk = new THREE.MeshLambertMaterial({
    color: 0x38d968,
    emissive: 0x1e7a38,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  private readonly sharedGhostMatBad = new THREE.MeshLambertMaterial({
    color: 0xe5484d,
    emissive: 0x821e22,
    emissiveIntensity: 0.48,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  private readonly sharedGhostRingMatOk = new THREE.MeshBasicMaterial({
    color: 0x38d968,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  private readonly sharedGhostRingMatBad = new THREE.MeshBasicMaterial({
    color: 0xe5484d,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  private ghostCache = new Map<
    string,
    { root: THREE.Object3D; ring: THREE.Mesh; meshes: THREE.Mesh[]; lastValid: boolean | null }
  >();
  private activeGhostKey: string | null = null;

  // Shared UI/indicator geometries & calligraphic selection textures
  private readonly hpBgGeo = new THREE.PlaneGeometry(1.15, 0.14);
  private readonly hpFillGeo = new THREE.PlaneGeometry(1.08, 0.085);
  private readonly hpBgMat = new THREE.MeshBasicMaterial({
    color: 0x161419,
    depthTest: false,
    depthWrite: false,
  });
  private readonly ensoPlaneGeo = new THREE.PlaneGeometry(2.3, 2.3);
  private readonly crestGeo = new THREE.PlaneGeometry(0.46, 0.46);
  private readonly selectedEnsoTex: THREE.CanvasTexture;
  private readonly hoverEnsoTex: THREE.CanvasTexture;
  private readonly buildingBracketsTex: THREE.CanvasTexture;
  private readonly selectionCrestTex: THREE.CanvasTexture;

  // GPU Instanced World-Space Unit Overlays (4 shared draw calls for up to 512 units)
  private readonly unitSelRingMat: THREE.MeshBasicMaterial;
  private readonly unitSelRingInstanced: THREE.InstancedMesh;
  private readonly unitSelCrestMat: THREE.MeshBasicMaterial;
  private readonly unitSelCrestInstanced: THREE.InstancedMesh;
  private readonly unitHpBgInstanced: THREE.InstancedMesh;
  private readonly unitHpFillMat: THREE.MeshBasicMaterial;
  private readonly unitHpFillInstanced: THREE.InstancedMesh;

  // BAR Custom Drag-Line 3D Formation Preview (zero-GC pre-allocated buffers)
  private readonly formationPreviewGroup = new THREE.Group();
  private readonly formationLineBuffer = new Float32Array(MAX_FORMATION_LINE_POINTS * 3);
  private readonly formationLineGeo: THREE.BufferGeometry;
  private readonly formationLineMat: THREE.LineBasicMaterial;
  private readonly formationLine: THREE.Line;
  private readonly formationSlotGeo: THREE.RingGeometry;
  private readonly formationSlotMat: THREE.MeshBasicMaterial;
  private readonly formationSlotMesh: THREE.InstancedMesh;

  // 3D Contestable Torii Sacred Sites
  private readonly sacredSitesGroup = new THREE.Group();
  private readonly sacredSiteVisuals = new Map<number, SacredSiteVisual>();
  private readonly seenSacredSiteIds = new Set<number>();

  private hoveredTarget: HoverTarget | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly fallbackPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // Zero-GC scratch buffers
  private readonly frustum = new THREE.Frustum();
  private readonly projScreenMatrix = new THREE.Matrix4();
  private readonly cullSphere = new THREE.Sphere();
  private readonly tmpVec3 = new THREE.Vector3();
  private readonly tmpVec3B = new THREE.Vector3();
  private readonly tmpVec3C = new THREE.Vector3();
  private readonly tmpVec3D = new THREE.Vector3();
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpMat4B = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private readonly zeroScaleMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  private readonly seenUnitIds = new Set<number>();
  private readonly unitById = new Map<number, UnitEntity>();
  private readonly seenBuildingIds = new Set<number>();
  private readonly seenAnimalIds = new Set<number>();
  private readonly seenFallingIds = new Set<number>();
  private readonly seenTreasureIds = new Set<number>();

  private readonly uFoliageTime = { value: 0 };
  private readonly uFoliageFogMap = { value: null as unknown as THREE.DataTexture };
  private readonly uFoliageWorldSize = { value: 300 };
  private readonly uFoliageWorldHalf = { value: 150 };

  private elapsedSeconds = 0;
  private frameCounter = 0;
  private cachedGpuName = '';
  private lastResourceFogVersion = -1;
  private lastDecorFogVersion = -1;

  constructor(canvas: HTMLCanvasElement, assetManager: AssetManager) {
    this.assetManager = assetManager;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
      preserveDrawingBuffer: false,
    });
    this.initGpuName();
    this.assetManager.setMaxAnisotropy(
      Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
    );
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(
      canvas.clientWidth || window.innerWidth,
      canvas.clientHeight || window.innerHeight,
      false,
    );
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.scene = new THREE.Scene();
    // Warm sunlit golden-sky mist — keeps foreground & mid-ground 100% saturated and crisp!
    this.scene.background = new THREE.Color(0xffe9c7);
    this.scene.fog = new THREE.FogExp2(0xffe9c7, 0.0016);

    this.buildGoldenHourEnvironment();
    this.buildUkiyoESkyBackdrop();

    // Vibrant sunlit DirectionalLight (comic-book warmth & crisp shadows)
    this.sunLight = new THREE.DirectionalLight(0xffebb0, 3.15);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.shadowMapRes, this.shadowMapRes);
    this.sunLight.shadow.camera.left = -SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.right = SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.top = SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.bottom = -SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 150;
    this.sunLight.shadow.radius = 2.6;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.032;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Soft atmospheric sky-bounce fill light opposite the sun for natural 3-point depth
    this.fillLight = new THREE.DirectionalLight(0x9bc4f0, 0.48);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);

    // Vibrant cerulean sky / spring meadow HemisphereLight for juicy comic-book bounce
    this.hemiLight = new THREE.HemisphereLight(0x78c6ff, 0x467838, 1.18);
    this.scene.add(this.hemiLight);

    // 3 lightweight pooled PointLights kept always visible (intensity=0 by day) to prevent 117ms shader-recompile hitches at sunset!
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(0xff9b42, 0, 26, 1.5);
      pl.visible = true;
      pl.castShadow = false;
      this.nightLanternLights.push(pl);
      this.scene.add(pl);
    }

    this.cameraController = new CameraController({ canvas });
    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);

    this.vfx = new VfxSystem(
      (x, z) => (this.map ? this.map.sampleHeight(x, z) : 0),
      (intensity) => this.cameraController.addShake(intensity),
    );

    this.ensoPlaneGeo.rotateX(-Math.PI / 2);
    this.selectedEnsoTex = createCalligraphicEnsoTexture('selected');
    this.hoverEnsoTex = createCalligraphicEnsoTexture('hover');
    this.buildingBracketsTex = createBuildingBracketsTexture();
    this.selectionCrestTex = createSelectionCrestTexture();

    // Ground Contact AO Shadow InstancedMesh (1 draw call for all units & animals)
    this.contactShadowGeo = new THREE.PlaneGeometry(2, 2);
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowTex = this.createContactShadowTexture();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.contactShadowMesh = new THREE.InstancedMesh(
      this.contactShadowGeo,
      this.contactShadowMat,
      MAX_CONTACT_SHADOWS,
    );
    this.contactShadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.contactShadowMesh.castShadow = false;
    this.contactShadowMesh.receiveShadow = false;
    this.contactShadowMesh.frustumCulled = false;
    this.contactShadowMesh.renderOrder = 2;
    this.contactShadowMesh.count = 0;

    // 240 Drifting Pink Sakura Petals (1 InstancedMesh draw call)
    this.sakuraPetalGeo = this.createSakuraPetalGeometry();
    this.sakuraPetalMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.sakuraPetalMesh = new THREE.InstancedMesh(
      this.sakuraPetalGeo,
      this.sakuraPetalMat,
      SAKURA_PETAL_COUNT,
    );
    this.sakuraPetalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sakuraPetalMesh.castShadow = false;
    this.sakuraPetalMesh.receiveShadow = false;
    this.sakuraPetalMesh.frustumCulled = false;
    this.sakuraPetalMesh.renderOrder = 5;
    this.initSakuraPetals();

    // Celestial Brush Targeting Ensō Ring
    this.brushTargetTex = createPaintedEnsoRingTexture();
    const brushGeo = new THREE.PlaneGeometry(2, 2);
    brushGeo.rotateX(-Math.PI / 2);
    this.brushTargetMat = new THREE.MeshBasicMaterial({
      map: this.brushTargetTex,
      color: 0xffe066,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.brushTargetMesh = new THREE.Mesh(brushGeo, this.brushTargetMat);
    this.brushTargetMesh.castShadow = false;
    this.brushTargetMesh.receiveShadow = false;
    this.brushTargetGroup.add(this.brushTargetMesh);
    this.brushTargetGroup.visible = false;
    this.brushTargetGroup.renderOrder = 6;

    // Hero Skill 3D Range Ring + Ground Projection Preview (zero GC per frame)
    const skillRangeTex = createSkillRangeRingTexture();
    const skillRangePlane = new THREE.PlaneGeometry(2, 2);
    skillRangePlane.rotateX(-Math.PI / 2);
    this.skillRangeRingMat = new THREE.MeshBasicMaterial({
      map: skillRangeTex,
      color: 0xffd848,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.skillRangeRingMesh = new THREE.Mesh(skillRangePlane, this.skillRangeRingMat);
    this.skillRangeRingMesh.renderOrder = 7;
    this.skillRangeRingMesh.raycast = NOOP_INDICATOR_RAYCAST;

    const skillRangeFillGeo = new THREE.CircleGeometry(1, 56);
    skillRangeFillGeo.rotateX(-Math.PI / 2);
    this.skillRangeFillMat = new THREE.MeshBasicMaterial({
      color: 0xffd848,
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.skillRangeFillMesh = new THREE.Mesh(skillRangeFillGeo, this.skillRangeFillMat);
    this.skillRangeFillMesh.position.y = -0.01;
    this.skillRangeFillMesh.renderOrder = 6;
    this.skillRangeFillMesh.raycast = NOOP_INDICATOR_RAYCAST;
    this.skillRangeGroup.add(this.skillRangeFillMesh, this.skillRangeRingMesh);

    const skillAoeRingGeo = new THREE.RingGeometry(0.89, 1.0, 48);
    skillAoeRingGeo.rotateX(-Math.PI / 2);
    this.skillAoeRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd848,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.skillAoeRingMesh = new THREE.Mesh(skillAoeRingGeo, this.skillAoeRingMat);
    this.skillAoeRingMesh.renderOrder = 8;
    this.skillAoeRingMesh.raycast = NOOP_INDICATOR_RAYCAST;

    const skillAoeFillGeo = new THREE.CircleGeometry(0.95, 48);
    skillAoeFillGeo.rotateX(-Math.PI / 2);
    this.skillAoeFillMat = new THREE.MeshBasicMaterial({
      color: 0xffd848,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.skillAoeFillMesh = new THREE.Mesh(skillAoeFillGeo, this.skillAoeFillMat);
    this.skillAoeFillMesh.position.y = -0.01;
    this.skillAoeFillMesh.renderOrder = 7;
    this.skillAoeFillMesh.raycast = NOOP_INDICATOR_RAYCAST;

    const skillAoeInnerGeo = new THREE.RingGeometry(0.24, 0.34, 28);
    skillAoeInnerGeo.rotateX(-Math.PI / 2);
    this.skillAoeInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.skillAoeInnerMesh = new THREE.Mesh(skillAoeInnerGeo, this.skillAoeInnerMat);
    this.skillAoeInnerMesh.position.y = 0.01;
    this.skillAoeInnerMesh.renderOrder = 8;
    this.skillAoeInnerMesh.raycast = NOOP_INDICATOR_RAYCAST;
    this.skillAoeGroup.add(this.skillAoeFillMesh, this.skillAoeRingMesh, this.skillAoeInnerMesh);

    const skillLineStripGeo = new THREE.PlaneGeometry(1, 1);
    skillLineStripGeo.rotateX(-Math.PI / 2);
    skillLineStripGeo.translate(0, 0, 0.5);
    this.skillLineStripMat = new THREE.MeshBasicMaterial({
      color: 0xff5218,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.skillLineStripMesh = new THREE.Mesh(skillLineStripGeo, this.skillLineStripMat);
    this.skillLineStripMesh.renderOrder = 7;
    this.skillLineStripMesh.raycast = NOOP_INDICATOR_RAYCAST;

    const skillLineEdgeGeo = new THREE.PlaneGeometry(0.12, 1);
    skillLineEdgeGeo.rotateX(-Math.PI / 2);
    skillLineEdgeGeo.translate(0, 0, 0.5);
    this.skillLineEdgeMat = new THREE.MeshBasicMaterial({
      color: 0xff8a3d,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.skillLineEdgeL = new THREE.Mesh(skillLineEdgeGeo, this.skillLineEdgeMat);
    this.skillLineEdgeL.position.y = 0.01;
    this.skillLineEdgeL.renderOrder = 8;
    this.skillLineEdgeL.raycast = NOOP_INDICATOR_RAYCAST;
    this.skillLineEdgeR = new THREE.Mesh(skillLineEdgeGeo, this.skillLineEdgeMat);
    this.skillLineEdgeR.position.y = 0.01;
    this.skillLineEdgeR.renderOrder = 8;
    this.skillLineEdgeR.raycast = NOOP_INDICATOR_RAYCAST;

    const arrowGeo = new THREE.BufferGeometry();
    arrowGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-0.68, 0.02, -0.55, 0.68, 0.02, -0.55, 0, 0.02, 0.45], 3),
    );
    this.skillLineArrowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.skillLineArrowMesh = new THREE.Mesh(arrowGeo, this.skillLineArrowMat);
    this.skillLineArrowMesh.renderOrder = 8;
    this.skillLineArrowMesh.raycast = NOOP_INDICATOR_RAYCAST;

    this.skillLineGroup.add(
      this.skillLineStripMesh,
      this.skillLineEdgeL,
      this.skillLineEdgeR,
      this.skillLineArrowMesh,
    );
    this.heroSkillPreviewGroup.add(this.skillRangeGroup, this.skillLineGroup, this.skillAoeGroup);
    this.heroSkillPreviewGroup.visible = false;
    this.heroSkillPreviewGroup.renderOrder = 7;

    this.buildJapaneseCranes();

    // Pooled calligraphic Ensō ground rings + soft spirit aura beacons for targeted resources
    this.resourceOuterRingGeo = new THREE.RingGeometry(0.94, 1.09, 40);
    this.resourceOuterRingGeo.rotateX(-Math.PI / 2);
    this.resourceBeaconGeo = new THREE.CylinderGeometry(0.76, 0.92, 2.3, 24, 1, true);
    this.resourceBeaconGeo.translate(0, 1.15, 0);
    this.resourceBeaconTex = createResourceBeaconTexture();

    for (let i = 0; i < RESOURCE_HIGHLIGHT_POOL_SIZE; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const innerMat = new THREE.MeshBasicMaterial({
        map: this.selectedEnsoTex,
        color: 0xffe46b,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const innerRing = new THREE.Mesh(this.ensoPlaneGeo, innerMat);
      innerRing.renderOrder = 3;
      innerRing.castShadow = false;
      innerRing.receiveShadow = false;
      innerRing.raycast = NOOP_INDICATOR_RAYCAST;

      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xffe878,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const outerRing = new THREE.Mesh(this.resourceOuterRingGeo, outerMat);
      outerRing.position.y = 0.02;
      outerRing.renderOrder = 4;
      outerRing.castShadow = false;
      outerRing.receiveShadow = false;
      outerRing.raycast = NOOP_INDICATOR_RAYCAST;

      const beaconMat = new THREE.MeshBasicMaterial({
        map: this.resourceBeaconTex,
        color: 0xffe46b,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const beacon = new THREE.Mesh(this.resourceBeaconGeo, beaconMat);
      beacon.renderOrder = 5;
      beacon.castShadow = false;
      beacon.receiveShadow = false;
      beacon.raycast = NOOP_INDICATOR_RAYCAST;

      group.add(innerRing, outerRing, beacon);
      this.resourceHighlightGroup.add(group);
      this.resourceHighlightPool.push({
        group,
        innerRing,
        innerMat,
        outerRing,
        outerMat,
        beacon,
        beaconMat,
      });
    }

    // 3D Color-Coded Shift-Queue Waypoint Ribbons (zero-GC pooled LineSegments + diamond InstancedMesh)
    this.ribbonLineGeo = new THREE.BufferGeometry();
    const ribbonPosAttr = new THREE.BufferAttribute(this.ribbonPosBuffer, 3);
    ribbonPosAttr.setUsage(THREE.DynamicDrawUsage);
    const ribbonColAttr = new THREE.BufferAttribute(this.ribbonColBuffer, 3);
    ribbonColAttr.setUsage(THREE.DynamicDrawUsage);
    this.ribbonLineGeo.setAttribute('position', ribbonPosAttr);
    this.ribbonLineGeo.setAttribute('color', ribbonColAttr);
    this.ribbonLineGeo.setDrawRange(0, 0);

    this.ribbonLineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.ribbonLines = new THREE.LineSegments(this.ribbonLineGeo, this.ribbonLineMat);
    this.ribbonLines.frustumCulled = false;
    this.ribbonLines.renderOrder = 6;
    this.ribbonLines.raycast = NOOP_INDICATOR_RAYCAST;

    this.ribbonNodeGeo = new THREE.OctahedronGeometry(0.24, 0);
    this.ribbonNodeGeo.scale(1.0, 0.72, 1.0);
    this.ribbonNodeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ribbonNodesMesh = new THREE.InstancedMesh(
      this.ribbonNodeGeo,
      this.ribbonNodeMat,
      MAX_RIBBON_NODES,
    );
    this.ribbonNodesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ribbonNodesMesh.setColorAt(0, this.tmpColor.setHex(0x38e58d));
    if (this.ribbonNodesMesh.instanceColor) {
      this.ribbonNodesMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.ribbonNodesMesh.instanceColor.needsUpdate = true;
    }
    this.ribbonNodesMesh.castShadow = false;
    this.ribbonNodesMesh.receiveShadow = false;
    this.ribbonNodesMesh.frustumCulled = false;
    this.ribbonNodesMesh.renderOrder = 6;
    this.ribbonNodesMesh.raycast = NOOP_INDICATOR_RAYCAST;
    this.ribbonNodesMesh.count = 0;

    this.waypointRibbonGroup.add(this.ribbonLines, this.ribbonNodesMesh);
    this.waypointRibbonGroup.visible = false;
    this.waypointRibbonGroup.renderOrder = 6;

    // GPU Instanced World-Space Unit Overlays (4 shared batches)
    this.unitSelRingMat = new THREE.MeshBasicMaterial({
      map: this.selectedEnsoTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      color: 0xffffff,
    });
    this.unitSelRingInstanced = new THREE.InstancedMesh(
      this.ensoPlaneGeo,
      this.unitSelRingMat,
      MAX_UNIT_OVERLAYS,
    );
    this.unitSelRingInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.unitSelRingInstanced.setColorAt(0, this.tmpColor.setHex(0xffe266));
    if (this.unitSelRingInstanced.instanceColor) {
      this.unitSelRingInstanced.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.unitSelRingInstanced.instanceColor.needsUpdate = true;
    }
    this.unitSelRingInstanced.castShadow = false;
    this.unitSelRingInstanced.receiveShadow = false;
    this.unitSelRingInstanced.frustumCulled = false;
    this.unitSelRingInstanced.renderOrder = 5;
    this.unitSelRingInstanced.raycast = NOOP_INDICATOR_RAYCAST;
    this.unitSelRingInstanced.count = 0;

    this.unitSelCrestMat = new THREE.MeshBasicMaterial({
      map: this.selectionCrestTex,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      color: 0xffffff,
    });
    this.unitSelCrestInstanced = new THREE.InstancedMesh(
      this.crestGeo,
      this.unitSelCrestMat,
      MAX_UNIT_OVERLAYS,
    );
    this.unitSelCrestInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.unitSelCrestInstanced.setColorAt(0, this.tmpColor.setHex(0xffdf59));
    if (this.unitSelCrestInstanced.instanceColor) {
      this.unitSelCrestInstanced.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.unitSelCrestInstanced.instanceColor.needsUpdate = true;
    }
    this.unitSelCrestInstanced.castShadow = false;
    this.unitSelCrestInstanced.receiveShadow = false;
    this.unitSelCrestInstanced.frustumCulled = false;
    this.unitSelCrestInstanced.renderOrder = 7;
    this.unitSelCrestInstanced.raycast = NOOP_INDICATOR_RAYCAST;
    this.unitSelCrestInstanced.count = 0;

    this.unitHpBgInstanced = new THREE.InstancedMesh(
      this.hpBgGeo,
      this.hpBgMat,
      MAX_UNIT_OVERLAYS,
    );
    this.unitHpBgInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.unitHpBgInstanced.castShadow = false;
    this.unitHpBgInstanced.receiveShadow = false;
    this.unitHpBgInstanced.frustumCulled = false;
    this.unitHpBgInstanced.renderOrder = 6;
    this.unitHpBgInstanced.raycast = NOOP_INDICATOR_RAYCAST;
    this.unitHpBgInstanced.count = 0;

    this.unitHpFillMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.97,
    });
    this.unitHpFillInstanced = new THREE.InstancedMesh(
      this.hpFillGeo,
      this.unitHpFillMat,
      MAX_UNIT_OVERLAYS,
    );
    this.unitHpFillInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.unitHpFillInstanced.setColorAt(0, this.tmpColor.setHex(0x4ee875));
    if (this.unitHpFillInstanced.instanceColor) {
      this.unitHpFillInstanced.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.unitHpFillInstanced.instanceColor.needsUpdate = true;
    }
    this.unitHpFillInstanced.castShadow = false;
    this.unitHpFillInstanced.receiveShadow = false;
    this.unitHpFillInstanced.frustumCulled = false;
    this.unitHpFillInstanced.renderOrder = 7;
    this.unitHpFillInstanced.raycast = NOOP_INDICATOR_RAYCAST;
    this.unitHpFillInstanced.count = 0;

    // BAR Custom Drag-Line 3D Formation Preview
    this.formationLineGeo = new THREE.BufferGeometry();
    const formationPosAttr = new THREE.BufferAttribute(this.formationLineBuffer, 3);
    formationPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.formationLineGeo.setAttribute('position', formationPosAttr);
    this.formationLineGeo.setDrawRange(0, 0);

    this.formationLineMat = new THREE.LineBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.formationLine = new THREE.Line(this.formationLineGeo, this.formationLineMat);
    this.formationLine.frustumCulled = false;
    this.formationLine.renderOrder = 7;
    this.formationLine.raycast = NOOP_INDICATOR_RAYCAST;

    this.formationSlotGeo = new THREE.RingGeometry(0.42, 0.62, 20);
    this.formationSlotGeo.rotateX(-Math.PI / 2);
    this.formationSlotMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.formationSlotMesh = new THREE.InstancedMesh(
      this.formationSlotGeo,
      this.formationSlotMat,
      MAX_FORMATION_SLOTS,
    );
    this.formationSlotMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.formationSlotMesh.setColorAt(0, this.tmpColor.setHex(0x52f2a0));
    if (this.formationSlotMesh.instanceColor) {
      this.formationSlotMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.formationSlotMesh.instanceColor.needsUpdate = true;
    }
    this.formationSlotMesh.castShadow = false;
    this.formationSlotMesh.receiveShadow = false;
    this.formationSlotMesh.frustumCulled = false;
    this.formationSlotMesh.renderOrder = 7;
    this.formationSlotMesh.raycast = NOOP_INDICATOR_RAYCAST;
    this.formationSlotMesh.count = 0;

    this.formationPreviewGroup.add(this.formationLine, this.formationSlotMesh);
    this.formationPreviewGroup.visible = false;
    this.formationPreviewGroup.renderOrder = 7;
    this.formationPreviewGroup.raycast = NOOP_INDICATOR_RAYCAST;

    this.ghostGroup.visible = false;
    this.wallGhostGroup.visible = false;
    this.scene.add(
      this.decorGroup,
      this.sacredSitesGroup,
      this.contactShadowMesh,
      this.unitsGroup,
      this.unitSelRingInstanced,
      this.unitHpBgInstanced,
      this.unitHpFillInstanced,
      this.unitSelCrestInstanced,
      this.buildingsGroup,
      this.resourcesGroup,
      this.resourceHighlightGroup,
      this.stumpsGroup,
      this.treasuresGroup,
      this.animalsGroup,
      this.cranesGroup,
      this.sakuraPetalMesh,
      this.vfx.group,
      this.waypointRibbonGroup,
      this.formationPreviewGroup,
      this.brushTargetGroup,
      this.heroSkillPreviewGroup,
      this.ghostGroup,
      this.wallGhostGroup,
    );

    this.updateDayNightCycle(0);
  }

  public detectRecommendedQuality(): GraphicsQuality {
    const gpu = (this.cachedGpuName || '').toLowerCase();
    const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 4;
    const memGb =
      typeof navigator !== 'undefined'
        ? ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8)
        : 8;

    // Software WebGL renderers or ultra-constrained hardware -> potato immediately
    if (/swiftshader|llvmpipe|software|basic render|microsoft basic/.test(gpu) || memGb <= 2 || cores <= 2) {
      return 'potato';
    }
    // Older Intel HD / UHD / mobile GPUs / 4-core laptops -> start on low or medium for smooth 60 FPS
    if (
      /intel.*hd graphics|uhd graphics 6[012]|mali-g5|mali-t|adreno [345]|powervr/.test(gpu) ||
      memGb <= 4
    ) {
      return 'low';
    }
    if (
      /intel|iris|uhd|radeon\(tm\) graphics|vega [3678]|apple gpu|mali|adreno|angle/.test(gpu) &&
      !/rtx|gtx|rx [56789]|radeon pro|arc|apple m[1234]/.test(gpu)
    ) {
      return 'medium';
    }
    if (cores <= 4) {
      return 'medium';
    }
    return 'high';
  }

  public getQuality(): GraphicsQuality {
    return this.quality;
  }

  public setQuality(level: GraphicsQuality, force = false): void {
    this.quality = level;
    const dpr = window.devicePixelRatio || 1;
    const maxDpr =
      level === 'high' ? 1.5 : level === 'medium' ? 1.15 : level === 'low' ? 0.95 : 0.72;
    const targetDpr = Math.min(dpr, maxDpr);
    if (Math.abs(targetDpr - this.renderer.getPixelRatio()) > 0.015) {
      const w = this.renderer.domElement.clientWidth || window.innerWidth;
      const h = this.renderer.domElement.clientHeight || window.innerHeight;
      this.renderer.setPixelRatio(targetDpr);
      this.renderer.setSize(w, h, false);
    }

    // Zero-recompile shadow toggle: keep shadowMap.enabled and sunLight.castShadow permanently true
    // so Three.js never invalidates #define USE_SHADOWMAP / NUM_DIR_LIGHT_SHADOWS across ~90 materials.
    if (level === 'low' || level === 'potato') {
      this.shadowsActive = false;
      this.sunLight.shadow.intensity = 0;
      this.renderer.shadowMap.needsUpdate = false;
    } else {
      this.shadowsActive = true;
      this.sunLight.shadow.intensity = level === 'high' ? 1.0 : 0.88;
      this.shadowTimeAccum = 1.0;
      this.renderer.shadowMap.needsUpdate = true;
    }

    const density =
      level === 'high' ? 0.9 : level === 'medium' ? 0.45 : level === 'low' ? 0.15 : 0.0;
    const applyDensity = (chunks: FoliageChunkEntry[]): void => {
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i]!;
        c.mesh.count = Math.round(c.maxCount * density);
        c.mesh.visible = c.mesh.count > 0;
      }
    };
    applyDensity(this.grassChunks);
    applyDensity(this.flowersChunks);
    applyDensity(this.reedsChunks);
    applyDensity(this.pebblesChunks);
    this.sakuraPetalMesh.count =
      level === 'high' ? 180 : level === 'medium' ? 90 : level === 'low' ? 30 : 0;
    this.sakuraPetalMesh.visible = this.sakuraPetalMesh.count > 0;
    if (this.fireflyMesh) {
      this.fireflyMesh.count =
        level === 'high'
          ? KAGURA_FIREFLY_COUNT
          : level === 'medium'
            ? Math.round(KAGURA_FIREFLY_COUNT * 0.5)
            : 0;
    }

    const nextOutlines = level === 'high' || level === 'medium';
    if (force || nextOutlines !== this.outlinesEnabled) {
      this.outlinesEnabled = nextOutlines;
      this.syncOutlineVisibility();
    }

    this.updateDayNightCycle(0);
  }

  public setHoveredTarget(target: HoverTarget | null): void {
    if (this.hoveredTarget?.type === target?.type && this.hoveredTarget?.id === target?.id) {
      return;
    }
    this.hoveredTarget = target ? { type: target.type, id: target.id } : null;
  }

  private collectOutlineEntries(root: THREE.Object3D): EntityOutlineEntry[] {
    const entries: EntityOutlineEntry[] = [];
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.userData?.isMangaOutline) return;
      const baseMat =
        (mesh.userData.baseOutlineMat as THREE.MeshBasicMaterial | undefined) ??
        (mesh.material as THREE.MeshBasicMaterial);
      mesh.userData.baseOutlineMat = baseMat;
      entries.push({
        outline: mesh,
        baseMat,
        isFoliage: Boolean(mesh.userData.isFoliage),
        foliageMap: (mesh.userData.foliageMap as THREE.Texture | null | undefined) ?? null,
        swayWind: Boolean(mesh.userData.swayWind),
        isPropOutline: Boolean(mesh.userData.isPropOutline),
      });
    });
    return entries;
  }

  private applyOutlineHighlight(
    entries: EntityOutlineEntry[],
    highlight: OutlineHighlightMode | null,
  ): void {
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      entry.outline.material = highlight
        ? this.assetManager.getHighlightOutlineMaterial(
            highlight,
            entry.isFoliage,
            entry.foliageMap,
            entry.swayWind,
          )
        : entry.baseMat;
      if (!entry.isPropOutline) {
        entry.outline.visible = highlight !== null || this.outlinesEnabled;
      }
    }
  }

  private syncOutlineVisibility(): void {
    const show = this.outlinesEnabled;
    for (const vis of this.unitVisuals.values()) {
      const showUnit = vis.highlightState !== null || show;
      vis.outlineLodVisible = showUnit;
      for (let i = 0; i < vis.outlineEntries.length; i++) {
        const entry = vis.outlineEntries[i]!;
        if (!entry.isPropOutline) {
          entry.outline.visible = showUnit;
        }
      }
      if (vis.kind === 'villager') {
        vis.villagerGear = applyVillagerEraGear(
          vis.modelRoot,
          vis.appliedEra,
          vis.team,
          vis.villagerGear,
          showUnit,
        );
      }
    }
    for (const vis of this.buildingVisuals.values()) {
      const showBldg = vis.highlightState !== null || show;
      vis.outlineLodVisible = showBldg;
      for (let i = 0; i < vis.outlineEntries.length; i++) {
        const entry = vis.outlineEntries[i]!;
        if (!entry.isPropOutline) {
          entry.outline.visible = showBldg;
        }
      }
    }
    const applyToGroup = (root: THREE.Object3D): void => {
      root.traverse((obj) => {
        if (obj.userData?.isMangaOutline) {
          obj.visible = show;
        }
      });
    };
    applyToGroup(this.animalsGroup);
    applyToGroup(this.decorGroup);
    for (const batch of this.resourceBatches.values()) {
      for (let i = 0; i < batch.meshes.length; i++) {
        const om = batch.meshes[i]!.outlineMesh;
        if (om) om.visible = show;
      }
    }
    for (const f of this.fallingTreePool) {
      applyToGroup(f.group);
    }
  }

  private initGpuName(): void {
    try {
      const gl = this.renderer.getContext();
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
      const raw = String(
        (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER)) ?? '',
      ).trim();
      if (!raw) {
        this.cachedGpuName = 'Unknown WebGL GPU';
        return;
      }
      const angleMatch = raw.match(/^ANGLE\s*\(([^)]+)\)$/i);
      if (angleMatch && angleMatch[1]) {
        const parts = angleMatch[1]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const candidate =
          parts.length >= 3
            ? parts[1]!
            : parts.length === 2 && !/^(D3D\d*|OpenGL|Vulkan|Metal)/i.test(parts[1]!)
              ? parts[1]!
              : parts[0]!;
        this.cachedGpuName =
          candidate.replace(/\s+(?:Direct3D\d+|vs_\d+_\d+|ps_\d+_\d+).*$/i, '').trim() || raw;
      } else {
        this.cachedGpuName = raw;
      }
    } catch {
      this.cachedGpuName = 'Unknown WebGL GPU';
    }
  }

  public getGpuName(): string {
    if (!this.cachedGpuName) this.initGpuName();
    return this.cachedGpuName;
  }

  public prewarm(): void {
    this.assetManager.prewarmTeamMaterials();

    const cam = this.cameraController.camera;
    cam.updateMatrixWorld(true);

    const prewarmGroup = new THREE.Group();
    const forward = this.tmpVec3.set(0, 0, -1).applyQuaternion(cam.quaternion);
    prewarmGroup.position.copy(cam.position).addScaledVector(forward, 6);
    prewarmGroup.scale.setScalar(0.001);

    const tempInstancedMeshes: THREE.InstancedMesh[] = [];
    const tempOutlineMats: THREE.Material[] = [];
    const archetypes = [
      'models/unit_samurai.glb',
      'models/unit_cavalry.glb',
      'models/unit_hero_shiro.glb',
      'models/demon_akuryo.glb',
      'models/demon_ondeko.glb',
      'models/bldg_jp_tc.glb',
      'models/bldg_jp_demon_barracks.glb',
      'models/tree_sakura.glb',
    ] as const;

    for (let i = 0; i < archetypes.length; i++) {
      const path = archetypes[i]!;
      const isTree = path.includes('tree_');
      const cloned = this.assetManager.cloneAnimatedModel(path, isTree ? null : 0);
      prewarmGroup.add(cloned.scene);

      if (isTree) {
        const submeshes = this.assetManager.getStaticSubmeshes(path);
        for (let s = 0; s < submeshes.length; s++) {
          const sub = submeshes[s]!;
          const im = new THREE.InstancedMesh(sub.geometry, sub.material, 1);
          im.setMatrixAt(0, sub.localMatrix);
          this.tmpColor.setRGB(1, 1, 1);
          im.setColorAt(0, this.tmpColor);
          im.castShadow = sub.castShadow;
          im.receiveShadow = sub.receiveShadow;
          im.frustumCulled = false;
          prewarmGroup.add(im);
          tempInstancedMeshes.push(im);

          const rawMat = Array.isArray(sub.material) ? sub.material[0] : sub.material;
          const stdMat = rawMat instanceof THREE.MeshStandardMaterial ? rawMat : null;
          const isAlphaCardCanopy =
            sub.isCanopy &&
            (stdMat ? stdMat.alphaTest > 0 || stdMat.transparent : false);
          if (!isAlphaCardCanopy) {
            const outlineMat = this.assetManager.createMangaOutlineMaterial(
              sub.isCanopy ? 0.62 : 0.84,
              false,
              null,
              sub.isCanopy,
            );
            tempOutlineMats.push(outlineMat);
            const om = new THREE.InstancedMesh(sub.geometry, outlineMat, 1);
            om.setMatrixAt(0, sub.localMatrix);
            om.castShadow = false;
            om.receiveShadow = false;
            om.frustumCulled = false;
            prewarmGroup.add(om);
            tempInstancedMeshes.push(om);
          }
        }
      }
    }

    this.scene.add(prewarmGroup);
    prewarmGroup.updateMatrixWorld(true);
    this.renderer.compile(this.scene, cam);
    this.scene.remove(prewarmGroup);

    for (let i = 0; i < tempInstancedMeshes.length; i++) {
      tempInstancedMeshes[i]!.dispose();
    }
    for (let i = 0; i < tempOutlineMats.length; i++) {
      tempOutlineMats[i]!.dispose();
    }
  }

  private buildGoldenHourEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();

    const skyGeo = new THREE.SphereGeometry(50, 24, 16);
    const posAttr = skyGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);

    const zenithCol = new THREE.Color(0x4784c2);
    const horizonCol = new THREE.Color(0xf6d899);
    const groundCol = new THREE.Color(0x524834);
    const tmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i) / 50;
      if (y >= 0) {
        const t = Math.pow(y, 0.52);
        tmp.copy(horizonCol).lerp(zenithCol, t);
      } else {
        const t = Math.min(1, Math.pow(-y, 0.45));
        tmp.copy(horizonCol).lerp(groundCol, t);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    envScene.add(skyDome);

    const sunGeo = new THREE.SphereGeometry(4.8, 16, 12);
    const sunMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffe9b5).multiplyScalar(3.6),
    });
    const sunDisc = new THREE.Mesh(sunGeo, sunMat);
    sunDisc.position.copy(this.sunDirection).multiplyScalar(38);
    envScene.add(sunDisc);

    this.envRenderTarget = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 1.08;

    skyGeo.dispose();
    skyMat.dispose();
    sunGeo.dispose();
    sunMat.dispose();
    pmrem.dispose();
  }

  public getTimeOfDayState(): TimeOfDayState {
    return {
      phase: this.getPhaseFromDayTime(this.dayTime),
      dayTime: this.dayTime,
      comicIntensity: this.currentComicIntensity,
      nightFactor: this.currentNightFactor,
      autoCycle: this.autoDayCycle,
    };
  }

  public setTimeOfDayPhase(phase: TimeOfDayPhase): void {
    this.dayTime = PHASE_DAY_TIME[phase];
    this.lastTimePhase = phase;
    if (phase === 'dawn' || phase === 'sunset') {
      this.kyokuPulseElapsed = 0;
      this.kyokuPulseSide = phase;
    } else {
      this.kyokuPulseElapsed = -1;
    }
    this.updateDayNightCycle(0);
  }

  public cycleTimeOfDay(): TimeOfDayPhase {
    const order: readonly TimeOfDayPhase[] = ['dawn', 'day', 'sunset', 'night'];
    const current = this.getPhaseFromDayTime(this.dayTime);
    const next = order[(order.indexOf(current) + 1) % order.length]!;
    this.setTimeOfDayPhase(next);
    return next;
  }

  public setDayCycleAuto(enabled: boolean): void {
    this.autoDayCycle = enabled;
  }

  public isDayCycleAuto(): boolean {
    return this.autoDayCycle;
  }

  private getPhaseFromDayTime(t: number): TimeOfDayPhase {
    if (t >= 0.06 && t < 0.23) return 'dawn';
    if (t >= 0.23 && t < 0.59) return 'day';
    if (t >= 0.59 && t < 0.79) return 'sunset';
    return 'night';
  }

  private updateDayNightCycle(dt: number): void {
    if (this.autoDayCycle && dt > 0) {
      this.dayTime = (this.dayTime + dt / DAY_CYCLE_DURATION) % 1;
      if (this.dayTime < 0) this.dayTime += 1;
    }

    const t = this.dayTime;
    const smooth01 = (x: number): number => {
      const c = clamp(x, 0, 1);
      return c * c * (3 - 2 * c);
    };

    let dawnW = 0;
    let dayW = 0;
    let sunsetW = 0;
    let nightW = 0;

    if (t >= 0.135 && t < 0.40) {
      const u = smooth01((t - 0.17) / (0.29 - 0.17));
      dawnW = 1 - u;
      dayW = u;
    } else if (t >= 0.40 && t < 0.69) {
      const u = smooth01((t - 0.53) / (0.65 - 0.53));
      dayW = 1 - u;
      sunsetW = u;
    } else if (t >= 0.69 && t < 0.91) {
      const u = smooth01((t - 0.73) / (0.85 - 0.73));
      sunsetW = 1 - u;
      nightW = u;
    } else {
      const wt = t < 0.135 ? t + 1 : t;
      const u = smooth01((wt - 1.00) / (1.12 - 1.00));
      nightW = 1 - u;
      dawnW = u;
    }

    this.currentSunsetWeight = sunsetW;
    this.currentNightFactor = clamp(nightW + sunsetW * 0.35, 0, 1);

    // Trigger brief (~5.5s) side-horizon Kyokujitsu sunburst pulse only when entering dawn or sunset
    const curPhase = this.getPhaseFromDayTime(this.dayTime);
    if (this.lastTimePhase !== null && curPhase !== this.lastTimePhase) {
      if (curPhase === 'dawn' || curPhase === 'sunset') {
        this.kyokuPulseElapsed = 0;
        this.kyokuPulseSide = curPhase;
      } else {
        this.kyokuPulseElapsed = -1;
      }
    }
    this.lastTimePhase = curPhase;

    let kyokuPulse = 0;
    if (this.kyokuPulseElapsed >= 0) {
      this.kyokuPulseElapsed += dt;
      const pulseDur = 5.5;
      if (this.kyokuPulseElapsed >= pulseDur) {
        this.kyokuPulseElapsed = -1;
        kyokuPulse = 0;
      } else if (this.kyokuPulseElapsed < 0.85) {
        kyokuPulse = smooth01(this.kyokuPulseElapsed / 0.85);
      } else if (this.kyokuPulseElapsed < 3.4) {
        kyokuPulse = 1.0;
      } else {
        kyokuPulse = 1.0 - smooth01((this.kyokuPulseElapsed - 3.4) / (pulseDur - 3.4));
      }
    }
    this.currentComicIntensity = kyokuPulse;

    // Realistic shadow-casting Sun / Moon trajectory (33-55 deg elevation -> grounded shadows never span the map!)
    const sx = dawnW * 0.72 + dayW * 0.52 + sunsetW * -0.74 + nightW * 0.44;
    const sy = dawnW * 0.56 + dayW * 0.82 + sunsetW * 0.54 + nightW * 0.78;
    const sz = dawnW * 0.36 + dayW * 0.40 + sunsetW * 0.36 + nightW * 0.42;
    this.sunDirection.set(sx, sy, sz).normalize();
    if (this.sunDirection.y < 0.52) {
      this.sunDirection.y = 0.52;
      this.sunDirection.normalize();
    }

    // Directional Sun / Moon light color & intensity (juicy sunlit comic warmth)
    const sunR = dawnW * 1.00 + dayW * 1.00 + sunsetW * 1.00 + nightW * (0x8f / 255);
    const sunG = dawnW * (0xa4 / 255) + dayW * (0xeb / 255) + sunsetW * (0x72 / 255) + nightW * (0xb8 / 255);
    const sunB = dawnW * (0x74 / 255) + dayW * (0xb0 / 255) + sunsetW * (0x36 / 255) + nightW * (0xf5 / 255);
    this.sunLight.color.setRGB(sunR, sunG, sunB);
    this.sunLight.intensity = dawnW * 2.70 + dayW * 3.15 + sunsetW * 2.80 + nightW * 1.38;

    // Atmospheric sky-bounce fill light opposite the sun for balanced 3-point lighting
    this.fillLight.position.set(-this.sunDirection.x, 0.65, -this.sunDirection.z).normalize();
    const fillR = dawnW * (0xf0 / 255) + dayW * (0x9b / 255) + sunsetW * (0xc8 / 255) + nightW * (0x4a / 255);
    const fillG = dawnW * (0xb8 / 255) + dayW * (0xc4 / 255) + sunsetW * (0x90 / 255) + nightW * (0x6a / 255);
    const fillB = dawnW * (0x98 / 255) + dayW * (0xf0 / 255) + sunsetW * (0xa8 / 255) + nightW * (0xa0 / 255);
    this.fillLight.color.setRGB(fillR, fillG, fillB);
    this.fillLight.intensity = dawnW * 0.45 + dayW * 0.54 + sunsetW * 0.44 + nightW * 0.38;

    // Hemisphere ambient sky/ground colors (vibrant cerulean sky + lush meadow bounce)
    const hSkyR = dawnW * 1.00 + dayW * (0x78 / 255) + sunsetW * (0xd9 / 255) + nightW * (0x3c / 255);
    const hSkyG = dawnW * (0xbe / 255) + dayW * (0xc6 / 255) + sunsetW * (0x6b / 255) + nightW * (0x5a / 255);
    const hSkyB = dawnW * (0x9e / 255) + dayW * 1.00 + sunsetW * (0x52 / 255) + nightW * (0x99 / 255);
    this.hemiLight.color.setRGB(hSkyR, hSkyG, hSkyB);

    const hGndR = dawnW * (0x5c / 255) + dayW * (0x46 / 255) + sunsetW * (0x47 / 255) + nightW * (0x20 / 255);
    const hGndG = dawnW * (0x48 / 255) + dayW * (0x78 / 255) + sunsetW * (0x34 / 255) + nightW * (0x2b / 255);
    const hGndB = dawnW * (0x42 / 255) + dayW * (0x38 / 255) + sunsetW * (0x45 / 255) + nightW * (0x47 / 255);
    this.hemiLight.groundColor.setRGB(hGndR, hGndG, hGndB);
    this.hemiLight.intensity = dawnW * 0.92 + dayW * 1.18 + sunsetW * 0.88 + nightW * 0.78;

    // Fog & Background (lighter sunlit golden mist so foreground/mid-ground stay 100% crisp!)
    const fogR = dawnW * (0xf4 / 255) + dayW * 1.00 + sunsetW * (0xe4 / 255) + nightW * (0x1b / 255);
    const fogG = dawnW * (0xc9 / 255) + dayW * (0xe9 / 255) + sunsetW * (0x92 / 255) + nightW * (0x29 / 255);
    const fogB = dawnW * (0xae / 255) + dayW * (0xc7 / 255) + sunsetW * (0x68 / 255) + nightW * (0x4a / 255);
    this.fogColorTarget.setRGB(fogR, fogG, fogB);
    this.fogDensityTarget = dawnW * 0.0019 + dayW * 0.0016 + sunsetW * 0.0020 + nightW * 0.0021;

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fogColorTarget);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.fogColorTarget);
      this.scene.fog.density = this.fogDensityTarget;
    }

    this.renderer.toneMappingExposure =
      dawnW * 1.10 + dayW * 1.15 + sunsetW * 1.10 + nightW * 1.04;
    this.scene.environmentIntensity = 1.15 - nightW * 0.44;

    // Sky reflection color for river water
    const wSkyR = dawnW * 0.85 + dayW * 0.32 + sunsetW * 0.77 + nightW * 0.14;
    const wSkyG = dawnW * 0.49 + dayW * 0.57 + sunsetW * 0.28 + nightW * 0.22;
    const wSkyB = dawnW * 0.41 + dayW * 0.80 + sunsetW * 0.18 + nightW * 0.40;
    this.waterSkyColor.setRGB(wSkyR, wSkyG, wSkyB);

    if (this.waterRenderer) {
      this.waterRenderer.updateLighting(
        this.sunDirection,
        this.sunLight.color,
        this.waterSkyColor,
        this.fogColorTarget,
        this.fogDensityTarget,
      );
    }

    // Update sky dome uniforms (zero CPU canvas redraws!)
    this.skyUniforms.uTime.value = this.elapsedSeconds;
    this.skyUniforms.uDayTime.value = this.dayTime;
    this.skyUniforms.uDawnWeight.value = dawnW;
    this.skyUniforms.uSunsetWeight.value = sunsetW;
    this.skyUniforms.uNightWeight.value = nightW;
    this.skyUniforms.uKyokuPulse.value = kyokuPulse;
    this.skyUniforms.uSunDir.value.copy(this.sunDirection);
    // Low side-horizon sun position near the far edge of the map:
    // Sunset on far-left WNW horizon, Dawn on far-right NNE horizon near Mt. Fuji
    const useDawnHorizon = this.kyokuPulseSide === 'dawn' ? dawnW >= 0.05 : dawnW > sunsetW;
    if (useDawnHorizon) {
      this.skyUniforms.uKyokuDir.value.set(-0.28, 0.082, -0.956).normalize();
    } else {
      this.skyUniforms.uKyokuDir.value.set(-0.945, 0.076, -0.318).normalize();
    }
    // Night Full Moon strictly on the distant 3D side horizon behind far mountains
    this.skyUniforms.uMoonDir.value.set(-0.34, 0.142, -0.930).normalize();
    this.skyUniforms.uHorizonFogColor.value.copy(this.fogColorTarget);

    // Night lantern & crystal emissive glow + 3 pooled warm village/bridge PointLights
    this.assetManager.setNightGlow(this.currentNightFactor);
    const lanternPoolStrength = clamp(nightW * 1.0 + sunsetW * 0.55, 0, 1);
    for (let i = 0; i < this.nightLanternLights.length; i++) {
      const pl = this.nightLanternLights[i]!;
      if (lanternPoolStrength > 0.01) {
        const flicker = 0.92 + 0.08 * Math.sin(this.elapsedSeconds * 5.2 + i * 2.1);
        pl.intensity = lanternPoolStrength * 6.5 * flicker;
      } else {
        pl.intensity = 0;
      }
    }

    // Sync animated cloud shadows & sun direction across TerrainRenderer + AssetManager materials
    const qCloud = this.quality === 'high' ? 1.0 : this.quality === 'medium' ? 0.65 : 0.0;
    const cloudStrength = clamp(1.0 - this.currentNightFactor * 1.15, 0.0, 0.52) * qCloud;
    this.assetManager.sharedSunDir.value.copy(this.sunDirection);
    this.assetManager.sharedCloudShadowStrength.value = cloudStrength;
    this.terrainRenderer?.update(this.elapsedSeconds, cloudStrength);

    this.updateKaguraFireflies();
  }

  /**
   * Live Procedural GLSL Comic-Book Sky Dome:
   * - Smooth Dawn / Day / Sunset / Night palette
   * - Old Japanese Kyokujitsu (旭日) 16-ray sunburst + halftone screentone + rotating 16-petal Imperial Chrysanthemum Crest (菊花紋章)
   * - Moonlit Night Sky with manga cross-stars & inked Full Moon (満月)
   * - Woodblock mountain ridges & Snow-Capped Mount Fuji (富士山)
   */
  private buildUkiyoESkyBackdrop(): void {
    this.skyDomeGeo = new THREE.SphereGeometry(420, 48, 28);
    this.skyDomeMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uDayTime;
        uniform float uDawnWeight;
        uniform float uSunsetWeight;
        uniform float uNightWeight;
        uniform float uKyokuPulse;
        uniform vec3 uSunDir;
        uniform vec3 uKyokuDir;
        uniform vec3 uMoonDir;
        uniform vec3 uHorizonFogColor;

        varying vec3 vDir;

        vec3 srgbLin(vec3 c) {
          return pow(max(c, vec3(0.0)), vec3(2.2));
        }

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 dir = normalize(vDir);
          float el = dir.y;
          float az = atan(dir.z, dir.x);
          float dayW = max(0.0, 1.0 - uDawnWeight - uSunsetWeight - uNightWeight);

          // 1. Multi-phase sky gradient
          float skyT = smoothstep(-0.02, 0.68, el);
          vec3 dawnSky = mix(srgbLin(vec3(1.000, 0.922, 0.769)), srgbLin(vec3(0.910, 0.384, 0.282)), skyT);
          vec3 daySky = mix(srgbLin(vec3(0.941, 0.851, 0.651)), srgbLin(vec3(0.176, 0.392, 0.659)), skyT);
          vec3 sunsetSky = mix(srgbLin(vec3(1.000, 0.518, 0.220)), srgbLin(vec3(0.722, 0.141, 0.110)), skyT);
          vec3 nightSky = mix(srgbLin(vec3(0.118, 0.188, 0.345)), srgbLin(vec3(0.043, 0.078, 0.173)), skyT);

          vec3 skyCol = dawnSky * uDawnWeight + daySky * dayW + sunsetSky * uSunsetWeight + nightSky * uNightWeight;

          // 2. Tangent frames for Day Sun, Side-Horizon Dawn/Sunset Sun, and Horizon Night Moon
          vec3 sunD = normalize(uSunDir);
          float daySunCos = dot(dir, sunD);
          float daySunDist = acos(clamp(daySunCos, -1.0, 1.0));

          vec3 kDir = normalize(uKyokuDir);
          vec3 kRefUp = abs(kDir.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
          vec3 kRight = normalize(cross(kRefUp, kDir));
          vec3 kUp = normalize(cross(kDir, kRight));
          float kx = dot(dir, kRight);
          float ky = dot(dir, kUp);
          float kCos = dot(dir, kDir);
          float kDist = acos(clamp(kCos, -1.0, 1.0));
          float kAng = atan(ky, kx);

          vec3 mDir = normalize(uMoonDir);
          vec3 mRefUp = abs(mDir.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
          vec3 mRight = normalize(cross(mRefUp, mDir));
          vec3 mUp = normalize(cross(mDir, mRight));
          float mx = dot(dir, mRight);
          float my = dot(dir, mUp);
          float mCos = dot(dir, mDir);
          float mDist = acos(clamp(mCos, -1.0, 1.0));
          float mAng = atan(my, mx);

          float aboveHorizon = smoothstep(-0.045, 0.015, el);

          // 3. Soft persistent horizon sun glow during Dawn / Sunset (even after brief sunburst fades)
          float duskPhaseW = clamp(uDawnWeight + uSunsetWeight, 0.0, 1.0);
          if (duskPhaseW > 0.005 && aboveHorizon > 0.005) {
            float softHorizonHalo = exp(-kDist * 3.8) * 0.65;
            float softSunDisc = 1.0 - smoothstep(0.056, 0.068, kDist);
            vec3 horizonGlowCol = mix(srgbLin(vec3(1.0, 0.56, 0.24)), srgbLin(vec3(1.0, 0.80, 0.52)), uDawnWeight);
            skyCol += horizonGlowCol * softHorizonHalo * duskPhaseW * aboveHorizon;
            skyCol = mix(skyCol, srgbLin(vec3(1.0, 0.88, 0.62)) * 1.35, softSunDisc * duskPhaseW * aboveHorizon * 0.85);
          }

          // 3b. Brief Side-Horizon Kyokujitsu (旭日) 16-Ray Sunburst + Imperial Chrysanthemum (only during uKyokuPulse!)
          float kyokuW = clamp(duskPhaseW * uKyokuPulse, 0.0, 1.0);
          if (kyokuW > 0.005 && aboveHorizon > 0.005) {
            float rayWave = cos(16.0 * kAng);
            float rayMask = smoothstep(-0.08, 0.08, rayWave);
            float rayInkLine = 1.0 - smoothstep(0.0, 0.085, abs(rayWave));

            vec3 vermilionRay = srgbLin(vec3(0.839, 0.133, 0.094)); // #d62218
            vec3 creamGoldRay = srgbLin(vec3(1.000, 0.945, 0.800)); // #fff1cc
            vec3 rayCol = mix(creamGoldRay, vermilionRay, rayMask);

            // Soft painterly watercolor brush wash across the sunburst rays (no screen halftone shimmer)
            vec3 inkTone = srgbLin(vec3(0.08, 0.04, 0.06));
            rayCol = mix(rayCol, inkTone, rayInkLine * 0.56);

            // Side-horizon fan falls off smoothly with angular distance so it emanates naturally from the far map edge
            float angularFade = smoothstep(-0.15, 0.62, kCos);
            float rayPresence = kyokuW * aboveHorizon * angularFade;
            skyCol = mix(skyCol, rayCol, rayPresence * 0.80);

            // Rotating 16-petal Imperial Chrysanthemum Crest (菊花紋章) right on the horizon sun
            float kikuAng = kAng + uTime * 0.16;
            float petalLobe = abs(cos(8.0 * kikuAng));
            float kikuInner = 0.074;
            float kikuOuter = 0.114 + 0.068 * pow(petalLobe, 0.72);
            float kikuFill = smoothstep(kikuInner - 0.005, kikuInner + 0.005, kDist)
                           * (1.0 - smoothstep(kikuOuter - 0.006, kikuOuter + 0.006, kDist));
            float kikuEdgeInk = smoothstep(kikuOuter - 0.012, kikuOuter - 0.004, kDist)
                              * (1.0 - smoothstep(kikuOuter + 0.004, kikuOuter + 0.012, kDist));
            float kikuSeamInk = (1.0 - smoothstep(0.03, 0.15, petalLobe))
                              * smoothstep(kikuInner, kikuInner + 0.012, kDist)
                              * (1.0 - smoothstep(kikuOuter - 0.012, kikuOuter, kDist));
            vec3 kikuGold = srgbLin(vec3(1.000, 0.847, 0.349)) * 1.32; // #ffd859
            skyCol = mix(skyCol, kikuGold, kikuFill * kyokuW * aboveHorizon * 0.94);
            skyCol = mix(skyCol, srgbLin(vec3(0.04, 0.025, 0.035)), clamp(kikuEdgeInk + kikuSeamInk * 0.75, 0.0, 1.0) * kyokuW * aboveHorizon);

            // Horizon Crimson Sun Disc (日輪) with bold sumi-e ink ring
            float sunDisc = 1.0 - smoothstep(0.076, 0.083, kDist);
            float sunInkRing = smoothstep(0.074, 0.080, kDist) * (1.0 - smoothstep(0.084, 0.092, kDist));
            vec3 sunDiscCol = mix(srgbLin(vec3(0.95, 0.18, 0.12)), srgbLin(vec3(1.0, 0.55, 0.24)), smoothstep(0.08, 0.0, kDist)) * 1.45;
            skyCol = mix(skyCol, sunDiscCol, sunDisc * kyokuW * aboveHorizon);
            skyCol = mix(skyCol, srgbLin(vec3(0.03, 0.02, 0.03)), sunInkRing * kyokuW * aboveHorizon);
          }

          // 4. Clear Day Sun Disc & soft corona
          if (dayW > 0.01 && aboveHorizon > 0.01) {
            float dayHalo = exp(-daySunDist * 7.5) * 0.55;
            float dayDisc = 1.0 - smoothstep(0.046, 0.054, daySunDist);
            vec3 daySunCol = srgbLin(vec3(1.0, 0.94, 0.74)) * 1.65;
            skyCol += srgbLin(vec3(1.0, 0.85, 0.52)) * dayHalo * dayW * aboveHorizon;
            skyCol = mix(skyCol, daySunCol, dayDisc * dayW * aboveHorizon);
          }

          // 5. Moonlit Night Sky: Twinkling manga cross-stars + Horizon Full Moon (満月) strictly in 3D sky dome
          if (uNightWeight > 0.005 && el > -0.02) {
            vec2 starGrid = vec2(az * 22.0, el * 22.0);
            vec2 starCell = floor(starGrid);
            vec2 starLocal = fract(starGrid) - 0.5;
            float starSeed = hash21(starCell);
            if (starSeed > 0.80) {
              vec2 starOff = vec2(hash21(starCell + 7.1) - 0.5, hash21(starCell + 19.3) - 0.5) * 0.45;
              vec2 d = starLocal - starOff;
              float twinkle = 0.55 + 0.45 * sin(uTime * (2.2 + starSeed * 3.5) + starSeed * 40.0);
              float crossStar = exp(-abs(d.x) * 28.0) * exp(-abs(d.y) * 7.5)
                              + exp(-abs(d.y) * 28.0) * exp(-abs(d.x) * 7.5);
              float starCore = smoothstep(0.11, 0.02, length(d));
              float starBright = clamp(crossStar * 0.75 + starCore, 0.0, 1.0) * twinkle * smoothstep(0.03, 0.14, el);
              skyCol += srgbLin(vec3(0.92, 0.95, 1.00)) * starBright * uNightWeight * 1.25;
            }

            // Full Moon (満月) anchored on distant 3D horizon with bold ink ring & subtle Chrysanthemum halo
            float moonHalo = (0.68 + 0.32 * abs(cos(8.0 * (mAng + uTime * 0.06)))) * exp(-mDist * 8.5) * 0.62;
            float moonDisc = 1.0 - smoothstep(0.064, 0.071, mDist);
            float moonInkRing = smoothstep(0.062, 0.068, mDist) * (1.0 - smoothstep(0.072, 0.080, mDist));
            float moonCrater = valueNoise(vec2(mx, my) * 32.0);
            vec3 moonCol = mix(srgbLin(vec3(0.92, 0.91, 0.80)), srgbLin(vec3(1.00, 0.97, 0.86)), moonCrater) * 1.48;
            skyCol += srgbLin(vec3(0.76, 0.86, 1.00)) * moonHalo * uNightWeight * aboveHorizon;
            skyCol = mix(skyCol, moonCol, moonDisc * uNightWeight * aboveHorizon);
            skyCol = mix(skyCol, srgbLin(vec3(0.03, 0.04, 0.08)), moonInkRing * uNightWeight * aboveHorizon);
          }

          // 6. Swirling Ukiyo-e Woodblock Cloud Wisps
          float cloudBand = smoothstep(0.05, 0.22, el) * (1.0 - smoothstep(0.32, 0.58, el));
          if (cloudBand > 0.01) {
            float cNoise = valueNoise(vec2(az * 4.5 + uTime * 0.012, el * 14.0));
            float cMask = smoothstep(0.54, 0.76, cNoise) * cloudBand;
            vec3 cloudCol = uDawnWeight * srgbLin(vec3(1.0, 0.88, 0.78))
                          + dayW * srgbLin(vec3(0.99, 0.96, 0.88))
                          + uSunsetWeight * srgbLin(vec3(1.0, 0.72, 0.48))
                          + uNightWeight * srgbLin(vec3(0.22, 0.32, 0.54));
            skyCol = mix(skyCol, cloudCol, cMask * 0.34);
          }

          // 7. Distant Woodblock Indigo Mountain Chains (2 layered ridges — sun & moon sit BEHIND the ridges!)
          float ridgeFarH = 0.030
                          + abs(sin(az * 3.0 + 0.4) * 0.038 + sin(az * 6.3 - 0.28) * 0.018 + cos(az * 12.9 + 1.1) * 0.009);
          float ridgeNearH = 0.012
                           + abs(sin(az * 5.0 + 2.1) * 0.024 + sin(az * 10.5 - 1.47) * 0.012 + cos(az * 21.5 + 1.1) * 0.006);

          float farFill = 1.0 - smoothstep(ridgeFarH - 0.004, ridgeFarH + 0.004, el);
          float farInk = smoothstep(ridgeFarH - 0.005, ridgeFarH - 0.001, el) * (1.0 - smoothstep(ridgeFarH + 0.001, ridgeFarH + 0.005, el));
          vec3 farCol = mix(srgbLin(vec3(0.26, 0.33, 0.46)), srgbLin(vec3(0.11, 0.16, 0.28)), uNightWeight);
          farCol = mix(farCol, srgbLin(vec3(0.36, 0.22, 0.28)), duskPhaseW * 0.55);
          skyCol = mix(skyCol, farCol, farFill * 0.82);
          skyCol = mix(skyCol, srgbLin(vec3(0.05, 0.05, 0.09)), farInk * 0.55);

          float nearFill = 1.0 - smoothstep(ridgeNearH - 0.003, ridgeNearH + 0.003, el);
          float nearInk = smoothstep(ridgeNearH - 0.004, ridgeNearH - 0.001, el) * (1.0 - smoothstep(ridgeNearH + 0.001, ridgeNearH + 0.004, el));
          vec3 nearCol = mix(srgbLin(vec3(0.19, 0.25, 0.36)), srgbLin(vec3(0.08, 0.12, 0.22)), uNightWeight);
          nearCol = mix(nearCol, srgbLin(vec3(0.25, 0.15, 0.22)), duskPhaseW * 0.55);
          skyCol = mix(skyCol, nearCol, nearFill * 0.92);
          skyCol = mix(skyCol, srgbLin(vec3(0.03, 0.03, 0.06)), nearInk * 0.72);

          // 8. Snow-Capped Mount Fuji (富士山) silhouetted on NE horizon (az = -0.7854)
          float dFujiAz = atan(sin(az + 0.785398), cos(az + 0.785398));
          float absFuji = abs(dFujiAz);
          if (absFuji < 0.42) {
            float fujiSlope = 0.205 * exp(-pow(max(0.0, absFuji - 0.035) / 0.175, 1.25));
            float fujiH = min(0.188, fujiSlope) - 0.012;
            float fujiMask = 1.0 - smoothstep(fujiH - 0.003, fujiH + 0.003, el);
            float fujiInk = smoothstep(fujiH - 0.005, fujiH - 0.001, el) * (1.0 - smoothstep(fujiH + 0.001, fujiH + 0.005, el));

            vec3 fujiBody = mix(srgbLin(vec3(0.17, 0.23, 0.35)), srgbLin(vec3(0.07, 0.11, 0.21)), uNightWeight);
            fujiBody = mix(fujiBody, srgbLin(vec3(0.26, 0.14, 0.20)), duskPhaseW * 0.50);

            // Jagged woodblock snow cap
            float snowLine = 0.118 + 0.011 * sin(dFujiAz * 56.0) + 0.006 * cos(dFujiAz * 92.0);
            float snowMask = smoothstep(snowLine - 0.004, snowLine + 0.004, el) * fujiMask;
            vec3 snowDay = srgbLin(vec3(0.985, 0.965, 0.922));
            vec3 snowWarm = srgbLin(vec3(1.000, 0.800, 0.680));
            vec3 snowNight = srgbLin(vec3(0.720, 0.820, 0.960));
            vec3 snowCol = mix(snowDay, snowWarm, duskPhaseW * 0.78);
            snowCol = mix(snowCol, snowNight, uNightWeight);

            vec3 fujiFinal = mix(fujiBody, snowCol, snowMask);
            skyCol = mix(skyCol, fujiFinal, fujiMask);
            skyCol = mix(skyCol, srgbLin(vec3(0.03, 0.03, 0.05)), fujiInk * 0.88);
          }

          // 9. Lower horizon mist veil blending seamlessly into scene fog without erasing low sun/moon
          float mist = 1.0 - smoothstep(-0.075, 0.008, el);
          skyCol = mix(skyCol, uHorizonFogColor, mist);

          gl_FragColor = vec4(skyCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyDomeMesh = new THREE.Mesh(this.skyDomeGeo, this.skyDomeMat);
    this.skyDomeMesh.position.set(0, -12, 0);
    this.skyDomeMesh.renderOrder = -10;
    this.scene.add(this.skyDomeMesh);
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const c = size * 0.5;
    const grad = ctx.createRadialGradient(c, c, size * 0.06, c, c, size * 0.48);
    grad.addColorStop(0.0, 'rgba(18, 20, 34, 0.48)');
    grad.addColorStop(0.5, 'rgba(20, 24, 38, 0.26)');
    grad.addColorStop(0.82, 'rgba(20, 24, 38, 0.08)');
    grad.addColorStop(1.0, 'rgba(20, 24, 38, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private createSakuraPetalGeometry(): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(0.19, 0.14);
    // Gentle curved petal fold
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setZ(i, Math.abs(x) * 0.18);
    }
    geo.computeVertexNormals();
    return geo;
  }

  private initSakuraPetals(): void {
    const rng = createSeededRng(90210);
    const col = new THREE.Color();
    for (let i = 0; i < SAKURA_PETAL_COUNT; i++) {
      const slot: SakuraPetalSlot = {
        relX: (rng() - 0.5) * SAKURA_BOX_SPAN,
        y: 1.5 + rng() * 14.0,
        relZ: (rng() - 0.5) * SAKURA_BOX_SPAN,
        vx: 1.1 + rng() * 0.9,
        vy: -(0.75 + rng() * 0.75),
        vz: 0.45 + rng() * 0.65,
        rotX: rng() * Math.PI * 2,
        rotY: rng() * Math.PI * 2,
        rotZ: rng() * Math.PI * 2,
        spinX: (rng() - 0.5) * 4.5,
        spinY: (rng() - 0.5) * 4.5,
        spinZ: (rng() - 0.5) * 4.5,
        flutterPhase: rng() * Math.PI * 2,
        scale: 0.75 + rng() * 0.65,
      };
      this.sakuraPetals.push(slot);

      const tintRoll = rng();
      if (tintRoll > 0.65) {
        col.setHex(0xffd8e6);
      } else if (tintRoll > 0.25) {
        col.setHex(0xffb7cf);
      } else {
        col.setHex(0xff9ebe);
      }
      this.sakuraPetalMesh.setColorAt(i, col);
    }
    if (this.sakuraPetalMesh.instanceColor) {
      this.sakuraPetalMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateSakuraPetals(dt: number): void {
    const count = this.sakuraPetalMesh.count;
    if (count <= 0) return;

    const target = this.cameraController.getTarget();
    const halfSpan = SAKURA_BOX_SPAN * 0.5;
    const t = this.elapsedSeconds;

    for (let i = 0; i < count; i++) {
      const p = this.sakuraPetals[i]!;
      const flutter = Math.sin(t * 2.6 + p.flutterPhase);
      p.relX += (p.vx + flutter * 0.45) * dt;
      p.relZ += (p.vz + Math.cos(t * 2.1 + p.flutterPhase) * 0.35) * dt;
      p.y += p.vy * dt;

      p.rotX += p.spinX * dt;
      p.rotY += p.spinY * dt;
      p.rotZ += p.spinZ * dt;

      if (p.y < 0.2) {
        p.y += 14.0;
      }
      if (p.relX > halfSpan) p.relX -= SAKURA_BOX_SPAN;
      else if (p.relX < -halfSpan) p.relX += SAKURA_BOX_SPAN;
      if (p.relZ > halfSpan) p.relZ -= SAKURA_BOX_SPAN;
      else if (p.relZ < -halfSpan) p.relZ += SAKURA_BOX_SPAN;

      this.tmpVec3.set(target.x + p.relX, target.y + p.y, target.z + p.relZ);
      this.tmpEuler.set(p.rotX, p.rotY, p.rotZ);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(p.scale);
      this.tmpMat4.compose(this.tmpVec3, this.tmpQuat, this.tmpScale);
      this.sakuraPetalMesh.setMatrixAt(i, this.tmpMat4);
    }
    this.sakuraPetalMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * 8 White Japanese Red-Crowned Cranes (鶴, Tancho) gliding peacefully overhead.
   */
  private buildJapaneseCranes(): void {
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xfbf7ef, side: THREE.DoubleSide });
    const blackTipMat = new THREE.MeshBasicMaterial({ color: 0x1a1820, side: THREE.DoubleSide });
    const redCrownMat = new THREE.MeshBasicMaterial({ color: 0xd92626 });

    const bodyGeo = new THREE.ConeGeometry(0.065, 0.56, 5);
    bodyGeo.rotateX(Math.PI / 2);

    const neckGeo = new THREE.CylinderGeometry(0.022, 0.032, 0.38, 5);
    neckGeo.rotateX(Math.PI / 2);
    neckGeo.translate(0, 0.02, 0.42);

    const crownGeo = new THREE.SphereGeometry(0.034, 6, 5);
    crownGeo.translate(0, 0.048, 0.56);

    const innerWingGeo = new THREE.BufferGeometry();
    innerWingGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          0, 0, 0.14,
          0.44, 0.04, -0.02,
          0, 0, -0.14,
          0, 0, 0.14,
          0.44, 0.04, -0.02,
          0.26, 0.02, 0.12,
        ]),
        3,
      ),
    );
    innerWingGeo.computeVertexNormals();

    const tipWingGeo = new THREE.BufferGeometry();
    tipWingGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          0.44, 0.04, -0.02,
          0.74, 0.07, -0.11,
          0.32, 0.02, -0.14,
        ]),
        3,
      ),
    );
    tipWingGeo.computeVertexNormals();

    const innerWingLeftGeo = innerWingGeo.clone();
    innerWingLeftGeo.scale(-1, 1, 1);
    const tipWingLeftGeo = tipWingGeo.clone();
    tipWingLeftGeo.scale(-1, 1, 1);

    this.craneDisposables.push(
      whiteMat,
      blackTipMat,
      redCrownMat,
      bodyGeo,
      neckGeo,
      crownGeo,
      innerWingGeo,
      tipWingGeo,
      innerWingLeftGeo,
      tipWingLeftGeo,
    );

    for (let i = 0; i < 8; i++) {
      const root = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, whiteMat);
      const neck = new THREE.Mesh(neckGeo, whiteMat);
      const crown = new THREE.Mesh(crownGeo, redCrownMat);

      const rightWing = new THREE.Group();
      const rInner = new THREE.Mesh(innerWingGeo, whiteMat);
      const rTip = new THREE.Mesh(tipWingGeo, blackTipMat);
      rightWing.add(rInner, rTip);

      const leftWing = new THREE.Group();
      const lInner = new THREE.Mesh(innerWingLeftGeo, whiteMat);
      const lTip = new THREE.Mesh(tipWingLeftGeo, blackTipMat);
      leftWing.add(lInner, lTip);

      root.add(body, neck, crown, rightWing, leftWing);
      root.scale.setScalar(1.0 + (i % 3) * 0.18);
      this.cranesGroup.add(root);

      this.cranes.push({
        root,
        leftWing,
        rightWing,
        centerX: (i % 2 === 0 ? -18 : 18) + Math.sin(i * 2.1) * 14,
        centerZ: (i < 4 ? -12 : 12) + Math.cos(i * 1.7) * 14,
        radiusX: 28 + (i % 4) * 9,
        radiusZ: 24 + ((i + 2) % 4) * 9,
        altitude: 19 + (i % 4) * 1.9,
        speed: (0.12 + (i % 3) * 0.035) * (i % 2 === 0 ? 1 : -1),
        phase: i * 0.85,
        flapOffset: i * 1.37,
      });
    }
  }

  private updateCranes(dt: number): void {
    const t = this.elapsedSeconds;
    for (let i = 0; i < this.cranes.length; i++) {
      const c = this.cranes[i]!;
      const ang = c.phase + t * c.speed;
      const x = c.centerX + Math.cos(ang) * c.radiusX;
      const z = c.centerZ + Math.sin(ang) * c.radiusZ;
      const vx = -Math.sin(ang) * c.radiusX * c.speed;
      const vz = Math.cos(ang) * c.radiusZ * c.speed;
      const y = c.altitude + Math.sin(t * 0.85 + c.flapOffset) * 0.72;

      c.root.position.set(x, y, z);
      c.root.rotation.y = Math.atan2(vx, vz);
      c.root.rotation.z = c.speed > 0 ? -0.15 : 0.15;

      // Graceful crane wingbeats + serene gliding
      const glideCycle = Math.sin(t * 0.72 + c.flapOffset);
      const flapAmp = glideCycle > -0.15 ? 0.44 : 0.06;
      const flapAngle = Math.sin(t * 8.2 + c.flapOffset) * flapAmp + 0.05;
      c.rightWing.rotation.z = flapAngle;
      c.leftWing.rotation.z = -flapAngle;
    }
    void dt;
  }

  public async loadAssets(onProgress?: LoadProgressCallback): Promise<void> {
    await this.assetManager.loadAll(onProgress);
  }

  public getAnimationDebugStats(): {
    activeUnits: number;
    totalMixers: number;
    loadedReal: number;
    fallbacks: number;
    failedPaths: string[];
    unitClips: Array<{
      id: number;
      kind: UnitEntity['kind'];
      team: TeamId;
      animState: UnitAnimState | null;
      activeClip: string | null;
      clipCount: number;
      actionRunning: boolean;
    }>;
  } {
    const unitClips: Array<{
      id: number;
      kind: UnitEntity['kind'];
      team: TeamId;
      animState: UnitAnimState | null;
      activeClip: string | null;
      clipCount: number;
      actionRunning: boolean;
    }> = [];

    for (const vis of this.unitVisuals.values()) {
      if (!vis.group.visible) continue;
      unitClips.push({
        id: vis.id,
        kind: vis.kind,
        team: vis.team,
        animState: vis.currentState,
        activeClip: vis.activeAction ? vis.activeAction.getClip().name : null,
        clipCount: vis.actions.size,
        actionRunning: vis.activeAction ? vis.activeAction.isRunning() : false,
      });
    }

    const loadSummary = this.assetManager.getLoadSummary();
    return {
      activeUnits: unitClips.length,
      totalMixers: this.unitVisuals.size + this.animalVisuals.size,
      loadedReal: loadSummary.loadedReal,
      fallbacks: loadSummary.fallbacks,
      failedPaths: loadSummary.failedPaths,
      unitClips,
    };
  }

  public async setMap(map: TerrainMapLike): Promise<void> {
    this.lastLocalSimTick = -1;
    this.lastRemoteTick = -1;
    this.remoteClock = 0;
    this.remoteClockInit = false;
    this.clearVisualPools();
    this.clearMapDecor();
    this.setBuildGhost(null);
    this.setBrushTargetRing(null);
    this.setHeroSkillPreview(null);

    if (this.terrainRenderer) {
      this.scene.remove(this.terrainRenderer.group);
      this.terrainRenderer.dispose();
      this.terrainRenderer = null;
    }
    if (this.waterRenderer) {
      this.scene.remove(this.waterRenderer.mesh);
      this.waterRenderer.dispose();
      this.waterRenderer = null;
    }

    this.map = map;
    this.cameraController.setGroundHeightSampler((x, z) => map.sampleHeight(x, z), map.worldSize * 0.5);
    this.vfx.setGroundHeightSampler((x, z) => map.sampleHeight(x, z));

    const terrain = new TerrainRenderer(map);
    this.terrainRenderer = terrain;
    this.scene.add(terrain.group);

    this.uFoliageFogMap.value = terrain.getFogTexture();
    this.uFoliageWorldSize.value = map.worldSize;
    this.uFoliageWorldHalf.value = map.worldSize * 0.5;
    this.uFoliageWorldHalf.value = map.worldSize * 0.5;

    const water = new WaterRenderer(map, terrain.getFogTexture(), this.sunDirection, this.sunLight.color);
    this.waterRenderer = water;
    this.scene.add(water.mesh);

    this.buildMapDecor(map);
    this.positionNightLanternLights(map);
    this.setQuality(this.quality, true);
    this.updateDayNightCycle(0);

    await terrain.loadTextures();
    this.prewarm();
  }

  private positionNightLanternLights(map: TerrainMapLike): void {
    const basePos = map.playerBase ?? { x: -54, z: 52 };
    const positions: Array<{ x: number; y: number; z: number }> = [
      { x: basePos.x, y: map.sampleHeight(basePos.x, basePos.z) + 4.2, z: basePos.z },
    ];
    if (map.fords && map.fords.length > 0) {
      for (let i = 0; i < Math.min(2, map.fords.length); i++) {
        const ford = map.fords[i]!;
        positions.push({ x: ford.x, y: map.waterLevel + 3.4, z: ford.z });
      }
    }
    while (positions.length < 3) {
      const idx = positions.length;
      const fx = idx === 1 ? -18 : 18;
      const fz = idx === 1 ? -18 : 18;
      positions.push({ x: fx, y: map.sampleHeight(fx, fz) + 3.4, z: fz });
    }
    for (let i = 0; i < this.nightLanternLights.length; i++) {
      const p = positions[i]!;
      this.nightLanternLights[i]!.position.set(p.x, p.y, p.z);
    }
  }

  private clearMapDecor(): void {
    this.decorGroup.clear();
    for (const arr of [this.grassChunks, this.flowersChunks, this.reedsChunks, this.pebblesChunks]) {
      for (let i = 0; i < arr.length; i++) {
        arr[i]!.mesh.dispose();
      }
      arr.length = 0;
    }
    this.fogDecorItems.length = 0;
    this.lastDecorFogVersion = -1;
    this.fireflyMesh = null;
    this.fireflyMat = null;
    for (const d of this.decorDisposables) {
      d.dispose();
    }
    this.decorDisposables.length = 0;
  }

  private buildChunkedFoliage(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: Array<{ matrix: THREE.Matrix4; color: THREE.Color; x: number; y: number; z: number }>,
    worldSize: number,
    outChunks: FoliageChunkEntry[],
  ): void {
    const grid = 3;
    const half = worldSize * 0.5;
    const buckets: Array<typeof items> = Array.from({ length: grid * grid }, () => []);
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      const cx = clamp(Math.floor(((it.x + half) / worldSize) * grid), 0, grid - 1);
      const cz = clamp(Math.floor(((it.z + half) / worldSize) * grid), 0, grid - 1);
      buckets[cz * grid + cx]!.push(it);
    }
    for (let b = 0; b < buckets.length; b++) {
      const list = buckets[b]!;
      if (list.length === 0) continue;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      im.castShadow = false;
      im.receiveShadow = true;
      im.frustumCulled = true;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < list.length; i++) {
        const it = list[i]!;
        im.setMatrixAt(i, it.matrix);
        im.setColorAt(i, it.color);
        if (it.x < minX) minX = it.x;
        if (it.x > maxX) maxX = it.x;
        if (it.y < minY) minY = it.y;
        if (it.y > maxY) maxY = it.y;
        if (it.z < minZ) minZ = it.z;
        if (it.z > maxZ) maxZ = it.z;
      }
      im.count = list.length;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      const centerX = (minX + maxX) * 0.5;
      const centerY = (minY + maxY) * 0.5;
      const centerZ = (minZ + maxZ) * 0.5;
      const radius = Math.hypot(maxX - centerX, maxY - centerY, maxZ - centerZ) + 2.5;
      im.boundingSphere = new THREE.Sphere(new THREE.Vector3(centerX, centerY, centerZ), radius);
      im.matrixAutoUpdate = false;
      im.updateMatrix();
      this.decorGroup.add(im);
      outChunks.push({ mesh: im, maxCount: list.length });
    }
  }

  private createFoliageMaterial(
    windStrength: number,
    fadeStart: number,
    fadeEnd: number,
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uFoliageTime;
      shader.uniforms.uFogMap = this.uFoliageFogMap;
      shader.uniforms.uWorldSize = this.uFoliageWorldSize;
      shader.uniforms.uWorldHalf = this.uFoliageWorldHalf;

      shader.vertexShader =
        `uniform float uTime;
        varying vec2 vFoliageMapUv;
        varying vec3 vFoliageWorldPos;
        varying float vFoliageLocalY;
        uniform float uWorldSize;
        uniform float uWorldHalf;\n` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFoliageLocalY = transformed.y;
        #ifdef USE_INSTANCING
          vec4 fWorld = modelMatrix * instanceMatrix * vec4( transformed, 1.0 );
        #else
          vec4 fWorld = modelMatrix * vec4( transformed, 1.0 );
        #endif
        vFoliageWorldPos = fWorld.xyz;
        vFoliageMapUv = clamp( ( fWorld.xz + uWorldHalf ) / uWorldSize, vec2( 0.004 ), vec2( 0.996 ) );
        float distF = length( cameraPosition - fWorld.xyz );
        float distFade = 1.0 - smoothstep( ${fadeStart.toFixed(1)}, ${fadeEnd.toFixed(1)}, distF );
        transformed *= distFade;
        float swayWeight = max( 0.0, transformed.y );
        vec2 windDir = normalize( vec2( 0.82, 0.57 ) );
        float windAlong = dot( fWorld.xz, windDir );
        float gustBase = sin( uTime * 0.85 - windAlong * 0.14 + sin( fWorld.x * 0.06 + fWorld.z * 0.05 ) * 1.2 );
        float gustMacro = gustBase * gustBase;
        float swayPhase = windAlong * 0.48 + fWorld.z * 0.22;
        float flutter = sin( uTime * 2.15 + swayPhase ) * ${(windStrength * 0.85).toFixed(4)} + cos( uTime * 3.4 + swayPhase * 1.65 ) * ${(windStrength * 0.32).toFixed(4)};
        float gustPush = gustMacro * ${(windStrength * 0.72).toFixed(4)};
        float bend = ( ( 0.35 + 0.95 * gustMacro ) * flutter + gustPush ) * swayWeight;
        transformed.x += windDir.x * bend;
        transformed.z += windDir.y * bend;
        transformed.y -= abs( bend ) * 0.16;`,
      );

      shader.fragmentShader =
        `uniform sampler2D uFogMap;
        varying vec2 vFoliageMapUv;
        varying vec3 vFoliageWorldPos;
        varying float vFoliageLocalY;

        float fHash( vec2 p ) {
          p = fract( p * vec2( 127.1, 311.7 ) );
          p += dot( p, p + 34.23 );
          return fract( p.x * p.y );
        }
        float fNoise( vec2 p ) {
          vec2 i = floor( p );
          vec2 f = fract( p );
          vec2 u = f * f * ( 3.0 - 2.0 * f );
          return mix(
            mix( fHash( i ), fHash( i + vec2( 1.0, 0.0 ) ), u.x ),
            mix( fHash( i + vec2( 0.0, 1.0 ) ), fHash( i + vec2( 1.0, 1.0 ) ), u.x ),
            u.y
          );
        }\n` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float fAlbedoLum = max( 0.04, dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) ) );
        float fDirectLum = dot( reflectedLight.directDiffuse, vec3( 0.299, 0.587, 0.114 ) );
        float fLightLvl = clamp( fDirectLum / fAlbedoLum, 0.0, 1.6 );
        float fBand = smoothstep( 0.16, 0.34, fLightLvl );
        reflectedLight.directDiffuse *= mix( 0.45, 1.18, fBand );
        reflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse * vec3( 0.78, 0.86, 1.10 ), reflectedLight.indirectDiffuse * 1.08, fBand );`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `// Soft painterly watercolor grass strokes (delicate rooted shadow, zero harsh black shimmer!)
        float fBaseInk = 1.0 - smoothstep( 0.0, 0.16, vFoliageLocalY );
        float fRim = 1.0 - clamp( abs( dot( normalize( normal ), normalize( vViewPosition ) ) ), 0.0, 1.0 );
        float fEdgeInk = smoothstep( 0.72, 0.94, fRim );
        float fInkMask = clamp( max( fBaseInk * 0.34, fEdgeInk * 0.18 ), 0.0, 0.42 );
        outgoingLight = mix( outgoingLight, vec3( 0.032, 0.052, 0.036 ), fInkMask );
        #include <opaque_fragment>`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        float fogRawF = texture2D( uFogMap, vFoliageMapUv ).r * 255.0;
        float exploredF = smoothstep( 0.15, 0.85, fogRawF );
        float visibleF = smoothstep( 1.15, 1.85, fogRawF );
        float lumaF = dot( gl_FragColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
        vec3 memoryF = mix( vec3( lumaF ) * vec3( 0.74, 0.70, 0.65 ), gl_FragColor.rgb * vec3( 0.64, 0.68, 0.80 ), 0.52 );
        vec2 fScroll = vFoliageWorldPos.xz * 0.042;
        float fWarp = fNoise( fScroll + vec2( 3.1, 7.4 ) );
        float fCloudRaw = fNoise( fScroll * 1.7 + vec2( fWarp * 1.9, -fWarp * 1.5 ) );
        float fCloud = smoothstep( 0.32, 0.76, fCloudRaw );
        float fInkA = smoothstep( 0.35, 0.42, fCloudRaw ) * ( 1.0 - smoothstep( 0.43, 0.51, fCloudRaw ) );
        float fInkB = smoothstep( 0.62, 0.68, fCloudRaw ) * ( 1.0 - smoothstep( 0.69, 0.76, fCloudRaw ) );
        vec3 shroudF = mix( vec3( 0.865, 0.802, 0.675 ) * ( 1.0 + ( fWarp - 0.5 ) * 0.08 ), vec3( 0.50, 0.43, 0.36 ), fCloud * 0.54 );
        shroudF = mix( shroudF, vec3( 0.16, 0.125, 0.110 ), clamp( fInkA + fInkB * 0.65, 0.0, 1.0 ) * 0.62 );
        gl_FragColor.rgb = mix( shroudF, mix( memoryF, gl_FragColor.rgb, visibleF ), exploredF );`,
      );
    };
    mat.customProgramCacheKey = () => `okami-foliage-brush-v5-${windStrength.toFixed(2)}`;
    return mat;
  }

  private buildMapDecor(map: TerrainMapLike): void {
    const rng = createSeededRng(42077);
    const half = map.worldSize * 0.5;
    const n = map.gridSize;
    const cell = map.cellSize;

    const sampleBiomeAt = (x: number, z: number): { grass: number; mud: number; road: number; rock: number } => {
      const cx = clamp(Math.floor((x + half) / cell), 0, n - 1);
      const cz = clamp(Math.floor((z + half) / cell), 0, n - 1);
      const b = (cz * n + cx) * 4;
      return {
        grass: (map.biomeWeights[b] ?? 0) / 255,
        mud: (map.biomeWeights[b + 1] ?? 0) / 255,
        road: (map.biomeWeights[b + 2] ?? 0) / 255,
        rock: (map.biomeWeights[b + 3] ?? 0) / 255,
      };
    };

    const isInBuildingClearing = (x: number, z: number): boolean => {
      if (map.initialBuildings) {
        for (let i = 0; i < map.initialBuildings.length; i++) {
          const b = map.initialBuildings[i]!;
          if (Math.hypot(x - b.x, z - b.z) < 5.5) return true;
        }
      } else {
        if (Math.hypot(x + 54, z - 52) < 6.5 || Math.hypot(x - 54, z + 52) < 6.5) return true;
      }
      return false;
    };

    // 1. ~2,200 Ōkami Tapered Painterly Grass Brush-Fans (3x3 spatial frustum-culled chunks!)
    const grassGeo = createGrassTuftGeometry();
    const grassMat = this.createFoliageMaterial(0.085, 52, 82);

    const grassTarget = 1400;
    const dummy = new THREE.Object3D();
    const grassItems: Array<{ matrix: THREE.Matrix4; color: THREE.Color; x: number; y: number; z: number }> = [];
    let attempts = 0;

    while (grassItems.length < grassTarget && attempts < grassTarget * 7) {
      attempts++;
      const x = (rng() * 2 - 1) * (half - 3.5);
      const z = (rng() * 2 - 1) * (half - 3.5);
      const h = map.sampleHeight(x, z);
      if (h < map.waterLevel + 0.35 || h > 4.6) continue;

      const bw = sampleBiomeAt(x, z);
      if (bw.grass < 0.40 || bw.road > 0.22 || bw.rock > 0.35) continue;
      if (isInBuildingClearing(x, z)) continue;

      const s = 0.78 + rng() * 0.62;
      dummy.position.set(x, h - 0.02, z);
      dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
      dummy.scale.set(s, s * (0.88 + rng() * 0.38), s);
      dummy.updateMatrix();

      const tintRoll = rng();
      const c = new THREE.Color();
      if (tintRoll > 0.86) {
        c.setHex(0xdfd068);
      } else if (tintRoll > 0.45) {
        c.setHex(0xb4eb7c);
      } else {
        c.setHex(0x88cf74);
      }
      grassItems.push({ matrix: dummy.matrix.clone(), color: c, x, y: h, z });
    }
    this.buildChunkedFoliage(grassGeo, grassMat, grassItems, map.worldSize, this.grassChunks);
    this.decorDisposables.push(grassGeo, grassMat);

    // 1b. ~480 Crimson Higanbana Spider Lilies (彼岸花) in 3x3 spatial frustum-culled chunks
    const flowerGeo = createHiganbanaFlowerGeometry();
    const flowerMat = this.createFoliageMaterial(0.085, 56, 90);
    const flowersTarget = 480;
    const flowerItems: Array<{ matrix: THREE.Matrix4; color: THREE.Color; x: number; y: number; z: number }> = [];
    attempts = 0;
    while (flowerItems.length < flowersTarget && attempts < flowersTarget * 12) {
      attempts++;
      const x = (rng() * 2 - 1) * (half - 4.0);
      const z = (rng() * 2 - 1) * (half - 4.0);
      const h = map.sampleHeight(x, z);
      if (h < map.waterLevel + 0.42 || h > 4.4) continue;

      const bw = sampleBiomeAt(x, z);
      if (bw.grass < 0.44 || bw.road > 0.18 || bw.rock > 0.30) continue;
      if (isInBuildingClearing(x, z)) continue;

      const s = 0.82 + rng() * 0.52;
      dummy.position.set(x, h - 0.02, z);
      dummy.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      dummy.scale.set(s, s * (0.9 + rng() * 0.32), s);
      dummy.updateMatrix();

      const fRoll = rng();
      const c = new THREE.Color();
      if (fRoll > 0.84) {
        c.setHex(0xffe9b5);
      } else if (fRoll > 0.50) {
        c.setHex(0xffffff);
      } else {
        c.setHex(0xffe0e8);
      }
      flowerItems.push({ matrix: dummy.matrix.clone(), color: c, x, y: h, z });
    }
    this.buildChunkedFoliage(flowerGeo, flowerMat, flowerItems, map.worldSize, this.flowersChunks);
    this.decorDisposables.push(flowerGeo, flowerMat);

    // 2. ~750 Tapered Pointed Riverbank Reeds & Floating Lotus Flowers (zero rectangular quads)
    const reedParts: THREE.BufferGeometry[] = [];
    const reedSpecs = [
      { h: 0.82, w: 0.052, yaw: 0.25, tilt: 0.14, arch: 0.10, rOff: 0.05 },
      { h: 1.08, w: 0.058, yaw: 1.52, tilt: 0.11, arch: 0.14, rOff: 0.03 },
      { h: 0.94, w: 0.050, yaw: 2.78, tilt: 0.16, arch: 0.11, rOff: 0.06 },
      { h: 1.18, w: 0.060, yaw: 4.02, tilt: 0.09, arch: 0.15, rOff: 0.02 },
      { h: 0.76, w: 0.046, yaw: 5.28, tilt: 0.17, arch: 0.09, rOff: 0.05 },
    ];
    for (const rs of reedSpecs) {
      reedParts.push(
        createTaperedBladeGeometry({
          baseWidth: rs.w,
          height: rs.h,
          yaw: rs.yaw,
          outTilt: rs.tilt,
          arch: rs.arch,
          radialOffset: rs.rOff,
          segments: 4,
          baseHex: 0x1c4e2d,
          midHex: 0x4b9342,
          tipHex: 0x99de66,
        }),
      );
    }
    // Floating rounded lotus pad + tapered star-petal lotus blossom
    const lotusPad = new THREE.CylinderGeometry(0.21, 0.21, 0.025, 9);
    lotusPad.translate(0.18, 0.045, 0.14);
    reedParts.push(addVertexColors(lotusPad, 0x266b40, 0x52ad68));

    for (let p = 0; p < 6; p++) {
      const petal = createTaperedBladeGeometry({
        baseWidth: 0.058,
        height: 0.11,
        yaw: (p * Math.PI) / 3,
        outTilt: 0.09,
        arch: 0.03,
        radialOffset: 0.012,
        yOffset: 0.065,
        segments: 3,
        baseHex: 0xf482ac,
        midHex: 0xffc8de,
        tipHex: 0xfff5f9,
      });
      petal.translate(0.18, 0, 0.14);
      reedParts.push(petal);
    }

    const reedsGeo = mergeGeometries(reedParts)!;
    for (const p of reedParts) p.dispose();
    const reedsMat = this.createFoliageMaterial(0.115, 62, 98);

    const reedsTarget = 750;
    const reedItems: Array<{ matrix: THREE.Matrix4; color: THREE.Color; x: number; y: number; z: number }> = [];
    attempts = 0;
    while (reedItems.length < reedsTarget && attempts < reedsTarget * 28) {
      attempts++;
      const x = (rng() * 2 - 1) * (half - 4);
      const z = (rng() * 2 - 1) * (half - 4);
      if (Math.abs(x - z) > 38) continue;
      const h = map.sampleHeight(x, z);
      if (h < map.waterLevel - 0.14 || h > map.waterLevel + 0.56) continue;

      const bw = sampleBiomeAt(x, z);
      if (bw.road > 0.38) continue;

      const s = 0.78 + rng() * 0.55;
      dummy.position.set(x, h - 0.04, z);
      dummy.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      dummy.scale.set(s, s * (0.85 + rng() * 0.35), s);
      dummy.updateMatrix();
      const c = new THREE.Color();
      if (rng() > 0.72) {
        c.setHex(0xffdfeb);
      } else {
        c.setRGB(0.84 + rng() * 0.22, 0.94 + rng() * 0.18, 0.80 + rng() * 0.15);
      }
      reedItems.push({ matrix: dummy.matrix.clone(), color: c, x, y: h, z });
    }
    this.buildChunkedFoliage(reedsGeo, reedsMat, reedItems, map.worldSize, this.reedsChunks);
    this.decorDisposables.push(reedsGeo, reedsMat);

    // 3. ~550 Ink-Contoured Mossy River Stones & Pebbles (3x3 spatial frustum-culled chunks)
    const pMain = new THREE.DodecahedronGeometry(0.18, 0);
    pMain.scale(1.2, 0.58, 0.95);
    const pSide = new THREE.DodecahedronGeometry(0.11, 0);
    pSide.scale(1.1, 0.65, 1.0);
    pSide.translate(0.18, -0.02, 0.11);
    const pebbleGeo = mergeGeometries([
      addVertexColors(pMain, 0x455469, 0x8ea198),
      addVertexColors(pSide, 0x3b485c, 0x7c8e8a),
    ])!;
    const pebbleMat = this.createFoliageMaterial(0.0, 60, 96);

    const pebblesTarget = 550;
    const pebbleItems: Array<{ matrix: THREE.Matrix4; color: THREE.Color; x: number; y: number; z: number }> = [];
    attempts = 0;
    while (pebbleItems.length < pebblesTarget && attempts < pebblesTarget * 18) {
      attempts++;
      const x = (rng() * 2 - 1) * (half - 3.5);
      const z = (rng() * 2 - 1) * (half - 3.5);
      const h = map.sampleHeight(x, z);
      if (h < map.waterLevel - 0.08) continue;

      const bw = sampleBiomeAt(x, z);
      const isRoadside = bw.road >= 0.12 && bw.road <= 0.55;
      const isRiverbank = h <= map.waterLevel + 0.72;
      const isRocky = bw.rock >= 0.25;
      if (!isRoadside && !isRiverbank && !isRocky) continue;

      const s = 0.65 + rng() * 0.95;
      dummy.position.set(x, h + 0.02, z);
      dummy.rotation.set((rng() - 0.5) * 0.3, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
      dummy.scale.set(s, s * (0.7 + rng() * 0.45), s);
      dummy.updateMatrix();
      const v = 0.78 + rng() * 0.28;
      const c = new THREE.Color().setRGB(v * 0.92, v * 0.98, v * 1.02);
      pebbleItems.push({ matrix: dummy.matrix.clone(), color: c, x, y: h, z });
    }
    this.buildChunkedFoliage(pebbleGeo, pebbleMat, pebbleItems, map.worldSize, this.pebblesChunks);
    this.decorDisposables.push(pebbleGeo, pebbleMat);

    // 4. Vermilion Drum Bridges, Stone Lanterns & Sacred Torii Gates
    this.buildJapaneseLandmarks(map, rng);
  }

  private fitPropToSpan(obj: THREE.Object3D, targetSpan: number): void {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const span = Math.max(0.25, box.max.x - box.min.x, box.max.z - box.min.z);
    const scale = clamp(targetSpan / span, 0.25, 4.0);
    obj.scale.setScalar(scale);
    obj.updateMatrixWorld(true);
  }

  private buildJapaneseLandmarks(map: TerrainMapLike, rng: () => number): void {
    const landmarkAnchors: Array<{ x: number; y: number; z: number }> = [];
    const placedPositions: Array<{ x: number; z: number }> = [];
    const half = map.worldSize * 0.5;
    const fords = map.fords;

    const isSafeLandmarkSpot = (x: number, z: number, minClearing = 2.6): boolean => {
      if (Math.abs(x) > half - 6 || Math.abs(z) > half - 6) return false;
      const h = map.sampleHeight(x, z);
      if (h < map.waterLevel + 0.35) return false;

      if (fords) {
        for (let f = 0; f < fords.length; f++) {
          const ford = fords[f]!;
          if (Math.hypot(x - ford.x, z - ford.z) < 6.4) return false;
        }
      }

      if (map.initialBuildings) {
        for (let i = 0; i < map.initialBuildings.length; i++) {
          const b = map.initialBuildings[i]!;
          if (Math.hypot(x - b.x, z - b.z) < 5.0) return false;
        }
      }

      for (let i = 0; i < placedPositions.length; i++) {
        const p = placedPositions[i]!;
        if (Math.hypot(x - p.x, z - p.z) < minClearing) return false;
      }
      return true;
    };

    const disableShadowCasting = (root: THREE.Object3D): void => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).castShadow = false;
        }
      });
    };

    const placeJizoShrine = (x: number, z: number, yaw: number): boolean => {
      if (!isSafeLandmarkSpot(x, z, 2.8)) return false;
      const y = map.sampleHeight(x, z);
      const jizo = this.assetManager.cloneAnimatedModel(JIZO_SHRINE_PATH, null).scene;
      disableShadowCasting(jizo);
      this.fitPropToSpan(jizo, 1.55);
      jizo.position.set(x, y, z);
      jizo.rotation.y = yaw;
      jizo.visible = false;
      this.decorGroup.add(jizo);
      this.fogDecorItems.push({ obj: jizo, x, z });
      placedPositions.push({ x, z });
      landmarkAnchors.push({ x, y: y + 0.9, z });
      return true;
    };

    const placeChochinStand = (x: number, z: number, yaw: number): boolean => {
      if (!isSafeLandmarkSpot(x, z, 2.5)) return false;
      const y = map.sampleHeight(x, z);
      const chochin = this.assetManager.cloneAnimatedModel(CHOCHIN_STAND_PATH, null).scene;
      disableShadowCasting(chochin);
      this.fitPropToSpan(chochin, 2.9);
      chochin.position.set(x, y, z);
      chochin.rotation.y = yaw;
      chochin.visible = false;
      this.decorGroup.add(chochin);
      this.fogDecorItems.push({ obj: chochin, x, z });
      placedPositions.push({ x, z });
      landmarkAnchors.push({ x, y: y + 1.5, z });
      return true;
    };

    let jizoCount = 0;
    let chochinCount = 0;

    if (fords && fords.length > 0) {
      const boulderMat = new THREE.MeshStandardMaterial({ color: 0x5c687c, roughness: 0.88 });
      this.assetManager.applyOkamiMaterial(boulderMat);
      const rockGeo = new THREE.DodecahedronGeometry(0.55, 1);
      this.decorDisposables.push(boulderMat, rockGeo);

      for (let f = 0; f < fords.length; f++) {
        const ford = fords[f]!;
        let angle = ford.angle;
        if (angle === undefined) {
          let bestAngle = -Math.PI * 0.25;
          let bestScore = -Infinity;
          for (let s = 0; s < 16; s++) {
            const a = (s / 16) * Math.PI;
            const hA = map.sampleHeight(ford.x + Math.sin(a) * 8, ford.z + Math.cos(a) * 8);
            const hB = map.sampleHeight(ford.x - Math.sin(a) * 8, ford.z - Math.cos(a) * 8);
            const score = hA + hB;
            if (score > bestScore) {
              bestScore = score;
              bestAngle = a;
            }
          }
          angle = bestAngle;
        }

        // Crossing axis along local +Z when rotated by angle
        const fwdX = Math.sin(angle);
        const fwdZ = Math.cos(angle);
        const sideX = Math.cos(angle);
        const sideZ = -Math.sin(angle);

        const fordGroup = new THREE.Group();

        // Vermilion Japanese Drum Bridge (太鼓橋) spanning cleanly across the river
        const bridge = this.assetManager.cloneAnimatedModel(DRUM_BRIDGE_PATH, null).scene;
        this.fitPropToSpan(bridge, 11.2);
        bridge.position.set(ford.x, map.waterLevel + 0.04, ford.z);
        bridge.rotation.y = angle;
        fordGroup.add(bridge);
        landmarkAnchors.push({ x: ford.x, y: map.waterLevel + 1.4, z: ford.z });

        // 2 warm glowing Stone Lanterns (石灯籠) flanking each bridge end
        for (const endSign of [-1, 1] as const) {
          for (const sideSign of [-1, 1] as const) {
            const lx = ford.x + fwdX * (endSign * 5.8) + sideX * (sideSign * 3.1);
            const lz = ford.z + fwdZ * (endSign * 5.8) + sideZ * (sideSign * 3.1);
            const ly = map.sampleHeight(lx, lz);
            const lantern = this.assetManager.cloneAnimatedModel(STONE_LANTERN_PATH, null).scene;
            disableShadowCasting(lantern);
            this.fitPropToSpan(lantern, 1.15);
            lantern.position.set(lx, ly, lz);
            lantern.rotation.y = angle + (sideSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
            fordGroup.add(lantern);
          }
        }

        // Kunitsu-Gami Chōchin paper-lantern stand & scenic Jizō shrine beside bridge approaches
        const chSide = f % 2 === 0 ? 1 : -1;
        const cx = ford.x + fwdX * 7.6 + sideX * (chSide * 3.8);
        const cz = ford.z + fwdZ * 7.6 + sideZ * (chSide * 3.8);
        if (chochinCount < 6 && placeChochinStand(cx, cz, angle - chSide * Math.PI * 0.4)) {
          chochinCount++;
        }

        const jx = ford.x - fwdX * 8.1 - sideX * (chSide * 4.9);
        const jz = ford.z - fwdZ * 8.1 - sideZ * (chSide * 4.9);
        if (jizoCount < 8 && placeJizoShrine(jx, jz, angle + chSide * Math.PI * 0.35)) {
          jizoCount++;
        }

        // Ink-contoured mossy riverside boulders flanking the bridge approaches (shader sumi-e ink rim, zero extra outline draw calls!)
        for (let b = 0; b < 6; b++) {
          const sideSign = b % 2 === 0 ? 1 : -1;
          const alongOff = (rng() - 0.5) * 9.5;
          const sideOff = sideSign * (4.3 + rng() * 1.6);
          const bx = ford.x + fwdX * alongOff + sideX * sideOff;
          const bz = ford.z + fwdZ * alongOff + sideZ * sideOff;
          const by = map.sampleHeight(bx, bz);
          const rock = new THREE.Mesh(rockGeo, boulderMat);
          const rs = 0.65 + rng() * 0.75;
          rock.position.set(bx, by + 0.12, bz);
          rock.scale.set(rs * 1.25, rs * 0.68, rs);
          rock.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
          rock.castShadow = false;
          rock.receiveShadow = true;
          rock.matrixAutoUpdate = false;
          rock.updateMatrix();
          fordGroup.add(rock);
        }

        fordGroup.visible = false;
        this.decorGroup.add(fordGroup);
        this.fogDecorItems.push({ obj: fordGroup, x: ford.x, z: ford.z });
      }
    }

    // Proud Vermilion Torii Gates (鳥居) framing temple paths / sacred groves + flanking Jizō & Chōchin
    const toriiSpots = map.toriiSpots;
    if (toriiSpots && toriiSpots.length > 0) {
      for (let i = 0; i < toriiSpots.length; i++) {
        const spot = toriiSpots[i]!;
        const toriiYaw = spot.rotation ?? spot.angle ?? Math.PI * 0.25;
        const torii = this.assetManager.cloneAnimatedModel(TORII_GATE_PATH, null).scene;
        this.fitPropToSpan(torii, 5.4);
        const ty = map.sampleHeight(spot.x, spot.z);
        torii.position.set(spot.x, ty, spot.z);
        torii.rotation.y = toriiYaw;
        torii.visible = false;
        this.decorGroup.add(torii);
        this.fogDecorItems.push({ obj: torii, x: spot.x, z: spot.z });
        placedPositions.push({ x: spot.x, z: spot.z });
        landmarkAnchors.push({ x: spot.x, y: ty + 2.2, z: spot.z });

        const tFwdX = Math.sin(toriiYaw);
        const tFwdZ = Math.cos(toriiYaw);
        const tSideX = Math.cos(toriiYaw);
        const tSideZ = -Math.sin(toriiYaw);

        // Place Jizō Shrines beside each Torii Gate
        for (const sSign of [-1, 1] as const) {
          if (jizoCount >= 8) break;
          const jx = spot.x + tSideX * (sSign * 3.8) + tFwdX * (sSign * 1.1);
          const jz = spot.z + tSideZ * (sSign * 3.8) + tFwdZ * (sSign * 1.1);
          if (placeJizoShrine(jx, jz, toriiYaw - sSign * 0.35)) {
            jizoCount++;
          }
        }

        // Place Chōchin Stands flanking Torii approach path
        if (chochinCount < 6) {
          const sSign = i % 2 === 0 ? 1 : -1;
          const cx = spot.x + tSideX * (sSign * 2.9) - tFwdX * 3.3;
          const cz = spot.z + tSideZ * (sSign * 2.9) - tFwdZ * 3.3;
          if (placeChochinStand(cx, cz, toriiYaw + sSign * Math.PI * 0.45)) {
            chochinCount++;
          }
        }
      }
    }

    // Scenic valley bends for remaining Jizō Shrines (target 6-8 total) & Chōchin Stands (target 4-6 total)
    const scenicJizoCandidates: Array<{ x: number; z: number; yaw: number }> = [
      { x: -34, z: 32, yaw: 0.7 },
      { x: 34, z: -32, yaw: -2.4 },
      { x: -12, z: -26, yaw: 1.2 },
      { x: 14, z: 26, yaw: -1.9 },
      { x: -46, z: 12, yaw: 0.4 },
      { x: 46, z: -12, yaw: 3.5 },
      { x: -24, z: 48, yaw: 0.2 },
      { x: 24, z: -48, yaw: 3.3 },
    ];
    for (let i = 0; i < scenicJizoCandidates.length && jizoCount < 7; i++) {
      const c = scenicJizoCandidates[i]!;
      if (placeJizoShrine(c.x, c.z, c.yaw)) {
        jizoCount++;
      }
    }

    const scenicChochinCandidates: Array<{ x: number; z: number; yaw: number }> = [
      { x: -41, z: 39, yaw: 0.8 },
      { x: 41, z: -39, yaw: -2.3 },
      { x: -26, z: -15, yaw: 0.5 },
      { x: 26, z: 15, yaw: -2.6 },
      { x: -19, z: 22, yaw: 1.1 },
    ];
    for (let i = 0; i < scenicChochinCandidates.length && chochinCount < 5; i++) {
      const c = scenicChochinCandidates[i]!;
      if (placeChochinStand(c.x, c.z, c.yaw)) {
        chochinCount++;
      }
    }

    // 96 Luminous Gold-Vermilion Kagura Spirit Fireflies (蛍, 1 InstancedMesh draw call)
    // 220 GPU-driven Luminous Gold-Vermilion Kagura Spirit Fireflies (蛍, 1 InstancedMesh draw call)
    if (landmarkAnchors.length === 0) {
      landmarkAnchors.push({ x: 0, y: 1.6, z: 0 });
    }
    const fireflyGeo = new THREE.PlaneGeometry(0.32, 0.32);
    const anchorRadiusArr = new Float32Array(KAGURA_FIREFLY_COUNT * 4);
    const paramsArr = new Float32Array(KAGURA_FIREFLY_COUNT * 4);
    for (let i = 0; i < KAGURA_FIREFLY_COUNT; i++) {
      const anchor = landmarkAnchors[i % landmarkAnchors.length]!;
      const o = i * 4;
      anchorRadiusArr[o] = anchor.x;
      anchorRadiusArr[o + 1] = anchor.y;
      anchorRadiusArr[o + 2] = anchor.z;
      anchorRadiusArr[o + 3] = 1.4 + rng() * 4.6;

      paramsArr[o] = 0.35 + rng() * 2.5;
      paramsArr[o + 1] = (0.45 + rng() * 0.65) * (rng() > 0.5 ? 1 : -1);
      paramsArr[o + 2] = rng() * Math.PI * 2;
      paramsArr[o + 3] = 0.72 + rng() * 0.65;
    }
    fireflyGeo.setAttribute(
      'aAnchorRadius',
      new THREE.InstancedBufferAttribute(anchorRadiusArr, 4),
    );
    fireflyGeo.setAttribute(
      'aParams',
      new THREE.InstancedBufferAttribute(paramsArr, 4),
    );

    const fireflyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.uFireflyTime,
        uNightGlow: this.uFireflyNightGlow,
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        attribute vec4 aAnchorRadius;
        attribute vec4 aParams;
        uniform float uTime;
        uniform float uNightGlow;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vUv = uv;
          float ang = aParams.z + uTime * aParams.y;
          vec3 worldCenter = vec3(
            aAnchorRadius.x + cos( ang ) * aAnchorRadius.w,
            aAnchorRadius.y + aParams.x + sin( uTime * 2.1 + aParams.z * 1.7 ) * 0.38,
            aAnchorRadius.z + sin( ang ) * aAnchorRadius.w
          );
          float twinkle = 0.78 + 0.28 * sin( uTime * 4.4 + aParams.z * 2.0 );
          vTwinkle = twinkle;
          vColor = mix( vec3( 1.0, 0.89, 0.48 ), vec3( 1.0, 0.62, 0.34 ), step( 0.66, fract( aParams.z * 7.31 ) ) );
          float phaseScale = 0.55 + uNightGlow * 0.70;
          float finalScale = aParams.w * phaseScale * twinkle;
          vec4 mvCenter = viewMatrix * vec4( worldCenter, 1.0 );
          mvCenter.xy += position.xy * finalScale;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNightGlow;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec2 d = ( vUv - 0.5 ) * 2.0;
          float r2 = dot( d, d );
          if ( r2 > 1.0 ) discard;
          float core = exp( -r2 * 5.2 );
          float halo = exp( -r2 * 1.9 ) * 0.52;
          float alpha = clamp( ( core + halo ) * ( 0.45 + uNightGlow * 0.52 ) * vTwinkle, 0.0, 1.0 );
          vec3 col = mix( vColor, vec3( 1.0, 0.98, 0.88 ), core * 0.65 );
          gl_FragColor = vec4( col * ( 1.15 + uNightGlow * 0.55 ), alpha );
        }
      `,
    });

    const fireflyMesh = new THREE.InstancedMesh(fireflyGeo, fireflyMat, KAGURA_FIREFLY_COUNT);
    fireflyMesh.castShadow = false;
    fireflyMesh.receiveShadow = false;
    fireflyMesh.frustumCulled = false;
    fireflyMesh.renderOrder = 6;
    fireflyMesh.raycast = NOOP_INDICATOR_RAYCAST;

    this.fireflyMesh = fireflyMesh;
    this.fireflyMat = fireflyMat;
    this.decorGroup.add(fireflyMesh);
    this.decorDisposables.push(fireflyGeo, fireflyMat);
    this.updateKaguraFireflies();
  }

  private updateKaguraFireflies(): void {
    if (!this.fireflyMesh || !this.fireflyMat) return;

    const glowFactor = clamp(
      Math.max(this.currentNightFactor, this.currentSunsetWeight * 0.85),
      0,
      1,
    );
    this.uFireflyTime.value = this.elapsedSeconds;
    this.uFireflyNightGlow.value = glowFactor;
    this.fireflyMesh.visible = glowFactor > 0.02 && this.fireflyMesh.count > 0;
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.cameraController.resize(width, height);
  }

  public setBrushTargetRing(power: BrushPowerId | null, x = 0, z = 0): void {
    this.activeBrushTarget = power;
    if (!power) {
      this.brushTargetGroup.visible = false;
      this.brushTargetGroup.scale.setScalar(1);
      return;
    }

    const def = BRUSH_POWERS[power];
    const y = this.map ? this.map.sampleHeight(x, z) : 0;
    this.brushTargetGroup.position.set(x, y + 0.14, z);
    this.brushTargetMesh.scale.setScalar(def.radius);
    switch (power) {
      case 'bloom':
        this.brushTargetMat.color.setHex(0xf2799b);
        this.brushTargetMat.opacity = 0.92;
        break;
      case 'thunder':
        this.brushTargetMat.color.setHex(0xe5b83b);
        this.brushTargetMat.opacity = 0.92;
        break;
      case 'gale':
        this.brushTargetMat.color.setHex(0x46b5a7);
        this.brushTargetMat.opacity = 0.92;
        break;
      case 'sunrise':
        this.brushTargetMat.color.setHex(0xffb838);
        this.brushTargetMat.opacity = 0.98;
        break;
      default:
        this.brushTargetMat.color.set(def.color);
        this.brushTargetMat.opacity = 0.92;
        break;
    }
    this.brushTargetGroup.visible = true;
  }

  public setHeroSkillPreview(preview: HeroSkillPreview | null): void {
    if (!preview) {
      this.heroSkillPreviewActive = false;
      this.heroSkillPreviewGroup.visible = false;
      return;
    }
    this.heroSkillPreviewActive = true;
    this.heroSkillPreviewGroup.visible = true;

    const map = this.map;
    const heroY = map ? map.sampleHeight(preview.heroX, preview.heroZ) : 0;
    const targetY = map ? map.sampleHeight(preview.targetX, preview.targetZ) : 0;
    const activeColor = preview.inRange ? preview.color : 0xff4238;

    // 1. Outer Cast-Range Ring centered on Hero
    this.skillRangeGroup.position.set(preview.heroX, heroY + 0.14, preview.heroZ);
    this.skillRangeRingMesh.scale.setScalar(preview.castRange);
    this.skillRangeFillMesh.scale.setScalar(preview.castRange);
    this.skillRangeRingMat.color.setHex(activeColor);
    this.skillRangeFillMat.color.setHex(activeColor);
    this.skillRangeRingMat.opacity = preview.inRange ? 0.86 : 0.65;

    // 2. Ground AoE / Target Impact Circle
    this.heroSkillPreviewBaseAoe = Math.max(0.6, preview.aoeRadius);
    this.skillAoeGroup.position.set(preview.targetX, targetY + 0.17, preview.targetZ);
    this.skillAoeGroup.scale.setScalar(this.heroSkillPreviewBaseAoe);
    this.skillAoeRingMat.color.setHex(activeColor);
    this.skillAoeFillMat.color.setHex(activeColor);
    this.skillAoeInnerMat.color.setHex(preview.inRange ? 0xffffff : 0xff9888);
    this.skillAoeFillMat.opacity = preview.inRange ? 0.22 : 0.14;

    // 3. Directional Skillshot Beam Strip (for 'line' skills)
    if (preview.shape === 'line') {
      const dx = preview.targetX - preview.heroX;
      const dz = preview.targetZ - preview.heroZ;
      const len = Math.max(2.0, Math.min(preview.castRange, Math.hypot(dx, dz) || preview.castRange));
      const yaw = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : 0;
      const width = Math.max(1.0, preview.lineWidth ?? 2.0);
      const halfW = width * 0.5;

      this.skillLineGroup.visible = true;
      this.skillLineGroup.position.set(preview.heroX, heroY + 0.18, preview.heroZ);
      this.skillLineGroup.rotation.y = yaw;
      this.skillLineStripMesh.scale.set(width, 1, len);
      this.skillLineEdgeL.position.x = -halfW;
      this.skillLineEdgeL.scale.set(1, 1, len);
      this.skillLineEdgeR.position.x = halfW;
      this.skillLineEdgeR.scale.set(1, 1, len);
      this.skillLineArrowMesh.position.z = Math.max(0.6, len - 0.5);
      this.skillLineArrowMesh.scale.set(Math.max(0.85, width * 0.52), 1, 1);

      this.skillLineStripMat.color.setHex(activeColor);
      this.skillLineEdgeMat.color.setHex(activeColor);
      this.skillLineArrowMat.color.setHex(preview.inRange ? 0xffffff : 0xff8a7a);
    } else {
      this.skillLineGroup.visible = false;
    }
  }

  public setFormationDragPreview(
    slots: Array<{ x: number; z: number; role?: 'front' | 'back' }> | null,
    polyline?: Array<{ x: number; z: number }>,
  ): void {
    if (!slots || slots.length === 0) {
      this.formationPreviewGroup.visible = false;
      this.formationSlotMesh.count = 0;
      this.formationLineGeo.setDrawRange(0, 0);
      return;
    }

    this.formationPreviewGroup.visible = true;
    const map = this.map;

    if (polyline && polyline.length >= 2) {
      const lineCount = Math.min(polyline.length, MAX_FORMATION_LINE_POINTS);
      for (let i = 0; i < lineCount; i++) {
        const pt = polyline[i]!;
        const py = (map ? map.sampleHeight(pt.x, pt.z) : 0) + 0.18;
        const base = i * 3;
        this.formationLineBuffer[base] = pt.x;
        this.formationLineBuffer[base + 1] = py;
        this.formationLineBuffer[base + 2] = pt.z;
      }
      this.formationLineGeo.setDrawRange(0, lineCount);
      (this.formationLineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      this.formationLine.visible = true;
    } else {
      this.formationLineGeo.setDrawRange(0, 0);
      this.formationLine.visible = false;
    }

    const slotCount = Math.min(slots.length, MAX_FORMATION_SLOTS);
    this.tmpQuat.identity();
    this.tmpScale.setScalar(1);
    for (let i = 0; i < slotCount; i++) {
      const slot = slots[i]!;
      const sy = (map ? map.sampleHeight(slot.x, slot.z) : 0) + 0.16;
      this.tmpVec3.set(slot.x, sy, slot.z);
      this.tmpMat4.compose(this.tmpVec3, this.tmpQuat, this.tmpScale);
      this.formationSlotMesh.setMatrixAt(i, this.tmpMat4);

      if (slot.role === 'back') {
        this.tmpColor.setHex(0x4edbff);
      } else if (slot.role === 'front') {
        this.tmpColor.setHex(0x52f2a0);
      } else {
        this.tmpColor.setHex(0xffdf66);
      }
      this.formationSlotMesh.setColorAt(i, this.tmpColor);
    }

    this.formationSlotMesh.count = slotCount;
    if (slotCount > 0) {
      this.formationSlotMesh.instanceMatrix.needsUpdate = true;
      if (this.formationSlotMesh.instanceColor) {
        this.formationSlotMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public render(
    dt: number,
    snapshot: SimSnapshot | null,
    fog: FogLike | null,
    simAlpha = 0,
    syncIntervalSec = 0.05,
    isRemoteClient = false,
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    this.smoothRenderDt += (clampedDt - this.smoothRenderDt) * 0.28;
    const camDt = Math.min(0.05, Math.max(0.004, this.smoothRenderDt));
    this.elapsedSeconds += clampedDt;
    this.frameCounter++;

    this.assetManager.update(this.elapsedSeconds);
    this.uFoliageTime.value = this.elapsedSeconds;
    this.updateDayNightCycle(clampedDt);
    this.cameraController.update(camDt);
    this.updateSunShadowFollow();
    if (this.skyDomeMesh) {
      const camPos = this.cameraController.camera.position;
      this.skyDomeMesh.position.set(camPos.x, -14, camPos.z);
    }

    if (this.activeBrushTarget !== null && this.brushTargetGroup.visible) {
      this.brushTargetMesh.rotation.y += clampedDt * (this.activeBrushTarget === 'sunrise' ? 1.25 : 0.9);
      if (this.activeBrushTarget === 'sunrise') {
        const solarPulse = 1.0 + Math.sin(this.elapsedSeconds * 4.5) * 0.025;
        this.brushTargetGroup.scale.setScalar(solarPulse);
      } else {
        this.brushTargetGroup.scale.setScalar(1);
      }
    }
    if (this.heroSkillPreviewActive && this.heroSkillPreviewGroup.visible) {
      this.skillRangeRingMesh.rotation.y += clampedDt * 0.35;
      const pulse = 1.0 + Math.sin(this.elapsedSeconds * 5.8) * 0.035;
      this.skillAoeGroup.scale.setScalar(this.heroSkillPreviewBaseAoe * pulse);
      this.skillAoeInnerMesh.rotation.y -= clampedDt * 1.4;
    }

    // Update Frustum once per frame
    const cam = this.cameraController.camera;
    this.projScreenMatrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);

    if (this.terrainRenderer && fog) {
      this.terrainRenderer.updateFog(fog, clampedDt);
    }
    if (fog && fog.version !== undefined) {
      if (fog.version !== this.lastDecorFogVersion) {
        this.lastDecorFogVersion = fog.version;
        for (let di = 0; di < this.fogDecorItems.length; di++) {
          const item = this.fogDecorItems[di]!;
          item.obj.visible = this.sampleFogState(fog, item.x, item.z) >= 1;
        }
      }
    } else if (this.frameCounter <= 2 || (this.frameCounter & 3) === 0) {
      for (let di = 0; di < this.fogDecorItems.length; di++) {
        const item = this.fogDecorItems[di]!;
        item.obj.visible = this.sampleFogState(fog, item.x, item.z) >= 1;
      }
    }
    if (this.waterRenderer) {
      this.waterRenderer.update(this.elapsedSeconds);
    }

    this.updateCranes(clampedDt);
    this.updateSakuraPetals(clampedDt);

    if (snapshot) {
      this.hasVillagerSelected = false;
      this.activeVillagerResourceIds.clear();
      for (let i = 0; i < snapshot.units.length; i++) {
        const u = snapshot.units[i]!;
        if (
          u.selected &&
          u.team === this.localTeam &&
          u.kind === 'villager' &&
          u.hp > 0 &&
          u.garrisonedInId === null
        ) {
          this.hasVillagerSelected = true;
          if (u.order.kind === 'gather' && u.order.targetId != null) {
            this.activeVillagerResourceIds.add(u.order.targetId);
          }
        }
      }

      for (const [rid, rem] of this.resourceCommandFlashes.entries()) {
        const next = rem - clampedDt;
        if (next <= 0) this.resourceCommandFlashes.delete(rid);
        else this.resourceCommandFlashes.set(rid, next);
      }
      for (const [bid, rem] of this.buildingCommandFlashes.entries()) {
        const next = rem - clampedDt;
        if (next <= 0) this.buildingCommandFlashes.delete(bid);
        else this.buildingCommandFlashes.set(bid, next);
      }

      const localTickChanged = !isRemoteClient && snapshot.tick !== this.lastLocalSimTick;
      const localTickReset = !isRemoteClient && snapshot.tick < this.lastLocalSimTick;
      const remoteTickChanged = isRemoteClient && snapshot.tick !== this.lastRemoteTick;
      const remoteTickReset = isRemoteClient && snapshot.tick < this.lastRemoteTick;

      if (isRemoteClient) {
        const interpDelay = Math.min(0.115, Math.max(0.055, syncIntervalSec * 1.08));
        const targetClock = snapshot.elapsedSeconds - interpDelay;
        if (!this.remoteClockInit || remoteTickReset || Math.abs(targetClock - this.remoteClock) > 0.28) {
          this.remoteClock = targetClock;
          this.remoteClockInit = true;
        } else if (!snapshot.paused) {
          const simRate = Math.max(0.25, snapshot.gameSpeed || 1);
          const drift = clamp((targetClock - this.remoteClock) * 3.5, -0.22, 0.48);
          this.remoteClock += clampedDt * simRate * (1.0 + drift);
        }
      } else {
        this.remoteClockInit = false;
      }

      let shadowCount = 0;
      shadowCount = this.syncUnits(
        clampedDt,
        snapshot.units,
        fog,
        simAlpha,
        shadowCount,
        snapshot.players,
        isRemoteClient,
        snapshot.elapsedSeconds,
        localTickChanged,
        localTickReset,
        remoteTickChanged,
        remoteTickReset,
      );
      this.processRunawayHorseEvents(snapshot.events);
      this.updateRunawayHorses(clampedDt);
      this.syncBuildings(clampedDt, snapshot.buildings, fog, snapshot.players);
      this.syncResources(clampedDt, snapshot.resources, fog);
      this.syncResourceHighlights(fog);
      this.syncTreasures(snapshot.treasures ?? [], fog);
      this.syncSacredSites(
        (snapshot as { sacredSites?: SacredSiteSnapshotItem[] }).sacredSites ?? [],
        fog,
        snapshot.sacredVictoryTeam ?? null,
      );
      this.syncQuestVisuals(snapshot, fog);
      shadowCount = this.syncAnimals(
        clampedDt,
        snapshot.animals,
        fog,
        simAlpha,
        shadowCount,
        isRemoteClient,
        snapshot.elapsedSeconds,
        localTickChanged,
        localTickReset,
        remoteTickChanged,
        remoteTickReset,
      );
      if (isRemoteClient) {
        this.lastRemoteTick = snapshot.tick;
      } else {
        this.lastLocalSimTick = snapshot.tick;
      }
      this.contactShadowMesh.count = shadowCount;
      if (shadowCount > 0) {
        this.contactShadowMesh.instanceMatrix.needsUpdate = true;
      }
    } else {
      this.lastLocalSimTick = -1;
      this.lastRemoteTick = -1;
      this.remoteClockInit = false;
      this.hasVillagerSelected = false;
      this.activeVillagerResourceIds.clear();
      this.hideAllResourceHighlights();
      this.waypointRibbonGroup.visible = false;
      this.unitSelRingInstanced.count = 0;
      this.unitSelCrestInstanced.count = 0;
      this.unitHpBgInstanced.count = 0;
      this.unitHpFillInstanced.count = 0;
      this.contactShadowMesh.count = 0;
    }

    this.vfx.update(clampedDt, snapshot, (x, z) => this.sampleFogState(fog, x, z) === 2);

    // Steady time-budgeted shadow cadence (prevents frame-pacing hitches during WASD camera panning!)
    if (this.shadowsActive) {
      const target = this.cameraController.getTarget();
      const camMovedFar =
        Math.abs(target.x - this.lastShadowCamX) > 4.5 ||
        Math.abs(target.z - this.lastShadowCamZ) > 4.5;
      const bldgCount = snapshot ? snapshot.buildings.length : 0;
      const bldgChanged = bldgCount !== this.lastShadowBuildingCount;
      const shadowInterval = this.quality === 'high' ? 0.066 : 0.11;
      this.shadowTimeAccum += clampedDt;
      if (camMovedFar || bldgChanged || this.shadowTimeAccum >= shadowInterval || this.frameCounter <= 3) {
        this.shadowTimeAccum = 0;
        this.lastShadowCamX = target.x;
        this.lastShadowCamZ = target.z;
        this.lastShadowBuildingCount = bldgCount;
        this.renderer.shadowMap.needsUpdate = true;
      }
    } else {
      this.renderer.shadowMap.needsUpdate = false;
    }

    this.renderer.render(this.scene, this.cameraController.camera);
  }

  private updateSunShadowFollow(): void {
    const target = this.cameraController.getTarget();
    const texelWorld = (SHADOW_FRUSTUM_HALF * 2) / this.shadowMapRes;
    const sx = Math.round(target.x / texelWorld) * texelWorld;
    const sz = Math.round(target.z / texelWorld) * texelWorld;

    this.sunLight.target.position.set(sx, 0, sz);
    this.sunLight.position.set(
      sx + this.sunDirection.x * 95,
      this.sunDirection.y * 95,
      sz + this.sunDirection.z * 95,
    );
    this.sunLight.target.updateMatrixWorld();
  }

  private sampleFogState(fog: FogLike | null, x: number, z: number): FogState {
    if (!fog || !this.map) return 2;
    const half = this.map.worldSize * 0.5;
    const cx = Math.max(0, Math.min(fog.gridSize - 1, Math.floor((x + half) / this.map.cellSize)));
    const cz = Math.max(0, Math.min(fog.gridSize - 1, Math.floor((z + half) / this.map.cellSize)));
    return (fog.getPlayerFogData()[cz * fog.gridSize + cx] ?? 0) as FogState;
  }

  private ribbonSegCursor = 0;
  private ribbonNodeCursor = 0;
  private ribbonLastX = 0;
  private ribbonLastY = 0;
  private ribbonLastZ = 0;

  private getOrderRibbonColorHex(kind: UnitEntity['order']['kind']): number {
    if (
      kind === 'attack_unit' ||
      kind === 'attack_building' ||
      kind === 'attack_animal' ||
      kind === 'attack_move'
    ) {
      return 0xff4757; // Crimson
    }
    if (kind === 'gather' || kind === 'return_resource' || kind === 'build' || kind === 'repair') {
      return 0xf5b841; // Koban Gold
    }
    if (kind === 'patrol' || kind === 'garrison') {
      return 0x38dcff; // Sky Cyan
    }
    return 0x38e58d; // Jade Emerald
  }

  private appendWaypointRibbonLeg(
    tx: number,
    tz: number,
    fallbackY: number,
    kind: UnitEntity['order']['kind'],
  ): void {
    const hex = this.getOrderRibbonColorHex(kind);
    this.tmpColor.setHex(hex);
    const cr = this.tmpColor.r;
    const cg = this.tmpColor.g;
    const cb = this.tmpColor.b;
    const sx0 = this.ribbonLastX;
    const sy0 = this.ribbonLastY;
    const sz0 = this.ribbonLastZ;
    const dist = Math.hypot(tx - sx0, tz - sz0);
    const steps = Math.min(4, Math.max(1, Math.ceil(dist / 8)));
    let prevX = sx0;
    let prevY = sy0;
    let prevZ = sz0;
    for (let s = 1; s <= steps; s++) {
      if (this.ribbonSegCursor >= MAX_RIBBON_SEGMENTS) break;
      const frac = s / steps;
      const nx = sx0 + (tx - sx0) * frac;
      const nz = sz0 + (tz - sz0) * frac;
      const ny = (this.map ? this.map.sampleHeight(nx, nz) : fallbackY) + 0.16;

      const pBase = this.ribbonSegCursor * 6;
      this.ribbonPosBuffer[pBase] = prevX;
      this.ribbonPosBuffer[pBase + 1] = prevY;
      this.ribbonPosBuffer[pBase + 2] = prevZ;
      this.ribbonPosBuffer[pBase + 3] = nx;
      this.ribbonPosBuffer[pBase + 4] = ny;
      this.ribbonPosBuffer[pBase + 5] = nz;

      this.ribbonColBuffer[pBase] = cr;
      this.ribbonColBuffer[pBase + 1] = cg;
      this.ribbonColBuffer[pBase + 2] = cb;
      this.ribbonColBuffer[pBase + 3] = cr;
      this.ribbonColBuffer[pBase + 4] = cg;
      this.ribbonColBuffer[pBase + 5] = cb;
      this.ribbonSegCursor++;

      prevX = nx;
      prevY = ny;
      prevZ = nz;
    }

    const endY = (this.map ? this.map.sampleHeight(tx, tz) : fallbackY) + 0.16;
    if (this.ribbonNodeCursor < MAX_RIBBON_NODES) {
      this.tmpVec3B.set(tx, endY + 0.08, tz);
      this.tmpEuler.set(0, this.elapsedSeconds * 2.4 + this.ribbonNodeCursor * 0.5, 0);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      const pulse = 0.92 + 0.12 * Math.sin(this.elapsedSeconds * 5.0 + this.ribbonNodeCursor);
      this.tmpScale.setScalar(pulse);
      this.tmpMat4.compose(this.tmpVec3B, this.tmpQuat, this.tmpScale);
      this.ribbonNodesMesh.setMatrixAt(this.ribbonNodeCursor, this.tmpMat4);
      this.ribbonNodesMesh.setColorAt(this.ribbonNodeCursor, this.tmpColor);
      this.ribbonNodeCursor++;
    }

    this.ribbonLastX = tx;
    this.ribbonLastY = endY;
    this.ribbonLastZ = tz;
  }

  private updateInterpolatedPose(
    vis: {
      x: number;
      y: number;
      z: number;
      rotation: number;
      prevX: number;
      prevY: number;
      prevZ: number;
      prevRot: number;
      currX: number;
      currY: number;
      currZ: number;
      currRot: number;
      netBuf: Array<{ t: number; x: number; y: number; z: number; rot: number }>;
    },
    entX: number,
    entY: number,
    entZ: number,
    entVx: number,
    entVz: number,
    entRot: number,
    dt: number,
    simAlpha: number,
    isRemoteClient: boolean,
    snapshotElapsed: number,
    localTickChanged: boolean,
    localTickReset: boolean,
    remoteTickChanged: boolean,
    remoteTickReset: boolean,
    allowGroundSnap: boolean,
  ): boolean {
    let teleported = false;
    let outX = vis.x;
    let outY = vis.y;
    let outZ = vis.z;
    let outRot = vis.rotation;

    if (!isRemoteClient) {
      // Exact Fix-Your-Timestep interpolation between prev & curr 20 Hz simulation ticks (0% jitter at 60-240 FPS!)
      if (localTickChanged) {
        const dx = entX - vis.currX;
        const dz = entZ - vis.currZ;
        if (localTickReset || dx * dx + dz * dz > 36) {
          vis.prevX = entX;
          vis.prevY = entY;
          vis.prevZ = entZ;
          vis.prevRot = entRot;
          vis.currX = entX;
          vis.currY = entY;
          vis.currZ = entZ;
          vis.currRot = entRot;
          teleported = true;
        } else {
          vis.prevX = vis.currX;
          vis.prevY = vis.currY;
          vis.prevZ = vis.currZ;
          vis.prevRot = vis.currRot;
          vis.currX = entX;
          vis.currY = entY;
          vis.currZ = entZ;
          vis.currRot = entRot;
        }
      }
      const a = clamp(simAlpha, 0, 1);
      outX = vis.prevX + (vis.currX - vis.prevX) * a;
      outY = vis.prevY + (vis.currY - vis.prevY) * a;
      outZ = vis.prevZ + (vis.currZ - vis.prevZ) * a;
      outRot = lerpAngle(vis.prevRot, vis.currRot, a);
    } else {
      // Snapshot Timeline Interpolation Buffer (zero rubber-banding & silky 60-144 FPS over internet jitter!)
      const buf = vis.netBuf;
      if (remoteTickChanged || buf.length === 0) {
        const last = buf.length > 0 ? buf[buf.length - 1]! : null;
        const bigJump = last ? (entX - last.x) * (entX - last.x) + (entZ - last.z) * (entZ - last.z) > 36 : false;
        if (remoteTickReset || bigJump || (last && snapshotElapsed < last.t - 1e-4)) {
          buf.length = 0;
          teleported = bigJump;
        }
        if (buf.length > 0 && Math.abs(buf[buf.length - 1]!.t - snapshotElapsed) < 1e-4) {
          const tail = buf[buf.length - 1]!;
          tail.x = entX;
          tail.y = entY;
          tail.z = entZ;
          tail.rot = entRot;
        } else if (buf.length >= 8) {
          const recycled = buf.shift()!;
          recycled.t = snapshotElapsed;
          recycled.x = entX;
          recycled.y = entY;
          recycled.z = entZ;
          recycled.rot = entRot;
          buf.push(recycled);
        } else {
          buf.push({ t: snapshotElapsed, x: entX, y: entY, z: entZ, rot: entRot });
        }
      }

      const renderT = this.remoteClock;
      if (buf.length >= 2) {
        const first = buf[0]!;
        const last = buf[buf.length - 1]!;
        if (renderT <= first.t) {
          outX = first.x;
          outY = first.y;
          outZ = first.z;
          outRot = first.rot;
        } else if (renderT >= last.t) {
          const extra = Math.min(0.09, renderT - last.t);
          const extX = last.x + entVx * extra;
          const extZ = last.z + entVz * extra;
          const blend = 1 - Math.exp(-20 * dt);
          outX = vis.x + (extX - vis.x) * blend;
          outY = vis.y + (last.y - vis.y) * blend;
          outZ = vis.z + (extZ - vis.z) * blend;
          outRot = lerpAngle(vis.rotation, last.rot, blend);
        } else {
          let segIdx = buf.length - 2;
          for (let k = 0; k < buf.length - 1; k++) {
            if (buf[k]!.t <= renderT && renderT <= buf[k + 1]!.t) {
              segIdx = k;
              break;
            }
          }
          const p0 = buf[segIdx]!;
          const p1 = buf[segIdx + 1]!;
          const span = Math.max(1e-4, p1.t - p0.t);
          const f = clamp((renderT - p0.t) / span, 0, 1);
          outX = p0.x + (p1.x - p0.x) * f;
          outY = p0.y + (p1.y - p0.y) * f;
          outZ = p0.z + (p1.z - p0.z) * f;
          outRot = lerpAngle(p0.rot, p1.rot, f);
        }
        // Preserve 0ms optimistic turn when stationary client unit just received a right-click order
        if (entVx * entVx + entVz * entVz < 0.02 && Math.abs(angleDiff(entRot, last.rot)) > 0.2) {
          outRot = lerpAngle(vis.rotation, entRot, 1 - Math.exp(-18 * dt));
        }
      } else if (buf.length === 1) {
        const only = buf[0]!;
        outX = only.x;
        outY = only.y;
        outZ = only.z;
        outRot = only.rot;
      }
    }

    vis.x = outX;
    vis.z = outZ;
    vis.rotation = outRot;
    if (allowGroundSnap && this.map) {
      const groundE = this.map.sampleHeight(entX, entZ);
      if (Math.abs(entY - groundE) < 0.35) {
        vis.y = this.map.sampleHeight(vis.x, vis.z);
      } else {
        vis.y = outY;
      }
    } else {
      vis.y = outY;
    }
    return teleported;
  }

  private syncUnits(
    dt: number,
    units: UnitEntity[],
    fog: FogLike | null,
    simAlpha: number,
    shadowCursor: number,
    players: Record<TeamId, PlayerState>,
    isRemoteClient = false,
    snapshotElapsed = 0,
    localTickChanged = false,
    localTickReset = false,
    remoteTickChanged = false,
    remoteTickReset = false,
  ): number {
    this.seenUnitIds.clear();
    this.unitById.clear();
    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      this.unitById.set(u.id, u);
    }
    this.ribbonSegCursor = 0;
    this.ribbonNodeCursor = 0;
    const cam = this.cameraController.camera;
    const camPos = cam.position;
    const camQuat = cam.quaternion;
    this.tmpVec3C.set(1, 0, 0).applyQuaternion(camQuat);
    this.tmpVec3D.set(0, 0, 1).applyQuaternion(camQuat);
    let selRingCount = 0;
    let selCrestCount = 0;
    let hpCount = 0;

    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      this.seenUnitIds.add(u.id);
      const teamEra: Age = players[u.team]?.age ?? 1;

      let vis = this.unitVisuals.get(u.id);
      if (vis && (vis.kind !== u.kind || vis.team !== u.team)) {
        this.unitsGroup.remove(vis.group);
        this.disposeUnitVisual(vis);
        this.unitVisuals.delete(u.id);
        vis = undefined;
      }
      if (!vis) {
        vis = this.createUnitVisual(u, teamEra);
        this.unitVisuals.set(u.id, vis);
        this.unitsGroup.add(vis.group);
      } else if (u.kind === 'villager' && vis.appliedEra !== teamEra) {
        this.applyVillagerEraVisuals(vis, teamEra, u.hp > 0);
      }

      // Flutter personal clan Sashimono guild flag on Era IV master villagers!
      if (vis.villagerGear?.sashimonoCloth) {
        vis.villagerGear.sashimonoCloth.rotation.y =
          Math.PI / 2 + Math.sin(this.elapsedSeconds * 4.4 + vis.id * 1.1) * 0.22;
      }

      const fogState = this.sampleFogState(fog, u.x, u.z);
      const isAlly = u.team === this.localTeam;
      const isStealthed = u.hp > 0 && (u.stealthTimer ?? 0) > 0;
      const isEnemyHiddenByStealth = !isAlly && isStealthed;
      const isVisible = u.garrisonedInId === null && !isEnemyHiddenByStealth && (isAlly || fogState === 2);
      vis.group.visible = isVisible;

      // Apply ghostly semi-transparent shadow shader to player's own invisible Shinobi / Iga Jonin!
      if (vis.stealthApplied !== isStealthed) {
        vis.stealthApplied = isStealthed;
        for (let m = 0; m < vis.meshMaterials.length; m++) {
          const entry = vis.meshMaterials[m]!;
          const mats = Array.isArray(entry.normalMaterial) ? entry.normalMaterial : [entry.normalMaterial];
          const nextMats = mats.map((orig) => {
            if (!orig.userData._stealthCloned) {
              const clonedMat = orig.clone();
              clonedMat.userData._stealthCloned = true;
              return clonedMat;
            }
            return orig;
          });
          entry.normalMaterial = Array.isArray(entry.normalMaterial) ? nextMats : nextMats[0]!;
          for (const mat of nextMats) {
            mat.transparent = isStealthed;
            mat.opacity = isStealthed ? 0.34 : 1.0;
            mat.depthWrite = !isStealthed;
            mat.needsUpdate = true;
          }
          if (!vis.isFlashing) {
            entry.mesh.material = entry.normalMaterial;
          }
        }
        for (const oe of vis.outlineEntries) {
          oe.outline.visible = this.outlinesEnabled && !isStealthed;
        }
      }

      const teleported = this.updateInterpolatedPose(
        vis,
        u.x,
        u.y,
        u.z,
        u.vx,
        u.vz,
        u.rotation,
        dt,
        simAlpha,
        isRemoteClient,
        snapshotElapsed,
        localTickChanged,
        localTickReset,
        remoteTickChanged,
        remoteTickReset,
        (u.suuibaLeapTimer ?? 0) <= 0,
      );
      if (teleported) {
        vis.prevYaw = u.rotation;
        vis.dragonBank = 0;
        vis.dragonPitch = 0;
      }

      vis.group.position.set(vis.x, vis.y, vis.z);
      vis.modelRoot.rotation.y = vis.rotation;

      // 3D Color-Coded Shift-Queue Waypoint Ribbons for selected local units
      if (
        u.selected &&
        u.team === this.localTeam &&
        u.hp > 0 &&
        u.garrisonedInId === null &&
        u.orderQueue &&
        u.orderQueue.length > 0 &&
        this.ribbonSegCursor < MAX_RIBBON_SEGMENTS
      ) {
        this.ribbonLastX = vis.x;
        this.ribbonLastY = (this.map ? this.map.sampleHeight(vis.x, vis.z) : vis.y) + 0.16;
        this.ribbonLastZ = vis.z;
        const curTarget =
          u.order.targetPos ??
          (u.order.kind === 'patrol' ? u.order.patrolEnd : undefined) ??
          (u.order.kind === 'attack_unit' && u.order.targetId != null
            ? this.unitById.get(u.order.targetId)
            : undefined);
        if (curTarget) {
          this.appendWaypointRibbonLeg(curTarget.x, curTarget.z, vis.y, u.order.kind);
        }
        for (let qi = 0; qi < u.orderQueue.length; qi++) {
          if (this.ribbonSegCursor >= MAX_RIBBON_SEGMENTS) break;
          const qo = u.orderQueue[qi]!;
          const qTarget =
            qo.targetPos ??
            (qo.kind === 'patrol' ? qo.patrolEnd : undefined) ??
            (qo.kind === 'attack_unit' && qo.targetId != null
              ? this.unitById.get(qo.targetId)
              : undefined);
          if (qTarget) {
            this.appendWaypointRibbonLeg(qTarget.x, qTarget.z, vis.y, qo.kind);
          }
        }
      }

      // Frustum cull with 4m margin
      const stats = UNITS[u.kind];
      this.cullSphere.set(this.tmpVec3.set(vis.x, vis.y + 0.9, vis.z), stats.radius + 4.0);
      const inFrustum = isVisible && this.frustum.intersectsSphere(this.cullSphere);

      if (!inFrustum) {
        this.updateUnitAnim(vis, u);
        vis.pendingAnimationDt = 0;
        vis.prevYaw = vis.rotation;
        vis.prevAlt = vis.flightAlt;
        continue;
      }

      const distSq = camPos.distanceToSquared(this.tmpVec3);
      this.updateUnitAnim(vis, u);
      vis.pendingAnimationDt += dt;
      const isDragonUnit = u.kind === 'hero_shiro' || u.kind === 'kansai_dragon';
      if (isDragonUnit || distSq <= 135 * 135 || ((this.frameCounter + vis.id) & 1) === 0) {
        vis.mixer.update(vis.pendingAnimationDt);
        if (vis.siegeCrew) {
          for (let c = 0; c < vis.siegeCrew.length; c++) {
            const crew = vis.siegeCrew[c]!;
            crew.mixer.update(vis.pendingAnimationDt);
            // Crew visibly leans forward pushing the trebuchet carriage while moving!
            if (u.hp > 0 && (u.animState === 'Walk' || u.animState === 'Run')) {
              crew.root.rotation.x = 0.28 + Math.sin(this.elapsedSeconds * 9.5 + c * Math.PI) * 0.04;
            } else {
              crew.root.rotation.x = 0;
            }
          }
        }
        vis.pendingAnimationDt = 0;
      }

      const alive = u.hp > 0;
      const isHovered = this.hoveredTarget?.type === 'unit' && this.hoveredTarget.id === u.id;
      const nextHighlight: OutlineHighlightMode | null = !alive
        ? null
        : u.selected
          ? isAlly
            ? 'selected_ally'
            : 'selected_enemy'
          : isHovered
            ? isAlly
              ? 'hover_ally'
              : 'hover_enemy'
            : null;

      const highlightChanged = vis.highlightState !== nextHighlight;
      if (highlightChanged) {
        vis.highlightState = nextHighlight;
        this.applyOutlineHighlight(vis.outlineEntries, nextHighlight);
      }

      const outlineMaxDistSq = vis.outlineLodVisible ? 125 * 125 : 115 * 115;
      const showUnitOutline =
        vis.highlightState !== null || (this.outlinesEnabled && !isStealthed && distSq <= outlineMaxDistSq);
      if (vis.outlineLodVisible !== showUnitOutline || highlightChanged) {
        vis.outlineLodVisible = showUnitOutline;
        for (let oe = 0; oe < vis.outlineEntries.length; oe++) {
          const entry = vis.outlineEntries[oe]!;
          if (!entry.isPropOutline) {
            entry.outline.visible = showUnitOutline && !entry.outline.userData.forceHiddenPart;
          }
        }
        if (vis.kind === 'villager') {
          vis.villagerGear = applyVillagerEraGear(
            vis.modelRoot,
            vis.appliedEra,
            vis.team,
            vis.villagerGear,
            showUnitOutline,
          );
        }
      }

      if (vis.hasVillagerProps) {
        this.updateVillagerProps(vis, u);
      }

      // Hit flash + physical recoil pitch/lean
      if (u.hitFlashTimer > 0) {
        const recoilT = clamp(u.hitFlashTimer / 0.14, 0, 1);
        vis.modelRoot.rotation.x = -0.22 * recoilT;
        if (!vis.isFlashing) {
          vis.isFlashing = true;
          for (let m = 0; m < vis.meshMaterials.length; m++) {
            const entry = vis.meshMaterials[m]!;
            entry.mesh.material = entry.flashMaterial;
          }
        }
      } else {
        vis.modelRoot.rotation.x = 0;
        if (vis.isFlashing) {
          vis.isFlashing = false;
          for (let m = 0; m < vis.meshMaterials.length; m++) {
            const entry = vis.meshMaterials[m]!;
            entry.mesh.material = entry.normalMaterial;
          }
        }
      }

      vis.modelRoot.position.x = 0;
      vis.modelRoot.position.y = 0;
      vis.modelRoot.position.z = 0;
      vis.modelRoot.rotation.z = 0;

      // Shiro & Dragon Kansai: Smooth Celestial Flight Altitude + Banking, Pitch, Stride Matching & 7s Separation!
      if (u.kind === 'hero_shiro' || u.kind === 'kansai_dragon') {
        const safeDt = Math.max(0.008, dt);
        const isDismountedShiro = alive && u.kind === 'hero_shiro' && (u.shiroDismountedTimer ?? 0) > 0;
        const shouldFly = alive && (u.kind === 'kansai_dragon' || ((u.flyingTimer ?? 0) > 0 && !isDismountedShiro));
        const targetAlt = shouldFly ? (u.kind === 'kansai_dragon' ? 2.35 : 2.15) : 0;
        const prevAlt = vis.flightAlt;
        vis.flightAlt += (targetAlt - vis.flightAlt) * Math.min(1, safeDt * 5.2);
        if (Math.abs(vis.flightAlt) < 0.01 && targetAlt === 0) vis.flightAlt = 0;

        const yawVel = clamp(angleDiff(vis.rotation, vis.prevYaw ?? vis.rotation) / safeDt, -5.5, 5.5);
        const altVel = (vis.flightAlt - (vis.prevAlt ?? prevAlt)) / safeDt;
        vis.prevYaw = vis.rotation;
        vis.prevAlt = vis.flightAlt;

        const isAirborne = vis.flightAlt > 0.25 || shouldFly;
        const groundSpeed = Math.hypot(u.vx, u.vz);

        const maxBank = isAirborne ? 0.28 : 0.11;
        const targetBank =
          !alive || isDismountedShiro
            ? 0
            : clamp(-yawVel * (isAirborne ? 0.14 : 0.055), -maxBank, maxBank);
        const bankAlpha = 1 - Math.exp(-8.5 * safeDt);
        vis.dragonBank = (vis.dragonBank ?? 0) + (targetBank - (vis.dragonBank ?? 0)) * bankAlpha;
        vis.modelRoot.rotation.z = vis.dragonBank;

        const sprintPitch =
          alive && !isDismountedShiro
            ? clamp(groundSpeed / Math.max(1, stats.moveSpeed), 0, 1.25) * (isAirborne ? 0.11 : 0.08)
            : 0;
        const climbPitch =
          alive && !isDismountedShiro
            ? altVel > 0.05
              ? -clamp(altVel * 0.065, 0, 0.24)
              : altVel < -0.05
                ? -clamp(-altVel * 0.04, 0, 0.12)
                : 0
            : 0;
        const targetPitch = alive && !isDismountedShiro ? sprintPitch + climbPitch : 0;
        const pitchAlpha = 1 - Math.exp(-7.5 * safeDt);
        vis.dragonPitch = (vis.dragonPitch ?? 0) + (targetPitch - (vis.dragonPitch ?? 0)) * pitchAlpha;
        vis.modelRoot.rotation.x += vis.dragonPitch;

        if (
          alive &&
          vis.activeAction &&
          (vis.currentState === 'Walk' || vis.currentState === 'Run' || vis.currentState === 'Fly')
        ) {
          const refSpeed = Math.max(1, stats.moveSpeed);
          const targetTimeScale =
            vis.currentState === 'Fly'
              ? groundSpeed > 0.2
                ? clamp(0.95 + (groundSpeed / refSpeed) * 0.3, 0.95, 1.32)
                : 1.0
              : clamp(groundSpeed / refSpeed, 0.72, 1.38);
          vis.activeAction.timeScale +=
            (targetTimeScale - vis.activeAction.timeScale) * Math.min(1, safeDt * 10);
        }

        if (u.kind === 'hero_shiro' && vis.kansaiMeshes) {
          const showDragon = !isDismountedShiro;
          for (let km = 0; km < vis.kansaiMeshes.length; km++) {
            const meshObj = vis.kansaiMeshes[km]!;
            meshObj.visible = showDragon;
            const out = meshObj.userData?.mangaOutline as THREE.Object3D | undefined;
            if (out) {
              out.userData.forceHiddenPart = !showDragon;
              out.visible = showDragon && vis.outlineLodVisible;
            }
          }
          if (vis.dragonRegaliaGroup) {
            vis.dragonRegaliaGroup.visible = showDragon && !shouldFly;
          }
        }

        if (isDismountedShiro) {
          // Bring dismounted Shiro's samurai boots cleanly down to ground height (Y = 0)!
          vis.modelRoot.position.y = -0.78 * vis.baseScale;
        } else if (vis.flightAlt > 0.01) {
          const hoverBlend = Math.min(1, vis.flightAlt / 0.6);
          const t = this.elapsedSeconds;
          const hoverBob =
            (Math.sin(t * 2.5 + u.id) * 0.14 + Math.sin(t * 5.3 + u.id * 1.7) * 0.045) * hoverBlend;
          vis.modelRoot.position.y = vis.flightAlt + hoverBob;
        }
        vis.barHeight = (u.kind === 'kansai_dragon' ? 3.25 : isDismountedShiro ? 2.55 : 3.65) + Math.max(0, vis.flightAlt);
        vis.crestBaseY = vis.barHeight + 0.14;
      }

      // REALISTIC OZUTSU SIEGE CANNON 3-PHASE ARTILLERY RECOIL & ROLL-BACK ANIMATION!
      if (alive && u.kind === 'ozutsu' && vis.siegeFireElapsed !== undefined) {
        vis.siegeFireElapsed += dt;
        const t = vis.siegeFireElapsed;
        if (t < 0.48) {
          // Phase 1 (0..0.48s): Crew lights fuse — tense barrel vibration & elevation lock!
          const charge = t / 0.48;
          vis.modelRoot.position.x = Math.sin(t * 75) * 0.018 * charge;
          vis.modelRoot.rotation.x = -0.04 * charge;
        } else if (t < 0.80) {
          // Phase 2 (0.48..0.80s): EXACT FIRE FRAME — violent backward recoil kick + muzzle jump!
          const p = (t - 0.48) / 0.32;
          const kick = Math.sin(p * Math.PI * 0.5);
          const hop = Math.sin(p * Math.PI);
          vis.modelRoot.position.z = -0.78 * kick;
          vis.modelRoot.position.y = 0.19 * hop;
          vis.modelRoot.rotation.x = -0.24 * hop;
        } else if (t < 2.25) {
          // Phase 3 (0.80..2.25s): Heavy wooden gun carriage slowly rolls back into battery with spring inertia!
          const r = (t - 0.80) / 1.45;
          const settle = 1.0 - Math.pow(1.0 - r, 2.2);
          const bounce = Math.exp(-4.2 * r) * Math.sin(r * Math.PI * 3.0) * 0.04;
          vis.modelRoot.position.z = -0.78 * (1.0 - settle) + bounce;
          vis.modelRoot.rotation.x = bounce * 0.5;
        } else {
          vis.siegeFireElapsed = undefined;
        }
      }

      const isEmerging = alive && (u.emergeTimer ?? 0) > 0;
      const isDevoured = alive && u.devouredByHeroId != null;
      const isGrappled = alive && u.grappledByAnimalId != null;
      const isStunned = alive && (isGrappled || (u.stunTimer ?? 0) > 0);
      if (isDevoured) {
        // CINEMATIC DEVOUR: Demon Onijutsu grabs the warrior with his left hand, hoists him high, and shoves him into his jaws!
        const eater = u.devouredByHeroId != null ? this.unitById.get(u.devouredByHeroId) : undefined;
        const eaterVis = eater ? this.unitVisuals.get(eater.id) : undefined;
        if (u.devourDismounted && !vis.horseHidden) {
          vis.horseHidden = true;
          this.hideCavalryHorseMeshes(vis.modelRoot);
        }
        if (eater && eaterVis) {
          eaterVis.group.updateMatrixWorld(true);
          const p = clamp(eater.devourProgress ?? 0, 0, 1);
          const fwdX = Math.sin(eaterVis.rotation);
          const fwdZ = Math.cos(eaterVis.rotation);
          if (eaterVis.devourHandBone) {
            eaterVis.devourHandBone.getWorldPosition(this.tmpDevourHandPos);
            this.tmpDevourHandPos.x += fwdX * 0.42;
            this.tmpDevourHandPos.z += fwdZ * 0.42;
          } else {
            this.tmpDevourHandPos.set(eaterVis.x + fwdX * 1.1, eaterVis.y + 1.8 + p * 1.5, eaterVis.z + fwdZ * 1.1);
          }
          if (eaterVis.devourMouthBone) {
            eaterVis.devourMouthBone.getWorldPosition(this.tmpDevourMouthPos);
            this.tmpDevourMouthPos.x += fwdX * 0.36;
            this.tmpDevourMouthPos.y += 0.12;
            this.tmpDevourMouthPos.z += fwdZ * 0.36;
          } else {
            this.tmpDevourMouthPos.set(eaterVis.x + fwdX * 0.52, eaterVis.y + 2.55, eaterVis.z + fwdZ * 0.52);
          }

          if (p >= 0.72) {
            vis.group.visible = false;
          } else {
            let wx = this.tmpDevourHandPos.x;
            let wy = this.tmpDevourHandPos.y - (u.devourDismounted ? 1.55 : 0.72);
            let wz = this.tmpDevourHandPos.z;
            let sFactor = 1.0;
            if (p < 0.18) {
              const t = p / 0.18;
              wx = u.x + (wx - u.x) * t;
              wy = u.y + (wy - u.y) * t;
              wz = u.z + (wz - u.z) * t;
            } else if (p >= 0.56) {
              const t = clamp((p - 0.56) / 0.17, 0, 1);
              const mt = t * t;
              const targetY = this.tmpDevourMouthPos.y - (u.devourDismounted ? 1.35 : 0.55);
              wx = wx + (this.tmpDevourMouthPos.x - wx) * mt;
              wy = wy + (targetY - wy) * mt;
              wz = wz + (this.tmpDevourMouthPos.z - wz) * mt;
              sFactor = Math.max(0.06, 1.0 - mt * 0.94);
            }
            vis.group.position.set(wx, wy, wz);
            vis.modelRoot.scale.setScalar(vis.baseScale * sFactor);
            // Helpless soldier flailing & kicking wildly in Demon Onijutsu's grip!
            vis.modelRoot.rotation.z = Math.sin(this.elapsedSeconds * 28 + u.id) * 0.45;
            vis.modelRoot.rotation.x = 0.62 + Math.cos(this.elapsedSeconds * 22 + u.id) * 0.18;
          }
        }
      } else if (isEmerging) {
        // PHYSICAL CLIMBING OUT OF THE GROUND (Terracotta Horde [2] & Demonic Legion [4]!)
        const maxDur = Math.max(0.45, u.emergeMaxTimer ?? 1.15);
        const frac = clamp(1.0 - (u.emergeTimer ?? 0) / maxDur, 0, 1);
        const ease = 1.0 - Math.pow(1.0 - frac, 2.1);
        const depth = u.kind === 'terracotta_warrior' ? 1.75 : 2.35;
        vis.modelRoot.position.y = -depth * (1.0 - ease);
        vis.modelRoot.position.x = Math.sin(this.elapsedSeconds * 40 + u.id) * 0.055 * (1.0 - frac);
        if (u.isDemonCopy) {
          vis.modelRoot.rotation.x = 0.34 * (1.0 - ease);
        }
        vis.modelRoot.scale.setScalar(vis.baseScale);
        if (!vis.emergeCraterMesh) {
          const crater = new THREE.Mesh(
            this.sharedCraterGeo,
            u.isDemonCopy ? this.sharedDemonCraterMat : this.sharedCraterMat,
          );
          crater.rotation.x = -Math.PI / 2;
          crater.position.y = 0.055;
          crater.raycast = NOOP_INDICATOR_RAYCAST;
          const rim = new THREE.Mesh(
            this.sharedCraterRimGeo,
            u.isDemonCopy ? this.sharedDemonCraterRimMat : this.sharedCraterRimMat,
          );
          rim.position.z = 0.01;
          rim.raycast = NOOP_INDICATOR_RAYCAST;
          crater.add(rim);
          vis.group.add(crater);
          vis.emergeCraterMesh = crater;
        }
        vis.emergeCraterMesh.visible = true;
        const craterBaseScale = u.isDemonCopy ? 1.08 : 0.92;
        vis.emergeCraterMesh.scale.setScalar(
          craterBaseScale * (0.65 + 0.45 * Math.sin(frac * Math.PI * 0.85)),
        );
        vis.dustTimer += dt;
        if (vis.dustTimer >= 0.12) {
          vis.dustTimer = 0;
          if (u.isDemonCopy) {
            this.vfx.spawnHeroFireAura(vis.x, vis.y, vis.z, 0.9);
          } else {
            this.vfx.spawnDustPuff(vis.x, vis.y, vis.z, vis.rotation);
          }
        }
      } else if (alive && u.beingPossessedById != null) {
        if (vis.emergeCraterMesh) vis.emergeCraterMesh.visible = false;
        // Victim of Shadow Fiend possession levitates in terror, arches backward, and shudders violently!
        vis.modelRoot.scale.setScalar(vis.baseScale);
        vis.modelRoot.position.y = 0.38;
        vis.modelRoot.rotation.x = -0.32;
        vis.modelRoot.rotation.z = Math.sin(this.elapsedSeconds * 42 + u.id) * 0.18;
        vis.dustTimer += dt;
        if (vis.dustTimer >= 0.12) {
          vis.dustTimer = 0;
          this.vfx.spawnPossessedAuraTick(vis.x, vis.y + 0.38, vis.z);
        }
      } else if (isStunned) {
        if (vis.emergeCraterMesh) vis.emergeCraterMesh.visible = false;
        // Visibly shudder & recoil while stunned by Oni shockwave or trapped in Kappa's jaws!
        vis.modelRoot.scale.setScalar(vis.baseScale);
        vis.modelRoot.rotation.z = Math.sin(this.elapsedSeconds * 34 + u.id) * (isGrappled ? 0.16 : 0.11);
        vis.modelRoot.rotation.x = isGrappled ? -0.22 : -0.12;
        vis.dustTimer += dt;
        if (vis.dustTimer >= 0.14) {
          vis.dustTimer = 0;
          this.vfx.spawnUnitStatusFx(isGrappled ? 'grapple' : 'stun', vis.x, vis.y, vis.z);
        }
      } else if (alive && u.animState === 'Idle') {
        if (vis.emergeCraterMesh) vis.emergeCraterMesh.visible = false;
        const breathe = 1 + Math.sin(this.elapsedSeconds * 2.2 + u.idleVariant * 1.7 + u.id) * 0.015;
        vis.modelRoot.scale.set(vis.baseScale, vis.baseScale * breathe, vis.baseScale);
        const glance = Math.sin(this.elapsedSeconds * 0.65 + u.idleVariant * 2.9 + u.id * 0.5) * 0.07;
        vis.modelRoot.rotation.y = vis.rotation + glance;
      } else {
        if (vis.emergeCraterMesh) vis.emergeCraterMesh.visible = false;
        vis.modelRoot.scale.setScalar(vis.baseScale);
      }

      // Demon Jorogumo Live Maiden <-> Giant Spider Metamorphosis & 1.52x Growth
      if (u.kind === 'demon_jorogumo') {
        const targetMorph = alive && u.jorogumoMutated ? 1 : 0;
        const curMorph = vis.jorogumoVisualMorph ?? targetMorph;
        const nextMorph = curMorph + (targetMorph - curMorph) * Math.min(1, dt * 3.8);
        vis.jorogumoVisualMorph = nextMorph;

        const showMaiden = nextMorph < 0.35;
        const showSpider = nextMorph >= 0.2;
        if (vis.maidenSkirtNodes) {
          for (let mi = 0; mi < vis.maidenSkirtNodes.length; mi++) {
            const node = vis.maidenSkirtNodes[mi]!;
            node.visible = showMaiden;
            const out = node.userData?.mangaOutline as THREE.Object3D | undefined;
            if (out) {
              out.userData.forceHiddenPart = !showMaiden;
              out.visible = showMaiden && vis.outlineLodVisible;
            }
          }
        }
        if (vis.spiderPartNodes) {
          const legScale = clamp((nextMorph - 0.2) / 0.8, 0.15, 1.0);
          for (let si = 0; si < vis.spiderPartNodes.length; si++) {
            const node = vis.spiderPartNodes[si]!;
            node.visible = showSpider;
            node.scale.setScalar(legScale);
            const out = node.userData?.mangaOutline as THREE.Object3D | undefined;
            if (out) {
              out.userData.forceHiddenPart = !showSpider;
              out.visible = showSpider && vis.outlineLodVisible;
              out.scale.setScalar(legScale);
            }
          }
        }
        const morphScale = vis.baseScale * (1.0 + 0.52 * nextMorph);
        if (alive && u.animState === 'Idle') {
          const breathe = 1 + Math.sin(this.elapsedSeconds * 2.2 + u.idleVariant * 1.7 + u.id) * 0.015;
          vis.modelRoot.scale.set(morphScale, morphScale * breathe, morphScale);
        } else {
          vis.modelRoot.scale.setScalar(morphScale);
        }
      }

      // Demon Ondeko Whirlwind Spin
      if (alive && u.kind === 'demon_ondeko' && u.ondekoSpinning) {
        vis.ondekoSpinAngle = ((vis.ondekoSpinAngle ?? 0) + dt * 7.5) % (Math.PI * 2);
        vis.modelRoot.rotation.y = vis.rotation + vis.ondekoSpinAngle;
      } else if (vis.ondekoSpinAngle) {
        vis.ondekoSpinAngle = 0;
      }

      // Ondeko Cursed Dance Trance: involuntary hypnotic spin, arched-back chest lift & eerie levitation as soul is pulled!
      if (alive && !isDevoured && (u.danceTranceTimer ?? 0) > 0) {
        const t = this.elapsedSeconds;
        let faceYaw = vis.rotation;
        if (u.danceDrainedById != null) {
          const drainerVis = this.unitVisuals.get(u.danceDrainedById);
          if (drainerVis) {
            faceYaw = Math.atan2(drainerVis.x - vis.x, drainerVis.z - vis.z);
          } else {
            const drainer = this.unitById.get(u.danceDrainedById);
            if (drainer) {
              faceYaw = Math.atan2(drainer.x - vis.x, drainer.z - vis.z);
            }
          }
        }
        vis.modelRoot.position.y += 0.14 + Math.sin(t * 4.8 + u.id) * 0.08;
        vis.modelRoot.rotation.x = -0.22 - Math.sin(t * 4.8 + u.id) * 0.10;
        vis.modelRoot.rotation.z = Math.sin(t * 5.2 + u.id) * 0.16;
        vis.modelRoot.rotation.y = faceYaw + Math.sin(t * 2.4 + u.id * 0.7) * 0.42;
      }

      // Kitsunebi burn, Kappa slow, Jorogumo venom, Akuryo possession & Suuiba blood-leap trail!
      if (
        alive &&
        !isStunned &&
        ((u.burnTimer ?? 0) > 0 ||
          (u.slowTimer ?? 0) > 0 ||
          (u.poisonTimer ?? 0) > 0 ||
          u.possessedByTeam != null)
      ) {
        vis.dustTimer += dt;
        if (vis.dustTimer >= 0.18) {
          vis.dustTimer = 0;
          if ((u.burnTimer ?? 0) > 0) {
            this.vfx.spawnUnitStatusFx('burn', vis.x, vis.y, vis.z);
          }
          if ((u.slowTimer ?? 0) > 0) {
            this.vfx.spawnUnitStatusFx('slow', vis.x, vis.y, vis.z);
          }
          if ((u.poisonTimer ?? 0) > 0) {
            this.vfx.spawnUnitStatusFx('venom', vis.x, vis.y, vis.z);
          }
          if (u.possessedByTeam != null) {
            this.vfx.spawnPossessedAuraTick(vis.x, vis.y, vis.z);
          }
        }
      }

      // Haunting Shadow Fiend phantom sigil / orbiting black-red spirit halo on possessed units (zero GC!)
      if (alive && u.possessedByTeam != null) {
        if (!vis.possessedAuraGroup) {
          const auraGrp = new THREE.Group();
          const outerHalo = new THREE.Mesh(
            this.sharedPossessedRingOuterGeo,
            this.sharedPossessedOuterMat,
          );
          outerHalo.raycast = NOOP_INDICATOR_RAYCAST;

          const innerSigil = new THREE.Mesh(
            this.sharedPossessedRingInnerGeo,
            this.sharedPossessedInnerMat,
          );
          innerSigil.raycast = NOOP_INDICATOR_RAYCAST;

          const wispCrimson = new THREE.Mesh(
            this.sharedPossessedWispGeo,
            this.sharedPossessedWispMat,
          );
          wispCrimson.position.set(0.46, 0, 0);
          wispCrimson.raycast = NOOP_INDICATOR_RAYCAST;

          const wispViolet = new THREE.Mesh(
            this.sharedPossessedWispGeo,
            this.sharedPossessedWispVioletMat,
          );
          wispViolet.position.set(-0.46, 0, 0);
          wispViolet.raycast = NOOP_INDICATOR_RAYCAST;

          auraGrp.add(outerHalo, innerSigil, wispCrimson, wispViolet);
          vis.group.add(auraGrp);
          vis.possessedAuraGroup = auraGrp;
        }
        vis.possessedAuraGroup.visible = true;
        vis.possessedAuraGroup.position.set(
          0,
          2.1 + Math.sin(this.elapsedSeconds * 4.2 + u.id) * 0.12,
          -0.14,
        );
        vis.possessedAuraGroup.rotation.x = 0.36 + Math.sin(this.elapsedSeconds * 2.4 + u.id) * 0.10;
        vis.possessedAuraGroup.rotation.y = this.elapsedSeconds * 3.1 + u.id;
        vis.possessedAuraGroup.rotation.z = this.elapsedSeconds * 1.4;
      } else if (vis.possessedAuraGroup) {
        vis.possessedAuraGroup.visible = false;
      }

      // Suuiba Blood-Magic Leap Pounce Tilt + Sprint Crimson Trail
      if (alive && u.kind === 'demon_suuiba') {
        if ((u.suuibaLeapTimer ?? 0) > 0) {
          vis.modelRoot.rotation.x = 0.48;
          vis.dustTimer += dt;
          if (vis.dustTimer >= 0.06) {
            vis.dustTimer = 0;
            this.vfx.spawnUnitStatusFx('blood', vis.x, vis.y + 0.4, vis.z);
          }
        } else if (u.animState === 'Run' || u.animState === 'Walk') {
          vis.dustTimer += dt;
          if (vis.dustTimer >= 0.13) {
            vis.dustTimer = 0;
            this.vfx.spawnUnitStatusFx('blood', vis.x, vis.y + 0.15, vis.z);
          }
        }
      }

      // Akuryo Shadow Fiend: smooth Dota 2 float-bob, predatory banking roll, ember trail & 0.72s possession dive!
      if (u.kind === 'demon_akuryo' && u.hp > 0) {
        const safeDt = Math.max(0.008, dt);
        if (u.possessingTargetId != null) {
          const p = clamp(u.possessProgress ?? 0, 0, 1);
          const targetVis = this.unitVisuals.get(u.possessingTargetId);
          const targetEntity = targetVis ? null : this.unitById.get(u.possessingTargetId);
          const tx = targetVis ? targetVis.x : targetEntity?.x ?? vis.x;
          const ty = targetVis ? targetVis.y : targetEntity?.y ?? vis.y;
          const tz = targetVis ? targetVis.z : targetEntity?.z ?? vis.z;
          if (Math.hypot(tx - vis.x, tz - vis.z) > 0.05) {
            vis.modelRoot.rotation.y = Math.atan2(tx - vis.x, tz - vis.z);
          }
          if (p < 0.28) {
            const rear = p / 0.28;
            vis.modelRoot.position.y = 0.45 * rear;
            vis.modelRoot.rotation.x = -0.35;
            vis.modelRoot.scale.setScalar(vis.baseScale * (1 + 0.18 * rear));
            vis.possessBeamTimer = (vis.possessBeamTimer ?? 0.12) + dt;
            if (vis.possessBeamTimer >= 0.12) {
              vis.possessBeamTimer = 0;
              this.vfx.spawnShadowFiendPossessBeam(vis.x, vis.y + 0.35, vis.z, tx, ty + 0.3, tz);
            }
          } else {
            const dive = clamp((p - 0.28) / 0.72, 0, 1);
            vis.modelRoot.scale.set(
              vis.baseScale * (1 - dive * 0.55),
              vis.baseScale * (1 - dive * 0.45),
              vis.baseScale * (1 + dive * 1.45),
            );
            vis.modelRoot.position.y = Math.sin(dive * Math.PI) * 0.85 + dive * 1.0;
            vis.modelRoot.rotation.x = 0.42 * dive;
            vis.modelRoot.rotation.z = dive * Math.PI * 3.0;
            vis.possessBeamTimer = (vis.possessBeamTimer ?? 0) + dt;
            if (vis.possessBeamTimer >= 0.07) {
              vis.possessBeamTimer = 0;
              this.vfx.spawnUnitStatusFx('possess', vis.x, vis.y + 0.85, vis.z);
            }
          }
        } else {
          vis.possessBeamTimer = undefined;
          if (!isDevoured && !isEmerging && !isStunned && (u.danceTranceTimer ?? 0) <= 0) {
            const yawVel = clamp(angleDiff(vis.rotation, vis.prevYaw ?? vis.rotation) / safeDt, -5.5, 5.5);
            vis.prevYaw = vis.rotation;
            const targetBank = clamp(-yawVel * 0.14, -0.32, 0.32);
            const bankAlpha = 1 - Math.exp(-8.5 * safeDt);
            vis.dragonBank = (vis.dragonBank ?? 0) + (targetBank - (vis.dragonBank ?? 0)) * bankAlpha;
            vis.modelRoot.position.y = 0.18 + Math.sin(this.elapsedSeconds * 3.4 + u.id) * 0.12;
            vis.modelRoot.rotation.z = vis.dragonBank + Math.sin(this.elapsedSeconds * 1.9 + u.id) * 0.06;
            vis.modelRoot.rotation.x += u.animState === 'Walk' || u.animState === 'Run' ? 0.18 : 0.04;
          }
          if (isVisible && vis.group.visible) {
            vis.akuryoWispTimer = (vis.akuryoWispTimer ?? 0) + dt;
            if (vis.akuryoWispTimer >= 0.24) {
              vis.akuryoWispTimer = 0;
              this.vfx.spawnUnitStatusFx('possess', vis.x, vis.y + 0.85, vis.z);
            }
          }
        }
      }

      // Hoof / wheel dust puffs for moving cavalry & ozutsu siege cannons + Hero / Akazonae Fire Aura!
      if (
        alive &&
        (u.kind === 'cavalry' || u.kind === 'takeda_akazonae' || u.kind === 'ozutsu') &&
        (u.animState === 'Walk' || u.animState === 'Run')
      ) {
        const dustCadence = u.isCharged === true ? 0.08 : 0.16;
        vis.dustTimer += dt;
        if (vis.dustTimer >= dustCadence) {
          vis.dustTimer = 0;
          this.vfx.spawnDustPuff(vis.x, vis.y, vis.z, vis.rotation);
          if (u.kind === 'takeda_akazonae' && u.isCharged) {
            this.vfx.spawnHeroFireAura(vis.x, vis.y, vis.z, 0.75);
          }
        }
      } else if (alive && u.kind === 'hero_onijutsu') {
        vis.dustTimer += dt;
        if (vis.dustTimer >= 0.14) {
          vis.dustTimer = 0;
          this.vfx.spawnHeroFireAura(vis.x, vis.y, vis.z, 1.0);
        }
      } else if (alive && u.kind === 'hero_dzumamoto') {
        vis.dustTimer += dt;
        if (vis.dustTimer >= 0.16) {
          vis.dustTimer = 0;
          this.vfx.spawnSolarAuraMote(vis.x, vis.y, vis.z, (u.transcendenceTimer ?? 0) > 0 ? 1.5 : 0.85);
        }
      } else if (alive && (u.kind === 'hero_shiro' || u.kind === 'kansai_dragon')) {
        vis.dustTimer += dt;
        const flying = vis.flightAlt > 0.35;
        if (vis.dustTimer >= (flying ? 0.11 : 0.22)) {
          vis.dustTimer = 0;
          if (u.kind === 'kansai_dragon') {
            this.vfx.spawnHeroFireAura(vis.x, vis.y + vis.flightAlt + 0.6, vis.z, 0.85);
          } else if (flying) {
            this.vfx.spawnSolarAuraMote(vis.x, vis.y + vis.flightAlt + 0.4, vis.z, 0.9);
          } else if (u.animState === 'Walk' || u.animState === 'Run') {
            this.vfx.spawnDustPuff(vis.x, vis.y, vis.z, vis.rotation);
          }
        }
      } else if (alive && u.isDemonCopy) {
        // Demon Legion copy blazing fire aura particles!
        vis.dustTimer += dt;
        if (vis.dustTimer >= 0.16) {
          vis.dustTimer = 0;
          this.vfx.spawnHeroFireAura(vis.x, vis.y, vis.z, 0.72);
        }
      } else if (alive && u.kind === 'terracotta_warrior' && u.animState === 'Emerge') {
        // Earthen clay dust puffing off rising Terracotta Statues!
        vis.dustTimer += dt;
        if (vis.dustTimer >= 0.14) {
          vis.dustTimer = 0;
          this.vfx.spawnDustPuff(vis.x, vis.y, vis.z, vis.rotation);
        }
      }

      // Sequential Terracotta Warrior Glowing Golden Eye Ignition!
      if (u.kind === 'terracotta_warrior' && vis.terracottaEyesMat) {
        const shouldLit = alive && Boolean(u.eyesAwakened);
        if (Boolean(vis.terracottaEyesLit) !== shouldLit) {
          vis.terracottaEyesLit = shouldLit;
          if (shouldLit) {
            vis.terracottaEyesMat.color.setHex(0xfff4a8);
            vis.terracottaEyesMat.emissive.setHex(0xffaa18);
            vis.terracottaEyesMat.emissiveIntensity = 6.5;
          } else {
            vis.terracottaEyesMat.color.setHex(0x472e21);
            vis.terracottaEyesMat.emissive.setHex(0x000000);
            vis.terracottaEyesMat.emissiveIntensity = 0.0;
          }
          vis.terracottaEyesMat.needsUpdate = true;
          if (vis.terracottaEyeFlare) {
            vis.terracottaEyeFlare.visible = shouldLit;
          }
        }
        if (shouldLit && vis.terracottaEyeFlare) {
          const pulse = 0.92 + Math.sin(this.elapsedSeconds * 10 + u.id) * 0.14;
          vis.terracottaEyeFlare.scale.setScalar(pulse);
        }
      }

      // ── Dzumamoto Hero Buff / Debuff Visual Indicators ──
      // 1. Orbs of Harmony -> MINIATURE CARTOON SUNS orbiting & healing every buffed ally!
      const hasRegenOrb = alive && (u.regenOrbTimer ?? 0) > 0;
      if (hasRegenOrb) {
        if (!vis.regenOrbMesh) {
          const miniSun = new THREE.Group();
          const sunCore = new THREE.Mesh(this.sharedRegenOrbGeo, this.sharedRegenOrbMat);
          sunCore.raycast = NOOP_INDICATOR_RAYCAST;
          const sunGlow = new THREE.Mesh(this.sharedRegenGlowGeo, this.sharedRegenGlowMat);
          sunGlow.raycast = NOOP_INDICATOR_RAYCAST;
          // 8 stylized cartoon Ōkami sun rays with crisp black sumi-e outlines!
          for (let r = 0; r < 8; r++) {
            const ang = (r / 8) * Math.PI * 2;
            const isLong = r % 2 === 0;
            const geo = isLong ? this.sharedRegenRayLongGeo : this.sharedRegenRayShortGeo;
            const dist = isLong ? 0.22 : 0.19;
            const holder = new THREE.Group();
            holder.position.set(Math.cos(ang) * dist, Math.sin(ang) * dist, 0);
            holder.rotation.z = ang - Math.PI * 0.5;
            const fill = new THREE.Mesh(geo, this.sharedRegenRayFillMat);
            const ink = new THREE.Mesh(geo, this.sharedRegenRayInkMat);
            ink.scale.set(1.2, 1.08, 1.2);
            fill.raycast = NOOP_INDICATOR_RAYCAST;
            ink.raycast = NOOP_INDICATOR_RAYCAST;
            holder.add(fill, ink);
            miniSun.add(holder);
          }
          miniSun.add(sunCore, sunGlow);
          vis.group.add(miniSun);
          vis.regenOrbMesh = miniSun;
        }
        vis.regenOrbMesh.visible = true;
        const orbAng = this.elapsedSeconds * 3.4 + u.id * 1.3;
        const orbRad = Math.max(0.62, stats.radius + 0.24);
        vis.regenOrbMesh.position.set(
          Math.cos(orbAng) * orbRad,
          1.82 + Math.sin(this.elapsedSeconds * 5.0 + u.id) * 0.12,
          Math.sin(orbAng) * orbRad,
        );
        vis.regenOrbMesh.rotation.y = this.elapsedSeconds * 2.2 + u.id;
        vis.regenOrbMesh.rotation.z = this.elapsedSeconds * 1.8;
      } else if (vis.regenOrbMesh) {
        vis.regenOrbMesh.visible = false;
      }

      // 2. Solar Transcendence Full Invulnerability Golden Bubble (5s)!
      const hasInvuln = alive && (u.invulnerableTimer ?? 0) > 0;
      if (hasInvuln) {
        if (!vis.invulnDomeMesh) {
          const dome = new THREE.Mesh(this.sharedInvulnDomeGeo, this.sharedInvulnDomeMat);
          dome.position.y = u.kind === 'hero_dzumamoto' ? 1.65 : 1.05;
          dome.raycast = NOOP_INDICATOR_RAYCAST;
          vis.group.add(dome);
          vis.invulnDomeMesh = dome;
        }
        vis.invulnDomeMesh.visible = true;
        const baseDomeR = Math.max(0.82, stats.radius * 1.42);
        const sPulse = 1.0 + Math.sin(this.elapsedSeconds * 9 + u.id) * 0.05;
        vis.invulnDomeMesh.scale.setScalar(baseDomeR * sPulse);
        vis.invulnDomeMesh.rotation.y = this.elapsedSeconds * 1.4;
      } else if (vis.invulnDomeMesh) {
        vis.invulnDomeMesh.visible = false;
      }

      // 2b. Dzumamoto 11.5m Radiant Transcendence Sanctuary Ring while channeling 5s Invulnerability!
      const hasTranscendence = alive && (u.transcendenceTimer ?? 0) > 0;
      if (hasTranscendence) {
        if (!vis.transcendenceAuraMesh) {
          const grp = new THREE.Group();
          const outer = new THREE.Mesh(
            this.sharedTranscendenceOuterGeo,
            this.sharedTranscendenceOuterMat,
          );
          outer.rotation.x = -Math.PI / 2;
          outer.position.y = 0.12;
          outer.raycast = NOOP_INDICATOR_RAYCAST;
          const inner = new THREE.Mesh(
            this.sharedTranscendenceInnerGeo,
            this.sharedTranscendenceInnerMat,
          );
          inner.rotation.x = -Math.PI / 2;
          inner.position.y = 0.1;
          inner.raycast = NOOP_INDICATOR_RAYCAST;
          grp.add(inner, outer);
          vis.group.add(grp);
          vis.transcendenceAuraMesh = grp;
        }
        vis.transcendenceAuraMesh.visible = true;
        vis.transcendenceAuraMesh.rotation.y = this.elapsedSeconds * 0.55;
      } else if (vis.transcendenceAuraMesh) {
        vis.transcendenceAuraMesh.visible = false;
      }

      // 3. Eclipse Curse dark violet-obsidian sphere hovering above cursed enemies!
      const hasCurse = alive && (u.curseTimer ?? 0) > 0;
      if (hasCurse) {
        if (!vis.curseOrbMesh) {
          const curseCore = new THREE.Mesh(this.sharedCurseOrbGeo, this.sharedCurseOrbMat);
          curseCore.raycast = NOOP_INDICATOR_RAYCAST;
          const rim = new THREE.Mesh(this.sharedCurseRimGeo, this.sharedCurseRimMat);
          rim.raycast = NOOP_INDICATOR_RAYCAST;
          curseCore.add(rim);
          vis.group.add(curseCore);
          vis.curseOrbMesh = curseCore;
        }
        vis.curseOrbMesh.visible = true;
        vis.curseOrbMesh.position.set(0, 2.35 + Math.sin(this.elapsedSeconds * 6 + u.id) * 0.08, 0);
        vis.curseOrbMesh.rotation.y = this.elapsedSeconds * 3.0;
        vis.curseOrbMesh.rotation.x = this.elapsedSeconds * 1.8;
      } else if (vis.curseOrbMesh) {
        vis.curseOrbMesh.visible = false;
      }

      // 4. Solar Zenith +40% Attack Speed & Damage blazing golden foot aura (8s)!
      const hasSolarBuff = alive && (u.solarBuffTimer ?? 0) > 0;
      if (hasSolarBuff) {
        if (!vis.solarBuffRing) {
          const ring = new THREE.Mesh(this.sharedSolarRingGeo, this.sharedSolarRingMat);
          ring.scale.setScalar(Math.max(0.76, stats.radius * 1.48));
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.09;
          ring.raycast = NOOP_INDICATOR_RAYCAST;
          vis.group.add(ring);
          vis.solarBuffRing = ring;
        }
        vis.solarBuffRing.visible = true;
        vis.solarBuffRing.rotation.z = this.elapsedSeconds * 2.6;
      } else if (vis.solarBuffRing) {
        vis.solarBuffRing.visible = false;
      }

      // Ground Contact AO Shadow
      if (alive && shadowCursor < MAX_CONTACT_SHADOWS) {
        const shadowScale = stats.radius * 1.32;
        this.tmpEuler.set(0, vis.rotation, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.set(
          shadowScale,
          1,
          u.kind === 'cavalry' || u.kind === 'ozutsu' ? shadowScale * 1.35 : shadowScale,
        );
        this.tmpVec3B.set(vis.x, vis.y + 0.045, vis.z);
        this.tmpMat4.compose(this.tmpVec3B, this.tmpQuat, this.tmpScale);
        this.contactShadowMesh.setMatrixAt(shadowCursor++, this.tmpMat4);
      }

      // GPU Instanced Calligraphic Ensō selection & hover seal
      const showRing = alive && !isDevoured && (u.selected || isHovered);
      if (showRing && selRingCount < MAX_UNIT_OVERLAYS) {
        let ringScale: number;
        let ringYaw: number;
        if (u.selected) {
          if (u.possessedByTeam != null) {
            this.tmpColor.setHex(0x9b1dff);
          } else if (u.team === this.localTeam) {
            const jadeMix = 0.14 + 0.12 * Math.sin(this.elapsedSeconds * 3.0 + vis.id * 0.5);
            this.tmpColor.setHex(0xffe266).lerp(ALLY_JADE_COLOR, jadeMix);
          } else if (u.team === 5) {
            this.tmpColor.setHex(0x47f0d6);
          } else if (u.team === 7) {
            this.tmpColor.setHex(0xffd95a);
          } else if ((u.team as number) === 8) {
            this.tmpColor.setHex(0xd8bc82);
          } else {
            this.tmpColor.setHex(0xff4738);
          }
          const pulse = 1.0 + 0.035 * Math.sin(this.elapsedSeconds * 4.0 + vis.id * 0.7);
          ringYaw = this.elapsedSeconds * 0.55 + vis.id * 0.6;
          ringScale = vis.baseRingScale * pulse;
        } else {
          this.tmpColor.setHex(
            u.team === this.localTeam
              ? 0x6bf0ff
              : u.team === 5
                ? 0x62f5e2
                : u.team === 7
                  ? 0xffe478
                  : (u.team as number) === 8
                    ? 0xd8bc82
                    : 0xff5252,
          );
          const hoverPulse = 1.02 + 0.02 * Math.sin(this.elapsedSeconds * 4.0);
          ringYaw = this.elapsedSeconds * 0.35 + vis.id * 0.6;
          ringScale = vis.baseRingScale * hoverPulse;
        }
        this.tmpEuler.set(0, ringYaw, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.setScalar(ringScale);
        this.tmpVec3B.set(vis.x, vis.y + 0.06, vis.z);
        this.tmpMat4.compose(this.tmpVec3B, this.tmpQuat, this.tmpScale);
        this.unitSelRingInstanced.setMatrixAt(selRingCount, this.tmpMat4);
        this.unitSelRingInstanced.setColorAt(selRingCount, this.tmpColor);
        selRingCount++;
      }

      // GPU Instanced World-Space HP Bar (frame + left-aligned drain fill)
      const showHp = alive && !isDevoured && (u.selected || isHovered || u.hp < u.maxHp - 0.5);
      if (showHp && hpCount < MAX_UNIT_OVERLAYS) {
        const ratio = Math.max(0.01, Math.min(1, u.hp / Math.max(1, u.maxHp)));
        const isHeroOrBoss = stats.isAltarHero || u.kind === 'kansai_dragon' || u.kind === 'ozutsu';
        const barWidthScale = isHeroOrBoss ? 1.22 : 1.0;
        const barHeightScale = isHeroOrBoss ? 1.15 : 1.0;
        const barY = vis.y + vis.barHeight;

        this.tmpVec3B.set(vis.x, barY, vis.z);
        this.tmpScale.set(barWidthScale, barHeightScale, 1);
        this.tmpMat4.compose(this.tmpVec3B, camQuat, this.tmpScale);
        this.unitHpBgInstanced.setMatrixAt(hpCount, this.tmpMat4);

        const leftShift = -(1 - ratio) * 0.54 * barWidthScale;
        this.tmpVec3B
          .set(vis.x, barY, vis.z)
          .addScaledVector(this.tmpVec3C, leftShift)
          .addScaledVector(this.tmpVec3D, 0.005);
        this.tmpScale.set(ratio * barWidthScale, barHeightScale, 1);
        this.tmpMat4.compose(this.tmpVec3B, camQuat, this.tmpScale);
        this.unitHpFillInstanced.setMatrixAt(hpCount, this.tmpMat4);

        this.tmpColor.setHex(
          u.team === this.localTeam
            ? ratio > 0.6
              ? 0x4ee875
              : ratio > 0.3
                ? 0xf6c445
                : 0xff4448
            : u.team === 5
              ? 0x47f0d6
              : u.team === 7
                ? 0xffd95a
                : (u.team as number) === 8
                  ? 0xd8bc82
                  : 0xf04848,
        );
        this.unitHpFillInstanced.setColorAt(hpCount, this.tmpColor);
        hpCount++;
      }

      // GPU Instanced Floating Golden Diamond / Kamon Ink Crest Indicator
      const showCrest = alive && !isDevoured && (u.selected || isHovered);
      if (showCrest && selCrestCount < MAX_UNIT_OVERLAYS) {
        const bob = Math.sin(this.elapsedSeconds * 3.6 + vis.id * 0.9) * 0.07;
        const crestY = vis.y + vis.crestBaseY + (showHp ? 0.32 : 0.05) + bob;
        const crestScale = u.selected
          ? 1.0 + 0.06 * Math.sin(this.elapsedSeconds * 4.0 + vis.id)
          : 0.78;
        this.tmpVec3B.set(vis.x, crestY, vis.z);
        this.tmpScale.setScalar(crestScale);
        this.tmpMat4.compose(this.tmpVec3B, camQuat, this.tmpScale);
        this.unitSelCrestInstanced.setMatrixAt(selCrestCount, this.tmpMat4);
        this.tmpColor.setHex(
          u.selected
            ? u.team === this.localTeam
              ? 0xffdf59
              : u.team === 5
                ? 0x47f0d6
                : u.team === 7
                  ? 0xffd95a
                  : (u.team as number) === 8
                    ? 0xd8bc82
                    : 0xff4738
            : u.team === this.localTeam
              ? 0x6bf0ff
              : u.team === 5
                ? 0x62f5e2
                : u.team === 7
                  ? 0xffe478
                  : (u.team as number) === 8
                    ? 0xd8bc82
                    : 0xff5252,
        );
        this.unitSelCrestInstanced.setColorAt(selCrestCount, this.tmpColor);
        selCrestCount++;
      }
    }

    this.unitSelRingInstanced.count = selRingCount;
    if (selRingCount > 0) {
      this.unitSelRingInstanced.instanceMatrix.needsUpdate = true;
      if (this.unitSelRingInstanced.instanceColor) {
        this.unitSelRingInstanced.instanceColor.needsUpdate = true;
      }
    }

    this.unitHpBgInstanced.count = hpCount;
    this.unitHpFillInstanced.count = hpCount;
    if (hpCount > 0) {
      this.unitHpBgInstanced.instanceMatrix.needsUpdate = true;
      this.unitHpFillInstanced.instanceMatrix.needsUpdate = true;
      if (this.unitHpFillInstanced.instanceColor) {
        this.unitHpFillInstanced.instanceColor.needsUpdate = true;
      }
    }

    this.unitSelCrestInstanced.count = selCrestCount;
    if (selCrestCount > 0) {
      this.unitSelCrestInstanced.instanceMatrix.needsUpdate = true;
      if (this.unitSelCrestInstanced.instanceColor) {
        this.unitSelCrestInstanced.instanceColor.needsUpdate = true;
      }
    }

    if (this.ribbonSegCursor > 0 || this.ribbonNodeCursor > 0) {
      this.waypointRibbonGroup.visible = true;
      this.ribbonLineGeo.setDrawRange(0, this.ribbonSegCursor * 2);
      (this.ribbonLineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.ribbonLineGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      this.ribbonNodesMesh.count = this.ribbonNodeCursor;
      this.ribbonNodesMesh.instanceMatrix.needsUpdate = true;
      if (this.ribbonNodesMesh.instanceColor) {
        this.ribbonNodesMesh.instanceColor.needsUpdate = true;
      }
    } else {
      this.waypointRibbonGroup.visible = false;
    }

    for (const [id, vis] of this.unitVisuals.entries()) {
      if (!this.seenUnitIds.has(id)) {
        this.unitsGroup.remove(vis.group);
        this.disposeUnitVisual(vis);
        this.unitVisuals.delete(id);
      }
    }

    return shadowCursor;
  }

  private applyVillagerEraVisuals(vis: UnitVisual, era: Age, celebrate: boolean): void {
    vis.appliedEra = era;
    const stats = UNITS[vis.kind];
    const unitScaleMult = stats.isAltarHero || stats.armorClasses.includes('demon') ? 0.94 : 0.82;
    const eraScale = era === 1 ? 0.96 : era === 2 ? 1.0 : era === 3 ? 1.04 : 1.08;
    vis.baseScale = stats.scale * unitScaleMult * eraScale;
    vis.modelRoot.scale.setScalar(vis.baseScale);
    vis.villagerGear = applyVillagerEraGear(
      vis.modelRoot,
      era,
      vis.team,
      vis.villagerGear,
      vis.outlineLodVisible,
    );
    if (celebrate) {
      this.vfx.spawnSakuraSparkle(vis.x, vis.y + 1.1, vis.z);
    }
  }

  private createUnitVisual(u: UnitEntity, initialEra: Age = 1): UnitVisual {
    const stats = UNITS[u.kind];
    const unitScaleMult = stats.isAltarHero || stats.armorClasses.includes('demon') ? 0.94 : 0.82;
    const baseUnitScale = stats.scale * unitScaleMult;
    const cloned = this.assetManager.cloneAnimatedModel(
      stats.modelPath,
      stats.isAltarHero || u.kind === 'terracotta_warrior' || u.isDemonCopy || stats.armorClasses.includes('demon')
        ? null
        : u.team,
    );
    const group = new THREE.Group();
    const modelRoot = cloned.scene;
    modelRoot.scale.setScalar(baseUnitScale);
    modelRoot.rotation.y = u.rotation;
    group.add(modelRoot);

    // Authentic Qin Dynasty Terracotta Warrior: preserve sculpted 512px lamellar armor, isolate per-unit eyes for sequential ignition!
    let terracottaEyesMat: THREE.MeshStandardMaterial | undefined;
    let terracottaEyeFlare: THREE.Group | undefined;
    if (u.kind === 'terracotta_warrior') {
      modelRoot.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh || m.userData?.isMangaOutline) return;
        const lowerName = m.name.toLowerCase();
        if (lowerName.includes('terracottaeyes') || lowerName.includes('eyes')) {
          const srcMat = Array.isArray(m.material) ? m.material[0] : m.material;
          const clonedEye =
            srcMat && (srcMat as THREE.MeshStandardMaterial).isMeshStandardMaterial
              ? (srcMat as THREE.MeshStandardMaterial).clone()
              : new THREE.MeshStandardMaterial({ color: 0x472e21, roughness: 0.25 });
          clonedEye.color.setHex(u.eyesAwakened ? 0xfff4a8 : 0x472e21);
          clonedEye.emissive.setHex(u.eyesAwakened ? 0xffaa18 : 0x000000);
          clonedEye.emissiveIntensity = u.eyesAwakened ? 6.5 : 0.0;
          m.material = clonedEye;
          terracottaEyesMat = clonedEye;
        }
      });
      // Crisp additive golden eye-flare visor attached to Head bone so sequential eye-ignition pops even from RTS zoom!
      let headBone: THREE.Object3D | null = null;
      modelRoot.traverse((obj) => {
        if (!headBone && (obj as THREE.Bone).isBone && /^head$/i.test(obj.name)) {
          headBone = obj;
        }
      });
      const flareGroup = new THREE.Group();
      for (const sx of [-1, 1]) {
        const dot = new THREE.Mesh(this.sharedTerracottaFlareGeo, this.sharedTerracottaFlareMat);
        // Local bone space of Head (Head starts at Z=1.69, eyes at Z=1.792, Y=-0.172 -> Three.js +Y=+0.102, +Z=+0.176)
        dot.position.set(sx * 0.044, 0.102, 0.178);
        dot.raycast = NOOP_INDICATOR_RAYCAST;
        flareGroup.add(dot);
      }
      flareGroup.visible = Boolean(u.eyesAwakened);
      if (headBone) {
        (headBone as THREE.Object3D).add(flareGroup);
      } else {
        flareGroup.position.set(0, 1.69, 0);
        modelRoot.add(flareGroup);
      }
      terracottaEyeFlare = flareGroup;
    }

    // Demon Onijutsu Ultimate [4]: Crimson Horned Demonic Copy of ANY resurrected fallen warrior!
    if (u.isDemonCopy) {
      let headBone: THREE.Object3D | null = null;
      modelRoot.traverse((obj) => {
        if (!headBone && (obj as THREE.Bone).isBone && /head/i.test(obj.name)) {
          headBone = obj;
        }
        const m = obj as THREE.Mesh;
        if (!m.isMesh || !m.material || m.userData?.isMangaOutline) return;
        const tintMat = (orig: THREE.Material): THREE.Material => {
          const c = orig.clone();
          c.userData._demonCopyCloned = true;
          if ((c as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const sm = c as THREE.MeshStandardMaterial;
            sm.color.multiply(new THREE.Color(1.45, 0.24, 0.18));
            sm.color.lerp(new THREE.Color(0xc81c14), 0.58);
            sm.emissive = new THREE.Color(0x881205);
            sm.emissiveIntensity = 0.72;
            sm.needsUpdate = true;
          }
          return c;
        };
        m.material = Array.isArray(m.material) ? m.material.map(tintMat) : tintMat(m.material);
      });

      // Explicit demonic features: curved obsidian-crimson Oni horns, blazing scarlet eyes & hellfire aura ring!
      const demonFeatures = new THREE.Group();
      for (const sx of [-1, 1]) {
        const hornBase = new THREE.Mesh(this.sharedDemonHornGeo, this.sharedDemonHornMat);
        hornBase.position.set(sx * 0.13, 0.24, 0.04);
        hornBase.rotation.set(0.32, 0, sx * -0.46);
        hornBase.raycast = NOOP_INDICATOR_RAYCAST;
        demonFeatures.add(hornBase);

        const eye = new THREE.Mesh(this.sharedDemonEyeGeo, this.sharedDemonEyeMat);
        eye.position.set(sx * 0.055, 0.09, 0.17);
        eye.raycast = NOOP_INDICATOR_RAYCAST;
        demonFeatures.add(eye);
      }
      if (headBone) {
        (headBone as THREE.Object3D).add(demonFeatures);
      } else {
        demonFeatures.position.set(0, 1.62, 0);
        modelRoot.add(demonFeatures);
      }

      // Blazing Fire Aura Ring at feet of each resurrected Demon Copy!
      const fireAuraRing = new THREE.Mesh(
        this.sharedDemonFireAuraGeo,
        this.sharedDemonFireAuraMat,
      );
      fireAuraRing.rotation.x = -Math.PI / 2;
      fireAuraRing.position.y = 0.07;
      fireAuraRing.raycast = NOOP_INDICATOR_RAYCAST;
      modelRoot.add(fireAuraRing);
    }

    // Crew-pushed Siege Engine (Ozutsu / Trebuchet): attach wooden push-poles + 2 live animated Ashigaru crewmen!
    let siegeCrew: SiegeCrewMember[] | undefined;
    if (u.kind === 'ozutsu') {
      const leftBeam = new THREE.Mesh(this.sharedOzutsuBeamGeo, this.sharedOzutsuBeamMat);
      leftBeam.position.set(-0.92, 0.78, -0.32);
      leftBeam.castShadow = true;
      const rightBeam = new THREE.Mesh(this.sharedOzutsuBeamGeo, this.sharedOzutsuBeamMat);
      rightBeam.position.set(0.92, 0.78, -0.32);
      rightBeam.castShadow = true;
      const crossBar = new THREE.Mesh(this.sharedOzutsuCrossBarGeo, this.sharedOzutsuBeamMat);
      crossBar.position.set(0, 0.78, -1.42);
      crossBar.castShadow = true;
      modelRoot.add(leftBeam, rightBeam, crossBar);

      siegeCrew = [];
      const crewPositions: ReadonlyArray<[number, number]> = [
        [-0.98, -1.15],
        [0.98, -1.15],
      ];
      const crewScale = 0.88 / Math.max(0.4, stats.scale);
      for (const [cx, cz] of crewPositions) {
        const crewCloned = this.assetManager.cloneAnimatedModel(UNITS.ashigaru.modelPath, u.team);
        const crewRoot = crewCloned.scene;
        crewRoot.scale.setScalar(crewScale);
        crewRoot.position.set(cx, 0, cz);
        // Hide polearm spear & shield so crewmen grip the siege push-beams with free hands
        crewRoot.traverse((obj) => {
          if (obj.name.includes('Cylinder.001') || obj.name.includes('han_shield')) {
            obj.visible = false;
            const out = obj.userData?.mangaOutline as THREE.Object3D | undefined;
            if (out) out.visible = false;
          }
        });
        modelRoot.add(crewRoot);
        const crewMixer = new THREE.AnimationMixer(crewRoot);
        const crewActions = this.buildActionMap<UnitAnimState>(
          crewMixer,
          crewCloned.animations,
          UNIT_ANIM_FALLBACKS,
        );
        siegeCrew.push({
          root: crewRoot,
          mixer: crewMixer,
          actions: crewActions,
          activeAction: null,
          currentState: null,
        });
      }
    }

    const meshMaterials: UnitMeshMaterialEntry[] = [];
    const props: Record<VillagerPropKey, THREE.Object3D[]> = {
      Tool_Axe: [],
      Tool_Pick: [],
      Tool_Hammer: [],
      Tool_Hoe: [],
      Tool_Knife: [],
      Carry_Wood: [],
      Carry_Ore: [],
      Carry_Grain: [],
    };
    let hasVillagerProps = false;

    modelRoot.traverse((obj) => {
      if (u.kind === 'villager') {
        for (let k = 0; k < VILLAGER_PROP_KEYS.length; k++) {
          const key = VILLAGER_PROP_KEYS[k]!;
          if (obj.name === key || obj.name.startsWith(`${key}.`) || obj.name.startsWith(`${key}_`)) {
            props[key].push(obj);
            obj.visible = false;
            hasVillagerProps = true;
          }
        }
      }

      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      if (mesh.userData?.isMangaOutline) {
        mesh.visible = this.outlinesEnabled;
        return;
      }
      const normalMat = mesh.material;
      const flashMat = Array.isArray(normalMat)
        ? normalMat.map((m) => this.assetManager.getHitFlashMaterial(m))
        : this.assetManager.getHitFlashMaterial(normalMat);
      meshMaterials.push({
        mesh,
        normalMaterial: normalMat,
        flashMaterial: flashMat,
      });
    });

    if (hasVillagerProps) {
      for (let k = 0; k < VILLAGER_PROP_KEYS.length; k++) {
        const list = props[VILLAGER_PROP_KEYS[k]!];
        for (let j = 0; j < list.length; j++) {
          const propObj = list[j]!;
          const directOutline = propObj.userData?.mangaOutline as THREE.Object3D | undefined;
          if (directOutline) {
            directOutline.userData.isPropOutline = true;
            directOutline.visible = false;
          }
          propObj.traverse((child) => {
            if (child.userData?.isMangaOutline) {
              child.userData.isPropOutline = true;
              child.visible = false;
            }
          });
        }
      }
    }

    if (u.kind === 'villager') {
      modelRoot.traverse((obj) => {
        const lower = obj.name.toLowerCase();
        if (
          lower.startsWith('chin_ricehat') ||
          lower.startsWith('era1_gear') ||
          lower.startsWith('era2_gear') ||
          lower.startsWith('era3_gear') ||
          lower.startsWith('era4_gear')
        ) {
          const directOutline = obj.userData?.mangaOutline as THREE.Object3D | undefined;
          if (directOutline) {
            directOutline.userData.isPropOutline = true;
            directOutline.visible = false;
          }
          obj.traverse((child) => {
            if (child.userData?.isMangaOutline) {
              child.userData.isPropOutline = true;
              child.visible = false;
            }
          });
        }
      });
    }

    const outlineEntries = this.collectOutlineEntries(modelRoot);

    const mixer = new THREE.AnimationMixer(modelRoot);
    const actions = this.buildActionMap<UnitAnimState>(mixer, cloned.animations, UNIT_ANIM_FALLBACKS);

    const baseRingScale = Math.max(0.62, stats.radius * 1.28);

    // Distinctive 3D Clan Regalia for the 5 Exclusive Clan Units & Heroes!
    let dragonRegaliaGroup: THREE.Object3D | undefined;
    let ownedDisposables: Array<{ dispose: () => void }> | undefined;
    if (
      u.kind === 'oda_tanegashima' ||
      u.kind === 'takeda_akazonae' ||
      u.kind === 'tokugawa_hatamoto' ||
      u.kind === 'iga_jonin' ||
      u.kind === 'uesugi_yamabushi' ||
      u.kind === 'hero_onijutsu' ||
      u.kind === 'hero_dzumamoto' ||
      u.kind === 'hero_shiro'
    ) {
      const regalia = new THREE.Group();
      const disposables: Array<{ dispose: () => void }> = [];
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xf4c430,
        metalness: 0.78,
        roughness: 0.28,
        emissive: 0x5c3c06,
      });
      disposables.push(goldMat);
      if (u.kind === 'oda_tanegashima' || u.kind === 'takeda_akazonae' || u.kind === 'tokugawa_hatamoto') {
        const flagColor =
          u.kind === 'oda_tanegashima' ? 0xc92a1e : u.kind === 'takeda_akazonae' ? 0xe03218 : 0xf4c430;
        const flagMat = new THREE.MeshStandardMaterial({
          color: flagColor,
          roughness: 0.52,
          side: THREE.DoubleSide,
          emissive: u.kind === 'takeda_akazonae' ? 0x551206 : 0x1a1004,
        });
        const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.55, 6);
        const clothGeo = new THREE.BoxGeometry(0.04, 0.85, 0.44);
        disposables.push(flagMat, poleGeo, clothGeo);
        const count = u.kind === 'tokugawa_hatamoto' ? 2 : 1;
        const backZ = u.kind === 'takeda_akazonae' ? -0.55 : -0.32;
        const baseY = u.kind === 'takeda_akazonae' ? 1.25 : 0.85;
        for (let fi = 0; fi < count; fi++) {
          const ox = count === 2 ? (fi === 0 ? -0.24 : 0.24) : 0;
          const pole = new THREE.Mesh(poleGeo, goldMat);
          pole.position.set(ox, baseY + 0.75, backZ);
          const cloth = new THREE.Mesh(clothGeo, flagMat);
          cloth.position.set(ox, baseY + 1.08, backZ - 0.24);
          regalia.add(pole, cloth);
        }
        if (u.kind === 'tokugawa_hatamoto') {
          // Golden protective aura ring beneath Hatamoto Guard!
          const auraGeo = new THREE.RingGeometry(0.68, 0.82, 24);
          const auraMat = new THREE.MeshBasicMaterial({
            color: 0xffdf66,
            transparent: true,
            opacity: 0.52,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          disposables.push(auraGeo, auraMat);
          const aura = new THREE.Mesh(auraGeo, auraMat);
          aura.rotation.x = -Math.PI / 2;
          aura.position.y = 0.07;
          aura.raycast = NOOP_INDICATOR_RAYCAST;
          regalia.add(aura);
        }
      } else if (u.kind === 'iga_jonin') {
        // Glowing jade-emerald venom aura ring around Iga Shadow Master
        const jadeGeo = new THREE.RingGeometry(0.54, 0.68, 20);
        const jadeMat = new THREE.MeshBasicMaterial({
          color: 0x3cf0a8,
          transparent: true,
          opacity: 0.56,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        disposables.push(jadeGeo, jadeMat);
        const jadeRing = new THREE.Mesh(jadeGeo, jadeMat);
        jadeRing.rotation.x = -Math.PI / 2;
        jadeRing.position.y = 0.07;
        jadeRing.raycast = NOOP_INDICATOR_RAYCAST;
        regalia.add(jadeRing);
      } else if (u.kind === 'uesugi_yamabushi') {
        // Golden sacred spirit halo behind Yamabushi Mystic's shoulders
        const haloGeo = new THREE.TorusGeometry(0.46, 0.04, 6, 18);
        disposables.push(haloGeo);
        const halo = new THREE.Mesh(haloGeo, goldMat);
        halo.position.set(0, 1.48, -0.26);
        regalia.add(halo);
      } else if (u.kind === 'hero_onijutsu') {
        // Blazing crimson-gold Fire Hero Aura ring at Demon Onijutsu's feet!
        const fireGeo = new THREE.RingGeometry(0.68, 0.92, 28);
        const fireMat = new THREE.MeshBasicMaterial({
          color: 0xff5a18,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const fireRing = new THREE.Mesh(fireGeo, fireMat);
        fireRing.rotation.x = -Math.PI / 2;
        fireRing.position.y = 0.08;
        fireRing.raycast = NOOP_INDICATOR_RAYCAST;
        const innerGeo = new THREE.RingGeometry(0.48, 0.58, 24);
        const innerMat = new THREE.MeshBasicMaterial({
          color: 0xffd24d,
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        disposables.push(fireGeo, fireMat, innerGeo, innerMat);
        const innerRing = new THREE.Mesh(innerGeo, innerMat);
        innerRing.rotation.x = -Math.PI / 2;
        innerRing.position.y = 0.09;
        innerRing.raycast = NOOP_INDICATOR_RAYCAST;
        regalia.add(fireRing, innerRing);
      } else if (u.kind === 'hero_dzumamoto') {
        // Radiant Solar Mandala rings floating gently beneath Dzumamoto's levitating lotus seat!
        const outerGeo = new THREE.RingGeometry(0.62, 0.84, 32);
        const outerMat = new THREE.MeshBasicMaterial({
          color: 0xffd84a,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const outerSunRing = new THREE.Mesh(outerGeo, outerMat);
        outerSunRing.rotation.x = -Math.PI / 2;
        outerSunRing.position.y = 0.09;
        outerSunRing.raycast = NOOP_INDICATOR_RAYCAST;
        const innerGeo = new THREE.RingGeometry(0.36, 0.48, 28);
        const innerMat = new THREE.MeshBasicMaterial({
          color: 0xfff4b0,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        disposables.push(outerGeo, outerMat, innerGeo, innerMat);
        const innerSunRing = new THREE.Mesh(innerGeo, innerMat);
        innerSunRing.rotation.x = -Math.PI / 2;
        innerSunRing.position.y = 0.11;
        innerSunRing.raycast = NOOP_INDICATOR_RAYCAST;
        regalia.add(outerSunRing, innerSunRing);
      } else if (u.kind === 'hero_shiro') {
        // Imperial Jade-Gold Dragon Wind Aura beneath Shiro & Kansai!
        const jadeGeo = new THREE.RingGeometry(1.18, 1.44, 32);
        const jadeMat = new THREE.MeshBasicMaterial({
          color: 0x35e6a8,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const jadeAura = new THREE.Mesh(jadeGeo, jadeMat);
        jadeAura.rotation.x = -Math.PI / 2;
        jadeAura.position.y = 0.08;
        jadeAura.raycast = NOOP_INDICATOR_RAYCAST;
        const goldGeo = new THREE.RingGeometry(0.92, 1.06, 28);
        const goldMatA = new THREE.MeshBasicMaterial({
          color: 0xffd24d,
          transparent: true,
          opacity: 0.68,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        disposables.push(jadeGeo, jadeMat, goldGeo, goldMatA);
        const goldAura = new THREE.Mesh(goldGeo, goldMatA);
        goldAura.rotation.x = -Math.PI / 2;
        goldAura.position.y = 0.095;
        goldAura.raycast = NOOP_INDICATOR_RAYCAST;
        regalia.add(jadeAura, goldAura);
        dragonRegaliaGroup = regalia;
      }
      modelRoot.add(regalia);
      ownedDisposables = disposables;
    }

    const barHeight =
      stats.kind === 'hero_shiro'
        ? 3.65
        : stats.kind === 'kansai_dragon'
          ? 3.25
          : stats.kind === 'hero_onijutsu'
        ? 3.55
        : stats.kind === 'hero_dzumamoto'
          ? 3.35
          : stats.kind === 'ozutsu'
          ? 2.8
          : stats.kind === 'daimyo' || stats.kind === 'cavalry' || stats.kind === 'takeda_akazonae'
            ? 2.45
            : 2.05;
    const crestBaseY = barHeight + 0.14;

    group.position.set(u.x, u.y, u.z);
    this.tagPickable(group, 'unit', u.id);

    let devourHandBone: THREE.Object3D | undefined;
    let devourMouthBone: THREE.Object3D | undefined;
    if (u.kind === 'hero_onijutsu') {
      modelRoot.traverse((obj) => {
        if ((obj as THREE.Bone).isBone) {
          if (obj.name === 'ForearmL') devourHandBone = obj;
          if (obj.name === 'Head' || obj.name === 'Jaw') {
            if (!devourMouthBone || obj.name === 'Jaw') devourMouthBone = obj;
          }
        }
      });
    }

    // Separate Dragon Kansai & Rider Shiro mesh handles for 7s Dragon Separation Ultimate [4]!
    let kansaiMeshes: THREE.Object3D[] | undefined;
    let shiroRiderMeshes: THREE.Object3D[] | undefined;
    if (u.kind === 'hero_shiro' || u.kind === 'kansai_dragon') {
      modelRoot.rotation.order = 'YXZ';
      kansaiMeshes = [];
      shiroRiderMeshes = [];
      modelRoot.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || mesh.userData.isMangaOutline) return;
        const n = mesh.name || '';
        if (n.includes('Kansai_Dragon')) {
          kansaiMeshes!.push(mesh);
        } else if (n.includes('Shiro_Rider') || n.includes('Cube.017')) {
          shiroRiderMeshes!.push(mesh);
          if (u.kind === 'kansai_dragon') {
            mesh.visible = false;
            const out = mesh.userData?.mangaOutline as THREE.Object3D | undefined;
            if (out) {
              out.userData.forceHiddenPart = true;
              out.visible = false;
            }
          }
        }
      });
    }

    let maidenSkirtNodes: THREE.Object3D[] | undefined;
    let spiderPartNodes: THREE.Object3D[] | undefined;
    const jorogumoVisualMorph = u.kind === 'demon_jorogumo' ? (u.jorogumoMutated ? 1 : 0) : undefined;
    if (u.kind === 'demon_jorogumo') {
      maidenSkirtNodes = [];
      spiderPartNodes = [];
      modelRoot.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || mesh.userData?.isMangaOutline) return;
        const n = mesh.name || '';
        if (/MaidenSkirt/i.test(n)) {
          maidenSkirtNodes!.push(mesh);
          const showM = (jorogumoVisualMorph ?? 0) < 0.35;
          mesh.visible = showM;
          const out = mesh.userData?.mangaOutline as THREE.Object3D | undefined;
          if (out) {
            out.userData.forceHiddenPart = !showM;
            out.visible = showM;
          }
        } else if (/SpiderParts/i.test(n)) {
          spiderPartNodes!.push(mesh);
          const showS = (jorogumoVisualMorph ?? 0) >= 0.2;
          mesh.visible = showS;
          const out = mesh.userData?.mangaOutline as THREE.Object3D | undefined;
          if (out) {
            out.userData.forceHiddenPart = !showS;
            out.visible = showS;
          }
        }
      });
    }

    const vis: UnitVisual = {
      id: u.id,
      kind: u.kind,
      team: u.team,
      group,
      modelRoot,
      baseScale: baseUnitScale,
      mixer,
      actions,
      activeAction: null,
      currentState: null,
      pendingAnimationDt: 0,
      lastAttackSeq: u.attackSeq,
      isFlashing: false,
      stealthApplied: false,
      meshMaterials,
      props,
      hasVillagerProps,
      appliedEra: initialEra,
      villagerGear: null,
      siegeCrew,
      baseRingScale,
      barHeight,
      crestBaseY,
      outlineEntries,
      highlightState: null,
      outlineLodVisible: this.outlinesEnabled,
      x: u.x,
      y: u.y,
      z: u.z,
      rotation: u.rotation,
      prevX: u.x,
      prevY: u.y,
      prevZ: u.z,
      prevRot: u.rotation,
      currX: u.x,
      currY: u.y,
      currZ: u.z,
      currRot: u.rotation,
      netBuf: [],
      dustTimer: Math.random() * 0.16,
      terracottaEyesMat,
      terracottaEyesLit: Boolean(u.eyesAwakened),
      terracottaEyeFlare,
      devourHandBone,
      devourMouthBone,
      flightAlt: u.kind === 'kansai_dragon' ? 1.8 : 0,
      dragonBank: 0,
      dragonPitch: 0,
      prevYaw: u.rotation,
      prevAlt: u.kind === 'kansai_dragon' ? 1.8 : 0,
      kansaiMeshes,
      shiroRiderMeshes,
      dragonRegaliaGroup,
      maidenSkirtNodes,
      spiderPartNodes,
      jorogumoVisualMorph,
      ownedDisposables,
    };

    if (u.kind === 'villager') {
      this.applyVillagerEraVisuals(vis, initialEra, false);
    }

    this.updateUnitAnim(vis, u, true);
    return vis;
  }

  private updateVillagerProps(vis: UnitVisual, u: UnitEntity): void {
    for (let k = 0; k < VILLAGER_PROP_KEYS.length; k++) {
      const list = vis.props[VILLAGER_PROP_KEYS[k]!];
      for (let j = 0; j < list.length; j++) {
        const propObj = list[j]!;
        propObj.visible = false;
        const outline = propObj.userData?.mangaOutline as THREE.Object3D | undefined;
        if (outline) outline.visible = false;
      }
    }

    let activeProp: VillagerPropKey | null = null;
    switch (u.animState) {
      case 'Chop':
        activeProp = 'Tool_Axe';
        break;
      case 'Mine':
        activeProp = 'Tool_Pick';
        break;
      case 'Build':
        activeProp = 'Tool_Hammer';
        break;
      case 'Farm':
        activeProp = 'Tool_Hoe';
        break;
      case 'Butcher':
        activeProp = 'Tool_Knife';
        break;
      case 'Carry':
        if (u.carryKind === 'wood') activeProp = 'Carry_Wood';
        else if (u.carryKind === 'gold' || u.carryKind === 'stone') activeProp = 'Carry_Ore';
        else if (u.carryKind === 'food') activeProp = 'Carry_Grain';
        break;
      default:
        break;
    }

    if (activeProp) {
      const list = vis.props[activeProp];
      const showOutline = vis.outlineLodVisible;
      for (let j = 0; j < list.length; j++) {
        const propObj = list[j]!;
        propObj.visible = true;
        const outline = propObj.userData?.mangaOutline as THREE.Object3D | undefined;
        if (outline) outline.visible = showOutline;
      }
    }
  }

  private updateUnitAnim(vis: UnitVisual, u: UnitEntity, initial = false): void {
    const isDismountedShiro = u.kind === 'hero_shiro' && (u.shiroDismountedTimer ?? 0) > 0;
    const isAirborneDragon =
      u.hp > 0 &&
      (u.kind === 'kansai_dragon' ||
        (u.kind === 'hero_shiro' && !isDismountedShiro && ((u.flyingTimer ?? 0) > 0 || vis.flightAlt > 0.25)));
    let nextState: UnitAnimState =
      isAirborneDragon &&
      (u.animState === 'Idle' || u.animState === 'Walk' || u.animState === 'Run') &&
      vis.actions.has('Fly')
        ? 'Fly'
        : u.animState;
    if (u.hp > 0) {
      if (u.kind === 'demon_jorogumo') {
        if ((u.jorogumoEatTimer ?? 0) > 0) {
          nextState = 'Eat';
        } else if ((u.jorogumoMorphTimer ?? 0) > 0) {
          nextState = 'Transform';
        }
      } else if (u.kind === 'demon_ondeko' && u.ondekoSpinning) {
        nextState = 'DanceSpin';
      } else if (u.kind === 'demon_suuiba' && (u.suuibaLeapTimer ?? 0) > 0) {
        nextState = 'Leap';
      }
    }
    const attackRestarted = !initial && u.attackSeq !== vis.lastAttackSeq;
    if (attackRestarted) {
      vis.lastAttackSeq = u.attackSeq;
      if (vis.kind === 'ozutsu') {
        vis.siegeFireElapsed = 0;
      }
    }

    if (vis.currentState === nextState && !attackRestarted) return;
    vis.currentState = nextState;

    const nextAction = vis.actions.get(nextState);
    if (!nextAction) return;

    const isAttackState = nextState === 'Attack' || nextState === 'Attack2';
    const isCastState = nextState === 'CastSlam' || nextState === 'CastSummon' || nextState === 'CastDevour';
    const isRitualOnce =
      nextState === 'Emerge' || nextState === 'Awaken' || nextState === 'Transform' || nextState === 'Leap';
    const stats = UNITS[vis.kind];
    if (isAttackState) {
      const clipDur = Math.max(0.2, nextAction.getClip().duration);
      // Match the physical attack clip duration strictly to the actual firing/swing window (~0.85..1.1s),
      // NEVER stretching across a 5.5s cannon reload!
      const targetAttackDur =
        vis.kind === 'ozutsu'
          ? 1.05
          : stats.projectileKind
            ? 0.82
            : Math.min(0.95, Math.max(0.5, stats.attackRate));
      nextAction.timeScale = clamp(clipDur / targetAttackDur, 0.75, 2.4);
    } else if (isCastState) {
      const clipDur = Math.max(0.4, nextAction.getClip().duration);
      const targetDur =
        vis.kind === 'hero_dzumamoto' && nextState === 'CastDevour'
          ? 1.65
          : vis.kind === 'hero_onijutsu' && nextState === 'CastDevour'
            ? 1.28
            : nextState === 'CastSummon'
              ? 1.05
              : 0.84;
      nextAction.timeScale = clamp(clipDur / targetDur, 0.65, 2.0);
    } else if (isRitualOnce) {
      const clipDur = Math.max(0.25, nextAction.getClip().duration);
      const targetDur = nextState === 'Emerge' ? 1.15 : 0.50;
      nextAction.timeScale = clamp(clipDur / targetDur, 0.45, 2.2);
    } else {
      nextAction.timeScale = 1.0;
    }

    if (nextState === 'Death' || isCastState || isRitualOnce || isAttackState) {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    } else {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.clampWhenFinished = false;
    }

    const isDragonUnit = vis.kind === 'hero_shiro' || vis.kind === 'kansai_dragon';
    const isCombatSnap = isAttackState || isCastState;
    const fadeDur = isDragonUnit ? (isCombatSnap ? 0.12 : 0.24) : 0.16;

    nextAction.reset();
    if (initial) {
      const dur = nextAction.getClip().duration;
      if (dur > 0 && nextState !== 'Death' && !isCastState && !isRitualOnce && nextState !== 'Statue') {
        nextAction.time = Math.random() * dur;
      }
      nextAction.play();
    } else if (attackRestarted) {
      if (isDragonUnit && vis.activeAction && vis.activeAction !== nextAction) {
        nextAction.play();
        vis.activeAction.crossFadeTo(nextAction, 0.12, false);
      } else {
        if (vis.activeAction && vis.activeAction !== nextAction) {
          vis.activeAction.stop();
        }
        nextAction.play();
      }
    } else if (vis.activeAction && vis.activeAction !== nextAction) {
      nextAction.play();
      vis.activeAction.crossFadeTo(nextAction, fadeDur, !isDragonUnit);
    } else {
      nextAction.play();
    }
    vis.activeAction = nextAction;

    // Sync animated Ashigaru siege crewmen alongside trebuchet state!
    if (vis.siegeCrew) {
      const crewState: UnitAnimState =
        nextState === 'Death'
          ? 'Death'
          : nextState === 'Walk' || nextState === 'Run'
            ? 'Walk'
            : nextState === 'Attack' || nextState === 'Attack2'
              ? 'Attack'
              : 'Idle';
      for (const crew of vis.siegeCrew) {
        if (crew.currentState === crewState && !attackRestarted) continue;
        crew.currentState = crewState;
        const cAct = crew.actions.get(crewState);
        if (!cAct) continue;
        cAct.timeScale = crewState === 'Walk' ? 1.25 : 1.0;
        if (crewState === 'Death') {
          cAct.setLoop(THREE.LoopOnce, 1);
          cAct.clampWhenFinished = true;
        } else {
          cAct.setLoop(THREE.LoopRepeat, Infinity);
          cAct.clampWhenFinished = false;
        }
        cAct.reset();
        if (crew.activeAction && crew.activeAction !== cAct) {
          cAct.play();
          crew.activeAction.crossFadeTo(cAct, 0.16, true);
        } else {
          cAct.play();
        }
        crew.activeAction = cAct;
      }
    }
  }

  private syncBuildings(
    dt: number,
    buildings: BuildingEntity[],
    fog: FogLike | null,
    players: Record<TeamId, PlayerState>,
  ): void {
    this.seenBuildingIds.clear();
    const cam = this.cameraController.camera;

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i]!;
      if (b.hp <= 0) continue;
      this.seenBuildingIds.add(b.id);
      const teamEra: Age = players[b.team]?.age ?? 1;

      let vis = this.buildingVisuals.get(b.id);
      if (vis && (vis.kind !== b.kind || vis.team !== b.team)) {
        this.buildingsGroup.remove(vis.group);
        this.terrainRenderer?.removeBuildingDecal(b.id);
        (vis.selectionRing.material as THREE.Material).dispose();
        (vis.cornerBrackets.material as THREE.Material).dispose();
        vis.hpFillMat.dispose();
        vis.rallyLine.geometry.dispose();
        (vis.rallyLine.material as THREE.Material).dispose();
        this.buildingVisuals.delete(b.id);
        vis = undefined;
      }
      if (!vis) {
        vis = this.createBuildingVisual(b, teamEra);
        this.buildingVisuals.set(b.id, vis);
        this.buildingsGroup.add(vis.group);
      } else if (vis.appliedEra !== teamEra) {
        this.applyBuildingEraVisuals(vis, teamEra, b.isConstructed);
      }

      const fogState = this.sampleFogState(fog, b.x, b.z);
      const isAllyBldg = b.team === this.localTeam;
      const isVisible = isAllyBldg || fogState >= 1;
      vis.group.visible = isVisible;
      vis.group.position.set(b.x, b.y, b.z);

      // Animate era-evolution pop & fluttering clan nobori banners
      if (vis.eraPopTimer > 0) {
        vis.eraPopTimer = Math.max(0, vis.eraPopTimer - dt);
        const popT = vis.eraPopTimer / 0.6;
        const bounce = 1 + Math.sin(popT * Math.PI) * 0.16;
        const isWallOrGate = vis.kind === 'wall' || vis.kind === 'gate';
        const xzFactor = isWallOrGate ? 1 : 1 + (bounce - 1) * 0.4;
        vis.modelRoot.scale.set(
          vis.baseFitScale * vis.eraScaleXZ * xzFactor,
          vis.baseFitScaleY * vis.eraScaleY * bounce,
          vis.baseFitScaleZ * vis.eraScaleXZ * xzFactor,
        );
      }
      if (isVisible && vis.eraBanners.length > 0) {
        animateEraDecorBanners(vis.eraBanners, this.elapsedSeconds, vis.id * 0.7);
      }

      if (vis.gateDoorL || vis.gateDoorR) {
        const open = (b as unknown as { gateOpenProgress?: number }).gateOpenProgress ?? 0;
        if (vis.gateDoorL) vis.gateDoorL.rotation.y = open * 1.32;
        if (vis.gateDoorR) vis.gateDoorR.rotation.y = -open * 1.32;
      }

      // Rising construction scaffolding (no flat Y-squash!) & Ishigaki plinth elevation when complete
      if (!b.isConstructed) {
        vis.scaffoldingRoot.visible = true;
        vis.eraDecorGroup.visible = false;
        const p = Math.max(0.02, Math.min(1, b.buildProgress));
        vis.modelRoot.position.y = -vis.modelHeight * (1 - p);
      } else {
        vis.scaffoldingRoot.visible = false;
        vis.eraDecorGroup.visible = true;
        vis.modelRoot.position.y = vis.eraPlinthHeight;

        // Rising temple incense, hearth smoke & Hero Altar fire embers
        if (
          isVisible &&
          (b.kind === 'town_center' ||
            b.kind === 'house' ||
            b.kind === 'forge' ||
            b.kind === 'shrine' ||
            b.kind === 'hero_altar' ||
            b.kind === 'demon_barracks')
        ) {
          vis.smokeTimer += dt;
          if (vis.smokeTimer >= 0.44) {
            vis.smokeTimer = 0;
            this.cullSphere.set(this.tmpVec3.set(b.x, b.y + vis.modelHeight * 0.8, b.z), b.radius + 4);
            if (this.frustum.intersectsSphere(this.cullSphere)) {
              if (b.kind === 'hero_altar' || b.kind === 'demon_barracks') {
                this.vfx.spawnHeroFireAura(b.x, b.y + 1.4, b.z, b.kind === 'demon_barracks' ? 1.15 : 1.35);
              } else {
                const smokeH = vis.modelHeight * 0.92;
                this.vfx.spawnChimneySmoke(b.x + 0.45, b.y + smokeH, b.z - 0.35);
              }
            }
          }
        }
      }

      const isHovered = this.hoveredTarget?.type === 'building' && this.hoveredTarget.id === b.id;
      const bldgFlashRem = this.buildingCommandFlashes.get(b.id) ?? 0;
      const isFlashing = bldgFlashRem > 0;
      const nextHighlight: OutlineHighlightMode | null = b.selected
        ? isAllyBldg
          ? 'selected_ally'
          : 'selected_enemy'
        : isFlashing
          ? 'selected_ally'
          : isHovered
            ? isAllyBldg
              ? 'hover_ally'
              : 'hover_enemy'
            : null;

      const highlightChanged = vis.highlightState !== nextHighlight;
      if (highlightChanged) {
        vis.highlightState = nextHighlight;
        this.applyOutlineHighlight(vis.outlineEntries, nextHighlight);
      }

      const showBldgOutline = vis.highlightState !== null || this.outlinesEnabled;
      if (vis.outlineLodVisible !== showBldgOutline || highlightChanged) {
        vis.outlineLodVisible = showBldgOutline;
        for (let oe = 0; oe < vis.outlineEntries.length; oe++) {
          const entry = vis.outlineEntries[oe]!;
          if (!entry.isPropOutline) {
            entry.outline.visible = showBldgOutline;
          }
        }
      }

      const showRing = b.selected || isHovered || isFlashing;
      vis.selectionRing.visible = showRing;
      if (showRing) {
        const mat = vis.selectionRing.material as THREE.MeshBasicMaterial;
        if (b.selected || isFlashing) {
          if (mat.map !== this.selectedEnsoTex) {
            mat.map = this.selectedEnsoTex;
          }
          if (isAllyBldg) {
            const jadeMix = isFlashing
              ? 0.45 + 0.45 * Math.sin(this.elapsedSeconds * 16.0)
              : 0.16 + 0.14 * Math.sin(this.elapsedSeconds * 3.0 + vis.id * 0.4);
            this.tmpColor.copy(ALLY_GOLD_COLOR).lerp(ALLY_JADE_COLOR, jadeMix);
            mat.color.copy(this.tmpColor);
          } else if (b.team === 5) {
            mat.color.setHex(0x47f0d6);
          } else if (b.team === 7) {
            mat.color.setHex(0xffd95a);
          } else if ((b.team as number) === 8) {
            mat.color.setHex(0xd8bc82);
          } else {
            mat.color.setHex(0xff4738);
          }
          const flashFade = isFlashing ? clamp(bldgFlashRem / BUILDING_COMMAND_FLASH_DUR, 0, 1) : 1;
          mat.opacity = b.selected ? 0.94 : 0.45 + 0.5 * flashFade;
          const pulse = isFlashing
            ? 1.03 + 0.08 * Math.sin((BUILDING_COMMAND_FLASH_DUR - bldgFlashRem) * 14.0)
            : 1.0 + 0.035 * Math.sin(this.elapsedSeconds * 4.0 + vis.id * 0.5);
          vis.selectionRing.rotation.y = this.elapsedSeconds * (isFlashing ? 1.8 : 0.55) + vis.id * 0.4;
          vis.selectionRing.scale.setScalar(vis.baseRingScale * pulse);
        } else {
          if (mat.map !== this.hoverEnsoTex) {
            mat.map = this.hoverEnsoTex;
          }
          mat.color.setHex(
            isAllyBldg
              ? 0xfff2c2
              : b.team === 5
                ? 0x62f5e2
                : b.team === 7
                  ? 0xffe478
                  : (b.team as number) === 8
                    ? 0xd8bc82
                    : 0xff664d,
          );
          mat.opacity = isAllyBldg ? 0.62 : 0.72;
          const hoverPulse = 1.02 + 0.02 * Math.sin(this.elapsedSeconds * 4.0);
          vis.selectionRing.rotation.y = this.elapsedSeconds * 0.35 + vis.id * 0.4;
          vis.selectionRing.scale.setScalar(vis.baseRingScale * hoverPulse);
        }
      }

      vis.cornerBrackets.visible = b.selected;
      if (b.selected) {
        const bracketMat = vis.cornerBrackets.material as THREE.MeshBasicMaterial;
        bracketMat.color.setHex(
          isAllyBldg ? 0xffe166 : b.team === 5 ? 0x47f0d6 : (b.team as number) === 8 ? 0xd8bc82 : 0xff4738,
        );
        const bracketPulse = 1.03 + 0.025 * Math.sin(this.elapsedSeconds * 3.5 + vis.id);
        vis.cornerBrackets.scale.setScalar(vis.baseRingScale * bracketPulse);
      }

      const showHp = b.selected || b.hp < b.maxHp;
      vis.hpBarGroup.visible = showHp;
      if (showHp) {
        vis.hpBarGroup.quaternion.copy(cam.quaternion);
        const ratio = Math.max(0.01, Math.min(1, b.hp / Math.max(1, b.maxHp)));
        vis.hpFill.scale.x = ratio;
        vis.hpFill.position.x = -(1 - ratio) * 0.54;
        vis.hpFillMat.color.setHex(
          isAllyBldg
            ? ratio > 0.4
              ? 0x45d963
              : 0xf0ad3c
            : b.team === 5
              ? 0x47f0d6
              : b.team === 7
                ? 0xffd95a
                : (b.team as number) === 8
                  ? 0xd8bc82
                  : 0xe04545,
        );
      }

      // Rally point flag when selected
      if (b.selected && isAllyBldg && b.rallyPoint && b.isConstructed) {
        vis.rallyGroup.visible = true;
        const ry = this.map ? this.map.sampleHeight(b.rallyPoint.x, b.rallyPoint.z) : b.y;
        const dx = b.rallyPoint.x - b.x;
        const dy = ry - b.y;
        const dz = b.rallyPoint.z - b.z;
        vis.rallyFlag.position.set(dx, dy, dz);
        const linePos = vis.rallyLine.geometry.attributes.position as THREE.BufferAttribute;
        linePos.setXYZ(0, 0, 0.25, 0);
        linePos.setXYZ(1, dx, dy + 0.25, dz);
        linePos.needsUpdate = true;
      } else {
        vis.rallyGroup.visible = false;
      }
    }

    for (const [id, vis] of this.buildingVisuals.entries()) {
      if (!this.seenBuildingIds.has(id)) {
        this.buildingsGroup.remove(vis.group);
        this.terrainRenderer?.removeBuildingDecal(id);
        (vis.selectionRing.material as THREE.Material).dispose();
        (vis.cornerBrackets.material as THREE.Material).dispose();
        vis.hpFillMat.dispose();
        vis.rallyLine.geometry.dispose();
        (vis.rallyLine.material as THREE.Material).dispose();
        vis.rallyFlag.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.geometry.dispose();
            if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
            else m.material.dispose();
          }
        });
        this.buildingVisuals.delete(id);
      }
    }
  }

  private fitBuildingModelToFootprint(modelRoot: THREE.Object3D, kind: BuildingKind): number {
    const stats = BUILDINGS[kind];
    const rawBox = new THREE.Box3().setFromObject(modelRoot);
    const rawX = Math.max(0.5, rawBox.max.x - rawBox.min.x);
    const rawZ = Math.max(0.5, rawBox.max.z - rawBox.min.z);
    if (kind === 'wall') {
      const sx = 3.65 / rawX;
      const sy = rawX > 10 ? 0.56 : sx;
      const sz = rawX > 10 ? 1.52 / rawZ : sx;
      modelRoot.scale.set(sx, sy, sz);
      modelRoot.updateMatrixWorld(true);
      const bbox = new THREE.Box3().setFromObject(modelRoot);
      return Math.max(2.2, bbox.max.y);
    }
    if (kind === 'gate') {
      const fitScale = Math.max(0.25, Math.min(2.2, 4.65 / rawX));
      modelRoot.scale.setScalar(fitScale);
      modelRoot.updateMatrixWorld(true);
      const bbox = new THREE.Box3().setFromObject(modelRoot);
      return Math.max(2.2, bbox.max.y);
    }
    const span = Math.max(0.5, rawX, rawZ);
    const mult =
      kind === 'farm'
        ? 2.22
        : kind === 'watch_tower'
          ? 2.50
          : kind === 'town_center' || kind === 'castle'
            ? 3.05
            : kind === 'dojo' ||
                kind === 'archery' ||
                kind === 'stable' ||
                kind === 'hero_altar' ||
                kind === 'demon_barracks'
              ? 2.72
              : 2.82;
    const targetSpan = stats.footprintRadius * mult;
    const fitScale = Math.max(0.45, Math.min(2.20, targetSpan / span));
    modelRoot.scale.setScalar(fitScale);
    modelRoot.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(modelRoot);
    return Math.max(1.8, bbox.max.y);
  }

  private instantiateBuildingModel(civ: CivId, kind: BuildingKind, team: TeamId | null): THREE.Object3D {
    const modelPath = getBuildingModelPath(civ, kind);
    if (!this.assetManager.isAssetFallback(modelPath)) {
      const sceneRoot = this.assetManager.cloneAnimatedModel(modelPath, team).scene;
      if (!this.outlinesEnabled) {
        sceneRoot.traverse((obj) => {
          if (obj.userData?.isMangaOutline) obj.visible = false;
        });
      }
      return sceneRoot;
    }
    const fallbackRoot = this.japaneseBuildings.create(kind, team);
    fallbackRoot.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.material) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        this.assetManager.applyOkamiMaterial(mat, { isBuilding: true });
      }
    });
    this.assetManager.attachMangaOutlines(fallbackRoot, 0.96, false);
    if (!this.outlinesEnabled) {
      fallbackRoot.traverse((obj) => {
        if (obj.userData?.isMangaOutline) obj.visible = false;
      });
    }
    return fallbackRoot;
  }

  private applyBuildingEraVisuals(vis: BuildingVisual, era: Age, celebrate: boolean): void {
    vis.appliedEra = era;
    const stats = BUILDINGS[vis.kind];

    // Rebuild dramatic organic architectural transformation using sculpted Blender pagoda/tenshu/tatara GLBs!
    vis.eraDecorGroup.clear();
    const decor = buildEraBuildingDecor(
      vis.kind,
      era,
      vis.team,
      stats.footprintRadius,
      vis.modelHeight,
      (modelPath) => {
        try {
          return this.assetManager.cloneAnimatedModel(modelPath, null).scene;
        } catch {
          return null;
        }
      },
    );
    // Attach manga outlines only to procedural parts (cloned GLB modules already carry manga outlines!)
    decor.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && !m.userData?.isMangaOutline && !m.userData?.mangaOutline) {
        this.assetManager.attachMangaOutlines(m, 0.96, false);
      }
    });
    if (!this.outlinesEnabled) {
      decor.group.traverse((obj) => {
        if (obj.userData?.isMangaOutline) obj.visible = false;
      });
    }
    vis.eraDecorGroup.add(decor.group);
    vis.eraBanners = decor.banners;
    vis.eraPlinthHeight = decor.plinthHeight;
    if (vis.kind === 'wall' || vis.kind === 'gate') {
      // Keep exact glued wall/gate dimensions invariant across Eras so seams never drift!
      vis.eraScaleXZ = 1;
      vis.eraScaleY = 1;
      vis.modelRoot.scale.set(vis.baseFitScale, vis.baseFitScaleY, vis.baseFitScaleZ);
    } else {
      vis.eraScaleXZ = decor.scaleXZ;
      vis.eraScaleY = decor.scaleY;
      vis.modelRoot.scale.set(
        vis.baseFitScale * decor.scaleXZ,
        vis.baseFitScaleY * decor.scaleY,
        vis.baseFitScaleZ * decor.scaleXZ,
      );
    }
    vis.modelRoot.position.y = decor.plinthHeight;

    if (celebrate) {
      vis.eraPopTimer = 0.6;
      this.vfx.spawnSakuraSparkle(vis.group.position.x, vis.group.position.y + 1.6, vis.group.position.z);
    }
  }

  private createBuildingVisual(b: BuildingEntity, initialEra: Age = 1): BuildingVisual {
    const stats = BUILDINGS[b.kind];
    const group = new THREE.Group();
    group.position.set(b.x, b.y, b.z);

    const modelRoot = this.instantiateBuildingModel(b.civ, b.kind, b.team);
    const roofHeight = this.fitBuildingModelToFootprint(modelRoot, b.kind);
    const baseFitScale = modelRoot.scale.x;
    const baseFitScaleY = modelRoot.scale.y;
    const baseFitScaleZ = modelRoot.scale.z;
    const modelHeight = roofHeight;
    modelRoot.rotation.y = b.rotation;
    group.add(modelRoot);

    let gateDoorL: THREE.Object3D | undefined;
    let gateDoorR: THREE.Object3D | undefined;
    if (String(b.kind) === 'gate') {
      modelRoot.traverse((obj) => {
        if (obj.userData?.isMangaOutline) return;
        if (!gateDoorL && /GateDoor_L/i.test(obj.name)) {
          gateDoorL = obj;
        } else if (!gateDoorR && /GateDoor_R/i.test(obj.name)) {
          gateDoorR = obj;
        }
      });
    }

    const eraDecorGroup = new THREE.Group();
    eraDecorGroup.rotation.y = b.rotation;
    group.add(eraDecorGroup);

    const scaffCloned = this.assetManager.cloneAnimatedModel(SCAFFOLDING_MODEL_PATH, null);
    const scaffoldingRoot = scaffCloned.scene;
    if (!this.outlinesEnabled) {
      scaffoldingRoot.traverse((obj) => {
        if (obj.userData?.isMangaOutline) obj.visible = false;
      });
    }
    const scaffBox = new THREE.Box3().setFromObject(scaffoldingRoot);
    const scaffW = Math.max(1, scaffBox.max.x - scaffBox.min.x);
    const targetSpan = stats.footprintRadius * 1.9;
    const scaffScale = targetSpan / scaffW;
    scaffoldingRoot.scale.set(scaffScale, Math.max(0.75, scaffScale * 0.9), scaffScale);
    scaffoldingRoot.visible = !b.isConstructed;
    group.add(scaffoldingRoot);

    this.terrainRenderer?.addBuildingDecal(b.id, b.x, b.z, stats.decalRadius);

    const outlineEntries = [
      ...this.collectOutlineEntries(modelRoot),
      ...this.collectOutlineEntries(scaffoldingRoot),
    ];

    const baseRingScale = stats.footprintRadius * 1.18;
    const ringMat = new THREE.MeshBasicMaterial({
      map: this.selectedEnsoTex,
      color: b.team === this.localTeam ? 0xffe166 : 0xff4738,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const selectionRing = new THREE.Mesh(this.ensoPlaneGeo, ringMat);
    selectionRing.scale.setScalar(baseRingScale);
    selectionRing.position.y = 0.08;
    selectionRing.visible = false;
    selectionRing.renderOrder = 3;
    selectionRing.castShadow = false;
    selectionRing.raycast = NOOP_INDICATOR_RAYCAST;
    group.add(selectionRing);

    const bracketsMat = new THREE.MeshBasicMaterial({
      map: this.buildingBracketsTex,
      color: b.team === this.localTeam ? 0xffe166 : 0xff4738,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const cornerBrackets = new THREE.Mesh(this.ensoPlaneGeo, bracketsMat);
    cornerBrackets.scale.setScalar(baseRingScale * 1.03);
    cornerBrackets.position.y = 0.095;
    cornerBrackets.visible = false;
    cornerBrackets.renderOrder = 4;
    cornerBrackets.castShadow = false;
    cornerBrackets.raycast = NOOP_INDICATOR_RAYCAST;
    group.add(cornerBrackets);

    const { hpBarGroup, hpFill, hpFillMat } = this.createHpBar(roofHeight + 0.75, 2.2);
    group.add(hpBarGroup);

    const rallyGroup = new THREE.Group();
    rallyGroup.visible = false;

    const poleGeo = new THREE.CylinderGeometry(0.04, 0.05, 1.8, 6);
    poleGeo.translate(0, 0.9, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5c3c20, roughness: 0.8 });
    const rallyFlag = new THREE.Mesh(poleGeo, poleMat);
    rallyFlag.castShadow = false;

    const pennantGeo = new THREE.ConeGeometry(0.28, 0.72, 3);
    pennantGeo.rotateZ(-Math.PI / 2);
    const pennantMat = new THREE.MeshStandardMaterial({
      color: 0xe6b83c,
      emissive: 0x6b4b0a,
      roughness: 0.6,
    });
    const pennant = new THREE.Mesh(pennantGeo, pennantMat);
    pennant.position.set(0.36, 1.55, 0);
    pennant.castShadow = false;
    rallyFlag.add(pennant);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.25, 0),
      new THREE.Vector3(0, 0.25, 0),
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xf4d26b,
      transparent: true,
      opacity: 0.85,
    });
    const rallyLine = new THREE.Line(lineGeo, lineMat);
    rallyGroup.add(rallyFlag, rallyLine);
    group.add(rallyGroup);

    this.tagPickable(group, 'building', b.id);

    const vis: BuildingVisual = {
      id: b.id,
      kind: b.kind,
      team: b.team,
      civ: b.civ,
      group,
      modelRoot,
      modelHeight,
      baseFitScale,
      baseFitScaleY,
      baseFitScaleZ,
      appliedEra: initialEra,
      eraDecorGroup,
      eraBanners: [],
      eraPlinthHeight: 0,
      eraScaleXZ: 1,
      eraScaleY: 1,
      eraPopTimer: 0,
      scaffoldingRoot,
      selectionRing,
      baseRingScale,
      cornerBrackets,
      outlineEntries,
      highlightState: null,
      outlineLodVisible: this.outlinesEnabled,
      hpBarGroup,
      hpFill,
      hpFillMat,
      rallyGroup,
      rallyFlag,
      rallyLine,
      smokeTimer: (b.id * 0.17) % 0.44,
      gateDoorL,
      gateDoorR,
    };
    this.applyBuildingEraVisuals(vis, initialEra, false);
    return vis;
  }

  private buildResourceBatches(resources: ResourceNode[]): void {
    this.clearResourceBatches();

    const worldSize = this.map?.worldSize ?? 300;
    const half = worldSize * 0.5;
    const chunkGrid = 3;

    const byKey = new Map<string, { kind: ResourceNode['kind']; list: ResourceNode[] }>();
    for (let i = 0; i < resources.length; i++) {
      const r = resources[i]!;
      const cx = clamp(Math.floor(((r.x + half) / worldSize) * chunkGrid), 0, chunkGrid - 1);
      const cz = clamp(Math.floor(((r.z + half) / worldSize) * chunkGrid), 0, chunkGrid - 1);
      const batchKey = `${r.kind}_c${cx}_${cz}`;
      let entry = byKey.get(batchKey);
      if (!entry) {
        entry = { kind: r.kind, list: [] };
        byKey.set(batchKey, entry);
      }
      entry.list.push(r);
    }

    for (const [batchKey, groupData] of byKey.entries()) {
      const { kind, list } = groupData;
      if (list.length === 0) continue;
      const submeshes = this.assetManager.getStaticSubmeshes(RESOURCE_MODEL_PATHS[kind]);
      const instanceIds = list.map((r) => r.id);
      const isTree = isTreeResourceKind(kind);

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < list.length; i++) {
        const r = list[i]!;
        if (r.x < minX) minX = r.x;
        if (r.x > maxX) maxX = r.x;
        if (r.y < minY) minY = r.y;
        if (r.y > maxY) maxY = r.y;
        if (r.z < minZ) minZ = r.z;
        if (r.z > maxZ) maxZ = r.z;
      }
      const bCx = (minX + maxX) * 0.5;
      const bCy = (minY + maxY) * 0.5 + (isTree ? 3.2 : 1.0);
      const bCz = (minZ + maxZ) * 0.5;
      const bRad = Math.hypot(maxX - bCx, maxY - minY + (isTree ? 6.5 : 3.0), maxZ - bCz) + 4.5;

      const batchMeshes: ResourceBatch['meshes'] = [];

      for (let s = 0; s < submeshes.length; s++) {
        const sub = submeshes[s]!;
        const im = new THREE.InstancedMesh(sub.geometry, sub.material, list.length);
        im.castShadow = sub.castShadow && kind !== 'berry_bush';
        im.receiveShadow = sub.receiveShadow;
        im.frustumCulled = true;
        im.userData.entityType = 'resource';
        im.userData.instanceIds = instanceIds;

        const rawMat = Array.isArray(sub.material) ? sub.material[0] : sub.material;
        const stdMat = rawMat instanceof THREE.MeshStandardMaterial ? rawMat : null;
        const isAlphaCardCanopy =
          sub.isCanopy &&
          (stdMat ? stdMat.alphaTest > 0 || stdMat.transparent : false);

        let outlineMesh: THREE.InstancedMesh | undefined;
        if (!isAlphaCardCanopy) {
          const outlineMat = this.assetManager.createMangaOutlineMaterial(
            sub.isCanopy ? 0.62 : 0.84,
            false,
            null,
            sub.isCanopy,
          );
          outlineMesh = new THREE.InstancedMesh(sub.geometry, outlineMat, list.length);
        }

        const baseColors = new Float32Array(list.length * 3);

        for (let i = 0; i < list.length; i++) {
          const r = list[i]!;
          const safeScale = clamp(r.scale, 0.6, 1.35);

          if (isTree) {
            const h1 = hashId(r.id, 1);
            const h2 = hashId(r.id, 2);
            const xzScale = safeScale * (0.88 + h1 * 0.25);
            const yScale = safeScale * (0.84 + h2 * 0.34);
            this.tmpScale.set(xzScale, yScale, xzScale);
          } else {
            this.tmpScale.setScalar(safeScale);
          }

          this.tmpEuler.set(0, r.rotation, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpVec3.set(r.x, r.y, r.z);
          this.tmpMat4.compose(this.tmpVec3, this.tmpQuat, this.tmpScale);
          this.tmpMat4B.multiplyMatrices(this.tmpMat4, sub.localMatrix);
          im.setMatrixAt(i, this.tmpMat4B);
          if (outlineMesh) {
            outlineMesh.setMatrixAt(i, this.tmpMat4B);
          }

          if (isTree && sub.isCanopy) {
            const hCol = hashId(r.id, 3);
            if (kind === 'tree_sakura') {
              if (hCol > 0.62) this.tmpColor.setRGB(1.12, 0.92, 0.98);
              else if (hCol > 0.28) this.tmpColor.setRGB(1.06, 0.84, 0.92);
              else this.tmpColor.setRGB(1.14, 0.98, 1.02);
            } else if (kind === 'tree_maple') {
              if (hCol > 0.62) this.tmpColor.setRGB(1.16, 0.78, 0.62);
              else if (hCol > 0.28) this.tmpColor.setRGB(1.12, 0.92, 0.64);
              else this.tmpColor.setRGB(1.04, 0.68, 0.68);
            } else if (kind === 'tree_bamboo') {
              if (hCol > 0.58) this.tmpColor.setRGB(0.86, 1.12, 0.78);
              else if (hCol > 0.28) this.tmpColor.setRGB(0.98, 1.14, 0.72);
              else this.tmpColor.setRGB(0.74, 0.98, 0.80);
            } else {
              if (hCol > 0.5) this.tmpColor.setRGB(0.88, 1.06, 0.84);
              else this.tmpColor.setRGB(0.76, 0.96, 0.82);
            }
            im.setColorAt(i, this.tmpColor);
          } else {
            const shade = 0.92 + hashId(r.id, 4) * 0.14;
            this.tmpColor.setRGB(shade, shade, shade);
            im.setColorAt(i, this.tmpColor);
          }

          baseColors[i * 3] = this.tmpColor.r;
          baseColors[i * 3 + 1] = this.tmpColor.g;
          baseColors[i * 3 + 2] = this.tmpColor.b;
        }

        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.boundingSphere = new THREE.Sphere(new THREE.Vector3(bCx, bCy, bCz), bRad);
        im.matrixAutoUpdate = false;
        im.updateMatrix();
        this.resourcesGroup.add(im);

        if (outlineMesh) {
          outlineMesh.instanceMatrix.needsUpdate = true;
          outlineMesh.boundingSphere = im.boundingSphere;
          outlineMesh.matrixAutoUpdate = false;
          outlineMesh.updateMatrix();
          outlineMesh.frustumCulled = true;
          outlineMesh.castShadow = false;
          outlineMesh.receiveShadow = false;
          outlineMesh.raycast = NOOP_INDICATOR_RAYCAST;
          outlineMesh.visible = this.outlinesEnabled;
          this.resourcesGroup.add(outlineMesh);
        }

        batchMeshes.push({
          instancedMesh: im,
          outlineMesh,
          localMatrix: sub.localMatrix,
          isCanopy: sub.isCanopy,
          baseColors,
        });
      }

      for (let i = 0; i < list.length; i++) {
        const r = list[i]!;
        const safeScale = clamp(r.scale, 0.6, 1.35);
        if (isTree) {
          const xzScale = safeScale * (0.88 + hashId(r.id, 1) * 0.25);
          const yScale = safeScale * (0.84 + hashId(r.id, 2) * 0.34);
          this.tmpScale.set(xzScale, yScale, xzScale);
        } else {
          this.tmpScale.setScalar(safeScale);
        }
        this.tmpEuler.set(0, r.rotation, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpVec3.set(r.x, r.y, r.z);
        const baseMatrix = new THREE.Matrix4().compose(this.tmpVec3, this.tmpQuat, this.tmpScale);

        this.resourceSlots.set(r.id, {
          id: r.id,
          kind,
          batchKey,
          batchIndex: i,
          baseMatrix,
          visibleInMesh: true,
          depleted: r.depleted,
          x: r.x,
          y: r.y,
          z: r.z,
          radius: r.radius,
          highlightR: 1,
          highlightG: 1,
          highlightB: 1,
        });
      }

      this.resourceBatches.set(batchKey, {
        kind,
        meshes: batchMeshes,
        instanceIds,
      });
    }

    this.resourceLayoutKey = `${resources.length}_${resources[0]?.id ?? 0}_${resources[resources.length - 1]?.id ?? 0}`;
  }

  private clearResourceBatches(): void {
    for (const batch of this.resourceBatches.values()) {
      for (const entry of batch.meshes) {
        this.resourcesGroup.remove(entry.instancedMesh);
        if (entry.outlineMesh) {
          this.resourcesGroup.remove(entry.outlineMesh);
          entry.outlineMesh.dispose();
        }
        entry.instancedMesh.dispose();
      }
    }
    this.resourceBatches.clear();
    this.resourceSlots.clear();
    this.resourceLayoutKey = '';

    for (const f of this.fallingTreePool) {
      this.resourcesGroup.remove(f.group);
    }
    this.fallingTreePool.length = 0;
    this.fallingTreeActive.clear();

    this.stumpsGroup.clear();
    this.resourceStumps.clear();
    this.resourceHitShakes.clear();
    this.resourceLastAmountRatio.clear();
    this.highlightedResourceIds.clear();
    this.desiredResourceHighlights.clear();
    this.snapshotSelectedResourceIds.clear();
    this.resourceCommandFlashes.clear();
    this.lastResourceFogVersion = -1;
    this.hideAllResourceHighlights();
  }

  public triggerResourceHit(resourceId: number, isMine = false): void {
    const prev = this.resourceHitShakes.get(resourceId);
    const dirAngle = prev ? prev.dirAngle : hashId(resourceId, 11) * Math.PI * 2;
    this.resourceHitShakes.set(resourceId, {
      t: 0,
      dur: isMine ? 0.16 : 0.26,
      isMine,
      dirAngle,
    });
  }

  private acquireFallingTree(r: ResourceNode): FallingTreeVisual {
    const existing = this.fallingTreeActive.get(r.id);
    if (existing) return existing;

    const kind: TreeResourceKind = isTreeResourceKind(r.kind) ? r.kind : 'tree_pine';
    let item = this.fallingTreePool.find((f) => f.resourceId === null && f.kind === kind);
    if (!item) {
      const cloned = this.assetManager.cloneAnimatedModel(RESOURCE_MODEL_PATHS[kind], null);
      const group = new THREE.Group();
      const modelRoot = cloned.scene;
      if (!this.outlinesEnabled) {
        modelRoot.traverse((obj) => {
          if (obj.userData?.isMangaOutline) obj.visible = false;
        });
      }
      group.add(modelRoot);
      this.resourcesGroup.add(group);
      item = { kind, group, modelRoot, resourceId: null };
      this.fallingTreePool.push(item);
    }

    item.resourceId = r.id;
    const safeScale = clamp(r.scale, 0.6, 1.35);
    const xzScale = safeScale * (0.88 + hashId(r.id, 1) * 0.25);
    const yScale = safeScale * (0.84 + hashId(r.id, 2) * 0.34);
    item.modelRoot.scale.set(xzScale, yScale, xzScale);
    item.group.rotation.y = r.rotation;
    item.group.position.set(r.x, r.y, r.z);
    item.group.visible = true;
    this.fallingTreeActive.set(r.id, item);
    return item;
  }

  private syncResources(dt: number, resources: ResourceNode[], fog: FogLike | null): void {
    const key = `${resources.length}_${resources[0]?.id ?? 0}_${resources[resources.length - 1]?.id ?? 0}`;
    if (this.resourceLayoutKey !== key) {
      this.buildResourceBatches(resources);
    }

    // Advance active axe/pickaxe impact shakes
    for (const [rid, shake] of this.resourceHitShakes.entries()) {
      shake.t += dt;
      if (shake.t >= shake.dur) {
        this.resourceHitShakes.delete(rid);
        // Trigger one clean rest update in the loop below (preserves mine wear & pre-fall tree lean!)
        this.resourceLastAmountRatio.delete(rid);
        const slot = this.resourceSlots.get(rid);
        if (slot && slot.visibleInMesh) {
          const batch = this.resourceBatches.get(slot.batchKey);
          if (batch) {
            for (let m = 0; m < batch.meshes.length; m++) {
              const entry = batch.meshes[m]!;
              this.tmpMat4B.multiplyMatrices(slot.baseMatrix, entry.localMatrix);
              entry.instancedMesh.setMatrixAt(slot.batchIndex, this.tmpMat4B);
              entry.instancedMesh.instanceMatrix.needsUpdate = true;
              if (entry.outlineMesh) {
                entry.outlineMesh.setMatrixAt(slot.batchIndex, this.tmpMat4B);
                entry.outlineMesh.instanceMatrix.needsUpdate = true;
              }
            }
          }
        }
      }
    }

    const fogVer = fog?.version ?? -1;
    const fogChanged =
      fogVer === -1 ? (this.frameCounter % 4) === 0 : fogVer !== this.lastResourceFogVersion;
    const scanAllResources =
      this.frameCounter <= 3 ||
      fogChanged ||
      this.resourceHitShakes.size > 0 ||
      this.fallingTreeActive.size > 0 ||
      this.hoveredTarget?.type === 'resource' ||
      this.resourceCommandFlashes.size > 0;
    this.lastResourceFogVersion = fogVer;
    if (!scanAllResources) return;

    this.seenFallingIds.clear();
    this.snapshotSelectedResourceIds.clear();

    for (let i = 0; i < resources.length; i++) {
      const r = resources[i]!;
      const slot = this.resourceSlots.get(r.id);
      if (!slot) continue;
      if ((r as { selected?: boolean }).selected === true) {
        this.snapshotSelectedResourceIds.add(r.id);
      }

      const isTree = isTreeResourceKind(r.kind);
      const isMine = r.kind === 'gold_mine' || r.kind === 'stone_mine';
      const fogState = this.sampleFogState(fog, r.x, r.z);
      const isFalling = isTree && r.depleted && r.fallProgress > 0 && r.fallProgress < 1;
      const shouldShowInBatch = fogState >= 1 && !r.depleted;

      slot.depleted = r.depleted;

      const shake = this.resourceHitShakes.get(r.id);
      const remainRatio = clamp(r.amount / Math.max(1, r.maxAmount), 0.05, 1);
      const mineRatio = isMine ? clamp(r.amount / Math.max(1, r.maxAmount), 0.15, 1) : 1;
      const prevRatio = this.resourceLastAmountRatio.get(r.id) ?? 1;
      const mineShrank = isMine && Math.abs(mineRatio - prevRatio) >= 0.04;
      const treePreLean = isTree && remainRatio < 0.25;
      const treeLeanChanged = treePreLean && Math.abs(remainRatio - prevRatio) >= 0.03;

      if (
        shouldShowInBatch !== slot.visibleInMesh ||
        (shouldShowInBatch && (shake !== undefined || mineShrank || treeLeanChanged))
      ) {
        slot.visibleInMesh = shouldShowInBatch;
        if (mineShrank) this.resourceLastAmountRatio.set(r.id, mineRatio);
        if (treeLeanChanged) this.resourceLastAmountRatio.set(r.id, remainRatio);
        const batch = this.resourceBatches.get(slot.batchKey);
        if (batch) {
          const safeScale = clamp(r.scale, 0.6, 1.35);
          const treeXzScale = safeScale * (0.88 + hashId(r.id, 1) * 0.25);
          const treeYScale = safeScale * (0.84 + hashId(r.id, 2) * 0.34);

          // Natural subtle pre-fall lean only when a tree is heavily notched (<25% wood left)
          const leanAmt = treePreLean ? (1 - remainRatio / 0.25) * 0.055 : 0;
          const leanAngle = r.rotation + hashId(r.id, 7) * Math.PI * 2;
          const leanX = Math.cos(leanAngle) * leanAmt;
          const leanZ = Math.sin(leanAngle) * leanAmt;

          for (let m = 0; m < batch.meshes.length; m++) {
            const entry = batch.meshes[m]!;
            if (!shouldShowInBatch) {
              entry.instancedMesh.setMatrixAt(slot.batchIndex, this.zeroScaleMatrix);
              entry.instancedMesh.instanceMatrix.needsUpdate = true;
              if (entry.outlineMesh) {
                entry.outlineMesh.setMatrixAt(slot.batchIndex, this.zeroScaleMatrix);
                entry.outlineMesh.instanceMatrix.needsUpdate = true;
              }
              continue;
            }

            let activeBase = slot.baseMatrix;
            if (shake !== undefined || (isMine && mineRatio < 0.99) || leanAmt > 0.001) {
              if (isTree) {
                this.tmpScale.set(treeXzScale, treeYScale, treeXzScale);
                let tiltX = leanX;
                let tiltZ = leanZ;
                if (shake) {
                  // Realistic heavy timber chop physics:
                  // - Trunk stays solidly rooted (tiny single damped thud <= 0.008 rad)
                  // - Canopy branches shiver subtly (~0.022 rad) as leaves/petals shed
                  const p = Math.min(1, shake.t / Math.max(0.05, shake.dur));
                  const impulse = entry.isCanopy
                    ? Math.sin(shake.t * 16.0) * Math.exp(-shake.t * 9.0) * 0.021
                    : Math.sin(p * Math.PI) * Math.exp(-shake.t * 10.5) * 0.008;
                  tiltX += Math.cos(shake.dirAngle) * impulse;
                  tiltZ += Math.sin(shake.dirAngle) * impulse;
                }
                this.tmpEuler.set(tiltX, r.rotation, tiltZ);
              } else if (isMine) {
                // Rock/ore deposits NEVER wobble like rubber — subtle compression recoil only
                const wearY = 0.58 + 0.42 * mineRatio;
                const wearXZ = 0.76 + 0.24 * mineRatio;
                const recoil = shake ? Math.sin((shake.t / shake.dur) * Math.PI) * 0.018 : 0;
                this.tmpScale.set(
                  safeScale * wearXZ * (1 + recoil * 0.6),
                  safeScale * wearY * (1 - recoil),
                  safeScale * wearXZ * (1 + recoil * 0.6),
                );
                this.tmpEuler.set(0, r.rotation, 0);
              } else {
                this.tmpScale.setScalar(safeScale);
                this.tmpEuler.set(0, r.rotation, 0);
              }
              this.tmpQuat.setFromEuler(this.tmpEuler);
              this.tmpVec3.set(r.x, r.y, r.z);
              this.tmpMat4.compose(this.tmpVec3, this.tmpQuat, this.tmpScale);
              activeBase = this.tmpMat4;
            }

            this.tmpMat4B.multiplyMatrices(activeBase, entry.localMatrix);
            entry.instancedMesh.setMatrixAt(slot.batchIndex, this.tmpMat4B);
            entry.instancedMesh.instanceMatrix.needsUpdate = true;
            if (entry.outlineMesh) {
              entry.outlineMesh.setMatrixAt(slot.batchIndex, this.tmpMat4B);
              entry.outlineMesh.instanceMatrix.needsUpdate = true;
            }
          }
        }
      }

      // Leave a realistic cut 3D wooden tree stump + felled logs when a tree is chopped down!
      if (isTree && r.depleted && fogState >= 1) {
        if (!this.resourceStumps.has(r.id)) {
          const stump = createTreeStumpVisual(r.kind === 'tree_bamboo');
          stump.position.set(r.x, r.y, r.z);
          stump.rotation.y = r.rotation;
          stump.scale.setScalar(clamp(r.scale, 0.72, 1.2));
          this.stumpsGroup.add(stump);
          this.resourceStumps.set(r.id, stump);
        }
      }

      if (isFalling && fogState >= 1) {
        this.seenFallingIds.add(r.id);
        const falling = this.acquireFallingTree(r);
        const p = Math.min(1, r.fallProgress);
        // Realistic accelerating gravity fall with subtle ground impact bounce at p = 0.82
        let angleFrac: number;
        if (p < 0.82) {
          const u = p / 0.82;
          angleFrac = u * u * u;
        } else {
          const b = (p - 0.82) / 0.18;
          angleFrac = 1.0 - Math.sin(b * Math.PI) * 0.055 * (1 - b);
        }
        falling.modelRoot.rotation.z = angleFrac * Math.PI * 0.48;
        falling.modelRoot.position.y = p > 0.84 ? -(p - 0.84) * 1.15 : 0;
      }
    }

    for (const [id, falling] of this.fallingTreeActive.entries()) {
      if (!this.seenFallingIds.has(id)) {
        falling.group.visible = false;
        falling.resourceId = null;
        this.fallingTreeActive.delete(id);
      }
    }
  }

  private hideAllResourceHighlights(): void {
    for (let i = 0; i < this.resourceHighlightPool.length; i++) {
      this.resourceHighlightPool[i]!.group.visible = false;
    }
  }

  private setResourceSlotHighlightMul(
    slot: ResourceSlot,
    mulR: number,
    mulG: number,
    mulB: number,
  ): void {
    if (
      Math.abs(slot.highlightR - mulR) <= 0.004 &&
      Math.abs(slot.highlightG - mulG) <= 0.004 &&
      Math.abs(slot.highlightB - mulB) <= 0.004
    ) {
      return;
    }
    slot.highlightR = mulR;
    slot.highlightG = mulG;
    slot.highlightB = mulB;

    const batch = this.resourceBatches.get(slot.batchKey);
    if (!batch) return;
    const cOff = slot.batchIndex * 3;
    for (let m = 0; m < batch.meshes.length; m++) {
      const entry = batch.meshes[m]!;
      this.tmpColor.setRGB(
        (entry.baseColors[cOff] ?? 1) * mulR,
        (entry.baseColors[cOff + 1] ?? 1) * mulG,
        (entry.baseColors[cOff + 2] ?? 1) * mulB,
      );
      entry.instancedMesh.setColorAt(slot.batchIndex, this.tmpColor);
      if (entry.instancedMesh.instanceColor) {
        entry.instancedMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private getResourceRingColorHex(kind: ResourceNode['kind']): number {
    if (kind === 'stone_mine') return 0x8ee6ff;
    if (kind === 'gold_mine') return 0xffdc5e;
    if (kind === 'berry_bush') return 0xffb55c;
    return 0x9df77e; // sunlit jade-gold for trees
  }

  private applyResourceGroundRingVisual(
    vis: ResourceHighlightVisual,
    slot: ResourceSlot,
    isHovered: boolean,
    isSelected: boolean,
    isActiveGather: boolean,
    flashRem: number,
  ): void {
    const baseRadius = Math.max(1.35, slot.radius * 1.48);
    // ensoPlaneGeo is 2.3x2.3 (ring stroke sits around r=0.405*2.3 = 0.9315 at scale 1)
    const innerBaseScale = baseRadius / 0.93;
    const isFlashing = flashRem > 0;
    const strongTarget = isActiveGather || isSelected || (isHovered && this.hasVillagerSelected);
    const kindHex = this.getResourceRingColorHex(slot.kind);

    vis.group.visible = true;
    vis.group.position.set(slot.x, slot.y + 0.08, slot.z);

    if (isFlashing) {
      const elapsed = RESOURCE_COMMAND_FLASH_DUR - flashRem;
      const fade = clamp(flashRem / RESOURCE_COMMAND_FLASH_DUR, 0, 1);
      const pulse = 1.0 + 0.09 * Math.sin(elapsed * 14.0);
      if (vis.innerMat.map !== this.selectedEnsoTex) {
        vis.innerMat.map = this.selectedEnsoTex;
      }
      this.tmpColor.setHex(kindHex).lerp(ALLY_GOLD_COLOR, 0.45 + 0.35 * Math.sin(elapsed * 16.0));
      vis.innerMat.color.copy(this.tmpColor);
      vis.innerMat.opacity = 0.72 + 0.26 * fade;
      vis.innerRing.rotation.y = this.elapsedSeconds * 1.65 + slot.id * 0.4;
      vis.innerRing.scale.setScalar(innerBaseScale * pulse);

      // Double expanding golden-jade ripple ring on right-click gather command
      const cycle = (elapsed * 1.55) % 1.0;
      const rippleScale = baseRadius * (0.96 + cycle * 0.72);
      vis.outerRing.visible = true;
      vis.outerRing.scale.setScalar(rippleScale);
      vis.outerMat.color.copy(this.tmpColor);
      vis.outerMat.opacity = (1.0 - cycle) * fade * 0.88;

      vis.beacon.visible = true;
      vis.beacon.scale.set(baseRadius * 0.82, 0.95 + 0.35 * fade, baseRadius * 0.82);
      vis.beaconMat.color.copy(this.tmpColor);
      vis.beaconMat.opacity = (0.16 + 0.34 * fade) * (0.78 + 0.22 * Math.sin(elapsed * 14.0));
      return;
    }

    if (isActiveGather || isSelected) {
      if (vis.innerMat.map !== this.selectedEnsoTex) {
        vis.innerMat.map = this.selectedEnsoTex;
      }
      const breathe = 1.0 + 0.04 * Math.sin(this.elapsedSeconds * 3.8 + slot.id * 0.5);
      vis.innerMat.color.setHex(kindHex);
      vis.innerMat.opacity = isHovered ? 0.96 : 0.88;
      vis.innerRing.rotation.y = this.elapsedSeconds * 0.65 + slot.id * 0.4;
      vis.innerRing.scale.setScalar(innerBaseScale * breathe);

      vis.outerRing.visible = true;
      vis.outerRing.scale.setScalar(baseRadius * (1.06 + 0.05 * Math.sin(this.elapsedSeconds * 3.8 + slot.id)));
      vis.outerMat.color.setHex(kindHex);
      vis.outerMat.opacity = isHovered ? 0.54 : 0.38;

      vis.beacon.visible = true;
      vis.beacon.scale.set(baseRadius * 0.78, 0.88, baseRadius * 0.78);
      vis.beaconMat.color.setHex(kindHex);
      vis.beaconMat.opacity = 0.14 + 0.04 * Math.sin(this.elapsedSeconds * 3.2 + slot.id);
      return;
    }

    // Hover-only state
    if (vis.innerMat.map !== this.hoverEnsoTex) {
      vis.innerMat.map = this.hoverEnsoTex;
    }
    const hoverPulse = strongTarget
      ? 1.03 + 0.045 * Math.sin(this.elapsedSeconds * 5.2)
      : 1.01 + 0.02 * Math.sin(this.elapsedSeconds * 4.0);
    vis.innerMat.color.setHex(strongTarget ? kindHex : 0xfff2c2);
    vis.innerMat.opacity = strongTarget ? 0.92 : 0.62;
    vis.innerRing.rotation.y = this.elapsedSeconds * (strongTarget ? 0.95 : 0.45) + slot.id * 0.4;
    vis.innerRing.scale.setScalar(innerBaseScale * hoverPulse);

    if (strongTarget) {
      vis.outerRing.visible = true;
      vis.outerRing.scale.setScalar(baseRadius * (1.08 + 0.06 * Math.sin(this.elapsedSeconds * 5.2)));
      vis.outerMat.color.setHex(kindHex);
      vis.outerMat.opacity = 0.46;

      vis.beacon.visible = true;
      vis.beacon.scale.set(baseRadius * 0.78, 0.85, baseRadius * 0.78);
      vis.beaconMat.color.setHex(kindHex);
      vis.beaconMat.opacity = 0.16;
    } else {
      vis.outerRing.visible = false;
      vis.beacon.visible = false;
    }
  }

  private syncResourceHighlights(fog: FogLike | null): void {
    this.desiredResourceHighlights.clear();

    const hoveredResId = this.hoveredTarget?.type === 'resource' ? this.hoveredTarget.id : null;
    if (hoveredResId !== null) {
      const slot = this.resourceSlots.get(hoveredResId);
      if (slot && !slot.depleted && slot.visibleInMesh && this.sampleFogState(fog, slot.x, slot.z) >= 1) {
        this.desiredResourceHighlights.add(hoveredResId);
      }
    }

    if (this.selectedResourceId !== null) {
      const slot = this.resourceSlots.get(this.selectedResourceId);
      if (slot && !slot.depleted && slot.visibleInMesh && this.sampleFogState(fog, slot.x, slot.z) >= 1) {
        this.desiredResourceHighlights.add(this.selectedResourceId);
      }
    }

    for (const id of this.snapshotSelectedResourceIds) {
      const slot = this.resourceSlots.get(id);
      if (slot && !slot.depleted && slot.visibleInMesh && this.sampleFogState(fog, slot.x, slot.z) >= 1) {
        this.desiredResourceHighlights.add(id);
      }
    }

    for (const id of this.activeVillagerResourceIds) {
      const slot = this.resourceSlots.get(id);
      if (slot && !slot.depleted && slot.visibleInMesh && this.sampleFogState(fog, slot.x, slot.z) >= 1) {
        this.desiredResourceHighlights.add(id);
      }
    }

    for (const id of this.resourceCommandFlashes.keys()) {
      const slot = this.resourceSlots.get(id);
      if (slot && !slot.depleted && slot.visibleInMesh && this.sampleFogState(fog, slot.x, slot.z) >= 1) {
        this.desiredResourceHighlights.add(id);
      } else {
        this.resourceCommandFlashes.delete(id);
      }
    }

    // Restore any previously highlighted resource back to its original instanceColor (mul 1,1,1)
    for (const id of this.highlightedResourceIds) {
      if (!this.desiredResourceHighlights.has(id)) {
        const slot = this.resourceSlots.get(id);
        if (slot) {
          this.setResourceSlotHighlightMul(slot, 1, 1, 1);
        }
        this.highlightedResourceIds.delete(id);
      }
    }

    // Apply HDR luminous tint to all desired resources
    for (const id of this.desiredResourceHighlights) {
      const slot = this.resourceSlots.get(id);
      if (!slot) continue;

      const isHovered = hoveredResId === id;
      const isSelected = this.selectedResourceId === id || this.snapshotSelectedResourceIds.has(id);
      const isActiveGather = this.activeVillagerResourceIds.has(id);
      const flashRem = this.resourceCommandFlashes.get(id) ?? 0;

      let restR = 1;
      let restG = 1;
      let restB = 1;
      if (isActiveGather || isSelected || (isHovered && this.hasVillagerSelected)) {
        if (slot.kind === 'stone_mine') {
          restR = 1.38;
          restG = 1.54;
          restB = 1.72;
        } else if (slot.kind === 'gold_mine') {
          restR = 1.72;
          restG = 1.52;
          restB = 0.92;
        } else if (slot.kind === 'berry_bush') {
          restR = 1.62;
          restG = 1.38;
          restB = 1.08;
        } else {
          restR = 1.48;
          restG = 1.56;
          restB = 1.12;
        }
      } else if (isHovered) {
        restR = 1.22;
        restG = 1.24;
        restB = 1.16;
      }

      let mulR = restR;
      let mulG = restG;
      let mulB = restB;
      if (flashRem > 0) {
        const tFlash = clamp(flashRem / RESOURCE_COMMAND_FLASH_DUR, 0, 1);
        const shimmer = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin((RESOURCE_COMMAND_FLASH_DUR - flashRem) * 15.0));
        const w = clamp(tFlash * shimmer, 0, 1);
        mulR = restR + (1.95 - restR) * w;
        mulG = restG + (1.90 - restG) * w;
        mulB = restB + (1.32 - restB) * w;
      }

      this.setResourceSlotHighlightMul(slot, mulR, mulG, mulB);
      this.highlightedResourceIds.add(id);
    }

    // Assign pooled calligraphic ground rings + aura beacons in priority order
    let poolCursor = 0;
    this.resourceRingAssignedIds.clear();

    const tryAssignRing = (id: number): void => {
      if (poolCursor >= this.resourceHighlightPool.length) return;
      if (this.resourceRingAssignedIds.has(id) || !this.desiredResourceHighlights.has(id)) return;
      const slot = this.resourceSlots.get(id);
      if (!slot) return;
      this.resourceRingAssignedIds.add(id);
      const vis = this.resourceHighlightPool[poolCursor++]!;
      this.applyResourceGroundRingVisual(
        vis,
        slot,
        hoveredResId === id,
        this.selectedResourceId === id || this.snapshotSelectedResourceIds.has(id),
        this.activeVillagerResourceIds.has(id),
        this.resourceCommandFlashes.get(id) ?? 0,
      );
    };

    if (hoveredResId !== null) tryAssignRing(hoveredResId);
    for (const id of this.resourceCommandFlashes.keys()) {
      if (poolCursor >= this.resourceHighlightPool.length) break;
      tryAssignRing(id);
    }
    if (this.selectedResourceId !== null) tryAssignRing(this.selectedResourceId);
    for (const id of this.snapshotSelectedResourceIds) {
      if (poolCursor >= this.resourceHighlightPool.length) break;
      tryAssignRing(id);
    }
    for (const id of this.activeVillagerResourceIds) {
      if (poolCursor >= this.resourceHighlightPool.length) break;
      tryAssignRing(id);
    }

    for (let i = poolCursor; i < this.resourceHighlightPool.length; i++) {
      this.resourceHighlightPool[i]!.group.visible = false;
    }
  }

  private disposeTreasureVisual(vis: TreasureShrineVisual): void {
    vis.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
      }
    });
    (vis.beaconRing.material as THREE.Material).dispose();
  }

  private syncTreasures(treasures: TreasureEntity[], fog: FogLike | null): void {
    this.seenTreasureIds.clear();
    for (let i = 0; i < treasures.length; i++) {
      const tr = treasures[i]!;
      this.seenTreasureIds.add(tr.id);
      let vis = this.treasureVisuals.get(tr.id);
      if (!vis) {
        vis = createTreasureShrineVisual(tr);
        this.treasureVisuals.set(tr.id, vis);
        this.treasuresGroup.add(vis.group);
      }
      const fogState = this.sampleFogState(fog, tr.x, tr.z);
      vis.group.visible = fogState >= 1;
      if (vis.group.visible) {
        animateTreasureShrine(vis, tr.claimed, this.elapsedSeconds);
      }
    }
    for (const [id, vis] of this.treasureVisuals.entries()) {
      if (!this.seenTreasureIds.has(id)) {
        this.treasuresGroup.remove(vis.group);
        this.disposeTreasureVisual(vis);
        this.treasureVisuals.delete(id);
      }
    }
  }

  private syncAnimals(
    dt: number,
    animals: AnimalEntity[],
    fog: FogLike | null,
    simAlpha: number,
    shadowCursor: number,
    isRemoteClient = false,
    snapshotElapsed = 0,
    localTickChanged = false,
    localTickReset = false,
    remoteTickChanged = false,
    remoteTickReset = false,
  ): number {
    this.seenAnimalIds.clear();
    const cam = this.cameraController.camera;
    const camPos = cam.position;

    for (let i = 0; i < animals.length; i++) {
      const a = animals[i]!;
      if (a.dead && a.foodRemaining <= 0) continue;
      this.seenAnimalIds.add(a.id);

      let vis = this.animalVisuals.get(a.id);
      if (!vis) {
        vis = this.createAnimalVisual(a);
        this.animalVisuals.set(a.id, vis);
        this.animalsGroup.add(vis.group);
      }

      const fogState = this.sampleFogState(fog, a.x, a.z);
      const isCarcassWithFood = a.dead && a.foodRemaining > 0;
      const isVisible =
        a.team === this.localTeam ||
        a.kind === 'amaterasu_wolf' ||
        (isCarcassWithFood ? fogState >= 1 : fogState === 2);
      vis.group.visible = isVisible;

      this.updateInterpolatedPose(
        vis,
        a.x,
        a.y,
        a.z,
        a.vx,
        a.vz,
        a.rotation,
        dt,
        simAlpha,
        isRemoteClient,
        snapshotElapsed,
        localTickChanged,
        localTickReset,
        remoteTickChanged,
        remoteTickReset,
        true,
      );

      vis.group.position.set(vis.x, vis.y, vis.z);
      vis.modelRoot.rotation.y = vis.rotation;

      this.cullSphere.set(this.tmpVec3.set(vis.x, vis.y + 0.5, vis.z), a.radius + 4.0);
      const inFrustum = isVisible && this.frustum.intersectsSphere(this.cullSphere);

      this.updateAnimalAnim(vis, a.animState);
      if (inFrustum) {
        const distSq = camPos.distanceToSquared(this.tmpVec3);
        const isSelected = (!a.dead || a.foodRemaining > 0) && this.selectedAnimalId === vis.id;
        const isHovered =
          (!a.dead || a.foodRemaining > 0) &&
          this.hoveredTarget?.type === 'animal' &&
          this.hoveredTarget.id === vis.id;
        vis.selectionRing.visible = isSelected || isHovered;
        if (isSelected || isHovered) {
          const ringMat = vis.selectionRing.material as THREE.MeshBasicMaterial;
          const wantMap = isSelected ? this.selectedEnsoTex : this.hoverEnsoTex;
          if (ringMat.map !== wantMap) ringMat.map = wantMap;
          ringMat.opacity = isSelected ? 0.94 : 0.74;
          const pulse = isSelected
            ? 1 + Math.sin(this.elapsedSeconds * 5.0) * 0.05
            : 1.02 + Math.sin(this.elapsedSeconds * 4.0) * 0.02;
          vis.selectionRing.rotation.y = this.elapsedSeconds * (isSelected ? 0.65 : 0.35) + vis.id * 0.4;
          vis.selectionRing.scale.setScalar(vis.baseRingScale * pulse);
        }

        if (vis.mixer) {
          vis.pendingAnimationDt += dt;
          // Update mythic yokai & visible animals EVERY frame for ultra-fluid skeletal motion!
          if (vis.isMythic || distSq <= 120 * 120 || ((this.frameCounter + vis.id) & 1) === 0) {
            const animSpeedMult = a.kind === 'kappa' && a.grappleTargetId != null ? 1.7 : 1.0;
            vis.mixer.update(vis.pendingAnimationDt * animSpeedMult);
            vis.pendingAnimationDt = 0;
          }
        }

        if (vis.isMythic) {
          if (a.kind === 'kappa' && a.grappleTargetId != null && !a.dead) {
            // Fierce gnawing lunge-pitch while Kappa devours its stunned victim!
            vis.modelRoot.rotation.x = 0.2 + Math.sin(this.elapsedSeconds * 18 + vis.id) * 0.14;
            vis.modelRoot.scale.setScalar(1.06);
          } else if (a.hitFlashTimer && a.hitFlashTimer > 0) {
            const punch = 1 + (a.hitFlashTimer / 0.18) * 0.1;
            vis.modelRoot.rotation.x = 0;
            vis.modelRoot.scale.setScalar(punch);
          } else {
            vis.modelRoot.rotation.x = 0;
            vis.modelRoot.scale.setScalar(1);
          }

          // Orbiting luminous Kitsunebi foxfire orbs around Kyubi-no-Kitsune
          if (vis.kitsuneOrbs) {
            const orbSpd = a.animState === 'Attack' ? 4.8 : a.animState === 'Run' ? 3.4 : 1.9;
            const orbRad = a.animState === 'Attack' ? 1.15 : 0.88;
            for (let oi = 0; oi < vis.kitsuneOrbs.length; oi++) {
              const orb = vis.kitsuneOrbs[oi]!;
              orb.visible = !a.dead;
              if (!a.dead) {
                const ang = this.elapsedSeconds * orbSpd + (oi / vis.kitsuneOrbs.length) * Math.PI * 2 + vis.id;
                orb.position.set(
                  Math.cos(ang) * orbRad,
                  1.18 + Math.sin(this.elapsedSeconds * 3.4 + oi * 2.1) * 0.2,
                  Math.sin(ang) * orbRad,
                );
              }
            }
          }

          // Expressive mythic combat & spirit aura particles
          if (!a.dead) {
            vis.sparkleTimer += dt;
            const interval = a.animState === 'Attack' ? 0.22 : 0.85;
            if (vis.sparkleTimer >= interval) {
              vis.sparkleTimer = 0;
              if (a.animState === 'Attack') {
                if (a.kind === 'oni') {
                  this.vfx.spawnDustPuff(vis.x + Math.sin(vis.rotation) * 1.1, vis.y + 0.25, vis.z + Math.cos(vis.rotation) * 1.1, vis.rotation);
                } else if (a.kind === 'tengu' || a.kind === 'kitsune') {
                  this.vfx.spawnSakuraSparkle(vis.x, vis.y + 1.2, vis.z);
                } else if (a.kind === 'kappa') {
                  this.vfx.spawnDustPuff(vis.x, vis.y + 0.3, vis.z, vis.rotation);
                }
              } else if (a.kind === 'kitsune') {
                this.vfx.spawnSakuraSparkle(vis.x, vis.y + 0.8, vis.z);
              }
            }
          }

          if (vis.hpBarGroup && vis.hpFill && vis.hpFillMat) {
            const showHp = !a.dead && (a.hp < a.maxHp || isSelected);
            vis.hpBarGroup.visible = showHp;
            if (showHp) {
              vis.hpBarGroup.quaternion.copy(cam.quaternion);
              const ratio = Math.max(0.01, Math.min(1, a.hp / Math.max(1, a.maxHp)));
              vis.hpFill.scale.x = ratio;
              vis.hpFill.position.x = -(1 - ratio) * 0.54;
              vis.hpFillMat.color.setHex(0xe85238);
            }
          }
        }

        // Sacred Amaterasu White Wolf Aura: rotating golden sun-disc halo + gentle sakura/gold sparkles
        if (vis.sunDiscHalo) {
          vis.sunDiscHalo.visible = !a.dead;
          if (!a.dead) {
            vis.sunDiscHalo.rotation.z += dt * 1.15;
            vis.sunDiscHalo.position.y = 1.15 + Math.sin(this.elapsedSeconds * 2.4) * 0.08;
            vis.sparkleTimer += dt;
            if (vis.sparkleTimer >= 0.14) {
              vis.sparkleTimer = 0;
              this.vfx.spawnSakuraSparkle(vis.x, vis.y, vis.z);
            }
          }
        }

        if (!a.dead && shadowCursor < MAX_CONTACT_SHADOWS) {
          const s = Math.max(0.45, a.radius * 1.25);
          this.tmpEuler.set(0, vis.rotation, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(s, 1, s * 1.25);
          this.tmpVec3B.set(vis.x, vis.y + 0.04, vis.z);
          this.tmpMat4.compose(this.tmpVec3B, this.tmpQuat, this.tmpScale);
          this.contactShadowMesh.setMatrixAt(shadowCursor++, this.tmpMat4);
        }
      } else {
        vis.pendingAnimationDt = 0;
      }
    }

    for (const [id, vis] of this.animalVisuals.entries()) {
      if (!this.seenAnimalIds.has(id)) {
        this.animalsGroup.remove(vis.group);
        if (vis.mixer) {
          vis.mixer.stopAllAction();
          vis.mixer.uncacheRoot(vis.modelRoot);
        }
        (vis.selectionRing.material as THREE.Material).dispose();
        vis.hpFillMat?.dispose();
        if (vis.kitsuneOrbs) {
          for (const orb of vis.kitsuneOrbs) {
            orb.geometry.dispose();
            (orb.material as THREE.Material).dispose();
          }
        }
        if (vis.sunDiscHalo) {
          vis.sunDiscHalo.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.geometry.dispose();
              if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
              else m.material.dispose();
            }
          });
        }
        this.animalVisuals.delete(id);
      }
    }

    return shadowCursor;
  }

  private createAmaterasuSunHalo(): THREE.Group {
    const haloGroup = new THREE.Group();
    const goldMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringGeo = new THREE.RingGeometry(0.42, 0.56, 20);
    const ring = new THREE.Mesh(ringGeo, goldMat);
    ring.castShadow = false;
    haloGroup.add(ring);

    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff9e4a,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rayGeo = new THREE.ConeGeometry(0.11, 0.34, 4);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const ray = new THREE.Mesh(rayGeo, flameMat);
      ray.position.set(Math.cos(ang) * 0.68, Math.sin(ang) * 0.68, 0);
      ray.rotation.z = ang - Math.PI * 0.5;
      ray.castShadow = false;
      haloGroup.add(ray);
    }

    haloGroup.position.set(0, 1.15, -0.15);
    haloGroup.rotation.x = 0.25;
    haloGroup.renderOrder = 5;
    return haloGroup;
  }

  private createAnimalVisual(a: AnimalEntity): AnimalVisual {
    const group = new THREE.Group();
    group.position.set(a.x, a.y, a.z);

    const isMythic = Boolean(
      a.isMythic || a.kind === 'oni' || a.kind === 'tengu' || a.kind === 'kitsune' || a.kind === 'kappa',
    );
    const path = ANIMAL_MODEL_PATHS[a.kind] ?? 'models/animal_fox.glb';
    const cloned = this.assetManager.cloneAnimatedModel(path, isMythic ? null : a.team);
    const modelRoot = cloned.scene;
    const animalKindStr = String(a.kind);
    if (
      !isMythic &&
      !a.isSacred &&
      (animalKindStr === 'deer' ||
        animalKindStr === 'fox' ||
        animalKindStr === 'boar' ||
        animalKindStr === 'wolf')
    ) {
      modelRoot.scale.setScalar(0.68);
    }
    if (!this.outlinesEnabled) {
      modelRoot.traverse((obj) => {
        if (obj.userData?.isMangaOutline) obj.visible = false;
      });
    }
    modelRoot.rotation.y = a.rotation;
    group.add(modelRoot);

    // Calligraphic Enso selection ring under every creature (clickable!)
    const baseRingScale = isMythic
      ? Math.max(1.05, a.radius * 1.55)
      : Math.max(0.68, a.radius * 1.45);
    const ringColor = isMythic
      ? 0xff5a36
      : a.kind === 'amaterasu_wolf'
        ? 0xffdf78
        : 0xe6c86e;
    const ringMat = new THREE.MeshBasicMaterial({
      map: this.selectedEnsoTex,
      color: ringColor,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const selectionRing = new THREE.Mesh(this.ensoPlaneGeo, ringMat);
    selectionRing.scale.setScalar(baseRingScale);
    selectionRing.position.y = 0.06;
    selectionRing.visible = false;
    selectionRing.renderOrder = 3;
    selectionRing.castShadow = false;
    selectionRing.raycast = NOOP_INDICATOR_RAYCAST;
    group.add(selectionRing);

    let sunDiscHalo: THREE.Group | null = null;
    if (a.kind === 'amaterasu_wolf') {
      sunDiscHalo = this.createAmaterasuSunHalo();
      modelRoot.add(sunDiscHalo);
    }

    // Orbiting luminous Kitsunebi spirit fire wisps around Kyubi-no-Kitsune
    let kitsuneOrbs: THREE.Mesh[] | undefined;
    if (a.kind === 'kitsune') {
      kitsuneOrbs = [];
      for (let i = 0; i < 3; i++) {
        const orbMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x62f2ff : 0xffdf7a,
          transparent: true,
          opacity: 0.9,
        });
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), orbMat);
        orb.castShadow = false;
        orb.raycast = NOOP_INDICATOR_RAYCAST;
        group.add(orb);
        kitsuneOrbs.push(orb);
      }
    }

    let hpBarGroup: THREE.Group | undefined;
    let hpFill: THREE.Mesh | undefined;
    let hpFillMat: THREE.MeshBasicMaterial | undefined;
    if (isMythic) {
      const barH = a.kind === 'oni' ? 3.25 : a.kind === 'tengu' ? 3.0 : a.kind === 'kitsune' ? 2.25 : 2.1;
      const bar = this.createHpBar(barH);
      hpBarGroup = bar.hpBarGroup;
      hpFill = bar.hpFill;
      hpFillMat = bar.hpFillMat;
      group.add(hpBarGroup);
    }

    const mixer = new THREE.AnimationMixer(modelRoot);
    const actions = this.buildActionMap<AnimalAnimState>(mixer, cloned.animations, ANIMAL_ANIM_FALLBACKS);

    this.tagPickable(group, 'animal', a.id);

    const vis: AnimalVisual = {
      id: a.id,
      kind: a.kind,
      isMythic,
      team: a.team,
      group,
      modelRoot,
      selectionRing,
      baseRingScale,
      mixer,
      actions,
      activeAction: null,
      currentState: null,
      pendingAnimationDt: 0,
      sunDiscHalo,
      kitsuneOrbs,
      hpBarGroup,
      hpFill,
      hpFillMat,
      sparkleTimer: 0,
      x: a.x,
      y: a.y,
      z: a.z,
      rotation: a.rotation,
      prevX: a.x,
      prevY: a.y,
      prevZ: a.z,
      prevRot: a.rotation,
      currX: a.x,
      currY: a.y,
      currZ: a.z,
      currRot: a.rotation,
      netBuf: [],
    };
    this.updateAnimalAnim(vis, a.animState, true);
    return vis;
  }

  private updateAnimalAnim(vis: AnimalVisual, nextState: AnimalAnimState, initial = false): void {
    if (vis.currentState === nextState) return;
    vis.currentState = nextState;

    if (!vis.mixer) return;
    const nextAction = vis.actions.get(nextState);
    if (!nextAction) return;

    if (nextState === 'Death') {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    } else {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.clampWhenFinished = false;
    }

    nextAction.reset();
    if (initial) {
      const dur = nextAction.getClip().duration;
      if (dur > 0 && nextState !== 'Death') {
        nextAction.time = Math.random() * dur;
      }
      nextAction.play();
    } else if (vis.activeAction && vis.activeAction !== nextAction) {
      nextAction.play();
      vis.activeAction.crossFadeTo(nextAction, 0.18, true);
    } else {
      nextAction.play();
    }
    vis.activeAction = nextAction;
  }

  public setBuildGhost(
    kind: BuildingKind | null,
    civ: CivId = 'oda',
    x = 0,
    z = 0,
    valid = true,
    rotation = 0,
  ): void {
    if (!kind) {
      this.ghostGroup.visible = false;
      this.activeGhostKey = null;
      return;
    }

    const key = `${civ}_${kind}`;
    if (this.activeGhostKey !== key) {
      this.ghostGroup.clear();
      let entry = this.ghostCache.get(key);
      if (!entry) {
        const root = this.instantiateBuildingModel(civ, kind, null);
        this.fitBuildingModelToFootprint(root, kind);
        const meshes: THREE.Mesh[] = [];

        root.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          if (m.userData?.isMangaOutline) {
            m.visible = false;
            return;
          }
          m.castShadow = false;
          m.receiveShadow = false;
          m.material = valid ? this.sharedGhostMatOk : this.sharedGhostMatBad;
          meshes.push(m);
        });

        const r = BUILDINGS[kind].footprintRadius;
        const ringGeo = new THREE.RingGeometry(r * 0.94, r * 1.08, 40);
        ringGeo.rotateX(-Math.PI / 2);
        const ring = new THREE.Mesh(
          ringGeo,
          valid ? this.sharedGhostRingMatOk : this.sharedGhostRingMatBad,
        );
        ring.position.y = 0.08;
        ring.castShadow = false;

        entry = { root, ring, meshes, lastValid: valid };
        this.ghostCache.set(key, entry);
      }

      this.ghostGroup.add(entry.root, entry.ring);
      this.activeGhostKey = key;
    }

    const active = this.ghostCache.get(key);
    if (active && active.lastValid !== valid) {
      const mat = valid ? this.sharedGhostMatOk : this.sharedGhostMatBad;
      for (let i = 0; i < active.meshes.length; i++) {
        active.meshes[i]!.material = mat;
      }
      active.ring.material = valid ? this.sharedGhostRingMatOk : this.sharedGhostRingMatBad;
      active.lastValid = valid;
    }

    const y = this.map ? this.map.sampleHeight(x, z) : 0;
    this.ghostGroup.position.set(x, y, z);
    this.ghostGroup.rotation.y = rotation;
    this.ghostGroup.visible = true;
  }

  public setWallLineGhost(
    segments: ReadonlyArray<{ x: number; z: number; rotation: number; valid: boolean }> | null,
    civ: CivId = 'oda',
  ): void {
    if (!segments || segments.length === 0) {
      this.wallGhostGroup.visible = false;
      for (let i = 0; i < this.wallGhostPool.length; i++) {
        this.wallGhostPool[i]!.group.visible = false;
      }
      return;
    }

    this.wallGhostGroup.visible = true;
    while (this.wallGhostPool.length < segments.length) {
      const root = this.instantiateBuildingModel(civ, 'wall', null);
      this.fitBuildingModelToFootprint(root, 'wall');
      const meshes: THREE.Mesh[] = [];
      root.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.userData?.isMangaOutline) {
          m.visible = false;
          return;
        }
        m.castShadow = false;
        m.receiveShadow = false;
        m.material = this.sharedGhostMatOk;
        meshes.push(m);
      });
      const holder = new THREE.Group();
      holder.add(root);
      this.wallGhostGroup.add(holder);
      this.wallGhostPool.push({ group: holder, meshes, lastValid: true });
    }

    for (let i = 0; i < this.wallGhostPool.length; i++) {
      const slot = this.wallGhostPool[i]!;
      const seg = segments[i];
      if (!seg) {
        slot.group.visible = false;
        continue;
      }
      const y = this.map ? this.map.sampleHeight(seg.x, seg.z) : 0;
      slot.group.position.set(seg.x, y, seg.z);
      slot.group.rotation.y = seg.rotation;
      slot.group.visible = true;
      if (slot.lastValid !== seg.valid) {
        const mat = seg.valid ? this.sharedGhostMatOk : this.sharedGhostMatBad;
        for (let j = 0; j < slot.meshes.length; j++) {
          slot.meshes[j]!.material = mat;
        }
        slot.lastValid = seg.valid;
      }
    }
  }

  public screenToWorld(ndcX: number, ndcY: number): { x: number; y: number; z: number } | null {
    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.cameraController.camera);

    const map = this.map;
    if (map) {
      const origin = this.raycaster.ray.origin;
      const dir = this.raycaster.ray.direction;

      if (dir.y < -0.001) {
        const invNegDirY = 1 / -dir.y;
        const tMin = Math.max(0.5, (origin.y - 26) * invNegDirY);
        const tMax = Math.min(420, (origin.y + 8) * invNegDirY);
        if (tMax >= tMin) {
          const step = Math.max(2.0, (tMax - tMin) / 80);
          let tPrev = tMin;
          for (let i = 0; i <= 80; i++) {
            const t = Math.min(tMax, tMin + i * step);
            const rx = origin.x + dir.x * t;
            const rz = origin.z + dir.z * t;
            const rayY = origin.y + dir.y * t;
            const h = map.sampleHeight(rx, rz);
            if (rayY <= h) {
              let lo = tPrev;
              let hi = t;
              for (let b = 0; b < 7; b++) {
                const mid = (lo + hi) * 0.5;
                const mx = origin.x + dir.x * mid;
                const mz = origin.z + dir.z * mid;
                const my = origin.y + dir.y * mid;
                if (my <= map.sampleHeight(mx, mz)) {
                  hi = mid;
                } else {
                  lo = mid;
                }
              }
              const tf = (lo + hi) * 0.5;
              const fx = origin.x + dir.x * tf;
              const fz = origin.z + dir.z * tf;
              return { x: fx, y: map.sampleHeight(fx, fz), z: fz };
            }
            if (t >= tMax) break;
            tPrev = t;
          }
        }
      }
    }

    const waterY = map ? map.waterLevel : 0;
    this.fallbackPlane.constant = -waterY;
    const hit = this.raycaster.ray.intersectPlane(this.fallbackPlane, this.tmpVec3);
    if (!hit) return null;
    return { x: hit.x, y: hit.y, z: hit.z };
  }

  public pickEntityAt(
    ndcX: number,
    ndcY: number,
    opts?: { ignoreFriendlyUnits?: boolean; preferResources?: boolean },
  ): PickResult | null {
    const gp = this.screenToWorld(ndcX, ndcY);

    const origin = this.raycaster.ray.origin;
    const dir = this.raycaster.ray.direction;
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dx = dir.x;
    const dy = dir.y;
    const dz = dir.z;
    const ignoreFriendly = Boolean(opts?.ignoreFriendlyUnits);
    const preferRes = Boolean(opts?.preferResources);

    let bestType: PickEntityType | null = null;
    let bestId = -1;
    let bestScore = Infinity;
    let bestT = Infinity;

    // a. Units (tight accurate capsules, NO mega-steal; optionally skip own units on RMB)
    for (const vis of this.unitVisuals.values()) {
      if (!vis.group.visible || vis.currentState === 'Death') continue;
      if (ignoreFriendly && vis.team === this.localTeam) continue;

      const stats = UNITS[vis.kind];
      let isLarge = vis.kind === 'kansai_dragon';
      if (!isLarge) {
        const ac = stats.armorClasses;
        for (let i = 0; i < ac.length; i++) {
          const cls = ac[i];
          if (cls === 'hero' || cls === 'demon' || cls === 'cavalry' || cls === 'siege') {
            isLarge = true;
            break;
          }
        }
      }
      const r = isLarge ? 1.22 : clamp(stats.radius * 1.08, 0.54, 1.05);
      const by = vis.y + (vis.flightAlt || 0);

      const tLow = intersectRaySphereT(ox, oy, oz, dx, dy, dz, vis.x, by + 0.68, vis.z, r);
      if (tLow > 0) {
        const score = tLow - 0.85;
        if (score < bestScore) {
          bestScore = score;
          bestType = 'unit';
          bestId = vis.id;
          bestT = tLow;
        }
      }
      const tHigh = intersectRaySphereT(ox, oy, oz, dx, dy, dz, vis.x, by + 1.48, vis.z, r * 0.88);
      if (tHigh > 0) {
        const score = tHigh - 0.85;
        if (score < bestScore) {
          bestScore = score;
          bestType = 'unit';
          bestId = vis.id;
          bestT = tHigh;
        }
      }
    }

    // b. Animals & Mythic creatures (including dead deer carcasses!)
    for (const vis of this.animalVisuals.values()) {
      if (!vis.group.visible) continue;
      if (vis.currentState === 'Death') {
        const tCarcass = intersectRaySphereT(ox, oy, oz, dx, dy, dz, vis.x, vis.y + 0.32, vis.z, 1.05);
        const gpHit = gp !== null && Math.hypot(gp.x - vis.x, gp.z - vis.z) <= 1.15;
        let tHit = tCarcass;
        if (gpHit) {
          const tGp = Math.hypot(gp.x - ox, gp.y - oy, gp.z - oz);
          tHit = tHit > 0 ? Math.min(tHit, tGp) : tGp;
        }
        if (tHit > 0) {
          const score = tHit - 0.75;
          if (score < bestScore) {
            bestScore = score;
            bestType = 'animal';
            bestId = vis.id;
            bestT = tHit;
          }
        }
      } else {
        const r = vis.isMythic ? 1.55 : 0.95;
        const cy = vis.y + (vis.isMythic ? 1.25 : 0.62);
        const tMain = intersectRaySphereT(ox, oy, oz, dx, dy, dz, vis.x, cy, vis.z, r);
        if (tMain > 0) {
          const score = tMain - 0.85;
          if (score < bestScore) {
            bestScore = score;
            bestType = 'animal';
            bestId = vis.id;
            bestT = tMain;
          }
        }
      }
    }

    // c. Buildings (exact ray-box & rotated wall/gate OBB + zero farm penalty!)
    for (const vis of this.buildingVisuals.values()) {
      if (!vis.group.visible) continue;
      const stats = BUILDINGS[vis.kind];
      const bx = vis.group.position.x;
      const by = vis.group.position.y;
      const bz = vis.group.position.z;

      if (vis.kind === 'farm') {
        const hx = Math.max(1.6, stats.footprintRadius * 0.96);
        const hz = hx;
        const tBox = intersectRayBoxT(
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          bx - hx,
          by - 0.1,
          bz - hz,
          bx + hx,
          by + 0.55,
          bz + hz,
        );
        const gpInside = gp !== null && Math.abs(gp.x - bx) <= hx && Math.abs(gp.z - bz) <= hz;
        let tHit = tBox;
        if (gpInside) {
          const tGp = Math.hypot(gp.x - ox, gp.y - oy, gp.z - oz);
          tHit = tHit > 0 ? Math.min(tHit, tGp) : tGp;
        }
        if (tHit > 0) {
          const score = tHit - 0.15;
          if (score < bestScore) {
            bestScore = score;
            bestType = 'building';
            bestId = vis.id;
            bestT = tHit;
          }
        }
        continue;
      }

      if (vis.kind === 'wall' || vis.kind === 'gate') {
        const rot = vis.group.rotation.y;
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        const rx = ox - bx;
        const rz = oz - bz;
        const lox = rx * cosR - rz * sinR;
        const loz = rx * sinR + rz * cosR;
        const ldx = dx * cosR - dz * sinR;
        const ldz = dx * sinR + dz * cosR;
        const hx = vis.kind === 'gate' ? 2.35 : 1.85;
        const maxH = vis.kind === 'gate' ? 3.8 : 2.5;
        const hz = vis.kind === 'gate' ? 0.85 : 0.62;
        const tWall = intersectRayBoxT(lox, oy - by, loz, ldx, dy, ldz, -hx, -0.1, -hz, hx, maxH, hz);
        if (tWall > 0) {
          const score = tWall - 0.25;
          if (score < bestScore) {
            bestScore = score;
            bestType = 'building';
            bestId = vis.id;
            bestT = tWall;
          }
        }
        continue;
      }

      const half = Math.max(1.35, stats.footprintRadius * 0.86);
      const maxY = by + Math.max(2.6, vis.modelHeight * 0.92);
      const tBox = intersectRayBoxT(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        bx - half,
        by - 0.1,
        bz - half,
        bx + half,
        maxY,
        bz + half,
      );
      if (tBox > 0) {
        const score = tBox - 0.25;
        if (score < bestScore) {
          bestScore = score;
          bestType = 'building';
          bestId = vis.id;
          bestT = tBox;
        }
      }
    }

    // d. Resources (compact tree trunk + penalized upper canopy; accurate ground+sphere mines & berries)
    for (const slot of this.resourceSlots.values()) {
      if (!slot.visibleInMesh || slot.depleted) continue;
      if (slot.kind.startsWith('tree_')) {
        const trunkR = Math.min(0.68, Math.max(0.45, slot.radius * 0.65));
        const tTrunk = intersectRaySphereT(
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          slot.x,
          slot.y + 1.15,
          slot.z,
          trunkR,
        );
        if (tTrunk > 0) {
          const score = tTrunk - (preferRes ? 0.1 : 0);
          if (score < bestScore) {
            bestScore = score;
            bestType = 'resource';
            bestId = slot.id;
            bestT = tTrunk;
          }
        }
        const crownR = Math.min(1.12, Math.max(0.85, slot.radius * 0.82));
        const tCanopy = intersectRaySphereT(
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          slot.x,
          slot.y + 2.65,
          slot.z,
          crownR,
        );
        if (tCanopy > 0) {
          const score = tCanopy + 0.45;
          if (score < bestScore) {
            bestScore = score;
            bestType = 'resource';
            bestId = slot.id;
            bestT = tCanopy;
          }
        }
      } else {
        const nodeR = Math.max(1.05, slot.radius * 1.02);
        const tNode = intersectRaySphereT(
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          slot.x,
          slot.y + 0.72,
          slot.z,
          nodeR,
        );
        const gpInside = gp !== null && Math.hypot(gp.x - slot.x, gp.z - slot.z) <= slot.radius * 1.08;
        let tHit = tNode;
        if (gpInside) {
          const tGp = Math.hypot(gp.x - ox, gp.y - oy, gp.z - oz);
          tHit = tHit > 0 ? Math.min(tHit, tGp) : tGp;
        }
        if (tHit > 0) {
          const score = tHit - 0.45 - (preferRes ? 0.1 : 0);
          if (score < bestScore) {
            bestScore = score;
            bestType = 'resource';
            bestId = slot.id;
            bestT = tHit;
          }
        }
      }
    }

    if (bestType !== null) {
      return {
        type: bestType,
        id: bestId,
        point: new THREE.Vector3(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT),
      };
    }

    // Tight screen-space fallback ONLY when NO ray hit succeeded
    let bestUnitId: number | null = null;
    let bestDistSq = 0.022 * 0.022;
    const cam = this.cameraController.camera;

    for (const vis of this.unitVisuals.values()) {
      if (!vis.group.visible || vis.currentState === 'Death') continue;
      if (ignoreFriendly && vis.team === this.localTeam) continue;
      this.tmpVec3.set(vis.x, vis.y + 0.85, vis.z).project(cam);
      if (this.tmpVec3.z > 1) continue;
      const sx = this.tmpVec3.x - ndcX;
      const sy = this.tmpVec3.y - ndcY;
      const dSq = sx * sx + sy * sy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestUnitId = vis.id;
      }
    }

    if (bestUnitId !== null) {
      const vis = this.unitVisuals.get(bestUnitId)!;
      return {
        type: 'unit',
        id: bestUnitId,
        point: new THREE.Vector3(vis.x, vis.y, vis.z),
      };
    }

    let bestAnimalId: number | null = null;
    let bestAnimalDistSq = 0.030 * 0.030;
    for (const vis of this.animalVisuals.values()) {
      if (!vis.group.visible) continue;
      const aimY = vis.isMythic ? 1.25 : 0.55;
      this.tmpVec3.set(vis.x, vis.y + aimY, vis.z).project(cam);
      if (this.tmpVec3.z > 1) continue;
      const sx = this.tmpVec3.x - ndcX;
      const sy = this.tmpVec3.y - ndcY;
      const dSq = sx * sx + sy * sy;
      if (dSq < bestAnimalDistSq) {
        bestAnimalDistSq = dSq;
        bestAnimalId = vis.id;
      }
    }

    if (bestAnimalId !== null) {
      const vis = this.animalVisuals.get(bestAnimalId)!;
      return {
        type: 'animal',
        id: bestAnimalId,
        point: new THREE.Vector3(vis.x, vis.y, vis.z),
      };
    }

    return null;
  }

  public getPlayerUnitsInNdcBox(minX: number, minY: number, maxX: number, maxY: number): number[] {
    const cam = this.cameraController.camera;
    const selectedIds: number[] = [];

    for (const vis of this.unitVisuals.values()) {
      if (vis.team !== this.localTeam || !vis.group.visible || vis.currentState === 'Death') continue;
      this.tmpVec3.set(vis.x, vis.y + 0.75, vis.z).project(cam);
      if (this.tmpVec3.z < -1 || this.tmpVec3.z > 1) continue;
      if (
        this.tmpVec3.x >= minX &&
        this.tmpVec3.x <= maxX &&
        this.tmpVec3.y >= minY &&
        this.tmpVec3.y <= maxY
      ) {
        selectedIds.push(vis.id);
      }
    }

    return selectedIds;
  }

  public getVisiblePlayerUnitsOfKind(kind: UnitEntity['kind']): number[] {
    const cam = this.cameraController.camera;
    const ids: number[] = [];

    for (const vis of this.unitVisuals.values()) {
      if (vis.team !== this.localTeam || vis.kind !== kind || !vis.group.visible || vis.currentState === 'Death') continue;
      this.tmpVec3.set(vis.x, vis.y + 0.75, vis.z).project(cam);
      if (
        this.tmpVec3.z >= -1 &&
        this.tmpVec3.z <= 1 &&
        Math.abs(this.tmpVec3.x) <= 1 &&
        Math.abs(this.tmpVec3.y) <= 1
      ) {
        ids.push(vis.id);
      }
    }

    return ids;
  }

  private tagPickable(root: THREE.Object3D, type: PickEntityType, id: number): void {
    root.userData.entityType = type;
    root.userData.entityId = id;
    root.traverse((child) => {
      if (child.userData?.isMangaOutline) return;
      child.userData.entityType = type;
      child.userData.entityId = id;
    });
  }

  private createHpBar(height: number, widthScale = 1): {
    hpBarGroup: THREE.Group;
    hpFill: THREE.Mesh;
    hpFillMat: THREE.MeshBasicMaterial;
  } {
    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.y = height;
    hpBarGroup.scale.set(widthScale, widthScale > 1.5 ? 1.25 : 1, 1);
    hpBarGroup.visible = false;
    hpBarGroup.renderOrder = 10;

    const bg = new THREE.Mesh(this.hpBgGeo, this.hpBgMat);
    bg.renderOrder = 10;
    bg.castShadow = false;
    const hpFillMat = new THREE.MeshBasicMaterial({ color: 0x45d963, depthTest: false, depthWrite: false });
    const hpFill = new THREE.Mesh(this.hpFillGeo, hpFillMat);
    hpFill.position.z = 0.005;
    hpFill.renderOrder = 11;
    hpFill.castShadow = false;

    hpBarGroup.add(bg, hpFill);
    return { hpBarGroup, hpFill, hpFillMat };
  }

  private buildActionMap<T extends string>(
    mixer: THREE.AnimationMixer,
    clips: THREE.AnimationClip[],
    fallbacks: Record<T, T[]>,
  ): Map<T, THREE.AnimationAction> {
    const map = new Map<T, THREE.AnimationAction>();
    if (clips.length === 0) return map;

    const findClip = (name: string): THREE.AnimationClip | undefined => {
      const lower = name.toLowerCase();
      return (
        clips.find((c) => c.name.toLowerCase() === lower) ??
        clips.find((c) => c.name.toLowerCase().includes(lower))
      );
    };

    for (const key of Object.keys(fallbacks) as T[]) {
      const candidates = fallbacks[key];
      let matched: THREE.AnimationClip | undefined;
      for (const cand of candidates) {
        matched = findClip(cand);
        if (matched) break;
      }
      if (!matched && key !== 'Death') {
        matched = clips[0];
      }
      if (matched) {
        map.set(key, mixer.clipAction(matched));
      }
    }

    return map;
  }

  private disposeUnitVisual(vis: UnitVisual): void {
    vis.mixer.stopAllAction();
    vis.mixer.uncacheRoot(vis.modelRoot);
    if (vis.siegeCrew) {
      for (const crew of vis.siegeCrew) {
        crew.mixer.stopAllAction();
        crew.mixer.uncacheRoot(crew.root);
      }
    }
    vis.terracottaEyesMat?.dispose();
    if (vis.ownedDisposables) {
      for (let i = 0; i < vis.ownedDisposables.length; i++) {
        vis.ownedDisposables[i]!.dispose();
      }
    }
    for (let i = 0; i < vis.meshMaterials.length; i++) {
      const entry = vis.meshMaterials[i]!;
      if (Array.isArray(entry.normalMaterial)) {
        for (let j = 0; j < entry.normalMaterial.length; j++) {
          const mat = entry.normalMaterial[j]!;
          if (mat.userData?._stealthCloned || mat.userData?._demonCopyCloned) {
            mat.dispose();
          }
        }
      } else {
        const mat = entry.normalMaterial;
        if (mat.userData?._stealthCloned || mat.userData?._demonCopyCloned) {
          mat.dispose();
        }
      }
    }
  }

  public clearVisualPools(): void {
    this.hoveredTarget = null;
    this.selectedAnimalId = null;
    this.selectedResourceId = null;
    this.hasVillagerSelected = false;
    this.lastDecorFogVersion = -1;
    this.lastShadowBuildingCount = -1;
    this.unitById.clear();
    this.seenTreasureIds.clear();
    this.seenSacredSiteIds.clear();
    this.resourceCommandFlashes.clear();
    this.buildingCommandFlashes.clear();
    this.activeVillagerResourceIds.clear();
    this.waypointRibbonGroup.visible = false;
    this.ribbonNodesMesh.count = 0;
    this.ribbonLineGeo.setDrawRange(0, 0);
    this.formationPreviewGroup.visible = false;
    this.formationSlotMesh.count = 0;
    this.formationLineGeo.setDrawRange(0, 0);
    this.unitSelRingInstanced.count = 0;
    this.unitSelCrestInstanced.count = 0;
    this.unitHpBgInstanced.count = 0;
    this.unitHpFillInstanced.count = 0;

    for (const vis of this.unitVisuals.values()) {
      this.unitsGroup.remove(vis.group);
      this.disposeUnitVisual(vis);
    }
    this.unitVisuals.clear();

    for (const vis of this.buildingVisuals.values()) {
      this.buildingsGroup.remove(vis.group);
      this.terrainRenderer?.removeBuildingDecal(vis.id);
      (vis.selectionRing.material as THREE.Material).dispose();
      (vis.cornerBrackets.material as THREE.Material).dispose();
      vis.hpFillMat.dispose();
      vis.rallyLine.geometry.dispose();
      (vis.rallyLine.material as THREE.Material).dispose();
      vis.rallyFlag.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material.dispose();
        }
      });
    }
    this.buildingVisuals.clear();

    this.clearResourceBatches();

    for (const vis of this.animalVisuals.values()) {
      this.animalsGroup.remove(vis.group);
      if (vis.mixer) {
        vis.mixer.stopAllAction();
        vis.mixer.uncacheRoot(vis.modelRoot);
      }
      (vis.selectionRing.material as THREE.Material).dispose();
      vis.hpFillMat?.dispose();
      if (vis.kitsuneOrbs) {
        for (const orb of vis.kitsuneOrbs) {
          orb.geometry.dispose();
          (orb.material as THREE.Material).dispose();
        }
      }
      if (vis.sunDiscHalo) {
        vis.sunDiscHalo.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.geometry.dispose();
            if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
            else m.material.dispose();
          }
        });
      }
    }
    this.animalVisuals.clear();

    for (const vis of this.treasureVisuals.values()) {
      this.treasuresGroup.remove(vis.group);
      this.disposeTreasureVisual(vis);
    }
    this.treasuresGroup.clear();
    this.treasureVisuals.clear();

    for (const vis of this.sacredSiteVisuals.values()) {
      this.sacredSitesGroup.remove(vis.group);
      this.disposeSacredSiteVisual(vis);
    }
    this.sacredSitesGroup.clear();
    this.sacredSiteVisuals.clear();

    for (const rh of this.runawayHorses) {
      this.unitsGroup.remove(rh.group);
      rh.mixer.stopAllAction();
      rh.mixer.uncacheRoot(rh.mixer.getRoot());
    }
    this.runawayHorses.length = 0;

    for (const b of this.questBeacons.values()) {
      this.scene.remove(b.sprite);
      b.mat.dispose();
    }
    this.questBeacons.clear();

    if (this.sunmoShieldGroup) {
      this.sunmoShieldGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material.dispose();
        }
      });
      this.scene.remove(this.sunmoShieldGroup);
      this.sunmoShieldGroup = null;
      this.sunmoDomeMesh = null;
      this.sunmoRingMesh = null;
    }

    this.contactShadowMesh.count = 0;
    this.vfx.clear();
  }

  public dispose(): void {
    this.clearVisualPools();
    this.clearMapDecor();
    this.cameraController.dispose();
    this.vfx.dispose();
    this.terrainRenderer?.dispose();
    this.waterRenderer?.dispose();
    this.envRenderTarget?.dispose();
    this.skyDomeGeo?.dispose();
    this.skyDomeMat?.dispose();
    this.hpBgGeo.dispose();
    this.hpFillGeo.dispose();
    this.hpBgMat.dispose();
    this.ensoPlaneGeo.dispose();
    this.crestGeo.dispose();
    this.selectedEnsoTex.dispose();
    this.hoverEnsoTex.dispose();
    this.buildingBracketsTex.dispose();
    this.selectionCrestTex.dispose();
    this.contactShadowGeo.dispose();
    this.contactShadowTex.dispose();
    this.contactShadowMat.dispose();
    this.sakuraPetalGeo.dispose();
    this.sakuraPetalMat.dispose();
    this.ribbonLineGeo.dispose();
    this.ribbonLineMat.dispose();
    this.ribbonNodeGeo.dispose();
    this.ribbonNodeMat.dispose();
    this.ribbonNodesMesh.dispose();
    this.unitSelRingInstanced.dispose();
    this.unitSelRingMat.dispose();
    this.unitSelCrestInstanced.dispose();
    this.unitSelCrestMat.dispose();
    this.unitHpBgInstanced.dispose();
    this.unitHpFillInstanced.dispose();
    this.unitHpFillMat.dispose();
    this.formationLineGeo.dispose();
    this.formationLineMat.dispose();
    this.formationSlotMesh.dispose();
    this.formationSlotGeo.dispose();
    this.formationSlotMat.dispose();
    this.sharedCraterGeo.dispose();
    this.sharedCraterRimGeo.dispose();
    this.sharedCraterMat.dispose();
    this.sharedCraterRimMat.dispose();
    this.sharedDemonCraterMat.dispose();
    this.sharedDemonCraterRimMat.dispose();
    this.sharedPossessedRingOuterGeo.dispose();
    this.sharedPossessedRingInnerGeo.dispose();
    this.sharedPossessedWispGeo.dispose();
    this.sharedPossessedOuterMat.dispose();
    this.sharedPossessedInnerMat.dispose();
    this.sharedPossessedWispMat.dispose();
    this.sharedPossessedWispVioletMat.dispose();
    this.sharedRegenOrbGeo.dispose();
    this.sharedRegenGlowGeo.dispose();
    this.sharedRegenRayLongGeo.dispose();
    this.sharedRegenRayShortGeo.dispose();
    this.sharedRegenOrbMat.dispose();
    this.sharedRegenGlowMat.dispose();
    this.sharedRegenRayFillMat.dispose();
    this.sharedRegenRayInkMat.dispose();
    this.sharedInvulnDomeGeo.dispose();
    this.sharedInvulnDomeMat.dispose();
    this.sharedTranscendenceOuterGeo.dispose();
    this.sharedTranscendenceInnerGeo.dispose();
    this.sharedTranscendenceOuterMat.dispose();
    this.sharedTranscendenceInnerMat.dispose();
    this.sharedCurseOrbGeo.dispose();
    this.sharedCurseRimGeo.dispose();
    this.sharedCurseOrbMat.dispose();
    this.sharedCurseRimMat.dispose();
    this.sharedSolarRingGeo.dispose();
    this.sharedSolarRingMat.dispose();
    this.sharedDemonHornGeo.dispose();
    this.sharedDemonEyeGeo.dispose();
    this.sharedDemonFireAuraGeo.dispose();
    this.sharedDemonHornMat.dispose();
    this.sharedDemonEyeMat.dispose();
    this.sharedDemonFireAuraMat.dispose();
    this.sharedOzutsuBeamGeo.dispose();
    this.sharedOzutsuCrossBarGeo.dispose();
    this.sharedOzutsuBeamMat.dispose();
    this.sharedTerracottaFlareGeo.dispose();
    this.sharedTerracottaFlareMat.dispose();
    this.brushTargetMesh.geometry.dispose();
    this.brushTargetMat.dispose();
    this.brushTargetTex.dispose();
    this.resourceOuterRingGeo.dispose();
    this.resourceBeaconGeo.dispose();
    this.resourceBeaconTex.dispose();
    for (const entry of this.resourceHighlightPool) {
      entry.innerMat.dispose();
      entry.outerMat.dispose();
      entry.beaconMat.dispose();
    }

    for (const d of this.craneDisposables) {
      d.dispose();
    }
    this.craneDisposables.length = 0;

    for (const entry of this.ghostCache.values()) {
      entry.ring.geometry.dispose();
    }
    this.ghostCache.clear();
    this.sharedGhostMatOk.dispose();
    this.sharedGhostMatBad.dispose();
    this.sharedGhostRingMatOk.dispose();
    this.sharedGhostRingMatBad.dispose();
    for (const t of this.questGlyphTextures.values()) t.dispose();
    this.questGlyphTextures.clear();
    this.japaneseBuildings.dispose();
    this.renderer.dispose();
  }

  private getQuestGlyphTexture(glyph: string, fillHex: string, rimHex: string): THREE.CanvasTexture {
    const key = `${glyph}:${fillHex}:${rimHex}`;
    const existing = this.questGlyphTextures.get(key);
    if (existing) return existing;
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    // Glowing halo
    const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
    grad.addColorStop(0, fillHex);
    grad.addColorStop(0.65, rimHex);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();

    // Lacquer medallion with gold rim
    ctx.fillStyle = '#17110d';
    ctx.beginPath();
    ctx.arc(64, 64, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = fillHex;
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = fillHex;
    ctx.font = '900 58px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, 64, 67);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.questGlyphTextures.set(key, tex);
    return tex;
  }

  private setQuestBeacon(
    key: string,
    visible: boolean,
    x: number,
    y: number,
    z: number,
    glyph: string,
    fillHex: string,
    rimHex: string,
  ): void {
    let entry = this.questBeacons.get(key);
    if (!entry) {
      const mat = new THREE.SpriteMaterial({
        map: this.getQuestGlyphTexture(glyph, fillHex, rimHex),
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(2.3, 2.3, 1);
      sprite.renderOrder = 25;
      sprite.raycast = NOOP_INDICATOR_RAYCAST;
      this.scene.add(sprite);
      entry = { sprite, mat, glyph };
      this.questBeacons.set(key, entry);
    }
    if (entry.glyph !== glyph) {
      entry.glyph = glyph;
      entry.mat.map = this.getQuestGlyphTexture(glyph, fillHex, rimHex);
      entry.mat.needsUpdate = true;
    }
    entry.sprite.visible = visible;
    if (visible) {
      const bob = Math.sin(this.elapsedSeconds * 3.8 + x * 0.2) * 0.36;
      const pulse = 2.2 + 0.22 * Math.sin(this.elapsedSeconds * 4.4);
      entry.sprite.position.set(x, y + bob, z);
      entry.sprite.scale.set(pulse, pulse, 1);
    }
  }

  private disposeSacredSiteVisual(vis: SacredSiteVisual): void {
    for (let i = 0; i < vis.disposables.length; i++) {
      vis.disposables[i]!.dispose();
    }
    vis.disposables.length = 0;
  }

  private createSacredSiteVisual(site: SacredSiteSnapshotItem): SacredSiteVisual {
    const group = new THREE.Group();
    const gy = this.map ? this.map.sampleHeight(site.x, site.z) : 0;
    group.position.set(site.x, gy, site.z);

    const disposables: Array<{ dispose: () => void }> = [];
    const toriiMats: THREE.MeshStandardMaterial[] = [];
    const hasExistingTorii = Boolean(
      this.map?.toriiSpots?.some((t) => Math.hypot(t.x - site.x, t.z - site.z) <= 4.0),
    );
    let orbBaseY = 2.85;

    if (!hasExistingTorii) {
      if (!this.assetManager.isAssetFallback(TORII_GATE_PATH)) {
        const torii = this.assetManager.cloneAnimatedModel(TORII_GATE_PATH, null).scene;
        this.fitPropToSpan(torii, 5.4);
        torii.rotation.y = Math.atan2(-site.x, -site.z);
        torii.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            (obj as THREE.Mesh).raycast = NOOP_INDICATOR_RAYCAST;
          }
        });
        group.add(torii);
      } else {
        orbBaseY = 2.55;
        const toriiGroup = new THREE.Group();
        toriiGroup.rotation.y = Math.atan2(-site.x, -site.z);

        const vermilionMat = new THREE.MeshStandardMaterial({
          color: 0xd62e20,
          roughness: 0.54,
          metalness: 0.08,
          emissive: 0x380904,
          emissiveIntensity: 0.35,
        });
        const sumiBaseMat = new THREE.MeshStandardMaterial({
          color: 0x1d1920,
          roughness: 0.82,
          metalness: 0.12,
        });
        const goldTrimMat = new THREE.MeshStandardMaterial({
          color: 0xe6b43c,
          roughness: 0.34,
          metalness: 0.72,
          emissive: 0x3b2604,
          emissiveIntensity: 0.28,
        });
        disposables.push(vermilionMat, sumiBaseMat, goldTrimMat);
        toriiMats.push(vermilionMat, goldTrimMat);

        const pedestalGeo = new THREE.CylinderGeometry(0.34, 0.44, 0.56, 8);
        const pillarGeo = new THREE.CylinderGeometry(0.2, 0.25, 4.15, 10);
        const wedgeGeo = new THREE.BoxGeometry(0.18, 0.14, 0.28);
        disposables.push(pedestalGeo, pillarGeo, wedgeGeo);

        for (const sign of [-1, 1] as const) {
          const ped = new THREE.Mesh(pedestalGeo, sumiBaseMat);
          ped.position.set(sign * 1.75, 0.28, 0);
          ped.castShadow = true;
          ped.receiveShadow = true;
          ped.raycast = NOOP_INDICATOR_RAYCAST;

          const pillar = new THREE.Mesh(pillarGeo, vermilionMat);
          pillar.position.set(sign * 1.7, 2.34, 0);
          pillar.rotation.z = sign * 0.032;
          pillar.castShadow = true;
          pillar.receiveShadow = true;
          pillar.raycast = NOOP_INDICATOR_RAYCAST;

          const wedge = new THREE.Mesh(wedgeGeo, sumiBaseMat);
          wedge.position.set(sign * 1.65, 3.45, 0);
          wedge.raycast = NOOP_INDICATOR_RAYCAST;

          toriiGroup.add(ped, pillar, wedge);
        }

        const nukiGeo = new THREE.BoxGeometry(4.7, 0.24, 0.22);
        const shimakiGeo = new THREE.BoxGeometry(5.1, 0.22, 0.32);
        const kasagiCenterGeo = new THREE.BoxGeometry(4.6, 0.22, 0.42);
        const kasagiWingGeo = new THREE.BoxGeometry(1.0, 0.2, 0.42);
        const strutGeo = new THREE.BoxGeometry(0.34, 0.62, 0.22);
        const plaqueGeo = new THREE.BoxGeometry(0.28, 0.44, 0.25);
        disposables.push(nukiGeo, shimakiGeo, kasagiCenterGeo, kasagiWingGeo, strutGeo, plaqueGeo);

        const nuki = new THREE.Mesh(nukiGeo, vermilionMat);
        nuki.position.set(0, 3.45, 0);
        nuki.castShadow = true;
        nuki.raycast = NOOP_INDICATOR_RAYCAST;

        const shimaki = new THREE.Mesh(shimakiGeo, vermilionMat);
        shimaki.position.set(0, 4.22, 0);
        shimaki.castShadow = true;
        shimaki.raycast = NOOP_INDICATOR_RAYCAST;

        const kasagiCenter = new THREE.Mesh(kasagiCenterGeo, sumiBaseMat);
        kasagiCenter.position.set(0, 4.44, 0);
        kasagiCenter.castShadow = true;
        kasagiCenter.raycast = NOOP_INDICATOR_RAYCAST;

        const kasagiWingL = new THREE.Mesh(kasagiWingGeo, sumiBaseMat);
        kasagiWingL.position.set(-2.62, 4.55, 0);
        kasagiWingL.rotation.z = -0.24;
        kasagiWingL.castShadow = true;
        kasagiWingL.raycast = NOOP_INDICATOR_RAYCAST;

        const kasagiWingR = new THREE.Mesh(kasagiWingGeo, sumiBaseMat);
        kasagiWingR.position.set(2.62, 4.55, 0);
        kasagiWingR.rotation.z = 0.24;
        kasagiWingR.castShadow = true;
        kasagiWingR.raycast = NOOP_INDICATOR_RAYCAST;

        const strut = new THREE.Mesh(strutGeo, sumiBaseMat);
        strut.position.set(0, 3.84, 0);
        strut.raycast = NOOP_INDICATOR_RAYCAST;

        const plaque = new THREE.Mesh(plaqueGeo, goldTrimMat);
        plaque.position.set(0, 3.84, 0);
        plaque.raycast = NOOP_INDICATOR_RAYCAST;

        toriiGroup.add(nuki, shimaki, kasagiCenter, kasagiWingL, kasagiWingR, strut, plaque);
        group.add(toriiGroup);
      }
    }

    const siteRadius = Math.max(1.5, site.radius);
    const outerGeo = new THREE.RingGeometry(Math.max(0.5, siteRadius - 0.25), siteRadius, 48);
    outerGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe082,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(outerGeo, outerRingMat);
    outerRing.position.y = 0.12;
    outerRing.renderOrder = 5;
    outerRing.raycast = NOOP_INDICATOR_RAYCAST;
    disposables.push(outerGeo, outerRingMat);

    const progressGeo = new THREE.RingGeometry(siteRadius * 0.86, siteRadius * 0.94, 48);
    progressGeo.rotateX(-Math.PI / 2);
    const progressRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe082,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const progressRing = new THREE.Mesh(progressGeo, progressRingMat);
    progressRing.position.y = 0.14;
    progressRing.renderOrder = 6;
    progressRing.raycast = NOOP_INDICATOR_RAYCAST;
    disposables.push(progressGeo, progressRingMat);

    const orbGeo = new THREE.OctahedronGeometry(0.34, 1);
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xffe082,
      emissive: 0xffe082,
      emissiveIntensity: 1.6,
      roughness: 0.18,
      metalness: 0.12,
    });
    const orbMesh = new THREE.Mesh(orbGeo, orbMat);
    orbMesh.position.y = orbBaseY;
    orbMesh.raycast = NOOP_INDICATOR_RAYCAST;
    disposables.push(orbGeo, orbMat);

    const orbHaloGeo = new THREE.SphereGeometry(0.54, 12, 10);
    const orbHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffe082,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const orbHalo = new THREE.Mesh(orbHaloGeo, orbHaloMat);
    orbHalo.position.y = orbBaseY;
    orbHalo.renderOrder = 7;
    orbHalo.raycast = NOOP_INDICATOR_RAYCAST;
    disposables.push(orbHaloGeo, orbHaloMat);

    group.add(outerRing, progressRing, orbMesh, orbHalo);
    this.sacredSitesGroup.add(group);

    return {
      id: site.id,
      radius: siteRadius,
      orbBaseY,
      group,
      outerRing,
      outerRingMat,
      progressRing,
      progressRingMat,
      orbMesh,
      orbMat,
      orbHalo,
      orbHaloMat,
      toriiMats,
      disposables,
    };
  }

  private syncSacredSites(
    sites: SacredSiteSnapshotItem[],
    fog: FogLike | null,
    sacredVictoryTeam: PlayableTeamId | null = null,
  ): void {
    this.seenSacredSiteIds.clear();

    for (let i = 0; i < sites.length; i++) {
      const site = sites[i]!;
      this.seenSacredSiteIds.add(site.id);

      let vis = this.sacredSiteVisuals.get(site.id);
      if (!vis) {
        vis = this.createSacredSiteVisual(site);
        this.sacredSiteVisuals.set(site.id, vis);
      }

      const fogState = this.sampleFogState(fog, site.x, site.z);
      if (fogState === 0) {
        vis.group.visible = false;
        continue;
      }

      vis.group.visible = true;
      const isVisible = fogState === 2;
      const ownerHex =
        site.ownerTeam !== null ? (TEAM_COLORS[site.ownerTeam]?.hex ?? 0xffe082) : 0xffe082;
      const capturingHex =
        site.capturingTeam !== null ? (TEAM_COLORS[site.capturingTeam]?.hex ?? ownerHex) : ownerHex;

      const isAscensionBlazing =
        sacredVictoryTeam !== null && site.ownerTeam === sacredVictoryTeam && !site.contested;

      const prog = clamp(site.progress, 0, 1);
      const bob = Math.sin(this.elapsedSeconds * (isAscensionBlazing ? 3.8 : 2.4) + site.id) * (isAscensionBlazing ? 0.24 : 0.16);
      vis.orbMesh.position.y = vis.orbBaseY + bob;
      vis.orbMesh.rotation.y = this.elapsedSeconds * (isAscensionBlazing ? 1.6 : 0.8) + site.id;
      vis.orbHalo.position.y = vis.orbMesh.position.y;

      const radiusScale = site.radius > 0 ? site.radius / vis.radius : 1;
      vis.outerRing.scale.setScalar(radiusScale);

      if (site.contested) {
        const flash = 0.5 + 0.5 * Math.sin(this.elapsedSeconds * 8.5);
        this.tmpColor.setHex(0xff3b30).lerp(ALLY_GOLD_COLOR, flash);
        vis.outerRingMat.color.copy(this.tmpColor);
        vis.progressRingMat.color.copy(this.tmpColor);
        vis.orbMat.color.copy(this.tmpColor);
        vis.orbMat.emissive.copy(this.tmpColor);
        vis.orbHaloMat.color.copy(this.tmpColor);

        vis.outerRingMat.opacity = isVisible ? 0.72 + 0.22 * flash : 0.26;
        vis.progressRing.scale.setScalar(radiusScale * (0.35 + 0.65 * prog) * (0.98 + 0.04 * flash));
        vis.progressRingMat.opacity = isVisible ? 0.52 + 0.36 * flash : 0.18;
        vis.orbMat.emissiveIntensity = isVisible ? 1.4 + 0.85 * flash : 0.55;
        vis.orbHalo.scale.setScalar(1.0);
        vis.orbHaloMat.opacity = isVisible ? 0.32 + 0.22 * flash : 0.12;
      } else if (isAscensionBlazing) {
        const ascendPulse = 0.5 + 0.5 * Math.sin(this.elapsedSeconds * 5.2 + site.id);
        this.tmpColor.setHex(ownerHex).lerp(ALLY_GOLD_COLOR, 0.5 + 0.32 * ascendPulse);
        vis.outerRingMat.color.copy(this.tmpColor);
        vis.progressRingMat.color.copy(this.tmpColor);
        vis.orbMat.color.setHex(ownerHex);
        vis.orbMat.emissive.copy(this.tmpColor);
        vis.orbHaloMat.color.copy(this.tmpColor);

        vis.outerRing.scale.setScalar(radiusScale * (1.0 + 0.045 * ascendPulse));
        vis.outerRingMat.opacity = isVisible ? 0.84 + 0.15 * ascendPulse : 0.34;
        vis.progressRing.scale.setScalar(radiusScale * (0.92 + 0.08 * ascendPulse));
        vis.progressRingMat.opacity = isVisible ? 0.68 + 0.28 * ascendPulse : 0.24;
        vis.orbMat.emissiveIntensity = isVisible ? 2.65 + 1.15 * ascendPulse : 0.9;
        vis.orbHalo.scale.setScalar(1.6 + 0.45 * ascendPulse);
        vis.orbHaloMat.opacity = isVisible ? 0.58 + 0.28 * ascendPulse : 0.22;

        if (vis.toriiMats[0]) {
          vis.toriiMats[0].emissiveIntensity = isVisible ? 1.05 + 0.45 * ascendPulse : 0.18;
        }
        if (vis.toriiMats[1]) {
          vis.toriiMats[1].emissiveIntensity = isVisible ? 1.3 + 0.55 * ascendPulse : 0.16;
        }
      } else {
        vis.outerRingMat.color.setHex(ownerHex);
        vis.progressRingMat.color.setHex(capturingHex);
        vis.orbMat.color.setHex(ownerHex);
        vis.orbMat.emissive.setHex(ownerHex);
        vis.orbHaloMat.color.setHex(ownerHex);

        const pulse = 0.5 + 0.5 * Math.sin(this.elapsedSeconds * 3.0 + site.id);
        vis.outerRingMat.opacity = isVisible ? 0.68 + 0.1 * pulse : 0.24;
        if (site.capturingTeam !== null || prog > 0.01) {
          const progScale = 0.32 + 0.68 * prog;
          vis.progressRing.scale.setScalar(radiusScale * progScale * (0.985 + 0.025 * pulse));
          vis.progressRingMat.opacity = isVisible ? 0.34 + 0.56 * prog : 0.15;
        } else {
          vis.progressRing.scale.setScalar(radiusScale * (0.94 + 0.03 * pulse));
          vis.progressRingMat.opacity = isVisible ? 0.22 + 0.12 * pulse : 0.1;
        }
        vis.orbMat.emissiveIntensity = isVisible ? 1.55 + 0.35 * pulse : 0.5;
        vis.orbHalo.scale.setScalar(1.0);
        vis.orbHaloMat.opacity = isVisible ? 0.3 + 0.12 * pulse : 0.12;
      }

      if (!isAscensionBlazing) {
        if (vis.toriiMats[0]) {
          vis.toriiMats[0].emissiveIntensity = isVisible ? 0.35 : 0.08;
        }
        if (vis.toriiMats[1]) {
          vis.toriiMats[1].emissiveIntensity = isVisible ? 0.28 : 0.06;
        }
      }
    }

    for (const [id, vis] of this.sacredSiteVisuals.entries()) {
      if (!this.seenSacredSiteIds.has(id)) {
        this.sacredSitesGroup.remove(vis.group);
        this.disposeSacredSiteVisual(vis);
        this.sacredSiteVisuals.delete(id);
      }
    }
  }

  private syncQuestVisuals(snapshot: SimSnapshot, fog: FogLike | null): void {
    // 1. Goddess Sunmo Invincible Protective Dome Shield over Edoia Pacifist City
    const eq = snapshot.edoiaQuest;
    if (eq) {
      const ec = eq.edoiaCenter;
      const gy = this.map ? this.map.sampleHeight(ec.x, ec.z) : 0;
      const fogState = this.sampleFogState(fog, ec.x, ec.z);
      if (!this.sunmoShieldGroup) {
        this.sunmoShieldGroup = new THREE.Group();
        const domeGeo = new THREE.SphereGeometry(14.5, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
        const domeMat = new THREE.MeshBasicMaterial({
          color: 0x3ef2da,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        this.sunmoDomeMesh = new THREE.Mesh(domeGeo, domeMat);
        this.sunmoDomeMesh.renderOrder = 8;
        this.sunmoDomeMesh.raycast = NOOP_INDICATOR_RAYCAST;
        this.sunmoShieldGroup.add(this.sunmoDomeMesh);

        // Calligraphic turquoise-gold ground seal ring at dome perimeter
        const ringGeo = new THREE.RingGeometry(13.6, 14.9, 48);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x62ffe8,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        this.sunmoRingMesh = new THREE.Mesh(ringGeo, ringMat);
        this.sunmoRingMesh.position.y = 0.24;
        this.sunmoRingMesh.renderOrder = 7;
        this.sunmoRingMesh.raycast = NOOP_INDICATOR_RAYCAST;
        this.sunmoShieldGroup.add(this.sunmoRingMesh);

        // Sacred golden upper lotus halo floating at dome apex
        const haloGeo = new THREE.RingGeometry(2.6, 3.3, 32);
        haloGeo.rotateX(-Math.PI / 2);
        const haloMat = new THREE.MeshBasicMaterial({
          color: 0xffe47a,
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.y = 14.3;
        halo.raycast = NOOP_INDICATOR_RAYCAST;
        this.sunmoShieldGroup.add(halo);

        this.scene.add(this.sunmoShieldGroup);
      }

      const shieldVisible = fogState >= 1;
      this.sunmoShieldGroup.visible = shieldVisible;
      this.sunmoShieldGroup.position.set(ec.x, gy - 0.35, ec.z);
      if (shieldVisible && this.sunmoDomeMesh && this.sunmoRingMesh) {
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsedSeconds * 2.2);
        const dMat = this.sunmoDomeMesh.material as THREE.MeshBasicMaterial;
        dMat.opacity = snapshot.sunmoPeaceTimer > 0 ? 0.26 + pulse * 0.1 : 0.13 + pulse * 0.06;
        this.sunmoDomeMesh.rotation.y = this.elapsedSeconds * 0.14;
        this.sunmoRingMesh.rotation.y = -this.elapsedSeconds * 0.25;
      }

      // Edoia Quest Giver Beacon ('!' before quest, '?' when ready to turn in)
      const showEdoiaBeacon =
        fogState >= 1 && (eq.phase === 'inactive' || eq.phase === 'ready_turnin');
      this.setQuestBeacon(
        'edoia',
        showEdoiaBeacon,
        ec.x,
        gy + 6.4,
        ec.z,
        eq.phase === 'ready_turnin' ? '?' : '!',
        '#5effe4',
        'rgba(71, 240, 214, 0.45)',
      );
    }

    // 2. Samurai Quest Beacon above Samurai Homestead ('!' or '?') and Bandit Camp
    const sq = snapshot.samuraiQuest;
    if (sq) {
      const hs = sq.housePos;
      const hsY = this.map ? this.map.sampleHeight(hs.x, hs.z) : 0;
      const hsFog = this.sampleFogState(fog, hs.x, hs.z);
      const showSamuraiBeacon =
        hsFog >= 1 && (sq.phase === 'inactive' || sq.phase === 'rescued');
      this.setQuestBeacon(
        'samurai',
        showSamuraiBeacon,
        hs.x,
        hsY + 4.4,
        hs.z,
        sq.phase === 'rescued' ? '?' : '!',
        '#ffd95a',
        'rgba(255, 217, 90, 0.48)',
      );

      const bc = sq.campPos;
      const bcY = this.map ? this.map.sampleHeight(bc.x, bc.z) : 0;
      const bcFog = this.sampleFogState(fog, bc.x, bc.z);
      this.setQuestBeacon(
        'bandits',
        bcFog >= 1 && sq.phase === 'active',
        bc.x,
        bcY + 4.5,
        bc.z,
        '!',
        '#ff644a',
        'rgba(255, 89, 68, 0.45)',
      );
    }
  }

  private hideCavalryHorseMeshes(root: THREE.Object3D): void {
    const horseNames = new Set(['Cubo.002', 'Cubo.017', 'Cubo.003', 'Cubo.011', 'Cubo.054', 'Plano.006']);
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      const matList = Array.isArray(m.material) ? m.material : [m.material];
      const isHorseMat = matList.some((mat) => mat && mat.name.includes('Kiba_Horse'));
      if (horseNames.has(obj.name) || isHorseMat) {
        obj.visible = false;
        const out = obj.userData?.mangaOutline as THREE.Object3D | undefined;
        if (out) out.visible = false;
      }
    });
  }

  private hideCavalryRiderMeshes(root: THREE.Object3D): void {
    const riderNames = new Set(['Cav_Maedate', 'Cylinder.012', 'Cube.020', 'Cav_Sashimono', 'curved_dao', 'Cube.021']);
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      const matList = Array.isArray(m.material) ? m.material : [m.material];
      const isRiderMat = matList.some(
        (mat) =>
          mat &&
          (mat.name.includes('Kiba_Rider') ||
            mat.name.includes('BurnishedGold') ||
            mat.name.includes('Sashimono') ||
            mat.name.includes('DarkCedar')),
      );
      if (riderNames.has(obj.name) || isRiderMat) {
        obj.visible = false;
        const out = obj.userData?.mangaOutline as THREE.Object3D | undefined;
        if (out) out.visible = false;
      }
    });
  }

  private processRunawayHorseEvents(events: SimSnapshot['events']): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      // Quest 1 finale: Samurai & freed Wife mount a white horse and ride together off the map!
      if (ev.type === 'quest_samurai_depart') {
        const cloned = this.assetManager.cloneAnimatedModel(UNITS.cavalry.modelPath, 7);
        const group = new THREE.Group();
        const modelRoot = cloned.scene;
        modelRoot.scale.setScalar(UNITS.cavalry.scale * 1.06 * 0.82);

        // Paint the horse snow-white so the departing couple looks mythic and unmistakable
        modelRoot.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && mat.name.includes('Kiba_Horse') && 'color' in mat) {
              (mat as THREE.MeshStandardMaterial).color.setHex(0xf6f2e8);
            }
          }
        });

        // Seat the rescued Wife right behind the Samurai on the horse's croup!
        const wifeClone = this.assetManager.cloneAnimatedModel(UNITS.quest_wife.modelPath, 7);
        const wifeRoot = wifeClone.scene;
        wifeRoot.scale.setScalar(UNITS.quest_wife.scale * 0.92);
        wifeRoot.position.set(0, 1.08, -0.58);
        modelRoot.add(wifeRoot);

        // Ride outward toward nearest map border
        const dirLen = Math.hypot(ev.pos.x, ev.pos.z) || 1;
        const exitYaw = Math.atan2(ev.pos.x / dirLen, ev.pos.z / dirLen);
        modelRoot.rotation.y = exitYaw;
        group.add(modelRoot);

        const gy = this.map ? this.map.sampleHeight(ev.pos.x, ev.pos.z) : ev.pos.y;
        group.position.set(ev.pos.x, gy, ev.pos.z);
        this.unitsGroup.add(group);

        const mixer = new THREE.AnimationMixer(modelRoot);
        const runClip =
          cloned.animations.find((c) => /run/i.test(c.name)) ??
          cloned.animations.find((c) => /walk/i.test(c.name)) ??
          cloned.animations[0];
        if (runClip) {
          const act = mixer.clipAction(runClip);
          act.timeScale = 1.35;
          act.setLoop(THREE.LoopRepeat, Infinity);
          act.play();
        }

        const speed = 9.4;
        this.runawayHorses.push({
          group,
          mixer,
          x: ev.pos.x,
          z: ev.pos.z,
          vx: Math.sin(exitYaw) * speed,
          vz: Math.cos(exitYaw) * speed,
          yaw: exitYaw,
          age: 0,
          maxAge: 9.0,
          dustTimer: 0,
        });
        continue;
      }
      if (ev.type !== 'hero_devour_grab' || !ev.detail?.startsWith('cavalry:')) continue;
      const parts = ev.detail.split(':');
      const parsedTeam = Number.parseInt(parts[1] ?? '0', 10);
      const teamId: TeamId = (Number.isFinite(parsedTeam) && parsedTeam >= 0 && parsedTeam <= 7 ? parsedTeam : 0) as TeamId;
      const awayYaw = Number.parseFloat(parts[3] ?? '0') || 0;
      const cloned = this.assetManager.cloneAnimatedModel(UNITS.cavalry.modelPath, teamId);
      const group = new THREE.Group();
      const modelRoot = cloned.scene;
      modelRoot.scale.setScalar(UNITS.cavalry.scale * 0.82);
      // Hide ALL rider meshes so ONLY the frightened riderless horse bolts away!
      this.hideCavalryRiderMeshes(modelRoot);
      const runYaw = awayYaw + (Math.random() - 0.5) * 0.45;
      modelRoot.rotation.y = runYaw;
      group.add(modelRoot);

      const gy = this.map ? this.map.sampleHeight(ev.pos.x, ev.pos.z) : ev.pos.y;
      group.position.set(ev.pos.x, gy, ev.pos.z);
      this.unitsGroup.add(group);

      const mixer = new THREE.AnimationMixer(modelRoot);
      const runClip =
        cloned.animations.find((c) => /run/i.test(c.name)) ??
        cloned.animations.find((c) => /walk/i.test(c.name)) ??
        cloned.animations[0];
      if (runClip) {
        const act = mixer.clipAction(runClip);
        act.timeScale = 1.6;
        act.setLoop(THREE.LoopRepeat, Infinity);
        act.play();
      }

      const speed = 10.8;
      this.runawayHorses.push({
        group,
        mixer,
        x: ev.pos.x,
        z: ev.pos.z,
        vx: Math.sin(runYaw) * speed,
        vz: Math.cos(runYaw) * speed,
        yaw: runYaw,
        age: 0,
        maxAge: 3.6,
        dustTimer: 0,
      });
    }
  }

  private updateRunawayHorses(dt: number): void {
    for (let i = this.runawayHorses.length - 1; i >= 0; i--) {
      const rh = this.runawayHorses[i]!;
      rh.age += dt;
      if (rh.age >= rh.maxAge) {
        this.unitsGroup.remove(rh.group);
        rh.mixer.stopAllAction();
        rh.mixer.uncacheRoot(rh.mixer.getRoot());
        this.runawayHorses.splice(i, 1);
        continue;
      }
      rh.x += rh.vx * dt;
      rh.z += rh.vz * dt;
      const gy = this.map ? this.map.sampleHeight(rh.x, rh.z) : 0;
      rh.group.position.set(rh.x, gy, rh.z);
      rh.mixer.update(dt);
      // Gentle shrink-fade in final 0.55s far in the distance
      if (rh.age > rh.maxAge - 0.55) {
        const s = Math.max(0.05, (rh.maxAge - rh.age) / 0.55);
        rh.group.scale.setScalar(s);
      }
      rh.dustTimer += dt;
      if (rh.dustTimer >= 0.1) {
        rh.dustTimer = 0;
        this.vfx.spawnDustPuff(rh.x, gy, rh.z, rh.yaw);
      }
    }
  }
}

function angleDiff(a: number, b: number): number {
  let diff = ((a - b + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + angleDiff(b, a) * t;
}
