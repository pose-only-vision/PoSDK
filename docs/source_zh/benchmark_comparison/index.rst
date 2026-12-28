平台对比评测
============

.. container:: platform-section-tabs platform-overview

   :doc:`平台安装 <installation>`
   :doc:`评测结果 (v2.1.1) <results>`
   :doc:`评测结果 (v3.0.0) <results_v3_0_0>`
   :doc:`评测结果 v3.0.0 (GLOMAP updated) <results_v3_0_0_glomap_updated>`
   :doc:`评测结果 v3.0.0 (OpenMVG-rs-Global) <results_v3_0_0_openmvg_rs>`

在 PoSDK GUI 中安装并关联第三方重建平台，再使用相同的数据集比较精度、恢复数量、耗时与点云结构。

* :doc:`平台安装 <installation>`：COLMAP、OpenMVG、GLOMAP 的程序关联、安装、小样例测试与工作流使用说明。
* :doc:`评测结果 (v2.1.1) <results>`：查看封存 M4 Max 平台对比图表、PCA 点云预览、轨迹同步视频及可下载重建结果（`results.html`）。
* :doc:`评测结果 (v3.0.0) <results_v3_0_0>`：查看 PoMVG（统一全自动 Auto 自标定，24t）在 Strecha、ETH3D、ETH3D Test、KITTI (11)、EuRoC、Neural RGB-D、TUM Dynamic、Bonn RGB-D、Oxford Spires（9 个独立真值基准）及 1DSfM、Lund、Mip-NeRF 360（3 个无真值/伪真值中性重投影对照基准）上与 GLOMAP（COLMAP SIFT · 24t）的全同口径对照评测结果（`results_v3_0_0.html`）。
* :doc:`评测结果 v3.0.0 (GLOMAP updated) <results_v3_0_0_glomap_updated>`：独立管理的 24t 评测页，对比 PoMVG v3.0.0 与 COLMAP 4.2.1（`bd1fcf6`）中的 GLOMAP（12 基准 331/335 成功），并附 Shared SIFT（ETH3D 25）独立页签（`results_v3_0_0_glomap_updated.html`）。
* :doc:`评测结果 v3.0.0 (OpenMVG-rs-Global) <results_v3_0_0_openmvg_rs>`：独立管理的 24t 评测页，对比 PoMVG v3.0.0 与 OpenMVG-rs-Global（`openmvg-sfm 0.1.0`，ALP+HNSW，21,600 s 时限；12 基准 219/335 成功，113 失败，3 超时）（`results_v3_0_0_openmvg_rs.html`）。

.. toctree::
   :maxdepth: 1
   :titlesonly:
   :hidden:

   installation
   评测结果 (v2.1.1) <results>
   评测结果 (v3.0.0) <results_v3_0_0>
   评测结果 v3.0.0 (GLOMAP updated) <results_v3_0_0_glomap_updated>
   评测结果 v3.0.0 (OpenMVG-rs-Global) <results_v3_0_0_openmvg_rs>
