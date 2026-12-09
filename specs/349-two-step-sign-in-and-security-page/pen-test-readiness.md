# Penetration test readiness (spec 349 phase 5)

Written 9 Dec 2026 for the owner, who arranges and pays the outside tester (about $3k-10k). Nothing here is a claim
that the system is secure; it is what we hand the tester, what we already know is weak, and what we fixed first.
Keep this file true: update it when something changes, and mirror anything customer-facing on the `/security` page.

## 1. What to hand the tester

**System:** a web app (Next.js) that signs people in and talks to a Laravel API; MySQL, Redis, queue worker, scheduler;
private file storage for drawings and documents. Two languages (English, Arabic). Construction projects shared by
three kinds of company: Owner, Consultant, Contractor, each seeing only what its contract role allows.

**In scope**
- The web app and the API behind it, on a separate test environment (section 2), never on real data.
- Sign-in, the emailed two-step code, password reset, invitations, sessions and refresh.
- Access control between companies and roles: can company A ever read or change company B's records or files?
- File upload and download (drawings, documents, signatures, logos, voice notes), including downloads after access is withdrawn.
- The public website and the public security page (claims must be true).
- Cross-site request forgery protection, security headers, error messages, rate limits.

**Out of scope**
- Denial-of-service and load testing; social engineering of staff; physical access.
- Third-party services we do not run (mail provider, Autodesk viewer, Paymob, hosting provider).
- Production, until the owner agrees in writing.

**What we want back:** a written report with severity, steps to reproduce, and advice per finding; a retest of the
fixes; and permission to say on the security page that an independent test took place and what it covered.

**Rules for the tester:** use only the test accounts we give; stop and tell us on finding real personal data; report
critical findings the same day; do not publish details before fixes are agreed.

## 2. The safe test environment (owner action needed)

No hosting is chosen yet (go-live runbook, section 1), so there is no staging to point a tester at. Before the test:
1. A separate staging server, built from `deploy/docker-compose.production.yml`, with its own database and secrets
   (never copies of production keys) and a real mail provider or a catch-all inbox the tester can read for codes.
2. `APP_DEBUG=false`, `TWO_STEP_PLATFORM_REQUIRED=true`, preview sign-in off (it only works in development builds).
3. Practice data only: three companies (Owner, Consultant, Contractor), plus a fourth unrelated company as the "stranger",
   each with a few people in different roles; one project with a signed contract so site, payment and drawing flows exist.
   Our existing practice accounts and the "realistic cycle" seed are the starting point; passwords must be new and strong
   and given to the tester by a private channel.
4. Two-step turned on for some accounts and required for one company, so the tester exercises both paths.
5. The server in front of the web app must set `X-Forwarded-For` itself (overwrite, never append a visitor-supplied value).

## 3. Known weak spots (our own review, 9 Dec 2026)

Honest list, most important first. "Not checked" means we have not looked yet and want the tester to.

| # | Weak spot | State |
|---|---|---|
| 1 | Sign-in limits were per address, but every visitor reached the API from the web server's one address, so ten attempts a minute from anyone blocked everyone (and gave no real protection per person). | **Fixed in this phase**: the web app passes the visitor address (believed only with the shared secret) and sign-in also has a per-account limit of 8 a minute. |
| 2 | Whether an email address exists could be guessed from response time (unknown addresses skipped the password check). | **Fixed in this phase**: unknown addresses now pay for one hash check. |
| 3 | No clickjacking, MIME or referrer protections on web pages; no browser feature policy. | **Fixed in this phase**: baseline headers on every page (HSTS in production). Takes effect when the web server restarts. |
| 4 | No full Content-Security-Policy (only `frame-ancestors`). Pages use inline scripts and styles, so a strict policy needs work. | Open. Planned after the test report. |
| 5 | No long lock on an account after many failed passwords, only the per-minute limit. | Open; decide with the tester's advice. |
| 6 | A verified emailed code is good for the next sign-in of that person for 2 minutes and is not tied to the browser that entered it. Someone who already has the password could use that window. | Open, low risk (needs the password). |
| 7 | If a person loses access to their email, there is no recovery path for two-step yet; a company or platform administrator would have to change the email. | Open; design before launch. |
| 8 | The access token lifetime for production is not set (API refuses to run until it is). | Owner decision, runbook item 3. |
| 9 | Software dependencies (Next.js, Laravel) may have security advisories; updates are in another work stream. | Open, must be done before go-live (runbook item 11). |
| 10 | Not every API route has a rate limit (41 of about 437 route lines mention one). | Open; tester should probe expensive or sensitive routes. |
| 11 | No virus scanning of uploaded files; files are served as downloads with fixed content types. | Not checked in depth. |
| 12 | Files stop downloading after access is withdrawn. The automated test for this fails today for an older, unrelated reason ("FileVersion metadata is immutable"), so we cannot show it passing. | **Fix the test before the tester starts**; tester to verify by hand. |
| 13 | Email codes are only as safe as the person's mailbox. Authenticator apps and single sign-on do not exist yet. | Accepted by owner (9 Dec 2026). |

## 4. Before the tester starts: checklist

- [ ] Staging exists and is separate from everything real (section 2).
- [ ] Item 12: the revoked-access download test passes again.
- [ ] Items 1-3 are live on staging (web server restarted with the new headers).
- [ ] Test accounts and the stranger company prepared; two-step on for some, required for one company.
- [ ] Mail provider or catch-all set so the tester receives codes.
- [ ] Owner has agreed scope, dates, and the right to name the test on the security page.
- [ ] Someone is named to receive same-day critical reports.

## 5. After the report

Fix by severity, retest, then update `/security` (move "penetration test" from "Not yet" to "Built", with the date and
scope, and only what the report supports) and this file. Never claim a certificate the test does not give.
