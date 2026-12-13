Version History
===============

**Future feature updates and user documentation will focus on the GUI edition.** The v1.0.0 documentation is retained for historical reference.

PoMVG major versions and their key features:

- **v3.0.0 (current GUI edition)**: Consolidates the **Pose-Only Imaging Geometry** ``PurePosePA-Lie`` / ``Ceres`` dual Pose Adjustment (PA) backend engines, ``CoFEM`` frontend, and ``2DGS / 3DGS / 4DGS`` rendering with unified intrinsic self-calibration across two prior inputs (**Calib Prior** and **Blind**) verified over 12 public benchmarks (175 scenes), and streamlines the built-in ``Real Dataset`` workflows to match the public evaluation suite plus a general ``Calib Prior / Blind`` workflow (see :doc:`Evaluation Results (v3.0.0) <../benchmark_comparison/results_v3_0_0>`).

  - **Pose-Only Imaging Geometry & Two Prior Input Modes (PA, not BA)**: Grounded in PoMVG's pure-pose theoretical framework (**Pose-Only Imaging Geometry** and **Pose Adjustment, PA**, fundamentally distinct from point-projection BA), the ``PurePosePA-Lie`` / ``Ceres`` PA engines support both **Calib Prior** (refinement for pre-calibrated cameras) and **Blind** (9-DoF self-calibration for uncalibrated images with automatic per-resolution initialization ``fx = fy = 1.2 × max(W, H)``, including wide-FoV ``PINHOLE_RADIAL_K1``), alongside co-moving stereo/multi-camera discovery and automatic multi-submap alignment.
  - **CoFEM Feature Extraction and Matching**: Delivers 100% view registration across Strecha, ETH3D Train/Test, 46,402-frame KITTI, and Blind-mode Lund (16,662 views) with strong pose accuracy and runtime efficiency verified across all 12 benchmarks (175 scenes).
  - **2DGS / 3DGS / 4DGS Visualization & 3D View Defaults**: Supports ``2DGS``, ``3DGS``, and ``4DGS`` loading and temporal playback in ``"3D view"``; enables camera frustum display by default (zoom scale down to 1%, default 20% scale, elevation colormap by default on KITTI).
  - **Streamlined Real Dataset v3.0.0 Workflows**: Restricts the ``Real Dataset`` group to the 6 ``PoMVG v3.0.0`` workflows matching the public evaluation datasets (``PoMVG — ETH3D``, ``PoMVG — Strecha``, ``PoMVG — KITTI Odometry``, ``PoMVG — Lund SfM``, ``PoMVG — 1DSfM``, and the general ``PoMVG — Calib Prior / Blind`` workflow where binding or leaving ``Camera Prior`` empty switches modes for pre-calibrated cameras or uncalibrated images), removing non-evaluated dataset workflows and excluding paper-specific workflows from the release selection by default.

- **v2.1.1 (GUI Edition)**: Updates platform installation and program association instructions, with guidance for using Codex with PoSDK CLI and the GUI Agent (see :doc:`Evaluation Results (v2.1.1) <../benchmark_comparison/results>`).

- **v2.0.0 (GUI Edition)**: The platform is renamed **PoMVG**. Provides a graphical workspace for building workflows, running algorithms, inspecting results, and developing plugins.

  - **Visual workflows**: Choose a preset from the workflow library, associate local data, configure modules and connections, and run ETH3D, Strecha, and 1DSfM processing workflows.
  - **Evaluation and profiling**: Inspect recorded accuracy metrics, module timings, CPU and memory statistics, view execution logs, and export reports.
  - **3D visualization**: View point clouds and camera poses, compare results in split views with linked viewpoints, configure camera trajectories, and export videos.
  - **Development and extensions**: Create, build, and test Method/Data plugins in the IDE. Optionally use Agent to help inspect workflows and develop plugins. The same saved workflow can also run through the CLI.

  macOS users can install the GUI from a DMG. See the :doc:`GUI Installation Guide <../installation/gui_installation>` and :doc:`Quick Start <../installation/cli_gui_guide>`.

- **v1.0.0.0 (historical demo)**: Limited to Strecha dataset testing. Installation and build instructions are retained for historical reference; new users should use the GUI edition.
