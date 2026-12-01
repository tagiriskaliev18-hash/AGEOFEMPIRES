class_name InputRig
extends Node

signal selection_changed()
signal mode_changed(mode_text: String)
signal command_issued(cmd: Dictionary)

var sim: GameSim
var cam_rig: CameraRig
var world_view: WorldView
var marquee_rect_node: ColorRect

var mode: String = "normal" # normal | build | skill | brush | attack_move
var build_kind: String = ""
var build_rot_y: float = 0.0
var pending_skill_slot: int = 0
var pending_skill_unit: int = -1
var pending_brush_id: String = ""

var _dragging: bool = false
var _drag_start: Vector2 = Vector2.ZERO
var _drag_now: Vector2 = Vector2.ZERO

func bind(p_sim: GameSim, p_cam: CameraRig, p_view: WorldView, p_marquee: ColorRect) -> void:
	sim = p_sim
	cam_rig = p_cam
	world_view = p_view
	marquee_rect_node = p_marquee

func enter_build_mode(kind: String) -> void:
	mode = "build"
	build_kind = kind
	build_rot_y = 0.0
	cam_rig.lock_qe_rotate = true
	mode_changed.emit("Постройка: %s (ЛКМ — поставить, Q/E — повернуть, ПКМ/Esc — отмена)" % GameData.BUILDINGS[kind]["name"])

func enter_skill_mode(unit_id: int, slot: int, title: String) -> void:
	mode = "skill"
	pending_skill_unit = unit_id
	pending_skill_slot = slot
	cam_rig.lock_qe_rotate = false
	world_view.hide_build_ghost()
	mode_changed.emit("Умение [%d]: %s — выберите цель ЛКМ (ПКМ/Esc — отмена)" % [slot, title])

func enter_brush_mode(power_id: String, title: String) -> void:
	mode = "brush"
	pending_brush_id = power_id
	cam_rig.lock_qe_rotate = false
	world_view.hide_build_ghost()
	mode_changed.emit("Небесная Кисть: %s — выберите точку ЛКМ (ПКМ/Esc — отмена)" % title)

func cancel_mode() -> void:
	mode = "normal"
	build_kind = ""
	pending_skill_slot = 0
	pending_skill_unit = -1
	pending_brush_id = ""
	cam_rig.lock_qe_rotate = false
	world_view.hide_build_ghost()
	mode_changed.emit("")

func handle_input(event: InputEvent, ui_blocked: bool) -> void:
	if not sim or not sim.active:
		return

	if event is InputEventKey and event.pressed and not event.echo:
		var ke: InputEventKey = event
		if ke.keycode == KEY_ESCAPE:
			if mode != "normal":
				cancel_mode()
				return
		elif ke.keycode == KEY_Q and mode == "build":
			build_rot_y += PI * 0.25
			return
		elif ke.keycode == KEY_E and mode == "build":
			build_rot_y -= PI * 0.25
			return
		elif ke.keycode == KEY_DELETE:
			if world_view.selected_bldg_id != -1 and sim.buildings.has(world_view.selected_bldg_id):
				var b: Dictionary = sim.buildings[world_view.selected_bldg_id]
				if b["team"] == sim.local_team:
					_dispatch({"op": "demolish", "bldg_id": world_view.selected_bldg_id})
					world_view.selected_bldg_id = -1
					selection_changed.emit()
			return
		elif ke.keycode == KEY_P:
			_dispatch({"op": "sunmo_peace"})
			return
		elif ke.keycode in [KEY_1, KEY_2, KEY_3, KEY_4]:
			var slot: int = int(ke.keycode - KEY_1) + 1
			_trigger_hero_hotkey(slot)
			return
		elif ke.keycode == KEY_Z:
			enter_brush_mode("bloom", "Цветение")
			return
		elif ke.keycode == KEY_X:
			enter_brush_mode("sunburst", "Вспышка Солнца")
			return
		elif ke.keycode == KEY_C:
			enter_brush_mode("galestorm", "Вихрь Кадзэ")
			return
		elif ke.keycode == KEY_V:
			enter_brush_mode("thunder", "Молния Райдзина")
			return

	if ui_blocked:
		return

	if event is InputEventMouseMotion:
		var mm: InputEventMouseMotion = event
		if mode == "build" and build_kind != "":
			var g: Vector3 = cam_rig.screen_to_ground(mm.position, sim.map_gen)
			var valid: bool = not sim.map_gen.is_water(g.x, g.z)
			world_view.show_build_ghost(build_kind, Vector2(g.x, g.z), build_rot_y, valid)
		if _dragging:
			_drag_now = mm.position
			_update_marquee_visual()
	elif event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				var g: Vector3 = cam_rig.screen_to_ground(mb.position, sim.map_gen)
				var g2 := Vector2(g.x, g.z)
				if mode == "build" and build_kind != "":
					var builders: Array = _get_selected_villagers()
					_dispatch({"op": "place_building", "builders": builders, "kind": build_kind, "x": g2.x, "z": g2.y, "rot_y": build_rot_y})
					if not Input.is_key_pressed(KEY_SHIFT):
						cancel_mode()
					return
				elif mode == "skill":
					_dispatch({"op": "hero_skill", "unit_id": pending_skill_unit, "slot": pending_skill_slot, "x": g2.x, "z": g2.y})
					cancel_mode()
					return
				elif mode == "brush":
					_dispatch({"op": "brush", "power_id": pending_brush_id, "x": g2.x, "z": g2.y})
					cancel_mode()
					return
				_dragging = true
				_drag_start = mb.position
				_drag_now = mb.position
			else:
				if _dragging:
					_dragging = false
					if marquee_rect_node:
						marquee_rect_node.visible = false
					if _drag_start.distance_to(_drag_now) < 8.0:
						_select_at_point(_drag_now)
					else:
						_select_in_marquee()
		elif mb.button_index == MOUSE_BUTTON_RIGHT and mb.pressed:
			if mode != "normal":
				cancel_mode()
				return
			_handle_right_click(mb.position)

func _trigger_hero_hotkey(slot: int) -> void:
	for uid in world_view.selected_unit_ids:
		if not sim.units.has(uid):
			continue
		var u: Dictionary = sim.units[uid]
		if slot == 1 and GameData.UNITS[u["kind"]].get("can_stealth", false):
			_dispatch({"op": "hero_skill", "unit_id": uid, "slot": 1, "x": u["pos"].x, "z": u["pos"].y})
			return
		if u["is_hero"] and GameData.HERO_SKILLS.has(u["kind"]):
			var sk: Dictionary = GameData.HERO_SKILLS[u["kind"]][slot - 1]
			if sk["target"] == "self":
				_dispatch({"op": "hero_skill", "unit_id": uid, "slot": slot, "x": u["pos"].x, "z": u["pos"].y})
			else:
				enter_skill_mode(uid, slot, sk["name"])
			return

func _update_marquee_visual() -> void:
	if not marquee_rect_node:
		return
	var tl := Vector2(minf(_drag_start.x, _drag_now.x), minf(_drag_start.y, _drag_now.y))
	var br := Vector2(maxf(_drag_start.x, _drag_now.x), maxf(_drag_start.y, _drag_now.y))
	marquee_rect_node.position = tl
	marquee_rect_node.size = br - tl
	marquee_rect_node.visible = (br - tl).length() > 6.0

func _select_at_point(screen_pos: Vector2) -> void:
	var g: Vector3 = cam_rig.screen_to_ground(screen_pos, sim.map_gen)
	var gp := Vector2(g.x, g.z)
	world_view.selected_unit_ids.clear()
	world_view.selected_bldg_id = -1

	# 1. Closest visible unit
	var best_u: int = -1
	var best_d: float = 2.4
	for uid in sim.units.keys():
		var u: Dictionary = sim.units[uid]
		if u["team"] != sim.local_team and not sim.fog.is_visible(sim.local_team, u["pos"].x, u["pos"].y):
			continue
		var d: float = gp.distance_to(u["pos"])
		if d < best_d + u["radius"]:
			best_d = d
			best_u = uid
	if best_u != -1:
		world_view.selected_unit_ids = [best_u]
		selection_changed.emit()
		return

	# 2. Closest explored building
	var best_b: int = -1
	var best_bd: float = 5.5
	for bid in sim.buildings.keys():
		var b: Dictionary = sim.buildings[bid]
		if b["team"] != sim.local_team and not sim.fog.is_explored(sim.local_team, b["pos"].x, b["pos"].y):
			continue
		var d: float = gp.distance_to(b["pos"])
		if d < b["radius"] + 1.4 and d < best_bd:
			best_bd = d
			best_b = bid
	if best_b != -1:
		world_view.selected_bldg_id = best_b
	selection_changed.emit()

func _select_in_marquee() -> void:
	var rect := Rect2(
		Vector2(minf(_drag_start.x, _drag_now.x), minf(_drag_start.y, _drag_now.y)),
		Vector2(absf(_drag_now.x - _drag_start.x), absf(_drag_now.y - _drag_start.y))
	)
	world_view.selected_unit_ids.clear()
	world_view.selected_bldg_id = -1
	for uid in sim.units.keys():
		var u: Dictionary = sim.units[uid]
		if u["team"] != sim.local_team:
			continue
		var gy: float = sim.map_gen.sample_height(u["pos"].x, u["pos"].y)
		var wp := Vector3(u["pos"].x, gy + 0.8, u["pos"].y)
		if cam_rig.camera.is_position_behind(wp):
			continue
		var sp: Vector2 = cam_rig.camera.unproject_position(wp)
		if rect.has_point(sp):
			world_view.selected_unit_ids.append(uid)
	selection_changed.emit()

func _handle_right_click(screen_pos: Vector2) -> void:
	var g: Vector3 = cam_rig.screen_to_ground(screen_pos, sim.map_gen)
	var gp := Vector2(g.x, g.z)

	# Rally point if own building is selected
	if world_view.selected_bldg_id != -1 and sim.buildings.has(world_view.selected_bldg_id):
		var sb: Dictionary = sim.buildings[world_view.selected_bldg_id]
		if sb["team"] == sim.local_team:
			sb["rally"] = gp
			return

	var sel: Array = world_view.selected_unit_ids
	if sel.is_empty():
		return

	# Check unit under cursor
	for uid in sim.units.keys():
		var u: Dictionary = sim.units[uid]
		if u["team"] != sim.local_team and not sim.fog.is_visible(sim.local_team, u["pos"].x, u["pos"].y):
			continue
		if gp.distance_to(u["pos"]) <= u["radius"] + 1.4:
			# Clicking a lone homestead villager opens dialog if close, or moves there
			if u["kind"] == "homestead_villager" and not Input.is_key_pressed(KEY_ALT):
				for h in sim.homesteads:
					if h["villager_id"] == uid and h["state"] == "open":
						var sp: Dictionary = h["spec"]
						sim.homestead_dialog_requested.emit(h["id"], sp["title"], sp["request"], sp["help_label"], sp["pillage_label"], sim.local_team)
						return
			if u["team"] != sim.local_team:
				_dispatch({"op": "attack_unit", "units": sel.duplicate(), "target_id": uid})
				return

	# Check building under cursor
	for bid in sim.buildings.keys():
		var b: Dictionary = sim.buildings[bid]
		if b["team"] != sim.local_team and not sim.fog.is_explored(sim.local_team, b["pos"].x, b["pos"].y):
			continue
		if gp.distance_to(b["pos"]) <= b["radius"] + 1.2:
			if b["team"] == sim.local_team:
				var vills: Array = _get_selected_villagers()
				if vills.size() > 0:
					if not b["built"]:
						for vid in vills:
							sim.units[vid]["state"] = "build"
							sim.units[vid]["target_bldg"] = bid
						return
					elif b["kind"] == "shrine":
						_dispatch({"op": "pray", "units": vills, "shrine_id": bid})
						return
					elif b["kind"] == "farm":
						_dispatch({"op": "farm", "units": vills, "farm_id": bid})
						return
			else:
				_dispatch({"op": "attack_bldg", "units": sel.duplicate(), "target_id": bid})
				return

	# Check resource under cursor
	var vills2: Array = _get_selected_villagers()
	if vills2.size() > 0:
		for rid in sim.resources.keys():
			var r: Dictionary = sim.resources[rid]
			if not sim.fog.is_explored(sim.local_team, r["pos"].x, r["pos"].y):
				continue
			if gp.distance_to(r["pos"]) <= r["radius"] + 1.5:
				_dispatch({"op": "gather", "units": vills2, "res_id": rid})
				return

	_dispatch({"op": "move", "units": sel.duplicate(), "x": gp.x, "z": gp.y, "attack_move": Input.is_key_pressed(KEY_A)})

func _get_selected_villagers() -> Array:
	var out: Array = []
	for uid in world_view.selected_unit_ids:
		if sim.units.has(uid) and sim.units[uid]["team"] == sim.local_team and sim.units[uid]["kind"] == "villager":
			out.append(uid)
	return out

func _dispatch(cmd: Dictionary) -> void:
	cmd["team"] = sim.local_team
	command_issued.emit(cmd)
