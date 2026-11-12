# F-01 quantity provenance guard verification — 2026-11-08

## Scope

Independent source review of the IPC submit response projection, synthetic regression, and checkpoint report at revision `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`. No tests, database commands, builds, browser checks, or external systems were used.

## Findings and correction

The ID/version/quantity comparison is order-independent: it indexes response lines by accepted-quantity ID plus business version, rejects duplicate composite references, and checks every submitted line. Equal line counts plus unique requested IDs mean a missing, extra, or duplicate response source cannot pass. Claimed quantities must be decimal strings and equal the submitted string exactly. Non-2xx responses retain the existing status mapping; malformed JSON or malformed 2xx data resolves to `unavailable`.

One gap was found: a response with matching lines and `state: submitted` but no valid outcome marker could be projected as submitted. The parser now accepts only the API's `committed` and `historical-result` outcome values. The synthetic regression covers a valid match, a mismatched source version, and a malformed success missing its outcome.

## Scope review

The change reads only the submitted quantity lines and the existing claim outcome. It adds no price, monetary amount, rate, certification, payment eligibility, invoice, bank, transfer, or payment-effect field or behavior. The checkpoint report explicitly states F-01 is incomplete while period/rate/value terms remain unresolved.

## Changed paths

- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/scripts/dashboard-data.test.mjs`
- `docs/superpowers/plans/2026-11-08-f01-claim-quantity-verification.md`

## Checks

- `node --check apps/web/src/server/auth/dashboard-data.mjs` — passed.
- `node --check apps/web/scripts/dashboard-data.test.mjs` — passed.
- Scoped `git diff --check` for the source and test — passed.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-f01-claim-quantity-verification.md` — passed (expected untracked-file exit code handled).
- Test suite intentionally not run, per the task boundary.
