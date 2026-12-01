export type CivId = 'oda' | 'takeda' | 'tokugawa' | 'iga' | 'uesugi';

export type Age = 1 | 2 | 3 | 4;

export type TeamId = 0 | 1; // 0 = Player, 1 = AI

export type GameMode = 'skirmish' | 'training';

export type ResourceKind = 'wood' | 'food' | 'gold' | 'stone';

export interface Resources {
  wood: number;
  food: number;
  gold: number;
  stone: number;
}

export type VillagerTool = 'axe' | 'pick' | 'hoe' | 'hammer' | 'knife' | 'basket';

export type BrushPowerId = 'bloom' | 'thunder' | 'gale';

export type UnitKind =
  | 'villager'
  | 'ashigaru'
  | 'samurai'
  | 'yumi'
  | 'cavalry'
  | 'shinobi'
  | 'sohei'
  | 'teppo'
  | 'daimyo'
  | 'ozutsu'
  | 'oda_tanegashima'
  | 'takeda_akazonae'
  | 'tokugawa_hatamoto'
  | 'iga_jonin'
  | 'uesugi_yamabushi'
  | 'hero_onijutsu'
  | 'terracotta_warrior';

export type BuildingKind =
  | 'town_center'
  | 'house'
  | 'mill'
  | 'lumber_camp'
  | 'mining_camp'
  | 'farm'
  | 'dojo'
  | 'archery'
  | 'stable'
  | 'forge'
  | 'shrine'
  | 'market'
  | 'watch_tower'
  | 'wall'
  | 'castle'
  | 'hero_altar';

export type BuildingModelKey =
  | 'tc'
  | 'house'
  | 'mill'
  | 'lumber'
  | 'mining'
  | 'farm'
  | 'dojo'
  | 'archery'
  | 'stable'
  | 'forge'
  | 'shrine'
  | 'market'
  | 'tower'
  | 'wall'
  | 'castle'
  | 'hero_altar';

export type NatureKind =
  | 'tree_sakura'
  | 'tree_bamboo'
  | 'tree_maple'
  | 'tree_pine'
  | 'gold_mine'
  | 'stone_mine'
  | 'berry_bush'
  | 'deer'
  | 'fox'
  | 'amaterasu_wolf'
  | 'oni'
  | 'tengu'
  | 'kitsune'
  | 'kappa';

export type MythGuardianKind = 'oni' | 'tengu' | 'kitsune' | 'kappa';

export type TreasureKind =
  | 'chest_koban'
  | 'sacred_sakura_reliquary'
  | 'shogun_armory'
  | 'kami_talisman'
  | 'jade_pagoda';

export interface TreasureEntity {
  id: number;
  kind: TreasureKind;
  name: string;
  kanji: string;
  description: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
  radius: number;
  guardianIds: number[];
  claimed: boolean;
  claimedBy: TeamId | null;
  rewardResources: Resources;
  rewardSpirit?: number;
  rewardUnit?: UnitKind;
  rewardUnitCount?: number;
}

export type UnitAnimState =
  | 'Idle'
  | 'Walk'
  | 'Run'
  | 'Attack'
  | 'Attack2'
  | 'Chop'
  | 'Mine'
  | 'Farm'
  | 'Forage'
  | 'Butcher'
  | 'Build'
  | 'Carry'
  | 'CastSlam'
  | 'CastSummon'
  | 'CastDevour'
  | 'Death';

export type UnitStance = 'aggressive' | 'defensive' | 'stand_ground';

export type FormationKind = 'line' | 'box' | 'staggered';

export type UnitArmorClass =
  | 'infantry'
  | 'cavalry'
  | 'archer'
  | 'siege'
  | 'villager'
  | 'hero'
  | 'monk'
  | 'gunpowder';

export type BonusTarget = UnitArmorClass | 'building' | 'ashigaru';

export type DamageType = 'melee' | 'pierce' | 'siege' | 'gunpowder' | 'spirit';

export type ProjectileKind =
  | 'arrow'
  | 'shuriken'
  | 'boulder'
  | 'musket_ball'
  | 'spirit_bolt'
  | 'oni_magma_rock'
  | 'tengu_wind_blade'
  | 'tengu_cyclone'
  | 'kitsune_foxfire'
  | 'kitsune_curse_orb'
  | 'kappa_water_orb';

export type TechId =
  | 'straw_sandals'
  | 'tc_village_watch'
  | 'tc_clan_banner'
  | 'tc_imperial_edict'
  | 'house_hearth'
  | 'house_tatami'
  | 'house_tile_roof'
  | 'house_clan_quarter'
  | 'mill_irrigation'
  | 'mill_terrace_paddy'
  | 'mill_waterwheel'
  | 'mill_imperial_granary'
  | 'lumber_iron_hatchet'
  | 'bamboo_forestry'
  | 'lumber_sawmill'
  | 'lumber_cedar_guild'
  | 'mining_iron_picks'
  | 'mining_gold_sluice'
  | 'mining_quarry_chisels'
  | 'mining_deep_shafts'
  | 'farm_seed_selection'
  | 'farm_fertilizer'
  | 'farm_double_crop'
  | 'farm_golden_harvest'
  | 'dojo_yari_drills'
  | 'dojo_kendo_stance'
  | 'bushido'
  | 'ninja_arts'
  | 'dojo_master_swordsmen'
  | 'archery_bamboo_fletching'
  | 'archery_fire_arrows'
  | 'teppo_drills'
  | 'takeda_steeds'
  | 'stable_barding'
  | 'stable_shock_charge'
  | 'tamahagane'
  | 'oyoroi_armor'
  | 'yumi_archery'
  | 'forge_folded_steel'
  | 'forge_tosei_gusoku'
  | 'shrine_purification'
  | 'shinto_blessing'
  | 'shrine_celestial_grace'
  | 'market_caravans'
  | 'market_za_guilds'
  | 'market_shogun_mint'
  | 'tower_watchfire'
  | 'tower_stone_base'
  | 'tower_matchlock_posts'
  | 'wall_plaster_coat'
  | 'wall_fortified_ishigaki'
  | 'wall_shogun_bastion'
  | 'stone_base'
  | 'castle_archers'
  | 'castle_siege_engineers';

export type AgeTechId = 'age_heian' | 'age_kamakura' | 'age_sengoku';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type UnitOrderKind =
  | 'idle'
  | 'move'
  | 'attack_move'
  | 'gather'
  | 'return_resource'
  | 'build'
  | 'repair'
  | 'attack_unit'
  | 'attack_building'
  | 'attack_animal'
  | 'garrison'
  | 'patrol';

export interface UnitOrder {
  kind: UnitOrderKind;
  targetPos?: Vec2;
  targetId?: number;
  patrolStart?: Vec2;
  patrolEnd?: Vec2;
  patrolForward?: boolean;
}

export interface UnitEntity {
  id: number;
  kind: UnitKind;
  team: TeamId;
  civ: CivId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  rotation: number; // yaw in radians
  hp: number;
  maxHp: number;
  radius: number;
  stance: UnitStance;
  formation: FormationKind;
  animState: UnitAnimState;
  animTime: number;
  order: UnitOrder;
  waypoints: Vec2[];
  attackCooldown: number;
  attackSeq: number;
  hitFlashTimer: number;
  gatherTool: VillagerTool | null;
  idleVariant: number;
  pendingAttackTimer?: number;
  pendingAttackTargetId?: number | null;
  pendingAttackTargetType?: 'unit' | 'building' | 'animal' | null;
  buffTimer?: number;
  stunTimer?: number;
  slowTimer?: number;
  burnTimer?: number;
  burnTickTimer?: number;
  grappledByAnimalId?: number | null;
  knockVx?: number;
  knockVz?: number;
  chargeTimer?: number;
  isCharged?: boolean;
  comboCount?: number;
  smokeDashCooldown?: number;
  warCryCooldown?: number;
  /** Shinobi / Iga Jonin shadow stealth invisibility timer & cooldown (seconds) */
  stealthTimer?: number;
  stealthCooldown?: number;
  /** Summoned unit temporary lifetime (e.g. Terracotta Warriors); crumbles when reaching 0 */
  summonTimer?: number;
  summonMaxTimer?: number;
  carryKind: ResourceKind | null;
  carryAmount: number;
  gatherTimer: number;
  lastGatherNodeId: number | null;
  garrisonedInId: number | null;
  selected: boolean;
  controlGroup: number | null;
  deathTimer: number;
  /** Dota 2-style Hero progression & skill fields (populated on Altar Heroes like hero_onijutsu) */
  heroLevel?: number;
  heroXp?: number;
  heroXpNext?: number;
  heroMana?: number;
  heroMaxMana?: number;
  heroPrimaryAttr?: 'fire' | 'steel' | 'spirit';
  heroAttrFire?: number;
  heroAttrSteel?: number;
  heroAttrSpirit?: number;
  /** Cooldown timers (seconds) for Hero Dota-style active skills [Skill 1, Skill 2, Skill 3] */
  heroSkillCooldowns?: [number, number, number];
  /** Active skill cast animation override timer & state */
  heroCastAnimTimer?: number;
  heroCastAnimState?: 'CastSlam' | 'CastSummon' | 'CastDevour' | null;
  /** Pending Devour target unit ID when hero chases a warrior to consume them */
  devourTargetUnitId?: number | null;
}

export interface LavaFissureEntity {
  id: number;
  team: TeamId;
  sourceUnitId: number;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  width: number;
  life: number;
  maxLife: number;
  dps: number;
  tickTimer: number;
}

export interface ProductionQueueItem {
  kind: 'unit' | 'tech' | 'age';
  id: UnitKind | TechId | AgeTechId;
  progress: number;
  totalTime: number;
}

export interface BuildingEntity {
  id: number;
  kind: BuildingKind;
  team: TeamId;
  civ: CivId;
  x: number;
  y: number;
  z: number;
  rotation: number;
  hp: number;
  maxHp: number;
  radius: number;
  isConstructed: boolean;
  buildProgress: number; // 0..1
  queue: ProductionQueueItem[];
  rallyPoint: Vec2 | null;
  garrisonedUnitIds: number[];
  attackCooldown: number;
  targetEntityId: number | null;
  selected: boolean;
  controlGroup: number | null;
  /** Remaining food for rice paddies / farms */
  foodRemaining?: number;
}

export interface ResourceNode {
  id: number;
  kind: Extract<
    NatureKind,
    'tree_sakura' | 'tree_bamboo' | 'tree_maple' | 'tree_pine' | 'gold_mine' | 'stone_mine' | 'berry_bush'
  >;
  resourceKind: ResourceKind;
  x: number;
  y: number;
  z: number;
  rotation: number;
  scale: number;
  amount: number;
  maxAmount: number;
  radius: number;
  depleted: boolean;
  /** Visual fall progress 0..1 when tree is chopped down */
  fallProgress: number;
}

export interface AnimalEntity {
  id: number;
  kind: Extract<NatureKind, 'deer' | 'fox' | 'amaterasu_wolf' | 'oni' | 'tengu' | 'kitsune' | 'kappa'>;
  team: TeamId | null; // null = wild/gaia
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  rotation: number;
  hp: number;
  maxHp: number;
  foodRemaining: number;
  radius: number;
  isHostile: boolean;
  isSacred?: boolean;
  isMythic?: boolean;
  treasureId?: number;
  attackDamage?: number;
  attackRange?: number;
  hitFlashTimer?: number;
  animState: 'Idle' | 'Walk' | 'Run' | 'Attack' | 'Death';
  attackCooldown: number;
  specialCooldown?: number;
  attackCounter?: number;
  grappleTargetId?: number | null;
  grappleTimer?: number;
  grappleTickTimer?: number;
  homePos: Vec2;
  targetPos: Vec2 | null;
  targetUnitId: number | null;
  dead: boolean;
}

export interface ProjectileEntity {
  id: number;
  kind: ProjectileKind;
  team: TeamId;
  damage: number;
  damageType: DamageType;
  bonusVsBuilding: number;
  splashRadius: number;
  startPos: Vec3;
  pos: Vec3;
  targetPos: Vec3;
  targetId: number | null;
  targetType: 'unit' | 'building' | 'animal' | 'ground';
  speed: number;
  arcHeight: number;
  progress: number; // 0..1
  hit: boolean;
  isFlaming?: boolean;
  /** Signed lateral curve offset (meters) for Kitsunebi curving foxfire orbs */
  curveOffset?: number;
  /** Origin animal ID when fired by a neutral/mythic yokai */
  sourceAnimalId?: number;
  /** Optional status effects & knockback applied on impact */
  effectSlow?: number;
  effectBurn?: number;
  effectStun?: number;
  knockbackForce?: number;
}

export type SimEventType =
  | 'arrow_fired'
  | 'fire_arrow_fired'
  | 'musket_fired'
  | 'shuriken_fired'
  | 'ozutsu_fired'
  | 'melee_hit'
  | 'projectile_hit'
  | 'iaido_crit'
  | 'charge_impact'
  | 'parry_clash'
  | 'smoke_dash'
  | 'war_cry'
  | 'heal_pulse'
  | 'wood_chop'
  | 'tree_fell'
  | 'mine_hit'
  | 'farm_gather'
  | 'forage_gather'
  | 'butcher_gather'
  | 'build_hammer'
  | 'building_complete'
  | 'building_destroyed'
  | 'unit_trained'
  | 'unit_died'
  | 'age_up'
  | 'tech_researched'
  | 'under_attack'
  | 'resource_dropoff'
  | 'brush_bloom'
  | 'brush_thunder'
  | 'brush_gale'
  | 'amaterasu_blessing'
  | 'treasure_claimed'
  | 'yokai_oni_slam'
  | 'yokai_tengu_gale'
  | 'yokai_kitsune_fire'
  | 'yokai_kappa_grab'
  | 'yokai_kappa_bite'
  | 'hero_summoned'
  | 'hero_level_up'
  | 'hero_lava_fissure'
  | 'hero_terracotta_horde'
  | 'hero_devour'
  | 'shinobi_stealth';

export interface SimEvent {
  type: SimEventType;
  team: TeamId;
  pos: Vec3;
  entityId?: number;
  detail?: string;
}

export interface PlayerState {
  team: TeamId;
  civ: CivId;
  name: string;
  age: Age;
  ageUpInProgress: Age | null;
  resources: Resources;
  spirit: number;
  maxSpirit: number;
  brushCooldowns: Record<BrushPowerId, number>;
  population: number;
  popCap: number;
  maxPopCap: number;
  researchedTechs: TechId[];
  techsInProgress: TechId[];
  /** Preserved Dota 2-style Hero progression for Altar resurrection */
  heroSavedKind?: UnitKind | null;
  heroSavedLevel?: number;
  heroSavedXp?: number;
  stats: {
    unitsTrained: number;
    unitsLost: number;
    enemiesKilled: number;
    buildingsBuilt: number;
    buildingsRazed: number;
    resourcesGathered: Resources;
  };
  defeated: boolean;
}

export type MapSizePreset = 'small' | 'medium' | 'large';
export type DifficultyLevel = 'easy' | 'normal' | 'hard';

export interface GameConfig {
  mode?: GameMode;
  playerCiv: CivId;
  aiCiv: CivId;
  mapSize: MapSizePreset;
  difficulty: DifficultyLevel;
  startingAge: Age;
  startingResources: Resources;
  populationLimit: number;
  seed: number;
  revealMap: boolean;
}

export type FogState = 0 | 1 | 2; // 0 = unexplored, 1 = explored/shroud, 2 = visible

export interface SimSnapshot {
  tick: number;
  elapsedSeconds: number;
  paused: boolean;
  gameSpeed: number;
  winner: TeamId | null;
  players: Record<TeamId, PlayerState>;
  units: UnitEntity[];
  buildings: BuildingEntity[];
  resources: ResourceNode[];
  animals: AnimalEntity[];
  treasures: TreasureEntity[];
  projectiles: ProjectileEntity[];
  lavaFissures: LavaFissureEntity[];
  events: SimEvent[];
}
