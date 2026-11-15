# Tender technical review requires a nonblank score

## Requirement

Technical assessment submission parses score input so blank or whitespace-only values and non-finite numbers are rejected, while an explicitly entered `0` remains numeric zero. JavaScript converts an empty string to `0`, which can otherwise pass validation when the configured minimum is zero.

## Acceptance criteria

- A blank or whitespace-only score prevents submission and reports the existing incomplete-fields message.
- Non-finite score input is rejected before submission.
- An explicitly entered `0` remains valid when it is within the configured criterion range.
- Parsed scores feed the configured minimum/maximum and required evidence checks before payload construction; weighted-score calculation, request shape, and draft/navigation behavior remain unchanged.

## Verification

The existing technical-review source regression imports the pure parser and asserts blank, whitespace, explicit-zero, decimal, and non-finite cases, along with parsed-value range, evidence, and payload checks. Runtime checks are deferred to the coordinated bulk pass.
