# PL-01 company verification, first-account setup and emergency recovery contracts

## Brief

This bounded PL-01 contract slice defines synthetic, company-scoped facts for
verification cases, first-account activation, same-person recovery, named
replacement, and emergency containment. It is additive only: it introduces no
runtime API, UI, provider, data migration, credential, payment, subscription,
or real-evidence action.

## Contract outcome

- A protected case records distinct company, person and mandate evidence claims
  with source/object-version/checksum/revision rather than document contents.
- First administrator activation binds one eligible company, named recipient,
  verified destination, exact approved capability, evidence/case revisions,
  expiry and current preconditions. An existing administrator, company conflict,
  changed snapshot, unverified destination, or cross-company identity conflict
  is denied without a success effect.
- A trusted human relationship—not account-ID inequality—establishes verifier
  and approver independence. Requester, beneficiary, verifier and approver are
  distinct for sensitive bootstrap/replacement cases. Same-person recovery
  permits requester and established beneficiary to be the same human while
  retaining distinct verifier and approver. Execution needs no third human.
- Same-person recovery preserves the existing person and permitted access;
  replacement activates a new named account with exact approved powers. Neither
  changes historic identity/signatures, company membership, revoked grants,
  subscription state, unrelated restrictions, or construction decisions.
- A corroborated targeted containment command has separate responder authority.
  It records revocation obligations for affected Next.js sessions, API refresh
  credentials, reset/recovery paths and unsafe pending activations. It cannot
  restore access. An uncertain allegation is triage only; case closure, expiry
  or overdue review never removes a hold.
- A successful effect has one correlated audit and company-scoped outbox fact
  without evidence/secrets. Replay reads the recorded outcome only after
  current disclosure authority and never emits a second mutation/audit/outbox.

## Boundaries and provenance

The slice supports BA-C01 AC2/4, BA-C02 AC3–7, BA-C03 AC6, BA-C04 AC1–3 and
DEC-24 as inherited boundaries. Exact first-admin, human-independence,
containment and retry rules derive from approved PL-01.4A/PL-01.4B policy.
It does not claim completion of those stories or live enforcement.

Controlled Evidence owns protected originals; Identity owns cases/authority and
effects; Communications remains a later consumer of outbox effects. Existing
project-bound `EvidenceRef`, closed enums, accepted schemas and fixtures are
unchanged. Public OpenAPI inputs do not carry actor, verification, approval,
evidence, output privilege or recovery-secret assertions.

## Explicit limits

Fixture values are labelled synthetic. They do not appoint staff, choose
jurisdiction-specific evidence, establish a legal mandate, set expiry/retention
or response targets, choose JWT/session/token settings, or prove any live
revocation/runtime-concurrency behavior. Ordinary trusted-channel password reset
and accepted ordinary invitations remain separate; the contract stops at a
narrow connected ordinary-invitation capability proof.
