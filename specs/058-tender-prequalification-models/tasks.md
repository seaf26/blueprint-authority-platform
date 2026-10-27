# Tasks

- [x] Add a MySQL table for one immutable prequalification configuration per Tender package.
- [x] Add Tender package and prequalification configuration Eloquent models with their relation and typed dates.
- [x] Keep the approved seven evidence categories and two-attempt maximum explicit in the model.
- [x] Connect package publication to Owner-supplied qualification dates, bid deadline, and opening time; enforce ordered future milestones.
- [x] Pin the exact specification versions and require explicit Owner-supplied proposed penalty terms and package bond requirement.
- [x] Derive required evidence categories so package-specific bid-bond evidence is conditional.
- [x] Update the proposed Tender API/schema for the package schedule and requirements.
- [x] Verify persistence, UTC instant storage, date casts, relation and immutability against MySQL.
- [x] Add authorized Tender evidence upload and initial submission commands with exact-current FileVersion validation.
- [x] Persist Owner-configured accepted MIME formats and enforce them on upload/submission.
- [x] Reject explicitly expired evidence without inferring expiration requirements for categories that have no expiry policy.
- [x] Add authorized evaluator decisions and permit one exact-version resubmission after Fail; verified against the current MySQL test database on 2026-10-27 (15 tests, 122 assertions).
- [ ] Owner review and acceptance.
