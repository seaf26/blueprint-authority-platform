# Spec 350: Daily report by voice (Site Assistant)

Owner go-ahead: 11 Dec 2026 ("Yes, start it"), first of the seven AI jobs the owner picked that day. Status: building, **off by default** (same switch as spec 301).

## What it does

On the Contractor daily progress report form, the site engineer presses **Talk through the day** once, speaks (English, Arabic or Egyptian Arabic), and presses it again when done. A photo of the site can be added. The assistant fills in the whole report:

- the main facts: report date (today or up to 7 days back), weather, workers on site, equipment, work done today, work still going, problems, delays;
- the paper-sheet details (AMC "تقرير متابعة الأعمال"): weather condition, temperature, humidity, notes, and the activities, materials, staff, workers and equipment tables;
- up to three careful notes about what the photo may show (for example missing safety gear), worded "may" / "appears".

A **Check and send** card follows, as on the inspection request (spec 301 design C): one line per part of the report, tap a line to open the full form there. The engineer can say or type a correction ("it was 42 workers, not 45"). The form's own **Issue** button is the only way to send; nothing is issued by the assistant.

Differences from the inspection request:

- **Tap to start, tap to stop** instead of hold: a day takes longer to describe than a ready inspection. Recording stops by itself after 2 minutes.
- **No live camera**: the photo is optional (Add photo). It becomes the report's photograph.
- The recording is kept as one of the report's voice notes, as the owner decided for the inspection request on 8 Dec (spec 302 rules: max 3 × 2 min, saved only when the report is issued; a new recording replaces the previous assistant recording).
- The assistant gets **the form as it stands** with every request, so changes the engineer typed by hand are kept and the AI corrects from there.

## Rules (same as spec 301)

- Drafts only. It never issues, revises, approves or changes a record.
- Only people who may write daily reports on the contract (Contractor site engineer, site available) can use it; others get the same 404 as for an unknown contract.
- Every value the model returns is checked and trimmed to the API's own limits (`DailyReportSheets`); unknown keys are dropped. Rate-library links on activity rows are never chosen by the AI: a row keeps its existing link when the AI keeps its wording.
- The API key stays on the server. Photos and words are not stored. One usage row per call in `site_assistant_uses` with `purpose = daily-report`; the company's monthly cap is shared with the inspection assistant.
- Same model settings as spec 301 (`SITE_ASSISTANT_MODEL`, effort, thinking).

## Endpoints

- `GET /api/v1/contracts/{contractId}/site/daily-report-assistant`: whether it is available and drafts left this month.
- `POST /api/v1/contracts/{contractId}/site/daily-report-assistant/drafts`: multipart `message` (≤ 4000), `history`, `current` (JSON of the form as it stands), `locale`, `photo`.

Contract: `contracts/openapi/site-assistant.yaml` (spec 301 file, extended).

## Not decided

Same open points as spec 301: per-company switch, monthly spending cap, AI in the subscription or as an add-on.
