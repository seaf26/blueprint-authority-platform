# Company Billing dashboard localization — tasks

- [x] Add complete English and Arabic strings for the current Billing page states and metadata.
- [x] Resolve the existing locale cookie and render the Billing page with matching language, direction, and locale date format.
- [x] Preserve raw subscription values and isolate mixed-direction values for readability.
- [x] Render nested accepted-plan entitlement values as structured EN/AR lists and fields with localized numbers and booleans; preserve unknown keys and values without inferring their meaning.
- [x] Add focused source regression coverage; leave it unrun until bulk verification.
- [ ] Bulk verification: web lint, typecheck, production build, relevant tests, and bilingual browser walkthrough when a synthetic Billing Admin account/data fixture is available.
- [ ] Review the exact implementation and record acceptance before changing any project task to Done.
