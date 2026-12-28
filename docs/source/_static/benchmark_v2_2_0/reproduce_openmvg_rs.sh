#!/usr/bin/env bash
# ==============================================================================
# OpenMVG-rs-Global reproduction commands for the PoMVG v3.0.0 12-benchmark
# CPU comparison (335 runs, 175 scenes, 130,541 unique input views;
# 219 succeeded, 113 failed, 3 timed out at 21,600 s (6 h) per scene).
# Requires benchmark-prepared inputs; evaluation is performed separately.
#
# Provenance (audited reference build):
#   Version            : openmvg-sfm 0.1.0
#   Upstream commit    : fce50650acea4afac6673749aadd7fece0f4e814
#                        (source_clean=true, upstream_numerical_code_modified=false)
#   Reference CLI SHA  : fafcbc36c2fbab988d59a84aaa1f54c7c97e8f93b6acab0811b23fc33fd2c440
#   Cargo.lock SHA-256 : c2f69f82a625f9c55a6add2919452fefe10138524f5bf2d7cd9b2b177252accf
#   Wrapper SHA-256    : dbf3154ea63ba702a871b672a82bf625786db7532e5395615e14810fba3022c0
#   Core pipeline flags:
#     --engine global --detector alp --matcher hnsw --density high
#     --max-dimension 1600 --seed 0 --colmap --no-progress
#
# Dataset input prep (identical prepared views fed across benchmarks):
#   - 1DSfM: sorted raw Flickr images with original EXIF metadata.
#   - ETH3D / Strecha: sorted GT-matched filenames (original names retained).
#   - Lund: data.mat-matched views with valid projection decomposition, staged
#     flat as {vid:06d}_{name}.
#   - Preprocessed flat dirs: KITTI stereo merged as {idx:06d}_cam{2,3}.png;
#     EuRoC active cam0 interval (>=0.05 m/s trimmed, <=180 radtan-undistorted
#     views as {vid:06d}.png); Oxford Spires cam0 (<=150 fisheye-undistorted
#     1024x768, f=512 as {vid:06d}.jpg); NRGBD (<=150 views); TUM Dynamic /
#     Bonn RGB-D (uniformly sampled undistorted PINHOLE); Mip-NeRF 360
#     (images_4 outdoor / images_2 indoor, intrinsics scaled to actual size).
#
# Modes (--mode):
#   calib    : Pass --project <project.json> OR --calib-json <calib.json>
#              (schema: {cameras: {cid: [w,h,fx,fy,cx,cy]}, image_to_cid: {name: cid}}).
#              Restricts strictly to image_to_cid keys (intersected with
#              --image-list if given), groups by (width, height, int(cid)) sorted
#              numerically, camera_model=pinhole_single, focal_px=0.5*(fx+fy),
#              self_calibrate=true.
#   blind    : Auto-generates project.json from --image-list (or sorted valid
#              images in --images) grouped by (width, height),
#              camera_model=pinhole_radial1, focal_px=1.2*max(W,H),
#              focal_is_guess=true, self_calibrate=true (override with --project).
#   onedsfm  : Omit --project and pass --camera-model pinhole-radial1
#              --self-calibrate true directly on raw images (stages symlinks
#              when --image-list is supplied).
#
# Hardware / OS & timeout note:
#   Apple M3 Ultra (24P+8E), macOS arm64, Pure CPU, RAYON_NUM_THREADS=24,
#   OMP_NUM_THREADS=24, OMP_DYNAMIC=FALSE, QOS_CLASS_USER_INITIATED scheduling
#   preference, inner BLAS capped to 1.
#   Historical sweep ran 3,600 s per scene, then reran the 17 timed-out runs
#   at 21,600 s (14 failed, 3 remained timed out at 21,600 s). Default
#   --timeout 21600 enforces a portable process-group limit directly.
#
# Example:
#   ./reproduce_openmvg_rs.sh --mode blind \
#     --images /path/to/prepared/eth3d_courtyard_images \
#     --out /tmp/openmvg_rs_courtyard_blind --dry-run
# ==============================================================================
set -euo pipefail

OPENMVG_BIN="${OPENMVG_BIN:-openmvg-sfm}"
THREADS="${THREADS:-24}"
TIMEOUT_S="${TIMEOUT_S:-21600}"
MODE="blind"
IMAGE_DIR=""
IMAGE_LIST=""
OUT_DIR=""
PROJECT_JSON=""
CALIB_JSON=""
DRY_RUN=0

usage() {
  awk 'NR==1{next} /^set -euo/{exit} {print}' "$0"
  exit "${1:-0}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --openmvg-bin) OPENMVG_BIN="$2"; shift 2 ;;
    --threads)     THREADS="$2"; shift 2 ;;
    --timeout)     TIMEOUT_S="$2"; shift 2 ;;
    --mode)        MODE="$2"; shift 2 ;;
    --images)      IMAGE_DIR="$2"; shift 2 ;;
    --image-list)  IMAGE_LIST="$2"; shift 2 ;;
    --out)         OUT_DIR="$2"; shift 2 ;;
    --project)     PROJECT_JSON="$2"; shift 2 ;;
    --calib-json)  CALIB_JSON="$2"; shift 2 ;;
    --dry-run)     DRY_RUN=1; shift ;;
    -h|--help)     usage 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

case "$MODE" in
  calib|blind|onedsfm) ;;
  *) echo "Invalid --mode '$MODE' (expected calib|blind|onedsfm)" >&2; exit 2 ;;
esac

if [[ -z "$IMAGE_DIR" || -z "$OUT_DIR" ]]; then
  echo "Both --images and --out are required." >&2
  exit 2
fi

TARGET_IMAGES="$IMAGE_DIR"
if [[ "$MODE" == "onedsfm" && -n "$IMAGE_LIST" ]]; then
  TARGET_IMAGES="${OUT_DIR}/staged_images"
  if [[ "$DRY_RUN" -eq 0 ]]; then
    mkdir -p "$OUT_DIR"
    python3 - "$IMAGE_DIR" "$IMAGE_LIST" "$TARGET_IMAGES" <<'PY'
import os, shutil, sys
from pathlib import Path
img_dir, list_p, stage_dir = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
if not list_p.is_file():
    raise SystemExit(f"Image list not found: {list_p}")
names = [Path(ln.strip()).name for ln in list_p.read_text(encoding="utf-8").splitlines() if ln.strip() and not ln.strip().startswith("#")]
if not names:
    raise SystemExit(f"Image list is empty: {list_p}")
if len(set(names)) != len(names):
    raise SystemExit(f"Duplicate basenames in image list: {list_p}")
shutil.rmtree(stage_dir, ignore_errors=True)
stage_dir.mkdir(parents=True, exist_ok=True)
for nm in names:
    src = img_dir / nm
    if not src.is_file():
        raise SystemExit(f"Missing image from --image-list: {src}")
    os.symlink(src.resolve(), stage_dir / nm)
PY
  fi
fi

CMD=(
  "$OPENMVG_BIN" "$TARGET_IMAGES"
  --engine global
  --detector alp
  --matcher hnsw
  --density high
  --max-dimension 1600
  --seed 0
  --colmap
  --no-progress
  --output "$OUT_DIR"
)

if [[ "$MODE" == "onedsfm" ]]; then
  CMD+=(--camera-model pinhole-radial1 --self-calibrate true)
else
  if [[ -z "$PROJECT_JSON" ]]; then
    PROJECT_JSON="${OUT_DIR}/project.json"
    if [[ "$DRY_RUN" -eq 0 ]]; then
      mkdir -p "$OUT_DIR"
      python3 - "$MODE" "$IMAGE_DIR" "$PROJECT_JSON" "${CALIB_JSON:-}" "${IMAGE_LIST:-}" <<'PY'
import json
from pathlib import Path
import sys
from PIL import Image

mode, img_dir_s, proj_s, calib_s, list_s = sys.argv[1:6]
img_dir = Path(img_dir_s)
exts = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}
list_names = None
if list_s:
    lp = Path(list_s)
    if not lp.is_file():
        raise SystemExit(f"Image list not found: {lp}")
    raw_names = [Path(ln.strip()).name for ln in lp.read_text(encoding="utf-8").splitlines() if ln.strip() and not ln.strip().startswith("#")]
    if not raw_names:
        raise SystemExit(f"Image list is empty: {lp}")
    if len(set(raw_names)) != len(raw_names):
        raise SystemExit(f"Duplicate basenames in image list: {lp}")
    list_names = sorted(raw_names)

def _cid_sort_key(cid_str: str):
    try:
        return (0, int(cid_str), "")
    except ValueError:
        return (1, 0, cid_str)

groups_map = {}
if mode == "calib":
    if not calib_s or not Path(calib_s).is_file():
        raise SystemExit("Mode 'calib' requires --project <project.json> or --calib-json <calib.json>.")
    cfg = json.loads(Path(calib_s).read_text(encoding="utf-8"))
    cams, img_map = cfg["cameras"], cfg["image_to_cid"]
    if list_names is not None:
        missing_c = [nm for nm in list_names if nm not in img_map]
        if missing_c:
            raise SystemExit(f"Missing calibration entry for --image-list image(s): {missing_c[:5]}")
        selected = list_names
    else:
        selected = sorted(img_map.keys())
    if not selected:
        raise SystemExit("No calibrated images selected.")
    for nm in selected:
        p = img_dir / nm
        if not p.is_file():
            raise SystemExit(f"Missing image referenced by calibration/list: {p}")
        cid = str(img_map[nm])
        if cid not in cams:
            raise SystemExit(f"Missing camera_id {cid!r} in calib.json cameras")
        _, _, fx, fy, _, _ = cams[cid]
        with Image.open(p) as im:
            w, h = int(im.size[0]), int(im.size[1])
        key = (w, h, _cid_sort_key(cid))
        groups_map.setdefault(key, ("pinhole_single", round(0.5 * (float(fx) + float(fy)), 4), False, []))[3].append(nm)
else:
    if list_names is not None:
        photos = []
        for nm in list_names:
            p = img_dir / nm
            if not p.is_file():
                raise SystemExit(f"Missing image from --image-list: {p}")
            photos.append(p)
    else:
        photos = sorted(
            p for p in img_dir.iterdir()
            if p.is_file() and not p.name.startswith("._") and p.suffix.lower() in exts
        )
    if not photos:
        raise SystemExit(f"No images found in {img_dir}")
    for p in photos:
        with Image.open(p) as im:
            w, h = int(im.size[0]), int(im.size[1])
        key = (w, h)
        groups_map.setdefault(key, ("pinhole_radial1", round(1.2 * float(max(w, h)), 4), True, []))[3].append(p.name)

groups = []
for _, (model, focal, is_guess, names) in sorted(groups_map.items()):
    entry = {"camera_model": model, "focal_px": focal, "images": sorted(names)}
    if is_guess:
        entry["focal_is_guess"] = True
    groups.append(entry)

Path(proj_s).write_text(json.dumps({"schema_version": 1, "self_calibrate": True, "groups": groups}, indent=2) + "\n", encoding="utf-8")
PY
    elif [[ "$MODE" == "calib" && -z "$CALIB_JSON" ]]; then
      echo "# [note] dry-run calib without --project/--calib-json; pass --calib-json <calib.json> or --project <project.json> to execute"
    fi
  fi
  CMD+=(--project "$PROJECT_JSON")
fi

export RAYON_NUM_THREADS="$THREADS"
export OMP_NUM_THREADS="$THREADS"
export OMP_DYNAMIC="FALSE"
export POSDK_NUM_THREADS="$THREADS"
export CERES_NUM_THREADS="$THREADS"
export TBB_NUM_THREADS="$THREADS"
export OPENBLAS_NUM_THREADS=1
export VECLIB_MAXIMUM_THREADS=1
export MKL_NUM_THREADS=1

printf '[openmvg-rs] mode=%s threads=%s timeout=%ss\n' "$MODE" "$THREADS" "$TIMEOUT_S"
printf '[openmvg-rs] cmd:'
printf ' %q' "${CMD[@]}"
printf '\n'

if [[ "$DRY_RUN" -eq 1 ]]; then
  exit 0
fi

mkdir -p "$OUT_DIR"
exec python3 - "$TIMEOUT_S" "${CMD[@]}" <<'PY'
import os, signal, subprocess, sys, time
timeout_s = float(sys.argv[1])
cmd = sys.argv[2:]
t0 = time.monotonic()
proc = subprocess.Popen(cmd, start_new_session=True)
try:
    rc = proc.wait(timeout=timeout_s if timeout_s > 0 else None)
    raise SystemExit(rc)
except subprocess.TimeoutExpired:
    try:
        os.killpg(proc.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        proc.wait(timeout=10)
    sys.stderr.write(f"[TIMEOUT] killed process group {proc.pid} after {time.monotonic()-t0:.1f}s (limit={timeout_s:.0f}s)\n")
    raise SystemExit(124)
PY
