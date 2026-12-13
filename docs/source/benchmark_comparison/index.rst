Platform Comparison
===================

.. container:: platform-section-tabs platform-overview

   :doc:`Platform Installation <installation>`
   :doc:`Evaluation Results (v2.1.1) <results>`
   :doc:`Evaluation Results (v2.1.3) <results_v2_1_3>`
   :doc:`Evaluation Results (v3.0.0) <results_v3_0_0>`

Install and associate external reconstruction tools in PoSDK GUI, then compare accuracy, recovered views, runtime and point-cloud structure using the same datasets.

* :doc:`Platform Installation <installation>`: executable association, installation, sample tests and workflow usage for COLMAP, OpenMVG and GLOMAP.
* :doc:`Evaluation Results (v2.1.1) <results>`: sealed M4 Max comparison charts, evaluation conditions, PCA cloud previews, trajectory videos and downloadable reconstructions (`results.html`).
* :doc:`Evaluation Results (v2.1.3) <results_v2_1_3>`: verified Calibrated & Uncalibrated benchmark results for PoMVG v2.1.3 (POSTS v11 / CoFEM v2.2 / HAR Scheme 3) across Strecha, ETH3D (train+test), KITTI (20t interactive per-frame trajectory & error workbench), 1DSfM, and Lund (`results_v2_1_3.html`).
* :doc:`Evaluation Results (v3.0.0) <results_v3_0_0>`: unified 24t comparison between PoMVG (Auto Self-Calibration) and GLOMAP (COLMAP SIFT · 24t) across 9 independent ground-truth suites (Strecha, ETH3D, ETH3D Test, KITTI 11, EuRoC, Neural RGB-D, TUM Dynamic, Bonn RGB-D, Oxford Spires) and 3 reference-free / pseudo-GT pixel reprojection suites (raw 1DSfM, Lund, Mip-NeRF 360) (`results_v3_0_0.html`).

* :doc:`External baseline audit <external_baselines>`: code availability and author-reported metrics for Theia, HETA++ and POMAP.

.. toctree::
   :maxdepth: 1
   :titlesonly:
   :hidden:

   installation
   Evaluation Results (v2.1.1) <results>
   Evaluation Results (v2.1.3) <results_v2_1_3>
   Evaluation Results (v3.0.0) <results_v3_0_0>

   external_baselines
