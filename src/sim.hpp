#pragma once
// ============================================================================
// AGE OF EMPIRES III: REMASTERED NATIVE 3D DEMO — RTS Simulation Header
// ============================================================================
#include <vector>
#include <string>
#include <cstdint>
#include <array>
#include "math3d.hpp"
#include "game_data.hpp"
#include "audio.hpp"

namespace aoe {

struct ResourceNode {
    int id = 0;
    ResourceKind kind = ResourceKind::Tree;
    ResType resType = ResType::Wood;
    float x = 0, y = 0;
    float amount = 300, maxAmount = 300;
    float radius = 0.55f;
    int variant = 0;
    float seed = 0;
    float wanderTimer = 2.0f;
    float vx = 0, vy = 0;
};

struct TreasureSite {
    int id = 0;
    float x = 0, y = 0;
    std::string name;
    float food = 0, wood = 0, coin = 0, xp = 45;
    std::vector<int> guardianIds;
    bool claimed = false;
};

struct TradeSocket {
    int id = 0;
    float x = 0, y = 0;
    int buildingId = -1;
};

enum class UnitState : int {
    Idle = 0, Move, AttackMove, Gather, GatherMill, Build, Attack, ClaimTreasure, Incapacitated
};

struct Unit {
    int id = 0;
    UnitType type = UnitType::Settler;
    int owner = 0; // 0 human, 1 AI, -1 neutral guardian
    float x = 0, y = 0;
    float facing = 0;
    float hp = 100, maxHp = 100;
    float radius = 0.38f;
    UnitState state = UnitState::Idle;
    std::vector<Vec2> path;
    float targetX = 0, targetY = 0;
    int targetEntityId = -1;
    bool targetIsBuilding = false;
    int targetResId = -1;
    int targetBuildingId = -1;
    int targetTreasureId = -1;
    ResourceKind lastResKind = ResourceKind::Tree;
    float attackTimer = 0;
    float crackshotTimer = 0;
    float gatherPopAcc = 0;
    float animPhase = 0;
    float hitFlash = 0;
    float muzzleFlash = 0;
    bool incapacitated = false;
    float reviveProgress = 0;
    bool holdStance = false;
    bool selected = false;
    // Guardian leash
    float homeX = 0, homeY = 0;
};

struct QueueItem {
    bool isUpgrade = false;
    int id = 0; // UnitType or upgrade id
    float progress = 0;
    float duration = 10.0f;
};

struct Building {
    int id = 0;
    BuildingType type = BuildingType::TownCenter;
    int owner = 0;
    float x = 0, y = 0;
    float size = 1.5f;
    float hp = 1000, maxHp = 1000;
    bool built = true;
    float buildProgress = 1.0f;
    std::vector<QueueItem> queue;
    float rallyX = 0, rallyY = 0;
    float attackTimer = 0;
    float hitFlash = 0;
    bool selected = false;
    int socketId = -1;
    ResType tradeMode = ResType::XP;
    float windmillAngle = 0;
};

struct Projectile {
    bool isCannon = false;
    bool isCrackshot = false;
    int owner = 0;
    float x = 0, y = 0, z = 1.0f;
    float startX = 0, startY = 0;
    float targetX = 0, targetY = 0;
    int targetId = -1;
    bool targetIsBuilding = false;
    float dmg = 20;
    float splash = 0;
    float t = 0, totalTime = 0.2f;
};

enum class ParticleKind : int { SmokeWhite = 0, SmokeDark, Fire, Debris, Spark };

struct Particle {
    ParticleKind kind = ParticleKind::SmokeWhite;
    float x = 0, y = 0, z = 0;
    float vx = 0, vy = 0, vz = 0;
    float life = 1.0f, maxLife = 1.0f;
    float size = 0.4f;
};

struct FloatingText {
    float x = 0, y = 0, z = 1.5f;
    std::string text;
    Vec3 color{1, 1, 1};
    float life = 1.4f, maxLife = 1.4f;
};

struct GroundCrater {
    float x = 0, y = 0, r = 0.8f, life = 24.0f;
};

struct CommandPulse {
    float x = 0, y = 0;
    Vec3 color{0.35f, 0.9f, 0.55f};
    float life = 0.55f, maxLife = 0.55f;
};

struct Notification {
    std::string text;
    int kind = 0; // 0 info, 1 gold, 2 warn, 3 danger
    float ttl = 6.5f;
};

struct ShipmentTransit {
    int cardId = 0;
    float timer = 5.5f;
    float total = 5.5f;
};

struct AgeUpState {
    bool active = false;
    int targetAge = 2;
    int politicianId = 0;
    float progress = 0;
    float duration = 22.0f;
};

struct PlayerState {
    int id = 0;
    CivId civId = CivId::British;
    bool isAI = false;
    int age = 1;
    AgeUpState ageUp;
    float food = 200, wood = 200, coin = 100;
    float xp = 0, xpNext = 280;
    int shipmentsEarned = 0;
    int shipmentsAvailable = 0;
    bool sentCards[12]{};
    std::vector<ShipmentTransit> shipmentQueue;
    bool upgrades[6]{};
    float foodTrickle = 0, woodTrickle = 0, coinTrickle = 0, xpTrickle = 0.6f;
    float foodGatherMult = 1.0f, woodGatherMult = 1.0f, coinGatherMult = 1.0f;
    float globalGatherMult = 1.0f;
    float infStatMult = 1.0f, cavStatMult = 1.0f, artStatMult = 1.0f;
    float minutemenCd = 0;
    int popUsed = 0, popCap = 10;
    float lastAttackAlert = -99.0f;
    // Stats
    float statFood = 0, statWood = 0, statCoin = 0;
    int statTrained = 0, statLost = 0, statKills = 0, statBuilt = 0, statShipments = 0, statTreasures = 0;
};

struct Stagecoach {
    int segIdx = 0;
    float t = 0;
    int dir = 1;
    float x = 4, y = 40, angle = 0;
    std::vector<int> visitedIds;
};

struct PlaceCheck {
    bool ok = false;
    float snapX = 0, snapY = 0;
    int socketId = -1;
    std::string reason;
};

class Simulation {
public:
    NativeAudio* audio = nullptr;
    CivId playerCiv = CivId::British;
    CivId aiCiv = CivId::French;
    Difficulty difficulty = Difficulty::Medium;
    uint32_t seed = 1776;

    float time = 0;
    bool paused = false;
    float speed = 1.0f;
    bool gameOver = false;
    int winner = -1;
    float cameraShake = 0;

    // Map data
    std::array<TerrainType, MAP_W * MAP_H> tiles{};
    std::array<float, MAP_W * MAP_H> elevation{};
    std::array<uint8_t, MAP_W * MAP_H> fog{}; // 0 hidden, 1 explored, 2 visible
    Vec2 p0Base{17, 67}, p1Base{67, 17};
    std::vector<Vec2> tradeRoute;
    std::vector<TradeSocket> tradeSockets;
    std::vector<ResourceNode> resources;
    std::vector<TreasureSite> treasures;
    Stagecoach stagecoach;

    PlayerState players[2];
    std::vector<Unit> units;
    std::vector<Building> buildings;
    std::vector<Projectile> projectiles;
    std::vector<Particle> particles;
    std::vector<FloatingText> floatingTexts;
    std::vector<GroundCrater> craters;
    std::vector<CommandPulse> commandPulses;
    std::vector<Notification> notifications;

    void startNewMatch(CivId pCiv, CivId aCiv, Difficulty diff, uint32_t mapSeed);
    void update(float rawDt);

    // Terrain height & walkability
    float getTerrainHeight(float wx, float wy) const;
    bool isTileWalkable(int tx, int ty) const;
    bool isPointWalkable(float x, float y) const;
    Vec2 findNearestWalkable(float x, float y, int maxR = 8) const;
    bool hasClearWaterLine(float x0, float y0, float x1, float y1) const;
    std::vector<Vec2> computePath(float sx, float sy, float gx, float gy) const;

    // Fog queries
    void updateFog();
    bool isPointVisible(float x, float y) const;
    bool isPointExplored(float x, float y) const;

    // Spawning & stats
    float getUnitMaxHp(UnitType type, int owner) const;
    float getUnitAttack(UnitType type, int owner, bool isMelee) const;
    Cost getBuildingCost(BuildingType type, int owner) const;
    Unit* spawnUnit(UnitType type, int owner, float x, float y);
    Building* spawnBuilding(BuildingType type, int owner, float x, float y, bool built, int socketId = -1);
    ResourceNode* spawnCrate(float x, float y, ResType rt, float amount);
    Unit* findUnit(int id);
    Building* findBuilding(int id);
    Building* getTownCenter(int owner);
    ResourceNode* findResource(int id);
    ResourceNode* findNearestResource(float x, float y, ResourceKind kind, float maxR = 20.0f);

    // Economy & progression
    bool canAfford(int owner, const Cost& c) const;
    void spend(int owner, const Cost& c);
    void addRes(int owner, float f, float w, float c, bool track = true);
    void addXP(int owner, float amount, float wx = -1, float wy = -1);
    void recalcPop(int owner);

    // Placement & Commands
    PlaceCheck canPlaceBuilding(BuildingType type, int owner, float x, float y) const;
    Building* placeBuildingOrder(BuildingType type, int owner, float x, float y, const std::vector<int>& builderIds);
    void orderMove(const std::vector<int>& ids, float x, float y, bool attackMove);
    void orderAttack(const std::vector<int>& ids, int targetId, bool isBuilding);
    void orderGather(const std::vector<int>& ids, int resId);
    void orderWorkMill(const std::vector<int>& ids, int millId);
    void orderBuild(int unitId, int buildingId);
    void orderClaimTreasure(int unitId, int treasureId);
    void orderStop(const std::vector<int>& ids);

    // Actions
    bool queueUnit(int buildingId, UnitType type);
    bool queueUpgrade(int buildingId, int upgradeId);
    void cancelQueueItem(int buildingId, int idx);
    bool marketTrade(int owner, int action); // 0 sellF, 1 buyF, 2 sellW, 3 buyW
    bool startAgeUp(int owner, int politicianId);
    bool callMinutemen(int owner);
    bool ransomExplorer(int owner);
    bool useCrackshot(int explorerId, int targetUnitId);
    bool sendHomeCityCard(int owner, int cardId);

    void notify(const std::string& text, int kind = 0);
    void spawnFloatText(float x, float y, const std::string& text, Vec3 col);
    void spawnPulse(float x, float y, Vec3 col);
    void playSfx(SoundId id, float vol = 1.0f);

private:
    int nextId_ = 1;
    float fogTimer_ = 0;
    float aiThinkTimer_ = 1.5f;
    float aiAttackTimer_ = 75.0f;
    uint32_t rngState_ = 1776;

    float rand01();
    void generateMap();
    void setupStartingBases();
    void updateStagecoach(float dt);
    void updateBison(float dt);
    void updateBuildings(float dt);
    void updateUnits(float dt);
    void updateProjectiles(float dt);
    void updateVFX(float dt);
    void updateAI(float dt);
    void checkVictory();

    void applyPoliticianReward(int owner, int polId);
    void deliverHomeCityCard(int owner, int cardId);
    void applyUpgrade(int owner, int upgId);
    void onBuildingCompleted(Building& b);
    Vec2 findClearSpotNear(float cx, float cy, float maxR, float rad) const;

    void updateGuardian(Unit& u, float dt);
    void updateGather(Unit& u, float dt);
    void updateGatherMill(Unit& u, float dt);
    void updateBuild(Unit& u, float dt);
    void updateClaimTreasure(Unit& u, float dt);
    void updateAttack(Unit& u, float dt);
    void engageTarget(Unit& u, float tx, float ty, float tRad, int tId, bool isBld, float dt);
    void fireOrStrike(Unit& u, int tId, bool isBld, float tx, float ty, float tRad);
    bool followPath(Unit& u, float speed, float dt);
    void moveToward(Unit& u, float tx, float ty, float speed, float dt);
    void applySeparation(float dt);
    void cleanupDead();
    void applyDamageToUnit(Unit& target, float dmg, int attackerOwner, float srcX, float srcY, bool knockback);
    void applyDamageToBuilding(Building& target, float dmg, int attackerOwner);
    void spawnMuzzleSmoke(float x, float y, float angle, bool heavy);
    void spawnBuildingCollapse(const Building& b);
    int findNearestEnemy(const Unit& u, float maxR, bool unitsOnly, bool& outIsBuilding);
    void aiBuildNear(BuildingType type, const Building& tc, const std::vector<int>& settlers, float ox = 0, float oy = 0);
};

} // namespace aoe
