# Implementation plan

1. Add an exact transmittal-file retrieval operation and scoped repository lookup. Resolve only IDs listed by the immutable issue snapshot or the exact cover-letter field, then verify original file metadata, checksum and private object existence.
2. Revalidate active Owner authority, project grant, reviewer role/permission, receipt, and reviewer assignment on every request. Record start/completion using the existing `design_audits` delivery conventions; keep denied outcomes closed and unaudited.
3. Add an authenticated API byte-stream route, same-origin BFF proxy route, and frontend typed helper. Return no storage references or upstream credentials to the browser.
4. Add client preview controls to the assigned review queue with a strict byte limit, supported media signature checks, localized labels/errors, and direct download fallback.
5. Localize the review page and receipt form in EN/AR, including language/direction and date rendering, without adding review decisions or SLA behavior.
6. Extend the synthetic Design preview seeder and local preview sign-in shortcut with the dedicated Owner reviewer identity/grant. Do not run the seeder or checks in this coding phase.
