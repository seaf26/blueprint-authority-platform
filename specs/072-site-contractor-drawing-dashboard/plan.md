# Implementation Plan: Site Contractor Drawing Dashboard

**Branch**: `feature/dashboard-login-action-gates` | **Date**: 2026-10-27 | **Spec**: [spec.md](spec.md)

## Summary

Connect the existing Site Contractor drawing submit/review commands to private upload and scoped read APIs, OpenAPI contracts, authenticated Next.js BFF routes, and reusable dashboard forms. Preserve the exact Design revision and original FileVersion pin. Reuse existing Site, Contracts, Design, Identity Access, and Controlled Evidence published interfaces.

## Technical context

- **Backend**: Laravel modular monolith, PHP; Site owns its records; Services own use cases; repositories expose scoped reads.
- **Database**: MySQL authoritative; no migration unless existing schema proves one is necessary.
- **Frontend**: existing Next.js App Router, server-side BFF, shared UI components and theme.
- **Tests**: serial real-MySQL feature tests, Node dashboard tests, OpenAPI/fixture validators, PHPStan, Pint, Biome and web typecheck.
- **Security**: current actor, Contract, company, project, discipline, appointment, grant and Design source are resolved server-side on every operation. The browser handles only opaque IDs and user-entered drawing metadata/file bytes.

## Design

1. Add only the missing Site-scoped source/options, private upload, and Consultant review queue/read interfaces. Reuse existing submit and approve commands where their contracts fit; do not duplicate business mutations.
2. The upload creates a Controlled Evidence FileVersion with owner/type and exact proposed drawing context derived by the API. Submission resolves and verifies that immutable pin before committing the existing Site command.
3. The queue/read filters at repository level by active Contract/project and current appointed Consultant company, then rechecks current scope before projection.
4. Document all public paths and safe DTOs in the Site OpenAPI contract and aggregate document. Keep the web BFF session-bound, CSRF-protected for writes, and allowlisted.
5. Add a MySQL integration assertion that an approved exact drawing appears in the existing inspection and RFI options; stale or revoked cases remain hidden/denied.

## Risks and explicit exclusions

- Do not build on Design endpoints that lack an approved Contractor read boundary. Add a narrow published Site source reader if required.
- Do not weaken immutable file ownership to match later drawing review versions.
- Do not invent rejection/resubmission, replacement, or SLA semantics.
- Do not modify previously accepted pins or Site decisions.
