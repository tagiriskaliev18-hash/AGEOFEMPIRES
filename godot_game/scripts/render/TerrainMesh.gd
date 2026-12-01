class_name TerrainMesh
extends Node3D

const RES: int = 128

var terrain_mesh_inst: MeshInstance3D
var water_mesh_inst: MeshInstance3D
var fog_canopy_inst: MeshInstance3D

var _terrain_mat: ShaderMaterial
var _water_mat: ShaderMaterial
var _canopy_mat: ShaderMaterial

func build(map_gen: MapGen, fog_tex: ImageTexture) -> void:
	for c in get_children():
		c.queue_free()

	# 1. Sculpted 252x252m Japanese Valley Terrain (1 single draw call!)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	var step: float = GameData.WORLD_SIZE / float(RES)
	var half: float = GameData.HALF_WORLD

	var heights := PackedFloat32Array()
	heights.resize((RES + 1) * (RES + 1))
	var colors: Array[Color] = []
	colors.resize((RES + 1) * (RES + 1))

	for iz in range(RES + 1):
		var wz: float = -half + float(iz) * step
		var row: int = iz * (RES + 1)
		for ix in range(RES + 1):
			var wx: float = -half + float(ix) * step
			var h: float = map_gen.sample_height(wx, wz)
			heights[row + ix] = h
			colors[row + ix] = map_gen.sample_biome_color(wx, wz, h)

	for iz in range(RES):
		var z0: float = -half + float(iz) * step
		var z1: float = z0 + step
		var r0: int = iz * (RES + 1)
		var r1: int = (iz + 1) * (RES + 1)
		for ix in range(RES):
			var x0: float = -half + float(ix) * step
			var x1: float = x0 + step
			var p00 := Vector3(x0, heights[r0 + ix], z0)
			var p10 := Vector3(x1, heights[r0 + ix + 1], z0)
			var p01 := Vector3(x0, heights[r1 + ix], z1)
			var p11 := Vector3(x1, heights[r1 + ix + 1], z1)

			var c00: Color = colors[r0 + ix]
			var c10: Color = colors[r0 + ix + 1]
			var c01: Color = colors[r1 + ix]
			var c11: Color = colors[r1 + ix + 1]

			st.set_color(c00); st.add_vertex(p00)
			st.set_color(c10); st.add_vertex(p10)
			st.set_color(c11); st.add_vertex(p11)

			st.set_color(c00); st.add_vertex(p00)
			st.set_color(c11); st.add_vertex(p11)
			st.set_color(c01); st.add_vertex(p01)

	st.generate_normals()
	var arr_mesh: ArrayMesh = st.commit()

	_terrain_mat = ShaderMaterial.new()
	_terrain_mat.shader = load("res://shaders/terrain_okami.gdshader")
	_terrain_mat.set_shader_parameter("fog_tex", fog_tex)
	_terrain_mat.set_shader_parameter("world_size", GameData.WORLD_SIZE)
	_terrain_mat.set_shader_parameter("fog_enabled", 1.0)

	terrain_mesh_inst = MeshInstance3D.new()
	terrain_mesh_inst.mesh = arr_mesh
	terrain_mesh_inst.material_override = _terrain_mat
	terrain_mesh_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(terrain_mesh_inst)

	# 2. Animated Ukiyo-e River Water Surface (1 draw call!)
	var wp := PlaneMesh.new()
	wp.size = Vector2(GameData.WORLD_SIZE, GameData.WORLD_SIZE)
	wp.subdivide_width = 32
	wp.subdivide_depth = 32
	_water_mat = ShaderMaterial.new()
	_water_mat.shader = load("res://shaders/water_ukiyoe.gdshader")
	_water_mat.set_shader_parameter("fog_tex", fog_tex)
	_water_mat.set_shader_parameter("world_size", GameData.WORLD_SIZE)
	_water_mat.set_shader_parameter("fog_enabled", 1.0)

	water_mesh_inst = MeshInstance3D.new()
	water_mesh_inst.mesh = wp
	water_mesh_inst.position = Vector3(0.0, MapGen.WATER_LEVEL, 0.0)
	water_mesh_inst.material_override = _water_mat
	water_mesh_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(water_mesh_inst)

	# 3. Elevated Sumi-e Cloud Fog Canopy (hides EVERYTHING under unexplored Fog of War!)
	var fp := PlaneMesh.new()
	fp.size = Vector2(GameData.WORLD_SIZE + 16.0, GameData.WORLD_SIZE + 16.0)
	_canopy_mat = ShaderMaterial.new()
	_canopy_mat.shader = load("res://shaders/fog_canopy.gdshader")
	_canopy_mat.set_shader_parameter("fog_tex", fog_tex)
	_canopy_mat.set_shader_parameter("world_size", GameData.WORLD_SIZE)
	_canopy_mat.set_shader_parameter("fog_enabled", 1.0)

	fog_canopy_inst = MeshInstance3D.new()
	fog_canopy_inst.mesh = fp
	fog_canopy_inst.position = Vector3(0.0, 9.2, 0.0)
	fog_canopy_inst.material_override = _canopy_mat
	fog_canopy_inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(fog_canopy_inst)

func set_fog_enabled(enabled: bool) -> void:
	var v: float = 1.0 if enabled else 0.0
	if _terrain_mat:
		_terrain_mat.set_shader_parameter("fog_enabled", v)
	if _water_mat:
		_water_mat.set_shader_parameter("fog_enabled", v)
	if _canopy_mat:
		_canopy_mat.set_shader_parameter("fog_enabled", v)
	if fog_canopy_inst:
		fog_canopy_inst.visible = enabled
