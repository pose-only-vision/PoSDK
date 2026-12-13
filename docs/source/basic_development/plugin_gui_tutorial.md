(plugin-gui-tutorial)=
# Develop a plugin in the GUI and publish it to Marketplace

Follow this complete route: **prepare the SDK → create in Develop → implement and build in IDE → test → release preflight → sign a package → GitHub → Marketplace → verify installation**.

In the GUI choose **Help → Tutorials → Create a development plugin**. For an existing plugin choose **Publish a plugin to Marketplace**. The guide opens the relevant tools; it does not perform publication or account authorization. Use actual build output, trusted reports and the listing to confirm completion.

## 1. Prepare the Developer edition and your own SDK

Develop, IDE and **Plugins → Plugin Test & Release** are Developer features. Consumer editions can install Marketplace plugins but do not include those development tools.

1. Install **PoMVG Developer** for your operating system and architecture.
2. Copy the **complete** `PoSDK Plugin SDK` directory from the Developer distribution to a writable location, for example `~/Documents/PoSDK Plugin SDK`. Keep its directories together and build outside the read-only disk image.
3. Install the SDK's C++ toolchain and CMake. macOS requires Xcode Command Line Tools. Check prerequisites with:

```bash
POSDK_SDK="$HOME/Documents/PoSDK Plugin SDK"
POSDK_CLI="$POSDK_SDK/bin/posdk"
"$POSDK_CLI" plugin doctor --sdk-root "$POSDK_SDK"
```

4. Click **Develop** and select that personal SDK root under **Plugin SDK Association**.
5. Use one SDK/build directory per developer. Continue to plugin creation after linking it.

If Develop, IDE or Plugin Test & Release is missing, check the edition and its enabled tools. Copying a plugin library does not add Developer capabilities.

## 2. Create a minimal Method

Start with an image pass-through plugin to verify the integration before implementing your algorithm.

| Field | Example | Meaning |
|---|---|---|
| Type | Method | A processing step; choose Data for a new data type |
| Display name | Image Pass-through | Label in Modules and the canvas |
| Code name | `image_passthrough` | Use the stable ID previewed by the dialog, for example `method_image_passthrough` |
| Base class | `MethodPresetProfiler` | Configuration and profiling interfaces |
| Group | `Tutorials/Examples` | Default Modules group |
| Input | `data_images` | Image data from a loader |
| Output | `data_images` | Forward the same image data in this example |
| Author, email, license | Your own details | Preview and confirm the copyright declaration; retain upstream notices separately |
| System / architecture | For example macOS / arm64 | Declare targets you will build and verify |

Click **Generate**. Keep the generated directory and actual plugin ID: CMake targets, Manifest `name` and INI sections must agree. Changing a display name does not require changing the stable ID.

Typical files, with names determined by the generated scaffold:

```text
ImagePassthrough/
├── CMakeLists.txt          # Target, platforms, dependencies and runtime files
├── *.hpp / *.cpp          # Declaration, implementation and registration
├── method_*.ini           # User options and UI metadata
├── manifest.json          # ID, label, ports, group, author and version
├── posdk.tests.json       # Test plan; the Test tab can create a missing one
├── posdk-marketplace.json # Publication contract and distribution model
├── install.sh             # Target-platform installation recipe
└── README.md              # Purpose, setup, example, limits and dependencies
```

The scaffold is not a finished algorithm. The source `manifest.json` is distinct from the build-generated runtime sidecar `posdk_plugin_<ID>.posdk.json`.

## 3. Implement the logic and INI options in IDE

Open **IDE → Integrated**. For the pass-through example, retain the generated constructor, `Run()` signature and final `REGISTRATION_PLUGIN(...)`. Replace only the body of `Run()` with:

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

This example forwards the input data; it does not extract features or modify images. It verifies the scaffold, ports and execution integration. Implement your algorithm using the input interfaces, create the declared outputs, and add algorithm tests.

Put user options in the matching INI section, for example `[method_image_passthrough]`. Describe them with `# @name`, `# @type`, `# @range` and other metadata. Ordinary Method ports come from Manifest `input_types` / `output_types`; declarations, code and actual output must agree.

For a Data plugin use the generated `DataIO` scaffold and [Data interfaces](data_plugins.md). See [Method interfaces](method_plugins.md) for processing steps.

## 4. Build, refresh and try a small workflow

1. Save source, click **Rebuild** in IDE, and inspect the build output.
2. After a successful build, refresh **Modules** and locate the plugin in its Group. Generating files without a successful build does not make a module runnable.
3. In a separate small workflow, add a dataset loader and the new Method. Connect the loader's `data_images` to the Method's `data_images` input.
4. Connect a downstream step that accepts `data_images`, such as the built-in feature extraction/matching module, or inspect/export supported data with Output Control. An image output cannot satisfy a `data_matches` input.
5. Save the workflow with its companion configuration directory, run it, and verify node completion and downstream input.

Optional CLI build uses the same contract. Substitute the generated source directory and target:

```bash
"$POSDK_CLI" plugin build \
  --source "$POSDK_SDK/plugins/methods/ImagePassthrough" \
  --build-dir "$POSDK_SDK/build-image-passthrough" \
  --sdk-root "$POSDK_SDK" \
  --target method_image_passthrough
```

## 5. Test loading and algorithm behavior separately

Open **Plugins → Plugin Test & Release → Test** and select the Method/Data plugin.

1. Run **Quick Test**. Use **Create & Quick Test** for a legacy plugin with no plan; preserve an existing plan.
2. Inspect individual task results, reports and logs. When the active generation is stale, the workbench builds and activates the current binary before testing. Rely on the actual report.
3. `runtime_contract` proves identity, ABI, architecture, resources and safe loading. **It does not prove algorithm accuracy or performance.**
4. Add a deterministic workflow or GTest case for algorithm behavior. Use Standard, Benchmark or Security as needed. Pin test-resource versions, sizes and SHA-256 hashes.
5. Retest the candidate after changing source, resources, targets or the plan.

See [Plugin Test & Release](plugin_test_lab.md).

## 6. Choose a distribution model and run preflight

Switch to **Release** in the same workbench and verify the selected plugin.

| Model | User-facing materials | Publisher requirements |
|---|---|---|
| Closed plugin + closed dependencies | Signed binaries and applicable licenses/notices | Complete installation and runtime closure |
| Closed plugin + open dependencies (recommended) | Plugin binary plus public dependency disclosure | `deps/README.md` with source URLs, pinned versions/revisions, SHA-256, licenses and installation steps |
| Open plugin + open dependencies | Complete source and recipes, plus signed binary package | Clean committed source fixed to a Git revision |

Complete the README, author, email, Group, version, supported targets and third-party notices. Explain code, models and external programs separately; integration authorship does not replace upstream authorship.

Click **Run release preflight** and inspect the diagnostics and full log. Recheck after switching the plugin or model.

Python/model plugins need their own pinned environment. External executables use the signed installer and verified configuration bindings. See the [full plugin guide](plugin_guide.md) for the technical contracts.

## 7. Validate and create a signed package

After trusted tests and the selected release preflight pass, click **Validate & Package .pospkg**.

- Outputs are `<plugin-id>-<version>-<system>-<architecture>.pospkg` and `.sha256`.
- Each package targets one system/architecture. A macOS arm64 check does not verify Linux or x86_64.
- Publisher signatures use Ed25519. Distribute the public key, retain and back up the private key, and never publish it.
- Installation runs the signed package-internal `install.sh`. A manually zipped `.dylib` is not a Marketplace package.

Before upload, install the signed package in a separate test directory and run a small example:

```bash
"$POSDK_CLI" plugin validate /path/to/plugin.pospkg \
  --public-key /path/to/publisher-key.pem
"$POSDK_CLI" plugin install /path/to/plugin.pospkg \
  --home /path/to/isolated-plugin-store \
  --public-key /path/to/publisher-key.pem
```

Verify the installer, dependency downloads/builds, configuration bindings, module discovery and actual algorithm execution. Merely opening the archive is insufficient.

## 8. Publish to GitHub first

The **Publication target** section contains account and repository controls:

1. Click **Connect in browser** for GitHub and use the official authorization flow. PoMVG account login is independent.
2. Enter `owner/repository` and choose an existing or new repository.
3. Click **Inspect repository** and check create/append/update, plugin ID and version.
4. Confirm the plan, then click **Publish to GitHub**.
5. Inspect the canonical directory and Release:

```text
owner/PoSDK-plugins/
└── plugins/method_image_passthrough/
    ├── posdk-marketplace.json
    ├── manifest.json
    ├── publisher-key.pem
    ├── install.sh
    ├── README.md
    └── deps/README.md          # Open dependency disclosure

Release: posdk-method_image_passthrough-v0.1.0
Assets:
  method_image_passthrough-0.1.0-macos-arm64.pospkg
  method_image_passthrough-0.1.0-macos-arm64.pospkg.sha256
```

Never replace a published version with different package bytes. Increase the version, rebuild, retest, package and verify installation. Preserve publisher-key continuity.

The terminal/SSH equivalent is the generated `./publish.sh`, which retains repository-plan confirmation and the posdk.net device-code authorization flow.

## 9. Register the plugin in posdk.net Marketplace

After GitHub upload:

1. Connect your **PoMVG account** in Release or through **Help → PoMVG Account**. A valid persisted Keychain login can be reused.
2. Click **Publish to posdk.net**. The service validates the repository directory, ID, version, Group, key, targets, assets and SHA-256.
3. For manual registration, use **Publish in browser** and submit the canonical directory on the repository's default branch:

```text
https://github.com/owner/PoSDK-plugins/tree/main/plugins/method_image_passthrough
```

4. Terminal `publish.sh` asks you to verify the one-time 12-character code and plugin ID in a browser before approving publication.
5. Inspect the listing's name, README, Group and version. A GitHub Release alone is not Marketplace registration.

## 10. Check the user's installation route

In a separate user environment open **Plugins → Install & Manage Plugins → Marketplace**. Install the plugin and verify dependencies, automatic configuration bindings, discovery in Modules and execution of the example workflow.

| Symptom | Check first |
|---|---|
| Develop/Test tools are missing | Developer edition and enabled tools |
| Plugin absent from Modules after generation | Successful build, refresh, ID and target compatibility |
| Quick passes but results are wrong | Algorithm coverage, inputs and options |
| Package action is disabled | Trusted test for the current plugin and preflight for the current model |
| GitHub upload succeeds but listing is absent | posdk.net registration and returned diagnostics |
| Installation fails | Target, SHA-256, publisher key, installer log and dependency closure |
| Paths fail after moving computers | Reinstall the matching signed package on the destination |

Continue with [Method interfaces](method_plugins.md), [Data interfaces](data_plugins.md), [GUI extensions](gui_extensions.md), [Test & Release](plugin_test_lab.md) and [Copyright Information](../copyright_tracking.rst).
