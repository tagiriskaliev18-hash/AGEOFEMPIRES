class_name GameSim
extends RefCounted

signal toast_emitted(text: String, kind: String)
signal global_quest_banner(title: String, body: String, team: int, world_pos: Vector2)
signal quest_dialog_requested(quest_kind: String, title: String, body: String, team: int)
signal homestead_dialog_requested(homestead_id: int, title: String, body: String, help_label: String, pillage_label: String, team: int)
signal vfx_emitted(ev: Dictionary)
signal match_ended(winner_team: int, reason: String)

var map_gen: MapGen = MapGen.new()
var fog: FogOfWar = FogOfWar.new()

var active: bool = false
var paused: bool = false
var player_count: int = 2
var local_team: int = 0
var match_time: float = 0.0
var winner_team: int = -1
var sandbox_mode: bool = false

var _next_id: int = 1
var _fog_accum: float = 0.0
var _ai_accum: float = 0.0
var _shumon_raid_timer: float = 600.0

# Core state containers
var players: Dictionary = {} # team_id -> Dictionary
var units: Dictionary = {} # id -> Dictionary
var buildings: Dictionary = {} # id -> Dictionary
var resources: Dictionary = {} # id -> Dictionary
var projectiles: Array[Dictionary] = []
var departing_riders: Array[Dictionary] = [] # White horse departure after Samurai Quest!

# Global Peace (Gift of Sunmo)
var global_peace_timer: float = 0.0
var global_peace_caster: int = -1

# Story Quests (tracked globally for ALL players!)
var samurai_quest: Dictionary = {}
var edoia_quest: Dictionary = {}
# 4 Lone Peasant Homesteads with Farms & Mini-Quests (Help for Kitsune OR Pillage for Oni!)
var homesteads: Array[Dictionary] = []

func start_match(config: Dictionary) -> void:
	player_count = clampi(int(config.get("player_count", 2)), 2, 5)
	local_team = clampi(int(config.get("local_team", 0)), 0, player_count - 1)
	sandbox_mode = bool(config.get("sandbox", false))
	var seed_v: int = int(config.get("seed", 1337))
	var slot_civs: Array = config.get("slot_civs", ["oda", "takeda", "tokugawa", "iga", "uesugi"])
	var human_teams: Array = config.get("human_teams", [local_team])

	map_gen.configure(player_count, seed_v)
	fog.reset()
	fog.viewer_team = local_team
	fog.fog_enabled = not bool(config.get("reveal_map", false))

	units.clear()
	buildings.clear()
	resources.clear()
	projectiles.clear()
	departing_riders.clear()
	players.clear()
	homesteads.clear()
	_next_id = 1
	match_time = 0.0
	winner_team = -1
	global_peace_timer = 0.0
	global_peace_caster = -1
	_shumon_raid_timer = 600.0
	active = true
	paused = false

	# Initialize playable clans (0 .. player_count-1)
	for t in range(player_count):
		var civ_id: String = str(slot_civs[t]) if t < slot_civs.size() else GameData.CIV_ORDER[t % GameData.CIV_ORDER.size()]
		var is_human: bool = human_teams.has(t)
		players[t] = {
			"team": t,
			"civ": civ_id,
			"name": GameData.CIVS[civ_id]["name"],
			"is_ai": not is_human,
			"age": 1,
			"age_progress": 0.0,
			"age_target": 0,
			"wood": 260.0 if not sandbox_mode else 4000.0,
			"food": 260.0 if not sandbox_mode else 4000.0,
			"gold": 140.0 if not sandbox_mode else 4000.0,
			"stone": 120.0 if not sandbox_mode else 3000.0,
			"spirit": 45.0 if not sandbox_mode else 300.0,
			"max_spirit": 200.0,
			"pop": 0,
			"pop_cap": 10,
			"brush_cd": {"bloom": 0.0, "sunburst": 0.0, "galestorm": 0.0, "thunder": 0.0},
			"has_sunmo_gift": false,
			"sunmo_cd": 0.0,
			"hero_level": 1,
			"hero_xp": 0.0,
			"defeated": false,
			# Opposing Karma Alignment: [-500 (Oni) .. +500 (Kitsune)]
			"alignment": 0.0,
			"kitsune_claimed": {}, # threshold -> Array of spawned unit specs/ids
			"oni_claimed": {},     # threshold -> Array of spawned unit specs/ids
		}

	# Spawn starting clan settlements & mirrored resources
	for t in range(player_count):
		var sp: Vector2 = map_gen.spawn_points[t]
		_spawn_building(t, "town_center", sp, 1.0)
		_spawn_building(t, "house", sp + Vector2(-9.5, 4.5), 1.0)
		for vi in range(4):
			var ang: float = float(vi) * TAU / 4.0 + 0.4
			_spawn_unit(t, "villager", sp + Vector2(cos(ang) * 6.2, sin(ang) * 6.2))
		# Starting scout samurai/ashigaru
		_spawn_unit(t, "ashigaru", sp + Vector2(5.5, -5.5))
		_spawn_starting_resources(sp)

	# Spawn rich valley forests, gold/stone ridges & wild deer
	_spawn_world_resources(seed_v)

	# Spawn Story Quest 1: Samurai's Grand Yashiki Homestead & Captive Wife in Bandit Camp!
	_setup_samurai_quest()

	# Spawn Story Quest 2: Edoia Pacifists under Goddess Sunmo Dome & Shumon Nomad Village!
	_setup_edoia_quest()

	# Spawn 4 Lone Peasant Homesteads with Farms & Mini-Quests!
	_setup_homesteads()

	_recompute_pop()
	_update_fog()

func _spawn_starting_resources(sp: Vector2) -> void:
	var dir_out: Vector2 = sp.normalized()
	if dir_out.length() < 0.1:
		dir_out = Vector2(1.0, 0.0)
	var perp: Vector2 = Vector2(-dir_out.y, dir_out.x)

	# Berry cluster
	for i in range(4):
		var p: Vector2 = sp + perp * 11.5 + Vector2(cos(float(i) * 1.6) * 2.2, sin(float(i) * 1.6) * 2.2)
		_spawn_resource("berry", p, 160.0)
	# Gold ridge
	for i in range(3):
		var p: Vector2 = sp - perp * 13.5 + dir_out * float(i - 1) * 3.0
		_spawn_resource("gold", p, 800.0)
	# Stone ridge
	for i in range(2):
		var p: Vector2 = sp + dir_out * 14.5 + perp * (float(i) * 3.5 - 1.7)
		_spawn_resource("stone", p, 650.0)
	# Starting Japanese grove (Sakura, Pine, Bamboo)
	for i in range(9):
		var ang: float = float(i) * 0.65 - 1.2
		var p: Vector2 = sp + dir_out.rotated(ang) * (17.5 + float(i % 3) * 2.6)
		if not map_gen.is_water(p.x, p.y):
			var tk: String = ["tree_sakura", "tree_pine", "tree_bamboo", "tree_maple"][i % 4]
			_spawn_resource(tk, p, 140.0)
	# Wild Deer nearby (huntable even during Gift of Sunmo peace!)
	for i in range(3):
		var p: Vector2 = sp - dir_out * 15.0 + perp * (float(i - 1) * 3.2)
		if not map_gen.is_water(p.x, p.y):
			_spawn_unit(GameData.TEAM_QUEST, "deer", p)

func _spawn_world_resources(seed_v: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_v * 7919 + 42

	# Scenic woodland groves across valley
	for _i in range(86):
		var p := Vector2(rng.randf_range(-112.0, 112.0), rng.randf_range(-112.0, 112.0))
		if _is_near_any_settlement(p, 19.0) or map_gen.is_water(p.x, p.y):
			continue
		var tk: String = ["tree_pine", "tree_sakura", "tree_maple", "tree_bamboo", "tree_oak"][rng.randi() % 5]
		_spawn_resource(tk, p, 140.0)

	# Contested center gold & stone mines
	for i in range(10):
		var ang: float = float(i) * TAU / 10.0
		var r: float = rng.randf_range(24.0, 56.0)
		var p := Vector2(cos(ang) * r, sin(ang) * r)
		if _is_near_any_settlement(p, 16.0) or map_gen.is_water(p.x, p.y):
			continue
		_spawn_resource("gold" if i % 2 == 0 else "stone", p, 900.0)

	# Wild deer herds
	for _i in range(8):
		var p := Vector2(rng.randf_range(-80.0, 80.0), rng.randf_range(-80.0, 80.0))
		if _is_near_any_settlement(p, 18.0) or map_gen.is_water(p.x, p.y):
			continue
		_spawn_unit(GameData.TEAM_QUEST, "deer", p)

func _is_near_any_settlement(p: Vector2, min_d: float) -> bool:
	for sp in map_gen.spawn_points:
		if p.distance_to(sp) < min_d:
			return true
	if p.distance_to(map_gen.samurai_house_pos) < 15.0:
		return true
	if p.distance_to(map_gen.bandit_camp_pos) < 13.0:
		return true
	if p.distance_to(map_gen.edoia_city_pos) < 19.0:
		return true
	if p.distance_to(map_gen.shumon_village_pos) < 16.0:
		return true
	for hp in map_gen.homestead_positions:
		if p.distance_to(hp) < 11.0:
			return true
	return false

func _setup_homesteads() -> void:
	var specs: Array[Dictionary] = [
		{
			"title": "Одинокий хутор травника",
			"request": "«Господин! Буря сорвала крышу моего дома. Поделитесь 120 Дерева — награды у меня нет, но богиня Кицунэ запомнит вашу доброту!»",
			"help_label": "Помочь (отдать 120 Дерева → «Спасибо!» +75 Кицунэ)",
			"pillage_label": "Разграбить (+120 Дерева, +90 Золота, +70 Они / -70 Кицунэ)",
			"help_cost": {"wood": 120.0},
			"help_reward_kind": "thanks",
			"help_kitsune": 75.0,
			"pillage_loot": {"wood": 120.0, "gold": 90.0},
			"pillage_oni": 70.0,
		},
		{
			"title": "Хутор голодающей семьи",
			"request": "«Помогите, воины! Наш урожай погиб. Отдайте 110 Пищи, и я сам пойду служить вашему клану как умелый крестьянин!»",
			"help_label": "Накормить (110 Пищи → Крестьянин +75 Кицунэ)",
			"pillage_label": "Разграбить (+140 Пищи, +80 Золота, +70 Они / -70 Кицунэ)",
			"help_cost": {"food": 110.0},
			"help_reward_kind": "villager",
			"help_kitsune": 75.0,
			"pillage_loot": {"food": 140.0, "gold": 80.0},
			"pillage_oni": 70.0,
		},
		{
			"title": "Ферма старого рудокопа",
			"request": "«Я нашёл богатую золотую жилу у своего поля, но не могу её вывезти без охраны. Отдайте 80 Дерева на повозки — поделюсь с вами 220 Золота и 120 Камня!»",
			"help_label": "Помочь (80 Дерева → +220 Золота, +120 Камня, +80 Кицунэ)",
			"pillage_label": "Разграбить (+190 Золота, +90 Камня, +75 Они / -75 Кицунэ)",
			"help_cost": {"wood": 80.0},
			"help_reward_kind": "resources",
			"help_reward_res": {"gold": 220.0, "stone": 120.0},
			"help_kitsune": 80.0,
			"pillage_loot": {"gold": 190.0, "stone": 90.0},
			"pillage_oni": 75.0,
		},
		{
			"title": "Обитель монаха-отшельника",
			"request": "«Пожертвуйте 90 Золота на благовония для храма Кицунэ — я благословлю ваш клан, дарую Дух и призову к вам Монаха Сохэя!»",
			"help_label": "Пожертвовать (90 Золота → Монах +90 Духа, +90 Кицунэ)",
			"pillage_label": "Осквернить и грабить (+180 Золота, +100 Пищи, +80 Они / -80 Кицунэ)",
			"help_cost": {"gold": 90.0},
			"help_reward_kind": "monk",
			"help_kitsune": 90.0,
			"pillage_loot": {"gold": 180.0, "food": 100.0},
			"pillage_oni": 80.0,
		},
	]
	for idx in range(min(map_gen.homestead_positions.size(), specs.size())):
		var pos: Vector2 = map_gen.homestead_positions[idx]
		var sp: Dictionary = specs[idx]
		var house_id: int = _spawn_building(GameData.TEAM_QUEST, "house", pos, 1.0)
		var farm_id: int = _spawn_building(GameData.TEAM_QUEST, "farm", pos + Vector2(4.6, 1.8), 1.0)
		var vill_id: int = _spawn_unit(GameData.TEAM_QUEST, "homestead_villager", pos + Vector2(-2.6, 3.6))
		homesteads.append({
			"id": idx,
			"pos": pos,
			"house_id": house_id,
			"farm_id": farm_id,
			"villager_id": vill_id,
			"state": "open", # open -> helped | pillaged
			"actor_team": -1,
			"dialog_shown_to": {},
			"spec": sp,
		})

func _setup_samurai_quest() -> void:
	var hp: Vector2 = map_gen.samurai_house_pos
	var cp: Vector2 = map_gen.bandit_camp_pos

	# Grand Samurai Yashiki Mansion (town_center + side house -> MUCH larger than Samurai!)
	var yashiki_id: int = _spawn_building(GameData.TEAM_QUEST, "town_center", hp, 1.0)
	_spawn_building(GameData.TEAM_QUEST, "house", hp + Vector2(6.5, -2.5), 1.0)
	var sam_id: int = _spawn_unit(GameData.TEAM_QUEST, "quest_samurai", hp + Vector2(0.0, 6.2))
	var wife_id: int = _spawn_unit(GameData.TEAM_QUEST, "quest_wife", cp)

	# Bandit Ronin guards at Bandit Camp
	var bandit_ids: Array[int] = []
	for i in range(4):
		var ang: float = float(i) * TAU / 4.0 + 0.35
		var bid: int = _spawn_unit(GameData.TEAM_SHUMON, "bandit_raider", cp + Vector2(cos(ang) * 4.2, sin(ang) * 4.2))
		bandit_ids.append(bid)
	_spawn_building(GameData.TEAM_SHUMON, "house", cp + Vector2(-4.5, -4.5), 1.0)

	samurai_quest = {
		"phase": "unmet", # unmet -> accepted -> wife_freed -> completed | failed
		"house_pos": hp,
		"camp_pos": cp,
		"yashiki_id": yashiki_id,
		"samurai_id": sam_id,
		"wife_id": wife_id,
		"bandit_ids": bandit_ids,
		"active_team": -1,
		"completed_team": -1,
		"dialog_shown_to": {},
		"berserk_team": -1,
	}

func _setup_edoia_quest() -> void:
	var ep: Vector2 = map_gen.edoia_city_pos
	var sp: Vector2 = map_gen.shumon_village_pos

	# Edoia Pacifist City under invincible Goddess Sunmo Dome (radius 16.5m)
	var tc_id: int = _spawn_building(GameData.TEAM_EDOIA, "town_center", ep, 1.0)
	_spawn_building(GameData.TEAM_EDOIA, "shrine", ep + Vector2(-7.5, -5.5), 1.0)
	_spawn_building(GameData.TEAM_EDOIA, "house", ep + Vector2(7.5, -4.5), 1.0)
	_spawn_building(GameData.TEAM_EDOIA, "house", ep + Vector2(-6.5, 6.5), 1.0)
	for b_id in buildings.keys():
		var b: Dictionary = buildings[b_id]
		if b["team"] == GameData.TEAM_EDOIA:
			b["hp"] = 5500.0
			b["max_hp"] = 5500.0

	var elder_id: int = _spawn_unit(GameData.TEAM_EDOIA, "edoia_villager", ep + Vector2(0.0, 6.8))
	for i in range(4):
		var ang: float = float(i) * TAU / 4.0 + 0.8
		_spawn_unit(GameData.TEAM_EDOIA, "edoia_villager", ep + Vector2(cos(ang) * 5.2, sin(ang) * 5.2))

	# Shumon Anti-Cavalry Nomad Village
	var sh_bldgs: Array[int] = []
	sh_bldgs.append(_spawn_building(GameData.TEAM_SHUMON, "stable", sp + Vector2(-4.0, -3.0), 1.0))
	sh_bldgs.append(_spawn_building(GameData.TEAM_SHUMON, "stable", sp + Vector2(4.5, 2.5), 1.0))
	sh_bldgs.append(_spawn_building(GameData.TEAM_SHUMON, "house", sp + Vector2(-4.5, 4.5), 1.0))

	var sh_units: Array[int] = []
	for i in range(5):
		var ang: float = float(i) * TAU / 5.0
		sh_units.append(_spawn_unit(GameData.TEAM_SHUMON, "shumon_rider", sp + Vector2(cos(ang) * 6.5, sin(ang) * 6.5)))

	edoia_quest = {
		"phase": "unmet", # unmet -> accepted -> completed
		"edoia_pos": ep,
		"shumon_pos": sp,
		"dome_radius": 16.5,
		"tc_id": tc_id,
		"elder_id": elder_id,
		"shumon_bldg_ids": sh_bldgs,
		"shumon_unit_ids": sh_units,
		"active_team": -1,
		"completed_team": -1,
		"dialog_shown_to": {},
		"raids_launched": 0,
	}

func _spawn_unit(team: int, kind: String, pos: Vector2) -> int:
	var st: Dictionary = GameData.UNITS[kind]
	var id: int = _next_id
	_next_id += 1
	var max_hp: float = float(st["hp"])
	var spd: float = float(st["speed"])
	var atk: float = float(st["attack"])
	var m_arm: float = float(st["melee_armor"])
	var p_arm: float = float(st["pierce_armor"])

	if players.has(team):
		var civ: String = players[team]["civ"]
		if civ == "takeda" and st["classes"].has("cavalry"):
			max_hp *= 1.2
			spd *= 1.15
		elif civ == "tokugawa" and st["classes"].has("infantry"):
			m_arm += 1.0
			p_arm += 1.0

	var u: Dictionary = {
		"id": id,
		"team": team,
		"kind": kind,
		"pos": pos,
		"vel": Vector2.ZERO,
		"yaw": 0.0,
		"hp": max_hp,
		"max_hp": max_hp,
		"attack": atk,
		"melee_armor": m_arm,
		"pierce_armor": p_arm,
		"speed": spd,
		"range": float(st["range"]),
		"min_range": float(st.get("min_range", 0.0)),
		"attack_rate": float(st["attack_rate"]),
		"hit_timing": float(st.get("hit_timing", 0.4)),
		"radius": float(st["radius"]),
		"los": float(st["los"]),
		"state": "idle", # idle, move, attack, gather, build, follow
		"target_pos": pos,
		"target_unit": -1,
		"target_bldg": -1,
		"target_res": -1,
		"carry_kind": "",
		"carry_amt": 0.0,
		"attack_cd": 0.0,
		"windup": 0.0,
		"windup_fired": false,
		"attack_seq": 0,
		"recoil_t": 0.0,
		"anim": "Idle",
		"is_hero": bool(st.get("is_hero", false)),
		"skill_cd": {1: 0.0, 2: 0.0, 3: 0.0, 4: 0.0},
		"flight_timer": 0.0,
		"invuln_timer": 0.0,
		"buff_timer": 0.0,
		"slow_timer": 0.0,
		"burn_timer": 0.0,
		"burn_dps": 0.0,
		"stealth_timer": 0.0,
		"stealth_cd": 0.0,
		"lifetime": -1.0,
		"is_dismounted": false,
		"split_timer": 0.0,
		"linked_dragon_id": -1,
		"linked_rider_id": -1,
		"is_flying": bool(st.get("flying", false)),
		"guard_pos": pos,
		"is_raider": false,
	}
	units[id] = u
	return id

func _spawn_building(team: int, kind: String, pos: Vector2, progress: float = 1.0, rot_y: float = 0.0) -> int:
	var st: Dictionary = GameData.BUILDINGS[kind]
	var id: int = _next_id
	_next_id += 1
	var max_hp: float = float(st["hp"])
	if players.has(team) and players[team]["civ"] == "tokugawa":
		max_hp *= 1.25
	var b: Dictionary = {
		"id": id,
		"team": team,
		"kind": kind,
		"pos": pos,
		"rot_y": rot_y,
		"hp": max_hp if progress >= 1.0 else maxf(30.0, max_hp * progress),
		"max_hp": max_hp,
		"radius": float(st["radius"]),
		"los": float(st["los"]),
		"progress": progress,
		"built": progress >= 1.0,
		"queue": [], # Array of {"kind": String, "time": float, "total": float}
		"rally": pos + Vector2(0.0, float(st["radius"]) + 3.0),
		"attack_cd": 0.0,
		"farm_food": float(st.get("farm_food", 0.0)),
		"farmer_id": -1,
	}
	buildings[id] = b
	return id

func _spawn_resource(kind: String, pos: Vector2, amount: float) -> int:
	var id: int = _next_id
	_next_id += 1
	var res_type: String = "wood"
	if kind == "berry":
		res_type = "food"
	elif kind == "gold":
		res_type = "gold"
	elif kind == "stone":
		res_type = "stone"
	resources[id] = {
		"id": id,
		"kind": kind,
		"res_type": res_type,
		"pos": pos,
		"amount": amount,
		"max_amount": amount,
		"radius": 1.4 if res_type == "wood" else 1.8,
	}
	return id

# ==================== PUBLIC COMMAND API ====================

func can_afford(team: int, cost: Dictionary) -> bool:
	if not players.has(team):
		return false
	var p: Dictionary = players[team]
	for k in cost.keys():
		if float(p.get(k, 0.0)) < float(cost[k]):
			return false
	return true

func spend(team: int, cost: Dictionary) -> void:
	if not players.has(team):
		return
	var p: Dictionary = players[team]
	for k in cost.keys():
		p[k] = float(p.get(k, 0.0)) - float(cost[k])

func get_kitsune_score(team: int) -> float:
	if not players.has(team):
		return 0.0
	return maxf(0.0, float(players[team]["alignment"]))

func get_oni_score(team: int) -> float:
	if not players.has(team):
		return 0.0
	return maxf(0.0, -float(players[team]["alignment"]))

func modify_alignment(team: int, delta: float, reason: String = "") -> void:
	if not players.has(team) or absf(delta) < 0.001:
		return
	var p: Dictionary = players[team]
	var old_k: float = maxf(0.0, float(p["alignment"]))
	var old_o: float = maxf(0.0, -float(p["alignment"]))
	p["alignment"] = clampf(float(p["alignment"]) + delta, -500.0, 500.0)
	var new_k: float = maxf(0.0, float(p["alignment"]))
	var new_o: float = maxf(0.0, -float(p["alignment"]))

	# Check Kitsune tier unlocks (rising) & REVOCATIONS / PUNISHMENTS (falling!)
	for tier in GameData.KITSUNE_TIERS:
		var th: int = int(tier["threshold"])
		if new_k >= float(th) and not p["kitsune_claimed"].has(th):
			_grant_alignment_tier(team, "kitsune", tier)
		elif old_k >= float(th) and new_k < float(th) and p["kitsune_claimed"].has(th):
			_revoke_alignment_tier(team, "kitsune", tier)

	# Check Oni tier unlocks (rising) & REVOCATIONS / PUNISHMENTS (falling!)
	for tier in GameData.ONI_TIERS:
		var th: int = int(tier["threshold"])
		if new_o >= float(th) and not p["oni_claimed"].has(th):
			_grant_alignment_tier(team, "oni", tier)
		elif old_o >= float(th) and new_o < float(th) and p["oni_claimed"].has(th):
			_revoke_alignment_tier(team, "oni", tier)

	if reason != "" and team == local_team and absf(delta) >= 5.0:
		var sign_txt: String = ("+%d Кицунэ" % int(round(delta))) if delta > 0.0 else ("+%d Они" % int(round(-delta)))
		toast_emitted.emit("%s (%s)" % [reason, sign_txt], "info" if delta > 0.0 else "warn")

func _grant_alignment_tier(team: int, branch: String, tier: Dictionary) -> void:
	var p: Dictionary = players[team]
	var th: int = int(tier["threshold"])
	var claimed_map: Dictionary = p["kitsune_claimed"] if branch == "kitsune" else p["oni_claimed"]
	var spawned_records: Array = []

	if tier.has("resources"):
		var res_map: Dictionary = tier["resources"]
		for rk in res_map.keys():
			p[rk] = float(p[rk]) + float(res_map[rk])

	if tier.has("units"):
		var sp: Vector2 = map_gen.spawn_points[team]
		for u_spec in tier["units"]:
			var ukind: String = str(u_spec["kind"])
			var cnt: int = int(u_spec["count"])
			for i in range(cnt):
				var ang: float = float(i) * TAU / float(max(1, cnt)) + 0.5
				var uid: int = _spawn_unit(team, ukind, _clamp_pos(sp + Vector2(cos(ang) * 7.5, sin(ang) * 7.5)))
				spawned_records.append({"id": uid, "kind": ukind})
		_recompute_pop()

	claimed_map[th] = spawned_records
	var bname: String = "Богиня Кицунэ" if branch == "kitsune" else "Демон Они"
	if team == local_team:
		toast_emitted.emit("%s · открыта ступень %s!" % [bname, tier["title"]], "info")
	vfx_emitted.emit({"kind": "level_up", "pos": map_gen.spawn_points[team]})

func _revoke_alignment_tier(team: int, branch: String, tier: Dictionary) -> void:
	var p: Dictionary = players[team]
	var th: int = int(tier["threshold"])
	var claimed_map: Dictionary = p["kitsune_claimed"] if branch == "kitsune" else p["oni_claimed"]
	var spawned_records: Array = claimed_map.get(th, [])
	claimed_map.erase(th)

	# 1. Claw back gifted resources — CAN GO NEGATIVE (DEBT!) until player gathers back to 0!
	var debt_notes: Array[String] = []
	if tier.has("resources"):
		var res_map: Dictionary = tier["resources"]
		for rk in res_map.keys():
			var amt: float = float(res_map[rk])
			p[rk] = float(p[rk]) - amt
			debt_notes.append("-%d %s" % [int(amt), rk])

	# 2. Defect gifted units to an enemy clan — EVEN IF THEY ALREADY DIED!
	var enemy_team: int = _pick_enemy_clan(team)
	var defected_count: int = 0
	if enemy_team >= 0:
		var esp: Vector2 = map_gen.spawn_points[enemy_team]
		for rec in spawned_records:
			var uid: int = int(rec["id"])
			var ukind: String = str(rec["kind"])
			if units.has(uid):
				var u: Dictionary = units[uid]
				u["team"] = enemy_team
				u["state"] = "attack_move"
				u["target_pos"] = map_gen.spawn_points[team]
				defected_count += 1
			else:
				# EVEN IF DEAD: reborn on the enemy clan's side as divine/demonic retribution!
				var nid: int = _spawn_unit(enemy_team, ukind, _clamp_pos(esp + Vector2(randf_range(-6.0, 6.0), randf_range(-6.0, 6.0))))
				units[nid]["state"] = "attack_move"
				units[nid]["target_pos"] = map_gen.spawn_points[team]
				defected_count += 1
		_recompute_pop()

	var bname: String = "Кицунэ" if branch == "kitsune" else "Они"
	var details: String = ""
	if debt_notes.size() > 0:
		details += " Изъято: %s (возможен минус!)." % ", ".join(debt_notes)
	if defected_count > 0 and enemy_team >= 0:
		details += " %d бонусных воинов перешли к %s (даже павшие восстали на стороне врага)!" % [defected_count, players[enemy_team]["name"]]
	_broadcast_quest(
		"КАРА ОТСТУПНИЧЕСТВА · ПОТЕРЯ %s %d!" % [bname.to_upper(), th],
		"%s утратил благосклонность %s (%s).%s" % [p["name"], bname, tier["title"], details],
		team,
		map_gen.spawn_points[team]
	)

func _pick_enemy_clan(exclude_team: int) -> int:
	var cands: Array[int] = []
	for t in players.keys():
		if t != exclude_team and not players[t]["defeated"]:
			cands.append(t)
	if cands.is_empty():
		return -1
	return cands[int(match_time) % cands.size()]

func cmd_pray(team: int, unit_ids: Array, shrine_id: int) -> void:
	if not buildings.has(shrine_id):
		return
	var b: Dictionary = buildings[shrine_id]
	if b["team"] != team or b["kind"] != "shrine" or not b["built"]:
		return
	for uid in unit_ids:
		if units.has(uid):
			var u: Dictionary = units[uid]
			if u["team"] == team and u["kind"] == "villager":
				u["state"] = "pray"
				u["target_bldg"] = shrine_id
				u["target_unit"] = -1
				u["target_res"] = -1
	if team == local_team:
		toast_emitted.emit("Крестьянин направлен молиться у Святилища (+шкала Кицунэ и Дух)!", "info")

func cmd_farm(team: int, unit_ids: Array, farm_id: int) -> void:
	# Strictly MAXIMUM 1 villager per Rice Paddy (farm)! Extra selected villagers auto-spread to other free farms!
	if not buildings.has(farm_id):
		return
	var assigned_any: bool = false
	var overflow_warn: bool = false
	for uid in unit_ids:
		if not units.has(uid):
			continue
		var u: Dictionary = units[uid]
		if u["team"] != team or u["kind"] != "villager":
			continue
		var chosen_id: int = -1
		if _is_farm_free_for(farm_id, uid, team):
			chosen_id = farm_id
		else:
			# Try finding another free rice paddy of the same clan nearby!
			var best_d: float = 36.0
			for bid in buildings.keys():
				if _is_farm_free_for(bid, uid, team):
					var d: float = buildings[bid]["pos"].distance_to(buildings[farm_id]["pos"])
					if d < best_d:
						best_d = d
						chosen_id = bid
		if chosen_id != -1:
			_release_farmer(uid)
			buildings[chosen_id]["farmer_id"] = uid
			u["state"] = "farm"
			u["target_bldg"] = chosen_id
			u["target_unit"] = -1
			u["target_res"] = -1
			assigned_any = true
		else:
			overflow_warn = true
	if overflow_warn and team == local_team:
		toast_emitted.emit("На одном рисовом поле может работать только 1 крестьянин!", "warn")
	elif assigned_any and team == local_team:
		toast_emitted.emit("Крестьянин назначен на рисовое поле.", "info")

func _is_farm_free_for(bid: int, uid: int, team: int) -> bool:
	if not buildings.has(bid):
		return false
	var b: Dictionary = buildings[bid]
	if b["team"] != team or b["kind"] != "farm" or not b["built"] or b["farm_food"] <= 0.1:
		return false
	var cur: int = int(b.get("farmer_id", -1))
	if cur == -1 or cur == uid:
		return true
	if not units.has(cur) or units[cur]["state"] != "farm" or units[cur]["target_bldg"] != bid:
		b["farmer_id"] = -1
		return true
	return false

func _release_farmer(uid: int) -> void:
	for b in buildings.values():
		if b["kind"] == "farm" and int(b.get("farmer_id", -1)) == uid:
			b["farmer_id"] = -1

func resolve_homestead(homestead_id: int, choice: String, team: int) -> bool:
	if homestead_id < 0 or homestead_id >= homesteads.size() or not players.has(team):
		return false
	var h: Dictionary = homesteads[homestead_id]
	if h["state"] != "open":
		return false
	var sp: Dictionary = h["spec"]
	var p: Dictionary = players[team]

	if choice == "help":
		var cost: Dictionary = sp.get("help_cost", {})
		if not can_afford(team, cost):
			if team == local_team:
				toast_emitted.emit("Недостаточно ресурсов, чтобы помочь жителю хутора!", "warn")
			return false
		spend(team, cost)
		h["state"] = "helped"
		h["actor_team"] = team
		var rk: String = str(sp.get("help_reward_kind", "thanks"))
		var extra_msg: String = "Житель искренне поблагодарил вас!"
		if rk == "villager":
			_spawn_unit(team, "villager", h["pos"] + Vector2(0.0, 4.5))
			_recompute_pop()
			extra_msg = "Крестьянин вступил на службу вашему клану!"
		elif rk == "resources":
			var rr: Dictionary = sp.get("help_reward_res", {})
			for k in rr.keys():
				p[k] = float(p[k]) + float(rr[k])
			extra_msg = "Старый рудокоп щедро поделился золотом и камнем!"
		elif rk == "monk":
			_spawn_unit(team, "sohei", h["pos"] + Vector2(0.0, 4.5))
			p["spirit"] = minf(p["max_spirit"], p["spirit"] + 90.0)
			_recompute_pop()
			extra_msg = "Монах Сохэй присоединился к вам (+90 Духа)!"
		modify_alignment(team, float(sp["help_kitsune"]), sp["title"])
		vfx_emitted.emit({"kind": "brush_bloom", "pos": h["pos"]})
		_broadcast_quest(
			"ДОБРОЕ ДЕЛО · %s" % sp["title"].to_upper(),
			"%s помог жителю хутора! %s (+%d Кицунэ)" % [p["name"], extra_msg, int(sp["help_kitsune"])],
			team,
			h["pos"]
		)
		return true
	elif choice == "pillage":
		_pillage_homestead(h, team)
		return true
	return false

func _pillage_homestead(h: Dictionary, team: int) -> void:
	if h["state"] != "open" or not players.has(team):
		return
	h["state"] = "pillaged"
	h["actor_team"] = team
	var sp: Dictionary = h["spec"]
	var p: Dictionary = players[team]
	var loot: Dictionary = sp.get("pillage_loot", {})
	for k in loot.keys():
		p[k] = float(p[k]) + float(loot[k])
	if buildings.has(h["house_id"]):
		buildings.erase(h["house_id"])
	if buildings.has(h["farm_id"]):
		buildings.erase(h["farm_id"])
	if units.has(h["villager_id"]):
		units.erase(h["villager_id"])
	vfx_emitted.emit({"kind": "explosion", "pos": h["pos"], "radius": 4.2})
	modify_alignment(team, -float(sp["pillage_oni"]), "Разграбление хутора")
	_broadcast_quest(
		"РАЗГРАБЛЕНИЕ ХУТОРА · ПУТЬ ОНИ!",
		"%s сжёг и разграбил «%s»! (+%d шкалы Они, -%d Кицунэ)" % [p["name"], sp["title"], int(sp["pillage_oni"]), int(sp["pillage_oni"])],
		team,
		h["pos"]
	)

func count_unit_kind(team: int, kind: String) -> int:
	var n: int = 0
	for u in units.values():
		if u["team"] == team and u["kind"] == kind:
			n += 1
	for b in buildings.values():
		if b["team"] == team:
			for q in b["queue"]:
				if q["kind"] == kind:
					n += 1
	return n

func count_heroes(team: int) -> int:
	var n: int = 0
	for u in units.values():
		if u["team"] == team and u["is_hero"]:
			n += 1
	for b in buildings.values():
		if b["team"] == team:
			for q in b["queue"]:
				if GameData.UNITS[q["kind"]].get("is_hero", false):
					n += 1
	return n

func cmd_move(team: int, unit_ids: Array, target: Vector2, attack_move: bool = false) -> void:
	var count: int = unit_ids.size()
	if count == 0:
		return
	var cols: int = max(1, int(ceil(sqrt(float(count)))))
	var idx: int = 0
	for uid in unit_ids:
		if not units.has(uid):
			continue
		var u: Dictionary = units[uid]
		if u["team"] != team:
			continue
		var row: int = idx / cols
		var col: int = idx % cols
		var offset := Vector2((float(col) - float(cols - 1) * 0.5) * 1.9, float(row) * 1.9)
		var dst: Vector2 = _clamp_pos(target + offset)
		u["state"] = "attack_move" if attack_move else "move"
		u["target_pos"] = dst
		u["target_unit"] = -1
		u["target_bldg"] = -1
		u["target_res"] = -1
		idx += 1

func cmd_attack_unit(team: int, unit_ids: Array, target_id: int) -> void:
	if not units.has(target_id):
		return
	var tgt: Dictionary = units[target_id]
	if tgt["team"] == GameData.TEAM_EDOIA:
		_trigger_sunmo_block(tgt["pos"], team)
		return
	if global_peace_timer > 0.0 and not GameData.UNITS[tgt["kind"]].get("is_animal", false):
		if team == local_team:
			toast_emitted.emit("Действует Дар Суньмо (Мир %.0fс)! Можно охотиться только на зверей." % global_peace_timer, "info")
		return
	for uid in unit_ids:
		if not units.has(uid):
			continue
		var u: Dictionary = units[uid]
		if u["team"] != team:
			continue
		u["state"] = "attack"
		u["target_unit"] = target_id
		u["target_bldg"] = -1
		u["target_res"] = -1

func cmd_attack_building(team: int, unit_ids: Array, bldg_id: int) -> void:
	if not buildings.has(bldg_id):
		return
	var b: Dictionary = buildings[bldg_id]
	if b["team"] == GameData.TEAM_EDOIA:
		_trigger_sunmo_block(b["pos"], team)
		return
	if global_peace_timer > 0.0:
		if team == local_team:
			toast_emitted.emit("Действует Дар Суньмо (Мир %.0fс)! Атаки по постройкам невозможны." % global_peace_timer, "info")
		return
	for uid in unit_ids:
		if not units.has(uid):
			continue
		var u: Dictionary = units[uid]
		if u["team"] != team:
			continue
		u["state"] = "attack"
		u["target_bldg"] = bldg_id
		u["target_unit"] = -1
		u["target_res"] = -1

func cmd_gather(team: int, unit_ids: Array, res_id: int) -> void:
	if not resources.has(res_id):
		return
	for uid in unit_ids:
		if not units.has(uid):
			continue
		var u: Dictionary = units[uid]
		if u["team"] != team or not GameData.UNITS[u["kind"]].get("can_gather", false):
			continue
		u["state"] = "gather"
		u["target_res"] = res_id
		u["target_unit"] = -1
		u["target_bldg"] = -1

func cmd_place_building(team: int, builder_ids: Array, kind: String, pos: Vector2, rot_y: float = 0.0) -> int:
	if not players.has(team) or not GameData.BUILDINGS.has(kind):
		return -1
	var st: Dictionary = GameData.BUILDINGS[kind]
	var p: Dictionary = players[team]
	if p["age"] < int(st["age_req"]):
		if team == local_team:
			toast_emitted.emit("Требуется Эпоха %s для «%s»." % [GameData.AGES[st["age_req"]]["roman"], st["name"]], "warn")
		return -1
	if st.has("oni_req") and get_oni_score(team) < float(st["oni_req"]):
		if team == local_team:
			toast_emitted.emit("Для «%s» требуется %d+ шкалы Демона Они (сейчас %d)!" % [st["name"], int(st["oni_req"]), int(get_oni_score(team))], "warn")
		return -1
	if not can_afford(team, st["cost"]):
		if team == local_team:
			toast_emitted.emit("Недостаточно ресурсов для «%s»." % st["name"], "warn")
		return -1
	if map_gen.is_water(pos.x, pos.y):
		if team == local_team:
			toast_emitted.emit("Нельзя строить на воде.", "warn")
		return -1
	for eb in buildings.values():
		if eb["pos"].distance_to(pos) < (eb["radius"] + float(st["radius"])) * 0.82:
			if team == local_team:
				toast_emitted.emit("Место занято другой постройкой.", "warn")
			return -1

	spend(team, st["cost"])
	var bid: int = _spawn_building(team, kind, _clamp_pos(pos), 0.08 if not sandbox_mode else 1.0, rot_y)
	for uid in builder_ids:
		if units.has(uid):
			var u: Dictionary = units[uid]
			if u["team"] == team and GameData.UNITS[u["kind"]].get("can_build", false):
				u["state"] = "build"
				u["target_bldg"] = bid
				u["target_unit"] = -1
				u["target_res"] = -1
	_recompute_pop()
	return bid

func cmd_demolish_building(team: int, bldg_id: int) -> bool:
	if not buildings.has(bldg_id) or not players.has(team):
		return false
	var b: Dictionary = buildings[bldg_id]
	if b["team"] != team:
		return false
	var st: Dictionary = GameData.BUILDINGS[b["kind"]]
	var p: Dictionary = players[team]
	# Refund 50% of building cost (50% demolition penalty) + 100% of queued unit costs
	var refund_parts: Array[String] = []
	var cost: Dictionary = st.get("cost", {})
	for k in cost.keys():
		var ref_amt: float = floor(float(cost[k]) * 0.5)
		if ref_amt > 0.0:
			p[k] = float(p[k]) + ref_amt
			refund_parts.append("+%d %s" % [int(ref_amt), k])
	for q in b["queue"]:
		var ucost: Dictionary = GameData.UNITS[q["kind"]].get("cost", {})
		for k in ucost.keys():
			p[k] = float(p[k]) + float(ucost[k])
	vfx_emitted.emit({"kind": "collapse", "pos": b["pos"]})
	buildings.erase(bldg_id)
	_recompute_pop()
	if team == local_team:
		var rtxt: String = ", ".join(refund_parts) if refund_parts.size() > 0 else "0"
		toast_emitted.emit("Здание «%s» снесено (штраф 50%%, возврат: %s)." % [st["name"], rtxt], "info")
	return true

func cmd_train(team: int, bldg_id: int, unit_kind: String) -> bool:
	if not buildings.has(bldg_id) or not players.has(team) or not GameData.UNITS.has(unit_kind):
		return false
	var b: Dictionary = buildings[bldg_id]
	if b["team"] != team or not b["built"]:
		return false
	var st: Dictionary = GameData.UNITS[unit_kind]
	var p: Dictionary = players[team]
	if b["kind"] == "demon_barracks" and get_oni_score(team) < 200.0:
		if team == local_team:
			toast_emitted.emit("Казарма Демонов заблокирована: шкала Они упала ниже 200!", "warn")
		return false
	if st.has("civ_only") and st["civ_only"] != p["civ"]:
		return false
	if p["age"] < int(st["age_req"]):
		if team == local_team:
			toast_emitted.emit("Требуется Эпоха %s." % GameData.AGES[st["age_req"]]["roman"], "warn")
		return false
	if unit_kind == "daimyo" and count_unit_kind(team, "daimyo") >= GameData.MAX_DAIMYO:
		if team == local_team:
			toast_emitted.emit("Максимум %d Даймё на клан!" % GameData.MAX_DAIMYO, "warn")
		return false
	if st.get("is_hero", false) and count_heroes(team) >= 1:
		if team == local_team:
			toast_emitted.emit("У клана может быть только 1 легендарный Герой!", "warn")
		return false
	if p["pop"] + int(st["pop"]) > p["pop_cap"]:
		if team == local_team:
			toast_emitted.emit("Недостаточно жилья — постройте Дом минка!", "warn")
		return false
	if not can_afford(team, st["cost"]):
		if team == local_team:
			toast_emitted.emit("Недостаточно ресурсов для «%s»." % st["name"], "warn")
		return false
	if b["queue"].size() >= 6:
		return false

	spend(team, st["cost"])
	var t_time: float = 1.5 if sandbox_mode else float(st["train_time"])
	b["queue"].append({"kind": unit_kind, "time": t_time, "total": t_time})
	_recompute_pop()
	return true

func cmd_age_up(team: int) -> bool:
	if not players.has(team):
		return false
	var p: Dictionary = players[team]
	if p["age"] >= 4 or p["age_target"] > 0:
		return false
	var next_age: int = p["age"] + 1
	var info: Dictionary = GameData.AGES[next_age]
	if not can_afford(team, info["cost"]):
		if team == local_team:
			toast_emitted.emit("Недостаточно ресурсов для перехода в %s." % info["name"], "warn")
		return false
	spend(team, info["cost"])
	p["age_target"] = next_age
	p["age_progress"] = 0.0
	if team == local_team:
		toast_emitted.emit("Начат переход в %s (%s)..." % [info["name"], info["roman"]], "info")
	return true

func cmd_activate_sunmo_peace(team: int) -> bool:
	if not players.has(team):
		return false
	var p: Dictionary = players[team]
	if not p["has_sunmo_gift"]:
		if team == local_team:
			toast_emitted.emit("Дар Суньмо закрыт: освободите племя Эдуя от Шумонов!", "warn")
		return false
	if p["sunmo_cd"] > 0.0:
		if team == local_team:
			toast_emitted.emit("Дар Суньмо перезаряжается: %.0fс" % p["sunmo_cd"], "warn")
		return false

	p["sunmo_cd"] = 180.0
	global_peace_timer = 30.0
	global_peace_caster = team
	for u in units.values():
		if u["state"] == "attack":
			var is_animal_tgt: bool = u["target_unit"] != -1 and units.has(u["target_unit"]) and GameData.UNITS[units[u["target_unit"]]["kind"]].get("is_animal", false)
			if not is_animal_tgt:
				u["state"] = "idle"
				u["target_unit"] = -1
				u["target_bldg"] = -1

	vfx_emitted.emit({"kind": "sunmo_peace", "pos": edoia_quest["edoia_pos"]})
	_broadcast_quest(
		"ДАР БОГИНИ СУНЬМО · МИР НА 30 СЕКУНД",
		"%s воззвал к богине Суньмо! Любые бои между кланами остановлены на 30с (разрешена лишь охота)." % p["name"],
		team,
		edoia_quest["edoia_pos"]
	)
	return true

func cmd_cast_brush(team: int, power_id: String, world_pos: Vector2) -> bool:
	if not players.has(team):
		return false
	var p: Dictionary = players[team]
	var spec: Dictionary = {}
	for bp in GameData.BRUSH_POWERS:
		if bp["id"] == power_id:
			spec = bp
			break
	if spec.is_empty():
		return false
	if float(p["brush_cd"].get(power_id, 0.0)) > 0.0:
		if team == local_team:
			toast_emitted.emit("Сила Кисти перезаряжается.", "warn")
		return false
	if p["spirit"] < float(spec["cost"]):
		if team == local_team:
			toast_emitted.emit("Недостаточно Духа (нужно %d)." % int(spec["cost"]), "warn")
		return false

	p["spirit"] -= float(spec["cost"])
	p["brush_cd"][power_id] = float(spec["cd"])

	if power_id == "bloom":
		for u in units.values():
			if u["team"] == team and u["pos"].distance_to(world_pos) <= 11.0:
				u["hp"] = minf(u["max_hp"], u["hp"] + 95.0)
		vfx_emitted.emit({"kind": "brush_bloom", "pos": world_pos})
	elif power_id == "sunburst":
		fog.reveal_circle(team, world_pos.x, world_pos.y, 18.0)
		_apply_aoe_damage(team, world_pos, 9.5, 68.0, 45.0, true)
		vfx_emitted.emit({"kind": "brush_sunburst", "pos": world_pos})
	elif power_id == "galestorm":
		for u in units.values():
			if _are_enemies(team, u["team"]) and u["pos"].distance_to(world_pos) <= 10.5:
				if u["team"] == GameData.TEAM_EDOIA:
					_trigger_sunmo_block(u["pos"], team)
					continue
				if global_peace_timer <= 0.0:
					u["slow_timer"] = 6.0
					var push: Vector2 = (u["pos"] - world_pos).normalized() * 4.5
					u["pos"] = _clamp_pos(u["pos"] + push)
					_damage_unit(u, 22.0, team, -1)
		vfx_emitted.emit({"kind": "brush_gale", "pos": world_pos})
	elif power_id == "thunder":
		_apply_aoe_damage(team, world_pos, 5.5, 68.0, 90.0, false)
		vfx_emitted.emit({"kind": "brush_thunder", "pos": world_pos})
	return true

func cmd_cast_hero_skill(team: int, unit_id: int, slot: int, target_pos: Vector2) -> bool:
	if not units.has(unit_id):
		return false
	var u: Dictionary = units[unit_id]
	if u["team"] != team:
		return false

	# Shinobi / Jonin [1] Shadow Stealth!
	if slot == 1 and GameData.UNITS[u["kind"]].get("can_stealth", false):
		if u["stealth_cd"] > 0.0:
			return false
		u["stealth_timer"] = 12.0 if u["kind"] == "iga_jonin" else 10.0
		u["stealth_cd"] = 22.0
		vfx_emitted.emit({"kind": "smoke_poof", "pos": u["pos"]})
		return true

	if not u["is_hero"] or not GameData.HERO_SKILLS.has(u["kind"]):
		return false
	var skills: Array = GameData.HERO_SKILLS[u["kind"]]
	if slot < 1 or slot > skills.size():
		return false
	var sk: Dictionary = skills[slot - 1]
	if float(u["skill_cd"].get(slot, 0.0)) > 0.0:
		if team == local_team:
			toast_emitted.emit("«%s» перезаряжается (%.0fс)." % [sk["name"], u["skill_cd"][slot]], "warn")
		return false

	u["skill_cd"][slot] = float(sk["cd"])
	var sid: String = sk["id"]
	var lvl_mult: float = 1.0 + float(players[team]["hero_level"] - 1) * 0.12

	if sid == "lava_fissure":
		var dir: Vector2 = (target_pos - u["pos"]).normalized()
		if dir.length() < 0.1:
			dir = Vector2(0.0, 1.0)
		u["yaw"] = atan2(dir.x, dir.y)
		u["attack_seq"] += 1
		u["anim"] = "Attack"
		for step in range(1, 7):
			var pt: Vector2 = u["pos"] + dir * (float(step) * 2.5)
			_apply_aoe_damage(team, pt, 3.0, 58.0 * lvl_mult, 75.0 * lvl_mult, true)
		vfx_emitted.emit({"kind": "lava_fissure", "from": u["pos"], "to": u["pos"] + dir * 15.0})
	elif sid == "terracotta_horde":
		u["attack_seq"] += 1
		for i in range(10):
			var ang: float = float(i) * TAU / 10.0
			var tid: int = _spawn_unit(team, "terracotta_warrior", _clamp_pos(u["pos"] + Vector2(cos(ang) * 3.8, sin(ang) * 3.8)))
			units[tid]["lifetime"] = 28.0
		vfx_emitted.emit({"kind": "terracotta_ring", "pos": u["pos"]})
	elif sid == "demon_devour":
		var victim: Dictionary = _find_nearest_enemy_unit(team, target_pos, 7.5, true)
		if not victim.is_empty():
			u["yaw"] = atan2(victim["pos"].x - u["pos"].x, victim["pos"].y - u["pos"].y)
			u["attack_seq"] += 1
			victim["hp"] = 0.0
			u["hp"] = minf(u["max_hp"], u["hp"] + 220.0)
			vfx_emitted.emit({"kind": "devour_burst", "pos": victim["pos"]})
	elif sid == "demon_legion":
		u["attack_seq"] += 1
		for i in range(10):
			var ang: float = float(i) * TAU / 10.0
			var tid: int = _spawn_unit(team, "terracotta_warrior", _clamp_pos(u["pos"] + Vector2(cos(ang) * 4.6, sin(ang) * 4.6)))
			units[tid]["lifetime"] = 20.0
			units[tid]["attack"] = 18.0 * lvl_mult
			units[tid]["burn_dps"] = 10.0
		vfx_emitted.emit({"kind": "demon_legion", "pos": u["pos"]})
	elif sid == "solar_orbs":
		for ally in units.values():
			if ally["team"] == team and ally["pos"].distance_to(u["pos"]) <= 11.5:
				ally["hp"] = minf(ally["max_hp"], ally["hp"] + 145.0 * lvl_mult)
		vfx_emitted.emit({"kind": "solar_heal", "pos": u["pos"]})
	elif sid == "solar_aegis":
		for ally in units.values():
			if ally["team"] == team and ally["pos"].distance_to(u["pos"]) <= 9.5:
				ally["invuln_timer"] = 5.0
		vfx_emitted.emit({"kind": "solar_aegis", "pos": u["pos"]})
	elif sid == "eclipse_curse":
		for foe in units.values():
			if _are_enemies(team, foe["team"]) and foe["pos"].distance_to(target_pos) <= 7.5:
				if foe["team"] == GameData.TEAM_EDOIA:
					_trigger_sunmo_block(foe["pos"], team)
					continue
				if global_peace_timer <= 0.0:
					foe["slow_timer"] = 8.0
					_damage_unit(foe, 34.0 * lvl_mult, team, unit_id)
		vfx_emitted.emit({"kind": "eclipse_curse", "pos": target_pos})
	elif sid == "solar_zenith":
		u["buff_timer"] = 8.0
		var smitten: int = 0
		var ray_targets: Array = []
		if global_peace_timer <= 0.0:
			for foe in units.values():
				if smitten >= 10:
					break
				if not _are_enemies(team, foe["team"]):
					continue
				if foe["team"] == GameData.TEAM_EDOIA:
					_trigger_sunmo_block(foe["pos"], team)
					continue
				if foe["is_hero"] or foe["kind"] == "daimyo":
					continue
				if foe["pos"].distance_to(u["pos"]) <= 17.0:
					foe["hp"] = 0.0
					smitten += 1
					ray_targets.append(foe["pos"])
		vfx_emitted.emit({"kind": "solar_zenith", "pos": u["pos"], "targets": ray_targets})
	elif sid == "dragon_flight":
		u["flight_timer"] = 7.0
		vfx_emitted.emit({"kind": "dragon_flight", "pos": u["pos"]})
	elif sid == "dragon_fireball":
		var dir: Vector2 = (target_pos - u["pos"]).normalized()
		if dir.length() < 0.1:
			dir = Vector2(0.0, 1.0)
		u["yaw"] = atan2(dir.x, dir.y)
		u["attack_seq"] += 1
		u["anim"] = "Attack"
		var dst: Vector2 = u["pos"] + dir * minf(18.0, maxf(4.0, u["pos"].distance_to(target_pos)))
		projectiles.append({
			"kind": "fireball", "team": team, "source_id": unit_id,
			"from": u["pos"], "pos": u["pos"], "to": dst,
			"t": 0.0, "dur": maxf(0.28, u["pos"].distance_to(dst) / 22.0),
			"arc": 2.4, "dmg": 78.0 * lvl_mult, "bldg_dmg": 90.0 * lvl_mult, "splash": 3.8, "burn": true,
		})
	elif sid == "arrow_hail":
		# Launches high ballistic arrows DIRECTLY from Shiro's bow (5 arrows) AND every nearby allied archer's bow!
		var aim_dir: Vector2 = (target_pos - u["pos"]).normalized()
		if aim_dir.length() > 0.05:
			u["yaw"] = atan2(aim_dir.x, aim_dir.y)
		u["attack_seq"] += 1
		u["anim"] = "Attack"
		# 5 arrows from Shiro's bow!
		for i in range(5):
			var spread := Vector2(cos(float(i) * 1.25) * (1.2 + float(i % 2) * 1.3), sin(float(i) * 1.25) * (1.2 + float(i % 2) * 1.3))
			var land: Vector2 = target_pos + spread
			projectiles.append({
				"kind": "shiro_arrow", "team": team, "source_id": unit_id,
				"from": u["pos"], "pos": u["pos"], "to": land,
				"t": -float(i) * 0.055, "dur": maxf(0.45, u["pos"].distance_to(land) / 24.0),
				"arc": 6.2 + float(i % 3) * 0.9, "dmg": 34.0 * lvl_mult, "bldg_dmg": 14.0, "splash": 1.6, "burn": false,
			})
		# Every nearby allied archer turns toward target, plays Attack animation & fires a ballistic arrow!
		var bonus_archers: int = 0
		for ally in units.values():
			if ally["id"] == unit_id or ally["team"] != team:
				continue
			var ast: Dictionary = GameData.UNITS[ally["kind"]]
			if not ast["classes"].has("archer"):
				continue
			if ally["pos"].distance_to(u["pos"]) <= 20.0:
				bonus_archers += 1
				var adir: Vector2 = (target_pos - ally["pos"]).normalized()
				if adir.length() > 0.05:
					ally["yaw"] = atan2(adir.x, adir.y)
				ally["attack_seq"] += 1
				ally["anim"] = "Attack"
				var ang: float = float(bonus_archers) * 2.399
				var land: Vector2 = target_pos + Vector2(cos(ang), sin(ang)) * minf(4.2, 0.9 + float(bonus_archers) * 0.35)
				projectiles.append({
					"kind": "arrow", "team": team, "source_id": ally["id"],
					"from": ally["pos"], "pos": ally["pos"], "to": land,
					"t": -0.06 - float(bonus_archers % 4) * 0.045, "dur": maxf(0.48, ally["pos"].distance_to(land) / 23.0),
					"arc": 5.8 + float(bonus_archers % 3) * 0.8, "dmg": 26.0 * lvl_mult, "bldg_dmg": 10.0, "splash": 1.4, "burn": false,
				})
		if team == local_team:
			toast_emitted.emit("Град Стрел! Широ + %d лучников дали навесной залп!" % bonus_archers, "info")
	elif sid == "dragon_split":
		# 12 seconds dismounted Shiro & independently controllable Dragon Kansai + Death Fate-Link!
		if u["is_dismounted"]:
			return false
		u["is_dismounted"] = true
		u["split_timer"] = 12.0
		var did: int = _spawn_unit(team, "kansai_dragon", _clamp_pos(u["pos"] + Vector2(2.6, 0.0)))
		var dragon: Dictionary = units[did]
		dragon["lifetime"] = 12.0
		dragon["linked_rider_id"] = unit_id
		u["linked_dragon_id"] = did
		vfx_emitted.emit({"kind": "dragon_split", "pos": u["pos"]})
		if team == local_team:
			toast_emitted.emit("Кансай взмыл в бой на 12с! (Если Широ погибнет — дракон падет вместе с ним!)", "info")
	return true

func accept_quest(quest_kind: String, team: int) -> void:
	if not players.has(team):
		return
	var cname: String = players[team]["name"]
	if quest_kind == "samurai" and samurai_quest["phase"] == "unmet":
		samurai_quest["phase"] = "accepted"
		samurai_quest["active_team"] = team
		fog.reveal_circle(team, samurai_quest["camp_pos"].x, samurai_quest["camp_pos"].y, 16.0)
		_broadcast_quest(
			"КВЕСТ · ПОХИЩЕННАЯ ЖЕНА САМУРАЯ",
			"%s принял просьбу самурая! Разбойники держат его жену в лесном лагере." % cname,
			team,
			samurai_quest["camp_pos"]
		)
	elif quest_kind == "edoia" and edoia_quest["phase"] == "unmet":
		edoia_quest["phase"] = "accepted"
		edoia_quest["active_team"] = team
		fog.reveal_circle(team, edoia_quest["shumon_pos"].x, edoia_quest["shumon_pos"].y, 18.0)
		_broadcast_quest(
			"КВЕСТ · ПЛЕМЯ ЭДУЯ И КОЧЕВНИКИ ШУМОНЫ",
			"%s принял миссию старейшины Эдуя — уничтожить деревню Шумонов ради Дара Суньмо!" % cname,
			team,
			edoia_quest["shumon_pos"]
		)

# ==================== SANDBOX / QA HELPERS ====================

func sandbox_spawn_unit(team: int, kind: String, pos: Vector2) -> int:
	var id: int = _spawn_unit(team, kind, _clamp_pos(pos))
	_recompute_pop()
	_update_fog()
	return id

func sandbox_add_resources(team: int) -> void:
	if not players.has(team):
		return
	var p: Dictionary = players[team]
	p["wood"] += 3000.0
	p["food"] += 3000.0
	p["gold"] += 3000.0
	p["stone"] += 2000.0
	p["spirit"] = minf(p["max_spirit"], p["spirit"] + 150.0)
	p["age"] = 4
	toast_emitted.emit("+3000 ресурсов и IV Эпоха Сэнгоку!", "info")

func sandbox_toggle_fog() -> bool:
	fog.fog_enabled = not fog.fog_enabled
	fog.commit_texture()
	return fog.fog_enabled

# ==================== MAIN SIMULATION TICK ====================

func step(dt: float) -> void:
	if not active or paused or winner_team >= 0:
		return
	dt = minf(dt, 0.05)
	match_time += dt

	if global_peace_timer > 0.0:
		global_peace_timer = maxf(0.0, global_peace_timer - dt)
		if global_peace_timer == 0.0:
			global_peace_caster = -1
			_broadcast_quest("МИР СУНЬМО ЗАВЕРШЁН", "Божественный покой иссяк — кланы вновь могут обнажить клинки!", local_team, Vector2.ZERO)

	_update_players(dt)
	_update_buildings(dt)
	_update_units(dt)
	_update_projectiles(dt)
	_update_quests(dt)
	_update_departing_riders(dt)

	_fog_accum += dt
	if _fog_accum >= 0.11:
		_fog_accum = 0.0
		_update_fog()

	_ai_accum += dt
	if _ai_accum >= 1.15:
		_ai_accum = 0.0
		_run_ai_tick()

	_check_victory()

func _update_players(dt: float) -> void:
	for p in players.values():
		if p["sunmo_cd"] > 0.0:
			p["sunmo_cd"] = maxf(0.0, p["sunmo_cd"] - dt)
		for k in p["brush_cd"].keys():
			if p["brush_cd"][k] > 0.0:
				p["brush_cd"][k] = maxf(0.0, p["brush_cd"][k] - dt)
		if p["age_target"] > 0:
			var total_t: float = 2.0 if sandbox_mode else float(GameData.AGES[p["age_target"]]["time"])
			p["age_progress"] += dt / maxf(0.1, total_t)
			if p["age_progress"] >= 1.0:
				p["age"] = p["age_target"]
				p["age_target"] = 0
				p["age_progress"] = 0.0
				if p["team"] == local_team:
					toast_emitted.emit("Наступила %s (%s)!" % [GameData.AGES[p["age"]]["name"], GameData.AGES[p["age"]]["roman"]], "info")

func _update_buildings(dt: float) -> void:
	var dead_bldgs: Array[int] = []
	for bid in buildings.keys():
		var b: Dictionary = buildings[bid]
		if b["hp"] <= 0.0:
			dead_bldgs.append(bid)
			continue
		if not b["built"]:
			continue
		var st: Dictionary = GameData.BUILDINGS[b["kind"]]
		var team: int = b["team"]
		if players.has(team):
			var p: Dictionary = players[team]
			var sp_rate: float = float(st.get("spirit_rate", 0.0))
			if p["civ"] == "uesugi" and b["kind"] == "shrine":
				sp_rate *= 1.4
			if sp_rate > 0.0:
				p["spirit"] = minf(p["max_spirit"], p["spirit"] + sp_rate * dt)
			var g_rate: float = float(st.get("gold_rate", 0.0))
			if g_rate > 0.0:
				p["gold"] += g_rate * dt

		# Healing aura (Shrine / Altar)
		var h_rad: float = float(st.get("heal_radius", 0.0))
		if h_rad > 0.0:
			var h_rate: float = float(st.get("heal_rate", 0.0)) * dt
			for u in units.values():
				if u["team"] == team and u["hp"] < u["max_hp"] and u["pos"].distance_to(b["pos"]) <= h_rad:
					u["hp"] = minf(u["max_hp"], u["hp"] + h_rate)

		# Defensive fire (Town Center, Watch Tower, Castle)
		var atk: float = float(st.get("attack", 0.0))
		if atk > 0.0 and global_peace_timer <= 0.0 and team != GameData.TEAM_EDOIA:
			b["attack_cd"] = maxf(0.0, b["attack_cd"] - dt)
			if b["attack_cd"] <= 0.0:
				var foe: Dictionary = _find_nearest_enemy_unit(team, b["pos"], float(st["range"]), false)
				if not foe.is_empty():
					b["attack_cd"] = float(st["attack_rate"])
					projectiles.append({
						"kind": "arrow", "team": team, "source_id": -1,
						"from": b["pos"], "pos": b["pos"], "to": foe["pos"],
						"t": 0.0, "dur": maxf(0.22, b["pos"].distance_to(foe["pos"]) / 30.0),
						"arc": 3.4, "dmg": atk, "bldg_dmg": atk * 0.5, "splash": 0.0, "burn": false,
						"target_uid": foe["id"],
					})

		# Training queue
		if b["queue"].size() > 0:
			var item: Dictionary = b["queue"][0]
			item["time"] -= dt
			if item["time"] <= 0.0:
				b["queue"].pop_front()
				var spawn_p: Vector2 = _clamp_pos(b["pos"] + (b["rally"] - b["pos"]).normalized() * (b["radius"] + 1.8))
				var uid: int = _spawn_unit(team, item["kind"], spawn_p)
				# Kitsune / Oni alignment shifts on divine or demonic unit training!
				var u_spec: Dictionary = GameData.UNITS[item["kind"]]
				if item["kind"] == "sohei":
					modify_alignment(team, 14.0, "Призыв Монаха Сохэя")
				elif item["kind"] == "uesugi_yamabushi":
					modify_alignment(team, 18.0, "Призыв Оммёдзи Ямабуси")
				elif item["kind"] == "hero_dzumamoto":
					modify_alignment(team, 45.0, "Призыв Посланника Солнца")
				elif item["kind"] == "hero_onijutsu":
					modify_alignment(team, -50.0, "Призыв Демона Онидзюцу")
				elif u_spec.get("is_demon", false):
					modify_alignment(team, -float(u_spec.get("oni_gain", 20.0)), "Призыв демона")
				if b["rally"].distance_to(spawn_p) > 2.0:
					cmd_move(team, [uid], b["rally"], false)
				_recompute_pop()

	for bid in dead_bldgs:
		vfx_emitted.emit({"kind": "collapse", "pos": buildings[bid]["pos"]})
		buildings.erase(bid)
		_recompute_pop()

func _update_units(dt: float) -> void:
	var dead_ids: Array[int] = []

	for uid in units.keys():
		var u: Dictionary = units[uid]
		if u["hp"] <= 0.0:
			dead_ids.append(uid)
			continue

		# Timers & status effects
		if u["lifetime"] > 0.0:
			u["lifetime"] -= dt
			if u["lifetime"] <= 0.0:
				# Dragon Kansai returns cleanly to Shiro!
				if u["kind"] == "kansai_dragon" and units.has(u["linked_rider_id"]):
					var rider: Dictionary = units[u["linked_rider_id"]]
					rider["is_dismounted"] = false
					rider["split_timer"] = 0.0
					rider["linked_dragon_id"] = -1
				dead_ids.append(uid)
				continue

		if u["is_dismounted"]:
			u["split_timer"] = maxf(0.0, u["split_timer"] - dt)
			if u["split_timer"] <= 0.0 or not units.has(u["linked_dragon_id"]):
				u["is_dismounted"] = false
				u["linked_dragon_id"] = -1

		u["attack_cd"] = maxf(0.0, u["attack_cd"] - dt)
		u["recoil_t"] = maxf(0.0, u["recoil_t"] - dt)
		u["flight_timer"] = maxf(0.0, u["flight_timer"] - dt)
		u["invuln_timer"] = maxf(0.0, u["invuln_timer"] - dt)
		u["buff_timer"] = maxf(0.0, u["buff_timer"] - dt)
		u["slow_timer"] = maxf(0.0, u["slow_timer"] - dt)
		u["stealth_timer"] = maxf(0.0, u["stealth_timer"] - dt)
		u["stealth_cd"] = maxf(0.0, u["stealth_cd"] - dt)

		for sk_slot in u["skill_cd"].keys():
			if u["skill_cd"][sk_slot] > 0.0:
				u["skill_cd"][sk_slot] = maxf(0.0, u["skill_cd"][sk_slot] - dt)

		if u["burn_timer"] > 0.0:
			u["burn_timer"] = maxf(0.0, u["burn_timer"] - dt)
			if u["invuln_timer"] <= 0.0 and u["team"] != GameData.TEAM_EDOIA:
				u["hp"] -= u["burn_dps"] * dt

		var st: Dictionary = GameData.UNITS[u["kind"]]
		var regen: float = float(st.get("regen", 0.0))
		if players.has(u["team"]) and get_kitsune_score(u["team"]) >= 400.0:
			regen += 2.5
		if regen > 0.0 and u["hp"] < u["max_hp"]:
			u["hp"] = minf(u["max_hp"], u["hp"] + regen * dt)

		# Monk healing aura
		var m_heal_r: float = float(st.get("heal_radius", 0.0))
		if m_heal_r > 0.0:
			var hr: float = float(st.get("heal_rate", 0.0)) * dt
			for ally in units.values():
				if ally["team"] == u["team"] and ally["hp"] < ally["max_hp"] and ally["pos"].distance_to(u["pos"]) <= m_heal_r:
					ally["hp"] = minf(ally["max_hp"], ally["hp"] + hr)

		# Active windup (animation-synced projectile/strike release!)
		if u["windup"] > 0.0:
			u["windup"] -= dt
			if not u["windup_fired"] and u["windup"] <= 0.0:
				u["windup_fired"] = true
				_execute_attack_release(u)
			continue

		# State machine
		var state: String = u["state"]
		if state == "move" or state == "attack_move":
			if state == "attack_move" and global_peace_timer <= 0.0 and u["attack"] > 0.0:
				var foe: Dictionary = _find_nearest_enemy_unit(u["team"], u["pos"], maxf(10.0, u["range"] + 4.0), false)
				if not foe.is_empty():
					u["target_unit"] = foe["id"]
					u["state"] = "attack"
					continue
			if _move_toward(u, u["target_pos"], dt, 0.75):
				u["state"] = "idle"
				u["anim"] = "Idle"
		elif state == "build":
			if not buildings.has(u["target_bldg"]) or buildings[u["target_bldg"]]["built"]:
				u["state"] = "idle"
				u["target_bldg"] = -1
			else:
				var b: Dictionary = buildings[u["target_bldg"]]
				if u["pos"].distance_to(b["pos"]) <= b["radius"] + 1.8:
					u["yaw"] = atan2(b["pos"].x - u["pos"].x, b["pos"].y - u["pos"].y)
					u["anim"] = "Attack"
					var bt: float = maxf(1.0, float(GameData.BUILDINGS[b["kind"]]["build_time"]))
					b["progress"] = minf(1.0, b["progress"] + dt / bt)
					b["hp"] = minf(b["max_hp"], b["hp"] + (b["max_hp"] / bt) * dt)
					if b["progress"] >= 1.0:
						b["built"] = true
						b["hp"] = b["max_hp"]
						u["state"] = "idle"
						if b["kind"] == "shrine":
							modify_alignment(b["team"], 35.0, "Построено Святилище Дзиндзя")
						elif b["kind"] == "hero_altar":
							modify_alignment(b["team"], 25.0, "Построен Алтарь Героев")
						elif b["kind"] == "demon_barracks":
							modify_alignment(b["team"], -40.0, "Воздвигнута Казарма Демонов")
						elif b["kind"] == "farm" and int(b.get("farmer_id", -1)) == -1:
							b["farmer_id"] = u["id"]
							u["state"] = "farm"
							u["target_bldg"] = b["id"]
						_recompute_pop()
				else:
					_move_toward(u, b["pos"], dt, b["radius"] + 1.5)
		elif state == "farm":
			_step_farm(u, dt)
		elif state == "pray":
			if not buildings.has(u["target_bldg"]) or not buildings[u["target_bldg"]]["built"]:
				u["state"] = "idle"
				u["target_bldg"] = -1
			else:
				var sb: Dictionary = buildings[u["target_bldg"]]
				if u["pos"].distance_to(sb["pos"]) <= sb["radius"] + 2.2:
					u["yaw"] = atan2(sb["pos"].x - u["pos"].x, sb["pos"].y - u["pos"].y)
					u["anim"] = "Idle"
					var prayer_mult: float = 1.4 if get_kitsune_score(u["team"]) >= 200.0 else 1.0
					modify_alignment(u["team"], 2.5 * dt, "")
					if players.has(u["team"]):
						players[u["team"]]["spirit"] = minf(players[u["team"]]["max_spirit"], players[u["team"]]["spirit"] + 0.85 * prayer_mult * dt)
				else:
					_move_toward(u, sb["pos"], dt, sb["radius"] + 1.8)
		elif state == "gather":
			_step_gather(u, dt)
		elif state == "attack":
			_step_attack(u, dt)
		else:
			# Idle auto-acquire nearby enemies (except pacifists/animals/quest wife)
			u["anim"] = "Idle"
			if u["attack"] > 0.0 and global_peace_timer <= 0.0 and u["team"] != GameData.TEAM_EDOIA:
				if u["kind"] == "quest_samurai" and samurai_quest["berserk_team"] < 0:
					continue
				var aggro_r: float = maxf(10.0, u["range"] + 3.0)
				if u["kind"] == "bandit_raider":
					aggro_r = 9.5
				elif u["kind"] == "shumon_rider" and not u["is_raider"]:
					aggro_r = 12.0
				var foe: Dictionary = _find_nearest_enemy_unit(u["team"], u["pos"], aggro_r, false)
				if not foe.is_empty():
					u["target_unit"] = foe["id"]
					u["state"] = "attack"

	# Soft unit-unit separation so armies never stack into one blob
	var u_list: Array = units.values()
	var n_u: int = u_list.size()
	for i in range(n_u):
		var a: Dictionary = u_list[i]
		if a["is_flying"] or a["flight_timer"] > 0.0:
			continue
		for j in range(i + 1, n_u):
			var b: Dictionary = u_list[j]
			if b["is_flying"] or b["flight_timer"] > 0.0:
				continue
			var diff: Vector2 = a["pos"] - b["pos"]
			var min_d: float = (a["radius"] + b["radius"]) * 0.92
			var d2: float = diff.length_squared()
			if d2 > 0.0001 and d2 < min_d * min_d:
				var d: float = sqrt(d2)
				var push: Vector2 = (diff / d) * ((min_d - d) * 0.42)
				a["pos"] = _clamp_pos(a["pos"] + push)
				b["pos"] = _clamp_pos(b["pos"] - push)

	# Process deaths + SHIRO <-> KANSAI FATE-LINK!
	var extra_dead: Array[int] = []
	for uid in dead_ids:
		if not units.has(uid):
			continue
		var u: Dictionary = units[uid]
		# Fate-link: if Shiro dies while separated, Dragon Kansai ALSO immediately dies!
		if u["kind"] == "hero_shiro" and u["linked_dragon_id"] != -1 and units.has(u["linked_dragon_id"]):
			extra_dead.append(u["linked_dragon_id"])
			if u["team"] == local_team:
				toast_emitted.emit("Широ пал — верный дракон Кансай погиб вместе с ним!", "warn")
		if u["kind"] == "kansai_dragon" and units.has(u["linked_rider_id"]):
			var rider: Dictionary = units[u["linked_rider_id"]]
			rider["is_dismounted"] = false
			rider["split_timer"] = 0.0
			rider["linked_dragon_id"] = -1
		vfx_emitted.emit({"kind": "death", "pos": u["pos"], "team": u["team"]})

	for eid in extra_dead:
		if not dead_ids.has(eid):
			dead_ids.append(eid)

	for uid in dead_ids:
		units.erase(uid)

	if dead_ids.size() > 0:
		_recompute_pop()

func _move_toward(u: Dictionary, dst: Vector2, dt: float, stop_r: float) -> bool:
	var diff: Vector2 = dst - u["pos"]
	var dist: float = diff.length()
	if dist <= stop_r:
		return true
	var dir: Vector2 = diff / dist
	var spd: float = u["speed"]
	if players.has(u["team"]) and get_oni_score(u["team"]) >= 400.0 and _is_demonic_unit(u["kind"]):
		spd *= 1.25
	if u["flight_timer"] > 0.0:
		spd *= 1.5
	if u["buff_timer"] > 0.0:
		spd *= 1.4
	if u["stealth_timer"] > 0.0:
		spd *= 1.2
	if u["slow_timer"] > 0.0:
		spd *= 0.55

	var next_p: Vector2 = _clamp_pos(u["pos"] + dir * minf(dist, spd * dt))
	var can_fly: bool = u["is_flying"] or u["flight_timer"] > 0.0
	if not can_fly and map_gen.is_water(next_p.x, next_p.y):
		# Slide along riverbank toward nearest ford
		var slide1: Vector2 = _clamp_pos(u["pos"] + dir.rotated(0.75) * spd * dt)
		var slide2: Vector2 = _clamp_pos(u["pos"] + dir.rotated(-0.75) * spd * dt)
		if not map_gen.is_water(slide1.x, slide1.y):
			next_p = slide1
		elif not map_gen.is_water(slide2.x, slide2.y):
			next_p = slide2
		else:
			return false
	u["pos"] = next_p
	u["yaw"] = atan2(dir.x, dir.y)
	u["anim"] = "Fly" if can_fly else "Walk"
	return false

func _step_farm(u: Dictionary, dt: float) -> void:
	var cap: float = 12.0
	if u["carry_amt"] >= cap:
		var drop: Dictionary = _find_nearest_dropoff(u["team"], u["pos"], "food")
		if drop.is_empty():
			u["state"] = "idle"
			return
		if _move_toward(u, drop["pos"], dt, drop["radius"] + 1.6):
			if players.has(u["team"]):
				players[u["team"]]["food"] += u["carry_amt"]
			u["carry_amt"] = 0.0
		return

	var fid: int = u["target_bldg"]
	if not buildings.has(fid) or buildings[fid]["kind"] != "farm" or buildings[fid]["farm_food"] <= 0.1:
		u["state"] = "idle"
		u["target_bldg"] = -1
		return
	var fb: Dictionary = buildings[fid]
	# Strictly enforce single farmer ownership!
	if int(fb.get("farmer_id", -1)) != u["id"]:
		if int(fb.get("farmer_id", -1)) == -1:
			fb["farmer_id"] = u["id"]
		else:
			u["state"] = "idle"
			u["target_bldg"] = -1
			return

	if _move_toward(u, fb["pos"], dt, 1.5):
		u["anim"] = "Attack"
		u["carry_kind"] = "food"
		var rate: float = 2.4 * dt
		if players.has(u["team"]) and get_kitsune_score(u["team"]) >= 200.0:
			rate *= 1.30
		var taken: float = minf(rate, minf(fb["farm_food"], cap - u["carry_amt"]))
		fb["farm_food"] -= taken
		u["carry_amt"] += taken
		if fb["farm_food"] <= 0.1:
			buildings.erase(fid)
			u["target_bldg"] = -1
			u["state"] = "idle"

func _step_gather(u: Dictionary, dt: float) -> void:
	var cap: float = 12.0
	if u["carry_amt"] >= cap:
		var drop: Dictionary = _find_nearest_dropoff(u["team"], u["pos"], u["carry_kind"])
		if drop.is_empty():
			u["state"] = "idle"
			return
		if _move_toward(u, drop["pos"], dt, drop["radius"] + 1.6):
			if players.has(u["team"]):
				players[u["team"]][u["carry_kind"]] += u["carry_amt"]
			u["carry_amt"] = 0.0
		return

	if not resources.has(u["target_res"]):
		# Auto-find another nearby resource of same type
		var best_id: int = -1
		var best_d: float = 28.0
		for r in resources.values():
			if u["carry_kind"] != "" and r["res_type"] != u["carry_kind"]:
				continue
			var d: float = u["pos"].distance_to(r["pos"])
			if d < best_d:
				best_d = d
				best_id = r["id"]
		if best_id >= 0:
			u["target_res"] = best_id
		else:
			u["state"] = "idle"
			return

	var res: Dictionary = resources[u["target_res"]]
	if _move_toward(u, res["pos"], dt, res["radius"] + 1.2):
		u["yaw"] = atan2(res["pos"].x - u["pos"].x, res["pos"].y - u["pos"].y)
		u["anim"] = "Attack"
		u["carry_kind"] = res["res_type"]
		var rate: float = 2.6 * dt
		if players.has(u["team"]) and get_kitsune_score(u["team"]) >= 200.0:
			rate *= 1.30
		var taken: float = minf(rate, minf(res["amount"], cap - u["carry_amt"]))
		res["amount"] -= taken
		u["carry_amt"] += taken
		if res["amount"] <= 0.1:
			resources.erase(res["id"])

func _step_attack(u: Dictionary, dt: float) -> void:
	var target_pos: Vector2 = Vector2.ZERO
	var target_rad: float = 0.5
	var valid: bool = false

	if u["target_unit"] != -1 and units.has(u["target_unit"]):
		var tu: Dictionary = units[u["target_unit"]]
		if tu["team"] == GameData.TEAM_EDOIA:
			_trigger_sunmo_block(tu["pos"], u["team"])
			u["state"] = "idle"
			return
		if global_peace_timer > 0.0 and not GameData.UNITS[tu["kind"]].get("is_animal", false):
			u["state"] = "idle"
			return
		target_pos = tu["pos"]
		target_rad = tu["radius"]
		valid = true
	elif u["target_bldg"] != -1 and buildings.has(u["target_bldg"]):
		var tb: Dictionary = buildings[u["target_bldg"]]
		if tb["team"] == GameData.TEAM_EDOIA:
			_trigger_sunmo_block(tb["pos"], u["team"])
			u["state"] = "idle"
			return
		if global_peace_timer > 0.0:
			u["state"] = "idle"
			return
		target_pos = tb["pos"]
		target_rad = tb["radius"]
		valid = true

	if not valid:
		u["target_unit"] = -1
		u["target_bldg"] = -1
		u["state"] = "idle"
		return

	var dist: float = u["pos"].distance_to(target_pos)
	var is_villager_hunt: bool = (
		u["kind"] == "villager"
		and u["target_unit"] != -1
		and units.has(u["target_unit"])
		and bool(GameData.UNITS[units[u["target_unit"]]["kind"]].get("is_animal", false))
	)
	var base_range: float = 8.5 if is_villager_hunt else u["range"]
	var eff_range: float = base_range + target_rad + u["radius"] * 0.4
	if dist > eff_range:
		_move_toward(u, target_pos, dt, eff_range * 0.9)
		return

	var dir: Vector2 = (target_pos - u["pos"]).normalized()
	if dir.length() > 0.01:
		u["yaw"] = atan2(dir.x, dir.y)

	if u["attack_cd"] <= 0.0:
		var rate: float = u["attack_rate"]
		if players.has(u["team"]) and players[u["team"]]["civ"] == "oda" and GameData.UNITS[u["kind"]].has("proj"):
			rate *= 0.85
		if u["buff_timer"] > 0.0:
			rate *= 0.72
		u["attack_cd"] = rate
		u["windup"] = maxf(0.12, rate * u["hit_timing"])
		u["windup_fired"] = false
		u["attack_seq"] += 1
		u["anim"] = "Attack"
	else:
		u["anim"] = "Idle"

func _execute_attack_release(u: Dictionary) -> void:
	var st: Dictionary = GameData.UNITS[u["kind"]]
	var dmg: float = u["attack"]
	if players.has(u["team"]):
		if get_kitsune_score(u["team"]) >= 400.0:
			dmg *= 1.22
		if get_oni_score(u["team"]) >= 400.0 and _is_demonic_unit(u["kind"]):
			dmg *= 1.35
	if u["buff_timer"] > 0.0:
		dmg *= 1.4
	if u["stealth_timer"] > 0.0:
		dmg *= 1.65
		u["stealth_timer"] = 0.0
	if u["is_hero"] and players.has(u["team"]):
		dmg *= (1.0 + float(players[u["team"]]["hero_level"] - 1) * 0.12)
	if u["kind"] == "ozutsu":
		u["recoil_t"] = 0.45

	var has_proj: bool = st.has("proj")
	var tgt_pos: Vector2 = Vector2.ZERO
	var tgt_uid: int = u["target_unit"]
	var tgt_bid: int = u["target_bldg"]

	if tgt_uid != -1 and units.has(tgt_uid):
		var tu: Dictionary = units[tgt_uid]
		tgt_pos = tu["pos"]
		var bonus: float = 0.0
		for cls in GameData.UNITS[tu["kind"]]["classes"]:
			bonus += float(st["bonus_vs"].get(cls, 0.0))
		# Villagers throw hunting spears at wild animals from afar!
		if u["kind"] == "villager" and bool(GameData.UNITS[tu["kind"]].get("is_animal", false)):
			projectiles.append({
				"kind": "hunting_spear", "team": u["team"], "source_id": u["id"],
				"from": u["pos"], "pos": u["pos"], "to": tgt_pos,
				"t": 0.0, "dur": maxf(0.18, u["pos"].distance_to(tgt_pos) / 24.0),
				"arc": 1.8, "dmg": 18.0, "bldg_dmg": 4.0, "splash": 0.0, "burn": false,
				"target_uid": tgt_uid,
			})
			return
		if has_proj:
			projectiles.append({
				"kind": st["proj"], "team": u["team"], "source_id": u["id"],
				"from": u["pos"], "pos": u["pos"], "to": tgt_pos,
				"t": 0.0, "dur": maxf(0.16, u["pos"].distance_to(tgt_pos) / float(st.get("proj_speed", 26.0))),
				"arc": 4.2 if st["proj"] == "cannonball" else 2.2,
				"dmg": dmg + bonus, "bldg_dmg": dmg + float(st["bonus_vs"].get("building", 0.0)),
				"splash": float(st.get("splash", 0.0)), "burn": u["kind"] == "hero_onijutsu" or st["proj"] == "fireball",
				"target_uid": tgt_uid,
			})
			if u["kind"] == "ozutsu":
				vfx_emitted.emit({"kind": "cannon_muzzle", "pos": u["pos"]})
		else:
			_damage_unit(tu, dmg + bonus, u["team"], u["id"])
			if u["kind"] == "hero_onijutsu":
				tu["burn_timer"] = 4.0
				tu["burn_dps"] = 8.0
			# Shumon Raiders steal food & gold when killing villagers!
			if u["kind"] == "shumon_rider" and tu["kind"] == "villager" and tu["hp"] <= 0.0 and players.has(tu["team"]):
				var vp: Dictionary = players[tu["team"]]
				vp["food"] = maxf(0.0, vp["food"] - 45.0)
				vp["gold"] = maxf(0.0, vp["gold"] - 35.0)
				if tu["team"] == local_team:
					toast_emitted.emit("Шумоны убили крестьянина и украли 45 пищи и 35 золота!", "warn")
	elif tgt_bid != -1 and buildings.has(tgt_bid):
		var tb: Dictionary = buildings[tgt_bid]
		tgt_pos = tb["pos"]
		var b_dmg: float = dmg + float(st["bonus_vs"].get("building", 0.0))
		if has_proj:
			projectiles.append({
				"kind": st["proj"], "team": u["team"], "source_id": u["id"],
				"from": u["pos"], "pos": u["pos"], "to": tgt_pos,
				"t": 0.0, "dur": maxf(0.18, u["pos"].distance_to(tgt_pos) / float(st.get("proj_speed", 26.0))),
				"arc": 4.6 if st["proj"] == "cannonball" else 2.2,
				"dmg": dmg, "bldg_dmg": b_dmg,
				"splash": float(st.get("splash", 0.0)), "burn": st["proj"] == "fireball",
				"target_bid": tgt_bid,
			})
			if u["kind"] == "ozutsu":
				vfx_emitted.emit({"kind": "cannon_muzzle", "pos": u["pos"]})
		else:
			_damage_building(tb, b_dmg, u["team"], u["id"])

func _update_projectiles(dt: float) -> void:
	var keep: Array[Dictionary] = []
	for p in projectiles:
		p["t"] += dt / maxf(0.05, p["dur"])
		if p["t"] < 0.0:
			keep.append(p)
			continue
		if p.has("target_uid") and units.has(p["target_uid"]):
			p["to"] = units[p["target_uid"]]["pos"]
		var frac: float = clampf(p["t"], 0.0, 1.0)
		p["pos"] = p["from"].lerp(p["to"], frac)
		if p["t"] >= 1.0:
			var splash: float = float(p.get("splash", 0.0))
			if splash > 0.1:
				_apply_aoe_damage(p["team"], p["to"], splash, p["dmg"], p["bldg_dmg"], p["burn"], p["source_id"])
				vfx_emitted.emit({"kind": "explosion" if p["kind"] in ["cannonball", "fireball"] else "arrow_impact", "pos": p["to"], "radius": splash})
			else:
				if p.has("target_uid") and units.has(p["target_uid"]):
					_damage_unit(units[p["target_uid"]], p["dmg"], p["team"], p["source_id"])
				elif p.has("target_bid") and buildings.has(p["target_bid"]):
					_damage_building(buildings[p["target_bid"]], p["bldg_dmg"], p["team"], p["source_id"])
		else:
			keep.append(p)
	projectiles = keep

func _apply_aoe_damage(team: int, center: Vector2, radius: float, unit_dmg: float, bldg_dmg: float, burn: bool, src_id: int = -1) -> void:
	if global_peace_timer > 0.0:
		return
	for u in units.values():
		if _are_enemies(team, u["team"]) and u["pos"].distance_to(center) <= radius + u["radius"]:
			if u["team"] == GameData.TEAM_EDOIA:
				_trigger_sunmo_block(u["pos"], team)
				continue
			_damage_unit(u, unit_dmg, team, src_id)
			if burn:
				u["burn_timer"] = 4.0
				u["burn_dps"] = 7.0
	for b in buildings.values():
		if _are_enemies(team, b["team"]) and b["pos"].distance_to(center) <= radius + b["radius"]:
			if b["team"] == GameData.TEAM_EDOIA:
				_trigger_sunmo_block(b["pos"], team)
				continue
			_damage_building(b, bldg_dmg, team, src_id)

func _damage_unit(u: Dictionary, raw_dmg: float, attacker_team: int, attacker_id: int) -> void:
	if u["team"] == GameData.TEAM_EDOIA:
		_trigger_sunmo_block(u["pos"], attacker_team)
		return
	if u["invuln_timer"] > 0.0:
		return
	var arm: float = minf(u["melee_armor"], u["pierce_armor"])
	var final_d: float = maxf(2.0, raw_dmg - arm * 0.6)
	u["hp"] -= final_d

	# Oni 400 passive: 20% demonic lifesteal!
	if attacker_id != -1 and units.has(attacker_id) and players.has(attacker_team):
		var att_u: Dictionary = units[attacker_id]
		if get_oni_score(attacker_team) >= 400.0 and _is_demonic_unit(att_u["kind"]):
			att_u["hp"] = minf(att_u["max_hp"], att_u["hp"] + final_d * 0.20)

	# Immediate long-range counter-aggro (fixes Ozutsu 24m sniping uncontested!)
	if attacker_id != -1 and units.has(attacker_id) and u["attack"] > 0.0:
		if u["state"] == "idle":
			u["state"] = "attack"
			u["target_unit"] = attacker_id
		# Alert nearby friendly defenders within 14m!
		for ally in units.values():
			if ally["team"] == u["team"] and ally["state"] == "idle" and ally["attack"] > 0.0:
				if ally["pos"].distance_to(u["pos"]) <= 14.0:
					ally["state"] = "attack"
					ally["target_unit"] = attacker_id

	# On-death hooks: hunting, XP, Villager slaughter (+Oni), Quest Wife Sabotage (+200g +85 Oni), Homestead Pillage!
	if u["hp"] <= 0.0:
		var st: Dictionary = GameData.UNITS[u["kind"]]
		if st.get("is_animal", false) and players.has(attacker_team):
			players[attacker_team]["food"] += float(st.get("food_yield", 160.0))
		if players.has(attacker_team):
			_grant_hero_xp(attacker_team, 35.0 if st.get("is_hero", false) else 14.0)
			if u["kind"] == "villager":
				modify_alignment(attacker_team, -18.0, "Убийство крестьянина")
			elif u["kind"] == "quest_wife":
				# SABOTAGE BONUS: Killing Samurai's Wife grants +200 Gold, +85 Oni (-85 Kitsune)!
				players[attacker_team]["gold"] += 200.0
				samurai_quest["saboteur_team"] = attacker_team
				modify_alignment(attacker_team, -85.0, "Убийство жены самурая (+200 Золота)")
				_broadcast_quest(
					"САБОТАЖ КВЕСТА · ЖЕНА САМУРАЯ УБИТА!",
					"%s вероломно убил жену самурая, сорвав задание! (+200 Золота, +85 шкалы Они, -85 Кицунэ!)" % players[attacker_team]["name"],
					attacker_team,
					u["pos"]
				)
			elif u["kind"] == "homestead_villager":
				for h in homesteads:
					if h["villager_id"] == u["id"] and h["state"] == "open":
						_pillage_homestead(h, attacker_team)
						break

func _damage_building(b: Dictionary, raw_dmg: float, attacker_team: int, attacker_id: int) -> void:
	if b["team"] == GameData.TEAM_EDOIA:
		_trigger_sunmo_block(b["pos"], attacker_team)
		return
	b["hp"] -= maxf(2.0, raw_dmg)
	if b["hp"] <= 0.0 and b["team"] == GameData.TEAM_QUEST and players.has(attacker_team):
		for h in homesteads:
			if h["state"] == "open" and (h["house_id"] == b["id"] or h["farm_id"] == b["id"]):
				_pillage_homestead(h, attacker_team)
				break
	# Defenders near a bombarded castle/building IMMEDIATELY rally to counter-attack Ozutsu!
	if attacker_id != -1 and units.has(attacker_id):
		for ally in units.values():
			if ally["team"] == b["team"] and ally["state"] == "idle" and ally["attack"] > 0.0:
				if ally["pos"].distance_to(b["pos"]) <= 22.0:
					ally["state"] = "attack"
					ally["target_unit"] = attacker_id

func _grant_hero_xp(team: int, xp: float) -> void:
	var p: Dictionary = players[team]
	if p["hero_level"] >= 10:
		return
	p["hero_xp"] += xp
	var need: float = 100.0 + float(p["hero_level"] - 1) * 65.0
	if p["hero_xp"] >= need:
		p["hero_xp"] -= need
		p["hero_level"] += 1
		for u in units.values():
			if u["team"] == team and u["is_hero"]:
				u["max_hp"] += 45.0
				u["hp"] = minf(u["max_hp"], u["hp"] + 90.0)
				vfx_emitted.emit({"kind": "level_up", "pos": u["pos"]})
		if team == local_team:
			toast_emitted.emit("Ваш Герой достиг %d уровня!" % p["hero_level"], "info")

func _trigger_sunmo_block(pos: Vector2, attacker_team: int) -> void:
	vfx_emitted.emit({"kind": "sunmo_block", "pos": pos})
	if attacker_team == local_team:
		toast_emitted.emit("Щит богини Суньмо! Мирный город Эдуя абсолютно неуязвим.", "info")

# ==================== STORY QUESTS & GLOBAL PLAYER NOTIFICATIONS ====================

func _broadcast_quest(title: String, body: String, team: int, pos: Vector2) -> void:
	# Notify ALL players on the map about quest progress/completion!
	global_quest_banner.emit(title, body, team, pos)

func _update_quests(dt: float) -> void:
	# ---- QUEST 1: SAMURAI & CAPTIVE WIFE ----
	var sq: Dictionary = samurai_quest
	var sam_alive: bool = units.has(sq["samurai_id"])
	var wife_alive: bool = units.has(sq["wife_id"])

	if sq["phase"] == "unmet" and sam_alive:
		var sam: Dictionary = units[sq["samurai_id"]]
		for u in units.values():
			if not GameData.is_playable_team(u["team"]):
				continue
			if u["pos"].distance_to(sam["pos"]) <= 9.5:
				var t: int = u["team"]
				if not players[t]["is_ai"] and not sq["dialog_shown_to"].has(t):
					sq["dialog_shown_to"][t] = true
					quest_dialog_requested.emit(
						"samurai",
						"Просьба благородного Самурая",
						"«Путник! Бандиты-ронины похитили мою жену и увели её в лесное логово. Перебей разбойников и верни её живой в мою усадьбу — я щедро вознагражу твой клан! Но если она погибнет — мой клинок обрушится на виновных!»",
						t
					)
				elif players[t]["is_ai"]:
					accept_quest("samurai", t)
				break

	if sq["phase"] in ["unmet", "accepted"]:
		# Check if all bandits at Bandit Camp are defeated!
		var bandits_left: int = 0
		for bid in sq["bandit_ids"]:
			if units.has(bid):
				bandits_left += 1
		if bandits_left == 0 and wife_alive:
			var wife: Dictionary = units[sq["wife_id"]]
			var rescuer: int = sq["active_team"]
			var best_d: float = 24.0
			for u in units.values():
				if GameData.is_playable_team(u["team"]) and u["pos"].distance_to(wife["pos"]) < best_d:
					best_d = u["pos"].distance_to(wife["pos"])
					rescuer = u["team"]
			if rescuer >= 0:
				sq["phase"] = "wife_freed"
				sq["active_team"] = rescuer
				wife["team"] = rescuer
				_broadcast_quest(
					"ЖЕНА САМУРАЯ ОСВОБОЖДЕНА!",
					"%s перебил бандитов и освободил пленницу! Теперь её ведут обратно к усадьбе самурая." % players[rescuer]["name"],
					rescuer,
					wife["pos"]
				)

	if sq["phase"] in ["accepted", "wife_freed"] and not wife_alive:
		sq["phase"] = "failed"
		var culprit: int = int(sq.get("saboteur_team", sq["active_team"]))
		sq["berserk_team"] = culprit
		var cname: String = players[culprit]["name"] if players.has(culprit) else "Неизвестный клан"
		_broadcast_quest(
			"КВЕСТ ПРОВАЛЕН · ЯРОСТЬ САМУРАЯ!",
			"Жена самурая погибла по вине %s! Обезумевший самурай бросился в бой мстить!" % cname,
			culprit,
			sq["house_pos"]
		)
		if sam_alive and players.has(sq["berserk_team"]):
			var sam: Dictionary = units[sq["samurai_id"]]
			sam["team"] = GameData.TEAM_SHUMON
			sam["attack"] = 48.0
			sam["max_hp"] = 780.0
			sam["hp"] = 780.0
			sam["state"] = "attack_move"
			sam["target_pos"] = map_gen.spawn_points[sq["berserk_team"]]

	if sq["phase"] == "wife_freed" and wife_alive and sam_alive:
		var wife: Dictionary = units[sq["wife_id"]]
		var sam: Dictionary = units[sq["samurai_id"]]
		# Wife automatically walks back to her husband's grand Yashiki!
		if wife["state"] == "idle":
			wife["state"] = "move"
			wife["target_pos"] = sq["house_pos"] + Vector2(0.0, 5.5)
		if wife["pos"].distance_to(sam["pos"]) <= 5.5:
			sq["phase"] = "completed"
			sq["completed_team"] = sq["active_team"]
			var p: Dictionary = players[sq["completed_team"]]
			p["gold"] += 380.0
			p["food"] += 380.0
			p["wood"] += 260.0
			p["stone"] += 220.0
			p["spirit"] = minf(p["max_spirit"], p["spirit"] + 100.0)
			modify_alignment(sq["completed_team"], 115.0, "Спасение жены самурая")
			# Spawn white horse carrying Samurai + Wife off the map!
			departing_riders.append({
				"pos": sam["pos"],
				"dir": (sam["pos"] - Vector2.ZERO).normalized(),
				"t": 0.0,
			})
			units.erase(sq["samurai_id"])
			units.erase(sq["wife_id"])
			_broadcast_quest(
				"КВЕСТ ВЫПОЛНЕН · СПАСЕНИЕ ЖЕНЫ САМУРАЯ!",
				"%s благополучно вернул жену самураю (+115 Кицунэ)! Вознаградив спасителей, супруги ускакали прочь на белом коне." % p["name"],
				sq["completed_team"],
				sq["house_pos"]
			)

	# ---- QUEST 2: EDOIA PACIFISTS & SHUMON NOMADS ----
	var eq: Dictionary = edoia_quest
	if eq["phase"] == "unmet" and units.has(eq["elder_id"]):
		var elder: Dictionary = units[eq["elder_id"]]
		for u in units.values():
			if not GameData.is_playable_team(u["team"]):
				continue
			if u["pos"].distance_to(elder["pos"]) <= 12.5:
				var t: int = u["team"]
				if not players[t]["is_ai"] and not eq["dialog_shown_to"].has(t):
					eq["dialog_shown_to"][t] = true
					quest_dialog_requested.emit(
						"edoia",
						"Просьба мирного племени Эдуя",
						"«Благословение богини Суньмо хранит наш город под нерушимым куполом, но религия запрещает нам воевать. Жестокие всадники-Шумоны готовят набеги на всю долину после 10-й минуты! Уничтожь их лагерь — и ты обретёшь Дар Суньмо: власть остановить все войны на 30 секунд!»",
						t
					)
				elif players[t]["is_ai"]:
					accept_quest("edoia", t)
				break

	if eq["phase"] != "completed":
		var sh_alive: int = 0
		for uid in eq["shumon_unit_ids"]:
			if units.has(uid):
				sh_alive += 1
		for bid in eq["shumon_bldg_ids"]:
			if buildings.has(bid):
				sh_alive += 1
		if sh_alive == 0:
			var winner: int = eq["active_team"]
			if winner < 0:
				winner = local_team
			# Find clan nearest to Shumon village if nobody formally accepted yet
			var best_d: float = 40.0
			for u in units.values():
				if GameData.is_playable_team(u["team"]) and u["pos"].distance_to(eq["shumon_pos"]) < best_d:
					best_d = u["pos"].distance_to(eq["shumon_pos"])
					winner = u["team"]
			eq["phase"] = "completed"
			eq["completed_team"] = winner
			if players.has(winner):
				players[winner]["has_sunmo_gift"] = true
				players[winner]["gold"] += 300.0
				players[winner]["spirit"] = minf(players[winner]["max_spirit"], players[winner]["spirit"] + 120.0)
				modify_alignment(winner, 120.0, "Освобождение племени Эдуя")
				_broadcast_quest(
					"КВЕСТ ВЫПОЛНЕН · ДАР БОГИНИ СУНЬМО!",
					"%s сокрушил деревню кочевников Шумонов (+120 Кицунэ) и получил Дар Суньмо [P] — 30 секунд всеобщего мира!" % players[winner]["name"],
					winner,
					eq["edoia_pos"]
				)
		elif match_time >= _shumon_raid_timer:
			_shumon_raid_timer = match_time + 75.0
			_launch_shumon_raid()

	# ---- MINI-QUESTS: 4 LONE PEASANT HOMESTEADS (HELP FOR KITSUNE OR PILLAGE FOR ONI!) ----
	for h in homesteads:
		if h["state"] != "open" or not units.has(h["villager_id"]):
			continue
		var hv: Dictionary = units[h["villager_id"]]
		for u in units.values():
			if not GameData.is_playable_team(u["team"]):
				continue
			if u["pos"].distance_to(hv["pos"]) <= 8.5:
				var t: int = u["team"]
				if not players[t]["is_ai"] and not h["dialog_shown_to"].has(t):
					h["dialog_shown_to"][t] = true
					var sp: Dictionary = h["spec"]
					homestead_dialog_requested.emit(
						h["id"], sp["title"], sp["request"], sp["help_label"], sp["pillage_label"], t
					)
				elif players[t]["is_ai"] and match_time > 90.0:
					# AI clans dynamically choose light (Kitsune) or dark (Oni)!
					if t % 2 == 0 and can_afford(t, h["spec"].get("help_cost", {})):
						resolve_homestead(h["id"], "help", t)
					else:
						resolve_homestead(h["id"], "pillage", t)
				break

func _launch_shumon_raid() -> void:
	var eq: Dictionary = edoia_quest
	eq["raids_launched"] += 1
	var target_team: int = (eq["raids_launched"] - 1) % player_count
	if not players.has(target_team) or players[target_team]["defeated"]:
		target_team = local_team
	var raid_dst: Vector2 = map_gen.spawn_points[target_team]
	for i in range(3):
		var ang: float = float(i) * TAU / 3.0
		var rid: int = _spawn_unit(GameData.TEAM_SHUMON, "shumon_rider", _clamp_pos(eq["shumon_pos"] + Vector2(cos(ang) * 4.5, sin(ang) * 4.5)))
		units[rid]["is_raider"] = true
		units[rid]["state"] = "attack_move"
		units[rid]["target_pos"] = raid_dst
		eq["shumon_unit_ids"].append(rid)
	_broadcast_quest(
		"НАБЕГ КОЧЕВНИКОВ ШУМОНОВ!",
		"Всадники Шумонов (анти-кавалерия) ринулись на деревню %s за золотом и едой!" % players[target_team]["name"],
		GameData.TEAM_SHUMON,
		raid_dst
	)

func _update_departing_riders(dt: float) -> void:
	var keep: Array[Dictionary] = []
	for dr in departing_riders:
		dr["t"] += dt
		var d: Vector2 = dr["dir"]
		if d.length() < 0.1:
			d = Vector2(-1.0, -1.0).normalized()
		dr["pos"] += d * 7.8 * dt
		if dr["pos"].length() < GameData.HALF_WORLD + 10.0 and dr["t"] < 26.0:
			keep.append(dr)
	departing_riders = keep

# ==================== AI CLANS ====================

func _run_ai_tick() -> void:
	for t in players.keys():
		var p: Dictionary = players[t]
		if not p["is_ai"] or p["defeated"]:
			continue
		var sp: Vector2 = map_gen.spawn_points[t]
		var my_tc: Dictionary = {}
		var has_dojo: bool = false
		var has_archery: bool = false
		var has_altar: bool = false
		var vills: Array[int] = []
		var army: Array[int] = []

		for b in buildings.values():
			if b["team"] != t:
				continue
			if b["kind"] == "town_center" and my_tc.is_empty():
				my_tc = b
			elif b["kind"] == "dojo":
				has_dojo = true
			elif b["kind"] == "archery":
				has_archery = true
			elif b["kind"] == "hero_altar":
				has_altar = true

		for u in units.values():
			if u["team"] != t:
				continue
			if u["kind"] == "villager":
				vills.append(u["id"])
			else:
				army.append(u["id"])

		# Keep villagers gathering
		for vid in vills:
			var v: Dictionary = units[vid]
			if v["state"] == "idle":
				var rid: int = _find_nearest_resource(v["pos"])
				if rid >= 0:
					cmd_gather(t, [vid], rid)

		# Train villagers up to 7
		if not my_tc.is_empty() and vills.size() < 7 and my_tc["queue"].is_empty():
			cmd_train(t, my_tc["id"], "villager")

		# Build House if near pop cap
		if p["pop"] >= p["pop_cap"] - 2 and vills.size() > 0:
			cmd_place_building(t, [vills[0]], "house", sp + Vector2(randf_range(-13.0, 13.0), randf_range(-13.0, 13.0)))

		# Build Dojo & Archery & Hero Altar
		if not has_dojo and vills.size() > 0 and can_afford(t, GameData.BUILDINGS["dojo"]["cost"]):
			cmd_place_building(t, [vills[0]], "dojo", sp + Vector2(9.0, 7.0))
		if p["age"] >= 2 and not has_archery and vills.size() > 0 and can_afford(t, GameData.BUILDINGS["archery"]["cost"]):
			cmd_place_building(t, [vills[0]], "archery", sp + Vector2(-9.0, -7.0))
		if p["age"] >= 2 and not has_altar and vills.size() > 0 and can_afford(t, GameData.BUILDINGS["hero_altar"]["cost"]):
			cmd_place_building(t, [vills[0]], "hero_altar", sp + Vector2(0.0, -11.0))

		# Age Up when ready
		if p["age"] < 4 and p["age_target"] == 0:
			cmd_age_up(t)

		# Train military & Hero
		for b in buildings.values():
			if b["team"] != t or not b["built"] or b["queue"].size() > 0:
				continue
			if b["kind"] == "dojo" and army.size() < 14:
				cmd_train(t, b["id"], "samurai" if p["age"] >= 2 else "ashigaru")
			elif b["kind"] == "archery" and army.size() < 14:
				cmd_train(t, b["id"], "yumi")
			elif b["kind"] == "hero_altar" and count_heroes(t) == 0:
				var h_pick: String = ["hero_onijutsu", "hero_dzumamoto", "hero_shiro"][t % 3]
				cmd_train(t, b["id"], h_pick)

		# Launch squad attack once AI has 6+ soldiers
		if army.size() >= 6 and global_peace_timer <= 0.0:
			var idle_army: Array[int] = []
			for aid in army:
				if units[aid]["state"] == "idle":
					idle_army.append(aid)
			if idle_army.size() >= 5:
				var tgt_t: int = (t + 1) % player_count
				cmd_move(t, idle_army, map_gen.spawn_points[tgt_t], true)

# ==================== UTILITIES ====================

func _update_fog() -> void:
	fog.clear_visibility()
	for u in units.values():
		if GameData.is_playable_team(u["team"]):
			fog.reveal_circle(u["team"], u["pos"].x, u["pos"].y, u["los"])
	for b in buildings.values():
		if GameData.is_playable_team(b["team"]):
			fog.reveal_circle(b["team"], b["pos"].x, b["pos"].y, b["los"])
	fog.commit_texture()

func _recompute_pop() -> void:
	for p in players.values():
		p["pop"] = 0
		p["pop_cap"] = 5
	for b in buildings.values():
		if players.has(b["team"]) and b["built"]:
			players[b["team"]]["pop_cap"] = min(GameData.MAX_POP_CAP, players[b["team"]]["pop_cap"] + int(GameData.BUILDINGS[b["kind"]]["pop_provide"]))
			for q in b["queue"]:
				players[b["team"]]["pop"] += int(GameData.UNITS[q["kind"]]["pop"])
	for u in units.values():
		if players.has(u["team"]):
			players[u["team"]]["pop"] += int(GameData.UNITS[u["kind"]]["pop"])

func _check_victory() -> void:
	if sandbox_mode or match_time < 8.0:
		return
	var alive_teams: Array[int] = []
	for t in players.keys():
		var has_any: bool = false
		for b in buildings.values():
			if b["team"] == t:
				has_any = true
				break
		if not has_any:
			for u in units.values():
				if u["team"] == t:
					has_any = true
					break
		players[t]["defeated"] = not has_any
		if has_any:
			alive_teams.append(t)
	if alive_teams.size() == 1:
		winner_team = alive_teams[0]
		match_ended.emit(winner_team, "%s объединил долину и стал Сёгуном!" % players[winner_team]["name"])

func _are_enemies(a: int, b: int) -> bool:
	if a == b:
		return false
	if a == GameData.TEAM_EDOIA or b == GameData.TEAM_EDOIA:
		return false
	if a == GameData.TEAM_QUEST or b == GameData.TEAM_QUEST:
		return false
	return true

func _find_nearest_enemy_unit(team: int, pos: Vector2, max_r: float, exclude_heroes: bool) -> Dictionary:
	var best: Dictionary = {}
	var best_d: float = max_r
	for u in units.values():
		if not _are_enemies(team, u["team"]):
			continue
		if u["stealth_timer"] > 0.0:
			continue
		if exclude_heroes and (u["is_hero"] or u["kind"] == "daimyo"):
			continue
		var d: float = pos.distance_to(u["pos"])
		if d < best_d:
			best_d = d
			best = u
	return best

func _find_nearest_dropoff(team: int, pos: Vector2, res_type: String) -> Dictionary:
	var best: Dictionary = {}
	var best_d: float = 9999.0
	for b in buildings.values():
		if b["team"] != team or not b["built"]:
			continue
		var drop: Array = GameData.BUILDINGS[b["kind"]]["dropoff"]
		if drop.has(res_type):
			var d: float = pos.distance_to(b["pos"])
			if d < best_d:
				best_d = d
				best = b
	return best

func _find_nearest_resource(pos: Vector2) -> int:
	var best_id: int = -1
	var best_d: float = 55.0
	for r in resources.values():
		var d: float = pos.distance_to(r["pos"])
		if d < best_d:
			best_d = d
			best_id = r["id"]
	return best_id

func _is_demonic_unit(kind: String) -> bool:
	if kind in ["demon_oni", "demon_tengu", "demon_kappa", "hero_onijutsu", "terracotta_warrior"]:
		return true
	return bool(GameData.UNITS.get(kind, {}).get("is_demon", false))

func _clamp_pos(p: Vector2) -> Vector2:
	var lim: float = GameData.HALF_WORLD - 5.0
	return Vector2(clampf(p.x, -lim, lim), clampf(p.y, -lim, lim))
