# Spec 362 — Company details after first sign-in (invited contractors)

Owner request 2026-12-18. Follows spec 360 part 2: a contractor invited to a tender by email gets an account with a
temporary password. After choosing their own password, they fill in their company details before using the app.

## Owner answers

- Logo is optional (2026-12-18).
- Use the existing Blueprint look: same centred card as "Choose your own password", English and Arabic.

## Defaults chosen (owner may change)

- Required: the company name in at least one language (English or Arabic). Everything else is optional.
- Fields: name in English, name in Arabic, phone, address, logo. They are the same fields as Company profile, so the
  details show on printed forms and can be edited later on the Company profile page.
- Only companies created by a tender invitation email see this step. Existing and self-registered companies do not.
- Only the company administrator sees the step (the invited account is one).

## Behaviour

- `companies.profile_setup_required` is set to true when spec 360 creates a company from an invitation email.
- `GET /api/v1/me/company-setup` returns `{ required }`: true while the flag is set and the person is that company's
  administrator.
- `POST /api/v1/me/company-setup/commands:finish` with `record_version` (the company profile's) and `name_en`,
  `name_ar`, `phone`, `address` (string or null). Refused with 422 unless one name is given. It saves the profile
  lines, renames the company (and its first account, if it still carried the invited name) to the English name, or the
  Arabic name when no English one is given, and clears the flag. A company that already finished gets 409.
- The logo uses the existing Company profile logo upload (PNG, JPEG or WebP, up to 512 KB).
- The dashboard shows only this card while `required` is true, after the password step. Finishing opens the Home page.
