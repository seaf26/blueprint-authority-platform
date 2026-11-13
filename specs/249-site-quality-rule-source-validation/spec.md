# Site quality alert rule source validation

## Goal

Prevent malformed persisted Project alert-rule data from producing a misleading Site quality report or an unhandled server error.

## Read behavior

- The API reads only the latest alert-rule version for the already authorized Project.
- No stored version means the rule is unset (`businessVersion: 0`, labels and threshold null).
- A stored version must use a positive unsigned integer business version.
- Severity labels and threshold must both be null or both be configured.
- Configured labels must decode to a JSON list containing 1–20 distinct, trimmed, non-blank strings, each no longer than 32 Unicode code points. Only SQL `NULL` represents an unset label list; a stored JSON `null` is invalid.
- The threshold must be an integer in the inclusive range 0–1,000,000.
- The selected version must have exactly one matching immutable audit record, one command receipt with the expected version/result/fingerprint, and one scoped outbox event. Actor, Project, Owner company, rule values, aggregate, event type, and command/audit/event timestamps must agree.
- Exact replay applies the same stored-label shape rule: a SQL-null column is the only unset form; JSON `null`, scalar, or non-list values cannot replay as an unset rule.
- Invalid JSON or an invalid stored shape returns HTTP 503 with code `SITE_QUALITY_SOURCE_UNAVAILABLE`, `retryable: true`, and `Cache-Control: private, no-store`. The API returns no partial report and does not treat invalid data as a disabled alert.
- The existing scope, source filtering, alert calculation, and command behavior remain unchanged.

## Regression coverage

- Add immutable higher-version rows whose JSON severity values are JSON `null` and a scalar, then assert the report returns the unavailable response with no data payload for both.
- Remove the configured rule's outbox event and assert the report returns the unavailable response; restore the event and continue the existing retry lifecycle.
- Cover malformed JSON where supported by the database; cover nullability mismatch, duplicate/blank labels, and threshold outside the API range through a repository/service source or database-compatible row.
- Keep regression sources unexecuted until the coordinated bulk verification pass.

## Acceptance

- Implementation, OpenAPI response, and deferred API regression source agree on the 503 contract.
- OpenAPI and the strict BFF parser reject duplicate/untrimmed labels, invalid version-zero configured values, and thresholds above 1,000,000.
- The EN/AR form reports duplicate severity labels before sending a command; the same case-insensitive uniqueness rule is enforced by the same-origin route and command adapter.
- The form, same-origin route, command adapter, and strict BFF report decoder enforce the same 32 Unicode code-point label limit; a 32-code-point label containing non-BMP characters is accepted and 33 code points are rejected.
- The API controller and command service both enforce the inclusive 0–1,000,000 threshold bound before writing any settings, audit, command, or outbox row.
- The normal unset and valid configured report shapes remain unchanged.
- E-07 remains open until bulk tests, independent review, and the full Site acceptance set pass.
