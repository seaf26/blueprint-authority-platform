# Autodesk viewer for Design drawings (DWG) and site-attention notes

## Task brief

- **ID:** D-05 (proposed), repository spec 300.
- **Owner decision (2026-12-02):** use the Autodesk Platform Services (APS) Viewer to open DWG drawings in the browser. This settles the provider choice that specs 019, 042, 047, 072, 091, 120, 161, 166 and 234 left open. It does **not** activate the provider: credentials, cost and data-handling consent are still owner steps (see "Owner inputs").
- **Owned surface (planned):** Design module (API service, queue job, derivative table, config), same-origin Web BFF route, revision-history viewer component, EN/AR copy, OpenAPI/route inventory, regression sources.
- **Current behavior to preserve:** spec 116 exact-revision stream and spec 120 PDF/text preview stay unchanged. DWG remains downloadable; the viewer is an additional read-only action.
- **Next dependency:** owner supplies APS credentials (local `.env` only). Everything before that is built and tested against a faked Autodesk client.

## What the user will see

1. On a Design revision whose attached file is a CAD drawing, an **Open in viewer** action appears next to preview/download, for anyone who can already read that drawing.
2. First open starts a conversion (the file is copied to Autodesk and converted for the viewer). The row shows "Preparing viewer…" until Autodesk reports it ready, then the viewer opens in-page: pan, zoom, layers, measure.
3. Later opens are instant for the same file version because the conversion is remembered.

## Design (server holds the keys; the browser never sees them)

- **Flow:** the browser calls the same-origin route with only `{projectId, drawingId, revisionId}`. The Design API re-runs the same authorization and exact-version checks as `DownloadDesignDrawingRevisionEvidence` (current grant, discipline read access, original design revision FileVersion, checksum), then:
  - if no conversion exists for that FileVersion + checksum: record a `pending` derivative row, queue a job that streams the verified bytes from the private store to a private APS bucket and starts a Model Derivative translation to SVF2;
  - if a conversion is `ready`: return the viewer document identifier and a short-lived, read-only viewer token;
  - otherwise return `preparing` or `failed` with a safe message.
- **Immutability:** a derivative is keyed to the immutable FileVersion + SHA-256 checksum (DEC-25: derivative and exact version pinned). A new revision file is converted separately; an old one is never overwritten.
- **Module boundary:** the Design module owns a new derivative table and an `AutodeskViewerGateway` interface; the APS HTTP client sits behind it so tests use a fake. No write to another module's tables.
- **Audit:** viewer open and conversion start are audited like the existing evidence download (started/completed), including who, which revision and which FileVersion.
- **Config (`config/services.php` → `autodesk`):** `client_id`, `client_secret`, `bucket`, `region`, and an `enabled` flag. Unset or disabled means the action is hidden and the API answers "viewer not configured"; nothing leaves the system. Secrets are read from environment only and are never logged or returned.
- **Web:** BFF route plus a viewer component that loads Autodesk's viewer script from Autodesk's address. The web app currently sets no Content-Security-Policy, so nothing blocks it; if one is added later it must allow Autodesk's script and connection addresses. English/Arabic copy, `lang`/`dir`, keyboard-operable controls, per the Web instructions.

## Phase 2 — highlights for the site engineer

Goal: the design side marks things on the drawing that the site engineer must be aware of, and the site engineer sees them when they open the drawing.

- A **site-attention note** is pinned to a point on the drawing view (position plus the view it was placed in), has a short title, a text, a category (for example coordination, tolerance, sequence, safety, missing information) and belongs to one exact drawing revision. It never changes the drawing file.
- Notes are read-only for the site engineer; they appear as numbered pins in the viewer and as a list beside it, and are included when the revision is issued to site.
- Notes are stored in our database (Design module), versioned and audited, so they survive reconversion and remain visible on PDF-only revisions as a list.
- **Owner decision (2026-12-02):** the design discipline engineer and the Resident Engineer may add and withdraw notes. Everyone who can read the drawing can see them.
- **Still open (not invented here):** whether the site engineer must acknowledge each note before work on that revision is accepted (until decided, notes are information only and nothing is gated on them); whether notes carry forward when a new revision replaces the drawing (until decided, a note belongs to its exact revision only).

## Owner inputs (cannot be done by Claude)

1. Create an Autodesk developer app at aps.autodesk.com and give the client ID and secret. They go only into `apps/api/.env`; do not paste them in chat or commit them.
2. Confirm cost: conversions and storage are metered by Autodesk against the account. Check the plan before enabling.
3. Accept data handling: design files are copied to Autodesk's cloud in the chosen region for as long as the conversion is kept. Autodesk's retention period for converted data must be checked, and a file may need to be re-converted after it expires.
4. Confirm who may open the viewer. Default: the same people who can already read that drawing.

## Known limits

- A DWG that depends on external references (xrefs), fonts or plot styles may show blanks or missing parts if only the single file is uploaded. Packaging the drawing with its references (for example an eTransmit zip) is a Design-side upload practice; supporting zip packages is a possible follow-up.
- DWG only for this spec. Revit/IFC models are out of scope.
- Live conversion cannot be proven until credentials exist; until then correctness is shown with a faked Autodesk client, and a live walkthrough is a separate gated step.

## Acceptance criteria

1. With the provider unset or disabled, no viewer action is shown and no byte or metadata is sent to Autodesk.
2. The same-origin route accepts only the UUID tuple; no file, object or URL locator is accepted from the caller.
3. Authorization matches the exact-revision download: denied or unknown tuples get the same concealed response; revoked access stops viewing immediately (a token is issued per request, never cached for the user).
4. A conversion is created once per FileVersion + checksum; repeated opens reuse it; concurrent first opens create one job.
5. Tokens are read-only, short-lived and never persisted or logged; client secret never leaves the server.
6. Failure states (not configured, preparing, failed, expired) are localized in English and Arabic and leave download unaffected.
7. Viewer open and conversion start are audited with actor, company, project, drawing, revision and FileVersion.
8. Phase 2: notes are exact-revision scoped, versioned, audited, readable by every party that can read the drawing, and editable only by the roles the owner names.

## Implementation status (2026-12-02)

Phase 1 is built and disabled by default.

- **API:** `config/services.php` `autodesk` block and `.env.example` entries; table `design_revision_viewer_derivatives`; `AutodeskViewerGateway` (real `HttpAutodeskViewerGateway`, faked in tests); `RequestDesignRevisionViewer` service; `ConvertDesignRevisionForViewer` queue job (needs a running queue worker); `GET .../revisions/{revisionId}/viewer` (OpenAPI, route inventory); list projection gains `viewer_available`.
- **Status values:** `not-configured`, `unsupported`, `preparing`, `failed` (retried only with `retry=1`), `ready` (document URN, short-lived read-only token, data region). Conversion state is checked lazily on each request, so no scheduler is needed.
- **Web:** same-origin route `GET /api/design/projects/{p}/drawings/{d}/revisions/{r}/viewer`, `drawing-viewer.tsx` (loads Autodesk's viewer script only when opened, polls while preparing), EN/AR copy, action shown only when `viewerAvailable`.
- **Checks run:** new API test class (7 cases, fake gateway), OpenAPI route-coverage/validation/lint, new web test file, related web tests, `tsc`, Biome lint on new files.
- **Not verified:** the real Autodesk endpoints and payloads in `HttpAutodeskViewerGateway` have never been called; the browser viewer has not been seen with a real drawing. Both need the owner's credentials. Phase 2 (site-attention notes) is not started and waits on the owner's policy points above.

## Phase 2 status (2026-12-02): site notes built for the design engineer

- **API:** table `design_revision_site_notes` (text and pin written once; withdrawal keeps the note with a reason), `GET/POST .../revisions/{revisionId}/site-notes`, `POST .../site-notes/{noteId}/commands/withdraw`; idempotent create by `command_id`; audited. Everyone who can read the drawing sees notes; adding and withdrawing uses the existing design-engineer authority (`design.revision.upload`, role `consultant-discipline-engineer`, current Design appointment, the drawing's discipline).
- **Web:** a "Site notes" panel on each revision (list, add with category/title/text, optional pin, withdraw with reason, EN/AR, unsaved-draft guard) and numbered pins over the viewer. Pins use the viewer's own coordinates; placing a pin clicks a point on the drawing.
- **Resident Engineer and site readers (built 2026-12-02):** the Resident Engineer and site engineers work per contract and open the current approved field drawing from the contract's handover page, so the notes appear there too. The notes belong to the Design revision behind that field drawing. Reading uses the same contract read access as the field drawing file (a contract party, or a Consultant with an Execution appointment). The Resident Engineer adds and withdraws through new contract-scoped routes `GET/POST /contracts/{contractId}/field-documents/{shopDrawingId}/site-notes` and `POST .../site-notes/{noteId}/commands/withdraw`, authorized by the new permission `site.drawing.note.manage` for role `execution-resident-engineer` with a current Execution appointment (added to that role's ready-made permission set). Design's `DesignSiteNoteOperations` is the one published service both sides call, so Site never writes Design's table; audits carry the contract and shop drawing.
- **Limits of the Site side:** Resident Engineer notes are unpinned. The field drawing is the contractor's shop drawing, a different file with its own coordinates, and the Site screen has no viewer; pins are placed from the Design page. Resident Engineer grants issued before this change lack the new permission and need re-granting (the role-giving screen now fills it in).
- **Contract files:** the OpenAPI entries for the Site routes live in `design.yaml`, not `contracts-phase.yaml`, because PL-01 coverage pins the exact hash of `contracts-phase.yaml` (and `tender`, `site`, `payments-closeout`); editing those needs an owner-reviewed PL-01 coverage refresh.
- **Not verified:** pin placement and pin positions have only been type-checked and source-tested; they need a real drawing in the real viewer. The contractor's own site engineers can read notes, but acknowledging them is undecided, so nothing is gated.

## Deferred verification

Add regression sources with the code; run them in the coordinated Design/API/Web bulk pass. A live Autodesk walkthrough needs the owner's credentials and is a separate gated step.
