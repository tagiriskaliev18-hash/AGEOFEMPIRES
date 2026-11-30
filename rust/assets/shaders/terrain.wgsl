// ============================================================================
// Age of Empires III: Remastered (Rust) — 5-Layer PBR Terrain + Fog-of-War WGSL
// Real CC0 Poly Haven Grass / Mud / Sand / Cobblestone / Rock PBR maps with
// lush New World golden-hour meadow grading, wet riverbanks & GPU Fog of War.
// ============================================================================
#import bevy_pbr::forward_io::VertexOutput

struct TerrainUniforms {
    sun_dir: vec4<f32>,
    sun_color: vec4<f32>,
    sky_color: vec4<f32>,
    fog_color: vec4<f32>,
};

@group(2) @binding(0) var<uniform> params: TerrainUniforms;
@group(2) @binding(1) var splat_tex: texture_2d<f32>;
@group(2) @binding(2) var splat_sampler: sampler;
@group(2) @binding(3) var fog_tex: texture_2d<f32>;
@group(2) @binding(4) var fog_sampler: sampler;

@group(2) @binding(5) var grass_albedo: texture_2d<f32>;
@group(2) @binding(6) var grass_sampler: sampler;
@group(2) @binding(7) var grass_normal: texture_2d<f32>;
@group(2) @binding(8) var road_albedo: texture_2d<f32>;
@group(2) @binding(9) var road_normal: texture_2d<f32>;
@group(2) @binding(10) var sand_albedo: texture_2d<f32>;
@group(2) @binding(11) var rock_albedo: texture_2d<f32>;
@group(2) @binding(12) var rock_normal: texture_2d<f32>;
@group(2) @binding(13) var mud_albedo: texture_2d<f32>;

fn hash21(p: vec2<f32>) -> f32 {
    let p3 = fract(vec3<f32>(p.x, p.y, p.x) * 0.1031);
    let d = dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * d);
}

fn value_noise(p: vec2<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash21(i + vec2<f32>(0.0, 0.0)), hash21(i + vec2<f32>(1.0, 0.0)), u.x),
        mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), u.x),
        u.y
    );
}

@fragment
fn fragment(in: VertexOutput) -> @location(0) vec4<f32> {
    let world_pos = in.world_position.xyz;
    let map_size = params.sky_color.w;
    let in_bounds_uv = world_pos.xz / map_size;
    let map_uv = clamp(in_bounds_uv, vec2<f32>(0.004), vec2<f32>(0.996));

    let splat = textureSample(splat_tex, splat_sampler, map_uv);
    let fog_vis = textureSample(fog_tex, fog_sampler, map_uv).r;

    // Multi-scale organic macro variation (sunlit clover meadows + rich emerald valleys)
    let uv_base = world_pos.xz * 0.22;
    let uv_macro = world_pos.xz * 0.055;
    let m1 = value_noise(world_pos.xz * 0.13);
    let m2 = value_noise(world_pos.xz * 0.042 + vec2<f32>(4.2, 1.9));
    let macro_var = clamp(m1 * 0.55 + m2 * 0.45, 0.0, 1.0);

    // Lush sunlit New World meadow grass (boosting rich green/warm-gold over raw rocky soil)
    let g_raw_a = textureSample(grass_albedo, grass_sampler, uv_base).rgb;
    let g_raw_b = textureSample(grass_albedo, grass_sampler, uv_macro * 1.43 + vec2<f32>(0.37, 0.71)).rgb;
    let g_tex = mix(g_raw_a, g_raw_b, 0.42);
    let g_luma = dot(g_tex, vec3<f32>(0.299, 0.587, 0.114));
    let meadow_tint = mix(vec3<f32>(0.28, 0.44, 0.16), vec3<f32>(0.50, 0.56, 0.22), macro_var);
    let g_col = mix(g_tex * vec3<f32>(0.82, 1.12, 0.58), meadow_tint * (0.65 + g_luma * 1.15), 0.55);

    let r_col = textureSample(road_albedo, grass_sampler, world_pos.xz * 0.36).rgb * vec3<f32>(0.92, 0.85, 0.74);
    let s_col = textureSample(sand_albedo, grass_sampler, world_pos.xz * 0.26).rgb * vec3<f32>(0.96, 0.88, 0.72);
    let rk_col = textureSample(rock_albedo, grass_sampler, world_pos.xz * 0.20).rgb * vec3<f32>(0.76, 0.73, 0.69);
    let m_col = textureSample(mud_albedo, grass_sampler, world_pos.xz * 0.24).rgb * vec3<f32>(0.68, 0.62, 0.50);

    let gn = textureSample(grass_normal, grass_sampler, uv_base).rgb * 2.0 - 1.0;
    let rn = textureSample(road_normal, grass_sampler, world_pos.xz * 0.36).rgb * 2.0 - 1.0;
    let rkn = textureSample(rock_normal, grass_sampler, world_pos.xz * 0.20).rgb * 2.0 - 1.0;

    let geom_n = normalize(in.world_normal);
    let slope = clamp((1.0 - geom_n.y) * 3.6, 0.0, 1.0);

    let outside = max(
        max(-in_bounds_uv.x, in_bounds_uv.x - 1.0),
        max(-in_bounds_uv.y, in_bounds_uv.y - 1.0)
    );
    let is_skirt = smoothstep(0.0, 0.08, outside);

    let w_road = splat.r * (1.0 - is_skirt);
    let w_sand = splat.g * (1.0 - is_skirt);
    let w_rock = clamp(splat.b + slope * 0.90, 0.0, 1.0);
    let w_mud = splat.a * (1.0 - is_skirt);
    let w_sum_other = w_road + w_sand + w_rock + w_mud;
    let w_grass = max(0.0, 1.0 - w_sum_other);
    let inv_total = 1.0 / max(w_grass + w_sum_other, 0.001);

    let albedo = (g_col * w_grass + r_col * w_road + s_col * w_sand + rk_col * w_rock + m_col * w_mud) * inv_total;
    let detail_n = (gn * (w_grass + w_sand + w_mud) + rn * w_road + rkn * w_rock) * inv_total;
    let n = normalize(geom_n + vec3<f32>(detail_n.x * 0.62, 0.0, detail_n.y * 0.62));

    // Wet shoreline darkening & specular sheen along riverbanks
    let wetness = smoothstep(0.24, -0.02, world_pos.y);
    let wet_albedo = albedo * mix(1.0, 0.56, wetness);
    let rough = mix(0.88, 0.22, wetness * 0.85) - w_road * 0.10;

    // Golden-hour key sunlight + cool sky hemisphere fill
    let sun_dir = normalize(params.sun_dir.xyz);
    let ndl = max(dot(n, sun_dir), 0.0);
    let hemi = mix(vec3<f32>(0.18, 0.20, 0.14), params.sky_color.rgb, n.y * 0.5 + 0.5);
    let view_dir = normalize(vec3<f32>(world_pos.x, world_pos.y + 18.0, world_pos.z + 18.0) - world_pos);
    let half_v = normalize(sun_dir + view_dir);
    let spec_pow = mix(14.0, 110.0, 1.0 - clamp(rough, 0.08, 0.95));
    let spec = pow(max(dot(n, half_v), 0.0), spec_pow) * mix(0.02, 0.34, wetness + w_road * 0.18);

    let ao = mix(0.74, 1.0, smoothstep(-0.7, 0.65, world_pos.y));
    var color = wet_albedo * (hemi * 0.52 + params.sun_color.rgb * ndl * 0.96) * ao
        + params.sun_color.rgb * spec;

    // Smooth GPU Fog of War inside playable valley
    let fog_effective = mix(fog_vis, 0.85, is_skirt);
    let explored_tint = mix(vec3<f32>(0.05, 0.06, 0.075), color * vec3<f32>(0.42, 0.42, 0.46), smoothstep(0.04, 0.45, fog_effective));
    color = mix(explored_tint, color, smoothstep(0.45, 0.92, fog_effective));

    // Seamless golden-hour atmospheric distance fog across outer foothills into sky!
    let dist_from_center = length(world_pos.xz - vec2<f32>(map_size * 0.5)) / (map_size * 0.5);
    let horizon_fog = smoothstep(0.95, 2.05, dist_from_center);
    color = mix(color, params.fog_color.rgb, horizon_fog * 0.92);

    return vec4<f32>(color, 1.0);
}
