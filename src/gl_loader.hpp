#pragma once
// ============================================================================
// AGE OF EMPIRES III: REMASTERED NATIVE 3D DEMO — Dynamic OpenGL 3.3 Loader
// Zero external dependencies (loads GL 2.0/3.3 shaders, VBO/VAO, FBO via WGL/SDL)
// ============================================================================
#include <cstdint>
#include <cstddef>

#ifdef _WIN32
  #ifndef WIN32_LEAN_AND_MEAN
    #define WIN32_LEAN_AND_MEAN
  #endif
  #include <windows.h>
  #include <GL/gl.h>
  #define AOE_APIENTRY APIENTRY
#else
  #include <GL/gl.h>
  #include <SDL2/SDL.h>
  #define AOE_APIENTRY
#endif

// Core OpenGL 2.0 / 3.3 constants that Win32 <GL/gl.h> (GL 1.1) omits
#ifndef GL_ARRAY_BUFFER
  #define GL_ARRAY_BUFFER                   0x8892
  #define GL_ELEMENT_ARRAY_BUFFER           0x8893
  #define GL_STATIC_DRAW                    0x88E4
  #define GL_DYNAMIC_DRAW                   0x88E8
  #define GL_FRAGMENT_SHADER                0x8B30
  #define GL_VERTEX_SHADER                  0x8B31
  #define GL_COMPILE_STATUS                 0x8B81
  #define GL_LINK_STATUS                    0x8B82
  #define GL_INFO_LOG_LENGTH                0x8B84
  #define GL_TEXTURE0                       0x84C0
  #define GL_TEXTURE1                       0x84C1
  #define GL_TEXTURE2                       0x84C2
  #define GL_TEXTURE3                       0x84C3
  #define GL_CLAMP_TO_EDGE                  0x812F
  #define GL_CLAMP_TO_BORDER                0x812D
  #define GL_FRAMEBUFFER                    0x8D40
  #define GL_DEPTH_ATTACHMENT               0x8D00
  #define GL_FRAMEBUFFER_COMPLETE           0x8CD5
  #define GL_DEPTH_COMPONENT24              0x81A6
  #define GL_MULTISAMPLE                    0x809D
  #define GL_R8                             0x8229
  #define GL_RED                            0x1903
  #define GL_SRGB8_ALPHA8                   0x8C43
  #define GL_FRAMEBUFFER_SRGB               0x8DB9
  #define GL_SHADING_LANGUAGE_VERSION       0x8B8C
#endif

#ifndef GL_CLAMP_TO_BORDER
  #define GL_CLAMP_TO_BORDER                0x812D
#endif
#ifndef GL_DEPTH_COMPONENT24
  #define GL_DEPTH_COMPONENT24              0x81A6
#endif
#ifndef GL_R8
  #define GL_R8                             0x8229
#endif

typedef char GLchar_t;
typedef ptrdiff_t GLsizeiptr_t;
typedef ptrdiff_t GLintptr_t;

// Function pointer typedefs
typedef void (AOE_APIENTRY *PFN_glGenBuffers)(GLsizei, GLuint*);
typedef void (AOE_APIENTRY *PFN_glDeleteBuffers)(GLsizei, const GLuint*);
typedef void (AOE_APIENTRY *PFN_glBindBuffer)(GLenum, GLuint);
typedef void (AOE_APIENTRY *PFN_glBufferData)(GLenum, GLsizeiptr_t, const void*, GLenum);
typedef void (AOE_APIENTRY *PFN_glBufferSubData)(GLenum, GLintptr_t, GLsizeiptr_t, const void*);

typedef void (AOE_APIENTRY *PFN_glGenVertexArrays)(GLsizei, GLuint*);
typedef void (AOE_APIENTRY *PFN_glDeleteVertexArrays)(GLsizei, const GLuint*);
typedef void (AOE_APIENTRY *PFN_glBindVertexArray)(GLuint);
typedef void (AOE_APIENTRY *PFN_glEnableVertexAttribArray)(GLuint);
typedef void (AOE_APIENTRY *PFN_glDisableVertexAttribArray)(GLuint);
typedef void (AOE_APIENTRY *PFN_glVertexAttribPointer)(GLuint, GLint, GLenum, GLboolean, GLsizei, const void*);

typedef GLuint (AOE_APIENTRY *PFN_glCreateShader)(GLenum);
typedef void (AOE_APIENTRY *PFN_glShaderSource)(GLuint, GLsizei, const GLchar_t* const*, const GLint*);
typedef void (AOE_APIENTRY *PFN_glCompileShader)(GLuint);
typedef void (AOE_APIENTRY *PFN_glGetShaderiv)(GLuint, GLenum, GLint*);
typedef void (AOE_APIENTRY *PFN_glGetShaderInfoLog)(GLuint, GLsizei, GLsizei*, GLchar_t*);
typedef void (AOE_APIENTRY *PFN_glDeleteShader)(GLuint);

typedef GLuint (AOE_APIENTRY *PFN_glCreateProgram)(void);
typedef void (AOE_APIENTRY *PFN_glAttachShader)(GLuint, GLuint);
typedef void (AOE_APIENTRY *PFN_glLinkProgram)(GLuint);
typedef void (AOE_APIENTRY *PFN_glGetProgramiv)(GLuint, GLenum, GLint*);
typedef void (AOE_APIENTRY *PFN_glGetProgramInfoLog)(GLuint, GLsizei, GLsizei*, GLchar_t*);
typedef void (AOE_APIENTRY *PFN_glUseProgram)(GLuint);
typedef void (AOE_APIENTRY *PFN_glDeleteProgram)(GLuint);

typedef GLint (AOE_APIENTRY *PFN_glGetUniformLocation)(GLuint, const GLchar_t*);
typedef void (AOE_APIENTRY *PFN_glUniform1i)(GLint, GLint);
typedef void (AOE_APIENTRY *PFN_glUniform1f)(GLint, GLfloat);
typedef void (AOE_APIENTRY *PFN_glUniform2f)(GLint, GLfloat, GLfloat);
typedef void (AOE_APIENTRY *PFN_glUniform3f)(GLint, GLfloat, GLfloat, GLfloat);
typedef void (AOE_APIENTRY *PFN_glUniform4f)(GLint, GLfloat, GLfloat, GLfloat, GLfloat);
typedef void (AOE_APIENTRY *PFN_glUniformMatrix4fv)(GLint, GLsizei, GLboolean, const GLfloat*);

typedef void (AOE_APIENTRY *PFN_glActiveTexture)(GLenum);
typedef void (AOE_APIENTRY *PFN_glGenerateMipmap)(GLenum);

typedef void (AOE_APIENTRY *PFN_glGenFramebuffers)(GLsizei, GLuint*);
typedef void (AOE_APIENTRY *PFN_glDeleteFramebuffers)(GLsizei, const GLuint*);
typedef void (AOE_APIENTRY *PFN_glBindFramebuffer)(GLenum, GLuint);
typedef void (AOE_APIENTRY *PFN_glFramebufferTexture2D)(GLenum, GLenum, GLenum, GLuint, GLint);
typedef GLenum (AOE_APIENTRY *PFN_glCheckFramebufferStatus)(GLenum);

namespace gl {

inline PFN_glGenBuffers                GenBuffers = nullptr;
inline PFN_glDeleteBuffers             DeleteBuffers = nullptr;
inline PFN_glBindBuffer                BindBuffer = nullptr;
inline PFN_glBufferData                BufferData = nullptr;
inline PFN_glBufferSubData             BufferSubData = nullptr;

inline PFN_glGenVertexArrays           GenVertexArrays = nullptr;
inline PFN_glDeleteVertexArrays        DeleteVertexArrays = nullptr;
inline PFN_glBindVertexArray           BindVertexArray = nullptr;
inline PFN_glEnableVertexAttribArray   EnableVertexAttribArray = nullptr;
inline PFN_glDisableVertexAttribArray  DisableVertexAttribArray = nullptr;
inline PFN_glVertexAttribPointer       VertexAttribPointer = nullptr;

inline PFN_glCreateShader              CreateShader = nullptr;
inline PFN_glShaderSource              ShaderSource = nullptr;
inline PFN_glCompileShader             CompileShader = nullptr;
inline PFN_glGetShaderiv               GetShaderiv = nullptr;
inline PFN_glGetShaderInfoLog          GetShaderInfoLog = nullptr;
inline PFN_glDeleteShader              DeleteShader = nullptr;

inline PFN_glCreateProgram             CreateProgram = nullptr;
inline PFN_glAttachShader              AttachShader = nullptr;
inline PFN_glLinkProgram               LinkProgram = nullptr;
inline PFN_glGetProgramiv              GetProgramiv = nullptr;
inline PFN_glGetProgramInfoLog         GetProgramInfoLog = nullptr;
inline PFN_glUseProgram                UseProgram = nullptr;
inline PFN_glDeleteProgram             DeleteProgram = nullptr;

inline PFN_glGetUniformLocation        GetUniformLocation = nullptr;
inline PFN_glUniform1i                 Uniform1i = nullptr;
inline PFN_glUniform1f                 Uniform1f = nullptr;
inline PFN_glUniform2f                 Uniform2f = nullptr;
inline PFN_glUniform3f                 Uniform3f = nullptr;
inline PFN_glUniform4f                 Uniform4f = nullptr;
inline PFN_glUniformMatrix4fv          UniformMatrix4fv = nullptr;

inline PFN_glActiveTexture             ActiveTexture = nullptr;
inline PFN_glGenerateMipmap            GenerateMipmap = nullptr;

inline PFN_glGenFramebuffers           GenFramebuffers = nullptr;
inline PFN_glDeleteFramebuffers        DeleteFramebuffers = nullptr;
inline PFN_glBindFramebuffer           BindFramebuffer = nullptr;
inline PFN_glFramebufferTexture2D      FramebufferTexture2D = nullptr;
inline PFN_glCheckFramebufferStatus    CheckFramebufferStatus = nullptr;

inline void* loadProc(const char* name) {
#ifdef _WIN32
    void* p = reinterpret_cast<void*>(wglGetProcAddress(name));
    if (!p || p == reinterpret_cast<void*>(0x1) || p == reinterpret_cast<void*>(0x2) ||
        p == reinterpret_cast<void*>(0x3) || p == reinterpret_cast<void*>(-1)) {
        static HMODULE mod = LoadLibraryA("opengl32.dll");
        if (mod) p = reinterpret_cast<void*>(GetProcAddress(mod, name));
    }
    return p;
#else
    return SDL_GL_GetProcAddress(name);
#endif
}

template <typename T>
inline bool loadFn(T& dst, const char* name) {
    dst = reinterpret_cast<T>(loadProc(name));
    return dst != nullptr;
}

inline bool loadAll() {
    bool ok = true;
    ok &= loadFn(GenBuffers, "glGenBuffers");
    ok &= loadFn(DeleteBuffers, "glDeleteBuffers");
    ok &= loadFn(BindBuffer, "glBindBuffer");
    ok &= loadFn(BufferData, "glBufferData");
    ok &= loadFn(BufferSubData, "glBufferSubData");

    ok &= loadFn(GenVertexArrays, "glGenVertexArrays");
    ok &= loadFn(DeleteVertexArrays, "glDeleteVertexArrays");
    ok &= loadFn(BindVertexArray, "glBindVertexArray");
    ok &= loadFn(EnableVertexAttribArray, "glEnableVertexAttribArray");
    ok &= loadFn(DisableVertexAttribArray, "glDisableVertexAttribArray");
    ok &= loadFn(VertexAttribPointer, "glVertexAttribPointer");

    ok &= loadFn(CreateShader, "glCreateShader");
    ok &= loadFn(ShaderSource, "glShaderSource");
    ok &= loadFn(CompileShader, "glCompileShader");
    ok &= loadFn(GetShaderiv, "glGetShaderiv");
    ok &= loadFn(GetShaderInfoLog, "glGetShaderInfoLog");
    ok &= loadFn(DeleteShader, "glDeleteShader");

    ok &= loadFn(CreateProgram, "glCreateProgram");
    ok &= loadFn(AttachShader, "glAttachShader");
    ok &= loadFn(LinkProgram, "glLinkProgram");
    ok &= loadFn(GetProgramiv, "glGetProgramiv");
    ok &= loadFn(GetProgramInfoLog, "glGetProgramInfoLog");
    ok &= loadFn(UseProgram, "glUseProgram");
    ok &= loadFn(DeleteProgram, "glDeleteProgram");

    ok &= loadFn(GetUniformLocation, "glGetUniformLocation");
    ok &= loadFn(Uniform1i, "glUniform1i");
    ok &= loadFn(Uniform1f, "glUniform1f");
    ok &= loadFn(Uniform2f, "glUniform2f");
    ok &= loadFn(Uniform3f, "glUniform3f");
    ok &= loadFn(Uniform4f, "glUniform4f");
    ok &= loadFn(UniformMatrix4fv, "glUniformMatrix4fv");

    ok &= loadFn(ActiveTexture, "glActiveTexture");
    loadFn(GenerateMipmap, "glGenerateMipmap");

    ok &= loadFn(GenFramebuffers, "glGenFramebuffers");
    ok &= loadFn(DeleteFramebuffers, "glDeleteFramebuffers");
    ok &= loadFn(BindFramebuffer, "glBindFramebuffer");
    ok &= loadFn(FramebufferTexture2D, "glFramebufferTexture2D");
    ok &= loadFn(CheckFramebufferStatus, "glCheckFramebufferStatus");
    return ok;
}

} // namespace gl
