use bevy::asset::RenderAssetUsages;
use bevy::image::{ImageAddressMode, ImageFilterMode, ImageSampler, ImageSamplerDescriptor};
use bevy::prelude::*;
use bevy::render::mesh::{Indices, PrimitiveTopology};
use bevy::render::render_resource::{AsBindGroup, Extent3d, ShaderRef, ShaderType, TextureDimension, TextureFormat};

use crate::game_data::{TerrainType, MAP_H, MAP_W};
use crate::sim::Simulation;

#[derive(Clone, Copy, ShaderType, Debug)]
pub struct TerrainUniforms {
    pub sun_dir: Vec4,
    pub sun_color: Vec4,
    pub sky_color: Vec4,
    pub fog_color: Vec4,
}

#[derive(Asset, TypePath, AsBindGroup, Debug, Clone)]
pub struct TerrainMaterial {
    #[uniform(0)]
    pub params: TerrainUniforms,
    #[texture(1)]
    #[sampler(2)]
    pub splat_tex: Handle<Image>,
    #[texture(3)]
    #[sampler(4)]
    pub fog_tex: Handle<Image>,
    #[texture(5)]
    #[sampler(6)]
    pub grass_albedo: Handle<Image>,
    #[texture(7)]
    pub grass_normal: Handle<Image>,
    #[texture(8)]
    pub road_albedo: Handle<Image>,
    #[texture(9)]
    pub road_normal: Handle<Image>,
    #[texture(10)]
    pub sand_albedo: Handle<Image>,
    #[texture(11)]
    pub rock_albedo: Handle<Image>,
    #[texture(12)]
    pub rock_normal: Handle<Image>,
    #[texture(13)]
    pub mud_albedo: Handle<Image>,
}

impl Material for TerrainMaterial {
    fn fragment_shader() -> ShaderRef {
        "shaders/terrain.wgsl".into()
    }
}

#[derive(Resource)]
pub struct TerrainHandles {
    pub entity: Option<Entity>,
    pub material: Handle<TerrainMaterial>,
    pub splat_image: Handle<Image>,
    pub fog_image: Handle<Image>,
    pub built_map_version: u32,
    pub grass_tufts_root: Option<Entity>,
}

#[derive(Component)]
pub struct TerrainMeshMarker;

#[derive(Component)]
pub struct GrassTuftRoot;

fn repeat_sampler_settings(s: &mut bevy::image::ImageLoaderSettings) {
    s.sampler = ImageSampler::Descriptor(ImageSamplerDescriptor {
        address_mode_u: ImageAddressMode::Repeat,
        address_mode_v: ImageAddressMode::Repeat,
        mag_filter: ImageFilterMode::Linear,
        min_filter: ImageFilterMode::Linear,
        mipmap_filter: ImageFilterMode::Linear,
        anisotropy_clamp: 8,
        ..default()
    });
}

fn linear_repeat_settings(s: &mut bevy::image::ImageLoaderSettings) {
    s.is_srgb = false;
    repeat_sampler_settings(s);
}

fn make_dynamic_rgba_image(w: u32, h: u32, data: Vec<u8>) -> Image {
    let mut img = Image::new(
        Extent3d { width: w, height: h, depth_or_array_layers: 1 },
        TextureDimension::D2,
        data,
        TextureFormat::Rgba8Unorm,
        RenderAssetUsages::MAIN_WORLD | RenderAssetUsages::RENDER_WORLD,
    );
    img.sampler = ImageSampler::Descriptor(ImageSamplerDescriptor {
        address_mode_u: ImageAddressMode::ClampToEdge,
        address_mode_v: ImageAddressMode::ClampToEdge,
        mag_filter: ImageFilterMode::Linear,
        min_filter: ImageFilterMode::Linear,
        ..default()
    });
    img
}

pub fn build_splat_data(sim: &Simulation) -> Vec<u8> {
    let mut data = vec![0u8; MAP_W * MAP_H * 4];
    for z in 0..MAP_H {
        for x in 0..MAP_W {
            // Smooth 3x3 box blur on terrain types for lush organic biome transitions!
            let mut r = 0.0f32;
            let mut g = 0.0f32;
            let mut b = 0.0f32;
            let mut a = 0.0f32;
            let mut wsum = 0.0f32;
            for dz in -1isize..=1 {
                for dx in -1isize..=1 {
                    let nx = (x as isize + dx).clamp(0, MAP_W as isize - 1) as usize;
                    let nz = (z as isize + dz).clamp(0, MAP_H as isize - 1) as usize;
                    let w = if dx == 0 && dz == 0 { 2.0 } else { 1.0 };
                    wsum += w;
                    match sim.terrain[Simulation::tile_idx(nx, nz)] {
                        TerrainType::Road | TerrainType::Ford => r += w,
                        TerrainType::Sand => g += w,
                        TerrainType::Hill => b += w,
                        TerrainType::Dirt | TerrainType::Water => a += w,
                        TerrainType::Grass | TerrainType::Meadow => {}
                    }
                }
            }
            let o = (z * MAP_W + x) * 4;
            data[o] = ((r / wsum).clamp(0.0, 1.0) * 255.0) as u8;
            data[o + 1] = ((g / wsum).clamp(0.0, 1.0) * 255.0) as u8;
            data[o + 2] = ((b / wsum).clamp(0.0, 1.0) * 255.0) as u8;
            data[o + 3] = ((a / wsum).clamp(0.0, 1.0) * 255.0) as u8;
        }
    }
    data
}

pub fn build_fog_data(sim: &Simulation) -> Vec<u8> {
    let mut data = vec![0u8; MAP_W * MAP_H * 4];
    for z in 0..MAP_H {
        for x in 0..MAP_W {
            let mut acc = 0.0f32;
            let mut cnt = 0.0f32;
            for dz in -1isize..=1 {
                for dx in -1isize..=1 {
                    let nx = (x as isize + dx).clamp(0, MAP_W as isize - 1) as usize;
                    let nz = (z as isize + dz).clamp(0, MAP_H as isize - 1) as usize;
                    let v = match sim.fog[Simulation::tile_idx(nx, nz)] {
                        2 => 1.0,
                        1 => 0.46,
                        _ => 0.0,
                    };
                    let w = if dx == 0 && dz == 0 { 2.0 } else { 1.0 };
                    acc += v * w;
                    cnt += w;
                }
            }
            let val = ((acc / cnt).clamp(0.0, 1.0) * 255.0) as u8;
            let o = (z * MAP_W + x) * 4;
            data[o] = val;
            data[o + 1] = val;
            data[o + 2] = val;
            data[o + 3] = 255;
        }
    }
    data
}

pub fn build_terrain_mesh(sim: &Simulation) -> Mesh {
    // Subdivided playable valley (0..83) PLUS seamless rolling outer foothills skirt (-42..126)
    // so the camera NEVER sees a flat cut edge of the world!
    let margin = 42.0f32;
    let min_c = -margin;
    let max_c = (MAP_W - 1) as f32 + margin;
    let step = 0.75f32;
    let steps = ((max_c - min_c) / step).ceil() as usize;
    let vx_cnt = steps + 1;
    let vz_cnt = steps + 1;
    let mut positions = Vec::with_capacity(vx_cnt * vz_cnt);
    let mut normals = Vec::with_capacity(vx_cnt * vz_cnt);
    let mut uvs = Vec::with_capacity(vx_cnt * vz_cnt);

    let sample_ext = |x: f32, z: f32| -> f32 {
        let base_h = sim.sample_height(x, z);
        let ox = (0.0 - x).max(x - (MAP_W - 1) as f32).max(0.0);
        let oz = (0.0 - z).max(z - (MAP_H - 1) as f32).max(0.0);
        let out_d = (ox * ox + oz * oz).sqrt();
        if out_d <= 0.001 {
            base_h
        } else {
            let hills = ((x * 0.065).sin() * (z * 0.055).cos() * 2.4 + (x * 0.12 + 1.1).cos() * 1.1).max(-0.5);
            base_h + (out_d * 0.16).min(7.5) + hills * (out_d / 18.0).min(1.0)
        }
    };

    for iz in 0..vz_cnt {
        for ix in 0..vx_cnt {
            let x = min_c + ix as f32 * step;
            let z = min_c + iz as f32 * step;
            let y = sample_ext(x, z);
            positions.push([x, y, z]);
            let hx = sample_ext(x + 0.45, z) - sample_ext(x - 0.45, z);
            let hz = sample_ext(x, z + 0.45) - sample_ext(x, z - 0.45);
            let n = Vec3::new(-hx, 0.90, -hz).normalize();
            normals.push([n.x, n.y, n.z]);
            uvs.push([x / MAP_W as f32, z / MAP_H as f32]);
        }
    }

    let mut indices = Vec::with_capacity(steps * steps * 6);
    for iz in 0..steps {
        for ix in 0..steps {
            let a = (iz * vx_cnt + ix) as u32;
            let b = a + 1;
            let c = a + vx_cnt as u32;
            let d = c + 1;
            indices.extend_from_slice(&[a, c, b, b, c, d]);
        }
    }

    let mut mesh = Mesh::new(PrimitiveTopology::TriangleList, RenderAssetUsages::RENDER_WORLD);
    mesh.insert_attribute(Mesh::ATTRIBUTE_POSITION, positions);
    mesh.insert_attribute(Mesh::ATTRIBUTE_NORMAL, normals);
    mesh.insert_attribute(Mesh::ATTRIBUTE_UV_0, uvs);
    mesh.insert_indices(Indices::U32(indices));
    mesh
}

/// Empty placeholder — replaced spiky procedural triangles with real Poly Haven photogrammetry grass clumps & ferns!
pub fn build_meadow_grass_mesh(_sim: &Simulation) -> Mesh {
    let mut mesh = Mesh::new(PrimitiveTopology::TriangleList, RenderAssetUsages::RENDER_WORLD);
    mesh.insert_attribute(Mesh::ATTRIBUTE_POSITION, Vec::<[f32; 3]>::new());
    mesh.insert_attribute(Mesh::ATTRIBUTE_NORMAL, Vec::<[f32; 3]>::new());
    mesh.insert_indices(Indices::U32(Vec::new()));
    mesh
}

pub fn setup_terrain(
    mut commands: Commands,
    asset_server: Res<AssetServer>,
    mut images: ResMut<Assets<Image>>,
    mut meshes: ResMut<Assets<Mesh>>,
    mut terrain_mats: ResMut<Assets<TerrainMaterial>>,
    mut std_mats: ResMut<Assets<StandardMaterial>>,
    sim: Res<Simulation>,
) {
    let splat_img = images.add(make_dynamic_rgba_image(MAP_W as u32, MAP_H as u32, build_splat_data(&sim)));
    let fog_img = images.add(make_dynamic_rgba_image(MAP_W as u32, MAP_H as u32, build_fog_data(&sim)));

    let grass_albedo = asset_server.load_with_settings("textures/terrain/grass_albedo.jpg", repeat_sampler_settings);
    let grass_normal = asset_server.load_with_settings("textures/terrain/grass_normal.png", linear_repeat_settings);
    let road_albedo = asset_server.load_with_settings("textures/terrain/road_albedo.jpg", repeat_sampler_settings);
    let road_normal = asset_server.load_with_settings("textures/terrain/road_normal.png", linear_repeat_settings);
    let sand_albedo = asset_server.load_with_settings("textures/terrain/sand_albedo.jpg", repeat_sampler_settings);
    let rock_albedo = asset_server.load_with_settings("textures/terrain/rock_albedo.jpg", repeat_sampler_settings);
    let rock_normal = asset_server.load_with_settings("textures/terrain/rock_normal.png", linear_repeat_settings);
    let mud_albedo = asset_server.load_with_settings("textures/terrain/mud_albedo.jpg", repeat_sampler_settings);

    let mat = terrain_mats.add(TerrainMaterial {
        params: TerrainUniforms {
            sun_dir: Vec4::new(0.55, 0.72, 0.42, 0.0),
            sun_color: Vec4::new(1.18, 0.98, 0.76, 1.0),
            sky_color: Vec4::new(0.46, 0.62, 0.84, MAP_W as f32),
            fog_color: Vec4::new(0.82, 0.76, 0.66, 0.0),
        },
        splat_tex: splat_img.clone(),
        fog_tex: fog_img.clone(),
        grass_albedo,
        grass_normal,
        road_albedo,
        road_normal,
        sand_albedo,
        rock_albedo,
        rock_normal,
        mud_albedo,
    });

    let mesh = meshes.add(build_terrain_mesh(&sim));
    let entity = commands
        .spawn((
            Mesh3d(mesh),
            MeshMaterial3d(mat.clone()),
            Transform::default(),
            TerrainMeshMarker,
        ))
        .id();

    let grass_mesh = meshes.add(build_meadow_grass_mesh(&sim));
    let grass_mat = std_mats.add(StandardMaterial {
        base_color: Color::WHITE,
        perceptual_roughness: 0.78,
        cull_mode: None,
        ..default()
    });
    let grass_root = commands
        .spawn((
            Mesh3d(grass_mesh),
            MeshMaterial3d(grass_mat),
            Transform::default(),
            GrassTuftRoot,
        ))
        .id();

    commands.insert_resource(TerrainHandles {
        entity: Some(entity),
        material: mat,
        splat_image: splat_img,
        fog_image: fog_img,
        built_map_version: sim.map_version,
        grass_tufts_root: Some(grass_root),
    });
}

pub fn update_terrain_and_fog(
    mut commands: Commands,
    mut sim: ResMut<Simulation>,
    mut handles: ResMut<TerrainHandles>,
    mut images: ResMut<Assets<Image>>,
    mut meshes: ResMut<Assets<Mesh>>,
    mut std_mats: ResMut<Assets<StandardMaterial>>,
    mut terrain_mats: ResMut<Assets<TerrainMaterial>>,
    time: Res<Time>,
) {
    if let Some(m) = terrain_mats.get_mut(&handles.material) {
        m.params.sun_dir.w = time.elapsed_secs();
    }

    if handles.built_map_version != sim.map_version {
        handles.built_map_version = sim.map_version;
        if let Some(e) = handles.entity.take() {
            commands.entity(e).despawn();
        }
        if let Some(g) = handles.grass_tufts_root.take() {
            commands.entity(g).despawn();
        }
        if let Some(img) = images.get_mut(&handles.splat_image) {
            img.data = Some(build_splat_data(&sim));
        }
        let mesh = meshes.add(build_terrain_mesh(&sim));
        let ent = commands
            .spawn((
                Mesh3d(mesh),
                MeshMaterial3d(handles.material.clone()),
                Transform::default(),
                TerrainMeshMarker,
            ))
            .id();
        handles.entity = Some(ent);

        let grass_mesh = meshes.add(build_meadow_grass_mesh(&sim));
        let grass_mat = std_mats.add(StandardMaterial {
            base_color: Color::WHITE,
            perceptual_roughness: 0.78,
            cull_mode: None,
            ..default()
        });
        let grass_root = commands
            .spawn((
                Mesh3d(grass_mesh),
                MeshMaterial3d(grass_mat),
                Transform::default(),
                GrassTuftRoot,
            ))
            .id();
        handles.grass_tufts_root = Some(grass_root);
    }

    if sim.fog_dirty {
        sim.fog_dirty = false;
        if let Some(img) = images.get_mut(&handles.fog_image) {
            img.data = Some(build_fog_data(&sim));
        }
    }
}
