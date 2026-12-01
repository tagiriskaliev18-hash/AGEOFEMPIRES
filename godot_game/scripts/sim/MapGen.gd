class_name MapGen
extends RefCounted

const WATER_LEVEL: float = -0.35

var player_count: int = 2
var seed_val: int = 1337
var spawn_points: Array[Vector2] = []
var samurai_house_pos: Vector2 = Vector2.ZERO
var bandit_camp_pos: Vector2 = Vector2.ZERO
var edoia_city_pos: Vector2 = Vector2.ZERO
var shumon_village_pos: Vector2 = Vector2.ZERO
var homestead_positions: Array[Vector2] = []
var fords: Array[Vector2] = []

func configure(p_count: int, p_seed: int = 1337) -> void:
	player_count = clampi(p_count, 2, 5)
	seed_val = p_seed
	spawn_points.clear()
	fords.clear()

	# Balanced spawn topology on 252x252m valley map
	var ring_r: float = 82.0 if player_count >= 4 else 80.0
	if player_count == 2:
		spawn_points = [Vector2(-78.0, 74.0), Vector2(78.0, -74.0)]
		fords = [Vector2(0.0, 0.0), Vector2(-42.0, -40.0), Vector2(42.0, 40.0)]
		samurai_house_pos = Vector2(-56.0, -48.0)
		bandit_camp_pos = Vector2(-92.0, -86.0)
		edoia_city_pos = Vector2(58.0, 56.0)
		shumon_village_pos = Vector2(92.0, 88.0)
	elif player_count == 3:
		for i in range(3):
			var ang: float = deg_to_rad(135.0 + i * 120.0)
			spawn_points.append(Vector2(cos(ang) * ring_r, sin(ang) * ring_r))
		fords = [Vector2(0.0, 0.0), Vector2(-34.0, 32.0), Vector2(36.0, -28.0)]
		samurai_house_pos = Vector2(-18.0, -78.0)
		bandit_camp_pos = Vector2(-68.0, -96.0)
		edoia_city_pos = Vector2(78.0, 26.0)
		shumon_village_pos = Vector2(96.0, 78.0)
	elif player_count == 4:
		spawn_points = [
			Vector2(-82.0, 82.0),
			Vector2(82.0, -82.0),
			Vector2(-82.0, -82.0),
			Vector2(82.0, 82.0),
		]
		fords = [Vector2(0.0, 0.0), Vector2(-44.0, 0.0), Vector2(44.0, 0.0), Vector2(0.0, -44.0), Vector2(0.0, 44.0)]
		samurai_house_pos = Vector2(0.0, -88.0)
		bandit_camp_pos = Vector2(-28.0, -104.0)
		edoia_city_pos = Vector2(0.0, 88.0)
		shumon_village_pos = Vector2(34.0, 104.0)
	else:
		# 5-player Shogunate Ring
		for i in range(5):
			var ang: float = deg_to_rad(126.0 + i * 72.0)
			spawn_points.append(Vector2(cos(ang) * 88.0, sin(ang) * 88.0))
		fords = [Vector2(0.0, 0.0), Vector2(-36.0, -26.0), Vector2(38.0, 22.0), Vector2(26.0, -38.0), Vector2(-24.0, 40.0)]
		samurai_house_pos = Vector2(-28.0, 22.0)
		bandit_camp_pos = Vector2(-52.0, -6.0)
		edoia_city_pos = Vector2(32.0, -18.0)
		shumon_village_pos = Vector2(54.0, 12.0)

	# 4 Lone Peasant Homesteads with Farms (Help for Kitsune OR Pillage for Oni!)
	homestead_positions = [
		Vector2(-34.0, 62.0),
		Vector2(34.0, -62.0),
		Vector2(-74.0, 8.0),
		Vector2(74.0, -8.0),
	]

func sample_height(wx: float, wz: float) -> float:
	# Gentle rolling Japanese valley with central river channel & flat clan plateaus
	var h: float = 0.25
	h += sin(wx * 0.032 + float(seed_val) * 0.1) * cos(wz * 0.029) * 1.15
	h += sin((wx + wz) * 0.068) * 0.35

	# Outer rim mountain hills framing the valley
	var edge_d: float = maxf(absf(wx), absf(wz))
	if edge_d > 106.0:
		var t: float = clampf((edge_d - 106.0) / 20.0, 0.0, 1.0)
		h += t * t * 6.8

	# Diagonal serene river ribbon with stone fords (shallow crossings!)
	var river_dist: float = _river_distance(wx, wz)
	var ford_blend: float = 0.0
	for f in fords:
		var fd: float = Vector2(wx, wz).distance_to(f)
		ford_blend = maxf(ford_blend, clampf(1.0 - fd / 11.5, 0.0, 1.0))

	if river_dist < 8.0:
		var rt: float = clampf(1.0 - river_dist / 8.0, 0.0, 1.0)
		var carve: float = rt * rt * (1.85 - ford_blend * 1.68)
		h -= carve

	# Flatten all clan bases & quest settlements so buildings never float
	for sp in spawn_points:
		h = _flatten_zone(h, wx, wz, sp, 16.0, 25.0, 0.45)
	h = _flatten_zone(h, wx, wz, samurai_house_pos, 11.0, 18.0, 0.55)
	h = _flatten_zone(h, wx, wz, bandit_camp_pos, 9.0, 15.0, 0.55)
	h = _flatten_zone(h, wx, wz, edoia_city_pos, 15.0, 22.0, 0.6)
	h = _flatten_zone(h, wx, wz, shumon_village_pos, 12.0, 18.0, 0.5)
	for hp in homestead_positions:
		h = _flatten_zone(h, wx, wz, hp, 7.5, 13.0, 0.5)

	return h

func is_water(wx: float, wz: float) -> bool:
	return sample_height(wx, wz) < WATER_LEVEL - 0.12

func _river_distance(wx: float, wz: float) -> float:
	# Graceful S-curved diagonal river
	var meander: float = sin((wx - wz) * 0.032) * 10.0
	var d_diag: float = absf((wx + wz) * 0.7071 - meander)
	return d_diag

func _flatten_zone(h: float, wx: float, wz: float, center: Vector2, inner_r: float, outer_r: float, target_h: float) -> float:
	var d: float = Vector2(wx, wz).distance_to(center)
	if d < outer_r:
		var t: float = clampf((d - inner_r) / maxf(0.1, outer_r - inner_r), 0.0, 1.0)
		t = t * t * (3.0 - 2.0 * t)
		return lerpf(target_h, h, t)
	return h

func sample_biome_color(wx: float, wz: float, h: float) -> Color:
	# Authentic Ōkami Japanese Ukiyo-e palette: warm matcha grass, sandy banks, moss highlands, clan roads
	var c_grass := Color(0.32, 0.48, 0.24)
	var c_meadow := Color(0.42, 0.54, 0.27)
	var c_sand := Color(0.68, 0.60, 0.44)
	var c_hill := Color(0.36, 0.37, 0.31)
	var c_road := Color(0.55, 0.46, 0.34)
	var c_edoia := Color(0.38, 0.58, 0.48)

	var n: float = 0.5 + 0.5 * sin(wx * 0.055) * cos(wz * 0.048)
	var col: Color = c_grass.lerp(c_meadow, n)

	# Sandy riverbanks
	if h < 0.18:
		var st: float = clampf((0.18 - h) / 0.55, 0.0, 1.0)
		col = col.lerp(c_sand, st * 0.85)

	# Rocky mountain rim
	if h > 1.9:
		var ht: float = clampf((h - 1.9) / 3.5, 0.0, 1.0)
		col = col.lerp(c_hill, ht * 0.8)

	# Warm dirt courtyards around bases & Samurai Yashiki
	for sp in spawn_points:
		var d: float = Vector2(wx, wz).distance_to(sp)
		if d < 14.0:
			col = col.lerp(c_road, clampf(1.0 - d / 14.0, 0.0, 1.0) * 0.42)
	var d_sam: float = Vector2(wx, wz).distance_to(samurai_house_pos)
	if d_sam < 11.0:
		col = col.lerp(c_road, clampf(1.0 - d_sam / 11.0, 0.0, 1.0) * 0.45)

	# Sacred luminous jade grass under Edoia Goddess Sunmo Dome
	var d_ed: float = Vector2(wx, wz).distance_to(edoia_city_pos)
	if d_ed < 15.5:
		col = col.lerp(c_edoia, clampf(1.0 - d_ed / 15.5, 0.0, 1.0) * 0.65)

	return col
