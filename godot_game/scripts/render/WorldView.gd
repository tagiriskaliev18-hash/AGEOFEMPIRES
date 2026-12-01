class_name WorldView
extends Node3D

var sim: GameSim
var terrain: TerrainMesh = TerrainMesh.new()
var sun_light: DirectionalLight3D
var world_env: WorldEnvironment

var _packed_cache: Dictionary = {}
var _unit_nodes: Dictionary = {} # id -> Dictionary {"root": Node3D, "model": Node3D, "ring": MeshInstance3D, "hp_bar": MeshInstance3D, "anim": AnimationPlayer, "last_anim": String, "last_seq": int}
var _bldg_nodes: Dictionary = {} # id -> Dictionary {"root": Node3D, "model": Node3D, "ring": MeshInstance3D, "hp_bar": MeshInstance3D}
var _res_nodes: Dictionary = {}  # id -> Node3D
var _proj_nodes: Array[MeshInstance3D] = []
var _vfx_items: Array[Dictionary] = []
var _beacon_nodes: Dictionary = {} # key -> Node3D
var _depart_nodes: Array[Node3D] = []

var _sunmo_dome: MeshInstance3D
var _sunmo_mat: ShaderMaterial
var _sunmo_pulse: float = 0.0

var _sakura_mm: MultiMeshInstance3D
var _sakura_pos: Array[Vector3] = []
var _sakura_vel: Array[Vector3] = []
var _grass_mm: MultiMeshInstance3D
var _flower_mm: MultiMeshInstance3D
var _decor_nodes: Array[Node3D] = []

var _ghost_root: Node3D
var _ghost_kind: String = ""
var _ghost_mat_ok: StandardMaterial3D
var _ghost_mat_bad: StandardMaterial3D

var _ring_mesh: TorusMesh
var _hp_mesh: BoxMesh
var _arrow_mesh: CylinderMesh
var _orb_mesh: SphereMesh
var _ring_mats: Dictionary = {}
var _sel_ring_mat: StandardMaterial3D
var _hp_mat_ally: StandardMaterial3D
var _hp_mat_enemy: StandardMaterial3D
var _proj_mats: Dictionary = {}

var _res_vis_accum: float = 0.0
var selected_unit_ids: Array[int] = []
var selected_bldg_id: int = -1

func _ready() -> void:
	_setup_environment()
	_setup_shared_primitives()
	add_child(terrain)

func _setup_environment() -> void:
	# Authentic Japanese golden-hour Vulkan Forward+ environment — tuned for MAXIMUM FPS + rich warmth!
	var env := Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.22, 0.42, 0.68)
	sky_mat.sky_horizon_color = Color(0.86, 0.78, 0.64)
	sky_mat.ground_bottom_color = Color(0.18, 0.22, 0.16)
	sky_mat.ground_horizon_color = Color(0.72, 0.66, 0.54)
	sky_mat.sun_angle_max = 26.0
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.64
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.04
	env.tonemap_white = 6.0
	env.glow_enabled = true
	env.glow_intensity = 0.40
	env.glow_bloom = 0.14
	env.glow_hdr_threshold = 1.25
	env.fog_enabled = true
	env.fog_light_color = Color(0.76, 0.72, 0.64)
	env.fog_density = 0.0018
	env.ssao_enabled = false # Off by default for ultra-high FPS; selectable via graphics toggle!

	world_env = WorldEnvironment.new()
	world_env.environment = env
	add_child(world_env)

	sun_light = DirectionalLight3D.new()
	sun_light.light_color = Color(1.0, 0.93, 0.82)
	sun_light.light_energy = 1.24
	sun_light.shadow_enabled = true
	sun_light.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun_light.directional_shadow_max_distance = 105.0
	sun_light.shadow_bias = 0.06
	sun_light.rotation_degrees = Vector3(-46.0, 36.0, 0.0)
	add_child(sun_light)

func set_ultra_quality(ultra: bool) -> void:
	if world_env and world_env.environment:
		world_env.environment.ssao_enabled = ultra

func _setup_shared_primitives() -> void:
	_ring_mesh = TorusMesh.new()
	_ring_mesh.inner_radius = 0.78
	_ring_mesh.outer_radius = 0.94
	_ring_mesh.rings = 16
	_ring_mesh.ring_segments = 6

	_hp_mesh = BoxMesh.new()
	_hp_mesh.size = Vector3(1.2, 0.12, 0.12)

	_arrow_mesh = CylinderMesh.new()
	_arrow_mesh.top_radius = 0.03
	_arrow_mesh.bottom_radius = 0.06
	_arrow_mesh.height = 1.45
	_arrow_mesh.radial_segments = 6

	_orb_mesh = SphereMesh.new()
	_orb_mesh.radius = 0.36
	_orb_mesh.height = 0.72
	_orb_mesh.radial_segments = 10
	_orb_mesh.rings = 6

	_sel_ring_mat = StandardMaterial3D.new()
	_sel_ring_mat.albedo_color = Color(0.98, 0.88, 0.25)
	_sel_ring_mat.emission_enabled = true
	_sel_ring_mat.emission = Color(1.0, 0.86, 0.24)
	_sel_ring_mat.emission_energy_multiplier = 1.6
	_sel_ring_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	_hp_mat_ally = StandardMaterial3D.new()
	_hp_mat_ally.albedo_color = Color(0.22, 0.90, 0.42)
	_hp_mat_ally.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	_hp_mat_enemy = StandardMaterial3D.new()
	_hp_mat_enemy.albedo_color = Color(0.95, 0.24, 0.20)
	_hp_mat_enemy.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	for t in GameData.TEAM_COLORS.keys():
		var m := StandardMaterial3D.new()
		m.albedo_color = GameData.team_color(t)
		m.emission_enabled = true
		m.emission = GameData.team_accent(t)
		m.emission_energy_multiplier = 0.45
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_ring_mats[t] = m

	var p_specs: Dictionary = {
		"arrow": Color(0.96, 0.86, 0.52),
		"shiro_arrow": Color(1.0, 0.86, 0.22),
		"hunting_spear": Color(0.76, 0.56, 0.30),
		"shuriken": Color(0.75, 0.86, 1.0),
		"musket": Color(1.0, 0.65, 0.22),
		"cannonball": Color(0.18, 0.16, 0.16),
		"fireball": Color(1.0, 0.42, 0.08),
		"solar_orb": Color(1.0, 0.90, 0.34),
	}
	for pk in p_specs.keys():
		var pm := StandardMaterial3D.new()
		pm.albedo_color = p_specs[pk]
		pm.emission_enabled = true
		pm.emission = p_specs[pk]
		pm.emission_energy_multiplier = 2.2 if pk in ["fireball", "solar_orb", "shiro_arrow"] else 0.7
		_proj_mats[pk] = pm

	_ghost_mat_ok = StandardMaterial3D.new()
	_ghost_mat_ok.albedo_color = Color(0.25, 0.95, 0.45, 0.48)
	_ghost_mat_ok.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_ghost_mat_ok.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	_ghost_mat_bad = StandardMaterial3D.new()
	_ghost_mat_bad.albedo_color = Color(0.95, 0.22, 0.22, 0.52)
	_ghost_mat_bad.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_ghost_mat_bad.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

func bind_sim(p_sim: GameSim) -> void:
	sim = p_sim
	_clear_dynamic_nodes()
	terrain.build(sim.map_gen, sim.fog.get_texture())
	terrain.set_fog_enabled(sim.fog.fog_enabled)
	_build_sunmo_dome()
	_build_sakura_petals()
	_build_japanese_meadow_and_decor()
	if not sim.vfx_emitted.is_connected(_on_vfx):
		sim.vfx_emitted.connect(_on_vfx)
	sync_all(0.016)

func _clear_dynamic_nodes() -> void:
	for rec in _unit_nodes.values():
		rec["root"].queue_free()
	_unit_nodes.clear()
	for rec in _bldg_nodes.values():
		rec["root"].queue_free()
	_bldg_nodes.clear()
	for n in _res_nodes.values():
		n.queue_free()
	_res_nodes.clear()
	for pn in _proj_nodes:
		pn.queue_free()
	_proj_nodes.clear()
	for v in _vfx_items:
		v["node"].queue_free()
	_vfx_items.clear()
	for bn in _beacon_nodes.values():
		bn.queue_free()
	_beacon_nodes.clear()
	for dn in _depart_nodes:
		dn.queue_free()
	_depart_nodes.clear()
	if _sunmo_dome:
		_sunmo_dome.queue_free()
		_sunmo_dome = null
	if _sakura_mm:
		_sakura_mm.queue_free()
		_sakura_mm = null
	if _grass_mm:
		_grass_mm.queue_free()
		_grass_mm = null
	if _flower_mm:
		_flower_mm.queue_free()
		_flower_mm = null
	for dn2 in _decor_nodes:
		dn2.queue_free()
	_decor_nodes.clear()
	hide_build_ghost()

func _build_sunmo_dome() -> void:
	var ep: Vector2 = sim.edoia_quest["edoia_pos"]
	var rad: float = float(sim.edoia_quest["dome_radius"])
	var sm := SphereMesh.new()
	sm.radius = rad
	sm.height = rad * 1.9
	sm.is_hemisphere = true
	sm.radial_segments = 32
	sm.rings = 16
	_sunmo_mat = ShaderMaterial.new()
	_sunmo_mat.shader = load("res://shaders/sunmo_dome.gdshader")
	_sunmo_mat.render_priority = 4
	_sunmo_dome = MeshInstance3D.new()
	_sunmo_dome.mesh = sm
	_sunmo_dome.material_override = _sunmo_mat
	_sunmo_dome.position = Vector3(ep.x, sim.map_gen.sample_height(ep.x, ep.y) - 0.5, ep.y)
	_sunmo_dome.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_sunmo_dome)

func _build_sakura_petals() -> void:
	# 340 drifting Japanese cherry blossoms rendered in a SINGLE MultiMesh draw call!
	var count: int = 340
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	var qm := QuadMesh.new()
	qm.size = Vector2(0.28, 0.19)
	var pmat := StandardMaterial3D.new()
	pmat.albedo_color = Color(1.0, 0.76, 0.85)
	pmat.emission_enabled = true
	pmat.emission = Color(1.0, 0.70, 0.82)
	pmat.emission_energy_multiplier = 0.42
	pmat.cull_mode = BaseMaterial3D.CULL_DISABLED
	qm.material = pmat
	mm.mesh = qm
	mm.instance_count = count

	_sakura_mm = MultiMeshInstance3D.new()
	_sakura_mm.multimesh = mm
	_sakura_mm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_sakura_mm)

	_sakura_pos.clear()
	_sakura_vel.clear()
	for i in range(count):
		_sakura_pos.append(Vector3(randf_range(-108.0, 108.0), randf_range(2.0, 18.0), randf_range(-108.0, 108.0)))
		_sakura_vel.append(Vector3(randf_range(0.7, 2.0), randf_range(-0.9, -0.42), randf_range(-0.6, 0.8)))

func _build_japanese_meadow_and_decor() -> void:
	# 1) Delicate painted meadow wildflowers & soft grass blades (100% clean, ZERO blocky prisms!)
	var rng := RandomNumberGenerator.new()
	rng.seed = 9001

	var g_mesh := QuadMesh.new()
	g_mesh.size = Vector2(0.44, 0.34)
	var g_mat := StandardMaterial3D.new()
	g_mat.albedo_color = Color(0.32, 0.52, 0.22, 0.78)
	g_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	g_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	g_mat.roughness = 0.92
	g_mesh.material = g_mat

	var g_mm := MultiMesh.new()
	g_mm.transform_format = MultiMesh.TRANSFORM_3D
	g_mm.use_colors = true
	g_mm.mesh = g_mesh
	g_mm.instance_count = 1600
	var placed_g: int = 0
	for _i in range(2400):
		if placed_g >= 1600:
			break
		var wx: float = rng.randf_range(-112.0, 112.0)
		var wz: float = rng.randf_range(-112.0, 112.0)
		var h: float = sim.map_gen.sample_height(wx, wz)
		if h < 0.14 or h > 2.4:
			continue
		var s: float = rng.randf_range(0.65, 1.25)
		var b := Basis.from_euler(Vector3(-0.35, rng.randf_range(0.0, TAU), 0.0)).scaled(Vector3(s, s, s))
		g_mm.set_instance_transform(placed_g, Transform3D(b, Vector3(wx, h + 0.14 * s, wz)))
		var tint: float = rng.randf_range(0.84, 1.18)
		g_mm.set_instance_color(placed_g, Color(0.76 * tint, 0.96 * tint, 0.62 * tint))
		placed_g += 1
	g_mm.visible_instance_count = placed_g
	_grass_mm = MultiMeshInstance3D.new()
	_grass_mm.multimesh = g_mm
	_grass_mm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_grass_mm)

	var f_mesh := QuadMesh.new()
	f_mesh.size = Vector2(0.26, 0.26)
	var f_mat := StandardMaterial3D.new()
	f_mat.albedo_color = Color.WHITE
	f_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	f_mat.roughness = 0.80
	f_mesh.material = f_mat

	var f_mm := MultiMesh.new()
	f_mm.transform_format = MultiMesh.TRANSFORM_3D
	f_mm.use_colors = true
	f_mm.mesh = f_mesh
	f_mm.instance_count = 480
	var f_palette: Array[Color] = [
		Color(1.0, 0.72, 0.82), # Sakura pink
		Color(1.0, 0.86, 0.34), # Golden chrysanthemum
		Color(0.98, 0.94, 0.82), # Warm cream cosmos
		Color(0.95, 0.38, 0.28), # Spider lily vermilion
	]
	var placed_f: int = 0
	for _i in range(850):
		if placed_f >= 480:
			break
		var wx: float = rng.randf_range(-108.0, 108.0)
		var wz: float = rng.randf_range(-108.0, 108.0)
		var h: float = sim.map_gen.sample_height(wx, wz)
		if h < 0.16 or h > 2.2:
			continue
		var s: float = rng.randf_range(0.70, 1.25)
		var fb := Basis.from_euler(Vector3(-PI * 0.42, rng.randf_range(0.0, TAU), 0.0)).scaled(Vector3(s, s, s))
		f_mm.set_instance_transform(placed_f, Transform3D(fb, Vector3(wx, h + 0.06, wz)))
		f_mm.set_instance_color(placed_f, f_palette[placed_f % f_palette.size()])
		placed_f += 1
	f_mm.visible_instance_count = placed_f
	_flower_mm = MultiMeshInstance3D.new()
	_flower_mm.multimesh = f_mm
	_flower_mm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_flower_mm)

	# 2) Authentic Japanese architectural props: Drum Bridges on river fords, Torii Gates, Stone Lanterns & Jizo Shrines!
	for fpos in sim.map_gen.fords:
		_add_decor("res://assets/models/prop_drum_bridge.glb", fpos, PI * 0.25, 1.55)

	for sp in sim.map_gen.spawn_points:
		var dir_in: Vector2 = (-sp).normalized()
		var perp := Vector2(-dir_in.y, dir_in.x)
		_add_decor("res://assets/models/prop_torii_gate.glb", sp + dir_in * 11.5, atan2(dir_in.x, dir_in.y), 1.35)
		_add_decor("res://assets/models/prop_stone_lantern.glb", sp + dir_in * 9.0 + perp * 4.5, 0.0, 1.2)
		_add_decor("res://assets/models/prop_stone_lantern.glb", sp + dir_in * 9.0 - perp * 4.5, 0.0, 1.2)
		_add_decor("res://assets/models/prop_chochin_stand.glb", sp + perp * 7.2, 0.4, 1.15)

	# Sacred Torii & Jizo shrines framing Samurai Yashiki & Edoia City!
	_add_decor("res://assets/models/prop_torii_gate.glb", sim.map_gen.samurai_house_pos + Vector2(0.0, 10.2), 0.0, 1.4)
	_add_decor("res://assets/models/prop_stone_lantern.glb", sim.map_gen.samurai_house_pos + Vector2(-4.8, 9.2), 0.0, 1.25)
	_add_decor("res://assets/models/prop_stone_lantern.glb", sim.map_gen.samurai_house_pos + Vector2(4.8, 9.2), 0.0, 1.25)
	_add_decor("res://assets/models/prop_torii_gate.glb", sim.map_gen.edoia_city_pos + Vector2(0.0, 12.2), 0.0, 1.5)
	_add_decor("res://assets/models/prop_jizo_shrine.glb", sim.map_gen.edoia_city_pos + Vector2(7.0, 8.0), -0.6, 1.3)
	for hp in sim.map_gen.homestead_positions:
		_add_decor("res://assets/models/prop_stone_lantern.glb", hp + Vector2(3.4, 4.2), 0.2, 1.1)

func _add_decor(model_path: String, wp: Vector2, rot_y: float, sc: float) -> void:
	var n: Node3D = _load_model_instance(model_path)
	var gy: float = sim.map_gen.sample_height(wp.x, wp.y)
	n.position = Vector3(wp.x, gy, wp.y)
	n.rotation.y = rot_y
	n.scale = Vector3(sc, sc, sc)
	n.set_meta("wx", wp.x)
	n.set_meta("wz", wp.y)
	add_child(n)
	_decor_nodes.append(n)

func _load_model_instance(path: String) -> Node3D:
	if not _packed_cache.has(path):
		var res = ResourceLoader.load(path)
		_packed_cache[path] = res
	var packed = _packed_cache[path]
	if packed is PackedScene:
		return packed.instantiate()
	var fallback := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(1.0, 1.4, 1.0)
	fallback.mesh = box
	return fallback

func _find_anim_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for c in node.get_children():
		var found := _find_anim_player(c)
		if found:
			return found
	return null

func _set_named_mesh_visible(root: Node, target_substr: String, vis: bool) -> void:
	if root is Node3D and root.name.find(target_substr) >= 0:
		root.visible = vis
	for c in root.get_children():
		_set_named_mesh_visible(c, target_substr, vis)

func sync_all(dt: float) -> void:
	if not sim or not sim.active:
		return
	terrain.set_fog_enabled(sim.fog.fog_enabled)
	var vt: int = sim.local_team

	# 1. Sync Resources (throttled visibility check every 0.16s for maximum FPS!)
	_res_vis_accum += dt
	if _res_nodes.size() != sim.resources.size() or _res_vis_accum >= 0.16:
		_res_vis_accum = 0.0
		var dead_res: Array[int] = []
		for rid in _res_nodes.keys():
			if not sim.resources.has(rid):
				dead_res.append(rid)
		for rid in dead_res:
			_res_nodes[rid].queue_free()
			_res_nodes.erase(rid)

		for rid in sim.resources.keys():
			var r: Dictionary = sim.resources[rid]
			var n: Node3D
			if not _res_nodes.has(rid):
				n = _spawn_resource_node(r)
				_res_nodes[rid] = n
			else:
				n = _res_nodes[rid]
			n.visible = sim.fog.is_explored(vt, r["pos"].x, r["pos"].y)
		for dn2 in _decor_nodes:
			dn2.visible = sim.fog.is_explored(vt, float(dn2.get_meta("wx")), float(dn2.get_meta("wz")))

	# 2. Sync Buildings (hidden when unexplored!)
	var dead_b: Array[int] = []
	for bid in _bldg_nodes.keys():
		if not sim.buildings.has(bid):
			dead_b.append(bid)
	for bid in dead_b:
		_bldg_nodes[bid]["root"].queue_free()
		_bldg_nodes.erase(bid)

	for bid in sim.buildings.keys():
		var b: Dictionary = sim.buildings[bid]
		var rec: Dictionary
		if not _bldg_nodes.has(bid):
			rec = _create_building_node(b)
			_bldg_nodes[bid] = rec
		else:
			rec = _bldg_nodes[bid]
		var root: Node3D = rec["root"]
		var show: bool = (b["team"] == vt) or sim.fog.is_explored(vt, b["pos"].x, b["pos"].y)
		root.visible = show
		if not show:
			continue
		var gy: float = sim.map_gen.sample_height(b["pos"].x, b["pos"].y)
		root.position = Vector3(b["pos"].x, gy, b["pos"].y)
		root.rotation.y = b["rot_y"]
		var sc: float = float(GameData.BUILDINGS[b["kind"]]["scale"])
		var build_h: float = lerpf(0.28, 1.0, clampf(b["progress"], 0.0, 1.0))
		rec["model"].scale = Vector3(sc, sc * build_h, sc)
		rec["ring"].material_override = _sel_ring_mat if bid == selected_bldg_id else _ring_mats.get(b["team"], _sel_ring_mat)
		var hp_frac: float = clampf(b["hp"] / maxf(1.0, b["max_hp"]), 0.0, 1.0)
		var hp_bar: MeshInstance3D = rec["hp_bar"]
		hp_bar.visible = (hp_frac < 0.995) or (bid == selected_bldg_id)
		hp_bar.scale.x = maxf(0.05, hp_frac * b["radius"] * 1.1)

	# 3. Sync Units (strictly hidden unless visible in Fog of War!)
	var dead_u: Array[int] = []
	for uid in _unit_nodes.keys():
		if not sim.units.has(uid):
			dead_u.append(uid)
	for uid in dead_u:
		_unit_nodes[uid]["root"].queue_free()
		_unit_nodes.erase(uid)

	for uid in sim.units.keys():
		var u: Dictionary = sim.units[uid]
		var rec: Dictionary
		if not _unit_nodes.has(uid):
			rec = _create_unit_node(u)
			_unit_nodes[uid] = rec
		else:
			rec = _unit_nodes[uid]
		var root: Node3D = rec["root"]
		var is_ally: bool = (u["team"] == vt)
		var show: bool = is_ally or (sim.fog.is_visible(vt, u["pos"].x, u["pos"].y) and u["stealth_timer"] <= 0.0)
		root.visible = show
		if not show:
			continue

		var gy: float = sim.map_gen.sample_height(u["pos"].x, u["pos"].y)
		var hover_y: float = 0.0
		if u["is_flying"] or u["flight_timer"] > 0.0:
			hover_y = 2.6 + sin(sim.match_time * 3.8 + float(uid)) * 0.35
		elif u["kind"] == "hero_dzumamoto":
			hover_y = 0.85 + sin(sim.match_time * 2.6) * 0.16

		# Ozutsu smooth cannon recoil kick!
		var recoil_off := Vector2.ZERO
		if u["recoil_t"] > 0.0:
			var kick: float = sin((u["recoil_t"] / 0.45) * PI) * 0.55
			recoil_off = Vector2(-sin(u["yaw"]) * kick, -cos(u["yaw"]) * kick)

		root.position = Vector3(u["pos"].x + recoil_off.x, gy + hover_y, u["pos"].y + recoil_off.y)
		rec["model"].rotation.y = u["yaw"]

		# Shiro & Kansai clean separation toggle (only when state changes — ZERO per-frame traversal!)
		if u["kind"] == "hero_shiro" and bool(rec.get("last_dismount", false)) != bool(u["is_dismounted"]):
			rec["last_dismount"] = bool(u["is_dismounted"])
			_set_named_mesh_visible(rec["model"], "Kansai_Dragon", not u["is_dismounted"])
			_set_named_mesh_visible(rec["model"], "Shiro_Rider", true)
			rec["model"].position.y = -0.62 if u["is_dismounted"] else 0.0
		elif u["kind"] == "kansai_dragon" and not bool(rec.get("dragon_only_init", false)):
			rec["dragon_only_init"] = true
			_set_named_mesh_visible(rec["model"], "Kansai_Dragon", true)
			_set_named_mesh_visible(rec["model"], "Shiro_Rider", false)

		# Animation playback
		var ap: AnimationPlayer = rec["anim"]
		if ap:
			var desired: String = u["anim"]
			if u["attack_seq"] != rec["last_seq"]:
				rec["last_seq"] = u["attack_seq"]
				_play_best_anim(ap, "Attack")
				rec["last_anim"] = "Attack"
			elif desired != rec["last_anim"] and not (rec["last_anim"] == "Attack" and ap.is_playing()):
				_play_best_anim(ap, desired)
				rec["last_anim"] = desired

		var is_sel: bool = selected_unit_ids.has(uid)
		rec["ring"].material_override = _sel_ring_mat if is_sel else _ring_mats.get(u["team"], _sel_ring_mat)
		rec["ring"].position.y = -hover_y + 0.08
		var hp_frac: float = clampf(u["hp"] / maxf(1.0, u["max_hp"]), 0.0, 1.0)
		var hp_bar: MeshInstance3D = rec["hp_bar"]
		hp_bar.visible = is_sel or (hp_frac < 0.995)
		hp_bar.scale.x = maxf(0.05, hp_frac * (1.8 if u["is_hero"] else 1.1))
		hp_bar.material_override = _hp_mat_ally if is_ally else _hp_mat_enemy

	# 4. Sync Sunmo Dome visibility & pulse
	if _sunmo_dome:
		var ep: Vector2 = sim.edoia_quest["edoia_pos"]
		_sunmo_dome.visible = sim.fog.is_explored(vt, ep.x, ep.y)
		_sunmo_pulse = maxf(0.0, _sunmo_pulse - dt * 2.4)
		_sunmo_mat.set_shader_parameter("pulse_boost", _sunmo_pulse)

	# 5. Sync Projectiles (high parabolic Arrow Hail, Fireballs, Cannonballs!)
	_sync_projectiles(vt)

	# 6. Sync Quest & Lone Homestead Beacons (! / ?)
	_sync_beacons(vt)

	# 7. Sync Departing White Horse (Samurai + Wife)
	_sync_departing(vt)

	# 8. Step VFX & Sakura Petals
	_step_vfx(dt)
	_step_sakura(dt)

func _spawn_resource_node(r: Dictionary) -> Node3D:
	var model_map: Dictionary = {
		"tree_sakura": "res://assets/models/tree_sakura.glb",
		"tree_pine": "res://assets/models/tree_pine.glb",
		"tree_maple": "res://assets/models/tree_maple.glb",
		"tree_bamboo": "res://assets/models/tree_bamboo.glb",
		"tree_oak": "res://assets/models/tree_oak.glb",
		"berry": "res://assets/models/res_berry_bush.glb",
		"gold": "res://assets/models/res_gold_mine.glb",
		"stone": "res://assets/models/res_stone_mine.glb",
	}
	var path: String = model_map.get(r["kind"], "res://assets/models/tree_pine.glb")
	var inst: Node3D = _load_model_instance(path)
	var gy: float = sim.map_gen.sample_height(r["pos"].x, r["pos"].y)
	inst.position = Vector3(r["pos"].x, gy, r["pos"].y)
	inst.rotation.y = float(r["id"] * 137 % 360) * PI / 180.0
	var sc: float = 1.25 if r["res_type"] == "wood" else 1.15
	inst.scale = Vector3(sc, sc, sc)
	add_child(inst)
	return inst

func _create_building_node(b: Dictionary) -> Dictionary:
	var st: Dictionary = GameData.BUILDINGS[b["kind"]]
	var root := Node3D.new()
	var model: Node3D = _load_model_instance(st["model"])
	var sc: float = float(st["scale"])
	model.scale = Vector3(sc, sc, sc)
	root.add_child(model)

	var ring := MeshInstance3D.new()
	ring.mesh = _ring_mesh
	ring.scale = Vector3(b["radius"] * 1.05, 0.35, b["radius"] * 1.05)
	ring.position.y = 0.1
	ring.material_override = _ring_mats.get(b["team"], _sel_ring_mat)
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(ring)

	var hp_bar := MeshInstance3D.new()
	hp_bar.mesh = _hp_mesh
	hp_bar.position.y = 5.4 if b["kind"] in ["castle", "town_center"] else 3.8
	hp_bar.material_override = _hp_mat_ally if b["team"] == sim.local_team else _hp_mat_enemy
	hp_bar.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(hp_bar)

	add_child(root)
	return {"root": root, "model": model, "ring": ring, "hp_bar": hp_bar}

func _create_unit_node(u: Dictionary) -> Dictionary:
	var st: Dictionary = GameData.UNITS[u["kind"]]
	var root := Node3D.new()
	var model: Node3D = _load_model_instance(st["model"])
	var sc: float = float(st["scale"])
	model.scale = Vector3(sc, sc, sc)
	root.add_child(model)

	var ring := MeshInstance3D.new()
	ring.mesh = _ring_mesh
	ring.scale = Vector3(u["radius"] * 1.35, 0.3, u["radius"] * 1.35)
	ring.position.y = 0.08
	ring.material_override = _ring_mats.get(u["team"], _sel_ring_mat)
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(ring)

	var hp_bar := MeshInstance3D.new()
	hp_bar.mesh = _hp_mesh
	hp_bar.position.y = 3.2 if u["is_hero"] else 2.2
	hp_bar.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(hp_bar)

	add_child(root)
	var ap: AnimationPlayer = _find_anim_player(model)
	if ap:
		_play_best_anim(ap, "Idle")
	return {"root": root, "model": model, "ring": ring, "hp_bar": hp_bar, "anim": ap, "last_anim": "Idle", "last_seq": 0}

func _play_best_anim(ap: AnimationPlayer, desired: String) -> void:
	var list: PackedStringArray = ap.get_animation_list()
	if list.is_empty():
		return
	var target: String = ""
	for a in list:
		if a.to_lower() == desired.to_lower():
			target = a
			break
	if target == "":
		for a in list:
			if a.to_lower().find(desired.to_lower()) >= 0:
				target = a
				break
	if target == "" and desired == "Walk":
		for a in list:
			if a.to_lower().find("run") >= 0:
				target = a
				break
	if target == "":
		target = list[0]
	var anim_res: Animation = ap.get_animation(target)
	if anim_res:
		anim_res.loop_mode = Animation.LOOP_NONE if desired in ["Attack", "Death"] else Animation.LOOP_LINEAR
	ap.play(target, 0.12)

func _sync_projectiles(vt: int) -> void:
	var need: int = sim.projectiles.size()
	while _proj_nodes.size() < need:
		var mi := MeshInstance3D.new()
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)
		_proj_nodes.append(mi)

	for i in range(_proj_nodes.size()):
		var mi: MeshInstance3D = _proj_nodes[i]
		if i >= need:
			mi.visible = false
			continue
		var p: Dictionary = sim.projectiles[i]
		if p["t"] < 0.0:
			mi.visible = false
			continue
		var show: bool = (p["team"] == vt) or sim.fog.is_visible(vt, p["pos"].x, p["pos"].y)
		mi.visible = show
		if not show:
			continue
		var frac: float = clampf(p["t"], 0.0, 1.0)
		var gy: float = sim.map_gen.sample_height(p["pos"].x, p["pos"].y)
		var y: float = gy + 1.45 + 4.0 * float(p["arc"]) * frac * (1.0 - frac)
		mi.position = Vector3(p["pos"].x, y, p["pos"].y)
		var pk: String = str(p["kind"])
		if pk in ["arrow", "shiro_arrow", "hunting_spear"]:
			mi.mesh = _arrow_mesh
			if pk == "hunting_spear":
				mi.scale = Vector3(1.55, 1.45, 1.55)
			elif pk == "shiro_arrow":
				mi.scale = Vector3(1.15, 1.15, 1.15)
			else:
				mi.scale = Vector3.ONE
			var dir2: Vector2 = (p["to"] - p["from"]).normalized()
			var dy: float = 4.0 * float(p["arc"]) * (1.0 - 2.0 * frac)
			var vel := Vector3(dir2.x * 12.0, dy, dir2.y * 12.0).normalized()
			if vel.length() > 0.01:
				mi.look_at(mi.position + vel, Vector3.UP)
				mi.rotate_object_local(Vector3.RIGHT, PI * 0.5)
		else:
			mi.mesh = _orb_mesh
			var sc: float = 1.45 if pk in ["fireball", "cannonball"] else 0.72
			mi.scale = Vector3(sc, sc, sc)
		mi.material_override = _proj_mats.get(pk, _proj_mats["arrow"])

func _sync_beacons(vt: int) -> void:
	var wanted: Dictionary = {}
	var sq: Dictionary = sim.samurai_quest
	if sq["phase"] in ["unmet", "accepted"] and sim.units.has(sq["samurai_id"]):
		wanted["samurai"] = {"pos": sim.units[sq["samurai_id"]]["pos"], "txt": "!" if sq["phase"] == "unmet" else "?", "col": Color(1.0, 0.85, 0.25)}
	var eq: Dictionary = sim.edoia_quest
	if eq["phase"] in ["unmet", "accepted"] and sim.units.has(eq["elder_id"]):
		wanted["edoia"] = {"pos": sim.units[eq["elder_id"]]["pos"], "txt": "!" if eq["phase"] == "unmet" else "?", "col": Color(0.25, 0.96, 0.88)}
	for h in sim.homesteads:
		if h["state"] == "open" and sim.units.has(h["villager_id"]):
			wanted["hs_%d" % h["id"]] = {"pos": sim.units[h["villager_id"]]["pos"], "txt": "!", "col": Color(1.0, 0.78, 0.35)}

	for k in _beacon_nodes.keys():
		if not wanted.has(k):
			_beacon_nodes[k].queue_free()
			_beacon_nodes.erase(k)

	for k in wanted.keys():
		var info: Dictionary = wanted[k]
		var lbl: Label3D
		if not _beacon_nodes.has(k):
			lbl = Label3D.new()
			lbl.font_size = 96
			lbl.outline_size = 18
			lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
			add_child(lbl)
			_beacon_nodes[k] = lbl
		else:
			lbl = _beacon_nodes[k]
		var pos: Vector2 = info["pos"]
		lbl.visible = sim.fog.is_explored(vt, pos.x, pos.y)
		lbl.text = info["txt"]
		lbl.modulate = info["col"]
		lbl.position = Vector3(pos.x, sim.map_gen.sample_height(pos.x, pos.y) + 4.0 + sin(sim.match_time * 3.5) * 0.32, pos.y)

func _sync_departing(vt: int) -> void:
	while _depart_nodes.size() < sim.departing_riders.size():
		var rider_node: Node3D = _load_model_instance("res://assets/models/unit_cavalry.glb")
		rider_node.scale = Vector3(1.3, 1.3, 1.3)
		add_child(rider_node)
		_depart_nodes.append(rider_node)
	for i in range(_depart_nodes.size()):
		var dn: Node3D = _depart_nodes[i]
		if i >= sim.departing_riders.size():
			dn.visible = false
			continue
		var dr: Dictionary = sim.departing_riders[i]
		dn.visible = sim.fog.is_explored(vt, dr["pos"].x, dr["pos"].y)
		dn.position = Vector3(dr["pos"].x, sim.map_gen.sample_height(dr["pos"].x, dr["pos"].y), dr["pos"].y)
		dn.rotation.y = atan2(dr["dir"].x, dr["dir"].y)

func _on_vfx(ev: Dictionary) -> void:
	var kind: String = str(ev.get("kind", ""))
	if kind == "sunmo_block":
		_sunmo_pulse = 1.6
		return
	var pos: Vector2 = ev.get("pos", Vector2.ZERO)
	if sim and not sim.fog.is_visible(sim.local_team, pos.x, pos.y) and kind not in ["sunmo_peace"]:
		return

	var col := Color(1.0, 0.72, 0.2)
	var max_r: float = float(ev.get("radius", 3.5))
	var dur: float = 0.75
	if kind in ["brush_bloom", "solar_heal", "level_up"]:
		col = Color(0.45, 1.0, 0.55)
		max_r = 7.0
	elif kind in ["solar_aegis", "sunmo_peace"]:
		col = Color(0.30, 0.96, 0.92)
		max_r = 12.0
		dur = 1.2
	elif kind in ["brush_thunder", "solar_zenith"]:
		col = Color(1.0, 0.94, 0.45)
		max_r = 9.0
		dur = 0.95
	elif kind in ["lava_fissure", "demon_legion", "explosion", "cannon_muzzle"]:
		col = Color(1.0, 0.35, 0.08)
	elif kind in ["eclipse_curse", "smoke_poof"]:
		col = Color(0.55, 0.22, 0.85)
		max_r = 6.5

	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 1.0
	cm.bottom_radius = 1.0
	cm.height = 0.35 if kind != "solar_zenith" else 14.0
	mi.mesh = cm
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(col.r, col.g, col.b, 0.62)
	mat.emission_enabled = true
	mat.emission = col
	mat.emission_energy_multiplier = 2.6
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	var gy: float = sim.map_gen.sample_height(pos.x, pos.y)
	mi.position = Vector3(pos.x, gy + (7.0 if kind == "solar_zenith" else 0.25), pos.y)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	_vfx_items.append({"node": mi, "mat": mat, "t": 0.0, "dur": dur, "max_r": max_r})

func _step_vfx(dt: float) -> void:
	var keep: Array[Dictionary] = []
	for v in _vfx_items:
		v["t"] += dt
		var frac: float = v["t"] / v["dur"]
		if frac >= 1.0:
			v["node"].queue_free()
			continue
		var r: float = lerpf(0.6, v["max_r"], frac)
		v["node"].scale = Vector3(r, 1.0, r)
		v["mat"].albedo_color.a = (1.0 - frac) * 0.62
		keep.append(v)
	_vfx_items = keep

func _step_sakura(dt: float) -> void:
	if not _sakura_mm:
		return
	var mm: MultiMesh = _sakura_mm.multimesh
	var t_now: float = sim.match_time if sim else 0.0
	for i in range(_sakura_pos.size()):
		var p: Vector3 = _sakura_pos[i] + _sakura_vel[i] * dt
		if p.y < 0.3:
			p.y = 15.0
			p.x = randf_range(-105.0, 105.0)
			p.z = randf_range(-105.0, 105.0)
		_sakura_pos[i] = p
		var basis := Basis.from_euler(Vector3(t_now * 1.4 + float(i), t_now * 0.9 + float(i) * 0.3, t_now * 1.1))
		mm.set_instance_transform(i, Transform3D(basis, p))

# ==================== BUILDING PLACEMENT GHOST ====================

func show_build_ghost(kind: String, pos: Vector2, rot_y: float, valid: bool) -> void:
	if _ghost_kind != kind:
		hide_build_ghost()
		_ghost_kind = kind
		var st: Dictionary = GameData.BUILDINGS[kind]
		_ghost_root = _load_model_instance(st["model"])
		var sc: float = float(st["scale"])
		_ghost_root.scale = Vector3(sc, sc, sc)
		add_child(_ghost_root)
	if _ghost_root:
		_ghost_root.visible = true
		var gy: float = sim.map_gen.sample_height(pos.x, pos.y)
		_ghost_root.position = Vector3(pos.x, gy, pos.y)
		_ghost_root.rotation.y = rot_y
		_apply_override_recursive(_ghost_root, _ghost_mat_ok if valid else _ghost_mat_bad)

func hide_build_ghost() -> void:
	if _ghost_root:
		_ghost_root.queue_free()
		_ghost_root = null
	_ghost_kind = ""

func _apply_override_recursive(node: Node, mat: Material) -> void:
	if node is MeshInstance3D:
		node.material_override = mat
	for c in node.get_children():
		_apply_override_recursive(c, mat)
