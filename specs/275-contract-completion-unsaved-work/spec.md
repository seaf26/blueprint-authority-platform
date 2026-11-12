# Contract completion and defect draft protection

## Purpose

Protect practical-completion configuration, certificate evidence, and defect report/correction/closure drafts from accidental navigation.

## Acceptance

- Configuration, certificate issue, defect report, correction, and each defect's closure form register draft edits with the shared navigation guard.
- A matching `created` or `replayed` result clears only its own draft. Countersign is an immediate command and does not create a draft marker.
- Failed, denied, conflicted, or unconfirmed actions preserve the draft. Inputs lock while a command is pending so the submitted payload cannot change under it.
- The shared guard handles browser exit, same-origin dashboard navigation, and history traversal with English and Arabic copy.
- No signature policy, DLP duration, retention/payment behavior, or contract completion rule is inferred.

## Verification plan

The deferred source assertions are appended to `apps/web/scripts/contract-completion-navigation.test.mjs`. Include them in the final Web script suite, lint/typecheck/build, and authenticated Owner/Contractor/Resident Engineer EN/AR browser pass. No checks were run in the code-first batch.

## Status

Implementation is present but unverified. M-05/W-04 remain open pending bulk verification, independent review, and owner acceptance.

## M-05/W-04 correction selector authority follow-up — 2026-11-13

The correction form now consumes the server-derived per-defect
`can_record_correction` capability from the completion workspace. It offers
only current open defects assigned to the authenticated actor's company and
shows localized empty-state copy when none qualify. Command authorization
remains server-enforced. Regression sources are deferred to the coordinated
Contract/Web verification pass; M-05/W-04 remain open.
