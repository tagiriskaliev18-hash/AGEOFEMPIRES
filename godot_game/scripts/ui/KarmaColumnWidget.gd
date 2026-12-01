class_name KarmaColumnWidget
extends Control

# Custom Visual Vertical Column Gauge (0 -> 500) with glowing milestone tick-marks
# and direct callout plaques at 100, 200, 300, 400, 500!

var is_kitsune: bool = true
var score: float = 0.0
var claimed_map: Dictionary = {}
var tiers: Array = []

func configure(p_is_kitsune: bool, p_tiers: Array) -> void:
	is_kitsune = p_is_kitsune
	tiers = p_tiers
	custom_minimum_size = Vector2(310, 390)
	queue_redraw()

func update_state(p_score: float, p_claimed: Dictionary) -> void:
	score = clampf(p_score, 0.0, 500.0)
	claimed_map = p_claimed
	queue_redraw()

func _draw() -> void:
	var col_x: float = 22.0 if is_kitsune else size.x - 56.0
	var col_w: float = 34.0
	var top_y: float = 24.0
	var bot_y: float = size.y - 22.0
	var col_h: float = maxf(60.0, bot_y - top_y)

	# 1. Column Track Backing (deep Japanese lacquer trench + double gold/crimson bezel)
	var track_rect := Rect2(col_x, top_y, col_w, col_h)
	draw_rect(track_rect, Color(0.06, 0.05, 0.048, 0.95))

	# 2. Glowing Vertical Fill rising from 0 (bottom) to 500 (top)!
	var frac: float = clampf(score / 500.0, 0.0, 1.0)
	var fill_h: float = col_h * frac
	if fill_h > 1.0:
		var fill_y: float = bot_y - fill_h
		var base_c: Color = Color("#d99d26") if is_kitsune else Color("#b82218")
		var top_c: Color = Color("#fff0a6") if is_kitsune else Color("#ff7b3b")
		var steps: int = 12
		for si in range(steps):
			var t0: float = float(si) / float(steps)
			var t1: float = float(si + 1) / float(steps)
			var sy0: float = bot_y - fill_h * t1
			var sh: float = fill_h * (t1 - t0) + 0.6
			draw_rect(Rect2(col_x + 3.0, sy0, col_w - 6.0, sh), base_c.lerp(top_c, (t0 + t1) * 0.5))
		# Bright luminous crest line right at the current score level!
		draw_rect(Rect2(col_x + 2.0, fill_y - 2.0, col_w - 4.0, 4.0), Color(1.0, 0.97, 0.85, 0.95))

	var border_col: Color = Color("#f2c85b") if is_kitsune else Color("#e84e3d")
	draw_rect(track_rect, border_col, false, 2.2)

	var font: Font = ThemeDB.fallback_font
	# Base 0 label
	draw_string(font, Vector2(col_x + 12.0, bot_y + 15.0), "0", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("#b8a88a"))

	# 3. Five Milestone Ticks (100, 200, 300, 400, 500) + Connected Bonus Callout Plaques!
	var short_titles: Array = [
		"100 · +250 Пищи, +200 Дерева",
		"200 · +30% сбор и молитвы",
		"300 · 3 Монаха Сохэя",
		"400 · +22% урон и реген",
		"500 · +400 Зол. + Кицунэ!",
	] if is_kitsune else [
		"100 · +250 Зол., +150 Камня",
		"200 · КАЗАРМА ДЕМОНОВ!",
		"300 · 3 Огненных Они",
		"400 · +35% Демоны +20% вамп.",
		"500 · +450 Зол. + 2 Архи-Они!",
	]
	var sub_notes: Array = [
		"Откат <100: изъятие в минус!",
		"Отключается ниже 200",
		"Откат: уйдут врагу даже мёртвые!",
		"Отключается ниже 400",
		"Откат: долг + Кицунэ врагу!",
	] if is_kitsune else [
		"Откат <100: изъятие в минус!",
		"Каппа, Тэнгу, Они (блок <200)",
		"Откат: уйдут врагу даже мёртвые!",
		"Отключается ниже 400",
		"Откат: долг + Они врагу!",
	]

	for idx in range(5):
		var th: int = (idx + 1) * 100
		var ty: float = bot_y - col_h * (float(th) / 500.0)
		var unlocked: bool = score >= float(th) and claimed_map.has(th)

		# Horizontal tick bar across the column + glowing gem node!
		var tick_col: Color = Color("#8cffaa") if unlocked else border_col
		draw_line(Vector2(col_x - 3.0, ty), Vector2(col_x + col_w + 3.0, ty), tick_col, 2.4)
		var gem_x: float = (col_x + col_w + 4.0) if is_kitsune else (col_x - 4.0)
		draw_circle(Vector2(gem_x, ty), 5.0 if unlocked else 3.8, tick_col)

		# Callout Plaque directly beside this tick mark!
		var card_w: float = size.x - col_w - 42.0
		var card_h: float = 54.0
		var card_x: float = (col_x + col_w + 14.0) if is_kitsune else 6.0
		var card_y: float = clampf(ty - card_h * 0.5, 4.0, size.y - card_h - 4.0)

		# Leader line connecting tick to plaque
		var line_end_x: float = card_x if is_kitsune else (card_x + card_w)
		draw_line(Vector2(gem_x, ty), Vector2(line_end_x, card_y + card_h * 0.5), tick_col, 1.6)

		var bg_c: Color = (Color(0.14, 0.24, 0.14, 0.94) if unlocked else Color(0.10, 0.085, 0.072, 0.92))
		var bd_c: Color = Color("#72f09b") if unlocked else (Color("#c99d44") if is_kitsune else Color("#b84035"))
		draw_rect(Rect2(card_x, card_y, card_w, card_h), bg_c)
		draw_rect(Rect2(card_x, card_y, card_w, card_h), bd_c, false, 1.6 if unlocked else 1.1)

		var badge: String = " ✓" if unlocked else ""
		var t_col: Color = Color("#a8ffbd") if unlocked else (Color("#ffe28a") if is_kitsune else Color("#ff9c8a"))
		draw_string(font, Vector2(card_x + 8.0, card_y + 22.0), short_titles[idx] + badge, HORIZONTAL_ALIGNMENT_LEFT, card_w - 14.0, 12, t_col)
		draw_string(font, Vector2(card_x + 8.0, card_y + 42.0), sub_notes[idx], HORIZONTAL_ALIGNMENT_LEFT, card_w - 14.0, 10, Color("#d4c6aa"))
