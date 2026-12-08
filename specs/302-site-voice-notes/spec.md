# 302 — Site voice input and voice notes

Owner request 2026-12-07: "add this problem as voice audio" on the daily report and inspection request forms. Owner chose **both**: speak-to-text in the boxes, and keeping the recording with the record.

## 1. Speak-to-text (web only)

- A microphone button sits inside the text boxes of the inspection request ("What work is ready?"), the Site Assistant message box, and the daily report (equipment, completed, ongoing, issues, delays, correction reason). Component: `apps/web/src/components/voice-textarea.tsx`.
- The person speaks in the page language (Arabic → `ar-EG`, English → `en-GB`); the words are typed into the box, where they check and fix them before sending.
- It uses the browser's own speech recognition. In Chrome the audio goes to Google's speech service; nothing goes to our server until the form is sent. The button is hidden where the browser has no speech recognition (for example Firefox, some iPhone browsers).

## 2. Voice notes kept with the record

- On the inspection request and the daily report (new report, not corrections), the site engineer can record up to **3** notes of up to **2 minutes** each (5 MB limit on the server). They can listen and remove a note before sending.
- On the inspection request, the voice held down on Site Assistant "Snap and speak" (spec 301) is added as one of these notes (owner 8 Dec 2026).
- Notes are saved just before the record is sent, under the same record id. **After sending, nobody can add, change or delete a note.**
- Who can listen: the sender, and anyone who may read the sent record (inspection: the consultant who claimed it, NCR manager/reviewer; daily report: owner, consultant and contractor once issued). Everyone else gets "not found".
- Audio is stored in the private controlled-evidence store (owner types `ir-voice-note`, `daily-report-voice-note`, evidence kind `voice-note`).
- Playback: inspection request page, and each daily report in the Site period report (hidden when printing).

## Endpoints (new file, pinned Site contract untouched)

`contracts/openapi/site-voice-notes.yaml`:

- `GET /api/v1/contracts/{contractId}/site/voice-notes/{recordType}/{recordId}`
- `POST /api/v1/contracts/{contractId}/site/voice-notes/{recordType}/{recordId}` (Idempotency-Key, multipart `file`)
- `GET /api/v1/contracts/{contractId}/site/voice-notes/{recordType}/{recordId}/{fileVersionId}`

`recordType` is `inspection-request` or `daily-report`. Code: `SiteVoiceNotes` service, `SiteVoiceNoteController`, web BFF `server/auth/site-voice-notes.ts`, UI `dashboard/site/site-voice-notes.tsx`.

## Not decided / later

- Turning a saved voice note into text with AI (the Claude API does not take audio; would need a separate speech service).
- Voice notes on daily report corrections, RFIs and NCR responses.
- Download audit rows for voice notes (photos have them).
- A draft daily report reopened later does not show notes recorded earlier in the recorder (they are still kept and count towards the 3).

## Checks

- API: `ExecutionAppointmentLookupTest` `*site_voice_notes*` (2 tests, 40 assertions).
- Web: all `scripts/*.test.mjs` pass; contract validators pass.
- Browser (7 Dec): recorded a note, sent inspection request 5 with it, played it back (3.4 s) on the request page; Arabic layout checked.
