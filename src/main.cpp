// ============================================================================
// AGE OF EMPIRES III: REMASTERED NATIVE 3D DEMO — Native Platform & Input Loop
// Win32 + WGL OpenGL 3.3 (zero external DLLs!) on Windows; SDL2 on Linux.
// ============================================================================
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <string>
#include <algorithm>
#include <fstream>
#include <chrono>

#include "math3d.hpp"
#include "gl_loader.hpp"
#include "audio.hpp"
#include "sim.hpp"
#include "renderer3d.hpp"

#ifdef _WIN32
  #ifndef WIN32_LEAN_AND_MEAN
    #define WIN32_LEAN_AND_MEAN
  #endif
  #include <windows.h>
  #include <windowsx.h>
  // WGL ARB context creation constants
  #define WGL_CONTEXT_MAJOR_VERSION_ARB 0x2091
  #define WGL_CONTEXT_MINOR_VERSION_ARB 0x2092
  #define WGL_CONTEXT_PROFILE_MASK_ARB  0x9126
  #define WGL_CONTEXT_CORE_PROFILE_BIT_ARB 0x00000001
  typedef HGLRC (WINAPI *PFN_wglCreateContextAttribsARB)(HDC, HGLRC, const int*);
#else
  #include <SDL2/SDL.h>
#endif

namespace aoe {

class NativeApp {
public:
    NativeAudio audio;
    Simulation sim;
    Renderer3D renderer;

    bool running = true;
    bool keys[512]{};
    bool isBoxSelecting = false;
    bool isPanning = false;
    bool isMiniDragging = false;
    float panLastX = 0, panLastY = 0;
    float lastClickTime = -10.0f;
    int lastClickUnitId = -1;
    int idleCycleIdx = 0;
    std::vector<int> controlGroups[6];
    float lastGroupTapTime = -10.0f;
    int lastGroupTapNum = -1;

    bool init(int w, int h) {
        audio.init();
        sim.audio = &audio;
        if (!renderer.init()) return false;
        renderer.resize(w, h);
        // Generate an initial scenic live 3D frontier backdrop behind the Title screen!
        sim.startNewMatch(CivId::British, CivId::French, Difficulty::Medium, 1776);
        sim.paused = true;
        renderer.rebuildMapGeometry(sim);
        renderer.centerOn(sim.p0Base.x + 2.0f, sim.p0Base.y - 2.0f);
        renderer.screen = UiScreen::Title;
        return true;
    }

    void startMatch() {
        CivId pCiv = renderer.titleCiv;
        CivId aCiv = (pCiv == CivId::French) ? CivId::British : CivId::French;
        uint32_t sd = static_cast<uint32_t>(std::chrono::steady_clock::now().time_since_epoch().count() & 0xFFFFF) + 1776u;
        sim.startNewMatch(pCiv, aCiv, renderer.titleDiff, sd);
        renderer.rebuildMapGeometry(sim);
        renderer.centerOn(sim.p0Base.x + 1.5f, sim.p0Base.y - 1.5f);
        renderer.camYaw = PI * 0.25f;
        renderer.zoom = 1.0f;
        renderer.screen = UiScreen::Playing;
        renderer.modal = ModalKind::None;
        cancelModes();
        for (int i = 0; i < 6; ++i) controlGroups[i].clear();
        audio.play(SoundId::AgeUp, 0.7f);
    }

    void cancelModes() {
        renderer.buildMode = false;
        renderer.attackMoveMode = false;
        renderer.crackshotMode = false;
    }

    void clearSelection() {
        for (auto& u : sim.units) u.selected = false;
        for (auto& b : sim.buildings) b.selected = false;
    }

    std::vector<int> getSelectedUnitIds() const {
        std::vector<int> out;
        for (const auto& u : sim.units) if (u.selected && u.owner == 0) out.push_back(u.id);
        return out;
    }

    std::vector<int> getSelectedBuildingIds() const {
        std::vector<int> out;
        for (const auto& b : sim.buildings) if (b.selected && b.owner == 0) out.push_back(b.id);
        return out;
    }

    void selectSingleUnit(int uid) {
        clearSelection();
        if (Unit* u = sim.findUnit(uid)) u->selected = true;
        cancelModes();
    }

    void selectNextIdleSettler() {
        std::vector<int> idle;
        for (const auto& u : sim.units) if (u.owner == 0 && u.type == UnitType::Settler && u.state == UnitState::Idle) idle.push_back(u.id);
        if (idle.empty()) { audio.play(SoundId::Error); return; }
        int id = idle[idleCycleIdx++ % idle.size()];
        selectSingleUnit(id);
        if (Unit* u = sim.findUnit(id)) renderer.centerOn(u->x, u->y);
        audio.play(SoundId::Click);
    }

    void selectExplorer() {
        for (auto& u : sim.units) {
            if (u.owner == 0 && u.type == UnitType::Explorer) {
                selectSingleUnit(u.id);
                renderer.centerOn(u.x, u.y);
                audio.play(SoundId::Click);
                return;
            }
        }
    }

    // ------------------------------------------------------------------------
    // Picking & Mouse Interaction
    // ------------------------------------------------------------------------
    struct PickResult {
        int kind = 0; // 0 none, 1 unit, 2 building, 3 treasure, 4 resource, 5 socket
        int id = -1;
    };

    PickResult pickAt(float sx, float sy) const {
        // 1. Units
        int bestU = -1; float bestUD = 26.0f * renderer.zoom;
        for (const auto& u : sim.units) {
            if (u.owner != 0 && !sim.isPointVisible(u.x, u.y)) continue;
            Vec3 p = renderer.worldToScreen(sim, u.x, u.y, 0.7f);
            if (p.z > 1.0f) continue;
            float d = std::hypot(sx - p.x, sy - p.y);
            if (d < bestUD) { bestUD = d; bestU = u.id; }
        }
        if (bestU >= 0) return {1, bestU};

        // 2. Buildings
        int bestB = -1; float bestBD = 999.0f;
        for (const auto& b : sim.buildings) {
            if (b.owner != 0 && !sim.isPointExplored(b.x, b.y)) continue;
            Vec3 p = renderer.worldToScreen(sim, b.x, b.y, 0.9f);
            if (p.z > 1.0f) continue;
            float rad = b.size * 26.0f * renderer.zoom;
            float d = std::hypot(sx - p.x, (sy - p.y) * 1.25f);
            if (d < rad && d < bestBD) { bestBD = d; bestB = b.id; }
        }
        if (bestB >= 0) return {2, bestB};

        // 3. Treasures
        for (const auto& tr : sim.treasures) {
            if (tr.claimed || !sim.isPointExplored(tr.x, tr.y)) continue;
            Vec3 p = renderer.worldToScreen(sim, tr.x, tr.y, 0.35f);
            if (p.z <= 1.0f && std::hypot(sx - p.x, sy - p.y) < 28.0f * renderer.zoom) return {3, tr.id};
        }

        // 4. Resources
        int bestR = -1; float bestRD = 26.0f * renderer.zoom;
        for (const auto& r : sim.resources) {
            if (!sim.isPointExplored(r.x, r.y)) continue;
            if (r.kind == ResourceKind::Bison && !sim.isPointVisible(r.x, r.y)) continue;
            Vec3 p = renderer.worldToScreen(sim, r.x, r.y, 0.5f);
            if (p.z > 1.0f) continue;
            float rad = (r.kind == ResourceKind::Mine ? 34.0f : 24.0f) * renderer.zoom;
            float d = std::hypot(sx - p.x, sy - p.y);
            if (d < rad && d < bestRD) { bestRD = d; bestR = r.id; }
        }
        if (bestR >= 0) return {4, bestR};

        // 5. Free Trade Sockets
        for (const auto& s : sim.tradeSockets) {
            if (s.buildingId >= 0 || !sim.isPointExplored(s.x, s.y)) continue;
            Vec3 p = renderer.worldToScreen(sim, s.x, s.y, 0.2f);
            if (p.z <= 1.0f && std::hypot(sx - p.x, sy - p.y) < 38.0f * renderer.zoom) return {5, s.id};
        }
        return {0, -1};
    }

    void onMouseDown(int btn, float sx, float sy, bool shift, bool alt) {
        renderer.mouseX = sx;
        renderer.mouseY = sy;

        // UI button hit-test first (reverse order so modals catch clicks above HUD)
        if (btn == 0) {
            for (int i = (int)renderer.buttons.size() - 1; i >= 0; --i) {
                const auto& b = renderer.buttons[i];
                if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) {
                    if (!b.disabled && b.onClick) b.onClick();
                    else audio.play(SoundId::Error);
                    return;
                }
            }
        }

        if (renderer.screen != UiScreen::Playing || renderer.modal != ModalKind::None) return;

        // Minimap click
        if (renderer.isPointInMinimap(sx, sy)) {
            Vec2 w = renderer.minimapToWorld(sx, sy);
            if (btn == 2) {
                auto sel = getSelectedUnitIds();
                if (!sel.empty()) { sim.orderMove(sel, w.x, w.y, true); audio.play(SoundId::AttackDrum); }
            } else {
                isMiniDragging = true;
                renderer.centerOn(w.x, w.y);
            }
            return;
        }

        if (btn == 1 || (btn == 0 && alt)) {
            isPanning = true;
            panLastX = sx; panLastY = sy;
            return;
        }

        if (btn == 2) {
            if (renderer.buildMode || renderer.attackMoveMode || renderer.crackshotMode) {
                cancelModes();
                return;
            }
            handleRightClick(sx, sy);
            return;
        }

        if (btn == 0) {
            if (renderer.buildMode) {
                Vec2 w = renderer.screenToWorld(sim, sx, sy);
                auto builders = getSelectedUnitIds();
                if (sim.placeBuildingOrder(renderer.buildType, 0, w.x, w.y, builders) && !shift) cancelModes();
                return;
            }
            if (renderer.crackshotMode) {
                auto sel = getSelectedUnitIds();
                int expId = -1;
                for (int id : sel) if (auto* u = sim.findUnit(id)) if (u->type == UnitType::Explorer) { expId = id; break; }
                PickResult pk = pickAt(sx, sy);
                int tgtId = (pk.kind == 1) ? pk.id : -1;
                if (tgtId >= 0) { if (auto* tu = sim.findUnit(tgtId)) if (tu->owner == 0) tgtId = -1; }
                if (expId >= 0) sim.useCrackshot(expId, tgtId);
                cancelModes();
                return;
            }
            if (renderer.attackMoveMode) {
                Vec2 w = renderer.screenToWorld(sim, sx, sy);
                auto sel = getSelectedUnitIds();
                if (!sel.empty()) { sim.orderMove(sel, w.x, w.y, true); audio.play(SoundId::AttackDrum); }
                cancelModes();
                return;
            }

            isBoxSelecting = true;
            renderer.boxActive = true;
            renderer.boxX1 = renderer.boxX2 = sx;
            renderer.boxY1 = renderer.boxY2 = sy;
        }
    }

    void onMouseMove(float sx, float sy) {
        renderer.mouseX = sx;
        renderer.mouseY = sy;
        if (isPanning) {
            float dx = sx - panLastX, dy = sy - panLastY;
            panLastX = sx; panLastY = sy;
            Vec2 w0 = renderer.screenToWorld(sim, renderer.viewW * 0.5f, renderer.viewH * 0.5f);
            Vec2 w1 = renderer.screenToWorld(sim, renderer.viewW * 0.5f - dx, renderer.viewH * 0.5f - dy);
            renderer.camX += (w1.x - w0.x);
            renderer.camY += (w1.y - w0.y);
            renderer.clampCamera();
            return;
        }
        if (isMiniDragging) {
            Vec2 w = renderer.minimapToWorld(sx, sy);
            renderer.centerOn(w.x, w.y);
            return;
        }
        if (isBoxSelecting) {
            renderer.boxX2 = sx;
            renderer.boxY2 = sy;
        }
        if (renderer.buildMode) {
            Vec2 w = renderer.screenToWorld(sim, sx, sy);
            renderer.buildGhostCheck = sim.canPlaceBuilding(renderer.buildType, 0, w.x, w.y);
        }
    }

    void onMouseUp(int btn, float sx, float sy, bool shift) {
        if (isPanning && (btn == 1 || btn == 0)) { isPanning = false; return; }
        if (isMiniDragging) { isMiniDragging = false; return; }
        if (isBoxSelecting && btn == 0) {
            isBoxSelecting = false;
            renderer.boxActive = false;
            float dist = std::hypot(renderer.boxX2 - renderer.boxX1, renderer.boxY2 - renderer.boxY1);
            if (dist < 8.0f) {
                PickResult pk = pickAt(sx, sy);
                if (!shift) clearSelection();
                if (pk.kind == 1) {
                    if (Unit* u = sim.findUnit(pk.id)) {
                        if (u->owner == 0 && lastClickUnitId == u->id && (sim.time - lastClickTime) < 0.45f) {
                            UnitType ut = u->type;
                            for (auto& o : sim.units) {
                                if (o.owner == 0 && o.type == ut) {
                                    Vec3 p = renderer.worldToScreen(sim, o.x, o.y, 0.5f);
                                    if (p.x >= 0 && p.x <= renderer.viewW && p.y >= 0 && p.y <= renderer.viewH) o.selected = true;
                                }
                            }
                        } else {
                            u->selected = true;
                        }
                        lastClickUnitId = u->id;
                        lastClickTime = sim.time;
                        audio.play(SoundId::Click, 0.7f);
                    }
                } else if (pk.kind == 2) {
                    if (Building* b = sim.findBuilding(pk.id)) { b->selected = true; audio.play(SoundId::Click, 0.7f); }
                }
            } else {
                float x0 = std::min(renderer.boxX1, renderer.boxX2), x1 = std::max(renderer.boxX1, renderer.boxX2);
                float y0 = std::min(renderer.boxY1, renderer.boxY2), y1 = std::max(renderer.boxY1, renderer.boxY2);
                if (!shift) clearSelection();
                std::vector<int> hits, mil;
                for (const auto& u : sim.units) {
                    if (u.owner != 0 || u.incapacitated) continue;
                    Vec3 p = renderer.worldToScreen(sim, u.x, u.y, 0.5f);
                    if (p.z <= 1.0f && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) {
                        hits.push_back(u.id);
                        if (u.type != UnitType::Settler) mil.push_back(u.id);
                    }
                }
                const auto& chosen = mil.empty() ? hits : mil;
                for (int id : chosen) if (auto* u = sim.findUnit(id)) u->selected = true;
                if (!chosen.empty()) audio.play(SoundId::Click, 0.7f);
            }
        }
    }

    void onWheel(float delta) {
        if (renderer.screen != UiScreen::Playing) return;
        float f = delta > 0 ? 1.11f : 0.90f;
        renderer.zoom = clampf(renderer.zoom * f, 0.52f, 2.05f);
    }

    void handleRightClick(float sx, float sy) {
        auto selU = getSelectedUnitIds();
        auto selB = getSelectedBuildingIds();
        Vec2 world = renderer.screenToWorld(sim, sx, sy);

        if (selU.empty() && !selB.empty()) {
            for (int bid : selB) if (auto* b = sim.findBuilding(bid)) { b->rallyX = world.x; b->rallyY = world.y; }
            sim.spawnPulse(world.x, world.y, {0.98f, 0.86f, 0.42f});
            audio.play(SoundId::Order);
            return;
        }
        if (selU.empty()) return;

        PickResult pk = pickAt(sx, sy);
        if (pk.kind == 1) {
            if (Unit* t = sim.findUnit(pk.id)) {
                if (t->owner != 0) { sim.orderAttack(selU, t->id, false); audio.play(SoundId::AttackDrum); return; }
            }
        } else if (pk.kind == 2) {
            if (Building* b = sim.findBuilding(pk.id)) {
                if (b->owner != 0) { sim.orderAttack(selU, b->id, true); audio.play(SoundId::AttackDrum); return; }
                std::vector<int> settlers;
                for (int id : selU) if (auto* u = sim.findUnit(id)) if (u->type == UnitType::Settler) settlers.push_back(id);
                if ((!b->built || b->hp < b->maxHp) && !settlers.empty()) {
                    for (int sid : settlers) sim.orderBuild(sid, b->id);
                    sim.spawnPulse(b->x, b->y, {0.35f, 0.88f, 0.52f});
                    audio.play(SoundId::Order);
                    return;
                }
                if (b->built && b->type == BuildingType::Mill && !settlers.empty()) {
                    sim.orderWorkMill(settlers, b->id); audio.play(SoundId::Order); return;
                }
            }
        } else if (pk.kind == 3) {
            int expId = -1;
            std::vector<int> escorts;
            for (int id : selU) {
                if (auto* u = sim.findUnit(id)) {
                    if (u->type == UnitType::Explorer) expId = id;
                    else escorts.push_back(id);
                }
            }
            if (expId >= 0) sim.orderClaimTreasure(expId, pk.id);
            else sim.notify("Сокровище забирает только Исследователь! (Клавиша E)", 2);
            for (const auto& tr : sim.treasures) {
                if (tr.id == pk.id && !escorts.empty()) sim.orderMove(escorts, tr.x, tr.y, true);
            }
            audio.play(SoundId::Order);
            return;
        } else if (pk.kind == 4) {
            std::vector<int> settlers, others;
            for (int id : selU) {
                if (auto* u = sim.findUnit(id)) {
                    if (u->type == UnitType::Settler) settlers.push_back(id);
                    else others.push_back(id);
                }
            }
            if (!settlers.empty()) sim.orderGather(settlers, pk.id);
            if (!others.empty()) if (auto* r = sim.findResource(pk.id)) sim.orderMove(others, r->x, r->y, false);
            audio.play(SoundId::Order);
            return;
        } else if (pk.kind == 5) {
            for (const auto& s : sim.tradeSockets) {
                if (s.id == pk.id) { sim.placeBuildingOrder(BuildingType::TradingPost, 0, s.x, s.y, selU); return; }
            }
        }

        sim.orderMove(selU, world.x, world.y, false);
        audio.play(SoundId::Order);
    }

    // Unified platform-independent key codes (ASCII uppercase for letters/digits + special codes >= 256)
    enum KeyCode { K_ESC = 256, K_SPACE = 257, K_LEFT = 258, K_RIGHT = 259, K_UP = 260, K_DOWN = 261, K_PERIOD = 262 };

    void onKeyDown(int k, bool ctrl) {
        if (k >= 0 && k < 512) keys[k] = true;
        if (renderer.screen != UiScreen::Playing) {
            if (k == K_ESC) running = false;
            return;
        }
        if (k == K_ESC) {
            if (renderer.buildMode || renderer.attackMoveMode || renderer.crackshotMode) cancelModes();
            else if (renderer.modal != ModalKind::None) renderer.modal = ModalKind::None;
            return;
        }
        if (k >= '1' && k <= '5') {
            int num = k - '0';
            if (ctrl) {
                controlGroups[num] = getSelectedUnitIds();
                if (controlGroups[num].empty()) controlGroups[num] = getSelectedBuildingIds();
                audio.play(SoundId::Click);
            } else if (!controlGroups[num].empty()) {
                clearSelection();
                float fx = -1, fy = -1;
                for (int id : controlGroups[num]) {
                    if (auto* u = sim.findUnit(id)) { u->selected = true; if (fx < 0) { fx = u->x; fy = u->y; } }
                    if (auto* b = sim.findBuilding(id)) { b->selected = true; if (fx < 0) { fx = b->x; fy = b->y; } }
                }
                if (fx >= 0 && lastGroupTapNum == num && (sim.time - lastGroupTapTime) < 0.4f) renderer.centerOn(fx, fy);
                lastGroupTapNum = num; lastGroupTapTime = sim.time;
            }
            return;
        }
        if (k == 'H') { renderer.modal = (renderer.modal == ModalKind::HomeCity) ? ModalKind::None : ModalKind::HomeCity; audio.play(SoundId::Click); return; }
        if (k == K_PERIOD) { selectNextIdleSettler(); return; }
        if (k == K_SPACE) {
            if (Building* tc = sim.getTownCenter(0)) { clearSelection(); tc->selected = true; renderer.centerOn(tc->x, tc->y); }
            return;
        }
        if (renderer.modal != ModalKind::None) return;

        auto selU = getSelectedUnitIds();
        auto selB = getSelectedBuildingIds();
        if (!selU.empty()) {
            bool hasSet = false, hasExp = false;
            for (int id : selU) if (auto* u = sim.findUnit(id)) {
                if (u->type == UnitType::Settler) hasSet = true;
                if (u->type == UnitType::Explorer) hasExp = true;
            }
            if (k == 'C' && hasExp) { renderer.crackshotMode = true; renderer.buildMode = false; return; }
            if (hasSet) {
                if (k == 'Q') { renderer.buildMode = true; renderer.buildType = BuildingType::House; }
                else if (k == 'W') { renderer.buildMode = true; renderer.buildType = BuildingType::Mill; }
                else if (k == 'E') { renderer.buildMode = true; renderer.buildType = BuildingType::Market; }
                else if (k == 'R') { renderer.buildMode = true; renderer.buildType = BuildingType::TradingPost; }
                else if (k == 'A') { renderer.buildMode = true; renderer.buildType = BuildingType::Barracks; }
                else if (k == 'S') { renderer.buildMode = true; renderer.buildType = BuildingType::Stable; }
                else if (k == 'D') { renderer.buildMode = true; renderer.buildType = BuildingType::Foundry; }
                else if (k == 'F') { renderer.buildMode = true; renderer.buildType = BuildingType::Outpost; }
            } else {
                if (k == 'A') { renderer.attackMoveMode = true; renderer.buildMode = false; }
                else if (k == 'S') { sim.orderStop(selU); }
                else if (k == 'R' && hasExp) { renderer.buildMode = true; renderer.buildType = BuildingType::TradingPost; }
                else if (k == 'T' && hasExp) { renderer.buildMode = true; renderer.buildType = BuildingType::TownCenter; }
            }
        } else if (selB.size() == 1) {
            if (Building* b = sim.findBuilding(selB[0])) {
                if (b->type == BuildingType::TownCenter) {
                    if (k == 'Q') sim.queueUnit(b->id, UnitType::Settler);
                    else if (k == 'A') renderer.modal = ModalKind::AgeUp;
                    else if (k == 'M') sim.callMinutemen(0);
                    else if (k == 'R') sim.ransomExplorer(0);
                } else if (b->type == BuildingType::Barracks) {
                    if (k == 'Q') sim.queueUnit(b->id, UnitType::Pikeman);
                    else if (k == 'W') sim.queueUnit(b->id, UnitType::Musketeer);
                    else if (k == 'E') sim.queueUnit(b->id, UnitType::Skirmisher);
                } else if (b->type == BuildingType::Stable && k == 'Q') sim.queueUnit(b->id, UnitType::Hussar);
                else if (b->type == BuildingType::Foundry && k == 'Q') sim.queueUnit(b->id, UnitType::Falconet);
                else if (b->type == BuildingType::Fort) {
                    if (k == 'Q') sim.queueUnit(b->id, UnitType::Musketeer);
                    else if (k == 'W') sim.queueUnit(b->id, UnitType::Hussar);
                    else if (k == 'E') sim.queueUnit(b->id, UnitType::Falconet);
                }
            }
        } else if (k == 'E') {
            selectExplorer();
        }
    }

    void onKeyUp(int k) {
        if (k >= 0 && k < 512) keys[k] = false;
    }

    void stepFrame(float dt) {
        if (renderer.screen == UiScreen::Playing && renderer.modal == ModalKind::None) {
            if (keys['Z']) renderer.camYaw += 1.55f * dt;
            if (keys['X']) renderer.camYaw -= 1.55f * dt;
            float sx = 0, sy = 0;
            if (keys[K_LEFT] || keys['J']) sx -= 1;
            if (keys[K_RIGHT] || keys['L']) sx += 1;
            if (keys[K_UP] || keys['I']) sy -= 1;
            if (keys[K_DOWN] || keys['K']) sy += 1;
            if (getSelectedUnitIds().empty() && getSelectedBuildingIds().empty()) {
                if (keys['A']) sx -= 1;
                if (keys['D']) sx += 1;
                if (keys['W']) sy -= 1;
                if (keys['S']) sy += 1;
            }
            if (sx != 0 || sy != 0) {
                float spd = (22.0f / renderer.zoom) * dt;
                float fwdX = std::cos(renderer.camYaw), fwdY = -std::sin(renderer.camYaw);
                float rightX = std::sin(renderer.camYaw), rightY = std::cos(renderer.camYaw);
                renderer.camX += (rightX * sx - fwdX * sy) * spd;
                renderer.camY += (rightY * sx - fwdY * sy) * spd;
                renderer.clampCamera();
            }
            sim.update(dt);
        } else if (renderer.screen == UiScreen::Title) {
            // Gently orbit camera around scenic 3D New World colony behind Title Screen!
            renderer.camYaw += 0.12f * dt;
        }

        renderer.render(
            sim,
            [this](){ startMatch(); },
            [this](int uid){ selectSingleUnit(uid); },
            [this](){ selectNextIdleSettler(); },
            [this](){ selectExplorer(); },
            [this](BuildingType bt){ renderer.buildMode = true; renderer.buildType = bt; renderer.attackMoveMode = false; renderer.crackshotMode = false; },
            [this](){ renderer.attackMoveMode = true; renderer.buildMode = false; renderer.crackshotMode = false; },
            [this](){ renderer.crackshotMode = true; renderer.buildMode = false; renderer.attackMoveMode = false; }
        );
    }
};

} // namespace aoe

// ============================================================================
// Platform Entry Point: Native Win32 (.exe) vs Linux SDL2
// ============================================================================
#ifdef _WIN32

static aoe::NativeApp* g_app = nullptr;

static int mapWinKey(WPARAM vk) {
    if (vk >= 'A' && vk <= 'Z') return (int)vk;
    if (vk >= '0' && vk <= '9') return (int)vk;
    switch (vk) {
        case VK_ESCAPE: return aoe::NativeApp::K_ESC;
        case VK_SPACE:  return aoe::NativeApp::K_SPACE;
        case VK_LEFT:   return aoe::NativeApp::K_LEFT;
        case VK_RIGHT:  return aoe::NativeApp::K_RIGHT;
        case VK_UP:     return aoe::NativeApp::K_UP;
        case VK_DOWN:   return aoe::NativeApp::K_DOWN;
        case VK_OEM_PERIOD: return aoe::NativeApp::K_PERIOD;
        default: return -1;
    }
}

static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    if (!g_app) return DefWindowProcW(hwnd, msg, wParam, lParam);
    switch (msg) {
        case WM_CLOSE:
            g_app->running = false;
            PostQuitMessage(0);
            return 0;
        case WM_SIZE:
            g_app->renderer.resize(LOWORD(lParam), HIWORD(lParam));
            return 0;
        case WM_MOUSEMOVE:
            g_app->onMouseMove((float)GET_X_LPARAM(lParam), (float)GET_Y_LPARAM(lParam));
            return 0;
        case WM_LBUTTONDOWN:
            SetCapture(hwnd);
            g_app->onMouseDown(0, (float)GET_X_LPARAM(lParam), (float)GET_Y_LPARAM(lParam),
                               (GetKeyState(VK_SHIFT) & 0x8000) != 0, (GetKeyState(VK_MENU) & 0x8000) != 0);
            return 0;
        case WM_LBUTTONUP:
            ReleaseCapture();
            g_app->onMouseUp(0, (float)GET_X_LPARAM(lParam), (float)GET_Y_LPARAM(lParam),
                             (GetKeyState(VK_SHIFT) & 0x8000) != 0);
            return 0;
        case WM_MBUTTONDOWN:
            SetCapture(hwnd);
            g_app->onMouseDown(1, (float)GET_X_LPARAM(lParam), (float)GET_Y_LPARAM(lParam), false, false);
            return 0;
        case WM_MBUTTONUP:
            ReleaseCapture();
            g_app->onMouseUp(1, (float)GET_X_LPARAM(lParam), (float)GET_Y_LPARAM(lParam), false);
            return 0;
        case WM_RBUTTONDOWN:
            g_app->onMouseDown(2, (float)GET_X_LPARAM(lParam), (float)GET_Y_LPARAM(lParam), false, false);
            return 0;
        case WM_RBUTTONUP:
            g_app->onMouseUp(2, (float)GET_X_LPARAM(lParam), (float)GET_Y_LPARAM(lParam), false);
            return 0;
        case WM_MOUSEWHEEL:
            g_app->onWheel((float)GET_WHEEL_DELTA_WPARAM(wParam) / 120.0f);
            return 0;
        case WM_KEYDOWN:
        case WM_SYSKEYDOWN: {
            int k = mapWinKey(wParam);
            if (k >= 0) g_app->onKeyDown(k, (GetKeyState(VK_CONTROL) & 0x8000) != 0);
            return 0;
        }
        case WM_KEYUP:
        case WM_SYSKEYUP: {
            int k = mapWinKey(wParam);
            if (k >= 0) g_app->onKeyUp(k);
            return 0;
        }
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
}

int WINAPI WinMain(HINSTANCE hInst, HINSTANCE, LPSTR, int nCmdShow) {
    SetProcessDPIAware();

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.style = CS_OWNDC | CS_HREDRAW | CS_VREDRAW;
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInst;
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    wc.lpszClassName = L"AGEOFEMPIRES3_Native3D";
    RegisterClassExW(&wc);

    int initW = 1366, initH = 768;
    RECT rc{0, 0, initW, initH};
    AdjustWindowRect(&rc, WS_OVERLAPPEDWINDOW, FALSE);
    HWND hwnd = CreateWindowExW(
        0, wc.lpszClassName, L"Age of Empires III: Remastered — Native 3D Demo",
        WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT,
        rc.right - rc.left, rc.bottom - rc.top, nullptr, nullptr, hInst, nullptr);

    HDC hdc = GetDC(hwnd);
    PIXELFORMATDESCRIPTOR pfd{};
    pfd.nSize = sizeof(pfd);
    pfd.nVersion = 1;
    pfd.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER;
    pfd.iPixelType = PFD_TYPE_RGBA;
    pfd.cColorBits = 32;
    pfd.cDepthBits = 24;
    pfd.cStencilBits = 8;
    pfd.iLayerType = PFD_MAIN_PLANE;
    int pf = ChoosePixelFormat(hdc, &pfd);
    SetPixelFormat(hdc, pf, &pfd);

    HGLRC tmpCtx = wglCreateContext(hdc);
    wglMakeCurrent(hdc, tmpCtx);

    // Upgrade to OpenGL 3.3 Core Context via wglCreateContextAttribsARB when supported
    HGLRC glCtx = tmpCtx;
    auto wglCreateAttribs = reinterpret_cast<PFN_wglCreateContextAttribsARB>(wglGetProcAddress("wglCreateContextAttribsARB"));
    if (wglCreateAttribs) {
        int attribs[] = {
            WGL_CONTEXT_MAJOR_VERSION_ARB, 3,
            WGL_CONTEXT_MINOR_VERSION_ARB, 3,
            WGL_CONTEXT_PROFILE_MASK_ARB, WGL_CONTEXT_CORE_PROFILE_BIT_ARB,
            0
        };
        HGLRC core = wglCreateAttribs(hdc, nullptr, attribs);
        if (core) {
            wglMakeCurrent(nullptr, nullptr);
            wglDeleteContext(tmpCtx);
            glCtx = core;
            wglMakeCurrent(hdc, glCtx);
        }
    }

    aoe::NativeApp app;
    g_app = &app;
    if (!app.init(initW, initH)) {
        MessageBoxW(hwnd, L"Требуется видеокарта с поддержкой OpenGL 3.3.", L"AGEOFEMPIRES", MB_OK | MB_ICONERROR);
        return 1;
    }

    ShowWindow(hwnd, nCmdShow);
    UpdateWindow(hwnd);

    LARGE_INTEGER freq, tPrev, tNow;
    QueryPerformanceFrequency(&freq);
    QueryPerformanceCounter(&tPrev);

    MSG msg{};
    while (app.running) {
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
            if (msg.message == WM_QUIT) app.running = false;
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        QueryPerformanceCounter(&tNow);
        float dt = static_cast<float>(tNow.QuadPart - tPrev.QuadPart) / static_cast<float>(freq.QuadPart);
        tPrev = tNow;
        app.stepFrame(std::min(0.05f, std::max(0.001f, dt)));
        SwapBuffers(hdc);
    }

    app.audio.shutdown();
    app.renderer.shutdown();
    wglMakeCurrent(nullptr, nullptr);
    wglDeleteContext(glCtx);
    ReleaseDC(hwnd, hdc);
    DestroyWindow(hwnd);
    return 0;
}

#else

static int mapSdlKey(SDL_Keycode sym) {
    if (sym >= SDLK_a && sym <= SDLK_z) return 'A' + (sym - SDLK_a);
    if (sym >= SDLK_0 && sym <= SDLK_9) return '0' + (sym - SDLK_0);
    switch (sym) {
        case SDLK_ESCAPE: return aoe::NativeApp::K_ESC;
        case SDLK_SPACE:  return aoe::NativeApp::K_SPACE;
        case SDLK_LEFT:   return aoe::NativeApp::K_LEFT;
        case SDLK_RIGHT:  return aoe::NativeApp::K_RIGHT;
        case SDLK_UP:     return aoe::NativeApp::K_UP;
        case SDLK_DOWN:   return aoe::NativeApp::K_DOWN;
        case SDLK_PERIOD: return aoe::NativeApp::K_PERIOD;
        default: return -1;
    }
}

static void savePPM(const std::string& path, int w, int h, const std::vector<uint8_t>& rgb) {
    std::ofstream f(path, std::ios::binary);
    f << "P6\n" << w << " " << h << "\n255\n";
    f.write(reinterpret_cast<const char*>(rgb.data()), rgb.size());
}

int main(int argc, char** argv) {
    std::string captureDir;
    for (int i = 1; i + 1 < argc; ++i) {
        if (std::string(argv[i]) == "--capture") captureDir = argv[i + 1];
    }

    if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_TIMER) != 0) {
        std::fprintf(stderr, "SDL_Init failed: %s\n", SDL_GetError());
        return 1;
    }
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_CORE);
    SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
    SDL_GL_SetAttribute(SDL_GL_DEPTH_SIZE, 24);

    int w = 1280, h = 760;
    SDL_Window* win = SDL_CreateWindow("Age of Empires III: Remastered — Native 3D Demo",
        SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED, w, h,
        SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE);
    SDL_GLContext ctx = SDL_GL_CreateContext(win);
    SDL_GL_SetSwapInterval(1);

    aoe::NativeApp app;
    if (!app.init(w, h)) {
        std::fprintf(stderr, "OpenGL 3.3 init failed!\n");
        return 1;
    }

    // Automated visual verification mode on Linux (--capture <dir>)
    if (!captureDir.empty()) {
        // 1. Title screen over live 3D scene
        app.stepFrame(0.016f); SDL_GL_SwapWindow(win);
        app.stepFrame(0.016f); SDL_GL_SwapWindow(win);
        savePPM(captureDir + "/native_01_title.ppm", w, h, app.renderer.readPixelsRGB());

        // 2. Start match -> Starting British Colony
        app.startMatch();
        app.stepFrame(0.016f); SDL_GL_SwapWindow(win);
        savePPM(captureDir + "/native_02_colony.ppm", w, h, app.renderer.readPixelsRGB());

        // 3. Stage full 3D battle with Town Center, Star Fort, Barracks, Mill, Musketeers, Falconet, Hussar!
        app.sim.addXP(0, 480);
        auto* tc = app.sim.getTownCenter(0);
        float tcx = tc->x, tcy = tc->y;
        app.sim.spawnBuilding(aoe::BuildingType::Mill, 0, tcx - 4.8f, tcy + 3.2f, true);
        app.sim.spawnBuilding(aoe::BuildingType::Barracks, 0, tcx + 5.6f, tcy + 3.0f, true);
        app.sim.spawnBuilding(aoe::BuildingType::House, 0, tcx - 5.2f, tcy - 3.6f, true);
        app.sim.spawnBuilding(aoe::BuildingType::Fort, 0, tcx + 1.0f, tcy - 7.8f, true);
        std::vector<int> army;
        for (int i = 0; i < 6; ++i) {
            auto* u = app.sim.spawnUnit(aoe::UnitType::Musketeer, 0, tcx + 3.0f + i * 0.75f, tcy - 4.2f + i * 0.45f);
            u->selected = true; army.push_back(u->id);
        }
        army.push_back(app.sim.spawnUnit(aoe::UnitType::Falconet, 0, tcx + 1.8f, tcy - 2.6f)->id);
        army.push_back(app.sim.spawnUnit(aoe::UnitType::Hussar, 0, tcx + 6.4f, tcy - 3.2f)->id);
        int foeId = -1;
        for (int i = 0; i < 6; ++i) {
            auto* e = app.sim.spawnUnit(aoe::UnitType::Musketeer, 1, tcx + 9.2f + i * 0.65f, tcy - 8.2f + i * 0.5f);
            if (foeId < 0) foeId = e->id;
        }
        app.sim.orderAttack(army, foeId, false);
        for (int k = 0; k < 24; ++k) app.sim.update(0.05f);
        app.sim.updateFog();
        app.renderer.centerOn(tcx + 3.2f, tcy - 3.8f);
        app.renderer.zoom = 1.18f;
        app.stepFrame(0.016f); SDL_GL_SwapWindow(win);
        savePPM(captureDir + "/native_03_battle.ppm", w, h, app.renderer.readPixelsRGB());

        // 4. Home City Deck Modal
        app.renderer.modal = aoe::ModalKind::HomeCity;
        app.stepFrame(0.016f); SDL_GL_SwapWindow(win);
        savePPM(captureDir + "/native_04_homecity.ppm", w, h, app.renderer.readPixelsRGB());

        // 5. River Ford + Trading Post view
        app.renderer.modal = aoe::ModalKind::None;
        app.sim.fog.fill(2);
        app.sim.spawnBuilding(aoe::BuildingType::TradingPost, 0, app.sim.tradeSockets[0].x, app.sim.tradeSockets[0].y, true, app.sim.tradeSockets[0].id);
        app.renderer.centerOn(36.0f, 44.0f);
        app.renderer.zoom = 0.95f;
        app.stepFrame(0.016f); SDL_GL_SwapWindow(win);
        savePPM(captureDir + "/native_05_river.ppm", w, h, app.renderer.readPixelsRGB());

        app.audio.shutdown();
        app.renderer.shutdown();
        SDL_GL_DeleteContext(ctx);
        SDL_DestroyWindow(win);
        SDL_Quit();
        std::printf("Native 3D OpenGL capture complete!\n");
        return 0;
    }

    uint64_t tPrev = SDL_GetPerformanceCounter();
    double freq = (double)SDL_GetPerformanceFrequency();

    while (app.running) {
        SDL_Event ev;
        while (SDL_PollEvent(&ev)) {
            if (ev.type == SDL_QUIT) app.running = false;
            else if (ev.type == SDL_WINDOWEVENT && ev.window.event == SDL_WINDOWEVENT_SIZE_CHANGED) {
                app.renderer.resize(ev.window.data1, ev.window.data2);
            } else if (ev.type == SDL_MOUSEMOTION) {
                app.onMouseMove((float)ev.motion.x, (float)ev.motion.y);
            } else if (ev.type == SDL_MOUSEBUTTONDOWN) {
                int b = ev.button.button == SDL_BUTTON_LEFT ? 0 : ev.button.button == SDL_BUTTON_MIDDLE ? 1 : 2;
                SDL_Keymod mod = SDL_GetModState();
                app.onMouseDown(b, (float)ev.button.x, (float)ev.button.y, (mod & KMOD_SHIFT) != 0, (mod & KMOD_ALT) != 0);
            } else if (ev.type == SDL_MOUSEBUTTONUP) {
                int b = ev.button.button == SDL_BUTTON_LEFT ? 0 : ev.button.button == SDL_BUTTON_MIDDLE ? 1 : 2;
                app.onMouseUp(b, (float)ev.button.x, (float)ev.button.y, (SDL_GetModState() & KMOD_SHIFT) != 0);
            } else if (ev.type == SDL_MOUSEWHEEL) {
                app.onWheel((float)ev.wheel.y);
            } else if (ev.type == SDL_KEYDOWN && !ev.key.repeat) {
                int k = mapSdlKey(ev.key.keysym.sym);
                if (k >= 0) app.onKeyDown(k, (ev.key.keysym.mod & KMOD_CTRL) != 0);
            } else if (ev.type == SDL_KEYUP) {
                int k = mapSdlKey(ev.key.keysym.sym);
                if (k >= 0) app.onKeyUp(k);
            }
        }
        uint64_t tNow = SDL_GetPerformanceCounter();
        float dt = (float)((tNow - tPrev) / freq);
        tPrev = tNow;
        app.stepFrame(std::min(0.05f, std::max(0.001f, dt)));
        SDL_GL_SwapWindow(win);
    }

    app.audio.shutdown();
    app.renderer.shutdown();
    SDL_GL_DeleteContext(ctx);
    SDL_DestroyWindow(win);
    SDL_Quit();
    return 0;
}
#endif
