// ============================================================================
// AGE OF EMPIRES III: REMASTERED NATIVE 3D DEMO — OpenGL 3.3 3D Core Renderer
// Shadow mapping (2048px PCF), displaced 3D terrain, reflective water shader,
// procedural PBR textures, articulated 3D buildings, units, trees & gunsmoke.
// ============================================================================
#include "renderer3d.hpp"
#include "font_atlas.hpp"
#include <cstdio>
#include <cmath>
#include <algorithm>

namespace aoe {

namespace {

// 1. Shadow Depth Pass Shader
const char* SHADOW_VS = R"GLSL(
#version 330 core
layout(location=0) in vec3 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main() {
    gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}
)GLSL";

const char* SHADOW_FS = R"GLSL(
#version 330 core
void main() {}
)GLSL";

// 2. Main 3D Lit Scene Shader (PCF Soft Shadows + Hemisphere + Specular + GPU Fog of War + ACES!)
const char* SCENE_VS = R"GLSL(
#version 330 core
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec2 aUV;

uniform mat4 uVP;
uniform mat4 uModel;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUV;
out vec4 vLightPos;

void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(uModel) * aNorm);
    vUV = aUV;
    vLightPos = uLightVP * wp;
    gl_Position = uVP * wp;
}
)GLSL";

const char* SCENE_FS = R"GLSL(
#version 330 core
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUV;
in vec4 vLightPos;

uniform sampler2D uTex;
uniform sampler2D uShadowMap;
uniform sampler2D uFogMap;
uniform vec4 uColor;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uSpec;
uniform float uShininess;
uniform float uEmissive;
uniform float uApplyFog;
uniform float uMapSize;

out vec4 FragColor;

float calcShadow(vec4 lp, vec3 N, vec3 L) {
    vec3 proj = lp.xyz / lp.w * 0.5 + 0.5;
    if (proj.z > 1.0 || proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0)
        return 0.0;
    float bias = max(0.0022 * (1.0 - dot(N, L)), 0.0008);
    vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
    float sh = 0.0;
    for (int x = -1; x <= 1; ++x) {
        for (int y = -1; y <= 1; ++y) {
            float d = texture(uShadowMap, proj.xy + vec2(x, y) * texel).r;
            sh += (proj.z - bias > d) ? 1.0 : 0.0;
        }
    }
    return sh / 9.0;
}

vec3 acesToneMap(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
    vec4 texCol = texture(uTex, vUV);
    vec3 albedo = pow(texCol.rgb, vec3(2.2)) * pow(uColor.rgb, vec3(2.2));
    float alpha = texCol.a * uColor.a;

    vec3 N = normalize(vNormal);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 H = normalize(L + V);

    // Golden-hour hemisphere skylight + warm earth bounce
    float hemiT = N.y * 0.5 + 0.5;
    vec3 hemi = mix(vec3(0.14, 0.11, 0.07), vec3(0.32, 0.44, 0.58), hemiT);

    float ndl = max(dot(N, L), 0.0);
    float shadow = calcShadow(vLightPos, N, L);
    vec3 sunCol = vec3(1.55, 1.42, 1.15);

    // Rim skylight for metallic contours
    vec3 rimDir = normalize(vec3(-0.6, 0.5, -0.5));
    float rim = max(dot(N, rimDir), 0.0) * 0.24;

    float specTerm = pow(max(dot(N, H), 0.0), uShininess) * uSpec * (1.0 - shadow);
    vec3 lit = albedo * (hemi + sunCol * ndl * (1.0 - shadow * 0.72) + vec3(0.45, 0.62, 0.85) * rim)
             + sunCol * specTerm
             + albedo * uEmissive;

    // Subtle atmospheric horizon haze
    float camDist = length(uCamPos - vWorldPos);
    float haze = 1.0 - exp(-camDist * camDist * 0.000045);
    lit = mix(lit, vec3(0.42, 0.52, 0.60), clamp(haze, 0.0, 0.45));

    // GPU Fog of War draped over 3D terrain & objects!
    if (uApplyFog > 0.5) {
        vec2 fogUV = clamp(vWorldPos.xz / uMapSize, 0.0, 1.0);
        float fv = texture(uFogMap, fogUV).r; // 0 hidden, 0.5 explored, 1.0 visible
        vec3 shroudCol = vec3(0.032, 0.024, 0.017);
        float visFactor = smoothstep(0.05, 0.92, fv);
        float expDim = mix(0.06, 1.0, visFactor);
        lit = mix(shroudCol, lit, expDim);
    }

    vec3 outRgb = pow(acesToneMap(lit * 1.08), vec3(1.0 / 2.2));
    FragColor = vec4(outRgb, alpha);
}
)GLSL";

// 3. Animated Reflective 3D River Water Shader
const char* WATER_VS = R"GLSL(
#version 330 core
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
out vec3 vWorldPos;
void main() {
    vWorldPos = aPos;
    gl_Position = uVP * vec4(aPos, 1.0);
}
)GLSL";

const char* WATER_FS = R"GLSL(
#version 330 core
in vec3 vWorldPos;
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform sampler2D uFogMap;
uniform float uMapSize;
out vec4 FragColor;

void main() {
    vec2 p = vWorldPos.xz;
    float w1 = sin(p.x * 2.2 + p.y * 1.4 + uTime * 2.4);
    float w2 = cos(p.x * 3.1 - p.y * 2.6 + uTime * 1.8);
    float w3 = sin((p.x + p.y) * 5.2 - uTime * 3.1) * 0.4;
    vec3 N = normalize(vec3((w1 + w3) * 0.09, 1.0, (w2 - w3) * 0.09));
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);

    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.5);
    vec3 deepCol = vec3(0.06, 0.24, 0.34);
    vec3 skyCol  = vec3(0.30, 0.56, 0.72);
    vec3 col = mix(deepCol, skyCol, clamp(fres * 0.8 + 0.18 + (w1 + w2) * 0.05, 0.0, 1.0));
    float spec = pow(max(dot(N, H), 0.0), 72.0) * 1.35;
    col += vec3(1.0, 0.92, 0.72) * spec;

    vec2 fogUV = clamp(vWorldPos.xz / uMapSize, 0.0, 1.0);
    float fv = texture(uFogMap, fogUV).r;
    col = mix(vec3(0.032, 0.024, 0.017), col, mix(0.06, 1.0, smoothstep(0.05, 0.92, fv)));

    FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 0.85);
}
)GLSL";

// 4. Native 2D HUD & Antialiased Cyrillic Font Shader
const char* UI_VS = R"GLSL(
#version 330 core
layout(location=0) in vec2 aPos;
layout(location=1) in vec2 aUV;
layout(location=2) in vec4 aCol;
uniform mat4 uOrtho;
out vec2 vUV;
out vec4 vCol;
void main() {
    vUV = aUV;
    vCol = aCol;
    gl_Position = uOrtho * vec4(aPos, 0.0, 1.0);
}
)GLSL";

const char* UI_FS = R"GLSL(
#version 330 core
in vec2 vUV;
in vec4 vCol;
uniform sampler2D uTex;
uniform int uMode; // 0 = solid color, 1 = font alpha, 2 = full RGBA texture
out vec4 FragColor;
void main() {
    if (uMode == 0) {
        FragColor = vCol;
    } else if (uMode == 1) {
        float a = texture(uTex, vUV).r;
        FragColor = vec4(vCol.rgb, vCol.a * a);
    } else {
        FragColor = texture(uTex, vUV) * vCol;
    }
}
)GLSL";

} // namespace

GLuint Renderer3D::compileProgram(const char* vsSrc, const char* fsSrc) {
    auto compile = [](GLenum type, const char* src) -> GLuint {
        GLuint s = gl::CreateShader(type);
        gl::ShaderSource(s, 1, &src, nullptr);
        gl::CompileShader(s);
        GLint ok = 0;
        gl::GetShaderiv(s, GL_COMPILE_STATUS, &ok);
        if (!ok) {
            char log[512];
            gl::GetShaderInfoLog(s, sizeof(log), nullptr, log);
            std::fprintf(stderr, "Shader compile error: %s\n", log);
        }
        return s;
    };
    GLuint vs = compile(GL_VERTEX_SHADER, vsSrc);
    GLuint fs = compile(GL_FRAGMENT_SHADER, fsSrc);
    GLuint prog = gl::CreateProgram();
    gl::AttachShader(prog, vs);
    gl::AttachShader(prog, fs);
    gl::LinkProgram(prog);
    GLint ok = 0;
    gl::GetProgramiv(prog, GL_LINK_STATUS, &ok);
    if (!ok) {
        char log[512];
        gl::GetProgramInfoLog(prog, sizeof(log), nullptr, log);
        std::fprintf(stderr, "Program link error: %s\n", log);
    }
    gl::DeleteShader(vs);
    gl::DeleteShader(fs);
    return prog;
}

MeshGPU Renderer3D::uploadMesh(const std::vector<float>& verts, const std::vector<uint32_t>& idx) {
    MeshGPU m{};
    m.indexCount = static_cast<int>(idx.size());
    gl::GenVertexArrays(1, &m.vao);
    gl::GenBuffers(1, &m.vbo);
    gl::GenBuffers(1, &m.ebo);
    gl::BindVertexArray(m.vao);
    gl::BindBuffer(GL_ARRAY_BUFFER, m.vbo);
    gl::BufferData(GL_ARRAY_BUFFER, verts.size() * sizeof(float), verts.data(), GL_STATIC_DRAW);
    gl::BindBuffer(GL_ELEMENT_ARRAY_BUFFER, m.ebo);
    gl::BufferData(GL_ELEMENT_ARRAY_BUFFER, idx.size() * sizeof(uint32_t), idx.data(), GL_STATIC_DRAW);
    // Stride = 8 floats: pos(3), norm(3), uv(2)
    gl::EnableVertexAttribArray(0);
    gl::VertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 8 * sizeof(float), reinterpret_cast<void*>(0));
    gl::EnableVertexAttribArray(1);
    gl::VertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, 8 * sizeof(float), reinterpret_cast<void*>(3 * sizeof(float)));
    gl::EnableVertexAttribArray(2);
    gl::VertexAttribPointer(2, 2, GL_FLOAT, GL_FALSE, 8 * sizeof(float), reinterpret_cast<void*>(6 * sizeof(float)));
    gl::BindVertexArray(0);
    return m;
}

GLuint Renderer3D::makeTextureRGBA(int w, int h, const uint8_t* data, bool repeat, bool linear) {
    GLuint tex = 0;
    glGenTextures(1, &tex);
    glBindTexture(GL_TEXTURE_2D, tex);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, repeat ? GL_REPEAT : GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, repeat ? GL_REPEAT : GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, linear ? GL_LINEAR : GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, linear ? GL_LINEAR : GL_NEAREST);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, data);
    return tex;
}

bool Renderer3D::init() {
    if (!gl::loadAll()) {
        std::fprintf(stderr, "Failed to load OpenGL 3.3 functions\n");
        return false;
    }
    shadowProg_ = compileProgram(SHADOW_VS, SHADOW_FS);
    sceneProg_  = compileProgram(SCENE_VS, SCENE_FS);
    waterProg_  = compileProgram(WATER_VS, WATER_FS);
    uiProg_     = compileProgram(UI_VS, UI_FS);

    buildPrimitives();
    buildTextures();
    buildShadowFbo();
    buildFontTexture();

    // Dynamic 2D UI VAO/VBO
    gl::GenVertexArrays(1, &uiVao_);
    gl::GenBuffers(1, &uiVbo_);
    gl::BindVertexArray(uiVao_);
    gl::BindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    gl::BufferData(GL_ARRAY_BUFFER, 65536 * sizeof(UiVert), nullptr, GL_DYNAMIC_DRAW);
    gl::EnableVertexAttribArray(0);
    gl::VertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, sizeof(UiVert), reinterpret_cast<void*>(0));
    gl::EnableVertexAttribArray(1);
    gl::VertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, sizeof(UiVert), reinterpret_cast<void*>(2 * sizeof(float)));
    gl::EnableVertexAttribArray(2);
    gl::VertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, sizeof(UiVert), reinterpret_cast<void*>(4 * sizeof(float)));
    gl::BindVertexArray(0);

    glEnable(GL_DEPTH_TEST);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    return true;
}

void Renderer3D::shutdown() {
    // OS cleans GPU resources cleanly on exit; release FBO/programs explicitly
    if (shadowFbo_) gl::DeleteFramebuffers(1, &shadowFbo_);
    if (shadowProg_) gl::DeleteProgram(shadowProg_);
    if (sceneProg_) gl::DeleteProgram(sceneProg_);
    if (waterProg_) gl::DeleteProgram(waterProg_);
    if (uiProg_) gl::DeleteProgram(uiProg_);
}

void Renderer3D::resize(int w, int h) {
    viewW = std::max(320, w);
    viewH = std::max(240, h);
    miniRad = viewW < 960 ? 64.0f : 82.0f;
    miniCx = miniRad + 16.0f;
    miniCy = viewH - miniRad - 16.0f;
}

void Renderer3D::buildShadowFbo() {
    gl::GenFramebuffers(1, &shadowFbo_);
    glGenTextures(1, &shadowTex_);
    glBindTexture(GL_TEXTURE_2D, shadowTex_);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_DEPTH_COMPONENT24, SHADOW_RES, SHADOW_RES, 0, GL_DEPTH_COMPONENT, GL_FLOAT, nullptr);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_BORDER);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_BORDER);
    float border[4] = {1.0f, 1.0f, 1.0f, 1.0f};
    glTexParameterfv(GL_TEXTURE_2D, GL_TEXTURE_BORDER_COLOR, border);

    gl::BindFramebuffer(GL_FRAMEBUFFER, shadowFbo_);
    gl::FramebufferTexture2D(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_TEXTURE_2D, shadowTex_, 0);
    glDrawBuffer(GL_NONE);
    glReadBuffer(GL_NONE);
    gl::BindFramebuffer(GL_FRAMEBUFFER, 0);
}

void Renderer3D::buildFontTexture() {
    glGenTextures(1, &texFont_);
    glBindTexture(GL_TEXTURE_2D, texFont_);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_R8, FONT_ATLAS_W, FONT_ATLAS_H, 0, GL_RED, GL_UNSIGNED_BYTE, FONT_ATLAS_DATA);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 4);

    glyphMap_.clear();
    for (int i = 0; i < FONT_GLYPH_COUNT; ++i) glyphMap_[FONT_GLYPHS[i].cp] = i;
}

void Renderer3D::buildPrimitives() {
    // 1. Unit Box (-0.5..0.5)
    {
        std::vector<float> v;
        std::vector<uint32_t> idx;
        auto face = [&](Vec3 n, Vec3 p0, Vec3 p1, Vec3 p2, Vec3 p3) {
            uint32_t base = static_cast<uint32_t>(v.size() / 8);
            auto push = [&](Vec3 p, float u, float tv) {
                v.insert(v.end(), {p.x, p.y, p.z, n.x, n.y, n.z, u, tv});
            };
            push(p0, 0, 0); push(p1, 1, 0); push(p2, 1, 1); push(p3, 0, 1);
            idx.insert(idx.end(), {base, base+1, base+2, base, base+2, base+3});
        };
        float h = 0.5f;
        face({0,0,1},  {-h,-h,h}, {h,-h,h}, {h,h,h}, {-h,h,h});
        face({0,0,-1}, {h,-h,-h}, {-h,-h,-h}, {-h,h,-h}, {h,h,-h});
        face({1,0,0},  {h,-h,h}, {h,-h,-h}, {h,h,-h}, {h,h,h});
        face({-1,0,0}, {-h,-h,-h}, {-h,-h,h}, {-h,h,h}, {-h,h,-h});
        face({0,1,0},  {-h,h,h}, {h,h,h}, {h,h,-h}, {-h,h,-h});
        face({0,-1,0}, {-h,-h,-h}, {h,-h,-h}, {h,-h,h}, {-h,-h,h});
        meshBox_ = uploadMesh(v, idx);
    }

    // 2. Cylinder (radius 1, height 1, centered Y=-0.5..0.5)
    {
        std::vector<float> v;
        std::vector<uint32_t> idx;
        int segs = 12;
        for (int i = 0; i <= segs; ++i) {
            float a = (i / (float)segs) * 2.0f * PI;
            float cx = std::cos(a), cz = std::sin(a);
            v.insert(v.end(), {cx, -0.5f, cz, cx, 0, cz, i/(float)segs, 0});
            v.insert(v.end(), {cx,  0.5f, cz, cx, 0, cz, i/(float)segs, 1});
        }
        for (int i = 0; i < segs; ++i) {
            uint32_t b = i * 2;
            idx.insert(idx.end(), {b, b+2, b+3, b, b+3, b+1});
        }
        // Top & bottom caps
        uint32_t topC = (uint32_t)(v.size() / 8);
        v.insert(v.end(), {0, 0.5f, 0, 0, 1, 0, 0.5f, 0.5f});
        for (int i = 0; i <= segs; ++i) {
            float a = (i / (float)segs) * 2.0f * PI;
            v.insert(v.end(), {std::cos(a), 0.5f, std::sin(a), 0, 1, 0, 0.5f, 0.5f});
        }
        for (int i = 0; i < segs; ++i) idx.insert(idx.end(), {topC, topC+1+i+1, topC+1+i});
        meshCyl_ = uploadMesh(v, idx);
    }

    // 3. Cone (base radius 1 at Y=-0.5, tip at Y=+0.5)
    auto makeCone = [&](int segs) -> MeshGPU {
        std::vector<float> v;
        std::vector<uint32_t> idx;
        for (int i = 0; i < segs; ++i) {
            float a0 = (i / (float)segs) * 2.0f * PI;
            float a1 = ((i + 1) / (float)segs) * 2.0f * PI;
            Vec3 p0{std::cos(a0), -0.5f, std::sin(a0)};
            Vec3 p1{std::cos(a1), -0.5f, std::sin(a1)};
            Vec3 tip{0, 0.5f, 0};
            Vec3 n = normalize(cross(tip - p0, p1 - p0));
            uint32_t b = (uint32_t)(v.size() / 8);
            v.insert(v.end(), {p0.x, p0.y, p0.z, n.x, n.y, n.z, 0, 0});
            v.insert(v.end(), {p1.x, p1.y, p1.z, n.x, n.y, n.z, 1, 0});
            v.insert(v.end(), {tip.x, tip.y, tip.z, n.x, n.y, n.z, 0.5f, 1});
            idx.insert(idx.end(), {b, b+2, b+1});
        }
        return uploadMesh(v, idx);
    };
    meshCone_ = makeCone(10);
    meshRoof4_ = makeCone(4);

    // 4. UV Sphere (radius 1)
    {
        std::vector<float> v;
        std::vector<uint32_t> idx;
        int stacks = 9, slices = 14;
        for (int y = 0; y <= stacks; ++y) {
            float phi = (y / (float)stacks) * PI;
            for (int x = 0; x <= slices; ++x) {
                float th = (x / (float)slices) * 2.0f * PI;
                float sx = std::sin(phi) * std::cos(th);
                float sy = std::cos(phi);
                float sz = std::sin(phi) * std::sin(th);
                v.insert(v.end(), {sx, sy, sz, sx, sy, sz, x/(float)slices, y/(float)stacks});
            }
        }
        for (int y = 0; y < stacks; ++y) {
            for (int x = 0; x < slices; ++x) {
                uint32_t a = y * (slices + 1) + x;
                uint32_t b = a + slices + 1;
                idx.insert(idx.end(), {a, b, a+1, b, b+1, a+1});
            }
        }
        meshSphere_ = uploadMesh(v, idx);
    }

    // 5. Flat Ring & Disk on XZ plane
    {
        std::vector<float> v; std::vector<uint32_t> idx;
        int segs = 28;
        for (int i = 0; i <= segs; ++i) {
            float a = (i / (float)segs) * 2.0f * PI;
            float c = std::cos(a), s = std::sin(a);
            v.insert(v.end(), {c * 0.80f, 0, s * 0.80f, 0, 1, 0, 0, 0});
            v.insert(v.end(), {c * 1.00f, 0, s * 1.00f, 0, 1, 0, 1, 1});
        }
        for (int i = 0; i < segs; ++i) {
            uint32_t b = i * 2;
            idx.insert(idx.end(), {b, b+1, b+2, b+1, b+3, b+2});
        }
        meshRing_ = uploadMesh(v, idx);
    }
    {
        std::vector<float> v; std::vector<uint32_t> idx;
        int segs = 24;
        v.insert(v.end(), {0, 0, 0, 0, 1, 0, 0.5f, 0.5f});
        for (int i = 0; i <= segs; ++i) {
            float a = (i / (float)segs) * 2.0f * PI;
            v.insert(v.end(), {std::cos(a), 0, std::sin(a), 0, 1, 0, 0.5f + std::cos(a)*0.5f, 0.5f + std::sin(a)*0.5f});
        }
        for (int i = 0; i < segs; ++i) idx.insert(idx.end(), {0, (uint32_t)(1+i+1), (uint32_t)(1+i)});
        meshDisk_ = uploadMesh(v, idx);
    }
}

void Renderer3D::buildTextures() {
    uint8_t white[4] = {255, 255, 255, 255};
    texWhite_ = makeTextureRGBA(1, 1, white, true, false);

    auto genTex = [&](int sz, auto fn) -> GLuint {
        std::vector<uint8_t> buf(sz * sz * 4, 255);
        for (int y = 0; y < sz; ++y) {
            for (int x = 0; x < sz; ++x) {
                uint8_t r, g, b;
                fn(x, y, sz, r, g, b);
                int o = (y * sz + x) * 4;
                buf[o] = r; buf[o+1] = g; buf[o+2] = b; buf[o+3] = 255;
            }
        }
        return makeTextureRGBA(sz, sz, buf.data(), true, true);
    };

    // Brick wall
    texBrick_ = genTex(128, [](int x, int y, int, uint8_t& r, uint8_t& g, uint8_t& b) {
        int row = y / 16;
        int bx = (x + (row % 2) * 16) % 32;
        int by = y % 16;
        if (bx < 2 || by < 2) { r = 195; g = 185; b = 168; return; }
        int d = (((row * 7 + (x / 32) * 13) % 5) - 2) * 8;
        r = (uint8_t)std::clamp(158 + d, 0, 255);
        g = (uint8_t)std::clamp(84 + d / 2, 0, 255);
        b = (uint8_t)std::clamp(64 + d / 2, 0, 255);
    });

    // Colonial stucco + half-timber
    texStucco_ = genTex(128, [](int x, int y, int s, uint8_t& r, uint8_t& g, uint8_t& b) {
        if (x < 7 || x > s - 8 || y < 7 || y > s - 8 || std::abs(x - s / 2) < 3) {
            r = 88; g = 60; b = 36; return;
        }
        int n = (((x * 37 + y * 91) % 9) - 4) * 3;
        r = (uint8_t)std::clamp(225 + n, 0, 255);
        g = (uint8_t)std::clamp(212 + n, 0, 255);
        b = (uint8_t)std::clamp(186 + n, 0, 255);
    });

    // Stone masonry
    texStone_ = genTex(128, [](int x, int y, int, uint8_t& r, uint8_t& g, uint8_t& b) {
        int row = y / 21;
        int bx = (x + (row % 2) * 14) % 32;
        int by = y % 21;
        if (bx < 2 || by < 2) { r = 92; g = 88; b = 82; return; }
        int v = 132 + (((row * 17 + (x / 32) * 29) % 7) - 3) * 7;
        r = (uint8_t)v; g = (uint8_t)(v - 3); b = (uint8_t)(v - 8);
    });

    // Timber planks
    texWood_ = genTex(128, [](int x, int y, int, uint8_t& r, uint8_t& g, uint8_t& b) {
        if (y % 16 == 0) { r = 48; g = 30; b = 15; return; }
        int plank = y / 16;
        int v = (((plank * 19 + x / 18) % 5) - 2) * 7;
        r = (uint8_t)std::clamp(124 + v, 0, 255);
        g = (uint8_t)std::clamp(82 + v / 2, 0, 255);
        b = (uint8_t)std::clamp(46 + v / 2, 0, 255);
    });

    // Roof shingles
    texRoof_ = genTex(128, [](int x, int y, int, uint8_t& r, uint8_t& g, uint8_t& b) {
        int row = y / 13;
        int bx = (x + (row % 2) * 8) % 16;
        int by = y % 13;
        if (by < 2 || bx < 1) { r = 82; g = 38; b = 28; return; }
        int d = (((row * 11 + (x / 16) * 23) % 5) - 2) * 9;
        r = (uint8_t)std::clamp(146 + d, 0, 255);
        g = (uint8_t)std::clamp(68 + d / 2, 0, 255);
        b = (uint8_t)std::clamp(50 + d / 2, 0, 255);
    });

    // Fog of War GPU texture (84x84 R8)
    glGenTextures(1, &texFog_);
    glBindTexture(GL_TEXTURE_2D, texFog_);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    std::vector<uint8_t> initFog(MAP_W * MAP_H, 0);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_R8, MAP_W, MAP_H, 0, GL_RED, GL_UNSIGNED_BYTE, initFog.data());
    glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
}

void Renderer3D::rebuildMapGeometry(const Simulation& sim) {
    // 1. Displaced 3D Terrain Mesh (140x140 grid)
    const int segs = 140;
    std::vector<float> verts;
    std::vector<uint32_t> idx;
    verts.reserve((segs + 1) * (segs + 1) * 8);
    for (int z = 0; z <= segs; ++z) {
        for (int x = 0; x <= segs; ++x) {
            float wx = (x / (float)segs) * MAP_W;
            float wz = (z / (float)segs) * MAP_H;
            float h = sim.getTerrainHeight(wx, wz);
            float hL = sim.getTerrainHeight(wx - 0.5f, wz);
            float hR = sim.getTerrainHeight(wx + 0.5f, wz);
            float hD = sim.getTerrainHeight(wx, wz - 0.5f);
            float hU = sim.getTerrainHeight(wx, wz + 0.5f);
            Vec3 n = normalize({hL - hR, 1.0f, hD - hU});
            verts.insert(verts.end(), {wx, h, wz, n.x, n.y, n.z, wx / MAP_W, wz / MAP_H});
        }
    }
    for (int z = 0; z < segs; ++z) {
        for (int x = 0; x < segs; ++x) {
            uint32_t a = z * (segs + 1) + x;
            uint32_t b = a + (segs + 1);
            idx.insert(idx.end(), {a, b, a+1, b, b+1, a+1});
        }
    }
    meshTerrain_ = uploadMesh(verts, idx);

    // 2. Water quad covering river channel at Y = -0.27
    {
        std::vector<float> wv = {
            0, -0.27f, 0,     0,1,0, 0,0,
            MAP_W, -0.27f, 0, 0,1,0, 1,0,
            MAP_W, -0.27f, MAP_H, 0,1,0, 1,1,
            0, -0.27f, MAP_H, 0,1,0, 0,1,
        };
        std::vector<uint32_t> wi = {0, 3, 2, 0, 2, 1};
        meshWater_ = uploadMesh(wv, wi);
    }

    // 3. Procedural 512x512 Painterly Terrain Albedo Texture (bilinearly blended + grass grain + cobble fords + trade ruts!)
    const int TS = 512;
    std::vector<uint8_t> alb(TS * TS * 4, 255);
    auto tileCol = [](TerrainType t) -> Vec3 {
        switch (t) {
            case TerrainType::Grass:  return {92, 130, 54};
            case TerrainType::Meadow: return {116, 152, 64};
            case TerrainType::Dirt:   return {138, 118, 78};
            case TerrainType::Road:   return {170, 142, 96};
            case TerrainType::Sand:   return {198, 178, 132};
            case TerrainType::Water:  return {34, 72, 86};
            case TerrainType::Ford:   return {136, 138, 122};
            case TerrainType::Hill:   return {104, 128, 62};
        }
        return {92, 130, 54};
    };

    for (int py = 0; py < TS; ++py) {
        for (int px = 0; px < TS; ++px) {
            float wx = (px / (float)TS) * (MAP_W - 1.001f);
            float wy = (py / (float)TS) * (MAP_H - 1.001f);
            int x0 = (int)wx, y0 = (int)wy;
            int x1 = std::min(MAP_W - 1, x0 + 1), y1 = std::min(MAP_H - 1, y0 + 1);
            float tx = wx - x0, ty = wy - y0;
            Vec3 c00 = tileCol(sim.tiles[y0 * MAP_W + x0]);
            Vec3 c10 = tileCol(sim.tiles[y0 * MAP_W + x1]);
            Vec3 c01 = tileCol(sim.tiles[y1 * MAP_W + x0]);
            Vec3 c11 = tileCol(sim.tiles[y1 * MAP_W + x1]);
            Vec3 c0 = c00 * (1.0f - tx) + c10 * tx;
            Vec3 c1 = c01 * (1.0f - tx) + c11 * tx;
            Vec3 c = c0 * (1.0f - ty) + c1 * ty;

            // Fine grass grain + sunlit dapple
            float wave = std::sin(wx * 0.35f + wy * 0.23f) * 6.0f + std::cos(wx * 0.19f - wy * 0.37f) * 5.0f;
            int grain = (((px * 397 + py * 733) % 13) - 6) * 2;
            TerrainType ct = sim.tiles[y0 * MAP_W + x0];
            if (ct == TerrainType::Ford && ((px / 3 + py / 3) % 2 == 0)) {
                c = c + Vec3{28, 26, 20};
            }
            if (ct == TerrainType::Road) {
                // Darken subtle wagon wheel ruts
                if (((px + py) % 9) < 2) c = c - Vec3{18, 15, 10};
            }
            int o = (py * TS + px) * 4;
            alb[o]   = (uint8_t)clampf(c.x + wave + grain, 0, 255);
            alb[o+1] = (uint8_t)clampf(c.y + wave + grain, 0, 255);
            alb[o+2] = (uint8_t)clampf(c.z + wave * 0.5f + grain * 0.6f, 0, 255);
            alb[o+3] = 255;
        }
    }
    if (texTerrain_) glDeleteTextures(1, &texTerrain_);
    texTerrain_ = makeTextureRGBA(TS, TS, alb.data(), false, true);

    // 4. Minimap terrain texture (84x84)
    std::vector<uint8_t> mini(MAP_W * MAP_H * 4, 255);
    for (int i = 0; i < MAP_W * MAP_H; ++i) {
        Vec3 c = tileCol(sim.tiles[i]);
        mini[i*4] = (uint8_t)c.x; mini[i*4+1] = (uint8_t)c.y; mini[i*4+2] = (uint8_t)c.z; mini[i*4+3] = 255;
    }
    if (texMiniTerrain_) glDeleteTextures(1, &texMiniTerrain_);
    texMiniTerrain_ = makeTextureRGBA(MAP_W, MAP_H, mini.data(), false, true);
}

// ----------------------------------------------------------------------------
// Camera & Coordinate Projections
// ----------------------------------------------------------------------------
void Renderer3D::clampCamera() {
    camX = clampf(camX, 4.0f, MAP_W - 4.0f);
    camY = clampf(camY, 4.0f, MAP_H - 4.0f);
}

void Renderer3D::centerOn(float wx, float wy) {
    camX = wx; camY = wy; clampCamera();
}

void Renderer3D::updateCameraMatrices(const Simulation& sim) {
    float dist = 26.5f / zoom;
    float targetY = sim.getTerrainHeight(camX, camY);
    float horiz = std::cos(camPitch) * dist;
    float vert  = std::sin(camPitch) * dist;

    float shX = 0, shY = 0;
    if (sim.cameraShake > 0.08f) {
        shX = std::sin(sim.time * 65.0f) * sim.cameraShake * 0.06f;
        shY = std::cos(sim.time * 53.0f) * sim.cameraShake * 0.06f;
    }

    Vec3 eye{camX - std::cos(camYaw) * horiz + shX, targetY + vert + shY, camY + std::sin(camYaw) * horiz};
    Vec3 tgt{camX + shX * 0.5f, targetY, camY};
    viewMat = Mat4::lookAt(eye, tgt, {0, 1, 0});
    projMat = Mat4::perspective(38.0f, (float)viewW / std::max(1, viewH), 0.5f, 220.0f);
    vpMat = projMat * viewMat;
    Mat4::invert(vpMat, invVpMat);

    // Directional sun orthographic shadow frustum centered on camera focus!
    Vec3 sunEye{camX - 24.0f, targetY + 34.0f, camY + 18.0f};
    Mat4 lightV = Mat4::lookAt(sunEye, {camX, targetY, camY}, {0, 1, 0});
    Mat4 lightP = Mat4::ortho(-34.0f, 34.0f, -34.0f, 34.0f, 4.0f, 115.0f);
    lightVpMat = lightP * lightV;
}

Vec3 Renderer3D::worldToScreen(const Simulation& sim, float wx, float wy, float wz) const {
    float h = sim.getTerrainHeight(wx, wy) + wz;
    Vec4 clip = vpMat * Vec4(wx, h, wy, 1.0f);
    if (std::fabs(clip.w) < 1e-5f) return {-9999, -9999, 2.0f};
    float nx = clip.x / clip.w, ny = clip.y / clip.w, nz = clip.z / clip.w;
    return {(nx * 0.5f + 0.5f) * viewW, (-ny * 0.5f + 0.5f) * viewH, nz};
}

Vec2 Renderer3D::screenToWorld(const Simulation& sim, float sx, float sy) const {
    float nx = (sx / std::max(1, viewW)) * 2.0f - 1.0f;
    float ny = -(sy / std::max(1, viewH)) * 2.0f + 1.0f;
    Vec4 pNear = invVpMat * Vec4(nx, ny, -1.0f, 1.0f);
    Vec4 pFar  = invVpMat * Vec4(nx, ny,  1.0f, 1.0f);
    Vec3 o{pNear.x / pNear.w, pNear.y / pNear.w, pNear.z / pNear.w};
    Vec3 f{pFar.x  / pFar.w,  pFar.y  / pFar.w,  pFar.z  / pFar.w};
    Vec3 d = normalize(f - o);
    if (std::fabs(d.y) < 0.001f) return {camX, camY};
    float t = (0.35f - o.y) / d.y;
    if (t < 0) t = 25.0f;
    for (int iter = 0; iter < 4; ++iter) {
        Vec3 p = o + d * t;
        float h = sim.getTerrainHeight(p.x, p.z);
        t = (h - o.y) / d.y;
    }
    Vec3 hit = o + d * t;
    return {clampf(hit.x, 0.5f, MAP_W - 0.5f), clampf(hit.z, 0.5f, MAP_H - 0.5f)};
}

// ----------------------------------------------------------------------------
// 3D Scene Assembly (Articulated Colonial Architecture, Units & VFX!)
// ----------------------------------------------------------------------------
void Renderer3D::pushPart(const Mat4& base, const MeshGPU& mesh, Vec3 sc, Vec3 pos, Vec3 rot,
                          Vec3 color, GLuint tex, float spec, float shininess,
                          float emissive, bool castShadow, float alpha) {
    Mat4 m = base * Mat4::translation(pos.x, pos.y, pos.z);
    if (rot.y != 0) m = m * Mat4::rotY(rot.y);
    if (rot.x != 0) m = m * Mat4::rotX(rot.x);
    if (rot.z != 0) m = m * Mat4::rotZ(rot.z);
    m = m * Mat4::scale(sc.x, sc.y, sc.z);

    DrawCall dc{};
    dc.mesh = &mesh;
    dc.model = m;
    dc.color = {color.x, color.y, color.z, alpha};
    dc.tex = tex ? tex : texWhite_;
    dc.spec = spec;
    dc.shininess = shininess;
    dc.emissive = emissive;
    dc.castShadow = castShadow && (alpha > 0.95f);
    dc.applyFog = true;
    dc.transparent = (alpha < 0.99f);
    if (dc.transparent) transCalls_.push_back(dc);
    else opaqueCalls_.push_back(dc);
}

void Renderer3D::collectBuilding(const Simulation& sim, const Building& b) {
    if (b.owner != 0 && !sim.isPointExplored(b.x, b.y)) return;
    float h = sim.getTerrainHeight(b.x, b.y);
    float bScale = b.built ? 1.0f : (0.18f + b.buildProgress * 0.82f);
    Mat4 root = Mat4::translation(b.x, h, b.y);
    Mat4 body = root * Mat4::scale(1.0f, bScale, 1.0f);

    Vec3 tc = CIV_DEFS[(int)sim.players[b.owner].civId].color;
    Vec3 gold{0.92f, 0.74f, 0.26f};
    Vec3 bronze{0.78f, 0.58f, 0.22f};
    Vec3 white{0.94f, 0.91f, 0.84f};
    Vec3 darkW{0.31f, 0.20f, 0.11f};
    Vec3 slate{0.24f, 0.29f, 0.36f};
    Vec3 glow{1.0f, 0.86f, 0.52f};
    float flagWave = std::sin(sim.time * 5.2f + b.x) * 0.25f;

    if (b.type == BuildingType::TownCenter) {
        pushPart(body, meshBox_, {3.7f,0.26f,3.5f}, {0,0.13f,0}, {0,0,0}, {1,1,1}, texStone_);
        pushPart(body, meshBox_, {2.9f,1.55f,2.2f}, {0,1.0f,-0.15f}, {0,0,0}, {1,1,1}, texStucco_);
        pushPart(body, meshBox_, {0.9f,1.15f,1.65f}, {-1.65f,0.8f,0}, {0,0,0}, {1,1,1}, texBrick_);
        pushPart(body, meshBox_, {0.9f,1.15f,1.65f}, { 1.65f,0.8f,0}, {0,0,0}, {1,1,1}, texBrick_);
        pushPart(body, meshRoof4_, {2.55f,1.15f,2.05f}, {0,2.32f,-0.15f}, {0,PI*0.25f,0}, {1,1,1}, texRoof_);
        // Portico + 4 classical white columns
        pushPart(body, meshBox_, {1.55f,0.16f,0.72f}, {0,1.52f,1.18f}, {0,0,0}, white);
        for (float cx : {-0.62f, -0.22f, 0.22f, 0.62f})
            pushPart(body, meshCyl_, {0.08f,1.25f,0.08f}, {cx,0.85f,1.38f}, {0,0,0}, white);
        // Warm glowing Georgian windows
        for (float wx : {-0.95f, 0.95f})
            pushPart(body, meshBox_, {0.34f,0.44f,0.08f}, {wx,1.12f,0.98f}, {0,0,0}, glow, 0, 0.3f, 16, 0.65f, false);
        // Bell Cupola + gleaming metallic Gold Dome + waving Banner!
        pushPart(body, meshCyl_, {0.42f,0.72f,0.42f}, {0,3.05f,-0.15f}, {0,0,0}, white);
        pushPart(body, meshCone_, {0.48f,0.55f,0.48f}, {0,3.66f,-0.15f}, {0,0,0}, gold, 0, 0.95f, 64);
        pushPart(body, meshCyl_, {0.04f,1.45f,0.04f}, {0,4.3f,-0.15f}, {0,0,0}, darkW);
        pushPart(body, meshBox_, {0.92f,0.48f,0.05f}, {0.46f,4.72f,-0.15f}, {0,flagWave,0}, tc);
    } else if (b.type == BuildingType::House) {
        pushPart(body, meshBox_, {2.0f,0.2f,1.8f}, {0,0.1f,0}, {0,0,0}, {1,1,1}, texStone_);
        pushPart(body, meshBox_, {1.75f,1.05f,1.45f}, {0,0.7f,0}, {0,0,0}, {1,1,1}, texStucco_);
        pushPart(body, meshRoof4_, {1.42f,0.85f,1.42f}, {0,1.62f,0}, {0,PI*0.25f,0}, tc);
        pushPart(body, meshBox_, {0.26f,0.9f,0.26f}, {0.48f,1.65f,-0.28f}, {0,0,0}, {1,1,1}, texBrick_);
        pushPart(body, meshBox_, {0.26f,0.32f,0.08f}, {-0.42f,0.78f,0.74f}, {0,0,0}, glow, 0, 0.2f, 16, 0.6f, false);
        pushPart(body, meshBox_, {0.26f,0.32f,0.08f}, { 0.42f,0.78f,0.74f}, {0,0,0}, glow, 0, 0.2f, 16, 0.6f, false);
        pushPart(body, meshBox_, {0.32f,0.55f,0.08f}, {0,0.45f,0.74f}, {0,0,0}, darkW);
    } else if (b.type == BuildingType::Mill) {
        pushPart(body, meshDisk_, {2.3f,1,2.3f}, {0,0.06f,0}, {0,0,0}, {0.80f,0.65f,0.24f}, 0, 0.05f, 8, 0, false);
        pushPart(body, meshCyl_, {0.82f,2.5f,0.82f}, {0,1.25f,0}, {0,0,0}, {1,1,1}, texStone_);
        pushPart(body, meshSphere_, {0.72f,0.52f,0.72f}, {0,2.52f,0}, {0,0,0}, {0.58f,0.26f,0.18f}, texRoof_);
        // 4 Rotating 3D Windmill Sails!
        Mat4 hub = body * Mat4::translation(0, 2.32f, 0.85f) * Mat4::rotZ(b.built ? -b.windmillAngle : 0.0f);
        for (int k = 0; k < 4; ++k) {
            Mat4 arm = hub * Mat4::rotZ(k * PI * 0.5f);
            pushPart(arm, meshBox_, {0.07f,1.65f,0.07f}, {0,0.85f,0}, {0,0,0}, darkW);
            pushPart(arm, meshBox_, {0.36f,1.32f,0.03f}, {0.2f,0.96f,0.02f}, {0,0,0}, white);
        }
    } else if (b.type == BuildingType::Market) {
        pushPart(body, meshBox_, {2.5f,0.14f,2.3f}, {0,0.07f,0}, {0,0,0}, {1,1,1}, texStone_);
        pushPart(body, meshBox_, {1.1f,0.55f,0.78f}, {-0.55f,0.38f,-0.35f}, {0,0,0}, {1,1,1}, texWood_);
        pushPart(body, meshBox_, {1.24f,0.1f,0.95f}, {-0.55f,1.18f,-0.35f}, {0.18f,0,0}, tc);
        pushPart(body, meshBox_, {1.1f,0.55f,0.78f}, { 0.58f,0.38f, 0.38f}, {0,0,0}, {1,1,1}, texWood_);
        pushPart(body, meshBox_, {1.24f,0.1f,0.95f}, { 0.58f,1.18f, 0.38f}, {0.18f,0,0}, white);
    } else if (b.type == BuildingType::Barracks) {
        pushPart(body, meshBox_, {3.0f,0.22f,2.6f}, {0,0.11f,0}, {0,0,0}, {1,1,1}, texStone_);
        pushPart(body, meshBox_, {2.65f,1.35f,1.95f}, {0,0.88f,0}, {0,0,0}, {1,1,1}, texBrick_);
        pushPart(body, meshRoof4_, {2.2f,0.95f,1.72f}, {0,2.02f,0}, {0,PI*0.25f,0}, slate);
        pushPart(body, meshBox_, {0.65f,0.85f,0.14f}, {0,0.62f,0.98f}, {0,0,0}, darkW);
        pushPart(body, meshCyl_, {0.04f,1.5f,0.04f}, {1.05f,2.2f,0.55f}, {0,0,0}, darkW);
        pushPart(body, meshBox_, {0.75f,0.42f,0.05f}, {1.42f,2.68f,0.55f}, {0,flagWave,0}, tc);
    } else if (b.type == BuildingType::Stable) {
        pushPart(body, meshBox_, {2.35f,1.25f,1.75f}, {-0.15f,0.68f,-0.15f}, {0,0,0}, {1,1,1}, texWood_);
        pushPart(body, meshRoof4_, {1.9f,0.92f,1.55f}, {-0.15f,1.76f,-0.15f}, {0,PI*0.25f,0}, {1,1,1}, texRoof_);
        pushPart(body, meshBox_, {1.7f,0.08f,0.08f}, {0.2f,0.45f,1.15f}, {0,0,0}, darkW);
        pushPart(body, meshBox_, {0.08f,0.08f,1.2f}, {1.1f,0.45f,0.55f}, {0,0,0}, darkW);
        pushPart(body, meshCyl_, {0.04f,1.2f,0.04f}, {0.9f,1.95f,-0.4f}, {0,0,0}, darkW);
        pushPart(body, meshBox_, {0.65f,0.36f,0.04f}, {1.22f,2.32f,-0.4f}, {0,flagWave,0}, tc);
    } else if (b.type == BuildingType::Foundry) {
        pushPart(body, meshBox_, {3.1f,0.22f,2.7f}, {0,0.11f,0}, {0,0,0}, {1,1,1}, texStone_);
        pushPart(body, meshBox_, {2.55f,1.45f,2.0f}, {0,0.92f,0}, {0,0,0}, {1,1,1}, texBrick_);
        pushPart(body, meshBox_, {2.7f,0.28f,2.15f}, {0,1.72f,0}, {0,0,0}, slate);
        pushPart(body, meshCyl_, {0.24f,1.85f,0.24f}, {-0.78f,2.55f,-0.45f}, {0,0,0}, {1,1,1}, texBrick_);
        pushPart(body, meshCyl_, {0.24f,1.65f,0.24f}, { 0.68f,2.45f,-0.45f}, {0,0,0}, {1,1,1}, texBrick_);
        pushPart(body, meshBox_, {0.72f,0.76f,0.12f}, {0,0.55f,1.02f}, {0,0,0}, {1.0f,0.52f,0.12f}, 0, 0.2f, 16, 1.3f, false);
    } else if (b.type == BuildingType::Outpost) {
        pushPart(body, meshBox_, {1.45f,0.35f,1.45f}, {0,0.18f,0}, {0,0,0}, {1,1,1}, texStone_);
        pushPart(body, meshBox_, {1.02f,2.1f,1.02f}, {0,1.35f,0}, {0,0,0}, {1,1,1}, texWood_);
        pushPart(body, meshBox_, {1.48f,0.68f,1.48f}, {0,2.6f,0}, {0,0,0}, darkW);
        pushPart(body, meshRoof4_, {1.18f,0.82f,1.18f}, {0,3.35f,0}, {0,PI*0.25f,0}, {1,1,1}, texRoof_);
        pushPart(body, meshCyl_, {0.035f,1.15f,0.035f}, {0,4.05f,0}, {0,0,0}, darkW);
        pushPart(body, meshBox_, {0.65f,0.36f,0.04f}, {0.32f,4.42f,0}, {0,flagWave,0}, tc);
    } else if (b.type == BuildingType::Fort) {
        // Iconic Vauban 4-Bastion Star Fort with 4 gleaming bronze cannons!
        pushPart(body, meshBox_, {3.6f,1.35f,3.6f}, {0,0.68f,0}, {0,0,0}, {1,1,1}, texStone_);
        const Vec2 bast[4] = {{2.0f,0},{-2.0f,0},{0,2.0f},{0,-2.0f}};
        for (const auto& bp : bast) {
            pushPart(body, meshBox_, {1.35f,1.25f,1.35f}, {bp.x,0.62f,bp.y}, {0,PI*0.25f,0}, {1,1,1}, texStone_);
            pushPart(body, meshCyl_, {0.10f,0.72f,0.10f}, {bp.x*1.08f,1.38f,bp.y*1.08f}, {PI*0.5f,std::atan2(bp.x,bp.y),0}, bronze, 0, 0.9f, 48);
        }
        pushPart(body, meshBox_, {1.75f,1.25f,1.75f}, {0,1.85f,0}, {0,0,0}, {1,1,1}, texBrick_);
        pushPart(body, meshCyl_, {0.05f,2.2f,0.05f}, {0,3.35f,0}, {0,0,0}, darkW);
        pushPart(body, meshBox_, {1.15f,0.62f,0.06f}, {0.58f,4.05f,0}, {0,flagWave,0}, tc);
    } else if (b.type == BuildingType::TradingPost) {
        pushPart(body, meshBox_, {2.0f,1.1f,1.5f}, {0,0.58f,0}, {0,0,0}, {1,1,1}, texWood_);
        pushPart(body, meshRoof4_, {1.55f,0.82f,1.55f}, {0,1.55f,0}, {0,PI*0.25f,0}, tc);
        pushPart(body, meshBox_, {0.42f,0.42f,0.42f}, {1.1f,0.24f,0.45f}, {0,0,0}, {1,1,1}, texWood_);
        pushPart(body, meshCyl_, {0.04f,1.4f,0.04f}, {0.85f,1.85f,0.35f}, {0,0,0}, darkW);
        pushPart(body, meshBox_, {0.68f,0.38f,0.04f}, {1.2f,2.28f,0.35f}, {0,flagWave,0}, tc);
    }

    // Timber construction scaffolding when building
    if (!b.built) {
        float sr = b.size * 0.82f;
        Vec3 scCol{0.72f, 0.56f, 0.32f};
        for (float sx : {-sr, sr}) for (float sz : {-sr, sr})
            pushPart(root, meshCyl_, {0.06f,2.2f,0.06f}, {sx,1.1f,sz}, {0,0,0}, scCol);
        pushPart(root, meshBox_, {sr*2,0.07f,0.07f}, {0,1.2f, sr}, {0,0,0}, scCol);
        pushPart(root, meshBox_, {sr*2,0.07f,0.07f}, {0,1.2f,-sr}, {0,0,0}, scCol);
    }

    if (b.selected) {
        Vec3 rc = (b.owner == 0) ? Vec3{0.97f, 0.85f, 0.42f} : Vec3{0.92f, 0.3f, 0.25f};
        pushPart(root, meshRing_, {b.size*1.18f,1,b.size*1.18f}, {0,0.08f,0}, {0,0,0}, rc, 0, 0, 8, 0.8f, false, 0.9f);
    }
}

void Renderer3D::collectUnit(const Simulation& sim, const Unit& u) {
    if (u.owner != 0 && !sim.isPointVisible(u.x, u.y)) return;
    float h = sim.getTerrainHeight(u.x, u.y);
    float yaw = std::atan2(std::cos(u.facing), std::sin(u.facing));
    bool moving = (u.state == UnitState::Move || u.state == UnitState::AttackMove || !u.path.empty());
    float bob = (!u.incapacitated && moving) ? std::fabs(std::sin(u.animPhase * 1.6f)) * 0.07f : 0.0f;
    float swing = (!u.incapacitated && moving) ? std::sin(u.animPhase * 1.6f) * 0.55f : 0.0f;

    Mat4 root = Mat4::translation(u.x, h, u.y);
    Mat4 rig = root * Mat4::translation(0, u.incapacitated ? -0.22f : bob, 0) * Mat4::rotY(yaw);
    if (u.incapacitated) rig = rig * Mat4::rotX(0.85f);

    Vec3 tc = (u.owner < 0) ? Vec3{0.42f, 0.31f, 0.22f} : CIV_DEFS[(int)sim.players[u.owner].civId].color;
    Vec3 acc = (u.owner < 0) ? Vec3{0.82f, 0.70f, 0.39f} : CIV_DEFS[(int)sim.players[u.owner].civId].accent;
    Vec3 skin{0.92f, 0.75f, 0.60f}, hatBlk{0.11f, 0.12f, 0.14f}, white{0.92f, 0.89f, 0.82f};
    Vec3 darkW{0.31f, 0.20f, 0.11f}, steel{0.82f, 0.86f, 0.90f}, bronze{0.78f, 0.58f, 0.22f};

    if (u.type == UnitType::Falconet) {
        pushPart(rig, meshBox_, {0.26f,0.16f,1.25f}, {0,0.36f,-0.22f}, {-0.22f,0,0}, darkW);
        pushPart(rig, meshCyl_, {0.14f,1.25f,0.14f}, {0,0.56f,0.18f}, {PI*0.5f,0,0}, bronze, 0, 0.92f, 56);
        pushPart(rig, meshSphere_, {0.11f,0.11f,0.11f}, {0,0.56f,-0.46f}, {0,0,0}, bronze, 0, 0.92f, 56);
        for (float wx : {-0.38f, 0.38f}) {
            pushPart(rig, meshCyl_, {0.36f,0.09f,0.36f}, {wx,0.38f,0.14f}, {0,0,PI*0.5f}, darkW);
            pushPart(rig, meshCyl_, {0.14f,0.11f,0.14f}, {wx,0.38f,0.14f}, {0,0,PI*0.5f}, bronze, 0, 0.8f, 40);
        }
        // Artillery crewman
        pushPart(rig, meshBox_, {0.28f,0.44f,0.20f}, {-0.52f,0.62f,-0.42f}, {0,0,0}, tc);
        pushPart(rig, meshCyl_, {0.068f,0.38f,0.068f}, {-0.58f,0.2f,-0.42f}, {0,0,0}, white);
        pushPart(rig, meshCyl_, {0.068f,0.38f,0.068f}, {-0.46f,0.2f,-0.42f}, {0,0,0}, white);
        pushPart(rig, meshSphere_, {0.13f,0.13f,0.13f}, {-0.52f,0.96f,-0.42f}, {0,0,0}, skin);
        pushPart(rig, meshCyl_, {0.13f,0.18f,0.13f}, {-0.52f,1.12f,-0.42f}, {0,0,0}, hatBlk);
    } else if (u.type == UnitType::Hussar) {
        Vec3 hBrn{0.44f, 0.25f, 0.13f}, mane{0.16f, 0.09f, 0.04f};
        pushPart(rig, meshBox_, {0.46f,0.46f,1.15f}, {0,0.76f,0}, {0,0,0}, hBrn);
        pushPart(rig, meshBox_, {0.26f,0.58f,0.32f}, {0,1.08f,0.52f}, {0.42f,0,0}, hBrn);
        pushPart(rig, meshBox_, {0.22f,0.24f,0.44f}, {0,1.28f,0.72f}, {0.2f,0,0}, hBrn);
        pushPart(rig, meshBox_, {0.1f,0.48f,0.12f}, {0,0.65f,-0.64f}, {-0.35f,0,0}, mane);
        const Vec2 legs[4] = {{-0.16f,0.38f},{0.16f,0.38f},{-0.16f,-0.4f},{0.16f,-0.4f}};
        for (int k = 0; k < 4; ++k) {
            float lgRot = moving ? std::sin(u.animPhase * 1.8f + (k % 2 ? PI : 0) + (k >= 2 ? 0.6f : 0)) * 0.55f : 0;
            Mat4 hip = rig * Mat4::translation(legs[k].x, 0.56f, legs[k].y) * Mat4::rotX(lgRot);
            pushPart(hip, meshCyl_, {0.065f,0.56f,0.065f}, {0,-0.28f,0}, {0,0,0}, hBrn);
        }
        // Rider + raised cavalry saber
        pushPart(rig, meshBox_, {0.34f,0.5f,0.26f}, {0,1.28f,-0.04f}, {0,0,0}, tc);
        pushPart(rig, meshBox_, {0.36f,0.09f,0.28f}, {0,1.34f,-0.04f}, {0,0,0}, acc, 0, 0.6f, 32);
        pushPart(rig, meshSphere_, {0.14f,0.14f,0.14f}, {0,1.65f,-0.02f}, {0,0,0}, skin);
        pushPart(rig, meshCyl_, {0.14f,0.24f,0.14f}, {0,1.86f,-0.02f}, {0,0,0}, hatBlk);
        pushPart(rig, meshCyl_, {0.04f,0.22f,0.04f}, {0,2.04f,0.04f}, {0,0,0}, acc);
        pushPart(rig, meshBox_, {0.04f,0.78f,0.08f}, {0.28f,1.56f,0.22f}, {0.48f,0,-0.2f}, steel, 0, 0.95f, 64);
    } else if (u.type == UnitType::GuardianWolf) {
        Vec3 fur{0.38f, 0.35f, 0.32f};
        pushPart(rig, meshBox_, {0.32f,0.28f,0.78f}, {0,0.38f,0}, {0,0,0}, fur);
        pushPart(rig, meshBox_, {0.22f,0.22f,0.34f}, {0,0.48f,0.46f}, {0,0,0}, fur);
        pushPart(rig, meshBox_, {0.08f,0.1f,0.32f}, {0,0.42f,-0.48f}, {-0.3f,0,0}, fur);
        for (float lx : {-0.12f, 0.12f}) for (float lz : {-0.26f, 0.26f})
            pushPart(rig, meshCyl_, {0.045f,0.3f,0.045f}, {lx,0.15f,lz}, {0,0,0}, fur);
    } else {
        Vec3 pants = (u.type == UnitType::Settler) ? Vec3{0.32f, 0.24f, 0.16f} : white;
        Vec3 coat = (u.type == UnitType::Settler) ? Vec3{0.71f, 0.61f, 0.45f}
                  : (u.type == UnitType::Skirmisher) ? Vec3{0.18f, 0.36f, 0.21f}
                  : (u.type == UnitType::Minuteman) ? Vec3{0.54f, 0.45f, 0.31f}
                  : (u.type == UnitType::Pikeman) ? steel
                  : tc;
        // Articulated legs
        Mat4 legL = rig * Mat4::translation(-0.09f, 0.44f, 0) * Mat4::rotX(swing);
        Mat4 legR = rig * Mat4::translation( 0.09f, 0.44f, 0) * Mat4::rotX(-swing);
        pushPart(legL, meshCyl_, {0.068f,0.44f,0.068f}, {0,-0.22f,0}, {0,0,0}, pants);
        pushPart(legR, meshCyl_, {0.068f,0.44f,0.068f}, {0,-0.22f,0}, {0,0,0}, pants);

        pushPart(rig, meshBox_, {0.32f,0.5f,0.22f}, {0,0.68f,0}, {0,0,0}, coat, 0, u.type == UnitType::Pikeman ? 0.85f : 0.12f, 48);
        if (u.type == UnitType::Musketeer || u.type == UnitType::Minuteman)
            pushPart(rig, meshBox_, {0.34f,0.07f,0.24f}, {0,0.68f,0}, {0,0,0.55f}, white);
        else if (u.type == UnitType::Settler || u.type == UnitType::Pikeman)
            pushPart(rig, meshBox_, {0.34f,0.17f,0.24f}, {0,0.50f,0}, {0,0,0}, tc);
        else if (u.type == UnitType::Explorer)
            pushPart(rig, meshBox_, {0.34f,0.58f,0.06f}, {0,0.62f,-0.14f}, {0.16f,0,0}, acc);

        // Head & Hat
        pushPart(rig, meshSphere_, {0.14f,0.15f,0.14f}, {0,1.06f,0}, {0,0,0}, skin);
        if (u.type == UnitType::Musketeer) {
            pushPart(rig, meshCyl_, {0.14f,0.24f,0.14f}, {0,1.28f,0}, {0,0,0}, hatBlk);
            pushPart(rig, meshCyl_, {0.04f,0.18f,0.04f}, {0,1.44f,0.06f}, {0,0,0}, acc);
        } else if (u.type == UnitType::Pikeman) {
            pushPart(rig, meshSphere_, {0.18f,0.13f,0.18f}, {0,1.18f,0}, {0,0,0}, steel, 0, 0.9f, 64);
        } else if (u.type == UnitType::Explorer || u.type == UnitType::Minuteman || u.type == UnitType::GuardianOutlaw) {
            pushPart(rig, meshRoof4_, {0.26f,0.18f,0.26f}, {0,1.24f,0}, {0,PI*0.25f,0}, hatBlk);
        } else if (u.type == UnitType::Skirmisher) {
            pushPart(rig, meshCyl_, {0.22f,0.06f,0.22f}, {0,1.18f,0}, {0,0,0}, {0.14f,0.28f,0.16f});
            pushPart(rig, meshCyl_, {0.04f,0.20f,0.04f}, {0.1f,1.3f,0}, {0,0,-0.35f}, tc);
        } else {
            pushPart(rig, meshCyl_, {0.24f,0.04f,0.24f}, {0,1.18f,0}, {0,0,0}, darkW);
            pushPart(rig, meshCyl_, {0.13f,0.14f,0.13f}, {0,1.26f,0}, {0,0,0}, darkW);
        }

        // Weapon / Tool
        if (u.type == UnitType::Pikeman) {
            pushPart(rig, meshCyl_, {0.025f,2.35f,0.025f}, {0.2f,1.25f,0.45f}, {0.45f,0,0}, darkW);
            pushPart(rig, meshCone_, {0.06f,0.28f,0.06f}, {0.2f,2.3f,0.96f}, {0.45f,0,0}, steel, 0, 0.95f, 64);
        } else if (u.type == UnitType::Settler) {
            float work = (u.state == UnitState::Gather || u.state == UnitState::Build) ? std::sin(u.animPhase * 1.4f) * 0.7f : 0;
            Mat4 tool = rig * Mat4::translation(0.2f, 0.72f, 0.14f) * Mat4::rotX(work);
            pushPart(tool, meshCyl_, {0.028f,0.55f,0.028f}, {0,0.15f,0.12f}, {0.6f,0,0}, darkW);
            pushPart(tool, meshBox_, {0.05f,0.18f,0.14f}, {0,0.36f,0.26f}, {0,0,0}, steel, 0, 0.85f, 48);
        } else {
            pushPart(rig, meshBox_, {0.055f,0.07f,0.72f}, {0.18f,0.74f,0.34f}, {0,0,0}, darkW);
            pushPart(rig, meshCyl_, {0.024f,0.92f,0.024f}, {0.18f,0.77f,0.60f}, {PI*0.5f,0,0}, steel, 0, 0.92f, 64);
        }
    }

    if (u.muzzleFlash > 0) {
        float fs = (u.type == UnitType::Falconet) ? 0.42f : 0.20f;
        pushPart(rig, meshSphere_, {fs,fs,fs}, {0.14f, u.type == UnitType::Falconet ? 0.56f : 0.78f, 0.98f}, {0,0,0}, {1.0f,0.92f,0.45f}, 0, 0, 8, 2.0f, false);
    }
    if (u.selected) {
        float rr = std::max(0.55f, u.radius * 1.48f);
        Vec3 rc = (u.owner == 0) ? Vec3{0.97f, 0.85f, 0.42f} : Vec3{0.92f, 0.3f, 0.25f};
        pushPart(root, meshRing_, {rr,1,rr}, {0,0.06f,0}, {0,0,0}, rc, 0, 0, 8, 0.8f, false, 0.9f);
    }
    if (u.type == UnitType::Explorer) {
        pushPart(root, meshRing_, {0.68f,1,0.68f}, {0,0.05f,0}, {0,sim.time*1.3f,0}, {1.0f,0.88f,0.38f}, 0, 0, 8, 0.7f, false, 0.72f);
    }
}

void Renderer3D::collectResource(const Simulation& sim, const ResourceNode& r) {
    bool vis = (r.kind == ResourceKind::Bison) ? sim.isPointVisible(r.x, r.y) : sim.isPointExplored(r.x, r.y);
    if (!vis) return;
    float h = sim.getTerrainHeight(r.x, r.y);
    Mat4 root = Mat4::translation(r.x, h, r.y);

    if (r.kind == ResourceKind::Tree) {
        float sc = 0.88f + std::fmod(r.seed, 0.32f);
        Mat4 t = root * Mat4::rotZ(std::sin(sim.time * 1.45f + r.seed) * 0.032f) * Mat4::scale(sc, sc, sc);
        Vec3 bark{0.34f, 0.22f, 0.13f};
        if (r.variant != 2) {
            pushPart(t, meshCyl_, {0.14f,1.0f,0.14f}, {0,0.5f,0}, {0,0,0}, bark);
            pushPart(t, meshCone_, {0.92f,1.15f,0.92f}, {0,1.25f,0}, {0,0,0}, {0.14f,0.31f,0.14f});
            pushPart(t, meshCone_, {0.74f,1.05f,0.74f}, {0,1.92f,0}, {0,0,0}, {0.20f,0.40f,0.18f});
            pushPart(t, meshCone_, {0.54f,0.95f,0.54f}, {0,2.52f,0}, {0,0,0}, {0.27f,0.48f,0.22f});
            pushPart(t, meshCone_, {0.34f,0.70f,0.34f}, {0,3.00f,0}, {0,0,0}, {0.30f,0.52f,0.24f});
        } else {
            pushPart(t, meshCyl_, {0.18f,1.25f,0.18f}, {0,0.62f,0}, {0,0,0}, bark);
            pushPart(t, meshSphere_, {0.72f,0.62f,0.72f}, {-0.45f,1.55f, 0.25f}, {0,0,0}, {0.21f,0.38f,0.16f});
            pushPart(t, meshSphere_, {0.68f,0.58f,0.68f}, { 0.45f,1.50f,-0.22f}, {0,0,0}, {0.21f,0.38f,0.16f});
            pushPart(t, meshSphere_, {0.78f,0.68f,0.78f}, {0,1.95f,0}, {0,0,0}, {0.31f,0.49f,0.20f});
            pushPart(t, meshSphere_, {0.52f,0.44f,0.52f}, {-0.18f,2.38f,0.14f}, {0,0,0}, {0.43f,0.58f,0.24f});
        }
    } else if (r.kind == ResourceKind::Mine) {
        Vec3 rk{0.42f, 0.44f, 0.47f}, rk2{0.34f, 0.36f, 0.39f}, gold{0.96f, 0.78f, 0.26f}, silv{0.92f, 0.96f, 1.0f};
        pushPart(root, meshRoof4_, {1.15f,0.95f,1.05f}, {0,0.45f,0}, {0.1f,0.4f,0.08f}, rk, texStone_, 0.25f, 20);
        pushPart(root, meshBox_,   {0.95f,0.62f,0.85f}, {-0.62f,0.30f,0.28f}, {0.2f,0.7f,0.25f}, rk2, texStone_, 0.25f, 20);
        pushPart(root, meshRoof4_, {0.85f,0.75f,0.80f}, { 0.65f,0.36f,-0.22f}, {-0.15f,1.1f,0.12f}, rk, texStone_, 0.25f, 20);
        pushPart(root, meshBox_,   {0.30f,0.30f,0.30f}, {-0.22f,0.78f,0.28f}, {0.4f,0.7f,0.2f}, gold, 0, 0.95f, 64, 0.12f);
        pushPart(root, meshBox_,   {0.28f,0.28f,0.28f}, { 0.44f,0.66f,0.16f}, {0.2f,0.3f,0.5f}, silv, 0, 0.95f, 64, 0.12f);
        pushPart(root, meshBox_,   {0.26f,0.26f,0.26f}, {-0.58f,0.54f,0.40f}, {0.6f,0.2f,0.3f}, silv, 0, 0.95f, 64, 0.12f);
        pushPart(root, meshBox_,   {0.26f,0.26f,0.26f}, { 0.18f,0.76f,-0.32f}, {0.3f,0.5f,0.1f}, gold, 0, 0.95f, 64, 0.12f);
    } else if (r.kind == ResourceKind::Berries) {
        pushPart(root, meshSphere_, {0.55f,0.42f,0.55f}, {-0.25f,0.32f,0.15f}, {0,0,0}, {0.21f,0.40f,0.16f});
        pushPart(root, meshSphere_, {0.52f,0.44f,0.52f}, { 0.28f,0.35f,-0.12f}, {0,0,0}, {0.28f,0.48f,0.20f});
        pushPart(root, meshSphere_, {0.09f,0.09f,0.09f}, {-0.35f,0.52f,0.38f}, {0,0,0}, {0.88f,0.16f,0.22f}, 0, 0.4f, 16, 0, false);
        pushPart(root, meshSphere_, {0.09f,0.09f,0.09f}, { 0.24f,0.56f,0.28f}, {0,0,0}, {0.88f,0.16f,0.22f}, 0, 0.4f, 16, 0, false);
    } else if (r.kind == ResourceKind::Bison) {
        float ang = (r.vx != 0 || r.vy != 0) ? std::atan2(r.vx, r.vy) : 0.0f;
        Mat4 bm = root * Mat4::rotY(ang);
        Vec3 fur{0.32f, 0.19f, 0.11f}, hd{0.22f, 0.12f, 0.06f}, horn{0.92f, 0.88f, 0.78f};
        pushPart(bm, meshBox_, {0.48f,0.46f,0.92f}, {0,0.50f,0}, {0,0,0}, fur);
        pushPart(bm, meshSphere_, {0.36f,0.36f,0.38f}, {0,0.62f,0.38f}, {0,0,0}, hd);
        for (float lx : {-0.16f, 0.16f}) for (float lz : {-0.30f, 0.30f})
            pushPart(bm, meshCyl_, {0.055f,0.34f,0.055f}, {lx,0.18f,lz}, {0,0,0}, hd);
        pushPart(bm, meshCone_, {0.04f,0.22f,0.04f}, {-0.22f,0.76f,0.48f}, {0.3f,0, 0.7f}, horn);
        pushPart(bm, meshCone_, {0.04f,0.22f,0.04f}, { 0.22f,0.76f,0.48f}, {0.3f,0,-0.7f}, horn);
    } else if (r.kind == ResourceKind::Crate) {
        Vec3 band = (r.resType == ResType::Food) ? Vec3{0.85f,0.27f,0.27f} : (r.resType == ResType::Wood) ? Vec3{0.36f,0.64f,0.23f} : Vec3{0.95f,0.77f,0.25f};
        pushPart(root, meshBox_, {0.55f,0.48f,0.55f}, {-0.24f,0.24f, 0.12f}, {0, 0.2f,0}, {1,1,1}, texWood_);
        pushPart(root, meshBox_, {0.48f,0.42f,0.48f}, { 0.26f,0.21f,-0.15f}, {0,-0.35f,0}, {1,1,1}, texWood_);
        pushPart(root, meshBox_, {0.44f,0.40f,0.44f}, {-0.05f,0.64f, 0.0f}, {0, 0.45f,0}, {1,1,1}, texWood_);
        pushPart(root, meshBox_, {0.48f,0.10f,0.48f}, {-0.05f,0.64f, 0.0f}, {0, 0.45f,0}, band);
    }
}

void Renderer3D::collectStagecoach(const Simulation& sim) {
    const auto& sc = sim.stagecoach;
    if (!sim.isPointVisible(sc.x, sc.y)) return;
    Mat4 m = Mat4::translation(sc.x, sim.getTerrainHeight(sc.x, sc.y), sc.y) * Mat4::rotY(-sc.angle);
    pushPart(m, meshBox_, {1.3f,0.85f,0.8f}, {0,0.72f,0}, {0,0,0}, {0.62f,0.19f,0.13f});
    pushPart(m, meshBox_, {1.36f,0.14f,0.86f}, {0,1.2f,0}, {0,0,0}, {0.93f,0.89f,0.80f});
    for (float wx : {-0.48f, 0.48f}) for (float wz : {-0.44f, 0.44f})
        pushPart(m, meshCyl_, {0.28f,0.08f,0.28f}, {wx,0.28f,wz}, {PI*0.5f,0,0}, {0.3f,0.18f,0.1f});
    pushPart(m, meshBox_, {0.85f,0.45f,0.34f}, {1.35f,0.58f,0}, {0,0,0}, {0.44f,0.25f,0.13f});
    pushPart(m, meshBox_, {0.32f,0.42f,0.22f}, {1.75f,0.85f,0}, {0,0,0}, {0.44f,0.25f,0.13f});
}

void Renderer3D::collectScene(const Simulation& sim) {
    opaqueCalls_.clear();
    transCalls_.clear();

    // Terrain
    {
        DrawCall dc{};
        dc.mesh = &meshTerrain_;
        dc.model = Mat4::identity();
        dc.color = {1, 1, 1, 1};
        dc.tex = texTerrain_;
        dc.spec = 0.04f; dc.shininess = 12.0f;
        dc.castShadow = false;
        dc.applyFog = true;
        opaqueCalls_.push_back(dc);
    }

    // Trade Sockets
    for (const auto& s : sim.tradeSockets) {
        if (s.buildingId >= 0 || !sim.isPointExplored(s.x, s.y)) continue;
        Mat4 m = Mat4::translation(s.x, sim.getTerrainHeight(s.x, s.y), s.y);
        pushPart(m, meshRing_, {1.45f,1,1.45f}, {0,0.07f,0}, {0,0,0}, {0.98f,0.84f,0.38f}, 0, 0, 8, 0.7f, false, 0.85f);
        pushPart(m, meshCyl_, {0.08f,0.9f,0.08f}, {-0.9f,0.45f,0}, {0,0,0}, {1,1,1}, texWood_);
        pushPart(m, meshCyl_, {0.08f,0.9f,0.08f}, { 0.9f,0.45f,0}, {0,0,0}, {1,1,1}, texWood_);
    }

    // Treasures
    for (const auto& tr : sim.treasures) {
        if (tr.claimed || !sim.isPointExplored(tr.x, tr.y)) continue;
        Mat4 m = Mat4::translation(tr.x, sim.getTerrainHeight(tr.x, tr.y), tr.y);
        pushPart(m, meshBox_, {0.72f,0.45f,0.48f}, {0,0.24f,0}, {0,0,0}, {0.34f,0.21f,0.11f});
        pushPart(m, meshBox_, {0.76f,0.09f,0.52f}, {0,0.46f,0}, {0,0,0}, {0.95f,0.78f,0.25f}, 0, 0.9f, 56);
        pushPart(m, meshRing_, {0.85f,1,0.85f}, {0,0.07f,0}, {0,sim.time*1.4f,0}, {1.0f,0.88f,0.38f}, 0, 0, 8, 0.7f, false, 0.85f);
    }

    for (const auto& r : sim.resources) collectResource(sim, r);
    collectStagecoach(sim);
    for (const auto& b : sim.buildings) collectBuilding(sim, b);
    for (const auto& u : sim.units) collectUnit(sim, u);

    // Craters
    for (const auto& cr : sim.craters) {
        Mat4 m = Mat4::translation(cr.x, sim.getTerrainHeight(cr.x, cr.y) + 0.05f, cr.y);
        pushPart(m, meshDisk_, {cr.r,1,cr.r}, {0,0,0}, {0,0,0}, {0.12f,0.09f,0.07f}, 0, 0, 8, 0, false, 0.65f);
    }

    // Ground command pulses
    for (const auto& cp : sim.commandPulses) {
        float prog = 1.0f - cp.life / cp.maxLife;
        float sc = 0.35f + prog * 1.15f;
        Mat4 m = Mat4::translation(cp.x, sim.getTerrainHeight(cp.x, cp.y) + 0.10f, cp.y);
        pushPart(m, meshRing_, {sc,1,sc}, {0,0,0}, {0,0,0}, cp.color, 0, 0, 8, 0.8f, false, 1.0f - prog);
    }

    // Projectiles
    for (const auto& pr : sim.projectiles) {
        float h = sim.getTerrainHeight(pr.x, pr.y) + pr.z;
        Mat4 m = Mat4::translation(pr.x, h, pr.y);
        if (pr.isCannon) {
            pushPart(m, meshSphere_, {0.16f,0.16f,0.16f}, {0,0,0}, {0,0,0}, {0.16f,0.17f,0.20f}, 0, 0.7f, 40);
        } else {
            float yaw = std::atan2(pr.targetX - pr.startX, pr.targetY - pr.startY);
            float len = pr.isCrackshot ? 1.15f : 0.65f;
            pushPart(m, meshBox_, {0.06f,0.06f,len}, {0,0,0}, {0,yaw,0}, {1.0f,0.92f,0.52f}, 0, 0, 8, 2.0f, false);
        }
    }

    // Volumetric 3D Particles (billowing white gunsmoke, fireballs, tumbling debris!)
    for (const auto& pt : sim.particles) {
        float ratio = clampf(pt.life / pt.maxLife, 0.05f, 1.0f);
        float h = sim.getTerrainHeight(pt.x, pt.y) + pt.z;
        Mat4 m = Mat4::translation(pt.x, h, pt.y);
        if (pt.kind == ParticleKind::SmokeWhite) {
            float sc = pt.size * (1.65f - ratio * 0.65f);
            pushPart(m, meshSphere_, {sc,sc,sc}, {0,0,0}, {0,0,0}, {0.92f,0.90f,0.86f}, 0, 0, 8, 0.1f, false, 0.42f * ratio);
        } else if (pt.kind == ParticleKind::SmokeDark) {
            float sc = pt.size * (1.5f - ratio * 0.5f);
            pushPart(m, meshSphere_, {sc,sc,sc}, {0,0,0}, {0,0,0}, {0.22f,0.19f,0.17f}, 0, 0, 8, 0, false, 0.52f * ratio);
        } else if (pt.kind == ParticleKind::Fire) {
            float sc = pt.size * ratio;
            pushPart(m, meshSphere_, {sc,sc,sc}, {0,0,0}, {0,0,0}, {1.0f,0.55f,0.15f}, 0, 0, 8, 2.0f, false, 0.9f * ratio);
        } else if (pt.kind == ParticleKind::Debris) {
            pushPart(m, meshBox_, {0.22f,0.09f,0.28f}, {0,0,0}, {pt.life*7,pt.life*5,pt.life*4}, {0.48f,0.32f,0.18f});
        } else {
            pushPart(m, meshSphere_, {0.14f*ratio,0.14f*ratio,0.14f*ratio}, {0,0,0}, {0,0,0}, {1.0f,0.92f,0.48f}, 0, 0, 8, 2.0f, false, ratio);
        }
    }

    // 3D Building Placement Ghost
    if (buildMode) {
        const BuildingDef& def = BUILDING_DEFS[(int)buildType];
        float gx = buildGhostCheck.snapX, gy = buildGhostCheck.snapY;
        Mat4 m = Mat4::translation(gx, sim.getTerrainHeight(gx, gy) + 0.72f, gy);
        Vec3 col = buildGhostCheck.ok ? Vec3{0.35f,0.90f,0.48f} : Vec3{0.96f,0.28f,0.24f};
        pushPart(m, meshBox_, {def.size*1.4f,1.4f,def.size*1.4f}, {0,0,0}, {0,0,0}, col, 0, 0, 8, 0.4f, false, 0.45f);
    }
}

void Renderer3D::renderPass3D(const Simulation& sim) {
    // Upload live Fog of War R8 texture
    uint8_t fogBytes[MAP_W * MAP_H];
    for (int i = 0; i < MAP_W * MAP_H; ++i) {
        fogBytes[i] = sim.fog[i] == 2 ? 255 : (sim.fog[i] == 1 ? 128 : 0);
    }
    glBindTexture(GL_TEXTURE_2D, texFog_);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, MAP_W, MAP_H, GL_RED, GL_UNSIGNED_BYTE, fogBytes);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 4);

    // PASS 1: 2048x2048 Directional Sun Shadow Depth Map
    gl::BindFramebuffer(GL_FRAMEBUFFER, shadowFbo_);
    glViewport(0, 0, SHADOW_RES, SHADOW_RES);
    glClear(GL_DEPTH_BUFFER_BIT);
    glEnable(GL_DEPTH_TEST);
    glDepthMask(GL_TRUE);
    gl::UseProgram(shadowProg_);
    GLint shLvp = gl::GetUniformLocation(shadowProg_, "uLightVP");
    GLint shMod = gl::GetUniformLocation(shadowProg_, "uModel");
    gl::UniformMatrix4fv(shLvp, 1, GL_FALSE, lightVpMat.m);
    for (const auto& dc : opaqueCalls_) {
        if (!dc.castShadow) continue;
        gl::UniformMatrix4fv(shMod, 1, GL_FALSE, dc.model.m);
        gl::BindVertexArray(dc.mesh->vao);
        glDrawElements(GL_TRIANGLES, dc.mesh->indexCount, GL_UNSIGNED_INT, nullptr);
    }
    gl::BindFramebuffer(GL_FRAMEBUFFER, 0);

    // PASS 2: Main 3D Lit Scene Render
    glViewport(0, 0, viewW, viewH);
    glClearColor(0.36f, 0.50f, 0.62f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    Vec3 camPos{camX - std::cos(camYaw) * std::cos(camPitch) * (26.5f / zoom),
                sim.getTerrainHeight(camX, camY) + std::sin(camPitch) * (26.5f / zoom),
                camY + std::sin(camYaw) * std::cos(camPitch) * (26.5f / zoom)};
    Vec3 sunDir = normalize({-24.0f, 34.0f, 18.0f});

    gl::UseProgram(sceneProg_);
    gl::UniformMatrix4fv(gl::GetUniformLocation(sceneProg_, "uVP"), 1, GL_FALSE, vpMat.m);
    gl::UniformMatrix4fv(gl::GetUniformLocation(sceneProg_, "uLightVP"), 1, GL_FALSE, lightVpMat.m);
    gl::Uniform3f(gl::GetUniformLocation(sceneProg_, "uCamPos"), camPos.x, camPos.y, camPos.z);
    gl::Uniform3f(gl::GetUniformLocation(sceneProg_, "uSunDir"), sunDir.x, sunDir.y, sunDir.z);
    gl::Uniform1f(gl::GetUniformLocation(sceneProg_, "uMapSize"), (float)MAP_W);
    gl::Uniform1i(gl::GetUniformLocation(sceneProg_, "uTex"), 0);
    gl::Uniform1i(gl::GetUniformLocation(sceneProg_, "uShadowMap"), 1);
    gl::Uniform1i(gl::GetUniformLocation(sceneProg_, "uFogMap"), 2);

    gl::ActiveTexture(GL_TEXTURE1); glBindTexture(GL_TEXTURE_2D, shadowTex_);
    gl::ActiveTexture(GL_TEXTURE2); glBindTexture(GL_TEXTURE_2D, texFog_);
    gl::ActiveTexture(GL_TEXTURE0);

    GLint locMod = gl::GetUniformLocation(sceneProg_, "uModel");
    GLint locCol = gl::GetUniformLocation(sceneProg_, "uColor");
    GLint locSpc = gl::GetUniformLocation(sceneProg_, "uSpec");
    GLint locShn = gl::GetUniformLocation(sceneProg_, "uShininess");
    GLint locEmi = gl::GetUniformLocation(sceneProg_, "uEmissive");
    GLint locFog = gl::GetUniformLocation(sceneProg_, "uApplyFog");

    auto drawBatch = [&](const std::vector<DrawCall>& list) {
        for (const auto& dc : list) {
            glBindTexture(GL_TEXTURE_2D, dc.tex);
            gl::UniformMatrix4fv(locMod, 1, GL_FALSE, dc.model.m);
            gl::Uniform4f(locCol, dc.color.x, dc.color.y, dc.color.z, dc.color.w);
            gl::Uniform1f(locSpc, dc.spec);
            gl::Uniform1f(locShn, dc.shininess);
            gl::Uniform1f(locEmi, dc.emissive);
            gl::Uniform1f(locFog, dc.applyFog ? 1.0f : 0.0f);
            gl::BindVertexArray(dc.mesh->vao);
            glDrawElements(GL_TRIANGLES, dc.mesh->indexCount, GL_UNSIGNED_INT, nullptr);
        }
    };

    drawBatch(opaqueCalls_);

    // PASS 3: Animated Reflective 3D River Water Shader
    gl::UseProgram(waterProg_);
    gl::UniformMatrix4fv(gl::GetUniformLocation(waterProg_, "uVP"), 1, GL_FALSE, vpMat.m);
    gl::Uniform1f(gl::GetUniformLocation(waterProg_, "uTime"), sim.time);
    gl::Uniform3f(gl::GetUniformLocation(waterProg_, "uCamPos"), camPos.x, camPos.y, camPos.z);
    gl::Uniform3f(gl::GetUniformLocation(waterProg_, "uSunDir"), sunDir.x, sunDir.y, sunDir.z);
    gl::Uniform1f(gl::GetUniformLocation(waterProg_, "uMapSize"), (float)MAP_W);
    gl::Uniform1i(gl::GetUniformLocation(waterProg_, "uFogMap"), 2);
    gl::ActiveTexture(GL_TEXTURE2); glBindTexture(GL_TEXTURE_2D, texFog_);
    gl::BindVertexArray(meshWater_.vao);
    glDrawElements(GL_TRIANGLES, meshWater_.indexCount, GL_UNSIGNED_INT, nullptr);

    // PASS 4: Translucent Volumetric Gunsmoke, Selection Rings, Ghost & Explosions
    gl::UseProgram(sceneProg_);
    gl::ActiveTexture(GL_TEXTURE0);
    glDepthMask(GL_FALSE);
    drawBatch(transCalls_);
    glDepthMask(GL_TRUE);
    gl::BindVertexArray(0);
}

std::vector<uint8_t> Renderer3D::readPixelsRGB() const {
    std::vector<uint8_t> raw(viewW * viewH * 3);
    glPixelStorei(GL_PACK_ALIGNMENT, 1);
    glReadPixels(0, 0, viewW, viewH, GL_RGB, GL_UNSIGNED_BYTE, raw.data());
    // Flip vertically (OpenGL origin bottom-left -> image top-left)
    std::vector<uint8_t> out(viewW * viewH * 3);
    for (int y = 0; y < viewH; ++y) {
        std::memcpy(&out[y * viewW * 3], &raw[(viewH - 1 - y) * viewW * 3], viewW * 3);
    }
    return out;
}

} // namespace aoe
