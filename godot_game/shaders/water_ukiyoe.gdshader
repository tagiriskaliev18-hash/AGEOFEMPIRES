shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, specular_schlick_ggx;

// Hokusai / Ōkami Ukiyo-e Woodblock River Water Shader
uniform sampler2D fog_tex : filter_linear, repeat_disable;
uniform float world_size = 252.0;
uniform float fog_enabled = 1.0;
uniform vec3 deep_color : source_color = vec3(0.04, 0.18, 0.36);
uniform vec3 shallow_color : source_color = vec3(0.14, 0.52, 0.60);
uniform vec3 foam_color : source_color = vec3(0.95, 0.92, 0.84);
uniform vec3 ink_line : source_color = vec3(0.03, 0.07, 0.16);

varying vec3 v_world_pos;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
		mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
		f.y
	);
}

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float wave = sin(v_world_pos.x * 0.42 + TIME * 1.45) * 0.04 + cos(v_world_pos.z * 0.36 - TIME * 1.2) * 0.04;
	VERTEX.y += wave;
}

void fragment() {
	vec2 wp = v_world_pos.xz;
	// Hokusai calligraphic swirling wave ribbons flowing diagonally down the river
	vec2 flow = vec2(0.7071, 0.7071);
	vec2 perp = vec2(-0.7071, 0.7071);
	float u_along = dot(wp, flow);
	float v_across = dot(wp, perp);

	float curl = sin(v_across * 0.52 + sin(u_along * 0.22 - TIME * 0.75) * 1.45);
	float phase = u_along * 0.48 - TIME * 1.15 + curl * 1.15;
	float n = vnoise(vec2(u_along * 0.18 - TIME * 0.36, v_across * 0.48));
	float wval = sin(phase) + (n - 0.5) * 0.38;

	// 3-step woodblock indigo -> turquoise banding
	float band = floor((0.5 + 0.5 * sin(v_across * 0.28 + n * 1.4)) * 3.0) / 3.0;
	vec3 col = mix(deep_color, shallow_color, band * 0.85 + 0.12);

	// Crisp Hokusai white calligraphic foam ribbons + thin Prussian ink trough lines
	float crest = smoothstep(0.66, 0.88, wval);
	float ink_trough = smoothstep(0.55, 0.84, -wval);
	col = mix(col, ink_line, ink_trough * 0.38);
	col = mix(col, foam_color, crest * 0.72);

	float alpha = 0.88;
	if (fog_enabled > 0.5) {
		vec2 fuv = clamp((wp + vec2(world_size * 0.5)) / world_size, vec2(0.002), vec2(0.998));
		vec2 fog = texture(fog_tex, fuv).rg;
		float explored = smoothstep(0.08, 0.46, fog.r);
		float visible = smoothstep(0.08, 0.48, fog.g);
		vec3 washi = vec3(0.78, 0.71, 0.58);
		col = mix(washi, col * vec3(0.58, 0.58, 0.62), explored);
		col = mix(col, mix(deep_color, shallow_color, band * 0.85 + 0.12) + foam_color * crest * 0.55, visible);
		alpha = mix(1.0, 0.88, explored);
	}

	ALBEDO = col;
	ROUGHNESS = 0.22;
	METALLIC = 0.04;
	SPECULAR = 0.55;
	ALPHA = alpha;
}
