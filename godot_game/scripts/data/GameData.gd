class_name GameData
extends RefCounted

const WORLD_SIZE: float = 252.0
const HALF_WORLD: float = 126.0
const MAX_DAIMYO: int = 3
const MAX_POP_CAP: int = 120
const TEAM_EDOIA: int = 5
const TEAM_SHUMON: int = 6
const TEAM_QUEST: int = 7

const AGES: Dictionary = {
	1: {
		"name": "Эпоха Яёй",
		"roman": "I",
		"kanji": "弥生",
		"cost": {},
		"time": 0.0,
	},
	2: {
		"name": "Эпоха Хэйан",
		"roman": "II",
		"kanji": "平安",
		"cost": {"food": 400, "gold": 120},
		"time": 28.0,
	},
	3: {
		"name": "Эпоха Камакура",
		"roman": "III",
		"kanji": "鎌倉",
		"cost": {"food": 700, "gold": 350, "stone": 120},
		"time": 36.0,
	},
	4: {
		"name": "Эпоха Сэнгоку",
		"roman": "IV",
		"kanji": "戦国",
		"cost": {"food": 1000, "gold": 700, "stone": 250},
		"time": 42.0,
	},
}

const CIVS: Dictionary = {
	"oda": {
		"id": "oda",
		"name": "Клан Ода",
		"subtitle": "Порох и дисциплина",
		"unique_unit": "oda_tanegashima",
		"bonus": "Стрелки +15% скорости стрельбы, доступ к Залповому стрелку Ода",
	},
	"takeda": {
		"id": "takeda",
		"name": "Клан Такэда",
		"subtitle": "Ярость кавалерии",
		"unique_unit": "takeda_akazonae",
		"bonus": "Кавалерия +15% скорости и +20% HP, доступ к Алым всадникам Акадзонаэ",
	},
	"tokugawa": {
		"id": "tokugawa",
		"name": "Клан Токугава",
		"subtitle": "Железный бастион",
		"unique_unit": "tokugawa_hatamoto",
		"bonus": "Постройки +25% HP, пехота +1 броня, доступ к Стражам Хатамото",
	},
	"iga": {
		"id": "iga",
		"name": "Клан Ига",
		"subtitle": "Мастера тени",
		"unique_unit": "iga_jonin",
		"bonus": "Синоби дешевле и быстрее, доступ к Дзёнинам Ига",
	},
	"uesugi": {
		"id": "uesugi",
		"name": "Клан Уэсуги",
		"subtitle": "Дух Бисямонтэна",
		"unique_unit": "uesugi_yamabushi",
		"bonus": "Святилища дают +40% Духа и лечения, доступ к Оммёдзи Ямабуси",
	},
}

const CIV_ORDER: Array[String] = ["oda", "takeda", "tokugawa", "iga", "uesugi"]

const TEAM_COLORS: Dictionary = {
	0: {"name": "Индиго", "color": Color("#2458a8"), "accent": Color("#6ba0eb")},
	1: {"name": "Алый", "color": Color("#c93126"), "accent": Color("#f07167")},
	2: {"name": "Нефрит", "color": Color("#1d9458"), "accent": Color("#59e09b")},
	3: {"name": "Золото", "color": Color("#cf8f14"), "accent": Color("#ffd25a")},
	4: {"name": "Аметист", "color": Color("#7e38c9"), "accent": Color("#c28aff")},
	5: {"name": "Эдуя (Суньмо)", "color": Color("#18b8a8"), "accent": Color("#7df7eb")},
	6: {"name": "Шумоны", "color": Color("#8b4a18"), "accent": Color("#e09848")},
	7: {"name": "Самурай", "color": Color("#d4b46a"), "accent": Color("#fff0c2")},
}

const BUILDINGS: Dictionary = {
	"town_center": {
		"name": "Главная усадьба",
		"desc": "Сердце клана: принимает ресурсы, обучает крестьян, переходит в эпохи и даёт +5 населения.",
		"hp": 2400, "melee_armor": 3, "pierce_armor": 6, "radius": 4.2,
		"cost": {"wood": 275, "stone": 100}, "build_time": 42.0, "age_req": 1,
		"pop_provide": 5, "attack": 8, "range": 14.0, "attack_rate": 1.8,
		"dropoff": ["wood", "food", "gold", "stone"],
		"trains": ["villager"],
		"model": "res://assets/models/bldg_jp_tc.glb",
		"icon": "res://assets/icons/bldg_jp_tc.png",
		"scale": 1.15, "los": 22.0, "spirit_rate": 0.6,
	},
	"house": {
		"name": "Дом минка",
		"desc": "Жилой дом, увеличивает лимит населения на +5.",
		"hp": 550, "melee_armor": 0, "pierce_armor": 7, "radius": 2.1,
		"cost": {"wood": 25}, "build_time": 12.0, "age_req": 1,
		"pop_provide": 5, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": [],
		"model": "res://assets/models/bldg_jp_house.glb",
		"icon": "res://assets/icons/bldg_jp_house.png",
		"scale": 1.0, "los": 11.0, "spirit_rate": 0.0,
	},
	"mill": {
		"name": "Рисовый амбар",
		"desc": "Пункт приёма пищи рядом с ягодами и полями.",
		"hp": 600, "melee_armor": 0, "pierce_armor": 7, "radius": 2.2,
		"cost": {"wood": 100}, "build_time": 16.0, "age_req": 1,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": ["food"], "trains": [],
		"model": "res://assets/models/bldg_jp_mill.glb",
		"icon": "res://assets/icons/bldg_jp_mill.png",
		"scale": 1.0, "los": 12.0, "spirit_rate": 0.0,
	},
	"lumber_camp": {
		"name": "Лесопилка",
		"desc": "Пункт приёма древесины у самой рощи.",
		"hp": 600, "melee_armor": 0, "pierce_armor": 7, "radius": 2.2,
		"cost": {"wood": 100}, "build_time": 16.0, "age_req": 1,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": ["wood"], "trains": [],
		"model": "res://assets/models/bldg_jp_lumber.glb",
		"icon": "res://assets/icons/bldg_jp_lumber.png",
		"scale": 1.0, "los": 12.0, "spirit_rate": 0.0,
	},
	"mining_camp": {
		"name": "Лагерь рудокопов",
		"desc": "Пункт приёма золота и камня у жил.",
		"hp": 600, "melee_armor": 0, "pierce_armor": 7, "radius": 2.2,
		"cost": {"wood": 100}, "build_time": 16.0, "age_req": 1,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": ["gold", "stone"], "trains": [],
		"model": "res://assets/models/bldg_jp_mining.glb",
		"icon": "res://assets/icons/bldg_jp_mining.png",
		"scale": 1.0, "los": 12.0, "spirit_rate": 0.0,
	},
	"farm": {
		"name": "Рисовое поле",
		"desc": "Источник пищи (+280 риса) рядом с деревней.",
		"hp": 400, "melee_armor": 0, "pierce_armor": 0, "radius": 2.3,
		"cost": {"wood": 60}, "build_time": 10.0, "age_req": 1,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": [], "is_farm": true, "farm_food": 280,
		"model": "res://assets/models/bldg_jp_farm.glb",
		"icon": "res://assets/icons/bldg_jp_farm.png",
		"scale": 1.0, "los": 7.0, "spirit_rate": 0.0,
	},
	"dojo": {
		"name": "Додзё",
		"desc": "Обучает асигару, самураев, синоби и уникальную пехоту клана.",
		"hp": 1250, "melee_armor": 1, "pierce_armor": 8, "radius": 3.0,
		"cost": {"wood": 175}, "build_time": 24.0, "age_req": 1,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": ["ashigaru", "samurai", "shinobi", "tokugawa_hatamoto", "iga_jonin"],
		"model": "res://assets/models/bldg_jp_dojo.glb",
		"icon": "res://assets/icons/bldg_jp_dojo.png",
		"scale": 1.05, "los": 15.0, "spirit_rate": 0.0,
	},
	"archery": {
		"name": "Стрельбище Кюдзё",
		"desc": "Обучает лучников юми, стрелков тэппо и гвардию Ода.",
		"hp": 1200, "melee_armor": 1, "pierce_armor": 8, "radius": 3.0,
		"cost": {"wood": 175}, "build_time": 24.0, "age_req": 2,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": ["yumi", "teppo", "oda_tanegashima"],
		"model": "res://assets/models/bldg_jp_archery.glb",
		"icon": "res://assets/icons/bldg_jp_archery.png",
		"scale": 1.05, "los": 15.0, "spirit_rate": 0.0,
	},
	"stable": {
		"name": "Конюшня Умая",
		"desc": "Готовит конных самураев и Алых всадников Такэда.",
		"hp": 1250, "melee_armor": 1, "pierce_armor": 8, "radius": 3.1,
		"cost": {"wood": 175}, "build_time": 25.0, "age_req": 2,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": ["cavalry", "takeda_akazonae"],
		"model": "res://assets/models/bldg_jp_stable.glb",
		"icon": "res://assets/icons/bldg_jp_stable.png",
		"scale": 1.05, "los": 15.0, "spirit_rate": 0.0,
	},
	"forge": {
		"name": "Кузница Кадзия",
		"desc": "Усиливает оружие и доспехи клана (+2 к атаке и +1 к броне).",
		"hp": 1100, "melee_armor": 1, "pierce_armor": 8, "radius": 2.8,
		"cost": {"wood": 150}, "build_time": 22.0, "age_req": 2,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": [],
		"model": "res://assets/models/bldg_jp_forge.glb",
		"icon": "res://assets/icons/bldg_jp_forge.png",
		"scale": 1.05, "los": 13.0, "spirit_rate": 0.0,
	},
	"shrine": {
		"name": "Святилище Дзиндзя",
		"desc": "Накапливает Дух для Небесной Кисти, лечит союзников и обучает монахов.",
		"hp": 1350, "melee_armor": 2, "pierce_armor": 8, "radius": 3.1,
		"cost": {"wood": 160, "gold": 90}, "build_time": 26.0, "age_req": 2,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": ["sohei", "uesugi_yamabushi"],
		"model": "res://assets/models/bldg_jp_shrine.glb",
		"icon": "res://assets/icons/bldg_jp_shrine.png",
		"scale": 1.08, "los": 17.0, "spirit_rate": 1.4, "heal_radius": 11.0, "heal_rate": 3.2,
	},
	"market": {
		"name": "Рынок Итиба",
		"desc": "Даёт пассивный приток золота от торговых караванов (+2.5 золота/сек).",
		"hp": 1100, "melee_armor": 1, "pierce_armor": 8, "radius": 3.2,
		"cost": {"wood": 175}, "build_time": 24.0, "age_req": 2,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": [],
		"model": "res://assets/models/bldg_jp_market.glb",
		"icon": "res://assets/icons/bldg_jp_market.png",
		"scale": 1.05, "los": 14.0, "spirit_rate": 0.0, "gold_rate": 2.5,
	},
	"watch_tower": {
		"name": "Дозорная ягура",
		"desc": "Оборонительная башня, обстреливающая врагов на дальних подступах.",
		"hp": 1100, "melee_armor": 2, "pierce_armor": 8, "radius": 1.8,
		"cost": {"wood": 25, "stone": 125}, "build_time": 22.0, "age_req": 2,
		"pop_provide": 0, "attack": 11, "range": 18.0, "attack_rate": 1.6,
		"dropoff": [], "trains": [],
		"model": "res://assets/models/bldg_jp_tower.glb",
		"icon": "res://assets/icons/bldg_jp_tower.png",
		"scale": 1.1, "los": 24.0, "spirit_rate": 0.0,
	},
	"wall": {
		"name": "Стена Исигаки",
		"desc": "Каменная кладка исигаки. Вращение клавишами Q / E при строительстве.",
		"hp": 1900, "melee_armor": 4, "pierce_armor": 10, "radius": 1.5,
		"cost": {"stone": 10}, "build_time": 7.0, "age_req": 2,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": [], "is_wall": true,
		"model": "res://assets/models/bldg_jp_wall.glb",
		"icon": "res://assets/icons/bldg_jp_wall.png",
		"scale": 1.05, "los": 9.0, "spirit_rate": 0.0,
	},
	"castle": {
		"name": "Замок Сёгуна",
		"desc": "Мощная крепость (+20 нас.). Обучает Даймё (макс. 3), орудия Одзуцу и элиту клана.",
		"hp": 5000, "melee_armor": 8, "pierce_armor": 11, "radius": 4.6,
		"cost": {"stone": 650}, "build_time": 55.0, "age_req": 3,
		"pop_provide": 20, "attack": 16, "range": 20.0, "attack_rate": 1.35,
		"dropoff": [],
		"trains": ["daimyo", "ozutsu", "oda_tanegashima", "takeda_akazonae", "tokugawa_hatamoto", "iga_jonin", "uesugi_yamabushi"],
		"model": "res://assets/models/bldg_jp_castle.glb",
		"icon": "res://assets/icons/bldg_jp_castle.png",
		"scale": 1.2, "los": 26.0, "spirit_rate": 0.5,
	},
	"hero_altar": {
		"name": "Алтарь Героев",
		"desc": "Призыв легендарного Героя (макс. 1 на клан): Демон Онидзюцу, Монах Дзумамото или Широ на драконе Кансае.",
		"hp": 1850, "melee_armor": 4, "pierce_armor": 9, "radius": 3.3,
		"cost": {"wood": 180, "gold": 80, "stone": 120}, "build_time": 26.0, "age_req": 2,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": ["hero_onijutsu", "hero_dzumamoto", "hero_shiro"],
		"model": "res://assets/models/bldg_jp_hero_altar.glb",
		"icon": "res://assets/icons/bldg_jp_hero_altar.png",
		"scale": 1.15, "los": 18.0, "spirit_rate": 1.0, "heal_radius": 9.0, "heal_rate": 2.5,
	},
	"demon_barracks": {
		"name": "Казарма Демонов",
		"desc": "Тёмное капище Преисподней (требуется 200+ шкалы Демона Они!). Обучает демонов Они, Тэнгу и Каппа. Каждый призванный демон усиливает шкалу Они!",
		"hp": 1650, "melee_armor": 3, "pierce_armor": 8, "radius": 3.2,
		"cost": {"wood": 150, "gold": 140, "stone": 100}, "build_time": 24.0, "age_req": 1,
		"oni_req": 200,
		"pop_provide": 0, "attack": 0, "range": 0.0, "attack_rate": 0.0,
		"dropoff": [], "trains": ["demon_kappa", "demon_tengu", "demon_oni"],
		"model": "res://assets/models/era_forge_tatara.glb",
		"icon": "res://assets/icons/unit_hero_onijutsu.png",
		"scale": 1.35, "los": 16.0, "spirit_rate": 0.0,
	},
}

const BUILD_ORDER: Array[String] = [
	"house", "lumber_camp", "mill", "mining_camp", "farm",
	"dojo", "archery", "stable", "forge", "shrine",
	"hero_altar", "demon_barracks", "watch_tower", "wall", "market", "castle", "town_center"
]

const UNITS: Dictionary = {
	"villager": {
		"name": "Крестьянин", "hp": 35, "attack": 4, "melee_armor": 0, "pierce_armor": 0,
		"range": 1.2, "attack_rate": 1.8, "hit_timing": 0.45, "speed": 4.0, "los": 14.0,
		"cost": {"food": 50}, "train_time": 11.0, "age_req": 1, "pop": 1,
		"classes": ["villager"], "bonus_vs": {}, "can_gather": true, "can_build": true,
		"model": "res://assets/models/unit_villager.glb", "icon": "res://assets/icons/unit_villager.png",
		"scale": 1.05, "radius": 0.5,
	},
	"ashigaru": {
		"name": "Асигару", "hp": 72, "attack": 7, "melee_armor": 0, "pierce_armor": 1,
		"range": 1.6, "attack_rate": 1.65, "hit_timing": 0.4, "speed": 4.3, "los": 15.0,
		"cost": {"wood": 25, "food": 35}, "train_time": 10.0, "age_req": 1, "pop": 1,
		"classes": ["infantry"], "bonus_vs": {"cavalry": 16},
		"model": "res://assets/models/unit_ashigaru.glb", "icon": "res://assets/icons/unit_ashigaru.png",
		"scale": 1.08, "radius": 0.52,
	},
	"samurai": {
		"name": "Самурай", "hp": 110, "attack": 13, "melee_armor": 2, "pierce_armor": 2,
		"range": 1.4, "attack_rate": 1.4, "hit_timing": 0.38, "speed": 4.2, "los": 16.0,
		"cost": {"food": 65, "gold": 35}, "train_time": 14.0, "age_req": 2, "pop": 1,
		"classes": ["infantry"], "bonus_vs": {"building": 4, "infantry": 3},
		"model": "res://assets/models/unit_samurai.glb", "icon": "res://assets/icons/unit_samurai.png",
		"scale": 1.12, "radius": 0.54,
	},
	"yumi": {
		"name": "Лучник Юми", "hp": 48, "attack": 7, "melee_armor": 0, "pierce_armor": 0,
		"range": 13.0, "attack_rate": 1.55, "hit_timing": 0.45, "speed": 4.0, "los": 18.0,
		"cost": {"wood": 30, "gold": 40}, "train_time": 13.0, "age_req": 2, "pop": 1,
		"classes": ["archer"], "bonus_vs": {"infantry": 3, "monk": 3},
		"proj": "arrow", "proj_speed": 28.0,
		"model": "res://assets/models/unit_yumi.glb", "icon": "res://assets/icons/unit_yumi.png",
		"scale": 1.05, "radius": 0.48,
	},
	"cavalry": {
		"name": "Конный самурай", "hp": 145, "attack": 13, "melee_armor": 2, "pierce_armor": 2,
		"range": 1.6, "attack_rate": 1.55, "hit_timing": 0.42, "speed": 6.1, "los": 17.0,
		"cost": {"food": 65, "gold": 70}, "train_time": 16.0, "age_req": 2, "pop": 1,
		"classes": ["cavalry"], "bonus_vs": {"archer": 6, "siege": 8},
		"model": "res://assets/models/unit_cavalry.glb", "icon": "res://assets/icons/unit_cavalry.png",
		"scale": 1.25, "radius": 0.78,
	},
	"shinobi": {
		"name": "Синоби", "hp": 80, "attack": 11, "melee_armor": 1, "pierce_armor": 1,
		"range": 7.2, "attack_rate": 1.2, "hit_timing": 0.35, "speed": 5.5, "los": 22.0,
		"cost": {"food": 50, "gold": 65}, "train_time": 15.0, "age_req": 3, "pop": 1,
		"classes": ["infantry"], "bonus_vs": {"villager": 8, "archer": 6, "monk": 8},
		"proj": "shuriken", "proj_speed": 34.0, "can_stealth": true,
		"model": "res://assets/models/unit_shinobi.glb", "icon": "res://assets/icons/unit_shinobi.png",
		"scale": 1.05, "radius": 0.48,
	},
	"sohei": {
		"name": "Монах Сохэй", "hp": 115, "attack": 11, "melee_armor": 1, "pierce_armor": 2,
		"range": 1.6, "attack_rate": 1.65, "hit_timing": 0.42, "speed": 4.2, "los": 17.0,
		"cost": {"food": 45, "gold": 80}, "train_time": 16.0, "age_req": 3, "pop": 1,
		"classes": ["monk", "infantry"], "bonus_vs": {"cavalry": 6},
		"regen": 1.5, "heal_radius": 7.0, "heal_rate": 4.0,
		"model": "res://assets/models/unit_sohei.glb", "icon": "res://assets/icons/unit_sohei.png",
		"scale": 1.08, "radius": 0.52,
	},
	"teppo": {
		"name": "Стрелок Тэппо", "hp": 76, "attack": 19, "melee_armor": 1, "pierce_armor": 1,
		"range": 14.0, "attack_rate": 2.0, "hit_timing": 0.35, "speed": 3.9, "los": 19.0,
		"cost": {"wood": 25, "food": 35, "gold": 65}, "train_time": 15.0, "age_req": 4, "pop": 1,
		"classes": ["gunpowder", "infantry"], "bonus_vs": {"infantry": 6, "cavalry": 5},
		"proj": "musket", "proj_speed": 46.0,
		"model": "res://assets/models/unit_teppo.glb", "icon": "res://assets/icons/unit_teppo.png",
		"scale": 1.08, "radius": 0.5,
	},
	"daimyo": {
		"name": "Даймё", "hp": 460, "attack": 34, "melee_armor": 6, "pierce_armor": 5,
		"range": 1.9, "attack_rate": 1.25, "hit_timing": 0.36, "speed": 5.1, "los": 23.0,
		"cost": {"food": 300, "gold": 450, "stone": 120}, "train_time": 26.0, "age_req": 3, "pop": 3,
		"classes": ["hero", "infantry"], "bonus_vs": {"infantry": 8, "cavalry": 8, "archer": 6, "building": 12},
		"regen": 3.5, "aura_radius": 12.0,
		"model": "res://assets/models/unit_daimyo.glb", "icon": "res://assets/icons/unit_daimyo.png",
		"scale": 1.42, "radius": 0.78,
	},
	"ozutsu": {
		"name": "Орудие Одзуцу", "hp": 195, "attack": 65, "melee_armor": 1, "pierce_armor": 7,
		"range": 24.0, "min_range": 4.5, "attack_rate": 4.8, "hit_timing": 0.24, "speed": 2.4, "los": 26.0,
		"cost": {"wood": 160, "gold": 190}, "train_time": 24.0, "age_req": 4, "pop": 3,
		"classes": ["siege", "gunpowder"], "bonus_vs": {"building": 145},
		"proj": "cannonball", "proj_speed": 23.0, "splash": 2.6,
		"model": "res://assets/models/unit_ozutsu.glb", "icon": "res://assets/icons/unit_ozutsu.png",
		"scale": 1.4, "radius": 1.1,
	},
	"oda_tanegashima": {
		"name": "Залповый стрелок Ода", "civ_only": "oda", "hp": 86, "attack": 16, "melee_armor": 1, "pierce_armor": 2,
		"range": 14.5, "attack_rate": 1.85, "hit_timing": 0.34, "speed": 4.0, "los": 20.0,
		"cost": {"wood": 30, "food": 40, "gold": 75}, "train_time": 15.0, "age_req": 3, "pop": 1,
		"classes": ["gunpowder", "infantry"], "bonus_vs": {"infantry": 6, "cavalry": 6},
		"proj": "musket", "proj_speed": 48.0,
		"model": "res://assets/models/unit_teppo.glb", "icon": "res://assets/icons/unit_oda_tanegashima.png",
		"scale": 1.14, "radius": 0.52,
	},
	"takeda_akazonae": {
		"name": "Алый всадник Акадзонаэ", "civ_only": "takeda", "hp": 180, "attack": 17, "melee_armor": 3, "pierce_armor": 3,
		"range": 1.65, "attack_rate": 1.4, "hit_timing": 0.4, "speed": 6.4, "los": 19.0,
		"cost": {"food": 80, "gold": 90}, "train_time": 17.0, "age_req": 3, "pop": 1,
		"classes": ["cavalry"], "bonus_vs": {"archer": 7, "infantry": 4, "siege": 8},
		"model": "res://assets/models/unit_cavalry.glb", "icon": "res://assets/icons/unit_takeda_akazonae.png",
		"scale": 1.34, "radius": 0.82,
	},
	"tokugawa_hatamoto": {
		"name": "Страж Хатамото", "civ_only": "tokugawa", "hp": 170, "attack": 16, "melee_armor": 5, "pierce_armor": 5,
		"range": 1.5, "attack_rate": 1.4, "hit_timing": 0.38, "speed": 4.0, "los": 17.0,
		"cost": {"food": 75, "gold": 80}, "train_time": 16.0, "age_req": 3, "pop": 1,
		"classes": ["infantry"], "bonus_vs": {"infantry": 5, "cavalry": 5, "building": 5},
		"model": "res://assets/models/unit_samurai.glb", "icon": "res://assets/icons/unit_tokugawa_hatamoto.png",
		"scale": 1.24, "radius": 0.6,
	},
	"iga_jonin": {
		"name": "Дзёнин Ига", "civ_only": "iga", "hp": 98, "attack": 13, "melee_armor": 2, "pierce_armor": 2,
		"range": 8.0, "attack_rate": 1.15, "hit_timing": 0.34, "speed": 5.8, "los": 23.0,
		"cost": {"food": 55, "gold": 80}, "train_time": 15.0, "age_req": 3, "pop": 1,
		"classes": ["infantry"], "bonus_vs": {"archer": 7, "monk": 9, "hero": 8, "villager": 10},
		"proj": "shuriken", "proj_speed": 36.0, "can_stealth": true,
		"model": "res://assets/models/unit_shinobi.glb", "icon": "res://assets/icons/unit_iga_jonin.png",
		"scale": 1.14, "radius": 0.52,
	},
	"uesugi_yamabushi": {
		"name": "Оммёдзи Ямабуси", "civ_only": "uesugi", "hp": 130, "attack": 17, "melee_armor": 2, "pierce_armor": 3,
		"range": 11.0, "attack_rate": 1.65, "hit_timing": 0.4, "speed": 4.3, "los": 19.0,
		"cost": {"food": 55, "gold": 95}, "train_time": 17.0, "age_req": 3, "pop": 1,
		"classes": ["monk", "infantry"], "bonus_vs": {"cavalry": 5, "infantry": 4},
		"proj": "solar_orb", "proj_speed": 24.0, "splash": 1.9, "regen": 2.0, "heal_radius": 8.0, "heal_rate": 5.0,
		"model": "res://assets/models/unit_sohei.glb", "icon": "res://assets/icons/unit_uesugi_yamabushi.png",
		"scale": 1.16, "radius": 0.55,
	},
	"hero_onijutsu": {
		"name": "Демон Онидзюцу", "is_hero": true, "hp": 520, "attack": 32, "melee_armor": 5, "pierce_armor": 4,
		"range": 2.3, "attack_rate": 1.35, "hit_timing": 0.36, "speed": 4.8, "los": 22.0,
		"cost": {"food": 180, "gold": 220, "stone": 60}, "train_time": 18.0, "age_req": 2, "pop": 3,
		"classes": ["hero", "infantry"], "bonus_vs": {"building": 14, "infantry": 6}, "regen": 2.8,
		"model": "res://assets/models/unit_hero_onijutsu.glb", "icon": "res://assets/icons/unit_hero_onijutsu.png",
		"scale": 1.55, "radius": 0.92,
	},
	"hero_dzumamoto": {
		"name": "Дзумамото · Посланник Солнца", "is_hero": true, "hp": 430, "attack": 25, "melee_armor": 3, "pierce_armor": 4,
		"range": 10.0, "attack_rate": 1.2, "hit_timing": 0.32, "speed": 5.0, "los": 23.0,
		"cost": {"food": 160, "gold": 240, "stone": 60}, "train_time": 18.0, "age_req": 2, "pop": 3,
		"classes": ["hero", "monk"], "bonus_vs": {"infantry": 4, "cavalry": 4}, "regen": 3.2,
		"proj": "solar_orb", "proj_speed": 22.0,
		"model": "res://assets/models/unit_hero_dzumamoto.glb", "icon": "res://assets/icons/unit_hero_dzumamoto.png",
		"scale": 1.38, "radius": 0.78,
	},
	"hero_shiro": {
		"name": "Широ · Всадник Дракона", "is_hero": true, "hp": 460, "attack": 22, "melee_armor": 3, "pierce_armor": 3,
		"range": 8.5, "attack_rate": 1.3, "hit_timing": 0.36, "speed": 5.2, "los": 24.0,
		"cost": {"wood": 80, "food": 160, "gold": 220, "stone": 40}, "train_time": 18.0, "age_req": 2, "pop": 3,
		"classes": ["hero", "archer", "cavalry"], "bonus_vs": {"infantry": 4, "archer": 4}, "regen": 2.5,
		"proj": "shiro_arrow", "proj_speed": 29.0,
		"model": "res://assets/models/unit_hero_shiro.glb", "icon": "res://assets/icons/unit_hero_shiro.png",
		"scale": 1.05, "radius": 1.15,
	},
	"kansai_dragon": {
		"name": "Дракон Кансай", "hp": 360, "attack": 26, "melee_armor": 3, "pierce_armor": 3,
		"range": 5.5, "attack_rate": 1.2, "hit_timing": 0.34, "speed": 6.8, "los": 24.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["hero"], "bonus_vs": {"infantry": 5, "building": 8},
		"proj": "fireball", "proj_speed": 20.0, "splash": 2.8, "flying": true,
		"model": "res://assets/models/unit_hero_shiro.glb", "icon": "res://assets/icons/skill_dragon_split.png",
		"scale": 1.05, "radius": 1.05,
	},
	"terracotta_warrior": {
		"name": "Терракотовый воин", "hp": 80, "attack": 11, "melee_armor": 2, "pierce_armor": 2,
		"range": 1.3, "attack_rate": 1.3, "hit_timing": 0.35, "speed": 5.0, "los": 14.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["infantry"], "bonus_vs": {"infantry": 2, "archer": 3},
		"model": "res://assets/models/unit_terracotta_warrior.glb", "icon": "res://assets/icons/unit_terracotta_warrior.png",
		"scale": 1.08, "radius": 0.45,
	},
	"quest_samurai": {
		"name": "Самурай-хозяин усадьбы", "hp": 450, "attack": 30, "melee_armor": 5, "pierce_armor": 4,
		"range": 1.6, "attack_rate": 1.2, "hit_timing": 0.35, "speed": 5.0, "los": 16.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["hero", "infantry"], "bonus_vs": {"infantry": 6, "cavalry": 6},
		"model": "res://assets/models/unit_samurai.glb", "icon": "res://assets/icons/unit_samurai.png",
		"scale": 1.24, "radius": 0.62,
	},
	"quest_wife": {
		"name": "Жена самурая (Пленница)", "hp": 165, "attack": 0, "melee_armor": 2, "pierce_armor": 2,
		"range": 1.0, "attack_rate": 2.0, "hit_timing": 0.4, "speed": 4.5, "los": 12.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["villager"], "bonus_vs": {},
		"model": "res://assets/models/unit_villager.glb", "icon": "res://assets/icons/unit_villager.png",
		"scale": 1.05, "radius": 0.44,
	},
	"bandit_raider": {
		"name": "Разбойник-ронин", "hp": 105, "attack": 12, "melee_armor": 2, "pierce_armor": 1,
		"range": 1.35, "attack_rate": 1.45, "hit_timing": 0.36, "speed": 4.4, "los": 14.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["infantry"], "bonus_vs": {},
		"model": "res://assets/models/unit_ashigaru.glb", "icon": "res://assets/icons/unit_ashigaru.png",
		"scale": 1.1, "radius": 0.48,
	},
	"edoia_villager": {
		"name": "Житель Эдуя (Щит Суньмо)", "hp": 5500, "attack": 0, "melee_armor": 99, "pierce_armor": 99,
		"range": 1.0, "attack_rate": 2.0, "hit_timing": 0.4, "speed": 3.5, "los": 14.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["villager"], "bonus_vs": {},
		"model": "res://assets/models/unit_sohei.glb", "icon": "res://assets/icons/unit_sohei.png",
		"scale": 1.08, "radius": 0.48,
	},
	"shumon_rider": {
		"name": "Всадник-кочевник Шумонов", "hp": 155, "attack": 15, "melee_armor": 2, "pierce_armor": 2,
		"range": 1.5, "attack_rate": 1.35, "hit_timing": 0.36, "speed": 6.1, "los": 18.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["cavalry"], "bonus_vs": {"cavalry": 12, "villager": 6},
		"model": "res://assets/models/unit_cavalry.glb", "icon": "res://assets/icons/unit_cavalry.png",
		"scale": 1.24, "radius": 0.74,
	},
	"deer": {
		"name": "Олень (Охота · 2× пищи)", "hp": 35, "attack": 0, "melee_armor": 0, "pierce_armor": 0,
		"range": 1.0, "attack_rate": 2.0, "hit_timing": 0.4, "speed": 3.6, "los": 8.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["animal"], "bonus_vs": {}, "is_animal": true, "food_yield": 320,
		"model": "res://assets/models/animal_deer.glb", "icon": "res://assets/icons/unit_villager.png",
		"scale": 1.0, "radius": 0.55,
	},
	"spirit_kitsune": {
		"name": "Божественная Кицунэ", "hp": 380, "attack": 26, "melee_armor": 4, "pierce_armor": 5,
		"range": 9.0, "attack_rate": 1.25, "hit_timing": 0.35, "speed": 6.2, "los": 24.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["divine", "monk"], "bonus_vs": {"demon": 18, "infantry": 6},
		"proj": "solar_orb", "proj_speed": 26.0, "regen": 4.0, "heal_radius": 9.0, "heal_rate": 6.5,
		"model": "res://assets/models/yokai_kitsune.glb", "icon": "res://assets/icons/yokai_kitsune.png",
		"scale": 1.45, "radius": 0.72,
	},
	"demon_kappa": {
		"name": "Демон Каппа", "hp": 135, "attack": 16, "melee_armor": 2, "pierce_armor": 2,
		"range": 1.5, "attack_rate": 1.25, "hit_timing": 0.35, "speed": 5.3, "los": 16.0,
		"cost": {"food": 55, "gold": 55}, "train_time": 12.0, "age_req": 1, "pop": 1,
		"classes": ["demon", "infantry"], "bonus_vs": {"villager": 10, "archer": 5}, "is_demon": true, "oni_gain": 16.0,
		"model": "res://assets/models/yokai_kappa.glb", "icon": "res://assets/icons/yokai_kappa.png",
		"scale": 1.15, "radius": 0.56,
	},
	"demon_tengu": {
		"name": "Крылатый Тэнгу", "hp": 145, "attack": 20, "melee_armor": 2, "pierce_armor": 3,
		"range": 10.5, "attack_rate": 1.4, "hit_timing": 0.35, "speed": 6.0, "los": 21.0,
		"cost": {"wood": 45, "gold": 85}, "train_time": 15.0, "age_req": 1, "pop": 1,
		"classes": ["demon", "archer"], "bonus_vs": {"monk": 10, "archer": 6}, "is_demon": true, "flying": true, "oni_gain": 22.0,
		"proj": "fireball", "proj_speed": 25.0, "splash": 1.6,
		"model": "res://assets/models/yokai_tengu.glb", "icon": "res://assets/icons/yokai_tengu.png",
		"scale": 1.22, "radius": 0.62,
	},
	"demon_oni": {
		"name": "Огненный Демон Они", "hp": 295, "attack": 28, "melee_armor": 5, "pierce_armor": 4,
		"range": 1.9, "attack_rate": 1.45, "hit_timing": 0.38, "speed": 4.7, "los": 18.0,
		"cost": {"food": 100, "gold": 135}, "train_time": 18.0, "age_req": 1, "pop": 2,
		"classes": ["demon", "infantry"], "bonus_vs": {"building": 18, "infantry": 8, "cavalry": 6}, "is_demon": true, "oni_gain": 30.0,
		"model": "res://assets/models/yokai_oni.glb", "icon": "res://assets/icons/yokai_oni.png",
		"scale": 1.42, "radius": 0.78,
	},
	"homestead_villager": {
		"name": "Житель хутора", "hp": 70, "attack": 0, "melee_armor": 0, "pierce_armor": 0,
		"range": 1.0, "attack_rate": 2.0, "hit_timing": 0.4, "speed": 3.4, "los": 12.0,
		"cost": {}, "train_time": 1.0, "age_req": 1, "pop": 0,
		"classes": ["villager"], "bonus_vs": {},
		"model": "res://assets/models/unit_villager.glb", "icon": "res://assets/icons/unit_villager.png",
		"scale": 1.08, "radius": 0.48,
	},
}

# ==================== KITSUNE (LIGHT) vs ONI (DARK) OPPOSING ALIGNMENT BRANCHES ====================
# Alignment lives on [-500 .. +500]:
#   kitsune_score = max(0, alignment)
#   oni_score     = max(0, -alignment)
# Filling one immediately drains the opposite scale! Falling below a claimed milestone revokes its reward:
#   - Passive bonuses deactivate immediately
#   - Resource gifts are clawed back (going into NEGATIVE DEBT if you don't have enough!)
#   - Gifted units defect to an enemy clan — EVEN IF THEY ALREADY DIED (reborn at enemy base)!

const KITSUNE_DESC: String = (
	"ДУХ БОГИНИ КИЦУНЭ (Путь Света и Благодати · 0–500)\n"
	+ "Как повышать:\n"
	+ "• Выполнение квестов и добрых просьб одиноких хуторов (+70..+120)\n"
	+ "• Постройка Святилищ Дзиндзя (+35) и Алтаря Героев (+25)\n"
	+ "• Отправка крестьян МОЛИТЬСЯ у Святилища (ПКМ по своему Святилищу: +2.5/сек)\n"
	+ "• Найм божественных воинов: Монах Сохэй (+14), Ямабуси (+18), Герой Дзумамото (+45)\n\n"
	+ "ПРЯМОЕ ПРОТИВОСТОЯНИЕ С ОНИ И КАРА ОТСТУПНИЧЕСТВА:\n"
	+ "• Шкала Кицунэ и Шкала Они строго противоположны: любое злое дело (убийство крестьян, грабёж хуторов, призыв демонов, срыв квеста) СНИЖАЕТ шкалу Кицунэ и растит Они.\n"
	+ "• При падении ниже отметки (100/200/300/400/500) бонусы этой ступени ПЕРЕСТАЮТ ДЕЙСТВОВАТЬ.\n"
	+ "• Если наградой были РЕСУРСЫ — их ОТБИРАЮТ ОБРАТНО. При нехватке баланс УХОДИТ В МИНУС (долг), и вам придётся добывать ресурсы, чтобы выйти хотя бы в ноль!\n"
	+ "• Если наградой были ВОИНЫ — они ПЕРЕХОДЯТ НА СТОРОНУ ПРОТИВНИКА (даже если они уже погибли в бою — Богиня возродит их в лагере врага!)."
)

const ONI_DESC: String = (
	"ВЛАСТЬ ДЕМОНА ОНИ (Путь Тьмы и Разрушения · 0–500)\n"
	+ "Как повышать:\n"
	+ "• Убийство вражеских и мирных крестьян (+18 за каждого)\n"
	+ "• Разграбление одиноких хуторов с фермами (+65..+75 + добыча)\n"
	+ "• Срыв чужого задания (убийство жены самурая даёт +200 золота и +85 Они, роняя Кицунэ!)\n"
	+ "• Призыв Героя Онидзюцу (+50) и найм демонов в Казарме Демонов (+16..+30)\n\n"
	+ "ОСОБЕННОСТЬ: На отметке 200 открывается постройка «КАЗАРМА ДЕМОНОВ» (Каппа, крылатый Тэнгу, Огненный Они). Все бонусы ветки усиливают демонов!\n\n"
	+ "ПРЯМОЕ ПРОТИВОСТОЯНИЕ С КИЦУНЭ И КАРА ПРЕДАТЕЛЬСТВА:\n"
	+ "• Любое доброе дело, молитвы и храмы СНИЖАЮТ шкалу Они.\n"
	+ "• При падении ниже порога (100/200/300/400/500) пассивки отключаются, Казармы Демонов блокируются (<200).\n"
	+ "• Полученные РЕСУРСЫ изымаются обратно — при нехватке вы уходите в МИНУС (долг) до полного погашения!\n"
	+ "• Полученные ДЕМОНЫ переходят на сторону одного из противников — ДАЖЕ ЕСЛИ ОНИ УЖЕ УМЕРЛИ!"
)

const KITSUNE_TIERS: Array[Dictionary] = [
	{
		"threshold": 100, "kind": "resources", "title": "100 · Дар Урожая",
		"resources": {"food": 250.0, "wood": 200.0},
		"desc": "+250 Пищи и +200 Дерева. При падении ниже 100 ресурсы изымаются (вплоть до ухода в минус!).",
	},
	{
		"threshold": 200, "kind": "passive", "title": "200 · Благословение Тружеников",
		"desc": "+30% к скорости сбора ресурсов крестьянами и +40% к Духу от молитв. Отключается ниже 200.",
	},
	{
		"threshold": 300, "kind": "units", "title": "300 · Стража Святилища",
		"units": [{"kind": "sohei", "count": 3}],
		"desc": "Призывает 3 Монахов Сохэев у усадьбы. При падении ниже 300 все 3 монаха переходят врагу — ДАЖЕ ЕСЛИ УМЕРЛИ!",
	},
	{
		"threshold": 400, "kind": "passive", "title": "400 · Клинок Света",
		"desc": "+22% к урону всех воинов клана и пассивное исцеление +2.5 HP/с. Отключается ниже 400.",
	},
	{
		"threshold": 500, "kind": "mixed", "title": "500 · Воплощение Кицунэ",
		"resources": {"gold": 400.0},
		"units": [{"kind": "spirit_kitsune", "count": 1}],
		"desc": "+400 Золота и призыв Божественной Лисы Кицунэ! Ниже 500: -400 Золота (возможно в минус) и Кицунэ переходит врагу даже после смерти!",
	},
]

const ONI_TIERS: Array[Dictionary] = [
	{
		"threshold": 100, "kind": "resources", "title": "100 · Кровавая Дань",
		"resources": {"gold": 250.0, "stone": 150.0},
		"desc": "+250 Золота и +150 Камня. При падении ниже 100 ресурсы отбираются (вплоть до ухода в минус!).",
	},
	{
		"threshold": 200, "kind": "unlock", "title": "200 · Врата Преисподней",
		"desc": "Открывает постройку «КАЗАРМА ДЕМОНОВ» (обучение Каппа, крылатых Тэнгу и Огненных Они). Ниже 200: казарма блокируется!",
	},
	{
		"threshold": 300, "kind": "units", "title": "300 · Кровавая Свора Они",
		"units": [{"kind": "demon_oni", "count": 3}],
		"desc": "Призывает 3 Огненных Демонов Они! При падении ниже 300 все 3 демона переходят врагу — ДАЖЕ ЕСЛИ УМЕРЛИ!",
	},
	{
		"threshold": 400, "kind": "passive", "title": "400 · Печать Преисподней",
		"desc": "Все демоны (+Онидзюцу и Терракота) получают +35% урона, +25% скорости и 20% вампиризма! Ниже 400 отключается.",
	},
	{
		"threshold": 500, "kind": "mixed", "title": "500 · Владыка Катастрофы",
		"resources": {"gold": 450.0},
		"units": [{"kind": "demon_oni", "count": 2}],
		"desc": "+450 Золота и 2 Древних Огненных Они! Ниже 500: -450 Золота (возможно в минус) и оба Они уходят врагу даже после смерти!",
	},
]

const HERO_SKILLS: Dictionary = {
	"hero_onijutsu": [
		{"slot": 1, "id": "lava_fissure", "name": "Огненный Разлом", "key": "1", "cd": 14.0, "target": "point", "range": 15.0, "icon": "res://assets/icons/skill_lava_fissure.png", "desc": "Рассекает землю лавовой трещиной, поджигая всех врагов по линии."},
		{"slot": 2, "id": "terracotta_horde", "name": "Орда Терракоты", "key": "2", "cd": 26.0, "target": "self", "range": 0.0, "icon": "res://assets/icons/skill_terracotta_horde.png", "desc": "Пробуждает из земли 10 терракотовых воинов вокруг героя."},
		{"slot": 3, "id": "demon_devour", "name": "Пожирание", "key": "3", "cd": 16.0, "target": "point", "range": 6.5, "icon": "res://assets/icons/skill_devour.png", "desc": "Поглощает ближайшего обычного воина и восстанавливает 220 HP."},
		{"slot": 4, "id": "demon_legion", "name": "УЛЬТ: Демонический Легион", "key": "4", "cd": 50.0, "target": "self", "range": 0.0, "icon": "res://assets/icons/skill_demon_legion.png", "desc": "Поднимает 10 огненных демонических воинов на 20с!"},
	],
	"hero_dzumamoto": [
		{"slot": 1, "id": "solar_orbs", "name": "Сферы Гармонии", "key": "1", "cd": 14.0, "target": "self", "range": 10.0, "icon": "res://assets/icons/skill_solar_orbs.png", "desc": "Мгновенно исцеляет всех союзников рядом на +140 HP."},
		{"slot": 2, "id": "solar_aegis", "name": "Солнечный Щит", "key": "2", "cd": 22.0, "target": "self", "range": 9.0, "icon": "res://assets/icons/skill_solar_aegis.png", "desc": "Полная неуязвимость для героя и союзников рядом на 5 секунд."},
		{"slot": 3, "id": "eclipse_curse", "name": "Проклятие Затмения", "key": "3", "cd": 18.0, "target": "point", "range": 16.0, "icon": "res://assets/icons/skill_eclipse_curse.png", "desc": "Замедляет и ослабляет всех врагов в зоне на 8 секунд."},
		{"slot": 4, "id": "solar_zenith", "name": "УЛЬТ: Призыв Солнца", "key": "4", "cd": 48.0, "target": "self", "range": 16.0, "icon": "res://assets/icons/skill_solar_zenith.png", "desc": "Испепеляет до 10 врагов (кроме героев/даймё) и дарует +40% урона/скорости!"},
	],
	"hero_shiro": [
		{"slot": 1, "id": "dragon_flight", "name": "Небесный Взлёт", "key": "1", "cd": 16.0, "target": "self", "range": 0.0, "icon": "res://assets/icons/skill_dragon_flight.png", "desc": "Кансай взмывает на 7с: полёт над реками и стенами +50% скорости."},
		{"slot": 2, "id": "dragon_fireball", "name": "Пламя Кансая", "key": "2", "cd": 12.0, "target": "point", "range": 18.0, "icon": "res://assets/icons/skill_dragon_fireball.png", "desc": "Направленный огненный шар дракона со взрывом и поджогом."},
		{"slot": 3, "id": "arrow_hail", "name": "Град Стрел", "key": "3", "cd": 15.0, "target": "point", "range": 20.0, "icon": "res://assets/icons/skill_arrow_hail.png", "desc": "Широ (5 стрел) и все союзные лучники рядом выпускают навесной залп!"},
		{"slot": 4, "id": "dragon_split", "name": "УЛЬТ: Разъединение (12с)", "key": "4", "cd": 44.0, "target": "self", "range": 0.0, "icon": "res://assets/icons/skill_dragon_split.png", "desc": "Широ спешивается на 12с, Кансай сражается отдельно! Смерть Широ убивает дракона."},
	],
}

const BRUSH_POWERS: Array[Dictionary] = [
	{"id": "bloom", "name": "Цветение", "key": "Z", "cost": 40, "cd": 22.0, "icon": "res://assets/icons/brush_bloom.png", "desc": "Исцеляет союзников в радиусе 10м и ускоряет сбор."},
	{"id": "sunburst", "name": "Вспышка Солнца", "key": "X", "cost": 65, "cd": 32.0, "icon": "res://assets/icons/skill_solar_zenith.png", "desc": "Обжигает врагов в радиусе 9м и рассеивает туман войны."},
	{"id": "galestorm", "name": "Вихрь Кадзэ", "key": "C", "cost": 55, "cd": 28.0, "icon": "res://assets/icons/brush_gale.png", "desc": "Отбрасывает и замедляет вражеские войска в зоне."},
	{"id": "thunder", "name": "Молния Райдзина", "key": "V", "cost": 90, "cd": 120.0, "icon": "res://assets/icons/brush_thunder.png", "desc": "Точечный удар молнии (откат 2 мин): 68 урона войскам, 90 постройкам."},
]

static func team_color(team: int) -> Color:
	if TEAM_COLORS.has(team):
		return TEAM_COLORS[team]["color"]
	return Color.WHITE

static func team_accent(team: int) -> Color:
	if TEAM_COLORS.has(team):
		return TEAM_COLORS[team]["accent"]
	return Color.GOLD

static func is_playable_team(team: int) -> bool:
	return team >= 0 and team <= 4
