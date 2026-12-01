import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BuildingKind, TeamId } from '../data/types.ts';

/** Reusable stylised village pieces. Geometry is shared between all instances. */
export class JapaneseBuildings {
  private readonly templates = new Map<string, THREE.Group>();
  private readonly resources: Array<THREE.BufferGeometry | THREE.Material> = [];

  public create(kind: BuildingKind, team: TeamId | null): THREE.Group {
    const key = `${kind}:${team ?? 'neutral'}`;
    let template = this.templates.get(key);
    if (!template) {
      template = this.build(kind, team);
      this.templates.set(key, template);
    }
    return template.clone(true);
  }

  private build(kind: BuildingKind, team: TeamId | null): THREE.Group {
    const root = new THREE.Group();
    const parts = new Map<string, THREE.BufferGeometry[]>();
    const isDemonBarracks = kind === 'demon_barracks';
    const colors: Record<string, number> = isDemonBarracks
      ? { plaster: 0x3b1214, wood: 0x1b1216, roof: 0x240b0e, trim: 0xd9301c, stone: 0x2d2428, field: 0x3e7d6e, banner: 0xb81d18 }
      : { plaster: 0xe9dbbc, wood: 0x45302a, roof: 0x3c5053, trim: 0x8d382f, stone: 0x847c6b, field: 0x3e7d6e, banner: team === 1 ? 0xa4392f : 0x426882 };
    const add = (key: string, geo: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) => {
      geo.rotateY(ry); geo.translate(x, y, z);
      const list = parts.get(key) ?? []; list.push(geo); parts.set(key, list);
    };
    const box = (key: string, x: number, y: number, z: number, w: number, h: number, d: number) =>
      add(key, new THREE.BoxGeometry(w, h, d), x, y, z);
    // A broad hipped roof with lifted eaves and a dark ridge.
    const roof = (y: number, w: number, d: number, rise: number) => {
      const shape = new THREE.BufferGeometry();
      const p = [ -w/2,0,-d/2, w/2,0,-d/2, 0,rise,0, w/2,0,-d/2, w/2,0,d/2, 0,rise,0,
        w/2,0,d/2, -w/2,0,d/2, 0,rise,0, -w/2,0,d/2, -w/2,0,-d/2, 0,rise,0 ];
      shape.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); shape.computeVertexNormals();
      add('roof', shape, 0, y, 0);
      box('wood', 0, y - 0.03, 0, w + 0.12, 0.11, d + 0.12);
      box('trim', 0, y + rise + 0.02, 0, w * 0.18, 0.12, 0.12);
    };
    if (kind === 'farm') {
      box('field', 0, .09, 0, 5.4, .18, 5.4);
      for (let i = -2; i <= 2; i++) box('wood', i * .9, .19, 0, .08, .12, 5.2);
      for (let i = -2; i <= 2; i++) box('plaster', 0, .2, i * .95, 5.2, .04, .06);
    } else if (kind === 'wall') {
      box('plaster', 0, 1.0, 0, 4.8, 1.8, .55);
      box('stone', 0, .2, 0, 4.9, .4, .75);
      box('roof', 0, 2.02, 0, 5.0, .22, .9);
      for (const x of [-2.25, 0, 2.25]) box('wood', x, 1, 0, .16, 2, .65);
    } else if (kind === 'gate') {
      for (const sx of [-1.7, 1.7]) {
        box('stone', sx, 0.9, 0, 1.3, 1.8, 1.5);
        box('plaster', sx, 2.05, 0, 1.05, 0.65, 1.2);
        box('wood', sx, 1.8, 0, 1.15, 0.14, 1.3);
      }
      box('wood', 0, 2.15, 0, 2.3, 0.32, 1.05);
      box('plaster', 0, 2.65, 0, 3.6, 0.72, 1.15);
      box('wood', 0, 2.32, 0, 3.7, 0.12, 1.25);
      box('wood', -0.52, 1.0, 0, 0.98, 1.95, 0.24);
      box('wood', 0.52, 1.0, 0, 0.98, 1.95, 0.24);
      box('trim', -0.52, 1.05, 0.13, 0.76, 0.12, 0.04);
      box('trim', 0.52, 1.05, 0.13, 0.76, 0.12, 0.04);
      roof(3.0, 4.8, 2.1, 0.9);
    } else {
      const tall = kind === 'castle' || kind === 'watch_tower';
      const grand = kind === 'town_center' || kind === 'castle' || kind === 'shrine';
      const w = grand ? 4.6 : tall ? 2.8 : 3.5;
      const d = grand ? 3.8 : tall ? 2.8 : 3.0;
      const h = tall ? 2.8 : 1.9;
      box('stone', 0, .16, 0, w + .3, .32, d + .3);
      box('plaster', 0, .32 + h / 2, 0, w, h, d);
      for (const x of [-w/2, w/2]) for (const z of [-d/2, d/2]) box('wood', x, .32+h/2, z, .18, h, .18);
      box('wood', 0, .53, d/2+.03, w, .14, .12);
      box('wood', 0, h+.23, d/2+.03, w, .17, .12);
      box('wood', 0, 1.05, d/2+.06, .95, 1.45, .1);
      for (const x of [-1.1,1.1]) {
        box('wood', x, 1.34, d/2+.07, .72, .68, .09);
        box('plaster', x, 1.34, d/2+.13, .58, .54, .05);
        box('wood', x, 1.34, d/2+.17, .04, .54, .04);
        box('wood', x, 1.34, d/2+.17, .58, .04, .04);
      }
      roof(h+.36, w+1.0, d+1.0, grand ? 1.15 : .8);
      if (tall || grand) {
        const y = h + .65;
        box('plaster', 0, y+.65, 0, w*.55, 1.3, d*.55);
        for (const x of [-w*.27,w*.27]) for (const z of [-d*.27,d*.27]) box('wood',x,y+.65,z,.12,1.3,.12);
        roof(y+1.3, w*.78, d*.78, .7);
      }
      if (grand || kind === 'dojo' || isDemonBarracks) {
        box('wood', -w*.37, 1.05, d/2+.22, .07, 1.9, .07);
        box('banner', -w*.37, 1.45, d/2+.27, .55, .65, .06);
      }
      if (isDemonBarracks) {
        // Curved Oni horns & twin crimson shrine pillars framing Demon Barracks entrance
        for (const sx of [-1, 1]) {
          add('trim', new THREE.ConeGeometry(0.14, 0.85, 6), sx * 0.42, h + 1.45, 0, 0);
          box('trim', sx * 0.85, 1.15, d / 2 + 0.35, 0.16, 2.2, 0.16);
        }
        box('trim', 0, 2.25, d / 2 + 0.35, 2.15, 0.18, 0.22);
      }
    }
    for (const [key, list] of parts) {
      const merged = mergeGeometries(list, false);
      for (const geo of list) geo.dispose();
      if (!merged) continue;
      const isPaddyWater = key === 'field';
      const mat = new THREE.MeshStandardMaterial({
        color: colors[key],
        roughness: isPaddyWater ? 0.18 : 0.88,
        metalness: isPaddyWater ? 0.14 : 0.0,
        envMapIntensity: isPaddyWater ? 1.45 : 1.0,
        side: THREE.DoubleSide,
      });
      this.resources.push(merged, mat);
      const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = true; mesh.receiveShadow = true; root.add(mesh);
    }
    return root;
  }

  public dispose(): void { for (const resource of this.resources) resource.dispose(); this.resources.length = 0; this.templates.clear(); }
}
