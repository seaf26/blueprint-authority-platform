# PL-05 — Immutable file-revision and exact-version access slice

**Status:** local implementation slice; independent verification and Seaf review required.

## Brief

- **Current workcopy:** `feature/dashboard-login-action-gates`, preserving pre-existing uncommitted work.
- **Owned files:** ControlledEvidence replacement DTO/service/repository seam and its focused tests; this checkpoint.
- **Authority:** PL-05 done criteria; `controlled-evidence/v1` and `workflow-common/v1`; Design and Tender exact-version contracts; existing private local-object adapter and append-only FileVersion migration.
- **Change:** append a replacement FileVersion only after resolving the exact original in the caller-supplied project/company/owner/business-version scope. It writes new private bytes through the existing local adapter, checks the stored checksum, preserves the original `fileId`, and stores a distinct file/object version with correction provenance. It does not alter the original row or a Design/Tender issued record.
- **Checks:** focused ControlledEvidence tests, API suite, Pint, PHPStan, repository contract validators, API route/contract checks where relevant, whitespace check, and MySQL only if a disposable service is available.
- **Next dependency:** an approved authenticated private-delivery/access-capability contract that supplies a lifetime explicitly, followed by a provider configuration decision. No external provider is configured by this slice.

## Explicit boundaries

No public or guessable URL, signed URL, external bucket/provider contact, retention duration, retention/deletion behavior, browser delivery, cross-module write, issue mutation, commit, push, merge, or deployment is part of this work.
