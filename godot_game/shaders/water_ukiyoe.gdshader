shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, specular_schlick_ggx;

uniform sampler2D fog_tex : filter_linear, repeat_disable;
uniform float world_size = 252.0;
uniform float fog_enabled = 1.0;
uniform vec3 deep_color : source_color = vec3(0.06, 0.22, 0.34);
uniform vec3 shallow_color : source_color = vec3(0.14, 0.44, 0.52);
uniform vec3 foam_color : source_color = vec3(0.86, 0.90, 0.88);

varying vec3 v_world_pos;

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float wave = sin(v_world_pos.x * 0.45 + TIME * 1.6) * 0.05 + cos(v_world_pos.z * 0.38 - TIME * 1.3) * 0.05;
	VERTEX.y += wave;
}

void fragment() {
	vec2 wp = v_world_pos.xz;
	float w1 = sin(wp.x * 0.85 + wp.y * 0.55 + TIME * 2.1);
	float w2 = cos(wp.x * 0.62 - wp.y * 0.92 - TIME * 1.7);
	float ripple = (w1 + w2) * 0.5;
	float crest = smoothstep(0.66, 0.96, ripple);

	vec3 col = mix(deep_color, shallow_color, 0.45 + 0.35 * sin(wp.x * 0.12 + wp.y * 0.12 + TIME * 0.5));
	col = mix(col, foam_color, crest * 0.32);

	float alpha = 0.86;
	if (fog_enabled > 0.5) {
		vec2 fuv = clamp((wp + vec2(world_size * 0.5)) / world_size, vec2(0.002), vec2(0.998));
		vec2 fog = texture(fog_tex, fuv).rg;
		float explored = smoothstep(0.08, 0.45, fog.r);
		float visible = smoothstep(0.08, 0.48, fog.g);
		vec3 unexplored = vec3(0.10, 0.10, 0.11);
		col = mix(unexplored, col * vec3(0.45, 0.47, 0.52), explored);
		col = mix(col, mix(deep_color, shallow_color, 0.5) + foam_color * crest * 0.32, visible);
		alpha = mix(1.0, 0.86, explored);
	}

	ALBEDO = col;
	ROUGHNESS = 0.16;
	METALLIC = 0.05;
	SPECULAR = 0.65;
	ALPHA = alpha;
}
