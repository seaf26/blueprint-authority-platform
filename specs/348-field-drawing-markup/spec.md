# Drawing markup on field drawings (spec 348)

Step 3 of the competitor gap plan (9 Dec 2026). Procore, PlanRadar, Fieldwire and Autodesk Build let site staff draw on
sheets; we let them only download the PDF. This spec adds markup on the **field drawing** (the contractor's approved PDF
shop drawing that the contract's handover page shows), in English and Arabic, working with a finger on a phone.

## Owner decisions (9 Dec 2026)

1. **Who sees a markup:** only the drawer's own company until they press **Share**. A shared markup is seen by every
   contract party (owner, awarded contractor, consultant with a current Execution appointment) and is frozen: never
   edited or deleted, only replaced by a newer version that points back to it.
2. **What a pin starts:** the consultant can raise an NCR and the contractor can ask an RFI from a pin, with drawing,
   page and spot filled in and a picture of the marked area attached.
3. **Tools:** pen, line/arrow, rectangle, cloud, text, numbered pin, measure using the sheet scale; side-by-side compare
   of two revisions.

## How it works

- **Viewer:** the PDF is drawn in the browser with pdf.js (Mozilla, Apache-2.0), from the same exact-version stream the
  download uses (`/api/contracts/{c}/field-documents/{shopDrawingId}/content`). No file leaves our system; Autodesk
  (spec 300) is not needed.
- **Markup = a layer, never the file.** Shapes are stored as data on top of one exact drawing file version and page, in
  page coordinates from 0 to 1, so they line up at any zoom and on any screen. The PDF is never changed.
- **Versions:** a draft can be changed by its author until shared. Sharing freezes it. A change to a shared markup is a
  new markup that names the one it replaces; both stay in the record.
- **Revisions:** a markup belongs to the file version it was drawn on. When a new revision of the drawing is issued,
  old markups stay on the old revision and the compare view shows them beside the new sheet.
- **Who may draw:** anyone in a contract party company who can read the field drawing today (the same check as the
  download). A draft is changed, shared or discarded only by its author.
- **Audit:** create, change, share and replace are recorded with who, company, contract, drawing, file version, page.

## Phases

| Phase | What | Status |
|---|---|---|
| 1 | Server: markup table, rules above, routes in a new unpinned contract file, tests; web BFF routes | Built 9 Dec 2026 |
| 2 | Viewer: field drawing pages with pdf.js, pinch/scroll zoom, page switch, shared + own markups shown | Built 9 Dec 2026 |
| 3 | Tools: pen, arrow, rectangle, cloud, text, pin; undo; save draft; share (with confirm) | Built 9 Dec 2026 |
| 4 | Measure: set the scale from a known length or the sheet scale; length readout in metres | Built 9 Dec 2026 |
| 5 | Pin starts NCR (consultant) or RFI (contractor), prefilled, with a picture of the marked area | Built 9 Dec 2026 |
| 6 | Compare two revisions side by side, markups on each; phone pass, EN and AR | Built 9 Dec 2026 |

## Phase 1 notes

- Table `field_drawing_markups`; services `FieldDrawingMarkups` and `FieldDrawingMarkupShapes`; controller
  `FieldDrawingMarkupController`; contract file `contracts/openapi/site-drawing-markups.yaml`.
- Routes under `/contracts/{c}/field-documents/{shopDrawingId}/markups`: list, create (caller-chosen id, replay-safe),
  update a draft (record version), `commands/share`, `commands/discard` (drafts only; the audit keeps it).
- Shapes are checked on the server: at most 300 shapes and 20,000 points; points 0..1; five colours; pen 2-2000
  points; line/arrow/rect/cloud/measure 2; text/pin 1; pins numbered 1-999; text up to 500 characters.
- Markups are drawn only on the drawing's current file; older revisions will be read in the compare view (phase 6).
- Replacing: a shared markup can be replaced once, by its own company; the list shows `replacedByMarkupId` once the
  replacement is shared.
- Audits in `site_audits`: `site.drawing.markup.create|update|share|discard`.
- Web: same-origin routes with same-origin and CSRF checks on changes, UUID-only paths, body size limit.

## Phase 2 notes

- pdf.js (`pdfjs-dist` 6.5.438, Apache-2.0, pinned) legacy build, loaded only when a drawing is opened; the worker
  runs it off the main thread. File scripts and XFA forms are never run.
- "Open drawing" on each current field drawing (contract handover) and on each drawing kept on the phone; the old
  phone-list button is now "Download".
- The viewer prefers the copy kept on the phone (exact file version) and falls back to the current-file stream.
- Full-screen dialog: pages, zoom 100-800% by buttons, two fingers or Ctrl + wheel, fit, show/hide marks, Escape
  closes. Page canvases are capped near 16 million pixels so phones do not run out of memory.
- Marks drawn from page coordinates as SVG over the sheet: shared first, then own-company drafts (lighter); replaced
  and other-revision marks are not shown on the current sheet.
- Also fixed: the contract handover page failed to load since 5 Dec because the site-notes panel was given a function
  from the server; the panel now builds the withdraw address itself.
- Checked in the browser at phone size, English and Arabic, with a two-page test PDF from the phone store.

## Phase 3 notes

- "Mark up" in the viewer reopens the person's own newest draft on that page, or starts a new one (id made on the
  phone, so a repeated save is safe). "New version of our marks" starts a draft that replaces the company's newest
  shared marks on the page, copying them in; the old version is hidden while the new one is drawn.
- Tools: move, pen, arrow, rectangle, cloud, text, numbered pin; five colours; undo. One finger draws, a second finger
  cancels the stroke and zooms. Pins number on from the highest pin shown on the page. Tiny drags and dots are ignored;
  pen strokes are thinned to the server's 2,000-point cap; the tools stop at the server's shape and point limits.
- Save draft, Share (asks first: everyone on the contract sees it and it cannot be changed) and Discard (asks first).
  Closing or Escape with unsaved marks asks first; leaving the browser page warns.
- Answers shown in plain words: no signal, changed elsewhere, refused, no longer allowed.
- Page switching is off while marking up; the viewer covers the full screen height on phones.
- Checked in the browser at phone size in Arabic and English with a test PDF and stand-in server answers (the
  practice project has no real drawing file); the server side is covered by the phase 1 tests.

## Phase 4 notes

- Measure tool (ruler). Before the first measurement on a page it asks for the scale:
  - Sheet scale 1:N from a list (1:1 to 1:5000). Real length uses the PDF's paper size (1 point = 1/72 inch), with a
    warning that this is right only if the PDF is at its true paper size and should be checked against a known
    dimension.
  - Known dimension: draw a line along a dimension you know and type its real length in metres (Arabic digits and a
    comma or Arabic decimal sign accepted; nonsense refused).
- The scale is kept on the phone for that exact file version and page, not on the server. The length is worked out
  when the line is drawn and saved on the mark as a label ("4.00 m", Western digits), so every reader sees the same
  value whatever scale they have.
- Live length while dragging; measure marks are drawn as dimension lines with end ticks; the label sits beside an
  up-and-down line and above a sideways one.
- Checked in the browser at phone size in Arabic and English: at 1:100, 400 points on A3 measured 14.11 m; after
  setting 400 points = 6 m, 200 points measured 3.00 m and a vertical 505 points 7.58 m. No server change.

## Phase 5 notes

- New server check `GET contracts/{c}/field-documents/{sd}/raise-options` answers `{ncr, rfi, discipline}` with the
  same rules the forms enforce: NCR needs a completed handover, the caller's company's active Execution appointment and
  the `site.ncr.raise` grant for the shop drawing's discipline; RFI needs the drawing among the caller's RFI sources.
  Same 404 as the markups for anyone outside the contract. The forms still check everything again when sent.
- Outside drawing mode each pin is a 44 px tap target. Tapping opens a card with the pin's note and "Raise NCR" and/or
  "Raise RFI" as the server allows. A pin on an unshared draft only says to share first (other parties must be able
  to see what the report points to). No rights: a plain sentence saying who can raise what.
- Raising draws the marked area again from the PDF at up to 1200 px (falling back to the screen copy), puts the marks
  on top, and saves a JPEG with the drawing, page, pin and note in this tab's session storage for 30 minutes. It then
  opens the Site page at the NCR raise form (Review section) or the RFI form (Submit section, which now opens with
  `?section=submit`).
- The form takes the handover once, only for the same contract: RFI selects the drawing and fills subject and
  question; NCR picks the discipline and fills location and description. The picture is attached and previewed, and
  counts as the NCR's observation evidence. Everything else (severity, deadline, corrective action) is left to the
  person. Wording in English and Arabic, with Arabic digits in Arabic.
- Checked in the browser at phone size in Arabic (RFI) and English (NCR) with practice answers; the picture came out
  680 px before the size cap was raised.

## Phase 6 notes

- Owner decision (9 Dec 2026): Compare offers the earlier sent-back submissions of the same drawing number AND the
  design drawing the field drawing is based on. Earlier submissions open only for the awarded Contractor and a Consultant
  with an Execution appointment, never the Owner; the design drawing opens for everyone who can open the field drawing.
- "Revision" here means what the app has: an approved shop drawing never gets a newer revision under its number, so the
  older sheets are the submissions that were rejected or sent back for changes (same contract, discipline and number).
- Server: `GET .../field-documents/{sd}/compare-sources` lists them (earlier ones oldest first, then the design
  drawing); `GET .../compare-sources/{earlier|design}/{id}/content` streams the exact file. Both use the field drawing
  access check; the file lookups are the same exact-owner-scope ones the existing downloads use; each opening is
  written to the Site audit (`site.field-drawing.compare-source.opened`). Only ids from the list can be opened.
- Viewer: a **Compare** button (not while marking up) opens a full-screen compare: pick the other sheet, shared page
  and zoom (a shorter file stays on its last page and says so), scrolling moves both, stacked on a phone and side by
  side on a wide screen. The current sheet shows its marks; the other sheet shows none, because marks belong to one
  exact file version and earlier submissions are not field drawings (this replaces the original idea of showing the
  old revision's marks). Escape closes compare only.
- Checked in the browser at phone size in Arabic and English and at 1100 px wide, with practice PDFs. The server test
  covers who sees which source and that strangers and the Owner get "not found"; streaming a real file is not covered
  because the practice data holds no stored drawing files.

## Not in this spec

- Markup on Design revisions (DWG in the Autodesk viewer has its own notes, spec 300).
- Saving markups offline (can join the spec 347 outbox later).
- Overlay (one revision drawn over the other in two colours): side by side first.
