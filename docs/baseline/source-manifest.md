# Source and license manifest

| Source | Pinned revision / version | License | Use in this repository |
| --- | --- | --- | --- |
| Laravel skeleton | `laravel/laravel` v13.11.0; framework resolved to v13.38.0 in `apps/api/composer.lock` | MIT | API bootstrap |
| Studio Admin | `arhamkhnz/next-shadcn-admin-dashboard` `39cbc8fd717716bf7f9a5416a1cf65f0dae1d00f` (2026-10-21, `chore: update biome version`) | MIT; notice retained at `apps/web/LICENSE` | Web shell, components, layout and theme authority |
| shadcn CSS | npm package `shadcn` v4.22.1, `dist/tailwind.css` SHA-256 `4c371f7a1ff5d219ae2f7ff28bd256b4346fd546fe46fbae22092e57db2f0fae` | MIT; notice retained at `apps/web/src/styles/vendor/shadcn-LICENSE.md` | Exact self-contained stylesheet at `apps/web/src/styles/vendor/shadcn-tailwind.css` |

The web source was fetched directly at the listed immutable commit; the MIT notice matches upstream. Its package lockfile remains in `apps/web/package-lock.json`, with a Node 22 engine declaration. The imported `shadcn/tailwind.css` was copied byte-for-byte into this repository with its MIT notice, allowing removal of the `shadcn` generator CLI dependency after a scoped audit found seven high advisories in that dependency tree. The shell still uses the approved upstream components and theme. Its demo-only authentication display handler and analytics route are removed/disabled, and the upstream Google Tag Manager script is removed; no credentials are collected by the preview screens.
