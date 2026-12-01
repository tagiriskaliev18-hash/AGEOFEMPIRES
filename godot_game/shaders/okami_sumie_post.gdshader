shader_type spatial;
render_mode unshaded, fog_disabled, depth_test_disabled, depth_draw_never, cull_disabled;

// ŌKAMI × DETAILED COLOR MANGA / UKIYO-E COMIC POST-PROCESS (Vulkan Forward+, <0.5ms!)
// 1) Bold calligraphic Sumi-e silhouette outlines (Depth Sobel) + crisp manga detail ink lines (Normal Sobel)
// 2) Hand-inked manga diagonal cross-hatching strokes inside deep & mid shadows
// 3) High-contrast painterly brush S-curve + woodblock color stepping + warm sunlit vibrance
// 4) Tactile Japanese Washi rice-paper fiber texture & painted comic-page contrast!

uniform sampler2D screen_tex : hint_screen_texture, filter_linear_mipmap, repeat_disable;
uniform sampler2D depth_tex : hint_depth_texture, filter_nearest, repeat_disable;
uniform sampler2D normal_tex : hint_normal_roughness_texture, filter_nearest, repeat_disable;

uniform float silhouette_strength : hint_range(0.0, 1.5) = 0.92;
uniform float detail_ink_strength : hint_range(0.0, 1.5) = 0.56;
uniform float outline_thickness : hint_range(0.5, 3.0) = 1.18;
uniform float hatch_strength : hint_range(0.0, 0.7) = 0.15;
uniform float paper_strength : hint_range(0.0, 0.30) = 0.115;
uniform float woodblock_amount : hint_range(0.0, 0.7) = 0.24;
uniform vec3 ink_color : source_color = vec3(0.06, 0.045, 0.038);

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

float hash21(vec2 p) {
	p = fract(p * vec2(127.1, 311.7));
	p += dot(p, p + 34.23);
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

float linear_depth(vec2 uv, mat4 inv_proj) {
	float d = texture(depth_tex, uv).r;
	vec4 up = inv_proj * vec4(uv * 2.0 - 1.0, d, 1.0);
	return -up.z / max(0.0001, up.w);
}

vec3 sample_normal(vec2 uv) {
	return texture(normal_tex, uv).xyz * 2.0 - 1.0;
}

void fragment() {
	vec2 uv = SCREEN_UV;
	vec2 p_uv = uv * VIEWPORT_SIZE;
	vec2 px = (1.0 / VIEWPORT_SIZE) * outline_thickness;

	vec3 col = texture(screen_tex, uv).rgb;
	float dc = linear_depth(uv, INV_PROJECTION_MATRIX);

	// 1. BOLD CALLIGRAPHIC SILHOUETTE + MANGA INTERIOR DETAIL LINES
	float ink_edge = 0.0;
	if (dc < 260.0) {
		// Hand-drawn brush thickness wobble along stroke direction
		float wobble = 0.78 + 0.50 * vnoise(p_uv * 0.055);
		vec2 o = px * wobble;

		// 8-tap Sobel depth for bold outer comic/sumi-e silhouettes
		float d_tl = linear_depth(uv + vec2(-o.x, -o.y), INV_PROJECTION_MATRIX);
		float d_tr = linear_depth(uv + vec2( o.x, -o.y), INV_PROJECTION_MATRIX);
		float d_bl = linear_depth(uv + vec2(-o.x,  o.y), INV_PROJECTION_MATRIX);
		float d_br = linear_depth(uv + vec2( o.x,  o.y), INV_PROJECTION_MATRIX);
		float d_l  = linear_depth(uv + vec2(-o.x,  0.0), INV_PROJECTION_MATRIX);
		float d_r  = linear_depth(uv + vec2( o.x,  0.0), INV_PROJECTION_MATRIX);
		float d_u  = linear_depth(uv + vec2( 0.0, -o.y), INV_PROJECTION_MATRIX);
		float d_d  = linear_depth(uv + vec2( 0.0,  o.y), INV_PROJECTION_MATRIX);

		float gx_d = (d_tr + 2.0 * d_r + d_br) - (d_tl + 2.0 * d_l + d_bl);
		float gy_d = (d_bl + 2.0 * d_d + d_br) - (d_tl + 2.0 * d_u + d_tr);
		float depth_grad = sqrt(gx_d * gx_d + gy_d * gy_d) / max(1.0, dc * 0.14);
		float sil_edge = smoothstep(0.45, 1.30, depth_grad) * silhouette_strength;

		// Normal crease ink lines (sculpted armor plates, roof tiles, facial anatomy, dragon scales!)
		vec3 nc = sample_normal(uv);
		vec3 nl = sample_normal(uv - vec2(o.x * 0.85, 0.0));
		vec3 nr = sample_normal(uv + vec2(o.x * 0.85, 0.0));
		vec3 nu = sample_normal(uv - vec2(0.0, o.y * 0.85));
		vec3 nd = sample_normal(uv + vec2(0.0, o.y * 0.85));
		float norm_diff = length(nl - nc) + length(nr - nc) + length(nu - nc) + length(nd - nc);
		float det_edge = smoothstep(0.46, 1.25, norm_diff) * detail_ink_strength;

		// Subtle luma edge to catch painted texture & contrast creases like a manga inker!
		float lc = dot(col, vec3(0.3, 0.59, 0.11));
		float ll = dot(texture(screen_tex, uv - vec2(o.x * 0.7, 0.0)).rgb, vec3(0.3, 0.59, 0.11));
		float lr = dot(texture(screen_tex, uv + vec2(o.x * 0.7, 0.0)).rgb, vec3(0.3, 0.59, 0.11));
		float lu = dot(texture(screen_tex, uv - vec2(0.0, o.y * 0.7)).rgb, vec3(0.3, 0.59, 0.11));
		float ld = dot(texture(screen_tex, uv + vec2(0.0, o.y * 0.7)).rgb, vec3(0.3, 0.59, 0.11));
		float luma_edge = smoothstep(0.24, 0.55, abs(ll - lc) + abs(lr - lc) + abs(lu - lc) + abs(ld - lc)) * 0.42;

		float dist_fade = 1.0 - smoothstep(65.0, 195.0, dc);
		ink_edge = clamp(max(sil_edge, max(det_edge, luma_edge)) * dist_fade, 0.0, 0.96);
	}

	// 2. HIGH-CONTRAST PAINTED MANGA / UKIYO-E TONAL CURVE (lifted ink shadows so cedar roofs stay rich & detailed!)
	col = clamp((col - 0.5) * 1.08 + 0.53, vec3(0.0), vec3(1.0));
	col = max(col, vec3(0.045, 0.040, 0.038));
	float lum = dot(col, vec3(0.299, 0.587, 0.114));

	// Painterly 7-level watercolor / comic tonal stepping (retains high-poly anatomical detail!)
	float q_lum = floor(lum * 7.0 + 0.5) / 7.0;
	vec3 banded = col * (q_lum / max(0.002, lum));
	col = mix(col, banded, woodblock_amount);

	// Rich vivid ink-and-watercolor saturation + warm sunlight / cool indigo-ink shadows
	float avg = (col.r + col.g + col.b) * 0.3333;
	col = mix(vec3(avg), col, 1.18);
	col *= mix(vec3(0.94, 0.94, 1.04), vec3(1.06, 1.01, 0.92), smoothstep(0.18, 0.78, lum));

	// 3. MANGA PEN CROSS-HATCHING IN SHADOWS (Subtle hand-inked comic shadow lines!)
	if (dc < 160.0) {
		float shadow_mask = 1.0 - smoothstep(0.08, 0.36, lum);
		float deep_mask = 1.0 - smoothstep(0.04, 0.19, lum);
		float jitter = (vnoise(p_uv * 0.06) - 0.5) * 2.2;
		float h1 = smoothstep(0.62, 0.92, sin((p_uv.x + p_uv.y) * 0.72 + jitter));
		float h2 = smoothstep(0.68, 0.94, sin((p_uv.x - p_uv.y) * 0.72 - jitter));
		float hatch = (h1 * shadow_mask * 0.75 + h2 * deep_mask * 0.65) * hatch_strength;
		col = mix(col, ink_color, clamp(hatch, 0.0, 0.55));
	}

	// 4. TACTILE JAPANESE WASHI RICE-PAPER CANVAS OVERLAY (Visible fibers + warm scroll texture!)
	float fiber_h = vnoise(vec2(p_uv.x * 0.09, p_uv.y * 0.62));
	float fiber_v = vnoise(vec2(p_uv.x * 0.58, p_uv.y * 0.11));
	float pulp = vnoise(p_uv * 0.025);
	float speckles = smoothstep(0.84, 0.96, vnoise(p_uv * 0.38)) * 0.18;
	float paper = (fiber_h * 0.42 + fiber_v * 0.36 + pulp * 0.22) - 0.5;
	col += vec3(0.97, 0.91, 0.76) * (paper * paper_strength * (0.70 + 0.60 * lum));
	col -= vec3(0.18, 0.14, 0.10) * (speckles * paper_strength * 1.4);

	// 5. COMPOSITE CALLIGRAPHIC INK OUTLINES ON TOP
	col = mix(col, ink_color, ink_edge);

	// 6. PAINTED SCROLL FRAME VIGNETTE (Warm aged washi-ink border contrast)
	vec2 c_off = uv - vec2(0.5);
	float vig = smoothstep(0.46, 0.88, length(c_off));
	col = mix(col, col * vec3(0.72, 0.66, 0.56), vig * 0.48);

	ALBEDO = clamp(col, vec3(0.0), vec3(1.0));
}
