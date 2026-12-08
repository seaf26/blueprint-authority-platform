# Spec 301: Site Assistant for inspection requests

Owner go-ahead: 7 Dec 2026, after the AI study (Site Assistant first). Status: built, **off by default**, tested with a fake model only.

## What it does

On the Contractor inspection request form, the site engineer adds a photo and writes (or dictates with the phone keyboard microphone) what is ready, in English or Arabic. The assistant fills in the form: work item, approved drawing, location/grid, activity, inspection type and inspection dates. It may add up to three careful notes about what the photo may show. The engineer reviews every field and presses Send, which uses the existing submit command unchanged.

### Design C "Snap and speak" (owner choice 8 Dec 2026)

- With the assistant on, the form opens on one control: a camera area (rear camera) and one big button. Hold it: it takes the photo and listens (browser speech recognition, `ar-EG` / `en-GB`). Let go: the photo and words go to the assistant. If no words were caught, or the browser has no speech recognition, a typed box (with mic) is used instead.
- The snapped photo is the request's evidence photo (same file input, `capture="environment"`). Nothing new is stored.
- After the draft: a "Check and send" card (Area, Work item, Drawing, What is ready, Type and dates, photo notes). Tapping a line opens the full form at that field. The form's own Send button is the only way to send.
- The full form is behind "Fill in by hand"; it also opens by itself when the assistant is off, declines, is turned off or the monthly drafts run out, and when the browser flags a missing field.
- No camera (desktop): Add photo + the typed box with mic do the same job.
- Owner decided 8 Dec 2026 ("use browser speech, keep recording as voice note"): speech-to-text uses the browser's own recognition only, typing is the fallback; the voice recorded while the button is held is kept as one of the request's voice notes (spec 302 rules: max 3, 2 min, saved only when the request is sent). A new hold replaces the previous held recording; if 3 notes already exist it is not added. The review card plays the notes.

## Rules

- Drafts only. The assistant never submits, approves, grades, certifies or changes a record.
- It sees only what the form already offers this engineer (`SiteInspectionSubmissionOptions`). The model gets short refs (W1, D1), never record ids, and every returned choice is mapped back and checked; anything unknown is dropped.
- Dates must be today or up to 60 days ahead in the project time zone, and the end is never before the start.
- The API key stays on the server (`apps/api/.env`). The browser talks only to our own web server.
- Photos are shrunk on the phone (max 1568 px) and are not stored. Prompts and answers are not stored.
- Each call writes one append-only row in `site_assistant_uses` (company, person, contract, model, token counts, outcome) for cost tracking.
- A technical cap per company per calendar month (`SITE_ASSISTANT_MONTHLY_DRAFTS_PER_COMPANY`, default 300).
- Model: `SITE_ASSISTANT_MODEL` (default `claude-sonnet-5-5`, effort `low`, `SITE_ASSISTANT_THINKING=off`, chosen 7 Dec for speed on site; Opus 5.5 was 25–40 s per answer); server-side refusal fallback is on.

## Endpoints

- `GET /api/v1/contracts/{contractId}/site/inspection-assistant`: whether it is available and drafts left this month.
- `POST /api/v1/contracts/{contractId}/site/inspection-assistant/drafts`: multipart `message`, `history`, `locale`, `photo`.

Contract: `contracts/openapi/site-assistant.yaml`. The pinned `site.yaml` is unchanged.

## Not decided (gates going live)

1. ~~Owner consent to send project text and site photos to Anthropic for processing.~~ **Decided 7 Dec 2026: owner agreed.**
2. Per-company on/off switch for customers (today there is one global switch).
3. Monthly spending cap on the Anthropic account and the per-company cap value.
4. Whether AI is part of the subscription or an add-on.

## To switch it on (owner)

Create an API key in the Claude Console, set a spending limit there, then in `apps/api/.env` set `SITE_ASSISTANT_ENABLED=true` and `ANTHROPIC_API_KEY=...`.

## Checks

- API: `ExecutionAppointmentLookupTest` methods named `*site_assistant*` (off by default, own options only, outsiders denied, monthly cap, model failure).
- Web: `apps/web/scripts/site-inspection-assistant.test.mjs`.
- Contracts: `validate-contracts.mjs`, `lint-openapi.mjs`.
