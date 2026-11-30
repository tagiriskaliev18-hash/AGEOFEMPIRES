use bevy::asset::RenderAssetUsages;
use bevy::image::{ImageAddressMode, ImageFilterMode, ImageSampler, ImageSamplerDescriptor};
use bevy::prelude::*;
use bevy::render::mesh::{Indices, PrimitiveTopology};
use bevy::render::render_resource::{AsBindGroup, Extent3d, ShaderRef, ShaderType, TextureDimension, TextureFormat};

use crate::game_data::{TerrainType, MAP_H, MAP_W};
use crate::sim::Simulation;
use crate::terrain::TerrainHandles;

#[derive(Clone, Copy, ShaderType, Debug)]
pub struct WaterUniforms {
    pub sun_dir: Vec4,
    pub sun_color: Vec4,
    pub sky_color: Vec4,
    pub cam_pos: Vec4,
}

#[derive(Asset, TypePath, AsBindGroup, Debug, Clone)]
pub struct WaterMaterial {
    #[uniform(0)]
    pub wparams: WaterUniforms,
    #[texture(1)]
    #[sampler(2)]
    pub depth_tex: Handle<Image>,
    #[texture(3)]
    #[sampler(4)]
    pub fog_tex: Handle<Image>,
}

impl Material for WaterMaterial {
    fn fragment_shader() -> ShaderRef {
        "shaders/water.wgsl".into()
    }
    fn alpha_mode(&self) -> AlphaMode {
        AlphaMode::Blend
    }
}

#[derive(Resource)]
pub struct WaterHandles {
    pub material: Handle<WaterMaterial>,
    pub depth_image: Handle<Image>,
    pub built_map_version: u32,
}

fn build_water_depth_data(sim: &Simulation) -> Vec<u8> {
    let mut data = vec![0u8; MAP_W * MAP_H * 4];
    for z in 0..MAP_H {
        for x in 0..MAP_W {
            let h = sim.heights[Simulation::tile_idx(x, z)];
            let t = sim.terrain[Simulation::tile_idx(x, z)];
            let depth = ((sim.water_level - h) / 0.95).clamp(0.0, 1.0);
            let foam = if t == TerrainType::Ford || (depth > 0.01 && depth < 0.22) { 1.0 } else { 0.0 };
            let o = (z * MAP_W + x) * 4;
            data[o] = (depth * 255.0) as u8;
            data[o + 1] = (foam * 255.0) as u8;
            data[o + 2] = 0;
            data[o + 3] = 255;
        }
    }
    data
}

fn build_water_plane_mesh(y: f32) -> Mesh {
    let w = (MAP_W - 1) as f32;
    let h = (MAP_H - 1) as f32;
    let positions = vec![
        [0.0, y, 0.0],
        [w, y, 0.0],
        [0.0, y, h],
        [w, y, h],
    ];
    let normals = vec![[0.0, 1.0, 0.0]; 4];
    let uvs = vec![[0.0, 0.0], [1.0, 0.0], [0.0, 1.0], [1.0, 1.0]];
    let indices = vec![0, 2, 1, 1, 2, 3];
    let mut mesh = Mesh::new(PrimitiveTopology::TriangleList, RenderAssetUsages::RENDER_WORLD);
    mesh.insert_attribute(Mesh::ATTRIBUTE_POSITION, positions);
    mesh.insert_attribute(Mesh::ATTRIBUTE_NORMAL, normals);
    mesh.insert_attribute(Mesh::ATTRIBUTE_UV_0, uvs);
    mesh.insert_indices(Indices::U32(indices));
    mesh
}

pub fn setup_water(
    mut commands: Commands,
    mut images: ResMut<Assets<Image>>,
    mut meshes: ResMut<Assets<Mesh>>,
    mut water_mats: ResMut<Assets<WaterMaterial>>,
    sim: Res<Simulation>,
    terrain_handles: Res<TerrainHandles>,
) {
    let mut img = Image::new(
        Extent3d { width: MAP_W as u32, height: MAP_H as u32, depth_or_array_layers: 1 },
        TextureDimension::D2,
        build_water_depth_data(&sim),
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
    let depth_img = images.add(img);

    let mat = water_mats.add(WaterMaterial {
        wparams: WaterUniforms {
            sun_dir: Vec4::new(0.55, 0.72, 0.42, 0.0),
            sun_color: Vec4::new(1.35, 1.08, 0.80, sim.water_level),
            sky_color: Vec4::new(0.50, 0.70, 0.92, MAP_W as f32),
            cam_pos: Vec4::new(20.0, 24.0, 72.0, 0.0),
        },
        depth_tex: depth_img.clone(),
        fog_tex: terrain_handles.fog_image.clone(),
    });

    let mesh = meshes.add(build_water_plane_mesh(sim.water_level));
    commands.spawn((
        Mesh3d(mesh),
        MeshMaterial3d(mat.clone()),
        Transform::default(),
    ));

    commands.insert_resource(WaterHandles {
        material: mat,
        depth_image: depth_img,
        built_map_version: sim.map_version,
    });
}

pub fn update_water(
    sim: Res<Simulation>,
    mut water_handles: ResMut<WaterHandles>,
    mut images: ResMut<Assets<Image>>,
    mut water_mats: ResMut<Assets<WaterMaterial>>,
    cam_q: Query<&Transform, With<Camera3d>>,
    time: Res<Time>,
) {
    if let Some(m) = water_mats.get_mut(&water_handles.material) {
        m.wparams.sun_dir.w = time.elapsed_secs();
        if let Ok(cam_tf) = cam_q.single() {
            m.wparams.cam_pos = cam_tf.translation.extend(1.0);
        }
    }
    if water_handles.built_map_version != sim.map_version {
        water_handles.built_map_version = sim.map_version;
        if let Some(img) = images.get_mut(&water_handles.depth_image) {
            img.data = Some(build_water_depth_data(&sim));
        }
    }
}
