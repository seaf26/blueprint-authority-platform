# Company event notification contracts

## Brief

PL-01 internal, synthetic adapter slice for company producer events. It consumes actual committed-effect derivations from access delegation, company recovery, first-administrator activation, and protected-session administration. It is not a notification service, provider integration, recipient policy, or public API.

## Outcomes

- Each accepted producer event retains its original body, type, version and raw identity. The adapter namespaces identity by producer and records a body fingerprint, so a changed payload under the same raw ID is visible rather than silently acknowledged.
- Recovery, first-admin and session sources use their accepted commit simulators. Access delegation has no simulator, so the fixture pins the source-derived audit/outbox/receipt triplet and rejects a claimed commit.
- Routes are versioned, supplied, exact-purpose facts. A route names recipients, company context and channels; missing/conflicting mappings stay unresolved. A known route can persist independently while a required unresolved route remains unacknowledged.
- Historical producer provenance is distinct from current recipient authority and verified destinations. Ordinary content is filtered at list/count/digest/open/attachment time. A held person can receive a minimal security warning only through its supplied verified safe destination; no private case material or authority is restored.
- Logical notices, per-channel attempts and route/version checkpoints have separate stable identities. In-app persistence, provider acceptance and evidenced delivery are different outcomes; acceptance uncertainty cannot be retried as success. Read/click/ack/delay and operational replay have no business effect or customer-content disclosure.

## Acceptance matrix

| Source | Adapter evidence | Guard |
| --- | --- | --- |
| COM-01 §§3–4, 6–7 | committed audit/outbox/receipt or accepted commit simulation; producer-qualified stable identity; independent route checkpoints and attempts | `deriveCommittedCompanyEvents`, `deriveNotificationLedger` |
| Access delegation §§4–6 | access invitation provenance and current recipient/destination facts are separate | `deriveAccessEffect` plus exact historical triplet comparison |
| Company recovery §§4–5 | targeted containment produces only a minimal security projection at a safe verified destination | recovery `commitDerivedEffect`, current-purpose recipient check |
| Role matrix §§2, 4–5 | no role-title or actor fallback; routes carry named recipients | exact supplied routing records |
| BA-C05 AC1–7 | ordinary content remains current-scope filtered and notice interactions do not complete work | `deriveCompanyNoticeAccess` and interaction guards |

## Boundaries and unresolved decisions

The full recipient/channel/template matrix, destination-verification procedure, invitation delivery before an account exists, provider semantics, retry/backoff, retention, leases and replay authority are unresolved. Supplied routing and destination facts are synthetic, versioned inputs, never production defaults. This does not prove SQL locking, real outbox workers, providers, browser/runtime authentication, live authorisation, or concurrency. It introduces no public route or OpenAPI change.
