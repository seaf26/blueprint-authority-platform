# Tender runtime: Contractor registration

## Goal

Implement the proposed `tender.register` command against a published,
version-pinned Tender package.

## Rules

- Resolve the representative and Contractor company from the current signed-in
  account; never accept company or actor IDs from the request.
- Require a current grant for `tender.register` in that exact Tender and reject
  the Owner company registering for its own package.
- One registration per company per tender. The exact idempotency key and input
  fingerprint return the original committed result; conflicting reuse and a
  second registration key cannot change or duplicate it.
- Write the registration, receipt, audit and transactional outbox event in one
  database transaction. No email or external notification is implied.
- MySQL is authoritative. Do not accept bid amounts or resolve qualification,
  opening, award, LOA, commercial, signature, or deadline rules in this slice.

## State

Local implementation is in progress. The proposed Tender wire contract and the
overall task remain pending Owner review.
