cmake_minimum_required(VERSION 3.16)
project(AGEOFEMPIRES_Demo LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(SOURCES
    src/sim.cpp
    src/renderer3d.cpp
    src/hud_render.cpp
    src/main.cpp
)

if(WIN32)
    add_executable(AGEOFEMPIRES_Demo WIN32 ${SOURCES})
    target_link_libraries(AGEOFEMPIRES_Demo PRIVATE opengl32 gdi32 user32 kernel32 winmm)
    if(MINGW)
        target_link_options(AGEOFEMPIRES_Demo PRIVATE -static -static-libgcc -static-libstdc++)
    endif()
else()
    find_package(OpenGL REQUIRED)
    find_package(SDL2 REQUIRED)
    add_executable(AGEOFEMPIRES_Demo ${SOURCES})
    target_link_libraries(AGEOFEMPIRES_Demo PRIVATE OpenGL::GL SDL2::SDL2 pthread)
endif()
