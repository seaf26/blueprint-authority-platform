# Design readiness and revision evidence localization

## Status

Implementation added; verification is deferred to the bulk phase.

## Scope and current implementation

The Design drawing register passes no locale copy to its discipline readiness panel. That interactive panel hardcodes the five discipline labels, readiness states, freeze/unfreeze confirmations, blocker messages, and API outcomes in English. The drawing register also displays API discipline/status identifiers directly, which leaves values untranslated in Arabic. The revision evidence upload/attach component likewise hardcodes file labels, pending text, and all upload/attach outcomes. Localize these visible strings and known register values through the existing English/Arabic dashboard dictionary and pass the selected locale from the existing server pages.

This is a presentation-only slice. Preserve the freeze/unfreeze APIs, confirmation semantics, command idempotency, request payloads, retry behavior, permission decisions, upload/attach routes, and evidence state transitions.

## Sources of truth

- `specs/052-design-discipline-freeze-g1/brief.md`: five required Design disciplines, freeze blockers, and freeze/unfreeze lifecycle.
- `specs/116-design-revision-evidence-stream/spec.md` and the existing evidence upload/attach route and service for exact revision evidence behavior.
- Existing `dashboardMessages` English and Arabic locale dictionaries and the current Design pages.

## Synthetic data and acceptance identities

- Readiness states and blocker examples are supplied by `LocalDesignRevisionPreviewSeeder.php` and the existing Design feature fixtures. Revision evidence lifecycle cases come from existing Design revision API feature fixtures. No new seed, record, or credential is required.
- Use the existing role mapping in `apps/web/src/server/auth/preview-login.mjs` and local Design preview seeders only when their current guards and grants satisfy the route. The Design preview seeder uses private `DESIGN_PREVIEW_PASSWORD` or its existing `SITE_PREVIEW_PASSWORD` fallback. Never store password values in this repository.
- Freeze and unfreeze walkthroughs require an already-authorized Owner CEO or appointed Consultant Project Director. Evidence upload requires its existing Design write grant. If a preview identity lacks authority, record that browser case for the bulk phase; do not widen grants for this localization slice.

## Acceptance criteria

1. Discipline labels, readiness states, summary, loading/access errors, freeze/unfreeze buttons and pending labels, confirmations, success/failure messages, and blocker explanations (including the known revision/comment states) are localized in English and Arabic.
2. Revision evidence file label, upload/attach/retry actions, pending state, partial-upload state, and all existing API result/error messages are localized in English and Arabic.
3. Both interactive components receive locale copy from the existing page dictionary; Arabic content has `lang="ar"` and RTL direction, while project, drawing, revision, file, and API identifiers remain readable.
4. Known Design discipline and drawing status enum values in the drawing register are translated; titles, scales, drawing numbers, and unknown identifiers remain as supplied.
5. The existing five-discipline mapping, commands, payloads, permission boundaries, idempotency keys, and evidence lifecycle remain unchanged.
6. Existing accessible status announcements and disabled/pending behavior are preserved.

## Dependencies and expected files

- Depends on the Design freeze/readiness contract, the revision evidence upload/attach route, and the current English/Arabic dashboard locale dictionary.
- Expected changes: `apps/web/src/lib/i18n/dashboard-locale.ts`, `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/page.tsx`, `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/discipline-readiness.tsx`, `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx`, `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/evidence-upload-form.tsx`, one focused source regression under `apps/web/scripts/`, and this spec/checklist.

## Deferred bulk verification

- Run the focused localization regression, Design web checks, Web lint/typecheck/build, and authenticated English/Arabic browser review.
- Walk ready, missing, frozen, stale, blocked, inaccessible, freeze/unfreeze response, successful upload/attach, partial upload/retry, denied, conflict, and session-expired states with synthetic records.
- Keep D-05/W-03 and all parent tasks open until their complete acceptance criteria pass and the owner reviews the exact result.

## Coding checkpoint — 2026-11-07

- Added bilingual dictionary-backed copy for Design readiness and revision evidence upload/attach states; selected locale is passed from the existing pages. Known revision and comment states returned as freeze blockers are translated while unknown values remain readable. Drawing register discipline and `draft` values use translated labels; authored values remain unchanged.
- Existing workflow calls and state transitions are retained. A source regression was added but not executed. Runtime, browser, and other checks remain deferred.

## UX continuation — 2026-11-10

- Discipline freeze and reasoned reopen confirmations use the shared accessible in-app dialog, localized in English and Arabic with RTL direction. The reopen reason remains required and bounded to 2,000 characters; its count is locale formatted.
- Existing CSRF, exact-version request, and idempotent retry behavior are preserved. Deferred source regressions cover localized confirmation behavior and ensure browser-native prompts are absent.
