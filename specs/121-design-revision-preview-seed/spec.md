# Local Design revision evidence preview seed

## Task brief

- **ID:** PL-14 Design preview seed batch; repository spec 121.
- **Owned area:** API local-only preview seed and console command; Web local preview login role and localized label; this specification and its task plan.
- **Required contracts:** spec 116 exact authenticated Design revision evidence stream; spec 120 in-page Design evidence preview; current `PrivateEvidenceObjectStore`; current project Design grant and appointment authorization.
- **Checkout:** `codex/site-grade-d-arabic`, with extensive unrelated pre-existing modifications. Preserve every existing change and limit edits to the new files listed below.
- **Checks:** Source/regression coverage may be added. Run no tests, lint, typecheck, build, browser walkthrough, validators, or diff checks in this batch. Bulk verification is deferred.
- **Next dependency:** a separately scheduled verification batch. No Notion work.

## D-05 decision-role extension

The initial evidence-preview fixture was extended by [D-05 decision preview checkpoint](../165-d05-design-decision-history-checkpoint/spec.md). The same guarded local-only seeder now also maintains a distinct Owner Technical Reviewer with `design.signoff.record` and a distinct Owner CEO with `design.ceo.approve` and `design.ceo.reject`, together with their existing current workspace-read access and local preview role shortcuts. This extension creates no sign-off, CEO decision, receipt, assignment, freeze, or approval record; it only makes the already-authorized workflow testable in sequence. Its exact local role map and deferred verification are owned by spec 165.

The D-06 follow-on in [Design dependency workflow spec](../324-design-dependency-closure/spec.md) adds a separate synthetic Consultant Project Director login with only dependency record/close and Design workspace-read permissions. It expands the guarded preview appointment role set for this same synthetic company and project. It seeds no dependency record or closure, and creates no new authority outside local preview data.

## D-04 comment-workflow extension

The local fixture is further extended by [D-04 local comment preview](../167-d04-design-comment-local-preview/spec.md). It preserves the same synthetic roles, scoped project/discipline context, appointment, and private evidence chain while adding only the existing comment actions required by the current Design comment workspace: the Consultant receives `design.comment.respond` and `design.comment.resolve`; the Owner Technical Reviewer receives `design.comment.raise`, `design.comment.close`, and `design.comment.dispute`. It creates no comment workflow record or business decision and does not bypass the normal issued/received transmittal and reviewer-assignment prerequisites.

## User-visible gap

Spec 120 adds a real revision evidence preview control and same-origin stream route, but it does not provide a reusable authenticated browser identity or durable synthetic PDF in the local API database and private evidence store. Existing Site preview accounts do not have current Design authority, while `LocalSiteAcceptancePreviewSeeder` also writes/reset Design approval-related data and must not be repurposed for this preview.

## Scope

1. Add an independent `php artisan design:preview-seed` command and seeder. It must be idempotent, local-only, and refuse to run unless `APP_ENV=local`, the active connection is MySQL on `blueprint_authority_platform_local`, and its host is loopback (`localhost`, `127.0.0.1`, or `::1`). It must reject all other environments/databases before writing either database or storage data.
2. Require the existing synthetic local Site-team project and Owner account as read-only prerequisites. Do not invoke or change any Site seed command. The required baseline records are project `fb2d6a10-59f9-4ed7-9e02-471d263e8877`, owner company `6df56d0f-d322-4fd6-88cb-2cad446ad643`, and Owner customer account `d3ff46d0-ec08-4728-973a-b863b3424d25`. Refuse if their ownership relationship does not match.
3. Create one Design-only Consultant company/account/login, one project-scoped grant with only `design.workspace.read`, and one current Design appointment for `consultant-discipline-engineer` on the Structural discipline. The D-06 follow-on may add a separate Project Director account with its documented Design dependency actions. The later D-05 and D-04 extensions may maintain only the separate local Owner Reviewer/CEO and documented existing comment-action grants described above. Use the existing Design workspace authorization path unchanged. Do not create a Site appointment, Site grant, Site workflow record, contract, signoff, approval, acknowledgement, comment, dependency record, or business decision.
4. Create a clearly synthetic Structural drawing and one draft revision with an attached immutable FileVersion. Store a small valid synthetic PDF through `PrivateEvidenceObjectStore`, using its object version and checksum in both metadata and revision evidence reference. The private object must be locally stored and never publicly exposed.
5. Add clearly labeled `Design consultant` and `Design Project Director` local login shortcuts that are available only under the existing development, local-host, local API, and preview-password gates. Do not alter the existing Owner, Site Consultant, or Contractor login choices or account semantics.
6. Do not create or modify `.env` files, print or hard-code password values, use production database/storage, or use an arbitrary file locator in the API. The UI continues to use the exact `{projectId, drawingId, revisionId}` evidence route and current server authorization.

## Exact local preview identity and records

| Record | Exact value |
|---|---|
| Login email | `preview.design-consultant@example.test` |
| Login role label | `Design consultant` (account grant role ID `consultant-discipline-engineer`) |
| Login account ID | `c4100000-0000-4000-8000-000000000002` |
| Consultant company ID | `c4100000-0000-4000-8000-000000000001` |
| Project ID | `fb2d6a10-59f9-4ed7-9e02-471d263e8877` |
| Owner company ID | `6df56d0f-d322-4fd6-88cb-2cad446ad643` |
| Owner customer account ID / grantor | `d3ff46d0-ec08-4728-973a-b863b3424d25` |
| Project grant ID | `c4100000-0000-4000-8000-000000000003` |
| Project Director login email | `preview.design-project-director@example.test` |
| Project Director account ID | `c4100000-0000-4000-8000-000000000015` |
| Project Director grant ID | `c4100000-0000-4000-8000-000000000016` |
| Design appointment ID | `c4100000-0000-4000-8000-000000000004` |
| Drawing ID | `c4100000-0000-4000-8000-000000000005` |
| Revision ID | `c4100000-0000-4000-8000-000000000006` |
| FileVersion ID | `c4100000-0000-4000-8000-000000000007` |
| File ID | `c4100000-0000-4000-8000-000000000008` |
| Private object version ID | `design-preview-c410000000000000000000000000000007-v1` |

The revision title/file name must visibly identify the document as synthetic. The revision remains `draft`; this seed does not represent approval or signoff.

## Credentials and login instructions

- The API command prefers `DESIGN_PREVIEW_PASSWORD` when that variable is configured. If it is unset, it falls back to `SITE_PREVIEW_PASSWORD`. The selected value must be at least 16 characters; an explicitly configured empty/short value fails instead of falling back. Both API variables are read from the operator's existing private `apps/api/.env` configuration. Never show or copy a password value in command output, source, or this specification.
- The Web login shortcut reads `LOCAL_PREVIEW_LOGIN_PASSWORD` from the operator's existing private `apps/web/.env.local` configuration. For this Design account, the operator sets that private value to match whichever API variable is selected (`DESIGN_PREVIEW_PASSWORD`, or the fallback `SITE_PREVIEW_PASSWORD`); do not document either value here.
- The operator obtains the values directly from their local private environment configuration. This implementation must not create, edit, or print either environment file or password value.
- Ensure the Web preview setup uses a local `IDENTITY_API_BASE_URL`, then open the local `/auth/v2/login` page and choose the visibly labeled **Design consultant** button. This shortcut is local-only and exchanges credentials server-side through the existing preview login endpoint; credentials are never placed in the browser URL or shown in the UI.
- No Owner login shortcut is required for this fixture. The Consultant is the intended viewer and is authorized only by the seeded current project grant plus Design appointment.

## Seed and reset behavior

- Exact command: from `apps/api`, run `php artisan design:preview-seed`.
- Seeding is idempotent: exact existing preview-owned rows and a private object whose checksum matches are accepted; ID, email, ownership, or metadata collisions with different values fail closed without rewriting unrelated records.
- Create the local private object with the existing `PrivateEvidenceObjectStore` abstraction. If a failed transaction leaves the exact object unreferenced, discard it through `discardUncommitted`.
- No destructive `--reset` command is provided. Controlled FileVersion rows are immutable by repository contract/database triggers; operators rerun the seed to restore/verify the preview. To remove the fixture, restore the pre-seed local database and private-storage snapshot together. Do not delete only the FileVersion metadata or only the referenced object.
- The command does not print secrets, object bytes, storage paths, or connection credentials.

## Acceptance criteria

1. `design:preview-seed` is registered as a separate command and does not call or change Site seeder behavior.
2. The environment/database/loopback guard executes before any DB or storage mutation. It rejects `testing`, staging, production, non-MySQL, any other database name, and any non-loopback host.
3. The command verifies the exact existing project/Owner-company/Owner-account relationship and fails closed if the prerequisite is missing or mismatched.
4. The Design Consultant baseline authorization remains the exact account/company, one project grant restricted to `design.workspace.read` / `Design` / `Structural`, one current Design appointment for `consultant-discipline-engineer`, and the separate project action grant documented by the later D-04 local-comment-preview extension. The separately specified D-05 Owner Reviewer/CEO preview grants and D-04 comment action permissions are the only additional local authorization.
5. The exact drawing/revision/FileVersion/file/object IDs above form one valid synthetic PDF evidence chain; checksum and owner record/version metadata are consistent. The revision is draft.
6. The PDF bytes are stored/opened through `PrivateEvidenceObjectStore`; no public disk, URL, capability, or alternate download mechanism is introduced.
7. Rerunning verifies the matching fixture without duplicate rows or rewriting immutable metadata; conflicts fail closed. Failed uncommitted storage writes use the abstraction's cleanup method.
8. The added login roles are labeled `Design consultant` and `Design Project Director` and remain subject to all existing local preview login gates. The Project Director grant includes only dependency record, dependency close, and Design workspace read permissions. Existing role buttons and Site seed semantics are unchanged.
9. The seed prefers `DESIGN_PREVIEW_PASSWORD` when non-null and otherwise reads `SITE_PREVIEW_PASSWORD`; the selected password must be at least 16 characters. The Web `LOCAL_PREVIEW_LOGIN_PASSWORD` matches the selected API value. No `.env` file is changed, and no password value appears in the repository, terminal output, or final report.
10. No verification commands listed in the task brief are run during this implementation batch.

## Intended files

- `specs/121-design-revision-preview-seed/spec.md`
- `specs/121-design-revision-preview-seed/plan.md`
- `specs/121-design-revision-preview-seed/tasks.md`
- `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php`
- `apps/api/routes/console.php`
- `apps/web/src/server/auth/preview-login.mjs`
- `apps/web/src/server/auth/preview-login.d.mts`
- `apps/web/src/app/(main)/auth/_components/preview-login-buttons.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts` (Design consultant login label in English/Arabic)
- `apps/web/scripts/preview-login.test.mjs` (source contract coverage; add without execution)

Do not modify the Site seeder, Design API route/service, spec 120 UI, or `.env` files.

## Deferred verification

No tests, lint, typecheck, build, browser walkthrough, validators, or diff checks are run during this batch. Bulk verification is deferred. The later verification phase should review the new seeder's local guard, idempotency/conflict handling, private-object checksum behavior, current grant/appointment relation, login role gating/localization, and exact spec 120 stream flow; then run the focused source/API coverage and an authenticated local Design preview. Do not call the local fixture live or production data.
