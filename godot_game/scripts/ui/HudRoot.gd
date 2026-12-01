class_name HudRoot
extends CanvasLayer

signal start_skirmish(cfg: Dictionary)
signal host_mp(pname: String, port: int, pcount: int)
signal join_mp(ip: String, pname: String, port: int)
signal mp_set_count(cnt: int)
signal mp_send_chat(txt: String)
signal mp_launch()
signal mp_leave()
signal return_to_menu()
signal toggle_ultra_quality(ultra: bool)
signal ui_command(cmd: Dictionary)
signal minimap_clicked(world_pos: Vector2)
signal focus_camera(world_pos: Vector2)

var sim: GameSim
var world_view: WorldView
var input_rig: InputRig
var net_mgr: NetManager

var marquee_rect: ColorRect
var _tex_cache: Dictionary = {}

# Menu panels
var menu_root: Control
var skirmish_box: Control
var mp_box: Control
var mp_lobby_list: VBoxContainer
var mp_chat_log: RichTextLabel
var mp_status_lbl: Label
var mp_launch_btn: Button
var _sel_pcount: int = 2
var _sel_civ: String = "oda"

# In-game HUD root
var hud_root: Control
var res_labels: Dictionary = {}
var pop_lbl: Label
var spirit_lbl: Label
var age_btn: Button
var clock_lbl: Label
var fps_lbl: Label
var ultra_btn: Button
var mode_banner: Label
var peace_banner: PanelContainer
var peace_lbl: Label
var global_banner: PanelContainer
var global_title_lbl: Label
var global_body_lbl: Label
var _global_banner_t: float = 0.0
var _global_banner_pos: Vector2 = Vector2.ZERO
var toast_lbl: Label
var _toast_t: float = 0.0

var quest_box: VBoxContainer
var brush_btns: Dictionary = {}
var sunmo_btn: Button

# Minimap (pre-baked 96x96 matching FogOfWar.GRID for ultra-high FPS!)
var minimap_tex_rect: TextureRect
var _mm_img: Image
var _mm_tex: ImageTexture
var _mm_base_water: PackedByteArray = PackedByteArray()
var _mm_rgba: PackedByteArray = PackedByteArray()
var _mm_accum: float = 0.0
const MM_SIZE: int = 96

# Kitsune & Oni Bottom Medallions
var kitsune_btn: Button
var kitsune_val_lbl: Label
var kitsune_bar: ProgressBar
var oni_btn: Button
var oni_val_lbl: Label
var oni_bar: ProgressBar

# Selection & Command Grid
var sel_icon: TextureRect
var sel_name_lbl: Label
var sel_stats_lbl: Label
var sel_hp_bar: ProgressBar
var hero_skills_box: HBoxContainer
var cmd_grid: GridContainer
var _last_sel_sig: String = ""

# Modals
var karma_modal: PanelContainer
var karma_tab: String = "kitsune"
var karma_title_lbl: Label
var karma_desc_lbl: RichTextLabel
var karma_tiers_box: VBoxContainer
var karma_bar_k: ProgressBar
var karma_bar_o: ProgressBar

var quest_modal: PanelContainer
var qm_title: Label
var qm_body: Label
var qm_accept_btn: Button
var qm_decline_btn: Button
var _pending_quest_kind: String = ""
var _pending_homestead_id: int = -1

var sandbox_panel: PanelContainer
var _ui_accum: float = 0.0
var _ultra_on: bool = false

func _ready() -> void:
	layer = 10
	_build_marquee()
	_build_main_menu()
	_build_ingame_hud()
	_build_karma_modal()
	_build_quest_modal()
	show_menu()

func is_pointer_over_ui() -> bool:
	if menu_root.visible or karma_modal.visible or quest_modal.visible:
		return true
	var hovered: Control = get_viewport().gui_get_hovered_control()
	return hovered != null and hovered != hud_root and hovered.mouse_filter != Control.MOUSE_FILTER_IGNORE

func _load_tex(path: String) -> Texture2D:
	if not _tex_cache.has(path):
		var res = ResourceLoader.load(path)
		_tex_cache[path] = res
	return _tex_cache[path]

func _make_panel_style(bg: Color, border: Color, radius: int = 6, bw: int = 2) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.border_width_left = bw
	sb.border_width_right = bw
	sb.border_width_top = bw
	sb.border_width_bottom = bw
	sb.corner_radius_top_left = radius
	sb.corner_radius_top_right = radius
	sb.corner_radius_bottom_left = radius
	sb.corner_radius_bottom_right = radius
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	return sb

func _style_btn(btn: Button, bg: Color, border: Color, txt_col: Color = Color("#f6ebd4")) -> void:
	btn.add_theme_stylebox_override("normal", _make_panel_style(bg, border, 5, 1))
	btn.add_theme_stylebox_override("hover", _make_panel_style(bg.lightened(0.14), border.lightened(0.2), 5, 2))
	btn.add_theme_stylebox_override("pressed", _make_panel_style(bg.darkened(0.15), border, 5, 2))
	btn.add_theme_color_override("font_color", txt_col)
	btn.add_theme_color_override("font_hover_color", Color.WHITE)

func _build_marquee() -> void:
	marquee_rect = ColorRect.new()
	marquee_rect.color = Color(0.96, 0.84, 0.30, 0.18)
	marquee_rect.visible = false
	marquee_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(marquee_rect)

# ==================== MAIN MENU (JAPANESE FINE-ART SPLASH BACKDROP) ====================

func _build_main_menu() -> void:
	menu_root = Control.new()
	menu_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(menu_root)

	var bg := TextureRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.texture = _load_tex("res://assets/branding/okami_splash.png")
	bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	menu_root.add_child(bg)

	var shade := ColorRect.new()
	shade.set_anchors_preset(Control.PRESET_FULL_RECT)
	shade.color = Color(0.05, 0.04, 0.035, 0.42)
	menu_root.add_child(shade)

	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", _make_panel_style(Color(0.08, 0.065, 0.055, 0.90), Color("#d4af57"), 10, 2))
	card.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	card.offset_left = 56
	card.offset_top = -340
	card.offset_right = 560
	card.offset_bottom = 340
	menu_root.add_child(card)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	card.add_child(vb)

	var title := Label.new()
	title.text = "ŌKAMI: ЭПОХА СЁГУНАТА"
	title.add_theme_font_size_override("font_size", 28)
	title.add_theme_color_override("font_color", Color("#f7d88b"))
	vb.add_child(title)

	var sub := Label.new()
	sub.text = "Нативный движок Godot 4.7 Vulkan · 100+ FPS · ENet Мультиплеер"
	sub.add_theme_font_size_override("font_size", 13)
	sub.add_theme_color_override("font_color", Color("#cbb894"))
	vb.add_child(sub)

	var tabs := HBoxContainer.new()
	tabs.add_theme_constant_override("separation", 8)
	vb.add_child(tabs)

	var btn_sk := Button.new()
	btn_sk.text = "Схватка"
	btn_sk.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_style_btn(btn_sk, Color("#2a1e16"), Color("#d4af57"))
	tabs.add_child(btn_sk)

	var btn_mp := Button.new()
	btn_mp.text = "Сетевая игра (ENet)"
	btn_mp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_style_btn(btn_mp, Color("#1b2232"), Color("#6aa0eb"))
	tabs.add_child(btn_mp)

	var btn_sb := Button.new()
	btn_sb.text = "Песочница"
	btn_sb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_style_btn(btn_sb, Color("#182c22"), Color("#4dd18c"))
	tabs.add_child(btn_sb)

	# --- Skirmish Config ---
	skirmish_box = VBoxContainer.new()
	skirmish_box.add_theme_constant_override("separation", 10)
	vb.add_child(skirmish_box)

	var lbl_pc := Label.new()
	lbl_pc.text = "Количество игроков на карте (252×252м):"
	lbl_pc.add_theme_color_override("font_color", Color("#f2e4c9"))
	skirmish_box.add_child(lbl_pc)

	var pc_row := HBoxContainer.new()
	pc_row.add_theme_constant_override("separation", 6)
	skirmish_box.add_child(pc_row)
	var pc_btns: Array[Button] = []
	for cnt in [2, 3, 4, 5]:
		var b := Button.new()
		b.text = "%d игроков" % cnt
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_style_btn(b, Color("#3a291a") if cnt == 2 else Color("#1c1612"), Color("#d4af57"))
		b.pressed.connect(func():
			_sel_pcount = cnt
			for j in range(pc_btns.size()):
				_style_btn(pc_btns[j], Color("#3a291a") if (j + 2) == cnt else Color("#1c1612"), Color("#d4af57"))
		)
		pc_btns.append(b)
		pc_row.add_child(b)

	var lbl_civ := Label.new()
	lbl_civ.text = "Выберите японский клан:"
	lbl_civ.add_theme_color_override("font_color", Color("#f2e4c9"))
	skirmish_box.add_child(lbl_civ)

	var civ_bonus_lbl := Label.new()
	civ_bonus_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	civ_bonus_lbl.add_theme_font_size_override("font_size", 13)
	civ_bonus_lbl.add_theme_color_override("font_color", Color("#dfcb9c"))
	civ_bonus_lbl.text = GameData.CIVS[_sel_civ]["bonus"]

	var civ_grid := GridContainer.new()
	civ_grid.columns = 3
	civ_grid.add_theme_constant_override("h_separation", 6)
	civ_grid.add_theme_constant_override("v_separation", 6)
	skirmish_box.add_child(civ_grid)
	var civ_btns: Dictionary = {}
	for cid in GameData.CIV_ORDER:
		var cb := Button.new()
		cb.text = GameData.CIVS[cid]["name"]
		cb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_style_btn(cb, Color("#3e2618") if cid == _sel_civ else Color("#1c1612"), Color("#d4af57"))
		cb.pressed.connect(func():
			_sel_civ = cid
			civ_bonus_lbl.text = GameData.CIVS[cid]["bonus"]
			for k in civ_btns.keys():
				_style_btn(civ_btns[k], Color("#3e2618") if k == cid else Color("#1c1612"), Color("#d4af57"))
		)
		civ_btns[cid] = cb
		civ_grid.add_child(cb)
	skirmish_box.add_child(civ_bonus_lbl)

	var features_lbl := Label.new()
	features_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	features_lbl.add_theme_font_size_override("font_size", 12)
	features_lbl.add_theme_color_override("font_color", Color("#c2b396"))
	features_lbl.text = (
		"• 3 Героя Алтаря (Онидзюцу, Дзумамото, Широ и дракон Кансай)\n"
		+ "• Шкалы Богини Кицунэ ↔ Демона Они + Казарма Демонов (Они 200+)\n"
		+ "• 2 Сюжетных квеста (Самурай + Эдуя/Суньмо) + 4 одиноких хутора\n"
		+ "• Охота крестьян копьями (2× пищи), снос зданий (-50%), Туман войны"
	)
	skirmish_box.add_child(features_lbl)

	var play_btn := Button.new()
	play_btn.text = "НАЧАТЬ БИТВУ"
	play_btn.custom_minimum_size = Vector2(0, 48)
	play_btn.add_theme_font_size_override("font_size", 18)
	_style_btn(play_btn, Color("#7d2219"), Color("#f2c763"), Color("#fff3d6"))
	play_btn.pressed.connect(func():
		var slot_civs: Array = [_sel_civ]
		for c in GameData.CIV_ORDER:
			if c != _sel_civ:
				slot_civs.append(c)
		start_skirmish.emit({
			"player_count": _sel_pcount,
			"local_team": 0,
			"slot_civs": slot_civs,
			"human_teams": [0],
			"seed": int(Time.get_unix_time_from_system()) % 99999,
			"sandbox": false,
		})
	)
	skirmish_box.add_child(play_btn)

	# --- ENet Multiplayer Lobby Box ---
	mp_box = VBoxContainer.new()
	mp_box.add_theme_constant_override("separation", 8)
	mp_box.visible = false
	vb.add_child(mp_box)

	var name_row := HBoxContainer.new()
	mp_box.add_child(name_row)
	var name_in := LineEdit.new()
	name_in.text = "Тагир"
	name_in.placeholder_text = "Имя игрока"
	name_in.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name_row.add_child(name_in)
	var ip_in := LineEdit.new()
	ip_in.text = "127.0.0.1"
	ip_in.placeholder_text = "IP друга (напр. 192.168.1.5)"
	ip_in.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name_row.add_child(ip_in)

	var act_row := HBoxContainer.new()
	act_row.add_theme_constant_override("separation", 6)
	mp_box.add_child(act_row)
	var host_btn := Button.new()
	host_btn.text = "Создать сервер (Хост :7777)"
	host_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_style_btn(host_btn, Color("#1f4530"), Color("#59e09b"))
	host_btn.pressed.connect(func(): host_mp.emit(name_in.text, 7777, _sel_pcount))
	act_row.add_child(host_btn)

	var join_btn := Button.new()
	join_btn.text = "Войти по IP"
	join_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_style_btn(join_btn, Color("#1f304f"), Color("#6ba0eb"))
	join_btn.pressed.connect(func(): join_mp.emit(ip_in.text, name_in.text, 7777))
	act_row.add_child(join_btn)

	mp_status_lbl = Label.new()
	mp_status_lbl.text = "Создайте сервер на своём ПК и передайте IP друзьям (порт 7777 UDP)."
	mp_status_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	mp_status_lbl.add_theme_font_size_override("font_size", 12)
	mp_status_lbl.add_theme_color_override("font_color", Color("#9fd0ff"))
	mp_box.add_child(mp_status_lbl)

	var mp_cnt_row := HBoxContainer.new()
	mp_cnt_row.add_theme_constant_override("separation", 4)
	mp_box.add_child(mp_cnt_row)
	for cnt in [2, 3, 4, 5]:
		var b := Button.new()
		b.text = "%d сл." % cnt
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_style_btn(b, Color("#1c1a22"), Color("#8ea5c9"))
		b.pressed.connect(func(): mp_set_count.emit(cnt))
		mp_cnt_row.add_child(b)

	mp_lobby_list = VBoxContainer.new()
	mp_lobby_list.custom_minimum_size = Vector2(0, 120)
	mp_box.add_child(mp_lobby_list)

	mp_chat_log = RichTextLabel.new()
	mp_chat_log.custom_minimum_size = Vector2(0, 72)
	mp_chat_log.scroll_following = true
	mp_chat_log.add_theme_font_size_override("normal_font_size", 12)
	mp_box.add_child(mp_chat_log)

	var chat_row := HBoxContainer.new()
	mp_box.add_child(chat_row)
	var chat_in := LineEdit.new()
	chat_in.placeholder_text = "Чат лобби..."
	chat_in.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	chat_row.add_child(chat_in)
	var chat_send := Button.new()
	chat_send.text = "Отпр."
	_style_btn(chat_send, Color("#242228"), Color("#d4af57"))
	chat_send.pressed.connect(func():
		mp_send_chat.emit(chat_in.text)
		chat_in.text = ""
	)
	chat_row.add_child(chat_send)

	var mp_foot := HBoxContainer.new()
	mp_foot.add_theme_constant_override("separation", 8)
	mp_box.add_child(mp_foot)
	mp_launch_btn = Button.new()
	mp_launch_btn.text = "ЗАПУСТИТЬ МАТЧ (ХОСТ)"
	mp_launch_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	mp_launch_btn.disabled = true
	_style_btn(mp_launch_btn, Color("#7d2219"), Color("#f2c763"))
	mp_launch_btn.pressed.connect(func(): mp_launch.emit())
	mp_foot.add_child(mp_launch_btn)

	var leave_btn := Button.new()
	leave_btn.text = "Выйти"
	_style_btn(leave_btn, Color("#2b1c1c"), Color("#b86b6b"))
	leave_btn.pressed.connect(func(): mp_leave.emit())
	mp_foot.add_child(leave_btn)

	# Tab switching
	btn_sk.pressed.connect(func():
		skirmish_box.visible = true
		mp_box.visible = false
	)
	btn_mp.pressed.connect(func():
		skirmish_box.visible = false
		mp_box.visible = true
	)
	btn_sb.pressed.connect(func():
		var slot_civs: Array = [_sel_civ]
		for c in GameData.CIV_ORDER:
			if c != _sel_civ:
				slot_civs.append(c)
		start_skirmish.emit({
			"player_count": _sel_pcount,
			"local_team": 0,
			"slot_civs": slot_civs,
			"human_teams": [0],
			"seed": 2026,
			"sandbox": true,
		})
	)

# ==================== IN-GAME AUTHENTIC JAPANESE HUD ====================

func _build_ingame_hud() -> void:
	hud_root = Control.new()
	hud_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(hud_root)

	# --- TOP RESOURCE & FPS BAR ---
	var top_bar := PanelContainer.new()
	top_bar.add_theme_stylebox_override("panel", _make_panel_style(Color(0.08, 0.068, 0.056, 0.90), Color("#c9a24c"), 0, 1))
	top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bar.offset_bottom = 44
	hud_root.add_child(top_bar)

	var top_hb := HBoxContainer.new()
	top_hb.add_theme_constant_override("separation", 14)
	top_bar.add_child(top_hb)

	for rpair in [["wood", "Дерево"], ["food", "Пища"], ["gold", "Золото"], ["stone", "Камень"]]:
		var lbl := Label.new()
		lbl.text = "%s: 0" % rpair[1]
		lbl.add_theme_font_size_override("font_size", 14)
		lbl.add_theme_color_override("font_color", Color("#f6ebd4"))
		res_labels[rpair[0]] = lbl
		top_hb.add_child(lbl)

	pop_lbl = Label.new()
	pop_lbl.text = "Нас: 0/10"
	pop_lbl.add_theme_color_override("font_color", Color("#e8d39f"))
	top_hb.add_child(pop_lbl)

	spirit_lbl = Label.new()
	spirit_lbl.text = "Дух: 45"
	spirit_lbl.add_theme_color_override("font_color", Color("#7fe3ff"))
	top_hb.add_child(spirit_lbl)

	age_btn = Button.new()
	age_btn.text = "I · Эпоха Яёй (↑)"
	_style_btn(age_btn, Color("#3a2818"), Color("#e8be5a"))
	age_btn.pressed.connect(func(): ui_command.emit({"op": "age_up"}))
	top_hb.add_child(age_btn)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_hb.add_child(spacer)

	clock_lbl = Label.new()
	clock_lbl.text = "00:00"
	clock_lbl.add_theme_color_override("font_color", Color("#f0dfbd"))
	top_hb.add_child(clock_lbl)

	fps_lbl = Label.new()
	fps_lbl.text = "FPS: 120"
	fps_lbl.add_theme_color_override("font_color", Color("#66f09c"))
	top_hb.add_child(fps_lbl)

	ultra_btn = Button.new()
	ultra_btn.text = "Макс. FPS"
	_style_btn(ultra_btn, Color("#1b2b22"), Color("#56d68b"))
	ultra_btn.pressed.connect(func():
		_ultra_on = not _ultra_on
		ultra_btn.text = "Ультра SSAO" if _ultra_on else "Макс. FPS"
		toggle_ultra_quality.emit(_ultra_on)
	)
	top_hb.add_child(ultra_btn)

	var menu_btn := Button.new()
	menu_btn.text = "Меню"
	_style_btn(menu_btn, Color("#3b1d1a"), Color("#c96b5a"))
	menu_btn.pressed.connect(func(): return_to_menu.emit())
	top_hb.add_child(menu_btn)

	# --- TOP-CENTER GLOBAL QUEST BANNER & 30s PEACE BANNER ---
	peace_banner = PanelContainer.new()
	peace_banner.add_theme_stylebox_override("panel", _make_panel_style(Color(0.06, 0.28, 0.27, 0.92), Color("#6bf5e6"), 8, 2))
	peace_banner.set_anchors_preset(Control.PRESET_CENTER_TOP)
	peace_banner.offset_left = -260
	peace_banner.offset_right = 260
	peace_banner.offset_top = 52
	peace_banner.offset_bottom = 90
	peace_banner.visible = false
	hud_root.add_child(peace_banner)
	peace_lbl = Label.new()
	peace_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	peace_lbl.add_theme_font_size_override("font_size", 15)
	peace_lbl.add_theme_color_override("font_color", Color("#d8fffb"))
	peace_banner.add_child(peace_lbl)

	global_banner = PanelContainer.new()
	global_banner.add_theme_stylebox_override("panel", _make_panel_style(Color(0.14, 0.09, 0.05, 0.94), Color("#f5c85c"), 8, 2))
	global_banner.set_anchors_preset(Control.PRESET_CENTER_TOP)
	global_banner.offset_left = -310
	global_banner.offset_right = 310
	global_banner.offset_top = 96
	global_banner.offset_bottom = 166
	global_banner.visible = false
	hud_root.add_child(global_banner)
	var gb_vb := VBoxContainer.new()
	global_banner.add_child(gb_vb)
	global_title_lbl = Label.new()
	global_title_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	global_title_lbl.add_theme_font_size_override("font_size", 15)
	global_title_lbl.add_theme_color_override("font_color", Color("#ffdc7a"))
	gb_vb.add_child(global_title_lbl)
	global_body_lbl = Label.new()
	global_body_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	global_body_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	global_body_lbl.add_theme_font_size_override("font_size", 13)
	global_body_lbl.add_theme_color_override("font_color", Color("#f8eedb"))
	gb_vb.add_child(global_body_lbl)

	# --- TOP-LEFT QUEST TRACKER (SHOWS WHICH CLAN IS DOING EACH QUEST!) ---
	var q_panel := PanelContainer.new()
	q_panel.add_theme_stylebox_override("panel", _make_panel_style(Color(0.08, 0.068, 0.056, 0.86), Color("#b58f43"), 7, 1))
	q_panel.set_anchors_preset(Control.PRESET_TOP_LEFT)
	q_panel.offset_left = 12
	q_panel.offset_top = 54
	q_panel.offset_right = 342
	q_panel.offset_bottom = 225
	hud_root.add_child(q_panel)
	quest_box = VBoxContainer.new()
	quest_box.add_theme_constant_override("separation", 4)
	q_panel.add_child(quest_box)

	# --- TOP-RIGHT CELESTIAL BRUSH + GIFT OF SUNMO ---
	var br_panel := PanelContainer.new()
	br_panel.add_theme_stylebox_override("panel", _make_panel_style(Color(0.08, 0.068, 0.056, 0.88), Color("#b58f43"), 7, 1))
	br_panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	br_panel.offset_left = -355
	br_panel.offset_top = 54
	br_panel.offset_right = -12
	br_panel.offset_bottom = 138
	hud_root.add_child(br_panel)
	var br_hb := HBoxContainer.new()
	br_hb.add_theme_constant_override("separation", 6)
	br_panel.add_child(br_hb)

	for bp in GameData.BRUSH_POWERS:
		var b := Button.new()
		b.custom_minimum_size = Vector2(58, 62)
		b.icon = _load_tex(bp["icon"])
		b.expand_icon = true
		b.text = "[%s]" % bp["key"]
		b.tooltip_text = "%s (%d Духа, КД %dс)\n%s" % [bp["name"], int(bp["cost"]), int(bp["cd"]), bp["desc"]]
		_style_btn(b, Color("#1b1715"), Color("#c9a24c"))
		var pid: String = bp["id"]
		var pname: String = bp["name"]
		b.pressed.connect(func():
			if input_rig:
				input_rig.enter_brush_mode(pid, pname)
		)
		brush_btns[pid] = b
		br_hb.add_child(b)

	sunmo_btn = Button.new()
	sunmo_btn.custom_minimum_size = Vector2(78, 62)
	sunmo_btn.text = "Суньмо\n[P]"
	sunmo_btn.tooltip_text = "Дар богини Суньмо: 30с всеобщего мира (только охота). Откройте, разгромив Шумонов!"
	_style_btn(sunmo_btn, Color("#0d3633"), Color("#56ece0"))
	sunmo_btn.pressed.connect(func(): ui_command.emit({"op": "sunmo_peace"}))
	br_hb.add_child(sunmo_btn)

	# --- MODE & TOAST BANNERS ---
	mode_banner = Label.new()
	mode_banner.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	mode_banner.offset_left = -360
	mode_banner.offset_right = 360
	mode_banner.offset_top = -235
	mode_banner.offset_bottom = -208
	mode_banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	mode_banner.add_theme_font_size_override("font_size", 15)
	mode_banner.add_theme_color_override("font_color", Color("#ffe082"))
	mode_banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_root.add_child(mode_banner)

	toast_lbl = Label.new()
	toast_lbl.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	toast_lbl.offset_left = -380
	toast_lbl.offset_right = 380
	toast_lbl.offset_top = -265
	toast_lbl.offset_bottom = -236
	toast_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast_lbl.add_theme_font_size_override("font_size", 15)
	toast_lbl.add_theme_color_override("font_color", Color("#fff2cc"))
	toast_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_root.add_child(toast_lbl)

	# ==================== BOTTOM HUD DECK ====================
	# 1. Bottom-Left Interactive Minimap
	var mm_panel := PanelContainer.new()
	mm_panel.add_theme_stylebox_override("panel", _make_panel_style(Color(0.07, 0.06, 0.05, 0.94), Color("#d4af57"), 8, 2))
	mm_panel.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	mm_panel.offset_left = 12
	mm_panel.offset_top = -200
	mm_panel.offset_right = 200
	mm_panel.offset_bottom = -12
	hud_root.add_child(mm_panel)

	_mm_img = Image.create(MM_SIZE, MM_SIZE, false, Image.FORMAT_RGBA8)
	_mm_img.fill(Color(0.08, 0.08, 0.09, 1.0))
	_mm_tex = ImageTexture.create_from_image(_mm_img)
	minimap_tex_rect = TextureRect.new()
	minimap_tex_rect.texture = _mm_tex
	minimap_tex_rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	minimap_tex_rect.stretch_mode = TextureRect.STRETCH_SCALE
	minimap_tex_rect.gui_input.connect(_on_minimap_input)
	mm_panel.add_child(minimap_tex_rect)

	# 2. BOTTOM KITSUNE (LEFT) & ONI (RIGHT) KARMA MEDALLIONS!
	var karma_dock := PanelContainer.new()
	karma_dock.add_theme_stylebox_override("panel", _make_panel_style(Color(0.08, 0.066, 0.056, 0.92), Color("#c9a24c"), 8, 2))
	karma_dock.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	karma_dock.offset_left = 210
	karma_dock.offset_top = -152
	karma_dock.offset_right = 434
	karma_dock.offset_bottom = -12
	hud_root.add_child(karma_dock)

	var kd_hb := HBoxContainer.new()
	kd_hb.add_theme_constant_override("separation", 8)
	karma_dock.add_child(kd_hb)

	# Kitsune Card (Left)
	var k_vb := VBoxContainer.new()
	k_vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	kd_hb.add_child(k_vb)
	kitsune_btn = Button.new()
	kitsune_btn.custom_minimum_size = Vector2(92, 76)
	kitsune_btn.icon = _load_tex("res://assets/icons/yokai_kitsune.png")
	kitsune_btn.expand_icon = true
	kitsune_btn.tooltip_text = "Открыть ветку Духа Богини Кицунэ (0–500)"
	_style_btn(kitsune_btn, Color("#241f14"), Color("#f5cf64"))
	kitsune_btn.pressed.connect(func(): open_karma_modal("kitsune"))
	k_vb.add_child(kitsune_btn)
	kitsune_val_lbl = Label.new()
	kitsune_val_lbl.text = "Кицунэ 0"
	kitsune_val_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	kitsune_val_lbl.add_theme_font_size_override("font_size", 12)
	kitsune_val_lbl.add_theme_color_override("font_color", Color("#ffe082"))
	k_vb.add_child(kitsune_val_lbl)
	kitsune_bar = ProgressBar.new()
	kitsune_bar.max_value = 500.0
	kitsune_bar.show_percentage = false
	kitsune_bar.custom_minimum_size = Vector2(0, 10)
	k_vb.add_child(kitsune_bar)

	# Oni Card (Right of Kitsune!)
	var o_vb := VBoxContainer.new()
	o_vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	kd_hb.add_child(o_vb)
	oni_btn = Button.new()
	oni_btn.custom_minimum_size = Vector2(92, 76)
	oni_btn.icon = _load_tex("res://assets/icons/yokai_oni.png")
	oni_btn.expand_icon = true
	oni_btn.tooltip_text = "Открыть ветку Власти Демона Они (0–500 · Казарма Демонов на 200!)"
	_style_btn(oni_btn, Color("#291214"), Color("#e84b3c"))
	oni_btn.pressed.connect(func(): open_karma_modal("oni"))
	o_vb.add_child(oni_btn)
	oni_val_lbl = Label.new()
	oni_val_lbl.text = "Они 0"
	oni_val_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	oni_val_lbl.add_theme_font_size_override("font_size", 12)
	oni_val_lbl.add_theme_color_override("font_color", Color("#ff8a7a"))
	o_vb.add_child(oni_val_lbl)
	oni_bar = ProgressBar.new()
	oni_bar.max_value = 500.0
	oni_bar.show_percentage = false
	oni_bar.custom_minimum_size = Vector2(0, 10)
	o_vb.add_child(oni_bar)

	# 3. Bottom-Center Selection & Hero Skills Panel
	var sel_panel := PanelContainer.new()
	sel_panel.add_theme_stylebox_override("panel", _make_panel_style(Color(0.08, 0.068, 0.056, 0.92), Color("#c9a24c"), 8, 2))
	sel_panel.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	sel_panel.offset_left = -180
	sel_panel.offset_right = 270
	sel_panel.offset_top = -172
	sel_panel.offset_bottom = -12
	hud_root.add_child(sel_panel)

	var sel_hb := HBoxContainer.new()
	sel_hb.add_theme_constant_override("separation", 10)
	sel_panel.add_child(sel_hb)

	sel_icon = TextureRect.new()
	sel_icon.custom_minimum_size = Vector2(78, 78)
	sel_icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	sel_icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	sel_hb.add_child(sel_icon)

	var sel_info := VBoxContainer.new()
	sel_info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sel_hb.add_child(sel_info)

	sel_name_lbl = Label.new()
	sel_name_lbl.text = "Выберите отряд или постройку"
	sel_name_lbl.add_theme_font_size_override("font_size", 15)
	sel_name_lbl.add_theme_color_override("font_color", Color("#f7d88b"))
	sel_info.add_child(sel_name_lbl)

	sel_hp_bar = ProgressBar.new()
	sel_hp_bar.custom_minimum_size = Vector2(0, 14)
	sel_hp_bar.show_percentage = false
	sel_info.add_child(sel_hp_bar)

	sel_stats_lbl = Label.new()
	sel_stats_lbl.text = "ЛКМ — выбрать · ПКМ — приказ · Del — снести здание (-50%)"
	sel_stats_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	sel_stats_lbl.add_theme_font_size_override("font_size", 12)
	sel_stats_lbl.add_theme_color_override("font_color", Color("#d8c8aa"))
	sel_info.add_child(sel_stats_lbl)

	hero_skills_box = HBoxContainer.new()
	hero_skills_box.add_theme_constant_override("separation", 6)
	sel_info.add_child(hero_skills_box)

	# 4. Bottom-Right 4x3 Command Grid
	var cmd_panel := PanelContainer.new()
	cmd_panel.add_theme_stylebox_override("panel", _make_panel_style(Color(0.08, 0.068, 0.056, 0.94), Color("#c9a24c"), 8, 2))
	cmd_panel.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	cmd_panel.offset_left = -380
	cmd_panel.offset_top = -196
	cmd_panel.offset_right = -12
	cmd_panel.offset_bottom = -12
	hud_root.add_child(cmd_panel)

	var cmd_scroll := ScrollContainer.new()
	cmd_panel.add_child(cmd_scroll)
	cmd_grid = GridContainer.new()
	cmd_grid.columns = 4
	cmd_grid.add_theme_constant_override("h_separation", 5)
	cmd_grid.add_theme_constant_override("v_separation", 5)
	cmd_scroll.add_child(cmd_grid)

	# --- SANDBOX QUICK TEST DRAWER ---
	sandbox_panel = PanelContainer.new()
	sandbox_panel.add_theme_stylebox_override("panel", _make_panel_style(Color(0.08, 0.14, 0.11, 0.92), Color("#58d694"), 7, 1))
	sandbox_panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	sandbox_panel.offset_left = -362
	sandbox_panel.offset_top = 148
	sandbox_panel.offset_right = -12
	sandbox_panel.offset_bottom = 294
	sandbox_panel.visible = false
	hud_root.add_child(sandbox_panel)

	var sb_grid := GridContainer.new()
	sb_grid.columns = 2
	sb_grid.add_theme_constant_override("h_separation", 5)
	sb_grid.add_theme_constant_override("v_separation", 5)
	sandbox_panel.add_child(sb_grid)

	var sb_actions: Array = [
		["+Ресурсы и IV Эп.", func(): ui_command.emit({"op": "sb_res"})],
		["Туман вкл/выкл", func(): ui_command.emit({"op": "sb_fog"})],
		["Герой Широ", func(): ui_command.emit({"op": "sb_spawn", "kind": "hero_shiro"})],
		["Герой Онидзюцу", func(): ui_command.emit({"op": "sb_spawn", "kind": "hero_onijutsu"})],
		["Герой Дзумамото", func(): ui_command.emit({"op": "sb_spawn", "kind": "hero_dzumamoto"})],
		["Орудие Одзуцу", func(): ui_command.emit({"op": "sb_spawn", "kind": "ozutsu"})],
		["+100 Кицунэ", func(): ui_command.emit({"op": "sb_karma", "delta": 100.0})],
		["+100 Они", func(): ui_command.emit({"op": "sb_karma", "delta": -100.0})],
	]
	for sa in sb_actions:
		var b := Button.new()
		b.text = sa[0]
		b.add_theme_font_size_override("font_size", 12)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_style_btn(b, Color("#172920"), Color("#4bc282"))
		b.pressed.connect(sa[1])
		sb_grid.add_child(b)

# ==================== DETAILED KITSUNE vs ONI KARMA MODAL ====================

func _build_karma_modal() -> void:
	karma_modal = PanelContainer.new()
	karma_modal.add_theme_stylebox_override("panel", _make_panel_style(Color(0.07, 0.06, 0.055, 0.97), Color("#e6be60"), 12, 2))
	karma_modal.set_anchors_preset(Control.PRESET_CENTER)
	karma_modal.offset_left = -430
	karma_modal.offset_right = 430
	karma_modal.offset_top = -310
	karma_modal.offset_bottom = 310
	karma_modal.visible = false
	add_child(karma_modal)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	karma_modal.add_child(vb)

	var hdr := HBoxContainer.new()
	vb.add_child(hdr)
	karma_title_lbl = Label.new()
	karma_title_lbl.text = "ДУХ БОГИНИ КИЦУНЭ ↔ ВЛАСТЬ ДЕМОНА ОНИ"
	karma_title_lbl.add_theme_font_size_override("font_size", 20)
	karma_title_lbl.add_theme_color_override("font_color", Color("#ffe082"))
	karma_title_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hdr.add_child(karma_title_lbl)

	var close_b := Button.new()
	close_b.text = "Закрыть [X]"
	_style_btn(close_b, Color("#3d1c19"), Color("#d66a5c"))
	close_b.pressed.connect(func(): karma_modal.visible = false)
	hdr.add_child(close_b)

	var tab_hb := HBoxContainer.new()
	tab_hb.add_theme_constant_override("separation", 8)
	vb.add_child(tab_hb)
	var tk_btn := Button.new()
	tk_btn.text = "Ветка Богини Кицунэ (Свет)"
	tk_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_style_btn(tk_btn, Color("#362b14"), Color("#f5cf64"))
	tk_btn.pressed.connect(func(): open_karma_modal("kitsune"))
	tab_hb.add_child(tk_btn)

	var to_btn := Button.new()
	to_btn.text = "Ветка Демона Они (Тьма · Казарма Демонов)"
	to_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_style_btn(to_btn, Color("#381515"), Color("#ef5343"))
	to_btn.pressed.connect(func(): open_karma_modal("oni"))
	tab_hb.add_child(to_btn)

	var bars_hb := HBoxContainer.new()
	bars_hb.add_theme_constant_override("separation", 12)
	vb.add_child(bars_hb)
	karma_bar_k = ProgressBar.new()
	karma_bar_k.max_value = 500.0
	karma_bar_k.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bars_hb.add_child(karma_bar_k)
	karma_bar_o = ProgressBar.new()
	karma_bar_o.max_value = 500.0
	karma_bar_o.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bars_hb.add_child(karma_bar_o)

	karma_desc_lbl = RichTextLabel.new()
	karma_desc_lbl.custom_minimum_size = Vector2(0, 178)
	karma_desc_lbl.add_theme_font_size_override("normal_font_size", 13)
	karma_desc_lbl.add_theme_color_override("default_color", Color("#f2e4c9"))
	vb.add_child(karma_desc_lbl)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	vb.add_child(scroll)
	karma_tiers_box = VBoxContainer.new()
	karma_tiers_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	karma_tiers_box.add_theme_constant_override("separation", 6)
	scroll.add_child(karma_tiers_box)

func open_karma_modal(branch: String) -> void:
	karma_tab = branch
	karma_modal.visible = true
	_refresh_karma_modal()

func _refresh_karma_modal() -> void:
	if not sim or not sim.players.has(sim.local_team):
		return
	var k_val: float = sim.get_kitsune_score(sim.local_team)
	var o_val: float = sim.get_oni_score(sim.local_team)
	var p: Dictionary = sim.players[sim.local_team]
	karma_bar_k.value = k_val
	karma_bar_o.value = o_val
	karma_title_lbl.text = "БОГИНЯ КИЦУНЭ (%d / 500)" % int(k_val) if karma_tab == "kitsune" else "ДЕМОН ОНИ (%d / 500)" % int(o_val)
	karma_desc_lbl.text = GameData.KITSUNE_DESC if karma_tab == "kitsune" else GameData.ONI_DESC

	for c in karma_tiers_box.get_children():
		c.queue_free()

	var tiers: Array = GameData.KITSUNE_TIERS if karma_tab == "kitsune" else GameData.ONI_TIERS
	var cur_val: float = k_val if karma_tab == "kitsune" else o_val
	var claimed: Dictionary = p["kitsune_claimed"] if karma_tab == "kitsune" else p["oni_claimed"]

	for tier in tiers:
		var th: int = int(tier["threshold"])
		var unlocked: bool = cur_val >= float(th) and claimed.has(th)
		var card := PanelContainer.new()
		var col_bg: Color = Color(0.16, 0.24, 0.14, 0.92) if unlocked else Color(0.11, 0.095, 0.088, 0.90)
		var col_bd: Color = Color("#6be892") if unlocked else (Color("#d4af57") if karma_tab == "kitsune" else Color("#c94c40"))
		card.add_theme_stylebox_override("panel", _make_panel_style(col_bg, col_bd, 6, 1))
		var tvb := VBoxContainer.new()
		card.add_child(tvb)
		var hl := Label.new()
		hl.text = "%s   [%s]" % [tier["title"], "АКТИВЕН ✓" if unlocked else "НУЖНО %d" % th]
		hl.add_theme_font_size_override("font_size", 14)
		hl.add_theme_color_override("font_color", Color("#98ffad") if unlocked else Color("#f7d88b"))
		tvb.add_child(hl)
		var dl := Label.new()
		dl.text = tier["desc"]
		dl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		dl.add_theme_font_size_override("font_size", 12)
		dl.add_theme_color_override("font_color", Color("#e5d7be"))
		tvb.add_child(dl)
		karma_tiers_box.add_child(card)

# ==================== QUEST & LONE HOMESTEAD DIALOG MODAL ====================

func _build_quest_modal() -> void:
	quest_modal = PanelContainer.new()
	quest_modal.add_theme_stylebox_override("panel", _make_panel_style(Color(0.11, 0.085, 0.06, 0.96), Color("#f2c763"), 10, 2))
	quest_modal.set_anchors_preset(Control.PRESET_CENTER)
	quest_modal.offset_left = -290
	quest_modal.offset_right = 290
	quest_modal.offset_top = -145
	quest_modal.offset_bottom = 145
	quest_modal.visible = false
	add_child(quest_modal)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 10)
	quest_modal.add_child(vb)

	qm_title = Label.new()
	qm_title.add_theme_font_size_override("font_size", 19)
	qm_title.add_theme_color_override("font_color", Color("#ffdf85"))
	vb.add_child(qm_title)

	qm_body = Label.new()
	qm_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	qm_body.add_theme_font_size_override("font_size", 14)
	qm_body.add_theme_color_override("font_color", Color("#f5ead6"))
	qm_body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	vb.add_child(qm_body)

	var btns := VBoxContainer.new()
	btns.add_theme_constant_override("separation", 6)
	vb.add_child(btns)

	qm_accept_btn = Button.new()
	_style_btn(qm_accept_btn, Color("#1f452d"), Color("#63e696"))
	qm_accept_btn.pressed.connect(_on_quest_accept)
	btns.add_child(qm_accept_btn)

	qm_decline_btn = Button.new()
	_style_btn(qm_decline_btn, Color("#4a1b18"), Color("#e86256"))
	qm_decline_btn.pressed.connect(_on_quest_decline)
	btns.add_child(qm_decline_btn)

	var later_btn := Button.new()
	later_btn.text = "Решить позже"
	_style_btn(later_btn, Color("#24201c"), Color("#9e8d70"))
	later_btn.pressed.connect(func(): quest_modal.visible = false)
	btns.add_child(later_btn)

func show_quest_dialog(quest_kind: String, title: String, body: String) -> void:
	_pending_quest_kind = quest_kind
	_pending_homestead_id = -1
	qm_title.text = title
	qm_body.text = body
	qm_accept_btn.text = "Принять задание (все игроки увидят оповещение!)"
	qm_decline_btn.visible = false
	quest_modal.visible = true

func show_homestead_dialog(homestead_id: int, title: String, body: String, help_lbl: String, pillage_lbl: String) -> void:
	_pending_quest_kind = ""
	_pending_homestead_id = homestead_id
	qm_title.text = title
	qm_body.text = body
	qm_accept_btn.text = help_lbl
	qm_decline_btn.text = pillage_lbl
	qm_decline_btn.visible = true
	quest_modal.visible = true

func _on_quest_accept() -> void:
	quest_modal.visible = false
	if _pending_homestead_id >= 0:
		ui_command.emit({"op": "homestead", "id": _pending_homestead_id, "choice": "help"})
		_pending_homestead_id = -1
	elif _pending_quest_kind != "":
		ui_command.emit({"op": "accept_quest", "quest": _pending_quest_kind})
		_pending_quest_kind = ""

func _on_quest_decline() -> void:
	quest_modal.visible = false
	if _pending_homestead_id >= 0:
		ui_command.emit({"op": "homestead", "id": _pending_homestead_id, "choice": "pillage"})
		_pending_homestead_id = -1

# ==================== LIVE UPDATES ====================

func show_menu() -> void:
	menu_root.visible = true
	hud_root.visible = false
	karma_modal.visible = false
	quest_modal.visible = false

func show_game(is_sandbox: bool) -> void:
	menu_root.visible = false
	hud_root.visible = true
	sandbox_panel.visible = is_sandbox
	_last_sel_sig = ""
	_bake_minimap_terrain()

func _bake_minimap_terrain() -> void:
	_mm_base_water.resize(MM_SIZE * MM_SIZE)
	_mm_rgba.resize(MM_SIZE * MM_SIZE * 4)
	if not sim:
		return
	for py in range(MM_SIZE):
		var wz: float = (float(py) / float(MM_SIZE) - 0.5) * GameData.WORLD_SIZE
		var row: int = py * MM_SIZE
		for px in range(MM_SIZE):
			var wx: float = (float(px) / float(MM_SIZE) - 0.5) * GameData.WORLD_SIZE
			_mm_base_water[row + px] = 1 if sim.map_gen.is_water(wx, wz) else 0
	_mm_accum = 99.0

func show_toast(msg: String, kind: String = "info") -> void:
	toast_lbl.text = msg
	toast_lbl.add_theme_color_override("font_color", Color("#ff8d7a") if kind == "warn" else Color("#fff2cc"))
	_toast_t = 4.5

func show_global_banner(title: String, body: String, pos: Vector2) -> void:
	global_title_lbl.text = title
	global_body_lbl.text = body
	global_banner.visible = true
	_global_banner_t = 7.5
	_global_banner_pos = pos

func set_mode_text(txt: String) -> void:
	mode_banner.text = txt

func update_lobby_ui(slots: Array, chat: Array) -> void:
	for c in mp_lobby_list.get_children():
		c.queue_free()
	for s in slots:
		var l := Label.new()
		var cname: String = GameData.CIVS[s["civ"]]["name"]
		l.text = "Клан %d: %s  —  %s %s" % [int(s["slot"]) + 1, s["name"], cname, "(ИИ)" if s["is_ai"] else "(Игрок)"]
		l.add_theme_color_override("font_color", GameData.team_accent(int(s["slot"])))
		mp_lobby_list.add_child(l)
	mp_chat_log.text = "\n".join(chat)
	if net_mgr:
		mp_launch_btn.disabled = not net_mgr.is_host

func set_mp_status(msg: String) -> void:
	mp_status_lbl.text = msg

func step(dt: float) -> void:
	if _toast_t > 0.0:
		_toast_t -= dt
		if _toast_t <= 0.0:
			toast_lbl.text = ""
	if _global_banner_t > 0.0:
		_global_banner_t -= dt
		if _global_banner_t <= 0.0:
			global_banner.visible = false

	if not hud_root.visible or not sim or not sim.active:
		return

	_ui_accum += dt
	_mm_accum += dt
	if _ui_accum < 0.16:
		return
	_ui_accum = 0.0

	_refresh_top_bar()
	_refresh_quests()
	_refresh_karma_dock()
	_refresh_selection_and_commands()
	if _mm_accum >= 0.28:
		_mm_accum = 0.0
		_refresh_minimap()
	if karma_modal.visible:
		_refresh_karma_modal()

func _refresh_top_bar() -> void:
	var p: Dictionary = sim.players[sim.local_team]
	var r_names: Dictionary = {"wood": "Дерево", "food": "Пища", "gold": "Золото", "stone": "Камень"}
	for rk in r_names.keys():
		var val: int = int(floor(float(p[rk])))
		var lbl: Label = res_labels[rk]
		lbl.text = "%s: %d" % [r_names[rk], val]
		# Highlight NEGATIVE DEBT in vivid crimson!
		lbl.add_theme_color_override("font_color", Color("#ff4c4c") if val < 0 else Color("#f6ebd4"))

	pop_lbl.text = "Нас: %d/%d" % [int(p["pop"]), int(p["pop_cap"])]
	spirit_lbl.text = "Дух: %d/%d" % [int(p["spirit"]), int(p["max_spirit"])]
	var age: int = int(p["age"])
	if p["age_target"] > 0:
		age_btn.text = "Переход %d%%" % int(p["age_progress"] * 100.0)
	elif age < 4:
		age_btn.text = "%s · %s (↑ %s)" % [GameData.AGES[age]["roman"], GameData.AGES[age]["name"], GameData.AGES[age + 1]["roman"]]
	else:
		age_btn.text = "IV · Эпоха Сэнгоку ★"

	var mins: int = int(sim.match_time) / 60
	var secs: int = int(sim.match_time) % 60
	clock_lbl.text = "%02d:%02d" % [mins, secs]
	fps_lbl.text = "FPS: %d" % Engine.get_frames_per_second()

	if sim.global_peace_timer > 0.0:
		peace_banner.visible = true
		peace_lbl.text = "ДАР БОГИНИ СУНЬМО · МИР НА ВСЁЙ КАРТЕ: %.0fс (разрешена лишь охота)" % sim.global_peace_timer
	else:
		peace_banner.visible = false

	for bp in GameData.BRUSH_POWERS:
		var pid: String = bp["id"]
		var cd: float = float(p["brush_cd"].get(pid, 0.0))
		var b: Button = brush_btns[pid]
		b.text = "%.0fс" % cd if cd > 0.5 else "[%s]" % bp["key"]

	if p["has_sunmo_gift"]:
		sunmo_btn.text = "Суньмо\n%.0fс" % p["sunmo_cd"] if p["sunmo_cd"] > 0.5 else "Суньмо\n[P] ГОТОВ"
	else:
		sunmo_btn.text = "Суньмо\n(Закр.)"

func _refresh_quests() -> void:
	for c in quest_box.get_children():
		c.queue_free()
	var hdr := Label.new()
	hdr.text = "КВЕСТЫ И ХУТОРА (Видно всем)"
	hdr.add_theme_font_size_override("font_size", 13)
	hdr.add_theme_color_override("font_color", Color("#ffdc7a"))
	quest_box.add_child(hdr)

	# Quest 1: Samurai
	var sq: Dictionary = sim.samurai_quest
	var s_txt: String = "1. Самурай: Подойдите к усадьбе"
	if sq["phase"] == "accepted":
		s_txt = "1. Самурай (%s): Перебить бандитов" % _clan_tag(sq["active_team"])
	elif sq["phase"] == "wife_freed":
		s_txt = "1. Самурай (%s): Ведёт жену домой!" % _clan_tag(sq["active_team"])
	elif sq["phase"] == "completed":
		s_txt = "1. Самурай ✓ (%s спас жену)" % _clan_tag(sq["completed_team"])
	elif sq["phase"] == "failed":
		s_txt = "1. Самурай ✗ (Саботаж / Ярость!)"
	var b1 := Button.new()
	b1.text = s_txt
	b1.alignment = HORIZONTAL_ALIGNMENT_LEFT
	_style_btn(b1, Color("#1a1510"), Color("#a6843c"))
	b1.pressed.connect(func(): focus_camera.emit(sq["house_pos"]))
	quest_box.add_child(b1)

	# Quest 2: Edoia & Shumon
	var eq: Dictionary = sim.edoia_quest
	var e_txt: String = "2. Эдуя (Щит Суньмо): Найти город"
	if eq["phase"] == "accepted":
		e_txt = "2. Эдуя (%s): Уничтожить Шумонов" % _clan_tag(eq["active_team"])
	elif eq["phase"] == "completed":
		e_txt = "2. Дар Суньмо ✓ (%s)" % _clan_tag(eq["completed_team"])
	var b2 := Button.new()
	b2.text = e_txt
	b2.alignment = HORIZONTAL_ALIGNMENT_LEFT
	_style_btn(b2, Color("#102221"), Color("#3fbdb0"))
	b2.pressed.connect(func(): focus_camera.emit(eq["edoia_pos"]))
	quest_box.add_child(b2)

	# Lone Homesteads counter
	var open_hs: int = 0
	var next_hs_pos: Vector2 = Vector2.ZERO
	for h in sim.homesteads:
		if h["state"] == "open":
			open_hs += 1
			if next_hs_pos == Vector2.ZERO:
				next_hs_pos = h["pos"]
	var b3 := Button.new()
	b3.text = "3. Хутора: %d/%d (Помочь / Грабить)" % [open_hs, sim.homesteads.size()]
	b3.add_theme_font_size_override("font_size", 12)
	b3.alignment = HORIZONTAL_ALIGNMENT_LEFT
	_style_btn(b3, Color("#1d1813"), Color("#b89552"))
	if next_hs_pos != Vector2.ZERO:
		b3.pressed.connect(func(): focus_camera.emit(next_hs_pos))
	quest_box.add_child(b3)

func _clan_tag(team: int) -> String:
	if sim.players.has(team):
		return sim.players[team]["name"]
	return "Клан"

func _refresh_karma_dock() -> void:
	var k_val: float = sim.get_kitsune_score(sim.local_team)
	var o_val: float = sim.get_oni_score(sim.local_team)
	kitsune_val_lbl.text = "Кицунэ %d" % int(k_val)
	kitsune_bar.value = k_val
	oni_val_lbl.text = "Они %d" % int(o_val)
	oni_bar.value = o_val

func _refresh_selection_and_commands() -> void:
	var sig: String = ""
	if world_view.selected_unit_ids.size() > 0:
		var uid: int = world_view.selected_unit_ids[0]
		if sim.units.has(uid):
			var u: Dictionary = sim.units[uid]
			var st: Dictionary = GameData.UNITS[u["kind"]]
			sel_icon.texture = _load_tex(st["icon"])
			var extra: String = " (×%d)" % world_view.selected_unit_ids.size() if world_view.selected_unit_ids.size() > 1 else ""
			sel_name_lbl.text = st["name"] + extra
			sel_hp_bar.max_value = u["max_hp"]
			sel_hp_bar.value = u["hp"]
			var lvl_txt: String = " · Ур.%d" % int(sim.players[u["team"]]["hero_level"]) if u["is_hero"] and sim.players.has(u["team"]) else ""
			var split_txt: String = " · Кансай %.0fс" % u["split_timer"] if u["is_dismounted"] else ""
			sel_stats_lbl.text = "HP %d/%d · АТК %d · Броня %d/%d%s%s" % [int(u["hp"]), int(u["max_hp"]), int(u["attack"]), int(u["melee_armor"]), int(u["pierce_armor"]), lvl_txt, split_txt]
			sig = "U_%s_%d_%d" % [u["kind"], uid, int(sim.get_oni_score(sim.local_team) >= 200.0)]
			_rebuild_hero_skills(u)
		else:
			world_view.selected_unit_ids.clear()
	elif world_view.selected_bldg_id != -1 and sim.buildings.has(world_view.selected_bldg_id):
		var b: Dictionary = sim.buildings[world_view.selected_bldg_id]
		var st: Dictionary = GameData.BUILDINGS[b["kind"]]
		sel_icon.texture = _load_tex(st["icon"])
		sel_name_lbl.text = st["name"]
		sel_hp_bar.max_value = b["max_hp"]
		sel_hp_bar.value = b["hp"]
		var qtxt: String = " · Очередь: %d (%.0fс)" % [b["queue"].size(), b["queue"][0]["time"]] if b["queue"].size() > 0 else ""
		var ftxt: String = " · Рис: %d (1 фермер)" % int(b["farm_food"]) if b["kind"] == "farm" else ""
		sel_stats_lbl.text = "HP %d/%d · %s%s%s" % [int(b["hp"]), int(b["max_hp"]), "Готово" if b["built"] else "Стройка %d%%" % int(b["progress"] * 100.0), qtxt, ftxt]
		sig = "B_%s_%d_%d_%d" % [b["kind"], b["id"], int(b["built"]), int(sim.get_oni_score(sim.local_team) >= 200.0)]
		_clear_hero_skills()
	else:
		sel_icon.texture = null
		sel_name_lbl.text = "Выберите юнит или постройку"
		sel_hp_bar.value = 0
		sel_stats_lbl.text = "Крестьянин ПКМ по Святилищу = молитва Кицунэ · По зверю = копья (2× пищи)"
		sig = "NONE"
		_clear_hero_skills()

	if sig != _last_sel_sig:
		_last_sel_sig = sig
		_rebuild_command_grid()

func _clear_hero_skills() -> void:
	for c in hero_skills_box.get_children():
		c.queue_free()

func _rebuild_hero_skills(u: Dictionary) -> void:
	_clear_hero_skills()
	if u["team"] != sim.local_team:
		return
	if GameData.UNITS[u["kind"]].get("can_stealth", false):
		var sb := Button.new()
		sb.custom_minimum_size = Vector2(72, 34)
		sb.text = "[1] Тень" if u["stealth_cd"] <= 0.5 else "%.0fс" % u["stealth_cd"]
		_style_btn(sb, Color("#1f162b"), Color("#a66ef0"))
		var uid: int = u["id"]
		sb.pressed.connect(func(): ui_command.emit({"op": "hero_skill", "unit_id": uid, "slot": 1, "x": u["pos"].x, "z": u["pos"].y}))
		hero_skills_box.add_child(sb)
		return
	if not u["is_hero"] or not GameData.HERO_SKILLS.has(u["kind"]):
		return
	var skills: Array = GameData.HERO_SKILLS[u["kind"]]
	for sk in skills:
		var slot: int = int(sk["slot"])
		var cd: float = float(u["skill_cd"].get(slot, 0.0))
		var b := Button.new()
		b.custom_minimum_size = Vector2(82, 38)
		b.icon = _load_tex(sk["icon"])
		b.expand_icon = true
		b.text = "[%d]" % slot if cd <= 0.5 else "%.0fс" % cd
		b.tooltip_text = "%s\n%s" % [sk["name"], sk["desc"]]
		_style_btn(b, Color("#2b1e14"), Color("#f2c763"))
		var uid: int = u["id"]
		b.pressed.connect(func():
			if sk["target"] == "self":
				ui_command.emit({"op": "hero_skill", "unit_id": uid, "slot": slot, "x": u["pos"].x, "z": u["pos"].y})
			elif input_rig:
				input_rig.enter_skill_mode(uid, slot, sk["name"])
		)
		hero_skills_box.add_child(b)

func _rebuild_command_grid() -> void:
	for c in cmd_grid.get_children():
		c.queue_free()

	if world_view.selected_unit_ids.size() > 0:
		var has_villager: bool = false
		for uid in world_view.selected_unit_ids:
			if sim.units.has(uid) and sim.units[uid]["team"] == sim.local_team and sim.units[uid]["kind"] == "villager":
				has_villager = true
				break
		if has_villager:
			var oni_now: float = sim.get_oni_score(sim.local_team)
			for bkind in GameData.BUILD_ORDER:
				var st: Dictionary = GameData.BUILDINGS[bkind]
				var locked_oni: bool = st.has("oni_req") and oni_now < float(st["oni_req"])
				var b := Button.new()
				b.custom_minimum_size = Vector2(82, 54)
				b.icon = _load_tex(st["icon"])
				b.expand_icon = true
				b.text = "Они 200" if locked_oni else ""
				b.tooltip_text = "%s (%s)\n%s" % [st["name"], _cost_str(st["cost"]), st["desc"]]
				_style_btn(b, Color("#261214") if locked_oni else Color("#1c1713"), Color("#b84239") if st.has("oni_req") else Color("#c9a24c"))
				var bk: String = bkind
				b.pressed.connect(func():
					if input_rig:
						input_rig.enter_build_mode(bk)
				)
				cmd_grid.add_child(b)
	elif world_view.selected_bldg_id != -1 and sim.buildings.has(world_view.selected_bldg_id):
		var bldg: Dictionary = sim.buildings[world_view.selected_bldg_id]
		if bldg["team"] == sim.local_team:
			var bst: Dictionary = GameData.BUILDINGS[bldg["kind"]]
			var p: Dictionary = sim.players[sim.local_team]
			for ukind in bst["trains"]:
				var ust: Dictionary = GameData.UNITS[ukind]
				if ust.has("civ_only") and ust["civ_only"] != p["civ"]:
					continue
				var btn := Button.new()
				btn.custom_minimum_size = Vector2(82, 54)
				btn.icon = _load_tex(ust["icon"])
				btn.expand_icon = true
				btn.tooltip_text = "%s (%s)\nHP %d · АТК %d" % [ust["name"], _cost_str(ust["cost"]), int(ust["hp"]), int(ust["attack"])]
				_style_btn(btn, Color("#1c1713"), Color("#d4af57"))
				var bid: int = bldg["id"]
				var uk: String = ukind
				btn.pressed.connect(func(): ui_command.emit({"op": "train", "bldg_id": bid, "kind": uk}))
				cmd_grid.add_child(btn)

			# DEMOLISH OWN BUILDING BUTTON (50% penalty / 50% refund!)
			var del_btn := Button.new()
			del_btn.custom_minimum_size = Vector2(82, 54)
			del_btn.text = "Снести\n(-50%)"
			del_btn.tooltip_text = "Уничтожить своё здание [Del] со штрафом 50%% (вернётся половина цены)."
			_style_btn(del_btn, Color("#4a1816"), Color("#eb5a4d"), Color("#ffd9d4"))
			var dbid: int = bldg["id"]
			del_btn.pressed.connect(func():
				ui_command.emit({"op": "demolish", "bldg_id": dbid})
				world_view.selected_bldg_id = -1
				_last_sel_sig = ""
			)
			cmd_grid.add_child(del_btn)

func _cost_str(cost: Dictionary) -> String:
	var parts: Array[String] = []
	var map_n: Dictionary = {"wood": "Д", "food": "П", "gold": "З", "stone": "К"}
	for k in cost.keys():
		parts.append("%d%s" % [int(cost[k]), map_n.get(k, k)])
	return " ".join(parts)

# ==================== ULTRA-FAST PRE-BAKED INTERACTIVE MINIMAP ====================

func _refresh_minimap() -> void:
	if _mm_base_water.size() != MM_SIZE * MM_SIZE:
		_bake_minimap_terrain()
	var vt: int = sim.local_team
	var fog_en: bool = sim.fog.fog_enabled
	var ex_arr: PackedByteArray = sim.fog.explored[vt]
	var vi_arr: PackedByteArray = sim.fog.visible[vt]

	for i in range(MM_SIZE * MM_SIZE):
		var o: int = i * 4
		if fog_en and ex_arr[i] <= 28:
			_mm_rgba[o] = 18
			_mm_rgba[o + 1] = 18
			_mm_rgba[o + 2] = 22
			_mm_rgba[o + 3] = 255
		else:
			var is_w: bool = _mm_base_water[i] == 1
			var r: int = 34 if is_w else 68
			var g: int = 96 if is_w else 108
			var b: int = 128 if is_w else 54
			if fog_en and vi_arr[i] <= 28:
				r = r >> 1
				g = g >> 1
				b = b >> 1
			_mm_rgba[o] = r
			_mm_rgba[o + 1] = g
			_mm_rgba[o + 2] = b
			_mm_rgba[o + 3] = 255

	for b in sim.buildings.values():
		if b["team"] != vt and not sim.fog.is_explored(vt, b["pos"].x, b["pos"].y):
			continue
		_mm_dot_buf(b["pos"], GameData.team_accent(b["team"]), 2)

	for u in sim.units.values():
		if u["team"] != vt and not sim.fog.is_visible(vt, u["pos"].x, u["pos"].y):
			continue
		_mm_dot_buf(u["pos"], GameData.team_accent(u["team"]), 1)

	# Show Quest & Homestead Beacons only once explored OR quest accepted (pure Fog of War!)
	if sim.samurai_quest["phase"] in ["accepted", "wife_freed"] or sim.fog.is_explored(vt, sim.samurai_quest["house_pos"].x, sim.samurai_quest["house_pos"].y):
		if sim.samurai_quest["phase"] in ["unmet", "accepted", "wife_freed"]:
			_mm_dot_buf(sim.samurai_quest["house_pos"], Color(1.0, 0.88, 0.25), 2)
	if sim.edoia_quest["phase"] == "accepted" or sim.fog.is_explored(vt, sim.edoia_quest["edoia_pos"].x, sim.edoia_quest["edoia_pos"].y):
		if sim.edoia_quest["phase"] in ["unmet", "accepted"]:
			_mm_dot_buf(sim.edoia_quest["edoia_pos"], Color(0.25, 1.0, 0.92), 2)
	for h in sim.homesteads:
		if h["state"] == "open" and sim.fog.is_explored(vt, h["pos"].x, h["pos"].y):
			_mm_dot_buf(h["pos"], Color(1.0, 0.72, 0.28), 1)

	_mm_img.set_data(MM_SIZE, MM_SIZE, false, Image.FORMAT_RGBA8, _mm_rgba)
	_mm_tex.update(_mm_img)

func _mm_dot_buf(world_pos: Vector2, col: Color, rad: int) -> void:
	var px: int = clampi(int(((world_pos.x + GameData.HALF_WORLD) / GameData.WORLD_SIZE) * float(MM_SIZE)), 0, MM_SIZE - 1)
	var py: int = clampi(int(((world_pos.y + GameData.HALF_WORLD) / GameData.WORLD_SIZE) * float(MM_SIZE)), 0, MM_SIZE - 1)
	var r: int = int(col.r * 255.0)
	var g: int = int(col.g * 255.0)
	var b: int = int(col.b * 255.0)
	for dy in range(-rad, rad + 1):
		var ny: int = py + dy
		if ny < 0 or ny >= MM_SIZE:
			continue
		var row: int = ny * MM_SIZE
		for dx in range(-rad, rad + 1):
			var nx: int = px + dx
			if nx >= 0 and nx < MM_SIZE:
				var o: int = (row + nx) * 4
				_mm_rgba[o] = r
				_mm_rgba[o + 1] = g
				_mm_rgba[o + 2] = b
				_mm_rgba[o + 3] = 255

func _on_minimap_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		var mb: InputEventMouseButton = event
		var sz: Vector2 = minimap_tex_rect.size
		if sz.x > 1.0 and sz.y > 1.0:
			var u: float = clampf(mb.position.x / sz.x, 0.0, 1.0)
			var v: float = clampf(mb.position.y / sz.y, 0.0, 1.0)
			minimap_clicked.emit(Vector2((u - 0.5) * GameData.WORLD_SIZE, (v - 0.5) * GameData.WORLD_SIZE))
