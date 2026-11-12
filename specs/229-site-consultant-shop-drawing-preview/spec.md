# Site Consultant shop-drawing source preview

## Scope

Let the currently appointed Consultant review the exact private FileVersion submitted for a Site shop drawing in the review queue and in the Site period report. Existing Site review authority and Controlled Evidence storage remain authoritative.

## Acceptance

- The review queue includes a source FileVersion ID and submission timestamp only after checking the drawing is still submitted for the active Contract, belongs to its awarded Contractor, and its FileVersion has exact `shop-drawing` owner scope and current business version.
- The stream endpoint requires the current appointed Consultant reviewer and current `site.drawing.review` grant for the drawing discipline. It conceals cross-company, cross-contract, stale, revoked, unqueued, and guessed IDs as not found.
- The endpoint serves the exact checksum-verified private original with bounded client preview handling, `private, no-store`, `nosniff`, exact content length, and start/completion audit records.
- The Consultant queue and period report offer an English/Arabic in-page preview. Unsupported file types and preview failures remain explicit.
- The original drawing remains immutable. The feature adds no review decision, download delegation, or authority grant.

## Owned files

- Site review queue projection, exact-source stream service/controller/route, OpenAPI and route inventory.
- Web BFF parser and stream proxy, Consultant review queue, Site period report, and regression sources.

## Verification deferred

Run MySQL/API cases for current appointment and grant, exact owner/version, cross-company and cross-contract denial, guessed/stale/revoked source denial, and completed delivery audit. Validate route/OpenAPI parity and run web regression/typecheck/build plus authenticated English/Arabic browser review in the coordinated bulk pass. This implementation checkpoint is not acceptance evidence.
