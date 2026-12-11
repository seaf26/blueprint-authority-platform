# Spec 351: NCR and RFI by photo (Site Assistant)

Owner go-ahead: 11 Dec 2026 ("Yes, start job 2"), second of the seven AI jobs the owner picked that day. Status: building, **off by default** (same switch as spec 301).

## What it does

The spec 301 "Snap and speak" panel (design C, owner choice 8 Dec) is added to two more forms on the Site page:

- **RFI** (Contractor site engineer): point the camera at the problem, hold the button and say the question. The assistant fills in the drawing (picked only from the drawings the form already offers), the subject and the question, written the way an RFI is written on an Egyptian site.
- **NCR** (Consultant resident engineer): point the camera at the defect, hold and describe it. The assistant fills in the discipline (only one the engineer may raise NCRs for), severity (minor, major or critical), location, the description of the non-conformance and the corrective action asked of the contractor. The deadline is filled in only when the engineer says one ("fix within 3 days"); otherwise it is left for the engineer to set.

A **Check and send** card follows (tap a line to open the full form there). The engineer can say or type a correction. The form's own Send / Raise button is the only way to send. The photo becomes the RFI's supporting file or the NCR's evidence photo; the engineer can swap it. When a form was filled from a drawing pin (spec 348), the assistant starts from that text and the pin picture.

## Rules (same as spec 301)

- Drafts only. It never submits, raises, answers, closes or changes a record, and never sets anything the engineer did not say or show (no deadline by guess).
- Only people who may use the form can use the assistant: RFI = Contractor site engineer with the RFI submit grant on an available Site; NCR = appointed resident engineer with the NCR raise grant. Others get the same 404 as for an unknown contract.
- The drawing and the discipline come from fixed lists the server sends; anything else is dropped. Text is trimmed to the API's limits (subject 255, location 255, severity 32, texts 10 000).
- The API key stays on the server. Photos and words are not stored. One usage row per call in `site_assistant_uses` with `purpose = rfi` or `ncr`; the company's monthly cap is shared with the other assistants.
- Not kept as a voice note: RFIs and NCRs have no voice notes today.

## Endpoints

- `GET /api/v1/contracts/{contractId}/site/{rfi|ncr}-assistant`: whether it is available and drafts left this month.
- `POST /api/v1/contracts/{contractId}/site/{rfi|ncr}-assistant/drafts`: multipart `message` (≤ 4000), `history`, `current` (JSON of the form as it stands), `locale`, `photo`.

Contract: `contracts/openapi/site-assistant.yaml` (spec 301 file, extended).

## Not decided

Same open points as spec 301: per-company switch, monthly spending cap, AI in the subscription or as an add-on.
