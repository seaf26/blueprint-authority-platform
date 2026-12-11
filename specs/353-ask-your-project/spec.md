# Spec 353: Ask your project (AI job 4)

Owner decisions 11 Dec 2026.

## What it does
An "Ask your project" box near the top of the project Overview page. A manager types a question in English or Arabic
("Which NCRs are still open on level 2?", "ما الذي تأخر هذا الأسبوع؟") and gets a short answer with links to the
records it used. Follow-up questions in the same box keep the conversation until the page is closed.

## Who
Managers first: owner CEO (`owner-ceo`) and project manager (`owner-project-manager`), consultant project director
(`consultant-project-director`) and resident engineer (`execution-resident-engineer`), contractor site manager
(`contractor-site-manager`): a current grant with one of these roles on the project. Everyone else does not see the box.

## What it reads
Only site and progress records, each through the same read the app uses for that person, per active site contract:
- NCRs (`ListScopedSiteNcrs`), inspection and RFI registers and meeting minutes (`SiteRecordPapers`),
- the last 7 issued daily reports (`ListScopedDailyProgressReports` + `ReadScopedDailyProgressReport`),
- staff tasks (`ContractStaffTasks::overview`),
- programme status, completion date and the latest weekly progress comparison (`ContractProgrammeWorkflow::read`).
Only listed fields are passed on (no money fields, no file links, no ids of people). No payment certificates,
variation orders, tender bids or prices. A read the person cannot make is simply left out.

## Rules
- Read-only: the AI never creates, changes, approves, sends or closes anything; it only answers.
- Answers say when the records do not hold the answer, and never guess.
- Every source the AI names must be one of the records it was given; others are dropped. Links are built by the app;
  owner staff get no link to a single inspection (they cannot open that page).
- Questions up to 500 characters; up to 8 earlier turns are sent back by the page; nothing is stored except the use
  count (`site_assistant_uses`, purpose `ask-project`), against the asker's company monthly allowance.
- Off by default with the other AI helpers.

## Endpoints
- `GET /projects/{projectId}/ask`: `{available, remainingThisMonth}`; 404 when the person may not ask.
- `POST /projects/{projectId}/ask`: `{question, history?, locale?}` → `{answer, sources[{kind,id,contractId,label,open}], remainingThisMonth}`.

## Not decided
- Money questions (payments, variations) and more roles: later, if the owner wants.
