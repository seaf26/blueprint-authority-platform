# Local Design action preview access

## Status

Implementation is present in the local-only seeder. It has not been run; runtime, lifecycle, and browser verification remains deferred to the bulk phase. This preview task stays open until verification and owner review are complete.

## Scope, current implementation, and gap

The Design preview login map contains `preview.design-consultant@example.test`. `LocalDesignRevisionPreviewSeeder.php` seeds its user, project appointment, read grant, drawing, revision, and private synthetic PDF. Before this change, the grant permitted only `design.workspace.read`, there was no active account-to-discipline assignment, and the drawing-registration (`design.drawing.register`) and revision-reservation/evidence-upload (`design.revision.upload`) UI actions could not be exercised. Seeder-owned Design contexts and drawing/revision rows also used `Structural` with an uppercase initial, while the public Design contract and web parser use canonical `structural`.

Extend only the explicit local Design preview seeder: preserve the read grant, add a separate project-scoped action grant for the Consultant Design Engineer with exactly the registration and revision-upload permissions, add an active assignment to the existing synthetic Structural discipline, and normalize only known seeder-owned legacy uppercase `Structural` context/rows to canonical `structural`. Keep local database/filesystem guards, deterministic conflict checks, the current appointment, private password source, transaction behavior, and production authority untouched.

## Sources of truth

- `contracts/openapi/phases/design.yaml`: canonical lowercase Design discipline enum and registration/reservation operations.
- `apps/api/app/Modules/Design/Services/DesignDrawingRegistrationService.php` and `DesignDrawingRevisionService.php`: required permissions, active appointment/role, and active account-to-discipline assignment.
- `apps/api/database/migrations/2026_10_25_133000_create_design_drawing_register_tables.php`: assignment schema and unique project/account/discipline key.
- `apps/api/tests/Feature/Design/DesignDrawingRegistrationTest.php`: representative assignment row shape.
- `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php`: existing synthetic IDs, roles, appointment, and records.
- `apps/web/src/server/auth/preview-login.mjs`: existing `design-consultant` preview identity.

## Synthetic data and local acceptance identities

- Reuse the existing synthetic local Design project, Consultant account/company, Owner grantor, appointment, drawing, revision, and file. No additional person, credential, appointment, or real project is created.
- Preview identity: `preview.design-consultant@example.test`. The seeder obtains its password from private `DESIGN_PREVIEW_PASSWORD`, falling back to `SITE_PREVIEW_PASSWORD`. Never record or print either value.
- Deterministic action grant ID: `c4100000-0000-4000-8000-000000000011`. Deterministic assignment ID: `c4100000-0000-4000-8000-000000000012`.
- The action grant is limited to the preview account, synthetic project, Consultant company/role, canonical `structural` discipline, and exactly `design.drawing.register` plus `design.revision.upload`. The original `design.workspace.read` grant remains separate.
- The assignment follows the migration fields: ID, project, customer account, discipline, status, record version, and timestamps. Both its deterministic ID and unique scope key are checked.
- Local seeding still requires APP_ENV=local, loopback MySQL database `blueprint_authority_platform_local`, and the local filesystem disk. The existing transaction and private object rollback behavior remain in place.
- No business decision blocks this local-only preview. No `DatabaseSeeder` default account is added.

## Acceptance criteria

1. The existing preview account and data remain supported without changing credentials. (Code path retained; seed execution is unverified.)
2. The seeder creates/validates a distinct deterministic action grant with exactly `design.drawing.register` and `design.revision.upload`, scoped to the existing project/account/company/role and canonical `structural` discipline, plus an active assignment for the same account/project/discipline. (Implemented; runtime result unverified.)
3. The original read grant permission set remains exactly `design.workspace.read` and is not combined with the action grant. (Implemented; runtime result unverified.)
4. Deterministic grant and assignment records fail closed on unexpected fields or IDs; existing appointment, drawing, and revision conflict checks remain. (Implemented; idempotency/conflict behavior unverified.)
5. New seeder-owned Design grant contexts and drawing/revision values use lowercase `structural`. Only exact legacy uppercase contexts/rows with all other expected fields matching may be normalized in place. (Implemented; normalization unverified.)
6. No production/default seeding, authentication behavior, credential value, API permission, public contract, role policy, or non-Design data changes. (Source scope implemented; no runtime checks run.)

## Dependencies and expected files

- Depends on the existing Design preview owner project and user/company prerequisite and the registration/reservation UI from specs 156 and 157.
- Expected and changed files: `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php`, this spec, and `tasks.md` in this directory. API/OpenAPI and role-map changes are outside scope.

## Deferred bulk verification

- Run the base local preview seeder against only the guarded local MySQL database, then rerun to verify idempotency and inspect the original read grant, exact action grant, and active assignment.
- With the existing preview identity, verify the structural drawing list and exercise registration and revision reservation. Use existing lifecycle checks to verify denial for wrong discipline, missing assignment, wrong role, and out-of-scope accounts.
- Exercise exact legacy normalization and fail-closed conflict behavior without touching non-preview records.
- Keep D-02/W-03 and parent task statuses open until their full acceptance criteria pass and the owner reviews the result.

## Implementation checkpoint — 2026-11-07

- Added deterministic action grant `...0011` with only `design.drawing.register` and `design.revision.upload`; preserved the read grant permission set.
- Added active canonical `structural` assignment `...0012`. A conflicting deterministic ID or matching scope under another ID fails closed.
- New contexts and drawing/revision rows use lowercase `structural`. Exact legacy uppercase values are normalized only after all other expected fields are validated. The Consultant Document Controller context is also narrowly normalized; its permission set is unchanged.
- Existing local guards, seed transaction, password lookup, appointment flow, and private object rollback are retained. No default account or API/role behavior was changed.
- Not run by request: seeder, tests, lint/static checks, build, or browser walkthrough. All runtime acceptance remains deferred.
