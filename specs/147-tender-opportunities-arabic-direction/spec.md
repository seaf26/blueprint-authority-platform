# Tender opportunities Arabic direction and language boundary

## Goal

Make the existing Contractor Browse Tenders page expose its chosen locale to assistive technology and render Arabic content in RTL without reversing technical or user-supplied references.

## Current implementation and gap

- `apps/web/src/app/(main)/dashboard/tenders/browse/page.tsx` already loads `ba_locale`, uses the bilingual `opportunities` dictionary, and formats dates with `en-GB` or `ar-EG`.
- The dashboard shell already sets inherited `dir` from the selected locale and places the Arabic sidebar on the right; it does not set a page-specific `lang` boundary for child page copy.
- The Browse Tenders page's root content does not explicitly set `lang` or `dir`. Its layout currently inherits direction from the shell, but the page does not declare the language context for assistive technology or make its locale boundary explicit.
- Package numbers, project labels, and section references may be user- or system-originated mixed-direction text and should be isolated from surrounding Arabic copy.
- Registration behavior is already implemented through the current scoped opportunity read and same-origin registration BFF; this task changes presentation only.

## Scope

- Set `lang={locale}` and `dir={locale === "ar" ? "rtl" : "ltr"}` on the Browse Tenders page root so all visible page content and the registration control receive an explicit locale boundary, consistent with other active workflow pages.
- Isolate package number, project label, and section reference content with `dir="auto"` to preserve natural reading direction.
- Localize the browser document title from the current locale dictionary as well as the visible page heading.
- Preserve locale-aware dates, labels, opportunity ordering, registration eligibility, endpoint payloads, and all existing permission/error behavior.
- No API, contract, database, seed, account, or business-workflow change.

## Synthetic data and acceptance identity

- API regression source: Tender registration/opportunity feature coverage in `apps/api/tests/Feature/Tender/TenderRegistrationTest.php` and current opportunity projection implementation `apps/api/app/Modules/Tender/Services/ListTenderOpportunities.php`. These use transient synthetic accounts, companies, published Tender packages and `Passport::actingAs`; no password is needed for API tests.
- Browser role source: existing local login page's **Sign in as Contractor** preview action, provisioned by `apps/api/database/seeders/LocalTenderRegistrationPreviewGrantSeeder.php`. Password values remain in ignored local environment configuration and must not be copied to this spec or tool output.
- Browser data prerequisite: the Contractor session needs current `tender.register` scope and at least one synthetic published opportunity. The current local preview seeder may already register its company to the existing review Tender; if Browse Tenders returns no unregistered opportunity, record that state and defer the registration-action walkthrough rather than altering the seed/database in this presentation-only task.

## Acceptance criteria

1. English page content and child registration control inherit `lang="en"` and `dir="ltr"`.
2. Arabic page content and child registration control inherit `lang="ar"` and `dir="rtl"`; this makes the page boundary explicit and preserves the existing dashboard shell's right-side sidebar.
3. Package number, project label, and section references render in natural direction using bidi isolation; known labels and evidence categories remain translated.
4. The browser document title follows the selected locale.
5. Dates remain formatted for the selected locale, and the registration request path, payload, eligibility, states, and responses are unchanged.
6. No API, policy, data, credential, seeder, account, or Tender workflow changes are introduced.
7. No tests or checks run during the coding phase. Source regression, Web checks, and authenticated browser review remain in the bulk verification checklist.

## Dependencies and files

- Depends on existing opportunity projection and Contractor registration flow in `specs/057-tender-registration-runtime/` and `specs/060-tender-qualification-runtime/`.
- Change `apps/web/src/app/(main)/dashboard/tenders/browse/page.tsx` only.
- Record per-task deferred verification in `tasks.md`; do not update Notion or parent task status from this presentation slice.

## Deferred bulk verification

- Add/run a source regression that verifies the page locale boundary and bidi isolation without changing the registration payload.
- Run the focused dashboard-data/Web suite, lint, typecheck, and production build in the agreed bulk pass.
- Walk the page in English and Arabic using the local Contractor preview role with synthetic published opportunity data; inspect empty/denied/unavailable and registration result states.
- Keep the relevant Tender registration and dashboard acceptance open until full criteria, current bulk evidence, and Owner review pass.
