# Site private stream delivery: HEAD resource closure

## Finding

Laravel registers `HEAD` alongside each `GET` route. Symfony prepares a streamed `HEAD` response without invoking its body callback. The Site exact-file services still resolve the current caller, permission/appointment, record and exact FileVersion, verify the private object's checksum, and create the existing started-delivery audit before the controller creates the response. Without controller handling, the already-open stream is neither explicitly closed nor completed, and no body is delivered.

## Change

For each active Site exact-file download controller, detect `HEAD` only after the existing service has completed its per-request checks. Close the verified stream before returning the same streamed response headers, and make the body callback a no-op for `HEAD`. Keep the GET byte stream unchanged. A HEAD request must not create a completed-delivery audit; completion remains tied to a full expected byte count on an intact GET connection.

No route, authorization policy, audit model, persistence, or response schema changes are made. The existing GET contract already describes the response headers; the implicit HEAD behavior continues to return the same status and headers without a body.

## Scope

The controllers are `DownloadCurrentSiteFieldDrawingController`, `DownloadDailyProgressReportPhotoController`, `DownloadGradeCCorrectionEvidenceController`, `DownloadGradeDSiteNcrResponseEvidenceController`, `DownloadManualSiteNcrEvidenceController`, `DownloadSiteContractorDrawingDisputeEvidenceController`, `DownloadSiteContractorDrawingEvidenceController`, `DownloadSiteContractorDrawingSubmissionController`, `DownloadSiteInspectionEvidenceController`, `DownloadSiteMeetingActionEvidenceController`, `DownloadSiteRfiAttachmentController`, and `DownloadSiteTeamMemberCvController`.

The focused regression source is in `apps/api/tests/Feature/Site/SiteRfiTest.php`, alongside its exact RFI attachment membership, private response, and audit coverage.

## Acceptance

1. An authorized HEAD request to an exact Site file stream returns the existing successful status and safe stream headers, with no body.
2. HEAD still passes through the existing current permission/appointment, exact record/FileVersion membership, and checksum validation before response creation.
3. The opened stream is explicitly closed for HEAD, even though Symfony does not invoke the response callback.
4. The existing started audit may record the authorized access attempt, but HEAD records no completed delivery.
5. A subsequent GET returns the same exact bytes, private/no-store and nosniff headers, and completion audit only after full delivery.
6. Unauthorized, unappointed, guessed, stale, or mismatched requests retain their current denial behavior. No route or OpenAPI contract is broadened.

## Deferred verification

The API feature regression source and the Site stream controllers were not executed or statically checked in this implementation slice. Run the focused Site RFI stream lifecycle case and the coordinated bulk API, OpenAPI/route-contract, and broader PL-04 checks later. No tests, lint, static analysis, validators, builds, database operations, browser runs, or Git commands were performed here.
