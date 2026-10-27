# Site meeting minutes and action completion

## Brief

- **Task ID:** SITE-MEETING-MINUTES-01
- **Parent work item:** E-05 / BA-E13 — Record meeting decisions.
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`.
- **Status:** approved-behavior implementation brief; local work and owner review remain pending.

## Goal

Allow a current, scoped Resident Engineer to issue immutable Site meeting minutes against an active, Site-enabled Contract; allow only an assigned, currently scoped action owner to record completion evidence and time; retain issued minutes and later changes as linked immutable follow-up records.

## Adopted boundary

BA-E13 supplies the required facts: meeting type/date, attendees, agenda, decisions, action owners, due dates, and any required issued-file or signature references. The implementation may persist opaque immutable file and account references, but it must not assert a legal-signature method or legal effect. It must not notify participants, accept physical work, create an IR, change payment state, or infer commercial or penalty outcomes.

## Scope

1. Site-owned, immutable minutes and action records, scoped reads, command receipts, audit records, and transactional outbox messages. The read projection preserves the action's `open` state until recorded completion; completed actions expose the exact evidence IDs and server completion time.
2. Server-derived issuer/completer and timestamps; exact active Contract/current-handover and current grant checks.
3. Issued-minute creation, action completion, and linked follow-up revision while preserving each prior issued version.
4. Session-bound, CSRF-protected Next.js BFF/dashboard views only after the API path is verified.

## Explicit exclusions

- Legal/electronic signature validation or enforceability.
- Notification routing/delivery, report cache policy, payments, quantities, penalties, contract activation, and any physical-work acceptance.
- New business thresholds, attendee-role rules, field enumerations, file-size/count rules, or automatic reassignment. Existing technical upload limits remain applicable.

## Acceptance

1. Issued minutes retain their complete immutable facts, server issuer/time, exact Contract context, receipt, audit, and outbox record atomically.
2. A completion is permitted only for that action's assigned account while its current Contract scope is valid; foreign or revoked actors cannot read or mutate it.
3. A changed decision/action is a linked follow-up or revision; it never mutates the original issued version. The follow-up command names the prior immutable minutes reference; its committed event uses that prior reference as `source` and the new minutes reference as `result`.
4. Stored file/signature references remain opaque records without representing legal signature validity.

## Next dependency

The focused API and current full API suite pass on the configured MySQL test database. A Contract-scoped meeting-history read and dashboard reopen flow now exist, and two competing action completions are covered by an independent-worker MySQL race test. No account-options directory exists; this remains outside the approved meeting slice. The Site meeting task and BA-E13/E-05 still await Seaf's end-of-project review, along with broader Site acceptance. Do not reset or repair shared schemas.
