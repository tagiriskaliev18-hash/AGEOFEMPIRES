import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  BuildingEntity,
  LavaFissureEntity,
  ProjectileEntity,
  SimEvent,
  SimSnapshot,
  SolarSunEntity,
  TeamId,
  UnitEntity,
} from '../data/types.ts';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  gravity: number;
  drag: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spin: number;
  swirlCenterX: number;
  swirlCenterZ: number;
  swirlOmega: number;
  color: THREE.Color;
}

interface RingEffect {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  chevronMesh: THREE.Mesh;
  ensoMesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  ensoMat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  showChevron: boolean;
  isEnso: boolean;
  spinSpeed: number;
}

interface BoltEffect {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  inkMat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
}

interface SlashEffect {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  edgeMat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  sweepDir: number;
  startScale: number;
  endScale: number;
}

interface StarburstEffect {
  group: THREE.Group;
  flashMat: THREE.MeshBasicMaterial;
  inkMat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
}

type OnomatopoeiaKind =
  | 'slash'
  | 'boom'
  | 'don'
  | 'dokan'
  | 'bang'
  | 'bloom'
  | 'gale'
  | 'sunrise'
  | 'iaido'
  | 'charge'
  | 'clang'
  | 'poof'
  | 'kiai'
  | 'war_cry_roar'
  | 'kiai_ya'
  | 'kiai_ora'
  | 'zashu'
  | 'dosa'
  | 'chomp'
  | 'foxfire'
  | 'quake'
  | 'fissure'
  | 'terracotta'
  | 'devour'
  | 'stealth'
  | 'demon_legion'
  | 'oni'
  | 'honoo'
  | 'ryu'
  | 'taiyo'
  | 'solar_orbs'
  | 'solar_aegis'
  | 'eclipse_curse'
  | 'solar_zenith'
  | 'dragon_flight'
  | 'dragon_fireball'
  | 'arrow_hail'
  | 'dragon_split'
  | 'sunmo_peace'
  | 'quest_done'
  | 'shumon_raid'
  | 'demon_possess'
  | 'demon_possess_emerge'
  | 'demon_jorogumo_morph'
  | 'demon_jorogumo_impale'
  | 'demon_jorogumo_eat'
  | 'demon_ondeko_dance'
  | 'demon_ondeko_spin'
  | 'demon_suuiba_leap'
  | 'demon_suuiba_blood_nova';

interface PaperCloudSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  color: THREE.Color;
}

interface OfudaSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  phase: number;
  flutterFreq: number;
  swirlOmega: number;
  centerX: number;
  centerZ: number;
  color: THREE.Color;
}

interface OrigamiCraneSlot {
  active: boolean;
  centerX: number;
  centerZ: number;
  y: number;
  radius: number;
  angle: number;
  angularSpeed: number;
  climbSpeed: number;
  bankAngle: number;
  age: number;
  life: number;
  baseScale: number;
  phase: number;
  color: THREE.Color;
}

interface OnomatopoeiaSlot {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  active: boolean;
  age: number;
  life: number;
  baseWidth: number;
  baseHeight: number;
  vy: number;
}

interface EdoExplosionCardSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinZ: number;
  color: THREE.Color;
}

interface EdoFlameCardSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseWidth: number;
  baseHeight: number;
  phase: number;
  swayFreq: number;
  yawOffset: number;
  color: THREE.Color;
}

interface EdoBloodCardSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
  rotZ: number;
  yawOffset: number;
  gravity: number;
  color: THREE.Color;
}

interface EdoBloodDecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  baseScale: number;
}

interface EdoShoutRingSlot {
  group: THREE.Group;
  groundMesh: THREE.Mesh;
  airMesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  spinSpeed: number;
}

interface ProjectileVisual {
  id: number;
  kind: ProjectileEntity['kind'];
  root: THREE.Object3D;
  flameTip?: THREE.Mesh;
  trailTimer: number;
}

interface SoulDrainRibbon {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
  posArr: Float32Array;
  colArr: Float32Array;
}

interface SoulDrainSlot {
  group: THREE.Group;
  strandA: SoulDrainRibbon;
  strandB: SoulDrainRibbon;
  soulHead: THREE.Mesh;
  soulHeadMat: THREE.MeshBasicMaterial;
  soulVeil: THREE.Mesh;
  soulVeilMat: THREE.MeshBasicMaterial;
  beads: THREE.Mesh[];
  beadMats: THREE.MeshBasicMaterial[];
  floorSeal: THREE.Mesh;
  floorSealMat: THREE.MeshBasicMaterial;
  active: boolean;
  emitTimer: number;
}

interface FloatNumberSlot {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  active: boolean;
  age: number;
  life: number;
  vy: number;
  baseWidth: number;
  baseHeight: number;
}

interface ScorchDecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  scale: number;
}

interface CommandMarkerSlot {
  kind: 'move' | 'attack' | 'gather';
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  chevronMesh: THREE.Mesh;
  crosshairMesh: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  innerMat: THREE.MeshBasicMaterial;
  accentMat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
}

const MAX_PARTICLES = 1024;
const MAX_PAPER_CLOUDS = 160;
const MAX_OFUDA = 128;
const MAX_ORIGAMI_CRANES = 32;
const MAX_RINGS = 40;
const MAX_BOLTS = 8;
const MAX_SLASHES = 24;
const MAX_STARBURSTS = 12;
const MAX_ONOMATOPOEIA = 12;
const MAX_EXPLOSION_CARDS = 96;
const MAX_EDO_FLAMES = 200;
const MAX_EDO_BLOOD = 96;
const MAX_BLOOD_DECALS = 48;
const MAX_SHOUT_RINGS = 20;
const MAX_SOUL_DRAINS = 12;
const MAX_FLOAT_NUMBERS = 48;
const MAX_FLOAT_TEX_CACHE = 128;
const MAX_SCORCH_DECALS = 40;
const MAX_COMMAND_MARKERS = 16;
const SOUL_RIBBON_SEGMENTS = 28;
const SOUL_RIBBON_VERTS = (SOUL_RIBBON_SEGMENTS + 1) * 2;

function bakeVertexColor(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  geo.dispose();
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  const pos = nonIndexed.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (nonIndexed.attributes.uv) {
    nonIndexed.deleteAttribute('uv');
  }
  return nonIndexed;
}

function createEnsoTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;

  // Hand-painted tapered calligraphic ensō circle
  ctx.clearRect(0, 0, size, size);
  for (let pass = 0; pass < 3; pass++) {
    const steps = 72;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const a0 = -Math.PI * 0.85 + t * Math.PI * 1.92;
      const a1 = a0 + (Math.PI * 1.92) / steps + 0.02;
      const r = size * (0.37 + (pass - 1) * 0.012 + Math.sin(t * 7.0) * 0.006);
      const width = size * (0.065 * Math.sin(t * Math.PI) + 0.016) * (pass === 1 ? 1.0 : 0.55);
      ctx.strokeStyle = pass === 1 ? 'rgba(255, 245, 210, 0.96)' : 'rgba(255, 215, 110, 0.45)';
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


function buildJaggedLightningGeo(radius: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const segs = 9;
  const height = 24;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = (1 - t) * height;
    const jitter = i === 0 || i === segs ? 0 : 1.45 * Math.sin(i * 2.7 + 0.5);
    const jitterZ = i === 0 || i === segs ? 0 : 1.15 * Math.cos(i * 3.3);
    pts.push(new THREE.Vector3(jitter, y, jitterZ));
  }
  const segments: THREE.BufferGeometry[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const cyl = new THREE.CylinderGeometry(radius * 0.85, radius, len + 0.08, 5);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    cyl.applyQuaternion(quat);
    cyl.translate(mid.x, mid.y, mid.z);
    segments.push(cyl);
  }
  const merged = mergeGeometries(segments)!;
  for (const s of segments) s.dispose();
  return merged;
}

function buildCrescentSlashGeo(radius: number, width: number, arcRad: number): THREE.BufferGeometry {
  const segs = 18;
  const positions: number[] = [];
  const indices: number[] = [];
  const startA = -arcRad * 0.5;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = startA + t * arcRad;
    // Taper smoothly to razor-sharp calligraphy points at both ends
    const taper = Math.pow(Math.sin(t * Math.PI), 0.72);
    const rOut = radius + width * 0.5 * taper;
    const rIn = radius - width * 0.5 * taper;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    positions.push(cs * rIn, 0, sn * rIn);
    positions.push(cs * rOut, 0, sn * rOut);
    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildComicStarburstGeo(rayCount: number, innerR: number, outerR: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Two crossed spiky bursts (horizontal + tilted 58 deg) so spikes read boldly from isometric view
  const tilts = [0, 0.98];
  for (let tIdx = 0; tIdx < tilts.length; tIdx++) {
    const positions: number[] = [];
    const tilt = tilts[tIdx]!;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    for (let i = 0; i < rayCount; i++) {
      const a = (i / rayCount) * Math.PI * 2 + tIdx * 0.25;
      const tipR = i % 2 === 0 ? outerR : outerR * 0.62;
      const halfAngle = (Math.PI / rayCount) * 0.42;
      const lx0 = Math.cos(a - halfAngle) * innerR;
      const lz0 = Math.sin(a - halfAngle) * innerR;
      const lx1 = Math.cos(a + halfAngle) * innerR;
      const lz1 = Math.sin(a + halfAngle) * innerR;
      const tx = Math.cos(a) * tipR;
      const tz = Math.sin(a) * tipR;

      positions.push(
        lx0, -lz0 * sinT, lz0 * cosT,
        tx, -tz * sinT, tz * cosT,
        lx1, -lz1 * sinT, lz1 * cosT,
      );
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

function createOnomatopoeiaTexture(
  text: string,
  fillTop: string,
  fillBottom: string,
  burstColor: string,
  outlineInk: string,
): THREE.CanvasTexture {
  const w = 360;
  const h = 180;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const cx = w * 0.5;
  const cy = h * 0.5;

  // Torn textured washi parchment + jagged kabuki burst silhouette
  const buildBannerPath = (ox: number, oy: number): void => {
    ctx.beginPath();
    const spikes = 18;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const isOuter = i % 2 === 0;
      const jitter = Math.sin(i * 2.37 + text.length) * 0.06;
      const rx = (isOuter ? 0.44 + jitter : 0.30 + jitter * 0.5) * w;
      const ry = (isOuter ? 0.41 + jitter * 0.8 : 0.25 + jitter * 0.5) * h;
      const px = cx + ox + Math.cos(a) * rx;
      const py = cy + oy + Math.sin(a) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Subtle sumi-ink drop shadow behind paper cutout banner
  ctx.save();
  buildBannerPath(5, 6);
  ctx.fillStyle = 'rgba(12, 8, 14, 0.42)';
  ctx.fill();
  ctx.restore();

  // Main washi cutout body
  ctx.save();
  buildBannerPath(0, 0);
  ctx.fillStyle = burstColor;
  ctx.fill();
  ctx.clip();

  // Woodblock washi fiber texture lines
  ctx.strokeStyle = 'rgba(180, 152, 114, 0.28)';
  ctx.lineWidth = 1.5;
  for (let y = 14; y < h - 10; y += 9) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.quadraticCurveTo(cx, y + Math.sin(y * 0.4) * 3, w - 10, y + 1);
    ctx.stroke();
  }

  // Bold radial comic speed-lines inside the banner
  ctx.strokeStyle = 'rgba(14, 8, 22, 0.20)';
  ctx.lineWidth = 2.4;
  for (let r = 0; r < 24; r++) {
    const a = (r / 24) * Math.PI * 2 + 0.13;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 56, cy + Math.sin(a) * 28);
    ctx.lineTo(cx + Math.cos(a) * 175, cy + Math.sin(a) * 88);
    ctx.stroke();
  }

  // Scattered fude ink splatter dots on the parchment
  ctx.fillStyle = 'rgba(14, 8, 20, 0.30)';
  for (let d = 0; d < 10; d++) {
    const a = d * 1.9 + text.length * 0.7;
    const dist = 68 + (d % 4) * 16;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * dist * 1.35, cy + Math.sin(a) * dist * 0.55, 1.8 + (d % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Thick hand-brushed black sumi-ink outer border + crisp inner hairline
  ctx.save();
  buildBannerPath(0, 0);
  ctx.lineWidth = 8.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = outlineInk;
  ctx.stroke();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = 'rgba(255, 250, 232, 0.72)';
  ctx.stroke();
  ctx.restore();

  // Vivid crimson hanko seal stamp in the lower-right corner
  ctx.save();
  ctx.translate(cx + 96, cy + 32);
  ctx.rotate(0.08);
  ctx.fillStyle = '#ef241c';
  ctx.fillRect(-13, -13, 26, 26);
  ctx.strokeStyle = '#fff5e0';
  ctx.lineWidth = 2;
  ctx.strokeRect(-10, -10, 20, 20);
  ctx.beginPath();
  ctx.moveTo(-6, -3);
  ctx.lineTo(6, -3);
  ctx.moveTo(0, -7);
  ctx.lineTo(0, 7);
  ctx.moveTo(-5, 4);
  ctx.lineTo(5, 4);
  ctx.stroke();
  ctx.restore();

  // Dramatic bold brush-stroke kanji/katakana with heavy sumi halo & washi rim
  ctx.save();
  ctx.translate(cx - 4, cy);
  ctx.rotate(-0.07);
  const fontSize = text.length <= 2 ? 68 : text.length === 3 ? 58 : text.length === 4 ? 48 : 40;
  ctx.font = `900 ${fontSize}px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", "Noto Sans JP", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  ctx.lineWidth = 15;
  ctx.strokeStyle = outlineInk;
  ctx.strokeText(text, 3, 4);

  ctx.lineWidth = 9.5;
  ctx.strokeStyle = '#fffdf2';
  ctx.strokeText(text, 0, 0);

  const grad = ctx.createLinearGradient(0, -30, 0, 30);
  grad.addColorStop(0, fillTop);
  grad.addColorStop(1, fillBottom);
  ctx.fillStyle = grad;
  ctx.fillText(text, 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


function createEdoExplosionCardTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const buildJaggedBurst = (scale: number, seed: number): void => {
    ctx.beginPath();
    const spikes = 16;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const isTip = i % 2 === 0;
      const wave = Math.sin(i * 1.9 + seed) * 0.08 + Math.cos(i * 3.1) * 0.04;
      const r = size * scale * (isTip ? 0.44 + wave : 0.23 + wave * 0.45);
      const px = c + Math.cos(a) * r;
      const py = c + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Outer vermilion-crimson ukiyo-e paper cutout burst
  buildJaggedBurst(1.0, 0.4);
  const outerGrad = ctx.createRadialGradient(c, c, size * 0.08, c, c, size * 0.47);
  outerGrad.addColorStop(0, '#ff8e1c');
  outerGrad.addColorStop(0.55, '#e83d18');
  outerGrad.addColorStop(1, '#a81412');
  ctx.fillStyle = outerGrad;
  ctx.fill();

  // Clip woodblock paper grain & ink splatter dots inside outer shape
  ctx.save();
  buildJaggedBurst(1.0, 0.4);
  ctx.clip();

  // Subtle woodblock paper grain lines
  ctx.strokeStyle = 'rgba(255, 224, 168, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 18; y < size - 14; y += 11) {
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.quadraticCurveTo(c, y + Math.sin(y * 0.3) * 4, size - 8, y);
    ctx.stroke();
  }

  // Mid warm vermilion-gold jagged ring
  buildJaggedBurst(0.72, 1.3);
  const midGrad = ctx.createRadialGradient(c, c, 6, c, c, size * 0.32);
  midGrad.addColorStop(0, '#fff4cf');
  midGrad.addColorStop(0.55, '#ffbe38');
  midGrad.addColorStop(1, '#f26214');
  ctx.fillStyle = midGrad;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20, 10, 12, 0.72)';
  ctx.stroke();

  // Bright cream-washi core
  buildJaggedBurst(0.42, 2.2);
  ctx.fillStyle = '#fff8e2';
  ctx.fill();

  // Crisp comic ink splatter dots & radial fude accents
  ctx.fillStyle = '#120d10';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2;
    const dist = size * (0.28 + (i % 3) * 0.06);
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * dist, c + Math.sin(a) * dist, 2.2 + (i % 3) * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Thick hand-brushed black sumi-ink outer border (double pass for fude texture)
  buildJaggedBurst(1.0, 0.4);
  ctx.lineWidth = 9.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#120c10';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


function createEdoFlamePaperTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Sinuous Fudo Myo-o / Hokusai curling woodblock flame cutout silhouette
  const buildOuterFlame = (): void => {
    ctx.beginPath();
    ctx.moveTo(64, 178);
    ctx.bezierCurveTo(22, 174, 12, 134, 28, 102);
    ctx.bezierCurveTo(14, 82, 22, 54, 40, 44);
    ctx.bezierCurveTo(30, 68, 42, 76, 48, 56);
    ctx.bezierCurveTo(44, 34, 58, 16, 70, 8);
    ctx.bezierCurveTo(64, 32, 78, 42, 82, 62);
    ctx.bezierCurveTo(92, 46, 102, 48, 98, 72);
    ctx.bezierCurveTo(116, 86, 114, 126, 98, 148);
    ctx.bezierCurveTo(92, 168, 78, 178, 64, 178);
    ctx.closePath();
  };

  buildOuterFlame();
  const baseGrad = ctx.createLinearGradient(0, 178, 0, 10);
  baseGrad.addColorStop(0, '#a81410');
  baseGrad.addColorStop(0.45, '#ed4e14');
  baseGrad.addColorStop(0.82, '#ff9c24');
  baseGrad.addColorStop(1, '#ffe478');
  ctx.fillStyle = baseGrad;
  ctx.fill();

  ctx.save();
  buildOuterFlame();
  ctx.clip();

  // Inner curling amber-gold flame lick
  ctx.beginPath();
  ctx.moveTo(64, 172);
  ctx.bezierCurveTo(38, 164, 34, 128, 48, 102);
  ctx.bezierCurveTo(44, 82, 58, 58, 68, 36);
  ctx.bezierCurveTo(68, 62, 84, 78, 86, 106);
  ctx.bezierCurveTo(94, 136, 82, 168, 64, 172);
  ctx.closePath();
  const innerGrad = ctx.createLinearGradient(0, 170, 0, 36);
  innerGrad.addColorStop(0, '#ff7718');
  innerGrad.addColorStop(0.55, '#ffd044');
  innerGrad.addColorStop(1, '#fff6c4');
  ctx.fillStyle = innerGrad;
  ctx.fill();

  // Woodblock carved flame curl lines inside
  ctx.strokeStyle = 'rgba(22, 10, 12, 0.55)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, 146);
  ctx.bezierCurveTo(34, 122, 44, 96, 54, 78);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(82, 146);
  ctx.bezierCurveTo(96, 124, 90, 96, 78, 76);
  ctx.stroke();
  ctx.restore();

  // Bold hand-brushed dark sumi-ink outline
  buildOuterFlame();
  ctx.lineWidth = 6.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#140c10';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


function createEdoBloodSplashTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  // Authentic chanbara cinnabar-crimson + dark sumi-ink brush splatter (fude paint flicks)
  const drawFudeStreak = (ang: number, r0: number, r1: number, w0: number, color: string): void => {
    const cs = Math.cos(ang);
    const sn = Math.sin(ang);
    const px = -sn;
    const py = cs;
    ctx.beginPath();
    ctx.moveTo(c + cs * r0 + px * w0, c + sn * r0 + py * w0);
    ctx.quadraticCurveTo(
      c + cs * ((r0 + r1) * 0.55) + px * w0 * 0.45,
      c + sn * ((r0 + r1) * 0.55) + py * w0 * 0.45,
      c + cs * r1,
      c + sn * r1,
    );
    ctx.quadraticCurveTo(
      c + cs * ((r0 + r1) * 0.55) - px * w0 * 0.45,
      c + sn * ((r0 + r1) * 0.55) - py * w0 * 0.45,
      c + cs * r0 - px * w0,
      c + sn * r0 - py * w0,
    );
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  // Sumi-ink outer rim streaks first
  const streaks = [
    { a: -0.55, r0: 14, r1: 112, w: 12 },
    { a: -0.18, r0: 10, r1: 120, w: 16 },
    { a: 0.24, r0: 12, r1: 108, w: 13 },
    { a: 0.72, r0: 16, r1: 92, w: 10 },
    { a: -1.05, r0: 18, r1: 86, w: 9 },
    { a: 2.65, r0: 16, r1: 72, w: 11 },
    { a: -2.45, r0: 14, r1: 68, w: 9 },
  ];
  for (const s of streaks) {
    drawFudeStreak(s.a, s.r0, s.r1 + 6, s.w + 4, '#100a0e');
  }
  // Cinnabar-crimson core streaks inside
  for (let i = 0; i < streaks.length; i++) {
    const s = streaks[i]!;
    drawFudeStreak(s.a, s.r0, s.r1, s.w, i % 2 === 0 ? '#a81218' : '#7d0b10');
  }

  // Irregular central cinnabar-sumi brush blotch
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rad = 28 + Math.sin(i * 2.7) * 10 + Math.cos(i * 4.1) * 6;
    const px = c + Math.cos(a) * rad;
    const py = c + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#8f0f15';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#100a0e';
  ctx.stroke();

  // Sharp flying fude droplets with ink outlines
  const drops: Array<[number, number, number]> = [
    [0.05, 102, 7],
    [-0.42, 96, 6],
    [0.48, 88, 6.5],
    [-0.85, 76, 5],
    [1.15, 66, 4.5],
    [-1.45, 58, 4],
    [2.2, 62, 5],
    [-2.8, 55, 4],
    [0.12, 118, 4.5],
    [-0.25, 114, 4],
  ];
  for (const [a, d, rad] of drops) {
    const dx = c + Math.cos(a) * d;
    const dy = c + Math.sin(a) * d;
    ctx.beginPath();
    ctx.arc(dx, dy, rad + 2, 0, Math.PI * 2);
    ctx.fillStyle = '#100a0e';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(dx, dy, rad, 0, Math.PI * 2);
    ctx.fillStyle = '#bd1c1e';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


function createEdoBloodDecalTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const buildBlotch = (scale: number, seed: number): void => {
    ctx.beginPath();
    const pts = 24;
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const r =
        size *
        scale *
        (0.24 + Math.sin(i * 2.1 + seed) * 0.065 + Math.cos(i * 4.3 + seed) * 0.04);
      const px = c + Math.cos(a) * r;
      const py = c + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Sumi-ink feathered outer rim
  buildBlotch(1.06, 0.8);
  ctx.fillStyle = 'rgba(16, 10, 14, 0.82)';
  ctx.fill();

  // Deep cinnabar-crimson ink blotch
  buildBlotch(0.95, 0.8);
  const grad = ctx.createRadialGradient(c - 8, c - 6, 8, c, c, size * 0.34);
  grad.addColorStop(0, '#63080d');
  grad.addColorStop(0.65, '#8f1016');
  grad.addColorStop(1, '#3b090e');
  ctx.fillStyle = grad;
  ctx.fill();

  // Radiating brush-flicked ink & crimson droplets
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + Math.sin(i * 3.1) * 0.25;
    const dist = size * (0.31 + (i % 3) * 0.065);
    const rad = 3.5 + (i % 4) * 1.8;
    const dx = c + Math.cos(a) * dist;
    const dy = c + Math.sin(a) * dist;
    ctx.beginPath();
    ctx.ellipse(dx, dy, rad * 1.5, rad * 0.85, a, 0, Math.PI * 2);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(16, 10, 14, 0.88)' : 'rgba(148, 18, 22, 0.9)';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


function createEdoShoutRingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  // Broken hand-brushed sumi-ink & gold-vermilion shockwave ring
  for (let arc = 0; arc < 5; arc++) {
    const a0 = arc * ((Math.PI * 2) / 5) + 0.1;
    const a1 = a0 + 0.95;
    ctx.strokeStyle = '#100a0e';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c, c, size * 0.30, a0, a1);
    ctx.stroke();

    ctx.strokeStyle = arc % 2 === 0 ? '#ffe680' : '#ff6a28';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.30, a0 + 0.04, a1 - 0.04);
    ctx.stroke();
  }

  // Manga shuchu-sen (集中線) radial scream needles around ring
  const rays = 36;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    const px = -sn;
    const py = cs;
    const innerR = size * (i % 3 === 0 ? 0.19 : 0.24);
    const outerR = size * (i % 2 === 0 ? 0.48 : 0.40);
    const halfBase = i % 3 === 0 ? 4.5 : 2.6;

    ctx.beginPath();
    ctx.moveTo(c + cs * outerR + px * halfBase, c + sn * outerR + py * halfBase);
    ctx.lineTo(c + cs * innerR, c + sn * innerR);
    ctx.lineTo(c + cs * outerR - px * halfBase, c + sn * outerR - py * halfBase);
    ctx.closePath();

    if (i % 4 === 0) {
      ctx.fillStyle = '#fff5d0';
    } else if (i % 4 === 2) {
      ctx.fillStyle = '#e83b1c';
    } else {
      ctx.fillStyle = '#100a0e';
    }
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


function createPaperCloudTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Classic Japanese ukiyo-e / origami scalloped cloud cutout (雲)
  const buildCloudPath = (): void => {
    ctx.beginPath();
    ctx.moveTo(22, 86);
    ctx.bezierCurveTo(10, 84, 8, 64, 22, 58);
    ctx.bezierCurveTo(20, 40, 38, 30, 50, 38);
    ctx.bezierCurveTo(56, 20, 80, 20, 86, 38);
    ctx.bezierCurveTo(102, 32, 114, 46, 108, 60);
    ctx.bezierCurveTo(120, 68, 116, 86, 100, 88);
    ctx.bezierCurveTo(86, 94, 72, 92, 64, 90);
    ctx.bezierCurveTo(52, 95, 34, 93, 22, 86);
    ctx.closePath();
  };

  buildCloudPath();
  ctx.fillStyle = '#fbf3df';
  ctx.fill();

  // Woodblock paper fiber shading & soft crescent inner fold inside clipped silhouette
  ctx.save();
  buildCloudPath();
  ctx.clip();

  ctx.fillStyle = '#fffaf0';
  ctx.beginPath();
  ctx.arc(64, 46, 26, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(210, 192, 158, 0.45)';
  ctx.lineWidth = 2;
  for (let y = 26; y <= 92; y += 9) {
    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.quadraticCurveTo(64, y + (y % 2 === 0 ? 3 : -2), 114, y + 1);
    ctx.stroke();
  }

  // Subtle woodblock lower shade crescent
  ctx.fillStyle = 'rgba(218, 202, 172, 0.42)';
  ctx.beginPath();
  ctx.ellipse(64, 90, 52, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp bold sumi-e ink outline
  buildCloudPath();
  ctx.lineWidth = 6.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#141018';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


function createOfudaTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Warm ivory washi paper slip
  ctx.fillStyle = '#fcf5e2';
  ctx.fillRect(3, 3, w - 6, h - 6);

  // Subtle horizontal washi paper grain
  ctx.strokeStyle = 'rgba(220, 204, 174, 0.35)';
  ctx.lineWidth = 1;
  for (let y = 10; y < h - 8; y += 8) {
    ctx.beginPath();
    ctx.moveTo(6, y);
    ctx.lineTo(w - 6, y);
    ctx.stroke();
  }

  // Bold black sumi-e outer border
  ctx.strokeStyle = '#141018';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Vermilion red inner frame
  ctx.strokeStyle = '#d62e22';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Top sacred folded chevron mark
  ctx.strokeStyle = '#141018';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(16, 20);
  ctx.lineTo(32, 14);
  ctx.lineTo(48, 20);
  ctx.stroke();

  // Stylized crimson & sumi-e kanji brushwork down the center
  ctx.strokeStyle = '#181216';
  ctx.lineCap = 'round';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(32, 26);
  ctx.lineTo(32, 92);
  ctx.stroke();

  const strokes: Array<[number, number, number, number]> = [
    [20, 34, 44, 32],
    [22, 48, 42, 46],
    [18, 62, 46, 60],
    [24, 76, 40, 74],
    [20, 34, 20, 50],
    [44, 32, 44, 50],
  ];
  ctx.lineWidth = 3.2;
  for (const [x0, y0, x1, y1] of strokes) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Crimson hanko seal stamp at the lower center
  ctx.fillStyle = 'rgba(218, 38, 28, 0.9)';
  ctx.fillRect(22, 96, 20, 16);
  ctx.strokeStyle = '#fcf5e2';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(25, 99, 14, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


function createMitsudomoeSealTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // Subtle crimson-gold ritual aura glow
  const glow = ctx.createRadialGradient(c, c, 12, c, c, 122);
  glow.addColorStop(0, 'rgba(255, 212, 92, 0.34)');
  glow.addColorStop(0.55, 'rgba(224, 24, 62, 0.28)');
  glow.addColorStop(0.86, 'rgba(170, 12, 38, 0.14)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c, c, 122, 0, Math.PI * 2);
  ctx.fill();

  // Outer dark sumi-ink circle + luminous crimson & 24k gold rings
  ctx.strokeStyle = '#15060b';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(c, c, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#e01b3d';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.arc(c, c, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffd966';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(c, c, 102, 0, Math.PI * 2);
  ctx.stroke();

  // 12 ritual tick marks between outer and inner ring
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r0 = 84;
    const r1 = i % 3 === 0 ? 97 : 92;
    ctx.strokeStyle = i % 3 === 0 ? '#ffd966' : '#ff405c';
    ctx.lineWidth = i % 3 === 0 ? 3.2 : 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Inner seal framing ring
  ctx.strokeStyle = '#15060b';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.arc(c, c, 78, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffd966';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(c, c, 75, 0, Math.PI * 2);
  ctx.stroke();

  // Authentic Triple-Comma Mitsudomoe (三つ巴) swirling around center
  const headOrbit = 33;
  const headRadius = 21;
  const outerTailR = 64;
  const innerCurveR = 23;
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate((i * Math.PI * 2) / 3);

    const grad = ctx.createLinearGradient(0, -headOrbit - headRadius, 46, 34);
    grad.addColorStop(0, '#ffe480');
    grad.addColorStop(0.38, '#ff9838');
    grad.addColorStop(1, '#dc183a');

    // Construct comma silhouette: round head at (0, -headOrbit) sweeping clockwise
    ctx.beginPath();
    ctx.arc(0, -headOrbit, headRadius, Math.PI * 0.92, -Math.PI * 0.25, false);
    ctx.bezierCurveTo(
      outerTailR * 0.68,
      -outerTailR * 0.72,
      outerTailR * 0.94,
      -outerTailR * 0.08,
      outerTailR * 0.62,
      outerTailR * 0.56,
    );
    ctx.bezierCurveTo(
      outerTailR * 0.48,
      outerTailR * 0.14,
      innerCurveR * 1.15,
      -innerCurveR * 0.28,
      0,
      -headOrbit + headRadius * 0.85,
    );
    ctx.closePath();

    // Bold sumi-ink contour + luminous crimson-gold fill
    ctx.strokeStyle = '#14050a';
    ctx.lineWidth = 6.5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.fillStyle = grad;
    ctx.fill();

    // 24k gold inner crescent highlight inside the comma head
    ctx.fillStyle = 'rgba(255, 246, 200, 0.86)';
    ctx.beginPath();
    ctx.arc(-3, -headOrbit - 2, headRadius * 0.42, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Luminous center eye dot
  ctx.fillStyle = '#14050a';
  ctx.beginPath();
  ctx.arc(c, c, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd966';
  ctx.beginPath();
  ctx.arc(c, c, 4.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildSoulWispGeometry(radius: number, length: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 12, 10);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // t = 0 at tail tip, t = 1 at leading spirit head (+Z)
    const t = Math.max(0, Math.min(1, (z / radius + 1) * 0.5));
    const taper = Math.pow(t, 0.72) * (1.08 - 0.16 * t);
    const tailCurl = Math.sin((1 - t) * Math.PI * 1.35) * radius * 0.22 * (1 - t);
    pos.setXYZ(i, x * taper, y * taper + tailCurl, (t - 0.72) * length);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function makeTriGeo(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]], 3),
  );
  geo.computeVertexNormals();
  return geo;
}

function buildOrigamiCraneGeometry(): THREE.BufferGeometry {
  // Crisp ~20-triangle folded Origami Paper Crane (折り鶴) facing +Z
  const parts: THREE.BufferGeometry[] = [];

  // Folded diamond body (4 upper & lower crease facets)
  const nose: [number, number, number] = [0, 0.02, 0.22];
  const rump: [number, number, number] = [0, 0.02, -0.22];
  const topPeak: [number, number, number] = [0, 0.13, 0];
  const keel: [number, number, number] = [0, -0.09, 0];
  const leftSide: [number, number, number] = [-0.14, 0.03, 0];
  const rightSide: [number, number, number] = [0.14, 0.03, 0];

  // Upper body facets (#fff9ec)
  parts.push(bakeVertexColor(makeTriGeo(nose, topPeak, leftSide), 0xfff9ec));
  parts.push(bakeVertexColor(makeTriGeo(nose, rightSide, topPeak), 0xfff9ec));
  parts.push(bakeVertexColor(makeTriGeo(rump, leftSide, topPeak), 0xfff9ec));
  parts.push(bakeVertexColor(makeTriGeo(rump, topPeak, rightSide), 0xfff9ec));
  // Lower keel facets (#f5ebd4)
  parts.push(bakeVertexColor(makeTriGeo(nose, leftSide, keel), 0xf5ebd4));
  parts.push(bakeVertexColor(makeTriGeo(nose, keel, rightSide), 0xf5ebd4));
  parts.push(bakeVertexColor(makeTriGeo(rump, keel, leftSide), 0xf5ebd4));
  parts.push(bakeVertexColor(makeTriGeo(rump, rightSide, keel), 0xf5ebd4));

  // Swept-up angled origami wings (inner wing + crimson-gold wingtip accent)
  const lMidF: [number, number, number] = [-0.30, 0.14, 0.11];
  const lMidB: [number, number, number] = [-0.30, 0.13, -0.11];
  const lTip: [number, number, number] = [-0.52, 0.24, -0.04];
  parts.push(bakeVertexColor(makeTriGeo(leftSide, lMidF, lMidB), 0xfff2d6));
  parts.push(bakeVertexColor(makeTriGeo(leftSide, [0, 0.04, 0.12], lMidF), 0xfff2d6));
  parts.push(bakeVertexColor(makeTriGeo(lMidF, lTip, lMidB), 0xe63928));

  const rMidF: [number, number, number] = [0.30, 0.14, 0.11];
  const rMidB: [number, number, number] = [0.30, 0.13, -0.11];
  const rTip: [number, number, number] = [0.52, 0.24, -0.04];
  parts.push(bakeVertexColor(makeTriGeo(rightSide, rMidB, rMidF), 0xfff2d6));
  parts.push(bakeVertexColor(makeTriGeo(rightSide, rMidF, [0, 0.04, 0.12]), 0xfff2d6));
  parts.push(bakeVertexColor(makeTriGeo(rMidF, rMidB, rTip), 0xe63928));

  // Pointed folded neck & head/beak
  const neckTop: [number, number, number] = [0, 0.28, 0.34];
  const neckL: [number, number, number] = [-0.04, 0.03, 0.17];
  const neckR: [number, number, number] = [0.04, 0.03, 0.17];
  parts.push(bakeVertexColor(makeTriGeo(neckL, nose, neckTop), 0xfff9ec));
  parts.push(bakeVertexColor(makeTriGeo(neckR, neckTop, nose), 0xfff9ec));

  const beak: [number, number, number] = [0, 0.23, 0.45];
  const headCrown: [number, number, number] = [0, 0.32, 0.36];
  parts.push(bakeVertexColor(makeTriGeo(neckTop, headCrown, beak), 0xf5cc66));

  // Upturned folded tail
  const tailTip: [number, number, number] = [0, 0.26, -0.39];
  const tailL: [number, number, number] = [-0.04, 0.03, -0.17];
  const tailR: [number, number, number] = [0.04, 0.03, -0.17];
  parts.push(bakeVertexColor(makeTriGeo(tailL, tailTip, rump), 0xfff2d6));
  parts.push(bakeVertexColor(makeTriGeo(tailR, rump, tailTip), 0xfff2d6));

  const merged = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return merged;
}

function createFloatNumberTexture(text: string, colorHex: string): THREE.CanvasTexture {
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.52;
  const fontSize = text.length <= 4 ? 48 : text.length <= 6 ? 42 : 34;
  ctx.font = `900 ${fontSize}px "Rubik", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  // Drop shadow + heavy comic sumi-ink outline
  ctx.lineWidth = 11;
  ctx.strokeStyle = 'rgba(12, 8, 12, 0.96)';
  ctx.strokeText(text, cx + 2, cy + 3);
  ctx.strokeText(text, cx, cy);

  // Subtle washi rim highlight for crisp legibility against dark terrain
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = 'rgba(255, 250, 236, 0.85)';
  ctx.strokeText(text, cx, cy);

  ctx.fillStyle = colorHex;
  ctx.fillText(text, cx, cy);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createScorchTexture(variant: 0 | 1): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  if (variant === 0) {
    // Variant 0: Charred radial soot blast
    const baseGrad = ctx.createRadialGradient(c, c, 8, c, c, size * 0.46);
    baseGrad.addColorStop(0, 'rgba(14, 10, 12, 0.94)');
    baseGrad.addColorStop(0.38, 'rgba(28, 21, 19, 0.84)');
    baseGrad.addColorStop(0.72, 'rgba(44, 34, 28, 0.44)');
    baseGrad.addColorStop(1, 'rgba(20, 16, 14, 0)');
    ctx.fillStyle = baseGrad;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.46, 0, Math.PI * 2);
    ctx.fill();

    // Radial charred blast streaks
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + Math.sin(i * 2.3) * 0.14;
      const r0 = size * 0.08;
      const r1 = size * (0.34 + (i % 3) * 0.055);
      const w0 = 5 + (i % 3) * 2.5;
      const cs = Math.cos(a);
      const sn = Math.sin(a);
      const px = -sn;
      const py = cs;
      ctx.beginPath();
      ctx.moveTo(c + cs * r0 + px * w0, c + sn * r0 + py * w0);
      ctx.lineTo(c + cs * r1, c + sn * r1);
      ctx.lineTo(c + cs * r0 - px * w0, c + sn * r0 - py * w0);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? 'rgba(12, 9, 10, 0.72)' : 'rgba(42, 30, 24, 0.48)';
      ctx.fill();
    }

    // Scattered soot flecks
    ctx.fillStyle = 'rgba(15, 11, 12, 0.68)';
    for (let i = 0; i < 18; i++) {
      const a = i * 1.7 + 0.4;
      const dist = size * (0.24 + (i % 5) * 0.045);
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * dist, c + Math.sin(a) * dist, 1.8 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Variant 1: Cracked earth crater with dark comic sumi-e ink rim
    const outerGrad = ctx.createRadialGradient(c, c, 14, c, c, size * 0.46);
    outerGrad.addColorStop(0, 'rgba(12, 9, 10, 0.92)');
    outerGrad.addColorStop(0.55, 'rgba(34, 24, 20, 0.78)');
    outerGrad.addColorStop(0.84, 'rgba(46, 36, 30, 0.34)');
    outerGrad.addColorStop(1, 'rgba(20, 16, 14, 0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.46, 0, Math.PI * 2);
    ctx.fill();

    // Jagged crater rim path with bold sumi-e ink stroke
    const drawCraterRing = (radiusFrac: number, seed: number): void => {
      ctx.beginPath();
      const pts = 22;
      for (let i = 0; i < pts; i++) {
        const a = (i / pts) * Math.PI * 2;
        const r = size * radiusFrac * (0.9 + Math.sin(i * 2.9 + seed) * 0.12 + Math.cos(i * 4.7) * 0.07);
        const px = c + Math.cos(a) * r;
        const py = c + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };

    drawCraterRing(0.28, 0.6);
    ctx.fillStyle = 'rgba(14, 10, 12, 0.92)';
    ctx.fill();
    ctx.lineWidth = 6.5;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(8, 6, 8, 0.95)';
    ctx.stroke();

    // Radiating comic fracture cracks
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.18;
      const rStart = size * 0.19;
      const rMid = size * (0.31 + (i % 2) * 0.04);
      const rEnd = size * (0.41 + (i % 3) * 0.025);
      const bend = (i % 2 === 0 ? 1 : -1) * 0.12;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * rStart, c + Math.sin(a) * rStart);
      ctx.lineTo(c + Math.cos(a + bend) * rMid, c + Math.sin(a + bend) * rMid);
      ctx.lineTo(c + Math.cos(a - bend * 0.5) * rEnd, c + Math.sin(a - bend * 0.5) * rEnd);
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(10, 7, 9, 0.9)';
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(88, 68, 52, 0.55)';
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildCommandChevronGeo(): THREE.BufferGeometry {
  const head = new THREE.ConeGeometry(0.24, 0.36, 4);
  head.rotateX(Math.PI);
  head.rotateY(Math.PI / 4);
  head.translate(0, 0.18, 0);
  const stem = new THREE.BoxGeometry(0.11, 0.24, 0.11);
  stem.translate(0, 0.44, 0);
  const merged = mergeGeometries([head, stem])!;
  head.dispose();
  stem.dispose();
  return merged;
}

function buildCommandCrosshairGeo(): THREE.BufferGeometry {
  const barA = new THREE.BoxGeometry(1.18, 0.025, 0.14);
  barA.rotateY(Math.PI / 4);
  const barB = new THREE.BoxGeometry(1.18, 0.025, 0.14);
  barB.rotateY(-Math.PI / 4);
  const merged = mergeGeometries([barA, barB])!;
  barA.dispose();
  barB.dispose();
  return merged;
}

export class VfxSystem {
  public readonly group = new THREE.Group();

  private readonly particles: ParticleSlot[] = [];
  private readonly particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;

  private readonly paperClouds: PaperCloudSlot[] = [];
  private readonly paperCloudMesh: THREE.InstancedMesh;
  private readonly paperCloudTex: THREE.CanvasTexture;
  private paperCloudCursor = 0;

  private readonly ofudaSlots: OfudaSlot[] = [];
  private readonly ofudaMesh: THREE.InstancedMesh;
  private readonly ofudaTex: THREE.CanvasTexture;
  private ofudaCursor = 0;

  private readonly origamiCranes: OrigamiCraneSlot[] = [];
  private readonly origamiCraneMesh: THREE.InstancedMesh;
  private origamiCraneCursor = 0;

  private readonly rings: RingEffect[] = [];
  private ringCursor = 0;
  private readonly ensoTex: THREE.CanvasTexture;

  private readonly bolts: BoltEffect[] = [];
  private boltCursor = 0;
  private readonly boltCoreGeo: THREE.BufferGeometry;
  private readonly boltInkGeo: THREE.BufferGeometry;

  private readonly slashes: SlashEffect[] = [];
  private slashCursor = 0;
  private readonly slashCoreGeo: THREE.BufferGeometry;
  private readonly slashEdgeGeo: THREE.BufferGeometry;

  private readonly starbursts: StarburstEffect[] = [];
  private starburstCursor = 0;
  private readonly starburstFlashGeo: THREE.BufferGeometry;
  private readonly starburstInkGeo: THREE.BufferGeometry;

  private readonly onomatopoeiaPool: OnomatopoeiaSlot[] = [];
  private onomatopoeiaCursor = 0;
  private readonly onomatopoeiaTextures: Record<OnomatopoeiaKind, THREE.CanvasTexture>;
  private readonly onomatopoeiaCooldowns: Record<OnomatopoeiaKind, number> = {
    slash: 0,
    boom: 0,
    don: 0,
    dokan: 0,
    bang: 0,
    bloom: 0,
    gale: 0,
    sunrise: 0,
    iaido: 0,
    charge: 0,
    clang: 0,
    poof: 0,
    kiai: 0,
    war_cry_roar: 0,
    kiai_ya: 0,
    kiai_ora: 0,
    zashu: 0,
    dosa: 0,
    chomp: 0,
    foxfire: 0,
    quake: 0,
    fissure: 0,
    terracotta: 0,
    devour: 0,
    stealth: 0,
    demon_legion: 0,
    oni: 0,
    honoo: 0,
    ryu: 0,
    taiyo: 0,
    solar_orbs: 0,
    solar_aegis: 0,
    eclipse_curse: 0,
    solar_zenith: 0,
    dragon_flight: 0,
    dragon_fireball: 0,
    arrow_hail: 0,
    dragon_split: 0,
    sunmo_peace: 0,
    quest_done: 0,
    shumon_raid: 0,
    demon_possess: 0,
    demon_possess_emerge: 0,
    demon_jorogumo_morph: 0,
    demon_jorogumo_impale: 0,
    demon_jorogumo_eat: 0,
    demon_ondeko_dance: 0,
    demon_ondeko_spin: 0,
    demon_suuiba_leap: 0,
    demon_suuiba_blood_nova: 0,
  };
  private readonly onomatopoeiaKeys: OnomatopoeiaKind[];

  // Pillar 1: Edo Washi Paper-Cutout Explosions
  private readonly edoExplosionCards: EdoExplosionCardSlot[] = [];
  private readonly edoExplosionMesh: THREE.InstancedMesh;
  private readonly edoExplosionTex: THREE.CanvasTexture;
  private edoExplosionCursor = 0;

  // Pillar 2: Edo Woodblock Curled Paper Flames
  private readonly edoFlames: EdoFlameCardSlot[] = [];
  private readonly edoFlameMesh: THREE.InstancedMesh;
  private readonly edoFlameTex: THREE.CanvasTexture;
  private edoFlameCursor = 0;
  private lastCameraYaw = Math.PI * 0.25;

  // Pillar 3: Edo Chanbara Sumi-e Blood Splashes & Ground Ink Blotches
  private readonly edoBloodCards: EdoBloodCardSlot[] = [];
  private readonly edoBloodMesh: THREE.InstancedMesh;
  private readonly edoBloodTex: THREE.CanvasTexture;
  private edoBloodCursor = 0;

  private readonly edoBloodDecals: EdoBloodDecalSlot[] = [];
  private readonly edoBloodDecalTex: THREE.CanvasTexture;
  private readonly edoBloodDecalGeo: THREE.BufferGeometry;
  private edoBloodDecalCursor = 0;

  // Pillar 4: Comic Edo Shout Radial Shuchu-sen Speed-Line Shockwaves
  private readonly edoShoutRings: EdoShoutRingSlot[] = [];
  private readonly edoShoutRingTex: THREE.CanvasTexture;
  private readonly edoShoutGroundGeo: THREE.BufferGeometry;
  private readonly edoShoutAirGeo: THREE.BufferGeometry;
  private edoShoutRingCursor = 0;

  private meleeBloodCooldown = 0;
  private battleCryCooldown = 0;
  private fireAuraFlameCooldown = 0;
  private burnFlameCooldown = 0;

  private readonly projectiles = new Map<number, ProjectileVisual>();
  private readonly seenProjectileIds = new Set<number>();
  private readonly projectileGroup = new THREE.Group();

  private readonly lavaFissureVisuals = new Map<
    number,
    {
      group: THREE.Group;
      mesh: THREE.Mesh;
      mat: THREE.ShaderMaterial;
      emberTimer: number;
      startX: number;
      startZ: number;
      endX: number;
      endZ: number;
      age: number;
    }
  >();
  private readonly seenFissureIds = new Set<number>();
  private readonly fissureGroup = new THREE.Group();

  // Dzumamoto Ultimate [4]: 0-Freeze Stylized Ōkami Sun with Cartoon Sumi-e Rays & 10 Solar Incineration Beams!
  private readonly solarSunVisuals = new Map<
    number,
    {
      group: THREE.Group;
      coreMesh: THREE.Mesh;
      coreMat: THREE.ShaderMaterial;
      coronaMesh: THREE.Mesh;
      coronaMat: THREE.ShaderMaterial;
      raysGroup: THREE.Group;
      flareRingA: THREE.Mesh;
      groundGlow: THREE.Mesh;
      groundGlowMat: THREE.MeshBasicMaterial;
      particleTimer: number;
    }
  >();
  private readonly seenSolarSunIds = new Set<number>();
  private readonly solarSunGroup = new THREE.Group();
  private sharedSunCoreGeo: THREE.SphereGeometry | null = null;
  private sharedSunCoronaGeo: THREE.SphereGeometry | null = null;
  private sharedSunRayLongGeo: THREE.ConeGeometry | null = null;
  private sharedSunRayShortGeo: THREE.ConeGeometry | null = null;
  private sharedSunRingGeo: THREE.TorusGeometry | null = null;
  private sharedSunGroundGeo: THREE.CircleGeometry | null = null;
  private sharedSunRayFillMat: THREE.MeshBasicMaterial | null = null;
  private sharedSunRayInkMat: THREE.MeshBasicMaterial | null = null;
  private sharedSunFlareMat: THREE.MeshBasicMaterial | null = null;
  private sharedSunGroundMat: THREE.MeshBasicMaterial | null = null;

  private readonly solarBeams: Array<{
    group: THREE.Group;
    coreMat: THREE.MeshBasicMaterial;
    outerMat: THREE.MeshBasicMaterial;
    age: number;
    life: number;
  }> = [];
  private readonly solarBeamGroup = new THREE.Group();
  private readonly sharedBeamCoreGeo: THREE.CylinderGeometry;
  private readonly sharedBeamOuterGeo: THREE.CylinderGeometry;
  private readonly sharedBeamAdditiveMat: THREE.MeshBasicMaterial;

  // Shiro Skill [3]: Real 3D ballistic parabolic arrows launched from Shiro & nearby allied archers!
  private readonly arrowHailDrops: Array<{
    mesh: THREE.Group;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    arcHeight: number;
    delay: number;
    flightDur: number;
    age: number;
    impacted: boolean;
    launched: boolean;
  }> = [];
  private readonly arrowHailGroup = new THREE.Group();
  private sharedFireballCoreGeo: THREE.SphereGeometry | null = null;
  private sharedFireballShellGeo: THREE.IcosahedronGeometry | null = null;
  private sharedFireballRingGeo: THREE.TorusGeometry | null = null;
  private sharedFireballCoreMat: THREE.MeshBasicMaterial | null = null;
  private sharedFireballShellMat: THREE.MeshBasicMaterial | null = null;
  private sharedFireballRingMat: THREE.MeshBasicMaterial | null = null;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();

  // Ondeko Continuous Live 3D Soul-Siphon System (zero-allocation pre-allocated pool)
  private readonly soulDrains: SoulDrainSlot[] = [];
  private readonly soulDrainGroup = new THREE.Group();
  private readonly ondekoById = new Map<number, UnitEntity>();
  private readonly soulHeadGeo: THREE.BufferGeometry;
  private readonly soulVeilGeo: THREE.BufferGeometry;
  private readonly soulBeadGeo: THREE.BufferGeometry;
  private readonly mitsudomoeGeo: THREE.BufferGeometry;
  private readonly mitsudomoeTex: THREE.CanvasTexture;
  private soulDrainTime = 0;
  private readonly soulWispPos = new THREE.Vector3();
  private readonly soulWispLook = new THREE.Vector3();
  private readonly soulColorPale = new THREE.Color(0xe8ffff);
  private readonly soulColorCyan = new THREE.Color(0x8ffaff);
  private readonly soulColorViolet = new THREE.Color(0xc47cff);
  private readonly soulColorGold = new THREE.Color(0xffd25a);
  private readonly soulColorCrimson = new THREE.Color(0xff3850);

  private burnAccum = 0;
  private buildingFireCursor = 0;
  private vfxElapsedTime = 0;
  private localTeam: TeamId = 0;
  private readonly healFloatThrottle = new Map<string, number>();

  // Pooled Floating Economy & Crit/Heal Callouts
  private readonly floatNumberPool: FloatNumberSlot[] = [];
  private floatNumberCursor = 0;
  private readonly floatTexCache = new Map<string, THREE.CanvasTexture>();

  // Pooled Scorch & Crater Ground Decals
  private readonly scorchDecals: ScorchDecalSlot[] = [];
  private readonly scorchTextures: [THREE.CanvasTexture, THREE.CanvasTexture];
  private readonly scorchDecalGeo: THREE.BufferGeometry;
  private scorchDecalCursor = 0;
  private readonly scorchNormalVec = new THREE.Vector3();
  private readonly scorchUpVec = new THREE.Vector3(0, 1, 0);

  // Pooled Tactile Command Confirmation Markers (Move / Attack / Gather)
  private readonly commandMarkers: CommandMarkerSlot[] = [];
  private commandMarkerCursor = 0;
  private readonly cmdOuterRingGeo: THREE.BufferGeometry;
  private readonly cmdInnerRingGeo: THREE.BufferGeometry;
  private readonly cmdChevronGeo: THREE.BufferGeometry;
  private readonly cmdCrosshairGeo: THREE.BufferGeometry;

  private onCameraShake?: (intensity: number) => void;
  private getGroundHeight: (x: number, z: number) => number;

  // Shared merged Japanese projectile geometries/materials (1 draw call each, castShadow = false)
  private readonly arrowMergedGeo: THREE.BufferGeometry;
  private readonly arrowMergedMat: THREE.MeshStandardMaterial;
  private readonly flameTipGeo: THREE.BufferGeometry;
  private readonly flameTipMat: THREE.MeshBasicMaterial;

  private readonly shurikenMergedGeo: THREE.BufferGeometry;
  private readonly shurikenMat: THREE.MeshStandardMaterial;

  private readonly boulderGeo: THREE.BufferGeometry;
  private readonly boulderMat: THREE.MeshStandardMaterial;

  private readonly musketGeo: THREE.BufferGeometry;
  private readonly musketMat: THREE.MeshBasicMaterial;

  private readonly spiritCoreGeo: THREE.BufferGeometry;
  private readonly spiritCoreMat: THREE.MeshBasicMaterial;
  private readonly spiritHaloGeo: THREE.BufferGeometry;
  private readonly spiritHaloMat: THREE.MeshBasicMaterial;

  // 6 Bespoke Yokai Mythic Projectile Geometries & Materials
  private readonly oniRockCoreGeo: THREE.BufferGeometry;
  private readonly oniRockCoreMat: THREE.MeshStandardMaterial;
  private readonly oniRockLavaGeo: THREE.BufferGeometry;
  private readonly oniRockLavaMat: THREE.MeshBasicMaterial;

  private readonly tenguBladeEdgeGeo: THREE.BufferGeometry;
  private readonly tenguBladeEdgeMat: THREE.MeshBasicMaterial;
  private readonly tenguBladeInkGeo: THREE.BufferGeometry;
  private readonly tenguBladeInkMat: THREE.MeshBasicMaterial;

  private readonly tenguCycloneFunnelGeo: THREE.BufferGeometry;
  private readonly tenguCycloneFunnelMat: THREE.MeshBasicMaterial;
  private readonly tenguCycloneRingGeo: THREE.BufferGeometry;
  private readonly tenguCycloneRingMat: THREE.MeshBasicMaterial;
  private readonly tenguFeatherGeo: THREE.BufferGeometry;
  private readonly tenguFeatherMat: THREE.MeshBasicMaterial;

  private readonly kitsuneFlameCoreGeo: THREE.BufferGeometry;
  private readonly kitsuneFlameCoreMat: THREE.MeshBasicMaterial;
  private readonly kitsuneFlameOuterGeo: THREE.BufferGeometry;
  private readonly kitsuneFlameOuterMat: THREE.MeshBasicMaterial;

  private readonly kitsuneCurseCoreGeo: THREE.BufferGeometry;
  private readonly kitsuneCurseCoreMat: THREE.MeshBasicMaterial;
  private readonly kitsuneCurseHaloGeo: THREE.BufferGeometry;
  private readonly kitsuneCurseHaloMat: THREE.MeshBasicMaterial;
  private readonly kitsuneCurseOfudaGeo: THREE.BufferGeometry;

  private readonly kappaWaterCoreGeo: THREE.BufferGeometry;
  private readonly kappaWaterCoreMat: THREE.MeshStandardMaterial;
  private readonly kappaWaterRingGeo: THREE.BufferGeometry;
  private readonly kappaWaterRingMat: THREE.MeshBasicMaterial;

  // Cached Hunting Spear & Solar Orb Projectile Geometries & Materials
  private readonly spearShaftGeo: THREE.CylinderGeometry;
  private readonly spearShaftMat: THREE.MeshStandardMaterial;
  private readonly spearHeadGeo: THREE.ConeGeometry;
  private readonly spearHeadMat: THREE.MeshStandardMaterial;
  private readonly spearTasselGeo: THREE.CylinderGeometry;
  private readonly spearTasselMat: THREE.MeshBasicMaterial;
  private readonly solarOrbCoreGeo: THREE.SphereGeometry;
  private readonly solarOrbCoreMat: THREE.MeshBasicMaterial;
  private readonly solarOrbRayGeo: THREE.ConeGeometry;
  private readonly solarOrbRayMat: THREE.MeshBasicMaterial;

  // Shared Soul-Drain Base Materials (cloned once per pre-allocated pool slot)
  private readonly sharedSoulRibbonMat: THREE.MeshBasicMaterial;
  private readonly sharedSoulHeadMat: THREE.MeshBasicMaterial;
  private readonly sharedSoulVeilMat: THREE.MeshBasicMaterial;
  private readonly sharedSoulBeadMat: THREE.MeshBasicMaterial;
  private readonly sharedFloorSealMat: THREE.MeshBasicMaterial;

  constructor(
    getGroundHeight: (x: number, z: number) => number = () => 0,
    onCameraShake?: (intensity: number) => void,
  ) {
    this.getGroundHeight = getGroundHeight;
    this.onCameraShake = onCameraShake;

    // 1. Japanese Yumi Arrow (bamboo shaft + steel tip + white fletching)
    const shaft = new THREE.CylinderGeometry(0.02, 0.02, 0.92, 5);
    shaft.rotateX(Math.PI / 2);
    const tip = new THREE.ConeGeometry(0.052, 0.18, 5);
    tip.rotateX(Math.PI / 2);
    tip.translate(0, 0, 0.48);
    const fletchA = new THREE.PlaneGeometry(0.14, 0.22);
    fletchA.rotateY(Math.PI / 2);
    fletchA.translate(0, 0, -0.36);
    const fletchB = new THREE.PlaneGeometry(0.14, 0.22);
    fletchB.rotateY(Math.PI / 2);
    fletchB.rotateX(Math.PI / 2);
    fletchB.translate(0, 0, -0.36);

    this.arrowMergedGeo = mergeGeometries([
      bakeVertexColor(shaft, 0x9c6e38),
      bakeVertexColor(tip, 0xe2e8f0),
      bakeVertexColor(fletchA, 0xfaf5eb),
      bakeVertexColor(fletchB, 0xfaf5eb),
    ])!;
    this.arrowMergedMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.58,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    this.flameTipGeo = new THREE.ConeGeometry(0.11, 0.34, 6);
    this.flameTipGeo.rotateX(Math.PI / 2);
    this.flameTipGeo.translate(0, 0, 0.54);
    this.flameTipMat = new THREE.MeshBasicMaterial({
      color: 0xff8a1f,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 2. Shinobi 4-Pointed Spinning Silver Shuriken
    const bladeA = new THREE.BoxGeometry(0.56, 0.025, 0.11);
    const bladeB = new THREE.BoxGeometry(0.11, 0.025, 0.56);
    const hub = new THREE.CylinderGeometry(0.08, 0.08, 0.04, 6);
    this.shurikenMergedGeo = mergeGeometries([
      bakeVertexColor(bladeA, 0xdce4ee),
      bakeVertexColor(bladeB, 0xdce4ee),
      bakeVertexColor(hub, 0x262933),
    ])!;
    this.shurikenMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.26,
      metalness: 0.85,
      emissive: new THREE.Color(0x4a5568),
      emissiveIntensity: 0.35,
    });

    // 3. Flaming Oil/Stone Siege Boulder (Ozutsu)
    this.boulderGeo = new THREE.DodecahedronGeometry(0.42, 1);
    this.boulderMat = new THREE.MeshStandardMaterial({
      color: 0x3b3634,
      emissive: new THREE.Color(0xff5a12),
      emissiveIntensity: 1.55,
      roughness: 0.72,
    });

    // 4. Teppo Musket Ball bright flash streak
    this.musketGeo = new THREE.CylinderGeometry(0.032, 0.014, 1.45, 5);
    this.musketGeo.rotateX(Math.PI / 2);
    this.musketMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8 });

    // 5. Spirit Bolt (Golden-Pink Sakura Orb)
    this.spiritCoreGeo = new THREE.SphereGeometry(0.17, 8, 6);
    this.spiritCoreMat = new THREE.MeshBasicMaterial({ color: 0xffcce0 });
    this.spiritHaloGeo = new THREE.SphereGeometry(0.30, 8, 6);
    this.spiritHaloMat = new THREE.MeshBasicMaterial({
      color: 0xf7a84f,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 6. Oni Molten Magma Boulder (Obsidian crust + glowing crimson-orange lava fissure core)
    this.oniRockCoreGeo = new THREE.DodecahedronGeometry(0.54, 1);
    this.oniRockCoreMat = new THREE.MeshStandardMaterial({
      color: 0x241d1d,
      emissive: new THREE.Color(0xc92a14),
      emissiveIntensity: 0.95,
      roughness: 0.82,
    });
    this.oniRockLavaGeo = new THREE.OctahedronGeometry(0.62, 0);
    this.oniRockLavaMat = new THREE.MeshBasicMaterial({
      color: 0xff621a,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 7. Dai-Tengu Sweeping Wind-Blade Crescent (wide turquoise razor arc + sumi-e ink edge)
    this.tenguBladeEdgeGeo = buildCrescentSlashGeo(0.76, 0.34, Math.PI * 0.92);
    this.tenguBladeEdgeGeo.rotateY(-Math.PI / 2);
    this.tenguBladeEdgeMat = new THREE.MeshBasicMaterial({
      color: 0x7afff0,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.tenguBladeInkGeo = buildCrescentSlashGeo(0.84, 0.16, Math.PI * 0.96);
    this.tenguBladeInkGeo.rotateY(-Math.PI / 2);
    this.tenguBladeInkMat = new THREE.MeshBasicMaterial({
      color: 0x102832,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // 8. Dai-Tengu Cyclone Tornado (spinning jade funnel + swirling wind rings + crimson feathers)
    this.tenguCycloneFunnelGeo = new THREE.CylinderGeometry(0.88, 0.24, 1.85, 10, 1, true);
    this.tenguCycloneFunnelMat = new THREE.MeshBasicMaterial({
      color: 0xa6fff4,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.tenguCycloneRingGeo = new THREE.TorusGeometry(0.68, 0.06, 6, 16);
    this.tenguCycloneRingGeo.rotateX(Math.PI / 2);
    this.tenguCycloneRingMat = new THREE.MeshBasicMaterial({
      color: 0x1e8f8a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.tenguFeatherGeo = new THREE.PlaneGeometry(0.18, 0.46);
    this.tenguFeatherMat = new THREE.MeshBasicMaterial({
      color: 0xd92626,
      side: THREE.DoubleSide,
    });

    // 9. Kyubi-no-Kitsune Foxfire Orb (teardrop spiritual azure-violet ghost flame Hitodama)
    const flameHead = new THREE.SphereGeometry(0.22, 8, 6);
    const flameTail = new THREE.ConeGeometry(0.21, 0.68, 7);
    flameTail.rotateX(-Math.PI / 2);
    flameTail.translate(0, 0, -0.34);
    this.kitsuneFlameCoreGeo = mergeGeometries([
      bakeVertexColor(flameHead, 0xd4f6ff),
      bakeVertexColor(flameTail, 0x80d8ff),
    ])!;
    this.kitsuneFlameCoreMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
    });
    this.kitsuneFlameOuterGeo = new THREE.SphereGeometry(0.36, 8, 6);
    this.kitsuneFlameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xb04cff,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 10. Kyubi-no-Kitsune Cursed Ofuda Sphere (violet-gold spirit orb orbited by sacred paper seals)
    this.kitsuneCurseCoreGeo = new THREE.SphereGeometry(0.38, 10, 8);
    this.kitsuneCurseCoreMat = new THREE.MeshBasicMaterial({ color: 0xffd26e });
    this.kitsuneCurseHaloGeo = new THREE.SphereGeometry(0.62, 10, 8);
    this.kitsuneCurseHaloMat = new THREE.MeshBasicMaterial({
      color: 0x9933ff,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.kitsuneCurseOfudaGeo = new THREE.PlaneGeometry(0.22, 0.48);

    // 11. Kappa Sara Water Orb (glossy jade-turquoise river water sphere + orbiting foam ring)
    this.kappaWaterCoreGeo = new THREE.SphereGeometry(0.30, 10, 8);
    this.kappaWaterCoreMat = new THREE.MeshStandardMaterial({
      color: 0x1fc7a8,
      emissive: new THREE.Color(0x0f7872),
      emissiveIntensity: 0.75,
      roughness: 0.16,
      metalness: 0.12,
      transparent: true,
      opacity: 0.88,
    });
    this.kappaWaterRingGeo = new THREE.TorusGeometry(0.42, 0.055, 6, 16);
    this.kappaWaterRingMat = new THREE.MeshBasicMaterial({
      color: 0xc2fff6,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });

    // 12. Hunting Spear & Solar Orb Projectile Cached Geometries & Materials
    this.spearShaftGeo = new THREE.CylinderGeometry(0.028, 0.036, 1.55, 6);
    this.spearShaftGeo.rotateX(Math.PI * 0.5);
    this.spearShaftMat = new THREE.MeshStandardMaterial({ color: 0x7c5328, roughness: 0.78 });
    this.spearHeadGeo = new THREE.ConeGeometry(0.068, 0.34, 5);
    this.spearHeadGeo.rotateX(Math.PI * 0.5);
    this.spearHeadGeo.translate(0, 0, 0.90);
    this.spearHeadMat = new THREE.MeshStandardMaterial({
      color: 0xd0d6de,
      metalness: 0.72,
      roughness: 0.28,
    });
    this.spearTasselGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.12, 6);
    this.spearTasselGeo.rotateX(Math.PI * 0.5);
    this.spearTasselGeo.translate(0, 0, 0.66);
    this.spearTasselMat = new THREE.MeshBasicMaterial({ color: 0xd62d20 });

    this.solarOrbCoreGeo = new THREE.SphereGeometry(0.18, 10, 8);
    this.solarOrbCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe458 });
    this.solarOrbRayGeo = new THREE.ConeGeometry(0.055, 0.17, 4);
    this.solarOrbRayMat = new THREE.MeshBasicMaterial({ color: 0xff9814 });

    // 13. Shared Solar Beam Unit Cylinders & Additive Template Material
    this.sharedBeamCoreGeo = new THREE.CylinderGeometry(1.0, 1.4, 1.0, 8, 1, true);
    this.sharedBeamOuterGeo = new THREE.CylinderGeometry(1.0, 1.4, 1.0, 10, 1, true);
    this.sharedBeamAdditiveMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Instanced particle pool
    const pGeo = new THREE.DodecahedronGeometry(0.5, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.castShadow = false;
    this.particleMesh.receiveShadow = false;
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        sizeStart: 0.2,
        sizeEnd: 0,
        gravity: 0,
        drag: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spin: 0,
        swirlCenterX: 0,
        swirlCenterZ: 0,
        swirlOmega: 0,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.position.set(0, -500, 0);
      this.dummy.scale.set(0.0001, 0.0001, 0.0001);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.particleMesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.particleMesh);

    // 1. Cut-Paper Woodblock Smoke Clouds (雲) — 1 draw call InstancedMesh
    this.paperCloudTex = createPaperCloudTexture();
    const cloudGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const cloudMat = new THREE.MeshBasicMaterial({
      map: this.paperCloudTex,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
    });
    this.paperCloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, MAX_PAPER_CLOUDS);
    this.paperCloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.paperCloudMesh.castShadow = false;
    this.paperCloudMesh.receiveShadow = false;
    this.paperCloudMesh.frustumCulled = false;
    this.paperCloudMesh.renderOrder = 5;

    for (let i = 0; i < MAX_PAPER_CLOUDS; i++) {
      this.paperClouds.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        sizeStart: 0.4,
        sizeEnd: 1.0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spinX: 0,
        spinY: 0,
        spinZ: 0,
        color: new THREE.Color(0xfbf3df),
      });
      this.dummy.position.set(0, -500, 0);
      this.dummy.scale.set(0.0001, 0.0001, 0.0001);
      this.dummy.updateMatrix();
      this.paperCloudMesh.setMatrixAt(i, this.dummy.matrix);
      this.paperCloudMesh.setColorAt(i, this.tmpColor.setHex(0xfbf3df));
    }
    this.paperCloudMesh.instanceMatrix.needsUpdate = true;
    if (this.paperCloudMesh.instanceColor) {
      this.paperCloudMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.paperCloudMesh);

    // 2. Fluttering Ofuda Paper Talismans (御札) — 1 draw call InstancedMesh
    this.ofudaTex = createOfudaTexture();
    const ofudaGeo = new THREE.PlaneGeometry(0.24, 0.54);
    const ofudaMat = new THREE.MeshBasicMaterial({
      map: this.ofudaTex,
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.1,
      depthWrite: false,
    });
    this.ofudaMesh = new THREE.InstancedMesh(ofudaGeo, ofudaMat, MAX_OFUDA);
    this.ofudaMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ofudaMesh.castShadow = false;
    this.ofudaMesh.receiveShadow = false;
    this.ofudaMesh.frustumCulled = false;
    this.ofudaMesh.renderOrder = 9;

    for (let i = 0; i < MAX_OFUDA; i++) {
      this.ofudaSlots.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        baseScale: 1,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        phase: 0,
        flutterFreq: 7,
        swirlOmega: 0,
        centerX: 0,
        centerZ: 0,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.position.set(0, -500, 0);
      this.dummy.scale.set(0.0001, 0.0001, 0.0001);
      this.dummy.updateMatrix();
      this.ofudaMesh.setMatrixAt(i, this.dummy.matrix);
      this.ofudaMesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    this.ofudaMesh.instanceMatrix.needsUpdate = true;
    if (this.ofudaMesh.instanceColor) {
      this.ofudaMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.ofudaMesh);

    // 3. Ascending Origami Paper Cranes (折り鶴 Orizuru) — 1 draw call InstancedMesh
    const craneGeo = buildOrigamiCraneGeometry();
    const craneMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    this.origamiCraneMesh = new THREE.InstancedMesh(craneGeo, craneMat, MAX_ORIGAMI_CRANES);
    this.origamiCraneMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.origamiCraneMesh.castShadow = false;
    this.origamiCraneMesh.receiveShadow = false;
    this.origamiCraneMesh.frustumCulled = false;
    this.origamiCraneMesh.renderOrder = 10;

    for (let i = 0; i < MAX_ORIGAMI_CRANES; i++) {
      this.origamiCranes.push({
        active: false,
        centerX: 0,
        centerZ: 0,
        y: -100,
        radius: 1,
        angle: 0,
        angularSpeed: 1.5,
        climbSpeed: 1.8,
        bankAngle: 0.25,
        age: 0,
        life: 3,
        baseScale: 1,
        phase: 0,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.position.set(0, -500, 0);
      this.dummy.scale.set(0.0001, 0.0001, 0.0001);
      this.dummy.updateMatrix();
      this.origamiCraneMesh.setMatrixAt(i, this.dummy.matrix);
      this.origamiCraneMesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    this.origamiCraneMesh.instanceMatrix.needsUpdate = true;
    if (this.origamiCraneMesh.instanceColor) {
      this.origamiCraneMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.origamiCraneMesh);

    // Pooled ground rings / order chevrons / painted Ōkami ensō circles
    const ringGeo = new THREE.RingGeometry(0.62, 0.82, 28);
    ringGeo.rotateX(-Math.PI / 2);

    const chevGeo = new THREE.RingGeometry(0.28, 0.44, 4);
    chevGeo.rotateX(-Math.PI / 2);
    chevGeo.rotateY(Math.PI / 4);

    this.ensoTex = createEnsoTexture();
    const ensoGeo = new THREE.PlaneGeometry(2.2, 2.2);
    ensoGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38d968,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ensoMat = new THREE.MeshBasicMaterial({
        map: this.ensoTex,
        color: 0xffe066,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const ringMesh = new THREE.Mesh(ringGeo, mat);
      ringMesh.castShadow = false;
      const chevronMesh = new THREE.Mesh(chevGeo, mat);
      chevronMesh.position.y = 0.02;
      chevronMesh.castShadow = false;
      const ensoMesh = new THREE.Mesh(ensoGeo, ensoMat);
      ensoMesh.position.y = 0.03;
      ensoMesh.castShadow = false;
      ensoMesh.visible = false;

      const rg = new THREE.Group();
      rg.visible = false;
      rg.renderOrder = 4;
      rg.add(ringMesh, chevronMesh, ensoMesh);
      this.group.add(rg);

      this.rings.push({
        group: rg,
        ringMesh,
        chevronMesh,
        ensoMesh,
        mat,
        ensoMat,
        active: false,
        age: 0,
        life: 0.65,
        startScale: 0.4,
        endScale: 1.8,
        showChevron: true,
        isEnso: false,
        spinSpeed: 0,
      });
    }

    // Pooled jagged Sumi-e Lightning Bolts (for Celestial Brush Thunderstorm)
    this.boltCoreGeo = buildJaggedLightningGeo(0.22);
    this.boltInkGeo = buildJaggedLightningGeo(0.42);
    for (let i = 0; i < MAX_BOLTS; i++) {
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfff1a6,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const inkMat = new THREE.MeshBasicMaterial({
        color: 0x1e2c54,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.BackSide,
      });
      const coreMesh = new THREE.Mesh(this.boltCoreGeo, coreMat);
      const inkMesh = new THREE.Mesh(this.boltInkGeo, inkMat);
      coreMesh.castShadow = false;
      inkMesh.castShadow = false;
      const bg = new THREE.Group();
      bg.visible = false;
      bg.renderOrder = 6;
      bg.add(inkMesh, coreMesh);
      this.group.add(bg);

      this.bolts.push({
        group: bg,
        coreMat,
        inkMat,
        active: false,
        age: 0,
        life: 0.48,
      });
    }

    // Pooled Curved Tapered Sumi-e Ink Slash Arcs (斬)
    this.slashCoreGeo = buildCrescentSlashGeo(1.0, 0.34, Math.PI * 0.82);
    this.slashEdgeGeo = buildCrescentSlashGeo(1.12, 0.18, Math.PI * 0.78);
    for (let i = 0; i < MAX_SLASHES; i++) {
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0x0d0a12,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const edgeMat = new THREE.MeshBasicMaterial({
        color: 0xff3b3b,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const coreMesh = new THREE.Mesh(this.slashCoreGeo, coreMat);
      const edgeMesh = new THREE.Mesh(this.slashEdgeGeo, edgeMat);
      edgeMesh.position.y = 0.015;
      coreMesh.castShadow = false;
      edgeMesh.castShadow = false;
      const sg = new THREE.Group();
      sg.visible = false;
      sg.renderOrder = 7;
      sg.add(coreMesh, edgeMesh);
      this.group.add(sg);

      this.slashes.push({
        group: sg,
        coreMat,
        edgeMat,
        active: false,
        age: 0,
        life: 0.24,
        sweepDir: 1,
        startScale: 0.75,
        endScale: 1.45,
      });
    }

    // Pooled Spiky Comic Impact Starbursts
    this.starburstFlashGeo = buildComicStarburstGeo(12, 0.32, 1.45);
    this.starburstInkGeo = buildComicStarburstGeo(12, 0.42, 1.72);
    for (let i = 0; i < MAX_STARBURSTS; i++) {
      const inkMat = new THREE.MeshBasicMaterial({
        color: 0x0e0b10,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const flashMat = new THREE.MeshBasicMaterial({
        color: 0xffe46b,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const inkMesh = new THREE.Mesh(this.starburstInkGeo, inkMat);
      const flashMesh = new THREE.Mesh(this.starburstFlashGeo, flashMat);
      flashMesh.position.y = 0.02;
      inkMesh.castShadow = false;
      flashMesh.castShadow = false;
      const sbGroup = new THREE.Group();
      sbGroup.visible = false;
      sbGroup.renderOrder = 8;
      sbGroup.add(inkMesh, flashMesh);
      this.group.add(sbGroup);

      this.starbursts.push({
        group: sbGroup,
        flashMat,
        inkMat,
        active: false,
        age: 0,
        life: 0.26,
        startScale: 0.4,
        endScale: 1.8,
      });
    }

    // Pre-baked Floating Japanese Manga Onomatopoeia Stamps (効果音)
    this.onomatopoeiaTextures = {
      slash: createOnomatopoeiaTexture('ザン!!', '#ff3b52', '#e00e26', 'rgba(255, 246, 214, 0.98)', '#0d0814'),
      boom: createOnomatopoeiaTexture('ドゴォン!!', '#ffea38', '#ff3414', 'rgba(255, 244, 194, 0.98)', '#0d0814'),
      don: createOnomatopoeiaTexture('ドーン!!', '#ffef4d', '#f22c12', 'rgba(255, 245, 204, 0.98)', '#0d0814'),
      dokan: createOnomatopoeiaTexture('ドカン!!', '#ffe638', '#e61c10', 'rgba(255, 242, 192, 0.98)', '#0d0814'),
      bang: createOnomatopoeiaTexture('バン!!', '#fff86e', '#ff9f1a', 'rgba(255, 252, 228, 0.98)', '#0d0814'),
      bloom: createOnomatopoeiaTexture('パァァッ✿', '#ff82ba', '#ff2e82', 'rgba(255, 248, 232, 0.98)', '#220a1e'),
      gale: createOnomatopoeiaTexture('ゴォォッ!!', '#4effeb', '#0da89e', 'rgba(232, 255, 248, 0.98)', '#0a1e28'),
      sunrise: createOnomatopoeiaTexture('日輪!!', '#fffbe6', '#ff9e14', 'rgba(255, 248, 212, 0.99)', '#1c0c04'),
      iaido: createOnomatopoeiaTexture('斬!!', '#fff275', '#ff1212', 'rgba(255, 48, 36, 0.98)', '#0d0814'),
      charge: createOnomatopoeiaTexture('突撃!!', '#ffe680', '#e84214', 'rgba(255, 218, 92, 0.97)', '#0e0b10'),
      clang: createOnomatopoeiaTexture('カキン!!', '#ffffff', '#ffd24a', 'rgba(255, 248, 224, 0.96)', '#0e0b10'),
      poof: createOnomatopoeiaTexture('シュッ!!', '#e8f4ff', '#4a6499', 'rgba(252, 245, 228, 0.96)', '#121828'),
      kiai: createOnomatopoeiaTexture('気合!!', '#fff4b0', '#e07b16', 'rgba(255, 98, 48, 0.96)', '#0e0b10'),
      war_cry_roar: createOnomatopoeiaTexture('ウォォ!!', '#fff29e', '#e02d14', 'rgba(255, 234, 182, 0.97)', '#0e0b10'),
      kiai_ya: createOnomatopoeiaTexture('ヤァ!', '#fff4c2', '#e06018', 'rgba(255, 245, 214, 0.95)', '#120c10'),
      kiai_ora: createOnomatopoeiaTexture('オラ!', '#ffe888', '#d93818', 'rgba(255, 240, 200, 0.95)', '#120c10'),
      zashu: createOnomatopoeiaTexture('ザシュッ!', '#ff4d5a', '#9e0e1c', 'rgba(255, 238, 224, 0.96)', '#0e0a0e'),
      dosa: createOnomatopoeiaTexture('ドサッ!', '#f29c88', '#8c141c', 'rgba(252, 240, 224, 0.95)', '#100a0e'),
      chomp: createOnomatopoeiaTexture('ガブッ!!', '#6effd8', '#149e78', 'rgba(235, 255, 248, 0.96)', '#0c241d'),
      foxfire: createOnomatopoeiaTexture('妖火!!', '#d2a8ff', '#6a1ee0', 'rgba(255, 244, 226, 0.96)', '#1e0a36'),
      quake: createOnomatopoeiaTexture('轟!!', '#ff8c42', '#b81414', 'rgba(255, 232, 184, 0.97)', '#0e0b10'),
      fissure: createOnomatopoeiaTexture('裂焔!!', '#ffdf4d', '#e01616', 'rgba(255, 198, 92, 0.97)', '#12080a'),
      terracotta: createOnomatopoeiaTexture('陶軍!!', '#ffe28a', '#b85c24', 'rgba(248, 224, 178, 0.96)', '#1a0f08'),
      devour: createOnomatopoeiaTexture('喰!!', '#ff4d6d', '#9e0b22', 'rgba(255, 214, 186, 0.97)', '#12060a'),
      stealth: createOnomatopoeiaTexture('隠!!', '#b8d4ff', '#5832b8', 'rgba(224, 232, 255, 0.96)', '#0e0a22'),
      demon_legion: createOnomatopoeiaTexture('魔軍!!', '#ff4a1c', '#8c0808', 'rgba(255, 200, 150, 0.97)', '#120406'),
      oni: createOnomatopoeiaTexture('鬼!!', '#ff542e', '#8c0a0a', 'rgba(255, 214, 174, 0.97)', '#120406'),
      honoo: createOnomatopoeiaTexture('炎!!', '#ffe46d', '#e0280a', 'rgba(255, 232, 182, 0.97)', '#180804'),
      ryu: createOnomatopoeiaTexture('龍!!', '#6effd8', '#158f6a', 'rgba(226, 255, 244, 0.97)', '#081f18'),
      taiyo: createOnomatopoeiaTexture('太陽!!', '#ffffff', '#ff9212', 'rgba(255, 246, 192, 0.98)', '#1a0c02'),
      solar_orbs: createOnomatopoeiaTexture('光球!!', '#fff4a8', '#e8a214', 'rgba(255, 252, 224, 0.96)', '#1a1204'),
      solar_aegis: createOnomatopoeiaTexture('天盾!!', '#ffffff', '#f5b818', 'rgba(255, 244, 178, 0.96)', '#1c1406'),
      eclipse_curse: createOnomatopoeiaTexture('日蝕!!', '#d68cff', '#5c14a8', 'rgba(235, 218, 255, 0.96)', '#140622'),
      solar_zenith: createOnomatopoeiaTexture('天照!!', '#ffffff', '#ff9212', 'rgba(255, 245, 190, 0.98)', '#1a0c02'),
      dragon_flight: createOnomatopoeiaTexture('昇龍!!', '#6effd8', '#158f6a', 'rgba(224, 255, 245, 0.96)', '#081f18'),
      dragon_fireball: createOnomatopoeiaTexture('龍炎!!', '#ffe66d', '#e0280a', 'rgba(255, 224, 172, 0.98)', '#1a0604'),
      arrow_hail: createOnomatopoeiaTexture('矢雨!!', '#fff099', '#cc7a12', 'rgba(255, 245, 204, 0.96)', '#181006'),
      dragon_split: createOnomatopoeiaTexture('龍分離!!', '#5effc8', '#d99816', 'rgba(238, 255, 244, 0.98)', '#081c14'),
      sunmo_peace: createOnomatopoeiaTexture('孫母!!', '#72ffec', '#22b8a8', 'rgba(232, 255, 250, 0.96)', '#0a2422'),
      quest_done: createOnomatopoeiaTexture('達成!!', '#ffe678', '#d98a18', 'rgba(255, 248, 220, 0.96)', '#1c1206'),
      shumon_raid: createOnomatopoeiaTexture('襲来!!', '#ff6444', '#a81414', 'rgba(255, 224, 200, 0.97)', '#180606'),
      demon_possess: createOnomatopoeiaTexture('憑依!!', '#ff4888', '#8c10ff', 'rgba(28, 6, 36, 0.98)', '#0d0414'),
      demon_possess_emerge: createOnomatopoeiaTexture('悪霊!!', '#ff2e4c', '#7a0628', 'rgba(24, 4, 14, 0.98)', '#0d030a'),
      demon_jorogumo_morph: createOnomatopoeiaTexture('変身!!', '#ff4058', '#8a0818', 'rgba(28, 8, 12, 0.96)', '#0e0406'),
      demon_jorogumo_impale: createOnomatopoeiaTexture('貫!!', '#ff2e44', '#940814', 'rgba(255, 232, 224, 0.96)', '#120408'),
      demon_jorogumo_eat: createOnomatopoeiaTexture('ガブリ!!', '#ff3442', '#7a0612', 'rgba(255, 228, 220, 0.96)', '#140406'),
      demon_ondeko_dance: createOnomatopoeiaTexture('踊!!', '#ffe072', '#c91a38', 'rgba(255, 240, 210, 0.96)', '#1a060c'),
      demon_ondeko_spin: createOnomatopoeiaTexture('魂!!', '#ffd460', '#b81428', 'rgba(255, 236, 198, 0.96)', '#18060a'),
      demon_suuiba_leap: createOnomatopoeiaTexture('跳!!', '#ff4d58', '#8c0814', 'rgba(255, 226, 220, 0.96)', '#140406'),
      demon_suuiba_blood_nova: createOnomatopoeiaTexture('血!!', '#ff1e30', '#70040e', 'rgba(255, 220, 216, 0.97)', '#140305'),
    };
    this.onomatopoeiaKeys = Object.keys(this.onomatopoeiaCooldowns) as OnomatopoeiaKind[];
    for (let i = 0; i < MAX_ONOMATOPOEIA; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.onomatopoeiaTextures.slash,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 15;
      this.group.add(sprite);
      this.onomatopoeiaPool.push({
        sprite,
        mat,
        active: false,
        age: 0,
        life: 0.75,
        baseWidth: 3.4,
        baseHeight: 1.7,
        vy: 1.4,
      });
    }

    // Pillar 1 Pool: Edo Washi Paper-Cutout Explosion Cards (InstancedMesh)
    this.edoExplosionTex = createEdoExplosionCardTexture();
    const expGeo = new THREE.PlaneGeometry(1.4, 1.4);
    const expMat = new THREE.MeshBasicMaterial({
      map: this.edoExplosionTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
    });
    this.edoExplosionMesh = new THREE.InstancedMesh(expGeo, expMat, MAX_EXPLOSION_CARDS);
    this.edoExplosionMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.edoExplosionMesh.castShadow = false;
    this.edoExplosionMesh.receiveShadow = false;
    this.edoExplosionMesh.frustumCulled = false;
    this.edoExplosionMesh.renderOrder = 8;
    for (let i = 0; i < MAX_EXPLOSION_CARDS; i++) {
      this.edoExplosionCards.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.4,
        baseScale: 1,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spinZ: 0,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.position.set(0, -500, 0);
      this.dummy.scale.set(0.0001, 0.0001, 0.0001);
      this.dummy.updateMatrix();
      this.edoExplosionMesh.setMatrixAt(i, this.dummy.matrix);
      this.edoExplosionMesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    this.edoExplosionMesh.instanceMatrix.needsUpdate = true;
    if (this.edoExplosionMesh.instanceColor) this.edoExplosionMesh.instanceColor.needsUpdate = true;
    this.group.add(this.edoExplosionMesh);

    // Pillar 2 Pool: Edo Woodblock Curled Paper Flames (InstancedMesh, Y-axis billboarded)
    this.edoFlameTex = createEdoFlamePaperTexture();
    const flameGeo = new THREE.PlaneGeometry(0.82, 1.24);
    flameGeo.translate(0, 0.45, 0);
    const flameMat = new THREE.MeshBasicMaterial({
      map: this.edoFlameTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
    });
    this.edoFlameMesh = new THREE.InstancedMesh(flameGeo, flameMat, MAX_EDO_FLAMES);
    this.edoFlameMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.edoFlameMesh.castShadow = false;
    this.edoFlameMesh.receiveShadow = false;
    this.edoFlameMesh.frustumCulled = false;
    this.edoFlameMesh.renderOrder = 6;
    this.edoFlameMesh.onBeforeRender = (_renderer, _scene, camera) => {
      const e = camera.matrixWorld.elements;
      this.lastCameraYaw = Math.atan2(e[8] ?? 0, e[10] ?? 1);
    };
    for (let i = 0; i < MAX_EDO_FLAMES; i++) {
      this.edoFlames.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 1,
        vz: 0,
        age: 0,
        life: 0.6,
        baseWidth: 0.7,
        baseHeight: 0.9,
        phase: 0,
        swayFreq: 9,
        yawOffset: 0,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.position.set(0, -500, 0);
      this.dummy.scale.set(0.0001, 0.0001, 0.0001);
      this.dummy.updateMatrix();
      this.edoFlameMesh.setMatrixAt(i, this.dummy.matrix);
      this.edoFlameMesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    this.edoFlameMesh.instanceMatrix.needsUpdate = true;
    if (this.edoFlameMesh.instanceColor) this.edoFlameMesh.instanceColor.needsUpdate = true;
    this.group.add(this.edoFlameMesh);

    // Pillar 3 Pool A: Edo Chanbara Blood & Sumi-e Splash Cards (InstancedMesh)
    this.edoBloodTex = createEdoBloodSplashTexture();
    const bloodGeo = new THREE.PlaneGeometry(1.15, 1.15);
    const bloodMat = new THREE.MeshBasicMaterial({
      map: this.edoBloodTex,
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.edoBloodMesh = new THREE.InstancedMesh(bloodGeo, bloodMat, MAX_EDO_BLOOD);
    this.edoBloodMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.edoBloodMesh.castShadow = false;
    this.edoBloodMesh.receiveShadow = false;
    this.edoBloodMesh.frustumCulled = false;
    this.edoBloodMesh.renderOrder = 7;
    for (let i = 0; i < MAX_EDO_BLOOD; i++) {
      this.edoBloodCards.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.35,
        baseScale: 0.8,
        rotZ: 0,
        yawOffset: 0,
        gravity: 4.5,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.position.set(0, -500, 0);
      this.dummy.scale.set(0.0001, 0.0001, 0.0001);
      this.dummy.updateMatrix();
      this.edoBloodMesh.setMatrixAt(i, this.dummy.matrix);
      this.edoBloodMesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    this.edoBloodMesh.instanceMatrix.needsUpdate = true;
    if (this.edoBloodMesh.instanceColor) this.edoBloodMesh.instanceColor.needsUpdate = true;
    this.group.add(this.edoBloodMesh);

    // Pillar 3 Pool B: Edo Crimson-Sumi Ground Ink Blotch Decals (48 pooled ground meshes)
    this.edoBloodDecalTex = createEdoBloodDecalTexture();
    this.edoBloodDecalGeo = new THREE.PlaneGeometry(1.55, 1.55);
    this.edoBloodDecalGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_BLOOD_DECALS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.edoBloodDecalTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.edoBloodDecalGeo, mat);
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.edoBloodDecals.push({
        mesh,
        mat,
        active: false,
        age: 0,
        life: 2.6,
        baseScale: 1.0,
      });
    }

    // Pillar 4 Pool: Comic Edo Shout Radial Shuchu-sen Speed-Line Shockwaves
    this.edoShoutRingTex = createEdoShoutRingTexture();
    this.edoShoutGroundGeo = new THREE.PlaneGeometry(2.6, 2.6);
    this.edoShoutGroundGeo.rotateX(-Math.PI / 2);
    this.edoShoutAirGeo = new THREE.PlaneGeometry(2.5, 2.5);
    for (let i = 0; i < MAX_SHOUT_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.edoShoutRingTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const groundMesh = new THREE.Mesh(this.edoShoutGroundGeo, mat);
      groundMesh.castShadow = false;
      const airMesh = new THREE.Mesh(this.edoShoutAirGeo, mat);
      airMesh.position.y = 1.05;
      airMesh.castShadow = false;
      const sg = new THREE.Group();
      sg.visible = false;
      sg.renderOrder = 9;
      sg.add(groundMesh, airMesh);
      this.group.add(sg);
      this.edoShoutRings.push({
        group: sg,
        groundMesh,
        airMesh,
        mat,
        active: false,
        age: 0,
        life: 0.45,
        startScale: 0.45,
        endScale: 2.8,
        spinSpeed: 2.4,
      });
    }

    // Ondeko Live 3D Soul-Siphon Pool (twin braided ribbons + spectral wisp + 4 hitodama beads + Mitsudomoe seal)
    this.mitsudomoeTex = createMitsudomoeSealTexture();
    this.mitsudomoeGeo = new THREE.PlaneGeometry(2.15, 2.15);
    this.mitsudomoeGeo.rotateX(-Math.PI / 2);
    this.soulHeadGeo = buildSoulWispGeometry(0.17, 0.78);
    this.soulVeilGeo = buildSoulWispGeometry(0.28, 1.15);
    this.soulBeadGeo = new THREE.SphereGeometry(0.082, 8, 8);

    const ribbonIndices = new Uint16Array(SOUL_RIBBON_SEGMENTS * 6);
    for (let s = 0; s < SOUL_RIBBON_SEGMENTS; s++) {
      const base = s * 2;
      const idx = s * 6;
      ribbonIndices[idx] = base;
      ribbonIndices[idx + 1] = base + 1;
      ribbonIndices[idx + 2] = base + 2;
      ribbonIndices[idx + 3] = base + 1;
      ribbonIndices[idx + 4] = base + 3;
      ribbonIndices[idx + 5] = base + 2;
    }

    this.sharedSoulRibbonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.sharedSoulHeadMat = new THREE.MeshBasicMaterial({
      color: 0xb8ffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sharedSoulVeilMat = new THREE.MeshBasicMaterial({
      color: 0xc47cff,
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sharedSoulBeadMat = new THREE.MeshBasicMaterial({
      color: 0x9efcff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sharedFloorSealMat = new THREE.MeshBasicMaterial({
      map: this.mitsudomoeTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const createSoulRibbon = (): SoulDrainRibbon => {
      const posArr = new Float32Array(SOUL_RIBBON_VERTS * 3);
      const colArr = new Float32Array(SOUL_RIBBON_VERTS * 3);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(posArr, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      const colAttr = new THREE.BufferAttribute(colArr, 3);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('color', colAttr);
      geo.setIndex(new THREE.BufferAttribute(ribbonIndices, 1));
      const mat = this.sharedSoulRibbonMat.clone();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 10;
      return { mesh, geo, mat, posArr, colArr };
    };

    for (let i = 0; i < MAX_SOUL_DRAINS; i++) {
      const slotGroup = new THREE.Group();
      slotGroup.visible = false;

      const strandA = createSoulRibbon();
      const strandB = createSoulRibbon();

      const soulHeadMat = this.sharedSoulHeadMat.clone();
      const soulHead = new THREE.Mesh(this.soulHeadGeo, soulHeadMat);
      soulHead.castShadow = false;
      soulHead.frustumCulled = false;
      soulHead.renderOrder = 11;

      const soulVeilMat = this.sharedSoulVeilMat.clone();
      const soulVeil = new THREE.Mesh(this.soulVeilGeo, soulVeilMat);
      soulVeil.castShadow = false;
      soulVeil.frustumCulled = false;
      soulVeil.renderOrder = 10;

      const beads: THREE.Mesh[] = [];
      const beadMats: THREE.MeshBasicMaterial[] = [];
      for (let b = 0; b < 4; b++) {
        const bMat = this.sharedSoulBeadMat.clone();
        const bMesh = new THREE.Mesh(this.soulBeadGeo, bMat);
        bMesh.castShadow = false;
        bMesh.frustumCulled = false;
        bMesh.renderOrder = 11;
        beads.push(bMesh);
        beadMats.push(bMat);
        slotGroup.add(bMesh);
      }

      const floorSealMat = this.sharedFloorSealMat.clone();
      const floorSeal = new THREE.Mesh(this.mitsudomoeGeo, floorSealMat);
      floorSeal.castShadow = false;
      floorSeal.frustumCulled = false;
      floorSeal.renderOrder = 6;

      slotGroup.add(strandA.mesh, strandB.mesh, soulVeil, soulHead, floorSeal);
      this.soulDrainGroup.add(slotGroup);

      this.soulDrains.push({
        group: slotGroup,
        strandA,
        strandB,
        soulHead,
        soulHeadMat,
        soulVeil,
        soulVeilMat,
        beads,
        beadMats,
        floorSeal,
        floorSealMat,
        active: false,
        emitTimer: 0,
      });
    }

    // Pooled Floating Economy & Combat Callouts (48 Sprites)
    for (let i = 0; i < MAX_FLOAT_NUMBERS; i++) {
      const mat = new THREE.SpriteMaterial({
        map: null,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 16;
      this.group.add(sprite);
      this.floatNumberPool.push({
        sprite,
        mat,
        active: false,
        age: 0,
        life: 0.85,
        vy: 2.4,
        baseWidth: 2.0,
        baseHeight: 0.75,
      });
    }

    // Pooled Scorch & Crater Ground Decals (40 PlaneGeometry(1, 1) decals)
    this.scorchTextures = [createScorchTexture(0), createScorchTexture(1)];
    this.scorchDecalGeo = new THREE.PlaneGeometry(1, 1);
    this.scorchDecalGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SCORCH_DECALS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.scorchTextures[0],
        transparent: true,
        opacity: 0,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      const mesh = new THREE.Mesh(this.scorchDecalGeo, mat);
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.scorchDecals.push({
        mesh,
        mat,
        active: false,
        age: 0,
        life: 14.0,
        scale: 2.0,
      });
    }

    // Pooled Tactile Command Confirmation Markers (16 slots)
    this.cmdOuterRingGeo = new THREE.RingGeometry(0.68, 0.88, 32);
    this.cmdOuterRingGeo.rotateX(-Math.PI / 2);
    this.cmdInnerRingGeo = new THREE.RingGeometry(0.38, 0.54, 28);
    this.cmdInnerRingGeo.rotateX(-Math.PI / 2);
    this.cmdChevronGeo = buildCommandChevronGeo();
    this.cmdCrosshairGeo = buildCommandCrosshairGeo();
    for (let i = 0; i < MAX_COMMAND_MARKERS; i++) {
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x38e26d,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0x38e26d,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const accentMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const outerRing = new THREE.Mesh(this.cmdOuterRingGeo, outerMat);
      outerRing.castShadow = false;
      const innerRing = new THREE.Mesh(this.cmdInnerRingGeo, innerMat);
      innerRing.castShadow = false;
      const chevronMesh = new THREE.Mesh(this.cmdChevronGeo, accentMat);
      chevronMesh.castShadow = false;
      const crosshairMesh = new THREE.Mesh(this.cmdCrosshairGeo, accentMat);
      crosshairMesh.castShadow = false;

      const cg = new THREE.Group();
      cg.visible = false;
      cg.renderOrder = 5;
      cg.add(outerRing, innerRing, chevronMesh, crosshairMesh);
      this.group.add(cg);

      this.commandMarkers.push({
        kind: 'move',
        group: cg,
        outerRing,
        innerRing,
        chevronMesh,
        crosshairMesh,
        outerMat,
        innerMat,
        accentMat,
        active: false,
        age: 0,
        life: 0.56,
      });
    }

    this.group.add(this.projectileGroup);
    this.group.add(this.fissureGroup);
    this.group.add(this.solarSunGroup);
    this.group.add(this.solarBeamGroup);
    this.group.add(this.arrowHailGroup);
    this.group.add(this.soulDrainGroup);
  }

  public setLocalTeam(team: TeamId): void {
    this.localTeam = team;
  }

  public setGroundHeightSampler(fn: (x: number, z: number) => number): void {
    this.getGroundHeight = fn;
  }

  public setShakeCallback(fn: (intensity: number) => void): void {
    this.onCameraShake = fn;
  }

  public spawnMoveMarker(x: number, y: number, z: number): void {
    const slot = this.commandMarkers[this.commandMarkerCursor]!;
    this.commandMarkerCursor = (this.commandMarkerCursor + 1) % MAX_COMMAND_MARKERS;

    slot.kind = 'move';
    slot.active = true;
    slot.age = 0;
    slot.life = 0.56;
    slot.outerMat.color.setHex(0x38e26d);
    slot.innerMat.color.setHex(0x9effbc);
    slot.accentMat.color.setHex(0x38e26d);
    slot.outerMat.opacity = 0.95;
    slot.innerMat.opacity = 0.9;
    slot.accentMat.opacity = 0.98;
    slot.outerRing.visible = true;
    slot.outerRing.position.set(0, 0, 0);
    slot.outerRing.scale.setScalar(1.45);
    slot.innerRing.visible = true;
    slot.innerRing.position.set(0, 0.015, 0);
    slot.innerRing.scale.setScalar(0.95);
    slot.chevronMesh.visible = true;
    slot.chevronMesh.position.set(0, 0.92, 0);
    slot.chevronMesh.rotation.set(0, 0, 0);
    slot.chevronMesh.scale.setScalar(1.0);
    slot.crosshairMesh.visible = false;
    slot.group.position.set(x, y + 0.08, z);
    slot.group.rotation.set(0, 0, 0);
    slot.group.visible = true;
  }

  public spawnAttackMarker(x: number, y: number, z: number): void {
    const slot = this.commandMarkers[this.commandMarkerCursor]!;
    this.commandMarkerCursor = (this.commandMarkerCursor + 1) % MAX_COMMAND_MARKERS;

    slot.kind = 'attack';
    slot.active = true;
    slot.age = 0;
    slot.life = 0.62;
    slot.outerMat.color.setHex(0xff3636);
    slot.innerMat.color.setHex(0xff9a88);
    slot.accentMat.color.setHex(0xff3636);
    slot.outerMat.opacity = 0.96;
    slot.innerMat.opacity = 0.92;
    slot.accentMat.opacity = 0.98;
    slot.outerRing.visible = true;
    slot.outerRing.position.set(0, 0, 0);
    slot.outerRing.scale.setScalar(0.38);
    slot.innerRing.visible = true;
    slot.innerRing.position.set(0, 0.015, 0);
    slot.innerRing.scale.setScalar(0.24);
    slot.chevronMesh.visible = false;
    slot.crosshairMesh.visible = true;
    slot.crosshairMesh.position.set(0, 0.05, 0);
    slot.crosshairMesh.rotation.set(0, 0, 0);
    slot.crosshairMesh.scale.setScalar(1.38);
    slot.group.position.set(x, y + 0.08, z);
    slot.group.rotation.set(0, 0, 0);
    slot.group.visible = true;
  }

  public spawnGatherMarker(x: number, y: number, z: number): void {
    const slot = this.commandMarkers[this.commandMarkerCursor]!;
    this.commandMarkerCursor = (this.commandMarkerCursor + 1) % MAX_COMMAND_MARKERS;

    slot.kind = 'gather';
    slot.active = true;
    slot.age = 0;
    slot.life = 0.64;
    slot.outerMat.color.setHex(0xffd24a);
    slot.innerMat.color.setHex(0xfff1a8);
    slot.accentMat.color.setHex(0xffd24a);
    slot.outerMat.opacity = 0.96;
    slot.innerMat.opacity = 0.95;
    slot.accentMat.opacity = 0;
    slot.outerRing.visible = true;
    slot.outerRing.position.set(0, 0, 0);
    slot.outerRing.scale.setScalar(0.40);
    slot.innerRing.visible = true;
    slot.innerRing.position.set(0, 0.04, 0);
    slot.innerRing.scale.setScalar(0.24);
    slot.chevronMesh.visible = false;
    slot.crosshairMesh.visible = false;
    slot.group.position.set(x, y + 0.08, z);
    slot.group.rotation.set(0, 0, 0);
    slot.group.visible = true;
  }

  private getOrCreateFloatTexture(text: string, colorHex: string): THREE.CanvasTexture {
    const key = `${text}|${colorHex}`;
    const existing = this.floatTexCache.get(key);
    if (existing) {
      this.floatTexCache.delete(key);
      this.floatTexCache.set(key, existing);
      return existing;
    }

    if (this.floatTexCache.size >= MAX_FLOAT_TEX_CACHE) {
      let evictKey: string | undefined;
      for (const [k, candidateTex] of this.floatTexCache) {
        let inUse = false;
        for (let i = 0; i < MAX_FLOAT_NUMBERS; i++) {
          const slot = this.floatNumberPool[i]!;
          if (slot.active && slot.mat.map === candidateTex) {
            inUse = true;
            break;
          }
        }
        if (!inUse) {
          evictKey = k;
          break;
        }
      }
      if (evictKey === undefined) {
        evictKey = this.floatTexCache.keys().next().value;
      }
      if (evictKey !== undefined) {
        const oldTex = this.floatTexCache.get(evictKey);
        this.floatTexCache.delete(evictKey);
        oldTex?.dispose();
      }
    }

    const tex = createFloatNumberTexture(text, colorHex);
    this.floatTexCache.set(key, tex);
    return tex;
  }

  public spawnFloatingNumber(
    x: number,
    y: number,
    z: number,
    text: string,
    colorHex: string,
    scale = 1.0,
  ): void {
    if (!text) return;
    const slot = this.floatNumberPool[this.floatNumberCursor]!;
    this.floatNumberCursor = (this.floatNumberCursor + 1) % MAX_FLOAT_NUMBERS;

    const tex = this.getOrCreateFloatTexture(text, colorHex);
    const hadMap = slot.mat.map !== null;
    slot.mat.map = tex;
    if (!hadMap) {
      slot.mat.needsUpdate = true;
    }

    slot.active = true;
    slot.age = 0;
    slot.life = 0.85;
    slot.vy = 2.4;
    slot.baseWidth = 2.15 * scale;
    slot.baseHeight = 0.806 * scale;
    slot.mat.opacity = 1.0;
    slot.sprite.position.set(
      x + (Math.random() - 0.5) * 0.42,
      y,
      z + (Math.random() - 0.5) * 0.42,
    );
    slot.sprite.scale.set(slot.baseWidth * 0.05, slot.baseHeight * 0.05, 1);
    slot.sprite.visible = true;
  }

  public spawnScorchDecal(x: number, z: number, radius: number, variant?: 0 | 1): void {
    const slot = this.scorchDecals[this.scorchDecalCursor]!;
    this.scorchDecalCursor = (this.scorchDecalCursor + 1) % MAX_SCORCH_DECALS;

    const chosenVariant: 0 | 1 = variant ?? (Math.random() < 0.5 ? 0 : 1);
    slot.mat.map = this.scorchTextures[chosenVariant];
    slot.mat.opacity = 0.85;

    const gy = this.getGroundHeight(x, z);
    const d = 0.6;
    const hL = this.getGroundHeight(x - d, z);
    const hR = this.getGroundHeight(x + d, z);
    const hB = this.getGroundHeight(x, z - d);
    const hF = this.getGroundHeight(x, z + d);
    this.scorchNormalVec.set(hL - hR, 2 * d, hB - hF).normalize();

    slot.active = true;
    slot.age = 0;
    slot.life = 14.0;
    slot.scale = Math.max(0.8, radius * 2.0);

    slot.mesh.position.set(x, gy + 0.045, z);
    slot.mesh.quaternion.setFromUnitVectors(this.scorchUpVec, this.scorchNormalVec);
    slot.mesh.rotateY(Math.random() * Math.PI * 2);
    slot.mesh.scale.setScalar(slot.scale);
    slot.mesh.visible = true;
  }

  public spawnChimneySmoke(x: number, y: number, z: number): void {
    this.spawnParticle(
      x + (Math.random() - 0.5) * 0.25,
      y,
      z + (Math.random() - 0.5) * 0.25,
      0.22 + (Math.random() - 0.5) * 0.25,
      1.15 + Math.random() * 0.45,
      0.15 + (Math.random() - 0.5) * 0.25,
      2.2 + Math.random() * 0.7,
      0.20,
      0.74,
      -0.18,
      0.45,
      0xc7bfb2,
    );
  }

  public spawnDustPuff(x: number, y: number, z: number, yaw: number): void {
    const backX = -Math.sin(yaw);
    const backZ = -Math.cos(yaw);
    this.spawnPaperCloud(
      x + backX * 0.55 + (Math.random() - 0.5) * 0.35,
      y + 0.22,
      z + backZ * 0.55 + (Math.random() - 0.5) * 0.35,
      backX * 0.7 + (Math.random() - 0.5) * 0.4,
      0.45 + Math.random() * 0.45,
      backZ * 0.7 + (Math.random() - 0.5) * 0.4,
      0.55 + Math.random() * 0.2,
      0.34,
      0.76,
      0xf4ead3,
    );
  }

  public spawnSakuraSparkle(x: number, y: number, z: number): void {
    const isPetal = Math.random() > 0.35;
    this.spawnParticle(
      x + (Math.random() - 0.5) * 0.9,
      y + 0.35 + Math.random() * 0.5,
      z + (Math.random() - 0.5) * 0.9,
      (Math.random() - 0.5) * 0.8,
      0.85 + Math.random() * 0.75,
      (Math.random() - 0.5) * 0.8,
      0.85 + Math.random() * 0.5,
      isPetal ? 0.16 : 0.12,
      0.02,
      -0.12,
      1.1,
      isPetal ? 0xffbdd2 : 0xffe484,
    );
  }

  public spawnHeroFireAura(x: number, y: number, z: number, scale = 1.0): void {
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = (0.35 + Math.random() * 0.65) * scale;
      this.spawnParticle(
        x + Math.cos(a) * r,
        y + 0.25 + Math.random() * 0.9 * scale,
        z + Math.sin(a) * r,
        (Math.random() - 0.5) * 0.6,
        1.55 + Math.random() * 1.15,
        (Math.random() - 0.5) * 0.6,
        0.55 + Math.random() * 0.35,
        0.22 * scale,
        0.02,
        -0.35,
        0.9,
        i === 0 ? 0xff4214 : i === 1 ? 0xff9d24 : 0xffe46b,
      );
    }
    if (this.fireAuraFlameCooldown <= 0) {
      this.fireAuraFlameCooldown = 0.09;
      const a = Math.random() * Math.PI * 2;
      const r = 0.3 * scale;
      this.spawnEdoFirePlume(x + Math.cos(a) * r, y + 0.2, z + Math.sin(a) * r, 0.72 * scale, 0xffffff, false);
    }
  }

  public spawnUnitStatusFx(
    kind: 'grapple' | 'stun' | 'burn' | 'slow' | 'venom' | 'possess' | 'blood',
    x: number,
    y: number,
    z: number,
  ): void {
    if (kind === 'venom') {
      for (let i = 0; i < 2; i++) {
        this.spawnParticle(
          x + (Math.random() - 0.5) * 0.55,
          y + 0.4 + Math.random() * 0.85,
          z + (Math.random() - 0.5) * 0.55,
          (Math.random() - 0.5) * 0.55,
          0.95 + Math.random() * 0.55,
          (Math.random() - 0.5) * 0.55,
          0.46,
          0.16,
          0.03,
          -0.1,
          0.9,
          Math.random() > 0.4 ? 0x3ee864 : 0x9b36ff,
        );
      }
      return;
    }
    if (kind === 'possess') {
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2;
        this.spawnParticle(
          x + Math.cos(a) * 0.42,
          y + 0.5 + Math.random() * 0.9,
          z + Math.sin(a) * 0.42,
          -Math.sin(a) * 0.9,
          1.15 + Math.random() * 0.65,
          Math.cos(a) * 0.9,
          0.48,
          0.19,
          0.02,
          -0.2,
          0.85,
          Math.random() > 0.45 ? 0x9b1dff : 0xd91838,
        );
      }
      return;
    }
    if (kind === 'blood') {
      for (let i = 0; i < 2; i++) {
        this.spawnParticle(
          x + (Math.random() - 0.5) * 0.5,
          y + 0.25 + Math.random() * 0.6,
          z + (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 1.1,
          0.8 + Math.random() * 0.8,
          (Math.random() - 0.5) * 1.1,
          0.36,
          0.18,
          0.02,
          2.6,
          0.8,
          Math.random() > 0.35 ? 0xc80e24 : 0xff2644,
        );
      }
      return;
    }
    if (kind === 'grapple') {
      // Swirling jade river-water capture splash around Kappa's stunned prey
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2;
        this.spawnParticle(
          x + Math.cos(a) * 0.55,
          y + 0.35 + Math.random() * 0.75,
          z + Math.sin(a) * 0.55,
          Math.cos(a) * 1.4,
          1.1 + Math.random() * 0.9,
          Math.sin(a) * 1.4,
          0.38,
          0.16,
          0.02,
          2.2,
          0.8,
          i === 0 ? 0x26e6b8 : 0xb5fff4,
        );
      }
      if (Math.random() < 0.35) {
        this.spawnRing(x, y + 0.14, z, 0x28e6b8, 0.55, 1.35, 0.34, false);
      }
    } else if (kind === 'stun') {
      // Bright orbiting golden-white stun sparks above head
      const a = Math.random() * Math.PI * 2;
      this.spawnParticle(
        x + Math.cos(a) * 0.42,
        y + 1.85 + Math.random() * 0.25,
        z + Math.sin(a) * 0.42,
        -Math.sin(a) * 1.2,
        0.35,
        Math.cos(a) * 1.2,
        0.32,
        0.14,
        0.02,
        0,
        0.6,
        Math.random() > 0.35 ? 0xffe45e : 0xffffff,
      );
    } else if (kind === 'burn') {
      // Rising violet-cyan Kitsunebi spiritual fire wisps + Edo woodblock flame tongue
      for (let i = 0; i < 2; i++) {
        this.spawnParticle(
          x + (Math.random() - 0.5) * 0.6,
          y + 0.4 + Math.random() * 0.7,
          z + (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.5,
          1.35 + Math.random() * 0.7,
          (Math.random() - 0.5) * 0.5,
          0.42,
          0.18,
          0.02,
          -0.2,
          0.8,
          Math.random() > 0.45 ? 0xb452ff : 0x5eeeff,
        );
      }
      if (this.burnFlameCooldown <= 0) {
        this.burnFlameCooldown = 0.08;
        this.spawnEdoFirePlume(
          x + (Math.random() - 0.5) * 0.35,
          y + 0.25,
          z + (Math.random() - 0.5) * 0.35,
          0.62,
          Math.random() > 0.4 ? 0xd496ff : 0x8ef5ff,
          false,
        );
      }
    } else {
      // Cool aqua water mist droplets trailing slowed feet
      this.spawnParticle(
        x + (Math.random() - 0.5) * 0.55,
        y + 0.18 + Math.random() * 0.25,
        z + (Math.random() - 0.5) * 0.55,
        (Math.random() - 0.5) * 0.6,
        0.45,
        (Math.random() - 0.5) * 0.6,
        0.36,
        0.14,
        0.03,
        1.2,
        0.7,
        0x5ceee0,
      );
    }
  }

  public spawnSolarAuraMote(x: number, y: number, z: number, intensity = 1.0): void {
    const count = intensity > 1.2 ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.25 + Math.random() * (intensity > 1.2 ? 1.3 : 0.65);
      this.spawnParticle(
        x + Math.cos(a) * r,
        y + 0.15 + Math.random() * 0.45,
        z + Math.sin(a) * r,
        (Math.random() - 0.5) * 0.45,
        1.25 + Math.random() * 1.1,
        (Math.random() - 0.5) * 0.45,
        0.65,
        0.18 * Math.min(1.4, intensity),
        0.02,
        -0.18,
        0.9,
        Math.random() > 0.35 ? 0xffe46b : 0xfff9d6,
      );
    }
  }

  public spawnSolarBeam(sx: number, sy: number, sz: number, tx: number, ty: number, tz: number): void {
    this.spawnBeamCylinder(sx, sy, sz, tx, ty, tz, 0xffffff, 0xffb824, 0.92, 0.16, 0.42);
  }

  /**
   * Shadow Fiend dark-crimson & violet soul tether beam from caster to victim during possession cast.
   */
  public spawnShadowFiendPossessBeam(
    fromX: number,
    fromY: number,
    fromZ: number,
    toX: number,
    toY: number,
    toZ: number,
  ): void {
    const startGy = this.getGroundHeight(fromX, fromZ);
    const endGy = this.getGroundHeight(toX, toZ);
    this.spawnBeamCylinder(
      fromX,
      fromY + 1.0,
      fromZ,
      toX,
      toY + 0.95,
      toZ,
      0xff2654,
      0x7408d4,
      0.58,
      0.16,
      0.44,
    );
    this.spawnRing(fromX, startGy + 0.12, fromZ, 0x0d0610, 0.4, 3.2, 0.52, false);
    this.spawnEnsoRing(fromX, startGy + 0.15, fromZ, 0xa224ff, 0.4, 2.8, 0.56, -3.4);
    this.spawnRing(toX, endGy + 0.12, toZ, 0xff183c, 0.35, 3.6, 0.60, false);
    this.spawnStarburst(toX, toY + 0.95, toZ, 0xff2864, 0.35, 2.1, 0.28);

    // Helical dark-crimson & violet soul wisps streaking along the cast tether
    const steps = 18;
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dz = toZ - fromZ;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const ang = t * Math.PI * 4.0;
      const rad = 0.28 * Math.sin(t * Math.PI);
      const px = fromX + dx * t + Math.cos(ang) * rad;
      const py = fromY + 0.95 + dy * t + Math.sin(ang) * rad;
      const pz = fromZ + dz * t + Math.sin(ang) * rad;
      const slot = this.spawnParticle(
        px,
        py,
        pz,
        dx * 0.55 + (Math.random() - 0.5) * 0.8,
        0.55 + Math.random() * 0.7,
        dz * 0.55 + (Math.random() - 0.5) * 0.8,
        0.42 + Math.random() * 0.18,
        0.22,
        0.02,
        -0.2,
        0.9,
        i % 3 === 0 ? 0xff1e44 : i % 3 === 1 ? 0xb832ff : 0x16061c,
      );
      slot.swirlCenterX = toX;
      slot.swirlCenterZ = toZ;
      slot.swirlOmega = (i % 2 === 0 ? 1 : -1) * 3.8;
    }

    for (let c = 0; c < 4; c++) {
      const targetPos = c < 2;
      const cx = targetPos ? toX : fromX;
      const cy = targetPos ? toY : fromY;
      const cz = targetPos ? toZ : fromZ;
      this.spawnPaperCloud(
        cx + (Math.random() - 0.5) * 0.5,
        cy + 0.5 + Math.random() * 0.4,
        cz + (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.5) * 1.4,
        0.9 + Math.random() * 0.6,
        (Math.random() - 0.5) * 1.4,
        0.65,
        1.45,
        0.58,
        c % 2 === 0 ? 0x160618 : 0x3c081c,
      );
    }
  }

  /**
   * Periodic pulsing Shadow Fiend possession aura tick around a possessed host unit.
   */
  public spawnPossessedAuraTick(x: number, y: number, z: number): void {
    const gy = this.getGroundHeight(x, z);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.random() * 0.6;
      const r = 0.45 + Math.random() * 0.25;
      const slot = this.spawnParticle(
        x + Math.cos(a) * r,
        y + 0.35 + Math.random() * 0.7,
        z + Math.sin(a) * r,
        -Math.sin(a) * 0.85,
        1.25 + Math.random() * 0.65,
        Math.cos(a) * 0.85,
        0.52,
        0.21,
        0.02,
        -0.25,
        0.8,
        i % 3 === 0 ? 0xff1e44 : i % 3 === 1 ? 0x9e24ff : 0x160618,
      );
      slot.swirlCenterX = x;
      slot.swirlCenterZ = z;
      slot.swirlOmega = 4.2;
    }
    if (Math.random() < 0.38) {
      this.spawnRing(x, gy + 0.11, z, 0x9e1238, 0.35, 1.55, 0.42, false);
    }
    if (Math.random() < 0.28) {
      this.spawnPaperCloud(
        x + (Math.random() - 0.5) * 0.4,
        y + 0.55,
        z + (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 0.6,
        0.95,
        (Math.random() - 0.5) * 0.6,
        0.55,
        0.9,
        0.42,
        0x1d061a,
      );
    }
  }

  /**
   * Multi-layered Ōkami Amaterasu Sunrise Celestial Brush effect (pooled, zero allocations).
   */
  public spawnBrushSunrise(x: number, y: number, z: number): void {
    void y;
    const gy = this.getGroundHeight(x, z);

    // Triple concentric expanding ground calligraphy & solar rings
    this.spawnEnsoRing(x, gy + 0.16, z, 0xffb838, 1.2, 16.5, 1.45, 2.2);
    this.spawnRing(x, gy + 0.14, z, 0xff5c33, 0.8, 11.5, 1.1, false);
    this.spawnRing(x, gy + 0.2, z, 0xfff7cc, 0.5, 6.5, 0.8, false);

    // Radiant central starburst
    this.spawnStarburst(x, gy + 1.35, z, 0xffc842, 2.2, 9.5, 0.85);

    // Solar flare spark bursts (golden + ivory embers)
    this.burstSparks(x, gy + 0.85, z, 34, 0xffd152, 8.8, 0.9);
    this.burstSparks(x, gy + 1.0, z, 22, 0xfff6cf, 7.2, 0.95);

    // Tall vertical golden sun-shaft / rising solar flare embers (zero-alloc pooled particles)
    for (let i = 0; i < 36; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 2.4;
      const isIvory = i % 3 === 0;
      this.spawnParticle(
        x + Math.cos(a) * r,
        gy + 0.35 + Math.random() * 1.4,
        z + Math.sin(a) * r,
        Math.cos(a) * 0.45,
        7.5 + Math.random() * 7.0,
        Math.sin(a) * 0.45,
        0.85 + Math.random() * 0.55,
        0.24 + Math.random() * 0.12,
        0.02,
        -1.2,
        0.9,
        isIvory ? 0xfff6cf : 0xffd152,
      );
    }

    // Floating celebratory sakura petals, sacred Ofuda talismans & origami cranes
    this.burstSakuraPetals(x, gy + 1.1, z, 48, 9.2, 1.75);
    this.spawnOfudaBurst(x, gy + 0.85, z, 16, 5.2, 3.0, 3.6, 0xffe699);
    this.spawnOrigamiCranes(x, gy + 1.6, z, 6, 0xfff4c2);

    // Comic Japanese onomatopoeia stamp (日輪!!)
    this.trySpawnOnomatopoeia('sunrise', x, gy + 4.2, z, 0.2, 1.55);
  }

  private spawnRequiemPossessBurst(
    x: number,
    y: number,
    z: number,
    kind: 'demon_possess' | 'demon_possess_emerge',
  ): void {
    const gy = this.getGroundHeight(x, z);
    const isEmerge = kind === 'demon_possess_emerge';

    // 1. Expanding triple concentric black-ink + blazing crimson + violet shockwave rings
    this.spawnRing(x, gy + 0.10, z, 0x0d0610, 0.65, 7.6, 0.94, false);
    this.spawnRing(x, gy + 0.14, z, 0xff183c, 0.50, 6.6, 0.82, false);
    this.spawnEnsoRing(x, gy + 0.18, z, 0xa228ff, 0.55, 5.8, 0.90, isEmerge ? 3.6 : -3.6);

    // 2. Vertical swirling dark-crimson soul pillar + inner violet spirit vortex burst
    this.spawnBeamCylinder(x, gy, z, x, gy + 11.5, z, 0xff1e44, 0x620624, 0.72, 0.36, 1.15);
    this.spawnBeamCylinder(x, gy, z, x, gy + 8.8, z, 0xc428ff, 0x240434, 0.62, 0.22, 0.72);

    // 3. Comic starburst + crimson paper-cutout explosion core
    this.spawnStarburst(x, y + 0.85, z, 0xff2858, 0.6, 3.4, 0.36);
    this.spawnEdoExplosion(x, y + 0.75, z, 1.25, 0xff2848, 0x160612, 3);

    // 4. 36 blazing crimson / magenta / violet embers swirling inward/outward
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2 + Math.random() * 0.25;
      const radialDir = isEmerge || i % 2 === 0 ? 1 : -1;
      const startR = radialDir > 0 ? 0.35 + Math.random() * 0.55 : 2.1 + Math.random() * 1.1;
      const spd = radialDir > 0 ? 3.2 + Math.random() * 3.4 : -(2.4 + Math.random() * 2.0);
      const hex =
        i % 3 === 0 ? 0xff1e3c : i % 3 === 1 ? 0xff38b8 : 0x9c28ff;
      const slot = this.spawnParticle(
        x + Math.cos(ang) * startR,
        gy + 0.35 + Math.random() * 1.4,
        z + Math.sin(ang) * startR,
        Math.cos(ang) * spd,
        1.6 + Math.random() * 2.6,
        Math.sin(ang) * spd,
        0.58 + Math.random() * 0.32,
        0.24,
        0.02,
        -0.45,
        0.85,
        hex,
      );
      slot.swirlCenterX = x;
      slot.swirlCenterZ = z;
      slot.swirlOmega = (i % 2 === 0 ? 1 : -1) * (4.8 + Math.random() * 2.8);
    }

    // 5. Swirling black ink & dark-crimson smoke clouds
    for (let c = 0; c < 8; c++) {
      const ang = (c / 8) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 1.6 + Math.random() * 1.8;
      this.spawnPaperCloud(
        x + Math.cos(ang) * 0.65,
        gy + 0.45 + Math.random() * 0.65,
        z + Math.sin(ang) * 0.65,
        Math.cos(ang) * spd,
        1.3 + Math.random() * 0.9,
        Math.sin(ang) * spd,
        0.82,
        1.95,
        0.82,
        c % 2 === 0 ? 0x120614 : 0x380616,
      );
    }

    this.trySpawnOnomatopoeia(kind, x, y + 2.6, z, 0.2, 1.38);
    this.onCameraShake?.(0.32);
  }

  private spawnBeamCylinder(
    sx: number,
    sy: number,
    sz: number,
    tx: number,
    ty: number,
    tz: number,
    coreHex: number,
    outerHex: number,
    life: number,
    coreRadius: number,
    outerRadius: number,
  ): void {
    const start = new THREE.Vector3(sx, sy, sz);
    const end = new THREE.Vector3(tx, ty, tz);
    const dir = end.clone().sub(start);
    const len = Math.max(0.5, dir.length());
    const mid = start.clone().addScaledVector(dir, 0.5);

    const group = new THREE.Group();
    group.position.copy(mid);
    const up = new THREE.Vector3(0, 1, 0);
    group.quaternion.setFromUnitVectors(up, dir.normalize());

    const coreMat = this.sharedBeamAdditiveMat.clone();
    coreMat.color.setHex(coreHex);
    coreMat.opacity = 0.96;
    const outerMat = this.sharedBeamAdditiveMat.clone();
    outerMat.color.setHex(outerHex);
    outerMat.opacity = 0.68;

    const coreMesh = new THREE.Mesh(this.sharedBeamCoreGeo, coreMat);
    coreMesh.scale.set(coreRadius, len, coreRadius);
    const outerMesh = new THREE.Mesh(this.sharedBeamOuterGeo, outerMat);
    outerMesh.scale.set(outerRadius, len, outerRadius);
    group.add(outerMesh, coreMesh);
    this.solarBeamGroup.add(group);
    this.solarBeams.push({ group, coreMat, outerMat, age: 0, life });
  }

  private spawnArrowHailVolley(
    cx: number,
    _gy: number,
    cz: number,
    count: number,
    radius: number,
    origins: Array<{ x: number; y: number; z: number }> = [],
  ): void {
    const total = Math.max(count, origins.length);
    for (let i = 0; i < total; i++) {
      const ang = (i / Math.max(1, total)) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const r = i === 0 ? 0.25 : Math.sqrt(Math.random()) * radius;
      const ex = cx + Math.cos(ang) * r;
      const ez = cz + Math.sin(ang) * r;
      const ey = this.getGroundHeight(ex, ez) + 0.1;

      const orig = origins[i] ?? origins[i % Math.max(1, origins.length)];
      const sx = orig ? orig.x : ex - 3.6 + (Math.random() - 0.5) * 1.6;
      const sy = orig ? orig.y : ey + 3.2;
      const sz = orig ? orig.z : ez - 2.8 + (Math.random() - 0.5) * 1.6;

      const dist = Math.hypot(ex - sx, ez - sz);
      const arcHeight = Math.max(4.5, Math.min(11.5, dist * 0.48 + 3.2)) + Math.random() * 1.6;

      const g = new THREE.Group();
      const arrowMesh = new THREE.Mesh(this.arrowMergedGeo, this.arrowMergedMat);
      arrowMesh.scale.set(1.45, 1.45, 1.45);
      arrowMesh.castShadow = false;
      const tip = new THREE.Mesh(this.flameTipGeo, this.flameTipMat);
      tip.scale.set(1.05, 1.05, 1.35);
      tip.castShadow = false;
      g.add(arrowMesh, tip);

      const startPos = new THREE.Vector3(sx, sy, sz);
      const endPos = new THREE.Vector3(ex, ey, ez);
      g.position.copy(startPos);
      g.visible = false;
      this.arrowHailGroup.add(g);

      this.arrowHailDrops.push({
        mesh: g,
        startPos,
        endPos,
        arcHeight,
        delay: (i < 5 ? i * 0.045 : 0.08 + ((i - 5) * 0.035)) + Math.random() * 0.04,
        flightDur: Math.max(0.46, Math.min(0.88, 0.42 + dist * 0.022)) + Math.random() * 0.07,
        age: 0,
        impacted: false,
        launched: false,
      });
    }
  }

  private updateArrowHailDrops(dt: number): void {
    for (let i = this.arrowHailDrops.length - 1; i >= 0; i--) {
      const d = this.arrowHailDrops[i]!;
      d.age += dt;
      if (d.age < d.delay) continue;
      if (!d.launched) {
        d.launched = true;
        // Bowstring release glint right at Shiro / allied archer's bow!
        this.burstSparks(d.startPos.x, d.startPos.y, d.startPos.z, 4, 0xffe875, 3.2, 0.25);
      }
      const activeAge = d.age - d.delay;
      d.mesh.visible = true;
      if (activeAge < d.flightDur) {
        const t = activeAge / d.flightDur;
        const arc = 4 * d.arcHeight * t * (1 - t);
        this.tmpVecA.lerpVectors(d.startPos, d.endPos, t);
        this.tmpVecA.y += arc;
        d.mesh.position.copy(this.tmpVecA);

        const tNext = Math.min(1, t + 0.04);
        const arcNext = 4 * d.arcHeight * tNext * (1 - tNext);
        this.tmpVecB.lerpVectors(d.startPos, d.endPos, tNext);
        this.tmpVecB.y += arcNext;
        d.mesh.lookAt(this.tmpVecB);
      } else {
        d.mesh.position.copy(d.endPos);
        if (!d.impacted) {
          d.impacted = true;
          this.burstSparks(d.endPos.x, d.endPos.y + 0.25, d.endPos.z, 5, 0xffe46b, 4.2, 0.34);
          this.spawnParticle(
            d.endPos.x,
            d.endPos.y + 0.12,
            d.endPos.z,
            0,
            0.6,
            0,
            0.35,
            0.22,
            0.48,
            -0.2,
            1.4,
            0x181210,
          );
        }
        // Leave arrow pinned into ground for 0.65s then remove cleanly
        if (activeAge >= d.flightDur + 0.65) {
          this.arrowHailGroup.remove(d.mesh);
          this.arrowHailDrops.splice(i, 1);
        }
      }
    }
  }

  public handleSimEvents(
    events: SimEvent[],
    _snapshot?: SimSnapshot | null,
    isPosVisible?: (x: number, z: number) => boolean,
  ): void {
    if (events.length === 0) return;
    this.processEvents(events, isPosVisible);
  }

  public update(dt: number, snapshot: SimSnapshot | null, isPosVisible?: (x: number, z: number) => boolean): void {
    const clampedDt = Math.min(dt, 0.05);
    this.vfxElapsedTime += clampedDt;

    for (let i = 0; i < this.onomatopoeiaKeys.length; i++) {
      const k = this.onomatopoeiaKeys[i]!;
      const cur = this.onomatopoeiaCooldowns[k];
      if (cur > 0) {
        this.onomatopoeiaCooldowns[k] = Math.max(0, cur - clampedDt);
      }
    }
    this.meleeBloodCooldown = Math.max(0, this.meleeBloodCooldown - clampedDt);
    this.battleCryCooldown = Math.max(0, this.battleCryCooldown - clampedDt);
    this.fireAuraFlameCooldown = Math.max(0, this.fireAuraFlameCooldown - clampedDt);
    this.burnFlameCooldown = Math.max(0, this.burnFlameCooldown - clampedDt);

    if (snapshot) {
      this.syncProjectiles(clampedDt, snapshot.projectiles, isPosVisible);
      this.syncLavaFissures(clampedDt, snapshot.lavaFissures ?? [], isPosVisible);
      this.syncSolarSuns(clampedDt, snapshot.solarSuns ?? [], isPosVisible);
      this.syncOndekoSoulDrains(clampedDt, snapshot.units, isPosVisible);
      this.processEvents(snapshot.events, isPosVisible);
      this.emitBuildingFires(clampedDt, snapshot.buildings, isPosVisible);
    } else {
      for (let i = 0; i < MAX_SOUL_DRAINS; i++) {
        const sd = this.soulDrains[i]!;
        if (sd.active) {
          sd.active = false;
          sd.group.visible = false;
        }
      }
    }

    this.updateSolarBeams(clampedDt);
    this.updateArrowHailDrops(clampedDt);
    this.updateParticles(clampedDt);
    this.updatePaperClouds(clampedDt);
    this.updateEdoExplosions(clampedDt);
    this.updateEdoFlames(clampedDt);
    this.updateEdoBlood(clampedDt);
    this.updateEdoBloodDecals(clampedDt);
    this.updateEdoShoutRings(clampedDt);
    this.updateOfuda(clampedDt);
    this.updateOrigamiCranes(clampedDt);
    this.updateRings(clampedDt);
    this.updateBolts(clampedDt);
    this.updateSlashes(clampedDt);
    this.updateStarbursts(clampedDt);
    this.updateOnomatopoeia(clampedDt);
    this.updateFloatNumbers(clampedDt);
    this.updateScorchDecals(clampedDt);
    this.updateCommandMarkers(clampedDt);
  }

  private syncProjectiles(
    dt: number,
    projList: ProjectileEntity[],
    isPosVisible?: (x: number, z: number) => boolean,
  ): void {
    this.seenProjectileIds.clear();

    for (let i = 0; i < projList.length; i++) {
      const p = projList[i]!;
      if (p.hit) continue;
      this.seenProjectileIds.add(p.id);

      let vis = this.projectiles.get(p.id);
      if (!vis) {
        vis = this.createProjectileVisual(p);
        this.projectiles.set(p.id, vis);
        this.projectileGroup.add(vis.root);
      }

      const visible = !isPosVisible || isPosVisible(p.pos.x, p.pos.z);
      vis.root.visible = visible;
      vis.root.position.set(p.pos.x, p.pos.y, p.pos.z);

      if (p.kind === 'boulder') {
        vis.root.rotation.x += dt * 7.5;
        vis.root.rotation.z += dt * 5.2;
        if (visible) {
          vis.trailTimer += dt;
          while (vis.trailTimer >= 0.028) {
            vis.trailTimer -= 0.028;
            this.spawnParticle(
              p.pos.x + (Math.random() - 0.5) * 0.25,
              p.pos.y + (Math.random() - 0.5) * 0.25,
              p.pos.z + (Math.random() - 0.5) * 0.25,
              (Math.random() - 0.5) * 0.8,
              0.6 + Math.random() * 0.8,
              (Math.random() - 0.5) * 0.8,
              0.55,
              0.38,
              0.04,
              -0.4,
              1.2,
              0xff7722,
            );
            this.spawnParticle(
              p.pos.x,
              p.pos.y,
              p.pos.z,
              (Math.random() - 0.5) * 0.6,
              1.1 + Math.random() * 0.7,
              (Math.random() - 0.5) * 0.6,
              0.85,
              0.42,
              0.82,
              -0.3,
              1.8,
              0x242026,
            );
          }
        }
        continue;
      }

      if (p.kind === 'shuriken') {
        vis.root.rotation.y += dt * 24.0;
        if (visible) {
          vis.trailTimer += dt;
          if (vis.trailTimer >= 0.032) {
            vis.trailTimer = 0;
            this.spawnParticle(
              p.pos.x,
              p.pos.y,
              p.pos.z,
              0,
              0.08,
              0,
              0.18,
              0.10,
              0.01,
              0,
              0,
              0xd8e4f0,
            );
          }
        }
        continue;
      }

      if (p.kind === 'oni_magma_rock') {
        vis.root.rotation.x += dt * 6.5;
        vis.root.rotation.z += dt * 4.8;
        if (visible) {
          vis.trailTimer += dt;
          while (vis.trailTimer >= 0.025) {
            vis.trailTimer -= 0.025;
            this.spawnParticle(
              p.pos.x + (Math.random() - 0.5) * 0.35,
              p.pos.y + (Math.random() - 0.5) * 0.35,
              p.pos.z + (Math.random() - 0.5) * 0.35,
              (Math.random() - 0.5) * 1.1,
              0.7 + Math.random() * 0.8,
              (Math.random() - 0.5) * 1.1,
              0.52,
              0.38,
              0.04,
              -0.3,
              1.1,
              Math.random() > 0.35 ? 0xff471a : 0xffb833,
            );
            this.spawnParticle(
              p.pos.x,
              p.pos.y,
              p.pos.z,
              (Math.random() - 0.5) * 0.7,
              1.0 + Math.random() * 0.6,
              (Math.random() - 0.5) * 0.7,
              0.78,
              0.44,
              0.88,
              -0.25,
              1.6,
              0x1e181b,
            );
          }
        }
        continue;
      }

      if (p.kind === 'tengu_cyclone') {
        vis.root.rotation.y += dt * 16.5;
        const pulse = 0.94 + Math.sin(p.progress * 26 + p.id) * 0.08;
        vis.root.scale.set(pulse, 1.0, pulse);
        if (visible) {
          vis.trailTimer += dt;
          while (vis.trailTimer >= 0.024) {
            vis.trailTimer -= 0.024;
            const ang = Math.random() * Math.PI * 2;
            this.spawnParticle(
              p.pos.x + Math.cos(ang) * 0.55,
              p.pos.y + (Math.random() - 0.3) * 0.85,
              p.pos.z + Math.sin(ang) * 0.55,
              -Math.sin(ang) * 2.8,
              1.2 + Math.random() * 0.8,
              Math.cos(ang) * 2.8,
              0.44,
              0.22,
              0.03,
              -0.1,
              0.8,
              Math.random() > 0.25 ? 0x7afff0 : 0xd92626,
            );
          }
        }
        continue;
      }

      if (p.kind === 'kitsune_curse_orb') {
        vis.root.rotation.y += dt * 7.8;
        vis.root.rotation.x += dt * 2.2;
        if (visible) {
          vis.trailTimer += dt;
          while (vis.trailTimer >= 0.028) {
            vis.trailTimer -= 0.028;
            this.spawnParticle(
              p.pos.x + (Math.random() - 0.5) * 0.45,
              p.pos.y + (Math.random() - 0.5) * 0.45,
              p.pos.z + (Math.random() - 0.5) * 0.45,
              (Math.random() - 0.5) * 0.9,
              0.6 + Math.random() * 0.6,
              (Math.random() - 0.5) * 0.9,
              0.48,
              0.24,
              0.03,
              -0.15,
              1.1,
              Math.random() > 0.4 ? 0xb44dff : 0xffdf70,
            );
          }
        }
        continue;
      }

      if (p.kind === 'kappa_water_orb') {
        vis.root.rotation.x += dt * 9.5;
        vis.root.rotation.y += dt * 11.0;
        if (visible) {
          vis.trailTimer += dt;
          while (vis.trailTimer >= 0.028) {
            vis.trailTimer -= 0.028;
            this.spawnParticle(
              p.pos.x + (Math.random() - 0.5) * 0.28,
              p.pos.y + (Math.random() - 0.5) * 0.28,
              p.pos.z + (Math.random() - 0.5) * 0.28,
              (Math.random() - 0.5) * 1.1,
              0.35 + Math.random() * 0.45,
              (Math.random() - 0.5) * 1.1,
              0.38,
              0.18,
              0.02,
              2.6,
              0.7,
              Math.random() > 0.4 ? 0x2ae8c2 : 0xc8fff7,
            );
          }
        }
        continue;
      }

      // Orient linear/arcing/curving projectiles along trajectory tangent
      let dx = p.targetPos.x - p.startPos.x;
      const dy = p.targetPos.y - p.startPos.y + 4 * p.arcHeight * (1 - 2 * p.progress);
      let dz = p.targetPos.z - p.startPos.z;
      if (p.curveOffset) {
        const horizLen = Math.max(0.5, Math.hypot(dx, dz));
        const dLat = Math.cos(p.progress * Math.PI) * Math.PI * p.curveOffset;
        dx += (-dz / horizLen) * dLat;
        dz += (dx / horizLen) * dLat;
      }
      this.tmpVecA.set(dx, dy, dz);
      if (this.tmpVecA.lengthSq() > 1e-5) {
        this.tmpVecB.set(p.pos.x + this.tmpVecA.x, p.pos.y + this.tmpVecA.y, p.pos.z + this.tmpVecA.z);
        vis.root.lookAt(this.tmpVecB);
      }

      if (!visible) continue;

      vis.trailTimer += dt;
      if (p.kind === 'tengu_wind_blade') {
        if (vis.trailTimer >= 0.02) {
          vis.trailTimer = 0;
          this.spawnParticle(
            p.pos.x + (Math.random() - 0.5) * 0.55,
            p.pos.y + (Math.random() - 0.5) * 0.16,
            p.pos.z + (Math.random() - 0.5) * 0.55,
            (Math.random() - 0.5) * 0.9,
            0.25 + Math.random() * 0.35,
            (Math.random() - 0.5) * 0.9,
            0.3,
            0.18,
            0.02,
            -0.05,
            1.4,
            Math.random() > 0.3 ? 0x7afff0 : 0xffffff,
          );
        }
      } else if (p.kind === 'kitsune_foxfire') {
        if (vis.trailTimer >= 0.02) {
          vis.trailTimer = 0;
          this.spawnParticle(
            p.pos.x + (Math.random() - 0.5) * 0.22,
            p.pos.y + (Math.random() - 0.5) * 0.22,
            p.pos.z + (Math.random() - 0.5) * 0.22,
            (Math.random() - 0.5) * 0.55,
            0.55 + Math.random() * 0.45,
            (Math.random() - 0.5) * 0.55,
            0.42,
            0.22,
            0.02,
            -0.18,
            1.1,
            Math.random() > 0.45 ? 0x62f0ff : 0xc15cff,
          );
        }
      } else if (p.kind === 'musket_ball') {
        if (vis.trailTimer >= 0.018) {
          vis.trailTimer = 0;
          this.spawnParticle(
            p.pos.x,
            p.pos.y,
            p.pos.z,
            (Math.random() - 0.5) * 0.3,
            0.35 + Math.random() * 0.35,
            (Math.random() - 0.5) * 0.3,
            0.38,
            0.16,
            0.46,
            -0.15,
            1.8,
            0xf0ede6,
          );
        }
      } else if (p.kind === 'dragon_fireball') {
        // Spin blazing dragon fireball & emit lush golden-crimson ember + smoke trail!
        vis.root.rotation.z += dt * 9.5;
        vis.root.rotation.x += dt * 6.0;
        const pulse = 0.94 + Math.sin(p.progress * 28 + p.id) * 0.14;
        vis.root.scale.setScalar(pulse);
        if (vis.trailTimer >= 0.015) {
          vis.trailTimer = 0;
          this.spawnParticle(
            p.pos.x + (Math.random() - 0.5) * 0.35,
            p.pos.y + (Math.random() - 0.5) * 0.35,
            p.pos.z + (Math.random() - 0.5) * 0.35,
            (Math.random() - 0.5) * 1.1,
            0.55 + Math.random() * 0.8,
            (Math.random() - 0.5) * 1.1,
            0.44,
            0.34,
            0.05,
            -0.25,
            1.4,
            Math.random() > 0.38 ? 0xff7018 : 0xffe458,
          );
          if (Math.random() < 0.45) {
            this.spawnParticle(
              p.pos.x + (Math.random() - 0.5) * 0.3,
              p.pos.y + 0.1,
              p.pos.z + (Math.random() - 0.5) * 0.3,
              (Math.random() - 0.5) * 0.6,
              0.7 + Math.random() * 0.5,
              (Math.random() - 0.5) * 0.6,
              0.55,
              0.24,
              0.56,
              -0.18,
              1.6,
              0x241612,
            );
          }
        }
      } else if (p.kind === 'hunting_spear') {
        if (vis.trailTimer >= 0.036) {
          vis.trailTimer = 0;
          this.spawnParticle(
            p.pos.x,
            p.pos.y,
            p.pos.z,
            0,
            0.08,
            0,
            0.16,
            0.08,
            0.015,
            0,
            1.4,
            0xe8d5a8,
          );
        }
      } else if (p.kind === 'shiro_arrow') {
        if (vis.trailTimer >= 0.022) {
          vis.trailTimer = 0;
          this.spawnParticle(
            p.pos.x,
            p.pos.y,
            p.pos.z,
            0,
            0.15,
            0,
            0.22,
            0.12,
            0.02,
            0,
            1.6,
            Math.random() > 0.4 ? 0xffe46b : 0x5effcc,
          );
        }
      } else if (p.kind === 'solar_orb') {
        if (vis.trailTimer >= 0.018) {
          vis.trailTimer = 0;
          this.spawnParticle(
            p.pos.x + (Math.random() - 0.5) * 0.14,
            p.pos.y + (Math.random() - 0.5) * 0.14,
            p.pos.z + (Math.random() - 0.5) * 0.14,
            (Math.random() - 0.5) * 0.5,
            0.35 + Math.random() * 0.35,
            (Math.random() - 0.5) * 0.5,
            0.34,
            0.18,
            0.02,
            -0.08,
            1.4,
            Math.random() > 0.35 ? 0xffe258 : 0xffffff,
          );
        }
      } else if (p.kind === 'spirit_bolt') {
        if (vis.trailTimer >= 0.024) {
          vis.trailTimer = 0;
          this.spawnParticle(
            p.pos.x + (Math.random() - 0.5) * 0.25,
            p.pos.y + (Math.random() - 0.5) * 0.25,
            p.pos.z + (Math.random() - 0.5) * 0.25,
            (Math.random() - 0.5) * 0.6,
            0.4 + Math.random() * 0.4,
            (Math.random() - 0.5) * 0.6,
            0.42,
            0.17,
            0.02,
            -0.1,
            1.4,
            Math.random() > 0.4 ? 0xffbdd2 : 0xffe07d,
          );
        }
      } else if (p.kind === 'arrow') {
        if (vis.flameTip) {
          const pulse = 0.92 + 0.28 * Math.sin(p.progress * 34 + p.id);
          vis.flameTip.scale.set(pulse, pulse, pulse * 1.15);
        }
        if (p.isFlaming) {
          if (vis.trailTimer >= 0.024) {
            vis.trailTimer = 0;
            this.spawnParticle(
              p.pos.x + (Math.random() - 0.5) * 0.14,
              p.pos.y + (Math.random() - 0.5) * 0.14,
              p.pos.z + (Math.random() - 0.5) * 0.14,
              (Math.random() - 0.5) * 0.65,
              0.55 + Math.random() * 0.6,
              (Math.random() - 0.5) * 0.65,
              0.34,
              0.22,
              0.03,
              -0.3,
              1.4,
              Math.random() > 0.35 ? 0xff6a1a : 0xffd23f,
            );
            this.spawnPaperCloud(
              p.pos.x,
              p.pos.y + 0.06,
              p.pos.z,
              (Math.random() - 0.5) * 0.35,
              0.45 + Math.random() * 0.35,
              (Math.random() - 0.5) * 0.35,
              0.45,
              0.16,
              0.34,
              Math.random() > 0.5 ? 0xf5d6a8 : 0x6b5c52,
            );
          }
        } else if (vis.trailTimer >= 0.045) {
          vis.trailTimer = 0;
          this.spawnParticle(
            p.pos.x,
            p.pos.y,
            p.pos.z,
            0,
            0.1,
            0,
            0.22,
            0.10,
            0.01,
            0,
            0,
            0xf7f1e3,
          );
        }
      }
    }

    for (const [id, vis] of this.projectiles.entries()) {
      if (!this.seenProjectileIds.has(id)) {
        this.projectileGroup.remove(vis.root);
        this.projectiles.delete(id);
      }
    }
  }

  private createProjectileVisual(p: ProjectileEntity): ProjectileVisual {
    let root: THREE.Object3D;
    let flameTip: THREE.Mesh | undefined;

    switch (p.kind) {
      case 'boulder': {
        const rock = new THREE.Mesh(this.boulderGeo, this.boulderMat);
        rock.castShadow = false;
        root = rock;
        break;
      }
      case 'shuriken': {
        const star = new THREE.Mesh(this.shurikenMergedGeo, this.shurikenMat);
        star.castShadow = false;
        root = star;
        break;
      }
      case 'musket_ball': {
        const mesh = new THREE.Mesh(this.musketGeo, this.musketMat);
        mesh.castShadow = false;
        root = mesh;
        break;
      }
      case 'oni_magma_rock': {
        const g = new THREE.Group();
        const rock = new THREE.Mesh(this.oniRockCoreGeo, this.oniRockCoreMat);
        const lava = new THREE.Mesh(this.oniRockLavaGeo, this.oniRockLavaMat);
        rock.castShadow = false;
        lava.castShadow = false;
        g.add(rock, lava);
        root = g;
        break;
      }
      case 'tengu_wind_blade': {
        const g = new THREE.Group();
        const edge = new THREE.Mesh(this.tenguBladeEdgeGeo, this.tenguBladeEdgeMat);
        const ink = new THREE.Mesh(this.tenguBladeInkGeo, this.tenguBladeInkMat);
        ink.position.y = -0.02;
        edge.castShadow = false;
        ink.castShadow = false;
        g.add(ink, edge);
        root = g;
        break;
      }
      case 'tengu_cyclone': {
        const g = new THREE.Group();
        const funnel = new THREE.Mesh(this.tenguCycloneFunnelGeo, this.tenguCycloneFunnelMat);
        funnel.position.y = 0.65;
        funnel.castShadow = false;
        g.add(funnel);
        for (let ri = 0; ri < 2; ri++) {
          const ring = new THREE.Mesh(this.tenguCycloneRingGeo, this.tenguCycloneRingMat);
          ring.position.y = 0.35 + ri * 0.65;
          ring.scale.setScalar(0.72 + ri * 0.36);
          ring.rotation.z = ri === 0 ? 0.16 : -0.18;
          ring.castShadow = false;
          g.add(ring);
        }
        for (let fi = 0; fi < 3; fi++) {
          const ang = (fi / 3) * Math.PI * 2;
          const feather = new THREE.Mesh(this.tenguFeatherGeo, this.tenguFeatherMat);
          feather.position.set(Math.cos(ang) * 0.72, 0.55 + fi * 0.25, Math.sin(ang) * 0.72);
          feather.rotation.set(0.35, -ang, 0.45);
          feather.castShadow = false;
          g.add(feather);
        }
        root = g;
        break;
      }
      case 'kitsune_foxfire': {
        const g = new THREE.Group();
        const core = new THREE.Mesh(this.kitsuneFlameCoreGeo, this.kitsuneFlameCoreMat);
        const outer = new THREE.Mesh(this.kitsuneFlameOuterGeo, this.kitsuneFlameOuterMat);
        core.castShadow = false;
        outer.castShadow = false;
        g.add(core, outer);
        root = g;
        break;
      }
      case 'kitsune_curse_orb': {
        const g = new THREE.Group();
        const core = new THREE.Mesh(this.kitsuneCurseCoreGeo, this.kitsuneCurseCoreMat);
        const halo = new THREE.Mesh(this.kitsuneCurseHaloGeo, this.kitsuneCurseHaloMat);
        core.castShadow = false;
        halo.castShadow = false;
        g.add(core, halo);
        const ofudaMat = this.ofudaMesh.material as THREE.Material;
        for (let oi = 0; oi < 3; oi++) {
          const ang = (oi / 3) * Math.PI * 2;
          const slip = new THREE.Mesh(this.kitsuneCurseOfudaGeo, ofudaMat);
          slip.position.set(Math.cos(ang) * 0.68, (oi - 1) * 0.14, Math.sin(ang) * 0.68);
          slip.rotation.set(0.2, -ang + Math.PI / 2, 0.25);
          slip.castShadow = false;
          g.add(slip);
        }
        root = g;
        break;
      }
      case 'kappa_water_orb': {
        const g = new THREE.Group();
        const core = new THREE.Mesh(this.kappaWaterCoreGeo, this.kappaWaterCoreMat);
        const ring = new THREE.Mesh(this.kappaWaterRingGeo, this.kappaWaterRingMat);
        ring.rotation.x = 0.85;
        core.castShadow = false;
        ring.castShadow = false;
        g.add(core, ring);
        root = g;
        break;
      }
      case 'dragon_fireball': {
        // Detailed Multi-Layered Japanese Dragon Fireball (incandescent core + fiery magma shell + twin swirling ember rings!)
        if (!this.sharedFireballCoreGeo) {
          this.sharedFireballCoreGeo = new THREE.SphereGeometry(0.32, 12, 10);
          this.sharedFireballShellGeo = new THREE.IcosahedronGeometry(0.52, 1);
          this.sharedFireballRingGeo = new THREE.TorusGeometry(0.66, 0.065, 6, 16);
          this.sharedFireballCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff6b8 });
          this.sharedFireballShellMat = new THREE.MeshBasicMaterial({
            color: 0xff5212,
            transparent: true,
            opacity: 0.84,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          this.sharedFireballRingMat = new THREE.MeshBasicMaterial({
            color: 0xffa818,
            transparent: true,
            opacity: 0.76,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
        }
        const g = new THREE.Group();
        const core = new THREE.Mesh(this.sharedFireballCoreGeo, this.sharedFireballCoreMat!);
        const shell = new THREE.Mesh(this.sharedFireballShellGeo!, this.sharedFireballShellMat!);
        const ringA = new THREE.Mesh(this.sharedFireballRingGeo!, this.sharedFireballRingMat!);
        const ringB = new THREE.Mesh(this.sharedFireballRingGeo!, this.sharedFireballRingMat!);
        ringA.rotation.set(0.6, 0.2, 0);
        ringB.rotation.set(-0.7, 1.1, 0.5);
        core.castShadow = false;
        shell.castShadow = false;
        ringA.castShadow = false;
        ringB.castShadow = false;
        g.add(core, shell, ringA, ringB);
        root = g;
        break;
      }
      case 'hunting_spear': {
        const g = new THREE.Group();
        const shaft = new THREE.Mesh(this.spearShaftGeo, this.spearShaftMat);
        const head = new THREE.Mesh(this.spearHeadGeo, this.spearHeadMat);
        const tassel = new THREE.Mesh(this.spearTasselGeo, this.spearTasselMat);
        shaft.castShadow = false;
        head.castShadow = false;
        tassel.castShadow = false;
        g.add(shaft, head, tassel);
        root = g;
        break;
      }
      case 'shiro_arrow': {
        const g = new THREE.Group();
        const mesh = new THREE.Mesh(this.arrowMergedGeo, this.arrowMergedMat);
        mesh.scale.set(1.25, 1.25, 1.25);
        mesh.castShadow = false;
        const tip = new THREE.Mesh(this.flameTipGeo, this.flameTipMat);
        tip.scale.set(0.9, 0.9, 1.1);
        tip.castShadow = false;
        g.add(mesh, tip);
        root = g;
        break;
      }
      case 'solar_orb': {
        const g = new THREE.Group();
        const core = new THREE.Mesh(this.solarOrbCoreGeo, this.solarOrbCoreMat);
        for (let r = 0; r < 6; r++) {
          const ang = (r / 6) * Math.PI * 2;
          const ray = new THREE.Mesh(this.solarOrbRayGeo, this.solarOrbRayMat);
          ray.position.set(Math.cos(ang) * 0.23, Math.sin(ang) * 0.23, 0);
          ray.rotation.z = ang - Math.PI * 0.5;
          ray.castShadow = false;
          g.add(ray);
        }
        core.castShadow = false;
        g.add(core);
        root = g;
        break;
      }
      case 'spirit_bolt': {
        const g = new THREE.Group();
        const core = new THREE.Mesh(this.spiritCoreGeo, this.spiritCoreMat);
        const halo = new THREE.Mesh(this.spiritHaloGeo, this.spiritHaloMat);
        core.castShadow = false;
        halo.castShadow = false;
        g.add(core, halo);
        root = g;
        break;
      }
      case 'arrow':
      default: {
        const mesh = new THREE.Mesh(this.arrowMergedGeo, this.arrowMergedMat);
        mesh.castShadow = false;
        if (p.isFlaming) {
          const g = new THREE.Group();
          flameTip = new THREE.Mesh(this.flameTipGeo, this.flameTipMat);
          flameTip.castShadow = false;
          g.add(mesh, flameTip);
          root = g;
        } else {
          root = mesh;
        }
        break;
      }
    }

    return {
      id: p.id,
      kind: p.kind,
      root,
      flameTip,
      trailTimer: 0,
    };
  }

  private processEvents(events: SimEvent[], isPosVisible?: (x: number, z: number) => boolean): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      const { x, y, z } = ev.pos;
      const visible = !isPosVisible || isPosVisible(x, z);
      const isGlobalBrush =
        ev.type === 'brush_bloom' ||
        ev.type === 'brush_thunder' ||
        ev.type === 'brush_gale' ||
        ev.type === 'brush_sunrise' ||
        ev.type === 'amaterasu_blessing' ||
        ev.type === 'building_destroyed';
      if (!visible && !isGlobalBrush) continue;

      switch (ev.type) {
        case 'melee_hit': {
          // Curved tapered sumi-e ink slash arc (斬) + vivid comic starburst + directional chanbara ink/blood spray + sparks
          this.spawnSlashArc(x, y + 0.95, z, Math.random() > 0.3 ? 0xff2638 : 0xffe838, 1.08);
          this.spawnStarburst(x, y + 0.95, z, 0xffe84a, 0.24, 0.95, 0.15);
          this.burstSparks(x, y + 0.92, z, 8, 0xfff058, 5.6, 0.28);
          this.burstSparks(x, y + 0.92, z, 5, 0x0d0814, 4.8, 0.25);
          if (this.meleeBloodCooldown <= 0) {
            this.meleeBloodCooldown = 0.055;
            this.spawnEdoBloodSplash(x, y + 0.92, z, 0.76, false);
          }
          if (this.battleCryCooldown <= 0 && Math.random() < 0.22) {
            this.battleCryCooldown = 2.6;
            const cry: OnomatopoeiaKind = Math.random() < 0.5 ? 'kiai_ya' : 'kiai_ora';
            this.spawnEdoShoutWave(x, this.getGroundHeight(x, z) + 0.16, z, cry, 0xffe070, 0.78, 0.35);
          } else {
            this.trySpawnOnomatopoeia('slash', x, y + 2.2, z, 0.85);
          }
          break;
        }
        case 'iaido_crit': {
          // Massive double crimson-gold & sumi-e Slash Arc + chanbara blood splash & ground blotch + 斬!! / ザシュッ!
          this.spawnSlashArc(x, y + 1.0, z, 0xff1e24, 2.2);
          this.spawnSlashArc(x, y + 1.08, z, 0xffe844, 2.2);
          this.spawnStarburst(x, y + 1.0, z, 0xffe84a, 0.7, 2.9, 0.28);
          this.spawnEdoBloodSplash(x, y + 0.95, z, 1.5, true);
          this.burstSparks(x, y + 0.95, z, 9, 0xffe844, 6.6, 0.35);
          this.burstSparks(x, y + 0.95, z, 7, 0xff2228, 6.0, 0.32);
          this.burstSparks(x, y + 0.95, z, 7, 0x0d0814, 5.4, 0.28);
          this.trySpawnOnomatopoeia(Math.random() > 0.35 ? 'iaido' : 'zashu', x, y + 2.5, z, 0.35, 1.28);
          this.spawnFloatingNumber(x, y + 1.6, z, 'КРИТ!', '#ffd84d', 1.12);
          this.onCameraShake?.(0.28);
          break;
        }
        case 'charge_impact': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.12, z, 0xff6a24, 0.8, 4.2, 0.65, 2.2);
          for (let c = 0; c < 8; c++) {
            const a = (c / 8) * Math.PI * 2 + Math.random() * 0.4;
            const spd = 2.0 + Math.random() * 2.2;
            this.spawnPaperCloud(
              x + Math.cos(a) * 0.45,
              gy + 0.35 + Math.random() * 0.25,
              z + Math.sin(a) * 0.45,
              Math.cos(a) * spd,
              0.7 + Math.random() * 0.8,
              Math.sin(a) * spd,
              0.68 + Math.random() * 0.24,
              0.42,
              1.05,
              c % 2 === 0 ? 0xf5ebd3 : 0xdccaa8,
            );
          }
          this.spawnStarburst(x, y + 0.85, z, 0xffd24d, 0.5, 2.3, 0.25);
          this.spawnEdoBloodSplash(x, y + 0.85, z, 1.2, true);
          this.spawnEdoShoutWave(x, gy + 0.2, z, 'charge', 0xffd24a, 1.18, 0.45);
          this.spawnFloatingNumber(x, y + 1.55, z, 'КРИТ!', '#ffd84d', 1.08);
          if (this.battleCryCooldown <= 0) {
            this.battleCryCooldown = 1.85;
            this.trySpawnOnomatopoeia('kiai', x + 0.6, y + 2.7, z, 0.5, 0.92);
          }
          this.onCameraShake?.(0.32);
          break;
        }
        case 'parry_clash':
          this.burstSparks(x, y + 0.95, z, 6, 0xffffff, 5.6, 0.24);
          this.burstSparks(x, y + 0.95, z, 4, 0xffe066, 5.0, 0.22);
          this.spawnStarburst(x, y + 0.95, z, 0xfff3a8, 0.25, 1.15, 0.18);
          this.trySpawnOnomatopoeia('clang', x, y + 2.1, z, 0.55, 0.85);
          break;
        case 'smoke_dash': {
          for (let c = 0; c < 10; c++) {
            const a = (c / 10) * Math.PI * 2 + Math.random() * 0.5;
            const spd = 1.4 + Math.random() * 2.2;
            this.spawnPaperCloud(
              x + Math.cos(a) * 0.35,
              y + 0.45 + Math.random() * 0.45,
              z + Math.sin(a) * 0.35,
              Math.cos(a) * spd,
              0.8 + Math.random() * 1.1,
              Math.sin(a) * spd,
              0.75 + Math.random() * 0.35,
              0.45,
              1.18,
              c % 3 === 0 ? 0xb5c2d9 : 0xcbd4e2,
            );
          }
          this.spawnOfudaBurst(x, y + 0.65, z, 6, 1.4, 2.8, 2.2, 0xdde6ff);
          this.trySpawnOnomatopoeia('poof', x, y + 2.1, z, 0.6, 0.95);
          break;
        }
        case 'arrow_fired':
          this.burstDust(x, y + 1.05, z, 2, 0xf2ead7, 1.2, 0.24, 0.12);
          break;
        case 'fire_arrow_fired':
          this.burstSparks(x, y + 1.05, z, 6, 0xff7b1c, 3.8, 0.24);
          this.spawnEdoFirePlume(x, y + 0.95, z, 0.56, 0xffffff, false);
          this.spawnPaperCloud(
            x,
            y + 1.1,
            z,
            (Math.random() - 0.5) * 0.7,
            0.65 + Math.random() * 0.45,
            (Math.random() - 0.5) * 0.7,
            0.46,
            0.24,
            0.55,
            0xf7dfc2,
          );
          break;
        case 'shuriken_fired':
          this.burstSparks(x, y + 1.0, z, 4, 0xd8e6f2, 3.8, 0.16);
          break;
        case 'musket_fired':
          // Teppo bright flash + 3-4 cut-paper gunsmoke clouds + バン!! comic stamp
          this.burstSparks(x, y + 1.05, z, 7, 0xffeb82, 4.8, 0.16);
          for (let c = 0; c < 4; c++) {
            this.spawnPaperCloud(
              x + (Math.random() - 0.5) * 0.4,
              y + 1.05 + Math.random() * 0.25,
              z + (Math.random() - 0.5) * 0.4,
              (Math.random() - 0.5) * 1.8,
              0.7 + Math.random() * 0.8,
              (Math.random() - 0.5) * 1.8,
              0.68 + Math.random() * 0.22,
              0.32,
              0.92,
              0xfbf3df,
            );
          }
          this.trySpawnOnomatopoeia('bang', x, y + 2.3, z, 0.90);
          break;
        case 'ozutsu_fired':
          this.spawnEdoExplosion(x, y + 1.1, z, 1.0, 0xffe4b8, 0x4c403a, 2);
          this.burstSparks(x, y + 1.15, z, 14, 0xffa638, 6.5, 0.28);
          this.spawnRing(x, this.getGroundHeight(x, z) + 0.1, z, 0xffaa38, 0.4, 2.4, 0.38, false);
          this.spawnRing(x, this.getGroundHeight(x, z) + 0.08, z, 0x0e0b10, 0.45, 2.7, 0.42, false);
          this.spawnStarburst(x, y + 1.15, z, 0xffcc4d, 0.35, 1.45, 0.24);
          this.trySpawnOnomatopoeia('don', x, y + 2.6, z, 0.65);
          this.onCameraShake?.(0.22);
          break;
        case 'wood_chop': {
          // Flying pale wood splinters + warm bark chips + species-matched canopy leaves
          this.burstDebris(x, y + 0.85, z, 7, 0xd8b27c, 4.1, 0.52, 0.14);
          this.burstDebris(x, y + 0.9, z, 4, 0x6b472b, 3.2, 0.45, 0.11);
          this.burstSparks(x, y + 0.92, z, 3, 0xfff0c4, 2.8, 0.2);
          if (ev.detail === 'tree_sakura') {
            this.burstSakuraPetals(x, y + 2.4, z, 10, 3.6, 1.15);
          } else if (ev.detail === 'tree_maple') {
            this.burstDebris(x, y + 2.3, z, 8, 0xe04f28, 3.1, 0.95, 0.13);
            this.burstDebris(x, y + 2.2, z, 4, 0xf2a830, 2.7, 0.88, 0.12);
          } else if (ev.detail === 'tree_bamboo') {
            this.burstDebris(x, y + 2.0, z, 8, 0x66c458, 3.2, 0.85, 0.12);
          } else {
            this.burstDebris(x, y + 2.2, z, 7, 0x3b7a42, 2.8, 0.85, 0.11);
          }
          break;
        }
        case 'tree_fell': {
          const gy = this.getGroundHeight(x, z);
          this.burstDebris(x, gy + 0.55, z, 14, 0xc99c63, 4.6, 0.72, 0.16);
          this.burstDust(x, gy + 0.35, z, 9, 0xd6c4a4, 3.4, 0.95, 0.44);
          if (ev.detail === 'tree_sakura') {
            this.burstSakuraPetals(x, gy + 2.5, z, 32, 5.4, 1.6);
          } else if (ev.detail === 'tree_maple') {
            this.burstDebris(x, gy + 2.4, z, 22, 0xe05226, 4.4, 1.25, 0.15);
            this.burstDebris(x, gy + 2.3, z, 10, 0xf2b53c, 3.8, 1.15, 0.14);
          } else if (ev.detail === 'tree_bamboo') {
            this.burstDebris(x, gy + 2.2, z, 20, 0x66cc5c, 4.2, 1.1, 0.14);
          } else {
            this.burstDebris(x, gy + 2.2, z, 18, 0x3e7d44, 3.8, 1.1, 0.13);
          }
          this.spawnRing(x, gy + 0.08, z, 0xd8c6a6, 0.4, 3.0, 0.52, false);
          break;
        }
        case 'mine_hit': {
          const isGold = ev.detail === 'gold';
          this.burstSparks(x, y + 0.82, z, isGold ? 11 : 9, isGold ? 0xffe45c : 0xe8f0fa, 4.8, 0.38);
          this.burstDebris(x, y + 0.72, z, 6, isGold ? 0xe8b532 : 0x878d96, 3.8, 0.54, 0.13);
          this.burstDust(x, y + 0.55, z, 4, isGold ? 0xd9c28a : 0xb8bcc2, 2.2, 0.65, 0.28);
          if (isGold) {
            this.spawnStarburst(x, y + 0.9, z, 0xffe26a, 0.18, 0.65, 0.18);
          }
          break;
        }
        case 'treasure_claimed': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.14, z, 0xffd75e, 0.7, 6.2, 1.25, 1.6);
          this.burstSparks(x, gy + 1.2, z, 28, 0xffe46b, 6.4, 0.95);
          this.burstSakuraPetals(x, gy + 1.5, z, 36, 5.8, 1.5);
          this.spawnOrigamiCranes(x, gy + 1.4, z, 5, 0xfff0b8);
          break;
        }
        case 'farm_gather':
          this.burstDebris(x, y + 0.35, z, 5, 0xe0bc5a, 2.4, 0.45, 0.11);
          this.burstDust(x, y + 0.2, z, 3, 0xa89268, 1.5, 0.55, 0.22);
          break;
        case 'forage_gather':
          this.burstDebris(x, y + 0.55, z, 5, 0x5ca342, 2.4, 0.42, 0.11);
          this.burstDebris(x, y + 0.55, z, 2, 0xd43b4f, 2.0, 0.40, 0.09);
          break;
        case 'butcher_gather':
          this.burstDebris(x, y + 0.45, z, 4, 0xb8725a, 2.2, 0.38, 0.10);
          this.burstDust(x, y + 0.2, z, 3, 0xcab89d, 1.4, 0.5, 0.2);
          this.spawnEdoBloodSplash(x, y + 0.45, z, 0.55, false);
          break;
        case 'build_hammer':
          this.burstDust(x, y + 0.35, z, 4, 0xd6c4a9, 2.2, 0.65, 0.32);
          for (let c = 0; c < 2; c++) {
            this.spawnPaperCloud(
              x + (Math.random() - 0.5) * 0.7,
              y + 0.38,
              z + (Math.random() - 0.5) * 0.7,
              (Math.random() - 0.5) * 1.4,
              0.7 + Math.random() * 0.6,
              (Math.random() - 0.5) * 1.4,
              0.62,
              0.32,
              0.78,
              0xf7eed7,
            );
          }
          break;
        case 'building_complete': {
          // Sakura-gold bloom burst + cut-paper clouds + 3 ascending origami cranes
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.12, z, 0xffdf6b, 0.9, 5.4, 1.05, 1.2);
          this.burstSparks(x, y + 1.4, z, 18, 0xffe478, 5.5, 0.75);
          this.burstSakuraPetals(x, y + 1.8, z, 26, 5.2, 1.35);
          for (let c = 0; c < 4; c++) {
            const a = (c / 4) * Math.PI * 2;
            this.spawnPaperCloud(
              x + Math.cos(a) * 1.1,
              gy + 0.45,
              z + Math.sin(a) * 1.1,
              Math.cos(a) * 1.4,
              0.9 + Math.random() * 0.6,
              Math.sin(a) * 1.4,
              0.85,
              0.48,
              1.2,
              0xfbf3df,
            );
          }
          this.spawnOrigamiCranes(x, y + 1.5, z, 3);
          break;
        }
        case 'building_destroyed': {
          // Layered Edo paper-cutout diorama blast + timber rubble & burned washi scraps + Hokusai smoke + ドカン!!
          const gy = this.getGroundHeight(x, z);
          this.spawnScorchDecal(x, z, 3.4, 1);
          this.spawnEdoExplosion(x, gy + 1.5, z, 2.25, 0xffffff, 0x3b322e, 3);
          this.burstDebris(x, y + 1.0, z, 20, 0x6b4b32, 7.5, 1.15, 0.34);
          this.burstDebris(x, y + 1.0, z, 8, 0xf2e4c8, 6.0, 1.05, 0.16);
          this.burstDust(x, y + 0.8, z, 12, 0x3b3532, 4.5, 1.45, 0.88);
          this.spawnRing(x, gy + 0.12, z, 0xd98a4a, 1.2, 6.4, 0.85, false);
          this.spawnRing(x, gy + 0.10, z, 0x0e0b10, 1.4, 7.0, 0.90, false);
          this.spawnStarburst(x, gy + 1.6, z, 0xff9a38, 0.8, 3.8, 0.32);
          this.trySpawnOnomatopoeia('dokan', x, gy + 4.2, z, 0.25, 1.4);
          this.onCameraShake?.(0.45);
          break;
        }
        case 'projectile_hit':
          if (ev.detail === 'boulder') {
            this.spawnScorchDecal(x, z, 1.85, 1);
            this.spawnEdoExplosion(x, y + 0.65, z, 1.45, 0xffffff, 0x4a3d36, 3);
            this.burstDebris(x, y + 0.4, z, 14, 0x6e655a, 6.8, 0.95, 0.28);
            this.burstSparks(x, y + 0.5, z, 12, 0xff8a2b, 5.8, 0.55);
            this.burstSparks(x, y + 0.5, z, 8, 0x0e0b10, 5.2, 0.45);
            this.spawnRing(x, this.getGroundHeight(x, z) + 0.1, z, 0xff8a3c, 0.6, 3.8, 0.6, false);
            this.spawnRing(x, this.getGroundHeight(x, z) + 0.08, z, 0x0e0b10, 0.7, 4.2, 0.65, false);
            this.spawnStarburst(x, y + 0.65, z, 0xffa638, 0.5, 2.2, 0.26);
            this.trySpawnOnomatopoeia('boom', x, y + 2.6, z, 0.65);
            this.onCameraShake?.(0.32);
          } else if (ev.detail === 'musket_ball') {
            this.burstSparks(x, y + 0.75, z, 8, 0xffe680, 4.4, 0.22);
            this.spawnPaperCloud(x, y + 0.72, z, (Math.random() - 0.5) * 1.1, 0.6, (Math.random() - 0.5) * 1.1, 0.45, 0.22, 0.58, 0xf2ead7);
          } else if (ev.detail === 'oni_magma_rock') {
            const gy = this.getGroundHeight(x, z);
            this.spawnScorchDecal(x, z, 2.1, 1);
            this.spawnEdoExplosion(x, y + 0.75, z, 1.6, 0xffb88c, 0x2b1b18, 3);
            this.burstDebris(x, y + 0.45, z, 16, 0x3b2c2a, 7.2, 0.95, 0.30);
            this.burstSparks(x, y + 0.55, z, 16, 0xff4f1a, 6.8, 0.55);
            this.burstSparks(x, y + 0.55, z, 10, 0xffe066, 5.8, 0.42);
            this.spawnEnsoRing(x, gy + 0.12, z, 0xff421a, 0.7, 4.4, 0.72, 1.8);
            this.spawnRing(x, gy + 0.09, z, 0x120b0e, 0.8, 4.8, 0.75, false);
            this.spawnStarburst(x, y + 0.75, z, 0xff6b24, 0.55, 2.5, 0.28);
            this.trySpawnOnomatopoeia('quake', x, y + 2.8, z, 0.75, 1.15);
            this.onCameraShake?.(0.32);
          } else if (ev.detail === 'tengu_wind_blade') {
            this.spawnSlashArc(x, y + 0.8, z, 0x62fff0, 1.45);
            this.burstSparks(x, y + 0.8, z, 10, 0x7afff0, 5.2, 0.32);
            this.burstSparks(x, y + 0.8, z, 4, 0xd92626, 4.0, 0.36);
          } else if (ev.detail === 'tengu_cyclone') {
            const gy = this.getGroundHeight(x, z);
            this.spawnEnsoRing(x, gy + 0.14, z, 0x52ffe8, 0.8, 5.4, 0.85, 3.2);
            this.spawnRing(x, gy + 0.12, z, 0x102832, 0.9, 5.8, 0.82, false);
            this.burstSparks(x, gy + 1.0, z, 22, 0x7afff0, 7.4, 0.65);
            this.burstDebris(x, gy + 1.1, z, 10, 0xd92626, 5.5, 0.85, 0.15);
            for (let c = 0; c < 6; c++) {
              const a = (c / 6) * Math.PI * 2;
              this.spawnPaperCloud(
                x + Math.cos(a) * 0.7,
                gy + 0.6,
                z + Math.sin(a) * 0.7,
                Math.cos(a) * 3.4,
                1.6 + Math.random() * 1.1,
                Math.sin(a) * 3.4,
                0.82,
                0.42,
                1.35,
                0xdffef9,
              );
            }
            this.trySpawnOnomatopoeia('gale', x, gy + 3.0, z, 0.7, 1.15);
            this.onCameraShake?.(0.24);
          } else if (ev.detail === 'kitsune_foxfire') {
            this.burstSparks(x, y + 0.8, z, 12, 0x68f0ff, 4.4, 0.42);
            this.burstSparks(x, y + 0.8, z, 10, 0xb852ff, 4.8, 0.48);
            this.spawnRing(x, this.getGroundHeight(x, z) + 0.1, z, 0xb44dff, 0.3, 1.5, 0.36, false);
          } else if (ev.detail === 'kitsune_curse_orb') {
            const gy = this.getGroundHeight(x, z);
            this.spawnEnsoRing(x, gy + 0.14, z, 0xb84dff, 0.75, 5.2, 0.92, -2.0);
            this.spawnRing(x, gy + 0.12, z, 0x62f0ff, 0.6, 4.6, 0.75, false);
            this.spawnOfudaBurst(x, gy + 0.85, z, 12, 3.2, 2.8, 2.6, 0xe8ccff);
            this.burstSparks(x, gy + 0.9, z, 20, 0xb84dff, 6.2, 0.58);
            this.burstSparks(x, gy + 0.9, z, 14, 0x62f0ff, 5.6, 0.5);
            this.trySpawnOnomatopoeia('foxfire', x, gy + 2.9, z, 0.65, 1.15);
          } else if (ev.detail === 'kappa_water_orb') {
            const gy = this.getGroundHeight(x, z);
            this.spawnRing(x, gy + 0.12, z, 0x26e6b8, 0.4, 2.4, 0.5, false);
            this.burstSparks(x, y + 0.75, z, 14, 0x26e6b8, 5.2, 0.44);
            this.burstSparks(x, y + 0.75, z, 10, 0xd8fff9, 4.4, 0.38);
          } else if (ev.detail === 'dragon_fireball') {
            // Dramatic Blazing Dragon Fireball Detonation & Edo Paper-Comic Blast!
            const gy = this.getGroundHeight(x, z);
            this.spawnScorchDecal(x, z, 2.3, 0);
            this.spawnEdoExplosion(x, gy + 0.9, z, 1.75, 0xffd49e, 0x2a1410, 3);
            this.spawnEdoFirePlume(x, gy + 0.25, z, 1.15, 0xffffff, true);
            this.spawnEnsoRing(x, gy + 0.16, z, 0xff6218, 0.7, 4.6, 0.88, 2.4);
            this.spawnRing(x, gy + 0.12, z, 0x1a0804, 0.8, 5.2, 0.95, false);
            this.spawnRing(x, gy + 0.15, z, 0xffe458, 0.4, 3.6, 0.52, false);
            this.spawnStarburst(x, gy + 0.85, z, 0xff9224, 0.9, 4.4, 0.36);
            this.burstSparks(x, gy + 0.7, z, 24, 0xff5a12, 7.2, 0.65);
            this.burstSparks(x, gy + 0.8, z, 16, 0xffe86b, 6.2, 0.55);
            this.trySpawnOnomatopoeia('honoo', x, gy + 2.9, z, 0.45, 1.25);
            this.onCameraShake?.(0.28);
          } else if (ev.detail === 'shiro_arrow') {
            this.burstSparks(x, y + 0.75, z, 7, 0xffe670, 4.0, 0.28);
          } else if (ev.detail === 'solar_orb') {
            this.spawnStarburst(x, y + 0.75, z, 0xffd244, 0.35, 1.75, 0.24);
            this.burstSparks(x, y + 0.75, z, 12, 0xffe878, 4.8, 0.38);
          } else if (ev.detail === 'spirit_bolt') {
            this.burstSakuraPetals(x, y + 0.7, z, 12, 3.6, 0.75);
            this.burstSparks(x, y + 0.7, z, 8, 0xffd76e, 3.8, 0.36);
          } else if (ev.detail === 'shuriken') {
            this.burstSparks(x, y + 0.75, z, 6, 0xdbe7f5, 4.2, 0.22);
          } else {
            this.burstSparks(x, y + 0.7, z, 4, 0xfff2c6, 3.0, 0.22);
          }
          break;
        case 'yokai_oni_slam': {
          const gy = this.getGroundHeight(x, z);
          if (ev.detail === 'quake') {
            this.spawnScorchDecal(x, z, 2.8, 1);
            this.spawnEdoExplosion(x, gy + 1.0, z, 1.7, 0xffb894, 0x382824, 3);
            this.spawnEnsoRing(x, gy + 0.14, z, 0xd9261c, 0.8, 6.2, 0.82, 2.2);
            this.spawnRing(x, gy + 0.11, z, 0x0e0b10, 0.9, 6.8, 0.86, false);
            this.spawnStarburst(x, gy + 1.0, z, 0xff6224, 0.7, 3.1, 0.30);
            this.burstDebris(x, gy + 0.5, z, 16, 0x5c4738, 7.2, 0.85, 0.24);
            this.burstSparks(x, gy + 0.8, z, 18, 0xff6224, 6.8, 0.48);
            this.spawnEdoShoutWave(x, gy + 0.24, z, 'quake', 0xff6224, 1.35, 0.55);
            this.onCameraShake?.(0.38);
          } else {
            this.spawnScorchDecal(x, z, 1.4, 0);
            this.spawnEdoExplosion(x, y + 0.55, z, 0.85, 0xffcba4, 0x524540, 2);
            this.burstSparks(x, y + 0.6, z, 10, 0xff6224, 4.6, 0.3);
          }
          break;
        }
        case 'yokai_tengu_gale': {
          const gy = this.getGroundHeight(x, z);
          this.spawnSlashArc(x, y + 0.2, z, 0x7afff0, ev.detail === 'cyclone' ? 2.1 : 1.5);
          this.burstSparks(x, y + 0.2, z, ev.detail === 'cyclone' ? 16 : 8, 0x7afff0, 5.4, 0.34);
          if (ev.detail === 'cyclone') {
            this.spawnRing(x, gy + 0.12, z, 0x52ffe8, 0.5, 3.2, 0.48, false);
          }
          break;
        }
        case 'yokai_kitsune_fire': {
          this.burstSparks(x, y + 0.2, z, ev.detail === 'curse' ? 16 : 9, 0xb852ff, 4.6, 0.38);
          this.burstSparks(x, y + 0.2, z, 7, 0x62f0ff, 4.0, 0.34);
          if (ev.detail === 'curse') {
            this.spawnOfudaBurst(x, y + 0.1, z, 6, 1.8, 1.6, 2.2, 0xe8ccff);
          }
          break;
        }
        case 'yokai_kappa_grab': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.14, z, 0x26e6b8, 0.5, 3.4, 0.78, 2.8);
          this.spawnRing(x, gy + 0.11, z, 0x0e2a24, 0.55, 3.7, 0.72, false);
          this.spawnStarburst(x, y + 0.2, z, 0x6effd8, 0.45, 2.1, 0.26);
          this.burstSparks(x, y + 0.2, z, 18, 0x26e6b8, 5.6, 0.48);
          this.burstSparks(x, y + 0.2, z, 10, 0xff3b3b, 4.6, 0.38);
          this.trySpawnOnomatopoeia('chomp', x, y + 2.3, z, 0.5, 1.18);
          this.onCameraShake?.(0.2);
          break;
        }
        case 'yokai_kappa_bite': {
          if (ev.detail === 'spit') {
            this.burstSparks(x, y + 0.1, z, 8, 0x26e6b8, 4.0, 0.3);
          } else {
            this.spawnSlashArc(x, y, z, 0x26e6b8, 1.2);
            this.spawnEdoBloodSplash(x, y + 0.5, z, 0.95, true);
            this.burstSparks(x, y, z, 10, 0x26e6b8, 4.8, 0.34);
            this.burstSparks(x, y, z, 8, 0xff3030, 4.4, 0.32);
            this.burstJadeHealingMotes(x, y + 0.4, z, 5, 2.2, 0.65);
          }
          break;
        }
        case 'hero_summoned': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.14, z, 0xff4c18, 0.8, 7.2, 1.35, 2.0);
          this.spawnRing(x, gy + 0.12, z, 0xffd75e, 0.6, 6.4, 1.15, false);
          this.spawnStarburst(x, gy + 1.5, z, 0xff7722, 0.7, 3.6, 0.35);
          this.burstSparks(x, gy + 1.2, z, 32, 0xff621a, 7.2, 0.95);
          this.burstSparks(x, gy + 1.4, z, 22, 0xffe066, 6.2, 0.85);
          this.spawnEdoShoutWave(x, gy + 0.28, z, 'kiai', 0xffd24a, 1.5, 0.2);
          this.onCameraShake?.(0.32);
          break;
        }
        case 'hero_level_up': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.14, z, 0xffd75e, 0.7, 5.8, 1.15, 2.4);
          this.spawnRing(x, gy + 0.12, z, 0xff5a1a, 0.5, 5.2, 0.95, false);
          this.burstSparks(x, gy + 1.4, z, 26, 0xffe670, 6.8, 0.9);
          this.spawnOrigamiCranes(x, gy + 1.6, z, 4, 0xffdc75);
          this.spawnEdoShoutWave(x, gy + 0.24, z, 'kiai', 0xffe46b, 1.35, 0.3);
          break;
        }
        case 'hero_lava_fissure': {
          const parts = (ev.detail ?? '').split(',').map(Number);
          const sx = Number.isFinite(parts[0]) ? parts[0]! : x;
          const sz = Number.isFinite(parts[1]) ? parts[1]! : z;
          const ex = Number.isFinite(parts[2]) ? parts[2]! : x;
          const ez = Number.isFinite(parts[3]) ? parts[3]! : z;
          const sgy = this.getGroundHeight(sx, sz);
          this.spawnScorchDecal(sx, sz, 2.5, 1);
          if (Math.hypot(ex - sx, ez - sz) > 2.2) {
            this.spawnScorchDecal(ex, ez, 2.0, 0);
          }
          this.spawnEdoExplosion(sx, sgy + 1.1, sz, 1.65, 0xffc896, 0x2a1c1a, 3);
          this.spawnEnsoRing(sx, sgy + 0.14, sz, 0xff3b0d, 0.6, 5.2, 0.95, 2.4);
          this.spawnStarburst(sx, sgy + 1.0, sz, 0xff7722, 0.7, 3.8, 0.34);
          // Erupting molten magma geysers + Edo woodblock flames along the entire fissure line!
          for (let k = 0; k <= 6; k++) {
            const frac = k / 6;
            const px = sx + (ex - sx) * frac;
            const pz = sz + (ez - sz) * frac;
            const py = this.getGroundHeight(px, pz) + 0.3;
            this.burstSparks(px, py, pz, 8, k % 2 === 0 ? 0xff4c12 : 0xffcc33, 6.2, 0.72);
            this.spawnEdoFirePlume(px, py - 0.1, pz, 0.92, 0xffffff, false);
            this.spawnPaperCloud(px, py + 0.3, pz, (Math.random() - 0.5) * 1.4, 1.8 + Math.random() * 1.2, (Math.random() - 0.5) * 1.4, 0.85, 1.8, 0.9, 0x261a18);
          }
          this.trySpawnOnomatopoeia('fissure', (sx + ex) * 0.5, this.getGroundHeight((sx + ex) * 0.5, (sz + ez) * 0.5) + 3.4, (sz + ez) * 0.5, 0.15, 1.4);
          this.onCameraShake?.(0.42);
          break;
        }
        case 'hero_terracotta_horde': {
          const gy = this.getGroundHeight(x, z);
          // Massive ground-pound shockwave ring from Demon Onijutsu's Kanabo slam!
          this.spawnEnsoRing(x, gy + 0.14, z, 0xd47634, 0.9, 8.6, 1.35, 1.8);
          this.spawnRing(x, gy + 0.12, z, 0xffcc52, 0.7, 7.8, 1.15, false);
          this.burstDebris(x, gy + 0.45, z, 16, 0x7a563a, 6.2, 0.85, 0.22);
          // Individual earthen mound crack rings & clay dust clouds right where the 10 statues rise!
          const coordPairs = (ev.detail ?? '').split(';').filter((s) => s.includes(','));
          if (coordPairs.length > 0) {
            for (const pair of coordPairs) {
              const [sxStr, szStr] = pair.split(',');
              const px = Number.parseFloat(sxStr ?? '');
              const pz = Number.parseFloat(szStr ?? '');
              if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
              const py = this.getGroundHeight(px, pz) + 0.12;
              this.spawnRing(px, py, pz, 0xb8763e, 0.35, 1.55, 0.85, false);
              this.burstDebris(px, py + 0.2, pz, 5, 0x8f5c38, 3.8, 0.7, 0.14);
              this.spawnPaperCloud(px, py + 0.28, pz, (Math.random() - 0.5) * 0.7, 1.45, (Math.random() - 0.5) * 0.7, 0.65, 1.45, 0.8, 0xb88456);
            }
          } else {
            for (let k = 0; k < 10; k++) {
              const ang = (k / 10) * Math.PI * 2;
              const px = x + Math.cos(ang) * 2.8;
              const pz = z + Math.sin(ang) * 2.8;
              const py = this.getGroundHeight(px, pz) + 0.35;
              this.burstSparks(px, py, pz, 6, 0xffaa33, 4.4, 0.68);
              this.spawnPaperCloud(px, py + 0.25, pz, Math.cos(ang) * 0.9, 1.4, Math.sin(ang) * 0.9, 0.8, 1.7, 0.85, 0xb87a4b);
            }
          }
          this.trySpawnOnomatopoeia('terracotta', x, gy + 3.6, z, 0.2, 1.38);
          this.onCameraShake?.(0.32);
          break;
        }
        case 'terracotta_eye_ignite': {
          // Sequential golden-fire eye awakening flash + rising clay dust as each statue comes alive!
          const gy = this.getGroundHeight(x, z);
          this.spawnStarburst(x, y, z, 0xffc832, 0.28, 1.45, 0.34);
          this.burstSparks(x, y, z, 12, 0xffd242, 4.4, 0.52);
          this.burstSparks(x, y, z, 6, 0xffffff, 3.2, 0.36);
          this.spawnRing(x, gy + 0.11, z, 0xffb824, 0.32, 1.25, 0.48, false);
          this.spawnPaperCloud(x, gy + 0.25, z, (Math.random() - 0.5) * 0.8, 1.1, (Math.random() - 0.5) * 0.8, 0.5, 1.1, 0.6, 0xc48b5c);
          break;
        }
        case 'hero_demon_legion': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.15, z, 0xe01616, 1.0, 10.5, 1.4, 2.2);
          this.spawnRing(x, gy + 0.12, z, 0xff5a18, 0.8, 9.2, 1.15, false);
          this.spawnStarburst(x, gy + 1.4, z, 0xff2c12, 1.2, 5.2, 0.45);
          const coordPairs = (ev.detail ?? '').split(';').filter((s) => s.includes(','));
          if (coordPairs.length > 0) {
            for (const pair of coordPairs) {
              const [sxStr, szStr] = pair.split(',');
              const px = Number.parseFloat(sxStr ?? '');
              const pz = Number.parseFloat(szStr ?? '');
              if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
              const py = this.getGroundHeight(px, pz) + 0.12;
              this.spawnRing(px, py, pz, 0xff3b0e, 0.35, 1.75, 1.05, false);
              this.burstDebris(px, py + 0.25, pz, 6, 0x3a1410, 4.4, 0.8, 0.16);
              this.burstSparks(px, py + 0.3, pz, 10, 0xff4812, 5.8, 0.78);
              this.spawnPaperCloud(px, py + 0.3, pz, (Math.random() - 0.5) * 0.8, 1.9, (Math.random() - 0.5) * 0.8, 0.75, 1.75, 0.85, 0x2a0c0a);
            }
          } else {
            for (let k = 0; k < 10; k++) {
              const ang = (k / 10) * Math.PI * 2;
              const px = x + Math.cos(ang) * 3.1;
              const pz = z + Math.sin(ang) * 3.1;
              const py = this.getGroundHeight(px, pz) + 0.3;
              this.burstSparks(px, py, pz, 10, k % 2 === 0 ? 0xff3b0e : 0xffaa24, 6.2, 0.82);
              this.spawnPaperCloud(px, py + 0.35, pz, Math.cos(ang) * 0.8, 2.1, Math.sin(ang) * 0.8, 0.9, 2.0, 0.95, 0x2a0c0a);
            }
          }
          this.spawnEdoShoutWave(x, gy + 0.28, z, 'oni', 0xff3b14, 1.85, 0.2);
          this.onCameraShake?.(0.45);
          break;
        }
        case 'hero_devour_grab': {
          const gy = this.getGroundHeight(x, z);
          this.spawnRing(x, gy + 0.12, z, 0xff3b1c, 0.35, 2.6, 0.52, false);
          this.spawnEdoBloodSplash(x, y + 0.65, z, 1.05, true);
          this.burstSparks(x, y + 0.3, z, 14, 0xff5a22, 5.2, 0.48);
          if (ev.detail?.startsWith('cavalry:')) {
            // Frantic horse-bolt dust explosion when the rider is yanked out of the saddle!
            for (let d = 0; d < 4; d++) {
              this.spawnPaperCloud(
                x + (Math.random() - 0.5) * 1.1,
                gy + 0.35,
                z + (Math.random() - 0.5) * 1.1,
                (Math.random() - 0.5) * 2.2,
                1.2 + Math.random() * 0.8,
                (Math.random() - 0.5) * 2.2,
                0.7,
                1.65,
                0.72,
                0xb89c74,
              );
            }
          }
          break;
        }
        case 'hero_solar_orbs': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.15, z, 0xffe46b, 1.0, 14.2, 1.15, 1.6);
          this.spawnRing(x, gy + 0.13, z, 0x9effcc, 0.8, 12.6, 0.95, false);
          this.burstSparks(x, y + 0.4, z, 24, 0xffe46b, 6.2, 0.72);
          this.burstSparks(x, y + 0.4, z, 14, 0xffffff, 5.0, 0.58);
          this.trySpawnOnomatopoeia('solar_orbs', x, gy + 3.6, z, 0.2, 1.32);
          this.trySpawnHealFloat(x, y, z, ev.entityId);
          break;
        }
        case 'hero_solar_aegis': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.16, z, 0xffd236, 1.2, 11.8, 1.5, -1.8);
          this.spawnRing(x, gy + 0.14, z, 0xffffff, 0.8, 11.5, 1.2, false);
          this.spawnStarburst(x, y + 0.6, z, 0xffe87c, 1.0, 5.5, 0.42);
          this.burstSparks(x, y + 0.6, z, 32, 0xffdf58, 7.2, 0.85);
          this.trySpawnOnomatopoeia('solar_aegis', x, gy + 3.8, z, 0.2, 1.42);
          this.onCameraShake?.(0.22);
          break;
        }
        case 'hero_eclipse_curse': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.16, z, 0x9b36ff, 0.9, 9.8, 1.25, -2.4);
          this.spawnRing(x, gy + 0.13, z, 0x1a082b, 0.8, 9.2, 1.1, false);
          this.spawnStarburst(x, gy + 1.2, z, 0xc46eff, 0.9, 4.2, 0.38);
          this.burstSparks(x, gy + 1.1, z, 26, 0xa84aff, 6.4, 0.78);
          for (let c = 0; c < 6; c++) {
            const ang = (c / 6) * Math.PI * 2;
            this.spawnPaperCloud(x + Math.cos(ang) * 3.5, gy + 0.7, z + Math.sin(ang) * 3.5, 0, 1.2, 0, 1.0, 2.2, 0.9, 0x210c36);
          }
          this.trySpawnOnomatopoeia('eclipse_curse', x, gy + 3.6, z, 0.2, 1.35);
          break;
        }
        case 'hero_solar_zenith_start': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.18, z, 0xffc824, 1.2, 16.0, 1.55, 1.4);
          this.spawnRing(x, gy + 0.15, z, 0xffffff, 0.9, 13.0, 1.2, false);
          this.spawnStarburst(x, y, z, 0xfff0a0, 1.2, 5.4, 0.55);
          this.burstSparks(x, y, z, 36, 0xffe266, 7.6, 0.95);
          this.spawnEdoShoutWave(x, gy + 0.35, z, 'taiyo', 0xffd236, 2.0, 0.2);
          this.onCameraShake?.(0.32);
          break;
        }
        case 'hero_solar_zenith_strike': {
          const parts = (ev.detail ?? '').split(',').map(Number);
          const sx = Number.isFinite(parts[0]) ? parts[0]! : x;
          const sy = Number.isFinite(parts[1]) ? parts[1]! : y + 5.2;
          const sz = Number.isFinite(parts[2]) ? parts[2]! : z;
          const gy = this.getGroundHeight(x, z);
          // Blinding Solar Incineration Beam straight from the hovering Realistic Sun down to the target!
          this.spawnSolarBeam(sx, sy, sz, x, gy + 0.25, z);
          this.spawnStarburst(x, gy + 1.0, z, 0xfff2a8, 0.8, 3.8, 0.42);
          this.spawnEnsoRing(x, gy + 0.14, z, 0xffa618, 0.45, 3.6, 0.72, 2.6);
          this.burstSparks(x, gy + 0.75, z, 22, 0xffd244, 7.2, 0.75);
          this.burstSparks(x, gy + 0.95, z, 12, 0xffffff, 5.4, 0.55);
          this.onCameraShake?.(0.35);
          break;
        }
        case 'hero_devour': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.14, z, 0xd91638, 0.5, 4.4, 0.9, 3.0);
          this.spawnStarburst(x, y + 0.3, z, 0xff2244, 0.6, 3.2, 0.32);
          this.spawnEdoBloodSplash(x, y + 0.7, z, 1.45, true);
          this.spawnSlashArc(x, y + 0.75, z, 0xff2238, 1.65);
          this.burstSparks(x, y + 0.4, z, 22, 0xe81e3c, 6.4, 0.65);
          this.burstSparks(x, y + 0.6, z, 16, 0x4dff9e, 5.2, 0.75);
          this.trySpawnOnomatopoeia('devour', x, y + 2.8, z, 0.2, 1.35);
          this.onCameraShake?.(0.25);
          break;
        }
        case 'hero_dragon_flight': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.16, z, 0x3cf0b4, 0.9, 5.6, 0.95, 2.8);
          this.spawnRing(x, gy + 0.14, z, 0xffe46b, 0.6, 4.4, 0.75, false);
          this.burstSparks(x, gy + 0.9, z, 26, 0x5effcc, 6.8, 0.78);
          this.burstSparks(x, gy + 1.1, z, 18, 0xffe46b, 5.8, 0.68);
          for (let c = 0; c < 5; c++) {
            const ang = (c / 5) * Math.PI * 2;
            this.spawnPaperCloud(x + Math.cos(ang) * 1.4, gy + 0.6, z + Math.sin(ang) * 1.4, Math.cos(ang) * 2.2, 1.9, Math.sin(ang) * 2.2, 0.65, 1.7, 0.72, 0xd8fff2);
          }
          this.spawnEdoShoutWave(x, gy + 0.25, z, 'ryu', 0x3cf0b4, 1.45, 0.2);
          break;
        }
        case 'hero_dragon_fireball': {
          this.spawnEdoExplosion(x, y + 0.55, z, 1.15, 0xffd699, 0x382018, 2);
          this.spawnEdoFirePlume(x, y + 0.3, z, 0.95, 0xffffff, false);
          this.spawnStarburst(x, y, z, 0xff8818, 0.55, 2.6, 0.28);
          this.burstSparks(x, y, z, 14, 0xffa624, 5.4, 0.45);
          this.trySpawnOnomatopoeia('dragon_fireball', x, y + 2.4, z, 0.2, 1.25);
          break;
        }
        case 'hero_arrow_hail': {
          const gy = this.getGroundHeight(x, z);
          const rawDetail = ev.detail ?? '5';
          const [headStr, originsRaw] = rawDetail.split('|');
          const countRaw = Number((headStr ?? '5').split(':')[0]);
          const arrowCount = Math.max(5, Math.min(18, Number.isFinite(countRaw) ? countRaw : 5));
          const origins: Array<{ x: number; y: number; z: number }> = [];
          if (originsRaw) {
            const parts = originsRaw.split(';');
            for (let oi = 0; oi < parts.length; oi++) {
              const coords = parts[oi]!.split(',');
              const ox = Number(coords[0]);
              const oy = Number(coords[1]);
              const oz = Number(coords[2]);
              if (Number.isFinite(ox) && Number.isFinite(oy) && Number.isFinite(oz)) {
                origins.push({ x: ox, y: oy, z: oz });
              }
            }
          }
          this.spawnEnsoRing(x, gy + 0.15, z, 0xffd244, 0.8, 4.8, 1.1, 1.9);
          this.spawnRing(x, gy + 0.12, z, 0x0e0b10, 0.9, 4.6, 1.0, false);
          this.spawnArrowHailVolley(x, gy, z, arrowCount, 4.2, origins);
          this.trySpawnOnomatopoeia('arrow_hail', x, gy + 4.4, z, 0.2, 1.38);
          this.onCameraShake?.(0.2);
          break;
        }
        case 'hero_dragon_split': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.18, z, 0x3cf0b4, 1.0, 6.8, 1.15, -2.6);
          this.spawnRing(x, gy + 0.15, z, 0xff7a18, 0.8, 5.4, 0.9, false);
          this.spawnStarburst(x, gy + 1.5, z, 0xffe670, 1.0, 4.8, 0.42);
          this.burstSparks(x, gy + 1.2, z, 32, 0x3cf0b4, 7.6, 0.85);
          this.burstSparks(x, gy + 1.4, z, 24, 0xff7a18, 6.8, 0.78);
          this.trySpawnOnomatopoeia('dragon_split', x, gy + 4.5, z, 0.2, 1.48);
          this.onCameraShake?.(0.3);
          break;
        }
        case 'hero_dragon_reunite': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.16, z, 0xffe46b, 4.4, 0.8, 0.72, 2.8);
          this.burstSparks(x, gy + 1.3, z, 22, 0x5effcc, 5.4, 0.65);
          this.burstSparks(x, gy + 1.3, z, 16, 0xffe46b, 4.6, 0.58);
          break;
        }
        case 'shinobi_stealth': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.12, z, 0x7b5cff, 0.4, 3.4, 0.72, 3.2);
          this.burstSparks(x, y + 0.3, z, 16, 0x9b82ff, 4.2, 0.55);
          for (let c = 0; c < 4; c++) {
            this.spawnPaperCloud(
              x + (Math.random() - 0.5) * 0.7,
              y + 0.35 + Math.random() * 0.6,
              z + (Math.random() - 0.5) * 0.7,
              (Math.random() - 0.5) * 1.6,
              0.9 + Math.random() * 0.7,
              (Math.random() - 0.5) * 1.6,
              0.65,
              1.55,
              0.72,
              0x2d2448,
            );
          }
          this.trySpawnOnomatopoeia('stealth', x, y + 2.3, z, 0.25, 1.15);
          break;
        }
        case 'unit_trained':
          this.spawnRing(x, this.getGroundHeight(x, z) + 0.08, z, 0x76c7ff, 0.4, 1.6, 0.55, false);
          break;
        case 'unit_died':
          // Iconic Ōkami / Chanbara Crimson Brush-Splash + Ground Ink Blotch + Paper Petals & Sumi-e Ink Burst
          this.spawnEdoBloodSplash(x, y + 0.65, z, 1.25, true);
          this.burstCrimsonPetalsAndInk(x, y + 0.65, z);
          this.trySpawnOnomatopoeia('dosa', x, y + 2.2, z, 0.9, 0.92);
          for (let c = 0; c < 2; c++) {
            this.spawnPaperCloud(
              x + (Math.random() - 0.5) * 0.45,
              y + 0.5,
              z + (Math.random() - 0.5) * 0.45,
              (Math.random() - 0.5) * 1.1,
              0.75 + Math.random() * 0.55,
              (Math.random() - 0.5) * 1.1,
              0.68,
              0.32,
              0.82,
              0xebe1cc,
            );
          }
          break;
        case 'war_cry': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.14, z, 0xffd24a, 0.8, 6.5, 0.95, 1.6);
          this.spawnOfudaBurst(x, gy + 0.7, z, 10, 2.8, 2.4, 2.8, 0xffe299);
          this.spawnEdoShoutWave(x, gy + 0.25, z, 'war_cry_roar', 0xffd24a, 1.45, 1.0);
          break;
        }
        case 'heal_pulse': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.12, z, 0x72ebb8, 0.7, 4.6, 0.9, 1.2);
          this.spawnOfudaBurst(x, gy + 0.5, z, 8, 2.2, 1.4, 2.4, 0xdfffe8);
          this.burstJadeHealingMotes(x, gy + 0.45, z, 16, 3.6, 1.1);
          this.trySpawnHealFloat(x, y, z, ev.entityId);
          break;
        }
        case 'age_up':
          this.spawnEnsoRing(x, this.getGroundHeight(x, z) + 0.12, z, 0xffd75e, 1.0, 8.2, 1.35, 1.4);
          this.burstSparks(x, y + 2.0, z, 26, 0xffe47a, 6.5, 0.95);
          this.burstSakuraPetals(x, y + 2.2, z, 32, 6.2, 1.45);
          this.spawnOrigamiCranes(x, y + 2.0, z, 7, 0xfff0b8);
          break;
        case 'tech_researched':
          this.spawnEnsoRing(x, this.getGroundHeight(x, z) + 0.1, z, 0x52d6ff, 0.8, 4.2, 0.85, 1.0);
          this.burstSparks(x, y + 1.6, z, 14, 0x9be7ff, 4.8, 0.65);
          this.spawnOrigamiCranes(x, y + 1.6, z, 3);
          break;
        case 'resource_dropoff': {
          this.burstSparks(x, y + 1.2, z, 5, 0xffe27a, 2.5, 0.35);
          if (ev.team === this.localTeam && ev.detail) {
            const [resKind, amtStr] = ev.detail.split(':');
            const amt = Number(amtStr);
            if (Number.isFinite(amt) && amt > 0) {
              let color = '#ffe047';
              if (resKind === 'wood') color = '#7be36b';
              else if (resKind === 'food') color = '#ffb85c';
              else if (resKind === 'stone') color = '#cfd8e3';
              else if (resKind === 'gold') color = '#ffe047';
              this.spawnFloatingNumber(x, y + 1.45, z, `+${Math.round(amt)}`, color, 0.96);
            }
          }
          break;
        }

        // ═══════════════ ŌKAMI CELESTIAL BRUSH POWERS ═══════════════
        case 'brush_bloom': {
          const gy = this.getGroundHeight(x, z);
          // Expanding golden ensō calligraphy circle + 100 fluttering pink sakura petals + Ofuda + パァァッ✿
          this.spawnEnsoRing(x, gy + 0.14, z, 0xffe066, 0.9, 11.2, 1.45, 1.6);
          this.spawnRing(x, gy + 0.11, z, 0xff9ec2, 0.6, 10.6, 1.25, false);
          this.burstSakuraPetals(x, gy + 0.9, z, 100, 8.5, 1.85);
          this.burstHealingMotes(x, gy + 0.4, z, 28, 7.2, 1.45);
          this.spawnOfudaBurst(x, gy + 0.6, z, 14, 4.5, 2.6, 2.8, 0xffd6e6);
          this.trySpawnOnomatopoeia('bloom', x, gy + 3.2, z, 0.2, 1.3);
          break;
        }
        case 'brush_thunder': {
          const gy = this.getGroundHeight(x, z);
          // Jagged golden-indigo sumi-e lightning bolt + Edo paper-cutout blast + comic starburst + Ofuda + ドゴォン!!
          this.spawnScorchDecal(x, z, 2.8, 0);
          this.spawnLightningBolt(x, gy, z);
          this.spawnEdoExplosion(x, gy + 1.25, z, 1.85, 0xd4e2ff, 0x1e2842, 3);
          this.spawnEnsoRing(x, gy + 0.14, z, 0x1a223d, 0.6, 8.2, 0.75, -2.4);
          this.spawnRing(x, gy + 0.18, z, 0xffe46b, 0.4, 7.6, 0.65, false);
          this.spawnStarburst(x, gy + 1.1, z, 0xffe875, 0.75, 3.6, 0.28);
          this.burstSparks(x, gy + 0.65, z, 28, 0xffe46b, 8.2, 0.55);
          this.burstSparks(x, gy + 0.65, z, 14, 0x1e2c54, 6.4, 0.48);
          this.spawnOfudaBurst(x, gy + 0.8, z, 12, 3.8, 3.8, 3.4, 0xffe89e);
          this.trySpawnOnomatopoeia('boom', x, gy + 3.6, z, 0.15, 1.4);
          this.onCameraShake?.(0.45);
          break;
        }
        case 'brush_gale': {
          const gy = this.getGroundHeight(x, z);
          // Spinning emerald-turquoise wind & sakura spiral vortex + Ofuda + ゴォォッ!!
          this.spawnEnsoRing(x, gy + 0.14, z, 0x46b5a7, 0.8, 10.5, 1.25, 4.2);
          this.spawnRing(x, gy + 0.22, z, 0xa8f5e6, 0.5, 8.8, 1.0, false);
          this.burstGaleVortex(x, gy + 0.35, z, 54, 40);
          this.spawnOfudaBurst(x, gy + 0.6, z, 14, 4.2, 3.4, 3.0, 0xd8fff6);
          this.trySpawnOnomatopoeia('gale', x, gy + 3.2, z, 0.2, 1.3);
          break;
        }
        case 'brush_sunrise': {
          this.spawnBrushSunrise(x, y, z);
          break;
        }
        case 'amaterasu_blessing': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.14, z, 0xffdf6b, 0.6, 6.4, 1.2, 1.8);
          this.burstSakuraPetals(x, gy + 0.8, z, 32, 4.6, 1.4);
          this.burstHealingMotes(x, gy + 0.5, z, 18, 4.0, 1.2);
          this.spawnOfudaBurst(x, gy + 0.7, z, 10, 2.8, 2.0, 2.8, 0xfff0b3);
          this.spawnOrigamiCranes(x, gy + 1.4, z, 5, 0xfff4cc);
          break;
        }
        case 'sunmo_gift': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.22, z, 0x47f0d6, 1.2, 26.0, 2.2, 1.4);
          this.spawnRing(x, gy + 0.18, z, 0xffe47a, 0.8, 22.0, 1.8, false);
          this.burstSakuraPetals(x, gy + 1.2, z, 65, 11.5, 2.0);
          this.burstJadeHealingMotes(x, gy + 0.8, z, 42, 10.0, 1.8);
          this.spawnOfudaBurst(x, gy + 0.9, z, 18, 6.0, 3.2, 3.6, 0xb8fff4);
          this.spawnOrigamiCranes(x, gy + 2.0, z, 8, 0xd8fff8);
          this.trySpawnOnomatopoeia('sunmo_peace', x, gy + 5.2, z, 0.2, 1.6);
          break;
        }
        case 'quest_accepted':
        case 'quest_updated': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.15, z, 0xffd95a, 0.6, 5.4, 1.0, 1.8);
          this.burstSparks(x, gy + 1.4, z, 18, 0xffe47a, 4.6, 0.75);
          break;
        }
        case 'quest_completed':
        case 'quest_samurai_depart': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.16, z, 0xffdf59, 0.8, 8.6, 1.4, 2.0);
          this.burstSparks(x, gy + 1.6, z, 32, 0xffe885, 6.5, 0.95);
          this.burstSakuraPetals(x, gy + 1.4, z, 42, 6.5, 1.6);
          this.spawnOrigamiCranes(x, gy + 1.8, z, 6, 0xfff2c2);
          if (ev.type === 'quest_completed') {
            this.trySpawnOnomatopoeia('quest_done', x, gy + 4.4, z, 0.2, 1.45);
          }
          break;
        }
        case 'quest_failed': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.16, z, 0xe02820, 0.8, 6.8, 1.1, -2.6);
          this.burstSparks(x, gy + 1.2, z, 24, 0xff4433, 5.8, 0.8);
          this.onCameraShake?.(0.32);
          break;
        }
        case 'shumon_raid': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.16, z, 0xff5a2a, 0.9, 7.6, 1.1, -2.2);
          this.burstSparks(x, gy + 1.3, z, 26, 0xff8038, 6.4, 0.78);
          this.spawnEdoShoutWave(x, gy + 0.28, z, 'shumon_raid', 0xff5a2a, 1.6, 0.4);
          this.onCameraShake?.(0.28);
          break;
        }
        case 'demon_possess': {
          this.spawnRequiemPossessBurst(x, y, z, 'demon_possess');
          break;
        }
        case 'demon_possess_emerge': {
          this.spawnRequiemPossessBurst(x, y, z, 'demon_possess_emerge');
          break;
        }
        case 'demon_jorogumo_morph': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.15, z, 0xb81024, 0.6, 5.2, 0.92, -3.0);
          this.spawnRing(x, gy + 0.12, z, 0x18080e, 0.5, 4.4, 0.8, false);
          this.burstSparks(x, y + 0.6, z, 22, 0xff2840, 5.8, 0.62);
          for (let c = 0; c < 5; c++) {
            const ang = (c / 5) * Math.PI * 2;
            this.spawnPaperCloud(
              x + Math.cos(ang) * 0.6,
              y + 0.4,
              z + Math.sin(ang) * 0.6,
              Math.cos(ang) * 1.8,
              1.2,
              Math.sin(ang) * 1.8,
              0.75,
              1.75,
              0.72,
              0x1a080e,
            );
          }
          this.trySpawnOnomatopoeia('demon_jorogumo_morph', x, y + 2.8, z, 0.2, 1.35);
          break;
        }
        case 'demon_jorogumo_impale': {
          const pairs = (ev.detail ?? '').split(';').filter((s) => s.includes(','));
          if (pairs.length > 0) {
            for (const p of pairs) {
              const [sx, sy, sz] = p.split(',').map(Number);
              if (Number.isFinite(sx) && Number.isFinite(sy) && Number.isFinite(sz)) {
                this.spawnEdoBloodSplash(sx!, sy!, sz!, 1.15, true);
                this.spawnStarburst(sx!, sy!, sz!, 0xff243c, 0.45, 2.2, 0.25);
                this.spawnSlashArc(sx!, sy!, sz!, 0x9b24ff, 1.4);
                this.burstSparks(sx!, sy!, sz!, 8, 0x3ee864, 4.2, 0.45);
              }
            }
          } else {
            this.spawnEdoBloodSplash(x, y, z, 1.25, true);
            this.spawnStarburst(x, y, z, 0xff243c, 0.5, 2.4, 0.26);
          }
          this.trySpawnOnomatopoeia('demon_jorogumo_impale', x, y + 2.2, z, 0.3, 1.2);
          break;
        }
        case 'demon_jorogumo_eat': {
          const gy = this.getGroundHeight(x, z);
          if (ev.detail === 'tick') {
            this.spawnEdoBloodSplash(x, gy + 0.4, z, 0.72, false);
            this.burstSparks(x, gy + 0.4, z, 6, 0xd81228, 3.6, 0.35);
          } else {
            this.spawnEdoBloodSplash(x, gy + 0.45, z, 1.45, true);
            this.spawnRing(x, gy + 0.1, z, 0x9c0a18, 0.4, 2.8, 0.65, false);
            this.burstSparks(x, gy + 0.45, z, 16, 0xe0162c, 5.2, 0.5);
            this.trySpawnOnomatopoeia('demon_jorogumo_eat', x, gy + 2.4, z, 0.3, 1.28);
          }
          break;
        }
        case 'demon_poison_tick': {
          this.burstSparks(x, y, z, 6, 0x3ee864, 3.2, 0.35);
          this.burstSparks(x, y, z, 4, 0x9b36ff, 2.8, 0.35);
          break;
        }
        case 'demon_ondeko_dance': {
          this.burstSparks(x, y, z, 5, 0x9efcff, 2.8, 0.36);
          this.burstSparks(x, y, z, 5, 0xff405c, 3.2, 0.38);
          this.trySpawnOnomatopoeia('demon_ondeko_dance', x, y + 2.1, z, 1.4, 0.95);
          break;
        }
        case 'demon_ondeko_spin': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.15, z, 0xffc838, 0.8, 3.4, 0.55, 4.8);
          this.spawnRing(x, gy + 0.12, z, 0xc81438, 0.6, 3.2, 0.5, false);
          for (let c = 0; c < 3; c++) {
            const ang = (c / 3) * Math.PI * 2 + performance.now() * 0.001 * 4.5;
            this.burstSparks(
              x + Math.cos(ang) * 1.4,
              gy + 0.75,
              z + Math.sin(ang) * 1.4,
              5,
              c % 2 === 0 ? 0xffd24a : 0xe0183c,
              4.2,
              0.38,
            );
          }
          this.trySpawnOnomatopoeia('demon_ondeko_spin', x, gy + 2.4, z, 1.5, 1.05);
          break;
        }
        case 'demon_suuiba_leap': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.14, z, 0xd40c24, 0.5, 3.8, 0.55, 3.4);
          this.burstSparks(x, gy + 0.5, z, 16, 0xff243c, 6.2, 0.48);
          this.spawnPaperCloud(x, gy + 0.35, z, 0, 1.2, 0, 0.65, 1.5, 0.55, 0x26080c);
          this.trySpawnOnomatopoeia('demon_suuiba_leap', x, gy + 2.4, z, 0.25, 1.22);
          break;
        }
        case 'demon_suuiba_blood_nova': {
          const gy = this.getGroundHeight(x, z);
          this.spawnEnsoRing(x, gy + 0.15, z, 0xb8081c, 0.6, 4.2, 0.72, 2.8);
          this.spawnEdoExplosion(x, gy + 0.85, z, 1.15, 0xff4858, 0x24040a, 2);
          this.spawnEdoBloodSplash(x, gy + 0.55, z, 1.55, true);
          this.spawnStarburst(x, gy + 0.85, z, 0xff1e34, 0.65, 3.0, 0.3);
          this.burstSparks(x, gy + 0.65, z, 20, 0xe01228, 6.2, 0.55);
          const [sx, sy, sz] = (ev.detail ?? '').split(',').map(Number);
          if (Number.isFinite(sx) && Number.isFinite(sy) && Number.isFinite(sz)) {
            for (let k = 0; k < 6; k++) {
              const ang = (k / 6) * Math.PI * 2;
              const wx = x + Math.cos(ang) * 1.6;
              const wz = z + Math.sin(ang) * 1.6;
              const dx = sx! - wx;
              const dy = sy! - (gy + 0.7);
              const dz = sz! - wz;
              this.spawnParticle(wx, gy + 0.7, wz, dx * 2.4, dy * 2.4 + 0.8, dz * 2.4, 0.42, 0.24, 0.04, 0, 0.2, 0xff1e38);
            }
          }
          this.trySpawnOnomatopoeia('demon_suuiba_blood_nova', x, gy + 2.6, z, 0.35, 1.32);
          this.onCameraShake?.(0.24);
          break;
        }
        default: {
          if ((ev.type as string) === 'demon_possess_cast') {
            const [tx, ty, tz] = (ev.detail ?? '').split(',').map(Number);
            if (Number.isFinite(tx) && Number.isFinite(ty) && Number.isFinite(tz)) {
              this.spawnShadowFiendPossessBeam(x, y, z, tx!, ty!, tz!);
            } else {
              this.spawnShadowFiendPossessBeam(x, y, z, x, y + 1.2, z);
            }
          }
          break;
        }
      }
    }
  }

  private trySpawnHealFloat(x: number, y: number, z: number, entityId?: number): void {
    const key =
      entityId !== undefined
        ? `id:${entityId}`
        : `pos:${Math.round(x * 0.5)},${Math.round(z * 0.5)}`;
    const last = this.healFloatThrottle.get(key);
    if (last !== undefined && this.vfxElapsedTime - last < 0.45) {
      return;
    }
    if (this.healFloatThrottle.size > 128) {
      this.healFloatThrottle.clear();
    }
    this.healFloatThrottle.set(key, this.vfxElapsedTime);
    this.spawnFloatingNumber(x, y + 1.45, z, '+HP', '#5ff2a8', 0.94);
  }

  private emitBuildingFires(
    dt: number,
    buildings: BuildingEntity[],
    isPosVisible?: (x: number, z: number) => boolean,
  ): void {
    this.burnAccum += dt;
    if (this.burnAccum < 0.09) return;
    this.burnAccum %= 0.09;

    const len = buildings.length;
    if (len === 0) return;

    const startIdx = this.buildingFireCursor % len;
    let emittedBuildings = 0;
    let scanned = 0;

    for (; scanned < len && emittedBuildings < 6; scanned++) {
      const b = buildings[(startIdx + scanned) % len]!;
      if (b.hp <= 0) continue;

      const isDemonBurn = Boolean(b.demonBurning);
      const hpRatio = b.maxHp > 0 ? b.hp / b.maxHp : 1;

      // Healthy (> 60% HP and not demonBurning): zero damage VFX
      if (!isDemonBurn && (!b.isConstructed || hpRatio > 0.6)) continue;
      if (isPosVisible && !isPosVisible(b.x, b.z)) continue;

      emittedBuildings++;

      const isStage2 = isDemonBurn || hpRatio <= 0.3;
      const spread = Math.max(0.8, b.radius * (isDemonBurn ? 0.78 : isStage2 ? 0.62 : 0.48));

      if (!isStage2) {
        // Stage 1 (30% < hpRatio <= 60%): Rising dark sumi-ink smoke plumes ONLY (0x5c544f -> 0x35302d)
        const smokeCount = hpRatio <= 0.45 ? 2 : 1;
        for (let k = 0; k < smokeCount; k++) {
          const fx = b.x + (Math.random() - 0.5) * spread * 2;
          const fz = b.z + (Math.random() - 0.5) * spread * 2;
          const fy = b.y + 0.85 + Math.random() * 0.95;
          const smokeColor = Math.random() < 0.5 ? 0x5c544f : 0x35302d;
          this.spawnPaperCloud(
            fx + (Math.random() - 0.5) * 0.28,
            fy,
            fz + (Math.random() - 0.5) * 0.28,
            (Math.random() - 0.5) * 0.55,
            1.8 + Math.random() * 0.6,
            (Math.random() - 0.5) * 0.55,
            1.35,
            0.46,
            1.36,
            smokeColor,
          );
        }
      } else {
        // Stage 2 (hpRatio <= 30% or demonBurning): Dense black ink smoke + Edo flame tongues + glowing ember sparks
        const damageSeverity = isDemonBurn ? 1.0 : Math.min(1, 1 - hpRatio / 0.3);
        const count = isDemonBurn ? 3 : 2;
        for (let k = 0; k < count; k++) {
          const fx = b.x + (Math.random() - 0.5) * spread * 2;
          const fz = b.z + (Math.random() - 0.5) * spread * 2;
          const fy = b.y + 0.65 + Math.random() * 1.15;

          this.spawnEdoFirePlume(
            fx,
            fy - 0.15,
            fz,
            (isDemonBurn ? 1.15 : 0.85) + damageSeverity * 0.55,
            isDemonBurn ? 0xff4020 : 0xffffff,
            false,
          );

          this.spawnParticle(
            fx,
            fy,
            fz,
            (Math.random() - 0.5) * 0.5,
            1.9 + Math.random() * 1.5,
            (Math.random() - 0.5) * 0.5,
            0.45 + Math.random() * 0.25,
            0.26 + damageSeverity * 0.2,
            0.03,
            -0.65,
            1.0,
            isDemonBurn
              ? Math.random() > 0.4
                ? 0xff3b18
                : 0xffaa28
              : Math.random() > 0.4
                ? 0xff7b1c
                : 0xffcc33,
          );

          this.spawnPaperCloud(
            fx + (Math.random() - 0.5) * 0.3,
            fy + 0.75,
            fz + (Math.random() - 0.5) * 0.3,
            (Math.random() - 0.5) * 0.65,
            2.0 + Math.random() * 0.9,
            (Math.random() - 0.5) * 0.65,
            1.35 + Math.random() * 0.35,
            0.52,
            isDemonBurn ? 1.78 : 1.52,
            isDemonBurn ? 0x221818 : Math.random() < 0.6 ? 0x35302d : 0x26211f,
          );
        }
      }
    }

    this.buildingFireCursor = (startIdx + scanned) % len;
  }

  private burstSakuraPetals(
    x: number,
    y: number,
    z: number,
    count: number,
    spreadSpeed: number,
    life: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.25 + Math.random() * 0.85) * spreadSpeed;
      const roll = Math.random();
      const hex = roll > 0.65 ? 0xffd6e6 : roll > 0.25 ? 0xffb3cd : 0xff8eb6;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 1.8,
        y + (Math.random() - 0.5) * 0.8,
        z + (Math.random() - 0.5) * 1.8,
        Math.cos(a) * spd,
        1.2 + Math.random() * 2.8,
        Math.sin(a) * spd,
        life * (0.7 + Math.random() * 0.6),
        0.22 + Math.random() * 0.14,
        0.04,
        1.2,
        1.6,
        hex,
      );
    }
  }

  private burstHealingMotes(
    x: number,
    y: number,
    z: number,
    count: number,
    radius: number,
    life: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius * 0.75;
      this.spawnParticle(
        x + Math.cos(a) * r,
        y + Math.random() * 0.5,
        z + Math.sin(a) * r,
        (Math.random() - 0.5) * 0.6,
        1.6 + Math.random() * 1.8,
        (Math.random() - 0.5) * 0.6,
        life * (0.75 + Math.random() * 0.5),
        0.16,
        0.02,
        -0.4,
        0.8,
        Math.random() > 0.4 ? 0xffe47a : 0xfff5c2,
      );
    }
  }

  private burstJadeHealingMotes(
    x: number,
    y: number,
    z: number,
    count: number,
    radius: number,
    life: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius * 0.78;
      const roll = Math.random();
      const hex = roll > 0.55 ? 0x72ebb8 : roll > 0.25 ? 0xffbdd2 : 0xd6fff0;
      this.spawnParticle(
        x + Math.cos(a) * r,
        y + Math.random() * 0.5,
        z + Math.sin(a) * r,
        (Math.random() - 0.5) * 0.5,
        1.5 + Math.random() * 1.6,
        (Math.random() - 0.5) * 0.5,
        life * (0.75 + Math.random() * 0.45),
        0.18,
        0.02,
        -0.45,
        0.8,
        hex,
      );
    }
  }

  private burstCrimsonPetalsAndInk(x: number, y: number, z: number): void {
    // 10 fluttering crimson/sakura petals
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.0 + Math.random() * 2.4;
      const roll = Math.random();
      const hex = roll > 0.5 ? 0xe0283c : roll > 0.2 ? 0xff6e8a : 0xffb3cd;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 0.6,
        y + Math.random() * 0.4,
        z + (Math.random() - 0.5) * 0.6,
        Math.cos(a) * spd,
        1.4 + Math.random() * 2.1,
        Math.sin(a) * spd,
        0.75 + Math.random() * 0.45,
        0.22 + Math.random() * 0.1,
        0.03,
        1.3,
        1.7,
        hex,
      );
    }
    // 6 jet-black sumi-e ink droplets
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 2.8;
      this.spawnParticle(
        x,
        y + 0.15,
        z,
        Math.cos(a) * spd,
        1.8 + Math.random() * 2.4,
        Math.sin(a) * spd,
        0.42 + Math.random() * 0.22,
        0.16,
        0.02,
        11.0,
        1.4,
        0x0e0b10,
      );
    }
  }

  private burstGaleVortex(x: number, y: number, z: number, windCount: number, petalCount: number): void {
    for (let i = 0; i < windCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.2 + Math.random() * 6.5;
      const slot = this.spawnParticle(
        x + Math.cos(a) * r,
        y + Math.random() * 1.2,
        z + Math.sin(a) * r,
        0,
        1.8 + Math.random() * 2.2,
        0,
        1.0 + Math.random() * 0.5,
        0.22 + Math.random() * 0.12,
        0.03,
        -0.3,
        0.5,
        Math.random() > 0.35 ? 0x46b5a7 : 0xa5f5e5,
      );
      slot.swirlCenterX = x;
      slot.swirlCenterZ = z;
      slot.swirlOmega = 5.4 + Math.random() * 2.5;
    }

    for (let i = 0; i < petalCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.4 + Math.random() * 7.0;
      const slot = this.spawnParticle(
        x + Math.cos(a) * r,
        y + Math.random() * 1.6,
        z + Math.sin(a) * r,
        0,
        1.3 + Math.random() * 1.8,
        0,
        1.2 + Math.random() * 0.5,
        0.20,
        0.04,
        0.2,
        0.6,
        Math.random() > 0.45 ? 0xffbdd2 : 0xffd9e8,
      );
      slot.swirlCenterX = x;
      slot.swirlCenterZ = z;
      slot.swirlOmega = 4.6 + Math.random() * 2.2;
    }
  }

  private burstSparks(
    x: number,
    y: number,
    z: number,
    count: number,
    hex: number,
    speed: number,
    life: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.65) * speed;
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(a) * spd,
        1.5 + Math.random() * speed * 0.7,
        Math.sin(a) * spd,
        life * (0.75 + Math.random() * 0.5),
        0.13,
        0.01,
        12.0,
        1.5,
        hex,
      );
    }
  }

  private burstDebris(
    x: number,
    y: number,
    z: number,
    count: number,
    hex: number,
    speed: number,
    life: number,
    size: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 0.4,
        y,
        z + (Math.random() - 0.5) * 0.4,
        Math.cos(a) * spd,
        2.5 + Math.random() * speed * 0.85,
        Math.sin(a) * spd,
        life * (0.75 + Math.random() * 0.5),
        size * (0.7 + Math.random() * 0.6),
        size * 0.25,
        16.0,
        0.8,
        hex,
      );
    }
  }

  private burstDust(
    x: number,
    y: number,
    z: number,
    count: number,
    hex: number,
    speed: number,
    life: number,
    size: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = Math.random() * speed;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 0.6,
        y,
        z + (Math.random() - 0.5) * 0.6,
        Math.cos(a) * spd,
        0.8 + Math.random() * 1.4,
        Math.sin(a) * spd,
        life * (0.8 + Math.random() * 0.4),
        size * 0.55,
        size * 1.45,
        -0.5,
        2.2,
        hex,
      );
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    sizeStart: number,
    sizeEnd: number,
    gravity: number,
    drag: number,
    hex: number,
  ): ParticleSlot {
    const slot = this.particles[this.particleCursor]!;
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = Math.max(0.05, life);
    slot.sizeStart = sizeStart;
    slot.sizeEnd = sizeEnd;
    slot.gravity = gravity;
    slot.drag = drag;
    slot.rotX = Math.random() * Math.PI * 2;
    slot.rotY = Math.random() * Math.PI * 2;
    slot.rotZ = Math.random() * Math.PI * 2;
    slot.spin = (Math.random() - 0.5) * 8;
    slot.swirlCenterX = 0;
    slot.swirlCenterZ = 0;
    slot.swirlOmega = 0;
    slot.color.setHex(hex);
    return slot;
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      dirty = true;

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.position.set(0, -500, 0);
        this.dummy.scale.set(0.0001, 0.0001, 0.0001);
        this.dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      if (p.swirlOmega !== 0) {
        const dx = p.x - p.swirlCenterX;
        const dz = p.z - p.swirlCenterZ;
        const ang = p.swirlOmega * dt;
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        p.x = p.swirlCenterX + dx * cs - dz * sn;
        p.z = p.swirlCenterZ + dx * sn + dz * cs;
      }

      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.vy = p.vy * damp - p.gravity * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rotX += p.spin * dt;
      p.rotY += p.spin * 0.7 * dt;

      const t = p.age / p.life;
      const s = p.sizeStart + (p.sizeEnd - p.sizeStart) * t;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();

      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }

    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private spawnPaperCloud(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    sizeStart: number,
    sizeEnd: number,
    hex: number,
  ): void {
    const slot = this.paperClouds[this.paperCloudCursor]!;
    this.paperCloudCursor = (this.paperCloudCursor + 1) % MAX_PAPER_CLOUDS;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = Math.max(0.08, life);
    slot.sizeStart = sizeStart;
    slot.sizeEnd = sizeEnd;
    // Start tilted toward isometric view so the ukiyo-e cloud silhouette reads crisply
    slot.rotX = -0.58 + (Math.random() - 0.5) * 0.45;
    slot.rotY = Math.random() * Math.PI * 2;
    slot.rotZ = (Math.random() - 0.5) * 0.45;
    slot.spinX = (Math.random() - 0.5) * 1.4;
    slot.spinY = (Math.random() - 0.5) * 2.2;
    slot.spinZ = (Math.random() - 0.5) * 1.2;
    slot.color.setHex(hex);
  }

  private updatePaperClouds(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_PAPER_CLOUDS; i++) {
      const c = this.paperClouds[i]!;
      if (!c.active) continue;
      dirty = true;

      c.age += dt;
      if (c.age >= c.life) {
        c.active = false;
        this.dummy.position.set(0, -500, 0);
        this.dummy.scale.set(0.0001, 0.0001, 0.0001);
        this.dummy.updateMatrix();
        this.paperCloudMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const damp = Math.max(0, 1 - 1.9 * dt);
      c.vx *= damp;
      c.vz *= damp;
      c.vy = c.vy * damp + 0.35 * dt;

      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.rotX += c.spinX * dt;
      c.rotY += c.spinY * dt;
      c.rotZ += c.spinZ * dt;

      const t = c.age / c.life;
      let scale: number;
      if (t < 0.16) {
        const k = t / 0.16;
        scale = c.sizeStart * (0.35 + 0.65 * (1 - (1 - k) * (1 - k)));
      } else if (t > 0.72) {
        const k = (t - 0.72) / 0.28;
        const base = c.sizeStart + (c.sizeEnd - c.sizeStart) * t;
        scale = Math.max(0.0001, base * (1 - k * k));
      } else {
        scale = c.sizeStart + (c.sizeEnd - c.sizeStart) * t;
      }

      this.dummy.position.set(c.x, c.y, c.z);
      this.dummy.rotation.set(c.rotX, c.rotY, c.rotZ);
      this.dummy.scale.set(scale, scale, scale);
      this.dummy.updateMatrix();

      this.paperCloudMesh.setMatrixAt(i, this.dummy.matrix);
      this.paperCloudMesh.setColorAt(i, c.color);
    }

    if (dirty) {
      this.paperCloudMesh.instanceMatrix.needsUpdate = true;
      if (this.paperCloudMesh.instanceColor) {
        this.paperCloudMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private spawnEdoExplosion(
    x: number,
    y: number,
    z: number,
    scale = 1.0,
    tintHex = 0xffffff,
    smokeHex = 0x3b322e,
    cardCount = 3,
  ): void {
    const baseYaw = this.lastCameraYaw + (Math.random() - 0.5) * 0.45;
    for (let i = 0; i < cardCount; i++) {
      const slot = this.edoExplosionCards[this.edoExplosionCursor]!;
      this.edoExplosionCursor = (this.edoExplosionCursor + 1) % MAX_EXPLOSION_CARDS;

      const angleStep = (i / Math.max(1, cardCount)) * Math.PI;
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.32 * scale;
      slot.y = y + (Math.random() - 0.5) * 0.25 * scale;
      slot.z = z + (Math.random() - 0.5) * 0.32 * scale;
      slot.vx = (Math.random() - 0.5) * 0.9 * scale;
      slot.vy = (0.45 + Math.random() * 0.65) * scale;
      slot.vz = (Math.random() - 0.5) * 0.9 * scale;
      slot.age = 0;
      slot.life = 0.34 + i * 0.04 + Math.random() * 0.06;
      slot.baseScale = (1.35 + i * 0.18) * scale;
      slot.rotX = (i === 0 ? -0.35 : (Math.random() - 0.5) * 0.72);
      slot.rotY = baseYaw + angleStep;
      slot.rotZ = Math.random() * Math.PI * 2;
      slot.spinZ = (i % 2 === 0 ? 1 : -1) * (1.2 + Math.random() * 1.4);
      slot.color.setHex(tintHex);
    }

    // Curled ukiyo-e Hokusai ink-outlined paper smoke clouds (charcoal + cream washi highlights)
    const cloudCount = Math.min(6, Math.max(3, Math.round(2 + scale * 1.5)));
    for (let c = 0; c < cloudCount; c++) {
      const a = (c / cloudCount) * Math.PI * 2 + Math.random() * 0.45;
      const spd = (1.4 + Math.random() * 1.8) * Math.min(1.6, scale);
      this.spawnPaperCloud(
        x + Math.cos(a) * 0.38 * scale,
        y + 0.15 + Math.random() * 0.35 * scale,
        z + Math.sin(a) * 0.38 * scale,
        Math.cos(a) * spd,
        (0.9 + Math.random() * 1.0) * Math.min(1.5, scale),
        Math.sin(a) * spd,
        0.85 + Math.random() * 0.35,
        0.42 * Math.min(1.6, scale),
        1.25 * Math.min(1.75, scale),
        c % 3 === 0 ? 0xf5ead2 : smokeHex,
      );
    }

    // Glowing embers + burned washi scraps
    this.burstSparks(x, y + 0.1, z, Math.min(14, Math.round(6 + scale * 4)), 0xff9824, 5.4, 0.42);
    this.burstDebris(x, y + 0.1, z, Math.min(8, Math.round(3 + scale * 2)), 0x1c1514, 5.2, 0.72, 0.14);
    this.burstDebris(x, y + 0.15, z, Math.min(6, Math.round(2 + scale * 1.5)), 0xf2e4c8, 4.4, 0.85, 0.13);
  }

  private updateEdoExplosions(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_EXPLOSION_CARDS; i++) {
      const e = this.edoExplosionCards[i]!;
      if (!e.active) continue;
      dirty = true;

      e.age += dt;
      if (e.age >= e.life) {
        e.active = false;
        this.dummy.position.set(0, -500, 0);
        this.dummy.scale.set(0.0001, 0.0001, 0.0001);
        this.dummy.updateMatrix();
        this.edoExplosionMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const damp = Math.max(0, 1 - 3.6 * dt);
      e.vx *= damp;
      e.vy *= damp;
      e.vz *= damp;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;
      e.rotZ += e.spinZ * dt;

      const t = e.age / e.life;
      // Elastic comic squash-stretch pop -> diorama hold -> snappy paper pop-away
      let sx: number;
      let sy: number;
      if (t < 0.16) {
        const k = t / 0.16;
        const pop = 0.25 + 0.96 * (1 - (1 - k) * (1 - k));
        sx = e.baseScale * pop * 1.08;
        sy = e.baseScale * pop * 0.94;
      } else if (t < 0.68) {
        const k = (t - 0.16) / 0.52;
        const settle = 1.21 - 0.16 * Math.min(1, k * 2.2);
        sx = e.baseScale * settle;
        sy = e.baseScale * settle;
      } else {
        const k = (t - 0.68) / 0.32;
        const shrink = Math.max(0.0001, 1.05 * (1 - k * k));
        sx = e.baseScale * shrink;
        sy = e.baseScale * shrink;
      }

      this.dummy.position.set(e.x, e.y, e.z);
      this.dummy.rotation.set(e.rotX, e.rotY, e.rotZ);
      this.dummy.scale.set(sx, sy, 1);
      this.dummy.updateMatrix();

      this.edoExplosionMesh.setMatrixAt(i, this.dummy.matrix);
      this.edoExplosionMesh.setColorAt(i, e.color);
    }

    if (dirty) {
      this.edoExplosionMesh.instanceMatrix.needsUpdate = true;
      if (this.edoExplosionMesh.instanceColor) {
        this.edoExplosionMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private spawnEdoFirePlume(
    x: number,
    y: number,
    z: number,
    scale = 1.0,
    tintHex = 0xffffff,
    withSmoke = false,
  ): void {
    const count = scale > 1.25 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const slot = this.edoFlames[this.edoFlameCursor]!;
      this.edoFlameCursor = (this.edoFlameCursor + 1) % MAX_EDO_FLAMES;

      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.28 * scale;
      slot.y = y;
      slot.z = z + (Math.random() - 0.5) * 0.28 * scale;
      slot.vx = (Math.random() - 0.5) * 0.45;
      slot.vy = (1.15 + Math.random() * 0.85) * Math.max(0.75, scale * 0.85);
      slot.vz = (Math.random() - 0.5) * 0.45;
      slot.age = 0;
      slot.life = 0.44 + Math.random() * 0.26;
      slot.baseWidth = (0.72 + Math.random() * 0.34) * scale;
      slot.baseHeight = (0.95 + Math.random() * 0.42) * scale;
      slot.phase = Math.random() * Math.PI * 2;
      slot.swayFreq = 9.0 + Math.random() * 5.0;
      slot.yawOffset = (Math.random() - 0.5) * 0.55;
      slot.color.setHex(tintHex);
    }

    if (withSmoke) {
      this.spawnPaperCloud(
        x + (Math.random() - 0.5) * 0.25,
        y + 0.65 * scale,
        z + (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 0.6,
        1.5 + Math.random() * 0.7,
        (Math.random() - 0.5) * 0.6,
        1.05,
        0.38 * scale,
        1.1 * scale,
        0x463b36,
      );
    }
  }

  private updateEdoFlames(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_EDO_FLAMES; i++) {
      const f = this.edoFlames[i]!;
      if (!f.active) continue;
      dirty = true;

      f.age += dt;
      if (f.age >= f.life) {
        f.active = false;
        this.dummy.position.set(0, -500, 0);
        this.dummy.scale.set(0.0001, 0.0001, 0.0001);
        this.dummy.updateMatrix();
        this.edoFlameMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      // Smooth upward drift + 15fps comic step-rise flicker
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;

      const t = f.age / f.life;
      const stepAge = Math.floor(f.age * 15) / 15;
      const sway = Math.sin(stepAge * f.swayFreq + f.phase);
      const scalePop = t < 0.15 ? 0.35 + (t / 0.15) * 0.72 : t > 0.65 ? Math.max(0.0001, 1 - (t - 0.65) / 0.35) : 1.0;
      const w = Math.max(0.0001, f.baseWidth * scalePop * (1.0 - t * 0.22 + sway * 0.08));
      const h = Math.max(0.0001, f.baseHeight * scalePop * (0.95 + t * 0.36 - sway * 0.06));

      this.dummy.position.set(f.x, f.y, f.z);
      this.dummy.rotation.set(-0.18, this.lastCameraYaw + f.yawOffset + sway * 0.18, sway * 0.22);
      this.dummy.scale.set(w, h, 1);
      this.dummy.updateMatrix();

      this.edoFlameMesh.setMatrixAt(i, this.dummy.matrix);
      this.edoFlameMesh.setColorAt(i, f.color);
    }

    if (dirty) {
      this.edoFlameMesh.instanceMatrix.needsUpdate = true;
      if (this.edoFlameMesh.instanceColor) {
        this.edoFlameMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private spawnEdoBloodSplash(
    x: number,
    y: number,
    z: number,
    intensity = 1.0,
    withGroundDecal = false,
  ): void {
    const cards = intensity >= 1.1 ? 3 : intensity >= 0.8 ? 2 : 1;
    const baseDir = Math.random() * Math.PI * 2;
    for (let i = 0; i < cards; i++) {
      const slot = this.edoBloodCards[this.edoBloodCursor]!;
      this.edoBloodCursor = (this.edoBloodCursor + 1) % MAX_EDO_BLOOD;

      const ang = baseDir + (i - (cards - 1) * 0.5) * 0.95 + (Math.random() - 0.5) * 0.4;
      const spd = (1.6 + Math.random() * 2.1) * Math.min(1.4, intensity);
      slot.active = true;
      slot.x = x + Math.cos(ang) * 0.16;
      slot.y = y + (Math.random() - 0.3) * 0.2;
      slot.z = z + Math.sin(ang) * 0.16;
      slot.vx = Math.cos(ang) * spd;
      slot.vy = (1.2 + Math.random() * 1.4) * Math.min(1.3, intensity);
      slot.vz = Math.sin(ang) * spd;
      slot.age = 0;
      slot.life = 0.28 + Math.random() * 0.12;
      slot.baseScale = (0.72 + Math.random() * 0.26) * Math.min(1.5, Math.max(0.65, intensity));
      slot.rotZ = ang + (Math.random() - 0.5) * 0.6;
      slot.yawOffset = (Math.random() - 0.5) * 0.9;
      slot.gravity = 5.2;
      slot.color.setHex(i === 0 ? 0xffffff : 0xebd8d8);
    }

    // Dark cinnabar & sumi-ink directional fude droplets
    const dropCount = intensity >= 1.1 ? 7 : 4;
    for (let d = 0; d < dropCount; d++) {
      const a = baseDir + (Math.random() - 0.5) * 1.6;
      const spd = (2.2 + Math.random() * 3.0) * Math.min(1.35, intensity);
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(a) * spd,
        1.4 + Math.random() * 2.2,
        Math.sin(a) * spd,
        0.34 + Math.random() * 0.18,
        0.13,
        0.02,
        11.5,
        1.4,
        d % 3 === 0 ? 0x100a0e : 0x991218,
      );
    }

    if (withGroundDecal) {
      this.spawnEdoBloodDecal(x + (Math.random() - 0.5) * 0.4, z + (Math.random() - 0.5) * 0.4, 0.78 + intensity * 0.42);
    }
  }

  private updateEdoBlood(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_EDO_BLOOD; i++) {
      const b = this.edoBloodCards[i]!;
      if (!b.active) continue;
      dirty = true;

      b.age += dt;
      if (b.age >= b.life) {
        b.active = false;
        this.dummy.position.set(0, -500, 0);
        this.dummy.scale.set(0.0001, 0.0001, 0.0001);
        this.dummy.updateMatrix();
        this.edoBloodMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const damp = Math.max(0, 1 - 3.4 * dt);
      b.vx *= damp;
      b.vz *= damp;
      b.vy -= b.gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;

      const t = b.age / b.life;
      const pop = t < 0.18 ? 0.35 + (t / 0.18) * 0.85 : t > 0.6 ? Math.max(0.0001, 1.2 * (1 - (t - 0.6) / 0.4)) : 1.2;
      const sx = b.baseScale * pop * (1 + t * 0.25);
      const sy = b.baseScale * pop;

      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(-0.42, this.lastCameraYaw + b.yawOffset, b.rotZ);
      this.dummy.scale.set(sx, sy, 1);
      this.dummy.updateMatrix();

      this.edoBloodMesh.setMatrixAt(i, this.dummy.matrix);
      this.edoBloodMesh.setColorAt(i, b.color);
    }

    if (dirty) {
      this.edoBloodMesh.instanceMatrix.needsUpdate = true;
      if (this.edoBloodMesh.instanceColor) {
        this.edoBloodMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private spawnEdoBloodDecal(x: number, z: number, scale = 1.0): void {
    const slot = this.edoBloodDecals[this.edoBloodDecalCursor]!;
    this.edoBloodDecalCursor = (this.edoBloodDecalCursor + 1) % MAX_BLOOD_DECALS;

    const gy = this.getGroundHeight(x, z);
    slot.active = true;
    slot.age = 0;
    slot.life = 2.6;
    slot.baseScale = scale * (0.85 + Math.random() * 0.35);
    slot.mat.opacity = 0.88;
    slot.mesh.position.set(x, gy + 0.04, z);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mesh.scale.setScalar(slot.baseScale * 0.4);
    slot.mesh.visible = true;
  }

  private updateEdoBloodDecals(dt: number): void {
    for (let i = 0; i < MAX_BLOOD_DECALS; i++) {
      const d = this.edoBloodDecals[i]!;
      if (!d.active) continue;

      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }

      const t = d.age / d.life;
      if (t < 0.05) {
        const k = t / 0.05;
        d.mesh.scale.setScalar(d.baseScale * (0.4 + 0.6 * k));
      } else {
        d.mesh.scale.setScalar(d.baseScale);
      }
      d.mat.opacity = t < 0.2 ? 0.88 : Math.max(0, 0.88 * (1 - (t - 0.2) / 0.8));
    }
  }

  private spawnEdoShoutWave(
    x: number,
    y: number,
    z: number,
    kind: OnomatopoeiaKind,
    colorHex = 0xffd24a,
    scale = 1.0,
    cooldown = 0.6,
  ): void {
    const slot = this.edoShoutRings[this.edoShoutRingCursor]!;
    this.edoShoutRingCursor = (this.edoShoutRingCursor + 1) % MAX_SHOUT_RINGS;

    slot.active = true;
    slot.age = 0;
    slot.life = 0.44;
    slot.startScale = 0.42 * scale;
    slot.endScale = 2.35 * 0.72 * scale;
    slot.spinSpeed = (Math.random() > 0.5 ? 1 : -1) * 2.2;
    slot.mat.color.setHex(0xffffff);
    slot.mat.opacity = 0.72;
    slot.group.position.set(x, y, z);
    slot.group.rotation.y = this.lastCameraYaw;
    slot.groundMesh.rotation.y = Math.random() * Math.PI * 2;
    slot.airMesh.rotation.z = (Math.random() - 0.5) * 0.5;
    slot.group.scale.setScalar(slot.startScale);
    slot.group.visible = true;

    // Expanding sound-wave arcs (calligraphy ring + sumi-ink echo)
    this.spawnRing(x, y + 0.06, z, colorHex, 0.45 * scale, 3.6 * scale, 0.48, false);
    this.spawnRing(x, y + 0.04, z, 0x120c10, 0.55 * scale, 4.1 * scale, 0.54, false);

    // Upgraded Edo woodblock comic cry plaque
    this.trySpawnOnomatopoeia(
      kind,
      x,
      y + 2.35 * Math.max(0.85, scale * 0.78),
      z,
      cooldown,
      Math.min(1.55, Math.max(0.8, scale)),
    );
  }

  private updateEdoShoutRings(dt: number): void {
    for (let i = 0; i < MAX_SHOUT_RINGS; i++) {
      const s = this.edoShoutRings[i]!;
      if (!s.active) continue;

      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        s.group.visible = false;
        continue;
      }

      const t = s.age / s.life;
      const easeOut = 1 - Math.pow(1 - t, 2.4);
      const sc = s.startScale + (s.endScale - s.startScale) * easeOut;
      s.group.scale.setScalar(sc);
      s.group.rotation.y = this.lastCameraYaw;
      s.groundMesh.rotation.y += s.spinSpeed * dt;
      s.airMesh.rotation.z += s.spinSpeed * 0.65 * dt;
      s.mat.opacity = (1 - t * t) * 0.72;
    }
  }

  private spawnOfudaBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    radius: number,
    speed: number,
    upward: number,
    hexTint = 0xffffff,
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.ofudaSlots[this.ofudaCursor]!;
      this.ofudaCursor = (this.ofudaCursor + 1) % MAX_OFUDA;

      const a = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.55;
      const r = Math.sqrt(Math.random()) * radius * 0.65;
      const spd = (0.45 + Math.random() * 0.65) * speed;

      slot.active = true;
      slot.centerX = x;
      slot.centerZ = z;
      slot.x = x + Math.cos(a) * r;
      slot.y = y + Math.random() * 0.55;
      slot.z = z + Math.sin(a) * r;
      slot.vx = Math.cos(a) * spd;
      slot.vy = upward * (0.7 + Math.random() * 0.6);
      slot.vz = Math.sin(a) * spd;
      slot.age = 0;
      slot.life = 1.1 + Math.random() * 0.65;
      slot.baseScale = 0.85 + Math.random() * 0.45;
      slot.rotX = (Math.random() - 0.5) * 0.8;
      slot.rotY = Math.random() * Math.PI * 2;
      slot.rotZ = (Math.random() - 0.5) * 0.6;
      slot.phase = Math.random() * Math.PI * 2;
      slot.flutterFreq = 6.0 + Math.random() * 4.5;
      slot.swirlOmega = (Math.random() > 0.5 ? 1 : -1) * (1.2 + Math.random() * 1.4);
      slot.color.setHex(hexTint);
    }
  }

  private updateOfuda(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_OFUDA; i++) {
      const f = this.ofudaSlots[i]!;
      if (!f.active) continue;
      dirty = true;

      f.age += dt;
      if (f.age >= f.life) {
        f.active = false;
        this.dummy.position.set(0, -500, 0);
        this.dummy.scale.set(0.0001, 0.0001, 0.0001);
        this.dummy.updateMatrix();
        this.ofudaMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      // Gentle upward spiral + papery air drag
      const dx = f.x - f.centerX;
      const dz = f.z - f.centerZ;
      const ang = f.swirlOmega * dt;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      f.x = f.centerX + dx * cs - dz * sn;
      f.z = f.centerZ + dx * sn + dz * cs;

      const damp = Math.max(0, 1 - 2.6 * dt);
      f.vx *= damp;
      f.vz *= damp;
      f.vy = f.vy * Math.max(0, 1 - 1.4 * dt) + 0.18 * dt;

      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;

      // Fluttering paper twist
      const flutter = Math.sin(f.age * f.flutterFreq + f.phase);
      const twist = Math.cos(f.age * (f.flutterFreq * 0.72) + f.phase);

      const t = f.age / f.life;
      const scaleMult = t < 0.12 ? t / 0.12 : t > 0.72 ? Math.max(0.0001, 1 - (t - 0.72) / 0.28) : 1.0;
      const s = f.baseScale * scaleMult;

      this.dummy.position.set(f.x, f.y, f.z);
      this.dummy.rotation.set(f.rotX + flutter * 0.55, f.rotY + f.age * 2.8, f.rotZ + twist * 0.45);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();

      this.ofudaMesh.setMatrixAt(i, this.dummy.matrix);
      this.ofudaMesh.setColorAt(i, f.color);
    }

    if (dirty) {
      this.ofudaMesh.instanceMatrix.needsUpdate = true;
      if (this.ofudaMesh.instanceColor) {
        this.ofudaMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private spawnOrigamiCranes(x: number, y: number, z: number, count: number, hexTint = 0xffffff): void {
    for (let i = 0; i < count; i++) {
      const slot = this.origamiCranes[this.origamiCraneCursor]!;
      this.origamiCraneCursor = (this.origamiCraneCursor + 1) % MAX_ORIGAMI_CRANES;

      slot.active = true;
      slot.centerX = x;
      slot.centerZ = z;
      slot.y = y + Math.random() * 0.5;
      slot.radius = 0.7 + Math.random() * 0.85;
      slot.angle = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.4;
      slot.angularSpeed = (i % 2 === 0 ? 1 : -1) * (1.25 + Math.random() * 0.65);
      slot.climbSpeed = 1.45 + Math.random() * 0.75;
      slot.bankAngle = slot.angularSpeed > 0 ? -0.28 : 0.28;
      slot.age = 0;
      slot.life = 2.6 + Math.random() * 0.8;
      slot.baseScale = 0.9 + Math.random() * 0.35;
      slot.phase = Math.random() * Math.PI * 2;
      slot.color.setHex(hexTint);
    }
  }

  private updateOrigamiCranes(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_ORIGAMI_CRANES; i++) {
      const c = this.origamiCranes[i]!;
      if (!c.active) continue;
      dirty = true;

      c.age += dt;
      if (c.age >= c.life) {
        c.active = false;
        this.dummy.position.set(0, -500, 0);
        this.dummy.scale.set(0.0001, 0.0001, 0.0001);
        this.dummy.updateMatrix();
        this.origamiCraneMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      c.angle += c.angularSpeed * dt;
      c.radius += 0.55 * dt;
      c.y += c.climbSpeed * dt;

      const px = c.centerX + Math.cos(c.angle) * c.radius;
      const pz = c.centerZ + Math.sin(c.angle) * c.radius;
      const bobY = Math.sin(c.age * 5.2 + c.phase) * 0.12;

      // Tangent heading along circular ascent
      const dirSign = c.angularSpeed >= 0 ? 1 : -1;
      const vx = -Math.sin(c.angle) * dirSign;
      const vz = Math.cos(c.angle) * dirSign;
      const heading = Math.atan2(vx, vz);

      const t = c.age / c.life;
      let scaleMult = 1.0;
      if (t < 0.14) {
        scaleMult = t / 0.14;
      } else if (t > 0.78) {
        scaleMult = Math.max(0.0001, 1 - (t - 0.78) / 0.22);
      }
      const s = c.baseScale * scaleMult;

      this.dummy.position.set(px, c.y + bobY, pz);
      this.dummy.rotation.set(-0.22 + Math.sin(c.age * 4.2 + c.phase) * 0.08, heading, c.bankAngle);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();

      this.origamiCraneMesh.setMatrixAt(i, this.dummy.matrix);
      this.origamiCraneMesh.setColorAt(i, c.color);
    }

    if (dirty) {
      this.origamiCraneMesh.instanceMatrix.needsUpdate = true;
      if (this.origamiCraneMesh.instanceColor) {
        this.origamiCraneMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    hex: number,
    startScale: number,
    endScale: number,
    life: number,
    showChevron: boolean,
  ): void {
    const r = this.rings[this.ringCursor]!;
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;

    r.active = true;
    r.age = 0;
    r.life = life;
    r.startScale = startScale;
    r.endScale = endScale;
    r.showChevron = showChevron;
    r.isEnso = false;
    r.spinSpeed = 0;
    r.mat.color.setHex(hex);
    r.mat.opacity = 0.95;
    r.ringMesh.visible = true;
    r.chevronMesh.visible = showChevron;
    r.ensoMesh.visible = false;
    r.group.position.set(x, y, z);
    r.group.rotation.y = 0;
    r.group.scale.setScalar(startScale);
    r.group.visible = true;
  }

  private spawnEnsoRing(
    x: number,
    y: number,
    z: number,
    hex: number,
    startScale: number,
    endScale: number,
    life: number,
    spinSpeed: number,
  ): void {
    const r = this.rings[this.ringCursor]!;
    this.ringCursor = (this.ringCursor + 1) % MAX_RINGS;

    r.active = true;
    r.age = 0;
    r.life = life;
    r.startScale = startScale;
    r.endScale = endScale;
    r.showChevron = false;
    r.isEnso = true;
    r.spinSpeed = spinSpeed;
    r.ensoMat.color.setHex(hex);
    r.ensoMat.opacity = 0.96;
    r.ringMesh.visible = false;
    r.chevronMesh.visible = false;
    r.ensoMesh.visible = true;
    r.group.position.set(x, y, z);
    r.group.rotation.y = Math.random() * Math.PI * 2;
    r.group.scale.setScalar(startScale);
    r.group.visible = true;
  }

  private updateRings(dt: number): void {
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = this.rings[i]!;
      if (!r.active) continue;

      r.age += dt;
      if (r.age >= r.life) {
        r.active = false;
        r.group.visible = false;
        continue;
      }

      const t = r.age / r.life;
      const easeOut = 1 - (1 - t) * (1 - t);
      const scale = r.startScale + (r.endScale - r.startScale) * easeOut;
      r.group.scale.setScalar(scale);
      if (r.isEnso) {
        r.ensoMat.opacity = (1 - t) * 0.96;
        r.group.rotation.y += dt * r.spinSpeed;
      } else {
        r.mat.opacity = (1 - t) * 0.92;
        if (r.showChevron) {
          r.chevronMesh.rotation.y += dt * 3.5;
        }
      }
    }
  }

  private spawnLightningBolt(x: number, y: number, z: number): void {
    const b = this.bolts[this.boltCursor]!;
    this.boltCursor = (this.boltCursor + 1) % MAX_BOLTS;

    b.active = true;
    b.age = 0;
    b.life = 0.45;
    b.coreMat.opacity = 1.0;
    b.inkMat.opacity = 0.95;
    b.group.position.set(x, y, z);
    b.group.rotation.y = Math.random() * Math.PI * 2;
    b.group.scale.set(1.1, 1.0, 1.1);
    b.group.visible = true;
  }

  private updateBolts(dt: number): void {
    for (let i = 0; i < MAX_BOLTS; i++) {
      const b = this.bolts[i]!;
      if (!b.active) continue;

      b.age += dt;
      if (b.age >= b.life) {
        b.active = false;
        b.group.visible = false;
        continue;
      }

      const t = b.age / b.life;
      const flicker = Math.sin(b.age * 70) > -0.3 ? 1.0 : 0.45;
      const fade = (1 - t) * (1 - t);
      b.coreMat.opacity = fade * flicker;
      b.inkMat.opacity = fade * 0.92;
      const width = 1.0 - t * 0.55;
      b.group.scale.set(width, 1, width);
    }
  }

  private spawnSlashArc(x: number, y: number, z: number, edgeHex: number, scaleMult = 1.0): void {
    const s = this.slashes[this.slashCursor]!;
    this.slashCursor = (this.slashCursor + 1) % MAX_SLASHES;

    s.active = true;
    s.age = 0;
    s.life = 0.24;
    s.sweepDir = Math.random() > 0.5 ? 1 : -1;
    s.startScale = 0.72 * scaleMult;
    s.endScale = 1.48 * scaleMult;
    s.coreMat.opacity = 0.96;
    s.edgeMat.color.setHex(edgeHex);
    s.edgeMat.opacity = 0.98;
    s.group.position.set(x, y, z);
    s.group.rotation.set(
      (Math.random() - 0.5) * 0.95,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * 0.95,
    );
    s.group.scale.setScalar(s.startScale);
    s.group.visible = true;
  }

  private updateSlashes(dt: number): void {
    for (let i = 0; i < MAX_SLASHES; i++) {
      const s = this.slashes[i]!;
      if (!s.active) continue;

      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        s.group.visible = false;
        continue;
      }

      const t = s.age / s.life;
      const easeOut = 1 - (1 - t) * (1 - t);
      const scale = s.startScale + (s.endScale - s.startScale) * easeOut;
      s.group.scale.setScalar(scale);
      s.group.rotation.y += s.sweepDir * dt * 8.5;
      const alpha = (1 - t) * (1 - t * 0.4);
      s.coreMat.opacity = alpha * 0.95;
      s.edgeMat.opacity = alpha;
    }
  }

  private spawnStarburst(
    x: number,
    y: number,
    z: number,
    flashHex: number,
    startScale: number,
    endScale: number,
    life: number,
  ): void {
    const sb = this.starbursts[this.starburstCursor]!;
    this.starburstCursor = (this.starburstCursor + 1) % MAX_STARBURSTS;

    sb.active = true;
    sb.age = 0;
    sb.life = life;
    sb.startScale = startScale;
    sb.endScale = endScale;
    sb.flashMat.color.setHex(flashHex);
    sb.flashMat.opacity = 1.0;
    sb.inkMat.opacity = 0.95;
    sb.group.position.set(x, y, z);
    sb.group.rotation.set(
      (Math.random() - 0.5) * 0.45,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * 0.45,
    );
    sb.group.scale.setScalar(startScale);
    sb.group.visible = true;
  }

  private updateStarbursts(dt: number): void {
    for (let i = 0; i < MAX_STARBURSTS; i++) {
      const sb = this.starbursts[i]!;
      if (!sb.active) continue;

      sb.age += dt;
      if (sb.age >= sb.life) {
        sb.active = false;
        sb.group.visible = false;
        continue;
      }

      const t = sb.age / sb.life;
      const snap = 1 - Math.pow(1 - t, 3);
      const scale = sb.startScale + (sb.endScale - sb.startScale) * snap;
      sb.group.scale.setScalar(scale);
      sb.group.rotation.y += dt * 3.2;
      const fade = 1 - t * t;
      sb.flashMat.opacity = fade;
      sb.inkMat.opacity = fade * 0.92;
    }
  }

  private trySpawnOnomatopoeia(
    kind: OnomatopoeiaKind,
    x: number,
    y: number,
    z: number,
    cooldownSeconds: number,
    scaleMult = 1.0,
  ): void {
    if (this.onomatopoeiaCooldowns[kind] > 0) return;
    this.onomatopoeiaCooldowns[kind] = cooldownSeconds;

    const slot = this.onomatopoeiaPool[this.onomatopoeiaCursor]!;
    this.onomatopoeiaCursor = (this.onomatopoeiaCursor + 1) % MAX_ONOMATOPOEIA;

    slot.active = true;
    slot.age = 0;
    slot.life = 0.75 * 0.85;
    slot.baseWidth = 3.5 * 0.56 * scaleMult;
    slot.baseHeight = 1.75 * 0.56 * scaleMult;
    slot.vy = 1.45;
    slot.mat.map = this.onomatopoeiaTextures[kind];
    slot.mat.opacity = 1.0;
    slot.mat.needsUpdate = true;
    slot.sprite.position.set(
      x + (Math.random() - 0.5) * 0.9,
      y + 0.35,
      z + (Math.random() - 0.5) * 0.9,
    );
    slot.sprite.scale.set(slot.baseWidth * 0.3, slot.baseHeight * 0.3, 1);
    slot.sprite.visible = true;
  }

  private updateOnomatopoeia(dt: number): void {
    for (let i = 0; i < MAX_ONOMATOPOEIA; i++) {
      const slot = this.onomatopoeiaPool[i]!;
      if (!slot.active) continue;

      slot.age += dt;
      if (slot.age >= slot.life) {
        slot.active = false;
        slot.sprite.visible = false;
        continue;
      }

      const t = slot.age / slot.life;
      // Snappy elastic comic squash-stretch pop-in: 0.25 -> 1.12 -> 0.96 -> 1.0
      let bounceX: number;
      let bounceY: number;
      if (t < 0.14) {
        const k = t / 0.14;
        const ease = 1 - (1 - k) * (1 - k);
        bounceX = 0.25 + (1.12 - 0.25) * ease;
        bounceY = 0.25 + (1.06 - 0.25) * ease;
      } else if (t < 0.28) {
        const k = (t - 0.14) / 0.14;
        bounceX = 1.12 + (0.96 - 1.12) * k;
        bounceY = 1.06 + (1.02 - 1.06) * k;
      } else if (t < 0.40) {
        const k = (t - 0.28) / 0.12;
        bounceX = 0.96 + (1.0 - 0.96) * k;
        bounceY = 1.02 + (1.0 - 1.02) * k;
      } else {
        bounceX = 1.0;
        bounceY = 1.0;
      }

      slot.sprite.position.y += slot.vy * (1 - t * 0.65) * dt;
      slot.sprite.scale.set(slot.baseWidth * bounceX, slot.baseHeight * bounceY, 1);
      slot.mat.opacity = t > 0.7 ? Math.max(0, 1 - (t - 0.7) / 0.3) : 1.0;
    }
  }

  private updateFloatNumbers(dt: number): void {
    for (let i = 0; i < MAX_FLOAT_NUMBERS; i++) {
      const slot = this.floatNumberPool[i]!;
      if (!slot.active) continue;

      slot.age += dt;
      if (slot.age >= slot.life) {
        slot.active = false;
        slot.sprite.visible = false;
        continue;
      }

      // Ease-Out-Back pop-in (0..0.11s)
      const popT = Math.min(1, slot.age / 0.11);
      let popScale = 1.0;
      if (popT < 1) {
        const c1 = 1.70158;
        const c3 = c1 + 1;
        const u = popT - 1;
        popScale = Math.max(0.05, 1 + c3 * u * u * u + c1 * u * u);
      }

      // Ballistic upward float (vy0 = 2.4, gravity = -2.6)
      slot.vy += -2.6 * dt;
      slot.sprite.position.y += slot.vy * dt;
      slot.sprite.scale.set(slot.baseWidth * popScale, slot.baseHeight * popScale, 1);

      // Quadratic alpha fade after 55% life
      const t = slot.age / slot.life;
      if (t > 0.55) {
        const fadeT = (t - 0.55) / 0.45;
        slot.mat.opacity = Math.max(0, 1 - fadeT * fadeT);
      } else {
        slot.mat.opacity = 1.0;
      }
    }
  }

  private updateScorchDecals(dt: number): void {
    for (let i = 0; i < MAX_SCORCH_DECALS; i++) {
      const d = this.scorchDecals[i]!;
      if (!d.active) continue;

      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }

      // Hold 0.85 opacity for 8s, fade smoothly over remaining 6s
      if (d.age <= 8.0) {
        d.mat.opacity = 0.85;
      } else {
        const fadeT = (d.age - 8.0) / 6.0;
        d.mat.opacity = Math.max(0, 0.85 * (1 - fadeT));
      }
    }
  }

  private updateCommandMarkers(dt: number): void {
    for (let i = 0; i < MAX_COMMAND_MARKERS; i++) {
      const m = this.commandMarkers[i]!;
      if (!m.active) continue;

      m.age += dt;
      if (m.age >= m.life) {
        m.active = false;
        m.group.visible = false;
        continue;
      }

      const t = m.age / m.life;
      const easeOut = 1 - (1 - t) * (1 - t);
      const alpha = Math.max(0, (1 - t * t) * 0.96);

      if (m.kind === 'move') {
        m.outerRing.scale.setScalar(1.45 - 1.12 * easeOut);
        m.innerRing.scale.setScalar(0.95 - 0.72 * easeOut);
        const dropT = Math.min(1, t * 1.45);
        const dropEase = dropT * dropT;
        m.chevronMesh.position.y =
          0.92 * (1 - dropEase) + 0.14 + Math.sin(t * Math.PI * 2.5) * 0.06 * (1 - t);
        m.chevronMesh.rotation.y += dt * 3.2;
        m.outerMat.opacity = alpha;
        m.innerMat.opacity = alpha * 0.85;
        m.accentMat.opacity = alpha;
      } else if (m.kind === 'attack') {
        m.outerRing.scale.setScalar(0.38 + 1.38 * easeOut);
        m.innerRing.scale.setScalar(0.24 + 1.05 * easeOut);
        const pulse =
          t < 0.25
            ? 1.38 - (t / 0.25) * 0.48
            : 0.9 + Math.sin(((t - 0.25) / 0.75) * Math.PI) * 0.24;
        m.crosshairMesh.scale.setScalar(pulse);
        m.outerMat.opacity = alpha;
        m.innerMat.opacity = alpha * 0.85;
        m.accentMat.opacity = Math.max(0, (1 - t) * 0.98);
      } else {
        m.outerRing.scale.setScalar(0.4 + 1.18 * easeOut);
        m.outerRing.position.y = 0.26 * easeOut;
        const pulseT = (t * 2) % 1;
        const pulseEase = 1 - (1 - pulseT) * (1 - pulseT);
        m.innerRing.scale.setScalar(0.24 + 0.95 * pulseEase);
        m.innerRing.position.y = 0.04 + 0.62 * easeOut;
        m.outerMat.opacity = alpha;
        m.innerMat.opacity = (1 - pulseT * 0.65) * alpha;
      }
    }
  }

  private syncOndekoSoulDrains(
    dt: number,
    units: UnitEntity[],
    isPosVisible?: (x: number, z: number) => boolean,
  ): void {
    this.soulDrainTime += dt;
    const t = this.soulDrainTime;

    this.ondekoById.clear();
    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      if (u.kind === 'demon_ondeko' && u.hp > 0 && u.garrisonedInId === null) {
        this.ondekoById.set(u.id, u);
      }
    }

    let usedSlots = 0;
    if (this.ondekoById.size > 0) {
      for (let i = 0; i < units.length && usedSlots < MAX_SOUL_DRAINS; i++) {
        const v = units[i]!;
        if (v.hp <= 0 || v.garrisonedInId !== null) continue;
        if ((v.danceTranceTimer ?? 0) <= 0 || v.danceDrainedById == null) continue;

        const ondeko = this.ondekoById.get(v.danceDrainedById);
        if (!ondeko) continue;
        if (isPosVisible && !isPosVisible(v.x, v.z) && !isPosVisible(ondeko.x, ondeko.z)) continue;

        const slot = this.soulDrains[usedSlots++]!;
        slot.active = true;
        slot.group.visible = true;

        const p0x = v.x;
        const p0y = v.y + 1.12;
        const p0z = v.z;
        const p3x = ondeko.x;
        const p3y = ondeko.y + 1.25;
        const p3z = ondeko.z;

        const dx = p3x - p0x;
        const dz = p3z - p0z;
        const dist = Math.hypot(dx, dz);
        const perpX = dist > 1e-4 ? -dz / dist : 1;
        const perpZ = dist > 1e-4 ? dx / dist : 0;
        const seed = (v.id * 1.37 + ondeko.id * 0.73) % 10.0;

        const archH = 1.22 + Math.min(0.55, dist * 0.12);
        const swirl1 = Math.sin(t * 2.7 + seed) * (0.38 + dist * 0.045);
        const swirl2 = Math.cos(t * 2.3 + seed * 1.7) * (0.34 + dist * 0.04);

        const p1x = p0x + dx * 0.32 + perpX * swirl1;
        const p1y = p0y + archH;
        const p1z = p0z + dz * 0.32 + perpZ * swirl1;

        const p2x = p0x + dx * 0.68 - perpX * swirl2;
        const p2y = p3y + archH * 0.85;
        const p2z = p0z + dz * 0.68 - perpZ * swirl2;

        // Layer 1: Twin Braided Helical Luminous Soul Ribbons
        this.updateSoulRibbonGeometry(slot.strandA, p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, t, 0, seed);
        this.updateSoulRibbonGeometry(slot.strandB, p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, t, Math.PI, seed);

        // Layer 2: Rising Spectral Soul-Wisp Apparition (head + trailing outer veil)
        const tLoop = (t * 0.85 + seed * 0.31) % 1.0;
        this.evalSoulBezier(tLoop, p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, this.soulWispPos, this.soulWispLook);
        slot.soulHead.position.copy(this.soulWispPos);
        slot.soulHead.lookAt(this.soulWispLook);
        const headEnv = Math.sin(tLoop * Math.PI);
        const headScale = 0.38 + 0.96 * headEnv;
        slot.soulHead.scale.set(headScale, headScale, headScale * (1.0 + 0.45 * headEnv));
        this.evalSoulGradientColor(tLoop, this.tmpColor);
        slot.soulHeadMat.color.copy(this.tmpColor);
        slot.soulHeadMat.opacity = 0.25 + 0.72 * headEnv;

        const tVeil = (tLoop + 0.93) % 1.0;
        this.evalSoulBezier(tVeil, p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, this.soulWispPos, this.soulWispLook);
        slot.soulVeil.position.copy(this.soulWispPos);
        slot.soulVeil.lookAt(this.soulWispLook);
        slot.soulVeil.rotateZ(t * 4.4 + seed);
        const veilEnv = Math.sin(tVeil * Math.PI);
        const veilScale = 0.42 + 1.05 * veilEnv;
        slot.soulVeil.scale.set(veilScale, veilScale, veilScale * 1.18);
        this.evalSoulGradientColor(tVeil, this.tmpColor);
        slot.soulVeilMat.color.copy(this.tmpColor);
        slot.soulVeilMat.opacity = 0.12 + 0.38 * veilEnv;

        // Layer 3: 4 Streaming Hitodama Soul Beads
        for (let b = 0; b < 4; b++) {
          const u = (t * 1.45 + b * 0.25 + seed * 0.17) % 1.0;
          this.evalSoulBezier(u, p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, this.soulWispPos, this.soulWispLook);
          const wobbleEnv = Math.sin(u * Math.PI);
          const wobAng = t * 9.0 + b * 2.1 + seed;
          const wobAmt = 0.12 * wobbleEnv;
          const beadMesh = slot.beads[b]!;
          beadMesh.position.set(
            this.soulWispPos.x + perpX * Math.cos(wobAng) * wobAmt,
            this.soulWispPos.y + Math.sin(wobAng) * wobAmt,
            this.soulWispPos.z + perpZ * Math.cos(wobAng) * wobAmt,
          );
          const beadScale = 0.45 + 0.9 * wobbleEnv;
          beadMesh.scale.setScalar(beadScale);
          const beadMat = slot.beadMats[b]!;
          this.evalSoulGradientColor(u, beadMat.color);
          beadMat.opacity = 0.28 + 0.7 * wobbleEnv;
        }

        // Layer 4: Cursed Mitsudomoe Ritual Floor Seal + Rising Spirit Mist & Absorption Sparks
        const groundH = this.getGroundHeight(v.x, v.z);
        slot.floorSeal.position.set(v.x, groundH + 0.08, v.z);
        slot.floorSeal.rotation.y = t * 1.85 + seed;
        slot.floorSeal.scale.setScalar(0.92 + 0.12 * Math.sin(t * 6.0 + seed));
        slot.floorSealMat.opacity = 0.72 + 0.22 * Math.sin(t * 5.0 + seed);

        slot.emitTimer += dt;
        if (slot.emitTimer >= 0.09) {
          slot.emitTimer = 0;
          // Delicate rising pale cyan-white spirit mist off victim's chest
          const invDist = dist > 1e-4 ? 1 / dist : 0;
          const pullVx = dx * invDist * 0.95 + (Math.random() - 0.5) * 0.55;
          const pullVz = dz * invDist * 0.95 + (Math.random() - 0.5) * 0.55;
          this.spawnParticle(
            p0x + (Math.random() - 0.5) * 0.28,
            p0y + (Math.random() - 0.5) * 0.16,
            p0z + (Math.random() - 0.5) * 0.28,
            pullVx,
            1.15 + Math.random() * 0.75,
            pullVz,
            0.55 + Math.random() * 0.2,
            0.11,
            0.015,
            -0.25,
            1.4,
            Math.random() < 0.55 ? 0x9efcff : 0xe8ffff,
          );
          // Glowing crimson-gold absorption spark swirling into Ondeko's torso
          const ang = Math.random() * Math.PI * 2;
          const rad = 0.35 + Math.random() * 0.32;
          const absorb = this.spawnParticle(
            p3x + Math.cos(ang) * rad,
            p3y + (Math.random() - 0.5) * 0.38,
            p3z + Math.sin(ang) * rad,
            -Math.cos(ang) * 1.2,
            0.35 + Math.random() * 0.5,
            -Math.sin(ang) * 1.2,
            0.42,
            0.1,
            0.01,
            0,
            2.1,
            Math.random() < 0.65 ? 0xff3850 : 0xffd25a,
          );
          absorb.swirlCenterX = p3x;
          absorb.swirlCenterZ = p3z;
          absorb.swirlOmega = 6.2;
        }
      }
    }

    for (let i = usedSlots; i < MAX_SOUL_DRAINS; i++) {
      const sd = this.soulDrains[i]!;
      if (sd.active) {
        sd.active = false;
        sd.emitTimer = 0;
        sd.group.visible = false;
      }
    }
  }

  private evalSoulBezier(
    u: number,
    p0x: number,
    p0y: number,
    p0z: number,
    p1x: number,
    p1y: number,
    p1z: number,
    p2x: number,
    p2y: number,
    p2z: number,
    p3x: number,
    p3y: number,
    p3z: number,
    outPos: THREE.Vector3,
    outLookTarget: THREE.Vector3,
  ): void {
    const omu = 1 - u;
    const b0 = omu * omu * omu;
    const b1 = 3 * omu * omu * u;
    const b2 = 3 * omu * u * u;
    const b3 = u * u * u;
    const px = b0 * p0x + b1 * p1x + b2 * p2x + b3 * p3x;
    const py = b0 * p0y + b1 * p1y + b2 * p2y + b3 * p3y;
    const pz = b0 * p0z + b1 * p1z + b2 * p2z + b3 * p3z;
    outPos.set(px, py, pz);

    const d0 = 3 * omu * omu;
    const d1 = 6 * omu * u;
    const d2 = 3 * u * u;
    const tx = d0 * (p1x - p0x) + d1 * (p2x - p1x) + d2 * (p3x - p2x);
    const ty = d0 * (p1y - p0y) + d1 * (p2y - p1y) + d2 * (p3y - p2y);
    const tz = d0 * (p1z - p0z) + d1 * (p2z - p1z) + d2 * (p3z - p2z);
    const tLen = Math.hypot(tx, ty, tz);
    if (tLen > 1e-5) {
      outLookTarget.set(px + tx / tLen, py + ty / tLen, pz + tz / tLen);
    } else {
      outLookTarget.set(px, py + 1, pz);
    }
  }

  private evalSoulGradientColor(u: number, outColor: THREE.Color): void {
    if (u < 0.22) {
      outColor.copy(this.soulColorPale).lerp(this.soulColorCyan, u / 0.22);
    } else if (u < 0.55) {
      const k = (u - 0.22) / 0.33;
      outColor.copy(this.soulColorCyan).lerp(this.soulColorViolet, k);
      outColor.lerp(this.soulColorGold, 0.28 * Math.sin(k * Math.PI));
    } else {
      const k = (u - 0.55) / 0.45;
      outColor.copy(this.soulColorViolet).lerp(this.soulColorCrimson, k);
      outColor.lerp(this.soulColorGold, 0.22 * (1 - k));
    }
  }

  private updateSoulRibbonGeometry(
    ribbon: SoulDrainRibbon,
    p0x: number,
    p0y: number,
    p0z: number,
    p1x: number,
    p1y: number,
    p1z: number,
    p2x: number,
    p2y: number,
    p2z: number,
    p3x: number,
    p3y: number,
    p3z: number,
    t: number,
    phaseOffset: number,
    seed: number,
  ): void {
    const posArr = ribbon.posArr;
    const colArr = ribbon.colArr;

    for (let s = 0; s <= SOUL_RIBBON_SEGMENTS; s++) {
      const u = s / SOUL_RIBBON_SEGMENTS;
      const omu = 1 - u;
      const b0 = omu * omu * omu;
      const b1 = 3 * omu * omu * u;
      const b2 = 3 * omu * u * u;
      const b3 = u * u * u;

      const px = b0 * p0x + b1 * p1x + b2 * p2x + b3 * p3x;
      const py = b0 * p0y + b1 * p1y + b2 * p2y + b3 * p3y;
      const pz = b0 * p0z + b1 * p1z + b2 * p2z + b3 * p3z;

      const d0 = 3 * omu * omu;
      const d1 = 6 * omu * u;
      const d2 = 3 * u * u;
      let tx = d0 * (p1x - p0x) + d1 * (p2x - p1x) + d2 * (p3x - p2x);
      let ty = d0 * (p1y - p0y) + d1 * (p2y - p1y) + d2 * (p3y - p2y);
      let tz = d0 * (p1z - p0z) + d1 * (p2z - p1z) + d2 * (p3z - p2z);
      const tLen = Math.hypot(tx, ty, tz);
      if (tLen > 1e-5) {
        tx /= tLen;
        ty /= tLen;
        tz /= tLen;
      } else {
        tx = 0;
        ty = 1;
        tz = 0;
      }

      // Orthonormal frame (right, up) around tangent T
      let rx: number;
      let ry: number;
      let rz: number;
      if (Math.abs(ty) > 0.96) {
        // cross(T, (1, 0, 0)) = (0, tz, -ty)
        rx = 0;
        ry = tz;
        rz = -ty;
      } else {
        // cross(T, (0, 1, 0)) = (-tz, 0, tx)
        rx = -tz;
        ry = 0;
        rz = tx;
      }
      const rLen = Math.hypot(rx, ry, rz) || 1;
      rx /= rLen;
      ry /= rLen;
      rz /= rLen;

      // up = cross(right, T)
      const ux = ry * tz - rz * ty;
      const uy = rz * tx - rx * tz;
      const uz = rx * ty - ry * tx;

      const phase = t * 9.5 - u * 10.0 + phaseOffset + seed * 2.1;
      const helixEnv = Math.sin(u * Math.PI);
      const helixR = 0.032 + 0.18 * helixEnv;
      const cs = Math.cos(phase);
      const sn = Math.sin(phase);

      const cx = px + (rx * cs + ux * sn) * helixR;
      const cy = py + (ry * cs + uy * sn) * helixR;
      const cz = pz + (rz * cs + uz * sn) * helixR;

      const twistAng = phase * 0.5 + 0.85;
      const tc = Math.cos(twistAng);
      const ts = Math.sin(twistAng);
      const wx = rx * tc + ux * ts;
      const wy = ry * tc + uy * ts;
      const wz = rz * tc + uz * ts;

      const pulse = 0.78 + 0.28 * Math.sin(u * 12.0 - t * 11.0 + phaseOffset);
      const halfW = (0.036 + 0.085 * helixEnv) * pulse;

      const vBase = s * 6;
      posArr[vBase] = cx - wx * halfW;
      posArr[vBase + 1] = cy - wy * halfW;
      posArr[vBase + 2] = cz - wz * halfW;
      posArr[vBase + 3] = cx + wx * halfW;
      posArr[vBase + 4] = cy + wy * halfW;
      posArr[vBase + 5] = cz + wz * halfW;

      this.evalSoulGradientColor(u, this.tmpColor);
      const tipFade = 0.22 + 0.78 * Math.pow(Math.max(0, helixEnv), 0.45);
      const flowShimmer = 0.82 + 0.25 * Math.sin(u * 16.0 - t * 12.0 + phaseOffset);
      const bright = tipFade * flowShimmer;
      const r = Math.min(1, this.tmpColor.r * bright);
      const g = Math.min(1, this.tmpColor.g * bright);
      const b = Math.min(1, this.tmpColor.b * bright);

      colArr[vBase] = r;
      colArr[vBase + 1] = g;
      colArr[vBase + 2] = b;
      colArr[vBase + 3] = r;
      colArr[vBase + 4] = g;
      colArr[vBase + 5] = b;
    }

    (ribbon.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (ribbon.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  public clear(): void {
    this.dummy.position.set(0, -500, 0);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(0.0001, 0.0001, 0.0001);
    this.dummy.updateMatrix();

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i]!.active = false;
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_PAPER_CLOUDS; i++) {
      this.paperClouds[i]!.active = false;
      this.paperCloudMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.paperCloudMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_EXPLOSION_CARDS; i++) {
      this.edoExplosionCards[i]!.active = false;
      this.edoExplosionMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.edoExplosionMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_EDO_FLAMES; i++) {
      this.edoFlames[i]!.active = false;
      this.edoFlameMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.edoFlameMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_EDO_BLOOD; i++) {
      this.edoBloodCards[i]!.active = false;
      this.edoBloodMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.edoBloodMesh.instanceMatrix.needsUpdate = true;

    for (const d of this.edoBloodDecals) {
      d.active = false;
      d.mesh.visible = false;
    }
    for (const sr of this.edoShoutRings) {
      sr.active = false;
      sr.group.visible = false;
    }

    for (let i = 0; i < MAX_OFUDA; i++) {
      this.ofudaSlots[i]!.active = false;
      this.ofudaMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.ofudaMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_ORIGAMI_CRANES; i++) {
      this.origamiCranes[i]!.active = false;
      this.origamiCraneMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.origamiCraneMesh.instanceMatrix.needsUpdate = true;

    for (const r of this.rings) {
      r.active = false;
      r.group.visible = false;
    }
    for (const b of this.bolts) {
      b.active = false;
      b.group.visible = false;
    }
    for (const s of this.slashes) {
      s.active = false;
      s.group.visible = false;
    }
    for (const sb of this.starbursts) {
      sb.active = false;
      sb.group.visible = false;
    }
    for (const o of this.onomatopoeiaPool) {
      o.active = false;
      o.sprite.visible = false;
    }
    for (const fn of this.floatNumberPool) {
      fn.active = false;
      fn.sprite.visible = false;
    }
    for (const sd of this.scorchDecals) {
      sd.active = false;
      sd.mesh.visible = false;
    }
    for (const cm of this.commandMarkers) {
      cm.active = false;
      cm.group.visible = false;
    }
    this.healFloatThrottle.clear();
    this.buildingFireCursor = 0;

    for (const vis of this.projectiles.values()) {
      this.projectileGroup.remove(vis.root);
    }
    this.projectiles.clear();

    for (const fvis of this.lavaFissureVisuals.values()) {
      this.fissureGroup.remove(fvis.group);
      fvis.mesh.geometry.dispose();
      fvis.mat.dispose();
    }
    this.lavaFissureVisuals.clear();

    for (const svis of this.solarSunVisuals.values()) {
      this.solarSunGroup.remove(svis.group);
      svis.coreMat.dispose();
      svis.coronaMat.dispose();
      svis.groundGlowMat.dispose();
    }
    this.solarSunVisuals.clear();

    for (const b of this.solarBeams) {
      this.solarBeamGroup.remove(b.group);
      b.coreMat.dispose();
      b.outerMat.dispose();
    }
    this.solarBeams.length = 0;

    for (let i = 0; i < MAX_SOUL_DRAINS; i++) {
      const sd = this.soulDrains[i]!;
      sd.active = false;
      sd.emitTimer = 0;
      sd.group.visible = false;
    }
    this.ondekoById.clear();
  }

  private syncSolarSuns(
    dt: number,
    suns: SolarSunEntity[],
    isPosVisible?: (x: number, z: number) => boolean,
  ): void {
    this.seenSolarSunIds.clear();
    for (let i = 0; i < suns.length; i++) {
      const s = suns[i]!;
      this.seenSolarSunIds.add(s.id);
      let vis = this.solarSunVisuals.get(s.id);
      if (!vis) {
        vis = this.createSolarSunVisual();
        this.solarSunVisuals.set(s.id, vis);
        this.solarSunGroup.add(vis.group);
      }

      const visible = !isPosVisible || isPosVisible(s.x, s.z);
      vis.group.visible = visible;
      vis.group.position.set(s.x, s.y, s.z);

      // Smoothly coalesce from light particles (0..1.35s), flare at zenith, then dissolve gracefully (3.9..4.8s)
      const formT = Math.min(1.0, s.age / 1.32);
      const easeForm = 1.0 - Math.pow(1.0 - formT, 2.2);
      const fadeOut = s.age > s.maxLife - 0.9 ? Math.max(0.0, (s.maxLife - s.age) / 0.9) : 1.0;
      const zenithFlare = s.detonated ? 1.0 + Math.exp(-Math.max(0, s.age - 1.35) * 3.8) * 0.36 : 1.0;
      const sunScale = Math.max(0.06, easeForm * fadeOut * zenithFlare);

      vis.group.scale.setScalar(sunScale);
      vis.coreMesh.rotation.y += dt * 0.65;
      vis.coreMesh.rotation.x += dt * 0.22;
      // Rotate stylized cartoon Ōkami Sun Rays grandly in 3D space!
      vis.raysGroup.rotation.z += dt * 0.85;
      vis.raysGroup.rotation.y += dt * 0.32;
      vis.flareRingA.rotation.z -= dt * 1.3;
      vis.flareRingA.rotation.x += dt * 0.4;
      vis.coreMat.uniforms['uTime']!.value = s.age;
      vis.coreMat.uniforms['uIntensity']!.value = (0.82 + 0.38 * easeForm) * zenithFlare;
      vis.coronaMat.uniforms['uTime']!.value = s.age;
      vis.coronaMat.uniforms['uOpacity']!.value = 0.82 * fadeOut * Math.min(1.0, formT * 1.2);

      // 0-FREEZE ground sunlight pool directly beneath Dzumamoto (replaces dynamic PointLight!)
      const gy = this.getGroundHeight(s.x, s.z);
      vis.groundGlow.position.set(0, (gy + 0.14 - s.y) / Math.max(0.12, sunScale), 0);
      vis.groundGlowMat.opacity = 0.34 * easeForm * fadeOut * Math.min(1.3, zenithFlare);

      // Swirling golden-white particles converging INWARD to forge the Sun (capped per frame so NEVER freezes!)
      if (visible && fadeOut > 0.15) {
        vis.particleTimer += Math.min(dt, 0.05);
        const cadence = s.age < 1.38 ? 0.022 : 0.055;
        let emitted = 0;
        while (vis.particleTimer >= cadence && emitted < 4) {
          vis.particleTimer -= cadence;
          emitted++;
          const th = Math.random() * Math.PI * 2;
          const ph = Math.acos(2 * Math.random() - 1);
          if (s.age < 1.38) {
            const rad = 3.0 + Math.random() * 3.4;
            const ox = Math.sin(ph) * Math.cos(th) * rad;
            const oy = Math.cos(ph) * rad * 0.8;
            const oz = Math.sin(ph) * Math.sin(th) * rad;
            const speed = 2.0 + Math.random() * 1.0;
            this.spawnParticle(
              s.x + ox,
              s.y + oy,
              s.z + oz,
              -ox * speed - oz * 0.65,
              -oy * speed,
              -oz * speed + ox * 0.65,
              0.48,
              0.22,
              0.04,
              0,
              0.25,
              Math.random() > 0.35 ? 0xffe46b : 0xffffff,
            );
          } else {
            const rad = 1.45 * sunScale;
            const nx = Math.sin(ph) * Math.cos(th);
            const ny = Math.cos(ph);
            const nz = Math.sin(ph) * Math.sin(th);
            this.spawnParticle(
              s.x + nx * rad,
              s.y + ny * rad,
              s.z + nz * rad,
              nx * (1.8 + Math.random() * 1.4),
              ny * (1.5 + Math.random() * 1.2) + 0.4,
              nz * (1.8 + Math.random() * 1.4),
              0.55,
              0.20,
              0.02,
              -0.1,
              0.8,
              Math.random() > 0.4 ? 0xffae22 : 0xfff6b8,
            );
          }
        }
        if (vis.particleTimer > cadence * 2) vis.particleTimer = 0;
      }
    }

    for (const [id, vis] of this.solarSunVisuals) {
      if (!this.seenSolarSunIds.has(id)) {
        this.solarSunGroup.remove(vis.group);
        vis.coreMat.dispose();
        vis.coronaMat.dispose();
        vis.groundGlowMat.dispose();
        this.solarSunVisuals.delete(id);
      }
    }
  }

  private createSolarSunVisual() {
    const group = new THREE.Group();

    // Shared cached geometries so spawning the Sun NEVER allocates heavy buffers or triggers PointLight shader recompiles!
    if (!this.sharedSunCoreGeo) {
      this.sharedSunCoreGeo = new THREE.SphereGeometry(1.36, 24, 18);
      this.sharedSunCoronaGeo = new THREE.SphereGeometry(2.05, 18, 14);
      this.sharedSunRayLongGeo = new THREE.ConeGeometry(0.32, 1.38, 4);
      this.sharedSunRayShortGeo = new THREE.ConeGeometry(0.24, 0.86, 4);
      this.sharedSunRingGeo = new THREE.TorusGeometry(1.74, 0.055, 6, 32);
      this.sharedSunGroundGeo = new THREE.CircleGeometry(7.2, 28);
      this.sharedSunRayFillMat = new THREE.MeshBasicMaterial({ color: 0xffc824 });
      this.sharedSunRayInkMat = new THREE.MeshBasicMaterial({ color: 0x160c06, side: THREE.BackSide });
      this.sharedSunFlareMat = new THREE.MeshBasicMaterial({
        color: 0xffd244,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.sharedSunGroundMat = new THREE.MeshBasicMaterial({
        color: 0xffcb3c,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    }

    // Fast 2-octave boiling solar photosphere shader (instant compile, zero hitch, crisp boiling plasma!)
    const coreMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 1.0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        varying vec3 vViewDir;
        void main() {
          vPos = position;
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        varying vec3 vNormal;
        varying vec3 vPos;
        varying vec3 vViewDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float noise3(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }

        void main() {
          vec3 p = normalize(vPos) * 4.2;
          float t = uTime * 1.1;
          float n1 = noise3(p + vec3(t, -t * 0.7, t * 0.4));
          float n2 = noise3(p * 2.3 - vec3(t * 1.3, t * 0.9, -t * 0.5) + n1 * 1.4);
          float plasma = clamp(n1 * 0.45 + n2 * 0.65, 0.0, 1.0);

          float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 1.9);

          vec3 sunspotCol = vec3(0.76, 0.18, 0.02);
          vec3 orangeCol  = vec3(1.00, 0.48, 0.04);
          vec3 goldCol    = vec3(1.00, 0.82, 0.18);
          vec3 whiteHot   = vec3(1.00, 0.97, 0.76);

          vec3 col = mix(sunspotCol, orangeCol, smoothstep(0.20, 0.50, plasma));
          col = mix(col, goldCol, smoothstep(0.46, 0.76, plasma));
          col = mix(col, whiteHot, smoothstep(0.72, 0.94, plasma) * 0.82);
          col += vec3(1.0, 0.66, 0.14) * rim * 0.85;
          col *= min(1.16, uIntensity * 0.92);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      toneMapped: false,
    });
    const coreMesh = new THREE.Mesh(this.sharedSunCoreGeo, coreMat);
    group.add(coreMesh);

    // Volumetric Solar Corona Fresnel Halo Shell!
    const coronaMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.82 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
          float glow = pow(ndotv, 2.3);
          vec3 col = mix(vec3(1.0, 0.52, 0.06), vec3(1.0, 0.95, 0.68), glow);
          gl_FragColor = vec4(col, glow * uOpacity);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    });
    const coronaMesh = new THREE.Mesh(this.sharedSunCoronaGeo!, coronaMat);
    group.add(coronaMesh);

    // STYLIZED CARTOON ŌKAMI SUN RAYS (12 bold alternating long & short golden sunbeams with sumi-e ink outlines!)
    const raysGroup = new THREE.Group();
    const rayCount = 12;
    for (let r = 0; r < rayCount; r++) {
      const ang = (r / rayCount) * Math.PI * 2;
      const isLong = r % 2 === 0;
      const geo = isLong ? this.sharedSunRayLongGeo! : this.sharedSunRayShortGeo!;
      const dist = isLong ? 1.98 : 1.74;
      const rayHolder = new THREE.Group();
      rayHolder.position.set(Math.cos(ang) * dist, Math.sin(ang) * dist, 0);
      rayHolder.rotation.z = ang - Math.PI * 0.5;
      const fill = new THREE.Mesh(geo, this.sharedSunRayFillMat!);
      const ink = new THREE.Mesh(geo, this.sharedSunRayInkMat!);
      ink.scale.set(1.16, 1.06, 1.16);
      rayHolder.add(fill, ink);
      raysGroup.add(rayHolder);
    }
    // Second orthogonal cartoon ray crown tilted 90 deg so cartoon rays read clearly from EVERY RTS camera angle!
    const raysCrown2 = raysGroup.clone();
    raysCrown2.rotation.y = Math.PI * 0.5;
    raysCrown2.rotation.z = Math.PI / 12;
    raysGroup.add(raysCrown2);
    group.add(raysGroup);

    // Swirling solar prominence ring (uses shared cached material)
    const flareRingA = new THREE.Mesh(this.sharedSunRingGeo!, this.sharedSunFlareMat!);
    flareRingA.rotation.x = 0.95;
    group.add(flareRingA);

    // ZERO-FREEZE Additive Golden Ground Light Disc (cloned from shared material for per-sun fade)
    const groundGlowMat = this.sharedSunGroundMat!.clone();
    const groundGlow = new THREE.Mesh(this.sharedSunGroundGeo!, groundGlowMat);
    groundGlow.rotation.x = -Math.PI / 2;
    group.add(groundGlow);

    return {
      group,
      coreMesh,
      coreMat,
      coronaMesh,
      coronaMat,
      raysGroup,
      flareRingA,
      groundGlow,
      groundGlowMat,
      particleTimer: 0,
    };
  }

  private updateSolarBeams(dt: number): void {
    for (let i = this.solarBeams.length - 1; i >= 0; i--) {
      const b = this.solarBeams[i]!;
      b.age += dt;
      if (b.age >= b.life) {
        this.solarBeamGroup.remove(b.group);
        b.coreMat.dispose();
        b.outerMat.dispose();
        this.solarBeams.splice(i, 1);
        continue;
      }
      const t = b.age / b.life;
      const widthScale = t < 0.14 ? t / 0.14 : Math.max(0.05, 1.0 - (t - 0.14) / 0.86);
      const alpha = Math.max(0, 1.0 - Math.pow(t, 1.4));
      b.group.scale.set(widthScale, 1.0, widthScale);
      b.coreMat.opacity = 0.98 * alpha;
      b.outerMat.opacity = 0.72 * alpha;
    }
  }

  private syncLavaFissures(
    dt: number,
    fissures: LavaFissureEntity[],
    isPosVisible?: (x: number, z: number) => boolean,
  ): void {
    this.seenFissureIds.clear();
    for (let i = 0; i < fissures.length; i++) {
      const f = fissures[i]!;
      this.seenFissureIds.add(f.id);
      let vis = this.lavaFissureVisuals.get(f.id);
      if (!vis) {
        vis = this.createLavaFissureVisual(f);
        this.lavaFissureVisuals.set(f.id, vis);
        this.fissureGroup.add(vis.group);
      }

      vis.age += dt;
      const grow = Math.min(1.0, vis.age / 0.28);
      const fade = Math.min(1.0, Math.max(0.0, f.life / 1.05));
      vis.mat.uniforms['uTime']!.value = vis.age;
      vis.mat.uniforms['uGrow']!.value = grow;
      vis.mat.uniforms['uFade']!.value = fade;

      const midX = (f.startX + f.endX) * 0.5;
      const midZ = (f.startZ + f.endZ) * 0.5;
      const visible = !isPosVisible || isPosVisible(midX, midZ) || isPosVisible(f.startX, f.startZ) || isPosVisible(f.endX, f.endZ);
      vis.group.visible = visible;

      if (visible && fade > 0.15) {
        vis.emberTimer += dt;
        while (vis.emberTimer >= 0.055) {
          vis.emberTimer -= 0.055;
          const t = Math.random() * grow;
          const px = f.startX + (f.endX - f.startX) * t + (Math.random() - 0.5) * f.width * 0.45;
          const pz = f.startZ + (f.endZ - f.startZ) * t + (Math.random() - 0.5) * f.width * 0.45;
          const py = this.getGroundHeight(px, pz) + 0.10;
          // Edo woodblock curled flame tongues + rising molten embers + curled paper smoke
          this.spawnEdoFirePlume(px, py, pz, 0.78 * fade + 0.2, 0xffffff, false);
          this.spawnParticle(
            px,
            py + 0.05,
            pz,
            (Math.random() - 0.5) * 0.85,
            1.9 + Math.random() * 1.8,
            (Math.random() - 0.5) * 0.85,
            0.52,
            0.30,
            0.03,
            -0.3,
            0.7,
            Math.random() > 0.35 ? 0xff5212 : 0xffd23a,
          );
          if (Math.random() < 0.32) {
            this.spawnPaperCloud(
              px,
              py + 0.35,
              pz,
              (Math.random() - 0.5) * 0.5,
              1.4 + Math.random() * 0.7,
              (Math.random() - 0.5) * 0.5,
              0.82,
              0.36,
              0.92,
              0x2b2022,
            );
          }
        }
      }
    }

    for (const [id, vis] of this.lavaFissureVisuals) {
      if (!this.seenFissureIds.has(id)) {
        this.fissureGroup.remove(vis.group);
        vis.mesh.geometry.dispose();
        vis.mat.dispose();
        this.lavaFissureVisuals.delete(id);
      }
    }
  }

  private createLavaFissureVisual(f: LavaFissureEntity) {
    const group = new THREE.Group();
    const segs = 24;
    const dx = f.endX - f.startX;
    const dz = f.endZ - f.startZ;
    const len = Math.max(0.5, Math.hypot(dx, dz));
    const dirX = dx / len;
    const dirZ = dz / len;
    const perpX = -dirZ;
    const perpZ = dirX;
    const halfW = f.width * 0.62;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      // Organic jagged seismic crack zigzag offset
      const zig = Math.sin(t * Math.PI * 5.0 + f.id * 1.7) * 0.28 * Math.sin(t * Math.PI);
      const cx = f.startX + dx * t + perpX * zig;
      const cz = f.startZ + dz * t + perpZ * zig;
      // Taper ends neatly
      const widthTaper = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.88 + 0.18;
      const wL = halfW * widthTaper;

      const lx = cx - perpX * wL;
      const lz = cz - perpZ * wL;
      const rx = cx + perpX * wL;
      const rz = cz + perpZ * wL;
      const ly = this.getGroundHeight(lx, lz) + 0.09;
      const ry = this.getGroundHeight(rx, rz) + 0.09;

      positions.push(lx, ly, lz, rx, ry, rz);
      uvs.push(t, 0, t, 1);

      if (i < segs) {
        const base = i * 2;
        indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      uniforms: {
        uTime: { value: 0 },
        uGrow: { value: 0 },
        uFade: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uGrow;
        uniform float uFade;
        varying vec2 vUv;

        float lHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }
        float lNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(lHash(i), lHash(i + vec2(1.0, 0.0)), u.x),
            mix(lHash(i + vec2(0.0, 1.0)), lHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          if (vUv.x > uGrow) discard;
          float edgeDist = abs(vUv.y - 0.5) * 2.0; // 0 = center, 1 = edge
          float endFade = smoothstep(0.0, 0.06, vUv.x) * (1.0 - smoothstep(max(0.08, uGrow - 0.08), uGrow, vUv.x));
          float jag = (lNoise(vec2(vUv.x * 14.0, vUv.y * 5.0)) - 0.5) * 0.34;
          float crackDist = edgeDist + jag;

          // Scorched jagged charcoal rim hugging the lava channel
          float outerMask = (1.0 - smoothstep(0.68, 0.96, crackDist)) * endFade * uFade;
          if (outerMask < 0.02) discard;

          // Flowing boiling magma river streaming forward from hero slam!
          float flowA = lNoise(vec2(vUv.x * 9.5 - uTime * 2.8, vUv.y * 5.5 + sin(vUv.x * 8.0) * 0.4));
          float flowB = lNoise(vec2(vUv.x * 16.0 - uTime * 4.2, vUv.y * 9.0 - flowA * 1.4));
          float magma = clamp(flowA * 0.58 + flowB * 0.42, 0.0, 1.0);

          float lavaCoreMask = 1.0 - smoothstep(0.28, 0.62, crackDist);
          float hotCore = smoothstep(0.42, 0.84, magma) * lavaCoreMask;
          float coolFactor = mix(0.25, 1.0, uFade);

          vec3 scorchedObsidian = vec3(0.07, 0.04, 0.05);
          vec3 deepCrimsonLava = vec3(0.88, 0.14, 0.04);
          vec3 blazingOrange = vec3(1.0, 0.52, 0.08);
          vec3 whiteHotGold = vec3(1.0, 0.95, 0.56);

          vec3 lavaCol = mix(deepCrimsonLava, blazingOrange, magma);
          lavaCol = mix(lavaCol, whiteHotGold, hotCore * 0.85) * (1.15 + 0.35 * sin(uTime * 9.0 + vUv.x * 12.0)) * coolFactor;

          vec3 col = mix(scorchedObsidian, lavaCol, lavaCoreMask);
          gl_FragColor = vec4(col, outerMask * 0.96);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 3;
    group.add(mesh);

    return {
      group,
      mesh,
      mat,
      emberTimer: 0,
      startX: f.startX,
      startZ: f.startZ,
      endX: f.endX,
      endZ: f.endZ,
      age: 0,
    };
  }

  public dispose(): void {
    this.clear();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();

    this.paperCloudMesh.geometry.dispose();
    (this.paperCloudMesh.material as THREE.Material).dispose();
    this.paperCloudTex.dispose();

    this.edoExplosionMesh.geometry.dispose();
    (this.edoExplosionMesh.material as THREE.Material).dispose();
    this.edoExplosionTex.dispose();

    this.edoFlameMesh.geometry.dispose();
    (this.edoFlameMesh.material as THREE.Material).dispose();
    this.edoFlameTex.dispose();

    this.edoBloodMesh.geometry.dispose();
    (this.edoBloodMesh.material as THREE.Material).dispose();
    this.edoBloodTex.dispose();

    for (const d of this.edoBloodDecals) {
      d.mat.dispose();
    }
    this.edoBloodDecalGeo.dispose();
    this.edoBloodDecalTex.dispose();

    for (const sr of this.edoShoutRings) {
      sr.mat.dispose();
    }
    this.edoShoutGroundGeo.dispose();
    this.edoShoutAirGeo.dispose();
    this.edoShoutRingTex.dispose();

    this.ofudaMesh.geometry.dispose();
    (this.ofudaMesh.material as THREE.Material).dispose();
    this.ofudaTex.dispose();

    this.origamiCraneMesh.geometry.dispose();
    (this.origamiCraneMesh.material as THREE.Material).dispose();

    for (const r of this.rings) {
      r.mat.dispose();
      r.ensoMat.dispose();
    }
    if (this.rings[0]) {
      this.rings[0].ringMesh.geometry.dispose();
      this.rings[0].chevronMesh.geometry.dispose();
      this.rings[0].ensoMesh.geometry.dispose();
    }
    this.ensoTex.dispose();

    for (const b of this.bolts) {
      b.coreMat.dispose();
      b.inkMat.dispose();
    }
    this.boltCoreGeo.dispose();
    this.boltInkGeo.dispose();

    for (const s of this.slashes) {
      s.coreMat.dispose();
      s.edgeMat.dispose();
    }
    this.slashCoreGeo.dispose();
    this.slashEdgeGeo.dispose();

    for (const sb of this.starbursts) {
      sb.flashMat.dispose();
      sb.inkMat.dispose();
    }
    this.starburstFlashGeo.dispose();
    this.starburstInkGeo.dispose();

    for (const o of this.onomatopoeiaPool) {
      o.mat.dispose();
    }
    for (const tex of Object.values(this.onomatopoeiaTextures)) {
      tex.dispose();
    }

    for (const fn of this.floatNumberPool) {
      fn.mat.dispose();
    }
    for (const tex of this.floatTexCache.values()) {
      tex.dispose();
    }
    this.floatTexCache.clear();

    for (const sd of this.scorchDecals) {
      sd.mat.dispose();
    }
    this.scorchDecalGeo.dispose();
    this.scorchTextures[0].dispose();
    this.scorchTextures[1].dispose();

    for (const cm of this.commandMarkers) {
      cm.outerMat.dispose();
      cm.innerMat.dispose();
      cm.accentMat.dispose();
    }
    this.cmdOuterRingGeo.dispose();
    this.cmdInnerRingGeo.dispose();
    this.cmdChevronGeo.dispose();
    this.cmdCrosshairGeo.dispose();

    this.arrowMergedGeo.dispose();
    this.arrowMergedMat.dispose();
    this.flameTipGeo.dispose();
    this.flameTipMat.dispose();
    this.shurikenMergedGeo.dispose();
    this.shurikenMat.dispose();
    this.boulderGeo.dispose();
    this.boulderMat.dispose();
    this.musketGeo.dispose();
    this.musketMat.dispose();
    this.spiritCoreGeo.dispose();
    this.spiritCoreMat.dispose();
    this.spiritHaloGeo.dispose();
    this.spiritHaloMat.dispose();

    this.oniRockCoreGeo.dispose();
    this.oniRockCoreMat.dispose();
    this.oniRockLavaGeo.dispose();
    this.oniRockLavaMat.dispose();
    this.tenguBladeEdgeGeo.dispose();
    this.tenguBladeEdgeMat.dispose();
    this.tenguBladeInkGeo.dispose();
    this.tenguBladeInkMat.dispose();
    this.tenguCycloneFunnelGeo.dispose();
    this.tenguCycloneFunnelMat.dispose();
    this.tenguCycloneRingGeo.dispose();
    this.tenguCycloneRingMat.dispose();
    this.tenguFeatherGeo.dispose();
    this.tenguFeatherMat.dispose();
    this.kitsuneFlameCoreGeo.dispose();
    this.kitsuneFlameCoreMat.dispose();
    this.kitsuneFlameOuterGeo.dispose();
    this.kitsuneFlameOuterMat.dispose();
    this.kitsuneCurseCoreGeo.dispose();
    this.kitsuneCurseCoreMat.dispose();
    this.kitsuneCurseHaloGeo.dispose();
    this.kitsuneCurseHaloMat.dispose();
    this.kitsuneCurseOfudaGeo.dispose();
    this.kappaWaterCoreGeo.dispose();
    this.kappaWaterCoreMat.dispose();
    this.kappaWaterRingGeo.dispose();
    this.kappaWaterRingMat.dispose();
    this.spearShaftGeo.dispose();
    this.spearShaftMat.dispose();
    this.spearHeadGeo.dispose();
    this.spearHeadMat.dispose();
    this.spearTasselGeo.dispose();
    this.spearTasselMat.dispose();
    this.solarOrbCoreGeo.dispose();
    this.solarOrbCoreMat.dispose();
    this.solarOrbRayGeo.dispose();
    this.solarOrbRayMat.dispose();
    this.sharedBeamCoreGeo.dispose();
    this.sharedBeamOuterGeo.dispose();
    this.sharedBeamAdditiveMat.dispose();

    this.sharedFireballCoreGeo?.dispose();
    this.sharedFireballShellGeo?.dispose();
    this.sharedFireballRingGeo?.dispose();
    this.sharedFireballCoreMat?.dispose();
    this.sharedFireballShellMat?.dispose();
    this.sharedFireballRingMat?.dispose();

    this.sharedSunCoreGeo?.dispose();
    this.sharedSunCoronaGeo?.dispose();
    this.sharedSunRayLongGeo?.dispose();
    this.sharedSunRayShortGeo?.dispose();
    this.sharedSunRingGeo?.dispose();
    this.sharedSunGroundGeo?.dispose();
    this.sharedSunRayFillMat?.dispose();
    this.sharedSunRayInkMat?.dispose();
    this.sharedSunFlareMat?.dispose();
    this.sharedSunGroundMat?.dispose();

    for (let i = 0; i < MAX_SOUL_DRAINS; i++) {
      const sd = this.soulDrains[i]!;
      sd.strandA.geo.dispose();
      sd.strandA.mat.dispose();
      sd.strandB.geo.dispose();
      sd.strandB.mat.dispose();
      sd.soulHeadMat.dispose();
      sd.soulVeilMat.dispose();
      for (let b = 0; b < sd.beadMats.length; b++) {
        sd.beadMats[b]!.dispose();
      }
      sd.floorSealMat.dispose();
    }
    this.sharedSoulRibbonMat.dispose();
    this.sharedSoulHeadMat.dispose();
    this.sharedSoulVeilMat.dispose();
    this.sharedSoulBeadMat.dispose();
    this.sharedFloorSealMat.dispose();
    this.soulHeadGeo.dispose();
    this.soulVeilGeo.dispose();
    this.soulBeadGeo.dispose();
    this.mitsudomoeGeo.dispose();
    this.mitsudomoeTex.dispose();
  }
}
