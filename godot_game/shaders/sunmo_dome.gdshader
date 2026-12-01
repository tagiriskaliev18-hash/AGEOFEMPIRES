shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;

// Luminous Goddess Sunmo Invincible Shield Dome over Edoia Pacifist City
uniform vec3 shield_color : source_color = vec3(0.18, 0.92, 0.84);
uniform vec3 gold_color : source_color = vec3(1.0, 0.84, 0.36);
uniform float pulse_boost = 0.0;

varying vec3 v_local_pos;

void vertex() {
	v_local_pos = VERTEX;
}

void fragment() {
	float fresnel = pow(1.0 - clamp(abs(dot(NORMAL, VIEW)), 0.0, 1.0), 2.1);
	float bands = 0.5 + 0.5 * sin(v_local_pos.y * 2.8 - TIME * 2.4 + sin(v_local_pos.x * 1.4 + v_local_pos.z * 1.4));
	float sacred_rings = smoothstep(0.76, 0.98, bands);
	float base_edge = smoothstep(0.0, 0.18, v_local_pos.y);

	vec3 col = mix(shield_color, gold_color, sacred_rings * 0.55 + fresnel * 0.35);
	float energy = (0.20 + fresnel * 0.92 + sacred_rings * 0.32 + pulse_boost * 0.85) * base_edge;

	ALBEDO = col * (1.75 + pulse_boost * 1.15);
	ALPHA = clamp(energy * 0.68, 0.0, 0.92);
}
