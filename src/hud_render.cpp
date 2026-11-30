// ============================================================================
// AGE OF EMPIRES III: REMASTERED NATIVE 3D DEMO — Native OpenGL 2D HUD & UI
// UTF-8 Cyrillic font renderer, AoE3:DE brass/mahogany frames, circular
// minimap, Home City Deck, Politicians, Selection Inspector & Command Card.
// ============================================================================
#include "renderer3d.hpp"
#include "font_atlas.hpp"
#include <cstdio>
#include <cmath>
#include <algorithm>

namespace aoe {

namespace {

// Decode one UTF-8 codepoint and advance index
uint32_t nextUtf8(const std::string& s, size_t& i) {
    uint8_t c = static_cast<uint8_t>(s[i++]);
    if (c < 0x80) return c;
    if ((c & 0xE0) == 0xC0 && i < s.size()) {
        uint8_t c2 = static_cast<uint8_t>(s[i++]);
        return ((c & 0x1F) << 6) | (c2 & 0x3F);
    }
    if ((c & 0xF0) == 0xE0 && i + 1 < s.size()) {
        uint8_t c2 = static_cast<uint8_t>(s[i++]);
        uint8_t c3 = static_cast<uint8_t>(s[i++]);
        return ((c & 0x0F) << 12) | ((c2 & 0x3F) << 6) | (c3 & 0x3F);
    }
    if ((c & 0xF8) == 0xF0 && i + 2 < s.size()) {
        i += 3;
        return '?';
    }
    return '?';
}

// Colonial brass & mahogany palette
const Vec4 COL_WOOD_BG   {0.11f, 0.08f, 0.055f, 0.93f};
const Vec4 COL_WOOD_ELEV {0.20f, 0.14f, 0.095f, 0.96f};
const Vec4 COL_WOOD_HOV  {0.29f, 0.21f, 0.135f, 0.98f};
const Vec4 COL_GOLD      {0.84f, 0.66f, 0.30f, 1.0f};
const Vec4 COL_GOLD_HI   {0.98f, 0.86f, 0.48f, 1.0f};
const Vec4 COL_GOLD_DIM  {0.48f, 0.37f, 0.17f, 0.9f};
const Vec4 COL_TEXT      {0.94f, 0.90f, 0.80f, 1.0f};
const Vec4 COL_MUTED     {0.74f, 0.68f, 0.58f, 1.0f};
const Vec4 COL_GREEN     {0.34f, 0.83f, 0.44f, 1.0f};
const Vec4 COL_RED       {0.90f, 0.32f, 0.28f, 1.0f};
const Vec4 COL_BLUE      {0.35f, 0.72f, 0.96f, 1.0f};

std::string fmtCost(const Cost& c) {
    std::string s;
    char buf[32];
    if (c.food > 0) { std::snprintf(buf, sizeof(buf), "Еда:%d ", (int)c.food); s += buf; }
    if (c.wood > 0) { std::snprintf(buf, sizeof(buf), "Лес:%d ", (int)c.wood); s += buf; }
    if (c.coin > 0) { std::snprintf(buf, sizeof(buf), "Мон:%d", (int)c.coin); s += buf; }
    return s;
}

} // namespace

// ----------------------------------------------------------------------------
// Low-Level Batched OpenGL 2D Primitives & UTF-8 Text
// ----------------------------------------------------------------------------
void Renderer3D::uiBegin() {
    glDisable(GL_DEPTH_TEST);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    gl::UseProgram(uiProg_);
    Mat4 ortho = Mat4::ortho(0, (float)viewW, (float)viewH, 0, -1, 1);
    gl::UniformMatrix4fv(gl::GetUniformLocation(uiProg_, "uOrtho"), 1, GL_FALSE, ortho.m);
    gl::Uniform1i(gl::GetUniformLocation(uiProg_, "uTex"), 0);
    gl::ActiveTexture(GL_TEXTURE0);
    uiVerts_.clear();
    uiUsingFont_ = false;
}

void Renderer3D::uiFlush() {
    if (uiVerts_.empty()) return;
    gl::UseProgram(uiProg_);
    gl::Uniform1i(gl::GetUniformLocation(uiProg_, "uMode"), uiUsingFont_ ? 1 : 0);
    glBindTexture(GL_TEXTURE_2D, uiUsingFont_ ? texFont_ : texWhite_);
    gl::BindVertexArray(uiVao_);
    gl::BindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    size_t maxV = 65535;
    size_t n = std::min(uiVerts_.size(), maxV);
    gl::BufferSubData(GL_ARRAY_BUFFER, 0, n * sizeof(UiVert), uiVerts_.data());
    glDrawArrays(GL_TRIANGLES, 0, (GLsizei)n);
    gl::BindVertexArray(0);
    uiVerts_.clear();
}

void Renderer3D::uiSetFont(bool useFont) {
    if (uiUsingFont_ != useFont) {
        uiFlush();
        uiUsingFont_ = useFont;
    }
}

void Renderer3D::uiRect(float x, float y, float w, float h, Vec4 c) {
    uiSetFont(false);
    UiVert v0{x, y, 0, 0, c.x, c.y, c.z, c.w};
    UiVert v1{x+w, y, 1, 0, c.x, c.y, c.z, c.w};
    UiVert v2{x+w, y+h, 1, 1, c.x, c.y, c.z, c.w};
    UiVert v3{x, y+h, 0, 1, c.x, c.y, c.z, c.w};
    uiVerts_.insert(uiVerts_.end(), {v0, v1, v2, v0, v2, v3});
}

void Renderer3D::uiFrame(float x, float y, float w, float h, Vec4 bg, Vec4 border, float bw) {
    uiRect(x, y, w, h, bg);
    uiRect(x, y, w, bw, border);
    uiRect(x, y + h - bw, w, bw, border);
    uiRect(x, y, bw, h, border);
    uiRect(x + w - bw, y, bw, h, border);
}

void Renderer3D::uiLine(float x1, float y1, float x2, float y2, float thickness, Vec4 c) {
    uiSetFont(false);
    float dx = x2 - x1, dy = y2 - y1;
    float l = std::hypot(dx, dy);
    if (l < 0.1f) return;
    float nx = (-dy / l) * thickness * 0.5f;
    float ny = ( dx / l) * thickness * 0.5f;
    UiVert v0{x1+nx, y1+ny, 0,0, c.x,c.y,c.z,c.w};
    UiVert v1{x2+nx, y2+ny, 0,0, c.x,c.y,c.z,c.w};
    UiVert v2{x2-nx, y2-ny, 0,0, c.x,c.y,c.z,c.w};
    UiVert v3{x1-nx, y1-ny, 0,0, c.x,c.y,c.z,c.w};
    uiVerts_.insert(uiVerts_.end(), {v0, v1, v2, v0, v2, v3});
}

void Renderer3D::uiCircle(float cx, float cy, float r, Vec4 c, int segs) {
    uiSetFont(false);
    for (int i = 0; i < segs; ++i) {
        float a0 = (i / (float)segs) * 2.0f * PI;
        float a1 = ((i + 1) / (float)segs) * 2.0f * PI;
        UiVert vc{cx, cy, 0,0, c.x,c.y,c.z,c.w};
        UiVert v0{cx + std::cos(a0)*r, cy + std::sin(a0)*r, 0,0, c.x,c.y,c.z,c.w};
        UiVert v1{cx + std::cos(a1)*r, cy + std::sin(a1)*r, 0,0, c.x,c.y,c.z,c.w};
        uiVerts_.insert(uiVerts_.end(), {vc, v0, v1});
    }
}

void Renderer3D::uiCircleRing(float cx, float cy, float r0, float r1, Vec4 c, int segs) {
    uiSetFont(false);
    for (int i = 0; i < segs; ++i) {
        float a0 = (i / (float)segs) * 2.0f * PI;
        float a1 = ((i + 1) / (float)segs) * 2.0f * PI;
        float c0 = std::cos(a0), s0 = std::sin(a0), c1 = std::cos(a1), s1 = std::sin(a1);
        UiVert p0{cx+c0*r0, cy+s0*r0, 0,0, c.x,c.y,c.z,c.w};
        UiVert p1{cx+c0*r1, cy+s0*r1, 0,0, c.x,c.y,c.z,c.w};
        UiVert p2{cx+c1*r1, cy+s1*r1, 0,0, c.x,c.y,c.z,c.w};
        UiVert p3{cx+c1*r0, cy+s1*r0, 0,0, c.x,c.y,c.z,c.w};
        uiVerts_.insert(uiVerts_.end(), {p0, p1, p2, p0, p2, p3});
    }
}

void Renderer3D::uiTexRect(float x, float y, float w, float h, GLuint tex, Vec4 tint) {
    uiFlush();
    gl::UseProgram(uiProg_);
    gl::Uniform1i(gl::GetUniformLocation(uiProg_, "uMode"), 2);
    glBindTexture(GL_TEXTURE_2D, tex);
    UiVert quad[6] = {
        {x,   y,   0, 0, tint.x, tint.y, tint.z, tint.w},
        {x+w, y,   1, 0, tint.x, tint.y, tint.z, tint.w},
        {x+w, y+h, 1, 1, tint.x, tint.y, tint.z, tint.w},
        {x,   y,   0, 0, tint.x, tint.y, tint.z, tint.w},
        {x+w, y+h, 1, 1, tint.x, tint.y, tint.z, tint.w},
        {x,   y+h, 0, 1, tint.x, tint.y, tint.z, tint.w},
    };
    gl::BindVertexArray(uiVao_);
    gl::BindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    gl::BufferSubData(GL_ARRAY_BUFFER, 0, sizeof(quad), quad);
    glDrawArrays(GL_TRIANGLES, 0, 6);
    gl::BindVertexArray(0);
}

float Renderer3D::measureText(const std::string& utf8, float px) const {
    float scale = px / FONT_BASE_PX;
    float w = 0;
    size_t i = 0;
    while (i < utf8.size()) {
        uint32_t cp = nextUtf8(utf8, i);
        auto it = glyphMap_.find(cp);
        if (it != glyphMap_.end()) w += FONT_GLYPHS[it->second].adv * scale;
        else w += px * 0.45f;
    }
    return w;
}

void Renderer3D::uiText(float x, float y, const std::string& utf8, float px, Vec4 c, int align) {
    if (utf8.empty()) return;
    uiSetFont(true);
    float scale = px / FONT_BASE_PX;
    if (align == 1) x -= measureText(utf8, px) * 0.5f;
    else if (align == 2) x -= measureText(utf8, px);

    float penX = x;
    size_t i = 0;
    while (i < utf8.size()) {
        uint32_t cp = nextUtf8(utf8, i);
        auto it = glyphMap_.find(cp);
        if (it == glyphMap_.end()) { penX += px * 0.4f; continue; }
        const GlyphMetric& g = FONT_GLYPHS[it->second];
        if (g.w > 0 && g.h > 0) {
            float gx = penX + g.ox * scale;
            float gy = y + g.oy * scale;
            float gw = g.w * scale;
            float gh = g.h * scale;
            float u0 = g.x / (float)FONT_ATLAS_W;
            float v0 = g.y / (float)FONT_ATLAS_H;
            float u1 = (g.x + g.w) / (float)FONT_ATLAS_W;
            float v1 = (g.y + g.h) / (float)FONT_ATLAS_H;
            UiVert a{gx,    gy,    u0, v0, c.x, c.y, c.z, c.w};
            UiVert b{gx+gw, gy,    u1, v0, c.x, c.y, c.z, c.w};
            UiVert d{gx+gw, gy+gh, u1, v1, c.x, c.y, c.z, c.w};
            UiVert e{gx,    gy+gh, u0, v1, c.x, c.y, c.z, c.w};
            uiVerts_.insert(uiVerts_.end(), {a, b, d, a, d, e});
        }
        penX += g.adv * scale;
    }
}

bool Renderer3D::addBtn(float x, float y, float w, float h, const std::string& id, const std::string& tt,
                        bool disabled, std::function<void()> cb) {
    bool hov = (mouseX >= x && mouseX <= x + w && mouseY >= y && mouseY <= y + h);
    if (hov && !tt.empty()) hoveredTooltip = tt;
    buttons.push_back({x, y, w, h, id, tt, disabled, std::move(cb)});
    return hov;
}

bool Renderer3D::isPointInMinimap(float sx, float sy) const {
    return std::hypot(sx - miniCx, sy - miniCy) <= miniRad + 4.0f;
}

Vec2 Renderer3D::minimapToWorld(float sx, float sy) const {
    float nx = (sx - miniCx) / (miniRad * 1.32f);
    float ny = (sy - (miniCy - miniRad * 0.92f)) / (miniRad * 1.84f);
    float u = nx * (MAP_W + MAP_H);
    float v = ny * (MAP_W + MAP_H);
    return {clampf((u + v) * 0.5f, 2.0f, MAP_W - 2.0f), clampf((v - u) * 0.5f, 2.0f, MAP_H - 2.0f)};
}

bool Renderer3D::isPointOverUI(float sx, float sy) const {
    if (screen == UiScreen::Title || modal != ModalKind::None) return true;
    if (isPointInMinimap(sx, sy)) return true;
    for (const auto& b : buttons) {
        if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) return true;
    }
    // Bottom console strip
    if (sy >= viewH - 152.0f && (sx < 345.0f || sx > viewW - 350.0f || (sx > viewW * 0.5f - 210.0f && sx < viewW * 0.5f + 210.0f)))
        return true;
    return false;
}

// ----------------------------------------------------------------------------
// Main Render Orchestrator
// ----------------------------------------------------------------------------
void Renderer3D::render(Simulation& sim, const std::function<void()>& onStartMatch,
                        const std::function<void(int)>& onFocusUnit,
                        const std::function<void()>& onNextIdle,
                        const std::function<void()>& onSelectExplorer,
                        const std::function<void(BuildingType)>& onEnterBuild,
                        const std::function<void()>& onEnterAttackMove,
                        const std::function<void()>& onEnterCrackshot) {
    buttons.clear();
    hoveredTooltip.clear();

    updateCameraMatrices(sim);
    collectScene(sim);
    renderPass3D(sim);

    uiBegin();
    if (screen == UiScreen::Title) {
        drawTitleScreen(onStartMatch);
    } else {
        drawWorldOverlays(sim);
        drawHud(sim, onFocusUnit, onNextIdle, onSelectExplorer, onEnterBuild, onEnterAttackMove, onEnterCrackshot);
        if (sim.gameOver && modal != ModalKind::GameOver) modal = ModalKind::GameOver;
        if (modal != ModalKind::None) drawModals(sim, onStartMatch);

        // Tooltip near cursor
        if (!hoveredTooltip.empty()) {
            float tw = std::min(340.0f, measureText(hoveredTooltip, 13.0f) + 22.0f);
            float th = 32.0f;
            float tx = clampf(mouseX - tw * 0.5f, 12.0f, viewW - tw - 12.0f);
            float ty = std::max(12.0f, mouseY - th - 16.0f);
            uiFrame(tx, ty, tw, th, {0.09f, 0.06f, 0.04f, 0.96f}, COL_GOLD, 1.4f);
            uiText(tx + 11.0f, ty + 8.0f, hoveredTooltip, 13.0f, COL_TEXT, 0);
        }
    }
    uiFlush();
    glEnable(GL_DEPTH_TEST);
}

// ----------------------------------------------------------------------------
// World-Space 2D Tactical Overlays (HP Bars, Floating Text, Rally, Marquee)
// ----------------------------------------------------------------------------
void Renderer3D::drawWorldOverlays(const Simulation& sim) {
    // Trade Sockets labels
    for (const auto& s : sim.tradeSockets) {
        if (s.buildingId >= 0 || !sim.isPointExplored(s.x, s.y)) continue;
        Vec3 p = worldToScreen(sim, s.x, s.y, 0.8f);
        if (p.z > 1.0f) continue;
        uiText(p.x + 1, p.y + 1, "Фактория (200 лес)", 12.0f, {0,0,0,0.8f}, 1);
        uiText(p.x, p.y, "Фактория (200 лес)", 12.0f, COL_GOLD_HI, 1);
    }

    // Selected Building Rally Flag Lines
    for (const auto& b : sim.buildings) {
        if (!b.selected || b.owner != 0) continue;
        if (b.type != BuildingType::TownCenter && b.type != BuildingType::Barracks &&
            b.type != BuildingType::Stable && b.type != BuildingType::Foundry && b.type != BuildingType::Fort) continue;
        Vec3 p1 = worldToScreen(sim, b.x, b.y, 0.5f);
        Vec3 p2 = worldToScreen(sim, b.rallyX, b.rallyY, 0.1f);
        if (p1.z <= 1.0f && p2.z <= 1.0f) {
            uiLine(p1.x, p1.y, p2.x, p2.y, 2.0f, {0.98f, 0.86f, 0.42f, 0.82f});
            uiLine(p2.x, p2.y, p2.x, p2.y - 20.0f, 2.0f, COL_GOLD_HI);
            Vec3 c = CIV_DEFS[(int)sim.players[0].civId].color;
            uiRect(p2.x, p2.y - 20.0f, 12.0f, 8.0f, {c.x, c.y, c.z, 0.95f});
        }
    }

    // Building HP / Build / Training Bars
    for (const auto& b : sim.buildings) {
        if (b.owner != 0 && !sim.isPointExplored(b.x, b.y)) continue;
        if (!b.selected && b.hp >= b.maxHp && b.built && b.queue.empty() && b.type != BuildingType::TradingPost) continue;
        float topH = (b.type == BuildingType::TownCenter || b.type == BuildingType::Outpost || b.type == BuildingType::Fort) ? 4.4f : 2.8f;
        Vec3 p = worldToScreen(sim, b.x, b.y, topH);
        if (p.z > 1.0f || p.x < -60 || p.x > viewW + 60) continue;
        if (b.selected || b.hp < b.maxHp || !b.built) {
            uiRect(p.x - 25, p.y - 1, 50, 7, {0,0,0,0.85f});
            uiRect(p.x - 24, p.y, 48.0f * clampf(b.hp / b.maxHp, 0, 1), 5, b.owner == 0 ? COL_GREEN : COL_RED);
        }
        if (!b.built) {
            uiRect(p.x - 25, p.y + 7, 50, 6, {0,0,0,0.85f});
            uiRect(p.x - 24, p.y + 8, 48.0f * b.buildProgress, 4, COL_GOLD_HI);
        } else if (b.owner == 0 && !b.queue.empty()) {
            float prog = clampf(b.queue[0].progress / std::max(0.1f, b.queue[0].duration), 0, 1);
            uiRect(p.x - 25, p.y + 7, 50, 6, {0,0,0,0.85f});
            uiRect(p.x - 24, p.y + 8, 48.0f * prog, 4, COL_BLUE);
        }
        if (b.type == BuildingType::TradingPost && b.built) {
            const char* lbl = b.tradeMode == ResType::XP ? "★ XP" : b.tradeMode == ResType::Food ? "ЕДА" : b.tradeMode == ResType::Wood ? "ЛЕС" : "МОН";
            uiText(p.x, p.y - 18, lbl, 12.0f, COL_GOLD_HI, 1);
        }
    }

    // Unit HP Bars
    for (const auto& u : sim.units) {
        if (u.owner != 0 && !sim.isPointVisible(u.x, u.y)) continue;
        if (!u.selected && u.hp >= u.maxHp && !u.incapacitated) continue;
        Vec3 p = worldToScreen(sim, u.x, u.y, u.type == UnitType::Hussar ? 2.35f : 1.75f);
        if (p.z > 1.0f || p.x < -40 || p.x > viewW + 40) continue;
        float ratio = u.incapacitated ? u.reviveProgress : clampf(u.hp / u.maxHp, 0, 1);
        Vec4 col = u.incapacitated ? COL_GOLD_HI : (u.owner == 0 ? COL_GREEN : u.owner < 0 ? Vec4{0.92f,0.62f,0.24f,1} : COL_RED);
        uiRect(p.x - 14, p.y - 1, 28, 6, {0,0,0,0.85f});
        uiRect(p.x - 13, p.y, 26.0f * ratio, 4, col);
    }

    // Floating Combat / XP / Resource Texts
    for (const auto& ft : sim.floatingTexts) {
        Vec3 p = worldToScreen(sim, ft.x, ft.y, ft.z);
        if (p.z > 1.0f) continue;
        float a = clampf(ft.life / (ft.maxLife * 0.4f), 0.0f, 1.0f);
        uiText(p.x + 1, p.y + 1, ft.text, 14.0f, {0, 0, 0, a * 0.85f}, 1);
        uiText(p.x, p.y, ft.text, 14.0f, {ft.color.x, ft.color.y, ft.color.z, a}, 1);
    }

    // Golden Selection Marquee Box
    if (boxActive) {
        float x = std::min(boxX1, boxX2), y = std::min(boxY1, boxY2);
        float w = std::fabs(boxX2 - boxX1), h = std::fabs(boxY2 - boxY1);
        uiFrame(x, y, w, h, {0.96f, 0.82f, 0.36f, 0.16f}, COL_GOLD_HI, 1.5f);
    }
}

// ----------------------------------------------------------------------------
// Title & Skirmish Setup Screen (Over Live 3D Backdrop!)
// ----------------------------------------------------------------------------
void Renderer3D::drawTitleScreen(const std::function<void()>& onStartMatch) {
    uiRect(0, 0, (float)viewW, (float)viewH, {0.06f, 0.04f, 0.025f, 0.78f});
    float pw = std::min(840.0f, viewW - 40.0f);
    float ph = 490.0f;
    float px = (viewW - pw) * 0.5f;
    float py = (viewH - ph) * 0.5f;

    uiFrame(px, py, pw, ph, {0.13f, 0.09f, 0.06f, 0.97f}, COL_GOLD, 2.2f);
    uiText(px + pw * 0.5f, py + 22, "AGEOFEMPIRES PROJECT  ·  NATIVE 3D OPENGL EXECUTABLE", 12.0f, COL_GOLD, 1);
    uiText(px + pw * 0.5f, py + 44, "AGE OF EMPIRES III: REMASTERED", 32.0f, COL_GOLD_HI, 1);
    uiText(px + pw * 0.5f, py + 86, "Урезанная 3D демо-версия: Метрополия, Исследователь, Торговый путь, 3 Эпохи и ИИ", 13.5f, COL_MUTED, 1);
    uiRect(px + 28, py + 114, pw - 56, 1.2f, COL_GOLD_DIM);

    uiText(px + 28, py + 128, "ВЫБЕРИТЕ КОЛОНИАЛЬНУЮ ДЕРЖАВУ:", 14.0f, COL_GOLD, 0);

    float gap = 14.0f;
    float cw = (pw - 56.0f - gap * 2.0f) / 3.0f;
    float ch = 175.0f;
    float cy = py + 156.0f;
    for (int i = 0; i < 3; ++i) {
        const CivDef& c = CIV_DEFS[i];
        float cx = px + 28.0f + i * (cw + gap);
        bool sel = (titleCiv == c.id);
        bool hov = addBtn(cx, cy, cw, ch, "civ", "", false, [this, id = c.id]() { titleCiv = id; });
        uiFrame(cx, cy, cw, ch, sel ? Vec4{0.27f, 0.19f, 0.11f, 0.98f} : (hov ? COL_WOOD_HOV : COL_WOOD_ELEV),
                sel ? COL_GOLD_HI : COL_GOLD_DIM, sel ? 2.2f : 1.2f);
        // Flag swatch
        uiFrame(cx + 12, cy + 12, 26, 22, {c.color.x, c.color.y, c.color.z, 1}, {c.accent.x, c.accent.y, c.accent.z, 1}, 2.0f);
        uiText(cx + 46, cy + 12, c.name, 14.0f, COL_GOLD_HI, 0);
        uiText(cx + 46, cy + 31, std::string("Метрополия: ") + c.homeCity, 11.5f, COL_MUTED, 0);
        uiText(cx + 12, cy + 56, c.leader, 12.0f, COL_TEXT, 0);
        // Wrap description cleanly into 3 short lines
        std::string d = c.desc;
        float ly = cy + 84.0f;
        size_t pos = 0;
        while (pos < d.size() && ly < cy + ch - 18.0f) {
            size_t take = d.size() - pos;
            while (take > 1 && measureText(d.substr(pos, take), 12.0f) > cw - 24.0f) {
                size_t sp = d.rfind(' ', pos + take - 1);
                if (sp != std::string::npos && sp > pos) take = sp - pos;
                else take--;
            }
            uiText(cx + 12, ly, d.substr(pos, take), 12.0f, COL_TEXT, 0);
            pos += take;
            while (pos < d.size() && d[pos] == ' ') pos++;
            ly += 18.0f;
        }
    }

    // Difficulty picker + Launch button
    float ry = py + 356.0f;
    uiRect(px + 28, ry - 12, pw - 56, 1.0f, COL_GOLD_DIM);
    uiText(px + 28, ry + 10, "Сложность ИИ:", 14.0f, COL_GOLD, 0);
    const char* dNames[3] = {"Лёгкий", "Средний", "Сложный"};
    for (int i = 0; i < 3; ++i) {
        float dx = px + 165.0f + i * 98.0f;
        bool sel = ((int)titleDiff == i);
        bool hov = addBtn(dx, ry, 90, 36, "diff", "", false, [this, i]() { titleDiff = (Difficulty)i; });
        uiFrame(dx, ry, 90, 36, sel ? Vec4{0.38f,0.27f,0.12f,1} : (hov ? COL_WOOD_HOV : COL_WOOD_ELEV),
                sel ? COL_GOLD_HI : COL_GOLD_DIM, sel ? 2.0f : 1.2f);
        uiText(dx + 45, ry + 9, dNames[i], 13.0f, sel ? COL_GOLD_HI : COL_TEXT, 1);
    }

    float bx = px + pw - 278.0f;
    bool bHov = addBtn(bx, ry - 2, 250, 42, "start", "", false, onStartMatch);
    uiFrame(bx, ry - 2, 250, 42, bHov ? Vec4{0.98f,0.84f,0.44f,1} : Vec4{0.86f,0.67f,0.26f,1}, {1,0.95f,0.75f,1}, 2.0f);
    uiText(bx + 125, ry + 10, "★ В БОЙ — НАЧАТЬ", 15.5f, {0.10f, 0.06f, 0.02f, 1}, 1);

    uiText(px + pw * 0.5f, py + ph - 36, "3D OpenGL 3.3 · Тени 2048px · Z/X — вращение 3D-камеры · Колёсико — 3D зум · H — Метрополия", 12.0f, COL_MUTED, 1);
}

// ----------------------------------------------------------------------------
// In-Game AoE III: DE HUD
// ----------------------------------------------------------------------------
void Renderer3D::drawHud(Simulation& sim,
                         const std::function<void(int)>& onFocusUnit,
                         const std::function<void()>& onNextIdle,
                         const std::function<void()>& onSelectExplorer,
                         const std::function<void(BuildingType)>& onEnterBuild,
                         const std::function<void()>& onEnterAttackMove,
                         const std::function<void()>& onEnterCrackshot) {
    const PlayerState& p0 = sim.players[0];
    const CivDef& civ = CIV_DEFS[(int)p0.civId];

    // 1. TOP-LEFT: Home City Flag + Age Crest
    {
        float hx = 12, hy = 12, hw = 148, hh = 56;
        bool ready = p0.shipmentsAvailable > 0;
        bool hov = addBtn(hx, hy, hw, hh, "hc", "Метрополия и Поставки (H)", false, [this]() {
            modal = (modal == ModalKind::HomeCity) ? ModalKind::None : ModalKind::HomeCity;
        });
        Vec4 border = ready ? COL_GOLD_HI : (hov ? COL_GOLD_HI : COL_GOLD);
        uiFrame(hx, hy, hw, hh, hov ? COL_WOOD_HOV : COL_WOOD_BG, border, ready ? 2.4f : 1.5f);
        uiFrame(hx + 10, hy + 9, 18, 13, {civ.color.x, civ.color.y, civ.color.z, 1}, {civ.accent.x, civ.accent.y, civ.accent.z, 1}, 1.2f);
        uiText(hx + 36, hy + 7, civ.homeCity, 14.0f, COL_GOLD_HI, 0);
        // XP progress track
        uiRect(hx + 10, hy + 29, hw - 20, 7, {0.06f, 0.04f, 0.03f, 1});
        float xpPct = clampf(p0.xp / std::max(1.0f, p0.xpNext), 0, 1);
        uiRect(hx + 10, hy + 29, (hw - 20) * xpPct, 7, COL_BLUE);
        char xpBuf[40]; std::snprintf(xpBuf, sizeof(xpBuf), "%d / %d XP (H)", (int)p0.xp, (int)p0.xpNext);
        uiText(hx + hw * 0.5f, hy + 39, xpBuf, 10.5f, COL_MUTED, 1);

        if (ready) {
            uiCircle(hx + hw - 2, hy + 2, 13.0f, COL_GOLD_HI, 20);
            char sb[8]; std::snprintf(sb, sizeof(sb), "%d", p0.shipmentsAvailable);
            uiText(hx + hw - 2, hy - 6, sb, 13.5f, {0.1f,0.06f,0.02f,1}, 1);
        }
        if (!p0.shipmentQueue.empty()) {
            char tb[24]; std::snprintf(tb, sizeof(tb), "Плывёт: %dс", (int)std::ceil(p0.shipmentQueue[0].timer));
            uiFrame(hx + 20, hy + hh + 3, hw - 40, 18, {0.11f,0.28f,0.44f,0.95f}, COL_BLUE, 1.0f);
            uiText(hx + hw * 0.5f, hy + hh + 5, tb, 11.0f, COL_TEXT, 1);
        }

        // Age Crest next to Home City Flag
        float ax = hx + hw + 10, aw = 186, ah = 46;
        uiFrame(ax, hy, aw, ah, COL_WOOD_BG, COL_GOLD, 1.5f);
        uiCircle(ax + 22, hy + 23, 14.0f, COL_GOLD, 20);
        uiText(ax + 22, hy + 15, AGE_ROMAN[p0.age], 14.0f, {0.1f,0.06f,0.02f,1}, 1);
        uiText(ax + 44, hy + 8, AGE_NAMES[p0.age], 13.0f, COL_GOLD_HI, 0);
        if (p0.ageUp.active) {
            float pct = clampf(p0.ageUp.progress / std::max(0.1f, p0.ageUp.duration), 0, 1);
            uiRect(ax + 44, hy + 30, aw - 54, 7, {0.06f,0.04f,0.03f,1});
            uiRect(ax + 44, hy + 30, (aw - 54) * pct, 7, COL_GOLD_HI);
        } else {
            uiText(ax + 44, hy + 26, civ.shortName, 11.0f, COL_MUTED, 0);
        }
    }

    // 2. TOP-RIGHT: Clock, 3D Camera Orbit, Speed, Pause, Sound, Help, Menu
    {
        float rw = 310, rh = 38, rx = viewW - rw - 12, ry = 12;
        uiFrame(rx, ry, rw, rh, COL_WOOD_BG, COL_GOLD, 1.5f);
        int mins = (int)(sim.time / 60.0f), secs = (int)sim.time % 60;
        char clk[16]; std::snprintf(clk, sizeof(clk), "%02d:%02d", mins, secs);
        uiText(rx + 32, ry + 11, clk, 14.0f, COL_GOLD_HI, 1);

        struct TopBtn { const char* lbl; const char* tt; std::function<void()> fn; bool active; };
        char spdLbl[8]; std::snprintf(spdLbl, sizeof(spdLbl), "%.1gx", sim.speed);
        TopBtn tbtns[7] = {
            {"<", "Повернуть 3D камеру влево (Z)", [this](){ camYaw += PI / 6.0f; }, false},
            {">", "Повернуть 3D камеру вправо (X)", [this](){ camYaw -= PI / 6.0f; }, false},
            {spdLbl, "Скорость игры", [&sim](){ sim.speed = (sim.speed < 1.2f) ? 1.5f : (sim.speed < 1.8f ? 2.0f : 1.0f); }, false},
            {sim.paused ? ">" : "||", "Пауза", [&sim](){ sim.paused = !sim.paused; }, sim.paused},
            {(sim.audio && sim.audio->enabled) ? "ЗВ" : "X", "Вкл/Выкл звук", [&sim](){ if (sim.audio) sim.audio->enabled = !sim.audio->enabled; }, false},
            {"?", "Справка и клавиши", [this](){ modal = (modal == ModalKind::Help) ? ModalKind::None : ModalKind::Help; }, false},
            {"M", "Меню новой схватки", [this, &sim](){ sim.paused = true; modal = ModalKind::None; screen = UiScreen::Title; }, false},
        };
        for (int i = 0; i < 7; ++i) {
            float bx = rx + 64.0f + i * 34.0f;
            bool hov = addBtn(bx, ry + 5, 30, 28, "top", tbtns[i].tt, false, tbtns[i].fn);
            uiFrame(bx, ry + 5, 30, 28, tbtns[i].active ? Vec4{0.52f,0.36f,0.12f,1} : (hov ? COL_WOOD_HOV : COL_WOOD_ELEV),
                    hov ? COL_GOLD_HI : COL_GOLD_DIM, 1.0f);
            uiText(bx + 15, ry + 12, tbtns[i].lbl, 12.0f, COL_TEXT, 1);
        }
    }

    // 3. RIGHT-SIDE NOTIFICATIONS (cleanly word-wrapped, zero clipping!)
    {
        float ny = 60.0f;
        float maxW = std::min(370.0f, viewW * 0.42f);
        for (const auto& n : sim.notifications) {
            std::vector<std::string> lines;
            size_t pos = 0;
            while (pos < n.text.size() && lines.size() < 2) {
                size_t take = n.text.size() - pos;
                while (take > 1 && measureText(n.text.substr(pos, take), 12.0f) > maxW - 24.0f) {
                    size_t sp = n.text.rfind(' ', pos + take - 1);
                    if (sp != std::string::npos && sp > pos) take = sp - pos;
                    else take--;
                }
                lines.push_back(n.text.substr(pos, take));
                pos += take;
                while (pos < n.text.size() && n.text[pos] == ' ') pos++;
            }
            float actualW = 140.0f;
            for (const auto& l : lines) actualW = std::max(actualW, measureText(l, 12.0f) + 26.0f);
            float nh = lines.size() == 1 ? 28.0f : 44.0f;
            float nx = viewW - actualW - 12.0f;
            Vec4 acc = n.kind == 1 ? COL_GOLD_HI : n.kind == 3 ? COL_RED : n.kind == 2 ? Vec4{0.95f,0.65f,0.22f,1} : COL_GOLD;
            Vec4 bg = n.kind == 3 ? Vec4{0.24f,0.08f,0.07f,0.94f} : COL_WOOD_BG;
            uiFrame(nx, ny, actualW, nh, bg, COL_GOLD_DIM, 1.0f);
            uiRect(nx, ny, 4, nh, acc);
            for (size_t li = 0; li < lines.size(); ++li) {
                uiText(nx + 12, ny + 7.0f + li * 16.0f, lines[li], 12.0f, COL_TEXT, 0);
            }
            ny += nh + 5.0f;
        }
    }

    // 4. BOTTOM-LEFT: Circular Minimap + Resource Ledger
    drawMinimap(sim);
    {
        float rx = miniCx + miniRad + 12.0f;
        float rw = 148.0f, rh = 136.0f, ry = viewH - rh - 12.0f;
        uiFrame(rx, ry, rw, rh, COL_WOOD_BG, COL_GOLD, 1.5f);

        char bF[32], bW[32], bC[32], bP[32];
        std::snprintf(bF, sizeof(bF), "%d", (int)p0.food);
        std::snprintf(bW, sizeof(bW), "%d", (int)p0.wood);
        std::snprintf(bC, sizeof(bC), "%d", (int)p0.coin);
        std::snprintf(bP, sizeof(bP), "%d/%d", p0.popUsed, p0.popCap);

        auto resRow = [&](float y, const char* lbl, const char* val, Vec4 vc) {
            uiText(rx + 10, y, lbl, 13.0f, COL_MUTED, 0);
            uiText(rx + rw - 10, y, val, 13.5f, vc, 2);
        };
        resRow(ry + 9,  "Еда:", bF, {1.0f, 0.72f, 0.45f, 1});
        resRow(ry + 31, "Дерево:", bW, {0.62f, 0.85f, 0.46f, 1});
        resRow(ry + 53, "Монеты:", bC, COL_GOLD_HI);
        resRow(ry + 75, "Насел.:", bP, p0.popUsed >= p0.popCap ? COL_RED : COL_TEXT);

        int idleCnt = 0;
        for (const auto& u : sim.units) if (u.owner == 0 && u.type == UnitType::Settler && u.state == UnitState::Idle) idleCnt++;
        char idlBuf[24]; std::snprintf(idlBuf, sizeof(idlBuf), "Св: %d", idleCnt);
        bool iHov = addBtn(rx + 8, ry + 101, 63, 26, "idle", "Свободный поселенец (.)", false, onNextIdle);
        uiFrame(rx + 8, ry + 101, 63, 26, idleCnt > 0 ? Vec4{0.48f,0.30f,0.08f,1} : (iHov ? COL_WOOD_HOV : COL_WOOD_ELEV),
                idleCnt > 0 ? COL_GOLD_HI : COL_GOLD_DIM, 1.2f);
        uiText(rx + 39.5f, ry + 107, idlBuf, 12.0f, COL_TEXT, 1);

        bool eHov = addBtn(rx + 77, ry + 101, 63, 26, "exp", "Выбрать Исследователя (E)", false, onSelectExplorer);
        uiFrame(rx + 77, ry + 101, 63, 26, eHov ? COL_WOOD_HOV : COL_WOOD_ELEV, COL_GOLD_DIM, 1.2f);
        uiText(rx + 108.5f, ry + 107, "Герой", 12.0f, COL_GOLD_HI, 1);
    }

    // 5. BOTTOM-CENTER: Selection Inspector
    std::vector<const Unit*> selU;
    std::vector<const Building*> selB;
    for (const auto& u : sim.units) if (u.selected) selU.push_back(&u);
    for (const auto& b : sim.buildings) if (b.selected) selB.push_back(&b);

    float cmdW = 334.0f, cmdH = 148.0f;
    float cmdX = viewW - cmdW - 12.0f, cmdY = viewH - cmdH - 12.0f;
    float selL = miniCx + miniRad + 170.0f;
    float selR = cmdX - 10.0f;
    float selW = std::max(210.0f, std::min(400.0f, selR - selL));
    float selX = (selL + selR - selW) * 0.5f;
    float selH = 136.0f, selY = viewH - selH - 12.0f;
    uiFrame(selX, selY, selW, selH, COL_WOOD_BG, COL_GOLD, 1.5f);

    if (selU.empty() && selB.empty()) {
        uiText(selX + 12, selY + 10, civ.name, 14.5f, COL_GOLD_HI, 0);
        uiRect(selX + 10, selY + 32, selW - 20, 1, COL_GOLD_DIM);
        uiText(selX + 12, selY + 42, "ЛКМ / Рамка — выбор отряда, ПКМ — приказ", 12.0f, COL_MUTED, 0);
        uiText(selX + 12, selY + 64, "H — Метрополия · Space — Ратуша · Z/X — 3D угол", 12.0f, COL_MUTED, 0);
        uiText(selX + 12, selY + 86, "Точка (.) — свободный поселенец · E — Герой", 12.0f, COL_MUTED, 0);
    } else if (selU.size() == 1) {
        const Unit* u = selU[0];
        const UnitDef& d = UNIT_DEFS[(int)u->type];
        uiText(selX + 12, selY + 9, d.name, 15.0f, COL_GOLD_HI, 0);
        uiText(selX + selW - 12, selY + 11, d.role, 11.5f, COL_MUTED, 2);
        uiRect(selX + 10, selY + 32, selW - 20, 1, COL_GOLD_DIM);
        uiRect(selX + 12, selY + 42, selW - 110, 10, {0.06f,0.04f,0.03f,1});
        uiRect(selX + 12, selY + 42, (selW - 110) * clampf(u->hp / u->maxHp, 0, 1), 10, u->owner == 0 ? COL_GREEN : COL_RED);
        char hpBuf[32]; std::snprintf(hpBuf, sizeof(hpBuf), "%d / %d ОЗ", (int)std::ceil(u->hp), (int)u->maxHp);
        uiText(selX + selW - 12, selY + 40, hpBuf, 12.0f, COL_TEXT, 2);

        char stBuf[96];
        std::snprintf(stBuf, sizeof(stBuf), "Атака: %d   Дальн.: %.1f   Скор.: %.1f",
                      (int)sim.getUnitAttack(u->type, u->owner, d.meleeOnly), d.range, d.speed);
        uiText(selX + 12, selY + 64, stBuf, 12.5f, COL_TEXT, 0);
        if (u->incapacitated)
            uiText(selX + 12, selY + 90, "Ранен! Подведите союзника или выкупите в Ратуше.", 11.5f, COL_RED, 0);
    } else if (selU.size() > 1) {
        char hd[48]; std::snprintf(hd, sizeof(hd), "Отряд (%d)", (int)selU.size());
        uiText(selX + 12, selY + 9, hd, 14.5f, COL_GOLD_HI, 0);
        uiRect(selX + 10, selY + 31, selW - 20, 1, COL_GOLD_DIM);
        int cols = 7;
        float bw = (selW - 24 - (cols - 1) * 4) / cols;
        for (size_t i = 0; i < std::min<size_t>(14, selU.size()); ++i) {
            const Unit* u = selU[i];
            float bx = selX + 12 + (i % cols) * (bw + 4);
            float by = selY + 38 + (i / cols) * 44;
            bool hov = addBtn(bx, by, bw, 38, "mu", UNIT_DEFS[(int)u->type].name, false, [onFocusUnit, id = u->id]() { onFocusUnit(id); });
            uiFrame(bx, by, bw, 38, hov ? COL_WOOD_HOV : COL_WOOD_ELEV, COL_GOLD_DIM, 1.0f);
            uiText(bx + bw * 0.5f, by + 6, UNIT_DEFS[(int)u->type].shortTag, 11.0f, COL_GOLD_HI, 1);
            uiRect(bx + 4, by + 28, (bw - 8) * clampf(u->hp / u->maxHp, 0, 1), 4, COL_GREEN);
        }
    } else if (!selB.empty()) {
        const Building* b = selB[0];
        const BuildingDef& d = BUILDING_DEFS[(int)b->type];
        const char* bName = (b->type == BuildingType::House && CIV_DEFS[(int)sim.players[b->owner].civId].manorSettler) ? d.britishName : d.name;
        uiText(selX + 12, selY + 9, bName, 15.0f, COL_GOLD_HI, 0);
        uiText(selX + selW - 12, selY + 11, b->built ? CIV_DEFS[(int)sim.players[b->owner].civId].shortName : "Строится...", 11.5f, COL_MUTED, 2);
        uiRect(selX + 10, selY + 32, selW - 20, 1, COL_GOLD_DIM);
        uiRect(selX + 12, selY + 42, selW - 120, 10, {0.06f,0.04f,0.03f,1});
        uiRect(selX + 12, selY + 42, (selW - 120) * clampf(b->hp / b->maxHp, 0, 1), 10, b->owner == 0 ? COL_GREEN : COL_RED);
        char hpBuf[32]; std::snprintf(hpBuf, sizeof(hpBuf), "%d / %d", (int)std::ceil(b->hp), (int)b->maxHp);
        uiText(selX + selW - 12, selY + 40, hpBuf, 12.0f, COL_TEXT, 2);
        uiText(selX + 12, selY + 62, d.desc, 11.5f, COL_MUTED, 0);

        if (b->owner == 0 && !b->queue.empty()) {
            float prog = clampf(b->queue[0].progress / std::max(0.1f, b->queue[0].duration), 0, 1);
            uiRect(selX + 12, selY + 88, selW - 24, 6, {0.06f,0.04f,0.03f,1});
            uiRect(selX + 12, selY + 88, (selW - 24) * prog, 6, COL_BLUE);
            for (size_t qi = 0; qi < b->queue.size(); ++qi) {
                float qx = selX + 12 + qi * 42;
                const char* qTag = b->queue[qi].isUpgrade ? "УЛЧ" : UNIT_DEFS[b->queue[qi].id].shortTag;
                bool hov = addBtn(qx, selY + 100, 38, 26, "cq", "Нажмите чтобы отменить", false, [&sim, bid = b->id, qi]() { sim.cancelQueueItem(bid, (int)qi); });
                uiFrame(qx, selY + 100, 38, 26, hov ? Vec4{0.42f,0.16f,0.14f,1} : COL_WOOD_ELEV, COL_GOLD, 1.0f);
                uiText(qx + 19, selY + 106, qTag, 11.0f, COL_TEXT, 1);
            }
        }
    }

    // 6. BOTTOM-RIGHT: 4x3 Context Command Card
    uiFrame(cmdX, cmdY, cmdW, cmdH, COL_WOOD_BG, COL_GOLD, 1.5f);
    int slot = 0;
    auto pushCmd = [&](const std::string& label, const std::string& hk, const std::string& sub,
                       const std::string& tt, bool disabled, bool hi, std::function<void()> cb) {
        if (slot >= 12) return;
        int col = slot % 4, row = slot / 4;
        float bw = (cmdW - 24.0f - 15.0f) / 4.0f;
        float bh = (cmdH - 20.0f - 10.0f) / 3.0f;
        float bx = cmdX + 12.0f + col * (bw + 5.0f);
        float by = cmdY + 10.0f + row * (bh + 5.0f);
        bool hov = addBtn(bx, by, bw, bh, "cmd", tt, disabled, std::move(cb));
        Vec4 bg = disabled ? Vec4{0.12f,0.09f,0.06f,0.6f} : (hov ? COL_WOOD_HOV : COL_WOOD_ELEV);
        Vec4 brd = hi ? COL_GOLD_HI : (hov && !disabled ? COL_GOLD_HI : COL_GOLD_DIM);
        uiFrame(bx, by, bw, bh, bg, brd, hi ? 1.8f : 1.0f);
        if (!hk.empty()) uiText(bx + 4, by + 2, hk, 9.5f, COL_GOLD, 0);
        uiText(bx + bw * 0.5f, by + 11, label, 11.0f, disabled ? COL_MUTED : COL_TEXT, 1);
        if (!sub.empty()) uiText(bx + bw * 0.5f, by + 26, sub, 9.5f, disabled ? Vec4{0.75f,0.45f,0.4f,0.9f} : COL_GOLD_HI, 1);
        slot++;
    };

    if (!selU.empty() && selU[0]->owner == 0 && !selU[0]->incapacitated) {
        bool hasSet = false, hasExp = false, hasMil = false;
        std::vector<int> ownIds;
        for (const auto* u : selU) {
            if (u->owner != 0) continue;
            ownIds.push_back(u->id);
            if (u->type == UnitType::Settler) hasSet = true;
            else if (u->type == UnitType::Explorer) hasExp = true;
            else hasMil = true;
        }
        if (hasSet) {
            const BuildingType bList[8] = {BuildingType::House, BuildingType::Mill, BuildingType::Market, BuildingType::TradingPost,
                                           BuildingType::Barracks, BuildingType::Stable, BuildingType::Foundry, BuildingType::Outpost};
            for (BuildingType bt : bList) {
                const BuildingDef& d = BUILDING_DEFS[(int)bt];
                Cost c = sim.getBuildingCost(bt, 0);
                bool lock = p0.age < d.ageReq;
                bool dis = lock || !sim.canAfford(0, c);
                const char* nm = (bt == BuildingType::House && civ.manorSettler) ? "Усадьба" : d.name;
                std::string sub = lock ? (std::string("Эпоха ") + AGE_ROMAN[d.ageReq]) : (std::to_string((int)c.wood) + " лес");
                pushCmd(nm, d.hotkey, sub, std::string(nm) + " — " + d.desc, dis, false, [onEnterBuild, bt](){ onEnterBuild(bt); });
            }
        }
        if (hasExp && !hasSet) {
            int cd = (int)std::ceil(selU[0]->crackshotTimer);
            std::string sub = cd > 0 ? (std::to_string(cd) + "с") : "145 ур.";
            pushCmd("Выстрел", "C", sub, "Меткий выстрел (C): 145 урона врагу или стражу клада", cd > 0, cd == 0, onEnterCrackshot);
            Cost tpC = sim.getBuildingCost(BuildingType::TradingPost, 0);
            pushCmd("Фактория", "R", "200 лес", "Построить Факторию на Торговом пути", !sim.canAfford(0, tpC), false, [onEnterBuild](){ onEnterBuild(BuildingType::TradingPost); });
            Cost tcC = sim.getBuildingCost(BuildingType::TownCenter, 0);
            pushCmd("Ратуша", "T", "500 лес", "Построить дополнительную Ратушу", !sim.canAfford(0, tcC), false, [onEnterBuild](){ onEnterBuild(BuildingType::TownCenter); });
        }
        if (hasMil || hasExp) {
            pushCmd("Ат.-марш", "A", "ЛКМ", "Атака в движении (A + ЛКМ)", false, attackMoveMode, onEnterAttackMove);
            bool hold = selU[0]->holdStance;
            pushCmd(hold ? "Держать" : "Наступать", "G", "Стойка", "Переключить боевую стойку", false, hold, [&sim, ownIds, hold](){
                for (int id : ownIds) if (auto* u = sim.findUnit(id)) u->holdStance = !hold;
            });
        }
        pushCmd("Стоп", "S", "", "Остановить отряд (S)", false, false, [&sim, ownIds](){ sim.orderStop(ownIds); });
    } else if (selB.size() == 1 && selB[0]->owner == 0 && selB[0]->built) {
        const Building* b = selB[0];
        int bid = b->id;
        auto addTrain = [&](UnitType ut) {
            const UnitDef& d = UNIT_DEFS[(int)ut];
            bool lock = p0.age < d.ageReq;
            bool dis = lock || !sim.canAfford(0, d.cost) || (p0.popUsed + d.pop > p0.popCap);
            std::string sub = lock ? (std::string("Эп. ") + AGE_ROMAN[d.ageReq]) : fmtCost(d.cost);
            pushCmd(d.name, d.hotkey, sub, std::string(d.name) + " (" + d.role + ") — " + fmtCost(d.cost), dis, false, [&sim, bid, ut](){ sim.queueUnit(bid, ut); });
        };
        if (b->type == BuildingType::TownCenter) {
            addTrain(UnitType::Settler);
            if (p0.age < 3) {
                int na = p0.age + 1;
                bool can = sim.canAfford(0, AGE_COSTS[na]) && !p0.ageUp.active;
                pushCmd(std::string("Эпоха ") + AGE_ROMAN[na], "A", fmtCost(AGE_COSTS[na]),
                        std::string("Перейти в ") + AGE_NAMES[na] + " (выбор политика)", !can, can, [this](){ modal = ModalKind::AgeUp; });
            }
            int mcd = (int)std::ceil(p0.minutemenCd);
            bool canM = mcd == 0 && sim.canAfford(0, {150, 0, 150});
            pushCmd("Ополчение", "M", mcd > 0 ? (std::to_string(mcd) + "с") : "150Е 150М",
                    "Призвать 6 Ополченцев к Ратуше (150 Еды, 150 Монет)", !canM, false, [&sim](){ sim.callMinutemen(0); });
            for (const auto& u : sim.units) {
                if (u.owner == 0 && u.type == UnitType::Explorer && u.incapacitated) {
                    pushCmd("Выкупить", "R", "100 Мон", "Выкупить раненого Исследователя за 100 Монет", p0.coin < 100, true, [&sim](){ sim.ransomExplorer(0); });
                    break;
                }
            }
        } else if (b->type == BuildingType::Barracks) {
            addTrain(UnitType::Pikeman);
            addTrain(UnitType::Musketeer);
            addTrain(UnitType::Skirmisher);
            if (!p0.upgrades[3]) {
                const auto& u = UPGRADE_DEFS[3];
                bool dis = p0.age < u.ageReq || !sim.canAfford(0, u.cost);
                pushCmd("Ветераны", "", "200Л 200М", u.desc, dis, false, [&sim, bid](){ sim.queueUpgrade(bid, 3); });
            }
        } else if (b->type == BuildingType::Stable) {
            addTrain(UnitType::Hussar);
            if (!p0.upgrades[4]) {
                const auto& u = UPGRADE_DEFS[4];
                bool dis = p0.age < u.ageReq || !sim.canAfford(0, u.cost);
                pushCmd("Ветераны", "", "200Л 200М", u.desc, dis, false, [&sim, bid](){ sim.queueUpgrade(bid, 4); });
            }
        } else if (b->type == BuildingType::Foundry) {
            addTrain(UnitType::Falconet);
            if (!p0.upgrades[5]) {
                const auto& u = UPGRADE_DEFS[5];
                bool dis = p0.age < u.ageReq || !sim.canAfford(0, u.cost);
                pushCmd("Картечь", "", "220Л 250М", u.desc, dis, false, [&sim, bid](){ sim.queueUpgrade(bid, 5); });
            }
        } else if (b->type == BuildingType::Fort) {
            addTrain(UnitType::Musketeer);
            addTrain(UnitType::Hussar);
            addTrain(UnitType::Falconet);
        } else if (b->type == BuildingType::Market) {
            pushCmd("Прод. Еду", "", "100→80М", "Продать 100 Еды за 80 Монет", p0.food < 100, false, [&sim](){ sim.marketTrade(0, 0); });
            pushCmd("Куп. Еду",  "", "115М→100", "Купить 100 Еды за 115 Монет", p0.coin < 115, false, [&sim](){ sim.marketTrade(0, 1); });
            pushCmd("Прод. Лес", "", "100→82М", "Продать 100 Дерева за 82 Монеты", p0.wood < 100, false, [&sim](){ sim.marketTrade(0, 2); });
            pushCmd("Куп. Лес",  "", "120М→100", "Купить 100 Дерева за 120 Монет", p0.coin < 120, false, [&sim](){ sim.marketTrade(0, 3); });
            for (int ui = 0; ui < 3; ++ui) {
                if (p0.upgrades[ui]) continue;
                const auto& u = UPGRADE_DEFS[ui];
                bool dis = p0.age < u.ageReq || !sim.canAfford(0, u.cost);
                pushCmd(u.name, "", fmtCost(u.cost), u.desc, dis, false, [&sim, bid, ui](){ sim.queueUpgrade(bid, ui); });
            }
        } else if (b->type == BuildingType::TradingPost) {
            const ResType modes[4] = {ResType::XP, ResType::Food, ResType::Wood, ResType::Coin};
            const char* mLbl[4] = {"★ Опыт", "Еда", "Дерево", "Монеты"};
            for (int mi = 0; mi < 4; ++mi) {
                pushCmd(mLbl[mi], "", "Дилижанс", "Переключить поставку Фактории", false, b->tradeMode == modes[mi], [&sim, bid, m = modes[mi]](){
                    if (auto* bb = sim.findBuilding(bid)) bb->tradeMode = m;
                });
            }
        }
    }
}

// ----------------------------------------------------------------------------
// Circular Isometric Minimap
// ----------------------------------------------------------------------------
void Renderer3D::drawMinimap(const Simulation& sim) {
    uiCircle(miniCx, miniCy, miniRad + 4.0f, COL_GOLD, 40);
    uiCircle(miniCx, miniCy, miniRad + 1.0f, {0.08f, 0.06f, 0.04f, 1}, 40);

    auto toMini = [&](float wx, float wy) -> Vec2 {
        float x = miniCx + ((wx - wy) / (float)(MAP_W + MAP_H)) * (miniRad * 1.32f);
        float y = (miniCy - miniRad * 0.92f) + ((wx + wy) / (float)(MAP_W + MAP_H)) * (miniRad * 1.84f);
        return {x, y};
    };

    // Draw terrain cells sampled cleanly inside circle (step 2 -> fast & crisp!)
    for (int y = 0; y < MAP_H; y += 2) {
        for (int x = 0; x < MAP_W; x += 2) {
            Vec2 pt = toMini((float)x + 1.0f, (float)y + 1.0f);
            if (std::hypot(pt.x - miniCx, pt.y - miniCy) > miniRad - 3.0f) continue;
            uint8_t fv = sim.fog[y * MAP_W + x];
            if (fv == 0) { uiRect(pt.x - 1.6f, pt.y - 1.2f, 3.2f, 2.4f, {0.09f,0.07f,0.05f,1}); continue; }
            TerrainType t = sim.tiles[y * MAP_W + x];
            Vec3 c = (t == TerrainType::Water) ? Vec3{0.14f,0.38f,0.52f}
                   : (t == TerrainType::Road)  ? Vec3{0.66f,0.55f,0.38f}
                   : (t == TerrainType::Ford)  ? Vec3{0.44f,0.54f,0.48f}
                   : (t == TerrainType::Sand)  ? Vec3{0.72f,0.64f,0.46f}
                   : Vec3{0.34f,0.48f,0.22f};
            if (fv == 1) c = c * 0.52f;
            uiRect(pt.x - 1.8f, pt.y - 1.4f, 3.6f, 2.8f, {c.x, c.y, c.z, 1});
        }
    }

    // Trade sockets & Treasures
    for (const auto& s : sim.tradeSockets) {
        if (!sim.isPointExplored(s.x, s.y)) continue;
        Vec2 p = toMini(s.x, s.y);
        uiRect(p.x - 2.5f, p.y - 2.5f, 5, 5, COL_GOLD_HI);
    }
    for (const auto& tr : sim.treasures) {
        if (tr.claimed || !sim.isPointExplored(tr.x, tr.y)) continue;
        Vec2 p = toMini(tr.x, tr.y);
        uiRect(p.x - 2, p.y - 2, 4, 4, {1, 0.92f, 0.42f, 1});
    }
    // Buildings
    for (const auto& b : sim.buildings) {
        if (b.owner != 0 && !sim.isPointExplored(b.x, b.y)) continue;
        Vec2 p = toMini(b.x, b.y);
        Vec3 c = CIV_DEFS[(int)sim.players[b.owner].civId].color;
        float sz = (b.type == BuildingType::TownCenter) ? 6.0f : 4.0f;
        uiRect(p.x - sz * 0.5f, p.y - sz * 0.5f, sz, sz, {c.x, c.y, c.z, 1});
    }
    // Units
    for (const auto& u : sim.units) {
        if (u.owner != 0 && !sim.isPointVisible(u.x, u.y)) continue;
        Vec2 p = toMini(u.x, u.y);
        Vec3 c = (u.owner < 0) ? Vec3{0.92f,0.58f,0.22f}
               : (u.type == UnitType::Explorer && u.owner == 0) ? Vec3{1,0.92f,0.42f}
               : CIV_DEFS[(int)sim.players[u.owner].civId].color;
        uiRect(p.x - 1.5f, p.y - 1.5f, 3, 3, {c.x, c.y, c.z, 1});
    }

    // Live 3D camera frustum polygon!
    Vec2 c1 = toMini(screenToWorld(sim, 0, 0).x, screenToWorld(sim, 0, 0).y);
    Vec2 c2 = toMini(screenToWorld(sim, (float)viewW, 0).x, screenToWorld(sim, (float)viewW, 0).y);
    Vec2 c3 = toMini(screenToWorld(sim, (float)viewW, (float)viewH).x, screenToWorld(sim, (float)viewW, (float)viewH).y);
    Vec2 c4 = toMini(screenToWorld(sim, 0, (float)viewH).x, screenToWorld(sim, 0, (float)viewH).y);
    Vec4 wf{1, 1, 1, 0.9f};
    uiLine(c1.x, c1.y, c2.x, c2.y, 1.3f, wf);
    uiLine(c2.x, c2.y, c3.x, c3.y, 1.3f, wf);
    uiLine(c3.x, c3.y, c4.x, c4.y, 1.3f, wf);
    uiLine(c4.x, c4.y, c1.x, c1.y, 1.3f, wf);

    uiCircleRing(miniCx, miniCy, miniRad - 1.0f, miniRad + 4.0f, COL_GOLD, 42);
}

// ----------------------------------------------------------------------------
// Modals: Home City Deck, Politicians, Help, Post-Game Victory
// ----------------------------------------------------------------------------
void Renderer3D::drawModals(Simulation& sim, const std::function<void()>& onStartMatch) {
    uiRect(0, 0, (float)viewW, (float)viewH, {0.03f, 0.02f, 0.015f, 0.72f});
    const PlayerState& p0 = sim.players[0];

    if (modal == ModalKind::HomeCity) {
        float mw = std::min(820.0f, viewW - 40.0f), mh = 510.0f;
        float mx = (viewW - mw) * 0.5f, my = (viewH - mh) * 0.5f;
        uiFrame(mx, my, mw, mh, {0.14f, 0.10f, 0.065f, 0.98f}, COL_GOLD, 2.2f);
        const CivDef& civ = CIV_DEFS[(int)p0.civId];
        uiText(mx + 22, my + 16, std::string("Метрополия: ") + civ.homeCity + " (" + civ.name + ")", 19.0f, COL_GOLD_HI, 0);
        char sub[96]; std::snprintf(sub, sizeof(sub), "Доступно поставок: %d   ·   Опыт: %d / %d XP", p0.shipmentsAvailable, (int)p0.xp, (int)p0.xpNext);
        uiText(mx + 22, my + 44, sub, 13.0f, COL_MUTED, 0);

        bool cHov = addBtn(mx + mw - 44, my + 14, 30, 30, "close", "", false, [this](){ modal = ModalKind::None; });
        uiFrame(mx + mw - 44, my + 14, 30, 30, cHov ? COL_WOOD_HOV : COL_WOOD_ELEV, COL_GOLD, 1.2f);
        uiText(mx + mw - 29, my + 21, "X", 14.0f, COL_TEXT, 1);

        float rowH = 132.0f, gap = 10.0f;
        float cw = (mw - 144.0f - gap * 3.0f) / 4.0f;
        for (int age = 1; age <= 3; ++age) {
            float ry = my + 74.0f + (age - 1) * (rowH + 10.0f);
            uiFrame(mx + 20, ry, 92, rowH, {0.09f, 0.06f, 0.04f, 0.9f}, COL_GOLD_DIM, 1.0f);
            uiText(mx + 66, ry + 42, std::string("Эпоха ") + AGE_ROMAN[age], 14.0f, COL_GOLD_HI, 1);
            uiText(mx + 66, ry + 64, age == 1 ? "Открытий" : age == 2 ? "Торговли" : "Крепостей", 11.0f, COL_MUTED, 1);

            for (int k = 0; k < 4; ++k) {
                int cid = (age - 1) * 4 + k;
                const HomeCityCard& card = HC_CARDS[cid];
                float cx = mx + 122.0f + k * (cw + gap);
                bool sent = p0.sentCards[cid];
                bool lock = p0.age < card.ageReq;
                bool can = !sent && !lock && p0.shipmentsAvailable > 0;
                bool hov = addBtn(cx, ry, cw, rowH, "hcc", card.desc, !can, [this, &sim, cid](){
                    if (sim.sendHomeCityCard(0, cid)) modal = ModalKind::None;
                });
                Vec4 bg = (sent || lock) ? Vec4{0.10f,0.07f,0.05f,0.65f} : (hov && can ? COL_WOOD_HOV : COL_WOOD_ELEV);
                uiFrame(cx, ry, cw, rowH, bg, can ? COL_GOLD_HI : COL_GOLD_DIM, can ? 2.0f : 1.0f);
                uiText(cx + 8, ry + 8, card.category, 10.5f, COL_GOLD, 0);
                uiText(cx + cw - 8, ry + 8, card.badge, 11.0f, COL_GOLD_HI, 2);
                uiText(cx + cw * 0.5f, ry + 36, card.name, 13.5f, (sent || lock) ? COL_MUTED : COL_GOLD_HI, 1);
                uiText(cx + cw * 0.5f, ry + 64, card.badge, 18.0f, (sent || lock) ? COL_MUTED : COL_TEXT, 1);
                const char* st = sent ? "Отправлено" : lock ? "Закрыто" : can ? "ОТПРАВИТЬ" : "Нужен XP";
                uiRect(cx + 8, ry + rowH - 28, cw - 16, 20, can ? Vec4{0.46f,0.33f,0.12f,1} : Vec4{0.07f,0.05f,0.03f,0.8f});
                uiText(cx + cw * 0.5f, ry + rowH - 24, st, 11.0f, can ? COL_GOLD_HI : COL_MUTED, 1);
            }
        }
    } else if (modal == ModalKind::AgeUp) {
        int na = std::min(3, p0.age + 1);
        float mw = 560.0f, mh = 290.0f;
        float mx = (viewW - mw) * 0.5f, my = (viewH - mh) * 0.5f;
        uiFrame(mx, my, mw, mh, {0.14f, 0.10f, 0.065f, 0.98f}, COL_GOLD, 2.2f);
        uiText(mx + 22, my + 16, std::string("Переход в Эпоху ") + AGE_ROMAN[na] + ": " + AGE_NAMES[na], 18.0f, COL_GOLD_HI, 0);
        uiText(mx + 22, my + 46, "Выберите политика-покровителя для получения бонуса:", 12.5f, COL_MUTED, 0);
        bool cHov = addBtn(mx + mw - 44, my + 14, 30, 30, "close", "", false, [this](){ modal = ModalKind::None; });
        uiFrame(mx + mw - 44, my + 14, 30, 30, cHov ? COL_WOOD_HOV : COL_WOOD_ELEV, COL_GOLD, 1.2f);
        uiText(mx + mw - 29, my + 21, "X", 14.0f, COL_TEXT, 1);

        int baseIdx = (na == 2) ? 0 : 2;
        for (int k = 0; k < 2; ++k) {
            const PoliticianDef& pol = POLITICIANS[baseIdx + k];
            float cx = mx + 24.0f + k * 262.0f, cy = my + 78.0f, cw = 250.0f, ch = 186.0f;
            bool hov = addBtn(cx, cy, cw, ch, "pol", "", false, [this, &sim, pid = pol.id](){
                sim.startAgeUp(0, pid); modal = ModalKind::None;
            });
            uiFrame(cx, cy, cw, ch, hov ? COL_WOOD_HOV : COL_WOOD_ELEV, hov ? COL_GOLD_HI : COL_GOLD, 1.8f);
            uiText(cx + cw * 0.5f, cy + 24, pol.name, 18.0f, COL_GOLD_HI, 1);
            uiText(cx + cw * 0.5f, cy + 72, pol.desc, 12.0f, COL_TEXT, 1);
            uiFrame(cx + 22, cy + ch - 46, cw - 44, 30, {0.84f, 0.65f, 0.25f, 1}, COL_GOLD_HI, 1.2f);
            uiText(cx + cw * 0.5f, cy + ch - 38, "Выбрать (" + fmtCost(AGE_COSTS[na]) + ")", 12.0f, {0.1f,0.06f,0.02f,1}, 1);
        }
    } else if (modal == ModalKind::Help) {
        float mw = 600.0f, mh = 340.0f;
        float mx = (viewW - mw) * 0.5f, my = (viewH - mh) * 0.5f;
        uiFrame(mx, my, mw, mh, {0.14f, 0.10f, 0.065f, 0.98f}, COL_GOLD, 2.2f);
        uiText(mx + 22, my + 16, "Управление (Age of Empires III — Native 3D)", 18.0f, COL_GOLD_HI, 0);
        bool cHov = addBtn(mx + mw - 44, my + 14, 30, 30, "close", "", false, [this](){ modal = ModalKind::None; });
        uiFrame(mx + mw - 44, my + 14, 30, 30, cHov ? COL_WOOD_HOV : COL_WOOD_ELEV, COL_GOLD, 1.2f);
        uiText(mx + mw - 29, my + 21, "X", 14.0f, COL_TEXT, 1);

        const char* lines[8] = {
            "ЛКМ / Рамка: выбор юнитов и зданий (двойной клик — все видимые этого типа).",
            "ПКМ: идти, собирать ресурсы, строить, чинить, брать клады или атаковать.",
            "3D Камера: Стрелки / СКМ-перетаскивание / Alt+ЛКМ, Z и X — вращение 3D.",
            "Колёсико мыши: плавный 3D-зум вплотную к бойцам и пушкам.",
            "Метрополия (H): тратьте Опыт (XP) на бесплатные поставки войск и Форт!",
            "Исследователь (E): захватывает Сокровища и бьёт Метким выстрелом (C).",
            "Ратуша (Space): найм Поселенцев (Q), переход Эпохи (A), Ополчение (M).",
            "Точка (.) — найти свободного Поселенца, Ctrl+1..5 / 1..5 — отряды."
        };
        for (int i = 0; i < 8; ++i) uiText(mx + 24, my + 62 + i * 31, lines[i], 13.0f, COL_TEXT, 0);
    } else if (modal == ModalKind::GameOver) {
        float mw = 540.0f, mh = 370.0f;
        float mx = (viewW - mw) * 0.5f, my = (viewH - mh) * 0.5f;
        uiFrame(mx, my, mw, mh, {0.14f, 0.10f, 0.065f, 0.98f}, COL_GOLD, 2.4f);
        bool win = (sim.winner == 0);
        uiText(mx + mw * 0.5f, my + 22, win ? "ПОБЕДА ИМПЕРИИ!" : "ПОРАЖЕНИЕ", 24.0f, win ? COL_GOLD_HI : COL_RED, 1);
        uiText(mx + mw * 0.5f, my + 58, win ? "Колония противника полностью разгромлена!" : "Ваша Ратуша пала в бою.", 13.5f, COL_TEXT, 1);

        struct StatLine { const char* k; int v; };
        StatLine st[6] = {
            {"Добыто ресурсов", (int)(p0.statFood + p0.statWood + p0.statCoin)},
            {"Обучено юнитов", p0.statTrained},
            {"Повержено врагов", p0.statKills},
            {"Поставок Метрополии", p0.statShipments},
            {"Найдено сокровищ", p0.statTreasures},
            {"Построено зданий", p0.statBuilt},
        };
        for (int i = 0; i < 6; ++i) {
            float sx = mx + 24 + (i % 2) * 252, sy = my + 98 + (i / 2) * 56;
            uiFrame(sx, sy, 240, 44, {0.09f,0.06f,0.04f,0.9f}, COL_GOLD_DIM, 1.0f);
            uiText(sx + 12, sy + 14, st[i].k, 12.5f, COL_MUTED, 0);
            uiText(sx + 228, sy + 13, std::to_string(st[i].v), 15.0f, COL_GOLD_HI, 2);
        }
        bool mHov = addBtn(mx + 140, my + mh - 62, 120, 38, "endm", "", false, [this](){ modal = ModalKind::None; screen = UiScreen::Title; });
        uiFrame(mx + 140, my + mh - 62, 120, 38, mHov ? COL_WOOD_HOV : COL_WOOD_ELEV, COL_GOLD, 1.4f);
        uiText(mx + 200, my + mh - 50, "В меню", 13.5f, COL_TEXT, 1);

        bool rHov = addBtn(mx + 276, my + mh - 62, 236, 38, "endr", "", false, [this, onStartMatch](){ modal = ModalKind::None; onStartMatch(); });
        uiFrame(mx + 276, my + mh - 62, 236, 38, rHov ? COL_GOLD_HI : COL_GOLD, {1,0.95f,0.75f,1}, 1.8f);
        uiText(mx + 394, my + mh - 50, "Сыграть ещё раз", 14.0f, {0.1f,0.06f,0.02f,1}, 1);
    }
}

} // namespace aoe
