# T-03 tender addendum acknowledgement verification

- **Task:** T-03 — tender addendum acknowledgement concurrency-version fix.
- **Repository / branch:** `blueprint-authority-platform-pl14`, `feature/blueprint-completion`.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`.
- **Scope:** Reviewed the three changed paths named by the implementation checkpoint. The API controller and service were read narrowly to confirm the existing command contract; no other changed paths were reviewed.
- **Status:** Verification checkpoint only. T-03 remains open and is not claimed complete.

## Paths reviewed

- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx`
- `apps/web/scripts/tender-addendum-ui.test.mjs`
- `docs/superpowers/plans/2026-11-08-tender-addendum-acknowledgement-report.md`

## Findings

- The acknowledgement payload now binds `expected_concurrency_version` to `packageData.packageRecordVersion`. It continues to send `packageData.packageBusinessVersion` as `business_version` and the selected addendum's business version as `addendum_version`.
- The regression source checks for all three bindings and explicitly rejects `expected_concurrency_version: 1`. This detects restoration of the old hard-coded value, including when the current package record version has advanced above 1.
- The existing API controller accepts only the three declared version fields. `TenderAddendumService::acknowledge` compares the supplied concurrency version to the current locked package `record_version`, the business version to the package `business_version`, and the addendum version to the selected addendum `business_version`; mismatches return `stale` and the controller responds with HTTP 409.
- The UI treats only HTTP 202 as acknowledgement success. A 403 maps to the denied message, other non-success statuses map to error messages, and network errors map to an unconfirmed outcome. It does not parse or trust a response body as success.
- No email or financial opening, ranking, recommendation, award, or LOA path was enabled by the reviewed changes.

## Commands and results

Run from `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14` unless noted:

- `git diff -- 'apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx' 'apps/web/scripts/tender-addendum-ui.test.mjs' 'docs/superpowers/plans/2026-11-08-tender-addendum-acknowledgement-report.md'` — component diff confirms the dynamic concurrency binding and unchanged business/addendum version sources. The script and checkpoint report are untracked in this worktree, so Git did not display their contents in this diff; both were read directly.
- `cat docs/superpowers/plans/2026-11-08-tender-addendum-acknowledgement-report.md` — names the same three paths and records the implementation checkpoint and deferred tests.
- `cat apps/web/scripts/tender-addendum-ui.test.mjs` — confirms the regression source assertions described above.
- `sed -n '100,145p' 'apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx'` — confirms the payload and fail-closed HTTP status handling.
- `sed -n '132,172p' apps/api/app/Modules/Tender/Services/TenderAddendumService.php` — confirms the three API version comparisons and stale outcome.
- `cat apps/api/app/Modules/Tender/Http/Controllers/AcknowledgeTenderAddendumController.php` — confirms the accepted request fields and stale/denied HTTP mappings.
- `git diff --check -- 'apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx' 'apps/web/scripts/tender-addendum-ui.test.mjs' 'docs/superpowers/plans/2026-11-08-tender-addendum-acknowledgement-report.md'` — passed with no output for tracked diff content. Git does not include the untracked script and report in this check.
- `rg -n '[[:blank:]]+$' 'apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx' 'apps/web/scripts/tender-addendum-ui.test.mjs' 'docs/superpowers/plans/2026-11-08-tender-addendum-acknowledgement-report.md' 'docs/superpowers/plans/2026-11-08-tender-addendum-acknowledgement-verification.md'` — no trailing-whitespace matches.
- From `apps/web`, `node --check scripts/tender-addendum-ui.test.mjs` — passed (exit 0; no output). This was syntax validation only; the test file was not executed.
- From `apps/web`, `node -e 'const fs = require("node:fs"); const ts = require("typescript"); const file = "src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx"; const out = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true }); const errors = (out.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error); if (errors.length) { console.error(ts.formatDiagnosticsWithColorAndContext(errors, { getCurrentDirectory: process.cwd, getCanonicalFileName: x => x, getNewLine: () => "\n" })); process.exit(1); } console.log("TSX transpile syntax check passed");'` — passed (`TSX transpile syntax check passed`). No test suite was invoked.

## Tests and acceptance still outstanding

- The addendum UI test and all API/web suites remain unrun; the coordinated full test pass is deferred.
- Authenticated bilingual bidder walkthrough and the remaining T-03 acceptance criteria are outstanding. Owner review and linked BA-T06/BA-T07/BA-T08 acceptance remain outstanding.
- Addendum supersession persistence remains decision-gated. This verification does not establish full T-03 completion.
