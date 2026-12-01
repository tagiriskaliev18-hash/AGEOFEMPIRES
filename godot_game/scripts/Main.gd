extends Node3D

var sim: GameSim = GameSim.new()
var world_view: WorldView
var cam_rig: CameraRig
var input_rig: InputRig
var net_mgr: NetManager
var hud: HudRoot

var _qa_mode: bool = false
var _qa_stage: int = 0
var _qa_timer: float = 0.0
var _qa_dir: String = ""
var _qa_fps_samples: Array[float] = []

func _ready() -> void:
	# IMMEDIATELY apply custom Japanese gold-and-indigo taskbar & window icon (NO Godot robot!)
	DisplayServer.window_set_title("ŌKAMI: Эпоха Сёгуната")
	var icon_tex = ResourceLoader.load("res://assets/branding/okami_icon.png")
	if icon_tex is Texture2D:
		var icon_img: Image = icon_tex.get_image()
		if icon_img:
			DisplayServer.set_icon(icon_img)

	world_view = WorldView.new()
	add_child(world_view)

	cam_rig = CameraRig.new()
	add_child(cam_rig)

	net_mgr = NetManager.new()
	add_child(net_mgr)

	hud = HudRoot.new()
	add_child(hud)

	input_rig = InputRig.new()
	add_child(input_rig)
	input_rig.bind(sim, cam_rig, world_view, hud.marquee_rect)

	hud.sim = sim
	hud.world_view = world_view
	hud.input_rig = input_rig
	hud.net_mgr = net_mgr

	# Wire Signals
	hud.start_skirmish.connect(_on_start_match)
	hud.host_mp.connect(func(pn, port, cnt): net_mgr.host_game(pn, port, cnt))
	hud.join_mp.connect(func(ip, pn, port): net_mgr.join_game(ip, pn, port))
	hud.mp_set_count.connect(func(cnt): net_mgr.set_lobby_player_count(cnt))
	hud.mp_send_chat.connect(func(txt): net_mgr.send_chat(txt))
	hud.mp_launch.connect(func(): net_mgr.host_launch_match())
	hud.mp_leave.connect(func():
		net_mgr.leave()
		hud.set_mp_status("Отключено от сетевого лобби.")
		hud.update_lobby_ui([], [])
	)
	hud.return_to_menu.connect(func():
		sim.active = false
		net_mgr.leave()
		hud.show_menu()
	)
	hud.toggle_ultra_quality.connect(func(u): world_view.set_ultra_quality(u))
	hud.ui_command.connect(_on_local_command)
	hud.minimap_clicked.connect(func(wp): cam_rig.snap_to(wp))
	hud.focus_camera.connect(func(wp): cam_rig.snap_to(wp, 30.0))

	input_rig.command_issued.connect(_on_local_command)
	input_rig.mode_changed.connect(func(txt): hud.set_mode_text(txt))

	net_mgr.lobby_updated.connect(func(slots, chat): hud.update_lobby_ui(slots, chat))
	net_mgr.status_changed.connect(func(msg): hud.set_mp_status(msg))
	net_mgr.match_start_received.connect(_on_start_match)
	net_mgr.remote_command_received.connect(_execute_command)

	sim.toast_emitted.connect(func(msg, kind): hud.show_toast(msg, kind))
	sim.global_quest_banner.connect(func(title, body, _team, pos): hud.show_global_banner(title, body, pos))
	sim.quest_dialog_requested.connect(func(qk, title, body, team):
		if team == sim.local_team:
			hud.show_quest_dialog(qk, title, body)
	)
	sim.homestead_dialog_requested.connect(func(hid, title, body, hl, pl, team):
		if team == sim.local_team:
			hud.show_homestead_dialog(hid, title, body, hl, pl)
	)
	sim.match_ended.connect(func(_winner, reason): hud.show_global_banner("ИТОГ БИТВЫ", reason, Vector2.ZERO))

	# Check automated Vulkan QA screenshot & FPS benchmark mode (--qa-shots=<dir>)
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--qa-shots="):
			_qa_mode = true
			_qa_dir = arg.substr(11)
			DirAccess.make_dir_recursive_absolute(_qa_dir)
			print("QA_MODE_ENABLED dir=", _qa_dir)

func _on_start_match(cfg: Dictionary) -> void:
	sim.start_match(cfg)
	world_view.selected_unit_ids.clear()
	world_view.selected_bldg_id = -1
	world_view.bind_sim(sim)
	var sp: Vector2 = sim.map_gen.spawn_points[sim.local_team]
	cam_rig.snap_to(sp, 32.0)
	hud.show_game(bool(cfg.get("sandbox", false)), cam_rig)

func _on_local_command(cmd: Dictionary) -> void:
	if not cmd.has("team"):
		cmd["team"] = sim.local_team
	var op: String = str(cmd.get("op", ""))
	if op.begins_with("sb_"):
		_execute_command(cmd)
		return
	net_mgr.send_command(cmd)

func _execute_command(cmd: Dictionary) -> void:
	if not sim.active:
		return
	var team: int = int(cmd.get("team", sim.local_team))
	var op: String = str(cmd.get("op", ""))
	match op:
		"move":
			sim.cmd_move(team, cmd["units"], Vector2(float(cmd["x"]), float(cmd["z"])), bool(cmd.get("attack_move", false)))
		"attack_unit":
			sim.cmd_attack_unit(team, cmd["units"], int(cmd["target_id"]))
		"attack_bldg":
			sim.cmd_attack_building(team, cmd["units"], int(cmd["target_id"]))
		"gather":
			sim.cmd_gather(team, cmd["units"], int(cmd["res_id"]))
		"pray":
			sim.cmd_pray(team, cmd["units"], int(cmd["shrine_id"]))
		"farm":
			sim.cmd_farm(team, cmd["units"], int(cmd["farm_id"]))
		"place_building":
			sim.cmd_place_building(team, cmd["builders"], str(cmd["kind"]), Vector2(float(cmd["x"]), float(cmd["z"])), float(cmd.get("rot_y", 0.0)))
		"demolish":
			sim.cmd_demolish_building(team, int(cmd["bldg_id"]))
		"train":
			sim.cmd_train(team, int(cmd["bldg_id"]), str(cmd["kind"]))
		"age_up":
			sim.cmd_age_up(team)
		"sunmo_peace":
			sim.cmd_activate_sunmo_peace(team)
		"brush":
			sim.cmd_cast_brush(team, str(cmd["power_id"]), Vector2(float(cmd["x"]), float(cmd["z"])))
		"hero_skill":
			sim.cmd_cast_hero_skill(team, int(cmd["unit_id"]), int(cmd["slot"]), Vector2(float(cmd["x"]), float(cmd["z"])))
		"accept_quest":
			sim.accept_quest(str(cmd["quest"]), team)
		"homestead":
			sim.resolve_homestead(int(cmd["id"]), str(cmd["choice"]), team)
		"sb_res":
			sim.sandbox_add_resources(team)
		"sb_fog":
			var en: bool = sim.sandbox_toggle_fog()
			world_view.terrain.set_fog_enabled(en)
			hud.show_toast("Туман войны: %s" % ("ВКЛ" if en else "ВЫКЛ"))
		"sb_spawn":
			var p2 := Vector2(cam_rig.focus_pos.x, cam_rig.focus_pos.z) + Vector2(randf_range(-4.0, 4.0), randf_range(-4.0, 4.0))
			var uid: int = sim.sandbox_spawn_unit(team, str(cmd["kind"]), p2)
			world_view.selected_unit_ids = [uid]
		"sb_karma":
			sim.modify_alignment(team, float(cmd["delta"]), "Тест кармы")

func _unhandled_input(event: InputEvent) -> void:
	if not sim.active:
		return
	var blocked: bool = hud.is_pointer_over_ui()
	cam_rig.handle_input(event, blocked)
	input_rig.handle_input(event, blocked)

func _process(delta: float) -> void:
	if sim.active:
		cam_rig.step(delta, not hud.is_pointer_over_ui())
		sim.step(delta)
		world_view.sync_all(delta)
	hud.step(delta)

	if _qa_mode:
		_step_qa(delta)

func _step_qa(dt: float) -> void:
	_qa_timer += dt
	# Only sample sustained gameplay FPS in stage 1 (after initial GLB load settles!)
	if _qa_stage == 1 and _qa_timer >= 0.6 and Engine.get_frames_per_second() > 0:
		_qa_fps_samples.append(float(Engine.get_frames_per_second()))

	if _qa_stage == 0 and _qa_timer >= 0.7:
		_save_qa_shot("01_main_menu.png")
		_qa_stage = 1
		_qa_timer = 0.0
		_on_start_match({"player_count": 5, "local_team": 0, "slot_civs": ["oda", "takeda", "tokugawa", "iga", "uesugi"], "human_teams": [0], "seed": 2026, "sandbox": true})
	elif _qa_stage == 1 and _qa_timer >= 2.2:
		_save_qa_shot("02_ingame_5p_fog_hud.png")
		_qa_stage = 2
		_qa_timer = 0.0
		# Showcase all 3 Heroes (including v4 Dragon Kansai & Shiro!), archers, Arrow Hail & Demon Barracks!
		sim.sandbox_toggle_fog()
		world_view.terrain.set_fog_enabled(false)
		var sp: Vector2 = sim.map_gen.spawn_points[0]
		var shiro_id: int = sim.sandbox_spawn_unit(0, "hero_shiro", sp + Vector2(3.5, 4.5))
		sim.sandbox_spawn_unit(0, "hero_onijutsu", sp + Vector2(-4.0, 5.5))
		sim.sandbox_spawn_unit(0, "hero_dzumamoto", sp + Vector2(0.0, 8.0))
		sim.sandbox_spawn_unit(0, "yumi", sp + Vector2(6.5, 5.0))
		sim.sandbox_spawn_unit(0, "yumi", sp + Vector2(5.5, 7.5))
		sim.sandbox_spawn_unit(0, "ozutsu", sp + Vector2(-6.0, 2.5))
		world_view.selected_unit_ids = [shiro_id]
		sim.cmd_cast_hero_skill(0, shiro_id, 3, sp + Vector2(18.0, 12.0))
		cam_rig.snap_to(sp + Vector2(2.0, 5.5), 18.0)
	elif _qa_stage == 2 and _qa_timer >= 0.65:
		_save_qa_shot("03_heroes_shiro_v4_arrow_hail.png")
		_qa_stage = 3
		_qa_timer = 0.0
		# Showcase Edoia City under Goddess Sunmo Dome + Global Quest Banner + Kitsune/Oni Modal!
		sim.accept_quest("edoia", 0)
		cam_rig.snap_to(sim.edoia_quest["edoia_pos"], 28.0)
	elif _qa_stage == 3 and _qa_timer >= 0.8:
		_save_qa_shot("04_edoia_sunmo_dome_global_banner.png")
		_qa_stage = 4
		_qa_timer = 0.0
		# Test Kitsune 300 -> Oni clawback + open Kitsune/Oni modal!
		sim.modify_alignment(0, 320.0, "Тест Кицунэ")
		hud.open_karma_modal("kitsune")
	elif _qa_stage == 4 and _qa_timer >= 0.6:
		_save_qa_shot("05_karma_kitsune_oni_modal.png")
		# Verify clawback punishment (drop Kitsune below 100 -> debt + enemy defection + Oni 220 unlocks Demon Barracks!)
		sim.modify_alignment(0, -540.0, "Предательство Кицунэ -> Путь Они")
		var avg_fps: float = 0.0
		for f in _qa_fps_samples:
			avg_fps += f
		if _qa_fps_samples.size() > 0:
			avg_fps /= float(_qa_fps_samples.size())
		print("QA_DONE AVG_FPS=", round(avg_fps), " KITSUNE=", sim.get_kitsune_score(0), " ONI=", sim.get_oni_score(0), " WOOD=", int(sim.players[0]["wood"]))
		get_tree().quit()

func _save_qa_shot(filename: String) -> void:
	var img: Image = get_viewport().get_texture().get_image()
	if img:
		var full_p: String = _qa_dir.path_join(filename)
		img.save_png(full_p)
		print("QA_SHOT_SAVED ", full_p)
