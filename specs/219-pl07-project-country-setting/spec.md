# PL-07 optional project country setting

## Purpose

Persist an optional ISO 3166-1 alpha-2 country code as project presentation context, alongside the existing locale, IANA timezone, and ISO 4217 currency. It helps project workspaces format regional information consistently. It is **not** a governing-law, tax, procurement-jurisdiction, or contractual term and must never be used to infer one.

Country remains unset until an authorized Owner records it. The application does not choose Egypt, another country, a timezone, or a currency by default, and does not derive one setting from another.

## Ownership and behavior

- `Projects` owns the nullable `projects.country` column. The existing shared `settings_version` is advanced when country changes.
- Current Owner `project.settings.manage` authority is required for changes. Expected-version conflicts, audit, and outbox behavior match the existing regional-settings command.
- Store only uppercase ISO 3166-1 alpha-2 codes recognized by Symfony Intl `Countries::exists`. Null clears the setting.
- Append before/after country values to the existing immutable project settings audit. Publish those values in the matching outbox event.
- Project creation accepts the optional country and includes it in the idempotency fingerprint, immutable creation audit, event, and response.
- Authorized project details expose the country through the existing scoped Project reference projection.
- The English/Arabic Owner create/edit surfaces accept the alpha-2 code and show it in LTR. Blank remains unset. No legal or financial workflow consumes it.

## Acceptance

1. An unset country remains null on project create and read; no default is introduced.
2. A currently authorized Owner can set a recognized code such as `EG`, clear it, and retry a project-create request idempotently with country included in the fingerprint.
3. Unsupported, malformed, stale-version, revoked-grant, non-Owner, and cross-company writes produce no project setting, audit, or outbox mutation.
4. Country changes preserve project ID, record version, business revision, project status, grants, timezone, currency, and locale.
5. Project detail, creation, settings, JSON Schema, OpenAPI, fixtures, BFF parsers, and English/Arabic UI share the same nullable field.
6. Regression sources cover valid, invalid, unset, clear, read, audit/outbox, retry, and UI contract cases. Execution is deferred to the coordinated bulk-verification pass.
7. A syntactically valid but unsupported alpha-2 country receives the stable `INVALID_COUNTRY` response, which the same-origin BFF maps to the localized country-field error in English and Arabic; malformed shape remains `INVALID_REQUEST`.

## Verification state

Implementation and regression sources are in the current coding batch. No tests, validators, migrations, lint, typecheck, build, or browser walkthrough have been run. PL-07 remains open until the bulk pass and independent review.
