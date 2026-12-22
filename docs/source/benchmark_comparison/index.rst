Platform Comparison
===================

.. container:: platform-section-tabs platform-overview

   :doc:`Platform Installation <installation>`
   :doc:`Evaluation Results (v2.1.1) <results>`
   :doc:`Evaluation Results (v3.0.0) <results_v3_0_0>`
   :doc:`Evaluation Results v3.0.0 (GLOMAP updated) <results_v3_0_0_glomap_updated>`

Install and associate external reconstruction tools in PoSDK GUI, then compare accuracy, recovered views, runtime and point-cloud structure using the same datasets.

* :doc:`Platform Installation <installation>`: executable association, installation, sample tests and workflow usage for COLMAP, OpenMVG and GLOMAP.
* :doc:`Evaluation Results (v2.1.1) <results>`: sealed M4 Max comparison charts, evaluation conditions, PCA cloud previews, trajectory videos and downloadable reconstructions (`results.html`).
* :doc:`Evaluation Results (v3.0.0) <results_v3_0_0>`: unified 24t comparison between PoMVG (Auto Self-Calibration) and GLOMAP (COLMAP SIFT · 24t) across 9 independent ground-truth suites (Strecha, ETH3D, ETH3D Test, KITTI 11, EuRoC, Neural RGB-D, TUM Dynamic, Bonn RGB-D, Oxford Spires) and 3 reference-free / pseudo-GT pixel reprojection suites (raw 1DSfM, Lund, Mip-NeRF 360) (`results_v3_0_0.html`).
* :doc:`Evaluation Results v3.0.0 (GLOMAP updated) <results_v3_0_0_glomap_updated>`: independent 24t evaluation comparing PoMVG v3.0.0 against GLOMAP in COLMAP 4.2.1 (`bd1fcf6`) across all 12 suites (331/335 succeeded), plus a dedicated Shared SIFT (ETH3D 25) sheet (`results_v3_0_0_glomap_updated.html`).

.. toctree::
   :maxdepth: 1
   :titlesonly:
   :hidden:

   installation
   Evaluation Results (v2.1.1) <results>
   Evaluation Results (v3.0.0) <results_v3_0_0>
   Evaluation Results v3.0.0 (GLOMAP updated) <results_v3_0_0_glomap_updated>
