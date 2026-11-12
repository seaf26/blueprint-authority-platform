# Project document in-page preview — task checklist

## Implementation source review

- [x] Spec records current exact-file API route, BFF tuple, synthetic PDF data, Owner preview identity, and private credential source.
- [x] Project Documents register loads only current authorized register records and uses the server-returned project/document/version/FileVersion tuple.
- [x] Same-origin route proxies the authenticated exact-file API stream; no bearer token or object locator is sent to browser code.
- [x] Preview buffers at most 20 MiB and verifies PDF/image signatures against the registered allowlisted media type.
- [x] Preview object URL is revoked when closed, replaced, or unmounted; direct exact-file download remains available.
- [x] English/Arabic copy and RTL register page are present.
- [x] Add focused Web regression source for exact tuple, byte bound, signature checks, bilingual labels, and cleanup; do not run during coding.
- [ ] Bulk verify API stream/revocation, Web source and parser regressions, lint/typecheck/build, and authenticated EN/AR browser behavior.

## Acceptance data

- Synthetic Project: `fb2d6a10-59f9-4ed7-9e02-471d263e8877`.
- Synthetic Owner identity: `local-tender-preview+smkmbsjwbhnm@example.test`; credentials remain only in ignored local environment variables documented in `spec.md`.
- API fixture: `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php`, which uses a synthetic BOQ and `Storage::fake('local')`.
- Browser data: upload a synthetic `sample-boq.pdf` through the normal register form; never seed or alter persistent local project data for this UI walkthrough.
