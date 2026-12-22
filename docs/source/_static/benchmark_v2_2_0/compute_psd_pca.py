#!/usr/bin/env python3
"""Symmetric equal-count joint-PCA viewport outlier ratio (rho_out, %) for 3D SfM clouds.

Why replace legacy 1-NN / R_50 PSD?
  Legacy nearest-neighbor PSD scales with point density (roughly N^-1/2 to N^-1/3),
  so sparser reconstructions are systematically penalized relative to denser clouds
  even when both capture the same scene geometry with identical outlier rates.

Metric definition (rho_out, %, lower is cleaner):
  For each scene s comparing point clouds X_A, X_B with shared registered cameras (>=3):
  1. Scale-normalized bidirectional RANSAC positive Sim(3) alignment on shared camera
     centers (256 trials, seed=0, 0.05 threshold in unit median camera radius, refitted
     with orientation-preserving Umeyama Sim(3) on the best inlier subset).
  2. Over R = 20 deterministic seeds (r = 0..R-1), sample k_s = min(|X_A|, |X_B|) points
     uniformly without replacement from each cloud to form the balanced union U_s^(r).
  3. Compute the shared origin o_s^(r) = median(U_s^(r)) and the orthonormal PCA basis
     V_s^(r) from the coordinate-wise [0.5%, 99.5%] trimmed core U_s^(r,o) covariance.
  4. Project U_s^(r) onto V_s^(r): p(X) = V_s^(r)^T (X - o_s^(r)). Let l_s^(r), h_s^(r)
     be per-axis q = 0.1% and 1 - q = 99.9% quantiles, span d = max(h - l, 1e-12), and
     relative margin eta = 5%. Define the shared viewport box:
       B_s^(r)(q, eta) = [ l_s^(r) - eta * d,  h_s^(r) + eta * d ].
  5. Per-scene and dataset-pooled outlier percentages:
       rho_out^(s,m) = (100 / R) * sum_r ( out_{s,m}^(r) / k_s )
       rho_out^(m)   = (100 / R) * sum_r ( (sum_s out_{s,m}^(r)) / (sum_s k_s) )

Usage (single pair, PLY+g2o or COLMAP sparse/0):
  python3 compute_psd_pca.py --ply-a a/points.ply --g2o-a a/poses.g2o \\
                             --ply-b b/points.ply --g2o-b b/poses.g2o
  python3 compute_psd_pca.py --colmap-a a/sparse/0 --colmap-b b/sparse/0

Requires only Python 3 + NumPy (no SciPy / pycolmap / COLMAP source changes).
"""
from __future__ import annotations

import os

for _env_key in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "VECLIB_MAXIMUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_env_key, "1")

import argparse
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path
import struct
import sys
from typing import Any
import zlib

import numpy as np


def load_ply_xyz(path: Path) -> np.ndarray:
    """Load finite XYZ vertices from a binary little-endian or ASCII PLY file."""
    with path.open("rb") as f:
        fmt, n, props = None, 0, []
        while True:
            raw_ln = f.readline()
            if not raw_ln:
                raise ValueError(f"Truncated PLY header: {path}")
            ln = raw_ln.decode("ascii", errors="ignore").strip()
            if ln.startswith("format "):
                fmt = ln.split()[1]
            elif ln.startswith("element vertex "):
                n = int(ln.split()[2])
            elif ln.startswith("property "):
                props.append(ln.split())
            elif ln == "end_header":
                break
        if n == 0:
            return np.zeros((0, 3), dtype=np.float64)
        if fmt == "ascii":
            xyz = np.loadtxt(f, usecols=(0, 1, 2), dtype=np.float64, max_rows=n).reshape(-1, 3)
        elif fmt == "binary_little_endian":
            tmap = {
                "float": "<f4", "float32": "<f4", "double": "<f8", "float64": "<f8",
                "uchar": "u1", "uint8": "u1", "char": "i1", "int8": "i1",
                "ushort": "<u2", "uint16": "<u2", "short": "<i2", "int16": "<i2",
                "int": "<i4", "int32": "<i4", "uint": "<u4", "uint32": "<u4",
            }
            dt = np.dtype([(p[2], tmap[p[1]]) for p in props])
            raw = np.fromfile(f, dtype=dt, count=n)
            xyz = np.column_stack([raw["x"], raw["y"], raw["z"]]).astype(np.float64)
        else:
            raise ValueError(f"Unsupported PLY format {fmt!r} in {path}")
    return xyz[np.isfinite(xyz).all(axis=1)]


def load_g2o_centers(path: Path) -> dict[Any, np.ndarray]:
    """Load camera centers (tx, ty, tz) keyed by vertex ID from VERTEX_SE3:QUAT."""
    out: dict[Any, np.ndarray] = {}
    if not path.is_file():
        return out
    for ln in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if ln.startswith("VERTEX_SE3:QUAT "):
            parts = ln.split()
            if len(parts) >= 5:
                c = np.array([float(parts[2]), float(parts[3]), float(parts[4])], dtype=np.float64)
                if np.isfinite(c).all():
                    out[int(parts[1])] = c
    return out


def _qvec_to_rotmat(qw: float, qx: float, qy: float, qz: float) -> np.ndarray:
    nrm = np.sqrt(qw * qw + qx * qx + qy * qy + qz * qz)
    if nrm <= 0:
        return np.eye(3, dtype=np.float64)
    w, x, y, z = qw / nrm, qx / nrm, qy / nrm, qz / nrm
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ], dtype=np.float64)


def load_colmap_sparse(sparse_dir: Path) -> tuple[np.ndarray, dict[Any, np.ndarray]]:
    """Load finite 3D points and camera centers keyed by image name from COLMAP sparse/0."""
    pts_p = sparse_dir / "points3D.bin"
    img_p = sparse_dir / "images.bin"
    if not pts_p.is_file() or not img_p.is_file():
        raise FileNotFoundError(f"Missing points3D.bin or images.bin in {sparse_dir}")
    centers: dict[Any, np.ndarray] = {}
    with img_p.open("rb") as f:
        n_img = struct.unpack("<Q", f.read(8))[0]
        for _ in range(n_img):
            _iid, qw, qx, qy, qz, tx, ty, tz, _cid = struct.unpack("<idddddddi", f.read(64))
            buf = bytearray()
            while (ch := f.read(1)) and ch != b"\x00":
                buf.extend(ch)
            n_pts2d = struct.unpack("<Q", f.read(8))[0]
            f.seek(24 * n_pts2d, 1)
            rw = _qvec_to_rotmat(qw, qx, qy, qz)
            c = -rw.T @ np.array([tx, ty, tz], dtype=np.float64)
            if np.isfinite(c).all():
                centers[Path(buf.decode("utf-8", errors="ignore")).name] = c
    with pts_p.open("rb") as f:
        n_pts = struct.unpack("<Q", f.read(8))[0]
        xyz = np.empty((n_pts, 3), dtype=np.float64)
        for i in range(n_pts):
            _pid, x, y, z, _r, _g, _b, _err, tlen = struct.unpack("<QdddBBBdQ", f.read(51))
            xyz[i] = (x, y, z)
            f.seek(8 * tlen, 1)
    return xyz[np.isfinite(xyz).all(axis=1)], centers


def umeyama_pos(src: np.ndarray, dst: np.ndarray) -> tuple[float, np.ndarray, np.ndarray]:
    """Orientation-preserving positive-scale Sim(3): dst ~= s * (src @ R) + t."""
    ms = src.mean(axis=0)
    md = dst.mean(axis=0)
    a = src - ms
    b = dst - md
    denom = float(np.sum(a * a))
    if denom <= 1e-28:
        return 1.0, np.eye(3, dtype=np.float64), md - ms
    u, svals, vt = np.linalg.svd(a.T @ b)
    d = np.ones(3, dtype=np.float64)
    if np.linalg.det(u @ vt) < 0.0:
        d[2] = -1.0
    rot = u @ np.diag(d) @ vt
    scale = float(np.sum(svals * d)) / denom
    trans = md - scale * (ms @ rot)
    return scale, rot, trans


def align_clouds_symmetric(
    xa: np.ndarray,
    ca_dict: dict[Any, np.ndarray],
    xb: np.ndarray,
    cb_dict: dict[Any, np.ndarray],
    *,
    trials: int = 256,
    inlier_thr: float = 0.05,
    seed: int = 0,
) -> tuple[np.ndarray, np.ndarray, int, int] | None:
    """Scale-normalized bidirectional RANSAC Sim(3) alignment of cloud B onto cloud A."""
    common = sorted(set(ca_dict) & set(cb_dict))
    if len(common) < 3:
        return None
    ca = np.stack([ca_dict[k] for k in common], axis=0)
    cb = np.stack([cb_dict[k] for k in common], axis=0)
    med_a = np.median(ca, axis=0)
    med_b = np.median(cb, axis=0)
    rad_a = max(float(np.median(np.linalg.norm(ca - med_a, axis=1))), 1e-12)
    rad_b = max(float(np.median(np.linalg.norm(cb - med_b, axis=1))), 1e-12)

    ca_n = (ca - med_a) / rad_a
    cb_n = (cb - med_b) / rad_b
    xa_n = (xa - med_a) / rad_a
    xb_n = (xb - med_b) / rad_b

    n = len(common)
    s0, r0, t0 = umeyama_pos(cb_n, ca_n)
    best_mask = None
    best_cnt = -1
    best_med = float("inf")
    if n >= 4:
        rng = np.random.default_rng(seed)
        idx_all = np.argpartition(rng.random((trials, n)), 2, axis=1)[:, :3]
        for idx in idx_all:
            a = cb_n[idx]
            b = ca_n[idx]
            if np.linalg.norm(np.cross(a[1] - a[0], a[2] - a[0])) < 1e-12:
                continue
            sc, rot, tr = umeyama_pos(a, b)
            if not np.isfinite(sc) or sc < 1e-12 or not np.isfinite(rot).all() or not np.isfinite(tr).all():
                continue
            e_fwd = np.linalg.norm(sc * (cb_n @ rot) + tr - ca_n, axis=1)
            e_bwd = np.linalg.norm(((ca_n - tr) / sc) @ rot.T - cb_n, axis=1)
            e_sym = 0.5 * (e_fwd + e_bwd)
            mask = e_sym < inlier_thr
            cnt = int(mask.sum())
            med = float(np.median(e_sym))
            if cnt > best_cnt or (cnt == best_cnt and med < best_med):
                best_cnt = cnt
                best_med = med
                best_mask = mask
    if best_mask is not None and best_cnt >= 3:
        sf, rf, tf = umeyama_pos(cb_n[best_mask], ca_n[best_mask])
        if np.isfinite(sf) and sf >= 1e-12:
            xb_al = sf * (xb_n @ rf) + tf
            return xa_n, xb_al, n, best_cnt
    xb_al = s0 * (xb_n @ r0) + t0
    return xa_n, xb_al, n, n


def rho_out_pair(
    xa: np.ndarray,
    xb: np.ndarray,
    tag_a: str,
    tag_b: str,
    *,
    seeds: int = 20,
    trim_lo: float = 0.005,
    trim_hi: float = 0.995,
    q: float = 0.001,
    eta: float = 0.05,
) -> dict[str, Any] | None:
    """Compute symmetric equal-count joint-PCA viewport outlier counts across R seeds."""
    k = min(len(xa), len(xb))
    if k < 10:
        return None
    out_a = np.zeros(seeds, dtype=np.int64)
    out_b = np.zeros(seeds, dtype=np.int64)
    seed_a = zlib.crc32(tag_a.encode("utf-8"))
    seed_b = zlib.crc32(tag_b.encode("utf-8"))
    for s in range(seeds):
        sa = xa if len(xa) == k else xa[np.random.default_rng([s, seed_a]).choice(len(xa), k, replace=False)]
        sb = xb if len(xb) == k else xb[np.random.default_rng([s, seed_b]).choice(len(xb), k, replace=False)]
        union = np.concatenate([sa, sb], axis=0)
        cen = np.median(union, axis=0)
        y = union - cen
        lo_t, hi_t = np.quantile(y, [trim_lo, trim_hi], axis=0)
        core = y[np.all((y >= lo_t) & (y <= hi_t), axis=1)]
        if len(core) < 3:
            core = y
        cov = (core.T @ core) / max(len(core), 1)
        _, eigvecs = np.linalg.eigh(cov)
        axes = eigvecs[:, ::-1]
        proj = y @ axes
        lo_b, hi_b = np.quantile(proj, [q, 1.0 - q], axis=0)
        margin = eta * np.maximum(hi_b - lo_b, 1e-12)
        outside = np.any((proj < lo_b - margin) | (proj > hi_b + margin), axis=1)
        out_a[s] = int(outside[:k].sum())
        out_b[s] = int(outside[k:].sum())
    ra = out_a * (100.0 / k)
    rb = out_b * (100.0 / k)
    return {
        "k": int(k),
        "n_a": int(len(xa)),
        "n_b": int(len(xb)),
        "out_a_seeds": [int(v) for v in out_a],
        "out_b_seeds": [int(v) for v in out_b],
        "rho_a_pct": float(ra.mean()),
        "rho_b_pct": float(rb.mean()),
        "rho_a_min": float(ra.min()),
        "rho_a_max": float(ra.max()),
        "rho_b_min": float(rb.min()),
        "rho_b_max": float(rb.max()),
    }


def _eval_batch_job(job: tuple[str, str, str, str, str, str, str, str, int]) -> dict[str, Any]:
    ds, sc, g_arm, p_arm, ply_a_s, g2o_a_s, ply_b_s, g2o_b_s, seeds = job
    xa = load_ply_xyz(Path(ply_a_s))
    ca = load_g2o_centers(Path(g2o_a_s))
    xb = load_ply_xyz(Path(ply_b_s))
    cb = load_g2o_centers(Path(g2o_b_s))
    aligned = align_clouds_symmetric(xa, ca, xb, cb)
    if aligned is None:
        return {"dataset": ds, "scene": sc, "glomap_arm": g_arm, "pomvg_arm": p_arm, "status": "insufficient_shared_cams"}
    xa_n, xb_al, n_shared, n_in = aligned
    res = rho_out_pair(xa_n, xb_al, f"{ds}/{sc}/{p_arm}", f"{ds}/{sc}/{g_arm}", seeds=seeds)
    if res is None:
        return {"dataset": ds, "scene": sc, "glomap_arm": g_arm, "pomvg_arm": p_arm, "status": "too_few_points"}
    return {
        "dataset": ds,
        "scene": sc,
        "glomap_arm": g_arm,
        "pomvg_arm": p_arm,
        "status": "ok",
        "shared_cams": n_shared,
        "inlier_cams": n_in,
        **res,
    }


def _run_batch_v300(out_path: Path, workers: int, seeds: int) -> int:
    root = Path(__file__).resolve().parents[3]
    base = json.loads((root / "PoSDK_github/docs/benchmark_data/v2_2_0_optk_verified.json").read_text(encoding="utf-8"))
    c4_dir = Path(__file__).resolve().parent
    c4 = json.loads((c4_dir / "v300_colmap421_verified_partial.json").read_text(encoding="utf-8"))
    kseq_p = c4_dir / "v300_colmap421_kitti_seq.json"
    pub_root = root / "posdk_docs/eval_data_v2_2_0"
    c4_root = c4_dir / "eval_data"

    arm_map_old = {"glomap_optk_calib": "glomap421_calib", "glomap_optk_blind": "glomap421_blind", "glomap_optk_exif": "glomap421_exif"}
    pm_map = {"glomap421_calib": "pomvg_v220_calib_auto", "glomap421_blind": "pomvg_v220_blind_auto", "glomap421_exif": "pomvg_v220_auto"}
    back_map = {v: k for k, v in arm_map_old.items()}

    jobs: list[tuple[str, str, str, str, str, str, str, str, int]] = []
    for ds in base["dataset_order"]:
        for gr in c4["datasets"][ds]["scene_rows"]:
            if gr.get("status") != "succeeded" or gr.get("arm") not in arm_map_old:
                continue
            sc, raw_arm = gr["scene"], gr["arm"]
            g_arm = arm_map_old[raw_arm]
            p_arm = pm_map[g_arm]
            jobs.append((
                ds, sc, g_arm, p_arm,
                str(pub_root / ds / sc / p_arm / "points.ply"),
                str(pub_root / ds / sc / p_arm / "poses.g2o"),
                str(c4_root / ds / sc / raw_arm / "points.ply"),
                str(c4_root / ds / sc / raw_arm / "poses.g2o"),
                seeds,
            ))
    if kseq_p.is_file():
        ks = json.loads(kseq_p.read_text(encoding="utf-8"))
        for gr in ks["scene_rows"]:
            if gr.get("status") != "succeeded" or gr.get("arm") not in arm_map_old:
                continue
            sc, raw_arm = gr["scene"], gr["arm"]
            g_arm = arm_map_old[raw_arm]
            p_arm = pm_map[g_arm]
            jobs.append((
                "kitti_seq", sc, g_arm, p_arm,
                str(pub_root / "kitti" / sc / p_arm / "points.ply"),
                str(pub_root / "kitti" / sc / p_arm / "poses.g2o"),
                str(c4_root / "kitti_seq" / sc / raw_arm / "points.ply"),
                str(c4_root / "kitti_seq" / sc / raw_arm / "poses.g2o"),
                seeds,
            ))

    with ProcessPoolExecutor(max_workers=max(1, workers)) as ex:
        results = list(ex.map(_eval_batch_job, jobs))

    bad = [r for r in results if r["status"] != "ok"]
    if bad:
        print(f"ERROR: {len(bad)} pairs failed: {bad[:5]}", file=sys.stderr)
        return 1

    summaries: list[dict[str, Any]] = []
    by_grp: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for r in results:
        by_grp.setdefault((r["dataset"], r["glomap_arm"]), []).append(r)

    for (ds, g_arm), grp in sorted(by_grp.items()):
        sum_k = sum(int(x["k"]) for x in grp)
        out_a_s = np.sum(np.array([x["out_a_seeds"] for x in grp], dtype=np.int64), axis=0)
        out_b_s = np.sum(np.array([x["out_b_seeds"] for x in grp], dtype=np.int64), axis=0)
        pool_a_s = out_a_s * (100.0 / sum_k)
        pool_b_s = out_b_s * (100.0 / sum_k)
        summaries.append({
            "dataset": ds,
            "glomap_arm": g_arm,
            "pomvg_arm": grp[0]["pomvg_arm"],
            "matched_scenes": len(grp),
            "sum_k": int(sum_k),
            "pomvg_pooled_pct": round(float(pool_a_s.mean()), 4),
            "pomvg_med_pct": round(float(np.median([x["rho_a_pct"] for x in grp])), 4),
            "glomap_pooled_pct": round(float(pool_b_s.mean()), 4),
            "glomap_med_pct": round(float(np.median([x["rho_b_pct"] for x in grp])), 4),
            "pomvg_wins": int(sum(1 for x in grp if x["rho_a_pct"] < x["rho_b_pct"])),
        })

    # Drop raw per-seed arrays to keep output JSON compact while keeping full auditability
    compact_scenes = [
        {k: (round(v, 4) if isinstance(v, float) else v) for k, v in r.items() if k not in ("out_a_seeds", "out_b_seeds")}
        for r in results
    ]
    payload = {
        "schema": "posdk.psd_pca_rho_out.v1",
        "params": {"seeds": seeds, "trim_lo": 0.005, "trim_hi": 0.995, "q": 0.001, "eta": 0.05, "ransac_trials": 256, "ransac_thr_norm": 0.05},
        "total_pairs": len(compact_scenes),
        "summaries": summaries,
        "scenes": compact_scenes,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"OK wrote {out_path} ({len(compact_scenes)} pairs, {len(summaries)} summaries, seeds={seeds})")
    for s in summaries:
        print(f"  {s['dataset']:13s} {s['glomap_arm']:15s} n={s['matched_scenes']:2d} sum_k={s['sum_k']:>9,} | PoMVG={s['pomvg_pooled_pct']:6.3f}% (med {s['pomvg_med_pct']:.3f}%) vs GLOMAP={s['glomap_pooled_pct']:6.3f}% (med {s['glomap_med_pct']:.3f}%) | wins={s['pomvg_wins']}/{s['matched_scenes']}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Symmetric equal-count joint-PCA viewport outlier ratio (rho_out, %).")
    ap.add_argument("--ply-a", type=Path)
    ap.add_argument("--g2o-a", type=Path)
    ap.add_argument("--ply-b", type=Path)
    ap.add_argument("--g2o-b", type=Path)
    ap.add_argument("--colmap-a", type=Path)
    ap.add_argument("--colmap-b", type=Path)
    ap.add_argument("--tag-a", default="method_a")
    ap.add_argument("--tag-b", default="method_b")
    ap.add_argument("--seeds", type=int, default=20)
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--batch-v300", action="store_true")
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()

    if args.batch_v300:
        out_p = args.out or (Path(__file__).resolve().parent / "v300_psd_pca_exact.json")
        return _run_batch_v300(out_p, workers=args.workers, seeds=args.seeds)

    if args.colmap_a:
        xa, ca = load_colmap_sparse(args.colmap_a)
    elif args.ply_a and args.g2o_a:
        xa, ca = load_ply_xyz(args.ply_a), load_g2o_centers(args.g2o_a)
    else:
        ap.error("Provide (--ply-a and --g2o-a) or --colmap-a, or pass --batch-v300.")

    if args.colmap_b:
        xb, cb = load_colmap_sparse(args.colmap_b)
    elif args.ply_b and args.g2o_b:
        xb, cb = load_ply_xyz(args.ply_b), load_g2o_centers(args.g2o_b)
    else:
        ap.error("Provide (--ply-b and --g2o-b) or --colmap-b.")

    aligned = align_clouds_symmetric(xa, ca, xb, cb)
    if aligned is None:
        print("ERROR: Fewer than 3 shared cameras between inputs.", file=sys.stderr)
        return 2
    xa_n, xb_al, n_shared, n_in = aligned
    res = rho_out_pair(xa_n, xb_al, args.tag_a, args.tag_b, seeds=args.seeds)
    if res is None:
        print("ERROR: Fewer than 10 points in at least one cloud.", file=sys.stderr)
        return 2
    out = {
        "tag_a": args.tag_a, "tag_b": args.tag_b,
        "shared_cams": n_shared, "inlier_cams": n_in,
        "k": res["k"], "n_a": res["n_a"], "n_b": res["n_b"],
        "rho_a_pct": round(res["rho_a_pct"], 4), "rho_a_range": [round(res["rho_a_min"], 4), round(res["rho_a_max"], 4)],
        "rho_b_pct": round(res["rho_b_pct"], 4), "rho_b_range": [round(res["rho_b_min"], 4), round(res["rho_b_max"], 4)],
    }
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
