# PL-01 first-administrator permission profiles

## Boundary

This additive synthetic contract defines a versioned, exact first-administrator
profile after company verification. It does not alter the accepted
`company-verification-recovery/v1` invitation-only flow, activate an account,
select JWT/session rules, or decide subscription-expiry, departure, or detailed
protected-change operations.

## Contract

- A profile is bound to one company, one named recipient, a closed capability
  vocabulary, explicit delegable administrative capabilities, and exact company,
  project, tender or contract scopes. Its ID, version and protected evidence
  reference/version/checksum are bound through
  the reviewed case, independent approval, recipient acceptance, command,
  effect, audit/outbox, and replay receipt.
- The synthetic activation requires current authority, distinct reviewer and
  approver humans, accepted recipient, current facts, no active hold, and no
  existing administrator conflict. Unknown, duplicate, wildcard, substituted,
  expired, or revoked profile facts deny activation.
- Capability decisions derive from the activated profile plus supplied current
  facts. Company administration never supplies project-content access; billing
  never supplies construction authority. Scoped role changes use the accepted
  access-delegation grant decision, including target compatibility, current actor
  authority, nomination and applicable participation/appointment. Entries cannot
  be spliced.
- Protected administrative delegation consumes independently authorised,
  fresh-authenticated facts. It cannot self-expand, silently subdelegate, or
  remove a final administrator without a verified replacement safeguard.
- Every accepted activation produces one synthetic audit/outbox/receipt and a
  replay returns the recorded, profile-identified result without another effect.

## Non-goals

There is no universal “Company Administrator” role. The contract distinguishes
company-account administration, Owner capabilities, billing, and business
roles. It is neither live API/account activation nor a provider, persistence,
JWT, or session implementation.
