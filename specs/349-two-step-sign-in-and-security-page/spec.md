# Two-step sign-in, security page and pen-test readiness (spec 349)

Step 4 of the competitor gap plan ("Trust", 9 Dec 2026, size S, 2-3 weeks). Big owners and consultants ask for a
two-step sign-in and a security page before they buy. We have neither: sign-in is a password-only exchange
(web BFF -> `/oauth/token`, password grant), the account page has no security settings, and the public site has no
security page. Outside costs: the penetration test (about $3k-10k) is arranged by the owner; this spec only prepares for it.

## Owner decisions (9 Dec 2026)

1. **Method: a code sent by email.** Not an authenticator app. (The recommended app option was declined.) This means the
   feature depends on email being delivered: the local `MAIL_MAILER=log` writes the code to the log for testing;
   production needs a real mail provider before this can be switched on.
2. **Who must use it:** optional for everyone; a company's billing administrator can require it for the whole company.
   Always required for the platform's own administrators.
3. **Security page:** public, plain facts of what is really built, no badges or certificates claimed until they exist.

## How it works

- After the password is right, if two-step applies to this person, no token is issued yet. The API emails a 6-digit
  code and returns a short-lived "challenge". The code (not the password) then finishes the sign-in.
- Codes: random, stored only as a hash, valid 10 minutes, one use, 5 wrong tries then the challenge is dead, a new code
  at most once a minute and 5 an hour per person, every send and failure logged in the audit. Same answer whether or not
  the account exists, so nothing leaks.
- Where it applies: the person turned it on in their account; or their company requires it; or they are a platform
  administrator. A company requirement starts for people at their next sign-in (a person can still change nothing about it).
- Email is the only second step, so changing the account's email or password while a challenge is open cancels it.
- The refresh-token exchange is unchanged: two-step is asked at sign-in, not at every refresh.

## Phases

| Phase | What | Status |
|---|---|---|
| 1 | Server: code table and rules above, sign-in challenge and verify routes (new unpinned OpenAPI file), company requirement setting, tests | Built 9 Dec 2026 |
| 2 | Web sign-in: code screen (EN and AR), resend with countdown, errors that say nothing extra, BFF routes | Built 9 Dec 2026 |
| 3 | Settings: a person turns it on or off (off asks for a code first); billing admin requires it for the company | Built 9 Dec 2026 |
| 4 | Security page on the public site (EN and AR): plain facts, last-updated date, no contact details yet | Built 9 Dec 2026 |
| 5 | Pen-test readiness: scope document, a safe test company with practice accounts, list of known weak spots, then fixes after the report | Prepared 9 Dec 2026; the test itself and its fixes wait for the owner |

## Phase 1 notes (built 9 Dec 2026)

- Public routes `POST /api/v1/auth/sign-in/start` and `/verify` (contract `contracts/openapi/two-step-sign-in.yaml`).
- The check is in the API: the User model's Passport hook refuses the password grant for a person who needs two-step unless they verified a code in the last 2 minutes (used once). Tested by calling `/oauth/token` directly.
- Codes: 6 digits, stored as a keyed hash, 10 minutes, 5 tries, new code once a minute and 5 an hour; a newer code cancels older ones; every send, failure, lock and success goes to the onboarding audit.
- Columns: `users.two_step_enabled`, `companies.two_step_required`, table `two_step_challenges`. The routes to switch them on or off come in phase 3.
- Platform company members always need it, controlled by `TWO_STEP_PLATFORM_REQUIRED` (default true). The local `.env` sets it to false only so the practice platform admin can sign in until the code screen exists (phase 2); remove that line then.
- Mail is queued; locally it goes to the log.

## Phase 2 notes (built 9 Dec 2026)

- The sign-in form gets a second screen (EN and AR): 6-digit box (digits only, left-to-right even in Arabic), Confirm, "Send a new code" with a countdown, Back, and plain errors ("not right or expired"; "too many codes" with minutes to wait).
- The same-origin route `/api/auth/login` handles both steps: without a code it checks the password and answers 202 with a challenge (no session) when a code is needed; with challenge and code it verifies, then signs in. The password stays only in the open form (memory) until sign-in finishes or Back is pressed.
- If the API has no sign-in route (an API older than spec 349), the web app signs in as before. This is safe: a newer API enforces the code in its own password grant.
- The practice API copy in WSL (`/root/bap-run`, port 18080) is older than this work, so the real code step could not be run end to end there; the screen was checked in the browser with mocked answers (English, phone size), and the API side by tests. The practice platform admin keeps `TWO_STEP_PLATFORM_REQUIRED=false` in the local `.env` for now.

## Phase 3 notes (built 9 Dec 2026)

- API (all signed-in): `GET /me/two-step` (state), `PUT /me/two-step` (own switch), `POST /me/two-step/code` (email a code), `PUT /company/two-step` (billing administrator only; 403 for anyone else; Platform company accounts are never "billing administrators" here). Audit actions: two-step.enabled, .disabled, .company-required, .company-optional.
- Turning on is one click. Turning off asks for a code emailed to the same person (someone else's or a used code is refused). If the company or the platform requires it, the person's switch is shown on and locked.
- A company requirement starts at each member's next sign-in; the billing administrator's own account is covered too.
- Web: a "Two-step sign-in" block in the account page's security card (EN and AR); the company switch shows only to a billing administrator. If the API has no such route (older API), the block is left out.
- Not seen in the browser: the practice API copy is older, so the card cannot appear there yet (see phase 2 notes).

## Phase 4 notes (built 9 Dec 2026)

- Public page `/security` (Arabic: `/ar/security`), in the site menu, sitemap and language switch. Wording in `apps/web/src/lib/i18n/security-copy.ts`, "last updated 9 December 2026".
- Two lists: "Built and working today" (access by contract role, files never overwritten, files served only to people who may open them, audit trail, two-step, passwords and sessions, private drafts) and "Not yet, said plainly" (no certificates, penetration test planned not done, hosting location not final, only the emailed code as second step).
- No badges, no certificate claims, no contact details (owner decision). A test blocks words like "certified" and "compliant" and requires the "no ISO 27001 / SOC 2" line.
- **Keep this page true:** when hosting is chosen, when the penetration test is done, or when a new protection ships, edit the copy file and the date. The owner should read the wording before the site goes public.

## Phase 5 notes (prepared 9 Dec 2026)

- `pen-test-readiness.md` in this folder: what to hand the tester, scope and rules, the safe staging environment (not built: no hosting yet), a candid list of 13 known weak spots, and a pre-test checklist.
- Fixed now from our own review: (1) sign-in limits were shared by all visitors because the API only saw the web server's address; the web app now passes the visitor address (trusted only with the shared secret) and sign-in has a per-account limit; (2) unknown email addresses answered faster than wrong passwords; (3) baseline browser security headers on every page.
- Still open and written down: full Content-Security-Policy, account lock after many failures, recovery when email is lost, dependency updates, route rate limits, the revoked-access download test that fails today.
- The test itself (booking, staging, report, fixes, retest) is the owner's step; after it the `/security` page must be updated.

## Open points (settled above unless listed)

- Where the check sits: the web app calls the standard password grant today. The challenge has to be enforced in the API
  (not only the web app), so the password grant must refuse a person who needs two-step unless they hold a verified challenge.
- Real mail provider for production (nothing in the code decides this; the owner chooses).
- Practice accounts: none turn on two-step by default, so the page checks and other tests keep working.

## Not in this spec

Authenticator apps, SMS codes, hardware keys, single sign-on (its own step in the plan), device remembering.
