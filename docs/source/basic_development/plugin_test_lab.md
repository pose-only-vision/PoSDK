# Plugin Test & Release

Use **Plugins → Plugin Test & Release** in PoMVG Developer. The **Test** tab validates the current candidate; **Release** selects the distribution model, checks publication readiness, signs packages and provides explicit GitHub/Marketplace actions.

For the complete first-plugin walkthrough, start with [Develop a plugin in the GUI and publish it to Marketplace](plugin_gui_tutorial.md). This page explains the testing and release contracts in more detail.

## 1. Quick start

1. Finish a Developer or standalone plugin build and refresh Modules.
2. Open the workbench and select the plugin in the Method/Data tree. A node's Configuration panel can open the workbench for that exact plugin.
3. Select **Quick**, inspect its tasks, and click **Quick Test**. For a missing plan choose **Create & Quick Test**.
4. Inspect each task's status, **View report**, and the diagnostic log. A green process exit without trusted evidence is not a test pass.
5. Add algorithm coverage, then use **Release** for packaging.

The workbench stages the exact current immutable plugin generation and checks its identity, target, ABI and resource closure. If the active generation is stale, Quick Test and Run selected request the linked Developer build once, activate the result and retry the selected cases. A failed build remains a failure; the workbench never silently tests the previous binary.

Build, discovery and execution run asynchronously. Closing is disabled while the relevant build/test/release operation is active. Every attempt has an owner-only diagnostic log; preserve it when investigating a failure.

## 2. Test plans and older plugins

The source plan is `posdk.tests.json`. **Create & Quick Test** creates a non-destructive starter plan for a plugin with no plan. It does not replace a malformed or existing plan.

A minimal compatibility plan has this shape; use the actual registered plugin ID:

```json
{
  "schema_version": 1,
  "plugin": {"id": "my_plugin", "kind": "method"},
  "resources": [],
  "profiles": {"quick": ["runtime_contract"]},
  "cases": [{
    "id": "runtime_contract",
    "title": "Runtime compatibility",
    "driver": "snapshot",
    "timeout_seconds": 30,
    "repeat": 1,
    "seed": 31
  }]
}
```

`runtime_contract` establishes **identity, ABI, architecture, dependency/resource compatibility and safe loading**. It does not establish accuracy, robustness or performance. A starter-only plan must not be described as algorithm validation.

## 3. Add algorithm tests

Choose a driver that exercises the actual implementation:

| Driver | Intended evidence |
|---|---|
| `snapshot` | Exact-generation loading and runtime contract |
| `workflow` | Deterministic execution with declared inputs, outputs and evaluator/profiler evidence |
| `gtest` | Native assertions with trusted GTest XML and snapshot attestation |

For standalone native tests, use the Developer SDK's `posdk_add_plugin_gtest(...)` helper. It provides the attested main and stable output path; do not supply `gtest_main` or substitute a program that merely writes a success JSON.

```cmake
posdk_add_plugin_gtest(
    TARGET test_my_plugin
    PLUGIN_ID my_plugin
    PLUGIN_KIND method
    PLUGIN_TARGET my_plugin
    SOURCES tests/my_plugin_test.cpp
    LINK_LIBRARIES my_plugin PoSDK::po_core
)
```

The executable is generated at `output/bin/plugin-tests/test_my_plugin` under the build root. A plan can bind it to a functional, accuracy, benchmark or robustness case. Keep assertions independent of the implementation, deterministic and meaningful for the claimed behavior.

A workflow case must bind its project, configuration and resource fixtures. Evaluator/Profiler evidence is checked against the declared execution set and thresholds. Case titles alone do not create accuracy evidence.

## 4. Profiles and selected tasks

| Profile | Use |
|---|---|
| Quick | Fast, fixed-seed runtime and small algorithm checks |
| Standard | Broader deterministic scenario coverage |
| Benchmark | Structured timing/accuracy evidence with declared thresholds |
| Security | Explicitly bound robustness scenarios in the trusted Developer environment |

The task table describes what each case validates and lets you select a subset. **Run selected** executes those cases in declared plan order; unselected cases are not represented as passed. Changing the profile, plugin or selection changes the execution contract.

Host Security is a trusted Developer robustness environment, not a hostile-native-code sandbox. Test untrusted native plugins in a disposable macOS VM.

## 5. Resources

Keep fixtures relative to the plan/source root, regular, size-bounded and SHA-256 pinned. Declare the exact files used by workflow and GTest cases. Resources and executable paths may not escape their allowed roots.

Use the SDK resource commands to add, list or synchronize fixture metadata; inspect changes before accepting a new hash. Do not "repair" a failed check by silently dropping a fixture or changing a threshold.

## 6. Results and reports

The runner verifies process exit, execution-set agreement, exact snapshot attestation and the driver's structured evidence. GTest cases require valid XML; workflow cases require completion and their declared evaluator/profiler evidence. Exit code zero alone is insufficient.

**View report** displays a self-contained, script-free HTML report rendered from the validated report object. **Show in Finder** opens the raw JSON/JUnit/log directory separately. Viewing a report does not change pass/fail evidence.

Report scope matters: a runtime check does not become an algorithm test, and cache replay does not become a fresh inference benchmark. A test on one operating system/architecture does not certify another target.

## 7. Common failures

| Symptom | Action |
|---|---|
| Current build/generation mismatch | Inspect the automatic build log; rebuild the selected plugin rather than using a stale binary |
| Empty profile or selection | Define cases for that profile and select an executable set |
| GTest executable missing | Build the helper's stable per-plugin test target and check the declared path |
| Source/model/Python identity mismatch | Restore the pinned runtime and checkpoint instead of using ambient packages or an algorithm fallback |
| Process succeeds but task fails | Inspect missing/malformed evidence, XML, thresholds, snapshot or execution-set diagnostics |
| Real inference has never run | Add a genuine model/backend test; imports or dummy matches do not validate the model |

## 8. CLI and CI

The CLI uses the same plan and trusted runtime machinery. For example:

```bash
posdk plugin test \
  --plan ./posdk.tests.json \
  --profile quick \
  --build-dir ./build \
  --plugin-binary ./build/plugins/methods/posdk_plugin_my_plugin.dylib \
  --results-dir ./test-results
```

Use `.so` or `.dll` on the corresponding target. If the tools cannot be discovered, provide the Developer distribution's `--runner`, `--test-runner` and `--snapshot-helper` paths; see `posdk plugin test --help`. Ordinary consumers do not provide the trusted Developer testing environment.

Keep JSON/JUnit, logs, fixture hashes and candidate package hashes with CI artifacts. Test the same candidate you later sign and install.

## 9. Release tab

### 9.1 Distribution models

- `closed_plugin_closed_dependencies`: sources stay private; retain the full runtime closure and applicable redistribution/license notices.
- `closed_plugin_open_dependencies` (recommended): keep plugin source private and publish dependency source URLs, pinned revisions/versions, hashes, licenses and recipes in `deps/README.md`.
- `open_plugin_closed_dependencies`: publish `src/` only; keep dependency source private.
- `open_plugin_open_dependencies`: publish the complete clean committed source and dependency recipes.

The model is signed into the target-specific package. Source openness does not replace compatibility, installation or algorithm validation.

### 9.2 Packaging gates

Select the plugin and model, then run **Run release preflight**. Formal packaging is available only when the current plugin's trusted test and the selected model's preflight pass. Switching either invalidates readiness.

**Validate & package .pospkg** reuses `prepare-release → publisher-init → audit-release → release`. The result contains the signed native binary, manifests, configuration/resources, `install.sh` and declared installer resources. Each package is for one system/architecture. Never package a Developer build directory by manually zipping it.

The installer runs from the signed package, creates plugin-private dependencies, emits a validated installation report and returns only declared configuration bindings. Python/model runtimes and external executables need pinned versions/hashes and a real backend smoke test. Validate and install the package in a separate test store before upload.

### 9.3 AI packaging assistance

**AI packaging assistance** provides the selected model, bounded source scope and diagnostic output to the built-in Agent. It may repair the selected plugin, installer, dependency recipe, tests and release contract and run checks. It cannot bypass the gates or implicitly upload a GitHub Release.

### 9.4 GitHub and posdk.net publication

The publication target area separates the two accounts:

1. Connect GitHub using the official browser authorization flow, enter an existing/new `owner/repository`, and **Inspect repository**.
2. Review create/append/update before explicitly clicking **Publish to GitHub**. Shared repositories contain `plugins/<plugin-id>`; Release tags are `posdk-<plugin-id>-v<version>`. Upload the signed `.pospkg` and `.sha256`. A different asset hash requires a new version.
3. Connect the PoMVG account through browser PKCE and the one-time callback. The GUI keeps its token in the system Keychain; GitHub credentials are not shared.
4. After GitHub publication, click **Publish to posdk.net** to register/update the listing. The website still checks identity, Group, model, platforms, public materials, key, Release and SHA-256. **Publish in browser** is the manual registration route.
5. The terminal counterpart is the generated `publish.sh`; its posdk.net device flow requires verification of the 12-character code and plugin ID. Its scoped token permits one publication and is revoked after success.

Every external write remains an explicit publication action. Completing the tutorial or generating a package does not publish a plugin. Follow the [GUI walkthrough](plugin_gui_tutorial.md) for the complete sequence, including user installation verification.


## Publication directory policy

Select plugin-source and dependency-source visibility independently; preserve
that choice in Marketplace metadata and the signed `distribution.model`:

| Model | `src/` | `deps/` |
| --- | --- | --- |
| `closed_plugin_closed_dependencies` | omit | omit |
| `closed_plugin_open_dependencies` | omit | include |
| `open_plugin_closed_dependencies` | include | omit |
| `open_plugin_open_dependencies` | include | include |

`src/` contains only the selected plugin's source for this exact release,
including its CMake files, configs and runtime scripts. Accept a legacy flat
plugin or an existing `src/` layout. Open-plugin publication requires a clean,
committed **selected source subtree**; it may live in a private monorepo. Never
require committing or pushing sibling plugins or the whole SDK. Public `deps/`
contains the redistributable dependency material, pinned source URLs/revisions,
versions, hashes, licenses and build recipes, with a non-empty `deps/README.md`.
Do not copy closed dependency source, credentials, environments, model caches
or build outputs into public `deps/`; document licenses and any source-offer
obligations even when sources remain private. Mixed dependencies must be
reviewed individually before placing their public material in `deps/`.

All four models use the same target-specific signed `.pospkg`, ABI/platform,
loader-closure, installer, temporary Plugin Store, runtime and algorithm gates.
Visibility controls GitHub source disclosure; it does not remove required
private runtime material from the signed installer. Formal release embeds
`deps/posdk-publication.json` as a signed installer resource with the public
file inventory and SHA-256 values. `github-plan` previews that inventory;
`github-publish` checks it against the exact signed package ID, version and
model. If inputs changed, rebuild under a new version; never substitute newer
local sources for an older published version or replace immutable assets.

Always publish from a fresh, isolated checkout of the **destination** repository.
Stage and verify only `plugins/<selected-plugin-id>/`, including deletions when
changing visibility. Reject a staged path outside that directory, symlinks,
private keys and binary/build artifacts. Never push the local `PoSDK_github`
repository, its history, unrelated changes, or any other unpublished plugin.
Generated `publish.sh` and GUI publishing must delegate to this same CLI path.
Do not infer permission to publish another plugin from an earlier publication.

Source plugins from the linked SDK can be selected before their first build.
Quick Test creates a missing starter plan, builds and then applies the trusted
runtime tests. An empty selector asks the developer to link an SDK; it is not
a failed test.
