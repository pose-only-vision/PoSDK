平台对比评测
============

.. container:: platform-section-tabs platform-overview

   :doc:`平台安装 <installation>`
   :doc:`评测结果 (v2.1.1) <results>`
   :doc:`评测结果 (v2.1.3) <results_v2_1_3>`
   :doc:`评测结果 (v3.0.0) <results_v3_0_0>`

在 PoSDK GUI 中安装并关联第三方重建平台，再使用相同的数据集比较精度、恢复数量、耗时与点云结构。

* :doc:`平台安装 <installation>`：COLMAP、OpenMVG、GLOMAP 的程序关联、安装、小样例测试与工作流使用说明。
* :doc:`评测结果 (v2.1.1) <results>`：查看封存 M4 Max 平台对比图表、PCA 点云预览、轨迹同步视频及可下载重建结果（`results.html`）。
* :doc:`评测结果 (v2.1.3) <results_v2_1_3>`：查看 PoMVG v2.1.3（POSTS v11 / CoFEM v2.2 / HAR Scheme 3）在 Strecha、ETH3D（train+test）、KITTI（20t 逐帧轨迹与误差交互工作台）、1DSfM 与 Lund 五个数据集上的 Calibrated 与 Uncalibrated 核验基准结果（`results_v2_1_3.html`）。
* :doc:`评测结果 (v3.0.0) <results_v3_0_0>`：查看 PoMVG（统一全自动 Auto 自标定，24t）在 Strecha、ETH3D、ETH3D Test、KITTI (11)、EuRoC、Neural RGB-D、TUM Dynamic、Bonn RGB-D、Oxford Spires（9 个独立真值基准）及 1DSfM、Lund、Mip-NeRF 360（3 个无真值/伪真值中性重投影对照基准）上与 GLOMAP（COLMAP SIFT · 24t）的全同口径对照评测结果（`results_v3_0_0.html`）。

* :doc:`外部基线核查 <external_baselines>`：Theia、HETA++、POMAP 的源码可用性与作者报告指标。

.. toctree::
   :maxdepth: 1
   :titlesonly:
   :hidden:

   installation
   评测结果 (v2.1.1) <results>
   评测结果 (v2.1.3) <results_v2_1_3>
   评测结果 (v3.0.0) <results_v3_0_0>

   external_baselines
