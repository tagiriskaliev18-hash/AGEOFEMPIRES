import * as THREE from 'three';
import type { Age, BuildingKind, MythGuardianKind, TeamId, TreasureEntity } from '../data/types.ts';

// ==================== SHARED MATERIALS CACHE ====================

const SHARED_MATS = {
  stoneDark: new THREE.MeshStandardMaterial({ color: 0x5d6169, roughness: 0.92, metalness: 0.05 }),
  stoneLight: new THREE.MeshStandardMaterial({ color: 0x878a8e, roughness: 0.9, metalness: 0.04 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x452b1c, roughness: 0.84 }),
  woodWarm: new THREE.MeshStandardMaterial({ color: 0x7a4e2e, roughness: 0.82 }),
  woodCut: new THREE.MeshStandardMaterial({ color: 0xdfc18d, roughness: 0.78 }),
  bambooGreen: new THREE.MeshStandardMaterial({ color: 0x4d8c42, roughness: 0.74 }),
  vermilion: new THREE.MeshStandardMaterial({ color: 0xc92b1d, roughness: 0.56, metalness: 0.08 }),
  gold: new THREE.MeshStandardMaterial({
    color: 0xf2c64b,
    emissive: 0x5c3c08,
    emissiveIntensity: 0.25,
    roughness: 0.32,
    metalness: 0.78,
  }),
  plaster: new THREE.MeshStandardMaterial({ color: 0xf3ead4, roughness: 0.86 }),
  roofTile: new THREE.MeshStandardMaterial({ color: 0x2a3342, roughness: 0.72, metalness: 0.14 }),
  lanternGlow: new THREE.MeshStandardMaterial({
    color: 0xfff0c2,
    emissive: 0xff9b38,
    emissiveIntensity: 1.15,
    roughness: 0.55,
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
  bannerAlly: new THREE.MeshStandardMaterial({ color: 0x2d62a3, roughness: 0.78, side: THREE.DoubleSide }),
  bannerEnemy: new THREE.MeshStandardMaterial({ color: 0xc42d22, roughness: 0.78, side: THREE.DoubleSide }),
  // Mythic Yokai materials
  oniSkin: new THREE.MeshStandardMaterial({ color: 0xc92d24, roughness: 0.65 }),
  oniHair: new THREE.MeshStandardMaterial({ color: 0x1a141c, roughness: 0.82 }),
  oniHorn: new THREE.MeshStandardMaterial({ color: 0xf2e6c9, roughness: 0.55 }),
  oniClub: new THREE.MeshStandardMaterial({ color: 0x2b2d36, roughness: 0.42, metalness: 0.65 }),
  oniLoin: new THREE.MeshStandardMaterial({ color: 0xdba028, roughness: 0.8 }),
  tenguMask: new THREE.MeshStandardMaterial({ color: 0xd92920, roughness: 0.55 }),
  tenguRobe: new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.82 }),
  tenguWing: new THREE.MeshStandardMaterial({ color: 0x1c1c26, roughness: 0.72, side: THREE.DoubleSide }),
  tenguWingTrim: new THREE.MeshStandardMaterial({ color: 0xb8241d, roughness: 0.65, side: THREE.DoubleSide }),
  kitsuneFur: new THREE.MeshStandardMaterial({ color: 0xfdf8ef, roughness: 0.68 }),
  kitsuneTip: new THREE.MeshStandardMaterial({ color: 0xd93025, roughness: 0.62 }),
  kitsuneOrb: new THREE.MeshStandardMaterial({
    color: 0x8ef7ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  }),
  kappaSkin: new THREE.MeshStandardMaterial({ color: 0x3f9650, roughness: 0.58 }),
  kappaShell: new THREE.MeshStandardMaterial({ color: 0x265432, roughness: 0.68 }),
  kappaWater: new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  }),
  eyeGlow: new THREE.MeshStandardMaterial({
    color: 0xffe45e,
    emissive: 0xffc824,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  }),
};

// ==================== 1. ERA-EVOLVING BUILDING ARCHITECTURE ====================

export interface EraDecorResult {
  group: THREE.Group;
  banners: THREE.Object3D[];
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

/**
 * Builds distinct architectural upgrades for EVERY building type across Eras I -> II -> III -> IV:
 *  - Era I (Yayoi): Rustic timber stakes & humble village trim
 *  - Era II (Heian): Vermilion lacquer portal pillars, glowing chochin lanterns & clan banner
 *  - Era III (Kamakura): Fortified ishigaki stone plinth, ornate tiled brackets & twin war banners
 *  - Era IV (Sengoku): Monumental stepped ishigaki + gilded bronze trim + Golden Shachihoko roof finials!
 */
export function buildEraBuildingDecor(
  kind: BuildingKind,
  era: Age,
  team: TeamId,
  footprintRadius: number,
  roofHeight: number,
): EraDecorResult {
  const group = new THREE.Group();
  const banners: THREE.Object3D[] = [];
  const bannerMat = team === 0 ? SHARED_MATS.bannerAlly : SHARED_MATS.bannerEnemy;
  const r = footprintRadius;

  // --- SPECIAL: WALL (Ishigaki Fortification Evolution + Seamless End-Joint Pillars) ---
  if (kind === 'wall') {
    const postH = era === 1 ? 1.55 : era === 2 ? 1.85 : era === 3 ? 2.25 : 2.55;
    const postMat = era === 1 ? SHARED_MATS.woodDark : era === 2 ? SHARED_MATS.plaster : SHARED_MATS.stoneDark;
    const capMat = era === 1 ? SHARED_MATS.woodWarm : era === 4 ? SHARED_MATS.gold : SHARED_MATS.roofTile;
    for (const sx of [-1.36, 1.36]) {
      addMesh(group, new THREE.BoxGeometry(0.46, postH, 0.72), postMat, sx, postH * 0.5, 0);
      addMesh(group, new THREE.BoxGeometry(0.58, 0.16, 0.86), capMat, sx, postH + 0.08, 0);
    }
    if (era >= 3) {
      // Sloping ishigaki stone reinforcement apron along base
      addMesh(group, new THREE.BoxGeometry(2.85, 0.48, 0.96), SHARED_MATS.stoneDark, 0, 0.24, 0);
    }
    if (era === 4) {
      // Gilded fortress ridge trim & glowing lantern on parapet
      addMesh(group, new THREE.BoxGeometry(2.8, 0.12, 0.24), SHARED_MATS.gold, 0, roofHeight + 0.12, 0);
      addMesh(group, new THREE.SphereGeometry(0.13, 8, 6), SHARED_MATS.lanternGlow, 0, postH + 0.25, 0.32);
    }
    return { group, banners };
  }

  // --- SPECIAL: FARM (Rice Paddy Evolution) ---
  if (kind === 'farm') {
    const edge = r * 0.96;
    if (era === 1) {
      for (const sx of [-edge, edge]) {
        for (const sz of [-edge, edge]) {
          addMesh(group, new THREE.CylinderGeometry(0.06, 0.07, 0.65, 6), SHARED_MATS.bambooGreen, sx, 0.32, sz);
        }
      }
    } else if (era === 2) {
      // Wooden irrigation border + vermilion torii crop marker
      addMesh(group, new THREE.BoxGeometry(edge * 2.05, 0.14, 0.18), SHARED_MATS.woodWarm, 0, 0.08, edge);
      addMesh(group, new THREE.BoxGeometry(edge * 2.05, 0.14, 0.18), SHARED_MATS.woodWarm, 0, 0.08, -edge);
      addMesh(group, new THREE.CylinderGeometry(0.05, 0.06, 1.1, 6), SHARED_MATS.vermilion, -edge + 0.2, 0.55, edge - 0.2);
      addMesh(group, new THREE.SphereGeometry(0.12, 8, 6), SHARED_MATS.lanternGlow, -edge + 0.2, 1.15, edge - 0.2);
    } else if (era >= 3) {
      // Stone terraced paddy edging + wooden water sluice + golden harvest lanterns in Era 4
      addMesh(group, new THREE.BoxGeometry(edge * 2.1, 0.22, 0.24), SHARED_MATS.stoneLight, 0, 0.11, edge);
      addMesh(group, new THREE.BoxGeometry(edge * 2.1, 0.22, 0.24), SHARED_MATS.stoneLight, 0, 0.11, -edge);
      addMesh(group, new THREE.BoxGeometry(0.24, 0.22, edge * 2.1), SHARED_MATS.stoneLight, edge, 0.11, 0);
      addMesh(group, new THREE.BoxGeometry(0.24, 0.22, edge * 2.1), SHARED_MATS.stoneLight, -edge, 0.11, 0);
      if (era === 4) {
        for (const sx of [-edge, edge]) {
          addMesh(group, new THREE.BoxGeometry(0.22, 0.85, 0.22), SHARED_MATS.stoneDark, sx, 0.42, edge);
          addMesh(group, new THREE.BoxGeometry(0.28, 0.22, 0.28), SHARED_MATS.lanternGlow, sx, 0.94, edge);
          addMesh(group, new THREE.ConeGeometry(0.26, 0.18, 4), SHARED_MATS.gold, sx, 1.14, edge, 0, Math.PI / 4, 0);
        }
      }
    }
    return { group, banners };
  }

  // --- ALL STANDARD & GRAND JAPANESE BUILDINGS ---
  const span = r * 1.05;

  // Era I (Yayoi): Humble wooden corner fence stakes
  if (era === 1) {
    const stakeDist = span * 0.95;
    for (const sx of [-stakeDist, stakeDist]) {
      addMesh(group, new THREE.CylinderGeometry(0.055, 0.07, 0.72, 6), SHARED_MATS.woodWarm, sx, 0.36, stakeDist);
    }
    return { group, banners };
  }

  // Era II (Heian): Vermilion lacquered entrance pillars + glowing paper lanterns + single clan banner
  if (era >= 2) {
    const frontZ = span * 0.96;
    const gateSpread = Math.min(1.6, span * 0.46);
    for (const sx of [-gateSpread, gateSpread]) {
      addMesh(group, new THREE.CylinderGeometry(0.07, 0.085, 1.45, 7), SHARED_MATS.vermilion, sx, 0.72, frontZ);
      addMesh(group, new THREE.SphereGeometry(0.14, 8, 6), SHARED_MATS.lanternGlow, sx, 1.25, frontZ + 0.18);
    }
    // Single clan nobori banner
    const bPoleX = -span * 0.84;
    const bPoleZ = span * 0.78;
    const poleH = Math.max(2.6, roofHeight * 0.78);
    addMesh(group, new THREE.CylinderGeometry(0.04, 0.055, poleH, 6), SHARED_MATS.woodDark, bPoleX, poleH * 0.5, bPoleZ);
    addMesh(group, new THREE.BoxGeometry(0.55, 0.04, 0.04), SHARED_MATS.gold, bPoleX + 0.26, poleH - 0.12, bPoleZ);
    const cloth = addMesh(
      group,
      new THREE.PlaneGeometry(0.48, 1.15),
      bannerMat,
      bPoleX + 0.26,
      poleH - 0.72,
      bPoleZ,
    );
    banners.push(cloth);
  }

  // Era III (Kamakura): Sloping stone Ishigaki foundation + second war banner + ornate ridge ornament
  if (era >= 3) {
    const baseW = span * 1.98;
    const plinthH = kind === 'watch_tower' || kind === 'castle' ? 0.55 : 0.34;
    addMesh(group, new THREE.BoxGeometry(baseW, plinthH, baseW), SHARED_MATS.stoneDark, 0, plinthH * 0.5, 0);
    // Corner stone reinforcement blocks
    for (const sx of [-baseW * 0.48, baseW * 0.48]) {
      for (const sz of [-baseW * 0.48, baseW * 0.48]) {
        addMesh(group, new THREE.BoxGeometry(0.42, plinthH + 0.22, 0.42), SHARED_MATS.stoneLight, sx, (plinthH + 0.22) * 0.5, sz);
      }
    }
    // Second matching war banner on the opposite side
    const bPoleX = span * 0.84;
    const bPoleZ = span * 0.78;
    const poleH = Math.max(2.75, roofHeight * 0.82);
    addMesh(group, new THREE.CylinderGeometry(0.04, 0.055, poleH, 6), SHARED_MATS.woodDark, bPoleX, poleH * 0.5, bPoleZ);
    addMesh(group, new THREE.BoxGeometry(0.55, 0.04, 0.04), SHARED_MATS.gold, bPoleX - 0.26, poleH - 0.12, bPoleZ);
    const cloth = addMesh(
      group,
      new THREE.PlaneGeometry(0.48, 1.18),
      bannerMat,
      bPoleX - 0.26,
      poleH - 0.74,
      bPoleZ,
    );
    banners.push(cloth);
    // Dark tiled ridge accent beam
    addMesh(group, new THREE.BoxGeometry(span * 1.05, 0.18, 0.22), SHARED_MATS.roofTile, 0, roofHeight + 0.04, 0);
  }

  // Era IV (Sengoku): Imperial Golden Shachihoko Roof Finials + Gilded Corner Brackets + Grand Stone Terrace!
  if (era === 4) {
    const ridgeSpan = Math.min(2.2, span * 0.62);
    // Gilded imperial ridge bar
    addMesh(group, new THREE.BoxGeometry(ridgeSpan * 2.0, 0.14, 0.2), SHARED_MATS.gold, 0, roofHeight + 0.16, 0);
    // Iconic twin curved Golden Shachihoko (золотые сячихоко) crowning both ends of the roof!
    for (const side of [-1, 1]) {
      const shachi = new THREE.Group();
      shachi.position.set(side * ridgeSpan, roofHeight + 0.22, 0);
      addMesh(shachi, new THREE.CylinderGeometry(0.11, 0.15, 0.44, 7), SHARED_MATS.gold, 0, 0.2, 0, 0, 0, -side * 0.18);
      addMesh(shachi, new THREE.ConeGeometry(0.13, 0.34, 6), SHARED_MATS.gold, side * 0.1, 0.52, 0, 0, 0, side * 0.38);
      group.add(shachi);
    }
    // Central imperial golden crest medallion at apex
    addMesh(group, new THREE.OctahedronGeometry(0.22, 0), SHARED_MATS.gold, 0, roofHeight + 0.38, 0);

    // Gilded bronze corner trim on stone base + glowing corner lanterns
    const cOff = span * 0.96;
    for (const sx of [-cOff, cOff]) {
      for (const sz of [-cOff, cOff]) {
        addMesh(group, new THREE.BoxGeometry(0.32, 0.14, 0.32), SHARED_MATS.gold, sx, 0.56, sz);
      }
    }
  }

  return { group, banners };
}

export function animateEraDecorBanners(banners: THREE.Object3D[], time: number, seed: number): void {
  for (let i = 0; i < banners.length; i++) {
    const b = banners[i]!;
    b.rotation.y = Math.sin(time * 3.1 + seed + i * 1.4) * 0.22;
    b.rotation.z = Math.cos(time * 2.4 + seed + i) * 0.05;
  }
}

// ==================== 2. CUT TREE STUMP & QUARRIED RUBBLE VISUALS ====================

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
  // Flared Japanese bark stump + pale cut heartwood top + scattered firewood log
  addMesh(g, new THREE.CylinderGeometry(0.32, 0.46, 0.44, 9), SHARED_MATS.woodDark, 0, 0.22, 0);
  addMesh(g, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 9), SHARED_MATS.woodCut, 0, 0.45, 0);
  // Small chopped log resting beside the stump
  addMesh(g, new THREE.CylinderGeometry(0.11, 0.12, 0.72, 7), SHARED_MATS.woodWarm, 0.52, 0.12, 0.28, Math.PI / 2, 0.4, 0.65);
  addMesh(g, new THREE.CylinderGeometry(0.09, 0.1, 0.58, 7), SHARED_MATS.woodWarm, -0.46, 0.1, 0.36, Math.PI / 2, -0.5, 0.4);
  return g;
}

// ==================== 3. JAPANESE MYTHOLOGICAL YOKAI GUARDIANS (ANIMATED) ====================

export interface MythGuardianRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL?: THREE.Group;
  armR?: THREE.Group;
  legL?: THREE.Group;
  legR?: THREE.Group;
  wingL?: THREE.Group;
  wingR?: THREE.Group;
  tails?: THREE.Group[];
  orbs?: THREE.Mesh[];
  kind: MythGuardianKind;
}

export function createMythGuardianVisual(kind: MythGuardianKind): MythGuardianRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  root.add(body);

  if (kind === 'oni') {
    // Towering Crimson Horned Demon Warrior with Kanabo Iron War Club
    body.position.y = 1.05;
    addMesh(body, new THREE.BoxGeometry(0.95, 1.05, 0.62), SHARED_MATS.oniSkin, 0, 0.25, 0);
    // Tiger-skin loincloth belt
    addMesh(body, new THREE.BoxGeometry(0.98, 0.34, 0.66), SHARED_MATS.oniLoin, 0, -0.28, 0);
    // Spiked shoulder pads
    addMesh(body, new THREE.SphereGeometry(0.32, 8, 6), SHARED_MATS.oniSkin, -0.58, 0.58, 0);
    addMesh(body, new THREE.SphereGeometry(0.32, 8, 6), SHARED_MATS.oniSkin, 0.58, 0.58, 0);

    head.position.set(0, 0.96, 0.08);
    addMesh(head, new THREE.SphereGeometry(0.34, 10, 8), SHARED_MATS.oniSkin, 0, 0.12, 0);
    addMesh(head, new THREE.SphereGeometry(0.36, 8, 6), SHARED_MATS.oniHair, 0, 0.24, -0.08);
    // Twin curved ivory horns
    addMesh(head, new THREE.ConeGeometry(0.08, 0.44, 6), SHARED_MATS.oniHorn, -0.18, 0.48, 0.1, 0.2, 0, 0.26);
    addMesh(head, new THREE.ConeGeometry(0.08, 0.44, 6), SHARED_MATS.oniHorn, 0.18, 0.48, 0.1, 0.2, 0, -0.26);
    // Glowing golden eyes & tusks
    addMesh(head, new THREE.SphereGeometry(0.055, 6, 5), SHARED_MATS.eyeGlow, -0.12, 0.14, 0.3);
    addMesh(head, new THREE.SphereGeometry(0.055, 6, 5), SHARED_MATS.eyeGlow, 0.12, 0.14, 0.3);
    addMesh(head, new THREE.ConeGeometry(0.04, 0.14, 5), SHARED_MATS.oniHorn, -0.11, -0.02, 0.31, -0.2, 0, 0);
    addMesh(head, new THREE.ConeGeometry(0.04, 0.14, 5), SHARED_MATS.oniHorn, 0.11, -0.02, 0.31, -0.2, 0, 0);
    body.add(head);

    const armL = new THREE.Group();
    armL.position.set(-0.62, 0.55, 0);
    addMesh(armL, new THREE.CapsuleGeometry(0.17, 0.55, 4, 7), SHARED_MATS.oniSkin, 0, -0.35, 0);
    body.add(armL);

    const armR = new THREE.Group();
    armR.position.set(0.62, 0.55, 0);
    addMesh(armR, new THREE.CapsuleGeometry(0.17, 0.55, 4, 7), SHARED_MATS.oniSkin, 0, -0.35, 0);
    // Giant Iron-Studded Kanabo War Club
    const club = new THREE.Group();
    club.position.set(0.08, -0.68, 0.25);
    club.rotation.x = Math.PI * 0.38;
    addMesh(club, new THREE.CylinderGeometry(0.16, 0.08, 1.55, 8), SHARED_MATS.oniClub, 0, 0.55, 0);
    for (let s = 0; s < 5; s++) {
      const sy = 0.25 + s * 0.24;
      addMesh(club, new THREE.SphereGeometry(0.06, 5, 4), SHARED_MATS.gold, 0.16, sy, 0);
      addMesh(club, new THREE.SphereGeometry(0.06, 5, 4), SHARED_MATS.gold, -0.16, sy, 0);
      addMesh(club, new THREE.SphereGeometry(0.06, 5, 4), SHARED_MATS.gold, 0, sy, 0.16);
    }
    armR.add(club);
    body.add(armR);

    const legL = new THREE.Group();
    legL.position.set(-0.28, -0.45, 0);
    addMesh(legL, new THREE.CapsuleGeometry(0.18, 0.45, 4, 7), SHARED_MATS.oniSkin, 0, -0.32, 0);
    body.add(legL);

    const legR = new THREE.Group();
    legR.position.set(0.28, -0.45, 0);
    addMesh(legR, new THREE.CapsuleGeometry(0.18, 0.45, 4, 7), SHARED_MATS.oniSkin, 0, -0.32, 0);
    body.add(legR);

    return { root, body, head, armL, armR, legL, legR, kind };
  }

  if (kind === 'tengu') {
    // Winged Red-Masked Mountain Tengu Spirit Warrior
    body.position.y = 1.45;
    addMesh(body, new THREE.CylinderGeometry(0.28, 0.42, 1.05, 8), SHARED_MATS.tenguRobe, 0, 0.05, 0);
    addMesh(body, new THREE.BoxGeometry(0.62, 0.36, 0.36), SHARED_MATS.vermilion, 0, 0.36, 0);

    head.position.set(0, 0.72, 0.04);
    addMesh(head, new THREE.SphereGeometry(0.24, 9, 7), SHARED_MATS.tenguMask, 0, 0.08, 0);
    // Iconic Long Tengu Nose & Tokin Cap
    addMesh(head, new THREE.CylinderGeometry(0.035, 0.055, 0.28, 6), SHARED_MATS.tenguMask, 0, 0.06, 0.3, Math.PI / 2, 0, 0);
    addMesh(head, new THREE.CylinderGeometry(0.09, 0.09, 0.14, 6), SHARED_MATS.oniHair, 0, 0.32, 0.04);
    addMesh(head, new THREE.SphereGeometry(0.04, 6, 5), SHARED_MATS.eyeGlow, -0.09, 0.12, 0.22);
    addMesh(head, new THREE.SphereGeometry(0.04, 6, 5), SHARED_MATS.eyeGlow, 0.09, 0.12, 0.22);
    body.add(head);

    // Sweeping Articulated Black & Vermilion Feathered Wings
    const wingL = new THREE.Group();
    wingL.position.set(-0.26, 0.44, -0.18);
    addMesh(wingL, new THREE.BoxGeometry(1.15, 0.56, 0.06), SHARED_MATS.tenguWing, -0.58, 0.18, -0.1, 0, 0.22, 0.25);
    addMesh(wingL, new THREE.BoxGeometry(0.82, 0.38, 0.05), SHARED_MATS.tenguWingTrim, -0.95, 0.32, -0.18, 0, 0.35, 0.42);
    body.add(wingL);

    const wingR = new THREE.Group();
    wingR.position.set(0.26, 0.44, -0.18);
    addMesh(wingR, new THREE.BoxGeometry(1.15, 0.56, 0.06), SHARED_MATS.tenguWing, 0.58, 0.18, -0.1, 0, -0.22, -0.25);
    addMesh(wingR, new THREE.BoxGeometry(0.82, 0.38, 0.05), SHARED_MATS.tenguWingTrim, 0.95, 0.32, -0.18, 0, -0.35, -0.42);
    body.add(wingR);

    const armR = new THREE.Group();
    armR.position.set(0.36, 0.36, 0.06);
    addMesh(armR, new THREE.CapsuleGeometry(0.09, 0.42, 4, 6), SHARED_MATS.tenguRobe, 0, -0.22, 0.08);
    // Emerald-red Tengu Leaf Wind Fan (Uchiwa)
    addMesh(armR, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 7), SHARED_MATS.vermilion, 0.05, -0.45, 0.34, Math.PI / 2, 0, 0);
    body.add(armR);

    const armL = new THREE.Group();
    armL.position.set(-0.36, 0.36, 0.06);
    addMesh(armL, new THREE.CapsuleGeometry(0.09, 0.42, 4, 6), SHARED_MATS.tenguRobe, 0, -0.22, 0.08);
    body.add(armL);

    return { root, body, head, armL, armR, wingL, wingR, kind };
  }

  if (kind === 'kitsune') {
    // Mystical White Multi-Tailed Spirit Fox with Orbiting Foxfire Orbs
    body.position.y = 0.72;
    addMesh(body, new THREE.CapsuleGeometry(0.26, 0.72, 5, 8), SHARED_MATS.kitsuneFur, 0, 0.06, 0, Math.PI / 2, 0, 0);
    // Ceremonial Vermilion Shrine Scarf
    addMesh(body, new THREE.TorusGeometry(0.24, 0.065, 6, 12), SHARED_MATS.vermilion, 0, 0.14, 0.36, Math.PI / 2.2, 0, 0);

    head.position.set(0, 0.24, 0.56);
    addMesh(head, new THREE.SphereGeometry(0.22, 9, 7), SHARED_MATS.kitsuneFur, 0, 0.05, 0);
    addMesh(head, new THREE.ConeGeometry(0.11, 0.32, 6), SHARED_MATS.kitsuneFur, 0, 0.0, 0.24, Math.PI / 2, 0, 0);
    // Tall Pointed Fox Ears with Vermilion Tips
    addMesh(head, new THREE.ConeGeometry(0.07, 0.3, 5), SHARED_MATS.kitsuneTip, -0.14, 0.28, -0.02, -0.15, 0, 0.2);
    addMesh(head, new THREE.ConeGeometry(0.07, 0.3, 5), SHARED_MATS.kitsuneTip, 0.14, 0.28, -0.02, -0.15, 0, -0.2);
    addMesh(head, new THREE.SphereGeometry(0.036, 6, 5), SHARED_MATS.eyeGlow, -0.09, 0.08, 0.19);
    addMesh(head, new THREE.SphereGeometry(0.036, 6, 5), SHARED_MATS.eyeGlow, 0.09, 0.08, 0.19);
    body.add(head);

    // 5 Articulated Fanning Celestial Tails
    const tails: THREE.Group[] = [];
    for (let t = 0; t < 5; t++) {
      const fanAngle = (t - 2) * 0.36;
      const tg = new THREE.Group();
      tg.position.set(Math.sin(fanAngle) * 0.14, 0.16, -0.45);
      tg.rotation.set(-0.55 - Math.abs(t - 2) * 0.08, fanAngle, 0);
      addMesh(tg, new THREE.CapsuleGeometry(0.085, 0.62, 4, 7), SHARED_MATS.kitsuneFur, 0, 0.32, -0.16, -0.5, 0, 0);
      addMesh(tg, new THREE.ConeGeometry(0.095, 0.28, 6), SHARED_MATS.kitsuneTip, 0, 0.68, -0.35, -0.5, 0, 0);
      body.add(tg);
      tails.push(tg);
    }

    // 3 Orbiting Glowing Kitsunebi Foxfire Orbs
    const orbs: THREE.Mesh[] = [];
    for (let o = 0; o < 3; o++) {
      const orb = addMesh(body, new THREE.SphereGeometry(0.11, 8, 6), SHARED_MATS.kitsuneOrb, 0, 0.85, 0);
      orb.castShadow = false;
      orbs.push(orb);
    }

    const legL = new THREE.Group();
    legL.position.set(-0.18, -0.12, 0.28);
    addMesh(legL, new THREE.CylinderGeometry(0.06, 0.05, 0.56, 6), SHARED_MATS.kitsuneFur, 0, -0.28, 0);
    addMesh(legL, new THREE.CylinderGeometry(0.06, 0.05, 0.56, 6), SHARED_MATS.kitsuneFur, 0, -0.28, -0.6);
    body.add(legL);

    const legR = new THREE.Group();
    legR.position.set(0.18, -0.12, 0.28);
    addMesh(legR, new THREE.CylinderGeometry(0.06, 0.05, 0.56, 6), SHARED_MATS.kitsuneFur, 0, -0.28, 0);
    addMesh(legR, new THREE.CylinderGeometry(0.06, 0.05, 0.56, 6), SHARED_MATS.kitsuneFur, 0, -0.28, -0.6);
    body.add(legR);

    return { root, body, head, legL, legR, tails, orbs, kind };
  }

  // Default: KAPPA (River Turtle-Shell Spirit with Luminous Head Water Dish)
  body.position.y = 0.78;
  addMesh(body, new THREE.SphereGeometry(0.38, 9, 8), SHARED_MATS.kappaSkin, 0, 0.05, 0);
  // Faceted Turtle Shell Carapace on back
  addMesh(body, new THREE.SphereGeometry(0.42, 8, 6), SHARED_MATS.kappaShell, 0, 0.08, -0.18);

  head.position.set(0, 0.52, 0.08);
  addMesh(head, new THREE.SphereGeometry(0.25, 9, 7), SHARED_MATS.kappaSkin, 0, 0.06, 0);
  // Beak snout
  addMesh(head, new THREE.ConeGeometry(0.085, 0.2, 5), SHARED_MATS.gold, 0, 0.02, 0.25, Math.PI / 2, 0, 0);
  // Glowing turquoise water dish (sara) ringed with dark hair on top of head
  addMesh(head, new THREE.TorusGeometry(0.16, 0.048, 6, 12), SHARED_MATS.oniHair, 0, 0.26, 0, Math.PI / 2, 0, 0);
  addMesh(head, new THREE.CylinderGeometry(0.14, 0.14, 0.04, 10), SHARED_MATS.kappaWater, 0, 0.27, 0);
  addMesh(head, new THREE.SphereGeometry(0.042, 6, 5), SHARED_MATS.eyeGlow, -0.09, 0.1, 0.21);
  addMesh(head, new THREE.SphereGeometry(0.042, 6, 5), SHARED_MATS.eyeGlow, 0.09, 0.1, 0.21);
  body.add(head);

  const armL = new THREE.Group();
  armL.position.set(-0.38, 0.16, 0.05);
  addMesh(armL, new THREE.CapsuleGeometry(0.09, 0.42, 4, 6), SHARED_MATS.kappaSkin, 0, -0.2, 0.12, 0.35, 0, 0);
  body.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.38, 0.16, 0.05);
  addMesh(armR, new THREE.CapsuleGeometry(0.09, 0.42, 4, 6), SHARED_MATS.kappaSkin, 0, -0.2, 0.12, 0.35, 0, 0);
  body.add(armR);

  const legL = new THREE.Group();
  legL.position.set(-0.18, -0.26, 0);
  addMesh(legL, new THREE.CapsuleGeometry(0.1, 0.3, 4, 6), SHARED_MATS.kappaSkin, 0, -0.22, 0);
  body.add(legL);

  const legR = new THREE.Group();
  legR.position.set(0.18, -0.26, 0);
  addMesh(legR, new THREE.CapsuleGeometry(0.1, 0.3, 4, 6), SHARED_MATS.kappaSkin, 0, -0.22, 0);
  body.add(legR);

  return { root, body, head, armL, armR, legL, legR, kind };
}

export function animateMythGuardian(
  rig: MythGuardianRig,
  state: 'Idle' | 'Walk' | 'Run' | 'Attack' | 'Death',
  time: number,
  seed: number,
): void {
  const t = time + seed * 1.73;

  if (state === 'Death') {
    rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, -Math.PI * 0.46, 0.12);
    rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, 0.22, 0.12);
    if (rig.orbs) {
      for (const orb of rig.orbs) orb.visible = false;
    }
    return;
  }

  const baseBodyY =
    rig.kind === 'tengu' ? 1.45 : rig.kind === 'oni' ? 1.05 : rig.kind === 'kappa' ? 0.78 : 0.72;
  rig.body.rotation.x = 0;
  rig.body.rotation.z = 0;

  if (rig.kind === 'tengu') {
    const flapFreq = state === 'Run' || state === 'Attack' ? 11.5 : 6.2;
    const flapAmp = state === 'Attack' ? 0.65 : 0.42;
    const flap = Math.sin(t * flapFreq) * flapAmp;
    rig.body.position.y = baseBodyY + Math.sin(t * 3.4) * 0.16 + (state === 'Run' ? 0.18 : 0);
    rig.body.rotation.x = state === 'Run' ? 0.24 : state === 'Attack' ? 0.18 : 0.04;
    if (rig.wingL) rig.wingL.rotation.z = flap;
    if (rig.wingR) rig.wingR.rotation.z = -flap;
    if (rig.armR) {
      rig.armR.rotation.x = state === 'Attack' ? -1.1 + Math.sin(t * 14) * 0.75 : Math.sin(t * 2.5) * 0.15;
    }
    rig.head.rotation.y = Math.sin(t * 1.6) * 0.18;
    return;
  }

  if (rig.kind === 'kitsune') {
    const stride = state === 'Run' ? 11.0 : state === 'Walk' ? 6.5 : 2.2;
    rig.body.position.y = baseBodyY + (state === 'Run' ? Math.abs(Math.sin(t * stride)) * 0.16 : Math.sin(t * 2.6) * 0.04);
    rig.body.rotation.x = state === 'Attack' ? -0.16 : 0;
    if (rig.legL) rig.legL.rotation.x = state === 'Idle' ? 0 : Math.sin(t * stride) * 0.55;
    if (rig.legR) rig.legR.rotation.x = state === 'Idle' ? 0 : -Math.sin(t * stride) * 0.55;
    if (rig.tails) {
      for (let i = 0; i < rig.tails.length; i++) {
        const tg = rig.tails[i]!;
        tg.rotation.z = Math.sin(t * (state === 'Attack' ? 8.0 : 3.2) + i * 0.75) * 0.24;
      }
    }
    if (rig.orbs) {
      const orbSpd = state === 'Attack' ? 4.8 : 2.1;
      const orbRad = state === 'Attack' ? 0.92 : 0.66;
      for (let i = 0; i < rig.orbs.length; i++) {
        const orb = rig.orbs[i]!;
        orb.visible = true;
        const ang = t * orbSpd + (i / rig.orbs.length) * Math.PI * 2;
        orb.position.set(Math.cos(ang) * orbRad, 0.72 + Math.sin(t * 3.5 + i * 2) * 0.16, Math.sin(ang) * orbRad);
      }
    }
    return;
  }

  // Oni & Kappa biped articulated stride & slam animations
  const freq = state === 'Run' ? 8.8 : state === 'Walk' ? 5.6 : 2.2;
  const amp = state === 'Run' ? 0.62 : state === 'Walk' ? 0.38 : 0.0;
  rig.body.position.y = baseBodyY + (amp > 0 ? Math.abs(Math.sin(t * freq)) * 0.11 : Math.sin(t * 2.4) * 0.035);
  rig.body.rotation.z = amp > 0 ? Math.sin(t * freq) * 0.065 : 0;

  if (rig.legL) rig.legL.rotation.x = Math.sin(t * freq) * amp;
  if (rig.legR) rig.legR.rotation.x = -Math.sin(t * freq) * amp;

  if (state === 'Attack') {
    const slam = Math.sin(t * 9.5);
    if (rig.armR) rig.armR.rotation.x = -1.35 + Math.max(0, slam) * 2.1;
    if (rig.armL) rig.armL.rotation.x = -0.55 - Math.max(0, slam) * 0.6;
    rig.body.rotation.x = Math.max(0, slam) * 0.22;
  } else {
    if (rig.armL) rig.armL.rotation.x = -Math.sin(t * freq) * amp * 0.7;
    if (rig.armR) rig.armR.rotation.x = Math.sin(t * freq) * amp * 0.7 - (rig.kind === 'oni' ? 0.3 : 0);
  }
  rig.head.rotation.y = Math.sin(t * 1.5) * 0.14;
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

  // Stepped mossy stone altar plinth
  addMesh(group, new THREE.CylinderGeometry(1.18, 1.38, 0.24, 8), SHARED_MATS.stoneDark, 0, 0.12, 0);
  addMesh(group, new THREE.CylinderGeometry(0.92, 1.04, 0.18, 8), SHARED_MATS.stoneLight, 0, 0.32, 0);

  let lid: THREE.Object3D | undefined;
  const floatingRelic = new THREE.Group();
  floatingRelic.position.y = 1.65;
  group.add(floatingRelic);

  if (tr.kind === 'chest_koban' || tr.kind === 'shogun_armory') {
    // Ornate Lacquered Samurai Treasure Chest with Golden Straps
    const bodyMat = tr.kind === 'shogun_armory' ? SHARED_MATS.vermilion : SHARED_MATS.woodDark;
    addMesh(group, new THREE.BoxGeometry(1.18, 0.56, 0.78), bodyMat, 0, 0.69, 0);
    addMesh(group, new THREE.BoxGeometry(1.22, 0.1, 0.82), SHARED_MATS.gold, 0, 0.69, 0);
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.97, -0.39);
    addMesh(lidPivot, new THREE.BoxGeometry(1.2, 0.24, 0.8), bodyMat, 0, 0.12, 0.39);
    addMesh(lidPivot, new THREE.BoxGeometry(0.24, 0.26, 0.84), SHARED_MATS.gold, 0, 0.13, 0.39);
    group.add(lidPivot);
    lid = lidPivot;
    // Floating Golden Koban / Crest
    addMesh(floatingRelic, new THREE.OctahedronGeometry(0.28, 0), SHARED_MATS.gold, 0, 0, 0);
  } else if (tr.kind === 'sacred_sakura_reliquary') {
    // Miniature Vermilion Shinto Reliquary Shrine with Sakura Crystal
    addMesh(group, new THREE.CylinderGeometry(0.08, 0.09, 1.35, 6), SHARED_MATS.vermilion, -0.62, 1.05, 0);
    addMesh(group, new THREE.CylinderGeometry(0.08, 0.09, 1.35, 6), SHARED_MATS.vermilion, 0.62, 1.05, 0);
    addMesh(group, new THREE.BoxGeometry(1.65, 0.14, 0.24), SHARED_MATS.vermilion, 0, 1.72, 0);
    addMesh(group, new THREE.BoxGeometry(1.72, 0.08, 0.28), SHARED_MATS.roofTile, 0, 1.82, 0);
    addMesh(floatingRelic, new THREE.OctahedronGeometry(0.28, 0), SHARED_MATS.sakuraGlow, 0, -0.35, 0);
  } else if (tr.kind === 'jade_pagoda') {
    // Tiered Jade Stupa Pagoda
    addMesh(group, new THREE.BoxGeometry(0.84, 0.44, 0.84), SHARED_MATS.stoneLight, 0, 0.62, 0);
    addMesh(group, new THREE.ConeGeometry(0.76, 0.32, 4), SHARED_MATS.jadeGlow, 0, 1.0, 0, 0, Math.PI / 4, 0);
    addMesh(group, new THREE.BoxGeometry(0.56, 0.36, 0.56), SHARED_MATS.stoneLight, 0, 1.28, 0);
    addMesh(group, new THREE.ConeGeometry(0.55, 0.28, 4), SHARED_MATS.gold, 0, 1.6, 0, 0, Math.PI / 4, 0);
    addMesh(floatingRelic, new THREE.OctahedronGeometry(0.24, 0), SHARED_MATS.jadeGlow, 0, 0.45, 0);
  } else {
    // Kami Ofuda Spirit Altar
    addMesh(group, new THREE.BoxGeometry(0.76, 0.72, 0.76), SHARED_MATS.vermilion, 0, 0.76, 0);
    addMesh(group, new THREE.ConeGeometry(0.82, 0.34, 4), SHARED_MATS.roofTile, 0, 1.28, 0, 0, Math.PI / 4, 0);
    addMesh(floatingRelic, new THREE.OctahedronGeometry(0.28, 0), SHARED_MATS.jadeGlow, 0, 0.25, 0);
  }

  // Glowing golden floor beacon ring
  const ringGeo = new THREE.RingGeometry(1.38, 1.68, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd859,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beaconRing = new THREE.Mesh(ringGeo, ringMat);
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
  vis.floatingRelic.rotation.y = time * 1.6 + vis.id;
  vis.floatingRelic.position.y = 1.68 + Math.sin(time * 2.8 + vis.id) * 0.14;
  const pulse = 1.0 + Math.sin(time * 3.2 + vis.id) * 0.08;
  vis.beaconRing.scale.setScalar(pulse);
  vis.beaconRing.rotation.y = time * 0.4;
}
