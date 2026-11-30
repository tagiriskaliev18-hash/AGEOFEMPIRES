# Credits & Open-Source Attributions

**Age of Empires: Millennium — 3D Isometric Remastered Edition** (`game/`) uses open-source medieval 3D art, animations, and PBR terrain textures processed through our reproducible asset pipeline (`tools/asset_pipeline/`).

---

## 1. 0 A.D. — Wildfire Games

- **Project:** 0 A.D. Empires Ascendant
- **Authors:** Wildfire Games
- **URLs:**
  - https://wildfiregames.com/
  - https://github.com/0ad/0ad
  - https://gitea.wildfiregames.com/0ad/0ad
- **License:** Creative Commons Attribution-ShareAlike 3.0 Unported (**CC-BY-SA 3.0**)
- **Assets Used / Derived:**
  - Humanoid & cavalry skeletal rigs (`biped`, mounted rider/horse armatures) and multi-clip motion animations (`idle`, `walk`, `run`, `attack`, `gather`, `build`, `death`)
  - Medieval weapons, shields, tools, and props
  - Flora (oak and pine trees, berry bushes), fauna (deer, sheep, wolves), and geology (gold mines, stone quarries)
  - Base UI / unit / structure icon iconography adapted for HUD cards

---

## 2. Millennium A.D. — Mod Team

- **Project:** Millennium A.D. (0 A.D. Medieval Modification)
- **Authors:** The Council of Modders, Fallen Empire Studio, Scion Development
- **URL:** https://github.com/0ADMods/millenniumad
- **License:** Creative Commons Attribution-ShareAlike 3.0 Unported (**CC-BY-SA 3.0**)
- **Assets Used / Derived:**
  - Anglo-Saxon (`anglo`), Carolingian (`caro`), and Byzantine (`byza`) medieval architectural models and textures (Town Centers, Houses, Mills, Lumber Camps, Mining Camps, Farms, Barracks, Archery Ranges, Stables, Blacksmiths, Markets, Watch Towers, Stone Walls, Castles, and Timber Scaffolding)
  - Medieval unit armor, helmets, kite/heater shields, cavalry barding, and Trebuchet siege engine meshes & textures

---

## 3. Poly Haven — PBR Terrain Textures

- **Project:** Poly Haven Texture Library
- **URL:** https://polyhaven.com/
- **License:** Creative Commons Zero 1.0 Universal (**CC0 1.0 Public Domain**)
- **Assets Used:**
  - Seamless PBR terrain albedo, normal, and roughness maps under `game/public/assets/textures/terrain/` (`grass`, `mud`, `road`, `rock`, `sand`)

---

## 4. Architectural & Rendering Inspiration

- **Age of Empires II: Definitive Edition** — Isometric visual clarity, ornate medieval HUD framing, classic RTS economy/tech/combat pacing.
- **0 A.D. (`Pyrogenesis` Engine)** — Alpha-channel player-color masking on diffuse textures (`playercolor` shader injection), actor-level prop attachment conventions, and biome blending.
- **`sokrypton/aoe`** — Web/TypeScript RTS inspiration and rapid iteration patterns.

---

## Derivative Asset Licensing

All derivative `.glb` models and `.png` icons compiled from **0 A.D.** and **Millennium A.D.** sources under `game/public/assets/` remain licensed under **CC-BY-SA 3.0**. See [`LICENSE-ART-CC-BY-SA-3.0.txt`](LICENSE-ART-CC-BY-SA-3.0.txt) for terms and attribution requirements.
