class_name CameraRig
extends Node3D

var camera: Camera3D
var okami_post_quad: MeshInstance3D
var focus_pos: Vector3 = Vector3(-76.0, 0.5, 74.0)
var zoom_dist: float = 34.0
var yaw_rad: float = 0.0
var pitch_deg: float = -48.0
var lock_qe_rotate: bool = false
var _mmb_dragging: bool = false

func _ready() -> void:
	camera = Camera3D.new()
	camera.fov = 44.0
	camera.near = 0.5
	camera.far = 360.0
	add_child(camera)

	# Authentic Ōkami Fullscreen Sumi-e Ink Outline + Washi Rice-Paper Canvas Post-Process!
	var qm := QuadMesh.new()
	qm.flip_faces = true
	qm.size = Vector2(2.0, 2.0)
	var pmat := ShaderMaterial.new()
	pmat.shader = load("res://shaders/okami_sumie_post.gdshader")
	pmat.render_priority = -10
	okami_post_quad = MeshInstance3D.new()
	okami_post_quad.mesh = qm
	okami_post_quad.material_override = pmat
	okami_post_quad.extra_cull_margin = 16384.0
	okami_post_quad.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	camera.add_child(okami_post_quad)

	_update_transform()

func snap_to(world_xz: Vector2, dist: float = -1.0) -> void:
	focus_pos.x = clampf(world_xz.x, -GameData.HALF_WORLD + 8.0, GameData.HALF_WORLD - 8.0)
	focus_pos.z = clampf(world_xz.y, -GameData.HALF_WORLD + 8.0, GameData.HALF_WORLD - 8.0)
	if dist > 4.0:
		zoom_dist = clampf(dist, 12.0, 76.0)
	_update_transform()

func handle_input(event: InputEvent, ui_blocked: bool) -> void:
	if ui_blocked:
		return
	if event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			zoom_dist = clampf(zoom_dist - 3.4, 12.0, 76.0)
			_update_transform()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			zoom_dist = clampf(zoom_dist + 3.4, 12.0, 76.0)
			_update_transform()
		elif mb.button_index == MOUSE_BUTTON_MIDDLE:
			_mmb_dragging = mb.pressed
	elif event is InputEventMouseMotion and _mmb_dragging:
		var mm: InputEventMouseMotion = event
		var pan_spd: float = zoom_dist * 0.0022
		var right := Vector3(cos(yaw_rad), 0.0, -sin(yaw_rad))
		var fwd := Vector3(-sin(yaw_rad), 0.0, -cos(yaw_rad))
		focus_pos -= right * (mm.relative.x * pan_spd)
		focus_pos += fwd * (mm.relative.y * pan_spd)
		_clamp_focus()
		_update_transform()

func step(dt: float, allow_keys: bool) -> void:
	if not allow_keys:
		return
	var move := Vector2.ZERO
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
		move.y += 1.0
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
		move.y -= 1.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		move.x -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		move.x += 1.0

	if not lock_qe_rotate:
		if Input.is_key_pressed(KEY_Q):
			yaw_rad += 1.45 * dt
		if Input.is_key_pressed(KEY_E):
			yaw_rad -= 1.45 * dt

	if move.length_squared() > 0.001:
		move = move.normalized()
		var spd: float = (22.0 + zoom_dist * 0.85) * dt
		var right := Vector3(cos(yaw_rad), 0.0, -sin(yaw_rad))
		var fwd := Vector3(-sin(yaw_rad), 0.0, -cos(yaw_rad))
		focus_pos += (right * move.x + fwd * move.y) * spd
		_clamp_focus()

	_update_transform()

func screen_to_ground(screen_pos: Vector2, map_gen: MapGen) -> Vector3:
	var orig: Vector3 = camera.project_ray_origin(screen_pos)
	var dir: Vector3 = camera.project_ray_normal(screen_pos)
	if absf(dir.y) < 0.001:
		return Vector3(focus_pos.x, 0.5, focus_pos.z)
	var t: float = (0.45 - orig.y) / dir.y
	if t < 0.0:
		t = 40.0
	var p: Vector3 = orig + dir * t
	p.x = clampf(p.x, -GameData.HALF_WORLD + 3.0, GameData.HALF_WORLD - 3.0)
	p.z = clampf(p.z, -GameData.HALF_WORLD + 3.0, GameData.HALF_WORLD - 3.0)
	p.y = map_gen.sample_height(p.x, p.z)
	return p

func _clamp_focus() -> void:
	var lim: float = GameData.HALF_WORLD - 10.0
	focus_pos.x = clampf(focus_pos.x, -lim, lim)
	focus_pos.z = clampf(focus_pos.z, -lim, lim)

func _update_transform() -> void:
	var pr: float = deg_to_rad(-pitch_deg)
	var horiz: float = cos(pr) * zoom_dist
	var vert: float = sin(pr) * zoom_dist
	var offset := Vector3(sin(yaw_rad) * horiz, vert, cos(yaw_rad) * horiz)
	camera.global_position = focus_pos + offset
	camera.look_at(focus_pos, Vector3.UP)
