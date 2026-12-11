# Spec 352: Early warnings in the daily digest (AI job 3)

Owner decision 11 Dec 2026 (relaxes the 6 Dec "counts and titles only" rule for warnings only).

## What it does
The opt-in 08:00 daily digest e-mail gains an "Early warnings / تنبيهات مبكرة" part at the top, per project.
Code finds the problems; the AI only words them as short sentences in English and Arabic.

Warnings (first set):
1. **NCRs late**: open NCR, corrective-action deadline passed, no contractor response yet.
2. **NCRs due soon**: open NCR, deadline within the next 48 hours, no contractor response yet.
3. **Inspections waiting too long**: inspection request still without a result after its due time.
4. **Repeated grade D**: two or more grade D results in the last 30 days on the same work item and location.
5. **RFIs unanswered**: RFI submitted more than 7 days ago with no answer.

Not now: "no daily report yesterday".

## Rules
- Each person only gets warnings about records they may already see, read through the same lists the app shows them:
  their NCR list (`ListScopedSiteNcrs`) and the contract's inspection and RFI registers (`SiteRecordPapers`).
- Facts given to the AI: counts, NCR location / discipline / severity, days late, inspection activity / location /
  work item code, RFI subject (a title). Never descriptions, questions, answers, comments, prices, amounts or bid details.
- Each AI sentence is at most 240 characters; any sentence naming money (EGP, LE, جنيه, $, €, price, سعر …) is dropped.
- With AI off, failed, or the company's monthly allowance used up, the same warnings go out in fixed wording.
- One AI call per person, project and day, only when there are warnings; recorded in `site_assistant_uses`
  with purpose `digest-warning`, counted against the recipient's company allowance.
- A digest with only warnings is still sent; with no warnings, nothing new and nothing waiting, nothing is sent.
- AI never approves, closes or changes anything; the warning is text in the e-mail only.

## Not decided
- Whether warnings also show on the project Home page.
- Thresholds (48 hours, 7 days, 30 days) are fixed for now; the owner may want them per project later.
