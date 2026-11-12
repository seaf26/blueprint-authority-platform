# Tender preview seed idempotency verification

## Result

Independent source review found no defect in the six deterministic child-row helpers. They accept an existing row only when its deterministic identity, natural-key scope, and persisted business payload match. If the natural key is absent, they reject an occupied deterministic ID and alternate rows that collide on the file or CV natural key before inserting. These checks cover qualification evidence, addendum recipients, draft evidence and team members, and sealed-bid evidence and team members.

The addendum recipient comparison includes the addendum, Tender, project, and company. Evidence comparisons include parent, file version, envelope or evidence kind, command ID where present, and decoded evidence reference. Team comparisons include parent, name, role, CV file version and version, command ID where present, and sealed-bid Tender/project/company/bid-version scope.

Controlled FileVersion reuse checks project and company/Tender/contract scope, owning record and business version, PDF media type, lifecycle, evidence kind, uploader, object version/checksum, and null replacement state. This prevents accepting a reference with a different scope, version, media type, or replacement relationship.

## Regression coverage adjustment

The existing source regression sampled only some of those comparisons. Its assertions now cover each helper's natural-key collision lookup and the complete persisted business-field comparisons, as well as the required FileVersion scope/version/media/replacement predicates. This changes source-level coverage only; the test itself was not executed.

## Verification limits

- PHP syntax checks passed for the seeder and source regression.
- Scoped `git diff --check` passed for the seeder, regression, and this report.
- No tests, seeders, database, browser, or suite checks were run. Runtime rerun and collision behavior therefore remains unverified.
- This verification does not claim task completion.
