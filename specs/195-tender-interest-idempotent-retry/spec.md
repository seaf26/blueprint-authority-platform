# Tender registration interest — safe retry and confirmation

## Goal

Make the Contractor's register-interest action clear and safe when the network result is uncertain.

## Behavior

- A command keeps the same idempotency key when the request has no confirmed outcome, so a retry can replay the same registration command.
- A confirmed HTTP 202 announces success accessibly and refreshes the server-rendered opportunity view.
- A definitive authorization denial clears the old key. A concurrency conflict, already-registered result, or closed/unavailable registration state clears the old key, announces that the state changed, and refreshes the current opportunity list.
- English and Arabic success copy is provided.

## Invariants

- The API remains authoritative for current Contractor registration permission, Tender versions, eligibility, and duplicate registration.
- A retry replays only when its command receipt, immutable registration row, and committed outbox event still bind the exact Tender, Project, Contractor company/account, command ID/fingerprint, registration ID, and result. A mismatch conflicts without another write.
- The browser sends no actor/company authority fields and does not read or expose bid, price, or financial-envelope data.
- No email, financial opening, payment, or external notification is triggered.

## Verification

API regressions in `apps/api/tests/Feature/Tender/TenderRegistrationTest.php` cover ordinary replay and denial when the registration row or outbox event becomes detached from the immutable command result. Web regression source is `apps/web/scripts/tender-register-route.test.mjs`. All remain unrun during the coding batch; include the API/MySQL lifecycle suite and web route suite in final bulk verification with typecheck/build and the authenticated English/Arabic Contractor journey.
