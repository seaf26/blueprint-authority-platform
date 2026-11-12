# Design drawing registration UI

## Status

Implementation added; automated and browser verification is deferred to the bulk phase.

## Scope and current implementation

The Design dashboard lists drawing metadata, but no user interface sends the already-implemented drawing-registration command. The approved API contract exposes `POST /api/v1/projects/{projectId}/design/drawings` with command ID, discipline, drawing number, title, drawing type, and optional scale. The API requires current `design.drawing.register` authority, a matching active Design appointment, and active account-to-discipline assignment; it rejects duplicate project drawing numbers and frozen disciplines.

Add a bilingual form on the existing project Design page, a same-origin CSRF/origin-protected route, and a server-side BFF adapter that submits only the approved wire shape and validates the returned drawing. Preserve API authorization and server-side uniqueness/idempotency. The form may be visible to a Design reader without registration rights; the API remains authoritative and the UI must present a clear denied result. Do not infer capabilities or grant registration rights from a read grant.

## Sources of truth

- `contracts/openapi/phases/design.yaml`: `RegisterDesignDrawingWire`, `DesignDrawingRegistrationEnvelope`, and drawing registration endpoint.
- `apps/api/app/Modules/Design/Http/Controllers/RegisterDesignDrawingController.php` and `DesignDrawingRegistrationService.php`: validated fields, command outcomes, current grant/appointment/discipline checks, frozen-discipline and duplicate-number behavior.
- Existing Design page locale, same-origin CSRF route patterns, and `loadProjectDesignDrawings` session/BFF adapter.

## Synthetic data and local acceptance identities

- Registration creates a new synthetic draft drawing through the ordinary API. Existing drawing-list fixtures are defined in Design API tests; the local Design preview project is seeded by `LocalDesignRevisionPreviewSeeder.php`.
- The role map is `apps/web/src/server/auth/preview-login.mjs`. `preview.design-consultant@example.test` is provisioned by the Design preview seeder, which reads private `DESIGN_PREVIEW_PASSWORD` or `SITE_PREVIEW_PASSWORD`. The current deterministic grant only has `design.workspace.read`; it does not permit registration. Registration walkthrough additionally requires `design.drawing.register`, a current Design appointment, and an active assignment to the selected discipline. Do not silently add this authority, create credentials, or place password values in the repository. Record the missing grant/assignment as an acceptance prerequisite if not already present locally.
- No external business decision blocks implementation. The server contract defines fields and authority; unknown local capability state must fail closed.

## Acceptance criteria

1. The English and Arabic Design workspace presents labeled fields for the five contracted disciplines, drawing number, title, type, and optional scale. Arabic form content is RTL, with technical drawing numbers kept in their authored direction.
2. Browser submission sends only the contract fields to the same-origin route. The route validates project UUID, trusted origin, CSRF, JSON shape, exact allowed keys, field lengths, and discipline enum before calling the server-held session adapter.
3. The BFF sends the snake_case contract body with the authenticated bearer token and returns a validated created/replayed draft drawing; it does not trust caller identity or bypass API authorization.
4. Success refreshes the register and reports the drawing number. Duplicate number, frozen discipline, reused command, denied/inaccessible access, invalid input, expired session, and unavailable/network responses receive clear localized messages.
5. The command ID stays stable for a retry of the same pending submission and changes when the user edits the form. Inputs and submit control prevent duplicate concurrent submissions.
6. No web/API grant, role, appointment, discipline assignment, or OpenAPI contract is widened or changed in this slice.

## Dependencies and expected files

- Depends on the existing Design drawing registration API and `projectDesignDrawings` BFF session helpers.
- Expected changes: `apps/web/src/server/auth/dashboard-data.mjs`, `apps/web/src/server/auth/dashboard-data.d.mts`, `apps/web/src/server/auth/bff.ts`, a new same-origin route at `apps/web/src/app/api/design/projects/[projectId]/drawings/route.ts`, the existing Design page, a new registration form component in the Design page folder, English/Arabic entries in `apps/web/src/lib/i18n/dashboard-locale.ts`, one source regression under `apps/web/scripts/`, and this specification/checklist.

## Deferred bulk verification

- Run the focused BFF/route and browser source regressions, Web lint/typecheck/build, and relevant API registration lifecycle/authorization tests in the agreed bulk pass.
- With authorized synthetic data, verify created, identical retry, duplicate number, frozen discipline, invalid input, missing grant, wrong assignment, unauthorized account, and unauthenticated states. Use a local MySQL synthetic Design project and a preview identity that already has the required registration authority; current default Design preview grant is insufficient.
- Walk the complete form in English and Arabic and confirm the refreshed drawing appears with localized discipline and status.
- Do not mark D-02/W-03 or any parent Done from this UI slice; retain full acceptance and owner review.

## Coding checkpoint — 2026-11-07

- Added a locale-aware registration form, strict same-origin route validation, and a server-side session adapter aligned to the existing OpenAPI/runtime contract.
- No API, grant, identity, seed, or business rule was changed. Automated and browser verification remains deferred.
