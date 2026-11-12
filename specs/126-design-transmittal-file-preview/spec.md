# Design transmittal file preview

## Goal

Let an assigned Owner Technical Reviewer inspect the exact PDF or raster image versions included in an issued Design transmittal, directly in the review queue. Keep the existing exact-file, authenticated streaming boundary.

## Scope and behavior

- Deliver a file only when the current user has an active Owner company account, an active project-scoped `owner-technical-reviewer` grant with `design.workspace.read`, and an assignment on the exact received transmittal.
- Resolve a drawing from the immutable `included_revision_snapshot`: exact project, consultant company, revision ID, business version, and file version ID. Resolve the optional cover letter from the exact transmittal-owned record and file version ID.
- Recheck the reviewer grant and assignment for every file request. Return the same not-found response for guessed project/transmittal/file tuples, unassigned reviewers, revoked grants, and absent files. Do not return metadata or write a delivery audit when access is denied.
- Stream through the private evidence store with `private, no-store`, `nosniff`, byte-count completion auditing, and no browser-visible object location or bearer token.
- In the review queue, provide bounded in-page previews for supported PDF and raster image files and a direct download for other supported files. Keep the file version/reference visible in a readable LTR region. A preview failure must leave a retryable error and must not claim success.
- Localize this review page in English and Arabic, set page language/direction using the dashboard locale, and use locale-aware dates. Preserve existing receipt, assignment, and review-timing behavior. Do not add review decisions, SLA clocks, approval, email, or signatures.

## Existing implementation and dependencies

- Review queue API and assignment projection: `DesignTransmittalService::reviewQueue()` and `EloquentDesignTransmittalRepository::reviewQueue()`.
- Exact source-file verification at transmittal issue: `DesignTransmittalService::issue()` already verifies the immutable snapshot before issue.
- Existing private object store, `FileVersionRepository` exact-original lookups, stream completion helper, and Design evidence delivery audit conventions.
- Dashboard locale utilities: `resolveDashboardLocale` and `dashboardMessages`; locale cookie/session behavior comes from the shared dashboard shell.
- Existing exact-file stream policy from PL-04; no bulk export or signed URL.

## Synthetic data and local sign-in

- Project: `fb2d6a10-59f9-4ed7-9e02-471d263e8877`.
- Synthetic Consultant Document Controller: `preview.design-document-controller@example.test`.
- Synthetic Owner Document Controller to be provisioned by `LocalDesignRevisionPreviewSeeder`: `preview.design-owner-document-controller@example.test`, Owner company `6df56d0f-d322-4fd6-88cb-2cad446ad643`, project-only `owner-document-controller` grant with `design.transmittal.receive`.
- Synthetic reviewer to be provisioned by `LocalDesignRevisionPreviewSeeder`: `preview.design-owner-reviewer@example.test`, same Owner company, project-only `owner-technical-reviewer` grant with `design.workspace.read`.
- The seed command is `php artisan design:preview-seed`; it was not run as part of this implementation.
- Set the same private value (at least 16 characters) in API `DESIGN_PREVIEW_PASSWORD` (fallback `SITE_PREVIEW_PASSWORD`) and web `LOCAL_PREVIEW_LOGIN_PASSWORD`; local shortcut availability also requires `LOCAL_PREVIEW_LOGIN_ENABLED=true`, development mode, and a local API/browser host. Password values are environment data and must never be committed or written into this spec.
- For end-to-end local data: sign in as the synthetic Consultant Design Document Controller, issue a transmittal using the seeded synthetic Structural revision, then sign in as the synthetic Owner Document Controller to record receipt and assign the synthetic Owner reviewer. The assigned reviewer can then preview the issued package. The seeded PDF and any uploaded/source documents are synthetic.

## Acceptance criteria

1. The API returns a byte stream only for an exact file in the exact issued package and an active assigned reviewer; tuple guessing, cross-project/company substitution, unassigned account, and revoked grant are indistinguishable not-found outcomes.
2. Drawing lookups use immutable snapshot identity; cover letter lookup uses the transmittal-owned identity. Current drawing register state cannot change the issued package result.
3. Start and completed delivery evidence is recorded only for authorized stream attempts, and completion is recorded only when the stream finishes successfully.
4. The review screen previews supported PDF/images inline with bounded size and safe content-type sniffing, and offers a separate download path; unsupported/oversize content is not embedded.
5. English and Arabic review and receipt content render with correct page direction and localized dates; technical identifiers remain LTR.
6. Existing review queue, receipt, reviewer assignment, and package state behavior remains unchanged.

## Deferred verification

All tests, static checks, contract validation, browser walkthroughs, and database seeding are deferred until the current coding batch is complete, per the owner's bulk-verification instruction.
