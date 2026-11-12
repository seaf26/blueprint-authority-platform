# D-07 preview-state independent verification

## Result: PASS — scoped source review and allowed checks

Verified in the `feature/blueprint-completion` checkout. The requested behavior is present, the D-07 English and Arabic messages are present, and no concrete in-scope defect was found. No code fix was needed.

## Scope and diff evidence

- The requested component, regression source, implementation report, and this verification report are untracked (`??`) in this checkout; they were reviewed as complete added files. There is no tracked pre-change component or regression source to compare line by line.
- `apps/web/src/lib/i18n/dashboard-locale.ts` is modified (`M`). Its working diff contains many unrelated locale additions from the broader dirty tree. This review checked the D-07 revision-evidence entries only and left all unrelated hunks untouched.
- The checkout has substantial unrelated staged/unstaged and untracked work, including `tmp/`. None of that state was modified.

## Acceptance review

- `evidence-preview.tsx`: HTTP `503` sets `unavailable`, rendered with the temporary-unavailable copy. HTTP `401`, `403`, and `404` all set the same `access-changed` state. Other non-OK responses, unexpected content-type or `nosniff` headers, and bounded-reader failures go to the generic `error` state; unsupported file formats retain their distinct unsupported state.
- Error states render localized copy and the revision status badge only. They do not render response bodies or file metadata. The component uses the project/drawing/revision tuple and reads only the content-type and nosniff headers for validation; it does not inspect or display filenames, storage paths, object versions, or file-version identifiers.
- Abort and object-URL lifecycle is present: close and unmount abort pending requests; request-number guards ignore stale responses; object URLs are revoked on close and unmount. Since the component is an untracked addition, a historical unchanged-vs-baseline comparison is unavailable; source review confirms the expected lifecycle behavior remains in the delivered component.
- English D-07 copy is at `dashboard-locale.ts:559-565`; Arabic copy is at `dashboard-locale.ts:2919-2925`. Both provide preview, generic failure, temporary-unavailable, access-changed, and unsupported messages. The access-changed messages are neutral and do not distinguish denial from missing evidence.
- The regression source includes assertions for status mapping, locale copy, stale-request protection, abort, and URL revocation. Per instruction, it was syntax-checked only and was not executed.

## Allowed checks

- `node --check apps/web/scripts/design-revision-evidence-preview.test.mjs` — passed (exit 0; syntax only).
- `git diff --check -- apps/web/src/lib/i18n/dashboard-locale.ts` — passed (exit 0; tracked scoped diff).
- For the untracked component, regression source, and report, `git diff --no-index --check -- /dev/null <path>` emitted no whitespace diagnostics. Each returned exit 1 because the added file differs from `/dev/null`; this is the expected comparison status, not a whitespace-check failure.
- No test suite, lint, typecheck, build, API, database, seed, browser, or contract check was run.

No Git mutation, external effect, or unrelated file edit was performed.
