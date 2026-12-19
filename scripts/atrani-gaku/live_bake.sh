#!/usr/bin/env bash
# Rebuild a whole live-3D asset set (live3d-plan.md): three projector frames, WebP, compressed geometry, binary ink,
# life.json (desktop), manifest.json.
#
#   scripts/atrani-gaku/live_bake.sh desktop|phone
#
# Pass-through env (all optional):
#   GK_SHADOW=1.25 GK_CONTRAST=1.2   shadow strength multiplier / final contrast slope (defaults 1.0 / 1.13)
#   GK_LIVE_HIDE=gk2_car,gk2_scoot   objects whose name starts with a prefix are left out of render and geometry
#   GK_SAMPLES=64                    render samples (default 64 desktop, 48 phone)
#   GK_LIVE_DRACO_BITS=14            Draco position quantisation
# Script env:
#   LIVE_FRAMES="C L R"              render only these frames (the others are taken from the build folder as they are)
#   LIVE_STAGES="render pack"        run only some stages (render = Blender frames, pack = WebP + manifest)
#   LIVE_ASSETS=dir                  output folder (default docs/redesign-nb/prototype/live3d/assets/<set> in the worktree)
#   LIVE_BUILD=dir                   working folder (default <repo>/build/atrani-gaku/live3d/<set>)
#   WEBP_Q=86                        WebP quality
# Run from anywhere. Blender is only ever opened read-only (the .blend is never saved).
set -euo pipefail
SET="${1:-}"
[[ "$SET" == desktop || "$SET" == phone ]] || { echo "usage: $0 desktop|phone" >&2; exit 2; }
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WT="$(cd "$HERE/../.." && pwd)"                       # the gaku worktree
ROOT="${LIVE_ROOT:-$(cd "$WT/.." && pwd)}"            # main checkout (holds blender/ and build/)
BLEND="$ROOT/blender/Atrani-gaku.blend"
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
MAGICK="${MAGICK:-/opt/homebrew/bin/magick}"
ASSETS="${LIVE_ASSETS:-$WT/docs/redesign-nb/prototype/live3d/assets/$SET}"
BUILD="${LIVE_BUILD:-$ROOT/build/atrani-gaku/live3d/$SET}"
STAGES="${LIVE_STAGES:-render pack}"
FRAMES="${LIVE_FRAMES:-C L R}"
Q="${WEBP_Q:-86}"
mkdir -p "$ASSETS" "$BUILD"

# per-set parameters: tag -> "width height az"
if [[ "$SET" == desktop ]]; then
  FOV=22; DX=0.66; DY=0.45; SAMPLES="${GK_SAMPLES:-64}"
  FR_C="4096 2048 0"; FR_L="3072 1536 -8"; FR_R="3072 1536 8"
  CULL=""; INKMIN="0"
else
  FOV=6.5; DX=0.55; DY=0.45; SAMPLES="${GK_SAMPLES:-48}"
  FR_C="1536 2732 0"; FR_L="1024 1820 -5"; FR_R="1024 1820 5"
  CULL="5,1.25,1.08"; INKMIN="1.5"      # span deg, step deg, NDC margin
fi

run_frame() {   # tag
  local tag="$1"; local spec="FR_$tag"; read -r w h az <<<"${!spec}"
  local out="$BUILD/$tag"; mkdir -p "$out"
  local -a extra=(GK_LIVE_TAG="$tag")
  if [[ "$tag" == C ]]; then
    extra+=(GK_LIVE_GEOM=1 GK_LIVE_GLB="$out/geom.glb" GK_LIVE_INKBIN="$out/ink.bin")
    [[ "$SET" == desktop ]] && extra+=(GK_LIVE_LIFE="$out/life.json")
    [[ -n "$CULL" ]] && extra+=(GK_LIVE_CULL="$CULL")
    extra+=(GK_LIVE_INKMIN="$INKMIN")
  fi
  local t0=$SECONDS
  ( cd "$ROOT" && env GK_VARIANT=CD GK_FULLBLEED=1 GK_HERO=live GK_NOINK=1 GK_SAMPLES="$SAMPLES" \
      GK_LIVE="$w,$h,$FOV,$DX,$DY,$az" GK_LIVE_EXPORT="$out" "${extra[@]}" \
      "$BLENDER" -b "$BLEND" --python "$HERE/style2.py" -- "$out" ) > "$BUILD/$tag.log" 2>&1 || { echo "frame $tag failed, see $BUILD/$tag.log" >&2; return 1; }
  [[ -f "$out/HERO.png" ]] || { echo "frame $tag: no HERO.png, see $BUILD/$tag.log" >&2; return 1; }
  echo "frame $tag ${w}x${h} az $az: $((SECONDS - t0)) s"
}

if [[ " $STAGES " == *" render "* ]]; then
  pids=()
  for t in $FRAMES; do run_frame "$t" & pids+=($!); done
  rc=0; for p in "${pids[@]}"; do wait "$p" || rc=1; done
  [[ $rc == 0 ]] || exit 1
fi

if [[ " $STAGES " == *" pack "* ]]; then
  for t in C L R; do
    "$MAGICK" "$BUILD/$t/HERO.png" -quality "$Q" -define webp:method=6 "$ASSETS/paint-$t.webp"
  done
  cp "$BUILD/C/geom.glb" "$ASSETS/geom.glb"
  cp "$BUILD/C/ink.bin" "$ASSETS/ink.bin"
  cp "$BUILD/C/geom.json" "$ASSETS/geom.json"
  [[ "$SET" == desktop && -f "$BUILD/C/life.json" ]] && cp "$BUILD/C/life.json" "$ASSETS/life.json"
  python3 -I - "$SET" "$BUILD" "$ASSETS" "$FOV" "$DX" "$DY" <<'PY'
import json, struct, sys, os
st, build, assets, fov, dx, dy = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6])
projs = []
cam = {}
for t in 'CLR':
    c = json.load(open(f'{build}/{t}/cam-{t}.json'))
    cam[t] = c
    projs.append({'tag': t, 'file': f'paint-{t}.webp', 'size': c['size'], 'fov_h_deg': c['fov_h_deg'], 'az_offset_deg': {'C': 0, 'L': None, 'R': None}[t],
                  'matrix_world': c['matrix_world'], 'near': 300, 'far': 6000})
# az offset relative to the centre frame (cam json 'az' is the camera azimuth)
for p in projs:
    p['az_offset_deg'] = round(cam[p['tag']]['az'] - cam['C']['az'], 3)
# glb: read the accessor data of the position accessor
g = open(f'{assets}/geom.glb', 'rb').read()
jl, jt = struct.unpack_from('<II', g, 12)
gj = json.loads(g[20:20 + jl])
prim = gj['meshes'][0]['primitives'][0]
pa = gj['accessors'][prim['attributes']['POSITION']]
ia = gj['accessors'][prim['indices']]
gi = json.load(open(f'{assets}/geom.json'))
ik = json.load(open(f'{build}/C/ink-C-info.json'))
pts = cam['C']['pts']
phone = st == 'phone'
man = {
    'set': st, 'version': 1, 'up': 'Z', 'units': 'metres', 'coordinates': 'Blender world coordinates, Z up (the glb is exported with export_yup=False: three.js reads the positions unchanged, so the scene is Z up and the cameras use matrix_world as given)',
    'projectors': projs,
    'geometry': {'file': 'geom.glb', 'format': 'glb-draco', 'up': 'Z', 'verts': pa['count'], 'tris': ia['count'] // 3,
                 'bbox_min': pa.get('min'), 'bbox_max': pa.get('max'), 'draco_position_bits': int(os.environ.get('GK_LIVE_DRACO_BITS', '14')),
                 'bytes': os.path.getsize(f'{assets}/geom.glb'), 'index': 'geom.json',
                 'note': 'merged positions-only mesh; triangle order is Draco order, geom.json ranges describe the raw bake order only; unculled raw tris/verts in geom.json' if not phone else
                         'merged positions-only mesh, culled to the union of the three phone frustums + margin'},
    'ink': {'file': 'ink.bin', 'format': 'ink-bin-v1', 'colors_linear': ik['colors_linear'], 'strokes': ik['strokes'], 'points': ik['points'], 'bytes': os.path.getsize(f'{assets}/ink.bin'),
            'layout': 'little endian: u32 nStrokes, u32 nPoints, u32 count[nStrokes], u8 material[nStrokes] padded to 4, f32 xyz[nPoints*3], f32 radius[nPoints], u8 opacity[nPoints] padded to 4 (opacity 0..255)'},
    'pivot': pts['dome_centre'], 'tower_top': pts['tower_top'], 'sun': cam['C']['sun'],
    'bake': {'shadow': float(os.environ.get('GK_SHADOW', '1.0')), 'contrast': float(os.environ.get('GK_CONTRAST', '1.13')), 'hide': os.environ.get('GK_LIVE_HIDE', ''),
             'samples': int(os.environ.get('GK_SAMPLES', '48' if phone else '64')), 'webp_quality': int(os.environ.get('WEBP_Q', '86'))},
}
if phone:
    man['view'] = {'fov_h_deg': 4.4, 'fx': 0.55, 'fy': 0.43, 'master_aspect': 0.5625}
    man['limits'] = {'az_deg': 5, 'zoom': [0.9, 1.4]}
else:
    man['view'] = {'fov_h_deg': 17.0, 'fx': 0.72, 'fy': 0.45, 'master_aspect': 2.3332118118847975}
    man['limits'] = {'az_deg': 8, 'zoom': [0.9, 1.5]}
    man['life'] = {'file': 'life.json'}
json.dump(man, open(f'{assets}/manifest.json', 'w'), indent=1)
tot = sum(os.path.getsize(f'{assets}/paint-{t}.webp') for t in 'CLR')
print(f'{st}: webp {tot/1e6:.2f} MB, geometry {man["geometry"]["bytes"]/1e6:.2f} MB ({man["geometry"]["tris"]} tris), ink {man["ink"]["bytes"]/1e6:.2f} MB')
PY
fi
