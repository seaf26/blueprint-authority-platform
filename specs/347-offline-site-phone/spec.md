# 347 — Offline site phone

Gap-closing plan step 2 (competitor comparison, 9 Dec 2026). Site staff can fill in their site forms with no signal; the
phone keeps them and sends them by itself when signal returns.

## Owner decisions (9 Dec 2026, "go with your recommendations")

1. **Technology:** offline is added to the existing installable web app (service worker + on-phone store + outbox). No
   Flutter or React Native. A store app, if wanted later, is a Capacitor wrapper of this same app (plan step 7).
2. **What the phone may keep:** the person's own unsent work (forms, photos, voice notes) and the lists they need on site
   (open inspections, NCRs, current field drawings) for their own projects only. Everything is wiped on sign-out, and
   when the phone has not synced for 7 days. Signed-in pages and every other response are still never cached
   (`public/sw.js` rule stays for everything not listed here).
3. **Access removed while offline:** the server checks access when the item arrives. If it is gone, the item is refused
   and stays on the phone as an unsent draft showing the reason.
4. **Deadline passed while offline:** the server's arrival time is the official time (it may be late). The record also
   shows "saved on site at", the phone's time, for disputes. The phone clock never decides a deadline or access.

## How it works

- **Outbox** (`apps/web/src/lib/offline/outbox.mjs`): each unsent item is a list of steps sent in order: file uploads
  first, then the command. A step may use an earlier step's answer (for example an uploaded `fileVersionId`). Every step
  keeps its own idempotency key from the moment it is saved, so a resend after a lost answer can never file twice; the
  API already accepts these keys on inspection requests, NCR raise, daily reports, photos and voice notes.
- **Outcomes:** sent (2xx) · waiting (no signal or server error, tried again later with growing gaps) · needs sign-in
  (401: the person signs in again, then sending resumes) · refused (403, 404, 409, 422: kept as a draft with the
  server's reason; decision 3).
- **Store** (`apps/web/src/lib/offline/idb-store.mjs`): one IndexedDB database on the phone, `ba-offline`. Sign-out and
  the 7-day rule delete the whole database.
- **Session:** the sign-in refresh lasts about 2 hours. After a longer time without signal the first send gets 401 and
  the person is asked to sign in; nothing is lost.

## Phases

| Phase | What | Status |
|---|---|---|
| 1 | Outbox engine, phone store, wipe on sign-out, 7-day wipe rule, tests | Built 9 Dec 2026 |
| 2 | Inspection request form saves to the outbox when offline (photos and voice notes included); "Waiting to send" list on the Site page | Built 9 Dec 2026 |
| 3 | NCR raise and NCR response (response ids made stable first: today a retry makes new ids), daily report | Built 9 Dec 2026 |
| 4 | Site lists kept on the phone: open inspections, NCRs, current field drawings (download for offline) | Built 9 Dec 2026 |
| 5 | "Saved on site at" on the API (new unpinned contract file; pinned `site.yaml` untouched), shown on records | Built 9 Dec 2026 |
| 6 | Service worker opens the Site pages offline; phone test pass in EN and AR, iPhone and Android | Built 9 Dec 2026; real-phone pass still to do |

## Phase 2 notes

- The form keeps its choices (work items, drawings, NCRs to redo, RFI answers) on the phone each time it loads, and uses
  that copy, with a notice, when it cannot reach the server. The Site page itself does not yet open with no signal
  (phase 6), so today this helps when signal drops after the page has opened.
- A request goes to the outbox when the browser says it is offline, or when sending fails because the request never
  reached the server. Server refusals still show on the form as before.
- The sender (`dashboard/_components/outbox-sender.tsx`) runs on every dashboard page: at start, when the browser comes
  back online, when work is saved, and every minute. The "Waiting to send" list (`site/site-outbox.tsx`) shows each item
  with "Saved on site at", its state and the server's reason, with Send now / Try again / Remove (Remove asks first).
- Until phase 6 every dashboard page comes from the server, so opening one counts as reaching the server for the 7-day
  rule.

## Phase 3 notes

- NCR response: the form now keeps one set of ids (response, command, upload, uploaded file) per NCR version and reuses
  them on every retry and in the outbox; before, each click made new ids, so a resend after a lost answer could file
  the response twice. The ids are dropped once the response is accepted or handed to the outbox.
- NCR raise, NCR response and a new daily report save to the outbox like the inspection request. The daily report's
  paper-form sheet is a `PUT` with a record version; a first save (version 0) that comes back 409 is this phone's own
  earlier save and counts as done (`acceptStatuses`). Later sheet versions are not swallowed.
- NCR "completed at" stays the time the person pressed Send, as before; the server still rejects future times.
- Online-only for now: daily report corrections, NCR review and deadline changes (manager actions done at a desk),
  Grade-D NCR routes.

## Phase 4 notes

- Lists kept: the consultant inspection queue, "my inspection requests" and NCRs (Site command center, inspection
  history, NCR workflow). Each successful load replaces the phone copy; with no signal the copy is shown with a
  notice "showing the copy kept on this phone at …". No server clock is taken from a copy, and NCR paging stops.
- Other site lists (RFIs, meeting minutes, daily report history, drawing review queue) are not kept: not needed on
  site under decision 2.
- Drawings: "Keep current drawings on this phone" on the contract handover page, beside the field-ready drawing
  list. Once kept, every visit with signal brings the phone copy in line: new revisions downloaded, superseded ones
  deleted, so nobody works from an old revision. They open from "Drawings on this phone" on the Site page. Kept in
  the same offline database, so sign-out and the 7-day rule remove them too.

## Phase 5 notes

- New table `site_saved_on_site_times` and contract file `contracts/openapi/site-saved-on-site.yaml`
  (`POST /contracts/{id}/site/saved-on-site/{recordType}/{recordId}`, `GET /contracts/{id}/site/saved-on-site`).
  Record types: inspection-request, daily-report, ncr, ncr-response. Pinned `site.yaml` untouched.
- Every outbox item now ends with a step that sends the time the work was saved on the phone. Only the sender may
  set it, once, after the record arrived; it must lie between 8 days before arrival and 10 minutes after (a phone
  clock running fast). A refusal of this step (404, 409, 422) counts as done, so sent work never becomes a draft.
- Readers: anyone in a company that is a party to the contract (owner, awarded contractor, consultant with a current
  Execution appointment). The server's arrival time stays the official time and is shown beside it.
- Shown on: "my inspection requests", the inspection detail page (consultant review), the NCR list. Daily report
  history and NCR responses are recorded but not yet displayed.

## Phase 6 notes

- `public/sw.js` keeps one signed-in page: `/dashboard/site` exactly (one copy per contract, keyed by its address),
  network first, in cache `ba-site-page-v1`. A signed-out or refused answer deletes the copy. With no signal the kept
  copy opens; otherwise the bilingual offline page, which now lists the Site pages kept on this phone.
- Public build files (`/_next/static/`) go in `ba-site-build-v1`, capped at 400 entries, so the kept page can run.
  API answers, in-app data requests (`_rsc`), sign-in pages and every other dashboard page are still never stored.
- Sign-out and the 7-day rule delete `ba-site-page-v1` with the offline database (`wipeOfflineData`).
- A sync now counts only when `/api/auth/session` answers signed in, never just because the phone says it is online:
  a kept page opened on a phone with weak signal must not reset the 7-day clock.
- Checked on this computer: the Site page answer can be stored and replayed (200, not redirected, no `Vary: *`,
  130 KB with its 58 build files). The desktop app's browser pane does not run service workers, so the full
  no-signal opening could not be clicked through here.
- Still to do by a person with real phones: install on an iPhone (Safari) and an Android phone (Chrome), open a
  contract's Site page with signal, turn on flight mode, then reopen it, save an inspection request, an NCR and a
  daily report, keep and open a drawing, turn signal back on and check everything sent once, in English and Arabic.

## Not offline

The Site Assistant (spec 301) needs the AI service, so it is not available without signal; the form still works by hand.
Meeting minutes, approvals and payments stay online-only.
