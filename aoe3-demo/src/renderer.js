/* ============================================================================
 * AGE OF EMPIRES III: REMASTERED DEMO — Full 3D WebGL PBR Renderer (Three.js)
 * Real 3D terrain heightmap, animated river water, PCF soft golden-hour
 * shadows, multi-part 3D colonial architecture & articulated 3D units,
 * volumetric black-powder VFX, GPU Fog of War, and crisp 2D tactical overlay.
 * ============================================================================ */
window.AOE3 = window.AOE3 || {};

(function (NS) {
  'use strict';

  const T = NS.TERRAIN;

  class Renderer3D {
    constructor(canvas, minimapCanvas, engine) {
      this.canvas = canvas;
      this.overlayCanvas = document.getElementById('overlay-canvas');
      this.octx = this.overlayCanvas ? this.overlayCanvas.getContext('2d') : null;
      this.minimapCanvas = minimapCanvas;
      this.mctx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
      this.engine = engine;

      // Camera target in world (x, y) -> 3D (x, h, z=y)
      this.camX = engine.map.p0Base.x + 1.5;
      this.camY = engine.map.p0Base.y - 1.5;
      this.zoom = 1.0;
      this.minZoom = 0.52;
      this.maxZoom = 2.05;
      this.camYaw = Math.PI * 0.25; // Classic AoE3 3D diagonal angle (rotatable!)
      this.camPitch = 0.74;         // ~42 deg cinematic colonial RTS angle

      this.viewW = 1280;
      this.viewH = 720;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);

      // UI overlays driven by main.js
      this.selectionBox = null;
      this.buildGhost = null;
      this.attackMoveMode = false;
      this.crackshotMode = false;

      // Dynamic 3D scene registries
      this.unitMeshes = new Map();
      this.buildingMeshes = new Map();
      this.resMeshes = new Map();
      this.treasureMeshes = new Map();
      this.socketMeshes = new Map();
      this.projMeshes = [];
      this.particleMeshes = [];
      this.craterMeshes = [];
      this.pulseMeshes = [];
      this.ghostMesh = null;
      this.ghostType = null;

      this._initThree();
      this._initProceduralMaterials();
      this._buildTerrainAndWater();
      this._buildFogOfWarLayer();
      this._buildStagecoach();
      this._buildMinimapCache();
      this.resize();
      this._updateCameraTransform();
    }

    // -------------------------------------------------------------------------
    // Three.js Scene, Golden-Hour Lighting & Shadow Rig
    // -------------------------------------------------------------------------
    _initThree() {
      const THREE = window.THREE;
      if (THREE.ColorManagement) {
        THREE.ColorManagement.legacyMode = false;
      }
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x6d93b3);
      this.scene.fog = new THREE.FogExp2(0x8aa3b0, 0.0046);

      this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 220);

      // Balanced colonial daylight hemisphere fill + golden-hour sun shadows
      this.hemiLight = new THREE.HemisphereLight(0xa8ccf0, 0x4a3c24, 0.62);
      this.scene.add(this.hemiLight);

      // Warm golden-hour directional sunlight casting crisp 2048px soft shadows
      this.sunLight = new THREE.DirectionalLight(0xffecc2, 1.72);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 2048;
      this.sunLight.shadow.mapSize.height = 2048;
      this.sunLight.shadow.camera.near = 4;
      this.sunLight.shadow.camera.far = 110;
      const d = 32;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.00055;
      this.sunLight.shadow.normalBias = 0.035;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      // Subtle cool sky back-rim light for metallic bayonets & bronze cannons
      this.rimLight = new THREE.DirectionalLight(0x84b0e4, 0.34);
      this.rimLight.position.set(-28, 22, -24);
      this.scene.add(this.rimLight);

      // Reusable scratch vectors & raycaster
      this._v3 = new THREE.Vector3();
      this._raycaster = new THREE.Raycaster();
      this._ndc = new THREE.Vector2();
    }

    // -------------------------------------------------------------------------
    // Procedural PBR Canvas Textures & Shared Geometries/Materials
    // -------------------------------------------------------------------------
    _makePatternTexture(size, drawFn, repeatX = 1, repeatY = 1) {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      drawFn(c.getContext('2d'), size);
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = 4;
      return tex;
    }

    _initProceduralMaterials() {
      const THREE = window.THREE;

      // Brick wall texture
      const brickTex = this._makePatternTexture(128, (g, s) => {
        g.fillStyle = '#9c5a44';
        g.fillRect(0, 0, s, s);
        for (let row = 0; row < 8; row++) {
          const y = row * 16;
          const off = (row % 2) * 16;
          for (let col = -1; col < 5; col++) {
            const shade = ((row * 7 + col * 13) % 5) * 6 - 12;
            g.fillStyle = `rgb(${156 + shade},${88 + shade * 0.6},${66 + shade * 0.5})`;
            g.fillRect(col * 32 + off + 1, y + 1, 30, 14);
          }
        }
        g.fillStyle = 'rgba(218,205,186,0.35)';
        for (let row = 0; row < 8; row++) g.fillRect(0, row * 16, s, 1.5);
      }, 2, 2);

      // Colonial stucco + half-timber texture
      const stuccoTex = this._makePatternTexture(128, (g, s) => {
        g.fillStyle = '#dfd2b8';
        g.fillRect(0, 0, s, s);
        for (let i = 0; i < 450; i++) {
          const x = (i * 53) % s;
          const y = (i * 97) % s;
          g.fillStyle = i % 2 === 0 ? 'rgba(170,152,122,0.22)' : 'rgba(255,248,232,0.22)';
          g.fillRect(x, y, 4, 4);
        }
        // Timber framing
        g.fillStyle = '#5c3f26';
        g.fillRect(0, 0, s, 7);
        g.fillRect(0, s - 7, s, 7);
        g.fillRect(0, 0, 7, s);
        g.fillRect(s - 7, 0, 7, s);
        g.fillRect(s * 0.5 - 3, 0, 6, s);
      }, 1, 1);

      // Stone masonry texture
      const stoneTex = this._makePatternTexture(128, (g, s) => {
        g.fillStyle = '#8b857a';
        g.fillRect(0, 0, s, s);
        for (let r = 0; r < 6; r++) {
          for (let c = 0; c < 4; c++) {
            const v = 122 + (((r * 17 + c * 29) % 7) - 3) * 8;
            g.fillStyle = `rgb(${v},${v - 3},${v - 9})`;
            g.fillRect(c * 32 + (r % 2) * 14 + 1, r * 21 + 1, 30, 19);
          }
        }
      }, 2, 2);

      // Wood plank texture
      const woodTex = this._makePatternTexture(128, (g, s) => {
        g.fillStyle = '#7c5330';
        g.fillRect(0, 0, s, s);
        for (let i = 0; i < 8; i++) {
          const v = (((i * 19) % 5) - 2) * 7;
          g.fillStyle = `rgb(${124 + v},${83 + v * 0.7},${48 + v * 0.5})`;
          g.fillRect(0, i * 16, s, 15);
          g.fillStyle = 'rgba(40,24,10,0.45)';
          g.fillRect(0, i * 16 + 15, s, 1);
        }
      }, 2, 2);

      // Roof shingle texture
      const roofTex = this._makePatternTexture(128, (g, s) => {
        g.fillStyle = '#8b4130';
        g.fillRect(0, 0, s, s);
        for (let r = 0; r < 10; r++) {
          for (let c = 0; c < 8; c++) {
            const d = (((r * 11 + c * 23) % 5) - 2) * 8;
            g.fillStyle = `rgb(${138 + d},${65 + d * 0.5},${48 + d * 0.4})`;
            g.fillRect(c * 16 + (r % 2) * 8 + 1, r * 13 + 1, 14, 11);
          }
        }
      }, 2, 2);

      this.mats = {
        brick: new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.85, metalness: 0.04 }),
        stucco: new THREE.MeshStandardMaterial({ map: stuccoTex, roughness: 0.86, metalness: 0.02 }),
        stone: new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.88, metalness: 0.06 }),
        wood: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.84, metalness: 0.03 }),
        darkWood: new THREE.MeshStandardMaterial({ color: 0x4c321b, roughness: 0.88 }),
        roofTile: new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.78 }),
        roofSlate: new THREE.MeshStandardMaterial({ color: 0x3b4858, roughness: 0.72, metalness: 0.12 }),
        whiteTrim: new THREE.MeshStandardMaterial({ color: 0xeee6d5, roughness: 0.75 }),
        gold: new THREE.MeshStandardMaterial({ color: 0xe6b942, roughness: 0.28, metalness: 0.86 }),
        bronze: new THREE.MeshStandardMaterial({ color: 0xc29238, roughness: 0.26, metalness: 0.88 }),
        steel: new THREE.MeshStandardMaterial({ color: 0xd0dbe4, roughness: 0.24, metalness: 0.88 }),
        iron: new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.42, metalness: 0.78 }),
        windowGlow: new THREE.MeshStandardMaterial({ color: 0xffe094, emissive: 0xffa834, emissiveIntensity: 0.7, roughness: 0.25 }),
        furnaceGlow: new THREE.MeshStandardMaterial({ color: 0xff8a24, emissive: 0xff5a00, emissiveIntensity: 1.6 }),
        skin: new THREE.MeshStandardMaterial({ color: 0xebc09a, roughness: 0.72 }),
        hatBlack: new THREE.MeshStandardMaterial({ color: 0x1c1e24, roughness: 0.78 }),
        pantsWhite: new THREE.MeshStandardMaterial({ color: 0xeae4d3, roughness: 0.82 }),
        pantsBrown: new THREE.MeshStandardMaterial({ color: 0x523c28, roughness: 0.88 }),
        settlerCoat: new THREE.MeshStandardMaterial({ color: 0xb69c72, roughness: 0.85 }),
        jaegerCoat: new THREE.MeshStandardMaterial({ color: 0x2e5c36, roughness: 0.82 }),
        militiaCoat: new THREE.MeshStandardMaterial({ color: 0x8a744e, roughness: 0.85 }),
        horseBrown: new THREE.MeshStandardMaterial({ color: 0x6f4022, roughness: 0.76 }),
        horseMane: new THREE.MeshStandardMaterial({ color: 0x29170b, roughness: 0.9 }),
        wolfFur: new THREE.MeshStandardMaterial({ color: 0x625a52, roughness: 0.9 }),
        bisonFur: new THREE.MeshStandardMaterial({ color: 0x4f301b, roughness: 0.92 }),
        bisonHead: new THREE.MeshStandardMaterial({ color: 0x351e10, roughness: 0.94 }),
        bark: new THREE.MeshStandardMaterial({ color: 0x563922, roughness: 0.94 }),
        pine1: new THREE.MeshStandardMaterial({ color: 0x244d24, roughness: 0.88 }),
        pine2: new THREE.MeshStandardMaterial({ color: 0x32642d, roughness: 0.86 }),
        pine3: new THREE.MeshStandardMaterial({ color: 0x437a36, roughness: 0.84 }),
        oak1: new THREE.MeshStandardMaterial({ color: 0x366028, roughness: 0.86 }),
        oak2: new THREE.MeshStandardMaterial({ color: 0x507d32, roughness: 0.84 }),
        oak3: new THREE.MeshStandardMaterial({ color: 0x6f943c, roughness: 0.82 }),
        rock: new THREE.MeshStandardMaterial({ color: 0x545960, roughness: 0.82, metalness: 0.16 }),
        silverOre: new THREE.MeshStandardMaterial({ color: 0xe6eef6, roughness: 0.16, metalness: 0.94 }),
        berry: new THREE.MeshStandardMaterial({ color: 0xd92b38, roughness: 0.4 }),
        wheat: new THREE.MeshStandardMaterial({ color: 0xc9a13e, roughness: 0.9 }),
        sail: new THREE.MeshStandardMaterial({ color: 0xf4ecd4, roughness: 0.82, side: THREE.DoubleSide }),
        scaffold: new THREE.MeshStandardMaterial({ color: 0xb99052, roughness: 0.9 }),
        smokeWhite: new THREE.MeshLambertMaterial({ color: 0xece8e0, transparent: true, opacity: 0.42, depthWrite: false }),
        smokeDark: new THREE.MeshLambertMaterial({ color: 0x352e29, transparent: true, opacity: 0.52, depthWrite: false }),
        fire: new THREE.MeshBasicMaterial({ color: 0xff8d24, transparent: true, opacity: 0.92 }),
        spark: new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 0.95 }),
        debrisWood: new THREE.MeshStandardMaterial({ color: 0x7c502c, roughness: 0.9 }),
      };

      // Per-team vibrant cloth materials
      this.teamMats = {};
      for (const owner of [-1, 0, 1]) {
        const col = owner === -1 ? 0x6a4f38 : new THREE.Color(this.engine.players[owner].civ.color);
        const acc = owner === -1 ? 0xd2b464 : new THREE.Color(this.engine.players[owner].civ.accent);
        this.teamMats[owner] = {
          primary: new THREE.MeshStandardMaterial({ color: col, roughness: 0.72, metalness: 0.06 }),
          accent: new THREE.MeshStandardMaterial({ color: acc, roughness: 0.45, metalness: 0.45 }),
          flag: new THREE.MeshStandardMaterial({ color: col, roughness: 0.75, side: THREE.DoubleSide }),
          ring: new THREE.MeshBasicMaterial({
            color: owner === 0 ? 0xf6d86b : 0xe84c3d,
            transparent: true,
            opacity: 0.92,
            side: THREE.DoubleSide,
          }),
        };
      }

      // Reusable base geometries
      this.geos = {
        sphere: new THREE.SphereGeometry(1, 10, 8),
        box: new THREE.BoxGeometry(1, 1, 1),
        cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
        cone: new THREE.ConeGeometry(1, 1, 8),
        ring: new THREE.RingGeometry(0.78, 1.0, 24),
        disk: new THREE.CircleGeometry(1, 20),
      };
    }

    // -------------------------------------------------------------------------
    // True 3D Displaced Heightmap Terrain + Animated Reflective Water
    // -------------------------------------------------------------------------
    getTerrainHeight(wx, wy) {
      const map = this.engine.map;
      const W = map.width;
      const H = map.height;
      const fx = Math.max(0, Math.min(W - 1.001, wx));
      const fy = Math.max(0, Math.min(H - 1.001, wy));
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(W - 1, x0 + 1);
      const y1 = Math.min(H - 1, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;

      const sample = (ix, iy) => {
        const idx = iy * W + ix;
        const tile = map.tiles[idx];
        const e = map.elevation[idx];
        if (tile === T.WATER) return -0.92;
        if (tile === T.FORD) return -0.22;
        if (tile === T.SAND) return 0.06 + e * 0.25;
        if (tile === T.ROAD) return 0.14 + e * 0.75;
        if (tile === T.HILL) return 0.35 + e * 2.15;
        return 0.12 + e * 1.15;
      };

      const h00 = sample(x0, y0);
      const h10 = sample(x1, y0);
      const h01 = sample(x0, y1);
      const h11 = sample(x1, y1);
      const h0 = h00 + (h10 - h00) * tx;
      const h1 = h01 + (h11 - h01) * tx;
      return h0 + (h1 - h0) * ty;
    }

    _buildTerrainAndWater() {
      const THREE = window.THREE;
      const map = this.engine.map;
      const W = map.width;
      const H = map.height;

      // 1. Paint high-resolution 1024x1024 terrain albedo & bump maps
      const texSize = 1024;
      const albCanvas = document.createElement('canvas');
      albCanvas.width = texSize;
      albCanvas.height = texSize;
      const ag = albCanvas.getContext('2d');

      const tileColors = {
        [T.GRASS]: [92, 128, 55],
        [T.MEADOW]: [116, 148, 66],
        [T.DIRT]: [136, 117, 78],
        [T.ROAD]: [168, 140, 96],
        [T.SAND]: [198, 178, 132],
        [T.WATER]: [34, 72, 86],
        [T.FORD]: [128, 134, 114],
        [T.HILL]: [106, 126, 65],
      };

      // Low-res smoothed biome paint first, then scale smoothly up to 1024x1024
      const lowC = document.createElement('canvas');
      lowC.width = W;
      lowC.height = H;
      const lg = lowC.getContext('2d');
      const img = lg.createImageData(W, H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const base = tileColors[map.tiles[i]] || tileColors[T.GRASS];
          const tint = Math.sin(x * 0.27 + y * 0.19) * 5 + Math.cos(x * 0.16 - y * 0.31) * 4;
          img.data[i * 4] = Math.max(0, Math.min(255, base[0] + tint));
          img.data[i * 4 + 1] = Math.max(0, Math.min(255, base[1] + tint));
          img.data[i * 4 + 2] = Math.max(0, Math.min(255, base[2] + tint * 0.5));
          img.data[i * 4 + 3] = 255;
        }
      }
      lg.putImageData(img, 0, 0);
      ag.imageSmoothingEnabled = true;
      ag.drawImage(lowC, 0, 0, texSize, texSize);

      // Paint rich micro grass-grain, meadow patches, soil texture & cobble ford stones!
      const sx = texSize / W;
      const sy = texSize / H;
      for (let i = 0; i < 14000; i++) {
        const px = ((i * 397 + 17) % texSize);
        const py = ((i * 733 + 53) % texSize);
        ag.fillStyle =
          i % 4 === 0 ? 'rgba(154,186,78,0.18)' :
          i % 4 === 1 ? 'rgba(42,72,24,0.18)' :
          i % 4 === 2 ? 'rgba(128,152,64,0.14)' : 'rgba(130,108,72,0.12)';
        ag.fillRect(px, py, 4, 2);
      }

      // River ford cobblestones painted crisply onto terrain
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (map.tiles[y * W + x] === T.FORD) {
            for (let k = 0; k < 4; k++) {
              const cx = (x + ((k * 37 + x * 13) % 10) * 0.1) * sx;
              const cy = (y + ((k * 53 + y * 17) % 10) * 0.1) * sy;
              ag.fillStyle = k % 2 === 0 ? 'rgba(182,174,152,0.58)' : 'rgba(116,112,102,0.52)';
              ag.beginPath();
              ag.ellipse(cx, cy, 4.5, 3.2, k, 0, Math.PI * 2);
              ag.fill();
            }
          }
        }
      }

      // Crisp Trade Route wagon wheel tracks!
      ag.save();
      ag.strokeStyle = 'rgba(92, 66, 36, 0.56)';
      ag.lineWidth = 3.4;
      ag.setLineDash([12, 7]);
      for (const off of [-0.3, 0.3]) {
        ag.beginPath();
        map.tradeRoute.forEach((pt, idx) => {
          const rx = (pt.x + off) * sx;
          const ry = (pt.y - off) * sy;
          if (idx === 0) ag.moveTo(rx, ry);
          else ag.lineTo(rx, ry);
        });
        ag.stroke();
      }
      ag.restore();

      // Wildflowers & grass tufts
      for (const d of map.deco) {
        ag.fillStyle = d.kind === 'flower' ? d.color : d.kind === 'tuft' ? 'rgba(44,74,24,0.55)' : 'rgba(132,126,114,0.62)';
        ag.beginPath();
        ag.arc(d.x * sx, d.y * sy, d.kind === 'flower' ? 2.2 : 2.6, 0, Math.PI * 2);
        ag.fill();
      }

      const albedoTex = new THREE.CanvasTexture(albCanvas);
      albedoTex.encoding = THREE.sRGBEncoding;
      albedoTex.anisotropy = 8;

      // Subtle procedural grass/earth bump map for sunlit micro-relief!
      const bumpTex = this._makePatternTexture(256, (g, s) => {
        g.fillStyle = '#808080';
        g.fillRect(0, 0, s, s);
        for (let i = 0; i < 4000; i++) {
          const v = 96 + ((i * 71) % 64);
          g.fillStyle = `rgb(${v},${v},${v})`;
          g.fillRect((i * 53) % s, (i * 97) % s, 3, 3);
        }
      }, 14, 14);
      bumpTex.encoding = THREE.LinearEncoding;

      // 2. Sculpt true 3D terrain mesh (140 x 140 subdivisions!)
      const segs = 140;
      const geo = new THREE.PlaneGeometry(W, H, segs, segs);
      geo.rotateX(-Math.PI * 0.5);
      geo.translate(W * 0.5, 0, H * 0.5);

      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        pos.setY(i, this.getTerrainHeight(vx, vz));
      }
      geo.computeVertexNormals();

      const terrainMat = new THREE.MeshStandardMaterial({
        map: albedoTex,
        bumpMap: bumpTex,
        bumpScale: 0.14,
        roughness: 0.93,
        metalness: 0.02,
      });
      this.terrainMesh = new THREE.Mesh(geo, terrainMat);
      this.terrainMesh.receiveShadow = true;
      this.scene.add(this.terrainMesh);

      // 3. Animated Shimmering 3D Colonial River Water Plane (organic soft ripples!)
      const waterTex = this._makePatternTexture(256, (g, s) => {
        const grad = g.createLinearGradient(0, 0, s, s);
        grad.addColorStop(0, '#1d5d78');
        grad.addColorStop(0.5, '#267291');
        grad.addColorStop(1, '#1d5d78');
        g.fillStyle = grad;
        g.fillRect(0, 0, s, s);
        for (let i = 0; i < 240; i++) {
          const x = (i * 43 + 11) % s;
          const y = (i * 79 + 29) % s;
          g.fillStyle = i % 3 === 0 ? 'rgba(175, 232, 250, 0.14)' : 'rgba(14, 48, 66, 0.16)';
          g.beginPath();
          g.ellipse(x, y, 22, 3.2, 0.65, 0, Math.PI * 2);
          g.fill();
        }
      }, 9, 9);
      this.waterTex = waterTex;

      const waterGeo = new THREE.PlaneGeometry(W, H, 1, 1);
      waterGeo.rotateX(-Math.PI * 0.5);
      waterGeo.translate(W * 0.5, -0.27, H * 0.5);
      const waterMat = new THREE.MeshStandardMaterial({
        map: waterTex,
        bumpMap: waterTex,
        bumpScale: 0.08,
        color: 0x3f8ead,
        transparent: true,
        opacity: 0.82,
        roughness: 0.12,
        metalness: 0.42,
      });
      this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
      this.waterMesh.receiveShadow = true;
      this.scene.add(this.waterMesh);

      // Build glowing 3D Trade Socket markers
      for (const sock of map.tradeSockets) {
        const grp = new THREE.Group();
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(1.1, 1.45, 28),
          new THREE.MeshBasicMaterial({ color: 0xf6d365, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI * 0.5;
        grp.add(ring);
        const post1 = new THREE.Mesh(this.geos.cyl, this.mats.wood);
        post1.scale.set(0.08, 0.9, 0.08);
        post1.position.set(-0.9, 0.45, 0);
        grp.add(post1);
        const post2 = post1.clone();
        post2.position.set(0.9, 0.45, 0);
        grp.add(post2);
        grp.position.set(sock.x, this.getTerrainHeight(sock.x, sock.y) + 0.06, sock.y);
        this.scene.add(grp);
        this.socketMeshes.set(sock.id, grp);
      }
    }

    // -------------------------------------------------------------------------
    // GPU-Draped 3D Fog of War Layer (Hugs Every 3D Hill & Valley!)
    // -------------------------------------------------------------------------
    _buildFogOfWarLayer() {
      const THREE = window.THREE;
      const W = this.engine.map.width;
      const H = this.engine.map.height;
      this.fogData = new Uint8Array(W * H * 4);
      this.fogTexture = new THREE.DataTexture(this.fogData, W, H, THREE.RGBAFormat);
      this.fogTexture.magFilter = THREE.LinearFilter;
      this.fogTexture.minFilter = THREE.LinearFilter;
      // Match CanvasTexture orientation (row 0 = z=0 -> v=1)!
      this.fogTexture.flipY = true;

      const fogGeo = this.terrainMesh.geometry.clone();
      fogGeo.translate(0, 0.09, 0);
      const fogMat = new THREE.MeshBasicMaterial({
        map: this.fogTexture,
        transparent: true,
        depthWrite: false,
      });
      this.fogMesh = new THREE.Mesh(fogGeo, fogMat);
      this.fogMesh.renderOrder = 5;
      this.scene.add(this.fogMesh);
    }

    _syncFogTexture() {
      const fog = this.engine.fog;
      const data = this.fogData;
      for (let i = 0; i < fog.length; i++) {
        const v = fog[i];
        const o = i * 4;
        if (v === 2) {
          data[o + 3] = 0;
        } else if (v === 1) {
          data[o] = 16; data[o + 1] = 14; data[o + 2] = 11; data[o + 3] = 112;
        } else {
          data[o] = 20; data[o + 1] = 16; data[o + 2] = 12; data[o + 3] = 236;
        }
      }
      this.fogTexture.needsUpdate = true;
    }

    // -------------------------------------------------------------------------
    // 3D Frontier Stagecoach
    // -------------------------------------------------------------------------
    _buildStagecoach() {
      const THREE = window.THREE;
      const g = new THREE.Group();
      const body = new THREE.Mesh(this.geos.box, new THREE.MeshStandardMaterial({ color: 0x9b3120, roughness: 0.65 }));
      body.scale.set(1.3, 0.85, 0.8);
      body.position.y = 0.72;
      body.castShadow = true;
      g.add(body);
      const roof = new THREE.Mesh(this.geos.box, this.mats.whiteTrim);
      roof.scale.set(1.36, 0.14, 0.86);
      roof.position.y = 1.2;
      roof.castShadow = true;
      g.add(roof);
      // 4 wheels
      for (const [wx, wz] of [[-0.48, 0.44], [0.48, 0.44], [-0.48, -0.44], [0.48, -0.44]]) {
        const wh = new THREE.Mesh(this.geos.cyl, this.mats.darkWood);
        wh.rotation.x = Math.PI * 0.5;
        wh.scale.set(0.28, 0.08, 0.28);
        wh.position.set(wx, 0.28, wz);
        wh.castShadow = true;
        g.add(wh);
      }
      // Lead coach horse
      const horse = new THREE.Mesh(this.geos.box, this.mats.horseBrown);
      horse.scale.set(0.85, 0.45, 0.34);
      horse.position.set(1.35, 0.58, 0);
      horse.castShadow = true;
      g.add(horse);
      const hHead = new THREE.Mesh(this.geos.box, this.mats.horseBrown);
      hHead.scale.set(0.32, 0.42, 0.22);
      hHead.position.set(1.75, 0.85, 0);
      g.add(hHead);
      this.stagecoachMesh = g;
      this.scene.add(g);
    }

    // -------------------------------------------------------------------------
    // 3D Multi-Part Colonial Architecture Factory
    // -------------------------------------------------------------------------
    _addPart(parent, geo, mat, sx, sy, sz, px, py, pz, rx = 0, ry = 0, rz = 0, cast = true) {
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(sx, sy, sz);
      m.position.set(px, py, pz);
      if (rx) m.rotation.x = rx;
      if (ry) m.rotation.y = ry;
      if (rz) m.rotation.z = rz;
      m.castShadow = cast;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    }

    _createBuildingMesh(b) {
      const THREE = window.THREE;
      const root = new THREE.Group();
      const body = new THREE.Group(); // Scaled vertically during construction!
      root.add(body);
      const tm = this.teamMats[b.owner] || this.teamMats[0];
      const M = this.mats;
      const G = this.geos;
      let flagMesh = null;
      let sailsGroup = null;

      if (b.type === 'town_center') {
        // Grand Georgian Colonial Town Center!
        this._addPart(body, G.box, M.stone, 3.7, 0.26, 3.5, 0, 0.13, 0);
        this._addPart(body, G.box, M.stucco, 2.9, 1.55, 2.2, 0, 1.0, -0.15);
        // Side wings
        this._addPart(body, G.box, M.brick, 0.9, 1.15, 1.65, -1.65, 0.8, 0);
        this._addPart(body, G.box, M.brick, 0.9, 1.15, 1.65, 1.65, 0.8, 0);
        // Pitched main roof (rotated 4-sided pyramid/prism look)
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.25, 1.15, 4), M.roofTile);
        roof.rotation.y = Math.PI * 0.25;
        roof.scale.set(1.1, 1, 0.85);
        roof.position.set(0, 2.32, -0.15);
        roof.castShadow = true;
        body.add(roof);
        // Classical front portico with 4 white columns & pediment!
        this._addPart(body, G.box, M.whiteTrim, 1.55, 0.16, 0.72, 0, 1.52, 1.18);
        for (const cx of [-0.62, -0.22, 0.22, 0.62]) {
          this._addPart(body, G.cyl, M.whiteTrim, 0.08, 1.25, 0.08, cx, 0.85, 1.38);
        }
        // Glowing Georgian mullioned windows
        for (const wx of [-0.95, 0.95]) {
          this._addPart(body, G.box, M.windowGlow, 0.34, 0.44, 0.08, wx, 1.12, 0.98, 0, 0, 0, false);
          this._addPart(body, G.box, M.windowGlow, 0.34, 0.44, 0.08, wx, 1.12, -1.27, 0, 0, 0, false);
        }
        // Octagonal Bell Cupola + Gold Spire!
        this._addPart(body, G.cyl, M.whiteTrim, 0.42, 0.72, 0.42, 0, 3.05, -0.15);
        this._addPart(body, G.cone, M.gold, 0.48, 0.55, 0.48, 0, 3.66, -0.15);
        // Flagpole & waving flag
        this._addPart(body, G.cyl, M.darkWood, 0.04, 1.45, 0.04, 0, 4.3, -0.15);
        flagMesh = this._addPart(body, G.box, tm.flag, 0.9, 0.48, 0.05, 0.45, 4.72, -0.15);
      } else if (b.type === 'house') {
        this._addPart(body, G.box, M.stone, 2.0, 0.2, 1.8, 0, 0.1, 0);
        this._addPart(body, G.box, M.stucco, 1.75, 1.05, 1.45, 0, 0.7, 0);
        const rf = new THREE.Mesh(new THREE.ConeGeometry(1.42, 0.85, 4), tm.primary);
        rf.rotation.y = Math.PI * 0.25;
        rf.position.set(0, 1.62, 0);
        rf.castShadow = true;
        body.add(rf);
        // Chimney & glowing windows
        this._addPart(body, G.box, M.brick, 0.26, 0.9, 0.26, 0.48, 1.65, -0.28);
        this._addPart(body, G.box, M.windowGlow, 0.26, 0.32, 0.08, -0.42, 0.78, 0.74, 0, 0, 0, false);
        this._addPart(body, G.box, M.windowGlow, 0.26, 0.32, 0.08, 0.42, 0.78, 0.74, 0, 0, 0, false);
        this._addPart(body, G.box, M.darkWood, 0.32, 0.55, 0.08, 0, 0.45, 0.74);
      } else if (b.type === 'mill') {
        // Golden wheat plot disk + tapered Dutch windmill tower + 4 rotating 3D sails!
        const field = new THREE.Mesh(G.disk, M.wheat);
        field.rotation.x = -Math.PI * 0.5;
        field.scale.set(2.35, 2.35, 1);
        field.position.y = 0.05;
        field.receiveShadow = true;
        body.add(field);
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 1.05, 2.55, 10), M.stone);
        tower.position.y = 1.28;
        tower.castShadow = true;
        tower.receiveShadow = true;
        body.add(tower);
        this._addPart(body, G.sphere, M.roofTile, 0.64, 0.52, 0.64, 0, 2.55, 0);
        this._addPart(body, G.box, M.darkWood, 0.36, 0.65, 0.12, 0, 0.35, 0.98);
        // Rotating 3D sails assembly
        sailsGroup = new THREE.Group();
        sailsGroup.position.set(0, 2.32, 0.72);
        for (let k = 0; k < 4; k++) {
          const arm = new THREE.Group();
          arm.rotation.z = k * Math.PI * 0.5;
          this._addPart(arm, G.box, M.darkWood, 0.07, 1.65, 0.07, 0, 0.85, 0);
          this._addPart(arm, G.box, M.sail, 0.36, 1.32, 0.03, 0.2, 0.96, 0.02);
          sailsGroup.add(arm);
        }
        body.add(sailsGroup);
      } else if (b.type === 'market') {
        this._addPart(body, G.box, M.stone, 2.5, 0.14, 2.3, 0, 0.07, 0);
        // Two vibrant colonial awning stalls
        for (const [sx, sz, colMat] of [[-0.55, -0.35, tm.primary], [0.58, 0.38, M.whiteTrim]]) {
          this._addPart(body, G.box, M.wood, 1.1, 0.55, 0.78, sx, 0.38, sz);
          for (const px of [-0.48, 0.48]) {
            this._addPart(body, G.cyl, M.darkWood, 0.05, 1.1, 0.05, sx + px, 0.7, sz - 0.32);
            this._addPart(body, G.cyl, M.darkWood, 0.05, 0.95, 0.05, sx + px, 0.62, sz + 0.32);
          }
          this._addPart(body, G.box, colMat, 1.24, 0.1, 0.95, sx, 1.2, sz, 0.18, 0, 0);
        }
        this._addPart(body, G.cyl, M.wood, 0.18, 0.42, 0.18, 0.6, 0.28, -0.55);
      } else if (b.type === 'barracks') {
        this._addPart(body, G.box, M.stone, 3.0, 0.22, 2.6, 0, 0.11, 0);
        this._addPart(body, G.box, M.brick, 2.65, 1.35, 1.95, 0, 0.88, 0);
        const rf = new THREE.Mesh(new THREE.ConeGeometry(2.05, 0.95, 4), M.roofSlate);
        rf.rotation.y = Math.PI * 0.25;
        rf.scale.set(1.08, 1, 0.82);
        rf.position.set(0, 2.02, 0);
        rf.castShadow = true;
        body.add(rf);
        this._addPart(body, G.box, M.darkWood, 0.65, 0.85, 0.14, 0, 0.62, 0.98);
        this._addPart(body, G.cyl, M.darkWood, 0.04, 1.5, 0.04, 1.05, 2.2, 0.55);
        flagMesh = this._addPart(body, G.box, tm.flag, 0.75, 0.42, 0.05, 1.42, 2.68, 0.55);
      } else if (b.type === 'stable') {
        this._addPart(body, G.box, M.wood, 2.35, 1.25, 1.75, -0.15, 0.68, -0.15);
        const rf = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.92, 4), M.roofTile);
        rf.rotation.y = Math.PI * 0.25;
        rf.scale.set(1.06, 1, 0.85);
        rf.position.set(-0.15, 1.76, -0.15);
        rf.castShadow = true;
        body.add(rf);
        // Paddock corral rails
        this._addPart(body, G.box, M.darkWood, 1.7, 0.08, 0.08, 0.2, 0.45, 1.15);
        this._addPart(body, G.box, M.darkWood, 0.08, 0.08, 1.2, 1.1, 0.45, 0.55);
        this._addPart(body, G.cyl, M.darkWood, 0.04, 1.2, 0.04, 0.9, 1.95, -0.4);
        flagMesh = this._addPart(body, G.box, tm.flag, 0.65, 0.36, 0.04, 1.22, 2.32, -0.4);
      } else if (b.type === 'foundry') {
        this._addPart(body, G.box, M.stone, 3.1, 0.22, 2.7, 0, 0.11, 0);
        this._addPart(body, G.box, M.brick, 2.55, 1.45, 2.0, 0, 0.92, 0);
        this._addPart(body, G.box, M.roofSlate, 2.7, 0.28, 2.15, 0, 1.72, 0);
        // Twin tall brick foundry chimneys!
        this._addPart(body, G.cyl, M.brick, 0.24, 1.85, 0.24, -0.78, 2.55, -0.45);
        this._addPart(body, G.cyl, M.brick, 0.24, 1.65, 0.24, 0.68, 2.45, -0.45);
        // Glowing molten furnace entrance!
        this._addPart(body, G.box, M.furnaceGlow, 0.72, 0.76, 0.12, 0, 0.55, 1.02, 0, 0, 0, false);
        // Stacked cannonballs outside
        this._addPart(body, G.sphere, M.iron, 0.16, 0.16, 0.16, 1.1, 0.28, 0.92);
        this._addPart(body, G.sphere, M.iron, 0.16, 0.16, 0.16, 1.35, 0.28, 0.92);
      } else if (b.type === 'outpost') {
        this._addPart(body, G.box, M.stone, 1.45, 0.35, 1.45, 0, 0.18, 0);
        this._addPart(body, G.box, M.wood, 1.02, 2.1, 1.02, 0, 1.35, 0);
        // Overhanging wooden blockhouse gallery
        this._addPart(body, G.box, M.darkWood, 1.48, 0.68, 1.48, 0, 2.6, 0);
        const rf = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.82, 4), M.roofTile);
        rf.rotation.y = Math.PI * 0.25;
        rf.position.set(0, 3.35, 0);
        rf.castShadow = true;
        body.add(rf);
        this._addPart(body, G.cyl, M.darkWood, 0.035, 1.15, 0.035, 0, 4.05, 0);
        flagMesh = this._addPart(body, G.box, tm.flag, 0.65, 0.36, 0.04, 0.32, 4.42, 0);
      } else if (b.type === 'fort') {
        // Iconic 3D Vauban Star Fort!
        this._addPart(body, G.box, M.stone, 3.6, 1.35, 3.6, 0, 0.68, 0);
        // 4 Star Bastions rotated 45 deg
        for (const [bx, bz] of [[2.0, 0], [-2.0, 0], [0, 2.0], [0, -2.0]]) {
          this._addPart(body, G.box, M.stone, 1.35, 1.25, 1.35, bx, 0.62, bz, 0, Math.PI * 0.25, 0);
          // Bronze rampart cannon on each bastion!
          this._addPart(body, G.cyl, M.bronze, 0.1, 0.72, 0.1, bx * 1.08, 1.38, bz * 1.08, Math.PI * 0.5, Math.atan2(bx, bz), 0);
        }
        // Inner stone citadel
        this._addPart(body, G.box, M.brick, 1.75, 1.25, 1.75, 0, 1.85, 0);
        this._addPart(body, G.cyl, M.darkWood, 0.05, 2.2, 0.05, 0, 3.35, 0);
        flagMesh = this._addPart(body, G.box, tm.flag, 1.15, 0.62, 0.06, 0.58, 4.05, 0);
      } else if (b.type === 'trading_post') {
        this._addPart(body, G.box, M.wood, 2.0, 1.1, 1.5, 0, 0.58, 0);
        const rf = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.82, 4), tm.primary);
        rf.rotation.y = Math.PI * 0.25;
        rf.position.set(0, 1.55, 0);
        rf.castShadow = true;
        body.add(rf);
        this._addPart(body, G.box, M.wood, 0.42, 0.42, 0.42, 1.1, 0.24, 0.45);
        this._addPart(body, G.cyl, M.darkWood, 0.04, 1.4, 0.04, 0.85, 1.85, 0.35);
        flagMesh = this._addPart(body, G.box, tm.flag, 0.68, 0.38, 0.04, 1.2, 2.28, 0.35);
      }

      // 3D Timber Construction Scaffolding (hidden once built)
      const scaffold = new THREE.Group();
      const sr = b.size * 0.82;
      for (const [sx, sz] of [[-sr, -sr], [sr, -sr], [sr, sr], [-sr, sr]]) {
        this._addPart(scaffold, G.cyl, M.scaffold, 0.06, 2.2, 0.06, sx, 1.1, sz);
      }
      this._addPart(scaffold, G.box, M.scaffold, sr * 2, 0.07, 0.07, 0, 1.2, sr);
      this._addPart(scaffold, G.box, M.scaffold, sr * 2, 0.07, 0.07, 0, 1.2, -sr);
      root.add(scaffold);

      // Ground selection ring
      const selRing = new THREE.Mesh(G.ring, tm.ring);
      selRing.rotation.x = -Math.PI * 0.5;
      selRing.scale.set(b.size * 1.18, b.size * 1.18, 1);
      selRing.position.y = 0.09;
      selRing.visible = false;
      root.add(selRing);

      root.userData = { body, scaffold, selRing, flagMesh, sailsGroup };
      this.scene.add(root);
      return root;
    }

    // -------------------------------------------------------------------------
    // 3D Articulated Colonial Units Factory
    // -------------------------------------------------------------------------
    _createUnitMesh(u) {
      const THREE = window.THREE;
      const root = new THREE.Group();
      const rig = new THREE.Group();
      root.add(rig);
      const tm = this.teamMats[u.owner] || this.teamMats[0];
      const M = this.mats;
      const G = this.geos;
      const anim = {};

      if (u.type === 'falconet') {
        // Authentic 3D Bronze Field Artillery Gun + Crewman!
        // Wooden trail carriage
        this._addPart(rig, G.box, M.darkWood, 0.26, 0.16, 1.25, 0, 0.36, -0.22, -0.22, 0, 0);
        // Tapered gleaming metallic bronze cannon barrel!
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 1.25, 12), M.bronze);
        barrel.rotation.x = Math.PI * 0.5;
        barrel.position.set(0, 0.56, 0.18);
        barrel.castShadow = true;
        rig.add(barrel);
        // Cascabel knob at breech
        this._addPart(rig, G.sphere, M.bronze, 0.1, 0.1, 0.1, 0, 0.56, -0.46);
        // Two big rotating 3D spoked wooden wheels!
        const wheels = [];
        for (const wx of [-0.36, 0.36]) {
          const wh = new THREE.Group();
          wh.position.set(wx, 0.38, 0.14);
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.055, 6, 14), M.darkWood);
          rim.rotation.y = Math.PI * 0.5;
          rim.castShadow = true;
          wh.add(rim);
          for (let sp = 0; sp < 4; sp++) {
            const spoke = new THREE.Mesh(G.cyl, M.wood);
            spoke.scale.set(0.025, 0.68, 0.025);
            spoke.rotation.x = sp * Math.PI * 0.25;
            wh.add(spoke);
          }
          rig.add(wh);
          wheels.push(wh);
        }
        anim.wheels = wheels;
        // Artillery crewman standing beside trail
        this._addPart(rig, G.box, tm.primary, 0.28, 0.44, 0.2, -0.52, 0.62, -0.42);
        this._addPart(rig, G.cyl, M.pantsWhite, 0.07, 0.38, 0.07, -0.58, 0.2, -0.42);
        this._addPart(rig, G.cyl, M.pantsWhite, 0.07, 0.38, 0.07, -0.46, 0.2, -0.42);
        this._addPart(rig, G.sphere, M.skin, 0.13, 0.13, 0.13, -0.52, 0.96, -0.42);
        this._addPart(rig, G.cyl, M.hatBlack, 0.13, 0.18, 0.13, -0.52, 1.12, -0.42);
      } else if (u.type === 'hussar') {
        // Articulated 3D Galloping Warhorse + Plumed Cavalry Rider!
        // Horse body & neck & head
        this._addPart(rig, G.box, M.horseBrown, 0.46, 0.46, 1.15, 0, 0.76, 0);
        this._addPart(rig, G.box, M.horseBrown, 0.26, 0.58, 0.32, 0, 1.08, 0.52, 0.42, 0, 0);
        this._addPart(rig, G.box, M.horseBrown, 0.22, 0.24, 0.44, 0, 1.28, 0.72, 0.2, 0, 0);
        this._addPart(rig, G.box, M.horseMane, 0.1, 0.48, 0.12, 0, 0.65, -0.64, -0.35, 0, 0);
        // 4 Animated galloping horse legs
        const legCoords = [[-0.16, 0.38], [0.16, 0.38], [-0.16, -0.4], [0.16, -0.4]];
        anim.horseLegs = legCoords.map(([lx, lz]) => {
          const lg = new THREE.Group();
          lg.position.set(lx, 0.58, lz);
          this._addPart(lg, G.cyl, M.horseBrown, 0.065, 0.58, 0.065, 0, -0.28, 0);
          rig.add(lg);
          return lg;
        });
        // Mounted Hussar rider
        this._addPart(rig, G.box, tm.primary, 0.34, 0.5, 0.26, 0, 1.28, -0.04);
        this._addPart(rig, G.box, tm.accent, 0.36, 0.09, 0.28, 0, 1.34, -0.04);
        this._addPart(rig, G.sphere, M.skin, 0.14, 0.14, 0.14, 0, 1.65, -0.02);
        this._addPart(rig, G.cyl, M.hatBlack, 0.14, 0.24, 0.14, 0, 1.86, -0.02);
        this._addPart(rig, G.cyl, M.gold, 0.04, 0.22, 0.04, 0, 2.04, 0.04);
        // Gleaming raised cavalry saber!
        anim.weapon = this._addPart(rig, G.box, M.steel, 0.04, 0.78, 0.08, 0.28, 1.56, 0.22, 0.48, 0, -0.2);
      } else if (u.type === 'guardian_wolf') {
        this._addPart(rig, G.box, M.wolfFur, 0.32, 0.28, 0.78, 0, 0.38, 0);
        this._addPart(rig, G.box, M.wolfFur, 0.22, 0.22, 0.34, 0, 0.48, 0.46);
        this._addPart(rig, G.box, M.wolfFur, 0.08, 0.1, 0.32, 0, 0.42, -0.48, -0.3, 0, 0);
        anim.horseLegs = [[-0.12, 0.26], [0.12, 0.26], [-0.12, -0.26], [0.12, -0.26]].map(([lx, lz]) => {
          const lg = new THREE.Group();
          lg.position.set(lx, 0.3, lz);
          this._addPart(lg, G.cyl, M.wolfFur, 0.045, 0.3, 0.045, 0, -0.15, 0);
          rig.add(lg);
          return lg;
        });
      } else {
        // Articulated Humanoid Colonial Infantry / Explorer / Settler
        const pantsMat = u.type === 'settler' ? M.pantsBrown : M.pantsWhite;
        const coatMat =
          u.type === 'settler' ? M.settlerCoat :
          u.type === 'skirmisher' ? M.jaegerCoat :
          u.type === 'minuteman' ? M.militiaCoat :
          u.type === 'pikeman' ? M.steel :
          tm.primary;

        // Animated legs
        anim.legL = new THREE.Group();
        anim.legL.position.set(-0.09, 0.44, 0);
        this._addPart(anim.legL, G.cyl, pantsMat, 0.068, 0.44, 0.068, 0, -0.22, 0);
        rig.add(anim.legL);

        anim.legR = new THREE.Group();
        anim.legR.position.set(0.09, 0.44, 0);
        this._addPart(anim.legR, G.cyl, pantsMat, 0.068, 0.44, 0.068, 0, -0.22, 0);
        rig.add(anim.legR);

        // Coat / Torso
        this._addPart(rig, G.box, coatMat, 0.32, 0.5, 0.22, 0, 0.68, 0);

        if (u.type === 'musketeer' || u.type === 'minuteman') {
          // Crisp white colonial cross-belt
          this._addPart(rig, G.box, M.pantsWhite, 0.34, 0.07, 0.24, 0, 0.68, 0, 0, 0, 0.55);
        } else if (u.type === 'settler') {
          this._addPart(rig, G.box, tm.primary, 0.33, 0.16, 0.24, 0, 0.52, 0);
        } else if (u.type === 'explorer') {
          // Hero golden cape & trim!
          this._addPart(rig, G.box, tm.accent, 0.34, 0.58, 0.06, 0, 0.62, -0.14, 0.16, 0, 0);
        } else if (u.type === 'pikeman') {
          // Team tunic skirt beneath steel breastplate
          this._addPart(rig, G.box, tm.primary, 0.34, 0.18, 0.24, 0, 0.48, 0);
        }

        // Head
        this._addPart(rig, G.sphere, M.skin, 0.14, 0.15, 0.14, 0, 1.06, 0);

        // Role-specific 3D Hat / Helmet
        if (u.type === 'musketeer') {
          this._addPart(rig, G.cyl, M.hatBlack, 0.14, 0.24, 0.14, 0, 1.28, 0);
          this._addPart(rig, G.cyl, tm.accent, 0.04, 0.18, 0.04, 0, 1.44, 0.06);
        } else if (u.type === 'pikeman') {
          this._addPart(rig, G.sphere, M.steel, 0.18, 0.13, 0.18, 0, 1.18, 0);
          this._addPart(rig, G.box, M.steel, 0.05, 0.12, 0.36, 0, 1.26, 0);
        } else if (u.type === 'explorer' || u.type === 'minuteman' || u.type === 'guardian_outlaw') {
          // Tricorne colonial hat
          this._addPart(rig, G.cone, M.hatBlack, 0.24, 0.18, 0.24, 0, 1.24, 0, 0, Math.PI * 0.25, 0);
        } else if (u.type === 'skirmisher') {
          this._addPart(rig, G.cyl, M.jaegerCoat, 0.22, 0.06, 0.22, 0, 1.18, 0);
          this._addPart(rig, G.cyl, tm.primary, 0.04, 0.2, 0.04, 0.1, 1.3, 0, 0, 0, -0.35);
        } else {
          // Colonial wide-brim felt settler hat
          this._addPart(rig, G.cyl, M.darkWood, 0.24, 0.04, 0.24, 0, 1.18, 0);
          this._addPart(rig, G.cyl, M.darkWood, 0.13, 0.14, 0.13, 0, 1.26, 0);
        }

        // Weapon / Tool
        if (u.type === 'pikeman') {
          const pike = new THREE.Group();
          pike.position.set(0.2, 0.72, 0.1);
          this._addPart(pike, G.cyl, M.darkWood, 0.025, 2.35, 0.025, 0, 0.55, 0.35, 0.45, 0, 0);
          this._addPart(pike, G.cone, M.steel, 0.06, 0.28, 0.06, 0, 1.65, 0.9, 0.45, 0, 0);
          rig.add(pike);
          anim.weapon = pike;
        } else if (u.type === 'settler') {
          const tool = new THREE.Group();
          tool.position.set(0.2, 0.72, 0.14);
          this._addPart(tool, G.cyl, M.darkWood, 0.028, 0.55, 0.028, 0, 0.15, 0.12, 0.6, 0, 0);
          this._addPart(tool, G.box, M.steel, 0.05, 0.18, 0.14, 0, 0.36, 0.26);
          rig.add(tool);
          anim.weapon = tool;
        } else {
          // Long colonial flintlock musket + steel bayonet!
          const musket = new THREE.Group();
          musket.position.set(0.18, 0.74, 0.18);
          this._addPart(musket, G.box, M.darkWood, 0.055, 0.07, 0.72, 0, 0, 0.16);
          this._addPart(musket, G.cyl, M.steel, 0.024, 0.92, 0.024, 0, 0.03, 0.42, Math.PI * 0.5, 0, 0);
          rig.add(musket);
          anim.weapon = musket;
        }
      }

      // Muzzle flash glow orb
      const flash = new THREE.Mesh(G.sphere, M.spark);
      flash.scale.setScalar(u.type === 'falconet' ? 0.42 : 0.2);
      flash.position.set(0.14, u.type === 'falconet' ? 0.56 : 0.78, u.type === 'falconet' ? 0.92 : 0.98);
      flash.visible = false;
      rig.add(flash);

      // Selection ring underfoot
      const selRing = new THREE.Mesh(G.ring, tm.ring);
      selRing.rotation.x = -Math.PI * 0.5;
      const rr = Math.max(0.55, u.radius * 1.48);
      selRing.scale.set(rr, rr, 1);
      selRing.position.y = 0.06;
      selRing.visible = false;
      root.add(selRing);

      // Explorer golden hero aura ring
      let heroRing = null;
      if (u.type === 'explorer') {
        heroRing = new THREE.Mesh(
          new THREE.RingGeometry(0.56, 0.68, 24),
          new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
        );
        heroRing.rotation.x = -Math.PI * 0.5;
        heroRing.position.y = 0.05;
        root.add(heroRing);
      }

      root.userData = { rig, anim, flash, selRing, heroRing };
      this.scene.add(root);
      return root;
    }

    // -------------------------------------------------------------------------
    // 3D Environmental Resource & Treasure Meshes
    // -------------------------------------------------------------------------
    _createResourceMesh(r) {
      const THREE = window.THREE;
      const g = new THREE.Group();
      const M = this.mats;
      const G = this.geos;

      if (r.kind === 'tree') {
        if (r.variant === 0 || r.variant === 1) {
          // Tall 3D Colonial Pine Tree (4 lush conifer tiers!)
          this._addPart(g, G.cyl, M.bark, 0.14, 1.0, 0.14, 0, 0.5, 0);
          this._addPart(g, G.cone, M.pine1, 0.92, 1.15, 0.92, 0, 1.25, 0);
          this._addPart(g, G.cone, M.pine2, 0.74, 1.05, 0.74, 0, 1.92, 0);
          this._addPart(g, G.cone, M.pine3, 0.54, 0.95, 0.54, 0, 2.52, 0);
          this._addPart(g, G.cone, M.pine3, 0.34, 0.7, 0.34, 0, 3.0, 0);
        } else {
          // Lush Multi-Crown 3D New England Oak!
          this._addPart(g, G.cyl, M.bark, 0.18, 1.25, 0.18, 0, 0.62, 0);
          this._addPart(g, G.sphere, M.oak1, 0.72, 0.62, 0.72, -0.45, 1.55, 0.25);
          this._addPart(g, G.sphere, M.oak1, 0.68, 0.58, 0.68, 0.45, 1.5, -0.22);
          this._addPart(g, G.sphere, M.oak2, 0.78, 0.68, 0.78, 0, 1.95, 0);
          this._addPart(g, G.sphere, M.oak3, 0.52, 0.44, 0.52, -0.18, 2.38, 0.14);
        }
        const sc = 0.88 + (r.seed % 0.32);
        g.scale.setScalar(sc);
      } else if (r.kind === 'mine') {
        // Gleaming 3D Silver & Gold Ore Rock Outcrop!
        const rockGeo = new THREE.DodecahedronGeometry(0.75, 0);
        for (const [rx, ry, rz, sx, sy, sz] of [
          [0, 0.42, 0, 1.25, 0.95, 1.15],
          [-0.78, 0.28, 0.35, 0.85, 0.68, 0.82],
          [0.72, 0.32, -0.3, 0.9, 0.74, 0.85],
        ]) {
          const m = new THREE.Mesh(rockGeo, M.rock);
          m.position.set(rx, ry, rz);
          m.scale.set(sx, sy, sz);
          m.rotation.set(rx, rz * 2, ry);
          m.castShadow = true;
          m.receiveShadow = true;
          g.add(m);
        }
        // Gleaming metallic gold & silver crystals!
        for (const [ox, oy, oz, mat] of [
          [-0.25, 0.86, 0.28, M.gold],
          [0.42, 0.72, 0.15, M.silverOre],
          [-0.65, 0.54, 0.42, M.silverOre],
          [0.12, 0.78, -0.38, M.gold],
        ]) {
          this._addPart(g, G.box, mat, 0.28, 0.28, 0.28, ox, oy, oz, ox, oz, oy);
        }
      } else if (r.kind === 'berries') {
        this._addPart(g, G.sphere, M.oak1, 0.55, 0.42, 0.55, -0.25, 0.32, 0.15);
        this._addPart(g, G.sphere, M.oak2, 0.52, 0.44, 0.52, 0.28, 0.35, -0.12);
        this._addPart(g, G.sphere, M.oak2, 0.48, 0.42, 0.48, 0, 0.5, 0);
        for (const [bx, by, bz] of [[-0.35, 0.48, 0.42], [0.22, 0.56, 0.32], [0.05, 0.78, 0.18], [-0.1, 0.62, -0.32]]) {
          this._addPart(g, G.sphere, M.berry, 0.08, 0.08, 0.08, bx, by, bz, 0, 0, 0, false);
        }
      } else if (r.kind === 'bison') {
        this._addPart(g, G.box, M.bisonFur, 0.48, 0.46, 0.92, 0, 0.5, 0);
        this._addPart(g, G.sphere, M.bisonHead, 0.36, 0.36, 0.38, 0, 0.62, 0.38);
        for (const [lx, lz] of [[-0.16, 0.3], [0.16, 0.3], [-0.16, -0.32], [0.16, -0.32]]) {
          this._addPart(g, G.cyl, M.bisonHead, 0.055, 0.34, 0.055, lx, 0.18, lz);
        }
        // White horns
        this._addPart(g, G.cone, M.whiteTrim, 0.04, 0.22, 0.04, -0.22, 0.76, 0.48, 0.3, 0, 0.7);
        this._addPart(g, G.cone, M.whiteTrim, 0.04, 0.22, 0.04, 0.22, 0.76, 0.48, 0.3, 0, -0.7);
      } else if (r.kind === 'crate') {
        // Signature AoE3 Shipping Crates!
        const bandCol = r.resType === 'food' ? 0xd94545 : r.resType === 'wood' ? 0x5ca33b : 0xf2c341;
        const bandMat = new THREE.MeshStandardMaterial({ color: bandCol, roughness: 0.45 });
        this._addPart(g, G.box, M.wood, 0.55, 0.48, 0.55, -0.24, 0.24, 0.12, 0, 0.2, 0);
        this._addPart(g, G.box, M.wood, 0.48, 0.42, 0.48, 0.26, 0.21, -0.15, 0, -0.35, 0);
        this._addPart(g, G.box, M.wood, 0.44, 0.4, 0.44, -0.05, 0.64, 0, 0, 0.45, 0);
        this._addPart(g, G.box, bandMat, 0.48, 0.1, 0.48, -0.05, 0.64, 0, 0, 0.45, 0);
      }

      this.scene.add(g);
      return g;
    }

    _createTreasureMesh(tr) {
      const THREE = window.THREE;
      const g = new THREE.Group();
      this._addPart(g, this.geos.box, this.mats.darkWood, 0.72, 0.45, 0.48, 0, 0.24, 0);
      this._addPart(g, this.geos.box, this.mats.gold, 0.76, 0.09, 0.52, 0, 0.46, 0);
      const glowRing = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 0.82, 24),
        new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
      );
      glowRing.rotation.x = -Math.PI * 0.5;
      glowRing.position.y = 0.07;
      g.add(glowRing);
      g.userData = { glowRing };
      this.scene.add(g);
      return g;
    }

    // -------------------------------------------------------------------------
    // Resize & Camera Projections (Seamless 3D <-> Screen Mapping!)
    // -------------------------------------------------------------------------
    resize() {
      const rect = this.canvas.getBoundingClientRect();
      this.viewW = Math.max(320, Math.floor(rect.width));
      this.viewH = Math.max(240, Math.floor(rect.height));
      this.dpr = Math.min(2, window.devicePixelRatio || 1);

      this.renderer.setPixelRatio(this.dpr);
      this.renderer.setSize(this.viewW, this.viewH, false);
      this.camera.aspect = this.viewW / this.viewH;
      this.camera.updateProjectionMatrix();

      if (this.overlayCanvas) {
        this.overlayCanvas.width = Math.floor(this.viewW * this.dpr);
        this.overlayCanvas.height = Math.floor(this.viewH * this.dpr);
      }
    }

    _updateCameraTransform() {
      const dist = 26.5 / this.zoom;
      const targetY = this.getTerrainHeight(this.camX, this.camY);
      const horiz = Math.cos(this.camPitch) * dist;
      const vert = Math.sin(this.camPitch) * dist;

      let shX = 0, shY = 0;
      if (this.engine.cameraShake > 0.08) {
        shX = (Math.random() - 0.5) * this.engine.cameraShake * 0.08;
        shY = (Math.random() - 0.5) * this.engine.cameraShake * 0.08;
      }

      const cx = this.camX - Math.cos(this.camYaw) * horiz + shX;
      const cy = targetY + vert + shY;
      const cz = this.camY + Math.sin(this.camYaw) * horiz;

      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.camX + shX * 0.5, targetY, this.camY);
      this.camera.updateMatrixWorld();

      // Keep sun shadow frustum centered on camera target for crisp 2048px shadows everywhere!
      this.sunLight.target.position.set(this.camX, targetY, this.camY);
      this.sunLight.position.set(this.camX - 24, targetY + 34, this.camY + 18);
      this.sunLight.target.updateMatrixWorld();
    }

    worldToScreen(wx, wy, wz = 0) {
      const h = this.getTerrainHeight(wx, wy) + wz * 0.036;
      this._v3.set(wx, h, wy).project(this.camera);
      return {
        x: (this._v3.x * 0.5 + 0.5) * this.viewW,
        y: (-this._v3.y * 0.5 + 0.5) * this.viewH,
        z: this._v3.z,
      };
    }

    screenToWorld(sx, sy) {
      this._ndc.set((sx / this.viewW) * 2 - 1, -(sy / this.viewH) * 2 + 1);
      this._raycaster.setFromCamera(this._ndc, this.camera);
      const ray = this._raycaster.ray;
      // Exact ray-heightmap intersection (fast iterative march -> accurate on hills!)
      if (Math.abs(ray.direction.y) < 0.001) return { x: this.camX, y: this.camY };
      let t = (0.35 - ray.origin.y) / ray.direction.y;
      if (t < 0) t = 25;
      for (let iter = 0; iter < 4; iter++) {
        const px = ray.origin.x + ray.direction.x * t;
        const pz = ray.origin.z + ray.direction.z * t;
        const h = this.getTerrainHeight(px, pz);
        t = (h - ray.origin.y) / ray.direction.y;
      }
      const wx = ray.origin.x + ray.direction.x * t;
      const wz = ray.origin.z + ray.direction.z * t;
      return {
        x: Math.max(0.5, Math.min(this.engine.map.width - 0.5, wx)),
        y: Math.max(0.5, Math.min(this.engine.map.height - 0.5, wz)),
      };
    }

    clampCamera() {
      this.camX = Math.max(4, Math.min(this.engine.map.width - 4, this.camX));
      this.camY = Math.max(4, Math.min(this.engine.map.height - 4, this.camY));
    }

    centerOn(wx, wy) {
      this.camX = wx;
      this.camY = wy;
      this.clampCamera();
    }

    rotateCamera(deltaRad) {
      this.camYaw += deltaRad;
    }

    // -------------------------------------------------------------------------
    // Main 3D + 2D Overlay Frame Render
    // -------------------------------------------------------------------------
    render() {
      const eng = this.engine;
      const time = eng.time;

      this._updateCameraTransform();

      // Scroll river water ripples
      if (this.waterTex) {
        this.waterTex.offset.x = (time * 0.032) % 1;
        this.waterTex.offset.y = (time * 0.022) % 1;
      }

      // Sync Fog of War texture
      this._syncFogTexture();

      // Sync all 3D entities with simulation state
      this._syncResources(time);
      this._syncTreasuresAndSockets(time);
      this._syncStagecoach();
      this._syncBuildings(time);
      this._syncUnits(time);
      this._syncProjectilesAndParticles();
      this._syncBuildGhost();

      // Render WebGL 3D scene!
      this.renderer.render(this.scene, this.camera);

      // Render crisp 2D tactical overlay (HP bars, progress, marquee, rally lines, floating text)
      if (this.octx) this._renderOverlay(time);

      // Render Minimap
      if (this.mctx) this.renderMinimap();
    }

    _syncResources(time) {
      const eng = this.engine;
      const alive = new Set();
      for (const r of eng.map.resources) {
        alive.add(r.id);
        let mesh = this.resMeshes.get(r.id);
        if (!mesh) {
          mesh = this._createResourceMesh(r);
          this.resMeshes.set(r.id, mesh);
        }
        const vis = r.kind === 'bison' ? eng.isPointVisible(r.x, r.y) : eng.isPointExplored(r.x, r.y);
        mesh.visible = vis;
        if (!vis) continue;

        const h = this.getTerrainHeight(r.x, r.y);
        mesh.position.set(r.x, h, r.y);
        if (r.kind === 'tree') {
          mesh.rotation.z = Math.sin(time * 1.45 + r.seed) * 0.035;
        } else if (r.kind === 'bison' && (r.vx !== 0 || r.vy !== 0)) {
          mesh.rotation.y = Math.atan2(r.vx, r.vy);
        }
      }
      for (const [id, mesh] of this.resMeshes) {
        if (!alive.has(id)) {
          this.scene.remove(mesh);
          this.resMeshes.delete(id);
        }
      }
    }

    _syncTreasuresAndSockets(time) {
      const eng = this.engine;
      for (const tr of eng.map.treasures) {
        let mesh = this.treasureMeshes.get(tr.id);
        if (!tr.claimed && !mesh) {
          mesh = this._createTreasureMesh(tr);
          this.treasureMeshes.set(tr.id, mesh);
        }
        if (mesh) {
          const vis = !tr.claimed && eng.isPointExplored(tr.x, tr.y);
          mesh.visible = vis;
          if (vis) {
            mesh.position.set(tr.x, this.getTerrainHeight(tr.x, tr.y), tr.y);
            mesh.userData.glowRing.rotation.z = time * 1.2;
          }
        }
      }
      for (const sock of eng.map.tradeSockets) {
        const mesh = this.socketMeshes.get(sock.id);
        if (mesh) mesh.visible = !sock.buildingId && eng.isPointExplored(sock.x, sock.y);
      }
    }

    _syncStagecoach() {
      const sc = this.engine.stagecoach;
      const vis = this.engine.isPointVisible(sc.x, sc.y);
      this.stagecoachMesh.visible = vis;
      if (vis) {
        this.stagecoachMesh.position.set(sc.x, this.getTerrainHeight(sc.x, sc.y), sc.y);
        this.stagecoachMesh.rotation.y = -sc.angle;
      }
    }

    _syncBuildings(time) {
      const eng = this.engine;
      const alive = new Set();
      for (const b of eng.buildings) {
        alive.add(b.id);
        let mesh = this.buildingMeshes.get(b.id);
        if (!mesh) {
          mesh = this._createBuildingMesh(b);
          this.buildingMeshes.set(b.id, mesh);
        }
        const vis = b.owner === 0 || eng.isPointExplored(b.x, b.y);
        mesh.visible = vis;
        if (!vis) continue;

        const h = this.getTerrainHeight(b.x, b.y);
        mesh.position.set(b.x, h, b.y);

        const ud = mesh.userData;
        const buildScale = b.built ? 1.0 : 0.18 + b.buildProgress * 0.82;
        ud.body.scale.y = buildScale;
        ud.scaffold.visible = !b.built;
        ud.selRing.visible = b.selected;
        if (ud.sailsGroup && b.built) ud.sailsGroup.rotation.z = -b.windmillAngle;
        if (ud.flagMesh) ud.flagMesh.rotation.y = Math.sin(time * 5.2 + b.x) * 0.25;
      }
      for (const [id, mesh] of this.buildingMeshes) {
        if (!alive.has(id)) {
          this.scene.remove(mesh);
          this.buildingMeshes.delete(id);
        }
      }
    }

    _syncUnits(time) {
      const eng = this.engine;
      const alive = new Set();
      for (const u of eng.units) {
        alive.add(u.id);
        let mesh = this.unitMeshes.get(u.id);
        if (!mesh) {
          mesh = this._createUnitMesh(u);
          this.unitMeshes.set(u.id, mesh);
        }
        const vis = u.owner === 0 || eng.isPointVisible(u.x, u.y);
        mesh.visible = vis;
        if (!vis) continue;

        const h = this.getTerrainHeight(u.x, u.y);
        mesh.position.set(u.x, h, u.y);

        const ud = mesh.userData;
        // Rotate unit to face direction (engine angle 0 = +X, +PI/2 = +Z)
        ud.rig.rotation.y = Math.atan2(Math.cos(u.facing), Math.sin(u.facing));
        ud.selRing.visible = u.selected;
        ud.flash.visible = u.muzzleFlash > 0;
        if (ud.heroRing) ud.heroRing.rotation.z = time * 1.4;

        // Incapacitated Explorer falls to one knee
        if (u.incapacitated) {
          ud.rig.rotation.x = 0.85;
          ud.rig.position.y = -0.22;
        } else {
          ud.rig.rotation.x = 0;
          const moving = u.state === 'move' || u.state === 'attack_move' || (u.path && u.path.length > 0);
          const swing = moving ? Math.sin(u.animPhase * 1.6) * 0.58 : 0;
          ud.rig.position.y = moving ? Math.abs(Math.sin(u.animPhase * 1.6)) * 0.07 : 0;
          if (ud.anim.legL && ud.anim.legR) {
            ud.anim.legL.rotation.x = swing;
            ud.anim.legR.rotation.x = -swing;
          }
          if (ud.anim.horseLegs) {
            ud.anim.horseLegs.forEach((lg, idx) => {
              lg.rotation.x = moving ? Math.sin(u.animPhase * 1.8 + (idx % 2 === 0 ? 0 : Math.PI) + (idx >= 2 ? 0.6 : 0)) * 0.62 : 0;
            });
          }
          if (ud.anim.wheels && moving) {
            ud.anim.wheels.forEach((wh) => (wh.rotation.x = u.animPhase * 1.2));
          }
          if (ud.anim.weapon && (u.state === 'gather' || u.state === 'build')) {
            ud.anim.weapon.rotation.x = Math.sin(u.animPhase * 1.4) * 0.75;
          }
        }
      }
      for (const [id, mesh] of this.unitMeshes) {
        if (!alive.has(id)) {
          this.scene.remove(mesh);
          this.unitMeshes.delete(id);
        }
      }
    }

    _syncProjectilesAndParticles() {
      const THREE = window.THREE;
      const eng = this.engine;

      // Sync pooled 3D projectile meshes
      while (this.projMeshes.length < eng.projectiles.length) {
        const m = new THREE.Mesh(this.geos.sphere, this.mats.iron);
        m.castShadow = true;
        this.scene.add(m);
        this.projMeshes.push(m);
      }
      for (let i = 0; i < this.projMeshes.length; i++) {
        const m = this.projMeshes[i];
        if (i < eng.projectiles.length) {
          const pr = eng.projectiles[i];
          m.visible = true;
          const h = this.getTerrainHeight(pr.x, pr.y) + pr.z * 0.045;
          m.position.set(pr.x, h, pr.y);
          if (pr.kind === 'cannon') {
            m.material = this.mats.iron;
            m.scale.setScalar(0.16);
          } else {
            m.material = this.mats.spark;
            m.scale.set(0.06, 0.06, 0.55);
            m.lookAt(pr.targetX, this.getTerrainHeight(pr.targetX, pr.targetY) + 0.7, pr.targetY);
          }
        } else {
          m.visible = false;
        }
      }

      // Sync pooled 3D volumetric particles (black-powder smoke, fireballs, tumbling debris!)
      while (this.particleMeshes.length < eng.particles.length) {
        const m = new THREE.Mesh(this.geos.sphere, this.mats.smokeWhite);
        this.scene.add(m);
        this.particleMeshes.push(m);
      }
      for (let i = 0; i < this.particleMeshes.length; i++) {
        const m = this.particleMeshes[i];
        if (i < eng.particles.length) {
          const pt = eng.particles[i];
          m.visible = true;
          const ratio = Math.max(0.05, pt.life / pt.maxLife);
          const h = this.getTerrainHeight(pt.x, pt.y) + pt.z * 0.042;
          m.position.set(pt.x, h, pt.y);
          if (pt.kind === 'smoke') {
            m.material = pt.color.includes('40') || pt.color.includes('60') ? this.mats.smokeDark : this.mats.smokeWhite;
            const sc = pt.size * 0.045 * (1.6 - ratio * 0.6);
            m.scale.setScalar(sc);
          } else if (pt.kind === 'fire') {
            m.material = this.mats.fire;
            m.scale.setScalar(pt.size * 0.042 * ratio);
          } else if (pt.kind === 'debris') {
            m.material = this.mats.debrisWood;
            m.scale.set(0.18, 0.08, 0.24);
            m.rotation.set(pt.life * 7, pt.life * 5, pt.life * 4);
          } else {
            m.material = this.mats.spark;
            m.scale.setScalar(0.12 * ratio);
          }
        } else {
          m.visible = false;
        }
      }

      // Scorch craters on 3D ground
      while (this.craterMeshes.length < eng.craters.length) {
        const m = new THREE.Mesh(
          this.geos.disk,
          new THREE.MeshBasicMaterial({ color: 0x1e1712, transparent: true, opacity: 0.6, depthWrite: false })
        );
        m.rotation.x = -Math.PI * 0.5;
        this.scene.add(m);
        this.craterMeshes.push(m);
      }
      for (let i = 0; i < this.craterMeshes.length; i++) {
        const m = this.craterMeshes[i];
        if (i < eng.craters.length) {
          const cr = eng.craters[i];
          m.visible = true;
          m.position.set(cr.x, this.getTerrainHeight(cr.x, cr.y) + 0.05, cr.y);
          m.scale.setScalar(cr.r * 0.85);
        } else {
          m.visible = false;
        }
      }

      // Ground command pulse rings
      while (this.pulseMeshes.length < eng.commandPulses.length) {
        const m = new THREE.Mesh(
          this.geos.ring,
          new THREE.MeshBasicMaterial({ color: 0x58d68d, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
        );
        m.rotation.x = -Math.PI * 0.5;
        this.scene.add(m);
        this.pulseMeshes.push(m);
      }
      for (let i = 0; i < this.pulseMeshes.length; i++) {
        const m = this.pulseMeshes[i];
        if (i < eng.commandPulses.length) {
          const cp = eng.commandPulses[i];
          const prog = 1 - cp.life / cp.maxLife;
          m.visible = true;
          m.material.color.set(cp.color);
          m.material.opacity = 1 - prog;
          m.position.set(cp.x, this.getTerrainHeight(cp.x, cp.y) + 0.1, cp.y);
          m.scale.setScalar(0.35 + prog * 1.15);
        } else {
          m.visible = false;
        }
      }
    }

    _syncBuildGhost() {
      const THREE = window.THREE;
      if (!this.buildGhost) {
        if (this.ghostMesh) this.ghostMesh.visible = false;
        return;
      }
      const g = this.buildGhost;
      const def = NS.BUILDINGS[g.type];
      if (!def) return;
      if (!this.ghostMesh || this.ghostType !== g.type) {
        if (this.ghostMesh) this.scene.remove(this.ghostMesh);
        this.ghostType = g.type;
        this.ghostMesh = new THREE.Mesh(
          new THREE.BoxGeometry(def.size * 1.45, 1.4, def.size * 1.45),
          new THREE.MeshBasicMaterial({ color: 0x58e07c, transparent: true, opacity: 0.45, wireframe: false })
        );
        this.scene.add(this.ghostMesh);
      }
      const gx = g.snapX !== undefined ? g.snapX : g.wx;
      const gy = g.snapY !== undefined ? g.snapY : g.wy;
      this.ghostMesh.visible = true;
      this.ghostMesh.material.color.set(g.valid ? 0x58e07c : 0xff4d45);
      this.ghostMesh.position.set(gx, this.getTerrainHeight(gx, gy) + 0.72, gy);
    }

    // -------------------------------------------------------------------------
    // Crisp 2D Screen-Space Tactical Overlay (HP Bars, Floating Text, Marquee)
    // -------------------------------------------------------------------------
    _renderOverlay(time) {
      const ctx = this.octx;
      const eng = this.engine;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.viewW, this.viewH);

      // Trade Socket labels
      ctx.font = 'bold 11px Georgia, serif';
      ctx.textAlign = 'center';
      for (const sock of eng.map.tradeSockets) {
        if (sock.buildingId || !eng.isPointExplored(sock.x, sock.y)) continue;
        const p = this.worldToScreen(sock.x, sock.y, 12);
        if (p.z > 1) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillText('Фактория (200 дер.)', p.x + 1, p.y + 1);
        ctx.fillStyle = '#ffe594';
        ctx.fillText('Фактория (200 дер.)', p.x, p.y);
      }

      // Treasure floating icons
      for (const tr of eng.map.treasures) {
        if (tr.claimed || !eng.isPointExplored(tr.x, tr.y)) continue;
        const p = this.worldToScreen(tr.x, tr.y, 26 + Math.sin(time * 3.4) * 5);
        if (p.z > 1) continue;
        ctx.font = '15px sans-serif';
        ctx.fillText(tr.icon, p.x, p.y);
      }

      // Selected building rally lines
      for (const b of eng.buildings) {
        if (b.selected && b.owner === 0 && NS.BUILDINGS[b.type].trains) {
          const p1 = this.worldToScreen(b.x, b.y, 8);
          const p2 = this.worldToScreen(b.rallyX, b.rallyY, 2);
          ctx.save();
          ctx.strokeStyle = 'rgba(248, 218, 108, 0.8)';
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = '#f8da6c';
          ctx.beginPath();
          ctx.moveTo(p2.x, p2.y);
          ctx.lineTo(p2.x, p2.y - 18);
          ctx.stroke();
          ctx.fillStyle = eng.players[0].civ.color;
          ctx.beginPath();
          ctx.moveTo(p2.x, p2.y - 18);
          ctx.lineTo(p2.x + 11, p2.y - 14);
          ctx.lineTo(p2.x, p2.y - 10);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Building health / construction / training bars
      for (const b of eng.buildings) {
        if (b.owner !== 0 && !eng.isPointExplored(b.x, b.y)) continue;
        if (!b.selected && b.hp >= b.maxHp && b.built && b.trainQueue.length === 0 && b.type !== 'trading_post') continue;
        const topH = b.type === 'town_center' || b.type === 'outpost' || b.type === 'fort' ? 118 : 74;
        const p = this.worldToScreen(b.x, b.y, topH);
        if (p.z > 1 || p.x < -60 || p.x > this.viewW + 60) continue;
        if (b.selected || b.hp < b.maxHp || !b.built) {
          this._drawBar(ctx, p.x - 24, p.y, 48, 5, b.hp / b.maxHp, b.owner === 0 ? '#55d46e' : '#e04f47');
        }
        if (!b.built) {
          this._drawBar(ctx, p.x - 24, p.y + 7, 48, 4, b.buildProgress, '#f4c94e');
        }
        if (b.owner === 0 && b.built && b.trainQueue.length > 0) {
          const q = b.trainQueue[0];
          this._drawBar(ctx, p.x - 22, p.y + 7, 44, 4, q.progress / Math.max(0.1, q.duration), '#58b4f5');
        }
        if (b.type === 'trading_post' && b.built) {
          const modeIcons = { xp: '★ XP', food: '🌾', wood: '🪵', coin: '🪙' };
          ctx.font = 'bold 11px Georgia, serif';
          ctx.fillStyle = '#ffe588';
          ctx.fillText(modeIcons[b.tradeMode || 'xp'], p.x, p.y - 5);
        }
      }

      // Unit health bars
      for (const u of eng.units) {
        if (u.owner !== 0 && !eng.isPointVisible(u.x, u.y)) continue;
        if (!u.selected && u.hp >= u.maxHp && !u.incapacitated) continue;
        const p = this.worldToScreen(u.x, u.y, u.type === 'hussar' ? 62 : 44);
        if (p.z > 1 || p.x < -40 || p.x > this.viewW + 40) continue;
        const col = u.incapacitated ? '#ffe066' : u.owner === 0 ? '#55d46e' : u.owner === -1 ? '#e89d3c' : '#e04f47';
        const ratio = u.incapacitated ? u.reviveProgress : u.hp / u.maxHp;
        this._drawBar(ctx, p.x - 13, p.y, 26, 4, ratio, col);
      }

      // Floating XP / Resource / Crackshot Popups
      ctx.font = 'bold 13px Georgia, serif';
      for (const ft of eng.floatingTexts) {
        const p = this.worldToScreen(ft.x, ft.y, ft.z + 20);
        if (p.z > 1) continue;
        ctx.save();
        ctx.globalAlpha = Math.min(1, ft.life / (ft.maxLife * 0.4));
        ctx.fillStyle = 'rgba(0,0,0,0.8)';
        ctx.fillText(ft.text, p.x + 1, p.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, p.x, p.y);
        ctx.restore();
      }

      // Golden Selection Marquee Box
      if (this.selectionBox) {
        const sb = this.selectionBox;
        const x = Math.min(sb.x1, sb.x2);
        const y = Math.min(sb.y1, sb.y2);
        const w = Math.abs(sb.x2 - sb.x1);
        const h = Math.abs(sb.y2 - sb.y1);
        ctx.fillStyle = 'rgba(242, 206, 98, 0.16)';
        ctx.strokeStyle = '#f5d26b';
        ctx.lineWidth = 1.5;
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      }

      ctx.restore();
    }

    _drawBar(ctx, x, y, w, h, ratio, color) {
      const r = Math.max(0, Math.min(1, ratio));
      ctx.fillStyle = 'rgba(10, 8, 6, 0.85)';
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w * r, h);
    }

    // -------------------------------------------------------------------------
    // Interactive Circular Isometric Minimap
    // -------------------------------------------------------------------------
    _buildMinimapCache() {
      const map = this.engine.map;
      const c = document.createElement('canvas');
      c.width = map.width;
      c.height = map.height;
      const g = c.getContext('2d');
      const img = g.createImageData(map.width, map.height);
      const cols = {
        [T.GRASS]: [92, 122, 56],
        [T.MEADOW]: [110, 140, 66],
        [T.DIRT]: [132, 116, 78],
        [T.ROAD]: [172, 146, 102],
        [T.SAND]: [188, 168, 122],
        [T.WATER]: [34, 92, 122],
        [T.FORD]: [105, 134, 118],
        [T.HILL]: [108, 122, 68],
      };
      for (let i = 0; i < map.tiles.length; i++) {
        const col = cols[map.tiles[i]] || cols[T.GRASS];
        img.data[i * 4] = col[0];
        img.data[i * 4 + 1] = col[1];
        img.data[i * 4 + 2] = col[2];
        img.data[i * 4 + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      this.miniTerrainCanvas = c;

      const fc = document.createElement('canvas');
      fc.width = map.width;
      fc.height = map.height;
      this.miniFogCanvas = fc;
      this.miniFogCtx = fc.getContext('2d');
      this.miniFogImg = this.miniFogCtx.createImageData(map.width, map.height);
    }

    renderMinimap() {
      const mctx = this.mctx;
      const mc = this.minimapCanvas;
      const eng = this.engine;
      const mw = mc.width;
      const mh = mc.height;
      const W = eng.map.width;
      const H = eng.map.height;

      // Update mini fog canvas
      this.miniFogImg.data.set(this.fogData);
      this.miniFogCtx.putImageData(this.miniFogImg, 0, 0);

      mctx.clearRect(0, 0, mw, mh);
      mctx.fillStyle = '#1b150e';
      mctx.fillRect(0, 0, mw, mh);

      const toMini = (wx, wy) => ({
        x: mw * 0.5 + ((wx - wy) / (W + H)) * mw * 0.94,
        y: mh * 0.04 + ((wx + wy) / (W + H)) * mh * 0.92,
      });

      mctx.save();
      const p0 = toMini(0, 0);
      const px = toMini(W, 0);
      const py = toMini(0, H);
      mctx.transform(
        (px.x - p0.x) / W,
        (px.y - p0.y) / W,
        (py.x - p0.x) / H,
        (py.y - p0.y) / H,
        p0.x,
        p0.y
      );
      mctx.drawImage(this.miniTerrainCanvas, 0, 0);
      mctx.drawImage(this.miniFogCanvas, 0, 0);
      mctx.restore();

      for (const s of eng.map.tradeSockets) {
        if (!eng.isPointExplored(s.x, s.y)) continue;
        const pt = toMini(s.x, s.y);
        mctx.fillStyle = '#f8d262';
        mctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
      }
      for (const tr of eng.map.treasures) {
        if (tr.claimed || !eng.isPointExplored(tr.x, tr.y)) continue;
        const pt = toMini(tr.x, tr.y);
        mctx.fillStyle = '#ffe67a';
        mctx.beginPath();
        mctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
        mctx.fill();
      }
      for (const r of eng.map.resources) {
        if (r.kind !== 'mine' || !eng.isPointExplored(r.x, r.y)) continue;
        const pt = toMini(r.x, r.y);
        mctx.fillStyle = '#dce2ea';
        mctx.fillRect(pt.x - 1.5, pt.y - 1.5, 3, 3);
      }
      for (const b of eng.buildings) {
        if (b.owner !== 0 && !eng.isPointExplored(b.x, b.y)) continue;
        const pt = toMini(b.x, b.y);
        mctx.fillStyle = eng.players[b.owner].civ.color;
        const sz = b.type === 'town_center' ? 5.5 : 3.5;
        mctx.fillRect(pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz);
      }
      for (const u of eng.units) {
        if (u.owner !== 0 && !eng.isPointVisible(u.x, u.y)) continue;
        const pt = toMini(u.x, u.y);
        mctx.fillStyle = u.owner === -1 ? '#e89838' : (u.type === 'explorer' && u.owner === 0 ? '#ffe975' : eng.players[u.owner].civ.color);
        mctx.fillRect(pt.x - 1.4, pt.y - 1.4, 2.8, 2.8);
      }

      // Live 3D camera frustum footprint on minimap!
      const c1 = this.screenToWorld(0, 0);
      const c2 = this.screenToWorld(this.viewW, 0);
      const c3 = this.screenToWorld(this.viewW, this.viewH);
      const c4 = this.screenToWorld(0, this.viewH);
      const q = [toMini(c1.x, c1.y), toMini(c2.x, c2.y), toMini(c3.x, c3.y), toMini(c4.x, c4.y)];
      mctx.strokeStyle = '#ffffff';
      mctx.lineWidth = 1.25;
      mctx.beginPath();
      mctx.moveTo(q[0].x, q[0].y);
      mctx.lineTo(q[1].x, q[1].y);
      mctx.lineTo(q[2].x, q[2].y);
      mctx.lineTo(q[3].x, q[3].y);
      mctx.closePath();
      mctx.stroke();
    }

    minimapToWorld(mx, my) {
      const mc = this.minimapCanvas;
      const mw = mc.width;
      const mh = mc.height;
      const W = this.engine.map.width;
      const H = this.engine.map.height;
      const u = ((mx - mw * 0.5) / (mw * 0.94)) * (W + H);
      const v = ((my - mh * 0.04) / (mh * 0.92)) * (W + H);
      return {
        x: Math.max(2, Math.min(W - 2, (u + v) * 0.5)),
        y: Math.max(2, Math.min(H - 2, (v - u) * 0.5)),
      };
    }

    dispose() {
      if (this.renderer) this.renderer.dispose();
    }
  }

  // Export under both names for drop-in compatibility with main.js!
  NS.Renderer3D = Renderer3D;
  NS.IsometricRenderer = Renderer3D;
})(window.AOE3);
