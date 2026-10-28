# Task 067 — Contract handover review and assigned sign-off screen

## Goal

Connect the existing exact-version, three-party site handover API to the Next.js dashboard so currently authorized parties can review the active contract's current handover and record only their assigned sign-off.

## Rules

- MySQL and the Contracts API remain authoritative; the browser uses the server-side Passport BFF session.
- Read access is confirmed by both the permitted project contract list and the exact-contract API policy.
- Render the sign-off action only to the customer account designated as Owner Project Manager, Contractor Site Manager, or the Resident Engineer who created the handover revision.
- Send the exact current handover business version, idempotency key, same-origin request, and double-submit CSRF token. The API rechecks current grant and signer assignment.
- Site becomes available only after all three assigned parties sign an active contract. Pending programme baseline does not block site activation.
- The dashboard supports private exact-version attachments before signing and a Resident Engineer revision command after content corrections. A revision is a new immutable version; the previous signatures remain in history, Site relocks, and every designated party must sign the new version.
- Do not add a legal contract-signature method or handover creation form in this slice.

## Acceptance

- Authorized project members can read only sanitized current handover data and exact party signature status.
- A designated unsigned party can record one sign-off for the exact handover version; unauthorized and already-signed parties receive no enabled action.
- The API retains authority, idempotency, outbox and MySQL invariants.
- The page displays the actual contract/programme/site state and the pending-baseline rule.
- The assigned Resident Engineer can issue a correction using exact optimistic versions and idempotent same-origin submission; the dashboard explains that all three parties must sign the revised version before Site unlocks.
- Owner review remains pending; no BA-M11/BA-M12 story is declared done.
