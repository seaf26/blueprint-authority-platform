# Tender opening attendance foundation — task brief

- **Goal:** implement the requirements that can be safely enforced before bid opening: per-Tender committee appointment and minimum attendance count, authenticated attendee check-in, and a clear opening-readiness response.
- **Authority:** approved BA-T11/BA-T12 criteria and resolved DEC-03. The Tender contract fixture is a test aid, not runtime proof.
- **Ownership:** Tender owns committee configuration, check-in history and opening readiness. IdentityAccess remains the authority for current accounts and exact Tender-scoped grants. MySQL remains authoritative.
- **Authorization:** Procurement configures the committee; only a currently authorized appointed committee member can record their own check-in. Readiness and attendance use the exact Tender-scoped `tender.opening.attend` grant, including for the designated chair; this does not grant or imply official bid-opening authority. Every action rechecks current company, role, permission and exact Tender scope.
- **Data:** committee roster and threshold are per Tender and append-only. Preserve prior configuration when rescheduling. Record current authenticated account and server time for each check-in. Never accept caller-supplied company, role or attendance time.
- **Explicit boundary:** do not expose sealed financial bytes or claim an official opening until encrypted-at-rest evidence and the accepted Egyptian signature method are validated. No legal signature is inferred from an application click. Minutes and award recommendation remain blocked behind those validations.
- **Delivery:** API services/repositories/controllers, MySQL migration, OpenAPI and integration tests first; add a dashboard opening-readiness view only after the API behavior passes.
- **No-go:** no provider activation, external notification, push, merge, deployment or real tender data.
- **State:** local implementation; T-05 remains In Progress and BA-T11/BA-T12 remain unverified until end review.
