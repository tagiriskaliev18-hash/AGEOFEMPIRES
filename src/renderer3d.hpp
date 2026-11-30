#pragma once
// ============================================================================
// AGE OF EMPIRES III: REMASTERED NATIVE 3D DEMO — OpenGL 3.3 3D + HUD Renderer
// Shadow-mapped 3D PBR-style world, animated water, articulated 3D buildings
// & units, GPU Fog of War, circular minimap & Cyrillic AoE3:DE colonial UI.
// ============================================================================
#include <vector>
#include <string>
#include <unordered_map>
#include <functional>
#include "math3d.hpp"
#include "gl_loader.hpp"
#include "sim.hpp"

namespace aoe {

enum class UiScreen : int { Title = 0, Playing };
enum class ModalKind : int { None = 0, HomeCity, AgeUp, Help, GameOver };

struct UiButton {
    float x, y, w, h;
    std::string id;
    std::string tooltip;
    bool disabled = false;
    std::function<void()> onClick;
};

struct MeshGPU {
    GLuint vao = 0, vbo = 0, ebo = 0;
    int indexCount = 0;
};

struct DrawCall {
    const MeshGPU* mesh = nullptr;
    Mat4 model;
    Vec4 color{1, 1, 1, 1};
    GLuint tex = 0;
    float spec = 0.15f;
    float shininess = 24.0f;
    float emissive = 0.0f;
    bool castShadow = true;
    bool applyFog = true;
    bool transparent = false;
};

class Renderer3D {
public:
    // Camera & Viewport
    int viewW = 1280, viewH = 720;
    float camX = 18.5f, camY = 65.5f;
    float zoom = 1.0f;
    float camYaw = PI * 0.25f;
    float camPitch = 0.74f;
    Mat4 viewMat, projMat, vpMat, invVpMat;
    Mat4 lightVpMat;

    // UI state
    UiScreen screen = UiScreen::Title;
    ModalKind modal = ModalKind::None;
    CivId titleCiv = CivId::British;
    Difficulty titleDiff = Difficulty::Medium;

    // Interactive gameplay overlays
    bool boxActive = false;
    float boxX1 = 0, boxY1 = 0, boxX2 = 0, boxY2 = 0;
    bool buildMode = false;
    BuildingType buildType = BuildingType::House;
    PlaceCheck buildGhostCheck{};
    bool attackMoveMode = false;
    bool crackshotMode = false;
    float mouseX = 640, mouseY = 360;

    // Minimap screen bounds
    float miniCx = 100, miniCy = 620, miniRad = 84;

    // Registered UI hitboxes for current frame
    std::vector<UiButton> buttons;
    std::string hoveredTooltip;

    bool init();
    void shutdown();
    void resize(int w, int h);
    void rebuildMapGeometry(const Simulation& sim);

    // Camera projections
    void clampCamera();
    void centerOn(float wx, float wy);
    void updateCameraMatrices(const Simulation& sim);
    Vec3 worldToScreen(const Simulation& sim, float wx, float wy, float wz = 0.0f) const;
    Vec2 screenToWorld(const Simulation& sim, float sx, float sy) const;
    Vec2 minimapToWorld(float sx, float sy) const;
    bool isPointInMinimap(float sx, float sy) const;
    bool isPointOverUI(float sx, float sy) const;

    // Main render entry (also populates interactive buttons!)
    void render(Simulation& sim, const std::function<void()>& onStartMatch,
                const std::function<void(int)>& onFocusUnit,
                const std::function<void()>& onNextIdle,
                const std::function<void()>& onSelectExplorer,
                const std::function<void(BuildingType)>& onEnterBuild,
                const std::function<void()>& onEnterAttackMove,
                const std::function<void()>& onEnterCrackshot);

    // Save current framebuffer as PPM/PNG helper for automated verification
    std::vector<uint8_t> readPixelsRGB() const;

private:
    // Shaders
    GLuint shadowProg_ = 0;
    GLuint sceneProg_ = 0;
    GLuint waterProg_ = 0;
    GLuint uiProg_ = 0;

    // Shadow FBO
    static constexpr int SHADOW_RES = 2048;
    GLuint shadowFbo_ = 0;
    GLuint shadowTex_ = 0;

    // Procedural textures
    GLuint texWhite_ = 0;
    GLuint texTerrain_ = 0;
    GLuint texFog_ = 0;
    GLuint texMiniTerrain_ = 0;
    GLuint texBrick_ = 0;
    GLuint texStucco_ = 0;
    GLuint texStone_ = 0;
    GLuint texWood_ = 0;
    GLuint texRoof_ = 0;
    GLuint texFont_ = 0;

    // 3D Meshes
    MeshGPU meshBox_, meshCyl_, meshCone_, meshRoof4_, meshSphere_, meshRing_, meshDisk_;
    MeshGPU meshTerrain_, meshWater_;

    // Dynamic 2D UI batcher
    struct UiVert { float x, y, u, v, r, g, b, a; };
    GLuint uiVao_ = 0, uiVbo_ = 0;
    std::vector<UiVert> uiVerts_;
    bool uiUsingFont_ = false;
    std::unordered_map<uint32_t, int> glyphMap_;

    // Draw queues per frame
    std::vector<DrawCall> opaqueCalls_;
    std::vector<DrawCall> transCalls_;

    // Helper builders
    GLuint compileProgram(const char* vsSrc, const char* fsSrc);
    MeshGPU uploadMesh(const std::vector<float>& verts, const std::vector<uint32_t>& idx);
    void buildPrimitives();
    void buildTextures();
    void buildShadowFbo();
    void buildFontTexture();
    GLuint makeTextureRGBA(int w, int h, const uint8_t* data, bool repeat, bool linear);

    // Scene submission
    void collectScene(const Simulation& sim);
    void pushPart(const Mat4& base, const MeshGPU& mesh, Vec3 scale, Vec3 pos, Vec3 rot,
                  Vec3 color, GLuint tex = 0, float spec = 0.12f, float shininess = 24.0f,
                  float emissive = 0.0f, bool castShadow = true, float alpha = 1.0f);
    void collectBuilding(const Simulation& sim, const Building& b);
    void collectUnit(const Simulation& sim, const Unit& u);
    void collectResource(const Simulation& sim, const ResourceNode& r);
    void collectStagecoach(const Simulation& sim);
    void renderPass3D(const Simulation& sim);

    // 2D UI drawing helpers
    void uiBegin();
    void uiFlush();
    void uiSetFont(bool useFont);
    void uiRect(float x, float y, float w, float h, Vec4 col);
    void uiFrame(float x, float y, float w, float h, Vec4 bg, Vec4 border, float bw = 1.5f);
    void uiLine(float x1, float y1, float x2, float y2, float thickness, Vec4 col);
    void uiCircle(float cx, float cy, float r, Vec4 col, int segs = 32);
    void uiCircleRing(float cx, float cy, float r0, float r1, Vec4 col, int segs = 36);
    float measureText(const std::string& utf8, float px) const;
    void uiText(float x, float y, const std::string& utf8, float px, Vec4 col, int align = 0); // 0 left, 1 center, 2 right
    void uiTexRect(float x, float y, float w, float h, GLuint tex, Vec4 tint = {1,1,1,1});

    // High-level UI panels
    void drawWorldOverlays(const Simulation& sim);
    void drawTitleScreen(const std::function<void()>& onStartMatch);
    void drawHud(Simulation& sim,
                 const std::function<void(int)>& onFocusUnit,
                 const std::function<void()>& onNextIdle,
                 const std::function<void()>& onSelectExplorer,
                 const std::function<void(BuildingType)>& onEnterBuild,
                 const std::function<void()>& onEnterAttackMove,
                 const std::function<void()>& onEnterCrackshot);
    void drawMinimap(const Simulation& sim);
    void drawModals(Simulation& sim, const std::function<void()>& onStartMatch);
    bool addBtn(float x, float y, float w, float h, const std::string& id, const std::string& tt,
                bool disabled, std::function<void()> cb);
};

} // namespace aoe
