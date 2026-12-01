class_name FogOfWar
extends RefCounted

const GRID: int = 96
const TEAM_COUNT: int = 8

var explored: Array[PackedByteArray] = []
var visible: Array[PackedByteArray] = []
var fog_enabled: bool = true
var viewer_team: int = 0

var _img: Image
var _tex: ImageTexture
var _pixel_buf: PackedByteArray

func _init() -> void:
	for _t in range(TEAM_COUNT):
		var ex := PackedByteArray()
		ex.resize(GRID * GRID)
		ex.fill(0)
		explored.append(ex)
		var vi := PackedByteArray()
		vi.resize(GRID * GRID)
		vi.fill(0)
		visible.append(vi)

	_pixel_buf = PackedByteArray()
	_pixel_buf.resize(GRID * GRID * 2)
	_pixel_buf.fill(0)
	_img = Image.create_from_data(GRID, GRID, false, Image.FORMAT_RG8, _pixel_buf)
	_tex = ImageTexture.create_from_image(_img)

func get_texture() -> ImageTexture:
	return _tex

func reset() -> void:
	for t in range(TEAM_COUNT):
		explored[t].fill(0)
		visible[t].fill(0)
	_upload_texture()

func clear_visibility() -> void:
	for t in range(TEAM_COUNT):
		visible[t].fill(0)

func reveal_circle(team: int, wx: float, wz: float, radius: float) -> void:
	if team < 0 or team >= TEAM_COUNT:
		return
	var cx: int = world_to_cell(wx)
	var cz: int = world_to_cell(wz)
	var cell_size: float = GameData.WORLD_SIZE / float(GRID)
	var rc: int = int(ceil(radius / cell_size))
	var r2: float = float(rc * rc)
	var ex_arr: PackedByteArray = explored[team]
	var vi_arr: PackedByteArray = visible[team]

	var z0: int = max(0, cz - rc)
	var z1: int = min(GRID - 1, cz + rc)
	var x0: int = max(0, cx - rc)
	var x1: int = min(GRID - 1, cx + rc)

	for gz in range(z0, z1 + 1):
		var dz: float = float(gz - cz)
		var row: int = gz * GRID
		for gx in range(x0, x1 + 1):
			var dx: float = float(gx - cx)
			var d2: float = dx * dx + dz * dz
			if d2 <= r2:
				var idx: int = row + gx
				var fade: float = clampf(1.0 - (sqrt(d2) - float(rc) * 0.72) / maxf(1.0, float(rc) * 0.28), 0.0, 1.0)
				var val: int = int(clampf(fade * 255.0, 40.0, 255.0))
				if val > vi_arr[idx]:
					vi_arr[idx] = val
				if val > ex_arr[idx]:
					ex_arr[idx] = val

func commit_texture() -> void:
	_upload_texture()

func _upload_texture() -> void:
	var ex_arr: PackedByteArray = explored[viewer_team]
	var vi_arr: PackedByteArray = visible[viewer_team]
	if not fog_enabled:
		_pixel_buf.fill(255)
	else:
		for i in range(GRID * GRID):
			_pixel_buf[i * 2] = ex_arr[i]
			_pixel_buf[i * 2 + 1] = vi_arr[i]
	_img.set_data(GRID, GRID, false, Image.FORMAT_RG8, _pixel_buf)
	_tex.update(_img)

func is_visible(team: int, wx: float, wz: float) -> bool:
	if not fog_enabled:
		return true
	if team < 0 or team >= TEAM_COUNT:
		return false
	var gx: int = world_to_cell(wx)
	var gz: int = world_to_cell(wz)
	return visible[team][gz * GRID + gx] > 28

func is_explored(team: int, wx: float, wz: float) -> bool:
	if not fog_enabled:
		return true
	if team < 0 or team >= TEAM_COUNT:
		return false
	var gx: int = world_to_cell(wx)
	var gz: int = world_to_cell(wz)
	return explored[team][gz * GRID + gx] > 28

func world_to_cell(w: float) -> int:
	var u: float = (w + GameData.HALF_WORLD) / GameData.WORLD_SIZE
	return clampi(int(floor(u * float(GRID))), 0, GRID - 1)
