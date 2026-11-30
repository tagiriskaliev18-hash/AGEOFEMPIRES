#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$ROOT/build"

# Ensure font atlas is baked
if [ ! -f "$ROOT/src/font_atlas.hpp" ]; then
  python3 "$ROOT/tools/bake_font.py"
fi

# Generate Windows .ico + .res if windres is available
RES_OBJ=""
if command -v x86_64-w64-mingw32-windres >/dev/null 2>&1; then
  mkdir -p "$ROOT/res"
  if [ ! -f "$ROOT/res/app.ico" ]; then
    python3 - "$ROOT/res/app.ico" << 'PYEOF'
import sys
from PIL import Image, ImageDraw
img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.ellipse([2, 2, 61, 61], fill=(32, 22, 14, 255), outline=(224, 178, 76, 255), width=4)
d.polygon([(32, 10), (50, 22), (46, 46), (32, 55), (18, 46), (14, 22)], fill=(182, 34, 38, 255), outline=(248, 218, 118, 255))
d.polygon([(32, 18), (36, 29), (47, 29), (38, 36), (41, 47), (32, 40), (23, 47), (26, 36), (17, 29), (28, 29)], fill=(248, 218, 118, 255))
img.save(sys.argv[1], format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
PYEOF
  fi
  cat > "$ROOT/res/app.rc" << 'RCEOF'
1 ICON "app.ico"
RCEOF
  x86_64-w64-mingw32-windres -I "$ROOT/res" "$ROOT/res/app.rc" -O coff -o "$ROOT/build/app_res.o"
  RES_OBJ="$ROOT/build/app_res.o"
fi

SRCS=(
  "$ROOT/src/sim.cpp"
  "$ROOT/src/renderer3d.cpp"
  "$ROOT/src/hud_render.cpp"
  "$ROOT/src/main.cpp"
)

echo "=== Building Windows 64-bit native executable (AGEOFEMPIRES_Demo.exe) ==="
x86_64-w64-mingw32-g++ -O2 -std=c++20 -Wall -Wextra -Wno-unused-parameter \
  -mwindows -static -static-libgcc -static-libstdc++ \
  "${SRCS[@]}" $RES_OBJ \
  -lopengl32 -lgdi32 -luser32 -lkernel32 -lwinmm \
  -o "$ROOT/AGEOFEMPIRES_Demo.exe"
x86_64-w64-mingw32-strip "$ROOT/AGEOFEMPIRES_Demo.exe"
ls -lh "$ROOT/AGEOFEMPIRES_Demo.exe"

echo "=== Building Linux native executable (build/AGEOFEMPIRES_Demo) ==="
g++ -O2 -std=c++20 -Wall -Wextra -Wno-unused-parameter \
  "${SRCS[@]}" \
  -lSDL2 -lGL -lpthread \
  -o "$ROOT/build/AGEOFEMPIRES_Demo"
ls -lh "$ROOT/build/AGEOFEMPIRES_Demo"
