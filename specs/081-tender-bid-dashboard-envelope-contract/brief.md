# Tender bid dashboard envelope contract

## Task

Connect the existing authenticated bidder dashboard to the Tender API's current sealed-bid payload. The API owns technical evidence as a Controlled Evidence FileVersion and financial evidence as a Tender-owned encrypted financial envelope. The dashboard must preserve those distinct selectors from upload, through the bidder's own draft read, to sealed-bid submission.

## Authority and boundaries

- API and crypto authority: `specs/078-tender-pre-opening-financial-containment/verification.md` and the Tender upload, read, and submit endpoints.
- Web ownership: `apps/web/AGENTS.md`; use the existing Next.js route handlers, BFF session and dashboard shell.
- Technical selector: `technical_file_version_id`.
- Financial selector: `financial_envelope_id`; never represent it as a FileVersion.
- Keep key configuration server-side. Do not expose ciphertext, plaintext, key material, storage metadata, or add a decrypt/open/download path.
- Do not change Tender API behavior, scoring, opening, award, or payment behavior.

## Acceptance checks

- Parse only the documented sealed-bid API fields and fail closed on the wrong selector shape.
- A financial upload returns only the opaque envelope ID to the dashboard; a technical upload returns only its FileVersion ID.
- The BFF submission adapter and same-origin route send the exact two different selectors under their respective API fields.
- Tests cover upload, own-draft read, submission and malformed response rejection.
- Run web foundation tests, typecheck, lint, production build, and `git diff --check`.

## State

Local implementation in progress. No story is marked Done; no opening or deployment is included.
