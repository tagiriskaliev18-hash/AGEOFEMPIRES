export type CivId = 'oda' | 'takeda' | 'tokugawa' | 'iga' | 'uesugi';

export type Age = 1 | 2 | 3 | 4;

export type PlayableTeamId = 0 | 1 | 2 | 3 | 4;

/** 0..4 = Playable Clans (2-5 players), 5 = Edoia Pacifists (Sunmo Shield), 6 = Shumon Nomads & Bandits, 7 = Quest Samurai & Wife, 8 = Peaceful Valley Peasants */
export type TeamId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type PlayerCount = 2 | 3 | 4 | 5;

export const NEUTRAL_TEAM_EDOIA: TeamId = 5;
export const NEUTRAL_TEAM_SHUMON: TeamId = 6;
export const NEUTRAL_TEAM_QUEST: TeamId = 7;
export const NEUTRAL_TEAM_PEASANTS: TeamId = 8;

export function isPlayableTeam(team: TeamId): team is PlayableTeamId {
  return team >= 0 && team <= 4;
}

export type GameMode = 'skirmish' | 'training';

export type ResourceKind = 'wood' | 'food' | 'gold' | 'stone';

export interface Resources {
  wood: number;
  food: number;
  gold: number;
  stone: number;
}

export type VillagerTool = 'axe' | 'pick' | 'hoe' | 'hammer' | 'knife' | 'basket' | 'spear';

export type BrushPowerId = 'bloom' | 'thunder' | 'gale' | 'sunrise';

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
  | 'hero_dzumamoto'
  | 'hero_shiro'
  | 'demon_akuryo'
  | 'demon_jorogumo'
  | 'demon_ondeko'
  | 'demon_suuiba'
  | 'kansai_dragon'
  | 'terracotta_warrior'
  | 'quest_samurai'
  | 'quest_wife'
  | 'bandit_raider'
  | 'edoia_villager'
  | 'shumon_rider'
  | 'peaceful_peasant';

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
  | 'gate'
  | 'castle'
  | 'hero_altar'
  | 'demon_barracks';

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
  | 'gate'
  | 'castle'
  | 'hero_altar'
  | 'demon_barracks';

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
  | 'Fly'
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
  | 'Emerge'
  | 'Statue'
  | 'Awaken'
  | 'Transform'
  | 'Eat'
  | 'DanceSpin'
  | 'Leap'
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
  | 'gunpowder'
  | 'demon';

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
  | 'kappa_water_orb'
  | 'solar_orb'
  | 'dragon_fireball'
  | 'shiro_arrow'
  | 'hunting_spear';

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
  | 'castle_siege_engineers'
  | 'hero_vitality_1'
  | 'hero_mastery_1'
  | 'hero_ascension_2';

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

export interface RallyTarget {
  x: number;
  z: number;
  kind?: 'move' | 'attack_move' | 'gather' | 'work_farm' | 'build' | 'repair' | 'hunt' | 'garrison';
  targetId?: number;
  resourceKind?: ResourceKind;
}

export interface UnitOrder {
  kind: UnitOrderKind;
  targetPos?: Vec2;
  targetId?: number;
  patrolStart?: Vec2;
  patrolEnd?: Vec2;
  patrolForward?: boolean;
  isManualTarget?: boolean;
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
  orderQueue?: UnitOrder[];
  waypoints: Vec2[];
  leashOrigin?: Vec2;
  replanCooldown?: number;
  formationSpeedCap?: number;
  assignedSlotTargetId?: number | null;
  assignedSlotAngle?: number;
  assignedSlotTimer?: number;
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
  /** Cinematic rising-out-of-the-ground phases (Terracotta Horde [2] & Demonic Legion [4]) */
  emergeTimer?: number;
  emergeMaxTimer?: number;
  awakenDelay?: number;
  awakenTimer?: number;
  eyesAwakened?: boolean;
  /** Delayed ground-impact trigger for Hero Summon (spawns statues on exact Kanabo ground-pound frame!) */
  pendingSummonTimer?: number;
  /** Dzumamoto Skill 1: Orbs of Harmony mass regeneration buff (seconds) */
  regenOrbTimer?: number;
  regenOrbTickTimer?: number;
  /** Dzumamoto Skill 2: Solar Transcendence full invulnerability buff (seconds) */
  invulnerableTimer?: number;
  /** Dzumamoto Skill 2 active aura emitter on Dzumamoto himself (shows protective 5s golden radius dome) */
  transcendenceTimer?: number;
  /** Dzumamoto Skill 3: Eclipse Curse debuff reducing attack damage (-38%) and move speed */
  curseTimer?: number;
  /** Dzumamoto Ultimate 4: Solar Zenith +40% attack speed & +40% attack damage buff (8s) */
  solarBuffTimer?: number;
  /** Onijutsu Ultimate 4: Demonic resurrected copy of a fallen warrior (crimson model + horns + fire aura + fire immunity) */
  isDemonCopy?: boolean;
  /** Full immunity/resistance to fire DoT, lava fissures, and demon fire auras */
  fireImmune?: boolean;
  /** Internal tick timer for Demon Copy burning fire aura */
  demonFireAuraTick?: number;
  carryKind: ResourceKind | null;
  carryAmount: number;
  gatherTimer: number;
  lastGatherNodeId: number | null;
  garrisonedInId: number | null;
  selected: boolean;
  controlGroup: number | null;
  deathTimer: number;
  /** Dota 2-style Hero progression & skill fields (populated on Altar Heroes like hero_onijutsu & hero_dzumamoto) */
  heroLevel?: number;
  heroXp?: number;
  heroXpNext?: number;
  heroMana?: number;
  heroMaxMana?: number;
  heroPrimaryAttr?: 'fire' | 'steel' | 'spirit';
  heroAttrFire?: number;
  heroAttrSteel?: number;
  heroAttrSpirit?: number;
  /** Cooldown timers (seconds) for Hero Dota-style active skills [Skill 1, Skill 2, Skill 3, Ultimate 4] */
  heroSkillCooldowns?: [number, number, number, number];
  /** Active skill cast animation override timer & state */
  heroCastAnimTimer?: number;
  heroCastAnimState?: 'CastSlam' | 'CastSummon' | 'CastDevour' | null;
  /** Pending Devour target unit ID when hero chases a warrior to consume them */
  devourTargetUnitId?: number | null;
  /** Active cinematic Devour grab-lift-chomp sequence on Demon Onijutsu */
  devourVictimId?: number | null;
  devourProgress?: number; // 0..1 normalized over 1.28s
  devourChomped?: boolean;
  /** Set on the helpless enemy unit currently being lifted into Demon Onijutsu's jaws! */
  devouredByHeroId?: number | null;
  devourDismounted?: boolean;
  /** Shiro Dragon Rider Skill 1: Celestial Flight active timer (flies over all obstacles + speed boost) */
  flyingTimer?: number;
  /** Shiro Dragon Rider Ultimate 4: Dragon Separation timer (Shiro fights on foot while Kansai flies independently for 7s) */
  shiroDismountedTimer?: number;
  /** On separately spawned kansai_dragon: owning hero_shiro unit ID */
  dragonOwnerHeroId?: number | null;
  /** Home anchor & panic flee timer for peaceful valley peasants (NEUTRAL_TEAM_PEASANTS) */
  homePos?: Vec2;
  hurtTimer?: number;
  /** Villager autonomous threat-flee timer & remembered work node */
  fleeTimer?: number;
  fleeResumeNodeId?: number | null;
  fleeResumeKind?: ResourceKind | null;
  /** Strict locked resource kind player ordered villager to gather */
  targetGatherKind?: ResourceKind | null;
  /** Emergency Town Center Guard flag (0 pop cost, expires via summonTimer) */
  isTownGuard?: boolean;
  /** Demon Akuryo 1-time possession & survival state */
  possessionUsed?: boolean;
  possessedByTeam?: TeamId;
  possessedOriginalTeam?: TeamId;
  possessedSpiritHp?: number;
  possessedTimer?: number;
  /** Active 0.72s Shadow Fiend possession dive state */
  possessingTargetId?: number | null;
  possessProgress?: number;
  possessStartPos?: Vec2;
  beingPossessedById?: number | null;
  /** Demon Jorogumo maiden <-> spider metamorphosis, Eat & venom DoT */
  jorogumoMutated?: boolean;
  jorogumoMorphTimer?: number;
  jorogumoEatTimer?: number;
  jorogumoCombatCooldown?: number;
  jorogumoEatVfxTick?: number;
  poisonTimer?: number;
  poisonDps?: number;
  poisonSourceTeam?: TeamId;
  poisonTickTimer?: number;
  /** Demon Ondeko cursed dance soul-drain & spinning AoE */
  danceTranceTimer?: number;
  danceDrainedById?: number;
  ondekoSpinning?: boolean;
  ondekoSpinTick?: number;
  ondekoDrainTick?: number;
  ondekoDanceVfxTick?: number;
  /** Demon Suuiba backline predator leap & blood magic */
  suuibaLeapCooldown?: number;
  suuibaLeapTimer?: number;
  suuibaLeapDuration?: number;
  suuibaLeapStartX?: number;
  suuibaLeapStartZ?: number;
  suuibaLeapEndX?: number;
  suuibaLeapEndZ?: number;
  /** Tactical Shumon Nomad raider AI tracking */
  shumonRaidTeam?: TeamId;
  shumonStuckTimer?: number;
  shumonLastX?: number;
  shumonLastZ?: number;
}

export interface SolarSunEntity {
  id: number;
  team: TeamId;
  casterUnitId: number;
  x: number;
  y: number;
  z: number;
  age: number;
  maxLife: number;
  detonated: boolean;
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
  rallyPoint: RallyTarget | null;
  garrisonedUnitIds: number[];
  attackCooldown: number;
  targetEntityId: number | null;
  selected: boolean;
  controlGroup: number | null;
  /** Remaining food for rice paddies / farms */
  foodRemaining?: number;
  /** True when Demon Barracks Dark Covenant ignites & burns down this shrine */
  demonBurning?: boolean;
  /** Castle Gate manual lock state & animated door open progress (0..1) */
  gateLocked?: boolean;
  gateOpenProgress?: number;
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
  | 'brush_sunrise'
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
  | 'terracotta_eye_ignite'
  | 'hero_devour_grab'
  | 'hero_devour'
  | 'hero_demon_legion'
  | 'hero_solar_orbs'
  | 'hero_solar_aegis'
  | 'hero_eclipse_curse'
  | 'hero_solar_zenith_start'
  | 'hero_solar_zenith_strike'
  | 'hero_dragon_flight'
  | 'hero_dragon_fireball'
  | 'hero_arrow_hail'
  | 'hero_dragon_split'
  | 'hero_dragon_reunite'
  | 'quest_accepted'
  | 'quest_updated'
  | 'quest_completed'
  | 'quest_failed'
  | 'quest_samurai_depart'
  | 'shumon_raid'
  | 'sunmo_gift'
  | 'shinobi_stealth'
  | 'farm_occupied'
  | 'karma_shift'
  | 'peasant_plunder'
  | 'demon_possess_start'
  | 'demon_possess'
  | 'demon_possess_emerge'
  | 'demon_jorogumo_morph'
  | 'demon_jorogumo_impale'
  | 'demon_jorogumo_eat'
  | 'demon_poison_tick'
  | 'demon_ondeko_dance'
  | 'demon_ondeko_spin'
  | 'demon_suuiba_leap'
  | 'demon_suuiba_blood_nova'
  | 'sacred_site_captured'
  | 'sacred_victory_started'
  | 'sacred_victory_broken';

export interface SolarRevealBeacon {
  id: number;
  team: TeamId;
  x: number;
  z: number;
  radius: number;
  remaining: number;
}

export interface SacredSiteEntity {
  id: number;
  x: number;
  z: number;
  name: string;
  ownerTeam: PlayableTeamId | null;
  capturingTeam: PlayableTeamId | null;
  progress: number; // 0..1
  contested: boolean;
  radius: number;
}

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
  /** Unlocked by completing the Edoia Tribe quest (destroying Shumon Nomads): 30s Global Ceasefire, 180s CD */
  sunmoGiftUnlocked?: boolean;
  sunmoGiftCooldown?: number;
  /** Cooldown (seconds) for praying to Goddess Kitsune at the Hero Altar */
  altarPrayerCooldown?: number;
  /** Cooldown (seconds) for calling Emergency Town Center Guards (300s = 5m) */
  townGuardCooldown: number;
  /** Opposing Karma Scale: -500 (Demon Oni 500) .. 0 .. +500 (Goddess Kitsune 500) */
  alignment: number;
  kitsuneGrantedTiers: number[];
  oniGrantedTiers: number[];
  kitsuneBonusUnitIds: number[];
  oniBonusUnitIds: number[];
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
  playerCount?: PlayerCount;
  playerCiv: CivId;
  aiCiv: CivId;
  /** Optional per-slot clan selections for 2-5 player matches (index = team 0..4) */
  slotCivs?: CivId[];
  /** Optional human-controlled teams (multiplayer); default [0] */
  humanTeams?: PlayableTeamId[];
  /** Optional active teams spawned on the map (multiplayer with disabled AI slots); defaults to 0..playerCount-1 */
  activeTeams?: PlayableTeamId[];
  /** Optional local player's team perspective; default 0 */
  localTeam?: PlayableTeamId;
  /** Optional display names per team */
  playerNames?: Partial<Record<TeamId, string>>;
  mapSize: MapSizePreset;
  difficulty: DifficultyLevel;
  startingAge: Age;
  startingResources: Resources;
  populationLimit: number;
  seed: number;
  revealMap: boolean;
}

export type SamuraiQuestPhase = 'inactive' | 'active' | 'rescued' | 'completed' | 'wife_dead' | 'hostile' | 'failed';
export type EdoiaQuestPhase = 'inactive' | 'active' | 'ready_turnin' | 'completed';

export interface SamuraiQuestState {
  phase: SamuraiQuestPhase;
  acceptedByTeam: TeamId | null;
  samuraiUnitId: number | null;
  wifeUnitId: number | null;
  housePos: Vec2;
  campPos: Vec2;
  banditIds: number[];
  banditsAlive: number;
}

export interface EdoiaQuestState {
  phase: EdoiaQuestPhase;
  acceptedByTeam: TeamId | null;
  edoiaCenter: Vec2;
  shumonCenter: Vec2;
  shumonBuildingIds: number[];
  shumonUnitIds: number[];
  shumonRemaining: number;
  nextRaidTime: number;
}

export interface PeasantQuestState {
  id: number;
  settlementName: string;
  x: number;
  z: number;
  kind: 'donate' | 'hunt';
  status: 'available' | 'active' | 'completed' | 'failed';
  requestWood?: number;
  requestFood?: number;
  requestStone?: number;
  rewardKind: 'join_villagers' | 'gift_army' | 'gift_resources';
  rewardLabel: string;
  title: string;
  description: string;
  peasantUnitIds: number[];
  buildingIds: number[];
  predatorAnimalIds: number[];
  acceptedByTeam?: TeamId;
  declineCooldown?: number;
}

export interface QuestDialogPrompt {
  id: number;
  speaker: string;
  title: string;
  text: string;
  questKind: 'samurai' | 'edoia' | 'shumon' | 'sunmo' | 'peasant';
  targetPos?: Vec2;
  peasantQuestId?: number;
  acceptLabel?: string;
  canAccept?: boolean;
  declineLabel?: string;
}

export type FogState = 0 | 1 | 2; // 0 = unexplored, 1 = explored/shroud, 2 = visible

export interface SimSnapshot {
  tick: number;
  elapsedSeconds: number;
  paused: boolean;
  gameSpeed: number;
  winner: TeamId | null;
  playerCount: PlayerCount;
  activeTeams: PlayableTeamId[];
  players: Record<TeamId, PlayerState>;
  units: UnitEntity[];
  buildings: BuildingEntity[];
  resources: ResourceNode[];
  animals: AnimalEntity[];
  treasures: TreasureEntity[];
  sacredSites?: SacredSiteEntity[];
  projectiles: ProjectileEntity[];
  lavaFissures: LavaFissureEntity[];
  solarSuns: SolarSunEntity[];
  solarReveals?: SolarRevealBeacon[];
  sacredVictoryTeam?: PlayableTeamId | null;
  sacredVictoryTimer?: number;
  victoryReason?: 'conquest' | 'sacred' | null;
  samuraiQuest: SamuraiQuestState;
  edoiaQuest: EdoiaQuestState;
  peasantQuests: PeasantQuestState[];
  /** Active Gift of Sunmo global ceasefire timer (0..30s): nobody on map can attack units/buildings except hunting animals! */
  sunmoPeaceTimer: number;
  sunmoPeaceCasterTeam: TeamId | null;
  activeDialog: QuestDialogPrompt | null;
  events: SimEvent[];
}
