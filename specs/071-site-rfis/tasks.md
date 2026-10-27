# Tasks

## SITE-RFI-01 — BA-E11 formal RFI implementation; active

- **Owned areas:** Site migrations, repository, services, controllers, routes, public contract, MySQL tests, and the session-bound BFF/dashboard surface if reached.
- **Acceptance:** a Contractor Site Engineer can submit an immutable formal question; a scoped, execution-appointed Document Controller can route it to an eligible execution engineer; an appointed Design Consultant can issue a formal immutable answer linked to the exact original question and Design drawing revision.
- **Safety acceptance:** every write is transactional with audit, idempotency receipt, and outbox; controlled attachments are exact immutable FileVersion references; all unsupported authority or stale/cross-scope input fails closed; no RFI outcome carries acceptance or payment semantics.
- **Explicitly blocked subpath:** changed-completed-work answers are not implemented because no safe RFI-to-new-IR creation boundary exists. The RFI command must not manufacture, accept, or imply an inspection request.
- **Checks:** RED-first focused MySQL tests; focused Site PHP tests; schema/OpenAPI validation; PHPStan/Pint; BFF route tests and TypeScript/build when web work is added; `git diff --check`.
- **Status:** do not mark BA-E11 or E-05 Done. Owner acceptance remains open.

### Contractor dashboard submission checkpoint (2026-10-27; local evidence, owner review pending)

- Added a session-protected source list and Contractor dashboard form for submitting a formal question against a current approved Contractor drawing. The form can attach a controlled file version, preserves the same request/command identifiers on retry, and reports network ambiguity without changing the draft. It explicitly says the RFI awaits routing and does not approve work or payment.
- Before allowing source selection or submission, the API now rechecks the exact current completed three-party handover, current approved Design revision, matching discipline, current Contractor drawing revision and original exact Contractor FileVersion pin. It checks the scoped `site.rfi.submit` grant for the referenced discipline; stale sources conflict and unauthorized scope is concealed/denied.
- The source-list response exposes drawing record/version metadata only. File or storage identifiers remain private, and BFF writes accept only opaque drawing and file-version IDs plus question text.
- Document Controller assignment is defined and implemented as a manual choice from the currently eligible, Contract-appointed Engineer list. This inbox does not make assignments automatically or send notifications.
- No Site story is marked Done; acceptance and the broader Site gate remain open.

### Document Controller routing inbox checkpoint (2026-10-27; local evidence, owner review pending)

- Added a contract-scoped private inbox for a currently appointed Consultant Document Controller. It lists submitted questions and only active same-Consultant accounts with a current Contract-scoped `site.rfi.receive` grant and execution appointment in an allowed Site Engineer role.
- Added the shared grant repository's exact Contract-scope candidate query, Site RFI query/repository method, OpenAPI response, session-bound Next.js BFF routes, and dashboard routing control. Assignment carries the displayed RFI business version and stable command ID; the existing transactional command rechecks authority and remains responsible for the state change.
- A MySQL regression first showed that the existing assign and answer commands could proceed after the Contract's current handover reference was removed (both returned 201). Added a fresh current-handover check to routing, Design answers and answer-attachment upload; these commands now fail closed with 404.
- No notification delivery or automatic assignment is included. Evidence is shown only as a count; the routing inbox does not open private attachments. The Design Consultant answer queue/form, response-history UI, private attachment viewing, and owner acceptance remain open.
- No Site story is marked Done; owner acceptance remains open.

### Contractor RFI history read checkpoint (2026-10-27; local evidence, owner review pending)

- Added `GET /api/v1/contracts/{contractId}/site/rfi-history`, a private session-bound BFF route, and a Contractor dashboard history view. The API limits results to the current Contractor account's submitted questions and their formal Design answers; access is rechecked against the active Contract and current scoped read grant.
- The projection contains question/status and answer text with the exact Design revision reference. The web adapter allowlists those fields and strips FileVersion IDs, evidence ownership, and storage data. The view does not open attachments or change workflow state.
- MySQL coverage proves account isolation, formal-answer visibility, no evidence ID exposure, and denial after read-grant revocation. This remains a read-only view; the Design Consultant answer queue/form, private attachment viewing, and owner acceptance remain open.
- No Site story is marked Done; owner acceptance remains open.

### Initial API checkpoint (2026-10-27; implementation remains active)

- RED/GREEN storage coverage proves the Site-owned RFI, route, answer, and command tables migrate. The first vertical test proves an authorized Contractor submission produces immutable original-question facts, a replay-safe command receipt, audit, and outbox event.
- Local API paths now cover submit, Document Controller routing, and Design Consultant answer commands. Successful routing to a separately scoped, execution-appointed engineer is covered; the Design Consultant answer's successful cross-role integration coverage remains to be added before acceptance.
- Attachment IDs are validated as exact Controlled Evidence pins when supplied. Upload BFF/dashboard and purpose-built upload routes are not in this checkpoint, so no interactive attachment flow is claimed.

### Question attachment checkpoint (2026-10-27; implementation remains active)

- Contractor question attachment upload now creates an immutable Controlled Evidence FileVersion owned by `site-rfi-question`, pinned to the exact proposed RFI ID, business version, project, company, and Contract. Submission accepts only that exact immutable pin.
- Focused MySQL coverage confirms the upload and stored pin. The equivalent Design-answer attachment upload, BFF routes/dashboard, read/history projection, and successful appointed-Design-answer integration coverage remain open.

### Design Consultant answer queue and form checkpoint (2026-10-27; local evidence, owner acceptance pending)

- Added a private response-options API/BFF and dashboard inbox for routed questions visible to a currently appointed Design Consultant with a matching discipline grant. Each card shows its source revision number and disables answering when the exact source is no longer current.
- The answer form sends only the question version, answer text, and stable command/answer IDs. The Laravel command derives the Design revision from the immutable RFI drawing reference, verifies the Contractor drawing scope and current approved revision, checks the Design grant for that drawing discipline, then commits the immutable answer with audit, idempotency receipt, and outbox. The browser cannot choose another project's approved revision. A repeated successful command returns its stored result.
- A MySQL regression exposed and fixed an API gap: before this check, a Consultant could answer an RFI whose drawing reference did not resolve to the linked Contractor drawing by supplying another current project revision. The answer command now fails with a version conflict.
- Answer attachments and private file viewing are covered by the following checkpoint. Notifications, changed-work inspection follow-up, authenticated browser acceptance, and owner acceptance remain open. Do not mark BA-E11 or E-05 Done.

### Exact-version attachment and private download checkpoint (2026-10-27; local evidence, owner acceptance pending)

- The Design answer form now accepts one attachment, uploads it against the exact proposed immutable answer through the session-bound BFF, and reuses stable IDs on retry. The API validates the routed RFI's current Contractor drawing and Design discipline before upload and before answer commit.
- Contractor RFI history now lists only attachment display names and opaque FileVersion IDs after confirming each file is the immutable original owned by that exact question/answer, project, company and Contract.
- Added private stream download through the BFF and API. The API limits reads to the submitting Contractor account with a current `site.rfi.read` grant and checks that the requested FileVersion is actually pinned to the exact RFI question or answer. It opens checksum-verified bytes, responds as `application/octet-stream` with private/no-store/nosniff headers, and records start/completion in a Site-specific append-only audit table.
- MySQL regression coverage proves successful exact-file delivery and byte audit, rejection of a file ID not attached to that record, and concealment from another account. Storage object IDs, checksums, and locator metadata do not enter the dashboard response.
- No notifications, changed-work inspection follow-up, authenticated browser walkthrough, owner acceptance, or story completion is claimed. No commit, push, merge, deployment, provider activation, or payment occurred.
