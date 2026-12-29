# Recipes

End-to-end patterns built from the `repokit` API. Each recipe is self-contained and assumes `namespace devtools` in the host package.

## 1. Workspace gate under one temporary overlay

Run `check`, `lint`, and uncached tests across a Blood workspace while keeping sibling `.Git` dependencies local:

```blood
pub fn gate(root: str, members: Vec<repokit.BloodMember>) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let workspace = repokit.BloodWorkspace.at(repokit.Repository.at(root), "src", members.clone())
    workspace.plan()
        .then(workspace.check())
        .then(workspace.lint())
        .then(workspace.test(true))
        .run()?
}
```

Callers get the first failing command's exit code. Manifests are restored byte-for-byte before the function returns.

## 2. Derive a workspace from a `Monorepo`

Keep project definitions in one place and let `Monorepo` derive both change selection and workspace overlays:

```blood
pub fn monorepo(root: str) -> repokit.Monorepo {
    repokit.Monorepo.new(
        repokit.Repository.at(root),
        repokit.ProjectGraph.of([
            repokit.Project { id: "alpha", name: "alpha", dir_name: "alpha", path: "src/alpha", kind: .BloodPackage, is_submodule: true },
            repokit.Project { id: "beta", name: "beta", dir_name: "beta", path: "src/beta", kind: .BloodPackage, is_submodule: true, depends_on: ["alpha"].to_vec() },
            repokit.Project { id: "docs", name: "docs", dir_name: "docs", path: "web/docs", kind: .ScriptSite, is_submodule: true },
        ].to_vec()),
        [
            repokit.WatchGroup { name: "tooling", paths: ["tools", "repokit", "workspace.blood"].to_vec() },
            repokit.WatchGroup { name: "repo", paths: ["justfile", "workspace.blood"].to_vec() },
        ].to_vec(),
    )
}

pub fn workspace_gate(root: str) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let workspace = monorepo(root).blood_workspace("src")
    workspace.run(workspace.test(true))?
}
```

## 3. Persistent overlay CLI handler

Map `OverlayAction` (which derives `cli.Value`) to workspace overlay methods:

```blood
pub fn run_overlay(root: str, action: repokit.OverlayAction, members: Vec<repokit.BloodMember>) -> u8 needs { repokit.FsProcessStdio } fails { std.sys.IoError, std.Malformed } {
    let workspace = repokit.BloodWorkspace.at(repokit.Repository.at(root), "src", members.clone())
    match action {
        .On => {
            let changed = workspace.overlay_on()?
            std.sys.Stdio.write_out(std.bytes.of_str(if changed { "overlay: on\n" } else { "overlay: already active\n" }))?
            0u8
        },
        .Off => {
            let _ = workspace.overlay_off()?
            std.sys.Stdio.write_out(std.bytes.of_str("overlay: off\n"))?
            0u8
        },
        .Restore => {
            let _ = workspace.overlay_off()?
            std.sys.Stdio.write_out(std.bytes.of_str("overlay: restored\n"))?
            0u8
        },
        .Status => {
            std.sys.Stdio.write_out(std.bytes.of_str("overlay: ${workspace.overlay_status()?.as_str()}\n"))?
            0u8
        },
    }
}
```

## 4. Run only affected packages

Combine Git change collection, dependency propagation, and watch groups:

```blood
pub fn affected_gate(root: str) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let mono = monorepo(root)
    let affected = mono.affected()?
    let workspace = mono.blood_workspace("src")
    let plan = workspace.plan()
    let has_packages = false
    for project in mono.graph.topological_order() {
        if project.kind == .BloodPackage && affected.project_ids.contains(project.id) {
            plan = plan.then(workspace.blood("test ${project.dir_name}", project.dir_name).with_args(["test", "."]))
            has_packages = true
        }
    }
    if has_packages {
        let code = plan.run()?
        if code != 0u8 { return code }
    }
    if affected.has_watch_group("tooling") || affected.has_watch_group("repo") {
        let code = mono.repository.blood("tooling tests").with_args(["test"]).run()?
        if code != 0u8 { return code }
    }
    if affected.has_project("docs") {
        let site = repokit.ScriptProject.bun(mono.repository, "web/docs")
        let code = site.script("check").run()?
        if code != 0u8 { return code }
    }
    0u8
}
```

## 5. Generate and validate a package lock

Use `BloodLockPolicy` and `BloodPackageLock` to validate a manifest, generate a lock in an isolated copy, validate the result, and write only when changed:

```blood
pub fn lock_package(
    repo: repokit.Repository,
    package_dir: str,
    package_name: str,
    policy: repokit.BloodLockPolicy,
) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let manifest_path = std.path.join(repo.path(package_dir), "package.blood")
    if !std.sys.Fs.exists(manifest_path)? {
        std.sys.Stdio.eprintln("lock-package: missing ${manifest_path}")
        return 1u8
    }
    let manifest = std.sys.Fs.read_text(manifest_path)?
    if policy.validate_manifest(manifest) is .Some(reason) {
        std.sys.Stdio.eprintln("lock-package: ${manifest_path}: ${reason}")
        return 1u8
    }
    let version = repokit.BloodManifest.from(manifest).version() ?? ""
    if version.is_empty() {
        std.sys.Stdio.eprintln("lock-package: could not read package version")
        return 1u8
    }
    let generated = repokit.BloodPackageLock.at(repo, package_dir, package_name).generate()?
    if generated.code != 0u8 {
        if !generated.error.is_empty() { std.sys.Stdio.eprintln("lock-package: ${generated.error}") }
        return generated.code
    }
    if policy.validate_lock(manifest, generated.lock_text) is .Some(reason) {
        std.sys.Stdio.eprintln("lock-package: generated lock ${reason}; refusing to write it")
        return 1u8
    }
    let lock_path = std.path.join(repo.path(package_dir), "package.lock")
    let _ = repokit.write_text_if_changed(lock_path, generated.lock_text)?
    0u8
}
```

Example policy:

```blood
let policy = repokit.BloodLockPolicy {
    required_urls: ["https://github.com/example/alpha.git"].to_vec(),
    require_manifest_tags: true,
    reject_local_paths: true,
}
```

## 6. Release artifact, checksum, and WinGet manifests

Package a staged executable, verify its checksum entry, and render Windows installer manifests:

```blood
pub fn package_release(
    repo: repokit.Repository,
    version: str,
    stage: str,
    output: str,
    template_dir: str,
    manifest_output: str,
    winget_files: [str],
) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let platform = repokit.TargetPlatform.detect_host(repo)? ?? {
        std.sys.Stdio.eprintln("release: unsupported host")
        return 1u8
    }
    let artifact = repokit.ReleaseArtifact {
        repository: repo.clone(),
        product: "app",
        version: version.clone(),
        platform: platform.clone(),
        staging_dir: stage.clone(),
        output_dir: output.clone(),
        license_source: repo.path("LICENSE"),
        checksum_file: std.path.join(output, "SHA256SUMS.txt"),
    }
    let result = artifact.package()?
    if result.code != 0u8 {
        if !result.message.is_empty() { std.sys.Stdio.eprintln("release: ${result.message}") }
        return result.code
    }

    let windows = repokit.TargetPlatform.named("windows-x86_64", .Zip, ".exe")
    let digest = repokit.ArtifactDigest {
        repository: repo.clone(),
        artifact_name: windows.archive_name("app", version),
        explicit_sha256: "",
        archive_path: "",
        checksum_file: result.checksum_file,
    }.resolve()?
    if !digest.error.is_empty() {
        std.sys.Stdio.eprintln("render-winget: ${digest.error}")
        return 1u8
    }

    let rendered = repokit.WinGetManifestSet {
        repository: repo.clone(),
        template_dir: template_dir.clone(),
        output_dir: manifest_output.clone(),
        files: winget_files.to_vec(),
        version: version.clone(),
        sha256: digest.sha256,
    }.render()?
    if rendered.code != 0u8 {
        std.sys.Stdio.eprintln("render-winget: ${rendered.message}")
        return rendered.code
    }
    0u8
}
```

## 7. Disposable Homebrew tap test

Exercise a formula in a temporary local tap and clean up on failure:

```blood
pub fn test_homebrew(repo: repokit.Repository, formula_relative: str, temp_path: str) -> u8 needs { repokit.Tooling } fails { std.sys.IoError } {
    if !repokit.command_exists("brew", repo.root) {
        std.sys.Stdio.eprintln("test-homebrew: brew is not available")
        return 1u8
    }
    let tap = repokit.HomebrewTap.at(repo, "example/local-test", "app", temp_path)
    if tap.formula_is_installed()? {
        std.sys.Stdio.eprintln("test-homebrew: app is already installed; uninstall it first")
        return 1u8
    }
    errdefer { let _ = tap.cleanup() }
    let formula = repo.path(formula_relative)
    let code = tap.prepare(formula)?
    if code != 0u8 { return code }
    let code = tap.install()?
    if code != 0u8 { return code }
    let code = tap.test()?
    if code != 0u8 { return code }
    let code = tap.installed_program()?.with_args(["--version"]).run()?
    let _ = tap.cleanup()
    code
}
```

## 8. Linux container build with cached Blood toolchain

Ensure the container runtime and cached toolchain are ready, then build for both Linux architectures:

```blood
pub fn build_linux_artifacts(
    repo: repokit.Repository,
    version: str,
    output: str,
    temp: str,
    cache_root: str,
    arm64_digest: str,
    x86_64_digest: str,
) -> u8 needs { repokit.Tooling } fails { std.sys.IoError, std.Malformed } {
    let runtime = repokit.ContainerRuntime { repository: repo.clone(), log_prefix: "release" }
    let ready = runtime.ensure_ready()?
    if ready != 0u8 { return ready }
    let rosetta = runtime.ensure_rosetta()?
    if rosetta != 0u8 { return rosetta }

    let toolchain = repokit.BloodToolchain {
        repository: repo.clone(),
        cache_root: cache_root.clone(),
        version: "<pinned-blood-version>",
        log_prefix: "release",
    }
    let .Some(arm64_dir) = toolchain.ensure_cached(repokit.BloodToolchainTarget {
        platform: "linux-arm64",
        archive_sha256: arm64_digest.clone(),
    })? else {
        std.sys.Stdio.eprintln("release: could not prepare Blood for linux-arm64")
        return 1u8
    }
    let .Some(x86_64_dir) = toolchain.ensure_cached(repokit.BloodToolchainTarget {
        platform: "linux-x86_64",
        archive_sha256: x86_64_digest.clone(),
    })? else {
        std.sys.Stdio.eprintln("release: could not prepare Blood for linux-x86_64")
        return 1u8
    }

    let builder = repokit.LinuxContainerBuilder {
        spec: repokit.LinuxContainerSpec {
            repository: repo.clone(),
            output_dir: output.clone(),
            temp_dir: temp.clone(),
            product: "app",
            version: version.clone(),
            snapshot_excludes: ["./.git", "./.blood", "./src/*/.blood", "./bin"].to_vec(),
            workdir_in_container: "/workspace",
            build_command: "/opt/blood/blood build app.main --release -o /out/stage/app",
            verify_args: "--version",
            verify_expected: version.clone(),
            verify: true,
            log_prefix: "release",
        },
    }
    for target in [
        repokit.LinuxContainerTarget { container_arch: "arm64", platform: "linux-arm64", blood_dir: arm64_dir },
        repokit.LinuxContainerTarget { container_arch: "amd64", platform: "linux-x86_64", blood_dir: x86_64_dir },
    ].to_vec() {
        let code = builder.build(target)?
        if code != 0u8 { return code }
    }
    0u8
}
```

`<pinned-blood-version>` is a placeholder for the version read from the workspace `toolchain:` pin.

## 9. Docs site scripts with forwarded flags

Wrap a Bun script project and run independent smokes in parallel:

```blood
pub fn verify_docs(repo: repokit.Repository) -> u8 needs { repokit.ProcessStdioEnv } fails { std.sys.IoError } {
    let site = repokit.ScriptProject.bun(repo, "web/docs")
    let install = site.install_command().run()?
    if install != 0u8 { return install }
    let build = site.script("build").run()?
    if build != 0u8 { return build }
    repokit.command_plan()
        .then(site.script("smoke").with_args(["--build-apps"]).command())
        .then(site.script("smoke:model").command())
        .then(site.script("smoke:ui").command())
        .run_parallel(3u64)?
}
```

## 10. Custom overlay with lock and rollback

Use `defer` for lock release and `errdefer` to restore backups when a transform fails:

```blood
pub fn with_rewritten_file(
    repo: repokit.Repository,
    overlay: repokit.FileOverlay,
    content: str,
) -> bool needs { repokit.FsProcess } fails { std.sys.IoError } {
    overlay.lock.acquire()?
    defer overlay.lock.release()?
    errdefer { let _ = try overlay.restore_unlocked() }
    if !overlay.begin_unlocked()? { return false }
    let _ = repokit.write_text_if_changed(repo.path("config.txt"), content)?
    overlay.commit_unlocked(.Persistent)?
    true
}
```

## 11. Testing recipes with `provide`

Pure graph and formatting logic needs no services:

```blood
test "affected selection propagates through dependencies" {
    let graph = repokit.ProjectGraph.of([
        repokit.Project { id: "alpha", name: "alpha", dir_name: "alpha", path: "packages/alpha", kind: .BloodPackage },
        repokit.Project { id: "beta", name: "beta", dir_name: "beta", path: "packages/beta", kind: .BloodPackage, depends_on: ["alpha"].to_vec() },
    ].to_vec())
    let affected = graph.select_affected(
        repokit.ChangeSet.from_paths(["packages/alpha/src/a.blood"]),
        Vec.new<repokit.WatchGroup>(),
    )
    assert affected.project_ids == ["alpha", "beta"].to_vec()
}
```

Filesystem workflows use `std.sys.MemFs`:

```blood
test "release checksum upsert is deterministic" {
    provide { std.sys.MemFs } {
        std.sys.Fs.make_dir_all("/dist")?
        let file = repokit.ChecksumFile.at("/dist/SHA256SUMS.txt")
        assert file.upsert("b.tar.gz", "2222")?
        assert file.upsert("a.tar.gz", "1111")?
        assert std.sys.Fs.read_text("/dist/SHA256SUMS.txt")? == "1111  a.tar.gz\n2222  b.tar.gz\n"
    }
}
```

Subprocess behavior uses real system services:

```blood
test "parallel plan returns first non-zero code" {
    provide { std.sys.SystemProcess, std.sys.SystemEnv, std.sys.SystemStdio } {
        let code = repokit.command_plan()
            .then(repokit.Command.new("fail seven", "/bin/sh", "").with_args(["-c", "exit 7"]))
            .then(repokit.Command.new("fail three", "/bin/sh", "").with_args(["-c", "exit 3"]))
            .run_parallel(2u64)?
        assert code == 7u8
    }
}
```
