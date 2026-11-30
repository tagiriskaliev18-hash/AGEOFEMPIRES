// ============================================================================
// AGE OF EMPIRES III: REMASTERED NATIVE 3D DEMO — RTS Simulation Implementation
// Map generation, A* river-ford pathing, instant gathering, gunpowder/cannon
// physics, Explorer & Treasures, Trade Stagecoach, Home City, Fog of War, AI
// ============================================================================
#include "sim.hpp"
#include <cmath>
#include <algorithm>
#include <queue>
#include <cstdio>

namespace aoe {

namespace {

float valueNoise2D(float x, float y, uint32_t seed) {
    int xi = static_cast<int>(std::floor(x));
    int yi = static_cast<int>(std::floor(y));
    float xf = x - xi;
    float yf = y - yi;
    float u = xf * xf * (3.0f - 2.0f * xf);
    float v = yf * yf * (3.0f - 2.0f * yf);
    auto hash = [&](int ix, int iy) -> float {
        uint32_t n = static_cast<uint32_t>(ix) * 374761393u +
                     static_cast<uint32_t>(iy) * 668265263u +
                     seed * 1442695041u;
        n = (n ^ (n >> 13)) * 1274126177u;
        return static_cast<float>(n ^ (n >> 16)) / 4294967296.0f;
    };
    float a = hash(xi, yi);
    float b = hash(xi + 1, yi);
    float c = hash(xi, yi + 1);
    float d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

float fbm(float x, float y, uint32_t seed) {
    return valueNoise2D(x * 0.08f, y * 0.08f, seed) * 0.55f +
           valueNoise2D(x * 0.19f, y * 0.19f, seed + 17) * 0.30f +
           valueNoise2D(x * 0.41f, y * 0.41f, seed + 53) * 0.15f;
}

float distToSeg(float px, float py, float x1, float y1, float x2, float y2) {
    float dx = x2 - x1, dy = y2 - y1;
    float l2 = dx * dx + dy * dy;
    float t = l2 < 1e-6f ? 0.0f : clampf(((px - x1) * dx + (py - y1) * dy) / l2, 0.0f, 1.0f);
    return std::hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

} // namespace

float Simulation::rand01() {
    rngState_ = rngState_ * 1664525u + 1013904223u;
    return static_cast<float>(rngState_ >> 8) / 16777216.0f;
}

void Simulation::playSfx(SoundId id, float vol) {
    if (audio) audio->play(id, vol);
}

void Simulation::startNewMatch(CivId pCiv, CivId aCiv, Difficulty diff, uint32_t mapSeed) {
    playerCiv = pCiv;
    aiCiv = aCiv;
    difficulty = diff;
    seed = mapSeed ? mapSeed : 1776u;
    rngState_ = seed;

    time = 0;
    paused = false;
    speed = 1.0f;
    gameOver = false;
    winner = -1;
    cameraShake = 0;
    nextId_ = 1;
    fogTimer_ = 0;
    aiThinkTimer_ = 1.4f;
    aiAttackTimer_ = (diff == Difficulty::Easy ? 105.0f : diff == Difficulty::Medium ? 75.0f : 56.0f);

    units.clear();
    buildings.clear();
    projectiles.clear();
    particles.clear();
    floatingTexts.clear();
    craters.clear();
    commandPulses.clear();
    notifications.clear();
    resources.clear();
    treasures.clear();
    tradeSockets.clear();
    fog.fill(0);

    // Initialize players
    CivId civs[2] = {playerCiv, aiCiv};
    for (int i = 0; i < 2; ++i) {
        PlayerState p{};
        p.id = i;
        p.civId = civs[i];
        p.isAI = (i == 1);
        const CivDef& c = CIV_DEFS[static_cast<int>(civs[i])];
        p.food = c.startFood;
        p.wood = c.startWood;
        p.coin = c.startCoin;
        p.xpNext = xpNeededForShipment(0);
        p.globalGatherMult = c.gatherMult;
        players[i] = p;
    }

    generateMap();
    setupStartingBases();
    updateFog();

    notify("Добро пожаловать в Новый Свет! Соберите ящики у Ратуши и отправьте Исследователя за кладами.", 1);
    if (CIV_DEFS[static_cast<int>(playerCiv)].manorSettler) {
        notify("Бонус Британии: каждая построенная Усадьба бесплатно создаёт Поселенца!", 0);
    }
}

void Simulation::generateMap() {
    p0Base = {17.0f, 67.0f};
    p1Base = {67.0f, 17.0f};

    tradeRoute = {
        {4, 40}, {16, 46}, {29, 51}, {42, 42}, {55, 33}, {68, 38}, {80, 44}
    };
    tradeSockets = {
        {1, 29.0f, 48.2f, -1},
        {2, 55.0f, 35.8f, -1}
    };
    stagecoach = {};
    stagecoach.x = tradeRoute[0].x;
    stagecoach.y = tradeRoute[0].y;

    struct Ford { float x, y, r; };
    const Ford fords[3] = {{26, 26, 4.3f}, {42, 42, 4.8f}, {58, 58, 4.3f}};

    for (int y = 0; y < MAP_H; ++y) {
        for (int x = 0; x < MAP_W; ++x) {
            int idx = y * MAP_W + x;
            float n = fbm(static_cast<float>(x), static_cast<float>(y), seed);
            float elev = n * 1.1f;

            float d0 = std::hypot(x - p0Base.x, y - p0Base.y);
            float d1 = std::hypot(x - p1Base.x, y - p1Base.y);
            if (d0 < 15.0f) elev *= 0.35f + (d0 / 15.0f) * 0.65f;
            if (d1 < 15.0f) elev *= 0.35f + (d1 / 15.0f) * 0.65f;

            TerrainType t = n > 0.56f ? TerrainType::Meadow : TerrainType::Grass;
            if (n < 0.31f) t = TerrainType::Dirt;
            if (elev > 0.82f && d0 > 18.0f && d1 > 18.0f) t = TerrainType::Hill;

            float u = (x + y) * 0.5f;
            float riverShift = std::sin(u * 0.14f + 0.6f) * 3.4f + std::cos(u * 0.07f) * 1.6f;
            float riverDist = std::fabs((x - y) - riverShift) * 0.707f;

            bool onFord = false;
            for (const auto& f : fords) {
                if (std::hypot(x - f.x, y - f.y) < f.r) { onFord = true; break; }
            }
            if (riverDist < 2.25f) {
                t = onFord ? TerrainType::Ford : TerrainType::Water;
                elev = onFord ? 0.12f : 0.0f;
            } else if (riverDist < 3.45f) {
                t = TerrainType::Sand;
                elev = 0.18f;
            }

            float roadD = 999.0f;
            for (size_t i = 0; i + 1 < tradeRoute.size(); ++i) {
                roadD = std::min(roadD, distToSeg((float)x, (float)y, tradeRoute[i].x, tradeRoute[i].y, tradeRoute[i+1].x, tradeRoute[i+1].y));
            }
            if (roadD < 1.35f && t != TerrainType::Water) {
                if (t != TerrainType::Ford) t = TerrainType::Road;
            }

            tiles[idx] = t;
            elevation[idx] = elev;
        }
    }

    auto addRes = [&](ResourceKind kind, float x, float y, float amt) {
        if (!isPointWalkable(x, y)) return;
        TerrainType t = tiles[static_cast<int>(y) * MAP_W + static_cast<int>(x)];
        if (t == TerrainType::Water || t == TerrainType::Ford) return;
        ResourceNode r{};
        r.id = nextId_++;
        r.kind = kind;
        r.resType = (kind == ResourceKind::Tree) ? ResType::Wood : (kind == ResourceKind::Mine ? ResType::Coin : ResType::Food);
        r.x = x; r.y = y;
        r.amount = amt; r.maxAmount = amt;
        r.radius = (kind == ResourceKind::Mine) ? 1.15f : (kind == ResourceKind::Tree ? 0.55f : (kind == ResourceKind::Bison ? 0.48f : 0.62f));
        r.variant = static_cast<int>(rand01() * 3.0f) % 3;
        r.seed = rand01() * 100.0f;
        r.wanderTimer = rand01() * 4.0f;
        resources.push_back(r);
    };

    auto isClear = [&](float x, float y, float minBase) -> bool {
        if (x < 3 || y < 3 || x > MAP_W - 4 || y > MAP_H - 4) return false;
        TerrainType t = tiles[static_cast<int>(y) * MAP_W + static_cast<int>(x)];
        if (t == TerrainType::Water || t == TerrainType::Ford || t == TerrainType::Road) return false;
        if (minBase > 0) {
            if (std::hypot(x - p0Base.x, y - p0Base.y) < minBase) return false;
            if (std::hypot(x - p1Base.x, y - p1Base.y) < minBase) return false;
        }
        for (const auto& s : tradeSockets) if (std::hypot(x - s.x, y - s.y) < 4.5f) return false;
        for (const auto& r : resources) if (std::hypot(x - r.x, y - r.y) < r.radius + 0.95f) return false;
        return true;
    };

    auto spawnBaseRes = [&](Vec2 b, float dx, float dy) {
        addRes(ResourceKind::Mine, b.x + dx * 7.2f, b.y + dy * 1.5f, 2500);
        addRes(ResourceKind::Mine, b.x - dx * 3.5f, b.y + dy * 10.5f, 2200);
        addRes(ResourceKind::Berries, b.x - dx * 6.0f, b.y - dy * 2.5f, 650);
        addRes(ResourceKind::Berries, b.x - dx * 7.2f, b.y - dy * 1.2f, 650);
        float hx = b.x + dx * 3.0f, hy = b.y - dy * 8.0f;
        for (int i = 0; i < 5; ++i) {
            float a = (i / 5.0f) * 2.0f * PI + rand01() * 0.5f;
            addRes(ResourceKind::Bison, hx + std::cos(a) * 1.7f, hy + std::sin(a) * 1.4f, 420);
        }
        Vec2 anchors[2] = {{b.x - dx * 8.5f, b.y + dy * 5.5f}, {b.x + dx * 8.5f, b.y - dy * 6.5f}};
        for (const auto& fa : anchors) {
            for (int i = 0; i < 11; ++i) {
                float tx = fa.x + (rand01() - 0.5f) * 6.5f;
                float ty = fa.y + (rand01() - 0.5f) * 6.5f;
                if (isClear(tx, ty, 6.2f)) addRes(ResourceKind::Tree, tx, ty, 320);
            }
        }
    };
    spawnBaseRes(p0Base, 1, -1);
    spawnBaseRes(p1Base, -1, 1);

    // Mid-map contested mines & bison
    const Vec2 cMines[4] = {{16,31},{53,68},{35,63},{49,21}};
    for (const auto& cm : cMines) if (isClear(cm.x, cm.y, 12)) addRes(ResourceKind::Mine, cm.x, cm.y, 3000);
    const Vec2 mHerds[4] = {{24,39},{60,45},{42,66},{42,18}};
    for (const auto& mh : mHerds) {
        for (int i = 0; i < 4; ++i) {
            float hx = mh.x + (rand01() - 0.5f) * 3.2f;
            float hy = mh.y + (rand01() - 0.5f) * 3.2f;
            if (isClear(hx, hy, 12)) addRes(ResourceKind::Bison, hx, hy, 420);
        }
    }

    // 6 Frontier Treasures
    struct TrSpec { float x, y; const char* name; float f, w, c, xp; int wolves, outlaws; };
    const TrSpec trSpecs[6] = {
        {11, 48, "Припасы пионеров", 0, 240, 0, 45, 2, 0},
        {32, 72, "Дикое стадо бизонов", 260, 0, 0, 45, 2, 0},
        {22, 20, "Испанское серебро", 0, 0, 260, 55, 0, 2},
        {62, 64, "Обломки галеона", 0, 150, 190, 55, 1, 1},
        {52, 12, "Древний тотем", 0, 0, 0, 260, 0, 1},
        {73, 36, "Обоз с золотом", 0, 0, 300, 65, 0, 2},
    };
    for (const auto& sp : trSpecs) {
        TreasureSite tr{};
        tr.id = nextId_++;
        tr.x = sp.x; tr.y = sp.y;
        tr.name = sp.name;
        tr.food = sp.f; tr.wood = sp.w; tr.coin = sp.c; tr.xp = sp.xp;
        for (int k = 0; k < sp.wolves; ++k) {
            float a = k * 2.1f + 0.5f;
            Unit* g = spawnUnit(UnitType::GuardianWolf, -1, tr.x + std::cos(a) * 1.7f, tr.y + std::sin(a) * 1.7f);
            if (g) { g->homeX = tr.x; g->homeY = tr.y; tr.guardianIds.push_back(g->id); }
        }
        for (int k = 0; k < sp.outlaws; ++k) {
            float a = (k + sp.wolves) * 2.1f + 0.5f;
            Unit* g = spawnUnit(UnitType::GuardianOutlaw, -1, tr.x + std::cos(a) * 1.7f, tr.y + std::sin(a) * 1.7f);
            if (g) { g->homeX = tr.x; g->homeY = tr.y; tr.guardianIds.push_back(g->id); }
        }
        treasures.push_back(tr);
    }

    // Colonial pine & oak groves
    struct Grove { float x, y, r; int n; };
    const Grove groves[12] = {
        {9,74,5.5f,18},{75,10,5.5f,18},{8,24,5.2f,16},{76,60,5.2f,16},
        {35,12,4.8f,15},{49,72,4.8f,15},{15,56,3.6f,9},{69,28,3.6f,9},
        {34,33,3.5f,8},{50,51,3.5f,8},{24,60,3.2f,7},{60,24,3.2f,7}
    };
    for (const auto& g : groves) {
        for (int i = 0; i < g.n; ++i) {
            float a = rand01() * 2.0f * PI;
            float d = std::sqrt(rand01()) * g.r;
            float tx = g.x + std::cos(a) * d;
            float ty = g.y + std::sin(a) * d;
            bool nearTr = false;
            for (const auto& tr : treasures) if (std::hypot(tx - tr.x, ty - tr.y) < 3.4f) nearTr = true;
            if (!nearTr && isClear(tx, ty, 8.8f)) addRes(ResourceKind::Tree, tx, ty, 320);
        }
    }
}

void Simulation::setupStartingBases() {
    Vec2 bases[2] = {p0Base, p1Base};
    for (int pid = 0; pid < 2; ++pid) {
        Vec2 b = bases[pid];
        float dx = pid == 0 ? 1.0f : -1.0f;
        float dy = pid == 0 ? -1.0f : 1.0f;
        Building* tc = spawnBuilding(BuildingType::TownCenter, pid, b.x, b.y, true);
        if (tc) {
            tc->rallyX = b.x + dx * 4.2f;
            tc->rallyY = b.y + dy * 4.2f;
            if (pid == 0) tc->selected = true;
        }
        spawnUnit(UnitType::Explorer, pid, b.x + dx * 3.4f, b.y + dy * 1.6f);
        for (int i = 0; i < 6; ++i) {
            float a = (i / 6.0f) * 2.0f * PI + 0.4f;
            spawnUnit(UnitType::Settler, pid, b.x + std::cos(a) * 3.2f, b.y + std::sin(a) * 3.2f);
        }
        spawnCrate(b.x + dx * 2.8f, b.y - dy * 2.6f, ResType::Food, 100);
        spawnCrate(b.x + dx * 1.4f, b.y - dy * 3.4f, ResType::Wood, 100);
    }
    recalcPop(0);
    recalcPop(1);
}

// ----------------------------------------------------------------------------
// Terrain height, Walkability & A* River-Ford Pathfinding
// ----------------------------------------------------------------------------
float Simulation::getTerrainHeight(float wx, float wy) const {
    float fx = clampf(wx, 0.0f, MAP_W - 1.001f);
    float fy = clampf(wy, 0.0f, MAP_H - 1.001f);
    int x0 = static_cast<int>(fx), y0 = static_cast<int>(fy);
    int x1 = std::min(MAP_W - 1, x0 + 1), y1 = std::min(MAP_H - 1, y0 + 1);
    float tx = fx - x0, ty = fy - y0;

    auto sample = [&](int ix, int iy) -> float {
        int idx = iy * MAP_W + ix;
        TerrainType t = tiles[idx];
        float e = elevation[idx];
        if (t == TerrainType::Water) return -0.92f;
        if (t == TerrainType::Ford) return -0.22f;
        if (t == TerrainType::Sand) return 0.06f + e * 0.25f;
        if (t == TerrainType::Road) return 0.14f + e * 0.75f;
        if (t == TerrainType::Hill) return 0.35f + e * 2.15f;
        return 0.12f + e * 1.15f;
    };
    float h0 = lerpf(sample(x0, y0), sample(x1, y0), tx);
    float h1 = lerpf(sample(x0, y1), sample(x1, y1), tx);
    return lerpf(h0, h1, ty);
}

bool Simulation::isTileWalkable(int tx, int ty) const {
    if (tx < 1 || ty < 1 || tx >= MAP_W - 1 || ty >= MAP_H - 1) return false;
    return tiles[ty * MAP_W + tx] != TerrainType::Water;
}

bool Simulation::isPointWalkable(float x, float y) const {
    return isTileWalkable(static_cast<int>(std::floor(x)), static_cast<int>(std::floor(y)));
}

Vec2 Simulation::findNearestWalkable(float x, float y, int maxR) const {
    float cx = clampf(x, 2.0f, MAP_W - 3.0f);
    float cy = clampf(y, 2.0f, MAP_H - 3.0f);
    if (isPointWalkable(cx, cy)) return {cx, cy};
    for (int r = 1; r <= maxR; ++r) {
        for (int a = 0; a < 16; ++a) {
            float ang = (a / 16.0f) * 2.0f * PI;
            float nx = cx + std::cos(ang) * r;
            float ny = cy + std::sin(ang) * r;
            if (isPointWalkable(nx, ny)) return {nx, ny};
        }
    }
    return {cx, cy};
}

bool Simulation::hasClearWaterLine(float x0, float y0, float x1, float y1) const {
    float dist = std::hypot(x1 - x0, y1 - y0);
    int steps = std::max(1, static_cast<int>(std::ceil(dist * 1.5f)));
    for (int i = 1; i <= steps; ++i) {
        float t = static_cast<float>(i) / steps;
        if (!isPointWalkable(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
    }
    return true;
}

std::vector<Vec2> Simulation::computePath(float sx, float sy, float gx, float gy) const {
    Vec2 end = findNearestWalkable(gx, gy, 8);
    if (hasClearWaterLine(sx, sy, end.x, end.y)) return {end};

    int startX = std::clamp(static_cast<int>(sx), 1, MAP_W - 2);
    int startY = std::clamp(static_cast<int>(sy), 1, MAP_H - 2);
    int goalX  = std::clamp(static_cast<int>(end.x), 1, MAP_W - 2);
    int goalY  = std::clamp(static_cast<int>(end.y), 1, MAP_H - 2);

    constexpr int TOTAL = MAP_W * MAP_H;
    static std::array<float, TOTAL> gScore;
    static std::array<int, TOTAL> parent;
    static std::array<uint8_t, TOTAL> closed;
    gScore.fill(1e9f);
    parent.fill(-1);
    closed.fill(0);

    int startIdx = startY * MAP_W + startX;
    int goalIdx  = goalY * MAP_W + goalX;
    gScore[startIdx] = 0.0f;

    struct Node { float f; int idx; bool operator>(const Node& o) const { return f > o.f; } };
    std::priority_queue<Node, std::vector<Node>, std::greater<Node>> pq;
    pq.push({std::hypot((float)(goalX - startX), (float)(goalY - startY)), startIdx});

    const int dirs[8][2] = {{1,0},{-1,0},{0,1},{0,-1},{1,1},{-1,1},{1,-1},{-1,-1}};
    const float costs[8] = {1,1,1,1,1.414f,1.414f,1.414f,1.414f};

    bool found = false;
    int iters = 0;
    while (!pq.empty() && iters < 2400) {
        ++iters;
        int cur = pq.top().idx;
        pq.pop();
        if (closed[cur]) continue;
        closed[cur] = 1;
        if (cur == goalIdx) { found = true; break; }
        int cx = cur % MAP_W, cy = cur / MAP_W;
        float cg = gScore[cur];

        for (int d = 0; d < 8; ++d) {
            int nx = cx + dirs[d][0], ny = cy + dirs[d][1];
            if (!isTileWalkable(nx, ny)) continue;
            if (d >= 4 && (!isTileWalkable(cx + dirs[d][0], cy) || !isTileWalkable(cx, cy + dirs[d][1]))) continue;
            int nIdx = ny * MAP_W + nx;
            if (closed[nIdx]) continue;
            float ng = cg + costs[d];
            if (ng < gScore[nIdx]) {
                gScore[nIdx] = ng;
                parent[nIdx] = cur;
                pq.push({ng + std::hypot((float)(goalX - nx), (float)(goalY - ny)), nIdx});
            }
        }
    }

    if (!found) return {end};
    std::vector<Vec2> raw;
    for (int cur = goalIdx; cur != -1 && cur != startIdx; cur = parent[cur]) {
        raw.push_back({(cur % MAP_W) + 0.5f, (cur / MAP_W) + 0.5f});
    }
    std::reverse(raw.begin(), raw.end());
    if (raw.empty()) return {end};
    raw.back() = end;

    std::vector<Vec2> smoothed;
    float ax = sx, ay = sy;
    for (size_t i = 0; i < raw.size(); ++i) {
        if (i + 1 == raw.size() || !hasClearWaterLine(ax, ay, raw[i + 1].x, raw[i + 1].y)) {
            smoothed.push_back(raw[i]);
            ax = raw[i].x; ay = raw[i].y;
        }
    }
    return smoothed;
}

// ----------------------------------------------------------------------------
// Fog of War
// ----------------------------------------------------------------------------
void Simulation::updateFog() {
    for (auto& v : fog) if (v == 2) v = 1;
    auto reveal = [&](float cx, float cy, float r) {
        float r2 = r * r;
        int x0 = std::max(0, static_cast<int>(std::floor(cx - r)));
        int x1 = std::min(MAP_W - 1, static_cast<int>(std::ceil(cx + r)));
        int y0 = std::max(0, static_cast<int>(std::floor(cy - r)));
        int y1 = std::min(MAP_H - 1, static_cast<int>(std::ceil(cy + r)));
        for (int y = y0; y <= y1; ++y) {
            float dy = y + 0.5f - cy;
            for (int x = x0; x <= x1; ++x) {
                float dx = x + 0.5f - cx;
                if (dx * dx + dy * dy <= r2) fog[y * MAP_W + x] = 2;
            }
        }
    };
    for (const auto& u : units) if (u.owner == 0) reveal(u.x, u.y, UNIT_DEFS[(int)u.type].sight);
    for (const auto& b : buildings) if (b.owner == 0) reveal(b.x, b.y, BUILDING_DEFS[(int)b.type].sight);
}

bool Simulation::isPointVisible(float x, float y) const {
    int tx = static_cast<int>(x), ty = static_cast<int>(y);
    if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return false;
    return fog[ty * MAP_W + tx] == 2;
}

bool Simulation::isPointExplored(float x, float y) const {
    int tx = static_cast<int>(x), ty = static_cast<int>(y);
    if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return false;
    return fog[ty * MAP_W + tx] >= 1;
}

// ----------------------------------------------------------------------------
// Stats, Spawning & Lookups
// ----------------------------------------------------------------------------
float Simulation::getUnitMaxHp(UnitType type, int owner) const {
    const UnitDef& d = UNIT_DEFS[(int)type];
    float hp = d.hp;
    if (owner >= 0) {
        const PlayerState& p = players[owner];
        const CivDef& c = CIV_DEFS[(int)p.civId];
        if (type == UnitType::Musketeer) hp *= c.muskMult;
        if (type == UnitType::Hussar) hp *= c.hussarMult;
        if (type == UnitType::Pikeman) hp *= c.pikeMult;
        if (type == UnitType::Explorer) hp *= c.expMult;
        if (type == UnitType::Settler && p.civId == CivId::French) hp *= 1.35f;
        if ((d.isHeavyInf || d.isLightInf) && !d.isHero) hp *= p.infStatMult;
        if (d.isCavalry) hp *= p.cavStatMult;
        if (d.isArtillery) hp *= p.artStatMult;
    }
    return std::round(hp);
}

float Simulation::getUnitAttack(UnitType type, int owner, bool isMelee) const {
    const UnitDef& d = UNIT_DEFS[(int)type];
    float atk = isMelee ? (d.meleeAttack > 0 ? d.meleeAttack : d.attack) : d.attack;
    if (owner >= 0) {
        const PlayerState& p = players[owner];
        const CivDef& c = CIV_DEFS[(int)p.civId];
        if (type == UnitType::Musketeer) atk *= c.muskMult;
        if (type == UnitType::Hussar) atk *= c.hussarMult;
        if (type == UnitType::Pikeman) atk *= c.pikeMult;
        if (type == UnitType::Explorer) atk *= c.expMult;
        if (type == UnitType::Settler && p.civId == CivId::French) atk *= 1.35f;
        if ((d.isHeavyInf || d.isLightInf) && !d.isHero) atk *= p.infStatMult;
        if (d.isCavalry) atk *= p.cavStatMult;
        if (d.isArtillery) atk *= p.artStatMult;
    }
    return atk;
}

Cost Simulation::getBuildingCost(BuildingType type, int owner) const {
    Cost c = BUILDING_DEFS[(int)type].cost;
    if (type == BuildingType::House && owner >= 0) {
        c.wood = CIV_DEFS[(int)players[owner].civId].houseWoodCost;
    }
    return c;
}

Unit* Simulation::spawnUnit(UnitType type, int owner, float x, float y) {
    Vec2 pos = findNearestWalkable(x, y, 5);
    Unit u{};
    u.id = nextId_++;
    u.type = type;
    u.owner = owner;
    u.x = pos.x; u.y = pos.y;
    u.facing = (owner == 0) ? -PI * 0.25f : PI * 0.75f;
    u.maxHp = getUnitMaxHp(type, owner);
    u.hp = u.maxHp;
    u.radius = UNIT_DEFS[(int)type].radius;
    u.animPhase = rand01() * 6.28f;
    units.push_back(u);
    if (owner >= 0) recalcPop(owner);
    return &units.back();
}

Building* Simulation::spawnBuilding(BuildingType type, int owner, float x, float y, bool built, int socketId) {
    const BuildingDef& def = BUILDING_DEFS[(int)type];
    Building b{};
    b.id = nextId_++;
    b.type = type;
    b.owner = owner;
    b.x = x; b.y = y;
    b.size = def.size;
    b.maxHp = def.hp;
    b.hp = built ? def.hp : std::max(40.0f, def.hp * 0.12f);
    b.built = built;
    b.buildProgress = built ? 1.0f : 0.05f;
    b.rallyX = x + (owner == 0 ? 3.5f : -3.5f);
    b.rallyY = y + (owner == 0 ? -3.5f : 3.5f);
    b.socketId = socketId;
    b.windmillAngle = rand01() * 6.28f;
    buildings.push_back(b);
    if (socketId >= 0) {
        for (auto& s : tradeSockets) if (s.id == socketId) s.buildingId = b.id;
    }
    if (built && owner >= 0) recalcPop(owner);
    return &buildings.back();
}

ResourceNode* Simulation::spawnCrate(float x, float y, ResType rt, float amount) {
    Vec2 pos = findNearestWalkable(x, y, 4);
    ResourceNode r{};
    r.id = nextId_++;
    r.kind = ResourceKind::Crate;
    r.resType = rt;
    r.x = pos.x; r.y = pos.y;
    r.amount = amount; r.maxAmount = amount;
    r.radius = 0.55f;
    r.seed = rand01() * 10.0f;
    resources.push_back(r);
    return &resources.back();
}

Unit* Simulation::findUnit(int id) {
    for (auto& u : units) if (u.id == id) return &u;
    return nullptr;
}
Building* Simulation::findBuilding(int id) {
    for (auto& b : buildings) if (b.id == id) return &b;
    return nullptr;
}
Building* Simulation::getTownCenter(int owner) {
    for (auto& b : buildings) if (b.owner == owner && b.type == BuildingType::TownCenter && b.built) return &b;
    return nullptr;
}
ResourceNode* Simulation::findResource(int id) {
    for (auto& r : resources) if (r.id == id) return &r;
    return nullptr;
}
ResourceNode* Simulation::findNearestResource(float x, float y, ResourceKind kind, float maxR) {
    ResourceNode* best = nullptr;
    float bestD = maxR;
    for (auto& r : resources) {
        if (r.amount <= 0.01f || r.kind != kind) continue;
        float d = std::hypot(r.x - x, r.y - y);
        if (d < bestD) { bestD = d; best = &r; }
    }
    return best;
}

bool Simulation::canAfford(int owner, const Cost& c) const {
    const PlayerState& p = players[owner];
    return p.food >= c.food - 0.01f && p.wood >= c.wood - 0.01f && p.coin >= c.coin - 0.01f;
}
void Simulation::spend(int owner, const Cost& c) {
    PlayerState& p = players[owner];
    p.food = std::max(0.0f, p.food - c.food);
    p.wood = std::max(0.0f, p.wood - c.wood);
    p.coin = std::max(0.0f, p.coin - c.coin);
}
void Simulation::addRes(int owner, float f, float w, float c, bool track) {
    if (owner < 0 || owner > 1) return;
    PlayerState& p = players[owner];
    p.food += f; p.wood += w; p.coin += c;
    if (track) { p.statFood += f; p.statWood += w; p.statCoin += c; }
}
void Simulation::addXP(int owner, float amount, float wx, float wy) {
    if (owner < 0 || owner > 1) return;
    PlayerState& p = players[owner];
    float gain = amount * CIV_DEFS[(int)p.civId].xpMult;
    p.xp += gain;
    if (owner == 0 && wx >= 0 && gain >= 15.0f) {
        char buf[32]; std::snprintf(buf, sizeof(buf), "+%d XP", (int)std::round(gain));
        spawnFloatText(wx, wy, buf, {0.98f, 0.85f, 0.38f});
    }
    while (p.xp >= p.xpNext) {
        p.xp -= p.xpNext;
        p.shipmentsEarned++;
        p.shipmentsAvailable++;
        p.xpNext = xpNeededForShipment(p.shipmentsEarned);
        if (owner == 0) {
            playSfx(SoundId::ShipmentReady);
            notify("Поставка из Метрополии готова! Нажмите (H) или на флаг вверху слева.", 1);
        }
    }
}
void Simulation::recalcPop(int owner) {
    if (owner < 0 || owner > 1) return;
    PlayerState& p = players[owner];
    int used = 0, cap = 0;
    for (const auto& u : units) if (u.owner == owner) used += UNIT_DEFS[(int)u.type].pop;
    for (const auto& b : buildings) {
        if (b.owner == owner && b.built) {
            cap += BUILDING_DEFS[(int)b.type].popProvide;
            for (const auto& q : b.queue) if (!q.isUpgrade) used += UNIT_DEFS[q.id].pop;
        }
    }
    p.popUsed = used;
    p.popCap = std::clamp(cap, 10, POP_HARD_CAP);
}

// ----------------------------------------------------------------------------
// Placement & Player Orders
// ----------------------------------------------------------------------------
PlaceCheck Simulation::canPlaceBuilding(BuildingType type, int owner, float x, float y) const {
    const BuildingDef& def = BUILDING_DEFS[(int)type];
    if (players[owner].age < def.ageReq) return {false, x, y, -1, "Требуется более высокая Эпоха"};
    if (!canAfford(owner, getBuildingCost(type, owner))) return {false, x, y, -1, "Недостаточно ресурсов"};

    if (def.isTradingPost) {
        const TradeSocket* best = nullptr;
        float bestD = 5.5f;
        for (const auto& s : tradeSockets) {
            if (s.buildingId >= 0) continue;
            float d = std::hypot(s.x - x, s.y - y);
            if (d < bestD) { bestD = d; best = &s; }
        }
        if (!best) return {false, x, y, -1, "Ставьте Факторию на участок Торгового пути"};
        return {true, best->x, best->y, best->id, ""};
    }

    if (x < 3 || y < 3 || x > MAP_W - 4 || y > MAP_H - 4) return {false, x, y, -1, "Вне карты"};
    int r = static_cast<int>(std::ceil(def.size * 0.7f));
    for (int dy = -r; dy <= r; ++dy) {
        for (int dx = -r; dx <= r; ++dx) {
            int tx = static_cast<int>(x + dx), ty = static_cast<int>(y + dy);
            if (tx < 1 || ty < 1 || tx >= MAP_W - 1 || ty >= MAP_H - 1) return {false, x, y, -1, "Вне карты"};
            TerrainType t = tiles[ty * MAP_W + tx];
            if (t == TerrainType::Water || t == TerrainType::Ford || t == TerrainType::Road)
                return {false, x, y, -1, "Нельзя строить на воде или дороге"};
        }
    }
    for (const auto& b : buildings) {
        if (std::hypot(b.x - x, b.y - y) < b.size * 0.72f + def.size * 0.72f + 0.5f)
            return {false, x, y, -1, "Мешает другая постройка"};
    }
    for (const auto& res : resources) {
        if (res.kind != ResourceKind::Tree && res.kind != ResourceKind::Bison &&
            std::hypot(res.x - x, res.y - y) < def.size * 0.75f + res.radius + 0.4f)
            return {false, x, y, -1, "Мешает месторождение"};
    }
    return {true, x, y, -1, ""};
}

Building* Simulation::placeBuildingOrder(BuildingType type, int owner, float x, float y, const std::vector<int>& builderIds) {
    PlaceCheck chk = canPlaceBuilding(type, owner, x, y);
    if (!chk.ok) {
        if (owner == 0) { playSfx(SoundId::Error); notify(chk.reason, 2); }
        return nullptr;
    }
    spend(owner, getBuildingCost(type, owner));
    float bSize = BUILDING_DEFS[(int)type].size;
    resources.erase(std::remove_if(resources.begin(), resources.end(), [&](const ResourceNode& r) {
        return r.kind == ResourceKind::Tree && std::hypot(r.x - chk.snapX, r.y - chk.snapY) < bSize + 0.6f;
    }), resources.end());

    Building* b = spawnBuilding(type, owner, chk.snapX, chk.snapY, false, chk.socketId);
    int bid = b->id;
    for (int uid : builderIds) {
        Unit* u = findUnit(uid);
        if (u && u->owner == owner &&
            (u->type == UnitType::Settler || (u->type == UnitType::Explorer && (type == BuildingType::TradingPost || type == BuildingType::TownCenter)))) {
            orderBuild(uid, bid);
        }
    }
    if (owner == 0) playSfx(SoundId::Order);
    return findBuilding(bid);
}

void Simulation::orderMove(const std::vector<int>& ids, float x, float y, bool attackMove) {
    int count = static_cast<int>(ids.size());
    int cols = std::max(1, static_cast<int>(std::ceil(std::sqrt((float)count))));
    for (int i = 0; i < count; ++i) {
        Unit* u = findUnit(ids[i]);
        if (!u || u->incapacitated) continue;
        int row = i / cols, col = i % cols;
        float ox = (col - (cols - 1) * 0.5f) * 1.05f;
        float oy = (row - ((count - 1) / cols) * 0.5f) * 1.05f;
        u->state = attackMove ? UnitState::AttackMove : UnitState::Move;
        u->targetEntityId = -1; u->targetResId = -1; u->targetBuildingId = -1; u->targetTreasureId = -1;
        u->targetX = x + ox; u->targetY = y + oy;
        u->path = computePath(u->x, u->y, u->targetX, u->targetY);
    }
    spawnPulse(x, y, attackMove ? Vec3{0.92f, 0.3f, 0.25f} : Vec3{0.35f, 0.88f, 0.52f});
}

void Simulation::orderAttack(const std::vector<int>& ids, int targetId, bool isBuilding) {
    float tx = 0, ty = 0;
    if (isBuilding) {
        Building* b = findBuilding(targetId); if (!b) return;
        tx = b->x; ty = b->y;
    } else {
        Unit* t = findUnit(targetId); if (!t) return;
        tx = t->x; ty = t->y;
    }
    for (int uid : ids) {
        Unit* u = findUnit(uid);
        if (!u || u->incapacitated) continue;
        u->state = UnitState::Attack;
        u->targetEntityId = targetId;
        u->targetIsBuilding = isBuilding;
        u->targetResId = -1; u->targetBuildingId = -1; u->targetTreasureId = -1;
        u->path = computePath(u->x, u->y, tx, ty);
    }
    spawnPulse(tx, ty, {0.92f, 0.3f, 0.25f});
}

void Simulation::orderGather(const std::vector<int>& ids, int resId) {
    ResourceNode* res = findResource(resId);
    if (!res) return;
    for (int uid : ids) {
        Unit* u = findUnit(uid);
        if (!u || u->type != UnitType::Settler || u->incapacitated) continue;
        u->state = UnitState::Gather;
        u->targetResId = resId;
        u->lastResKind = res->kind;
        u->targetEntityId = -1; u->targetBuildingId = -1; u->targetTreasureId = -1;
        u->path = computePath(u->x, u->y, res->x, res->y);
    }
    spawnPulse(res->x, res->y, {0.96f, 0.72f, 0.25f});
}

void Simulation::orderWorkMill(const std::vector<int>& ids, int millId) {
    Building* b = findBuilding(millId);
    if (!b || !b->built) return;
    for (int uid : ids) {
        Unit* u = findUnit(uid);
        if (!u || u->type != UnitType::Settler || u->incapacitated) continue;
        u->state = UnitState::GatherMill;
        u->targetBuildingId = millId;
        u->targetResId = -1; u->targetEntityId = -1; u->targetTreasureId = -1;
        u->path = computePath(u->x, u->y, b->x, b->y);
    }
    spawnPulse(b->x, b->y, {0.96f, 0.72f, 0.25f});
}

void Simulation::orderBuild(int unitId, int buildingId) {
    Unit* u = findUnit(unitId);
    Building* b = findBuilding(buildingId);
    if (!u || !b || u->incapacitated) return;
    u->state = UnitState::Build;
    u->targetBuildingId = buildingId;
    u->targetEntityId = -1; u->targetResId = -1; u->targetTreasureId = -1;
    u->path = computePath(u->x, u->y, b->x, b->y);
}

void Simulation::orderClaimTreasure(int unitId, int treasureId) {
    Unit* u = findUnit(unitId);
    if (!u || u->incapacitated) return;
    for (const auto& tr : treasures) {
        if (tr.id == treasureId && !tr.claimed) {
            u->state = UnitState::ClaimTreasure;
            u->targetTreasureId = treasureId;
            u->targetEntityId = -1; u->targetResId = -1; u->targetBuildingId = -1;
            u->path = computePath(u->x, u->y, tr.x, tr.y);
            spawnPulse(tr.x, tr.y, {0.98f, 0.85f, 0.35f});
            return;
        }
    }
}

void Simulation::orderStop(const std::vector<int>& ids) {
    for (int uid : ids) {
        Unit* u = findUnit(uid);
        if (!u || u->incapacitated) continue;
        u->state = UnitState::Idle;
        u->path.clear();
        u->targetEntityId = -1; u->targetResId = -1; u->targetBuildingId = -1; u->targetTreasureId = -1;
    }
}

// ----------------------------------------------------------------------------
// Production, Market, Age-Up, Minutemen, Crackshot, Home City
// ----------------------------------------------------------------------------
bool Simulation::queueUnit(int buildingId, UnitType type) {
    Building* b = findBuilding(buildingId);
    if (!b || !b->built || b->queue.size() >= 6) return false;
    const UnitDef& def = UNIT_DEFS[(int)type];
    PlayerState& p = players[b->owner];
    if (p.age < def.ageReq) { if (b->owner == 0) { playSfx(SoundId::Error); notify("Требуется более высокая Эпоха!", 2); } return false; }
    if (p.popUsed + def.pop > p.popCap) { if (b->owner == 0) { playSfx(SoundId::Error); notify("Постройте больше Домов (лимит населения)!", 2); } return false; }
    if (!canAfford(b->owner, def.cost)) { if (b->owner == 0) { playSfx(SoundId::Error); notify("Недостаточно ресурсов!", 2); } return false; }
    spend(b->owner, def.cost);
    b->queue.push_back({false, (int)type, 0.0f, def.trainTime});
    recalcPop(b->owner);
    if (b->owner == 0) playSfx(SoundId::Click);
    return true;
}

bool Simulation::queueUpgrade(int buildingId, int upgradeId) {
    Building* b = findBuilding(buildingId);
    if (!b || !b->built || upgradeId < 0 || upgradeId >= 6) return false;
    PlayerState& p = players[b->owner];
    if (p.upgrades[upgradeId]) return false;
    for (const auto& q : b->queue) if (q.isUpgrade && q.id == upgradeId) return false;
    const UpgradeDef& u = UPGRADE_DEFS[upgradeId];
    if (p.age < u.ageReq || !canAfford(b->owner, u.cost)) { if (b->owner == 0) playSfx(SoundId::Error); return false; }
    spend(b->owner, u.cost);
    b->queue.push_back({true, upgradeId, 0.0f, u.time});
    if (b->owner == 0) playSfx(SoundId::Click);
    return true;
}

void Simulation::cancelQueueItem(int buildingId, int idx) {
    Building* b = findBuilding(buildingId);
    if (!b || idx < 0 || idx >= (int)b->queue.size()) return;
    QueueItem it = b->queue[idx];
    b->queue.erase(b->queue.begin() + idx);
    Cost c = it.isUpgrade ? UPGRADE_DEFS[it.id].cost : UNIT_DEFS[it.id].cost;
    addRes(b->owner, c.food, c.wood, c.coin, false);
    recalcPop(b->owner);
}

bool Simulation::marketTrade(int owner, int action) {
    PlayerState& p = players[owner];
    if (action == 0) { if (p.food < 100) { playSfx(SoundId::Error); return false; } p.food -= 100; p.coin += 80; }
    else if (action == 1) { if (p.coin < 115) { playSfx(SoundId::Error); return false; } p.coin -= 115; p.food += 100; }
    else if (action == 2) { if (p.wood < 100) { playSfx(SoundId::Error); return false; } p.wood -= 100; p.coin += 82; }
    else if (action == 3) { if (p.coin < 120) { playSfx(SoundId::Error); return false; } p.coin -= 120; p.wood += 100; }
    if (owner == 0) playSfx(SoundId::Click);
    return true;
}

bool Simulation::startAgeUp(int owner, int politicianId) {
    PlayerState& p = players[owner];
    if (p.age >= 3 || p.ageUp.active) return false;
    int nextAge = p.age + 1;
    if (!canAfford(owner, AGE_COSTS[nextAge])) {
        if (owner == 0) { playSfx(SoundId::Error); notify("Недостаточно ресурсов для перехода в Эпоху!", 2); }
        return false;
    }
    spend(owner, AGE_COSTS[nextAge]);
    const PoliticianDef& pol = POLITICIANS[std::clamp(politicianId, 0, 3)];
    p.ageUp = {true, nextAge, pol.id, 0.0f, AGE_TIMES[nextAge] * pol.timeMult};
    if (owner == 0) {
        playSfx(SoundId::Click);
        notify(std::string("Переход в ") + AGE_NAMES[nextAge] + " (" + pol.name + ")...", 0);
    }
    return true;
}

bool Simulation::callMinutemen(int owner) {
    PlayerState& p = players[owner];
    if (p.minutemenCd > 0) { if (owner == 0) { playSfx(SoundId::Error); notify("Ополчение ещё восстанавливается!", 2); } return false; }
    Cost c{150, 0, 150};
    if (!canAfford(owner, c)) { if (owner == 0) { playSfx(SoundId::Error); notify("Нужно 150 Еды и 150 Монет!", 2); } return false; }
    Building* tc = getTownCenter(owner);
    if (!tc) return false;
    float tcx = tc->x, tcy = tc->y;
    spend(owner, c);
    p.minutemenCd = 90.0f;
    for (int i = 0; i < 6; ++i) {
        float a = (i / 6.0f) * 2.0f * PI;
        spawnUnit(UnitType::Minuteman, owner, tcx + std::cos(a) * 3.2f, tcy + std::sin(a) * 3.2f);
    }
    if (owner == 0) { playSfx(SoundId::Bell); notify("К оружию! 6 Ополченцев призваны к Ратуше!", 1); }
    return true;
}

bool Simulation::ransomExplorer(int owner) {
    Unit* exp = nullptr;
    for (auto& u : units) if (u.owner == owner && u.type == UnitType::Explorer) { exp = &u; break; }
    if (!exp || !exp->incapacitated) return false;
    if (players[owner].coin < 100.0f) { if (owner == 0) { playSfx(SoundId::Error); notify("Нужно 100 Монет для выкупа!", 2); } return false; }
    players[owner].coin -= 100.0f;
    exp->incapacitated = false;
    exp->hp = exp->maxHp * 0.75f;
    exp->reviveProgress = 0;
    exp->state = UnitState::Idle;
    if (Building* tc = getTownCenter(owner)) { exp->x = tc->x + 2.8f; exp->y = tc->y - 2.2f; }
    if (owner == 0) { playSfx(SoundId::ShipmentArrive); notify("Исследователь выкуплен и вернулся к Ратуше!", 1); }
    return true;
}

bool Simulation::useCrackshot(int explorerId, int targetUnitId) {
    Unit* exp = findUnit(explorerId);
    if (!exp || exp->type != UnitType::Explorer || exp->incapacitated || exp->crackshotTimer > 0) return false;
    Unit* tgt = targetUnitId >= 0 ? findUnit(targetUnitId) : nullptr;
    if (!tgt) {
        float bestD = 11.0f;
        for (auto& u : units) {
            if (u.owner == exp->owner || u.incapacitated) continue;
            float d = std::hypot(u.x - exp->x, u.y - exp->y);
            if (d < bestD) { bestD = d; tgt = &u; }
        }
    }
    if (!tgt) { if (exp->owner == 0) notify("Нет цели в радиусе Меткого выстрела!", 2); return false; }
    float dist = std::hypot(tgt->x - exp->x, tgt->y - exp->y);
    if (dist > 10.2f) { if (exp->owner == 0) notify("Цель слишком далеко!", 2); return false; }

    float cdMult = (exp->owner >= 0 && players[exp->owner].civId == CivId::Spanish) ? 0.72f : 1.0f;
    exp->crackshotTimer = 20.0f * cdMult;
    exp->facing = std::atan2(tgt->y - exp->y, tgt->x - exp->x);
    exp->muzzleFlash = 0.25f;
    float dmg = 145.0f * CIV_DEFS[(int)players[exp->owner].civId].expMult;
    spawnMuzzleSmoke(exp->x, exp->y, exp->facing, true);
    projectiles.push_back({false, true, exp->owner, exp->x, exp->y, 1.0f, exp->x, exp->y, tgt->x, tgt->y, tgt->id, false, dmg, 0.0f, 0.0f, std::max(0.06f, dist / 38.0f)});
    if (exp->owner == 0) {
        playSfx(SoundId::Crackshot);
        spawnFloatText(exp->x, exp->y, "МЕТКИЙ ВЫСТРЕЛ!", {1.0f, 0.9f, 0.4f});
    }
    return true;
}

bool Simulation::sendHomeCityCard(int owner, int cardId) {
    if (cardId < 0 || cardId >= 12) return false;
    PlayerState& p = players[owner];
    const HomeCityCard& c = HC_CARDS[cardId];
    if (p.shipmentsAvailable <= 0 || p.age < c.ageReq || p.sentCards[cardId]) {
        if (owner == 0) playSfx(SoundId::Error);
        return false;
    }
    p.shipmentsAvailable--;
    p.sentCards[cardId] = true;
    p.statShipments++;
    p.shipmentQueue.push_back({cardId, 5.0f, 5.0f});
    if (owner == 0) {
        playSfx(SoundId::Click);
        notify(std::string("Поставка «") + c.name + "» отправлена из г. " + CIV_DEFS[(int)p.civId].homeCity + " (5с)...", 0);
    }
    return true;
}

void Simulation::deliverHomeCityCard(int owner, int cardId) {
    const HomeCityCard& c = HC_CARDS[cardId];
    PlayerState& p = players[owner];
    Building* tc = getTownCenter(owner);
    float sx = tc ? tc->x : (owner == 0 ? p0Base.x : p1Base.x);
    float sy = tc ? tc->y : (owner == 0 ? p0Base.y : p1Base.y);
    float rx = tc ? tc->rallyX : sx + 3.0f;
    float ry = tc ? tc->rallyY : sy - 3.0f;
    float dir = owner == 0 ? 1.0f : -1.0f;

    if (c.unitCount > 0) {
        std::vector<int> spawned;
        for (int i = 0; i < c.unitCount; ++i) {
            float a = (i / (float)std::max(1, c.unitCount)) * 4.4f - 0.7f;
            Unit* u = spawnUnit(c.unitType, owner, sx + std::cos(a) * 3.5f * dir, sy + std::sin(a) * 3.5f);
            if (u) spawned.push_back(u->id);
        }
        if (!spawned.empty()) orderMove(spawned, rx, ry, false);
    }
    if (c.crateAmount > 0) {
        ResourceNode* cr = spawnCrate(sx + dir * 2.6f, sy - dir * 2.6f, c.crateRes, c.crateAmount);
        int crId = cr->id;
        int tasked = 0;
        for (auto& u : units) {
            if (u.owner == owner && u.type == UnitType::Settler && u.state == UnitState::Idle && std::hypot(u.x - sx, u.y - sy) < 12.0f) {
                orderGather({u.id}, crId);
                if (++tasked >= 2) break;
            }
        }
    }
    if (c.woodTrickle > 0) p.woodTrickle += c.woodTrickle;
    if (c.gatherBoost > 1.0f) p.globalGatherMult *= c.gatherBoost;
    if (c.spawnFort) {
        Vec2 spot = findClearSpotNear(sx + dir * 6.5f, sy - dir * 5.5f, 9.0f, 2.5f);
        spawnBuilding(BuildingType::Fort, owner, spot.x, spot.y, true);
    }

    for (int i = 0; i < 20; ++i) {
        float a = (i / 20.0f) * 2.0f * PI;
        particles.push_back({ParticleKind::Spark, sx + std::cos(a) * 1.8f, sy + std::sin(a) * 1.8f, 0.5f,
                             std::cos(a) * 1.4f, std::sin(a) * 1.4f, 3.2f + rand01() * 2.0f, 0.9f, 0.9f, 0.22f});
    }
    if (owner == 0) {
        playSfx(SoundId::ShipmentArrive);
        notify(std::string("Прибыла поставка Метрополии: «") + c.name + "»!", 1);
        spawnFloatText(sx, sy, std::string("★ ") + c.name, {1.0f, 0.88f, 0.42f});
    }
}

void Simulation::applyPoliticianReward(int owner, int polId) {
    const PoliticianDef& pol = POLITICIANS[std::clamp(polId, 0, 3)];
    Building* tc = getTownCenter(owner);
    float sx = tc ? tc->x : (owner == 0 ? p0Base.x : p1Base.x);
    float sy = tc ? tc->y : (owner == 0 ? p0Base.y : p1Base.y);
    float dir = owner == 0 ? 1.0f : -1.0f;
    if (pol.crateWood > 0) spawnCrate(sx + dir * 2.5f, sy - dir * 2.5f, ResType::Wood, pol.crateWood);
    if (pol.crateCoin > 0) spawnCrate(sx + dir * 3.1f, sy - dir * 1.9f, ResType::Coin, pol.crateCoin);
    if (pol.freeOutpost) {
        Vec2 spot = findClearSpotNear(sx + dir * 7.2f, sy - dir * 4.5f, 8.0f, 1.5f);
        spawnBuilding(BuildingType::Outpost, owner, spot.x, spot.y, true);
    }
    for (int i = 0; i < pol.spawnCount; ++i) {
        float a = (i / (float)std::max(1, pol.spawnCount)) * 5.0f;
        spawnUnit(pol.spawnUnit, owner, sx + std::cos(a) * 3.5f, sy + std::sin(a) * 3.5f);
    }
    addXP(owner, 120.0f, sx, sy);
}

void Simulation::applyUpgrade(int owner, int upgId) {
    PlayerState& p = players[owner];
    if (p.upgrades[upgId]) return;
    p.upgrades[upgId] = true;
    if (upgId == 0) p.foodGatherMult *= 1.25f;
    else if (upgId == 1) p.woodGatherMult *= 1.25f;
    else if (upgId == 2) p.coinGatherMult *= 1.25f;
    else if (upgId == 3) p.infStatMult *= 1.20f;
    else if (upgId == 4) p.cavStatMult *= 1.20f;
    else if (upgId == 5) p.artStatMult *= 1.25f;
    for (auto& u : units) {
        if (u.owner != owner) continue;
        float ratio = u.hp / std::max(1.0f, u.maxHp);
        u.maxHp = getUnitMaxHp(u.type, owner);
        u.hp = std::min(u.maxHp, u.maxHp * ratio);
    }
    if (owner == 0) {
        playSfx(SoundId::ShipmentReady);
        notify(std::string("Изучено улучшение: ") + UPGRADE_DEFS[upgId].name + "!", 1);
    }
}

Vec2 Simulation::findClearSpotNear(float cx, float cy, float maxR, float rad) const {
    for (float r = 0; r <= maxR; r += 1.4f) {
        for (int a = 0; a < 12; ++a) {
            float ang = (a / 12.0f) * 2.0f * PI;
            float nx = cx + std::cos(ang) * r, ny = cy + std::sin(ang) * r;
            if (!isPointWalkable(nx, ny)) continue;
            TerrainType t = tiles[static_cast<int>(ny) * MAP_W + static_cast<int>(nx)];
            if (t == TerrainType::Water || t == TerrainType::Ford || t == TerrainType::Road) continue;
            bool blocked = false;
            for (const auto& b : buildings) if (std::hypot(b.x - nx, b.y - ny) < b.size + rad + 0.6f) { blocked = true; break; }
            if (!blocked) return {nx, ny};
        }
    }
    return findNearestWalkable(cx, cy, 8);
}

void Simulation::notify(const std::string& text, int kind) {
    notifications.insert(notifications.begin(), {text, kind, 6.5f});
    if (notifications.size() > 5) notifications.pop_back();
}
void Simulation::spawnFloatText(float x, float y, const std::string& text, Vec3 col) {
    floatingTexts.push_back({x, y, 1.4f, text, col, 1.5f, 1.5f});
}
void Simulation::spawnPulse(float x, float y, Vec3 col) {
    commandPulses.push_back({x, y, col, 0.55f, 0.55f});
}

// ----------------------------------------------------------------------------
// Main Simulation Tick
// ----------------------------------------------------------------------------
void Simulation::update(float rawDt) {
    if (paused || gameOver) return;
    float dt = std::min(rawDt, 0.05f) * speed;
    time += dt;
    if (cameraShake > 0) cameraShake = std::max(0.0f, cameraShake - dt * 16.0f);

    for (int pid = 0; pid < 2; ++pid) {
        PlayerState& p = players[pid];
        if (p.minutemenCd > 0) p.minutemenCd = std::max(0.0f, p.minutemenCd - dt);
        if (p.foodTrickle > 0 || p.woodTrickle > 0 || p.coinTrickle > 0)
            addRes(pid, p.foodTrickle * dt, p.woodTrickle * dt, p.coinTrickle * dt);
        if (p.xpTrickle > 0) addXP(pid, p.xpTrickle * dt);

        if (p.ageUp.active) {
            p.ageUp.progress += dt;
            if (p.ageUp.progress >= p.ageUp.duration) {
                int targetAge = p.ageUp.targetAge;
                int polId = p.ageUp.politicianId;
                p.age = targetAge;
                p.ageUp.active = false;
                applyPoliticianReward(pid, polId);
                if (pid == 0) {
                    playSfx(SoundId::AgeUp);
                    notify(std::string("Достигнута Эпоха ") + AGE_ROMAN[p.age] + ": " + AGE_NAMES[p.age] + "!", 1);
                } else {
                    notify(std::string("Противник перешёл в Эпоху ") + AGE_ROMAN[p.age] + "!", 3);
                }
            }
        }
        for (int i = (int)p.shipmentQueue.size() - 1; i >= 0; --i) {
            p.shipmentQueue[i].timer -= dt;
            if (p.shipmentQueue[i].timer <= 0) {
                int cid = p.shipmentQueue[i].cardId;
                p.shipmentQueue.erase(p.shipmentQueue.begin() + i);
                deliverHomeCityCard(pid, cid);
            }
        }
    }

    updateStagecoach(dt);
    updateBison(dt);
    updateBuildings(dt);
    updateUnits(dt);
    updateProjectiles(dt);
    updateVFX(dt);
    updateAI(dt);

    fogTimer_ += dt;
    if (fogTimer_ >= 0.16f) { fogTimer_ = 0; updateFog(); }

    for (int i = (int)notifications.size() - 1; i >= 0; --i) {
        notifications[i].ttl -= rawDt;
        if (notifications[i].ttl <= 0) notifications.erase(notifications.begin() + i);
    }
    checkVictory();
}

void Simulation::updateStagecoach(float dt) {
    if (tradeRoute.size() < 2) return;
    Vec2 a = tradeRoute[stagecoach.segIdx];
    Vec2 b = tradeRoute[stagecoach.segIdx + stagecoach.dir];
    float len = std::max(0.1f, std::hypot(b.x - a.x, b.y - a.y));
    stagecoach.t += (4.3f * dt) / len;
    if (stagecoach.t >= 1.0f) {
        stagecoach.t = 0;
        stagecoach.segIdx += stagecoach.dir;
        if (stagecoach.segIdx <= 0 || stagecoach.segIdx >= (int)tradeRoute.size() - 1) {
            stagecoach.dir *= -1;
            stagecoach.visitedIds.clear();
        }
    }
    Vec2 p1 = tradeRoute[stagecoach.segIdx];
    Vec2 p2 = tradeRoute[stagecoach.segIdx + stagecoach.dir];
    stagecoach.x = lerpf(p1.x, p2.x, stagecoach.t);
    stagecoach.y = lerpf(p1.y, p2.y, stagecoach.t);
    stagecoach.angle = std::atan2(p2.y - p1.y, p2.x - p1.x);

    for (const auto& bld : buildings) {
        if (bld.type != BuildingType::TradingPost || !bld.built) continue;
        if (std::find(stagecoach.visitedIds.begin(), stagecoach.visitedIds.end(), bld.id) != stagecoach.visitedIds.end()) continue;
        if (std::hypot(stagecoach.x - bld.x, stagecoach.y - bld.y) < 3.4f) {
            stagecoach.visitedIds.push_back(bld.id);
            if (bld.tradeMode == ResType::XP) {
                addXP(bld.owner, 110.0f, bld.x, bld.y);
            } else {
                addRes(bld.owner, bld.tradeMode == ResType::Food ? 95.0f : 0, bld.tradeMode == ResType::Wood ? 95.0f : 0, bld.tradeMode == ResType::Coin ? 95.0f : 0);
                if (bld.owner == 0) spawnFloatText(bld.x, bld.y, "+95 Рес.", {1.0f, 0.88f, 0.4f});
            }
            if (bld.owner == 0) playSfx(SoundId::Order, 0.6f);
        }
    }
}

void Simulation::updateBison(float dt) {
    for (auto& r : resources) {
        if (r.kind != ResourceKind::Bison) continue;
        r.wanderTimer -= dt;
        if (r.wanderTimer <= 0) {
            r.wanderTimer = 3.0f + rand01() * 5.0f;
            float a = rand01() * 2.0f * PI;
            r.vx = std::cos(a) * 0.35f; r.vy = std::sin(a) * 0.35f;
        }
        float nx = r.x + r.vx * dt, ny = r.y + r.vy * dt;
        if (isPointWalkable(nx, ny)) { r.x = nx; r.y = ny; } else { r.vx *= -1; r.vy *= -1; }
    }
}

void Simulation::updateBuildings(float dt) {
    size_t count = buildings.size();
    for (size_t i = 0; i < count; ++i) {
        Building& b = buildings[i];
        const BuildingDef& def = BUILDING_DEFS[(int)b.type];
        if (b.hitFlash > 0) b.hitFlash = std::max(0.0f, b.hitFlash - dt * 5.0f);
        if (b.type == BuildingType::Mill && b.built) b.windmillAngle += dt * 1.2f;
        if (!b.built) continue;

        if (b.hp < b.maxHp * 0.62f && rand01() < dt * 5.0f) {
            particles.push_back({ParticleKind::SmokeDark, b.x + (rand01() - 0.5f) * b.size * 0.6f, b.y + (rand01() - 0.5f) * b.size * 0.6f,
                                 1.4f, 0.25f, -0.15f, 1.4f, 1.4f, 1.4f, 0.45f});
            if (b.hp < b.maxHp * 0.4f && rand01() < 0.5f) {
                particles.push_back({ParticleKind::Fire, b.x + (rand01() - 0.5f) * b.size * 0.5f, b.y + (rand01() - 0.5f) * b.size * 0.5f,
                                     1.0f, 0, 0, 1.8f, 0.45f, 0.45f, 0.35f});
            }
        }

        if (!b.queue.empty()) {
            b.queue[0].progress += dt;
            if (b.queue[0].progress >= b.queue[0].duration) {
                QueueItem done = b.queue[0];
                b.queue.erase(b.queue.begin());
                int owner = b.owner;
                float bx = b.x, by = b.y, bsz = b.size, rx = b.rallyX, ry = b.rallyY;
                if (!done.isUpgrade) {
                    float ang = std::atan2(ry - by, rx - bx);
                    Unit* u = spawnUnit((UnitType)done.id, owner, bx + std::cos(ang) * (bsz + 0.9f), by + std::sin(ang) * (bsz + 0.9f));
                    if (u) {
                        players[owner].statTrained++;
                        addXP(owner, UNIT_DEFS[done.id].xpTrain);
                        if (std::hypot(rx - bx, ry - by) > bsz + 1.2f) orderMove({u->id}, rx, ry, false);
                    }
                } else {
                    applyUpgrade(owner, done.id);
                }
            }
        }

        if (def.attack > 0) {
            b.attackTimer = std::max(0.0f, b.attackTimer - dt);
            if (b.attackTimer <= 0) {
                int bestId = -1;
                float bestD = def.range, tx = 0, ty = 0;
                for (const auto& u : units) {
                    if (u.owner == b.owner || u.owner < 0 || u.incapacitated) continue;
                    float d = std::hypot(u.x - b.x, u.y - b.y);
                    if (d < bestD) { bestD = d; bestId = u.id; tx = u.x; ty = u.y; }
                }
                if (bestId >= 0) {
                    b.attackTimer = def.attackCd;
                    float spd = def.cannon ? 17.0f : 30.0f;
                    projectiles.push_back({def.cannon, false, b.owner, b.x, b.y, 1.8f, b.x, b.y, tx, ty, bestId, false, def.attack, def.splashRadius, 0.0f, std::max(0.08f, bestD / spd)});
                    spawnMuzzleSmoke(b.x, b.y, std::atan2(ty - b.y, tx - b.x), def.cannon);
                    if (b.owner == 0 || isPointVisible(b.x, b.y)) playSfx(def.cannon ? SoundId::Cannon : SoundId::Musket, 0.65f);
                }
            }
        }
    }
}

void Simulation::updateUnits(float dt) {
    for (size_t i = 0; i < units.size(); ++i) {
        Unit& u = units[i];
        const UnitDef& def = UNIT_DEFS[(int)u.type];
        if (u.attackTimer > 0) u.attackTimer = std::max(0.0f, u.attackTimer - dt);
        if (u.crackshotTimer > 0) u.crackshotTimer = std::max(0.0f, u.crackshotTimer - dt);
        if (u.hitFlash > 0) u.hitFlash = std::max(0.0f, u.hitFlash - dt * 6.0f);
        if (u.muzzleFlash > 0) u.muzzleFlash = std::max(0.0f, u.muzzleFlash - dt);

        if (def.hpDrain > 0 && u.hp > 1.0f) u.hp = std::max(1.0f, u.hp - def.hpDrain * dt);

        if (u.incapacitated) {
            bool allyNear = false;
            for (const auto& a : units) {
                if (a.owner == u.owner && a.id != u.id && !a.incapacitated && std::hypot(a.x - u.x, a.y - u.y) < 2.6f) { allyNear = true; break; }
            }
            if (allyNear) {
                u.reviveProgress += dt / 3.5f;
                if (u.reviveProgress >= 1.0f) {
                    u.incapacitated = false; u.reviveProgress = 0; u.hp = u.maxHp * 0.55f; u.state = UnitState::Idle;
                    if (u.owner == 0) { playSfx(SoundId::ShipmentArrive); notify("Исследователь спасён и вернулся в строй!", 1); }
                }
            } else {
                u.reviveProgress = std::max(0.0f, u.reviveProgress - dt * 0.25f);
            }
            continue;
        }

        if (u.owner == -1) { updateGuardian(u, dt); continue; }

        switch (u.state) {
            case UnitState::Gather: updateGather(u, dt); break;
            case UnitState::GatherMill: updateGatherMill(u, dt); break;
            case UnitState::Build: updateBuild(u, dt); break;
            case UnitState::ClaimTreasure: updateClaimTreasure(u, dt); break;
            case UnitState::Attack: updateAttack(u, dt); break;
            case UnitState::AttackMove: {
                bool isBld = false;
                int eid = findNearestEnemy(u, std::max(def.sight, def.range + 2.0f), false, isBld);
                if (eid >= 0) {
                    float tx = 0, ty = 0, tr = 0.4f;
                    if (isBld) { if (auto* b = findBuilding(eid)) { tx = b->x; ty = b->y; tr = b->size * 0.8f; } }
                    else { if (auto* e = findUnit(eid)) { tx = e->x; ty = e->y; tr = e->radius; } }
                    engageTarget(u, tx, ty, tr, eid, isBld, dt);
                } else if (followPath(u, def.speed, dt)) {
                    u.state = UnitState::Idle;
                }
                break;
            }
            case UnitState::Move:
                if (followPath(u, def.speed, dt)) u.state = UnitState::Idle;
                break;
            default: {
                float aggroR = (u.type == UnitType::Settler) ? 4.2f : (u.holdStance ? def.range : std::max(def.range + 1.5f, 7.5f));
                bool isBld = false;
                int eid = findNearestEnemy(u, aggroR, u.type == UnitType::Settler, isBld);
                if (eid >= 0) {
                    float tx = 0, ty = 0, tr = 0.4f;
                    if (isBld) { if (auto* b = findBuilding(eid)) { tx = b->x; ty = b->y; tr = b->size * 0.8f; } }
                    else { if (auto* e = findUnit(eid)) { tx = e->x; ty = e->y; tr = e->radius; } }
                    if (u.holdStance || u.type == UnitType::Settler) {
                        if (std::hypot(tx - u.x, ty - u.y) <= def.range + tr) fireOrStrike(u, eid, isBld, tx, ty, tr);
                    } else {
                        engageTarget(u, tx, ty, tr, eid, isBld, dt);
                    }
                }
                break;
            }
        }
    }
    applySeparation(dt);
    cleanupDead();
}

void Simulation::updateGuardian(Unit& u, float dt) {
    const UnitDef& def = UNIT_DEFS[(int)u.type];
    float dh = std::hypot(u.x - u.homeX, u.y - u.homeY);
    if (dh > 9.5f) { u.targetEntityId = -1; moveToward(u, u.homeX, u.homeY, def.speed, dt); return; }
    Unit* tgt = u.targetEntityId >= 0 ? findUnit(u.targetEntityId) : nullptr;
    if (tgt && (tgt->incapacitated || std::hypot(tgt->x - u.homeX, tgt->y - u.homeY) > 9.5f)) { tgt = nullptr; u.targetEntityId = -1; }
    if (!tgt) {
        float bestD = def.sight;
        for (auto& o : units) {
            if (o.owner < 0 || o.incapacitated) continue;
            float d = std::hypot(o.x - u.x, o.y - u.y);
            if (d < bestD) { bestD = d; tgt = &o; }
        }
        if (tgt) u.targetEntityId = tgt->id;
    }
    if (tgt) engageTarget(u, tgt->x, tgt->y, tgt->radius, tgt->id, false, dt);
    else if (dh > 2.2f) moveToward(u, u.homeX, u.homeY, def.speed * 0.6f, dt);
}

void Simulation::updateGather(Unit& u, float dt) {
    ResourceNode* res = findResource(u.targetResId);
    if (!res || res->amount <= 0.01f) {
        res = findNearestResource(u.x, u.y, u.lastResKind, 16.0f);
        if (!res) { u.state = UnitState::Idle; return; }
        u.targetResId = res->id;
        u.path = computePath(u.x, u.y, res->x, res->y);
    }
    const UnitDef& def = UNIT_DEFS[(int)u.type];
    float dist = std::hypot(res->x - u.x, res->y - u.y);
    float reach = (res->kind == ResourceKind::Bison) ? 3.5f : (res->radius + u.radius + 0.95f);
    if (dist > reach) {
        if (u.path.empty()) u.path = computePath(u.x, u.y, res->x, res->y);
        followPath(u, def.speed, dt);
    } else {
        u.path.clear();
        u.facing = std::atan2(res->y - u.y, res->x - u.x);
        u.animPhase += dt * 7.0f;
        const PlayerState& p = players[u.owner];
        float base = 9.0f;
        if (res->kind == ResourceKind::Bison) base = 11.2f;
        else if (res->kind == ResourceKind::Berries) base = 8.4f;
        else if (res->kind == ResourceKind::Tree) base = 8.0f;
        else if (res->kind == ResourceKind::Mine) base = 9.2f;
        else if (res->kind == ResourceKind::Crate) base = 58.0f;
        float mult = p.globalGatherMult * (res->resType == ResType::Food ? p.foodGatherMult : res->resType == ResType::Wood ? p.woodGatherMult : p.coinGatherMult);
        if (p.isAI) mult *= (difficulty == Difficulty::Easy ? 0.72f : difficulty == Difficulty::Medium ? 0.96f : 1.24f);
        float amt = std::min(res->amount, base * mult * dt);
        res->amount -= amt;
        addRes(u.owner, res->resType == ResType::Food ? amt : 0, res->resType == ResType::Wood ? amt : 0, res->resType == ResType::Coin ? amt : 0);
        addXP(u.owner, amt * 0.045f);
        u.gatherPopAcc += amt;
        if (u.gatherPopAcc >= 14.0f) {
            int shown = (int)std::round(u.gatherPopAcc);
            u.gatherPopAcc = 0;
            if (u.owner == 0) {
                char buf[24]; std::snprintf(buf, sizeof(buf), "+%d", shown);
                Vec3 col = res->resType == ResType::Food ? Vec3{1.0f,0.62f,0.38f} : res->resType == ResType::Wood ? Vec3{0.58f,0.82f,0.44f} : Vec3{0.98f,0.84f,0.36f};
                spawnFloatText(res->x, res->y, buf, col);
                if (isPointVisible(u.x, u.y)) playSfx(SoundId::Gather, 0.45f);
            }
        }
        if (res->amount <= 0.01f) {
            int deadId = res->id;
            resources.erase(std::remove_if(resources.begin(), resources.end(), [&](const ResourceNode& n){ return n.id == deadId; }), resources.end());
        }
    }
}

void Simulation::updateGatherMill(Unit& u, float dt) {
    Building* mill = findBuilding(u.targetBuildingId);
    if (!mill || !mill->built) { u.state = UnitState::Idle; return; }
    float dist = std::hypot(mill->x - u.x, mill->y - u.y);
    if (dist > mill->size + 1.1f) {
        if (u.path.empty()) u.path = computePath(u.x, u.y, mill->x, mill->y);
        followPath(u, UNIT_DEFS[(int)u.type].speed, dt);
    } else {
        u.path.clear();
        u.facing = std::atan2(mill->y - u.y, mill->x - u.x);
        u.animPhase += dt * 6.0f;
        const PlayerState& p = players[u.owner];
        float amt = 8.6f * p.globalGatherMult * p.foodGatherMult * dt;
        addRes(u.owner, amt, 0, 0);
        addXP(u.owner, amt * 0.045f);
        u.gatherPopAcc += amt;
        if (u.gatherPopAcc >= 16.0f) {
            int shown = (int)std::round(u.gatherPopAcc); u.gatherPopAcc = 0;
            if (u.owner == 0) { char buf[24]; std::snprintf(buf, sizeof(buf), "+%d", shown); spawnFloatText(mill->x, mill->y, buf, {1.0f,0.62f,0.38f}); }
        }
    }
}

void Simulation::updateBuild(Unit& u, float dt) {
    Building* b = findBuilding(u.targetBuildingId);
    if (!b || (b->built && b->hp >= b->maxHp)) { u.state = UnitState::Idle; return; }
    float dist = std::hypot(b->x - u.x, b->y - u.y);
    if (dist > b->size + u.radius + 0.9f) {
        if (u.path.empty()) u.path = computePath(u.x, u.y, b->x, b->y);
        followPath(u, UNIT_DEFS[(int)u.type].speed, dt);
    } else {
        u.path.clear();
        u.facing = std::atan2(b->y - u.y, b->x - u.x);
        u.animPhase += dt * 9.0f;
        if (!b->built) {
            float step = dt / std::max(1.0f, BUILDING_DEFS[(int)b->type].buildTime);
            b->buildProgress = std::min(1.0f, b->buildProgress + step);
            b->hp = std::min(b->maxHp, b->hp + b->maxHp * step * 0.92f);
            if (u.owner == 0 && rand01() < dt * 2.5f) playSfx(SoundId::Build, 0.45f);
            if (b->buildProgress >= 1.0f) {
                b->built = true; b->hp = b->maxHp;
                u.state = UnitState::Idle;
                onBuildingCompleted(*b);
            }
        } else {
            b->hp = std::min(b->maxHp, b->hp + 55.0f * dt);
            if (b->hp >= b->maxHp) u.state = UnitState::Idle;
        }
    }
}

void Simulation::onBuildingCompleted(Building& b) {
    int owner = b.owner;
    BuildingType bType = b.type;
    float bx = b.x, by = b.y;
    players[owner].statBuilt++;
    recalcPop(owner);
    addXP(owner, BUILDING_DEFS[(int)bType].xpBuild, bx, by);
    if (bType == BuildingType::House && CIV_DEFS[(int)players[owner].civId].manorSettler && players[owner].popUsed < players[owner].popCap) {
        spawnUnit(UnitType::Settler, owner, bx + 1.6f, by + 1.2f);
        if (owner == 0) spawnFloatText(bx, by, "+1 Поселенец (Усадьба)", {1.0f, 0.88f, 0.44f});
    }
    if (owner == 0) playSfx(SoundId::Order, 0.8f);
}

void Simulation::updateClaimTreasure(Unit& u, float dt) {
    TreasureSite* tr = nullptr;
    for (auto& t : treasures) if (t.id == u.targetTreasureId) { tr = &t; break; }
    if (!tr || tr->claimed) { u.state = UnitState::Idle; return; }

    int closestG = -1;
    float bestGD = 999.0f, gx = 0, gy = 0, gr = 0.4f;
    for (int gid : tr->guardianIds) {
        if (Unit* g = findUnit(gid)) {
            if (g->hp > 0) {
                float d = std::hypot(g->x - u.x, g->y - u.y);
                if (d < bestGD) { bestGD = d; closestG = g->id; gx = g->x; gy = g->y; gr = g->radius; }
            }
        }
    }
    float dist = std::hypot(tr->x - u.x, tr->y - u.y);
    if (closestG >= 0 && dist < 8.5f) {
        engageTarget(u, gx, gy, gr, closestG, false, dt);
        return;
    }
    if (dist > 1.7f) {
        if (u.path.empty()) u.path = computePath(u.x, u.y, tr->x, tr->y);
        followPath(u, UNIT_DEFS[(int)u.type].speed, dt);
    } else if (closestG < 0) {
        tr->claimed = true;
        players[u.owner].statTreasures++;
        addRes(u.owner, tr->food, tr->wood, tr->coin);
        addXP(u.owner, tr->xp, tr->x, tr->y);
        if (u.owner == 0) {
            playSfx(SoundId::Treasure);
            notify(std::string("Сокровище захвачено: ") + tr->name + "!", 1);
            spawnFloatText(tr->x, tr->y, tr->name, {1.0f, 0.9f, 0.4f});
        }
        u.state = UnitState::Idle;
    }
}

void Simulation::updateAttack(Unit& u, float dt) {
    float tx = 0, ty = 0, tr = 0.4f;
    bool valid = false;
    if (u.targetIsBuilding) {
        if (Building* b = findBuilding(u.targetEntityId)) { if (b->hp > 0) { tx = b->x; ty = b->y; tr = b->size * 0.8f; valid = true; } }
    } else {
        if (Unit* e = findUnit(u.targetEntityId)) { if (e->hp > 0 && !e->incapacitated) { tx = e->x; ty = e->y; tr = e->radius; valid = true; } }
    }
    if (!valid) {
        bool isB = false;
        int next = findNearestEnemy(u, 9.5f, false, isB);
        if (next >= 0) { u.targetEntityId = next; u.targetIsBuilding = isB; }
        else { u.targetEntityId = -1; u.state = UnitState::Idle; }
        return;
    }
    engageTarget(u, tx, ty, tr, u.targetEntityId, u.targetIsBuilding, dt);
}

void Simulation::engageTarget(Unit& u, float tx, float ty, float tRad, int tId, bool isBld, float dt) {
    const UnitDef& def = UNIT_DEFS[(int)u.type];
    float dist = std::hypot(tx - u.x, ty - u.y);
    if (dist > def.range + tRad) {
        if (u.path.empty() || std::hypot(u.path.back().x - tx, u.path.back().y - ty) > 2.2f) {
            u.path = computePath(u.x, u.y, tx, ty);
        }
        followPath(u, def.speed, dt);
    } else if (def.minRange > 0 && dist < def.minRange && !isBld) {
        float ang = std::atan2(u.y - ty, u.x - tx);
        moveToward(u, u.x + std::cos(ang) * 2.0f, u.y + std::sin(ang) * 2.0f, def.speed * 0.75f, dt);
    } else {
        u.path.clear();
        fireOrStrike(u, tId, isBld, tx, ty, tRad);
    }
}

void Simulation::fireOrStrike(Unit& u, int tId, bool isBld, float tx, float ty, float tRad) {
    u.facing = std::atan2(ty - u.y, tx - u.x);
    if (u.attackTimer > 0) return;
    const UnitDef& def = UNIT_DEFS[(int)u.type];
    float dist = std::hypot(tx - u.x, ty - u.y);
    bool useMelee = def.meleeOnly || (def.meleeSwitchDist > 0 && dist <= def.meleeSwitchDist + tRad);
    u.attackTimer = useMelee ? (def.attackCd * 0.72f) : def.attackCd;

    float dmg = getUnitAttack(u.type, u.owner, useMelee);
    float mult = 1.0f;
    if (isBld) {
        mult = def.bonusVsBuilding;
    } else if (Unit* tu = findUnit(tId)) {
        const UnitDef& td = UNIT_DEFS[(int)tu->type];
        if (td.isCavalry && (useMelee || def.meleeOnly)) mult = std::max(mult, def.bonusVsCav);
        if (td.isHeavyInf) mult = std::max(mult, def.bonusVsHeavyInf);
        if (td.isLightInf) mult = std::max(mult, def.bonusVsLightInf);
        if (td.isArtillery) mult = std::max(mult, def.bonusVsArtillery);
        if (td.isHeavyInf || td.isLightInf) mult = std::max(mult, def.bonusVsInf);
    }
    dmg *= mult;

    if (useMelee) {
        u.animPhase += 1.8f;
        if (isBld) { if (Building* b = findBuilding(tId)) applyDamageToBuilding(*b, dmg, u.owner); }
        else { if (Unit* e = findUnit(tId)) applyDamageToUnit(*e, dmg, u.owner, u.x, u.y, false); }
        if (u.owner == 0 || isPointVisible(u.x, u.y)) playSfx(SoundId::Melee, 0.65f);
        particles.push_back({ParticleKind::Spark, (u.x + tx) * 0.5f, (u.y + ty) * 0.5f, 0.9f, (rand01()-0.5f)*1.5f, (rand01()-0.5f)*1.5f, 1.5f, 0.22f, 0.22f, 0.16f});
    } else if (def.cannon) {
        u.muzzleFlash = 0.22f;
        spawnMuzzleSmoke(u.x, u.y, u.facing, true);
        float splash = def.splashRadius * ((u.owner >= 0 && players[u.owner].upgrades[5]) ? 1.2f : 1.0f);
        projectiles.push_back({true, false, u.owner, u.x, u.y, 0.8f, u.x, u.y, tx, ty, tId, isBld, dmg, splash, 0.0f, std::max(0.18f, dist / 17.5f)});
        if (u.owner == 0 || isPointVisible(u.x, u.y)) playSfx(SoundId::Cannon, 0.9f);
    } else {
        u.muzzleFlash = 0.16f;
        spawnMuzzleSmoke(u.x, u.y, u.facing, false);
        projectiles.push_back({false, false, u.owner, u.x, u.y, 0.9f, u.x, u.y, tx, ty, tId, isBld, dmg, 0.0f, 0.0f, std::max(0.05f, dist / 32.0f)});
        if (u.owner == 0 || isPointVisible(u.x, u.y)) playSfx(SoundId::Musket, 0.65f);
    }
}

void Simulation::spawnMuzzleSmoke(float x, float y, float angle, bool heavy) {
    int n = heavy ? 8 : 3;
    for (int i = 0; i < n; ++i) {
        particles.push_back({
            ParticleKind::SmokeWhite,
            x + std::cos(angle) * 0.6f + (rand01() - 0.5f) * 0.3f,
            y + std::sin(angle) * 0.6f + (rand01() - 0.5f) * 0.3f,
            0.9f + rand01() * 0.25f,
            std::cos(angle) * (heavy ? 1.8f : 1.0f) + 0.3f,
            std::sin(angle) * (heavy ? 1.8f : 1.0f) - 0.15f,
            0.6f + rand01() * 0.7f,
            heavy ? 1.8f : 1.25f, heavy ? 1.8f : 1.25f,
            heavy ? (0.55f + rand01() * 0.3f) : (0.34f + rand01() * 0.18f)
        });
    }
}

void Simulation::updateProjectiles(float dt) {
    for (int i = (int)projectiles.size() - 1; i >= 0; --i) {
        Projectile& pr = projectiles[i];
        pr.t += dt / std::max(0.02f, pr.totalTime);
        if (!pr.isCannon && pr.targetId >= 0) {
            if (pr.targetIsBuilding) { if (auto* b = findBuilding(pr.targetId)) { pr.targetX = b->x; pr.targetY = b->y; } }
            else { if (auto* e = findUnit(pr.targetId)) { pr.targetX = e->x; pr.targetY = e->y; } }
        }
        float c = std::min(1.0f, pr.t);
        pr.x = lerpf(pr.startX, pr.targetX, c);
        pr.y = lerpf(pr.startY, pr.targetY, c);
        if (pr.isCannon) {
            float d = std::hypot(pr.targetX - pr.startX, pr.targetY - pr.startY);
            pr.z = 0.8f * (1.0f - c) + std::sin(c * PI) * std::min(3.5f, d * 0.28f);
            if (rand01() < 0.6f) {
                particles.push_back({ParticleKind::SmokeWhite, pr.x, pr.y, pr.z, 0.1f, -0.1f, 0.2f, 0.45f, 0.45f, 0.18f});
            }
        }
        if (pr.t >= 1.0f) {
            if (pr.splash > 0.0f) {
                craters.push_back({pr.targetX, pr.targetY, pr.splash * 0.55f, 22.0f});
                if (craters.size() > 40) craters.erase(craters.begin());
                if (isPointVisible(pr.targetX, pr.targetY)) {
                    playSfx(SoundId::Explosion, 0.85f);
                    cameraShake = std::min(8.0f, cameraShake + 3.8f);
                }
                for (int k = 0; k < 14; ++k) {
                    float a = rand01() * 2.0f * PI, spd = 1.2f + rand01() * 3.0f;
                    ParticleKind pk = k < 5 ? ParticleKind::Fire : k < 10 ? ParticleKind::SmokeDark : ParticleKind::Debris;
                    particles.push_back({pk, pr.targetX, pr.targetY, 0.4f, std::cos(a)*spd, std::sin(a)*spd, 2.2f + rand01()*2.8f,
                                         k < 5 ? 0.42f : 1.15f, k < 5 ? 0.42f : 1.15f, k < 10 ? 0.52f : 0.22f});
                }
                for (auto& u : units) {
                    if (u.owner == pr.owner || u.incapacitated) continue;
                    float d = std::hypot(u.x - pr.targetX, u.y - pr.targetY);
                    if (d <= pr.splash) {
                        float falloff = 1.0f - (d / pr.splash) * 0.55f;
                        applyDamageToUnit(u, pr.dmg * falloff, pr.owner, pr.targetX, pr.targetY, true);
                    }
                }
                for (auto& b : buildings) {
                    if (b.owner == pr.owner) continue;
                    if (std::hypot(b.x - pr.targetX, b.y - pr.targetY) <= pr.splash + b.size * 0.7f) {
                        applyDamageToBuilding(b, pr.dmg, pr.owner);
                    }
                }
            } else {
                if (pr.targetIsBuilding) { if (auto* b = findBuilding(pr.targetId)) applyDamageToBuilding(*b, pr.dmg, pr.owner); }
                else { if (auto* e = findUnit(pr.targetId)) applyDamageToUnit(*e, pr.dmg, pr.owner, pr.startX, pr.startY, false); }
            }
            projectiles.erase(projectiles.begin() + i);
        }
    }
}

void Simulation::applyDamageToUnit(Unit& target, float dmg, int attackerOwner, float srcX, float srcY, bool knockback) {
    if (target.hp <= 0 || target.incapacitated) return;
    target.hp -= dmg;
    target.hitFlash = 1.0f;
    if (knockback && (UNIT_DEFS[(int)target.type].isHeavyInf || UNIT_DEFS[(int)target.type].isLightInf)) {
        float ang = std::atan2(target.y - srcY, target.x - srcX);
        float nx = target.x + std::cos(ang) * 0.9f, ny = target.y + std::sin(ang) * 0.9f;
        if (isPointWalkable(nx, ny)) { target.x = nx; target.y = ny; }
    }
    if (target.owner == 0 && attackerOwner != 0 && time - players[0].lastAttackAlert > 14.0f) {
        players[0].lastAttackAlert = time;
        playSfx(SoundId::Alert);
        notify("Ваша колония под атакой!", 3);
    }
    if (UNIT_DEFS[(int)target.type].isHero && target.hp <= 0) {
        target.hp = 1.0f; target.incapacitated = true; target.state = UnitState::Incapacitated; target.path.clear();
        if (target.owner == 0) { playSfx(SoundId::Alert); notify("Исследователь ранен! Подведите союзника или выкупите в Ратуше.", 3); }
        return;
    }
    if (target.hp <= 0) {
        target.hp = 0;
        if (attackerOwner >= 0) {
            addXP(attackerOwner, UNIT_DEFS[(int)target.type].xpKill, target.x, target.y);
            players[attackerOwner].statKills++;
        }
        if (target.owner >= 0) players[target.owner].statLost++;
    }
}

void Simulation::applyDamageToBuilding(Building& target, float dmg, int attackerOwner) {
    if (target.hp <= 0) return;
    target.hp -= dmg;
    target.hitFlash = 1.0f;
    if (target.owner == 0 && attackerOwner != 0 && time - players[0].lastAttackAlert > 14.0f) {
        players[0].lastAttackAlert = time;
        playSfx(SoundId::Alert);
        notify("Ваше здание под атакой!", 3);
    }
    if (target.hp <= 0) {
        target.hp = 0;
        if (attackerOwner >= 0) addXP(attackerOwner, BUILDING_DEFS[(int)target.type].xpKill, target.x, target.y);
        spawnBuildingCollapse(target);
    }
}

void Simulation::spawnBuildingCollapse(const Building& b) {
    if (isPointVisible(b.x, b.y)) {
        playSfx(SoundId::Explosion, 1.0f);
        cameraShake = std::min(10.0f, cameraShake + 5.5f);
    }
    craters.push_back({b.x, b.y, b.size * 0.9f, 45.0f});
    for (int i = 0; i < 24; ++i) {
        float a = rand01() * 2.0f * PI, spd = 1.4f + rand01() * 3.8f;
        ParticleKind pk = i < 14 ? ParticleKind::Debris : i < 20 ? ParticleKind::SmokeDark : ParticleKind::Fire;
        particles.push_back({pk, b.x + (rand01()-0.5f)*b.size, b.y + (rand01()-0.5f)*b.size, 0.8f + rand01()*1.2f,
                             std::cos(a)*spd, std::sin(a)*spd, 2.5f + rand01()*3.6f, i < 20 ? 1.5f : 0.55f, i < 20 ? 1.5f : 0.55f,
                             i < 14 ? 0.24f : 0.65f});
    }
}

void Simulation::cleanupDead() {
    bool changed = false;
    size_t uBefore = units.size();
    units.erase(std::remove_if(units.begin(), units.end(), [](const Unit& u) { return u.hp <= 0 && !u.incapacitated; }), units.end());
    if (units.size() != uBefore) changed = true;

    for (auto& b : buildings) {
        if (b.hp <= 0 && b.socketId >= 0) {
            for (auto& s : tradeSockets) if (s.id == b.socketId) s.buildingId = -1;
        }
    }
    size_t bBefore = buildings.size();
    buildings.erase(std::remove_if(buildings.begin(), buildings.end(), [](const Building& b) { return b.hp <= 0; }), buildings.end());
    if (buildings.size() != bBefore) changed = true;
    if (changed) { recalcPop(0); recalcPop(1); }
}

bool Simulation::followPath(Unit& u, float speed, float dt) {
    if (u.path.empty()) return true;
    Vec2 wp = u.path.front();
    if (std::hypot(wp.x - u.x, wp.y - u.y) < 0.35f) {
        u.path.erase(u.path.begin());
        return u.path.empty();
    }
    moveToward(u, wp.x, wp.y, speed, dt);
    return false;
}

void Simulation::moveToward(Unit& u, float tx, float ty, float speed, float dt) {
    float dx = tx - u.x, dy = ty - u.y;
    float d = std::hypot(dx, dy);
    if (d < 0.01f) return;
    float step = std::min(d, speed * dt);
    float nx = u.x + (dx / d) * step, ny = u.y + (dy / d) * step;
    u.facing = std::atan2(dy, dx);
    u.animPhase += dt * speed * 2.6f;
    if (isPointWalkable(nx, ny)) { u.x = nx; u.y = ny; }
    else if (isPointWalkable(nx, u.y)) u.x = nx;
    else if (isPointWalkable(u.x, ny)) u.y = ny;
}

void Simulation::applySeparation(float dt) {
    for (size_t i = 0; i < units.size(); ++i) {
        Unit& a = units[i];
        if (a.incapacitated) continue;
        float px = 0, py = 0;
        for (size_t j = i + 1; j < units.size(); ++j) {
            Unit& b = units[j];
            if (b.incapacitated) continue;
            float dx = a.x - b.x, dy = a.y - b.y;
            float minD = a.radius + b.radius + 0.14f;
            float d2 = dx * dx + dy * dy;
            if (d2 < minD * minD && d2 > 1e-5f) {
                float d = std::sqrt(d2);
                float push = ((minD - d) / minD) * 2.4f * dt;
                float ux = (dx / d) * push, uy = (dy / d) * push;
                px += ux; py += uy;
                if (isPointWalkable(b.x - ux, b.y - uy)) { b.x -= ux; b.y -= uy; }
            }
        }
        for (const auto& bld : buildings) {
            float dx = a.x - bld.x, dy = a.y - bld.y;
            float minD = a.radius + bld.size * 0.72f;
            float d2 = dx * dx + dy * dy;
            if (d2 < minD * minD && d2 > 1e-4f) {
                float d = std::sqrt(d2);
                float push = (minD - d) * 0.65f;
                px += (dx / d) * push; py += (dy / d) * push;
            }
        }
        if ((px != 0 || py != 0) && isPointWalkable(a.x + px, a.y + py)) { a.x += px; a.y += py; }
    }
}

void Simulation::updateVFX(float dt) {
    for (int i = (int)particles.size() - 1; i >= 0; --i) {
        auto& pt = particles[i];
        pt.life -= dt;
        if (pt.life <= 0) { particles.erase(particles.begin() + i); continue; }
        pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
        if (pt.kind == ParticleKind::Debris) {
            pt.vz -= 9.5f * dt;
            if (pt.z < 0.05f) { pt.z = 0.05f; pt.vx *= 0.4f; pt.vy *= 0.4f; pt.vz *= -0.3f; }
        }
    }
    for (int i = (int)floatingTexts.size() - 1; i >= 0; --i) {
        floatingTexts[i].life -= dt; floatingTexts[i].z += 1.2f * dt;
        if (floatingTexts[i].life <= 0) floatingTexts.erase(floatingTexts.begin() + i);
    }
    for (int i = (int)commandPulses.size() - 1; i >= 0; --i) {
        commandPulses[i].life -= dt;
        if (commandPulses[i].life <= 0) commandPulses.erase(commandPulses.begin() + i);
    }
    for (int i = (int)craters.size() - 1; i >= 0; --i) {
        craters[i].life -= dt;
        if (craters[i].life <= 0) craters.erase(craters.begin() + i);
    }
}

int Simulation::findNearestEnemy(const Unit& u, float maxR, bool unitsOnly, bool& outIsBuilding) {
    int bestId = -1;
    float bestD = maxR;
    outIsBuilding = false;
    for (const auto& o : units) {
        if (o.owner == u.owner || o.incapacitated || o.hp <= 0) continue;
        float d = std::hypot(o.x - u.x, o.y - u.y);
        if (o.owner == -1 && d > 5.5f) continue;
        if (d < bestD) { bestD = d; bestId = o.id; }
    }
    if (bestId < 0 && !unitsOnly) {
        for (const auto& b : buildings) {
            if (b.owner == u.owner || b.hp <= 0) continue;
            float d = std::hypot(b.x - u.x, b.y - u.y) - b.size * 0.5f;
            if (d < bestD) { bestD = d; bestId = b.id; outIsBuilding = true; }
        }
    }
    return bestId;
}

// ----------------------------------------------------------------------------
// Skirmish AI Commander (Team 1)
// ----------------------------------------------------------------------------
void Simulation::updateAI(float dt) {
    aiThinkTimer_ -= dt;
    aiAttackTimer_ -= dt;

    if (aiThinkTimer_ <= 0) {
        aiThinkTimer_ = 2.0f;
        Building* tc = getTownCenter(1);
        if (!tc) return;
        Building tcCopy = *tc;
        PlayerState& p = players[1];

        std::vector<int> settlers, military;
        int idleExp = -1;
        for (const auto& u : units) {
            if (u.owner != 1 || u.incapacitated) continue;
            if (u.type == UnitType::Settler) settlers.push_back(u.id);
            else if (u.type == UnitType::Explorer) { if (u.state == UnitState::Idle) idleExp = u.id; }
            else military.push_back(u.id);
        }

        // Defend base
        int threatId = -1;
        for (const auto& u : units) {
            if (u.owner == 0 && !u.incapacitated && std::hypot(u.x - tcCopy.x, u.y - tcCopy.y) < 18.0f) { threatId = u.id; break; }
        }
        if (threatId >= 0 && !military.empty()) {
            std::vector<int> def;
            for (int mid : military) { if (auto* m = findUnit(mid)) if (m->state == UnitState::Idle || m->state == UnitState::Move) def.push_back(mid); }
            if (!def.empty()) orderAttack(def, threatId, false);
        }

        // Economy assignment
        int onF = 0, onW = 0, onC = 0;
        std::vector<int> idleS;
        for (int sid : settlers) {
            Unit* s = findUnit(sid); if (!s) continue;
            if (s->state == UnitState::Idle) idleS.push_back(sid);
            else if (s->state == UnitState::GatherMill) onF++;
            else if (s->state == UnitState::Gather) {
                if (auto* r = findResource(s->targetResId)) {
                    if (r->resType == ResType::Food) onF++; else if (r->resType == ResType::Wood) onW++; else onC++;
                } else idleS.push_back(sid);
            }
        }
        if (!idleS.empty()) {
            if (auto* cr = findNearestResource(tcCopy.x, tcCopy.y, ResourceKind::Crate, 12.0f)) {
                orderGather({idleS.back()}, cr->id); idleS.pop_back();
            }
        }
        for (int sid : idleS) {
            float tot = (float)std::max(1, onF + onW + onC);
            float wantC = p.age == 1 ? 0.15f : 0.30f;
            if (onC / tot < wantC) {
                if (auto* m = findNearestResource(tcCopy.x, tcCopy.y, ResourceKind::Mine, 28.0f)) { orderGather({sid}, m->id); onC++; continue; }
            }
            if (onW / tot < 0.30f) {
                if (auto* t = findNearestResource(tcCopy.x, tcCopy.y, ResourceKind::Tree, 28.0f)) { orderGather({sid}, t->id); onW++; continue; }
            }
            ResourceNode* f = findNearestResource(tcCopy.x, tcCopy.y, ResourceKind::Bison, 22.0f);
            if (!f) f = findNearestResource(tcCopy.x, tcCopy.y, ResourceKind::Berries, 22.0f);
            if (f) { orderGather({sid}, f->id); onF++; }
            else {
                for (const auto& b : buildings) if (b.owner == 1 && b.type == BuildingType::Mill && b.built) { orderWorkMill({sid}, b.id); onF++; break; }
            }
        }

        // Train villagers
        int tgtV = (difficulty == Difficulty::Easy ? 10 : difficulty == Difficulty::Medium ? 14 : 18);
        if ((int)settlers.size() + (int)tcCopy.queue.size() < tgtV && p.popUsed < p.popCap && p.food >= 100) {
            queueUnit(tcCopy.id, UnitType::Settler);
        }

        // Send Home City shipments
        if (p.shipmentsAvailable > 0) {
            const int prio[10] = {8, 9, 4, 5, 0, 1, 6, 7, 3, 10};
            for (int cid : prio) {
                if (p.age >= HC_CARDS[cid].ageReq && !p.sentCards[cid]) { sendHomeCityCard(1, cid); break; }
            }
        }

        // Houses
        bool bHouse = false, hasBar = false, hasStab = false, hasOut = false, hasMill = false, hasFnd = false;
        int barId = -1, stabId = -1, fndId = -1;
        for (const auto& b : buildings) {
            if (b.owner != 1) continue;
            if (b.type == BuildingType::House && !b.built) bHouse = true;
            if (b.type == BuildingType::Barracks) { hasBar = true; if (b.built) barId = b.id; }
            if (b.type == BuildingType::Stable) { hasStab = true; if (b.built) stabId = b.id; }
            if (b.type == BuildingType::Outpost) hasOut = true;
            if (b.type == BuildingType::Mill) hasMill = true;
            if (b.type == BuildingType::Foundry) { hasFnd = true; if (b.built) fndId = b.id; }
        }
        if (p.popCap - p.popUsed <= 3 && p.popCap < POP_HARD_CAP && !bHouse && canAfford(1, getBuildingCost(BuildingType::House, 1))) {
            aiBuildNear(BuildingType::House, tcCopy, settlers);
        }

        // Age Ups
        float a2t = (difficulty == Difficulty::Easy ? 115.0f : difficulty == Difficulty::Medium ? 80.0f : 58.0f);
        float a3t = (difficulty == Difficulty::Easy ? 240.0f : difficulty == Difficulty::Medium ? 185.0f : 145.0f);
        if (!p.ageUp.active && p.age == 1 && time >= a2t && canAfford(1, AGE_COSTS[2])) startAgeUp(1, 0);
        else if (!p.ageUp.active && p.age == 2 && time >= a3t && canAfford(1, AGE_COSTS[3])) startAgeUp(1, 3);

        // Production buildings
        if (p.age >= 2 && !hasBar && p.wood >= 200) aiBuildNear(BuildingType::Barracks, tcCopy, settlers, -5.5f, 4.5f);
        else if (p.age >= 2 && !hasStab && p.wood >= 200) aiBuildNear(BuildingType::Stable, tcCopy, settlers, -3.0f, 6.5f);
        else if (p.age >= 2 && !hasOut && p.wood >= 240) aiBuildNear(BuildingType::Outpost, tcCopy, settlers, -8.0f, 6.2f);
        else if (p.age >= 2 && !hasMill && p.wood >= 300 && time > 130.0f) aiBuildNear(BuildingType::Mill, tcCopy, settlers, 4.5f, -4.5f);
        else if (p.age >= 3 && !hasFnd && p.wood >= 300) aiBuildNear(BuildingType::Foundry, tcCopy, settlers, -6.5f, 1.5f);

        // Army production
        int maxArmy = (difficulty == Difficulty::Easy ? 12 : difficulty == Difficulty::Medium ? 22 : 34);
        if (p.age >= 2 && (int)military.size() < maxArmy) {
            if (barId >= 0) {
                float r = rand01();
                if (p.age >= 3 && r < 0.34f) queueUnit(barId, UnitType::Skirmisher);
                else if (r < 0.78f) queueUnit(barId, UnitType::Musketeer);
                else queueUnit(barId, UnitType::Pikeman);
            }
            if (stabId >= 0) queueUnit(stabId, UnitType::Hussar);
            if (fndId >= 0) queueUnit(fndId, UnitType::Falconet);
        }

        // Explorer builds Trading Post
        if (idleExp >= 0 && p.wood >= 240) {
            for (const auto& s : tradeSockets) {
                if (s.buildingId < 0 && std::hypot(s.x - tcCopy.x, s.y - tcCopy.y) < 30.0f) {
                    placeBuildingOrder(BuildingType::TradingPost, 1, s.x, s.y, {idleExp});
                    break;
                }
            }
        }
    }

    if (aiAttackTimer_ <= 0) {
        aiAttackTimer_ = (difficulty == Difficulty::Easy ? 110.0f : difficulty == Difficulty::Medium ? 80.0f : 60.0f);
        Building* p0Tc = getTownCenter(0);
        if (!p0Tc) return;
        std::vector<int> mil;
        for (const auto& u : units) {
            if (u.owner == 1 && u.type != UnitType::Settler && u.type != UnitType::Explorer && !u.incapacitated) mil.push_back(u.id);
        }
        int minW = (difficulty == Difficulty::Easy ? 4 : difficulty == Difficulty::Medium ? 6 : 8);
        if ((int)mil.size() >= minW) {
            orderMove(mil, p0Tc->x + (rand01()-0.5f)*4.0f, p0Tc->y + (rand01()-0.5f)*4.0f, true);
        }
    }
}

void Simulation::aiBuildNear(BuildingType type, const Building& tc, const std::vector<int>& settlers, float ox, float oy) {
    if (settlers.empty()) return;
    int builder = settlers[0];
    for (int sid : settlers) { if (auto* s = findUnit(sid)) if (s->state == UnitState::Idle) { builder = sid; break; } }
    float bx = tc.x + (ox != 0 ? ox : (rand01() - 0.5f) * 11.0f);
    float by = tc.y + (oy != 0 ? oy : (rand01() - 0.5f) * 11.0f);
    for (int k = 0; k < 14; ++k) {
        float a = (k / 14.0f) * 2.0f * PI;
        float r = k == 0 ? 0.0f : 2.5f + k * 0.65f;
        PlaceCheck chk = canPlaceBuilding(type, 1, bx + std::cos(a) * r, by + std::sin(a) * r);
        if (chk.ok) { placeBuildingOrder(type, 1, chk.snapX, chk.snapY, {builder}); return; }
    }
}

void Simulation::checkVictory() {
    if (time < 5.0f) return;
    bool p0Tc = getTownCenter(0) != nullptr;
    bool p1Tc = getTownCenter(1) != nullptr;
    if (!p1Tc) { gameOver = true; winner = 0; playSfx(SoundId::Victory); }
    else if (!p0Tc) { gameOver = true; winner = 1; playSfx(SoundId::Defeat); }
}

} // namespace aoe
