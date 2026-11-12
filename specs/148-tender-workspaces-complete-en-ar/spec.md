# Tender workspaces: complete English and Arabic presentation

## Goal

Make the active Contractor document/prequalification and Owner evaluation/recommendation screens consistently usable in English and Arabic, including their document title, language/direction boundary, empty/denied/error copy, clarification actions, and mixed-direction identifiers.

## Current implementation and gaps

- The dashboard shell already positions the Arabic sidebar on the right and passes inherited `dir`, but individual Tender routes do not consistently declare `lang` or their own locale boundary.
- Issued Documents and Contractor Prequalification use locale dictionaries for most visible copy, but have fixed English metadata and page roots without explicit `lang`/`dir`.
- The Committee Clarification inbox and Project Director's clarification answer form contain hard-coded English copy and browser-default date formatting; the issued-documents page does not pass their locale.
- The Owner prequalification evaluator dossier uses `prequalificationReview` for the decision form, but its page states, queue/table/empty/search labels, dates, badges, and summary copy are hard-coded English and the workspace has no locale boundary.
- Evaluation queue, technical-review denial, and committee-recommendation denial pages contain hard-coded or inline bilingual errors and lack explicit locale boundaries in those states. Ready technical review has its own localized root and is not to have workflow logic changed.
- Contractor prequalification and evaluation screen user data includes company references, file-version identifiers, filenames, clarification text, and evidence metadata; these values need direction isolation while remaining unchanged.

## Scope

- Add locale-aware metadata plus explicit `lang`/`dir` boundaries to Issued Documents, Contractor Prequalification, prequalification evaluation, evaluator queue, technical-review denial, and committee-recommendation pages.
- Move all hard-coded UI copy in `TenderReviewWorkspace`, `TenderCommitteeClarificationInbox`, and `TenderClarificationAnswer` into the existing English/Arabic dashboard dictionaries. Pass the current locale to those child components.
- Format committee clarification dates using the selected locale; keep structured/API enum values unchanged and translate only their visible labels.
- Make the affected content use logical alignment/spacing and `dir="auto"`/`bdi` for mixed-direction user text and opaque identifiers. Do not translate, rewrite, or normalize user-entered content.
- Preserve all existing eligibility, permissions, payloads, exact FileVersion access, sealed financial boundary, idempotency, request handling, and workflow rules.
- No API, OpenAPI, database, seed, account, password, email, financial opening, signature, payment, or production changes.

## Synthetic data and acceptance identity

- **Contractor data source:** `apps/api/tests/Feature/Tender/TenderRegistrationTest.php`, `TenderPrequalificationSubmissionTest.php`, and `TenderIssuedDocumentsReadTest.php` build disposable synthetic companies, published packages, registrations, submission attempts, and clarification records. API actors authenticate with `Passport::actingAs`; there are no reusable test passwords.
- **Owner evaluator data source:** `apps/api/tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` and `TenderIssuedDocumentsReadTest.php` provide synthetic evaluator grants, submitted evidence FileVersions, and decision cases. Existing exact-file routes remain the only preview source.
- **Local browser identities:** use the existing local login page's **Sign in as Contractor** or **Sign in as Owner** preview action, backed by the corresponding guarded local preview seed/configuration. A role button does not imply that a Tender-specific grant or unregistered/open package exists. Use only current local synthetic records; if a required grant or record is missing, leave that browser case pending for the bulk phase instead of changing local grants/data during this UI task.
- Passwords stay in ignored local environment configuration and must not appear in this spec, source, or tool output.

## Acceptance criteria

1. Each affected route declares the active `lang` and `dir` for ready, empty, denied, inaccessible, and unavailable page states; Arabic stays RTL and the existing right-side sidebar behavior is unchanged.
2. Browser document titles for Issued Documents and Contractor Prequalification follow the active locale; remaining affected pages have localized metadata when they define metadata.
3. No end-user UI copy remains hard-coded English in the three scoped clarification/evaluator components or their scoped page error branches. Both dictionaries provide semantically equivalent labels/messages.
4. Clarification content and responses remain as entered and display with natural direction; dates use the active locale. IDs, MIME types, file names, and opaque refs remain readable in LTR/auto isolation.
5. Queue decisions remain Pass/Fail against the existing exact package requirements version. No score, price, ranking, award, permission, request payload, or API behavior is introduced or changed.
6. Existing preview actions continue to target exact FileVersions through the same authenticated BFF routes.
7. In the bulk phase, add or update per-page source regression material for locale boundaries and key copy sources, then execute it with the rest of the deferred verification.
8. All focused API/Web tests, lint, typecheck, build, contract checks, and authenticated EN/AR browser walkthrough remain deferred to the bulk verification phase.

## Dependencies and expected files

- Depends on existing Tender registration/prequalification contracts in `specs/057-tender-registration-runtime/`, `specs/060-tender-qualification-runtime/`, and current PL-04 exact-file routes.
- Pages: `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx`, `prequalification/page.tsx`, `evaluation/page.tsx`, `evaluation/technical/page.tsx`, and `evaluation/recommendation/page.tsx`.
- Components: `documents/tender-committee-clarification-inbox.tsx`, `documents/tender-clarification-answer.tsx`, and `evaluation/tender-review-workspace.tsx`; any relevant logical-layout changes in `prequalification/workspace.tsx`.
- Copy: `apps/web/src/lib/i18n/dashboard-locale.ts`.
- This spec and `tasks.md`; no tracker status or accepted evidence pin changes.

## Deferred bulk verification

- Add and run focused Web source tests for page language boundaries, translated error states, and clarification copy/date formatting only after the current implementation batch is complete.
- Run Tender API regressions only as part of the full bulk suite; this task must not change their contracts or data behavior.
- Run Web foundation tests, changed-file lint, TypeScript typecheck, and production build.
- Walk Contractor Issued Documents/Prequalification/Clarification and Owner Evaluation/Recommendation screens in English and Arabic. Cover ready, empty, denied, unavailable, dates, file previews, and retry/error states where local synthetic records allow.
- Keep Tender parent tasks open until complete module acceptance, bulk evidence, and Owner review.
