# Design revision-status localization verification

## Verdict

The test-only delta in `apps/web/scripts/design-transmittal-localization.test.mjs` covers the requested source-level localization and bidi contracts. No concrete test defect was found, so the test was left unchanged.

## Exact scope

- Reviewed the test assertions against the existing `transmittal-composer.tsx`, Design `page.tsx`, and `dashboard-locale.ts` shared paths.
- Confirmed the seven revision statuses listed in Spec 161 are asserted in both English and Arabic: `awaiting_evidence`, `draft`, `submitted`, `pending-ceo-approval`, `approved`, `rejected`, and `frozen`.
- Confirmed the test checks the parent page's root `lang` and locale-derived `dir`, locale-specific copy passed to `TransmittalComposer`, automatic direction for drawing number and title, and explicit LTR isolation for the revision code.
- Confirmed the asserted labels and JSX patterns match the current shared source. The assertions inspect source text and do not claim runtime behavior.
- No production files or the reviewed test were modified. This verification record is the only file added for this task.

## Syntax result

- `node --check apps/web/scripts/design-transmittal-localization.test.mjs` — exited 0.

## Findings and fixes

- No concrete test defect found; no test fix was needed.
- The seven asserted states match the closed revision-status set in `specs/161-design-revision-preview-status/spec.md` and the current locale dictionaries.
- The root RTL boundary and directional rendering assertions match the inspected Design page and transmittal composer.

## Remaining verification

The focused test itself was not run. Bulk test/runtime verification remains pending, including the authenticated English/Arabic browser walkthrough required by the completion plan. This source review and syntax check do not establish runtime behavior.
