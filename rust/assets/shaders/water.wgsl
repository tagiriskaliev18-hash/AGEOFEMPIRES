// ============================================================================
// Age of Empires III: Remastered (Rust) — Photorealistic River Water WGSL
// Crisp 6-octave flowing ripples, deep emerald-teal refraction, Fresnel sky
// reflections, golden sun glitter ribbons, and lively shoreline/ford foam.
// ============================================================================
#import bevy_pbr::forward_io::VertexOutput

struct WaterUniforms {
    sun_dir: vec4<f32>,
    sun_color: vec4<f32>,
    sky_color: vec4<f32>,
    cam_pos: vec4<f32>,
};

@group(2) @binding(0) var<uniform> wparams: WaterUniforms;
@group(2) @binding(1) var depth_tex: texture_2d<f32>;
@group(2) @binding(2) var depth_sampler: sampler;
@group(2) @binding(3) var fog_tex: texture_2d<f32>;
@group(2) @binding(4) var fog_sampler: sampler;

fn wave_height(p: vec2<f32>, t: f32) -> f32 {
    // 6 irrational-angle directional wave octaves (zero grid alignment!)
    var h = 0.0;
    h += sin(dot(p, vec2<f32>(1.92, 0.76)) + t * 2.0) * 0.28;
    h += sin(dot(p, vec2<f32>(-1.35, 2.38)) + t * 2.5) * 0.22;
    h += cos(dot(p, vec2<f32>(3.42, -2.91)) - t * 3.1) * 0.16;
    h += sin(dot(p, vec2<f32>(-5.81, -4.15)) + t * 3.9) * 0.10;
    h += cos(dot(p, vec2<f32>(9.14, 7.62)) - t * 4.9) * 0.06;
    h += sin(dot(p, vec2<f32>(-14.2, 11.7)) + t * 6.1) * 0.032;
    return h;
}

@fragment
fn fragment(in: VertexOutput) -> @location(0) vec4<f32> {
    let wp = in.world_position.xyz;
    let t = wparams.sun_dir.w;
    let map_size = wparams.sky_color.w;
    let map_uv = clamp(wp.xz / map_size, vec2<f32>(0.002), vec2<f32>(0.998));

    let d_sample = textureSample(depth_tex, depth_sampler, map_uv);
    let depth = d_sample.r;
    if depth < 0.012 {
        discard;
    }

    let fog_vis = textureSample(fog_tex, fog_sampler, map_uv).r;

    // Dual-layer counter-flowing capillary wave normals for crisp real-water ripples
    let p1 = wp.xz + vec2<f32>(t * 0.36, t * 0.44);
    let p2 = wp.xz * 1.35 + vec2<f32>(-t * 0.24, t * 0.52);
    let eps = 0.065;
    let h0 = wave_height(p1, t) + wave_height(p2, t * 1.15) * 0.55;
    let hx = wave_height(p1 + vec2<f32>(eps, 0.0), t) + wave_height(p2 + vec2<f32>(eps, 0.0), t * 1.15) * 0.55;
    let hz = wave_height(p1 + vec2<f32>(0.0, eps), t) + wave_height(p2 + vec2<f32>(0.0, eps), t * 1.15) * 0.55;
    let n = normalize(vec3<f32>((h0 - hx) * 1.35, 1.0, (h0 - hz) * 1.35));

    let view_dir = normalize(wparams.cam_pos.xyz - wp);
    let sun_dir = normalize(wparams.sun_dir.xyz);

    let ndv = max(dot(n, view_dir), 0.03);
    let fresnel = 0.05 + 0.95 * pow(1.0 - ndv, 3.6);

    // Rich colonial New World river colors: golden-turquoise shallows -> deep emerald-navy channel
    let shallow_col = vec3<f32>(0.18, 0.42, 0.38);
    let mid_col = vec3<f32>(0.06, 0.23, 0.29);
    let deep_col = vec3<f32>(0.025, 0.11, 0.18);
    let water_body = mix(shallow_col, mix(mid_col, deep_col, smoothstep(0.28, 0.78, depth)), smoothstep(0.04, 0.38, depth));

    // Golden-hour sky & sunlit cloud reflection
    let refl_dir = reflect(-view_dir, n);
    let sky_grad = mix(vec3<f32>(0.96, 0.80, 0.56), wparams.sky_color.rgb, clamp(refl_dir.y * 1.35, 0.0, 1.0));

    // Crisp sun glitter sparkles across wave crests
    let half_v = normalize(sun_dir + view_dir);
    let ndh = max(dot(n, half_v), 0.0);
    let spec_sharp = pow(ndh, 180.0) * 4.5;
    let spec_glint = pow(ndh, 36.0) * 0.65;
    let specular = wparams.sun_color.rgb * (spec_sharp + spec_glint);

    // Lacy white shoreline foam + gentle current streaks near rocks & ford
    let shore_band = smoothstep(0.28, 0.02, depth);
    let foam_ripple = sin(depth * 32.0 - t * 3.8 + h0 * 4.2) * 0.5 + 0.5;
    let crest_foam = smoothstep(0.58, 0.92, h0 * 0.5 + 0.5) * 0.22;
    let foam_mask = clamp(shore_band * smoothstep(0.32, 0.72, foam_ripple + d_sample.g * 0.45) + crest_foam, 0.0, 1.0);
    let foam_col = vec3<f32>(0.95, 0.94, 0.90) * (0.72 + 0.28 * max(dot(n, sun_dir), 0.0));

    var col = mix(water_body, sky_grad, clamp(fresnel * 0.72, 0.10, 0.78)) + specular;
    col = mix(col, foam_col, foam_mask * 0.82);

    // Subtle animated caustic brighten in shallow water
    let caustic = smoothstep(0.35, 0.05, depth) * max(0.0, h0) * 0.14;
    col += vec3<f32>(0.35, 0.42, 0.30) * caustic;

    let fogged = mix(vec3<f32>(0.04, 0.06, 0.09), col * vec3<f32>(0.38, 0.42, 0.48), smoothstep(0.04, 0.45, fog_vis));
    col = mix(fogged, col, smoothstep(0.45, 0.92, fog_vis));

    let alpha = clamp(smoothstep(0.012, 0.22, depth) * 0.82 + fresnel * 0.14 + foam_mask * 0.32, 0.0, 0.96);
    return vec4<f32>(col, alpha);
}
