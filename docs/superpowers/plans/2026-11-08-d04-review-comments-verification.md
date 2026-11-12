# D-04 comment inbox parser — independent verification

**Date / revision:** 2026-11-08; reviewed checkpoint at `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.

## Review result

The scoped inbox parser requires the public contract envelope: project ID, comment array, pagination object with bounded integer `itemCount` and null or correctly shaped cursor, and metadata with UUID correlation ID, parseable `data_as_of`, and positive integer `source_version`. Each comment is separately validated and allowlisted; a response is rejected if any record is invalid or parsed count differs from `itemCount`.

The focused synthetic coverage now demonstrates a valid populated page, a valid empty page, missing metadata, a contradictory item count, and direct HTTP mappings: 401 to unauthenticated, 403/404 to indistinguishable inaccessible, and 503 to unavailable. Invalid successful responses map to unavailable through the existing decoder. The tests exercise the loader/parser path with synthetic responses and do not depend on other dirty behavior for these cases.

The changes do not touch authorization, exact revision identity, response attribution, Owner-only closure, or comment history. Those accepted workflow requirements remain outside this parser hardening and are not independently reverified here. D-04 is not complete.

## Checks

- `node --check apps/web/src/server/auth/dashboard-data.mjs` — passed.
- `node --check apps/web/scripts/dashboard-data.test.mjs` — passed.
- `git diff --check -- apps/web/src/server/auth/dashboard-data.mjs apps/web/scripts/dashboard-data.test.mjs` — passed.
- New verification report whitespace check with `git diff --no-index --check /dev/null <report>` — passed.
- Tests, database commands, build, and browser checks were not run, as directed.

## Remaining scope

Full D-04 acceptance still requires the focused API scope and exact-version lifecycle verification, broader contract and Web bulk checks, MySQL concurrency evidence, and authenticated synthetic English/Arabic review. Optional markup/meeting-reference and notification delivery decisions also remain unresolved.
