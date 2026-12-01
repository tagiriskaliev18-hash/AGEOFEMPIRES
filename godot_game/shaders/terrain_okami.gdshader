shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_toon, specular_toon;

// Authentic Ōkami / Ukiyo-e Painted Watercolor Valley Terrain
// World-space Fog of War: R = explored (0..1), G = visible (0..1)
uniform sampler2D fog_tex : filter_linear, repeat_disable;
uniform float world_size = 252.0;
uniform float fog_enabled = 1.0;
uniform vec3 unexplored_color : source_color = vec3(0.76, 0.68, 0.55);
uniform vec3 explored_tint : source_color = vec3(0.56, 0.54, 0.52);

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
	vec3 lin_col = pow(clamp(COLOR.rgb, vec3(0.0), vec3(1.0)), vec3(2.2));

	// Expressive Japanese ink-brush & watercolor grass/meadow strokes (directional horizontal brush flow!)
	float n_macro = value_noise(wp * 0.055);
	float n_stroke = value_noise(vec2(wp.x * 0.14 + n_macro * 1.4, wp.y * 0.42));
	float n_fine = value_noise(wp * 0.95);
	float brush = (n_macro * 0.45 + n_stroke * 0.40 + n_fine * 0.15) - 0.5;

	// Vibrant warm Ōkami spring matcha-emerald + golden-ochre sunlit highlights
	vec3 base = lin_col * (1.02 + brush * 0.44);
	// Warm golden meadow flower/rice hints painted in patches
	float patch_gold = smoothstep(0.60, 0.84, n_stroke);
	base = mix(base, base * vec3(1.26, 1.12, 0.72), patch_gold * 0.42);
	// Deep mossy-jade calligraphic shadow strokes
	float patch_moss = smoothstep(0.62, 0.88, 1.0 - n_macro);
	base = mix(base, base * vec3(0.66, 0.84, 0.62), patch_moss * 0.36);

	// Sumi-e rocky ink contours on steeper slopes & valley hillsides
	float slope = 1.0 - clamp(NORMAL.y, 0.0, 1.0);
	float contour_line = smoothstep(0.14, 0.24, slope) * (1.0 - smoothstep(0.28, 0.42, slope));
	base = mix(base, vec3(0.14, 0.12, 0.095), smoothstep(0.18, 0.50, slope) * 0.62);
	base = mix(base, vec3(0.04, 0.035, 0.03), contour_line * 0.45);

	if (fog_enabled > 0.5) {
		vec2 fuv = clamp((wp + vec2(world_size * 0.5)) / world_size, vec2(0.002), vec2(0.998));
		vec2 fog = texture(fog_tex, fuv).rg;
		float explored = smoothstep(0.08, 0.46, fog.r);
		float visible = smoothstep(0.08, 0.48, fog.g);

		// Explored = desaturated sepia-washi memory; Unexplored = warm rice-paper scroll
		float lum = dot(base, vec3(0.299, 0.587, 0.114));
		vec3 sepia = mix(vec3(lum * 0.96, lum * 0.88, lum * 0.74), base, 0.48) * explored_tint;
		vec3 final_col = mix(unexplored_color, sepia, explored);
		final_col = mix(final_col, base, visible);
		ALBEDO = final_col;
	} else {
		ALBEDO = base;
	}
	ROUGHNESS = 0.92;
	METALLIC = 0.0;
	SPECULAR = 0.08;
}
