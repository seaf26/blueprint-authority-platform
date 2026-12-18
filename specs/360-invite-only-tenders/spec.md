# Spec 360 — Public or invite-only tenders

Owner request 2026-12-18. Owner answers: outside contractors get an account and password by email (waits for a mail
provider); more companies may be invited until prequalification closes; invitations are never removed and are logged.

## Part 1 (built): choice + inviting companies already on the platform

- Tender form, step 1: "Who can see this tender?" — **Public** (every contractor company sees it, as before) or
  **Invite-only** (tick contractor companies from a searchable list; at least one).
- The choice is saved as an *access intent* under the same Idempotency-Key the publish command uses
  (`POST /api/v1/projects/{projectId}/tender-access-intents`). Publishing applies it in the same transaction, so an
  invite-only tender is never visible to everyone, and the pinned publish contract is unchanged.
- An invite-only tender appears in "Available tenders" and accepts registration only for invited companies; others get
  404 (they cannot tell it exists).
- Owner tender page: "Invited companies" card — each company, when and by whom it was invited, registered or not, and
  "Invite more" while the tender is published and prequalification has not closed. A public tender shows a one-line note.
- Only the project's owner procurement manager (tender.publish) reads or changes access; anyone else gets 404.
- Contract: `contracts/openapi/tender-access.yaml`. Tables: `tender_access_intents`, `tender_access_settings`,
  `tender_invitations`.

## Part 2 (built 18 Dec): invite by email

- Owner decision 2026-12-18: email with password. The mail provider is now connected on the live server.
- In the invite-only part of the form, and under "Invite more", the owner may add rows of company name + email and
  one optional message (up to 2000 characters).
- For an email not on the platform: a Contractor company and its first account are created (company administrator and
  billing administrator, like a self-registered company), with a 16-character temporary password and
  `users.must_change_password = true`. The account gets the contractor contracts manager and estimator roles on that
  tender only (one year), so it can register, qualify and bid. The company is invited, and an English + Arabic email
  with the tender number, owner, message, sign-in link, email and password is queued after the transaction commits.
- For an email already used by a contractor company: that company is invited and emailed without sign-in details.
- An email used by someone who is not a contractor company is refused (`EMAIL_IN_USE`).
- At sign-in, while `must_change_password` is true, the dashboard shows only the "Choose your own password" card.
  Changing the password (or resetting it) clears the flag. `GET /api/v1/me/password-status` tells the web app.
- Tables: `tender_invitations.invited_email`, `tender_invitations.account_created`,
  `tender_access_intents.outside_invitees`, `tender_access_intents.message`.

## Later parts (not built)

- Bell notification to an invited company.
