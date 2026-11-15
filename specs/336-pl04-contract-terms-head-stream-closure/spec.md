# PL-04 Contract terms HEAD stream closure

## Acceptance gap

The authenticated `GET /api/v1/contracts/{contractId}/terms/content` route is registered through Laravel's `Route::get`, which also accepts `HEAD`. Contract terms delivery already rechecks current exact-Contract `contract.read` authority, resolves only the FileVersion pinned by that Contract, verifies the exact Project/Contract/owner/business-version tuple, and opens private bytes before the response is constructed. Unlike the other active exact-file controllers, its `HEAD` response did not explicitly close that verified stream when Symfony omitted the streamed body callback.

## Behavior

- Preserve current per-request Contract authorization and exact terms FileVersion resolution for `HEAD`.
- Preserve the existing private/no-store, `nosniff`, content-length, and sanitized attachment headers.
- Close the verified private stream for `HEAD`, including when the response callback is not invoked.
- Do not stream bytes or record delivery completion for `HEAD`. The authorized delivery start remains recorded by the existing preparation service.
- Keep GET bytes and full-byte completion auditing unchanged.

## Regression source

`apps/api/tests/Feature/Contracts/ContractTermsPreviewTest.php::test_head_contract_terms_stream_closes_private_stream_without_recording_completion` uses synthetic terms bytes and asserts the response headers, empty body, closed opened stream, one start event, and no completion event.

## Interface and scope

No route, OpenAPI, schema, permission, owner-module lookup, or audit vocabulary change is required. This addresses the implicit `HEAD` lifecycle of the accepted exact-file stream only. It does not add export, a signed URL, or a new file route.

## Deferred verification

Do not run this regression or any tests/lint/typecheck/build/browser/API/DB/migration check during this coding phase. Include it in the coordinated PL-04 API/MySQL pass. `git diff --check` is the only check for this slice. Do not change Notion task status or PL-04 acceptance status.
