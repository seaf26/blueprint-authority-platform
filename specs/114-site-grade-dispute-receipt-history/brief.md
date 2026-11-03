# Site grade-dispute receipt history

- **Task:** E-06 follow-up; let the submitting Contractor view persisted receipt/history for its own Grade C/D dispute submissions.
- **Scope:** read-only status (`submitted`), server submission time, immutable dispute reference, and exact original Grade C/D decision reference. Display the record on the current inspection page in English and Arabic.
- **Authority:** existing `site.ir.dispute` contract, Site grade-dispute table, exact current Contract/Project scope, awarded Contractor company, current `contractor-site-manager` role and current grant. Reuse the existing scoped session/BFF boundary.
- **Explicit limits:** no Consultant/Owner adjudication, reviewer assignment, notifications, new evidence access, grade or inspection mutation, NCR, payment effect, or signature rule. The original grade remains unchanged.
- **Owned files:** Site repository/service/controller/route and Site OpenAPI/route inventory; web BFF/data adapter/route and inspection page/locales; this brief and verification checkpoint.
- **Starting revision:** `2e97584b2c920144f9a341c978dbae7b5cc638a9` on `main`; implementation branch `feature/site-dispute-receipt-history`.
- **Checks:** PHP formatting/static checks, OpenAPI lint, contract validation, web lint/typecheck/build, and diff check. No test files are in scope for this pass.
- **Next dependency:** no decision is needed for a read-only Contractor-owned receipt. Adjudication remains a separate future contract decision.
