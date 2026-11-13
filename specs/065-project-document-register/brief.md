# Project document register — task brief

- **Goal:** give Tender publishers a project-scoped source for BOQ, conditions and specifications, with Owner-visible exact-version metadata and immutable FileVersion links.
- **User decision:** Seaf chose a project documents register as the source for the Tender picker on 2026-10-26.
- **Ownership:** Projects owns the document-register record and history; ControlledEvidence owns immutable file bytes/version/checksum; Tender consumes exact registered versions and remains the publication authority.
- **Authorization:** reuse the existing Owner `tender.publish` project grant and procurement role for list/upload. Resolve current authority again during upload finalization. Never treat project visibility alone as file access.
- **Rules:** allow the categories required by T-01 (`boq`, `conditions`, `specifications`) and the existing `penaltyRules` source category; do not invent MIME, size, retention, or procurement rules. Each upload creates an exact version. Do not overwrite prior versions or expose storage/provider fields.
- **Delivery:** add MySQL tables, module service/repository/controller, tests, and the Next.js BFF/form integration. Tender publication accepts only current project-register versions plus the Design freeze pins already resolved server-side.
- **Checks:** MySQL feature tests for authorized/denied scope, exact category and version, immutability, retries, cross-project IDs and no private locator disclosure; web tests, typecheck, lint and build; API and contract gates.
- **State:** implementation updates are unverified `dev` test snapshots. No merge, deployment, provider activation, real notifications or payments. T-01 remains In progress until Owner's end review.
