# Age of Empires III: Remastered — Rust Edition (Design Spec)

## Goal
Native Windows x64 3D RTS built in **Rust + Bevy (wgpu DX12/Vulkan)** featuring real high-detail PBR 3D models (CC0 Poly Haven photogrammetry + Blender 5.3 sculpted colonial architecture and animated units), realistic lighting, custom WGSL shaders, and cinematic black-powder VFX — eliminating all primitive box/cylinder visuals.

## Visual Direction & Palette
- **Lighting:** Golden-hour New World frontier sun (`autumn_field_puresky` HDRI IBL + directional sunlight `#FFE6BD`, warm atmospheric distance fog `#C9BEA8`, 4-cascade 4096 shadow maps, SSAO, AgX filmic tonemapping, selective HDR bloom).
- **HUD Palette:**
  - Obsidian glass panel: `#12100E` (`alpha 0.84`)
  - Antique brass trim: `#B89352`
  - Forged gold accent: `#D4A84F`
  - Warm parchment text: `#F2E9D8`
  - Faction banners: British `#9E2424`, French `#224E96`, Spanish `#C98A1A`
  - Health / Alert: `#4EA864` / `#D64531`
- **Typography:** Self-hosted Cyrillic-ready fonts in `assets/fonts/` (serif display + tabular sans-serif UI numerals).

## 3D Asset Pipeline (`assets/models/` & `assets/textures/`)
1. **Poly Haven CC0 Photogrammetry & 2K PBR Textures:**
   - Artillery: `cannon_01`
   - Nature: `fir_tree_01`, `fir_sapling_medium`, `jacaranda_tree`, `island_tree_01`, `boulder_01`, `coast_rocks_01`, `coastal_cliff_01`, `fern_02`, `grass_medium_01`
   - Props: `Barrel_01`, `old_military_crate`, `Lantern_01`
   - PBR maps (diffuse, normal, roughness/ARM): grass, mud, sand, cobble/rock, colonial brick, timber planks, roof tiles, weathered stone, bark
   - HDRI sky: `autumn_field_puresky`
2. **Blender 5.3 Sculpted `.glb` Hero Assets (real beveled geometry + Poly Haven PBR textures):**
   - **10 Buildings:** Town Center, House/Manor, Windmill (animated sails), Market, Barracks, Stable, Artillery Foundry, Outpost, Star Fort, Trading Post + Stagecoach.
   - **10+ Animated Units & Wildlife:** Settler, Explorer, Pikeman, Musketeer, Skirmisher, Hussar (mounted on sculpted horse), Falconet (`cannon_01` + crew), Minuteman, Guardian Wolf, Guardian Outlaw, Bison, Treasure Chest.

## VFX & Custom WGSL Shaders
- Multi-layer 5-biome PBR terrain shader with normal maps + GPU Fog-of-War mask
- Animated reflective river water shader (multi-octave normals, Fresnel sky reflection, depth absorption, shoreline foam, specular sun glint)
- GPU-instanced wind-swayed meadow grass
- Expanding volumetric black-powder musket & cannon smoke billows, dynamic muzzle-flash point lights, parabolic cannonballs with smoke trails, ground impact fountains & scorch craters, flying physical wood/stone debris, burning building fire & smoke plumes, water splashes

## Gameplay Parity
Full Age of Empires III simulation ported cleanly to Rust:
- 3 Civilizations (British, French, Spanish)
- 3 Ages + 4 Politicians + 12 Home City Cards + 6 Upgrades
- Explorer + Treasure Guardians + Trading Post & Stagecoach + Market + AI (Easy/Medium/Hard)
- Controls: LMB/box select, double-click type select, RMB context command, WASD/Arrows/MMB pan, Z/X/Alt+RMB orbit, wheel zoom, H Home City, Space TC, `.` idle settler, E Explorer, C Crackshot, A Attack-Move, Ctrl+1..5 / 1..5 control groups.
