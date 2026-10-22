# Prior state and local environment — 2026-10-22

## Repository isolation

- Fresh target: `/Volumes/M2/HomeData/Desktop/Construcation Project/blueprint-authority-platform`; absent immediately before initialization.
- Branch: `codex/pl-00-foundation`; no remote configured or publication attempted.
- Parent directory: writable, not a Git worktree.
- Preserved historical prototype: `/Volumes/M2/HomeData/Desktop/Construcation Project/blueprint-authority-app`, branch `codex/blueprint-authority-mvp`, HEAD `c02d160042dfaa8839fcd839595afdeb0a9457b7`; its untracked files were not copied.
- Explicitly excluded sibling workspace: `/Users/seafgamel/Documents/Construction Project`, an unborn `main` repository with untracked files; it was not initialized or modified.

## Observed environment

- PHP 8.3.29 with `pdo_mysql`, `mysqli`, and `mysqlnd`.
- Composer 2.10.2; default Node 20.20.2/npm 10.8.2; compatible local Node 22.23.2/npm 10.9.8; pnpm 10.34.3; Git 2.50.1.
- Docker 29.1.3 and Compose 2.40.3 were responsive in preflight.

The disposable local bootstrap pins the available MySQL image digest (`mysql:8.0`, digest `sha256:7dcddc01f13bab2f15cde676d44d01f61fc9f99fe7785e86196dfc07d358ae2b`) and Redis image digest (`redis:latest`, digest `sha256:0c341492924cad6f5483f9133e43bd6c51ecdecbcadfac5b51657393b6a7936c`). Hosted CI retains maintained version tags for its ephemeral service images.

The selected web lockfile includes `cn@0.5.0`, which declares Node `>=22`; use Node 22 for web install/build checks. The implementation rechecks runtime/database/worker verification separately. No credentials or active provider configuration are recorded here.
