shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;

// Elevated Sumi-e Ink & Cloud Canopy hovering above unexplored Fog of War so NOTHING peeks through!
uniform sampler2D fog_tex : filter_linear, repeat_disable;
uniform float world_size = 252.0;
uniform float fog_enabled = 1.0;
uniform vec3 cloud_dark : source_color = vec3(0.075, 0.072, 0.082);
uniform vec3 cloud_mist : source_color = vec3(0.165, 0.155, 0.165);

varying vec3 v_world_pos;

float hash21(vec2 p) {
	p = fract(p * vec2(234.34, 435.345));
	p += dot(p, p + 34.23);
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

	// Fully opaque over unexplored (fog.r < 0.15), completely clear over explored/visible
	float shroud = 1.0 - smoothstep(0.05, 0.52, fog.r);
	if (shroud < 0.02) {
		discard;
	}

	float c1 = noise2(wp * 0.06 + vec2(TIME * 0.08, -TIME * 0.05));
	float c2 = noise2(wp * 0.14 - vec2(TIME * 0.06, TIME * 0.09));
	float swirl = c1 * 0.65 + c2 * 0.35;

	ALBEDO = mix(cloud_dark, cloud_mist, swirl);
	ALPHA = clamp(shroud * 0.96, 0.0, 0.96);
}
