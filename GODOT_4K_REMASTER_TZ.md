# ТЕХНИЧЕСКОЕ ЗАДАНИЕ: AAA 4K REMASTER ДЛЯ GODOT 4.4+ (FORWARD+ / .EXE)

**Кодовое название проекта:** *KAMI NO KUNI: SENGOKU LEGENDS — 4K AAA REMASTER*  
**Целевой исполнитель:** GLM 5.4 (через Zcode в локальной среде Windows + Blender 5.3 + Godot 4.4+ Forward+)  
**Целевой движок:** Godot Engine 4.4+ (рекомендуется **.NET / C# Edition** для многопоточной RTS-симуляции, рендер **Forward+ / Vulkan / Direct3D 12**)  
**Репозиторий-источник (WebGL-референс и игровая логика):** `https://github.com/tagiriskaliev18-hash/AGEOFEMPIRES` (ветка `main`)  
**Локальный корень на ПК:** `C:\Users\tagir\OneDrive\Desktop\AOE-like strategy game`

---

## 1. ФИЛОСОФИЯ ПРОЕКТА: «ДВЕ РАЗНЫЕ ВСЕЛЕННЫЕ»

### 1.1. Бескомпромиссный закон качества для GLM 5.4

> **КРИТИЧЕСКОЕ ТРЕБОВАНИЕ (ZERO-COMPROMISE RULE):**  
> **КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО** просто скопировать файлы `.glb` из браузерной версии `game/public/assets/models/` в Godot и «повесить на них базовый StandardMaterial3D».  
> Браузерная WebGL-версия (`game/`) — это **ИСКЛЮЧИТЕЛЬНО** игровой дизайн-документ, источник баланса, логики симуляции, скелетных имён и черновых пропорций.  
>  
> **Браузерная версия = игра за $10 в 1080p под ограничения браузерного WebGL.**  
> **Нативный `.exe` в Godot 4.4+ = AAA-шедевр за $1000 в нативном 4K (3840×2160) при 60–144 FPS на хорошем игровом ПК!**

Нативная ПК-версия должна ощущаться так, будто между ней и браузерным билдом — пропасть в два поколения консолей. Каждая модель, каждый материал, тень, всплеск воды, лист сакуры и вспышка катаны должны вызывать эффект **«живой гравюры укиё-э в 4K»** на уровне:
- ***Ōkami HD*** (каллиграфическая тушь суми-э, живая кисть, сочная акварельная светлота),
- ***Ghost of Tsushima*** (кинематографическое объёмное освещение, божественные лучи, тысячи летящих лепестков сакуры и кленовых листьев, шевелящаяся трава, атмосферный туман),
- ***Hades II / Borderlands 4*** (сверхсочная контрастная цветокоррекция, ручная штриховка в тенях, бескомпромиссная читаемость силуэтов в толпе боя),
- ***Total War: Shogun 2 / Sekiro*** (монументальная японская архитектура с индивидуальной черепицей *кавара*, исигаки, физически колышущимися знамёнами *сасимоно* и тяжёлой эпичной анимацией боя).

### 1.2. Сравнительная таблица: WebGL ($10 / 1080p) vs Godot 4.4+ Forward+ (.exe / $1000 / 4K AAA)

| Параметр | Браузерная версия (`game/`, WebGL2 Three.js) | Нативная версия Godot 4.4+ Forward+ (`.exe` / 4K AAA) |
| :--- | :--- | :--- |
| **Целевое разрешение и FPS** | 1080p, 30–60 FPS в одном потоке JS | **Нативное 4K (3840×2160) при 60–144 FPS** (плюс опциональный AMD FSR 2.2) |
| **Полигонаж: Герои, Дракон, Боссы** | ~15k–25k треугольников | **LOD0: 45k–120k треугольников** (скульптинг чешуи, пластин *о-ёрой*, мускулатуры, когтей, клыков, ткани) |
| **Полигонаж: Обычные юниты и Демоны** | ~4k–12k треугольников | **LOD0: 15k–35k треугольников** (индивидуальные пальцы, шнуровка доспеха *одоси*, ножны, детали лиц) |
| **Полигонаж: Здания и Замки** | ~3k–15k треугольников | **LOD0: 30k–90k треугольников** (объёмная черепица *кавара*, балки *масугуми*, резьба, статуи Комайну 20k+ tris) |
| **Текстуры и сжатие** | 512×512 – 1024×1024 JPG/WebP, без UDIM | **2048×2048 – 4096×4096 PBR + Hand-Painted Comic Masks** (Albedo, Normal OpenGL, ORM, Curvature/Ink Mask, Emissive, PlayerColor Mask), сжатие **VRAM BPTC/BC7** |
| **Свет и глобальное затенение** | 1 DirectionalLight (2048px) + Hemisphere + Flat Ambient | **SDFGI + VoxelGI** (цветной отскок света от красных тории и розовой сакуры!), **Volumetric Fog + God Rays**, **Cascaded Directional Shadows 4096px (4 каскада)**, **SSIL + SSAO** |
| **Стилизация и обводка** | `onBeforeCompile` 3-band cel + Inverted-Hull `BackSide` | **Мастер-шейдер `okami_comic_master.gdshader`** (4-ступенчатый художественный Cel + кисть *фудэ* + трипланарная штриховка + сглаженные Ben-Day точки) **+ гибридный 4K Post-Process Depth/Normal/Color Sobel Ink Pass** |
| **Анимации и физика вторичных костей** | Линейные/кубические NLA-клипы, жёсткий риг | **`AnimationTree` + StateMachine + BlendSpace + IK постановка ног на рельеф + `SpringBoneSimulator3D` / `PhysicalBoneSimulator3D`** для плащей, знамён, волос, усов дракона, дымового вихря, рукавов + **Root Motion** |
| **Ландшафт и вода** | 5 слоёв 512px, плоский `ShaderMaterial` воды | **4K Terrain3D** с Parallax Occlusion Mapping (POM), сглаженным Height-Blending, GPU-инстансированной травой и 10 000+ лепестков сакуры с коллизией; **вода Хокусая 4K** с рефракцией, абсорбцией глубины и рябью от отрядов |
| **VFX и частицы** | CPU-пул простых мешей в `VfxSystem.ts` | **`GPUParticles3D` + Sub-emitters + 3D Decals + Light2D/OmniLight3D вспышки** (выжженная земля, брызги туши/крови/золотых искр, объёмный огонь Дракона, искажение пространства при вселении Акрё) |
| **Оптимизация и симуляция** | Однопоточный JS, базовая инстансация | **`MultiMeshInstance3D`**, **3–4 уровня LOD + HLOD (`visibility_range`)**, **`OccluderInstance3D`**, **Shader Pre-warming**, многопоточная RTS-симуляция на **C# / GDExtension** |

---

## 2. ТОЧНЫЕ ССЫЛКИ И ЛОКАЛЬНЫЕ ПУТИ НА ЭТОМ ПК

GLM 5.4 через Zcode имеет прямой доступ к следующим репозиториям, инструментам и исходным файлам на этой машине:

### 2.1. Базовые пути и инструменты

| Сущность | Точный путь / URL | Назначение для GLM 5.4 |
| :--- | :--- | :--- |
| **GitHub репозиторий** | `https://github.com/tagiriskaliev18-hash/AGEOFEMPIRES` (ветка `main`) | Полный исходный код веб-версии, баланс, ИИ, спецификации ассетов |
| **Корень проекта на ПК** | `C:\Users\tagir\OneDrive\Desktop\AOE-like strategy game` | Рабочая директория |
| **Blender 5.3 (установлен локально)** | `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` | Headless / GUI пересборка, скульптинг, Geometry Nodes, запекание 4K-карт, рендер-превью |
| **Исходные GLB-модели (109 файлов)** | `C:\Users\tagir\OneDrive\Desktop\AOE-like strategy game\game\public\assets\models\` | Исходные пропорции, имена мешей/костей, NLA-клипы для референса и апгрейда |
| **Иконки HUD и скиллов (146 PNG)** | `C:\Users\tagir\OneDrive\Desktop\AOE-like strategy game\game\public\assets\icons\` | Готовые иконки юнитов, зданий, героев, демонов, кланов, тех и кистей + визуальные референсы |
| **Текстуры ландшафта (15 PBR файлов)** | `C:\Users\tagir\OneDrive\Desktop\AOE-like strategy game\game\public\assets\textures\terrain\` | 5 слоёв (`grass`, `mud`, `road`, `rock`, `sand`: `*_albedo.jpg`, `*_normal.png`, `*_rough.jpg`) — **апскейлить/перегенерировать в 4K** |
| **Python-пайплайн Blender 5.3** | `C:\Users\tagir\OneDrive\Desktop\AOE-like strategy game\tools\asset_pipeline\` | Готовые скрипты сборки, риггинга, анимации и NLA-экспорта |

### 2.2. Полный инвентарь 3D-моделей (`game/public/assets/models/` — 109 файлов)

В папке `models/` лежат **109 `.glb` файлов**: из них **61 файл — активный японско-мифологический пул**, подлежащий 100% AAA-ремастеру, и **48 файлов — устаревшие прототипные заглушки** (0 A.D. / sci-fi).

#### А. Активный пул под AAA-ремастер (61 `.glb` + 5 клановых уникальных вариантов)

1. **Японские здания (18 шт.) + Апгрейды эпох и стройплощадка (4 шт.) = 22 файла:**
   - `bldg_jp_tc.glb` — Главная усадьба (Yashiki / Town Center, со статуями Комайну)
   - `bldg_jp_house.glb` — Дом минка (Minka House)
   - `bldg_jp_dojo.glb` — Додзё (Dojo, стойки катанакакэ и щиты татэ)
   - `bldg_jp_archery.glb` — Стрельбище (Archery Range)
   - `bldg_jp_stable.glb` — Конюшня (Stable)
   - `bldg_jp_forge.glb` — Кузница (Forge)
   - `bldg_jp_shrine.glb` — Святилище (Shrine, со статуями Комайну)
   - `bldg_jp_castle.glb` — Замок Тэнсю (Castle)
   - `bldg_jp_market.glb` — Рынок (Market)
   - `bldg_jp_mill.glb` — Рисовый амбар (Granary / Mill)
   - `bldg_jp_lumber.glb` — Лесопилка (Lumber Camp)
   - `bldg_jp_mining.glb` — Шахтёрский лагерь (Mining Camp)
   - `bldg_jp_farm.glb` — Рисовое поле (Rice Paddy / Farm)
   - `bldg_jp_tower.glb` — Сторожевая башня (Watch Tower)
   - `bldg_jp_wall.glb` — Крепостная стена (Wall)
   - `bldg_jp_gate.glb` — Крепостные ворота (Gate — **обязательны ноды створок `GateDoor_L`, `GateDoor_R`**)
   - `bldg_jp_hero_altar.glb` — Алтарь Героев (Hero Altar, стиль Dota 2 / японский каменный алтарь)
   - `bldg_jp_demon_barracks.glb` — Казарма Демонов (Demon Barracks, открывается при Карме Они ≥ 200)
   - `era3_pagoda_tier.glb` — Ярус пагоды III эпохи (Камакура)
   - `era4_tenshu_crown.glb` — Золочёная корона Тэнсю IV эпохи (Сэнгоку, *Карахафу* + *Сятихоко*)
   - `era_forge_tatara.glb` — Доменная печь *Татара* для апгрейда кузницы
   - `bldg_scaffolding.glb` — Бамбуковые строительные леса

2. **Юниты кланов (11 базовых `.glb` + 5 эксклюзивных клановых юнитов из `units.ts` / `civs.ts`):**
   - `unit_villager.glb` — Крестьянин (*Номин*; **сохранить меши `Era1_Gear`..`Era4_Gear`, `ricehat` и инструменты `Tool_Axe`, `Tool_Pick`, `Tool_Hammer`, `Tool_Hoe`, `Tool_Knife`**)
   - `unit_ashigaru.glb` — Копейщик Асигару (длинный *яри*, шляпа *дзингаса*)
   - `unit_samurai.glb` — Самурай с катаной (доспех *о-ёрой*, с анимацией Иайдзюцу-крита на 3-й удар)
   - `unit_yumi.glb` — Лучник Юми (асимметричный высокий лук *юми*)
   - `unit_cavalry.glb` — Конный самурай Киба (рогатый *кабуто*, наскок с разгоном)
   - `unit_shinobi.glb` — Синоби (сюрикэны, дымовой рывок, невидимость)
   - `unit_sohei.glb` — Монах Сохэй (*нагината*, талисманы *офуда*, лечение)
   - `unit_teppo.glb` — Стрелок Тэппо (фитильная аркебуза)
   - `unit_daimyo.glb` — Полководец Даймё (макс. 3 на клан, парадный доспех, знамя *сасимоно*)
   - `unit_ozutsu.glb` — Тяжёлая осадная мортира Одзуцу (расчёт с лафетом и 3-фазной отдачей)
   - `unit_terracotta_warrior.glb` — Терракотовый воин (призываемый юнит Онидзюцу с клипами `Emerge`, `Statue`, `Awaken`)
   - **ОБЯЗАТЕЛЬНЫЙ AAA-АПГРЕЙД ДЛЯ GODOT (уникальные модели вместо реюза):** В `game/src/data/units.ts` 5 уникальных клановых юнитов временно ссылаются на базовые GLB. В Godot 4K Remaster GLM 5.4 обязан создать для них **5 отдельных премиальных моделей/вариаций** (со своими уникальными *кабуто*, *сасимоно* и деталями):
     - `unit_oda_tanegashima.glb` (Клан Ода — Залповый стрелок в чёрно-алом доспехе с тройной пороховницей)
     - `unit_takeda_akazonae.glb` (Клан Такэда — Элитный Алый всадник *Акадзонаэ* в полном багрянце с золотым *Фуринкадзан*)
     - `unit_tokugawa_hatamoto.glb` (Клан Токугава — Золотой страж *Хатамото* с тяжёлым щитом и рогатым *кабуто*)
     - `unit_iga_jonin.glb` (Клан Ига — Дзёнин в аметистовой маске *они*, с веером отравленных кунаев)
     - `unit_uesugi_yamabushi.glb` (Клан Уэсуги — Горный мистик *Ямабуси* с посохом *сякудзё* и раковиной *хорагай*)

3. **Легендарные Герои и Дракон (3 `.glb`, 4 игровые сущности):**
   - `unit_hero_onijutsu.glb` — Демон Онидзюцу (Повелитель Пламени; **сохранить кости `ForearmL`, `Head`, `Jaw`** для захвата и пожирания в 3D!)
   - `unit_hero_dzumamoto.glb` — Дзумамото · Посланник Солнца (парящий монах Аматэрасу; **сохранить кости `SolarHalo`, `OrbRing`, `Hagoromo_L`, `Hagoromo_R`**)
   - `unit_hero_shiro.glb` — Всадник Дракона Широ + Дракон Кансай (**содержит 2 разделяемых набора мешей: `Shiro_Rider_Body` / `Shiro_Rider_Regalia` и `Kansai_Dragon_Body` / `Kansai_Dragon_Wings`** для ультимейта [4] «Разъединение с Драконом» на 7с, где `kansai_dragon` спавнится как отдельный юнит!)

4. **Демоны Казармы Демонов (4 шт.):**
   - `demon_akuryo.glb` — Злой Дух Акрё (в стилистике **Shadow Fiend / Nevermore из Dota 2**)
   - `demon_suuiba.glb` — Сууиба · Демон Крови (сверхбыстрый клыкастый хищник)
   - `demon_jorogumo.glb` — Дзёрогумо (**содержит меши `Jorogumo_Body`, `Jorogumo_MaidenSkirt`, `Jorogumo_SpiderParts`** для морфинга «Дева ↔ Паучиха»!)
   - `demon_ondeko.glb` — Ондэко · Танцор (маска *хання*, 5 парящих барабанов *тайко* с монами *мицудомоэ*, парные колотушки)

5. **Мифические Ёкаи и Фауна (9 шт.):**
   - `yokai_oni.glb` — Дикий алый Они с *канабо*
   - `yokai_tengu.glb` — Крылатый Дай-Тэнгу с веером *ха-утива*
   - `yokai_kitsune.glb` — Девятихвостая Кюби-но-Кицунэ с огненными сферами
   - `yokai_kappa.glb` — Речной Каппа с панцирем и сияющим блюдцем *сара*
   - `animal_amaterasu_wolf.glb` — Священная белая волчица Аматэрасу с солнечным диском
   - `animal_deer.glb` — Пятнистый олень *сика*
   - `animal_fox.glb` — Лесная лисица
   - `animal_wolf.glb` — Лесной волк
   - `animal_sheep.glb` — Овца (нейтральная фауна)

6. **Природа, ресурсы и декор долины (12 шт.):**
   - `tree_sakura.glb` — Сакура (розовая цветущая крона с мягким свечением)
   - `tree_bamboo.glb` — Бамбуковая роща
   - `tree_maple.glb` — Японский красный клён *момидзи*
   - `tree_pine.glb` — Японская кривая сосна *мацу*
   - `res_gold_mine.glb` — Золотая жила
   - `res_stone_mine.glb` — Каменная скала / каменоломня
   - `res_berry_bush.glb` — Ягодный куст
   - `prop_torii_gate.glb` — Священные врата Тории
   - `prop_drum_bridge.glb` — Арочный мостик *Тайкобаси*
   - `prop_stone_lantern.glb` — Каменный фонарь *Торо* (с излучением ночью!)
   - `prop_jizo_shrine.glb` — Статуэтка *Дзидзо* у дороги
   - `prop_chochin_stand.glb` — Стойка с бумажным фонарём *Тётин* (SSS + ночной свет!)

#### Б. Устаревшие/наследственные файлы в папке `models/` (48 шт. — НЕ переносить в ремастер)
В папке `game/public/assets/models/` также присутствуют 48 старых прототипных моделей (не используются японскими кланами, оставлены в репо ради обратной совместимости старого кода):  
- `bldg_anglo_*` (13 шт.), `bldg_byza_*` (8 шт.), `bldg_caro_*` (8 шт.), `bldg_farm.glb`, `bldg_spaceport.glb`, `bldg_war_factory.glb`, `tree_oak.glb`, `unit_alien.glb`, `unit_archer.glb`, `unit_bazooka.glb`, `unit_dreadnought.glb`, `unit_exotrooper.glb`, `unit_hero.glb`, `unit_knight.glb`, `unit_machinegunner.glb`, `unit_mortar.glb`, `unit_rifleman.glb`, `unit_spearman.glb`, `unit_starfighter.glb`, `unit_swordsman.glb`, `unit_tank.glb`, `unit_trebuchet.glb`.  
**Указание для GLM 5.4:** Эти 48 файлов полностью игнорируются при сборке Godot-проекта (исключение: только если понадобятся в отдельном режиме-пасхалке, но в основной 4K-релиз они не идут).

### 2.3. Ключевые Python-скрипты Blender 5.3 в `tools/asset_pipeline/` (готовая база для апгрейда)

- `blender_rebuild_akuryo_shadowfiend.py` — пересборка Духа Акрё в стиле Shadow Fiend
- `blender_upgrade_dragon_and_demons.py` — пересборка Дракона Кансая (`unit_hero_shiro.glb`) и демонов `demon_suuiba.glb`, `demon_jorogumo.glb`, `demon_ondeko.glb`
- `blender_upgrade_komainu_buildings.py` — каменные стражи Комайну (А-гё и Ун-гё) для `bldg_jp_tc.glb` и `bldg_jp_shrine.glb`, катанакакэ и щиты для `bldg_jp_dojo.glb`
- `blender_build_hero_shiro_v6.py`, `blender_build_hero_onijutsu_v6.py`, `blender_build_hero_dzumamoto_v6.py` — трио алтарных героев (v6)
- `blender_build_yokai_oni_tengu_v2.py`, `blender_build_yokai_kitsune_kappa_v2.py`, `blender_export_yokai.py` — мифологические ёкаи
- `blender_build_terracotta_warrior.py`, `blender_build_demon_barracks.py`, `blender_build_gate.py`
- `blender_export_era_upgrades.py` — апгрейды крестьянина по эпохам и 3 архитектурных короны/печи
- `blender_export_japan.py`, `blender_export_japan_trees.py`, `blender_export_kunitsu_pack.py`
- `verify_japan_assets.py`, `verify_all_assets.py` — автоматическая валидация GLB

### 2.4. Игровые спецификации, баланс, AI и рендер-референсы (`game/src/`)

Перед началом работы GLM 5.4 **обязан прочитать** следующие файлы из локального репозитория:
- **Данные и баланс:** `game/src/data/types.ts`, `game/src/data/units.ts`, `game/src/data/buildings.ts`, `game/src/data/civs.ts`, `game/src/data/techs.ts`
- **Симуляция и геймплей:** `game/src/sim/simulation.ts`, `game/src/sim/ai.ts`, `game/src/sim/mapGen.ts`, `game/src/sim/pathfinding.ts`, `game/src/sim/fog.ts`
- **Шейдерные и анимационные референсы:** `game/src/render/AssetManager.ts` (функция `applyOkamiMaterial` и `uPlayerColor`), `game/src/render/WorldRenderer.ts`, `game/src/render/TerrainRenderer.ts`, `game/src/render/WaterRenderer.ts`, `game/src/render/VfxSystem.ts`, `game/src/render/JapaneseBuildings.ts`, `game/src/render/MythicAndEraDecor.ts`

---

## 3. ПАЙПЛАЙН AAA-МОДЕЛИРОВАНИЯ В BLENDER 5.3 (НА ВСЕ МОЩНОСТИ)

### 3.1. Главный принцип: High-Poly Sculpt + Geometry Nodes → Retopo → 4K Bake → LOD0–LOD3

Ни одна модель для Godot 4K Remaster не должна создаваться простыми экструдами или голыми примитивами. Вся сборка в `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` строится по 5-ступенчатому промышленному конвейеру:

1. **High-Poly Sculpting & Modifiers (Высокополигональная база):**
   - Используются стеки модификаторов **`Multiresolution`**, **`Subdivision Surface`** (уровни 2–4), **`Displace`** с процедурными и растровыми картами (кора, послойная чешуя дракона, кованая сталь, складки ткани *кимоно*, сколы гранита), **`Solidify`** (толщина плащей, доспешных пластин *содэ* и *кусадзури*, крыльев), **`Bevel`** (фаски для яркого комиксного блика на краях стали и дерева), **`Mirror`** и **`Shrinkwrap`** (идеальная посадка элементов брони на анатомию тела).
   - Проходы в **`Sculpt Mode`** (либо процедурный displacement через `bmesh` + `noise` / Voxel Remesh в Python-скриптах): выраженная анатомия мышц, морщины на масках Они и Хання, зазубрины клинков, глубокие складки шёлка.

2. **Geometry Nodes (Процедурная AAA-детализация):**
   - **Крыши японских зданий (*кавара* и *иримоя*):** Вместо плоского ската с текстурой — реальная геометрия черепицы на карнизах, коньке и углах (LOD0: 3D-ряды черепиц на переднем плане и видимых скатах, инстансированные через Geometry Nodes + Realize Instances перед запеканием или как часть LOD0).
   - **Деревья (Сакура, Клён, Бамбук, Сосна):** Ветви по кривым Безье/Catmull-Rom с плавным переходом толщины + **объёмные кластеры лепестков и листвы через Geometry Nodes** (сотни ориентированных по нормали «облачных» карточек/кластеров с `Normal Edit / Data Transfer` от сферы кроны — чтобы цел-шейдинг ложился на крону как на пышное живописное облако в *Ōkami* и *Ghost of Tsushima*, без жёстких плоскостей!).
   - **Окружение и детали:** Мох, плющ и трещины на статуях Комайну и стенах *исигаки*; индивидуальные шипы, спинные гребни и перекрывающиеся пластины чешуи вдоль сплайна Дракона Кансая; дымные лоскуты и вихревые щупальца на Духе Акрё.

3. **Retopology & Clean UV Unwrapping:**
   - Высокополигональный скульпт (200k–1.5M полигонов) ретопологизируется в чистую игровую сетку LOD0 (**`Quadriflow Remesh`** для статики/скульптов или чистая анимационная петлевая топология для суставов юнитов и героев).
   - Обязательные **Edge Loops** на локтях, коленях, плечах, челюсти, крыльях и хвосте.
   - Аккуратная UV-развёртка (`Smart UV Project` с правильной упаковкой островов или UDIM для героев/замков), заполняющая ≥ 75% UV-пространства без растяжений.

4. **Запекание 4K-карт (Cycles / Bake Engine в Blender 5.3):**
   Из High-Poly на оптимизированный Low-Poly LOD0 запекаются текстуры **2048×2048** (рядовые юниты/пропсы) и **4096×4096** (Герои, Дракон, Демоны, Главные здания/Замки):
   - **`albedo` (sRGB):** Базовый цвет с ручной/процедурной художественной прокраской укиё-э (усиленная насыщенность пигмента, градиенты, декоративные узоры тканей/лака). **Альфа-канал Albedo строго используется для 0 A.D. маски цвета клана (`u_player_color`)**: `alpha = 0.0` там, где ткань/доспех красятся в цвет клана (см. `TEAM_COLORS` в `civs.ts`), `alpha = 1.0` на неизменяемых участках (кожа, металл, дерево). Для листвы с альфа-вырезом маска цвета клана отключена, альфа хранит прозрачность листвы.
   - **`normal` (Linear / Non-Color, строго формат OpenGL +Y!):** Godot использует OpenGL-нормали (`+Y` вверх). При запекании в Blender выставлять `Swizzle: +X, +Y, +Z`.
   - **`orm` (Linear, Packed RGB):** `R = Ambient Occlusion`, `G = Roughness`, `B = Metallic` — экономия 3x памяти и сэмплов в шейдере Godot!
   - **`comic_mask` (Linear, Packed RGBA):** Кастомная карта для AAA-комикс-шейдера в Godot:
     - `R` = **Curvature / Cavity** (запекается из High-Poly! Рисует острые чернильные сколы на краях и густую тушь в стыках доспеха/черепицы),
     - `G` = **Ink Weight** (усиление/ослабление толщины обводки на конкретных деталях: тоньше на лице/глазах, жирнее на броне),
     - `B` = **Hatching / Screentone Mask** (где разрешена комиксная штриховка и точки Ben-Day),
     - `A` = **Subsurface / Glow Weight** (просвет на лепестках, ушах, перепонках крыльев, бумаге фонарей).
   - **`emission` (sRGB):** Светящиеся глаза, лавовые трещины, ядра душ, солнечные сферы, окна и фонари ночью.

5. **Использование аддонов, модов и библиотек Blender 5.3:**
   - **`Rigify`:** Генерация полноценного гуманоидного/четвероногого/крылатого скелета с IK/FK контроллерами и плавным запеканием деформационных костей (`DEF-*` → экспортный скелет).
   - **`Sapling Tree Gen` / Geometry Nodes Tree Builders:** Органическая генерация искривлённых стволов сакуры, сосны, узлов бамбука и корней.
   - **PBR-библиотеки (PolyHaven / AmbientCG 4K CC0):** Загрузка/генерация бесшовных 4K-карт коры кедра, каменной кладки *исигаки*, кованого дамасского железа, шёлка, соломы татами, песка и вулканической породы как основы под стилизованный комиксный фильтр (Curvature + Posterize + Brush Noise).
   - **Motion Capture Retargeting (Mixamo / Rokoko / BVH библиотеки):** Ретаргетинг естественной пластики человеческого тела, фехтования катаной, стрельбы из лука и верховой езды с последующей доводкой таймингов (резкий *hit-stop / anticipation / follow-through* как в аниме и *Hades II*).
   - **Texture Paint / Procedural Edge-Wear Masks:** Смешение процедурной кривизны (`ShaderNodeNewGeometry -> Pointiness`) и AO-грязи для сочной ручной проработки потёртостей лака на броне и древесине.

### 3.2. Вторичная физика костей и подготовка под Godot `SpringBoneSimulator3D`

Каждый герой, элитный юнит и демон **обязан** иметь цепочки вторичных костей с единым префиксом для автоматического подхвата скриптом импорта в Godot:
- `Spring_Cloak_*` — плащи самураев, Широ, Даймё, Дзумамото
- `Spring_Sashimono_*` — заспинные клановые знамёна
- `Spring_Hair_*` — грива Онидзюцу, волосы Дзёрогумо и Синоби
- `Spring_Whisker_*` — длинные усы Дракона Кансая
- `Spring_Tail_*` — хвост Дракона, 9 хвостов Кицунэ, дымовой шлейф Акрё
- `Spring_Sleeve_*` / `Spring_Hagoromo_*` — широкие рукава и небесные ленты *хагоромо* Дзумамото
- `Spring_Tassel_*` — кисточки на копьях, ножнах и фонарях

### 3.3. LOD-система и параметры экспорта `.glb` для Godot 4.4+

Каждый ассет экспортируется из Blender 5.3 (формат **glTF 2.0 Binary `.glb`**) с **4 уровнями LOD** (либо единый файл с суффиксами мешей `_LOD0`, `_LOD1`, `_LOD2`, `_LOD3`, которые автоматически распарсит `EditorScenePostImport` в Godot):

| Уровень | Назначение | Бюджет треугольников (Герой/Босс) | Бюджет (Обычный юнит) | Бюджет (Здание) | Дистанция в Godot (`visibility_range`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **LOD0** | Крупный план, портрет, ближний бой | **45,000 – 120,000 tris** | **15,000 – 35,000 tris** | **30,000 – 90,000 tris** | `0 – 28 м` |
| **LOD1** | Стандартная RTS-камера | **20,000 – 45,000 tris** | **7,000 – 15,000 tris** | **14,000 – 35,000 tris** | `28 – 65 м` |
| **LOD2** | Общий тактический зум | **6,000 – 15,000 tris** | **2,500 – 6,000 tris** | **5,000 – 12,000 tris** | `65 – 140 м` |
| **LOD3** | Дальний горизонт (HLOD / Impostor) | **1,500 – 4,000 tris** | **600 – 1,500 tris** | **1,000 – 3,500 tris** | `140 – 350 м` |

**Обязательные настройки `bpy.ops.export_scene.gltf`:**
- `export_format='GLB'`, `export_yup=True` (Blender `-Y` вперёд → Godot `+Z` локально / инвертируется корневым вращением при импорте или ориентацией модели под `-Z` вперёд — **строго проверить единую ориентацию взгляда всех юнитов в Godot!**).
- `export_tangents=True` (обязательно для 4K Normal Maps!).
- `export_apply=True` (или запечённые модификаторы перед экспортом сохранённых скиннинг-весов!).
- `export_animation_mode='NLA_TRACKS'`, `export_nla_strips=True`, `export_nla_strips_merged_animation_name=''` (чтобы каждый клип шёл под своим точным именем!).
- Текстуры: для продакшена Godot предпочтительно выгружать внешние 4K PNG/WebP в `res://assets/textures_4k/` либо упаковывать lossless/WebP с последующим импортом в **VRAM Compressed BPTC (BC7)** внутри Godot.

### 3.4. Жёсткие стандарты качества для ключевых персонажей и зданий

1. **Дракон Кансай (`unit_hero_shiro.glb` — `Kansai_Dragon_Body` + `Kansai_Dragon_Wings` + `Shiro_Rider_*`):**
   - Настоящий древний грозный японский императорский дракон (80k–110k tris в LOD0 на пару всадник+дракон).
   - Многослойная скульптурная чешуя вдоль тела (запечённая 4K Normal + Curvature + реальный силуэт спинных гребней), раскрытая клыкастая пасть с артикулированной челюстью `Jaw`, языком и **пылающей изнутри глоткой** (`Emission` + динамический свет в Godot).
   - Массивные когтистые перепончатые крылья с **Subsurface Scattering (SSS)** и просвечивающимися кровеносными сосудами на фоне неба; ветвистые оленьи/императорские рога; длинные усы `Spring_Whisker_L/R` с физикой в полёте.
   - Всадник Широ в детальной броне *о-ёрой*, с развевающимся алым плащом (`Spring_Cloak_*`), колчаном со стрелами с перьями и асимметричным луком *юми*. При ульте `[4]` меши `Kansai_Dragon*` и `Shiro_Rider*` чисто разделяются без «дырок» в седле!

2. **Злой Дух Акрё (`demon_akuryo.glb` — стиль Shadow Fiend / Nevermore из Dota 2):**
   - 50k–70k tris в LOD0. Пылающий вулканический торс из обсидиановых пластин с **разорванной грудной клеткой**, сквозь рёбра которой пылает живое ядро похищенных душ (`Emission` + шейдер пульсации + внутренний `OmniLight3D`).
   - Гигантские зазубренные асимметричные рога, острые шипастые наплечники, когтистые длинные руки.
   - **Безногий вихрь чёрного дыма, разорванных лоскутов и тлеющих углей** вместо ног (несколько закрученных костей `Spring_Tail_*` + GPU-шлейф чёрно-багрового дыма).
   - Вальяжная хищная парящая походка Shadow Fiend и **3-фазная кинематографичная анимация вселения** с выбросом рук, нырком духа в жертву и screen-space искажением воздуха в Godot.

3. **Демоны Сууиба, Дзёрогумо, Ондэко:**
   - **Сууиба (`demon_suuiba.glb`):** Сгорбленный мускулистый хищник крови с обнажёнными сухожилиями, огромными окровавленными клыками, клинками из тёмной стали и рваными кровавыми бинтами на физике костей.
   - **Дзёрогумо (`demon_jorogumo.glb`):** Пугающе красивая бледная гейша в богатом винно-алом кимоно (`Jorogumo_MaidenSkirt`), мгновенно раскрывающая 8 бритвенных хитиновых паучьих лап, жвала и огромное ядовитое брюхо с узором черепа (`Jorogumo_SpiderParts`) при анимации `Transform` и `Eat`.
   - **Ондэко (`demon_ondeko.glb`):** Проклятый палач в оскаленной маске *хання*, окружённый **5 парящими барабанами *тайко*** с чёткими монами *мицудомоэ*, вращающимися и пульсирующими при ударах парными шипастыми колотушками (включая танец душ `DanceSpin`).

4. **Герои Онидзюцу и Дзумамото:**
   - **Онидзюцу (`unit_hero_onijutsu.glb`):** Титан пламени в обугленной обсидиановой броне *о-ёрой* с лавовыми жилами (4K Emission/Curvature), рубиновыми рогами, дикой гривой туши (`Spring_Hair_*`), пылающим двуручным *одати* и заспинным огненным нимбом. Кости `ForearmL`, `Head`, `Jaw` идеально срабатывают в анимации `CastDevour` (подъём врага левой рукой к пасти).
   - **Дзумамото (`unit_hero_dzumamoto.glb`):** Воплощение умиротворённой божественной мощи Аматэрасу: безупречный белый шёлк *коромо* с тончайшей золотой вышивкой (4K Normal ткани), левитация в позе лотоса, колышущиеся небесные ленты `Hagoromo_L/R`, резная золотая мандала `SolarHalo` и 9 сияющих солнечных сфер `OrbRing` с динамическим свечением.

5. **Архитектура, Стражи Комайну и Замки Тэнсю:**
   - **Каменные Комайну (`bldg_jp_tc.glb`, `bldg_jp_shrine.glb`):** Высечены на уровне музейной скульптуры (15k–25k tris на пару), с кудрявой каменной гривой, пастью А-гё / Ун-гё, мхом в трещинах и выветренным сине-серым гранитом.
   - **Замок Тэнсю и Пагоды (`bldg_jp_castle.glb`, `era3_pagoda_tier.glb`, `era4_tenshu_crown.glb`):** Основание из полигональной кладки *исигаки* (реальный объём камней на углах!), деревянные резные галереи, белая штукатурка *сиккуй*, тёмная черепица *кавара* с индивидуальными коньками и золотыми рыбами *сятихоко* на крыше.
   - **Храмовая символика и освещение:** Во всех фонарях *торо* и *тётин*, алтарях и кузницах *татара* встроены emitter-поверхности + ноды `OmniLight3D` (включаются автоматически с закатом).

---

## 4. ГРАФИЧЕСКИЙ КОНВЕЙЕР GODOT 4.4+ FORWARD+ — 4K КОМИКС НОВОГО ПОКОЛЕНИЯ

### 4.1. Настройки рендера проекта (`project.godot` / `Environment`)

- **Rendering Method:** `Forward+` (Vulkan 1.3 / Direct3D 12 на Windows 10/11).
- **Разрешение и сглаживание:**
  - Нативное 4K (`3840×2160`),
  - MSAA 3D: `4×` (или `2×` + **TAA** / **AMD FSR 2.2** в режиме `Ultra Quality / Quality` для 120–144 FPS),
  - Screen-Space Roughness Limiter: `Enabled`,
  - Directional Shadow Size: **`4096`**, Soft Shadow Filter: **`Soft High (PCF13)`**,
  - Positional Shadow Atlas Size: **`4096`** (для множества факелов, фонарей *тётин* и огненных заклинаний).
- **Tone Mapping & Color Grading:**
  - `Tonemap Mode`: **`AgX`** (или `ACES` с мягким плечом светлых тонов), `Exposure = 1.08`, `White = 1.1`,
  - **Custom 3D Vibrance LUT** (или `Adjustment` + `Saturation = 1.24`, `Contrast = 1.08`) — **НИКАКОЙ блёклой «серой» картинки**. Тени имеют глубокий **королевский индиго-аметистовый оттенок**, светлые зоны — сочный тёплый золотисто-персиковый тон бумаги *васи*.

### 4.2. Кастомный AAA Master Shader: `res://shaders/okami_comic_master.gdshader`

Шейдер переносит и кратно превосходит формулу `applyOkamiMaterial` из `game/src/render/AssetManager.ts`:
- **4-ступенчатый художественный Cel-Shading в функции `light()`:** не жёсткий бинарный «мультяшный» обрыв, а 4 ступени (Deep Ink Shadow → Cool Indigo Mid-Shadow → Rich Pigment Lit → Golden Rim Highlight) с искажением границы терминатора трипланарной кистью *фудэ* (`brush_noise`).
- **Детализация без мерцания на 4K:**
  - Трипланарная мировая штриховка суми-э (`38°` и `-52°`) в полутенях с автоматическим mip/distance-затуханием,
  - Сглаженные через `fwidth()` 45-градусные растровые комикс-точки **Ben-Day Halftone** (видимы на среднем и ближнем плане, полностью чисты без муара!),
  - Внутренние швы туши по запечённой `comic_mask.r` (Curvature/Cavity) — прорисовывает каждую заклёпку, чешуйку и складку одежды с ювелирной точностью!
- **Цвет клана (`u_player_color`):** Чтение `albedo.a` как маски команды (`mix(u_player_color.rgb, vec3(1.0), base_tex.a)`), чтобы каждый из 9 кланов (`TEAM_COLORS` в `civs.ts`) выглядел сочно и безошибочно.
- **Subsurface Scattering (SSS) / Translucency:** Мягкое свечение на просвет на кронах сакуры, клёна, перепонках крыльев Дракона Кансая, бумажных фонарях и коже.
- **GPU Wind Sway:** Вершинное колыхание листвы, бамбука, травы и флагов в мировых координатах.

#### Базовый эталонный код `res://shaders/okami_comic_master.gdshader`

```glsl
shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_toon;

uniform sampler2D tex_albedo : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D tex_normal : hint_normal, filter_linear_mipmap_anisotropic;
uniform sampler2D tex_orm : hint_default_white, filter_linear_mipmap_anisotropic; // R=AO, G=Rough, B=Metal
uniform sampler2D tex_comic_mask : hint_default_white, filter_linear_mipmap_anisotropic; // R=Cavity, G=Ink, B=Hatch, A=SSS
uniform sampler2D tex_emission : source_color, hint_default_black, filter_linear_mipmap_anisotropic;

uniform bool use_player_color = false;
uniform vec4 u_player_color : source_color = vec4(0.141, 0.345, 0.659, 1.0); // #2458a8
uniform vec3 shadow_tint_color : source_color = vec3(0.14, 0.12, 0.28); // Индиго-аметист в тени
uniform vec3 rim_light_color : source_color = vec3(1.0, 0.88, 0.58);   // Тёплое золото контрового света
uniform vec3 sss_color : source_color = vec3(1.0, 0.72, 0.82);

uniform float cel_softness : hint_range(0.005, 0.15) = 0.032;
uniform float brush_wobble : hint_range(0.0, 0.25) = 0.11;
uniform float hatch_strength : hint_range(0.0, 1.0) = 0.42;
uniform float halftone_strength : hint_range(0.0, 1.0) = 0.28;
uniform float cavity_ink_strength : hint_range(0.0, 1.0) = 0.75;
uniform float rim_strength : hint_range(0.0, 2.0) = 0.65;
uniform float emission_strength : hint_range(0.0, 10.0) = 2.0;
uniform float sss_strength : hint_range(0.0, 2.0) = 0.0;
uniform float hit_flash : hint_range(0.0, 1.0) = 0.0;

uniform bool wind_sway = false;
uniform float wind_amp = 0.06;

varying vec3 v_world_pos;
varying vec3 v_world_norm;

float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
}

float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
        u.y
    );
}

vec2 triplanar_uv(vec3 wp, vec3 wn) {
    vec3 w = pow(max(abs(wn), vec3(0.001)), vec3(4.0));
    w /= max(0.0001, w.x + w.y + w.z);
    return wp.zy * w.x + wp.xz * w.y + wp.xy * w.z;
}

float sumi_crosshatch(vec3 wp, vec3 wn, float dist_fade) {
    if (dist_fade <= 0.01) return 0.0;
    vec2 p = triplanar_uv(wp, wn);
    vec2 d1 = vec2(p.x * 0.78 + p.y * 0.62, -p.x * 0.62 + p.y * 0.78);
    float n = vnoise(d1 * 1.35);
    float r = abs(fract(d1.y * 2.6 + (n - 0.5) * 0.42) - 0.5) * 2.0;
    float line = (1.0 - smoothstep(0.12, 0.38, r)) * smoothstep(0.25, 0.78, vnoise(vec2(d1.x * 1.6, d1.y * 6.8)) + 0.22);
    return line * dist_fade;
}

float benday_dots(vec3 wp, vec3 wn, float dist_fade) {
    if (dist_fade <= 0.01) return 0.0;
    vec2 p = triplanar_uv(wp, wn);
    vec2 rp = vec2(p.x * 0.7071 + p.y * 0.7071, -p.x * 0.7071 + p.y * 0.7071) * 4.2;
    float fw = max(0.04, length(fwidth(rp)));
    float aa = 1.0 - smoothstep(0.22, 0.52, fw);
    float d = length(fract(rp) - 0.5);
    return (1.0 - smoothstep(0.21 - fw * 0.5, 0.21 + fw * 0.5, d)) * aa * dist_fade;
}

void vertex() {
    vec4 wp = MODEL_MATRIX * vec4(VERTEX, 1.0);
    if (wind_sway) {
        float h = max(0.0, VERTEX.y - 0.35);
        float ph = wp.x * 0.45 + wp.z * 0.35;
        float sway = sin(TIME * 2.0 + ph) * wind_amp + cos(TIME * 3.4 + ph * 1.6) * (wind_amp * 0.35);
        VERTEX.x += sway * h;
        VERTEX.z += sway * 0.6 * h;
        wp = MODEL_MATRIX * vec4(VERTEX, 1.0);
    }
    v_world_pos = wp.xyz;
    v_world_norm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
    vec4 alb = texture(tex_albedo, UV);
    vec3 orm = texture(tex_orm, UV).rgb;
    vec4 mask = texture(tex_comic_mask, UV);
    vec3 em = texture(tex_emission, UV).rgb * emission_strength;

    vec3 base_col = alb.rgb;
    if (use_player_color) {
        base_col *= mix(u_player_color.rgb, vec3(1.0), alb.a);
    }
    // Внутренние складки/сколы тушью по запечённому Cavity/Curvature
    float ink_crease = (1.0 - mask.r) * cavity_ink_strength * mask.g;
    base_col = mix(base_col, base_col * 0.18, clamp(ink_crease, 0.0, 0.85));

    ALBEDO = mix(base_col, vec3(1.0, 0.96, 0.88), hit_flash);
    NORMAL_MAP = texture(tex_normal, UV).rgb;
    AO = orm.r;
    ROUGHNESS = orm.g;
    METALLIC = orm.b;
    EMISSION = em + vec3(1.0, 0.85, 0.6) * (hit_flash * 1.4);
}

void light() {
    float ndotl = dot(NORMAL, LIGHT);
    float cam_dist = length(VERTEX);
    float detail_fade = 1.0 - smoothstep(35.0, 110.0, cam_dist);

    // Волокно кисти фуде ломает границу тени
    vec2 b_uv = triplanar_uv(v_world_pos, v_world_norm);
    float brush = (vnoise(vec2(b_uv.x * 1.2, b_uv.y * 2.8)) - 0.5) * brush_wobble;
    float lvl = ndotl * ATTENUATION + brush;

    // 4-ступенчатый художественный Cel-Ramp
    float b1 = smoothstep(-0.18 - cel_softness, -0.18 + cel_softness, lvl);
    float b2 = smoothstep(0.18 - cel_softness, 0.18 + cel_softness, lvl);
    float b3 = smoothstep(0.62 - cel_softness, 0.62 + cel_softness, lvl);

    vec3 shadow_col = mix(shadow_tint_color * 0.45, shadow_tint_color * 0.82, b1);
    vec3 lit_band = mix(shadow_col, vec3(1.04), b2);
    lit_band = mix(lit_band, vec3(1.26), b3);

    // Штриховка суми-э + Ben-Day в полутенях
    float shadow_zone = 1.0 - b2;
    float hatch = sumi_crosshatch(v_world_pos, v_world_norm, detail_fade) * hatch_strength * shadow_zone;
    float dots = benday_dots(v_world_pos, v_world_norm, detail_fade) * halftone_strength * (b1 * (1.0 - b2));
    lit_band *= (1.0 - clamp(hatch + dots * 0.55, 0.0, 0.65));

    // Просвет (SSS) на сакуре, крыльях и бумажных фонарях
    float sss = pow(clamp(dot(VIEW, -LIGHT + NORMAL * 0.45), 0.0, 1.0), 2.5) * sss_strength;

    // Чёткий комиксный золотой Rim-Light
    float fresnel = pow(1.0 - max(dot(NORMAL, VIEW), 0.0), 3.6);
    float rim_mask = smoothstep(0.45, 0.75, fresnel) * smoothstep(0.0, 0.35, ndotl * ATTENUATION + 0.25);
    vec3 rim = rim_light_color * rim_mask * rim_strength;

    DIFFUSE_LIGHT += (ALBEDO * lit_band + sss_color * sss + rim) * LIGHT_COLOR / PI;

    // Стилизованный спекуляр для стали катаны и лака о-ёрой
    vec3 h = normalize(LIGHT + VIEW);
    float spec = pow(max(dot(NORMAL, h), 0.0), mix(16.0, 96.0, 1.0 - ROUGHNESS));
    float spec_step = smoothstep(0.45, 0.52, spec) * (1.0 - ROUGHNESS) * ATTENUATION;
    SPECULAR_LIGHT += LIGHT_COLOR * spec_step * 0.55;
}
```

### 4.3. Гибридная 4K-обводка (Dual-Pass Ink Outline)

В 4K на одном только `Inverted Hull` видны швы на острых углах, а на альфа-листве появляются артефакты. Поэтому используется **двухступенчатый контур**:
1. **Screen-Space Post-Process Ink Pass (`CanvasItem` / `CompositorEffect` в Godot 4.4+):** Полноэкранный фильтр Собеля по **Depth Buffer + Normal-Roughness Buffer + Luminance** с компенсацией дистанции до камеры. В 4K даёт идеально ровную тушевую обводку толщиной 1.5–2.5 px вокруг каждого воина, ступеньки лестницы, пластины *о-ёрой* и коньков крыш!
2. **Выборочный Inverted-Hull Outline на Героях, Драконе и Демонах:** Жирный каллиграфический силуэт с переменной толщиной и анимацией дыхания цвета (золотой/алый/изумрудный контур при выделении или наведении курсора, повторяющий `HIGHLIGHT_OUTLINE_SPECS` из `AssetManager.ts`).

### 4.4. Освещение 4K, Погода, Вода и Ландшафт

- **Глобальное освещение:** **SDFGI** (дальность 4 каскада для открытой долины RTS) + локальные **VoxelGI** внутри крупных замков и святилищ для живого цветного отскока (алые врата Тории реально отбрасывают розовато-красный рефлекс на землю и доспехи!).
- **Volumetric Fog + God Rays:** Объёмный утренний туман в низинах у реки, солнечные лучи сквозь кроны сакуры и бамбука (`DirectionalLight3D` с включённым volumetric scatter).
- **Динамический цикл времени суток (Dawn / Day / Sunset / Night, цикл из `WorldRenderer.ts`):** Плавный переход с живыми тенями от `OmniLight3D` в каменных фонарях *торо*, *тётин*, факелах и огненном дыхании Дракона.
- **4K Terrain:** 5 слоёв из `game/public/assets/textures/terrain/` (`grass`, `mud`, `road`, `rock`, `sand`) перегенерируются/апскейлятся в **4096×4096** с Height-map и Parallax Occlusion Mapping (POM), сверху — **`MultiMeshInstance3D` колышущейся травы и полевых цветов** + **10 000+ падающих лепестков сакуры (`GPUParticles3D` с `CollisionShape`/Heightfield коллизией о землю и воду!)**.
- **Вода Хокусая 4K (`res://shaders/hokusai_water_4k.gdshader`):** `HINT_SCREEN_TEXTURE` для преломления речного дна, экспоненциальное поглощение глубины (прозрачная бирюза у бродов → глубокий сапфир на фарватере), пенные гребни туши у берегов, динамические круги ряби от проходящих отрядов и отражение огня/неба.
- **GPU VFX и 3D-декали (`GPUParticles3D` + `Decal`):**
  - Разлом Онидзюцу `[1]` — настоящие 3D-декали выжженных трещин с пульсирующей лавой и вылетающими углями;
  - Пожар и залпы Дракона Кансая — объёмные частицы пламени с суб-эмиттерами чёрного дыма и искр;
  - Брызги туши и золотые искры при столкновении катан и Иайдзюцу-критах;
  - 3D-декали следов на грязи/песке и воронки пепла от Одзуцу.

---

## 5. АРХИТЕКТУРА АВТОМАТИЧЕСКОГО ИМПОРТА В GODOT (`EditorScenePostImport`)

### 5.1. Структура каталогов Godot-проекта (`godot_remaster/`)

```text
godot_remaster/
├── project.godot
├── assets/
│   ├── raw_glb/                  # Сюда Blender 5.3 экспортирует свежие AAA .glb (LOD0..LOD3)
│   │   ├── units/
│   │   ├── heroes/
│   │   ├── demons/
│   │   ├── yokai_animals/
│   │   ├── buildings/
│   │   └── nature_props/
│   ├── textures_4k/              # Запечённые 2K/4K Albedo, Normal, ORM, ComicMask, Emission
│   └── scenes/                   # Готовые сгенерированные .tscn сцены (сохраняются автоимпортером)
│       ├── units/
│       ├── heroes/
│       ├── demons/
│       ├── buildings/
│       └── nature_props/
├── shaders/
│   ├── okami_comic_master.gdshader
│   ├── sobel_ink_post.gdshader
│   ├── hokusai_water_4k.gdshader
│   └── terrain_4k_pom.gdshader
├── vfx/                          # GPUParticles3D сцены (огонь дракона, сакура, разлом, вселение)
├── scripts/
│   ├── import/
│   │   ├── aaa_comic_post_import.gd
│   │   └── batch_reimport_all.gd
│   ├── sim/                      # C# / GDExtension многопоточная RTS-симуляция
│   └── render/                   # Контроллеры юнитов, зданий, камеры, воды, погоды
└── scenes/
    ├── test_arena_4k.tscn        # Тестовый полигон для проверки всех 61+ моделей, шейдеров и FPS
    └── main_battlefield.tscn
```

### 5.2. Обязательные имена нод, мешей, костей и анимаций (Контракт с `WorldRenderer.ts` и `types.ts`)

При пересборке в Blender 5.3 и автоимпорте в Godot **ЗАПРЕЩЕНО** ломать или переименовывать следующие ключевые идентификаторы, на которых завязаны геймплей и скиллы:

| Модель / Сущность | Обязательные имена нод / мешей / костей | Назначение в игровой логике |
| :--- | :--- | :--- |
| **`unit_hero_shiro.glb`** | Меши с префиксами **`Shiro_Rider`** (`Shiro_Rider_Body`, `Shiro_Rider_Regalia`) и **`Kansai_Dragon`** (`Kansai_Dragon_Body`, `Kansai_Dragon_Wings`) | Ультимейт `[4]` разделяет всадника Широ на земле и отдельного управляемого юнита `kansai_dragon` в воздухе на 7с |
| **`unit_hero_onijutsu.glb`** | Кости **`ForearmL`**, **`Head`**, **`Jaw`** | Скилл `[3] Пожирание` (`CastDevour`): захват врага левой рукой (`ForearmL`) и подъём к пасти (`Jaw`) |
| **`unit_hero_dzumamoto.glb`** | Кости **`SolarHalo`**, **`OrbRing`**, **`Hagoromo_L`**, **`Hagoromo_R`** | Вращение мандалы и 9 солнечных сфер, колыхание божественных лент |
| **`demon_jorogumo.glb`** | Меши **`Jorogumo_Body`**, **`Jorogumo_MaidenSkirt`**, **`Jorogumo_SpiderParts`** | Плавный морфинг «Девушка ↔ Паучиха» при сближении с врагом (`Transform`, `Eat`) |
| **`bldg_jp_gate.glb`** | Ноды **`GateDoor_L`**, **`GateDoor_R`** | Анимация открытия/закрытия створок ворот (`rotation.y = ±open * 1.32`) |
| **`unit_villager.glb`** | Меши **`Era1_Gear`**, **`Era2_Gear`**, **`Era3_Gear`**, **`Era4_Gear`**, **`ricehat`** и инструменты **`Tool_Axe`**, **`Tool_Pick`**, **`Tool_Hammer`**, **`Tool_Hoe`**, **`Tool_Knife`** | Смена экипировки по эпохам I–IV и переключение инструмента по типу ресурса/строительства |
| **Все юниты, герои, демоны, ёкаи** | Полный набор клипов в `AnimationPlayer`: `Idle`, `Walk`, `Run`, `Fly`, `Attack`, `Attack2`, `Chop`, `Mine`, `Farm`, `Forage`, `Butcher`, `Build`, `Carry`, `CastSlam`, `CastSummon`, `CastDevour`, `Emerge`, `Statue`, `Awaken`, `Transform`, `Eat`, `DanceSpin`, `Leap`, `Death` (соответствующие конкретному типу из `UnitAnimState`) | Машина состояний `AnimationTree` (`UNIT_ANIM_FALLBACKS`) |

### 5.3. Готовый скрипт автоимпорта: `res://scripts/import/aaa_comic_post_import.gd`

```gdscript
@tool
extends EditorScenePostImport

const MASTER_SHADER := preload("res://shaders/okami_comic_master.gdshader")

func _post_import(scene: Node) -> Object:
	var source_path := get_source_file()
	var file_name := source_path.get_file().get_basename()
	var is_unit_or_hero := file_name.begins_with("unit_") or file_name.begins_with("demon_") or file_name.begins_with("yokai_") or file_name.begins_with("animal_")
	var is_building := file_name.begins_with("bldg_") or file_name.begins_with("era")
	var is_foliage := file_name.begins_with("tree_") or file_name == "res_berry_bush"

	# 1. Рекурсивно настраиваем меши, LOD-ы, материалы и хитбоксы
	_process_node(scene, file_name, is_unit_or_hero, is_building, is_foliage)

	# 2. Автоподключение AnimationTree для анимированных моделей
	var anim_player := _find_first_typed(scene, "AnimationPlayer") as AnimationPlayer
	if anim_player != null:
		_setup_animation_tree(scene, anim_player)

	# 3. Автоматическая физика вторичных костей (плащи, знамёна, усы, хвосты)
	var skeleton := _find_first_typed(scene, "Skeleton3D") as Skeleton3D
	if skeleton != null:
		_setup_spring_bones(skeleton)

	# 4. Точный коллайдер для кликов мышью и выделения рамкой в RTS
	_ensure_pick_collider(scene, is_building)

	# 5. Автосохранение чистой .tscn сцены в res://assets/scenes/
	_save_prefab_scene(scene, source_path, file_name)
	return scene


func _process_node(node: Node, asset_name: String, is_unit: bool, is_bldg: bool, is_foliage: bool) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		var mname := mi.name
		_apply_lod_range(mi, mname)

		var is_canopy := is_foliage and _is_canopy_name(mname)
		var mat_count := mi.get_surface_override_material_count()
		if mi.mesh != null:
			mat_count = mi.mesh.get_surface_count()

		for s in range(mat_count):
			var orig_mat := mi.get_active_material(s)
			var comic_mat := ShaderMaterial.new()
			comic_mat.shader = MASTER_SHADER

			if orig_mat is BaseMaterial3D:
				var bm := orig_mat as BaseMaterial3D
				if bm.albedo_texture != null:
					comic_mat.set_shader_parameter("tex_albedo", bm.albedo_texture)
				if bm.normal_texture != null:
					comic_mat.set_shader_parameter("tex_normal", bm.normal_texture)
				if bm.emission_texture != null:
					comic_mat.set_shader_parameter("tex_emission", bm.emission_texture)

			# Автоподхват внешних запечённых 4K-карт из res://assets/textures_4k/<asset_name>/
			_bind_4k_textures_if_exist(comic_mat, asset_name)

			comic_mat.set_shader_parameter("use_player_color", (is_unit or is_bldg) and not is_canopy)
			comic_mat.set_shader_parameter("wind_sway", is_canopy)
			comic_mat.set_shader_parameter("sss_strength", 0.55 if is_canopy else (0.35 if "Wings" in mname else 0.0))
			comic_mat.set_shader_parameter("cavity_ink_strength", 0.35 if is_canopy else 0.80)
			mi.set_surface_override_material(s, comic_mat)

	for child in node.get_children():
		_process_node(child, asset_name, is_unit, is_bldg, is_foliage)


func _apply_lod_range(mi: MeshInstance3D, mname: String) -> void:
	if mname.ends_with("_LOD0"):
		mi.visibility_range_begin = 0.0
		mi.visibility_range_end = 28.0
		mi.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
	elif mname.ends_with("_LOD1"):
		mi.visibility_range_begin = 28.0
		mi.visibility_range_end = 65.0
	elif mname.ends_with("_LOD2"):
		mi.visibility_range_begin = 65.0
		mi.visibility_range_end = 140.0
	elif mname.ends_with("_LOD3"):
		mi.visibility_range_begin = 140.0
		mi.visibility_range_end = 360.0


func _bind_4k_textures_if_exist(mat: ShaderMaterial, asset_name: String) -> void:
	var dir_path := "res://assets/textures_4k/%s/" % asset_name
	var map_defs := {
		"tex_albedo": "albedo.png",
		"tex_normal": "normal.png",
		"tex_orm": "orm.png",
		"tex_comic_mask": "comic_mask.png",
		"tex_emission": "emission.png",
	}
	for param in map_defs.keys():
		var full_path := dir_path + map_defs[param]
		if ResourceLoader.exists(full_path):
			mat.set_shader_parameter(param, load(full_path))


func _setup_animation_tree(root: Node, anim_player: AnimationPlayer) -> void:
	var tree := AnimationTree.new()
	tree.name = "AnimationTree"
	root.add_child(tree)
	tree.owner = root
	tree.anim_player = tree.get_path_to(anim_player)

	var sm := AnimationNodeStateMachine.new()
	for anim_name in anim_player.get_animation_list():
		if anim_name == "RESET":
			continue
		var node := AnimationNodeAnimation.new()
		node.animation = anim_name
		sm.add_node(anim_name, node)

	if sm.has_node("Idle"):
		var start_tr := AnimationNodeStateMachineTransition.new()
		start_tr.advance_mode = AnimationNodeStateMachineTransition.ADVANCE_MODE_AUTO
		sm.add_transition("Start", "Idle", start_tr)

	tree.tree_root = sm
	tree.active = true


func _setup_spring_bones(skeleton: Skeleton3D) -> void:
	# В Godot 4.4+ SpringBoneSimulator3D крепится к Skeleton3D для цепочек Spring_*
	var spring_roots: Array[String] = []
	for i in range(skeleton.get_bone_count()):
		var bname := skeleton.get_bone_name(i)
		if bname.begins_with("Spring_") and bname.ends_with("_01"):
			spring_roots.append(bname)
	if spring_roots.is_empty():
		return

	var sim := SpringBoneSimulator3D.new()
	sim.name = "SecondaryClothPhysics"
	skeleton.add_child(sim)
	sim.owner = skeleton.owner
	sim.setting_count = spring_roots.size()
	for idx in range(spring_roots.size()):
		var root_bone := spring_roots[idx]
		var end_bone := _find_chain_leaf(skeleton, root_bone)
		sim.set_root_bone_name(idx, root_bone)
		sim.set_end_bone_name(idx, end_bone)
		sim.set_stiffness(idx, 1.4)
		sim.set_drag(idx, 0.25)
		sim.set_gravity(idx, 0.35)


func _find_chain_leaf(skeleton: Skeleton3D, root_name: String) -> String:
	var idx := skeleton.find_bone(root_name)
	while idx != -1:
		var children := skeleton.get_bone_children(idx)
		if children.is_empty():
			return skeleton.get_bone_name(idx)
		idx = children[0]
	return root_name


func _ensure_pick_collider(root: Node, is_building: bool) -> void:
	var body := StaticBody3D.new()
	body.name = "PickCollider"
	body.collision_layer = 2 # Слой выделения RTS
	body.collision_mask = 0
	var col := CollisionShape3D.new()
	col.name = "Shape"
	if is_building:
		var box := BoxShape3D.new()
		box.size = Vector3(4.0, 4.5, 4.0)
		col.shape = box
		col.position.y = 2.25
	else:
		var cap := CapsuleShape3D.new()
		cap.radius = 0.55
		cap.height = 2.0
		col.shape = cap
		col.position.y = 1.0
	body.add_child(col)
	root.add_child(body)
	body.owner = root
	col.owner = root


func _is_canopy_name(mname: String) -> bool:
	var l := mname.to_lower()
	for kw in ["leaf", "leaves", "foliage", "canopy", "blossom", "petal", "crown", "needle", "bamboo_leaf"]:
		if l.contains(kw):
			return true
	return false


func _find_first_typed(node: Node, type_name: String) -> Node:
	if node.get_class() == type_name:
		return node
	for c in node.get_children():
		var res := _find_first_typed(c, type_name)
		if res != null:
			return res
	return null


func _save_prefab_scene(scene: Node, source_path: String, file_name: String) -> void:
	var sub := "units"
	if file_name.begins_with("unit_hero_"):
		sub = "heroes"
	elif file_name.begins_with("demon_"):
		sub = "demons"
	elif file_name.begins_with("bldg_") or file_name.begins_with("era"):
		sub = "buildings"
	elif file_name.begins_with("tree_") or file_name.begins_with("res_") or file_name.begins_with("prop_") or file_name.begins_with("yokai_") or file_name.begins_with("animal_"):
		sub = "nature_props"

	var out_dir := "res://assets/scenes/%s" % sub
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(out_dir))
	var packed := PackedScene.new()
	if packed.pack(scene) == OK:
		ResourceSaver.save(packed, "%s/%s.tscn" % [out_dir, file_name])
```

### 5.4. Привязка автоимпорта по умолчанию (массовый прогон из CLI Zcode)

Чтобы не назначать скрипт вручную на все 61+ `.glb`, GLM 5.4 записывает в `project.godot`:
```ini
[importer_defaults]
scene={
"import_script/path": "res://scripts/import/aaa_comic_post_import.gd",
"meshes/ensure_tangents": true,
"meshes/light_baking": 2,
"animation/import": true,
"animation/fps": 30
}
```
И запускает пакетную пересборку/импорт одной CLI-командой Godot:
```powershell
godot --headless --path "C:\Users\tagir\OneDrive\Desktop\AOE-like strategy game\godot_remaster" --import
```

---

## 6. ОПТИМИЗАЦИЯ ПОД 4K 60–144 FPS БЕЗ ФРИЗОВ

### 6.1. Жёсткий бюджет кадра (4K @ RTX 3070 / 4060 / 4070+)

- **Цель 60 FPS (4K Native / High):** полный кадр **≤ 16.6 мс** (GPU Render ≤ 11.0 мс, RTS Sim + Animation + Physics ≤ 4.5 мс).
- **Цель 120 FPS (4K FSR Quality / RTX 4070+ Ultra):** полный кадр **≤ 8.3 мс**.
- **Draw Calls в кадре:** **≤ 1,200** даже при баталиях 400+ юнитов и густом лесу.

### 6.2. Пять обязательных столпов оптимизации

1. **`MultiMeshInstance3D` для всей статики и массовых пропсов:**
   - Леса сакуры, бамбука, клёна, сосны, золотые жилы, камни, кусты, трава, рисовые ростки, а также летящие стрелы и сюрикэны рендерятся **строго через `MultiMeshInstance3D` с по-чанковым пространственным разбиением (chunked culling)** и `INSTANCE_CUSTOM` для индивидуального оттенка и фазы ветра.
2. **LOD + HLOD + `OccluderInstance3D`:**
   - Все 4 LOD-уровня (`visibility_range_begin/end`) переключаются с плавным dithering-переходом,
   - Крупные замки *Тэнсю*, скалы и крепостные стены несут упрощённый `OccluderInstance3D` (`BoxOccluder3D` / `PolygonOccluder3D`), отсекающий скрытые здания и юнитов за крепостями и холмами.
3. **Shader Pre-warming (Ноль статтеров в бою!):**
   - В сцене загрузки карты (`loading_warmup.tscn`) невидимая камера за 1–2 секунды прогоняет в кадре все варианты `okami_comic_master.gdshader`, `hokusai_water_4k.gdshader`, `sobel_ink_post.gdshader` и все типы `GPUParticles3D` (огонь, молния, сакура, разлом), чтобы Vulkan/D3D12 PSO-кэш прогрелся **до начала матча**.
4. **Многопоточная RTS-симуляция (C# / GDExtension):**
   - Логика до 1000+ юнитов, **Flow-Field A* поиск пути**, проверка столкновений и видимости (Fog of War) работают в **выделенном `WorkerThreadPool` / C# Task** на фиксированном тике **20–30 Гц**, передавая в главный рендер-поток интерполированные `Transform3D` батчи (а не вызывая тысячи `GDScript` нод каждый кадр).
   - Сетевой мультиплеер (если переносится) — поверх **ENet / SteamNetworkingSockets** с дельта-снимками или детерминированным lockstep.
5. **Четыре пресета графики в Настройках игры:**

| Пресет | Разрешение / Апскейл | Тени | GI и Пост-обработка | Плотность частиц и травы | Целевой ПК |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Low (iGPU / Ноутбуки)** | 1080p, FSR 2.2 Balanced | 2048px, 2 каскада | Baked/Simple Ambient, Sobel Off (только Hull) | 25% травы, 500 лепестков | GTX 1650 / Radeon 680M (60 FPS) |
| **Medium (1440p)** | 1440p Native / FSR Quality | 2048px, 4 каскада | SSIL Low, Sobel 1-pass | 50% травы, 2,500 лепестков | RTX 3060 (60–90 FPS) |
| **High (4K 60 FPS)** | 4K FSR Quality или Native | **4096px, 4 каскада** | **SDFGI**, Volumetric Fog, Full Sobel Ink | 85% травы, 6,000 лепестков | RTX 3070 / 4060 Ti (60+ FPS) |
| **Ultra 4K Masterpiece** | **Нативное 4K (3840×2160) + MSAA 4×** | **4096px Soft High** | **SDFGI + VoxelGI + God Rays + Full Dual-Pass Ink + Hokusai Refraction** | **100% травы, 10,000+ лепестков с физикой** | RTX 4070 / 4080 / 4090 (60–144 FPS) |

---

## 7. ПОШАГОВЫЙ ПЛАН РАБОТЫ И ЧЕКЛИСТ ПРИЁМКИ (DEFINITION OF DONE ДЛЯ GLM 5.4)

### Этап 0. Аудит ПК, репозитория и среды (День 1)
- [ ] Проверить доступность `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe --version`, `git pull` из `https://github.com/tagiriskaliev18-hash/AGEOFEMPIRES`, наличие Godot 4.4+ (.NET / Standard) и Vulkan SDK/GPU-драйвера.
- [ ] Прочитать спецификации из `game/src/data/` (`units.ts`, `buildings.ts`, `civs.ts`, `techs.ts`, `types.ts`) и `game/src/render/AssetManager.ts`, `WorldRenderer.ts`.
- [ ] Создать чистый проект `godot_remaster/` со структурой папок из Раздела 5.1 и прописать `Forward+`, `4096px` тени, `AgX`.

### Этап 1. Мастер-шейдер 4K Комикс и Тестовая Арена (`test_arena_4k.tscn`)
- [ ] Реализовать и скомпилировать без единой ошибки/ворнинга шейдеры: `okami_comic_master.gdshader`, `sobel_ink_post.gdshader`, `hokusai_water_4k.gdshader`, `terrain_4k_pom.gdshader`.
- [ ] Собрать `test_arena_4k.tscn`: участок 4K-ландшафта, река с водой Хокусая, святилище с фонарями, смена Dawn/Day/Sunset/Night, `SDFGI` + `VolumetricFog`, камера с RTS-зумом от земли до неба.
- [ ] Написать и проверить `aaa_comic_post_import.gd` (тест импорта с автонастройкой LOD, материалов, коллизий, `AnimationTree` и `SpringBoneSimulator3D`).

### Этап 2. Blender 5.3 AAA-ремастер Героев, Дракона и 4 Демонов (Главные звёзды игры!)
- [ ] Пересобрать в Blender 5.3 с High-Poly скульптингом, 4K запеканием (`Albedo+TeamMask`, `Normal OpenGL`, `ORM`, `ComicMask`, `Emission`) и `Spring_*` костями:
  1. `unit_hero_shiro.glb` (Широ + Древний Дракон Кансай, 80k–110k tris LOD0, разделяемые меши `Shiro_Rider*` и `Kansai_Dragon*`),
  2. `demon_akuryo.glb` (Дух Акрё в стиле Shadow Fiend с пылающей грудной клеткой и вихрем дыма),
  3. `unit_hero_onijutsu.glb` (с рабочими костями `ForearmL`, `Head`, `Jaw` под `CastDevour`),
  4. `unit_hero_dzumamoto.glb` (с `SolarHalo`, `OrbRing`, `Hagoromo_L/R`),
  5. `demon_suuiba.glb`, `demon_jorogumo.glb` (`Jorogumo_Body`, `Jorogumo_MaidenSkirt`, `Jorogumo_SpiderParts`), `demon_ondeko.glb` (5 парящих *тайко* с монами *мицудомоэ*).
- [ ] Прогнать всех 7 героев/демонов в `test_arena_4k.tscn` — визуальная проверка всех клипов анимаций, физики плащей/усов/дыма и 4K-обводки.

### Этап 3. AAA-ремастер всех 18 Зданий, 11+5 Юнитов, 9 Ёкаев/Животных и 12 Природы/Декора
- [ ] Пересобрать 18 японских зданий + 4 апгрейда эпох (`bldg_jp_*`, `era3_pagoda_tier`, `era4_tenshu_crown`, `era_forge_tatara`, `bldg_scaffolding`) с 3D-черепицей *кавара*, исигаки, статуями Комайну 20k+ tris и дверями `GateDoor_L/R`.
- [ ] Пересобрать 11 базовых юнитов + **5 новых уникальных моделей кланов** (`oda_tanegashima`, `takeda_akazonae`, `tokugawa_hatamoto`, `iga_jonin`, `uesugi_yamabushi`), сохранив `Era1_Gear`..`Era4_Gear` и `Tool_*` на крестьянине.
- [ ] Пересобрать 4 ёкаев, 5 животных, 4 вида деревьев (через Geometry Nodes с нормалями кроны под Cel-Shading), 3 вида ресурсов и 5 декоративных построек долины.
- [ ] Выполнить пакетный `godot --headless --import` без ошибок, убедиться в генерации всех 66 `.tscn` префабов с LOD0–LOD3.

### Этап 4. 4K Окружение, GPU VFX, Интерфейс с 146 иконками и Игровые Системы
- [ ] Перенести генератор карт (`mapGen.ts` → C#/GDScript), подключить 4K-слои ландшафта, `MultiMeshInstance3D` леса/травы, 10 000+ падающих лепестков сакуры и 3D-декали.
- [ ] Реализовать GPU-эффекты (`GPUParticles3D`) для всех скиллов: Небесная Кисть (Цветение, Молния, Вихрь Ками), Огненный Разлом, Пожирание, Призыв Солнца, Пламя Кансая, Вселение Акрё, Проклятый Танец Ондэко, залпы Одзуцу.
- [ ] Подключить 146 существующих PNG-иконок из `game/public/assets/icons/` в 4K UI-интерфейс в стиле свитков укиё-э и туши.

### Этап 5. Профилирование 4K 60+ FPS и финальная сборка `.exe`
- [ ] Провести стресс-тест: 4 клана на карте, **400+ активных юнитов, 40+ зданий, Дракон в воздухе, ночная фаза с тенями и сакурой** в нативном **4K (3840×2160)**.
- [ ] Убедиться через встроенный **Godot Profiler / Visual Profiler / RenderDoc**:
  - Нет фризов компиляции шейдеров (Shader Pre-warming отработал на загрузке),
  - GPU Frame Time ≤ 16.0 мс (60+ FPS на High/Ultra 4K),
  - Видеопамять (VRAM) ≤ 6.5 ГБ (благодаря BPTC/BC7 и LOD-ам).
- [ ] Собрать автономный релизный **`KamisOfSengoku_4K.exe`** (Windows x64) через `godot --headless --export-release "Windows Desktop"` и провести финальный прогон запуска `.exe` без редактора.
