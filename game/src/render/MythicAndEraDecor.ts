import * as THREE from 'three';
import type { Age, BuildingKind, TeamId, TreasureEntity } from '../data/types.ts';

// ==================== PROCEDURAL JAPANESE ARCHITECTURAL TEXTURES ====================

function makeCanvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void, repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArchTextures() {
  // 1. Ishigaki castle dry-stone masonry (chiseled granite polygons + dark mortar + subtle moss)
  const ishigaki = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#3b4048';
    ctx.fillRect(0, 0, s, s);
    const rows = 6;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      let x = (r % 2) * -22;
      let idx = 0;
      while (x < s + 30) {
        const w = 36 + ((r * 19 + idx * 31) % 34);
        const shade = 92 + ((r * 13 + idx * 29) % 44);
        const warm = ((r + idx) % 3 === 0) ? 7 : -3;
        ctx.fillStyle = `rgb(${shade + warm},${shade + 2},${shade + 8})`;
        ctx.beginPath();
        ctx.moveTo(x + 3, r * rh + 3);
        ctx.lineTo(x + w - 3, r * rh + 2 + ((idx % 2) * 2));
        ctx.lineTo(x + w - 2, (r + 1) * rh - 3);
        ctx.lineTo(x + 2, (r + 1) * rh - 2 - ((r % 2) * 2));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(20,22,28,0.68)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Top stone highlight edge
        ctx.strokeStyle = 'rgba(225,228,236,0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + 5, r * rh + 5);
        ctx.lineTo(x + w - 5, r * rh + 5);
        ctx.stroke();
        // Occasional mossy corner
        if ((r * 7 + idx * 5) % 5 === 0) {
          ctx.fillStyle = 'rgba(72,102,54,0.34)';
          ctx.fillRect(x + 4, (r + 1) * rh - 10, w * 0.45, 7);
        }
        x += w;
        idx++;
      }
    }
  }, 2.2, 1.4);

  // 2. Authentic Charcoal-Graphite Kawara Japanese Roof Tiles (matching bldg_jp_*.glb!)
  const kawara = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#25262b';
    ctx.fillRect(0, 0, s, s);
    const cols = 8;
    const rows = 8;
    const cw = s / cols;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const y = r * rh;
        const grad = ctx.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0, '#18191d');
        grad.addColorStop(0.35, '#34363d');
        grad.addColorStop(0.65, '#43464f');
        grad.addColorStop(1, '#18191d');
        ctx.fillStyle = grad;
        ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
        ctx.fillStyle = 'rgba(10,10,12,0.58)';
        ctx.fillRect(x, y + rh - 4, cw, 4);
      }
    }
  }, 3, 2);

  // 3. Shikkui white castle plaster with dark cedar half-timber framing
  const shikkui = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#efe6d2';
    ctx.fillRect(0, 0, s, s);
    // Subtle aged washi plaster texture
    for (let i = 0; i < 600; i++) {
      const px = (i * 73) % s;
      const py = (i * 137) % s;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(140,124,96,0.08)' : 'rgba(255,252,242,0.12)';
      ctx.fillRect(px, py, 8, 5);
    }
    // Dark lacquered timber framework + traditional lattice window (koshi)
    ctx.fillStyle = '#2c1e16';
    ctx.fillRect(0, 0, s, 14);
    ctx.fillRect(0, s - 16, s, 16);
    ctx.fillRect(0, 0, 14, s);
    ctx.fillRect(s - 14, 0, 14, s);
    ctx.fillRect(s * 0.5 - 6, 0, 12, s);
    // Twin dark wooden windows with warm paper shoji glow
    for (const wx of [34, 152]) {
      ctx.fillStyle = '#241812';
      ctx.fillRect(wx - 4, 58, 76, 86);
      ctx.fillStyle = '#f8e6ba';
      ctx.fillRect(wx + 2, 64, 64, 74);
      ctx.fillStyle = '#2c1e16';
      for (let gx = wx + 16; gx < wx + 66; gx += 16) ctx.fillRect(gx, 64, 4, 74);
      for (let gy = 82; gy < 138; gy += 18) ctx.fillRect(wx + 2, gy, 64, 4);
    }
  }, 2, 1);

  // 4. Woven golden straw (Sugegasa conical hat & Yayoi thatch)
  const straw = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#cfa95c';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? '#b78e42' : '#e0bf74';
      ctx.fillRect(0, y, s, 4);
      for (let x = (y % 12) * 2; x < s; x += 20) {
        ctx.fillStyle = 'rgba(72,48,18,0.28)';
        ctx.fillRect(x, y, 8, 2);
      }
    }
  }, 2, 2);

  // 5. Dark charred Japanese cedar timber (Sugi)
  const cedar = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#4e311f';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 4) {
      const d = ((x * 29) % 24) - 12;
      ctx.fillStyle = `rgb(${78 + d},${49 + Math.round(d * 0.7)},${31 + Math.round(d * 0.5)})`;
      ctx.fillRect(x, 0, 4, s);
    }
    ctx.fillStyle = 'rgba(18,10,6,0.35)';
    for (let x = 0; x < s; x += 32) ctx.fillRect(x, 0, 2, s);
  }, 2, 2);

  return { ishigaki, kawara, shikkui, straw, cedar };
}

const ARCH_TEX = createArchTextures();

// ==================== SHARED MATERIALS CACHE ====================

const SHARED_MATS = {
  stoneDark: new THREE.MeshStandardMaterial({
    map: ARCH_TEX.ishigaki,
    color: 0xbec3cc,
    roughness: 0.9,
    metalness: 0.05,
  }),
  stoneLight: new THREE.MeshStandardMaterial({
    map: ARCH_TEX.ishigaki,
    color: 0xd9dde2,
    roughness: 0.88,
    metalness: 0.04,
  }),
  woodDark: new THREE.MeshStandardMaterial({ map: ARCH_TEX.cedar, color: 0xb8967c, roughness: 0.86 }),
  woodWarm: new THREE.MeshStandardMaterial({ map: ARCH_TEX.cedar, color: 0xe2b486, roughness: 0.82 }),
  woodCut: new THREE.MeshStandardMaterial({ color: 0xdfc18d, roughness: 0.78 }),
  straw: new THREE.MeshStandardMaterial({ map: ARCH_TEX.straw, color: 0xfff3d4, roughness: 0.88 }),
  bambooGreen: new THREE.MeshStandardMaterial({ color: 0x4d8c42, roughness: 0.74 }),
  vermilion: new THREE.MeshStandardMaterial({ color: 0xc92b1d, roughness: 0.44, metalness: 0.1 }),
  lacquerBlack: new THREE.MeshStandardMaterial({ color: 0x1e1d24, roughness: 0.34, metalness: 0.24 }),
  gold: new THREE.MeshStandardMaterial({
    color: 0xf6c94c,
    emissive: 0x6b4508,
    emissiveIntensity: 0.3,
    roughness: 0.28,
    metalness: 0.82,
  }),
  plaster: new THREE.MeshStandardMaterial({ map: ARCH_TEX.shikkui, color: 0xfff9ee, roughness: 0.84 }),
  plasterClean: new THREE.MeshStandardMaterial({ color: 0xf4ecda, roughness: 0.86 }),
  roofTile: new THREE.MeshStandardMaterial({
    map: ARCH_TEX.kawara,
    color: 0xd0d8e6,
    roughness: 0.66,
    metalness: 0.18,
  }),
  lanternGlow: new THREE.MeshStandardMaterial({
    color: 0xfff2c6,
    emissive: 0xff9b38,
    emissiveIntensity: 1.25,
    roughness: 0.5,
  }),
  fireGlow: new THREE.MeshStandardMaterial({
    color: 0xffd25a,
    emissive: 0xff5a12,
    emissiveIntensity: 1.85,
    roughness: 0.35,
  }),
  jadeGlow: new THREE.MeshStandardMaterial({
    color: 0x5eead4,
    emissive: 0x2dd4bf,
    emissiveIntensity: 0.95,
    roughness: 0.35,
    metalness: 0.15,
  }),
  sakuraGlow: new THREE.MeshStandardMaterial({
    color: 0xffb3cf,
    emissive: 0xf472b6,
    emissiveIntensity: 0.65,
    roughness: 0.45,
  }),
  bannerAlly: new THREE.MeshStandardMaterial({ color: 0x2b62ab, roughness: 0.76, side: THREE.DoubleSide }),
  bannerEnemy: new THREE.MeshStandardMaterial({ color: 0xc92b20, roughness: 0.76, side: THREE.DoubleSide }),
  steel: new THREE.MeshStandardMaterial({ color: 0xd8dee8, roughness: 0.26, metalness: 0.88 }),
};

// ==================== 1. DRAMATIC ERA-EVOLVING BUILDING ARCHITECTURE ====================

export interface EraDecorResult {
  group: THREE.Group;
  banners: THREE.Object3D[];
  /** Vertical lift (meters) to elevate the building model onto its Era III/IV stone Ishigaki foundation! */
  plinthHeight: number;
  /** Era horizontal scale multiplier so buildings visibly grow from humble Yayoi huts to grand Sengoku citadels! */
  scaleXZ: number;
  /** Era vertical scale multiplier */
  scaleY: number;
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCurvedRoofTier(
  parent: THREE.Object3D,
  w: number,
  d: number,
  yBase: number,
  roofH: number,
  withGoldRidge: boolean,
  withShachihoko: boolean,
): void {
  // Lower flaring tiled eave skirt
  addMesh(parent, new THREE.CylinderGeometry(w * 0.56, w * 0.86, roofH * 0.55, 4), SHARED_MATS.roofTile, 0, yBase + roofH * 0.27, 0, 0, Math.PI / 4, 0);
  // Upper hipped tiled gable
  addMesh(parent, new THREE.CylinderGeometry(w * 0.16, w * 0.58, roofH * 0.52, 4), SHARED_MATS.roofTile, 0, yBase + roofH * 0.76, 0, 0, Math.PI / 4, 0);
  // Wide decorative ridge beam
  const ridgeW = Math.max(w * 0.68, d * 0.55);
  addMesh(
    parent,
    new THREE.BoxGeometry(ridgeW, 0.16, 0.22),
    withGoldRidge ? SHARED_MATS.gold : SHARED_MATS.roofTile,
    0,
    yBase + roofH + 0.04,
    0,
  );
  // Corner upturned eaves trim
  if (withGoldRidge) {
    for (const sx of [-w * 0.52, w * 0.52]) {
      for (const sz of [-d * 0.52, d * 0.52]) {
        addMesh(parent, new THREE.BoxGeometry(0.2, 0.08, 0.2), SHARED_MATS.gold, sx, yBase + 0.05, sz);
      }
    }
  }
  if (withShachihoko) {
    const endX = ridgeW * 0.46;
    for (const side of [-1, 1]) {
      const shachi = new THREE.Group();
      shachi.position.set(side * endX, yBase + roofH + 0.12, 0);
      addMesh(shachi, new THREE.CylinderGeometry(0.11, 0.16, 0.48, 7), SHARED_MATS.gold, 0, 0.22, 0, 0, 0, -side * 0.16);
      addMesh(shachi, new THREE.ConeGeometry(0.15, 0.4, 6), SHARED_MATS.gold, side * 0.11, 0.58, 0, 0, 0, side * 0.42);
      addMesh(shachi, new THREE.BoxGeometry(0.08, 0.26, 0.24), SHARED_MATS.gold, side * 0.16, 0.74, 0, 0, 0, side * 0.22);
      parent.add(shachi);
    }
    // Imperial golden Mon crest medallion at the apex
    addMesh(parent, new THREE.OctahedronGeometry(0.26, 0), SHARED_MATS.gold, 0, yBase + roofH + 0.36, 0);
  }
}

function addToriiGate(parent: THREE.Object3D, x: number, y: number, z: number, scale: number, gilded: boolean): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  const pH = 1.65;
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.1, pH, 8), SHARED_MATS.vermilion, -0.62, pH * 0.5, 0);
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.1, pH, 8), SHARED_MATS.vermilion, 0.62, pH * 0.5, 0);
  addMesh(g, new THREE.CylinderGeometry(0.12, 0.14, 0.24, 8), SHARED_MATS.lacquerBlack, -0.62, 0.12, 0);
  addMesh(g, new THREE.CylinderGeometry(0.12, 0.14, 0.24, 8), SHARED_MATS.lacquerBlack, 0.62, 0.12, 0);
  addMesh(g, new THREE.BoxGeometry(1.75, 0.14, 0.18), SHARED_MATS.vermilion, 0, pH - 0.28, 0);
  addMesh(g, new THREE.BoxGeometry(2.05, 0.16, 0.24), SHARED_MATS.vermilion, 0, pH + 0.04, 0);
  addMesh(g, new THREE.BoxGeometry(2.14, 0.1, 0.28), gilded ? SHARED_MATS.gold : SHARED_MATS.lacquerBlack, 0, pH + 0.16, 0);
  addMesh(g, new THREE.BoxGeometry(0.24, 0.28, 0.14), SHARED_MATS.gold, 0, pH - 0.12, 0.04);
  parent.add(g);
}

function addToroLantern(parent: THREE.Object3D, x: number, y: number, z: number, gilded: boolean): void {
  addMesh(parent, new THREE.CylinderGeometry(0.18, 0.24, 0.22, 6), SHARED_MATS.stoneDark, x, y + 0.11, z);
  addMesh(parent, new THREE.CylinderGeometry(0.09, 0.11, 0.56, 6), SHARED_MATS.stoneLight, x, y + 0.5, z);
  addMesh(parent, new THREE.BoxGeometry(0.28, 0.24, 0.28), SHARED_MATS.lanternGlow, x, y + 0.9, z);
  addMesh(parent, new THREE.ConeGeometry(0.32, 0.22, 6), gilded ? SHARED_MATS.gold : SHARED_MATS.stoneDark, x, y + 1.12, z);
}

function addBrazierFire(parent: THREE.Object3D, x: number, y: number, z: number): void {
  addMesh(parent, new THREE.CylinderGeometry(0.12, 0.2, 0.65, 6), SHARED_MATS.lacquerBlack, x, y + 0.32, z);
  addMesh(parent, new THREE.CylinderGeometry(0.28, 0.16, 0.22, 7), SHARED_MATS.lacquerBlack, x, y + 0.72, z);
  addMesh(parent, new THREE.OctahedronGeometry(0.2, 0), SHARED_MATS.fireGlow, x, y + 0.94, z);
}

function addNoboriBanner(
  parent: THREE.Object3D,
  banners: THREE.Object3D[],
  bannerMat: THREE.Material,
  x: number,
  y: number,
  z: number,
  poleH: number,
  sideSign: number,
): void {
  addMesh(parent, new THREE.CylinderGeometry(0.045, 0.06, poleH, 6), SHARED_MATS.woodDark, x, y + poleH * 0.5, z);
  addMesh(parent, new THREE.SphereGeometry(0.08, 6, 5), SHARED_MATS.gold, x, y + poleH + 0.04, z);
  addMesh(parent, new THREE.BoxGeometry(0.62, 0.045, 0.045), SHARED_MATS.gold, x + sideSign * 0.3, y + poleH - 0.12, z);
  const cloth = addMesh(
    parent,
    new THREE.PlaneGeometry(0.56, 1.38),
    bannerMat,
    x + sideSign * 0.3,
    y + poleH - 0.84,
    z,
  );
  // Gold crest bar across banner
  addMesh(cloth, new THREE.PlaneGeometry(0.42, 0.14), SHARED_MATS.gold, 0, 0.26, 0.01);
  banners.push(cloth);
}

export type CloneEraModelFn = (modelPath: string) => THREE.Object3D | null;

/**
 * DRAMATICALLY & ORGANICALLY transforms EVERY ONE of the 15 buildings across Eras I -> II -> III -> IV
 * using sculpted Blender Japanese modules (NO blue LEGO boxes!):
 *  - Era I (Yayoi 弥生): Compact rustic timber village with pointed palisade stakes, golden straw sheaves & camp hearth
 *  - Era II (Heian 平安): Vermilion Torii entrance gate, cedar Engawa deck, carved stone Toro lanterns & Clan Nobori banner
 *  - Era III (Kamakura 鎌倉): Monumental sloping stone Ishigaki citadel base (lifts entire building!), authentic charcoal-kawara sculpted pagoda roof (era3_pagoda_tier.glb), Forge Tatara stone furnace & twin war banners
 *  - Era IV (Sengoku 戦国): Grand stepped Ishigaki fortress terrace with gilded corner caps, towering sculpted Golden Shachihoko Tenshu crown (era4_tenshu_crown.glb), golden Torii gate, 4 blazing Kagaribi fire braziers & 4 grand banners!
 */
export function buildEraBuildingDecor(
  kind: BuildingKind,
  era: Age,
  team: TeamId,
  footprintRadius: number,
  roofHeight: number,
  cloneModel?: CloneEraModelFn,
): EraDecorResult {
  const group = new THREE.Group();
  const banners: THREE.Object3D[] = [];
  const bannerMat = team === 0 ? SHARED_MATS.bannerAlly : SHARED_MATS.bannerEnemy;
  const r = footprintRadius;

  // --- SPECIAL 1: WALL (Timber Palisade -> White Plaster Wall -> Stone Ishigaki Fortress -> Golden Sengoku Battlement!) ---
  if (kind === 'wall') {
    const scaleXZ = era === 1 ? 0.96 : era === 2 ? 1.0 : era === 3 ? 1.04 : 1.08;
    const scaleY = era === 1 ? 0.82 : era === 2 ? 0.96 : era === 3 ? 1.12 : 1.24;
    const postH = era === 1 ? 1.65 : era === 2 ? 2.05 : era === 3 ? 2.45 : 2.85;

    if (era === 1) {
      // Pointed sharpened wooden Yayoi palisade logs along the wall line
      for (let sx = -1.35; sx <= 1.36; sx += 0.34) {
        const h = 1.45 + (Math.abs(Math.sin(sx * 7)) * 0.28);
        addMesh(group, new THREE.CylinderGeometry(0.11, 0.13, h, 7), SHARED_MATS.woodWarm, sx, h * 0.5, 0);
        addMesh(group, new THREE.ConeGeometry(0.11, 0.32, 7), SHARED_MATS.woodCut, sx, h + 0.16, 0);
      }
      addMesh(group, new THREE.BoxGeometry(2.95, 0.14, 0.34), SHARED_MATS.woodDark, 0, 1.05, 0);
    } else {
      const postMat = era === 2 ? SHARED_MATS.plasterClean : SHARED_MATS.stoneDark;
      const capMat = era === 4 ? SHARED_MATS.gold : SHARED_MATS.roofTile;
      for (const sx of [-1.38, 1.38]) {
        addMesh(group, new THREE.BoxGeometry(0.56, postH, 0.84), postMat, sx, postH * 0.5, 0);
        addMesh(group, new THREE.CylinderGeometry(0.24, 0.56, 0.34, 4), capMat, sx, postH + 0.17, 0, 0, Math.PI / 4, 0);
      }
      if (era >= 2) {
        // White Shikkui wall parapet + dark tiled roof cap
        addMesh(group, new THREE.BoxGeometry(2.75, postH * 0.52, 0.62), SHARED_MATS.plasterClean, 0, postH * 0.66, 0);
        addMesh(group, new THREE.BoxGeometry(2.95, 0.24, 0.96), SHARED_MATS.roofTile, 0, postH * 0.95, 0);
      }
      if (era >= 3) {
        // Heavy sloping Ishigaki stone lower fortress wall
        addMesh(group, new THREE.BoxGeometry(2.96, 0.95, 1.12), SHARED_MATS.stoneDark, 0, 0.48, 0);
      }
      if (era === 4) {
        // Gilded Sengoku ridge crest + glowing lantern + crimson war banner
        addMesh(group, new THREE.BoxGeometry(2.98, 0.14, 0.24), SHARED_MATS.gold, 0, postH + 0.12, 0);
        addBrazierFire(group, 0, postH - 0.1, 0.38);
      }
    }
    return { group, banners, plinthHeight: 0, scaleXZ, scaleY };
  }

  // --- SPECIAL 2: FARM (Bamboo Stakes -> Irrigation & Torii -> Stone Terraced Paddy -> Waterwheel & Golden Rice Granary!) ---
  if (kind === 'farm') {
    const edge = r * 0.98;
    if (era === 1) {
      for (const sx of [-edge, edge]) {
        for (const sz of [-edge, edge]) {
          addMesh(group, new THREE.CylinderGeometry(0.06, 0.08, 0.72, 6), SHARED_MATS.bambooGreen, sx, 0.36, sz);
        }
      }
      // Rustic golden hay bales
      addMesh(group, new THREE.CylinderGeometry(0.32, 0.36, 0.55, 8), SHARED_MATS.straw, -edge + 0.5, 0.28, edge - 0.5);
    } else if (era === 2) {
      for (const sz of [-edge, edge]) {
        addMesh(group, new THREE.BoxGeometry(edge * 2.08, 0.18, 0.22), SHARED_MATS.woodWarm, 0, 0.09, sz);
      }
      for (const sx of [-edge, edge]) {
        addMesh(group, new THREE.BoxGeometry(0.22, 0.18, edge * 2.08), SHARED_MATS.woodWarm, sx, 0.09, 0);
      }
      addToriiGate(group, 0, 0, edge, 0.65, false);
      addToroLantern(group, -edge + 0.25, 0, edge - 0.25, false);
    } else if (era >= 3) {
      // Full carved stone terraced irrigation border
      for (const sz of [-edge, edge]) {
        addMesh(group, new THREE.BoxGeometry(edge * 2.12, 0.28, 0.3), SHARED_MATS.stoneDark, 0, 0.14, sz);
      }
      for (const sx of [-edge, edge]) {
        addMesh(group, new THREE.BoxGeometry(0.3, 0.28, edge * 2.12), SHARED_MATS.stoneDark, sx, 0.14, 0);
      }
      // Timber irrigation sluice wheel on one side
      addMesh(group, new THREE.TorusGeometry(0.55, 0.07, 6, 12), SHARED_MATS.woodWarm, edge - 0.22, 0.62, 0, 0, Math.PI / 2, 0);
      addMesh(group, new THREE.BoxGeometry(0.12, 1.05, 0.12), SHARED_MATS.woodDark, edge - 0.22, 0.62, 0);
      addMesh(group, new THREE.BoxGeometry(0.12, 0.12, 1.05), SHARED_MATS.woodDark, edge - 0.22, 0.62, 0);
      if (era === 4) {
        addToriiGate(group, 0, 0.18, edge, 0.78, true);
        addToroLantern(group, -edge + 0.22, 0.24, edge - 0.22, true);
        addToroLantern(group, edge - 0.22, 0.24, edge - 0.22, true);
        // Miniature gilded rice shrine storehouse in corner
        addMesh(group, new THREE.BoxGeometry(0.9, 0.75, 0.8), SHARED_MATS.plaster, -edge + 0.6, 0.62, -edge + 0.6);
        const miniRoof = new THREE.Group();
        miniRoof.position.set(-edge + 0.6, 0.98, -edge + 0.6);
        addCurvedRoofTier(miniRoof, 1.15, 1.05, 0, 0.52, true, false);
        group.add(miniRoof);
      }
    }
    return {
      group,
      banners,
      plinthHeight: 0,
      scaleXZ: era === 1 ? 0.95 : era === 4 ? 1.05 : 1.0,
      scaleY: era === 1 ? 0.9 : era === 4 ? 1.12 : 1.0,
    };
  }

  // --- ALL 13 ARCHITECTURAL BUILDINGS: DRAMATIC 4-ERA TRANSFORMATION! ---
  const span = r * 1.08;
  const isGrand = kind === 'town_center' || kind === 'castle' || kind === 'shrine' || kind === 'dojo';
  const isTower = kind === 'watch_tower';

  const scaleXZ = era === 1 ? 0.88 : era === 2 ? 0.98 : era === 3 ? 1.04 : 1.10;
  const scaleY = era === 1 ? 0.82 : era === 2 ? 0.96 : era === 3 ? 1.06 : 1.15;
  const plinthHeight = era === 1 ? 0 : era === 2 ? 0.14 : era === 3 ? (isGrand || isTower ? 0.72 : 0.48) : (isGrand || isTower ? 1.08 : 0.72);
  const topY = plinthHeight + roofHeight * scaleY;

  // ==================== ERA I (YAYOI 弥生): HUMBLE RUSTIC TIMBER VILLAGE ====================
  if (era === 1) {
    // Low rustic pointed wooden palisade stakes around the back & corners + straw sheaves + warm village hearth
    const fenceR = span * 0.98;
    const step = Math.max(0.45, fenceR * 0.34);
    for (let sx = -fenceR; sx <= fenceR + 0.05; sx += step) {
      // Back palisade row
      const h = 0.82 + Math.abs(Math.sin(sx * 5.2)) * 0.22;
      addMesh(group, new THREE.CylinderGeometry(0.065, 0.08, h, 6), SHARED_MATS.woodWarm, sx, h * 0.5, -fenceR);
      addMesh(group, new THREE.ConeGeometry(0.065, 0.18, 6), SHARED_MATS.woodCut, sx, h + 0.09, -fenceR);
    }
    // Front corner stakes + rustic straw stack
    for (const sx of [-fenceR, fenceR]) {
      addMesh(group, new THREE.CylinderGeometry(0.075, 0.09, 0.98, 6), SHARED_MATS.woodDark, sx, 0.49, fenceR * 0.92);
      addMesh(group, new THREE.ConeGeometry(0.075, 0.22, 6), SHARED_MATS.woodCut, sx, 1.08, fenceR * 0.92);
    }
    // Tied golden thatch bundles beside the rustic wall
    addMesh(group, new THREE.CylinderGeometry(0.24, 0.3, 0.55, 7), SHARED_MATS.straw, -fenceR * 0.72, 0.28, fenceR * 0.82);
    addMesh(group, new THREE.CylinderGeometry(0.2, 0.25, 0.46, 7), SHARED_MATS.straw, -fenceR * 0.52, 0.23, fenceR * 0.88);
    // Warm village firepit near Town Center / Forge / Dojo
    if (isGrand || kind === 'forge') {
      addMesh(group, new THREE.TorusGeometry(0.32, 0.09, 6, 8), SHARED_MATS.stoneDark, fenceR * 0.72, 0.08, fenceR * 0.82, Math.PI / 2, 0, 0);
      addMesh(group, new THREE.OctahedronGeometry(0.18, 0), SHARED_MATS.fireGlow, fenceR * 0.72, 0.22, fenceR * 0.82);
    }
    return { group, banners, plinthHeight, scaleXZ, scaleY };
  }

  // ==================== ERA II (HEIAN 平安): VERMILION KYOTO ELEGANCE ====================
  if (era === 2) {
    // Low dark-cedar raised Engawa deck
    addMesh(group, new THREE.BoxGeometry(span * 1.98, plinthHeight, span * 1.98), SHARED_MATS.woodDark, 0, plinthHeight * 0.5, 0);

    // Iconic Vermilion Entrance Torii / Lacquered Portico!
    const gateZ = span * 1.02;
    addToriiGate(group, 0, plinthHeight * 0.5, gateZ, isGrand ? 0.96 : 0.74, false);

    // Glowing Stone Toro Lanterns flanking entrance
    const lanX = Math.min(span * 0.82, 2.2);
    addToroLantern(group, -lanX, 0, gateZ - 0.1, false);
    addToroLantern(group, lanX, 0, gateZ - 0.1, false);

    // Vermilion corner pillars with white plaster base trim
    const pOff = span * 0.92;
    for (const sx of [-pOff, pOff]) {
      for (const sz of [-pOff, pOff]) {
        addMesh(group, new THREE.CylinderGeometry(0.085, 0.1, 1.55, 8), SHARED_MATS.vermilion, sx, plinthHeight + 0.77, sz);
      }
    }

    // Single proud Clan Nobori Banner
    const poleH = Math.max(3.1, topY * 0.9);
    addNoboriBanner(group, banners, bannerMat, -span * 0.9, plinthHeight, span * 0.76, poleH, 1);

    return { group, banners, plinthHeight, scaleXZ, scaleY };
  }

  // ==================== ERA III (KAMAKURA 鎌倉): ISHIGAKI CITADEL & 2ND-TIER PAGODA ====================
  // Sloping trapezoidal Stone Ishigaki Foundation lifting the ENTIRE building!
  const baseW = span * 2.08;
  const topW = span * 1.88;
  addMesh(
    group,
    new THREE.CylinderGeometry(topW * 0.707, baseW * 0.707, plinthHeight, 4),
    SHARED_MATS.stoneDark,
    0,
    plinthHeight * 0.5,
    0,
    0,
    Math.PI / 4,
    0,
  );
  // Heavy stone corner buttress bastions
  const bOff = span * 0.96;
  for (const sx of [-bOff, bOff]) {
    for (const sz of [-bOff, bOff]) {
      addMesh(group, new THREE.BoxGeometry(0.56, plinthHeight + 0.28, 0.56), SHARED_MATS.stoneLight, sx, (plinthHeight + 0.28) * 0.5, sz);
    }
  }
  // Carved front stone stairway ascending the Ishigaki terrace
  const steps = era === 4 ? 4 : 3;
  for (let st = 0; st < steps; st++) {
    const sh = ((st + 1) / steps) * plinthHeight;
    const sz = span * 1.02 + (steps - st) * 0.26;
    addMesh(group, new THREE.BoxGeometry(1.35, sh, 0.28), SHARED_MATS.stoneLight, 0, sh * 0.5, sz);
  }

  // White Shikkui castle parapet walls with dark tiled coping along the Ishigaki sides
  const paraH = era === 4 ? 0.62 : 0.42;
  for (const sx of [-span * 0.95, span * 0.95]) {
    addMesh(group, new THREE.BoxGeometry(0.22, paraH, span * 1.75), SHARED_MATS.plasterClean, sx, plinthHeight + paraH * 0.5, 0);
    addMesh(group, new THREE.BoxGeometry(0.32, 0.14, span * 1.82), SHARED_MATS.roofTile, sx, plinthHeight + paraH + 0.07, 0);
  }
  addMesh(group, new THREE.BoxGeometry(span * 1.86, paraH, 0.22), SHARED_MATS.plasterClean, 0, plinthHeight + paraH * 0.5, -span * 0.95);
  addMesh(group, new THREE.BoxGeometry(span * 1.94, 0.14, 0.32), SHARED_MATS.roofTile, 0, plinthHeight + paraH + 0.07, -span * 0.95);

  // AUTHENTIC SCULPTED BLENDER PAGODA / TENSHU CROWN (charcoal kawara curved Irimoya roof — NO blue LEGO boxes!)
  // Carefully scaled & nestled into the building's upper ridge so it merges seamlessly as an expanded Japanese palace!
  const tierAttachY = topY - (isGrand ? 0.52 : 0.42);
  const roofModuleScale = isGrand
    ? Math.min(1.08, Math.max(0.76, span * 0.25))
    : isTower
      ? 0.62
      : Math.min(0.78, Math.max(0.48, span * 0.23));

  if (era === 3) {
    const pagoda = cloneModel?.('models/era3_pagoda_tier.glb');
    if (pagoda) {
      pagoda.position.set(0, tierAttachY, 0);
      pagoda.scale.setScalar(roofModuleScale);
      group.add(pagoda);
    }

    // Authentic sculpted stone Tatara smelting furnace beside Forge!
    if (kind === 'forge') {
      const tatara = cloneModel?.('models/era_forge_tatara.glb');
      if (tatara) {
        tatara.position.set(span * 0.72, plinthHeight, -span * 0.46);
        tatara.scale.setScalar(0.86);
        group.add(tatara);
      }
    } else if (kind === 'market') {
      addMesh(group, new THREE.BoxGeometry(span * 1.3, 0.1, 0.78), SHARED_MATS.vermilion, 0, plinthHeight + 1.42, span * 0.82, 0.25, 0, 0);
      addMesh(group, new THREE.SphereGeometry(0.16, 8, 6), SHARED_MATS.lanternGlow, -span * 0.45, plinthHeight + 1.15, span * 0.96);
      addMesh(group, new THREE.SphereGeometry(0.16, 8, 6), SHARED_MATS.lanternGlow, span * 0.45, plinthHeight + 1.15, span * 0.96);
    }

    const poleH = Math.max(3.6, tierAttachY + 1.8 * roofModuleScale);
    addNoboriBanner(group, banners, bannerMat, -span * 0.94, plinthHeight, span * 0.82, poleH, 1);
    addNoboriBanner(group, banners, bannerMat, span * 0.94, plinthHeight, span * 0.82, poleH, -1);
    addToroLantern(group, -span * 0.65, 0, span * 1.22, false);
    addToroLantern(group, span * 0.65, 0, span * 1.22, false);

    return { group, banners, plinthHeight, scaleXZ, scaleY };
  }

  // ==================== ERA IV (SENGOKU 戦国): IMPERIAL GOLDEN TENSHUKAKU CITADEL! ====================
  const crown = cloneModel?.('models/era4_tenshu_crown.glb');
  if (crown) {
    // Grand buildings receive full two-tier Golden Shachihoko Tenshu crown; smaller ones receive crisp golden-eave crown
    const crownScale = isGrand
      ? Math.min(0.95, Math.max(0.70, span * 0.22))
      : isTower
        ? 0.56
        : Math.min(0.70, Math.max(0.46, span * 0.20));
    crown.position.set(0, tierAttachY - (isGrand ? 0.12 : 0.04), 0);
    crown.scale.setScalar(crownScale);
    group.add(crown);
  }

  // Imperial Golden Entrance Torii framing the stone stairs
  addToriiGate(group, 0, plinthHeight * 0.82, span * 1.05, isGrand ? 1.08 : 0.78, true);

  // Gilded bronze armor caps on all 4 massive stone corner bastions + 4 Blazing Kagaribi Fire Braziers!
  for (const sx of [-bOff, bOff]) {
    for (const sz of [-bOff, bOff]) {
      addMesh(group, new THREE.BoxGeometry(0.64, 0.16, 0.64), SHARED_MATS.gold, sx, plinthHeight + 0.34, sz);
      addBrazierFire(group, sx, plinthHeight + 0.42, sz);
    }
  }

  if (kind === 'forge') {
    const tatara = cloneModel?.('models/era_forge_tatara.glb');
    if (tatara) {
      tatara.position.set(span * 0.76, plinthHeight, -span * 0.48);
      tatara.scale.setScalar(1.0);
      group.add(tatara);
    }
  } else if (kind === 'market') {
    addMesh(group, new THREE.BoxGeometry(span * 1.45, 0.12, 0.85), SHARED_MATS.vermilion, 0, plinthHeight + 1.55, span * 0.84, 0.25, 0, 0);
    addMesh(group, new THREE.BoxGeometry(span * 1.48, 0.07, 0.12), SHARED_MATS.gold, 0, plinthHeight + 1.45, span * 1.24);
    for (const lx of [-span * 0.52, 0, span * 0.52]) {
      addMesh(group, new THREE.SphereGeometry(0.18, 8, 6), SHARED_MATS.lanternGlow, lx, plinthHeight + 1.22, span * 1.05);
    }
  }

  // 4 Grand Imperial War Banners on corners
  const grandPoleH = Math.max(4.1, tierAttachY + 2.1 * roofModuleScale);
  addNoboriBanner(group, banners, bannerMat, -span * 0.98, plinthHeight, span * 0.88, grandPoleH, 1);
  addNoboriBanner(group, banners, bannerMat, span * 0.98, plinthHeight, span * 0.88, grandPoleH, -1);
  if (isGrand) {
    addNoboriBanner(group, banners, bannerMat, -span * 0.98, plinthHeight, -span * 0.88, grandPoleH * 0.92, 1);
    addNoboriBanner(group, banners, bannerMat, span * 0.98, plinthHeight, -span * 0.88, grandPoleH * 0.92, -1);
  }

  return { group, banners, plinthHeight, scaleXZ, scaleY };
}

export function animateEraDecorBanners(banners: THREE.Object3D[], time: number, seed: number): void {
  for (let i = 0; i < banners.length; i++) {
    const b = banners[i]!;
    b.rotation.y = Math.sin(time * 3.1 + seed + i * 1.4) * 0.22;
    b.rotation.z = Math.cos(time * 2.4 + seed + i) * 0.05;
  }
}

// ==================== 2. SKELETAL ERA I-IV VILLAGER (ХЯКУСЁ) EVOLUTION ====================

export interface VillagerEraGearState {
  era: Age;
  attachedNodes: THREE.Object3D[];
  sashimonoCloth?: THREE.Object3D;
}

/**
 * Toggles the native Blender-rigged Era I-IV gear meshes embedded directly on unit_villager.glb's
 * Biped_hip skeleton (+ hides/shows the native straw ricehat so Era I is bare-headed, Era II wears
 * Sugegasa + Shoiko basket, Era III wears black-gold Jingasa + Hara-ate + Mino cape, and Era IV wears
 * Imperial crimson-gold Jingasa with Kuwagata horns + gilded O-Do + towering Sashimono guild flag!).
 */
export function applyVillagerEraGear(
  modelRoot: THREE.Object3D,
  era: Age,
  _team: TeamId,
  _prev: VillagerEraGearState | null,
  outlinesEnabled = true,
): VillagerEraGearState {
  const setMeshWithOutlineVisible = (obj: THREE.Object3D, vis: boolean) => {
    obj.visible = vis;
    const directOut = obj.userData?.mangaOutline as THREE.Object3D | undefined;
    if (directOut) {
      directOut.userData.isPropOutline = true;
      directOut.visible = vis && outlinesEnabled;
    }
    obj.traverse((child) => {
      if (child === obj) return;
      if (child.userData?.isMangaOutline) {
        child.userData.isPropOutline = true;
        child.visible = vis && outlinesEnabled;
      } else {
        child.visible = vis;
      }
    });
  };

  modelRoot.traverse((obj) => {
    const n = obj.name;
    if (!n) return;
    const lower = n.toLowerCase();
    // Native conical straw Sugegasa hat — visible ONLY in Era II (Heian)!
    if (lower.includes('ricehat')) {
      setMeshWithOutlineVisible(obj, era === 2);
      return;
    }
    // Skinned Blender Era1_Gear .. Era4_Gear meshes (including multi-material child primitives)
    for (let e = 1; e <= 4; e++) {
      if (n === `Era${e}_Gear` || n.startsWith(`Era${e}_Gear_`) || n.startsWith(`Era${e}_Gear.`)) {
        setMeshWithOutlineVisible(obj, era === e);
        return;
      }
    }
  });

  return { era, attachedNodes: [] };
}

// ==================== 3. CUT TREE STUMP & QUARRIED RUBBLE VISUALS ====================

export function createTreeStumpVisual(isBamboo: boolean): THREE.Group {
  const g = new THREE.Group();
  if (isBamboo) {
    const offsets: ReadonlyArray<[number, number, number]> = [
      [-0.22, 0.42, -0.14],
      [0.2, 0.36, 0.12],
      [-0.04, 0.48, 0.22],
      [0.24, 0.3, -0.2],
    ];
    for (const [ox, h, oz] of offsets) {
      addMesh(g, new THREE.CylinderGeometry(0.08, 0.095, h, 7), SHARED_MATS.bambooGreen, ox, h * 0.5, oz);
      addMesh(g, new THREE.CylinderGeometry(0.068, 0.068, 0.03, 7), SHARED_MATS.woodCut, ox, h + 0.01, oz);
    }
    return g;
  }
  addMesh(g, new THREE.CylinderGeometry(0.32, 0.46, 0.44, 9), SHARED_MATS.woodDark, 0, 0.22, 0);
  addMesh(g, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 9), SHARED_MATS.woodCut, 0, 0.45, 0);
  addMesh(g, new THREE.CylinderGeometry(0.11, 0.12, 0.72, 7), SHARED_MATS.woodWarm, 0.52, 0.12, 0.28, Math.PI / 2, 0.4, 0.65);
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.1, 0.58, 7), SHARED_MATS.woodWarm, -0.46, 0.1, 0.36, Math.PI / 2, -0.5, 0.4);
  return g;
}

// ==================== 4. JAPANESE TREASURE SHRINES (秘宝) ====================

export interface TreasureShrineVisual {
  id: number;
  group: THREE.Group;
  beaconRing: THREE.Mesh;
  floatingRelic: THREE.Object3D;
  lid?: THREE.Object3D;
  claimedVisualApplied: boolean;
}

export function createTreasureShrineVisual(tr: TreasureEntity): TreasureShrineVisual {
  const group = new THREE.Group();
  group.position.set(tr.x, tr.y, tr.z);
  group.rotation.y = tr.rotation;

  addMesh(group, new THREE.CylinderGeometry(1.18, 1.38, 0.24, 8), SHARED_MATS.stoneDark, 0, 0.12, 0);
  addMesh(group, new THREE.CylinderGeometry(0.92, 1.04, 0.18, 8), SHARED_MATS.stoneLight, 0, 0.32, 0);

  let lid: THREE.Object3D | undefined;
  const floatingRelic = new THREE.Group();
  floatingRelic.position.y = 1.65;
  group.add(floatingRelic);

  if (tr.kind === 'chest_koban' || tr.kind === 'shogun_armory') {
    const bodyMat = tr.kind === 'shogun_armory' ? SHARED_MATS.vermilion : SHARED_MATS.woodDark;
    addMesh(group, new THREE.BoxGeometry(1.18, 0.56, 0.78), bodyMat, 0, 0.69, 0);
    addMesh(group, new THREE.BoxGeometry(1.22, 0.1, 0.82), SHARED_MATS.gold, 0, 0.69, 0);
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.97, -0.39);
    addMesh(lidPivot, new THREE.BoxGeometry(1.2, 0.24, 0.8), bodyMat, 0, 0.12, 0.39);
    addMesh(lidPivot, new THREE.BoxGeometry(0.24, 0.26, 0.84), SHARED_MATS.gold, 0, 0.13, 0.39);
    group.add(lidPivot);
    lid = lidPivot;
    addMesh(floatingRelic, new THREE.OctahedronGeometry(0.28, 0), SHARED_MATS.gold, 0, 0, 0);
  } else if (tr.kind === 'sacred_sakura_reliquary') {
    addMesh(group, new THREE.CylinderGeometry(0.08, 0.09, 1.35, 6), SHARED_MATS.vermilion, -0.62, 1.05, 0);
    addMesh(group, new THREE.CylinderGeometry(0.08, 0.09, 1.35, 6), SHARED_MATS.vermilion, 0.62, 1.05, 0);
    addMesh(group, new THREE.BoxGeometry(1.65, 0.14, 0.24), SHARED_MATS.vermilion, 0, 1.72, 0);
    addMesh(group, new THREE.BoxGeometry(1.72, 0.08, 0.28), SHARED_MATS.roofTile, 0, 1.82, 0);
    addMesh(floatingRelic, new THREE.OctahedronGeometry(0.28, 0), SHARED_MATS.sakuraGlow, 0, -0.35, 0);
  } else if (tr.kind === 'jade_pagoda') {
    addMesh(group, new THREE.CylinderGeometry(0.45, 0.58, 0.6, 6), SHARED_MATS.stoneLight, 0, 0.72, 0);
    addMesh(group, new THREE.ConeGeometry(0.68, 0.45, 6), SHARED_MATS.roofTile, 0, 1.22, 0);
    addMesh(floatingRelic, new THREE.OctahedronGeometry(0.3, 0), SHARED_MATS.jadeGlow, 0, 0.1, 0);
  } else {
    addMesh(group, new THREE.BoxGeometry(0.72, 0.85, 0.72), SHARED_MATS.stoneLight, 0, 0.82, 0);
    addMesh(group, new THREE.BoxGeometry(0.95, 0.16, 0.95), SHARED_MATS.vermilion, 0, 1.3, 0);
    addMesh(floatingRelic, new THREE.BoxGeometry(0.26, 0.52, 0.06), SHARED_MATS.lanternGlow, 0, 0.18, 0);
  }

  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xf7cf56,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beaconRing = new THREE.Mesh(new THREE.RingGeometry(1.48, 1.72, 24), beaconMat);
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.08;
  group.add(beaconRing);

  return { id: tr.id, group, beaconRing, floatingRelic, lid, claimedVisualApplied: false };
}

export function animateTreasureShrine(vis: TreasureShrineVisual, claimed: boolean, time: number): void {
  if (claimed) {
    if (!vis.claimedVisualApplied) {
      vis.claimedVisualApplied = true;
      vis.beaconRing.visible = false;
      vis.floatingRelic.visible = false;
      if (vis.lid) vis.lid.rotation.x = -1.25;
    }
    return;
  }
  vis.beaconRing.visible = true;
  vis.floatingRelic.visible = true;
  vis.floatingRelic.rotation.y = time * 1.4 + vis.id;
  vis.floatingRelic.position.y = 1.65 + Math.sin(time * 2.6 + vis.id) * 0.16;
  const pulse = 1 + Math.sin(time * 3.1 + vis.id) * 0.09;
  vis.beaconRing.scale.setScalar(pulse);
  vis.beaconRing.rotation.z = time * 0.55;
}
