(plugin-gui-tutorial)=
# 用 GUI 开发插件并发布到插件市场

这是一条面向首次开发者的完整操作路线：**准备 SDK → Develop 创建框架 → IDE 编写与构建 → 测试 → 发布预检 → 签名打包 → GitHub → 插件市场 → 安装验证**。

GUI 内入口是 **帮助 → 教程 → 如何创建开发插件**。已有插件、只想学习发布时，选择 **如何发布插件到插件市场**。教程会打开相应工具，但不会替你执行发布或授权；实际完成情况以构建输出、测试报告和市场条目为准。

## 1. 准备 Developer 版和个人 SDK

开发、IDE 以及 **Plugins → 插件测试与发布** 属于 Developer 功能。主要用于运行工作流的 Consumer 版可以安装市场插件，但不包含这些开发工具。

1. 安装与你的系统和架构匹配的 **PoMVG Developer**。
2. 从 Developer 发行包中，将**整个** `PoSDK Plugin SDK` 文件夹复制到自己的可写目录，例如 `~/Documents/PoSDK Plugin SDK`。不要只复制 `bin` 或头文件，也不要直接在只读 DMG 中构建。
3. 安装 SDK 对应的 C++ 工具链和 CMake。macOS 需要 Xcode Command Line Tools；在终端执行 SDK 的检查命令可查看缺项：

```bash
POSDK_SDK="$HOME/Documents/PoSDK Plugin SDK"
POSDK_CLI="$POSDK_SDK/bin/posdk"
"$POSDK_CLI" plugin doctor --sdk-root "$POSDK_SDK"
```

4. 点击 GUI 工具栏的 **开发（Develop）**，在 **插件 SDK 关联** 中选择上述个人 SDK 根目录。
5. 每位成员使用自己的 SDK 和 build 目录。关联成功后，继续填写插件创建表单。

如果看不到 Develop、IDE 或插件测试与发布，先检查安装的版本以及该版本启用的工具；反复复制插件动态库不会增加开发功能。

## 2. 创建一个最小 Method 插件

先做一个只将图像数据传给下游的插件，验证开发链路，再实现自己的算法。

| 字段 | 示例 | 含义 |
|---|---|---|
| 插件类型 | Method | 增加一个处理步骤；增加数据类型则选 Data |
| 显示名称 | 图像透传 / Image Pass-through | 在 Modules 与画布中显示 |
| 代码名称 | `image_passthrough` | 以窗口实时显示的稳定插件 ID 为准，例如 `method_image_passthrough` |
| 基类 | `MethodPresetProfiler` | 配置与性能分析基础接口 |
| Group | `Tutorials/Examples` | Modules 中的默认分组 |
| 输入 | `data_images` | 从数据读取器获取图像数据 |
| 输出 | `data_images` | 示例将同一份图像数据传下去 |
| 作者、邮箱、许可证 | 填写你自己的信息 | 在版权与许可证编辑器中预览并确认；第三方署名另行保留 |
| 目标系统与架构 | 例如 macOS / arm64 | 只声明你准备构建并验证的目标 |

点击 **生成（Generate）**。记下生成目录和实际插件 ID；后文的 CMake target、Manifest `name` 与 INI 节名都应使用这个 ID。修改显示名称不需要修改稳定 ID。

常见文件如下，具体类名和文件名以生成结果为准：

```text
ImagePassthrough/
├── CMakeLists.txt          # 目标、平台、依赖和运行资源
├── *.hpp / *.cpp          # 类声明、实现和注册
├── method_*.ini           # 用户参数与界面元数据
├── manifest.json          # ID、显示名称、端口、Group、作者和版本
├── posdk.tests.json       # 测试计划；缺少时可在测试页创建
├── posdk-marketplace.json # 市场与发行模式契约
├── install.sh             # 目标平台安装配方
└── README.md              # 用途、安装、示例、限制和第三方依赖
```

框架不是已完成的算法。不要把源码目录中的 `manifest.json` 与构建生成的 `posdk_plugin_<ID>.posdk.json` 混为一谈；后者用于运行时加载。

## 3. 在 IDE 中实现逻辑与 INI 参数

打开 **IDE → Integrated**，编辑生成的插件。对于上述透传示例，保留生成的构造函数、`Run()` 签名和末尾 `REGISTRATION_PLUGIN(...)`，只将 `Run()` 的方法体改为：

```cpp
{
    const auto input = required_package_.find("data_images");
    if (input == required_package_.end() || !input->second)
    {
        LOG_ERROR_ZH << "图像透传：缺少 data_images 输入";
        LOG_ERROR_EN << "Image pass-through: data_images input is missing";
        return nullptr;
    }
    return input->second;
}
```

这个例子只传递原输入数据，不提取特征，也不修改图像。它用于确认框架、端口与运行接入。实现自己的算法时，按输入数据接口读取内容，创建声明的输出数据，并补充算法测试。

把用户可调选项放入同名 INI 的主节，例如 `[method_image_passthrough]`。用 `# @name`、`# @type`、`# @range` 等元数据描述参数。Method 的普通输入/输出由 Manifest 的 `input_types` / `output_types` 声明；代码、Manifest 和实际输出必须一致。

Data 插件请使用生成的 `DataIO` 框架，并参考 [Data 插件接口](data_plugins.md)。Method 接口见 [Method 插件接口](method_plugins.md)。

## 4. 构建、刷新并接入小工作流

1. 保存源码，在 IDE 中点击 **Rebuild**，检查构建输出中的具体错误。
2. 构建成功后刷新 **Modules**，在配置的 Group 中找到插件。只生成文件、没有构建成功时，不应期待模块已经可用。
3. 在一个单独的小工作流中放入数据读取器与自己的 Method。把读取器的 `data_images` 连接到透传节点的 `data_images` 输入。
4. 连接一个接受 `data_images` 的下游步骤，例如内置特征提取与匹配模块，或通过输出控制检查数据。不要将图像输出接到要求 `data_matches` 的端口。
5. 保存工作流和伴随配置目录，再运行，确认自己的节点完成且下游获得预期数据。

可选的终端构建与 GUI 使用同一插件契约。替换下面的源码目录、target 为你的实际生成值：

```bash
"$POSDK_CLI" plugin build \
  --source "$POSDK_SDK/plugins/methods/ImagePassthrough" \
  --build-dir "$POSDK_SDK/build-image-passthrough" \
  --sdk-root "$POSDK_SDK" \
  --target method_image_passthrough
```

## 5. 测试：加载成功与算法正确分别验证

打开 **Plugins → 插件测试与发布 → 测试**，按 Method/Data 选择自己的插件。

1. 先运行 **Quick Test**。旧插件没有计划时选择 **创建并快速测试**；已有计划时保留它。
2. 查看任务级结果，打开报告和日志。若源码构建已更新、当前插件 generation 仍旧，测试工具会构建并激活新版本后再执行；以实际报告为准。
3. `runtime_contract` 证明当前插件的身份、ABI、架构、资源与安全加载兼容，**不证明算法精度或性能**。
4. 用确定性工作流或 GTest 覆盖真正的算法行为；需要时使用 Standard、Benchmark、Security。输入资源应有固定版本、大小和 SHA-256。
5. 修改代码、资源、目标或测试计划后，重新测试当前候选版本。

详见 [插件测试与发布](plugin_test_lab.md)。

## 6. 发布：选模式、补材料、运行预检

切换到同一窗口的 **发布（Release）** 页，确认选择的是准备分发的插件。

| 发行模式 | 用户获得的材料 | 开发者需要准备 |
|---|---|---|
| 闭源插件 + 闭源依赖 | 签名二进制与适用的许可证/声明 | 完整的安装和运行闭包 |
| 闭源插件 + 开源依赖（推荐） | 插件二进制及依赖公开材料 | `deps/README.md` 中的源码链接、固定版本/提交、SHA-256、许可证和安装步骤 |
| 插件与依赖均开源 | 完整源码与依赖配方，加签名安装包 | 干净、已提交且可固定到 Git commit 的源码树 |

完善 README、作者、联系邮箱、Group、版本、支持的系统/架构和第三方声明。源码、模型权重与外部程序分别说明；你负责集成不代表你是上游算法或模型的作者。

点击 **运行发布预检（Run release preflight）**，查看每项诊断和完整日志。切换插件或发行模式后重新预检。

Python/模型插件使用自己的固定版本环境；外部程序通过签名安装器安装并绑定路径。完整技术要求见 [插件开发、发布与安装指南](plugin_guide.md)。

## 7. 正式检验并生成签名包

当前插件的可信测试与所选模式的发布预检通过后，点击 **正式检验并打包 .pospkg**。

- 产物是 `<插件ID>-<版本>-<系统>-<架构>.pospkg` 及其 `.sha256`。
- 一个包对应一个系统与架构。macOS arm64 测试通过不代表 Linux 或 x86_64 已被验证。
- 发布者使用 Ed25519 密钥。公钥用于用户验证；私钥应保留并妥善备份，不能上传仓库。
- 安装时执行的是包内签名的 `install.sh`；不要把随便压缩的 `.dylib` 当作市场包。

上传前，在独立测试目录安装该签名包并运行小例子。终端可用：

```bash
"$POSDK_CLI" plugin validate /path/to/plugin.pospkg \
  --public-key /path/to/publisher-key.pem
"$POSDK_CLI" plugin install /path/to/plugin.pospkg \
  --home /path/to/isolated-plugin-store \
  --public-key /path/to/publisher-key.pem
```

验证安装器、依赖下载或构建、配置 binding、Modules 发现及实际算法运行。只验证压缩包可打开是不够的。

## 8. 先发布到 GitHub

发布页的 **发布目标** 提供 GitHub 连接与仓库操作：

1. 在 **GitHub** 一栏点击 **浏览器连接**，使用官方授权流程。PoMVG 账户登录与 GitHub 授权是两件事。
2. 填写 `owner/repository`，选择已有仓库或新建仓库。
3. 点击 **检查仓库**，核对本次是创建、追加还是更新，以及插件 ID 和版本。
4. 确认计划后点击 **发布到 GitHub**。
5. 检查仓库的规范目录与 Release：

```text
owner/PoSDK-plugins/
└── plugins/method_image_passthrough/
    ├── posdk-marketplace.json
    ├── manifest.json
    ├── publisher-key.pem
    ├── install.sh
    ├── README.md
    └── deps/README.md          # 依赖开放模式

Release: posdk-method_image_passthrough-v0.1.0
Assets:
  method_image_passthrough-0.1.0-macos-arm64.pospkg
  method_image_passthrough-0.1.0-macos-arm64.pospkg.sha256
```

发布相同版本时不得替换为不同哈希的安装包。更新插件时提高版本号，重新构建、测试、打包和安装验证，并保留发布者公钥连续性。

终端/SSH 对应入口是插件生成目录中的 `./publish.sh`；它使用同一发布后端，保留仓库计划确认和 posdk.net 一次性设备码授权。

## 9. 登记到 posdk.net 插件市场

GitHub 上传完成后：

1. 在发布页连接自己的 **PoMVG 账户**；也可使用 **帮助 → PoMVG 账户** 完成连接。已有系统钥匙串中的有效登录可复用。
2. 点击 **发布到 posdk.net**。网站会检查规范仓库目录、ID、版本、Group、公钥、目标平台、签名资产与 SHA-256。
3. 需要手工登记时使用 **浏览器发布**，提交仓库默认分支中的规范目录 URL，例如：

```text
https://github.com/owner/PoSDK-plugins/tree/main/plugins/method_image_passthrough
```

4. 如果通过终端 `publish.sh` 发布，浏览器会要求核对本次的 12 位授权码和插件 ID，再确认这一次插件发布。
5. 打开插件市场确认条目名称、README、Group 和版本。GitHub 上有 Release 不等于已经在市场完成登记。

## 10. 用用户的安装路线检查一次

在独立的用户环境中打开 **Plugins → 安装与管理插件 → 插件市场**，找到插件并安装。确认安装完成、依赖就绪、配置路径已自动关联、Modules 能找到模块，最后运行示例工作流。

| 现象 | 优先检查 |
|---|---|
| 没有开发或测试入口 | Developer 版以及该发行版启用的工具 |
| 生成后 Modules 中没有插件 | 是否成功构建、刷新，ID 和平台声明是否匹配 |
| Quick 通过但结果不对 | 是否真的有算法测试，以及输入和参数是否正确 |
| 正式打包按钮不可用 | 当前插件可信测试与当前模式预检是否均通过 |
| GitHub 上传成功但市场找不到 | 是否完成 posdk.net 登记，网站是否返回错误 |
| 用户安装失败 | 包的系统/架构、SHA-256、公钥、安装日志和依赖闭包 |
| 换电脑后路径失效 | 在目标电脑重新安装对应签名包，不复制旧机器的 bin 目录 |

后续阅读：[Method 接口](method_plugins.md)、[Data 接口](data_plugins.md)、[测试与发布](plugin_test_lab.md)、[版权信息](../copyright_tracking.rst)。
