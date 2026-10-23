# Company event notification contracts

## Brief

PL-01 internal, synthetic adapter slice for company producer events. It consumes actual committed-effect derivations from access delegation, company recovery, first-administrator activation, and protected-session administration. It is not a notification service, provider integration, recipient policy, or public API.

## Outcomes

- Each accepted producer event retains its original body, type, version and raw identity. The adapter namespaces identity by producer and records a body fingerprint, so a changed payload under the same raw ID is visible rather than silently acknowledged.
- Recovery, first-admin and session sources use their accepted commit simulators. Access delegation has no simulator, so the fixture pins exact source-derived audit/outbox/receipt triplets for both invitation issuance and grant change and rejects a claimed commit. A committed replacement recovery supplies the separate `identity.company-access.committed` example.
- The grant-change and company-access examples have exact committed event bindings but unresolved notice routes: no purpose, recipient or channel is selected, no notice is created, and their checkpoints remain unacknowledged. This preserves producer coverage without inventing the missing company routing matrix.
- Routes are versioned, supplied, exact-purpose facts bound to one committed event/version/fingerprint and company. A route names recipients and channels; missing/conflicting mappings stay unresolved. A known route can persist independently while a required unresolved route remains unacknowledged. Two routes cannot create two logical notices for the same event, recipient and purpose.
- Historical producer provenance is distinct from current recipient authority and verified destinations. Supplied current authority facts bind a named recipient, purpose, company and source fingerprint. Recipient status or generic flags alone grant nothing. Current revocation filters list/count/digest/open and retry without erasing historical notice records. This slice has no source file proof, so attachment access is denied. Supported producer outcome readers govern their own actors and do not automatically authorise an invitee or contained beneficiary; no private source body is projected here.
- The proposed checkpoint identity is `company-notification/v1` + producer-qualified event identity/version + source fingerprint + route ID/version. The proposed logical notice identity is producer-qualified event + recipient + exact purpose, independent of route version; duplicate routes for that tuple are rejected. `processed` means that route's notice was materialized, not that every channel delivered; unresolved required routes remain unacknowledged. Logical notices, per-channel attempts and route checkpoints remain separate. In-app persistence, provider acceptance and evidenced delivery are different outcomes; accepted/delivered states need separately bound synthetic provider evidence, and acceptance uncertainty awaits an exact supplied reconciliation before a retry. Read/click/ack/delay and operational replay have no business effect; replay grants no customer-content disclosure.

## Acceptance matrix

| Source | Adapter evidence | Guard |
| --- | --- | --- |
| COM-01 §§3–4, 6–7 | committed audit/outbox/receipt or accepted commit simulation; producer-qualified stable identity; independent route checkpoints and attempts | `deriveCommittedCompanyEvents`, `deriveNotificationLedger` |
| Access delegation §§4–6 | invitation and grant-change provenance; grant notice routing remains unresolved | `deriveAccessEffect` plus two exact historical triplet comparisons |
| Company recovery §§4–5 | targeted containment produces only a minimal security projection at a safe verified destination; replacement company-access commit enters an unresolved route | recovery `commitDerivedEffect`, current-purpose recipient check |
| Role matrix §§2, 4–5 | no role-title or actor fallback; routes carry named recipients | exact supplied routing records |
| BA-C05 AC1–7 | partial internal-contract probes for current filtering, retries and non-effects; exact source links/actions/due times, queue reassignment, real atomic commit and runtime delivery remain unproven | `deriveCompanyNoticeAccess`, channel decision and interaction guards |

## Boundaries and unresolved decisions

The full recipient/channel/template matrix, destination-verification procedure, invitation delivery before an account exists, provider semantics, retry/backoff, retention, leases and replay authority are unresolved. Supplied routing and destination facts are synthetic, versioned inputs, never production defaults. This does not prove SQL locking, real outbox workers, providers, browser/runtime authentication, live authorisation, or concurrency. It introduces no public route or OpenAPI change.
