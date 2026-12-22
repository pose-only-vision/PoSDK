#!/usr/bin/env bash
# ==============================================================================
# COLMAP 4.2.1 Global (GLOMAP) reproduction commands for the PoMVG v3.0.0
# 12-benchmark CPU comparison (335 runs, 175 scenes, 130,541 unique input
# views; 331 succeeded, 4 failed in the archived benchmark).
# Requires benchmark-prepared inputs; evaluation is performed separately.
# Excludes the separate Shared Common SIFT (ETH3D 25) tab (COLMAP 4.3.0.dev0 · 5b7955be).
#
# Tested binary:
#   COLMAP 4.2.1 (Commit bd1fcf6 on 2026-09-29 without GPU support, std hash maps)
#   SHA-256: 312ebdeee97ea0e5f1fcda56661707be927fc86b64c605ef026ff24d529c0113
# Vocab tree (used for vocab_tree matching):
#   vocab_tree_faiss_flickr100K_words256K.bin
#
# Modes (--mode):
#   calib    : Inject GT PINHOLE intrinsics (model=1, prior_focal_length=1 on 4.2.1;
#              source=1 on main), re-run geometric_verifier, run global_mapper with
#              ba_refine_principal_point=0.
#   blind    : Group cameras by (width, height) as SIMPLE_RADIAL (model=2,
#              f=1.2*max(W,H), cx=W/2, cy=H/2, k=0, prior_focal_length=0 on 4.2.1;
#              source=2 on main), re-run geometric_verifier, run global_mapper with
#              ba_refine_principal_point=1.
#   onedsfm  : Keep COLMAP EXIF SIMPLE_RADIAL cameras (single_camera=0 permits
#              EXIF-based camera sharing; 29,875 observed database camera records
#              across 52,428 input views and 34,466 registered views in the 14
#              completed scenes), skip SQLite rewrite and separate
#              geometric_verifier, use vocab_tree matching (num_images=100), run
#              global_mapper with ba_refine_principal_point=1 (pass --refine-pp 0
#              to reproduce the Piazza_del_Popolo / Ellis_Island PP=0 sensitivity
#              check).
#
# Matcher selection (--matcher; default: auto):
#   auto       : Selects vocab_tree (num_images=100) for --mode onedsfm or
#                >500 input views, and exhaustive for <=500 views (matches the
#                full-12 suite runner). Pass exhaustive|vocab_tree explicitly
#                to override.
#   exhaustive : 140 scenes / 280 runs (<=497 views, incl. ETH3D & Strecha)
#   vocab_tree : 35 scenes / 55 runs (1DSfM 15 + Lund >500 views: 9 + KITTI 11)
#   All 11 published KITTI scenes (22 runs) use vocab_tree(100).
#   Historical KITTI-Seq results are excluded from this benchmark.
#
# Dataset input prep & evaluation (identical inputs fed to PoMVG & GLOMAP):
#   - 1DSfM: sorted raw images with original EXIF metadata.
#   - ETH3D / Strecha: sorted GT-matched filenames (original filenames retained).
#   - Lund: data.mat-matched views with valid projection decomposition, staged
#     flat as {vid:06d}_{src.name} using the benchmark loader.
#   - Preprocessed flat dirs: KITTI stereo merged as {idx:06d}_cam{2,3}.png;
#     EuRoC active cam0 interval trimmed between first and last >=0.05 m/s
#     samples, then subsampled to <=180 radtan-undistorted views; Oxford
#     Spires cam0 (<=150 views, undistorted 1024x768, f=512); NRGBD (<=150
#     views); TUM Dynamic / Bonn RGB-D (uniformly sampled, undistorted PINHOLE);
#     Mip-NeRF 360 (images_4 outdoor / images_2 indoor).
#   - Evaluation selects the largest submodel by registered images across
#     sparse/* (22 published runs produced multiple submodels; evaluation is
#     external to this script).
#
# Archive reproducibility notes:
#   - The archived runner shared one frontend database across paired Calib and
#     Blind runs; pass --base-db <path> to copy a completed frontend DB and skip
#     Stages 1-2.
#   - Non-KITTI archived geometric_verifier logs (298 runs) omitted top-level
#     --num_threads (COLMAP default -1, hardware concurrency). The 22 KITTI
#     vocab_tree(100) runs and this script's default pass explicit
#     --num_threads "$THREADS".
#   - Non-KITTI archived global_mapper logs (312 runs; Vienna_Cathedral aborted
#     during matching before global_mapper) passed --GlobalMapper.random_seed 0
#     only. COLMAP 4.2.1 defaults kDefaultPRNGSeed to 0
#     (src/colmap/math/random.cc), so passing --default_random_seed 0 alongside
#     --GlobalMapper.random_seed 0 matches the archived seed configuration
#     (multithreaded runs may still differ in PRNG consumption order).
#   - Pass --archive-non-kitti to omit verifier --num_threads and mapper
#     --default_random_seed 0, replaying the exact 298/312 non-KITTI CLI flags.
#
# Hardware / OS note:
#   On Apple Silicon (M3 Ultra, 24P+8E), runs were executed with a 24-thread
#   target and macOS QOS_CLASS_USER_INITIATED scheduling preference, with inner
#   BLAS capped to 1 thread.
#
# Example (inspect exact commands using a prepared dir or GT-filtered list):
#   ./reproduce_glomap_colmap421.sh --mode blind \
#     --images /path/to/prepared/eth3d_courtyard_images \
#     --out /tmp/colmap421_courtyard_blind --dry-run
# ==============================================================================
set -euo pipefail

COLMAP_BIN="${COLMAP_BIN:-colmap}"
VOCAB_TREE="${VOCAB_TREE:-/path/to/vocab_tree_faiss_flickr100K_words256K.bin}"
THREADS="${THREADS:-24}"
MODE="blind"
MATCHER="auto"
IMAGE_DIR=""
IMAGE_LIST=""
OUT_DIR=""
CALIB_JSON=""
REFINE_PP=""
BASE_DB=""
ARCHIVE_NON_KITTI=0
DRY_RUN=0

usage() {
  awk 'NR==1{next} /^set -euo/{exit} {print}' "$0"
  exit "${1:-0}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --colmap-bin) COLMAP_BIN="$2"; shift 2 ;;
    --vocab-tree) VOCAB_TREE="$2"; shift 2 ;;
    --threads)    THREADS="$2"; shift 2 ;;
    --mode)       MODE="$2"; shift 2 ;;
    --matcher)    MATCHER="$2"; shift 2 ;;
    --images)     IMAGE_DIR="$2"; shift 2 ;;
    --image-list) IMAGE_LIST="$2"; shift 2 ;;
    --out)        OUT_DIR="$2"; shift 2 ;;
    --calib-json) CALIB_JSON="$2"; shift 2 ;;
    --refine-pp)  REFINE_PP="$2"; shift 2 ;;
    --base-db)    BASE_DB="$2"; shift 2 ;;
    --archive-non-kitti) ARCHIVE_NON_KITTI=1; shift ;;
    --dry-run)    DRY_RUN=1; shift ;;
    -h|--help)    usage 0 ;;
    *)            echo "Unknown option: $1" >&2; usage 2 ;;
  esac
done

[[ -n "$IMAGE_DIR" && -n "$OUT_DIR" ]] || { echo "ERROR: --images and --out are required." >&2; usage 2; }
case "$MODE" in calib|blind|onedsfm) ;; *) echo "ERROR: --mode must be calib|blind|onedsfm" >&2; exit 2 ;; esac
case "$MATCHER" in auto|exhaustive|vocab_tree) ;; *) echo "ERROR: --matcher must be auto|exhaustive|vocab_tree" >&2; exit 2 ;; esac

if [[ -z "$REFINE_PP" ]]; then
  if [[ "$MODE" == "calib" ]]; then REFINE_PP=0; else REFINE_PP=1; fi
fi

N_VIEWS=""
if [[ "$MATCHER" == "auto" ]]; then
  if [[ "$MODE" == "onedsfm" ]]; then
    MATCHER="vocab_tree"
  else
    if [[ -n "$IMAGE_LIST" && -f "$IMAGE_LIST" ]]; then
      N_VIEWS="$(awk 'NF{c++} END{print c+0}' "$IMAGE_LIST")"
    elif [[ -d "$IMAGE_DIR" ]]; then
      N_VIEWS="$(python3 - "$IMAGE_DIR" <<'PY'
import sys
from pathlib import Path
exts = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}
d = Path(sys.argv[1])
print(sum(1 for p in d.iterdir() if p.is_file() and not p.name.startswith("._") and p.suffix.lower() in exts))
PY
)"
    else
      N_VIEWS=0
      echo "# [auto matcher] image dir not found (dry-run); defaulting to exhaustive (pass --matcher vocab_tree for >500 views)"
    fi
    if (( N_VIEWS > 500 )); then MATCHER="vocab_tree"; else MATCHER="exhaustive"; fi
  fi
  echo "# [auto matcher] mode=$MODE views=${N_VIEWS:-n/a} -> matcher=$MATCHER"
fi

if [[ "$DRY_RUN" -eq 0 ]]; then
  if [[ -n "$BASE_DB" ]]; then
    [[ -f "$BASE_DB" ]] || { echo "ERROR: --base-db not found: $BASE_DB" >&2; exit 2; }
  elif [[ "$MATCHER" == "vocab_tree" ]]; then
    [[ -f "$VOCAB_TREE" ]] || { echo "ERROR: vocab tree not found: $VOCAB_TREE (pass --vocab-tree or set VOCAB_TREE=...)" >&2; exit 2; }
  fi
  if [[ "$MODE" == "calib" ]]; then
    [[ -n "$CALIB_JSON" && -f "$CALIB_JSON" ]] || { echo "ERROR: --calib-json required for --mode calib (schema: {cameras: {cid: [w,h,fx,fy,cx,cy]}, image_to_cid: {name: cid}})" >&2; exit 2; }
  fi
fi

export OMP_NUM_THREADS="$THREADS"
export OMP_DYNAMIC="FALSE"
export CERES_NUM_THREADS="$THREADS"
export TBB_NUM_THREADS="$THREADS"
export OPENBLAS_NUM_THREADS="1"
export VECLIB_MAXIMUM_THREADS="1"
export MKL_NUM_THREADS="1"
export POSDK_NUM_THREADS="$THREADS"
export RAYON_NUM_THREADS="$THREADS"

DB_PATH="${OUT_DIR}/database.db"
SPARSE_DIR="${OUT_DIR}/sparse"

run_cmd() {
  printf '+'
  printf ' %q' "$@"
  printf '\n'
  if [[ "$DRY_RUN" -eq 0 ]]; then
    "$@"
  fi
}

if [[ "$DRY_RUN" -eq 0 ]]; then
  rm -rf "$SPARSE_DIR"
  mkdir -p "$OUT_DIR" "$SPARSE_DIR"
  rm -f "$DB_PATH"
  echo "# [provenance] colmap version: $("$COLMAP_BIN" --help 2>&1 | head -n 1 || true)"
  echo "# [provenance] colmap sha256 : $(python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$COLMAP_BIN" 2>/dev/null || echo unavailable)"
  if [[ -z "$BASE_DB" && -z "$IMAGE_LIST" ]]; then
    IMAGE_LIST="${OUT_DIR}/image_list.txt"
    python3 - "$IMAGE_DIR" "$IMAGE_LIST" <<'PY'
import sys
from pathlib import Path
exts = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}
img_dir, out_list = Path(sys.argv[1]), Path(sys.argv[2])
names = sorted(p.name for p in img_dir.iterdir() if p.is_file() and not p.name.startswith("._") and p.suffix.lower() in exts)
out_list.write_text("\n".join(names) + "\n", encoding="utf-8")
PY
  fi
else
  IMAGE_LIST="${IMAGE_LIST:-${OUT_DIR}/image_list.txt}"
fi

if [[ -n "$BASE_DB" ]]; then
  echo "# [shared frontend] copying --base-db $BASE_DB -> $DB_PATH (skipping Stages 1-2)"
  if [[ "$DRY_RUN" -eq 0 ]]; then
    cp "$BASE_DB" "$DB_PATH"
  fi
else
  # 1. Feature extraction (CPU SIFT, per-image SIMPLE_RADIAL initially)
  run_cmd "$COLMAP_BIN" feature_extractor \
    --database_path "$DB_PATH" \
    --image_path "$IMAGE_DIR" \
    --image_list_path "$IMAGE_LIST" \
    --ImageReader.camera_model SIMPLE_RADIAL \
    --ImageReader.single_camera 0 \
    --FeatureExtraction.use_gpu 0 \
    --FeatureExtraction.num_threads "$THREADS" \
    --default_random_seed 0

  # 2. Feature matching (CPU brute-force SIFT, relative pose enabled, seed=0)
  case "$MATCHER" in
    exhaustive)
      run_cmd "$COLMAP_BIN" exhaustive_matcher \
        --database_path "$DB_PATH" \
        --FeatureMatching.type SIFT_BRUTEFORCE \
        --FeatureMatching.use_gpu 0 \
        --FeatureMatching.num_threads "$THREADS" \
        --TwoViewGeometry.compute_relative_pose 1 \
        --TwoViewGeometry.random_seed 0 \
        --default_random_seed 0
      ;;
    vocab_tree)
      run_cmd "$COLMAP_BIN" vocab_tree_matcher \
        --database_path "$DB_PATH" \
        --FeatureMatching.type SIFT_BRUTEFORCE \
        --FeatureMatching.use_gpu 0 \
        --FeatureMatching.num_threads "$THREADS" \
        --VocabTreeMatching.vocab_tree_path "$VOCAB_TREE" \
        --VocabTreeMatching.num_images 100 \
        --VocabTreeMatching.num_threads "$THREADS" \
        --TwoViewGeometry.compute_relative_pose 1 \
        --TwoViewGeometry.random_seed 0 \
        --default_random_seed 0
      ;;
  esac
fi

VERIFY_ARGS=(--num_threads "$THREADS")
MAPPER_ARGS=(--default_random_seed 0)
if [[ "$ARCHIVE_NON_KITTI" -eq 1 ]]; then
  VERIFY_ARGS=()
  MAPPER_ARGS=()
fi

# 3. Camera model/rig rewrite + geometric re-verification (skipped for onedsfm)
if [[ "$MODE" == "blind" ]]; then
  echo "+ [SQLite] group cameras by (width, height) -> SIMPLE_RADIAL (model=2, f=1.2*max(W,H), cx=W/2, cy=H/2, k=0, prior_focal_length=0 [4.2.1] / source=2 [main]), clear two_view_geometries"
  if [[ "$DRY_RUN" -eq 0 ]]; then
    python3 - "$DB_PATH" <<'PY'
import sqlite3, struct, sys
con = sqlite3.connect(sys.argv[1]); cur = con.cursor()
tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
cam_cols = [r[1] for r in cur.execute("PRAGMA table_info(cameras)").fetchall()]
last_col = "source" if "source" in cam_cols else "prior_focal_length"
flag_val = 2 if last_col == "source" else 0
imgs = cur.execute(
    "SELECT i.image_id, c.width, c.height FROM images i JOIN cameras c ON i.camera_id=c.camera_id ORDER BY i.image_id"
).fetchall()
wh_to_db, new_cams, img_to_cid = {}, [], []
for img_id, w, h in imgs:
    wh = (int(w), int(h))
    if wh not in wh_to_db:
        cid = len(wh_to_db) + 1
        wh_to_db[wh] = cid
        f = 1.2 * float(max(wh))
        new_cams.append((cid, 2, wh[0], wh[1], struct.pack("<4d", f, 0.5 * wh[0], 0.5 * wh[1], 0.0), flag_val))
    img_to_cid.append((int(img_id), wh_to_db[wh]))
cur.execute("DELETE FROM cameras")
for tbl in ("rig_sensors", "rigs", "frame_data", "frames", "two_view_geometries"):
    if tbl in tables:
        cur.execute(f"DELETE FROM {tbl}")
cur.executemany(f"INSERT INTO cameras (camera_id, model, width, height, params, {last_col}) VALUES (?, ?, ?, ?, ?, ?)", new_cams)
if "rigs" in tables:
    for cid, *_ in new_cams:
        cur.execute("INSERT INTO rigs (rig_id, ref_sensor_id, ref_sensor_type) VALUES (?, ?, 0)", (cid, cid))
for img_id, cid in img_to_cid:
    cur.execute("UPDATE images SET camera_id=? WHERE image_id=?", (cid, img_id))
    if "frames" in tables:
        cur.execute("INSERT INTO frames (frame_id, rig_id) VALUES (?, ?)", (img_id, cid))
    if "frame_data" in tables:
        cur.execute("INSERT INTO frame_data (frame_id, data_id, sensor_id, sensor_type) VALUES (?, ?, ?, 0)", (img_id, img_id, cid))
con.commit(); con.close()
PY
  fi
  run_cmd "$COLMAP_BIN" geometric_verifier \
    --database_path "$DB_PATH" \
    ${VERIFY_ARGS[@]+"${VERIFY_ARGS[@]}"} \
    --TwoViewGeometry.compute_relative_pose 1 \
    --TwoViewGeometry.random_seed 0 \
    --default_random_seed 0
elif [[ "$MODE" == "calib" ]]; then
  echo "+ [SQLite] inject GT PINHOLE intrinsics (model=1, params=(fx,fy,cx,cy), prior_focal_length=1 [4.2.1] / source=1 [main]), rebuild rigs/frames, clear two_view_geometries"
  if [[ "$DRY_RUN" -eq 0 ]]; then
    [[ -n "$CALIB_JSON" && -f "$CALIB_JSON" ]] || { echo "ERROR: --calib-json required for --mode calib (schema: {cameras: {cid: [w,h,fx,fy,cx,cy]}, image_to_cid: {name: cid}})" >&2; exit 2; }
    python3 - "$DB_PATH" "$CALIB_JSON" <<'PY'
import json, sqlite3, struct, sys
from pathlib import Path
db_path, cfg = sys.argv[1], json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
cams, img_map = cfg["cameras"], cfg["image_to_cid"]
con = sqlite3.connect(db_path); cur = con.cursor()
tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
cam_cols = [r[1] for r in cur.execute("PRAGMA table_info(cameras)").fetchall()]
last_col = "source" if "source" in cam_cols else "prior_focal_length"
flag_val = 1
imgs = cur.execute("SELECT image_id, name FROM images ORDER BY image_id").fetchall()
db_names = [Path(name).name for _, name in imgs]
if len(db_names) != len(img_map):
    raise RuntimeError(f"DB image count {len(db_names)} != calibration manifest count {len(img_map)}")
if len(set(db_names)) != len(db_names):
    raise RuntimeError("Duplicate database image basenames")
if set(db_names) != set(img_map):
    raise RuntimeError("DB and calibration image basenames differ")
cid_to_db, new_cams, img_to_cid = {}, [], []
for img_id, name in imgs:
    oc = str(img_map[Path(name).name])
    if oc not in cid_to_db:
        dc = len(cid_to_db) + 1; cid_to_db[oc] = dc
        w, h, fx, fy, cx, cy = cams[oc]
        new_cams.append((dc, 1, int(w), int(h), struct.pack("<4d", float(fx), float(fy), float(cx), float(cy)), flag_val))
    img_to_cid.append((int(img_id), cid_to_db[oc]))
cur.execute("DELETE FROM cameras")
for tbl in ("rig_sensors", "rigs", "frame_data", "frames", "two_view_geometries"):
    if tbl in tables:
        cur.execute(f"DELETE FROM {tbl}")
cur.executemany(f"INSERT INTO cameras (camera_id, model, width, height, params, {last_col}) VALUES (?, ?, ?, ?, ?, ?)", new_cams)
if "rigs" in tables:
    for cid, *_ in new_cams:
        cur.execute("INSERT INTO rigs (rig_id, ref_sensor_id, ref_sensor_type) VALUES (?, ?, 0)", (cid, cid))
for img_id, cid in img_to_cid:
    cur.execute("UPDATE images SET camera_id=? WHERE image_id=?", (cid, img_id))
    if "frames" in tables:
        cur.execute("INSERT INTO frames (frame_id, rig_id) VALUES (?, ?)", (img_id, cid))
    if "frame_data" in tables:
        cur.execute("INSERT INTO frame_data (frame_id, data_id, sensor_id, sensor_type) VALUES (?, ?, ?, 0)", (img_id, img_id, cid))
con.commit(); con.close()
PY
  fi
  run_cmd "$COLMAP_BIN" geometric_verifier \
    --database_path "$DB_PATH" \
    ${VERIFY_ARGS[@]+"${VERIFY_ARGS[@]}"} \
    --TwoViewGeometry.compute_relative_pose 1 \
    --TwoViewGeometry.random_seed 0 \
    --default_random_seed 0
fi

# 4. Global SfM backend (GLOMAP integrated in COLMAP 4.2.1)
#    All other GlobalMapper options stay at COLMAP 4.2.1 defaults.
run_cmd "$COLMAP_BIN" global_mapper \
  --database_path "$DB_PATH" \
  --image_path "$IMAGE_DIR" \
  --output_path "$SPARSE_DIR" \
  --GlobalMapper.num_threads "$THREADS" \
  --GlobalMapper.gp_use_gpu 0 \
  --GlobalMapper.ba_ceres_use_gpu 0 \
  --GlobalMapper.ba_refine_focal_length 1 \
  --GlobalMapper.ba_refine_extra_params 1 \
  --GlobalMapper.ba_refine_principal_point "$REFINE_PP" \
  --GlobalMapper.random_seed 0 \
  ${MAPPER_ARGS[@]+"${MAPPER_ARGS[@]}"}
