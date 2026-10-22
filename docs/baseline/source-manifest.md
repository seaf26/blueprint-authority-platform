# Source and license manifest

| Source | Pinned revision / version | License | Use in this repository |
| --- | --- | --- | --- |
| Laravel skeleton | `laravel/laravel` v13.11.0; framework resolved to v13.38.0 in `apps/api/composer.lock` | MIT | API bootstrap |
| Studio Admin | `arhamkhnz/next-shadcn-admin-dashboard` `39cbc8fd717716bf7f9a5416a1cf65f0dae1d00f` (2026-10-21, `chore: update biome version`) | MIT; notice retained at `apps/web/LICENSE` | Web shell, components, layout and theme authority |

The web source was fetched directly at the listed immutable commit. Its package lockfile remains in `apps/web/package-lock.json`. Its demo-only authentication display handler and analytics routes are removed/disabled by this foundation; no upstream analytics or credentials are used.
