shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;

// Authentic Ōkami Unpainted Japanese Washi Scroll & Sumi-e Ink-Cloud Canopy!
// Hides EVERYTHING beneath unexplored Fog of War while keeping the warm sunlit parchment aesthetic!
uniform sampler2D fog_tex : filter_linear, repeat_disable;
uniform float world_size = 252.0;
uniform float fog_enabled = 1.0;
uniform vec3 washi_parchment : source_color = vec3(0.84, 0.77, 0.63);
uniform vec3 sumi_cloud : source_color = vec3(0.44, 0.38, 0.32);
uniform vec3 gold_edge : source_color = vec3(0.86, 0.68, 0.32);

varying vec3 v_world_pos;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float noise2(vec2 p) {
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
}

void fragment() {
	if (fog_enabled < 0.5) {
		discard;
	}
	vec2 wp = v_world_pos.xz;
	vec2 fuv = clamp((wp + vec2(world_size * 0.5)) / world_size, vec2(0.002), vec2(0.998));
	vec2 fog = texture(fog_tex, fuv).rg;

	// Painterly ink-wash frontier edge (organic brushstroke reveal!)
	float edge_n = noise2(wp * 0.12) * 0.16;
	float shroud = 1.0 - smoothstep(0.06, 0.54, fog.r + edge_n - 0.08);
	if (shroud < 0.02) {
		discard;
	}

	// Swirling Japanese sumi-e ink clouds drifting slowly across warm rice-paper scroll
	vec2 sc = wp * 0.036 + vec2(TIME * 0.035, -TIME * 0.022);
	float w = noise2(sc + vec2(3.1, 7.4));
	float c = noise2(sc * 1.85 + vec2(w * 2.1, -w * 1.6));
	float cloud_pat = smoothstep(0.30, 0.78, c);
	float paper_grain = (noise2(wp * 0.55) - 0.5) * 0.07;

	vec3 col = mix(washi_parchment + vec3(paper_grain), sumi_cloud, cloud_pat * 0.56);
	// Subtle gold-ink border right along the painted discovery rim
	float rim = smoothstep(0.15, 0.55, shroud) * (1.0 - smoothstep(0.55, 0.92, shroud));
	col = mix(col, gold_edge, rim * 0.42);

	ALBEDO = col;
	ALPHA = clamp(shroud * 0.985, 0.0, 0.985);
}
