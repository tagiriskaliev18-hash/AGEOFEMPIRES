shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

// World-space Fog of War texture: R = explored (0..1), G = visible (0..1)
uniform sampler2D fog_tex : filter_linear, repeat_disable;
uniform float world_size = 252.0;
uniform float fog_enabled = 1.0;
uniform vec3 unexplored_color : source_color = vec3(0.06, 0.06, 0.075);
uniform vec3 explored_tint : source_color = vec3(0.42, 0.43, 0.48);

varying vec3 v_world_pos;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float value_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 wp = v_world_pos.xz;
	// Convert vertex color from sRGB to linear space so matcha valley grass is rich & deep (NEVER washed out!)
	vec3 lin_col = pow(clamp(COLOR.rgb, vec3(0.0), vec3(1.0)), vec3(2.2));

	// Multi-scale painterly Ukiyo-e grass/moss/soil brushstroke variation
	float n_macro = value_noise(wp * 0.055);
	float n_mid = value_noise(wp * 0.22);
	float n_fine = value_noise(wp * 0.85);
	float meadow_var = (n_macro * 0.55 + n_mid * 0.30 + n_fine * 0.15) - 0.5;

	vec3 base = lin_col * (0.92 + meadow_var * 0.38);
	// Warm golden-olive dry grass flecks & subtle shaded moss pockets
	base = mix(base, base * vec3(1.12, 1.04, 0.78), smoothstep(0.58, 0.85, n_mid) * 0.35);
	base = mix(base, base * vec3(0.72, 0.84, 0.68), smoothstep(0.62, 0.90, 1.0 - n_macro) * 0.32);

	// Darker slate-stone contour accent on steeper hills
	float slope = 1.0 - clamp(NORMAL.y, 0.0, 1.0);
	base = mix(base, vec3(0.11, 0.10, 0.085), smoothstep(0.16, 0.48, slope) * 0.65);

	if (fog_enabled > 0.5) {
		vec2 fuv = clamp((wp + vec2(world_size * 0.5)) / world_size, vec2(0.002), vec2(0.998));
		vec2 fog = texture(fog_tex, fuv).rg;
		float explored = smoothstep(0.08, 0.45, fog.r);
		float visible = smoothstep(0.08, 0.48, fog.g);

		vec3 explored_col = base * explored_tint;
		vec3 final_col = mix(unexplored_color, explored_col, explored);
		final_col = mix(final_col, base, visible);
		ALBEDO = final_col;
		ROUGHNESS = mix(0.98, 0.90, visible);
	} else {
		ALBEDO = base;
		ROUGHNESS = 0.90;
	}
	METALLIC = 0.0;
	SPECULAR = 0.12;
}
