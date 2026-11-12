# PL-04: private stream byte-length contract

## Goal

Make every active exact-file download report the byte length of the already-open private immutable object. This lets authenticated clients detect truncation and keeps the response contract consistent across Project, Design, Tender, Site, Contracts, and Payments streams.

## Scope and boundaries

- Add a shared `expectedBytes()` helper for an opened stream. It returns a non-negative byte count only when `fstat` succeeds on a resource.
- Site and Tender technical/CV download controllers fail closed with a generic unavailable response if the opened stream has no trustworthy size; close the resource and do not record completion.
- Successful responses include `Content-Length` alongside their existing private/no-store and `nosniff` headers.
- Keep completion audit contingent on the full expected byte count and an intact client connection.
- Document the exact non-negative decimal `Content-Length` header consistently across Project, Design, Tender, Site, Contracts, Payments, and Penalties OpenAPI responses; add regression sources for the Project, Contract programme, Payments RE/QS evidence, and current issued Penalty rules stream.
- No storage locator, content metadata, bulk export, signed URL, public cache, or new authorization is introduced.

## Data and identity

- No new persistent records are introduced. The size comes from `fstat()` on the exact object stream returned by the existing checksum-verified private object store.
- Synthetic route fixtures already live in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, `apps/api/tests/Feature/Site/SiteRfiTest.php`, `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php`, `apps/api/tests/Feature/Site/SiteTeamApprovalTest.php`, `apps/api/tests/Feature/Site/DailyProgressReportTest.php`, `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`, and `apps/api/tests/Feature/Payments/CertifyIpcQuantityTest.php`.
- Feature tests create their own fake Users, Companies, CustomerAccounts, scoped grants, appointments, Contract/handover records, FileVersions, and local private objects. No interactive login credential or external account is required. The Site field-drawing stream regression is in `apps/api/tests/Feature/Contracts/ContractFieldDocumentRegisterTest.php`.

## Authorization source

Each endpoint retains its existing current User-to-CustomerAccount mapping, Contract/project scope, current grant/appointment, exact record and FileVersion ownership, handover/state checks, and guessed-ID concealment. This brief does not widen access or change recipient eligibility.

## Acceptance

1. Each active Site private stream endpoint advertises the exact expected byte length of its already-open stream.
2. An unavailable or invalid stream size returns the existing generic 503 shape, closes the stream, and does not record completion.
3. Full stream completion still requires the exact byte count and no aborted connection; partial or aborted streams do not receive a completion audit.
4. OpenAPI declares `Content-Length` for all affected Site download operations and retains binary response bodies and existing privacy headers.
5. Synthetic feature regression sources assert byte length for inspection/decision evidence, Grade C correction evidence, manual and Grade D NCR evidence, RFI attachments, meeting action evidence, daily-report photos, proposed Site-team CVs, current approved field Shop drawings, Tender technical submissions and bid-team CVs, exact QS line-decision evidence privately streamed to a currently authorized RE, and the exact issued Penalty rules FileVersion.

## Deferred verification

Run the affected Site/Contracts/Tender/Payments feature suites, private object stream tests, OpenAPI and route-contract validation, and the broader PL-04 cross-company/guessed-ID matrix in the coordinated bulk pass. No test, migration, database, browser, or validator command was run while implementing this coding slice.
