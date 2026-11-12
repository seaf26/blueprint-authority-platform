# Account settings independent verification

## Result

Reviewed the account settings change on `feature/blueprint-completion`. No confirmed defects were found in the scoped account route, navigation, preference wiring, sign-out path, bilingual copy, or password-unavailable presentation.

## Findings

- `apps/web/src/app/(main)/dashboard/account/page.tsx` obtains identity through the existing authenticated `currentCustomer(handle)` read and displays only the account label and company ID. It includes no identity editing action.
- `apps/web/src/app/(main)/dashboard/_components/sidebar/nav-user.tsx` links to `/dashboard/account`, with the localized account settings label. The dashboard layout supplies current account data to this navigation component.
- Language switching calls the existing `saveDashboardLocale` server action, which writes the `ba_locale` cookie and refreshes the route. Appearance controls call the existing preferences store; the preference registry assigns those options cookie persistence.
- Sign-out posts to `/api/auth/logout` with the existing CSRF token. The route checks trusted origin and CSRF, deletes the current session, and clears the session and CSRF cookies.
- Both the ready and unavailable account views set `lang` and `dir` for EN/AR. The account label is inside `<bdi dir="auto">`; the company ID is explicitly LTR.
- The password section displays unavailable status and explanatory EN/AR copy. The page no longer renders the password form or collects credential inputs. The pre-existing identity password route and service were not changed by this UI update.
- `apps/web/scripts/account-settings.test.mjs` covers page wiring, bilingual unavailable copy, and exclusion of the password form and credential fields. The account report accurately says tests, build, lint, and browser walkthrough were not run.

## Checks

- `node --check apps/web/scripts/account-settings.test.mjs` — passed.
- `git diff --check` scoped to the account page and locale dictionary — passed.
- Whitespace scan of the verification report — passed.
- Tests, build, database commands, and browser walkthrough were not run.

This checkpoint does not claim broader W acceptance is complete.
