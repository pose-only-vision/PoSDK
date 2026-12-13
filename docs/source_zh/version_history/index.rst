版本历史
========

**后续功能更新与用户文档以 GUI 版本为主。** v1.0.0 的相关说明保留用于历史版本查阅。

PoMVG 主要版本及其关键特性：

- **v3.0.0（当前 GUI 版）**：推出基于\ **纯位姿视觉成像几何（Pose-Only Imaging Geometry）**\ 的 ``PurePosePA-Lie``\ ／\ ``Ceres``\ 双纯位姿平差（PA）后端引擎、自研 ``CoFEM``\ 特征提取与匹配前端及 ``2DGS / 3DGS / 4DGS``\ 三维可视化，统一支持 **Calib Prior / Blind** 两类先验输入下的内参自标定并完成 12 组公开评测（175 场景）端到端对照验证，同时将 ``Real Dataset``\ 内置工作流收口为 ``PoMVG v3.0.0``\ 公开评测工作流及通用 ``Calib Prior / Blind``\ 工作流（参见 :doc:`评测结果 (v3.0.0) <../benchmark_comparison/results_v3_0_0>`）。

  - **纯位姿视觉成像几何与两类先验输入自标定（PA，非 BA）**：PoMVG 后端严格采用\ **纯位姿视觉成像几何（Pose-Only Imaging Geometry）与位姿平差（PA）**\ 体系（与传统三维点重投影 BA 有本质区别）；``PurePosePA-Lie``\ 与 ``Ceres``\ 双 PA 引擎支持在 **Calib Prior**\ （已提前标定相机先验初值 PA 精修）与 **Blind**\ （未标定图像 9-DoF 全盲自标定，自动按分辨率 ``fx = fy = 1.2 × max(W, H)``\ 初始化，含广角镜头径向畸变 ``PINHOLE_RADIAL_K1``\ ）之间平滑切换，并支持双目／多目共移序列自动识别与大场景多子图自动对齐拼接。
  - **自研前端特征提取与匹配（CoFEM）**：在弱纹理、重复结构、大视角变化及车载长序列下保持高视图注册率与位姿精度（Strecha、ETH3D Train/Test 全部场景及 KITTI 46,402 帧实现 100% 视图注册，Blind 模式 Lund 16,662 视图实现 100% 视图注册；12 组公开评测 175 场景端到端对比验证详见 :doc:`评测结果 (v3.0.0) <../benchmark_comparison/results_v3_0_0>`）。
  - **三维可视化支持 2DGS / 3DGS / 4DGS 与交互改进**：\ ``"3D view"``\ 支持 ``2DGS``\ 面元、\ ``3DGS``\ 椭球／球谐光照及 ``4DGS``\ 时序播放与图元框选诊断；默认开启相机显示（支持最低 1% 缩放，默认 20% 初始缩放，KITTI 点云默认高程伪彩色渲染）。
  - **Real Dataset v3.0.0 工作流体系与通用自标定入口**：\ ``Real Dataset``\ 分组内置工作流与公开评测严格对齐，仅保留 ``PoMVG — ETH3D``\ 、\ ``PoMVG — Strecha``\ 、\ ``PoMVG — KITTI Odometry``\ 、\ ``PoMVG — Lund SfM``\ 、\ ``PoMVG — 1DSfM``\ 及通用 ``PoMVG — Calib Prior / Blind``\ （支持通过绑定或留空 ``Camera Prior``\ 节点在已提前标定相机图像与未标定图像间自动切换先验模式），移除未纳入公开评测的数据集工作流并默认不将实验性论文工作流编入发布版。

- **v2.1.1（GUI 版）**：更新平台安装与程序关联说明，补充 Codex + PoSDK CLI 联合操作和 GUI Agent 使用指引（参见 :doc:`评测结果 (v2.1.1) <../benchmark_comparison/results>`）。

- **v2.0.0（GUI 版）**：平台更名为 **PoMVG**。提供图形化工作环境，集成工作流搭建、算法运行、结果查看与插件开发。

  - **可视化工作流**：从工作流库选择预设，关联本地数据，配置模块与连接后运行；支持 ETH3D、Strecha 和 1DSfM 数据处理。
  - **评估与性能分析**：查看已记录的精度指标、模块耗时、CPU 和内存统计，查看运行日志并导出报告。
  - **三维可视化**：查看点云与相机位姿，支持分屏对比、视角联动、相机轨迹设置和视频导出。
  - **开发与扩展**：通过 IDE 创建、编译和测试 Method／Data 插件；可选用 Agent 辅助检查工作流与开发插件。同一份工作流也可通过 CLI 运行。

  macOS 用户可通过 DMG 安装。参见 :doc:`GUI 安装说明 <../installation/gui_installation>` 和 :doc:`快速开始 <../installation/cli_gui_guide>`。

- **v1.0.0.0（历史 Demo）**：仅限于 Strecha 数据集测试。安装与编译说明保留为历史参考；新用户请使用 GUI 版。
