class_name OkamiMinimap
extends Control

signal world_clicked(world_pos: Vector2)
signal world_right_clicked(world_pos: Vector2)

const TEX_RES: int = 96

var sim: GameSim
var cam_rig: CameraRig

var _img: Image
var _tex: ImageTexture
var _base_rgb: PackedByteArray = PackedByteArray()
var _live_rgba: PackedByteArray = PackedByteArray()
var _baked: bool = false
var _accum: float = 0.0
var _dragging: bool = false

func _ready() -> void:
	custom_minimum_size = Vector2(246, 176)
	mouse_filter = Control.MOUSE_FILTER_STOP
	_img = Image.create(TEX_RES, TEX_RES, false, Image.FORMAT_RGBA8)
	_img.fill(Color(0.82, 0.75, 0.61, 1.0))
	_tex = ImageTexture.create_from_image(_img)

func bind(p_sim: GameSim, p_cam: CameraRig) -> void:
	sim = p_sim
	cam_rig = p_cam
	_bake_ukiyoe_terrain()

func _bake_ukiyoe_terrain() -> void:
	# Pre-bake rich hillshaded Japanese woodblock topography ONCE at match start (<3ms total, ZERO per-frame cost!)
	_base_rgb.resize(TEX_RES * TEX_RES * 3)
	_live_rgba.resize(TEX_RES * TEX_RES * 4)
	if not sim:
		return

	var half: float = GameData.HALF_WORLD
	var step_w: float = GameData.WORLD_SIZE / float(TEX_RES)
	var hmap := PackedFloat32Array()
	hmap.resize(TEX_RES * TEX_RES)

	for py in range(TEX_RES):
		var wz: float = -half + (float(py) + 0.5) * step_w
		var row: int = py * TEX_RES
		for px in range(TEX_RES):
			var wx: float = -half + (float(px) + 0.5) * step_w
			hmap[row + px] = sim.map_gen.sample_height(wx, wz)

	for py in range(TEX_RES):
		var wz: float = -half + (float(py) + 0.5) * step_w
		var row: int = py * TEX_RES
		for px in range(TEX_RES):
			var wx: float = -half + (float(px) + 0.5) * step_w
			var h: float = hmap[row + px]
			var h_r: float = hmap[row + min(TEX_RES - 1, px + 1)]
			var h_d: float = hmap[min(TEX_RES - 1, py + 1) * TEX_RES + px]
			var shade: float = clampf(0.92 + (h_r - h) * 0.55 + (h_d - h) * 0.45, 0.62, 1.24)

			var col: Color
			if h < MapGen.WATER_LEVEL - 0.12:
				# Hokusai Prussian-indigo river with turquoise shallows & pale foam bank
				var shallow: float = clampf(1.0 - (MapGen.WATER_LEVEL - h) * 0.9, 0.0, 1.0)
				col = Color(0.11, 0.30, 0.48).lerp(Color(0.24, 0.56, 0.64), shallow)
				if shallow > 0.72:
					col = col.lerp(Color(0.84, 0.82, 0.74), 0.42)
			else:
				# Painterly Japanese woodblock matcha-olive valley + golden courtyards + ink mountain ridges
				col = sim.map_gen.sample_biome_color(wx, wz, h)
				col = Color(col.r * shade, col.g * shade, col.b * shade)
				if h > 2.2:
					col = col.lerp(Color(0.32, 0.28, 0.23), clampf((h - 2.2) / 3.2, 0.0, 0.75))

			var o: int = (row + px) * 3
			_base_rgb[o] = clampi(int(col.r * 255.0), 0, 255)
			_base_rgb[o + 1] = clampi(int(col.g * 255.0), 0, 255)
			_base_rgb[o + 2] = clampi(int(col.b * 255.0), 0, 255)

	_baked = true
	_accum = 99.0

func step(dt: float) -> void:
	if not sim or not sim.active or not _baked:
		return
	_accum += dt
	if _accum < 0.20:
		return
	_accum = 0.0
	_rebuild_live_texture()
	queue_redraw()

func _rebuild_live_texture() -> void:
	var vt: int = sim.local_team
	var fog_en: bool = sim.fog.fog_enabled
	var ex_arr: PackedByteArray = sim.fog.explored[vt]
	var vi_arr: PackedByteArray = sim.fog.visible[vt]

	for i in range(TEX_RES * TEX_RES):
		var o4: int = i * 4
		if fog_en and ex_arr[i] <= 28:
			# Warm Ōkami unpainted rice-paper scroll with subtle sumi-e cloud swirls!
			var x: int = i % TEX_RES
			var y: int = i / TEX_RES
			var sw: int = int((sin(float(x) * 0.24 + float(y) * 0.16) * 0.5 + 0.5) * 28.0)
			_live_rgba[o4] = 204 - sw
			_live_rgba[o4 + 1] = 188 - sw
			_live_rgba[o4 + 2] = 154 - (sw >> 1)
			_live_rgba[o4 + 3] = 255
		else:
			var o3: int = i * 3
			var r: int = _base_rgb[o3]
			var g: int = _base_rgb[o3 + 1]
			var b: int = _base_rgb[o3 + 2]
			if fog_en and vi_arr[i] <= 28:
				# Explored sepia-memory tint
				r = (r * 62 + 210 * 18) / 100
				g = (g * 58 + 195 * 18) / 100
				b = (b * 52 + 165 * 18) / 100
			_live_rgba[o4] = r
			_live_rgba[o4 + 1] = g
			_live_rgba[o4 + 2] = b
			_live_rgba[o4 + 3] = 255

	# Subtle forest canopy & gold/stone ore flecks
	for res in sim.resources.values():
		if fog_en and not sim.fog.is_explored(vt, res["pos"].x, res["pos"].y):
			continue
		var c := Color(0.16, 0.34, 0.14)
		if res["res_type"] == "gold":
			c = Color(0.98, 0.80, 0.22)
		elif res["res_type"] == "stone":
			c = Color(0.68, 0.70, 0.74)
		elif res["kind"] == "tree_sakura":
			c = Color(0.95, 0.65, 0.74)
		elif res["kind"] == "tree_maple":
			c = Color(0.86, 0.34, 0.18)
		_plot_px(res["pos"], c, 0)

	_img.set_data(TEX_RES, TEX_RES, false, Image.FORMAT_RGBA8, _live_rgba)
	_tex.update(_img)

func _plot_px(wp: Vector2, col: Color, rad: int) -> void:
	var px: int = clampi(int(((wp.x + GameData.HALF_WORLD) / GameData.WORLD_SIZE) * float(TEX_RES)), 0, TEX_RES - 1)
	var py: int = clampi(int(((wp.y + GameData.HALF_WORLD) / GameData.WORLD_SIZE) * float(TEX_RES)), 0, TEX_RES - 1)
	var r: int = int(col.r * 255.0)
	var g: int = int(col.g * 255.0)
	var b: int = int(col.b * 255.0)
	for dy in range(-rad, rad + 1):
		var ny: int = py + dy
		if ny < 0 or ny >= TEX_RES:
			continue
		var row: int = ny * TEX_RES
		for dx in range(-rad, rad + 1):
			var nx: int = px + dx
			if nx >= 0 and nx < TEX_RES:
				var o: int = (row + nx) * 4
				_live_rgba[o] = r
				_live_rgba[o + 1] = g
				_live_rgba[o + 2] = b
				_live_rgba[o + 3] = 255

# Isometric diamond projection: keeps EVERY entity dot 100% aligned with the Ukiyo-e scroll terrain!
func _world_to_diamond(wp: Vector2) -> Vector2:
	var nx: float = clampf(wp.x / GameData.HALF_WORLD, -0.96, 0.96)
	var nz: float = clampf(wp.y / GameData.HALF_WORLD, -0.96, 0.96)
	var cx: float = size.x * 0.5
	var cy: float = size.y * 0.5
	var rx: float = size.x * 0.44
	var ry: float = size.y * 0.42
	var dx: float = (nx - nz) * 0.5
	var dy: float = (nx + nz) * 0.5
	return Vector2(cx + dx * rx, cy + dy * ry)

func _diamond_to_world(local_p: Vector2) -> Vector2:
	var cx: float = size.x * 0.5
	var cy: float = size.y * 0.5
	var rx: float = maxf(1.0, size.x * 0.44)
	var ry: float = maxf(1.0, size.y * 0.42)
	var u: float = (local_p.x - cx) / rx
	var v: float = (local_p.y - cy) / ry
	var nx: float = clampf(u + v, -1.0, 1.0)
	var nz: float = clampf(v - u, -1.0, 1.0)
	return Vector2(nx * GameData.HALF_WORLD, nz * GameData.HALF_WORLD)

func _draw() -> void:
	var cx: float = size.x * 0.5
	var cy: float = size.y * 0.5
	var rx: float = size.x * 0.44
	var ry: float = size.y * 0.42

	var poly := PackedVector2Array([
		Vector2(cx, cy - ry), # Top (North-West corner)
		Vector2(cx + rx, cy), # Right (North-East)
		Vector2(cx, cy + ry), # Bottom (South-East)
		Vector2(cx - rx, cy), # Left (South-West)
	])
	var uvs := PackedVector2Array([
		Vector2(0.0, 0.0),
		Vector2(1.0, 0.0),
		Vector2(1.0, 1.0),
		Vector2(0.0, 1.0),
	])

	# Ornate outer black-lacquer backing diamond + subtle shadow
	var outer_poly := PackedVector2Array([
		Vector2(cx, cy - ry - 6.0),
		Vector2(cx + rx + 8.0, cy),
		Vector2(cx, cy + ry + 6.0),
		Vector2(cx - rx - 8.0, cy),
	])
	draw_colored_polygon(outer_poly, Color(0.07, 0.055, 0.045, 0.94))

	# Textured isometric Japanese scroll terrain diamond!
	draw_polygon(poly, PackedColorArray([Color.WHITE, Color.WHITE, Color.WHITE, Color.WHITE]), uvs, _tex)

	if sim and sim.active:
		var vt: int = sim.local_team
		var fog_en: bool = sim.fog.fog_enabled

		# Sacred turquoise Sunmo Shield ring around Edoia City (when explored/accepted)
		var ep: Vector2 = sim.edoia_quest["edoia_pos"]
		if not fog_en or sim.fog.is_explored(vt, ep.x, ep.y) or sim.edoia_quest["phase"] == "accepted":
			var ep_d: Vector2 = _world_to_diamond(ep)
			draw_arc(ep_d, 10.5, 0.0, TAU, 20, Color(0.28, 0.98, 0.90, 0.9), 2.0)

		# Buildings (crisp ink-bordered clan squares)
		for b in sim.buildings.values():
			if b["team"] != vt and fog_en and not sim.fog.is_explored(vt, b["pos"].x, b["pos"].y):
				continue
			var bp: Vector2 = _world_to_diamond(b["pos"])
			var sz: float = 5.5 if b["kind"] in ["town_center", "castle"] else 3.8
			draw_rect(Rect2(bp - Vector2(sz * 0.5 + 1.0, sz * 0.5 + 1.0), Vector2(sz + 2.0, sz + 2.0)), Color(0.05, 0.04, 0.03, 0.9))
			draw_rect(Rect2(bp - Vector2(sz * 0.5, sz * 0.5), Vector2(sz, sz)), GameData.team_accent(b["team"]))

		# Units (bright dots with hero golden halo!)
		for u in sim.units.values():
			if u["team"] != vt and fog_en and not sim.fog.is_visible(vt, u["pos"].x, u["pos"].y):
				continue
			var up: Vector2 = _world_to_diamond(u["pos"])
			if u["is_hero"]:
				draw_circle(up, 4.2, Color(1.0, 0.88, 0.24))
				draw_circle(up, 2.6, GameData.team_accent(u["team"]))
			else:
				draw_circle(up, 2.2, GameData.team_accent(u["team"]))

		# Pulsing Quest & Homestead Golden Stars
		var pulse: float = 0.7 + 0.3 * sin(sim.match_time * 5.0)
		var sq: Dictionary = sim.samurai_quest
		if sq["phase"] in ["accepted", "wife_freed"] or (not fog_en or sim.fog.is_explored(vt, sq["house_pos"].x, sq["house_pos"].y)):
			if sq["phase"] in ["unmet", "accepted", "wife_freed"]:
				var qp: Vector2 = _world_to_diamond(sq["house_pos"])
				draw_circle(qp, 4.6 * pulse, Color(1.0, 0.88, 0.25, 0.95))
				draw_arc(qp, 7.0 * pulse, 0.0, TAU, 16, Color(1.0, 0.92, 0.45, 0.85), 1.5)
		for h in sim.homesteads:
			if h["state"] == "open" and (not fog_en or sim.fog.is_explored(vt, h["pos"].x, h["pos"].y)):
				var hp: Vector2 = _world_to_diamond(h["pos"])
				draw_circle(hp, 3.0, Color(1.0, 0.72, 0.24, 0.95))

		# Live Camera Frustum Box (white calligraphy viewfinder!)
		if cam_rig:
			var cp := Vector2(cam_rig.focus_pos.x, cam_rig.focus_pos.z)
			var half_view: float = cam_rig.zoom_dist * 0.55
			var c0: Vector2 = _world_to_diamond(cp + Vector2(-half_view, -half_view))
			var c1: Vector2 = _world_to_diamond(cp + Vector2(half_view, -half_view))
			var c2: Vector2 = _world_to_diamond(cp + Vector2(half_view, half_view))
			var c3: Vector2 = _world_to_diamond(cp + Vector2(-half_view, half_view))
			var cam_box := PackedVector2Array([c0, c1, c2, c3, c0])
			draw_polyline(cam_box, Color(1.0, 0.97, 0.88, 0.92), 1.6, true)

	# Burnished gold double-bezel Japanese diamond frame + corner ornaments + compass letters!
	var border_in := PackedVector2Array([poly[0], poly[1], poly[2], poly[3], poly[0]])
	var border_out := PackedVector2Array([outer_poly[0], outer_poly[1], outer_poly[2], outer_poly[3], outer_poly[0]])
	draw_polyline(border_out, Color("#d4af57"), 2.2, true)
	draw_polyline(border_in, Color("#8a6828"), 1.2, true)
	for pt in outer_poly:
		draw_circle(pt, 3.6, Color("#f2cf70"))
		draw_circle(pt, 1.8, Color("#523914"))

	var font: Font = ThemeDB.fallback_font
	draw_string(font, Vector2(cx - 4.0, 11.0), "С", HORIZONTAL_ALIGNMENT_CENTER, -1, 11, Color("#f7d88b"))
	draw_string(font, Vector2(cx - 4.0, size.y - 2.0), "Ю", HORIZONTAL_ALIGNMENT_CENTER, -1, 11, Color("#f7d88b"))
	draw_string(font, Vector2(4.0, cy + 4.0), "З", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("#f7d88b"))
	draw_string(font, Vector2(size.x - 13.0, cy + 4.0), "В", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("#f7d88b"))

func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.button_index == MOUSE_BUTTON_LEFT:
			_dragging = mb.pressed
			if mb.pressed:
				world_clicked.emit(_diamond_to_world(mb.position))
		elif mb.button_index == MOUSE_BUTTON_RIGHT and mb.pressed:
			world_right_clicked.emit(_diamond_to_world(mb.position))
	elif event is InputEventMouseMotion and _dragging:
		world_clicked.emit(_diamond_to_world(event.position))
